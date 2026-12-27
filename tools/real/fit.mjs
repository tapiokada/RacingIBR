// 実測の道の網（tools/real/net.py の出力）を、なめらかな線と半幅にして src/data/<街>.js の roads・junctions・pads・courses に入れる
// usage: node tools/real/fit.mjs <設定.json> <net の出力.json> <edges.json> <元の街のデータ.mjs> <出力.js>
//   1. 直進する道どうしを交差点をまたいで 1 本の線につなぎ、交差点の中の測定値を信用せずに、曲がりの小さい線（3 次の平滑化スプライン）を当てる
//   2. 半幅＝道路縁までの実測 − 0.6m（ゲームの路肩）。片側 1.9m に足りない道だけ 1.9m まで広げる
//   3. 交差点・曲がり角の隅切り：道路縁までの距離を半径にした円だけを足す（道路縁の外へは出ない）
//   4. TIME ATTACK のコース：前の線が通っていた道を新しい網の上でたどり、道の中央を通す。半幅は、その点で実際に空いている幅
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { spline } from './spline.mjs';
const [cfgF, netF, edgeF, baseF, OUT] = process.argv.slice(2), CFG = JSON.parse(fs.readFileSync(cfgF, 'utf8')), NET = JSON.parse(fs.readFileSync(netF, 'utf8')), EDG = JSON.parse(fs.readFileSync(edgeF, 'utf8'));
const A = JSON.parse(JSON.stringify((await import(pathToFileURL(path.resolve(baseF)))).default)), H = Math.hypot, r2 = (v) => Math.round(v * 100) / 100, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const EDGE = 0.6, HMIN = 1.9 - EDGE, L_XZ = 7, L_HW = 8, HW_RATE = 0.16, W0 = 0.004;
const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
// ---- 範囲の外を切り落とす ----
const [X0, Z0, X1, Z1] = CFG.box, MG = CFG.margin ?? 30, inB = (q) => q[0] > X0 - MG && q[0] < X1 + MG && q[1] > Z0 - MG && q[1] < Z1 + MG;
const cut = []; for (const e of NET) { let run = []; const flush = (a, b) => { if (run.length > 2) cut.push({ ...e, a, b, pts: run }); run = []; }; let s = 0; e.pts.forEach((q, i) => { if (inB(q)) { if (!run.length) s = i; run.push(q); } else flush(s ? 'x' + cut.length : e.a, 'y' + cut.length); }); if (run.length === e.pts.length && run.length === 2) cut.push(e); else flush(s ? 'x' + cut.length : e.a, e.b); }
const E0 = cut, old = E0.map((e) => e.pts.map((q) => [q[0], q[1], q[2], q[3], q[6] || 0, q[4], q[5]]));
// ---- 交差点と、直進する相手 ----
const nm = new Map(), nodes = [], E = [];
old.forEach((P, r) => [0, 1].forEach((e) => { const k = e ? E0[r].b : E0[r].a, q = e ? P.at(-1) : P[0]; let nd = nm.get(k); if (!nd) { nd = { x: q[0], z: q[1], y: q[4], ends: [] }; nm.set(k, nd); nodes.push(nd); } const x = { r, e, nd, mate: null }; nd.ends.push(x); E.push(x); }));
if (CFG.relax) for (const nd of nodes) { nd.x = nd.z = 0; for (const x of nd.ends) { const q = x.e ? old[x.r].at(-1) : old[x.r][0]; nd.x += q[0] / nd.ends.length; nd.z += q[1] / nd.ends.length; } }
const RHW = old.map((P) => med(P.map((q) => q[2]))), endOf = (r, e) => E[2 * r + e];
const at = (P, e, d) => { const Q = e ? P.slice().reverse() : P; let a = 0; for (let i = 1; i < Q.length; i++) { const l = H(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]); if (a + l >= d) { const t = (d - a) / l; return [Q[i - 1][0] + (Q[i][0] - Q[i - 1][0]) * t, Q[i - 1][1] + (Q[i][1] - Q[i - 1][1]) * t]; } a += l; } return Q.at(-1).slice(0, 2); };
for (const nd of nodes) {
  for (const x of nd.ends) { const P = old[x.r], a = at(P, x.e, 5), b = at(P, x.e, 20), [u, v] = H(b[0] - a[0], b[1] - a[1]) > 4 ? [a, b] : [[nd.x, nd.z], b]; x.h = Math.atan2(v[0] - u[0], v[1] - u[1]); x.far = b; }
  const C = [];
  nd.ends.forEach((a, i) => nd.ends.forEach((b, j) => { if (j <= i || a.r === b.r) return; const d = Math.abs(wrap(a.h - b.h - Math.PI)); if (d < 0.6) C.push([d + 0.06 * Math.abs(RHW[a.r] - RHW[b.r]) + (E0[a.r].k === E0[b.r].k ? 0 : 0.2) + (E0[a.r].id === E0[b.r].id ? 0 : 0.05), a, b]); }));
  for (const [, a, b] of C.sort((x, y) => x[0] - y[0])) if (!a.mate && !b.mate) { a.mate = b; b.mate = a; }
}
// ---- 直進する道を 1 本の線に ----
const used = new Set(), chains = [];
for (let r0 = 0; r0 < old.length; r0++) {
  if (used.has(r0)) continue; let r = r0, e = 0, g = 0; while (endOf(r, e).mate && endOf(r, e).mate.r !== r0 && g++ < 300) { const m = endOf(r, e).mate; r = m.r; e = 1 - m.e; }
  const pts = [], C = { pts, nd: [] }; let cur = r, ent = e;
  for (;;) {
    used.add(cur); const N = old[cur].length, ord = Array.from({ length: N }, (_, i) => (ent ? N - 1 - i : i)); if (!pts.length) C.nd.push([0, endOf(cur, ent).nd]);
    ord.forEach((i, k) => { if (!k && pts.length) pts.at(-1).ref.push([cur, i]); else pts.push({ ref: [[cur, i]] }); });
    const out = endOf(cur, 1 - ent); C.nd.push([pts.length - 1, out.nd]); if (!out.mate || used.has(out.mate.r)) break; cur = out.mate.r; ent = out.mate.e;
  }
  chains.push(C);
}
for (const C of chains) {
  const q = C.pts.map((p) => p.ref.map(([r, i]) => old[r][i])), n = q.length; C.X = q.map((a) => a[0][0]); C.Z = q.map((a) => a[0][1]); C.hw0 = q.map((a) => Math.min(...a.map((b) => b[2]))); C.R = new Set(C.pts.flatMap((p) => p.ref.map(([r]) => r)));
  C.S = (X, Z) => { const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.max(0.05, H(X[i] - X[i - 1], Z[i] - Z[i - 1]))); return s; }; C.s = C.S(C.X, C.Z);
  C.w = q.map((a) => Math.min(...a.map((b) => b[6])));
  C.med = C.hw0.map((_, i) => { const w = []; for (let j = i; j >= 0 && C.s[i] - C.s[j] < 14; j--) if (C.w[j] > 0.2) w.push(C.hw0[j]); for (let j = i + 1; j < n && C.s[j] - C.s[i] < 14; j++) if (C.w[j] > 0.2) w.push(C.hw0[j]); return w.length ? med(w) : C.hw0[i]; });
  C.w = C.w.map((v, i) => Math.max(W0, v * Math.exp(-(((C.hw0[i] - C.med[i]) / 0.5) ** 2)))); C.wh = C.w.slice();
  for (const [k, nd] of C.nd) { const o = nd.ends.filter((x) => !C.R.has(x.r)); if (!o.length) continue; const rad = Math.max(...o.map((x) => RHW[x.r])) + 1.5; for (let i = 0; i < n; i++) { const d = Math.abs(C.s[i] - C.s[k]); if (d < rad) { C.w[i] = Math.min(C.w[i], 0.03); C.wh[i] = Math.min(C.wh[i], W0); } } }
  if (C.w.filter((v) => v > 0.2).length < 3) for (let i = 0; i < n; i++) C.w[i] = Math.max(C.w[i], 0.15);
  for (const [k, nd] of C.nd) if (nd.ends.length === 1) C.w[k] = 20;
}
// 設定の redraw：{ r, p: [[x, z, 半幅], …] } の列。高架の下などで道路縁を測り間違えた所を、写真と道路縁で引き直した線（横に r=7m 以内・同じ向きの点を、その線の上へ）
for (const { p: L, r: RR = 7 } of CFG.redraw || []) { let m = 0; for (const C of chains) { const n = C.X.length, X = C.X.slice(), Z = C.Z.slice(); for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2), tx = X[b] - X[a], tz = Z[b] - Z[a], tl = H(tx, tz) || 1; let bd = RR, o = null; for (let j = 1; j < L.length; j++) { const p = L[j - 1], q = L[j], dx = q[0] - p[0], dz = q[1] - p[1], l = H(dx, dz), t = ((X[i] - p[0]) * dx + (Z[i] - p[1]) * dz) / l / l; if (t < -0.02 || t > 1.02 || Math.abs(dx * tx + dz * tz) / l / tl < 0.8) continue; const d = H(X[i] - p[0] - dx * t, Z[i] - p[1] - dz * t); if (d < bd) { bd = d; o = [p[0] + dx * t, p[1] + dz * t, p[2] + (q[2] - p[2]) * t]; } } if (o) { C.X[i] = o[0]; C.Z[i] = o[1]; C.hw0[i] = o[2] + EDGE; C.w[i] = C.wh[i] = 3; (C.rd ||= [])[i] = 1; m++; } } } console.log('引き直した線', L[0].slice(0, 2).join(), '点', m); }
// 設定の long（南横浜）：長い窓でならす。道の線は、まず L=long m のゆるい曲がりで当て、測った点の列（前後 7m の中央値）が 0.45m より離れたままの所＝本当の曲がりだけ、少しずつ細かく追う。1 点だけのはずれ（木の影・高架の柱）は重みを下げる
const LONG = CFG.long || 0, wmed = (v, w) => { const o = v.map((x, i) => [x, w[i]]).sort((a, b) => a[0] - b[0]); let t = 0; const S = w.reduce((a, b) => a + b, 0) / 2; for (const [x, k] of o) if ((t += k) >= S) return x; return o.at(-1)[0]; };
if (LONG) for (const C of chains) {
  const n = C.X.length, s = C.S(C.X, C.Z), w0 = C.w.slice(); C.L = Array(n).fill(Math.min(LONG, Math.max(7, s[n - 1] / 3))); let X, Z, w = w0.slice();
  for (let it = 0; it < 14; it++) {
    [X, Z] = spline(s, [C.X, C.Z], w, C.L); const e = C.X.map((x, i) => { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = X[b] - X[a], dz = Z[b] - Z[a], l = H(dx, dz) || 1; return ((x - X[i]) * dz - (C.Z[i] - Z[i]) * dx) / l; });
    const E = e.map((_, i) => { const v = [], u = []; for (let j = 0; j < n; j++) if (Math.abs(s[j] - s[i]) <= 7.5) { v.push(e[j]); u.push(w0[j]); } return wmed(v, u); }); let ch = false; const L = C.L.slice();
    E.forEach((v, i) => { if (Math.abs(v) < 0.45) return; ch = true; for (let j = 0; j < n; j++) { const d = Math.abs(s[j] - s[i]); if (d < 14) L[j] = Math.min(L[j], Math.max(5, C.L[i] * (0.78 + 0.22 * (d / 14)))); } });
    C.L = L; w = w0.map((v, i) => v / (1 + ((e[i] - E[i]) / 0.5) ** 2)); if (!ch) break;
  }
  C.w = w;
}
const fit = (C, fix) => { for (let it = 0; it < 2; it++) { const X = C.X.slice(), Z = C.Z.slice(), w = C.w.slice(); if (fix) for (const [k, nd] of C.nd) { X[k] = nd.nx; Z[k] = nd.nz; w[k] = 1e5; } const s = it || fix ? C.S(C.nX || X, C.nZ || Z) : C.s; [C.nX, C.nZ] = spline(s, [X, Z], w, C.L || L_XZ).map((a) => Array.from(a)); } };
for (const C of chains) fit(C, false);
// 本物の曲がり角（測った線から 0.35m より離れる所）は重みを上げて、角を削りすぎない
if (!LONG) for (let it = 0; it < 6; it++) for (const C of chains) { C.w0 ||= C.w.slice(); let ch = false; C.w = C.w.map((w, i) => { if (C.w0[i] < 0.1) return w; const e = H(C.nX[i] - C.X[i], C.nZ[i] - C.Z[i]); if (e < 0.35) return w; ch = true; return Math.min(200, w * (1 + (e / 0.3) ** 2)); }); if (ch) fit(C, false); }
// 交差点の点：いちばん太い直進の線の上で、ほかの線との交点
const inc = new Map(nodes.map((n) => [n, []])); for (const C of chains) C.nd.forEach(([k, nd]) => inc.get(nd).push({ C, k, thru: k > 0 && k < C.pts.length - 1, hw: C.med[k] }));
for (const nd of nodes) {
  const I = inc.get(nd).sort((a, b) => b.thru - a.thru || b.hw - a.hw), P = I[0], T = ({ C, k }) => { const a = Math.max(0, k - 1), b = Math.min(C.pts.length - 1, k + 1), x = C.nX[b] - C.nX[a], z = C.nZ[b] - C.nZ[a], l = H(x, z) || 1; return [x / l, z / l]; };
  let x = P.C.nX[P.k], z = P.C.nZ[P.k]; const [ux, uz] = T(P), us = [];
  for (const o of I.slice(1)) { const [vx, vz] = T(o), sn = ux * vz - uz * vx; if (Math.abs(sn) < 0.4) continue; us.push([((o.C.nX[o.k] - x) * vz - (o.C.nZ[o.k] - z) * vx) / sn, o.thru ? 2 + o.hw : 1]); }
  if (us.length) { const W = us.reduce((s, u) => s + u[1], 0), u = Math.max(-3, Math.min(3, us.reduce((s, v) => s + v[0] * v[1], 0) / W)); x += ux * u; z += uz * u; }
  const d = H(x - nd.x, z - nd.z), m = d > 4 ? 4 / d : 1; nd.nx = nd.x + (x - nd.x) * m; nd.nz = nd.z + (z - nd.z) * m;
}
const links = old.map((P, r) => ({ a: endOf(r, 0).nd, b: endOf(r, 1).nd, l: H(P[0][0] - P.at(-1)[0], P[0][1] - P.at(-1)[1]) })).filter((k) => k.a !== k.b && k.l < 25 && k.l > 0.7);
if (!CFG.relax) for (let it = 0; it < 30; it++) for (const { a, b, l } of links) { const ux = (b.x - a.x) / l, uz = (b.z - a.z) / l, len = (b.nx - a.nx) * ux + (b.nz - a.nz) * uz, lo = l * 0.8, hi = l * 1.25, e = len < lo ? lo - len : len > hi ? hi - len : 0; if (e) { a.nx -= (ux * e) / 2; a.nz -= (uz * e) / 2; b.nx += (ux * e) / 2; b.nz += (uz * e) / 2; } }
else for (let it = 0; it < 60; it++) { const mv = new Map(); for (const { a, b } of links) { const l = H(b.x - a.x, b.z - a.z); if (l < 0.7) continue; const dx = b.nx - a.nx, dz = b.nz - a.nz, ux = (b.x - a.x) / l, uz = (b.z - a.z) / l, len = dx * ux + dz * uz, lo = l * 0.8, hi = l * 1.25, e = len < lo ? lo - len : len > hi ? hi - len : 0; if (e) for (const [n, f] of [[a, -e / 2], [b, e / 2]]) { const m = mv.get(n) || mv.set(n, [0, 0, 0]).get(n); m[0] += ux * f; m[1] += uz * f; m[2]++; } } for (const [n, m] of mv) { n.nx += m[0] / m[2]; n.nz += m[1] / m[2]; } } // 短い区間が込み入った交差点では、動かす量を平均して発散させない
for (const C of chains) fit(C, true);
// 半幅
if (LONG) for (const C of chains) {
  // 幅は長い窓（前後 LONG_W m）の中央値を基本に。幅が本当に変わる所（交差点の右折車線など、続く長さが窓の半分より長い所）は残る。変わり目は 1m につき RATE まで
  // 交差点の向こうで幅が 1m より変わる直進の道（広い通りの先が細い通り）は、交差点で区切って片側ずつ求める（細い側に引かれて、広い側が何十mも細るのを防ぐ）
  const N = C.pts.length, s = C.S(C.nX, C.nZ), WN = CFG.longW || 40, RATE = CFG.longRate || 0.05, W = C.wh.map((v, i) => (C.w0h?.[i] ?? v));
  const mid = (i, a, b, M) => { const v = [], u = []; for (let j = a; j <= b; j++) if (Math.abs(s[j] - s[i]) <= M) { v.push(C.hw0[j]); u.push(Math.max(1e-3, W[j])); } return wmed(v, u); };
  const cut = [0]; for (const [k, nd] of C.nd) { if (k <= cut.at(-1) || k >= N - 1 || C.pts[k].ref.length < 2 || s[k] - s[cut.at(-1)] < 12 || s[N - 1] - s[k] < 12) continue; if (!nd.ends.some((x) => !C.R.has(x.r) && RHW[x.r] >= 2.3)) continue; if (Math.abs(mid(k, cut.at(-1), k - 1, 45) - mid(k, k + 1, N - 1, 45)) > 1) cut.push(k); }
  cut.push(N - 1); C.h = Array(N); C.hk = new Map();
  for (let c = 1; c < cut.length; c++) {
    const A = cut[c - 1], B = cut[c]; let h = []; for (let i = A; i <= B; i++) h.push(C.rd?.[i] ? C.hw0[i] : mid(i, A, B, Math.min(WN, Math.max(s[i] - s[A], s[B] - s[i])))); const n = h.length, S = (i) => s[A + i];
    for (let i = 1; i < n; i++) h[i] = Math.min(h[i], h[i - 1] + RATE * (S(i) - S(i - 1))); for (let i = n - 2; i >= 0; i--) h[i] = Math.min(h[i], h[i + 1] + RATE * (S(i + 1) - S(i)));
    h = h.map((_, i) => { let a = 0, b = 0; for (let j = 0; j < n; j++) { const d = Math.abs(S(j) - S(i)); if (d < 15) { const k = Math.exp(-((d / 6) ** 2)); a += k; b += k * h[j]; } } return Math.max(HMIN, b / a - EDGE); });
    if (c > 1) C.hk.set(A, [C.h[A], h[0]]); h.forEach((v, i) => { C.h[A + i] = v; });
  }
} else for (const C of chains) {
  const n = C.pts.length, s = C.S(C.nX, C.nZ), y = C.hw0.map((h, i) => Math.min(h, C.med[i] * 1.12));
  let h = Array.from(spline(s, [y], C.wh, L_HW)[0]).map((v, i) => Math.max(1.9, Math.min(v, Math.max(C.med[i] * 1.15, C.hw0[i])))); const g = C.pts.map((p) => E0[p.ref[0][0]].k); // 本線だけは変化をゆるやかに
  for (let i = 1; i < n; i++) h[i] = Math.min(h[i], h[i - 1] + HW_RATE * (s[i] - s[i - 1])); for (let i = n - 2; i >= 0; i--) h[i] = Math.min(h[i], h[i + 1] + HW_RATE * (s[i + 1] - s[i]));
  C.h = h.map((v) => Math.max(HMIN, v - EDGE));
}
// ---- 書き出す形の道に（曲がりの小さい細い道は点を間引く）----
const LV = [], roads = old.map((P, r) => ({ w: ['5.5m未満', '5.5m未満', '5.5m-13m未満', '13m以上'][E0[r].k], lv: P.some((q) => q[4] > 0.3) ? 1 : 0, ...(E0[r].n ? { n: E0[r].n } : {}), ...(E0[r].soil ? { soil: E0[r].soil } : {}), id: E0[r].id, k: E0[r].k, p: P.map((q) => q.slice(0, 6)) }));
for (const C of chains) C.pts.forEach((p, i) => p.ref.forEach(([r, j], g) => { const q = roads[r].p[j]; q[0] = C.nX[i]; q[1] = C.nZ[i]; q[2] = C.hk?.get(i)?.[Math.min(g, 1)] ?? C.h[i]; }));
for (const R of roads) for (const e of [0, R.p.length - 1]) { const nd = endOf(roads.indexOf(R), e ? 1 : 0).nd; if (nd.ends.length > 1) R.p[e][4] = nd.ends.length > 2 && nd.ends.some((x) => { const P = old[x.r]; return (x.e ? P.at(-1) : P[0])[4] < 0.05; }) ? 0 : R.p[e][4]; }
let n0 = 0, n1 = 0;
for (const R of roads) { const P = R.p, o = [P[0]]; n0 += P.length; let a = 0; for (let i = 1; i < P.length; i++) { let ok = i < P.length - 1; if (ok) { const p = P[a], q = P[i + 1], dx = q[0] - p[0], dz = q[1] - p[1], l = H(dx, dz) || 1; if (l > (CFG.step ?? 9.5)) ok = false; for (let k = a + 1; k <= i && ok; k++) { const c = P[k], t = ((c[0] - p[0]) * dx + (c[1] - p[1]) * dz) / l / l; if (Math.abs((c[0] - p[0]) * dz - (c[1] - p[1]) * dx) / l > 0.06 || Math.abs(p[2] + (q[2] - p[2]) * t - c[2]) > 0.06 || c[4] > 0 || q[4] > 0) ok = false; } } if (!ok) { o.push(P[i]); a = i; } } n1 += o.length; R.p = o; }
// ---- 道路縁の格子と、縁までの距離 ----
const EG = 8, eg = new Map(); EDG.forEach((s, i) => { if (s[4] > 1) return; for (let x = Math.floor(Math.min(s[0], s[2]) / EG); x <= Math.floor(Math.max(s[0], s[2]) / EG); x++) for (let z = Math.floor(Math.min(s[1], s[3]) / EG); z <= Math.floor(Math.max(s[1], s[3]) / EG); z++) { const k = x * 7919 + z; (eg.get(k) || eg.set(k, []).get(k)).push(i); } });
const sd = (x, z, s) => { const dx = s[2] - s[0], dz = s[3] - s[1], t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1))); return H(x - s[0] - dx * t, z - s[1] - dz * t); };
const edgeD = (x, z, M = 16) => { let b = M; const n = Math.ceil(M / EG), gx = Math.floor(x / EG), gz = Math.floor(z / EG); for (let a = -n; a <= n; a++) for (let c = -n; c <= n; c++) for (const i of eg.get((gx + a) * 7919 + gz + c) || []) b = Math.min(b, sd(x, z, EDG[i])); return b; };
const crossE = (ax, az, bx, bz) => { for (let x = Math.floor(Math.min(ax, bx) / EG); x <= Math.floor(Math.max(ax, bx) / EG); x++) for (let z = Math.floor(Math.min(az, bz) / EG); z <= Math.floor(Math.max(az, bz) / EG); z++) for (const i of eg.get(x * 7919 + z) || []) { const [cx, cz, dx, dz] = EDG[i], d = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx); if (!d) continue; const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / d, u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / d; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return true; } return false; };
// 走れる範囲（道・円）の外側までの距離（正＝中）
const SG = 24, sg = new Map(), put = (s) => { const w = s.w; for (let x = Math.floor((Math.min(s.a[0], s.b[0]) - w) / SG); x <= Math.floor((Math.max(s.a[0], s.b[0]) + w) / SG); x++) for (let z = Math.floor((Math.min(s.a[1], s.b[1]) - w) / SG); z <= Math.floor((Math.max(s.a[1], s.b[1]) + w) / SG); z++) { const k = x * 7919 + z; (sg.get(k) || sg.set(k, []).get(k)).push(s); } };
for (const R of roads) for (let i = 1; i < R.p.length; i++) { const a = R.p[i - 1], b = R.p[i]; put({ a, b, w: Math.min(a[2], b[2]) + EDGE, y: (a[4] + b[4]) / 2 }); }
const depth = (x, z, y = 0) => { let b = -9; for (const s of sg.get(Math.floor(x / SG) * 7919 + Math.floor(z / SG)) || []) if (Math.abs(s.y - y) < 0.5) b = Math.max(b, s.w - sd(x, z, [...s.a.slice(0, 2), ...s.b.slice(0, 2)])); return b; };
// ---- 交差点の円：中心は交差点の点。半径は道の半幅か、道路縁までの距離 ----
const junctions = [], pads = [];
for (const nd of nodes) {
  if (nd.ends.length < 3 || nd.y > 0.3) continue; const w = Math.max(...nd.ends.map((x) => { const P = roads[x.r].p; return (x.e ? P.at(-1) : P[0])[2]; })) + EDGE, e = edgeD(nd.nx, nd.nz); junctions.push([r2(nd.nx), r2(nd.nz), r2(CFG.long ? w : Math.max(w, Math.min(e, w * 1.35)))]); put({ a: [nd.nx, nd.nz], b: [nd.nx, nd.nz], w: junctions.at(-1)[2], y: 0 });
  // 隅切り：交差点のまわりで、道の外なのに道路縁の内側にある所を、道路縁に届くまでの円で埋める
  const R = w * 1.5 + 5, C = []; for (let a = -R; a <= R; a += 0.8) for (let c = -R; c <= R; c += 0.8) { const x = nd.nx + a, z = nd.nz + c; if (a * a + c * c > R * R || depth(x, z) > 0.9) continue; const d = edgeD(x, z, 9); if (d < 1.1 || d > 8.5 || crossE(nd.nx, nd.nz, x, z)) continue; C.push([d, x, z]); }
  C.sort((a, b) => b[0] - a[0]); let n = 0; for (const [d, x, z] of C) { if (n >= 6) break; if (depth(x, z) > d - 0.55) continue; put({ a: [x, z], b: [x, z], w: d, y: 0 }); pads.push([r2(x), r2(z), r2(d - 0.05)]); n++; }
}
// ---- コース ----
const adj = new Map(nodes.map((n) => [n, []])); roads.forEach((R, r) => { const a = endOf(r, 0).nd, b = endOf(r, 1).nd; adj.get(a).push([r, 0, b]); adj.get(b).push([r, 1, a]); });
const lenP = (P) => P.reduce((s, q, i) => s + (i ? H(q[0] - P[i - 1][0], q[1] - P[i - 1][1]) : 0), 0);
const keepIdx = () => { const m = new Map(); roads.forEach(({ p: P }, r) => { for (let j = 0; j + 1 < P.length; j++) { const k = Math.floor((P[j][0] + P[j + 1][0]) / 32) * 7919 + Math.floor((P[j][1] + P[j + 1][1]) / 32); (m.get(k) || m.set(k, []).get(k)).push([r, j]); } }); return m; };
for (const [id, G] of Object.entries(CFG.courses || {})) {
  // fix：前の線の一部を、点で書いた線（[x, z, 半幅]）に置き換える（道の幅を実測に直したら、線が道の端に寄ってしまう所）。pads：先に足す隅切り
  for (const { line: F, pads: fp } of G.fix || []) { for (const p of fp || []) { pads.push(p); put({ a: p, b: p, w: p[2], y: 0 }); } if (!F) continue; const S = A.courses[id], nr = (p) => S.reduce((m, q, i) => (H(q[0] - p[0], q[1] - p[1]) < H(S[m][0] - p[0], S[m][1] - p[1]) ? i : m), 0), a = nr(F[0]), b = nr(F.at(-1)); if (a < b) A.courses[id] = [...S.slice(0, a), ...F, ...S.slice(b + 1)]; }
  const src = A.courses[id], N0 = src.length, lockB = (A.courseBlocks || {})[id] || [], way = G.via ? G.via : null; // via：通る点（省略時は前の線）
  let ref = src.map((q) => q.slice(0, 2)); if (G.replace) for (const { from, to, line } of G.replace) { const nr = (p) => { let b = 0; ref.forEach((q, i) => { if (H(q[0] - p[0], q[1] - p[1]) < H(ref[b][0] - p[0], ref[b][1] - p[1])) b = i; }); return b; }; const a = nr(from), b = nr(to), f = a < b; ref = f ? [...ref.slice(0, a), ...line, ...ref.slice(b)] : [...ref.slice(0, b), ...line.slice().reverse(), ...ref.slice(a)]; }
  const gd = new Map(); ref.forEach((q, i) => { const k = Math.floor(q[0] / 20) * 7919 + Math.floor(q[1] / 20); (gd.get(k) || gd.set(k, []).get(k)).push(q); });
  const dr = (x, z) => { let b = 40; for (let a = -2; a <= 2; a++) for (let c = -2; c <= 2; c++) for (const q of gd.get((Math.floor(x / 20) + a) * 7919 + Math.floor(z / 20) + c) || []) b = Math.min(b, H(q[0] - x, q[1] - z)); return b; };
  let P = [], route = [], LK = null;
  if (G.line) {
    // 前の線のまま、いまの道のまん中へ寄せる（道順・上下に分けた車線を変えない）。中のバリケードのそばは動かさず、半幅も前の値まで
    const sg0 = keepIdx(), M = src.map((q, i) => { const a = src[(i + N0 - 1) % N0], b = src[(i + 1) % N0], l = H(b[0] - a[0], b[1] - a[1]) || 1; let bd = 9, o = null; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const [r, j] of sg0.get((Math.floor(q[0] / 16) + u) * 7919 + Math.floor(q[1] / 16) + v) || []) { const A0 = roads[r].p[j], B0 = roads[r].p[j + 1], dx = B0[0] - A0[0], dz = B0[1] - A0[1], L = H(dx, dz) || 1; const t = Math.max(0, Math.min(1, ((q[0] - A0[0]) * dx + (q[1] - A0[1]) * dz) / L / L)), d = H(q[0] - A0[0] - dx * t, q[1] - A0[1] - dz * t) + 4 * (1 - Math.abs(((b[0] - a[0]) * dx + (b[1] - a[1]) * dz) / l / L)); if (d < bd) { bd = d; o = [A0[0] + dx * t - q[0], A0[1] + dz * t - q[1], A0[4] + (B0[4] - A0[4]) * t]; } } return o; });
    const lk = src.map((q) => { const d = Math.min(1e9, ...lockB.map((b) => sd(q[0], q[1], b)), ...(G.lock || []).map((c) => H(q[0] - c[0], q[1] - c[1]) - c[2] + 12)); return Math.max(0, Math.min(1, (30 - d) / 14)); });
    P = src.map((q, i) => { let w = 0, x = 0, z = 0, y = 0; for (let k = -12; k <= 12; k++) { const m = M[(i + k + N0) % N0], e = Math.exp(-((k / 5) ** 2)); w += e; if (!m) continue; x += m[0] * e; z += m[1] * e; y += m[2] * e; } const f = w ? (1 - lk[i]) / w : 0; return [q[0] + x * f, q[1] + z * f, q[2], w ? y / w : 0, lk[i]]; });
    LK = true; console.log(id, '道の無い所', M.filter((m) => !m).length, '動かした量の最大', Math.max(...P.map((p, i) => H(p[0] - src[i][0], p[1] - src[i][1]))).toFixed(1), '固定', lk.filter((v) => v > 0.5).length);
  } else {
  const cost = roads.map((R) => { let c = 0; for (let i = 1; i < R.p.length; i++) { const l = H(R.p[i][0] - R.p[i - 1][0], R.p[i][1] - R.p[i - 1][1]), d = dr((R.p[i][0] + R.p[i - 1][0]) / 2, (R.p[i][1] + R.p[i - 1][1]) / 2); c += l * (1 + (Math.max(0, d - 3) / 4) ** 2); } return c; });
  const anc = []; ref.forEach((q, i) => { let b = null, bd = 6; for (const n of nodes) { const d = H(n.nx - q[0], n.nz - q[1]); if (d < bd) { bd = d; b = n; } } if (b && (!anc.length || anc.at(-1).n !== b)) { if (anc.length && i - anc.at(-1).i < (G.gap || 25)) return; anc.push({ n: b, i }); } });
  route = []; for (let k = 0; k < anc.length; k++) { const s = anc[k].n, t = anc[(k + 1) % anc.length].n; if (s === t) continue; const D = new Map([[s, 0]]), pv = new Map(), Q = [[0, s]]; while (Q.length) { let m = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[m][0]) m = i; const [d, u] = Q.splice(m, 1)[0]; if (u === t) break; if (d > D.get(u)) continue; for (const [r, e, v] of adj.get(u)) { const nd = d + cost[r]; if (nd < (D.get(v) ?? 1e12)) { D.set(v, nd); pv.set(v, [r, e, u]); Q.push([nd, v]); } } } const seg = []; for (let v = t; v !== s;) { const p = pv.get(v); if (!p) { console.log(id, 'つながらない', s.nx, s.nz, t.nx, t.nz); break; } seg.push(p); v = p[2]; } if (process.env.DBG) { const l = seg.reduce((v, p) => v + cost[p[0]], 0), l0 = 2 * (((anc[(k + 1) % anc.length].i - anc[k].i) + ref.length) % ref.length); if (l > l0 * 1.6 + 30) console.log('  遠回り', [s.nx, s.nz, t.nx, t.nz].map(Math.round).join(), Math.round(l), 'ref', l0); } route.push(...seg.reverse().map(([r, e]) => [r, e])); }
  if (process.env.DBG) console.log(id, 'anc', anc.length, 'route', route.length, route.slice(0, 12).map((q) => q.join(':')).join(' '), cost.filter((c) => !(c >= 0)).length);
  for (let ch = true; ch;) { ch = false; for (let i = 0; i < route.length; i++) { const a = route[i], b = route[(i + 1) % route.length]; if (route.length > 2 && a[0] === b[0] && a[1] !== b[1]) { route.splice(Math.max(i, (i + 1) % route.length), 1); route.splice(Math.min(i, (i + 1) % route.length), 1); ch = true; break; } } } // 行って戻る枝を外す
  for (const [r, e] of route) { const Q = e ? roads[r].p.slice().reverse() : roads[r].p; Q.forEach((q, i) => { if (i || !P.length) P.push([q[0], q[1], q[2], q[4]]); }); } P.pop();
  }
  // 2m おきに。曲がり角は、前後（道の広さに応じて）を引っ張らずにスプラインで丸める
  const res = (P, st) => { const s = [0]; const Q = [...P, P[0]]; for (let i = 1; i < Q.length; i++) s.push(s[i - 1] + H(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1])); const n = Math.round(s.at(-1) / st), o = []; let j = 0; for (let k = 0; k < n; k++) { const d = (s.at(-1) * k) / n; while (s[j + 1] < d) j++; const t = (d - s[j]) / (s[j + 1] - s[j] || 1); o.push(Q[j].map((v, m) => v + (Q[j + 1][m] - v) * t)); } return o; };
  P = res(P, 2); const N = P.length, lkv = P.map((p) => p[4] || 0), lkQ = (Q) => (LK ? Q.map((q, i) => (lkv[i] ? [q[0] + (P[i][0] - q[0]) * lkv[i], q[1] + (P[i][1] - q[1]) * lkv[i]] : q)) : Q), w = new Float64Array(N).fill(1), id0 = (i) => ((i % N) + N) % N;
  const turn = P.map((_, i) => { const a = P[id0(i - 3)], b = P[i], c = P[id0(i + 3)]; return Math.abs(wrap(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]))); });
  turn.forEach((t, i) => { if (t > 0.45) { const m = Math.round((2.2 + Math.min(4, P[i][2]) * 0.9) / 2 + (t > 1 ? 1 : 0)); for (let k = -m; k <= m; k++) w[id0(i + k)] = 0.015; } });
  const pad = 40, ix = Array.from({ length: N + 2 * pad }, (_, i) => id0(i - pad)), sp = (XZ, w, L) => { const s = [0]; for (let i = 1; i < ix.length; i++) s.push(s[i - 1] + Math.max(0.3, H(XZ[ix[i]][0] - XZ[ix[i - 1]][0], XZ[ix[i]][1] - XZ[ix[i - 1]][1]))); const [X, Z] = spline(s, [ix.map((i) => XZ[i][0]), ix.map((i) => XZ[i][1])], ix.map((i) => w[i]), L); return XZ.map((_, i) => [X[i + pad], Z[i + pad]]); };
  let Q = sp(P, w, 4); const yy = P.map((q) => q[3]);
  // 壁までの空きが足りない所を、空いている側へ少しずつ寄せる
  for (let it = 0; it < 60; it++) { const T = Q.map((q, i) => { const d0 = depth(q[0], q[1], yy[i]); if (d0 > 3.2) return q; const a = Q[id0(i - 1)], b = Q[id0(i + 1)], l = H(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; let m = q, md = d0; for (const e of [-0.25, 0.25]) { const x = q[0] + nx * e, z = q[1] + nz * e, d = depth(x, z, yy[i]); if (d > md + 0.02) { md = d; m = [x, z]; } } return m; }); Q = sp(T, new Float64Array(N).fill(1), 2.2); }
  const Y = yy.map((_, i) => { let v = 0; for (let k = -3; k <= 3; k++) v += yy[id0(i + k)]; return v / 7; }), need = CFG.courseMin ?? 1.6;
  // 曲がり角（半径 24m 未満）：車の前後が張り出しても回れる幅（半径 r で片側 2.2 + 9/r）を取る。外側は実際の道の端まで、足りない分は線を内側へ寄せて、内側の隅だけを切る
  const rad = (Q) => Q.map((_, i) => { const a = Q[id0(i - 2)], b = Q[i], c = Q[id0(i + 2)], g = wrap(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1])); return 4 / (Math.abs(g) < 4e-3 ? 4e-3 : g); });
  const turnW = (R) => { const t = R.map((r) => (Math.abs(r) < 24 ? Math.min(3.3, 2.2 + 9 / Math.abs(r)) : 0)); return t.map((_, i) => { let m = 0; for (let k = -7; k <= 7; k++) m = Math.max(m, t[id0(i + k)] - Math.max(0, Math.abs(k) - 2) * 0.12); return m; }); };
  for (let it = 0; it < 3; it++) {
    const R = rad(Q), t = turnW(R), dl = Q.map((q, i) => { if (!t[i] || Y[i] > 0.05) return 0; let r = 1e9; for (let k = -4; k <= 4; k++) if (Math.abs(R[id0(i + k)]) < Math.abs(r)) r = R[id0(i + k)]; const a = Q[id0(i - 1)], b = Q[id0(i + 1)], l = H(b[0] - a[0], b[1] - a[1]) || 1, sg = Math.sign(r), nx = ((b[1] - a[1]) / l) * sg, nz = (-(b[0] - a[0]) / l) * sg; let f = 0; while (f < 5 && depth(q[0] - nx * f, q[1] - nz * f) > 0) f += 0.1; const d = Math.max(0, Math.min(1.2, t[i] - f)); return [nx * d, nz * d]; });
    Q = Q.map((q, i) => { let x = 0, z = 0, w = 0; for (let k = -4; k <= 4; k++) { const e = Math.exp(-((k / 2) ** 2)), v = dl[id0(i + k)]; w += e; if (v) { x += v[0] * e; z += v[1] * e; } } return [q[0] + x / w, q[1] + z / w]; });
  }
  Q = sp(Q, new Float64Array(N).fill(1), 2.5);
  // ほぼ直角の角で半径 8.5m より小さい所は、線を内側へ丸める（車の最小の回転半径は約 5.5m。切り始めの遅れがあるので、線がそれに近いと曲がり切れない）
  for (let it = 0; it < 60; it++) { const R = rad(Q), f = R.map((_, i) => { let m = 0; for (let k = -5; k <= 5; k++) if (Math.abs(R[id0(i + k)]) < (CFG.cornerR ?? 8.5)) m = Math.max(m, 1 - Math.abs(k) / 6); return Y[i] > 0.05 ? 0 : m; }); if (!f.some(Boolean)) break; Q = Q.map((q, i) => { const a = Q[id0(i - 1)], b = Q[id0(i + 1)], w = 0.25 * f[i]; return [q[0] + (a[0] + b[0] - 2 * q[0]) * w, q[1] + (a[1] + b[1] - 2 * q[1]) * w]; }); }
  Q = lkQ(Q);
  const R = rad(Q).map(Math.abs), tw = turnW(R).map((v) => v - EDGE), D = Q.map((q, i) => depth(q[0], q[1], Y[i]));
  const W = D.map((d, i) => Math.max(d - EDGE, need, tw[i])).map((_, i, a) => { let m = 1e9; for (let k = -2; k <= 2; k++) m = Math.min(m, a[id0(i + k)] + Math.abs(k) * 0.12); return Math.max(m, tw[i]); });
  if (LK) W.forEach((v, i) => { if (lkv[i] > 0.3) W[i] = Math.min(P[i][2], Math.max(1.3, D[i] - EDGE)); });
  let g = 0; Q.forEach((q, i) => { if (!(lkv[i] > 0.3) && Y[i] < 0.05 && W[i] + EDGE > D[i] + 0.12) { pads.push([r2(q[0]), r2(q[1]), r2(W[i] + EDGE)]); g++; } }); for (const p of pads.slice(-g || pads.length)) put({ a: p, b: p, w: p[2], y: 0 });
  A.courses[id] = Q.map((q, i) => [r2(q[0]), r2(q[1]), r2(W[i]), ...(Y[i] > 0.02 ? [r2(Y[i])] : [])]);
  const st = W.slice().sort((a, b) => a - b); console.log(id, '長さ', Math.round(lenP([...Q, Q[0]])), 'm（前', Math.round(lenP(src)), 'm）道', route.length, '半幅＋路肩 最小/10%/中央', [st[0], st[(N * 0.1) | 0], st[N >> 1]].map((v) => (v + EDGE).toFixed(2)).join(' '), '最小の半径', Math.min(...R).toFixed(1), '足した隅切り', g, '前の線からの最大のずれ', Math.max(...Q.map((q) => dr(q[0], q[1]))).toFixed(1));
}
// ---- 分離帯：まとめた上下線の間（土地が変わって実測の線が無い所）----
for (const m of CFG.medians || []) { const i = A.medians.findIndex((M) => m.at && H(M[0][0] - m.at[0], M[0][1] - m.at[1]) < 1); if (i >= 0) A.medians.splice(i, 1); A.medians.push(m.p); } // at：外周で入っていた島を、まん中の線に置き換える
A.roads = roads.map(({ id, k, ...R }) => ({ ...R, p: R.p.map((q) => [r2(q[0]), r2(q[1]), r2(q[2]), Math.round(q[3] * 10) / 10, r2(q[4]), q[5]]) })); A.junctions = junctions; A.pads = pads; A.smooth = 2; if (CFG.source) A.source = CFG.source;
if (process.env.META) fs.writeFileSync(process.env.META, JSON.stringify(roads.map((R) => ({ id: R.id, k: R.k }))));
const head = fs.readFileSync(baseF, 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => (l.startsWith('// 自動生成') ? `// 自動生成（道：tools/real/net.py → tools/real/fit.mjs、建物・分離帯の仕上げ：tools/city_clean.mjs）。${A.source}` : l)).join('\n');
fs.writeFileSync(OUT, `${head}\nexport default ${JSON.stringify(A)};\n`);
console.log('道', roads.length, '点', n0, '→', n1, '長さ km', (roads.reduce((s, R) => s + lenP(R.p), 0) / 1000).toFixed(1), '交差点', junctions.length, '隅切り', pads.length, '線', chains.length);
