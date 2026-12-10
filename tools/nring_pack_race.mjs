// 段階4の検証（全車）：ニュル24h を 8 台で 1 周。速い車ほど後ろのグリッド（逆順）に並べ、追い抜きなし（OVT=0）とあり（OVT=1）で比べる。
// 車同士の衝突あり。AI はゲームと同じく 1/60 秒ごと、物理は 1/500 秒。
// usage: node tools/nring_pack_race.mjs   （LEVEL=super|special  MODES=0,1  IDS=id1,id2,...  LAPS=1）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
const E = process.env, LEVEL = E.LEVEL || 'super', LAPS = +(E.LAPS || 1), dt = 1 / 500, AIN = Math.round(500 / 60);
const L = LAYOUTS.find((l) => l.key === 'nring_24h'), base = getCoursePath(L), g = new CircuitGround(CIRCUITS.nring_24h);
// 既定：ニュルのライバル 7 人＋ゼロ。遅い順に前から並べる（単独のラップタイムの順）
const IDS = (E.IDS || 'nr_lukas,nr_felix,nr_lena,nr_jonas,nr_hanna,nr_timo,zero,nr_dieter').split(',');
function run(ovt) {
  const cars = IDS.map((id, k) => {
    const r = ALL_RIVALS.find((x) => x.id === id);
    const car = new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ground: g });
    const ai = new RaceAI(car, base, r.skill, { level: LEVEL, rid: r.id, margin: r.margin, mistakes: false, overtake: ovt });
    const s = -k * 14, lat = k % 2 ? 2 : -2; // 2 列のグリッド（14m おき）
    const p = base.posAt(s, lat); car.place(p.x, p.z, p.h, 0);
    return { id, car, ai, hint: -1, prev: null, dist: s, fin: null, walls: 0 };
  });
  const path = cars[0].ai.path;
  const prog = (c) => { const pr = path.project(c.car.x, c.car.z, c.hint); c.hint = pr.i; if (c.prev != null) { let d = pr.s - c.prev; if (d < -path.length / 2) d += path.length; if (d > path.length / 2) d -= path.length; if (Math.abs(d) < 30) c.dist += d; } c.prev = pr.s; };
  let t = 0, k = 0, contactT = 0, contacts = 0, passes = 0;
  const lastHit = new Map();
  let order = cars.map((c) => c.id).join();
  const goal = path.length * LAPS;
  while (t < 900 * LAPS && cars.some((c) => c.fin == null)) {
    if (k++ % AIN === 0) for (const c of cars) c.ai.update(AIN * dt, cars.filter((o) => o !== c).map((o) => o.car));
    for (const c of cars) { c.car.step(dt); if (resolveWalls(c.car, path.corridor) > 0 && c.fin == null) { c.walls++; if (E.WTRACE && c.walls % 200 === 1) { const pr = path.project(c.car.x, c.car.z, c.hint); console.log(`wall ${c.id} t${t.toFixed(1)} ${(pr.s / 1000).toFixed(2)}km v${(c.car.speed * 3.6) | 0} lat${(pr.lat - path.lineOff[pr.i]).toFixed(1)} hw${path.hw[pr.i].toFixed(1)} plan${c.ai.plan ? c.ai.plan.c : c.ai.retreat ? 'R' : '-'}`); } } }
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i].car, b = cars[j].car;
      if (Math.abs(a.x - b.x) < 8 && Math.abs(a.z - b.z) < 8 && collideCars(a, b) > 0 && cars[i].fin == null && cars[j].fin == null) {
        contactT += dt; const key = i * 99 + j;
        if (t - (lastHit.get(key) ?? -9) > 0.5) {
          contacts++;
          if (E.CTRACE) { const st = (c) => { const pr = path.project(c.car.x, c.car.z, c.hint); return `${c.id}@${(pr.s / 1000).toFixed(3)} lat${(pr.lat - path.lineOff[pr.i]).toFixed(1)} v${(c.car.speed * 3.6) | 0} ${c.ai.plan ? 'P' + c.ai.plan.c : c.ai.retreat ? 'R' : '-'}${c.ai.why || ''}`; }; console.log(`contact t${t.toFixed(1)} hw${path.hw[path.project(a.x, a.z, cars[i].hint).i].toFixed(1)}  ${st(cars[i])}  ${st(cars[j])}`); }
        }
        lastHit.set(key, t);
      }
    }
    t += dt;
    if (E.WATCH && k % 125 === 0 && t > +E.T0 && t < +E.T1) { const c = cars.find((x) => x.id === E.WATCH), pr = path.project(c.car.x, c.car.z, c.hint); console.log(`watch t${t.toFixed(2)} ${(pr.s / 1000).toFixed(3)}km v${(c.car.speed * 3.6) | 0} lat${(pr.lat - path.lineOff[pr.i]).toFixed(2)} offT${c.ai.offTarget.toFixed(2)} hw${path.hw[pr.i].toFixed(1)} lo${path.lineOff[pr.i].toFixed(1)} ${c.ai.plan ? 'P' + c.ai.plan.c + ' sep' + c.ai.cands[c.ai.plan.c].sep[pr.i].toFixed(1) + ' cl' + (c.ai.cands[c.ai.plan.c].lineOff[pr.i] - path.lineOff[pr.i]).toFixed(1) : c.ai.retreat ? 'R' : '-'} st${c.car.input?.steer?.toFixed(2)} th${c.car.input?.throttle?.toFixed(2)} br${c.car.input?.brake?.toFixed(2)}`); }
    if (k % 50 === 0) {
      for (const c of cars) { prog(c); if (c.fin == null && c.dist >= goal) c.fin = t; }
      const o2 = [...cars].sort((a, b) => b.dist - a.dist).map((c) => c.id).join();
      if (o2 !== order) { // 順位の入れ替わり（隣どうしの入れ替えの数）
        const A = order.split(','), B = o2.split(',');
        for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) if (B.indexOf(A[i]) > B.indexOf(A[j])) passes++;
        order = o2;
      }
    }
  }
  return { cars, passes, contacts, contactT, t };
}
for (const ovt of (E.MODES || '0,1').split(',').map(Number)) {
  const R = run(!!ovt);
  const fin = [...R.cars].sort((a, b) => (a.fin ?? 1e9) - (b.fin ?? 1e9) || b.dist - a.dist);
  console.log(`OVT=${ovt} ${LEVEL}  抜いた回数 ${R.passes}  接触 ${R.contacts} 回 ${R.contactT.toFixed(1)}s  壁 ${R.cars.reduce((a, c) => a + c.walls, 0)} steps`);
  console.log('   ' + fin.map((c, i) => `${i + 1}.${c.id} ${c.fin ? c.fin.toFixed(1) : '(' + (c.dist / 1000).toFixed(1) + 'km)'} w${c.walls}`).join('  '));
}
