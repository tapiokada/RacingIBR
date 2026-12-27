// 街のコース（TIME ATTACK・バトル）の当たりの線（走れる範囲の外形）を 0.5m ごとに取り、見える物とのずれを数える。
//   見えない壁：当たりの線の点から 1.4m 以内に、縁石・仕切り・分離帯・高欄・赤白の柵のどれも無い所（角で縁石だけを丸めた所は自然として別に数える）
//   通り抜け：赤白の柵・仕切りの箱が、走れる範囲の 0.5m より内側に立っている所
const seg = (x, z, ax, az, bx, bz) => { const X = bx - ax, Z = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * X + (z - az) * Z) / (X * X + Z * Z || 1))); return Math.hypot(ax + X * t - x, az + Z * t - z); };
export function courseWall(W, path) { // W：YokohamaWorld（組み立て済み）。返り値 { n, soft（自然な角の長さ m）, wall: [[x, z, ずれ]], pass: [[x, z, ずれ]] }
  const C = path.C, pc = path.corridor, add = W.scene.add; let g = null; W.scene.add = function (o) { g = o; return this; }; W.setCourse(path); W.scene.add = add;
  const { dist, soft } = W.courseSeen(C), Y = W.courseY(C), tr = [], T = new Map(), wall = [], pass = []; let n = 0, ns = 0;
  g.traverse((o) => { if (!o.isMesh || !o.geometry.index || o.position.x || /Plane|Sphere/.test(o.geometry.type)) return; const q = o.geometry.attributes.position, I = o.geometry.index.array; for (let i = 0; i < I.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const A = I[i + a], B = I[i + b]; if (q.getX(A) !== q.getX(B) || q.getZ(A) !== q.getZ(B)) tr.push([q.getX(A), q.getZ(A), q.getX(B), q.getZ(B)]); } });
  const f = (v) => Math.floor(v / 8), key = (u, v) => u * 65536 + v; for (const t of tr) for (let u = f(Math.min(t[0], t[2]) - 1.5); u <= f(Math.max(t[0], t[2]) + 1.5); u++) for (let v = f(Math.min(t[1], t[3]) - 1.5); v <= f(Math.max(t[1], t[3]) + 1.5); v++) { const k = key(u, v); (T.get(k) || T.set(k, []).get(k)).push(t); }
  const chk = (x, z, y) => { if (Math.abs(pc.query(x, z).d) > 0.06) return; n++; const d = dist(x, z, y); if (d <= 1.4) return; let e = d; for (const t of T.get(key(f(x), f(z))) || []) e = Math.min(e, seg(x, z, ...t)); if (e <= 1.4) return; if (soft(x, z, y, d)) ns++; else wall.push([x, z, e]); };
  pc.segs.forEach((s, j) => { const y = Y[Math.min(j, C.n - 1)], X = s.bx - s.ax, Z = s.bz - s.az, l = Math.hypot(X, Z) || 1; for (const sd of [-1, 1]) for (let t = 0; t < l; t += 0.5) chk(s.ax + (X * t - Z * sd * s.hw) / l, s.az + (Z * t + X * sd * s.hw) / l, y); for (let a = 0; a < 6.28; a += 0.5 / s.hw) chk(s.bx + Math.cos(a) * s.hw, s.bz + Math.sin(a) * s.hw, y); });
  for (const t of tr) { const m = Math.ceil(Math.hypot(t[2] - t[0], t[3] - t[1]) / 0.5); for (let i = 0; i <= m; i++) { const x = t[0] + ((t[2] - t[0]) * i) / m, z = t[1] + ((t[3] - t[1]) * i) / m, d = pc.query(x + 0.003, z + 0.002).d /* 仕切りの中心線の真上は、query が仕切りを数えないので少しずらす */; if (d < -0.5) pass.push([x, z, -d]); } }
  return { n, soft: ns / 2, wall, pass };
}
// 近い点（4m 以内）をまとめ、いちばんずれの大きい点と点の数にする
export const spots = (A) => { const O = []; for (const a of A) { const H = O.filter((g) => g.some((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 4)); if (!H.length) O.push([a]); else { H[0].push(a); for (const h of H.slice(1)) { H[0].push(...h); O.splice(O.indexOf(h), 1); } } } return O.map((g) => [...g.reduce((a, b) => (b[2] > a[2] ? b : a)), g.length]); };
