(function () {
  "use strict";

  window.Taktik = window.Taktik || {};

  const cfg = window.Taktik.config;
  const state = window.Taktik.state;

  let map = null;
  let tileLayers = {};
  let activeTileLayer = null;
  let canvas = null;
  let ctx = null;
  let fogCanvas = null;
  let fogCtx = null;

  function renderOperationalFogOverlay(mainCtx) {
    if (!state.fogOfWar || typeof document === "undefined" || typeof mainCtx.drawImage !== "function") return;
    const fw = Math.max(64, Math.floor(canvas.width * 0.5));
    const fh = Math.max(64, Math.floor(canvas.height * 0.5));
    if (!fogCanvas) {
      fogCanvas = document.createElement("canvas");
      fogCtx = fogCanvas.getContext("2d");
    }
    if (!fogCtx || typeof fogCtx.createRadialGradient !== "function") return;
    if (fogCanvas.width !== fw) fogCanvas.width = fw;
    if (fogCanvas.height !== fh) fogCanvas.height = fh;

    fogCtx.globalCompositeOperation = "source-over";
    fogCtx.clearRect(0, 0, fw, fh);
    fogCtx.fillStyle = "rgba(6, 10, 18, 0.38)";
    fogCtx.fillRect(0, 0, fw, fh);

    fogCtx.globalCompositeOperation = "destination-out";
    const punch = (lat, lng, radiusM) => {
      const p = latLngToPt(lat, lng);
      const rPx = Math.max(18, metersToPx(lat, lng, radiusM)) * 0.5;
      const sx = p.x * 0.5;
      const sy = p.y * 0.5;
      if (sx + rPx < 0 || sy + rPx < 0 || sx - rPx > fw || sy - rPx > fh) return;
      const grad = fogCtx.createRadialGradient(sx, sy, rPx * 0.55, sx, sy, rPx);
      grad.addColorStop(0, "rgba(0, 0, 0, 1)");
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      fogCtx.fillStyle = grad;
      fogCtx.beginPath();
      fogCtx.arc(sx, sy, rPx, 0, Math.PI * 2);
      fogCtx.fill();
    };

    for (const u of state.units) {
      if (u.faction !== "blue") continue;
      let vis = cfg.UNIT_DEFS[u.type].vision || 1800;
      if (u.type === "rec" && window.Taktik.combat && window.Taktik.combat.isJammedByEw(u)) {
        vis *= cfg.EW_CONFIG.droneVisionMult;
      }
      punch(u.lat, u.lng, vis);
    }
    for (const op of state.obsPosts) {
      if (op.faction === "blue") punch(op.lat, op.lng, 4500);
    }
    for (const sc of state.satScans) {
      punch(sc.lat, sc.lng, sc.radius || 25000);
    }

    fogCtx.globalCompositeOperation = "source-over";
    mainCtx.drawImage(fogCanvas, 0, 0, canvas.width, canvas.height);
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve(true);
      s.onerror = () => reject(new Error("CDN failed: " + src));
      document.head.appendChild(s);
    });
  }

  async function ensureLeafletReady() {
    if (window.L) return true;
    try {
      await loadScript("vendor/leaflet/leaflet.js");
      if (window.L) return true;
    } catch (e) {}

    try {
      await loadScript("https://unpkg.com/leaflet@1.9.4/dist/leaflet.js");
      if (window.L) return true;
    } catch (e) {}

    try {
      const css = document.getElementById("leaflet-css");
      if (css) css.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";
      await loadScript("https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js");
      if (window.L) return true;
    } catch (e) {}

    return false;
  }

  function createOfflineGridLayer() {
    const OfflineGrid = L.GridLayer.extend({
      createTile: function (coords) {
        const tile = document.createElement("canvas");
        const size = this.getTileSize();
        tile.width = size.x;
        tile.height = size.y;
        const c2d = tile.getContext("2d");
        if (!c2d) return tile;

        c2d.fillStyle = "#0b121a";
        c2d.fillRect(0, 0, size.x, size.y);

        // Другорядна сітка кожні 64 пікселі
        c2d.strokeStyle = "rgba(148, 163, 184, 0.08)";
        c2d.lineWidth = 1;
        c2d.beginPath();
        for (let p = 64; p < size.x; p += 64) {
          c2d.moveTo(p + 0.5, 0);
          c2d.lineTo(p + 0.5, size.y);
          c2d.moveTo(0, p + 0.5);
          c2d.lineTo(size.x, p + 0.5);
        }
        c2d.stroke();

        // Основна рамка квадрату
        c2d.strokeStyle = "rgba(148, 163, 184, 0.22)";
        c2d.strokeRect(0.5, 0.5, size.x - 1, size.y - 1);

        // Перехрестя в центрі тайлу
        const cx = size.x * 0.5;
        const cy = size.y * 0.5;
        c2d.strokeStyle = "rgba(56, 189, 248, 0.22)";
        c2d.beginPath();
        c2d.moveTo(cx - 5, cy + 0.5);
        c2d.lineTo(cx + 5, cy + 0.5);
        c2d.moveTo(cx + 0.5, cy - 5);
        c2d.lineTo(cx + 0.5, cy + 5);
        c2d.stroke();

        c2d.font = "10px monospace";
        c2d.fillStyle = "rgba(148, 163, 184, 0.35)";
        c2d.fillText(`Z${coords.z} ${coords.x}:${coords.y}`, 6, 14);
        return tile;
      }
    });
    return new OfflineGrid({ tileSize: 256, maxZoom: 19, attribution: "ТАКТИК Офлайн-Сітка" });
  }

  function distMeters(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function offsetLatLng(lat, lng, distM, angleRad) {
    return [
      lat + (distM * Math.cos(angleRad)) / 111320,
      lng + (distM * Math.sin(angleRad)) / (111320 * Math.cos((lat * Math.PI) / 180))
    ];
  }

  function latLngToPt(lat, lng) {
    if (!map) return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5 };
    return map.latLngToContainerPoint([lat, lng]);
  }

  function metersToPx(lat, lng, meters) {
    const p1 = latLngToPt(lat, lng);
    const off = offsetLatLng(lat, lng, meters, 0);
    const p2 = latLngToPt(off[0], off[1]);
    return Math.abs(p1.y - p2.y);
  }

  function forceInvalidateMap() {
    if (!map) return;
    map.invalidateSize();
    setTimeout(() => map.invalidateSize(), 60);
    setTimeout(() => map.invalidateSize(), 260);
  }

  function resizeAll() {
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    forceInvalidateMap();
  }

  function initMap(hasLeaflet) {
    canvas = document.getElementById("tactical-canvas");
    ctx = canvas ? canvas.getContext("2d") : null;

    if (hasLeaflet && window.L) {
      map = L.map("map", {
        center: [cfg.DEFAULT_VIEW.lat, cfg.DEFAULT_VIEW.lng],
        zoom: cfg.DEFAULT_VIEW.zoom,
        zoomControl: false,
        attributionControl: true
      });
      map.attributionControl.setPrefix(false);

      const tc = cfg.TILE_LAYERS_CONFIG;
      const darkBase = L.tileLayer(tc.darkBase.url, tc.darkBase.options);
      const darkRef = L.tileLayer(tc.darkRef.url, tc.darkRef.options);
      const osmDarkLayer = L.tileLayer(tc.osm.url, tc.osm.options);
      const topoLayer = L.tileLayer(tc.topo.url, tc.topo.options);
      const satBase = L.tileLayer(tc.satBase.url, tc.satBase.options);
      const satRef = L.tileLayer(tc.satRef.url, tc.satRef.options);
      const osmLayer = L.tileLayer(tc.osm.url, tc.osm.options);
      const googleHybridLayer = L.tileLayer(tc.googleHybrid.url, tc.googleHybrid.options);
      const googleMapLayer = L.tileLayer(tc.googleMap.url, tc.googleMap.options);

      tileLayers = {
        dark: L.layerGroup([darkBase, darkRef]),
        osmDark: osmDarkLayer,
        topo: topoLayer,
        sat: L.layerGroup([satBase, satRef]),
        osm: osmLayer,
        googleHybrid: googleHybridLayer,
        googleMap: googleMapLayer,
        offlineGrid: createOfflineGridLayer()
      };

      activeTileLayer = tileLayers[state.layerKey] || tileLayers.dark;
      activeTileLayer.addTo(map);
      applyNightFilter();

      if (window.ResizeObserver) {
        const ro = new ResizeObserver(() => map.invalidateSize());
        ro.observe(document.getElementById("map"));
      }

      map.on("click", (e) => {
        if (state.mode === "cqb") return;
        if (performance.now() - state.lastEntitySelectTime < cfg.SAME_ENTITY_TAP_GUARD_MS) return;
        const shiftKey = Boolean(e.originalEvent && e.originalEvent.shiftKey);

        if (e.containerPoint) {
          const hitUnit = findUnitNearScreenPoint(e.containerPoint, cfg.HIT_TEST_RADIUS_PX);
          if (hitUnit) {
            state.lastEntitySelectTime = performance.now();
            window.Taktik.combat.onUnitTap(hitUnit, { shiftKey });
            return;
          }
          const cbHit = findCounterBatteryNearScreenPoint(e.containerPoint, 36);
          if (cbHit) {
            state.lastEntitySelectTime = performance.now();
            window.Taktik.combat.fireCounterBatteryAt(cbHit);
            return;
          }
        }

        if (performance.now() - state.lastEntitySelectTime < cfg.ENTITY_SELECT_DEBOUNCE_MS) return;
        const { lat, lng } = e.latlng;
        window.Taktik.combat.handleMapEmptyClick(lat, lng, { shiftKey });
      });

      map.on("contextmenu", (e) => {
        if (state.mode === "cqb") return;
        if (e.originalEvent && e.originalEvent.preventDefault) e.originalEvent.preventDefault();
        const shiftKey = Boolean(e.originalEvent && e.originalEvent.shiftKey);
        if (e.containerPoint) {
          const hitUnit = findUnitNearScreenPoint(e.containerPoint, cfg.HIT_TEST_RADIUS_PX);
          if (hitUnit && hitUnit.faction !== "blue") {
            window.Taktik.combat.onUnitTap(hitUnit, { shiftKey, isRightClick: true });
            return;
          }
          const cbHit = findCounterBatteryNearScreenPoint(e.containerPoint, 36);
          if (cbHit) {
            window.Taktik.combat.fireCounterBatteryAt(cbHit);
            return;
          }
        }
        if (e.latlng) {
          window.Taktik.combat.handleMapEmptyClick(e.latlng.lat, e.latlng.lng, { shiftKey, isRightClick: true });
        }
      });

      const mapEl = document.getElementById("map");
      if (mapEl && mapEl.addEventListener) {
        let boxTracking = false;
        const getRelPos = (ev) => {
          const rect = mapEl.getBoundingClientRect();
          return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
        };
        mapEl.addEventListener("pointerdown", (ev) => {
          if (state.mode === "cqb" || ev.button !== 0) return;
          if (!ev.shiftKey && !state.opBoxSelectMode) return;
          const p = getRelPos(ev);
          boxTracking = true;
          state.opDragBox = { x1: p.x, y1: p.y, x2: p.x, y2: p.y };
          if (map.dragging && map.dragging.disable) map.dragging.disable();
        });
        window.addEventListener("pointermove", (ev) => {
          if (!boxTracking || !state.opDragBox) return;
          const p = getRelPos(ev);
          state.opDragBox.x2 = p.x;
          state.opDragBox.y2 = p.y;
        });
        window.addEventListener("pointerup", () => {
          if (!boxTracking) return;
          boxTracking = false;
          if (map.dragging && map.dragging.enable) map.dragging.enable();
          const box = state.opDragBox;
          state.opDragBox = null;
          if (!box) return;
          const minX = Math.min(box.x1, box.x2);
          const maxX = Math.max(box.x1, box.x2);
          const minY = Math.min(box.y1, box.y2);
          const maxY = Math.max(box.y1, box.y2);
          if (maxX - minX < 12 && maxY - minY < 12) return;
          const pickedCombat = [];
          const pickedHq = [];
          for (const u of state.units) {
            if (!window.Taktik.combat.isPlayerControllable(u)) continue;
            const pt = latLngToPt(u.lat, u.lng);
            if (pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY) {
              if (cfg.UNIT_DEFS[u.type].isHq) pickedHq.push(u.id);
              else pickedCombat.push(u.id);
            }
          }
          const finalIds = pickedCombat.length > 0 ? pickedCombat : pickedHq.slice(0, 1);
          if (finalIds.length > 0) {
            state.lastEntitySelectTime = performance.now();
            window.Taktik.combat.setSelection(finalIds);
            if (window.Taktik.ui) window.Taktik.ui.toast(`⬚ Виділено підрозділів: ${finalIds.length}`);
          }
          if (state.opBoxSelectMode) {
            state.opBoxSelectMode = false;
            const boxBtn = document.getElementById("btn-op-box");
            if (boxBtn) boxBtn.classList.remove("active");
            if (window.Taktik.ui) window.Taktik.ui.updateCancelButton();
          }
        });
      }

      let lastMoveCheck = 0;
      map.on("mousemove", (e) => {
        const now = performance.now();
        if (now - lastMoveCheck < 80) return;
        lastMoveCheck = now;
        if (state.mode === "cqb" && window.Taktik.cqbEngine && e.latlng) {
          const eng = window.Taktik.cqbEngine;
          const geo = window.Taktik.cqbGeo;
          const obj = eng.findObjectiveAt(e.latlng.lat, e.latlng.lng);
          const mPt = eng.toLocalMeters(e.latlng.lat, e.latlng.lng);
          const rv = geo ? geo.isPointOnRiverMeters(mPt.x, mPt.y) : { onRiver: false };
          const blk = geo ? geo.findBlockAtMeters(mPt.x, mPt.y) : null;
          const badge = document.getElementById("terrain-cursor-badge");
          if (badge) {
            if (rv.onRiver && rv.onBridge) {
              badge.textContent = `🌉 ${rv.riverName} (проїзд техніки вільний)`;
              badge.style.display = "block";
            } else if (rv.onRiver) {
              badge.textContent = `🌊 ${rv.riverName} (техніка не пройде — шукайте міст)`;
              badge.style.display = "block";
            } else if (blk) {
              badge.textContent = `🛡️ Забудова: ${blk.name} (+65% укриття, блокує простріл)`;
              badge.style.display = "block";
            } else if (obj) {
              badge.textContent = `★ Рубіж: ${obj.name} (+50% укриття)`;
              badge.style.display = "block";
            } else {
              badge.style.display = "none";
            }
          }
          return;
        }
        if (window.Taktik.terrain && window.Taktik.ui && e.latlng) {
          state.hoverLatLng = { lat: e.latlng.lat, lng: e.latlng.lng };
          const info = window.Taktik.terrain.getTerrainAt(e.latlng.lat, e.latlng.lng);
          state.cursorTerrain = info;
          window.Taktik.ui.updateTerrainCursorBadge(info);
        }
      });
    }

    window.addEventListener("resize", resizeAll);
    resizeAll();
  }

  function applyNightFilter() {
    const pane = document.querySelector("#map .leaflet-tile-pane");
    if (!pane) return;
    pane.classList.remove("night-invert", "night-dim", "night-invert-dim");
    if (state.layerKey === "osmDark") {
      pane.classList.add(state.nightFilter ? "night-invert-dim" : "night-invert");
      return;
    }
    if (!state.nightFilter) return;
    const isLight = cfg.LIGHT_TILE_LAYERS.includes(state.layerKey);
    pane.classList.add(isLight ? "night-invert" : "night-dim");
  }

  function setMapLayer(key) {
    state.layerKey = key;
    document.querySelectorAll("[data-layer]").forEach((b) => b.classList.toggle("active", b.dataset.layer === key));
    if (!map) return;
    if (activeTileLayer) {
      map.removeLayer(activeTileLayer);
      activeTileLayer = null;
    }
    if (tileLayers[key]) {
      activeTileLayer = tileLayers[key];
      activeTileLayer.addTo(map);
    }
    applyNightFilter();
    map.invalidateSize();
  }

  function getMap() {
    return map;
  }

  function containerPointToLatLng(x, y) {
    if (!map) return null;
    return map.containerPointToLatLng([x, y]);
  }

  function panTo(lat, lng) {
    if (map) map.panTo([lat, lng]);
  }

  function setView(lat, lng, zoom) {
    if (map) map.setView([lat, lng], zoom);
  }

  function getViewInfo() {
    return {
      center: map ? map.getCenter() : { lat: cfg.DEFAULT_VIEW.lat, lng: cfg.DEFAULT_VIEW.lng },
      zoom: map ? map.getZoom() : cfg.DEFAULT_VIEW.zoom
    };
  }

  function buildNatoSvg(u, unknown, isSelected) {
    const w = 46, h = 34;
    const isAllyBot = u.faction === "blue" && u.ownerId && u.ownerId !== "blue_player" && u.ownerId !== "blue_shared";
    const isSharedHq = u.faction === "blue" && u.ownerId === "blue_shared";
    const blueCol = isAllyBot
      ? { fill: "#134e4a", stroke: isSelected ? "#f8fafc" : "#2dd4bf" }
      : isSharedHq
      ? { fill: "#1e3a5f", stroke: isSelected ? "#f8fafc" : "#38bdf8" }
      : { fill: "#1e3a5f", stroke: isSelected ? "#f8fafc" : "#60a5fa" };
    const pal = {
      blue: blueCol,
      red:  { fill: "#5c1d24", stroke: isSelected ? "#f8fafc" : "#f87171" }
    };
    const c = unknown ? { fill: "#28323c", stroke: "#94a3b8" } : pal[u.faction] || pal.blue;
    const ech = cfg.ECHELON_MARKS[u.echelon] || "|";
    const sw = isSelected ? "2.6" : "1.8";

    const frame = u.faction === "blue"
      ? `<rect x="6" y="8" width="34" height="20" rx="2" fill="${c.fill}" stroke="${c.stroke}" stroke-width="${sw}"/>`
      : `<polygon points="23,6 40,18 23,30 6,18" fill="${c.fill}" stroke="${c.stroke}" stroke-width="${sw}"/>`;

    let sym = "";
    if (unknown) {
      sym = `<text x="23" y="22" text-anchor="middle" fill="#e2e8f0" font-size="13" font-weight="800">?</text>`;
    } else if (u.type === "inf") {
      sym = `<line x1="9" y1="10" x2="37" y2="26" stroke="#e2e8f0" stroke-width="1.6"/><line x1="37" y1="10" x2="9" y2="26" stroke="#e2e8f0" stroke-width="1.6"/>`;
    } else if (u.type === "mech") {
      sym = `<line x1="9" y1="10" x2="37" y2="26" stroke="#e2e8f0" stroke-width="1.4"/><line x1="37" y1="10" x2="9" y2="26" stroke="#e2e8f0" stroke-width="1.4"/><ellipse cx="23" cy="18" rx="8" ry="4" fill="none" stroke="#e2e8f0" stroke-width="1.5"/>`;
    } else if (u.type === "arm") {
      sym = `<ellipse cx="23" cy="18" rx="9" ry="4.5" fill="none" stroke="#e2e8f0" stroke-width="1.8"/>`;
    } else if (u.type === "art") {
      sym = `<circle cx="23" cy="18" r="4" fill="#e2e8f0"/>`;
    } else if (u.type === "mlrs") {
      sym = `<circle cx="23" cy="20" r="3.5" fill="#e2e8f0"/><path d="M17 14.5 L23 10.5 L29 14.5" fill="none" stroke="#e2e8f0" stroke-width="1.7"/>`;
    } else if (u.type === "ad") {
      sym = `<path d="M12 24.5 Q23 11.5 34 24.5" fill="none" stroke="#e2e8f0" stroke-width="1.8"/>`;
    } else if (u.type === "ew") {
      sym = `<text x="23" y="21" text-anchor="middle" fill="#e2e8f0" font-size="9" font-weight="800">EW</text>`;
    } else if (u.type === "eng") {
      sym = `<path d="M15 21 V15 H31 V21 M23 15 V21" fill="none" stroke="#e2e8f0" stroke-width="1.7"/>`;
    } else if (u.type === "rec") {
      sym = `<path d="M14 18 L23 13 L32 18 L23 21 Z" fill="#e2e8f0"/>`;
    } else if (u.type === "heli") {
      sym = `<path d="M14 14.5 L23 18 L14 21.5 Z M32 14.5 L23 18 L32 21.5 Z" fill="#e2e8f0"/>`;
    } else {
      sym = `<text x="23" y="21" text-anchor="middle" fill="#e2e8f0" font-size="9" font-weight="800">HQ</text>`;
    }

    const vetBadge = !unknown && u.vet > 0
      ? `<text x="42" y="13" text-anchor="end" fill="#e2e8f0" font-size="8" font-weight="800">${"I".repeat(Math.min(3, u.vet))}</text>`
      : "";

    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
      <text x="23" y="6.5" text-anchor="middle" fill="#cbd5e1" font-size="8" font-weight="800">${unknown ? "?" : ech}</text>
      ${frame}${sym}${vetBadge}
    </svg>`;
  }

  function computeVisualSignature(u) {
    const combat = window.Taktik.combat;
    const vis = u.faction === "blue" ? "identified" : combat.getVisibilityForBlue(u);
    if (vis === "hidden") return "hidden";
    const unk = vis === "unknown";
    const isSel = (state.selectedIds && state.selectedIds.includes(u.id)) || u.id === state.selectedId;
    const isMoving = !u.hqDeployed || u.targetLat !== null;
    const hpBucket = unk ? 10 : Math.max(0, Math.min(10, Math.round((u.hp / u.maxHp) * 10)));
    const relBucket = (!unk && (u.type === "art" || u.type === "mlrs") && u.reloadTimer > 0)
      ? Math.max(1, Math.min(10, Math.round((1 - u.reloadTimer / u.reloadMax) * 10)))
      : 0;
    const zoomHideLbl = map && map.getZoom() <= 9 ? 1 : 0;
    return `${u.faction}|${u.ownerId || ""}|${u.type}|${unk ? 1 : 0}|${isSel ? 1 : 0}|${isMoving ? 1 : 0}|${u.hqMode}|${hpBucket}|${relBucket}|${zoomHideLbl}|${u.vet}`;
  }

  function buildMarkerHtml(u, sig) {
    if (sig === "hidden") return `<div style="display:none;"></div>`;
    const combat = window.Taktik.combat;
    const vis = u.faction === "blue" ? "identified" : combat.getVisibilityForBlue(u);
    const unk = vis === "unknown";
    const isSel = (state.selectedIds && state.selectedIds.includes(u.id)) || u.id === state.selectedId;
    const pct = unk ? 100 : Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100));
    const hpColor = unk ? "#8a99ad" : pct > 55 ? "#4a90e2" : pct > 25 ? "#c89d3c" : "#dc2626";
    const hideLbl = map && map.getZoom() <= 9;
    const marchPrefix = !unk && cfg.UNIT_DEFS[u.type].isHq && !u.hqDeployed ? "🚛 " : "";
    const labelTxt = unk ? "Контакт (?)" : `${marchPrefix}${u.name}`;

    let relHtml = "";
    if (!unk && (u.type === "art" || u.type === "mlrs") && u.reloadTimer > 0) {
      const relPct = Math.round((1 - u.reloadTimer / u.reloadMax) * 100);
      relHtml = `<div class="mini-bar"><div class="mini-bar-fill" style="width:${relPct}%;background:#c89d3c;"></div></div>`;
    }

    return `<div class="nato-marker-box">
      ${buildNatoSvg(u, unk, isSel)}
      <div class="mini-bar"><div class="mini-bar-fill" style="width:${pct}%;background:${hpColor};"></div></div>
      ${relHtml}
      <div class="nato-label" style="display:${hideLbl ? "none" : "block"};">${labelTxt}</div>
    </div>`;
  }

  function syncUnitVisualState(u) {
    if (!u.marker || !window.L) return;
    const nextSig = computeVisualSignature(u);
    if (nextSig === u.visualSig) return;
    u.visualSig = nextSig;

    const icon = L.divIcon({
      className: "",
      iconSize: [52, 52],
      iconAnchor: [26, 26],
      html: buildMarkerHtml(u, nextSig)
    });
    u.marker.setIcon(icon);
  }

  function createUnitMarker(unit, sig, onInteract) {
    if (!map || !window.L) return null;
    const def = cfg.UNIT_DEFS[unit.type];
    const icon = L.divIcon({
      className: "",
      iconSize: [52, 52],
      iconAnchor: [26, 26],
      html: buildMarkerHtml(unit, sig)
    });
    const marker = L.marker([unit.lat, unit.lng], {
      icon,
      interactive: true,
      keyboard: false,
      zIndexOffset: def.isHq ? 950 : 250
    }).addTo(map);

    let lastTapMs = 0;
    const handleEntityInteract = (e) => {
      if (e && e.originalEvent && e.originalEvent.button === 2) return;
      const now = performance.now();
      state.lastEntitySelectTime = now;
      const shiftKey = Boolean(e && e.originalEvent && e.originalEvent.shiftKey);
      if (e) {
        if (e.originalEvent && window.L) L.DomEvent.stopPropagation(e.originalEvent);
        if (e.stopPropagation) e.stopPropagation();
      }
      if (now - lastTapMs < cfg.SAME_ENTITY_TAP_GUARD_MS) return;
      lastTapMs = now;
      onInteract(unit, { shiftKey });
    };

    marker.on("mousedown", handleEntityInteract);
    marker.on("touchstart", handleEntityInteract);
    marker.on("click", handleEntityInteract);
    marker.on("contextmenu", (e) => {
      if (e && e.originalEvent) {
        if (e.originalEvent.preventDefault) e.originalEvent.preventDefault();
        if (window.L) L.DomEvent.stopPropagation(e.originalEvent);
      }
      if (unit.faction !== "blue") {
        onInteract(unit, { shiftKey: Boolean(e && e.originalEvent && e.originalEvent.shiftKey), isRightClick: true });
      }
    });
    return marker;
  }

  function findCounterBatteryNearScreenPoint(containerPoint, radiusPx) {
    if (!map) return null;
    let closest = null;
    let bestD = radiusPx;
    for (const u of state.units) {
      if (u.faction === "blue" || u.counterBatteryTimer <= 0) continue;
      const pt = map.latLngToContainerPoint([u.lat, u.lng]);
      const d = Math.hypot(pt.x - containerPoint.x, pt.y - containerPoint.y);
      if (d <= bestD) {
        bestD = d;
        closest = u;
      }
    }
    return closest;
  }

  function removeUnitMarker(unit) {
    if (unit && unit.marker && map) {
      map.removeLayer(unit.marker);
    }
  }

  function findUnitNearScreenPoint(containerPoint, radiusPx) {
    if (!map) return null;
    const combat = window.Taktik.combat;
    let closest = null;
    let bestDist = radiusPx;
    for (const u of state.units) {
      if (u.faction !== "blue" && combat.getVisibilityForBlue(u) === "hidden") continue;
      const pt = map.latLngToContainerPoint([u.lat, u.lng]);
      const d = Math.hypot(pt.x - containerPoint.x, pt.y - containerPoint.y);
      const bonus = cfg.UNIT_DEFS[u.type].isHq ? -4 : 0;
      if (d + bonus <= bestDist) {
        bestDist = d + bonus;
        closest = u;
      }
    }
    return closest;
  }

  function eraseNearestArmyMark(lat, lng) {
    const ui = window.Taktik.ui;
    const clickPt = latLngToPt(lat, lng);
    const maxPx = 42;
    let best = null;
    let bestD = maxPx;

    const checkPointList = (arr, kind) => {
      arr.forEach((item, idx) => {
        const pt = latLngToPt(item.lat, item.lng);
        const d = Math.hypot(pt.x - clickPt.x, pt.y - clickPt.y);
        if (d < bestD) { bestD = d; best = { kind, idx }; }
      });
    };

    const distToSegPx = (p1, p2) => {
      const vx = p2.x - p1.x, vy = p2.y - p1.y;
      const len2 = vx * vx + vy * vy;
      if (len2 <= 1e-4) return Math.hypot(clickPt.x - p1.x, clickPt.y - p1.y);
      const t = Math.max(0, Math.min(1, ((clickPt.x - p1.x) * vx + (clickPt.y - p1.y) * vy) / len2));
      return Math.hypot(clickPt.x - (p1.x + t * vx), clickPt.y - (p1.y + t * vy));
    };

    const checkSegList = (arr, kind) => {
      arr.forEach((item, idx) => {
        const d = distToSegPx(latLngToPt(item.lat1, item.lng1), latLngToPt(item.lat2, item.lng2));
        if (d < bestD) { bestD = d; best = { kind, idx }; }
      });
    };

    checkPointList(state.killZones, "killZones");
    checkPointList(state.obsPosts, "obsPosts");
    checkPointList(state.markers, "markers");
    checkSegList(state.phaseLines, "phaseLines");
    checkSegList(state.tacticalArrows, "tacticalArrows");

    if (state.rulerPts.length === 2) {
      const d = distToSegPx(latLngToPt(state.rulerPts[0].lat, state.rulerPts[0].lng), latLngToPt(state.rulerPts[1].lat, state.rulerPts[1].lng));
      if (d < bestD) { bestD = d; best = { kind: "rulerPts", idx: 0 }; }
    }

    if (!best) {
      ui.toast("Поблизу немає знаків розмітки");
      return;
    }

    if (best.kind === "rulerPts") {
      state.rulerPts = [];
      state.rulerInfo = "";
    } else {
      state[best.kind].splice(best.idx, 1);
    }
    ui.toast("🧹 Знак видалено");
  }

  function handleArmyToolTap(lat, lng) {
    const ui = window.Taktik.ui;
    const amCfg = cfg.ARMY_MAP_CONFIG;
    const t = state.activeTool;

    if (t === "eraser") {
      eraseNearestArmyMark(lat, lng);
      ui.clearPendingActions(true);
      return;
    }

    if (t === "killzone") {
      if (state.killZones.length >= amCfg.maxKillZones) {
        state.killZones.shift();
        ui.toast(`Оновлено Вогневий мішок (макс. ${amCfg.maxKillZones} активних)`);
      }
      state.killZones.push({ faction: "blue", lat, lng, radius: 1600 });
      ui.addLog("Створено Вогневий мішок (+35% урону)", "warn");
      ui.clearPendingActions(true);
    } else if (t === "op") {
      if (state.mode === "operation" && !state.unlimitedOu) {
        if (state.ou.blue < amCfg.obsPostCost) {
          ui.toast(`Потрібно ${amCfg.obsPostCost} ОУ для розгортання СП`);
          return;
        }
        const blueHqs = state.units.filter((u) => u.faction === "blue" && cfg.UNIT_DEFS[u.type].isHq);
        if (blueHqs.length > 0 && !blueHqs.some((hq) => distMeters(lat, lng, hq.lat, hq.lng) <= cfg.UNIT_DEFS[hq.type].cmdRadius)) {
          ui.toast("Ставте СП у зоні управління вашого КСП");
          return;
        }
        state.ou.blue -= amCfg.obsPostCost;
        ui.updateTopHud();
      }
      if (state.obsPosts.length >= amCfg.maxObsPosts) {
        state.obsPosts.shift();
      }
      state.obsPosts.push({ faction: "blue", lat, lng, name: `СП-${state.obsPosts.length + 1}` });
      ui.addLog("Розгорнуто Спостережний пункт (огляд 4.5 км)");
      ui.clearPendingActions(true);
    } else if (t === "marker") {
      state.markers.push({ lat, lng, name: `ОР-${state.markers.length + 1}` });
      ui.clearPendingActions(true);
    } else if (t === "phaseline" || t === "arrow" || t === "ruler") {
      if (!state.toolStart) {
        state.toolStart = { lat, lng };
        ui.toast("Натисніть кінцеву точку на карті");
      } else {
        if (t === "phaseline") {
          state.phaseLines.push({
            label: `PL-${state.phaseLines.length + 1}`,
            lat1: state.toolStart.lat, lng1: state.toolStart.lng, lat2: lat, lng2: lng
          });
        } else if (t === "arrow") {
          state.tacticalArrows.push({
            lat1: state.toolStart.lat, lng1: state.toolStart.lng, lat2: lat, lng2: lng,
            color: state.arrowColor || "blue"
          });
        } else {
          state.rulerPts = [state.toolStart, { lat, lng }];
          const dMeters = distMeters(state.toolStart.lat, state.toolStart.lng, lat, lng);
          const km = (dMeters / 1000).toFixed(2);
          const reachArt = dMeters <= cfg.UNIT_DEFS.art.range ? "САУ ✓" : "САУ ✗";
          const reachMlrs = dMeters <= cfg.UNIT_DEFS.mlrs.range ? "РСЗВ ✓" : "РСЗВ ✗";
          const infSec = Math.round(dMeters / (cfg.UNIT_DEFS.inf.speed * 14 * cfg.TEMPO_SCALE));
          const armSec = Math.round(dMeters / (cfg.UNIT_DEFS.arm.speed * 14 * cfg.TEMPO_SCALE));
          state.rulerInfo = `${km} км (${reachArt} | ${reachMlrs}) • Марш: піх ~${infSec}с / тнк ~${armSec}с`;
          ui.toast(state.rulerInfo);
        }
        ui.clearPendingActions(true);
      }
    }
  }

  function computeTerritoryShare() {
    const sources = [];
    state.units.forEach((u) => {
      if (cfg.UNIT_DEFS[u.type].isAir) return;
      sources.push({ faction: u.faction, r: cfg.UNIT_DEFS[u.type].isHq ? cfg.UNIT_DEFS[u.type].cmdRadius * 0.45 : 4200 });
    });
    state.paintSeeds.forEach((s) => sources.push(s));
    if (sources.length === 0) return { blue: 50, red: 50 };
    let b = 0, r = 0;
    sources.forEach((s) => { if (s.faction === "blue") b += s.r; else r += s.r; });
    const sum = b + r || 1;
    return { blue: Math.round((b / sum) * 100), red: Math.round((r / sum) * 100) };
  }

  // Плавна лінія фронту без квадратів (11% прозорість градієнта + чіткий контур)
  function renderSmoothFrontlines() {
    if (!state.showPaint || !map || !ctx) return;

    const sources = [];
    state.units.forEach((u) => {
      if (cfg.UNIT_DEFS[u.type].isAir) return;
      const pt = latLngToPt(u.lat, u.lng);
      const pxR = Math.max(28, metersToPx(u.lat, u.lng, cfg.UNIT_DEFS[u.type].isHq ? 7200 : 3800));
      sources.push({ x: pt.x, y: pt.y, r: pxR, faction: u.faction });
    });
    state.paintSeeds.forEach((s) => {
      const pt = latLngToPt(s.lat, s.lng);
      sources.push({ x: pt.x, y: pt.y, r: Math.max(30, metersToPx(s.lat, s.lng, s.radius)), faction: s.faction });
    });
    if (sources.length === 0) return;

    const gradColors = {
      blue: ["rgba(59, 130, 246, 0.11)", "rgba(59, 130, 246, 0.04)", "rgba(59, 130, 246, 0)"],
      red:  ["rgba(220, 38, 38, 0.11)",  "rgba(220, 38, 38, 0.04)",  "rgba(220, 38, 38, 0)"]
    };

    for (const s of sources) {
      const rad = s.r * 1.45;
      const g = ctx.createRadialGradient(s.x, s.y, rad * 0.1, s.x, s.y, rad);
      const cols = gradColors[s.faction] || gradColors.blue;
      g.addColorStop(0, cols[0]);
      g.addColorStop(0.6, cols[1]);
      g.addColorStop(1, cols[2]);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    const step = 28;
    const cols = Math.ceil(canvas.width / step) + 1;
    const rows = Math.ceil(canvas.height / step) + 1;

    const styles = [
      { id: "blue", stroke: "rgba(59, 130, 246, 0.78)" },
      { id: "red",  stroke: "rgba(220, 38, 38, 0.78)" }
    ];

    for (const st of styles) {
      const grid = new Float32Array(cols * rows);
      for (let r = 0; r < rows; r++) {
        const y = r * step;
        for (let c = 0; c < cols; c++) {
          const x = c * step;
          let own = 0, opp = 0;
          for (const s of sources) {
            const dx = x - s.x, dy = y - s.y;
            const d2 = dx * dx + dy * dy;
            const r2 = s.r * s.r;
            if (d2 < r2 * 2.5) {
              const val = Math.exp(-d2 / (r2 * 0.8));
              if (s.faction === st.id) own += val;
              else opp += val;
            }
          }
          grid[r * cols + c] = own - opp * 0.85;
        }
      }

      const thr = 0.28;
      ctx.strokeStyle = st.stroke;
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      ctx.beginPath();

      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols - 1; c++) {
          const x0 = c * step, y0 = r * step;
          const v0 = grid[r * cols + c];
          const v1 = grid[r * cols + c + 1];
          const v2 = grid[(r + 1) * cols + c + 1];
          const v3 = grid[(r + 1) * cols + c];

          const code = (v0 > thr ? 1 : 0) | (v1 > thr ? 2 : 0) | (v2 > thr ? 4 : 0) | (v3 > thr ? 8 : 0);
          if (code === 0 || code === 15) continue;

          const interp = (a, b) => (thr - a) / ((b - a) || 0.0001);
          const top = [x0 + interp(v0, v1) * step, y0];
          const right = [x0 + step, y0 + interp(v1, v2) * step];
          const bot = [x0 + interp(v3, v2) * step, y0 + step];
          const left = [x0, y0 + interp(v0, v3) * step];

          const segs = [];
          if (code === 1 || code === 14) segs.push([left, top]);
          else if (code === 2 || code === 13) segs.push([top, right]);
          else if (code === 3 || code === 12) segs.push([left, right]);
          else if (code === 4 || code === 11) segs.push([right, bot]);
          else if (code === 5) segs.push([left, top], [right, bot]);
          else if (code === 6 || code === 9) segs.push([top, bot]);
          else if (code === 7 || code === 8) segs.push([left, bot]);
          else if (code === 10) segs.push([top, right], [left, bot]);

          for (const [p1, p2] of segs) {
            ctx.moveTo(p1[0], p1[1]);
            ctx.lineTo(p2[0], p2[1]);
          }
        }
      }
      ctx.stroke();
    }
  }

  const OFFLINE_ATLAS_RIVERS = [
    { name: "Дніпро", pts: [[51.45, 30.65], [50.70, 30.52], [50.45, 30.53], [49.75, 31.48], [49.44, 32.08], [49.07, 33.42], [48.47, 35.06], [47.83, 35.11], [47.48, 34.40], [46.78, 33.36], [46.63, 32.62], [46.50, 32.28]] },
    { name: "Сіверський Донець", pts: [[50.32, 36.90], [50.08, 36.80], [49.70, 36.45], [49.20, 37.25], [48.92, 37.75], [48.88, 38.48]] },
    { name: "Десна", pts: [[52.00, 33.30], [51.60, 32.55], [51.49, 31.30], [50.95, 30.88], [50.56, 30.55]] },
    { name: "Південний Буг", pts: [[49.42, 27.00], [49.23, 28.47], [48.65, 29.35], [48.05, 30.85], [47.55, 31.32], [46.97, 31.98]] },
    { name: "Дністер", pts: [[49.15, 24.75], [48.70, 25.80], [48.55, 26.60], [48.45, 27.80], [48.10, 28.30], [46.35, 30.15]] }
  ];

  function renderOfflineAtlasOverlay() {
    if (!ctx || !map || state.layerKey !== "offlineGrid") return;
    ctx.save();
    // Основні річки атласу
    for (const rv of OFFLINE_ATLAS_RIVERS) {
      ctx.beginPath();
      rv.pts.forEach((pt, idx) => {
        const sp = latLngToPt(pt[0], pt[1]);
        if (idx === 0) ctx.moveTo(sp.x, sp.y);
        else ctx.lineTo(sp.x, sp.y);
      });
      ctx.strokeStyle = "rgba(56, 189, 248, 0.36)";
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();

      const mid = rv.pts[Math.floor(rv.pts.length * 0.5)];
      const mp = latLngToPt(mid[0], mid[1]);
      if (mp.x > -40 && mp.x < canvas.width + 40 && mp.y > -20 && mp.y < canvas.height + 20) {
        ctx.fillStyle = "rgba(125, 211, 252, 0.72)";
        ctx.font = "italic 10px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(rv.name, mp.x, mp.y - 6);
      }
    }

    // Міста й опорні точки з офлайн-каталогу
    const locs = cfg.OFFLINE_LOCATIONS || [];
    for (let i = 0; i < locs.length; i++) {
      const loc = locs[i];
      const sp = latLngToPt(loc.lat, loc.lng);
      if (sp.x < -60 || sp.x > canvas.width + 60 || sp.y < -30 || sp.y > canvas.height + 30) continue;
      ctx.fillStyle = "rgba(226, 232, 240, 0.85)";
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = "600 10.5px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(loc.name, sp.x, sp.y - 6);
    }
    ctx.restore();
  }

  function lng2tile(lon, zoom) {
    return Math.floor(((lon + 180) / 360) * Math.pow(2, zoom));
  }

  function lat2tile(lat, zoom) {
    const rad = (lat * Math.PI) / 180;
    return Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, zoom));
  }

  async function getTileCacheCount() {
    if (!("caches" in window)) return 0;
    try {
      const cache = await caches.open("taktik-tiles-v1");
      const keys = await cache.keys();
      return keys.length;
    } catch (e) {
      return 0;
    }
  }

  async function clearTileCache() {
    if (!("caches" in window)) return false;
    try {
      return await caches.delete("taktik-tiles-v1");
    } catch (e) {
      return false;
    }
  }

  async function cacheCurrentViewportTiles(onProgress) {
    if (!map || !("caches" in window)) return { ok: false, done: 0, total: 0 };
    const tc = cfg.TILE_LAYERS_CONFIG;
    const tplMap = {
      googleHybrid: tc.googleHybrid,
      googleMap: tc.googleMap,
      osm: tc.osm,
      osmDark: tc.osm,
      topo: tc.topo,
      sat: tc.satBase,
      dark: tc.darkBase,
      offlineGrid: tc.googleHybrid
    };
    const chosen = tplMap[state.layerKey] || tc.googleHybrid;
    const subs = (chosen.options && chosen.options.subdomains) || ["0", "1", "2", "3"];
    const bounds = map.getBounds();
    const curZ = Math.round(map.getZoom());
    const minZ = Math.max(10, curZ - 1);
    const maxZ = Math.min(16, curZ + 2);

    const urls = [];
    const MAX_BATCH = 140;
    for (let z = minZ; z <= maxZ && urls.length < MAX_BATCH; z++) {
      const x1 = lng2tile(bounds.getWest(), z);
      const x2 = lng2tile(bounds.getEast(), z);
      const y1 = lat2tile(bounds.getNorth(), z);
      const y2 = lat2tile(bounds.getSouth(), z);
      for (let x = Math.min(x1, x2); x <= Math.max(x1, x2) && urls.length < MAX_BATCH; x++) {
        for (let y = Math.min(y1, y2); y <= Math.max(y1, y2) && urls.length < MAX_BATCH; y++) {
          const s = subs[(Math.abs(x + y)) % subs.length];
          const url = chosen.url
            .replace("{s}", s)
            .replace("{z}", String(z))
            .replace("{x}", String(x))
            .replace("{y}", String(y));
          urls.push(url);
        }
      }
    }

    const total = urls.length;
    let done = 0;
    let cachedOk = 0;
    const cache = await caches.open("taktik-tiles-v1");
    const CONCURRENCY = 6;

    for (let i = 0; i < total; i += CONCURRENCY) {
      const chunk = urls.slice(i, i + CONCURRENCY);
      await Promise.all(
        chunk.map(async (url) => {
          try {
            const existing = await cache.match(url);
            if (existing) {
              cachedOk++;
            } else {
              const resp = await fetch(url, { mode: "no-cors" });
              if (resp && (resp.ok || resp.type === "opaque")) {
                await cache.put(url, resp);
                cachedOk++;
              }
            }
          } catch (e) {}
          done++;
          if (onProgress) onProgress(done, total);
        })
      );
    }
    return { ok: cachedOk > 0, done: cachedOk, total };
  }

  function renderCanvas() {
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!map) return;

    if (state.mode === "cqb" && window.Taktik.cqbRender) {
      window.Taktik.cqbRender.render(ctx, performance.now() / 1000);
      return;
    }

    ctx.save();
    if (state.shakeTime > 0 && state.shakeIntensity > 0) {
      const mag = state.shakeIntensity * Math.min(1, state.shakeTime / 0.25);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    if (state.layerKey === "offlineGrid") {
      renderOfflineAtlasOverlay();
    }
    if (window.Taktik.terrain) {
      window.Taktik.terrain.renderTerrain(ctx, latLngToPt, metersToPx, map.getZoom());
    }
    renderSmoothFrontlines();
    renderOperationalFogOverlay(ctx);

    // Стратегічні вузли захоплення (стриманий бурштиновий #c89d3c)
    for (const node of state.activeNodes) {
      const p = latLngToPt(node.lat, node.lng);
      const col = node.owner === "blue" ? "#3b82f6" : node.owner === "red" ? "#dc2626" : "#c89d3c";
      ctx.fillStyle = "rgba(17, 22, 28, 0.9)";
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (node.capProgress !== undefined && Math.abs(node.capProgress) > 2 && Math.abs(node.capProgress) < 100) {
        const frac = Math.min(1, Math.abs(node.capProgress) / 100);
        ctx.strokeStyle = node.capProgress > 0 ? "#60a5fa" : "#f87171";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 13.5, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * frac);
        ctx.stroke();
      }

      ctx.fillStyle = col;
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("★", p.x, p.y + 4);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 10px sans-serif";
      ctx.fillText(node.name, p.x, p.y - 14);
    }

    // Інструменти Army Map (монохромні slate-grey)
    for (const kz of state.killZones) {
      const p = latLngToPt(kz.lat, kz.lng);
      const rPx = metersToPx(kz.lat, kz.lng, kz.radius);
      ctx.strokeStyle = "rgba(248, 113, 113, 0.55)";
      ctx.fillStyle = "rgba(220, 38, 38, 0.06)";
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = "rgba(248, 113, 113, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p.x - 8, p.y); ctx.lineTo(p.x + 8, p.y);
      ctx.moveTo(p.x, p.y - 8); ctx.lineTo(p.x, p.y + 8);
      ctx.stroke();
      ctx.fillStyle = "#fca5a5";
      ctx.font = "600 9.5px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("ВОГНЕВИЙ МІШОК (+35%)", p.x, p.y - rPx - 5);
    }

    for (const pl of state.phaseLines) {
      const p1 = latLngToPt(pl.lat1, pl.lng1);
      const p2 = latLngToPt(pl.lat2, pl.lng2);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.65)";
      ctx.setLineDash([10, 6]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "bold 10px sans-serif";
      ctx.fillText(pl.label, p1.x + 6, p1.y - 6);
    }

    const arrowPalette = {
      blue: "rgba(96, 165, 250, 0.85)",
      red:  "rgba(248, 113, 113, 0.85)",
      gray: "rgba(148, 163, 184, 0.80)"
    };
    for (const ar of state.tacticalArrows) {
      const p1 = latLngToPt(ar.lat1, ar.lng1);
      const p2 = latLngToPt(ar.lat2, ar.lng2);
      const col = arrowPalette[ar.color] || arrowPalette.gray;
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(p2.x, p2.y);
      ctx.lineTo(p2.x - 11 * Math.cos(ang - 0.45), p2.y - 11 * Math.sin(ang - 0.45));
      ctx.lineTo(p2.x - 11 * Math.cos(ang + 0.45), p2.y - 11 * Math.sin(ang + 0.45));
      ctx.closePath();
      ctx.fill();
    }

    if (state.rulerPts.length === 2) {
      const p1 = latLngToPt(state.rulerPts[0].lat, state.rulerPts[0].lng);
      const p2 = latLngToPt(state.rulerPts[1].lat, state.rulerPts[1].lng);
      const km = (distMeters(state.rulerPts[0].lat, state.rulerPts[0].lng, state.rulerPts[1].lat, state.rulerPts[1].lng) / 1000).toFixed(2);
      ctx.strokeStyle = "rgba(226, 232, 240, 0.8)";
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(state.rulerInfo || `${km} км`, (p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5 - 6);
    }

    for (const op of state.obsPosts) {
      const p = latLngToPt(op.lat, op.lng);
      ctx.fillStyle = "#1f2933";
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 8);
      ctx.lineTo(p.x + 7, p.y + 5);
      ctx.lineTo(p.x - 7, p.y + 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 9px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(op.name, p.x, p.y + 15);
    }

    for (const pt of state.pontoons) {
      const p = latLngToPt(pt.lat, pt.lng);
      if (pt.real) {
        ctx.fillStyle = "rgba(17, 22, 28, 0.9)";
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 2;
        ctx.fillRect(p.x - 10, p.y - 5, 20, 10);
        ctx.strokeRect(p.x - 10, p.y - 5, 20, 10);
        if (pt.hp !== undefined && pt.maxHp && pt.hp < pt.maxHp) {
          const pct = Math.max(0, pt.hp / pt.maxHp);
          ctx.fillStyle = "rgba(13, 17, 23, 0.9)";
          ctx.fillRect(p.x - 12, p.y + 7, 24, 3);
          ctx.fillStyle = "#22d3ee";
          ctx.fillRect(p.x - 12, p.y + 7, 24 * pct, 3);
        }
        ctx.fillStyle = "#67e8f9";
        ctx.font = "600 9px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`🌉 ${pt.name}`, p.x, p.y - 9);
      } else {
        ctx.strokeStyle = "#cbd5e1";
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.6;
        ctx.strokeRect(p.x - 8, p.y - 4, 16, 8);
        ctx.setLineDash([]);
        ctx.fillStyle = "#cbd5e1";
        ctx.font = "600 9px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(pt.name, p.x, p.y - 8);
      }
    }

    for (const mk of state.markers) {
      const p = latLngToPt(mk.lat, mk.lng);
      ctx.fillStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 9.5px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(mk.name, p.x, p.y - 8);
    }

    for (const mf of state.minefields) {
      if (mf.charges <= 0) continue;
      const p = latLngToPt(mf.lat, mf.lng);
      const rPx = metersToPx(mf.lat, mf.lng, mf.radius);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 9px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`МІНИ (${mf.charges})`, p.x, p.y + 3);
    }

    for (const sm of state.smokeClouds) {
      const p = latLngToPt(sm.lat, sm.lng);
      const rPx = metersToPx(sm.lat, sm.lng, sm.radius);
      ctx.fillStyle = "rgba(203, 213, 225, 0.25)";
      ctx.beginPath();
      ctx.arc(p.x, p.y, rPx, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const sc of state.satScans) {
      const p = latLngToPt(sc.lat, sc.lng);
      const rPx = metersToPx(sc.lat, sc.lng, sc.radius);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
      ctx.setLineDash([8, 5]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rPx, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Лінії постачання при виборі юніта чи штабу (монохромні slate-grey)
    const selUnit = state.units.find((x) => x.id === state.selectedId);
    const nowSec = performance.now() / 1000;
    if (selUnit) {
      for (const u of state.units) {
        if (!u.parentHqId) continue;
        if (u.id !== selUnit.id && u.parentHqId !== selUnit.id && u.id !== selUnit.parentHqId) continue;
        const hq = state.units.find((x) => x.id === u.parentHqId);
        if (!hq) continue;
        const p1 = latLngToPt(hq.lat, hq.lng);
        const p2 = latLngToPt(u.lat, u.lng);
        ctx.strokeStyle = u.supplyCut ? "rgba(220, 38, 38, 0.8)" : "rgba(148, 163, 184, 0.42)";
        ctx.setLineDash([4, 5]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
        ctx.setLineDash([]);

        if (u.supplyCut) {
          ctx.fillStyle = "#fca5a5";
          ctx.font = "bold 9px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("ВІДРІЗАНО", (p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5 - 4);
        } else {
          const t = (nowSec * 0.35) % 1;
          ctx.fillStyle = "rgba(226, 232, 240, 0.7)";
          ctx.beginPath();
          ctx.arc(p1.x + (p2.x - p1.x) * t, p1.y + (p2.y - p1.y) * t, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Візуалізація радіусів ППО, РЕБ, окопів та маршрутів
    for (const u of state.units) {
      const p = latLngToPt(u.lat, u.lng);
      const def = cfg.UNIT_DEFS[u.type];
      const isHiddenEnemy = u.faction !== "blue" && window.Taktik.combat && window.Taktik.combat.getVisibilityForBlue(u) === "hidden";

      if (!isHiddenEnemy && u.type === "ad") {
        const dome = u.adRadarActive ? cfg.AD_CONFIG.activeRadius : cfg.AD_CONFIG.ambushRadius;
        const rPx = metersToPx(u.lat, u.lng, dome);
        ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
        ctx.fillStyle = "rgba(148, 163, 184, 0.04)";
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, rPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        if (u.activeRadarBeam) {
          const tp = latLngToPt(u.activeRadarBeam.lat, u.activeRadarBeam.lng);
          ctx.strokeStyle = "rgba(226, 232, 240, 0.8)";
          ctx.setLineDash([4, 3]);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(tp.x, tp.y);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      if (!isHiddenEnemy && u.type === "ew") {
        const rPx = metersToPx(u.lat, u.lng, def.range);
        ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
        ctx.setLineDash([4, 5]);
        ctx.beginPath();
        ctx.arc(p.x, p.y, rPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (!isHiddenEnemy && u.fortified) {
        ctx.strokeStyle = "rgba(226, 232, 240, 0.65)";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 23, Math.PI * 0.1, Math.PI * 0.9);
        ctx.stroke();
      }

      if (u.counterBatteryTimer > 0) {
        ctx.strokeStyle = "#dc2626";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 25, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#fca5a5";
        ctx.font = "bold 9px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("ЗАСІЧКА ПУСКУ", p.x, p.y - 27);
      }

      if (u.faction === "blue" && u.targetLat !== null && u.targetLng !== null) {
        const isAllyBot = u.ownerId && u.ownerId !== "blue_player" && u.ownerId !== "blue_shared";
        const col = u.targetUnitId
          ? (isAllyBot ? "rgba(248, 113, 113, 0.72)" : "#dc2626")
          : (u.rotatingToRear ? "#4ade80" : (isAllyBot ? "rgba(45, 211, 191, 0.58)" : "#60a5fa"));
        const chain = [{ lat: u.targetLat, lng: u.targetLng }];
        if (Array.isArray(u.waypoints) && u.waypoints.length > 0 && !u.targetUnitId) {
          u.waypoints.forEach((wp) => chain.push(wp));
        }

        ctx.strokeStyle = col;
        ctx.setLineDash([6, 4]);
        ctx.lineWidth = isAllyBot ? 1.5 : 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        let prevPt = p;
        let lastPt = p;
        chain.forEach((ptCoord, idx) => {
          const cp = latLngToPt(ptCoord.lat, ptCoord.lng);
          ctx.lineTo(cp.x, cp.y);
          if (idx < chain.length - 1) prevPt = cp;
          lastPt = cp;
        });
        ctx.stroke();
        ctx.setLineDash([]);

        for (let wIdx = 0; wIdx < chain.length - 1; wIdx++) {
          const wpPt = latLngToPt(chain[wIdx].lat, chain[wIdx].lng);
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.arc(wpPt.x, wpPt.y, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }

        const ang = Math.atan2(lastPt.y - prevPt.y, lastPt.x - prevPt.x);
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.moveTo(lastPt.x, lastPt.y);
        ctx.lineTo(lastPt.x - 9 * Math.cos(ang - 0.45), lastPt.y - 9 * Math.sin(ang - 0.45));
        ctx.lineTo(lastPt.x - 9 * Math.cos(ang + 0.45), lastPt.y - 9 * Math.sin(ang + 0.45));
        ctx.closePath();
        ctx.fill();
      }

      if (u.faction === "blue" && (u.replenishState === "fast" || u.replenishState === "field")) {
        const pulseA = 0.72 + Math.sin(nowSec * 5) * 0.25;
        ctx.fillStyle = u.replenishState === "fast" ? `rgba(74, 222, 128, ${pulseA})` : `rgba(134, 239, 172, ${pulseA * 0.85})`;
        ctx.font = "bold 10px sans-serif";
        ctx.textAlign = "left";
        ctx.fillText(u.replenishState === "fast" ? "++" : "+", p.x + 17, p.y - 15);
      }

      const isMultiSel = (state.selectedIds && state.selectedIds.includes(u.id)) || u.id === state.selectedId;
      if (isMultiSel) {
        ctx.strokeStyle = u.id === state.selectedId ? "#e2e8f0" : "#60a5fa";
        ctx.lineWidth = u.id === state.selectedId ? 2.2 : 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 26, 0, Math.PI * 2);
        ctx.stroke();

        const showCircle = u.id === state.selectedId || ((state.selectedIds || []).length <= 4);
        const radMeters = def.isHq ? def.cmdRadius : def.range;
        if (showCircle && radMeters > 0) {
          const rangePx = metersToPx(u.lat, u.lng, radMeters);
          ctx.strokeStyle = u.id === state.selectedId ? "rgba(148, 163, 184, 0.45)" : "rgba(96, 165, 250, 0.28)";
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.arc(p.x, p.y, rangePx, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        if (u.id === state.selectedId && def.minRange > 0) {
          const minPx = metersToPx(u.lat, u.lng, def.minRange);
          ctx.strokeStyle = "rgba(220, 38, 38, 0.55)";
          ctx.beginPath();
          ctx.arc(p.x, p.y, minPx, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    if (state.hoverPreviewRange && state.hoverPreviewRange.radiusM > 0) {
      const hpv = state.hoverPreviewRange;
      const p = latLngToPt(hpv.lat, hpv.lng);
      const rPx = metersToPx(hpv.lat, hpv.lng, hpv.radiusM);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.65)";
      ctx.fillStyle = "rgba(56, 189, 248, 0.05)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      if (hpv.minRadiusM > 0) {
        const minPx = metersToPx(hpv.lat, hpv.lng, hpv.minRadiusM);
        ctx.strokeStyle = "rgba(220, 38, 38, 0.55)";
        ctx.beginPath();
        ctx.arc(p.x, p.y, minPx, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (hpv.label) {
        ctx.fillStyle = "#bae6fd";
        ctx.font = "bold 10px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(hpv.label, p.x, p.y - Math.min(rPx, 90) - 6);
      }
    }

    if (state.hoverLatLng && window.Taktik.combat) {
      const selFiring = window.Taktik.combat.getSelectedPlayerUnits().filter((u) => !cfg.UNIT_DEFS[u.type].isHq && cfg.UNIT_DEFS[u.type].range > 0);
      if (selFiring.length > 0) {
        let hoveredEnemy = null;
        let bestHD = 900;
        for (const e of state.units) {
          if (e.faction === "blue" || window.Taktik.combat.getVisibilityForBlue(e) === "hidden") continue;
          const d = distMeters(state.hoverLatLng.lat, state.hoverLatLng.lng, e.lat, e.lng);
          if (d < bestHD) {
            bestHD = d;
            hoveredEnemy = e;
          }
        }
        if (hoveredEnemy) {
          let minD = Infinity;
          let inRange = false;
          selFiring.forEach((su) => {
            const sd = distMeters(su.lat, su.lng, hoveredEnemy.lat, hoveredEnemy.lng);
            if (sd < minD) minD = sd;
            const sDef = cfg.UNIT_DEFS[su.type];
            if (sd <= sDef.range && sd >= (sDef.minRange || 0)) inRange = true;
          });
          const ep = latLngToPt(hoveredEnemy.lat, hoveredEnemy.lng);
          ctx.fillStyle = inRange ? "#4ade80" : "#f87171";
          ctx.font = "bold 10px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(`${inRange ? "✓ У дальності" : "✖ Поза дальністю"} (${(minD / 1000).toFixed(1)} км)`, ep.x, ep.y + 34);
        }
      }
    }

    if (state.opDragBox) {
      const bx = Math.min(state.opDragBox.x1, state.opDragBox.x2);
      const by = Math.min(state.opDragBox.y1, state.opDragBox.y2);
      const bw = Math.abs(state.opDragBox.x2 - state.opDragBox.x1);
      const bh = Math.abs(state.opDragBox.y2 - state.opDragBox.y1);
      ctx.fillStyle = "rgba(59, 130, 246, 0.16)";
      ctx.strokeStyle = "#60a5fa";
      ctx.lineWidth = 1.5;
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeRect(bx, by, bw, bh);
    }

    if (state.deployType === "hq_bn" && state.mode === "operation") {
      state.units
        .filter((u) => u.faction === "blue" && (u.type === "hq_bde" || u.type === "hq_corps"))
        .forEach((hq) => {
          const p = latLngToPt(hq.lat, hq.lng);
          const rPx = metersToPx(hq.lat, hq.lng, cfg.UNIT_DEFS[hq.type].cmdRadius * cfg.HQ_CONFIG.bnCmdZoneFactor);
          ctx.fillStyle = "rgba(59, 130, 246, 0.05)";
          ctx.strokeStyle = "rgba(148, 163, 184, 0.5)";
          ctx.lineWidth = 1.6;
          ctx.setLineDash([7, 5]);
          ctx.beginPath();
          ctx.arc(p.x, p.y, rPx, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
        });
    }

    for (const p of state.projectiles) {
      const pt = latLngToPt(p.lat, p.lng);
      ctx.fillStyle = p.isRocket ? "#c89d3c" : "#e2e8f0";
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, p.isRocket ? 3 : 2.3, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const sm of state.samMissiles) {
      const p1 = latLngToPt(sm.startLat, sm.startLng);
      const p2 = latLngToPt(sm.endLat, sm.endLng);
      const cx = p1.x + (p2.x - p1.x) * sm.progress;
      const cy = p1.y + (p2.y - p1.y) * sm.progress;
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(cx, cy);
      ctx.stroke();
    }

    for (const ex of state.explosions) {
      const pt = latLngToPt(ex.lat, ex.lng);
      ctx.fillStyle = ex.color || "#c89d3c";
      ctx.globalAlpha = Math.max(0, ex.alpha);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, ex.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    for (const ft of state.floatingTexts) {
      const pt = latLngToPt(ft.lat, ft.lng);
      ctx.fillStyle = ft.color || "#e2e8f0";
      ctx.globalAlpha = Math.max(0, Math.min(1, ft.alpha));
      ctx.font = "bold 11px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(ft.text, pt.x, pt.y - 16);
      ctx.globalAlpha = 1;
    }

    for (const pg of state.allyPings) {
      const pt = latLngToPt(pg.lat, pg.lng);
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
    ctx.restore();
  }

  window.Taktik.map = {
    loadScript,
    ensureLeafletReady,
    initMap,
    applyNightFilter,
    setMapLayer,
    forceInvalidateMap,
    resizeAll,
    getMap,
    containerPointToLatLng,
    panTo,
    setView,
    getViewInfo,
    distMeters,
    offsetLatLng,
    latLngToPt,
    metersToPx,
    buildNatoSvg,
    computeVisualSignature,
    buildMarkerHtml,
    syncUnitVisualState,
    createUnitMarker,
    removeUnitMarker,
    findUnitNearScreenPoint,
    handleArmyToolTap,
    computeTerritoryShare,
    renderSmoothFrontlines,
    getTileCacheCount,
    clearTileCache,
    cacheCurrentViewportTiles,
    renderCanvas
  };
})();
