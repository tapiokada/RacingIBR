// コースの壁の間の幅から、抜きにくいコース（tight）と、追い抜ける広い区間（wide）を出す。街のバトルの説明・地図（modes/cityStory.js・modes/battle.js）
//   courseWidth(path) → { mid 幅の中央値 [m], tight, wide: [{ s, e, w 平均の幅, len }], W: 6m おきの幅 }（1 コース 1 回だけ計算）
import { streetAt } from './cityStreets.js';
import { districtStay } from './cityDistricts.js';
const DS = 6, WIDE = 8.5, LONG = 70, TIGHT = 7, memo = new WeakMap(); // 2台（幅 1.8m）が余裕を持って並べる幅・抜くのに要る長さ・これより狭ければ抜きにくい
export function courseWidth(path) {
  if (memo.has(path)) return memo.get(path);
  const C = path.corridor, keep = C.levelY, n = Math.floor(path.length / DS), W = [];
  for (let k = 0; k < n; k++) {
    const q = path.posAt(k * DS), i = q.i, [nx, nz] = path.normal(i); C.levelY = path.y?.[i] ?? 0;
    let w = 0; for (const sg of [1, -1]) { let d = 0; for (; d < 12; d += 0.3) { const r = C.query(path.x[i] + nx * sg * d, path.z[i] + nz * sg * d); if (r.far || r.d > 0) break; } w += d; }
    W.push(w);
  }
  C.levelY = keep;
  const mid = [...W].sort((a, b) => a - b)[n >> 1], wide = [];
  // スタート地点をまたぐ区間も 1 つに：狭い所から数え始める
  const k0 = Math.max(0, W.findIndex((w) => w < WIDE));
  for (let i = 0; i < n;) {
    if (W[(k0 + i) % n] < WIDE) { i++; continue; }
    let j = i, sum = 0; while (j < n && W[(k0 + j) % n] >= WIDE) sum += W[(k0 + j++) % n];
    if ((j - i) * DS >= LONG) wide.push({ s: ((k0 + i) % n) * DS, e: ((k0 + j) % n) * DS, w: sum / (j - i), len: (j - i) * DS });
    i = j;
  }
  const R = { mid, tight: mid < TIGHT, wide: wide.sort((a, b) => b.len - a.len), W }; memo.set(path, R); return R;
}
// 広い区間の通り名（長い順に n か所）
export function wideNames(area, path, n = 3) {
  const out = [];
  for (const Z of courseWidth(path).wide) {
    let name = ''; for (const f of [0.5, 0.3, 0.7]) { const q = path.posAt(Z.s + Z.len * f); name = streetAt(area, q.x, q.z, path.tx[q.i], path.tz[q.i]); if (name) break; }
    if (!name) { const q = path.posAt(Z.s + Z.len / 2), D = districtStay(area, q.x, q.z); name = D ? `${D.name}の広い道` : ''; }
    const o = out.find((x) => x.name === name); if (o) o.len += Z.len; else if (name) out.push({ name, len: Z.len }); if (out.length >= n) break;
  }
  return out;
}
