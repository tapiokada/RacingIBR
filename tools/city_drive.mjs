// 南横浜・尼崎の依頼を、街の道に沿って実際の車（物理）で走らせて時間を測る（制限時間を決めるため。tools/city_story_test.mjs も使う）
//   node tools/city_drive.mjs　… 8件の依頼の、道のり・制限時間・走り方ごとの時間
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { resolveWalls } from '../src/physics/track.js';
import { CARS } from '../src/data/cars.js';
import { QUESTS } from '../src/data/quests.js';
import { questLimit } from '../src/modes/quest.js';
import { AmaGround } from '../src/render/amagasaki.js';
import { YokoGround } from '../src/render/yokohama.js';
import { cityRoute, citySpot, cityCorridor } from '../src/modes/cityRoute.js';

// 走り方：上限 [km/h]・曲がりの横G・ブレーキ [m/s²]
export const STYLE = { slow: { v: 45, lat: 2.5, dec: 2.5 }, normal: { v: 65, lat: 4.5, dec: 4.5 }, fast: { v: 95, lat: 7, dec: 7 } };
const PH = 1 / 240;

// 道のりの点 → 3m おき・なめらかにして、左寄り・縁との間を空けた線と目標速度
function lineOf(area, pts, S, stop) {
  const corr = cityCorridor(area), P = [];
  let hw = 4, y = 0;
  const push = (x, z) => { const l = P.at(-1); if (!l || Math.hypot(x - l.x, z - l.z) >= 2.9) P.push({ x, z, hw, y }); };
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[i + 1] || a, d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(d / 3));
    for (let k = 0; k < n; k++) { hw = a.hw; y = a.y + (b.y - a.y) * k / n; push(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n); }
  }
  const smooth = (r) => { for (let t = 0; t < r; t++) { const o = P.map((p) => [p.x, p.z]); for (let i = 1; i < P.length - 1; i++) { P[i].x = (o[i - 1][0] + o[i][0] * 2 + o[i + 1][0]) / 4; P[i].z = (o[i - 1][1] + o[i][1] * 2 + o[i + 1][1]) / 4; } } };
  smooth(3);
  const L = P.map((p, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], m = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = (b.z - a.z) / m, nz = -(b.x - a.x) / m; // 左
    let best = null; corr.levelY = p.y;
    for (let o = -6; o <= 6; o += 0.4) { const d = corr.query(p.x + nx * o, p.z + nz * o).d, s = Math.abs(o - Math.min(1.8, p.hw * 0.35)) + Math.max(0, d + 1.7) * 8; if (!best || s < best.s) best = { s, o }; }
    return { x: p.x + nx * best.o, z: p.z + nz * best.o, y: p.y };
  });
  P.splice(0, P.length, ...L); smooth(5);
  // ならしたあと、角の内側の縁に寄りすぎた所を戻す（狭い通りの直角の角）
  for (let r = 0; r < 4; r++) { for (const p of P) { corr.levelY = p.y; const f = (x, z) => corr.query(x, z).d; let d = f(p.x, p.z); for (let t = 0; t < 6 && d > -1.35; t++) { let b = null; for (let k = 0; k < 8; k++) { const x = p.x + Math.cos(k * 0.785) * 0.2, z = p.z + Math.sin(k * 0.785) * 0.2, e = f(x, z); if (e < d - 0.01 && (!b || e < b.e)) b = { x, z, e }; } if (!b) break; p.x = b.x; p.z = b.z; d = b.e; } } smooth(1); }
  const n = P.length, v = new Array(n).fill(S.v / 3.6);
  for (let i = 3; i < n - 3; i++) { const a = P[i - 3], b = P[i], c = P[i + 3], h = Math.atan2((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x), (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z)), k = Math.abs(h) / Math.hypot(c.x - b.x, c.z - b.z); v[i] = Math.min(v[i], Math.max(3.5, Math.sqrt(S.lat / Math.max(1e-4, k)))); }
  if (stop) v[n - 1] = 0;
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * S.dec * Math.hypot(P[i + 1].x - P[i].x, P[i + 1].z - P[i].z)));
  return { P, v };
}
// 戻り値 { t [s], hits（壁に触れた秒数）, done, dist }
export function driveRoute(area, from, to, S, { stop = true, car = null, carId = '86-GR', route = null } = {}) { // route：道順を渡す（{ pts, dist }。ナビの道順など）
  const R = route || cityRoute(area, from, to); if (!R) return null;
  const corr = cityCorridor(area), { P, v } = lineOf(area, R.pts, S, stop), G = citySpot(area, to), n = P.length;
  if (!car) { car = new Vehicle(buildSpec(carId, { ...CARS[carId].stock }), { auto: true, ground: area === 'yokohama' ? new YokoGround() : new AmaGround() }); }
  car.place(P[0].x, P[0].z, Math.atan2(P[Math.min(3, n - 1)].x - P[0].x, P[Math.min(3, n - 1)].z - P[0].z), 0, P[0].y);
  let i = 0, t = 0, hit = 0, first = null;
  while (t < 900) {
    while (i < n - 1 && Math.hypot(P[i + 1].x - car.x, P[i + 1].z - car.z) < Math.hypot(P[i].x - car.x, P[i].z - car.z) + 0.01) i++;
    const la = Math.min(n - 1, i + Math.max(2, Math.round((3 + car.speed * 0.35) / 3))), T = P[la], dx = T.x - car.x, dz = T.z - car.z, f0 = Math.sin(car.h), f1 = Math.cos(car.h), lat = dx * -f1 + dz * f0, fw = dx * f0 + dz * f1;
    car.input.steer = Math.max(-1, Math.min(1, Math.atan2(lat, Math.max(0.5, fw)) * 2));
    const tv = v[Math.min(n - 1, i + 1)], e = Math.max(tv, stop && i < n - 4 ? 2 : 0) - car.vu;
    car.input.throttle = Math.max(0, Math.min(1, e * 0.4)); car.input.brake = Math.max(0, Math.min(1, -e * 0.35));
    for (let k = 0; k < 4; k++) { car.step(PH); corr.levelY = car.y; if (resolveWalls(car, corr) > 0) { hit += PH; first ||= [Math.round(car.x), Math.round(car.z)]; } t += PH; }
    const d = Math.hypot(G.x - car.x, G.z - car.z);
    if (stop ? d < 12 && car.speed < 1.5 : d < 15) return { t, hits: hit, first, done: true, dist: R.dist };
  }
  return { t, hits: hit, first, done: false, dist: R.dist, at: [Math.round(car.x), Math.round(car.z)], end: [Math.round(P[n - 1].x), Math.round(P[n - 1].z), Math.round(G.x), Math.round(G.z)] };
}
export function driveQuest(q, S) {
  let from = q.start, t = 0, hits = 0, dist = 0, done = true, first = null;
  for (const s of q.stops || [q.goal]) { const r = driveRoute(q.area, from, s, S, { stop: q.type !== 'tt' }); if (!r) return null; t += r.t; hits += r.hits; dist += r.dist; done = done && r.done; first ||= r.first || r.at; from = s; }
  return { t, hits, dist, done, first };
}
if (process.argv[1]?.endsWith('city_drive.mjs')) {
  for (const q of QUESTS.filter((q) => ['yokohama', 'amagasaki'].includes(q.area) && q.type !== 'battle')) {
    const R = Object.entries(STYLE).map(([k, S]) => [k, driveQuest(q, S)]), lim = questLimit(R[0][1].dist, q);
    console.log(q.id.padEnd(18), `${(R[0][1].dist / 1000).toFixed(2)}km　制限 ${lim}s　`, R.map(([k, r]) => `${k} ${r.done ? r.t.toFixed(0) : 'NG'}s（余り ${(lim - r.t).toFixed(0)}・壁 ${r.hits.toFixed(1)}s ${r.first || ''}）`).join('　'));
  }
}
