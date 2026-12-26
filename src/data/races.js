// サーキットレース（8台出走）：クラス分けのレギュレーション、参加者の選び方、賞金、ライバルのタイムの見積もり
import { PITS } from './pits.js';
import { ALL_RIVALS, RIVAL_BY_ID } from './rivals.js';
import { STORY_RACE_LAYOUTS } from './map.js';
import { REF_TIMES } from './reftimes.js';
import { getAiLevel } from '../ai.js';
import { buildSpec } from '../physics/spec.js';

// クラス：パワーウェイトレシオ（車両重量kg ÷ 最高出力PS）で分ける
export const CLASSES = [
  { id: 'A', name: 'クラスA（ハイパワー）', max: 3.9, desc: '3.9kg/PS以下', k: 2.5 },
  { id: 'B', name: 'クラスB（ミドル）', max: 5.0, desc: '3.9〜5.0kg/PS', k: 1.6 },
  { id: 'C', name: 'クラスC（ライト）', max: 1e9, desc: '5.0kg/PS超', k: 1.0 },
];
export const classOfPwr = (pwr) => CLASSES.find((c) => pwr <= c.max);
export const pwrOf = (carId, equipped, setup = null) => buildSpec(carId, equipped, setup).pwr;

// 本選の周回数・時間制セッション（プラクティス・予選）の長さ
export const RACE_FORMAT = {
  tsukuba: { laps: 5, k: 1.0 },
  suzuka: { laps: 3, k: 1.5 },
  fuji: { laps: 3, k: 1.35 },
  sodegaura: { laps: 5, k: 1.0 },
  motegi: { laps: 3, k: 1.3 },
  sugo: { laps: 4, k: 1.2 },
  nring_gp: { laps: 3, k: 1.6 },
  nring_24h: { laps: 1, k: 2.0 },
  yk_gp_f: { laps: 3, k: 1.2 },
  ama_sakabe_f: { laps: 2, k: 1.1 },
};
export const SESSION_LEN = { practice: 15 * 60, qualify: 15 * 60 };
export const RACE_LAYOUTS = STORY_RACE_LAYOUTS;

// 参加費・賞金（クラス・サーキットの格で増える）
const BASE_PRIZE = [400000, 250000, 180000, 130000, 100000, 80000, 60000, 50000];
export function raceMoney(cls, circuitId) {
  const k = CLASSES.find((c) => c.id === cls).k * RACE_FORMAT[circuitId].k;
  const r = (v) => Math.round(v / 10000) * 10000;
  return { fee: r(50000 * k), prize: BASE_PRIZE.map((v) => r(v * k)) };
}

// 耐久レース（時間制の決勝。ピットロードのあるサーキットだけ。給油はピットイン）。参加費・賞金は通常の決勝の何倍か
export const ENDURANCE = [
  { min: 24, name: '24分プチ耐久', fee: 1.5, prize: 2 },
  { min: 60, name: '1時間耐久', fee: 2.5, prize: 4 },
];
export const hasPitLane = (circuitId) => !!PITS[circuitId];
export function enduranceMoney(cls, circuitId, min) {
  const E = ENDURANCE.find((x) => x.min === min), m = raceMoney(cls, circuitId);
  const r = (v) => Math.round(v / 10000) * 10000;
  return { fee: r(m.fee * E.fee), prize: m.prize.map((v) => r(v * E.prize)) };
}

let _pwr = null;
const rivalPwr = () => (_pwr ||= Object.fromEntries(ALL_RIVALS.map((r) => [r.id, buildSpec(r.car, r.parts, r.setup || null).pwr])));

function seeded(n) { let s = (n >>> 0) || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 参加者（ライバル n 人）：プレイヤーと同じクラスのライバルから選ぶ。
// 今の勝利数に近い（街で出会う頃合いの）ライバルほど選ばれやすく、毎回少しずつ顔ぶれが変わる（seed：レース出走回数）。
// key（コース）を渡すと、基準ラップが基準の人の ±FIELD_K に入るライバルでそろえる（速さが離れていると、後ろの車が競り合いに加われなかった）。
// 同じクラスで足りないとき・ときどきは、ほかのクラスのタイムが近いライバルも入る。withId：必ず出走する話の相手（クラスが違えば、その人だけ速さが離れる）
export const FIELD_K = 0.03, GUEST = 2;
export function pickEntrants(cls, wins, seed, { key = null, n = 7, withId = null } = {}) {
  const pw = rivalPwr();
  const r = seeded(seed * 7919 + cls.charCodeAt(0));
  const POOL = ALL_RIVALS.filter((x) => !['c1', 'shinkan', 'yokohama', 'nring', 'amagasaki'].includes(x.area)); // 首都高・南横浜・ニュル・尼崎のライバルはサーキットには出ない（参考タイムが無い）
  const sc = new Map(POOL.map((x) => [x, Math.abs((x.minWins || 0) - wins) * 0.25 + r() * 2.2]));
  const inCls = POOL.filter((x) => classOfPwr(pw[x.id]).id === cls).sort((a, b) => sc.get(a) - sc.get(b));
  let list = inCls.slice(0, n);
  if (list.length < n) {
    const c = CLASSES.find((x) => x.id === cls);
    const lo = CLASSES[CLASSES.indexOf(c) - 1]?.max ?? 0;
    const mid = Math.min(c.max, 7) - (Math.min(c.max, 7) - lo) / 2;
    const rest = POOL.filter((x) => !list.includes(x)).sort((a, b) => Math.abs(pw[a.id] - mid) - Math.abs(pw[b.id] - mid));
    list = [...list, ...rest.slice(0, n - list.length)];
  }
  const T = key && REF_TIMES[key];
  if (T && list.every((x) => T[x.id])) {
    const dev = (x, t) => Math.abs(T[x.id] / t - 1), cand = POOL.filter((x) => T[x.id] && x.id !== withId), own = (x) => classOfPwr(pw[x.id]).id === cls;
    const near = (t) => cand.filter((x) => dev(x, t) <= FIELD_K);
    // 基準の人：話の相手が同じクラスならその人。ほかは、±FIELD_K に n 人いるクラスの人から毎回くじ引き（いつも真ん中の人にすると、同じ顔ぶれが続いた）
    const wx = withId && T[withId] ? RIVAL_BY_ID[withId] : null, ms = (wx ? n - 1 : n);
    const bs = list.filter((x) => own(x) && near(T[x.id]).length >= ms), mid = [...list].sort((a, b) => T[a.id] - T[b.id])[list.length >> 1];
    const base = T[wx && own(wx) ? withId : (bs[Math.floor(r() * bs.length)] || mid).id];
    // 選ぶ順：勝利数の近さとばらつき（sc）。ほかのクラスの人は GUEST だけ後ろ（ときどき 1〜2 人混ざる）
    const ok = near(base).sort((a, b) => sc.get(a) + (own(a) ? 0 : GUEST) - sc.get(b) - (own(b) ? 0 : GUEST));
    const rest = cand.filter((x) => !ok.includes(x)).sort((a, b) => dev(a, base) - dev(b, base));
    list = [...ok, ...rest].slice(0, withId ? n - 1 : n);
    if (withId) list.push(RIVAL_BY_ID[withId]);
  }
  return list.map((x) => x.id);
}

// ライバルの基準ラップ（単独・ミスなしのフライングラップ。tools/reftimes.mjs で計算）
// 特級・超級（ニュル24h）は中級の基準ラップより速い（tools/nring_ai_study.mjs で全ニュルライバルを測った平均）
export const ULTRA_REF_K = { special: 0.95, super: 0.875 };
export function refLap(layoutKey, rivalId) {
  const t = REF_TIMES[layoutKey]?.[rivalId] ?? null;
  const k = ULTRA_REF_K[getAiLevel()];
  return t != null && k && /^nring_24h/.test(layoutKey) ? t * k : t;
}

// ライバルの1周のタイムを見積もる（コース上を走っていない時間の分＝セッションを途中で終えたとき・省略したとき）
// 基準ラップに、腕前に応じたばらつき（上手いほど小さい）とミス（ときどき大きく遅れる）を加える
export function simLap(rivalId, ref, rand = Math.random) {
  const sk = RIVAL_BY_ID[rivalId].skill;
  const sigma = 0.004 + (1 - sk) * 0.05;
  const g = Math.abs((rand() + rand() + rand() - 1.5) * 1.15); // 半正規分布ぐらい
  let t = ref * (1 + 0.003 + g * sigma);
  const mistake = Math.max(0, (0.955 - sk) * 1.6) * 1.5 + 0.03;
  if (rand() < mistake) t *= 1.02 + rand() * 0.06;
  return t;
}

// 残り時間 remain[s] の間にライバルが走る周の見積もり（タイムの配列）。アウトラップ・クールダウンの分を引く
export function simSession(rivalId, ref, remain, rand = Math.random) {
  const laps = [];
  let t = ref * 1.15; // 次のアタックまでの準備（アウトラップ相当）
  while (t + ref < remain) {
    const lt = simLap(rivalId, ref, rand);
    laps.push(lt);
    t += lt;
    if (laps.length % 3 === 0) t += ref * 1.1; // 3周アタックしたらクールダウン
  }
  return laps;
}
