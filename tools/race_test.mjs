// サーキットレース（8台・スタンディングスタート）をAIだけで走らせ、接触・順位・完走を確認する
// usage: KEY=tsukuba_2000 CLS=C node tools/race_test.mjs
import { RacePlanAI } from '../src/ai_race.js';
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Attempts } from './attempts.mjs';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';
import { updateDraft } from '../src/physics/draft.js';
import { RaceAI as RaceAI0, setAiLevel } from '../src/ai.js';
if (process.env.LEVEL) setAiLevel(process.env.LEVEL); // LEVEL=pro：上級で走らせる（既定は中級）
// 既定はゲームのサーキットレースと同じ AI（RacePlanAI）。AI=old：元の AI（RaceAI。街・峠・ニュル・ライセンス試験で使う）
const RaceAI = process.env.AI === 'old' ? RaceAI0 : RacePlanAI;
import { RIVAL_BY_ID } from '../src/data/rivals.js';
import { pickEntrants, RACE_FORMAT, refLap, simSession, SESSION_LEN } from '../src/data/races.js';
import { LapTracker } from '../src/modes/common.js';
const dt = 1 / 500;
if (+process.env.AIK > 1) Math.hypot = (a, b, c = 0) => Math.sqrt(a * a + b * b + c * c); // 速い試験用：V8 の Math.hypot は遅い（末尾の桁だけ変わる）
// SEED=n：乱数（ペースのばらつき・ミス・スタートの反応）を固定して同じレースを再現する
if (process.env.SEED) { let seed = +process.env.SEED; Math.random = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const KEY = process.env.KEY || 'tsukuba_2000', CLS = process.env.CLS || 'C';
const L = LAYOUTS.find((l) => l.key === KEY), path = getCoursePath(L), ground = new CircuitGround(CIRCUITS[L.course.circuit]);
// 出走 8 人：本編と同じ選び方（タイムをそろえる）。FIELD=old：そろえない
const ids = pickEntrants(CLS, 5, +(process.env.FSEED || 1), { key: process.env.FIELD === 'old' ? null : KEY, n: 8 });
// グリッド：本編と同じく予選（基準ラップ＋ばらつきの見積もり）のベストの順。GRID=ref なら基準ラップの速い順
const qb = new Map(ids.map((id) => [id, process.env.GRID === 'ref' ? (refLap(KEY, id) ?? 999) : Math.min(...simSession(id, refLap(KEY, id) ?? 999, SESSION_LEN.qualify))]));
ids.sort((a, b) => qb.get(a) - qb.get(b));
const GHOST = !!process.env.GHOST; // GHOST=1：ほかの車と干渉しない（見ない・当たらない・後流なし）。速さの差だけで起きる入れ替わりの数＝上限の目安
if (process.env.GRID === 'rev') ids.reverse(); // GRID=rev：予選の遅い順に並べる（追い抜く力を見る）
const laps = +(process.env.LAPS || RACE_FORMAT[L.course.circuit].laps); // LAPS=n：周回数を変える（npm test の見張りは短く）
const lat = Math.min(2.8, path.hw[0] - 1.6);
const cars = ids.map((id, k) => {
  const r = RIVAL_BY_ID[id];
  const car = new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ground });
  const s = -10 - k * 8, p = path.posAt(s, (k % 2 ? 1 : -1) * lat);
  car.place(p.x, p.z, p.h, 0);
  return { id, car, ai: new RaceAI(car, path, r.skill, { margin: r.margin, calm: process.env.CALM === 'off' ? 0.5 : r.calm, racecraft: process.env.RC !== '0' }), tr: new LapTracker(path, s), fin: null, hits: 0 };
});
cars.forEach((c) => c.tr.start(0));
const DUMP = process.env.DUMP ? [] : null; // DUMP=ファイル：全車の 0.1 秒ごとの動き（走った距離・点・横位置・ラインの横位置・速さ・計画の速さ・候補・速さの上限・アクセル・ブレーキ・ミス中・完走）
let t = 0, contacts = 0, overtakes = 0, lastOrd = null; // overtakes：走っている順（周回＋位置）の隣どうしの入れ替わり（0.5 秒ごと）
const pairs = new Set(); const AT = new Attempts('r');
const AIK = +(process.env.AIK || 1); let stepN = 0; // AIK=8：AI を 1/62.5 秒ごとに動かす（ゲームの 60fps に近く、速い）
const TEND = +(process.env.TEND || 1200); // TEND=秒：その時刻で打ち切る（CTRACE で途中の所だけ見るとき）
while (t < TEND && cars.some((c) => c.fin == null)) {
  if (stepN++ % AIK === 0) for (const c of cars) c.ai.update(dt * AIK, GHOST ? [] : cars.filter((x) => x !== c).map((x) => x.car));
  for (const c of cars) if (c.fin == null) { c.run = (c.run || 0) + 1; c.heatN = (c.heatN || 0) + (c.ai.bHeat > 0.7 ? 1 : 0); const m = !!c.ai.mistake; if (m && !c.m0) c.miss = (c.miss || 0) + 1; c.m0 = m; }
  if (!GHOST) updateDraft(cars.map((c) => c.car), dt); // スリップストリーム
  for (let k = 0; k < 1; k++) {
    for (const c of cars) {
      c.car.step(dt);
      if (resolveWalls(c.car, path.corridor) > 0) {
        c.hits++;
        // WALLLOG=1：壁に当たり始めた所と、そのときの AI の状態（追い抜きの相手・状態・遅らせたブレーキ・横のずらし量）
        if (process.env.WALLLOG && t - (c.wallT ?? -9) > 2) { const pr = path.project(c.car.x, c.car.z), A = c.ai.atk; console.log(`WALL t ${t.toFixed(1)} ${RIVAL_BY_ID[c.id].name} s ${pr.s.toFixed(0)} lat ${pr.lat.toFixed(1)} hw ${path.hw[pr.i].toFixed(1)} v ${(c.car.speed * 3.6).toFixed(0)} atk ${A ? A.st + A.side + ' ' + A.type : '-'} why ${c.ai.abortWhy || '-'} late ${c.ai.lateOn ? 1 : 0} off ${c.ai.offTarget.toFixed(1)} push ${(c.ai.push || 0).toFixed(1)} mis ${c.ai.mistake ? c.ai.mistake.type : '-'}`); }
        c.wallT = t;
      }
      // CTRACE=名前 T1= T2=：その車の 0.1 秒ごとの状態（壁に当たった所の前後を調べる）
      if (process.env.CTRACE && RIVAL_BY_ID[c.id].name === process.env.CTRACE && t >= +(process.env.T1 || 0) && t <= +(process.env.T2 || 1e9) && Math.round(t / dt) % 50 === 0) { const pr = path.project(c.car.x, c.car.z, c.ai.hint), A = c.ai.atk, I = c.car.input; console.log(`TR t ${t.toFixed(1)} s ${pr.s.toFixed(0)} lat ${pr.lat.toFixed(1)} hw ${path.hw[pr.i].toFixed(1)} line ${path.lineOff[pr.i].toFixed(1)} v ${(c.car.speed * 3.6).toFixed(0)} thr ${I.throttle.toFixed(2)} brk ${I.brake.toFixed(2)} st ${I.steer.toFixed(2)} off ${c.ai.offTarget.toFixed(1)} atk ${A ? A.st + A.side + (A.where || '') : '-'} why ${c.ai.abortWhy || '-'} late ${c.ai.lateOn ? 1 : 0} haz ${(c.car.hazardT ?? 0).toFixed(1)} mis ${c.ai.mistake ? c.ai.mistake.type : '-'}`); }
      if (process.env.WALLLOG && Math.round(t / dt) % 25 === 0) { const pr = path.project(c.car.x, c.car.z, c.ai.hint); if (Math.abs(pr.lat) > path.hw[pr.i] + 0.5 && t - (c.offT ?? -9) > 3) { const A = c.ai.atk; console.log(`OFF  t ${t.toFixed(1)} ${RIVAL_BY_ID[c.id].name} s ${pr.s.toFixed(0)} lat ${pr.lat.toFixed(1)} hw ${path.hw[pr.i].toFixed(1)} v ${(c.car.speed * 3.6).toFixed(0)} atk ${A ? A.st + A.side + ' ' + A.type : '-'} why ${c.ai.abortWhy || '-'} late ${c.ai.lateOn ? 1 : 0} off ${c.ai.offTarget.toFixed(1)} mis ${c.ai.mistake ? c.ai.mistake.type : '-'}`); } if (Math.abs(pr.lat) > path.hw[pr.i] + 0.5) c.offT = t; }
    }
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i].car, b = cars[j].car;
      if (!GHOST && Math.abs(a.x - b.x) < 8 && Math.abs(a.z - b.z) < 8) { const vx = a.vu, vy = b.vu; collideCars(a, b); if (Math.abs(a.vu - vx) + Math.abs(b.vu - vy) > 0.3) { const key = `${i}-${j}-${Math.floor(t)}`; if (!pairs.has(key)) { pairs.add(key); contacts++; AT.hit(t, i, j); if (process.env.WALLLOG) { const pa = path.project(a.x, a.z, cars[i].ai.hint), pb = path.project(b.x, b.z, cars[j].ai.hint), Ai = cars[i].ai.atk, Aj = cars[j].ai.atk; console.log(`HIT  t ${t.toFixed(1)} ${RIVAL_BY_ID[cars[i].id].name}(${Ai ? Ai.st + Ai.side : '-'} lat ${pa.lat.toFixed(1)} s ${pa.s.toFixed(0)}) ${RIVAL_BY_ID[cars[j].id].name}(${Aj ? Aj.st + Aj.side : '-'} lat ${pb.lat.toFixed(1)} s ${pb.s.toFixed(0)}) dv ${(Math.abs(a.vu - vx) + Math.abs(b.vu - vy)).toFixed(1)}`); } } } }
    }
  }
  t += dt;
  if (Math.round(t / dt) % 10 === 0) { const q = cars.map((c) => { const pr = path.project(c.car.x, c.car.z, c.ai.hint); return { d: c.tr.dist, s: pr.s, dev: pr.lat - path.lineOff[pr.i] }; });
    for (let i = 0; i < cars.length; i++) for (let j = 0; j < cars.length; j++) if (i !== j) { let g = q[j].d - q[i].d; if (Math.abs(g) < 25 || AT.m.get(i + '>' + j)?.on) AT.step(t, dt * 10, i, j, g, q[i].dev - q[j].dev, cars[i].car.spec.car.length, q[i].s); } }
  if (Math.round(t / dt) % 250 === 0 && t > 3) { const ord = cars.map((c, i) => [i, c.fin ?? -c.tr.dist]).filter(([i]) => cars[i].fin == null).sort((a, b) => a[1] - b[1]).map(([i]) => i); if (lastOrd && ord.length === lastOrd.length) for (let k = 0; k < ord.length; k++) if (ord[k] !== lastOrd[k] && lastOrd.indexOf(ord[k]) > k) overtakes++; lastOrd = ord; }
  if (DUMP && Math.round(t / dt) % 50 === 0) DUMP.push(cars.map((c) => { const pr = path.project(c.car.x, c.car.z, c.ai.hint), P = c.ai.profile; return [+c.tr.dist.toFixed(1), pr.i, +pr.lat.toFixed(2), +path.lineOff[pr.i].toFixed(2), +c.car.speed.toFixed(2), +(P[pr.i] * (c.car.aiPace || 1)).toFixed(2), c.ai.bSel ?? -1, +Math.min(99, c.ai.bVCap ?? 99).toFixed(1), +(c.car.input?.throttle || 0).toFixed(2), +(c.car.input?.brake || 0).toFixed(2), c.ai.mistake ? 1 : 0, c.fin == null ? 0 : 1]; }));
  for (const c of cars) { const ev = c.tr.update(c.car, t); if (ev && ev.type === 'lap' && c.tr.lap >= laps && c.fin == null) c.fin = t; }
}
const order = [...cars].sort((a, b) => (a.fin ?? 1e9) - (b.fin ?? 1e9));
// 順位の入れ替わり（グリッド順と完走順の違い）
const same = order.every((c, i) => ids.indexOf(c.id) === i);
let inv = 0; for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length; j++) if (ids.indexOf(order[i].id) > ids.indexOf(order[j].id)) inv++;
AT.done(t); if (process.env.ATT) AT.print();
if (DUMP) (await import('node:fs')).writeFileSync(process.env.DUMP, JSON.stringify({ key: KEY, len: path.length, curv: Array.from(path.curv, (x) => +x.toFixed(5)), s: Array.from(path.s, (x) => +x.toFixed(1)), hw: Array.from(path.hw, (x) => +x.toFixed(1)), cars: cars.map((c) => ({ id: c.id, L: c.car.spec.car.length, W: c.car.spec.car.width })), rows: DUMP }));
console.log(`STAT same=${same ? 1 : 0} swaps=${inv} overtakes=${overtakes} walls=${cars.reduce((a, c) => a + c.hits, 0)}`);
console.log(`${KEY} class ${CLS}  ${laps}laps  contacts(>0.3m/s) ${contacts}`);
order.forEach((c, i) => console.log(`${i + 1}. grid${ids.indexOf(c.id) + 1} ${RIVAL_BY_ID[c.id].name.padEnd(6)} ${RIVAL_BY_ID[c.id].car.padEnd(9)} ${c.fin ? c.fin.toFixed(2) + 's' : 'DNF'}  laps ${c.tr.laps.map((x) => x.toFixed(1)).join(' ')}  ref ${refLap(KEY, c.id)}  wall ${c.hits}`));
console.log('FIN ' + JSON.stringify(cars.map((c, i) => ({ id: c.id, g: i, fin: c.fin && +c.fin.toFixed(2), laps: c.tr.laps.map((x) => +x.toFixed(2)), ref: refLap(KEY, c.id), form: c.ai.rc?.form, calm: RIVAL_BY_ID[c.id].calm, heat: +((c.heatN || 0) / c.run).toFixed(3), miss: c.miss || 0, sk: RIVAL_BY_ID[c.id].skill }))));
// 見積もり（セッション15分）
const sim = simSession(ids[0], refLap(KEY, ids[0]) || 90, 900);
console.log('simSession 15min', ids[0], sim.map((x) => x.toFixed(2)).join(' '));
