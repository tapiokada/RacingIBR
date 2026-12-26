// 尼崎の名所の形。座標はすべて航空写真（国土地理院）から読んだ値 [m]：卸売市場の大屋根・屋上駐車場・潮江公園・JR尼崎駅のデッキ・看板
// 写真で見えない物（門・アーケード・電車・人など）は置かない
import * as THREE from 'three';
import { hash } from './cityGeo.js';
import { inPoly } from './cityReal.js';
import { textSprite, signMat } from './world.js';

const EAST = [[205.4, 867.1], [213.8, 870.0], [213.3, 872.5], [232.1, 877.1], [218.8, 937.5], [187.1, 930.4], [186.7, 928.3], [177.5, 925.0], [184.2, 894.6], [198.3, 897.9]]; // JR尼崎駅の東側の棟
const circ = (x, z, rx, rz = rx, n = 28) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * rx, z + Math.sin((i / n) * Math.PI * 2) * rz]).flat();
// 潮江公園の野球のグラウンド（芝の外形）と内野の土
const FIELD = [10, 161, 40, 162.5, 60, 175, 75, 190, 86, 207, 91, 225, 90, 234, 75, 246, 40, 249, 15, 250, 8, 240, 9.5, 165], INFIELD = circ(31, 226, 21);
// バラ園：植え込みのある所（写真を 1m 格子で読んだ物。x -28、z 192 から）
const ROSE = '....####....#...###.|...#####.#.##...####|...######..##....##.#|...##.#.....#........|...##.......#.....#.|...######........#...|...##.###...........|...#####............|...######..........#.|....................|...###.####.........#|...##...####.##.....|...##......####.....|...###...#.####.....|...####....####.....|...####..#......#...|...##...............|....#.#.............|....................|............#..#....|............#.#.....|.....##.............|....####............|..............####..|..............##.#..|..............#..#..|..............#.....|...#####.###.##.##..|...##......#.####...|...#.....##.##.#....|...###.##########.##|...##.##############|...##.##....#.....##|...####.############'.split('|');
// 卸売市場の大屋根の明かり取り（x0,z0,x1,z1,幅）。黄色っぽい 3 本と、西側の薄い緑の通り・北の渡り
const SKY = [[-407.7, 98.6, -527.7, 252, 2.6], [-395.7, 108, -515.7, 261.4, 2.6], [-384.3, 117.1, -503.7, 270.9, 2.6]], LANE = [[-410, 80, -546.6, 250.9, 5], [-428.6, 64.3, -380, 101.4, 4]];
// JR尼崎駅の歩行者デッキ（丸い屋根の広場から北へ・西へ・駅舎へ）
const DECK = [[[192.9, 844.3], [193.7, 802.9], [198.6, 785.7], [208, 768.6], [206, 766.6], [167, 766.6]], [[182.9, 845], [142.9, 841.4], [134.9, 831.4], [134.3, 775.7]], [[188.6, 851], [174, 889]]];

// SHIOE ロングが潮江公園の中を通る線（ユーザー指定）。この上は土と芝のまま
const COURSE = [[95.3, 44.9], [85.6, 46.9], [77, 45.2], [70.1, 43.2], [61.7, 43.2], [54.6, 44.3], [51, 46.6], [49.7, 52.2], [50.5, 57.8], [56.3, 62.2], [62, 66.5], [68.2, 73], [72.3, 79], [74, 86.2], [74.3, 93.2], [74.9, 100.5], [75.1, 107.5], [74, 114.5], [70.8, 122.4], [67.1, 130.3], [63.7, 138.2], [61.4, 143.6], [58.7, 149.7]];
const dense = (P) => P.flatMap((p, i) => { const q = P[i + 1]; if (!q) return [p]; const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 2); return Array.from({ length: n }, (_, k) => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]); });

// 桜（写真で花の色の見える所）：近松公園の北東、潮江公園の東側の並び
const CHERRY = [[190, -881, 236, -881, 240, -850, 226, -832, 200, -845], [68, 47, 84, 47, 84, 64, 68, 64], [75, 66, 88, 66, 90, 135, 78, 135]];
export function paintParks(R) {
  R.soilPath = dense(COURSE); R.cherry = CHERRY; R.paint([199, -826, 206, -814, 204, -790, 195, -780, 182, -788, 168, -803, 178, -805, 187, -802, 192, -813], 'water'); // 近松公園の池
  R.paint([...circ(-725, 1026, 48).slice(0), -773, 1026], 'track'); R.paint([-773, 1026, -677, 1026, -677, 1200, -773, 1200], 'track'); R.paint([-757, 1015, -695, 1015, -695, 1200, -757, 1200], 'grass'); // 記念公園の陸上競技場
  for (const a of R.areas) if (a.k === 'park' && inPoly(a.p, 54, 90)) R.paint(a.p, 'soil', 'asphalt'); // 潮江公園：写真では舗装がなく、土の広場
  R.paint(FIELD, 'grass'); R.paint(INFIELD, 'field'); R.paint(circ(19.5, 72.5, 11.5, 16), 'gravel'); R.paint([-27.5, 192, -3, 192, -3, 240, -27.5, 240], 'soil'); }

export function buildAmaReal(K, R, list) {
  const C = K.C, at = (x, z) => list.find((B) => x > B.x0 && x < B.x1 && z > B.z0 && z < B.z1 && inPoly(B.pts.flat(), x, z)), info = {};
  // ---- 卸売市場の大屋根 ----
  { const strip = ([x0, z0, x1, z1, w], fn) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(l / 12); for (let k = 0; k < n; k++) { const f = (k + 0.5) / n, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f, B = at(x, z); if (B) fn(x, z, B.h + (B.R.flat ? 0 : B.R.rise), l / n, w, Math.atan2(x1 - x0, z1 - z0)); } };
    for (const s of SKY) strip(s, (x, z, y, l, w, r) => { const g = C.at('big', x, z), e = C.at('glow', x, z); g.rgb(0xb8b098); g.box(x, y - 0.2, z, w, 0.9, l, r); e.rgb(0xfff0c8, 0.34); e.box(x, y + 0.7, z, w * 0.82, 0.08, l * 0.97, r); });
    for (const [a, b] of [[-462.5, 150.4], [-452.6, 158.2], [-440.4, 167.4]].map((p) => [p, [p[0] - 88, p[1] + 112.5]])) strip([...a, ...b, 9.4], (x, z, y, l, w, r) => { const g = C.at('big', x, z); g.rgb(0x5a565a); g.box(x, y, z, w, 0.07, l, r); }); // 色の濃い（ふき替えた）屋根の部分
    for (const s of LANE) strip(s, (x, z, y, l, w, r) => { const g = C.at('big', x, z); g.rgb(0x9fb8ac); g.box(x, y - 0.2, z, w, 0.5, l, r); }); }
  // ---- 屋上駐車場：白線・手すり・灯り ----
  const top = at(-396, 272), RP = R.areas.filter((a) => a.k === 'rooftop_parking'); if (top && !RP.some((a) => inPoly(a.p, -396, 272))) RP.push({ k: 'rooftop_parking', p: top.pts.flat() }); // 市場の東の屋上駐車場（地図に印が無いが、写真で車と枠が見える）
  if (top) { const g = C.at('big', -400, 275), y = top.h; for (const [x, z] of [[-391.5, 261], [-400.6, 272.9], [-419.1, 296.5]]) { g.rgb(0xd8d8d2); g.box(x, y, z, 4.6, 1.1, 4.6, -0.68); g.rgb(0x6a7274); g.box(x, y + 1.1, z, 3, 0.05, 3, -0.68); } g.rgb(0xd2d0c4); g.box(-409.6, y, 285, 5.4, 2.6, 5.4, -0.68); } // 屋上の換気口 3 つと塔屋（写真の位置）
  let roofs = 0; for (const a of RP) { let cx = 0, cz = 0; for (let i = 0; i < a.p.length; i += 2) { cx += a.p[i]; cz += a.p[i + 1]; } const m = a.p.length / 2, B = at(cx / m, cz / m); if (!B || B.h < 3) continue; const F = B.pts.flat(), y = B.h + 0.02; roofs += R.stalls(a, () => y, (x, z) => !inPoly(F, x, z)); for (let i = 0; i < a.p.length; i += 4) { const x = cx / m + (a.p[i] - cx / m) * 0.55, z = cz / m + (a.p[i + 1] - cz / m) * 0.55; if (inPoly(F, x, z) && i < 32) { const g = C.at('big', x, z), e = C.at('glow', x, z); g.rgb(0x8a9094); g.cyl(x, y, z, 0.1, 0.08, 6, 5); e.rgb(0xf0f6ff, 0.8); e.box(x, y + 6, z, 0.9, 0.12, 0.35); } } } info.roofStalls = roofs;
  // ---- JR尼崎駅：線路の上の東側の棟（建物のデータに無いので、写真の外形と測量の高さで） ----
  if (!at(208, 910) || at(208, 910).h < 6) { const P = EAST, g = C.at('big', 208, 905), T = THREE.ShapeUtils.triangulateShape(P.map((p) => new THREE.Vector2(p[0], p[1])), []), y0 = 5.5, y1 = 7.8; g.rgb(0xc2c0b8); for (const [h, n] of [[y1, 1], [y0, -1]]) { for (const [a, b, c] of T) g.tri(P[a][0], h, P[a][1], P[b][0], h, P[b][1], P[c][0], h, P[c][1], 0, n, 0); g.rgb(0x4a4c4e); }
    g.rgb(0xa8a69e); for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); g.quad(a[0], y0, a[1], b[0], y0, b[1], b[0], y1 + 0.3, b[1], a[0], y1 + 0.3, a[1], (b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l); } }
  // ---- 潮江公園 ----
  { const N = C.at('net', 40, 205), t = C.at('tree', 40, 205), P = FIELD, fence = (ax, az, bx, bz, h) => { const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 3)); for (let k = 0; k < n; k++) { const x0 = ax + ((bx - ax) * k) / n, z0 = az + ((bz - az) * k) / n, x1 = ax + ((bx - ax) * (k + 1)) / n, z1 = az + ((bz - az) * (k + 1)) / n; if (K.onAny(x0, z0, 0.7, null) || K.onAny(x1, z1, 0.7, null) || K.onAny((x0 + x1) / 2, (z0 + z1) / 2, 0.7, null)) continue; const nx = (z1 - z0) / (l / n), nz = -(x1 - x0) / (l / n); N.rgb(0x7a8a80); N.quad(x0, -0.1, z0, x1, -0.1, z1, x1, h, z1, x0, h, z0, nx, 0.1, nz, 0, 0, (l / n) * 0.55, h * 0.55); t.rgb(0x6c7a72); t.box(x0, -0.1, z0, 0.09, h + 0.1, 0.09); } };
    for (let i = 0; i < P.length; i += 2) { const j = (i + 2) % P.length, back = P[i + 1] > 238 && P[j + 1] > 238 && P[i] < 45 && P[j] < 45; fence(P[i], P[i + 1], P[j], P[j + 1], back ? 7 : 3); }
    const ln = C.at('paint', 31, 226), line = (x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0), a = (-(z1 - z0) / l) * 0.05, b = ((x1 - x0) / l) * 0.05; if (K.onAny((x0 + x1) / 2, (z0 + z1) / 2, 0.2, null)) return; ln.rgb(0xb8b4a8); ln.quad(x0 - a, -0.08, z0 - b, x1 - a, -0.08, z1 - b, x1 + a, -0.08, z1 + b, x0 + a, -0.08, z0 + b, 0, 1, 0); }; line(14, 244, 88, 236); line(14, 244, 11, 166);
    const H = C.at('hedge', -15, 215); ROSE.forEach((s, j) => { for (let i = 0; i < s.length; i++) if (s[i] === '#') { const x = -27.5 + i, z = 192.7 + (j * 48) / ROSE.length; if (K.onAny(x, z, 1.2, null)) continue; H.rgb([0x7a9058, 0x8a7a50, 0x9a5a58][Math.floor(hash(x, z) * 2.6)]); H.box(x, -0.1, z, 1.02, 0.55 + 0.35 * hash(z, x), 1.42); } }); }
  // ---- JR尼崎駅：歩行者デッキ（白い屋根つき）と丸い屋根。道の上は 5m 以上あける ----
  { const Y = 5.4, slab = (x0, z0, x1, z1, w) => { const l = Math.hypot(x1 - x0, z1 - z0), rot = Math.atan2(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / 9)); for (let k = 0; k < n; k++) { const f = (k + 0.5) / n, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f, g = C.at('big', x, z), e = C.at('glow', x, z), d = l / n + 0.06, c = Math.cos(rot), s = Math.sin(rot); g.rgb(0xa8a49c); g.box(x, Y, z, w, 0.6, d, rot, true); g.rgb(0xd8d8d2); g.box(x, Y + 3.3, z, w + 0.5, 0.22, d, rot, true); g.rgb(0xb8bcbc); for (const q of [-1, 1]) { g.box(x + c * q * (w / 2 - 0.1), Y + 0.6, z - s * q * (w / 2 - 0.1), 0.1, 1.1, d, rot); g.box(x + c * q * (w / 2 - 0.2), Y + 1.7, z - s * q * (w / 2 - 0.2), 0.12, 1.6, 0.12, rot); if (!K.onAny(x + c * q * (w / 2 - 0.5), z - s * q * (w / 2 - 0.5), 0.8, null) && k % 2 === 0) { g.rgb(0x9a9a94); g.box(x + c * q * (w / 2 - 0.5), -0.1, z - s * q * (w / 2 - 0.5), 0.5, Y + 0.1, 0.5, rot); g.rgb(0xb8bcbc); } } e.rgb(0xfff2dc, 0.8); e.box(x, Y + 3.22, z, 0.25, 0.06, Math.min(2, d * 0.4), rot); } };
    for (const L of DECK) for (let i = 0; i < L.length - 1; i++) slab(...L[i], ...L[i + 1], 5); const g = C.at('big', 192.9, 844.3); g.rgb(0xb0aca4); g.cyl(192.9, Y, 844.3, 8.4, 8.4, 0.6, 20, true); g.rgb(0xdcdcd6); g.cyl(192.9, Y + 3.6, 844.3, 8.8, 2.6, 1.2, 20, true); if (!K.onAny(192.9, 844.3, 1.4, null)) { g.rgb(0x9a9a94); g.cyl(192.9, -0.1, 844.3, 0.8, 0.8, Y + 0.1, 12); } K.haloAt(192.9, Y + 3.2, 844.3, 0xfff0d8, 0.5); }
  // ---- 看板：建物の道に面した壁へ。公共の場は実名、施設は架空の名 ----
  const sign = (text, x, z, w, h, fg, bg, top) => {
    let B = at(x, z), bd = 1e9; if (!B) for (const b of list) { const d = Math.hypot(b.cx - x, b.cz - z); if (d < bd) { bd = d; B = b; } } if (!B || (bd < 1e9 && bd > 45)) return; let e = null, best = 0;
    for (let i = 0, n = B.pts.length; i < n; i++) { const a = B.pts[i], b = B.pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < Math.min(w * 0.7, 5)) continue; const X = (a[0] + b[0]) / 2, Z = (a[1] + b[1]) / 2; let nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l; if (inPoly(B.pts.flat(), X + nx, Z + nz)) { nx = -nx; nz = -nz; } let road = 0; for (let d = 2; d < 40; d += 2) { const v = K.look(X + nx * d, Z + nz * d); if (v & 1) break; if (v & 16) { road = 1.5 - d / 60; break; } } const s = l * (0.25 + road); if (s > best) { best = s; e = [X, Z, nx, nz, l]; } }
    if (!e) return; const W = Math.min(w, e[4] * 0.9), H = (h * W) / w, m = new THREE.Mesh(new THREE.PlaneGeometry(W, H), signMat(textSprite(text, fg, bg, Math.min(92, Math.floor(960 / text.length)), fg))); m.material.color?.setScalar(0.7); m.position.set(e[0] + e[2] * 0.25, Math.max(4.4, Math.min(top ?? 99, B.h - H * 0.7 - 0.3)), e[1] + e[3] * 0.25); m.rotation.y = Math.atan2(e[2], e[3]); C.add(m, 900); m.updateMatrix(); m.updateMatrixWorld(); return m; };
  sign('JR 尼崎駅', 181, 880, 12, 1.5, '#fff', 'rgba(0,80,160,0.96)'); sign('JR 塚口駅', -457, -1216, 10, 1.4, '#fff', 'rgba(0,80,160,0.96)'); sign('潮江中央市場', -470, 288, 12, 1.5, '#2a2a2a', 'rgba(230,226,214,0.96)'); sign('尼崎セントラル病院', 376, 685, 14, 1.7, '#1a4a7a', 'rgba(240,242,240,0.96)'); sign('ピッコラ劇場', -752, -1163, 12, 1.7, '#f4f0e4', 'rgba(70,50,60,0.96)'); sign('バッティングセンター シャロン', 233, -560, 14, 1.6, '#fff', 'rgba(24,60,90,0.96)', 6); sign('ステラモール尼崎', 63, 711, 20, 2.4, '#fff', 'rgba(120,40,90,0.96)');
  return info;
}
