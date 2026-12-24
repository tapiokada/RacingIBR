// 止まった車・発進しない車・見失った車への RacePlanAI の試験（つくば 2000。第6段階 批評 3 回目の指摘への見張り）。相手の車（プレイヤー役）の AI の情報は見せない
//  pack ：4 台の隊列が、止まった車へ追いつく。hp=ヘアピンの頂点・str=直線、side=横向き・stop=前向き。数字は隊列の間[m]
//  grid ：8 台のスタートで 1 台が発進しない
//  obs  ：同じ速さの車が 100m・300m 前を走る。300m は見えたり隠れたりする。速さの見積もり（比）が 1 から離れない（見積もりを使う近さ＝100m は ±5%、2〜3 区間しか見えない 300m は ±15%）
// usage: node tools/pack_test.mjs         （全部。4 つ同時に約 1〜2 分。PARN=同時に走らせる数）
//        FAST=1 …（npm test 用：場面を減らす）  AI=old …（前の版の AI と比べる。上限の判定なし）  ONLY=pack|grid|obs  LV=mid|pro
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RacePlanAI } from '../src/ai_race.js';
import { RaceAI } from '../src/ai.js';
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';

const E = process.env, OLD = E.AI === 'old', AI = OLD ? RaceAI : RacePlanAI;
const STUCK = { grid: 6, pack: 10 }; // 立ち往生（止まる・下がるの合計。30km/h を越えたら数え直す）の上限[s]。下がってから横を抜けるまでの分
const MAX_HIT = { pack: 1, grid: 1 }; // 1 場面あたりの接触（>0.05m/s、1 秒に 1 回まで）の平均の上限

if (E.JOB) { console.log('RESULT ' + JSON.stringify(job(E.JOB))); process.exit(0); }

const jobs = [], lvs = E.LV ? [E.LV] : ['mid', 'pro'], F = !!E.FAST;
for (const lv of lvs) {
  if (!E.ONLY || E.ONLY === 'pack') for (const k of F ? ['hp-side-8', 'hp-stop-13', 'str-side-8'] : ['hp-side', 'hp-stop', 'str-side'].flatMap((a) => [8, 10, 13, 16].map((g) => `${a}-${g}`))) jobs.push(`pack:${lv}:${k}`);
  if (!E.ONLY || E.ONLY === 'grid') for (const s of F ? [1, 4] : [0, 1, 2, 3, 4, 5, 6]) for (const sd of F ? [1] : [1, 2]) jobs.push(`grid:${lv}:${s}:${sd}`);
}
if (!OLD && (!E.ONLY || E.ONLY === 'obs')) for (const k of F ? ['tsukuba_2000'] : ['tsukuba_2000', 'suzuka_gp']) for (const g of [100, 300]) jobs.push(`obs:mid:${k}:${g}`);
const res = {}, self = fileURLToPath(import.meta.url), queue = [...jobs];
const one = (j) => new Promise((ok) => {
  const ch = spawn(process.execPath, [self], { env: { ...E, JOB: j }, stdio: ['ignore', 'pipe', 'inherit'] });
  let o = ''; ch.stdout.on('data', (d) => (o += d)); ch.on('close', () => { const m = o.match(/RESULT (.*)/); res[j] = m ? JSON.parse(m[1]) : null; ok(); });
});
await Promise.all(Array.from({ length: +(E.PARN || 4) }, async () => { while (queue.length) await one(queue.shift()); }));

let ng = 0;
const sum = {};
for (const j of jobs) {
  const r = res[j], [kind, lv] = j.split(':');
  const ok = r && (kind === 'obs' ? Math.abs(r.ratio - 1) <= (j.endsWith(':100') ? 0.05 : 0.15) : r.stuck <= STUCK[kind]);
  if (!ok && !OLD) ng++;
  console.log(`${ok ? 'OK ' : 'NG '} ${j}  ${r ? r.text : '結果なし'}`);
  if (r && kind !== 'obs') { const s = (sum[`${kind} ${lv}`] ||= { n: 0, hit: 0, sc: 0, ng: 0 }); s.n++; s.hit += r.hits; s.sc += r.hits > 0; s.ng += !ok; }
}
for (const [k, s] of Object.entries(sum)) {
  const ok = s.hit / s.n <= MAX_HIT[k.split(' ')[0]]; if (!ok && !OLD) ng++;
  console.log(`${ok ? 'OK ' : 'NG '} ${k}：${s.n} 場面  立ち往生 ${s.ng}  接触のあった場面 ${s.sc}  接触 ${s.hit} 回（1 場面 ${(s.hit / s.n).toFixed(2)}）`);
}
if (ng) { console.log(`不合格 ${ng}`); process.exit(1); }
console.log(OLD ? '比べるだけ（判定なし）' : `すべて合格（${jobs.length}）`);

function job(J) {
  const [kind, lv, a, b] = J.split(':');
  let seed = 7;
  Math.random = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const L = LAYOUTS.find((l) => l.key === (kind === 'obs' ? a : 'tsukuba_2000')), path = getCoursePath(L), ground = new CircuitGround(CIRCUITS[L.course.circuit]);
  const mk = () => new Vehicle(buildSpec('86-GR', stockEquip('86-GR')), { auto: true, ground });
  const wrap = (d) => { const l = path.length; return d > l / 2 ? d - l : d < -l / 2 ? d + l : d; };
  const line = (s) => { const p = path.posAt(s, 0); return path.lineOff[path.project(p.x, p.z).i]; };
  const place = (c, s, lat, v, yaw = 0) => { const p = path.posAt(s, lat); c.place(p.x, p.z, p.h + yaw, v); };
  const hide = (c) => { for (const k of ['aiProf', 'aiPace', 'aiMrg', 'aiOffK']) delete c[k]; };
  const dt = 1 / 500;
  if (kind === 'obs') {
    const A = mk(), P = mk(), o = { level: lv, margin: 0.8, mistakes: false };
    place(A, 100, line(100), 25); place(P, 100 + +b, line(100 + +b), 25);
    const ai = new RacePlanAI(A, path, 0.92, o), pl = new RaceAI(P, path, 0.92, o); hide(P);
    for (let t = 0, k = 0; t < 200; t += dt) {
      if (k++ % 8 === 0) { ai.update(dt * 8, [P]); pl.update(dt * 8, []); hide(P); }
      for (const c of [A, P]) { c.step(dt); resolveWalls(c, path.corridor); }
    }
    const r = ai.bMem.get(P)?.r ?? NaN;
    return { ratio: r, text: `見積もった速さの比 ${r.toFixed(3)}（1 が正しい）` };
  }
  const cars = [], ais = [], T = kind === 'grid' ? 45 : 60;
  let hits = 0, hT = -9, wall = 0;
  if (kind === 'pack') {
    const [w, how, g] = a.split('-');
    let iC = 0, best = [0, 0], cur = 0, st = 0;
    for (let i = 0; i < path.n; i++) if (Math.abs(path.curv[i]) > Math.abs(path.curv[iC])) iC = i;
    for (let k = 0; k < path.n * 2; k++) { const i = k % path.n; if (Math.abs(path.curv[i]) < 0.003) { if (!cur) st = k; cur += path.lseg[i]; if (cur > best[0]) best = [cur, st]; } else cur = 0; }
    const s0 = w === 'hp' ? path.s[iC] : path.s[(best[1] + Math.floor(best[0] / 4)) % path.n], back = w === 'hp' ? 250 : 200;
    seed = 11;
    for (let i = 0; i < 4; i++) { const c = mk(), s = s0 - back - i * +g; place(c, s, line(s), w === 'hp' ? 25 : 30); cars.push(c); }
    for (const c of cars) ais.push({ c, ai: new AI(c, path, 0.92, { level: lv, margin: 0.8, hazard: true, mistakes: false, racecraft: false }), d: 0, p: path.project(c.x, c.z).s, st: 0, mx: 0 });
    const P = mk(); place(P, s0, w === 'hp' ? line(s0) : 0, 0, how === 'side' ? Math.PI / 2 : 0); cars.push(P);
  } else {
    seed = +b * 1000 + +a;
    const lat = Math.min(2.8, path.hw[0] - 1.6);
    for (let k = 0; k < 8; k++) {
      const c = mk(); place(c, -10 - k * 8, (k % 2 ? 1 : -1) * lat, 0); cars.push(c);
      if (k !== +a) ais.push({ c, ai: new AI(c, path, 0.92 - 0.01 * k, { level: lv, margin: 0.8, hazard: true, racecraft: true }), d: 0, p: path.project(c.x, c.z).s, st: 0, mx: 0 });
    }
  }
  const dead = cars.filter((c) => !ais.some((e) => e.c === c));
  for (let t = 0, k = 0; t < T; t += dt, k++) {
    if (k % 8 === 0) {
      for (const e of ais) {
        e.ai.update(dt * 8, cars.filter((c) => c !== e.c));
        const s = path.project(e.c.x, e.c.z).s; e.d += wrap(s - e.p); e.p = s;
        if (t > 5) { if (e.c.speed < 1.5 || e.c.gear < 0) e.st += dt * 8; else if (e.c.speed > 8) e.st = 0; e.mx = Math.max(e.mx, e.st); }
      }
      for (const c of dead) { c.input = { throttle: 0, brake: 1, steer: 0 }; hide(c); }
    }
    for (const c of cars) { c.step(dt); if (resolveWalls(c, path.corridor) > 0) wall++; }
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
      const p = cars[i], q = cars[j];
      if (Math.abs(p.x - q.x) < 8 && Math.abs(p.z - q.z) < 8 && collideCars(p, q) > 0.05 && t - hT > 1) { hits++; hT = t; }
    }
  }
  const stuck = Math.max(...ais.map((e) => e.mx)), dist = ais.map((e) => Math.round(e.d));
  return { hits, stuck, dist, text: `接触 ${hits}  立ち往生の最長 ${stuck.toFixed(1)}s  進んだ距離 ${dist.join('/')}m${wall ? '  壁 ' + wall : ''}` };
}
