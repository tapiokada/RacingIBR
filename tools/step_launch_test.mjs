// 切り立った段差に片側から乗り上げても、車が打ち上がらない・ひっくり返らない（道のデータに段差が残っていたときの歯止め：physics/vehicle.js の STEP_V）
// usage: node tools/step_launch_test.mjs
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
let bad = 0;
for (const H of [0.05, 0.1, 0.2, 0.3, 0.4, 0.45, 0.5, 0.8]) {
  let up = -9, roll = 0, load = 0;
  for (const kmh of [20, 60, 100]) {
    const car = new Vehicle(buildSpec('86-GR', stockEquip('86-GR')), { auto: true, ground: { refY: null, h: (x, z) => (x > z * 0.08 - 1.2 && z > 5 && z < 45 ? H : 0) } });
    car.place(0, 0, 0, kmh / 3.6, 0);
    for (let i = 0; i < 1500; i++) { car.step(1 / 500); up = Math.max(up, Number.isFinite(car.y) ? car.y - H : 99); roll = Math.max(roll, Math.abs(car.ph) * 57.3); load = Math.max(load, ...car.wheelLoads); }
  }
  const ok = up < 0.1 && roll < 40 && load < 4e4; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} 段差 ${H}m  浮き ${up.toFixed(2)}m  傾き ${roll.toFixed(0)}°  1輪の荷重 ${(load / 9807).toFixed(1)}t`);
}
console.log(bad ? `${bad} FAIL` : 'all ok'); process.exit(bad ? 1 : 0);
