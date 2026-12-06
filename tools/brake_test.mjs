// 制動距離（平坦・乾燥路・フルブレーキ・ABS）：100→0km/h と 60→0km/h、各車の標準装備。実車の測定値との比較用
// usage: node tools/brake_test.mjs [CAR,CAR...]   環境変数 ABS=0〜10（既定10）
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { CARS } from '../src/data/cars.js';
const dt = 1 / 500, abs = Number(process.env.ABS ?? 10);
const ids = process.argv[2] ? process.argv[2].split(',') : Object.keys(CARS);
export function stop(id, kmh, opts = {}) {
  const spec = buildSpec(id, opts.equip || stockEquip(id));
  const car = new Vehicle(spec, { auto: true, abs });
  car.place(0, 0, 0, kmh / 3.6);
  for (let t = 0; t < 0.6; t += dt) { car.input = { throttle: 0, brake: 0, steer: 0 }; car.step(dt); } // 姿勢を落ち着かせる（惰性）
  car.place(0, 0, 0, kmh / 3.6);
  for (let t = 0; t < 1.5; t += dt) { car.input = { throttle: 0.0, brake: 0, steer: 0 }; car.step(dt); if (Math.abs(car.vu * 3.6 - kmh) > 0.3) { car.vu = kmh / 3.6; } }
  const x0 = car.x, z0 = car.z; let t = 0, peak = 0, v0 = car.speed;
  while (car.speed > 0.3 && t < 20) { const v = car.speed; car.input = { throttle: 0, brake: 1, steer: 0 }; car.step(dt); t += dt; peak = Math.max(peak, (v - car.speed) / dt / 9.81); }
  return { d: Math.hypot(car.x - x0, car.z - z0), t, g: (v0 * v0) / (2 * 9.81 * Math.hypot(car.x - x0, car.z - z0)), peak };
}
// コーナリング中（100km/h・横 0.5G 前後）にフルブレーキ：車体のスリップ角の最大[deg]（スピンしないこと。ABS・EBD の確認）
export function trail(id, kmh = 100, steer = 0.25) {
  const car = new Vehicle(buildSpec(id, stockEquip(id)), { auto: true, abs });
  car.place(0, 0, 0, kmh / 3.6);
  for (let t = 0; t < 2; t += dt) { car.input = { throttle: 0.35, brake: 0, steer }; car.step(dt); }
  let beta = 0, t = 0, ay = Math.abs(car.vu * car.w) / 9.81;
  while (car.speed > 3 && t < 10) { car.input = { throttle: 0, brake: 1, steer }; car.step(dt); t += dt; if (car.speed > 30 / 3.6) beta = Math.max(beta, Math.abs(Math.atan2(car.vv, Math.max(Math.abs(car.vu), 1))) * 57.3); }
  return { beta, ay };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  for (const id of ids) {
    const a = stop(id, 100), b = stop(id, 60);
    const s = buildSpec(id, stockEquip(id));
    const c = trail(id);
    console.log(`${id.padEnd(9)} 100→0 ${a.d.toFixed(1)}m (${a.t.toFixed(2)}s 平均 ${a.g.toFixed(2)}G)  60→0 ${b.d.toFixed(1)}m  旋回中(${c.ay.toFixed(2)}G)のフルブレーキ 最大スリップ角 ${c.beta.toFixed(1)}°`);
  }
}
