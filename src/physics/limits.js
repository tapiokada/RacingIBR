// 車の限界（AI の目標速度の元）：その車の物理モデル（Vehicle）を実際に走らせて測る
//  ・横：一定の速さを保ちながらハンドルをゆっくり切り増し、出せた最大の横加速度（ヨーレート×速さ）を 3 つの速さで測る
//        → a_lat(v) = a0 + c·v²（c：ダウンフォースの分）
//  ・縦：まっすぐ走ってブレーキを踏み切り（ABS が効く）、速さごとの減速度を測る（空気抵抗の分も入る）
//        → a_brk(v) = b0 + d·v²
// AI のハンドルの切れ角の制限（steerLimit）も入った「AI が実際に出せる限界」。諸元ごとにキャッシュする（1台 数十 ms）
import { Vehicle } from './vehicle.js';

const DT = 1 / 250;
const cache = new Map();

// 諸元の指紋（同じ車・同じパーツ・同じセッティングなら同じ）
function keyOf(s) {
  const t = s.trans || {};
  return [s.mass, s.mu, s.muX, s.brakeTorque, s.brakeBias, s.clF, s.clR, s.cd, s.area, s.frontWeight, s.wheelbase, s.steerLock, s.peakAngle, s.steerRef, s.maxPowerPS, s.tireRadius, s.cgHeight, s.rollFront, t.id, s.susp ? JSON.stringify(s.susp) : '', s.tire?.race || ''].join('|');
}

// 速さ v を保ってハンドルを 0 → いっぱいまで（3 秒）切り増したときの最大の横加速度 [m/s²]
function latAt(spec, v) {
  let best = 0;
  for (const dir of [1, -1]) {
    const car = new Vehicle(spec, { auto: true });
    car.place(0, 0, 0, v);
    if (car.rt) { car.rt.T.fill(car.rt.c.lo + 5); car.rt.update(); } // レーシングタイヤは温まっているとして
    const T = 3.0, W = Math.round(0.3 / DT), buf = new Float64Array(W); // 0.3 秒の平均（ハンドルを切った瞬間のヨーの行き過ぎを数えない）
    let k = 0, sum = 0, okN = 0, px = car.x, pz = car.z, pPsi = null;
    for (let t = 0; t < T; t += DT) {
      const e = v - car.speed;
      car.input = { throttle: Math.max(0, Math.min(1, 0.25 + e * 0.6)), brake: e < -1.5 ? Math.min(0.3, -e * 0.1) : 0, steer: dir * Math.min(1, t / T) };
      car.step(DT);
      const beta = Math.atan2(car.vv, Math.max(Math.abs(car.vu), 1));
      if (Math.abs(beta) > 0.2) break; // スピンしかけた
      // 横加速度＝速さ×進む向き（速度ベクトルの向き）の変化率（ヨーレート×速さだと、滑り始めて車の向きだけ回ると大きく出る）
      const vx = (car.x - px) / DT, vz = (car.z - pz) / DT, psi = Math.atan2(vx, vz); px = car.x; pz = car.z;
      let dpsi = pPsi == null ? 0 : psi - pPsi; pPsi = psi; dpsi = Math.atan2(Math.sin(dpsi), Math.cos(dpsi));
      const ay = Math.abs(dpsi / DT) * Math.hypot(vx, vz), ok = Math.abs(car.speed - v) < 0.06 * v + 0.5;
      sum += ay - buf[k % W]; buf[k % W] = ay; k++;
      okN = ok ? okN + 1 : 0;
      if (k >= W && okN >= W) best = Math.max(best, sum / W);
    }
  }
  return best;
}

// 直線でブレーキを踏み切ったときの、速さごとの減速度（v0 から 8m/s まで）。戻り値 [[v, a], …]
function brakeCurve(spec, v0) {
  const car = new Vehicle(spec, { auto: true });
  car.place(0, 0, 0, v0);
  if (car.rt) { car.rt.T.fill(car.rt.c.lo + 5); car.rt.update(); }
  const pts = [];
  let pv = car.speed, acc = 0, n = 0;
  for (let t = 0; t < 12 && car.speed > 8; t += DT) {
    car.input = { throttle: 0, brake: 1, steer: 0 };
    car.step(DT);
    acc += (pv - car.speed) / DT; n++; pv = car.speed;
    if (n >= 25) { pts.push([car.speed, acc / n]); acc = 0; n = 0; }
  }
  return pts;
}

// 最小二乗で y = a + b·x²
function fitSq(pts) {
  let s1 = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const [x, y] of pts) { const X = x * x; s1++; sx += X; sy += y; sxx += X * X; sxy += X * y; }
  const D = s1 * sxx - sx * sx;
  if (Math.abs(D) < 1e-9) return [sy / Math.max(1, s1), 0];
  const b = (s1 * sxy - sx * sy) / D;
  return [(sy - b * sx) / s1, Math.max(0, b)];
}

export function carLimits(spec) {
  const key = keyOf(spec);
  let L = cache.get(key);
  if (L) return L;
  const vs = [14, 28, 42];
  const lat = vs.map((v) => [v, latAt(spec, v)]);
  const [a0, c] = fitSq(lat);
  const brk = brakeCurve(spec, 55);
  const [b0, d] = fitSq(brk);
  L = { a0, c, b0, d, lat, aLat: (v) => a0 + c * v * v, aBrk: (v) => b0 + d * v * v };
  cache.set(key, L);
  return L;
}
