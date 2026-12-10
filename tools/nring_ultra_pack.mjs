// 超上級AI：ニュル24h でニュルのライバル7台を同時に走らせ（グリッドから1周）、他車をよけながらでも壁に当たらないか・接近しすぎないかを見る
// usage: node tools/nring_ultra_pack.mjs   （LEVEL=mid で比較）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
const L = LAYOUTS.find((l) => l.key === 'nring_24h'), path = getCoursePath(L), g = new CircuitGround(CIRCUITS.nring_24h);
const level = process.env.LEVEL || 'special', dt = 1 / 250;
// 遅い車が前（追い抜きが起きるように）
const rv = ALL_RIVALS.filter((r) => r.area === 'nring').sort((a, b) => a.skill - b.skill);
const cars = rv.map((r, k) => {
  const car = new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ground: g });
  const p = path.posAt(-20 - k * 9, k % 2 ? 2.5 : -2.5); car.place(p.x, p.z, p.h, 0);
  return { r, car, ai: new RaceAI(car, path, r.skill, { level, margin: r.margin }), hint: -1, prev: null, dist: -20 - k * 9, hits: 0, inHit: false, spots: new Set(), fin: null };
});
console.log('levels', cars.map((c) => c.ai.level).join(','));
let t = 0, close = 0;
const others = (c) => cars.filter((o) => o !== c).map((o) => ({ x: o.car.x, z: o.car.z, h: o.car.h, vu: o.car.vu }));
while (t < 1000 && cars.some((c) => c.fin == null)) {
  for (const c of cars) if (c.fin == null) c.ai.update(dt, others(c));
  for (const c of cars) {
    if (c.fin != null) continue;
    c.car.step(dt); const h = resolveWalls(c.car, path.corridor);
    const pr = path.project(c.car.x, c.car.z, c.hint); c.hint = pr.i;
    if (c.prev != null) { let ds = pr.s - c.prev; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) c.dist += ds; }
    c.prev = pr.s;
    if (h > 0 && !c.inHit) { c.hits++; c.spots.add((Math.round(pr.s / 100) / 10).toFixed(1)); } c.inHit = h > 0;
    if (c.dist >= path.length) c.fin = t;
  }
  for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) { const A = cars[a].car, B = cars[b].car; if (Math.hypot(A.x - B.x, A.z - B.z) < 2.2) close += dt; }
  t += dt;
}
for (const c of cars) console.log(c.r.id.padEnd(10), c.fin ? c.fin.toFixed(1) + 's' : `DNF ${(c.dist / 1000).toFixed(1)}km`, 'wall', c.hits, [...c.spots].join(' '));
console.log('overlap time (centers < 2.2m)', close.toFixed(1) + 's');
