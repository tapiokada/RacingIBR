// 中古車店の在庫（入店時期＝バトル数・ストーリーの進み具合で入れ替わる）
// 価格は実際の中古車相場（2020年代中頃の国内相場・6MT/該当グレード）を参考にした目安。
import { totalWins } from './record.js';
import { CARS } from './cars.js';
import { PARTS, PART_BY_ID, CATEGORIES } from './parts.js';

// low/high: 相場の下限・上限[円]（走行距離・状態で変動） years: 年式の範囲 minWins: 店頭に並び始める勝利数
export const MARKET = {
  'SWIFT-S': { low: 1300000, high: 2200000, years: [2017, 2024], kmPerYear: 9000, minWins: 0 },
  'RS-RS': { low: 2000000, high: 3100000, years: [2018, 2024], kmPerYear: 7000, minWins: 0 },
  '86-GR': { low: 2900000, high: 3900000, years: [2021, 2024], kmPerYear: 8000, minWins: 0 },
  'BRZ-ZD': { low: 2800000, high: 3800000, years: [2021, 2024], kmPerYear: 8000, minWins: 1 },
  'Z-32': { low: 1800000, high: 4800000, years: [1989, 2000], kmPerYear: 4500, minWins: 2 },
  'WRX-IMP': { low: 1900000, high: 4600000, years: [2007, 2014], kmPerYear: 7000, minWins: 3 },
  'S2K-AP': { low: 4200000, high: 7800000, years: [2005, 2009], kmPerYear: 4500, minWins: 4 },
  'EVO-IX': { low: 4000000, high: 8500000, years: [2005, 2006], kmPerYear: 5000, minWins: 5 },
  '80-Supra': { low: 8500000, high: 16000000, years: [1997, 2002], kmPerYear: 4000, minWins: 7 },
  'R34-GTR': { low: 18000000, high: 32000000, years: [1999, 2002], kmPerYear: 3500, minWins: 9 },
  'RX7-FC': { low: 1500000, high: 3500000, years: [1989, 1991], kmPerYear: 4500, minWins: 6 },
  'R32-GTR': { low: 5000000, high: 10000000, years: [1989, 1994], kmPerYear: 4000, minWins: 9 },
  'RX7-FD': { low: 6000000, high: 12000000, years: [1999, 2002], kmPerYear: 3500, minWins: 10 },
  'R33-GTR': { low: 6000000, high: 12000000, years: [1995, 1998], kmPerYear: 4000, minWins: 10 },
  'NSX-NA1': { low: 9000000, high: 16000000, years: [1990, 1997], kmPerYear: 3500, minWins: 12 },
  'AE86-LV': { low: 2500000, high: 5000000, years: [1985, 1987], kmPerYear: 5000, minWins: 0 },
  '180-SX': { low: 2500000, high: 5000000, years: [1996, 1998], kmPerYear: 5000, minWins: 1 },
  'EK9-CTR': { low: 2500000, high: 5500000, years: [1997, 2000], kmPerYear: 5500, minWins: 2 },
  'R30-RS': { low: 3500000, high: 7000000, years: [1984, 1985], kmPerYear: 4000, minWins: 4 },
  'R35-GTR': { low: 5500000, high: 9000000, years: [2007, 2010], kmPerYear: 6000, minWins: 12 },
  'NSX-NA2': { low: 16000000, high: 28000000, years: [2002, 2005], kmPerYear: 3000, minWins: 14 },
  // ドイツ車・欧州車（import）：ニュルブルクリンクの中古車店だけに並ぶ（国内の相場を参考）
  'E30-325': { low: 2200000, high: 5500000, years: [1987, 1991], kmPerYear: 6000, minWins: 0, import: true },
  'GOLF-GTI': { low: 1500000, high: 3000000, years: [2013, 2017], kmPerYear: 9000, minWins: 0, import: true },
  'MEGANE-RS': { low: 2800000, high: 4500000, years: [2014, 2016], kmPerYear: 7000, minWins: 0, import: true },
  'GOLF-R': { low: 2500000, high: 4500000, years: [2014, 2017], kmPerYear: 8000, minWins: 2, import: true },
  'CAYMAN-S': { low: 3000000, high: 6000000, years: [2006, 2008], kmPerYear: 6000, minWins: 3, import: true },
  'M3-E46': { low: 4000000, high: 9000000, years: [2001, 2006], kmPerYear: 6000, minWins: 4, import: true },
  'GT3-997': { low: 12000000, high: 20000000, years: [2006, 2008], kmPerYear: 4000, minWins: 8, import: true },
};
const NOW_YEAR = 2025;

// 車種ごとの実在カラー（名称は一般名）
export const COLOR_POOL = {
  'SWIFT-S': [[0xf2c40f, 'チャンピオンイエロー'], [0xf1f1f1, 'ホワイト'], [0xb3121b, 'レッド'], [0x1a1a1a, 'ブラック'], [0x6b7178, 'シルバー']],
  'RS-RS': [[0xb3121b, 'ソウルレッド'], [0xeaeaea, 'ホワイト'], [0x1a1a1a, 'ブラック'], [0x3a4a5c, 'グレー']],
  '86-GR': [[0xd9dde3, 'クリスタルホワイト'], [0xb3121b, 'スパークレッド'], [0x1e3a8a, 'ブライトブルー'], [0x3a3d42, 'マグネタイトグレー'], [0x111111, 'ブラック']],
  'BRZ-ZD': [[0x1e4fa8, 'WRブルー'], [0xeaeaea, 'ホワイト'], [0x6b7178, 'アイスシルバー'], [0x1a1a1a, 'ブラック']],
  'Z-32': [[0x9a1b1f, 'レッド'], [0xeaeaea, 'ホワイト'], [0x1a1a1a, 'ブラック'], [0x6b7178, 'シルバー'], [0x2c3a5a, 'ダークブルー']],
  'WRX-IMP': [[0x1d3f9a, 'WRブルー・マイカ'], [0xeaeaea, 'サテンホワイト・パール'], [0x6b7178, 'スパークシルバー'], [0x1a1a1a, 'オブシディアンブラック'], [0xb3121b, 'ライトニングレッド']],
  'S2K-AP': [[0xe8e4d8, 'グランプリホワイト'], [0xb3121b, 'ニューフォーミュラレッド'], [0x1a1a1a, 'ブラック'], [0x6b7178, 'シルバー'], [0xd8b000, 'イエロー']],
  'EVO-IX': [[0xeaeaea, 'ホワイト'], [0x6b7178, 'シルバー'], [0x1a1a1a, 'ブラック'], [0xb3121b, 'レッド'], [0x1d3f9a, 'ブルー']],
  '80-Supra': [[0xd8d8d8, 'シルバー'], [0xeaeaea, 'ホワイト'], [0x1a1a1a, 'ブラック'], [0xb3121b, 'レッド']],
  'RX7-FD': [[0xd8c000, 'サンバーストイエロー'], [0xb3121b, 'ヴィンテージレッド'], [0xeaeaea, 'ピュアホワイト'], [0x1a1a1a, 'ブリリアントブラック'], [0x7a8088, 'チタニウムグレー']],
  'RX7-FC': [[0xeaeaea, 'クリスタルホワイト'], [0xb3121b, 'ブレイズレッド'], [0x1a1a1a, 'ブラック'], [0x6b7178, 'シルバー']],
  'NSX-NA1': [[0xc8102e, 'フォーミュラレッド'], [0x1a1a1a, 'ベルリナブラック'], [0xe8e4d8, 'グランプリホワイト'], [0x6b7178, 'セブリングシルバー'], [0xd8b000, 'インディイエロー']],
  'NSX-NA2': [[0xe8e4d8, 'グランプリホワイト'], [0xc8102e, 'ニューフォーミュラレッド'], [0x1a1a1a, 'ベルリナブラック'], [0x6b7178, 'シルバーストンメタリック']],
  'R32-GTR': [[0x2b2d33, 'ガングレー'], [0xeaeaea, 'クリスタルホワイト'], [0x6b7178, 'スパークシルバー'], [0x1a1a1a, 'ブラックパール'], [0xb3121b, 'レッドパール']],
  'R33-GTR': [[0x4a3f7a, 'ミッドナイトパープル'], [0xeaeaea, 'ホワイト'], [0x6b7178, 'ソニックシルバー'], [0x1a1a1a, 'ブラック'], [0x2c3a5a, 'チャンピオンブルー']],
  'R35-GTR': [[0x8a8f96, 'アルティメイトメタルシルバー'], [0xeaeaea, 'ブリリアントホワイトパール'], [0x1a1a1a, 'メテオフレークブラックパール'], [0x5a6068, 'ダークメタルグレー'], [0xa01a1f, 'バイブラントレッド']],
  '180-SX': [[0xeaeaea, 'スーパーホワイト'], [0x1a1a1a, 'ブラック'], [0x6b7178, 'スパークシルバー'], [0x7a1d24, 'ダークレッド'], [0x2c3a5a, 'ダークブルー']],
  'R30-RS': [[0xb3121b, 'レッド／ブラック'], [0xeaeaea, 'ホワイト'], [0x6b7178, 'シルバー'], [0x1a1a1a, 'ブラック']],
  'EK9-CTR': [[0xf1f0e8, 'チャンピオンシップホワイト'], [0xc8102e, 'ミラノレッド'], [0x1a1a1a, 'スターライトブラックパール'], [0xd8b000, 'サンライトイエロー'], [0x6b7178, 'ボーグシルバー']],
  'AE86-LV': [[0xeaeaea, 'ハイテックツートン（ホワイト）'], [0xb3121b, 'ハイフラッシュツートン（レッド）'], [0x2b2d33, 'ブラック'], [0x6b7178, 'シルバー']],
  'E30-325': [[0xb3121b, 'ブリリアントレッド'], [0xeaeaea, 'アルピンホワイト'], [0x1a1a1a, 'ダイヤモンドシュヴァルツ'], [0x2c3a5a, 'ロイヤルブルー'], [0x6b7178, 'ラピスブルー']],
  'CAYMAN-S': [[0xc9cdd2, 'GTシルバー'], [0xf2c40f, 'スピードイエロー'], [0x1a1a1a, 'ブラック'], [0xeaeaea, 'キャララホワイト'], [0xb3121b, 'ガーズレッド']],
  'M3-E46': [[0x2b4f8f, 'ラグナセカブルー'], [0x6b7178, 'チタンシルバー'], [0x1a1a1a, 'ジェットブラック'], [0xeaeaea, 'アルピンホワイト'], [0xb3121b, 'イモラレッド']],
  'MEGANE-RS': [[0xf2c40f, 'ジョンシリウス'], [0xeaeaea, 'ブランナクレ'], [0x1a1a1a, 'ノワールエトワール'], [0xb3121b, 'ルージュフラム']],
  'GT3-997': [[0xeaeaea, 'キャララホワイト'], [0xd8b000, 'スピードイエロー'], [0x1a1a1a, 'ブラック'], [0xb3121b, 'ガーズレッド'], [0xc9cdd2, 'GTシルバー']],
  'GOLF-GTI': [[0xc8102e, 'トルネードレッド'], [0xeaeaea, 'ピュアホワイト'], [0x1a1a1a, 'ディープブラックパール'], [0x6b7178, 'カーボンスチールグレー']],
  'GOLF-R': [[0x1f4fbf, 'ラピスブルー'], [0xeaeaea, 'オリックスホワイト'], [0x1a1a1a, 'ディープブラックパール'], [0x6b7178, 'インジウムグレー']],
  'R34-GTR': [[0x3a4f9e, 'ベイサイドブルー'], [0x6b7178, 'シルバー'], [0xeaeaea, 'ホワイト'], [0x1a1a1a, 'ブラック'], [0x5a4a8a, 'ミッドナイトパープル']],
};

// 店ごとの入店時期（バトル2回ごとに入荷が入れ替わる。勝ち・再戦の勝ち・負けのどれも1戦）
//   第5段階 #1 の続き：再戦の勝ち（st.rematchWins）も数える（以前は wins + losses だけで、再戦で勝ち続けると入荷が止まっていた）
//   dealerRw0：この決まりになる前のセーブにあった再戦の勝ちの数（save.js の repairState）。差し引いて、読み込んだときに在庫が入れ替わらないようにする
export const dealerBattles = (st) => totalWins(st) + (st.losses || 0) - Math.min(st.rematchWins || 0, st.dealerRw0 || 0);
export const dealerPeriod = (st) => Math.floor(dealerBattles(st) / 2);

function seeded(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  let s = h >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// パーツの価値（非売品は★から推定）
export function partValue(p) {
  if (!p) return 0;
  if (p.price) return p.price;
  return { 1: 60000, 2: 300000, 3: 600000, 4: 1200000, 5: 2000000 }[p.rank] || 0;
}

function carListing(r, carId, extra = {}) {
  const m = MARKET[carId];
  const [y0, y1] = m.years;
  const year = y0 + Math.floor(r() * (y1 - y0 + 1));
  const age = Math.max(0.5, NOW_YEAR - year + r() * 0.8);
  const km = Math.round((age * m.kmPerYear * (0.4 + r() * 1.3)) / 100) * 100;
  // 走行距離の少なさ・新しさで相場内の位置が決まる（＋個体差）
  const kmNorm = Math.min(1, km / (m.kmPerYear * 14));
  const ageNorm = (year - y0) / Math.max(1, y1 - y0);
  const cond = Math.max(0, Math.min(1, 0.55 * (1 - kmNorm) + 0.3 * ageNorm + 0.15 * r()));
  const price = Math.round((m.low + (m.high - m.low) * cond) / 10000) * 10000;
  const pool = COLOR_POOL[carId];
  const [color, colorName] = pool[Math.floor(r() * pool.length)];
  return { carId, year, km, price, color, colorName, stock: 1 + (r() < 0.25 ? 1 : 0), ...extra };
}

// パーツの売値（ui/shop.js の sellPrice と同じ：定価の50%、非売品は★×9万円）
export const partSellValue = (p) => (!p ? 0 : p.price ? Math.round(p.price * 0.5) : p.rank * 90000);
// スペシャルカー：純正以外のパーツ付き。パーツ価値の55%（パーツの売値の合計より高く）で買える
export const SPECIAL_K = 0.55;
export const SPECIAL_SETS = [
  { name: 'ストリート仕様', cats: { muffler: 'muf_sport', suspension: 'sus_street', tire: 'tire_high', brake: 'brk_pad' } },
  { name: '峠仕様', cats: { suspension: 'sus_circuit', tire: 'tire_high', brake: 'brk_big', aero: 'aero_lip', muffler: 'muf_sport', wheel: 'wh_plus1', tirewidth: 'tw_10' } },
  { name: 'パワー仕様', cats: { boreup: 'bore_2', muffler: 'muf_straight', intercooler: 'ic_large', tire: 'tire_high' }, turbo: 'tb_mid' },
  { name: 'サーキット仕様', cats: { suspension: 'sus_circuit', tire: 'tire_s', brake: 'brk_big', transmission: 'tm_close', aero: 'aero_full', wheel: 'wh_forged', tirewidth: 'tw_20' } },
  { name: 'フルチューン', cats: { boreup: 'bore_3', muffler: 'muf_straight', intercooler: 'ic_front', suspension: 'sus_full', tire: 'tire_s', brake: 'brk_full', transmission: 'tm_full', aero: 'aero_wing', wheel: 'wh_plus1_forged', tirewidth: 'tw_30' }, turbo: 'tb_twin', minWins: 8 },
];

// 店の在庫一覧 { cars: [...], special: listing|null }
export function dealerStock(shopId, st) {
  const period = dealerPeriod(st);
  const r = seeded(`${shopId}|${period}`);
  const wins = totalWins(st); // 中古車の入荷は再戦も含む勝利数（オーナー指示）
  // ニュルブルクリンクの店はドイツ車・欧州車（import）だけ、ほかの店は国産車だけ
  const imp = shopId === 'nring';
  const avail = Object.keys(MARKET).filter((id) => MARKET[id].minWins <= wins && !!MARKET[id].import === imp);
  // 4〜6車種を並べる（同じ車種は1枠）
  const n = Math.min(avail.length, 4 + Math.floor(r() * 3));
  const pick = [...avail].sort(() => r() - 0.5).slice(0, n).sort((a, b) => MARKET[a].low - MARKET[b].low);
  const cars = pick.map((id, k) => carListing(r, id, { id: `${shopId}-${period}-${k}`, equipped: { ...CARS[id].stock } }));
  let special = null;
  if (r() < 0.3) {
    const sets = SPECIAL_SETS.filter((s) => (s.minWins || 0) <= wins);
    const set = sets[Math.floor(r() * sets.length)];
    const id = avail[Math.floor(r() * avail.length)];
    const equipped = { ...CARS[id].stock, ...set.cats };
    if (set.turbo) { equipped.turbo = set.turbo; equipped.intercooler ||= 'ic_large'; }
    const extras = CATEGORIES.map((c) => equipped[c.id]).filter((pid, i) => pid && pid !== CARS[id].stock[CATEGORIES[i].id]);
    const value = extras.reduce((a, pid) => a + partValue(PART_BY_ID[pid]), 0);
    const base = carListing(r, id);
    // 第5段階 #4：価格は「車＋パーツ価値の SPECIAL_K（55%）」以上、かつ「車＋パーツの売値の合計＋1万円」以上（切り上げ）。
    // 以前は 40% だったので、買ってすぐパーツを売る（定価の50%）だけで得をした
    const sellSum = extras.reduce((a, pid) => a + partSellValue(PART_BY_ID[pid]), 0);
    special = { ...base, id: `${shopId}-${period}-sp`, special: set.name, equipped, extras, partsValue: value, carPrice: base.price, price: Math.ceil((base.price + Math.max(value * SPECIAL_K, sellSum + 10000)) / 10000) * 10000, stock: 1 };
  }
  // 売れた分を在庫から引く
  const sold = (st.dealerSold || {});
  for (const L of [...cars, ...(special ? [special] : [])]) L.left = L.stock - (sold[L.id] || 0);
  return { period, cars, special };
}

export function dealerBuy(st, L) {
  st.dealerSold ||= {};
  st.dealerSold[L.id] = (st.dealerSold[L.id] || 0) + 1;
  // 古い入荷分の記録は消す
  const cur = dealerPeriod(st);
  for (const k of Object.keys(st.dealerSold)) { const per = +k.split('-')[1]; if (per < cur - 1) delete st.dealerSold[k]; }
}

export { PARTS };

// 手持ちの車の下取り（B10）：相場（年式・走行距離から決める位置）の 60%。相場の無い車は 20万円
export const TRADE_RATE = 0.6;
export function tradeInPrice(rec) {
  const m = MARKET[rec.carId];
  if (!m) return 200000;
  const [y0, y1] = m.years, year = rec.year || y0, km = rec.km || 0;
  const kmNorm = Math.min(1, km / (m.kmPerYear * 14)), ageNorm = Math.max(0, Math.min(1, (year - y0) / Math.max(1, y1 - y0)));
  const cond = Math.max(0, Math.min(1, 0.55 * (1 - kmNorm) + 0.3 * ageNorm + 0.07));
  return Math.round((m.low + (m.high - m.low) * cond) * TRADE_RATE / 10000) * 10000;
}
// 売れない理由（null なら売れる）
export function tradeBlock(st, i) {
  if (st.garage.length <= 1) return '車が1台しかない';
  if (i === st.active) return '乗っている車（ガレージで乗り換えてから）';
  if (i === 0) return 'カケルの 86-GR（思い出の車なので売らない）';
  return null;
}
// 売る：付けているチューニングパーツは外して手元に残す（純正に戻して売る）。
// 純正パーツは車といっしょに引き取る（下取り価格に入っているので、手元の数から引く。残すと売却で二重に稼げた）。
// 第5段階 #3：外して手元に置いてある純正パーツ（予備）も引く。もう売ってしまって手元に無い分は、その売値を下取り価格から引く
export function tradeInQuote(st, i) {
  const rec = st.garage[i], stock = CARS[rec.carId]?.stock || {}, base = tradeInPrice(rec);
  const take = [], missing = [];
  const free = {}; // 引いていく予備の数（同じパーツを2つ以上引くとき用）
  for (const c of CATEGORIES) {
    const pid = stock[c.id];
    if (!pid) continue;
    if (rec.equipped?.[c.id] === pid) { take.push(pid); continue; }
    const used = st.garage.reduce((a, g) => a + CATEGORIES.filter((k) => g.equipped?.[k.id] === pid).length, 0);
    const spare = (st.owned[pid] || 0) - used - (free[pid] || 0);
    if (spare > 0) { free[pid] = (free[pid] || 0) + 1; take.push(pid); } else missing.push(pid);
  }
  const deduct = missing.reduce((a, pid) => a + partSellValue(PART_BY_ID[pid]), 0);
  return { base, take, missing, deduct, price: Math.max(0, base - deduct) };
}
export function tradeIn(st, i) {
  if (tradeBlock(st, i)) return 0;
  const q = tradeInQuote(st, i);
  for (const pid of q.take) if (st.owned[pid] > 0) st.owned[pid]--;
  st.garage.splice(i, 1);
  if (st.active > i) st.active--;
  st.money += q.price;
  return q.price;
}
