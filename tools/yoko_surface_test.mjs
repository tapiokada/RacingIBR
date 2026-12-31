// 南横浜の路面の試験：車がひっくり返る・跳ねる・うねる道を止める
//   surf：車が横へ動いたときの段差（6cm 超）0・車輪の通り道の勾配の急変（1m で 6% 超）0・高さの違う路面が車体の幅で並ぶ所 0
//   wave：直線のふらつき 0m・縁のうねり（30cm 超）0m・幅の変わり方（1m につき 0.07m 以内）
//   kerb：描く縁石の線のぎざぎざ（コース沿い）
//   roll：コースの幅いっぱいを蛇行・壁こすりしながら走って、横転 0・浮き 0・傾き 8° 以内（元町の坂は 12° 以内）
// 使い方：node tools/yoko_surface_test.mjs [surf|wave|kerb|roll …]（省略：全部を別々のプロセスで同時に）
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const PARTS = ['surf', 'wave', 'kerb', 'roll'], want = process.argv.slice(2).filter((a) => PARTS.includes(a)), self = fileURLToPath(import.meta.url);
if (want.length !== 1) {
  const L = want.length ? want : PARTS, R = await Promise.all(L.map((p) => new Promise((ok) => { let o = ''; const c = spawn(process.execPath, [self, p]); c.stdout.on('data', (d) => (o += d)); c.stderr.on('data', (d) => (o += d)); c.on('close', (code) => ok([p, code, o])); })));
  for (const [, , o] of R) process.stdout.write(o); const ng = R.filter((r) => r[1]).map((r) => r[0]); console.log(ng.length ? `NG 南横浜の路面：${ng.join('・')}` : 'OK 南横浜の路面：すべて合格'); process.exit(ng.length ? 1 : 0);
}
const { getCoursePath, resolveWalls } = await import('../src/physics/track.js'), { LAYOUTS } = await import('../src/data/map.js'), { YokoGround, yokohamaCorridor } = await import('../src/render/yokohama.js');
let bad = 0; const check = (ok, name, info = '') => { if (!ok) bad++; console.log(`${ok ? 'ok' : 'NG'} ${name}${info ? '：' + info : ''}`); };
const G = new YokoGround(), at = (x, z, r) => { G.refY = r; return G.h(x, z); }, F = LAYOUTS.filter((l) => /^yk_.*_f$/.test(l.key)), pct = (v) => (v * 100).toFixed(0) + '%';
const spots = (L, r) => { const O = []; for (const b of [...L].sort((a, c) => Math.abs(c[2]) - Math.abs(a[2]))) if (!O.some((o) => Math.hypot(o[0] - b[0], o[1] - b[1]) < r)) O.push(b); return O; }, show = (O, f) => O.slice(0, 6).map((o) => `(${o[0] | 0},${o[1] | 0}) ${f(o[2])}`).join(' ');
// 理由があって残す所 [x, z, 半径, 上限]：どれも実物が急な坂の細い道・坂の途中の交差点で、0.25m で 6〜7cm の斜面そのもの（1cm ごとの飛びは 4mm 以下）
const KEEP = [[-9222, 26156, 8, 0.072], [-8185, 27453, 10, 0.062]], kept = ([x, z, d]) => KEEP.some(([a, b, r, m]) => Math.hypot(a - x, b - z) < r && Math.abs(d) <= m);

if (want[0] === 'surf') {
  const ST = 0.25, LIM = 0.06;
  const cross = (O, x, z, nx, nz, hw, y0, out) => { for (const sd of [1, -1]) { let y = at(x, z, y0); for (let k = ST; k <= hw; k += ST) { const X = x + nx * k * sd, Z = z + nz * k * sd; if (out && out(X, Z, y)) break; const v = at(X, Z, y + 0.05); if (Math.abs(v - y) > LIM) O.push([X, Z, v - y]); y = v; } } };
  for (const L of F) {
    const p = getCoursePath(L), A = [], B = []; let y = p.y[0];
    for (let s = 0; s < p.length; s += 0.5) { const q = p.posAt(s, 0), [nx, nz] = p.normal(q.i); y = at(q.x, q.z, y + 0.05); cross(A, q.x, q.z, nx, nz, p.hw[q.i], y + 0.05); }
    for (const f of [-0.8, -0.4, 0, 0.4, 0.8]) for (let s = 0; s < p.length; s += 0.5) { const i = p.posAt(s, 0).i, a = p.posAt(s, f * p.hw[i]), u = Math.sin(a.h) / 2, v = Math.cos(a.h) / 2, h = at(a.x, a.z, p.y[i] + 0.05), g = (at(a.x + u, a.z + v, h + 0.05) + at(a.x - u, a.z - v, h + 0.05) - 2 * h) * 2; if (Math.abs(g) > LIM) B.push([a.x, a.z, g]); }
    const a = spots(A.filter((o) => !kept(o)), 6), b = spots(B.filter((o) => !kept(o)), 6);
    check(!a.length, `${L.key} 横の段差 6cm超 ${a.length} か所`, show(a, (d) => d.toFixed(2) + 'm')); check(!b.length, `${L.key} 勾配の急変 6%超 ${b.length} か所`, show(b, pct));
  }
  const C = yokohamaCorridor(), T = [], W = [], out = (x, z, y) => { C.levelY = y; return C.query(x, z).d > 0; };
  for (const s of C.segs) { const dx = s.bx - s.ax, dz = s.bz - s.az, l = Math.hypot(dx, dz); if (l < 0.1) continue; const nx = -dz / l, nz = dx / l; for (let t = 0; t < l; t += 1) { const x = s.ax + (dx * t) / l, z = s.az + (dz * t) / l; cross(T, x, z, nx, nz, s.hw, s.y ?? at(x, z, null), out); } }
  const a = spots(T.filter((o) => !kept(o)), 10); check(!a.length, `街ぜんぶ 横の段差 6cm超 ${a.length} か所`, show(a, (d) => d.toFixed(2) + 'm'));
  // 出入口の坂：街路から持ち上がった所では、街路の走れる範囲と重ならない（間に擁壁が入る）
  const st = C.segs.filter((s) => s.road !== 'ramp' && Math.min(s.ax, s.bx) < -8150 && Math.max(s.ax, s.bx) > -8700 && Math.min(s.az, s.bz) < 25950 && Math.max(s.az, s.bz) > 25400);
  for (const s of C.segs) if (s.road === 'ramp') { G.refY = null; const g = G.h(s.ax, s.az), r = s.y - g; if (r < 0.03 || r > 3) continue; for (const o of st) { const dx = o.bx - o.ax, dz = o.bz - o.az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((s.ax - o.ax) * dx + (s.az - o.az) * dz) / l2)), d = Math.hypot(s.ax - o.ax - dx * t, s.az - o.az - dz * t) - o.hw - s.hw; if (d < 0.5) W.push([s.ax, s.az, d]); } }
  const w = spots(W, 10); check(!w.length, `出入口の坂と街路の重なり ${w.length} か所`, show(w, (d) => d.toFixed(2) + 'm'));
}

// 実物の道がそこで続けて曲がっている所（どれも航空写真に重ねて、線が実物の車道に乗っている事を見た）。ここだけ、今の大きさまで認める：[x, z, 何か, ふらつき rad, うねり m]
const REAL = [
  [-8160, 26493, '丘の下の、道なりのS字', 0, 0.58],
  [-7602, 26635, '側道へ入る角の手前', 0, 0.32],
  [-10349, 24138, '新港のUターンの出口（島をよけて万国橋へ）', 1.69, 0],
  [-10228, 24325, '国際大通りへ入る車線の合流', 0.32, 0.54],
  [-10614, 23965, '角の手前の右のふくらみ', 0.33, 0],
  [-10316, 24177, '新港の道の実物の曲がり', 0, 0.47],
  [-10447, 24267, '万国橋の手前の車線の寄り', 0, 0.42],
  [-9966, 24818, 'スクランブル交差点の前後のS字', 0.46, 0],
  [-9196, 25160, '山下の仕切りの間の折れ', 0.23, 0.33],
  [-9229, 25146, '山下の公園わきの交差点の、ゆるい曲がり', 0.22, 0.41],
  [-9233, 25323, '堀川の橋の交差点', 0, 0.46],
  [-9443, 25523, '元町の入口の二度の角', 1.85, 0],
  [-10013, 26071, '山手の坂の二度の角', 2.02, 0],
  [-10021, 26030, '山手の坂の二度の角', 0.63, 0],
  [-9989, 26092, '山手の坂の二度の角の、まん中の曲がり', 1.56, 0],
  [-9661, 25490, '前田橋の先、元町の通りへ入る曲がり', 0, 0.33],
  [-8005, 25631, '三差路へ入る手前の曲がり', 0, 0.38],
  [-11146, 23545, '前後の道がずれた交差点の東側', 0.34, 0.66],
  [-11455, 23750, '側道から大通りへ移る交差点の中', 0, 0.41],
  [-11474, 23953, '高架の下の実物の曲がりの手前', 0, 0.53],
  [-10034, 25918, '山手の坂のS字', 0.38, 0],
  [-9270, 25554, '丘へ上る坂の曲がり', 0.24, 0.56],
  [-10032, 25815, '石川町の川沿いの曲がり', 0.28, 0.5],
  [-9995, 25542, '石川町の細い道から広い道へ', 0.47, 0.4],
  [-9217, 25601, '丘へ上る坂のS字', 0.32, 0.45],
  [-9930, 25732, '西之橋の交差点', 0, 0.4],
  [-8440, 25445, '新山下の港沿いのS字', 0.95, 0],
  [-8415, 25395, '新山下の港沿いのS字', 0.52, 0.69],
  [-8537, 25564, '高架下の交差点', 0.4, 0.34],
  [-7984, 25650, '三差路の車線の移り', 0.59, 0],
  [-7164, 25263, 'ふ頭の角と角の間', 0.35, 0],
  [-11477, 23768, '側道から大通りへ移る交差点', 0.4, 0.62],
  [-11172, 23564, '前後の道がずれた交差点', 0.41, 0.78],
  [-11460, 23979, '高架の下の実物の曲がり', 0.28, 0.66],
  [-9650, 25518, '前田橋の手前の曲がり', 0, 0.39],
  [-9184, 25257, '堀川の橋を渡った先の、道なりの曲がり', 0, 0.54],
  [-9354, 25433, '堀川沿いの道なりの曲がり', 0, 0.36],
  [-7598, 25940, 'ふ頭の広い道の、角と角の間', 0.27, 0],
  [-9401, 25953, '山手本通りの曲がり', 0, 0.34],
];
const realOf = (q, k) => REAL.some((r) => Math.hypot(r[0] - q[0], r[1] - q[1]) < 25 && q[2] <= r[k]);
if (want[0] === 'wave') for (const L of F) {
  const p = getCoursePath(L), N = Math.round(p.length / 2), P = [], id = (i) => (i % N + N) % N, M = 10; for (let k = 0; k < N; k++) { const q = p.posAt((k * p.length) / N, 0), C = p.C, j = (q.i + 1) % C.n, u = Math.min(1, Math.hypot(q.x - C.x[q.i], q.z - C.z[q.i]) / (Math.hypot(C.x[j] - C.x[q.i], C.z[j] - C.z[q.i]) || 1)); P.push([q.x, q.z, p.hw[q.i] + (p.hw[j] - p.hw[q.i]) * u]); } // 幅は点の間を直線で
  const nrm = (j) => { const a = P[id(j - 1)], b = P[id(j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }, NN = P.map((_, i) => nrm(i)), ang = (a, b) => Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]));
  // 40m の間の点から、なめらかな曲線（2 次）を引いた残り
  const rest = (i, f) => { const a = P[id(i - M)], b = P[id(i + M)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, ys = []; let s0 = 0, s2 = 0, s4 = 0, y0 = 0, y1 = 0, y2 = 0; for (let k = -M; k <= M; k++) { const q = f(id(i + k)), e = (q[0] - a[0]) * -tz + (q[1] - a[1]) * tx, u = k / M; ys.push(e); s0++; s2 += u * u; s4 += u ** 4; y0 += e; y1 += e * u; y2 += e * u * u; } const D = s0 * s4 - s2 * s2, A = (y0 * s4 - y2 * s2) / D, C = (s0 * y2 - s2 * y0) / D, B = y1 / s2; return Math.max(...ys.map((e, j) => { const u = (j - M) / M; return Math.abs(e - A - B * u - C * u * u); })); };
  // 縁のうねりは、角の出入口（前後 32m のうちに 20°以上、同じ向きに曲がる所が入る）では見ない：理想の線（直線＋円弧・一定の幅）でも、角の入口では 2 次の曲線との差が 0.4〜0.6m 出る（半径 8〜60m で計算して確かめた）
  const cor = P.map((_, i) => { let m = 0; for (let k = -16; k <= 6; k++) m = Math.max(m, ang(NN[id(i + k)], NN[id(i + k + 10)])); return m >= 0.35; });
  const wob = [], edge = [], wid = []; for (let i = 0; i < N; i++) { const net = ang(NN[id(i - M)], NN[id(i + M)]), dw = Math.abs(P[id(i + 1)][2] - P[i][2]) / 2; if (dw > 0.07) wid.push([P[i][0], P[i][1], dw]); if (net >= 0.35) continue; let turn = 0; for (let k = -M; k < M; k++) turn += ang(NN[id(i + k)], NN[id(i + k + 1)]); if (turn - net > 0.2) wob.push([P[i][0], P[i][1], turn - net]); if (!cor[i]) for (const sd of [1, -1]) { const e = rest(i, (j) => [P[j][0] + NN[j][0] * P[j][2] * sd, P[j][1] + NN[j][1] * P[j][2] * sd]); if (e > 0.3) edge.push([P[i][0], P[i][1], e]); } }
  for (const [A, k] of [[wob, 3], [edge, 4]]) { if (process.env.RAW) for (const q of A) console.log('RAW', k, ...q); for (let i = A.length - 1; i >= 0; i--) if (realOf(A[i], k)) A.splice(i, 1); }
  const m = (d) => d.toFixed(2) + 'm'; check(!wob.length, `${L.key} 直線のふらつき ${wob.length * 2}m`, show(spots(wob, 40), (d) => d.toFixed(2) + 'rad')); check(!edge.length, `${L.key} 縁のうねり 30cm超 ${edge.length}m`, show(spots(edge, 40), m)); check(!wid.length, `${L.key} 幅の急な変わり ${wid.length * 2}m`, show(spots(wid, 40), m));
}

if (want[0] === 'kerb') {
  const { buildWorld } = await import('./lib/citymesh.mjs'), { W } = await buildWorld('yokohama'), K = W.kit, near = new Set(), O = [], key = (x, z) => Math.floor(x / 8) * 65536 + Math.floor(z / 8);
  for (const L of F) { const p = getCoursePath(L); for (let s = 0; s < p.length; s += 4) { const q = p.posAt(s, 0); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) near.add(key(q.x + a * 8, q.z + b * 8)); } }
  for (const { V: V0 } of [...K.runs, ...K.arcs]) { const V = []; for (const e of V0) if (!V.length || Math.hypot(e.x - V.at(-1).x, e.z - V.at(-1).z) > 0.4) V.push(e); const T = []; let s = 0; for (let i = 1; i < V.length - 1; i++) { s += Math.hypot(V[i].x - V[i - 1].x, V[i].z - V[i - 1].z); const a = Math.atan2(V[i].x - V[i - 1].x, V[i].z - V[i - 1].z), b = Math.atan2(V[i + 1].x - V[i].x, V[i + 1].z - V[i].z); T.push([s, Math.atan2(Math.sin(b - a), Math.cos(b - a)), V[i]]); }
    T.forEach(([s0, a, e], i) => { if (!near.has(key(e.x, e.z))) return; let z = Math.abs(a) > 2.2; // 折り返し（とがった分かれ道の先の角は 125° まで）
      for (let j = i + 1; j < T.length && T[j][0] - s0 < 6; j++) if (a * T[j][1] < 0 && Math.min(Math.abs(a), Math.abs(T[j][1])) > 0.21) z = true; if (z) O.push([e.x, e.z, a]); }); }
  const o = spots(O, 8); check(o.length <= 0, `コース沿いの縁石のぎざぎざ ${o.length} か所`, show(o, (a) => (a * 57.3).toFixed(0) + '°'));
}

if (want[0] === 'roll') {
  const { buildSpec, stockEquip } = await import('../src/physics/spec.js'), { Vehicle } = await import('../src/physics/vehicle.js'), dt = 1 / 500, TIME = +(process.env.ROLL_T || 60), SEEDS = +(process.env.ROLL_N || 1), S0 = +(process.env.ROLL_S || 0), town = yokohamaCorridor();
  for (const L of LAYOUTS.filter((l) => /^yk_/.test(l.key))) for (const wall of ['コース', '街']) {
    const p = getCoursePath(L), corr = wall === '街' ? town : p.corridor, ev = []; let mr = 0, flips = 0, air = 0;
    for (let sd = S0; sd < S0 + SEEDS; sd++) {
      let r = sd * 7919 + 13, s = 5 + ((sd * 37 + (wall === '街' ? 50 : 0)) % 100) / 100 * p.length, side = 0, T = 0, vT = 20, i = -1, stuck = 0, on = false; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, car = new Vehicle(buildSpec('86-GR', stockEquip('86-GR')), { auto: true, ground: new YokoGround() }), q = p.posAt(s, 0); car.place(q.x, q.z, q.h, 15, p.y[q.i]);
      for (let k = 0; k < TIME / dt; k++) {
        if (k % 25 === 0) {
          const pr = p.project(car.x, car.z, i); i = pr.i; s = pr.s; if ((T -= 0.05) < 0) { T = 1 + rnd() * 2.5; side = (rnd() * 2 - 1) * 1.15; vT = 12 + rnd() * 30; }
          const g = p.posAt((s + 8 + car.vu * 0.5) % p.length, side * Math.max(0, p.hw[i] - 0.6)), dx = g.x - car.x, dz = g.z - car.z, f0 = Math.sin(car.h), f1 = Math.cos(car.h); car.input.steer = Math.max(-1, Math.min(1, Math.atan2(dx * -f1 + dz * f0, dx * f0 + dz * f1) * 1.6));
          let tn = 0; for (let j = 0; j < 12; j++) { const u = p.posAt((s + j * 4) % p.length, 0), w = p.posAt((s + j * 4 + 4) % p.length, 0); tn += Math.abs(Math.atan2(Math.sin(w.h - u.h), Math.cos(w.h - u.h))); } const e = Math.min(vT, tn > 1.2 ? 11 : tn > 0.6 ? 17 : 99) - car.vu; car.input.throttle = Math.max(0, Math.min(1, e * 0.3)); car.input.brake = Math.max(0, Math.min(1, -e * 0.3));
          stuck = Math.abs(car.vu) < 1.5 ? stuck + 0.05 : 0; const roll = Math.abs(car.ph || 0), b = roll > 0.45 || car.air > 0.12; mr = Math.max(mr, roll); air = Math.max(air, car.air); if (b && !on) ev.push([car.x, car.z, roll]); on = b;
          if (roll > 1.2 || stuck > 3) { if (roll > 1.2) flips++; const u = p.posAt((s + 12) % p.length, 0); car.place(u.x, u.z, u.h, 8, p.y[u.i]); car.th = car.ph = car.dth = car.dph = 0; car.vy = 0; stuck = 0; i = -1; }
        }
        car.step(dt); resolveWalls(car, corr);
      }
    }
    const lim = /motomachi/.test(L.key) ? 12 : 8; check(!ev.length && !flips && mr * 57.3 <= lim, `${L.key} ${wall}の壁 横転 ${flips} 浮き・大きな傾き ${ev.length} 最大の傾き ${(mr * 57.3).toFixed(1)}°（${lim}° 以内）`, show(ev, (d) => d.toFixed(2) + 'rad'));
  }
}
process.exit(bad ? 1 : 0);
