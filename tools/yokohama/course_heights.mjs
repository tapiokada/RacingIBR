// 南横浜のバトルコース（src/data/yokohama.js の courses）の高さを、今の街の路面（YokoGround）に合わせ、勾配の急な変わり目をならす
// 道の縦断・線を変えたときに動かす。usage: node tools/yokohama/course_heights.mjs
import fs from 'fs';
import D from '../../src/data/yokohama.js';
import { easeGrades } from '../../src/render/cityGrade.js';
const raw = JSON.parse(JSON.stringify(D)), file = 'src/data/yokohama.js'; // 線をならす前の写し（読み込みで D が書き換わる）
const { YokoGround, yokohamaCorridor } = await import('../../src/render/yokohama.js'), G = new YokoGround();
for (const [id, P] of Object.entries(raw.courses)) {
  // 走ったときと同じに、前の点の高さを引き継いで測る（1点ずつ別に測ると、橋の下の地面を拾う）。始めは地面の道から
  const s0 = P.findIndex((q) => { G.refY = q[3]; return Math.abs(G.h(q[0], q[1]) - q[3]) < 0.05; }), y = []; let h = P[Math.max(0, s0)][3];
  for (let k = 0; k <= P.length; k++) { const i = (Math.max(0, s0) + k) % P.length; G.refY = h + 0.1; h = y[i] = G.h(P[i][0], P[i][1]); }
  const L = { p: [...P, P[0]], y: [...y, y[0]] }, r = easeGrades([L]);
  let mx = 0; P.forEach((q, i) => { const v = Math.round(L.y[i] * 100) / 100; mx = Math.max(mx, Math.abs(v - q[3])); q[3] = v; });
  console.log(id, '動かした高さの最大', mx.toFixed(2), 'm　ならし', r.dh.toFixed(2), 'm　残り', r.left);
}
// 橋・出入口の近く（路面に高さを持たせる所）では隅切り（pads）を使わないので、曲がり角の内側で走れる幅が舗装からはみ出す分は、高さのある交差点の円で足す
{ const C = yokohamaCorridor(), r2 = (v) => Math.round(v * 100) / 100; let m = 0; for (const P of Object.values(raw.courses)) { const n = P.length; P.forEach((q, i) => { const a = P[(i + n - 1) % n], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; for (const s of [1, -1]) { C.levelY = q[3]; if (!(C.query(q[0] + nx * q[2] * s, q[1] + nz * q[2] * s).d > 0.05)) continue; const r = Math.min(3, q[2] + 0.3), o = (q[2] + 0.3 - r) * s; raw.junctions.push([r2(q[0] + nx * o), r2(q[1] + nz * o), r2(r), q[3]]); m++; } }); } console.log('橋・出入口の近くの隅切り', m); }
const head = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n');
fs.writeFileSync(file, `${head}\nexport default ${JSON.stringify(raw)};\n`);
