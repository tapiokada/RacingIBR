// 段階3の検証：車ごとに目標速度を作り込むとどれだけ速くなるか（ニュル24h・超級）。
// 100m ごとの区間の倍率 f を、1周ごとに「問題なし（ラインからのずれ・滑り・壁なし）なら +STEP_UP、問題があればその区間と手前 2 区間を −STEP_DN」で直して何周も走る。
// 倍率を掛けたあとは、ブレーキの効き（元の目標速度の最大の減速度の 0.9 倍）で後ろ向きにつなぎ直す（手前でブレーキを始められるように）。
// usage: node tools/nring_learn.mjs   （RIVAL=nr_dieter  ITER=12  LEVEL=super）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
const L = LAYOUTS.find((l) => l.key === (process.env.KEY || 'nring_24h')), base = getCoursePath(L), g = new CircuitGround(CIRCUITS[L.course.circuit]);
const r = ALL_RIVALS.find((x) => x.id === (process.env.RIVAL || 'nr_dieter'));
const ITER = +(process.env.ITER || 12), LEVEL = process.env.LEVEL || 'super', SEG = 100, UP = 0.02, DN = 0.04, dt = 1 / 500;
let f = null, prof0 = null, aBrake = 0;
function lap(it) {
  const car = new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ground: g });
  const ai = new RaceAI(car, base, r.skill, { mistakes: false, level: LEVEL });
  const path = ai.path, n = path.n;
  if (!prof0) {
    prof0 = Float64Array.from(ai.profile);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, ds = path.lseg[i] || 2; aBrake = Math.max(aBrake, (prof0[i] ** 2 - prof0[j] ** 2) / (2 * ds)); }
    aBrake *= 0.9;
    f = new Float64Array(Math.ceil(path.length / SEG)).fill(1);
  }
  const v = new Float64Array(n);
  for (let i = 0; i < n; i++) v[i] = Math.min(95, prof0[i] * f[Math.floor(path.s[i] / SEG) % f.length]);
  for (let pass = 0; pass < 2; pass++) for (let k = n - 1; k >= 0; k--) { const j = (k + 1) % n; v[k] = Math.min(v[k], Math.sqrt(v[j] * v[j] + 2 * aBrake * (path.lseg[k] || 2))); }
  ai.profile = v;
  const p = path.posAt(-150, 0); car.place(p.x, p.z, p.h, 0);
  const bad = new Uint8Array(f.length);
  let t = 0, dist = -150, hint = -1, prevS = null, t1 = null, walls = 0, inHit = false;
  while (t < 900) {
    ai.update(dt); car.step(dt); const h = resolveWalls(car, path.corridor); t += dt;
    const pr = path.project(car.x, car.z, hint); hint = pr.i;
    if (prevS != null) { let ds = pr.s - prevS; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) dist += ds; }
    prevS = pr.s;
    if (t1 === null && dist >= 0) t1 = t;
    if (t1 !== null) {
      const sg = Math.floor(pr.s / SEG) % f.length, dev = Math.abs(pr.lat - path.lineOff[pr.i]);
      if (h > 0 && !inHit) walls++; inHit = h > 0;
      if (h > 0 || dev > 1.0 || car.slip > 1.6 || Math.abs(Math.atan2(car.vv, Math.max(3, Math.abs(car.vu)))) > 0.12) bad[sg] = 1;
      if (dist >= path.length) break;
    }
  }
  const lapT = t1 != null && dist >= path.length ? t - t1 : null;
  let nb = 0;
  for (let k = 0; k < f.length; k++) if (bad[k]) { nb++; for (const d of [0, 1, 2]) { const q = (k - d + f.length) % f.length; f[q] = Math.max(0.85, f[q] * (1 - DN)); } }
  for (let k = 0; k < f.length; k++) if (!bad[k] && !bad[(k + 1) % f.length] && !bad[(k + 2) % f.length]) f[k] = Math.min(1.2, f[k] * (1 + UP));
  const avg = f.reduce((a, b) => a + b, 0) / f.length;
  console.log(`it${it} lap ${lapT ? lapT.toFixed(2) : 'DNF'} walls ${walls} badSegs ${nb} fAvg(next) ${avg.toFixed(3)}`);
  return { lapT, walls, nb };
}
const res = [];
for (let it = 0; it < ITER; it++) res.push(lap(it));
const clean = res.filter((x) => x.lapT && x.walls === 0);
console.log(r.id, LEVEL, 'first', res[0].lapT?.toFixed(2), 'best clean', clean.length ? Math.min(...clean.map((x) => x.lapT)).toFixed(2) : '-');
