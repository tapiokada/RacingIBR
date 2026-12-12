// ライセンス試験：決めた経路をなぞる試験（停止・スラローム・ジムカーナ・ピット）のお手本の攻め具合を、合格できる限界まで上げる。
// 横G aLat・減速 aDec・停止の減速 aStop の組み合わせを総当たりし、合格した中で一番良い記録の組を出す（src/data/licenses.js の test.demo へ）
// usage: node tools/license_route_opt.mjs B-04   （ゴールドの基準は、ニュル24h の超級と同じく「目標速度を抑えない」お手本の記録）
import { TEST_BY_ID, fmtMedalValue } from '../src/data/licenses.js';
import { runTest } from './license_cal.mjs';
const id = process.argv[2], T = TEST_BY_ID[id];
const LAT = [7.2, 7.8, 8.4, 9.0, 9.6, 10.2], DEC = [6.5, 7.5, 8.5, 9.5], STOP = T.box || T.kind === 'pit' ? [6.5, 7.5, 8.5, 9.5] : [6.5];
const better = (a, b) => (T.medal.type === 'score' || T.medal.type === 'tire' ? a > b : a < b);
let best = null, n = 0, ok = 0;
for (const aLat of LAT) for (const aDec of DEC) for (const aStop of STOP) {
  const r = runTest({ ...T, demo: { aLat, aDec, aStop } }).result; n++;
  if (!r.pass) continue; ok++;
  if (!best || better(r.value, best.value)) best = { aLat, aDec, aStop, value: r.value, stats: r.stats };
}
console.log(id, `${ok}/${n} 合格`, best ? `best ${fmtMedalValue(T, best.value)} demo: { aLat: ${best.aLat}, aDec: ${best.aDec}, aStop: ${best.aStop} } ${best.stats ? JSON.stringify(best.stats) : ''}` : 'なし');
