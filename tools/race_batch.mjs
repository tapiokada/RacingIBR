// race_test.mjs（AIだけの8台レース）を、コース×SEED ごとに子プロセスで並列に走らせて集計する（第6段階 第3章）
// usage: node tools/race_batch.mjs                 （SUGO・鈴鹿・富士・つくば × SEED 1〜5。コア数まで同時に）
//        QUICK=1（SEED 1〜2 だけ）  KEYS=sugo_gp,fuji_gp SEEDS=1,2,3 PARN=4 VERBOSE=1（各レースの出力もそのまま） ほかの環境変数（CLS・RC など）は race_test へそのまま渡す
// AI は 1/62.5 秒ごと（AIK=8。ゲームの 60fps と同じくらい。AIK=1 は 1/500 秒ごとで、接触が実際より少なく出る）。顔ぶれは SEED ごとに変わる（FSEED。FSEED=1 で固定）
// 1 行目からレースごと：コース SEED 入れ替わり(swaps) 隣どうしの入れ替わり(overtakes) 接触 壁(walls) 壁に当たった車の数。最後にコースごとの平均と全体の平均
import { spawn } from 'node:child_process';
import { Attempts } from './attempts.mjs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const E = process.env;
const KEYS = (E.KEYS || 'sugo_gp,suzuka_gp,fuji_gp,tsukuba_2000').split(',');
const SEEDS = (E.SEEDS || (E.QUICK ? '1,2' : '1,2,3,4,5')).split(','); // QUICK=1：SEED 1〜2 だけの速い確認（8 レース）
const N = Math.max(1, Math.min(+(E.PARN || 99), os.cpus().length));
const RT = fileURLToPath(new URL('./race_test.mjs', import.meta.url));
const jobs = [];
for (const key of KEYS) for (const sd of SEEDS) jobs.push({ key, sd });
const t0 = Date.now();
const run = (j) => new Promise((res) => {
  const ch = spawn(process.execPath, [RT], { env: { AIK: '8', FSEED: j.sd, ...E, ATT: '1', KEY: j.key, SEED: j.sd }, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = ''; ch.stdout.on('data', (d) => (out += d)); ch.on('close', () => { j.out = out; process.stderr.write(`済 ${j.key} ${j.sd}（${((Date.now() - t0) / 1000).toFixed(0)} 秒）\n`); res(); });
});
const q = jobs.slice();
await Promise.all(Array.from({ length: Math.min(N, jobs.length) }, async () => { while (q.length) await run(q.shift()); }));
const num = (re, s) => { const m = s.match(re); return m ? +m[1] : NaN; };
const sum = new Map();
for (const j of jobs) {
  const o = j.out, r = { sw: num(/swaps=(\d+)/, o), ov: num(/overtakes=(\d+)/, o), c: num(/contacts\(>0\.3m\/s\) (\d+)/, o), wl: num(/walls=(\d+)/, o), wc: (o.match(/wall [1-9]/g) || []).length };
  if (E.VERBOSE) console.log(o.trimEnd());
  console.log(`${j.key} ${j.sd} swaps ${r.sw} overtakes ${r.ov} contacts ${r.c} walls ${r.wl} wallcars ${r.wc}`);
  const a = sum.get(j.key) || { sw: 0, ov: 0, c: 0, wl: 0, wc: 0, n: 0 };
  for (const k of ['sw', 'ov', 'c', 'wl', 'wc']) a[k] += r[k];
  a.n++; sum.set(j.key, a);
}
const all = { sw: 0, c: 0, wc: 0, n: 0 };
for (const [k, a] of sum) {
  console.log(`AVG ${k} swaps ${(a.sw / a.n).toFixed(1)} overtakes ${(a.ov / a.n).toFixed(1)} contacts ${(a.c / a.n).toFixed(1)} walls ${(a.wl / a.n).toFixed(1)} wallcars ${(a.wc / a.n).toFixed(1)}`);
  all.sw += a.sw; all.c += a.c; all.wc += a.wc; all.n += a.n;
}
console.log(`ALL swaps ${(all.sw / all.n).toFixed(2)} contacts ${(all.c / all.n).toFixed(2)} wallcars ${(all.wc / all.n).toFixed(2)}  （${jobs.length} レース・並列 ${Math.min(N, jobs.length)}・${((Date.now() - t0) / 1000).toFixed(0)} 秒）`);
// 仕掛けの統計（数え方は attempts.mjs）：スタートから 15 秒までと、そのあとを分ける
const evs = jobs.flatMap((j) => Attempts.parse(j.out));
console.log(`仕掛け（スタート〜15 秒） ${Attempts.sum(evs.filter((e) => e.t < 15))}`);
console.log(`仕掛け（15 秒〜） ${Attempts.sum(evs.filter((e) => e.t >= 15))}`);
