// 街（南横浜・尼崎）の道の試験：車線の中の段差・まっすぐな継ぎ目の折れとこぶ・ふさがれた車線・車道に重なる建物・
// 出発地点・リセット（乱数 1000 点）・壁に高速で当たっても値が壊れないこと。30 秒以内
// usage: node tools/city_road_test.mjs [yokohama|amagasaki]
import { spotClear, spotAhead, citySpot } from '../src/physics/cityspot.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { resolveWalls } from '../src/physics/track.js';
import { DriveSession } from '../src/session.js';
const H = Math.hypot, DEG = 180 / Math.PI, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), t0 = Date.now();
let ng = 0; const ok = (c, s) => { console.log((c ? 'ok   ' : 'NG   ') + s); if (!c) ng++; };
const tang = (P, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = H(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const show = (L, n = 4) => L.slice(0, n).map((q) => `(${q.x.toFixed(0)},${q.z.toFixed(0)})${q.v == null ? '' : ' ' + q.v.toFixed(2)}`).join(' ');

for (const n of ['yokohama', 'amagasaki'].filter((k) => !process.argv[2] || k === process.argv[2])) {
  const yk = n === 'yokohama', D = (await import(`../src/data/${n}.js`)).default, M = await import(`../src/render/${n}.js`), F = await import(`../src/modes/${yk ? 'yokofree' : 'amafree'}.js`);
  const c = yk ? M.yokohamaCorridor() : M.amagasakiCorridor(), G = yk ? new M.YokoGround() : new M.AmaGround(), A = D.roads;
  const yOf = (q) => (yk ? (q[6] > 0.05 ? q[4] : M.yokoH(q[0], q[1])) : q[4]);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  console.log(`## ${n}`);

  // ---- 道のつながり（端どうし 0.7m 以内・高さの差 1m 以内）----
  const ends = new Map(), E = [], cell = (v) => Math.floor(v / 5);
  A.forEach((R, r) => [0, 1].forEach((e) => { const q = e ? R.p.at(-1) : R.p[0], g = { r, e, q }, k = cell(q[0]) + ',' + cell(q[1]); E.push(g); (ends.get(k) || ends.set(k, []).get(k)).push(g); }));
  const nbr = (g) => { const o = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const j of ends.get(cell(g.q[0]) + a + ',' + (cell(g.q[1]) + b)) || []) if (j !== g && H(j.q[0] - g.q[0], j.q[1] - g.q[1]) < 0.7 && Math.abs(j.q[4] - g.q[4]) < 1) o.push(j); return o; };
  const from = (g) => (g.e ? A[g.r].p.slice().reverse() : A[g.r].p); // 端から中へ
  const dir = (g) => { const P = from(g), b = P[Math.min(3, P.length - 1)]; return Math.atan2(b[0] - P[0][0], b[1] - P[0][1]); };

  // ---- 車線の中の段差（継ぎ目もまたぐ。0.5m ごと、勾配 20% ぶんは段差としない）----
  const step = []; let ns = 0;
  for (const g of E) {
    const P0 = g.e ? A[g.r].p : null; // 道ごとに 1 回だけ全体、反対の端は継ぎ目だけ
    const base = P0 || from(g).slice(0, 4).reverse(), d = dir(g), next = nbr(g).filter((j) => Math.abs(wrap(dir(j) - d - Math.PI)) < 1.7);
    for (const j of next.length ? next : [null]) {
      const P = j ? [...base, ...from(j).slice(1, 7)] : base; if (P.length < 3) continue;
      for (const o of [-0.8, -0.5, -0.25, 0, 0.25, 0.5, 0.8]) { // 車道の端の近くまで（並んだ道の高さが違う境の段差は、中央寄りの線だけでは見つからない）
        let y = yOf(P[0]), px = null, pz = null;
        for (let i = 0; i < P.length; i++) {
          const t = tang(P, i), w = o * P[i][2], X = P[i][0] - t[1] * w, Z = P[i][1] + t[0] * w;
          if (px == null) { G.refY = y; y = G.h(X, Z); px = X; pz = Z; continue; }
          const l = H(X - px, Z - pz), m = Math.max(1, Math.round(l / 0.5));
          for (let k = 1; k <= m; k++) { const x = px + ((X - px) * k) / m, z = pz + ((Z - pz) * k) / m; G.refY = y; const v = G.h(x, z), e = Math.abs(v - y) - (0.2 * l) / m; ns++; if (e > 0.08) step.push({ x, z, v: e }); y = v; }
          px = X; pz = Z;
        }
      }
    }
  }
  G.refY = null;
  ok(!step.length, `車線の中の段差 0.08m 超 ${step.length}（標本 ${ns}） ${show(step)}`);

  // ---- まっすぐな継ぎ目（幅 12m 以上）の折れ・こぶ（南横浜の折れ 1 は (-7776,26442) の二また）----
  const at = (P, s) => { let a = 0; for (let i = 1; i < P.length; i++) { const l = H(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (a + l >= s) { const t = (s - a) / l; return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * t, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t]; } a += l; } return null; };
  const wide = (r) => A[r].p.reduce((s, q) => s + q[2], 0) / A[r].p.length >= 6, kink = [], hump = []; let nj = 0;
  E.forEach((g) => nbr(g).forEach((j) => {
    if (E.indexOf(j) < E.indexOf(g) || !wide(g.r)) return; const P = from(g), Q = from(j), a = at(P, 20), b = at(Q, 20), a9 = at(P, 9), b9 = at(Q, 9), a3 = at(P, 3), b3 = at(Q, 3); if (!a || !b) return;
    const dx = b[0] - a[0], dz = b[1] - a[1], l = H(dx, dz), q = g.q; if (l < 36 || Math.abs(wrap(Math.atan2(a9[0] - a[0], a9[1] - a[1]) - Math.atan2(b[0] - b9[0], b[1] - b9[1]))) * DEG > 12) return;
    nj++; const side = (x, z) => Math.abs((x - a[0]) * dz - (z - a[1]) * dx) / l, off = side(q[0], q[1]) - side((a9[0] + b9[0]) / 2, (a9[1] + b9[1]) / 2), k = Math.abs(wrap(Math.atan2(q[0] - a3[0], q[1] - a3[1]) - Math.atan2(b3[0] - q[0], b3[1] - q[1]))) * DEG;
    if (k > 10) kink.push({ x: q[0], z: q[1], v: k }); if (off > 0.5) hump.push({ x: q[0], z: q[1], v: off });
  }));
  ok(kink.length <= 1, `幅12m以上のまっすぐな継ぎ目 ${nj}：折れ 10°超 ${kink.length} ${show(kink)}`);
  ok(hump.length <= 5, `　　こぶ 0.5m超 ${hump.length} ${show(hump)}`);

  // ---- 車線がふさがれていないか（左車線の中心に車の半幅 0.95m）----
  const block = [];
  for (const R of A) R.p.forEach((q, i, P) => { if (q[2] < 2.7 || i < 2 || i > P.length - 3) return; const t = tang(P, i); c.levelY = q[4]; for (const s of [1, -1]) { const x = q[0] - (t[1] * s * q[2]) / 2, z = q[1] + (t[0] * s * q[2]) / 2, d = c.query(x, z).d; if (d > -0.95) block.push({ x, z, v: d }); } });
  ok(block.length <= 2, `ふさがれた車線の点 ${block.length} ${show(block)}`);

  // ---- 車道に重なる建物 ----
  const bin = Buffer.from(D.buildings.data, 'base64'), I = new Int32Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length)), up = new Map(D.buildings.over || []), over = [], og = c.ogrid, lv = c.leveled; let nb = 0;
  c.ogrid = new Map(); c.leveled = false;
  for (let k = 0; k < I.length; nb++) {
    const m = I[k + (yk ? 3 : 2)]; k += yk ? 4 : 3; let w = 0, X, Z;
    for (let j = 0; j < m; j++) { const ax = I[k + 2 * j] / 10, az = I[k + 2 * j + 1] / 10, i = (j + 1) % m, bx = I[k + 2 * i] / 10, bz = I[k + 2 * i + 1] / 10, s = Math.max(1, Math.ceil(H(bx - ax, bz - az))); for (let u = 0; u < s; u++) { const x = ax + ((bx - ax) * u) / s, z = az + ((bz - az) * u) / s, d = -c.query(x, z).d; if (d > w) { w = d; X = x; Z = z; } } }
    k += 2 * m; if (up.has(nb)) { if (up.get(nb) < 45) over.push({ x: X, z: Z, v: up.get(nb) / 10 }); continue; } // 道の上を通る物は、下が 4.5m 以上あいていること
    if (w > 0.5) over.push({ x: X, z: Z, v: w });
  }
  c.ogrid = og; c.leveled = lv;
  ok(!over.length, `建物 ${nb}：車道に 0.5m 以上重なる ${over.length} ${show(over)}`);

  // ---- 出発地点 ----
  for (const s of yk ? F.YOKO_SPOTS : F.AMA_SPOTS) {
    const p = (yk ? M.yokoSpawn : M.amaSpawn)(s.x, s.z, s.flip); c.levelY = p.y ?? 0;
    const cl = spotClear(c, p.x, p.z, p.h), a = spotAhead(c, p.x, p.z, p.h, 60);
    ok(cl >= 0 && a >= 30, `出発「${s.label}」(${p.x.toFixed(0)},${p.z.toFixed(0)}) 余裕 ${(cl + 0.5).toFixed(1)}m 前方 ${a.toFixed(0)}m`);
  }

  // ---- リセット 1000 点：車線の上（横にずれ・向きのずれ 40°まで）と道の外 ----
  const bad = [], turned = [], right = [], far = []; const T1 = Date.now();
  const segNear = (x, z, h, y) => { let b = null, bd = 1e9; for (const g of c.segs) { const dx = g.bx - g.ax, dz = g.bz - g.az, l2 = dx * dx + dz * dz; if (l2 < 1e-6 || Math.abs(g.ax - x) > 30 || Math.abs(g.az - z) > 30 || (g.y != null && y != null && Math.abs(g.y - y) > 2)) continue; if (Math.abs(Math.sin(Math.atan2(dx, dz) - h)) > 0.2) continue; const t = Math.max(0, Math.min(1, ((x - g.ax) * dx + (z - g.az) * dz) / l2)), d = H(x - g.ax - dx * t, z - g.az - dz * t); if (d < bd) { bd = d; b = { x: g.ax + dx * t, z: g.az + dz * t, hw: g.hw }; } } return b; };
  for (let i = 0; i < 1000; i++) {
    const R = A[Math.floor(rnd() * A.length)], k = Math.floor(rnd() * R.p.length), q = R.p[k], t = tang(R.p, k), s = rnd() < 0.5 ? 1 : -1, off = i % 5 === 0, o = off ? (q[2] + 1 + rnd() * 12) * (rnd() < 0.5 ? 1 : -1) : (rnd() * 1.7 - 0.85) * q[2];
    const h = Math.atan2(t[0] * s, t[1] * s) + (rnd() - 0.5) * 1.4, car = { x: q[0] - t[1] * o, z: q[1] + t[0] * o, h, y: yOf(q) }, p = citySpot(c, car);
    c.levelY = p.y ?? car.y; const cl = spotClear(c, p.x, p.z, p.h); if (cl < 0 && q[2] >= 2.7) bad.push({ x: p.x, z: p.z, v: cl });
    if (!off && Math.abs(wrap(p.h - h)) * DEG > 60) turned.push({ x: car.x, z: car.z, v: Math.abs(wrap(p.h - h)) * DEG });
    if (H(p.x - car.x, p.z - car.z) > 30) far.push({ x: car.x, z: car.z, v: H(p.x - car.x, p.z - car.z) });
    const g = segNear(p.x, p.z, p.h, p.y); if (g && g.hw > 3 && (p.x - g.x) * Math.cos(p.h) - (p.z - g.z) * Math.sin(p.h) < -0.3) right.push({ x: p.x, z: p.z });
  }
  ok(bad.length <= 2, `リセット 1000 点（1 回 ${((Date.now() - T1) / 1000).toFixed(1)}ms）：分離帯・壁まで 0.5m 未満 ${bad.length} ${show(bad)}`);
  ok(turned.length <= 10, `　　向きが 60°超変わる ${turned.length} ${show(turned)}`);
  ok(right.length <= 10, `　　右側の車線に置く ${right.length} ${show(right)}`);
  ok(far.length <= 5, `　　30m 超離れる ${far.length} ${show(far)}`);

  // 実際の resetPlayer（session.js）から同じ所に置かれるか
  { const R = A[Math.floor(A.length / 2)], q = R.p[1], car = new Vehicle(buildSpec('86-GR', stockEquip('86-GR')), { auto: true, ground: G }); car.place(q[0], q[1], 1, 0, yOf(q)); const e = citySpot(c, { x: car.x, z: car.z, h: car.h, y: car.y }); DriveSession.prototype.resetPlayer.call({ player: { car }, corridor: c, game: { rig: { reset() {} } } }); ok(H(car.x - e.x, car.z - e.z) < 0.01, 'session.resetPlayer が同じ決め方を使う'); }

  // ---- 壁へ 200km/h で当てても値が壊れない・道の外へ飛ばない ----
  let nan = 0, out = 0; const NH = 40;
  for (let i = 0; i < NH; i++) {
    const R = A[Math.floor(rnd() * A.length)], k = Math.floor(rnd() * R.p.length), q = R.p[k], t = tang(R.p, k), car = new Vehicle(buildSpec('86-GR', stockEquip('86-GR')), { auto: true, ground: G });
    car.place(q[0], q[1], Math.atan2(t[0], t[1]) + 0.2 + rnd() * 1.2, 200 / 3.6, yOf(q));
    for (let s = 0; s < 1000; s++) { car.input.throttle = 1; car.input.steer = 0.3; car.step(1 / 500); resolveWalls(car, c); if (!Number.isFinite(car.x + car.z + car.y + car.vu + car.vv + car.w)) { nan++; break; } }
    c.levelY = car.y; const w = c.query(car.x, car.z); if (w.far || w.d > 3) out++;
  }
  ok(nan === 0 && out <= 1, `壁に 200km/h × ${NH}：NaN ${nan} 道の外 ${out}`);
}
ok(Date.now() - t0 < 60000, `${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
console.log(ng ? `NG ${ng}` : 'all ok');
process.exit(ng ? 1 : 0);
