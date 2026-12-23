// セーブデータ / タイムアタック記録 / リプレイ(IndexedDB)
import { CARS, PLAYER } from './data/cars.js';
import { CATEGORIES } from './data/parts.js';
import { TUNE_K, TUNE_COST, cornerGain } from './data/tune86.js';
import { teamState } from './data/team.js';
import { initTitles, migrateTitles } from './data/titles.js';
import { fillSkippedEQ } from './data/eventquest_setup.js';

// セーブの版（version）。2：B15（車の個性とパーツの効き方の調整）。3：第5段階の純正タイヤの見直し。古い版のセーブは repairState で移行する
export const SAVE_VERSION = 3;
// 物理の版：TIME ATTACK の記録に付ける（rec.pv）。これより古い（無い）記録は「旧ルール」：表に残すが、コースの1位・自己ベストとは分ける（B15）
import { PHYS_VER, oldRule } from './data/physver.js';
export { PHYS_VER, oldRule };
const SAVE_KEY = 'ibr.save.v1';
const REC_KEY = 'ibr.records.v1';

export function newGameState() {
  const stock = { ...CARS[PLAYER.car].stock };
  const owned = {};
  for (const id of Object.values(stock)) if (id) owned[id] = (owned[id] || 0) + 1;
  return initTitles({ // 称号（第6段階 第3章）：st.stats（生涯の累計）・st.titles（取った称号・選び方）。「駆け出しの走り屋」から
    version: SAVE_VERSION,
    money: 600000,
    wins: 0, losses: 0, rematchWins: 0, dealerRw0: 0, // rematchWins：再戦の勝ち（解放には数えない。第5段階 #1）。dealerRw0：中古車の入荷の数え始め（dealer.js の dealerBattles）
    owned,
    garage: [{ carId: PLAYER.car, color: PLAYER.color, colorName: 'クリスタルホワイト', year: 2022, km: 12400, equipped: stock }],
    active: 0,
    defeated: {},
    lostTo: {}, // 負けたことのあるライバル（id → 回数）。マップの色分け
    area: 'west', // 現在のエリア
    pos: null, // null = GS前（{x,z,h,area}）
    playtime: 0,
    tut: { step: 0 }, // 初回チュートリアル（town.js の TUT）。以前のセーブには無い（出さない）
    savedAt: null,
  });
}

// ---------------- セーブ枠 ----------------
// 手動セーブ 3枠（1枠目は以前からの 'ibr.save.v1'）＋オートセーブ 1枠。
// state.slot：この進行を書き込む手動の枠（GS のセーブや、本編の区切りでの保存はこの枠へ）
export const SAVE_SLOTS = [1, 2, 3];
const SLOT_KEY = { 1: SAVE_KEY, 2: 'ibr.save.slot2', 3: 'ibr.save.slot3', auto: 'ibr.save.auto' };
const readSlot = (n) => { try { const raw = localStorage.getItem(SLOT_KEY[n]); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } };

// 枠の中身（無ければ null）
export function loadSlot(n) {
  const st = readSlot(n);
  if (!st) return null;
  if (n !== 'auto') st.slot = n; // 以前のセーブ（枠の印なし）は1枠目
  else st.slot ||= 1;
  return repairState(st);
}
// 一覧（タイトルの表示用）：[{ n, st }]
export function listSlots() { return [...SAVE_SLOTS, 'auto'].map((n) => ({ n, st: loadSlot(n) })); }

export function hasSave() { return listSlots().some((x) => x.st); }

// いちばん新しいセーブ（オートセーブを含む）
export function loadGame() {
  let best = null;
  for (const { st } of listSlots()) if (st && (!best || (st.savedAt || '') > (best.savedAt || ''))) best = st;
  return best;
}

// 壊れた値の修復（以前の不具合で NaN になったものは JSON で null になって保存されている）
// - 所持金が数でない → 0（失われた額は戻せない）
// - 燃料が数でない → 満タン扱い（fuelState が入れ直す）
// - 大黒PA でのセーブで位置が入っていない → 西池袋から
export function repairState(st) {
  if (!st) return st;
  for (const k of TRANSIENT_KEYS) delete st[k]; // 以前のセーブに残ってしまった LICENSE CHALLENGE の印
  if (!Number.isFinite(st.money)) st.money = 0;
  // 再戦の勝ちの数（第5段階 #1）。以前のセーブは 0 から（それまでの st.wins はそのまま）。winsB6：そのときの勝利数（街のライバルの出現を以前の決まりのまま残す。#35）
  if (!Number.isFinite(st.rematchWins)) { st.rematchWins = 0; st.winsB6 = st.wins || 0; }
  // 中古車の入荷（dealerPeriod）に再戦の勝ちを数えるようにしたとき（第5段階 #1 の続き）：それまでの再戦の勝ちは差し引く（読み込んで在庫が入れ替わらない）
  if (!Number.isFinite(st.dealerRw0)) st.dealerRw0 = st.rematchWins || 0;
  for (const c of st.garage || []) if (!Number.isFinite(c.fuel)) delete c.fuel;
  if (st.pos && !(Number.isFinite(st.pos.x) && Number.isFinite(st.pos.z))) { st.pos = null; if (st.area === 'shinkan' || st.area === 'nring_ns') st.area = 'west'; }
  fillSkippedEQ(st); // 第6段階 C4：統合・削除した本編の話（EQ003 など）を、一緒に完了する話が済んでいれば完了にする（その手前で止まっていたセーブは次の話へ）
  if ((st.version || 1) < 2) migrateB15(st);
  if ((st.version || 1) < 3) migrateStockTire(st);
  st.version = Math.max(st.version || 1, SAVE_VERSION);
  migrateTitles(st); // 称号（第6段階）：以前のセーブは今ある戦績から累計を推定（st.stats があれば何もしない）
  return st;
}

// 版1 → 2（B15）：カルマのチューンの「コーナリング重視」は、以前は1回ごとに +7% のまま減らなかったのを、回を重ねるほど小さくした（data/tune86.js の CORNER_STEPS）。
// 2回目より後の上がり幅が減った分を、払った費用（1回 TUNE_COST）の割合で参戦資金に返す。
// 例：2回 → 以前 +14%・今 +12%（1.71回分）で ¥290,000、3回 → +21%・+15.5% で ¥790,000、5回 → +35%・+19.5% で ¥2,210,000
// ガレージの車のタイヤはここでは替えない（版3の migrateStockTire で、純正が上の銘柄になった車だけ替える）
export function cornerRefund(c) {
  if (!(c > 1)) return 0;
  const eff = (cornerGain(c) - 1) / TUNE_K.corner; // 今の上がり幅は以前の何回分か
  return Math.round((TUNE_COST * (c - eff)) / 10000) * 10000;
}
function migrateB15(st) {
  const c = st.sched?.tune86?.corner || 0, refund = cornerRefund(c);
  if (refund > 0) {
    const T = teamState(st);
    T.fund += refund;
    st.sched.tune86.refundB15 = refund;
    T.inbox.push({ title: 'カルマのチューンの見直し', lines: [`コーナリング重視（${c}回）の効き方が変わり、2回目からの上がり幅が小さくなった`, `差額として参戦資金に ¥${refund.toLocaleString()} が戻った（代わりにタイヤの減りは速くなる）`], fund: refund });
  }
}

// 版2 → 3（第5段階 #24）：純正タイヤが上の銘柄に変わった車（GR86・BRZ：ストリートスポーツ → ハイグリップ）は、
// 以前の純正（ストリートスポーツ）を付けたままなら新しい純正に替える。同じ車種のライバルだけ速くなるのを防ぐ。
// 純正が下の銘柄に変わった車（M3 E46・メガーヌ）は、付けているタイヤのまま（良いタイヤを取り上げない）
export const STOCK_TIRE_UPGRADE = { '86-GR': 'tire_street', 'BRZ-ZD': 'tire_street' };
export function migrateStockTire(st) {
  const owned = st.owned || (st.owned = {});
  for (const c of st.garage || []) {
    const old = STOCK_TIRE_UPGRADE[c.carId], now = CARS[c.carId]?.stock?.tire;
    if (!old || !now || !c.equipped || c.equipped.tire !== old) continue;
    c.equipped.tire = now;
    if ((owned[old] || 0) > 0) owned[old]--;
    if (!owned[old]) delete owned[old];
    owned[now] = (owned[now] || 0) + 1;
  }
}

// セーブに書かない一時的な印（B1：タイトルの LICENSE CHALLENGE の _ch・_chAuto）。保存のときに外す
const TRANSIENT_KEYS = ['_ch', '_chAuto'];
const stateJSON = (st) => JSON.stringify(st, (k, v) => (TRANSIENT_KEYS.includes(k) ? undefined : v));

// 手動の枠へ保存（slot を省くと state.slot。以後この枠に書き込む）
export function saveGame(state, slot = state.slot || 1) {
  state.slot = slot;
  delete state.autoAt;
  state.savedAt = new Date().toISOString();
  try { localStorage.setItem(SLOT_KEY[slot], stateJSON(state)); return true; } catch (e) { return false; }
}

// オートセーブ（街に戻ったとき＝バトル・依頼・試験・レースの決着後とエリアの移動のあと）。
// 場所は今のエリアの最後にセーブした GS（無ければエリアの入口。首都高・ニュルの上では西池袋）。手動の枠は変えない
export function autoSave(state) {
  if (!state) return false;
  const st = structuredClone(state);
  st.savedAt = new Date().toISOString();
  st.autoAt = st.savedAt;
  if (st.pos && (st.pos.area || 'west') !== st.area) st.pos = null; // 最後に GS でセーブした場所が今のエリアなら、そこから
  try { localStorage.setItem(SLOT_KEY.auto, stateJSON(st)); return true; } catch (e) { return false; }
}

// 書き出し・読み込み（JSON）。全部の枠をまとめて
export function exportSaves() {
  const slots = {};
  for (const n of [...SAVE_SLOTS, 'auto']) { const st = readSlot(n); if (st) slots[n] = st; }
  return JSON.stringify({ format: 'racing-ibr-save', v: 1, exportedAt: new Date().toISOString(), slots });
}
// 戻り値：読み込んだ枠の数（形式が違えば例外）
export function importSaves(text) {
  const d = JSON.parse(text);
  if (d?.format !== 'racing-ibr-save' || !d.slots || typeof d.slots !== 'object') throw new Error('RACING IBR のセーブの書き出しファイルではありません');
  let n = 0;
  for (const k of [...SAVE_SLOTS.map(String), 'auto']) {
    const st = d.slots[k];
    if (!st || typeof st !== 'object' || !Array.isArray(st.garage)) continue;
    localStorage.setItem(SLOT_KEY[k === 'auto' ? 'auto' : +k], JSON.stringify(st)); n++;
  }
  return n;
}

// 未使用（どの車にも装着されていない）個数
export function freeCount(state, partId) {
  let used = 0;
  for (const g of state.garage) for (const c of CATEGORIES) if (g.equipped[c.id] === partId) used++;
  return (state.owned[partId] || 0) - used;
}

export function addPart(state, partId, n = 1) {
  state.owned[partId] = (state.owned[partId] || 0) + n;
}

export function activeCar(state) { return state.garage[state.active]; }

// ガレージの車の燃料（未設定＝満タン）。Vehicle に渡すとそのまま残量が書き換わる
export function fuelState(rec) {
  const tank = CARS[rec.carId].tank || 50;
  if (!Number.isFinite(rec.fuel)) rec.fuel = tank;
  return { get liters() { return rec.fuel; }, set liters(v) { rec.fuel = v; }, tank, rec };
}

// レーシングタイヤの各輪の残り [0..1]（コンパウンドごとにガレージの車へ保存。未設定＝新品）。Vehicle に渡すとそのまま書き換わる
export function tireLife(rec, partId) {
  const t = rec.tireLife || (rec.tireLife = {});
  const a = t[partId];
  if (!Array.isArray(a) || a.length !== 4 || !a.every(Number.isFinite)) t[partId] = [1, 1, 1, 1];
  return t[partId];
}

// ---------------- PRACTICE用のセッティング（車種＋パーツ構成ごと） ----------------
const PSET_KEY = 'ibr.practiceSetup.v1';
export function loadPracticeSetup(key) {
  try { return JSON.parse(localStorage.getItem(PSET_KEY) || '{}')[key] || null; } catch (e) { return null; }
}
export function savePracticeSetup(key, setup) {
  try { const all = JSON.parse(localStorage.getItem(PSET_KEY) || '{}'); all[key] = setup; localStorage.setItem(PSET_KEY, JSON.stringify(all)); } catch (e) { /* */ }
}

// ---------------- タイムアタック記録 ----------------
// PRACTICE：首都高 C1 に一度行ったか（FREE RUN の街のポーズメニューから C1 へ移動できるようになる）
const C1_KEY = 'ibr_c1_visited';
export function practiceC1Visited() { try { return localStorage.getItem(C1_KEY) === '1'; } catch (e) { return false; } }
export function markPracticeC1Visited() { try { localStorage.setItem(C1_KEY, '1'); } catch (e) { /* */ } }

export function loadRecords() {
  try { return JSON.parse(localStorage.getItem(REC_KEY) || '{}'); } catch (e) { return {}; }
}

// 今のルール（物理の版）の記録だけ（rule：true）／旧ルールの記録だけ（false）
export const ruleRecords = (list, rule = true) => (list || []).filter((r) => oldRule(r) !== rule);
// 記録の仕様の印（中-5）：純正のままなら 'stock'、パーツを替えていれば装着の指紋。同じ車種でもチューンの違う記録を混ぜない
export function tuneKey(carId, equipped) {
  const stock = CARS[carId]?.stock || {}, eq = equipped || {};
  const cats = [...new Set([...Object.keys(stock), ...Object.keys(eq)])].sort();
  if (cats.every((c) => (eq[c] || null) === (stock[c] || null))) return 'stock';
  let h = 0; for (const ch of cats.map((c) => `${c}=${eq[c] || ''}`).join(';')) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return 't' + (h >>> 0).toString(36);
}
export const sameTune = (r, carId, tk) => r.carId === carId && (r.tune == null || tk == null || r.tune === tk);

// 読み込んだゴーストの記録が使える形か（中-4：壊れたファイルで記録画面が落ちないように）
export function validGhostRecord(r) {
  const fin = (x) => Number.isFinite(x) && x > 0;
  return !!r && fin(r.best) && fin(r.total) && Array.isArray(r.laps) && r.laps.length > 0 && r.laps.length <= 50 && r.laps.every(fin)
    && Array.isArray(r.sectors) && r.sectors.length === r.laps.length && r.sectors.every((q) => Array.isArray(q) && q.length <= 8 && q.every((x) => x == null || Number.isFinite(x)))
    && (r.invalid == null || (Array.isArray(r.invalid) && r.invalid.every((i) => Number.isInteger(i) && i >= 0 && i < r.laps.length)))
    && bestLapIndex(r) >= 0 && !!CARS[r.carId];
}

// 走路外の周（第6段階 H1）：TIME ATTACK で4輪とも白線の外に出た周は INVALID。rec.invalid に周の番号（0 から）を持つ。
// 周の表には残すが、ベスト・ゴースト・コースレコード・理論ベストには使わない（以前の記録は invalid が無い＝全部の周が有効）
export const lapValid = (r, i) => !(Array.isArray(r?.invalid) && r.invalid.includes(i));
// ベストラップの周の番号（有効な周の中で。ゴースト・記録の表の区間タイムに使う）
export const bestLapIndex = (r) => (r?.laps || []).findIndex((l, i) => l === r.best && lapValid(r, i));
// 有効な周の中のベスト（無ければ null）
export function validBest(laps, invalid = []) {
  const v = (laps || []).filter((l, i) => Number.isFinite(l) && !invalid.includes(i));
  return v.length ? Math.min(...v) : null;
}
// 理論ベスト（第6段階 M6）：有効な周の区間（S1・S2・S3）ごとのベストの合計。recs：[{ sectors, invalid }]（記録・今の走り）。
// どれかの区間に有効なタイムが1つも無ければ null
export function theoBest(recs) {
  const best = [];
  for (const r of recs || []) (r?.sectors || []).forEach((q, i) => {
    if (!lapValid(r, i) || !Array.isArray(q) || q.length < 3) return;
    q.slice(0, 3).forEach((x, k) => { if (Number.isFinite(x) && x > 0 && !(best[k] <= x)) best[k] = x; });
  });
  return best.length === 3 && best.every(Number.isFinite) ? best[0] + best[1] + best[2] : null;
}

// コースレコード・順位・自己ベストに使う記録：今のルールの、自分で走った記録だけ（B2：読み込んだゴーストは版 pv を信用せず、数えない）
export const courseRecords = (list) => ruleRecords(list).filter((r) => !r.imported);
// 表の並び：自分の今のルールの記録 → 自分の旧ルールの記録 → 読み込んだゴースト
const recGroup = (r) => (r.imported ? 2 : oldRule(r) ? 1 : 0);

// 読み込んだゴーストの速さの検証（B2）。ありえない記録なら理由の文、問題なければ ''。
// lapLen：1周（峠は計測区間）の長さ[m]。replay：{ rate, frames, stride, data, lead }
// - どの周も「1周の長さ ÷ 360km/h」より速くない
// - 周の合計 ≒ TOTAL、各周のセクターの合計 ≒ その周（±0.05秒）
// - リプレイの長さ（frames ÷ rate）≒ TOTAL ＋ lead（±2秒）
// - course があれば：位置がコースの上・速さが車の最高速の目安以下（ghostTrackImplausible）
export const GHOST_VMAX = 360 / 3.6;
export function ghostImplausible(rec, replay, lapLen, course = null) {
  const fin = (x) => Number.isFinite(x);
  if (!(lapLen > 0)) return 'コースの長さが分かりません';
  const minLap = lapLen / GHOST_VMAX;
  if (!(rec.best >= minLap) || rec.laps.some((l) => !(l >= minLap))) return `ありえない速さです（この長さ ${(lapLen / 1000).toFixed(2)}km は 360km/h でも ${minLap.toFixed(1)} 秒かかります）`;
  if (rec.best !== validBest(rec.laps, rec.invalid || [])) return 'ベストラップが周回の記録と合いません'; // 走路外の周（INVALID）は除いたベスト
  const sum = rec.laps.reduce((a, b) => a + b, 0);
  if (Math.abs(sum - rec.total) > 0.05) return `周の合計（${sum.toFixed(3)}）と TOTAL（${rec.total.toFixed(3)}）が合いません`;
  for (let i = 0; i < rec.laps.length; i++) {
    const q = (rec.sectors[i] || []).filter(fin);
    const ss = q.reduce((a, b) => a + b, 0);
    if (q.some((x) => x <= 0) || ss > rec.laps[i] + 0.05 || (q.length >= 3 && Math.abs(ss - rec.laps[i]) > 0.05)) return `${i + 1}周目のセクターの合計が周のタイムと合いません`;
  }
  const rate = replay?.rate, frames = replay?.frames, lead = fin(replay?.lead) ? replay.lead : 0;
  if (!(rate > 0) || !(frames > 0) || !replay.data || replay.data.length < frames * (replay.stride || 1)) return 'リプレイの中身が足りません';
  const dur = frames / rate;
  if (Math.abs(dur - (rec.total + lead)) > 2) return `リプレイの長さ（${dur.toFixed(1)}秒）が TOTAL（${rec.total.toFixed(1)}秒）と合いません`;
  return course ? ghostTrackImplausible(replay, course) : '';
}

// 読み込んだゴーストの走りの検証（B2 の続き）：リプレイの位置がコースの上か・速さが車の最高速を超えていないか
// 車の最高速の目安[m/s]：レブリミット（limiter）での最終ギアの速さと、最大出力と空気抵抗の釣り合う速さの小さい方。
//   駆動の損失・転がり抵抗を入れないので、平地では物理の最高速より少し高い（全28車種の純正とフルチューンで、物理の 0.89〜0.99 倍。tools/records_test.mjs）
//   downhill（峠）：下り坂は空気抵抗の釣り合いより速くなりうるので、レブリミットの速さだけで決める
export function ghostTopSpeed(spec, { downhill = false } = {}) {
  const vGear = (spec.limiter * 2 * Math.PI * spec.tireRadius) / 60 / (Math.min(...spec.gears) * spec.final);
  const vDrag = Math.cbrt((spec.maxPowerKW * 1000) / (0.5 * 1.2 * spec.cd * spec.area));
  return downhill ? vGear : Math.min(vGear, vDrag);
}
export const GHOST_V_TOL = 1.05; // 最高速の目安の 5% 増しまで
export const GHOST_OFF_M = 6; // コースの走れる幅（壁まで）から外れてよい距離[m]
export const GHOST_WIN = 0.5; // 位置から速さを出す区間[秒]（記録の取りこぼしで同じ位置が続くことがあるので、1コマではなく区間で）
// course：{ vTop: 最高速の目安[m/s], offCourse(x, z): コースの走れる範囲からの距離[m]（負＝中）}。ありえなければ理由の文
export function ghostTrackImplausible(replay, { vTop, offCourse }) {
  const d = replay.data, S = replay.stride || 19, n = replay.frames, rate = replay.rate;
  const vLim = vTop > 0 ? vTop * GHOST_V_TOL : Infinity, kmh = (v) => Math.round(v * 3.6);
  const W = Math.max(1, Math.round(GHOST_WIN * rate));
  for (let i = 0; i < n; i++) {
    const x = d[i * S], z = d[i * S + 1], vu = d[i * S + 9];
    if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(vu)) return `リプレイの ${(i / rate).toFixed(1)} 秒の位置が壊れています`;
    if (Math.abs(vu) > vLim) return `この車の最高速（約 ${kmh(vTop)}km/h）を超えています（${(i / rate).toFixed(1)} 秒で ${kmh(Math.abs(vu))}km/h）`;
    if (i >= W) {
      const v = Math.hypot(x - d[(i - W) * S], z - d[(i - W) * S + 1]) / (W / rate);
      if (v > vLim + 1) return `この車の最高速（約 ${kmh(vTop)}km/h）を超える動きです（${(i / rate).toFixed(1)} 秒で ${kmh(v)}km/h 相当）`;
    }
    if (offCourse) {
      const off = offCourse(x, z);
      if (!(off <= GHOST_OFF_M)) return `リプレイの ${(i / rate).toFixed(1)} 秒の位置がコースから外れています（${off >= 50 ? '50m 以上' : `${off.toFixed(0)}m`}）`;
    }
  }
  return '';
}
// コースの走れる範囲からの距離（getCoursePath(layout).corridor から）。立体交差の高さの絞り込み（levelY）は外して、どの高さの路面でもよい
export function corridorOffCourse(corridor) {
  return (x, z) => {
    const lv = corridor.levelY; corridor.levelY = null;
    try { const q = corridor.query(x, z); return q.far ? 50 : q.d; } finally { corridor.levelY = lv; }
  };
}

// 記録を消す（B2：記録画面の削除。importedOnly のときは読み込んだゴーストだけ）。戻り値：消したか
export function deleteRecord(layoutKey, id, { importedOnly = true } = {}) {
  const all = loadRecords(), list = all[layoutKey] || [];
  const i = list.findIndex((r) => r.id === id && (!importedOnly || r.imported));
  if (i < 0) return false;
  list.splice(i, 1);
  all[layoutKey] = list;
  try { localStorage.setItem(REC_KEY, JSON.stringify(all)); } catch (e) { return false; }
  deleteReplay(id);
  return true;
}

export function addRecord(layoutKey, rec) {
  const all = loadRecords();
  const list = all[layoutKey] || [];
  if (rec.imported) delete rec.pv; // 読み込んだゴーストの版は信用しない（書き出したときの版は srcPv に残すだけ）
  else if (rec.pv == null) rec.pv = PHYS_VER;
  list.push(rec);
  list.sort((a, b) => recGroup(a) - recGroup(b) || a.best - b.best); // 今のルールの記録が先、旧ルール、読み込んだゴーストは後ろ
  // 全体の上位20件に加えて、車種ごとの上位5件も残す（車種で絞り込めるように。B2）
  const per = {}, keep = [], removed = [];
  // 読み込んだゴーストは別枠（最新の5件まで）：自分の記録の枠を押し出さない
  let own = 0;
  const impKeep = new Set(list.filter((r) => r.imported).sort((a, b) => String(b.id).localeCompare(String(a.id))).slice(0, 5));
  list.forEach((r) => {
    if (r.imported) { (impKeep.has(r) ? keep : removed).push(r); return; }
    const n = (per[r.carId] = (per[r.carId] || 0) + 1); (own++ < 20 || n <= 5 ? keep : removed).push(r);
  });
  list.length = 0; list.push(...keep);
  all[layoutKey] = list;
  try { localStorage.setItem(REC_KEY, JSON.stringify(all)); } catch (e) { /* */ }
  for (const r of removed) deleteReplay(r.id);
  return courseRecords(list).indexOf(rec); // 順位：自分の今のルールの記録の中で（読み込んだゴーストは数えない）
}

// ---------------- ARCADE の記録（メダル） ----------------
// ストーリーのセーブとは別のキー。{ cup: { [カップid]: { [Lv]: { pos, pts, car, date } } }, course: { [レイアウト key]: { [Lv]: { pos, car, date } } } }
// pos はいちばん良い順位（1＝金・2＝銀・3＝銅）
const ARCADE_KEY = 'ibr.arcade.v1';
export function loadArcadeRecords() {
  try { const r = JSON.parse(localStorage.getItem(ARCADE_KEY) || '{}'); return { cup: r.cup || {}, course: r.course || {} }; } catch (e) { return { cup: {}, course: {} }; }
}
// kind：'cup' | 'course'。前より良い順位のときだけ書き換える。戻り値：更新したか
export function recordArcade(kind, key, lv, pos, extra = {}) {
  if (!pos) return false;
  const all = loadArcadeRecords();
  const byKey = (all[kind][key] ||= {});
  const prev = byKey[lv];
  if (prev && prev.pos <= pos) return false;
  byKey[lv] = { pos, ...extra, date: Date.now() };
  try { localStorage.setItem(ARCADE_KEY, JSON.stringify(all)); } catch (e) { /* */ }
  return true;
}

// ---------------- リプレイ（IndexedDB） ----------------
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      if (!window.indexedDB) { rej(new Error('no idb')); return; }
      const r = indexedDB.open('ibr-replays', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('replays');
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  return dbp;
}

export async function putReplay(id, replay) {
  try {
    const d = await db();
    await new Promise((res, rej) => {
      const tx = d.transaction('replays', 'readwrite');
      tx.objectStore('replays').put(replay, id);
      tx.oncomplete = res; tx.onerror = () => rej(tx.error);
    });
    return true;
  } catch (e) { return false; }
}

export async function getReplay(id) {
  try {
    const d = await db();
    return await new Promise((res, rej) => {
      const r = d.transaction('replays').objectStore('replays').get(id);
      r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error);
    });
  } catch (e) { return null; }
}

export async function deleteReplay(id) {
  try {
    const d = await db();
    d.transaction('replays', 'readwrite').objectStore('replays').delete(id);
  } catch (e) { /* */ }
}

export function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

export function fmtMoney(v) { return '¥' + Math.round(v).toLocaleString('ja-JP'); }
// 戦績の表示（第5段階 #1 の続き）：「3勝1敗・撃破1人」。以前は再戦の勝ちが表示から抜けて、負けだけ数えて「1勝1敗」になっていた
//   勝ち負けは再戦を含む。撃破（倒したライバルの人数）は別に出す（data/record.js）
import { totalWins, defeatedCount } from './data/record.js';
export { totalWins, defeatedCount };
export const winsText = (st) => `${totalWins(st)}勝・撃破${defeatedCount(st)}人`;
export const recordText = (st) => `${totalWins(st)}勝${st?.losses || 0}敗・撃破${defeatedCount(st)}人`;
export const recordHtml = (st) => `戦績 <b>${totalWins(st)}</b>勝 ${st?.losses || 0}敗　撃破 <b>${defeatedCount(st)}</b>人`;

// サーキット（筑波・鈴鹿・富士）の自己ベストラップ（ガレージのタイムランキング用）
// src: 'trackday'（走行会）／'practice'・'qualify'・'race'（サーキットレース）。pwr はその時の車のパワーウェイトレシオ（クラス表示）
export function recordCircuitLap(st, key, time, car, src, pwr) {
  st.circuitLaps ||= {};
  const prev = st.circuitLaps[key];
  if (prev && prev.time <= time) return false;
  st.circuitLaps[key] = { time: +time.toFixed(3), carId: car.carId, pwr: pwr != null ? +pwr.toFixed(2) : null, src, date: new Date().toISOString() };
  return true;
}
// サーキットの平均ラップ（スケジュールの目的②の目安と比べる）。laps：その走行（走行会・プラクティス・予選・決勝）の周回の一覧
// ピットや渋滞の周を除くため、その走行のベストの 107% 以内の周だけを平均する（3周以上）。いちばん速い平均を残す
export function recordCircuitAvg(st, key, laps, car) {
  if (!laps || laps.length < 3) return false;
  const best = Math.min(...laps), ok = laps.filter((t) => t <= best * 1.07);
  if (ok.length < 3) return false;
  const avg = ok.reduce((a, b) => a + b, 0) / ok.length;
  st.circuitAvg ||= {};
  const prev = st.circuitAvg[key];
  if (prev && prev.avg <= avg) return false;
  st.circuitAvg[key] = { avg: +avg.toFixed(3), n: ok.length, carId: car.carId, date: new Date().toISOString() };
  return true;
}
