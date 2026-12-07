// 南横浜のコース（TIME ATTACK・ARCADE）を AI で 1 周：路面の凸凹で車が浮かないか（浮いた時間・回数）と周回タイム
// usage: node tools/yokohama/course_bump_test.mjs [courseKey ...]（既定は全コースの順走）。CAR=車種、FULL=1 でフルチューン
import { LAYOUTS } from '../../src/data/map.js';
import { getCoursePath, resolveWalls } from '../../src/physics/track.js';
import { YokoGround } from '../../src/render/yokohama.js';
import { buildSpec, stockEquip } from '../../src/physics/spec.js';
import { Vehicle } from '../../src/physics/vehicle.js';
import { RaceAI } from '../../src/ai.js';
import { SPECIAL_SETS } from '../../src/data/dealer.js';
const dt = 1 / 500, carId = process.env.CAR || 'R35-GTR';
let eq = stockEquip(carId);
if (process.env.FULL) { const s = SPECIAL_SETS.find((x) => x.name === 'フルチューン'); eq = { ...eq, ...s.cats, turbo: s.turbo }; eq.intercooler ||= 'ic_large'; }
const keys = process.argv.slice(2).length ? process.argv.slice(2) : LAYOUTS.filter((L) => L.key.startsWith('yk_') && L.key.endsWith('_f')).map((L) => L.key);
const ground = new YokoGround();
for (const key of keys) {
  const L = LAYOUTS.find((l) => l.key === key), path = getCoursePath(L);
  const car = new Vehicle(buildSpec(carId, eq, null), { auto: true, ground });
  const p = path.posAt(-20, 0); ground.refY = null; car.place(p.x, p.z, p.h, 0, p.y ?? null);
  const ai = new RaceAI(car, path, 1.0, { mistakes: false });
  let t = 0, dist = -20, prevS = null, hint = -1, air = 0, airN = 0, inAir = false, vmax = 0, worst = null, hits = 0;
  while (t < 400 && dist < path.length) {
    ai.update(dt, []);
    ground.refY = car.y;
    car.step(dt);
    if (resolveWalls(car, path.corridor) > 0) { hits++; if (process.env.V && hits % 50 === 1) console.log('   wall at s', Math.round(path.project(car.x, car.z, hint).s), Math.round(car.speed * 3.6) + 'km/h'); }
    t += dt;
    const pr = path.project(car.x, car.z, hint); hint = pr.i;
    if (prevS != null) { let ds = pr.s - prevS; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) dist += ds; }
    prevS = pr.s;
    vmax = Math.max(vmax, car.speed * 3.6);
    if (car.air > 0.05) { if (!inAir) { airN++; inAir = true; if (process.env.V) console.log('   air at s', Math.round(pr.s), 'lat', pr.lat.toFixed(1), Math.round(car.speed * 3.6) + 'km/h', 'y', car.y.toFixed(2), 'gnd', ground.h(car.x, car.z).toFixed(2)); } air += dt; if (!worst || car.air > worst.a) worst = { a: +car.air.toFixed(2), s: Math.round(pr.s), kmh: Math.round(car.speed * 3.6) }; } else inAir = false;
  }
  console.log(`${key.padEnd(16)} ${carId}${process.env.FULL ? '(full)' : ''} lap ${t.toFixed(1)}s ${dist >= path.length ? '' : '(未完 ' + Math.round(dist) + 'm)'} vmax ${vmax | 0}km/h  浮いた回数 ${airN} 合計 ${air.toFixed(2)}s 最長 ${worst ? JSON.stringify(worst) : '-'} 壁 ${hits}`);
}
