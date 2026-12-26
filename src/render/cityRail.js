// 実在の街のエリア（南横浜・尼崎）の鉄道：地上の線路（バラスト・レール・架線）と踏切、街なかの高架橋。道と線路のデータから毎回計算する
const EDGE = 0.6;
// 高架橋：桁・低い壁・レール・橋脚（道の外だけ）。地面が桁より高い所（丘）はトンネル＝描かない
function viaduct(K, R, top) {
  const C = K.C, P = K.piers || (K.piers = []); let acc = 0;
  for (let i = 0; i < R.length - 1; i++) {
    const [ax, az] = R[i], [bx, bz] = R[i + 1], l = Math.hypot(bx - ax, bz - az); if (l < 0.1) continue; const tx = (bx - ax) / l, tz = (bz - az) / l, nx = -tz, nz = tx; acc += l; if (K.gnd((ax + bx) / 2, (az + bz) / 2) > top - 0.5) continue;
    const g = C.at('big', ax, az), s = C.at('two', ax, az), q = (B, o0, h0, o1, h1, x, y, z) => B.quad(ax + nx * o0, top + h0, az + nz * o0, bx + nx * o0, top + h0, bz + nz * o0, bx + nx * o1, top + h1, bz + nz * o1, ax + nx * o1, top + h1, az + nz * o1, x, y, z);
    g.rgb(0x6a645c); q(g, -2.2, 0, 2.2, 0, 0, 1, 0); g.rgb(0x7c7a74); q(g, -2.2, -1.3, 2.2, -1.3, 0, -1, 0); for (const d of [-1, 1]) { g.rgb(0x93918a); q(g, 2.2 * d, -1.3, 2.2 * d, 0.85, nx * d, 0, nz * d); q(g, 2.05 * d, 0, 2.05 * d, 0.85, -nx * d, 0, -nz * d); q(g, 2.05 * d, 0.85, 2.2 * d, 0.85, 0, 1, 0); }
    s.rgb(0xaab0b6); for (const o of [-0.72, 0.72]) q(s, o - 0.05, 0.12, o + 0.05, 0.12, 0, 1, 0);
    if (Math.floor(acc / 20) > Math.floor((acc - l) / 20)) for (const f of [0.5, 0.2, 0.8]) {
      const x = ax + (bx - ax) * f, z = az + (bz - az) * f, rot = Math.atan2(tx, tz), off = (d) => { const X = x + nx * d, Z = z + nz * d, y = K.gnd(X, Z); K.corridor.levelY = y; return K.corridor.query(X, Z).d > 1.5 ? [X, Z, y] : null; }, col = ([X, Z, y]) => { g.rgb(0x8a8882); g.box(X, y - 0.5, Z, 1.5, top - 1.3 - y + 0.5, 1.2, rot); K.posts.push([X, Z, y, 'viaduct']); K.mark(X, Z, 8); };
      if (P.some((q) => Math.hypot(q[0] - x, q[1] - z) < 9)) break; const p0 = off(0); let A = p0, B = null; // 道の真上は、両わきに柱を立てて梁を渡す（門型の橋脚）
      if (!p0) { for (let d = 2; d < 20 && !(A && B); d++) { A = A || off(-d); B = B || off(d); } if (!A || !B) continue; const ax2 = A[0], az2 = A[1]; g.rgb(0x83817b); g.beam(ax2, top - 2.0, az2, B[0], top - 2.0, B[1], 1.4, 1.4); col(B); }
      col(A); P.push([x, z]); g.rgb(0x7c7e80); g.cyl(x + nx * 2.1, top, z + nz * 2.1, 0.12, 0.09, 6.4, 6); g.beam(x + nx * 2.1, top + 5.9, z + nz * 2.1, x - nx * 0.6, top + 6.1, z - nz * 0.6, 0.08); break;
    }
    const wk = Math.floor(ax / 300) + ',' + Math.floor(az / 300); if (!K.wires.has(wk)) K.wires.set(wk, []); K.wires.get(wk).push(ax, top + 5.2, az, bx, top + 5.2, bz);
  }
}
// 線路と、地上の道と交わる所の踏切（警報機・遮断機は上げたまま）。o.up(線)：高架にする線、o.top：高架の高さ、o.quiet(x,z)：設備を描かない所。返り値：踏切の位置
export function buildRails(K, rails, o = {}) {
  const C = K.C, c = K.corridor, G = K.gnd, found = []; K.tick('rails'); let along = 0;
  const onRoad = (x, z) => { if (!(K.look(x, z) & 16)) return false; c.levelY = G(x, z); return c.query(x, z).d < 0.2; };
  const ground = rails.filter((R) => !(o.up && o.up(R)));
  for (const R of rails) if (o.up && o.up(R)) viaduct(K, R, o.top);
  // 踏切：道の線と線路の交点を道ごとにまとめる（並んだ線路は 1 つの踏切）
  const near = new Set(); for (const R of ground) for (let j = 0; j < R.length - 1; j++) { const a = R[j], b = R[j + 1], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10); for (let k = 0; k <= n; k++) { const gx = Math.floor((a[0] + ((b[0] - a[0]) * k) / (n || 1)) / 20), gz = Math.floor((a[1] + ((b[1] - a[1]) * k) / (n || 1)) / 20); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) near.add((gx + u) * 7919 + gz + v); } }
  for (const L of K.net.links) {
    const X = []; for (let i = 0; i < L.n - 1; i++) { if (L.up[i] || L.up[i + 1]) continue; const p = L.P[i], q = L.P[i + 1]; if (!near.has(Math.floor(p[0] / 20) * 7919 + Math.floor(p[1] / 20)) && !near.has(Math.floor(q[0] / 20) * 7919 + Math.floor(q[1] / 20))) continue; const rx = q[0] - p[0], rz = q[1] - p[1]; for (const R of ground) for (let j = 0; j < R.length - 1; j++) { const a = R[j], b = R[j + 1], sx = b[0] - a[0], sz = b[1] - a[1], D = rx * sz - rz * sx; if (Math.abs(D) < 1e-6) continue; const t = ((a[0] - p[0]) * sz - (a[1] - p[1]) * sx) / D, u = ((a[0] - p[0]) * rz - (a[1] - p[1]) * rx) / D; if (t >= 0 && t < 1 && u >= 0 && u < 1) X.push(L.s[i] + t * (L.s[i + 1] - L.s[i])); } }
    X.sort((a, b) => a - b); for (let i = 0; i < X.length;) { let j = i; while (j + 1 < X.length && X[j + 1] - X[j] < 22) j++; crossing(K, L, X[i], X[j], found, o); i = j + 1; }
  }
  for (const R of ground) for (let i = 0; i < R.length - 1; i++) {
    const [ax, az] = R[i], [bx, bz] = R[i + 1], l = Math.hypot(bx - ax, bz - az); if (l < 0.1) continue; const tx = (bx - ax) / l, tz = (bz - az) / l, nx = -tz, nz = tx, n = Math.max(1, Math.ceil(l / 6));
    for (let k = 0; k < n; k++) {
      const d0 = (l * k) / n, d1 = (l * (k + 1)) / n, x0 = ax + tx * d0, z0 = az + tz * d0, x1 = ax + tx * d1, z1 = az + tz * d1, on = onRoad((x0 + x1) / 2, (z0 + z1) / 2) || onRoad(x0, z0) || onRoad(x1, z1), y = on ? 0.05 : 0.06, g = C.at('walk', x0, z0), S2 = C.at('two', x0, z0), h0 = G(x0, z0), h1 = G(x1, z1), q = (B, o, w, h) => B.quad(x0 + nx * (o - w), h0 + h, z0 + nz * (o - w), x0 + nx * (o + w), h0 + h, z0 + nz * (o + w), x1 + nx * (o + w), h1 + h, z1 + nz * (o + w), x1 + nx * (o - w), h1 + h, z1 + nz * (o - w), 0, 1, 0, 0, d0 * 0.8, 2, d1 * 0.8);
      if (!on) { g.rgb(0x6e6257); q(g, 0, 1.9, y); } S2.rgb(0xaab0b6); if (!on || found.some((p) => Math.hypot(p[0] - x0, p[1] - z0) < 24)) for (const o of [-0.72, 0.72]) q(S2, o, 0.05, on ? 0.052 : 0.2);
      if (Math.floor((along + d1) / 45) > Math.floor((along + d0) / 45)) { const x = x0 + nx * 2.7, z = z0 + nz * 2.7; if (!onRoad(x, z) && !(K.look(x, z) & 1) && K.clear.free(x, z, 0.2, h0, 7.4) && K.clear.free(x0, z0, 0, h0, 7.4)) { const p = C.at('tree', x, z); p.rgb(0x7c7e80); p.cyl(x, h0, z, 0.16, 0.13, 7.4, 6); p.beam(x, h0 + 6.6, z, x - nx * 3.4, h0 + 6.9, z - nz * 3.4, 0.09); p.beam(x, h0 + 7.3, z, x - nx * 3.0, h0 + 6.9, z - nz * 3.0, 0.06); } }
    }
    along += l; const wk = Math.floor(ax / 300) + ',' + Math.floor(az / 300); if (!K.wires.has(wk)) K.wires.set(wk, []); { const a = G(ax, az), b = G(bx, bz); K.wires.get(wk).push(ax, a + 5.6, az, bx, b + 5.6, bz, ax, a + 6.6, az, bx, b + 6.6, bz); }
  }
  return found;
}
function crossing(K, L, s0, s1, found, o2) {
  const C = K.C, m = K.net.at(L, (s0 + s1) / 2); if (o2.quiet && o2.quiet(m.x, m.z)) return; found.push([m.x, m.z]);
  { const g = C.at('paint', m.x, m.z); g.rgb(0x8a7a64); for (let s = s0 - 1.9; s < s1 + 1.9; s += 0.62) K.strip(g, L, s, s + 0.5, -m.hw, m.hw); } // 踏切板
  for (const [s, f] of [[s0 - 4.2, 1], [s1 + 4.2, -1]]) { // f：線路へ向かう向き
    if (s < 0.5 || s > L.len - 0.5) continue; const p = K.net.at(L, s), fx = p.nz * f, fz = -p.nx * f, st = C.at('paint', p.x, p.z); st.rgb(0xe4e2d8); if (f > 0) K.strip(st, L, s - 1.2, s - 0.8, -p.hw + 0.3, 0); else K.strip(st, L, s + 0.8, s + 1.2, 0, p.hw - 0.3);
    for (const sd of [-1, 1]) {
      let o = p.hw + EDGE + 0.75, x, z, Y, q = 0; for (; q < 10; q++, o += 0.3) { x = p.x + p.nx * sd * o; z = p.z + p.nz * sd * o; Y = K.gnd(x, z); K.corridor.levelY = Y; if (K.corridor.query(x, z).d >= 0.65 && !K.inFill(x, z)) break; } if (q > 9) continue; // 端から 0.65m 以上・縁石の外へ K.posts.push([x, z, Y, 'crossing']);
      const g = C.at('tree', x, z), e = C.at('glow', x, z), rot = Math.atan2(-fx, -fz); for (let k = 0; k < 6; k++) { g.rgb(k % 2 ? 0x18181a : 0xe8b010); g.cyl(x, Y + k * 0.7, z, 0.1, 0.1, 0.7, 7); }
      const bx = x - fx * 0.12, bz = z - fz * 0.12; for (const a of [0.78, -0.78]) { for (let k = 0; k < 6; k++) { const t0 = (k / 6 - 0.5) * 1.5, t1 = ((k + 1) / 6 - 0.5) * 1.5, ca = Math.cos(a), sa = Math.sin(a); g.rgb(k % 2 ? 0x18181a : 0xf0c020); g.beam(bx + p.nx * t0 * ca, Y + 3.7 + t0 * sa, bz + p.nz * t0 * ca, bx + p.nx * t1 * ca, Y + 3.7 + t1 * sa, bz + p.nz * t1 * ca, 0.16, 0.05); } }
      for (const k of [-0.42, 0.42]) { g.rgb(0x141416); g.cyl(x + p.nx * k, Y + 2.55, z + p.nz * k, 0.21, 0.21, 0.42, 8, true); e.rgb(0x5a0c08); e.blob(x + p.nx * k - fx * 0.2, Y + 2.76, z + p.nz * k - fz * 0.2, 0.13, 0.13, 0.13, 1, 1, 7, 4); }
      // 遮断機：竿は上げたまま
      const gx = x + fx * 0.8, gz = z + fz * 0.8; g.rgb(0xe8b010); g.box(gx, Y, gz, 0.5, 1.15, 0.5, rot); for (let k = 0; k < 8; k++) { g.rgb(k % 2 ? 0x18181a : 0xf0c020); const h0 = Y + 1 + k * 0.72, i0 = k * 0.05; g.beam(gx - p.nx * sd * i0, h0, gz - p.nz * sd * i0, gx - p.nx * sd * (i0 + 0.05), h0 + 0.72, gz - p.nz * sd * (i0 + 0.05), 0.09); }
    }
    K.pool(p.x, p.z, p.nx, p.nz, 2 * p.hw + 10, 14, 0xf0f4ff, 0.24);
  }
}
