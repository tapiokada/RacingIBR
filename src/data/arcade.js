// ARCADE：好きなサーキットで、ストーリーのライバル最大7台とレース（決勝だけ・スタンディングスタート）
import { LAYOUTS, STORY_CIRCUIT_LAYOUTS } from './map.js';
import { ALL_RIVALS, RIVAL_BY_ID } from './rivals.js';
import { RACE_FORMAT } from './races.js';
import { buildSpec } from '../physics/spec.js';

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

// グリッド順（'player' とライバルの id。先頭がポール）
export function arcadeGrid(mode, rivals, playerRating) {
  const byRating = [...rivals].sort((a, b) => rivalRating(b) - rivalRating(a));
  if (mode === 'pole') return ['player', ...byRating];
  if (mode === 'rating') return ['player', ...rivals].sort((a, b) => (b === 'player' ? playerRating : rivalRating(b)) - (a === 'player' ? playerRating : rivalRating(a)));
  if (mode === 'random') { const g = ['player', ...rivals]; for (let i = g.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [g[i], g[j]] = [g[j], g[i]]; } return g; }
  return [...byRating, 'player'];
}
