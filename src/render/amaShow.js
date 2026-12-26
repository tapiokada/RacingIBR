// 尼崎の見せ場：卸売市場の荷さばき場（明かりのともる搬入口とトラック）・煙突のある銭湯・棟の番号の付いた団地。施設の名前は架空。
// 道の形・当たり判定には触らない（すべて走れる範囲の 1m より外）。場所は、道に面した空き地から目あての点に近い所を選ぶ
import * as THREE from 'three';
import { canvasTex } from './world.js';
import { hash } from './cityGeo.js';

const FONT = '"Hiragino Sans","Noto Sans JP","Noto Sans CJK JP",sans-serif', BLOCK = 1 | 2 | 4 | 8 | 32 | 64;
// 目あての点 (tx,tz) に近い、間口 W・奥行き D の空き地。at(a,d)：a は道に沿う向き、d は道から離れる向き
function findLot(K, tx, tz, W, D, off, R) {
  let best = null, bd = R; const N = K.net;
  for (const L of N.links) {
    if (L.inner || L.anyUp || L.len < W * 0.6) continue;
    for (let s = W / 2 - 4; s <= L.len - W / 2 + 4; s += 4) for (const sd of [-1, 1]) {
      const m = N.at(L, s), X = m.nx * sd, Z = m.nz * sd, o = m.hw + 0.6 + (m.bits & (sd < 0 ? 1 : 2) ? Math.max(1.6, Math.min(5, m.wk)) : 1.6) + off, d0 = Math.hypot(m.x + X * (o + D / 2) - tx, m.z + Z * (o + D / 2) - tz); if (d0 >= bd) continue;
      const at = (a, d) => [m.x + m.nz * a + X * (o + d), m.z - m.nx * a + Z * (o + d)]; let ok = true;
      for (let a = -W / 2; ok && a <= W / 2 + 0.01; a += W / Math.ceil(W / 1.9)) for (let d = -0.6; d <= D + 0.01; d += (D + 0.6) / Math.ceil(D / 1.9)) { const p = at(a, d); if (K.look(p[0], p[1]) & BLOCK || K.onAny(p[0], p[1], 1, null)) { ok = false; break; } }
      if (ok) { bd = d0; best = { at, X: -X, Z: -Z, tx: m.nz, tz: -m.nx, rot: Math.atan2(-X, -Z), W, D }; }
    }
  }
  if (best) for (let a = -W / 2 - 0.5; a <= W / 2 + 0.5; a += 1.5) for (let d = -1; d <= D + 0.5; d += 1.5) K.mark(...best.at(a, d), 9);
  return best;
}
const kitOf = (K, P) => { const c = P.at(0, P.D / 2), box = (G, a, y, d, w, h, t, b) => { const p = P.at(a, d); G.box(p[0], y, p[1], w, h, t, P.rot, b); }; return { box, big: K.C.at('big', ...c), e: K.C.at('glow', ...c), g: K.C.at('tree', ...c), car: K.C.at('car', ...c), two: K.C.at('two', ...c), pave: K.C.at('cover', ...c) }; };
const board = (K, P, map, a, y, d, w, h, side) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, color: 0xe0e0e0 })), p = P.at(a, d); m.position.set(p[0], y, p[1]); m.rotation.y = P.rot + (side || 0); K.C.add(m, 900); m.updateMatrix(); m.updateMatrixWorld(); };
const text = (s, w, h, bg, fg, vert) => canvasTex(w, h, (g) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; if (vert) { const n = s.length, q = h / n; g.font = `900 ${Math.min(w * 0.86, q * 0.9)}px ${FONT}`; [...s].forEach((c, i) => g.fillText(c, w / 2, q * (i + 0.5))); } else { let q = h * 0.66; g.font = `900 ${q}px ${FONT}`; const l = g.measureText(s).width; if (l > w * 0.92) g.font = `900 ${(q * w * 0.92) / l}px ${FONT}`; g.fillText(s, w / 2, h / 2 + 2); } }, false);
const ground = (P, G, col) => { G.rgb(col); const n = Math.ceil(P.W / 8), m = Math.ceil(P.D / 8); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const q = (u, v) => P.at(-P.W / 2 + (P.W * u) / n, (P.D * v) / m), A = q(i, j), B = q(i + 1, j), C = q(i + 1, j + 1), D = q(i, j + 1); G.quad(A[0], 0.0, A[1], B[0], 0.0, B[1], C[0], 0.0, C[1], D[0], 0.0, D[1], 0, 1, 0, i, j, i + 1, j + 1); } };

// 荷さばき場：明るい土間・ひさし・番号の付いた搬入口・発泡スチロールの箱と木のパレット・後ろ向きに着けたトラック
function market(K, P) {
  const { box, big, e, g, car, pave } = kitOf(K, P), W = P.W - 1, B = 6, bw = W / B, F = 7.5; ground(P, pave, 0xd0ccc2);
  big.rgb(0xa8aaa4); box(big, 0, -0.1, P.D - 0.6, W, 7, 0.5); for (const s of [-1, 1]) box(big, s * W / 2, -0.1, (F + P.D) / 2, 0.4, 7, P.D - F); big.rgb(0x7c8488); box(big, 0, 6.6, (F + P.D) / 2 - 1.8, W + 1, 0.4, P.D - F + 4.6, true); big.rgb(0x2c5a7a); box(big, 0, 6.0, F - 3.9, W + 1, 1.2, 0.3, true); big.rgb(0xb4b0a6); box(big, 0, -0.1, (F + P.D) / 2, W, 1.0, P.D - F); // 床は 0.9m 高い荷台の高さ
  e.rgb(0xe8dcc0, 0.62); box(e, 0, 0.95, P.D - 0.95, W - 0.6, 5.2, 0.1); for (let k = 0; k < B; k++) for (const d of [F + 1.5, F - 2.4]) { e.rgb(0xf4faff); box(e, -W / 2 + bw * (k + 0.5), 6.38, d, bw * 0.62, 0.1, 0.22); }
  for (let k = 0; k <= B; k++) { g.rgb(0x8a9298); box(g, -W / 2 + bw * k, 0, F, 0.3, 6.6, 0.3); box(g, -W / 2 + bw * k, 0, F - 3.7, 0.2, 6.6, 0.2); g.rgb(0xe8c020); box(g, -W / 2 + bw * k, 0, F - 3.7, 0.24, 1.1, 0.24); }
  for (let k = 0; k < B; k++) { const a = -W / 2 + bw * (k + 0.5), q = hash(k * 3.3, 7); board(K, P, text(String(k + 1), 64, 64, '#f4f4ec', '#1c3a5a'), a, 5.55, F - 0.2, 0.9, 0.9);
    for (let j = 0; j < 7; j++) { const u = hash(k, j), x = a + (u - 0.5) * bw * 0.8, d = F + 1.2 + hash(j, k) * (P.D - F - 3), n = 1 + Math.floor(hash(j * 2.1, k) * 4); g.rgb([0xf0f4f4, 0xe8ecec, 0x3a7ac8, 0xc89a5a, 0x58a868][Math.floor(u * 4.99)]); for (let i = 0; i < n; i++) box(g, x, 0.9 + i * 0.36, d, 1.0, 0.34, 0.75); }
    if (q < 0.7) { const c = [0xe8ecee, 0x2c5488, 0xe4e0d0][k % 3], cab = [0xf0f0ee, 0x2a5a9a, 0xc83a2a][(k + 1) % 3]; car.rgb(c); box(car, a, 0.95, F - 3.0, 2.2, 2.35, 4.6); car.rgb(0x3a3e42); box(car, a, 0.55, F - 3.8, 2.0, 0.4, 6.2); car.rgb(cab); box(car, a, 0.6, F - 6.15, 2.05, 1.75, 1.5); car.rgb(0x10161c); box(car, a, 1.45, F - 6.92, 1.8, 0.72, 0.04); car.rgb(0xf0ecd8); for (const s of [-0.75, 0.75]) box(car, a + s, 0.8, F - 6.93, 0.32, 0.2, 0.05); car.rgb(0x141414); for (const d of [F - 5.8, F - 2]) for (const s of [-0.95, 0.95]) box(car, a + s, 0, d, 0.26, 0.8, 0.8); }
    K.pool(...P.at(a, F - 2), P.tx, P.tz, bw * 1.6, 13, 0xeaf4ff, 0.36, 0.02); }
  board(K, P, text('潮江中央市場　荷さばき場', 1024, 72, '#2c5a7a', '#fff'), 0, 6.62, F - 4.2, 15, 1.05);
}
// 銭湯：瓦屋根の表がまえ・のれん・下駄箱の明かりと、名前を書いた高い煙突
function sento(K, P) {
  const { box, big, e, g, two, pave } = kitOf(K, P), W = P.W - 1.5, F = 2.6; ground(P, pave, 0xd8d0c0);
  big.rgb(0xd8ccb4); box(big, 0, -0.1, (F + P.D) / 2 - 1.5, W, 5.2, P.D - F - 3); const roof = (w, y, h, d0, d1) => { const m = (d0 + d1) / 2, A = P.at(-w / 2, d0), B = P.at(w / 2, d0), C = P.at(w / 2, m), D = P.at(-w / 2, m), E = P.at(-w / 2, d1), G = P.at(w / 2, d1); two.rgb(0x4a5258); two.quad(A[0], y, A[1], B[0], y, B[1], C[0], y + h, C[1], D[0], y + h, D[1], P.X * 0.6, 0.8, P.Z * 0.6); two.quad(G[0], y, G[1], E[0], y, E[1], D[0], y + h, D[1], C[0], y + h, C[1], -P.X * 0.6, 0.8, -P.Z * 0.6); two.rgb(0xe0d8c4); two.tri(A[0], y, A[1], E[0], y, E[1], D[0], y + h, D[1], -P.tx, 0, -P.tz); two.tri(B[0], y, B[1], G[0], y, G[1], C[0], y + h, C[1], P.tx, 0, P.tz); g.rgb(0x6a7278); box(g, 0, y + h - 0.05, m, w, 0.35, 0.5); };
  roof(W + 1.6, 5.0, 3.0, F - 1, P.D - 2.4); { const A = P.at(-3.6, 0.4), B = P.at(3.6, 0.4), T = P.at(0, 0.4), A2 = P.at(-3.6, F + 1), B2 = P.at(3.6, F + 1), T2 = P.at(0, F + 1); two.rgb(0xe8dcc0); two.tri(A[0], 3.5, A[1], B[0], 3.5, B[1], T[0], 5.4, T[1], P.X, 0, P.Z); two.rgb(0x4a5258); two.quad(A[0], 3.5, A[1], T[0], 5.4, T[1], T2[0], 5.4, T2[1], A2[0], 3.5, A2[1], -P.tx * 0.5, 0.86, -P.tz * 0.5); two.quad(T[0], 5.4, T[1], B[0], 3.5, B[1], B2[0], 3.5, B2[1], T2[0], 5.4, T2[1], P.tx * 0.5, 0.86, P.tz * 0.5); } // 玄関の破風
  g.rgb(0x6a4a30); for (const a of [-3.2, 3.2]) box(g, a, 0, 0.7, 0.28, 3.5, 0.28); box(g, 0, 3.3, 0.6, 6.8, 0.3, 0.3, true); e.rgb(0xffdca0, 0.85); box(e, 0, 0.1, F - 0.05, 5.6, 2.9, 0.08); g.rgb(0x7a5234); for (const a of [-2.8, -1.4, 0, 1.4, 2.8]) box(g, a, 0.05, F - 0.12, 0.12, 3, 0.1);
  board(K, P, text('男', 96, 96, '#1c3f8a', '#fff'), -1.6, 2.35, F - 0.35, 2.3, 1.15); board(K, P, text('女', 96, 96, '#a8243c', '#fff'), 1.6, 2.35, F - 0.35, 2.3, 1.15); board(K, P, text('銭湯 日の出湯', 512, 80, '#4a2a18', '#ffe0a0'), 0, 4.15, 0.36, 4.4, 0.7); for (const a of [-W * 0.36, W * 0.36]) { e.rgb(0xffe4b4, 0.7); box(e, a, 1.5, F - 0.04, W * 0.2, 1.3, 0.07); g.rgb(0x5a4030); for (let q = -2; q <= 2; q++) box(g, a + q * W * 0.05, 1.45, F - 0.1, 0.1, 1.4, 0.08); }
  const H = 24, c = P.at(W * 0.32, P.D - 1.6); big.rgb(0xb8b0a4); big.cyl(c[0], -0.1, c[1], 1.15, 0.8, H, 14, true); for (const y of [H - 1.2, H - 3.4]) { big.rgb(0xb83a2c); big.cyl(c[0], y, c[1], 0.9, 0.88, 1, 14); } big.rgb(0x5a5e60); for (let y = 1; y < H; y += 0.8) box(big, W * 0.32 + 1.12 - y * 0.013, y, P.D - 1.6, 0.35, 0.07, 0.07); K.haloAt(c[0], H + 0.4, c[1], 0xff3020, 0.7); const map = text('日の出湯', 128, 512, '#b8b0a4', '#1c2a4a', true); for (const s of [0, Math.PI / 2, -Math.PI / 2]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 8.4), new THREE.MeshBasicMaterial({ map, color: 0xb0b0b0 })), r = P.rot + s; m.position.set(c[0] + Math.sin(r) * 1.04, H - 9, c[1] + Math.cos(r) * 1.04); m.rotation.y = r; K.C.add(m, 900); m.updateMatrix(); m.updateMatrixWorld(); }
  K.pool(...P.at(0, 0.2), P.tx, P.tz, 16, 9, 0xffd8a0, 0.4, 0.02);
}
// 団地：同じ形の棟が奥へ並ぶ。妻側に棟の番号、給水塔、植え込みと自転車置き場
function danchi(K, P, list) {
  const { big, g, e, box, pave } = kitOf(K, P); ground(P, pave, 0xc8c8b8); const n = Math.max(1, Math.floor((P.D - 2) / 21)); P.n = n;
  for (let k = 0; k < n; k++) { const d0 = 3 + k * 21, w = P.W / 2 - 2, pts = [P.at(-w, d0), P.at(w, d0), P.at(w, d0 + 10.5), P.at(-w, d0 + 10.5)], c = P.at(0, d0 + 5.2); list.push({ t: 0, h: 27, base: 0, pts, cx: c[0], cz: c[1], style: 'residential', kind: 'mansion', noOcc: true }); K.rasterPoly(pts, 1); const map = text(String(k + 5), 128, 128, '#e4dcc8', '#24508a'); for (const s of [-1, 1]) board(K, P, map, s * (w + 0.12), 22, d0 + 5.2, 4.6, 4.6, P.tx * Math.sin(P.rot + Math.PI / 2) + P.tz * Math.cos(P.rot + Math.PI / 2) > 0 ? (s * Math.PI) / 2 : (-s * Math.PI) / 2); board(K, P, map, w - 3, 22, d0 - 0.15, 3.6, 3.6); if (k < n - 1 || n === 1) { const q = P.at(-w * 0.5, d0 + 15.5); K.tree(q[0], q[1], 7, 0); } }
  g.rgb(0x8a9296); for (const a of [-5, 0, 5]) box(g, a, 0, 1.2, 0.12, 2.2, 0.12); g.rgb(0x5a7a8a); box(g, 0, 2.2, 1.2, 11, 0.12, 2, true); e.rgb(0xf4faff); for (const a of [-3, 3]) box(e, a, 2.12, 1.2, 1.6, 0.07, 0.14); K.pool(...P.at(0, 0.6), P.tx, P.tz, 16, 8, 0xeaf4ff, 0.36, 0.02); void big;
}
export function buildShow(K, list) {
  const R = {}, put = (n, f, ...a) => { const P = findLot(K, ...a); if (P) { f(K, P, list); const c = P.at(0, 0); R[n] = { x: c[0], z: c[1], fx: P.X, fz: P.Z, n: P.n }; } };
  put('market', market, -330, 130, 34, 17, 0.6, 420); put('sento', sento, -200, -380, 17, 15, 0.8, 420); put('danchi', danchi, -640, -390, 40, 45, 2, 520); if (!R.danchi) put('danchi', danchi, -640, -390, 40, 24, 2, 700);
  return R;
}
