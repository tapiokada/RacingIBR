// 車両データ（実車の公表値を参考にした架空車）
// 公表値が見つからない項目（重心高、Cd、前面投影面積、慣性等）は同クラス車から推定。
// stock: 各カテゴリの純正パーツ（null = 未装着）

export const CARS = {
  '86-GR': {
    id: '86-GR', name: '86-GR', ref: 'トヨタ GR86 RZ (ZN8型 6MT)',
    drive: 'FR', mass: 1270, frontWeight: 0.535, cgHeight: 0.46,
    length: 4.265, width: 1.775, height: 1.31, wheelbase: 2.575, trackF: 1.52, trackR: 1.55,
    tireRadius: 0.315, cd: 0.33, area: 1.95, steerLock: 0.56,
    gears: [3.626, 2.188, 1.541, 1.213, 1.0, 0.767], reverse: 3.437, final: 4.1,
    brakeTorque: 4200, brakeBias: 0.64, rollFront: 0.55, inertiaK: 1.0,
    published: '235PS/7000rpm, 250N·m/3700rpm, 1270kg',
    body: { style: 'coupe', hood: 0.36, cabin: 0.42, roof: 0.28, tail: 0.22, wing: 'duck' },
    stock: { engine: 'eng_f4_24', boreup: null, muffler: 'muf_stock', intercooler: null, turbo: null, tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'WRX-IMP': {
    id: 'WRX-IMP', name: 'WRX-IMP', ref: 'スバル インプレッサ WRX STI (GRB型 6MT)',
    drive: 'AWD', awdFront: 0.41, mass: 1480, frontWeight: 0.6, cgHeight: 0.52,
    length: 4.415, width: 1.795, height: 1.475, wheelbase: 2.625, trackF: 1.53, trackR: 1.54,
    tireRadius: 0.327, cd: 0.35, area: 2.15, steerLock: 0.55,
    gears: [3.636, 2.375, 1.761, 1.346, 0.971, 0.756], reverse: 3.545, final: 3.9,
    brakeTorque: 5300, brakeBias: 0.65, rollFront: 0.56, inertiaK: 1.1,
    published: '308PS/6400rpm, 422N·m/4400rpm, 1480kg',
    body: { style: 'hatch', hood: 0.34, cabin: 0.5, roof: 0.36, tail: 0.12, wing: 'roof', scoop: true },
    stock: { engine: 'eng_f4_20t', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_mid', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'RS-RS': {
    id: 'RS-RS', name: 'RS-RS', ref: 'マツダ ロードスター RS (ND5RC型 2018年〜)',
    drive: 'FR', mass: 1020, frontWeight: 0.5, cgHeight: 0.46,
    length: 3.915, width: 1.735, height: 1.235, wheelbase: 2.31, trackF: 1.495, trackR: 1.505,
    tireRadius: 0.308, cd: 0.35, area: 1.85, steerLock: 0.58,
    gears: [5.087, 2.991, 2.035, 1.594, 1.286, 1.0], reverse: 4.533, final: 2.866,
    brakeTorque: 3500, brakeBias: 0.62, rollFront: 0.56, inertiaK: 0.9,
    published: '132PS/7000rpm, 152N·m/4500rpm, 1020kg',
    body: { style: 'roadster', hood: 0.42, cabin: 0.3, roof: 0.0, tail: 0.26, wing: 'none' },
    stock: { engine: 'eng_s4_15', boreup: null, muffler: 'muf_stock', intercooler: null, turbo: null, tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'SWIFT-S': {
    id: 'SWIFT-S', name: 'SWIFT-S', ref: 'スズキ スイフトスポーツ (ZC33S型 6MT)',
    drive: 'FF', mass: 970, frontWeight: 0.62, cgHeight: 0.52,
    length: 3.89, width: 1.735, height: 1.5, wheelbase: 2.45, trackF: 1.51, trackR: 1.515,
    tireRadius: 0.304, cd: 0.33, area: 2.1, steerLock: 0.58,
    gears: [3.615, 2.047, 1.518, 1.156, 0.918, 0.794], reverse: 3.481, final: 3.944,
    brakeTorque: 3300, brakeBias: 0.7, rollFront: 0.6, inertiaK: 0.9,
    published: '140PS/5500rpm, 230N·m/2500-3500rpm, 970kg',
    body: { style: 'hatch', hood: 0.3, cabin: 0.55, roof: 0.42, tail: 0.1, wing: 'roof' },
    stock: { engine: 'eng_s4_14t', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_small', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  '80-Supra': {
    id: '80-Supra', name: '80-Supra', ref: 'トヨタ スープラ RZ (JZA80型 6MT)',
    drive: 'FR', mass: 1510, frontWeight: 0.53, cgHeight: 0.5,
    length: 4.52, width: 1.81, height: 1.275, wheelbase: 2.55, trackF: 1.52, trackR: 1.525,
    tireRadius: 0.318, cd: 0.31, area: 2.0, steerLock: 0.55,
    gears: [3.827, 2.36, 1.685, 1.312, 1.0, 0.793], reverse: 3.28, final: 3.266,
    brakeTorque: 5200, brakeBias: 0.64, rollFront: 0.55, inertiaK: 1.1,
    published: '280PS/5600rpm, 451N·m/3600rpm, 1510kg',
    body: { style: 'gt', hood: 0.42, cabin: 0.36, roof: 0.27, tail: 0.22, wing: 'loop' },
    stock: { engine: 'eng_s6_30', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_seq', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  // ===== 東池袋で登場する車種 =====
  'BRZ-ZD': {
    id: 'BRZ-ZD', name: 'BRZ-ZD', ref: 'スバル BRZ S (ZD8型 6MT)',
    drive: 'FR', mass: 1270, frontWeight: 0.535, cgHeight: 0.46,
    length: 4.265, width: 1.775, height: 1.31, wheelbase: 2.575, trackF: 1.52, trackR: 1.55,
    tireRadius: 0.315, cd: 0.33, area: 1.95, steerLock: 0.56,
    gears: [3.626, 2.188, 1.541, 1.213, 1.0, 0.767], reverse: 3.437, final: 4.1,
    brakeTorque: 4200, brakeBias: 0.64, rollFront: 0.57, inertiaK: 1.0,
    published: '235PS/7000rpm, 250N·m/3700rpm, 1270kg',
    body: { style: 'coupe', hood: 0.37, cabin: 0.42, roof: 0.28, tail: 0.22, wing: 'duck' },
    stock: { engine: 'eng_f4_24', boreup: null, muffler: 'muf_stock', intercooler: null, turbo: null, tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'S2K-AP': {
    id: 'S2K-AP', name: 'S2K-AP', ref: 'ホンダ S2000 (AP2型)',
    drive: 'FR', mass: 1250, frontWeight: 0.5, cgHeight: 0.44,
    length: 4.135, width: 1.75, height: 1.285, wheelbase: 2.4, trackF: 1.47, trackR: 1.51,
    tireRadius: 0.314, cd: 0.34, area: 1.85, steerLock: 0.56,
    gears: [3.133, 2.045, 1.481, 1.161, 0.97, 0.81], reverse: 2.8, final: 4.1,
    brakeTorque: 3900, brakeBias: 0.62, rollFront: 0.44, inertiaK: 0.95,
    published: '242PS/7800rpm, 221N·m/6500-7500rpm, 1250kg',
    body: { style: 'roadster', hood: 0.44, cabin: 0.3, roof: 0.0, tail: 0.24, wing: 'none' },
    stock: { engine: 'eng_s4_22', boreup: null, muffler: 'muf_stock', intercooler: null, turbo: null, tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'EVO-IX': {
    id: 'EVO-IX', name: 'EVO-IX', ref: 'ミツビシ ランサーエボリューションIX GSR (CT9A型 6MT)',
    drive: 'AWD', awdFront: 0.5, mass: 1400, frontWeight: 0.6, cgHeight: 0.52,
    length: 4.49, width: 1.77, height: 1.45, wheelbase: 2.625, trackF: 1.515, trackR: 1.515,
    tireRadius: 0.322, cd: 0.34, area: 2.1, steerLock: 0.55,
    gears: [2.909, 1.944, 1.434, 1.1, 0.868, 0.693], reverse: 3.25, final: 4.583,
    brakeTorque: 5000, brakeBias: 0.66, rollFront: 0.56, inertiaK: 1.05,
    published: '280PS/6500rpm, 400N·m/3000rpm, 1400kg',
    body: { style: 'sedan', hood: 0.34, cabin: 0.47, roof: 0.3, tail: 0.2, wing: 'high', scoop: true },
    stock: { engine: 'eng_s4_20t_evo', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_small', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'Z-32': {
    id: 'Z-32', name: 'Z-32', ref: 'ニッサン フェアレディZ 300ZX ツインターボ (Z32型 5MT)',
    drive: 'FR', mass: 1510, frontWeight: 0.55, cgHeight: 0.48,
    length: 4.31, width: 1.79, height: 1.25, wheelbase: 2.45, trackF: 1.495, trackR: 1.535,
    tireRadius: 0.316, cd: 0.31, area: 1.95, steerLock: 0.55,
    gears: [3.321, 1.902, 1.308, 1.0, 0.759], reverse: 3.382, final: 3.692,
    brakeTorque: 5100, brakeBias: 0.63, rollFront: 0.55, inertiaK: 1.1,
    published: '280PS/6400rpm, 388N·m/3600rpm, 1510kg',
    body: { style: 'gt', hood: 0.4, cabin: 0.36, roof: 0.24, tail: 0.24, wing: 'duck' },
    stock: { engine: 'eng_v6_30t', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_twin', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'R34-GTR': {
    id: 'R34-GTR', name: 'R34-GTR', ref: 'ニッサン スカイラインGT-R Vスペック (BNR34型 6MT)',
    drive: 'AWD', awdFront: 0.35, mass: 1560, frontWeight: 0.57, cgHeight: 0.5,
    length: 4.6, width: 1.785, height: 1.36, wheelbase: 2.665, trackF: 1.48, trackR: 1.49,
    tireRadius: 0.327, cd: 0.33, area: 2.15, steerLock: 0.55,
    gears: [3.827, 2.36, 1.685, 1.312, 1.0, 0.793], reverse: 3.28, final: 3.545,
    brakeTorque: 5600, brakeBias: 0.62, rollFront: 0.55, inertiaK: 1.12,
    published: '280PS/6800rpm, 392N·m/4400rpm, 1560kg',
    body: { style: 'sedan', hood: 0.38, cabin: 0.4, roof: 0.28, tail: 0.22, wing: 'high' },
    stock: { engine: 'eng_s6_26t', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_twin', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'RX7-FD': {
    id: 'RX7-FD', name: 'RX7-FD', ref: 'マツダ RX-7 タイプRS (FD3S型 6型 5MT)',
    drive: 'FR', mass: 1280, frontWeight: 0.5, cgHeight: 0.46,
    length: 4.285, width: 1.76, height: 1.23, wheelbase: 2.425, trackF: 1.46, trackR: 1.46,
    tireRadius: 0.312, cd: 0.31, area: 1.85, steerLock: 0.57,
    gears: [3.483, 2.015, 1.391, 1.0, 0.762], reverse: 3.288, final: 4.3,
    brakeTorque: 4900, brakeBias: 0.63, rollFront: 0.54, inertiaK: 0.95,
    published: '280PS/6500rpm, 314N·m/5000rpm, 1280kg',
    body: { style: 'gt', hood: 0.44, cabin: 0.34, roof: 0.24, tail: 0.24, wing: 'loop' },
    stock: { engine: 'eng_r2_13t', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_seq', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'RX7-FC': {
    id: 'RX7-FC', name: 'RX7-FC', ref: 'マツダ サバンナRX-7 GT-X (FC3S型 後期 5MT)',
    drive: 'FR', mass: 1280, frontWeight: 0.51, cgHeight: 0.48,
    length: 4.335, width: 1.69, height: 1.27, wheelbase: 2.43, trackF: 1.45, trackR: 1.44,
    tireRadius: 0.309, cd: 0.31, area: 1.8, steerLock: 0.57,
    gears: [3.475, 2.002, 1.366, 1.0, 0.758], reverse: 3.493, final: 4.1,
    brakeTorque: 4100, brakeBias: 0.64, rollFront: 0.47, inertiaK: 0.95,
    published: '205PS/6500rpm, 270N·m/3500rpm, 1280kg',
    body: { style: 'coupe', hood: 0.44, cabin: 0.38, roof: 0.27, tail: 0.2, wing: 'duck' },
    stock: { engine: 'eng_r2_13t_fc', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_mid', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'NSX-NA1': {
    id: 'NSX-NA1', name: 'NSX-NA1', ref: 'ホンダ NSX (NA1型 前期 5MT・ミッドシップ)', driveName: 'MR',
    drive: 'FR', mass: 1350, frontWeight: 0.42, cgHeight: 0.48,
    length: 4.43, width: 1.81, height: 1.17, wheelbase: 2.53, trackF: 1.51, trackR: 1.53,
    tireRadius: 0.31, cd: 0.32, area: 1.85, steerLock: 0.55,
    gears: [3.071, 1.952, 1.4, 1.033, 0.771], reverse: 3.0, final: 4.062,
    brakeTorque: 4800, brakeBias: 0.58, rollFront: 0.46, inertiaK: 0.9,
    published: '280PS/7300rpm, 294N·m/5400rpm, 1350kg',
    body: { style: 'gt', hood: 0.3, cabin: 0.34, roof: 0.22, tail: 0.34, wing: 'duck' },
    stock: { engine: 'eng_v6_30_nsx', boreup: null, muffler: 'muf_stock', intercooler: null, turbo: null, tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'NSX-NA2': {
    id: 'NSX-NA2', name: 'NSX-NA2', ref: 'ホンダ NSX (NA2型 後期 6MT・ミッドシップ)', driveName: 'MR',
    drive: 'FR', mass: 1370, frontWeight: 0.42, cgHeight: 0.44,
    length: 4.43, width: 1.81, height: 1.16, wheelbase: 2.53, trackF: 1.505, trackR: 1.535,
    tireRadius: 0.312, cd: 0.32, area: 1.85, steerLock: 0.55,
    gears: [3.066, 2.05, 1.525, 1.173, 0.939, 0.733], reverse: 3.0, final: 4.235,
    brakeTorque: 5100, brakeBias: 0.58, rollFront: 0.53, inertiaK: 0.9,
    published: '280PS/7300rpm, 304N·m/5300rpm, 1370kg',
    body: { style: 'gt', hood: 0.3, cabin: 0.34, roof: 0.22, tail: 0.34, wing: 'duck' },
    stock: { engine: 'eng_v6_32_nsx', boreup: null, muffler: 'muf_stock', intercooler: null, turbo: null, tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'R32-GTR': {
    id: 'R32-GTR', name: 'R32-GTR', ref: 'ニッサン スカイラインGT-R (BNR32型 5MT)',
    drive: 'AWD', awdFront: 0.35, mass: 1430, frontWeight: 0.59, cgHeight: 0.54,
    length: 4.545, width: 1.755, height: 1.34, wheelbase: 2.615, trackF: 1.48, trackR: 1.48,
    tireRadius: 0.312, cd: 0.4, area: 2.05, steerLock: 0.55,
    gears: [3.214, 1.925, 1.302, 1.0, 0.752], reverse: 3.369, final: 4.111,
    brakeTorque: 5100, brakeBias: 0.63, rollFront: 0.56, inertiaK: 1.08,
    published: '280PS/6800rpm, 353N·m/4400rpm, 1430kg',
    body: { style: 'sedan', hood: 0.38, cabin: 0.42, roof: 0.3, tail: 0.2, wing: 'duck' },
    stock: { engine: 'eng_s6_26t_32', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_twin', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'R33-GTR': {
    id: 'R33-GTR', name: 'R33-GTR', ref: 'ニッサン スカイラインGT-R Vスペック (BCNR33型 5MT)',
    drive: 'AWD', awdFront: 0.35, mass: 1540, frontWeight: 0.58, cgHeight: 0.5,
    length: 4.675, width: 1.78, height: 1.36, wheelbase: 2.72, trackF: 1.48, trackR: 1.49,
    tireRadius: 0.322, cd: 0.35, area: 2.12, steerLock: 0.55,
    gears: [3.214, 1.925, 1.302, 1.0, 0.752], reverse: 3.369, final: 4.111,
    brakeTorque: 5500, brakeBias: 0.62, rollFront: 0.57, inertiaK: 1.12,
    published: '280PS/6800rpm, 368N·m/4400rpm, 1540kg',
    body: { style: 'sedan', hood: 0.4, cabin: 0.4, roof: 0.29, tail: 0.22, wing: 'high' },
    stock: { engine: 'eng_s6_26t_33', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_twin', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  // ===== 南横浜・新環状で登場する車種（3Dモデルは仮の簡易モデル） =====
  'R35-GTR': {
    id: 'R35-GTR', name: 'R35-GTR', ref: 'ニッサン GT-R (R35型 2007年 前期 6速DCT)',
    drive: 'AWD', awdFront: 0.35, mass: 1740, frontWeight: 0.54, cgHeight: 0.48,
    length: 4.655, width: 1.895, height: 1.37, wheelbase: 2.78, trackF: 1.59, trackR: 1.6,
    tireRadius: 0.354, cd: 0.27, area: 2.2, steerLock: 0.53,
    gears: [4.056, 2.301, 1.595, 1.248, 1.001, 0.796], reverse: 3.383, final: 3.7,
    brakeTorque: 6400, brakeBias: 0.6, rollFront: 0.55, inertiaK: 1.15,
    published: '480PS/6400rpm, 588N·m/3200-5200rpm, 1740kg',
    body: { style: 'gt', hood: 0.4, cabin: 0.38, roof: 0.27, tail: 0.24, wing: 'duck' },
    stock: { engine: 'eng_v6_38t', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_twin_lo', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  '180-SX': {
    id: '180-SX', name: '180-SX', ref: 'ニッサン 180SX タイプX (RPS13型 後期 5MT)',
    drive: 'FR', mass: 1220, frontWeight: 0.55, cgHeight: 0.47,
    length: 4.54, width: 1.695, height: 1.29, wheelbase: 2.475, trackF: 1.465, trackR: 1.46,
    tireRadius: 0.303, cd: 0.32, area: 1.85, steerLock: 0.57,
    gears: [3.321, 1.902, 1.308, 1.0, 0.759], reverse: 3.382, final: 4.111,
    brakeTorque: 4000, brakeBias: 0.64, rollFront: 0.47, inertiaK: 1.0,
    published: '205PS/6000rpm, 275N·m/4000rpm, 1220kg',
    body: { style: 'gt', hood: 0.42, cabin: 0.36, roof: 0.26, tail: 0.2, wing: 'duck' },
    stock: { engine: 'eng_s4_20t_sr', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_mid', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  // R30型にGT-Rは設定されていないため、最強グレードの「2000ターボインタークーラーRS-X」（通称 鉄仮面）を再現
  'R30-RS': {
    id: 'R30-RS', name: 'R30-RS', ref: 'ニッサン スカイライン 2000ターボインタークーラーRS-X (DR30型 後期 5MT)',
    drive: 'FR', mass: 1235, frontWeight: 0.56, cgHeight: 0.5,
    length: 4.595, width: 1.675, height: 1.36, wheelbase: 2.615, trackF: 1.42, trackR: 1.42,
    tireRadius: 0.308, cd: 0.4, area: 1.9, steerLock: 0.55,
    gears: [3.321, 1.902, 1.308, 1.0, 0.759], reverse: 3.382, final: 3.9,
    brakeTorque: 3700, brakeBias: 0.65, rollFront: 0.56, inertiaK: 1.05,
    published: '205PS/6400rpm, 245N·m/4400rpm（グロス）, 1235kg',
    body: { style: 'sedan', hood: 0.36, cabin: 0.44, roof: 0.3, tail: 0.22, wing: 'duck' },
    stock: { engine: 'eng_s4_20t_fj', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_mid', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'EK9-CTR': {
    id: 'EK9-CTR', name: 'EK9-CTR', ref: 'ホンダ シビック タイプR (EK9型 5MT)',
    drive: 'FF', mass: 1050, frontWeight: 0.62, cgHeight: 0.5,
    length: 4.18, width: 1.695, height: 1.36, wheelbase: 2.62, trackF: 1.475, trackR: 1.47,
    tireRadius: 0.298, cd: 0.34, area: 1.95, steerLock: 0.57,
    gears: [3.23, 2.105, 1.458, 1.107, 0.848], reverse: 3.0, final: 4.4,
    brakeTorque: 3500, brakeBias: 0.7, rollFront: 0.6, inertiaK: 0.9,
    published: '185PS/8200rpm, 160N·m/7500rpm, 1050kg',
    body: { style: 'hatch', hood: 0.3, cabin: 0.52, roof: 0.4, tail: 0.1, wing: 'roof' },
    stock: { engine: 'eng_s4_16v', boreup: null, muffler: 'muf_stock', intercooler: null, turbo: null, tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'AE86-LV': {
    id: 'AE86-LV', name: 'AE86-LV', ref: 'トヨタ カローラレビン GT-APEX (AE86型 後期 2ドア 5MT)',
    drive: 'FR', mass: 940, frontWeight: 0.53, cgHeight: 0.55,
    length: 4.205, width: 1.625, height: 1.335, wheelbase: 2.4, trackF: 1.355, trackR: 1.365,
    tireRadius: 0.289, cd: 0.38, area: 1.8, steerLock: 0.58,
    gears: [3.587, 2.022, 1.384, 1.0, 0.861], reverse: 3.484, final: 4.3,
    brakeTorque: 3000, brakeBias: 0.66, rollFront: 0.45, inertiaK: 0.9,
    published: '130PS/6600rpm, 149N·m/5200rpm（グロス）, 940kg',
    body: { style: 'coupe', hood: 0.38, cabin: 0.44, roof: 0.3, tail: 0.22, wing: 'none' },
    stock: { engine: 'eng_s4_16', boreup: null, muffler: 'muf_stock', intercooler: null, turbo: null, tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  // ===== ニュルブルクリンク 北コースで登場するドイツ車・欧州車（3Dモデル：メガーヌ・ゴルフは仮の簡易モデル、ほかは glbCars.js） =====
  'E30-325': {
    id: 'E30-325', name: 'E30-325', ref: 'BMW 325i (E30型 2ドア 後期 5MT)',
    drive: 'FR', mass: 1180, frontWeight: 0.52, cgHeight: 0.5,
    length: 4.325, width: 1.645, height: 1.38, wheelbase: 2.57, trackF: 1.407, trackR: 1.415,
    tireRadius: 0.305, cd: 0.38, area: 1.86, steerLock: 0.56,
    gears: [3.83, 2.2, 1.4, 1.0, 0.81], reverse: 3.46, final: 3.73,
    brakeTorque: 3300, brakeBias: 0.66, rollFront: 0.55, inertiaK: 1.0,
    published: '171PS/5800rpm, 222N·m/4300rpm, 1180kg',
    body: { style: 'sedan', hood: 0.4, cabin: 0.44, roof: 0.31, tail: 0.22, wing: 'none' },
    stock: { engine: 'eng_s6_25_e30', boreup: null, muffler: 'muf_stock', intercooler: null, turbo: null, tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'CAYMAN-S': {
    id: 'CAYMAN-S', name: 'CAYMAN-S', ref: 'ポルシェ ケイマン S (987型 前期 6MT・ミッドシップ)', driveName: 'MR',
    drive: 'FR', mass: 1340, frontWeight: 0.45, cgHeight: 0.48,
    length: 4.341, width: 1.801, height: 1.305, wheelbase: 2.415, trackF: 1.486, trackR: 1.528,
    tireRadius: 0.329, cd: 0.29, area: 1.98, steerLock: 0.55,
    gears: [3.82, 2.2, 1.52, 1.22, 1.02, 0.84], reverse: 3.55, final: 3.875,
    brakeTorque: 5200, brakeBias: 0.6, rollFront: 0.53, inertiaK: 0.95,
    published: '295PS/6250rpm, 340N·m/4400-6000rpm, 1340kg',
    body: { style: 'gt', hood: 0.32, cabin: 0.34, roof: 0.24, tail: 0.3, wing: 'duck' },
    stock: { engine: 'eng_f6_34', boreup: null, muffler: 'muf_stock', intercooler: null, turbo: null, tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'M3-E46': {
    id: 'M3-E46', name: 'M3-E46', ref: 'BMW M3 クーペ (E46型 6MT)',
    drive: 'FR', mass: 1570, frontWeight: 0.51, cgHeight: 0.49,
    length: 4.492, width: 1.78, height: 1.372, wheelbase: 2.731, trackF: 1.508, trackR: 1.525,
    tireRadius: 0.33, cd: 0.32, area: 2.05, steerLock: 0.55,
    gears: [4.23, 2.53, 1.67, 1.23, 1.0, 0.83], reverse: 3.75, final: 3.62,
    brakeTorque: 5400, brakeBias: 0.63, rollFront: 0.55, inertiaK: 1.08,
    published: '343PS/7900rpm, 365N·m/4900rpm, 1570kg',
    body: { style: 'coupe', hood: 0.4, cabin: 0.42, roof: 0.3, tail: 0.22, wing: 'duck' },
    stock: { engine: 'eng_s6_32_m3', boreup: null, muffler: 'muf_stock', intercooler: null, turbo: null, tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'MEGANE-RS': {
    id: 'MEGANE-RS', name: 'MEGANE-RS', ref: 'ルノー メガーヌ R.S. 275 トロフィー (3代目 6MT)',
    drive: 'FF', mass: 1376, frontWeight: 0.62, cgHeight: 0.5,
    length: 4.32, width: 1.85, height: 1.435, wheelbase: 2.64, trackF: 1.616, trackR: 1.586,
    tireRadius: 0.323, cd: 0.34, area: 2.15, steerLock: 0.57,
    gears: [3.364, 2.059, 1.381, 1.057, 0.888, 0.723], reverse: 3.545, final: 4.1,
    brakeTorque: 4800, brakeBias: 0.68, rollFront: 0.59, inertiaK: 1.0,
    published: '275PS/5500rpm, 360N·m/3000-5000rpm, 1376kg',
    body: { style: 'hatch', hood: 0.34, cabin: 0.5, roof: 0.36, tail: 0.14, wing: 'roof' },
    stock: { engine: 'eng_s4_20t_rs', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_mid', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'GT3-997': {
    id: 'GT3-997', name: 'GT3-997', ref: 'ポルシェ 911 GT3 (997型 前期 6MT・リアエンジン)', driveName: 'RR',
    drive: 'FR', mass: 1395, frontWeight: 0.39, cgHeight: 0.45,
    length: 4.445, width: 1.808, height: 1.28, wheelbase: 2.355, trackF: 1.497, trackR: 1.524,
    tireRadius: 0.329, cd: 0.3, area: 1.95, steerLock: 0.55,
    gears: [3.82, 2.15, 1.56, 1.21, 0.97, 0.82], reverse: 2.86, final: 3.444,
    brakeTorque: 6000, brakeBias: 0.58, rollFront: 0.52, inertiaK: 1.0,
    published: '415PS/7600rpm, 405N·m/5500rpm, 1395kg',
    body: { style: 'gt', hood: 0.3, cabin: 0.38, roof: 0.26, tail: 0.3, wing: 'high' },
    stock: { engine: 'eng_f6_36_gt3', boreup: null, muffler: 'muf_stock', intercooler: null, turbo: null, tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'GOLF-GTI': {
    id: 'GOLF-GTI', name: 'GOLF-GTI', ref: 'フォルクスワーゲン ゴルフ GTI (Mk7 前期 6速DSG)',
    drive: 'FF', mass: 1380, frontWeight: 0.61, cgHeight: 0.52,
    length: 4.275, width: 1.8, height: 1.45, wheelbase: 2.635, trackF: 1.538, trackR: 1.516,
    tireRadius: 0.319, cd: 0.32, area: 2.2, steerLock: 0.57,
    gears: [3.462, 2.05, 1.3, 1.03, 0.84, 0.69], reverse: 3.99, final: 3.94,
    brakeTorque: 4300, brakeBias: 0.68, rollFront: 0.59, inertiaK: 1.0,
    published: '220PS/4500-6200rpm, 350N·m/1500-4400rpm, 1380kg',
    body: { style: 'hatch', hood: 0.32, cabin: 0.54, roof: 0.4, tail: 0.1, wing: 'roof' },
    stock: { engine: 'eng_s4_20t_gti', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_small', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
  'GOLF-R': {
    id: 'GOLF-R', name: 'GOLF-R', ref: 'フォルクスワーゲン ゴルフ R (Mk7 前期 6速DSG・4WD)',
    drive: 'AWD', awdFront: 0.6, mass: 1500, frontWeight: 0.6, cgHeight: 0.52,
    length: 4.275, width: 1.8, height: 1.465, wheelbase: 2.63, trackF: 1.538, trackR: 1.51,
    tireRadius: 0.319, cd: 0.33, area: 2.22, steerLock: 0.57,
    gears: [3.462, 2.05, 1.3, 1.03, 0.84, 0.69], reverse: 3.99, final: 3.94,
    brakeTorque: 4800, brakeBias: 0.66, rollFront: 0.56, inertiaK: 1.05,
    published: '280PS/5100-6500rpm, 380N·m/1800-5100rpm, 1500kg',
    body: { style: 'hatch', hood: 0.32, cabin: 0.54, roof: 0.4, tail: 0.1, wing: 'roof' },
    stock: { engine: 'eng_s4_20t_r', boreup: null, muffler: 'muf_stock', intercooler: 'ic_stock', turbo: 'tb_small', tire: 'tire_street', suspension: 'sus_stock', brake: 'brk_stock', transmission: 'tm_stock', aero: null },
  },
};

// ---- シャシー・ボディの物理データ（推定値） ----
// liftF/liftR: ボディの揚力係数（前面投影面積基準・＋が揚力）。ウイングやエアロパーツのダウンフォースはこれに加算される
// yawK: ヨー慣性の動的指数（Iz = m·a·b·yawK。エンジンが前に寄るほど大きい）
// rideH: 純正車高[mm]（最低地上高ではなくサスペンション基準）
// center: AWDのセンターデフ（split: 前輪への基本配分、pre/acc: 差動制限、visc: 回転差に比例する伝達[N·m/(rad/s)]、capK: 伝達上限＝入力トルク×capK）
const CHASSIS = {
  '86-GR': { liftF: 0.04, liftR: 0.08, yawK: 0.95, rideH: 130 },
  'BRZ-ZD': { liftF: 0.04, liftR: 0.07, yawK: 0.95, rideH: 130 },
  'RS-RS': { liftF: 0.07, liftR: 0.12, yawK: 0.88, rideH: 125 },
  'S2K-AP': { liftF: 0.06, liftR: 0.1, yawK: 0.88, rideH: 125 },
  'SWIFT-S': { liftF: 0.06, liftR: 0.11, yawK: 0.92, rideH: 150 },
  '80-Supra': { liftF: 0.05, liftR: 0.01, yawK: 1.0, rideH: 130 },
  'Z-32': { liftF: 0.05, liftR: 0.07, yawK: 0.98, rideH: 130 },
  'WRX-IMP': { liftF: 0.08, liftR: 0.06, yawK: 0.98, rideH: 150, center: { split: 0.41, pre: 120, acc: 0.45, visc: 0, capK: 0 } },
  'EVO-IX': { liftF: 0.06, liftR: 0.02, yawK: 0.98, rideH: 145, center: { split: 0.5, pre: 80, acc: 0.6, visc: 0, capK: 0 } },
  // ATTESA E-TS：基本はFR、後輪が空転すると多板クラッチで前輪へ最大約50%まで伝える
  'R34-GTR': { liftF: 0.02, liftR: 0.0, yawK: 1.02, rideH: 135, center: { split: 0.0, pre: 0, acc: 0, visc: 1200, capK: 0.5 } },
  'RX7-FD': { liftF: 0.05, liftR: 0.05, yawK: 0.9, rideH: 125 }, // フロントミッドシップのロータリーで慣性が小さい
  'RX7-FC': { liftF: 0.06, liftR: 0.08, yawK: 0.92, rideH: 130 },
  'NSX-NA1': { liftF: 0.04, liftR: 0.06, yawK: 0.86, rideH: 125 }, // ミッドシップ：重量が中央に集まりヨー慣性が小さい
  'NSX-NA2': { liftF: 0.03, liftR: 0.05, yawK: 0.86, rideH: 125 },
  'R32-GTR': { liftF: 0.05, liftR: 0.04, yawK: 1.02, rideH: 140, center: { split: 0.0, pre: 0, acc: 0, visc: 1100, capK: 0.5 } },
  'R33-GTR': { liftF: 0.03, liftR: 0.02, yawK: 1.04, rideH: 135, center: { split: 0.0, pre: 0, acc: 0, visc: 1200, capK: 0.5 } },
  'R35-GTR': { liftF: 0.01, liftR: -0.02, yawK: 1.0, rideH: 130, center: { split: 0.0, pre: 0, acc: 0, visc: 1400, capK: 0.5 } }, // トランスアクスル：前後配分が良くヨー慣性は中程度
  '180-SX': { liftF: 0.07, liftR: 0.08, yawK: 0.95, rideH: 135 },
  'R30-RS': { liftF: 0.08, liftR: 0.1, yawK: 1.0, rideH: 145 },
  'EK9-CTR': { liftF: 0.06, liftR: 0.1, yawK: 0.92, rideH: 140 },
  'AE86-LV': { liftF: 0.08, liftR: 0.1, yawK: 0.93, rideH: 140 },
  'E30-325': { liftF: 0.08, liftR: 0.1, yawK: 0.98, rideH: 140 },
  'CAYMAN-S': { liftF: 0.05, liftR: 0.04, yawK: 0.86, rideH: 125 }, // ミッドシップ
  'M3-E46': { liftF: 0.05, liftR: 0.05, yawK: 1.0, rideH: 130 },
  'MEGANE-RS': { liftF: 0.05, liftR: 0.06, yawK: 0.95, rideH: 135 },
  'GT3-997': { liftF: 0.02, liftR: -0.03, yawK: 0.95, rideH: 120 }, // リアエンジン：後ろが重く、ウイングで後ろが下に押さえられる
  'GOLF-GTI': { liftF: 0.06, liftR: 0.06, yawK: 0.95, rideH: 140 },
  'GOLF-R': { liftF: 0.06, liftR: 0.06, yawK: 0.98, rideH: 135, center: { split: 0.6, pre: 60, acc: 0.5, visc: 0, capK: 0 } }, // 電子制御の多板クラッチ：基本は前輪、滑ると後輪へ
};
for (const [id, c] of Object.entries(CHASSIS)) Object.assign(CARS[id], c);

// 純正タイヤサイズ（公表値）：幅[mm]・リム径[inch]、前後で幅の違う車は [前, 後] の幅（B15 #43。以前は前後の平均）。
// tireW は前後の平均（重さ・前面投影面積・表示）、tireWF・tireWR は軸ごとの荷重感度の基準荷重とグリップ（spec.js）
const TIRES = { '86-GR': [215, 18], 'BRZ-ZD': [215, 18], 'RS-RS': [205, 17], 'SWIFT-S': [195, 17], '80-Supra': [[235, 255], 17], 'S2K-AP': [[215, 245], 17], 'WRX-IMP': [245, 18], 'EVO-IX': [235, 17], 'Z-32': [[225, 245], 16], 'R34-GTR': [245, 18], 'RX7-FD': [235, 17], 'RX7-FC': [205, 15], 'NSX-NA1': [[205, 225], 16], 'NSX-NA2': [[215, 255], 17], 'R32-GTR': [225, 16], 'R33-GTR': [245, 17], 'R35-GTR': [[255, 285], 20], '180-SX': [205, 15], 'R30-RS': [195, 15], 'EK9-CTR': [195, 15], 'AE86-LV': [185, 14], 'E30-325': [195, 14], 'CAYMAN-S': [[235, 265], 18], 'M3-E46': [[225, 255], 18], 'MEGANE-RS': [235, 19], 'GT3-997': [[235, 305], 19], 'GOLF-GTI': [225, 18], 'GOLF-R': [225, 18] };
for (const [id, [w, r]] of Object.entries(TIRES)) {
  const [wF, wR] = Array.isArray(w) ? w : [w, w];
  Object.assign(CARS[id], { tireW: (wF + wR) / 2, tireWF: wF, tireWR: wR, rimIn: r });
  CARS[id].stock.wheel = 'wh_stock'; CARS[id].stock.tirewidth = 'tw_stock';
}

// 足回りの形（B15 #43）：純正のロール勾配[deg/g]と、前後のサスペンションの形式（キャンバー変化の係数 SUS_TYPE：
// 車体が 1° ロールしたときに外輪の対地キャンバーがポジティブ側へ何度動くか）。
// ストラットはロールでキャンバーが大きく逃げ、ダブルウィッシュボーンはあまり逃げない。リジッド（車軸式）はタイヤが路面に垂直のまま。
// [ロール勾配, 前の形式, 後の形式, 前のキャンバー, 後のキャンバー]（キャンバーは純正の静的なネガティブ量[°]。以前は全車 前0.5°・後1.0°）
// ロール勾配：70〜80年代の車 4〜5deg/g、90年代 3.5〜4、現代 2.5〜3、GT3 約 2（純正・ストリート車高調・サーキット車高調。フルカスタマイズは設定のばね・スタビから）
// 限界特性の幅（B15 の続き。tools/latg_fit.mjs）：以前は全車がアンダー（後ろの余裕 10〜22%）だった。古い FR・ミッドシップは前のロール剛性の割合（rollFront）を下げ
// （後ろのスタビ・後ろの荷重移動が多い。AE86 のリジッドはロールセンターが高く、FC・180SX のセミトレ・マルチリンクも後ろが踏ん張らない）、ニュートラル寄り（余裕 5〜8%）に：
// AE86 0.55→0.45（ロール勾配 5→6.5・重心 0.50→0.55m：柔らかい足でよくロールする）、FC・180SX 0.55→0.47、NSX NA1 0.53→0.46（前キャンバー 0、後ろ 1.5→0.5°・重心 0.44→0.48m）。
// NA2 は後ろのタイヤが 255 に太くなって安定寄り（弱アンダーのまま）。S2000 は 0.55→0.44（前 1.3→0.6°・後ろ 1.5→1.0°。弱アンダー 11%）。
// 目安の範囲から外れていた車（許容 ±0.03G の中）は範囲の中へ：RS（前ロール 0.56・重心 0.46）、スイフト（前キャンバー 0.2）、FD（前 0・ロール 3.9）、
// R32（前 0・重心 0.54）、R33（前 0・ロール 4.7・前ロール 0.57）、R35（前 0・ロール 2.9）、ケイマン（前 0・ロール 3.75・重心 0.48）、ゴルフ R（前 1.5°・前ロール 0.56）。重心高は推定値
export const SUS_TYPE = { strut: 0.6, dw: 0.25, multi: 0.35, semi: 0.5, beam: 0.15, rigid: 0.05 };
export const SUS_TYPE_NAME = { strut: 'ストラット', dw: 'Wウィッシュボーン', multi: 'マルチリンク', semi: 'セミトレ', beam: 'トーションビーム', rigid: 'リジッド' }; // 表示用の短い名前（ダブルウィッシュボーン・セミトレーリングアーム・4リンクのリジッド）
const GEOM = {
  '86-GR': [2.9, 'strut', 'dw', 0.8, 1.3], 'BRZ-ZD': [2.9, 'strut', 'dw', 0.8, 1.3], 'RS-RS': [5.0, 'dw', 'multi', 0.1, 1.2], 'SWIFT-S': [4.2, 'strut', 'beam', 0.2, 1.2],
  '80-Supra': [3.4, 'dw', 'dw', 0.7, 1.0], 'S2K-AP': [2.5, 'dw', 'dw', 0.6, 1], 'WRX-IMP': [3.1, 'strut', 'dw', 1.1, 1.0], 'EVO-IX': [3.1, 'strut', 'multi', 0.8, 1.2],
  'Z-32': [3.6, 'multi', 'multi', 0.8, 1.0], 'R34-GTR': [3.2, 'multi', 'multi', 1.2, 1.3], 'RX7-FD': [3.9, 'dw', 'dw', 0, 1.2], 'RX7-FC': [4.0, 'strut', 'semi', 0.8, 1.0],
  'NSX-NA1': [3.3, 'dw', 'dw', 0, 0.5], 'NSX-NA2': [3.1, 'dw', 'dw', 0.8, 1.8], 'R32-GTR': [4.6, 'multi', 'multi', 0, 1.0], 'R33-GTR': [4.7, 'multi', 'multi', 0, 1.2],
  'R35-GTR': [2.9, 'dw', 'multi', 0, 1.5], '180-SX': [4.0, 'strut', 'multi', 0.8, 1.0], 'R30-RS': [4.9, 'strut', 'semi', 0.3, 0.8], 'EK9-CTR': [3.8, 'dw', 'dw', 0.5, 1.0],
  'AE86-LV': [6.5, 'strut', 'rigid', 0.3, 0.0], 'E30-325': [4.6, 'strut', 'semi', 0.4, 1.6], 'CAYMAN-S': [3.75, 'strut', 'strut', 0, 1.6], 'M3-E46': [2.7, 'strut', 'multi', 1.6, 1.6],
  'MEGANE-RS': [2.5, 'strut', 'beam', 1.2, 1.3], 'GT3-997': [2.0, 'strut', 'multi', 1.5, 1.8], 'GOLF-GTI': [3.0, 'strut', 'multi', 0.8, 1.2], 'GOLF-R': [2.9, 'strut', 'multi', 1.5, 1.3],
};
for (const [id, [rg, f, r, cF, cR]] of Object.entries(GEOM)) Object.assign(CARS[id], { rollGrad: rg, susF: f, susR: r, camberF: cF, camberR: cR });

// 純正タイヤの銘柄（B15：車の個性）。以前は全車ストリートスポーツタイヤだった。
// 年代と車の性格で決める：80年代〜90年代初めの車・実用寄りの車はコンフォート、スポーツカーはストリートスポーツ、
// 2000年代以降の高性能車はハイグリップ（B15 #24：GR86 RZ・BRZ S はミシュラン パイロットスポーツ4、メガーヌ R.S. トロフィーは S タイヤ相当 → ハイグリップ、
// M3 E46 はハイグリップ → ストリートスポーツ。以前のメガーヌは横G 1.094G で GT3・R35 より上だった）。
// 荷重感度は荷重の絶対値とタイヤ幅が基準（spec.js の fzN）なので、重い車・細いタイヤほど不利
const STOCK_TIRE = {
  'AE86-LV': 'tire_comfort', 'R30-RS': 'tire_comfort', 'E30-325': 'tire_comfort', 'RX7-FC': 'tire_comfort', '180-SX': 'tire_comfort', 'Z-32': 'tire_comfort',
  'EVO-IX': 'tire_high', 'R35-GTR': 'tire_high', 'CAYMAN-S': 'tire_high', 'GT3-997': 'tire_high',
  '86-GR': 'tire_high', 'BRZ-ZD': 'tire_high', 'MEGANE-RS': 'tire_high',
};
for (const [id, t] of Object.entries(STOCK_TIRE)) CARS[id].stock.tire = t;

// 燃料タンク容量[L]（公表値）。いずれもハイオク指定
const TANKS = { '86-GR': 50, 'BRZ-ZD': 50, 'RS-RS': 40, 'S2K-AP': 50, 'SWIFT-S': 37, '80-Supra': 70, 'Z-32': 72, 'WRX-IMP': 60, 'EVO-IX': 55, 'R34-GTR': 65, 'RX7-FD': 76, 'RX7-FC': 70, 'NSX-NA1': 70, 'NSX-NA2': 70, 'R32-GTR': 72, 'R33-GTR': 65, 'R35-GTR': 74, '180-SX': 60, 'R30-RS': 65, 'EK9-CTR': 45, 'AE86-LV': 50, 'E30-325': 55, 'CAYMAN-S': 64, 'M3-E46': 63, 'MEGANE-RS': 60, 'GT3-997': 90, 'GOLF-GTI': 50, 'GOLF-R': 55 };
for (const [id, t] of Object.entries(TANKS)) CARS[id].tank = t;
export const FUEL_PRICE = 185; // ハイオク 円/L

export const CAR_IDS = Object.keys(CARS);

export const CAR_COLORS = {
  '86-GR': 0xd9dde3, 'BRZ-ZD': 0x1e4fa8, 'RS-RS': 0xb3121b, 'S2K-AP': 0xe8e4d8, 'SWIFT-S': 0xf2c40f,
  '80-Supra': 0xd8d8d8, 'Z-32': 0x9a1b1f, 'WRX-IMP': 0x1d3f9a, 'EVO-IX': 0xeaeaea, 'R34-GTR': 0x3a4f9e,
  'RX7-FD': 0xd8c000, 'RX7-FC': 0xeaeaea, 'NSX-NA1': 0xc8102e, 'NSX-NA2': 0xe8e4d8, 'R32-GTR': 0x2b2d33, 'R33-GTR': 0x4a3f7a,
  'R35-GTR': 0x8a8f96, '180-SX': 0xeaeaea, 'R30-RS': 0xb3121b, 'EK9-CTR': 0xf1f0e8, 'AE86-LV': 0xeaeaea,
  'E30-325': 0xb3121b, 'CAYMAN-S': 0xc9cdd2, 'M3-E46': 0x2b4f8f, 'MEGANE-RS': 0xf2c40f, 'GT3-997': 0xeaeaea, 'GOLF-GTI': 0xc8102e, 'GOLF-R': 0x1f4fbf,
};

export const PLAYER = { name: '黒碕カケル', car: '86-GR', color: 0xd9dde3 };
