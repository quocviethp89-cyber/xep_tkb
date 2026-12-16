(() => {
  "use strict";

  const DRAG_THRESHOLD_PX = 6;
  const SLOT_MATCH_TOLERANCE_MIN = 15;

  let floatingEl = null;
  let floatingTitleEl = null;
  let floatingSubEl = null;
  let toastEl = null;
  let toastTimer = null;
  let pickerUi = null;

  function getBridge() {
    return window.__tkbScheduleBridge || null;
  }

  function dayLabel(dayNum) {
    const num = Number(dayNum);
    return num === 8 ? "Chủ nhật" : `Thứ ${num}`;
  }

  function formatMin(minutes) {
    const bridge = getBridge();
    if (bridge && typeof bridge.formatTime === "function") {
      return bridge.formatTime(minutes);
    }
    const m = minutes % 60;
    const h = (minutes - m) / 60;
    return `${h}h${m < 10 ? "0" : ""}${m}`;
  }

  function sameIdSet(a, b) {
    if (a.length !== b.length) return false;
    const setA = new Set(a);
    if (setA.size !== b.length) return false;
    return b.every((id) => setA.has(id));
  }

  function showToast(message, isSuccess = true) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.className = "drag-reschedule-toast";
      toastEl.hidden = true;
      document.body.appendChild(toastEl);
    }
    if (toastTimer) clearTimeout(toastTimer);
    toastEl.textContent = message;
    toastEl.className = `drag-reschedule-toast ${
      isSuccess ? "drag-reschedule-toast--ok" : "drag-reschedule-toast--error"
    }`;
    toastEl.hidden = false;
    toastTimer = setTimeout(() => {
      toastTimer = null;
      if (toastEl) toastEl.hidden = true;
    }, 3200);
  }

  function ensureFloatingPreview() {
    if (floatingEl) return;
    floatingEl = document.createElement("div");
    floatingEl.className = "drag-floating-preview drag-floating-preview--outside";
    floatingEl.hidden = true;

    floatingTitleEl = document.createElement("div");
    floatingTitleEl.className = "drag-floating-title";

    floatingSubEl = document.createElement("div");
    floatingSubEl.className = "drag-floating-sub";

    floatingEl.append(floatingTitleEl, floatingSubEl);
    document.body.appendChild(floatingEl);
  }

  function updateFloatingPreview(clientX, clientY, variant, title, subtitle) {
    ensureFloatingPreview();
    floatingEl.className = `drag-floating-preview drag-floating-preview--${variant}`;
    floatingTitleEl.textContent = title;
    floatingSubEl.textContent = subtitle || "";
    floatingSubEl.hidden = !subtitle;
    floatingEl.hidden = false;

    const pad = 16;
    const rect = floatingEl.getBoundingClientRect();
    let left = clientX + pad;
    let top = clientY + pad;
    if (left + rect.width > window.innerWidth - 8) {
      left = Math.max(8, clientX - rect.width - pad);
    }
    if (top + rect.height > window.innerHeight - 8) {
      top = Math.max(8, clientY - rect.height - pad);
    }
    floatingEl.style.left = `${left}px`;
    floatingEl.style.top = `${top}px`;
  }

  function hideFloatingPreview() {
    if (floatingEl) floatingEl.hidden = true;
  }

  function buildPickerModal() {
    if (pickerUi) return pickerUi;

    const backdrop = document.createElement("div");
    backdrop.className = "drag-picker-backdrop";
    backdrop.hidden = true;

    const modal = document.createElement("div");
    modal.className = "drag-picker-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");

    const header = document.createElement("div");
    header.className = "drag-picker-header";

    const title = document.createElement("h3");
    title.className = "drag-picker-title";
    title.textContent = "Chọn mã lớp thay thế";

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "drag-picker-close";
    closeBtn.setAttribute("aria-label", "Đóng");
    closeBtn.innerHTML = '<i class="fa fa-times"></i>';

    header.append(title, closeBtn);

    const body = document.createElement("div");
    body.className = "drag-picker-body";

    const subtitle = document.createElement("div");
    subtitle.className = "drag-picker-subtitle";

    const list = document.createElement("div");
    list.className = "drag-picker-list";

    body.append(subtitle, list);

    const footer = document.createElement("div");
    footer.className = "drag-picker-footer";

    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "drag-picker-cancel-btn";
    cancelBtn.textContent = "Đóng";
    footer.appendChild(cancelBtn);

    modal.append(header, body, footer);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    const close = () => {
      backdrop.hidden = true;
    };

    closeBtn.addEventListener("click", close);
    cancelBtn.addEventListener("click", close);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !backdrop.hidden) close();
    });

    pickerUi = { backdrop, title, subtitle, list, close };
    return pickerUi;
  }

  function openPickerModal({ draggedCls, day, startMin, endMin, options, onChoose }) {
    const ui = buildPickerModal();
    const hasOnlyConflict = options.every((o) => o.conflictsWith.length > 0);
    ui.title.textContent = hasOnlyConflict
      ? `Cảnh báo trùng lịch (${draggedCls.ba5.id})`
      : `Chọn lớp thay thế (${draggedCls.ba5.id})`;
    ui.subtitle.textContent = `${draggedCls.ba5.ua2} • ${dayLabel(day)}, ${formatMin(
      startMin
    )} - ${formatMin(endMin)}`;

    ui.list.innerHTML = "";
    for (const opt of options) {
      const hasConflict = opt.conflictsWith.length > 0;
      const item = document.createElement("div");
      item.className = `drag-picker-item${hasConflict ? " is-conflict" : ""}`;

      const info = document.createElement("div");
      info.className = "drag-picker-item-info";

      const codeEl = document.createElement("div");
      codeEl.className = "drag-picker-item-code";
      codeEl.textContent = `${opt.primaryClass.id} (${opt.primaryClass.q38 || ""})`;

      const metaEl = document.createElement("div");
      metaEl.className = "drag-picker-item-meta";
      const sessionsText = opt.primaryClass
        .u0()
        .map(([d, s, e]) => `${dayLabel(d)} ${formatMin(s)}-${formatMin(e)}`)
        .join("; ");
      metaEl.textContent = opt.extraLabel ? `${opt.extraLabel} • ${sessionsText}` : sessionsText;

      info.append(codeEl, metaEl);

      if (hasConflict) {
        const conflictEl = document.createElement("div");
        conflictEl.className = "drag-picker-item-conflict";
        conflictEl.textContent = `Trùng lịch với lớp: ${opt.conflictsWith.join(", ")}`;
        info.appendChild(conflictEl);
      }

      const chooseBtn = document.createElement("button");
      chooseBtn.type = "button";
      chooseBtn.className = `drag-picker-choose-btn${hasConflict ? " is-conflict" : ""}`;
      chooseBtn.textContent = hasConflict ? "Vẫn đổi (trùng lịch)" : "Chọn lớp này";
      chooseBtn.addEventListener("click", () => {
        ui.close();
        onChoose(opt);
      });

      item.append(info, chooseBtn);
      ui.list.appendChild(item);
    }

    ui.backdrop.hidden = false;
  }

  function computeConflicts(addIds, removeIds, currentIds, bridge) {
    const removeSet = new Set(removeIds);
    const remainingIds = currentIds.filter((id) => !removeSet.has(id));

    const optBitmap = bridge.createBitmap();
    for (const addId of addIds) {
      const cls = bridge.getClass(addId);
      if (cls) optBitmap.z54(cls.dc7(), true);
    }

    const conflicts = [];
    for (const remId of remainingIds) {
      const remCls = bridge.getClass(remId);
      if (remCls && remCls.dc7().s4e(optBitmap)) {
        conflicts.push(remId);
      }
    }
    return { conflicts, newIds: [...remainingIds, ...addIds] };
  }

  function pickBestPairedBt(ltCls, removeIds, currentIds, bridge) {
    const attached = ltCls.i08().filter((bt) => bt.p1());
    if (attached.length === 0) return null;

    let best = null;
    let bestScore = -1;
    for (const bt of attached) {
      const { conflicts } = computeConflicts([ltCls.id, bt.id], removeIds, currentIds, bridge);
      const score = (conflicts.length === 0 ? 4 : 0) + (bt.j55() ? 2 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = bt;
      }
    }
    return best || attached[0];
  }

  /**
   * Build all candidate replacement options and group them by (day, startMin, endMin) slots.
   */
  function buildSwapOptions(draggedCls, currentIds, bridge) {
    const subj = draggedCls.ba5;
    const rawOptions = [];

    const parentLt =
      draggedCls.v33 === "zf77" && draggedCls.u94 && currentIds.includes(draggedCls.u94)
        ? bridge.getClass(draggedCls.u94)
        : null;

    if (parentLt) {
      // Paired BT dragged: sibling BTs under same LT, other LT+BT pairs, or LT+BT
      for (const bt of parentLt.i08()) {
        rawOptions.push({
          primaryClass: bt,
          removeIds: [draggedCls.id],
          addIds: [bt.id],
          extraLabel: `Cùng LT ${parentLt.id}`
        });
      }
      for (const otherLt of subj.pa3("a80a")) {
        if (otherLt.id === parentLt.id || !otherLt.p1()) continue;
        for (const bt of otherLt.i08()) {
          rawOptions.push({
            primaryClass: bt,
            removeIds: [parentLt.id, draggedCls.id],
            addIds: [otherLt.id, bt.id],
            extraLabel: `Đổi kèm LT ${otherLt.id}`
          });
        }
      }
      for (const ltbt of subj.pa3("rd33")) {
        rawOptions.push({
          primaryClass: ltbt,
          removeIds: [parentLt.id, draggedCls.id],
          addIds: [ltbt.id],
          extraLabel: "Đổi sang LT+BT"
        });
      }
    } else if (draggedCls.v33 === "a80a") {
      // LT dragged: swap LT along with paired BT (if any), or switch to LT+BT
      const pairedBtIds = currentIds.filter((id) => {
        const c = bridge.getClass(id);
        return c && c.v33 === "zf77" && c.u94 === draggedCls.id;
      });
      const removeIds = [draggedCls.id, ...pairedBtIds];

      for (const otherLt of subj.pa3("a80a")) {
        const bestBt = pickBestPairedBt(otherLt, removeIds, currentIds, bridge);
        if (bestBt) {
          rawOptions.push({
            primaryClass: otherLt,
            removeIds,
            addIds: [otherLt.id, bestBt.id],
            extraLabel: `Kèm BT ${bestBt.id}`
          });
        } else {
          rawOptions.push({
            primaryClass: otherLt,
            removeIds,
            addIds: [otherLt.id],
            extraLabel: ""
          });
        }
      }
      for (const ltbt of subj.pa3("rd33")) {
        rawOptions.push({
          primaryClass: ltbt,
          removeIds,
          addIds: [ltbt.id],
          extraLabel: "Đổi sang LT+BT"
        });
      }
    } else if (draggedCls.v33 === "rd33" || draggedCls.v33 === "zf77") {
      const removeIds = [draggedCls.id];
      for (const ltbt of subj.pa3("rd33")) {
        rawOptions.push({
          primaryClass: ltbt,
          removeIds,
          addIds: [ltbt.id],
          extraLabel: ""
        });
      }
      for (const standaloneBt of subj.y4()) {
        rawOptions.push({
          primaryClass: standaloneBt,
          removeIds,
          addIds: [standaloneBt.id],
          extraLabel: ""
        });
      }
      for (const lt of subj.pa3("a80a")) {
        const bestBt = pickBestPairedBt(lt, removeIds, currentIds, bridge);
        rawOptions.push({
          primaryClass: lt,
          removeIds,
          addIds: bestBt ? [lt.id, bestBt.id] : [lt.id],
          extraLabel: bestBt ? `Kèm BT ${bestBt.id}` : ""
        });
      }
    } else if (draggedCls.v33 === "y106") {
      for (const tn of subj.pa3("y106")) {
        rawOptions.push({
          primaryClass: tn,
          removeIds: [draggedCls.id],
          addIds: [tn.id],
          extraLabel: ""
        });
      }
    } else {
      for (const cls of subj.pa3("o02")) {
        rawOptions.push({
          primaryClass: cls,
          removeIds: [draggedCls.id],
          addIds: [cls.id],
          extraLabel: ""
        });
      }
    }

    const seenKeys = new Set();
    const evaluated = [];

    for (const opt of rawOptions) {
      if (!opt.primaryClass || !opt.primaryClass.p1()) continue;
      if (opt.primaryClass.u0().length === 0) continue;

      const { conflicts, newIds } = computeConflicts(
        opt.addIds,
        opt.removeIds,
        currentIds,
        bridge
      );
      if (sameIdSet(newIds, currentIds)) continue;

      const dedupKey = `${opt.primaryClass.id}::${[...newIds].sort().join(",")}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);

      evaluated.push({
        primaryClass: opt.primaryClass,
        removeIds: opt.removeIds,
        addIds: opt.addIds,
        newIds,
        conflictsWith: conflicts,
        extraLabel: opt.extraLabel || ""
      });
    }

    evaluated.sort((a, b) => {
      const aConf = a.conflictsWith.length > 0 ? 1 : 0;
      const bConf = b.conflictsWith.length > 0 ? 1 : 0;
      if (aConf !== bConf) return aConf - bConf;

      const aEn = a.primaryClass.j55() ? 0 : 1;
      const bEn = b.primaryClass.j55() ? 0 : 1;
      if (aEn !== bEn) return aEn - bEn;

      return a.primaryClass.id.localeCompare(b.primaryClass.id);
    });

    const slotMap = new Map();
    for (const opt of evaluated) {
      for (const [day, startMin, endMin] of opt.primaryClass.u0()) {
        if (!day || !startMin || !endMin) continue;
        const key = `${day}-${startMin}-${endMin}`;
        if (!slotMap.has(key)) {
          slotMap.set(key, {
            key,
            day,
            startMin,
            endMin,
            options: [],
            ghostEl: null
          });
        }
        slotMap.get(key).options.push(opt);
      }
    }

    return Array.from(slotMap.values());
  }

  function renderGhostZones(gridEl, slots) {
    const minStart = Number(gridEl.dataset.minStart) || 405;
    const minEnd = Number(gridEl.dataset.minEnd) || 1050;
    const span = Math.max(1, minEnd - minStart);

    const createdGhosts = [];
    const colMap = new Map();
    for (const col of gridEl.querySelectorAll(".hd1[data-day]")) {
      const j31 = col.querySelector(".j31");
      if (j31) colMap.set(Number(col.dataset.day), j31);
    }

    for (const slot of slots) {
      const j31 = colMap.get(slot.day);
      if (!j31) continue;

      const hasValid = slot.options.some((o) => o.conflictsWith.length === 0);
      const best = slot.options[0];
      const extraCount = slot.options.length - 1;

      const topPct = Math.max(0, Math.min(92, ((slot.startMin - minStart) / span) * 100));
      const rawHeight = ((slot.endMin - slot.startMin) / span) * 100;
      const heightPct = Math.max(5, Math.min(100 - topPct, rawHeight));

      const ghost = document.createElement("div");
      ghost.className = `drag-slot-ghost ${
        hasValid ? "drag-slot-ghost--ok" : "drag-slot-ghost--conflict"
      }`;
      ghost.style.top = `${topPct}%`;
      ghost.style.height = `${heightPct}%`;

      const titleEl = document.createElement("div");
      titleEl.className = "drag-slot-ghost-title";
      titleEl.textContent =
        extraCount > 0 ? `${best.primaryClass.id} (+${extraCount})` : best.primaryClass.id;

      const timeEl = document.createElement("div");
      timeEl.className = "drag-slot-ghost-time";
      timeEl.textContent = `${formatMin(slot.startMin)}-${formatMin(slot.endMin)}`;

      ghost.append(titleEl, timeEl);
      j31.appendChild(ghost);
      slot.ghostEl = ghost;
      createdGhosts.push(ghost);
    }

    return createdGhosts;
  }

  function findHoveredSlot(gridEl, slots, clientX, clientY, draggedCls) {
    const minStart = Number(gridEl.dataset.minStart) || 405;
    const minEnd = Number(gridEl.dataset.minEnd) || 1050;
    const span = Math.max(1, minEnd - minStart);

    const cols = gridEl.querySelectorAll(".hd1[data-day]");
    for (const col of cols) {
      const colRect = col.getBoundingClientRect();
      if (clientX < colRect.left || clientX > colRect.right) continue;

      const j31 = col.querySelector(".j31");
      if (!j31) continue;
      const j31Rect = j31.getBoundingClientRect();
      if (clientY < j31Rect.top || clientY > j31Rect.bottom) {
        return { kind: "outside" };
      }

      const day = Number(col.dataset.day);
      const ratio = Math.max(0, Math.min(1, (clientY - j31Rect.top) / Math.max(1, j31Rect.height)));
      const hoveredMin = Math.round(minStart + ratio * span);

      const inSource = draggedCls
        .u0()
        .some(([d, s, e]) => d === day && hoveredMin >= s && hoveredMin <= e);
      if (inSource) {
        return { kind: "same", day, hoveredMin };
      }

      const candidates = slots.filter((slot) => {
        if (slot.day !== day) return false;
        return (
          hoveredMin >= slot.startMin - SLOT_MATCH_TOLERANCE_MIN &&
          hoveredMin <= slot.endMin + SLOT_MATCH_TOLERANCE_MIN
        );
      });

      if (candidates.length > 0) {
        candidates.sort((a, b) => {
          const aExact = hoveredMin >= a.startMin && hoveredMin <= a.endMin ? 0 : 1;
          const bExact = hoveredMin >= b.startMin && hoveredMin <= b.endMin ? 0 : 1;
          if (aExact !== bExact) return aExact - bExact;
          const aDist = Math.abs(hoveredMin - (a.startMin + a.endMin) / 2);
          const bDist = Math.abs(hoveredMin - (b.startMin + b.endMin) / 2);
          return aDist - bDist;
        });

        const slot = candidates[0];
        const hasValid = slot.options.some((o) => o.conflictsWith.length === 0);
        return {
          kind: hasValid ? "available" : "conflict",
          day,
          hoveredMin,
          slot
        };
      }

      return { kind: "unavailable", day, hoveredMin };
    }

    return { kind: "outside" };
  }

  function pickPrimaryDraggedClass(classIds, bridge) {
    const classes = classIds.map((id) => bridge.getClass(id)).filter(Boolean);
    if (classes.length === 0) return null;
    return (
      classes.find((c) => c.v33 === "a80a") ||
      classes.find((c) => c.v33 === "rd33") ||
      classes[0]
    );
  }

  function insertControlBar(ctx) {
    const g34 = ctx.container.querySelector(".g34");
    if (!g34) return;

    const existing = ctx.container.querySelector(".drag-reschedule-bar");
    if (existing) existing.remove();

    const bar = document.createElement("div");
    bar.className = "drag-reschedule-bar";

    const hint = document.createElement("div");
    hint.className = "drag-reschedule-hint";
    hint.textContent =
      "Mẹo: Kéo và thả một ô lớp học sang thứ hoặc khung giờ khác để đổi sang lớp phù hợp.";

    const actions = document.createElement("div");
    actions.className = "drag-reschedule-actions";

    if (ctx.isModified()) {
      const badge = document.createElement("span");
      badge.className = "drag-modified-badge";
      badge.textContent = "Đã chỉnh sửa";

      const resetBtn = document.createElement("button");
      resetBtn.type = "button";
      resetBtn.className = "drag-reset-btn";
      resetBtn.textContent = `Khôi phục Cách ${ctx.wayIndex + 1}`;
      resetBtn.addEventListener("click", () => {
        ctx.resetClasses();
        showToast(`Đã khôi phục lịch gốc Cách ${ctx.wayIndex + 1}.`, true);
      });

      actions.append(badge, resetBtn);
    }

    bar.append(hint, actions);
    g34.insertAdjacentElement("afterend", bar);
  }

  function attach(ctx) {
    const bridge = getBridge();
    if (!bridge || !ctx || !ctx.container || !ctx.gridEl) return;

    insertControlBar(ctx);

    const gridEl = ctx.gridEl;
    if (gridEl.dataset.dragBound === "1") return;
    gridEl.dataset.dragBound = "1";

    let suppressClickUntil = 0;

    gridEl.addEventListener(
      "click",
      (e) => {
        if (Date.now() < suppressClickUntil) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true
    );

    gridEl.addEventListener("pointerdown", (downEvt) => {
      if (downEvt.button !== 0) return;
      if (downEvt.target.closest("button, .i62")) return;

      const blockEl = downEvt.target.closest(".r97[data-class-ids]");
      if (!blockEl || !gridEl.contains(blockEl)) return;

      const classIds = (blockEl.dataset.classIds || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const draggedCls = pickPrimaryDraggedClass(classIds, bridge);
      if (!draggedCls || !draggedCls.ba5) return;

      const startX = downEvt.clientX;
      const startY = downEvt.clientY;
      let isDragging = false;
      let slots = [];
      let ghostEls = [];
      let hoveredGhost = null;
      let lastHit = { kind: "outside" };

      const applyOption = (opt) => {
        ctx.applyClasses(opt.newIds);
        const suffix = opt.extraLabel ? ` (${opt.extraLabel})` : "";
        showToast(
          `Đã đổi ${draggedCls.id} → ${opt.primaryClass.id} • ${draggedCls.ba5.ua2}${suffix}`,
          true
        );
      };

      const startDrag = (evt) => {
        isDragging = true;
        document.body.classList.add("tkb-dragging");
        blockEl.classList.add("is-drag-source");

        const currentIds = ctx.getClasses();
        slots = buildSwapOptions(draggedCls, currentIds, bridge);
        ghostEls = renderGhostZones(gridEl, slots);
        onPointerMove(evt);
      };

      const onPointerMove = (moveEvt) => {
        const dx = moveEvt.clientX - startX;
        const dy = moveEvt.clientY - startY;
        if (!isDragging) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
          startDrag(moveEvt);
          return;
        }

        moveEvt.preventDefault();
        lastHit = findHoveredSlot(
          gridEl,
          slots,
          moveEvt.clientX,
          moveEvt.clientY,
          draggedCls
        );

        if (hoveredGhost) {
          hoveredGhost.classList.remove("is-hovered");
          hoveredGhost = null;
        }

        if (lastHit.kind === "available" || lastHit.kind === "conflict") {
          const slot = lastHit.slot;
          if (slot.ghostEl) {
            slot.ghostEl.classList.add("is-hovered");
            hoveredGhost = slot.ghostEl;
          }
          const best = slot.options[0];
          const extra = slot.options.length > 1 ? ` (+${slot.options.length - 1} lựa chọn)` : "";
          const timeText = `${dayLabel(slot.day)}, ${formatMin(slot.startMin)} - ${formatMin(
            slot.endMin
          )}`;

          if (lastHit.kind === "available") {
            const sub = best.extraLabel ? `${timeText} • ${best.extraLabel}` : timeText;
            updateFloatingPreview(
              moveEvt.clientX,
              moveEvt.clientY,
              "ok",
              `Mã lớp mới: ${best.primaryClass.id}${extra}`,
              sub
            );
          } else {
            updateFloatingPreview(
              moveEvt.clientX,
              moveEvt.clientY,
              "conflict",
              `Mã lớp mới: ${best.primaryClass.id} (Trùng lịch)`,
              `${timeText} • Trùng: ${best.conflictsWith.join(", ")}`
            );
          }
        } else if (lastHit.kind === "unavailable") {
          updateFloatingPreview(
            moveEvt.clientX,
            moveEvt.clientY,
            "unavailable",
            `Không có lớp vào ${dayLabel(lastHit.day)}, ${formatMin(lastHit.hoveredMin)}`,
            `${draggedCls.ba5.id} • ${draggedCls.ba5.ua2}`
          );
        } else if (lastHit.kind === "same") {
          updateFloatingPreview(
            moveEvt.clientX,
            moveEvt.clientY,
            "same",
            `Giữ nguyên lớp ${draggedCls.id}`,
            `${draggedCls.ba5.id} • ${draggedCls.ba5.ua2}`
          );
        } else {
          updateFloatingPreview(
            moveEvt.clientX,
            moveEvt.clientY,
            "outside",
            `Đang kéo ${draggedCls.id} (${draggedCls.ba5.id})`,
            "Thả vào một ô thứ/giờ trên thời khóa biểu"
          );
        }
      };

      const finishDrag = (endEvt) => {
        document.removeEventListener("pointermove", onPointerMove, true);
        document.removeEventListener("pointerup", finishDrag, true);
        document.removeEventListener("pointercancel", cancelDrag, true);

        if (!isDragging) return;

        suppressClickUntil = Date.now() + 250;
        document.body.classList.remove("tkb-dragging");
        blockEl.classList.remove("is-drag-source");
        hideFloatingPreview();
        for (const ghost of ghostEls) ghost.remove();

        if (endEvt) {
          lastHit = findHoveredSlot(
            gridEl,
            slots,
            endEvt.clientX,
            endEvt.clientY,
            draggedCls
          );
        }

        if (lastHit.kind === "available") {
          const nonConflicting = lastHit.slot.options.filter(
            (o) => o.conflictsWith.length === 0
          );
          if (nonConflicting.length === 1) {
            applyOption(nonConflicting[0]);
          } else {
            openPickerModal({
              draggedCls,
              day: lastHit.slot.day,
              startMin: lastHit.slot.startMin,
              endMin: lastHit.slot.endMin,
              options: nonConflicting,
              onChoose: applyOption
            });
          }
        } else if (lastHit.kind === "conflict") {
          openPickerModal({
            draggedCls,
            day: lastHit.slot.day,
            startMin: lastHit.slot.startMin,
            endMin: lastHit.slot.endMin,
            options: lastHit.slot.options,
            onChoose: applyOption
          });
        } else if (lastHit.kind === "unavailable") {
          showToast(
            `Không có lớp ${draggedCls.ba5.id} (${draggedCls.ba5.ua2}) vào ${dayLabel(
              lastHit.day
            )}, khung giờ ${formatMin(lastHit.hoveredMin)}!`,
            false
          );
        }
      };

      const cancelDrag = () => {
        lastHit = { kind: "outside" };
        finishDrag(null);
      };

      document.addEventListener("pointermove", onPointerMove, true);
      document.addEventListener("pointerup", finishDrag, true);
      document.addEventListener("pointercancel", cancelDrag, true);
    });
  }

  window.__tkbDragReschedule = { attach };
})();
