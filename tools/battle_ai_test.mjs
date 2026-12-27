// バトル（街・峠・南横浜・尼崎・ニュル北）の相手の AI を、プレイヤー役の AI と走らせて測る
//   node tools/battle_ai_test.mjs          … 最新の AI（raceBattleAI。ゲームと同じ）
//   --oldai：前の AI（RaceAI）　KEYS=haruna_,yk_：コースを絞る（前方一致）　SH=0/4：4 つに分けて同時に走らせる　DEF=0.08：プレイヤー役の遅さ　HEAT=0：白熱を切る　N=2：1 コースの相手の数　VERBOSE=1
//   場面 chase：ライバルが 12m 後ろから、DEF だけ遅いプレイヤー役を追う（抜けるか・当てないか）　場面 grid：ゲームと同じ横並びのスタンディングスタート（プレイヤー役は同じ速さ）
// 合格：抜けなくなった（最後まで走りきれない）戦が無く、接触が平均 1.5 回以下
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { HarunaGround } from '../src/physics/touge.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';
import { updateDraft } from '../src/physics/draft.js';
import { RaceAI } from '../src/ai.js';
import { raceBattleAI } from '../src/modes/rivalbattle.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
import { gridLat } from '../src/data/rivalmeta.js';

const E = process.env, OLD = process.argv.includes('--oldai'), DEF = +(E.DEF ?? 0.08), N = +(E.N || 2), [sh, sn] = (E.SH || '0/1').split('/').map(Number);
const keys = (E.KEYS || 'speedway_,wgp_,rikkyo_,higashi_,sunshine_,minami_,higashiguchi_,scround_,haruna_s,ama_,yk_').split(',');
const area = (k) => (/^haruna/.test(k) ? '峠' : /^yk_/.test(k) ? '南横浜' : /^ama_/.test(k) ? '尼崎' : /^nring/.test(k) ? 'ニュル' : /^(speedway|wgp|rikkyo)/.test(k) ? '西池袋' : '東池袋');
const hg = new HarunaGround(), PH = 1 / 480, FR = 1 / 60, SUB = 8, acc = {}, MAXT = +(E.MAXT || 400);
const seeded = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const L = LAYOUTS.filter((l) => keys.some((k) => l.key.startsWith(k))).filter((_, i) => i % sn === sh);
let bad = 0;
for (const [li, l] of L.entries()) for (const sc of ['chase', 'grid']) for (let q = 0; q < N; q++) {
  const path = getCoursePath(l), pool = ALL_RIVALS.filter((r) => /^haruna/.test(l.key) ? r.area === 'haruna' : /^yk/.test(l.key) ? r.area === 'yokohama' : /^nring/.test(l.key) ? r.area === 'nring' : !r.area || r.area === 'west' || r.area === 'east');
  const r = (pool.length ? pool : ALL_RIVALS)[(li * 7 + q * 5 + sh * 3) % (pool.length || ALL_RIVALS.length)];
  const mk = () => new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ...(path.open ? { ground: hg } : {}) }), P = mk(), R = mk();
  const s0 = path.open ? path.startS : 0, lat = gridLat(path.hw[0], l.key), chase = sc === 'chase';
  for (const [c, d, x] of [[P, -9, chase ? 0 : lat], [R, chase ? -21 : -9, chase ? 0 : -lat]]) { const p = path.posAt(s0 + d, x); c.place(p.x, p.z, p.h, 0); }
  const rand = seeded(li * 100 + q * 10 + 7), aR = OLD ? new RaceAI(R, path, r.skill, { margin: r.margin, rand }) : raceBattleAI(R, path, r, { rand, heat: E.HEAT !== '0' });
  const aP = new RaceAI(P, path, r.skill, { margin: 0.8, mistakes: false, craft: false, hwPlan: true, paceK: chase ? 1 - DEF : 1 });
  const need = (path.open ? path.raceLen : path.length), W = (d) => { if (path.open) return d; const Q = path.length; return d > Q / 2 ? d - Q : d < -Q / 2 ? d + Q : d; };
  const st = [P, R].map((c) => ({ c, h: -1, s: path.project(c.x, c.z, -1).s, d: 0 })); st[0].d = -9; st[1].d = chase ? -21 : -9;
  let t = 0, hit = 0, hard = 0, wall = 0, last = -9, pass = 0, lead = 0, tw = -9;
  while (t < MAXT && st[0].d < need && st[1].d < need) {
    aP.update(FR, [R]); P.aiProf = null; aR.update(FR, [P]); updateDraft([P, R], FR);
    for (let k = 0; k < SUB; k++) {
      const v = R.speed; P.step(PH); R.step(PH); resolveWalls(P, path.corridor);
      if (resolveWalls(R, path.corridor) > 0 && v > 3 && t - tw > 1) { wall++; tw = t; }
      if (Math.hypot(P.x - R.x, P.z - R.z) < 8) { const j = collideCars(P, R) / R.spec.mass; if (j > 0.05 && t - last > 1) { hit++; last = t; } if (j > 2) hard = 1; }
    }
    t += FR; for (const a of st) { const p = path.project(a.c.x, a.c.z, a.h); a.h = p.i; a.d += W(p.s - a.s); a.s = p.s; }
    const g = st[1].d - st[0].d, n = g > 2 ? 1 : g < -2 ? -1 : lead; if (n !== lead) { if (lead) pass++; lead = n; }
  }
  const done = t < MAXT, k = `${area(l.key)} ${sc}`, a = (acc[k] ||= { n: 0, win: 0, hit: 0, hard: 0, wall: 0, sw: 0, dnf: 0 });
  a.n++; a.win += st[1].d > st[0].d; a.hit += hit; a.hard += hard; a.wall += wall; a.sw += pass; a.dnf += !done; if (!done) bad++;
  if (E.VERBOSE || !done) console.log(l.key.padEnd(18), sc, r.id.padEnd(12), `${t.toFixed(1)}s 差 ${(st[1].d - st[0].d).toFixed(0)}m 入替 ${pass} 接触 ${hit} 壁 ${wall}${done ? '' : ' 走りきれない'}`);
}
let H = 0, M = 0;
for (const [k, a] of Object.entries(acc)) { H += a.hit; M += a.n; console.log(`${k.padEnd(12)} ${a.n}戦 ライバルが前 ${a.win} 入替 ${(a.sw / a.n).toFixed(2)} 接触 ${(a.hit / a.n).toFixed(2)} 強い ${a.hard} 壁 ${(a.wall / a.n).toFixed(2)} 走りきれない ${a.dnf}`); }
const ok = !bad && H / M <= 1.5; console.log(ok ? 'OK' : 'NG'); process.exit(ok ? 0 : 1);
