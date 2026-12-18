// カルマのチューン（data/tune86.js）1回あたりの効き：レース仕様の 86 のラップの比
// usage: node tools/tune86_cal.mjs   （LAYOUTS=tsukuba_2000,suzuka_gp,fuji_gp  STEPS='[{"power":1}]'  LEVEL=mid|pro|super  SK=0.97）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { CARS } from '../src/data/cars.js';
import { RACE_KIT } from '../src/data/racekit.js';
import { applyTune86 } from '../src/data/tune86.js';
const dt = 1 / 500;
const keys = (process.env.LAYOUTS || 'tsukuba_2000,suzuka_gp,fuji_gp').split(',');
const EQ = { ...CARS['86-GR'].stock, tire: 'tire_race_m', transmission: 'tm_full', lightweight: 'lw_3', wheel: 'wh_forged', tirewidth: 'tw_20', engtune: 'et_1', ...RACE_KIT };
function lap(L, t) {
  const path = getCoursePath(L), g = new CircuitGround(CIRCUITS[L.course.circuit]);
  const car = new Vehicle(applyTune86(buildSpec('86-GR', EQ, null), t), { auto: true, ground: g });
  const p = path.posAt(-150, 0); car.place(p.x, p.z, p.h, 0);
  const LV = process.env.LEVEL || 'mid'; // LEVEL=mid|pro|super（super はライセンスのお手本と同じ ultraAny）
  const ai = new RaceAI(car, path, +(process.env.SK || 0.97), { mistakes: false, level: LV, ultraAny: LV === 'super' });
  let tt = 0, dist = -150, hint = -1, prevS = null, t1 = null;
  while (tt < 900) {
    ai.update(dt); car.step(dt); resolveWalls(car, path.corridor); tt += dt;
    const pr = path.project(car.x, car.z, hint); hint = pr.i;
    if (prevS != null) { let ds = pr.s - prevS; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) dist += ds; }
    prevS = pr.s;
    if (t1 === null && dist >= path.length) t1 = tt;
    if (t1 !== null && dist >= 2 * path.length) return tt - t1;
  }
  return null;
}
for (const key of keys) {
  const L = LAYOUTS.find((x) => x.key === key);
  const b = lap(L, null);
  const row = [key, b?.toFixed(2)];
  for (const t of (process.env.STEPS ? JSON.parse(process.env.STEPS) : [{ power: 1 }, { corner: 1 }, { stable: 1 }, { power: 5 }, { corner: 5 }, { stable: 5 }])) { const x = lap(L, t); row.push(`${JSON.stringify(t)} ${x?.toFixed(2)} ${(x / b).toFixed(3)}`); }
  console.log(row.join('  '));
}
