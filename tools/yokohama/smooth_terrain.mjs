// 南横浜の地面の高さ（10m 格子）の細かい凸凹をならす：陸の格子だけ 3×3 の重み付き平均（1-2-1）を PASSES 回（海・川の格子は使わない・変えない）。
// 道路の点・交差点・中央分離帯・コースの点の高さは、地面の変化分（その位置の 新しい地面 − 元の地面）だけずらす（橋の持ち上げ分はそのまま）。
// 地面の補間は Catmull-Rom（ゲーム側）。道路などの高さは 新しい地面（Catmull-Rom）− 元の地面（双一次）だけずらす。
// usage（生成済みのデータを直接直す）：PASSES=2 node tools/yokohama/smooth_terrain.mjs src/data/yokohama.js
import fs from 'fs';

const file = process.argv[2], PASSES = +(process.env.PASSES || 2);
const src = fs.readFileSync(file, 'utf8'), at = src.indexOf('export default ');
const head = src.slice(0, at), Y = JSON.parse(src.slice(at + 15).replace(/;\s*$/, ''));
const T = Y.terrain, N = T.nx * T.nz;
const bin = Buffer.from(T.data, 'base64'), wb = Buffer.from(T.wet, 'base64');
const G0 = new Float64Array(N), WET = new Uint8Array(N);
for (let k = 0; k < N; k++) { G0[k] = T.min + bin.readUInt16LE(2 * k) * T.scale; WET[k] = (wb[k >> 3] >> (k & 7)) & 1; }
let G = Float64Array.from(G0);
const w = [1, 2, 1];
for (let p = 0; p < PASSES; p++) {
  const H = Float64Array.from(G);
  for (let j = 0; j < T.nz; j++) for (let i = 0; i < T.nx; i++) {
    const k = j * T.nx + i; if (WET[k]) continue;
    let s = 0, sw = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= T.nx || jj >= T.nz) continue;
      const kk = jj * T.nx + ii; if (WET[kk]) continue;
      const ww = w[a + 1] * w[b + 1]; s += ww * G[kk]; sw += ww;
    }
    H[k] = s / sw;
  }
  G = H;
}
const bil = (A, x, z) => {
  const fx = Math.max(0, Math.min(T.nx - 1.001, (x - T.x0) / T.cell)), fz = Math.max(0, Math.min(T.nz - 1.001, (z - T.z0) / T.cell));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, n = T.nx;
  return A[j * n + i] * (1 - u) * (1 - v) + A[j * n + i + 1] * u * (1 - v) + A[(j + 1) * n + i] * (1 - u) * v + A[(j + 1) * n + i + 1] * u * v;
};
// 新しい地面はゲームと同じ Catmull-Rom 補間（src/render/yokohama.js の yokoH）。元のデータは双一次補間で作られている
const crw = (t) => { const t2 = t * t, t3 = t2 * t; return [(-t3 + 2 * t2 - t) / 2, (3 * t3 - 5 * t2 + 2) / 2, (-3 * t3 + 4 * t2 + t) / 2, (t3 - t2) / 2]; };
const cr = (A, x, z) => {
  const fx = Math.max(0, Math.min(T.nx - 1.001, (x - T.x0) / T.cell)), fz = Math.max(0, Math.min(T.nz - 1.001, (z - T.z0) / T.cell));
  const i = Math.floor(fx), j = Math.floor(fz), n = T.nx, wu = crw(fx - i), wv = crw(fz - j);
  let h = 0;
  for (let b = 0; b < 4; b++) { const jj = Math.max(0, Math.min(T.nz - 1, j - 1 + b)) * n; for (let a = 0; a < 4; a++) h += wv[b] * wu[a] * A[jj + Math.max(0, Math.min(n - 1, i - 1 + a))]; }
  return h;
};

// コースの道筋に沿って縦断をなめらかに：コースの中心線上 1m ごとの路面の高さを、山（頂点）の曲率 KC・谷の曲率 KS 以下にならした目標へ、
// 道筋の下の格子（Catmull-Rom の 4×4）だけを少しずつ動かして合わせる（Kaczmarz 法）。橋の上は動かさない
const KC = +(process.env.KC || 0.004), KS = +(process.env.KS || 0.01);
const crW = (x, z) => {
  const fx = Math.max(0, Math.min(T.nx - 1.001, (x - T.x0) / T.cell)), fz = Math.max(0, Math.min(T.nz - 1.001, (z - T.z0) / T.cell));
  const i = Math.floor(fx), j = Math.floor(fz), n = T.nx, wu = crw(fx - i), wv = crw(fz - j), out = [];
  for (let b = 0; b < 4; b++) { const jj = Math.max(0, Math.min(T.nz - 1, j - 1 + b)); for (let a = 0; a < 4; a++) out.push([jj * n + Math.max(0, Math.min(n - 1, i - 1 + a)), wv[b] * wu[a]]); }
  return out;
};
// 橋（道路データで持ち上げのある点）の近く 8m：コースの高さと地面の差で見ると、なだらかにした坂も橋と見誤るので道路データで判定
const BR = []; for (const R of Y.roads) for (const q of R.p) if (q[6] > 0.05) BR.push(q);
const onBridge = (x, z) => BR.some((q) => Math.abs(q[0] - x) < 8 && Math.abs(q[1] - z) < 8 && Math.hypot(q[0] - x, q[1] - z) < 8);
const samples = [];
for (const [id, P] of Object.entries(Y.courses || {})) {
  const n = P.length, S = [];
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(L)); for (let t = 0; t < m; t++) { const x = a[0] + ((b[0] - a[0]) * t) / m, z = a[1] + ((b[1] - a[1]) * t) / m; S.push({ x, z, hw: a[2], rx: -(b[1] - a[1]) / (L || 1), rz: (b[0] - a[0]) / (L || 1), bridge: onBridge(x, z), W: crW(x, z) }); } }
  const N = S.length, h = S.map((q) => q.W.reduce((s, [k, w]) => s + w * G[k], 0)), t = h.slice();
  // 目標：1 次元の曲率の上限（2 階差分。間隔 1m）。山（d2 < 0）は KC、谷は KS。橋とその前後 6m は固定
  const lock = S.map((q, i) => [-6, -3, 0, 3, 6].some((o) => S[(i + o + N) % N].bridge));
  // まず縦断の細かい波（データの誤差。0.3〜0.5m の起伏が 30〜50m ごと）を消す：ガウス平均（σ SIG m）。橋の近く 20m は元の高さへ戻す
  const SIG = +(process.env.SIG || 15), R = Math.ceil(SIG * 2.5), gw = []; for (let o = -R; o <= R; o++) gw.push(Math.exp(-(o * o) / (2 * SIG * SIG)));
  const dl = new Float64Array(N).fill(1e9); for (let pass = 0; pass < 2; pass++) for (let k = 0; k < 2 * N; k++) { const i = k % N, j = (k - 1 + N) % N; if (lock[i]) dl[i] = 0; else dl[i] = Math.min(dl[i], dl[j] + 1); }
  for (let pass = 0; pass < 2; pass++) for (let k = 2 * N - 1; k >= 0; k--) { const i = k % N, j = (k + 1) % N; dl[i] = Math.min(dl[i], dl[j] + 1); }
  for (let i = 0; i < N; i++) { let sy = 0, sw = 0; for (let o = -R; o <= R; o++) { sy += gw[o + R] * h[(i + o + N) % N]; sw += gw[o + R]; } const al = Math.min(1, dl[i] / 20); t[i] = h[i] * (1 - al) + (sy / sw) * al; }
  for (let it = 0; it < 20000; it++) {
    let worst = 0;
    for (let i = 0; i < N; i++) {
      if (lock[i]) continue;
      const a = t[(i - 3 + N) % N], c = t[(i + 3) % N], d2 = (a + c - 2 * t[i]) / 9, lim = d2 < 0 ? KC : KS;
      if (Math.abs(d2) > lim) { const ex = (Math.abs(d2) - lim) * 9 * Math.sign(d2); t[i] += ex * 0.4; worst = Math.max(worst, Math.abs(d2) - lim); }
    }
    if (worst < 1e-4) break;
  }
  let dm = 0; for (let i = 0; i < N; i++) dm = Math.max(dm, Math.abs(t[i] - h[i]));
  console.log('course', id, 'samples', N, 'max profile change', dm.toFixed(2) + 'm');
  // 道幅（レーシングラインは道の端も通る）：中心と左右（半幅の 0.5・0.9 倍）も同じ高さへ（重み小さめ。ほかの道と重なる所で引っ張り合わないよう）
  S.forEach((q, i) => { if (q.bridge) return; samples.push([q.W, t[i], 1]); for (const f of [-0.5, 0.5, -0.9, 0.9]) { const x = q.x + q.rx * q.hw * f, z = q.z + q.rz * q.hw * f; if (!onBridge(x, z)) samples.push([crW(x, z), t[i], 0.35]); } });
}
for (let sweep = 0; sweep < 60; sweep++) {
  let err = 0;
  for (const [W, target, wt] of samples) {
    let h = 0, ww = 0; for (const [k, w] of W) { h += w * G[k]; ww += w * w; }
    const e = target - h; if (wt === 1) err = Math.max(err, Math.abs(e));
    for (const [k, w] of W) G[k] += (e * w) / ww * 0.5 * wt;
  }
  if (sweep % 20 === 19 || err < 0.01) console.log('fit sweep', sweep, 'max err', err.toFixed(3));
  if (err < 0.01) break;
}
if (process.env.DEBUG) for (const [W, target, , id, i, x, z] of samples) { let h = 0; for (const [k, w] of W) h += w * G[k]; if (Math.abs(target - h) > 0.1) console.log('misfit', id, i, x.toFixed(1), z.toFixed(1), (target - h).toFixed(2)); }
// 量子化（元と同じ min・scale）
const out = Buffer.alloc(2 * N);
for (let k = 0; k < N; k++) out.writeUInt16LE(Math.max(0, Math.min(65535, Math.round((G[k] - T.min) / T.scale))), 2 * k);
for (let k = 0; k < N; k++) G[k] = T.min + out.readUInt16LE(2 * k) * T.scale;
T.data = out.toString('base64');
const OLD = process.env.OLD === 'cr' ? cr : bil; // 2 回目以降に掛け直すときは OLD=cr
const d = (x, z) => cr(G, x, z) - OLD(G0, x, z), r2 = (v) => Math.round(v * 100) / 100;
let mx = 0;
// 道路の点：地上の点はその位置の地面の変化分。橋（持ち上げのある点が続く所）は、両端（橋に上がる手前・降りた先）の変化分を
// 長さに沿って直線で配る（橋の下の地面を直した分で橋の路面がでこぼこしないよう）
for (const R of Y.roads) {
  const P = R.p, n = P.length, br = (i) => P[i][6] > 0.05, dd = P.map((q) => d(q[0], q[1]));
  for (let i = 0; i < n; ) {
    if (!br(i)) { i++; continue; }
    let j = i; while (j + 1 < n && br(j + 1)) j++;
    const a = Math.max(0, i - 1), b = Math.min(n - 1, j + 1), L = [0];
    for (let k = a + 1; k <= b; k++) L.push(L.at(-1) + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]));
    for (let k = i; k <= j; k++) dd[k] = dd[a] + (dd[b] - dd[a]) * (L[k - a] / (L.at(-1) || 1));
    i = j + 1;
  }
  P.forEach((q, i) => { mx = Math.max(mx, Math.abs(dd[i])); q[4] = r2(q[4] + dd[i]); });
}
for (const q of Y.junctions) q[3] = r2(q[3] + d(q[0], q[1]));
for (const P of Y.medians) for (const q of P) q[2] = r2(q[2] + d(q[0], q[1]));
for (const P of Object.values(Y.courses || {})) for (const q of P) if (q[3] != null) q[3] = r2(q[3] + d(q[0], q[1]));
fs.writeFileSync(file, head + 'export default ' + JSON.stringify(Y) + ';\n');
console.log('passes', PASSES, 'max road height change', mx.toFixed(2) + 'm');
