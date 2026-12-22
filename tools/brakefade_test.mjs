// ブレーキの温度とフェード（B15）：平らな直線で「全開で V1 まで加速 → フルブレーキで V0 まで」を N 回くり返し、各回の制動距離とローターの温度
// （1回目と最後の回の差がフェード）。usage: node tools/brakefade_test.mjs [CAR] [brk_stock,brk_pad,...]   環境変数 N=10 V1=160 V0=50 TIRE=tire_high
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
const dt = 1 / 500, id = process.argv[2] || '86-GR';
const parts = (process.argv[3] || 'brk_stock,brk_pad,brk_big,brk_full').split(',');
const N = +(process.env.N || 10), V1 = +(process.env.V1 || 160) / 3.6, V0 = +(process.env.V0 || 50) / 3.6;
export function fadeRun(spec, n = N) {
  const car = new Vehicle(spec, { auto: true });
  car.place(0, 0, 0, V0);
  const out = [];
  for (let k = 0; k < n; k++) {
    let t = 0;
    while (car.speed < V1 && t < 60) { car.input = { throttle: 1, brake: 0, steer: 0 }; car.step(dt); t += dt; car.vv = 0; car.w = 0; }
    const x0 = car.x, z0 = car.z, T0 = car.brakeT; let padMin = 1;
    while (car.speed > V0) { car.input = { throttle: 0, brake: 1, steer: 0 }; car.step(dt); padMin = Math.min(padMin, car.padK); car.vv = 0; car.w = 0; }
    out.push({ d: Math.hypot(car.x - x0, car.z - z0), T0, T1: car.brakeT, pad: padMin });
  }
  return out;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  for (const b of parts) {
    const eq = { ...stockEquip(id), brake: b }; if (process.env.TIRE) eq.tire = process.env.TIRE;
    const r = fadeRun(buildSpec(id, eq));
    console.log(`${id} ${b.padEnd(9)} ${(V1 * 3.6).toFixed(0)}→${(V0 * 3.6).toFixed(0)}km/h ×${N}: ` + r.map((x) => x.d.toFixed(1)).join(' ') + ` m  温度 ${r[0].T0.toFixed(0)}→${Math.max(...r.map((x) => x.T1)).toFixed(0)}°C  パッドの効き 最低 ${(Math.min(...r.map((x) => x.pad)) * 100).toFixed(0)}%`);
  }
}
