// 新山下の出入口の高架が低い所（下のあきが 4.5m 未満）の帯を書き出す：clip.py --strip に渡して、重なる建物を切る
// usage: node tools/real/yoko_ramps.mjs <出力.json>
import fs from 'node:fs'; import { YOKO_EXIT, YOKO_ENTRY, yokoH } from '../../src/render/yokohama.js';
const O = []; for (const R of [YOKO_EXIT, YOKO_ENTRY]) { const C = R.C; let r = []; for (let i = 0; i < C.n; i++) { const g = yokoH(C.x[i], C.z[i]); if (C.y[i] - g > -1 && C.y[i] - g < 5.5) r.push([C.x[i], C.z[i], C.hw[i] + 0.4].map((v) => Math.round(v * 100) / 100)); else { if (r.length > 1) O.push(r); r = []; } } if (r.length > 1) O.push(r); }
fs.writeFileSync(process.argv[2], JSON.stringify(O)); console.log('帯', O.map((r) => `${r.length} 点 ${r[0].slice(0, 2)}〜${r.at(-1).slice(0, 2)}`).join(' / '));
// 帯の上に出る歩道は外す（交差点の先で、出入口の車道に歩道の板が重なる）
{ const D = 'src/data/yokohama.js', t = fs.readFileSync(D, 'utf8'), k = t.indexOf('export default') + 15, N = JSON.parse(t.slice(k).trim().replace(/;$/, '')); let n = 0;
  const on = (x, z) => O.some((r) => r.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + 0.3));
  for (const R of N.roads) { const P = R.p; if (R.lv) continue; const cut = P.map((q, i) => { if (!q[3] || !q[5]) return 0; const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; let c = 0; for (const [bit, s] of [[1, 1], [2, -1]]) for (const e of [0.2, q[3] / 2, q[3]]) { const w = (q[2] + 0.6 + e) * s; if (q[5] & bit && on(q[0] + (dz / l) * w, q[1] - (dx / l) * w)) c |= bit; } return c; });
    cut.forEach((c, i) => { if (c) { P[i][5] &= ~c; n++; } }); }
  fs.writeFileSync(D, t.slice(0, k) + JSON.stringify(N) + ';\n'); console.log('出入口の上の歩道を外した点', n); }
