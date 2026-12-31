// 地面の格子（10m）を、描いた路面の下へ収める。車道の面そのもの（kind 'road' の三角形）を約 1.5m ごとに見て、地面の面が路面のすぐ下（gap m）より上に来る升目だけを 5×5 に分け、
// 出ている点だけを下げる（路面と重ならない所の地面は動かさない。まわりの升目との境は元の線のままなので、すき間はできない）
export const SUB = 5;
// Y：格子の高さ nx×nz（原点 x0,z0・間隔 cell）。roads：三角形の入れ物 [{ pos, idx, m }]、pts：路面の点 [x, z, y, …]。返り値：升目の番号 → 6×6 の高さ
export function fitGround(Y, nx, nz, x0, z0, cell, roads, pts = [], gap = 0.06, tp = null) {
  const cut = new Set(), N = nx * SUB, rd = tp && !tp.w;
  const each = (f, pick) => { // f(x, z, y)。pick(x の範囲, z の範囲, いちばん低い y) が false の三角形は飛ばす
    for (const { pos: P, idx: I, m } of roads) for (let t = 0; t < m; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = P[a], az = P[a + 2], bx = P[b] - ax, bz = P[b + 2] - az, cx = P[c] - ax, cz = P[c + 2] - az, ay = P[a + 1], by = P[b + 1] - ay, cy = P[c + 1] - ay, ex = ax + (bx > cx ? (bx > 0 ? bx : 0) : cx > 0 ? cx : 0), wx = ax + (bx < cx ? (bx < 0 ? bx : 0) : cx < 0 ? cx : 0), ez = az + (bz > cz ? (bz > 0 ? bz : 0) : cz > 0 ? cz : 0), wz = az + (bz < cz ? (bz < 0 ? bz : 0) : cz < 0 ? cz : 0), ly = ay + (by < cy ? (by < 0 ? by : 0) : cy < 0 ? cy : 0); if (!pick((wx - x0) / cell | 0, (ex - x0) / cell | 0, (wz - z0) / cell | 0, (ez - z0) / cell | 0, ly)) continue; const n = Math.min(24, Math.max(1, Math.ceil(Math.sqrt(Math.max(bx * bx + bz * bz, cx * cx + cz * cz, (bx - cx) ** 2 + (bz - cz) ** 2)) / 1.5)));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n; f(ax + bx * u + cx * v, az + bz * u + cz * v, ay + by * u + cy * v); }
    }
    for (let i = 0; i < pts.length; i += 3) f(pts[i], pts[i + 1], pts[i + 2]);
  };
  const coarse = (i, j, u, v) => { const k = j * nx + i, a = Y[k], b = Y[k + 1], d = Y[k + nx], e = Y[k + nx + 1]; return u + v <= 1 ? a + (b - a) * u + (d - a) * v : e + (d - e) * (1 - u) + (b - e) * (1 - v); };
  // 地面は下げるだけなので、いま出ている点だけを覚えればよい（ほかの点は後から出ることがない）
  const D = []; if (rd) { let k = 0; for (let n = tp.get(16); n > 0; n--) cut.add((k += tp.get(16))); } else each((x, z, y) => { const fx = (x - x0) / cell, fz = (z - z0) / cell, i = Math.floor(fx), j = Math.floor(fz); if (i < 0 || j < 0 || i > nx - 2 || j > nz - 2) return; const h = coarse(i, j, fx - i, fz - j); if (h > y - gap && h < y + 90) { D.push(fx, fz, y - gap); cut.add(j * nx + i); } }, (a, b, c, d, y) => { if (a < 0 || c < 0 || b > nx - 2 || d > nz - 2) return false; y -= gap; for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const k = j * nx + i; if (Y[k] > y || Y[k + 1] > y || Y[k + nx] > y || Y[k + nx + 1] > y) return true; } return false; });
  if (!cut.size) return new Map();
  const FY = new Float32Array(N * nz * SUB).fill(NaN); // 細かい点の高さ（要る所だけ入れる）
  const fy = (a, b) => { const k = b * N + a; let v = FY[k]; if (v !== v) { const i = Math.min(nx - 2, Math.floor(a / SUB)), j = Math.min(nz - 2, Math.floor(b / SUB)); FY[k] = v = coarse(i, j, a / SUB - i, b / SUB - j); } return v; };
  const free = (a, b) => { const p = a % SUB === 0, q = b % SUB === 0, i = Math.floor(a / SUB), j = Math.floor(b / SUB); return cut.has(j * nx + i) && (!p || cut.has(j * nx + i - 1)) && (!q || cut.has((j - 1) * nx + i)) && (!(p && q) || cut.has((j - 1) * nx + i - 1)); };
  for (let round = rd ? 6 : 0; round < 6; round++) {
    const slot = new Map(), H = 20, B = new Int32Array((cut.size) * H * H).fill(-1); for (const k of cut) slot.set(k, slot.size); // 0.5m のます目ごとに、いちばん低い点だけを残す
    for (let q = 0; q < D.length; q += 3) { const i = Math.floor(D[q]), j = Math.floor(D[q + 1]), s = slot.get(j * nx + i); if (s === undefined) continue; const b = (s * H + Math.floor((D[q + 1] - j) * H)) * H + Math.floor((D[q] - i) * H), p = B[b]; if (p < 0 || D[q + 2] < D[p + 2]) B[b] = q; }
    const E = B.filter((q) => q >= 0); let act = E;
    const FR = new Uint8Array(N * nz * SUB), fr = (a, b) => { const k = b * N + a; let v = FR[k]; if (!v) FR[k] = v = free(a, b) ? 2 : 1; return v - 1; }; let more = 0;
    for (let it = 0; it < 24; it++) { let mx = 0; const last = it === 23, all = it % 6 === 0 || last, W = all ? new Int32Array(E.length) : null; let w = 0; for (const q of all ? E : act) {
      const gx = D[q] * SUB, gz = D[q + 1] * SUB, a = Math.floor(gx), b = Math.floor(gz), u = gx - a, v = gz - b, s = u + v <= 1, w0 = s ? 1 - u - v : u + v - 1, w1 = s ? u : 1 - v, w2 = s ? v : 1 - u, a0 = s ? a : a + 1, b0 = s ? b : b + 1; // w0：角、w1：右上、w2：左下
      const h0 = fy(a0, b0), h1 = fy(a + 1, b), h2 = fy(a, b + 1), o = h0 * w0 + h1 * w1 + h2 * w2 - D[q + 2]; if (all && o > -0.03) W[w++] = q; if (o <= 0.003) continue; if (o > mx) mx = o;
      const f0 = w0 * fr(a0, b0), f1 = w1 * fr(a + 1, b), f2 = w2 * fr(a, b + 1), t = f0 * f0 + f1 * f1 + f2 * f2;
      if (last || t < 0.05) { // 境の点が動かせない：となりの升目も分ける
        const i = Math.floor(D[q]), j = Math.floor(D[q + 1]), U = D[q] - i, V = D[q + 1] - j; for (const [di, dj, on] of [[-1, 0, U < 0.25], [1, 0, U > 0.75], [0, -1, V < 0.25], [0, 1, V > 0.75]]) if (on) for (const e of [0, dj ? 0 : V < 0.25 ? -1 : V > 0.75 ? 1 : 0]) { const k = (j + dj + e) * nx + i + di; if (i + di >= 0 && i + di < nx - 1 && j + dj + e >= 0 && j + dj + e < nz - 1 && !cut.has(k)) { cut.add(k); more++; } } if (t < 0.05) continue;
      }
      const e = o / t; if (f0) FY[b0 * N + a0] = h0 - e * f0; if (f1) FY[b * N + a + 1] = h1 - e * f1; if (f2) FY[(b + 1) * N + a] = h2 - e * f2;
    } if (all) act = W.subarray(0, w); if (all && mx < 0.004) break; }
    if (!more) break;
  }
  // 記録：升目の番号（前との差）と、元の地面から下げた点の高さ
  const cells = [...cut].sort((a, b) => a - b), put = (a, b) => { const k = b * N + a; if (seen.has(k)) return; seen.add(k); if (rd) { if (tp.get(1)) FY[k] = tp.f32(0); return; } const v = fy(a, b); FY[k] = NaN; const on = fy(a, b) !== v; tp.put(on, 1); FY[k] = on ? tp.f32(v) : v; }, seen = new Set();
  if (tp) { if (tp.w) { tp.put(cells.length, 16); let p = 0; for (const k of cells) { tp.put(k - p, 16); p = k; } } for (const k of cells) { const i = k % nx, j = (k - i) / nx; for (let b = 0; b <= SUB; b++) for (let a = 0; a <= SUB; a++) put(i * SUB + a, j * SUB + b); } tp.mark(0x5a5); }
  const out = new Map(); for (const k of cut) { const i = k % nx, j = (k - i) / nx, H = new Float32Array((SUB + 1) ** 2); for (let b = 0; b <= SUB; b++) for (let a = 0; a <= SUB; a++) H[b * (SUB + 1) + a] = fy(i * SUB + a, j * SUB + b); out.set(k, H); }
  return out;
}
