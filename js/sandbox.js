(function () {
  "use strict";

  window.Taktik = window.Taktik || {};

  const cfg = window.Taktik.config;
  const state = window.Taktik.state;

  function m() { return window.Taktik.map; }
  function t() { return window.Taktik.terrain; }
  function c() { return window.Taktik.combat; }
  function ui() { return window.Taktik.ui; }

  function searchLocation(query) {
    const raw = (query || "").trim();
    if (!raw) return null;

    const coordMatch = raw.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (coordMatch) {
      const lat = Number(coordMatch[1]);
      const lng = Number(coordMatch[2]);
      if (lat >= -85 && lat <= 85 && lng >= -180 && lng <= 180) {
        const zoom = 11;
        state.freeRegion = [lat, lng, zoom];
        m().setView(lat, lng, zoom);
        if (t()) t().loadTerrainForFreeOp(lat, lng);
        return { name: `${lat.toFixed(3)}, ${lng.toFixed(3)}`, lat, lng, zoom };
      }
    }

    const q = raw.toLowerCase();
    const list = cfg.OFFLINE_LOCATIONS || [];
    const found = list.find((loc) => loc.name.toLowerCase() === q)
      || list.find((loc) => loc.name.toLowerCase().startsWith(q))
      || list.find((loc) => loc.name.toLowerCase().includes(q));

    if (!found) return null;

    state.freeRegion = [found.lat, found.lng, found.zoom];
    m().setView(found.lat, found.lng, found.zoom);
    if (t()) t().loadTerrainForFreeOp(found.lat, found.lng);
    return found;
  }

  function applyConfigToState() {
    const sc = state.sandboxConfig;
    state.fogOfWar = sc.fogOfWar;
    if (ui() && ui().syncFogButtons) ui().syncFogButtons();
    state.ecoMultiplier = sc.ecoMultiplier;
    state.terrainEnabled = sc.terrainEnabled;
    state.winCondition = sc.winCondition;
    state.unlimitedOu = sc.unlimitedOu || sc.format === "free_sandbox";
    state.battleFormat = sc.format === "2v2" ? "2v2" : (sc.format === "3v3" || sc.format === "bot_vs_bot") ? "3v3" : "1v1";
  }

  function buildCustomNodes(cLat, cLng, format) {
    const nodes = [{ id: "sb_n0", name: "Центральний вузол +18 ОУ", lat: cLat, lng: cLng, owner: null, capProgress: 0 }];
    if (format === "1v1" || format === "free_sandbox") {
      const [n1Lat, n1Lng] = m().offsetLatLng(cLat, cLng, 5800, 0.2);
      const [n2Lat, n2Lng] = m().offsetLatLng(cLat, cLng, 5800, 2.9);
      nodes.push({ id: "sb_n1", name: "Північний рубіж +18 ОУ", lat: n1Lat, lng: n1Lng, owner: null, capProgress: 0 });
      nodes.push({ id: "sb_n2", name: "Південний рубіж +18 ОУ", lat: n2Lat, lng: n2Lng, owner: null, capProgress: 0 });
    } else if (format === "2v2") {
      const [n1Lat, n1Lng] = m().offsetLatLng(cLat, cLng, 7500, 0.15);
      const [n2Lat, n2Lng] = m().offsetLatLng(cLat, cLng, 7500, 3.0);
      const [n3Lat, n3Lng] = m().offsetLatLng(cLat, cLng, 6000, 1.57);
      nodes.push({ id: "sb_n1", name: "Північний вузол +18 ОУ", lat: n1Lat, lng: n1Lng, owner: null, capProgress: 0 });
      nodes.push({ id: "sb_n2", name: "Південний вузол +18 ОУ", lat: n2Lat, lng: n2Lng, owner: null, capProgress: 0 });
      nodes.push({ id: "sb_n3", name: "Східна переправа +18 ОУ", lat: n3Lat, lng: n3Lng, owner: null, capProgress: 0 });
    } else {
      const [n1Lat, n1Lng] = m().offsetLatLng(cLat, cLng, 12000, 0.1);
      const [n2Lat, n2Lng] = m().offsetLatLng(cLat, cLng, 12000, 3.05);
      const [n3Lat, n3Lng] = m().offsetLatLng(cLat, cLng, 8000, -0.9);
      const [n4Lat, n4Lng] = m().offsetLatLng(cLat, cLng, 8000, 1.9);
      nodes.push({ id: "sb_n1", name: "Північний фланг +18 ОУ", lat: n1Lat, lng: n1Lng, owner: null, capProgress: 0 });
      nodes.push({ id: "sb_n2", name: "Південний фланг +18 ОУ", lat: n2Lat, lng: n2Lng, owner: null, capProgress: 0 });
      nodes.push({ id: "sb_n3", name: "Західні висоти +18 ОУ",  lat: n3Lat, lng: n3Lng, owner: null, capProgress: 0 });
      nodes.push({ id: "sb_n4", name: "Східний вузол +18 ОУ",   lat: n4Lat, lng: n4Lng, owner: null, capProgress: 0 });
    }
    state.activeNodes = nodes;
  }

  function spawnStarterBattalion(faction, ownerId, hqName, shortTag, hqLat, hqLng, parentHqId, isPlayerUnit) {
    const bn = c().createUnit({
      faction,
      ownerId,
      type: "hq_bn",
      name: hqName,
      lat: hqLat,
      lng: hqLng,
      hqMode: isPlayerUnit ? "defend" : "attack",
      parentHqId
    });
    const dir = faction === "blue" ? 1 : -1;
    const tag = shortTag ? `(${shortTag})` : "";
    const auto = !isPlayerUnit;

    c().createUnit({
      faction, ownerId, type: "inf",
      name: tag ? `ПІХ${tag}` : "1-Піх",
      lat: hqLat + 0.008, lng: hqLng + dir * 0.032,
      parentHqId: bn.id, manualOverride: false, stance: auto ? "assault" : "defend"
    });
    c().createUnit({
      faction, ownerId, type: "mech",
      name: tag ? `МЕХ${tag}` : "1-Мех",
      lat: hqLat - 0.008, lng: hqLng + dir * 0.032,
      parentHqId: bn.id, manualOverride: false, stance: auto ? "assault" : "defend"
    });
    c().createUnit({
      faction, ownerId, type: "art",
      name: tag ? `САУ${tag}` : "1-САУ",
      lat: hqLat, lng: hqLng - dir * 0.025,
      parentHqId: bn.id
    });
    return bn;
  }

  function autoDeployAtCenter() {
    const view = m().getViewInfo();
    const cLat = view.center.lat;
    const cLng = view.center.lng;
    const sc = state.sandboxConfig;

    [...state.units].forEach((u) => c().removeUnit(u));
    state.paintSeeds = [];
    state.commanders = [];
    state.allyPings = [];

    if (t()) t().loadTerrainForFreeOp(cLat, cLng);
    buildCustomNodes(cLat, cLng, sc.format);

    const targetZoom = sc.format === "2v2" ? 10 : (sc.format === "3v3" || sc.format === "bot_vs_bot") ? 9 : 11;
    m().setView(cLat, cLng, targetZoom);

    const startOu = sc.unlimitedOu ? 99999 : sc.startOu;
    state.ou = { blue: startOu, red: startOu };
    let selectUnit = null;

    if (sc.format === "free_sandbox") {
      const [bLat, bLng] = m().offsetLatLng(cLat, cLng, 6000, -Math.PI * 0.5);
      const [rLat, rLng] = m().offsetLatLng(cLat, cLng, 6000, Math.PI * 0.5);
      selectUnit = c().createUnit({ faction: "blue", ownerId: "blue_player", type: "hq_bde", name: "КСП Синіх", lat: bLat, lng: bLng });
      c().createUnit({ faction: "red", ownerId: "red_bot_1", type: "hq_bde", name: "КСП Червоних", lat: rLat, lng: rLng });
    } else if (sc.format === "1v1") {
      const [bLat, bLng] = m().offsetLatLng(cLat, cLng, 9500, -Math.PI * 0.5);
      const [rLat, rLng] = m().offsetLatLng(cLat, cLng, 9500, Math.PI * 0.5);
      const bde = c().createUnit({ faction: "blue", ownerId: "blue_player", type: "hq_bde", name: "КСП Бригади", lat: bLat, lng: bLng });
      const [bnLat, bnLng] = m().offsetLatLng(bLat, bLng, 4200, Math.PI * 0.5);
      selectUnit = spawnStarterBattalion("blue", "blue_player", "1-й ШБ", "", bnLat, bnLng, bde.id, true);

      const rBde = c().createUnit({ faction: "red", ownerId: "red_bot_1", type: "hq_bde", name: "КСП(Ч)", lat: rLat, lng: rLng, hqMode: "attack" });
      const [rbnLat, rbnLng] = m().offsetLatLng(rLat, rLng, 4200, -Math.PI * 0.5);
      spawnStarterBattalion("red", "red_bot_1", "ШБ-1(Ч)", "Ч1", rbnLat, rbnLng, rBde.id, false);
    } else if (sc.format === "2v2") {
      const [bcLat, bcLng] = m().offsetLatLng(cLat, cLng, 20000, -Math.PI * 0.5);
      const [rcLat, rcLng] = m().offsetLatLng(cLat, cLng, 20000, Math.PI * 0.5);
      const bCorps = sc.sharedHq
        ? c().createUnit({ faction: "blue", ownerId: "blue_shared", type: "hq_corps", name: "КСП Корпусу (Спільний)", lat: bcLat, lng: bcLng })
        : null;
      const rCorps = sc.sharedHq
        ? c().createUnit({ faction: "red", ownerId: "red_shared", type: "hq_corps", name: "КСП Корпусу(Ч)", lat: rcLat, lng: rcLng, hqMode: "attack" })
        : null;

      const [pLat, pLng] = m().offsetLatLng(cLat, cLng, 12000, -Math.PI * 0.28);
      const [aLat, aLng] = m().offsetLatLng(cLat, cLng, 12000, -Math.PI * 0.72);
      const [r1Lat, r1Lng] = m().offsetLatLng(cLat, cLng, 12000, Math.PI * 0.28);
      const [r2Lat, r2Lng] = m().offsetLatLng(cLat, cLng, 12000, Math.PI * 0.72);

      state.commanders = [
        { id: "blue_player", name: "1-й ШБ (Ви)",   hqName: "1-й ШБ (Ви)",   shortTag: "",   faction: "blue", isPlayer: true,  doctrine: "balanced",       ou: startOu, aiTimer: 4, laneLat: pLat,  allyOrder: null },
        { id: "blue_ally_1", name: "2-й ШБ [Союз]", hqName: "2-й ШБ [Союз]", shortTag: "С1", faction: "blue", isPlayer: false, doctrine: sc.allyDoctrine,  ou: startOu, aiTimer: 2, laneLat: aLat,  allyOrder: null },
        { id: "red_bot_1",   name: "ШБ-Північ(Ч)",  hqName: "ШБ-Північ(Ч)",  shortTag: "Ч1", faction: "red",  isPlayer: false, doctrine: sc.enemyDoctrine, ou: startOu, aiTimer: 3, laneLat: r1Lat, allyOrder: null },
        { id: "red_bot_2",   name: "ШБ-Південь(Ч)", hqName: "ШБ-Південь(Ч)", shortTag: "Ч2", faction: "red",  isPlayer: false, doctrine: sc.enemyDoctrine, ou: startOu, aiTimer: 4, laneLat: r2Lat, allyOrder: null }
      ];

      selectUnit = spawnStarterBattalion("blue", "blue_player", "1-й ШБ (Ви)", "", pLat, pLng, bCorps ? bCorps.id : null, true);
      spawnStarterBattalion("blue", "blue_ally_1", "2-й ШБ [Союз]", "С1", aLat, aLng, bCorps ? bCorps.id : null, false);
      spawnStarterBattalion("red",  "red_bot_1",   "ШБ-Північ(Ч)",  "Ч1", r1Lat, r1Lng, rCorps ? rCorps.id : null, false);
      spawnStarterBattalion("red",  "red_bot_2",   "ШБ-Південь(Ч)", "Ч2", r2Lat, r2Lng, rCorps ? rCorps.id : null, false);
    } else {
      const isBotVsBot = sc.format === "bot_vs_bot";
      const [bcLat, bcLng] = m().offsetLatLng(cLat, cLng, 26000, -Math.PI * 0.5);
      const [rcLat, rcLng] = m().offsetLatLng(cLat, cLng, 26000, Math.PI * 0.5);
      const bCorps = sc.sharedHq
        ? c().createUnit({ faction: "blue", ownerId: "blue_shared", type: "hq_corps", name: "КСП Корпусу (Спільний)", lat: bcLat, lng: bcLng })
        : null;
      const rCorps = sc.sharedHq
        ? c().createUnit({ faction: "red", ownerId: "red_shared", type: "hq_corps", name: "КСП Корпусу(Ч)", lat: rcLat, lng: rcLng, hqMode: "attack" })
        : null;

      const lanes = [0.11, 0, -0.11];
      const bLngBase = cLng - 0.16;
      const rLngBase = cLng + 0.16;

      state.commanders = [
        { id: "blue_ally_1", name: "2-й ШБ [Союз]", hqName: "2-й ШБ [Союз]", shortTag: "С1", faction: "blue", isPlayer: false,       doctrine: sc.allyDoctrine,  ou: startOu, aiTimer: 2, laneLat: cLat + lanes[0], allyOrder: null },
        { id: "blue_player", name: isBotVsBot ? "1-й ШБ [Бот]" : "1-й ШБ (Ви)", hqName: isBotVsBot ? "1-й ШБ [Бот]" : "1-й ШБ (Ви)", shortTag: isBotVsBot ? "С0" : "", faction: "blue", isPlayer: !isBotVsBot, doctrine: sc.allyDoctrine, ou: startOu, aiTimer: 3, laneLat: cLat + lanes[1], allyOrder: null },
        { id: "blue_ally_2", name: "3-й ШБ [Союз]", hqName: "3-й ШБ [Союз]", shortTag: "С2", faction: "blue", isPlayer: false,       doctrine: sc.allyDoctrine,  ou: startOu, aiTimer: 4, laneLat: cLat + lanes[2], allyOrder: null },
        { id: "red_bot_1",   name: "ШБ-Північ(Ч)",  hqName: "ШБ-Північ(Ч)",  shortTag: "Ч1", faction: "red",  isPlayer: false,       doctrine: sc.enemyDoctrine, ou: startOu, aiTimer: 2, laneLat: cLat + lanes[0], allyOrder: null },
        { id: "red_bot_2",   name: "ШБ-Центр(Ч)",   hqName: "ШБ-Центр(Ч)",   shortTag: "Ч2", faction: "red",  isPlayer: false,       doctrine: sc.enemyDoctrine, ou: startOu, aiTimer: 3, laneLat: cLat + lanes[1], allyOrder: null },
        { id: "red_bot_3",   name: "ШБ-Південь(Ч)", hqName: "ШБ-Південь(Ч)", shortTag: "Ч3", faction: "red",  isPlayer: false,       doctrine: sc.enemyDoctrine, ou: startOu, aiTimer: 4, laneLat: cLat + lanes[2], allyOrder: null }
      ];

      spawnStarterBattalion("blue", "blue_ally_1", "2-й ШБ [Союз]", "С1", cLat + lanes[0], bLngBase, bCorps ? bCorps.id : null, false);
      selectUnit = spawnStarterBattalion("blue", "blue_player", isBotVsBot ? "1-й ШБ [Бот]" : "1-й ШБ (Ви)", isBotVsBot ? "С0" : "", cLat + lanes[1], bLngBase, bCorps ? bCorps.id : null, !isBotVsBot);
      spawnStarterBattalion("blue", "blue_ally_2", "3-й ШБ [Союз]", "С2", cLat + lanes[2], bLngBase, bCorps ? bCorps.id : null, false);

      spawnStarterBattalion("red", "red_bot_1", "ШБ-Північ(Ч)",  "Ч1", cLat + lanes[0], rLngBase, rCorps ? rCorps.id : null, false);
      spawnStarterBattalion("red", "red_bot_2", "ШБ-Центр(Ч)",   "Ч2", cLat + lanes[1], rLngBase, rCorps ? rCorps.id : null, false);
      spawnStarterBattalion("red", "red_bot_3", "ШБ-Південь(Ч)", "Ч3", cLat + lanes[2], rLngBase, rCorps ? rCorps.id : null, false);
    }

    if (selectUnit) {
      state.selectedId = selectUnit.id;
      state.selectedIds = [selectUnit.id];
    }
    applyConfigToState();
    c().recalcExpectedIncome();
    ui().updateTopHud();
    ui().refreshCoalitionBar();
    ui().refreshRosterList();
    ui().refreshBottomPanels();
    ui().toast("⚡ Авто-розстановка завершена! Редагуйте або тисніть ▶ Грати бій");
  }

  function openConstructor(autoDeploy) {
    if (window.Taktik.cqbEngine) window.Taktik.cqbEngine.exitCqbMode();
    c().clearBattlefield();
    const sc = state.sandboxConfig;
    sc.editing = true;
    sc.placeObject = null;
    state.isCustomBattle = true;
    state.mode = "sandbox";
    state.speed = 0;
    state.planningPhase = false;
    state.commanders = [];
    applyConfigToState();

    const startOu = sc.unlimitedOu ? 99999 : sc.startOu;
    state.ou = { blue: startOu, red: startOu };

    const view = m().getViewInfo();
    if (t()) t().loadTerrainForFreeOp(view.center.lat, view.center.lng);
    buildCustomNodes(view.center.lat, view.center.lng, sc.format);

    if (autoDeploy) {
      autoDeployAtCenter();
    }

    ui().syncSandboxUi();
    ui().syncSpeedButtons();
    ui().rebuildDeployStrip();
    ui().refreshCoalitionBar();
    ui().updateTopHud();
    ui().closeMainMenu();
    if (!autoDeploy) {
      ui().toast("🛠️ Конструктор: розставте війська або тисніть ⚡ Авто");
    }
  }

  function syncCommandersFromUnits() {
    const sc = state.sandboxConfig;
    if (sc.format === "free_sandbox") {
      state.commanders = [];
      return;
    }
    const existing = {};
    state.commanders.forEach((cmd) => { existing[cmd.id] = cmd; });

    const owners = new Set();
    state.units.forEach((u) => {
      if (u.ownerId && u.ownerId !== "blue_shared" && u.ownerId !== "red_shared") {
        owners.add(u.ownerId);
      }
    });
    if (owners.size === 0) {
      owners.add("blue_player");
      owners.add("red_bot_1");
    }

    const startOu = sc.unlimitedOu ? 99999 : sc.startOu;
    const list = [];
    owners.forEach((ownerId) => {
      if (existing[ownerId]) {
        existing[ownerId].ou = startOu;
        list.push(existing[ownerId]);
        return;
      }
      const isRed = ownerId.startsWith("red");
      const isPlayer = ownerId === "blue_player" && sc.format !== "bot_vs_bot";
      const hq = state.units.find((u) => u.ownerId === ownerId && cfg.UNIT_DEFS[u.type].isHq);
      list.push({
        id: ownerId,
        name: hq ? hq.name : ownerId,
        hqName: hq ? hq.name : ownerId,
        shortTag: isRed ? ownerId.slice(-2).toUpperCase() : "С",
        faction: isRed ? "red" : "blue",
        isPlayer,
        doctrine: isRed ? sc.enemyDoctrine : sc.allyDoctrine,
        ou: startOu,
        aiTimer: 2,
        laneLat: hq ? hq.lat : m().getViewInfo().center.lat,
        allyOrder: null
      });
    });
    state.commanders = list;
  }

  function togglePlayEditor() {
    const sc = state.sandboxConfig;
    ui().clearPendingActions(true);

    if (sc.editing) {
      sc.editing = false;
      sc.placeObject = null;
      applyConfigToState();
      state.mode = sc.format === "free_sandbox" ? "sandbox" : "operation";
      state.aiStarted = sc.format !== "free_sandbox";
      const startOu = state.unlimitedOu ? 99999 : sc.startOu;
      state.ou = { blue: startOu, red: startOu };
      syncCommandersFromUnits();
      state.speed = 1;
      ui().toast("▶ Кастомну операцію запущено!");
      ui().addLog("Кастомну операцію запущено з Конструктора", "air");
    } else {
      sc.editing = true;
      state.mode = "sandbox";
      state.speed = 0;
      ui().toast("🛠️ Повернення в Редактор (Пауза)");
    }

    ui().syncSandboxUi();
    ui().syncSpeedButtons();
    ui().rebuildDeployStrip();
    ui().refreshCoalitionBar();
    ui().updateTopHud();
    ui().refreshBottomPanels();
  }

  function handleEditorObjectTap(lat, lng) {
    const obj = state.sandboxConfig.placeObject;
    if (!obj) return;

    if (obj === "node") {
      const idx = state.activeNodes.length + 1;
      state.activeNodes.push({
        id: `custom_n_${Date.now()}_${idx}`,
        name: `Вузол-${idx} +18 ОУ`,
        lat,
        lng,
        owner: null
      });
      ui().toast(`★ Додано стратегічний вузол (${idx})`);
    } else if (obj === "bridge") {
      let bLat = lat, bLng = lng;
      if (t()) {
        const snap = t().findNearestRiverPoint(lat, lng, 1500);
        if (snap) { bLat = snap.lat; bLng = snap.lng; }
      }
      state.terrain.bridges.push({
        id: `custom_br_${Date.now()}`,
        name: `Міст-${state.terrain.bridges.length + 1}`,
        lat: bLat,
        lng: bLng,
        radiusM: 420,
        hp: 200,
        maxHp: 200,
        destroyed: false
      });
      ui().toast("🌉 Встановлено міст / переправу");
    } else if (obj === "mine") {
      const fac = state.sandboxConfig.brushOwner.startsWith("red") ? "red" : "blue";
      state.minefields.push({
        faction: fac,
        lat,
        lng,
        radius: cfg.ENGINEER_CONFIG.mineRadiusM,
        charges: cfg.ENGINEER_CONFIG.mineCharges
      });
      ui().toast("💥 Встановлено мінне поле");
    }
  }

  window.Taktik.sandbox = {
    searchLocation,
    applyConfigToState,
    autoDeployAtCenter,
    openConstructor,
    togglePlayEditor,
    handleEditorObjectTap
  };
})();
