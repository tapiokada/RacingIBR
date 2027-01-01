// ライバルの強さの★と、再戦の賞金（B6）
import { fmtMoney } from '../save.js';
import { buildSpec } from '../physics/spec.js';
// 強さ：腕前（skill 0.8〜0.98）と車の戦闘力（rating 約600〜1650）の両方から5段階に（第5段階 #2）。
// 以前は腕前だけで、戦闘力 1165 の東雲アキラ（86 フルチューン）が★3、戦闘力 735 の黒田ゴウが★2 のように、戦闘力との順位相関が低かった。
// 重みは腕前 4：戦闘力 6。エリアごとの順位相関（★と戦闘力・スピアマン）は 0.89〜0.98（以前 0.67〜0.94）。tools/b6_test.mjs で確かめる
const RATING = new Map();
export const rivalRating = (r) => { if (!RATING.has(r.id)) RATING.set(r.id, buildSpec(r.car, r.parts, r.setup || null).rating); return RATING.get(r.id); };
export const rivalStarScore = (r) => 13 * (r.skill - 0.78) + (rivalRating(r) - 520) / 270 + 0.1;
export const rivalStars = (r) => Math.max(1, Math.min(5, Math.round(rivalStarScore(r))));
export const starText = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
// 再戦の賞金：1回目は満額、2回目 50%、3回目から 25%（勝った回数で数える）
export const REMATCH_K = [1, 0.5, 0.25];
export const rematchK = (st, r) => REMATCH_K[Math.min(2, st?.defeated?.[r.id] || 0)];
export const rematchReward = (st, r) => Math.round(r.reward * rematchK(st, r) / 1000) * 1000;
// 勝ちの記録（B6・第5段階 #1）：初めて倒した相手の勝ちだけ st.wins に数える。再戦の勝ちは st.rematchWins に分ける。
// ライバルの出現・依頼は撃破数（data/record.js の defeatedCount＝倒したライバルの人数）で決まるので、再戦を繰り返しても先へは進まない。
// 戦績の表示・勝率・中古車の入れ替わりと入荷は、再戦も含む勝利数（totalWins＝st.wins＋st.rematchWins）。
// 以前のセーブの st.wins はそのまま（それまでの再戦の勝ちも含む）。戻り値：再戦だったか
export function recordRivalWin(st, r) {
  const re = (st.defeated?.[r.id] || 0) > 0;
  if (re) st.rematchWins = (st.rematchWins || 0) + 1; else st.wins = (st.wins || 0) + 1;
  st.defeated ||= {}; st.defeated[r.id] = (st.defeated[r.id] || 0) + 1;
  return re;
}
export const rivalInfo = (st, r) => `強さ ${starText(rivalStars(r))}　賞金 ${fmtMoney(rematchReward(st, r))}${rematchK(st, r) < 1 ? `（再戦：${rematchK(st, r) * 100}%）` : ''}`;

// 2本勝負の判定（第5段階 #37：本当の先行・後追い）。各本はどちらかがゴールするか、ちぎり判定の差が開いたところで決める
//   modes/battle.js が使う。後追いが前に出ていれば（抜いた）後追いの勝ち。先行が followGap m 以上引き離していれば先行の勝ち。それ以外（後追いが離されずについていった）は引き分け
//   勝ち +1・引き分け 0・負け −1 の合計で決着。2本で 0 なら3本目（サドンデス：自分が先行）。3本目も引き分けなら勝負は引き分け（#17）
export const followGapFor = (snapGap) => Math.round(Math.max(25, Math.min(50, snapGap * 0.2)) / 5) * 5; // ちぎり判定の差（120〜300m）の 20%、25〜50m
export const runLeader = (run) => (run === 2 ? 'rival' : 'player'); // 1本目・3本目は自分が先行
// 並んで出るときの、道の中央から左右へのずれ [m]（hw：スタートの線の半幅）。狭い道（元町）でも車体が重ならないよう 1.02m は空ける
const GRID_LEFT = new Set(['yk_motomachi_f']); // 自分が左に並ぶコース：元町は抜けないので、最初の曲がり角の内側を自分が取る（右だと、同じ腕前で 32 戦中 3 勝しかできない）
export const gridLat = (hw, key) => Math.max(1.02, Math.min(2.4, hw - 1.4)) * (GRID_LEFT.has(key) ? -1 : 1);
// 追走勝負（抜けない狭いコース。街の元町など）：相手が CHASE_START m 前から先行。ゴールのとき chaseGapOf(コース) m 以内にいれば（抜いても）勝ち
//   元町はスタートの線が広い通りの下り（高架下）にあり、狭い道の出口より差の距離が伸びるので、ほかより長く取る
//   AI どうし各32戦（tools/tight_battle.mjs）の勝ち。腕の差 −0.04／0／+0.04：順走 65m で 38／44／72%、逆走 58m で 28／47／56%
export const CHASE_START = 12, CHASE_GAP = 40, CHASE_GAPS = { yk_motomachi_f: 65, yk_motomachi_r: 58 };
export const chaseGapOf = (layout) => CHASE_GAPS[layout?.key] ?? CHASE_GAP;
export const chaseWin = (gap, layout) => gap >= -chaseGapOf(layout);
// 狭いコースは追走勝負の賞金を上乗せ（modes/cityStory.js → battle.js の opts.bonus）。同じ腕前の AI どうし（元町の順走・逆走、各16戦）の勝ちは、
//   先着勝負 30/32（最初の角の内側から出るので前に出やすい）・追走勝負 18/32 で、追走のほうが難しい
export const TIGHT_BONUS = 1.15;
export const bonusPrize = (st, r, k = 1) => Math.round(rematchReward(st, r) * k / 1000) * 1000;
// gap：本の終わりの差（+ = 自分が前）。戻り値 { score: +1|0|-1, why }
export function judgeRun(run, gap, followGap, hyst = 1.5) {
  if (runLeader(run) === 'player') {
    if (gap < -hyst) return { score: -1, why: '抜かれた' };
    if (gap >= followGap) return { score: 1, why: '引き離した' };
    return { score: 0, why: 'ついてこられた' };
  }
  if (gap > hyst) return { score: 1, why: '抜いた' };
  if (gap <= -followGap) return { score: -1, why: '離された' };
  return { score: 0, why: 'ついていった' };
}
// 本ごとの結果から勝負の結果：{ win, draw, more（もう1本走る）, total }
export function twoRunOutcome(log) {
  const total = log.reduce((a, r) => a + r.score, 0);
  if (log.length < 2) return { more: true, total };
  if (total !== 0) return { win: total > 0, draw: false, more: false, total };
  if (log.length === 2) return { more: true, total };
  return { win: false, draw: true, more: false, total };
}
