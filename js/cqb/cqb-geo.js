(function () {
  "use strict";

  window.Taktik = window.Taktik || {};

  const GEO_DATA = {
    vovchansk: {
      rivers: [
        {
          name: "р. Вовча",
          halfWidthM: 22,
          pts: [
            [50.2968, 36.9155],
            [50.2940, 36.9218],
            [50.2916, 36.9255],
            [50.2886, 36.9284],
            [50.2852, 36.9316],
            [50.2828, 36.9355],
            [50.2858, 36.9398],
            [50.2914, 36.9436],
            [50.2948, 36.9470]
          ]
        }
      ],
      bridges: [
        { name: "Міст (вул. Привокзальна)", lat: 50.2880, lng: 36.9288, radiusM: 42 },
        { name: "Північний міст (Авіаційна)", lat: 50.2918, lng: 36.9254, radiusM: 42 },
        { name: "Східний міст (Соборна)", lat: 50.2862, lng: 36.9402, radiusM: 42 }
      ],
      blocks: [
        { name: "Цехи ВАЗ",            minLat: 50.2905, maxLat: 50.2932, minLng: 36.9182, maxLng: 36.9222 },
        { name: "АС Вовчанськ",        minLat: 50.2845, maxLat: 50.2866, minLng: 36.9195, maxLng: 36.9235 },
        { name: "Лікарня ЦРЛ",         minLat: 50.2896, maxLat: 50.2914, minLng: 36.9264, maxLng: 36.9292 },
        { name: "Квартал Авіаційна",   minLat: 50.2936, maxLat: 50.2958, minLng: 36.9332, maxLng: 36.9372 },
        { name: "Ліцей №1",            minLat: 50.2892, maxLat: 50.2914, minLng: 36.9328, maxLng: 36.9362 },
        { name: "Центр (Соборна)",     minLat: 50.2874, maxLat: 50.2896, minLng: 36.9370, maxLng: 36.9406 },
        { name: "Східний квартал",     minLat: 50.2905, maxLat: 50.2935, minLng: 36.9410, maxLng: 36.9455 },
        { name: "вул. Харківська",     minLat: 50.2825, maxLat: 50.2848, minLng: 36.9365, maxLng: 36.9405 }
      ]
    },
    irpin: {
      rivers: [
        {
          name: "р. Ірпінь",
          halfWidthM: 24,
          pts: [
            [50.5280, 30.2525],
            [50.5235, 30.2520],
            [50.5190, 30.2535],
            [50.5140, 30.2545]
          ]
        }
      ],
      bridges: [
        { name: "Центральний міст", lat: 50.5195, lng: 30.2532, radiusM: 45 },
        { name: "Північний перехід", lat: 50.5240, lng: 30.2521, radiusM: 45 }
      ],
      blocks: [
        { name: "Міська рада",        minLat: 50.5196, maxLat: 50.5212, minLng: 30.2428, maxLng: 30.2456 },
        { name: "Вокзал Ірпінь",      minLat: 50.5188, maxLat: 50.5206, minLng: 30.2458, maxLng: 30.2488 },
        { name: "Податковий ун-т",    minLat: 50.5180, maxLat: 50.5196, minLng: 30.2418, maxLng: 30.2448 },
        { name: "Центральний парк",   minLat: 50.5176, maxLat: 50.5195, minLng: 30.2388, maxLng: 30.2418 },
        { name: "Ліцей №1",           minLat: 50.5212, maxLat: 50.5232, minLng: 30.2398, maxLng: 30.2428 },
        { name: "вул. Соборна",       minLat: 50.5230, maxLat: 50.5250, minLng: 30.2448, maxLng: 30.2482 },
        { name: "Південний квартал",  minLat: 50.5142, maxLat: 50.5162, minLng: 30.2456, maxLng: 30.2488 }
      ]
    },
    toretsk: {
      rivers: [
        {
          name: "Канал / Ставок",
          halfWidthM: 20,
          pts: [
            [48.4025, 37.8442],
            [48.3982, 37.8452],
            [48.3940, 37.8458],
            [48.3895, 37.8452]
          ]
        }
      ],
      bridges: [
        { name: "Центральний переїзд", lat: 48.3962, lng: 37.8454, radiusM: 45 },
        { name: "Переїзд (Шахтна)",    lat: 48.3918, lng: 37.8456, radiusM: 45 }
      ],
      blocks: [
        { name: "Міська рада",          minLat: 48.3954, maxLat: 48.3972, minLng: 37.8432, maxLng: 37.8464 },
        { name: "Шахта «Центральна»",   minLat: 48.3902, maxLat: 48.3926, minLng: 37.8390, maxLng: 37.8426 },
        { name: "Стадіон Авангард",     minLat: 48.3985, maxLat: 48.4006, minLng: 37.8478, maxLng: 37.8512 },
        { name: "Західний м-рн",        minLat: 48.3955, maxLat: 48.3976, minLng: 37.8344, maxLng: 37.8380 },
        { name: "вул. Грушевського",    minLat: 48.3935, maxLat: 48.3956, minLng: 37.8502, maxLng: 37.8538 },
        { name: "Північна промзона",    minLat: 48.4004, maxLat: 48.4026, minLng: 37.8406, maxLng: 37.8444 },
        { name: "Південний рубіж",      minLat: 48.3878, maxLat: 48.3898, minLng: 37.8448, maxLng: 37.8482 }
      ]
    },
    bakhmut: {
      rivers: [
        {
          name: "р. Бахмутка",
          halfWidthM: 18,
          pts: [
            [48.6030, 38.0065],
            [48.5990, 38.0058],
            [48.5955, 38.0050],
            [48.5915, 38.0042],
            [48.5875, 38.0030]
          ]
        }
      ],
      bridges: [
        { name: "Центральний міст (Бахмутка)", lat: 48.5975, lng: 38.0052, radiusM: 42 },
        { name: "Південний міст", lat: 48.5920, lng: 38.0043, radiusM: 42 }
      ],
      blocks: [
        { name: "Центр / Рада",      minLat: 48.5945, maxLat: 48.5966, minLng: 37.9985, maxLng: 38.0022 },
        { name: "Західний м-рн",     minLat: 48.5938, maxLat: 48.5960, minLng: 37.9875, maxLng: 37.9918 },
        { name: "Промзона АЗОМ",     minLat: 48.5988, maxLat: 48.6012, minLng: 37.9955, maxLng: 37.9998 },
        { name: "Вокзал Бахмут",     minLat: 48.5910, maxLat: 48.5932, minLng: 38.0052, maxLng: 38.0088 },
        { name: "Нижній парк",       minLat: 48.5895, maxLat: 48.5918, minLng: 37.9945, maxLng: 37.9985 },
        { name: "Східний сектор",    minLat: 48.5975, maxLat: 48.5998, minLng: 38.0105, maxLng: 38.0145 }
      ]
    },
    avdiivka: {
      rivers: [],
      bridges: [],
      blocks: [
        { name: "9-й квартал",       minLat: 48.1376, maxLat: 48.1402, minLng: 37.7355, maxLng: 37.7398 },
        { name: "Центр / Бульвар",   minLat: 48.1412, maxLat: 48.1434, minLng: 37.7440, maxLng: 37.7482 },
        { name: "Цехи АКХЗ",         minLat: 48.1475, maxLat: 48.1508, minLng: 37.7190, maxLng: 37.7240 },
        { name: "Вокзал Авдіївка",   minLat: 48.1364, maxLat: 48.1386, minLng: 37.7470, maxLng: 37.7512 },
        { name: "Промка (Південь)",  minLat: 48.1274, maxLat: 48.1298, minLng: 37.7545, maxLng: 37.7588 },
        { name: "Північні квартали", minLat: 48.1444, maxLat: 48.1468, minLng: 37.7335, maxLng: 37.7378 },
        { name: "Вул. Гагаріна",     minLat: 48.1328, maxLat: 48.1352, minLng: 37.7400, maxLng: 37.7442 }
      ]
    },
    kherson: {
      rivers: [
        {
          name: "р. Кошова",
          halfWidthM: 28,
          pts: [
            [46.6305, 32.5960],
            [46.6265, 32.6015],
            [46.6248, 32.6042],
            [46.6225, 32.6095]
          ]
        }
      ],
      bridges: [
        { name: "Міст на Корабел", lat: 46.6248, lng: 32.6042, radiusM: 46 }
      ],
      blocks: [
        { name: "Річковий порт",     minLat: 46.6255, maxLat: 46.6278, minLng: 32.6095, maxLng: 32.6138 },
        { name: "Набережна",         minLat: 46.6285, maxLat: 46.6308, minLng: 32.6155, maxLng: 32.6198 },
        { name: "Центр / Свободи",   minLat: 46.6340, maxLat: 46.6365, minLng: 32.6145, maxLng: 32.6190 },
        { name: "Острів Корабел",    minLat: 46.6202, maxLat: 46.6228, minLng: 32.5945, maxLng: 32.5988 },
        { name: "Вокзал Херсон",     minLat: 46.6372, maxLat: 46.6394, minLng: 32.6058, maxLng: 32.6100 },
        { name: "Східна пристань",   minLat: 46.6315, maxLat: 46.6338, minLng: 32.6235, maxLng: 32.6278 }
      ]
    }
  };

  let activeRivers = [];
  let activeBridges = [];
  let activeBlocks = [];

  function latLngToMeters(lat, lng, cLat, cLng) {
    const cosLat = Math.cos((cLat * Math.PI) / 180) || 0.6;
    return {
      x: (lng - cLng) * 111320 * cosLat,
      y: (lat - cLat) * 111320
    };
  }

  function loadGeoForMap(mapKey, cLat, cLng, objectives) {
    const raw = GEO_DATA[mapKey];
    if (!raw) {
      activeRivers = [];
      activeBridges = [];
      const srcObjs = Array.isArray(objectives) && objectives.length > 0
        ? objectives
        : [{ name: "Центр", cx: 0, cy: 0 }, { name: "Захід", cx: -160, cy: 140 }, { name: "Схід", cx: 160, cy: -140 }];
      activeBlocks = [];
      srcObjs.forEach((obj, idx) => {
        const offsets = [
          { dx: -48, dy: 52, hw: 36, hh: 24 },
          { dx: 48, dy: -52, hw: 36, hh: 24 }
        ];
        offsets.forEach((off, j) => {
          const cx = obj.cx + off.dx;
          const cy = obj.cy + off.dy;
          activeBlocks.push({
            id: `cblk_${idx}_${j}`,
            name: `${obj.name} (квартал)`,
            minX: cx - off.hw,
            maxX: cx + off.hw,
            minY: cy - off.hh,
            maxY: cy + off.hh,
            cx,
            cy,
            halfW: off.hw,
            halfH: off.hh
          });
        });
      });
      return;
    }

    activeRivers = raw.rivers.map((rv) => ({
      name: rv.name,
      halfWidthM: rv.halfWidthM || 22,
      pts: rv.pts.map(([lat, lng]) => latLngToMeters(lat, lng, cLat, cLng))
    }));

    activeBridges = raw.bridges.map((br) => {
      const mPt = latLngToMeters(br.lat, br.lng, cLat, cLng);
      return {
        name: br.name,
        lat: br.lat,
        lng: br.lng,
        mx: mPt.x,
        my: mPt.y,
        radiusM: br.radiusM || 42
      };
    });

    activeBlocks = raw.blocks.map((bl, idx) => {
      const sw = latLngToMeters(bl.minLat, bl.minLng, cLat, cLng);
      const ne = latLngToMeters(bl.maxLat, bl.maxLng, cLat, cLng);
      const minX = Math.min(sw.x, ne.x);
      const maxX = Math.max(sw.x, ne.x);
      const minY = Math.min(sw.y, ne.y);
      const maxY = Math.max(sw.y, ne.y);
      return {
        id: `blk_${idx}`,
        name: bl.name,
        minX,
        maxX,
        minY,
        maxY,
        cx: (minX + maxX) * 0.5,
        cy: (minY + maxY) * 0.5,
        halfW: (maxX - minX) * 0.5,
        halfH: (maxY - minY) * 0.5
      };
    });
  }

  function findBlockAtMeters(mx, my) {
    for (let i = 0; i < activeBlocks.length; i++) {
      const b = activeBlocks[i];
      if (mx >= b.minX && mx <= b.maxX && my >= b.minY && my <= b.maxY) {
        return b;
      }
    }
    return null;
  }

  function segmentIntersectsAabb(x1, y1, x2, y2, b) {
    const vx = x2 - x1;
    const vy = y2 - y1;
    let t0 = 0;
    let t1 = 1;
    const checks = [
      [-vx, x1 - b.minX],
      [vx, b.maxX - x1],
      [-vy, y1 - b.minY],
      [vy, b.maxY - y1]
    ];
    for (let i = 0; i < 4; i++) {
      const p = checks[i][0];
      const q = checks[i][1];
      if (Math.abs(p) < 1e-6) {
        if (q < 0) return false;
      } else {
        const r = q / p;
        if (p < 0) {
          if (r > t1) return false;
          if (r > t0) t0 = r;
        } else {
          if (r < t0) return false;
          if (r < t1) t1 = r;
        }
      }
    }
    return t0 <= t1;
  }

  function segmentBlockedByUrbanBlocks(ax, ay, bx, by, blockIdA, blockIdB) {
    for (let i = 0; i < activeBlocks.length; i++) {
      const b = activeBlocks[i];
      if (b.id === blockIdA || b.id === blockIdB) continue;
      if (segmentIntersectsAabb(ax, ay, bx, by, b)) return true;
    }
    return false;
  }

  function distPointToSeg(px, py, ax, ay, bx, by) {
    const vx = bx - ax;
    const vy = by - ay;
    const lenSq = vx * vx + vy * vy;
    if (lenSq < 1e-4) return Math.hypot(px - ax, py - ay);
    const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
    return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
  }

  function findNearestBridgeMeters(mx, my) {
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < activeBridges.length; i++) {
      const br = activeBridges[i];
      const d = Math.hypot(br.mx - mx, br.my - my);
      if (d < bestD) {
        bestD = d;
        best = br;
      }
    }
    return best ? { bridge: best, dist: bestD } : null;
  }

  function isPointOnRiverMeters(mx, my) {
    for (let i = 0; i < activeBridges.length; i++) {
      const br = activeBridges[i];
      if (Math.hypot(br.mx - mx, br.my - my) <= br.radiusM) {
        return { onRiver: true, onBridge: true, riverName: br.name, nearestBridge: br };
      }
    }

    for (let r = 0; r < activeRivers.length; r++) {
      const rv = activeRivers[r];
      for (let i = 0; i < rv.pts.length - 1; i++) {
        const d = distPointToSeg(mx, my, rv.pts[i].x, rv.pts[i].y, rv.pts[i + 1].x, rv.pts[i + 1].y);
        if (d <= rv.halfWidthM) {
          const nb = findNearestBridgeMeters(mx, my);
          return {
            onRiver: true,
            onBridge: false,
            riverName: rv.name,
            nearestBridge: nb ? nb.bridge : null
          };
        }
      }
    }

    return { onRiver: false, onBridge: false, riverName: null, nearestBridge: null };
  }

  window.Taktik.cqbGeo = {
    loadGeoForMap,
    findBlockAtMeters,
    segmentBlockedByUrbanBlocks,
    findNearestBridgeMeters,
    isPointOnRiverMeters
  };
})();
