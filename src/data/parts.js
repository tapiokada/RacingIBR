// チューニングパーツ カタログ（v0.1）
// 10カテゴリ。同機能のパーツは車種を問わず流用可能（エンジン載せ替え含む）。
// エンジンの torque はターボ等の過給なし状態(NA相当)のトルクカーブ [rpm, N·m]。
// 純正ターボ車は「純正装着ターボ × 純正インタークーラー」で公表値になるよう逆算している。

export const CATEGORIES = [
  { id: 'engine', name: 'エンジン', required: true },
  { id: 'boreup', name: 'ボアアップ', required: false },
  { id: 'engtune', name: 'エンジンチューン', required: false },
  { id: 'piston', name: 'ピストン・ローター', required: false },
  { id: 'ecu', name: 'ECU（コンピューター）', required: false },
  { id: 'muffler', name: 'マフラー', required: true },
  { id: 'intercooler', name: 'インタークーラー', required: false },
  { id: 'turbo', name: 'ターボ', required: false },
  { id: 'tire', name: 'タイヤ', required: true },
  { id: 'suspension', name: 'サスペンション', required: true },
  { id: 'brake', name: 'ブレーキ', required: true },
  { id: 'transmission', name: 'トランスミッション', required: true },
  { id: 'aero', name: 'エアロ', required: false },
  { id: 'lightweight', name: '軽量化', required: false },
  { id: 'wheel', name: 'ホイール', required: true },
  { id: 'tirewidth', name: 'タイヤ幅', required: true },
];

export const CATEGORY_NAME = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.name]));

const P = (o) => o;

export const PARTS = [
  // ---------------- エンジン ----------------
  P({
    id: 'eng_f4_24', cat: 'engine', name: 'F4型2400cc（水平対向）', rank: 2, price: null, weight: 0,
    desc: '86-GR純正。低重心の水平対向4気筒NA。235PS/7000rpm 250N·m/3700rpm',
    layout: '水平対向4気筒', displacement: 2387, cylinders: 4, idle: 800, redline: 7500, limiter: 7600, inertia: 0.16,
    torque: [[800, 150], [1500, 175], [2500, 212], [3000, 232], [3700, 250], [4500, 238], [5500, 240], [6500, 244], [7000, 236], [7500, 214], [7800, 190]],
  }),
  P({
    id: 'eng_f4_20t', cat: 'engine', name: 'F4T型2000cc（水平対向・過給前提）', rank: 3, price: null, weight: 8,
    desc: 'WRX-IMP（GRB型）純正。ツインスクロールターボ前提の水平対向4気筒。純正タービンで308PS/6400rpm・422N·m/4400rpm',
    layout: '水平対向4気筒', displacement: 1994, cylinders: 4, idle: 850, redline: 8000, limiter: 8100, inertia: 0.17,
    torque: [[800, 110], [1500, 140], [2000, 160], [3000, 195], [4000, 222], [4400, 228], [5000, 214], [5500, 200], [6000, 193], [6400, 193], [7000, 172], [8000, 138], [8300, 120]],
  }),
  P({
    id: 'eng_s4_15', cat: 'engine', name: 'S4型1500cc（直列）', rank: 1, price: null, weight: -15,
    desc: 'RS-RS純正。軽量な直列4気筒NA。132PS/7000rpm 152N·m/4500rpm',
    layout: '直列4気筒', displacement: 1496, cylinders: 4, idle: 750, redline: 7500, limiter: 7600, inertia: 0.11,
    torque: [[750, 100], [1500, 118], [2000, 128], [3000, 140], [4500, 152], [5500, 148], [6500, 140], [7000, 132], [7500, 118], [7800, 100]],
  }),
  P({
    id: 'eng_s4_14t', cat: 'engine', name: 'S4T型1400cc（直列・過給前提）', rank: 1, price: null, weight: -18,
    desc: 'SWIFT-S純正。小排気量直噴ターボ前提。純正タービンで140PS/230N·m',
    layout: '直列4気筒', displacement: 1371, cylinders: 4, idle: 750, redline: 6200, limiter: 6300, inertia: 0.10,
    torque: [[750, 85], [1500, 112], [2000, 128], [2500, 137], [3500, 137], [4500, 129], [5500, 118], [6200, 106], [6500, 95]],
  }),
  P({
    id: 'eng_s6_30', cat: 'engine', name: 'S6T型3000cc（直列6気筒）', rank: 4, price: null, weight: 45,
    desc: '80-Supra純正。頑丈な直列6気筒。純正シーケンシャルで280PS/451N·m',
    layout: '直列6気筒', displacement: 2997, cylinders: 6, idle: 700, redline: 6800, limiter: 6900, inertia: 0.24,
    torque: [[700, 150], [1500, 200], [2000, 220], [3000, 245], [3600, 250], [4500, 232], [5600, 194], [6500, 166], [7000, 148]],
  }),
  P({
    id: 'eng_v6_30', cat: 'engine', name: 'V6型3000cc（V型）', rank: 4, price: null, weight: 30,
    desc: '高回転型V6自然吸気。太いトルクと伸び。280PS/6800rpm 300N·m/4800rpm',
    layout: 'V型6気筒', displacement: 2987, cylinders: 6, idle: 750, redline: 7400, limiter: 7500, inertia: 0.21,
    torque: [[750, 180], [1500, 215], [2500, 260], [4000, 290], [4800, 300], [6000, 295], [6800, 289], [7400, 258], [7700, 225]],
  }),
  P({
    id: 'eng_r2_13', cat: 'engine', name: 'R2型1300cc（ロータリー）', rank: 5, price: null, weight: -25,
    desc: '超軽量・超高回転ロータリー。250PS/8500rpm 216N·m/5500rpm',
    layout: '2ローター', displacement: 1308, cylinders: 3, idle: 900, redline: 9000, limiter: 9200, inertia: 0.09,
    torque: [[900, 110], [2000, 140], [3000, 168], [4500, 205], [5500, 216], [7000, 212], [8500, 207], [9000, 192], [9400, 170]],
  }),

  P({
    id: 'eng_s4_22', cat: 'engine', name: 'S4V型2200cc（直列・高回転）', rank: 4, price: null, weight: -10,
    desc: 'S2K-AP純正。9000rpm近くまで回る高回転型NA。242PS/7800rpm 221N·m/6500-7500rpm',
    layout: '直列4気筒', displacement: 2156, cylinders: 4, idle: 800, redline: 8000, limiter: 8200, inertia: 0.11,
    torque: [[800, 140], [1500, 165], [3000, 190], [4500, 202], [5500, 205], [5900, 200], [6500, 221], [7500, 221], [7800, 218], [8200, 200], [8500, 170]],
  }),
  P({
    id: 'eng_s4_20t_evo', cat: 'engine', name: 'S4T型2000cc（直列・ツインスクロール過給前提）', rank: 4, price: null, weight: 5,
    desc: 'EVO-IX純正。低回転から太いトルクの直列4気筒ターボ前提。純正タービンで280PS/400N·m',
    layout: '直列4気筒', displacement: 1997, cylinders: 4, idle: 850, redline: 7000, limiter: 7200, inertia: 0.15,
    torque: [[800, 150], [1050, 179], [1300, 207], [1550, 236], [1800, 237], [2050, 220], [2300, 209], [2550, 217], [2800, 229], [3050, 238], [3550, 236], [4050, 235], [4550, 236], [5050, 236], [5550, 231], [6050, 225], [6550, 218], [7050, 206], [7300, 197]],
  }),
  P({
    id: 'eng_v6_30t', cat: 'engine', name: 'V6T型3000cc（V型・ツインターボ前提）', rank: 4, price: null, weight: 40,
    desc: 'Z-32純正。V型6気筒ツインターボ前提。純正タービンで280PS/388N·m',
    layout: 'V型6気筒', displacement: 2960, cylinders: 6, idle: 700, redline: 7000, limiter: 7100, inertia: 0.22,
    torque: [[700, 150], [950, 169], [1200, 188], [1450, 206], [1700, 230], [1950, 255], [2200, 278], [2450, 301], [2700, 323], [2950, 336], [3200, 310], [3450, 272], [3700, 237], [3950, 209], [4200, 195], [4700, 189], [5200, 182], [5700, 172], [6200, 160], [6700, 147], [7200, 133]],
  }),
  P({
    id: 'eng_s6_26t', cat: 'engine', name: 'S6T型2600cc（直列6気筒・ツインターボ前提）', rank: 5, price: null, weight: 50,
    desc: 'R34-GTR純正。チューニング耐性の高い直列6気筒ツインターボ前提。純正タービンで280PS/392N·m',
    layout: '直列6気筒', displacement: 2568, cylinders: 6, idle: 800, redline: 8000, limiter: 8100, inertia: 0.2,
    torque: [[800, 140], [1050, 154], [1300, 169], [1550, 184], [1800, 204], [2050, 225], [2300, 247], [2550, 270], [2800, 292], [3050, 293], [3300, 265], [3550, 236], [3800, 215], [4050, 203], [4300, 197], [4800, 192], [5300, 185], [5800, 171], [6300, 158], [6800, 148], [7300, 138], [7800, 126], [8100, 118]],
  }),

  // ---- 首都高の新車種の純正エンジン（トルクは過給なし相当。純正ターボ×純正インタークーラーで公表値） ----
  P({
    id: 'eng_r2_13t', cat: 'engine', name: 'R2T型1300cc（ロータリー・シーケンシャルツイン前提）', rank: 5, price: null, weight: -20,
    desc: 'RX7-FD純正。軽量・高回転のロータリーターボ前提。純正シーケンシャルで280PS/314N·m',
    layout: '2ローター', displacement: 1308, cylinders: 3, idle: 850, redline: 8000, limiter: 8200, inertia: 0.1,
    torque: [[850,  95],  [1500,  115],  [2500,  140],  [3500,  160],  [4500,  172],  [5000,  175],  [6000,  177],  [6500,  174],  [7000,  164],  [8000,  140],  [8400,  124]],
  }),
  P({
    id: 'eng_r2_13t_fc', cat: 'engine', name: 'R2T型1300cc（ロータリー・シングルターボ前提）', rank: 4, price: null, weight: -18,
    desc: 'RX7-FC純正。ロータリーのシングルターボ前提。純正タービンで205PS/270N·m',
    layout: '2ローター', displacement: 1308, cylinders: 3, idle: 850, redline: 7500, limiter: 7700, inertia: 0.1,
    torque: [[850,  86],  [1500,  106],  [2500,  130],  [3500,  144],  [4500,  146],  [5500,  137],  [6500,  127],  [7000,  118],  [7500,  107],  [7900,  96]],
  }),
  P({
    id: 'eng_v6_30_nsx', cat: 'engine', name: 'V6V型3000cc（V型・可変バルブ）', rank: 5, price: null, weight: 20,
    desc: 'NSX-NA1純正。オールアルミ・チタンコンロッドの高回転型V6自然吸気。280PS/7300rpm 294N·m/5400rpm',
    layout: 'V型6気筒', displacement: 2977, cylinders: 6, idle: 800, redline: 8000, limiter: 8100, inertia: 0.17,
    torque: [[800, 190], [1500, 225], [2500, 250], [3500, 266], [4500, 280], [5400, 294], [6000, 287], [6800, 280], [7300, 273], [8000, 240], [8300, 220]],
  }),
  P({
    id: 'eng_v6_32_nsx', cat: 'engine', name: 'V6V型3200cc（V型・可変バルブ）', rank: 5, price: null, weight: 22,
    desc: 'NSX-NA2純正。排気量を3.2Lに拡大した高回転型V6自然吸気。280PS/7300rpm 304N·m/5300rpm',
    layout: 'V型6気筒', displacement: 3179, cylinders: 6, idle: 800, redline: 8000, limiter: 8100, inertia: 0.18,
    torque: [[800, 200], [1500, 235], [2500, 262], [3500, 280], [4500, 294], [5300, 304], [6000, 293], [6800, 282], [7300, 273], [8000, 236], [8300, 215]],
  }),
  P({
    id: 'eng_s6_26t_32', cat: 'engine', name: 'S6T型2600cc（直列6気筒・ツインターボ前提／初期型）', rank: 4, price: null, weight: 50,
    desc: 'R32-GTR純正。直列6気筒ツインターボ前提。純正タービンで280PS/353N·m',
    layout: '直列6気筒', displacement: 2568, cylinders: 6, idle: 800, redline: 8000, limiter: 8100, inertia: 0.2,
    torque: [[800,  117],  [1050,  129],  [1300,  140],  [1550,  153],  [1800,  169],  [2050,  185],  [2300,  203],  [2550,  222],  [2800,  239],  [3050,  241],  [3300,  225],  [3550,  205],  [3800,  191],  [4050,  183],  [4300,  178],  [4800,  175],  [5300,  176],  [5800,  170],  [6300,  157],  [6800,  146],  [7300,  136],  [7800,  123],  [8100,  115]],
  }),
  P({
    id: 'eng_s6_26t_33', cat: 'engine', name: 'S6T型2600cc（直列6気筒・ツインターボ前提／中期型）', rank: 4, price: null, weight: 50,
    desc: 'R33-GTR純正。直列6気筒ツインターボ前提。純正タービンで280PS/368N·m',
    layout: '直列6気筒', displacement: 2568, cylinders: 6, idle: 800, redline: 8000, limiter: 8100, inertia: 0.2,
    torque: [[800,  122],  [1050,  134],  [1300,  146],  [1550,  159],  [1800,  176],  [2050,  192],  [2300,  211],  [2550,  231],  [2800,  249],  [3050,  251],  [3300,  234],  [3550,  213],  [3800,  199],  [4050,  190],  [4300,  185],  [4800,  182],  [5300,  176],  [5800,  170],  [6300,  157],  [6800,  146],  [7300,  136],  [7800,  123],  [8100,  115]],
  }),
  P({
    id: 'eng_v6_38t', cat: 'engine', name: 'V6T型3800cc（V型・ツインターボ前提）', rank: 5, price: null, weight: 60,
    desc: 'R35-GTR純正。手組みの3.8L V6ツインターボ前提。純正タービンで480PS/588N·m（3200-5200rpm）',
    layout: 'V型6気筒', displacement: 3799, cylinders: 6, idle: 750, redline: 7000, limiter: 7100, inertia: 0.22,
    torque: [[800, 260], [1050, 289], [1300, 317], [1550, 347], [1800, 382], [2050, 390], [2300, 367], [2550, 338], [2800, 316], [3050, 311], [3550, 318], [4050, 318], [4550, 318], [5050, 318], [5550, 310], [6050, 305], [6550, 288], [7050, 263], [7100, 260]],
  }),
  P({
    id: 'eng_s4_20t_sr', cat: 'engine', name: 'S4T型2000cc（直列・シングルターボ前提／FR用）', rank: 3, price: null, weight: 0,
    desc: '180-SX純正。FR用の直列4気筒ターボ前提。純正タービンで205PS/275N·m',
    layout: '直列4気筒', displacement: 1998, cylinders: 4, idle: 800, redline: 7500, limiter: 7600, inertia: 0.14,
    torque: [[800, 110], [1050, 121], [1300, 131], [1550, 143], [1800, 155], [2050, 168], [2300, 180], [2550, 193], [2800, 194], [3050, 181], [3550, 152], [4050, 148], [4550, 147], [5050, 144], [5550, 137], [6050, 133], [6550, 125], [7050, 115], [7550, 103], [7600, 101]],
  }),
  P({
    id: 'eng_s4_20t_fj', cat: 'engine', name: 'S4T型2000cc（直列DOHC・ターボ前提／旧型）', rank: 2, price: null, weight: 5,
    desc: 'R30-RS純正。80年代のDOHC4バルブターボ前提。純正タービン＋インタークーラーで175PS/225N·m（ネット換算。グロス205PS）',
    layout: '直列4気筒', displacement: 1990, cylinders: 4, idle: 800, redline: 7000, limiter: 7100, inertia: 0.15,
    torque: [[800, 100], [1050, 109], [1300, 118], [1550, 127], [1800, 137], [2050, 146], [2300, 153], [2550, 160], [2800, 158], [3050, 146], [3550, 124], [4050, 117], [4550, 121], [5050, 120], [5550, 115], [6050, 112], [6550, 107], [7050, 98], [7100, 97]],
  }),
  P({
    id: 'eng_s4_16v', cat: 'engine', name: 'S4V型1600cc（直列・高回転・可変バルブ）', rank: 3, price: null, weight: -20,
    desc: 'EK9-CTR純正。リッター116PSの高回転型NA。185PS/8200rpm 160N·m/7500rpm',
    layout: '直列4気筒', displacement: 1595, cylinders: 4, idle: 900, redline: 8400, limiter: 8500, inertia: 0.1,
    torque: [[800, 92], [1500, 108], [2500, 124], [3500, 134], [4500, 140], [5300, 141], [5600, 139], [5900, 148], [6500, 155], [7500, 160], [8200, 158], [8500, 148], [9000, 130]],
  }),
  P({
    id: 'eng_s4_16', cat: 'engine', name: 'S4型1600cc（直列DOHC・旧型）', rank: 1, price: null, weight: -25,
    desc: 'AE86-LV純正。軽く回る1.6L DOHC。120PS/6600rpm 142N·m/5200rpm（ネット換算。グロス130PS）',
    layout: '直列4気筒', displacement: 1587, cylinders: 4, idle: 850, redline: 7600, limiter: 7700, inertia: 0.11,
    torque: [[800, 80], [1500, 100], [2500, 118], [3500, 130], [4500, 138], [5200, 142], [6000, 136], [6600, 128], [7200, 112], [7700, 98]],
  }),

  // ---- ドイツ車・欧州車（ニュルブルクリンク）----
  P({
    id: 'eng_s6_25_e30', cat: 'engine', name: 'S6型2500cc（直列6気筒・SOHC・旧型）', rank: 2, price: null, weight: 30,
    desc: 'E30-325純正。滑らかに回る直列6気筒SOHC自然吸気。171PS/5800rpm 222N·m/4300rpm',
    layout: '直列6気筒', displacement: 2494, cylinders: 6, idle: 750, redline: 6250, limiter: 6500, inertia: 0.2,
    torque: [[750, 150], [1500, 180], [2500, 204], [3500, 216], [4300, 222], [5000, 217], [5800, 207], [6250, 192], [6500, 178], [6800, 150]],
  }),
  P({
    id: 'eng_s14_24h', cat: 'engine', name: 'S14型2500cc 24時間レース仕様（直列4気筒DOHC）', rank: 5, price: null, weight: -40,
    desc: 'ルーカスの父がニュル24時間で走らせた E30 のエンジン（E30 M3 の4気筒を2.5Lに広げた耐久仕様。借り物）。320PS/8200rpm 285N·m/6500rpm',
    layout: '直列4気筒', displacement: 2467, cylinders: 4, idle: 1000, redline: 8500, limiter: 8700, inertia: 0.12,
    torque: [[900, 150], [2000, 180], [3000, 215], [4000, 245], [5000, 268], [6000, 282], [6500, 285], [7200, 282], [8200, 278], [8700, 258], [9000, 235]],
  }),
  P({
    id: 'eng_f6_34', cat: 'engine', name: 'F6型3400cc（水平対向6気筒）', rank: 4, price: null, weight: 25,
    desc: 'CAYMAN-S純正。ミッドシップに積む水平対向6気筒自然吸気。295PS/6250rpm 340N·m/4400-6000rpm',
    layout: '水平対向6気筒', displacement: 3387, cylinders: 6, idle: 800, redline: 7200, limiter: 7300, inertia: 0.18,
    torque: [[800, 200], [1500, 240], [2500, 285], [3500, 315], [4400, 340], [5200, 340], [6000, 338], [6250, 332], [6800, 300], [7200, 276], [7500, 250]],
  }),
  P({
    id: 'eng_s6_32_m3', cat: 'engine', name: 'S6V型3200cc（直列6気筒・高回転・可変バルブ）', rank: 5, price: null, weight: 40,
    desc: 'M3-E46純正。8000回転まで回る高回転型の直列6気筒自然吸気（個別スロットル）。343PS/7900rpm 365N·m/4900rpm',
    layout: '直列6気筒', displacement: 3246, cylinders: 6, idle: 850, redline: 8000, limiter: 8100, inertia: 0.18,
    torque: [[850, 220], [1500, 260], [2500, 300], [3500, 335], [4000, 350], [4900, 365], [5500, 360], [6500, 350], [7200, 330], [7900, 305], [8100, 292], [8400, 265]],
  }),
  P({
    id: 'eng_f6_36_gt3', cat: 'engine', name: 'F6V型3600cc（水平対向6気筒・ドライサンプ・高回転）', rank: 5, price: null, weight: 30,
    desc: 'GT3-997純正。レース用の血を引くドライサンプの水平対向6気筒自然吸気。415PS/7600rpm 405N·m/5500rpm',
    layout: '水平対向6気筒', displacement: 3600, cylinders: 6, idle: 900, redline: 8400, limiter: 8500, inertia: 0.17,
    torque: [[900, 240], [1500, 280], [2500, 320], [3500, 355], [4500, 385], [5500, 405], [6500, 400], [7200, 392], [7600, 383], [8000, 360], [8400, 338], [8700, 305]],
  }),
  // 過給前のトルク（tools/na_curve_de.mjs で純正タービン×純正インタークーラーの公表値から逆算）
  P({
    id: 'eng_s4_20t_rs', cat: 'engine', name: 'S4T型2000cc（直列・ツインスクロール過給前提／FF用）', rank: 3, price: null, weight: 5,
    desc: 'MEGANE-RS純正。ツインスクロールターボ前提の直列4気筒。純正タービンで275PS/5500rpm・360N·m/3000-5000rpm',
    layout: '直列4気筒', displacement: 1998, cylinders: 4, idle: 800, redline: 6500, limiter: 6600, inertia: 0.14,
    torque: [[800, 150], [1050, 168], [1300, 186], [1550, 205], [1800, 230], [2050, 256], [2300, 286], [2550, 314], [2800, 312], [3050, 286], [3550, 216], [4050, 195], [4550, 195], [5050, 194], [5550, 188], [6050, 175], [6550, 159], [6800, 149]],
  }),
  P({
    id: 'eng_s4_20t_gti', cat: 'engine', name: 'S4T型2000cc（直列・直噴ターボ前提／低回転型）', rank: 2, price: null, weight: 0,
    desc: 'GOLF-GTI純正。低回転から力が出る直噴ターボ前提の直列4気筒。純正タービンで220PS/4500-6200rpm・350N·m/1500-4400rpm',
    layout: '直列4気筒', displacement: 1984, cylinders: 4, idle: 750, redline: 6500, limiter: 6700, inertia: 0.13,
    torque: [[800, 200], [1050, 254], [1300, 307], [1550, 348], [1800, 305], [2050, 252], [2300, 217], [2550, 208], [2800, 208], [3050, 208], [3550, 208], [4050, 209], [4550, 210], [5050, 197], [5550, 186], [6050, 178], [6550, 166], [6800, 156]],
  }),
  P({
    id: 'eng_s4_20t_r', cat: 'engine', name: 'S4T型2000cc（直列・直噴ターボ前提／高出力型）', rank: 3, price: null, weight: 2,
    desc: 'GOLF-R純正。GTI と同系の直噴ターボ前提エンジンの強化版。純正タービンで280PS/5100-6500rpm・380N·m/1800-5100rpm',
    layout: '直列4気筒', displacement: 1984, cylinders: 4, idle: 750, redline: 6500, limiter: 6700, inertia: 0.13,
    torque: [[800, 200], [1050, 246], [1300, 293], [1550, 337], [1800, 331], [2050, 273], [2300, 236], [2550, 226], [2800, 226], [3050, 226], [3550, 226], [4050, 227], [4550, 235], [5050, 244], [5550, 237], [6050, 228], [6550, 217], [6800, 208]],
  }),

  // ---------------- ボアアップ ----------------
  P({ id: 'bore_1', cat: 'boreup', name: 'ボアアップキット Stage1', rank: 1, price: 120000, weight: 0, desc: '排気量+3%相当。全域トルク+4%', torqueMul: 1.04 }),
  P({ id: 'bore_2', cat: 'boreup', name: 'ボアアップキット Stage2', rank: 3, price: null, weight: 0, desc: '排気量+6%相当。全域トルク+8%', torqueMul: 1.08 }),
  P({ id: 'bore_3', cat: 'boreup', name: 'ボアアップキット Stage3', rank: 4, price: null, weight: 1, desc: '排気量+10%相当。全域トルク+12%、レブ-200rpm', torqueMul: 1.12, redlineDelta: -200 }),

  // ---------------- マフラー ----------------
  P({ id: 'muf_stock', cat: 'muffler', name: '純正マフラー', rank: 1, price: 10000, weight: 0, desc: '静かで低速トルク重視', low: 1.0, high: 1.0, loud: 0.0 }),
  P({ id: 'muf_sport', cat: 'muffler', name: 'スポーツマフラー', rank: 2, price: 80000, weight: -4, desc: '高回転トルク+4%', low: 1.01, high: 1.04, loud: 0.3 }),
  P({ id: 'muf_straight', cat: 'muffler', name: 'ストレートマフラー', rank: 3, price: null, weight: -7, desc: '低速-2% 高回転+7%。音量大', low: 0.98, high: 1.07, loud: 0.7 }),
  // レース用（レース仕様の 86 だけ。売っていない）
  P({ id: 'muf_race', cat: 'muffler', name: 'レース用エキゾースト', rank: 5, price: null, race: true, weight: -9, desc: '等長エキマニ＋ストレート。低速-3% 高回転+8%。音量最大', low: 0.97, high: 1.08, loud: 1.4 }),

  // ---------------- インタークーラー（過給機装着時のみ有効） ----------------
  P({ id: 'ic_stock', cat: 'intercooler', name: '純正インタークーラー', rank: 1, price: 30000, weight: 0, desc: '過給効率85%（未装着時70%）', eff: 0.85 }),
  P({ id: 'ic_large', cat: 'intercooler', name: '大容量インタークーラー', rank: 2, price: 140000, weight: 3, desc: '過給効率93%', eff: 0.93 }),
  P({ id: 'ic_front', cat: 'intercooler', name: '前置き大容量インタークーラー', rank: 4, price: null, weight: 6, desc: '過給効率100%', eff: 1.0 }),

  // ---------------- ターボ ----------------
  // boost: 最大過給圧[bar]、spool: 過給開始/最大rpm、fade: 高回転での低下(開始rpm,低下率/2000rpm)、lag: 応答時定数[s]
  P({ id: 'tb_small', cat: 'turbo', name: 'シングルタービン（小）', rank: 2, price: 220000, weight: 10, desc: 'レスポンス重視。低回転から過給', boost: 0.8, spool: [1500, 2500], fade: [4000, 0.35], lag: 0.25 }),
  P({ id: 'tb_mid', cat: 'turbo', name: 'シングルタービン（中）', rank: 3, price: null, weight: 12, desc: 'バランス型。中回転から力強く過給', boost: 1.0, spool: [2500, 4000], fade: [5500, 0.25], lag: 0.5 }),
  P({ id: 'tb_large', cat: 'turbo', name: 'シングルタービン（大）', rank: 4, price: null, weight: 15, desc: 'ドッカンターボ。高回転で爆発的パワー', boost: 1.4, spool: [3600, 5300], fade: [7000, 0.15], lag: 0.9 }),
  P({ id: 'tb_seq', cat: 'turbo', name: 'シーケンシャルツインターボ', rank: 4, price: null, weight: 20, desc: '2基を切替え。低回転から高回転まで途切れない', boost: 0.95, spool: [1800, 3200], fade: [5600, 0.15], lag: 0.3 }),
  P({ id: 'tb_twin', cat: 'turbo', name: 'パラレルツインターボ', rank: 4, price: null, weight: 18, desc: '高過給圧のツイン。中高回転型', boost: 1.15, spool: [2800, 4300], fade: [6500, 0.15], lag: 0.55 }),
  P({ id: 'tb_twin_lo', cat: 'turbo', name: 'パラレルツインターボ（低回転型）', rank: 5, price: null, weight: 22, desc: '小型2基を並列に。低回転から最大過給を保つ', boost: 1.0, spool: [1800, 3200], fade: [5600, 0.2], lag: 0.35 }),
  P({ id: 'tb_sc', cat: 'turbo', name: 'スーパーチャージャー', rank: 3, price: null, weight: 12, desc: '機械式過給。ラグ無しでリニア', boost: 0.6, spool: [1000, 3000], fade: [9000, 0], lag: 0.04 }),

  // ---------------- タイヤ ----------------
  // slide：滑りきったとき（ピークを大きく越えたとき）のグリップのピークに対する比（B15。vehicle.js の tireCurve）。
  // コンフォートは限界を越えてもなだらかに落ち、S タイヤは限界を越えると急に落ちる。レーシングタイヤは 0.8（0.75 にすると、ライセンスの IC-02 の
  // ローリングスタートの隊列で AI どうしが接触した。レースの集団で AI が滑ったあと立て直しにくくなるので、ストリートよりわずかに鋭いだけにした）（ストリートは slide を持たず、以前の共通の曲線のまま＝約 0.81）。
  // 車ごとの純正タイヤは data/cars.js の STOCK_TIRE
  P({ id: 'tire_comfort', cat: 'tire', name: 'コンフォートタイヤ', rank: 1, price: 40000, weight: 0, desc: 'グリップ0.93。限界を越えてもなだらか（古い車・実用車の純正）', mu: 0.93, peakAngle: 0.15, peakRatio: 0.12, slide: 0.87 }),
  P({ id: 'tire_street', cat: 'tire', name: 'ストリートスポーツタイヤ', rank: 1, price: 80000, weight: 0, desc: 'グリップ1.02（多くのスポーツカーの純正）', mu: 1.02, peakAngle: 0.13, peakRatio: 0.11 }), // slide なし：以前の共通の曲線（B 2.08・C 1.4。約 0.81）
  P({ id: 'tire_high', cat: 'tire', name: 'ハイグリップタイヤ', rank: 2, price: 160000, weight: 0, desc: 'グリップ1.12。限界を越えると少し急に落ちる', mu: 1.12, peakAngle: 0.115, peakRatio: 0.10, slide: 0.77 }),
  P({ id: 'tire_s', cat: 'tire', name: 'Sタイヤ（セミスリック）', rank: 4, price: null, weight: -2, desc: 'グリップ1.22。限界がシビア（越えると急に落ちる）', mu: 1.22, peakAngle: 0.10, peakRatio: 0.09, slide: 0.72 }),
  // レーシングタイヤ（スリック）：冷えているとグリップしない（蛇行して温める）。温まると非常に高いグリップ。温まった状態で走ると減っていき、最後はグリップしなくなる（GS・ピットで交換）
  // グリップは、レース用サスペンションの固定のグリップ倍率（以前 1.08）を 1.01 に下げた分（B15：キャンバー・車高は物理で効いているので二重に数えていた）を
  // タイヤに移したもの（×1.07。レース用の4点と組み合わせたときのグリップは以前と同じ）
  P({ id: 'tire_race_s', cat: 'tire', name: 'レーシングタイヤ ソフト', rank: 5, price: 260000, setPrice: 70000, weight: -3, desc: 'グリップ1.69（適温70〜95°C）。温まりやすいが減りが速い', mu: 1.69, peakAngle: 0.085, peakRatio: 0.08, slide: 0.8, race: 'soft' }),
  P({ id: 'tire_race_m', cat: 'tire', name: 'レーシングタイヤ ミディアム', rank: 5, price: 240000, setPrice: 60000, weight: -3, desc: 'グリップ1.60（適温80〜105°C）。グリップと持ちのバランス', mu: 1.605, peakAngle: 0.085, peakRatio: 0.08, slide: 0.8, race: 'medium' }),
  P({ id: 'tire_race_h', cat: 'tire', name: 'レーシングタイヤ ハード', rank: 5, price: 220000, setPrice: 50000, weight: -3, desc: 'グリップ1.54（適温88〜115°C）。温まりにくいが長持ち', mu: 1.54, peakAngle: 0.085, peakRatio: 0.08, slide: 0.8, race: 'hard' }),

  // ---------------- サスペンション ----------------
  P({ id: 'sus_stock', cat: 'suspension', name: '純正サスペンション', rank: 1, price: 30000, weight: 0, desc: '乗り心地重視', grip: 1.0, latG: 0, cgDrop: 0, tau: 0.12, rollFront: 0 }),
  P({ id: 'sus_street', cat: 'suspension', name: 'ストリート車高調', rank: 2, price: 150000, weight: -2, desc: '車高-20mm・キャンバー1.5°。グリップ約+3%、応答向上', grip: 1.0, latG: 0.027, cgDrop: 0.02, tau: 0.085, rollFront: 0 }),
  P({ id: 'sus_circuit', cat: 'suspension', name: 'サーキット車高調', rank: 4, price: null, weight: -3, desc: '車高-35mm・キャンバー2.5°。グリップ約+5%、鋭い応答', grip: 1.01, latG: 0.049, cgDrop: 0.035, tau: 0.06, rollFront: 0 }),
  // 車高調の grip：固定のグリップ倍率。車高・ばね・キャンバーの効き（ストリート約+2.6%・サーキット約+3.6%・レース用約+4%）は物理の計算で出るので、
  // 以前の倍率（1.015・1.03・1.08）は二重に数えていた（B15）。今はばね下が軽い・接地が安定する分の 0〜1% だけ
  // latG：純正サスペンションからの定常円の横G の伸び（grip の分も含む。tools/latg_fit.mjs の測り方で28車種を測った中央値。B15 #43 の車ごとの足回りのあと：ストリート +2.7%・サーキット +4.9%・レース用 +5.8%・フルカスタマイズ +5.1%。以前は +2.6・+4.7・+5.2・+4.7%）。
  //   物理では車高・キャンバーから出るので spec.mu には入らない。戦闘力（spec.js の ratingOf）にだけ使う
  // レース用：フルカスタマイズ車高調と同じく調整でき、初期値が低く硬い（def）。グリップ +1%（ばね下が軽く、接地が安定）
  P({ id: 'sus_race', cat: 'suspension', name: 'レース用サスペンション', rank: 5, price: null, race: true, weight: -5, desc: '車高-50mm・高いばねレート・レース用ダンパー・キャンバー3°。ロールが小さく応答が鋭い。調整可', grip: 1.01, latG: 0.058, cgDrop: 0.05, tau: 0.045, rollFront: -0.04, custom: true,
    def: { drop: 50, freqF: 3.3, freqR: 3.5, dampCF: 40, dampCR: 40, dampEF: 55, dampER: 55, camberF: 3.2, camberR: 2.4 } }),
  P({ id: 'sus_full', cat: 'suspension', name: 'フルカスタマイズ車高調', rank: 5, price: 680000, weight: -3, desc: '車高・固有振動数・スタビ・減衰・キャンバー・トーを自由に調整（ポーズメニューのセッティング）', grip: 1.01, latG: 0.051, cgDrop: 0.035, tau: 0.06, rollFront: -0.04, custom: true }),

  // ---------------- ブレーキ ----------------
  // ローターの温度（B15。vehicle.js の brakeT）：cap＝熱容量（ローターの大きさ）、cool＝冷え方（大径・ダクト）の純正に対する倍率。
  // pad：パッドの効き（摩擦の倍率）。cold＝冷えているとき（外気温）の効き、warm[°C]＝これより上で 100%、fade[°C]＝これより上で効きが落ち始め、
  // end[°C] で min まで落ちる（フェード）。純正は冷えていてもよく効くが熱に弱い。レース用は冷えていると効かないが熱に強い
  P({ id: 'brk_stock', cat: 'brake', name: '純正ブレーキ', rank: 1, price: 20000, weight: 0, desc: '制動力100%。冷えていてもよく効くが、熱に弱い（約400°Cからフェード）', torque: 1.0, cap: 1.0, cool: 1.0, pad: { cold: 1.0, warm: 80, fade: 400, end: 650, min: 0.6 } }),
  P({ id: 'brk_pad', cat: 'brake', name: 'スポーツパッド', rank: 1, price: 50000, weight: 0, desc: '制動力112%。熱に強いパッド（約520°Cまでフェードしない）', torque: 1.12, cap: 1.0, cool: 1.0, pad: { cold: 0.92, warm: 120, fade: 520, end: 780, min: 0.65 } }),
  P({ id: 'brk_big', cat: 'brake', name: 'ビッグキャリパーキット', rank: 4, price: null, weight: 3, desc: '制動力128%。大径ローターで熱がたまりにくい', torque: 1.28, cap: 1.45, cool: 1.25, pad: { cold: 0.95, warm: 110, fade: 520, end: 780, min: 0.65 } }),
  P({ id: 'brk_race', cat: 'brake', name: 'レース用ブレーキ', rank: 5, price: null, race: true, weight: 2, desc: 'モノブロックキャリパー・大径ローター・レース用パッド・冷却ダクト。制動力145%基準。冷えている（150°C 未満）と効きが少し弱い。バランスと力を調整可', torque: 1.45, custom: true, cap: 1.8, cool: 1.7, pad: { cold: 0.9, warm: 150, fade: 720, end: 950, min: 0.7 } }),
  P({ id: 'brk_bayside', cat: 'brake', name: 'ベイサイドスペシャル ブレーキ', rank: 5, price: null, weight: 1, desc: '横浜最速の限定品（非売品）。ビッグキャリパーより軽く、制動力130%。熱がたまりにくい', torque: 1.30, cap: 1.5, cool: 1.35, pad: { cold: 0.95, warm: 110, fade: 540, end: 800, min: 0.65 } }),
  P({ id: 'brk_full', cat: 'brake', name: 'フルカスタマイズブレーキキット', rank: 5, price: 520000, weight: 3, desc: '制動力132%基準。大径ローター・スポーツパッドで熱に強い。ブレーキバランスとブレーキ力を調整可能', torque: 1.32, custom: true, cap: 1.5, cool: 1.35, pad: { cold: 0.92, warm: 120, fade: 560, end: 820, min: 0.65 } }),

  // ---------------- トランスミッション ----------------
  // 各車の純正ギア比を基準に補正する方式（流用可能にするため）
  P({ id: 'tm_stock', cat: 'transmission', name: '純正トランスミッション', rank: 1, price: 30000, weight: 0, desc: '車種純正ギア比', close: 1.0, final: 1.0, shift: 0.18 }),
  P({ id: 'tm_lowfinal', cat: 'transmission', name: 'ローファイナルギア', rank: 2, price: 90000, weight: 0, desc: 'ファイナル×1.12。加速重視', close: 1.0, final: 1.12, shift: 0.18 }),
  P({ id: 'tm_highgear', cat: 'transmission', name: 'ハイギアードファイナル', rank: 2, price: 90000, weight: 0, desc: 'ファイナル×0.90。最高速重視', close: 1.0, final: 0.9, shift: 0.18 }),
  P({ id: 'tm_close', cat: 'transmission', name: 'クロスミッション', rank: 4, price: null, weight: 2, desc: 'ギア間を詰め、シフトも速い', close: 0.78, final: 1.05, shift: 0.11 }),
  P({ id: 'tm_full', cat: 'transmission', name: 'フルカスタマイズミッション', rank: 5, price: 750000, weight: 2, desc: '全ギア比・ファイナル・LSD（イニシャル/加速/減速）を調整可能。シフトも最速', close: 1.0, final: 1.0, shift: 0.09, custom: true }),

  // ---------------- エアロ ----------------
  P({ id: 'aero_lip', cat: 'aero', name: 'フロントリップスポイラー', rank: 1, price: 60000, weight: 2, desc: 'フロントダウンフォース小', clF: 0.10, clR: 0.0, cd: 0.005, lip: true }),
  P({ id: 'aero_wing', cat: 'aero', name: 'GTウイング', rank: 3, price: null, weight: 5, desc: 'リアダウンフォース大。空気抵抗増。ダウンフォース調整可', clF: 0.0, clR: 0.38, cd: 0.03, adjustable: true, wing: 'gt' }),
  P({ id: 'aero_full', cat: 'aero', name: 'フルエアロキット', rank: 4, price: null, weight: 8, desc: '前後バランスの取れたダウンフォース。前後とも調整可', clF: 0.2, clR: 0.34, cd: 0.02, adjustable: true, wing: 'gt', lip: true, skirt: true }),
  // レース用：フロントスプリッター・カナード・フラットボトム・ディフューザー・大型スワンネックウイング。フルエアロの約2倍
  P({ id: 'aero_race', cat: 'aero', name: 'レース用エアロ', rank: 5, price: null, race: true, weight: 12, desc: 'スプリッター・ディフューザー・大型ウイング。強力なダウンフォース（200km/hで約400kgf）。空気抵抗も増える。前後とも調整可', clF: 0.42, clR: 0.67, cd: 0.055, adjustable: true, wing: 'race', lip: true, skirt: true }),

  // ---------------- 軽量化（見た目は変わらない。車体の重さ＝車種の車重の massCut 分を減らす） ----------------
  // 内装・遮音材の撤去 → 樹脂・カーボン部品への置き換え → ドンガラ化。パーツの重さ（エンジン載せ替え・エアロ等）には掛からない
  P({ id: 'lw_1', cat: 'lightweight', name: '軽量化 Lv1（内装の簡素化）', rank: 1, price: 40000, weight: 0, desc: '車重−1%。スペアタイヤ・工具・フロアマットなどを降ろす', massCut: 0.01 }),
  P({ id: 'lw_2', cat: 'lightweight', name: '軽量化 Lv2（遮音材・後席の撤去）', rank: 2, price: 120000, weight: 0, desc: '車重−3%。遮音材・後席・内張りの一部を撤去', massCut: 0.03 }),
  P({ id: 'lw_3', cat: 'lightweight', name: '軽量化 Lv3（軽量シート・バッテリー）', rank: 3, price: 300000, weight: 0, desc: '車重−6%。フルバケットシート・軽量バッテリー・エアコン撤去', massCut: 0.06 }),
  P({ id: 'lw_4', cat: 'lightweight', name: '軽量化 Lv4（カーボン・樹脂パネル）', rank: 4, price: 650000, weight: 0, desc: '車重−10%。ボンネット・トランク・ドア内骨格を軽量素材に、アクリルウインドウ', massCut: 0.10 }),
  P({ id: 'lw_5', cat: 'lightweight', name: '軽量化 Lv5（ドンガラ・フルカーボン）', rank: 5, price: 1500000, weight: 0, desc: '車重−20%。内装を全撤去し、外板をカーボンに置き換えた競技車並みの軽量化', massCut: 0.20 }),

  // ---------------- ホイール（純正サイズ基準。外径は変えずに扁平率で合わせる） ----------------
  // inch: 純正からのリム径差、wmass: 1輪あたりの重量差[kg]（ホイール＋タイヤ）、inertia: 回転慣性の倍率
  P({ id: 'wh_stock', cat: 'wheel', name: '純正ホイール', rank: 1, price: null, weight: 0, free: true, desc: '純正サイズ', inch: 0, wmass: 0, inertia: 1.0 }),
  P({ id: 'wh_forged', cat: 'wheel', name: '軽量鍛造ホイール（純正サイズ）', rank: 2, price: 160000, weight: 0, desc: '1輪−2.0kg、回転慣性−18%。加速・減速・ハンドリングが軽くなる', inch: 0, wmass: -2.0, inertia: 0.82 }),
  P({ id: 'wh_plus1', cat: 'wheel', name: 'インチアップ +1インチ', rank: 2, price: 120000, weight: 0, desc: '扁平タイヤで横剛性↑・グリップ+1.5%、応答が鋭くなる。1輪+1.6kg、回転慣性+12%', inch: 1, wmass: 1.6, inertia: 1.12 }),
  P({ id: 'wh_plus2', cat: 'wheel', name: 'インチアップ +2インチ', rank: 3, price: 200000, weight: 0, desc: 'さらに扁平。グリップ+2.5%、応答最速。1輪+3.4kg、回転慣性+26%', inch: 2, wmass: 3.4, inertia: 1.26 }),
  P({ id: 'wh_plus1_forged', cat: 'wheel', name: '軽量鍛造ホイール +1インチ', rank: 4, price: 280000, weight: 0, desc: '+1インチの性能で重量増なし（1輪−0.3kg、回転慣性−2%）', inch: 1, wmass: -0.3, inertia: 0.98 }),
  P({ id: 'wh_takoshima', cat: 'wheel', name: '蛸島ハブ＋鍛造ホイール +1インチ', rank: 5, price: null, weight: 0, desc: '関西遠征の限定品（非売品）。蛸島ベアリングの精密ハブつき。1輪−1.2kg、回転慣性−12%', inch: 1, wmass: -1.2, inertia: 0.88 }),
  P({ id: 'wh_plus2_forged', cat: 'wheel', name: '軽量鍛造ホイール +2インチ', rank: 4, price: 380000, weight: 0, desc: '+2インチの性能で重量増を最小限に（1輪+0.8kg、回転慣性+6%）', inch: 2, wmass: 0.8, inertia: 1.06 }),

  // ---------------- エンジンチューン（エンジン内部） ----------------
  // stretch：ハイカム・ポート研磨・バルブスプリング強化で、トルクカーブを高回転側へ引き伸ばす割合（レブリミットも同じ割合で上がる）。
  //   最大出力の回転が上がる分だけ出力が増え、低回転のトルクは細くなる。
  // lowLoss：ハイカムのオーバーラップで低回転（レブの3〜6割より下）のトルクが落ちる割合。
  // gain：圧縮比アップ・燃焼室加工・バランス取りによる全域のトルク倍率。inertia：軽量フライホイール・軽量ピストンでの回転慣性の倍率。
  // 燃調・点火・リミッターを ECU で合わせないと性能を出し切れない（ECU なしでは効果が半分、レブリミットも上げきれない）。
  P({ id: 'et_1', cat: 'engtune', name: 'ライトチューン（ポート研磨・ハイカム）', rank: 2, price: 90000, weight: 0, desc: '高回転のパワー＋7%・レブ＋4%。低回転はやや細く。ECUで効果を出し切る', stretch: 0.04, gain: 1.03, lowLoss: 0.04, inertia: 0.95 }),
  P({ id: 'et_2', cat: 'engtune', name: 'ハーフチューン（ハイカム・ヘッド面研・バランス取り）', rank: 3, price: 220000, weight: 0, desc: '高回転のパワー＋13%・レブ＋8%。軽量フライホイールで吹け上がり↑。低回転は細い', stretch: 0.08, gain: 1.05, lowLoss: 0.08, inertia: 0.88 }),
  P({ id: 'et_3', cat: 'engtune', name: 'フルチューン（ハイカム・ヘッド加工・軽量フライホイール・コンロッド）', rank: 4, price: 450000, weight: -2, desc: '高回転のパワー＋20%・レブ＋13%。吹け上がり鋭く、低回転は大きく細い', stretch: 0.13, gain: 1.06, lowLoss: 0.13, inertia: 0.78 }),

  // ---------------- ピストン・ローター（圧縮比とノッキング限界） ----------------
  // NAエンジン（純正でターボが付かないエンジン）は圧縮比が高く、過給するとノッキングするため、knock の過給圧を超えた分は点火を遅らせてほとんど効かない。
  // knockNA：NAエンジンに付けたときのノッキング限界 [bar]、knockT：過給前提エンジンに付けたときの限界（なし＝制限なし）。
  // gain：圧縮比による NA 状態のトルク倍率（gainT：過給前提エンジンに付けたとき。過給用ピストンは純正と同じ圧縮比で強度だけ上げる）。boostMax：フルコンで上げられるブースト圧の上限 [%]。fit：piston＝レシプロ用、rotor＝ロータリー用。
  P({ id: 'pis_hc', cat: 'piston', fit: 'piston', name: '鍛造ピストン（高圧縮・NA用）', rank: 3, price: 75000, weight: -1, desc: '圧縮比アップでNAのトルク＋4%。過給するとノッキングしやすい（限界0.4bar）', gain: 1.04, knockNA: 0.4, knockT: 0.8 }),
  P({ id: 'pis_lc', cat: 'piston', fit: 'piston', name: '鍛造ピストン（低圧縮・過給用）', rank: 3, price: 75000, weight: -1, desc: 'NAエンジンは圧縮比ダウンでトルク−4%・1.0barまで過給できる。過給前提エンジンは純正と同じ圧縮比のまま強度アップ。フルコンのブースト上限170%（なしは130%）', gain: 0.96, gainT: 1.0, knockNA: 1.0, boostMax: 170 }),
  P({ id: 'rot_hc', cat: 'piston', fit: 'rotor', name: '軽量ローター（高圧縮・NA用）', rank: 3, price: 90000, weight: -2, desc: 'ロータリー用。圧縮比アップでNAのトルク＋4%、回転慣性−5%。過給するとノッキングしやすい（限界0.4bar）', gain: 1.04, knockNA: 0.4, knockT: 0.8, inertia: 0.95 }),
  P({ id: 'rot_lc', cat: 'piston', fit: 'rotor', name: '強化ローター（低圧縮・過給用）', rank: 3, price: 90000, weight: 0, desc: 'ロータリー用。NAエンジンは圧縮比ダウンでトルク−4%・1.0barまで過給できる。過給前提エンジンは純正と同じ圧縮比のまま強度アップ。フルコンのブースト上限170%（なしは130%）', gain: 0.96, gainT: 1.0, knockNA: 1.0, boostMax: 170 }),

  // ---------------- ECU（エンジンコンピューター） ----------------
  // boostMul：過給圧の倍率（ターボ車）。naMul：点火時期・燃調の最適化による全域トルク倍率。
  // rev：レブリミット（リミッター）を上げられる幅 [rpm]。tuneEff：エンジンチューンの効果を出し切る割合（未装着は0.5）。
  P({ id: 'ecu_rom', cat: 'ecu', name: 'ROMチューン（純正ECU書き換え）', rank: 1, price: 50000, weight: 0, desc: 'ブースト＋10%・点火最適化でトルク＋3%・レブ＋200rpm', boostMul: 1.10, naMul: 1.03, rev: 200, tuneEff: 0.85 }),
  P({ id: 'ecu_sub', cat: 'ecu', name: 'サブコン＋ブーストコントローラー', rank: 2, price: 90000, weight: 1, desc: 'ブースト＋18%・トルク＋4%・レブ＋300rpm', boostMul: 1.18, naMul: 1.04, rev: 300, tuneEff: 0.9 }),
  P({ id: 'ecu_full', cat: 'ecu', name: 'フルコンピューター（フルコン）', rank: 5, price: 300000, weight: 1, desc: 'ブースト圧・レブリミット・空燃比を自由に調整（ポーズメニューのセッティング）。エンジンチューンの効果を100%引き出す', boostMul: 1.25, naMul: 1.05, rev: 800, tuneEff: 1.0, custom: true }),

  // ---------------- タイヤ幅（純正幅からの増分。ホイールのリム幅も合わせる） ----------------
  P({ id: 'tw_stock', cat: 'tirewidth', name: '純正幅', rank: 1, price: null, weight: 0, free: true, desc: '純正サイズ', dw: 0 }),
  P({ id: 'tw_10', cat: 'tirewidth', name: 'タイヤ幅 +10mm', rank: 1, price: 60000, weight: 0, desc: '接地面積↑でグリップ微増。1輪+0.6kg、転がり抵抗・空気抵抗わずかに増', dw: 10 }),
  P({ id: 'tw_20', cat: 'tirewidth', name: 'タイヤ幅 +20mm', rank: 2, price: 90000, weight: 0, desc: 'グリップ↑。1輪+1.2kg、転がり抵抗・空気抵抗増', dw: 20 }),
  P({ id: 'tw_30', cat: 'tirewidth', name: 'タイヤ幅 +30mm', rank: 3, price: 130000, weight: 0, desc: 'グリップ大きく↑（フェンダーぎりぎり）。1輪+1.9kg、抵抗増', dw: 30 }),
];

// 価格は実勢の中古車価格に合わせて2倍に
for (const p of PARTS) if (p.price) p.price *= 2;

export const PART_BY_ID = Object.fromEntries(PARTS.map((p) => [p.id, p]));

// エアロの見た目（ウイングの形・リップ・サイドスカート）
export const aeroWing = (id) => PART_BY_ID[id]?.wing || undefined;
// 調整できるサスペンション・ブレーキ（フルカスタマイズ・レース用）
export const isCustomPart = (id) => !!PART_BY_ID[id]?.custom;

export function partsInCategory(cat) {
  return PARTS.filter((p) => p.cat === cat);
}

// エンジンの種類（ロータリーか）と、過給前提か（その エンジンを純正で積む車に純正ターボが付いている）
export const isRotary = (engId) => /^eng_r2/.test(engId || '');
// ピストン・ローターがそのエンジンに付くか
export function partFits(p, engId) {
  if (!p || !p.fit) return true;
  return p.fit === (isRotary(engId) ? 'rotor' : 'piston');
}

export const RANK_STARS = (r) => '★'.repeat(r) + '☆'.repeat(5 - r);
