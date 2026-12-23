// 日替わりの TIME ATTACK のチャレンジ（第6段階 M10。ローカルだけ）：日付から決まるコースと車（ノーマル）でタイムアタック。
// 同じ日なら誰が遊んでも同じ組み合わせ（日付の文字列の種で選ぶ）。記録はふつうの TIME ATTACK の記録（save.js の addRecord）をそのまま使い、
// その日に、その車のノーマルで走った記録を「今日のベスト」として数える。DOM を使わない（tools/onboard_test.mjs）
import { LAYOUTS } from './map.js';
import { CAR_IDS } from './cars.js';

// 選ぶコース：長すぎるもの（榛名の全区間・ニュルの北コース/24時間・首都高の環状）は外す
export const DAILY_LAYOUTS = LAYOUTS.filter((L) => !/^(haruna_full|nring_(ns|24h|24ha)|c1_|shinkan_)/.test(L.key)).map((L) => L.key);
// 端末の日付（ローカル時刻）の 'YYYY-MM-DD'
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// 文字列 → 32bit の種（FNV-1a）と、種からの乱数（mulberry32）
export function seedOf(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; }
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function dailyChallenge(key = dayKey()) {
  const r = rng(seedOf('ibr-daily:' + key));
  const layoutKey = DAILY_LAYOUTS[Math.floor(r() * DAILY_LAYOUTS.length)];
  const carId = CAR_IDS[Math.floor(r() * CAR_IDS.length)];
  return { key, layoutKey, carId };
}
// その日の記録（records：そのコースの記録の一覧。ノーマル＝tune 'stock' のその車だけ。読み込んだ記録は数えない）
const localDay = (iso) => dayKey(new Date(iso));
export function dailyBest(records, ch) {
  const mine = (records || []).filter((r) => !r.imported && r.carId === ch.carId && (r.tune || 'stock') === 'stock' && r.best > 0);
  const best = (list) => list.reduce((b, r) => (!b || r.best < b.best ? r : b), null);
  return { today: best(mine.filter((r) => localDay(r.date) === ch.key)), ever: best(mine) };
}
// 続けて遊んだ日数（今日か昨日から過去へ、その日のチャレンジの記録がある日を数える）。allRecords：loadRecords() の全コース
export function dailyStreak(allRecords, today = new Date()) {
  let n = 0;
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const has = (dt) => { const ch = dailyChallenge(dayKey(dt)); return !!dailyBest(allRecords?.[ch.layoutKey], ch).today; };
  if (!has(d)) d.setDate(d.getDate() - 1); // 今日はまだでも、昨日まで続いていれば数える
  while (n < 365 && has(d)) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
