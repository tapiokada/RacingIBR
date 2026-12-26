// 尼崎の道路網をなめらかに作り直す（src/data/amagasaki.js の後処理。生データは要らない）
// 道路縁から測った中心線・半幅は、交差点の角が開いている所で片側へ最大 4.8m ふくらみ、直進する道の継ぎ目で 10° 以上折れていた。
//   1. 直進する道どうしを交差点（継ぎ目）をまたいで 1 本の長い線につなぐ
//   2. 交差点の中と、幅が急に広がった所の測定値は信用せず（重みを小さく）、曲がりの小さい線（3 次の平滑化スプライン）を当てる
//   3. 交差点の点は、交わる 2 本の線の交点に置く。ほかの道の端はその点へつなぐ
//   4. 半幅も同じ線の上で均し、1m あたり HW_RATE m までの変化にする。交差点の円・TIME ATTACK のコースの線も一緒に動かす
// usage: node tools/amagasaki_smooth.mjs [入力（省略時は src/data/amagasaki.js。すでになめらかなら何もしない）]
//   作り直し：tools/amagasaki_data.mjs でデータを作ったあとに 1 回だけ → 続けて tools/city_clean.mjs（建物・分離帯）
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
const OUT = 'src/data/amagasaki.js', IN = process.argv[2] || OUT;
const A = (await import(pathToFileURL(path.resolve(IN)))).default;
if (A.smooth) { console.log('すでに処理ずみ'); process.exit(0); }
const L_XZ = 8, L_HW = 9, HW_RATE = 0.12, W0 = 0.004, H = Math.hypot, r2 = (v) => Math.round(v * 100) / 100;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// 塚口の跨線橋の南の坂：下をくぐる地上の道（-385,-1065）の上で路面が 1.7m しかなく、下の道が盛土の壁でふさがれていた。
// くぐる所を 4.7m にして、その先の坂を地上の道の区間まで延ばす（最大 6.6%）
{
  A.roads[263].lv = 1;
  const seq = [243, 244, 242, 253, 267, 263].map((r) => A.roads[r].p), Q = seq.flatMap((P, k) => P.map((q) => ({ q, k }))), s = [0], C = [-385, -1065];
  for (let i = 1; i < Q.length; i++) s.push(s[i - 1] + (Q[i].k === Q[i - 1].k ? H(Q[i].q[0] - Q[i - 1].q[0], Q[i].q[1] - Q[i - 1].q[1]) : 0));
  let c = 0; Q.forEach(({ q }, i) => { if (H(q[0] - C[0], q[1] - C[1]) < H(Q[c].q[0] - C[0], Q[c].q[1] - C[1])) c = i; });
  Q.forEach(({ q }, i) => { const d = s[i] - s[c], t = Math.max(0, Math.min(1, (d - 8) / 107)), y = d < 8 ? 4.7 - Math.min(0, d) * 0.012 : 4.7 * (1 - t * t * (3 - 2 * t)); q[4] = r2(Math.max(q[4], y < 0.02 ? 0 : y)); });
}

const old = A.roads.map((R) => R.p.map((q) => q.slice()));

// 3 次の平滑化スプライン：Σ w (q-y)² + λ ∫ q''²（λ = L⁴）。s：道に沿った距離
function spline(s, Y, w, L) {
  const n = s.length, lam = L ** 4, h = []; for (let i = 0; i < n - 1; i++) h.push(Math.max(0.3, s[i + 1] - s[i]));
  const a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), Q = Y.map((y) => Float64Array.from(y));
  for (let i = 0; i < n; i++) { const W = w[i] * ((h[i - 1] || h[i] || 1) + (h[i] || h[i - 1] || 1)) / 2; a[i] = W + 1e-9; for (const q of Q) q[i] *= W + 1e-9; }
  for (let i = 1; i < n - 1; i++) {
    const m = (h[i - 1] + h[i]) / 2, d = [1 / h[i - 1] / m, -(1 / h[i - 1] + 1 / h[i]) / m, 1 / h[i] / m], k = lam * m;
    a[i - 1] += k * d[0] * d[0]; a[i] += k * d[1] * d[1]; a[i + 1] += k * d[2] * d[2]; b[i - 1] += k * d[0] * d[1]; b[i] += k * d[1] * d[2]; c[i - 1] += k * d[0] * d[2];
  }
  const D = new Float64Array(n), l1 = new Float64Array(n), l2 = new Float64Array(n); // LDLᵀ（帯幅 2）
  for (let i = 0; i < n; i++) { D[i] = a[i] - (i > 0 ? l1[i - 1] ** 2 * D[i - 1] : 0) - (i > 1 ? l2[i - 2] ** 2 * D[i - 2] : 0); l1[i] = (b[i] - (i > 0 ? l1[i - 1] * l2[i - 1] * D[i - 1] : 0)) / D[i]; l2[i] = c[i] / D[i]; }
  for (const q of Q) { for (let i = 0; i < n; i++) q[i] -= (i > 0 ? l1[i - 1] * q[i - 1] : 0) + (i > 1 ? l2[i - 2] * q[i - 2] : 0); for (let i = 0; i < n; i++) q[i] /= D[i]; for (let i = n - 1; i >= 0; i--) q[i] -= (i < n - 1 ? l1[i] * q[i + 1] : 0) + (i < n - 2 ? l2[i] * q[i + 2] : 0); }
  return Q;
}
// ---- 交差点（道の端の集まり）と、直進する相手 ----
const nodes = [], E = [];
old.forEach((P, r) => [0, 1].forEach((e) => {
  const q = e ? P.at(-1) : P[0]; let nd = nodes.find((n) => H(n.x - q[0], n.z - q[1]) < 0.7 && Math.abs(n.y - q[4]) < 1);
  if (!nd) nodes.push((nd = { x: q[0], z: q[1], y: q[4], ends: [] }));
  const x = { r, e, nd, mate: null, hw: q[2] }; nd.ends.push(x); E.push(x);
}));
const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
const RHW = old.map((P) => med(P.map((q) => q[2])));
const at = (P, e, d) => { const Q = e ? P.slice().reverse() : P; let a = 0; for (let i = 1; i < Q.length; i++) { const l = H(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]); if (a + l >= d) { const t = (d - a) / l; return [Q[i - 1][0] + (Q[i][0] - Q[i - 1][0]) * t, Q[i - 1][1] + (Q[i][1] - Q[i - 1][1]) * t]; } a += l; } return Q.at(-1).slice(0, 2); };
for (const nd of nodes) {
  // 向き：交差点のふくらみを避けて 12m → 27m 先（短い道は端まで）
  for (const x of nd.ends) { const P = old[x.r], a = at(P, x.e, 12), b = at(P, x.e, 27), o = [nd.x, nd.z]; const [u, v] = H(b[0] - a[0], b[1] - a[1]) > 5 ? [a, b] : [o, b]; x.h = Math.atan2(v[0] - u[0], v[1] - u[1]); x.far = b; }
  const C = [];
  nd.ends.forEach((a, i) => nd.ends.forEach((b, j) => { if (j <= i || a.r === b.r) return; const d = Math.abs(wrap(a.h - b.h - Math.PI)), k = Math.abs(wrap(Math.atan2(nd.x - a.far[0], nd.z - a.far[1]) - Math.atan2(b.far[0] - nd.x, b.far[1] - nd.z))); if (Math.max(d, k * 0.8) < 0.7) C.push([d + k * 0.5 + 0.06 * Math.abs(RHW[a.r] - RHW[b.r]), a, b]); }));
  for (const [, a, b] of C.sort((x, y) => x[0] - y[0])) if (!a.mate && !b.mate) { a.mate = b; b.mate = a; }
}
const endOf = (r, e) => E[2 * r + e];
// ---- 直進する道を 1 本の線（chain）に ----
const used = new Set(), chains = [];
for (let r0 = 0; r0 < old.length; r0++) {
  if (used.has(r0)) continue;
  let r = r0, e = 0, g = 0; while (endOf(r, e).mate && endOf(r, e).mate.r !== r0 && g++ < 200) { const m = endOf(r, e).mate; r = m.r; e = 1 - m.e; }
  const pts = [], C = { pts, nd: [] }; let cur = r, ent = e;
  for (;;) {
    used.add(cur); const N = old[cur].length, ord = Array.from({ length: N }, (_, i) => (ent ? N - 1 - i : i));
    if (!pts.length) C.nd.push([0, endOf(cur, ent).nd]);
    ord.forEach((i, k) => { if (!k && pts.length) pts.at(-1).ref.push([cur, i]); else pts.push({ ref: [[cur, i]] }); });
    const out = endOf(cur, 1 - ent); C.nd.push([pts.length - 1, out.nd]);
    if (!out.mate || used.has(out.mate.r)) break; cur = out.mate.r; ent = out.mate.e;
  }
  chains.push(C);
}
// ---- 当てはめ ----
for (const C of chains) {
  const q = C.pts.map((p) => p.ref.map(([r, i]) => old[r][i])), n = q.length;
  C.X = q.map((a) => a[0][0]); C.Z = q.map((a) => a[0][1]); C.hw0 = q.map((a) => Math.min(...a.map((b) => b[2])));
  C.R = new Set(C.pts.flatMap((p) => p.ref.map(([r]) => r)));
  const S = (X, Z) => { const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.max(0.05, H(X[i] - X[i - 1], Z[i] - Z[i - 1]))); return s; };
  C.S = S; C.s = S(C.X, C.Z);
  // 半幅の目安：前後 ±30m の中央値。広がりすぎ・狭まりすぎの点は、中心もずれているので重みを小さく
  C.med = C.hw0.map((_, i) => { const w = []; for (let j = i; j >= 0 && C.s[i] - C.s[j] < 30; j--) w.push(C.hw0[j]); for (let j = i + 1; j < n && C.s[j] - C.s[i] < 30; j++) w.push(C.hw0[j]); return med(w); });
  C.w = C.hw0.map((h, i) => Math.max(W0, Math.exp(-(((h - C.med[i]) / 0.5) ** 2))));
  C.wh = C.w.slice();
  for (const [k, nd] of C.nd) {
    const others = nd.ends.filter((x) => !C.R.has(x.r)); if (!others.length) continue;
    const rad = Math.max(...others.map((x) => RHW[x.r])) + 7;
    for (let i = 0; i < n; i++) { const d = Math.abs(C.s[i] - C.s[k]); if (d < rad) { C.w[i] = Math.min(C.w[i], W0); C.wh[i] = Math.min(C.wh[i], W0); } else if (d < rad + 6) C.w[i] *= (d - rad) / 6; }
  }
  // 交差点だらけで測定値が 1 つも残らない短い線は、端の点を信用する
  if (C.w.filter((v) => v > 0.3).length < 3) for (let i = 0; i < n; i++) C.w[i] = Math.max(C.w[i], 0.1);
  for (const [k, nd] of C.nd) if (nd.ends.length === 1) C.w[k] = 20; // 行き止まり・範囲の端
}
const fit = (C, fix) => {
  for (let it = 0; it < 2; it++) {
    const X = C.X.slice(), Z = C.Z.slice(), w = C.w.slice();
    if (fix) for (const [k, nd] of C.nd) { X[k] = nd.nx; Z[k] = nd.nz; w[k] = 1e5; }
    const s = it || fix ? C.S(C.nX || X, C.nZ || Z) : C.s;
    [C.nX, C.nZ] = spline(s, [X, Z], w, L_XZ).map((a) => Array.from(a));
  }
};
for (const C of chains) fit(C, false);
// 測定値を信用できる所（重み 0.5 以上）で 0.6m より大きくずれる＝本物の曲がり角：重みを上げて、角を削りすぎない
for (let it = 0; it < 4; it++) for (const C of chains) {
  C.w0 ||= C.w.slice(); const c0 = (k) => C.pts[k].ref[0]; let ch = false;
  C.w = C.w.map((w, i) => { if (C.w0[i] < 0.5) return w; const [r, j] = c0(i), e = H(C.nX[i] - old[r][j][0], C.nZ[i] - old[r][j][1]); if (e < 0.6) return w; ch = true; return Math.min(80, w * (1 + (e / 0.5) ** 2)); });
  if (ch) fit(C, false);
}
// 交差点の点：いちばん太い直進の線の上で、ほかの線との交点（交わる角度が浅いときは線の上の点のまま）
const inc = new Map(nodes.map((n) => [n, []]));
for (const C of chains) C.nd.forEach(([k, nd]) => inc.get(nd).push({ C, k, thru: k > 0 && k < C.pts.length - 1, hw: C.med[k] }));
for (const nd of nodes) {
  const I = inc.get(nd).sort((a, b) => b.thru - a.thru || b.hw - a.hw), P = I[0], T = ({ C, k }) => { const a = Math.max(0, k - 1), b = Math.min(C.pts.length - 1, k + 1), x = C.nX[b] - C.nX[a], z = C.nZ[b] - C.nZ[a], l = H(x, z) || 1; return [x / l, z / l]; };
  let x = P.C.nX[P.k], z = P.C.nZ[P.k]; const [ux, uz] = T(P), us = [];
  for (const o of I.slice(1)) { const [vx, vz] = T(o), sn = ux * vz - uz * vx; if (Math.abs(sn) < 0.4) continue; us.push([((o.C.nX[o.k] - x) * vz - (o.C.nZ[o.k] - z) * vx) / sn, o.thru ? 2 + o.hw : 1]); }
  if (us.length) { const W = us.reduce((s, u) => s + u[1], 0), u = Math.max(-5, Math.min(5, us.reduce((s, v) => s + v[0] * v[1], 0) / W)); x += ux * u; z += uz * u; }
  const d = H(x - nd.x, z - nd.z), m = d > 6 ? 6 / d : 1; nd.nx = nd.x + (x - nd.x) * m; nd.nz = nd.z + (z - nd.z) * m;
}
// すぐ隣の交差点（道の長さ 25m 未満）は、動かした結果で前後が入れ替わったり縮んだりしないよう、道に沿った向きの動きをそろえる
const links = old.map((P, r) => ({ a: endOf(r, 0).nd, b: endOf(r, 1).nd, l: H(P[0][0] - P.at(-1)[0], P[0][1] - P.at(-1)[1]) })).filter((k) => k.a !== k.b && k.l < 25 && k.l > 0.7);
for (let it = 0; it < 30; it++) for (const { a, b, l } of links) {
  const ux = (b.x - a.x) / l, uz = (b.z - a.z) / l, len = (b.nx - a.nx) * ux + (b.nz - a.nz) * uz, lo = l * 0.75, hi = l * 1.35, e = len < lo ? lo - len : len > hi ? hi - len : 0;
  if (e) { a.nx -= (ux * e) / 2; a.nz -= (uz * e) / 2; b.nx += (ux * e) / 2; b.nz += (uz * e) / 2; }
}
for (const C of chains) fit(C, true);
// 半幅：中央値からの外れを除いて均し、変化を HW_RATE まで（狭い方に合わせる）
for (const C of chains) {
  const n = C.pts.length, s = C.S(C.nX, C.nZ), y = C.hw0.map((h, i) => Math.min(h, C.med[i] * 1.12));
  let h = Array.from(spline(s, [y], C.wh, L_HW)[0]).map((v, i) => Math.max(2.2, Math.min(v, Math.max(C.med[i] * 1.15, C.hw0[i]))));
  for (let i = 1; i < n; i++) h[i] = Math.min(h[i], h[i - 1] + HW_RATE * (s[i] - s[i - 1])); for (let i = n - 2; i >= 0; i--) h[i] = Math.min(h[i], h[i + 1] + HW_RATE * (s[i + 1] - s[i]));
  h = Array.from(spline(s, [h], h.map(() => 1), 4)[0]);
  C.pts.forEach((p, i) => p.ref.forEach(([r, j]) => { const q = A.roads[r].p[j]; q[0] = r2(C.nX[i]); q[1] = r2(C.nZ[i]); q[2] = r2(h[i]); }));
}
// 交差点の円
for (const j of A.junctions) { let b = null, bd = 3; for (const nd of nodes) { const d = H(nd.x - j[0], nd.z - j[1]); if (d < bd) { bd = d; b = nd; } } if (b) { j[0] = r2(j[0] + b.nx - b.x); j[1] = r2(j[1] + b.nz - b.z); } }

// ---- コース：元の道の線からのずれを新しい道の線へ移す。交差点で曲がる角の丸みは元のまま。幅は道の幅から測り直す ----
const RG = 12, grid = new Map(); old.forEach((P, r) => P.forEach((q, i) => { if (i < P.length - 1) { const k = Math.floor(q[0] / RG) * 7919 + Math.floor(q[1] / RG); (grid.get(k) || grid.set(k, []).get(k)).push([r, i]); } }));
const near = (x, z, y, hx, hz) => { let b = null, bs = 1e9; for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const [r, i] of grid.get((Math.floor(x / RG) + a) * 7919 + Math.floor(z / RG) + c) || []) { const p = old[r][i], q = old[r][i + 1], dx = q[0] - p[0], dz = q[1] - p[1], l = H(dx, dz) || 1, t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / l / l)), d = H(x - p[0] - dx * t, z - p[1] - dz * t), al = Math.abs(dx * hx + dz * hz) / l, sc = d + (1 - al) * 5 + Math.abs((p[4] || 0) - (y || 0)) * 3; if (sc < bs) { bs = sc; b = { r, i, t, d, al }; } } return b; };
for (const [id, P] of Object.entries(A.courses)) {
  const N = P.length, T = [], T0 = P.map((q) => q[3] || 0);
  for (let i = 0; i < N; i++) {
    const a = P[(i - 2 + N) % N], b = P[(i + 2) % N], l = H(b[0] - a[0], b[1] - a[1]) || 1, [x, z, , y] = P[i], m = near(x, z, y, (b[0] - a[0]) / l, (b[1] - a[1]) / l);
    if (!m || m.d > 9) { T.push([x, z, 0.2, P[i][2]]); continue; }
    const o = old[m.r], w = A.roads[m.r].p, L2 = (A, k) => A[m.i][k] + (A[m.i + 1][k] - A[m.i][k]) * m.t, ox = L2(o, 0), oz = L2(o, 1), nx = L2(w, 0), nz = L2(w, 1); T0[i] = L2(w, 4);
    const k = m.al > 0.9 && m.d < 4.5 ? 0 : Math.min(1, m.d / 2); // 道に沿う所は新しい中心線の上、曲がり角では元のずれのまま
    T.push([nx + (x - ox) * k, nz + (z - oz) * k, m.al > 0.9 && k < 0.3 ? 1 : 0.03, L2(w, 2) + 0.6 + (m.al > 0.9 ? 0 : m.d * 0.8)]);
  }
  // 曲がり角の前後（広い道ほど長く）は元の点に引っ張られないようにして、なめらかな弧にする
  for (let i = 0; i < N; i++) { const a = P[(i - 4 + N) % N], b = P[i], c = P[(i + 4) % N]; if (Math.abs(wrap(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1]))) > 0.6) for (let m = Math.ceil(P[i][2] / 1.8), k = -m; k <= m; k++) T[(i + k + N) % N][2] = Math.min(T[(i + k + N) % N][2], 0.02); }
  const pad = 60, ix = Array.from({ length: N + 2 * pad }, (_, i) => (i - pad + N) % N), s = [0]; for (let i = 1; i < ix.length; i++) s.push(s[i - 1] + Math.max(0.3, H(P[ix[i]][0] - P[ix[i - 1]][0], P[ix[i]][1] - P[ix[i - 1]][1])));
  const [X, Z] = spline(s, [ix.map((i) => T[i][0]), ix.map((i) => T[i][1])], ix.map((i) => T[i][2]), 5);
  const raw = T.map((t) => t[3]), md = raw.map((_, i) => med(Array.from({ length: 13 }, (_, k) => raw[(i + k - 6 + N) % N]))), hs = md.map((_, i) => { let v = 0; for (let k = -4; k <= 4; k++) v += md[(i + k + N) % N]; return Math.max(3.2, v / 9); });
  const Q = P.map((_, i) => [X[i + pad], Z[i + pad]]);
  const rr = Q.map((_, i) => { const a = Q[(i - 5 + N) % N], b = Q[i], c = Q[(i + 5) % N], ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1], g = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)); return g > 1e-3 ? 10 / g : 1e9; });
  const boost = rr.map((r) => (r < 12 ? Math.min(3, (12 - r) * 0.35) : 0)), hb = hs.map((h, i) => { let b = 0; for (let k = -8; k <= 8; k++) b = Math.max(b, boost[(i + k + N) % N] * (1 - Math.abs(k) / 9)); return h + b; });
  // 路面の高さ（跨線橋）：道の高さを前後の中央値・平均でならす（tools/amagasaki_data.mjs と同じ）
  const ym = T0.map((_, i) => med([-3, -2, -1, 0, 1, 2, 3].map((k) => T0[(i + k + N) % N]))), ys = ym.map((_, i) => [-3, -2, -1, 0, 1, 2, 3].reduce((v, k) => v + ym[(i + k + N) % N], 0) / 7);
  A.courses[id] = P.map((q, i) => [r2(Q[i][0]), r2(Q[i][1]), r2(hb[i]), ...(ys[i] > 0.02 ? [r2(ys[i])] : [])]);
}
// 曲がり角の内側でコースの端が道の外へ出る所：コースの幅の円（隅切り）を足して、街でも同じ所を走れるようにする
{
  const D = (x, z, y) => { let d = 1e9; for (const R of A.roads) for (let i = 0; i < R.p.length - 1; i++) { const a = R.p[i], b = R.p[i + 1]; if (Math.abs(a[0] - x) > 30 || Math.abs(a[1] - z) > 30 || Math.abs((a[4] + b[4]) / 2 - y) > 0.5) continue; const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, H(x - a[0] - dx * t, z - a[1] - dz * t) - Math.min(a[2], b[2]) - 0.6); } for (const j of [...A.junctions, ...A.pads]) d = Math.min(d, H(x - j[0], z - j[1]) - j[2]); return d; };
  let g = 0; A.pads = [];
  for (const id of ['shioe_short', 'shioe_long', 'sakabe']) { const P = A.courses[id], N = P.length; P.forEach((q, i) => { const a = P[(i - 1 + N) % N], b = P[(i + 1) % N], l = H(b[0] - a[0], b[1] - a[1]) || 1; for (const sd of [-1, 1]) { const x = q[0] - ((b[1] - a[1]) / l) * sd * q[2], z = q[1] + ((b[0] - a[0]) / l) * sd * q[2]; if (D(x, z, q[3] || 0) < 0.4 || (q[3] || 0) > 0.05) continue; A.pads.push([q[0], q[1], r2(q[2] + 0.1)]); g++; } }); }
  console.log('足した隅切り', g);
}
A.smooth = 1;
const head = fs.readFileSync(IN, 'utf8').split('\n').filter((l) => l.startsWith('//')).map((l) => (l.startsWith('// 自動生成') ? l.replace('（tools/amagasaki_data.mjs）', '（tools/amagasaki_data.mjs → amagasaki_smooth.mjs → city_clean.mjs）') : l)).join('\n');
fs.writeFileSync(OUT, `${head}\nexport default ${JSON.stringify(A)};\n`);
const mv = nodes.map((n) => H(n.nx - n.x, n.nz - n.z)).sort((a, b) => a - b); let mx = 0; old.forEach((P, r) => P.forEach((q, i) => { mx = Math.max(mx, H(q[0] - A.roads[r].p[i][0], q[1] - A.roads[r].p[i][1])); }));
console.log('線', chains.length, '交差点の動き 中央', mv[mv.length >> 1].toFixed(2), '95%', mv[Math.floor(mv.length * 0.95)].toFixed(2), '点の動きの最大', mx.toFixed(2));
