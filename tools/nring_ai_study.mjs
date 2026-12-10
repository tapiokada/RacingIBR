// 超上級AIの検討用：ニュル24h（nring_24h）で AI のラインと目標速度を変え、単独のフライングラップ・壁への接触・コース外を比べる
// usage: node tools/nring_ai_study.mjs   （VARIANTS=mid,pro25 など。RIVAL=nr_dieter）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
const KEY = process.env.KEY || 'nring_24h';
const L = LAYOUTS.find((l) => l.key === KEY || l.course.circuit === KEY);
const base = getCoursePath(L), C = CIRCUITS[L.course.circuit], g = new CircuitGround(C);
const r = ALL_RIVALS.find((x) => x.id === (process.env.RIVAL || 'nr_dieter'));
const dt = 1 / 500;
// 区間ごとに道の端からの余裕を変えた最小曲率ライン（GP 区間 eGP・北コース eNS）
function minCurv(path, eGP, eNS) {
  const n = path.n, off = Float64Array.from(path.lineOff), nx = new Float64Array(n), nz = new Float64Array(n);
  for (let i = 0; i < n; i++) { const [a, b] = path.normal(i); nx[i] = a; nz[i] = b; }
  const lim = (i) => Math.max(0, path.hw[i] - (C.zone[i] === 1 ? eNS : eGP));
  const px = new Float64Array(n), pz = new Float64Array(n), dx = new Float64Array(n), dz = new Float64Array(n), at = (i) => (i + n) % n;
  for (const k of [16, 8, 4, 2]) for (let it = 0; it < 1500; it++) {
    for (let i = 0; i < n; i++) { px[i] = path.x[i] + nx[i] * off[i]; pz[i] = path.z[i] + nz[i] * off[i]; }
    for (let i = 0; i < n; i++) { const a = at(i - k), b = at(i + k); dx[i] = px[a] - 2 * px[i] + px[b]; dz[i] = pz[a] - 2 * pz[i] + pz[b]; }
    for (let i = 0; i < n; i++) { const a = at(i - k), b = at(i + k), gx = dx[a] - 2 * dx[i] + dx[b], gz = dz[a] - 2 * dz[i] + dz[b], Lm = lim(i); off[i] = Math.max(-Lm, Math.min(Lm, off[i] - 0.05 * (gx * nx[i] + gz * nz[i]))); }
  }
  return off;
}
function variantPath(eGP, eNS) { const p = Object.create(base); p.forceOff = Float32Array.from(minCurv(base, eGP, eNS)); p.frictionCircle = true; p.buildRacingLine(); return p; }
const VARIANTS = {
  mid: () => ({ path: base, level: 'mid' }),
  pro20: () => ({ path: variantPath(1.45, 2.0), level: 'pro' }),
  pro25: () => ({ path: variantPath(1.45, 2.5), level: 'pro' }),
  pro30: () => ({ path: variantPath(1.45, 3.0), level: 'pro' }),
};
function run(name) {
  const { path, level } = VARIANTS[name]();
  const car = new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ground: g });
  const p = path.posAt(-150, 0); car.place(p.x, p.z, p.h, 0);
  // proCapable を通さずに渡す（RaceAI は level=pro でも proCapable が偽なら mid にするので、作ったあとで戻す）
  const ai = new RaceAI(car, path, r.skill, { mistakes: false, level });
  ai.level = level; ai.path = path; ai.profile = path.speedProfile(car.spec, r.skill);
  let devSum = 0, devN = 0, dev2 = 0; let t = 0, dist = -150, hint = -1, prevS = null, t1 = null, hits = 0, inHit = false, off = 0, inOff = false, slow = [];
  const seg = new Float64Array(26); // 1km ごとの区間タイム
  let lastKm = 0, lastT = 0;
  while (t < 900) {
    ai.update(dt); car.step(dt); const h = resolveWalls(car, path.corridor); t += dt;
    const pr = path.project(car.x, car.z, hint); hint = pr.i;
    if (prevS != null) { let ds = pr.s - prevS; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) dist += ds; }
    prevS = pr.s;
    if (t1 === null && dist >= 0) { t1 = t; lastT = t; }
    if (t1 !== null) {
      const dev = pr.lat - path.lineOff[pr.i]; devSum += dev * dev; devN++; if (Math.abs(dev) > 2) dev2 += dt;
      if (h > 0 && !inHit) { hits++; const b = Math.round(pr.s / 100) / 10; if (!slow.some((x) => x.km === b)) slow.push({ km: b, v: (car.speed * 3.6) | 0, d: +dev.toFixed(1), k: +(1 / Math.max(1e-4, Math.abs(path.curv[pr.i]))).toFixed(0), crest: +(car.y - (car.gy ?? car.y)).toFixed(2) }); } inHit = h > 0;
      const o = Math.abs(pr.lat) > path.hw[pr.i] + 0.3; if (o && !inOff) off++; inOff = o;
      const km = Math.floor(dist / 1000); if (km > lastKm && km <= 25) { seg[lastKm] = t - lastT; lastT = t; lastKm = km; }
      if (dist >= path.length) return { name, lap: +(t - t1).toFixed(2), hits, off, spots: slow.length, rmsDev: +Math.sqrt(devSum / devN).toFixed(2), over2m: +dev2.toFixed(1), walls: slow.map((x) => `${x.km}km/${x.v}kmh/dev${x.d}/R${x.k}`).join(' '), seg: Array.from(seg.slice(0, lastKm)).map((x) => +x.toFixed(1)) };
    }
  }
  return { name, lap: null, dist: dist | 0, hits, off, spots: slow.length, walls: slow.map((x) => `${x.km}km/${x.v}`).join(' ') };
}
for (const v of (process.env.VARIANTS || 'mid,pro25').split(',')) console.log(JSON.stringify(run(v)));
