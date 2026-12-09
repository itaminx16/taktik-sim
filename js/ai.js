(function () {
  "use strict";

  window.Taktik = window.Taktik || {};

  const cfg = window.Taktik.config;
  const state = window.Taktik.state;

  function m() { return window.Taktik.map; }
  function c() { return window.Taktik.combat; }
  function ui() { return window.Taktik.ui; }

  const BATTALION_CAPS = {
    inf: 3,
    mech: 3,
    arm: 2,
    art: 2,
    mlrs: 1,
    ad: 1,
    rec: 1,
    ew: 1,
    heli: 1
  };

  let legacyStrikeCooldown = 25;

  function computeRearSpawnPos(anchor, faction) {
    let nearestEnemy = null;
    let bestD = Infinity;
    for (const e of state.units) {
      if (e.faction === faction) continue;
      const d = m().distMeters(anchor.lat, anchor.lng, e.lat, e.lng);
      if (d < bestD) {
        bestD = d;
        nearestEnemy = e;
      }
    }
    let awayAngle = faction === "red" ? Math.PI * 0.5 : -Math.PI * 0.5;
    if (nearestEnemy) {
      const cosLat = Math.cos((anchor.lat * Math.PI) / 180) || 1;
      const dLat = (anchor.lat - nearestEnemy.lat) * 111320;
      const dLng = (anchor.lng - nearestEnemy.lng) * 111320 * cosLat;
      awayAngle = Math.atan2(dLng, dLat);
    }
    const spread = (Math.random() - 0.5) * 0.9;
    const dist = 1100 + Math.random() * 550;
    return m().offsetLatLng(anchor.lat, anchor.lng, dist, awayAngle + spread);
  }

  function stepLegacy1v1Ai(simDt) {
    legacyStrikeCooldown = Math.max(0, legacyStrikeCooldown - simDt);
    state.aiTimer -= simDt;
    if (state.aiTimer > 0) return;
    const diff = cfg.getDifficultyDef ? cfg.getDifficultyDef() : { aiTickMult: 1 };
    state.aiTimer = cfg.AI_CONFIG.tickSec * diff.aiTickMult;

    const redHqs = state.units.filter((u) => u.faction === "red" && cfg.UNIT_DEFS[u.type].isHq);
    if (redHqs.length === 0) return;
    const mainHq = redHqs[0];
    const rearHq = redHqs.find((u) => u.type === "hq_corps" || u.type === "hq_bde") || mainHq;
    const redUnits = state.units.filter((u) => u.faction === "red");
    const combatCount = redUnits.filter((u) => !cfg.UNIT_DEFS[u.type].isHq).length;
    const hasRiver = state.terrain && Array.isArray(state.terrain.rivers) && state.terrain.rivers.length > 0;

    let spawnedNow = false;
    if (!redUnits.some((u) => u.type === "hq_bn") && state.ou.red >= cfg.UNIT_DEFS.hq_bn.cost) {
      state.ou.red -= cfg.UNIT_DEFS.hq_bn.cost;
      const [bLat, bLng] = m().offsetLatLng(rearHq.lat, rearHq.lng, 9000, -Math.PI * 0.55);
      c().createUnit({
        faction: "red", ownerId: "red_bot_1", type: "hq_bn", name: "ШБ-1(Ч)",
        lat: bLat, lng: bLng, hqMode: "attack", parentHqId: rearHq.id
      });
      spawnedNow = true;
    } else if (combatCount < (cfg.AI_CONFIG.maxTotalCombat1v1 || 9)) {
      const bnAnchor = redUnits.find((u) => u.type === "hq_bn") || mainHq;
      const plan = hasRiver
        ? ["ad", "rec", "inf", "eng", "mech", "art", "arm", "ew", "heli"]
        : ["ad", "rec", "inf", "mech", "art", "arm", "ew", "heli"];
      for (const t of plan) {
        const cnt = redUnits.filter((u) => u.type === t).length;
        const lim = cfg.AI_CONFIG.maxLimits[t] || cfg.AI_CONFIG.maxLimits.default;
        if (cnt < lim && state.ou.red >= cfg.UNIT_DEFS[t].cost) {
          state.ou.red -= cfg.UNIT_DEFS[t].cost;
          const [uLat, uLng] = computeRearSpawnPos(rearHq, "red");
          const spawned = c().createUnit({
            faction: "red", ownerId: "red_bot_1", type: t, lat: uLat, lng: uLng, parentHqId: bnAnchor.id,
            manualOverride: Boolean(cfg.UNIT_DEFS[t].support)
          });
          if (!cfg.UNIT_DEFS[t].support) spawned.stance = "assault";
          spawnedNow = true;
          break;
        }
      }
    }

    // Тактичне управління для 1v1: перестановка арти, інженери-понтонери, удари FPV/дим, штурм вузлів
    const bnHq = redUnits.find((u) => u.type === "hq_bn") || mainHq;
    const uncapturedNodes = state.activeNodes.filter((n) => n.owner !== "red");
    const spottedBlue = state.units.filter((e) => e.faction === "blue" && c().canFactionSpotTarget("red", e));
    const terr = window.Taktik.terrain;

    // Тактичні удари Червоного КСП при достатній економіці
    if (legacyStrikeCooldown <= 0 && state.ou.red >= 240 && spottedBlue.length >= 2) {
      const target = spottedBlue.find((b) => ["arm", "art", "mlrs", "ad"].includes(b.type)) || spottedBlue[0];
      if (target) {
        state.ou.red -= cfg.SUPPORT_COSTS.fpv;
        legacyStrikeCooldown = Math.round(36 * diff.aiTickMult);
        c().spawnProjectile(mainHq, target.lat, target.lng, cfg.ARTY_CONFIG.fpv.dmg * (diff.enemyDmgMult || 1), false, "fpv");
        ui().addLog(`Ворожий FPV-удар у район ${target.name}!`, "warn");
      }
    }

    for (const u of redUnits) {
      const def = cfg.UNIT_DEFS[u.type];
      if (def.isHq) continue;

      if (u.type === "eng" && !u.pontoonBuild && hasRiver && terr) {
        const nearRiver = terr.findNearestRiverPoint(u.lat, u.lng, 1600);
        const nearCrossing = terr.findNearestIntactCrossing(u.lat, u.lng, 3200);
        if (nearRiver && !nearCrossing && state.ou.red >= cfg.ENGINEER_CONFIG.pontoonCost) {
          c().engineerBuildPontoon(u);
          continue;
        }
      }

      if ((u.type === "art" || u.type === "mlrs") && u.counterBatteryTimer > 0 && u.targetLat === null) {
        const [nLat, nLng] = m().offsetLatLng(u.lat, u.lng, 1300, Math.random() * Math.PI * 2);
        u.targetLat = nLat;
        u.targetLng = nLng;
        u.fireAreaPos = null;
        continue;
      }

      if ((u.type === "ad" || u.type === "ew") && u.targetLat === null && bnHq) {
        if (m().distMeters(u.lat, u.lng, bnHq.lat, bnHq.lng) > 3500) {
          const [pLat, pLng] = m().offsetLatLng(bnHq.lat, bnHq.lng, 1200, Math.random() * Math.PI * 2);
          u.targetLat = pLat;
          u.targetLng = pLng;
        }
        continue;
      }

      if (!def.support && u.type !== "rec" && !u.manualOverride) {
        if (u.hp < u.maxHp * 0.30 && bnHq && m().distMeters(u.lat, u.lng, bnHq.lat, bnHq.lng) > 2200) {
          u.stance = "march";
          u.targetUnitId = null;
          u.targetLat = bnHq.lat;
          u.targetLng = bnHq.lng;
          continue;
        }

        if (u.targetLat === null && u.targetUnitId === null) {
          if (uncapturedNodes.length > 0) {
            const sortedNodes = [...uncapturedNodes].sort((a, b) =>
              m().distMeters(u.lat, u.lng, a.lat, a.lng) - m().distMeters(u.lat, u.lng, b.lat, b.lng)
            );
            const node = sortedNodes[0];
            if (m().distMeters(u.lat, u.lng, node.lat, node.lng) > 950) {
              const [tLat, tLng] = m().offsetLatLng(node.lat, node.lng, 350, Math.random() * Math.PI * 2);
              u.stance = "assault";
              u.targetLat = tLat;
              u.targetLng = tLng;
              continue;
            }
          }
          if (spottedBlue.length > 0) {
            const sortedFoes = [...spottedBlue].sort((a, b) =>
              m().distMeters(u.lat, u.lng, a.lat, a.lng) - m().distMeters(u.lat, u.lng, b.lat, b.lng)
            );
            u.stance = "assault";
            u.targetUnitId = sortedFoes[0].id;
            u.targetLat = sortedFoes[0].lat;
            u.targetLng = sortedFoes[0].lng;
          }
        }
      }
    }
    return spawnedNow;
  }

  function stepCommanderProduction(cmd) {
    const ownedUnits = state.units.filter((u) => u.ownerId === cmd.id);
    const sharedCorps = state.units.find((u) => u.faction === cmd.faction && u.type === "hq_corps");
    const bnHq = ownedUnits.find((u) => u.type === "hq_bn");

    if (!bnHq) {
      if (sharedCorps && cmd.ou >= cfg.UNIT_DEFS.hq_bn.cost) {
        cmd.ou -= cfg.UNIT_DEFS.hq_bn.cost;
        const dirAngle = cmd.faction === "blue" ? Math.PI * 0.5 : -Math.PI * 0.5;
        const laneLat = cmd.laneLat !== undefined ? cmd.laneLat : sharedCorps.lat;
        const [, tLng] = m().offsetLatLng(laneLat, sharedCorps.lng, 10000, dirAngle);
        c().createUnit({
          faction: cmd.faction,
          ownerId: cmd.id,
          type: "hq_bn",
          name: cmd.hqName || cmd.name,
          lat: laneLat,
          lng: tLng,
          hqMode: "attack",
          parentHqId: sharedCorps.id
        });
        ui().addLog(`${cmd.name} розгорнув новий Штаб Батальйону`, cmd.faction === "blue" ? "air" : "warn");
      }
      return;
    }

    const anchor = bnHq;
    const doctrineList = cfg.DOCTRINES[cmd.doctrine] || cfg.DOCTRINES.balanced;
    for (const typeKey of doctrineList) {
      const def = cfg.UNIT_DEFS[typeKey];
      const cnt = ownedUnits.filter((u) => u.type === typeKey).length;
      const cap = BATTALION_CAPS[typeKey] || 1;
      if (cnt < cap && cmd.ou >= def.cost) {
        cmd.ou -= def.cost;
        const spawnBase = (sharedCorps && m().distMeters(sharedCorps.lat, sharedCorps.lng, anchor.lat, anchor.lng) <= 25000)
          ? sharedCorps
          : anchor;
        const [uLat, uLng] = computeRearSpawnPos(spawnBase, cmd.faction);
        const tag = cmd.shortTag || "";
        const spawned = c().createUnit({
          faction: cmd.faction,
          ownerId: cmd.id,
          type: typeKey,
          name: tag ? `${def.short}(${tag})` : undefined,
          lat: uLat,
          lng: uLng,
          parentHqId: anchor.id,
          manualOverride: Boolean(def.support)
        });
        if (!def.support) spawned.stance = "assault";
        return;
      }
    }
  }

  function stepCommanderTactics(cmd) {
    const ownedUnits = state.units.filter((u) => u.ownerId === cmd.id);
    const bnHq = ownedUnits.find((u) => u.type === "hq_bn")
      || state.units.find((u) => u.faction === cmd.faction && u.type === "hq_corps");
    if (!bnHq) return;

    const enemies = state.units.filter((e) => e.faction !== cmd.faction && c().canFactionSpotTarget(cmd.faction, e));

    // Артилерійська контрбатарейна зміна позиції та підтримка за запитом союзників
    for (const u of ownedUnits) {
      if ((u.type === "art" || u.type === "mlrs") && u.counterBatteryTimer > 0 && u.targetLat === null) {
        const [nLat, nLng] = m().offsetLatLng(u.lat, u.lng, 1200, Math.random() * Math.PI * 2);
        u.targetLat = nLat;
        u.targetLng = nLng;
        u.fireAreaPos = null;
      } else if (
        (u.type === "art" || u.type === "mlrs") &&
        cmd.allyOrder &&
        cmd.allyOrder.type === "arty"
      ) {
        const def = cfg.UNIT_DEFS[u.type];
        const d = m().distMeters(u.lat, u.lng, cmd.allyOrder.lat, cmd.allyOrder.lng);
        if (d >= def.minRange && d <= def.range) {
          u.fireAreaPos = { lat: cmd.allyOrder.lat, lng: cmd.allyOrder.lng };
        }
      }
    }

    // Прикриття штабу підрозділами ППО/РЕБ
    for (const u of ownedUnits) {
      if ((u.type === "ad" || u.type === "ew") && u.targetLat === null) {
        const dHq = m().distMeters(u.lat, u.lng, bnHq.lat, bnHq.lng);
        if (dHq > 3200) {
          const [pLat, pLng] = m().offsetLatLng(bnHq.lat, bnHq.lng, 1200, Math.random() * Math.PI * 2);
          u.targetLat = pLat;
          u.targetLng = pLng;
        }
      }
    }

    // Пошук цілі в секторі для маневрених підрозділів
    const combatUnits = ownedUnits.filter((u) => !cfg.UNIT_DEFS[u.type].isHq && !cfg.UNIT_DEFS[u.type].support && u.type !== "rec");
    if (combatUnits.length === 0) return;

    if (cmd.allyOrder && (cmd.allyOrder.type === "attack" || cmd.allyOrder.type === "defend")) {
      combatUnits.forEach((u, idx) => {
        const [tLat, tLng] = m().offsetLatLng(cmd.allyOrder.lat, cmd.allyOrder.lng, 600 + (idx % 3) * 350, idx * 1.4);
        u.stance = cmd.allyOrder.type === "defend" ? "defend" : "assault";
        u.targetUnitId = null;
        u.targetLat = tLat;
        u.targetLng = tLng;
      });
      return;
    }

    const uncapturedNodes = state.activeNodes.filter((n) => n.owner !== cmd.faction);
    let sectorNode = null;
    if (uncapturedNodes.length > 0) {
      const sorted = [...uncapturedNodes].sort((a, b) => {
        const dA = m().distMeters(cmd.laneLat !== undefined ? cmd.laneLat : bnHq.lat, bnHq.lng, a.lat, a.lng);
        const dB = m().distMeters(cmd.laneLat !== undefined ? cmd.laneLat : bnHq.lat, bnHq.lng, b.lat, b.lng);
        return dA - dB;
      });
      sectorNode = sorted[0];
    }

    for (const u of combatUnits) {
      if (u.targetLat !== null || u.targetUnitId !== null) continue;

      if (u.hp < u.maxHp * 0.35 && bnHq) {
        u.stance = "march";
        u.targetUnitId = null;
        u.targetLat = bnHq.lat;
        u.targetLng = bnHq.lng;
        continue;
      }

      if (sectorNode && m().distMeters(u.lat, u.lng, sectorNode.lat, sectorNode.lng) > 900) {
        const [tLat, tLng] = m().offsetLatLng(sectorNode.lat, sectorNode.lng, 450, Math.random() * Math.PI * 2);
        u.stance = "assault";
        u.targetUnitId = null;
        u.targetLat = tLat;
        u.targetLng = tLng;
      } else if (enemies.length > 0) {
        enemies.sort((a, b) => m().distMeters(u.lat, u.lng, a.lat, a.lng) - m().distMeters(u.lat, u.lng, b.lat, b.lng));
        u.stance = "assault";
        u.targetUnitId = enemies[0].id;
        u.targetLat = enemies[0].lat;
        u.targetLng = enemies[0].lng;
      }
    }
  }

  function stepAllCommanders(simDt) {
    if (state.mode !== "operation" || !state.aiStarted) return;

    if (state.battleFormat === "1v1" || state.commanders.length === 0) {
      stepLegacy1v1Ai(simDt);
      return;
    }

    for (const cmd of state.commanders) {
      if (cmd.allyOrder) {
        cmd.allyOrder.timer -= simDt;
        if (cmd.allyOrder.timer <= 0) cmd.allyOrder = null;
      }
      if (cmd.isPlayer) continue;

      cmd.aiTimer -= simDt;
      if (cmd.aiTimer > 0) continue;
      const diff = cfg.getDifficultyDef ? cfg.getDifficultyDef() : { aiTickMult: 1 };
      cmd.aiTimer = cfg.AI_CONFIG.tickSec * (cmd.faction === "red" ? diff.aiTickMult : 1.0);

      stepCommanderProduction(cmd);
      stepCommanderTactics(cmd);
    }
  }

  function tickCommanderEconomy(share) {
    const diff = cfg.getDifficultyDef ? cfg.getDifficultyDef() : { enemyEcoMult: 1 };
    if (state.battleFormat === "1v1" || state.commanders.length === 0) {
      ["blue", "red"].forEach((fac) => {
        const hasHq = state.units.some((u) => u.faction === fac && cfg.UNIT_DEFS[u.type].isHq);
        if (!hasHq) return;
        const nodeBonus = state.activeNodes.filter((n) => n.owner === fac).length * cfg.ECONOMY_CONFIG.nodeIncome;
        const logBonus = fac === "blue" ? state.logisticsBonus : 0;
        const rawInc = cfg.ECONOMY_CONFIG.baseIncome + Math.round(share[fac] * cfg.ECONOMY_CONFIG.territoryFactor) + nodeBonus + logBonus;
        const diffMult = fac === "red" ? diff.enemyEcoMult : 1.0;
        const inc = Math.round(rawInc * state.ecoMultiplier * diffMult);
        state.ou[fac] += inc;
        if (fac === "blue") state.lastIncome = inc;
      });
      return;
    }

    for (const cmd of state.commanders) {
      const hasSharedCorps = state.units.some((u) => u.faction === cmd.faction && u.type === "hq_corps");
      const hasOwnHq = state.units.some((u) => u.ownerId === cmd.id && cfg.UNIT_DEFS[u.type].isHq);
      if (!hasSharedCorps && !hasOwnHq) continue;

      const nodeBonus = state.activeNodes.filter((n) => n.owner === cmd.faction).length * cfg.ECONOMY_CONFIG.nodeIncome;
      const logBonus = cmd.faction === "blue" ? state.logisticsBonus : 0;
      const rawInc = cfg.ECONOMY_CONFIG.baseIncome + Math.round(share[cmd.faction] * cfg.ECONOMY_CONFIG.territoryFactor) + nodeBonus + logBonus;
      const diffMult = cmd.faction === "red" ? diff.enemyEcoMult : 1.0;
      const inc = Math.round(rawInc * state.ecoMultiplier * diffMult);

      if (cmd.isPlayer) {
        state.ou.blue += inc;
        cmd.ou = state.ou.blue;
        state.lastIncome = inc;
      } else {
        cmd.ou += inc;
      }
    }
  }

  function issueAllyPing(type, lat, lng) {
    const allies = state.commanders.filter((cmd) => cmd.faction === "blue" && !cmd.isPlayer);
    if (allies.length === 0) {
      ui().toast("Немає союзних батальйонів у цьому режимі");
      return;
    }

    let targets = [];
    if (type === "arty") {
      targets = allies.filter((cmd) =>
        state.units.some((u) => u.ownerId === cmd.id && (u.type === "art" || u.type === "mlrs") &&
          m().distMeters(u.lat, u.lng, lat, lng) <= cfg.UNIT_DEFS[u.type].range)
      );
      if (targets.length === 0) targets = [allies[0]];
    } else {
      allies.sort((a, b) => {
        const hqA = state.units.find((u) => u.ownerId === a.id && u.type === "hq_bn");
        const hqB = state.units.find((u) => u.ownerId === b.id && u.type === "hq_bn");
        const dA = hqA ? m().distMeters(hqA.lat, hqA.lng, lat, lng) : 999999;
        const dB = hqB ? m().distMeters(hqB.lat, hqB.lng, lat, lng) : 999999;
        return dA - dB;
      });
      targets = [allies[0]];
    }

    targets.forEach((cmd) => {
      cmd.allyOrder = { type, lat, lng, timer: 45 };
      cmd.aiTimer = Math.min(cmd.aiTimer, 0.5);
    });

    const label = type === "attack" ? "🎯 СОЮЗ-ШТУРМ" : type === "defend" ? "🛡️ СОЮЗ-ОБОРОНА" : "💥 СОЮЗ-АРТА";
    state.allyPings.push({ type, lat, lng, timer: 12, label });

    const names = targets.map((x) => x.name).join(", ");
    const msg = type === "attack"
      ? `${names}: прийнято! Переходимо у штурм вказаного рубежу.`
      : type === "defend"
      ? `${names}: прийнято! Висуваємось для прикриття флангу.`
      : `${names}: прийнято! Наводимо артилерію на ціль.`;
    ui().addLog(msg, "air");
    ui().toast(msg);
  }

  window.Taktik.ai = {
    stepAllCommanders,
    stepCommanderProduction,
    stepCommanderTactics,
    tickCommanderEconomy,
    issueAllyPing
  };
})();
