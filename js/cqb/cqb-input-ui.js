(function () {
  "use strict";

  window.Taktik = window.Taktik || {};

  const state = window.Taktik.state;
  const cCfg = window.Taktik.cqbConfig;
  const cState = window.Taktik.cqbState;

  function m() { return window.Taktik.map; }
  function ui() { return window.Taktik.ui; }
  function eng() { return window.Taktik.cqbEngine; }
  function rnd() { return window.Taktik.cqbRender; }

  let panDrag = null;
  let lastClickTime = 0;
  let lastClickedId = null;
  let lastPlatoonKey = 0;
  let lastPlatoonPressTime = 0;
  let hudTimer = 0;
  const pressedKeys = new Set();
  const activePointers = new Map();
  let longPressTimer = null;
  let longPressFired = false;

  function clearLongPressTimer() {
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
  }

  function syncMapDragMode() {
    const map = m().getMap();
    const mapEl = document.getElementById("map");
    const selecting = state.mode === "cqb" && cState.touchMode === "select";
    if (map) {
      if (selecting) map.dragging.disable();
      else map.dragging.enable();
    }
    if (mapEl) {
      mapEl.style.touchAction = selecting ? "none" : "";
    }
  }

  function enterCqbUi() {
    if (ui() && ui().closeAllDrawers) ui().closeAllDrawers();
    document.getElementById("bottom-command-bar").style.display = "none";
    document.getElementById("hq-panel").style.display = "none";
    document.getElementById("unit-panel").style.display = "none";
    document.getElementById("coalition-bar").style.display = "none";
    document.getElementById("cqb-top-strip").style.display = "flex";
    document.getElementById("cqb-bottom-bar").style.display = "flex";
    const orbat = document.getElementById("cqb-orbat-panel");
    if (orbat) {
      orbat.style.display = "flex";
      cState.orbatCollapsed = window.innerWidth < 768;
      orbat.classList.toggle("collapsed", cState.orbatCollapsed);
      const tgl = document.getElementById("btn-cqb-orbat-toggle");
      if (tgl) tgl.textContent = cState.orbatCollapsed ? "▶" : "◀";
    }
    syncMapDragMode();
    refreshCqbUi();
  }

  function leaveCqbUi() {
    document.getElementById("cqb-top-strip").style.display = "none";
    document.getElementById("cqb-bottom-bar").style.display = "none";
    const orbat = document.getElementById("cqb-orbat-panel");
    if (orbat) orbat.style.display = "none";
    document.getElementById("bottom-command-bar").style.display = "flex";
    const badge = document.getElementById("terrain-cursor-badge");
    if (badge) badge.style.display = "none";
    const map = m().getMap();
    if (map) map.dragging.enable();
    const mapEl = document.getElementById("map");
    if (mapEl) mapEl.style.touchAction = "";
    activePointers.clear();
    clearLongPressTimer();
    longPressFired = false;
    pressedKeys.clear();
  }

  function selectPlatoon(platoonNum) {
    const now = performance.now();
    const doubleTap = lastPlatoonKey === platoonNum && now - lastPlatoonPressTime < 450;
    lastPlatoonKey = platoonNum;
    lastPlatoonPressTime = now;

    cState.selectedIds.clear();
    const list = [];
    cState.entities.forEach((e) => {
      if (e.companyId === "blue_player" && e.status === "alive" && e.platoon === platoonNum) {
        cState.selectedIds.add(e.id);
        list.push(e);
      }
    });
    if (list.length > 0 && doubleTap) {
      const avgLat = list.reduce((s, u) => s + u.lat, 0) / list.length;
      const avgLng = list.reduce((s, u) => s + u.lng, 0) / list.length;
      m().panTo(avgLat, avgLng);
    }
    refreshCqbUi();
  }

  function selectSquad(squadId, additive) {
    if (!additive) cState.selectedIds.clear();
    cState.entities.forEach((e) => {
      if (e.companyId === "blue_player" && e.status === "alive" && e.squadId === squadId) {
        cState.selectedIds.add(e.id);
      }
    });
    refreshCqbUi();
  }

  function findNearestCqbEntityAt(px, py, faction, maxPx, playerOnly) {
    let best = null;
    let bestD = maxPx || 16;
    for (let i = 0; i < cState.entities.length; i++) {
      const e = cState.entities[i];
      if (e.faction !== faction || e.status !== "alive") continue;
      if (playerOnly && e.companyId !== "blue_player") continue;
      if (faction === "red" && !eng().isSpottedByFaction(e, "blue")) continue;
      const pt = m().latLngToPt(e.lat, e.lng);
      const d = Math.hypot(pt.x - px, pt.y - py);
      if (d <= bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  function handleOrderAtScreenPoint(px, py) {
    if (cState.selectedIds.size === 0) return;
    const ids = Array.from(cState.selectedIds);
    const enemy = findNearestCqbEntityAt(px, py, "red", 18, false);
    if (enemy) {
      eng().issueAttackOrder(ids, enemy);
      ui().toast(`🎯 Вогонь по цілі: ${enemy.name}`);
      return;
    }

    const hitAllyIfv = findNearestCqbEntityAt(px, py, "blue", 18, true);
    if (hitAllyIfv && hitAllyIfv.role === "ifv") {
      const cnt = eng().embarkUnitsIntoIfv(ids, hitAllyIfv);
      if (cnt > 0) {
        ui().toast(`🚐 Посадка десанту (${cnt} ос.) у ${hitAllyIfv.name}`);
        return;
      }
    }

    const ll = m().containerPointToLatLng(px, py);
    if (!ll) return;
    const obj = eng().findObjectiveAt(ll.lat, ll.lng);
    const res = eng().issueMoveOrder(ids, ll.lat, ll.lng, obj);
    if (res === "repositioned") {
      ui().toast(obj ? `📍 Переставлено на рубіж: ${obj.name}` : "📍 Позицію змінено (Планування)");
    } else if (res === "planned") {
      ui().toast("🗺️ Заплановано штурм на старт бою");
    } else {
      ui().toast(obj ? `📍 Зайняти рубіж: ${obj.name} (+50% укриття)` : "➡️ Рух у вказану точку");
    }
  }

  function buildSelectionHtml() {
    const sel = [];
    cState.selectedIds.forEach((id) => {
      const e = cState.entities.find((x) => x.id === id && x.status === "alive");
      if (e) sel.push(e);
    });

    if (sel.length === 0) {
      return `<div class="cqb-empty-sel">Рамка (ЛКМ / палець) — вибір • ПКМ / довгий тап — наказ • ПКМ+тягнути — сектор/броня • U — висадка</div>`;
    }

    if (sel.length === 1) {
      const u = sel[0];
      const r = cCfg.CQB_ROLES[u.role];
      const lv = u.coverLevel || 0;
      const coverTxt = r.isVehicle
        ? `Броня Лоб ${r.armorFront}/Борт ${r.armorSide}/Корма ${r.armorRear}`
        : lv === 3
          ? `🛡️ Забудова (${u.blockName || "квартал"}, +65% зах.)`
          : lv === 2
            ? "🛡️ Укриття на рубежі (+50% зах.)"
            : lv === 1
              ? "🛡️ Присів / позиція (+25% зах.)"
              : "⚠️ На відкритому (0% зах.)";
      const ammoTxt = u.maxSpecialAmmo > 0 ? ` • БК: ${u.specialAmmo}/${u.maxSpecialAmmo}` : "";
      const trackTxt = u.trackDamaged ? ` • <b style="color:#f59e0b;">Гусениця збита!</b>` : "";
      const crewTxt = r.isVehicle ? ` • Екіпаж: ${u.crewAlive}/${r.crewCount}` : "";
      const passTxt = u.role === "ifv" ? ` • 🚐 Десант: ${(u.passengers || []).length}/8` : "";
      const sectorTag = u.sectorLock ? `<span class="cqb-cover-tag in-cover">🧭 Сектор</span>` : "";
      return `
        <div class="cqb-sel-summary">
          <b>${u.name} [${u.squadName}]</b>
          <span>HP: ${Math.round(u.hp)}/${u.maxHp} • Пригн: ${Math.round(u.suppression)}%${ammoTxt}${crewTxt}${passTxt}${trackTxt}</span>
          <span class="cqb-cover-tag ${u.inCover ? "in-cover" : ""}">${coverTxt}</span>
          ${sectorTag}
        </div>
      `;
    }

    const counts = {};
    let inCover = 0;
    let totalPass = 0;
    let hasSector = false;
    sel.forEach((u) => {
      const short = cCfg.CQB_ROLES[u.role].short;
      counts[short] = (counts[short] || 0) + 1;
      if (u.inCover) inCover++;
      if (u.passengers && u.passengers.length > 0) totalPass += u.passengers.length;
      if (u.sectorLock) hasSector = true;
    });
    const breakdown = Object.keys(counts).map((k) => `${k}×${counts[k]}`).join(", ");
    const passTag = totalPass > 0 ? `<span class="cqb-cover-tag in-cover">🚐 Десант: ${totalPass}</span>` : "";
    const secTag = hasSector ? `<span class="cqb-cover-tag in-cover">🧭 Сектор</span>` : "";
    return `
      <div class="cqb-sel-summary">
        <b>Виділено: ${sel.length} ос.</b>
        <span>${breakdown}</span>
        <span class="cqb-cover-tag ${inCover > 0 ? "in-cover" : ""}">🛡️ В укритті: ${inCover}/${sel.length}</span>
        ${passTag}
        ${secTag}
      </div>
    `;
  }

  function refreshOrbatPanel() {
    const listEl = document.getElementById("cqb-orbat-list");
    if (!listEl || state.mode !== "cqb") return;

    const groups = {
      1: { title: "1-й Взвод", squads: {} },
      2: { title: "2-й Взвод", squads: {} },
      3: { title: "3-й Взвод", squads: {} },
      4: { title: "Вогневий / Мед", squads: {} },
      5: { title: "Снайп / БПЛА", squads: {} },
      6: { title: "Броня", squads: {} }
    };

    cState.entities.forEach((e) => {
      if (e.companyId !== "blue_player") return;
      const g = groups[e.platoon] || groups[1];
      if (!g.squads[e.squadId]) {
        g.squads[e.squadId] = {
          squadId: e.squadId,
          squadName: e.squadName,
          alive: 0,
          embarked: 0,
          passengers: 0,
          carrierId: null,
          inCover: 0,
          suppressed: 0,
          noAmmo: 0,
          selected: 0,
          isVehicle: cCfg.CQB_ROLES[e.role].isVehicle,
          hpPct: 0,
          latSum: 0,
          lngSum: 0
        };
      }
      const sq = g.squads[e.squadId];
      if (e.status === "alive") {
        sq.alive++;
        if (e.inCover) sq.inCover++;
        if (e.suppression >= 60) sq.suppressed++;
        if (e.maxSpecialAmmo > 0 && e.specialAmmo <= 0) sq.noAmmo++;
        if (cState.selectedIds.has(e.id)) sq.selected++;
        if (e.passengers && e.passengers.length > 0) sq.passengers = e.passengers.length;
        sq.hpPct = Math.round((e.hp / e.maxHp) * 100);
        sq.latSum += e.lat;
        sq.lngSum += e.lng;
      } else if (e.status === "embarked") {
        sq.embarked++;
        sq.carrierId = e.embarkedInId;
      }
    });

    listEl.innerHTML = "";
    Object.keys(groups).forEach((pKey) => {
      const sqList = Object.values(groups[pKey].squads);
      if (sqList.length === 0) return;

      const hdr = document.createElement("div");
      hdr.className = "orbat-group-title";
      hdr.textContent = groups[pKey].title;
      listEl.appendChild(hdr);

      sqList.forEach((sq) => {
        const isDead = sq.alive === 0 && sq.embarked === 0;
        const row = document.createElement("div");
        row.className = "orbat-item" + (sq.selected > 0 ? " selected" : "") + (isDead ? " dead" : "");
        const countTxt = isDead
          ? "✖"
          : sq.alive === 0 && sq.embarked > 0
            ? `🚐${sq.embarked}`
            : sq.isVehicle
              ? `${sq.hpPct}%${sq.passengers > 0 ? ` [${sq.passengers}/8]` : ""}`
              : `${sq.alive}`;
        const coverBadge = sq.inCover > 0 ? "🛡" : "";
        const supBadge = sq.suppressed > 0 ? "!" : "";
        const ammoBadge = sq.noAmmo > 0 ? `<span style="color:#f87171;">0БК </span>` : "";
        row.innerHTML = `<b>${sq.squadName}</b><span class="orbat-badges">${ammoBadge}${coverBadge}${supBadge} ${countTxt}</span>`;

        if (!isDead) {
          row.addEventListener("click", (ev) => {
            if (sq.alive === 0 && sq.carrierId) {
              if (!ev.shiftKey) cState.selectedIds.clear();
              cState.selectedIds.add(sq.carrierId);
              refreshCqbUi();
              return;
            }
            selectSquad(sq.squadId, ev.shiftKey);
          });
          row.addEventListener("dblclick", () => {
            if (sq.alive > 0) {
              selectSquad(sq.squadId, false);
              m().panTo(sq.latSum / sq.alive, sq.lngSum / sq.alive);
            } else if (sq.carrierId) {
              const car = cState.entities.find((x) => x.id === sq.carrierId);
              if (car) m().panTo(car.lat, car.lng);
            }
          });
        }
        listEl.appendChild(row);
      });
    });
  }

  function refreshCqbUi() {
    if (state.mode !== "cqb" || !cState.active) return;

    const labelsBtn = document.getElementById("btn-cqb-labels");
    if (labelsBtn) labelsBtn.classList.toggle("active", Boolean(cState.showAllLabels));

    const facingBtn = document.getElementById("btn-cqb-facing");
    if (facingBtn) facingBtn.classList.toggle("active", Boolean(cState.facingTapMode));

    const myAlive = cState.entities.filter((e) => e.companyId === "blue_player" && (e.status === "alive" || e.status === "embarked")).length;
    const redAlive = cState.entities.filter((e) => e.faction === "red" && e.status === "alive").length;
    const redShown = state.fogOfWar
      ? cState.entities.filter((e) => e.faction === "red" && e.status === "alive" && eng().isSpottedByFaction(e, "blue")).length
      : redAlive;
    const bObj = cState.objectives.filter((o) => o.owner === "blue").length;
    const rObj = cState.objectives.filter((o) => o.owner === "red").length;

    const startBtn = document.getElementById("btn-cqb-start-battle");
    if (startBtn) startBtn.style.display = cState.planningPhase ? "inline-flex" : "none";

    let allyHtml = "";
    cState.companies.filter((comp) => comp.faction === "blue" && !comp.isPlayer).forEach((comp) => {
      const aCount = cState.entities.filter((e) => e.companyId === comp.id && e.status === "alive").length;
      allyHtml += `<span style="color:#5eead4;">${comp.shortTag}: <b>${aCount}</b></span>`;
    });

    const statsEl = document.getElementById("cqb-top-stats");
    if (statsEl) {
      const opLabel = cState.unlimitedOp ? "∞" : Math.floor(cState.supportPoints.blue);
      const planBadge = cState.planningPhase ? `<span style="color:#93c5fd;font-weight:700;">⏸ ПЛАНУВАННЯ</span>` : "";
      const enemyLabel = state.fogOfWar ? `Ворог (виявл.): <b>${redShown}</b>` : `Ворог: <b>${redShown}</b>`;
      statsEl.innerHTML =
        planBadge +
        `<span>Рота (Ви): <b>${myAlive}</b> | 300: ${cState.casualties.blueWia} | 200: ${cState.casualties.blueKia}</span>` +
        allyHtml +
        `<span>${enemyLabel}</span>` +
        `<span>★ <b>${bObj}:${rObj}/${cState.objectives.length}</b></span>` +
        `<span>ОП: <b>${opLabel}</b></span>`;
    }

    const allyWrap = document.getElementById("cqb-ally-btns");
    if (allyWrap) {
      allyWrap.style.display = cState.format !== "1v1" ? "inline-flex" : "none";
      allyWrap.querySelectorAll("[data-cqb-ally]").forEach((b) => {
        b.classList.toggle("active", b.dataset.cqbAlly === cState.pendingAllyPing);
      });
    }

    const touchBtn = document.getElementById("btn-cqb-touch-mode");
    if (touchBtn) {
      touchBtn.textContent = cState.touchMode === "select" ? "⬚ Рамка" : "🖐️ Карта";
      touchBtn.classList.toggle("active", cState.touchMode === "select");
    }

    const tapBtn = document.getElementById("btn-cqb-order-tap");
    if (tapBtn) {
      tapBtn.classList.toggle("active", cState.orderTapMode);
    }

    const insp = document.getElementById("cqb-inspector");
    if (insp) insp.innerHTML = buildSelectionHtml();

    const supRow = document.getElementById("cqb-support-row");
    if (supRow) {
      supRow.innerHTML = "";
      Object.keys(cCfg.CQB_SUPPORT_ACTIONS).forEach((k) => {
        const act = cCfg.CQB_SUPPORT_ACTIONS[k];
        const btn = document.createElement("button");
        btn.className = "btn cqb-support-btn" + (cState.pendingSupport === k ? " active" : "");
        btn.disabled = !cState.unlimitedOp && cState.supportPoints.blue < act.cost;
        btn.textContent = cState.unlimitedOp ? act.label : `${act.label} (${act.cost})`;
        btn.addEventListener("click", () => {
          cState.pendingAllyPing = null;
          if (act.needsTarget) {
            cState.pendingSupport = cState.pendingSupport === k ? null : k;
            ui().toast(cState.pendingSupport ? `Натисніть на карті точку для: ${act.label}` : "Скасовано");
            refreshCqbUi();
          } else {
            eng().executeSupport(k);
          }
        });
        supRow.appendChild(btn);
      });
    }

    refreshOrbatPanel();
    ui().updateTopHud();
  }

  function tickHud(rawDt) {
    if (state.mode !== "cqb" || !cState.active) return;

    const map = m().getMap();
    if (map && pressedKeys.size > 0) {
      const panSpd = 460 * rawDt;
      let dx = 0;
      let dy = 0;
      if (pressedKeys.has("KeyW") || pressedKeys.has("ArrowUp")) dy -= panSpd;
      if (pressedKeys.has("KeyS") || pressedKeys.has("ArrowDown")) dy += panSpd;
      if (pressedKeys.has("KeyA") || pressedKeys.has("ArrowLeft")) dx -= panSpd;
      if (pressedKeys.has("KeyD") || pressedKeys.has("ArrowRight")) dx += panSpd;
      if (dx !== 0 || dy !== 0) {
        map.panBy([dx, dy], { animate: false });
      }
    }

    hudTimer += rawDt;
    if (hudTimer >= 0.25) {
      hudTimer = 0;
      refreshCqbUi();
    }
  }

  function bindCqbEvents() {
    const mapEl = document.getElementById("map");
    if (!mapEl) return;

    mapEl.addEventListener("pointerdown", (e) => {
      if (state.mode !== "cqb") return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });

      if (activePointers.size >= 2) {
        cState.dragBox = null;
        cState.rmbDrag = null;
        clearLongPressTimer();
        longPressFired = false;
        return;
      }

      if (e.pointerType === "mouse" && e.button === 1) {
        e.preventDefault();
        panDrag = { lastX: e.clientX, lastY: e.clientY };
        return;
      }
      if (e.pointerType === "mouse" && e.button === 2 && cState.selectedIds.size > 0) {
        const rect = mapEl.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        cState.rmbDrag = { startX: x, startY: y, curX: x, curY: y, pointerId: e.pointerId };
        return;
      }
      if ((e.pointerType !== "mouse" || e.button === 0) && cState.touchMode === "select") {
        const rect = mapEl.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        cState.dragBox = { startX: x, startY: y, curX: x, curY: y, pointerId: e.pointerId };
        longPressFired = false;
        clearLongPressTimer();
        if (e.pointerType !== "mouse" && cState.selectedIds.size > 0 && !cState.pendingSupport && !cState.pendingAllyPing && !cState.facingTapMode) {
          longPressTimer = setTimeout(() => {
            longPressTimer = null;
            if (!cState.dragBox || activePointers.size >= 2) return;
            const moveDist = Math.hypot(cState.dragBox.curX - cState.dragBox.startX, cState.dragBox.curY - cState.dragBox.startY);
            if (moveDist < 10) {
              longPressFired = true;
              const ox = cState.dragBox.curX;
              const oy = cState.dragBox.curY;
              cState.dragBox = null;
              if (navigator.vibrate) try { navigator.vibrate(25); } catch (err) {}
              handleOrderAtScreenPoint(ox, oy);
            }
          }, 420);
        }
      }
    });

    window.addEventListener("pointermove", (e) => {
      if (state.mode !== "cqb") return;
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
      }
      if (activePointers.size >= 2) {
        cState.dragBox = null;
        clearLongPressTimer();
        return;
      }
      if (panDrag) {
        const map = m().getMap();
        if (map) map.panBy([panDrag.lastX - e.clientX, panDrag.lastY - e.clientY], { animate: false });
        panDrag.lastX = e.clientX;
        panDrag.lastY = e.clientY;
        return;
      }
      if (cState.rmbDrag && cState.rmbDrag.pointerId === e.pointerId) {
        const rect = mapEl.getBoundingClientRect();
        cState.rmbDrag.curX = e.clientX - rect.left;
        cState.rmbDrag.curY = e.clientY - rect.top;
        return;
      }
      if (cState.dragBox && cState.dragBox.pointerId === e.pointerId) {
        const rect = mapEl.getBoundingClientRect();
        cState.dragBox.curX = e.clientX - rect.left;
        cState.dragBox.curY = e.clientY - rect.top;
        if (Math.hypot(cState.dragBox.curX - cState.dragBox.startX, cState.dragBox.curY - cState.dragBox.startY) >= 10) {
          clearLongPressTimer();
        }
      }
    });

    function cleanupPointer(e) {
      activePointers.delete(e.pointerId);
      clearLongPressTimer();
    }

    window.addEventListener("pointercancel", (e) => {
      cleanupPointer(e);
      if (cState.dragBox && cState.dragBox.pointerId === e.pointerId) cState.dragBox = null;
      if (cState.rmbDrag && cState.rmbDrag.pointerId === e.pointerId) cState.rmbDrag = null;
      panDrag = null;
      longPressFired = false;
    });

    window.addEventListener("pointerup", (e) => {
      cleanupPointer(e);
      if (state.mode !== "cqb") return;
      if (e.pointerType === "mouse" && e.button === 1) {
        panDrag = null;
        return;
      }
      if (longPressFired && e.pointerType !== "mouse") {
        longPressFired = false;
        cState.dragBox = null;
        return;
      }
      if (e.pointerType === "mouse" && e.button === 2 && cState.rmbDrag) {
        const rd = cState.rmbDrag;
        cState.rmbDrag = null;
        const rect = mapEl.getBoundingClientRect();
        const endX = e.clientX - rect.left;
        const endY = e.clientY - rect.top;
        const dragDist = Math.hypot(endX - rd.startX, endY - rd.startY);
        if (dragDist > 14 && cState.selectedIds.size > 0) {
          const facingAngle = Math.atan2(-(endY - rd.startY), endX - rd.startX);
          const ll = m().containerPointToLatLng(rd.startX, rd.startY);
          if (ll) {
            const obj = eng().findObjectiveAt(ll.lat, ll.lng);
            eng().issueMoveOrder(Array.from(cState.selectedIds), ll.lat, ll.lng, obj, facingAngle);
            ui().toast("🧭 Задано позицію та напрямок фронту / сектора!");
            refreshCqbUi();
          }
        } else {
          handleOrderAtScreenPoint(endX, endY);
        }
        return;
      }
      if ((e.pointerType !== "mouse" || e.button === 0) && cState.dragBox && cState.dragBox.pointerId === e.pointerId) {
        const db = cState.dragBox;
        cState.dragBox = null;
        const rect = mapEl.getBoundingClientRect();
        const endX = e.clientX - rect.left;
        const endY = e.clientY - rect.top;
        const dragDist = Math.hypot(endX - db.startX, endY - db.startY);
        const dragThreshold = e.pointerType === "mouse" ? 6 : 10;

        if (cState.facingTapMode && dragDist <= dragThreshold) {
          const ll = m().containerPointToLatLng(endX, endY);
          cState.facingTapMode = false;
          if (ll && eng().setSelectedFacing(ll.lat, ll.lng) > 0) {
            ui().toast("🧭 Напрямок фронту / сектор вогню закріплено (+25% точності)");
          }
          refreshCqbUi();
          return;
        }

        if (cState.pendingAllyPing && dragDist <= dragThreshold) {
          const ll = m().containerPointToLatLng(endX, endY);
          const kind = cState.pendingAllyPing;
          cState.pendingAllyPing = null;
          if (ll) eng().issueAllyCqbPing(kind, ll.lat, ll.lng);
          refreshCqbUi();
          return;
        }

        if (cState.pendingSupport) {
          const ll = m().containerPointToLatLng(endX, endY);
          const kind = cState.pendingSupport;
          cState.pendingSupport = null;
          if (ll) eng().executeSupport(kind, ll.lat, ll.lng);
          return;
        }

        if (dragDist > dragThreshold) {
          const minX = Math.min(db.startX, endX);
          const maxX = Math.max(db.startX, endX);
          const minY = Math.min(db.startY, endY);
          const maxY = Math.max(db.startY, endY);
          if (!e.shiftKey) cState.selectedIds.clear();

          cState.entities.forEach((ent) => {
            if (ent.companyId !== "blue_player" || ent.status !== "alive") return;
            const pt = m().latLngToPt(ent.lat, ent.lng);
            if (pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY) {
              cState.selectedIds.add(ent.id);
            }
          });
          refreshCqbUi();
          return;
        }

        if (cState.orderTapMode && cState.selectedIds.size > 0) {
          handleOrderAtScreenPoint(endX, endY);
          return;
        }

        const badges = rnd().lastSquadBadges || [];
        const hitBadge = badges.find((b) => endX >= b.x && endX <= b.x + b.w && endY >= b.y && endY <= b.y + b.h);
        if (hitBadge) {
          selectSquad(hitBadge.squadId, e.shiftKey);
          return;
        }

        const hitRadius = e.pointerType === "mouse" ? 15 : 22;
        const hitUnit = findNearestCqbEntityAt(endX, endY, "blue", hitRadius, true);
        if (hitUnit) {
          const now = performance.now();
          const isDbl = lastClickedId === hitUnit.id && now - lastClickTime < 340;
          lastClickedId = hitUnit.id;
          lastClickTime = now;
          if (isDbl) {
            selectSquad(hitUnit.squadId, e.shiftKey);
          } else {
            if (!e.shiftKey) cState.selectedIds.clear();
            cState.selectedIds.add(hitUnit.id);
            refreshCqbUi();
          }
          return;
        }

        if (!e.shiftKey) {
          cState.selectedIds.clear();
          refreshCqbUi();
        }
      }
    });

    mapEl.addEventListener("contextmenu", (e) => {
      if (state.mode !== "cqb") return;
      e.preventDefault();
    });

    window.addEventListener("keydown", (e) => {
      if (state.mode !== "cqb") return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
        pressedKeys.add(e.code);
      }
      if (e.code >= "Digit1" && e.code <= "Digit6") {
        selectPlatoon(Number(e.code.replace("Digit", "")));
      }
      if (e.code === "KeyU") {
        eng().disembarkSelectedIfvs();
      }
      if (e.key === "Escape") {
        cState.pendingSupport = null;
        cState.pendingAllyPing = null;
        cState.orderTapMode = false;
        cState.facingTapMode = false;
        cState.rmbDrag = null;
        refreshCqbUi();
      }
    });

    window.addEventListener("keyup", (e) => {
      pressedKeys.delete(e.code);
    });

    document.querySelectorAll("[data-cqb-platoon]").forEach((btn) => {
      btn.addEventListener("click", () => selectPlatoon(Number(btn.dataset.cqbPlatoon)));
    });

    document.querySelectorAll("[data-cqb-stance]").forEach((btn) => {
      btn.addEventListener("click", () => {
        eng().setSelectedStance(btn.dataset.cqbStance);
        refreshCqbUi();
      });
    });

    document.querySelectorAll("[data-cqb-ally]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const kind = btn.dataset.cqbAlly;
        cState.pendingSupport = null;
        cState.pendingAllyPing = cState.pendingAllyPing === kind ? null : kind;
        refreshCqbUi();
        if (cState.pendingAllyPing) {
          ui().toast(`Натисніть на карті точку для наказу союзній роті (${btn.textContent})`);
        }
      });
    });

    const touchBtn = document.getElementById("btn-cqb-touch-mode");
    if (touchBtn) {
      touchBtn.addEventListener("click", () => {
        cState.touchMode = cState.touchMode === "select" ? "pan" : "select";
        syncMapDragMode();
        refreshCqbUi();
      });
    }

    const tapBtn = document.getElementById("btn-cqb-order-tap");
    if (tapBtn) {
      tapBtn.addEventListener("click", () => {
        cState.orderTapMode = !cState.orderTapMode;
        refreshCqbUi();
        ui().toast(cState.orderTapMode ? "🎯 Наступний тап по карті — наказ вибраним!" : "Режим тап-наказу вимкнено");
      });
    }

    const menuBtn = document.getElementById("btn-cqb-menu");
    if (menuBtn) {
      menuBtn.addEventListener("click", () => {
        if (ui()) {
          if (ui().syncResumeAutosaveBtn) ui().syncResumeAutosaveBtn();
          if (ui().syncDifficultyButtons) ui().syncDifficultyButtons();
          if (ui().refreshCommanderProfileUi) ui().refreshCommanderProfileUi();
        }
        document.getElementById("modal-menu").classList.add("open");
      });
    }

    const orbatToggle = document.getElementById("btn-cqb-orbat-toggle");
    if (orbatToggle) {
      orbatToggle.addEventListener("click", () => {
        const panel = document.getElementById("cqb-orbat-panel");
        if (!panel) return;
        cState.orbatCollapsed = !panel.classList.contains("collapsed");
        panel.classList.toggle("collapsed", cState.orbatCollapsed);
        orbatToggle.textContent = cState.orbatCollapsed ? "▶" : "◀";
      });
    }

    const labelsBtn = document.getElementById("btn-cqb-labels");
    if (labelsBtn) {
      labelsBtn.addEventListener("click", () => {
        cState.showAllLabels = !cState.showAllLabels;
        refreshCqbUi();
        ui().toast(cState.showAllLabels ? "🏷️ Показано всі мітки на карті" : "🏷️ Мітки приховано (лише техніка й виділені)");
      });
    }

    const restartBtn = document.getElementById("btn-cqb-restart");
    if (restartBtn) {
      restartBtn.addEventListener("click", () => eng() && eng().restartCqbBattle());
    }

    const startBattleBtn = document.getElementById("btn-cqb-start-battle");
    if (startBattleBtn) {
      startBattleBtn.addEventListener("click", () => eng() && eng().endCqbPlanningPhase());
    }

    const embarkBtn = document.getElementById("btn-cqb-embark");
    if (embarkBtn) {
      embarkBtn.addEventListener("click", () => eng() && eng().embarkSelectedIntoNearestIfv());
    }

    const disembarkBtn = document.getElementById("btn-cqb-disembark");
    if (disembarkBtn) {
      disembarkBtn.addEventListener("click", () => eng() && eng().disembarkSelectedIfvs());
    }

    const facingBtn = document.getElementById("btn-cqb-facing");
    if (facingBtn) {
      facingBtn.addEventListener("click", () => {
        if (cState.selectedIds.size === 0) {
          ui().toast("Спочатку виділіть бійців або техніку");
          return;
        }
        cState.facingTapMode = !cState.facingTapMode;
        refreshCqbUi();
        if (cState.facingTapMode) {
          ui().toast("🧭 Натисніть у сторону ворога — розвернути фронт / сектор вогню");
        }
      });
    }
  }

  window.Taktik.cqbUi = {
    enterCqbUi,
    leaveCqbUi,
    refreshCqbUi,
    tickHud,
    bindCqbEvents
  };
})();
