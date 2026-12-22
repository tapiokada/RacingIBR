// 最大横G（定常円旋回）と制動距離の一覧：各車の純正（または指定のパーツ）。B15 の車ごとの個性の確認用
// 定常円旋回：速度を一定に保ち、ヨーレートが目標（横G÷速度）になるようハンドルを PI 制御。保てた横G の最大を二分法で探す
// usage: node tools/latg_probe.mjs [CAR,CAR...] [kmh]   環境変数 PARTS='tire=tire_high,brake=brk_pad'（純正に上書き）
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { CARS } from '../src/data/cars.js';
import { stop } from './brake_test.mjs';
const dt = 1 / 500;
function equipOf(id) {
  const e = stockEquip(id);
  for (const kv of (process.env.PARTS || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); e[k] = v === 'null' ? null : v; }
  return e;
}
function holds(spec, kmh, g) {
  const car = new Vehicle(spec, { auto: true });
  const v0 = kmh / 3.6, wT = (g * 9.81) / v0;
  car.place(0, 0, 0, v0); let I = 0, t = 0, ayS = 0, n = 0, wS = 0;
  while (t < 7) {
    const e = wT - car.w; I += e * dt; const st = Math.max(-1, Math.min(1, 1.5 * e + 2.5 * I));
    const ev = v0 - car.vu; car.input = { throttle: Math.max(0, Math.min(1, 0.3 + ev * 0.8)), brake: 0, steer: st }; car.step(dt); t += dt;
    if (t > 5) { ayS += Math.abs(car.w * car.speed) / 9.81; wS += car.w; n++; }
  }
  const w = wS / n;
  return Math.abs(w - wT) < 0.03 * wT && Math.abs(car.speed - v0) < 1.5 ? ayS / n : 0;
}
// 速度感応ステアリングの上限（steerLimit）で切れ足りずに頭打ちにならないよう、測るときだけ基準の角度を 4 倍に広げる（B15 #43。
// 以前は 140km/h でハンドルの上限が先に来て、アンダーの車ほど低く出て順番がおかしかった：AE86 0.70・R35 0.92G など全車 0.04〜0.12G 低い）
export function maxLatG(spec0, kmh = 80) {
  const spec = { ...spec0, steerRef: (spec0.steerRef || spec0.peakAngle) * 4 };
  let lo = 0.5, hi = 2.6, best = 0;
  for (let k = 0; k < 11; k++) { const m = (lo + hi) / 2, a = holds(spec, kmh, m); if (a > 0) { lo = m; best = a; } else hi = m; }
  return best;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const ids = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : Object.keys(CARS);
  const kmh = +(process.argv[3] || 80);
  for (const id of ids) {
    const eq = equipOf(id), spec = buildSpec(id, eq);
    const g = maxLatG(spec, kmh), b = stop(id, 100, { equip: eq });
    console.log(`${id.padEnd(10)} ${String(eq.tire).padEnd(13)} 横G(${kmh}km/h) ${g.toFixed(3)}G  100→0 ${b.d.toFixed(1)}m`);
  }
}
