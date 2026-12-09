(function () {
  "use strict";

  window.Taktik = window.Taktik || {};

  const cfg = window.Taktik.config;
  const state = window.Taktik.state;

  function distM(lat1, lng1, lat2, lng2) {
    const R = 6371000;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function offsetPt(lat, lng, distMeters, angleRad) {
    return [
      lat + (distMeters * Math.cos(angleRad)) / 111320,
      lng + (distMeters * Math.sin(angleRad)) / (111320 * Math.cos((lat * Math.PI) / 180))
    ];
  }

  function makeCirclePoly(lat, lng, radLatM, radLngM, sides, rot) {
    const pts = [];
    const n = sides || 8;
    const r = rot || 0;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n + r;
      const dLat = (Math.cos(a) * radLatM) / 111320;
      const dLng = (Math.sin(a) * radLngM) / (111320 * Math.cos((lat * Math.PI) / 180));
      pts.push([lat + dLat, lng + dLng]);
    }
    return pts;
  }

  const SCENARIO_TERRAIN = {
    kharkiv: {
      center: [49.9935, 36.26],
      polygons: [
        { type: "urban", name: "Харків (Центр)", pts: [[50.025, 36.205], [50.032, 36.265], [50.018, 36.318], [49.985, 36.325], [49.962, 36.280], [49.968, 36.215]] },
        { type: "urban", name: "Пісочин", pts: [[49.972, 36.085], [49.975, 36.135], [49.948, 36.140], [49.945, 36.088]] },
        { type: "urban", name: "Чугуїв", pts: [[49.855, 36.645], [49.858, 36.705], [49.825, 36.710], [49.822, 36.650]] },
        { type: "forest", name: "Лісопарк", pts: [[50.068, 36.210], [50.072, 36.285], [50.038, 36.292], [50.032, 36.218]] },
        { type: "forest", name: "Жихорський ліс", pts: [[49.935, 36.245], [49.940, 36.320], [49.905, 36.315], [49.900, 36.242]] },
        { type: "forest", name: "Мала Рогань", pts: [[49.992, 36.395], [50.015, 36.465], [49.975, 36.475], [49.965, 36.405]] },
        { type: "forest", name: "Західний ліс", pts: [[50.015, 36.040], [50.022, 36.115], [49.985, 36.112], [49.980, 36.045]] }
      ],
      rivers: [
        { name: "Сіверський Донець", widthM: 260, pts: [[50.14, 36.82], [50.0735, 36.798], [49.98, 36.76], [49.84, 36.70]] }
      ],
      bridges: [
        { id: "kh_br_sd", name: "Дамба Салтів", lat: 50.0735, lng: 36.798, radiusM: 420, hp: 220, maxHp: 220, destroyed: false },
        { id: "kh_br_ch", name: "Чугуївський міст", lat: 49.840, lng: 36.700, radiusM: 400, hp: 200, maxHp: 200, destroyed: false }
      ]
    },
    saltiv: {
      center: [50.0735, 36.7980],
      polygons: [
        { type: "urban", name: "Старий Салтів", pts: [[50.088, 36.755], [50.090, 36.786], [50.062, 36.788], [50.060, 36.758]] },
        { type: "urban", name: "Металівка", pts: [[50.086, 36.812], [50.088, 36.850], [50.062, 36.852], [50.060, 36.815]] },
        { type: "forest", name: "Західний ліс", pts: [[50.118, 36.715], [50.125, 36.775], [50.092, 36.780], [50.090, 36.718]] },
        { type: "forest", name: "Салтівський бір", pts: [[50.055, 36.820], [50.058, 36.890], [50.015, 36.885], [50.012, 36.818]] },
        { type: "forest", name: "Північний бір", pts: [[50.132, 36.825], [50.135, 36.885], [50.098, 36.882], [50.096, 36.822]] }
      ],
      rivers: [
        { name: "Сіверський Донець", widthM: 280, pts: [[50.16, 36.825], [50.115, 36.812], [50.088, 36.803], [50.0735, 36.798], [50.055, 36.795], [50.025, 36.790], [49.985, 36.778]] }
      ],
      bridges: [
        { id: "sl_dam", name: "Старосалтівська дамба", lat: 50.0735, lng: 36.798, radiusM: 420, hp: 220, maxHp: 220, destroyed: false },
        { id: "sl_north", name: "Північна переправа", lat: 50.115, lng: 36.812, radiusM: 380, hp: 160, maxHp: 160, destroyed: false }
      ]
    },
    karpaty: {
      center: [48.3050, 24.4200],
      polygons: [
        { type: "urban", name: "Яблуниця", pts: [[48.322, 24.448], [48.326, 24.482], [48.302, 24.488], [48.298, 24.452]] },
        { type: "forest", name: "Західний масив", pts: [[48.350, 24.335], [48.352, 24.415], [48.285, 24.410], [48.280, 24.340]] },
        { type: "forest", name: "Північні смереки", pts: [[48.365, 24.420], [48.368, 24.495], [48.325, 24.485], [48.322, 24.422]] },
        { type: "forest", name: "Східний хребет", pts: [[48.295, 24.450], [48.298, 24.535], [48.235, 24.530], [48.232, 24.445]] }
      ],
      rivers: [
        { name: "р. Прут", widthM: 150, pts: [[48.37, 24.51], [48.33, 24.47], [48.295, 24.435], [48.265, 24.405], [48.22, 24.37]] }
      ],
      bridges: [
        { id: "kp_br_1", name: "Гірський міст", lat: 48.298, lng: 24.438, radiusM: 380, hp: 180, maxHp: 180, destroyed: false },
        { id: "kp_br_2", name: "Південний міст", lat: 48.268, lng: 24.408, radiusM: 380, hp: 180, maxHp: 180, destroyed: false }
      ]
    },
    kupiansk: {
      center: [49.7114, 37.6210],
      polygons: [
        { type: "urban", name: "Куп'янськ (Захід)", pts: [[49.728, 37.585], [49.730, 37.626], [49.696, 37.628], [49.694, 37.588]] },
        { type: "urban", name: "Заоскілля", pts: [[49.726, 37.638], [49.728, 37.685], [49.696, 37.688], [49.694, 37.640]] },
        { type: "forest", name: "Північний бір", pts: [[49.765, 37.590], [49.768, 37.665], [49.734, 37.662], [49.732, 37.592]] },
        { type: "forest", name: "Оскільський ліс", pts: [[49.685, 37.645], [49.688, 37.715], [49.648, 37.710], [49.645, 37.642]] }
      ],
      rivers: [
        { name: "р. Оскіл", widthM: 210, pts: [[49.78, 37.648], [49.745, 37.638], [49.712, 37.632], [49.680, 37.635], [49.640, 37.625]] }
      ],
      bridges: [
        { id: "ku_br_c", name: "Центральний міст (Куп'янськ)", lat: 49.712, lng: 37.632, radiusM: 400, hp: 200, maxHp: 200, destroyed: false },
        { id: "ku_br_rw", name: "Залізнична переправа", lat: 49.682, lng: 37.635, radiusM: 380, hp: 200, maxHp: 200, destroyed: false }
      ]
    },
    battle_2v2: {
      center: [50.02, 36.55],
      polygons: [
        { type: "urban", name: "Харків (Схід)", pts: [[50.025, 36.205], [50.032, 36.295], [49.970, 36.310], [49.962, 36.215]] },
        { type: "urban", name: "Чугуїв", pts: [[49.855, 36.645], [49.858, 36.705], [49.825, 36.710], [49.822, 36.650]] },
        { type: "urban", name: "Старий Салтів", pts: [[50.088, 36.755], [50.090, 36.786], [50.062, 36.788], [50.060, 36.758]] },
        { type: "forest", name: "Лісопарк", pts: [[50.085, 36.24], [50.092, 36.34], [50.045, 36.345], [50.040, 36.245]] },
        { type: "forest", name: "Салтівський бір", pts: [[50.055, 36.820], [50.058, 36.890], [50.010, 36.885], [50.008, 36.818]] },
        { type: "forest", name: "Мала Рогань", pts: [[49.975, 36.44], [49.985, 36.54], [49.935, 36.545], [49.930, 36.445]] },
        { type: "forest", name: "Чугуївський ліс", pts: [[49.875, 36.58], [49.882, 36.655], [49.840, 36.66], [49.835, 36.585]] }
      ],
      rivers: [
        { name: "Сіверський Донець", widthM: 250, pts: [[50.22, 36.88], [50.14, 36.82], [50.0735, 36.798], [49.98, 36.76], [49.89, 36.72], [49.835, 36.68], [49.74, 36.56], [49.64, 36.44]] }
      ],
      bridges: [
        { id: "b2_br_saltiv", name: "Старий Салтів", lat: 50.0735, lng: 36.798, radiusM: 450, hp: 220, maxHp: 220, destroyed: false },
        { id: "b2_br_pech",   name: "Печенізька дамба", lat: 49.935, lng: 36.740, radiusM: 450, hp: 220, maxHp: 220, destroyed: false },
        { id: "b2_br_chuh",   name: "Чугуївський міст", lat: 49.835, lng: 36.680, radiusM: 450, hp: 220, maxHp: 220, destroyed: false }
      ]
    },
    battle_3v3: {
      center: [49.95, 36.75],
      polygons: [
        { type: "urban", name: "Вільхівка", pts: [[50.015, 36.46], [50.020, 36.52], [49.990, 36.525], [49.988, 36.465]] },
        { type: "urban", name: "Чугуїв", pts: [[49.855, 36.645], [49.858, 36.710], [49.822, 36.712], [49.820, 36.648]] },
        { type: "urban", name: "Печеніги", pts: [[49.890, 36.91], [49.895, 36.96], [49.860, 36.962], [49.858, 36.912]] },
        { type: "urban", name: "Зміїв", pts: [[49.705, 36.33], [49.710, 36.39], [49.675, 36.392], [49.672, 36.335]] },
        { type: "forest", name: "Салтівський бір", pts: [[50.060, 36.820], [50.062, 36.900], [50.000, 36.895], [49.998, 36.815]] },
        { type: "forest", name: "Чугуївський масив", pts: [[49.910, 36.58], [49.920, 36.67], [49.865, 36.675], [49.860, 36.585]] },
        { type: "forest", name: "Зміївські ліси", pts: [[49.740, 36.42], [49.750, 36.53], [49.685, 36.535], [49.680, 36.425]] },
        { type: "forest", name: "Малинівський ліс", pts: [[49.815, 36.71], [49.825, 36.82], [49.770, 36.825], [49.765, 36.715]] }
      ],
      rivers: [
        { name: "Сіверський Донець", widthM: 250, pts: [[50.22, 36.88], [50.14, 36.82], [50.0735, 36.798], [49.98, 36.76], [49.89, 36.72], [49.835, 36.68], [49.74, 36.56], [49.64, 36.44]] }
      ],
      bridges: [
        { id: "b3_br_saltiv", name: "Старий Салтів", lat: 50.0735, lng: 36.798, radiusM: 450, hp: 220, maxHp: 220, destroyed: false },
        { id: "b3_br_pech",   name: "Печенізька дамба", lat: 49.935, lng: 36.740, radiusM: 450, hp: 220, maxHp: 220, destroyed: false },
        { id: "b3_br_chuh",   name: "Чугуївський міст", lat: 49.835, lng: 36.680, radiusM: 450, hp: 220, maxHp: 220, destroyed: false },
        { id: "b3_br_zmiiv",  name: "Зміївська переправа", lat: 49.690, lng: 36.500, radiusM: 450, hp: 220, maxHp: 220, destroyed: false }
      ]
    },
    kyiv: {
      center: [50.4501, 30.5234],
      polygons: [
        { type: "urban", name: "Київ (Правий берег)", pts: [[50.495, 30.40], [50.505, 30.52], [50.415, 30.545], [50.405, 30.41]] },
        { type: "urban", name: "Дарниця / Позняки",   pts: [[50.475, 30.585], [50.480, 30.675], [50.395, 30.670], [50.392, 30.580]] },
        { type: "forest", name: "Пуща-Водиця",        pts: [[50.560, 30.31], [50.565, 30.43], [50.510, 30.435], [50.505, 30.315]] },
        { type: "forest", name: "Голосіївський ліс",  pts: [[50.395, 30.47], [50.400, 30.54], [50.355, 30.545], [50.350, 30.475]] },
        { type: "forest", name: "Дарницький ліс",     pts: [[50.485, 30.675], [50.490, 30.76], [50.415, 30.755], [50.410, 30.678]] }
      ],
      rivers: [
        { name: "р. Дніпро", widthM: 320, pts: [[50.56, 30.53], [50.49, 30.535], [50.450, 30.545], [50.415, 30.555], [50.36, 30.57]] }
      ],
      bridges: [
        { id: "ky_br_1", name: "Північний міст",  lat: 50.490, lng: 30.535, radiusM: 460, hp: 240, maxHp: 240, destroyed: false },
        { id: "ky_br_2", name: "Міст Метро",      lat: 50.443, lng: 30.564, radiusM: 460, hp: 240, maxHp: 240, destroyed: false },
        { id: "ky_br_3", name: "Південний міст",  lat: 50.395, lng: 30.576, radiusM: 460, hp: 240, maxHp: 240, destroyed: false }
      ]
    },
    dnipro: {
      center: [48.4647, 35.0462],
      polygons: [
        { type: "urban", name: "Дніпро (Правий)",  pts: [[48.495, 34.96], [48.498, 35.065], [48.425, 35.070], [48.420, 34.965]] },
        { type: "urban", name: "Лівобережний",     pts: [[48.535, 35.03], [48.538, 35.135], [48.485, 35.138], [48.482, 35.035]] },
        { type: "forest", name: "Самарський ліс",  pts: [[48.580, 35.15], [48.585, 35.25], [48.515, 35.245], [48.510, 35.145]] },
        { type: "forest", name: "Діївка (Ліс)",    pts: [[48.495, 34.86], [48.500, 34.94], [48.455, 34.945], [48.450, 34.865]] }
      ],
      rivers: [
        { name: "р. Дніпро", widthM: 340, pts: [[48.53, 34.94], [48.495, 35.01], [48.473, 35.055], [48.445, 35.095], [48.40, 35.14]] }
      ],
      bridges: [
        { id: "dn_br_1", name: "Кайдацький міст", lat: 48.495, lng: 34.965, radiusM: 460, hp: 220, maxHp: 220, destroyed: false },
        { id: "dn_br_2", name: "Центральний міст",lat: 48.473, lng: 35.055, radiusM: 460, hp: 240, maxHp: 240, destroyed: false },
        { id: "dn_br_3", name: "Південний міст",  lat: 48.415, lng: 35.115, radiusM: 460, hp: 220, maxHp: 220, destroyed: false }
      ]
    },
    lviv: {
      center: [49.8397, 24.0297],
      polygons: [
        { type: "urban", name: "Львів (Центр)",    pts: [[49.870, 23.97], [49.875, 24.075], [49.805, 24.080], [49.800, 23.975]] },
        { type: "forest", name: "Винниківський ліс", pts: [[49.845, 24.085], [49.850, 24.165], [49.795, 24.160], [49.790, 24.088]] },
        { type: "forest", name: "Брюховичі (Ліс)",   pts: [[49.915, 23.92], [49.920, 24.01], [49.872, 24.008], [49.870, 23.922]] }
      ],
      rivers: [
        { name: "р. Полтвяна долина", widthM: 130, pts: [[49.91, 24.10], [49.865, 24.13], [49.825, 24.15], [49.78, 24.18]] }
      ],
      bridges: [
        { id: "lv_br_1", name: "Північний міст", lat: 49.865, lng: 24.130, radiusM: 400, hp: 180, maxHp: 180, destroyed: false },
        { id: "lv_br_2", name: "Винниківський міст", lat: 49.825, lng: 24.150, radiusM: 400, hp: 180, maxHp: 180, destroyed: false }
      ]
    },
    odesa: {
      center: [46.4825, 30.7233],
      polygons: [
        { type: "urban", name: "Одеса",             pts: [[46.525, 30.66], [46.530, 30.755], [46.415, 30.750], [46.410, 30.655]] },
        { type: "urban", name: "Чорноморськ",       pts: [[46.325, 30.62], [46.330, 30.67], [46.290, 30.675], [46.285, 30.625]] },
        { type: "forest", name: "Дальницький ліс",  pts: [[46.445, 30.53], [46.450, 30.60], [46.405, 30.595], [46.400, 30.535]] }
      ],
      rivers: [
        { name: "Сухий лиман", widthM: 200, pts: [[46.41, 30.61], [46.375, 30.64], [46.345, 30.675], [46.315, 30.695]] }
      ],
      bridges: [
        { id: "od_br_1", name: "Переправа Сухий лиман", lat: 46.365, lng: 30.652, radiusM: 420, hp: 200, maxHp: 200, destroyed: false }
      ]
    },
    sumy: {
      center: [50.9077, 34.7981],
      polygons: [
        { type: "urban", name: "Суми",              pts: [[50.945, 34.745], [50.950, 34.855], [50.875, 34.860], [50.870, 34.748]] },
        { type: "forest", name: "Токарівський ліс", pts: [[50.925, 34.875], [50.930, 34.960], [50.865, 34.955], [50.860, 34.878]] }
      ],
      rivers: [
        { name: "р. Псел", widthM: 170, pts: [[50.98, 34.86], [50.925, 34.83], [50.895, 34.81], [50.84, 34.78]] }
      ],
      bridges: [
        { id: "su_br_1", name: "Харківський міст", lat: 50.905, lng: 34.818, radiusM: 400, hp: 190, maxHp: 190, destroyed: false },
        { id: "su_br_2", name: "Північний міст",   lat: 50.940, lng: 34.838, radiusM: 400, hp: 190, maxHp: 190, destroyed: false }
      ]
    },
    zaporizhzhia: {
      center: [47.8388, 35.1396],
      polygons: [
        { type: "urban", name: "Запоріжжя",        pts: [[47.885, 35.09], [47.890, 35.20], [47.800, 35.205], [47.795, 35.095]] },
        { type: "forest", name: "Хортицький ліс",  pts: [[47.855, 35.03], [47.860, 35.085], [47.805, 35.088], [47.800, 35.035]] }
      ],
      rivers: [
        { name: "р. Дніпро", widthM: 320, pts: [[47.90, 35.05], [47.868, 35.085], [47.835, 35.105], [47.78, 35.125]] }
      ],
      bridges: [
        { id: "zp_br_1", name: "ДніпроГЕС",         lat: 47.868, lng: 35.085, radiusM: 460, hp: 250, maxHp: 250, destroyed: false },
        { id: "zp_br_2", name: "Преображенський міст", lat: 47.835, lng: 35.105, radiusM: 450, hp: 220, maxHp: 220, destroyed: false }
      ]
    },
    kramatorsk: {
      center: [48.7389, 37.5844],
      polygons: [
        { type: "urban", name: "Краматорськ",      pts: [[48.775, 37.535], [48.780, 37.635], [48.705, 37.640], [48.700, 37.540]] },
        { type: "urban", name: "Слов'янськ",       pts: [[48.885, 37.560], [48.890, 37.655], [48.825, 37.658], [48.820, 37.565]] },
        { type: "forest", name: "Святогірський бір", pts: [[48.940, 37.52], [48.945, 37.65], [48.895, 37.652], [48.890, 37.525]] }
      ],
      rivers: [
        { name: "р. Казенний Торець", widthM: 160, pts: [[48.91, 37.62], [48.84, 37.61], [48.74, 37.595], [48.66, 37.56]] }
      ],
      bridges: [
        { id: "kr_br_1", name: "Слов'янський міст",  lat: 48.845, lng: 37.610, radiusM: 400, hp: 190, maxHp: 190, destroyed: false },
        { id: "kr_br_2", name: "Краматорський міст", lat: 48.740, lng: 37.595, radiusM: 400, hp: 190, maxHp: 190, destroyed: false }
      ]
    }
  };

  function computeBBox(pts, padDeg) {
    const pad = padDeg || 0;
    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    for (const p of pts) {
      if (p[0] < minLat) minLat = p[0];
      if (p[0] > maxLat) maxLat = p[0];
      if (p[1] < minLng) minLng = p[1];
      if (p[1] > maxLng) maxLng = p[1];
    }
    return { minLat: minLat - pad, maxLat: maxLat + pad, minLng: minLng - pad, maxLng: maxLng + pad };
  }

  function hydrateTerrain(data, source) {
    const polygons = (data.polygons || []).map((poly) => ({
      type: poly.type,
      name: poly.name || "",
      pts: poly.pts.map((p) => [p[0], p[1]]),
      bbox: computeBBox(poly.pts, 0)
    }));
    const rivers = (data.rivers || []).map((rv) => {
      const widthM = rv.widthM || 180;
      const pad = (widthM + 100) / 111320;
      return {
        name: rv.name || "Річка",
        widthM,
        pts: rv.pts.map((p) => [p[0], p[1]]),
        bbox: computeBBox(rv.pts, pad)
      };
    });
    const bridges = (data.bridges || []).map((b) => ({
      id: b.id || `br_${Math.random().toString(36).slice(2, 7)}`,
      name: b.name || "Міст",
      lat: b.lat,
      lng: b.lng,
      radiusM: b.radiusM || 380,
      hp: b.hp !== undefined ? b.hp : 180,
      maxHp: b.maxHp !== undefined ? b.maxHp : 180,
      destroyed: Boolean(b.destroyed)
    }));
    state.terrain = { polygons, rivers, bridges, source: source || "preset" };
  }

  function loadTerrainForScenario(key) {
    const alias = key === "donbas_breakthrough" ? "kramatorsk" : key;
    const preset = SCENARIO_TERRAIN[alias] || SCENARIO_TERRAIN.kharkiv;
    hydrateTerrain(preset, `preset_${key}`);
  }

  function seededHash(a, b, idx) {
    const x = Math.sin(a * 12.9898 + b * 78.233 + idx * 37.719) * 43758.5453;
    return x - Math.floor(x);
  }

  function generateDeterministicOfflineTerrain(lat, lng) {
    const sLat = Math.round(lat * 10);
    const sLng = Math.round(lng * 10);
    const baseAng = seededHash(sLat, sLng, 1) * Math.PI;
    const rN = offsetPt(lat, lng, 12500, baseAng + 0.15);
    const rC1 = offsetPt(lat, lng, 4200, baseAng + 1.15);
    const rC2 = offsetPt(lat, lng, 4800, baseAng + 2.05);
    const rS = offsetPt(lat, lng, 13000, baseAng + 2.85);

    const [u1Lat, u1Lng] = offsetPt(lat, lng, 2000 + seededHash(sLat, sLng, 2) * 1400, baseAng - 1.5);
    const [u2Lat, u2Lng] = offsetPt(lat, lng, 7600 + seededHash(sLat, sLng, 3) * 2000, baseAng + 1.2);
    const [f1Lat, f1Lng] = offsetPt(lat, lng, 4200 + seededHash(sLat, sLng, 4) * 1800, baseAng - 0.5);
    const [f2Lat, f2Lng] = offsetPt(lat, lng, 5400 + seededHash(sLat, sLng, 5) * 1800, baseAng + 2.5);
    const [f3Lat, f3Lng] = offsetPt(lat, lng, 7800 + seededHash(sLat, sLng, 6) * 2200, baseAng + 0.4);

    return {
      polygons: [
        { type: "urban",  name: "Міська забудова", pts: makeCirclePoly(u1Lat, u1Lng, 1600, 2100, 6, baseAng + 0.2) },
        { type: "urban",  name: "Населений пункт", pts: makeCirclePoly(u2Lat, u2Lng, 1300, 1600, 6, baseAng + 0.7) },
        { type: "forest", name: "Лісовий масив",   pts: makeCirclePoly(f1Lat, f1Lng, 2100, 2400, 7, baseAng + 0.3) },
        { type: "forest", name: "Південний ліс",   pts: makeCirclePoly(f2Lat, f2Lng, 1900, 2300, 7, baseAng + 1.1) },
        { type: "forest", name: "Східний ліс",     pts: makeCirclePoly(f3Lat, f3Lng, 2000, 2200, 7, baseAng + 0.5) }
      ],
      rivers: [
        { name: "Рубіж річки", widthM: 190, pts: [rN, rC1, rC2, rS] }
      ],
      bridges: [
        { id: "free_br_1", name: "Північний міст", lat: rC1[0], lng: rC1[1], radiusM: 420, hp: 180, maxHp: 180, destroyed: false },
        { id: "free_br_2", name: "Південний міст", lat: rC2[0], lng: rC2[1], radiusM: 420, hp: 180, maxHp: 180, destroyed: false }
      ]
    };
  }

  function loadTerrainForFreeOp(lat, lng) {
    let bestKey = null;
    let bestDist = 22000;
    for (const [key, preset] of Object.entries(SCENARIO_TERRAIN)) {
      if (key === "battle_2v2" || key === "battle_3v3") continue;
      const d = distM(lat, lng, preset.center[0], preset.center[1]);
      if (d <= bestDist) {
        bestDist = d;
        bestKey = key;
      }
    }
    if (bestKey) {
      hydrateTerrain(SCENARIO_TERRAIN[bestKey], `preset_${bestKey}`);
      return;
    }
    hydrateTerrain(generateDeterministicOfflineTerrain(lat, lng), `offline_${lat.toFixed(2)}_${lng.toFixed(2)}`);
  }

  function pointInPoly(lat, lng, poly) {
    const b = poly.bbox;
    if (b && (lat < b.minLat || lat > b.maxLat || lng < b.minLng || lng > b.maxLng)) return false;
    const pts = poly.pts;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], yi = pts[i][1];
      const xj = pts[j][0], yj = pts[j][1];
      const intersect = ((yi > lng) !== (yj > lng)) &&
        (lat < ((xj - xi) * (lng - yi)) / ((yj - yi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function pointToSegDistM(lat, lng, p1, p2) {
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const px = (lng - p1[1]) * 111320 * cosLat;
    const py = (lat - p1[0]) * 111320;
    const vx = (p2[1] - p1[1]) * 111320 * cosLat;
    const vy = (p2[0] - p1[0]) * 111320;
    const len2 = vx * vx + vy * vy;
    if (len2 <= 1e-6) return Math.hypot(px, py);
    const t = Math.max(0, Math.min(1, (px * vx + py * vy) / len2));
    return Math.hypot(px - t * vx, py - t * vy);
  }

  function closestPointOnSeg(lat, lng, p1, p2) {
    const cosLat = Math.cos((lat * Math.PI) / 180);
    const px = (lng - p1[1]) * 111320 * cosLat;
    const py = (lat - p1[0]) * 111320;
    const vx = (p2[1] - p1[1]) * 111320 * cosLat;
    const vy = (p2[0] - p1[0]) * 111320;
    const len2 = vx * vx + vy * vy;
    const t = len2 <= 1e-6 ? 0 : Math.max(0, Math.min(1, (px * vx + py * vy) / len2));
    return [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])];
  }

  function segsIntersect(a1, a2, b1, b2) {
    const ccw = (p1, p2, p3) => (p3[0] - p1[0]) * (p2[1] - p1[1]) > (p2[0] - p1[0]) * (p3[1] - p1[1]);
    return ccw(a1, b1, b2) !== ccw(a2, b1, b2) && ccw(a1, a2, b1) !== ccw(a1, a2, b2);
  }

  function isInfantryClass(type) {
    return type === "inf" || type === "eng";
  }

  function findIntactCrossingAt(lat, lng) {
    for (const br of state.terrain.bridges) {
      if (!br.destroyed && br.hp > 0 && distM(lat, lng, br.lat, br.lng) <= br.radiusM) {
        return { kind: "bridge", ref: br, lat: br.lat, lng: br.lng, radiusM: br.radiusM };
      }
    }
    for (const pt of state.pontoons) {
      if (pt.real && (pt.hp === undefined || pt.hp > 0)) {
        const rad = pt.radiusM || cfg.ENGINEER_CONFIG.pontoonRadiusM;
        if (distM(lat, lng, pt.lat, pt.lng) <= rad) {
          return { kind: "pontoon", ref: pt, lat: pt.lat, lng: pt.lng, radiusM: rad };
        }
      }
    }
    return null;
  }

  function findNearestIntactCrossing(lat, lng, maxDistM) {
    let best = null;
    let bestD = maxDistM !== undefined ? maxDistM : Infinity;
    for (const br of state.terrain.bridges) {
      if (br.destroyed || br.hp <= 0) continue;
      const d = distM(lat, lng, br.lat, br.lng);
      if (d <= bestD) {
        bestD = d;
        best = { kind: "bridge", ref: br, lat: br.lat, lng: br.lng, dist: d, radiusM: br.radiusM };
      }
    }
    for (const pt of state.pontoons) {
      if (!pt.real || (pt.hp !== undefined && pt.hp <= 0)) continue;
      const d = distM(lat, lng, pt.lat, pt.lng);
      if (d <= bestD) {
        bestD = d;
        best = { kind: "pontoon", ref: pt, lat: pt.lat, lng: pt.lng, dist: d, radiusM: pt.radiusM || cfg.ENGINEER_CONFIG.pontoonRadiusM };
      }
    }
    return best;
  }

  function findNearestBridge(lat, lng, maxDistM) {
    let best = null;
    let bestD = maxDistM !== undefined ? maxDistM : Infinity;
    for (const br of state.terrain.bridges) {
      const d = distM(lat, lng, br.lat, br.lng);
      if (d <= bestD) {
        bestD = d;
        best = br;
      }
    }
    return best;
  }

  function findNearestRiverPoint(lat, lng, maxDistM) {
    let bestPt = null;
    let bestD = maxDistM !== undefined ? maxDistM : Infinity;
    for (const rv of state.terrain.rivers) {
      const pts = rv.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        const cp = closestPointOnSeg(lat, lng, pts[i], pts[i + 1]);
        const d = distM(lat, lng, cp[0], cp[1]);
        if (d <= bestD) {
          bestD = d;
          bestPt = cp;
        }
      }
    }
    return bestPt ? { lat: bestPt[0], lng: bestPt[1], dist: bestD } : null;
  }

  function isPointOnRiver(lat, lng) {
    if (!state.terrainEnabled) return false;
    if (findIntactCrossingAt(lat, lng)) return false;
    for (const rv of state.terrain.rivers) {
      const b = rv.bbox;
      if (b && (lat < b.minLat || lat > b.maxLat || lng < b.minLng || lng > b.maxLng)) continue;
      const pts = rv.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        if (pointToSegDistM(lat, lng, pts[i], pts[i + 1]) <= rv.widthM) return true;
      }
    }
    return false;
  }

  function stepBlockedByRiver(lat1, lng1, lat2, lng2) {
    if (!state.terrainEnabled) return false;
    if (findIntactCrossingAt(lat2, lng2)) return false;
    if (isPointOnRiver(lat2, lng2)) return true;

    const a1 = [lat1, lng1];
    const a2 = [lat2, lng2];
    const midLat = (lat1 + lat2) * 0.5;
    const midLng = (lng1 + lng2) * 0.5;

    for (const rv of state.terrain.rivers) {
      const pts = rv.pts;
      for (let i = 0; i < pts.length - 1; i++) {
        if (segsIntersect(a1, a2, pts[i], pts[i + 1])) {
          if (findIntactCrossingAt(midLat, midLng) || findIntactCrossingAt(lat1, lng1)) continue;
          return true;
        }
      }
    }
    return false;
  }

  function getTerrainAt(lat, lng) {
    if (!state.terrainEnabled) {
      return { type: "field", def: cfg.TERRAIN_DEFS.field, crossing: null };
    }
    const crossing = findIntactCrossingAt(lat, lng);
    if (crossing) {
      return { type: "bridge", def: cfg.TERRAIN_DEFS.bridge, crossing };
    }
    if (isPointOnRiver(lat, lng)) {
      return { type: "river", def: cfg.TERRAIN_DEFS.river, crossing: null };
    }
    for (const poly of state.terrain.polygons) {
      if (poly.type === "urban" && pointInPoly(lat, lng, poly)) {
        return { type: "urban", def: cfg.TERRAIN_DEFS.urban, crossing: null, name: poly.name };
      }
    }
    for (const poly of state.terrain.polygons) {
      if (poly.type === "forest" && pointInPoly(lat, lng, poly)) {
        return { type: "forest", def: cfg.TERRAIN_DEFS.forest, crossing: null, name: poly.name };
      }
    }
    return { type: "field", def: cfg.TERRAIN_DEFS.field, crossing: null };
  }

  function formatTerrainHint(type) {
    if (type === "forest") return "🌲 Ліс • Техніка 55% • Піхота +35% зах.";
    if (type === "urban") return "🏙️ Забудова • Техніка 45% • Піхота +50% зах.";
    if (type === "river") return "🌊 Річка • Техніка стоп • Піхота 25%";
    if (type === "bridge") return "🌉 Переправа • Вільний прохід • Вразливість +10%";
    return "🌾 Поле • Техніка 100% • +15% шкоди по броні";
  }

  function renderTerrain(ctx, latLngToPt, metersToPx, zoom) {
    if (!ctx || !state.terrainEnabled) return;

    // Контури лісів, забудови та русел малюються якщо шар увімкнений або активна офлайн-сітка
    if (state.showTerrain || state.layerKey === "offlineGrid") {
      for (const poly of state.terrain.polygons) {
        if (poly.pts.length < 3) continue;
        ctx.beginPath();
        poly.pts.forEach((pt, idx) => {
          const sp = latLngToPt(pt[0], pt[1]);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        ctx.closePath();

        if (poly.type === "forest") {
          ctx.fillStyle = "rgba(34, 139, 75, 0.12)";
          ctx.strokeStyle = "rgba(74, 222, 128, 0.28)";
          ctx.setLineDash([5, 4]);
          ctx.lineWidth = 1.1;
        } else {
          ctx.fillStyle = "rgba(148, 163, 184, 0.12)";
          ctx.strokeStyle = "rgba(203, 213, 225, 0.30)";
          ctx.setLineDash([]);
          ctx.lineWidth = 1.2;
        }
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);

        if (zoom >= 10 && poly.bbox) {
          const cLat = (poly.bbox.minLat + poly.bbox.maxLat) * 0.5;
          const cLng = (poly.bbox.minLng + poly.bbox.maxLng) * 0.5;
          const cp = latLngToPt(cLat, cLng);
          ctx.fillStyle = poly.type === "forest" ? "rgba(134, 239, 172, 0.72)" : "rgba(226, 232, 240, 0.75)";
          ctx.font = "600 9.5px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(poly.type === "forest" ? `🌲 ${poly.name}` : `🏙️ ${poly.name}`, cp.x, cp.y);
        }
      }

      for (const rv of state.terrain.rivers) {
        if (rv.pts.length < 2) continue;
        const wPx = Math.max(5, metersToPx(rv.pts[0][0], rv.pts[0][1], rv.widthM) * 2);

        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "rgba(14, 116, 184, 0.42)";
        ctx.lineWidth = wPx;
        ctx.beginPath();
        rv.pts.forEach((pt, idx) => {
          const sp = latLngToPt(pt[0], pt[1]);
          if (idx === 0) ctx.moveTo(sp.x, sp.y);
          else ctx.lineTo(sp.x, sp.y);
        });
        ctx.stroke();

        ctx.strokeStyle = "rgba(56, 189, 248, 0.60)";
        ctx.lineWidth = Math.max(1.5, wPx * 0.25);
        ctx.stroke();
      }
    }

    // Ключові мости та переправи відображаються завжди акуратними значками
    for (const br of state.terrain.bridges) {
      const p = latLngToPt(br.lat, br.lng);
      if (br.destroyed || br.hp <= 0) {
        ctx.fillStyle = "rgba(17, 22, 28, 0.9)";
        ctx.strokeStyle = "#dc2626";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#fca5a5";
        ctx.font = "bold 9px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("✕ Зруйновано", p.x, p.y - 12);
      } else {
        ctx.fillStyle = "rgba(17, 22, 28, 0.9)";
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2;
        ctx.fillRect(p.x - 10, p.y - 5, 20, 10);
        ctx.strokeRect(p.x - 10, p.y - 5, 20, 10);

        if (br.hp < br.maxHp) {
          const pct = Math.max(0, br.hp / br.maxHp);
          ctx.fillStyle = "rgba(13, 17, 23, 0.9)";
          ctx.fillRect(p.x - 12, p.y + 7, 24, 3);
          ctx.fillStyle = pct > 0.5 ? "#38bdf8" : "#c89d3c";
          ctx.fillRect(p.x - 12, p.y + 7, 24 * pct, 3);
        }

        if (zoom >= 10) {
          ctx.fillStyle = "#bae6fd";
          ctx.font = "600 9px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(`🌉 ${br.name}`, p.x, p.y - 9);
        }
      }
    }
  }

  window.Taktik.terrain = {
    SCENARIO_TERRAIN,
    loadTerrainForScenario,
    loadTerrainForFreeOp,
    hydrateTerrain,
    isInfantryClass,
    findIntactCrossingAt,
    findNearestIntactCrossing,
    findNearestBridge,
    findNearestRiverPoint,
    isPointOnRiver,
    stepBlockedByRiver,
    getTerrainAt,
    formatTerrainHint,
    renderTerrain
  };
})();
