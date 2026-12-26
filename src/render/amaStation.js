// JR尼崎駅（橋上駅舎）：線路の上にのる大きなガラスの改札階・張り出した屋根・階段とエスカレーター・線路をまたぐ通路と南口、ホーム（屋根・灯り・停車中の電車）、
// 北口のロータリー（バス停・タクシー乗り場の屋根・時計・植え込み）。道の形・当たり判定には触らない（すべて車道の外）
import * as THREE from 'three';
import { canvasTex, rng } from './world.js';
import { obb } from './cityBuild.js';

const FONT = '"Hiragino Sans","Noto Sans JP","Noto Sans CJK JP",sans-serif';
const O = [200, 855.2], U = [0.973, 0.229], V = [-0.229, 0.973], ROT = -Math.atan2(U[1], U[0]); // 北面の左端の基準点・線路に沿う向き・南へ向く向き
const P = (a, b) => [O[0] + U[0] * a + V[0] * b, O[1] + U[1] * a + V[1] * b];
const inv = (x, z) => { const X = x - O[0], Z = z - O[1]; return [X * U[0] + Z * U[1], X * V[0] + Z * V[1]]; };
const A0 = -14, A1 = 44, DEP = 21, FL = 6.1, TOP = 13.2, S0 = -8, S1 = 13, SB = 83; // 駅舎の左右・奥行き・改札階の床と天井・またぐ通路の左右と南の端

// 駅の敷地にかかる建物のデータを外し、ホームの屋根は platforms に集める
export function stationFilter(B, platforms) {
  const [a, b] = inv(B.cx, B.cz); if (a > A0 - 2 && a < A1 + 4 && b > -4 && b < DEP + 1) return false;
  if (B.cx > 204 && B.cx < 264 && B.cz > 804 && B.cz < 846) return false;
  if (B.t === 2 && B.cx > 70 && B.cx < 240 && B.cz > 862 && B.cz < 935 && B.pts.length >= 4) { platforms.push(obb(B.pts)); return false; }
  return !(b > 0 && b < SB && a > S0 - 1 && a < S1 + 1);
}
// 改札階のガラス面：中の天井灯・発車標・改札機・人かげ・柱と窓の桟
function hallTex() {
  return canvasTex(2048, 256, (g, w, h) => {
    const r = rng(88), bx = (x, y, a, b, c) => { g.fillStyle = c; g.fillRect(x, y, a, b); }; const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fff6e2'); gr.addColorStop(0.55, '#f0dcb8'); gr.addColorStop(1, '#a89878'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    bx(0, 84, w, 100, 'rgba(140,116,88,0.35)'); for (let k = 0; k < 40; k++) bx(k * 52 + 8, 10, 34, 5, '#ffffff'); bx(0, 212, w, 44, '#8a8478');
    for (const x of [330, 1420]) { bx(x, 104, 210, 80, '#2a7a4a'); bx(x, 104, 210, 18, '#f8f8f0'); for (let q = 0; q < 5; q++) bx(x + 12 + q * 40, 132, 30, 44, ['#e8d0a0', '#d87a4a', '#f4f0d0'][q % 3]); } // 売店
    for (let k = 0; k < 3; k++) { const x = 760 + k * 170; bx(x, 44, 150, 40, '#101418'); for (let j = 0; j < 3; j++) { bx(x + 8, 50 + j * 11, 36, 6, ['#ff9a3a', '#8aff8a', '#ff9a3a'][j]); bx(x + 52, 50 + j * 11, 60 + r() * 24, 6, '#ffb060'); } }
    bx(740, 92, 540, 26, '#1450a0'); g.fillStyle = '#fff'; g.font = `900 20px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('改札口    のりば 1 〜 8', 1010, 106);
    for (let k = 0; k < 14; k++) { bx(752 + k * 38, 178, 13, 48, '#d8dcdc'); bx(752 + k * 38, 178, 13, 6, k % 3 ? '#3aa85a' : '#d83a2a'); } bx(744, 166, 4, 60, '#c8a858'); bx(1284, 166, 4, 60, '#c8a858');
    const ppl = []; for (let c = 0; c < 13; c++) { const x0 = 30 + r() * (w - 60), n = 1 + Math.floor(r() * r() * 5.5), s0 = 0.66 + r() * 0.4; for (let q = 0, x = x0; q < n; q++, x += 13 + r() * 24) ppl.push([x, s0 + (r() - 0.5) * 0.09]); } ppl.sort((a, b) => a[1] - b[1]); // 数人ずつのかたまり。奥の人は小さく上に
    for (const [x, s] of ppl) { const fy = 226 - (1.06 - s) * 46, H = 74 * s, c = ['#2c2c38', '#3a3038', '#4a3a30', '#26384a', '#6a2c2c'][(r() * 5) | 0]; g.fillStyle = '#4a3a30'; g.beginPath(); g.arc(x, fy - H, 7 * s, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.roundRect(x - 9 * s, fy - H + 8, 18 * s, H * 0.5, 5); g.fill(); bx(x - 6 * s, fy - H * 0.5, 5 * s, H * 0.5, '#20222a'); bx(x + 1 * s, fy - H * 0.5, 5 * s, H * 0.5, '#20222a'); }
    for (let k = 0; k <= 32; k++) bx(k * 64 - 2, 0, k % 4 ? 4 : 9, h, '#4a525a'); for (const y of [0, 92, 246]) bx(0, y, w, y ? 5 : 8, '#4a525a'); g.globalAlpha = 0.07; g.fillStyle = '#fff'; for (let k = 0; k < 16; k++) { g.beginPath(); g.moveTo(k * 128 + 70, 0); g.lineTo(k * 128 + 110, 0); g.lineTo(k * 128 + 40, h); g.lineTo(k * 128, h); g.fill(); }
  }, false);
}
function nameTex(main, sub, bg) { return canvasTex(1024, 128, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(0, 0, w, h * 0.4); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `900 92px ${FONT}`; const m = g.measureText(main).width; g.font = `700 40px ${FONT}`; const s = g.measureText(sub).width, x = (w - m - s - 40) / 2; g.font = `900 92px ${FONT}`; g.fillText(main, x, h / 2 + 4); g.font = `700 40px ${FONT}`; g.fillText(sub, x + m + 40, h / 2 + 18); }, false); }
function trainTex() { return canvasTex(512, 96, (g, w, h) => { const bx = (x, y, a, b, c) => { g.fillStyle = c; g.fillRect(x, y, a, b); }; bx(0, 0, w, h, '#c4c8ca'); bx(0, 66, w, 9, '#1c6ab8'); bx(0, 76, w, 4, '#e8a030'); for (let k = 0; k < 4; k++) { const x = 36 + k * 128; bx(x - 2, 14, 50, 78, '#9aa0a4'); bx(x + 2, 20, 20, 36, '#fff0cc'); bx(x + 24, 20, 20, 36, '#fff0cc'); bx(x + 22, 14, 2, 78, '#6a7074'); bx(x + 56, 20, 62, 32, '#2a2e34'); bx(x + 58, 22, 28, 28, '#ffeecb'); bx(x + 89, 22, 27, 28, '#ffeecb'); for (const q of [62, 72, 96, 106]) { g.fillStyle = 'rgba(50,40,44,0.6)'; g.beginPath(); g.arc(x + q, 40, 4, 0, 7); g.fill(); g.fillRect(x + q - 5, 43, 10, 8); } } bx(0, 0, w, 6, '#8a9094'); }, false); }

export function buildStation(K, scene, platforms) {
  const C = K.C, c0 = P(10, 0), g = C.at('big', ...c0), s = C.at('two', ...c0), e = C.at('glow', ...c0), box = (G, a, y, b, w, h, d, bot) => { const p = P(a, b); G.box(p[0], y, p[1], w, h, d, ROT, bot); }, W = A1 - A0, M = (A0 + A1) / 2;
  const plane = (map, a, b, y, w, h, back) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), map.isMaterial ? map : new THREE.MeshBasicMaterial({ map })), p = P(a, b); m.position.set(p[0], y, p[1]); m.rotation.y = Math.atan2(-V[0], -V[1]) + (back === 1 ? Math.PI : back === 2 ? Math.PI / 2 : back === 3 ? -Math.PI / 2 : 0); C.add(m, 1500); m.updateMatrix(); m.updateMatrixWorld(); return m; };
  const hall = new THREE.MeshBasicMaterial({ map: hallTex(), color: 0xdadada });
  // 改札階：床・白い壁・北面いっぱいのガラス
  g.rgb(0xc8c8c2); box(g, M, FL - 0.9, DEP / 2, W, 0.9, DEP, true); box(g, M, FL, DEP / 2 + 0.3, W - 0.4, TOP - FL, DEP - 1.2); plane(hall, M, -0.32, (FL + TOP) / 2 - 0.3, W - 1.2, TOP - FL - 1.0);
  g.rgb(0xe6e4dc); for (const a of [A0 + 0.4, A1 - 0.4]) box(g, a, FL - 0.9, DEP / 2, 0.9, TOP - FL + 1.6, DEP + 0.6); g.rgb(0x3a4652); box(g, M, TOP - 0.8, -0.35, W, 2.3, 0.7, true); // 看板の帯
  // 屋根：道の側へ 5m 張り出す。下の面に灯り
  g.rgb(0xd8dcde); box(g, M, TOP + 1.5, DEP / 2 - 2.2, W + 5, 0.5, DEP + 6.4, true); g.rgb(0x8a9298); box(g, M, TOP + 2.0, DEP / 2, W - 8, 1.5, DEP - 7); for (let a = A0 + 4; a < A1; a += 4) { e.rgb(0xfff2d8); box(e, a, TOP + 1.43, -2.8, 2.4, 0.06, 0.3); g.rgb(0xaab0b4); box(g, a - 2, TOP + 0.9, -2.4, 0.2, 0.6, 4.4, true); }
  plane(nameTex('JR 尼崎駅', '北口', '#0a4a9c'), M, -0.74, TOP + 0.36, 17, 2.1);
  // 1 階：柱と、奥の明るいタイルの壁・ポスター・入口の灯り
  g.rgb(0xd0cec6); for (let a = A0 + 1; a <= A1; a += 7) for (const b of [0.6, 8]) { const p = P(a, b); g.cyl(p[0], -0.1, p[1], 0.42, 0.42, FL - 0.8, 8); } g.rgb(0xd8d2c4); box(g, M, -0.1, 9.5, W - 1, FL - 0.8, 0.5); for (let k = 0; k < 9; k++) { e.rgb([0xf4e8c0, 0x8ac0e0, 0xf0a080, 0xb0e0a0][k % 4], 0.75); box(e, A0 + 4 + k * 6.2, 1.1, 9.2, 1.5, 2.1, 0.08); } for (let a = A0 + 3; a < A1; a += 4.5) { e.rgb(0xfff4e0); box(e, a, FL - 0.97, 3.5, 0.25, 0.07, 4); }
  // 階段とエスカレーター（駅前の歩道から改札階へ。正面の左右）
  const flight = (a0, a1, b, w, esc) => { const n = 16, d = (a1 - a0) / n; for (let k = 0; k < n; k++) { g.rgb(esc ? (k % 2 ? 0x54585c : 0x6a6e72) : k % 2 ? 0xc0beb6 : 0xd0cec6); box(g, a0 + d * (k + 0.5), Math.max(-0.1, (FL * k) / n - 0.25), b, Math.abs(d) + 0.02, FL / n + 0.25, w, true); } for (const q of [-w / 2, w / 2]) { const A = P(a0, b + q), B = P(a1, b + q); g.rgb(esc ? 0x8ab0c0 : 0xb0b4b6); s.rgb(esc ? 0x9cc4d4 : 0xd8dcdc); s.quad(A[0], 0.2, A[1], B[0], FL + 0.2, B[1], B[0], FL + 1.05, B[1], A[0], 1.05, A[1], V[0] * Math.sign(q), 0, V[1] * Math.sign(q)); g.rgb(esc ? 0x1c1e22 : 0x8a9094); g.beam(A[0], 1.1, A[1], B[0], FL + 1.1, B[1], 0.13); if (esc) { e.rgb(0xd8f0ff, 0.7); e.beam(A[0], 0.45, A[1], B[0], FL + 0.45, B[1], 0.06); } } };
  flight(6, 19, -2.0, 2.6, false); flight(36, 23, -2.0, 1.3, true); flight(36, 23, -3.4, 1.3, true); g.rgb(0xc4c2ba); box(g, 21, FL - 0.35, -2.0, 4.4, 0.35, 4, true); { const p = P(21, -3.9), q = P(18.8, -3.9), r = P(23.2, -3.9); void p; s.rgb(0x9cc4d4); s.quad(q[0], FL, q[1], r[0], FL, r[1], r[0], FL + 1.05, r[1], q[0], FL + 1.05, q[1], -V[0], 0, -V[1]); }
  // 線路をまたぐ通路と南口
  const sm = (S0 + S1) / 2, sw = S1 - S0; g.rgb(0xc4c4be); box(g, sm, FL - 0.9, (DEP + SB) / 2, sw, 0.9, SB - DEP, true); g.rgb(0xe0ded6); box(g, sm, FL, (DEP + SB) / 2 - 0.4, sw - 0.6, TOP - FL, SB - DEP - 0.8); g.rgb(0xd0d4d6); box(g, sm, TOP, (DEP + SB) / 2 + 1, sw + 2.4, 0.5, SB - DEP + 3, true);
  { const side = hall.clone(); side.map = hall.map.clone(); side.map.repeat.set(1, 1); side.map.needsUpdate = true; const L = SB - DEP - 2; for (const [a, q] of [[S0 + 0.24, 2], [S1 - 0.24, 3]]) { const p = P(a, 0); void p; plane(side, a, (DEP + SB) / 2, (FL + TOP) / 2 - 0.2, L, TOP - FL - 1.8, a < 0 ? 3 : 2); void q; } const sf = hall.clone(); sf.map = hall.map.clone(); sf.map.repeat.set(0.36, 1); sf.map.offset.set(0.32, 0); sf.map.needsUpdate = true; plane(sf, sm, SB + 0.05, (FL + TOP) / 2 - 0.4, sw - 1, TOP - FL - 1.2, 1); }
  g.rgb(0x3a4652); box(g, sm, TOP - 1.7, SB + 0.2, sw, 1.7, 0.5, true); plane(nameTex('JR 尼崎駅', '南口', '#0a4a9c'), sm, SB + 0.5, TOP - 0.88, 12.5, 1.56, 1); flight(S1 + 11, S1 - 2, SB + 1.6, 2.4, false);
  g.rgb(0xa8a8a4); for (let b = DEP + 6; b < SB; b += 11.5) for (const a of [S0 + 1.2, S1 - 1.2]) { const p = P(a, b); if (!(K.look(...p) & 64) || b > SB - 6) g.box(p[0], -0.1, p[1], 1, FL - 0.8, 1, ROT); }
  // ホーム：床・黄色い線・柱・蝶の羽の形の屋根・蛍光灯・駅名標
  for (const o of platforms) {
    const rot = -Math.atan2(o.uz, o.ux), wd = Math.min(o.W, 9), at = (a, b) => [o.x + o.ux * a - o.uz * b, o.z + o.uz * a + o.ux * b], G = C.at('big', o.x, o.z), E = C.at('glow', o.x, o.z), T = C.at('two', o.x, o.z), L2 = o.L / 2; G.rgb(0xaaa8a0); G.box(o.x, -0.1, o.z, o.L, 1.15, wd, rot); G.rgb(0xe8c030); for (const q of [-1, 1]) { const p = at(0, q * (wd / 2 - 0.9)); G.box(p[0], 1.05, p[1], o.L - 1, 0.03, 0.3, rot); }
    for (let a = -L2 + 4; a < L2 - 2; a += 9) { const p = at(a, 0); G.rgb(0x7c868c); G.box(p[0], 1, p[1], 0.35, 3.1, 0.35, rot); } G.rgb(0xb4bcc0); for (const q of [-1, 1]) { const A = at(-L2, 0), B = at(L2, 0), D = at(L2, q * wd * 0.48), F = at(-L2, q * wd * 0.48); T.rgb(0xb8c0c4); T.quad(A[0], 4.1, A[1], B[0], 4.1, B[1], D[0], 4.75, D[1], F[0], 4.75, F[1], 0, 1, 0); E.rgb(0xf4f8ff); const c = at(0, q * wd * 0.22); E.box(c[0], 4.2, c[1], o.L - 3, 0.07, 0.14, rot); }
    for (const a of [-L2 * 0.5, L2 * 0.4]) { const p = at(a, 0.6), q = at(a, 0); E.rgb(0xf4f6f4, 0.8); E.box(q[0], 2.7, q[1] , 2.6, 0.75, 0.12, rot); E.rgb(0x1c6ab8); E.box(q[0], 2.68, q[1], 2.6, 0.16, 0.13, rot); G.rgb(0x7a5a3c); G.box(p[0], 1.45, p[1], 2.2, 0.12, 0.5, rot); }
  }
  // 北口のロータリー：舗装・バス停とタクシー乗り場の長い屋根・時計・植え込み
  for (let x = 156; x < 300; x += 6) for (let z = 786; z < 868; z += 6) { if (K.look(x + 3, z + 3) & 65) continue; const [, b] = inv(x + 3, z + 3); if (b > 7) continue; const G = C.at('walk', x + 3, z + 3), q = (Math.floor(x / 6) + Math.floor(z / 6)) & 1; G.rgb(q ? 0xe2dccc : 0xc4bcac); G.quad(x, -0.03, z, x + 6, -0.03, z, x + 6, -0.03, z + 6, x, -0.03, z + 6, 0, 1, 0, x * 0.5, z * 0.5, (x + 6) * 0.5, (z + 6) * 0.5); } // 広場の舗装（2 色の市松）
  const t = C.at('tree', 235, 825), w = C.at('walk', 235, 825); w.rgb(0xece6da); w.quad(212, 0.03, 814, 258, 0.03, 814, 258, 0.03, 839, 212, 0.03, 839, 0, 1, 0, 0, 0, 23, 12);
  const shelter = (x0, x1, z, col, label) => { t.rgb(0x6a7278); for (let x = x0 + 1; x < x1; x += 5) t.box(x, 0, z, 0.16, 2.9, 0.16); t.rgb(col); t.box((x0 + x1) / 2, 2.9, z + 0.4, x1 - x0, 0.18, 3, 0, true); e.rgb(0xf4f8ff); for (let x = x0 + 2.4; x < x1; x += 5) e.box(x, 2.82, z + 0.4, 2.2, 0.07, 0.16); t.rgb(0x9a6a40); for (let x = x0 + 3.4; x < x1; x += 10) t.box(x, 0.45, z - 0.2, 2.6, 0.1, 0.45); const m = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.62), new THREE.MeshBasicMaterial({ map: label, side: THREE.DoubleSide })); m.position.set((x0 + x1) / 2, 3.4, z + 1.2); m.rotation.y = Math.PI; C.add(m, 400); m.updateMatrix(); m.updateMatrixWorld(); K.pool((x0 + x1) / 2, z + 1, 1, 0, x1 - x0 + 6, 11, 0xeaf2ff, 0.4, 0); };
  shelter(214, 236, 836.5, 0x3e6a8a, nameTex('バスのりば', '1 〜 4', '#1c5a8a')); shelter(241, 256, 836.5, 0x8a7a3a, nameTex('タクシー', 'のりば', '#a87a10'));
  t.rgb(0xb8b4aa); t.cyl(222, 0, 820, 4.6, 4.6, 0.5, 14, true); K.tree(222, 820, 7.5, 0.4, 'cone'); for (let k = 0; k < 7; k++) K.bush(222 + Math.cos(k * 0.9) * 3.2, 820 + Math.sin(k * 0.9) * 3.2, 0.45);
  t.rgb(0x3a4048); t.box(208.5, 0, 815, 0.4, 5.2, 0.4); { const cl = canvasTex(128, 128, (q) => { q.fillStyle = '#f8f4e4'; q.fillRect(0, 0, 128, 128); q.strokeStyle = '#222'; q.lineWidth = 5; q.strokeRect(3, 3, 122, 122); for (let k = 0; k < 12; k++) { q.save(); q.translate(64, 64); q.rotate(k * Math.PI / 6); q.fillStyle = '#222'; q.fillRect(-2, -54, 4, 10); q.restore(); } q.lineCap = 'round'; q.lineWidth = 7; q.beginPath(); q.moveTo(64, 64); q.lineTo(36, 48); q.moveTo(64, 64); q.lineTo(64, 22); q.stroke(); }, false), cm = new THREE.MeshBasicMaterial({ map: cl, color: 0xe0e0e0 }); for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), cm), a = k * Math.PI / 2; m.position.set(208.5 + Math.sin(a) * 0.9, 6, 815 + Math.cos(a) * 0.9); m.rotation.y = a; C.add(m, 300); m.updateMatrix(); m.updateMatrixWorld(); } t.box(208.5, 5.1, 815, 1.76, 1.8, 1.76); }
  { const m = nameTex('JR 尼崎駅', '北口', '#0a4a9c'); for (const [x, z, a] of [[205.5, 812.6, Math.PI], [262.4, 813.5, Math.PI]]) { t.rgb(0x7c868c); for (const o of [-1.6, 1.6]) t.box(x + o, 0, z, 0.12, 4, 0.12); const q = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 0.9), new THREE.MeshBasicMaterial({ map: m, side: THREE.DoubleSide })); q.position.set(x, 3.6, z - 0.1); q.rotation.y = a; C.add(q, 400); q.updateMatrix(); q.updateMatrixWorld(); } }
  // タクシー乗り場：黒い舗装・白い線・客を待つ車
  { const R = C.at('road', 249, 823), W = C.at('paint', 249, 823); R.rgb(0xb8b6b2); R.quad(238, 0.045, 815, 260, 0.045, 815, 260, 0.045, 832, 238, 0.045, 832, 0, 1, 0, 0, 0, 2.3, 1.8); W.rgb(0xe8e8e2); for (let k = 0; k <= 5; k++) W.quad(239 + k * 4, 0.06, 818, 239.14 + k * 4, 0.06, 818, 239.14 + k * 4, 0.06, 829, 239 + k * 4, 0.06, 829, 0, 1, 0); for (const k of [0, 1, 3, 4]) { const x = 241 + k * 4, z = 823.4; if (K.corridor.query(x, z).d < 1.6) continue; K.car(x, z, Math.PI, 0.05, [0.12, 0.05, 0, 0.2, 0.26][k]); const c = C.at('car', x, z); c.rgb(0xfff0a0); c.box(x, 1.48, z + 0.2, 0.5, 0.18, 0.22); } }
  // 待っている人：間を散らし、向きと大きさも変える
  const person = (x, z, q) => { if (K.onAny(x, z, 0.6, null)) return; const h = 1.5 + 0.28 * q; t.rgb([0x2c3244, 0x5a3a34, 0x3a4a3c, 0x6a6258, 0x24242c, 0x7a3a44][Math.floor(q * 5.99)]); t.cyl(x, h * 0.44, z, 0.2, 0.15, h * 0.42, 6); t.rgb(0x20222a); t.cyl(x, 0, z, 0.13, 0.16, h * 0.46, 5); t.rgb(q > 0.5 ? 0x3a2c24 : 0x5a4a3c); t.blob(x, h * 0.93, z, 0.12, 0.14, 0.12, 1, 0.8, 6, 4); };
  { const r = rng(417); for (const [x0, z0, n, w] of [[218, 835.6, 5, 3], [229, 835.2, 3, 4], [246, 835, 4, 3.5], [213, 818, 2, 1.4], [232, 811, 3, 2], [186, 812, 2, 1.2], [180, 838, 3, 2.4]]) for (let k = 0; k < n; k++) person(x0 + (r() - 0.5) * 2 * w, z0 + (r() - 0.5) * 1.6, r()); }
  // 広場の植え込み（四角い植木ます）とベンチ
  for (const [x, z] of [[164, 796], [164, 810], [164, 824], [164, 838], [176, 852], [282, 800], [282, 814], [282, 828], [282, 842], [292, 807], [292, 835]]) { if (K.look(x, z) & 67 || K.onAny(x, z, 3.2, null) || inv(x, z)[1] > -4 && inv(x, z)[0] > A0 - 6) continue; t.rgb(0xb8b2a4); t.box(x, -0.05, z, 3, 0.5, 3); t.rgb(0x5a4a38); t.box(x, 0.4, z, 2.6, 0.08, 2.6); K.tree(x, z, 5.2, 0.4, 'street'); t.rgb(0x9a6a40); t.box(x, 0.42, z + 2.2, 2.4, 0.09, 0.45); t.rgb(0x5a6066); for (const o of [-0.9, 0.9]) t.box(x + o, 0, z + 2.2, 0.1, 0.42, 0.4); }
  for (const [x, z] of [[170, 803], [170, 831], [287, 821]]) if (!(K.look(x, z) & 67) && !K.onAny(x, z, 0.7, null)) K.lamp('globe', x, z, 0, 1, 0);
  for (const x of [218, 252]) K.lamp('globe', x, 829, 0, 1, 0); for (const [a, b] of [[-4, -4.5], [40, -5]]) { const p = P(a, b); K.corridor.levelY = 0; if (K.corridor.query(...p).d > 0.6) K.lamp('globe', ...p, -V[0], -V[1], 0); } for (let a = A0 + 6; a < A1; a += 12) { const p = P(a, -2.5); K.pool(...p, U[0], U[1], 15, 10, 0xfff0d8, 0.36, 0); }
}
// 駅前の印：木・駐車場・家を置かない（道の上は除く）
export function markStation(K) {
  for (let x = 156; x <= 300; x += 2) for (let z = 786; z <= 868; z += 2) if (!(K.look(x, z) & 19)) K.mark(x, z, 8); // 広場の舗装をする所
  for (let x = 176; x <= 218; x += 2) for (let z = 812; z <= 858; z += 2) if (!(K.look(x, z) & 18)) K.mark(x, z, 8); // 出発の画面で駅を木がかくさないように
  for (let x = 200; x <= 270; x += 2) for (let z = 806; z <= 846; z += 2) if (!(K.look(x, z) & 18)) K.mark(x, z, 8); for (let a = A0 - 3; a <= A1 + 5; a += 1.5) for (let b = -7; b <= DEP + 1; b += 1.5) { const p = P(a, b); if (!(K.look(...p) & 2)) K.mark(...p, b > -1 ? 9 : 8); } for (let a = S0; a <= S1 + 12; a += 1.5) for (let b = DEP; b <= SB + 4; b += 1.5) { const p = P(a, b); if (!(K.look(...p) & 2)) K.mark(...p, 8); }
}
