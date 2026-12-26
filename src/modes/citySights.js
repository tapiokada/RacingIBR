// 名所めぐりの記録（DOM なし。tools/city_story_test.mjs からも読む）。
// 見つけた名所は PRACTICE とストーリーで共通（localStorage）。ストーリーでは st.sights にも残す（書き出したセーブを別の端末で読んでも消えない）
import { SIGHTS, SIGHT_R, SIGHT_KMH, SIGHT_PRIZE, SIGHT_N } from '../data/cityPoi.js';
const KEY = 'ibr.sights.v1';
let mem = null;
export function seenSights() {
  if (mem) return mem;
  try { mem = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { mem = {}; }
  return mem;
}
const store = () => { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* */ } };
export const resetSights = () => { mem = null; }; // 試験用：読み直す
export const seenCount = (area) => SIGHTS[area].filter((s) => seenSights()[s.id]).length;
// ストーリーの記録と合わせる
export function syncSights(st) {
  const S = seenSights(), T = (st.sights ||= {});
  let add = false;
  for (const k in T) if (!S[k]) { S[k] = 1; add = true; }
  for (const k in S) if (!T[k]) T[k] = 1;
  if (add) store();
}
// いま通っている、まだ見つけていない名所（近くを SIGHT_KMH 以下で）
export function sightAt(list, car, seen) {
  if (car.speed * 3.6 > SIGHT_KMH) return null;
  return list.find((s) => !seen[s.id] && Math.hypot(s.x - car.x, s.z - car.z) < SIGHT_R) || null;
}
export function markSight(area, id, st = null) {
  seenSights()[id] = 1; store();
  if (st) (st.sights ||= {})[id] = 1;
  return { n: seenCount(area), total: SIGHTS[area].length };
}
// 全部見つけていて、まだ受け取っていなければ賞金の額（受け取った印を付ける）
export function sightPrize(st, area) {
  if (seenCount(area) < SIGHTS[area].length || st.sightPrize?.[area]) return 0;
  (st.sightPrize ||= {})[area] = 1;
  return SIGHT_PRIZE[area];
}
export const sightsDone = (st) => { const T = st.sights || {}; return Object.values(SIGHTS).flat().filter((s) => T[s.id]).length; };
export { SIGHT_N };
