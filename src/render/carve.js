// 首都高（C1・5号）の地形メッシュの高さ：地面より低い道路（掘割・トンネル・地盤より低い高架の連絡路）に地面がかぶらないよう削る
// three.js に依存しない（tools/carve_test.mjs からも使う）
// T：地形（20m格子、H に高さ）、lanes：車線。返り値は格子の頂点ごとの高さ（Float32Array）
export const SK_CARVE_MARGIN = 4; // 新環状の 50m 格子の地形を路面より下げる深さ
export const CARVE_R = 34; // 道路の中心からこの距離までの格子点を下げる（20m格子の三角形が路面の上にかぶらない距離：対角の半分＋路面の半幅）
// margin：路面より下げる深さ。格子が粗い（50m）と、坂の途中で隣の格子点との補間が路面の高さまで上がるので深めに
export function carveTerrain(T, lanes, carveR = CARVE_R, margin = 1.0) {
  const nx = T.nx, nz = T.nz, H = new Float32Array(nx * nz);
  for (let k = 0; k < H.length; k++) H[k] = T.H[k] - 0.3;
  const each = (C, i, R, f) => {
    const ci = Math.round((C.x[i] - T.x0) / T.cell), cj = Math.round((C.z[i] - T.z0) / T.cell), n = Math.ceil(R / T.cell);
    for (let dj = -n; dj <= n; dj++) for (let di = -n; di <= n; di++) {
      const gi = ci + di, gj = cj + dj; if (gi < 0 || gj < 0 || gi >= nx || gj >= nz) continue;
      const d = Math.hypot(T.x0 + gi * T.cell - C.x[i], T.z0 + gj * T.cell - C.z[i]);
      if (d <= R) f(gj * nx + gi, d);
    }
  };
  // ① トンネル：地面を天井（路面＋5.6m）より上に保つ
  for (const C of lanes) for (let i = 0; i < C.n; i += 2) if (C.kind[i] === 2) each(C, i, 14, (k) => { H[k] = Math.max(H[k], C.y[i] + 6.2); });
  // ② トンネル以外で地面が路面より高い所（掘割、地盤より低い高架・連絡路）：周りの地面を路面より 1m 下げる（こちらを優先）
  for (const C of lanes) for (let i = 0; i < C.n; i += 2) {
    if (C.kind[i] === 2) continue;
    each(C, i, carveR, (k) => { if (H[k] > C.y[i] - margin) H[k] = C.y[i] - margin; });
  }
  // ③ ②で下げた地面の斜面（20m格子の三角形）がトンネルの中（路面〜天井）を通る所は、そのトンネルの周りの地面を路面より下げる
  //    （掘割や連絡路がトンネルの横を通る JCT 付近。トンネルの外側の箱は描いているので、上から見えても穴にはならない）
  for (let pass = 0; pass < 12; pass++) {
    let fixed = 0;
    for (const C of lanes) for (let i = 0; i < C.n; i++) {
      if (C.kind[i] !== 2) continue;
      const nx = C.tz[i], nz = -C.tx[i];
      let inside = false;
      for (const lat of [0, -(C.hw[i] + 0.75), C.hw[i] + 0.75, -(C.hw[i] + 1.5), C.hw[i] + 1.5]) {
        const h = meshHeight(T, H, C.x[i] + nx * lat, C.z[i] + nz * lat);
        if (h > C.y[i] - 0.3 && h < C.y[i] + 6.0) { inside = true; break; }
      }
      if (!inside) continue;
      // 粗い格子では、その点を含む三角形の頂点が対角線（格子の1.4倍）ほど離れていることがあるので、格子の 1.5 倍までは下げる
      each(C, i, Math.max(carveR, T.cell * 1.5), (k) => { if (H[k] > C.y[i] - margin) { H[k] = C.y[i] - margin; fixed++; } });
    }
    if (!fixed) break;
  }
  return H;
}
// 地形メッシュ（各格子を a-c-b / b-c-d の2つの三角形に分割）の (x,z) での高さ
export function meshHeight(T, H, x, z) {
  const fx = (x - T.x0) / T.cell, fz = (z - T.z0) / T.cell;
  const i = Math.max(0, Math.min(T.nx - 2, Math.floor(fx))), j = Math.max(0, Math.min(T.nz - 2, Math.floor(fz)));
  const u = fx - i, v = fz - j, a = H[j * T.nx + i], b = H[j * T.nx + i + 1], c = H[(j + 1) * T.nx + i], d = H[(j + 1) * T.nx + i + 1];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

// トンネルの点の格子（建物の下端の制限用）
export function tunnelIndex(lanes, cell = 20) {
  const grid = new Map();
  for (const C of lanes) for (let i = 0; i < C.n; i++) {
    if (C.kind[i] !== 2) continue;
    const k = Math.floor(C.x[i] / cell) * 7919 + Math.floor(C.z[i] / cell);
    (grid.get(k) || grid.set(k, []).get(k)).push([C.x[i], C.z[i], C.y[i], C.hw[i] + 0.75]);
  }
  return { grid, cell };
}
// 建物の下端の高さ：掘割の周りでは削った地面まで延ばす（建物が浮いて見えないように）。
// ただし建物の下（外周から 2.5m 以内）をトンネルが通る所は、トンネルの天井（路面＋6m）より下には延ばさない
// （トンネルの周りの地面を下げた所で、建物の壁がトンネルの中まで下りていた）
export function buildingBase(T, H, tidx, pts, top) {
  let gy = top;
  for (const p of pts) gy = Math.min(gy, meshHeight(T, H, p[0], p[1]) - 0.2);
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  const c = tidx.cell, m = 12;
  let floor = -1e9;
  for (let gx = Math.floor((x0 - m) / c); gx <= Math.floor((x1 + m) / c); gx++) for (let gz = Math.floor((z0 - m) / c); gz <= Math.floor((z1 + m) / c); gz++) {
    for (const [tx, tz, ty, thw] of tidx.grid.get(gx * 7919 + gz) || []) {
      if (tx < x0 - thw - 2.5 || tx > x1 + thw + 2.5 || tz < z0 - thw - 2.5 || tz > z1 + thw + 2.5) continue;
      // 外周からの距離（中なら 0）
      let inside = false, dmin = 1e9;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[j];
        if ((az > tz) !== (bz > tz) && tx < ((bx - ax) * (tz - az)) / (bz - az) + ax) inside = !inside;
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((tx - ax) * dx + (tz - az) * dz) / l2));
        dmin = Math.min(dmin, Math.hypot(tx - ax - dx * t, tz - az - dz * t));
      }
      if (inside || dmin < thw + 2.5) floor = Math.max(floor, ty + 6.0);
    }
  }
  return Math.max(gy, Math.min(floor, top - 0.5));
}
