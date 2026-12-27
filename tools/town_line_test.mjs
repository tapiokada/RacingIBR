// 街（西池袋・東池袋）と街道コース（南横浜・尼崎）の走行ライン：折れ・逆戻りが無いこと、1 台で走って壁に当たらないこと、1 周の時間
//   node tools/town_line_test.mjs [--fast（形だけ）]   KEYS=正規表現  SH=0/4（コースを分けて並列に）  LEVELS=easy,mid,pro
import YK from '../src/data/yokohama.js';
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { raceBattleAI } from '../src/modes/rivalbattle.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { buildSpec } from '../src/physics/spec.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
const fast = process.argv.includes('--fast'), re = new RegExp(process.env.KEYS || '.'), [sh, sn] = (process.env.SH || '0/1').split('/').map(Number);
// 横浜GP：万国橋の交差点の 2 つの角とその先は、2 台が並べる幅（全幅 6m 以上）。[x, z, 半径]
const WIDE = [[-10434, 24232, 22], [-10412, 24206, 30], [-10392, 24176, 30]];
const thin = (p) => { let m = 99; for (let i = 0; i < p.n; i++) if (WIDE.some(([x, z, r]) => Math.hypot(p.x[i] - x, p.z[i] - z) < r)) m = Math.min(m, p.hw[i]); return m; };
// 走行線の取り出しが止まると、同じずれが何百 m も続く
const stuck = (p) => { let m = 0; for (let i = 1, k = 0; i < p.n; i++) { k = Math.abs(p.lineOff[i]) > 0.5 && p.lineOff[i] === p.lineOff[i - 1] ? k + 1 : 0; m = Math.max(m, k); } return (m * p.length) / p.n; };
// 南横浜：描かれる分離帯（半幅 0.35m）が、走行線の車体（半幅 0.9m）・コースの走れる範囲にかかる長さ [m]
const MED = YK.medians.flatMap((M) => M.slice(1).flatMap((b, i) => { const a = M[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / 0.5)); return Array.from({ length: n }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, a[2] + ((b[2] - a[2]) * k) / n]); }));
const onMedian = (p) => {
  const n = p.n, off = p.lineOff, A = new Uint8Array(n), B = new Uint8Array(n), h = p.length / n; let w = null;
  for (let i = 0; i < n; i++) { const x = p.x[i], z = p.z[i], j = (i + 1) % n, l = Math.hypot(p.x[j] - x, p.z[j] - z) || 1, tx = (p.x[j] - x) / l, tz = (p.z[j] - z) / l, q = p.posAt((i * p.length) / n, 1), sg = Math.sign((q.x - x) * -tz + (q.z - z) * tx), R = p.hw[i] + 0.35;
    for (const m of MED) { const dx = m[0] - x, dz = m[1] - z; if (Math.abs(dx) > 24 || Math.abs(dz) > 24 || Math.abs(m[2] - (p.y?.[i] ?? m[2])) > 3) continue; if (Math.abs(dx * tx + dz * tz) > h) continue; const d = (dx * -tz + dz * tx) * sg; if (Math.abs(d) < R) { B[i] = 1; w ||= [x, z]; } if (Math.abs(d - off[i]) < 1.25) A[i] = 1; } }
  const c = (a) => a.reduce((s, v) => s + v, 0) * h; return [c(A), c(B), w];
};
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
  const ok = !back && zig <= 2 && !out && kmax < 0.25; const [ml, mr, mw] = l.key.startsWith('yk_') ? onMedian(p) : [0, 0]; const w2 = l.key.startsWith('yk_gp') ? thin(p) : 9, st = stuck(p); let ng = !ok || ml > 0 || mr > 0 || w2 < 3 || st > 60;
  let res = '';
  if (!fast) for (const lv of LV) for (const r of [ALL_RIVALS[0], ALL_RIVALS[(l.key.length * 3) % 40 + 5]]) { const [t, w, at] = lap(p, r, lv); res += `　${lv} ${r.id} ${t.toFixed(1)}秒 壁${w}${at.length ? `（${at.slice(0, 3)}）` : ''}`; if (!(t > 0) || w > 1.5) ng = true; }
  if (ng) bad++;
  console.log(`${ng ? 'NG' : 'OK'} ${l.key} 逆戻り${back} 振れ${zig} 端${out} 最小半径${(1 / kmax).toFixed(1)}m 計算${ms}ms${w2 < 3 ? ` 万国橋の角の半幅 ${w2.toFixed(1)}m` : ''}${st > 60 ? ` 走行線が ${st.toFixed(0)}m 同じ値` : ''}${mw ? ` 分離帯にかかる：走行線 ${ml.toFixed(0)}m・走れる範囲 ${mr.toFixed(0)}m（${mw.map(Math.round)}〜）` : ''}${res}`);
}
console.log(bad ? `NG ${bad} コース` : 'OK 走行ライン'); process.exitCode = bad ? 1 : 0;
