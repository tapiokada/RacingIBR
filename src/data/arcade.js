// ARCADE：好きなサーキットで、ストーリーのライバル最大7台とレース（決勝だけ・スタンディングスタート）
import { LAYOUTS, STORY_CIRCUIT_LAYOUTS } from './map.js';
import { ALL_RIVALS, RIVAL_BY_ID } from './rivals.js';
import { RACE_FORMAT } from './races.js';
import { buildSpec, refreshSpecStats } from '../physics/spec.js';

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
// 0.5 段までは誤差として数えない。最大 6 段）、その分だけ AI の腕前を上げ（1段 +0.006、上限 1.0）、
// 他車との横の間隔の余裕を詰める（1段 −8%、下限 0.35＝攻撃的な性格と同じ）。顔ぶれが足りているときは 0（何も変えない）
export function arcadeBoost(level, playerRating, rivals) {
  if (!rivals?.length) return 0;
  const avg = rivals.reduce((a, id) => a + rivalRating(id), 0) / rivals.length;
  const b = Math.log(levelTarget(playerRating, level) / avg) / Math.log(1.1) - 0.5;
  return Math.round(Math.max(0, Math.min(6, b)) * 100) / 100;
}
export const boostSkill = (skill, b) => (b > 0 ? Math.min(1, skill + 0.006 * b) : skill);
// 腕前の上乗せだけでは速さがほとんど変わらない（再採点：+0.036 で 0.3% 未満）ので、車にも上乗せ：1段ごとにグリップ +1.2%・出力 +2%（最大 6 段で +7.2%・+12%）
export function boostSpec(sp, b) {
  if (!(b > 0)) return sp;
  sp.mu *= 1 + 0.012 * b;
  sp._bore *= 1 + 0.02 * b; // naTorque が読むトルクの倍率（同じ諸元を書き換える）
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
export const condText = (c) => [c.night ? '夜' : '昼', `摩耗${c.wear ? 'ON' : 'OFF'}`, `燃料${c.fuel ? 'ON' : 'OFF'}`].join('・');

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
