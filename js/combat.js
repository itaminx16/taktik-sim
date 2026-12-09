(function () {
  "use strict";

  window.Taktik = window.Taktik || {};

  const cfg = window.Taktik.config;
  const state = window.Taktik.state;

  function m() { return window.Taktik.map; }
  function ui() { return window.Taktik.ui; }
  function t() { return window.Taktik.terrain; }
  function ai() { return window.Taktik.ai; }
  function sfx() { return window.Taktik.audio; }

  const opStats = {
    battleSec: 0,
    blueLost: 0,
    redLost: 0,
    redEverPresent: false,
    blueEverPresent: false,
    unitKills: {},
    lastLaunch: { kind: "scen", arg: "kharkiv" }
  };

  function getSelectedPlayerUnits() {
    let rawIds = (state.selectedIds && state.selectedIds.length > 0)
      ? state.selectedIds
      : (state.selectedId ? [state.selectedId] : []);
    if (state.selectedId && !rawIds.includes(state.selectedId)) {
      rawIds = [state.selectedId];
    }
    return rawIds
      .map((id) => state.units.find((u) => u.id === id))
      .filter((u) => u && isPlayerControllable(u));
  }

  function setSelection(ids) {
    const uniq = [];
    const seen = new Set();
    (ids || []).forEach((id) => {
      if (!seen.has(id) && state.units.some((u) => u.id === id)) {
        seen.add(id);
        uniq.push(id);
      }
    });
    state.selectedIds = uniq;
    state.selectedId = uniq[0] || null;
    ui().refreshBottomPanels();
  }

  function isPlayerControllable(u) {
    if (!u) return false;
    if (state.mode === "sandbox") return true;
    return u.faction === "blue" && (!u.ownerId || u.ownerId === "blue_player" || u.ownerId === "blue_shared");
  }

  function isInSmoke(lat, lng) {
    return state.smokeClouds.some((s) => m().distMeters(lat, lng, s.lat, s.lng) <= s.radius);
  }

  function isJammedByEw(u) {
    return state.units.some((ew) => ew.type === "ew" && ew.faction !== u.faction && m().distMeters(u.lat, u.lng, ew.lat, ew.lng) <= cfg.EW_CONFIG.jamRadius);
  }

  function getVisibilityForBlue(enemy) {
    if (!state.fogOfWar || enemy.counterBatteryTimer > 0) return "identified";
    if (state.satScans.some((s) => m().distMeters(enemy.lat, enemy.lng, s.lat, s.lng) <= s.radius)) return "identified";

    const inSmoke = isInSmoke(enemy.lat, enemy.lng);
    const enemyTerrain = t() ? t().getTerrainAt(enemy.lat, enemy.lng) : null;
    const terrainStealth = enemyTerrain
      ? (t().isInfantryClass(enemy.type) ? enemyTerrain.def.stealthInf : enemyTerrain.def.stealthVeh)
      : 1.0;

    let best = "hidden";
    for (const ally of state.units) {
      if (ally.faction !== "blue") continue;
      let vis = cfg.UNIT_DEFS[ally.type].vision * terrainStealth;
      if (ally.type === "rec" && isJammedByEw(ally)) vis *= cfg.EW_CONFIG.droneVisionMult;
      if (inSmoke) vis *= 0.25;
      const d = m().distMeters(ally.lat, ally.lng, enemy.lat, enemy.lng);
      if (d <= vis * 0.72) return "identified";
      if (d <= vis) best = "unknown";
    }
    for (const op of state.obsPosts) {
      if (op.faction !== "blue") continue;
      const vis = (inSmoke ? 1200 : 4500) * terrainStealth;
      const d = m().distMeters(op.lat, op.lng, enemy.lat, enemy.lng);
      if (d <= vis * 0.72) return "identified";
      if (d <= vis) best = "unknown";
    }
    return best;
  }

  function canFactionSpotTarget(faction, target) {
    if (!state.fogOfWar || target.counterBatteryTimer > 0) return true;
    if (faction === "blue" && state.satScans.some((s) => m().distMeters(target.lat, target.lng, s.lat, s.lng) <= s.radius)) return true;

    const inSmoke = isInSmoke(target.lat, target.lng);
    const tgtTerrain = t() ? t().getTerrainAt(target.lat, target.lng) : null;
    const terrainStealth = tgtTerrain
      ? (t().isInfantryClass(target.type) ? tgtTerrain.def.stealthInf : tgtTerrain.def.stealthVeh)
      : 1.0;

    for (const ally of state.units) {
      if (ally.faction !== faction) continue;
      let vis = cfg.UNIT_DEFS[ally.type].vision * terrainStealth;
      if (ally.type === "rec" && isJammedByEw(ally)) vis *= cfg.EW_CONFIG.droneVisionMult;
      if (inSmoke) vis *= 0.25;
      if (m().distMeters(ally.lat, ally.lng, target.lat, target.lng) <= vis) return true;
    }
    for (const op of state.obsPosts) {
      if (op.faction === faction && m().distMeters(op.lat, op.lng, target.lat, target.lng) <= (inSmoke ? 1200 : 4500) * terrainStealth) return true;
    }
    return false;
  }

  function linkHierarchy() {
    for (const u of state.units) {
      const def = cfg.UNIT_DEFS[u.type];
      const myRank = def.isHq ? cfg.HQ_RANK[u.type] : 0;
      if (myRank === 3) { u.parentHqId = null; continue; }

      let best = null, bestD = Infinity;
      for (const hq of state.units) {
        if (hq.faction !== u.faction || hq.id === u.id || !cfg.UNIT_DEFS[hq.type].isHq) continue;
        const hRank = cfg.HQ_RANK[hq.type];
        if (myRank > 0 && hRank <= myRank) continue;
        if (myRank === 0 && !def.support && hRank > 2) continue;
        if (state.battleFormat !== "1v1" && u.ownerId && hq.ownerId && u.ownerId !== hq.ownerId && hRank < 3) continue;

        const d = m().distMeters(u.lat, u.lng, hq.lat, hq.lng);
        const cmdRad = cfg.UNIT_DEFS[hq.type].cmdRadius * (hq.hqDeployed ? 1.25 : 0.7);
        const weight = (myRank === 0 && !def.support && hRank === 1) ? 0.5 : 1.0;
        if (d <= cmdRad && d * weight < bestD) {
          bestD = d * weight;
          best = hq.id;
        }
      }
      u.parentHqId = best;
    }
  }

  function createUnit(opts) {
    const def = cfg.UNIT_DEFS[opts.type];
    const ech = opts.echelon || def.echelon;
    const maxHp = Math.round(def.hp * (def.isHq ? 1 : (cfg.ECHELON_SCALE[ech] || 1)));
    const id = state.nextId++;

    const unit = {
      id,
      faction: opts.faction || "blue",
      ownerId: opts.ownerId || ((opts.faction || "blue") === "blue" ? "blue_player" : "red_bot_1"),
      type: opts.type,
      echelon: ech,
      name: opts.name || `${def.short}-${id}`,
      lat: opts.lat,
      lng: opts.lng,
      patrolCenterLat: opts.lat,
      patrolCenterLng: opts.lng,
      hp: opts.hp !== undefined ? opts.hp : maxHp,
      maxHp,
      supply: opts.supply !== undefined ? opts.supply : 100,
      suppression: 0,
      morale: 100,
      vet: opts.vet || 0,
      stance: def.support ? "defend" : (opts.stance || "defend"),
      manualOverride: opts.manualOverride !== undefined ? Boolean(opts.manualOverride) : Boolean(def.support),
      roe: "free",
      adRadarActive: true,
      hqMode: opts.hqMode || "defend",
      hqDeployed: true,
      hqDeployTimer: 0,
      autoRotate: true,
      hqVector: null,
      parentHqId: opts.parentHqId || null,
      targetLat: null,
      targetLng: null,
      targetUnitId: null,
      fireAreaPos: null,
      aimTimer: 0,
      reloadTimer: 0,
      reloadMax: def.reloadMax,
      burstLeft: 0,
      burstTarget: null,
      shotsFromSpot: 0,
      lastShotLat: opts.lat,
      lastShotLng: opts.lng,
      counterBatteryTimer: 0,
      digInTimer: opts.fortified ? 15 : 0,
      fortified: Boolean(opts.fortified),
      supplyCut: false,
      waypoints: [],
      rotatingToRear: false,
      replenishState: "none",
      orbitAngle: Math.random() * Math.PI * 2,
      activeRadarBeam: null,
      terrainType: t() ? t().getTerrainAt(opts.lat, opts.lng).type : "field",
      riverWarnTimer: 0,
      pontoonBuild: null,
      visualSig: "",
      marker: null
    };

    const sig = m().computeVisualSignature(unit);
    unit.visualSig = sig;
    unit.marker = m().createUnitMarker(unit, sig, onUnitTap);

    state.units.push(unit);
    if (unit.faction === "red") opStats.redEverPresent = true;
    else opStats.blueEverPresent = true;
    linkHierarchy();
    ui().refreshRosterList();
    ui().refreshBottomPanels();
    return unit;
  }

  function removeUnit(u) {
    m().removeUnitMarker(u);
    state.units = state.units.filter((x) => x.id !== u.id);
    if (state.selectedIds && state.selectedIds.length > 0) {
      state.selectedIds = state.selectedIds.filter((id) => id !== u.id);
    }
    if (state.controlGroups) {
      Object.keys(state.controlGroups).forEach((k) => {
        state.controlGroups[k] = (state.controlGroups[k] || []).filter((id) => id !== u.id);
      });
    }
    if (state.selectedId === u.id) {
      state.selectedId = (state.selectedIds && state.selectedIds[0]) || null;
    }
    linkHierarchy();
    ui().refreshRosterList();
    ui().refreshBottomPanels();
  }

  function rotateUnitsToRear(units) {
    const list = (units || []).filter((u) => u && isPlayerControllable(u) && !cfg.UNIT_DEFS[u.type].isHq);
    if (list.length === 0) return false;
    const hqs = state.units.filter((x) => x.faction === "blue" && cfg.UNIT_DEFS[x.type].isHq);
    if (hqs.length === 0) {
      ui().toast("Немає тилового КСП для ротації");
      return false;
    }
    let count = 0;
    list.forEach((u, idx) => {
      let hq = u.parentHqId ? hqs.find((x) => x.id === u.parentHqId) : null;
      if (!hq) {
        hq = [...hqs].sort((a, b) => m().distMeters(u.lat, u.lng, a.lat, a.lng) - m().distMeters(u.lat, u.lng, b.lat, b.lng))[0];
      }
      if (!hq) return;
      let awayAng = -Math.PI * 0.5;
      const foes = state.units.filter((e) => e.faction !== u.faction);
      if (foes.length > 0) {
        foes.sort((a, b) => m().distMeters(hq.lat, hq.lng, a.lat, a.lng) - m().distMeters(hq.lat, hq.lng, b.lat, b.lng));
        const cosLat = Math.cos((hq.lat * Math.PI) / 180) || 1;
        awayAng = Math.atan2((hq.lng - foes[0].lng) * 111320 * cosLat, (hq.lat - foes[0].lat) * 111320);
      }
      const [rLat, rLng] = m().offsetLatLng(hq.lat, hq.lng, 850 + (idx % 3) * 300, awayAng + ((idx % 3) - 1) * 0.35);
      u.manualOverride = true;
      u.stance = "march";
      u.targetUnitId = null;
      u.fireAreaPos = null;
      u.waypoints = [];
      u.rotatingToRear = true;
      u.fortified = false;
      u.digInTimer = 0;
      u.targetLat = rLat;
      u.targetLng = rLng;
      count++;
    });
    if (count > 0) {
      if (sfx()) sfx().playRadioOrder();
      ui().toast(`🔄 Відведення в тил до КСП (${count} підр.)`);
      ui().refreshBottomPanels();
    }
    return count > 0;
  }

  function fireCounterBatteryAt(enemyUnit) {
    if (!enemyUnit) return false;
    const isInArtyRange = (u) => {
      const dDef = cfg.UNIT_DEFS[u.type];
      const d = m().distMeters(u.lat, u.lng, enemyUnit.lat, enemyUnit.lng);
      return d >= dDef.minRange && d <= dDef.range;
    };
    const selArty = getSelectedPlayerUnits().filter((u) => (u.type === "art" || u.type === "mlrs") && isInArtyRange(u));
    const pool = selArty.length > 0
      ? selArty
      : state.units.filter((u) => isPlayerControllable(u) && (u.type === "art" || u.type === "mlrs") && isInArtyRange(u));
    if (pool.length === 0) {
      m().panTo(enemyUnit.lat, enemyUnit.lng);
      ui().toast(`Немає вашої САУ/РСЗВ у радіусі до ${enemyUnit.name} (12.4–17 км)`);
      return false;
    }
    pool.sort((a, b) => a.reloadTimer - b.reloadTimer);
    const shooter = pool[0];
    shooter.manualOverride = true;
    shooter.roe = "free";
    shooter.fireAreaPos = { lat: enemyUnit.lat, lng: enemyUnit.lng };
    state.floatingTexts.push({ lat: enemyUnit.lat, lng: enemyUnit.lng, text: "🎯 КОНТРБАТАРЕЙКА", alpha: 1.8, color: "#fbbf24" });
    if (sfx()) sfx().playRadioOrder();
    ui().toast(`🎯 ${shooter.name}: контрбатарейний удар по ${enemyUnit.name}!`);
    ui().addLog(`Контрбатарейний вогонь: ${shooter.name} ➔ ${enemyUnit.name}`, "air");
    ui().refreshBottomPanels();
    return true;
  }

  function onUnitTap(unit, opts) {
    const shiftKey = Boolean(opts && opts.shiftKey);
    if (state.pendingAllyOrder) {
      if (ai()) ai().issueAllyPing(state.pendingAllyOrder, unit.lat, unit.lng);
      state.pendingAllyOrder = null;
      ui().updateCancelButton();
      ui().refreshBottomPanels();
      return;
    }

    if (state.pendingStrike) {
      executePendingStrike(unit.lat, unit.lng);
      return;
    }

    const selGroup = getSelectedPlayerUnits();
    const selArtyOrEmpty = selGroup.length === 0 || selGroup.every((u) => u.type === "art" || u.type === "mlrs" || cfg.UNIT_DEFS[u.type].isHq);
    if (unit.faction !== "blue" && unit.counterBatteryTimer > 0 && selArtyOrEmpty) {
      fireCounterBatteryAt(unit);
      return;
    }

    if (shiftKey && isPlayerControllable(unit) && !cfg.UNIT_DEFS[unit.type].isHq) {
      const cur = (state.selectedIds || []).filter((id) => {
        const x = state.units.find((u) => u.id === id);
        return x && isPlayerControllable(x) && !cfg.UNIT_DEFS[x.type].isHq;
      });
      const idx = cur.indexOf(unit.id);
      if (idx >= 0) cur.splice(idx, 1);
      else cur.push(unit.id);
      setSelection(cur.length > 0 ? cur : [unit.id]);
      return;
    }

    const combatSel = selGroup.filter((u) => !cfg.UNIT_DEFS[u.type].isHq && u.type !== "ew" && u.type !== "rec");
    if (unit.faction !== "blue" && combatSel.length > 0) {
      combatSel.forEach((s) => {
        s.manualOverride = true;
        s.stance = "assault";
        s.roe = "free";
        s.targetUnitId = unit.id;
        s.targetLat = unit.lat;
        s.targetLng = unit.lng;
        s.waypoints = [];
        s.rotatingToRear = false;
        s.fireAreaPos = null;
      });
      const optKm = ((cfg.UNIT_DEFS[combatSel[0].type].range * 0.85) / 1000).toFixed(1);
      if (sfx()) sfx().playRadioOrder();
      ui().toast(combatSel.length > 1
        ? `🕹️ Група (${combatSel.length}): вогонь по ${unit.name}`
        : `🕹️ ${combatSel[0].name}: вихід на рубіж вогню (${optKm} км)`);
      ui().refreshBottomPanels();
      return;
    }

    ui().clearPendingActions(true);
    state.hqTab = "actions";
    setSelection([unit.id]);
  }

  function handleMapEmptyClick(lat, lng, opts) {
    const shiftKey = Boolean(opts && opts.shiftKey);
    if (state.pendingFreeOpPick) {
      state.pendingFreeOpPick = false;
      ui().updateCancelButton();
      startFreeOperationAt(lat, lng);
      return;
    }

    if ((state.mode === "sandbox" || state.sandboxConfig.editing) && state.brushActive) {
      const ownerId = state.sandboxConfig.brushOwner || "blue_player";
      const faction = ownerId.startsWith("red") ? "red" : "blue";
      state.paintSeeds.push({ faction, lat, lng, radius: 3400 });
      return;
    }

    if (state.sandboxConfig.editing && state.sandboxConfig.placeObject && window.Taktik.sandbox) {
      window.Taktik.sandbox.handleEditorObjectTap(lat, lng);
      return;
    }

    if (state.pendingRelocateHqId) {
      const hq = state.units.find((x) => x.id === state.pendingRelocateHqId);
      if (hq) relocateHq(hq, lat, lng);
      state.pendingRelocateHqId = null;
      ui().updateCancelButton();
      ui().refreshBottomPanels();
      return;
    }

    if (state.pendingVectorHqId) {
      const hq = state.units.find((x) => x.id === state.pendingVectorHqId);
      if (hq) {
        hq.hqVector = { lat, lng };
        hq.hqMode = "attack";
        launchHqAttack(hq);
        ui().toast(`${hq.name}: вектор удару задано`);
      }
      state.pendingVectorHqId = null;
      ui().updateCancelButton();
      ui().refreshBottomPanels();
      return;
    }

    if (state.pendingAllyOrder) {
      if (ai()) ai().issueAllyPing(state.pendingAllyOrder, lat, lng);
      state.pendingAllyOrder = null;
      ui().updateCancelButton();
      ui().refreshBottomPanels();
      return;
    }

    if (state.pendingStrike) {
      executePendingStrike(lat, lng);
      return;
    }

    if (state.activeTool) {
      m().handleArmyToolTap(lat, lng);
      return;
    }

    if (state.deployType) {
      handleDeployTap(lat, lng);
      return;
    }

    const group = getSelectedPlayerUnits().filter((u) => !cfg.UNIT_DEFS[u.type].isHq);
    if (group.length === 0) return;

    const addWaypoint = shiftKey || state.pendingWaypointMode;
    let perpAngle = Math.PI * 0.5;
    if (group.length > 1) {
      const avgLat = group.reduce((s, u) => s + u.lat, 0) / group.length;
      const avgLng = group.reduce((s, u) => s + u.lng, 0) / group.length;
      const cosLat = Math.cos((avgLat * Math.PI) / 180) || 1;
      const moveAng = Math.atan2((lng - avgLng) * 111320 * cosLat, (lat - avgLat) * 111320);
      perpAngle = moveAng + Math.PI * 0.5;
    }

    const getOffsetTarget = (idx) => {
      if (group.length <= 1) return [lat, lng];
      const offsetDist = (idx - (group.length - 1) * 0.5) * 550;
      return m().offsetLatLng(lat, lng, offsetDist, perpAngle);
    };

    if (state.planningPhase && state.speed === 0 && !addWaypoint) {
      let minEnemyDist = Infinity;
      for (const e of state.units) {
        if (e.faction !== group[0].faction) {
          const d = m().distMeters(lat, lng, e.lat, e.lng);
          if (d < minEnemyDist) minEnemyDist = d;
        }
      }
      if (minEnemyDist >= 4000) {
        group.forEach((u, idx) => {
          const [tLat, tLng] = getOffsetTarget(idx);
          u.lat = tLat;
          u.lng = tLng;
          u.targetUnitId = null;
          u.fireAreaPos = null;
          u.targetLat = null;
          u.targetLng = null;
          u.waypoints = [];
          u.rotatingToRear = false;
          if (u.type === "rec") {
            u.patrolCenterLat = tLat;
            u.patrolCenterLng = tLng;
          }
          if (u.marker) u.marker.setLatLng([tLat, tLng]);
          m().syncUnitVisualState(u);
        });
        linkHierarchy();
        if (sfx()) sfx().playRadioOrder();
        ui().toast(group.length > 1
          ? `📍 Переставлено на стартову позицію (${group.length} підр.)`
          : `📍 ${group[0].name}: переставлено на стартову позицію`);
        ui().refreshBottomPanels();
        return;
      }
    }

    if (addWaypoint) {
      group.forEach((u, idx) => {
        const def = cfg.UNIT_DEFS[u.type];
        const [tLat, tLng] = getOffsetTarget(idx);
        u.manualOverride = true;
        if (u.stance === "defend" && !def.support) u.stance = "march";
        u.rotatingToRear = false;
        u.targetUnitId = null;
        u.fireAreaPos = null;
        if (!u.waypoints) u.waypoints = [];
        if (u.targetLat !== null && u.targetLng !== null) {
          if (u.waypoints.length < 8) u.waypoints.push({ lat: tLat, lng: tLng });
        } else {
          u.targetLat = tLat;
          u.targetLng = tLng;
        }
      });
      if (sfx()) sfx().playRadioOrder();
      ui().toast(`📍 Додано точку маршруту (${group.length > 1 ? `${group.length} підр.` : group[0].name})`);
      ui().refreshBottomPanels();
      return;
    }

    group.forEach((u, idx) => {
      const def = cfg.UNIT_DEFS[u.type];
      const [tLat, tLng] = getOffsetTarget(idx);
      u.manualOverride = true;
      if (u.stance === "defend" && !def.support) u.stance = "march";
      u.targetUnitId = null;
      u.fireAreaPos = null;
      u.waypoints = [];
      u.rotatingToRear = false;
      u.targetLat = tLat;
      u.targetLng = tLng;
      if (u.type === "rec") {
        u.patrolCenterLat = tLat;
        u.patrolCenterLng = tLng;
      }
      u.fortified = false;
      u.digInTimer = 0;
    });
    if (sfx()) sfx().playRadioOrder();
    ui().toast(state.planningPhase && state.speed === 0
      ? `🗺️ Заплановано маршрут на старт бою (${group.length})`
      : group.length > 1
        ? `🕹️ Група (${group.length} підр.): рух у точку`
        : `🕹️ ${group[0].name}: рух у задану точку`);
    ui().refreshBottomPanels();
  }

  function relocateHq(hq, lat, lng) {
    if (hq.type === "hq_corps") {
      ui().toast("КСП Корпусу є стратегічним стаціонарним центром");
      return;
    }
    if (state.planningPhase && state.speed === 0) {
      const tooClose = state.units.some((e) => e.faction !== hq.faction && m().distMeters(lat, lng, e.lat, e.lng) < 4500);
      if (tooClose) {
        ui().toast("Занадто близько до противника для стартової позиції КСП");
        return;
      }
      hq.lat = lat;
      hq.lng = lng;
      hq.targetLat = null;
      hq.targetLng = null;
      hq.hqDeployed = true;
      hq.hqDeployTimer = 0;
      if (hq.marker) hq.marker.setLatLng([lat, lng]);
      linkHierarchy();
      m().syncUnitVisualState(hq);
      ui().toast(`📍 ${hq.name}: стартову позицію змінено`);
      return;
    }
    hq.targetLat = lat;
    hq.targetLng = lng;
    hq.hqDeployed = false;
    hq.hqDeployTimer = cfg.HQ_CONFIG.deployTimeSec;
    ui().toast(`${hq.name}: 🚛 вихід на марш у нову точку`);
    ui().addLog(`${hq.name} передислоковується (На марші)`, "warn");
  }

  function executePendingStrike(lat, lng) {
    const kind = state.pendingStrike;
    const sel = state.units.find((x) => x.id === state.selectedId);
    const costs = cfg.SUPPORT_COSTS;

    if (kind === "fire_area" && sel && (sel.type === "art" || sel.type === "mlrs")) {
      const def = cfg.UNIT_DEFS[sel.type];
      const d = m().distMeters(sel.lat, sel.lng, lat, lng);
      if (d > def.range || d < def.minRange) {
        ui().toast(`Ціль поза радіусом (${(def.minRange / 1000).toFixed(1)}–${(def.range / 1000).toFixed(1)} км)`);
        return;
      }
      sel.manualOverride = true;
      sel.fireAreaPos = { lat, lng };
      sel.roe = "free";
      ui().toast(`${sel.name}: наведення залпу по площі`);
    } else if (kind === "corps_salvo" && sel) {
      if (state.mode === "operation" && !state.unlimitedOu && state.ou.blue < costs.corpsSalvo) { ui().toast(`Потрібно ${costs.corpsSalvo} ОУ`); return; }
      if (state.mode === "operation" && !state.unlimitedOu) state.ou.blue -= costs.corpsSalvo;
      const salvo = cfg.ARTY_CONFIG.corpsSalvo;
      for (let i = 0; i < salvo.rockets; i++) {
        const [sLat, sLng] = m().offsetLatLng(lat, lng, Math.random() * salvo.spreadMeters, Math.random() * Math.PI * 2);
        setTimeout(() => spawnProjectile(sel, sLat, sLng, salvo.dmg, true, "mlrs"), i * salvo.intervalMs);
      }
      ui().addLog("Корпусний залп РСЗВ по заданому квадрату", "warn");
    } else if (kind === "sat_recon") {
      if (state.mode === "operation" && !state.unlimitedOu && state.ou.blue < costs.satRecon) { ui().toast(`Потрібно ${costs.satRecon} ОУ`); return; }
      if (state.mode === "operation" && !state.unlimitedOu) state.ou.blue -= costs.satRecon;
      state.satScans.push({ lat, lng, radius: 25000, timer: 25 });
      ui().addLog("Висотна розвідка відкрила сектор 25 км на 25 секунд", "air");
    } else if (kind === "fpv" && sel) {
      if (state.mode === "operation" && !state.unlimitedOu && state.ou.blue < costs.fpv) { ui().toast(`Потрібно ${costs.fpv} ОУ`); return; }
      if (state.mode === "operation" && !state.unlimitedOu) state.ou.blue -= costs.fpv;
      spawnProjectile(sel, lat, lng, cfg.ARTY_CONFIG.fpv.dmg, false, "fpv");
      ui().addLog("Запущено рій FPV-дронів по техніці", "air");
    } else if (kind === "kab" && sel) {
      if (state.mode === "operation" && !state.unlimitedOu && state.ou.blue < costs.kab) { ui().toast(`Потрібно ${costs.kab} ОУ`); return; }
      if (state.mode === "operation" && !state.unlimitedOu) state.ou.blue -= costs.kab;
      spawnProjectile(sel, lat, lng, cfg.ARTY_CONFIG.kab.dmg, true, "kab");
      ui().addLog("Авіаудар КАБ по укріпленій позиції", "air");
    } else if (kind === "smoke") {
      if (state.mode === "operation" && !state.unlimitedOu && state.ou.blue < costs.smoke) { ui().toast(`Потрібно ${costs.smoke} ОУ`); return; }
      if (state.mode === "operation" && !state.unlimitedOu) state.ou.blue -= costs.smoke;
      state.smokeClouds.push({ lat, lng, radius: 1200, timer: 20 });
      ui().addLog("Поставлено димову завісу");
    }

    state.pendingStrike = null;
    ui().updateCancelButton();
    ui().updateTopHud();
    ui().refreshBottomPanels();
  }

  function handleDeployTap(lat, lng) {
    const type = state.deployType;
    const def = cfg.UNIT_DEFS[type];

    if (state.mode === "sandbox" || state.sandboxConfig.editing) {
      const ownerId = state.sandboxConfig.brushOwner || "blue_player";
      const faction = ownerId.startsWith("red") ? "red" : "blue";
      const created = createUnit({ faction, ownerId, type, lat, lng, manualOverride: true });
      state.selectedId = created.id;
      state.selectedIds = [created.id];
      ui().clearPendingActions(true);
      ui().refreshRosterList();
      ui().refreshBottomPanels();
      ui().toast(`Розміщено: ${def.name}`);
      return;
    }

    if (!state.unlimitedOu && state.ou.blue < def.cost) {
      ui().toast(`Недостатньо ОУ (потрібно ${def.cost} ОУ)`);
      return;
    }

    const blueHqs = state.units.filter((u) => u.faction === "blue" && cfg.UNIT_DEFS[u.type].isHq);
    if (blueHqs.length > 0 && type === "hq_bn") {
      const inZone = blueHqs.some((hq) => m().distMeters(lat, lng, hq.lat, hq.lng) <= cfg.UNIT_DEFS[hq.type].cmdRadius * cfg.HQ_CONFIG.bnCmdZoneFactor);
      const nearEnemy = state.units.some((e) => e.faction !== "blue" && m().distMeters(lat, lng, e.lat, e.lng) < cfg.HQ_CONFIG.bnMinEnemyDist);
      if (!inZone) {
        ui().toast("Ставте Штаб Батальйону в межах зони управління вашого КСП");
        return;
      }
      if (nearEnemy) {
        ui().toast("Занадто близько до противника");
        return;
      }
    }

    if (!state.unlimitedOu) state.ou.blue -= def.cost;
    const created = createUnit({ faction: "blue", type, lat, lng });
    ui().addLog(`Розгорнуто: ${created.name} (-${def.cost} ОУ)`);

    if (!state.aiStarted && def.isHq) {
      state.aiStarted = true;
      state.aiTimer = 14;
      const [eLat, eLng] = m().offsetLatLng(lat, lng, 16000, Math.PI * 0.45);
      state.ou.red = Math.max(200, state.ou.red - cfg.UNIT_DEFS.hq_bde.cost);
      createUnit({ faction: "red", type: "hq_bde", name: "КСП-Бриг(Ч)", lat: eLat, lng: eLng, hqMode: "attack" });
      ui().addLog("Противник розгорнув КСП Бригади на відстані 16 км", "warn");
    }

    ui().clearPendingActions(true);
    state.selectedIds = [created.id];
    state.selectedId = created.id;
    ui().updateTopHud();
    ui().refreshBottomPanels();
  }

  function deployHqPerimeter(hq) {
    hq.hqMode = "defend";
    const subs = state.units.filter((u) =>
      u.parentHqId === hq.id && !cfg.UNIT_DEFS[u.type].isHq && !u.manualOverride &&
      (state.battleFormat === "1v1" || hq.ownerId === "blue_shared" || u.ownerId === hq.ownerId)
    );
    if (subs.length === 0) {
      ui().toast("Немає вільних авто-рот (переведіть підрозділ у Авто)");
      return;
    }

    let threatAngle = 0;
    const enemies = state.units.filter((e) => e.faction !== hq.faction);
    if (enemies.length > 0) {
      enemies.sort((a, b) => m().distMeters(hq.lat, hq.lng, a.lat, a.lng) - m().distMeters(hq.lat, hq.lng, b.lat, b.lng));
      const dLat = enemies[0].lat - hq.lat;
      const dLng = (enemies[0].lng - hq.lng) * Math.cos((hq.lat * Math.PI) / 180);
      threatAngle = Math.atan2(dLng, dLat);
    }

    const arcDist = Math.min(cfg.UNIT_DEFS[hq.type].cmdRadius * 0.72, 9500);
    subs.forEach((u, idx) => {
      const isRear = u.type === "ad" || u.type === "art" || u.type === "mlrs" || u.type === "ew";
      const spread = subs.length > 1 ? ((idx / (subs.length - 1)) - 0.5) * 1.5 : 0;
      const [tLat, tLng] = isRear
        ? m().offsetLatLng(hq.lat, hq.lng, 2200, threatAngle + Math.PI + spread * 0.6)
        : m().offsetLatLng(hq.lat, hq.lng, arcDist, threatAngle + spread);
      u.stance = "defend";
      u.targetUnitId = null;
      u.targetLat = tLat;
      u.targetLng = tLng;
      if (u.type === "rec") { u.patrolCenterLat = tLat; u.patrolCenterLng = tLng; }
    });

    ui().refreshBottomPanels();
    ui().toast(`${hq.name}: роти займають периметр оборони (${subs.length})`);
  }

  function launchHqAttack(hq) {
    hq.hqMode = "attack";
    if (hq.type === "hq_bde" || hq.type === "hq_corps") {
      state.units
        .filter((b) => b.parentHqId === hq.id && cfg.UNIT_DEFS[b.type].isHq)
        .forEach((subHq) => launchHqAttack(subHq));
    }

    const subs = state.units.filter((u) =>
      u.parentHqId === hq.id && !cfg.UNIT_DEFS[u.type].isHq && !cfg.UNIT_DEFS[u.type].support && !u.manualOverride &&
      (state.battleFormat === "1v1" || hq.ownerId === "blue_shared" || u.ownerId === hq.ownerId)
    );
    const enemies = state.units.filter((e) => e.faction !== hq.faction);

    subs.forEach((u, idx) => {
      u.stance = "assault";
      if (hq.hqVector) {
        const [tLat, tLng] = m().offsetLatLng(hq.hqVector.lat, hq.hqVector.lng, (idx - subs.length / 2) * 800, Math.PI * 0.5);
        u.targetUnitId = null;
        u.targetLat = tLat;
        u.targetLng = tLng;
      } else if (enemies.length > 0) {
        enemies.sort((a, b) => m().distMeters(u.lat, u.lng, a.lat, a.lng) - m().distMeters(u.lat, u.lng, b.lat, b.lng));
        u.targetUnitId = enemies[0].id;
        u.targetLat = enemies[0].lat;
        u.targetLng = enemies[0].lng;
      }
    });
    ui().refreshBottomPanels();
    ui().toast(`${hq.name}: авто-роти перейшли в наступ (${subs.length})`);
  }

  function deployFromHq(hq, type) {
    if (!hq.hqDeployed) {
      ui().toast(`${hq.name} зараз на марші. Зачекайте розгортання зв'язку`);
      return;
    }
    const def = cfg.UNIT_DEFS[type];
    if (state.mode === "operation" && !state.unlimitedOu && state.ou[hq.faction] < def.cost) {
      ui().toast(`Недостатньо ОУ (потрібно ${def.cost} ОУ)`);
      return;
    }
    if (state.mode === "operation" && !state.unlimitedOu) state.ou[hq.faction] -= def.cost;

    const existingCount = state.units.filter((x) => x.parentHqId === hq.id).length;
    const spawnDist = def.isHq ? Math.min(cfg.UNIT_DEFS[hq.type].cmdRadius * 0.45, 9000) : 520 + (existingCount % 3) * 140;
    const spawnAngle = existingCount * 1.15;
    const [nLat, nLng] = m().offsetLatLng(hq.lat, hq.lng, spawnDist, spawnAngle);

    const created = createUnit({
      faction: hq.faction,
      ownerId: hq.ownerId === "blue_shared" ? "blue_player" : hq.ownerId,
      type,
      lat: nLat,
      lng: nLng,
      parentHqId: hq.id,
      hqMode: hq.hqMode,
      manualOverride: Boolean(def.support)
    });

    ui().updateTopHud();
    ui().refreshRosterList();
    ui().refreshBottomPanels();
    ui().addLog(`${hq.name}: сформовано ${created.name} (-${def.cost} ОУ)`);
    ui().toast(`${hq.name}: сформовано ${created.name}`);
  }

  function splitUnit(u) {
    const idx = cfg.ECHELON_ORDER.indexOf(u.echelon);
    if (idx <= 0 || cfg.UNIT_DEFS[u.type].isHq) return;
    const lower = cfg.ECHELON_ORDER[idx - 1];
    const partHp = Math.max(20, Math.round(u.hp / 3));
    for (let i = 0; i < 3; i++) {
      const [nLat, nLng] = m().offsetLatLng(u.lat, u.lng, 550, (Math.PI * 2 * i) / 3);
      createUnit({
        faction: u.faction, type: u.type, echelon: lower, name: `${u.name}.${i + 1}`,
        lat: nLat, lng: nLng, hp: partHp, supply: u.supply, vet: u.vet, stance: u.stance, manualOverride: true, parentHqId: u.parentHqId
      });
    }
    removeUnit(u);
    ui().toast("Підрозділ розділено на 3 взводи");
  }

  function mergeUnits(u) {
    const idx = cfg.ECHELON_ORDER.indexOf(u.echelon);
    if (idx < 0 || idx >= cfg.ECHELON_ORDER.length - 1 || cfg.UNIT_DEFS[u.type].isHq) return;
    const peers = state.units.filter(
      (x) => x.id !== u.id && x.faction === u.faction && x.type === u.type && x.echelon === u.echelon && m().distMeters(u.lat, u.lng, x.lat, x.lng) < 3500
    );
    if (peers.length < 2) {
      ui().toast("Потрібно ще 2 сумісних підрозділи в радіусі 3.5 км");
      return;
    }
    const higher = cfg.ECHELON_ORDER[idx + 1];
    const merged = createUnit({
      faction: u.faction, type: u.type, echelon: higher, name: `Звед-${cfg.UNIT_DEFS[u.type].short}`,
      lat: u.lat, lng: u.lng, hp: u.hp + peers[0].hp + peers[1].hp,
      supply: Math.round((u.supply + peers[0].supply + peers[1].supply) / 3), manualOverride: true, parentHqId: u.parentHqId
    });
    removeUnit(peers[0]);
    removeUnit(peers[1]);
    removeUnit(u);
    state.selectedId = merged.id;
    state.selectedIds = [merged.id];
    ui().refreshBottomPanels();
    ui().toast("Підрозділи об'єднано");
  }

  function spawnProjectile(shooter, tLat, tLng, dmg, isRocket, kind) {
    if (!shooter || (cfg.UNIT_DEFS[shooter.type].isHq && kind !== "kab" && kind !== "fpv" && kind !== "mlrs")) return;
    if (sfx()) {
      if (kind === "mlrs" || kind === "fpv") sfx().playRocket();
      else if (kind === "art" || kind === "kab") sfx().playCannon();
    }
    state.projectiles.push({
      faction: shooter.faction,
      shooterId: shooter.id,
      shooterName: shooter.name,
      startLat: shooter.lat, startLng: shooter.lng,
      lat: shooter.lat, lng: shooter.lng,
      endLat: tLat, endLng: tLng,
      progress: 0,
      speed: kind === "fpv" ? 0.55 : isRocket ? 0.42 : 0.65,
      dmg, isRocket, kind: kind || (isRocket ? "mlrs" : "shell")
    });
  }

  function triggerAirIntercept(adUnit, tLat, tLng, text) {
    if (sfx()) sfx().playAlert("good");
    adUnit.activeRadarBeam = { lat: tLat, lng: tLng, timer: cfg.AD_CONFIG.radarBeamDuration };
    state.samMissiles.push({ startLat: adUnit.lat, startLng: adUnit.lng, endLat: tLat, endLng: tLng, progress: 0 });
    state.explosions.push({ lat: tLat, lng: tLng, r: 22, alpha: 1, color: "#60a5fa" });
    state.floatingTexts.push({ lat: tLat, lng: tLng, text: text || "ПЕРЕХОПЛЕНО", alpha: 1.5, color: "#93c5fd" });
  }

  function checkSupplyCut(u) {
    if (!u.parentHqId) return false;
    const hq = state.units.find((x) => x.id === u.parentHqId);
    if (!hq) return false;
    const lineDist = m().distMeters(hq.lat, hq.lng, u.lat, u.lng);
    if (lineDist < 1800) return false;

    const midLatRad = (((hq.lat + u.lat) * 0.5) * Math.PI) / 180;
    const mPerDegLng = 111320 * Math.cos(midLatRad);
    const dx = (u.lng - hq.lng) * mPerDegLng;
    const dy = (u.lat - hq.lat) * 111320;
    const ab2 = dx * dx + dy * dy;
    if (ab2 < 1) return false;

    return state.units.some((e) => {
      if (e.faction === u.faction || cfg.UNIT_DEFS[e.type].isAir) return false;
      if (m().distMeters(e.lat, e.lng, u.lat, u.lng) <= 1100) return false;
      const ex = (e.lng - hq.lng) * mPerDegLng;
      const ey = (e.lat - hq.lat) * 111320;
      const tProj = (ex * dx + ey * dy) / ab2;
      if (tProj < 0.15 || tProj > 0.80) return false;
      const perp = Math.hypot(ex - tProj * dx, ey - tProj * dy);
      return perp < 850;
    });
  }

  function processUnitCombat(u) {
    const def = cfg.UNIT_DEFS[u.type];
    if (def.isHq || def.atk <= 0 || def.range <= 0 || u.roe === "hold" || u.type === "ew" || u.type === "rec") return;

    if (u.type === "ad") {
      const dome = u.adRadarActive ? cfg.AD_CONFIG.activeRadius : cfg.AD_CONFIG.ambushRadius;
      const airTargets = state.units.filter((e) => e.faction !== u.faction && cfg.UNIT_DEFS[e.type].isAir && m().distMeters(u.lat, u.lng, e.lat, e.lng) <= dome);
      if (airTargets.length > 0) {
        const tgt = airTargets[0];
        u.activeRadarBeam = { lat: tgt.lat, lng: tgt.lng, timer: cfg.AD_CONFIG.targetBeamDuration };
        if (u.reloadTimer <= 0 && u.supply >= def.supUse) {
          u.supply = Math.max(0, u.supply - def.supUse);
          u.reloadTimer = u.reloadMax;
          tgt.hp -= def.atk;
          if (tgt.hp <= 0) u.vet = Math.min(3, u.vet + 1);
          triggerAirIntercept(u, tgt.lat, tgt.lng, tgt.hp <= 0 ? `${tgt.name} ЗБИТО` : "ПЕРЕХОПЛЕНО");
          ui().addLog(`${u.name} уразив повітряну ціль: ${tgt.name}`, "air");
        }
      }
      return;
    }

    if (u.type === "art" || u.type === "mlrs") {
      const artyCfg = cfg.ARTY_CONFIG[u.type];
      if (u.burstLeft > 0 && u.burstTarget) {
        if (u.aimTimer <= 0) {
          const [sLat, sLng] = m().offsetLatLng(u.burstTarget.lat, u.burstTarget.lng, Math.random() * artyCfg.spreadMeters, Math.random() * Math.PI * 2);
          const diffMult = u.faction === "red" && cfg.getDifficultyDef ? cfg.getDifficultyDef().enemyDmgMult : 1.0;
          spawnProjectile(u, sLat, sLng, def.atk * (1 + u.vet * 0.1) * diffMult, u.type === "mlrs", u.type);
          u.burstLeft--;
          u.aimTimer = artyCfg.burstInterval;

          if (u.burstLeft === 0) {
            u.reloadTimer = u.reloadMax;
            u.fireAreaPos = null;
            if (m().distMeters(u.lat, u.lng, u.lastShotLat, u.lastShotLng) < artyCfg.counterBatterySpotRadius) {
              u.shotsFromSpot++;
              if (u.shotsFromSpot >= artyCfg.counterBatteryShots) {
                u.counterBatteryTimer = artyCfg.counterBatteryDuration;
                if (u.faction === "blue") ui().addLog(`${u.name}: Засічка пуску! Змініть позицію`, "warn");
              }
            } else {
              u.shotsFromSpot = 1;
              u.lastShotLat = u.lat;
              u.lastShotLng = u.lng;
            }
          }
        }
        return;
      }

      if (u.reloadTimer > 0 || u.supply < def.supUse) return;

      let targetPos = u.fireAreaPos;
      if (!targetPos) {
        const foes = state.units.filter((e) => {
          if (e.faction === u.faction || cfg.UNIT_DEFS[e.type].isAir) return false;
          const d = m().distMeters(u.lat, u.lng, e.lat, e.lng);
          return d >= def.minRange && d <= def.range && canFactionSpotTarget(u.faction, e);
        });
        if (foes.length > 0) targetPos = { lat: foes[0].lat, lng: foes[0].lng };
      }

      if (targetPos) {
        u.supply = Math.max(0, u.supply - def.supUse);
        u.burstLeft = artyCfg.burstCount;
        u.burstTarget = targetPos;
        u.aimTimer = artyCfg.aimDelay;
      }
      return;
    }

    if (u.reloadTimer > 0 || u.supply < def.supUse) return;
    const shooterT = t() ? t().getTerrainAt(u.lat, u.lng) : null;
    const effRange = def.range * (shooterT && !t().isInfantryClass(u.type) && !def.isAir ? shooterT.def.vehRangeMult : 1.0);

    const foes = state.units.filter((e) => {
      if (e.faction === u.faction) return false;
      if (cfg.UNIT_DEFS[e.type].isAir && u.type !== "heli") return false;
      return m().distMeters(u.lat, u.lng, e.lat, e.lng) <= effRange && canFactionSpotTarget(u.faction, e);
    });

    if (foes.length > 0) {
      foes.sort((a, b) => m().distMeters(u.lat, u.lng, a.lat, a.lng) - m().distMeters(u.lat, u.lng, b.lat, b.lng));
      const tgt = foes[0];
      u.supply = Math.max(0, u.supply - def.supUse);
      u.reloadTimer = u.reloadMax;

      let dmg = def.atk * (1 + u.vet * 0.1);
      const tgtDef = cfg.UNIT_DEFS[tgt.type].def || 0;
      const atkAp = def.ap || 0;
      const armorMult = 20 / (20 + Math.max(0, tgtDef - atkAp));
      dmg *= armorMult;

      const tgtT = t() ? t().getTerrainAt(tgt.lat, tgt.lng) : null;
      const tgtIsInf = t() ? t().isInfantryClass(tgt.type) : false;
      if (tgtT) {
        if (tgtT.type === "river" && tgtT.def.inWaterVulnMult) dmg *= tgtT.def.inWaterVulnMult;
        if (tgtT.type === "field" && (u.type === "arm" || u.type === "heli")) dmg *= tgtT.def.openArmorVuln;
        if (tgtT.type === "urban" && t().isInfantryClass(u.type) && !tgtIsInf && !cfg.UNIT_DEFS[tgt.type].isAir) {
          dmg *= tgtT.def.urbanAntiArmorBonus;
        }
      }

      if (u.suppression > 50) dmg *= 0.65;
      if (isInSmoke(tgt.lat, tgt.lng)) dmg *= 0.35;
      if (state.killZones.some((kz) => kz.faction === u.faction && m().distMeters(tgt.lat, tgt.lng, kz.lat, kz.lng) <= kz.radius)) dmg *= 1.35;

      let defMult = 1.0;
      if (tgt.stance === "defend") defMult += 0.25;
      if (tgt.fortified) defMult += 0.25;
      if (tgtT) defMult += tgtIsInf ? tgtT.def.infDefBonus : tgtT.def.vehDefBonus;
      defMult = Math.max(0.5, defMult);

      let dealt = Math.max(3, Math.round(dmg / defMult));
      if (u.faction === "red" && cfg.getDifficultyDef) {
        dealt = Math.max(2, Math.round(dealt * cfg.getDifficultyDef().enemyDmgMult));
      }
      tgt.hp -= dealt;
      tgt.lastHitShooterName = u.name;
      if (tgt.hp <= 0) {
        u.vet = Math.min(3, u.vet + 1);
        tgt.lastHitOwnerId = u.ownerId;
      }
      tgt.suppression = Math.min(100, tgt.suppression + 14);
      spawnProjectile(u, tgt.lat, tgt.lng, 0, false, "direct");
    }
  }

  function applySplashDamage(p) {
    if (p.dmg <= 0) return;
    if (sfx()) sfx().playExplosion();
    const splash = p.kind === "mlrs" ? cfg.ARTY_CONFIG.mlrs.splashRadius
      : p.kind === "kab" ? cfg.ARTY_CONFIG.kab.splashRadius
      : cfg.ARTY_CONFIG.art.splashRadius;
    const splashAp = p.kind === "kab" ? cfg.ARTY_CONFIG.kab.ap
      : p.kind === "fpv" ? cfg.ARTY_CONFIG.fpv.ap
      : p.kind === "mlrs" ? cfg.ARTY_CONFIG.mlrs.ap
      : cfg.ARTY_CONFIG.art.ap;
    state.explosions.push({ lat: p.endLat, lng: p.endLng, r: p.kind === "kab" ? 32 : 18, alpha: 1, color: "#c89d3c" });
    if (p.kind === "kab" || p.kind === "mlrs") {
      state.shakeTime = Math.max(state.shakeTime || 0, 0.28);
      state.shakeIntensity = Math.max(state.shakeIntensity || 0, p.kind === "kab" ? 5 : 3.5);
    }

    for (const u of state.units) {
      if (u.faction === p.faction || cfg.UNIT_DEFS[u.type].isAir) continue;
      const d = m().distMeters(u.lat, u.lng, p.endLat, p.endLng);
      if (d <= splash) {
        let mult = 1 - (d / splash) * 0.5;
        const tgtDef = cfg.UNIT_DEFS[u.type].def || 0;
        const armorMult = 22 / (22 + Math.max(0, tgtDef - splashAp));
        mult *= armorMult;
        const tgtT = t() ? t().getTerrainAt(u.lat, u.lng) : null;
        if (tgtT) mult *= tgtT.def.artySplashMult;
        if (u.stance === "defend" && (p.kind === "art" || p.kind === "mlrs")) mult *= 0.4;
        if (p.kind === "fpv" && isJammedByEw(u)) mult *= cfg.EW_CONFIG.fpvDamageMult;
        if (p.faction === "red" && cfg.getDifficultyDef) mult *= cfg.getDifficultyDef().enemyDmgMult;
        u.hp -= Math.max(2, Math.round(p.dmg * mult));
        if (p.shooterName) u.lastHitShooterName = p.shooterName;
        u.suppression = Math.min(100, u.suppression + (p.kind === "mlrs" ? 38 : 22) * mult);
      }
    }

    if (p.kind === "kab" || p.kind === "art" || p.kind === "mlrs") {
      const bridgeMult = p.kind === "kab" ? 1.4 : 0.75;
      for (const br of state.terrain.bridges) {
        if (br.destroyed || br.hp <= 0) continue;
        const d = m().distMeters(br.lat, br.lng, p.endLat, p.endLng);
        if (d <= splash) {
          br.hp -= Math.round(p.dmg * bridgeMult * (1 - (d / splash) * 0.4));
          if (br.hp <= 0) {
            br.hp = 0;
            br.destroyed = true;
            ui().addLog(`Міст «${br.name}» зруйновано ударом!`, "kill");
            state.floatingTexts.push({ lat: br.lat, lng: br.lng, text: "МІСТ ЗРУЙНОВАНО", alpha: 2.0, color: "#f87171" });
          }
        }
      }
      for (let idx = state.pontoons.length - 1; idx >= 0; idx--) {
        const pt = state.pontoons[idx];
        if (!pt.real) continue;
        const d = m().distMeters(pt.lat, pt.lng, p.endLat, p.endLng);
        if (d <= splash) {
          pt.hp = (pt.hp !== undefined ? pt.hp : cfg.ENGINEER_CONFIG.pontoonHp) - Math.round(p.dmg * bridgeMult);
          if (pt.hp <= 0) {
            ui().addLog(`Понтонну переправу «${pt.name}» знищено!`, "kill");
            state.floatingTexts.push({ lat: pt.lat, lng: pt.lng, text: "ПОНТОН ЗНИЩЕНО", alpha: 2.0, color: "#f87171" });
            state.pontoons.splice(idx, 1);
          }
        }
      }
    }
  }

  function stepEnemyAi(dt) {
    if (state.mode !== "operation" || !state.aiStarted) return;
    state.aiTimer -= dt;
    if (state.aiTimer > 0) return;
    state.aiTimer = cfg.AI_CONFIG.tickSec;

    const redHqs = state.units.filter((u) => u.faction === "red" && cfg.UNIT_DEFS[u.type].isHq);
    if (redHqs.length === 0) return;
    const mainHq = redHqs[0];
    const rearHq = redHqs.find((u) => u.type === "hq_corps" || u.type === "hq_bde") || mainHq;
    const redUnits = state.units.filter((u) => u.faction === "red");
    const combatCount = redUnits.filter((u) => !cfg.UNIT_DEFS[u.type].isHq).length;

    if (!redUnits.some((u) => u.type === "hq_bn") && state.ou.red >= cfg.UNIT_DEFS.hq_bn.cost) {
      state.ou.red -= cfg.UNIT_DEFS.hq_bn.cost;
      const [bLat, bLng] = m().offsetLatLng(mainHq.lat, mainHq.lng, 9000, -Math.PI * 0.55);
      createUnit({ faction: "red", type: "hq_bn", name: "ШБ-1(Ч)", lat: bLat, lng: bLng, hqMode: "attack", parentHqId: mainHq.id });
      return;
    }

    if (combatCount >= (cfg.AI_CONFIG.maxTotalCombat1v1 || 9)) return;

    const bnHq = redUnits.find((u) => u.type === "hq_bn") || mainHq;
    const plan = ["ad", "rec", "inf", "mech", "art", "arm", "ew", "heli"];
    for (const t of plan) {
      const cnt = redUnits.filter((u) => u.type === t).length;
      const lim = cfg.AI_CONFIG.maxLimits[t] || cfg.AI_CONFIG.maxLimits.default;
      if (cnt < lim && state.ou.red >= cfg.UNIT_DEFS[t].cost) {
        state.ou.red -= cfg.UNIT_DEFS[t].cost;
        const rearAngle = Math.PI * 0.5 + (Math.random() - 0.5) * 0.9;
        const [uLat, uLng] = m().offsetLatLng(rearHq.lat, rearHq.lng, 1100 + Math.random() * 500, rearAngle);
        const spawned = createUnit({
          faction: "red", type: t, lat: uLat, lng: uLng, parentHqId: bnHq.id,
          manualOverride: Boolean(cfg.UNIT_DEFS[t].support)
        });
        if (!cfg.UNIT_DEFS[t].support) spawned.stance = "assault";
        return;
      }
    }
  }

  function setScenarioNodes(key) {
    const template = cfg.SCENARIO_NODES[key] || cfg.SCENARIO_NODES.kharkiv;
    state.activeNodes = template.map((n) => ({ ...n, owner: null, capProgress: 0 }));
  }

  function buildFreeOperationNodes(lat, lng) {
    const [n1Lat, n1Lng] = m().offsetLatLng(lat, lng, 6500, 0.9);
    const [n2Lat, n2Lng] = m().offsetLatLng(lat, lng, 6500, 2.2);
    state.activeNodes = [
      { id: "free_alpha",   name: "Вузол Альфа +18 ОУ",      lat, lng, owner: null, capProgress: 0 },
      { id: "free_bravo",   name: "Висота Браво +18 ОУ",     lat: n1Lat, lng: n1Lng, owner: null, capProgress: 0 },
      { id: "free_charlie", name: "Перехрестя Чарлі +18 ОУ", lat: n2Lat, lng: n2Lng, owner: null, capProgress: 0 }
    ];
  }

  function recalcExpectedIncome() {
    const share = m().computeTerritoryShare();
    const nodeBonus = state.activeNodes.filter((n) => n.owner === "blue").length * cfg.ECONOMY_CONFIG.nodeIncome;
    const rawInc = cfg.ECONOMY_CONFIG.baseIncome + Math.round(share.blue * cfg.ECONOMY_CONFIG.territoryFactor) + nodeBonus + state.logisticsBonus;
    state.lastIncome = Math.round(rawInc * state.ecoMultiplier);
    return state.lastIncome;
  }

  function buildOpAar() {
    let mvpName = "Немає даних";
    let mvpKills = 0;
    Object.keys(opStats.unitKills).forEach((name) => {
      if (opStats.unitKills[name] > mvpKills) {
        mvpKills = opStats.unitKills[name];
        mvpName = `${name} (${mvpKills} знищ.)`;
      }
    });
    const bNodes = state.activeNodes.filter((n) => n.owner === "blue").length;
    const rNodes = state.activeNodes.filter((n) => n.owner === "red").length;
    return {
      mode: "operation",
      durationSec: opStats.battleSec,
      blueLost: opStats.blueLost,
      redLost: opStats.redLost,
      objectivesText: `${bNodes} / ${state.activeNodes.length} (ворог: ${rNodes})`,
      mvpText: mvpName
    };
  }

  function checkVictoryDefeat() {
    if (state.mode !== "operation" || !state.aiStarted || state.endgameShown) return;
    if (state.planningPhase || opStats.battleSec < 2) return;
    if (state.winCondition === "endless") return;

    const redAlive = state.units.filter((u) => u.faction === "red").length;
    const blueAlive = state.units.filter((u) => u.faction === "blue").length;

    if (opStats.redEverPresent && redAlive === 0) {
      state.endgameShown = true;
      try { localStorage.removeItem(AUTOSAVE_KEY); } catch (e) {}
      if (ui().recordBattleResult) {
        const sKey = (!state.isCustomBattle && opStats.lastLaunch.kind === "scen") ? opStats.lastLaunch.arg : null;
        ui().recordBattleResult({ mode: "operation", win: true, scenarioKey: sKey });
      }
      if (sfx()) sfx().playAlert("good");
      ui().showEndgame(
        "ПЕРЕМОГА",
        "Усі підрозділи та штаби противника повністю знищено!",
        buildOpAar()
      );
    } else if (opStats.blueEverPresent && blueAlive === 0) {
      state.endgameShown = true;
      try { localStorage.removeItem(AUTOSAVE_KEY); } catch (e) {}
      if (ui().recordBattleResult) {
        const sKey = (!state.isCustomBattle && opStats.lastLaunch.kind === "scen") ? opStats.lastLaunch.arg : null;
        ui().recordBattleResult({ mode: "operation", win: false, scenarioKey: sKey });
      }
      if (sfx()) sfx().playAlert("warn");
      ui().showEndgame(
        "ПОРАЗКА",
        "Усі ваші підрозділи та штаби знищено.",
        buildOpAar()
      );
    }
  }

  function clearBattlefield() {
    opStats.battleSec = 0;
    opStats.blueLost = 0;
    opStats.redLost = 0;
    opStats.redEverPresent = false;
    opStats.blueEverPresent = false;
    opStats.unitKills = {};
    state.selectedIds = [];
    state.controlGroups = { 1: [], 2: [], 3: [], 4: [], 5: [] };
    state.opDragBox = null;
    state.opBoxSelectMode = false;
    state.pendingWaypointMode = false;
    state.hoverPreviewRange = null;
    [...state.units].forEach((u) => removeUnit(u));
    state.paintSeeds = [];
    state.killZones = [];
    state.phaseLines = [];
    state.tacticalArrows = [];
    state.obsPosts = [];
    state.minefields = [];
    state.pontoons = [];
    state.markers = [];
    state.rulerPts = [];
    state.smokeClouds = [];
    state.satScans = [];
    state.projectiles = [];
    state.samMissiles = [];
    state.explosions = [];
    state.floatingTexts = [];
    state.allyPings = [];
    state.logisticsBonus = 0;
    state.endgameShown = false;
    state.activeNodes.forEach((n) => (n.owner = null));
    document.getElementById("combat-log-list").innerHTML = "";
    ui().clearPendingActions(true);
    ui().refreshRosterList();
    ui().refreshBottomPanels();
  }

  function engineerBuildPontoon(u) {
    if (!u || u.type !== "eng") return;
    if (u.pontoonBuild) {
      ui().toast(`${u.name}: понтон вже наводиться`);
      return;
    }
    const ec = cfg.ENGINEER_CONFIG;
    if (state.mode === "operation" && !state.unlimitedOu && state.ou[u.faction] < ec.pontoonCost) {
      ui().toast(`Потрібно ${ec.pontoonCost} ОУ`);
      return;
    }
    const nearRiver = t() ? t().findNearestRiverPoint(u.lat, u.lng, ec.riverReachM) : null;
    if (!nearRiver) {
      ui().toast(`Підведіть Інженерів ближче до річки (до ${(ec.riverReachM / 1000).toFixed(1)} км)`);
      return;
    }
    if (state.mode === "operation" && !state.unlimitedOu) state.ou[u.faction] -= ec.pontoonCost;
    u.targetLat = null;
    u.targetLng = null;
    u.targetUnitId = null;
    u.pontoonBuild = {
      lat: nearRiver.lat,
      lng: nearRiver.lng,
      timer: ec.pontoonBuildSec
    };
    ui().updateTopHud();
    ui().toast(`🌉 ${u.name}: наводить понтонну переправу (${ec.pontoonBuildSec}с)`);
    ui().addLog(`${u.name} почав наведення понтонної переправи`, "air");
    ui().refreshBottomPanels();
  }

  function engineerDemine(u) {
    if (!u || u.type !== "eng") return;
    const rad = cfg.ENGINEER_CONFIG.demineRadiusM;
    let cleared = 0;
    state.minefields = state.minefields.filter((mf) => {
      if (m().distMeters(u.lat, u.lng, mf.lat, mf.lng) <= rad) {
        cleared++;
        return false;
      }
      return true;
    });
    if (cleared > 0) {
      ui().addLog(`${u.name} розмінував мінних полів: ${cleared}`, "air");
      ui().toast(`🧹 Розміновано полів: ${cleared}`);
    } else {
      ui().toast("Мінних полів поруч (1.5 км) не знайдено");
    }
  }

  function engineerRepairBridge(u) {
    if (!u || u.type !== "eng" || !t()) return;
    const ec = cfg.ENGINEER_CONFIG;
    const br = t().findNearestBridge(u.lat, u.lng, ec.bridgeReachM);
    if (!br || (!br.destroyed && br.hp >= br.maxHp)) {
      ui().toast("Поруч (1.2 км) немає пошкодженого мосту");
      return;
    }
    if (state.mode === "operation" && !state.unlimitedOu && state.ou[u.faction] < ec.repairBridgeCost) {
      ui().toast(`Потрібно ${ec.repairBridgeCost} ОУ`);
      return;
    }
    if (state.mode === "operation" && !state.unlimitedOu) state.ou[u.faction] -= ec.repairBridgeCost;
    br.destroyed = false;
    br.hp = br.maxHp;
    ui().updateTopHud();
    ui().addLog(`${u.name} відновив міст «${br.name}»`, "air");
    ui().toast(`🔧 Міст «${br.name}» відновлено!`);
    ui().refreshBottomPanels();
  }

  function engineerDestroyBridge(u) {
    if (!u || u.type !== "eng" || !t()) return;
    const br = t().findNearestBridge(u.lat, u.lng, cfg.ENGINEER_CONFIG.bridgeReachM);
    if (!br || br.destroyed || br.hp <= 0) {
      ui().toast("Поруч (1.2 км) немає цілого мосту");
      return;
    }
    br.hp = 0;
    br.destroyed = true;
    state.explosions.push({ lat: br.lat, lng: br.lng, r: 30, alpha: 1, color: "#dc2626" });
    state.floatingTexts.push({ lat: br.lat, lng: br.lng, text: "МІСТ ПІДІРВАНО", alpha: 2.0, color: "#f87171" });
    ui().addLog(`${u.name} підірвав міст «${br.name}»!`, "warn");
    ui().toast(`💥 Міст «${br.name}» підірвано`);
    ui().refreshBottomPanels();
  }

  function engineerLayMines(u) {
    if (!u || u.type !== "eng") return;
    const ec = cfg.ENGINEER_CONFIG;
    if (state.mode === "operation" && !state.unlimitedOu && state.ou[u.faction] < ec.mineCost) {
      ui().toast(`Потрібно ${ec.mineCost} ОУ`);
      return;
    }
    const nearEnemy = state.units.some((e) => e.faction !== u.faction && m().distMeters(u.lat, u.lng, e.lat, e.lng) < ec.mineMinEnemyDist);
    if (nearEnemy) {
      ui().toast("Неможливо мінувати під прямим контактом противника (< 1.5 км)");
      return;
    }
    if (state.mode === "operation" && !state.unlimitedOu) state.ou[u.faction] -= ec.mineCost;
    state.minefields.push({
      faction: u.faction,
      lat: u.lat,
      lng: u.lng,
      radius: ec.mineRadiusM,
      charges: ec.mineCharges
    });
    ui().updateTopHud();
    ui().toast(`💣 ${u.name}: виставлено мінне загородження (${ec.mineCharges} спрацювань)`);
    ui().addLog(`${u.name} встановив мінне загородження`, "warn");
    ui().refreshBottomPanels();
  }

  function beginFreeOpLocationPick() {
    if (window.Taktik.cqbEngine) window.Taktik.cqbEngine.exitCqbMode();
    clearBattlefield();
    state.mode = "operation";
    state.battleFormat = "1v1";
    state.isCustomBattle = false;
    state.sandboxConfig.editing = false;
    state.unlimitedOu = false;
    state.terrainEnabled = true;
    state.winCondition = "standard";
    state.commanders = [];
    state.planningPhase = false;
    state.speed = 0;
    state.aiStarted = false;
    state.pendingFreeOpPick = true;
    if (ui().syncSandboxUi) ui().syncSandboxUi();
    ui().rebuildDeployStrip();
    ui().syncSpeedButtons();
    ui().refreshCoalitionBar();
    ui().updateTopHud();
    ui().updateCancelButton();
    ui().closeMainMenu();
    ui().toast("📍 Прокрутіть карту на будь-який район (напр. Харкова) і натисніть точку старту");
    ui().addLog("Оберіть точку на карті для старту Вільної операції", "air");
  }

  function startFreeOperationAt(lat, lng) {
    if (window.Taktik.cqbEngine) window.Taktik.cqbEngine.exitCqbMode();
    const curZoom = m().getViewInfo().zoom || 11;
    state.freeRegion = [lat, lng, Math.max(11, curZoom)];
    opStats.lastLaunch = { kind: "free", arg: { lat, lng } };
    clearBattlefield();
    state.pendingFreeOpPick = false;
    state.mode = "operation";
    state.battleFormat = "1v1";
    state.isCustomBattle = false;
    state.sandboxConfig.editing = false;
    state.unlimitedOu = false;
    state.terrainEnabled = true;
    state.winCondition = "standard";
    state.commanders = [];
    state.planningPhase = true;
    state.speed = 0;
    state.ou = { blue: cfg.ECONOMY_CONFIG.startFreeOu, red: 750 };
    state.aiStarted = false;
    state.aiTimer = 16;
    buildFreeOperationNodes(lat, lng);
    if (t()) t().loadTerrainForFreeOp(lat, lng);
    m().setView(lat, lng, Math.max(11, curZoom));
    if (ui().syncSandboxUi) ui().syncSandboxUi();
    recalcExpectedIncome();
    ui().rebuildDeployStrip();
    ui().syncSpeedButtons();
    ui().refreshCoalitionBar();
    ui().updateTopHud();
    ui().updateCancelButton();
    ui().closeMainMenu();
    if (ui().maybeShowOnboarding) ui().maybeShowOnboarding("operation");
    ui().toast("⏸ Пауза планування: розгорніть КСП у цьому районі, розставте сили й натисніть «▶ Почати бій»");
    ui().addLog("Вільна операція (пауза планування): розгорніть КСП та підрозділи й натисніть «▶ Почати бій»", "air");
  }

  function startFreeOperation(lat, lng) {
    const tLat = lat !== undefined ? lat : state.freeRegion[0];
    const tLng = lng !== undefined ? lng : state.freeRegion[1];
    startFreeOperationAt(tLat, tLng);
  }

  function startScenario(key) {
    if (window.Taktik.cqbEngine) window.Taktik.cqbEngine.exitCqbMode();
    const safeKey = key === "dnipro_bridgehead" ? "kharkiv" : key;
    opStats.lastLaunch = { kind: "scen", arg: safeKey };
    clearBattlefield();
    state.mode = "operation";
    state.battleFormat = "1v1";
    state.isCustomBattle = false;
    state.sandboxConfig.editing = false;
    state.unlimitedOu = false;
    state.terrainEnabled = true;
    state.winCondition = "standard";
    state.commanders = [];
    state.planningPhase = true;
    state.speed = 0;
    state.ou = { blue: cfg.ECONOMY_CONFIG.startScenarioOu, red: 240 };
    state.aiStarted = true;
    state.aiTimer = 15;
    setScenarioNodes(safeKey);
    if (t()) t().loadTerrainForScenario(safeKey);
    if (ui().syncSandboxUi) ui().syncSandboxUi();
    ui().rebuildDeployStrip();

    let mainBlueHq = null;
    if (safeKey === "kharkiv") {
      m().setView(50.005, 36.34, 11);
      const centerNode = state.activeNodes.find((n) => n.id === "kh_center");
      if (centerNode) {
        centerNode.owner = "blue";
        centerNode.capProgress = 100;
      }
      const corps = createUnit({ faction: "blue", type: "hq_corps", name: "КСП-Схід", lat: 49.985, lng: 36.06 });
      mainBlueHq = createUnit({ faction: "blue", type: "hq_bde", name: "КСП-92 Бр", lat: 49.992, lng: 36.185, parentHqId: corps.id });
      const bn = createUnit({ faction: "blue", type: "hq_bn", name: "1-ШБ Харків", lat: 49.998, lng: 36.245, parentHqId: mainBlueHq.id });
      createUnit({ faction: "blue", type: "inf",  name: "1-Піх (Салтівка)", lat: 50.032, lng: 36.298, parentHqId: bn.id, stance: "defend", fortified: true, manualOverride: true });
      createUnit({ faction: "blue", type: "inf",  name: "2-Піх (ХТЗ)",      lat: 49.984, lng: 36.312, parentHqId: bn.id, stance: "defend", fortified: true, manualOverride: true });
      createUnit({ faction: "blue", type: "mech", name: "3-Мех (Резерв)",   lat: 49.962, lng: 36.268, parentHqId: bn.id, stance: "defend", fortified: true, manualOverride: true });
      createUnit({ faction: "blue", type: "ad",   name: "ППО-Щит",          lat: 50.012, lng: 36.215, parentHqId: mainBlueHq.id });
      createUnit({ faction: "blue", type: "art",  name: "САУ-1",            lat: 49.998, lng: 36.205, parentHqId: mainBlueHq.id });
      createUnit({ faction: "blue", type: "rec",  name: "БПЛА-Очі",         lat: 50.020, lng: 36.325, parentHqId: bn.id });

      const redBde = createUnit({ faction: "red", type: "hq_bde", name: "КСП-Бриг(Ч)", lat: 50.052, lng: 36.565, hqMode: "attack" });
      const redBn = createUnit({ faction: "red", type: "hq_bn", name: "ШБ-Атака(Ч)", lat: 50.025, lng: 36.485, hqMode: "attack", parentHqId: redBde.id });
      createUnit({ faction: "red", type: "mech", name: "МСП-1(Ч)", lat: 50.048, lng: 36.435, manualOverride: false, parentHqId: redBn.id });
      createUnit({ faction: "red", type: "arm",  name: "ТНК-2(Ч)", lat: 50.004, lng: 36.448, manualOverride: false, parentHqId: redBn.id });
      createUnit({ faction: "red", type: "mech", name: "МСП-3(Ч)", lat: 49.962, lng: 36.440, manualOverride: false, parentHqId: redBn.id });
      createUnit({ faction: "red", type: "mlrs", name: "Град(Ч)",  lat: 50.028, lng: 36.525, parentHqId: redBde.id });
    } else if (safeKey === "saltiv") {
      m().setView(50.0735, 36.7980, 12);
      mainBlueHq = createUnit({ faction: "blue", type: "hq_bde", name: "КСП-Дінець", lat: 50.07, lng: 36.68 });
      const bn = createUnit({ faction: "blue", type: "hq_bn", name: "ШБ-Салтів", lat: 50.073, lng: 36.75, parentHqId: mainBlueHq.id });
      createUnit({ faction: "blue", type: "eng",  name: "Інж-Штурм", lat: 50.062, lng: 36.775, parentHqId: bn.id, manualOverride: true });
      createUnit({ faction: "blue", type: "mech", name: "Мех-1", lat: 50.082, lng: 36.775, parentHqId: bn.id, manualOverride: false });
      createUnit({ faction: "blue", type: "art",  name: "САУ-Берег", lat: 50.075, lng: 36.72, parentHqId: mainBlueHq.id });

      const redBn = createUnit({ faction: "red", type: "hq_bn", name: "ШБ-Схід(Ч)", lat: 50.075, lng: 36.88, hqMode: "defend" });
      createUnit({ faction: "red", type: "inf", name: "Оборона-1(Ч)", lat: 50.074, lng: 36.82, parentHqId: redBn.id });
      createUnit({ faction: "red", type: "ad",  name: "ППО(Ч)", lat: 50.08, lng: 36.86, parentHqId: redBn.id });
    } else if (safeKey === "karpaty") {
      m().setView(48.3050, 24.4200, 11);
      mainBlueHq = createUnit({ faction: "blue", type: "hq_bde", name: "КСП-Гори", lat: 48.34, lng: 24.34 });
      const bn = createUnit({ faction: "blue", type: "hq_bn", name: "ШБ-Перевал", lat: 48.32, lng: 24.39, parentHqId: mainBlueHq.id });
      createUnit({ faction: "blue", type: "inf",  name: "Гірська-1", lat: 48.31, lng: 24.41, parentHqId: bn.id, manualOverride: false });
      createUnit({ faction: "blue", type: "heli", name: "Гелікопт-1", lat: 48.33, lng: 24.37, parentHqId: mainBlueHq.id, manualOverride: true });
      createUnit({ faction: "blue", type: "rec",  name: "БПЛА-1", lat: 48.30, lng: 24.44, parentHqId: bn.id });

      const redBn = createUnit({ faction: "red", type: "hq_bn", name: "ШБ-Південь(Ч)", lat: 48.24, lng: 24.51, hqMode: "attack" });
      createUnit({ faction: "red", type: "arm", name: "ТНК-Колона(Ч)", lat: 48.27, lng: 24.46, manualOverride: false, parentHqId: redBn.id });
      createUnit({ faction: "red", type: "ad",  name: "ППО-Перевал(Ч)", lat: 48.25, lng: 24.49, parentHqId: redBn.id });
    } else if (safeKey === "kupiansk") {
      m().setView(49.7114, 37.6210, 12);
      mainBlueHq = createUnit({ faction: "blue", type: "hq_bde", name: "КСП-Оскіл", lat: 49.71, lng: 37.50 });
      const bn = createUnit({ faction: "blue", type: "hq_bn", name: "ШБ-Куп'янськ", lat: 49.712, lng: 37.58, parentHqId: mainBlueHq.id });
      createUnit({ faction: "blue", type: "mech", name: "Мех-Вузол", lat: 49.712, lng: 37.61, parentHqId: bn.id, manualOverride: false });
      createUnit({ faction: "blue", type: "ew",   name: "РЕБ-Купол", lat: 49.715, lng: 37.56, parentHqId: mainBlueHq.id });

      const redBn = createUnit({ faction: "red", type: "hq_bn", name: "ШБ-Схід(Ч)", lat: 49.71, lng: 37.72, hqMode: "attack" });
      createUnit({ faction: "red", type: "mech", name: "МСП(Ч)", lat: 49.711, lng: 37.65, manualOverride: false, parentHqId: redBn.id });
      createUnit({ faction: "red", type: "rec",  name: "БПЛА(Ч)", lat: 49.711, lng: 37.63, parentHqId: redBn.id });
    } else if (safeKey === "donbas_breakthrough") {
      m().setView(48.7850, 37.6150, 11);
      const corps = createUnit({ faction: "blue", type: "hq_corps", name: "КСП-Донбас", lat: 48.74, lng: 37.42 });
      mainBlueHq = createUnit({ faction: "blue", type: "hq_bde", name: "КСП-Штурмова", lat: 48.755, lng: 37.51, parentHqId: corps.id });
      const bn = createUnit({ faction: "blue", type: "hq_bn", name: "ШБ-Прорив", lat: 48.775, lng: 37.575, hqMode: "attack", parentHqId: mainBlueHq.id });
      createUnit({ faction: "blue", type: "arm",  name: "ТНК-Кулак", lat: 48.785, lng: 37.595, parentHqId: bn.id, manualOverride: false });
      createUnit({ faction: "blue", type: "mech", name: "МЕХ-Прорив", lat: 48.755, lng: 37.590, parentHqId: bn.id, manualOverride: false });
      createUnit({ faction: "blue", type: "mlrs", name: "Град-1", lat: 48.745, lng: 37.535, parentHqId: mainBlueHq.id });
      createUnit({ faction: "blue", type: "ew",   name: "РЕБ-Щит", lat: 48.780, lng: 37.555, parentHqId: mainBlueHq.id });
      createUnit({ faction: "blue", type: "heli", name: "ГЕЛ-Удар", lat: 48.765, lng: 37.520, parentHqId: mainBlueHq.id, manualOverride: true });

      const redBde = createUnit({ faction: "red", type: "hq_bde", name: "КСП-Схід(Ч)", lat: 48.78, lng: 37.78, hqMode: "defend" });
      const redBn = createUnit({ faction: "red", type: "hq_bn", name: "ШБ-Укріп(Ч)", lat: 48.775, lng: 37.695, hqMode: "defend", parentHqId: redBde.id });
      createUnit({ faction: "red", type: "inf",  name: "Оборона(Ч)", lat: 48.785, lng: 37.655, parentHqId: redBn.id });
      createUnit({ faction: "red", type: "arm",  name: "ТНК-Рез(Ч)", lat: 48.760, lng: 37.680, parentHqId: redBn.id });
      createUnit({ faction: "red", type: "ad",   name: "ППО(Ч)", lat: 48.775, lng: 37.730, parentHqId: redBde.id });
    }

    if (mainBlueHq) {
      state.selectedId = mainBlueHq.id;
      state.selectedIds = [mainBlueHq.id];
    }
    recalcExpectedIncome();
    ui().syncSpeedButtons();
    ui().refreshCoalitionBar();
    ui().updateTopHud();
    ui().refreshRosterList();
    ui().refreshBottomPanels();
    ui().closeMainMenu();
    if (ui().maybeShowOnboarding) ui().maybeShowOnboarding("operation");
    ui().addLog("⏸ Фаза планування: розставте підрозділи (клік по юніту → клік по карті) і натисніть «▶ Почати бій»", "air");
  }

  function startTeamBattle(format) {
    if (window.Taktik.cqbEngine) window.Taktik.cqbEngine.exitCqbMode();
    opStats.lastLaunch = { kind: "team", arg: format };
    clearBattlefield();
    state.mode = "operation";
    state.battleFormat = format;
    state.isCustomBattle = false;
    state.sandboxConfig.editing = false;
    state.unlimitedOu = false;
    state.terrainEnabled = true;
    state.winCondition = "standard";
    state.aiStarted = true;
    state.planningPhase = true;
    state.speed = 0;

    const scenKey = format === "3v3" ? "battle_3v3" : "battle_2v2";
    const startOu = format === "3v3" ? 750 : 700;
    state.ou = { blue: startOu, red: startOu };
    setScenarioNodes(scenKey);
    if (t()) t().loadTerrainForScenario(scenKey);
    if (ui().syncSandboxUi) ui().syncSandboxUi();
    ui().rebuildDeployStrip();

    let blueCorps = null;
    let redCorps = null;

    if (format === "2v2") {
      m().setView(50.00, 36.52, 10);
      blueCorps = createUnit({ faction: "blue", ownerId: "blue_shared", type: "hq_corps", name: "КСП Корпусу (Спільний)", lat: 49.99, lng: 36.12 });
      redCorps  = createUnit({ faction: "red",  ownerId: "red_shared",  type: "hq_corps", name: "КСП Корпусу(Ч)",          lat: 49.99, lng: 36.96, hqMode: "attack" });

      state.commanders = [
        { id: "blue_player", name: "1-й ШБ (Ви)",     hqName: "1-й ШБ (Ви)",     shortTag: "",      faction: "blue", isPlayer: true,  doctrine: "balanced",     ou: startOu, aiTimer: 4, laneLat: 50.06, allyOrder: null },
        { id: "blue_ally_1", name: "2-й ШБ [Союз]",   hqName: "2-й ШБ [Союз]",   shortTag: "С1",    faction: "blue", isPlayer: false, doctrine: "armor",        ou: startOu, aiTimer: 2, laneLat: 49.89, allyOrder: null },
        { id: "red_bot_1",   name: "ШБ-Північ(Ч)",    hqName: "ШБ-Північ(Ч)",    shortTag: "Ч1",    faction: "red",  isPlayer: false, doctrine: "armor",        ou: startOu, aiTimer: 3, laneLat: 50.06, allyOrder: null },
        { id: "red_bot_2",   name: "ШБ-Південь(Ч)",   hqName: "ШБ-Південь(Ч)",   shortTag: "Ч2",    faction: "red",  isPlayer: false, doctrine: "fire_support", ou: startOu, aiTimer: 4, laneLat: 49.89, allyOrder: null }
      ];

      // 1-й ШБ (Гравець — Північ)
      const pBn = createUnit({ faction: "blue", ownerId: "blue_player", type: "hq_bn", name: "1-й ШБ (Ви)", lat: 50.065, lng: 36.32, parentHqId: blueCorps.id });
      createUnit({ faction: "blue", ownerId: "blue_player", type: "inf",  name: "1-Піх",  lat: 50.072, lng: 36.37, parentHqId: pBn.id, manualOverride: false });
      createUnit({ faction: "blue", ownerId: "blue_player", type: "mech", name: "1-Мех",  lat: 50.058, lng: 36.37, parentHqId: pBn.id, manualOverride: false });
      createUnit({ faction: "blue", ownerId: "blue_player", type: "art",  name: "1-САУ",  lat: 50.065, lng: 36.28, parentHqId: pBn.id });
      createUnit({ faction: "blue", ownerId: "blue_player", type: "rec",  name: "1-БПЛА", lat: 50.068, lng: 36.41, parentHqId: pBn.id });

      // 2-й ШБ [Союз] — Південь
      const a1Bn = createUnit({ faction: "blue", ownerId: "blue_ally_1", type: "hq_bn", name: "2-й ШБ [Союз]", lat: 49.895, lng: 36.35, hqMode: "attack", parentHqId: blueCorps.id });
      createUnit({ faction: "blue", ownerId: "blue_ally_1", type: "arm",  name: "ТНК(С1)", lat: 49.895, lng: 36.41, parentHqId: a1Bn.id, manualOverride: false });
      createUnit({ faction: "blue", ownerId: "blue_ally_1", type: "mech", name: "МЕХ(С1)", lat: 49.910, lng: 36.41, parentHqId: a1Bn.id, manualOverride: false });
      createUnit({ faction: "blue", ownerId: "blue_ally_1", type: "ad",   name: "ППО(С1)", lat: 49.890, lng: 36.31, parentHqId: a1Bn.id });

      // Ворог 1 (Північ) і Ворог 2 (Південь)
      const r1Bn = createUnit({ faction: "red", ownerId: "red_bot_1", type: "hq_bn", name: "ШБ-Північ(Ч)", lat: 50.075, lng: 36.84, hqMode: "attack", parentHqId: redCorps.id });
      createUnit({ faction: "red", ownerId: "red_bot_1", type: "arm",  name: "ТНК(Ч1)", lat: 50.075, lng: 36.81, parentHqId: r1Bn.id, manualOverride: false });
      createUnit({ faction: "red", ownerId: "red_bot_1", type: "mech", name: "МЕХ(Ч1)", lat: 50.065, lng: 36.81, parentHqId: r1Bn.id, manualOverride: false });

      const r2Bn = createUnit({ faction: "red", ownerId: "red_bot_2", type: "hq_bn", name: "ШБ-Південь(Ч)", lat: 49.885, lng: 36.80, hqMode: "attack", parentHqId: redCorps.id });
      createUnit({ faction: "red", ownerId: "red_bot_2", type: "inf",  name: "ПІХ(Ч2)", lat: 49.880, lng: 36.75, parentHqId: r2Bn.id, manualOverride: false });
      createUnit({ faction: "red", ownerId: "red_bot_2", type: "mlrs", name: "ГРАД(Ч2)",lat: 49.890, lng: 36.86, parentHqId: r2Bn.id });

      state.selectedId = pBn.id;
      state.selectedIds = [pBn.id];
    } else {
      m().setView(49.92, 36.64, 9);
      blueCorps = createUnit({ faction: "blue", ownerId: "blue_shared", type: "hq_corps", name: "КСП Корпусу (Спільний)", lat: 49.92, lng: 36.12 });
      redCorps  = createUnit({ faction: "red",  ownerId: "red_shared",  type: "hq_corps", name: "КСП Корпусу(Ч)",          lat: 49.92, lng: 37.05, hqMode: "attack" });

      state.commanders = [
        { id: "blue_player", name: "1-й ШБ (Ви)",   hqName: "1-й ШБ (Ви)",   shortTag: "",   faction: "blue", isPlayer: true,  doctrine: "balanced",     ou: startOu, aiTimer: 4, laneLat: 49.92, allyOrder: null },
        { id: "blue_ally_1", name: "2-й ШБ [Союз]", hqName: "2-й ШБ [Союз]", shortTag: "С1", faction: "blue", isPlayer: false, doctrine: "armor",        ou: startOu, aiTimer: 2, laneLat: 50.07, allyOrder: null },
        { id: "blue_ally_2", name: "3-й ШБ [Союз]", hqName: "3-й ШБ [Союз]", shortTag: "С2", faction: "blue", isPlayer: false, doctrine: "fire_support", ou: startOu, aiTimer: 3, laneLat: 49.70, allyOrder: null },
        { id: "red_bot_1",   name: "ШБ-Північ(Ч)",  hqName: "ШБ-Північ(Ч)",  shortTag: "Ч1", faction: "red",  isPlayer: false, doctrine: "armor",        ou: startOu, aiTimer: 2, laneLat: 50.07, allyOrder: null },
        { id: "red_bot_2",   name: "ШБ-Центр(Ч)",   hqName: "ШБ-Центр(Ч)",   shortTag: "Ч2", faction: "red",  isPlayer: false, doctrine: "defense",      ou: startOu, aiTimer: 3, laneLat: 49.87, allyOrder: null },
        { id: "red_bot_3",   name: "ШБ-Південь(Ч)", hqName: "ШБ-Південь(Ч)", shortTag: "Ч3", faction: "red",  isPlayer: false, doctrine: "fire_support", ou: startOu, aiTimer: 4, laneLat: 49.70, allyOrder: null }
      ];

      // 1-й ШБ (Гравець — Центр)
      const pBn = createUnit({ faction: "blue", ownerId: "blue_player", type: "hq_bn", name: "1-й ШБ (Ви)", lat: 49.95, lng: 36.36, parentHqId: blueCorps.id });
      createUnit({ faction: "blue", ownerId: "blue_player", type: "inf",  name: "1-Піх",  lat: 49.96, lng: 36.42, parentHqId: pBn.id, manualOverride: false });
      createUnit({ faction: "blue", ownerId: "blue_player", type: "mech", name: "1-Мех",  lat: 49.93, lng: 36.42, parentHqId: pBn.id, manualOverride: false });
      createUnit({ faction: "blue", ownerId: "blue_player", type: "art",  name: "1-САУ",  lat: 49.95, lng: 36.30, parentHqId: pBn.id });
      createUnit({ faction: "blue", ownerId: "blue_player", type: "eng",  name: "1-ІНЖ",  lat: 49.94, lng: 36.39, parentHqId: pBn.id, manualOverride: true });

      // 2-й ШБ [Союз] — Північ
      const a1Bn = createUnit({ faction: "blue", ownerId: "blue_ally_1", type: "hq_bn", name: "2-й ШБ [Союз]", lat: 50.075, lng: 36.46, hqMode: "attack", parentHqId: blueCorps.id });
      createUnit({ faction: "blue", ownerId: "blue_ally_1", type: "arm",  name: "ТНК(С1)", lat: 50.075, lng: 36.54, parentHqId: a1Bn.id, manualOverride: false });
      createUnit({ faction: "blue", ownerId: "blue_ally_1", type: "mech", name: "МЕХ(С1)", lat: 50.090, lng: 36.54, parentHqId: a1Bn.id, manualOverride: false });
      createUnit({ faction: "blue", ownerId: "blue_ally_1", type: "rec",  name: "БПЛА(С1)",lat: 50.075, lng: 36.60, parentHqId: a1Bn.id });

      // 3-й ШБ [Союз] — Південь
      const a2Bn = createUnit({ faction: "blue", ownerId: "blue_ally_2", type: "hq_bn", name: "3-й ШБ [Союз]", lat: 49.705, lng: 36.30, hqMode: "attack", parentHqId: blueCorps.id });
      createUnit({ faction: "blue", ownerId: "blue_ally_2", type: "inf",  name: "ПІХ(С2)", lat: 49.700, lng: 36.36, parentHqId: a2Bn.id, manualOverride: false });
      createUnit({ faction: "blue", ownerId: "blue_ally_2", type: "art",  name: "САУ(С2)", lat: 49.710, lng: 36.26, parentHqId: a2Bn.id });
      createUnit({ faction: "blue", ownerId: "blue_ally_2", type: "ad",   name: "ППО(С2)", lat: 49.695, lng: 36.28, parentHqId: a2Bn.id });

      // Ворог 1 (Північ)
      const r1Bn = createUnit({ faction: "red", ownerId: "red_bot_1", type: "hq_bn", name: "ШБ-Північ(Ч)", lat: 50.075, lng: 36.85, hqMode: "attack", parentHqId: redCorps.id });
      createUnit({ faction: "red", ownerId: "red_bot_1", type: "arm",  name: "ТНК(Ч1)", lat: 50.075, lng: 36.81, parentHqId: r1Bn.id, manualOverride: false });
      createUnit({ faction: "red", ownerId: "red_bot_1", type: "mech", name: "МЕХ(Ч1)", lat: 50.065, lng: 36.81, parentHqId: r1Bn.id, manualOverride: false });

      // Ворог 2 (Центр)
      const r2Bn = createUnit({ faction: "red", ownerId: "red_bot_2", type: "hq_bn", name: "ШБ-Центр(Ч)", lat: 49.875, lng: 36.93, hqMode: "attack", parentHqId: redCorps.id });
      createUnit({ faction: "red", ownerId: "red_bot_2", type: "inf",  name: "ПІХ(Ч2)", lat: 49.875, lng: 36.87, parentHqId: r2Bn.id, manualOverride: false });
      createUnit({ faction: "red", ownerId: "red_bot_2", type: "ad",   name: "ППО(Ч2)", lat: 49.885, lng: 36.95, parentHqId: r2Bn.id });

      // Ворог 3 (Південь)
      const r3Bn = createUnit({ faction: "red", ownerId: "red_bot_3", type: "hq_bn", name: "ШБ-Південь(Ч)", lat: 49.695, lng: 36.68, hqMode: "attack", parentHqId: redCorps.id });
      createUnit({ faction: "red", ownerId: "red_bot_3", type: "mech", name: "МЕХ(Ч3)", lat: 49.695, lng: 36.61, parentHqId: r3Bn.id, manualOverride: false });
      createUnit({ faction: "red", ownerId: "red_bot_3", type: "mlrs", name: "ГРАД(Ч3)",lat: 49.705, lng: 36.73, parentHqId: r3Bn.id });

      state.selectedId = pBn.id;
      state.selectedIds = [pBn.id];
    }

    recalcExpectedIncome();
    ui().syncSpeedButtons();
    ui().refreshCoalitionBar();
    ui().updateTopHud();
    ui().refreshRosterList();
    ui().refreshBottomPanels();
    ui().closeMainMenu();
    if (ui().maybeShowOnboarding) ui().maybeShowOnboarding("operation");
    ui().addLog(`Командна битва ${format.toUpperCase()}: фаза планування (пауза). Натисніть «▶ Почати бій» зверху!`, "air");
  }

  function startSandbox() {
    if (window.Taktik.cqbEngine) window.Taktik.cqbEngine.exitCqbMode();
    if (window.Taktik.sandbox) {
      window.Taktik.sandbox.openConstructor(false);
      return;
    }
    clearBattlefield();
    state.mode = "sandbox";
    state.battleFormat = "1v1";
    state.sandboxConfig.editing = true;
    state.commanders = [];
    state.planningPhase = false;
    if (state.speed === 0) state.speed = 1;
    setScenarioNodes("kharkiv");
    if (t()) t().loadTerrainForScenario("kharkiv");
    if (ui().syncSandboxUi) ui().syncSandboxUi();
    recalcExpectedIncome();
    ui().rebuildDeployStrip();
    ui().syncSpeedButtons();
    ui().refreshCoalitionBar();
    ui().updateTopHud();
    ui().closeMainMenu();
  }

  const AUTOSAVE_KEY = "taktik_v85_autosave";

  function exportScenarioData() {
    const view = m().getViewInfo();
    return JSON.stringify({
      version: 2,
      savedAt: Date.now(),
      mode: state.mode === "cqb" ? "operation" : state.mode,
      battleFormat: state.battleFormat,
      isCustomBattle: state.isCustomBattle,
      aiStarted: state.aiStarted,
      planningPhase: state.planningPhase,
      ecoMultiplier: state.ecoMultiplier,
      fogOfWar: state.fogOfWar,
      unlimitedOu: state.unlimitedOu,
      terrainEnabled: state.terrainEnabled,
      winCondition: state.winCondition,
      logisticsBonus: state.logisticsBonus,
      layerKey: state.layerKey,
      ou: { ...state.ou },
      commanders: JSON.parse(JSON.stringify(state.commanders || [])),
      center: view.center,
      zoom: view.zoom,
      sandboxConfig: { ...state.sandboxConfig },
      units: state.units.map((u) => ({
        oldId: u.id,
        faction: u.faction, ownerId: u.ownerId, type: u.type, echelon: u.echelon, name: u.name,
        lat: u.lat, lng: u.lng,
        patrolCenterLat: u.patrolCenterLat, patrolCenterLng: u.patrolCenterLng,
        hp: u.hp, maxHp: u.maxHp, supply: u.supply, suppression: u.suppression, morale: u.morale, vet: u.vet,
        stance: u.stance, roe: u.roe, manualOverride: u.manualOverride,
        fortified: u.fortified, digInTimer: u.digInTimer,
        hqMode: u.hqMode, hqDeployed: u.hqDeployed, hqDeployTimer: u.hqDeployTimer, autoRotate: u.autoRotate,
        adRadarActive: u.adRadarActive,
        parentHqId: u.parentHqId, targetUnitId: u.targetUnitId,
        targetLat: u.targetLat, targetLng: u.targetLng,
        waypoints: Array.isArray(u.waypoints) ? u.waypoints : []
      })),
      activeNodes: JSON.parse(JSON.stringify(state.activeNodes || [])),
      terrain: {
        polygons: (state.terrain && state.terrain.polygons || []).map((p) => ({ type: p.type, name: p.name, pts: p.pts })),
        rivers: (state.terrain && state.terrain.rivers || []).map((r) => ({ name: r.name, widthM: r.widthM, pts: r.pts })),
        bridges: JSON.parse(JSON.stringify((state.terrain && state.terrain.bridges) || []))
      },
      bridges: (state.terrain && state.terrain.bridges) || [],
      paintSeeds: state.paintSeeds,
      killZones: state.killZones,
      phaseLines: state.phaseLines,
      tacticalArrows: state.tacticalArrows,
      obsPosts: state.obsPosts,
      minefields: state.minefields,
      pontoons: state.pontoons
    });
  }

  function importScenarioData(raw, opts) {
    try {
      if (window.Taktik.cqbEngine) window.Taktik.cqbEngine.exitCqbMode();
      const data = JSON.parse(raw);
      clearBattlefield();
      const targetMode = data.mode === "operation" ? "operation" : "sandbox";
      state.mode = targetMode;
      state.battleFormat = data.battleFormat || "1v1";
      state.isCustomBattle = data.isCustomBattle !== undefined ? Boolean(data.isCustomBattle) : (targetMode === "sandbox");
      state.aiStarted = data.aiStarted !== undefined ? Boolean(data.aiStarted) : (targetMode === "operation");
      state.planningPhase = Boolean(data.planningPhase);
      state.ecoMultiplier = data.ecoMultiplier || 1;
      state.fogOfWar = Boolean(data.fogOfWar);
      state.unlimitedOu = Boolean(data.unlimitedOu);
      state.terrainEnabled = data.terrainEnabled !== undefined ? Boolean(data.terrainEnabled) : true;
      state.winCondition = data.winCondition || "standard";
      state.logisticsBonus = data.logisticsBonus || 0;
      if (data.ou) state.ou = { ...data.ou };
      state.commanders = Array.isArray(data.commanders) ? JSON.parse(JSON.stringify(data.commanders)) : [];
      if (data.sandboxConfig) {
        Object.assign(state.sandboxConfig, data.sandboxConfig, {
          editing: targetMode === "sandbox" ? Boolean(data.sandboxConfig.editing) : false,
          placeObject: null
        });
      } else {
        state.sandboxConfig.editing = targetMode === "sandbox";
      }

      if (data.center) {
        m().setView(data.center.lat, data.center.lng, data.zoom || 11);
      }
      if (t()) {
        if (data.terrain && (Array.isArray(data.terrain.polygons) || Array.isArray(data.terrain.rivers))) {
          t().hydrateTerrain(data.terrain, "saved");
        } else if (data.center) {
          t().loadTerrainForFreeOp(data.center.lat, data.center.lng);
        } else {
          t().loadTerrainForScenario("kharkiv");
        }
        if (Array.isArray(data.bridges) && !data.terrain) {
          state.terrain.bridges = data.bridges.map((b) => ({ ...b }));
        }
      }
      if (Array.isArray(data.activeNodes)) {
        state.activeNodes = data.activeNodes.map((n) => ({
          ...n,
          capProgress: n.capProgress !== undefined ? n.capProgress : (n.owner === "blue" ? 100 : n.owner === "red" ? -100 : 0)
        }));
      } else {
        setScenarioNodes("kharkiv");
      }

      const idMap = new Map();
      const restored = [];
      (data.units || []).forEach((su) => {
        const created = createUnit({
          faction: su.faction,
          ownerId: su.ownerId,
          type: su.type,
          echelon: su.echelon,
          name: su.name,
          lat: su.lat,
          lng: su.lng,
          hp: su.hp,
          supply: su.supply,
          vet: su.vet,
          stance: su.stance,
          manualOverride: su.manualOverride,
          hqMode: su.hqMode
        });
        if (su.maxHp) created.maxHp = su.maxHp;
        created.hp = su.hp !== undefined ? Math.min(created.maxHp, su.hp) : created.maxHp;
        if (su.patrolCenterLat !== undefined) created.patrolCenterLat = su.patrolCenterLat;
        if (su.patrolCenterLng !== undefined) created.patrolCenterLng = su.patrolCenterLng;
        created.suppression = su.suppression || 0;
        created.morale = su.morale !== undefined ? su.morale : 100;
        created.roe = su.roe || "free";
        created.fortified = Boolean(su.fortified);
        created.digInTimer = su.digInTimer || 0;
        created.hqDeployed = su.hqDeployed !== undefined ? Boolean(su.hqDeployed) : true;
        created.hqDeployTimer = su.hqDeployTimer || 0;
        created.autoRotate = su.autoRotate !== undefined ? Boolean(su.autoRotate) : true;
        created.adRadarActive = su.adRadarActive !== undefined ? Boolean(su.adRadarActive) : true;
        created.targetLat = su.targetLat !== undefined ? su.targetLat : null;
        created.targetLng = su.targetLng !== undefined ? su.targetLng : null;
        created.waypoints = Array.isArray(su.waypoints) ? su.waypoints.map((wp) => ({ lat: wp.lat, lng: wp.lng })) : [];
        if (su.oldId !== undefined) idMap.set(su.oldId, created);
        restored.push({ created, raw: su });
      });

      restored.forEach(({ created, raw }) => {
        if (raw.parentHqId && idMap.has(raw.parentHqId)) created.parentHqId = idMap.get(raw.parentHqId).id;
        if (raw.targetUnitId && idMap.has(raw.targetUnitId)) created.targetUnitId = idMap.get(raw.targetUnitId).id;
        m().syncUnitVisualState(created);
      });
      linkHierarchy();

      state.paintSeeds = data.paintSeeds || [];
      state.killZones = data.killZones || [];
      state.phaseLines = data.phaseLines || [];
      state.tacticalArrows = data.tacticalArrows || [];
      state.obsPosts = data.obsPosts || [];
      state.minefields = data.minefields || [];
      state.pontoons = (data.pontoons || []).map((pt) => ({ ...pt }));

      state.speed = targetMode === "operation" ? 1 : 0;
      if (state.units.length > 0) {
        const pHq = state.units.find((u) => u.faction === "blue" && cfg.UNIT_DEFS[u.type].isHq) || state.units[0];
        state.selectedId = pHq.id;
        state.selectedIds = [pHq.id];
      }

      if (ui().syncSandboxUi) ui().syncSandboxUi();
      ui().rebuildDeployStrip();
      ui().syncSpeedButtons();
      ui().refreshCoalitionBar();
      recalcExpectedIncome();
      ui().updateTopHud();
      ui().refreshRosterList();
      ui().refreshBottomPanels();
      if (!(opts && opts.silent)) {
        ui().toast(targetMode === "operation" ? "💾 Операцію успішно відновлено" : "Сценарій успішно завантажено");
      }
      return true;
    } catch (err) {
      ui().toast("Помилка формату JSON сценарію");
      return false;
    }
  }

  function saveAutosave() {
    if (state.mode === "cqb" || state.units.length === 0 || state.endgameShown) return false;
    try {
      localStorage.setItem(AUTOSAVE_KEY, exportScenarioData());
      return true;
    } catch (e) {
      return false;
    }
  }

  function hasAutosave() {
    try {
      return Boolean(localStorage.getItem(AUTOSAVE_KEY));
    } catch (e) {
      return false;
    }
  }

  function getAutosaveMeta() {
    try {
      const raw = localStorage.getItem(AUTOSAVE_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      return {
        savedAt: d.savedAt || Date.now(),
        format: d.battleFormat || "1v1",
        unitsCount: (d.units || []).length
      };
    } catch (e) {
      return null;
    }
  }

  function resumeAutosave() {
    try {
      const raw = localStorage.getItem(AUTOSAVE_KEY);
      if (!raw) return false;
      const ok = importScenarioData(raw, { silent: false });
      if (ok) ui().closeMainMenu();
      return ok;
    } catch (e) {
      return false;
    }
  }

  let lastTime = 0;
  let ecoTimer = 0;
  let coalitionUiTimer = 0;
  let autosaveTimer = 0;
  let hadActiveCbMarker = false;

  function gameLoop(now) {
    const rawDt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    const simDt = rawDt * state.speed;
    const moveDt = simDt * cfg.TEMPO_SCALE;

    if (state.mode === "cqb" && window.Taktik.cqbEngine) {
      window.Taktik.cqbEngine.step(simDt, rawDt);
      m().renderCanvas();
      if (window.Taktik.cqbUi) window.Taktik.cqbUi.tickHud(rawDt);
      requestAnimationFrame(gameLoop);
      return;
    }

    if (simDt > 0) {
      opStats.battleSec += simDt;
      if (ai()) ai().stepAllCommanders(simDt);
      else stepEnemyAi(simDt);

      ecoTimer += simDt;
      if (ecoTimer >= cfg.ECONOMY_CONFIG.tickSec) {
        ecoTimer = 0;
        const share = m().computeTerritoryShare();
        if (ai()) {
          ai().tickCommanderEconomy(share);
        } else {
          ["blue", "red"].forEach((fac) => {
            const hasHq = state.units.some((u) => u.faction === fac && cfg.UNIT_DEFS[u.type].isHq);
            if (!hasHq) return;
            const nodeBonus = state.activeNodes.filter((n) => n.owner === fac).length * cfg.ECONOMY_CONFIG.nodeIncome;
            const logBonus = fac === "blue" ? state.logisticsBonus : 0;
            const rawInc = cfg.ECONOMY_CONFIG.baseIncome + Math.round(share[fac] * cfg.ECONOMY_CONFIG.territoryFactor) + nodeBonus + logBonus;
            const inc = Math.round(rawInc * state.ecoMultiplier);
            state.ou[fac] += inc;
            if (fac === "blue") state.lastIncome = inc;
          });
        }
        ui().updateTopHud();
      }

      const hasActiveCbMarker = state.units.some((e) => e.faction === "red" && e.counterBatteryTimer > 0);
      if (state.battleFormat !== "1v1" || hasActiveCbMarker || hadActiveCbMarker) {
        coalitionUiTimer += rawDt;
        if (coalitionUiTimer >= 0.5 || hasActiveCbMarker !== hadActiveCbMarker) {
          coalitionUiTimer = 0;
          hadActiveCbMarker = hasActiveCbMarker;
          ui().refreshCoalitionBar();
        }
      }

      for (const node of state.activeNodes) {
        if (node.capProgress === undefined) {
          node.capProgress = node.owner === "blue" ? 100 : node.owner === "red" ? -100 : 0;
        }
        let bCount = 0;
        let rCount = 0;
        for (const u of state.units) {
          if (!cfg.UNIT_DEFS[u.type].isAir && m().distMeters(u.lat, u.lng, node.lat, node.lng) < 1400) {
            if (u.faction === "blue") bCount++;
            else rCount++;
          }
        }
        if (bCount > rCount) {
          node.capProgress = Math.min(100, node.capProgress + simDt * 25 * Math.min(2, bCount - rCount));
          if (node.capProgress >= 100 && node.owner !== "blue") {
            node.owner = "blue";
            recalcExpectedIncome();
            ui().updateTopHud();
            if (sfx()) sfx().playAlert("good");
            ui().addLog(`${node.name} захоплено (Сині)`, "air");
          }
        } else if (rCount > bCount) {
          node.capProgress = Math.max(-100, node.capProgress - simDt * 25 * Math.min(2, rCount - bCount));
          if (node.capProgress <= -100 && node.owner !== "red") {
            node.owner = "red";
            recalcExpectedIncome();
            ui().updateTopHud();
            if (sfx()) sfx().playAlert("warn");
            ui().addLog(`${node.name} під контролем противника (Червоні)`, "warn");
          }
        }
      }

      autosaveTimer += rawDt;
      if (autosaveTimer >= 20) {
        autosaveTimer = 0;
        saveAutosave();
      }

      state.smokeClouds.forEach((s) => (s.timer -= simDt));
      state.smokeClouds = state.smokeClouds.filter((s) => s.timer > 0);
      state.satScans.forEach((s) => (s.timer -= simDt));
      state.satScans = state.satScans.filter((s) => s.timer > 0);

      for (let i = state.units.length - 1; i >= 0; i--) {
        const u = state.units[i];
        const def = cfg.UNIT_DEFS[u.type];

        u.suppression = Math.max(0, u.suppression - simDt * 2.2);
        u.morale = Math.max(10, Math.min(100, 100 - u.suppression * 0.5 - (1 - u.hp / u.maxHp) * 35));
        if (u.counterBatteryTimer > 0) u.counterBatteryTimer = Math.max(0, u.counterBatteryTimer - simDt);
        if (u.reloadTimer > 0) u.reloadTimer = Math.max(0, u.reloadTimer - simDt);
        if (u.aimTimer > 0) u.aimTimer = Math.max(0, u.aimTimer - simDt);
        if (u.riverWarnTimer > 0) u.riverWarnTimer = Math.max(0, u.riverWarnTimer - simDt);
        if (u.activeRadarBeam) {
          u.activeRadarBeam.timer -= rawDt;
          if (u.activeRadarBeam.timer <= 0) u.activeRadarBeam = null;
        }

        if (u.pontoonBuild) {
          u.pontoonBuild.timer -= simDt;
          if (u.pontoonBuild.timer <= 0) {
            state.pontoons.push({
              lat: u.pontoonBuild.lat,
              lng: u.pontoonBuild.lng,
              name: `Понтон-${state.pontoons.length + 1}`,
              real: true,
              faction: u.faction,
              hp: cfg.ENGINEER_CONFIG.pontoonHp,
              maxHp: cfg.ENGINEER_CONFIG.pontoonHp,
              radiusM: cfg.ENGINEER_CONFIG.pontoonRadiusM
            });
            state.floatingTexts.push({ lat: u.pontoonBuild.lat, lng: u.pontoonBuild.lng, text: "ПОНТОН НАВЕДЕНО", alpha: 2.0, color: "#67e8f9" });
            ui().addLog(`${u.name} навів понтонну переправу!`, "air");
            if (u.faction === "blue") ui().toast(`🌉 ${u.name}: понтонна переправа готова!`);
            u.pontoonBuild = null;
            if (state.selectedId === u.id) ui().refreshBottomPanels();
          }
        }

        const curT = t() ? t().getTerrainAt(u.lat, u.lng) : { type: "field", def: cfg.TERRAIN_DEFS.field };
        u.terrainType = curT.type;

        u.supplyCut = checkSupplyCut(u);

        if (def.isHq && !u.hqDeployed && u.targetLat === null) {
          u.hqDeployTimer -= simDt;
          if (u.hqDeployTimer <= 0) {
            u.hqDeployed = true;
            linkHierarchy();
            if (u.faction === "blue") ui().toast(`${u.name}: 📡 розгорнуто, зв'язок відновлено`);
          }
        }

        u.replenishState = "none";
        if (!u.supplyCut && u.parentHqId) {
          const hq = state.units.find((x) => x.id === u.parentHqId);
          if (hq && m().distMeters(u.lat, u.lng, hq.lat, hq.lng) <= cfg.UNIT_DEFS[hq.type].cmdRadius * 0.95) {
            const needsResupply = u.hp < u.maxHp || u.supply < 99.5;
            const supRate = hq.hqDeployed ? 5.5 : 2.2;
            u.supply = Math.min(100, u.supply + simDt * supRate);
            const dHq = m().distMeters(u.lat, u.lng, hq.lat, hq.lng);
            if (dHq <= 5500) {
              if (needsResupply) u.replenishState = "fast";
              if (u.hp < u.maxHp) {
                const hpRate = hq.hqDeployed ? 6.0 : 3.0;
                u.hp = Math.min(u.maxHp, u.hp + simDt * hpRate);
              }
            } else if (u.targetLat === null && u.suppression < 15) {
              if (needsResupply) u.replenishState = "field";
              if (u.hp < u.maxHp) {
                const fieldRate = hq.hqDeployed ? 2.2 : 1.0;
                u.hp = Math.min(u.maxHp, u.hp + simDt * fieldRate);
              }
            }
          }
        } else if (u.supplyCut) {
          u.supply = Math.max(0, u.supply - simDt * 0.6);
        }

        if (u.rotatingToRear && u.hp >= u.maxHp * 0.95 && u.supply >= 90) {
          u.rotatingToRear = false;
          u.stance = "defend";
          state.floatingTexts.push({ lat: u.lat, lng: u.lng, text: "✅ ГОТОВА", alpha: 1.8, color: "#4ade80" });
          if (u.faction === "blue") {
            ui().toast(`✅ ${u.name}: поповнено і готовий до бою!`);
            ui().addLog(`${u.name}: поповнення завершено`, "air");
          }
        }

        if (u.stance === "defend" && u.targetLat === null && !def.isAir && !def.isHq) {
          let digMult = curT.def.digInSpeedMult;
          if (u.type === "eng") digMult *= 2.0;
          else if (state.units.some((ally) => ally.faction === u.faction && ally.type === "eng" && m().distMeters(u.lat, u.lng, ally.lat, ally.lng) <= cfg.ENGINEER_CONFIG.allyDigInAuraM)) {
            digMult *= 1.5;
          }
          if (digMult > 0) {
            u.digInTimer += simDt * digMult;
            if (u.digInTimer >= 15) u.fortified = true;
          }
        }

        if (!u.manualOverride && !def.isHq && !def.support) {
          if ((u.hp < u.maxHp * 0.35 || u.morale < 22) && u.parentHqId) {
            const hq = state.units.find((x) => x.id === u.parentHqId);
            if (hq && hq.autoRotate && m().distMeters(u.lat, u.lng, hq.lat, hq.lng) > 2500) {
              u.stance = "march";
              u.targetUnitId = null;
              u.targetLat = hq.lat;
              u.targetLng = hq.lng;
            }
          } else if (u.targetLat === null) {
            const foes = state.units.filter((e) => e.faction !== u.faction && canFactionSpotTarget(u.faction, e));
            const hq = state.units.find((x) => x.id === u.parentHqId);
            const aggressive = (hq && hq.hqMode === "attack") || u.faction === "red";
            if (aggressive && foes.length > 0) {
              foes.sort((a, b) => m().distMeters(u.lat, u.lng, a.lat, a.lng) - m().distMeters(u.lat, u.lng, b.lat, b.lng));
              u.stance = "assault";
              u.targetUnitId = foes[0].id;
              u.targetLat = foes[0].lat;
              u.targetLng = foes[0].lng;
            }
          }
        }

        if (u.type === "rec" && u.targetLat === null) {
          u.orbitAngle += moveDt * 0.42;
          let [oLat, oLng] = m().offsetLatLng(u.patrolCenterLat, u.patrolCenterLng, 650, u.orbitAngle);
          for (const hq of state.units) {
            if (cfg.UNIT_DEFS[hq.type].isHq && m().distMeters(oLat, oLng, hq.lat, hq.lng) < 650) {
              [oLat, oLng] = m().offsetLatLng(hq.lat, hq.lng, 680, u.orbitAngle);
            }
          }
          u.lat = oLat;
          u.lng = oLng;
          if (u.marker) u.marker.setLatLng([u.lat, u.lng]);
        }

        if (u.targetUnitId) {
          const tgt = state.units.find((x) => x.id === u.targetUnitId);
          if (!tgt) {
            u.targetUnitId = null;
            u.targetLat = null;
            u.targetLng = null;
          } else {
            u.targetLat = tgt.lat;
            u.targetLng = tgt.lng;
          }
        }

        if (u.targetLat !== null && u.targetLng !== null) {
          const d = m().distMeters(u.lat, u.lng, u.targetLat, u.targetLng);
          const stopDist = u.targetUnitId ? Math.max(450, def.range * 0.85) : 140;

          if (d > stopDist) {
            let spd = def.speed * 14;
            if (u.stance === "march") spd *= 1.25;
            if (u.stance === "assault") spd *= 0.92;
            if (u.suppression > 50) spd *= 0.55;
            if (u.supply <= 5 && !def.isAir && !def.isHq && u.type !== "inf") spd *= 0.3;

            const isInf = t() ? t().isInfantryClass(u.type) : false;
            if (!def.isAir && t()) {
              let tSpeed = isInf ? curT.def.infSpeed : curT.def.vehSpeed;
              if (!isInf && curT.type === "river") tSpeed = 0.25;
              spd *= tSpeed;
            }

            const step = Math.min(d - stopDist, spd * moveDt);
            const ratio = step / d;
            let nLat = u.lat + (u.targetLat - u.lat) * ratio;
            let nLng = u.lng + (u.targetLng - u.lng) * ratio;

            let blocked = false;
            if (!def.isAir && !isInf && t() && t().stepBlockedByRiver(u.lat, u.lng, nLat, nLng)) {
              const assistRadius = u.manualOverride ? 1800 : 10000;
              const crossing = t().findNearestIntactCrossing(u.lat, u.lng, assistRadius);
              if (crossing && m().distMeters(u.lat, u.lng, crossing.lat, crossing.lng) > 120) {
                const cd = m().distMeters(u.lat, u.lng, crossing.lat, crossing.lng);
                const cStep = Math.min(cd, spd * moveDt);
                const cRatio = cStep / (cd || 1);
                nLat = u.lat + (crossing.lat - u.lat) * cRatio;
                nLng = u.lng + (crossing.lng - u.lng) * cRatio;
                if (t().stepBlockedByRiver(u.lat, u.lng, nLat, nLng)) blocked = true;
              } else {
                blocked = true;
              }
            }

            if (blocked) {
              if (u.faction === "blue") {
                u.targetLat = null;
                u.targetLng = null;
                if (u.riverWarnTimer <= 0) {
                  u.riverWarnTimer = 4;
                  state.floatingTexts.push({ lat: u.lat, lng: u.lng, text: "🌊 ПОТРІБЕН МІСТ", alpha: 1.8, color: "#38bdf8" });
                  ui().toast(`🌊 ${u.name}: річка непрохідна для техніки — ведіть через міст або наведіть понтон Інженерами`);
                }
              }
            } else {
              u.lat = nLat;
              u.lng = nLng;
              if (u.type === "rec") {
                u.patrolCenterLat = nLat;
                u.patrolCenterLng = nLng;
              }
              if (u.marker) u.marker.setLatLng([u.lat, u.lng]);
              if (!def.isAir && !def.isHq && u.type !== "inf") u.supply = Math.max(0, u.supply - moveDt * 0.35);

              if (!def.isAir) {
                for (const mf of state.minefields) {
                  if (mf.faction !== u.faction && mf.charges > 0 && m().distMeters(u.lat, u.lng, mf.lat, mf.lng) < mf.radius) {
                    mf.charges--;
                    u.hp -= 28;
                    u.suppression = Math.min(100, u.suppression + 40);
                    state.explosions.push({ lat: u.lat, lng: u.lng, r: 24, alpha: 1, color: "#c89d3c" });
                    ui().addLog(`${u.name} підірвався на мінному полі`, "kill");
                    u.targetLat = null;
                    u.targetLng = null;
                    break;
                  }
                }
              }
            }
          } else if (!u.targetUnitId) {
            if (u.waypoints && u.waypoints.length > 0) {
              const nextWp = u.waypoints.shift();
              u.targetLat = nextWp.lat;
              u.targetLng = nextWp.lng;
            } else {
              u.targetLat = null;
              u.targetLng = null;
            }
          }
        }

        if (!def.isHq && u.type !== "rec") {
          processUnitCombat(u);
        }

        if (u.hp <= 0) {
          state.explosions.push({ lat: u.lat, lng: u.lng, r: 30, alpha: 1, color: "#dc2626" });
          if (sfx()) sfx().playExplosion();
          if (u.faction === "blue") {
            opStats.blueLost++;
          } else {
            opStats.redLost++;
            if (u.lastHitShooterName) {
              opStats.unitKills[u.lastHitShooterName] = (opStats.unitKills[u.lastHitShooterName] || 0) + 1;
            }
          }
          let bountyMsg = "";
          if (state.mode === "operation") {
            const killerFac = u.faction === "blue" ? "red" : "blue";
            const bounty = Math.max(
              cfg.ECONOMY_CONFIG.killBountyMin,
              Math.round(def.cost * cfg.ECONOMY_CONFIG.killBountyRatio * state.ecoMultiplier)
            );
            if (state.battleFormat !== "1v1" && state.commanders.length > 0) {
              const targetCmdId = u.lastHitOwnerId || (killerFac === "blue" ? "blue_player" : "red_bot_1");
              const cmd = state.commanders.find((x) => x.id === targetCmdId)
                || state.commanders.find((x) => x.faction === killerFac);
              if (cmd) {
                if (cmd.isPlayer) {
                  state.ou.blue += bounty;
                  cmd.ou = state.ou.blue;
                  bountyMsg = ` (+${bounty} ОУ)`;
                  state.floatingTexts.push({ lat: u.lat, lng: u.lng, text: `+${bounty} ОУ`, alpha: 1.8, color: "#60a5fa" });
                  ui().updateTopHud();
                } else {
                  cmd.ou += bounty;
                }
              }
            } else {
              state.ou[killerFac] += bounty;
              if (killerFac === "blue") {
                bountyMsg = ` (+${bounty} ОУ)`;
                state.floatingTexts.push({ lat: u.lat, lng: u.lng, text: `+${bounty} ОУ`, alpha: 1.8, color: "#60a5fa" });
                ui().updateTopHud();
              }
            }
          }
          ui().addLog(`Знищено: ${u.name} (${u.faction === "blue" ? "Сині" : "Червоні"})${bountyMsg}`, "kill");
          removeUnit(u);
        } else {
          m().syncUnitVisualState(u);
        }
      }

      // М'яке розведення союзних наземних підрозділів, щоб значки НАТО не накладалися
      for (let i = 0; i < state.units.length; i++) {
        const a = state.units[i];
        const aDef = cfg.UNIT_DEFS[a.type];
        if (aDef.isAir) continue;
        for (let j = i + 1; j < state.units.length; j++) {
          const b = state.units[j];
          if (a.faction !== b.faction || cfg.UNIT_DEFS[b.type].isAir) continue;
          const d = m().distMeters(a.lat, a.lng, b.lat, b.lng);
          if (d >= 280 || d < 1) continue;
          const push = Math.min(70 * simDt, (280 - d) * 0.35);
          const cosLat = Math.cos(((a.lat + b.lat) * 0.5 * Math.PI) / 180) || 1;
          const dLat = (a.lat - b.lat) * 111320;
          const dLng = (a.lng - b.lng) * 111320 * cosLat;
          const ang = Math.atan2(dLng, dLat);
          if (a.type !== "hq_corps") {
            const [naLat, naLng] = m().offsetLatLng(a.lat, a.lng, push, ang);
            const aInf = t() ? t().isInfantryClass(a.type) : true;
            if (aInf || !t() || !t().stepBlockedByRiver(a.lat, a.lng, naLat, naLng)) {
              a.lat = naLat;
              a.lng = naLng;
              if (a.marker) a.marker.setLatLng([a.lat, a.lng]);
            }
          }
          if (b.type !== "hq_corps") {
            const [nbLat, nbLng] = m().offsetLatLng(b.lat, b.lng, push, ang + Math.PI);
            const bInf = t() ? t().isInfantryClass(b.type) : true;
            if (bInf || !t() || !t().stepBlockedByRiver(b.lat, b.lng, nbLat, nbLng)) {
              b.lat = nbLat;
              b.lng = nbLng;
              if (b.marker) b.marker.setLatLng([b.lat, b.lng]);
            }
          }
        }
      }

      for (let i = state.projectiles.length - 1; i >= 0; i--) {
        const p = state.projectiles[i];
        p.progress += moveDt * p.speed;
        p.lat = p.startLat + (p.endLat - p.startLat) * p.progress;
        p.lng = p.startLng + (p.endLng - p.startLng) * p.progress;

        if (p.isRocket || p.kind === "kab") {
          const ad = state.units.find(
            (x) => x.type === "ad" && x.faction !== p.faction && x.roe === "free" && x.supply > cfg.AD_CONFIG.interceptSupplyCost &&
              m().distMeters(x.lat, x.lng, p.lat, p.lng) <= (x.adRadarActive ? cfg.AD_CONFIG.activeRadius : cfg.AD_CONFIG.ambushRadius)
          );
          if (ad && Math.random() < moveDt * cfg.AD_CONFIG.interceptChanceRate) {
            ad.supply = Math.max(0, ad.supply - cfg.AD_CONFIG.interceptSupplyCost);
            triggerAirIntercept(ad, p.lat, p.lng, "ПЕРЕХОПЛЕНО");
            state.projectiles.splice(i, 1);
            continue;
          }
        }

        if (p.progress >= 1) {
          applySplashDamage(p);
          state.projectiles.splice(i, 1);
        }
      }

      for (let i = state.samMissiles.length - 1; i >= 0; i--) {
        state.samMissiles[i].progress += rawDt * 3.5;
        if (state.samMissiles[i].progress >= 1) state.samMissiles.splice(i, 1);
      }

      checkVictoryDefeat();
    }

    state.explosions.forEach((ex) => { ex.alpha -= rawDt * 1.4; ex.r += rawDt * 12; });
    state.explosions = state.explosions.filter((ex) => ex.alpha > 0);
    if (state.shakeTime > 0) state.shakeTime = Math.max(0, state.shakeTime - rawDt);
    state.floatingTexts.forEach((ft) => { ft.alpha -= rawDt * 0.7; });
    state.floatingTexts = state.floatingTexts.filter((ft) => ft.alpha > 0);
    state.allyPings.forEach((pg) => { pg.timer -= rawDt; });
    state.allyPings = state.allyPings.filter((pg) => pg.timer > 0);

    m().renderCanvas();
    if (state.selectedId) ui().refreshSelectedStats();
    requestAnimationFrame(gameLoop);
  }

  function startGameLoop() {
    lastTime = performance.now();
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) saveAutosave();
    });
    window.addEventListener("pagehide", saveAutosave);
    requestAnimationFrame(gameLoop);
  }

  function restartCurrentOperation() {
    if (state.isCustomBattle && window.Taktik.sandbox) {
      window.Taktik.sandbox.openConstructor(true);
      return;
    }
    const ll = opStats.lastLaunch;
    if (ll.kind === "free") {
      if (ll.arg && ll.arg.lat !== undefined) startFreeOperationAt(ll.arg.lat, ll.arg.lng);
      else startFreeOperation();
    } else if (ll.kind === "team") {
      startTeamBattle(ll.arg || "2v2");
    } else {
      startScenario(ll.arg || "kharkiv");
    }
  }

  window.Taktik.combat = {
    isInSmoke,
    isJammedByEw,
    isPlayerControllable,
    getSelectedPlayerUnits,
    setSelection,
    rotateUnitsToRear,
    fireCounterBatteryAt,
    getVisibilityForBlue,
    canFactionSpotTarget,
    linkHierarchy,
    createUnit,
    removeUnit,
    onUnitTap,
    handleMapEmptyClick,
    relocateHq,
    executePendingStrike,
    handleDeployTap,
    deployHqPerimeter,
    launchHqAttack,
    deployFromHq,
    splitUnit,
    mergeUnits,
    spawnProjectile,
    triggerAirIntercept,
    checkSupplyCut,
    processUnitCombat,
    applySplashDamage,
    stepEnemyAi,
    setScenarioNodes,
    buildFreeOperationNodes,
    recalcExpectedIncome,
    checkVictoryDefeat,
    clearBattlefield,
    beginFreeOpLocationPick,
    startFreeOperationAt,
    startFreeOperation,
    startScenario,
    startTeamBattle,
    startSandbox,
    restartCurrentOperation,
    engineerBuildPontoon,
    engineerDemine,
    engineerRepairBridge,
    engineerDestroyBridge,
    engineerLayMines,
    exportScenarioData,
    importScenarioData,
    saveAutosave,
    hasAutosave,
    getAutosaveMeta,
    resumeAutosave,
    startGameLoop
  };
})();
