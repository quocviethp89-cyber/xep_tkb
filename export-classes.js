(() => {
  "use strict";

  const FORMATS = [
    { id: "dash", label: "Gạch ngang (-)" },
    { id: "tab", label: "Tab (Excel)" },
    { id: "csv", label: "Phẩy (CSV)" },
    { id: "pipe", label: "Gạch đứng (|)" }
  ];

  let ui = null;
  let currentWay = 1;
  let currentRows = [];
  let currentFormat = "dash";
  let includeHeader = false;
  let includeType = false;
  let copyResetTimer = null;

  function escapeCsvCell(value) {
    const str = String(value ?? "");
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function formatRow(fields, format) {
    if (format === "tab") return fields.join("\t");
    if (format === "csv") return fields.map(escapeCsvCell).join(",");
    if (format === "pipe") return fields.join(" | ");
    return fields.join(" - ");
  }

  function buildLines(rows, format, withHeader, withType) {
    const lines = [];
    if (withHeader) {
      const headerFields = ["Mã lớp", "Tên học phần", "Mã học phần"];
      if (withType) headerFields.push("Loại lớp");
      lines.push(formatRow(headerFields, format));
    }

    for (const row of rows) {
      const fields = [row.classId, row.courseName, row.courseCode];
      if (withType) fields.push(row.classType || "");
      lines.push(formatRow(fields, format));
    }

    return lines.join("\n");
  }

  function normalizeRows(rows) {
    return (Array.isArray(rows) ? rows : [])
      .map((r) => ({
        classId: String(r?.classId ?? "").trim(),
        courseName: String(r?.courseName ?? "").trim(),
        courseCode: String(r?.courseCode ?? "").trim(),
        classType: String(r?.classType ?? "").trim()
      }))
      .sort((a, b) => {
        const byCode = a.courseCode.localeCompare(b.courseCode);
        return byCode !== 0 ? byCode : a.classId.localeCompare(b.classId);
      });
  }

  function renderOutput() {
    if (!ui) return;
    ui.badge.textContent = `Cách ${currentWay} • ${currentRows.length} lớp`;
    ui.textarea.value = buildLines(currentRows, currentFormat, includeHeader, includeType);
  }

  function fallbackCopy(textarea) {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    return document.execCommand("copy");
  }

  function setCopiedFeedback() {
    if (!ui) return;
    if (copyResetTimer) clearTimeout(copyResetTimer);
    ui.copyBtn.innerHTML = '<i class="fa fa-check"></i>Đã sao chép!';
    copyResetTimer = setTimeout(() => {
      copyResetTimer = null;
      if (ui) {
        ui.copyBtn.innerHTML = '<i class="fa fa-clone"></i>Sao chép tất cả';
      }
    }, 1500);
  }

  function handleCopy() {
    if (!ui) return;
    const text = ui.textarea.value;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard
        .writeText(text)
        .then(setCopiedFeedback)
        .catch(() => {
          if (fallbackCopy(ui.textarea)) setCopiedFeedback();
        });
    } else if (fallbackCopy(ui.textarea)) {
      setCopiedFeedback();
    }
  }

  function triggerDownload(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handleDownloadTxt() {
    if (!ui) return;
    triggerDownload(
      `tkb-cach-${currentWay}.txt`,
      ui.textarea.value,
      "text/plain;charset=utf-8"
    );
  }

  function handleDownloadCsv() {
    const csvText = buildLines(currentRows, "csv", includeHeader, includeType);
    triggerDownload(
      `tkb-cach-${currentWay}.csv`,
      "\uFEFF" + csvText,
      "text/csv;charset=utf-8"
    );
  }

  function closeModal() {
    if (!ui) return;
    ui.backdrop.hidden = true;
  }

  function buildModal() {
    if (ui) return ui;

    const backdrop = document.createElement("div");
    backdrop.className = "export-classes-backdrop";
    backdrop.hidden = true;

    const modal = document.createElement("div");
    modal.className = "export-classes-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "tkb-export-classes-title");

    // Header
    const header = document.createElement("div");
    header.className = "export-classes-header";

    const titleWrap = document.createElement("div");
    titleWrap.className = "export-classes-title-wrap";

    const title = document.createElement("h3");
    title.className = "export-classes-title";
    title.id = "tkb-export-classes-title";
    title.textContent = "Xuất danh sách lớp đã chọn";

    const badge = document.createElement("span");
    badge.className = "export-classes-badge";
    badge.textContent = "Cách 1 • 0 lớp";

    titleWrap.append(title, badge);

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "export-classes-close";
    closeBtn.setAttribute("aria-label", "Đóng");
    closeBtn.innerHTML = '<i class="fa fa-times"></i>';

    header.append(titleWrap, closeBtn);

    // Body
    const body = document.createElement("div");
    body.className = "export-classes-body";

    const controls = document.createElement("div");
    controls.className = "export-classes-controls";

    const formatGroup = document.createElement("div");
    formatGroup.className = "export-classes-group";

    const formatLabel = document.createElement("span");
    formatLabel.className = "export-classes-group-label";
    formatLabel.textContent = "Định dạng dòng:";
    formatGroup.appendChild(formatLabel);

    for (const fmt of FORMATS) {
      const pill = document.createElement("label");
      pill.className = "export-classes-pill";

      const radio = document.createElement("input");
      radio.type = "radio";
      radio.name = "tkb-export-format";
      radio.value = fmt.id;
      radio.checked = fmt.id === currentFormat;
      radio.addEventListener("change", () => {
        if (radio.checked) {
          currentFormat = fmt.id;
          renderOutput();
        }
      });

      pill.append(radio, document.createTextNode(fmt.label));
      formatGroup.appendChild(pill);
    }

    const optionGroup = document.createElement("div");
    optionGroup.className = "export-classes-group";

    const headerLabel = document.createElement("label");
    headerLabel.className = "export-classes-check";
    const headerCb = document.createElement("input");
    headerCb.type = "checkbox";
    headerCb.checked = includeHeader;
    headerCb.addEventListener("change", () => {
      includeHeader = headerCb.checked;
      renderOutput();
    });
    headerLabel.append(headerCb, document.createTextNode("Kèm dòng tiêu đề"));

    const typeLabel = document.createElement("label");
    typeLabel.className = "export-classes-check";
    const typeCb = document.createElement("input");
    typeCb.type = "checkbox";
    typeCb.checked = includeType;
    typeCb.addEventListener("change", () => {
      includeType = typeCb.checked;
      renderOutput();
    });
    typeLabel.append(typeCb, document.createTextNode("Kèm loại lớp (LT/BT/TN)"));

    optionGroup.append(headerLabel, typeLabel);
    controls.append(formatGroup, optionGroup);

    const textarea = document.createElement("textarea");
    textarea.className = "export-classes-textarea";
    textarea.readOnly = true;
    textarea.setAttribute("aria-label", "Danh sách mã lớp, tên học phần và mã học phần");

    body.append(controls, textarea);

    // Footer
    const footer = document.createElement("div");
    footer.className = "export-classes-footer";

    const footerLeft = document.createElement("div");
    footerLeft.className = "export-classes-footer-left";

    const txtBtn = document.createElement("button");
    txtBtn.type = "button";
    txtBtn.className = "export-classes-btn-secondary";
    txtBtn.textContent = "Tải .txt";

    const csvBtn = document.createElement("button");
    csvBtn.type = "button";
    csvBtn.className = "export-classes-btn-secondary";
    csvBtn.textContent = "Tải .csv";

    footerLeft.append(txtBtn, csvBtn);

    const footerRight = document.createElement("div");
    footerRight.className = "export-classes-footer-right";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "export-classes-btn-secondary";
    cancelBtn.textContent = "Đóng";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "export-classes-btn-primary";
    copyBtn.innerHTML = '<i class="fa fa-clone"></i>Sao chép tất cả';

    footerRight.append(cancelBtn, copyBtn);
    footer.append(footerLeft, footerRight);

    modal.append(header, body, footer);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    copyBtn.addEventListener("click", handleCopy);
    txtBtn.addEventListener("click", handleDownloadTxt);
    csvBtn.addEventListener("click", handleDownloadCsv);
    closeBtn.addEventListener("click", closeModal);
    cancelBtn.addEventListener("click", closeModal);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && ui && !ui.backdrop.hidden) {
        closeModal();
      }
    });

    ui = { backdrop, modal, badge, textarea, copyBtn };
    return ui;
  }

  window.__tkbExportClasses = {
    open(wayIndex, rows) {
      const modalUi = buildModal();
      currentWay = wayIndex || 1;
      currentRows = normalizeRows(rows);
      modalUi.backdrop.hidden = false;
      renderOutput();
      setTimeout(() => {
        modalUi.textarea.focus();
      }, 0);
    }
  };
})();
