// 南横浜の縁石で、建物の壁で切った後に実際に描かれる区間をつなぎ（0.3m 以内）、合わせて 1.5m に満たない物を返す：[{ l, e: [[x0, z0, x1, z1, y, 区間の鍵], …] }]
import { segKey } from '../../src/render/cityDetail.js';
export function kerbBits(K) {
  const E = [], g = { quad() {} }, curb = K.curb; let key = ''; K.curb = (_, ax, ay, az, bx, by, bz) => { if (Math.hypot(bx - ax, bz - az) > 0.01) E.push([ax, az, bx, bz, ay, key]); };
  for (const { V } of [...K.runs, ...K.arcs]) if (!K.edgeBits?.has(V)) for (let i = 0; i < V.length - 1; i++) { const a = V[i], b = V[i + 1]; if (Math.abs(a.x - b.x) + Math.abs(a.z - b.z) >= 0.01) { key = segKey(a, b); K.curbW(g, a, b, (a.X + b.X) / 2, (a.Z + b.Z) / 2); } }
  K.curb = curb; const H = new Map(), hk = (x, z) => Math.floor(x / 2) * 65536 + Math.floor(z / 2), up = E.map((_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  E.forEach((e, i) => { const l = Math.hypot(e[2] - e[0], e[3] - e[1]), n = Math.ceil(l / 0.2); for (let k = 0; k <= n; k++) { const x = e[0] + ((e[2] - e[0]) * k) / n, z = e[1] + ((e[3] - e[1]) * k) / n, c = hk(x, z); let q = H.get(c); if (!q) H.set(c, (q = [])); q.push(i, x, z); } });
  E.forEach((e, i) => { for (const [x, z] of [[e[0], e[1]], [e[2], e[3]]]) for (const c of new Set([hk(x - 0.3, z - 0.3), hk(x + 0.3, z - 0.3), hk(x - 0.3, z + 0.3), hk(x + 0.3, z + 0.3)])) { const q = H.get(c) || []; for (let k = 0; k < q.length; k += 3) if (q[k] !== i && Math.hypot(q[k + 1] - x, q[k + 2] - z) < 0.3 && Math.abs(E[q[k]][4] - e[4]) < 0.6) { const a = root(i), b = root(q[k]); if (a !== b) up[a] = b; } } });
  const M = new Map(); E.forEach((e, i) => { const r = root(i); let s = M.get(r); if (!s) M.set(r, (s = { l: 0, e: [] })); s.l += Math.hypot(e[2] - e[0], e[3] - e[1]); s.e.push(e); });
  return [...M.values()].filter((s) => s.l < 1.5);
}
