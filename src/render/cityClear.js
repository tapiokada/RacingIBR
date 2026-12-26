// 街（南横浜・尼崎）：車が走れる範囲（corridor）の上に、ぶつかりそうな高さ（路面から 0.3〜2.1m）の物を描かないための共通の判定
const LO = 0.3, HI = 2.1, M = 0.3; // 高さの範囲（車は 1.5m ほど。商店街の提灯のように上に渡した物は残す）と、車道の端からの許す食い込み [m]
export class Drivable {
  constructor(corridor, base, flat = false) { // flat：地面の高さがどこも同じ（高さが外れる物をすぐ外せる）
    this.flat = flat;
    this.c = corridor; this.base = base; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const s of corridor.segs) { x0 = Math.min(x0, s.ax, s.bx); x1 = Math.max(x1, s.ax, s.bx); z0 = Math.min(z0, s.az, s.bz); z1 = Math.max(z1, s.az, s.bz); }
    this.x0 = Math.floor(x0) - 30; this.z0 = Math.floor(z0) - 30; this.w = Math.ceil(x1) + 30 - this.x0; this.h = Math.ceil(z1) + 30 - this.z0; const B = (this.bits = new Uint8Array(this.w * this.h));
    const cw = (this.cw = Math.ceil(this.w / 8)), F = (this.fine = []); // 細かい格子（8m）ごとの道の区間
    for (const s of corridor.segs) { const e = s.hw + 1; for (let j = Math.floor((Math.min(s.az, s.bz) - e - this.z0) / 8); j <= (Math.max(s.az, s.bz) + e - this.z0) / 8; j++) for (let i = Math.floor((Math.min(s.ax, s.bx) - e - this.x0) / 8); i <= (Math.max(s.ax, s.bx) + e - this.x0) / 8; i++) (F[j * cw + i] || (F[j * cw + i] = [])).push(s); }
    for (const s of corridor.segs) { const r = s.hw - M + 0.71, dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1, X0 = Math.floor(Math.min(s.ax, s.bx) - r), X1 = Math.max(s.ax, s.bx) + r, rr = r * r; const at = (x, pz) => { const px = x + 0.5 - s.ax, q = (px * dx + pz * dz) / l2, t = q < 0 ? 0 : q > 1 ? 1 : q, a = px - dx * t, b = pz - dz * t; return a * a + b * b < rr; }; for (let z = Math.floor(Math.min(s.az, s.bz) - r); z <= Math.max(s.az, s.bz) + r; z++) { const pz = z + 0.5 - s.az; let a = X0, b = Math.floor(X1); while (a <= b && !at(a, pz)) a++; if (a > b) continue; while (!at(b, pz)) b--; const o = (z - this.z0) * this.w - this.x0; B.fill(1, o + a, o + b + 1); } } // 外へふくらんだ形なので、行ごとに両端だけ調べて間を埋める
    const N = (this.nb = new Uint8Array(cw * (Math.ceil(this.h / 8) + 1))); for (let j = 0; j < this.h; j++) for (let i = 0, o = j * this.w, q = (j >> 3) * cw; i < this.w; i++) if (B[o + i]) N[q + (i >> 3)] = 1; // 8m のます目の中に車道があるか
  }
  near(x, z) { const i = Math.floor(x) - this.x0, j = Math.floor(z) - this.z0; return i >= 0 && j >= 0 && i < this.w && j < this.h && this.bits[j * this.w + i] === 1; }
  // (x,z) に y0〜y1 の高さの物があると車道にかかるか（m：端からの食い込み。負なら余裕を取る）
  hit(x, z, y0, y1, m = M) {
    if (m >= M && !this.near(x, z)) return false; const c = this.c, L = this.fine[Math.floor((z - this.z0) / 8) * this.cw + Math.floor((x - this.x0) / 8)]; if (!L) return false; if (L.g === undefined) { const g = this.base((Math.floor((x - this.x0) / 8) + 0.5) * 8 + this.x0, (Math.floor((z - this.z0) / 8) + 0.5) * 8 + this.z0); L.g = L.some((s) => s.y != null && Math.abs(s.y - g) > 0.6) ? NaN : g; } if (this.flat ? y0 >= L.g + HI || y1 <= L.g + LO : y0 > L.g + 5.5 || y1 < L.g - 3) return false; let b = null, on = false;
    if (m === M) { // よく使う幅は、区間の値を並べておいて、まず平らな距離だけで外す（ほとんどは縁石の外）
      let F = L.f; if (!F) { F = L.f = new Float64Array(L.length * 6); L.forEach((s, i) => { const dx = s.bx - s.ax, dz = s.bz - s.az, r = s.hw - M; F[i * 6] = s.ax; F[i * 6 + 1] = s.az; F[i * 6 + 2] = dx; F[i * 6 + 3] = dz; F[i * 6 + 4] = dx * dx + dz * dz; F[i * 6 + 5] = r < 0 ? -1 : r * r; }); }
      let any = false; for (let i = 0; i < F.length; i += 6) { const px = x - F[i], pz = z - F[i + 1], dx = F[i + 2], dz = F[i + 3], l2 = F[i + 4]; let t = l2 ? (px * dx + pz * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px - dx * t, ez = pz - dz * t; if (ex * ex + ez * ez <= F[i + 5]) { any = true; break; } }
      if (!any) return false;
    }
    for (const s of L) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0, ex = x - s.ax - dx * t, ez = z - s.az - dz * t, r = s.hw - m; if (r < 0 || ex * ex + ez * ez > r * r) continue;
      if (b == null) b = this.base(x, z); const up = s.y != null && Math.abs(s.y - b) > 1, g = up ? s.y : b; if (y1 > g + (up ? LO + 0.2 : LO) && y0 < g + HI) { on = true; break; }
    }
    if (!on) return false; const k = (Math.floor(x / c.cell) * 73856093) ^ (Math.floor(z / c.cell) * 19349663);
    for (const i of c.ogrid.get(k) || []) { const s = c.obs[i], dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0; if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.hw + 0.35) return false; } // 中央分離帯・擁壁の上は当たりがある
    return true;
  }
  // 置く物（半径 r・高さ h）が車道にかからないか
  free(x, z, r = 0, y = null, h = 2.5) { const g = y ?? this.base(x, z); return !this.hit(x, z, g, g + h, -r); }
  // 門・アーチを立てる所：柱（中心から横へ offs(半幅)）が全部車道の外になる所を、道に沿って前後 36m まで探す。onRoad(x,z)：近い道の上の点
  gate(onRoad, x, z, offs) {
    const p0 = onRoad(x, z), tx = p0.nz, tz = -p0.nx;
    for (let k = 0; k <= 24; k++) for (const s of k ? [1, -1] : [1]) { const p = k ? onRoad(p0.x + tx * k * 1.5 * s, p0.z + tz * k * 1.5 * s) : p0; if (offs(p.hw).every((o) => [-o, o].every((a) => this.free(p.x + p.nx * a, p.z + p.nz * a, 0.25)))) return p; }
    return p0;
  }
  // 箱（中心 x,z・向き rot・横 u0〜u1・奥行 v0〜v1）が車道にかからない、一番近い所
  fit(x, z, rot, u0, u1, v0, v1) {
    const c = Math.cos(rot), s = Math.sin(rot), ok = (X, Z) => { for (let u = u0; ; u = Math.min(u1, u + 2)) { for (let v = v0; ; v = Math.min(v1, v + 2)) { if (!this.free(X + u * c + v * s, Z - u * s + v * c, 0.3)) return false; if (v >= v1) break; } if (u >= u1) return true; } };
    for (let r = 0; r <= 24; r++) for (let k = 0, n = r ? 16 : 1; k < n; k++) { const a = (k / n) * Math.PI * 2, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; if (ok(X, Z)) return { x: X, z: Z }; }
    return { x, z };
  }
  // 頂点の並び（Merge・Geo）から、車道にかかる面だけを消す。1 つの面（四角形＝三角形 2 つ）ごとに見る。消した面の数を返す
  sweep(pos, idx, m = idx.length, from = 0, to = m) {
    let n = 0; const { x0, z0, cw, nb, bits, w, h } = this, ch = Math.floor(nb.length / cw); let lastI = -9, lastOn = false, ly0 = 0, ly1 = 0, lx0 = 0, lz0 = 0, lx1 = 0, lz1 = 0;
    for (let i = from; i + 2 < m && i < to; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2]; if (a === b) continue;
      const ax = pos[a * 3], az = pos[a * 3 + 2], bx = pos[b * 3], bz = pos[b * 3 + 2], cx = pos[c * 3], cz = pos[c * 3 + 2];
      { // 車道のある 8m のます目にかからない面は早く飛ばす
        const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / 8)), i1 = Math.min(cw - 1, Math.floor((Math.max(ax, bx, cx) - x0) / 8)), j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / 8)), j1 = Math.min(ch - 1, Math.floor((Math.max(az, bz, cz) - z0) / 8)); let any = false;
        for (let j = j0; j <= j1 && !any; j++) for (let k = i0; k <= i1; k++) if (nb[j * cw + k]) { any = true; break; }
        if (!any) continue;
      }
      const L = Math.sqrt(Math.max((ax - bx) ** 2 + (az - bz) ** 2, (bx - cx) ** 2 + (bz - cz) ** 2, (cx - ax) ** 2 + (cz - az) ** 2)), q = Math.min(24, Math.max(1, Math.ceil(L / 1.2))); if (L > 40) continue;
      const ay = pos[a * 3 + 1], by = pos[b * 3 + 1], cy = pos[c * 3 + 1], y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy); let on = false;
      // 縦の面は、真上から見ると 1 本の線：同じ点を何度も調べない。四角形のもう片方（同じ線・同じ高さの幅）も飛ばす
      const v1 = ax === bx && az === bz, v2 = bx === cx && bz === cz, v3 = cx === ax && cz === az, wall = v1 || v2 || v3, pv = wall && !lastOn && lastI === i - 3 && y0 === ly0 && y1 === ly1 && ((ax === lx0 && az === lz0) || (ax === lx1 && az === lz1)) && ((bx === lx0 && bz === lz0) || (bx === lx1 && bz === lz1)) && ((cx === lx0 && cz === lz0) || (cx === lx1 && cz === lz1));
      if (wall) { lastI = i; ly0 = y0; ly1 = y1; lx0 = ax; lz0 = az; lx1 = v1 ? cx : bx; lz1 = v1 ? cz : bz; }
      if (pv) continue;
      if (wall) { for (let k = 0; k <= q; k++) { const t = k / q, x = lx0 + (lx1 - lx0) * t, z = lz0 + (lz1 - lz0) * t, I = Math.floor(x) - x0, J = Math.floor(z) - z0; if (I >= 0 && J >= 0 && I < w && J < h && bits[J * w + I] === 1 && this.hit(x, z, y0, y1)) { on = true; break; } } lastOn = on; }
      else for (let e = 0; e < 3 && !on; e++) {
        const ux = e === 0 ? ax : e === 1 ? bx : cx, uz = e === 0 ? az : e === 1 ? bz : cz, vx = e === 0 ? bx : e === 1 ? cx : ax, vz = e === 0 ? bz : e === 1 ? cz : az;
        for (let k = 0; k < q; k++) { const t = k / q, x = ux + (vx - ux) * t, z = uz + (vz - uz) * t, I = Math.floor(x) - x0, J = Math.floor(z) - z0; if (I >= 0 && J >= 0 && I < w && J < h && bits[J * w + I] === 1 && this.hit(x, z, y0, y1)) { on = true; break; } }
      }
      if (!on) continue; n++; idx[i + 1] = idx[i + 2] = a; // 同じ四角形のもう片方も
      for (const j of [i - 3, i + 3]) if (j >= 0 && j + 2 < m && [idx[j], idx[j + 1], idx[j + 2]].filter((v) => v === a || v === b || v === c).length === 2) idx[j + 1] = idx[j + 2] = idx[j];
    }
    return n;
  }
}
