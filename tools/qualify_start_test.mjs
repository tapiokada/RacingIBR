// 予選の走り出し（最終コーナーから。src/modes/common.js の lastCornerStart）：AI に走らせて、1 周目と 2 周目のタイムの差を見る（国内 6 サーキット）
// usage: node tools/qualify_start_test.mjs   KEYS=tsukuba_2000,sugo_gp CARS=86-GR,GT3-997（既定は 86-GR、86-GR のレーシングタイヤ 86-GR+m、第五部のレース車 RACE）   OLD=1（前の、ラインの 110m 手前に止まった所から）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { CARS } from '../src/data/cars.js';
import { RACE_CAR_ID, RACE_KIT } from '../src/data/racecar.js';
import { LapTracker, lastCornerStart, warmCar } from '../src/modes/common.js';

const E = process.env, dt = 1 / 500; let ng = 0;
for (const key of (E.KEYS || 'tsukuba_2000,suzuka_gp,fuji_gp,sodegaura_gp,motegi_gp,sugo_gp').split(',')) for (const id of (E.CARS || '86-GR,86-GR+m,RACE').split(',')) {
  const L = LAYOUTS.find((l) => l.key === key), path = getCoursePath(L), ground = new CircuitGround(CIRCUITS[L.course.circuit]);
  const [car, tire] = id === 'RACE' ? [RACE_CAR_ID] : id.split('+');
  const eq = id === 'RACE' ? { ...CARS[car].stock, tire: 'tire_race_m', transmission: 'tm_full', lightweight: 'lw_3', wheel: 'wh_forged', tirewidth: 'tw_20', engtune: 'et_1', ...RACE_KIT } : { ...stockEquip(car), ...(tire ? { tire: `tire_race_${tire}` } : {}) };
  const c = new Vehicle(buildSpec(car, eq), { auto: true, ground });
  const Q = E.OLD ? { s: path.length - 110, v: 0, lat: -2.5 } : lastCornerStart(path, c.spec), q = path.posAt(Q.s, Q.lat);
  c.place(q.x, q.z, q.h, Q.v); if (!E.OLD) warmCar(c);
  const ai = new RaceAI(c, path, 0.9, { level: 'pro', mistakes: false }), tr = new LapTracker(path, Q.s - path.length), vl = [];
  let wall = 0, prev = 0, wide = -9;
  for (let t = 0, k = 0; tr.laps.length < 2 && t < 500; t += dt) {
    if (k++ % 8 === 0) {
      ai.update(dt * 8, []); tr.update(c, t); if (t < 12) { const p = path.project(c.x, c.z); wide = Math.max(wide, Math.abs(p.lat) - path.hw[p.i]); }
      if (!tr.started && tr.dist >= 0) { tr.start(t); tr.dist = 0; tr.prevS = null; vl.push(c.speed * 3.6); }
      if (tr.laps.length > prev) { prev = tr.laps.length; vl.push(c.speed * 3.6); }
    }
    c.step(dt); if (resolveWalls(c, path.corridor) > 0) wall++;
  }
  const d = tr.laps[0] - tr.laps[1], ok = Math.abs(d) <= 0.6 && !wall && wide < 1; if (!ok) ng++;
  console.log(`${ok ? 'OK ' : 'NG '} ${key} ${id}  ラインの ${(path.length - Q.s).toFixed(0)}m 手前から ${(Q.v * 3.6).toFixed(0)}km/h  1周目 ${tr.laps[0]?.toFixed(2)}  2周目 ${tr.laps[1]?.toFixed(2)}  差 ${d.toFixed(2)} 秒  ラインの速さ ${vl.slice(0, 2).map((x) => x.toFixed(0)).join(' / ')}km/h  はみ出し ${Math.max(0, wide).toFixed(1)}m${wall ? ' 壁 ' + wall : ''}`);
}
if (ng && !E.OLD) { console.log(`不合格 ${ng}`); process.exit(1); }
