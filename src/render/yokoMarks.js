// 南横浜の名所の形：係留された昔の客船・大観覧車の時計・ロープウェイの駅とゴンドラ
import * as THREE from 'three';
import { canvasTex } from './world.js';
import { Geo } from './cityGeo.js';

const FONT = '"Hiragino Sans","Noto Sans JP","Noto Sans CJK JP",sans-serif';
const lit = (e = 0x16161a) => new THREE.MeshLambertMaterial({ vertexColors: true, emissive: e, side: THREE.DoubleSide }), glow = () => new THREE.MeshBasicMaterial({ vertexColors: true });

// 客船：反り上がった船首と丸い船尾の船体（黒）・赤い喫水線・白い線・3 段の白い上部構造（窓の列・手すり）・煙突・マスト・救命艇・電飾。+x が船首
export function shipModel(L) {
  const G = new THREE.Group(), h = new Geo(), e = new Geo(), H = L / 2, N = 36, X = (i) => -H + (L * i) / N;
  const half = (x) => { const u = (x + H) / L; return u > 0.72 ? 10 * Math.pow(Math.max(0, 1 - (u - 0.72) / 0.28), 0.62) : u < 0.1 ? 10 * (0.62 + 0.38 * Math.sqrt(u / 0.1)) : 10; }, sheer = (x) => { const u = (x + H) / L; return 8.4 + 3.6 * Math.max(0, (u - 0.55) / 0.45) ** 2 + 1.5 * Math.max(0, (0.25 - u) / 0.25) ** 2; };
  const LV = [[-3, 0.72], [1.5, 0.9], [1.9, 0.905], [5.4, 0.97], [5.75, 0.975], [99, 1]], COL = [0x9a2420, 0xe8e4da, 0x16181e, 0xe0dcd0, 0x16181e]; // 赤い船底・喫水線・黒・白い線・黒
  const pt = (i, l, s) => { const x = X(i), [y, k] = LV[l], u = (x + H) / L, Y = y > 90 ? sheer(x) : y, rake = u > 0.9 ? ((Y + 3) / 14) * 7 * ((u - 0.9) / 0.1) : u < 0.05 ? -((Y + 3) / 14) * 3 * ((0.05 - u) / 0.05) : 0; return [x + rake - (u > 0.9 ? 4 * ((u - 0.9) / 0.1) : 0), Y, s * half(x) * (u > 0.72 ? k - (1 - k) * 2.2 * ((u - 0.72) / 0.28) : k)]; };
  for (let i = 0; i < N; i++) for (const s of [-1, 1]) { for (let l = 0; l < 5; l++) { h.rgb(COL[l]); const a = pt(i, l, s), b = pt(i + 1, l, s), c = pt(i + 1, l + 1, s), d = pt(i, l + 1, s), nx = -(b[2] - a[2]) * s, nz = (b[0] - a[0]) * s, q = Math.hypot(nx, nz) || 1; h.quad(...a, ...b, ...c, ...d, nx / q, -0.12, nz / q); } const a = pt(i, 5, s), b = pt(i + 1, 5, s); h.rgb(0x8a7a5c); h.quad(a[0], a[1] - 0.5, 0, b[0], b[1] - 0.5, 0, b[0], b[1] - 0.5, b[2], a[0], a[1] - 0.5, a[2], 0, 1, 0); h.rgb(0xe8e4da); h.quad(...a, ...b, b[0], b[1] + 0.9, b[2], a[0], a[1] + 0.9, a[2], 0, 0.2, s); }
  { const a = pt(0, 0, 1), b = pt(0, 5, 1), c = pt(0, 5, -1), d = pt(0, 0, -1); h.rgb(0x16181e); h.quad(...a, ...d, ...c, ...b, -1, 0, 0); }
  // 舷窓：2 列の丸窓（8 角形）
  const port = (x, y, z, s, r) => { h.rgb(0xb8a878); disc(h, x, y, z, s, r * 1.45, 0.02); e.rgb(0xffdc98, 0.95); disc(e, x, y, z, s, r, 0.05); };
  const disc = (g, x, y, z, s, r, o) => { g.need(9, 24); const k = g.v(x, y, z + s * o, 0, 0, s); for (let j = 0; j < 8; j++) { const a = (j / 8) * 6.2832; g.v(x + Math.cos(a) * r, y + Math.sin(a) * r, z + s * o, 0, 0, s); } for (let j = 0; j < 8; j++) { const p = k + 1 + j, q = k + 1 + ((j + 1) % 8); if (s > 0) g.i3(k, p, q); else g.i3(k, q, p); } };
  for (let x = -66; x < 48; x += 3) for (const s of [-1, 1]) for (const y of [4.1, 7.0]) { if (y > 5 && x > 40) continue; port(x, y, half(x) * (y < 5 ? 0.955 : 0.987) * s, s, 0.34); }
  // 錨・錨鎖の穴
  for (const s of [-1, 1]) { h.rgb(0x5a5c60); const z = half(60) * 0.86 * s; h.box(60, 5.8, z, 0.5, 2.2, 0.3); h.box(60, 5.6, z, 1.9, 0.4, 0.3); }
  // 上部構造
  const deck = (x0, x1, y, w, n) => { h.rgb(0xf0ede4); h.box((x0 + x1) / 2, y, 0, x1 - x0, 3, w); h.cyl(x1, y, 0, w / 2, w / 2, 3, 14, false); h.rgb(0xc8bfa8); h.box((x0 + x1) / 2 + 1, y + 3, 0, x1 - x0 + 5, 0.28, w + 2.6, 0, true); for (let x = x0 + 2; x < x1 - 1; x += 2.6) for (const s of [-1, 1]) { e.rgb(0xffe2a8, 0.55 + 0.4 * ((x * 7.3) % 1 + 1) % 1); e.quad(x, y + 1.1, s * (w / 2 + 0.04), x + 1.5, y + 1.1, s * (w / 2 + 0.04), x + 1.5, y + 2.2, s * (w / 2 + 0.04), x, y + 2.2, s * (w / 2 + 0.04), 0, 0, s); } for (let x = x0; x <= x1 + 2; x += 2.6) for (const s of [-1, 1]) { h.rgb(0xe8e4da); h.box(x, y + 3.2, s * (w / 2 + 1.2), 0.09, 1, 0.09); } h.rgb(0xe8e4da); for (const s of [-1, 1]) for (const q of [3.7, 4.2]) h.box((x0 + x1) / 2 + 1, y + q, s * (w / 2 + 1.2), x1 - x0 + 4, 0.07, 0.07); void n; };
  deck(-52, 34, 8.4, 15); deck(-42, 28, 11.7, 12.6); deck(-22, 24, 15, 10); h.rgb(0xf0ede4); h.box(20, 18.3, 0, 9, 2.8, 12.5); e.rgb(0xffeabc, 0.8); for (const s of [-1, 1]) e.box(20, 19.5, s * 6.27, 7.6, 0.9, 0.04); e.box(24.53, 19.5, 0, 0.04, 0.9, 11); h.rgb(0xc8bfa8); h.box(20, 21.1, 0, 10, 0.25, 13.6, 0, true); // 船橋
  for (let x = -36; x < 14; x += 9) for (const s of [-1, 1]) { h.rgb(0xe8e0c8); h.blob(x, 16.6, s * 6.9, 3, 0.95, 1, 0.9, 1.1, 8, 4); h.rgb(0x8a7a5c); h.box(x, 17, s * 6.9, 5, 0.12, 1.8); for (const o of [-2.2, 2.2]) { h.rgb(0xe8e4da); h.beam(x + o, 15, s * 6, x + o, 18.2, s * 7, 0.16); } } // 救命艇
  h.rgb(0xd8c498); h.cyl(-6, 18.2, 0, 3.3, 3, 10.5, 16); h.rgb(0x18191e); h.cyl(-6, 26.4, 0, 3.12, 3.08, 2.6, 16, true); h.rgb(0xa83028); h.cyl(-6, 25.5, 0, 3.14, 3.12, 0.9, 16); h.rgb(0xf0ede4); for (const x of [-16, -27, 8]) { h.cyl(x, 15, 2.8, 0.45, 0.45, 3.6, 7); h.blob(x + 0.4, 18.9, 2.8, 0.9, 0.8, 0.9, 1, 1, 7, 4); } // 煙突・通風筒
  for (const [x, y] of [[50, 28], [-56, 25]]) { h.rgb(0xb89a68); h.cyl(x, 8, 0, 0.5, 0.28, y, 7); h.beam(x, y - 3, 0, x - 12, 14, 5, 0.22); h.beam(x, y - 3, 0, x - 12, 14, -5, 0.22); h.beam(x - 0.01, y, -4, x, y, 4, 0.2); }
  const line = [[H + 2, 13], [50, 36], [-6, 30], [-56, 33], [-H - 1, 11]]; e.rgb(0xfff2b8); for (let k = 0; k < 4; k++) for (let t = 0; t < 1; t += 0.045) e.box(line[k][0] + (line[k + 1][0] - line[k][0]) * t, line[k][1] + (line[k + 1][1] - line[k][1]) * t - Math.sin(t * Math.PI) * 3, 0, 0.5, 0.5, 0.5);
  G.add(new THREE.Mesh(h.build(), lit(0x1a1a1c)), new THREE.Mesh(e.build(), glow())); return G;
}

// 帆船（帆をたたんだ 4 本マスト・白い船体）。+x が船首
export function tallShip(L) {
  const G = new THREE.Group(), h = new Geo(), e = new Geo(), H = L / 2, N = 24, half = (u) => 6.4 * Math.min(1, Math.pow(Math.max(0, (1 - u) / 0.3), 0.6), 0.55 + 0.45 * Math.sqrt(u / 0.12)), top = (u) => 5.4 + 2.2 * Math.max(0, (u - 0.7) / 0.3) ** 2 + 0.8 * Math.max(0, (0.15 - u) / 0.15);
  for (let i = 0; i < N; i++) for (const s of [-1, 1]) { const u = i / N, v = (i + 1) / N, x = -H + L * u, X = -H + L * v; for (const [y0, y1, k0, k1, c] of [[-2, 1.4, 0.7, 0.92, 0x8a3428], [1.4, 9, 0.92, 1, 0xe8e6de]]) { h.rgb(c); const Y = (q) => Math.min(y1, top(q)); h.quad(x, y0, half(u) * k0 * s, X, y0, half(v) * k0 * s, X, Y(v), half(v) * k1 * s, x, Y(u), half(u) * k1 * s, 0, 0.1, s); } if (s > 0) { h.rgb(0x9a7a52); h.quad(x, top(u) - 0.3, -half(u), X, top(v) - 0.3, -half(v), X, top(v) - 0.3, half(v), x, top(u) - 0.3, half(u), 0, 1, 0); } }
  h.rgb(0xf0ede4); h.box(-H * 0.45, 5.1, 0, 14, 2.4, 6); h.box(H * 0.3, 5.1, 0, 10, 2.2, 5.5); e.rgb(0xffe2a8, 0.8); for (const s of [-1, 1]) { e.box(-H * 0.45, 6, s * 3.03, 11, 0.7, 0.04); e.box(H * 0.3, 6, s * 2.78, 8, 0.7, 0.04); }
  for (const [x, y, n] of [[H * 0.62, 44, 5], [H * 0.2, 46, 5], [-H * 0.22, 46, 5], [-H * 0.66, 38, 0]]) { h.rgb(0xc89a5c); h.cyl(x, 5, 0, 0.45, 0.2, y - 5, 7); for (let k = 0; k < n; k++) { const w = 13 - k * 1.9, Y = 14 + k * 6; h.rgb(0xc89a5c); h.beam(x + 0.5, Y, -w, x + 0.5, Y, w, 0.3); h.rgb(0xe0dccf); h.beam(x + 0.5, Y + 0.3, -w * 0.9, x + 0.5, Y + 0.3, w * 0.9, 0.34); } h.rgb(0x2a2a2c); for (const s of [-1, 1]) for (const o of [-2.5, 0]) h.beam(x + o, 5.4, s * 6, x, y * 0.72, 0, 0.09); }
  h.rgb(0xc89a5c); h.beam(H - 3, 7, 0, H + 12, 11, 0, 0.5); h.beam(-H * 0.66, 9, 0, -H * 0.98, 11, 0, 0.3);
  G.add(new THREE.Mesh(h.build(), lit(0x1c1c1c)), new THREE.Mesh(e.build(), glow())); return G;
}

// 観覧車の中心の時計：表と裏の 2 枚。どちらから見ても文字が正しい
export function clockFace(g) {
  const map = canvasTex(512, 512, (c) => { c.fillStyle = '#0a1a30'; c.beginPath(); c.arc(256, 256, 252, 0, 7); c.fill(); c.strokeStyle = '#7fe0ff'; c.lineWidth = 12; c.stroke(); for (let k = 0; k < 60; k++) { c.save(); c.translate(256, 256); c.rotate((k * Math.PI) / 30); c.fillStyle = k < 45 ? '#7fe0ff' : '#24506a'; c.fillRect(-4, -228, 8, k % 5 ? 16 : 30); c.restore(); } c.fillStyle = '#ffe9a8'; c.font = `900 146px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('21:45', 256, 262, 380); }, false), m = new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.5, fog: false });
  for (const s of [1, -1]) { const d = new THREE.Mesh(new THREE.CircleGeometry(11, 40), m); d.position.z = 4.3 * s; if (s < 0) d.rotation.y = Math.PI; g.add(d); }
}

// ロープウェイの駅：丸い屋根のガラスの乗り場（高い所）・柱・エレベーター塔・階段・足元の入口・名前の板。rot：ケーブルの向き（ローカル +z が相手の駅の側）
// free(x, z)：その場所に柱を立ててよいか。真ん中が道の上の駅は、地上の部屋・階段・塔を置かず、道の外にだけ柱を立てる
export function ropeStation(S, x, y, z, h, rot, name, free) {
  const wp = (a, b) => [x + a * Math.cos(rot) + b * Math.sin(rot), z - a * Math.sin(rot) + b * Math.cos(rot)], open = [[0, 0], [0, 5], [0, -5], [4.3, 5], [4.3, -5], [-4.3, 3]].some((q) => !free(...wp(...q)));
  const g = new Geo(), e = new Geo(), G = new THREE.Group(), F = h - 6.5, W = 13, D = 22; G.position.set(x, y, z); G.rotation.y = rot;
  g.rgb(0xc8ccd0); g.box(0, F - 1, 0, W + 1.5, 1, D + 1.5, 0, true); g.rgb(0x3a7aa8); g.box(0, F - 1.5, 0, W + 1.7, 0.5, D + 1.7, 0, true);
  for (const sx of [-1, 1]) { for (let k = 0; k < 7; k++) { const z0 = -D / 2 + (k * D) / 7, z1 = z0 + D / 7; e.rgb(k % 2 ? 0xffeccc : 0xe8f0f4, 0.72); e.quad(sx * W / 2, F + 0.5, z0, sx * W / 2, F + 0.5, z1, sx * W / 2, F + 3.6, z1, sx * W / 2, F + 3.6, z0, sx, 0, 0); g.rgb(0xe8ecee); g.box(sx * W / 2, F, z0, 0.35, 4, 0.3); } g.rgb(0xe8ecee); g.box(sx * W / 2, F, 0, 0.3, 0.6, D); g.box(sx * W / 2, F + 3.6, 0, 0.4, 0.5, D); g.box(sx * W / 2, F, D / 2, 0.35, 4, 0.3); }
  const n = 10; for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI, b = ((k + 1) / n) * Math.PI, A = [Math.cos(a) * (W / 2 + 0.9), F + 4 + Math.sin(a) * 4.2], B = [Math.cos(b) * (W / 2 + 0.9), F + 4 + Math.sin(b) * 4.2], m = (a + b) / 2; g.rgb(k === 0 || k === n - 1 ? 0x3a7aa8 : 0xdfe4e8); g.quad(A[0], A[1], -D / 2 - 2, B[0], B[1], -D / 2 - 2, B[0], B[1], D / 2 + 2, A[0], A[1], D / 2 + 2, Math.cos(m), Math.sin(m), 0); e.rgb(0xdce8f0, 0.42); e.quad(A[0] * 0.96, A[1] - 0.15, -D / 2 - 1.9, B[0] * 0.96, B[1] - 0.15, -D / 2 - 1.9, B[0] * 0.96, B[1] - 0.15, D / 2 + 1.9, A[0] * 0.96, A[1] - 0.15, D / 2 + 1.9, -Math.cos(m), -Math.sin(m), 0); }
  e.rgb(0xfff4dc, 0.62); e.quad(-W / 2, F + 0.4, -D / 2 + 0.2, W / 2, F + 0.4, -D / 2 + 0.2, W / 2, F + 7, -D / 2 + 0.2, -W / 2, F + 7, -D / 2 + 0.2, 0, 0, -1); g.rgb(0x8a949c); for (const q of [-4.3, 0, 4.3]) g.box(q, F, -D / 2, 0.3, 7.4, 0.3); g.box(0, F + 3.4, -D / 2, W, 0.3, 0.3); // 裏の大きなガラス
  g.rgb(0x5a646c); for (const s of [-5, 5]) g.cyl(s, F + 3.9, -3, 2.1, 2.1, 0.5, 14, true); // 折り返しの滑車
  g.rgb(0xb8bec4); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const q = [[4.6, 7.5], [6, 7.5], [6, 10.5], [4.6, 10.5], [6, 4.5], [6, 1.5], [2, 10.5]].find(([a, b]) => free(...wp(sx * a, sz * b))); if (!q) continue; g.cyl(sx * q[0], -0.5, sz * q[1], 0.9, 0.7, F - 0.5, 10); if (!open) g.beam(sx * q[0], F * 0.62, sz * q[1], sx * q[0], F - 1.2, sz * 2, 0.5); }
  if (!open) {
  g.box(0, F * 0.5, 7.5, 9.2, 0.7, 0.7); g.box(0, F * 0.5, -7.5, 9.2, 0.7, 0.7);
  g.rgb(0xd0d6da); g.box(0, -0.5, -4.5, 3.6, F, 0.4); for (const q of [-1.7, 1.7]) g.box(q, -0.5, -2.6, 0.4, F, 4); e.rgb(0xe0f0f8, 0.6); e.box(0, 0, -2.8, 3, F - 1.6, 3.4); g.rgb(0x8a949c); for (let q = 3; q < F - 1; q += 3) g.box(0, q, -2.6, 3.7, 0.25, 4.1); // エレベーター塔
  const fl = Math.max(2, Math.round(F / 3.9)); for (let k = 0; k < fl; k++) { const y0 = (k * F) / fl, y1 = ((k + 1) * F) / fl, d = k % 2 ? -1 : 1; g.rgb(0xa4acb2); g.beam(3.4, y0, -d * 5, 3.4, y1 - 0.1, d * 5, 1.7, 0.25); g.box(3.4, y1 - 0.2, d * 5.6, 1.8, 0.2, 1.4); g.rgb(0xdfe4e8); g.beam(4.25, y0 + 1, -d * 5, 4.25, y1 + 0.9, d * 5, 0.1); } // 階段
  g.rgb(0xe0e0da); g.box(0, -0.5, 0.8, 9, 4, 9); e.rgb(0xfff0d0, 0.85); for (const s of [-1, 1]) { e.box(0, 0.3, 0.8 + s * 4.52, 6.4, 2.6, 0.04); e.box(s * 4.52, 0.6, 0.8, 0.04, 2.2, 6.4); } g.rgb(0x4a545c); for (const q of [-3.2, -1.6, 0, 1.6, 3.2]) for (const s of [-1, 1]) g.box(q, 0.2, 0.8 + s * 4.55, 0.12, 2.8, 0.1); g.rgb(0x3a7aa8); g.box(0, 3.5, 0.8, 10.4, 0.4, 10.4, 0, true);
  }
  G.add(new THREE.Mesh(g.build(), lit(0x202428)), new THREE.Mesh(e.build(), glow())); const map = canvasTex(1024, 144, (c, w, q) => { c.fillStyle = '#1c5a8a'; c.fillRect(0, 0, w, q); c.fillStyle = '#fff'; c.font = `900 84px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(`ロープウェイ ${name}`, w / 2, q / 2 + 4, 960); }, false), mm = new THREE.MeshBasicMaterial({ map });
  for (const [X, Y, Z, r, w] of [[W / 2 + 0.95, F - 0.4, 0, Math.PI / 2, 15], [-W / 2 - 0.95, F - 0.4, 0, -Math.PI / 2, 15], ...(open ? [] : [[0, 4.6, 6.1, 0, 9], [0, 4.6, -4.5, Math.PI, 9]])]) { const s = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.14), mm); s.position.set(X, Y, Z); s.rotation.y = r; G.add(s); }
  S.add(G); return G;
}
let gondola = null;
const CAR = [0xd84a3a, 0x3a8ad8, 0xf0b830, 0x3aa878];
// ゴンドラ：角の丸い車体・広い窓・屋根・つり下げの腕と滑車（原点は車体のまんなか）
export function gondolaMesh(k) {
  if (!gondola) gondola = CAR.map((c) => {
    const g = new Geo(), ring = (r0, y0, r1, y1, col, kk = 1) => { const P = (r, i) => { const a = (i / 12) * 6.2832 + 0.26, q = r / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)), 0.78); return [Math.cos(a) * q, Math.sin(a) * q * 1.12]; }; for (let i = 0; i < 12; i++) { const a = P(r0, i), b = P(r0, i + 1), d = P(r1, i), e = P(r1, i + 1), m = ((i + 0.5) / 12) * 6.2832 + 0.26; g.rgb(col, kk * (0.75 + 0.25 * Math.cos(m))); g.quad(a[0], y0, a[1], b[0], y0, b[1], e[0], y1, e[1], d[0], y1, d[1], Math.cos(m), 0.05, Math.sin(m)); } };
    ring(0.75, -1.35, 1.12, -0.95, 0x5a6268); ring(1.12, -0.95, 1.25, -0.35, c); ring(1.25, -0.35, 1.12, 0.75, 0xffe6b4); ring(1.16, 0.7, 1.12, 0.92, 0xe8ecee); ring(1.12, 0.92, 0.5, 1.28, c, 0.8); ring(0.5, 1.28, 0.01, 1.3, c, 0.7);
    for (let i = 0; i < 12; i += 2) { const a = (i / 12) * 6.2832 + 0.26, q = 1.22 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)), 0.78); g.rgb(0x4a5258); g.beam(Math.cos(a) * q * 1.02, -0.35, Math.sin(a) * q * 1.14, Math.cos(a) * q * 0.92, 0.8, Math.sin(a) * q * 1.03, 0.1); }
    g.rgb(0x2a2c30); for (const s of [-0.45, 0.4]) { g.box(s, -0.3, 0.2, 0.34, 0.6, 0.3); g.box(s, 0.32, 0.2, 0.2, 0.22, 0.2); } g.rgb(0xaab2b8); g.box(0, 1.25, 0, 0.16, 2.1, 0.16); g.box(0, 3.25, 0, 0.3, 0.35, 1.5); return new THREE.Mesh(g.build(), glow());
  });
  const m = gondola[k % 4]; return new THREE.Mesh(m.geometry, m.material);
}
