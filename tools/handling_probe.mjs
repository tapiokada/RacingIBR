// 車の挙動の確認（平らな路面）：定常円旋回でハンドルを一定にしたまま、アクセルを抜く・ブレーキを踏むと後ろがどれだけ出るか
// 指標：車体のスリップ角 β の最大[deg]（大きいほど後ろが出る。15°以上はスピン扱い）。速度・横G ごと
// usage: node tools/handling_probe.mjs [carId] [license-key]   （license-key：src/data/licenses.js の CAR_DEFS のキー）
//   license-key を付けると carId は使わず、CAR_DEFS のその車（部品・chassis があればそのセッティング込み）を調べる。
//   例：node tools/handling_probe.mjs - nring → ニュル走行適性の試験車（ルーカスの E30 24時間仕様。chassis なし＝24時間仕様のセッティングのまま）
// 環境変数：ASSIST=1 でスピン防止アシスト、ABSC=0 で ABS のコーナリング制御なし（AI と同じ ABS）
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle, steerLimit } from '../src/physics/vehicle.js';
import * as LIC from '../src/data/licenses.js';
const dt = 1 / 500, D = 180 / Math.PI;
export function probe(mkSpec, { log = true } = {}) {
  const rows = [];
  for (const kmh of [100, 160, 200]) for (const g of [0.6, 0.8]) for (const ev of ['lift', 'brake', 'hold']) {
    const car = new Vehicle(mkSpec(), { auto: true, spinAssist: !!process.env.ASSIST, absCorner: process.env.ABSC !== '0' });
    const v0 = kmh / 3.6, wT = (g * 9.81) / v0;
    car.place(0, 0, 0, v0); let st = 0, t = 0, ok = true;
    // 1) 定常円旋回：ヨーレートが目標になるようにハンドル（PI）、速度はアクセルで保つ
    let I = 0;
    while (t < 6) {
      const e = wT - car.w; I += e * dt; st = Math.max(-1, Math.min(1, 1.5 * e + 2.5 * I));
      const ev2 = v0 - car.vu; car.input = { throttle: Math.max(0, Math.min(1, 0.3 + ev2 * 0.5)), brake: 0, steer: st }; car.step(dt); t += dt;
    }
    const thr = car.input.throttle, b0 = Math.atan2(car.vv, car.vu) * D, w0 = car.w;
    if (Math.abs(car.w - wT) > 0.1 * wT) ok = false; // その横Gを出せない（限界を超えている）
    // 2) ハンドルはそのまま、イベント 1.5 秒
    // 前輪の切れ角を一定に保つ（入力は速度感応の上限で割った値なので、減速で上限が増えた分だけ戻す：人もハンドルの角度を保つ）
    const d0 = st * steerLimit(car.spec, car.L, car.speed), stAt = () => Math.max(-1, Math.min(1, d0 / steerLimit(car.spec, car.L, car.speed)));
    let bmax = 0, wmax = 0; t = 0;
    while (t < 1.5) {
      const sa = stAt(); car.input = ev === 'lift' ? { throttle: 0, brake: 0, steer: sa } : ev === 'brake' ? { throttle: 0, brake: 0.35, steer: sa } : { throttle: thr, brake: 0, steer: sa };
      car.step(dt); t += dt; const b = Math.atan2(car.vv, Math.max(1, car.vu)) * D; if (Math.abs(b) > Math.abs(bmax)) bmax = b; wmax = Math.max(wmax, car.w / (w0 || 1));
    }
    rows.push({ kmh, g, ev, ok, b0: +b0.toFixed(2), bmax: +Math.abs(bmax).toFixed(1), yaw: +wmax.toFixed(2) });
  }
  if (log) for (const r of rows) console.log(`${r.kmh}km/h ${r.g}G ${r.ev.padEnd(5)} ${r.ok ? '  ' : '限界'} β定常 ${String(r.b0).padStart(5)}° → 最大 ${String(r.bmax).padStart(5)}°  ヨー ×${r.yaw}${r.bmax > 15 ? '  スピン' : ''}`);
  return rows;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const key = process.argv[3];
  const { carDef, licenseChassis } = LIC; const def = key ? carDef(key) : { carId: process.argv[2] || '86-GR', equipped: stockEquip(process.argv[2] || '86-GR') };
  probe(() => { const s = buildSpec(def.carId, def.equipped, null); return key ? licenseChassis(s, def.chassis) : s; });
}
