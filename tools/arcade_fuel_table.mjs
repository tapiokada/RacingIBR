// ARCADE の「燃料 ON」の積み込み（X周分）の見積もりに使う、車種ごとの 1km あたりの燃料（純正の車・中級 AI の走り）を測る。
// つくばと鈴鹿の 2〜3周目の平均（1周目はスタートの分だけ多いので除く）。出力を src/data/arcade.js の FUEL_KM に貼る
// usage: node tools/arcade_fuel_table.mjs   （CARS=86-GR,SWIFT-S）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { CARS } from '../src/data/cars.js';
import { LapTracker } from '../src/modes/common.js';
const ids = process.env.CARS ? process.env.CARS.split(',') : Object.keys(CARS);
const venues = ['tsukuba_2000', 'suzuka_gp'].map((KEY) => { const L = LAYOUTS.find((l) => l.key === KEY); return { path: getCoursePath(L), ground: new CircuitGround(CIRCUITS[L.course.circuit]) }; });
export function measureLkm(sp, { path, ground }, tank = 60) {
  const car = new Vehicle(sp, { auto: true, ground, fuel: { liters: tank, tank } }); car.fuelRate = 1;
  const p = path.posAt(-30, 0); car.place(p.x, p.z, p.h, 0);
  const ai = new RaceAI(car, path, 0.9, {});
  const tr = new LapTracker(path, -30); tr.start(0);
  let t = 0, f1 = null, k = 0; const dt = 1 / 480;
  while (tr.lap < 3 && t < 900) { if (k++ % 8 === 0) ai.update(dt * 8); car.step(dt); resolveWalls(car, path.corridor); t += dt; const ev = tr.update(car, t); if (ev && ev.type === 'lap' && tr.lap === 1) f1 = car.fuel.liters; }
  return (f1 - car.fuel.liters) / 2 / path.length * 1000;
}
const out = {};
for (const id of ids) {
  const sp = buildSpec(id, CARS[id].stock, null);
  const v = venues.map((V) => measureLkm(sp, V));
  out[id] = Math.round((v[0] + v[1]) / 2 * 1000) / 1000;
  console.error(id, sp.maxPowerPS.toFixed(0), v.map((x) => x.toFixed(3)).join(' '));
}
console.log(JSON.stringify(out));
