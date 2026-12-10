// 段階4の検証：ニュル24h で、速い車（後ろ）が遅い車（前）に追いついて抜くまでを、いまの回避（OVT=0）と追い抜きの計画（OVT=1）で比べる。
// 車同士の衝突（collideCars）あり。AI はゲームと同じく 1/60 秒ごと、物理は 1/500 秒。スタート地点をいくつか変えて走らせる
// usage: node tools/nring_overtake.mjs   （FAST=nr_dieter SLOW=nr_lena LEVEL=super STARTS=500,3000,... GAP=60）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
const L = LAYOUTS.find((l) => l.key === 'nring_24h'), base = getCoursePath(L), g = new CircuitGround(CIRCUITS.nring_24h);
const E = process.env, LEVEL = E.LEVEL || 'super', GAP = +(E.GAP || 60), dt = 1 / 500, AIN = Math.round(500 / 60);
const R = (id) => ALL_RIVALS.find((x) => x.id === id);
const fastR = R(E.FAST || 'nr_dieter'), slowR = R(E.SLOW || 'nr_lena');
const STARTS = (E.STARTS || '1500,2500,4500,6500,8500,10500,12500,14500,16500,18500,20500,22500').split(',').map(Number);
function run(s0, ovt) {
  const mk = (r, s, lat) => {
    const car = new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ground: g });
    const ai = new RaceAI(car, base, r.skill, { level: LEVEL, rid: r.id, margin: r.margin, mistakes: false, overtake: ovt });
    const p = ai.path.posAt(s, ai.path.lineOff[ai.path.project(base.posAt(s, 0).x, base.posAt(s, 0).z, -1).i]); car.place(p.x, p.z, p.h, 30);
    return { r, car, ai, hint: -1, prev: null, dist: s };
  };
  const S = mk(slowR, s0 + GAP, 0), F = mk(fastR, s0, 0), cars = [F, S], path = F.ai.path;
  let t = 0, k = 0, contacts = 0, contactT = 0, lastC = -9, walls = 0, tClose = null, tPass = null, behindT = 0;
  const prog = (c) => { const pr = path.project(c.car.x, c.car.z, c.hint); c.hint = pr.i; if (c.prev != null) { let ds = pr.s - c.prev; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) c.dist += ds; } c.prev = pr.s; };
  while (t < 240) {
    if (k++ % AIN === 0) { F.ai.update(AIN * dt, [S.car]); S.ai.update(AIN * dt, [F.car]); }
    for (const c of cars) { c.car.step(dt); if (resolveWalls(c.car, path.corridor) > 0) walls++; }
    const hit = Math.abs(F.car.x - S.car.x) < 8 && Math.abs(F.car.z - S.car.z) < 8 ? collideCars(F.car, S.car) : 0;
    if (hit > 0) contactT += dt;
    if (hit > 0 && t - lastC > 0.5) { contacts++; if (E.TRACE) { const pf = path.project(F.car.x, F.car.z, -1), ps = path.project(S.car.x, S.car.z, -1); console.log(`contact t${t.toFixed(1)} s${(pf.s / 1000).toFixed(2)}km ds${(ps.s - pf.s).toFixed(1)} latF${(pf.lat - path.lineOff[pf.i]).toFixed(2)} latS${(ps.lat - path.lineOff[ps.i]).toFixed(2)} vF${(F.car.speed * 3.6) | 0} vS${(S.car.speed * 3.6) | 0} plan${F.ai.plan ? F.ai.plan.c : '-' + (F.ai.why || '')} best${F.ai.lastBest ? F.ai.lastBest.c + '@' + F.ai.lastBest.d0 : '-'} offT${F.ai.offTarget.toFixed(2)} hw${path.hw[pf.i].toFixed(1)} sep${F.ai.cands ? F.ai.cands[0].sep[pf.i].toFixed(1) + '/' + F.ai.cands[1].sep[pf.i].toFixed(1) : ''}`); } }
    if (hit > 0) lastC = t;
    t += dt;
    if (k % 50 === 0) {
      for (const c of cars) prog(c);
      const gap = S.dist - F.dist;
      if (tClose == null && gap < 15) tClose = t;
      if (tClose != null && tPass == null && gap > 0) behindT += 50 * dt;
      if (tPass == null && gap < -(F.car.spec.car.length + 4)) tPass = t;
      if (tPass != null && t > tPass + 10) break;
    }
  }
  return { s0, close: tClose?.toFixed(1), pass: tPass?.toFixed(1), behind: +behindT.toFixed(1), contacts, contactT: +contactT.toFixed(2), wallSteps: walls };
}
for (const ovt of (E.MODES || '0,1').split(',').map(Number)) {
  const rows = STARTS.map((s) => run(s, !!ovt));
  const passed = rows.filter((r) => r.pass);
  console.log(`OVT=${ovt}`, 'passed', passed.length + '/' + rows.length, 'avg stuck-behind', (passed.reduce((a, r) => a + r.behind, 0) / Math.max(1, passed.length)).toFixed(1) + 's', 'contacts', rows.reduce((a, r) => a + r.contacts, 0), 'contactT', rows.reduce((a, r) => a + r.contactT, 0).toFixed(1) + 's');
  for (const r of rows) console.log('  ', JSON.stringify(r));
}
