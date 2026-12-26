// 招待レース（SAKABE 2周・8台）を AI だけで走らせて、自分の車×腕前の順位を見る：B=0,1,2 SK=0.90,0.93,0.95 SEEDS=1,2 node tools/kansai_race.mjs（1戦 約20秒）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';
import { updateDraft } from '../src/physics/draft.js';
import { RacePlanAI } from '../src/ai_race.js';
import { RIVAL_BY_ID } from '../src/data/rivals.js';
import { CARS } from '../src/data/cars.js';
import { KANSAI_RACE, KANSAI_BOSS } from '../src/data/kansai.js';
import { kansaiField, kansaiMatch, MATCH_SKILL } from '../src/data/kansaiRace.js';
import { matchSpec, soloLap } from '../src/modes/kansaiLap.js';
const E = process.env, st = (id, o) => [id, { ...CARS[id].stock, ...o }];
export const BUILDS = [
  ['86 街仕様（約60万円）', ...st('86-GR', { tire: 'tire_high', suspension: 'sus_street', muffler: 'muf_sport', brake: 'brk_pad', boreup: 'bore_1', lightweight: 'lw_2' })],
  ['86 戦利品で固めた', ...st('86-GR', { tire: 'tire_s', suspension: 'sus_full', muffler: 'muf_straight', brake: 'brk_big', boreup: 'bore_2', turbo: 'tb_large', intercooler: 'ic_front', lightweight: 'lw_4', aero: 'aero_full', wheel: 'wh_plus1_forged', transmission: 'tm_full' })],
  ['R34 純正＋ハイグリップ', ...st('R34-GTR', { tire: 'tire_high' })],
  ['86 純正＋ハイグリップ', ...st('86-GR', { tire: 'tire_high' })],
  ['SWIFT-S 純正', ...st('SWIFT-S', {})],
];
const L = LAYOUTS.find((l) => l.key === KANSAI_RACE), path = getCoursePath(L), gr = new CircuitGround(CIRCUITS[L.course.circuit]), dt = 1 / 240;
export function race([, c, eq], skill, seed, { lap0 = null, grid = 0 } = {}) {
  let x = seed * 977; const R0 = Math.random;
  const solo = (sk) => { const J = soloLap(path, buildSpec(c, eq), sk); let r; while (!(r = J.next()).done); return r; }, r0 = solo(MATCH_SKILL), rq = solo(skill);
  Math.random = () => { x = (x + 0x6d2b79f5) >>> 0; let t = x; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const ids = kansaiField(seed), M = kansaiMatch(ids, r0.value, lap0 ?? r0.value), order = [...ids].sort((a, b) => M[a].lap - M[b].lap); grid = grid || 1 + order.filter((id) => M[id].lap < rq.value).length; order.splice(grid - 1, 0, 'me'); // 0：予選（1台だけのラップ）の順
  const lat = Math.min(2.8, path.hw[0] - 1.6);
  const cars = order.map((id, k) => {
    const r = RIVAL_BY_ID[id], me = id === 'me', car = new Vehicle(me ? buildSpec(c, eq) : matchSpec(buildSpec(r.car, r.parts, r.setup || null), M[id].q), { auto: true, ground: gr }), s = -10 - k * 8, p = path.posAt(s, (k % 2 ? 1 : -1) * lat);
    car.place(p.x, p.z, p.h, 0);
    return { id, car, d: s, s: s + path.length, h: -1, fin: null, wall: 0, ai: new RacePlanAI(car, path, me ? skill : r.skill, { margin: me ? 0.6 : r.margin, rid: me ? undefined : id, calm: me ? 0.7 : r.calm, hazard: true, racecraft: true }) };
  });
  let t = 0;
  for (let k = 0; t < 620 && cars.some((q) => q.fin == null); k++) {
    if (k % 4 === 0) { for (const q of cars) q.ai.update(1 / 60, cars.filter((y) => y !== q).map((y) => y.car)); updateDraft(cars.map((q) => q.car), 1 / 60); }
    for (const q of cars) { q.car.step(dt); if (resolveWalls(q.car, path.corridor) > 0) q.wall++; }
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) { const a = cars[i].car, b = cars[j].car; if (Math.abs(a.x - b.x) < 8 && Math.abs(a.z - b.z) < 8) collideCars(a, b); }
    t += dt;
    if (k % 4 === 0) for (const q of cars) { const u = path.project(q.car.x, q.car.z, q.h); q.h = u.i; let e = u.s - q.s; if (e < -path.length / 2) e += path.length; if (e > path.length / 2) e -= path.length; q.d += e; q.s = u.s; if (q.fin == null && q.d >= 2 * path.length) q.fin = t; }
  }
  Math.random = R0;
  const F = [...cars].sort((a, b) => (a.fin ?? 1e9 - a.d) - (b.fin ?? 1e9 - b.d)), me = cars.find((q) => q.id === 'me'), boss = cars.find((q) => q.id === KANSAI_BOSS);
  return { pos: F.indexOf(me) + 1, boss: F.indexOf(boss) + 1, gap: (me.fin ?? 999) - (boss.fin ?? 999), lap: r0.value, q: rq.value, grid, F };
}
if (process.argv[1]?.endsWith('kansai_race.mjs')) for (const b of (E.B || '0,1,2').split(',')) for (const sk of (E.SK || '0.90,0.93,0.95').split(',')) for (const sd of (E.SEEDS || '1,2').split(',')) {
  const t0 = Date.now(), r = race(BUILDS[b], +sk, +sd, { lap0: E.LAP0 ? +E.LAP0 : null, grid: +(E.GRID || 0) });
  console.log(`${BUILDS[b][0]}　腕前 ${sk}　種 ${sd}：${r.pos}位（コテツ ${r.boss}位・差 ${r.gap >= 0 ? '+' : ''}${r.gap.toFixed(1)}秒）　単独 ${r.lap.toFixed(1)}s・予選 ${r.q.toFixed(1)}s ${r.grid}番手　${r.F.map((q) => `${q.id.replace('am_', '')} ${q.fin?.toFixed(0)}`).join(' ')}　${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
