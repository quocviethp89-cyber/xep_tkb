(() => {
  "use strict";

  const TRIGGER_ID = "tkb-bulk-add-trigger";
  const CANDIDATE_REGEX = /(?:^|[^A-Za-z0-9])([A-Za-z]{2,5}\d{3,4}[A-Za-z0-9]?)(?=$|[^A-Za-z0-9])/g;
  const STRICT_HUST_CODE_REGEX = /^[A-Z]{2,4}\d{4}[A-Z]?$/;

  const selectionState = new Map();
  const chosenProgState = new Map();

  let ui = null;
  let debounceTimer = null;
  let lastParsedItems = [];

  function getBridge() {
    return window.__tkbBulkBridge || null;
  }

  function safeGetSubject(bridge, code, prog) {
    if (!bridge || !prog) return null;
    try {
      return bridge.getSubject(code, prog) || null;
    } catch {
      return null;
    }
  }

  function findSubjectAcrossPrograms(bridge, code, preferredProg) {
    const order = [preferredProg, ...bridge.getPrograms().filter((p) => p !== preferredProg)];
    for (const prog of order) {
      const subj = safeGetSubject(bridge, code, prog);
      if (subj) return subj;
    }
    return null;
  }

  /**
   * Extract unique uppercase course-code candidates while preserving first-seen order.
   */
  function extractCandidateCodes(text) {
    const seen = new Set();
    const codes = [];
    if (!text) return codes;

    CANDIDATE_REGEX.lastIndex = 0;
    let match;
    while ((match = CANDIDATE_REGEX.exec(text)) !== null) {
      const code = match[1].toUpperCase();
      if (!seen.has(code)) {
        seen.add(code);
        codes.push(code);
      }
    }
    return codes;
  }

  /**
   * Match extracted candidate tokens against the loaded timetable subjects.
   */
  function classifyCandidates(candidates, bridge) {
    const matchedItems = [];
    const unmatchedCodes = [];

    if (!bridge || !bridge.isLoaded()) {
      return { matchedItems, unmatchedCodes };
    }

    const selectedProg = bridge.getSelectedProgram();
    const allProgs = bridge.getPrograms();

    for (const code of candidates) {
      if (bridge.hasSubject(code)) {
        matchedItems.push({
          code,
          status: "exists",
          subj: findSubjectAcrossPrograms(bridge, code, selectedProg),
          chosenProg: selectedProg,
          availableProgs: []
        });
        continue;
      }

      if (bridge.isIgnored(code)) {
        matchedItems.push({
          code,
          status: "ignored",
          subj: findSubjectAcrossPrograms(bridge, code, selectedProg),
          chosenProg: selectedProg,
          availableProgs: []
        });
        continue;
      }

      const directSubj = safeGetSubject(bridge, code, selectedProg);
      if (directSubj) {
        if (!selectionState.has(code)) selectionState.set(code, true);
        matchedItems.push({
          code,
          status: "matched",
          subj: directSubj,
          chosenProg: selectedProg,
          availableProgs: [selectedProg]
        });
        continue;
      }

      const otherProgs = allProgs.filter(
        (prog) => prog !== selectedProg && safeGetSubject(bridge, code, prog)
      );
      if (otherProgs.length > 0) {
        const savedProg = chosenProgState.get(code);
        const chosenProg = otherProgs.includes(savedProg) ? savedProg : otherProgs[0];
        chosenProgState.set(code, chosenProg);
        if (!selectionState.has(code)) selectionState.set(code, true);

        matchedItems.push({
          code,
          status: "other_program",
          subj: safeGetSubject(bridge, code, chosenProg),
          chosenProg,
          availableProgs: otherProgs
        });
        continue;
      }

      if (STRICT_HUST_CODE_REGEX.test(code)) {
        unmatchedCodes.push(code);
      }
    }

    return { matchedItems, unmatchedCodes };
  }

  function isSelectable(item) {
    return item.status === "matched" || item.status === "other_program";
  }

  function getSelectedCount(items) {
    let count = 0;
    for (const item of items) {
      if (isSelectable(item) && selectionState.get(item.code) !== false) {
        count++;
      }
    }
    return count;
  }

  function buildModal() {
    if (ui) return ui;

    const backdrop = document.createElement("div");
    backdrop.className = "bulk-add-backdrop";
    backdrop.hidden = true;

    const modal = document.createElement("div");
    modal.className = "bulk-add-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "tkb-bulk-add-title");

    // Header
    const header = document.createElement("div");
    header.className = "bulk-add-header";

    const title = document.createElement("h3");
    title.className = "bulk-add-title";
    title.id = "tkb-bulk-add-title";
    title.textContent = "Thêm nhiều môn học từ văn bản";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "bulk-add-close";
    closeBtn.setAttribute("aria-label", "Đóng");
    closeBtn.innerHTML = '<i class="fa fa-times"></i>';

    header.append(title, closeBtn);

    // Body
    const body = document.createElement("div");
    body.className = "bulk-add-body";

    const hint = document.createElement("div");
    hint.className = "bulk-add-hint";
    hint.textContent =
      "Dán các dòng chứa mã học phần (copy trực tiếp từ file Excel/CSV thời khóa biểu, CTĐT, SIS hoặc ghi chú). Công cụ sẽ tự tách mã học phần, lọc trùng và bỏ qua ký tự nhiễu như mã phòng hay mã lớp.";

    const alertBox = document.createElement("div");
    alertBox.className = "bulk-add-alert";
    alertBox.hidden = true;
    alertBox.textContent = "Hãy chờ tải xong hoặc tải lên file thời khóa biểu trước!";

    const textarea = document.createElement("textarea");
    textarea.className = "bulk-add-textarea";
    textarea.placeholder =
      "Ví dụ:\n" +
      "20262,Viện Toán ứng dụng và Tin học,176701,176701,MI1120Q,Giải tích II,...\n" +
      "IT3011 - Cấu trúc dữ liệu và thuật toán\n" +
      "IT3020, SSH1111";

    const summary = document.createElement("div");
    summary.className = "bulk-add-summary";

    const statsWrap = document.createElement("div");
    statsWrap.className = "bulk-add-stats";

    const actionsWrap = document.createElement("div");
    actionsWrap.className = "bulk-add-actions";

    const selectAllBtn = document.createElement("button");
    selectAllBtn.type = "button";
    selectAllBtn.className = "bulk-add-link-btn";
    selectAllBtn.textContent = "Chọn tất cả";

    const deselectAllBtn = document.createElement("button");
    deselectAllBtn.type = "button";
    deselectAllBtn.className = "bulk-add-link-btn";
    deselectAllBtn.textContent = "Bỏ chọn";

    actionsWrap.append(selectAllBtn, deselectAllBtn);
    summary.append(statsWrap, actionsWrap);

    const preview = document.createElement("div");
    preview.className = "bulk-add-preview";

    const unmatchedBox = document.createElement("div");
    unmatchedBox.className = "bulk-add-unmatched";
    unmatchedBox.hidden = true;

    body.append(hint, alertBox, textarea, summary, preview, unmatchedBox);

    // Footer
    const footer = document.createElement("div");
    footer.className = "bulk-add-footer";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "bulk-add-btn-secondary";
    clearBtn.textContent = "Xóa nội dung";

    const footerRight = document.createElement("div");
    footerRight.className = "bulk-add-footer-right";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "bulk-add-btn-secondary";
    cancelBtn.textContent = "Đóng";

    const submitBtn = document.createElement("button");
    submitBtn.type = "button";
    submitBtn.className = "bulk-add-btn-primary";
    submitBtn.textContent = "Thêm 0 môn đã chọn";
    submitBtn.disabled = true;

    footerRight.append(cancelBtn, submitBtn);
    footer.append(clearBtn, footerRight);

    modal.append(header, body, footer);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    ui = {
      backdrop,
      modal,
      alertBox,
      textarea,
      summary,
      statsWrap,
      actionsWrap,
      preview,
      unmatchedBox,
      submitBtn,
      clearBtn,
      selectAllBtn,
      deselectAllBtn,
      closeBtn,
      cancelBtn
    };

    bindModalEvents(ui);
    return ui;
  }

  function updateSubmitButton(bridge) {
    if (!ui) return;
    const loaded = !!(bridge && bridge.isLoaded());
    const count = getSelectedCount(lastParsedItems);
    ui.submitBtn.textContent = `Thêm ${count} môn đã chọn`;
    ui.submitBtn.disabled = !loaded || count === 0;
  }

  function renderPreview() {
    if (!ui) return;
    const bridge = getBridge();
    const loaded = !!(bridge && bridge.isLoaded());
    ui.alertBox.hidden = loaded;

    const rawText = ui.textarea.value || "";
    const candidates = extractCandidateCodes(rawText);

    if (!loaded) {
      lastParsedItems = [];
      ui.summary.hidden = true;
      ui.unmatchedBox.hidden = true;
      ui.preview.innerHTML = "";
      const empty = document.createElement("div");
      empty.className = "bulk-add-empty";
      empty.textContent =
        candidates.length > 0
          ? `Đã phát hiện ${candidates.length} mã tiềm năng. Chờ dữ liệu TKB tải xong để đối chiếu.`
          : "Dán nội dung vào ô phía trên để xem trước danh sách môn học.";
      ui.preview.appendChild(empty);
      updateSubmitButton(bridge);
      return;
    }

    const { matchedItems, unmatchedCodes } = classifyCandidates(candidates, bridge);
    lastParsedItems = matchedItems;

    const matchedCount = matchedItems.filter((i) => i.status === "matched").length;
    const otherProgCount = matchedItems.filter((i) => i.status === "other_program").length;
    const existingCount = matchedItems.filter(
      (i) => i.status === "exists" || i.status === "ignored"
    ).length;

    ui.summary.hidden = matchedItems.length === 0 && unmatchedCodes.length === 0;
    ui.statsWrap.innerHTML = "";

    const addStat = (label, value) => {
      const span = document.createElement("span");
      span.className = "bulk-add-stat";
      const strong = document.createElement("strong");
      strong.textContent = String(value);
      span.append(`${label}: `, strong);
      ui.statsWrap.appendChild(span);
    };

    if (matchedItems.length > 0) {
      addStat("Tìm thấy", matchedCount + otherProgCount);
      if (otherProgCount > 0) addStat("CTĐT khác", otherProgCount);
      if (existingCount > 0) addStat("Đã có", existingCount);
    }
    if (unmatchedCodes.length > 0) {
      addStat("Không thấy", unmatchedCodes.length);
    }

    const hasSelectable = matchedItems.some(isSelectable);
    ui.actionsWrap.hidden = !hasSelectable;

    ui.preview.innerHTML = "";
    if (matchedItems.length === 0) {
      const empty = document.createElement("div");
      empty.className = "bulk-add-empty";
      empty.textContent =
        rawText.trim().length > 0
          ? "Không tìm thấy mã học phần nào mở lớp trong dữ liệu TKB hiện tại."
          : "Dán nội dung vào ô phía trên để xem trước danh sách môn học.";
      ui.preview.appendChild(empty);
    } else {
      const frag = document.createDocumentFragment();
      for (const item of matchedItems) {
        frag.appendChild(createCourseRow(item, bridge));
      }
      ui.preview.appendChild(frag);
    }

    if (unmatchedCodes.length > 0) {
      ui.unmatchedBox.hidden = false;
      ui.unmatchedBox.innerHTML = "";

      const uTitle = document.createElement("div");
      uTitle.className = "bulk-add-unmatched-title";
      uTitle.textContent = `Mã học phần không có trong TKB kỳ này (${unmatchedCodes.length}):`;

      const pillsWrap = document.createElement("div");
      pillsWrap.className = "bulk-add-unmatched-codes";
      for (const code of unmatchedCodes) {
        const pill = document.createElement("span");
        pill.className = "bulk-add-unmatched-pill";
        pill.textContent = code;
        pillsWrap.appendChild(pill);
      }
      ui.unmatchedBox.append(uTitle, pillsWrap);
    } else {
      ui.unmatchedBox.hidden = true;
      ui.unmatchedBox.innerHTML = "";
    }

    updateSubmitButton(bridge);
  }

  function createCourseRow(item, bridge) {
    const selectable = isSelectable(item);
    const row = document.createElement("label");
    row.className = selectable ? "bulk-add-row" : "bulk-add-row is-disabled";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "bulk-add-checkbox";
    checkbox.disabled = !selectable;
    checkbox.checked = selectable && selectionState.get(item.code) !== false;
    checkbox.addEventListener("change", () => {
      selectionState.set(item.code, checkbox.checked);
      updateSubmitButton(bridge);
    });

    const codeSpan = document.createElement("span");
    codeSpan.className = "bulk-add-code";
    codeSpan.textContent = item.code;

    const info = document.createElement("div");
    info.className = "bulk-add-info";

    const nameEl = document.createElement("div");
    nameEl.className = "bulk-add-name";
    nameEl.textContent = item.subj?.ua2 || "(Chưa rõ tên học phần)";
    if (item.subj?.ua2) nameEl.title = item.subj.ua2;

    const metaEl = document.createElement("div");
    metaEl.className = "bulk-add-meta";
    const renderMeta = (subj) => {
      if (!subj) return "";
      const creditsText = subj.s29 != null ? `${subj.s29} tín chỉ` : "Không rõ số tín chỉ";
      const classCount = typeof subj.nb3 === "function" ? subj.nb3().length : 0;
      const progLabel = subj.rb1 || bridge.getProgramName(subj.q0d);
      return `${creditsText} • ${classCount} lớp • ${progLabel}`;
    };
    metaEl.textContent = renderMeta(item.subj);

    info.append(nameEl, metaEl);

    const badgeWrap = document.createElement("div");
    badgeWrap.className = "bulk-add-badge-wrap";

    if (item.status === "matched") {
      const badge = document.createElement("span");
      badge.className = "bulk-add-badge bulk-add-badge--ok";
      badge.textContent = bridge.getProgramName(item.chosenProg);
      badgeWrap.appendChild(badge);
    } else if (item.status === "other_program") {
      const badge = document.createElement("span");
      badge.className = "bulk-add-badge bulk-add-badge--warn";
      badge.textContent = `Khác CTĐT (${bridge.getProgramName(item.chosenProg)})`;
      badgeWrap.appendChild(badge);

      if (item.availableProgs.length > 1) {
        const select = document.createElement("select");
        select.className = "bulk-add-prog-select";
        select.setAttribute("aria-label", `Chọn CTĐT cho ${item.code}`);
        for (const prog of item.availableProgs) {
          const opt = document.createElement("option");
          opt.value = prog;
          opt.textContent = bridge.getProgramName(prog);
          opt.selected = prog === item.chosenProg;
          select.appendChild(opt);
        }
        select.addEventListener("change", () => {
          item.chosenProg = select.value;
          chosenProgState.set(item.code, select.value);
          item.subj = safeGetSubject(bridge, item.code, select.value);
          badge.textContent = `Khác CTĐT (${bridge.getProgramName(select.value)})`;
          if (item.subj) {
            nameEl.textContent = item.subj.ua2 || "(Chưa rõ tên học phần)";
            metaEl.textContent = renderMeta(item.subj);
          }
        });
        badgeWrap.appendChild(select);
      }
    } else if (item.status === "exists") {
      const badge = document.createElement("span");
      badge.className = "bulk-add-badge bulk-add-badge--muted";
      badge.textContent = "Đã có";
      badgeWrap.appendChild(badge);
    } else if (item.status === "ignored") {
      const badge = document.createElement("span");
      badge.className = "bulk-add-badge bulk-add-badge--muted";
      badge.textContent = "Đã có (đang bỏ qua)";
      badgeWrap.appendChild(badge);
    }

    row.append(checkbox, codeSpan, info, badgeWrap);
    return row;
  }

  function scheduleRender() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      renderPreview();
    }, 100);
  }

  function resetDraft() {
    selectionState.clear();
    chosenProgState.clear();
    lastParsedItems = [];
    if (ui) {
      ui.textarea.value = "";
    }
  }

  function closeModal() {
    if (!ui) return;
    ui.backdrop.hidden = true;
  }

  function openModal(prefillText) {
    const modalUi = buildModal();
    if (typeof prefillText === "string") {
      selectionState.clear();
      chosenProgState.clear();
      modalUi.textarea.value = prefillText;
    }
    modalUi.backdrop.hidden = false;
    renderPreview();
    setTimeout(() => {
      modalUi.textarea.focus();
    }, 0);
  }

  function handleAddSelected() {
    const bridge = getBridge();
    if (!bridge || !bridge.isLoaded()) {
      bridge?.notify?.("Hãy tải lên thời khóa biểu trước!", false);
      renderPreview();
      return;
    }

    let addedCount = 0;
    for (const item of lastParsedItems) {
      if (!isSelectable(item)) continue;
      if (selectionState.get(item.code) === false) continue;
      if (bridge.hasSubject(item.code) || bridge.isIgnored(item.code)) continue;

      const subj = safeGetSubject(bridge, item.code, item.chosenProg);
      if (subj) {
        bridge.addSubjectObj(subj);
        addedCount++;
      }
    }

    closeModal();
    resetDraft();

    if (addedCount > 0) {
      bridge.notify(`Đã thêm thành công ${addedCount} môn học!`, true);
    } else {
      bridge.notify("Không có môn học mới nào được thêm.", false);
    }
  }

  function bindModalEvents(modalUi) {
    modalUi.textarea.addEventListener("input", scheduleRender);

    modalUi.selectAllBtn.addEventListener("click", () => {
      for (const item of lastParsedItems) {
        if (isSelectable(item)) selectionState.set(item.code, true);
      }
      renderPreview();
    });

    modalUi.deselectAllBtn.addEventListener("click", () => {
      for (const item of lastParsedItems) {
        if (isSelectable(item)) selectionState.set(item.code, false);
      }
      renderPreview();
    });

    modalUi.clearBtn.addEventListener("click", () => {
      resetDraft();
      renderPreview();
      modalUi.textarea.focus();
    });

    modalUi.submitBtn.addEventListener("click", handleAddSelected);
    modalUi.closeBtn.addEventListener("click", closeModal);
    modalUi.cancelBtn.addEventListener("click", closeModal);

    modalUi.backdrop.addEventListener("click", (e) => {
      if (e.target === modalUi.backdrop) closeModal();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && ui && !ui.backdrop.hidden) {
        closeModal();
      }
    });
  }

  function attachControls() {
    const container = document.querySelector("#o84 .e8, .e8");
    if (!container) return;

    if (!document.getElementById(TRIGGER_ID)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = TRIGGER_ID;
      btn.className = "bulk-add-trigger";
      btn.title = "Dán danh sách hoặc nhiều dòng chứa mã học phần để thêm hàng loạt";
      btn.innerHTML = '<i class="fa fa-plus-square ic0"></i>Thêm nhiều môn';
      btn.addEventListener("click", () => openModal());
      container.appendChild(btn);
    }

    const singleInput = container.querySelector('input[type="text"]');
    if (singleInput && !singleInput.dataset.bulkPasteBound) {
      singleInput.dataset.bulkPasteBound = "1";
      singleInput.addEventListener("paste", (e) => {
        const text = (e.clipboardData || window.clipboardData)?.getData("text") || "";
        if (/[\r\n\t]/.test(text)) {
          e.preventDefault();
          openModal(text);
        }
      });
    }
  }

  function init() {
    attachControls();

    const observer = new MutationObserver(() => {
      if (!document.getElementById(TRIGGER_ID)) {
        attachControls();
      }
    });

    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
