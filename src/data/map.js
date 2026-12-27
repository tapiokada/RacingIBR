import HARUNA_DATA from './haruna.js';
// 西池袋ミニチュアマップ
// 添付のGoogleマップ画像（経由地座標・画面上の経路）から主要道路の折れ点を緯度経度で起こしたもの。
// MAP_SCALE倍に縮小した「ミニチュア版」の街として扱う（道幅・車両は実寸）。

export const MAP_SCALE = 0.7;
const LAT0 = 35.734, LON0 = 139.704;
const M_LAT = 110950, M_LON = 90360; // 緯度35.73°付近の1度あたりメートル

// x: 東(+) / z: 南(+)
export function geo(lat, lon) {
  return { x: (lon - LON0) * M_LON * MAP_SCALE, z: (LAT0 - lat) * M_LAT * MAP_SCALE };
}

const N = {
  // 山手通り
  Y0: [35.72805, 139.69688], Y_RK: [35.73065, 139.6983], Y_KN: [35.733132, 139.699497],
  Y2: [35.73521, 139.7006], Y3: [35.73938, 139.70538], KUMANO: [35.74139, 139.70675],
  // 川越街道
  K1: [35.74012, 139.70841], AXIA: [35.7386, 139.71061], K3: [35.73843, 139.71165], K4: [35.7381, 139.7126],
  // 劇場通り
  G1: [35.73714, 139.70997], G2: [35.73446, 139.70942], G3: [35.73215, 139.7088],
  BUKURO: [35.73162, 139.70846], GOSA: [35.73125, 139.70826], W_SW: [35.73082, 139.70804], G5: [35.72835, 139.70666],
  // 都道441号
  R441_1: [35.72924, 139.70354], R441_2: [35.72865, 139.70042], S441: [35.72776, 139.70826], EDIT: [35.72744, 139.70931],
  // 立教通り
  R1: [35.73037, 139.69903], R2: [35.73043, 139.70004], R3: [35.73074, 139.70236], R4: [35.73112, 139.70507],
  TIPTOP: [35.73116, 139.70546], RK_E: [35.73175, 139.70713],
  // 要町通り
  QB: [35.73186, 139.70663], Q1: [35.73212, 139.70584], Q2: [35.73253, 139.70499], NIKKEN: [35.73284, 139.7039],
  Q3: [35.73291, 139.70329], Q4: [35.73288, 139.70081], YUBIN: [35.73305, 139.69987],
  // 西口（池袋WGP）
  EPOS: [35.73066, 139.70882], W_S2: [35.73065, 139.70935], W_A: [35.73092, 139.70969], W_B: [35.73151, 139.71002],
  W_C: [35.73126, 139.71028], HOSEI: [35.73121, 139.71084], W_E1: [35.73155, 139.71112], W_E2: [35.73163, 139.71096],
  KUREYON: [35.73268, 139.71085], W_N: [35.73262, 139.70952], MIYAKE: [35.73161, 139.70947], W_S1: [35.73068, 139.7084],
  // 東側（北池袋方面）
  E_EN: [35.7362, 139.7116], E1: [35.73407, 139.71155], S_MID: [35.73007, 139.70935],
  // --- 街のみ（コースには使わない） ---
  // 都道441号の曲がりを細かく（添付画像のトレース）
  T441_A: [35.72912, 139.70501], T441_B: [35.72902, 139.70198], T441_C: [35.72827, 139.69858],
  // 池袋駅西口ロータリー
  // 八角形（角を落としたロータリー。車が回れる半径を確保）
  RT_W: [35.73007, 139.70975], RT_A0: [35.73024, 139.70975], RT_A1: [35.7304, 139.70994], RT_B0: [35.7304, 139.71016], RT_B1: [35.73024, 139.71035],
  RT_C0: [35.72981, 139.71035], RT_C1: [35.72965, 139.71016], RT_D0: [35.72965, 139.70994], RT_D1: [35.72981, 139.70975],
  // 西一番街（路地。西口通りの途中に接続）
  NI_S: [35.73124, 139.71054], NI_N: [35.73267, 139.71054],
  // 施設（実際の位置に合わせて道路から引き込み）
  DQ_E: [35.74036, 139.7081], DQ_P: [35.74074, 139.7081], // 量販店（架空名：ナイトバザール。川越街道の北側）
  GS_E: [35.73775, 139.71163], GS_P: [35.73775, 139.71207], // GS（架空名：フクロウ石油。川越街道と文化通りの角）
  // 東池袋エリアへの出口
  K5: [35.73797, 139.71305], EDIT_OUT: [35.72731, 139.70975],

  // ===== 東池袋エリア =====（添付の「東池袋エリア」「東池袋ロングコース」画像からトレース）
  // 春日通り（国道254号）。GATE_K は池袋大橋の東側
  GATE_K: [35.73395, 139.7142], GK_OUT: [35.73395, 139.7136], V0: [35.73397, 139.716], J1: [35.73346, 139.71686],
  KG1: [35.73244, 139.71893], EG_E: [35.73079, 139.72176], KG2: [35.72913, 139.72459], J2: [35.72568, 139.73025],
  // 大塚の南北の道
  SN1: [35.72392, 139.73101], ES_E: [35.72277, 139.73137], J3: [35.72162, 139.73173],
  // 不忍通り（護国寺方面）
  SB1: [35.721, 139.72938], SB2: [35.72056, 139.7272], J4: [35.71959, 139.72503],
  // 首都高5号の下の道（都道435号）
  T435_1: [35.72021, 139.72394], HELLO: [35.72201, 139.72313], T435_2: [35.72392, 139.72252],
  J5: [35.72602, 139.71908], J6: [35.72736, 139.71686], S60E: [35.73037, 139.71682], N1: [35.73129, 139.7168],
  // 明治通り（池袋駅東口）
  MJ_OUT: [35.726, 139.7124], MJ_S: [35.72653, 139.7123], MJ_1: [35.7286, 139.71186], GR0: [35.7296, 139.71222],
  MJ_2: [35.73036, 139.71258], MJ_3: [35.73153, 139.71252], MJ_4: [35.7329, 139.71339],
  // サンシャイン60通り
  // サンシャイン60通り（東口→ENEへ折れて首都高下の道を越え、サンシャインシティ西側へ）
  S60P2: [35.73009, 139.7141], S60P3: [35.72999, 139.71472], S60M: [35.72987, 139.71538], S60B: [35.73013, 139.71624],
  // 東口ストリートコース（添付画像：東池袋1丁目の路地）
  MJX: [35.73163, 139.71325], CK0: [35.73203, 139.7141], CK1: [35.73175, 139.71421],
  CK4: [35.73167, 139.71474], CK5: [35.73236, 139.7161], CK6: [35.7307, 139.71612], CK7: [35.73069, 139.71535],
  // サンシャインシティ外周（添付画像：東池袋駅〜コミティア〜東池袋4丁目）
  GB1: [35.7265, 139.7183], SC_O: [35.72769, 139.71842], SC_P: [35.72794, 139.71865], SC_A: [35.72837, 139.71899],
  SC_B: [35.7293, 139.71722], SC_C: [35.72982, 139.71766], SC_W: [35.7304, 139.71762], SC_D: [35.73051, 139.71761],
  SC_E: [35.7307, 139.7183], SC_F: [35.73007, 139.7195], SC_G: [35.72963, 139.72032], SC_H: [35.73048, 139.72104],
  SC_I: [35.73095, 139.72148], SC_K: [35.73022, 139.72274], SC_L: [35.72801, 139.72075], // SC_I・SC_K は春日通り上
  SC_M: [35.72726, 139.72013],
  // 都電沿いの道（南池袋）
  MS1: [35.7255, 139.71382], HOSHINO: [35.72461, 139.71535], MS2: [35.7243, 139.71812], MS3: [35.72361, 139.72139],
  // 東池袋の施設
  EG_P: [35.73109, 139.72202], ES_P: [35.72277, 139.73184],
};

// 西口のランドマーク配置（緯度経度の矩形 [南, 西, 北, 東]）
export const LANDMARKS = {
  dept: [35.7283, 139.7106, 35.7307, 139.7121], // 東部デパート（池袋駅西口）
  park: [35.7295, 139.7085, 35.7304, 139.7092], // 西口公園
  theatre: [35.7288, 139.7076, 35.72975, 139.7084], // 池袋芸術劇場
  plaza: [35.7290, 139.70845, 35.73055, 139.7106], // 西口駅前の開けた空間（ビルを建てない）
  // --- 東池袋 ---
  seibu: [35.7283, 139.7106, 35.7306, 139.7115], // 西部デパート（池袋駅東口の駅ビル・架空名）
  parco: [35.7307, 139.7106, 35.7316, 139.7115], // パルクス（東口北側の商業ビル・架空名）
  // サンライズシティ（サンシャインシティ風・架空名）は外周道路の内側に配置（eastSide.js）
  eplaza: [35.72975, 139.7115, 35.73045, 139.7121], // 東口駅前（ビルを建てない）
};

export const NODES = Object.fromEntries(Object.entries(N).map(([k, [la, lo]]) => [k, geo(la, lo)]));
// 首都高5号 北池袋入口（池袋本町・川越街道の上り＝都心方向の左側から上がる）。FREE RUN のみ
{
  const A = NODES.K1, B = NODES.AXIA, len = Math.hypot(B.x - A.x, B.z - A.z);
  const dx = (B.x - A.x) / len, dz = (B.z - A.z) / len, lx = dz, lz = -dx; // 進行方向（南東）の左＝北東
  NODES.HI_A = { x: A.x + dx * len * 0.3 + lx * 9, z: A.z + dz * len * 0.3 + lz * 9 };
  NODES.HI_B = { x: A.x + dx * len * 0.68 + lx * 15, z: A.z + dz * len * 0.68 + lz * 15 };
}

// レースコース用の道路幅（v0.1から変更しない。コース形状はこの値とノード列で決まる）
const RACE_ROADS = [
  { name: '山手通り', width: 16, nodes: ['Y0', 'Y_RK', 'Y_KN', 'Y2', 'Y3', 'KUMANO'] },
  { name: '川越街道', width: 14, nodes: ['KUMANO', 'K1', 'AXIA', 'K3', 'K4'] },
  { name: '劇場通り', width: 12, nodes: ['AXIA', 'G1', 'G2', 'G3', 'BUKURO', 'GOSA', 'W_SW', 'G5'] },
  { name: '都道441号', width: 12, nodes: ['Y0', 'R441_2', 'R441_1', 'G5', 'S441', 'EDIT'] },
  { name: '立教通り', width: 9, nodes: ['Y_RK', 'R1', 'R2', 'R3', 'R4', 'TIPTOP', 'RK_E', 'GOSA'] },
  { name: '要町通り', width: 11, nodes: ['Y_KN', 'YUBIN', 'Q4', 'Q3', 'NIKKEN', 'Q2', 'Q1', 'QB', 'RK_E'] },
  { name: '西口通り', width: 9, nodes: ['EPOS', 'W_S2', 'W_A', 'W_B', 'W_C', 'HOSEI', 'W_E1', 'W_E2', 'KUREYON', 'W_N', 'MIYAKE', 'BUKURO'] },
  { name: '西口公園通り', width: 9, nodes: ['W_SW', 'W_S1', 'EPOS'] },
  { name: '文化通り', width: 10, nodes: ['K3', 'E_EN', 'E1', 'KUREYON'] },
  { name: '南口通り', width: 10, nodes: ['W_S2', 'S_MID', 'EDIT'] },
];

// 街（Story／FREE RUN タウン）の道路。車線構成は実際の道路を参考にした推定値。
// lanes: 片側車線数（0=中央線なしの一方通行・路地）/ laneW: 車線幅 / median: 中央分離帯幅
// shoulder: 路肩幅 / smooth: 折れ点をなめらかな曲線にする / ai: 街流しAIが走るか
export const WEST_ROADS = [
  { name: '山手通り', lanes: 2, laneW: 3.25, median: 2.0, shoulder: 0.5, nodes: ['Y0', 'Y_RK', 'Y_KN', 'Y2', 'Y3', 'KUMANO'] },
  { name: '川越街道', lanes: 2, laneW: 3.25, median: 3.0, shoulder: 0.5, highway: true, nodes: ['KUMANO', 'K1', 'AXIA', 'K3', 'K4'] },
  { name: '劇場通り', lanes: 2, laneW: 3.0, median: 0, shoulder: 0.5, smooth: true, nodes: ['AXIA', 'G1', 'G2', 'G3', 'BUKURO', 'GOSA', 'W_SW', 'G5'] },
  { name: '都道441号', lanes: 1, laneW: 3.25, median: 0, shoulder: 2.75, smooth: true, nodes: ['Y0', 'T441_C', 'R441_2', 'T441_B', 'R441_1', 'T441_A', 'G5', 'S441', 'EDIT'] },
  { name: '立教通り', lanes: 1, laneW: 3.0, median: 0, shoulder: 1.5, smooth: true, nodes: ['Y_RK', 'R1', 'R2', 'R3', 'R4', 'TIPTOP', 'RK_E', 'GOSA'] },
  { name: '要町通り', lanes: 1, laneW: 3.25, median: 0, shoulder: 2.25, smooth: true, nodes: ['Y_KN', 'YUBIN', 'Q4', 'Q3', 'NIKKEN', 'Q2', 'Q1', 'QB', 'RK_E'] },
  { name: '西口通り', lanes: 1, laneW: 3.0, median: 0, shoulder: 1.5, nodes: ['EPOS', 'W_S2', 'W_A', 'W_B', 'W_C', 'HOSEI', 'W_E1', 'W_E2', 'KUREYON', 'W_N', 'MIYAKE', 'BUKURO'] },
  { name: '西口公園通り', lanes: 1, laneW: 3.0, median: 0, shoulder: 1.5, nodes: ['W_SW', 'W_S1', 'EPOS'] },
  { name: '文化通り', lanes: 1, laneW: 3.0, median: 0, shoulder: 2.0, nodes: ['K3', 'E_EN', 'E1', 'KUREYON'] },
  { name: '南口通り', lanes: 1, laneW: 3.0, median: 0, shoulder: 2.0, nodes: ['W_S2', 'S_MID', 'EDIT'] },
  { name: 'ロータリー入口', lanes: 1, laneW: 3.5, median: 0, shoulder: 1.0, nodes: ['S_MID', 'RT_W'] },
  // ロータリーは時計回りの一方通行（ノード順）
  { name: '西口ロータリー', lanes: 0, laneW: 9.0, median: 0, shoulder: 0.5, oneway: true, nodes: ['RT_W', 'RT_A0', 'RT_A1', 'RT_B0', 'RT_B1', 'RT_C0', 'RT_C1', 'RT_D0', 'RT_D1', 'RT_W'] },
  { name: '西一番街', lanes: 0, laneW: 5.0, median: 0, shoulder: 0.5, ai: false, alley: true, nodes: ['NI_S', 'NI_N'] },
  // 施設への引き込み・エリア出口（街流しAIは入らない）
  { name: 'ナイトバザール駐車場', lanes: 0, laneW: 8.0, median: 0, shoulder: 0.5, ai: false, nodes: ['DQ_E', 'DQ_P'] },
  { name: 'フクロウ石油入口', lanes: 0, laneW: 8.0, median: 0, shoulder: 0.5, ai: false, nodes: ['GS_E', 'GS_P'] },
  { name: '首都高5号 北池袋入口', lanes: 0, laneW: 6.0, median: 0, shoulder: 0.5, ai: false, gate: true, nodes: ['HI_A', 'HI_B'] },
  { name: '川越街道（東池袋方面）', lanes: 2, laneW: 3.25, median: 0, shoulder: 0.5, ai: false, gate: true, nodes: ['K4', 'K5'] },
  { name: 'メトロポリタン通り（東池袋方面）', lanes: 1, laneW: 3.25, median: 0, shoulder: 1.5, ai: false, gate: true, nodes: ['EDIT', 'EDIT_OUT'] },
];

export const EAST_ROADS = [
  { name: '春日通り', lanes: 2, laneW: 3.25, median: 1.5, shoulder: 0.5, nodes: ['GATE_K', 'V0', 'J1', 'KG1', 'SC_I', 'EG_E', 'SC_K', 'KG2', 'J2'] },
  { name: '明治通り', lanes: 2, laneW: 3.0, median: 0, shoulder: 1.0, smooth: true, nodes: ['MJ_S', 'MJ_1', 'GR0', 'MJ_2', 'MJ_3', 'MJ_4', 'V0'] },
  { name: '首都高下の道（都道435号）', lanes: 2, laneW: 3.25, median: 3.0, shoulder: 0.5, highway: true, nodes: ['J4', 'T435_1', 'HELLO', 'T435_2', 'J5'] },
  { name: '首都高下の道（北）', lanes: 2, laneW: 3.25, median: 3.0, shoulder: 0.5, nodes: ['J6', 'S60E', 'N1', 'J1'] },
  { name: '不忍通り', lanes: 2, laneW: 3.0, median: 0, shoulder: 0.5, smooth: true, nodes: ['J3', 'SB1', 'SB2', 'J4'] },
  { name: '大塚の通り', lanes: 1, laneW: 3.25, median: 0, shoulder: 1.5, nodes: ['J2', 'SN1', 'ES_E', 'J3'] },
  { name: 'グリーン大通り', lanes: 2, laneW: 3.25, median: 4.0, shoulder: 0.5, green: true, nodes: ['GR0', 'J6', 'GB1', 'J5'] },
  { name: 'サンシャイン60通り', lanes: 1, laneW: 3.0, median: 0, shoulder: 1.5, neon: true, nodes: ['MJ_2', 'S60P2', 'S60P3', 'S60M', 'S60B', 'S60E', 'SC_W'] },
  { name: '特別区道41-50', lanes: 1, laneW: 3.0, median: 0, shoulder: 1.0, nodes: ['MJ_3', 'MJX', 'CK0', 'CK1', 'S60P2'] },
  { name: '東池袋一丁目の路地', lanes: 1, laneW: 3.0, median: 0, shoulder: 1.0, nodes: ['S60P3', 'CK4', 'CK5', 'CK6', 'CK7', 'S60M'] },
  { name: 'サンライズシティ外周', lanes: 1, laneW: 3.25, median: 0, shoulder: 1.5, nodes: ['GB1', 'SC_O', 'SC_P', 'SC_A', 'SC_B', 'SC_C', 'SC_W', 'SC_D', 'SC_E', 'SC_F', 'SC_G', 'SC_H', 'SC_I'] },
  { name: 'サンライズシティ外周（東）', lanes: 1, laneW: 3.25, median: 0, shoulder: 1.5, nodes: ['SC_K', 'SC_L', 'SC_M', 'J5'] },
  { name: '都電沿いの道（南池袋）', lanes: 1, laneW: 3.0, median: 0, shoulder: 1.6, smooth: true, nodes: ['MJ_S', 'MS1', 'HOSHINO', 'MS2', 'MS3', 'T435_2'] },
  { name: 'サービスステーション入口', lanes: 0, laneW: 8.0, median: 0, shoulder: 0.5, ai: false, nodes: ['EG_E', 'EG_P'] },
  { name: 'ショップ駐車場', lanes: 0, laneW: 8.0, median: 0, shoulder: 0.5, ai: false, nodes: ['ES_E', 'ES_P'] },
  { name: '春日通り（西池袋方面）', lanes: 2, laneW: 3.25, median: 0, shoulder: 0.5, ai: false, gate: true, nodes: ['GATE_K', 'GK_OUT'] },
  { name: '明治通り（西池袋方面）', lanes: 2, laneW: 3.0, median: 0, shoulder: 1.0, ai: false, gate: true, nodes: ['MJ_S', 'MJ_OUT'] },
];
for (const r of [...WEST_ROADS, ...EAST_ROADS]) {
  r.width = r.lanes > 0 ? r.lanes * 2 * r.laneW + r.median + r.shoulder * 2 : r.laneW + r.shoulder * 2;
  if (r.ai === undefined) r.ai = true;
}
WEST_ROADS.forEach((r) => (r.area = 'west'));
EAST_ROADS.forEach((r) => (r.area = 'east'));
// 互換用（西池袋）
export const ROADS = WEST_ROADS;
// 東池袋のコース幅は作成時の街の道路幅で固定
for (const r of EAST_ROADS) if (!r.gate && r.ai) RACE_ROADS.push({ name: r.name, width: r.width, nodes: [...r.nodes] });


// 施設（node = 引き込み道路の奥。from = 道路側のノード）
export const WEST_POIS = [
  { id: 'shop', type: 'shop', name: 'ナイトバザール 北池袋店（チューニングショップ）', short: 'TUNE SHOP', node: 'DQ_P', from: 'DQ_E', offset: [0, 0] },
  { id: 'gs', type: 'gs', name: 'フクロウ石油 セルフ池袋SS（セーブポイント）', short: 'GS / SAVE', node: 'GS_P', from: 'GS_E', offset: [0, 0] },
];
export const EAST_POIS = [
  { id: 'shop_e', type: 'shop', name: '大塚モータース（チューニングショップ・架空）', short: 'TUNE SHOP', node: 'ES_P', from: 'ES_E', offset: [0, 0] },
  { id: 'gs_e', type: 'gs', name: '東池袋サービスステーション（セーブポイント・架空）', short: 'GS / SAVE', node: 'EG_P', from: 'EG_E', offset: [0, 0] },
];
export const POIS = WEST_POIS;

// コース（ノード列のループ。先頭ノードがスタート/フィニッシュ）
export const COURSES = [
  {
    id: 'speedway', name: '西池袋スピードウェイ', laps: 1, radius: 22,
    nodes: ['Y_RK', 'Y_KN', 'Y2', 'Y3', 'KUMANO', 'K1', 'AXIA', 'G1', 'G2', 'G3', 'BUKURO', 'GOSA', 'W_SW', 'G5', 'R441_1', 'R441_2', 'Y0'],
    desc: '山手通り・川越街道・劇場通り・441号を周回する高速コース',
  },
  {
    id: 'wgp', name: '池袋WGP', laps: 3, radius: 7,
    start: ['KUREYON', 'W_N', 0.5], // スタート：前後がまっすぐで、2台が並べる所
    nodes: ['EPOS', 'W_S2', 'W_A', 'W_B', 'W_C', 'HOSEI', 'W_E1', 'W_E2', 'KUREYON', 'W_N', 'MIYAKE', 'BUKURO', 'GOSA', 'W_SW', 'W_S1'],
    desc: '池袋駅西口の狭い路地を駆け抜けるテクニカルコース',
  },
  {
    id: 'rikkyo', name: '立教通りサーキット', laps: 2, radius: 12,
    nodes: ['R3', 'R4', 'TIPTOP', 'RK_E', 'QB', 'Q1', 'Q2', 'NIKKEN', 'Q3', 'Q4', 'YUBIN', 'Y_KN', 'Y_RK', 'R1', 'R2'],
    desc: '立教通りと要町通りを結ぶ、ヘアピンが名物の中速コース',
  },
  // ===== 東池袋 =====
  {
    id: 'higashi', area: 'east', name: '東池袋ロングコース', laps: 1, radius: 18,
    nodes: ['KG2', 'J2', 'SN1', 'ES_E', 'J3', 'SB1', 'SB2', 'J4', 'T435_1', 'HELLO', 'T435_2', 'J5', 'GB1', 'J6', 'S60E', 'N1', 'J1', 'KG1', 'SC_I', 'EG_E', 'SC_K'],
    desc: '春日通り・大塚・不忍通り・首都高下を巡る東池袋の高速ロングコース',
  },
  {
    id: 'sunshine', area: 'east', name: 'サンライズサーキット', laps: 2, radius: 9,
    start: ['J6', 'GR0', 0.42], // スタート：前後がまっすぐで、2台が並べる所
    nodes: ['S60B', 'S60E', 'J6', 'GR0', 'MJ_2', 'S60P2', 'S60P3', 'S60M'],
    desc: 'サンシャイン60通り・首都高下・グリーン大通り・東口の明治通りを回るショートコース',
  },
  {
    id: 'minami', area: 'east', name: '南池袋ループ', laps: 2, radius: 12,
    nodes: ['MS2', 'MS3', 'T435_2', 'J5', 'GB1', 'J6', 'GR0', 'MJ_1', 'MJ_S', 'MS1', 'HOSHINO'],
    desc: '都電沿いの道から首都高下、グリーン大通り、明治通りを巡る中速コース',
  },
  {
    id: 'higashiguchi', area: 'east', name: '東口ストリートコース', laps: 1, radius: 7,
    start: ['J6', 'GR0', 0.62], // スタート：前後がまっすぐで、2台が並べる所
    nodes: ['CK1', 'S60P2', 'S60P3', 'CK4', 'CK5', 'CK6', 'CK7', 'S60M', 'S60B', 'S60E', 'J6', 'GR0', 'MJ_2', 'MJ_3', 'MJX', 'CK0'],
    desc: '東池袋一丁目の路地とサンシャイン60通り・首都高下・グリーン大通りを巡るテクニカルコース',
  },
  {
    id: 'scround', area: 'east', name: 'サンライズシティ外周', laps: 2, radius: 10,
    nodes: ['SC_L', 'SC_M', 'J5', 'GB1', 'SC_O', 'SC_P', 'SC_A', 'SC_B', 'SC_C', 'SC_W', 'SC_D', 'SC_E', 'SC_F', 'SC_G', 'SC_H', 'SC_I', 'EG_E', 'SC_K'],
    desc: '東池袋駅からサンライズシティをぐるりと一周する中速コース',
  },
];
for (const c of COURSES) c.area ||= 'west';

// 順走/逆走を含めたレイアウト（西6・東6）
export const LAYOUTS = COURSES.flatMap((c) => [
  { key: `${c.id}_f`, course: c, area: c.area, reverse: false, name: `${c.name}（順走）`, base: c.id, baseName: c.name, dirName: '順走' },
  { key: `${c.id}_r`, course: c, area: c.area, reverse: true, name: `${c.name}（逆走）`, base: c.id, baseName: c.name, dirName: '逆走' },
]);

// 榛名山の峠コース（3セクター＋フルコース × 下り/上り ＝ 8レイアウト）
// touge: 道路データ上の距離 from〜to（下り方向）。split は touge.js で確定させる
export const TOUGE_COURSES = [
  { id: 'haruna_full', area: 'haruna', name: '榛名山 フルコース', laps: 1, touge: { part: 'full' }, desc: 'ゆうすげ入口〜伊香保温泉石段街。約9km・標高差約440mの峠を一気に駆け抜ける' },
  { id: 'haruna_s1', area: 'haruna', name: '榛名山 セクター1（高原区間）', laps: 1, touge: { part: 1 }, desc: 'ゆうすげ入口から峠の頂上を越え、高原を下る中高速区間' },
  { id: 'haruna_s2', area: 'haruna', name: '榛名山 セクター2（中腹ヘアピン区間）', laps: 1, touge: { part: 2 }, desc: 'ヘアピンと複合コーナーが連続する中腹の区間' },
  { id: 'haruna_s3', area: 'haruna', name: '榛名山 セクター3（伊香保区間）', laps: 1, touge: { part: 3 }, desc: '伊香保温泉街へ向かう下りの区間。終盤は勾配がきつい' },
];
export const TOUGE_LAYOUTS = TOUGE_COURSES.flatMap((c) => [
  { key: `${c.id}_d`, course: c, area: 'haruna', reverse: false, dir: 'down', name: `${c.name}（下り）`, base: c.id, baseName: c.name, dirName: '下り' },
  { key: `${c.id}_u`, course: c, area: 'haruna', reverse: true, dir: 'up', name: `${c.name}（上り）`, base: c.id, baseName: c.name, dirName: '上り' },
]);
COURSES.push(...TOUGE_COURSES);
LAYOUTS.push(...TOUGE_LAYOUTS);

// つくば山麓サーキット（実在の筑波サーキット TC2000 を国土地理院データから再現。施設名は架空）
// 走行は時計回りのみ。セクター境界は src/physics/circuit.js で決める
export const CIRCUIT_COURSES = [
  { id: 'tsukuba', area: 'tsukuba', name: 'つくば山麓サーキット 2000コース', laps: 3, circuit: 'tsukuba', fee: 25000, desc: '茨城県下妻市の常設サーキット（実在コースの実寸・実標高）。1・2コーナー、S字、2つのヘアピン、長いバックストレートを持つテクニカルコース' },
  { id: 'suzuka', area: 'suzuka', name: '鈴鹿丘陵サーキット 国際レーシングコース', laps: 2, circuit: 'suzuka', fee: 50000, desc: '三重県鈴鹿市の国際サーキット（実在コースの実寸・実標高）。立体交差の8の字レイアウト、S字・デグナー・ヘアピン・スプーン・130R・シケイン' },
  { id: 'fuji', area: 'fuji', name: '富士山麓サーキット レーシングコース', laps: 2, circuit: 'fuji', fee: 45000, desc: '静岡県小山町の国際サーキット（実在コースの実寸・実標高）。約1.5kmのホームストレートと、上りの続くテクニカルな最終セクター' },
  { id: 'sodegaura', area: 'sodegaura', name: '袖ヶ浦の森サーキット レーシングコース', laps: 3, circuit: 'sodegaura', fee: 25000, desc: '千葉県袖ケ浦市の森に囲まれた常設サーキット（実在コースの実寸・実標高）。約400mのホームストレートから外周を回り、池のあるインフィールドへ。2つのヘアピンと上り下りが続くテクニカルコース（約2.4km・高低差約14m）' },
  { id: 'motegi', area: 'motegi', name: '茂木高原サーキット ロードコース', laps: 2, circuit: 'motegi', fee: 40000, desc: '栃木県茂木町の山あいの国際サーキット（実在コースの実寸・実標高）。オーバルと共用のホームストレートから、インフィールドの2つのヘアピン、オーバルの下をくぐってS字・V字・ヘアピンへ上り、長いダウンヒルストレートを下って90度コーナー・ビクトリーコーナーへ。ブレーキに厳しいストップ＆ゴー（約4.8km・高低差約30m）' },
  { id: 'sugo', area: 'sugo', name: '菅生丘陵サーキット 国際レーシングコース', laps: 2, circuit: 'sugo', fee: 35000, desc: '宮城県村田町の丘陵地の国際サーキット（実在コースの実寸・実標高）。ホームストレートから1・2コーナーを下り、4コーナーの谷から SPコーナーの頂上へ上り、長い下りのバックストレートを馬の背コーナーへ。最終コーナーから急な上り坂でホームストレートへ戻る（約3.6km・高低差約70m）' },
];
// 首都高速 都心環状線（C1）：PRACTICE（タイムアタック・フリーラン）のみ。外回り・内回りはそれぞれ一方通行（逆走なし）
CIRCUIT_COURSES.push(
  { id: 'c1_outer', area: 'c1', name: '都心環状線 C1 外回り', laps: 1, circuit: 'c1_outer', practiceOnly: true, base: 'c1', baseName: '都心環状線 C1', dirName: '外回り', desc: '首都高速 都心環状線の外回り（時計回り・約13.8km）。江戸橋JCT付近から1周。高架・銀座の掘割・霞が関などのトンネルが続く（国土地理院データによる実寸・実標高）' },
  { id: 'c1_inner', area: 'c1', name: '都心環状線 C1 内回り', laps: 1, circuit: 'c1_inner', practiceOnly: true, base: 'c1', baseName: '都心環状線 C1', dirName: '内回り', desc: '首都高速 都心環状線の内回り（反時計回り・約13.7km）。江戸橋JCT付近から1周（国土地理院データによる実寸・実標高）' },
);
// 首都高 新環状（1号羽田線・K1横羽線・B湾岸線・9号深川線を C1 でつないだ1周）：PRACTICE のみ。一方通行
CIRCUIT_COURSES.push(
  { id: 'shinkan_cw', area: 'shinkan', name: '首都高 新環状 横羽線→湾岸線', laps: 1, circuit: 'shinkan_cw', practiceOnly: true, base: 'shinkan', baseName: '首都高 新環状', dirName: '1号羽田線・横羽線下り → 湾岸線（東京方面）', desc: '浜崎橋JCTから1号羽田線・K1横羽線を下って横浜へ。金港JCT・本牧JCTから B湾岸線で横浜ベイブリッジ・鶴見つばさ橋・東京港トンネルを抜け、辰巳JCTから9号深川線・箱崎を通って江戸橋JCT、C1外回りで浜崎橋JCTへ戻る1周（約77km。国土地理院データによる実寸・実標高）' },
  { id: 'shinkan_ccw', area: 'shinkan', name: '首都高 新環状 湾岸線→横羽線', laps: 1, circuit: 'shinkan_ccw', practiceOnly: true, base: 'shinkan', baseName: '首都高 新環状', dirName: '9号深川線・湾岸線（横浜方面）→ 横羽線上り', desc: '江戸橋JCTから9号深川線・辰巳JCTを経て B湾岸線を横浜方面へ。東京港トンネル・鶴見つばさ橋・横浜ベイブリッジから本牧JCT・金港JCTで K1横羽線・1号羽田線を上り、浜崎橋JCT、C1内回りで江戸橋JCTへ戻る1周（約78km）' },
);
// ニュルブルクリンク（ドイツ・ニュルブルク）：PRACTICE（タイムアタック・フリーラン）。OpenStreetMap ＋ AWS Terrain Tiles による実寸・実標高
CIRCUIT_COURSES.push(
  { id: 'nring_ns', area: 'nring_ns', baseName: '北コース', name: 'ニュルブルクリンク 北コース', laps: 1, circuit: 'nring_ns', practiceOnly: true, desc: 'ドイツ・アイフェル山地の森の中を走る旧コース（ノルトシュライフェ。実寸・実標高。約20.8km・高低差約290m・最大勾配約18%）。T13 から1周。フルークプラッツ、アデナウアー・フォルスト、カルッセル、ブリュンヒェン、デッティンガー・ヘーエ' },
  { id: 'nring_24h', area: 'nring_24h', baseName: '24時間耐久コース', name: 'ニュルブルクリンク 24時間耐久コース', laps: 1, circuit: 'nring_24h', practiceOnly: true, desc: '24時間レースのコース（約25.4km）。GP コース（奥のアリーナ区間を通らない24時間レース用の短縮版）と北コースをつなぐ。GP のピットストレートから1周' },
  { id: 'nring_24ha', area: 'nring_24ha', baseName: '24時間耐久コース（アリーナ経由）', name: 'ニュルブルクリンク 24時間耐久コース（アリーナ経由）', laps: 1, circuit: 'nring_24ha', practiceOnly: true, desc: 'GP コースの奥のアリーナ区間を通る形で北コースとつなぐ長いレイアウト（約25.8km）。GP のピットストレートから1周' },
  { id: 'nring_gp', area: 'nring_gp', baseName: 'GPコース', name: 'ニュルブルクリンク GPコース', laps: 2, circuit: 'nring_gp', practiceOnly: true, desc: 'F1 も走った近代的な GP コース単体（約5.1km）。1コーナーの S字、アリーナ区間、ヘアピン、高速の下りから上り返して最後のシケインへ' },
);
// 尼崎タウン（JR尼崎駅北口〜潮江〜上坂部・塚口・次屋）：PRACTICE（タイムアタック・フリーラン）。順走・逆走
// 線形は Googleマップのスクリーンショットのコース線を国土地理院の道路中心線に位置合わせしたもの（実寸）
const AMA_COURSES = [
  ['shioe_short', 'SHIOE ショート', 3, 'JR尼崎駅北口のロータリーから、尼崎セントラル病院のまわりの路地を巡るテクニカルコース（約1.4km）'],
  ['shioe_hs', 'SHIOE ハイスピード', 2, '潮江の広い通りを大きく回る高速コース。駅前の通りと北の幹線を結ぶ（約2.4km）'],
  ['shioe_circuit', 'SHIOE CIRCUIT', 2, '卸売市場・福知山線沿いから潮江公園（タコの滑り台が見える低速S字）、病院、駅前の大通りを巡る（約3.4km）'],
  ['shioe_long', 'SHIOE LONG', 2, '久々知の北の通りから潮江中央市場の構内の通りを南へ抜け、JR神戸線沿いを東へ。潮江の細い通りから、タコの滑り台がある潮江公園の土の広場を通って北へ戻る（約3.6km）'],
  ['sakabe', 'SAKABE CIRCUIT', 1, '塚口の跨線橋から名神高速沿いの跨線橋へ、下坂部・潮江・次屋・若王寺を巡り、近松公園の脇を抜けて戻る約6.5kmのロングコース（2つの跨線橋）'],
];
// 最初のコースは手描きの線から作ったため実際の道路からずれていた。実測の道路網の上で作り直したものだけ TIME ATTACK に出す
const AMA_TA_ENABLED = new Set(['shioe_short', 'shioe_long', 'sakabe']);
for (const [id, name, laps, desc] of AMA_COURSES) if (AMA_TA_ENABLED.has(id)) for (const d of ['f', 'r']) {
  CIRCUIT_COURSES.push({ id: `ama_${id}_${d}`, area: 'amagasaki', name: `${name}（${d === 'f' ? '順走' : '逆走'}）`, laps, circuit: `ama_${id}_${d}`, practiceOnly: true, desc, base: `ama_${id}`, baseName: name, dirName: d === 'f' ? '順走' : '逆走', amaBattle: true });
}
// 南横浜（本牧・みなとみらい・新港・関内）：PRACTICE（タイムアタック）。順走・逆走。FREE RUN（全道路）でも同じ道を走れる
// 線形は Googleマップのスクリーンショットのコース線を国土地理院の道路中心線に位置合わせし、道路網の上でたどったもの（tools/yokohama/courses.json）
const YK_COURSES = [
  ['honmoku', '本牧ホームコース', 3, '本牧の海側の広い直線を北西へ、小港の丘の下を回って本牧ふ頭の方へ戻り、ヘアピンから首都高の高架沿いの細い道を南へ駆け下りる（約2.9km）'],
  ['gp', '横浜GPコース', 2, '馬車道から万国橋通りを北へ、汽車道を桜木町へ抜け、みなとみらいの大通りを北東へ。運河沿いを大観覧車の脇へ下り、新港の交差点で U ターン、海岸通の先から本町通りを通って馬車道へ戻る市街地コース（約3.9km）'],
  // 以下はストーリーの公道バトル用（池袋と同じスタンディングスタート）にも使う。本牧ホームコースも含めて、パッシングした場所に一番近いコースで走る
  ['yamashita', '山下ふ頭・山下公園コース', 2, '山下公園通りの並木道を南東へ、山下ふ頭をぐるりと回り、中華街の北の本町通りを戻る（約3.5km）'],
  ['motomachi', '中華街・元町・山手コース', 2, '中華街の路地を抜けて川を渡り、元町通りから丘への坂を上って山手本通りを西へ、坂を下って中華街へ戻る高低差のあるコース（約3.3km）'],
  ['shinyama', '新山下コース', 3, '運河沿いの新山下の通りから倉庫街の外周を回る中高速コース（約2.0km）'],
  ['futo', '本牧ふ頭コース', 2, 'ふ頭の大通りの長い直線を北東へ、ふ頭の先端をぐるりと回って岸壁沿いを戻り、倉庫の間の直角コーナーを抜ける（約2.7km）'],
  ['mm', 'みなとみらいコース', 2, 'けやき通りを北東へ、国際大通りからいちょう通りを南西へ戻り、みなとみらい大通りを桜木町の方へ下る（約2.3km）'],
];
// 公道バトルに使うコース（横浜GPコースは TIME ATTACK だけ）
export const YK_BATTLE_COURSES = ['honmoku', 'yamashita', 'motomachi', 'shinyama', 'futo', 'mm'];
for (const [id, name, laps, desc] of YK_COURSES) for (const d of ['f', 'r']) {
  CIRCUIT_COURSES.push({ id: `yk_${id}_${d}`, area: 'yokohama', name: `${name}（${d === 'f' ? '順走' : '逆走'}）`, laps, circuit: `yk_${id}_${d}`, practiceOnly: true, desc, base: `yk_${id}`, baseName: name, dirName: d === 'f' ? '順走' : '逆走', ykBattle: YK_BATTLE_COURSES.includes(id) });
}
export const CIRCUIT_LAYOUTS = CIRCUIT_COURSES.map((c) => ({ key: c.id === 'tsukuba' ? 'tsukuba_2000' : c.practiceOnly ? c.id : `${c.id}_gp`, course: c, area: c.area, reverse: false, name: c.name, base: c.base || c.id, baseName: c.baseName || c.name, dirName: c.dirName || null }));
COURSES.push(...CIRCUIT_COURSES);
LAYOUTS.push(...CIRCUIT_LAYOUTS);
// ストーリー（走行会・サーキットレース）で使うサーキット（C1 などの PRACTICE 専用は除く）
export const STORY_CIRCUIT_LAYOUTS = CIRCUIT_LAYOUTS.filter((L) => !L.course.practiceOnly);
// ストーリーのサーキットレース・走行会で走れるコース：実在のサーキット ＋ ニュルブルクリンク（GP・24時間耐久）・横浜GPコース・SAKABE CIRCUIT（順走）
// short：メニューに出す短い名前、fee：走行会の参加費
export const STORY_EXTRA_RACE = {
  nring_gp: { short: 'ニュル GP', fee: 55000 },
  nring_24h: { short: 'ニュル 24時間', fee: 90000 },
  yk_gp_f: { short: '横浜GP', fee: 30000 },
  ama_sakabe_f: { short: 'SAKABE', fee: 25000 },
};
export const STORY_RACE_LAYOUTS = [...STORY_CIRCUIT_LAYOUTS, ...Object.keys(STORY_EXTRA_RACE).map((k) => CIRCUIT_LAYOUTS.find((L) => L.key === k)).filter(Boolean)];
export const raceShortName = (L) => STORY_EXTRA_RACE[L.key]?.short || L.course.name.replace(/ .*$/, '');
export const trackdayFee = (L) => STORY_EXTRA_RACE[L.key]?.fee ?? L.course.fee;

export function roadWidthBetween(a, b) {
  for (const r of RACE_ROADS) {
    for (let i = 0; i < r.nodes.length - 1; i++) {
      if ((r.nodes[i] === a && r.nodes[i + 1] === b) || (r.nodes[i] === b && r.nodes[i + 1] === a)) return r.width;
    }
  }
  return 10;
}

// 主人公の初期位置（GS前の文化通り、北向き）
export const START_SPOT = { node: 'GS_E', heading: Math.PI };

// エリア定義
export const AREAS = {
  west: {
    id: 'west', name: '西池袋', roads: WEST_ROADS, pois: WEST_POIS,
    start: { node: 'GS_E', heading: Math.PI, back: 16 },
    gates: [
      // 首都高（FREE RUN のみ。ストーリーでは看板を出さず、入っても何も起きない）
      { node: 'HI_B', from: 'HI_A', to: 'shuto5', label: '首都高5号 北池袋入口', freeOnly: true },
      { node: 'K5', from: 'K4', to: 'east', label: '東池袋エリア', arrive: { node: 'GATE_K', toward: 'V0' } },
      { node: 'EDIT_OUT', from: 'EDIT', to: 'east', label: '東池袋エリア', arrive: { node: 'MJ_S', toward: 'MJ_1' } },
    ],
  },
  east: {
    id: 'east', name: '東池袋', roads: EAST_ROADS, pois: EAST_POIS,
    start: { node: 'EG_E', heading: 0, back: 0, toward: 'KG1' },
    gates: [
      { node: 'GK_OUT', from: 'GATE_K', to: 'west', label: '西池袋エリア', arrive: { node: 'K4', toward: 'K3' } },
      { node: 'MJ_OUT', from: 'MJ_S', to: 'west', label: '西池袋エリア', arrive: { node: 'EDIT', toward: 'S441' } },
    ],
  },
};

// ===== 榛名山（県道33号 渋川松井田線：ゆうすげ入口〜伊香保温泉石段街）=====
// 座標は実寸（メートル）。標高は src/physics/touge.js の路面データを使う。
export const HARUNA_UNLOCK_WINS = 10; // 榛名山エリアが解放される勝利数
export const SHUTO_UNLOCK_WINS = 12; // 首都高（西池袋の北池袋入口）が解放される勝利数
const HR_STEP = 5; // データ2m間隔 → ノード10m間隔
const HR_RAW = HARUNA_DATA.road;
const HR_IDS = [];
for (let i = 0; i < HR_RAW.length; i += HR_STEP) {
  const id = `HR${HR_IDS.length}`;
  NODES[id] = { x: HR_RAW[i][0], z: HR_RAW[i][1] };
  HR_IDS.push(id);
}
if ((HR_RAW.length - 1) % HR_STEP) { const id = `HR${HR_IDS.length}`; const p = HR_RAW[HR_RAW.length - 1]; NODES[id] = { x: p[0], z: p[1] }; HR_IDS.push(id); }
// 道路脇の施設（駐車場への引き込み）。side: 下り方向に対して +1=右 / -1=左
function hrSpur(nodeIdx, side, len, idE, idP) {
  const a = NODES[HR_IDS[nodeIdx - 1]], b = NODES[HR_IDS[nodeIdx + 1]], c = NODES[HR_IDS[nodeIdx]];
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
  const rx = -dz / l, rz = dx / l;
  NODES[idE] = { x: c.x + rx * side * 2, z: c.z + rz * side * 2 };
  NODES[idP] = { x: c.x + rx * side * (4 + len), z: c.z + rz * side * (4 + len) };
  return HR_IDS[nodeIdx];
}
const HR_GS_ON = hrSpur(6, -1, 16, 'HR_GS_E', 'HR_GS_P');
const HR_SHOP_ON = hrSpur(HR_IDS.length - 12, 1, 16, 'HR_SH_E', 'HR_SH_P');
export const HARUNA_ROADS = [
  { name: '県道33号 渋川松井田線（榛名山）', lanes: 1, laneW: 3.0, median: 0, shoulder: 1.0, smooth: true, touge: true, nodes: HR_IDS },
  { name: '湖畔サービスステーション入口', lanes: 0, laneW: 8.0, median: 0, shoulder: 0.5, ai: false, nodes: [HR_GS_ON, 'HR_GS_E', 'HR_GS_P'] },
  { name: '伊香保モータース駐車場', lanes: 0, laneW: 8.0, median: 0, shoulder: 0.5, ai: false, nodes: [HR_SHOP_ON, 'HR_SH_E', 'HR_SH_P'] },
];
for (const r of HARUNA_ROADS) {
  r.width = r.lanes > 0 ? r.lanes * 2 * r.laneW + r.median + r.shoulder * 2 : r.laneW + r.shoulder * 2;
  if (r.ai === undefined) r.ai = true;
  r.area = 'haruna';
}
export const HARUNA_POIS = [
  { id: 'gs_h', type: 'gs', name: '榛名湖畔サービスステーション（セーブポイント・架空）', short: 'GS / SAVE', node: 'HR_GS_P', from: 'HR_GS_E', offset: [0, 0] },
  { id: 'shop_h', type: 'shop', name: '伊香保モータース（チューニングショップ・架空）', short: 'TUNE SHOP', node: 'HR_SH_P', from: 'HR_SH_E', offset: [0, 0] },
];
AREAS.haruna = {
  id: 'haruna', name: '榛名山', roads: HARUNA_ROADS, pois: HARUNA_POIS, touge: true,
  start: { node: HR_IDS[9], toward: HR_IDS[10], back: 0 },
  // エリア切り替えで選べる開始地点（峠の両端）
  starts: [
    { id: 'top', name: 'ゆうすげ入口側（榛名湖・山頂寄り。下りスタート）', start: { node: HR_IDS[9], toward: HR_IDS[10], back: 0 } },
    { id: 'bottom', name: '伊香保温泉 石段街側（ふもと。上りスタート）', start: { node: HR_IDS[HR_IDS.length - 10], toward: HR_IDS[HR_IDS.length - 11], back: 0 } },
  ],
  gates: [],
  unlockWins: HARUNA_UNLOCK_WINS,
};
// 道路データ上の距離（下り方向）でのコース区間。区間境界は touge.js で直線的な地点に決める
const HR_LEN = (() => { let a = 0; for (let i = 1; i < HR_RAW.length; i++) a += Math.hypot(HR_RAW[i][0] - HR_RAW[i - 1][0], HR_RAW[i][1] - HR_RAW[i - 1][1]); return a; })();
export const HARUNA_LENGTH = HR_LEN;

// サーキット（街のエリア移動には出さない。走行会・PRACTICEから）
AREAS.tsukuba = { id: 'tsukuba', name: 'つくば山麓サーキット', roads: [], pois: [], circuit: 'tsukuba', hidden: true, start: null, gates: [] };
AREAS.suzuka = { id: 'suzuka', name: '鈴鹿丘陵サーキット', roads: [], pois: [], circuit: 'suzuka', hidden: true, start: null, gates: [] };
AREAS.c1 = { id: 'c1', name: '首都高 都心環状線', roads: [], pois: [], circuit: 'c1_outer', highway: true, worldKey: 'shuto', hidden: true, start: null, gates: [] };
// 首都高速5号池袋線（北池袋〜竹橋JCT）：西池袋の FREE RUN の高速入口から。C1 と同じシーンを使う
AREAS.shinkan = { id: 'shinkan', name: '首都高 新環状', roads: [], pois: [], circuit: 'shinkan_cw', highway: true, worldKey: 'shuto', hidden: true, start: null, gates: [] };
AREAS.shuto5 = { id: 'shuto5', name: '首都高 5号池袋線', roads: [], pois: [], circuit: 'c1_outer', highway: true, worldKey: 'shuto', hidden: true, start: null, gates: [] };
AREAS.amagasaki = { id: 'amagasaki', name: '尼崎', roads: [], pois: [], amagasaki: true, hidden: true, start: null, gates: [] };
// 南横浜（山下・元町・山手・新山下・本牧）：新環状の新山下出入口とつながる
AREAS.yokohama = { id: 'yokohama', name: '南横浜', roads: [], pois: [], yokohama: true, hidden: true, start: null, gates: [] };
AREAS.fuji = { id: 'fuji', name: '富士山麓サーキット', roads: [], pois: [], circuit: 'fuji', hidden: true, start: null, gates: [] };
AREAS.sugo = { id: 'sugo', name: '菅生丘陵サーキット', roads: [], pois: [], circuit: 'sugo', hidden: true, start: null, gates: [] };
AREAS.motegi = { id: 'motegi', name: '茂木高原サーキット', roads: [], pois: [], circuit: 'motegi', hidden: true, start: null, gates: [] };
AREAS.sodegaura = { id: 'sodegaura', name: '袖ヶ浦の森サーキット', roads: [], pois: [], circuit: 'sodegaura', hidden: true, start: null, gates: [] };
// ニュルブルクリンク：レイアウトごとにコース脇（ガードレール・縁石・森）が違うので、エリア（シーン）もレイアウトごと
for (const [id, name] of [['nring_ns', '北コース'], ['nring_24h', '24時間耐久コース'], ['nring_24ha', '24時間耐久コース（アリーナ経由）'], ['nring_gp', 'GPコース']]) {
  AREAS[id] = { id, name: `ニュルブルクリンク ${name}`, group: 'nring', roads: [], pois: [], circuit: id, hidden: true, start: null, gates: [] };
}

// PRACTICE のコース選択：エリア → レイアウト → 向き（順走・逆走など）。town：FREE RUN でそのエリアの全道路を走れる
export const PRACTICE_GROUPS = [
  { id: 'west', name: '西池袋', town: 'west', sub: '池袋駅西口・立教通り・要町通り（街のコース）' },
  { id: 'east', name: '東池袋', town: 'east', sub: '池袋駅東口・サンシャイン60通り・春日通り（街のコース）' },
  { id: 'haruna', name: '榛名山', town: 'haruna', sub: '県道33号の峠道（約9km・標高差約440m）' },
  { id: 'amagasaki', name: '尼崎', town: 'amagasaki', sub: 'JR尼崎駅北口〜潮江〜上坂部・塚口（国土地理院の実測データ）' },
  { id: 'yokohama', name: '南横浜', town: 'yokohama', sub: '山下・元町・山手・本牧・みなとみらい・新港・関内（国土地理院の実測データ。新山下から首都高 新環状へ）' },
  { id: 'c1', name: '首都高 都心環状線', sub: 'C1 外回り・内回り（FREE RUN は5号池袋線・竹橋JCTへも行ける）' },
  { id: 'shinkan', name: '首都高 新環状', sub: '1号羽田線・K1横羽線・B湾岸線・9号深川線（浜崎橋JCT・江戸橋JCTで C1 とつながる。大黒PA あり）' },
  { id: 'tsukuba', name: 'つくば山麓サーキット', sub: '茨城県下妻市' },
  { id: 'suzuka', name: '鈴鹿丘陵サーキット', sub: '三重県鈴鹿市' },
  { id: 'fuji', name: '富士山麓サーキット', sub: '静岡県小山町' },
  { id: 'sodegaura', name: '袖ヶ浦の森サーキット', sub: '千葉県袖ケ浦市' },
  { id: 'motegi', name: '茂木高原サーキット', sub: '栃木県茂木町' },
  { id: 'sugo', name: '菅生丘陵サーキット', sub: '宮城県村田町' },
  { id: 'nring', name: 'ニュルブルクリンク', sub: 'ドイツ・アイフェル山地。北コース・24時間耐久コース・GPコース' },
];
export function groupOfLayout(L) { const a = areaOfLayout(L); return AREAS[a].group || a; }

export const ALL_ROADS = [...WEST_ROADS, ...EAST_ROADS, ...HARUNA_ROADS];
export function areaOfLayout(L) { return L.area || L.course?.area || 'west'; }

// 街の道路で a-b を結ぶもの
export function townRoadBetween(a, b) {
  for (const r of ALL_ROADS) {
    for (let i = 0; i < r.nodes.length - 1; i++) {
      if ((r.nodes[i] === a && r.nodes[i + 1] === b) || (r.nodes[i] === b && r.nodes[i + 1] === a)) return r;
    }
  }
  return null;
}

// 左側車線の中心までのオフセット（道路中心から）
export function laneOffset(r) {
  if (!r || r.lanes === 0) return 0;
  return r.median / 2 + r.laneW * (r.lanes - 0.5);
}

// 道路の折れ線（smoothならセントリペタル Catmull-Rom で約6m間隔に補間。ノードは必ず通る）
export function roadPolyline(r) {
  const P = r.nodes.map((id) => NODES[id]);
  if (!r.smooth || P.length < 3) return P.map((p) => ({ x: p.x, z: p.z }));
  const out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    const d = (a, b) => Math.max(1e-3, Math.sqrt(Math.hypot(b.x - a.x, b.z - a.z)));
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    const len = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    const m = Math.max(1, Math.ceil(len / 6));
    for (let k = 0; k < m; k++) {
      const t = t1 + ((t2 - t1) * k) / m;
      const L = (a, b, ta, tb) => ({ x: (a.x * (tb - t) + b.x * (t - ta)) / (tb - ta), z: (a.z * (tb - t) + b.z * (t - ta)) / (tb - ta) });
      const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
      const B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3);
      out.push(L(B1, B2, t1, t2));
    }
  }
  const last = P[P.length - 1];
  out.push({ x: last.x, z: last.z });
  return out;
}

// ノードaからノードbへ向く方位（heading）
export function headingTo(a, b) {
  const A = NODES[a], B = NODES[b];
  return Math.atan2(B.x - A.x, B.z - A.z);
}

// 道路上の左側車線に置く位置 { x, z, h }
export function laneSpot(node, toward, back = 0, heading = null) {
  const n = NODES[node];
  const h = heading != null ? heading : headingTo(node, toward);
  const f0 = Math.sin(h), f1 = Math.cos(h);
  const r = toward ? townRoadBetween(node, toward) : null;
  const o = r ? laneOffset(r) : 0;
  // 左 = (cos h, -sin h)
  return { x: n.x - f0 * back + Math.cos(h) * o, z: n.z - f1 * back - Math.sin(h) * o, h };
}

// 首都高5号 北池袋出口から川越街道（熊野町方面・左車線）に出る位置
export function shutoExitSpot() { return { ...laneSpot('AXIA', 'K1', -45), area: 'west' }; }

// エリアの開始位置
export function areaStart(area, startId = null) {
  const st = (startId && AREAS[area].starts?.find((x) => x.id === startId)?.start) || AREAS[area].start;
  if (st.toward) return { ...laneSpot(st.node, st.toward, st.back || 0), area };
  const n = NODES[st.node];
  const f0 = Math.sin(st.heading), f1 = Math.cos(st.heading);
  return { x: n.x - f0 * (st.back || 0) - 2.5 * Math.cos(st.heading), z: n.z - f1 * (st.back || 0) + 2.5 * Math.sin(st.heading), h: st.heading, area };
}

// ゲートを抜けた先の到着位置
export function arriveSpot(gate) {
  return { ...laneSpot(gate.arrive.node, gate.arrive.toward, -6), area: gate.to };
}
