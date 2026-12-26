// 道に重なる所を切り取った（clip.py）あとの建物の並びに合わせて、付録（src/data/<街>_real.js の屋根・用途など）を並べ直す
// usage: node tools/real/align.mjs <切る前の src/data/<街>.js> <切る前の並びの付録.js> <切った後の <街>.js> <書き出す付録.js> [仮の付録.js（ground・areas・trees・poi が無い時に補う）]
import fs from 'fs';
const load = async (f) => { const t = fs.readFileSync(f, 'utf8'); return JSON.parse(t.slice(t.indexOf('export default') + 14).trim().replace(/;$/, '')); };
const [f0, f1, f2, out, extra] = process.argv.slice(2), A = await load(f0), R = await load(f1), B = await load(f2), H = f2.includes('yokohama') ? 4 : 3;
const dec = (D) => { const u = Buffer.from(D.buildings.data, 'base64'), I = new Int32Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.length)), o = []; for (let i = 0; i < I.length; ) { const n = I[i + H - 1], P = []; for (let k = 0; k < n; k++) P.push([I[i + H + 2 * k] / 10, I[i + H + 1 + 2 * k] / 10]); const xs = P.map((p) => p[0]), zs = P.map((p) => p[1]); o.push({ P, b: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] }); i += H + 2 * n; } return o; };
const inside = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > z !== P[j][1] > z && x < P[i][0] + ((z - P[i][1]) / (P[j][1] - P[i][1])) * (P[j][0] - P[i][0])) c = !c; return c; };
const a = dec(A), b = dec(B), G = new Map(), key = (i, j) => i * 100003 + j; a.forEach((q, i) => { for (let x = Math.floor(q.b[0] / 20); x <= Math.floor(q.b[2] / 20); x++) for (let z = Math.floor(q.b[1] / 20); z <= Math.floor(q.b[3] / 20); z++) { const k = key(x, z); (G.get(k) || G.set(k, []).get(k)).push(i); } });
if (a.length !== R.count) throw new Error('切る前の建物と付録の数が違う');
if (a.length === b.length) { fs.copyFileSync(f1, out); console.log('建物', a.length, '順番も数も同じ（clip.py は並びを変えない）：付録はそのまま'); process.exit(0); }
let lost = 0, dMax = 0; const src = b.map((q) => { // 中の点が入っている元の建物（点は 5×5 で数える）
  const V = new Map(); for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const x = q.b[0] + ((q.b[2] - q.b[0]) * (i + 0.5)) / 6, z = q.b[1] + ((q.b[3] - q.b[1]) * (j + 0.5)) / 6; if (!inside(q.P, x, z)) continue; for (const k of G.get(key(Math.floor(x / 20), Math.floor(z / 20))) || []) if (inside(a[k].P, x, z)) V.set(k, (V.get(k) || 0) + 1); }
  let m = -1, n = 0; for (const [k, v] of V) if (v > n) { n = v; m = k; } if (m < 0) { let d0 = 1e9; const cx = (q.b[0] + q.b[2]) / 2, cz = (q.b[1] + q.b[3]) / 2; a.forEach((r, k) => { const d = Math.hypot((r.b[0] + r.b[2]) / 2 - cx, (r.b[1] + r.b[3]) / 2 - cz); if (d < d0) { d0 = d; m = k; } }); lost++; dMax = Math.max(dMax, d0); } return m; });
const pick = (s, w) => { const u = Buffer.from(s, 'base64'), o = Buffer.alloc(src.length * w); src.forEach((k, i) => u.copy(o, i * w, k * w, k * w + w)); return o.toString('base64'); };
const X = extra ? await load(extra) : {}, W = { roofs: 3, shape: 1, dir: 1, eave: 2, ridge: 2, flat: 1, lot: 1, use: 1, est: 1, group: 2 }, N = { ...R, count: src.length }; for (const k in W) if (R[k]) N[k] = pick(R[k], W[k]);
for (const k of ['ground', 'areas', 'trees', 'treeOrigin', 'points']) if (!N[k] && X[k]) N[k] = X[k];
const near = (x, z) => { let m = -1, d0 = 14; b.forEach((q, i) => { const dx = Math.max(q.b[0] - x, 0, x - q.b[2]), dz = Math.max(q.b[1] - z, 0, z - q.b[3]), d = inside(q.P, x, z) ? -1 : Math.hypot(dx, dz) + 0.01; if (d < d0) { d0 = d; m = i; } }); return m; };
if (N.poi || X.poi) N.poi = (N.poi || X.poi).map((p) => ({ ...p, b: near(p.x, p.z) }));
const t = fs.readFileSync(f1, 'utf8'); fs.writeFileSync(out, t.slice(0, t.indexOf('export default')) + 'export default ' + JSON.stringify(N) + ';\n'); console.log('建物', a.length, '→', b.length, '元が見つからず近い物', lost, dMax.toFixed(1));
