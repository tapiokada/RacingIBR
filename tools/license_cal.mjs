// ライセンス試験の校正：お手本（上級 AI・決めた経路をなぞる運転）を試験と同じ条件で走らせ、判定の結果を出す。
// メダルの基準タイムはこの結果から決める（src/data/licenses.js）。usage: node tools/license_cal.mjs [B-03,A-09,...]
// SEEDS=5：種 1〜5（SEED0 から N 個）で走らせ、各回の記録と中央値を出す（展開で記録が変わる試験の基準はこの中央値から決める）。
//   お手本の走りは決まっていて乱数では変わらないので、種ごとにほかの車の置く位置（±1.5m）と初めの速さ（±2%）を少しずらし、展開の差を出す（Math.random も種で固定）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { TESTS, testLayoutKey, medalOf, fmtMedalValue } from '../src/data/licenses.js';
import { DemoSim } from '../src/license/engine.js';
const venues = {};
export function venue(key) { // コースと地面（試験の会場ごとに一度だけ作る）
  if (!venues[key]) { const L = LAYOUTS.find((l) => l.key === key); venues[key] = { path: getCoursePath(L), g: new CircuitGround(CIRCUITS[L.course.circuit]) }; }
  return venues[key];
}
const only = process.argv[2] ? process.argv[2].split(',') : null;
export function runTest(test, { skill = 0.97, jitter = null } = {}) {
  const { path, g } = venue(testLayoutKey(test));
  const sim = new DemoSim(test, path, g, { skill });
  if (jitter) for (const o of sim.others) { // 種ごとのずれ：ほかの車の位置と初めの速さ
    const ds = (jitter() * 2 - 1) * 1.5, kv = 1 + (jitter() * 2 - 1) * 0.02, s = o.o.s + ds, p = path.posAt(s, o.o.lat);
    o.car.place(p.x, p.z, o.o.h != null ? p.h + o.o.h : p.h, o.car.vu * kv); o.sAbs = s;
  }
  return sim.runToEnd();
}
// 種から決まる乱数（mulberry32）。Math.random を置き換えて、同じ種なら同じ展開になるようにする
export function seedRandom(seed) {
  let a = seed >>> 0;
  Math.random = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const median = (a) => { const b = [...a].sort((x, y) => x - y), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };
if (import.meta.url === `file://${process.argv[1]}` && process.env.SEEDS) {
  const N = +process.env.SEEDS, K0 = +(process.env.SEED0 || 1); // SEED0：最初の種（足りない回を追加で走らせる）
  for (const t of TESTS) {
    if (t.kind === 'quiz' || t.kind === 'race' || (only && !only.includes(t.id))) continue;
    const vals = [];
    for (let k = K0; k < K0 + N; k++) {
      seedRandom(k);
      const r = runTest(process.env.SKILL ? { ...t, demoSkill: +process.env.SKILL } : t, { jitter: Math.random }).result;
      if (r.pass && r.value != null) vals.push(r.value);
      console.log(t.id.padEnd(6), 'seed', k, r.pass ? 'PASS' : 'FAIL', fmtMedalValue(t, r.value), r.value, r.pass ? medalOf(t, r.value) || '-' : '', r.reasons.join(' / '));
    }
    console.log(t.id.padEnd(6), `median(${vals.length}/${N} pass)`, vals.length ? median(vals) : '-', JSON.stringify(t.medal));
  }
} else if (import.meta.url === `file://${process.argv[1]}`) {
  for (const t of TESTS) {
    if (t.kind === 'quiz' || t.kind === 'race' || (only && !only.includes(t.id))) continue;
    const r = runTest(process.env.SKILL ? { ...t, demoSkill: +process.env.SKILL } : t).result; // SKILL=0.965 などでお手本の腕前を試す（demoSkill を探す）
    console.log(t.id.padEnd(5), t.name.padEnd(14), r.pass ? 'PASS' : 'FAIL', fmtMedalValue(t, r.value), r.pass ? medalOf(t, r.value) || '-' : '', r.reasons.join(' / '), JSON.stringify(r.detail), r.stats ? JSON.stringify(r.stats) : '');
  }
}
