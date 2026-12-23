// レースの見張り（npm test 用。第6段階 第4章）：AI だけの 8 台レース（race_test.mjs）を、SEED を固定して短い周回で 2 コース同時に走らせ、
// 接触（>0.3m/s）と壁に当たった車の数が上限以下かを確かめる。追い抜きの変更で接触・壁が増えたのに気付かなかった（9b25aba）ことへの見張り
// usage: node tools/race_watch_test.mjs     （2 つ同時に約 1〜2 分。PARN=1 で 1 つずつ）
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// key・SEED・周回・上限（接触・壁に当たった車）。9b25aba の版で 1 周目に事故のあった組を選んだ（つくば SEED 1：1 コーナーの手前で接触 2、
// 鈴鹿 SEED 3：S 字の先で壁 1 台）。直した版（第6段階 第4章）はどちらも 0 で、上限は接触だけ余裕 1
const RUNS = [
  { key: 'suzuka_gp', seed: 3, laps: 1, maxC: 1, maxW: 0 },
  { key: 'tsukuba_2000', seed: 1, laps: 1, maxC: 1, maxW: 0 },
];
const RT = fileURLToPath(new URL('./race_test.mjs', import.meta.url));
const run = (r) => new Promise((res) => {
  const ch = spawn(process.execPath, [RT], { env: { ...process.env, KEY: r.key, SEED: String(r.seed), LAPS: String(r.laps), WALLLOG: '' }, stdio: ['ignore', 'pipe', 'inherit'] });
  let out = ''; ch.stdout.on('data', (d) => (out += d)); ch.on('close', () => res(out));
});
const outs = +(process.env.PARN || 2) > 1 ? await Promise.all(RUNS.map(run)) : await RUNS.reduce(async (p, r) => [...(await p), await run(r)], Promise.resolve([]));
let ng = 0;
RUNS.forEach((r, i) => {
  const o = outs[i], m = o.match(/contacts\(>0\.3m\/s\) (\d+)/), c = m ? +m[1] : NaN, w = (o.match(/wall [1-9]/g) || []).length, fin = (o.match(/s {2}laps/g) || []).length;
  const ok = c <= r.maxC && w <= r.maxW && fin === 8;
  if (!ok) ng++;
  console.log(`${ok ? 'OK ' : 'NG '} ${r.key} SEED ${r.seed} ${r.laps}周：接触 ${c}（上限 ${r.maxC}） 壁に当たった車 ${w}（上限 ${r.maxW}） 完走 ${fin}/8`);
});
if (ng) { console.log(`不合格 ${ng}/${RUNS.length}`); process.exit(1); }
console.log(`すべて合格（${RUNS.length}）`);
