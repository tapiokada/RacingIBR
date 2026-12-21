// ライバルの強さの★と、再戦の賞金（B6）
import { fmtMoney } from '../save.js';
// 強さ：腕前（skill 0.8〜0.98）を5段階に
export const rivalStars = (r) => Math.max(1, Math.min(5, Math.round((r.skill - 0.78) / 0.04)));
export const starText = (n) => '★'.repeat(n) + '☆'.repeat(5 - n);
// 再戦の賞金：1回目は満額、2回目 50%、3回目から 25%（勝った回数で数える）
export const REMATCH_K = [1, 0.5, 0.25];
export const rematchK = (st, r) => REMATCH_K[Math.min(2, st?.defeated?.[r.id] || 0)];
export const rematchReward = (st, r) => Math.round(r.reward * rematchK(st, r) / 1000) * 1000;
export const rivalInfo = (st, r) => `強さ ${starText(rivalStars(r))}　賞金 ${fmtMoney(rematchReward(st, r))}${rematchK(st, r) < 1 ? `（再戦：${rematchK(st, r) * 100}%）` : ''}`;
