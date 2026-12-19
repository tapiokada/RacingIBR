// 各ドライバー（初期の評価）がレース仕様の GR86（初期：チューンなし）で走ったときの筑波・富士・鈴鹿のラップ
// 交代のときと同じ AI（license/engine.js の teammateAIOpts・teammateMistakeRate）
// usage: node tools/teammate_laps.mjs   （LAYOUTS=tsukuba_2000,fuji_gp,suzuka_gp  N=6（周）  SEEDS=3（ミスありの回数）  WHO=ゼロ,ノア  MIS=0.1（ミスの率を上書き））
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { CARS } from '../src/data/cars.js';
import { PARTS } from '../src/data/racecar.js';
import { teamRatings } from '../src/data/licenses.js';
import { teammateDrive, teammateAIOpts, teammateMistakeRate } from '../src/license/engine.js';
const dt = 1 / 500, N = +(process.env.N || 6), SEEDS = +(process.env.SEEDS || 2);
const EQ = { ...CARS['86-GR'].stock, ...PARTS };
const keys = (process.env.LAYOUTS || 'tsukuba_2000,fuji_gp,suzuka_gp').split(',');
const who = process.env.WHO ? process.env.WHO.split(',') : null;
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
function run(L, R, mis, seed) {
  const path = getCoursePath(L), g = new CircuitGround(CIRCUITS[L.course.circuit]);
  const car = new Vehicle(buildSpec('86-GR', EQ, null), { auto: true, ground: g });
  const p = path.posAt(-150, 0); car.place(p.x, p.z, p.h, 0);
  const D = teammateDrive(R);
  const ai = new RaceAI(car, path, 0.97, { ...teammateAIOpts(R), rand: rng(seed) });
  ai.mistakeRate = mis ? (process.env.MIS ? +process.env.MIS : teammateMistakeRate(R)) : 0;
  let tt = 0, dist = -150, hint = -1, prevS = null, tl = null, laps = [], nMis = 0, had = false;
  while (tt < 4000 && laps.length < N) {
    ai.update(dt); car.step(dt); resolveWalls(car, path.corridor); tt += dt;
    if (ai.mistake && !had) nMis++; had = !!ai.mistake;
    const pr = path.project(car.x, car.z, hint); hint = pr.i;
    if (prevS != null) { let ds = pr.s - prevS; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) dist += ds; }
    prevS = pr.s;
    const k = Math.floor(dist / path.length);
    if (k >= 1 && tl === null) tl = { k, t: tt };
    else if (tl && k > tl.k) { laps.push(tt - tl.t); tl = { k, t: tt }; }
  }
  return { laps, nMis };
}
const f = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(3).padStart(6, '0')}`;
for (const key of keys) {
  const L = LAYOUTS.find((x) => x.key === key);
  for (const m of teamRatings({})) {
    if (who && !who.includes(m.name)) continue;
    const clean = run(L, m.v, false, 1).laps;
    let all = [], nm = 0;
    for (let sd = 1; sd <= SEEDS; sd++) { const r = run(L, m.v, true, sd * 7919); all.push(...r.laps); nm += r.nMis; }
    const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    console.log(JSON.stringify({ key, who: m.name, k: +teammateDrive(m.v).k.toFixed(3), cleanBest: +Math.min(...clean).toFixed(3), cleanAvg: +avg(clean).toFixed(3), misBest: +Math.min(...all).toFixed(3), misAvg: +avg(all).toFixed(3), misWorst: +Math.max(...all).toFixed(3), laps: all.length, mistakes: nm }));
  }
}
