(function () {
  "use strict";

  window.Taktik = window.Taktik || {};

  const state = window.Taktik.state;
  const cCfg = window.Taktik.cqbConfig;
  const cState = window.Taktik.cqbState;

  function m() { return window.Taktik.map; }
  function ui() { return window.Taktik.ui; }
  function c() { return window.Taktik.combat; }
  function cUi() { return window.Taktik.cqbUi; }
  function sfx() { return window.Taktik.audio; }
  function geo() { return window.Taktik.cqbGeo; }

  const CQB_AUTOSAVE_KEY = "taktik_v85_cqb_autosave";
  let entitySeq = 1;
  let objTimer = 0;
  let ecoTimer = 0;
  let aiTimer = 0;
  let cqbAutosaveTimer = 0;

  function toLocalMeters(lat, lng) {
    const cLat = cState.center.lat;
    const cLng = cState.center.lng;
    const cosLat = Math.cos((cLat * Math.PI) / 180) || 0.6;
    return {
      x: (lng - cLng) * 111320 * cosLat,
      y: (lat - cLat) * 111320
    };
  }

  function fromLocalMeters(x, y) {
    const cLat = cState.center.lat;
    const cLng = cState.center.lng;
    const cosLat = Math.cos((cLat * Math.PI) / 180) || 0.6;
    return [cLat + y / 111320, cLng + x / (111320 * cosLat)];
  }

  function distLocal(ax, ay, bx, by) {
    return Math.hypot(bx - ax, by - ay);
  }

  function findObjectiveAtMeters(x, y, radiusM) {
    const rad = radiusM || 55;
    for (let i = 0; i < cState.objectives.length; i++) {
      const o = cState.objectives[i];
      if (distLocal(x, y, o.cx, o.cy) <= rad) return o;
    }
    return null;
  }

  function findObjectiveAt(lat, lng) {
    const p = toLocalMeters(lat, lng);
    return findObjectiveAtMeters(p.x, p.y, 55);
  }

  function segmentPassesNearPoint(x1, y1, x2, y2, px, py, radius) {
    const vx = x2 - x1;
    const vy = y2 - y1;
    const lenSq = vx * vx + vy * vy;
    if (lenSq < 1) return Math.hypot(px - x1, py - y1) <= radius;
    const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq));
    const cx = x1 + t * vx;
    const cy = y1 + t * vy;
    return Math.hypot(px - cx, py - cy) <= radius;
  }

  function angleDiff(a, b) {
    let d = Math.abs(a - b) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    return d;
  }

  function hasLineOfSight(a, b) {
    if (a.role === "drone" || b.role === "drone") return true;
    if (a.role === "manpads" && b.isAerialDrone) return true;

    for (let i = 0; i < cState.smokes.length; i++) {
      const sm = cState.smokes[i];
      if (segmentPassesNearPoint(a.mx, a.my, b.mx, b.my, sm.mx, sm.my, sm.radius)) {
        return false;
      }
    }

    const rA = cCfg.CQB_ROLES[a.role] || {};
    if (geo() && !rA.indirect) {
      if (geo().segmentBlockedByUrbanBlocks(a.mx, a.my, b.mx, b.my, a.blockId, b.blockId)) {
        return false;
      }
    }
    return true;
  }

  function isSpottedByFaction(target, faction) {
    if (target.faction === faction) return true;
    if (!state.fogOfWar) return true;
    if (target.isAerialDrone) return true;

    const targetRole = cCfg.CQB_ROLES[target.role] || {};
    const stealth = (targetRole.stealth || 1.0) * (target.inCover ? 0.80 : 1.0) * (target.stance === "crouch" ? 0.82 : 1.0);

    for (let i = 0; i < cState.entities.length; i++) {
      const u = cState.entities[i];
      if (u.faction !== faction || u.status !== "alive") continue;
      const r = cCfg.CQB_ROLES[u.role];
      const sight = Math.max(240, (r.range || 180) * 1.2) * stealth;
      if (distLocal(u.mx, u.my, target.mx, target.my) <= sight && hasLineOfSight(u, target)) {
        return true;
      }
    }

    const enemyFac = faction === "blue" ? "red" : "blue";
    if (cState.ewTimers[enemyFac] <= 0) {
      for (let i = 0; i < cState.drones.length; i++) {
        const dr = cState.drones[i];
        if (dr.faction === faction && distLocal(dr.mx, dr.my, target.mx, target.my) <= dr.reconRadius) {
          return true;
        }
      }
    }
    return false;
  }

  function createEntity(opts) {
    const roleDef = cCfg.CQB_ROLES[opts.role];
    const [lat, lng] = opts.lat !== undefined ? [opts.lat, opts.lng] : fromLocalMeters(opts.mx, opts.my);
    const local = opts.mx !== undefined ? { x: opts.mx, y: opts.my } : toLocalMeters(lat, lng);
    const startBlk = (!roleDef.isVehicle && geo()) ? geo().findBlockAtMeters(local.x, local.y) : null;

    const ent = {
      id: `cqb_${entitySeq++}`,
      faction: opts.faction,
      companyId: opts.companyId || `${opts.faction}_player`,
      isPlayerUnit: Boolean(opts.isPlayerUnit),
      platoon: opts.platoon || 1,
      squadId: opts.squadId || `${opts.companyId || opts.faction}_sq`,
      squadName: opts.squadName || "1-1",
      role: opts.role,
      name: opts.name || roleDef.name,
      hp: opts.hp || roleDef.hp,
      maxHp: roleDef.hp,
      suppression: 0,
      status: "alive",
      bleedTimer: 45,
      lat,
      lng,
      mx: local.x,
      my: local.y,
      heading: opts.faction === "blue" ? 0 : Math.PI,
      targetLat: null,
      targetLng: null,
      targetMx: null,
      targetMy: null,
      targetEntityId: null,
      blockId: startBlk ? startBlk.id : null,
      blockName: startBlk ? startBlk.name : "",
      coverLevel: startBlk ? 3 : 0,
      inCover: Boolean(startBlk),
      coverTimer: startBlk ? 1.5 : 0,
      droneRespawnTimer: 0,
      stance: opts.stance || "free",
      roe: opts.roe || "free",
      fireCooldown: Math.random() * 0.5,
      scanCooldown: Math.random() * 0.35,
      deployTimer: 0,
      deployed: !(roleDef.deploySec > 0),
      specialAmmo: roleDef.specialAmmo || 0,
      maxSpecialAmmo: roleDef.specialAmmo || 0,
      trackDamaged: false,
      trackRepairTimer: 0,
      crewAlive: roleDef.crewCount || 0,
      passengers: [],
      embarkedInId: null,
      boardingTargetId: null,
      facingAngle: null,
      sectorLock: false,
      riverWarnCooldown: 0,
      lastHitTime: 0,
      cachedTargetId: null
    };
    cState.entities.push(ent);
    return ent;
  }

  function spawnSquadAt(company, platoon, squadId, squadName, cxM, cyM, roleList, dirSign) {
    const cols = Math.min(4, Math.max(2, Math.ceil(roleList.length / 2)));
    roleList.forEach((role, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      const sx = cxM - dirSign * row * 18 + (Math.random() - 0.5) * 5;
      const sy = cyM + (col - (cols - 1) * 0.5) * 16 + (Math.random() - 0.5) * 5;
      createEntity({
        faction: company.faction,
        companyId: company.id,
        isPlayerUnit: company.isPlayer,
        platoon,
        squadId,
        squadName,
        role,
        mx: sx,
        my: sy
      });
    });
  }

  function getHorizontalBounds() {
    let minX = -350;
    let maxX = 350;
    cState.objectives.forEach((o) => {
      if (o.cx < minX) minX = o.cx;
      if (o.cx > maxX) maxX = o.cx;
    });
    return {
      blueBaseX: Math.min(-520, minX - 240),
      redBaseX: Math.max(520, maxX + 240)
    };
  }

  // Рівно 69 бойових одиниць = 66 піхотинців/спеціалістів + 3 бронемашини (9 членів екіпажу) = 75 бійців
  function spawnCompany(company) {
    const faction = company.faction;
    const dir = faction === "blue" ? 1 : -1;
    const bounds = getHorizontalBounds();
    const baseX = faction === "blue" ? bounds.blueBaseX : bounds.redBaseX;
    const laneY = company.laneY || 0;
    const pfx = company.shortTag ? `${company.shortTag}:` : "";

    const rifleSquadRoles = [
      "rifleman", "rifleman", "rifleman", "rifleman",
      "rifleman", "lmg", "rpg", "rpg"
    ];

    for (let pl = 1; pl <= 3; pl++) {
      const plOffsetY = (2 - pl) * (cState.format === "1v1" ? 265 : 145);
      for (let sq = 1; sq <= 2; sq++) {
        const sqX = baseX + dir * (sq === 1 ? 135 : 30);
        const sqY = laneY + plOffsetY + (sq === 1 ? 52 : -52);
        spawnSquadAt(
          company,
          pl,
          `${company.id}_p${pl}_s${sq}`,
          `${pfx}${pl}-${sq}`,
          sqX,
          sqY,
          rifleSquadRoles,
          dir
        );
      }
    }

    // Взвод 4: Вогнева підтримка + Медевак (5 розрахунків х 2 = 10 ос.)
    const fireTeams = [
      { id: "ags",  name: `${pfx}АГС`,   roles: ["ags", "ags"],         x: baseX + dir * 65,  y: laneY + 145 },
      { id: "atgm", name: `${pfx}ПТРК`,  roles: ["atgm", "atgm"],       x: baseX + dir * 65,  y: laneY - 145 },
      { id: "man",  name: `${pfx}ПЗРК`,  roles: ["manpads", "manpads"], x: baseX - dir * 85,  y: laneY + 115 },
      { id: "mor",  name: `${pfx}МІН82`, roles: ["mortar", "mortar"],   x: baseX - dir * 145, y: laneY - 95 },
      { id: "med",  name: `${pfx}МЕД`,   roles: ["medic", "medic"],     x: baseX - dir * 110, y: laneY + 15 }
    ];
    fireTeams.forEach((ft) => {
      spawnSquadAt(company, 4, `${company.id}_${ft.id}`, ft.name, ft.x, ft.y, ft.roles, dir);
    });

    // Взвод 5: Снайпери + БПЛА/FPV (4 групи х 2 = 8 ос.)
    const specTeams = [
      { id: "snp1", name: `${pfx}СНП-1`,  roles: ["sniper", "sniper"], x: baseX + dir * 185, y: laneY + 205 },
      { id: "snp2", name: `${pfx}СНП-2`,  roles: ["sniper", "sniper"], x: baseX + dir * 185, y: laneY - 205 },
      { id: "dr1",  name: `${pfx}БПЛА-1`, roles: ["drone", "drone"],   x: baseX - dir * 105, y: laneY + 220 },
      { id: "dr2",  name: `${pfx}БПЛА-2`, roles: ["drone", "drone"],   x: baseX - dir * 105, y: laneY - 220 }
    ];
    specTeams.forEach((st) => {
      spawnSquadAt(company, 5, `${company.id}_${st.id}`, st.name, st.x, st.y, st.roles, dir);
    });

    // Взвод 6: Бронетехніка (1 Танк + 2 БМП-2 = 3 машини / 9 членів екіпажу)
    const armorSpecs = [
      { id: "tank1", name: `${pfx}ТАНК`,  role: "tank", x: baseX - dir * 25, y: laneY },
      { id: "ifv1",  name: `${pfx}БМП-1`, role: "ifv",  x: baseX + dir * 95, y: laneY + 230 },
      { id: "ifv2",  name: `${pfx}БМП-2`, role: "ifv",  x: baseX + dir * 95, y: laneY - 230 }
    ];
    armorSpecs.forEach((ar) => {
      createEntity({
        faction,
        companyId: company.id,
        isPlayerUnit: company.isPlayer,
        platoon: 6,
        squadId: `${company.id}_${ar.id}`,
        squadName: ar.name,
        role: ar.role,
        name: ar.name,
        mx: ar.x,
        my: ar.y
      });
    });
  }

  function rebuildDrones() {
    const activeDrones = [];
    ["blue", "red"].forEach((fac) => {
      const ops = cState.entities.filter((e) => e.faction === fac && e.status === "alive" && e.role === "drone");
      const dir = fac === "blue" ? 1 : -1;
      const bySquad = {};
      ops.forEach((op) => {
        if (!bySquad[op.squadId]) bySquad[op.squadId] = [];
        bySquad[op.squadId].push(op);
      });
      Object.keys(bySquad).forEach((sqId) => {
        const list = bySquad[sqId].filter((op) => (op.droneRespawnTimer || 0) <= 0);
        if (list.length === 0) return;
        const avgX = list.reduce((s, u) => s + u.mx, 0) / list.length + dir * 195;
        const avgY = list.reduce((s, u) => s + u.my, 0) / list.length;
        const clampedX = Math.max(-900, Math.min(900, avgX));
        const clampedY = Math.max(-650, Math.min(650, avgY));
        const [dLat, dLng] = fromLocalMeters(clampedX, clampedY);
        activeDrones.push({
          id: `dr_${sqId}`,
          faction: fac,
          operatorSquadId: sqId,
          mx: clampedX,
          my: clampedY,
          lat: dLat,
          lng: dLng,
          reconRadius: cCfg.CQB_ROLES.drone.reconRadius || 360,
          isAerialDrone: true,
          hp: 40
        });
      });
    });
    cState.drones = activeDrones;
  }

  function issueMoveOrder(ids, lat, lng, targetObjective, facingAngle) {
    const selected = cState.entities.filter((e) =>
      ids.includes(e.id) && e.status === "alive" && e.companyId === "blue_player"
    );
    if (selected.length === 0) return "none";

    const pt = toLocalMeters(lat, lng);
    const infantry = selected.filter((e) => !cCfg.CQB_ROLES[e.role].isVehicle);
    const vehicles = selected.filter((e) => cCfg.CQB_ROLES[e.role].isVehicle);
    const hasFace = facingAngle !== undefined && facingAngle !== null;

    if (cState.planningPhase && state.speed === 0) {
      let minEnemyDist = Infinity;
      for (let i = 0; i < cState.entities.length; i++) {
        const re = cState.entities[i];
        if (re.faction === "red" && re.status === "alive") {
          const d = distLocal(pt.x, pt.y, re.mx, re.my);
          if (d < minEnemyDist) minEnemyDist = d;
        }
      }
      if (minEnemyDist >= 140) {
        const planInf = targetObjective ? 10 : 12.5;
        const pCols = Math.max(1, Math.ceil(Math.sqrt(infantry.length)));
        infantry.forEach((u, idx) => {
          const r = Math.floor(idx / pCols);
          const cIdx = idx % pCols;
          const wx = pt.x + (cIdx - (pCols - 1) * 0.5) * planInf;
          const wy = pt.y + (r - (Math.ceil(infantry.length / pCols) - 1) * 0.5) * planInf;
          const [tLat, tLng] = fromLocalMeters(wx, wy);
          const blk = geo() ? geo().findBlockAtMeters(wx, wy) : null;
          u.boardingTargetId = null;
          u.mx = wx;
          u.my = wy;
          u.lat = tLat;
          u.lng = tLng;
          u.targetMx = null;
          u.targetMy = null;
          u.targetLat = null;
          u.targetLng = null;
          u.targetEntityId = null;
          u.blockId = blk ? blk.id : null;
          u.blockName = blk ? blk.name : "";
          u.inCover = Boolean(blk);
          u.coverLevel = blk ? 3 : 0;
          u.facingAngle = hasFace ? facingAngle : null;
          u.sectorLock = hasFace;
          if (hasFace) u.heading = facingAngle;
        });
        vehicles.forEach((v, idx) => {
          const wx = pt.x + (idx - (vehicles.length - 1) * 0.5) * 28;
          const wy = pt.y + (idx % 2) * 18;
          const [tLat, tLng] = fromLocalMeters(wx, wy);
          v.mx = wx;
          v.my = wy;
          v.lat = tLat;
          v.lng = tLng;
          v.targetMx = null;
          v.targetMy = null;
          v.targetLat = null;
          v.targetLng = null;
          v.targetEntityId = null;
          v.facingAngle = hasFace ? facingAngle : null;
          v.sectorLock = hasFace;
          if (hasFace) v.heading = facingAngle;
        });
        rebuildDrones();
        if (sfx()) sfx().playRadioOrder();
        return "repositioned";
      }
    }

    const spacingInf = targetObjective ? 7.5 : 10.5;
    const cols = Math.max(1, Math.ceil(Math.sqrt(infantry.length)));

    infantry.forEach((u, idx) => {
      const r = Math.floor(idx / cols);
      const cIdx = idx % cols;
      const wx = pt.x + (cIdx - (cols - 1) * 0.5) * spacingInf;
      const wy = pt.y + (r - (Math.ceil(infantry.length / cols) - 1) * 0.5) * spacingInf;
      const [tLat, tLng] = fromLocalMeters(wx, wy);
      u.boardingTargetId = null;
      u.targetMx = wx;
      u.targetMy = wy;
      u.targetLat = tLat;
      u.targetLng = tLng;
      u.targetEntityId = null;
      u.facingAngle = hasFace ? facingAngle : null;
      u.sectorLock = hasFace;
      if (cCfg.CQB_ROLES[u.role].deploySec) {
        u.deployed = false;
        u.deployTimer = cCfg.CQB_ROLES[u.role].deploySec;
      }
    });

    vehicles.forEach((v, idx) => {
      const wx = pt.x + (idx - (vehicles.length - 1) * 0.5) * 24;
      const wy = pt.y + (idx % 2) * 16;
      const [tLat, tLng] = fromLocalMeters(wx, wy);
      v.targetMx = wx;
      v.targetMy = wy;
      v.targetLat = tLat;
      v.targetLng = tLng;
      v.targetEntityId = null;
      v.facingAngle = hasFace ? facingAngle : null;
      v.sectorLock = hasFace;
    });
    if (sfx()) sfx().playRadioOrder();
    return cState.planningPhase ? "planned" : "move";
  }

  function setSelectedFacing(lat, lng) {
    const pt = toLocalMeters(lat, lng);
    let count = 0;
    cState.entities.forEach((u) => {
      if (!cState.selectedIds.has(u.id) || u.status !== "alive" || u.companyId !== "blue_player") return;
      const ang = Math.atan2(pt.y - u.my, pt.x - u.mx);
      u.facingAngle = ang;
      u.heading = ang;
      u.sectorLock = true;
      count++;
    });
    if (count > 0 && sfx()) sfx().playRadioOrder();
    return count;
  }

  function embarkUnitsIntoIfv(ids, ifv) {
    if (!ifv || ifv.role !== "ifv" || ifv.status !== "alive") return 0;
    const cap = (cCfg.CQB_ROLES.ifv.maxPassengers || 8) - ifv.passengers.length;
    if (cap <= 0) {
      ui().toast(`${ifv.name}: десантний відсік заповнено (8/8)`);
      return 0;
    }
    const inf = cState.entities.filter((e) =>
      ids.includes(e.id) && e.companyId === "blue_player" && e.status === "alive" && !cCfg.CQB_ROLES[e.role].isVehicle
    ).slice(0, cap);
    if (inf.length === 0) return 0;

    inf.forEach((u) => {
      u.boardingTargetId = ifv.id;
      u.targetMx = ifv.mx;
      u.targetMy = ifv.my;
      u.targetLat = ifv.lat;
      u.targetLng = ifv.lng;
      u.targetEntityId = null;
      u.facingAngle = null;
      u.sectorLock = false;
    });
    if (sfx()) sfx().playRadioOrder();
    return inf.length;
  }

  function embarkSelectedIntoNearestIfv() {
    const ids = Array.from(cState.selectedIds);
    const selInf = cState.entities.filter((e) =>
      ids.includes(e.id) && e.companyId === "blue_player" && e.status === "alive" && !cCfg.CQB_ROLES[e.role].isVehicle
    );
    if (selInf.length === 0) {
      ui().toast("Спочатку виділіть піхоту для посадки в БМП-2");
      return 0;
    }
    const avgX = selInf.reduce((s, u) => s + u.mx, 0) / selInf.length;
    const avgY = selInf.reduce((s, u) => s + u.my, 0) / selInf.length;
    const ifvs = cState.entities.filter((e) =>
      e.companyId === "blue_player" && e.status === "alive" && e.role === "ifv" && e.passengers.length < (cCfg.CQB_ROLES.ifv.maxPassengers || 8)
    );
    if (ifvs.length === 0) {
      ui().toast("Немає вільної БМП-2 поруч");
      return 0;
    }
    ifvs.sort((a, b) => distLocal(avgX, avgY, a.mx, a.my) - distLocal(avgX, avgY, b.mx, b.my));
    const count = embarkUnitsIntoIfv(ids, ifvs[0]);
    if (count > 0) ui().toast(`🚐 Десант (${count} ос.) біжить до ${ifvs[0].name}`);
    return count;
  }

  function disembarkFromIfv(ifv, selectDisembarked) {
    if (!ifv || !ifv.passengers || ifv.passengers.length === 0) return 0;
    const backAng = ifv.heading + Math.PI;
    let out = 0;
    const total = ifv.passengers.length;
    ifv.passengers.forEach((pid, idx) => {
      const p = cState.entities.find((x) => x.id === pid);
      if (!p) return;
      const spreadAng = backAng + (idx - (total - 1) * 0.5) * 0.42;
      const mx = ifv.mx + Math.cos(spreadAng) * 14;
      const my = ifv.my + Math.sin(spreadAng) * 14;
      const [lat, lng] = fromLocalMeters(mx, my);
      p.status = "alive";
      p.embarkedInId = null;
      p.boardingTargetId = null;
      p.mx = mx;
      p.my = my;
      p.lat = lat;
      p.lng = lng;
      p.targetMx = null;
      p.targetMy = null;
      p.targetLat = null;
      p.targetLng = null;
      if (selectDisembarked) cState.selectedIds.add(p.id);
      out++;
    });
    ifv.passengers = [];
    return out;
  }

  function disembarkSelectedIfvs() {
    let ifvs = cState.entities.filter((e) =>
      cState.selectedIds.has(e.id) && e.companyId === "blue_player" && e.status === "alive" && e.role === "ifv" && e.passengers.length > 0
    );
    if (ifvs.length === 0) {
      ifvs = cState.entities.filter((e) =>
        e.companyId === "blue_player" && e.status === "alive" && e.role === "ifv" && e.passengers.length > 0
      );
    }
    if (ifvs.length === 0) {
      ui().toast("Немає десанту всередині БМП-2");
      return 0;
    }
    cState.selectedIds.clear();
    let totalOut = 0;
    ifvs.forEach((v) => {
      totalOut += disembarkFromIfv(v, true);
    });
    if (totalOut > 0 && sfx()) sfx().playRadioOrder();
    ui().toast(`🏃 Висаджено десант (${totalOut} ос.)`);
    if (cUi()) cUi().refreshCqbUi();
    return totalOut;
  }

  function issueAttackOrder(ids, targetEntity) {
    if (!targetEntity) return;
    if (sfx()) sfx().playRadioOrder();
    cState.entities.forEach((u) => {
      if (!ids.includes(u.id) || u.status !== "alive" || u.companyId !== "blue_player") return;
      u.targetEntityId = targetEntity.id;
      const r = cCfg.CQB_ROLES[u.role];
      const d = distLocal(u.mx, u.my, targetEntity.mx, targetEntity.my);
      if (d > r.range * 0.85 || !hasLineOfSight(u, targetEntity)) {
        const ang = Math.atan2(targetEntity.my - u.my, targetEntity.mx - u.mx);
        const stepM = Math.max(20, d - r.range * 0.72);
        const wx = u.mx + Math.cos(ang) * stepM;
        const wy = u.my + Math.sin(ang) * stepM;
        const [tLat, tLng] = fromLocalMeters(wx, wy);
        u.targetMx = wx;
        u.targetMy = wy;
        u.targetLat = tLat;
        u.targetLng = tLng;
      } else {
        u.targetMx = null;
        u.targetMy = null;
        u.targetLat = null;
        u.targetLng = null;
      }
    });
  }

  function setSelectedStance(stance) {
    cState.entities.forEach((u) => {
      if (!cState.selectedIds.has(u.id) || u.status !== "alive" || u.companyId !== "blue_player") return;
      if (stance === "stop") {
        u.targetLat = null;
        u.targetLng = null;
        u.targetMx = null;
        u.targetMy = null;
        u.targetEntityId = null;
      } else if (stance === "roe_toggle") {
        u.roe = u.roe === "free" ? "hold" : "free";
      } else {
        u.stance = stance;
      }
    });
  }

  function issueAllyCqbPing(kind, lat, lng) {
    if (sfx()) sfx().playRadioOrder();
    const pt = toLocalMeters(lat, lng);
    const labelMap = {
      attack: "ШТУРМ",
      defend: "ТРИМАТИ",
      support: "АРТА/ДИМ"
    };
    cState.allyPings.push({
      kind,
      lat,
      lng,
      mx: pt.x,
      my: pt.y,
      label: labelMap[kind] || "НАКАЗ",
      timer: 18
    });

    const allies = cState.companies.filter((comp) => comp.faction === "blue" && !comp.isPlayer);
    if (allies.length === 0) {
      ui().toast("Немає союзних рот ШІ");
      return;
    }

    let bestAlly = allies[0];
    let bestD = Infinity;
    allies.forEach((comp) => {
      const units = cState.entities.filter((e) => e.companyId === comp.id && e.status === "alive");
      if (units.length === 0) return;
      const d = distLocal(units[0].mx, units[0].my, pt.x, pt.y);
      if (d < bestD) {
        bestD = d;
        bestAlly = comp;
      }
    });

    bestAlly.orderPing = { kind, mx: pt.x, my: pt.y, lat, lng, timer: 26 };

    if (kind === "support" && bestAlly.supportPoints >= 30) {
      if (Math.random() < 0.5 && bestAlly.supportPoints >= 55) {
        bestAlly.supportPoints -= 55;
        for (let i = 0; i < 5; i++) {
          cState.scheduledStrikes.push({
            delay: 4.0 + i * 0.5,
            kind: "arty120",
            faction: "blue",
            mx: pt.x + (Math.random() - 0.5) * 55,
            my: pt.y + (Math.random() - 0.5) * 55
          });
        }
        ui().toast(`💥 ${bestAlly.name}: викликає 120мм наліт у точку!`);
      } else {
        bestAlly.supportPoints -= 25;
        for (let i = 0; i < 3; i++) {
          const smX = pt.x + (i - 1) * 32;
          const smY = pt.y + (Math.random() - 0.5) * 20;
          const [sLat, sLng] = fromLocalMeters(smX, smY);
          cState.smokes.push({ lat: sLat, lng: sLng, mx: smX, my: smY, radius: 52, timer: 24 });
        }
        ui().toast(`💨 ${bestAlly.name}: ставить димову завісу!`);
      }
    } else {
      ui().toast(`📡 ${bestAlly.name}: прийняла наказ «${labelMap[kind]}»`);
    }
  }

  function computeDirectionalArmor(target, attackerMx, attackerMy) {
    const r = cCfg.CQB_ROLES[target.role];
    const incomingAngle = Math.atan2(attackerMy - target.my, attackerMx - target.mx);
    let diff = Math.abs(incomingAngle - target.heading) % (Math.PI * 2);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    const deg = (diff * 180) / Math.PI;
    if (deg < 52) return { sector: "ЛОБ", armor: r.armorFront };
    if (deg <= 128) return { sector: "БОРТ", armor: r.armorSide };
    return { sector: "КОРМА", armor: r.armorRear };
  }

  function applyEntityDamage(target, rawDmg, ap, suppressAmt, attackerFaction, attackerMx, attackerMy, isIndirect, attackerSquadName) {
    if (!target || target.status !== "alive") return;
    const tRole = cCfg.CQB_ROLES[target.role];

    let dmg = rawDmg;
    if (tRole.isVehicle) {
      const hit = computeDirectionalArmor(target, attackerMx, attackerMy);
      if ((ap || 2) < hit.armor * 0.65) {
        dmg = Math.max(1, Math.round(rawDmg * 0.04));
        if (sfx()) sfx().playRicochet();
        cState.floatingTexts.push({ lat: target.lat, lng: target.lng, text: `РИКОШЕТ (${hit.sector})`, alpha: 1.3, color: "#cbd5e1" });
      } else if (hit.sector !== "ЛОБ" && Math.random() < 0.28 && !target.trackDamaged) {
        target.trackDamaged = true;
        target.trackRepairTimer = 18;
        cState.floatingTexts.push({ lat: target.lat, lng: target.lng, text: "ГУСЕНИЦЯ ЗБИТА!", alpha: 1.8, color: "#f59e0b" });
      }
    } else {
      const lv = target.coverLevel || 0;
      if (lv === 3) dmg *= isIndirect ? 0.62 : 0.35;
      else if (lv === 2) dmg *= isIndirect ? 0.70 : 0.50;
      else if (lv === 1) dmg *= isIndirect ? 0.85 : 0.75;
      if (geo()) {
        const rvHit = geo().isPointOnRiverMeters(target.mx, target.my);
        if (rvHit.onRiver && !rvHit.onBridge) dmg *= 1.35;
      }
    }

    target.hp -= dmg * (attackerFaction === "red" && window.Taktik.config.getDifficultyDef ? window.Taktik.config.getDifficultyDef().enemyDmgMult : 1.0);
    if (target.companyId === "blue_player") {
      target.lastHitTime = performance.now() / 1000;
    }
    const supMult = target.inCover ? 0.60 : 1.0;
    target.suppression = Math.min(100, target.suppression + (suppressAmt || 8) * supMult);

    if (target.hp <= 0) {
      if (attackerFaction === "blue" && attackerSquadName) {
        cState.squadKills[attackerSquadName] = (cState.squadKills[attackerSquadName] || 0) + 1;
      }
      if (tRole.isVehicle) {
        target.hp = 0;
        target.status = "kia";
        if (sfx()) sfx().playExplosion();
        if (target.faction === "red") cState.enemyVehDestroyed++;
        if (target.role === "ifv" && target.passengers && target.passengers.length > 0) {
          target.passengers.forEach((pid) => {
            const p = cState.entities.find((x) => x.id === pid);
            if (p) {
              p.hp = Math.round(p.maxHp * 0.55);
              p.suppression = 75;
            }
          });
          disembarkFromIfv(target, false);
          cState.floatingTexts.push({ lat: target.lat, lng: target.lng, text: "ДЕСАНТ ЕВАКУЙОВАНО!", alpha: 1.8, color: "#fbbf24" });
        }
        cState.wrecks.push({
          lat: target.lat,
          lng: target.lng,
          role: target.role,
          heading: target.heading,
          smokePhase: Math.random() * 6.28
        });
        cState.shakeTime = Math.max(cState.shakeTime || 0, 0.25);
        cState.shakeIntensity = Math.max(cState.shakeIntensity || 0, 4);
        cState.explosions.push({ lat: target.lat, lng: target.lng, r: 28, alpha: 1, color: "#f97316" });
        cState.floatingTexts.push({ lat: target.lat, lng: target.lng, text: `${target.name} ПІДБИТО!`, alpha: 2.2, color: "#f87171" });
        const survivors = Math.max(1, Math.floor(Math.random() * 3) + 1);
        for (let i = 0; i < survivors; i++) {
          createEntity({
            faction: target.faction,
            companyId: target.companyId,
            isPlayerUnit: target.isPlayerUnit,
            platoon: target.platoon,
            squadId: `${target.squadId}_crew`,
            squadName: `Екіп ${target.squadName}`,
            role: "crew",
            mx: target.mx + (Math.random() - 0.5) * 18,
            my: target.my + (Math.random() - 0.5) * 18
          });
        }
        cState.supportPoints[attackerFaction] += 35;
        if (target.companyId === "blue_player") cState.casualties.blueKia += Math.max(0, 3 - survivors);
        else if (target.faction === "red") cState.casualties.redKia += Math.max(0, 3 - survivors);
      } else if (Math.random() < 0.42) {
        target.hp = 18;
        target.status = "wounded";
        target.bleedTimer = 45;
        target.targetLat = null;
        target.targetLng = null;
        if (target.companyId === "blue_player") cState.casualties.blueWia++;
        else if (target.faction === "red") cState.casualties.redWia++;
      } else {
        target.hp = 0;
        target.status = "kia";
        if (target.companyId === "blue_player") cState.casualties.blueKia++;
        else if (target.faction === "red") cState.casualties.redKia++;
        cState.supportPoints[attackerFaction] += 4;
      }
      cState.selectedIds.delete(target.id);
    }
  }

  function applySplashAt(mx, my, radius, rawDmg, ap, suppressAmt, attackerFaction, isIndirect, attackerSquadName) {
    for (let i = 0; i < cState.entities.length; i++) {
      const e = cState.entities[i];
      if (e.status !== "alive") continue;
      const d = distLocal(mx, my, e.mx, e.my);
      if (d <= radius) {
        const falloff = 1 - (d / radius) * 0.55;
        applyEntityDamage(e, rawDmg * falloff, ap, suppressAmt * falloff, attackerFaction, mx, my, isIndirect, attackerSquadName);
      }
    }
  }

  function findBestTargetForEntity(u) {
    const r = cCfg.CQB_ROLES[u.role];
    const enemyFac = u.faction === "blue" ? "red" : "blue";

    if (r.antiAir) {
      for (let i = 0; i < cState.drones.length; i++) {
        const dr = cState.drones[i];
        if (dr.faction === enemyFac && distLocal(u.mx, u.my, dr.mx, dr.my) <= r.range) {
          return dr;
        }
      }
      return null;
    }

    if (u.targetEntityId) {
      const explicit = cState.entities.find((e) => e.id === u.targetEntityId && e.status === "alive");
      if (explicit) {
        const d = distLocal(u.mx, u.my, explicit.mx, explicit.my);
        if (d <= r.range && (r.indirect || hasLineOfSight(u, explicit))) {
          return explicit;
        }
      }
    }

    let best = null;
    let bestScore = -1;
    for (let i = 0; i < cState.entities.length; i++) {
      const e = cState.entities[i];
      if (e.faction !== enemyFac || e.status !== "alive") continue;
      const d = distLocal(u.mx, u.my, e.mx, e.my);
      if (d > r.range || (r.minRange && d < r.minRange)) continue;

      const visible = r.indirect ? isSpottedByFaction(e, u.faction) : hasLineOfSight(u, e);
      if (!visible) continue;

      const er = cCfg.CQB_ROLES[e.role];
      let score = 500 - d;
      if (r.antiArmor && er.isVehicle) score += 600;
      if (r.priorityRoles && r.priorityRoles.includes(e.role)) score += 350;
      if (u.role === "tank" && er.isVehicle && u.specialAmmo > 0) score += 450;
      if (u.sectorLock && u.facingAngle !== null) {
        const tgtAng = Math.atan2(e.my - u.my, e.mx - u.mx);
        if (angleDiff(tgtAng, u.facingAngle) <= 0.84) score += 400;
      }
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  function fireEntityWeapon(u, target) {
    const r = cCfg.CQB_ROLES[u.role];
    const isSuppressed = u.suppression >= 60;
    u.fireCooldown = r.fireRate * (isSuppressed ? 2.1 : 1.0);
    const shotAng = Math.atan2(target.my - u.my, target.mx - u.mx);
    if (!(r.isVehicle && u.sectorLock && u.facingAngle !== null)) {
      u.heading = shotAng;
    }

    if (target.isAerialDrone) {
      if (u.specialAmmo <= 0) return;
      u.specialAmmo--;
      cState.tracers.push({
        x1: u.lat, y1: u.lng, x2: target.lat, y2: target.lng,
        color: "#facc15", width: 2.4, alpha: 1
      });
      cState.explosions.push({ lat: target.lat, lng: target.lng, r: 18, alpha: 1, color: "#facc15" });
      if (sfx()) sfx().playExplosion();
      cState.entities.forEach((op) => {
        if (op.squadId === target.operatorSquadId && op.status === "alive") {
          op.droneRespawnTimer = 30;
          op.fireCooldown = 30;
        }
      });
      cState.drones = cState.drones.filter((d) => d.id !== target.id);
      cState.floatingTexts.push({ lat: target.lat, lng: target.lng, text: "ДРОН ЗБИТО ПЗРК! (30с)", alpha: 1.8, color: "#fde047" });
      return;
    }

    const tRole = cCfg.CQB_ROLES[target.role] || {};
    let dmg = r.dmg || r.dmgHe || 14;
    let ap = r.ap || 2;
    let color = u.faction === "blue" ? (u.isPlayerUnit ? "#60a5fa" : "#2dd4bf") : "#fb923c";
    let width = 1.4;

    if (r.isVehicle) {
      const useAp = tRole.isVehicle && u.specialAmmo > 0;
      if (useAp) {
        u.specialAmmo--;
        dmg = r.dmgAp;
        ap = r.ap;
      } else {
        dmg = r.dmgHe;
        ap = 18;
      }
      color = u.faction === "blue" ? (u.isPlayerUnit ? "#38bdf8" : "#5eead4") : "#f97316";
      width = u.role === "tank" ? 3.2 : 2.1;
      if (sfx()) {
        if (u.role === "tank") sfx().playCannon();
        else sfx().playMg();
      }
    } else if (u.role === "atgm" || u.role === "rpg" || u.role === "drone") {
      if (u.specialAmmo <= 0) return;
      u.specialAmmo--;
      color = "#fde047";
      width = 2.6;
      if (sfx()) sfx().playRocket();
    } else if (u.role === "mortar") {
      if (u.specialAmmo <= 0) return;
      u.specialAmmo--;
      if (sfx()) sfx().playRocket();
      cState.shells.push({
        startLat: u.lat, startLng: u.lng,
        mx: target.mx + (Math.random() - 0.5) * 18,
        my: target.my + (Math.random() - 0.5) * 18,
        progress: 0, speed: 0.45,
        dmg: r.dmg, ap: r.ap, splash: r.splash || 24,
        suppress: r.suppress || 45, faction: u.faction,
        squadName: u.companyId === "blue_player" ? u.squadName : null
      });
      return;
    } else if (sfx()) {
      if (u.role === "lmg" || u.role === "ags") sfx().playMg();
      else sfx().playRifle();
    }

    if (isSuppressed) dmg *= 0.45;
    let supBonus = 1.0;
    if (u.sectorLock && u.facingAngle !== null && angleDiff(shotAng, u.facingAngle) <= 0.84) {
      dmg *= 1.25;
      supBonus = 1.3;
    }
    if (u.role === "drone" && cState.ewTimers[target.faction] > 0) {
      cState.floatingTexts.push({ lat: target.lat, lng: target.lng, text: "FPV ПОДАВЛЕНО РЕБ", alpha: 1.4, color: "#a855f7" });
      return;
    }

    cState.tracers.push({
      x1: u.lat, y1: u.lng, x2: target.lat, y2: target.lng,
      color, width, alpha: 1
    });

    const sqOwner = u.companyId === "blue_player" ? u.squadName : null;
    if (r.splash) {
      cState.explosions.push({ lat: target.lat, lng: target.lng, r: r.splash * 0.9, alpha: 1, color: "#f59e0b" });
      applySplashAt(target.mx, target.my, r.splash, dmg, ap, (r.suppress || 20) * supBonus, u.faction, Boolean(r.indirect), sqOwner);
    } else {
      applyEntityDamage(target, dmg, ap, (r.suppress || 10) * supBonus, u.faction, u.mx, u.my, false, sqOwner);
    }
  }

  function executeSupport(kind, lat, lng) {
    const act = cCfg.CQB_SUPPORT_ACTIONS[kind];
    if (!act) return;
    if (!cState.unlimitedOp && cState.supportPoints.blue < act.cost) {
      ui().toast(`Потрібно ${act.cost} ОП підтримки`);
      return;
    }
    if (!cState.unlimitedOp) cState.supportPoints.blue -= act.cost;

    const pComp = cState.companies.find((x) => x.id === "blue_player") || {
      id: "blue_player", faction: "blue", isPlayer: true, shortTag: "", laneY: 0
    };

    if (kind === "arty120") {
      const pt = toLocalMeters(lat, lng);
      for (let i = 0; i < act.shells; i++) {
        cState.scheduledStrikes.push({
          delay: act.delaySec + i * 0.55,
          kind: "arty120",
          faction: "blue",
          mx: pt.x + (Math.random() - 0.5) * act.radius * 1.4,
          my: pt.y + (Math.random() - 0.5) * act.radius * 1.4
        });
      }
      cState.floatingTexts.push({ lat, lng, text: "120мм НАЛІТ ЧЕРЕЗ 4.5с", alpha: 2.2, color: "#f87171" });
      ui().toast("💥 Замовлено 120мм мінометний наліт (4.5с)");
    } else if (kind === "smoke") {
      const pt = toLocalMeters(lat, lng);
      for (let i = 0; i < act.clouds; i++) {
        const smX = pt.x + (i - 1) * 32;
        const smY = pt.y + (Math.random() - 0.5) * 24;
        const [sLat, sLng] = fromLocalMeters(smX, smY);
        cState.smokes.push({ lat: sLat, lng: sLng, mx: smX, my: smY, radius: act.radius, timer: act.duration });
      }
      ui().toast("💨 Поставлено димову завісу (блокує прямий огляд)");
    } else if (kind === "ew") {
      cState.ewTimers.blue = act.duration;
      ui().toast("📡 Увімкнено РЕБ на 25с (глушить ворожі FPV/дрони)");
    } else if (kind === "resupply") {
      cState.entities.forEach((u) => {
        if (u.companyId === "blue_player" && u.status === "alive") {
          u.specialAmmo = u.maxSpecialAmmo;
        }
      });
      ui().toast("📦 БК РПГ/ПТРК/ПЗРК/Танків роти поповнено до 100%");
    } else if (kind === "medevac") {
      const entryX = getHorizontalBounds().blueBaseX;
      let stabilized = 0;
      cState.entities.forEach((u) => {
        if (u.companyId === "blue_player" && u.status === "wounded") {
          u.status = "alive";
          u.hp = Math.round(u.maxHp * 0.65);
          stabilized++;
          cState.woundedSaved++;
          cState.floatingTexts.push({ lat: u.lat, lng: u.lng, text: "МЕДЕВАК +65%", alpha: 1.5, color: "#4ade80" });
        }
      });
      spawnSquadAt(pComp, 4, `blue_medevac_${Date.now()}`, "Медевак", entryX, (Math.random() - 0.5) * 80, ["medic", "medic"], 1);
      ui().toast(`🚑 Медевак: стабілізовано поранених (${stabilized}) + прибули 2 санітари!`);
    } else if (kind === "reinf_squad") {
      const entryX = getHorizontalBounds().blueBaseX;
      spawnSquadAt(pComp, 1, `blue_reinf_${Date.now()}`, "Резерв", entryX, (Math.random() - 0.5) * 140, [
        "rifleman", "rifleman", "rifleman", "rifleman", "rifleman", "lmg", "rpg", "rpg"
      ], 1);
      ui().toast("🪖 Прибуло свіже штурмове відділення (8 бійців)!");
    } else if (kind === "reinf_spec") {
      const entryX = getHorizontalBounds().blueBaseX + 10;
      const yOff = (Math.random() - 0.5) * 120;
      spawnSquadAt(pComp, 4, `blue_spec_${Date.now()}`, "Підс ПТРК", entryX, yOff, ["atgm", "atgm", "manpads", "manpads"], 1);
      ui().toast("🚀 Прибули свіжі розрахунки ПТРК і ПЗРК!");
    } else if (kind === "reinf_tank") {
      const entryX = getHorizontalBounds().blueBaseX;
      createEntity({
        faction: "blue", companyId: "blue_player", isPlayerUnit: true, platoon: 6,
        squadId: `blue_tnk_${Date.now()}`, squadName: "ТАНК-Рез",
        role: "tank", name: "ТАНК-Резерв", mx: entryX, my: (Math.random() - 0.5) * 90
      });
      ui().toast("🛡️ Прибув приданий танк!");
    }

    if (cUi()) cUi().refreshCqbUi();
  }

  function stepAllCompanyAi() {
    cState.companies.forEach((comp) => {
      if (comp.isPlayer) return;

      const alive = cState.entities.filter((e) => e.companyId === comp.id && e.status === "alive");
      if (alive.length === 0) return;

      const enemyFac = comp.faction === "blue" ? "red" : "blue";
      const uncaptured = cState.objectives.filter((o) => o.owner !== comp.faction);

      // Якщо є наказ гравця союзнику — вибираємо ціль за ним, інакше найближчий об'єкт на лінії роти
      let primaryGoal = null;
      if (comp.orderPing && comp.orderPing.timer > 0) {
        primaryGoal = { cx: comp.orderPing.mx, cy: comp.orderPing.my };
      } else if (uncaptured.length > 0) {
        const sorted = [...uncaptured].sort((a, b) => Math.abs(a.cy - comp.laneY) - Math.abs(b.cy - comp.laneY));
        primaryGoal = sorted[0];
      } else if (cState.objectives.length > 0) {
        primaryGoal = cState.objectives[0];
      }

      const bySquad = {};
      alive.forEach((e) => {
        if (!bySquad[e.squadId]) bySquad[e.squadId] = [];
        bySquad[e.squadId].push(e);
      });

      Object.keys(bySquad).forEach((sqId, sIdx) => {
        const sq = bySquad[sqId];
        const lead = sq[0];
        const r = cCfg.CQB_ROLES[lead.role];
        if (lead.targetMx !== null && Math.random() < 0.65) return;

        if (r.isVehicle) {
          const spottedEnemy = cState.entities.find((x) =>
            x.faction === enemyFac && x.status === "alive" && isSpottedByFaction(x, comp.faction)
          );
          const dir = comp.faction === "blue" ? 1 : -1;

          // ШІ-БМП-2: підбір піхоти на марш та висадка десанту біля цілі
          if (lead.role === "ifv") {
            const passCount = lead.passengers ? lead.passengers.length : 0;
            const goalDist = primaryGoal ? distLocal(lead.mx, lead.my, primaryGoal.cx, primaryGoal.cy) : 999;
            if (passCount > 0 && (goalDist <= 165 || lead.hp < lead.maxHp * 0.72 || spottedEnemy)) {
              disembarkFromIfv(lead, false);
            } else if (passCount === 0 && primaryGoal && goalDist > 260) {
              const boarders = alive.filter((u) =>
                !cCfg.CQB_ROLES[u.role].isVehicle && !u.boardingTargetId &&
                ["rifleman", "rpg", "lmg"].includes(u.role) &&
                distLocal(u.mx, u.my, lead.mx, lead.my) <= 150
              ).slice(0, 6);
              if (boarders.length >= 3) {
                boarders.forEach((b) => { b.boardingTargetId = lead.id; });
              }
            }
          }

          const standoff = lead.role === "ifv" && lead.passengers && lead.passengers.length > 0 ? 135 : (lead.role === "tank" ? 260 : 220);
          const gx = (spottedEnemy && (!lead.passengers || lead.passengers.length === 0))
            ? spottedEnemy.mx - dir * standoff
            : (primaryGoal ? primaryGoal.cx - dir * (lead.role === "ifv" && lead.passengers && lead.passengers.length > 0 ? 130 : 95) : 0);
          const gy = (spottedEnemy && (!lead.passengers || lead.passengers.length === 0))
            ? spottedEnemy.my
            : (primaryGoal ? primaryGoal.cy : comp.laneY);
          const [tLat, tLng] = fromLocalMeters(gx, gy);
          lead.targetMx = gx;
          lead.targetMy = gy;
          lead.targetLat = tLat;
          lead.targetLng = tLng;
          if (spottedEnemy) {
            lead.facingAngle = Math.atan2(spottedEnemy.my - gy, spottedEnemy.mx - gx);
            lead.sectorLock = true;
          }
        } else if (lead.role === "mortar" || lead.role === "drone") {
          // тилова підтримка залишається позаду передової лінії
        } else if (primaryGoal) {
          const altObj = uncaptured[sIdx % Math.max(1, uncaptured.length)] || primaryGoal;
          const goal = (comp.orderPing && comp.orderPing.timer > 0) ? primaryGoal : altObj;
          sq.forEach((u, i) => {
            const wx = goal.cx + ((i % 3) - 1) * 14 + (Math.random() - 0.5) * 10;
            const wy = goal.cy + (Math.floor(i / 3) - 1) * 12 + (Math.random() - 0.5) * 10;
            const [tLat, tLng] = fromLocalMeters(wx, wy);
            u.targetMx = wx;
            u.targetMy = wy;
            u.targetLat = tLat;
            u.targetLng = tLng;
            u.stance = distLocal(u.mx, u.my, goal.cx, goal.cy) <= 75 || u.suppression >= 40 ? "crouch" : "free";
          });
        }
      });

      // Підтримка ШІ роти за свої ОП: 120мм наліт та дим перед штурмом
      if (comp.supportPoints >= 70 && Math.random() < 0.30) {
        const spottedEnemy = cState.entities.find((x) =>
          x.faction === enemyFac && x.status === "alive" && isSpottedByFaction(x, comp.faction)
        );
        if (spottedEnemy) {
          comp.supportPoints -= 55;
          for (let i = 0; i < 4; i++) {
            cState.scheduledStrikes.push({
              delay: 4.5 + i * 0.55,
              kind: "arty120",
              faction: comp.faction,
              mx: spottedEnemy.mx + (Math.random() - 0.5) * 55,
              my: spottedEnemy.my + (Math.random() - 0.5) * 55
            });
          }
        }
      } else if (comp.supportPoints >= 30 && primaryGoal && Math.random() < 0.25) {
        const dir = comp.faction === "blue" ? 1 : -1;
        const smBaseX = primaryGoal.cx - dir * 45;
        const smBaseY = primaryGoal.cy;
        const nearbySmoke = cState.smokes.some((s) => distLocal(s.mx, s.my, smBaseX, smBaseY) < 75);
        if (!nearbySmoke) {
          comp.supportPoints -= 25;
          for (let i = 0; i < 3; i++) {
            const smX = smBaseX + (Math.random() - 0.5) * 24;
            const smY = smBaseY + (i - 1) * 32;
            const [sLat, sLng] = fromLocalMeters(smX, smY);
            cState.smokes.push({ lat: sLat, lng: sLng, mx: smX, my: smY, radius: 52, timer: 24 });
          }
        }
      }
    });
  }

  function step(simDt, rawDt) {
    if (!cState.active) return;

    if (simDt > 0) {
      cState.battleTimeSec += simDt;
      cState.ewTimers.blue = Math.max(0, cState.ewTimers.blue - simDt);
      cState.ewTimers.red = Math.max(0, cState.ewTimers.red - simDt);

      for (let i = cState.allyPings.length - 1; i >= 0; i--) {
        cState.allyPings[i].timer -= rawDt;
        if (cState.allyPings[i].timer <= 0) cState.allyPings.splice(i, 1);
      }

      cState.companies.forEach((comp) => {
        if (comp.orderPing) {
          comp.orderPing.timer -= simDt;
          if (comp.orderPing.timer <= 0) comp.orderPing = null;
        }
      });

      for (let i = cState.smokes.length - 1; i >= 0; i--) {
        cState.smokes[i].timer -= simDt;
        if (cState.smokes[i].timer <= 0) cState.smokes.splice(i, 1);
      }

      for (let i = cState.scheduledStrikes.length - 1; i >= 0; i--) {
        const st = cState.scheduledStrikes[i];
        st.delay -= simDt;
        if (st.delay <= 0) {
          const [sLat, sLng] = fromLocalMeters(st.mx, st.my);
          cState.explosions.push({ lat: sLat, lng: sLng, r: 26, alpha: 1, color: "#ef4444" });
          cState.shakeTime = Math.max(cState.shakeTime || 0, 0.30);
          cState.shakeIntensity = Math.max(cState.shakeIntensity || 0, 5);
          if (sfx()) sfx().playExplosion();
          applySplashAt(st.mx, st.my, 40, 65, 22, 48, st.faction, true, st.faction === "blue" ? "Міномет 120мм" : null);
          cState.scheduledStrikes.splice(i, 1);
        }
      }

      for (let i = cState.shells.length - 1; i >= 0; i--) {
        const sh = cState.shells[i];
        sh.progress += simDt * sh.speed;
        if (sh.progress >= 1) {
          const [sLat, sLng] = fromLocalMeters(sh.mx, sh.my);
          cState.explosions.push({ lat: sLat, lng: sLng, r: sh.splash, alpha: 1, color: "#f97316" });
          if (sfx()) sfx().playExplosion();
          applySplashAt(sh.mx, sh.my, sh.splash, sh.dmg, sh.ap, sh.suppress, sh.faction, true, sh.squadName);
          cState.shells.splice(i, 1);
        }
      }

      rebuildDrones();

      for (let i = 0; i < cState.entities.length; i++) {
        const u = cState.entities[i];
        if (u.status === "kia") continue;

        if (u.status === "embarked") {
          const carrier = cState.entities.find((x) => x.id === u.embarkedInId && x.status === "alive");
          if (carrier) {
            u.mx = carrier.mx;
            u.my = carrier.my;
            u.lat = carrier.lat;
            u.lng = carrier.lng;
          } else {
            u.status = "alive";
            u.embarkedInId = null;
          }
          continue;
        }

        if (u.status === "wounded") {
          u.bleedTimer -= simDt;
          if (u.bleedTimer <= 0) {
            u.status = "kia";
            if (u.companyId === "blue_player") cState.casualties.blueKia++;
            else if (u.faction === "red") cState.casualties.redKia++;
            cState.selectedIds.delete(u.id);
          }
          continue;
        }

        const r = cCfg.CQB_ROLES[u.role];
        u.suppression = Math.max(0, u.suppression - simDt * (u.inCover ? 14 : 9));
        u.fireCooldown = Math.max(0, u.fireCooldown - simDt);
        u.droneRespawnTimer = Math.max(0, (u.droneRespawnTimer || 0) - simDt);
        u.scanCooldown -= simDt;
        u.riverWarnCooldown = Math.max(0, (u.riverWarnCooldown || 0) - simDt);

        if (u.boardingTargetId) {
          const ifv = cState.entities.find((x) => x.id === u.boardingTargetId && x.status === "alive" && x.role === "ifv");
          if (!ifv || ifv.passengers.length >= (cCfg.CQB_ROLES.ifv.maxPassengers || 8)) {
            u.boardingTargetId = null;
          } else {
            u.targetMx = ifv.mx;
            u.targetMy = ifv.my;
            if (distLocal(u.mx, u.my, ifv.mx, ifv.my) <= 22) {
              u.status = "embarked";
              u.embarkedInId = ifv.id;
              u.boardingTargetId = null;
              u.targetMx = null;
              u.targetMy = null;
              u.targetLat = null;
              u.targetLng = null;
              ifv.passengers.push(u.id);
              cState.selectedIds.delete(u.id);
              if (sfx()) sfx().playRadioOrder();
              if (cUi()) cUi().refreshCqbUi();
              continue;
            }
          }
        }

        if (u.trackDamaged) {
          u.trackRepairTimer -= simDt;
          if (u.trackRepairTimer <= 0) {
            u.trackDamaged = false;
            cState.floatingTexts.push({ lat: u.lat, lng: u.lng, text: "ГУСЕНИЦЮ ВІДНОВЛЕНО", alpha: 1.5, color: "#4ade80" });
          }
        }

        // Медики лікують 300-х у радіусі 115 м
        if (u.role === "medic" && u.targetMx === null && !u.boardingTargetId) {
          const wounded = cState.entities.find(
            (w) => w.faction === u.faction && w.status === "wounded" && distLocal(u.mx, u.my, w.mx, w.my) <= r.healRadius
          );
          if (wounded) {
            const dW = distLocal(u.mx, u.my, wounded.mx, wounded.my);
            if (dW <= 12) {
              wounded.status = "alive";
              wounded.hp = Math.round(wounded.maxHp * 0.58);
              if (wounded.companyId === "blue_player") cState.woundedSaved++;
              cState.floatingTexts.push({ lat: wounded.lat, lng: wounded.lng, text: "+СТАБІЛІЗОВАНО", alpha: 1.4, color: "#4ade80" });
            } else {
              u.targetMx = wounded.mx;
              u.targetMy = wounded.my;
            }
          }
        }

        // Рух по реальних вулицях з урахуванням невидимої геометрії річок, мостів і кварталів
        let movingStanding = false;
        let inWater = false;
        if (u.targetMx !== null && !u.trackDamaged) {
          const dx = u.targetMx - u.mx;
          const dy = u.targetMy - u.my;
          const dist = Math.hypot(dx, dy);
          if (dist > 3) {
            let speed = r.speed;
            if (u.suppression >= 60) speed *= 0.28;
            else if (u.stance === "crouch") speed *= 0.55;
            else movingStanding = true;

            if (geo()) {
              const curRv = geo().isPointOnRiverMeters(u.mx, u.my);
              if (!r.isVehicle && curRv.onRiver && !curRv.onBridge) {
                speed *= 0.38;
                inWater = true;
              } else if (r.isVehicle && geo().findBlockAtMeters(u.mx, u.my)) {
                speed *= 0.72;
              }
            }

            const stepM = Math.min(dist, speed * simDt);
            let ang = Math.atan2(dy, dx);
            let nx = u.mx + Math.cos(ang) * stepM;
            let ny = u.my + Math.sin(ang) * stepM;

            if (r.isVehicle && geo()) {
              const rvHit = geo().isPointOnRiverMeters(nx, ny);
              if (rvHit.onRiver && !rvHit.onBridge) {
                let steered = false;
                if (rvHit.nearestBridge && distLocal(u.mx, u.my, rvHit.nearestBridge.mx, rvHit.nearestBridge.my) <= 380) {
                  const bAng = Math.atan2(rvHit.nearestBridge.my - u.my, rvHit.nearestBridge.mx - u.mx);
                  const tx = u.mx + Math.cos(bAng) * stepM;
                  const ty = u.my + Math.sin(bAng) * stepM;
                  const bChk = geo().isPointOnRiverMeters(tx, ty);
                  if (!bChk.onRiver || bChk.onBridge) {
                    nx = tx;
                    ny = ty;
                    ang = bAng;
                    steered = true;
                  }
                }
                if (!steered) {
                  nx = u.mx;
                  ny = u.my;
                  if (u.companyId === "blue_player" && u.riverWarnCooldown <= 0) {
                    u.riverWarnCooldown = 3.0;
                    cState.floatingTexts.push({ lat: u.lat, lng: u.lng, text: "🌊 ПОТРІБЕН МІСТ!", alpha: 1.5, color: "#38bdf8" });
                  }
                }
              }
            }

            u.mx = nx;
            u.my = ny;
            u.heading = ang;
            const [nLat, nLng] = fromLocalMeters(u.mx, u.my);
            u.lat = nLat;
            u.lng = nLng;
          } else {
            u.targetMx = null;
            u.targetMy = null;
            u.targetLat = null;
            u.targetLng = null;
            if (u.sectorLock && u.facingAngle !== null) {
              u.heading = u.facingAngle;
            }
          }
        } else if (u.sectorLock && u.facingAngle !== null) {
          u.heading = u.facingAngle;
        }

        // Градація укриттів: Забудова (+65%) > Рубіж (+50%) > Позиція/Присів (+25%) > Відкрито/Вода (0%)
        if (!r.isVehicle) {
          const curBlk = geo() ? geo().findBlockAtMeters(u.mx, u.my) : null;
          u.blockId = curBlk ? curBlk.id : null;
          u.blockName = curBlk ? curBlk.name : "";
          const nearObj = Boolean(findObjectiveAtMeters(u.mx, u.my, 55));
          if (inWater) {
            u.coverLevel = 0;
            u.inCover = false;
            u.coverTimer = 0;
          } else if (u.blockId) {
            u.coverLevel = 3;
            u.inCover = true;
            u.coverTimer = 1.5;
          } else if (nearObj) {
            u.coverLevel = 2;
            u.inCover = true;
            u.coverTimer = 1.5;
          } else if (movingStanding) {
            u.coverLevel = 0;
            u.inCover = false;
            u.coverTimer = 0;
          } else {
            u.coverTimer = Math.min(2, (u.coverTimer || 0) + simDt);
            if (u.stance === "crouch" || u.coverTimer >= 1.2) {
              u.coverLevel = 1;
              u.inCover = true;
            } else {
              u.coverLevel = 0;
              u.inCover = false;
            }
          }
        } else {
          u.blockId = null;
          u.blockName = "";
          u.coverLevel = 0;
          u.inCover = false;
        }

        if (!u.deployed && u.targetMx === null) {
          u.deployTimer -= simDt;
          if (u.deployTimer <= 0) u.deployed = true;
        }

        if (u.roe === "free" && u.deployed) {
          if (u.scanCooldown <= 0) {
            u.scanCooldown = (cState.format === "3v3" ? 0.42 : 0.30) + Math.random() * 0.16;
            const best = findBestTargetForEntity(u);
            u.cachedTargetId = best ? best.id : null;
          }
          if (u.fireCooldown <= 0 && u.cachedTargetId) {
            const tgt = cState.entities.find((x) => x.id === u.cachedTargetId && x.status === "alive")
              || cState.drones.find((d) => d.id === u.cachedTargetId);
            if (tgt && distLocal(u.mx, u.my, tgt.mx, tgt.my) <= r.range && (r.indirect || hasLineOfSight(u, tgt))) {
              fireEntityWeapon(u, tgt);
            } else {
              u.cachedTargetId = null;
            }
          }
        }

        if (u.faction === "red" && isSpottedByFaction(u, "blue")) {
          cState.ghostContacts[u.id] = {
            lat: u.lat,
            lng: u.lng,
            role: u.role,
            isVehicle: r.isVehicle,
            timer: 9.0
          };
        }
      }

      // Оновлення таймерів примарних контактів "?"
      Object.keys(cState.ghostContacts).forEach((gid) => {
        const gc = cState.ghostContacts[gid];
        const ent = cState.entities.find((x) => x.id === gid);
        if (!ent || ent.status === "kia") {
          delete cState.ghostContacts[gid];
          return;
        }
        if (!isSpottedByFaction(ent, "blue")) {
          gc.timer -= simDt;
          if (gc.timer <= 0) delete cState.ghostContacts[gid];
        }
      });

      // Захоплення орієнтирів
      objTimer += simDt;
      if (objTimer >= 1.2) {
        objTimer = 0;
        cState.objectives.forEach((obj) => {
          let bCount = 0;
          let rCount = 0;
          for (let i = 0; i < cState.entities.length; i++) {
            const e = cState.entities[i];
            if (e.status !== "alive") continue;
            if (distLocal(e.mx, e.my, obj.cx, obj.cy) <= 50) {
              if (e.faction === "blue") bCount++;
              else rCount++;
            }
          }
          if (bCount > rCount && bCount >= 2 && obj.owner !== "blue") {
            obj.owner = "blue";
            if (sfx()) sfx().playAlert("good");
            cState.floatingTexts.push({ lat: obj.lat, lng: obj.lng, text: `${obj.name}: ЗАХОПЛЕНО!`, alpha: 2.0, color: "#60a5fa" });
          } else if (rCount > bCount && rCount >= 2 && obj.owner !== "red") {
            obj.owner = "red";
            if (sfx()) sfx().playAlert("warn");
            cState.floatingTexts.push({ lat: obj.lat, lng: obj.lng, text: `${obj.name}: ВОРОГ!`, alpha: 2.0, color: "#f87171" });
          }
        });
      }

      // Економіка ОП та AI усіх рот (з урахуванням складності ШІ)
      const diff = window.Taktik.config.getDifficultyDef ? window.Taktik.config.getDifficultyDef() : { enemyEcoMult: 1, aiTickMult: 1 };
      ecoTimer += simDt;
      if (ecoTimer >= 10) {
        ecoTimer = 0;
        const bObj = cState.objectives.filter((o) => o.owner === "blue").length;
        const rObj = cState.objectives.filter((o) => o.owner === "red").length;
        cState.supportPoints.blue += 14 + bObj * 6;
        cState.supportPoints.red += Math.round((14 + rObj * 6) * diff.enemyEcoMult);
        cState.companies.forEach((comp) => {
          if (!comp.isPlayer) {
            const baseGain = 14 + (comp.faction === "blue" ? bObj : rObj) * 4;
            comp.supportPoints += Math.round(baseGain * (comp.faction === "red" ? diff.enemyEcoMult : 1));
          }
        });
      }

      aiTimer += simDt;
      if (aiTimer >= 2.5 * diff.aiTickMult) {
        aiTimer = 0;
        stepAllCompanyAi();
      }

      cqbAutosaveTimer += rawDt;
      if (cqbAutosaveTimer >= 20 && !cState.ended) {
        cqbAutosaveTimer = 0;
        saveCqbAutosave();
      }

      if (!cState.ended && cState.battleTimeSec >= 3) {
        const blueAlive = cState.entities.filter((e) => e.faction === "blue" && (e.status === "alive" || e.status === "embarked")).length;
        const redAlive = cState.entities.filter((e) => e.faction === "red" && (e.status === "alive" || e.status === "embarked")).length;
        const bObj = cState.objectives.filter((o) => o.owner === "blue").length;
        const rObj = cState.objectives.filter((o) => o.owner === "red").length;

        if (redAlive === 0) {
          cState.ended = true;
          cState.winner = "blue";
          clearCqbAutosave();
          if (ui().recordBattleResult) {
            ui().recordBattleResult({
              mode: "cqb", win: true, cqbMapKey: cState.mapKey,
              woundedSaved: cState.woundedSaved, enemyVehDestroyed: cState.enemyVehDestroyed
            });
          }
          if (sfx()) sfx().playAlert("good");
          ui().showEndgame("ПЕРЕМОГА У МІСТІ!", "Усі сили противника в місті повністю знищено!", buildCqbAar(bObj, rObj));
        } else if (blueAlive === 0) {
          cState.ended = true;
          cState.winner = "red";
          clearCqbAutosave();
          if (ui().recordBattleResult) {
            ui().recordBattleResult({
              mode: "cqb", win: false, cqbMapKey: cState.mapKey,
              woundedSaved: cState.woundedSaved, enemyVehDestroyed: cState.enemyVehDestroyed
            });
          }
          if (sfx()) sfx().playAlert("warn");
          ui().showEndgame("РУБІЖ ВТРАЧЕНО", "Усі сили вашої роти знищено.", buildCqbAar(bObj, rObj));
        }
      }
    }

    if (cState.shakeTime > 0) cState.shakeTime = Math.max(0, cState.shakeTime - rawDt);

    for (let i = cState.tracers.length - 1; i >= 0; i--) {
      cState.tracers[i].alpha -= rawDt * 4.5;
      if (cState.tracers[i].alpha <= 0) cState.tracers.splice(i, 1);
    }
    for (let i = cState.explosions.length - 1; i >= 0; i--) {
      cState.explosions[i].alpha -= rawDt * 1.5;
      cState.explosions[i].r += rawDt * 14;
      if (cState.explosions[i].alpha <= 0) cState.explosions.splice(i, 1);
    }
    for (let i = cState.floatingTexts.length - 1; i >= 0; i--) {
      cState.floatingTexts[i].alpha -= rawDt * 0.75;
      if (cState.floatingTexts[i].alpha <= 0) cState.floatingTexts.splice(i, 1);
    }
  }

  function startCqbBattle(mapKey, customCenter, formatOverride) {
    if (c()) c().clearBattlefield();

    const format = formatOverride || cState.format || "1v1";
    const preset = cCfg.CQB_MAPS[mapKey];
    const centerLatLng = customCenter
      ? [customCenter.lat, customCenter.lng]
      : (preset ? preset.center : [50.2892, 36.9416]);

    if (state.mode !== "cqb" && !cState.prevLayerKey) {
      cState.prevLayerKey = state.layerKey;
    }

    cState.active = true;
    cState.format = format;
    cState.mapKey = customCenter ? "custom" : (mapKey || "vovchansk");
    cState.center = { lat: centerLatLng[0], lng: centerLatLng[1] };
    cState.entities = [];
    cState.companies = [];
    cState.selectedIds = new Set();
    cState.dragBox = null;
    cState.rmbDrag = null;
    cState.facingTapMode = false;
    cState.touchMode = "select";
    cState.orderTapMode = false;
    cState.supportPoints = { blue: cState.unlimitedOp ? 99999 : cState.startOp, red: cState.startOp };
    cState.pendingSupport = null;
    cState.pendingAllyPing = null;
    cState.allyPings = [];
    cState.scheduledStrikes = [];
    cState.tracers = [];
    cState.shells = [];
    cState.smokes = [];
    cState.explosions = [];
    cState.floatingTexts = [];
    cState.wrecks = [];
    cState.ghostContacts = {};
    cState.shakeTime = 0;
    cState.shakeIntensity = 0;
    cState.drones = [];
    cState.ewTimers = { blue: 0, red: 0 };
    cState.casualties = { blueKia: 0, blueWia: 0, redKia: 0, redWia: 0 };
    cState.battleTimeSec = 0;
    cState.planningPhase = true;
    cState.woundedSaved = 0;
    cState.enemyVehDestroyed = 0;
    cState.squadKills = {};
    cState.ended = false;
    cState.winner = null;
    entitySeq = 1;
    objTimer = 0;
    ecoTimer = 0;
    aiTimer = 0;

    state.mode = "cqb";
    state.selectedId = null;
    state.speed = 0;
    state.planningPhase = true;
    state.sandboxConfig.editing = false;

    const built = cCfg.buildCqbObjectivesForCenter(centerLatLng[0], centerLatLng[1], customCenter ? "custom" : mapKey, format);
    cState.buildings = [];
    cState.objectives = built.objectives;
    if (geo()) geo().loadGeoForMap(cState.mapKey, centerLatLng[0], centerLatLng[1], cState.objectives);

    if (format === "1v1") {
      cState.companies = [
        { id: "blue_player", faction: "blue", isPlayer: true,  shortTag: "",  name: "1-а Рота (Ви)", laneY: 0, supportPoints: cState.startOp, orderPing: null },
        { id: "red_bot_1",   faction: "red",  isPlayer: false, shortTag: "Ч1", name: "Рота-1(Ч)",    laneY: 0, supportPoints: cState.startOp, orderPing: null }
      ];
    } else if (format === "2v2") {
      cState.companies = [
        { id: "blue_player", faction: "blue", isPlayer: true,  shortTag: "",   name: "1-а Рота (Ви)", laneY: 250,  supportPoints: cState.startOp, orderPing: null },
        { id: "blue_ally_1", faction: "blue", isPlayer: false, shortTag: "С1", name: "2-а Рота [С1]", laneY: -250, supportPoints: cState.startOp, orderPing: null },
        { id: "red_bot_1",   faction: "red",  isPlayer: false, shortTag: "Ч1", name: "Рота-1(Ч)",     laneY: 250,  supportPoints: cState.startOp, orderPing: null },
        { id: "red_bot_2",   faction: "red",  isPlayer: false, shortTag: "Ч2", name: "Рота-2(Ч)",     laneY: -250, supportPoints: cState.startOp, orderPing: null }
      ];
    } else {
      cState.companies = [
        { id: "blue_ally_1", faction: "blue", isPlayer: false, shortTag: "С1", name: "2-а Рота [С1]", laneY: 330,  supportPoints: cState.startOp, orderPing: null },
        { id: "blue_player", faction: "blue", isPlayer: true,  shortTag: "",   name: "1-а Рота (Ви)", laneY: 0,    supportPoints: cState.startOp, orderPing: null },
        { id: "blue_ally_2", faction: "blue", isPlayer: false, shortTag: "С2", name: "3-я Рота [С2]", laneY: -330, supportPoints: cState.startOp, orderPing: null },
        { id: "red_bot_1",   faction: "red",  isPlayer: false, shortTag: "Ч1", name: "Рота-1(Ч)",     laneY: 330,  supportPoints: cState.startOp, orderPing: null },
        { id: "red_bot_2",   faction: "red",  isPlayer: false, shortTag: "Ч2", name: "Рота-2(Ч)",     laneY: 0,    supportPoints: cState.startOp, orderPing: null },
        { id: "red_bot_3",   faction: "red",  isPlayer: false, shortTag: "Ч3", name: "Рота-3(Ч)",     laneY: -330, supportPoints: cState.startOp, orderPing: null }
      ];
    }

    cState.companies.forEach((comp) => spawnCompany(comp));
    rebuildDrones();

    if (!["googleHybrid", "googleMap", "sat"].includes(state.layerKey)) {
      m().setMapLayer("googleHybrid");
    }
    const initZoom = cCfg.CQB_MAPS[mapKey] ? 15 : (format === "1v1" ? 15 : 14);
    frameInitialCqbCamera(centerLatLng[0], centerLatLng[1], initZoom);
    if (ui().syncSandboxUi) ui().syncSandboxUi();
    ui().syncSpeedButtons();
    ui().closeMainMenu();
    if (cUi()) cUi().enterCqbUi();
    ui().updateTopHud();
    cqbAutosaveTimer = 0;
    saveCqbAutosave();
    if (ui().maybeShowOnboarding) ui().maybeShowOnboarding("cqb");
    ui().toast(`⏸ Пауза планування (CQB ${format.toUpperCase()}): розставте взводи/техніку та натисніть «▶ Почати бій»`);
  }

  function endCqbPlanningPhase() {
    if (!cState.planningPhase && state.speed !== 0) return;
    cState.planningPhase = false;
    state.planningPhase = false;
    if (state.speed === 0) state.speed = 1;
    ui().syncSpeedButtons();
    if (cUi()) cUi().refreshCqbUi();
    ui().toast("⚔️ Вуличний бій розпочато!");
  }

  function frameInitialCqbCamera(fallbackLat, fallbackLng, fallbackZoom) {
    const map = m().getMap();
    if (map && window.L) {
      const pts = [];
      cState.entities.forEach((e) => {
        if (e.companyId === "blue_player" && e.status === "alive") pts.push([e.lat, e.lng]);
      });
      cState.objectives.slice(0, 2).forEach((o) => pts.push([o.lat, o.lng]));
      if (pts.length >= 2) {
        map.invalidateSize();
        map.fitBounds(pts, { padding: [45, 45], maxZoom: 15 });
        if (map.getZoom() < 14) map.setZoom(14);
        return;
      }
    }
    m().setView(fallbackLat, fallbackLng, fallbackZoom);
  }

  function exportCqbState() {
    return JSON.stringify({
      savedAt: Date.now(),
      mapKey: cState.mapKey,
      format: cState.format,
      customCenter: cState.customCenter ? { ...cState.customCenter } : null,
      center: { ...cState.center },
      startOp: cState.startOp,
      unlimitedOp: cState.unlimitedOp,
      supportPoints: { ...cState.supportPoints },
      ewTimers: { ...cState.ewTimers },
      casualties: { ...cState.casualties },
      battleTimeSec: cState.battleTimeSec,
      woundedSaved: cState.woundedSaved,
      enemyVehDestroyed: cState.enemyVehDestroyed,
      squadKills: { ...cState.squadKills },
      objectives: JSON.parse(JSON.stringify(cState.objectives || [])),
      companies: JSON.parse(JSON.stringify(cState.companies || [])),
      smokes: JSON.parse(JSON.stringify(cState.smokes || [])),
      wrecks: JSON.parse(JSON.stringify(cState.wrecks || [])),
      entities: cState.entities.map((e) => ({
        id: e.id, faction: e.faction, companyId: e.companyId, isPlayerUnit: e.isPlayerUnit,
        platoon: e.platoon, squadId: e.squadId, squadName: e.squadName, role: e.role, name: e.name,
        hp: e.hp, maxHp: e.maxHp, suppression: e.suppression, status: e.status, bleedTimer: e.bleedTimer,
        lat: e.lat, lng: e.lng, mx: e.mx, my: e.my, heading: e.heading,
        targetLat: e.targetLat, targetLng: e.targetLng, targetMx: e.targetMx, targetMy: e.targetMy,
        targetEntityId: e.targetEntityId, blockId: e.blockId, blockName: e.blockName,
        coverLevel: e.coverLevel || 0, inCover: e.inCover, coverTimer: e.coverTimer,
        stance: e.stance, roe: e.roe, deployTimer: e.deployTimer, deployed: e.deployed,
        specialAmmo: e.specialAmmo, maxSpecialAmmo: e.maxSpecialAmmo,
        trackDamaged: e.trackDamaged, trackRepairTimer: e.trackRepairTimer, crewAlive: e.crewAlive,
        passengers: [...(e.passengers || [])], embarkedInId: e.embarkedInId, boardingTargetId: e.boardingTargetId,
        facingAngle: e.facingAngle, sectorLock: e.sectorLock, droneRespawnTimer: e.droneRespawnTimer || 0
      }))
    });
  }

  function saveCqbAutosave() {
    if (!cState.active || state.mode !== "cqb" || cState.ended || cState.entities.length === 0) return false;
    try {
      localStorage.setItem(CQB_AUTOSAVE_KEY, exportCqbState());
      return true;
    } catch (e) {
      return false;
    }
  }

  function clearCqbAutosave() {
    try {
      localStorage.removeItem(CQB_AUTOSAVE_KEY);
    } catch (e) {}
  }

  function hasCqbAutosave() {
    try {
      return Boolean(localStorage.getItem(CQB_AUTOSAVE_KEY));
    } catch (e) {
      return false;
    }
  }

  function getCqbAutosaveMeta() {
    try {
      const raw = localStorage.getItem(CQB_AUTOSAVE_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      const mapLabel = (cCfg.CQB_MAPS[d.mapKey] && cCfg.CQB_MAPS[d.mapKey].name) || "Своя точка";
      const aliveBlue = (d.entities || []).filter((e) => e.companyId === "blue_player" && (e.status === "alive" || e.status === "embarked")).length;
      return {
        savedAt: d.savedAt || Date.now(),
        format: d.format || "1v1",
        mapName: mapLabel,
        aliveBlue
      };
    } catch (e) {
      return null;
    }
  }

  function resumeCqbAutosave() {
    try {
      const raw = localStorage.getItem(CQB_AUTOSAVE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (c()) c().clearBattlefield();

      if (state.mode !== "cqb" && !cState.prevLayerKey) {
        cState.prevLayerKey = state.layerKey;
      }

      cState.active = true;
      cState.mapKey = d.mapKey || "vovchansk";
      cState.format = d.format || "1v1";
      cState.customCenter = d.customCenter || null;
      cState.center = d.center || { lat: 50.2896, lng: 36.9315 };
      cState.startOp = d.startOp || 160;
      cState.unlimitedOp = Boolean(d.unlimitedOp);
      cState.supportPoints = d.supportPoints || { blue: 160, red: 160 };
      cState.ewTimers = d.ewTimers || { blue: 0, red: 0 };
      cState.casualties = d.casualties || { blueKia: 0, blueWia: 0, redKia: 0, redWia: 0 };
      cState.battleTimeSec = d.battleTimeSec || 0;
      cState.woundedSaved = d.woundedSaved || 0;
      cState.enemyVehDestroyed = d.enemyVehDestroyed || 0;
      cState.squadKills = d.squadKills || {};
      cState.objectives = d.objectives || [];
      cState.companies = d.companies || [];
      cState.smokes = d.smokes || [];
      cState.wrecks = d.wrecks || [];
      cState.ghostContacts = {};
      cState.shakeTime = 0;
      cState.shakeIntensity = 0;
      cState.entities = (d.entities || []).map((e) => ({ ...e, fireCooldown: 0, scanCooldown: 0, riverWarnCooldown: 0, lastHitTime: 0, cachedTargetId: null }));
      entitySeq = cState.entities.length + 10;

      cState.selectedIds = new Set();
      cState.dragBox = null;
      cState.rmbDrag = null;
      cState.facingTapMode = false;
      cState.touchMode = "select";
      cState.orderTapMode = false;
      cState.pendingSupport = null;
      cState.pendingAllyPing = null;
      cState.allyPings = [];
      cState.scheduledStrikes = [];
      cState.tracers = [];
      cState.shells = [];
      cState.explosions = [];
      cState.floatingTexts = [];
      cState.drones = [];
      cState.ended = false;
      cState.winner = null;
      cState.planningPhase = false;

      state.mode = "cqb";
      state.selectedId = null;
      state.speed = 1;
      state.planningPhase = false;
      state.sandboxConfig.editing = false;

      if (geo()) geo().loadGeoForMap(cState.mapKey, cState.center.lat, cState.center.lng, cState.objectives);
      rebuildDrones();

      if (!["googleHybrid", "googleMap", "sat"].includes(state.layerKey)) {
        m().setMapLayer("googleHybrid");
      }
      frameInitialCqbCamera(cState.center.lat, cState.center.lng, 15);
      if (ui().syncSandboxUi) ui().syncSandboxUi();
      ui().syncSpeedButtons();
      ui().closeMainMenu();
      if (cUi()) cUi().enterCqbUi();
      ui().updateTopHud();
      ui().toast("🏙️ Вуличний бій відновлено!");
      return true;
    } catch (e) {
      return false;
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && cState.active && !cState.ended) saveCqbAutosave();
  });
  window.addEventListener("pagehide", () => {
    if (cState.active && !cState.ended) saveCqbAutosave();
  });

  function buildCqbAar(bObj, rObj) {
    let bestSquad = "Немає даних";
    let bestKills = 0;
    Object.keys(cState.squadKills).forEach((sq) => {
      if (cState.squadKills[sq] > bestKills) {
        bestKills = cState.squadKills[sq];
        bestSquad = `${sq} (${bestKills} цілей)`;
      }
    });
    return {
      mode: "cqb",
      durationSec: cState.battleTimeSec,
      blueKia: cState.casualties.blueKia,
      blueWia: cState.casualties.blueWia,
      woundedSaved: cState.woundedSaved,
      redKia: cState.casualties.redKia,
      enemyVehDestroyed: cState.enemyVehDestroyed,
      objectivesText: `${bObj} / ${cState.objectives.length} (ворог: ${rObj})`,
      mvpText: bestSquad
    };
  }

  function restartCqbBattle() {
    startCqbBattle(cState.mapKey, cState.customCenter, cState.format);
  }

  function exitCqbMode() {
    if (!cState.active && state.mode !== "cqb") return;
    cState.active = false;
    cState.planningPhase = false;
    cState.selectedIds.clear();
    cState.dragBox = null;
    cState.pendingSupport = null;
    cState.pendingAllyPing = null;
    cState.companies = [];
    cState.allyPings = [];
    if (cState.prevLayerKey) {
      m().setMapLayer(cState.prevLayerKey);
      cState.prevLayerKey = null;
    }
    if (cUi()) cUi().leaveCqbUi();
  }

  window.Taktik.cqbEngine = {
    toLocalMeters,
    fromLocalMeters,
    findObjectiveAt,
    hasLineOfSight,
    isSpottedByFaction,
    issueMoveOrder,
    issueAttackOrder,
    setSelectedStance,
    setSelectedFacing,
    embarkUnitsIntoIfv,
    embarkSelectedIntoNearestIfv,
    disembarkSelectedIfvs,
    issueAllyCqbPing,
    executeSupport,
    step,
    startCqbBattle,
    endCqbPlanningPhase,
    restartCqbBattle,
    exitCqbMode,
    saveCqbAutosave,
    hasCqbAutosave,
    getCqbAutosaveMeta,
    resumeCqbAutosave
  };
})();
