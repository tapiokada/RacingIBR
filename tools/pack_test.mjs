// 止まった車・発進しない車・見失った車への RacePlanAI の試験（つくば 2000。第6段階 批評 3 回目の指摘への見張り）。相手の車（プレイヤー役）の AI の情報は見せない
//  pack ：4 台の隊列が、止まった車へ追いつく。hp=ヘアピンの頂点・str=直線、side=横向き・stop=前向き。数字は隊列の間[m]
//  grid ：8 台のスタートで 1 台が発進しない
//  pack8：8 台の隊列が、ヘアピンの横向きの車へ追いつく
//  two  ：4 台の隊列の前に、2 台が止まっている。line=ラインの上に並ぶ・cross=斜めに 2 台・gate=直線で互い違い
//  solo ：1 台が、止まった車へ近づく（菅生・鈴鹿の坂を含む）。str=直線・brk=直線の終わり、数字は速さ[m/s]。接触なし
//  see  ：目標の速さで 3.5 秒先の車が、どの地点からも見える（坂で見えなくならない）。立体交差（鈴鹿）の別の道の車は見ない
//  obs  ：同じ速さの車が 100m・300m 前を走る。300m は見えたり隠れたりする。速さの見積もり（比）が 1 から離れない（見積もりを使う近さ＝100m は ±5%、2〜3 区間しか見えない 300m は ±15%）
// usage: node tools/pack_test.mjs         （全部。4 つ同時に約 1〜2 分。PARN=同時に走らせる数）
//        FAST=1 …（npm test 用：場面を減らす）  AI=old …（前の版の AI と比べる。上限の判定なし）  ONLY=pack|pack8|two|solo|see|grid|obs  LV=mid|pro
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { RacePlanAI } from '../src/ai_race.js';
import { RaceAI, otherLevel } from '../src/ai.js';
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';

const E = process.env, OLD = E.AI === 'old', AI = OLD ? RaceAI : RacePlanAI;
const STUCK = { grid: 4, pack: 6, pack8: 16, two: 15, solo: 6 }; // 立ち往生（止まる・下がるの合計。30km/h を越えたら数え直す）の上限[s]。下がってから横を抜けるまでの分。1 台ずつ順番に抜けるので、台数・止まった車が多いと延びる
const MAX_HIT = { pack: 0.65, grid: 0.95, pack8: 2.4, two: 1.65, solo: 0.05 }; // 1 場面あたりの接触（ごく軽く触れたものも数える。1 秒に 1 回まで。強さは、軽い方の車の速さの変化）の平均の上限

// 接触の強さ[km/h]と、壁に触れた回数（1 台 1 秒に 1 回まで）の合計の上限。どの上限も、測った値の約 1.3 倍
const MAX_TOP = { pack: 22, grid: 18, pack8: 10, two: 24, solo: 5 }, MAX_WALL = { pack: 0, grid: 0, pack8: 0, two: 3, solo: 0 };

if (E.JOB) { console.log('RESULT ' + JSON.stringify(job(E.JOB))); process.exit(0); }

const jobs = [], lvs = E.LV ? [E.LV] : ['mid', 'pro'], F = !!E.FAST;
for (const lv of lvs) {
  if (!E.ONLY || E.ONLY === 'pack') for (const k of F ? ['hp-side-8', 'hp-stop-13', 'str-side-8'] : ['hp-side', 'hp-stop', 'str-side'].flatMap((a) => [8, 10, 13, 16].map((g) => `${a}-${g}`))) jobs.push(`pack:${lv}:${k}`);
  const on = (k) => !E.ONLY || E.ONLY === k;
  if (on('pack8')) for (const k of F ? ['tsukuba_2000'] : ['tsukuba_2000', 'suzuka_gp', 'fuji_gp', 'sodegaura_gp', 'motegi_gp', 'sugo_gp']) jobs.push(`pack8:${lv}:${k}`);
  if (on('two')) for (const k of F ? ['suzuka_gp'] : ['tsukuba_2000', 'suzuka_gp', 'fuji_gp', 'sugo_gp']) for (const w of F ? ['line', 'cross'] : ['line', 'cross', 'gate']) jobs.push(`two:${lv}:${k}:${w}`);
  if (on('solo')) for (const [k, car] of F ? [['sugo_gp', '86-GR'], ['suzuka_gp', 'GT3-997']] : [['sugo_gp', '86-GR'], ['sugo_gp', 'GT3-997'], ['suzuka_gp', 'GT3-997'], ['motegi_gp', '86-GR'], ['sodegaura_gp', '86-GR']]) for (const w of ['str', 'brk']) for (const y of F ? [0] : [0, 90]) for (const v of F ? [50] : [30, 50]) jobs.push(`solo:${lv}:${k}:${car}-${w}-${y}-${v}`);
  if (!E.ONLY || E.ONLY === 'grid') for (const s of F ? [1, 4] : [0, 1, 2, 3, 4, 5, 6]) for (const sd of F ? [1] : [1, 2]) jobs.push(`grid:${lv}:${s}:${sd}`);
}
if (!OLD && (!E.ONLY || E.ONLY === 'obs')) for (const k of F ? ['tsukuba_2000'] : ['tsukuba_2000', 'suzuka_gp']) for (const g of [100, 300]) jobs.push(`obs:mid:${k}:${g}`);
if (!OLD && (!E.ONLY || E.ONLY === 'see')) for (const k of ['tsukuba_2000', 'suzuka_gp', 'fuji_gp', 'sodegaura_gp', 'motegi_gp', 'sugo_gp']) jobs.push(`see:pro:${k}`);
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
  const ok = r && (kind === 'see' ? r.bad === 0 : kind === 'obs' ? Math.abs(r.ratio - 1) <= (j.endsWith(':100') ? 0.05 : 0.15) : r.stuck <= STUCK[kind]);
  if (!ok && !OLD) ng++;
  console.log(`${ok ? 'OK ' : 'NG '} ${j}  ${r ? r.text : '結果なし'}`);
  if (r && kind !== 'obs' && kind !== 'see') { const s = (sum[`${kind} ${lv}`] ||= { n: 0, hit: 0, sc: 0, ng: 0, top: 0, wall: 0, st: 0 }); s.n++; s.hit += r.hits; s.sc += r.hits > 0; s.top = Math.max(s.top, r.top); s.ng += !ok; s.wall += r.wall; s.st = Math.max(s.st, r.stuck); }
}
for (const [k, s] of Object.entries(sum)) {
  const kd = k.split(' ')[0], ok = s.top * 3.6 <= MAX_TOP[kd] && s.wall <= MAX_WALL[kd] && s.hit / s.n <= MAX_HIT[kd] * (F && s.n < 5 ? 2 : 1); /* FAST は場面が 2〜3 しかなく、1 場面の偏りが大きいので 2 倍まで */ if (!ok && !OLD) ng++;
  console.log(`${ok ? 'OK ' : 'NG '} ${k}：${s.n} 場面  立ち往生 ${s.ng}  接触のあった場面 ${s.sc}  接触 ${s.hit} 回（1 場面 ${(s.hit / s.n).toFixed(2)}・最も強い ${(s.top * 3.6).toFixed(0)}km/h）  壁 ${s.wall}  止まった最長 ${s.st.toFixed(1)}s`);
}
if (ng) { console.log(`不合格 ${ng}`); process.exit(1); }
console.log(OLD ? '比べるだけ（判定なし）' : `すべて合格（${jobs.length}）`);

function job(J) {
  const [kind, lv, a, b] = J.split(':');
  let seed = 7;
  Math.random = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const L = LAYOUTS.find((l) => l.key === (kind === 'pack' || kind === 'grid' ? 'tsukuba_2000' : a)), path = getCoursePath(L), ground = new CircuitGround(CIRCUITS[L.course.circuit]);
  const sp = kind === 'solo' ? b.split('-') : null, CID = sp ? sp.slice(0, -3).join('-') : '86-GR';
  const mk = () => new Vehicle(buildSpec(CID, stockEquip(CID)), { auto: true, ground });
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
  if (kind === 'see') {
    const ai = new RacePlanAI(mk(), path, 0.92, { level: lv, margin: 0.8 });
    let bad = 0, cross = 0, nc = 0;
    const at = (i) => ({ x: path.x[i], z: path.z[i], y: path.y[i] });
    for (let i = 0; i < path.n; i++) {
      let j = i, t = 0; while (t < 3.5) { t += (path.lseg[j] || 2) / Math.max(5, ai.profile[j]); j = (j + 1) % path.n; }
      const A = at(i), pr = path.project(A.x, A.z, i);
      if (otherLevel(path, A, pr, at(j))) bad++;
      // 立体交差：道なりに 200m 以上離れているのに、平面では 30m 以内・高さが 4m 以上違う所
      for (let m = 0; m < path.n; m += 3) { const B = at(m); if (Math.hypot(B.x - A.x, B.z - A.z) < 30 && Math.abs(B.y - A.y) > 4 && Math.abs(wrap(path.s[m] - path.s[i])) > 200) { nc++; if (!otherLevel(path, A, pr, B)) cross++; } }
    }
    return { bad: bad + cross, text: `3.5 秒先が見えない地点 ${bad}/${path.n}  立体交差の別の道の車を見た ${cross}/${nc}` };
  }
  const cars = [], ais = [], T = kind === 'grid' ? 45 : kind === 'solo' ? 25 : 60;
  let hits = 0, wall = 0, top = 0; const hT = new Map(), wT = new Map(); // 組ごと・車ごとに 1 秒に 1 回まで数える
  if (kind !== 'grid') {
    const [w, how, g] = kind === 'pack' ? a.split('-') : ['hp', 'side', 10];
    let iC = 0, best = [0, 0], cur = 0, st = 0;
    for (let i = 0; i < path.n; i++) if (Math.abs(path.curv[i]) > Math.abs(path.curv[iC])) iC = i;
    for (let k = 0; k < path.n * 2; k++) { const i = k % path.n; if (Math.abs(path.curv[i]) < 0.003) { if (!cur) st = k; cur += path.lseg[i]; if (cur > best[0]) best = [cur, st]; } else cur = 0; }
    const s0 = w === 'hp' ? path.s[iC] : path.s[(best[1] + Math.floor(best[0] / 4)) % path.n], back = w === 'hp' ? 250 : 200;
    seed = 11;
    if (kind === 'solo') {
      const [wh, y, v] = sp.slice(-3), s1 = path.s[(best[1] + Math.floor(best[0] / (path.length / path.n) * (wh === 'str' ? 0.25 : 0.92))) % path.n];
      const c = mk(), P = mk(); place(c, s1 - 400, line(s1 - 400), +v); place(P, s1, line(s1), 0, +y * Math.PI / 180); cars.push(c, P);
      ais.push({ c, ai: new AI(c, path, 0.92, { level: lv, margin: 0.8, hazard: true, mistakes: false, racecraft: false }), d: 0, p: path.project(c.x, c.z).s, st: 0, mx: 0 });
    }
    const sG = kind === 'two' && b === 'gate' ? path.s[(best[1] + Math.floor(best[0] / 4)) % path.n] : s0;
    if (kind !== 'solo') for (let i = 0; i < (kind === 'pack8' ? 8 : 4); i++) { const c = mk(), s = sG - back - i * +g; place(c, s, line(s), w === 'hp' ? 25 : 30); cars.push(c); }
    if (kind === 'solo') { const e = ais[0], i = path.project(e.c.x, e.c.z).i; if (e.ai.profile[i] * 0.95 < e.c.speed) place(e.c, path.s[i], line(path.s[i]), e.ai.profile[i] * 0.95); } // コーナーの途中から始まるときは、曲がれる速さで
    if (kind !== 'solo') for (const c of cars) ais.push({ c, ai: new AI(c, path, 0.92, { level: lv, margin: 0.8, hazard: true, mistakes: false, racecraft: false }), d: 0, p: path.project(c.x, c.z).s, st: 0, mx: 0 });
    if (kind === 'two') {
      const P = mk(), Q = mk(), l = line(s0), hw = path.hw[path.project(path.posAt(sG, 0).x, path.posAt(sG, 0).z).i];
      if (b === 'line') { place(P, s0, l, 0, Math.PI / 2); place(Q, s0 - 14, line(s0 - 14), 0); }
      else if (b === 'cross') { place(P, s0 + 4, l, 0, 1.2); place(Q, s0 - 3, l + (l > 0 ? -3.4 : 3.4), 0, 0.4); }
      else { place(P, sG, -hw * 0.45, 0, Math.PI / 2); place(Q, sG + 18, hw * 0.45, 0, Math.PI / 2); }
      cars.push(P, Q);
    } else if (kind !== 'solo') { const P = mk(); place(P, s0, w === 'hp' ? line(s0) : 0, 0, how === 'side' ? Math.PI / 2 : 0); cars.push(P); }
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
    for (const c of cars) { c.step(dt); if (resolveWalls(c, path.corridor) > 0.5) { if (t - (wT.get(c) ?? -9) > 1 && (kind !== 'solo' || t > 5)) wall++; /* solo：コーナーの途中から始まる場面（袖ヶ浦）は、止まった車の 260m 手前で、どの AI でも外へ出る。始めの 5 秒は数えない */ wT.set(c, t); } }
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
      const p = cars[i], q = cars[j];
      if (Math.abs(p.x - q.x) < 8 && Math.abs(p.z - q.z) < 8 ){ const r = collideCars(p, q); top = Math.max(top, r / Math.min(p.spec.mass, q.spec.mass)); const id = i * 99 + j; if (r > 0.05) { if (t - (hT.get(id) ?? -9) > 1) hits++; hT.set(id, t); } }
    }
  }
  const stuck = Math.max(...ais.map((e) => e.mx)), dist = ais.map((e) => Math.round(e.d));
  return { hits, stuck, dist, top, wall, text: `接触 ${hits}${hits ? `（最も強い ${(top * 3.6).toFixed(0)}km/h）` : ''}  立ち往生の最長 ${stuck.toFixed(1)}s  進んだ距離 ${dist.join('/')}m${wall ? '  壁 ' + wall : ''}` };
}
