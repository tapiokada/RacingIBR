// ECU・エンジンチューン：AI がサーキットを1周したときのラップタイム・燃料消費・最高出力の比較
// usage: CAR=R34-GTR KEY=tsukuba_2000 node tools/ecu_test.mjs
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { CARS } from '../src/data/cars.js';
const dt = 1 / 500;
const KEY = process.env.KEY || 'tsukuba_2000';
const L = LAYOUTS.find((l) => l.key === KEY);
const path = getCoursePath(L);
const ground = new CircuitGround(CIRCUITS[L.course.circuit]);
const CAR = process.env.CAR || '86-GR';
const CONFS = [
  ['純正', {}, null],
  ['ROMチューン', { ecu: 'ecu_rom' }, null],
  ['サブコン', { ecu: 'ecu_sub' }, null],
  ['フルコン', { ecu: 'ecu_full' }, null],
  ['フルチューン（ECUなし）', { engtune: 'et_3' }, null],
  ['フルチューン＋フルコン', { engtune: 'et_3', ecu: 'ecu_full' }, null],
  ['同 空燃比13.5', { engtune: 'et_3', ecu: 'ecu_full' }, { ecuAfr: 13.5 }],
];
for (const [name, eq, setup] of CONFS) {
  const spec = buildSpec(CAR, { ...CARS[CAR].stock, tire: 'tire_s', ...eq }, setup);
  const car = new Vehicle(spec, { auto: true, ground, fuel: { liters: 60 } });
  const p = path.posAt(-30, 0); car.place(p.x, p.z, p.h, 0);
  const ai = new RaceAI(car, path, 1.0, { mistakes: false });
  let t = 0, dist = -30, hint = -1, prevS = null, lapT = null, laps = [], fuel0 = null, vmax = 0, rmax = 0;
  while (t < 600 && laps.length < 2) {
    ai.update(dt); car.step(dt); resolveWalls(car, path.corridor); t += dt;
    const pr = path.project(car.x, car.z, hint); hint = pr.i;
    if (prevS != null) { let ds = pr.s - prevS; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) dist += ds; }
    prevS = pr.s;
    if (lapT === null && dist >= 0) { lapT = t; fuel0 = car.fuel.liters; }
    if (lapT !== null) { vmax = Math.max(vmax, car.vu * 3.6); rmax = Math.max(rmax, car.rpm); }
    if (lapT !== null && dist >= path.length * (laps.length + 1)) { laps.push(t - lapT); lapT = t; }
  }
  const used = fuel0 - car.fuel.liters;
  console.log(`${name.padEnd(16, '　')} ${spec.maxPowerPS.toFixed(0)}PS/${spec.maxPowerRpm} レブ${spec.redline}  lap ${laps.map((x) => x.toFixed(2)).join(' / ')}s  最高${vmax.toFixed(0)}km/h ${rmax.toFixed(0)}rpm  燃料 ${(used / laps.length).toFixed(2)}L/周`);
}
