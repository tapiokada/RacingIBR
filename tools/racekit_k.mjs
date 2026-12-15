// レース用の4点（サスペンション・ブレーキ・マフラー・エアロ）＋レーシングタイヤを付けたとき、ライバルのラップが何倍になるか
// （第五部のレースで、省略したセッションの見積もり＝RIVAL_RACE_K に使う）。GR86（ライセンス試験の車・第五部の 86）の比較も出す
// usage: node tools/racekit_k.mjs   （LAYOUTS=tsukuba_2000,suzuka_gp  N=12：ライバルの数）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
import { CARS } from '../src/data/cars.js';
import { RIVAL_RACE_KIT } from '../src/data/racecar.js';
import { RACE_KIT } from '../src/data/racekit.js';
const dt = 1 / 500;
const keys = (process.env.LAYOUTS || 'tsukuba_2000,suzuka_gp').split(',');
const N = Number(process.env.N || 12);
// 2周目のラップ（1周目でタイヤを温める）
function lap(L, carId, parts, setup, skill) {
  const path = getCoursePath(L), g = new CircuitGround(CIRCUITS[L.course.circuit]);
  const car = new Vehicle(buildSpec(carId, parts, setup || null), { auto: true, ground: g });
  const p = path.posAt(-150, 0); car.place(p.x, p.z, p.h, 0);
  const ai = new RaceAI(car, path, skill, { mistakes: false });
  let t = 0, dist = -150, hint = -1, prevS = null, t1 = null;
  while (t < 900) {
    ai.update(dt); car.step(dt); resolveWalls(car, path.corridor); t += dt;
    const pr = path.project(car.x, car.z, hint); hint = pr.i;
    if (prevS != null) { let ds = pr.s - prevS; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) dist += ds; }
    prevS = pr.s;
    if (t1 === null && dist >= path.length) t1 = t;
    if (t1 !== null && dist >= 2 * path.length) return t - t1;
  }
  return null;
}
const rivals = ALL_RIVALS.filter((r, i) => i % Math.max(1, Math.floor(ALL_RIVALS.length / N)) === 0).slice(0, N);
for (const key of keys) {
  const L = LAYOUTS.find((x) => x.key === key);
  const ks = [];
  for (const r of rivals) {
    const a = lap(L, r.car, r.parts, r.setup, r.skill), b = lap(L, r.car, { ...r.parts, ...RIVAL_RACE_KIT }, r.setup, r.skill);
    if (a && b) { ks.push(b / a); console.log(key, r.id.padEnd(10), a.toFixed(2), '→', b.toFixed(2), (b / a).toFixed(3)); }
  }
  ks.sort((x, y) => x - y);
  console.log(key, 'median k', ks[Math.floor(ks.length / 2)].toFixed(3), 'mean', (ks.reduce((s, x) => s + x, 0) / ks.length).toFixed(3));
  const st = CARS['86-GR'].stock;
  const old = lap(L, '86-GR', { ...st, tire: 'tire_race_m', suspension: 'sus_circuit', brake: 'brk_big' }, null, 0.97);
  const nw = lap(L, '86-GR', { ...st, tire: 'tire_race_m', ...RACE_KIT }, null, 0.97);
  console.log(key, 'ライセンスの GR86 レース仕様', old?.toFixed(2), '→', nw?.toFixed(2));
}
