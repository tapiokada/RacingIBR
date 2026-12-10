// 段階3：超級（ニュル24h）の目標速度をライバルごとに作り込む（学習走行）。
// 100m ごとの区間の倍率 f を、1周ごとに「問題なし（ラインからのずれ・滑り・車の向き・壁なし）なら +UP、問題があればその区間と手前 2 区間を −DN」で直して ITER 周走り、
// 壁に当たらなかった周のうち一番速い周の f を src/data/nring_learn.js に書き出す（ほかのライバルの値は残す）。AI はゲームと同じく 1/60 秒ごとに更新
// ライセンス試験のお手本（ノーマル GR86・つくば）：LICENSE=1 KEY=tsukuba_2000 ITER=12 node tools/nring_learn.mjs
// usage: node tools/nring_learn.mjs   （RIVALS=id1,id2（省略：サーキットレースに出るライバル＋ニュルのライバル）  ITER=6  KEY=nring_24h  OUT=結果のjson（並列用）  MERGE=json1,json2）
import fs from 'fs';
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI, applyFactors, encodeFactors, LEARN_SEG } from '../src/ai.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
import { NRING_LEARN } from '../src/data/nring_learn.js';
const KEY = process.env.KEY || 'nring_24h';
const L = LAYOUTS.find((l) => l.key === KEY), base = getCoursePath(L), g = new CircuitGround(CIRCUITS[L.course.circuit]);
const ITER = +(process.env.ITER || 6), UP = 0.02, DN = 0.04, dt = 1 / 500, AIN = Math.round(500 / 60);
function lapWith(r, f) {
  const car = new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ground: g });
  const ai = new RaceAI(car, base, r.skill, { mistakes: false, level: 'super', learn: false, ultraAny: !!process.env.LICENSE });
  const path = ai.path;
  if (f) ai.profile = applyFactors(ai.profile, path, f);
  const nSeg = Math.ceil(path.length / LEARN_SEG), bad = new Uint8Array(nSeg);
  const p = path.posAt(-150, 0); car.place(p.x, p.z, p.h, 0);
  let t = 0, dist = -150, hint = -1, prevS = null, t1 = null, walls = 0, inHit = false, k = 0;
  while (t < 1100) {
    if (k++ % AIN === 0) ai.update(AIN * dt);
    car.step(dt); const h = resolveWalls(car, path.corridor); t += dt;
    const pr = path.project(car.x, car.z, hint); hint = pr.i;
    if (prevS != null) { let ds = pr.s - prevS; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) dist += ds; }
    prevS = pr.s;
    if (t1 === null && dist >= 0) t1 = t;
    if (t1 !== null) {
      const sg = Math.floor(pr.s / LEARN_SEG) % nSeg, dev = Math.abs(pr.lat - path.lineOff[pr.i]);
      if (h > 0 && !inHit) walls++; inHit = h > 0;
      if (h > 0 || dev > 1.0 || car.slip > 1.6 || Math.abs(Math.atan2(car.vv, Math.max(3, Math.abs(car.vu)))) > 0.12) bad[sg] = 1;
      if (dist >= path.length) break;
    }
  }
  return { lapT: t1 != null && dist >= path.length ? t - t1 : null, walls, bad, nSeg };
}
function learn(r) {
  let f = null, best = null;
  for (let it = 0; it < ITER; it++) {
    const res = lapWith(r, f);
    if (!f) f = new Float64Array(res.nSeg).fill(1);
    if (it === 0) best = { t0: res.lapT, lapT: res.lapT, f: Float64Array.from(f), it: 0 };
    else if (res.lapT && res.walls === 0 && (!best.lapT || res.lapT < best.lapT)) best = { ...best, lapT: res.lapT, f: Float64Array.from(f), it };
    const { bad } = res, nb = bad.reduce((a, b) => a + b, 0);
    for (let k = 0; k < f.length; k++) if (bad[k]) for (const d of [0, 1, 2]) { const q = (k - d + f.length) % f.length; f[q] = Math.max(0.85, f[q] * (1 - DN)); }
    for (let k = 0; k < f.length; k++) if (!bad[k] && !bad[(k + 1) % f.length] && !bad[(k + 2) % f.length]) f[k] = Math.min(1.25, f[k] * (1 + UP));
    console.log(r.id, `it${it}`, res.lapT ? res.lapT.toFixed(2) : 'DNF', 'walls', res.walls, 'bad', nb);
  }
  console.log(r.id, 'first', best.t0?.toFixed(2), 'best', best.lapT?.toFixed(2), `(it${best.it})`, best.t0 && best.lapT ? ((best.lapT / best.t0 - 1) * 100).toFixed(1) + '%' : '');
  return { t0: best.t0, lapT: best.lapT, f: encodeFactors(best.f) };
}
const write = (res) => {
  const all = structuredClone(NRING_LEARN); all[KEY] = { ...(all[KEY] || {}) };
  for (const [id, x] of Object.entries(res)) if (x.lapT) all[KEY][id] = x.f;
  fs.writeFileSync('src/data/nring_learn.js', `// 自動生成（tools/nring_learn.mjs）：超級（ニュル24h）のライバルごとの目標速度の倍率（100m ごと。0.8 + 文字コード/500 を base64）\nexport const NRING_LEARN = ${JSON.stringify(all)};\n`);
};
if (process.env.MERGE) {
  const res = Object.assign({}, ...process.env.MERGE.split(',').map((p) => JSON.parse(fs.readFileSync(p, 'utf8'))));
  write(res); console.log('merged', Object.keys(res).length);
} else {
  if (process.env.LICENSE) { const { LICENSE_CAR } = await import('../src/data/licenses.js'); const { CARS } = await import('../src/data/cars.js'); const r = { id: 'license', car: LICENSE_CAR, parts: { ...CARS[LICENSE_CAR].stock }, skill: 0.97 }; write({ license: learn(r) }); process.exit(0); }
  const ids = process.env.RIVALS ? process.env.RIVALS.split(',') : ALL_RIVALS.filter((x) => !['c1', 'shinkan', 'yokohama'].includes(x.area)).map((x) => x.id);
  const res = {};
  for (const id of ids) res[id] = learn(ALL_RIVALS.find((x) => x.id === id));
  if (process.env.OUT) fs.writeFileSync(process.env.OUT, JSON.stringify(res)); else write(res);
}
