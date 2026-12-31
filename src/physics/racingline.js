// 街のコースの走行ライン：道の中で、曲がりの強さの 2 乗の合計が最小になる線（アウト・イン・アウト）。
// 線の上に等間隔（H m）の点 q を置き、Σ|q[k-1] − 2q[k] + q[k+1]|² ＋ len・Σ|q[k+1] − q[k]|²（短さ）を、道の端から margin m 以上離れる条件の下で小さくする（ADMM：
// 「なめらかにする」（巡回の 5 重対角の連立方程式）と「道の中へ戻す」（いちばん近い中心線の点からの距離で見る）を交互に繰り返す）。
// 点をコースの点の番号ではなく線の上の距離で並べるので、半径 5m ほどの交差点の内側でも点が詰まらず、折れ・逆戻りができない。
// 返り値：コースの点ごとの、中心線からの横のずれ（+ が右）

// 街のコース・街道コース（南横浜・尼崎）：path.lineOff・lx・lz・lseg・curv を、はじめて使うときに計算する（1 コース 0.1〜0.6 秒。
// コースの一覧を出すだけの画面では計算しない）。path.smooth：このなめらかな線（AI は線の曲がりに合わせてハンドルを切る：RaceAI.ultraSteer）
const LINE = ['lineOff', 'lx', 'lz', 'lseg', 'curv'];
// コースの lineHold：[[x, z, 半径, 弱まり終わる半径], …]。片側が 5m ほどの U ターンのように、なめらかな線が内側を突っ切ってしまう所は、道のまん中を回る
function holdLine(path, off) {
  for (const [x, z, a, b] of path.C?.lineHold || []) for (let i = 0; i < path.n; i++) { const d = Math.hypot(path.x[i] - x, path.z[i] - z), t = Math.max(0, Math.min(1, (d - a) / (b - a))); off[i] *= t * t * (3 - 2 * t); }
}
export function lazySmoothLine(path) {
  path.smooth = true;
  let busy = false;
  for (const k of LINE) Object.defineProperty(path, k, {
    configurable: true, enumerable: true,
    get() { // 自分（または path を継いだ候補の線）がまだ持っていない
      if (busy) return undefined;
      busy = true;
      const off = smoothLineOffsets(path); holdLine(path, off);
      for (const q of LINE) Object.defineProperty(path, q, { value: null, writable: true, configurable: true, enumerable: true });
      const f0 = path.forceOff; path.forceOff = off; path.buildRacingLine(); path.forceOff = f0;
      return path[k];
    },
    set(v) { Object.defineProperty(this, k, { value: v, writable: true, configurable: true, enumerable: true }); },
  });
}
// きつい曲がり（半径 12m 未満）では、向きを変えはじめる遅れの分だけ遅く入る（曲率を大きめに見る）
export const tightK = (path, k) => (path.smooth ? k * (1 + TIGHT * Math.max(0, Math.min(1, (Math.abs(k) - 0.08) / 0.08))) : k);
const TIGHT = 0.5;
// 街の狭い通り（片側 3.5m 未満）の角：曲がりが急に強くなる所は、ハンドルを切り終えるまでの遅れの分だけ遅く入る。半径 7m 前後の角は、横G でなく切れ角の限りで決まる
// コースの careful：[[x, z, 半径], …]。幅は広いが半径 10m ほどの交差点の角も、狭い通りの角と同じに扱う
export const narrow = (path, i) => path.smooth && (path.hw[i] < 3.5 || !!path.C?.careful?.some(([x, z, r]) => Math.hypot(path.x[i] - x, path.z[i] - z) < r));
export function narrowCap(path, v) {
  const n = path.n; if (!path.smooth) return;
  for (const [x, z, r, m] of path.C?.slow || []) for (let i = 0; i < n; i++) if (Math.hypot(path.x[i] - x, path.z[i] - z) < r) v[i] = Math.min(v[i], m); // コースの slow：[[x, z, 半径, 速さの上限 m/s], …]。直線の終わりの、半径の小さい角の入口（重い車はブレーキが間に合わず、外の壁に当たる）
  for (let i = 0; i < n; i++) {
    if (!narrow(path, i)) continue;
    const dk = Math.abs(path.curv[(i + 2) % n] - path.curv[(i - 1 + n) % n]) / 6, k = Math.abs(path.curv[i]);
    v[i] = Math.min(v[i], Math.max(3.5, 0.6 / Math.max(dk, 1e-3)), Math.max(3.5, Math.sqrt(6 / Math.max(1e-3, k))));
  }
}

const H = 2;
export function smoothLineOffsets(path, { margin = 2.6, len = 0, iters = 60, rounds = 6, keep = 1.2, hair = 3.5 } = {}) {
  const n = path.n, S = path.length;
  let qx = Float64Array.from(path.x), qz = Float64Array.from(path.z);
  const resample = (X, Z, N) => {
    const m = X.length, c = new Float64Array(m + 1);
    for (let i = 0; i < m; i++) { const j = (i + 1) % m; c[i + 1] = c[i] + Math.hypot(X[j] - X[i], Z[j] - Z[i]); }
    const x = new Float64Array(N), z = new Float64Array(N);
    for (let k = 0, i = 0; k < N; k++) { const t = (c[m] * k) / N; while (c[i + 1] < t) i++; const f = (t - c[i]) / (c[i + 1] - c[i] || 1), j = (i + 1) % m; x[k] = X[i] + (X[j] - X[i]) * f; z[k] = Z[i] + (Z[j] - Z[i]) * f; }
    return [x, z];
  };
  const N = Math.round(S / H);
  [qx, qz] = resample(qx, qz, N);
  // 道の中へ戻す：中心線（折れ線）のいちばん近い点からの距離を hw − margin 以下に
  const clampRoad = (x, z, h) => {
    let bd = 1e18, bi = 0, bt = 0;
    const scan = (from, to) => { for (let a = from; a <= to; a++) { const i = ((a % n) + n) % n, j = (i + 1) % n, ex = path.x[j] - path.x[i], ez = path.z[j] - path.z[i], l2 = ex * ex + ez * ez || 1; let t = ((x - path.x[i]) * ex + (z - path.z[i]) * ez) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = x - path.x[i] - ex * t, dz = z - path.z[i] - ez * t, d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = i; bt = t; } } };
    scan(h - 14, h + 14);
    const j = (bi + 1) % n, L = Math.max(0, path.hw[bi] + (path.hw[j] - path.hw[bi]) * bt - margin), d = Math.sqrt(bd);
    if (d <= L) return [x, z, bi];
    const cx = path.x[bi] + (path.x[j] - path.x[bi]) * bt, cz = path.z[bi] + (path.z[j] - path.z[bi]) * bt, f = L / d;
    return [cx + (x - cx) * f, cz + (z - cz) * f, bi];
  };
  // きつい角：道の半幅より中心線の半径 R が小さい所では、曲がりの中心 E より内側へ入ると、コースの点の並びが逆になる（ずれで線を表せない）。
  // E の手前（角の外側へ keep m）までに抑える
  const bends = [];
  const K = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let a = i, b = i, da = 0, db = 0;
    while (da < 3) { const q = (a - 1 + n) % n; da += Math.hypot(path.x[a] - path.x[q], path.z[a] - path.z[q]); a = q; }
    while (db < 3) { const q = (b + 1) % n; db += Math.hypot(path.x[b] - path.x[q], path.z[b] - path.z[q]); b = q; }
    const h = Math.atan2((path.x[i] - path.x[a]) * (path.z[b] - path.z[i]) - (path.z[i] - path.z[a]) * (path.x[b] - path.x[i]), (path.x[i] - path.x[a]) * (path.x[b] - path.x[i]) + (path.z[i] - path.z[a]) * (path.z[b] - path.z[i]));
    K[i] = h / ((da + db) / 2);
  }
  for (let i = 0; i < n; i++) {
    if (Math.abs(K[i]) < 1 / (path.hw[i] + 2)) continue;
    let top = true; for (let a = -6; a <= 6 && top; a++) { const j = (i + a + n) % n; if (K[j] * K[i] > 0 && (Math.abs(K[j]) > Math.abs(K[i]) || (Math.abs(K[j]) === Math.abs(K[i]) && a < 0))) top = false; }
    if (!top) continue;
    const [ax, az] = path.normal(i), sg = Math.sign(K[i]), R = 1 / Math.abs(K[i]);
    let turn = 0; for (let a = 0, d = 0; d < 14; a++) { const j = (i + a) % n, q = (i - a - 1 + n) % n, l = Math.hypot(path.x[(j + 1) % n] - path.x[j], path.z[(j + 1) % n] - path.z[j]) || 0.1; turn += K[j] * l + (K[q] || 0) * l; d += l; }
    const f = Math.max(0, Math.min(1, (Math.abs(turn) - 1.7) / 0.4)), kp = keep + (hair - keep) * f; // ヘアピン（向きが 100° 以上変わる）：曲がりの中心の外側を大きく回る
    bends.push({ kp, w: 4 + 4 * f, x: path.x[i] + ax * sg * R, z: path.z[i] + az * sg * R, dx: -ax * sg, dz: -az * sg });
  }
  const bend = (x, z, B) => { for (const b of B) { const ex = x - b.x, ez = z - b.z, d = ex * b.dx + ez * b.dz, w = Math.abs(ex * b.dz - ez * b.dx); if (w < b.w && d < b.kp - (w / b.w) ** 2 * b.kp * 0.8 && d > -8) { const m = b.kp - (w / b.w) ** 2 * b.kp * 0.8 - d; x += b.dx * m; z += b.dz * m; } } return [x, z]; };
  // (rho + D2ᵀD2 + len・D1ᵀD1) の逆（巡回）：核 g を cos の和で作り、畳み込む
  const solver = (rho) => {
    const M = Math.min((N >> 1) - 1, 90), g = new Float64Array(M + 1);
    const w = new Float64Array(N); for (let f = 0; f < N; f++) { const e = 2 - 2 * Math.cos((2 * Math.PI * f) / N); w[f] = rho / (rho + e * e + len * e); }
    for (let d = 0; d <= M; d++) { let s = 0; for (let f = 0; f < N; f++) s += w[f] * Math.cos((2 * Math.PI * f * d) / N); g[d] = s / N; }
    let sum = g[0]; for (let d = 1; d <= M; d++) sum += 2 * g[d]; for (let d = 0; d <= M; d++) g[d] /= sum;
    const B = new Float64Array(N + 2 * M); // 前後に M 点ずつ折り返しを付けておく
    return (b) => { B.set(b, M); B.set(b.subarray(N - M), 0); B.set(b.subarray(0, M), N + M); const o = new Float64Array(N); for (let i = 0; i < N; i++) { const c = i + M; let s = g[0] * B[c]; for (let d = 1; d <= M; d++) s += g[d] * (B[c - d] + B[c + d]); o[i] = s; } return o; };
  };
  let zx = qx, zz = qz, hint = new Int32Array(N); // hint：いちばん近い中心線の点（前の値の近くだけを探す：ヘアピンで、隣を通る反対側の道へ移らないように）
  for (let k = 0, i = 0; k < N; k++) { while (i < n - 1 && path.s[i + 1] <= (k * S) / N) i++; hint[k] = i; }
  for (let r = 0; r < rounds; r++) {
    const solve = solver(r < 2 ? 0.0005 : 0.003); // はじめは大きく動かす
    let ux = new Float64Array(N), uz = new Float64Array(N);
    const near = Array.from({ length: N }, (_, k) => bends.filter((b) => Math.abs(b.x - zx[k]) < 40 && Math.abs(b.z - zz[k]) < 40));
    for (let it = 0; it < iters; it++) {
      const bx = new Float64Array(N), bz = new Float64Array(N);
      for (let k = 0; k < N; k++) { bx[k] = zx[k] - ux[k]; bz[k] = zz[k] - uz[k]; }
      const x = solve(bx), z = solve(bz), nx = new Float64Array(N), nz = new Float64Array(N);
      for (let k = 0; k < N; k++) { const e = bend(x[k] + ux[k], z[k] + uz[k], near[k]), p = clampRoad(e[0], e[1], hint[k]); nx[k] = p[0]; nz[k] = p[1]; hint[k] = p[2]; ux[k] += x[k] - p[0]; uz[k] += z[k] - p[1]; }
      zx = nx; zz = nz; qx = x; qz = z;
    }
    const cum = new Float64Array(N + 1); for (let k = 0; k < N; k++) { const j = (k + 1) % N; cum[k + 1] = cum[k] + Math.hypot(qx[j] - qx[k], qz[j] - qz[k]); }
    const h1 = new Int32Array(N); for (let k = 0, i = 0; k < N; k++) { while (cum[i + 1] < (cum[N] * k) / N) i++; h1[k] = hint[i]; }
    hint = h1;
    const s = resample(qx, qz, N); zx = s[0]; zz = s[1]; // 等間隔に並べ直す
    qx = zx; qz = zz;
  }
  // コースの点ごと：その点の法線と線の交わる所の横のずれ（いちばん近い交点。前の点から続きの所を探す）
  const off = new Float32Array(n);
  let k0 = 0; { let b = 1e18; for (let k = 0; k < N; k++) { const d = Math.hypot(qx[k] - path.x[0], qz[k] - path.z[0]); if (d < b) { b = d; k0 = k; } } }
  let prev = null, lost = 0;
  for (let i = 0; i < n; i++) {
    const [ax, az] = path.normal(i); let best = null, bk = k0, bc = 1e18;
    for (let a = -8; a <= 12; a++) {
      const k = ((k0 + a) % N + N) % N, j = (k + 1) % N;
      const e0 = (qx[k] - path.x[i]) * path.tx[i] + (qz[k] - path.z[i]) * path.tz[i], e1 = (qx[j] - path.x[i]) * path.tx[i] + (qz[j] - path.z[i]) * path.tz[i];
      if (e0 > 0 || e1 <= 0) continue; // 進む向きに法線を横切る所だけ
      const t = e0 / (e0 - e1), x = qx[k] + (qx[j] - qx[k]) * t, z = qz[k] + (qz[j] - qz[k]) * t, l = (x - path.x[i]) * ax + (z - path.z[i]) * az;
      const c = Math.abs(l - (prev ?? l)) + Math.abs(a) * 0.01;
      if (Math.abs(l) <= path.hw[i] && c < bc) { bc = c; best = l; bk = k; }
    }
    if (best == null) { best = prev ?? 0; k0 = (k0 + 1) % N; if (++lost > 4) { let b = 1e18, m = k0; for (let a = -20; a <= 20; a++) { const k = (k0 + a + N) % N, d = Math.hypot(qx[k] - path.x[i], qz[k] - path.z[i]); if (d < b) { b = d; m = k; } } k0 = m; prev = null; } } else { k0 = bk; lost = 0; } // 線を見失った間も先へ進む（止まると、そのあとずっと前の値のままになる）
    off[i] = prev = best;
  }
  // 狭い通り：線を引き直した分のわずかなはみ出しを戻す（前後 6 点へならして、線を折らない）
  const cut = new Float32Array(n); for (let i = 0; i < n; i++) if (path.hw[i] < 3.5) { const e = Math.abs(off[i]) - Math.max(0, path.hw[i] - 1.22); if (e > 0) for (let k = -6; k <= 6; k++) { const j = (i + k + n) % n, w = e * 0.5 * (1 + Math.cos((k * Math.PI) / 7)); if (off[j] * off[i] > 0) cut[j] = Math.max(cut[j], w); } }
  for (let i = 0; i < n; i++) off[i] -= Math.sign(off[i]) * Math.min(Math.abs(off[i]), cut[i]);
  return off;
}
