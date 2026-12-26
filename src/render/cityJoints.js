// 道の継ぎ目（交差点でまっすぐつながる幅の広い道どうし）の折れ・こぶをならす：データの道の端は交差点ごとに横へ 0.5〜1m ずれている所があり、
// まっすぐ走ると左右に振られた。継ぎ目の点を前後の線の上へ寄せ、横の道の端・交差点の円も同じだけ動かす（読み込みのとき。動かすのは MAX m まで）
const REACH = 16, SIG = 6, MAX = 1.5;
const H = Math.hypot, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export function easeJoints(roads, junctions, fixed = () => false) {
  const ends = new Map(), J = [], cell = (v) => Math.floor(v / 3);
  roads.forEach((R, r) => [0, 1].forEach((e) => {
    const q = e ? R.p.at(-1) : R.p[0]; let n = null;
    for (let a = -1; a <= 1 && !n; a++) for (let b = -1; b <= 1 && !n; b++) n = (ends.get(cell(q[0]) + a + ',' + (cell(q[1]) + b)) || []).find((j) => H(j.x - q[0], j.z - q[1]) < 0.7 && Math.abs(j.y - q[4]) < 1) || null;
    if (!n) { n = { x: q[0], z: q[1], y: q[4], g: [] }; J.push(n); const k = cell(q[0]) + ',' + cell(q[1]); (ends.get(k) || ends.set(k, []).get(k)).push(n); }
    n.g.push({ R, e });
  }));
  // 端から中へ REACH m までの点（端を除く）と、端からの距離
  const arm = ({ R, e }, reach) => { const P = R.p, o = []; let s = 0; for (let i = 1; i < P.length - 1; i++) { const q = P[e ? P.length - 1 - i : i], b = P[e ? P.length - i : i - 1]; s += H(q[0] - b[0], q[1] - b[1]); if (s > reach) break; o.push([q, s]); } return o; };
  const wide = (R) => R.p.reduce((s, q) => s + q[2], 0) / R.p.length >= 5.5, end = (g) => (g.e ? g.R.p.at(-1) : g.R.p[0]);
  const at = (g, d) => { const P = g.R.p, n = P.length; let s = 0; for (let i = 1; i < n; i++) { const a = P[g.e ? n - i : i - 1], b = P[g.e ? n - 1 - i : i], l = H(b[0] - a[0], b[1] - a[1]); if (s + l >= d) { const t = (d - s) / l; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; } s += l; } return null; };
  let moved = 0;
  for (const n of J) {
    if (n.g.length < 2 || n.g.some((g) => fixed(end(g)))) continue;
    // まっすぐつながる 2 本（どちらかは幅の広い道）の組。二またの所もあるので、いちばんまっすぐな組から順に 2 回ずつ
    const pairs = [];
    for (let i = 0; i < n.g.length; i++) for (let j = i + 1; j < n.g.length; j++) {
      const A = n.g[i], B = n.g[j]; if (A.R === B.R || (!wide(A.R) && !wide(B.R))) continue; const a = at(A, 20), a9 = at(A, 9), b = at(B, 20), b9 = at(B, 9); if (!a || !b) continue;
      const t = Math.abs(wrap(Math.atan2(a9[0] - a[0], a9[1] - a[1]) - Math.atan2(b[0] - b9[0], b[1] - b9[1]))); if (t < 0.24) pairs.push({ t, A, B });
    }
    pairs.sort((u, v) => u.t - v.t);
    for (const { A, B } of [...pairs, ...pairs]) {
      const a = at(A, 20), a9 = at(A, 9), b = at(B, 20), b9 = at(B, 9), q = end(A); if (!a || !b) continue; const dx = b[0] - a[0], dz = b[1] - a[1], l = H(dx, dz), side = (x, z) => ((x - a[0]) * dz - (z - a[1]) * dx) / l;
      const off = side(q[0], q[1]) - (side(a9[0], a9[1]) + side(b9[0], b9[1])) / 2, a3 = at(A, 3), b3 = at(B, 3), k = Math.abs(wrap(Math.atan2(q[0] - a3[0], q[1] - a3[1]) - Math.atan2(b3[0] - q[0], b3[1] - q[1])));
      if (Math.abs(off) < 0.3 && k < 0.12) continue; // もともとまっすぐ
      // 2 本をつないだ線を、両端（REACH の先）を動かさずにならす
      const L = [...arm(A, REACH).map(([p, s]) => ({ p, s: -s })).reverse(), { p: q, s: 0 }, ...arm(B, REACH).map(([p, s]) => ({ p, s }))], out = [];
      for (let t = 0; t < 3; t++) {
        for (let i = 1; i < L.length - 1; i++) { let w = 0, x = 0, z = 0; for (const o of L) { const g = Math.exp(-(((o.s - L[i].s) / SIG) ** 2) / 2); w += g; x += g * o.p[0]; z += g * o.p[1]; }
          const f = Math.min(1, Math.min(L[i].s - L[0].s, L.at(-1).s - L[i].s) / SIG), nx = -dx / l, nz = -dz / l; let vx = (x / w - L[i].p[0]) * f, vz = (z / w - L[i].p[1]) * f; const u = vx * nx + vz * nz; vx -= u * nx; vz -= u * nz; const m = H(vx, vz) || 1, c = Math.min(1, MAX / 3 / m); out[i] = [vx * c, vz * c]; } // 線の向きには動かさない
        const x0 = q[0], z0 = q[1]; for (let i = 1; i < L.length - 1; i++) { L[i].p[0] += out[i][0]; L[i].p[1] += out[i][1]; }
        const sx = q[0] - x0, sz = q[1] - z0; // 継ぎ目の動き → つながるほかの道・交差点の円
        for (const g of n.g) { if (end(g) !== q) { end(g)[0] += sx; end(g)[1] += sz; } if (g !== A && g !== B) for (const [p, s] of arm(g, 12)) { const f = 1 - s / 12; p[0] += sx * f; p[1] += sz * f; } }
        for (const D of junctions) if (H(D[0] - x0, D[1] - z0) < 1.5) { D[0] += sx; D[1] += sz; }
      }
      moved++;
    }
  }
  return moved;
}
