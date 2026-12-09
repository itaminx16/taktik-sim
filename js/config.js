(function () {
  "use strict";

  window.Taktik = window.Taktik || {};

  const UNIT_DEFS = {
    hq_corps: { name: "КСП Корпусу",       short: "КСП-К", cost: 700, hp: 620, speed: 6,   range: 0,    minRange: 0,    cmdRadius: 60000, atk: 0,  def: 38, ap: 0,  vision: 8500, echelon: "corps",     isHq: true,  isAir: false, support: true,  reloadMax: 0,   supUse: 0  },
    hq_bde:   { name: "КСП Бригади",       short: "КСП-Б", cost: 400, hp: 450, speed: 12,  range: 0,    minRange: 0,    cmdRadius: 30000, atk: 0,  def: 32, ap: 0,  vision: 6000, echelon: "brigade",   isHq: true,  isAir: false, support: true,  reloadMax: 0,   supUse: 0  },
    hq_bn:    { name: "Штаб Батальйону",   short: "ШБ",    cost: 150, hp: 250, speed: 18,  range: 0,    minRange: 0,    cmdRadius: 12000, atk: 0,  def: 24, ap: 0,  vision: 3800, echelon: "battalion", isHq: true,  isAir: false, support: true,  reloadMax: 0,   supUse: 0  },

    inf:      { name: "Піхотна рота",      short: "ПІХ",   cost: 60,  hp: 115, speed: 34,  range: 1700,  minRange: 0,    cmdRadius: 0,     atk: 16, def: 22, ap: 8,  vision: 2400, echelon: "company",   isHq: false, isAir: false, support: false, reloadMax: 3.4, supUse: 2  },
    mech:     { name: "Мех. рота",         short: "МЕХ",   cost: 90,  hp: 140, speed: 58,  range: 2400,  minRange: 0,    cmdRadius: 0,     atk: 22, def: 20, ap: 16, vision: 2900, echelon: "company",   isHq: false, isAir: false, support: false, reloadMax: 3.6, supUse: 3  },
    arm:      { name: "Танкова рота",      short: "ТНК",   cost: 140, hp: 175, speed: 68,  range: 3300,  minRange: 0,    cmdRadius: 0,     atk: 34, def: 28, ap: 28, vision: 3500, echelon: "company",   isHq: false, isAir: false, support: false, reloadMax: 4.8, supUse: 4  },
    art:      { name: "САУ",               short: "САУ",   cost: 130, hp: 85,  speed: 44,  range: 12400, minRange: 900,  cmdRadius: 0,     atk: 32, def: 10, ap: 14, vision: 1300, echelon: "company",   isHq: false, isAir: false, support: true,  reloadMax: 18,  supUse: 12 },
    mlrs:     { name: "РСЗВ Град",         short: "ГРАД",  cost: 160, hp: 80,  speed: 50,  range: 17000, minRange: 1500, cmdRadius: 0,     atk: 24, def: 9,  ap: 10, vision: 1300, echelon: "company",   isHq: false, isAir: false, support: true,  reloadMax: 35,  supUse: 35 },
    ad:       { name: "ЗРК ППО",           short: "ППО",   cost: 120, hp: 90,  speed: 45,  range: 11000, minRange: 0,    cmdRadius: 0,     atk: 48, def: 12, ap: 20, vision: 11000, echelon: "company",   isHq: false, isAir: false, support: true,  reloadMax: 3.5, supUse: 5  },
    ew:       { name: "Станція РЕБ",       short: "РЕБ",   cost: 100, hp: 85,  speed: 48,  range: 4500,  minRange: 0,    cmdRadius: 0,     atk: 0,  def: 12, ap: 0,  vision: 3200, echelon: "company",   isHq: false, isAir: false, support: true,  reloadMax: 1.0, supUse: 0  },
    rec:      { name: "БПЛА / Розвідка",   short: "БПЛА",  cost: 50,  hp: 45,  speed: 115, range: 0,     minRange: 0,    cmdRadius: 0,     atk: 0,  def: 4,  ap: 0,  vision: 6800, echelon: "platoon",   isHq: false, isAir: true,  support: false, reloadMax: 3.0, supUse: 1  },
    eng:      { name: "Інженери",          short: "ІНЖ",   cost: 90,  hp: 100, speed: 40,  range: 1400,  minRange: 0,    cmdRadius: 0,     atk: 14, def: 22, ap: 10, vision: 2100, echelon: "company",   isHq: false, isAir: false, support: false, reloadMax: 3.5, supUse: 2  },
    heli:     { name: "Ударний гелікоптер",short: "ГЕЛ",   cost: 170, hp: 95,  speed: 145, range: 4800,  minRange: 0,    cmdRadius: 0,     atk: 38, def: 12, ap: 26, vision: 5200, echelon: "company",   isHq: false, isAir: true,  support: false, reloadMax: 5.5, supUse: 8  }
  };

  const SCENARIO_NODES = {
    kharkiv: [
      { id: "kh_north",  name: "Північна Салтівка +18 ОУ", lat: 50.036,  lng: 36.318,  owner: null },
      { id: "kh_center", name: "Вузол Харків +18 ОУ",      lat: 49.9935, lng: 36.2304, owner: null },
      { id: "kh_south",  name: "Роганський рубіж +18 ОУ",  lat: 49.952,  lng: 36.332,  owner: null }
    ],
    saltiv: [
      { id: "sl_west", name: "Західний берег +18 ОУ",    lat: 50.073,  lng: 36.765,  owner: null },
      { id: "sl_dam",  name: "Дамба Салтів +18 ОУ",      lat: 50.0735, lng: 36.7980, owner: null },
      { id: "sl_east", name: "Східний плацдарм +18 ОУ",  lat: 50.075,  lng: 36.845,  owner: null }
    ],
    karpaty: [
      { id: "kp_north", name: "Північний схил +18 ОУ",      lat: 48.325,  lng: 24.405,  owner: null },
      { id: "kp_pass",  name: "Яблуницький перевал +18 ОУ", lat: 48.3050, lng: 24.4200, owner: null },
      { id: "kp_south", name: "Південний прохід +18 ОУ",    lat: 48.275,  lng: 24.455,  owner: null }
    ],
    kupiansk: [
      { id: "ku_west", name: "Західний фланг +18 ОУ",    lat: 49.713,  lng: 37.590,  owner: null },
      { id: "ku_hub",  name: "Куп'янський вузол +18 ОУ", lat: 49.7114, lng: 37.6210, owner: null },
      { id: "ku_east", name: "Східна промзона +18 ОУ",   lat: 49.711,  lng: 37.675,  owner: null }
    ],
    donbas_breakthrough: [
      { id: "db_slv",  name: "Рубіж Слов'янськ +18 ОУ",    lat: 48.8531, lng: 37.6056, owner: null },
      { id: "db_krm",  name: "Краматорськ +18 ОУ",         lat: 48.7389, lng: 37.5844, owner: null },
      { id: "db_est",  name: "Східні висоти +18 ОУ",       lat: 48.7700, lng: 37.7050, owner: null }
    ],
    battle_2v2: [
      { id: "b2_nw", name: "Північний вузол +18 ОУ",   lat: 50.070, lng: 36.440, owner: null },
      { id: "b2_ne", name: "Старий Салтів +18 ОУ",     lat: 50.0735, lng: 36.798, owner: null },
      { id: "b2_sw", name: "Рогань +18 ОУ",            lat: 49.910, lng: 36.480, owner: null },
      { id: "b2_se", name: "Чугуївський вузол +18 ОУ", lat: 49.835, lng: 36.680, owner: null }
    ],
    battle_3v3: [
      { id: "b3_n",  name: "Салтівська дамба +18 ОУ",  lat: 50.0735, lng: 36.798, owner: null },
      { id: "b3_nw", name: "Вільхівка +18 ОУ",         lat: 50.005, lng: 36.490, owner: null },
      { id: "b3_c",  name: "Печеніги +18 ОУ",          lat: 49.875, lng: 36.930, owner: null },
      { id: "b3_ch", name: "Чугуїв +18 ОУ",            lat: 49.835, lng: 36.680, owner: null },
      { id: "b3_s",  name: "Зміївський рубіж +18 ОУ",  lat: 49.690, lng: 36.360, owner: null }
    ]
  };

  window.Taktik.config = {
    TEMPO_SCALE: 0.21,
    UNIT_DEFS: UNIT_DEFS,
    ECHELON_ORDER: ["platoon", "company", "battalion", "brigade", "corps"],
    ECHELON_MARKS: { platoon: "•••", company: "|", battalion: "||", brigade: "X", corps: "XXX" },
    ECHELON_SCALE: { platoon: 0.55, company: 1.0, battalion: 1.7, brigade: 2.8, corps: 3.6 },
    HQ_RANK: { hq_corps: 3, hq_bde: 2, hq_bn: 1 },

    AD_CONFIG: {
      activeRadius: 11000,
      ambushRadius: 5200,
      interceptChanceRate: 2.3,
      interceptSupplyCost: 2,
      radarBeamDuration: 1.4,
      targetBeamDuration: 0.4
    },

    EW_CONFIG: {
      jamRadius: 4500,
      droneVisionMult: 0.25,
      fpvDamageMult: 0.4
    },

    ARTY_CONFIG: {
      art: {
        reloadMax: 18,
        ap: 14,
        burstCount: 3,
        burstInterval: 0.7,
        aimDelay: 1.1,
        spreadMeters: 220,
        splashRadius: 380,
        counterBatteryShots: 2,
        counterBatterySpotRadius: 400,
        counterBatteryDuration: 22
      },
      mlrs: {
        reloadMax: 35,
        ap: 10,
        burstCount: 10,
        burstInterval: 0.25,
        aimDelay: 1.7,
        spreadMeters: 500,
        splashRadius: 520,
        counterBatteryShots: 2,
        counterBatterySpotRadius: 400,
        counterBatteryDuration: 22
      },
      kab: {
        splashRadius: 750,
        dmg: 145,
        ap: 28
      },
      fpv: {
        dmg: 72,
        ap: 26
      },
      corpsSalvo: {
        rockets: 12,
        spreadMeters: 850,
        dmg: 34,
        intervalMs: 110
      }
    },

    SUPPORT_COSTS: {
      fpv: 60,
      smoke: 40,
      counterBattery: 50,
      kab: 120,
      corpsSalvo: 150,
      satRecon: 80,
      convoy: 100,
      logisticsUpgrade: 250
    },

    HQ_CONFIG: {
      deployTimeSec: 6.0,
      bnCmdZoneFactor: 0.8,
      bnMinEnemyDist: 3200
    },

    ECONOMY_CONFIG: {
      tickSec: 10,
      baseIncome: 38,
      territoryFactor: 0.36,
      nodeIncome: 18,
      logisticsUpgradeBonus: 20,
      killBountyRatio: 0.30,
      killBountyMin: 15,
      startFreeOu: 1000,
      startScenarioOu: 650
    },

    AI_CONFIG: {
      tickSec: 18,
      maxTotalCombat1v1: 9,
      maxLimits: { inf: 3, mech: 2, arm: 2, art: 1, mlrs: 1, ad: 1, rec: 1, ew: 1, eng: 1, heli: 1, default: 1 }
    },

    DOCTRINES: {
      armor: ["ad", "rec", "arm", "mech", "inf", "art", "ew"],
      defense: ["ad", "inf", "art", "ew", "mech", "rec", "arm"],
      fire_support: ["rec", "ad", "art", "mlrs", "inf", "mech", "heli"],
      balanced: ["ad", "rec", "inf", "mech", "arm", "art", "ew"]
    },

    TERRAIN_DEFS: {
      field: {
        label: "🌾 Поле",
        vehSpeed: 1.0,
        infSpeed: 1.0,
        infDefBonus: 0,
        vehDefBonus: 0,
        openArmorVuln: 1.15,
        artySplashMult: 1.15,
        stealthInf: 1.0,
        stealthVeh: 1.0,
        digInSpeedMult: 1.0,
        vehRangeMult: 1.0
      },
      forest: {
        label: "🌲 Ліс",
        vehSpeed: 0.55,
        infSpeed: 0.85,
        infDefBonus: 0.35,
        vehDefBonus: 0.10,
        artySplashMult: 0.78,
        stealthInf: 0.55,
        stealthVeh: 0.78,
        digInSpeedMult: 1.15,
        vehRangeMult: 0.85
      },
      urban: {
        label: "🏙️ Забудова",
        vehSpeed: 0.45,
        infSpeed: 0.90,
        infDefBonus: 0.50,
        vehDefBonus: 0.15,
        artySplashMult: 0.55,
        stealthInf: 0.50,
        stealthVeh: 0.75,
        digInSpeedMult: 1.5,
        vehRangeMult: 0.72,
        urbanAntiArmorBonus: 1.25
      },
      river: {
        label: "🌊 Річка",
        vehSpeed: 0.0,
        infSpeed: 0.25,
        infDefBonus: 0,
        vehDefBonus: 0,
        inWaterVulnMult: 1.60,
        artySplashMult: 1.30,
        stealthInf: 1.0,
        stealthVeh: 1.0,
        digInSpeedMult: 0.0,
        vehRangeMult: 0.75
      },
      bridge: {
        label: "🌉 Переправа",
        vehSpeed: 0.90,
        infSpeed: 0.95,
        infDefBonus: -0.10,
        vehDefBonus: -0.10,
        artySplashMult: 1.25,
        stealthInf: 1.0,
        stealthVeh: 1.0,
        digInSpeedMult: 0.0,
        vehRangeMult: 1.0
      }
    },

    ENGINEER_CONFIG: {
      pontoonCost: 50,
      pontoonBuildSec: 7.0,
      pontoonHp: 110,
      pontoonRadiusM: 420,
      riverReachM: 1400,
      repairBridgeCost: 60,
      bridgeReachM: 1200,
      demineRadiusM: 1500,
      allyDigInAuraM: 1000,
      mineCost: 40,
      mineRadiusM: 950,
      mineCharges: 4,
      mineMinEnemyDist: 1500
    },

    ARMY_MAP_CONFIG: {
      maxKillZones: 2,
      maxObsPosts: 3,
      obsPostCost: 30
    },

    OFFLINE_LOCATIONS: [
      { name: "Харків",            lat: 49.9935, lng: 36.2304, zoom: 11 },
      { name: "Сіверський Донець", lat: 50.0735, lng: 36.7980, zoom: 12 },
      { name: "Куп'янськ",         lat: 49.7114, lng: 37.6210, zoom: 12 },
      { name: "Карпати",           lat: 48.3050, lng: 24.4200, zoom: 11 },
      { name: "Київ",              lat: 50.4501, lng: 30.5234, zoom: 11 },
      { name: "Дніпро",            lat: 48.4647, lng: 35.0462, zoom: 11 },
      { name: "Львів",             lat: 49.8397, lng: 24.0297, zoom: 11 },
      { name: "Одеса",             lat: 46.4825, lng: 30.7233, zoom: 11 },
      { name: "Запоріжжя",         lat: 47.8388, lng: 35.1396, zoom: 11 },
      { name: "Суми",              lat: 50.9077, lng: 34.7981, zoom: 11 },
      { name: "Полтава",           lat: 49.5883, lng: 34.5514, zoom: 11 },
      { name: "Чернігів",          lat: 51.4982, lng: 31.2893, zoom: 11 },
      { name: "Миколаїв",          lat: 46.9750, lng: 31.9946, zoom: 11 },
      { name: "Херсон",            lat: 46.6354, lng: 32.6169, zoom: 11 },
      { name: "Краматорськ",       lat: 48.7389, lng: 37.5844, zoom: 11 },
      { name: "Слов'янськ",        lat: 48.8531, lng: 37.6056, zoom: 11 },
      { name: "Ізюм",              lat: 49.2122, lng: 37.2569, zoom: 11 },
      { name: "Бахмут",            lat: 48.5986, lng: 37.9980, zoom: 11 },
      { name: "Вінниця",           lat: 49.2331, lng: 28.4682, zoom: 11 },
      { name: "Івано-Франківськ",  lat: 48.9226, lng: 24.7111, zoom: 11 },
      { name: "Варшава",           lat: 52.2297, lng: 21.0122, zoom: 11 },
      { name: "Берлін",            lat: 52.5200, lng: 13.4050, zoom: 11 },
      { name: "Прага",             lat: 50.0755, lng: 14.4378, zoom: 11 },
      { name: "Париж",             lat: 48.8566, lng: 2.3522,  zoom: 11 },
      { name: "Лондон",            lat: 51.5072, lng: -0.1276, zoom: 11 },
      { name: "Стамбул",           lat: 41.0082, lng: 28.9784, zoom: 11 },
      { name: "Сеул",              lat: 37.5665, lng: 126.9780, zoom: 11 },
      { name: "Тайбей",            lat: 25.0330, lng: 121.5654, zoom: 11 },
      { name: "Токіо",             lat: 35.6762, lng: 139.6503, zoom: 11 },
      { name: "Вашингтон",         lat: 38.9072, lng: -77.0369, zoom: 11 }
    ],

    SCENARIO_NODES: SCENARIO_NODES,
    STRATEGIC_NODES: SCENARIO_NODES.kharkiv,

    DEFAULT_VIEW: { lat: 49.9935, lng: 36.2304, zoom: 11 },

    LIGHT_TILE_LAYERS: ["topo", "osm", "googleMap"],

    TILE_LAYERS_CONFIG: {
      darkBase: {
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
        options: { maxZoom: 16, attribution: "Esri" }
      },
      darkRef: {
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
        options: { maxZoom: 16, pane: "overlayPane", interactive: false }
      },
      topo: {
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
        options: { maxZoom: 18, attribution: "Esri" }
      },
      satBase: {
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        options: { maxZoom: 18, attribution: "Esri" }
      },
      satRef: {
        url: "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
        options: { maxZoom: 18, pane: "overlayPane", interactive: false }
      },
      osm: {
        url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        options: { maxZoom: 19, attribution: "&copy; OpenStreetMap" }
      },
      googleHybrid: {
        url: "https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}",
        options: { subdomains: ["0", "1", "2", "3"], maxZoom: 20, attribution: "Google" }
      },
      googleMap: {
        url: "https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}",
        options: { subdomains: ["0", "1", "2", "3"], maxZoom: 20, attribution: "Google" }
      }
    },

    HIT_TEST_RADIUS_PX: 30,
    ENTITY_SELECT_DEBOUNCE_MS: 300,
    SAME_ENTITY_TAP_GUARD_MS: 250,
    SAVE_KEY: "taktik_v85_save",
    DIFFICULTY_KEY: "taktik_v85_difficulty",
    PROFILE_KEY: "taktik_v85_profile",
    FOG_KEY: "taktik_v85_fog",

    DIFFICULTY_DEFS: {
      easy:   { label: "Новобранець", enemyEcoMult: 0.72, aiTickMult: 1.35, enemyDmgMult: 0.82 },
      normal: { label: "Штаб",        enemyEcoMult: 1.0,  aiTickMult: 1.0,  enemyDmgMult: 1.0  },
      hard:   { label: "Генерал",     enemyEcoMult: 1.35, aiTickMult: 0.72, enemyDmgMult: 1.18 }
    },

    getDifficultyDef: function () {
      const dKey = (window.Taktik.state && window.Taktik.state.difficulty) || "normal";
      return window.Taktik.config.DIFFICULTY_DEFS[dKey] || window.Taktik.config.DIFFICULTY_DEFS.normal;
    }
  };

  let savedDiff = "normal";
  let savedFog = false;
  try {
    const rawD = localStorage.getItem("taktik_v85_difficulty");
    if (rawD && ["easy", "normal", "hard"].includes(rawD)) savedDiff = rawD;
    savedFog = localStorage.getItem("taktik_v85_fog") === "1";
  } catch (e) {}

  window.Taktik.state = {
    mode: "operation",
    difficulty: savedDiff,
    speed: 1,
    layerKey: "dark",
    nightFilter: false,
    ecoMultiplier: 1,
    freeRegion: [49.9935, 36.2304, 11],
    showPaint: true,
    showTerrain: false,
    terrainEnabled: true,
    fogOfWar: savedFog,
    winCondition: "standard",
    unlimitedOu: false,
    isCustomBattle: false,
    battleFormat: "1v1",
    commanders: [],
    planningPhase: false,
    pendingAllyOrder: null,
    allyPings: [],
    arrowColor: "blue",
    rulerInfo: "",
    sandboxConfig: {
      format: "1v1",
      sharedHq: true,
      startOu: 1000,
      unlimitedOu: false,
      ecoMultiplier: 1,
      fogOfWar: savedFog,
      terrainEnabled: true,
      allyDoctrine: "balanced",
      enemyDoctrine: "balanced",
      winCondition: "standard",
      editing: false,
      brushOwner: "blue_player",
      placeObject: null
    },
    ou: { blue: 1000, red: 1000 },
    logisticsBonus: 0,
    lastIncome: 56,
    activeNodes: SCENARIO_NODES.kharkiv.map((n) => ({ ...n })),
    terrain: { polygons: [], rivers: [], bridges: [], source: "preset" },
    cursorTerrain: null,
    units: [],
    nextId: 1,
    selectedId: null,
    selectedIds: [],
    controlGroups: { 1: [], 2: [], 3: [], 4: [], 5: [] },
    opBoxSelectMode: false,
    opDragBox: null,
    pendingWaypointMode: false,
    hoverPreviewRange: null,
    hoverLatLng: null,
    hqTab: "actions",
    deployType: null,
    sandboxFaction: "blue",
    brushActive: false,
    activeTool: null,
    toolStart: null,
    pendingStrike: null,
    pendingVectorHqId: null,
    pendingRelocateHqId: null,
    pendingFreeOpPick: false,
    paintSeeds: [],
    killZones: [],
    phaseLines: [],
    tacticalArrows: [],
    obsPosts: [],
    minefields: [],
    pontoons: [],
    markers: [],
    rulerPts: [],
    smokeClouds: [],
    satScans: [],
    projectiles: [],
    samMissiles: [],
    explosions: [],
    floatingTexts: [],
    shakeTime: 0,
    shakeIntensity: 0,
    aiStarted: false,
    aiTimer: 14,
    endgameShown: false,
    lastEntitySelectTime: 0
  };
})();
