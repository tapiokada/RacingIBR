// 新山下の出入口の高架が低い所（下のあきが 4.5m 未満）の帯を書き出す：clip.py --strip に渡して、重なる建物を切る
// usage: node tools/real/yoko_ramps.mjs <出力.json>
import fs from 'node:fs'; import { YOKO_EXIT, YOKO_ENTRY, yokoH } from '../../src/render/yokohama.js';
const O = []; for (const R of [YOKO_EXIT, YOKO_ENTRY]) { const C = R.C; let r = []; for (let i = 0; i < C.n; i++) { const g = yokoH(C.x[i], C.z[i]); if (C.y[i] - g > -1 && C.y[i] - g < 5.5) r.push([C.x[i], C.z[i], C.hw[i] + 0.4].map((v) => Math.round(v * 100) / 100)); else { if (r.length > 1) O.push(r); r = []; } } if (r.length > 1) O.push(r); }
fs.writeFileSync(process.argv[2], JSON.stringify(O)); console.log('帯', O.map((r) => `${r.length} 点 ${r[0].slice(0, 2)}〜${r.at(-1).slice(0, 2)}`).join(' / '));
