// 首都高 新環状（1号羽田線・K1横羽線・B湾岸線・9号深川線）・浜崎橋JCT/江戸橋JCT の連絡路・大黒PA：
// 路面の高さの連続性と、AI が各車線（本線は全線）を走って完走できること、1周コース（TIME ATTACK）がつながっていることを確認する
// usage: node tools/shinkan_test.mjs [--quick]（--quick は本線を最初の 8km だけ）
import { SHINKAN, SK_RAMPS, SK_PA_RAMPS, shinkanNet, c1Net, CircuitGround, circuitCorridor, LanePath, CIRCUITS } from '../src/physics/circuit.js';
import { resolveWalls } from '../src/physics/track.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { CARS } from '../src/data/cars.js';
const quick = process.argv.includes('--quick');
let fail = 0;
const ok = (c, m) => { if (!c) fail++; console.log(c ? 'ok' : 'NG', m); };
const net = shinkanNet(), ground = new CircuitGround(net), corr = circuitCorridor(net);
const keys = ['CW', 'CCW', ...SK_RAMPS, 'RING', ...SK_PA_RAMPS];
// 路面の高さの段差（車線に沿って0.5mごと。その車線の高さの近くの路面）
for (const k of keys) {
  const C = SHINKAN[k]; let maxJump = 0, at = 0, prev = null;
  for (let i = 0; i < C.n - 1; i++) for (let f = 0; f < 4; f++) {
    const t = f / 4, x = C.x[i] + (C.x[i + 1] - C.x[i]) * t, z = C.z[i] + (C.z[i + 1] - C.z[i]) * t, yy = C.y[i] + (C.y[i + 1] - C.y[i]) * t;
    ground.refY = yy; const y = ground.h(x, z);
    if (prev != null && Math.abs(y - prev) > maxJump) { maxJump = Math.abs(y - prev); at = C.s[i]; }
    prev = y;
  }
  ok(maxJump < 0.15, `${k} ${C.length.toFixed(0)}m 路面の段差 最大${maxJump.toFixed(3)}m (s=${at.toFixed(0)})`);
}
ground.refY = null;
// 勾配
for (const k of ['CW', 'CCW', 'shinkan_cw', 'shinkan_ccw']) {
  const C = SHINKAN[k] || CIRCUITS[k]; let g = 0, at = 0;
  for (let i = 1; i < C.n; i++) { const d = C.s[i] - C.s[i - 1] || 1, v = Math.abs(C.y[i] - C.y[i - 1]) / d; if (v > g) { g = v; at = C.s[i]; } }
  ok(g < 0.09, `${k} 最大勾配 ${(g * 100).toFixed(1)}% (s=${at.toFixed(0)})`);
}
// 1周コース：点の間隔（つながっている）
for (const k of ['shinkan_cw', 'shinkan_ccw']) {
  const C = CIRCUITS[k]; let mx = 0;
  for (let i = 0; i < C.n; i++) { const j = (i + 1) % C.n; mx = Math.max(mx, Math.hypot(C.x[j] - C.x[i], C.z[j] - C.z[i])); }
  ok(mx < 3, `${k} ${(C.length / 1000).toFixed(1)}km 点の間隔 最大${mx.toFixed(2)}m`);
}
// AI 走行（連絡路・PA は 500Hz、本線は 250Hz）
for (const k of keys.filter((k) => k !== 'RING')) {
  const C = SHINKAN[k], path = new LanePath(C, corr), main = k === 'CW' || k === 'CCW', dt = main ? 1 / 250 : 1 / 500;
  const car = new Vehicle(buildSpec('86-GR', CARS['86-GR'].stock), { auto: true, ground });
  const p = path.posAt(5, 0); car.place(p.x, p.z, p.h, 40 / 3.6, p.y);
  const ai = new RaceAI(car, path, 0.85, { mistakes: false });
  const goal = main && quick ? 8000 : C.length - 15;
  let t = 0, hint = -1, hits = 0, maxOff = 0, done = false, vmax = 0, dy = 0, dyAt = 0;
  while (t < (main ? 3600 : 400)) {
    ai.update(dt); car.step(dt); if (resolveWalls(car, corr) > 0) hits++; t += dt;
    const pr = path.project(car.x, car.z, hint); hint = pr.i;
    maxOff = Math.max(maxOff, Math.abs(pr.lat)); vmax = Math.max(vmax, car.speed);
    const e = Math.abs(car.y - path.posAt(pr.s, 0).y); if (e > dy) { dy = e; dyAt = pr.s; }
    if (pr.s > goal) { done = true; break; }
  }
  ok(done && dy < 1.5, `${k}: ${done ? t.toFixed(1) + 's' : '未完走'}  壁${hits}  最大横ずれ${maxOff.toFixed(1)}m  路面との高さの差 最大${dy.toFixed(2)}m (s=${dyAt.toFixed(0)})  vmax ${(vmax * 3.6).toFixed(0)}`);
}
// C1 側のネットワーク（新環状の連絡路の端が入っている）
for (const side of ['c1_outer', 'c1_inner']) { const n = c1Net(side); ok(n.lanes.some((l) => l.lane === (side === 'c1_outer' ? 'skHO' : 'skHI')), `${side}: ${n.lanes.map((l) => `${l.lane || l.id}`).join(' / ')}`); }
process.exit(fail ? 1 : 0);
