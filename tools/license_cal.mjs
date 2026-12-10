// ライセンス試験の校正：お手本（上級 AI・決めた経路をなぞる運転）を試験と同じ条件で走らせ、判定の結果を出す。
// メダルの基準タイムはこの結果から決める（src/data/licenses.js）。usage: node tools/license_cal.mjs [B-03,A-09,...]
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { CARS } from '../src/data/cars.js';
import { TESTS, LICENSE_CAR, LICENSE_LAYOUT, medalOf, fmtMedalValue } from '../src/data/licenses.js';
import { LicenseRun, makeDemoDriver } from '../src/license/engine.js';
const L = LAYOUTS.find((l) => l.key === LICENSE_LAYOUT), path = getCoursePath(L), g = new CircuitGround(CIRCUITS.tsukuba);
const only = process.argv[2] ? process.argv[2].split(',') : null;
const mkCar = () => new Vehicle(buildSpec(LICENSE_CAR, { ...CARS[LICENSE_CAR].stock }, null), { auto: true, ground: g });
export function runTest(test, { skill = 0.97, log = false } = {}) {
  const run = new LicenseRun(test, path), lay = run.layout();
  const car = mkCar(); car.place(lay.x, lay.z, lay.h, lay.v);
  const drv = makeDemoDriver(test, path, car, skill);
  const others = lay.others.map((o) => {
    const c = mkCar(); const p = path.posAt(o.s, o.lat); c.place(p.x, p.z, o.h != null ? p.h + o.h : p.h, o.type === 'ai' ? o.v / 3.6 : 0);
    const ai = o.type === 'ai' ? new RaceAI(c, path, o.skill, { level: o.level, mistakes: false, vmax: o.vmax / 3.6 }) : null;
    return { car: c, ai, sAbs: o.s, role: o.role };
  });
  const dt = 1 / 500, N = 8; let k = 0, wall = false, contact = false;
  while (!run.done) {
    if (k % N === 0) {
      for (const o of others) { run.trackOther(o); if (o.ai) o.ai.update(N * dt, [car, ...others.filter((x) => x !== o).map((x) => x.car)]); else o.car.input = { throttle: 0, brake: 1, steer: 0 }; }
      drv.update(N * dt, others.map((o) => o.car));
      if (k > 0) run.step(N * dt, car, { others, contact, wall });
      wall = false; contact = false;
    }
    k++;
    car.step(dt); if (resolveWalls(car, path.corridor) > 0) wall = true;
    for (const o of others) { o.car.step(dt); resolveWalls(o.car, path.corridor); if (Math.abs(o.car.x - car.x) < 8 && Math.abs(o.car.z - car.z) < 8 && collideCars(car, o.car) > 0) contact = true; }
    for (let a = 0; a < others.length; a++) for (let b = a + 1; b < others.length; b++) { const A = others[a].car, B = others[b].car; if (Math.abs(A.x - B.x) < 8 && Math.abs(A.z - B.z) < 8) collideCars(A, B); }
  }
  return run;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  for (const t of TESTS) {
    if (t.kind === 'quiz' || (only && !only.includes(t.id))) continue;
    const r = runTest(t).result;
    console.log(t.id.padEnd(5), t.name.padEnd(14), r.pass ? 'PASS' : 'FAIL', fmtMedalValue(t, r.value), r.pass ? medalOf(t, r.value) || '-' : '', r.reasons.join(' / '), JSON.stringify(r.detail), r.stats ? JSON.stringify(r.stats) : '');
  }
}
