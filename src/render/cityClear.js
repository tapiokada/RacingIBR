// 街（南横浜・尼崎）：車が走れる範囲（corridor）の上に、ぶつかりそうな高さ（路面から 0.3〜2.1m）の物を描かないための共通の判定
const LO = 0.3, HI = 2.1, M = 0.3; // 高さの範囲（車は 1.5m ほど。商店街の提灯のように上に渡した物は残す）と、車道の端からの許す食い込み [m]
export class Drivable {
  constructor(corridor, base) {
    this.c = corridor; this.base = base; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const s of corridor.segs) { x0 = Math.min(x0, s.ax, s.bx); x1 = Math.max(x1, s.ax, s.bx); z0 = Math.min(z0, s.az, s.bz); z1 = Math.max(z1, s.az, s.bz); }
    this.x0 = Math.floor(x0) - 30; this.z0 = Math.floor(z0) - 30; this.w = Math.ceil(x1) + 30 - this.x0; this.h = Math.ceil(z1) + 30 - this.z0; const B = (this.bits = new Uint8Array(this.w * this.h));
    const cw = (this.cw = Math.ceil(this.w / 8)), F = (this.fine = []); // 細かい格子（8m）ごとの道の区間
    for (const s of corridor.segs) { const e = s.hw + 1; for (let j = Math.floor((Math.min(s.az, s.bz) - e - this.z0) / 8); j <= (Math.max(s.az, s.bz) + e - this.z0) / 8; j++) for (let i = Math.floor((Math.min(s.ax, s.bx) - e - this.x0) / 8); i <= (Math.max(s.ax, s.bx) + e - this.x0) / 8; i++) (F[j * cw + i] || (F[j * cw + i] = [])).push(s); }
    for (const s of corridor.segs) { const r = s.hw - M + 0.71, dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1; for (let z = Math.floor(Math.min(s.az, s.bz) - r); z <= Math.max(s.az, s.bz) + r; z++) for (let x = Math.floor(Math.min(s.ax, s.bx) - r); x <= Math.max(s.ax, s.bx) + r; x++) { const px = x + 0.5 - s.ax, pz = z + 0.5 - s.az, t = Math.max(0, Math.min(1, (px * dx + pz * dz) / l2)); if ((px - dx * t) ** 2 + (pz - dz * t) ** 2 < r * r) B[(z - this.z0) * this.w + x - this.x0] = 1; } }
  }
  near(x, z) { const i = Math.floor(x) - this.x0, j = Math.floor(z) - this.z0; return i >= 0 && j >= 0 && i < this.w && j < this.h && this.bits[j * this.w + i] === 1; }
  // (x,z) に y0〜y1 の高さの物があると車道にかかるか（m：端からの食い込み。負なら余裕を取る）
  hit(x, z, y0, y1, m = M) {
    if (m >= M && !this.near(x, z)) return false; const c = this.c, L = this.fine[Math.floor((z - this.z0) / 8) * this.cw + Math.floor((x - this.x0) / 8)]; if (!L) return false; const k = (Math.floor(x / c.cell) * 73856093) ^ (Math.floor(z / c.cell) * 19349663); let b = null, on = false;
    for (const s of L) {
      const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0, ex = x - s.ax - dx * t, ez = z - s.az - dz * t, r = s.hw - m; if (r < 0 || ex * ex + ez * ez > r * r) continue;
      if (b == null) b = this.base(x, z); const up = s.y != null && Math.abs(s.y - b) > 1, g = up ? s.y : b; if (y1 > g + (up ? LO + 0.2 : LO) && y0 < g + HI) { on = true; break; }
    }
    if (!on) return false;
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
  sweep(pos, idx, m = idx.length) {
    let n = 0; const P = (v, a) => pos[v * 3 + a];
    for (let i = 0; i + 2 < m; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2]; if (a === b) continue;
      const ci = Math.floor((pos[a * 3] - this.x0) / 8), cj = Math.floor((pos[a * 3 + 2] - this.z0) / 8); if (!this.fine[cj * this.cw + ci] && ci === Math.floor((pos[b * 3] - this.x0) / 8) && ci === Math.floor((pos[c * 3] - this.x0) / 8) && cj === Math.floor((pos[b * 3 + 2] - this.z0) / 8) && cj === Math.floor((pos[c * 3 + 2] - this.z0) / 8)) continue; // 3 点とも道のない同じます目：早く飛ばす
      const y0 = Math.min(P(a, 1), P(b, 1), P(c, 1)), y1 = Math.max(P(a, 1), P(b, 1), P(c, 1)); let on = false;
      const L = Math.max(Math.hypot(P(a, 0) - P(b, 0), P(a, 2) - P(b, 2)), Math.hypot(P(b, 0) - P(c, 0), P(b, 2) - P(c, 2)), Math.hypot(P(c, 0) - P(a, 0), P(c, 2) - P(a, 2))), q = Math.min(24, Math.max(1, Math.ceil(L / 1.2))); if (L > 40) continue;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) { for (let k = 0; k < q && !on; k++) { const t = k / q; on = this.hit(P(u, 0) + (P(v, 0) - P(u, 0)) * t, P(u, 2) + (P(v, 2) - P(u, 2)) * t, y0, y1); } if (on) break; }
      if (!on) continue; n++; idx[i + 1] = idx[i + 2] = a; // 同じ四角形のもう片方も
      for (const j of [i - 3, i + 3]) if (j >= 0 && j + 2 < m && [idx[j], idx[j + 1], idx[j + 2]].filter((v) => v === a || v === b || v === c).length === 2) idx[j + 1] = idx[j + 2] = idx[j];
    }
    return n;
  }
}
