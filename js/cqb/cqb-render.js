(function () {
  "use strict";

  window.Taktik = window.Taktik || {};

  const cCfg = window.Taktik.cqbConfig;
  const cState = window.Taktik.cqbState;

  function m() { return window.Taktik.map; }
  function eng() { return window.Taktik.cqbEngine; }

  const lastSquadBadges = [];
  let cqbFogCanvas = null;
  let cqbFogCtx = null;

  function renderCqbFogOverlay(ctx) {
    const state = window.Taktik.state;
    if (!state || !state.fogOfWar || typeof document === "undefined" || typeof ctx.drawImage !== "function") return;
    const cw = (ctx.canvas && ctx.canvas.width) || window.innerWidth;
    const ch = (ctx.canvas && ctx.canvas.height) || window.innerHeight;
    const fw = Math.max(64, Math.floor(cw * 0.5));
    const fh = Math.max(64, Math.floor(ch * 0.5));
    if (!cqbFogCanvas) {
      cqbFogCanvas = document.createElement("canvas");
      cqbFogCtx = cqbFogCanvas.getContext("2d");
    }
    if (!cqbFogCtx || typeof cqbFogCtx.createRadialGradient !== "function") return;
    if (cqbFogCanvas.width !== fw) cqbFogCanvas.width = fw;
    if (cqbFogCanvas.height !== fh) cqbFogCanvas.height = fh;

    cqbFogCtx.globalCompositeOperation = "source-over";
    cqbFogCtx.clearRect(0, 0, fw, fh);
    cqbFogCtx.fillStyle = "rgba(6, 10, 18, 0.36)";
    cqbFogCtx.fillRect(0, 0, fw, fh);

    cqbFogCtx.globalCompositeOperation = "destination-out";
    const punch = (lat, lng, radiusM) => {
      const p = m().latLngToPt(lat, lng);
      const rPx = Math.max(24, m().metersToPx(lat, lng, radiusM)) * 0.5;
      const sx = p.x * 0.5;
      const sy = p.y * 0.5;
      if (sx + rPx < 0 || sy + rPx < 0 || sx - rPx > fw || sy - rPx > fh) return;
      const grad = cqbFogCtx.createRadialGradient(sx, sy, rPx * 0.55, sx, sy, rPx);
      grad.addColorStop(0, "rgba(0, 0, 0, 1)");
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      cqbFogCtx.fillStyle = grad;
      cqbFogCtx.beginPath();
      cqbFogCtx.arc(sx, sy, rPx, 0, Math.PI * 2);
      cqbFogCtx.fill();
    };

    for (let i = 0; i < cState.entities.length; i++) {
      const u = cState.entities[i];
      if (u.faction !== "blue" || u.status !== "alive") continue;
      const r = cCfg.CQB_ROLES[u.role] || {};
      const sight = Math.max(240, (r.range || 180) * 1.2);
      punch(u.lat, u.lng, sight);
    }
    if (cState.ewTimers.red <= 0) {
      for (let i = 0; i < cState.drones.length; i++) {
        const dr = cState.drones[i];
        if (dr.faction === "blue") punch(dr.lat, dr.lng, dr.reconRadius || 360);
      }
    }

    cqbFogCtx.globalCompositeOperation = "source-over";
    ctx.drawImage(cqbFogCanvas, 0, 0, cw, ch);
  }

  function drawCoverShield(ctx, x, y, size) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#10b981";
    ctx.strokeStyle = "#ecfdf5";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -size * 0.65);
    ctx.lineTo(size * 0.6, -size * 0.35);
    ctx.lineTo(size * 0.5, size * 0.35);
    ctx.lineTo(0, size * 0.72);
    ctx.lineTo(-size * 0.5, size * 0.35);
    ctx.lineTo(-size * 0.6, -size * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function paletteColors(palette) {
    if (palette === "ally") return { main: "#14b8a6", stroke: "#99f6e4", dark: "#115e59" };
    if (palette === "red")  return { main: "#ef4444", stroke: "#fee2e2", dark: "#991b1b" };
    return { main: "#3b82f6", stroke: "#dbeafe", dark: "#1d4ed8" };
  }

  function drawRoleShape(ctx, symbol, x, y, r, palette) {
    ctx.save();
    ctx.translate(x, y);
    const pal = paletteColors(palette);
    ctx.fillStyle = pal.main;
    ctx.strokeStyle = pal.stroke;
    ctx.lineWidth = 1.2;

    if (symbol === "tri" || symbol === "chevron") {
      ctx.fillStyle = symbol === "chevron" ? (palette === "red" ? "#fb923c" : "#2dd4bf") : pal.main;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.25);
      ctx.lineTo(r * 1.1, r * 0.95);
      ctx.lineTo(-r * 1.1, r * 0.95);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (symbol === "diamond" || symbol === "diamond2") {
      ctx.fillStyle = symbol === "diamond2" ? (palette === "red" ? "#f97316" : "#38bdf8") : (palette === "red" ? "#f87171" : pal.main);
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.3);
      ctx.lineTo(r * 1.1, 0);
      ctx.lineTo(0, r * 1.3);
      ctx.lineTo(-r * 1.1, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (symbol === "cross") {
      ctx.fillStyle = palette === "red" ? "#f43f5e" : "#a855f7";
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-r * 1.4, 0); ctx.lineTo(r * 1.4, 0);
      ctx.moveTo(0, -r * 1.4); ctx.lineTo(0, r * 1.4);
      ctx.stroke();
    } else if (symbol === "medic") {
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#dc2626";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-r * 0.65, 0); ctx.lineTo(r * 0.65, 0);
      ctx.moveTo(0, -r * 0.65); ctx.lineTo(0, r * 0.65);
      ctx.stroke();
    } else if (symbol === "arc" || symbol === "mortar" || symbol === "drone") {
      ctx.fillStyle = symbol === "drone" ? (palette === "red" ? "#fb7185" : "#22d3ee") : (palette === "red" ? "#fb923c" : "#818cf8");
      ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeRect(-r, -r, r * 2, r * 2);
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawVehicle(ctx, e, pt, pxPerM, isSelected, palette) {
    const r = cCfg.CQB_ROLES[e.role];
    const pal = paletteColors(palette);
    const len = Math.max(14, (e.role === "tank" ? 18 : 15) * Math.min(1.6, Math.max(0.75, pxPerM * 1.1)));
    const wid = len * 0.58;

    if (isSelected) {
      const rngPx = m().metersToPx(e.lat, e.lng, r.range);
      ctx.strokeStyle = "rgba(96, 165, 250, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, rngPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = e.sectorLock ? "#10b981" : "rgba(52, 211, 153, 0.72)";
      ctx.lineWidth = e.sectorLock ? 3.0 : 2.2;
      const arcAngle = e.sectorLock && e.facingAngle !== null ? e.facingAngle : e.heading;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, len * (e.sectorLock ? 1.15 : 0.95), -arcAngle - 0.88, -arcAngle + 0.88);
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(-e.heading);

    ctx.fillStyle = pal.dark;
    ctx.strokeStyle = isSelected ? "#facc15" : pal.stroke;
    ctx.lineWidth = isSelected ? 2.2 : 1.4;
    ctx.fillRect(-len * 0.5, -wid * 0.5, len, wid);
    ctx.strokeRect(-len * 0.5, -wid * 0.5, len, wid);

    ctx.fillStyle = pal.main;
    ctx.beginPath();
    ctx.arc(0, 0, wid * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = e.role === "tank" ? 2.4 : 1.7;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(len * (e.role === "tank" ? 0.78 : 0.62), 0);
    ctx.stroke();
    ctx.restore();

    const barW = 24;
    const hpPct = Math.max(0, e.hp / e.maxHp);
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(pt.x - barW * 0.5, pt.y - wid - 8, barW, 3.5);
    ctx.fillStyle = hpPct > 0.5 ? "#22c55e" : hpPct > 0.25 ? "#f59e0b" : "#ef4444";
    ctx.fillRect(pt.x - barW * 0.5, pt.y - wid - 8, barW * hpPct, 3.5);

    if (e.trackDamaged) {
      ctx.fillStyle = "#f59e0b";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("🔧", pt.x, pt.y - wid - 12);
    }

    if (e.role === "ifv" && e.passengers && e.passengers.length > 0) {
      ctx.fillStyle = "rgba(16, 185, 129, 0.9)";
      ctx.font = "bold 9.5px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`🚐${e.passengers.length}/8`, pt.x, pt.y + wid * 0.5 + 11);
    }
  }

  function drawWreck(ctx, w, pt, pxPerM, nowSec) {
    const len = Math.max(13, (w.role === "tank" ? 17 : 14) * Math.min(1.5, Math.max(0.75, pxPerM * 1.05)));
    const wid = len * 0.56;
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(-(w.heading || 0));
    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 1.2;
    ctx.fillRect(-len * 0.5, -wid * 0.5, len, wid);
    ctx.strokeRect(-len * 0.5, -wid * 0.5, len, wid);
    ctx.strokeStyle = "#ea580c";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-len * 0.28, -wid * 0.25); ctx.lineTo(len * 0.28, wid * 0.25);
    ctx.moveTo(len * 0.28, -wid * 0.25); ctx.lineTo(-len * 0.28, wid * 0.25);
    ctx.stroke();
    ctx.restore();

    const pShift = ((nowSec * 0.7 + (w.smokePhase || 0)) % 1);
    ctx.fillStyle = `rgba(148, 163, 184, ${(1 - pShift) * 0.42})`;
    ctx.beginPath();
    ctx.arc(pt.x + Math.sin(nowSec * 2 + (w.smokePhase || 0)) * 3, pt.y - 4 - pShift * 14, 3 + pShift * 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function render(ctx, nowSec) {
    lastSquadBadges.length = 0;
    const pxPerM = Math.max(0.25, m().metersToPx(cState.center.lat, cState.center.lng, 10) / 10);

    ctx.save();
    if (cState.shakeTime > 0 && cState.shakeIntensity > 0) {
      const mag = cState.shakeIntensity * Math.min(1, cState.shakeTime / 0.25);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    // 1. Чисті орієнтири захоплення без намальованих квадратів будівель (бій на реальній Google Карті)
    for (let i = 0; i < cState.objectives.length; i++) {
      const obj = cState.objectives[i];
      const pt = m().latLngToPt(obj.lat, obj.lng);
      const ringPx = Math.max(16, m().metersToPx(obj.lat, obj.lng, 48));
      const strokeCol = obj.owner === "blue" ? "#60a5fa" : obj.owner === "red" ? "#f87171" : "#eab308";

      ctx.strokeStyle = strokeCol;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, ringPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;

      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = strokeCol;
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("★", pt.x, pt.y + 0.5);
      ctx.textBaseline = "alphabetic";

      ctx.fillStyle = obj.owner === "blue" ? "#bfdbfe" : obj.owner === "red" ? "#fecaca" : "#fef08a";
      ctx.font = "bold 10.5px sans-serif";
      ctx.fillText(obj.name, pt.x, pt.y + 22);
    }

    // 2. Димові завіси (блокують прямий огляд), уламки підбитої техніки та зони артударів
    for (let i = 0; i < (cState.wrecks || []).length; i++) {
      const w = cState.wrecks[i];
      drawWreck(ctx, w, m().latLngToPt(w.lat, w.lng), pxPerM, nowSec);
    }

    for (let i = 0; i < (cState.scheduledStrikes || []).length; i++) {
      const st = cState.scheduledStrikes[i];
      if (st.delay > 2.6 || !eng().fromLocalMeters) continue;
      const [sLat, sLng] = eng().fromLocalMeters(st.mx, st.my);
      const pt = m().latLngToPt(sLat, sLng);
      const radPx = Math.max(12, m().metersToPx(sLat, sLng, 36));
      const pulse = 0.55 + 0.4 * Math.sin(nowSec * 12);
      ctx.strokeStyle = `rgba(239, 68, 68, ${pulse})`;
      ctx.fillStyle = "rgba(239, 68, 68, 0.10)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (let i = 0; i < cState.smokes.length; i++) {
      const sm = cState.smokes[i];
      const pt = m().latLngToPt(sm.lat, sm.lng);
      const radPx = m().metersToPx(sm.lat, sm.lng, sm.radius);
      ctx.fillStyle = "rgba(148, 163, 184, 0.42)";
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(226, 232, 240, 0.55)";
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 2b. Туман війни в CQB (затінення поза зоною огляду бійців і дронів)
    renderCqbFogOverlay(ctx);

    // 3. Лінії наказів та сектори обстрілу для виділених юнітів гравця
    cState.selectedIds.forEach((id) => {
      const u = cState.entities.find((x) => x.id === id && x.status === "alive");
      if (!u) return;
      const p1 = m().latLngToPt(u.lat, u.lng);

      if (u.sectorLock && u.facingAngle !== null && !cCfg.CQB_ROLES[u.role].isVehicle) {
        const rngPx = Math.min(130, m().metersToPx(u.lat, u.lng, cCfg.CQB_ROLES[u.role].range));
        const basePt = u.targetLat !== null ? m().latLngToPt(u.targetLat, u.targetLng) : p1;
        ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
        ctx.strokeStyle = "rgba(52, 211, 153, 0.65)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(basePt.x, basePt.y);
        ctx.arc(basePt.x, basePt.y, rngPx, -u.facingAngle - 0.78, -u.facingAngle + 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      if (u.targetLat === null) return;
      const p2 = m().latLngToPt(u.targetLat, u.targetLng);
      ctx.strokeStyle = "rgba(96, 165, 250, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);
    });

    // 4. Бійці (Сині — гравець, Бірюзові — союзні роти, Червоні — противник)
    const soldierR = Math.max(3.3, Math.min(5.2, pxPerM * 3.8));
    const squadCentroids = {};

    for (let i = 0; i < cState.entities.length; i++) {
      const e = cState.entities[i];
      if (e.status === "kia" || e.status === "embarked") continue;
      if (e.faction === "red" && !eng().isSpottedByFaction(e, "blue")) continue;

      const pt = m().latLngToPt(e.lat, e.lng);
      const palette = e.faction === "red" ? "red" : (e.companyId === "blue_player" ? "blue" : "ally");
      const isSelected = cState.selectedIds.has(e.id);
      const roleDef = cCfg.CQB_ROLES[e.role];

      if (e.status === "wounded") {
        ctx.fillStyle = "#1e293b";
        ctx.strokeStyle = "#f87171";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, soldierR * 0.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#f87171";
        ctx.font = "bold 9px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("+", pt.x, pt.y + 3);
        continue;
      }

      if (roleDef.isVehicle) {
        drawVehicle(ctx, e, pt, pxPerM, isSelected, palette);
      } else {
        if (isSelected) {
          ctx.strokeStyle = "#facc15";
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, soldierR + 3.2, 0, Math.PI * 2);
          ctx.stroke();
        }
        drawRoleShape(ctx, roleDef.symbol, pt.x, pt.y, soldierR, palette);

        if (e.inCover) {
          drawCoverShield(ctx, pt.x, pt.y - soldierR - 6, 5.0);
        } else if (e.suppression >= 60) {
          ctx.fillStyle = "#fbbf24";
          ctx.font = "bold 9px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("!", pt.x, pt.y - soldierR - 3);
        }
      }

      if (e.companyId === "blue_player" && e.maxSpecialAmmo > 0 && e.specialAmmo <= 0) {
        ctx.fillStyle = "rgba(220, 38, 38, 0.9)";
        ctx.font = "bold 8px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("0БК", pt.x, pt.y + soldierR + 10);
      }

      if (e.companyId === "blue_player" && e.status === "alive") {
        if (!squadCentroids[e.squadId]) {
          squadCentroids[e.squadId] = {
            squadId: e.squadId,
            squadName: e.squadName,
            sumX: 0,
            sumY: 0,
            count: 0,
            inCover: 0,
            selectedCount: 0,
            isVehicle: roleDef.isVehicle
          };
        }
        const g = squadCentroids[e.squadId];
        g.sumX += pt.x;
        g.sumY += pt.y;
        g.count++;
        if (e.inCover) g.inCover++;
        if (isSelected) g.selectedCount++;
        if (e.passengers && e.passengers.length > 0) g.passengers = e.passengers.length;
      }
    }

    // 4b. Примарні контакти "?" (останнє відоме положення ворога, що зник з огляду)
    const ghosts = cState.ghostContacts || {};
    Object.keys(ghosts).forEach((gid) => {
      const gc = ghosts[gid];
      const ent = cState.entities.find((x) => x.id === gid && x.status === "alive");
      if (!ent || eng().isSpottedByFaction(ent, "blue")) return;
      const pt = m().latLngToPt(gc.lat, gc.lng);
      const alpha = Math.max(0.2, Math.min(0.75, (gc.timer || 1) / 9));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(127, 29, 29, 0.85)";
      ctx.strokeStyle = "#f87171";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, gc.isVehicle ? 8.5 : 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fecaca";
      ctx.font = "bold 9.5px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", pt.x, pt.y + 0.5);
      ctx.restore();
    });

    // 5. Дрони БПЛА/FPV в повітрі
    for (let i = 0; i < cState.drones.length; i++) {
      const dr = cState.drones[i];
      if (dr.faction === "red" && cState.ewTimers.blue > 0) continue;
      const pt = m().latLngToPt(dr.lat, dr.lng);
      const hideEnemyDome = dr.faction === "red" && window.Taktik.state && window.Taktik.state.fogOfWar;
      if (!hideEnemyDome) {
        const rPx = m().metersToPx(dr.lat, dr.lng, dr.reconRadius);
        ctx.strokeStyle = dr.faction === "blue" ? "rgba(34, 211, 238, 0.2)" : "rgba(251, 113, 133, 0.18)";
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, rPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.strokeStyle = dr.faction === "blue" ? "#22d3ee" : "#fb7185";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(pt.x - 5, pt.y - 5); ctx.lineTo(pt.x + 5, pt.y + 5);
      ctx.moveTo(pt.x + 5, pt.y - 5); ctx.lineTo(pt.x - 5, pt.y + 5);
      ctx.stroke();
    }

    // 6. Координаційні пінги союзних рот
    for (let i = 0; i < cState.allyPings.length; i++) {
      const pg = cState.allyPings[i];
      const pt = m().latLngToPt(pg.lat, pg.lng);
      const pulse = 14 + Math.sin(nowSec * 5) * 4;
      ctx.strokeStyle = "#2dd4bf";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#5eead4";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(pg.label, pt.x, pt.y - pulse - 5);
    }

    // 7. Трасери, мінометні міни та вибухи
    for (let i = 0; i < cState.tracers.length; i++) {
      const tr = cState.tracers[i];
      const p1 = m().latLngToPt(tr.x1, tr.y1);
      const p2 = m().latLngToPt(tr.x2, tr.y2);
      ctx.globalAlpha = Math.max(0, tr.alpha);
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = tr.width;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    for (let i = 0; i < cState.shells.length; i++) {
      const sh = cState.shells[i];
      const p1 = m().latLngToPt(sh.startLat, sh.startLng);
      const [eLat, eLng] = eng().fromLocalMeters(sh.mx, sh.my);
      const p2 = m().latLngToPt(eLat, eLng);
      const cx = p1.x + (p2.x - p1.x) * sh.progress;
      const cy = p1.y + (p2.y - p1.y) * sh.progress - Math.sin(sh.progress * Math.PI) * 28;
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < cState.explosions.length; i++) {
      const ex = cState.explosions[i];
      const pt = m().latLngToPt(ex.lat, ex.lng);
      ctx.globalAlpha = Math.max(0, ex.alpha * 0.75);
      ctx.fillStyle = ex.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, ex.r * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 8. Клікабельні мітки відділень гравця (без перевантаження карти: за замовчуванням лише техніка, виділені або при наближенні)
    const mapZoom = m().getMap() ? m().getMap().getZoom() : 15;
    const placedBoxes = [];
    Object.values(squadCentroids).forEach((g) => {
      if (!cState.showAllLabels && g.selectedCount === 0 && !g.isVehicle && mapZoom < 17) {
        return;
      }
      const cx = g.sumX / g.count;
      let cy = g.sumY / g.count - (g.isVehicle ? 22 : 18);
      const shield = g.inCover > 0 ? " 🛡" : "";
      const passTag = g.passengers > 0 ? ` [${g.passengers}/8]` : "";
      const txt = g.isVehicle ? `${g.squadName}${passTag}` : `${g.squadName} (${g.count})${shield}`;
      ctx.font = "bold 9.5px sans-serif";
      const w = ctx.measureText(txt).width + 10;
      const h = 15;
      const bx = cx - w * 0.5;
      let by = cy - h * 0.5;

      for (let attempt = 0; attempt < 6; attempt++) {
        const hit = placedBoxes.some((p) =>
          bx < p.x + p.w + 3 && bx + w + 3 > p.x && by < p.y + p.h + 2 && by + h + 2 > p.y
        );
        if (!hit) break;
        by += attempt % 2 === 0 ? -17 : 34;
        cy = by + h * 0.5;
      }
      placedBoxes.push({ x: bx, y: by, w, h });

      ctx.fillStyle = g.selectedCount > 0 ? "rgba(29, 78, 216, 0.92)" : "rgba(15, 23, 42, 0.78)";
      ctx.strokeStyle = g.selectedCount > 0 ? "#60a5fa" : "rgba(148, 163, 184, 0.5)";
      ctx.lineWidth = 1;
      ctx.fillRect(bx, by, w, h);
      ctx.strokeRect(bx, by, w, h);

      ctx.fillStyle = "#f1f5f9";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(txt, cx, cy + 0.5);
      ctx.textBaseline = "alphabetic";

      lastSquadBadges.push({ x: bx, y: by, w, h, squadId: g.squadId });
    });

    // 11. Індикатори бою за межами екрана (пульсуючі стрілки на межі)
    const cw = ctx.canvas.width;
    const ch = ctx.canvas.height;
    let edgeCount = 0;
    for (let i = 0; i < cState.entities.length && edgeCount < 5; i++) {
      const u = cState.entities[i];
      if (u.companyId !== "blue_player" || u.status !== "alive") continue;
      if (nowSec - (u.lastHitTime || 0) > 4.0) continue;
      const pt = m().latLngToPt(u.lat, u.lng);
      if (pt.x >= 20 && pt.x <= cw - 20 && pt.y >= 56 && pt.y <= ch - 122) continue;
      edgeCount++;
      const ex = Math.max(22, Math.min(cw - 22, pt.x));
      const ey = Math.max(66, Math.min(ch - 130, pt.y));
      const ang = Math.atan2(pt.y - ch * 0.5, pt.x - cw * 0.5);
      const pulseAlpha = 0.6 + 0.4 * Math.sin(nowSec * 8);
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(ang);
      ctx.globalAlpha = pulseAlpha;
      ctx.fillStyle = "#ef4444";
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-7, -7);
      ctx.lineTo(-7, 7);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    // 9. Спливаючі написи
    for (let i = 0; i < cState.floatingTexts.length; i++) {
      const ft = cState.floatingTexts[i];
      const pt = m().latLngToPt(ft.lat, ft.lng);
      ctx.globalAlpha = Math.max(0, Math.min(1, ft.alpha));
      ctx.fillStyle = ft.color || "#e2e8f0";
      ctx.font = "bold 10.5px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(ft.text, pt.x, pt.y - 14);
      ctx.globalAlpha = 1;
    }

    // 10. Рамка виділення мишкою
    if (cState.dragBox) {
      const db = cState.dragBox;
      const x = Math.min(db.startX, db.curX);
      const y = Math.min(db.startY, db.curY);
      const w = Math.abs(db.curX - db.startX);
      const h = Math.abs(db.curY - db.startY);
      ctx.fillStyle = "rgba(59, 130, 246, 0.18)";
      ctx.strokeStyle = "#60a5fa";
      ctx.lineWidth = 1.5;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
    }

    // 12. Живий попередній перегляд розвороту броні / сектора при ПКМ-перетягуванні
    if (cState.rmbDrag) {
      const rd = cState.rmbDrag;
      const dist = Math.hypot(rd.curX - rd.startX, rd.curY - rd.startY);
      if (dist > 12) {
        const ang = Math.atan2(rd.curY - rd.startY, rd.curX - rd.startX);
        ctx.fillStyle = "rgba(16, 185, 129, 0.18)";
        ctx.strokeStyle = "#34d399";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(rd.startX, rd.startY);
        ctx.arc(rd.startX, rd.startY, Math.min(140, Math.max(45, dist)), ang - 0.78, ang + 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(rd.startX, rd.startY);
        ctx.lineTo(rd.curX, rd.curY);
        ctx.stroke();

        ctx.fillStyle = "#6ee7b7";
        ctx.font = "bold 10.5px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("🧭 Фронт / Сектор", rd.curX, rd.curY - 10);
      }
    }
    ctx.restore();
  }

  window.Taktik.cqbRender = {
    lastSquadBadges,
    render
  };
})();
