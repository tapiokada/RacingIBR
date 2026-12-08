// AI のピットイン（給油）：各サーキットで AI が1周目にピットインを頼まれ、ピットロードに入り、ボックスで止まり、給油して合流するか
// usage: node tools/aipit_test.mjs   （KEYS=suzuka_gp CAR=86-GR）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { CARS } from '../src/data/cars.js';
import { AIPit } from '../src/modes/aipit.js';
import { PIT_LIMIT_KMH } from '../src/data/pits.js';
const dt = 1 / 500;
const CAR = process.env.CAR || '86-GR';
const KEYS = (process.env.KEYS || 'tsukuba_2000,suzuka_gp,fuji_gp,sodegaura_gp,motegi_gp,sugo_gp').split(',');
let bad = 0;
for (const KEY of KEYS) {
  const L = LAYOUTS.find((l) => l.key === KEY);
  const path = getCoursePath(L);
  const ground = new CircuitGround(CIRCUITS[L.course.circuit]);
  const car = new Vehicle(buildSpec(CAR, CARS[CAR].stock, null), { auto: true, ground, fuel: { liters: 10, tank: 50 } });
  car.fuelRate = 1;
  const st0 = Math.min(-300, path.C.pit.pts[0][0] - 500); const p = path.posAt(st0, 0); car.place(p.x, p.z, p.h, 0); // 入口の 500m 以上手前から
  const e = { car, ai: new RaceAI(car, path, 0.95, { mistakes: false }) };
  const P = path.C.pit;
  const boxS = P.boxes[0] + (P.boxes[1] - P.boxes[0]) * Number(process.env.BOX || 0.3);
  const pit = new AIPit(path, e, boxS);
  pit.request(20);
  let offT = 0, t = 0, hits = 0, vLaneMax = 0, stopS = null, svc = 0, outT = null, hint = -1;
  const log = [];
  let prev = 'wait';
  while (t < 400) {
    if (!pit.update(dt)) e.ai.update(dt);
    car.step(dt);
    const before = [car.x, car.z];
    resolveWalls(car, path.corridor);
    if (Math.hypot(car.x - before[0], car.z - before[1]) > 0.02) hits++;
    t += dt;
    if (pit.state !== prev) { const q = path.project(car.x, car.z, hint); log.push(`${prev}→${pit.state}@${(q.s > path.length / 2 ? q.s - path.length : q.s).toFixed(0)}m ${(car.speed * 3.6).toFixed(0)}km/h t${t.toFixed(1)}`); prev = pit.state; }
    { const q = path.project(car.x, car.z, -1); const r = pit.rel(q.s); if (pit.inLane && r > pit.a + 30 && r < pit.exitS) vLaneMax = Math.max(vLaneMax, car.speed * 3.6); }
    if (pit.state === 'service') { svc += dt; if (stopS == null) { const q = path.project(car.x, car.z, hint); stopS = (q.s > path.length / 2 ? q.s - path.length : q.s); } }
    if (pit.state === 'none' && pit.stops) { outT = outT ?? t; if (t - outT > 15) break; }
    if (pit.state === 'none' && pit.stops && t - outT > 2 && t - outT < 15) { const q = path.project(car.x, car.z, -1); if (Math.abs(q.lat) > path.hw[q.i] + 3) offT = (offT || 0) + dt; }
  }
  const ok = pit.stops === 1 && Math.abs(stopS - boxS) < 4 && vLaneMax < PIT_LIMIT_KMH + 3 && hits < 50 && offT < 1;
  if (!ok) bad++;
  console.log(`${KEY.padEnd(13)} ${ok ? 'OK ' : 'NG '} 停止位置 ${stopS?.toFixed(1)}m（ボックス ${boxS.toFixed(1)}m） 作業 ${svc.toFixed(1)}s 燃料 ${car.fuel.liters.toFixed(1)}L ピット内最高 ${vLaneMax.toFixed(0)}km/h 壁との接触 ${hits}フレーム 合流後コース外 ${offT.toFixed(1)}s  ${log.join(' / ')}`);
}
process.exit(bad ? 1 : 0);
