// 新環状 → C1 の切り替えの確認：本線（1号羽田線 上り・6号向島線 上り）を 80km/h の自動走行で走り、連絡路から C1 外回り・内回りへ入る。
// FREE RUN と同じ条件（連絡路の終わりの区間に入ったら、暗転 0.3 秒の間も走り続けてから、その時の位置と速度で C1 のネットへ置き直す）で、
// 置き直しの前後で路面の高さ・速度が飛ばないこと、そのあと C1 の本線を走り続けられること（壁・宙に浮く・自動リセットなし）を確認する。
// usage: node tools/c1_link_test.mjs
import { SHINKAN, shinkanNet, c1Net, CIRCUITS, CircuitGround, circuitCorridor, LanePath, C1_LINK_LEN } from '../src/physics/circuit.js';
import { resolveWalls } from '../src/physics/track.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { CARS } from '../src/data/cars.js';
let fail = 0;
const ok = (c, m) => { if (!c) fail++; console.log(c ? 'ok' : 'NG', m); };
const V = 80 / 3.6, dt = 1 / 120, FADE = 0.3;
const carId = process.env.CAR || 'R34-GTR';
const skNet = shinkanNet(), skGround = new CircuitGround(skNet), skCorr = circuitCorridor(skNet);
const laneAt = (net, ground, car) => { const q = ground.nearest(car.x, car.z, car.y); if (!q) return null; const C = net.lanes[net.laneOf[q.i]]; return { C, s: q.s, lane: C.lane || C.id }; };

for (const [main, ramp] of [['CCW', 'UO'], ['CCW', 'UI'], ['CW', 'EO'], ['CW', 'EI']]) {
  const M = SHINKAN[main], R = SHINKAN[ramp], side = R.to;
  const car = new Vehicle(buildSpec(carId, CARS[carId].stock), { auto: true, ground: skGround });
  // 本線の終わりの 600m 手前から 80km/h で
  const s0 = M.length - 600, i0 = M.s.findIndex((v) => v >= s0);
  car.place(M.x[i0], M.z[i0], Math.atan2(M.tx[i0], M.tz[i0]), V, M.y[i0]);
  let path = new LanePath(M, skCorr), ai = new RaceAI(car, path, 0.9, { vmax: V, mistakes: false, margin: 1.2 }), onRamp = false;
  let t = 0, walls = 0, maxAir = 0, phase = 'sk', fadeT = 0, info = '', vmin = 1e9, vmax = 0;
  // 新環状の本線 → 連絡路
  while (t < 120) {
    if (!onRamp && path.project(car.x, car.z, -1).s > M.length - 15) { path = new LanePath(R, skCorr); ai = new RaceAI(car, path, 0.9, { vmax: V, mistakes: false, margin: 1.2 }); onRamp = true; }
    ai.update(dt); car.step(dt); if (resolveWalls(car, skCorr) > 0) walls++; t += dt;
    maxAir = Math.max(maxAir, car.air);
    if (phase === 'sk') {
      const w = laneAt(skNet, skGround, car);
      if (w && w.lane === `sk${ramp}` && w.s > w.C.length - C1_LINK_LEN + 30) { phase = 'fade'; fadeT = FADE; info = `切替 s=${w.s.toFixed(0)}/${w.C.length.toFixed(0)}`; }
    } else if ((fadeT -= dt) <= 0) break;
  }
  ok(phase === 'fade', `${main}→${ramp}: 連絡路の終わりの区間に着いた（${t.toFixed(1)}s ${info}）`);
  const vBefore = car.speed, yBefore = car.y, gBefore = (skGround.refY = car.y, skGround.h(car.x, car.z));
  skGround.refY = null;
  // C1 のネットへ置き直す（FREE RUN の切り替えと同じ：位置・向き・高さ・速度をそのまま）
  const net = c1Net(side), ground = new CircuitGround(net), corr = circuitCorridor(net);
  const car2 = new Vehicle(buildSpec(carId, CARS[carId].stock), { auto: true, ground });
  car2.place(car.x, car.z, car.h, Math.max(40 / 3.6, car.speed), car.y);
  const w0 = laneAt(net, ground, car2);
  ok(w0 && w0.lane === `sk${ramp}`, `${ramp}: 切り替え直後は C1 側の連絡路（${w0 && w0.C.id}）の上`);
  ok(Math.abs(car2.gy - gBefore) < 0.05 && Math.abs(car2.y - yBefore) < 0.1, `${ramp}: 路面の高さ 前 ${gBefore.toFixed(2)} 後 ${car2.gy.toFixed(2)}（車 ${yBefore.toFixed(2)}→${car2.y.toFixed(2)}）`);
  ok(Math.abs(car2.speed - vBefore) < 0.5, `${ramp}: 速度 前 ${(vBefore * 3.6).toFixed(0)} 後 ${(car2.speed * 3.6).toFixed(0)} km/h`);
  // C1 側：連絡路の残り → C1 本線を 40 秒
  const C1 = CIRCUITS[side], tail = w0.C;
  path = new LanePath(tail, corr); ai = new RaceAI(car2, path, 0.9, { vmax: V, mistakes: false, margin: 1.2 });
  let onMain = false, t2 = 0, walls2 = 0, air2 = 0, jump = 0, prevY = car2.y, lastLane = '';
  while (t2 < 40) {
    if (!onMain && path.project(car2.x, car2.z, -1).s > tail.length - 15) {
      const pr = new LanePath(C1, corr); path = pr; ai = new RaceAI(car2, pr, 0.9, { vmax: V, mistakes: false, margin: 1.2 }); onMain = true;
    }
    if (onMain && path.project(car2.x, car2.z, -1).s > C1.length - 40) break; // C1 の周回の終わり（スタートライン）まで来た
    ai.update(dt); car2.step(dt); if (resolveWalls(car2, corr) > 0) walls2++; t2 += dt;
    air2 = Math.max(air2, car2.air); jump = Math.max(jump, Math.abs(car2.y - prevY)); prevY = car2.y;
    vmin = Math.min(vmin, car2.speed); vmax = Math.max(vmax, car2.speed);
    const w = laneAt(net, ground, car2); if (w) lastLane = w.lane;
  }
  const fin = laneAt(net, ground, car2);
  ok(lastLane === side && fin, `${ramp}: ${t2.toFixed(0)} 秒後は ${side} の本線（${lastLane} s=${fin ? fin.s.toFixed(0) : '-'}）`);
  ok(walls + walls2 < 30 && maxAir < 0.3 && air2 < 0.3 && jump < 0.2 && Number.isFinite(car2.speed),
    `${ramp}: 壁 新環状${walls}/C1 ${walls2}  宙 最大 ${Math.max(maxAir, air2).toFixed(2)}s  1ステップの高さの変化 最大 ${jump.toFixed(3)}m  速度 ${(vmin * 3.6).toFixed(0)}〜${(vmax * 3.6).toFixed(0)} km/h`);
}
console.log(fail ? `NG ${fail}` : 'all ok');
process.exit(fail ? 1 : 0);
