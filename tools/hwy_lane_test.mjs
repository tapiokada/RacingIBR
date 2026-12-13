// 首都高を流すライバル（RaceAI の laneK）：車線の中央を走るか・壁に当たらないか
// node tools/hwy_lane_test.mjs
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI, laneLat } from '../src/ai.js';
import { lanePose, LanePath, SHINKAN, shinkanNet, CircuitGround, circuitCorridor } from '../src/physics/circuit.js';
const dt = 1 / 500;
let bad = 0;
const net = shinkanNet(), skCorr = circuitCorridor(net), skGround = new CircuitGround(net);
const PATHS = [
  ...['c1_outer', 'c1_inner'].map((key) => { const path = getCoursePath(LAYOUTS.find((l) => l.key === key)); return { key, path, corr: path.corridor, s0: 50 }; }),
  ...['CW', 'CCW'].flatMap((m) => [300, 9000].map((s0) => ({ key: `新環状${m}@${s0}`, path: new LanePath(SHINKAN[m], skCorr), corr: skCorr, ground: skGround, s0 }))),
];
for (const { key, path, corr, ground, s0 } of PATHS) {
  for (const k of [0, 1, null]) for (const kmh of [90, 140]) {
    const car = new Vehicle(buildSpec('80-Supra', stockEquip('80-Supra')), { auto: true, ...(ground ? { ground } : {}) });
    const p = lanePose(path.C, s0); car.place(p.x, p.z, p.h, kmh / 3.6, p.y);
    const ai = new RaceAI(car, path, 0.9, { vmax: kmh / 3.6, mistakes: false, level: 'mid' }); ai.laneK = k;
    let hits = 0, err = 0, n = 0, hint = -1, dist = 0, mid = 0;
    for (let t = 0; t < 90 && (!path.open || path.project(car.x, car.z, hint).s < path.length - 300); t += dt) {
      ai.update(dt, []); car.step(dt); if (resolveWalls(car, corr) > 0) hits++;
      dist += car.vu * dt;
      if (((t / dt) | 0) % 50 === 0 && t > 3) { const pr = path.project(car.x, car.z, hint); hint = pr.i; n++; if (k != null) err += Math.abs(pr.lat - laneLat(path.hw[pr.i], k)); if (Math.abs(pr.lat) < 0.6) mid++; }
    }
    const e = k != null ? err / n : NaN, ok = k == null || (e < 0.6 && hits < 50); // 壁への接触は 0.1 秒未満（ライン取りどおりでもかする所がある）
    if (!ok) bad++;
    console.log(key, 'lane', k ?? 'line', kmh + 'km/h', 'dist', (dist / 1000).toFixed(1) + 'km', 'lane err', isNaN(e) ? '-' : e.toFixed(2) + 'm', 'center', (100 * mid / n).toFixed(0) + '%', 'wall', hits, ok ? 'OK' : 'NG');
  }
}
process.exit(bad ? 1 : 0);
