// 街（西池袋・東池袋）と街道コース（南横浜・尼崎）の走行ライン：折れ・逆戻りが無いこと、1 台で走って壁に当たらないこと、1 周の時間
//   node tools/town_line_test.mjs [--fast（形だけ）]   KEYS=正規表現  SH=0/4（コースを分けて並列に）  LEVELS=easy,mid,pro
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { raceBattleAI } from '../src/modes/rivalbattle.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { buildSpec } from '../src/physics/spec.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
const fast = process.argv.includes('--fast'), re = new RegExp(process.env.KEYS || '.'), [sh, sn] = (process.env.SH || '0/1').split('/').map(Number);
const LV = (process.env.LEVELS || 'mid').split(',');
let bad = 0;
const lap = (p, r, level) => {
  const c = new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true }), q = p.posAt(p.length - 9, 0);
  c.place(q.x, q.z, q.h, 0);
  const ai = raceBattleAI(c, p, r, { level, heat: false }); ai.mistakeRate = 0; ai.calm = 1;
  let t = 0, t0 = 0, d = -9, s = p.length - 9, h = -1, w = 0, lw = -9; const at = [];
  while (t < 700 && d < p.length * 2) {
    ai.update(1 / 60, []);
    for (let i = 0; i < 8; i++) { const v = c.speed; c.step(1 / 480); if (resolveWalls(c, p.corridor) > 0 && v > 3 && t - lw > 1) { lw = t; w++; at.push(`${p.project(c.x, c.z).s | 0}m`); } }
    t += 1 / 60; const e = p.project(c.x, c.z, h); h = e.i;
    let x = e.s - s; if (x > p.length / 2) x -= p.length; if (x < -p.length / 2) x += p.length; d += x; s = e.s;
    if (!t0 && d >= 0) t0 = t; if (t0 && d >= p.length && !lap.t1) lap.t1 = t;
  }
  const T = d >= p.length * 2 ? t - lap.t1 : NaN; lap.t1 = 0;
  return [T, w / 2, at];
};
for (const l of LAYOUTS.filter((x) => re.test(x.key)).filter((x) => !x.course.touge && getCoursePath(x).smooth).filter((_, i) => i % sn === sh)) {
  const p = getCoursePath(l), t0 = Date.now(), n = p.n; p.lineOff; const ms = Date.now() - t0;
  let back = 0, kmax = 0, out = 0, zig = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    if ((p.lx[j] - p.lx[i]) * p.tx[i] + (p.lz[j] - p.lz[i]) * p.tz[i] < -0.1) back++;
    kmax = Math.max(kmax, Math.abs(p.curv[i])); if (Math.abs(p.lineOff[i]) > p.hw[i] - 1.2) out++;
    const a = p.curv[(i - 3 + n) % n], b = p.curv[i], c = p.curv[(i + 3) % n]; if (b * a < 0 && b * c < 0 && Math.abs(b) > 0.02) zig++; // 左右に振れる（ジグザグ）。横浜GP の U ターンの前後だけ、道の幅が急に変わる所で 1〜2 点ある
  }
  const ok = !back && zig <= 2 && !out && kmax < 0.25; let ng = !ok;
  let res = '';
  if (!fast) for (const lv of LV) for (const r of [ALL_RIVALS[0], ALL_RIVALS[(l.key.length * 3) % 40 + 5]]) { const [t, w, at] = lap(p, r, lv); res += `　${lv} ${r.id} ${t.toFixed(1)}秒 壁${w}${at.length ? `（${at.slice(0, 3)}）` : ''}`; if (!(t > 0) || w > 1.5) ng = true; }
  if (ng) bad++;
  console.log(`${ng ? 'NG' : 'OK'} ${l.key} 逆戻り${back} 振れ${zig} 端${out} 最小半径${(1 / kmax).toFixed(1)}m 計算${ms}ms${res}`);
}
console.log(bad ? `NG ${bad} コース` : 'OK 走行ライン'); process.exitCode = bad ? 1 : 0;
