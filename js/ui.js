(function () {
  "use strict";

  window.Taktik = window.Taktik || {};

  const cfg = window.Taktik.config;
  const state = window.Taktik.state;

  function m() { return window.Taktik.map; }
  function c() { return window.Taktik.combat; }
  function t() { return window.Taktik.terrain; }
  function sb() { return window.Taktik.sandbox; }

  function updateTerrainCursorBadge(info) {
    const el = document.getElementById("terrain-cursor-badge");
    if (!el || !t()) return;
    if (!info) {
      el.style.display = "none";
      return;
    }
    el.textContent = t().formatTerrainHint(info.type);
    el.style.display = "block";
  }

  function toast(msg) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), 2300);
  }

  function addLog(text, cls) {
    const list = document.getElementById("combat-log-list");
    if (!list) return;
    const d = new Date();
    const ts = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
    const item = document.createElement("div");
    item.className = "log-entry " + (cls || "");
    item.textContent = `${ts} — ${text}`;
    list.prepend(item);
    while (list.children.length > 26) list.removeChild(list.lastChild);
  }

  function updateCancelButton() {
    const hasPending = Boolean(
      state.deployType || state.activeTool || state.pendingStrike ||
      state.pendingVectorHqId || state.pendingRelocateHqId || state.pendingAllyOrder ||
      state.pendingFreeOpPick || state.pendingWaypointMode || state.opBoxSelectMode ||
      state.brushActive || state.sandboxConfig.placeObject
    );
    const btn = document.getElementById("cancel-action-bar");
    if (btn) btn.style.display = hasPending ? "flex" : "none";
  }

  function clearPendingActions(silent) {
    state.deployType = null;
    state.activeTool = null;
    state.toolStart = null;
    state.pendingStrike = null;
    state.pendingVectorHqId = null;
    state.pendingRelocateHqId = null;
    state.pendingAllyOrder = null;
    state.pendingFreeOpPick = false;
    state.pendingWaypointMode = false;
    state.opBoxSelectMode = false;
    state.opDragBox = null;
    state.hoverPreviewRange = null;
    state.brushActive = false;
    state.sandboxConfig.placeObject = null;
    document.querySelectorAll(".deploy-card, [data-tool], [data-sb-obj]").forEach((el) => el.classList.remove("active"));
    const boxBtn = document.getElementById("btn-op-box");
    if (boxBtn) boxBtn.classList.remove("active");
    const brushBtn = document.getElementById("btn-sandbox-brush");
    if (brushBtn) brushBtn.classList.remove("active");
    updateCancelButton();
    if (!silent) toast("Активну дію скасовано");
  }

  function syncSpeedButtons() {
    document.querySelectorAll("[data-speed]").forEach((x) => {
      x.classList.toggle("active", Number(x.dataset.speed) === state.speed);
    });
  }

  function endPlanningPhase() {
    if (!state.planningPhase && state.speed !== 0) return;
    state.planningPhase = false;
    if (state.speed === 0) state.speed = 1;
    syncSpeedButtons();
    refreshCoalitionBar();
    toast("⚔️ Бій розпочато!");
    addLog("Бойові дії розпочато", "warn");
  }

  function refreshCoalitionBar() {
    const bar = document.getElementById("coalition-bar");
    if (!bar) return;
    if (state.mode === "cqb") {
      bar.style.display = "none";
      bar.innerHTML = "";
      return;
    }
    const isTeam = state.battleFormat !== "1v1" && state.commanders.length > 0;
    const isCustomPlaying = state.isCustomBattle && !state.sandboxConfig.editing;
    const cbEnemy = state.units.find((e) => e.faction === "red" && e.counterBatteryTimer > 0);
    if (!isTeam && !isCustomPlaying && !state.planningPhase && !cbEnemy) {
      bar.style.display = "none";
      bar.innerHTML = "";
      return;
    }

    bar.style.display = "flex";
    const blueNodes = state.activeNodes.filter((n) => n.owner === "blue").length;
    const redNodes = state.activeNodes.filter((n) => n.owner === "red").length;

    let html = "";
    if (isTeam) {
      state.commanders.filter((cmd) => cmd.faction === "blue").forEach((cmd) => {
        const aliveUnits = state.units.filter((u) => u.ownerId === cmd.id).length;
        const hasBn = state.units.some((u) => u.ownerId === cmd.id && u.type === "hq_bn");
        const dotCol = cmd.isPlayer ? "#3b82f6" : "#2dd4bf";
        const lbl = cmd.isPlayer ? "1-й ШБ(Ви)" : cmd.name.replace(" [Союз]", "[С]");
        html += `<span class="coal-chip" title="${cmd.name}: ${aliveUnits} підр."><i class="coal-dot" style="background:${dotCol};"></i>${lbl}: ${hasBn ? aliveUnits : "✖"}</span>`;
      });
    } else if (state.planningPhase) {
      html += `<span class="coal-chip">⏸ Планування: клік по юніту → клік по карті для розстановки</span>`;
    }

    html += `<span class="coal-chip">★ ${blueNodes}:${redNodes}/${state.activeNodes.length}</span>`;

    if (cbEnemy) {
      html += `<button class="btn coal-cb-btn" id="btn-fire-cb-top" title="Навести САУ/РСЗВ по виявленій засічці пуску">🎯 Контрбатарейка (${cbEnemy.name})</button>`;
    }

    if (state.planningPhase) {
      html += `<button class="btn coal-start-btn" id="btn-start-coalition-battle">▶ Почати бій</button>`;
    }
    if (isCustomPlaying) {
      html += `<button class="btn" id="btn-sb-back-editor">🛠️ Редактор</button>`;
    }

    bar.innerHTML = html;
    const cbBtn = document.getElementById("btn-fire-cb-top");
    if (cbBtn && cbEnemy) {
      cbBtn.addEventListener("click", () => c().fireCounterBatteryAt(cbEnemy));
    }
    const startBtn = document.getElementById("btn-start-coalition-battle");
    if (startBtn) {
      startBtn.addEventListener("click", endPlanningPhase);
    }
    const backBtn = document.getElementById("btn-sb-back-editor");
    if (backBtn) {
      backBtn.addEventListener("click", () => sb() && sb().togglePlayEditor());
    }
  }

  function syncSandboxUi() {
    const sc = state.sandboxConfig;
    const bar = document.getElementById("sandbox-controls");
    const inEditor = state.mode === "sandbox" || sc.editing;
    if (bar) bar.style.display = inEditor ? "flex" : "none";

    const ownerSel = document.getElementById("sb-owner-select");
    if (ownerSel && ownerSel.value !== sc.brushOwner) {
      ownerSel.value = sc.brushOwner;
    }
    document.querySelectorAll("[data-sb-obj]").forEach((b) => {
      b.classList.toggle("active", b.dataset.sbObj === sc.placeObject);
    });
    const playBtn = document.getElementById("btn-sb-play-toggle");
    if (playBtn) {
      playBtn.textContent = sc.editing ? "▶ Грати бій" : "🛠️ Редактор";
    }
  }

  function updateTopHud() {
    const opBoxBtn = document.getElementById("btn-op-box");
    if (opBoxBtn) opBoxBtn.style.display = state.mode === "cqb" ? "none" : "inline-flex";
    if (state.mode === "cqb" && window.Taktik.cqbState) {
      const cState = window.Taktik.cqbState;
      document.getElementById("hud-ou").textContent = cState.unlimitedOp ? "∞" : Math.floor(cState.supportPoints.blue);
      const total = Math.max(1, cState.objectives.length);
      const blueObj = cState.objectives.filter((o) => o.owner === "blue").length;
      const redObj = cState.objectives.filter((o) => o.owner === "red").length;
      const neutral = total - blueObj - redObj;
      const bluePct = Math.round(((blueObj + neutral * 0.5) / total) * 100);
      const redPct = 100 - bluePct;
      document.getElementById("pct-blue").textContent = `${bluePct}%`;
      document.getElementById("bar-blue").style.width = `${bluePct}%`;
      document.getElementById("bar-red").style.width = `${redPct}%`;
      return;
    }
    const ou = state.unlimitedOu ? "∞" : Math.floor(state.ou.blue);
    document.getElementById("hud-ou").textContent = ou;
    document.getElementById("dock-ou").textContent = ou;
    document.getElementById("dock-income").textContent = state.unlimitedOu ? "(∞)" : `(+${state.lastIncome}/10с)`;
    const share = m().computeTerritoryShare();
    document.getElementById("pct-blue").textContent = `${share.blue}%`;
    document.getElementById("bar-blue").style.width = `${share.blue}%`;
    document.getElementById("bar-red").style.width = `${share.red}%`;
  }

  function rebuildDeployStrip() {
    const strip = document.getElementById("deploy-strip");
    if (!strip) return;
    strip.innerHTML = "";
    const showAll = state.mode === "sandbox" || state.sandboxConfig.editing;
    const keys = showAll
      ? Object.keys(cfg.UNIT_DEFS)
      : ["hq_corps", "hq_bde", "hq_bn"];

    keys.forEach((k) => {
      const d = cfg.UNIT_DEFS[k];
      const card = document.createElement("div");
      card.className = "deploy-card" + (state.deployType === k ? " active" : "");
      card.dataset.deploy = k;
      const sub = showAll ? d.short : `${d.cost} ОУ • ${(d.cmdRadius / 1000).toFixed(0)} км`;
      card.innerHTML = `<b>${d.name}</b><span>${sub}</span>`;
      card.addEventListener("click", () => {
        const same = state.deployType === k;
        clearPendingActions(true);
        if (!same) {
          state.deployType = k;
          card.classList.add("active");
          toast(`Натисніть на карті для розгортання: ${d.name}`);
        }
        updateCancelButton();
      });
      strip.appendChild(card);
    });
  }

  function refreshRosterList() {
    const list = document.getElementById("roster-list");
    if (!list) return;
    const myUnits = state.units.filter((u) => u.faction === "blue");
    list.innerHTML = "";
    if (myUnits.length === 0) {
      list.innerHTML = `<div style="font-size:12px;color:var(--text-muted);">Немає розгорнутих військ. Поставте перший КСП знизу.</div>`;
      return;
    }
    myUnits.forEach((u) => {
      const def = cfg.UNIT_DEFS[u.type];
      const item = document.createElement("div");
      item.className = "roster-item";
      let statusBadge = def.isHq
        ? (u.hqDeployed ? "📡 Розгорнутий" : "🚛 Марш")
        : (u.manualOverride ? "🕹️ Ручне" : "🤖 Авто");
      if (u.supplyCut) statusBadge += " (!)";
      const hpPct = Math.round((u.hp / u.maxHp) * 100);
      item.innerHTML = `
        <div>
          <b style="font-size:12px;">${u.name}</b>
          <div style="font-size:10px;color:var(--text-muted);">${def.name} • ${hpPct}% HP</div>
        </div>
        <span style="font-size:10.5px;font-weight:700;color:#cbd5e1;">${statusBadge}</span>
      `;
      item.addEventListener("click", () => {
        clearPendingActions(true);
        c().setSelection([u.id]);
        state.hqTab = "actions";
        m().panTo(u.lat, u.lng);
        closeAllDrawers();
      });
      list.appendChild(item);
    });
  }

  function refreshBottomPanels() {
    const cmdBar = document.getElementById("bottom-command-bar");
    const hqPanel = document.getElementById("hq-panel");
    const unitPanel = document.getElementById("unit-panel");
    const multiGroup = c().getSelectedPlayerUnits().filter((x) => !cfg.UNIT_DEFS[x.type].isHq);
    if (multiGroup.length > 1) {
      cmdBar.style.display = "none";
      hqPanel.style.display = "none";
      unitPanel.style.display = "block";
      renderGroupUnitPanel(multiGroup);
      return;
    }

    const u = state.units.find((x) => x.id === state.selectedId);

    if (!u) {
      cmdBar.style.display = "flex";
      hqPanel.style.display = "none";
      unitPanel.style.display = "none";
      return;
    }

    cmdBar.style.display = "none";
    const def = cfg.UNIT_DEFS[u.type];
    if (def.isHq) {
      hqPanel.style.display = "block";
      unitPanel.style.display = "none";
      renderHqPanel(u);
    } else {
      hqPanel.style.display = "none";
      unitPanel.style.display = "block";
      renderUnitPanel(u);
    }
  }

  function renderHqPanel(hq) {
    const def = cfg.UNIT_DEFS[hq.type];
    const costs = cfg.SUPPORT_COSTS;
    const statusText = hq.hqDeployed ? "📡 Розгорнутий" : `🚛 На марші (${Math.ceil(hq.hqDeployTimer)}с)`;
    document.getElementById("hq-panel-svg").innerHTML = m().buildNatoSvg(hq, false, true);
    document.getElementById("hq-panel-title").textContent = `${hq.name} (${def.name})`;
    document.getElementById("hq-panel-sub").textContent = `${statusText} • Зона управління: ${(def.cmdRadius / 1000).toFixed(0)} км`;

    document.getElementById("tab-hq-actions").classList.toggle("active", state.hqTab === "actions");
    document.getElementById("tab-hq-forces").classList.toggle("active", state.hqTab === "forces");
    document.getElementById("hq-actions-content").style.display = state.hqTab === "actions" ? "flex" : "none";
    document.getElementById("hq-forces-content").style.display = state.hqTab === "forces" ? "flex" : "none";

    refreshSelectedStats();

    const actWrap = document.getElementById("hq-actions-content");
    const forceWrap = document.getElementById("hq-forces-content");
    actWrap.innerHTML = "";
    forceWrap.innerHTML = "";

    if (!c().isPlayerControllable(hq)) {
      const cmd = state.commanders.find((x) => x.id === hq.ownerId);
      if (cmd && hq.faction === "blue") {
        addAct(`Союзник: ${cmd.name} (${Math.floor(cmd.ou)} ОУ)`, "active", () => {});
      }
      return;
    }

    const addAct = (txt, cls, fn) => {
      const b = document.createElement("button");
      b.className = "btn " + (cls || "");
      b.textContent = txt;
      b.addEventListener("click", fn);
      actWrap.appendChild(b);
    };

    const addForce = (txt, cls, fn, unitKey) => {
      const b = document.createElement("button");
      b.className = "btn " + (cls || "");
      b.textContent = txt;
      b.disabled = !hq.hqDeployed;
      b.addEventListener("click", () => {
        state.hoverPreviewRange = null;
        fn();
      });
      if (unitKey && cfg.UNIT_DEFS[unitKey] && cfg.UNIT_DEFS[unitKey].range > 0) {
        const d = cfg.UNIT_DEFS[unitKey];
        b.addEventListener("mouseenter", () => {
          state.hoverPreviewRange = {
            lat: hq.lat,
            lng: hq.lng,
            radiusM: d.range,
            minRadiusM: d.minRange || 0,
            label: `${d.short}: дальність ${(d.range / 1000).toFixed(1)} км`
          };
        });
        b.addEventListener("mouseleave", () => {
          state.hoverPreviewRange = null;
        });
      }
      forceWrap.appendChild(b);
    };

    if (hq.type === "hq_bn") {
      addAct("Тримати периметр", hq.hqMode === "defend" ? "active" : "", () => c().deployHqPerimeter(hq));
      addAct("Штурм напрямку", hq.hqMode === "attack" ? "active" : "", () => c().launchHqAttack(hq));
      addAct("Вектор удару", "", () => {
        state.pendingVectorHqId = hq.id; updateCancelButton();
        toast("Натисніть на карті точку напрямку удару");
      });
      addAct(hq.autoRotate ? "Авто-ротація (<35%): ВКЛ" : "Авто-ротація (<35%): ВИКЛ", hq.autoRotate ? "active" : "", () => {
        hq.autoRotate = !hq.autoRotate;
        refreshBottomPanels();
      });
      addAct("Перемістити штаб", "", () => {
        state.pendingRelocateHqId = hq.id; updateCancelButton();
        toast("Натисніть на карті нову позицію для штабу");
      });

      const bnForces = state.battleFormat !== "1v1"
        ? ["inf", "mech", "arm", "art", "ad", "ew", "rec", "eng", "heli"]
        : ["inf", "mech", "rec"];
      bnForces.forEach((k) => {
        const d = cfg.UNIT_DEFS[k];
        addForce(`+ ${d.name} (${d.cost} ОУ)`, "", () => c().deployFromHq(hq, k), k);
      });
    } else if (hq.type === "hq_bde") {
      addAct(`Рій FPV-дронів (${costs.fpv} ОУ)`, "", () => {
        state.pendingStrike = "fpv"; updateCancelButton();
        toast("Натисніть на ворожу техніку чи арту для FPV-удару");
      });
      addAct(`Димова завіса (${costs.smoke} ОУ)`, "", () => {
        state.pendingStrike = "smoke"; updateCancelButton();
        toast("Натисніть на карті місце для димової завіси");
      });
      addAct(`Контрбатарейний пошук (${costs.counterBattery} ОУ)`, "", () => {
        if (state.mode === "operation" && !state.unlimitedOu && state.ou.blue < costs.counterBattery) { toast(`Потрібно ${costs.counterBattery} ОУ`); return; }
        if (state.mode === "operation" && !state.unlimitedOu) state.ou.blue -= costs.counterBattery;
        let found = 0;
        state.units.filter((e) => e.faction !== "blue" && (e.type === "art" || e.type === "mlrs")).forEach((a) => {
          a.counterBatteryTimer = 25;
          found++;
        });
        updateTopHud();
        toast(found > 0 ? `Засічено ворожих артсистем: ${found}` : "Активної арти ворога не виявлено");
      });
      addAct("Оборона смуги", hq.hqMode === "defend" ? "active" : "", () => c().deployHqPerimeter(hq));
      addAct("Загальний наступ", hq.hqMode === "attack" ? "active" : "", () => c().launchHqAttack(hq));
      addAct("Перемістити штаб", "", () => {
        state.pendingRelocateHqId = hq.id; updateCancelButton();
        toast("Натисніть на карті нову позицію для КСП Бригади");
      });

      ["hq_bn", "arm", "art", "mlrs", "ad", "ew", "eng", "heli"].forEach((k) => {
        const d = cfg.UNIT_DEFS[k];
        addForce(`+ ${d.name} (${d.cost} ОУ)`, "", () => c().deployFromHq(hq, k), k);
      });
    } else if (hq.type === "hq_corps") {
      addAct(`Авіаудар КАБ (${costs.kab} ОУ)`, "", () => {
        state.pendingStrike = "kab"; updateCancelButton();
        toast("Натисніть на укріплену ціль для удару КАБ");
      });
      addAct(`Корпусний залп РСЗВ (${costs.corpsSalvo} ОУ)`, "", () => {
        state.pendingStrike = "corps_salvo"; updateCancelButton();
        toast("Натисніть на квадрат для масованого залпу РСЗВ");
      });
      addAct(`Висотна розвідка 25 км (${costs.satRecon} ОУ)`, "", () => {
        state.pendingStrike = "sat_recon"; updateCancelButton();
        toast("Натисніть на центр сектора 25 км для сканування");
      });
      addAct(`Оперативний конвой +100% БК / +35% (${costs.convoy} ОУ)`, "", () => {
        if (state.mode === "operation" && !state.unlimitedOu && state.ou.blue < costs.convoy) { toast(`Потрібно ${costs.convoy} ОУ`); return; }
        if (state.mode === "operation" && !state.unlimitedOu) state.ou.blue -= costs.convoy;
        state.units.filter((u) => u.faction === "blue").forEach((u) => {
          u.supply = 100;
          if (!u.supplyCut && u.hp < u.maxHp) {
            u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * 0.35));
          }
        });
        updateTopHud();
        refreshBottomPanels();
        addLog("Оперативний конвой поповнив БК до 100% і боєздатність (+35%)", "warn");
        toast("Забезпечення 100% та оперативне поповнення (+35% боєздатності)");
      });
      addAct("Перемістити штаб", "", () => c().relocateHq(hq, hq.lat, hq.lng));

      addForce(`+ КСП Бригади (${cfg.UNIT_DEFS.hq_bde.cost} ОУ)`, "", () => c().deployFromHq(hq, "hq_bde"));
      addForce(`Модернізація логістики (+${cfg.ECONOMY_CONFIG.logisticsUpgradeBonus} ОУ/10с за ${costs.logisticsUpgrade} ОУ)`, "", () => {
        if (state.mode === "operation" && !state.unlimitedOu && state.ou.blue < costs.logisticsUpgrade) { toast(`Потрібно ${costs.logisticsUpgrade} ОУ`); return; }
        if (state.mode === "operation" && !state.unlimitedOu) state.ou.blue -= costs.logisticsUpgrade;
        state.logisticsBonus += cfg.ECONOMY_CONFIG.logisticsUpgradeBonus;
        c().recalcExpectedIncome();
        updateTopHud();
        toast(`Притік ОУ збільшено на +${cfg.ECONOMY_CONFIG.logisticsUpgradeBonus}/10с`);
      });

      if (state.battleFormat !== "1v1" && hq.ownerId === "blue_shared") {
        addAct("🎯 Союзники: Штурм точки", "", () => {
          state.pendingAllyOrder = "attack"; updateCancelButton();
          toast("Натисніть на карті рубіж для штурму союзним батальйоном");
        });
        addAct("🛡️ Союзники: Прикрити рубіж", "", () => {
          state.pendingAllyOrder = "defend"; updateCancelButton();
          toast("Натисніть на карті фланг для прикриття союзниками");
        });
        addAct("💥 Союзники: Запит артудару", "", () => {
          state.pendingAllyOrder = "arty"; updateCancelButton();
          toast("Натисніть на ціль для запиту артилерійського вогню союзників");
        });
      }
    }

    if (!(state.battleFormat !== "1v1" && hq.ownerId === "blue_shared")) {
      addAct("Розформувати", "danger-outline", () => c().removeUnit(hq));
    }
  }

  function renderGroupUnitPanel(group) {
    document.getElementById("unit-panel-svg").innerHTML = m().buildNatoSvg(group[0], false, true);
    document.getElementById("unit-panel-title").textContent = `Бойова група (${group.length} підр.)`;

    const badge = document.getElementById("unit-mode-badge");
    badge.className = "mode-badge manual";
    badge.textContent = `⬚ ГРУПА (${group.length})`;

    const avgHp = Math.round(group.reduce((s, x) => s + (x.hp / x.maxHp) * 100, 0) / group.length);
    const avgSup = Math.round(group.reduce((s, x) => s + x.supply, 0) / group.length);
    const avgMor = Math.round(group.reduce((s, x) => s + x.morale, 0) / group.length);
    document.getElementById("unit-panel-sub").textContent =
      group.slice(0, 4).map((x) => x.name).join(", ") + (group.length > 4 ? ` та ще ${group.length - 4}` : "");

    document.getElementById("unit-panel-stats").innerHTML = `
      <div class="stat-box"><span>Склад групи</span><b>${group.length} підр.</b></div>
      <div class="stat-box"><span>Середнє HP</span><b>${avgHp}%</b></div>
      <div class="stat-box"><span>Забезпечення</span><b>${avgSup}%</b></div>
      <div class="stat-box"><span>Мораль</span><b>${avgMor}%</b></div>
    `;

    const actions = document.getElementById("unit-panel-actions");
    actions.innerHTML = "";
    const addBtn = (txt, cls, fn) => {
      const b = document.createElement("button");
      b.className = "btn " + (cls || "");
      b.textContent = txt;
      b.addEventListener("click", fn);
      actions.appendChild(b);
    };

    addBtn("Оборона / Окоп", "", () => {
      group.forEach((u) => {
        u.manualOverride = true;
        u.stance = "defend";
        u.rotatingToRear = false;
        u.waypoints = [];
        u.targetLat = null; u.targetLng = null; u.targetUnitId = null;
      });
      toast(`🛡️ Група (${group.length}): оборона й окопування`);
      refreshBottomPanels();
    });
    addBtn("Марш", "", () => {
      group.forEach((u) => { u.manualOverride = true; u.stance = "march"; });
      refreshBottomPanels();
    });
    addBtn("Штурм", "", () => {
      group.forEach((u) => { u.manualOverride = true; u.stance = "assault"; });
      refreshBottomPanels();
    });
    addBtn("Стоп", "", () => {
      group.forEach((u) => {
        u.manualOverride = true;
        u.rotatingToRear = false;
        u.waypoints = [];
        u.targetLat = null; u.targetLng = null; u.targetUnitId = null;
      });
      refreshBottomPanels();
    });
    addBtn("📍 +Точка маршруту", state.pendingWaypointMode ? "active" : "", () => {
      state.pendingWaypointMode = !state.pendingWaypointMode;
      updateCancelButton();
      if (state.pendingWaypointMode) toast("Клікайте по карті, щоб додавати точки маршруту групі");
      refreshBottomPanels();
    });
    addBtn("🔄 Ротація в тил", "", () => c().rotateUnitsToRear(group));
    addBtn("Вільний вогонь", "", () => {
      group.forEach((u) => { u.roe = "free"; });
      toast("🔥 Режим вогню: Вільний вогонь");
    });
    addBtn("Маскування", "", () => {
      group.forEach((u) => { u.roe = "hold"; });
      toast("🥷 Режим вогню: Маскування");
    });
    addBtn("Передати Штабу", "", () => {
      group.forEach((u) => {
        u.manualOverride = false;
        u.rotatingToRear = false;
        u.waypoints = [];
        u.targetLat = null; u.targetLng = null; u.targetUnitId = null;
      });
      toast(`🤖 Група (${group.length}): передано Штабу`);
      refreshRosterList();
      refreshBottomPanels();
    });
    [1, 2, 3].forEach((gNum) => {
      addBtn(`💾 Гр.${gNum}`, "", () => {
        state.controlGroups[gNum] = group.map((u) => u.id);
        toast(`💾 Збережено Групу ${gNum} (${group.length} підр.) — клавіша ${gNum}`);
      });
    });
  }

  function renderUnitPanel(u) {
    const def = cfg.UNIT_DEFS[u.type];
    document.getElementById("unit-panel-svg").innerHTML = m().buildNatoSvg(u, false, true);
    document.getElementById("unit-panel-title").textContent = `${u.name} (${def.name})`;

    const isAllyBot = u.faction === "blue" && !c().isPlayerControllable(u);
    const badge = document.getElementById("unit-mode-badge");
    badge.className = "mode-badge " + (isAllyBot ? "ally" : u.manualOverride ? "manual" : "auto");
    badge.textContent = isAllyBot ? "🤖 СОЮЗНИК" : (u.manualOverride ? "🕹️ РУЧНЕ" : "🤖 АВТО (ШТАБ)");

    const terrInfo = t() ? t().getTerrainAt(u.lat, u.lng) : { type: "field", def: cfg.TERRAIN_DEFS.field };
    const buildTxt = u.pontoonBuild ? ` • 🌉 Буд. понтон (${Math.ceil(u.pontoonBuild.timer)}с)` : "";
    document.getElementById("unit-panel-sub").textContent =
      `${u.faction === "blue" ? "Сині" : "Червоні"} • ${terrInfo.def.label} • Броня: ${def.def} / Пробиття: ${def.ap || 0} • Забезп: ${Math.round(u.supply)}% • Мораль: ${Math.round(u.morale)}%${u.supplyCut ? " (ВІДРІЗАНО)" : ""}${buildTxt}`;

    refreshSelectedStats();

    const actions = document.getElementById("unit-panel-actions");
    actions.innerHTML = "";
    if (!c().isPlayerControllable(u)) return;

    const addBtn = (txt, cls, fn) => {
      const b = document.createElement("button");
      b.className = "btn " + (cls || "");
      b.textContent = txt;
      b.addEventListener("click", fn);
      actions.appendChild(b);
    };

    addBtn("Оборона / Окоп", u.stance === "defend" ? "active" : "", () => {
      u.manualOverride = true;
      u.stance = "defend";
      u.targetLat = null; u.targetLng = null; u.targetUnitId = null;
      toast(`🕹️ ${u.name}: тримає позицію та окопується (+45% захисту)`);
      refreshBottomPanels();
    });

    addBtn("Марш", u.stance === "march" ? "active" : "", () => {
      u.manualOverride = true;
      u.stance = "march";
      refreshBottomPanels();
    });

    addBtn("Штурм", u.stance === "assault" ? "active" : "", () => {
      u.manualOverride = true;
      u.stance = "assault";
      refreshBottomPanels();
    });

    addBtn("Стоп", "", () => {
      u.manualOverride = true;
      u.rotatingToRear = false;
      u.waypoints = [];
      u.targetLat = null; u.targetLng = null; u.targetUnitId = null;
      refreshBottomPanels();
    });

    addBtn("📍 +Точка маршруту", state.pendingWaypointMode ? "active" : "", () => {
      state.pendingWaypointMode = !state.pendingWaypointMode;
      updateCancelButton();
      if (state.pendingWaypointMode) toast("Клікайте по карті, щоб додати проміжні точки маршруту");
      refreshBottomPanels();
    });

    addBtn("🔄 Ротація в тил", u.rotatingToRear ? "active" : "", () => c().rotateUnitsToRear([u]));

    if (def.atk > 0) {
      addBtn(u.roe === "free" ? "Вільний вогонь" : "Маскування", u.roe === "free" ? "active" : "", () => {
        u.roe = u.roe === "free" ? "hold" : "free";
        refreshBottomPanels();
      });
    }

    if (u.type === "art" || u.type === "mlrs") {
      addBtn("Вогонь по площі", "", () => {
        state.pendingStrike = "fire_area"; updateCancelButton();
        toast("Натисніть на точку всередині кола дальності");
      });
    }

    if (u.type === "ad") {
      const actKm = (cfg.AD_CONFIG.activeRadius / 1000).toFixed(0);
      const ambKm = (cfg.AD_CONFIG.ambushRadius / 1000).toFixed(1);
      addBtn(u.adRadarActive ? `Активний радар (${actKm} км)` : `Засідка (${ambKm} км)`, u.adRadarActive ? "active" : "", () => {
        u.adRadarActive = !u.adRadarActive;
        refreshBottomPanels();
      });
    }

    if (u.type === "eng") {
      const ec = cfg.ENGINEER_CONFIG;
      addBtn(
        u.pontoonBuild ? `🌉 Будується (${Math.ceil(u.pontoonBuild.timer)}с)` : `🌉 Навести понтон (${ec.pontoonCost} ОУ)`,
        u.pontoonBuild ? "active" : "",
        () => c().engineerBuildPontoon(u)
      );
      addBtn(`💣 Замінувати (${ec.mineCost} ОУ)`, "", () => c().engineerLayMines(u));
      addBtn("🧹 Розмінувати поруч", "", () => c().engineerDemine(u));
      if (t()) {
        const nearBr = t().findNearestBridge(u.lat, u.lng, ec.bridgeReachM);
        if (nearBr) {
          if (nearBr.destroyed || nearBr.hp < nearBr.maxHp) {
            addBtn(`🔧 Відновити міст (${ec.repairBridgeCost} ОУ)`, "", () => c().engineerRepairBridge(u));
          }
          if (!nearBr.destroyed && nearBr.hp > 0) {
            addBtn("💥 Підірвати міст", "danger-outline", () => c().engineerDestroyBridge(u));
          }
        }
      }
    }

    if (u.manualOverride) {
      addBtn("Передати Штабу", "", () => {
        u.manualOverride = false;
        u.targetLat = null; u.targetLng = null; u.targetUnitId = null;
        toast(`🤖 ${u.name}: передано під управління Штабу`);
        refreshRosterList();
        refreshBottomPanels();
      });
    } else {
      addBtn("Взяти в ручне", "active", () => {
        u.manualOverride = true;
        refreshRosterList();
        refreshBottomPanels();
      });
    }

    if (cfg.ECHELON_ORDER.indexOf(u.echelon) > 0) addBtn("Розділити", "", () => c().splitUnit(u));
    if (cfg.ECHELON_ORDER.indexOf(u.echelon) < cfg.ECHELON_ORDER.length - 1) addBtn("Об'єднати", "", () => c().mergeUnits(u));
    addBtn("Розформувати", "danger-outline", () => c().removeUnit(u));
  }

  function refreshSelectedStats() {
    const multiGroup = c().getSelectedPlayerUnits().filter((x) => !cfg.UNIT_DEFS[x.type].isHq);
    if (multiGroup.length > 1) {
      const avgHp = Math.round(multiGroup.reduce((s, x) => s + (x.hp / x.maxHp) * 100, 0) / multiGroup.length);
      const avgSup = Math.round(multiGroup.reduce((s, x) => s + x.supply, 0) / multiGroup.length);
      const avgMor = Math.round(multiGroup.reduce((s, x) => s + x.morale, 0) / multiGroup.length);
      document.getElementById("unit-panel-stats").innerHTML = `
        <div class="stat-box"><span>Склад групи</span><b>${multiGroup.length} підр.</b></div>
        <div class="stat-box"><span>Середнє HP</span><b>${avgHp}%</b></div>
        <div class="stat-box"><span>Забезпечення</span><b>${avgSup}%</b></div>
        <div class="stat-box"><span>Мораль</span><b>${avgMor}%</b></div>
      `;
      return;
    }

    const u = state.units.find((x) => x.id === state.selectedId);
    if (!u) return;
    const def = cfg.UNIT_DEFS[u.type];

    if (def.isHq) {
      const subs = state.units.filter((x) => x.parentHqId === u.id).length;
      document.getElementById("hq-panel-stats").innerHTML = `
        <div class="stat-box"><span>Міцність КСП</span><b>${Math.round(u.hp)}/${u.maxHp}</b></div>
        <div class="stat-box"><span>Радіус дії</span><b>${(def.cmdRadius / 1000).toFixed(0)} км</b></div>
        <div class="stat-box"><span>Підрозділів</span><b>${subs}</b></div>
        <div class="stat-box"><span>Статус</span><b>${u.hqDeployed ? "Розгорнутий" : "На марші"}</b></div>
      `;
    } else {
      let st = u.stance === "defend" ? "Оборона" : u.stance === "assault" ? "Штурм" : "Марш";
      if (u.pontoonBuild) st = `Буд. понтон: ${Math.ceil(u.pontoonBuild.timer)}с`;
      else if (u.rotatingToRear) st = "🔄 Ротація в тил";
      else if (u.reloadTimer > 0 && (u.type === "art" || u.type === "mlrs")) st = `Перезар: ${Math.ceil(u.reloadTimer)}с`;
      else if (u.replenishState === "fast") st = "++ Швидке поп.";
      else if (u.replenishState === "field") st = "+ Польове поп.";
      else if (u.fortified) st = "ВОП (Окоп)";

      document.getElementById("unit-panel-stats").innerHTML = `
        <div class="stat-box"><span>HP / Мораль</span><b>${Math.round((u.hp / u.maxHp) * 100)}% / ${Math.round(u.morale)}%</b></div>
        <div class="stat-box"><span>Забезпечення</span><b>${Math.round(u.supply)}%</b></div>
        <div class="stat-box"><span>Пригнічення</span><b>${Math.round(u.suppression)}%</b></div>
        <div class="stat-box"><span>Стійка / Досвід</span><b>${st} ${u.vet > 0 ? "★" + u.vet : ""}</b></div>
      `;
    }
  }

  function cEng() { return window.Taktik.cqbEngine; }

  const ONB_OP_KEY = "taktik_v85_seen_op_tip";
  const ONB_CQB_KEY = "taktik_v85_seen_cqb_tip";
  let deferredInstallPrompt = null;
  let activeOnboardingKey = null;

  function loadProfile() {
    const def = {
      winsOp: 0,
      lossesOp: 0,
      winsCqb: 0,
      lossesCqb: 0,
      completedScenarios: [],
      completedCqbMaps: [],
      totalWoundedSaved: 0,
      totalEnemyVehDestroyed: 0
    };
    try {
      const raw = localStorage.getItem(cfg.PROFILE_KEY || "taktik_v85_profile");
      if (!raw) return def;
      return { ...def, ...JSON.parse(raw) };
    } catch (e) {
      return def;
    }
  }

  function saveProfile(prof) {
    try {
      localStorage.setItem(cfg.PROFILE_KEY || "taktik_v85_profile", JSON.stringify(prof));
    } catch (e) {}
  }

  function setDoneBadge(el, visible) {
    if (!el) return;
    let badge = el.querySelector(".done-badge");
    if (visible && !badge) {
      badge = document.createElement("span");
      badge.className = "done-badge";
      badge.textContent = "✓";
      el.appendChild(badge);
    } else if (badge) {
      badge.style.display = visible ? "inline-block" : "none";
    }
  }

  function refreshCommanderProfileUi() {
    const prof = loadProfile();
    const bar = document.getElementById("commander-profile-bar");
    if (bar) {
      const totalWins = prof.winsOp + prof.winsCqb;
      const validScen = (prof.completedScenarios || []).filter((k) => k !== "dnipro_bridgehead");
      const scDone = validScen.length;
      const cqbDone = (prof.completedCqbMaps || []).length;
      bar.innerHTML =
        `<span>🎖️ Перемог: <b>${totalWins}</b> (Опер: ${prof.winsOp}, CQB: ${prof.winsCqb})</span>` +
        `<span>Сценарії: <b>${scDone}/5</b> • Міста CQB: <b>${cqbDone}/6</b></span>`;
    }
    document.querySelectorAll("[data-scen]").forEach((btn) => {
      const done = (prof.completedScenarios || []).includes(btn.dataset.scen);
      setDoneBadge(btn.querySelector("div") || btn, done);
    });
    document.querySelectorAll("[data-cqb-map]").forEach((btn) => {
      const done = (prof.completedCqbMaps || []).includes(btn.dataset.cqbMap);
      setDoneBadge(btn, done);
    });
  }

  function recordBattleResult(info) {
    if (!info) return;
    const prof = loadProfile();
    if (info.mode === "cqb") {
      if (info.win) {
        prof.winsCqb++;
        if (info.cqbMapKey && ["vovchansk", "irpin", "toretsk", "bakhmut", "avdiivka", "kherson"].includes(info.cqbMapKey) && !prof.completedCqbMaps.includes(info.cqbMapKey)) {
          prof.completedCqbMaps.push(info.cqbMapKey);
        }
      } else {
        prof.lossesCqb++;
      }
      prof.totalWoundedSaved += info.woundedSaved || 0;
      prof.totalEnemyVehDestroyed += info.enemyVehDestroyed || 0;
    } else {
      if (info.win) {
        prof.winsOp++;
        if (info.scenarioKey && !prof.completedScenarios.includes(info.scenarioKey)) {
          prof.completedScenarios.push(info.scenarioKey);
        }
      } else {
        prof.lossesOp++;
      }
    }
    saveProfile(prof);
    refreshCommanderProfileUi();
  }

  function syncDifficultyButtons() {
    const d = state.difficulty || "normal";
    document.querySelectorAll("[data-diff]").forEach((b) => {
      b.classList.toggle("active", b.dataset.diff === d);
    });
  }

  function syncFogButtons() {
    const on = Boolean(state.fogOfWar);
    state.sandboxConfig.fogOfWar = on;
    try { localStorage.setItem(cfg.FOG_KEY || "taktik_v85_fog", on ? "1" : "0"); } catch (e) {}

    const menuBtn = document.getElementById("btn-menu-fog");
    if (menuBtn) {
      menuBtn.textContent = `🌫️ Туман війни: ${on ? "ВКЛ" : "ВИКЛ"}`;
      menuBtn.classList.toggle("active", on);
    }
    const drawerBtn = document.getElementById("btn-toggle-fog");
    if (drawerBtn) {
      drawerBtn.textContent = `Туман війни: ${on ? "ВКЛ" : "ВИКЛ"}`;
      drawerBtn.classList.toggle("active", on);
    }
    const sbBtn = document.getElementById("btn-sb-fog");
    if (sbBtn) {
      sbBtn.textContent = `Туман війни: ${on ? "ВКЛ" : "ВИКЛ"}`;
      sbBtn.classList.toggle("active", on);
    }

    if (m() && m().syncUnitVisualState) {
      state.units.forEach((u) => m().syncUnitVisualState(u));
    }
    if (window.Taktik.cqbUi && state.mode === "cqb") {
      window.Taktik.cqbUi.refreshCqbUi();
    }
  }

  function maybeShowOnboarding(mode) {
    const key = mode === "cqb" ? ONB_CQB_KEY : ONB_OP_KEY;
    try {
      if (localStorage.getItem(key) === "1") return;
    } catch (e) {}
    const box = document.getElementById("onboarding-tip");
    const titleEl = document.getElementById("onb-title");
    const bodyEl = document.getElementById("onb-body");
    if (!box || !titleEl || !bodyEl) return;

    const isTouch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    activeOnboardingKey = key;
    if (mode === "cqb") {
      titleEl.textContent = "🏙️ Швидкий старт (Вуличний бій)";
      bodyEl.innerHTML = isTouch
        ? "• <b>Рамка пальцем</b> або панель <b>🪖 Склад роти</b> — вибір бійців.<br>• <b>Довгий тап</b> (або 🎯 Наказ тапом) — рух/вогонь/посадка в БМП.<br>• <b>Кнопки внизу</b> — 120мм міномет, дим, РЕБ, Медевак."
        : "• <b>ЛКМ рамкою</b> / <b>1–6</b> / панель <b>🪖</b> — вибір взводів та бійців.<br>• <b>ПКМ</b> — рух/вогонь/посадка в БМП; <b>ПКМ + тягнути</b> — сектор вогню.<br>• <b>Підтримка внизу</b> — 120мм наліт, дим, РЕБ, підкріплення.";
    } else {
      titleEl.textContent = "⚔️ Швидкий старт (Операція)";
      bodyEl.innerHTML = isTouch
        ? "• <b>Тап по юніту/КСП</b> — відкриває накази й замовлення сил.<br>• <b>Тап по карті</b> — маршрут або ціль вогню.<br>• <b>Захоплюйте ★ вузли</b> (+ОУ) та прикривайте логістику ППО."
        : "• <b>Клік по підрозділу / КСП</b> — вибір та розгортання нових сил.<br>• <b>1 клік по карті / ворогу</b> — маршрут або рубіж вогню.<br>• <b>Тримайте ★ вузли</b> (+18 ОУ) та використовуйте <b>📐 Army Map</b>.";
    }
    box.style.display = "block";
  }

  function closeAllDrawers() {
    document.querySelectorAll(".drawer").forEach((d) => d.classList.remove("open"));
  }

  function syncResumeAutosaveBtn() {
    const btn = document.getElementById("btn-resume-autosave");
    if (btn && c() && c().hasAutosave) {
      const has = c().hasAutosave();
      btn.style.display = has ? "flex" : "none";
      if (has && c().getAutosaveMeta) {
        const meta = c().getAutosaveMeta();
        const sub = document.getElementById("resume-autosave-meta");
        if (sub && meta) {
          const dt = new Date(meta.savedAt);
          const hm = `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
          sub.textContent = `Формат ${meta.format} • Підрозділів: ${meta.unitsCount} • Збережено о ${hm}`;
        }
      }
    }

    const cqbBtn = document.getElementById("btn-resume-cqb");
    if (cqbBtn && cEng() && cEng().hasCqbAutosave) {
      const hasCqb = cEng().hasCqbAutosave();
      cqbBtn.style.display = hasCqb ? "flex" : "none";
      if (hasCqb && cEng().getCqbAutosaveMeta) {
        const meta = cEng().getCqbAutosaveMeta();
        const sub = document.getElementById("resume-cqb-meta");
        if (sub && meta) {
          const dt = new Date(meta.savedAt);
          const hm = `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
          sub.textContent = `${meta.mapName} (${meta.format}) • Бійців: ${meta.aliveBlue} • о ${hm}`;
        }
      }
    }
  }

  async function refreshOfflineCacheStatus() {
    const el = document.getElementById("offline-cache-status");
    if (!el || !m() || !m().getTileCacheCount) return;
    const count = await m().getTileCacheCount();
    const netTxt = navigator.onLine ? "Онлайн" : "Офлайн";
    el.textContent = `${netTxt} • Збережено в кеші тайлів: ${count}`;
  }

  function closeMainMenu() {
    document.getElementById("modal-menu").classList.remove("open");
    m().forceInvalidateMap();
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }

  function showEndgame(title, desc, aar) {
    document.getElementById("endgame-title").textContent = title;
    document.getElementById("endgame-desc").textContent = desc;
    const aarEl = document.getElementById("endgame-aar");
    if (aarEl) {
      if (!aar) {
        aarEl.innerHTML = "";
      } else if (aar.mode === "cqb") {
        aarEl.innerHTML = `
          <div class="aar-card"><span>Тривалість бою</span><b>${formatDuration(aar.durationSec)}</b></div>
          <div class="aar-card"><span>Контроль рубежів</span><b>${aar.objectivesText}</b></div>
          <div class="aar-card"><span>Втрати роти (200 / 300)</span><b>${aar.blueKia} / ${aar.blueWia} (врятовано: ${aar.woundedSaved})</b></div>
          <div class="aar-card"><span>Втрати ворога</span><b>${aar.redKia} ос. • техніки: ${aar.enemyVehDestroyed}</b></div>
          <div class="aar-card aar-mvp"><span>🏆 Найрезультативніший підрозділ (MVP)</span><b>${aar.mvpText}</b></div>
        `;
      } else {
        aarEl.innerHTML = `
          <div class="aar-card"><span>Тривалість операції</span><b>${formatDuration(aar.durationSec)}</b></div>
          <div class="aar-card"><span>Стратегічні вузли</span><b>${aar.objectivesText}</b></div>
          <div class="aar-card"><span>Втрачено підрозділів (Сині)</span><b>${aar.blueLost}</b></div>
          <div class="aar-card"><span>Знищено сил ворога</span><b>${aar.redLost}</b></div>
          <div class="aar-card aar-mvp"><span>🏆 Найрезультативніший підрозділ (MVP)</span><b>${aar.mvpText}</b></div>
        `;
      }
    }
    document.getElementById("modal-endgame").classList.add("open");
  }

  function bindUiEvents() {
    document.querySelectorAll("[data-ecomult]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-ecomult]").forEach((b) => {
          b.classList.toggle("active", b.dataset.ecomult === btn.dataset.ecomult);
        });
        state.ecoMultiplier = Number(btn.dataset.ecomult) || 1;
        c().recalcExpectedIncome();
        updateTopHud();
      });
    });

    document.querySelectorAll("[data-mtab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-mtab]").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".menu-tab-pane").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        const pane = document.getElementById(`mtab-${btn.dataset.mtab}`);
        if (pane) pane.classList.add("active");
      });
    });

    document.querySelectorAll("[data-mgtab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        closeMainMenu();
        document.getElementById("modal-guide").classList.add("open");
        const tabBtn = document.querySelector(`[data-gtab="${btn.dataset.mgtab}"]`);
        if (tabBtn) tabBtn.click();
      });
    });

    // Конструктор операції (офлайн)
    const runCitySearch = () => {
      const inp = document.getElementById("sb-city-input");
      if (!inp || !sb()) return;
      const res = sb().searchLocation(inp.value);
      if (res) {
        toast(`📍 ${res.name} — офлайн-рельєф завантажено`);
        document.querySelectorAll("[data-sb-city]").forEach((b) => b.classList.remove("active"));
      } else {
        toast("Місто не знайдено у офлайн-базі. Введіть інше або координати (напр. 50.45, 30.52)");
      }
    };
    document.getElementById("btn-sb-search").addEventListener("click", runCitySearch);
    document.getElementById("sb-city-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); runCitySearch(); }
    });
    document.getElementById("btn-sb-use-view").addEventListener("click", () => {
      const view = m().getViewInfo();
      state.freeRegion = [view.center.lat, view.center.lng, view.zoom];
      if (t()) t().loadTerrainForFreeOp(view.center.lat, view.center.lng);
      document.querySelectorAll("[data-sb-city]").forEach((b) => b.classList.remove("active"));
      toast(`📍 Обрано поточний центр карти (${view.center.lat.toFixed(2)}, ${view.center.lng.toFixed(2)})`);
    });
    document.querySelectorAll("[data-sb-city]").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("[data-sb-city]").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        const [lat, lng, z] = b.dataset.sbCity.split(",").map(Number);
        state.freeRegion = [lat, lng, z];
        m().setView(lat, lng, z);
        if (t()) t().loadTerrainForFreeOp(lat, lng);
      });
    });
    document.querySelectorAll("[data-sb-format]").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("[data-sb-format]").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        state.sandboxConfig.format = b.dataset.sbFormat;
      });
    });
    document.querySelectorAll("[data-sb-ou]").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("[data-sb-ou]").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        if (b.dataset.sbOu === "unlimited") {
          state.sandboxConfig.unlimitedOu = true;
        } else {
          state.sandboxConfig.unlimitedOu = false;
          state.sandboxConfig.startOu = Number(b.dataset.sbOu) || 1200;
        }
      });
    });
    document.querySelectorAll("[data-sb-eco]").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("[data-sb-eco]").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        state.sandboxConfig.ecoMultiplier = Number(b.dataset.sbEco) || 1.5;
      });
    });

    document.getElementById("btn-sb-shared").addEventListener("click", (e) => {
      state.sandboxConfig.sharedHq = !state.sandboxConfig.sharedHq;
      e.target.classList.toggle("active", state.sandboxConfig.sharedHq);
      e.target.textContent = `КСП: ${state.sandboxConfig.sharedHq ? "Спільний" : "Роздільні"}`;
    });
    document.getElementById("btn-sb-fog").addEventListener("click", () => {
      state.fogOfWar = !state.fogOfWar;
      syncFogButtons();
    });
    document.getElementById("btn-sb-terrain").addEventListener("click", (e) => {
      state.sandboxConfig.terrainEnabled = !state.sandboxConfig.terrainEnabled;
      e.target.classList.toggle("active", state.sandboxConfig.terrainEnabled);
      e.target.textContent = `Рельєф і річки: ${state.sandboxConfig.terrainEnabled ? "ВКЛ" : "ВИКЛ"}`;
    });
    document.getElementById("btn-sb-win").addEventListener("click", (e) => {
      state.sandboxConfig.winCondition = state.sandboxConfig.winCondition === "standard" ? "endless" : "standard";
      const endless = state.sandboxConfig.winCondition === "endless";
      e.target.classList.toggle("active", endless);
      e.target.textContent = `Перемога: ${endless ? "Без кінця" : "Стандарт"}`;
    });
    document.getElementById("sb-ally-doc").addEventListener("change", (e) => {
      state.sandboxConfig.allyDoctrine = e.target.value;
    });
    document.getElementById("sb-enemy-doc").addEventListener("change", (e) => {
      state.sandboxConfig.enemyDoctrine = e.target.value;
    });
    document.getElementById("btn-sb-launch-auto").addEventListener("click", () => sb() && sb().openConstructor(true));
    document.getElementById("btn-sb-launch-empty").addEventListener("click", () => sb() && sb().openConstructor(false));

    // Вуличний бій (Google Карта, 1v1 / 2v2 / 3v3)
    document.querySelectorAll("[data-cqb-map]").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("[data-cqb-map]").forEach((x) => x.classList.remove("active"));
        document.getElementById("btn-cqb-use-view").classList.remove("active");
        b.classList.add("active");
        if (window.Taktik.cqbState) {
          window.Taktik.cqbState.mapKey = b.dataset.cqbMap;
          window.Taktik.cqbState.customCenter = null;
        }
      });
    });
    document.querySelectorAll("[data-cqb-format]").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("[data-cqb-format]").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        if (window.Taktik.cqbState) {
          window.Taktik.cqbState.format = b.dataset.cqbFormat;
        }
      });
    });
    document.querySelectorAll("[data-cqb-op]").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("[data-cqb-op]").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        if (window.Taktik.cqbState) {
          if (b.dataset.cqbOp === "unlimited") {
            window.Taktik.cqbState.unlimitedOp = true;
          } else {
            window.Taktik.cqbState.unlimitedOp = false;
            window.Taktik.cqbState.startOp = Number(b.dataset.cqbOp) || 160;
          }
        }
      });
    });
    document.getElementById("btn-cqb-use-view").addEventListener("click", (e) => {
      document.querySelectorAll("[data-cqb-map]").forEach((x) => x.classList.remove("active"));
      e.target.classList.add("active");
      if (window.Taktik.cqbState) {
        const view = m().getViewInfo();
        window.Taktik.cqbState.customCenter = { lat: view.center.lat, lng: view.center.lng };
        toast(`📍 Обрано поточний центр карти (${view.center.lat.toFixed(3)}, ${view.center.lng.toFixed(3)})`);
      }
    });
    document.getElementById("btn-start-cqb").addEventListener("click", () => {
      if (window.Taktik.cqbEngine && window.Taktik.cqbState) {
        window.Taktik.cqbEngine.startCqbBattle(
          window.Taktik.cqbState.mapKey,
          window.Taktik.cqbState.customCenter,
          window.Taktik.cqbState.format
        );
      }
    });

    const resumeBtn = document.getElementById("btn-resume-autosave");
    if (resumeBtn) {
      resumeBtn.addEventListener("click", () => {
        if (!c() || !c().resumeAutosave()) toast("Збереження не знайдено");
      });
    }
    const resumeCqbBtn = document.getElementById("btn-resume-cqb");
    if (resumeCqbBtn) {
      resumeCqbBtn.addEventListener("click", () => {
        if (!cEng() || !cEng().resumeCqbAutosave()) toast("Збережений вуличний бій не знайдено");
      });
    }
    document.querySelectorAll("[data-diff]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.difficulty = btn.dataset.diff;
        try { localStorage.setItem(cfg.DIFFICULTY_KEY || "taktik_v85_difficulty", state.difficulty); } catch (e) {}
        syncDifficultyButtons();
        const def = cfg.getDifficultyDef ? cfg.getDifficultyDef() : null;
        if (def) toast(`⚙️ Складність ШІ: ${def.label}`);
      });
    });
    const onbDismiss = document.getElementById("btn-onboarding-dismiss");
    if (onbDismiss) {
      onbDismiss.addEventListener("click", () => {
        if (activeOnboardingKey) {
          try { localStorage.setItem(activeOnboardingKey, "1"); } catch (e) {}
        }
        const box = document.getElementById("onboarding-tip");
        if (box) box.style.display = "none";
      });
    }
    const pwaInstallBtn = document.getElementById("btn-pwa-install");
    window.addEventListener("beforeinstallprompt", (ev) => {
      ev.preventDefault();
      deferredInstallPrompt = ev;
      if (pwaInstallBtn) pwaInstallBtn.style.display = "block";
    });
    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      if (pwaInstallBtn) pwaInstallBtn.style.display = "none";
      toast("✅ ТАКТИК встановлено як офлайн-додаток!");
    });
    if (pwaInstallBtn) {
      pwaInstallBtn.addEventListener("click", async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        try { await deferredInstallPrompt.userChoice; } catch (e) {}
        deferredInstallPrompt = null;
        pwaInstallBtn.style.display = "none";
      });
    }
    const menuFogBtn = document.getElementById("btn-menu-fog");
    if (menuFogBtn) {
      menuFogBtn.addEventListener("click", () => {
        state.fogOfWar = !state.fogOfWar;
        syncFogButtons();
        toast(state.fogOfWar ? "🌫️ Туман війни УВІМКНЕНО для всіх режимів" : "👁️ Туман війни ВИМКНЕНО");
      });
    }
    document.getElementById("btn-menu").addEventListener("click", () => {
      syncResumeAutosaveBtn();
      syncDifficultyButtons();
      syncFogButtons();
      refreshCommanderProfileUi();
      document.getElementById("modal-menu").classList.add("open");
    });
    document.getElementById("btn-close-menu").addEventListener("click", closeMainMenu);
    document.getElementById("btn-start-free").addEventListener("click", () => c().beginFreeOpLocationPick());
    document.getElementById("btn-menu-guide").addEventListener("click", () => {
      closeMainMenu();
      document.getElementById("modal-guide").classList.add("open");
    });

    const muteBtn = document.getElementById("btn-mute");
    if (muteBtn && window.Taktik.audio) {
      const syncMuteIcon = () => {
        const isMuted = window.Taktik.audio.isMuted();
        muteBtn.textContent = isMuted ? "🔇" : "🔊";
        muteBtn.classList.toggle("active", !isMuted);
      };
      syncMuteIcon();
      muteBtn.addEventListener("click", () => {
        window.Taktik.audio.toggleMute();
        syncMuteIcon();
        toast(window.Taktik.audio.isMuted() ? "🔇 Звук вимкнено" : "🔊 Звук увімкнено");
      });
    }

    document.getElementById("btn-end-restart").addEventListener("click", () => {
      document.getElementById("modal-endgame").classList.remove("open");
      if (state.mode === "cqb" && window.Taktik.cqbEngine) {
        window.Taktik.cqbEngine.restartCqbBattle();
      } else {
        c().restartCurrentOperation();
      }
    });
    document.getElementById("btn-end-continue").addEventListener("click", () => document.getElementById("modal-endgame").classList.remove("open"));
    document.getElementById("btn-end-menu").addEventListener("click", () => {
      document.getElementById("modal-endgame").classList.remove("open");
      syncResumeAutosaveBtn();
      syncDifficultyButtons();
      refreshCommanderProfileUi();
      document.getElementById("modal-menu").classList.add("open");
    });

    document.getElementById("btn-sandbox-io").addEventListener("click", () => {
      document.getElementById("io-textarea").value = c().exportScenarioData();
      document.getElementById("modal-io").classList.add("open");
    });
    document.getElementById("btn-close-io").addEventListener("click", () => document.getElementById("modal-io").classList.remove("open"));
    document.getElementById("btn-ls-save").addEventListener("click", () => {
      const json = c().exportScenarioData();
      localStorage.setItem(cfg.SAVE_KEY, json);
      if (c().saveAutosave) c().saveAutosave();
      syncResumeAutosaveBtn();
      document.getElementById("io-textarea").value = json;
      toast("Збережено у пам'ять браузера");
    });
    document.getElementById("btn-ls-load").addEventListener("click", () => {
      const saved = localStorage.getItem(cfg.SAVE_KEY);
      if (!saved) { toast("Немає збереженої гри"); return; }
      c().importScenarioData(saved);
      document.getElementById("modal-io").classList.remove("open");
    });
    document.getElementById("btn-json-export").addEventListener("click", () => {
      const ta = document.getElementById("io-textarea");
      const json = c().exportScenarioData();
      ta.value = json;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(json).catch(() => {
          ta.select();
          document.execCommand("copy");
        });
      } else {
        ta.select();
        document.execCommand("copy");
      }
      toast("JSON експортовано та скопійовано");
    });
    document.getElementById("btn-json-import").addEventListener("click", () => {
      c().importScenarioData(document.getElementById("io-textarea").value);
      document.getElementById("modal-io").classList.remove("open");
    });

    document.querySelectorAll("[data-scen]").forEach((b) => b.addEventListener("click", () => c().startScenario(b.dataset.scen)));
    document.querySelectorAll("[data-battle]").forEach((b) => b.addEventListener("click", () => c().startTeamBattle(b.dataset.battle)));
    document.getElementById("btn-guide").addEventListener("click", () => document.getElementById("modal-guide").classList.add("open"));
    document.getElementById("btn-close-guide").addEventListener("click", () => document.getElementById("modal-guide").classList.remove("open"));

    document.querySelectorAll("[data-gtab]").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("[data-gtab]").forEach((x) => x.classList.remove("active"));
        document.querySelectorAll(".tab-pane").forEach((p) => p.classList.remove("active"));
        b.classList.add("active");
        document.getElementById(`gtab-${b.dataset.gtab}`).classList.add("active");
      });
    });

    document.getElementById("tab-hq-actions").addEventListener("click", () => {
      state.hqTab = "actions";
      refreshBottomPanels();
    });

    document.getElementById("tab-hq-forces").addEventListener("click", () => {
      state.hqTab = "forces";
      refreshBottomPanels();
    });

    document.querySelectorAll("[data-quick-hq]").forEach((chip) => {
      chip.addEventListener("click", () => {
        const targetType = chip.dataset.quickHq;
        let found = null;
        if (targetType === "hq_bn") {
          found = state.units.find((u) => u.faction === "blue" && u.type === "hq_bn" && u.ownerId === "blue_player")
            || state.units.find((u) => u.faction === "blue" && u.type === "hq_bn");
        } else {
          found = state.units.find((u) => u.faction === "blue" && u.type === targetType);
        }
        if (!found) {
          toast(`У вас ще немає розгорнутого: ${cfg.UNIT_DEFS[targetType].name}`);
          return;
        }
        clearPendingActions(true);
        c().setSelection([found.id]);
        state.hqTab = "actions";
        m().panTo(found.lat, found.lng);
      });
    });

    const opBoxBtn = document.getElementById("btn-op-box");
    if (opBoxBtn) {
      opBoxBtn.addEventListener("click", () => {
        const next = !state.opBoxSelectMode;
        clearPendingActions(true);
        state.opBoxSelectMode = next;
        opBoxBtn.classList.toggle("active", next);
        updateCancelButton();
        if (next) toast("⬚ Протягніть рамку по карті, щоб вибрати кілька рот (або затисніть Shift)");
      });
    }

    document.getElementById("btn-layers").addEventListener("click", () => {
      const was = document.getElementById("drawer-layers").classList.contains("open");
      closeAllDrawers();
      if (!was) {
        document.getElementById("drawer-layers").classList.add("open");
        refreshOfflineCacheStatus();
      }
    });

    const cacheBtn = document.getElementById("btn-cache-offline-area");
    if (cacheBtn) {
      cacheBtn.addEventListener("click", async () => {
        if (!m() || !m().cacheCurrentViewportTiles) return;
        const statusEl = document.getElementById("offline-cache-status");
        cacheBtn.disabled = true;
        cacheBtn.textContent = "⏳ Завантаження...";
        const res = await m().cacheCurrentViewportTiles((done, total) => {
          if (statusEl) statusEl.textContent = `Кешування: ${done} / ${total} тайлів...`;
        });
        cacheBtn.disabled = false;
        cacheBtn.textContent = "📥 Закешувати район";
        await refreshOfflineCacheStatus();
        toast(res.ok ? `✅ Збережено в офлайн (${res.done}/${res.total} тайлів)` : "Немає мережі для завантаження нових тайлів");
      });
    }
    const clearCacheBtn = document.getElementById("btn-clear-tile-cache");
    if (clearCacheBtn) {
      clearCacheBtn.addEventListener("click", async () => {
        if (!m() || !m().clearTileCache) return;
        await m().clearTileCache();
        await refreshOfflineCacheStatus();
        toast("🗑️ Кеш завантажених карт очищено");
      });
    }

    document.getElementById("btn-tools").addEventListener("click", () => {
      const was = document.getElementById("drawer-tools").classList.contains("open");
      closeAllDrawers();
      if (!was) document.getElementById("drawer-tools").classList.add("open");
    });

    document.getElementById("btn-roster").addEventListener("click", () => {
      const was = document.getElementById("drawer-roster").classList.contains("open");
      closeAllDrawers();
      if (!was) {
        refreshRosterList();
        document.getElementById("drawer-roster").classList.add("open");
      }
    });
    document.getElementById("btn-close-roster").addEventListener("click", () => document.getElementById("drawer-roster").classList.remove("open"));

    document.getElementById("btn-log").addEventListener("click", () => {
      const was = document.getElementById("drawer-log").classList.contains("open");
      closeAllDrawers();
      if (!was) document.getElementById("drawer-log").classList.add("open");
    });
    document.getElementById("btn-close-log").addEventListener("click", () => document.getElementById("drawer-log").classList.remove("open"));

    document.getElementById("btn-close-hq").addEventListener("click", () => {
      c().setSelection([]);
    });

    document.getElementById("btn-close-unit").addEventListener("click", () => {
      c().setSelection([]);
    });

    document.querySelectorAll("[data-layer]").forEach((b) => b.addEventListener("click", () => m().setMapLayer(b.dataset.layer)));
    document.querySelectorAll("[data-fly]").forEach((b) => {
      b.addEventListener("click", () => {
        const [lat, lng, z] = b.dataset.fly.split(",").map(Number);
        m().setView(lat, lng, z);
        closeAllDrawers();
      });
    });

    document.getElementById("btn-toggle-paint").addEventListener("click", (e) => {
      state.showPaint = !state.showPaint;
      e.target.textContent = `Лінія фронту: ${state.showPaint ? "ВКЛ" : "ВИКЛ"}`;
      e.target.classList.toggle("active", state.showPaint);
    });

    document.getElementById("btn-toggle-fog").addEventListener("click", () => {
      state.fogOfWar = !state.fogOfWar;
      syncFogButtons();
      toast(state.fogOfWar ? "🌫️ Туман війни УВІМКНЕНО" : "👁️ Туман війни ВИМКНЕНО");
    });

    document.getElementById("btn-toggle-night").addEventListener("click", (e) => {
      state.nightFilter = !state.nightFilter;
      e.target.textContent = `🌙 Нічний фільтр: ${state.nightFilter ? "ВКЛ" : "ВИКЛ"}`;
      e.target.classList.toggle("active", state.nightFilter);
      m().applyNightFilter();
    });

    document.getElementById("btn-toggle-terrain").addEventListener("click", (e) => {
      state.showTerrain = !state.showTerrain;
      e.target.textContent = `🌲 Контури рельєфу: ${state.showTerrain ? "ВКЛ" : "ВИКЛ"}`;
      e.target.classList.toggle("active", state.showTerrain);
    });

    document.querySelectorAll("[data-speed]").forEach((b) => {
      b.addEventListener("click", () => {
        const spd = Number(b.dataset.speed);
        state.speed = spd;
        if (spd > 0 && state.mode === "cqb" && window.Taktik.cqbState && window.Taktik.cqbState.planningPhase) {
          window.Taktik.cqbEngine.endCqbPlanningPhase();
          return;
        }
        if (spd > 0 && state.planningPhase) {
          state.planningPhase = false;
          refreshCoalitionBar();
        }
        syncSpeedButtons();
      });
    });

    document.querySelectorAll("[data-arrowcol]").forEach((b) => {
      b.addEventListener("click", () => {
        document.querySelectorAll("[data-arrowcol]").forEach((x) => x.classList.remove("active"));
        b.classList.add("active");
        state.arrowColor = b.dataset.arrowcol;
      });
    });

    document.querySelectorAll("[data-tool]").forEach((b) => {
      b.addEventListener("click", () => {
        const toolName = b.dataset.tool;
        const same = state.activeTool === toolName;
        clearPendingActions(true);
        if (!same) {
          state.activeTool = toolName;
          b.classList.add("active");
          const hint = toolName === "eraser"
            ? "Гумка: натисніть на карті поруч з міткою або стрілкою для видалення"
            : toolName === "ruler"
              ? "Далекомір: оберіть початкову та кінцеву точки на карті"
              : "Натисніть на карті для нанесення знаку";
          toast(hint);
        }
        closeAllDrawers();
        updateCancelButton();
      });
    });

    document.getElementById("btn-clear-drawings").addEventListener("click", () => {
      state.killZones = []; state.phaseLines = []; state.tacticalArrows = [];
      state.obsPosts = []; state.minefields = [];
      state.pontoons = state.pontoons.filter((pt) => pt.real);
      state.markers = []; state.rulerPts = []; state.rulerInfo = "";
      toast("Розмітку очищено");
    });

    document.getElementById("sb-owner-select").addEventListener("change", (e) => {
      state.sandboxConfig.brushOwner = e.target.value;
      state.sandboxFaction = e.target.value.startsWith("red") ? "red" : "blue";
    });

    document.querySelectorAll("[data-sb-obj]").forEach((b) => {
      b.addEventListener("click", () => {
        const obj = b.dataset.sbObj;
        const same = state.sandboxConfig.placeObject === obj;
        clearPendingActions(true);
        if (!same) {
          state.sandboxConfig.placeObject = obj;
          b.classList.add("active");
          toast(`Редактор: натисніть на карті, щоб додати (${b.textContent})`);
        }
        updateCancelButton();
      });
    });

    document.getElementById("btn-sb-auto").addEventListener("click", () => sb() && sb().autoDeployAtCenter());
    document.getElementById("btn-sb-play-toggle").addEventListener("click", () => sb() && sb().togglePlayEditor());

    document.getElementById("btn-sandbox-brush").addEventListener("click", (e) => {
      const next = !state.brushActive;
      clearPendingActions(true);
      state.brushActive = next;
      e.target.classList.toggle("active", next);
      updateCancelButton();
    });

    document.getElementById("cancel-action-bar").addEventListener("click", () => clearPendingActions(false));

    window.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        clearPendingActions(false);
        if (state.selectedId || (state.selectedIds && state.selectedIds.length > 0)) {
          c().setSelection([]);
        }
      }
      if (e.code === "Space") {
        const tag = document.activeElement && document.activeElement.tagName;
        if (tag === "TEXTAREA" || tag === "INPUT") return;
        e.preventDefault();
        const next = state.speed === 0 ? 1 : 0;
        state.speed = next;
        if (next > 0 && state.mode === "cqb" && window.Taktik.cqbState && window.Taktik.cqbState.planningPhase) {
          window.Taktik.cqbEngine.endCqbPlanningPhase();
          return;
        }
        if (next > 0 && state.planningPhase) {
          state.planningPhase = false;
          refreshCoalitionBar();
        }
        syncSpeedButtons();
      }
      if (state.mode !== "cqb") {
        const tag = document.activeElement && document.activeElement.tagName;
        if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") return;
        const gNum = e.key >= "1" && e.key <= "5" ? Number(e.key) : 0;
        if (gNum > 0) {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const sel = c().getSelectedPlayerUnits().filter((u) => !cfg.UNIT_DEFS[u.type].isHq);
            if (sel.length > 0) {
              state.controlGroups[gNum] = sel.map((u) => u.id);
              toast(`💾 Групу ${gNum} збережено (${sel.length} підр.)`);
            } else {
              toast("Спочатку виділіть бойові підрозділи для групи");
            }
          } else if (!e.altKey) {
            const ids = (state.controlGroups[gNum] || []).filter((id) => state.units.some((u) => u.id === id));
            if (ids.length > 0) {
              c().setSelection(ids);
              toast(`🪖 Група ${gNum} (${ids.length} підр.)`);
            }
          }
        }
      }
    });
    window.addEventListener("offline", () => {
      toast("📡 Інтернет зник — увімкнено офлайн-режим (кеш + тактична сітка)");
      refreshOfflineCacheStatus();
    });
    window.addEventListener("online", () => {
      refreshOfflineCacheStatus();
    });
  }

  window.Taktik.ui = {
    toast,
    addLog,
    updateTerrainCursorBadge,
    updateCancelButton,
    clearPendingActions,
    syncSpeedButtons,
    refreshCoalitionBar,
    syncSandboxUi,
    syncResumeAutosaveBtn,
    syncDifficultyButtons,
    syncFogButtons,
    refreshCommanderProfileUi,
    recordBattleResult,
    maybeShowOnboarding,
    refreshOfflineCacheStatus,
    endPlanningPhase,
    updateTopHud,
    rebuildDeployStrip,
    refreshRosterList,
    refreshBottomPanels,
    renderHqPanel,
    renderUnitPanel,
    refreshSelectedStats,
    closeAllDrawers,
    closeMainMenu,
    showEndgame,
    bindUiEvents
  };

  window.addEventListener("load", async () => {
    if ("serviceWorker" in navigator && (location.protocol === "http:" || location.protocol === "https:")) {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }
    const ok = await m().ensureLeafletReady();
    m().initMap(ok);
    bindUiEvents();
    if (window.Taktik.cqbUi) window.Taktik.cqbUi.bindCqbEvents();
    rebuildDeployStrip();
    updateTopHud();
    refreshRosterList();
    refreshBottomPanels();
    syncResumeAutosaveBtn();
    syncDifficultyButtons();
    syncFogButtons();
    refreshCommanderProfileUi();
    c().startGameLoop();
  });
})();
