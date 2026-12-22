// ARCADE：好きなサーキットで、ストーリーのライバル最大7台とレース（決勝だけ・スタンディングスタート）
import { LAYOUTS, STORY_CIRCUIT_LAYOUTS } from './map.js';
import { ALL_RIVALS, RIVAL_BY_ID } from './rivals.js';
import { RACE_FORMAT } from './races.js';
import { buildSpec, refreshSpecStats } from '../physics/spec.js';
import { CARS } from './cars.js';
import { PITS } from './pits.js';

// コース：実在のサーキット（ストーリーのサーキットレースと同じ）＋ ニュルブルクリンク（GP・北コース・24時間耐久の2種。メニューでは1つにまとめる）
// ＋ 尼崎の SAKABE CIRCUIT・横浜GPコース（順走・逆走）
const NRING_ORDER = ['nring_gp', 'nring_ns', 'nring_24h', 'nring_24ha'];
const NRING = NRING_ORDER.map((k) => LAYOUTS.find((L) => L.key === k)).filter(Boolean)
  .map((L) => ({ ...L, base: 'nring', baseName: 'ニュルブルクリンク', dirName: L.baseName }));
export const ARCADE_LAYOUTS = [...STORY_CIRCUIT_LAYOUTS, ...NRING, ...LAYOUTS.filter((L) => L.base === 'ama_sakabe' || L.base === 'yk_gp')];
// 周回数の初期値：サーキットレースの規定周回、街のコースはタイムアタックの周回
export const defaultLaps = (L) => RACE_FORMAT[L.course.circuit]?.laps || L.course.laps || 3;
export const MAX_RIVALS = 7;
export const GRID_MODES = [
  { id: 'last', name: '最後尾から', desc: 'ライバルは戦闘力の高い順に前から並ぶ' },
  { id: 'pole', name: 'ポールポジションから', desc: 'ライバルは戦闘力の高い順に後ろへ' },
  { id: 'rating', name: '戦闘力順', desc: '自分も含めて戦闘力の高い順に前から' },
  { id: 'random', name: 'ランダム', desc: 'スタートのたびにくじ引き' },
];

const ratingCache = {};
export function rivalRating(id) {
  if (ratingCache[id] == null) { const r = RIVAL_BY_ID[id]; ratingCache[id] = buildSpec(r.car, r.parts, r.setup || null).rating; }
  return ratingCache[id];
}

// 自動で選ぶ：強さ Lv1〜10。Lv5 は自分の車の戦闘力に近いライバル、1段ごとに戦闘力の目安を約 10% ずつ上下
// （Lv1 は約 0.68 倍、Lv10 は約 1.6 倍）。目安に近い順に、少しばらつきを入れて選ぶ。keep：残すライバル
export const levelTarget = (playerRating, level) => playerRating * Math.pow(1.1, level - 5);
export function autoRivals(n, level, playerRating, keep = []) {
  const target = levelTarget(playerRating, level);
  const pool = ALL_RIVALS.filter((r) => !keep.includes(r.id))
    .map((r) => ({ id: r.id, d: Math.abs(Math.log(rivalRating(r.id) / target)) + Math.random() * 0.05 }))
    .sort((a, b) => a.d - b.d);
  return [...keep, ...pool.slice(0, Math.max(0, n - keep.length)).map((x) => x.id)];
}

// 強さの上乗せ（上位の Lv の区別）：自分の車が強いと、目安の戦闘力がライバルの最大（1622）を超えて同じ顔ぶれになり、
// Lv9 と Lv10 が同じになる。選んだライバルの戦闘力の平均が目安に届かない分を Lv の段数で数え（目安の 1.1 倍ごとに 1 段。
// 0.5 段までは誤差として数えない。最大 BOOST_MAX＝8 段。以前は 6 段で Lv9 と Lv10 が同じ上乗せになることがあった）、その分だけ AI の腕前を上げ（1段 +0.008、0.99 まで。
// 上位のライバルは 0.95〜0.98 で、走りの計算（aiplan.js の planMargins）は 0.97 で頭打ちだったので、上乗せした車だけ 0.99 まで限界の近さに出す：boostPlanS）、
// 他車との横の間隔の余裕を詰める（1段 −8%、下限 0.35＝攻撃的な性格と同じ）。顔ぶれが足りているときは 0（何も変えない）
export const BOOST_MAX = 8;
export function arcadeBoost(level, playerRating, rivals) {
  if (!rivals?.length) return 0;
  const avg = rivals.reduce((a, id) => a + rivalRating(id), 0) / rivals.length;
  const b = Math.log(levelTarget(playerRating, level) / avg) / Math.log(1.1) - 0.5;
  return Math.round(Math.max(0, Math.min(BOOST_MAX, b)) * 100) / 100;
}
// 腕前の上乗せだけでは速さがほとんど変わらない（再採点：+0.036 で 0.3% 未満）ので、車にも上乗せ：1段ごとにトルク ×(1+BOOST.pwr)（段数ぶん掛けていく）と
// 軽量化（車重 −BOOST.mass×段数。−15%＝BOOST.massMax まで）。グリップ・ブレーキの容量は上げない：以前は 1段ごとに ×1.05 で 8段 ×1.48 になり、
// ストリートタイヤで 1.4G 曲がる車になっていた（実車で無理のない「パワーと軽さ」の差にする。軽いぶん曲がる・止まる速さも少し上がる）。
// 1段の差（つくば・node tools/arcade_level_test.mjs。2・3周目の平均）：Lv6→7 0.95%・7→8 0.84%・8→9 0.61%・9→10 0.77%（鈴鹿 Lv8→9 0.93%・9→10 0.88%）。
// 前の版（車重 1段 −3.3%・腕前 +0.006）は同じ測り方で つくば 1.14・0.83・0.84・0.61%、鈴鹿 0.80・0.82%。グリップを上げていたとき（約 2%）より小さく、
// 目安の 1.5% には届かない（上位のライバルの車はコーナーで決まり、トルク +30% でもつくばのラップは 0.6〜3%、車重 −15% で約 2% しか縮まない。腕前 0.97→0.99 は 0.2%）。
// 車重は 1段 −3%（Lv10 の約 4.6 段で上限の −15% に届かないように。以前の −3.3% では Lv10 で上限に当たり、Lv9→10 の差が縮んでいた）
export const BOOST = { pwr: 0.08, mass: 0.03, massMax: 0.15, skill: 0.008, skillMax: 0.99 };
export const boostPlanS = (b) => (b > 0 ? 1.12 : undefined); // RaceAI の planS（aiplan.js の planMargins の sMax。上乗せした腕前 0.97〜0.99 を限界の近さに出す）
export const boostSkill = (skill, b) => (b > 0 ? Math.max(skill, Math.min(BOOST.skillMax, skill + BOOST.skill * b)) : skill);
export const boostPower = (b) => (b > 0 ? Math.pow(1 + BOOST.pwr, b) : 1);
export const boostMass = (b) => (b > 0 ? 1 - Math.min(BOOST.massMax, BOOST.mass * b) : 1);
export function boostSpec(sp, b) {
  if (!(b > 0)) return sp;
  sp._bore *= boostPower(b); // naTorque が読むトルクの倍率（同じ諸元を書き換える）
  sp.mass *= boostMass(b); // 軽量化（車体の重さ。ばね・ダンパーは純正のまま）
  return refreshSpecStats(sp);
}
export const boostMargin = (margin, b) => (b > 0 ? Math.max(0.35, (margin ?? 0.8) * (1 - 0.08 * b)) : margin);

// シングルレースのメダルの条件：ライバル7台を今の強さで自動で選ぶ・周回数が規定（defaultLaps）以上・ポールポジションからではない
// （スタート位置が「最後尾から」か「戦闘力順」で、戦闘力順でも自分が先頭にならないこと。ランダム・ポールは対象外）。
// 戻り値：満たしていない条件の説明（空なら対象）
export function medalMissing({ rivals, rivalsLv, level, laps, layout, grid, playerRating }) {
  const why = [];
  if (rivalsLv !== level || rivals.length !== MAX_RIVALS) why.push('ライバル7台を今の強さで自動で選ぶ');
  if (laps < defaultLaps(layout) || laps > defaultLaps(layout) * 2) why.push(`周回数 ${defaultLaps(layout)}〜${defaultLaps(layout) * 2}周`);
  if (!['last', 'rating'].includes(grid)) why.push('スタート位置は最後尾からか戦闘力順');
  else if (grid === 'rating' && arcadeGrid('rating', rivals, playerRating)[0] === 'player') why.push('戦闘力順で自分がポールになるので最後尾から');
  return why;
}

// グリッド順（'player' とライバルの id。先頭がポール）
export function arcadeGrid(mode, rivals, playerRating) {
  const byRating = [...rivals].sort((a, b) => rivalRating(b) - rivalRating(a));
  if (mode === 'pole') return ['player', ...byRating];
  if (mode === 'rating') return ['player', ...rivals].sort((a, b) => (b === 'player' ? playerRating : rivalRating(b)) - (a === 'player' ? playerRating : rivalRating(a)));
  if (mode === 'random') { const g = ['player', ...rivals]; for (let i = g.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [g[i], g[j]] = [g[j], g[i]]; } return g; }
  return [...byRating, 'player'];
}

// ---------------- 走る条件（B12） ----------------
// 夜（ライセンス試験の夜間走行と同じ描画。自分の車のヘッドライトだけが照らす）・タイヤの摩耗・燃料。雨はなし
export const CONDS = [
  { id: 'night', name: '夜', on: '夜（ヘッドライトだけ）', off: '昼' },
  { id: 'wear', name: 'タイヤの摩耗', on: 'ON（全車のタイヤが減る。ストリートタイヤも）', off: 'OFF（減らない）' },
  { id: 'fuel', name: '燃料', on: 'ON（全車、満タンから実燃費で減る。ピットロードのあるコースは給油できる）', off: 'OFF（減らない）' },
];
export const condText = (c) => [c.night ? '夜' : '昼', `摩耗${c.wear ? 'ON' : 'OFF'}`, `燃料${c.fuel ? `ON（${fuelLoadName(c.fuelLaps)}）` : 'OFF'}`].join('・');

// ---------------- 燃料の積み込み（B12 #15） ----------------
// 燃料 ON のとき、積む量を「X周分」から選ぶ（全車同じ）。2〜3周のカップでも給油（か燃費走行）の判断が要るように。0＝満タン。
// ピットロードの無いコース（街のコース・ニュル北コースなど）は給油できないので満タン
export const FUEL_LOADS = [0, 1.5, 2.5, 3.5, 5];
export const fuelLoadName = (x) => (x ? `${x}周分` : '満タン');
export const canRefuel = (L) => !!PITS[L.course.circuit];
// 車種ごとの 1km あたりの燃料 [L/km]（純正・中級 AI の走り。つくばと鈴鹿の 2〜3周目の平均。tools/arcade_fuel_table.mjs で測った値）
export const FUEL_KM = { '86-GR': 0.31, 'WRX-IMP': 0.492, 'RS-RS': 0.208, 'SWIFT-S': 0.27, '80-Supra': 0.497, 'BRZ-ZD': 0.313, 'S2K-AP': 0.298, 'EVO-IX': 0.456, 'Z-32': 0.465, 'R34-GTR': 0.496, 'RX7-FD': 0.429, 'RX7-FC': 0.357, 'NSX-NA1': 0.358, 'NSX-NA2': 0.368, 'R32-GTR': 0.471, 'R33-GTR': 0.484, 'R35-GTR': 0.666, '180-SX': 0.357, 'R30-RS': 0.326, 'EK9-CTR': 0.229, 'AE86-LV': 0.194, 'E30-325': 0.246, 'CAYMAN-S': 0.371, 'M3-E46': 0.417, 'MEGANE-RS': 0.432, 'GT3-997': 0.452, 'GOLF-GTI': 0.392, 'GOLF-R': 0.454 };
const stockPS = {};
// 1周あたりの燃料の見積もり [L]：車種の値 × 出力の比（チューンした車は多く使う。0.8 乗）× 1周目のスタートの分 4%
export function fuelPerLapEst(carId, spec, lengthM) {
  stockPS[carId] ??= buildSpec(carId, CARS[carId].stock, null).maxPowerPS;
  return (FUEL_KM[carId] ?? 0.42) * Math.pow(spec.maxPowerPS / stockPS[carId], 0.8) * (lengthM / 1000) * 1.04;
}
// 積む量 [L]：X周分＋0.3L（タンクまで）。laps＝0 は満タン
export const fuelLoad = (laps, perLap, tank) => (laps ? Math.min(tank, Math.round((laps * perLap + 0.3) * 10) / 10) : tank);

// ---------------- メダル ----------------
export const MEDALS = { 1: { id: 'gold', name: '金' }, 2: { id: 'silver', name: '銀' }, 3: { id: 'bronze', name: '銅' } };
export const medalOf = (pos) => MEDALS[pos] || null;
// 記録 { [Lv]: { pos } } → 「Lv5 金・Lv7 銅」（メダルのあるものだけ。Lv の小さい順）
export function medalText(byLv, lvName = (lv) => `Lv${lv}`) {
  if (!byLv) return '';
  return Object.keys(byLv).map(Number).sort((a, b) => a - b).filter((lv) => medalOf(byLv[lv].pos)).map((lv) => `${lvName(lv)} ${medalOf(byLv[lv].pos).name}`).join('・');
}

// ---------------- カップ戦（B12） ----------------
// 3〜5戦のポイント制。ライバル7台はカップの最初に、レベル（自動で選ぶ強さと同じ Lv）で選んで最後まで同じ顔ぶれ。
// 第1戦のグリッドは戦闘力順、第2戦からはポイントの少ない順に前から（リバースグリッド）。最後まで走るとカップの順位で金・銀・銅
export const CUP_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
export const CUP_LEVELS = [
  { lv: 3, name: 'ビギナー' },
  { lv: 5, name: 'ノーマル' },
  { lv: 7, name: 'エキスパート' },
  { lv: 9, name: 'マスター' },
];
export const cupLevelName = (lv) => CUP_LEVELS.find((L) => L.lv === lv)?.name || `Lv${lv}`;
const R = (key, laps) => ({ key, laps });
export const CUPS = [
  { id: 'kanto', name: '関東サーキットカップ', desc: '短いコースを3戦。はじめての人に', races: [R('tsukuba_2000', 3), R('sodegaura_gp', 3), R('motegi_gp', 2)] },
  { id: 'street', name: 'ストリートサーキットカップ', desc: '街の中の特設コースを4戦（尼崎・横浜。順走と逆走）', races: [R('ama_sakabe_f', 2), R('yk_gp_f', 2), R('ama_sakabe_r', 2), R('yk_gp_r', 2)] },
  { id: 'japan', name: 'ジャパンサーキットシリーズ', desc: '国内の6サーキットから5戦', races: [R('tsukuba_2000', 3), R('sugo_gp', 2), R('fuji_gp', 2), R('motegi_gp', 2), R('suzuka_gp', 2)] },
  { id: 'world', name: 'ワールドチャレンジ', desc: '鈴鹿・富士からニュルブルクリンクへ。最終戦は北コース1周', races: [R('suzuka_gp', 2), R('fuji_gp', 2), R('nring_gp', 2), R('nring_ns', 1)] },
];
export const CUP_BY_ID = Object.fromEntries(CUPS.map((c) => [c.id, c]));
export const cupLayout = (key) => ARCADE_LAYOUTS.find((L) => L.key === key);
const SHORT = { tsukuba_2000: 'つくば', suzuka_gp: '鈴鹿', fuji_gp: '富士', sodegaura_gp: '袖ヶ浦', motegi_gp: '茂木', sugo_gp: '菅生', nring_gp: 'ニュルGP', nring_ns: 'ニュル北', ama_sakabe_f: 'SAKABE', ama_sakabe_r: 'SAKABE 逆', yk_gp_f: '横浜GP', yk_gp_r: '横浜GP 逆' };
export const cupRaceName = (key) => SHORT[key] || cupLayout(key).name;

// カップの状態（タイトルに戻っても残す。途中でやめたら捨てる＝記録しない）
export function newCup(cupId, lv, car, playerRating, cond) {
  return { id: cupId, lv, car, cond: { ...cond }, rivals: autoRivals(MAX_RIVALS, lv, playerRating), idx: 0, results: [], recorded: false, playerRating };
}
// 1戦の結果を記録する。order：ゴールした順の id（'player' を含む）、dnf：リタイアの id
export function addCupResult(cup, order, dnf = []) {
  cup.results.push({ key: CUP_BY_ID[cup.id].races[cup.idx].key, order: [...order], dnf: [...dnf] });
  cup.idx++;
}
export const cupDone = (cup) => cup.idx >= CUP_BY_ID[cup.id].races.length;
export const racePoints = (pos) => (pos ? CUP_POINTS[pos - 1] || 0 : 0);

// 順位表：ポイントの多い順。同点は優勝の数 → 2位の数 …（良い順位を多く取った方）→ 最後のレースの順位
export function cupStandings(cup) {
  const ids = ['player', ...cup.rivals];
  const rows = ids.map((id) => ({ id, pts: 0, pos: [], count: new Array(9).fill(0) }));
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  for (const res of cup.results) {
    for (const id of ids) {
      const i = res.order.indexOf(id), p = i >= 0 ? i + 1 : null;
      byId[id].pos.push(p);
      byId[id].pts += racePoints(p);
      if (p) byId[id].count[p - 1]++;
    }
  }
  const last = cup.results[cup.results.length - 1];
  const lastPos = (id) => { const i = last ? last.order.indexOf(id) : -1; return i >= 0 ? i : 99; };
  rows.sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    for (let k = 0; k < 8; k++) if (b.count[k] !== a.count[k]) return b.count[k] - a.count[k];
    return lastPos(a.id) - lastPos(b.id);
  });
  return rows;
}

// 次のレースのグリッド（先頭がポール）：第1戦は戦闘力順、第2戦からはポイントの少ない順に前から
export function cupGrid(cup) {
  if (!cup.results.length) return arcadeGrid('rating', cup.rivals, cup.playerRating);
  return cupStandings(cup).map((r) => r.id).reverse();
}

// ---------------- カップの解放とごほうび（B12 #39） ----------------
// カップは上から順に開く：前のカップでメダル（銅以上。どのレベルでも）を取ると次のカップが開く。最初のカップはいつでも遊べる。
// メダルを取ったカップは、そのカップのカラーリング（ゼッケン・帯の色・ボディの色）が ARCADE で使えるようになる。
// メダルの記録（save.js の loadArcadeRecords().cup）から決めるので、以前のセーブでメダルを取っていたカップの次も開いている
export const cupMedaled = (cupRec, id) => Object.values(cupRec?.[id] || {}).some((r) => r && r.pos >= 1 && r.pos <= 3);
export function cupUnlocked(cupRec, id) {
  const i = CUPS.findIndex((c) => c.id === id);
  return i <= 0 || cupMedaled(cupRec, CUPS[i - 1].id);
}
// カラーリング（架空のスポンサー。render/livery.js の applyLivery の形）。color：ボディの色
export const CUP_LIVERIES = {
  kanto: { name: '関東サーキットカップ', color: '#f4f4f0', livery: { num: '7', team: 'KANTO CUP', main: 'HAYASE OIL', sponsors: ['HAYASE OIL', 'KANTO CUP', 'TSURUMI BRAKES'], stripe: '#1f6fe0', accent: '#0b1c3a' } },
  street: { name: 'ストリートサーキットカップ', color: '#1b1d22', livery: { num: '23', team: 'STREET CUP', main: 'MINATOYA', sponsors: ['MINATOYA', 'STREET CUP', 'KOBAN WHEELS'], stripe: '#ff7a00', accent: '#ffd21a' } },
  japan: { name: 'ジャパンサーキットシリーズ', color: '#c8102e', livery: { num: '1', team: 'JAPAN SERIES', main: 'SAKURADA', sponsors: ['SAKURADA', 'JAPAN SERIES', 'OHNUMA PARTS'], stripe: '#ffffff', accent: '#111111' } },
  world: { name: 'ワールドチャレンジ', color: '#0f5132', livery: { num: '99', team: 'WORLD CHALLENGE', main: 'EIFEL-WERK', sponsors: ['EIFEL-WERK', 'WORLD CHALLENGE', 'NORDHAUS'], stripe: '#e8c15a', accent: '#0a0a0a' } },
};
export const unlockedLiveries = (cupRec) => CUPS.filter((c) => cupMedaled(cupRec, c.id) && CUP_LIVERIES[c.id]).map((c) => c.id);

// ---------------- 遊んだ回数（B12 #16） ----------------
// カップを始めた・最後まで走った回数、シングルレースを始めた・完走した回数（コースごと）。メダルの記録とは別のキー
const STATS_KEY = 'ibr.arcade.stats.v1';
export function loadArcadeStats() {
  try {
    const r = JSON.parse(globalThis.localStorage?.getItem(STATS_KEY) || '{}');
    return { cup: r.cup || {}, single: r.single || {}, singleStarts: r.singleStarts || 0, singleFinishes: r.singleFinishes || 0 };
  } catch (e) { return { cup: {}, single: {}, singleStarts: 0, singleFinishes: 0 }; }
}
// kind：'cupStart' | 'cupFinish'（key＝カップ id）・'singleStart' | 'singleFinish'（key＝レイアウト key）
export function countArcade(kind, key) {
  const S = loadArcadeStats();
  if (kind === 'cupStart' || kind === 'cupFinish') { const c = (S.cup[key] ||= { starts: 0, finishes: 0 }); c[kind === 'cupStart' ? 'starts' : 'finishes']++; }
  else { const c = (S.single[key] ||= { starts: 0, finishes: 0 }); if (kind === 'singleStart') { c.starts++; S.singleStarts++; } else { c.finishes++; S.singleFinishes++; } }
  try { globalThis.localStorage?.setItem(STATS_KEY, JSON.stringify(S)); } catch (e) { /* */ }
  return S;
}
