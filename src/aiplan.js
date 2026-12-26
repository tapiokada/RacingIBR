// AI の目標速度（サーキット）：車の限界（physics/limits.js で測った横G・減速G）から
//  1) コーナーの速さ：ラインの曲率 κ で、横G a_lat(v)（ダウンフォースで速いほど増える）が釣り合う速さ v²κ = a_lat(v)
//     （縦断の凸（クレスト）では荷重が抜けて横Gが減る・カルッセルのバンクでは増える）
//  2) ブレーキポイント：コーナーの速さから後ろ向きに、そこで出せる減速度で減速した速さ（最適なブレーキの始まり）。
//     曲がりながらのブレーキは、横に使う分だけ減速度が減る（摩擦円）。下り坂では重力の分だけ減る
//  3) 余裕：横は lat 倍・ブレーキは brk 倍の限界で計画する（腕前が高いほど限界に近い）
import { narrowCap, tightK } from './physics/racingline.js';
import { carLimits } from './physics/limits.js';
import { dishDy } from './physics/circuit.js';

const G = 9.81, VMAX = 95;

// 腕前（skill 0.8〜0.97）と AI レベルから余裕（限界に対する割合）
export const PLAN_EASY = { lat: +(globalThis.process?.env?.EASY_LAT || 0.7), brk: +(globalThis.process?.env?.EASY_BRK || 0.6) };
// sMax：腕前の割合の上限（ふだん 1＝腕前 0.97 で頭打ち）。ARCADE の上位の Lv の上乗せ（data/arcade.js の boostPlanS）だけ 1.12（腕前 0.99）まで：
// 中級・上級でも限界の 0.96・0.93 まで攻める（特級の下限と同じくらい。グリップ・ブレーキの容量は変えない）
export function planMargins(skill, level = 'mid', sMax = 1) {
  const s = Math.max(0, Math.min(sMax, (skill - 0.8) / 0.17));
  if (level === 'easy') return { ...PLAN_EASY }; // 初級：中級より 1 周で 1 割ほど遅い
  if (level === 'super') return { lat: 0.97 + 0.015 * s, brk: 0.91 + 0.03 * s }; // 超級：限界の 0.97〜0.985・0.91〜0.94
  if (level === 'special') return { lat: 0.96 + 0.015 * s, brk: 0.9 + 0.03 * s }; // 特級
  const lat = 0.9 + 0.055 * s + (level === 'pro' ? 0.01 : 0); // 0.90〜0.955（上級 +0.01）
  const brk = 0.84 + 0.08 * s + (level === 'pro' ? 0.01 : 0); // 0.84〜0.92
  return { lat, brk };
}

// 曲がりながら減速するときに使える減速の割合（横に use だけ使っているとき）。摩擦円 √(1−use²) より控えめ
// （曲がりながら強く踏むと荷重が前へ移って後ろが流れる：つくばの第1ヘアピン手前の長い右）
export const brakeShare = (use) => Math.max(0.15, 1 - Math.min(1, use) ** 2);

// 前後 R m で平均した曲率（2m ごとの点から求めた曲率は細かく揺れる）
function smoothCurv(path, R = 5) {
  const n = path.n, out = new Float32Array(n), open = path.open;
  for (let i = 0; i < n; i++) {
    let sum = path.curv[i] * (path.lseg[i] || 2), w = path.lseg[i] || 2;
    for (let k = i + 1, d = 0; d < R; k++) { const j = open ? Math.min(n - 1, k) : k % n; const l = path.lseg[j] || 2; sum += path.curv[j] * l; w += l; d += l; if (open && j === n - 1) break; }
    for (let k = i - 1, d = 0; d < R; k--) { const j = open ? Math.max(0, k) : ((k % n) + n) % n; const l = path.lseg[j] || 2; sum += path.curv[j] * l; w += l; d += l; if (open && j === 0) break; }
    out[i] = tightK(path, sum / w);
  }
  return out;
}

// 目標速度の配列（ライン上の点ごと [m/s]）と、計画に使った限界・余裕
export function planProfile(path, spec, skill, level = 'mid', extra = {}) {
  const L = carLimits(spec), M = { ...planMargins(skill, level, extra.sMax ?? 1), ...(extra.margins || {}) };
  const n = path.n, open = path.open, v = new Float32Array(n);
  const k = smoothCurv(path), kvA = new Float32Array(n);
  const wrap = (i) => (open ? Math.max(0, Math.min(n - 1, i)) : ((i % n) + n) % n);
  const aLat = (vv) => M.lat * L.aLat(vv), aBrk = (vv) => M.brk * L.aBrk(vv);
  for (let i = 0; i < n; i++) {
    // 縦断曲率（凸で負）：有効な重力 g + v²κv
    const a = wrap(i - 10), b = wrap(i + 10);
    let ds1 = path.s[i] - path.s[a], ds2 = path.s[b] - path.s[i];
    if (!open) { if (ds1 <= 0) ds1 += path.length; if (ds2 <= 0) ds2 += path.length; }
    const kv = ds1 > 1 && ds2 > 1 ? ((path.y[b] - path.y[i]) / ds2 - (path.y[i] - path.y[a]) / ds1) / ((ds1 + ds2) / 2) : 0;
    kvA[i] = kv;
    const kk = Math.abs(k[i]);
    // v²κ = (a0 + c·v²)·(1 + v²κv/g)（横G は荷重に比例）→ v² = a0 / (κ − c − a0·κv/g)（κv の項は凸のときだけ）
    const a0 = M.lat * L.a0, c = M.lat * L.c;
    const den = kk - c - (kv < 0 ? (a0 * kv) / G : 0);
    v[i] = den <= 1e-6 ? VMAX : Math.min(VMAX, Math.sqrt(a0 / den));
    // カルッセル：バンクの傾き t の分だけ速く回れる（控えめに）
    if (path.C?.dish && path.C.dish[i] > 0) {
      const lat = path.lineOff[i], tw = 0.9;
      const t = Math.abs(dishDy(path.C, i, lat - tw) - dishDy(path.C, i, lat + tw)) / (2 * tw);
      if (t > 0 && kk > 1e-4) v[i] = Math.max(v[i], Math.min(VMAX, Math.sqrt((G / kk) * (a0 / G + 0.8 * t))));
    }
  }
  narrowCap(path, v);
  if (open) v[n - 1] = 0;
  // ブレーキポイント：後ろ向きに、その点で出せる減速度（摩擦円・坂）で減速した速さを上限にする
  for (let pass = 0; pass < (open ? 1 : 2); pass++) {
    for (let q = n - 1; q >= 0; q--) {
      const i = q, j = open ? i + 1 : (i + 1) % n;
      if (open && j >= n) continue;
      const ds = path.lseg[i] || 2, vj = v[j];
      const grade = (path.y[j] - path.y[i]) / ds; // 上りで正（上りはよく止まる）
      const use = (vj * vj * Math.abs(k[i])) / Math.max(0.1, aLat(vj)); // 横に使っている割合
      const ab = Math.max(1.5, aBrk(vj) * brakeShare(use) + G * grade);
      const vb = Math.sqrt(vj * vj + 2 * ab * ds);
      if (vb < v[i]) v[i] = vb;
    }
  }
  return { v, L, M, k, kv: kvA };
}

// ---- A0（第6段階）：ラインから横へ off m ずらした線を走るときの目標速度 ----
// ずらした線の曲率：同じ向きに平行にずらした線は、曲がりの内側へ off ずらすと半径が off 縮む（κ' = κ / (1 − κ·off)。+ が右・右旋回で κ > 0）。
// 道の端（hw − 1.2m）より外へはずらせないので、その点でずらせる分だけで見る
export function offsetCornerV(P, path, i, off) {
  const L = P.L, M = P.M, kS = P.k[i];
  const lo = path.lineOff ? path.lineOff[i] : 0, lim = Math.max(0, path.hw[i] - 1.2);
  const o = Math.max(-lim, Math.min(lim, lo + off)) - lo;
  const kk = Math.abs(kS / Math.max(0.25, 1 - kS * o));
  const a0 = M.lat * L.a0, c = M.lat * L.c, kv = P.kv ? P.kv[i] : 0;
  const den = kk - c - (kv < 0 ? (a0 * kv) / G : 0);
  return den <= 1e-6 ? VMAX : Math.min(VMAX, Math.sqrt(a0 / den));
}
// 今の点 i から先 D m の「ずらした線のコーナーの速さ」から、計画の減速度（摩擦円の分を引く）で後ろ向きにつないだ今の点の速さ（包絡線）。
// offAt(j)：点 j でのラインからのずらし量。aK：計画の減速度に掛ける倍率（遅らせたブレーキ B3 で 1 より大きい）
export function offsetEnvelope(P, path, i, offAt, D, aK = 1) {
  const n = path.n, open = path.open, L = P.L, M = P.M;
  let best = VMAX, d = 0;
  for (let k = 0; d < D; k++) {
    const j = open ? Math.min(n - 1, i + k) : (i + k) % n;
    const vc = offsetCornerV(P, path, j, offAt(j));
    const use = Math.min(1, (vc * vc * Math.abs(P.k[j])) / Math.max(0.1, M.lat * L.aLat(vc)));
    const ab = Math.max(1.5, aK * M.brk * L.aBrk(vc) * brakeShare(use));
    best = Math.min(best, Math.sqrt(vc * vc + 2 * ab * d));
    d += path.lseg[j] || 2;
    if (open && j === n - 1) break;
  }
  return best;
}
