(function () {
  "use strict";

  window.Taktik = window.Taktik || {};

  const CQB_ROLES = {
    rifleman: {
      name: "Стрілець", short: "СТР", hp: 100, speed: 5.4, range: 180,
      fireRate: 1.4, dmg: 14, ap: 2, suppress: 9, stealth: 1.0, symbol: "dot"
    },
    lmg: {
      name: "Кулеметник", short: "КУЛ", hp: 100, speed: 4.5, range: 245,
      fireRate: 0.55, dmg: 13, ap: 3, suppress: 24, stealth: 0.9, symbol: "tri"
    },
    rpg: {
      name: "Гранатометник РПГ", short: "РПГ", hp: 100, speed: 4.8, range: 175,
      fireRate: 5.5, dmg: 58, ap: 52, splash: 9, suppress: 28,
      specialAmmo: 4, antiArmor: true, symbol: "diamond"
    },
    sniper: {
      name: "Снайпер", short: "СНП", hp: 90, speed: 5.0, range: 390,
      fireRate: 3.2, dmg: 68, ap: 6, suppress: 18, stealth: 0.45,
      priorityRoles: ["lmg", "ags", "atgm", "manpads", "mortar", "sniper"], symbol: "cross"
    },
    ags: {
      name: "Розрахунок АГС", short: "АГС", hp: 140, speed: 3.5, range: 310,
      fireRate: 2.0, dmg: 28, ap: 10, splash: 14, suppress: 38,
      deploySec: 2.2, symbol: "chevron"
    },
    atgm: {
      name: "Розрахунок ПТРК", short: "ПТРК", hp: 120, speed: 3.8, range: 430,
      fireRate: 6.5, dmg: 115, ap: 105, splash: 8, suppress: 20,
      specialAmmo: 4, deploySec: 2.2, antiArmor: true, symbol: "diamond2"
    },
    manpads: {
      name: "Розрахунок ПЗРК", short: "ПЗРК", hp: 120, speed: 4.2, range: 470,
      fireRate: 4.5, dmg: 95, ap: 10, specialAmmo: 3, antiAir: true, symbol: "arc"
    },
    mortar: {
      name: "Міномет 82мм", short: "МІН82", hp: 130, speed: 3.4, range: 580, minRange: 90,
      fireRate: 6.0, dmg: 52, ap: 14, splash: 24, suppress: 45,
      specialAmmo: 18, deploySec: 2.8, indirect: true, symbol: "mortar"
    },
    drone: {
      name: "Оператор БПЛА/FPV", short: "БПЛА", hp: 100, speed: 4.8, range: 450,
      fireRate: 11.0, dmg: 95, ap: 78, splash: 10, specialAmmo: 3,
      reconRadius: 360, indirect: true, isDroneOperator: true, symbol: "drone"
    },
    medic: {
      name: "Санітар / Медевак", short: "МЕД", hp: 100, speed: 6.0, range: 115,
      fireRate: 2.2, dmg: 8, ap: 1, suppress: 5, healRadius: 115, symbol: "medic"
    },
    crew: {
      name: "Екіпаж (піший)", short: "ЕКІП", hp: 85, speed: 5.2, range: 130,
      fireRate: 1.8, dmg: 10, ap: 2, suppress: 6, symbol: "dot"
    },
    tank: {
      name: "Танк (Т-64БВ / MBT)", short: "ТАНК", isVehicle: true, hp: 340, speed: 12.8, range: 450,
      fireRate: 5.2, dmgAp: 125, ap: 115, dmgHe: 68, splash: 20, suppress: 50,
      specialAmmo: 14, armorFront: 100, armorSide: 44, armorRear: 24, crewCount: 3, symbol: "tank"
    },
    ifv: {
      name: "БМП-2", short: "БМП", isVehicle: true, hp: 210, speed: 15.8, range: 360,
      fireRate: 1.2, dmgAp: 34, ap: 38, dmgHe: 24, splash: 10, suppress: 32,
      specialAmmo: 30, armorFront: 42, armorSide: 22, armorRear: 14, crewCount: 3, maxPassengers: 8, symbol: "ifv"
    }
  };

  const CQB_SUPPORT_ACTIONS = {
    arty120: { label: "💥 120мм наліт", cost: 55, needsTarget: true, delaySec: 4.5, shells: 6, radius: 48 },
    smoke: { label: "💨 Дим-завіса", cost: 25, needsTarget: true, delaySec: 2.0, clouds: 3, radius: 52, duration: 26 },
    ew: { label: "📡 РЕБ 25с", cost: 35, needsTarget: false, duration: 25 },
    resupply: { label: "📦 Підвіз БК", cost: 30, needsTarget: false },
    medevac: { label: "🚑 Медевак", cost: 20, needsTarget: false },
    reinf_squad: { label: "🪖 +Відділення (8)", cost: 60, needsTarget: false },
    reinf_spec: { label: "🚀 +ПТРК і ПЗРК", cost: 55, needsTarget: false },
    reinf_tank: { label: "🛡️ +Танк", cost: 120, needsTarget: false }
  };

  // Точні реальні GPS-координати орієнтирів на Google Картах (без квадратів будівель)
  const CQB_MAPS = {
    vovchansk: {
      name: "Вовчанськ — Центр",
      desc: "Реальні вулиці центру Вовчанська на Google Супутнику",
      center: [50.2896, 36.9315],
      landmarks: [
        [50.2882, 36.9388, "Центр (Соборна)"],
        [50.2900, 36.9345, "Ліцей №1"],
        [50.2918, 36.9205, "Промзона / ВАЗ"],
        [50.2852, 36.9214, "АС Вовчанськ"],
        [50.2948, 36.9355, "вул. Авіаційна"],
        [50.2902, 36.9278, "Лікарня (ЦРЛ)"],
        [50.2835, 36.9385, "вул. Харківська"]
      ]
    },
    irpin: {
      name: "Ірпінь — Переправа",
      desc: "Вулиці Ірпеня, квартали біля ліцею та вокзалу",
      center: [50.5198, 30.2442],
      landmarks: [
        [50.5203, 30.2442, "Міська рада"],
        [50.5197, 30.2472, "Вокзал Ірпінь"],
        [50.5190, 30.2435, "Податковий ун-т"],
        [50.5185, 30.2405, "Центральний парк"],
        [50.5222, 30.2412, "Ліцей №1"],
        [50.5240, 30.2465, "вул. Соборна"],
        [50.5150, 30.2472, "Південний квартал"]
      ]
    },
    toretsk: {
      name: "Торецьк — Промзона",
      desc: "Міські квартали Торецька та промислова смуга",
      center: [48.3948, 37.8445],
      landmarks: [
        [48.3962, 37.8448, "Міська рада"],
        [48.3914, 37.8408, "Шахта «Центральна»"],
        [48.3995, 37.8495, "Стадіон Авангард"],
        [48.3965, 37.8362, "Західний м-рн"],
        [48.3945, 37.8520, "вул. Грушевського"],
        [48.4015, 37.8425, "Північна промзона"],
        [48.3888, 37.8465, "Південний рубіж"]
      ]
    },
    bakhmut: {
      name: "Бахмут — Забудова",
      desc: "Щільна забудова Бахмута, р. Бахмутка та переправи",
      center: [48.5955, 38.0005],
      landmarks: [
        [48.5955, 38.0002, "Центр / Площа Свободи"],
        [48.5975, 38.0052, "Міст (р. Бахмутка)"],
        [48.5948, 37.9895, "Західний м-рн (Літак)"],
        [48.5998, 37.9975, "Промзона / АЗОМ"],
        [48.5920, 38.0068, "Вокзал Бахмут"],
        [48.5905, 37.9965, "Нижній парк"],
        [48.5985, 38.0125, "Східний приватний сектор"]
      ]
    },
    avdiivka: {
      name: "Авдіївка — Промзона",
      desc: "Промислова смуга АКХЗ та багатоповерхівки 9-го кварталу",
      center: [48.1400, 37.7420],
      landmarks: [
        [48.1388, 37.7375, "9-й квартал"],
        [48.1422, 37.7460, "Центр / Бульвар"],
        [48.1490, 37.7215, "Коксохім (АКХЗ)"],
        [48.1375, 37.7490, "Вокзал Авдіївка"],
        [48.1285, 37.7565, "Промка (Південь)"],
        [48.1455, 37.7355, "Північні квартали"],
        [48.1340, 37.7420, "Вул. Гагаріна"]
      ]
    },
    kherson: {
      name: "Херсон — Порт",
      desc: "Набережна Дніпра, річковий порт та острів Корабел",
      center: [46.6285, 32.6130],
      landmarks: [
        [46.6265, 32.6115, "Річковий порт"],
        [46.6295, 32.6175, "Набережна (Парк Слави)"],
        [46.6352, 32.6168, "Центр / пл. Свободи"],
        [46.6215, 32.5965, "Острів Корабел"],
        [46.6382, 32.6078, "Залізничний вокзал"],
        [46.6248, 32.6042, "Міст на Корабел"],
        [46.6325, 32.6255, "Східна пристань"]
      ]
    }
  };

  const CUSTOM_LANDMARKS = [
    [0, 0, "Сектор Альфа"],
    [-110, 185, "Сектор Браво"],
    [115, -185, "Сектор Чарлі"],
    [-230, -25, "Сектор Дельта"],
    [230, 30, "Сектор Ехо"],
    [15, 295, "Північний фланг"],
    [-20, -295, "Південний фланг"]
  ];

  function metersOffsetToLatLng(cLat, cLng, xM, yM) {
    const cosLat = Math.cos((cLat * Math.PI) / 180) || 0.6;
    return [cLat + yM / 111320, cLng + xM / (111320 * cosLat)];
  }

  function buildCqbObjectivesForCenter(lat, lng, mapKey, format) {
    const preset = CQB_MAPS[mapKey];
    const count = format === "3v3" ? 7 : format === "2v2" ? 6 : 5;
    const cosLat = Math.cos((lat * Math.PI) / 180) || 0.6;

    if (preset) {
      const objectives = preset.landmarks.slice(0, count).map((item, idx) => {
        const oLat = item[0];
        const oLng = item[1];
        const cx = (oLng - lng) * 111320 * cosLat;
        const cy = (oLat - lat) * 111320;
        return {
          id: `cqb_obj_${idx}`,
          name: item[2],
          lat: oLat,
          lng: oLng,
          cx,
          cy,
          owner: null
        };
      });
      return { buildings: [], objectives };
    }

    const scale = format === "3v3" ? 1.35 : format === "2v2" ? 1.15 : 1.0;
    const objectives = CUSTOM_LANDMARKS.slice(0, count).map((item, idx) => {
      const cx = Math.round(item[0] * scale);
      const cy = Math.round(item[1] * scale);
      const [oLat, oLng] = metersOffsetToLatLng(lat, lng, cx, cy);
      return {
        id: `cqb_obj_${idx}`,
        name: item[2],
        lat: oLat,
        lng: oLng,
        cx,
        cy,
        owner: null
      };
    });

    return { buildings: [], objectives };
  }

  window.Taktik.cqbState = {
    active: false,
    format: "1v1",
    mapKey: "vovchansk",
    customCenter: null,
    center: { lat: 50.2892, lng: 36.9416 },
    prevLayerKey: null,
    startOp: 160,
    unlimitedOp: false,
    buildings: [],
    objectives: [],
    companies: [],
    entities: [],
    selectedIds: new Set(),
    dragBox: null,
    rmbDrag: null,
    facingTapMode: false,
    touchMode: "select",
    orderTapMode: false,
    supportPoints: { blue: 160, red: 160 },
    pendingSupport: null,
    pendingAllyPing: null,
    allyPings: [],
    scheduledStrikes: [],
    tracers: [],
    shells: [],
    smokes: [],
    explosions: [],
    floatingTexts: [],
    wrecks: [],
    ghostContacts: {},
    shakeTime: 0,
    shakeIntensity: 0,
    drones: [],
    ewTimers: { blue: 0, red: 0 },
    casualties: { blueKia: 0, blueWia: 0, redKia: 0, redWia: 0 },
    showAllLabels: false,
    orbatCollapsed: false,
    battleTimeSec: 0,
    planningPhase: false,
    woundedSaved: 0,
    enemyVehDestroyed: 0,
    squadKills: {},
    ended: false,
    winner: null
  };

  window.Taktik.cqbConfig = {
    CQB_ROLES,
    CQB_SUPPORT_ACTIONS,
    CQB_MAPS,
    buildCqbObjectivesForCenter,
    metersOffsetToLatLng
  };
})();
