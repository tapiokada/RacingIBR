// ライセンス試験の校正：お手本（上級 AI・決めた経路をなぞる運転）を試験と同じ条件で走らせ、判定の結果を出す。
// メダルの基準タイムはこの結果から決める（src/data/licenses.js）。usage: node tools/license_cal.mjs [B-03,A-09,...]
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
export function runTest(test, { skill = 0.97 } = {}) {
  const { path, g } = venue(testLayoutKey(test));
  return new DemoSim(test, path, g, { skill }).runToEnd();
}
if (import.meta.url === `file://${process.argv[1]}`) {
  for (const t of TESTS) {
    if (t.kind === 'quiz' || t.kind === 'race' || (only && !only.includes(t.id))) continue;
    const r = runTest(process.env.SKILL ? { ...t, demoSkill: +process.env.SKILL } : t).result; // SKILL=0.965 などでお手本の腕前を試す（demoSkill を探す）
    console.log(t.id.padEnd(5), t.name.padEnd(14), r.pass ? 'PASS' : 'FAIL', fmtMedalValue(t, r.value), r.pass ? medalOf(t, r.value) || '-' : '', r.reasons.join(' / '), JSON.stringify(r.detail), r.stats ? JSON.stringify(r.stats) : '');
  }
}
