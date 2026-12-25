// 首都高を流しているライバルが、止まった車（プレイヤー）の後ろで詰まらずに抜けるか（C1・新環状）
//   node tools/hwy_cruise_test.mjs        … 止まった車の横の位置（左の車線・右の車線・真ん中・車線の境目寄り）× 場所 × ライバル 3 台
//   VERBOSE=1：1 台ごとの結果　TRK=0：コースを絞る　QUICK=1：場所を 1 つだけ　OLD=1：前の設定（止まった車を抜けない）
// 1 台の合格：40 秒以内に止まった車を抜け、強い接触（速さの変化 2m/s 超）・壁の接触が無い。全体：抜けない車が 0 台で、合格が 95% 以上
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';
import { RaceAI, laneLat } from '../src/ai.js';
import { lanePose, LanePath, SHINKAN, shinkanNet, CircuitGround, circuitCorridor } from '../src/physics/circuit.js';
import { C1_OUTER_RIVALS, C1_INNER_RIVALS, SHINKAN_RIVALS } from '../src/data/rivals.js';
import * as RB from '../src/modes/rivalbattle.js';

const net = shinkanNet(), corr = circuitCorridor(net), ground = new CircuitGround(net);
const c1 = (key, rivals) => { const path = getCoursePath(LAYOUTS.find((l) => l.key === key)); return { name: key, path, corr: path.corridor, ground: null, rivals }; };
const TR = [c1('c1_outer', C1_OUTER_RIVALS), c1('c1_inner', C1_INNER_RIVALS), { name: 'shinkan_cw', path: new LanePath(SHINKAN.CW, corr), corr, ground, rivals: SHINKAN_RIVALS }];
const mk = (T, r) => new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ...(T.ground ? { ground: T.ground } : {}) });
const put = (T, c, s, lat, v) => { const p = lanePose(T.path.C, s); c.place(p.x + Math.cos(p.h) * -lat, p.z - Math.sin(p.h) * -lat, p.h, v, p.y); };
const TK = process.env.TRK?.split(',').map(Number);
const FR = 1 / 60, SUB = 8;
let bad = 0, n = 0; const all = [];
for (const T of TR.filter((_, i) => !TK || TK.includes(i))) for (const [li, lat] of [-1.625, 1.625, 0, -0.8, 0.8].entries()) for (let q = 0; q < (process.env.QUICK ? 1 : 4); q++) {
  const L = T.path.length, s0 = (T.path.open ? 3000 : 0) + (((li * 4 + q + 1) * 0.6180339887) % 1) * (L - 6000);
  const P = mk(T, T.rivals[0]); put(T, P, s0, lat, 0); P.input = { throttle: 0, brake: 1, steer: 0 };
  const E = [0, 1, 2].map((k) => { const r = T.rivals[(q + k + 1) % T.rivals.length], laneK = (q + k + li) % 2, car = mk(T, r), cruise = (70 + ((k * 11 + q * 7) % 25)) / 3.6;
    const i = T.path.project(lanePose(T.path.C, s0 - 150 - k * 22).x, lanePose(T.path.C, s0 - 150 - k * 22).z, -1).i; put(T, car, s0 - 150 - k * 22, laneLat(T.path.hw[i], laneK), cruise);
    const ai = new RaceAI(car, T.path, r.skill, { margin: r.margin, vmax: cruise, level: 'mid' }); if (!process.env.OLD) RB.setCruise(ai, true, r); ai.laneK = laneK; return { car, ai, laneK, cruise, rival: r, track: T.path, t: null, hit: 0, wall: 0, h: -1 }; });
  for (let f = 0; f < 60 * 60 && E.some((e) => e.t == null); f++) {
    for (const e of E) { e.ai.update(FR, [P, ...E.filter((x) => x !== e).map((x) => x.car)]); }
    for (let k = 0; k < SUB; k++) {
      for (const e of E) { const v = e.car.speed; e.car.step(FR / SUB); if (resolveWalls(e.car, T.corr) > 0 && v > 2) e.wall++; if (Math.hypot(e.car.x - P.x, e.car.z - P.z) < 8) e.hit = Math.max(e.hit, collideCars(e.car, P) / 1300); }
      for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) if (Math.hypot(E[a].car.x - E[b].car.x, E[a].car.z - E[b].car.z) < 8) { const h = collideCars(E[a].car, E[b].car) / 1300; E[a].hit = Math.max(E[a].hit, h); }
    }
    for (const e of E) { const pr = T.path.project(e.car.x, e.car.z, e.h); e.h = pr.i; let d = pr.s - s0; if (!T.path.open) { if (d > L / 2) d -= L; if (d < -L / 2) d += L; } if (e.t == null && d > 8) e.t = f * FR; }
  }
  for (const e of E) { n++; const ok = e.t != null && e.t < 40 && e.hit <= 2 && !e.wall; if (!ok) bad++; all.push(e.t ?? 99); if (!ok || process.env.VERBOSE) console.log(ok ? 'OK' : 'NG', T.name, `止まった車の横 ${lat}m`, `${s0.toFixed(0)}m`, e.rival.id, `車線 ${e.laneK}`, e.t == null ? '抜けない' : `${e.t.toFixed(1)}s`, `接触 ${e.hit.toFixed(1)}`, `壁 ${e.wall}`); }
}
all.sort((a, b) => a - b);
console.log(`${n - bad}/${n} 台が合格　抜けない ${all.filter((x) => x === 99).length} 台　時間の中央値 ${all[all.length >> 1].toFixed(1)}s 最長 ${all.at(-1).toFixed(1)}s`);
process.exit(all.at(-1) === 99 || bad > (process.env.QUICK ? 3 : n * 0.05) ? 1 : 0); // 抜けない車が 1 台でもあるか、遅れ・接触が 5%（QUICK は 3 台）を超えたら失敗
