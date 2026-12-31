// 南横浜の路面の高さ：データ（src/data/yokohama_grades.js）が、今の道・地形から計算し直した値と全部同じか。ちがえば node tools/yokohama/grades.mjs
// 道のデータは読み込みの時に書き換わるので、計算し直す側は別のプロセスで動かす
import fs from 'fs';
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { fileURLToPath } from 'url';
const solve = process.argv[2] === 'solve'; if (solve) globalThis.__YK_SOLVE = true;
const { YOKO_GRADES: G, packMM, yokoH } = await import('../src/render/yokohama.js');
const H = createHash('sha1'); for (let k = 0; k < 60000; k++) H.update(String(yokoH(-11600 + ((k * 7919) % 5200), 23200 + ((k * 104729) % 4600))));
const out = { solved: G.solved, d: packMM(G.mm), h: H.digest('hex') };
if (solve) fs.writeSync(1, JSON.stringify(out));
else {
  const S = JSON.parse(execFileSync(process.execPath, [fileURLToPath(import.meta.url), 'solve'], { maxBuffer: 1e8 })); let bad = 0; const ok = (c, t) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); if (!c) bad++; };
  ok(!out.solved && S.solved, '起動時は計算せず、データを使う（照合の番号が合う）'); ok(out.d === S.d, `計算し直した値と同じ（${G.mm.length} 点）`); ok(out.h === S.h, '路面・地面の高さも同じ（6 万か所）');
  const kb = fs.statSync(new URL('../src/data/yokohama_grades.js', import.meta.url)).size / 1024; ok(kb < 300, `データの大きさ ${kb.toFixed(0)}KB（300KB まで）`); if (bad) process.exit(1);
}
