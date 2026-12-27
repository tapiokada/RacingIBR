// 南横浜のバトルコース（src/data/yokohama.js の courses）の高さを、今の街の路面（YokoGround）に合わせ、勾配の急な変わり目をならす
// 道の縦断・線を変えたときに動かす。usage: node tools/yokohama/course_heights.mjs
import fs from 'fs';
import D from '../../src/data/yokohama.js';
import { easeGrades } from '../../src/render/cityGrade.js';
const raw = JSON.parse(JSON.stringify(D)), file = 'src/data/yokohama.js'; // 線をならす前の写し（読み込みで D が書き換わる）
const { YokoGround } = await import('../../src/render/yokohama.js'), G = new YokoGround();
for (const [id, P] of Object.entries(raw.courses)) {
  // 走ったときと同じに、前の点の高さを引き継いで測る（1点ずつ別に測ると、橋の下の地面を拾う）。始めは地面の道から
  const s0 = P.findIndex((q) => { G.refY = q[3]; return Math.abs(G.h(q[0], q[1]) - q[3]) < 0.05; }), y = []; let h = P[Math.max(0, s0)][3];
  for (let k = 0; k <= P.length; k++) { const i = (Math.max(0, s0) + k) % P.length; G.refY = h + 0.1; h = y[i] = G.h(P[i][0], P[i][1]); }
  const L = { p: [...P, P[0]], y: [...y, y[0]] }, r = easeGrades([L]);
  let mx = 0; P.forEach((q, i) => { const v = Math.round(L.y[i] * 100) / 100; mx = Math.max(mx, Math.abs(v - q[3])); q[3] = v; });
  console.log(id, '動かした高さの最大', mx.toFixed(2), 'm　ならし', r.dh.toFixed(2), 'm　残り', r.left);
}
const head = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n');
fs.writeFileSync(file, `${head}\nexport default ${JSON.stringify(raw)};\n`);
