// つくば山麓サーキット：AIの周回タイムと路面判定のテスト
// usage: node tools/circuit_test.mjs [carId ...]
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS, SURF } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI, setAiLevel } from '../src/ai.js';
if (process.env.LEVEL) setAiLevel(process.env.LEVEL); // AI レベル（easy|mid|pro）
import { CARS } from '../src/data/cars.js';
const dt = 1 / 500;
const KEY = process.env.KEY || 'tsukuba_2000';
const L = LAYOUTS.find((l) => l.key === KEY);
const path = getCoursePath(L);
const CIRCUIT = CIRCUITS[L.course.circuit];
const ground = new CircuitGround(CIRCUIT);
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('NG', m); } else console.log('ok', m); };
// 路面判定
{
  const i = 300, rx = -CIRCUIT.tz[i], rz = CIRCUIT.tx[i], hw = CIRCUIT.hw[i];
  const at = (lat) => { ground.h(CIRCUIT.x[i] + rx * lat, CIRCUIT.z[i] + rz * lat); return ground.lastSurf; };
  ok(at(0) === SURF.asphalt, 'center = asphalt');
  ok(at(hw + 6) !== SURF.asphalt, 'off track = not asphalt');
}
// 立体交差：同じ平面位置で、車体の高さに応じて上下の路面を選ぶ
for (const cr of CIRCUIT.crossings) {
  const x = CIRCUIT.x[cr.i], z = CIRCUIT.z[cr.i], ya = CIRCUIT.y[cr.i], yb = CIRCUIT.y[cr.j];
  ground.refY = ya; const ha = ground.h(x, z); ground.refY = yb; const hb = ground.h(x, z); ground.refY = null;
  ok(Math.abs(ha - ya) < 0.5 && Math.abs(hb - yb) < 0.5 && Math.abs(ya - yb) > 6, `crossing levels ${ya.toFixed(1)}m / ${yb.toFixed(1)}m`);
}
const OFFICIAL = CIRCUIT.highway ? 14800 : CIRCUIT.street || CIRCUIT.data.official === null ? CIRCUIT.length : CIRCUIT.data.official || 2045; // null＝公表値なし
ok(Math.abs(path.length - OFFICIAL) / path.length < (CIRCUIT.highway ? 0.1 : 0.05), `length ${path.length.toFixed(0)}m（公表 ${OFFICIAL}m）`);
const LAPS = CIRCUIT.highway || CIRCUIT.length > 10000 ? 1 : 3; // 長いコース（ニュルブルクリンクなど）は1周
const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['86-GR', 'SWIFT-S', 'R34-GTR'];
for (const id of ids) {
  const car = new Vehicle(buildSpec(id, CARS[id].stock, null), { auto: true, ground });
  const p = path.posAt(-30, 0); car.place(p.x, p.z, p.h, 0);
  const ai = new RaceAI(car, path, +(process.env.SKILL || 1.0), { mistakes: false });
  let t = 0, dist = -30, hint = -1, prevS = null, laps = [], lapT = null, hits = 0, maxOff = 0, offT = 0, vmax = 0;
  while (t < (CIRCUIT.length > 10000 ? 1500 : 900) && laps.length < LAPS) {
    ai.update(dt); car.step(dt); if (resolveWalls(car, path.corridor) > 0) { hits++; if (process.env.WHERE && hits % 10 === 1) console.log('  wall at s', path.project(car.x, car.z, hint).s.toFixed(0), 'i', path.project(car.x, car.z, hint).i, 'lat', path.project(car.x, car.z, hint).lat.toFixed(2), car.x.toFixed(1), car.z.toFixed(1), 'blk', Math.min(99, ...(path.C.blocks || []).map((B) => { const dx = B.bx - B.ax, dz = B.bz - B.az, t = Math.max(0, Math.min(1, ((car.x - B.ax) * dx + (car.z - B.az) * dz) / (dx * dx + dz * dz))); return Math.hypot(car.x - B.ax - dx * t, car.z - B.az - dz * t) - B.hw; })).toFixed(2), (car.speed * 3.6).toFixed(0) + 'km/h'); } t += dt;
    const pr = path.project(car.x, car.z, hint); hint = pr.i;
    if (prevS != null) { let ds = pr.s - prevS; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) dist += ds; }
    prevS = pr.s;
    const off = Math.abs(pr.lat) - path.hw[pr.i]; if (off > maxOff) maxOff = off; if (off > 0.8) offT += dt;
    if (car.speed > vmax) vmax = car.speed;
    if (lapT === null && dist >= 0) lapT = t;
    if (lapT !== null && dist >= path.length * (laps.length + 1)) { laps.push(t - lapT); lapT = t; }
  }
  const best = Math.min(...laps);
  console.log(`${id}: laps ${laps.map((x) => `${Math.floor(x / 60)}'${(x % 60).toFixed(2)}`).join(' ')}  wallhits ${hits}  maxOff ${maxOff.toFixed(1)}m  offTime ${offT.toFixed(1)}s  vmax ${(vmax * 3.6).toFixed(0)}`);
  ok(laps.length === LAPS && best > 50 && best < (CIRCUIT.length > 10000 ? 1400 : 600), `${id} completes ${LAPS} laps`);
}
process.exit(fail ? 1 : 0);
