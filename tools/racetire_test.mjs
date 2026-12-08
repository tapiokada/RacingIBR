// レーシングタイヤ：AI がつくばを周回したときの温度・残り・ラップタイム（Sタイヤとの比較）
// usage: node tools/racetire_test.mjs [laps]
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
const LAPS = +(process.argv[2] || 6);
const CAR = process.env.CAR || '86-GR';
for (const tire of (process.env.TIRES || 'tire_s,tire_race_s,tire_race_m,tire_race_h').split(',')) {
  const car = new Vehicle(buildSpec(CAR, { ...CARS[CAR].stock, tire }, null), { auto: true, ground });
  const p = path.posAt(-30, 0); car.place(p.x, p.z, p.h, 0);
  // AI はタイヤの温度を知らないので、少し控えめなグリップで走らせる（AI_MU 倍）
  const spec = car.spec; car.spec = { ...spec, mu: spec.mu * (car.rt ? +(process.env.AI_MU || 0.95) : 1) };
  const ai = new RaceAI(car, path, 1.0, { mistakes: false });
  car.spec = spec;
  let t = 0, dist = -30, hint = -1, prevS = null, lapT = null, laps = [];
  const out = [];
  while (t < 1800 && laps.length < LAPS) {
    ai.update(dt); car.step(dt); resolveWalls(car, path.corridor); t += dt;
    const pr = path.project(car.x, car.z, hint); hint = pr.i;
    if (prevS != null) { let ds = pr.s - prevS; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) dist += ds; }
    prevS = pr.s;
    if (lapT === null && dist >= 0) lapT = t;
    if (lapT !== null && dist >= path.length * (laps.length + 1)) {
      laps.push(t - lapT); lapT = t;
      const rt = car.rt;
      out.push(`${(t - lapT + laps[laps.length - 1]).toFixed(2)}s` + (rt ? ` T[${rt.T.map((x) => x.toFixed(0)).join(',')}] life[${rt.life.map((x) => (x * 100).toFixed(0)).join(',')}]` : ''));
    }
  }
  console.log(tire); out.forEach((s, i) => console.log(`  lap${i + 1} ${s}`));
}
