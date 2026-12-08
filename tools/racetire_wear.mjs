// レーシングタイヤの持ち：AI がつくばを走り、温まった後（2周目以降）の1周あたりの減りから、
// いちばん減る輪が残り30%を切るまでの距離を見積もる（車種・コンパウンド別）
// usage: node tools/racetire_wear.mjs   （CARS=86-GR,R34-GTR TIRES=tire_race_s KEY=tsukuba_2000 LAPS=4）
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
const LAPS = +(process.env.LAPS || 4);
const CARLIST = (process.env.CARS || '86-GR,R34-GTR,GT3-997,80-Supra').split(',');
const TIRES = (process.env.TIRES || 'tire_race_s,tire_race_m,tire_race_h').split(',');
const EXTRA = process.env.EQUIP ? JSON.parse(process.env.EQUIP) : {};
for (const CAR of CARLIST) {
  for (const tire of TIRES) {
    const spec0 = buildSpec(CAR, { ...CARS[CAR].stock, ...EXTRA, tire }, null);
    const car = new Vehicle(spec0, { auto: true, ground });
    const p = path.posAt(-30, 0); car.place(p.x, p.z, p.h, 0);
    car.spec = { ...spec0, mu: spec0.mu * 0.95 }; // AI はタイヤの温度を知らないので少し控えめに
    const ai = new RaceAI(car, path, 1.0, { mistakes: false });
    car.spec = spec0;
    let t = 0, dist = -30, hint = -1, prevS = null, lapT = null;
    const laps = [], lifeAt = [];
    while (t < 1800 && laps.length < LAPS) {
      ai.update(dt); car.step(dt); resolveWalls(car, path.corridor); t += dt;
      const pr = path.project(car.x, car.z, hint); hint = pr.i;
      if (prevS != null) { let ds = pr.s - prevS; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) dist += ds; }
      prevS = pr.s;
      if (lapT === null && dist >= 0) { lapT = t; lifeAt.push([...car.rt.life]); }
      if (lapT !== null && dist >= path.length * (laps.length + 1)) { laps.push(t - lapT); lapT = t; lifeAt.push([...car.rt.life]); }
    }
    // 2周目以降の1周あたりの減り（いちばん減る輪）
    const n = lifeAt.length - 1;
    const per = [0, 1, 2, 3].map((i) => (lifeAt[1][i] - lifeAt[n][i]) / Math.max(1, n - 1));
    const w = per.indexOf(Math.max(...per));
    const lapsTo30 = (lifeAt[1][w] - 0.3) / per[w] + 1;
    const km = (lapsTo30 * path.length) / 1000;
    console.log(`${CAR.padEnd(9)} ${String(spec0.maxPowerPS.toFixed(0)).padStart(4)}PS ${String(spec0.mass.toFixed(0)).padStart(4)}kg ${tire.padEnd(12)} lap ${laps.slice(1).map((x) => x.toFixed(2)).join('/')}  1周の減り ${(per[w] * 100).toFixed(2)}%（${['前左', '前右', '後左', '後右'][w]}）  30%まで 約${lapsTo30.toFixed(0)}周・${km.toFixed(0)}km  T[${car.rt.T.map((x) => x.toFixed(0)).join(',')}]`);
  }
}
