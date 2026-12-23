// 手がかり（M7・M3）：同じ相手に続けて負けたときの相手の傾向とヒント／ARCADE の強さの説明
// DOM を使わない（node のテスト tools/hints_test.mjs から読む）
import { buildSpec, ratingOf } from '../physics/spec.js';
import { PART_BY_ID, partFits, CATEGORY_NAME } from './parts.js';
import { CARS } from './cars.js';
import { REF_TIMES } from './reftimes.js';

// ---------------- 同じ相手への連敗（M7） ----------------
// st.rivalStreak[id] = { n: 続けて負けた回数, gap: 最後の負けの差 [m]（+ は自分が前）, layout: 最後のコースの key }
// 勝ったら消す。引き分けは数えない（そのまま）。以前のセーブには無い（数え始めは次のバトルから。st.lostTo は通算なので使わない）
export const HINT_STREAK = 3;
export function noteBattle(st, rivalId, outcome, info = {}) {
  if (!st || !rivalId) return 0;
  st.rivalStreak ||= {};
  if (outcome === 'win') { delete st.rivalStreak[rivalId]; return 0; }
  if (outcome !== 'lose') return st.rivalStreak[rivalId]?.n || 0;
  const cur = st.rivalStreak[rivalId] || { n: 0 };
  st.rivalStreak[rivalId] = { n: cur.n + 1, gap: info.gap != null ? Math.round(info.gap) : cur.gap ?? null, layout: info.layout || cur.layout || null };
  return st.rivalStreak[rivalId].n;
}
export const lossStreak = (st, rivalId) => st?.rivalStreak?.[rivalId]?.n || 0;

// 戦闘力（spec.js の ratingOf）を「直線（パワーウェイトレシオ）」と「それ以外（グリップ・ブレーキ・足まわり）」に分ける
export function ratingParts(spec) {
  const power = 2.2 * spec.maxPowerPS / (spec.mass / 1000);
  const rating = spec.rating ?? ratingOf(spec);
  return { rating, power, corner: rating - power, psPerTon: spec.maxPowerPS / (spec.mass / 1000) };
}
const specOfCar = (c) => buildSpec(c.carId ?? c.car, c.equipped ?? c.parts, c.setup || null);

// 相手の傾向：自分の車と比べて、直線（パワー）とコーナー（グリップほか）のどちらで上回っているか
// type：'straight'（直線型）・'corner'（コーナー型）・'balance'（総合的に強い／同じくらい）
export function rivalTendency(rival, myCar) {
  const R = ratingParts(specOfCar(rival)), M = ratingParts(specOfCar(myCar));
  const pw = R.power / Math.max(1, M.power), co = R.corner / Math.max(1, M.corner), k = pw / co;
  const type = k > 1.08 ? 'straight' : k < 1 / 1.08 ? 'corner' : 'balance';
  const label = { straight: '直線型（パワーで離すタイプ）', corner: 'コーナー型（曲がりで詰めるタイプ）', balance: pw > 1.05 && co > 1.05 ? '総合型（直線もコーナーも上）' : 'バランス型' }[type];
  const pct = (x) => `${x >= 1 ? '+' : '−'}${Math.abs(Math.round((x - 1) * 100))}%`;
  const why = `相手の直線の力 ${pct(pw)}・コーナーの力 ${pct(co)}（あなたの車と比べて。${Math.round(R.psPerTon)}PS/t 対 ${Math.round(M.psPerTon)}PS/t）`;
  return { type, label, why, pw, co, rival: R, mine: M };
}

// 手持ちの（どの車にも付けていない）パーツで、今の車の戦闘力が上がるもの。focus：'power' | 'corner' | null（その系統を先に）
const POWER_CATS = new Set(['engine', 'boreup', 'engtune', 'piston', 'ecu', 'muffler', 'intercooler', 'turbo', 'lightweight']);
export function sparePartGains(st, car, focus = null, max = 2) {
  if (!st?.owned || !car) return [];
  const used = (id) => { let n = 0; for (const g of st.garage || []) for (const v of Object.values(g.equipped || {})) if (v === id) n++; return n; };
  const engId = car.equipped?.engine || CARS[car.carId]?.stock?.engine;
  const base = specOfCar(car).rating;
  const out = [];
  for (const [id, n] of Object.entries(st.owned)) {
    const p = PART_BY_ID[id];
    if (!p || n - used(id) <= 0 || car.equipped?.[p.cat] === id || !partFits(p, engId)) continue;
    let r;
    try { r = buildSpec(car.carId, { ...car.equipped, [p.cat]: id }, car.setup || null).rating; } catch (e) { continue; }
    if (r - base >= 1) out.push({ part: p, gain: r - base, power: POWER_CATS.has(p.cat) });
  }
  out.sort((a, b) => (focus ? (b.power === (focus === 'power')) - (a.power === (focus === 'power')) : 0) || b.gain - a.gain);
  return out.slice(0, max);
}

// セッティングのヒント（相手の傾向ごと）
export const SETTING_HINT = {
  straight: '直線では勝てない相手。コーナーの立ち上がりで差を作る：LSD の加速感度を上げ、ファイナルギアを大きく（加速重視）。ブレーキングを遅らせ、立ち上がりで並んだら真後ろに付いてスリップストリームで抜く',
  corner: 'コーナーで詰められる相手。直線で離す：ファイナルギアを小さめ（最高速を伸ばす）、ダウンフォースを減らす。コーナーは無理に追わず、立ち上がりを優先してアクセルを早く開け、直線で並ぶ',
  balance: '総合力で上回られている。まずパーツで戦闘力の差を縮める。走りでは、ブレーキを少し早めにしてコーナーの出口の速さを上げると、次の直線で離されにくい',
  weaker: '車はあなたのほうが上。負けているのは走り：ブレーキを少し早めにして、コーナーの出口でアクセルを早く全開に。壁や縁石に当てないことが一番の近道',
};
// 遭遇の画面用の短い作戦
export const SETTING_SHORT = {
  straight: '立ち上がりで勝負（LSD の加速感度↑・ファイナル大きめ）。直線は真後ろでスリップストリーム',
  corner: '直線で離す（ファイナル小さめ・ダウンフォース↓）。コーナーは無理に追わず立ち上がり優先',
  balance: 'まずパーツで戦闘力の差を縮める。ブレーキを少し早めにして出口の速さを上げる',
  weaker: '車は上。ブレーキを少し早め・出口で早く全開・壁に当てない',
};
// 走りの性格（rivals.js の style）
const STYLE_HINT = { aggressive: '強引に寄せてくる（並んだらイン側を締める）', cautious: '接近戦を避ける（並べば引くので、ブレーキングで横に並べば抜ける）', fair: '' };
// 足りない系統のパーツの説明（手持ちが無いときはショップの何を見るか）
const SHOP_HINT = { power: 'ショップでエンジン・ECU・マフラー・軽量化（直線の差を縮める）', corner: 'ショップでタイヤ・サスペンション・ブレーキ（コーナーの差を縮める）' };

// 参考タイムとの差：相手が単独で走った参考タイム（REF_TIMES）と、そのコースのあなたの自己ベスト（st.bestTimes。バトルで完走した時間）
export function refGap(st, rivalId, layoutKey) {
  const ref = REF_TIMES[layoutKey]?.[rivalId], best = st?.bestTimes?.[layoutKey]?.time;
  if (!ref) return null;
  return { ref, best: best ?? null, diff: best != null ? best - ref : null };
}
const fmtSec = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return m ? `${m}:${s.toFixed(2).padStart(5, '0')}` : `${s.toFixed(2)}秒`; };

// 3連敗以上のときの手がかり（表示する行の配列）。条件を満たさなければ null。
// opts.layoutKey：コース（無ければ最後に負けたコース）、opts.force：連敗数にかかわらず出す（テスト用）
export function rivalHint(st, rival, myCar, opts = {}) {
  const n = lossStreak(st, rival.id);
  if (!opts.force && n < HINT_STREAK) return null;
  const T = rivalTendency(rival, myCar);
  const focus = T.type === 'straight' ? 'power' : T.type === 'corner' ? 'corner' : (T.pw / T.co >= 1 ? 'power' : 'corner');
  const spare = sparePartGains(st, myCar, focus);
  const lines = [];
  const st0 = STYLE_HINT[rival.style] || '';
  lines.push(`${rival.name}の傾向：${T.label}${st0 ? `・${st0}` : ''}　${T.why}`);
  lines.push(`効くパーツ：${spare.length ? `手持ちの ${spare.map((x) => `${x.part.name}（${CATEGORY_NAME[x.part.cat]}・戦闘力 +${x.gain}）`).join('、')} をショップの「パーツ交換」で付ける` : SHOP_HINT[focus]}`);
  const weaker = T.pw < 0.97 && T.co < 0.97, sk = weaker ? 'weaker' : T.type;
  lines.push(`${weaker ? '走り' : 'セッティング'}：${SETTING_HINT[sk]}`);
  const short = [`傾向：${T.label}${st0 ? `・${st0.replace(/（.*$/, '')}` : ''}`, lines[1], `作戦：${SETTING_SHORT[sk]}`];
  const s = st?.rivalStreak?.[rival.id];
  const key = opts.layoutKey || s?.layout;
  const g = key ? refGap(st, rival.id, key) : null;
  const gapM = s?.gap != null && s.gap < 0 ? `最後の負けの差 ${Math.abs(s.gap)}m` : '';
  if (g) lines.push(`参考タイムとの差：${rival.name}が単独で走ると ${fmtSec(g.ref)}、あなたの自己ベストは ${g.best != null ? `${fmtSec(g.best)}（${g.diff >= 0 ? '+' : '−'}${Math.abs(g.diff).toFixed(2)}秒）` : 'まだ無し（完走すると記録）'}${gapM ? `　${gapM}` : ''}`);
  else if (gapM) lines.push(gapM);
  if (g) short.push(`参考タイム ${fmtSec(g.ref)}／自己ベスト ${g.best != null ? `${fmtSec(g.best)}（${g.diff >= 0 ? '+' : '−'}${Math.abs(g.diff).toFixed(2)}秒）` : 'なし'}${gapM ? `／${gapM}` : ''}`);
  else if (gapM) short.push(gapM);
  return { n, type: T.type, weaker, lines, short };
}

// ---------------- ARCADE の強さの説明（M3） ----------------
// 選ばれたライバルの戦闘力の平均と自分の戦闘力の比（上乗せ boost 段があれば 1段 ×1.1 として数える）から、言葉で
export const STRENGTH_WORDS = [[0.85, 'かなり弱い'], [0.95, '少し弱い'], [1.05, '同じくらい'], [1.15, '少し強い'], [1.3, '強い'], [Infinity, 'かなり強い']];
export function arcadeStrength(rivalRatings, playerRating, boost = 0) {
  if (!rivalRatings?.length || !(playerRating > 0)) return { avg: 0, ratio: 1, word: '—', text: 'ライバルなし' };
  const avg = rivalRatings.reduce((a, b) => a + b, 0) / rivalRatings.length;
  const ratio = (avg / playerRating) * Math.pow(1.1, Math.max(0, boost || 0));
  const word = STRENGTH_WORDS.find(([lim]) => ratio < lim)[1];
  const max = Math.max(...rivalRatings), over = rivalRatings.filter((r) => r > playerRating).length;
  const text = `ライバル${rivalRatings.length}台の平均 戦闘力 ${Math.round(avg)}（あなた ${playerRating} の ${ratio.toFixed(2)}倍${boost > 0 ? '・上乗せ込み' : ''}）＝${word}。最強 ${max}、あなたより上 ${over}台`;
  return { avg, ratio, word, max, over, text };
}
// 「おすすめで今すぐ走る」のグリッド（真ん中から）：ライバルを戦闘力の高い順に並べ、自分を真ん中に入れる
export function midGrid(rivals, ratingOf) {
  const byR = [...rivals].sort((a, b) => ratingOf(b) - ratingOf(a));
  const k = Math.floor(byR.length / 2);
  return [...byR.slice(0, k), 'player', ...byR.slice(k)];
}
export const QUICK_LAPS = 5;

// 画面に出す箱（遭遇・結果の画面）。el は ui.js の el（このファイルは DOM に依存しないので受け取る）
// short：遭遇の画面（短い版。下のメニューが画面に収まるように）
export function hintBox(el, hint, short = false) {
  if (!hint) return null;
  return el('div', { class: 'rival-hint' + (short ? ' short' : '') }, el('div', { class: 'rh-title' }, `${hint.n}連敗中 — 相手の手がかり`), ...(short ? hint.short : hint.lines).map((t) => el('div', { class: 'rh-line' }, t)));
}
