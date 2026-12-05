// usage: node tools/shinkan_offset_test.mjs <車線> <s0> <s1> <km/h> [横の位置,…]：車線を横の位置を固定して高速で走らせ、路面からの浮き・物理の破綻（NaN）を調べる
import { SHINKAN, shinkanNet, CircuitGround, circuitCorridor, LanePath } from '../src/physics/circuit.js';
import { resolveWalls } from '../src/physics/track.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { CARS } from '../src/data/cars.js';
const net = shinkanNet(), ground = new CircuitGround(net), corr = circuitCorridor(net);
const [k, s0, s1, kmh] = process.argv.slice(2);
const C = SHINKAN[k], path = new LanePath(C, corr);
for (const off of (process.argv[6] || "-4,-3,-2,-1,0,1,2,3,4").split(",").map(Number)) {
  const car = new Vehicle(buildSpec('86-GR', CARS['86-GR'].stock), { auto: true, ground });
  const p = path.posAt(+s0, off); car.place(p.x, p.z, p.h, +kmh / 3.6, p.y);
  let hint = -1, maxDy = 0, at = 0, hits = 0, bad = false, maxLat = 0;
  for (let n = 0; n < 500 * 3000; n++) {
    const pr = path.project(car.x, car.z, hint); hint = pr.i;
    const tg = path.posAt(pr.s + 25, off);
    let a = Math.atan2(tg.x - car.x, tg.z - car.z) - car.h; a = Math.atan2(Math.sin(a), Math.cos(a));
    car.input.steer = Math.max(-1, Math.min(1, -a * 3)); car.input.throttle = car.speed * 3.6 < +kmh ? 1 : 0; car.input.brake = 0;
    car.step(1 / 500); if (resolveWalls(car, corr) > 0) hits++;
    if (!Number.isFinite(car.y) || !Number.isFinite(car.speed)) { bad = true; break; }
    const e = car.y - path.posAt(pr.s, pr.lat).y; if (Math.abs(e) > Math.abs(maxDy)) { maxDy = e; at = pr.s; }
    maxLat = Math.max(maxLat, Math.abs(pr.lat - off));
    if (pr.s > +s1) break;
  }
  const bigs = []; console.log(`off ${off}: ${bad ? 'NaN!' : 'ok'} 高さの差 ${maxDy.toFixed(2)}m @${at.toFixed(0)}  壁${hits}  横ずれ${maxLat.toFixed(1)}`);
}
