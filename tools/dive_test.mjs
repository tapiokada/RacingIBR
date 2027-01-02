// 突っ込み（ブレーキで並ぶ。src/ai_race.js の DIVE）：コーナーで速いライバルが、遅い車を後ろから追う
//   node tools/dive_test.mjs        … 速い組（6 コース × 2 戦。突っ込みあり・なし）
//   ALL=1 N=4 node tools/dive_test.mjs … 18 コース × 4 戦　　DEF=0.08（遅さ）　BLIND=1（相手は並ばれても場所を空けない）
import { LAYOUTS } from '../src/data/map.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { HarunaGround } from '../src/physics/touge.js';
import { YokoGround } from '../src/render/yokohama.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';
import { updateDraft } from '../src/physics/draft.js';
import { RaceAI } from '../src/ai.js';
import { RacePlanAI, DIVE } from '../src/ai_race.js';
import { raceBattleAI, TOUGE_PLAN } from '../src/modes/rivalbattle.js';

const E = process.env, N = +(E.N || 2), DEF = +(E.DEF || 0.08), hg = new HarunaGround();
const KEYS = E.KEYS ? E.KEYS.split(',') : E.ALL ? 'speedway_f,rikkyo_f,higashi_f,minami_f,higashiguchi_f,scround_f,haruna_s1_d,haruna_s2_d,ama_shioe_short_f,ama_shioe_long_f,ama_sakabe_f,yk_honmoku_f,yk_gp_f,yk_yamashita_f,yk_motomachi_f,yk_shinyama_f,yk_futo_f,yk_mm_f'.split(',')
  : 'scround_f,rikkyo_f,haruna_s2_d,yk_gp_f,yk_mm_f,yk_shinyama_f'.split(',');
const seeded = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

function run(key, li, q, dive) {
  const path = getCoursePath(LAYOUTS.find((l) => l.key === key)), open = path.open, yk = /^yk/.test(key), L = path.length;
  const pool = ALL_RIVALS.filter((r) => (/^haruna/.test(key) ? r.area === 'haruna' : yk ? r.area === 'yokohama' : r.area === 'west' || r.area === 'east')), r = pool[(li * 3 + q * 5 + 1) % pool.length];
  const mk = () => new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ...(open ? { ground: hg } : yk ? { ground: new YokoGround() } : {}) });
  const P = mk(), R = mk(), s0 = open ? path.startS : 0, W = (d) => (open ? d : d > L / 2 ? d - L : d < -L / 2 ? d + L : d);
  for (const [c, d] of [[P, -9], [R, -21]]) { const e = path.posAt(s0 + d, 0); c.place(e.x, e.z, e.h, 0, yk ? path.y?.[e.i] ?? null : undefined); }
  const o = { mistakes: false, hwPlan: true, paceK: 1 - DEF, margin: 0.8 };
  const aP = E.BLIND ? new RaceAI(P, path, r.skill, { ...o, craft: false }) : new RacePlanAI(P, path, r.skill, { ...o, level: 'mid', dive: false, ...(open ? TOUGE_PLAN : {}) });
  const aR = raceBattleAI(R, path, r, { rand: seeded(li * 100 + q * 10 + 7), level: 'mid' }); aR.bDiveOn = dive;
  const need = open ? Math.min(path.raceLen, 3500) : Math.min(L * Math.max(1, Math.round(3500 / L)), 6500);
  const st = [P, R].map((c, i) => ({ c, h: -1, s: path.project(c.x, c.z, -1).s, d: i ? -21 : -9 }));
  let t = 0, hit = 0, hard = 0, last = -9;
  while (t < 330 && st[0].d < need && st[1].d < need) {
    aP.update(1 / 60, E.BLIND ? [] : [R]); P.aiProf = null; aR.update(1 / 60, [P]); updateDraft([P, R], 1 / 60); // ライバルからは、プレイヤーと同じく相手の計画は見えない
    for (let k = 0; k < 4; k++) {
      P.step(1 / 240); R.step(1 / 240); resolveWalls(P, path.corridor); resolveWalls(R, path.corridor);
      if (Math.hypot(P.x - R.x, P.z - R.z) < 8) { const j = collideCars(P, R) / R.spec.mass; if (j > 0.05 && t - last > 1) { hit++; last = t; } if (j > 2) hard = 1; }
    }
    t += 1 / 60; for (const a of st) { const p = path.project(a.c.x, a.c.z, a.h); a.h = p.i; a.d += W(p.s - a.s); a.s = p.s; }
  }
  return { pass: st[1].d > st[0].d, hit, hard, n: aR.diveN || [0, 0, 0] };
}
const sum = {};
for (const dive of [false, true]) {
  const R = []; KEYS.forEach((k, li) => { for (let q = 0; q < N; q++) R.push(run(k, li, q, dive)); });
  const s = (sum[dive] = { n: R.length, pass: R.filter((x) => x.pass).length, hit: R.reduce((a, x) => a + x.hit, 0), hard: R.reduce((a, x) => a + x.hard, 0), go: [0, 1, 2].map((i) => R.reduce((a, x) => a + x.n[i], 0)) });
  console.log(`突っ込み${dive ? 'あり' : 'なし'}：${s.n}戦　前でゴール ${s.pass}　接触 ${s.hit}回（強い ${s.hard}戦）　仕掛けた ${s.go[0]}・前に出た/曲がり終えた ${s.go[1]}・引いた ${s.go[2]}`);
}
const a = sum[false], b = sum[true], ok = DIVE.on && b.go[0] > 0 && a.go[0] === 0 && b.pass >= a.pass && b.hard <= a.hard && b.hit <= a.hit + Math.max(3, a.n * 0.25);
console.log(ok ? 'OK' : 'NG'); process.exit(ok ? 0 : 1);
