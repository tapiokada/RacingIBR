// 南横浜のコース図（北が上）：道路網・建物・海の上にコースの線（赤）・向きの矢印・スタート地点・主な地名
// usage: node tools/yokohama_course_map.mjs <course id> <out.svg>   （PNG にするには playwright でスクリーンショット）
import fs from 'fs';
import Y from '../src/data/yokohama.js';
const [id, out] = process.argv.slice(2);
const C = Y.courses[id];
const LABELS = {
  honmoku: [['本牧十二天', -7964, 26419], ['小港町', -8254, 26382], ['本牧原', -7916, 27348], ['本牧ふ頭', -7300, 26250], ['本牧通り', -7880, 26930], ['首都高 湾岸線', -7640, 26900]],
  gp: [['馬車道', -10700, 24620], ['万国橋', -10470, 24300], ['汽笛の道（汽車道）', -10850, 24170], ['桜木町', -11214, 24640], ['スカイポートタワー', -11169, 24028], ['星見の大観覧車', -10652, 23962], ['新港', -10450, 24080], ['港レンガ館', -10120, 24290], ['海岸通り', -10150, 24470], ['銀杏大通り（日本大通り）', -10160, 24790], ['関内', -10766, 25009]],
}[id] || [];
let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [x, z] of C) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
const M = 160; x0 -= M; z0 -= M; x1 += M; z1 += M;
const sc = 1100 / Math.max(x1 - x0, z1 - z0), W = Math.round((x1 - x0) * sc), H = Math.round((z1 - z0) * sc);
const P = (x, z) => `${((x - x0) * sc).toFixed(1)},${((z - z0) * sc).toFixed(1)}`;
const inV = (x, z, m = 50) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m;
let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H + 60}" font-family="sans-serif"><rect width="100%" height="100%" fill="#f2efe9"/>`;
// 海（地形の格子の水面）
const T = Y.terrain, wb = Buffer.from(T.wet, 'base64'); let sea = '';
for (let j = 0; j < T.nz; j++) for (let i = 0; i < T.nx; i++) { const k = j * T.nx + i; if (!((wb[k >> 3] >> (k & 7)) & 1)) continue; const x = T.x0 + i * T.cell, z = T.z0 + j * T.cell; if (!inV(x, z)) continue; sea += `M${((x - T.cell / 2 - x0) * sc).toFixed(1)} ${((z - T.cell / 2 - z0) * sc).toFixed(1)}h${(T.cell * sc + 0.6).toFixed(1)}v${(T.cell * sc + 0.6).toFixed(1)}h-${(T.cell * sc + 0.6).toFixed(1)}z`; }
s += `<path d="${sea}" fill="#aad3f2"/>`;
// 建物
const b = Buffer.from(Y.buildings.data, 'base64'), I = new Int32Array(b.buffer, b.byteOffset, b.length / 4); let k = 0, bp = '';
while (k < I.length) { const m = I[k + 3]; k += 4; const Q = []; for (let j = 0; j < m; j++) { Q.push([I[k] / 10, I[k + 1] / 10]); k += 2; } if (!inV(Q[0][0], Q[0][1])) continue; bp += 'M' + Q.map((q) => P(q[0], q[1])).join('L') + 'Z'; }
s += `<path d="${bp}" fill="#ddd6cc" stroke="#cbc3b8" stroke-width="0.5"/>`;
// 道路（白・縁取り）と首都高
for (const E of Y.expressway) if (E.some(([x, z]) => inV(x, z))) s += `<polyline points="${E.map((q) => P(q[0], q[1])).join(' ')}" fill="none" stroke="#9fb0c8" stroke-width="${Math.max(3, 18 * sc)}" stroke-opacity="0.8"/>`;
for (const pass of [0, 1]) for (const R of Y.roads) if (R.p.some(([x, z]) => inV(x, z))) s += `<polyline points="${R.p.map((q) => P(q[0], q[1])).join(' ')}" fill="none" stroke="${pass ? '#fff' : '#b9b2a8'}" stroke-width="${Math.max(1.2, R.p[0][2] * 2 * sc) + (pass ? 0 : 1.6)}" stroke-linecap="round"/>`;
// コース
s += `<polyline points="${[...C, C[0]].map((q) => P(q[0], q[1])).join(' ')}" fill="none" stroke="#e02424" stroke-width="5" stroke-opacity="0.85" stroke-linejoin="round"/>`;
let acc = 0; for (let i = 1; i < C.length; i++) { acc += 2; if (acc % 220 !== 0) continue; const [ax, az] = C[i - 1], [bx, bz] = C[Math.min(C.length - 1, i + 3)], a = (Math.atan2(bz - az, bx - ax) * 180) / Math.PI; const [px, pz] = P(C[i][0], C[i][1]).split(',');
  s += `<path d="M-7,-6 L7,0 L-7,6 Z" fill="#fff" stroke="#a00" stroke-width="1.5" transform="translate(${px},${pz}) rotate(${a.toFixed(1)})"/>`; }
for (const [ax, az, bx, bz] of (Y.courseBlocks || {})[id] || []) s += `<line x1="${P(ax, az).split(',')[0]}" y1="${P(ax, az).split(',')[1]}" x2="${P(bx, bz).split(',')[0]}" y2="${P(bx, bz).split(',')[1]}" stroke="#ff8a00" stroke-width="4" stroke-linecap="round"/>`; // バリケード
const [sx, sz] = P(C[0][0], C[0][1]).split(',');
s += `<circle cx="${sx}" cy="${sz}" r="9" fill="#111" stroke="#fff" stroke-width="3"/><text x="${+sx + 13}" y="${+sz + 5}" font-size="17" font-weight="bold" fill="#111" stroke="#fff" stroke-width="4" paint-order="stroke">START / FINISH</text>`;
for (const [n, x, z] of LABELS) { const [px, pz] = P(x, z).split(','); s += `<text x="${px}" y="${pz}" font-size="15" fill="#334" stroke="#fff" stroke-width="3.5" paint-order="stroke" text-anchor="middle">${n}</text>`; }
// 縮尺と凡例
const bar = 200 * sc; s += `<rect x="0" y="${H}" width="${W}" height="60" fill="#fff"/><line x1="20" y1="${H + 38}" x2="${20 + bar}" y2="${H + 38}" stroke="#222" stroke-width="3"/><text x="20" y="${H + 30}" font-size="13">200 m</text>`;
let L = 0; for (let i = 0; i < C.length; i++) L += Math.hypot(C[(i + 1) % C.length][0] - C[i][0], C[(i + 1) % C.length][1] - C[i][1]);
s += `<text x="${40 + bar}" y="${H + 38}" font-size="16">${process.env.TITLE || id}　1周 ${(L / 1000).toFixed(2)} km　赤線：コース（矢印：順走の向き）${((Y.courseBlocks || {})[id] || []).length ? '　オレンジ：バリケード' : ''}　N↑</text>`;
fs.writeFileSync(out, s + '</svg>');
