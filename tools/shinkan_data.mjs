// 新環状（首都高 1号羽田線・K1横羽線・B湾岸線・9号深川線）と、浜崎橋JCT・江戸橋JCTの C1 との連絡路、大黒PA のコースデータを生成する
// 出典：国土地理院 ベクトルタイル「道路中心線」(experimental_rdcl z16：高速自動車国道等) / 標高タイル DEM5A（z15）
// usage: node tools/shinkan_data.mjs <dataDir> src/data/c1.js src/data/shinkan.js
//   dataDir/hwy.json        : 経路沿いの高速の道路中心線（GeoJSON）
//   dataDir/dem5a15/*.txt   : DEM5A（海などデータのないタイルはファイルなし＝標高0m）
//   ウェイポイントは tools/shinkan_route.json（座標は C1 と同じ原点）
// 手順は C1（tools/c1_data.mjs）と同じ：中心線を1mでラスタ化し、ウェイポイントの間を「線の上ほど安い」最小コスト経路でつなぐ。
// 範囲が南北約30kmと広いので、ラスタはウェイポイントの区間ごとに作る。
import fs from 'fs';
import path from 'path';

const [dataDir, c1File, outFile, dbgFile] = process.argv.slice(2);
const C1 = (await import(path.resolve(c1File))).default;
const CFG = JSON.parse(fs.readFileSync(new URL('./shinkan_route.json', import.meta.url)));
const [LAT0, LON0] = C1.origin, KX = Math.cos((LAT0 * Math.PI) / 180) * 111320, KZ = 110574;
const toLL = (x, z) => [LON0 + x / KX, LAT0 - z / KZ];
const toXZ = ([lo, la]) => [(lo - LON0) * KX, -(la - LAT0) * KZ];

// ---- 中心線（線分の索引） ----
const feats = JSON.parse(fs.readFileSync(path.join(dataDir, 'hwy.json'))).features;
const SEGS = []; // [x0,z0,x1,z1,feat]
feats.forEach((f, fi) => {
  const ls = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const l of ls) for (let i = 0; i < l.length - 1; i++) { const a = toXZ(l[i]), b = toXZ(l[i + 1]); SEGS.push([a[0], a[1], b[0], b[1], fi]); }
});
const SG = 50, sgrid = new Map();
SEGS.forEach((s, k) => {
  const gx0 = Math.floor(Math.min(s[0], s[2]) / SG), gx1 = Math.floor(Math.max(s[0], s[2]) / SG), gz0 = Math.floor(Math.min(s[1], s[3]) / SG), gz1 = Math.floor(Math.max(s[1], s[3]) / SG);
  for (let a = gx0; a <= gx1; a++) for (let b = gz0; b <= gz1; b++) { const key = a * 100003 + b; (sgrid.get(key) || sgrid.set(key, []).get(key)).push(k); }
});
const segDist = (s, x, z) => { const dx = s[2] - s[0], dz = s[3] - s[1], l2 = dx * dx + dz * dz; let t = l2 ? ((x - s[0]) * dx + (z - s[1]) * dz) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t); };
// (x,z) から r 以内の最寄りの線分 { d, feat }
function nearSeg(x, z, r = 10) {
  let bd = Infinity, bf = -1;
  const gx0 = Math.floor((x - r) / SG), gx1 = Math.floor((x + r) / SG), gz0 = Math.floor((z - r) / SG), gz1 = Math.floor((z + r) / SG);
  for (let a = gx0; a <= gx1; a++) for (let b = gz0; b <= gz1; b++) for (const k of sgrid.get(a * 100003 + b) || []) { const d = segDist(SEGS[k], x, z); if (d < bd) { bd = d; bf = SEGS[k][4]; } }
  return { d: bd, feat: bf };
}
// 本線の経路に使わない中心線（本線と交差する出入口のランプなど）：tools/shinkan_route.json の exclude の各点に一番近い線を除く
{
  const EX = new Set((CFG.exclude || []).map(([x, z]) => nearSeg(x, z, 5).feat).filter((f) => f >= 0));
  for (const [k, list] of sgrid) sgrid.set(k, list.filter((q) => !EX.has(SEGS[q][4])));
  if (EX.size) console.log('excluded features', EX.size);
}
const onLine = (x, z) => nearSeg(x, z, 1).d < 0.75;

// ---- 区間ごとのラスタと最小コスト経路 ----
class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, t = a[0], l = a.pop(); if (a.length) { a[0] = l; let i = 0; for (;;) { const L = 2 * i + 1, R = L + 1; let m = i; if (L < a.length && a[L][0] < a[m][0]) m = L; if (R < a.length && a[R][0] < a[m][0]) m = R; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } } return t; }
  get size() { return this.a.length; }
}
const cost = (d) => 1 + d * d * 3;
// s, t：[x,z]。2点を含む範囲（＋余白 mg）の1mラスタで、線の上ほど安い経路
function route(s, t, mg = 150) {
  const X0 = Math.floor(Math.min(s[0], t[0]) - mg), Z0 = Math.floor(Math.min(s[1], t[1]) - mg);
  const W = Math.ceil(Math.max(s[0], t[0]) + mg) - X0, H = Math.ceil(Math.max(s[1], t[1]) + mg) - Z0;
  const dist = new Float32Array(W * H).fill(1e9);
  const gx0 = Math.floor(X0 / SG), gx1 = Math.floor((X0 + W) / SG), gz0 = Math.floor(Z0 / SG), gz1 = Math.floor((Z0 + H) / SG), seen = new Set();
  for (let a = gx0; a <= gx1; a++) for (let b = gz0; b <= gz1; b++) for (const k of sgrid.get(a * 100003 + b) || []) {
    if (seen.has(k)) continue; seen.add(k);
    const sg = SEGS[k], n = Math.ceil(Math.hypot(sg[2] - sg[0], sg[3] - sg[1]) * 2) + 1;
    for (let q = 0; q <= n; q++) { const x = Math.round(sg[0] + ((sg[2] - sg[0]) * q) / n - X0), y = Math.round(sg[1] + ((sg[3] - sg[1]) * q) / n - Z0); if (x >= 0 && y >= 0 && x < W && y < H) dist[y * W + x] = 0; }
  }
  { const a = 1, b = Math.SQRT2;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x; let v = dist[k]; if (x > 0) v = Math.min(v, dist[k - 1] + a); if (y > 0) { v = Math.min(v, dist[k - W] + a); if (x > 0) v = Math.min(v, dist[k - W - 1] + b); if (x < W - 1) v = Math.min(v, dist[k - W + 1] + b); } dist[k] = v; }
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const k = y * W + x; let v = dist[k]; if (x < W - 1) v = Math.min(v, dist[k + 1] + a); if (y < H - 1) { v = Math.min(v, dist[k + W] + a); if (x < W - 1) v = Math.min(v, dist[k + W + 1] + b); if (x > 0) v = Math.min(v, dist[k + W - 1] + b); } dist[k] = v; } }
  const g = new Float64Array(W * H).fill(Infinity), prev = new Int32Array(W * H).fill(-1), h = new Heap();
  const sid = Math.round(s[1] - Z0) * W + Math.round(s[0] - X0), tid = Math.round(t[1] - Z0) * W + Math.round(t[0] - X0);
  g[sid] = 0; h.push(0, sid);
  const N8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  while (h.size) {
    const [c, k] = h.pop(); if (k === tid) break; if (c > g[k]) continue;
    const x = k % W, y = (k / W) | 0;
    for (const [dx, dy, l] of N8) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const nk = ny * W + nx, nc = c + l * cost(dist[nk]); if (nc < g[nk]) { g[nk] = nc; prev[nk] = k; h.push(nc, nk); } }
  }
  const out = []; for (let k = tid; k >= 0; k = prev[k]) out.push([X0 + (k % W), Z0 + ((k / W) | 0)]);
  return out.reverse();
}
// 進行方向の左の線へ寄せる（上下線が別の線なら左の方。1本なら その線）
function snapLeft(p, [dx, dz], range = 30) {
  const lx = dz, lz = -dx;
  const hits = []; let prev = false;
  for (let r = -range; r <= range; r += 0.5) { const on = onLine(p[0] + lx * r, p[1] + lz * r); if (on && !prev) hits.push(r); prev = on; }
  if (!hits.length) return [Math.round(p[0]), Math.round(p[1])];
  hits.sort((a, b) => Math.abs(a) - Math.abs(b));
  const a0 = hits[0];
  const pair = hits.filter((h) => Math.abs(h - a0) >= 5 && Math.abs(h - a0) <= 30).sort((u, v) => Math.abs(u - a0) - Math.abs(v - a0))[0];
  const r = pair != null ? Math.max(a0, pair) : a0;
  return [Math.round(p[0] + lx * r), Math.round(p[1] + lz * r)];
}
function openRoute(anchors, { range = 30 } = {}) {
  const n = anchors.length;
  const S = anchors.map((p, i) => { const q = anchors[Math.min(n - 1, i + 1)], r = anchors[Math.max(0, i - 1)]; const dx = q[0] - r[0], dz = q[1] - r[1], l = Math.hypot(dx, dz) || 1; return snapLeft(p, [dx / l, dz / l], range); });
  let P = [];
  for (let i = 0; i < n - 1; i++) { const r = route(S[i], S[i + 1]); P.push(...(i ? r.slice(1) : r)); }
  // 往復の枝（ランプへの寄り道）を除く
  for (let pass = 0; pass < 3; pass++) { const out = []; let i = 0; while (i < P.length) { out.push(P[i]); let cut = -1; for (let j = Math.min(P.length - 1, i + 500); j > i + 12; j--) if (Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]) < 3) { cut = j; break; } i = cut > 0 ? cut + 1 : i + 1; } P = out; }
  return P;
}
const resample = (P, step) => {
  const cum = [0];
  for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const L = cum[cum.length - 1], m = Math.max(1, Math.round(L / step)), out = []; let j = 0;
  for (let k = 0; k <= m; k++) { const s = (k * L) / m; while (j < cum.length - 2 && cum[j + 1] < s) j++; const t = (s - cum[j]) / (cum[j + 1] - cum[j] || 1), a = P[j], b = P[j + 1] || a; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  return out;
};
const smooth = (P, r) => P.map((p, i) => { if (i < r || i >= P.length - r) return p; let x = 0, z = 0; for (let k = -r; k <= r; k++) { x += P[i + k][0]; z += P[i + k][1]; } return [x / (2 * r + 1), z / (2 * r + 1)]; });
const tang = (P, i) => { const a = P[Math.max(0, i - 2)], b = P[Math.min(P.length - 1, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
const lenOf = (P) => { let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return L; };
function separate(A, B, sep) {
  const G = 20, grid = new Map();
  B.forEach((p, i) => { const k = Math.floor(p[0] / G) * 100003 + Math.floor(p[1] / G); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
  const near = (x, z) => { let bd = 1e9; const gx = Math.floor(x / G), gz = Math.floor(z / G); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of grid.get((gx + a) * 100003 + gz + b) || []) bd = Math.min(bd, Math.hypot(B[i][0] - x, B[i][1] - z)); return bd; };
  return A.map((p, i) => { if (i < 3 || i > A.length - 4) return p; const d = near(p[0], p[1]), sp = typeof sep === 'number' ? sep : sep[i]; if (d >= sp) return p; const o = (sp - d) / 2, [tx, tz] = tang(A, i); return [p[0] + tz * o, p[1] - tx * o]; });
}
const turn = (P, i, k) => { const n = P.length, a = P[Math.max(0, i - k)], b = P[i], c = P[Math.min(n - 1, i + k)]; let d = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };
const dewiggle = (P) => { for (let it = 0; it < 25; it++) { const big = smooth(P, 8); P = resample(P.map((p, i) => (turn(P, i, 20) < 0.5 && turn(P, i, 5) > 0.1 ? [(p[0] + big[i][0]) / 2, (p[1] + big[i][1]) / 2] : p)), 2); } return P; };

// JCT・名所（看板・地図）
const PLACES = [
  ['浜崎橋JCT', 470, 2150], ['芝浦JCT', 0, 3340], ['大師JCT', -2600, 16900], ['生麦JCT', -7529, 19906], ['金港JCT', -11786, 22589], ['本牧JCT', -7904, 25896],
  ['横浜ベイブリッジ', -7262, 24028], ['大黒JCT', -6560, 22950], ['大黒PA', -6700, 23230], ['鶴見つばさ橋', -4928, 21494], ['東京港トンネル', 1100, 5700], ['有明JCT', 3165, 4036],
  ['辰巳JCT', 5180, 2800], ['箱崎JCT', 2918, -1024], ['江戸橋JCT', 2150, -1300],
];
const placeXZ = (n) => PLACES.find((p) => p[0] === n).slice(1);
const nearestI = (P, [x, z]) => { let bi = 0, bd = 1e18; P.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; };
// 本線の片側の半幅：B湾岸線（本牧JCT〜辰巳JCT）は3車線（3.5m×3）、ほかは2車線（3.25m×2）。JCT から 200m で幅を変える
// 実際の車線数：B湾岸線の有明JCT〜辰巳JCT は東行き（CW）だけ4車線（2008年に拡幅。西行き＝CCW は3車線）
const HW2 = 3.25, HW3 = 5.25, HW4 = 7.0;
const ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
function mainHw(P, first, last, wide = null) {
  const a = nearestI(P, placeXZ(first)), b = nearestI(P, placeXZ(last)), T = 100;
  const w = wide && [nearestI(P, placeXZ(wide[0])), nearestI(P, placeXZ(wide[1]))];
  return P.map((_, i) => {
    let h = HW2 + (HW3 - HW2) * ease(Math.min(i - a, b - i) / T);
    if (w) h += (HW4 - HW3) * ease(Math.min(i - w[0] + T, w[1] - i) / T) * ease(Math.min(i - a, b - i) / T); // 有明JCT の手前 200m から広げ、辰巳JCT まで
    return h;
  });
}
const hwCW = (P) => mainHw(P, '本牧JCT', '辰巳JCT', ['有明JCT', '辰巳JCT']), hwCCW = (P) => mainHw(P, '辰巳JCT', '本牧JCT');
// 上下線の中心線の間隔：路肩 0.75m×2＋中央分離帯（2車線 1.5m、3車線 2m）
const sepOf = (H) => H.map((h) => 2 * h + 3 + (h - HW2) * 0.25);

// ---- 本線（反時計回り＝CW の逆順） ----
const t0 = Date.now();
let CW = openRoute(CFG.anchorsCW);
let CCW = openRoute([...CFG.anchorsCW].reverse());
console.log('route', CW.length, CCW.length, ((Date.now() - t0) / 1000).toFixed(1) + 's');
const prep = (P, r = 6) => resample(smooth(resample(P, 2), r), 2);
// JCT の中で道路中心線の別の線（ランプ）に乗り移る所の折れ・ジグザグをならす（shinkan_route.json の fair：中心 c・半径 r[m]・ならしの幅 sig[m]）
// 円の中ほど強く（縁の 40% でなめらかに 0 へ）、ガウスの重みで前後の点の平均へ寄せる
function fairZones(P, zones = []) {
  for (const z of zones) {
    const [cx, cz] = z.c, r = z.r, sg = Math.max(1, Math.round(z.sig / 2)), K = 3 * sg;
    const w = P.map((p) => ease((r - Math.hypot(p[0] - cx, p[1] - cz)) / (r * 0.4)));
    if (!w.some((x) => x > 0)) continue;
    for (let it = 0; it < (z.iter || 4); it++) {
      const Q = P;
      P = P.map((p, i) => {
        if (w[i] <= 0) return p;
        let x = 0, zz = 0, ws = 0;
        for (let k = -K; k <= K; k++) { const j = Math.min(Q.length - 1, Math.max(0, i + k)), g = Math.exp((-k * k) / (2 * sg * sg)); x += Q[j][0] * g; zz += Q[j][1] * g; ws += g; }
        return [p[0] + (x / ws - p[0]) * w[i], p[1] + (zz / ws - p[1]) * w[i]];
      });
    }
  }
  return zones.length ? resample(P, 2) : P;
}
CW = prep(CW); CCW = prep(CCW);
// ---- 本線の蛇行をとる ----
// 国土地理院の中心線は、上下線を1本で表す区間（B湾岸線・K1横羽線など）で数十 m ごとに ±1〜2m の折れがあり、そのままたどると
// 直線のはずの所で小さく蛇行する。トンネルなどで中心線が途切れる所（羽田付近）では、近くのランプの線へ寄り道して 10m 以上ジグザグになる。
// 3階差分（曲率の変化）を罰するならし（直線と一定半径の曲線はそのまま残り、波長 約300m より短い揺れが消える）で本線をならす。
// 元の線から大きく（3m 以上）離れた点はランプへの寄り道とみなして重みを下げ（繰り返し）、端（C1 との JCT）は動かさない。
// ならす強さは曲線の半径で決める：消す揺れの波長 Lc = 半径の 0.15 倍（90〜600m）。直線ほど長い波まで消し、
// JCT などのきつい曲線は弱く（曲線を内側へ切らないように）。λ = (Lc / 4π)^6（点は 2m 間隔）
function fairLine(P, { c = 3, iters = 5, fix = 12 } = {}) {
  const n = P.length, w = new Float64Array(n).fill(1);
  for (let i = 0; i < n; i++) if (i < fix || i >= n - fix) w[i] = 1e6;
  const hd = (i, k) => { const a = P[Math.max(0, i - k)], b = P[Math.min(n - 1, i + k)]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
  // 向きのある曲率を前後 100m で平均（左右に振れるジグザグは打ち消し合い、同じ向きに曲がり続ける本当の曲線だけが残る）
  const ks = P.map((_, i) => { let d = hd(i + 15, 15) - hd(i - 15, 15); while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d / 60; });
  const kap = ks.map((_, i) => { let s = 0, m = 0; for (let j = Math.max(0, i - 50); j <= Math.min(n - 1, i + 50); j++) { s += ks[j]; m++; } return Math.abs(s / m); });
  const ll = kap.map((k) => Math.log(Math.pow(Math.max(90, Math.min(600, 0.15 / Math.max(k, 1e-6))) / (4 * Math.PI), 6)));
  // 曲線の手前から弱める：前後 200m の最小 → 前後 100m で平均
  const lmin = ll.map((_, i) => { let m = Infinity; for (let j = Math.max(0, i - 100); j <= Math.min(n - 1, i + 100); j++) m = Math.min(m, ll[j]); return m; });
  const lsm = lmin.map((_, i) => { let s = 0, m = 0; for (let j = Math.max(0, i - 50); j <= Math.min(n - 1, i + 50); j++) { s += lmin[j]; m++; } return s / m; });
  const lamAt = (r) => Math.exp(lsm[Math.min(n - 1, r + 2)]);
  // A = diag(w) + lam·DᵀD（D：3階差分 [-1,3,-3,1]）。7重対角の対称正定値 → 帯行列の LDLᵀ で解く
  const solve = (rhsK) => {
    const B = 3, A = Array.from({ length: B + 1 }, () => new Float64Array(n)); // A[k][i] = A(i, i+k)
    const d = [-1, 3, -3, 1];
    for (let r = 0; r + 3 < n; r++) for (let a = 0; a < 4; a++) for (let b = a; b < 4; b++) A[b - a][r + a] += lamAt(r) * d[a] * d[b];
    for (let i = 0; i < n; i++) A[0][i] += w[i];
    // LDLᵀ（その場で）：L(i+k,i) を A[k][i] に、D を A[0] に
    for (let j = 0; j < n; j++) {
      for (let k = 1; k <= B && j - k >= 0; k++) { const i = j - k; A[0][j] -= A[k][i] * A[k][i] * A[0][i]; }
      for (let k = 1; k <= B && j + k < n; k++) {
        let v = A[k][j];
        for (let m = 1; m + k <= B && j - m >= 0; m++) { const i = j - m; v -= A[m][i] * A[m + k][i] * A[0][i]; }
        A[k][j] = v / A[0][j];
      }
    }
    return rhsK.map((rhs) => {
      const y = Float64Array.from(rhs);
      for (let i = 0; i < n; i++) for (let k = 1; k <= B && i - k >= 0; k++) y[i] -= A[k][i - k] * y[i - k];
      for (let i = 0; i < n; i++) y[i] /= A[0][i];
      for (let i = n - 1; i >= 0; i--) for (let k = 1; k <= B && i + k < n; k++) y[i] -= A[k][i] * y[i + k];
      return y;
    });
  };
  let Q;
  for (let it = 0; it < iters; it++) {
    const [X, Z] = solve([P.map((p, i) => p[0] * w[i]), P.map((p, i) => p[1] * w[i])]);
    Q = P.map((_, i) => [X[i], Z[i]]);
    for (let i = fix; i < n - fix; i++) { const r = Math.hypot(P[i][0] - Q[i][0], P[i][1] - Q[i][1]); w[i] = 1 / (1 + (r / c) ** 4); }
  }
  return resample(Q, 2);
}
const FAIR_RAW = { CW, CCW };
CW = fairLine(CW); CCW = fairLine(CCW);
for (const [k, A, B] of [['CW', FAIR_RAW.CW, CW], ['CCW', FAIR_RAW.CCW, CCW]]) { // どれだけ動いたか（大きい所を表示）
  const G = 20, grid = new Map(); B.forEach((p, i) => { const q = Math.floor(p[0] / G) * 100003 + Math.floor(p[1] / G); (grid.get(q) || grid.set(q, []).get(q)).push(i); });
  const dist = (x, z) => { let bd = 1e9; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of grid.get((Math.floor(x / G) + a) * 100003 + Math.floor(z / G) + b) || []) bd = Math.min(bd, Math.hypot(B[i][0] - x, B[i][1] - z)); return bd; };
  const big = []; for (let i = 0; i < A.length; i += 25) { const d = dist(A[i][0], A[i][1]); if (d > 2.5) big.push(`${Math.round(A[i][0])},${Math.round(A[i][1])}:${d.toFixed(1)}`); }
  console.log('fair', k, 'moved>2.5m', big.length, big.slice(0, 40).join(' '));
}
CW = fairZones(CW, CFG.fair); CCW = fairZones(CCW, CFG.fair);
for (let it = 0; it < 3; it++) { const a = separate(CW, CCW, sepOf(hwCW(CW))), b = separate(CCW, CW, sepOf(hwCCW(CCW))); CW = resample(smooth(a, 4), 2); CCW = resample(smooth(b, 4), 2); }
CW = dewiggle(CW); CCW = dewiggle(CCW);
CW = fairZones(CW, CFG.fair); CCW = fairZones(CCW, CFG.fair);
// 本線の両端は JCT の分かれ目より手前で終える（連絡路が向きを変える余地をつくる）
CW = CW.slice(25, -25); CCW = CCW.slice(25, -25);
const HWM = { CW: hwCW(CW), CCW: hwCCW(CCW) };
console.log('CW', lenOf(CW).toFixed(0), 'CCW', lenOf(CCW).toFixed(0));

// ---- 曲線（通過点をなめらかに通る Catmull-Rom） ----
function spline(A, step = 2) {
  const out = [];
  for (let i = 0; i < A.length - 1; i++) {
    const p0 = A[Math.max(0, i - 1)], p1 = A[i], p2 = A[i + 1], p3 = A[Math.min(A.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = i ? 1 : 0; k <= n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}
const cum = (P) => { const c = [0]; for (let i = 1; i < P.length; i++) c.push(c[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return c; };
const nearestIdx = (L, p) => { let bi = 0, bd = 1e18; L.forEach((q, i) => { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; bi = i; } }); return [bi, Math.sqrt(bd)]; };
// 合流：ランプの終わり近くで車線 L に 3m 以内に入ったところから、L を 60m たどって終わる（L が輪なら継ぎ目をまたぐ）
function mergeInto(R, L, closed = true) {
  let cut = R.length - 1;
  for (let i = Math.floor(R.length * 0.5); i < R.length; i++) if (nearestIdx(L, R[i])[1] < 3) { cut = i; break; }
  const [li] = nearestIdx(L, R[cut]);
  const at = (k) => L[closed ? (k + L.length) % L.length : Math.max(0, Math.min(L.length - 1, k))];
  const dir = [at(li + 1)[0] - at(li)[0], at(li + 1)[1] - at(li)[1]];
  const out = R.slice(0, cut).filter((p) => Math.hypot(p[0] - L[li][0], p[1] - L[li][1]) > 60 || (p[0] - L[li][0]) * dir[0] + (p[1] - L[li][1]) * dir[1] < -3 * Math.hypot(...dir)); // 合流点の近くで先へ出た点だけ除く
  for (let k = 0; k <= 30; k++) out.push(at(li + k).slice(0, 2));
  return { P: resample(smooth(resample(out, 2), 7), 2), attach: li };
}
// 分岐：L を 60m たどってから、ランプが L から 3m 離れたところへつなぐ
function divergeFrom(R, L, closed = true) {
  let cut = 0;
  for (let i = Math.floor(R.length * 0.5); i >= 0; i--) if (nearestIdx(L, R[i])[1] < 3) { cut = i; break; }
  const [li] = nearestIdx(L, R[cut]);
  const at = (k) => L[closed ? (k + L.length) % L.length : Math.max(0, Math.min(L.length - 1, k))];
  const out = [];
  for (let k = 30; k >= 1; k--) out.push(at(li - k).slice(0, 2));
  const a = L[li], dir = [at(li + 1)[0] - a[0], at(li + 1)[1] - a[1]];
  out.push(...R.slice(cut).filter((p) => Math.hypot(p[0] - a[0], p[1] - a[1]) > 60 || (p[0] - a[0]) * dir[0] + (p[1] - a[1]) * dir[1] > 3 * Math.hypot(...dir)));
  return { P: resample(smooth(resample(out, 2), 7), 2), attach: (li - 30 + L.length) % L.length };
}
// 本線の端から分かれる（本線の向きのまま 20m 進んでから）／本線の始まりへ入る（本線の向きで）
const endTan = (M, atEnd) => { const n = M.length, a = atEnd ? M[n - 13] : M[0], b = atEnd ? M[n - 1] : M[12], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
// 端の 2 点を固定したままなでる
const smoothKeep = (P, r, keep) => { const n = P.length; let Q = P; for (let it = 0; it < 3; it++) Q = Q.map((p, i) => { const R = Math.min(r, i, n - 1 - i); let x = 0, z = 0; for (let k = -R; k <= R; k++) { x += Q[i + k][0]; z += Q[i + k][1]; } return [x / (2 * R + 1), z / (2 * R + 1)]; }); return Q.map((q, i) => { const w = Math.min(1, Math.max(0, (Math.min(i, n - 1 - i) - keep) / (2 * r))); return [P[i][0] + (q[0] - P[i][0]) * w, P[i][1] + (q[1] - P[i][1]) * w]; }); };
function branchFromEnd(M, pts) {
  const F = M[M.length - 1], T = endTan(M, true);
  const rest = pts.filter((p) => Math.hypot(p[0] - F[0], p[1] - F[1]) > 45);
  const P = resample(spline([[F[0] - T[0] * 10, F[1] - T[1] * 10], F, [F[0] + T[0] * 25, F[1] + T[1] * 25], ...rest]), 2);
  return resample(smoothKeep(P.slice(5), 8, 4), 2);
}
function joinToStart(M, pts) {
  const G = M[0], S = endTan(M, false);
  const rest = pts.filter((p) => Math.hypot(p[0] - G[0], p[1] - G[1]) > 45);
  const P = resample(spline([...rest, [G[0] - S[0] * 25, G[1] - S[1] * 25], G, [G[0] + S[0] * 10, G[1] + S[1] * 10]]), 2);
  return resample(smoothKeep(P.slice(0, -5), 8, 4), 2);
}

// ---- C1 の車線 ----
const OUTER = C1.outer.road.map((r) => [r[0], r[1], r[2]]), INNER = C1.inner.road.map((r) => [r[0], r[1], r[2]]);
const C1L = { c1_outer: OUTER, c1_inner: INNER };
const cO = cum(OUTER), cI = cum(INNER), C1cum = { c1_outer: cO, c1_inner: cI };

// ---- 浜崎橋JCT・江戸橋JCT の連絡路 ----
const RAMPS = {};
for (const [k, r] of Object.entries(CFG.ramps)) {
  let P, attach = null;
  if (r.from === 'CW') P = branchFromEnd(CW, r.pts);
  else if (r.from === 'CCW') P = branchFromEnd(CCW, r.pts);
  else P = resample(spline(r.pts), 2);
  if (r.to === 'CW') P = joinToStart(CW, P);
  else if (r.to === 'CCW') P = joinToStart(CCW, P);
  if (C1L[r.from]) { const d = divergeFrom(P, C1L[r.from]); P = d.P; attach = d.attach; }
  if (C1L[r.to]) { const m = mergeInto(P, C1L[r.to]); P = m.P; attach = m.attach; }
  RAMPS[k] = { P, attach, from: r.from, to: r.to };
}

// ---- 大黒PA：周回路と出入りのランプ ----
const PA = CFG.pa, [ux, uz] = PA.u, vx = -uz, vz = ux; // v：南東向き
const paXZ = (u, v) => [PA.center[0] + ux * u + vx * v, PA.center[1] + uz * u + vz * v];
const paUV = (x, z) => { const dx = x - PA.center[0], dz = z - PA.center[1]; return [dx * ux + dz * uz, dx * vx + dz * vz]; };
let RING;
{
  const [hl, hw] = PA.half, r = PA.r, pts = [];
  // 南東側（+v）を北東へ（+u）→ 北東の端を回って北西側（−v）を南西へ → 南西の端を回る（反時計回り）
  for (let u = -hl + r; u <= hl - r; u += 2) pts.push([u, hw]);
  for (let a = 0; a <= 180; a += 3) { const t = (a * Math.PI) / 180; pts.push([hl - r + Math.sin(t) * r, hw - r + Math.cos(t) * r - (hw - r) * 2 * (a / 180)]); }
  for (let u = hl - r; u >= -hl + r; u -= 2) pts.push([u, -hw]);
  for (let a = 0; a <= 180; a += 3) { const t = (a * Math.PI) / 180; pts.push([-hl + r - Math.sin(t) * r, -hw + r - Math.cos(t) * r + (hw - r) * 2 * (a / 180)]); }
  const raw = pts.map(([u, v]) => paXZ(u, v));
  // 閉じた輪として 2m 間隔に
  const c = cum([...raw, raw[0]]), L = c[c.length - 1], m = Math.round(L / 2), Q = [...raw, raw[0]];
  RING = []; let j = 0;
  for (let k = 0; k < m; k++) { const s = (k * L) / m; while (c[j + 1] < s) j++; const t = (s - c[j]) / (c[j + 1] - c[j] || 1); RING.push([Q[j][0] + (Q[j + 1][0] - Q[j][0]) * t, Q[j][1] + (Q[j + 1][1] - Q[j][1]) * t]); }
}
// 本線のうち、PA の長手方向の位置 u に一番近い点
const atU = (M, u) => { let bi = 0, bd = 1e18; M.forEach((p, i) => { const [pu, pv] = paUV(...p); const d = (pu - u) ** 2 + (Math.abs(pv) > 400 ? 1e12 : 0); if (d < bd) { bd = d; bi = i; } }); return bi; };
const side = (M, i, o) => { const [tx, tz] = tang(M, i); return [M[i][0] - tz * o, M[i][1] + tx * o]; }; // o>0：進行方向の右
// 3車線の本線から分かれる／合流するランプは、その側の車線に寄せる（2車線のときの位置から 半幅の差 だけ横へ）
const lside = (M, key, i, sg) => side(M, i, sg * (HWM[key][i] - HW2));
const shift = (M, key, a, b, sg) => { const o = []; for (let i = a; i < b; i++) o.push(lside(M, key, i, sg)); return o; };
const [HL, HW] = PA.half;
const PAR = {};
const TOWN_Y = 2.3; // 新山下の街路の路面の高さ（南横浜タウン）
{
  // 入口：CW（北東行き）は右へ分かれて CCW の下をくぐり、周回路の南東側（北東向き）へ
  // 本線は横浜ベイブリッジの取り付け部で高い（約 45〜50m）ので、地上の PA との間は大黒JCT のようなループで上り下りする
  // circ：PA の座標 (u,v) の円（中心 cu,cv・半径 r）を角度 th0→th1[°] でたどる点（v は南東向き）
  const circ = (cu, cv, r, th0, th1, step = 15) => { const out = [], n = Math.ceil(Math.abs(th1 - th0) / step); for (let k = 0; k <= n; k++) { const t = ((th0 + ((th1 - th0) * k) / n) * Math.PI) / 180; out.push(paXZ(cu + r * Math.cos(t), cv + r * Math.sin(t))); } return out; };
  const i0 = atU(CW, -HL - 420);
  const d1 = HWM.CW[i0] - HW2;
  PAR.PI1 = { P: [...shift(CW, 'CW', i0 - 30, i0 + 1, 1), ...spline([lside(CW, 'CW', i0, 1), side(CW, i0 + 60, 3 + d1), side(CW, i0 + 110, 14 + d1), paXZ(-330, -5), ...circ(-240, 50, 42, 180, -270), paXZ(-180, 90), paXZ(-125, 66), paXZ(-HL + PA.r, HW), paXZ(-HL + PA.r + 40, HW)]).slice(1)], from: 'CW', to: 'PA', fromI: i0 - 30 };
  // 入口：CCW（南西行き）は左へ分かれて、周回路の北西側（南西向き）へ
  const offMain = (M, u, o) => side(M, atU(M, u), o);
  const j0 = atU(CCW, HL + 520);
  const d2 = HWM.CCW[j0] - HW2;
  PAR.PI2 = { P: [...shift(CCW, 'CCW', j0 - 30, j0 + 1, -1), ...spline([lside(CCW, 'CCW', j0, -1), side(CCW, j0 + 40, -3 - d2), side(CCW, j0 + 80, -10 - d2), offMain(CCW, HL + 230, -20), offMain(CCW, HL + 60, -24), paXZ(HL - PA.r, -HW), paXZ(HL - PA.r - 40, -HW)]).slice(1)], from: 'CCW', to: 'PA', fromI: j0 - 30 };
  // 出口：周回路の南東側の北東の端から北東へ（PI2 より先）で上下線の下をくぐり、CW へ左から合流
  const k0 = atU(CW, HL + 1100);
  PAR.PO1 = { P: [...spline([paXZ(HL - PA.r - 60, HW), paXZ(HL - PA.r - 20, HW), paXZ(200, 40), paXZ(420, 15), paXZ(640, 25), paXZ(770, 18), offMain(CW, 900, -45), side(CW, k0 - 110, -14 - HWM.CW[k0] + HW2), side(CW, k0 - 55, -3 - HWM.CW[k0] + HW2), lside(CW, 'CW', k0, -1)]), ...shift(CW, 'CW', k0 + 1, k0 + 31, -1)], from: 'PA', to: 'CW', toI: k0 + 30 };
  // 出口：周回路の北西側の南西の端から CCW へ（左から合流）
  const m0 = atU(CCW, -HL - 500);
  PAR.PO2 = { P: [...spline([paXZ(-HL + PA.r + 60, -HW), paXZ(-HL + PA.r + 20, -HW), paXZ(-200, -38), paXZ(-330, 20), paXZ(-380, 33), ...circ(-420, 75, 42, -90, -810), paXZ(-470, 34), side(CCW, m0 - 60, -10 - HWM.CCW[m0] + HW2), side(CCW, m0 - 30, -3 - HWM.CCW[m0] + HW2), lside(CCW, 'CCW', m0, -1)]), ...shift(CCW, 'CCW', m0 + 1, m0 + 31, -1)], from: 'PA', to: 'CCW', toI: m0 + 30 };
  // 新山下 出口・入口（南横浜タウンとつなぐ。端は地上の街路の上：TOWN）
  //   SYO：CW（K1 → 本牧JCT 方面、南東行き）から左（北東側）へ分かれ、本線に沿って下りて新山下の大通り（本線と交差する幅 20m の道）へ
  //   SYI：本線の南西側の並行する街路から上って、CCW（本牧JCT → 石川町方面、北西行き）へ左から合流
  // 端の地上の高さ（TOWN_Y）は南横浜タウンの路面の高さ（tools/yokohama_data.mjs で端の近くの街路をこの高さに合わせる）
  {
    const near = (M, p) => nearestIdx(M, p)[0];
    const a0 = near(CW, [-8735, 25393]), aE = near(CW, [-8395, 25705]), da = HWM.CW[a0] - HW2;
    const endO = side(CW, aE + 8, -12), endO2 = side(CW, aE + 16, -12);
    PAR.SYO = { P: resample([...shift(CW, 'CW', a0 - 30, a0 + 1, -1), ...spline([lside(CW, 'CW', a0, -1), side(CW, a0 + 40, -3 - da), side(CW, a0 + 90, -9 - da), side(CW, aE - 40, -12), endO, endO2]).slice(1)], 2), from: 'CW', to: 'TOWN', fromI: a0 - 30, yEnd: TOWN_Y };
    const b0 = near(CCW, [-8330, 25845]), m0 = near(CCW, [-8635, 25515]), db = HWM.CCW[m0] - HW2;
    // 街路（本線の高架の下から北西へ向かって本線の左へ離れていく、半幅 4.3m）の上で始まり、本線の左 8m をまっすぐ進む（街路は左へ離れていく）。
    // 街路から離れきる（連絡路の擁壁が街路の端から 1m 以上離れる）まで（始まりから約 70m、flat）は街路と同じ高さで、その先で上る。
    // ※以前は左 16.5m から始めて 9.5m へ寄せていたため、上り始めた所が街路の左端に 1〜2m 重なり、街路を走る車が持ち上げられたり擁壁に挟まったりしていた
    PAR.SYI = { P: resample([...spline([side(CCW, b0 - 10, -6.5), side(CCW, b0, -7.5), side(CCW, b0 + 20, -8), side(CCW, m0 - 110, -9.5), side(CCW, m0 - 70, -8 - db), side(CCW, m0 - 30, -3 - db), lside(CCW, 'CCW', m0, -1)]), ...shift(CCW, 'CCW', m0 + 1, m0 + 31, -1)], 2), from: 'TOWN', to: 'CCW', toI: m0 + 30, yStart: TOWN_Y, flat: 36 };
  }
  for (const k of ['PI1', 'PI2']) { const m = mergeInto(resample(PAR[k].P, 2), RING); PAR[k].P = m.P; PAR[k].attach = m.attach; }
  for (const k of ['PO1', 'PO2']) { const d = divergeFrom(resample(PAR[k].P, 2), RING); PAR[k].P = d.P; PAR[k].attach = d.attach; }
}

// ---- 高さ ----
const tiles = {};
const tile = (tx, ty) => { const k = `${tx}_${ty}`; if (!(k in tiles)) { const f = path.join(dataDir, 'dem5a15', `${k}.txt`); tiles[k] = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').map((r) => r.split(',').map((v) => (v.trim() === 'e' ? null : +v))) : null; } return tiles[k]; };
const pxv = (gx, gy) => { const tx = Math.floor(gx / 256), ty = Math.floor(gy / 256); const t = tile(tx, ty); return t ? t[gy - ty * 256]?.[gx - tx * 256] ?? null : null; };
function dem(lon, lat) {
  const n = 2 ** 15, gx = ((lon + 180) / 360) * n * 256 - 0.5, lr = (lat * Math.PI) / 180;
  const gy = ((1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2) * n * 256 - 0.5;
  const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
  let s = 0, ws = 0;
  for (const [dx, dy, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) { const v = pxv(x0 + dx, y0 + dy); if (v !== null) { s += v * w; ws += w; } }
  return ws ? s / ws : null;
}
// 海・運河（データなし）は 0m
const groundAt = (x, z) => { let s = 0; for (const [a, b] of [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]]) { const d = dem(...toLL(x + a, z + b)); s += d === null ? 0 : Math.max(0, d); } return s / 5; };
const structAt = (x, z) => {
  const { d, feat } = nearSeg(x, z, 20);
  if (feat < 0 || d > 20) return { kind: 'viaduct', lv: 1 };
  const p = feats[feat].properties;
  return { kind: p.state === 'トンネル' ? 'tunnel' : p.state === '橋・高架' ? 'viaduct' : p.lvOrder >= 1 ? 'viaduct' : 'trench', lv: Math.max(1, Math.min(3, p.lvOrder || 1)) };
};
const ss = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const avg = (y, r) => { const N = y.length, c = [0]; for (let i = 0; i < N; i++) c.push(c[i] + y[i]); return y.map((_, i) => { const a = Math.max(0, i - r), b = Math.min(N - 1, i + r); return (c[b + 1] - c[a]) / (b - a + 1); }); };
function gradeLimit(y, grade, fixed = []) {
  const N = y.length, lim = 2 * grade;
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 1; i < N; i++) { if (y[i] - y[i - 1] > lim) y[i] = y[i - 1] + lim; if (y[i - 1] - y[i] > lim) y[i] = y[i - 1] - lim; }
    for (let i = N - 2; i >= 0; i--) { if (y[i] - y[i + 1] > lim) y[i] = y[i + 1] + lim; if (y[i + 1] - y[i] > lim) y[i] = y[i + 1] - lim; }
    for (const [k, v] of fixed) y[k] = v;
  }
}
function profile(P, { y0 = null, y1 = null, grade = 0.06, win = 30, main = false } = {}) {
  const N = P.length;
  const S = P.map(([x, z]) => structAt(x, z));
  const kinds = S.map((_, i) => { const c = {}; for (let k = -10; k <= 10; k++) { const s = S[Math.max(0, Math.min(N - 1, i + k))].kind; c[s] = (c[s] || 0) + 1; } return Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]; });
  const gr = P.map(([x, z]) => groundAt(x, z));
  // 海底トンネル（地盤 < 2m）は −22m、陸のトンネルは地盤 −11m、高架は 8.5m＋層ごとに 6m。
  // 「通常部」は埋立地の盛土・平面の区間なので地盤 + 0.6m（両側は擁壁と同じ低い壁）
  let y = P.map((_, i) => (kinds[i] === 'tunnel' ? (gr[i] < 2 ? -22 : gr[i] - 11) : kinds[i] === 'trench' ? gr[i] + 0.6 : gr[i] + 8.5 + 6 * (S[i].lv - 1)));
  if (main) {
    // 本線：実際の高架はほぼ一定の高さでゆるやかに上り下りする。データの層（lvOrder）や地盤の細かい凹凸で
    // 数百m ごとに 3〜5m 上下しないよう、高架の区間は前後 300m の最大の高さ（包絡線）にしてから長い窓でならす
    const runs = []; for (let a = 0, i = 1; i <= N; i++) if (i === N || kinds[i] !== kinds[a]) { runs.push([a, i - 1, kinds[a]]); a = i; }
    // 陸の短いトンネル（600m 未満：道路や公園の下をくぐる所）と、その間の短い（500m 未満）通常部は、
    // 一続きの掘割（横浜・関内の旧運河の跡など）として地盤 −7m の平らな高さに
    const cut = new Uint8Array(N), mean = (a, b) => { let t = 0; for (let i = a; i <= b; i++) t += gr[i]; return t / (b - a + 1); };
    runs.forEach(([a, b, k]) => { if (k === 'tunnel' && (b - a) * 2 < 600 && mean(a, b) >= 2) for (let i = a; i <= b; i++) cut[i] = 1; });
    runs.forEach(([a, b, k], r) => { if (k === 'trench' && (b - a) * 2 < 500 && r > 0 && r < runs.length - 1 && cut[runs[r - 1][1]] && cut[runs[r + 1][0]]) for (let i = a; i <= b; i++) { cut[i] = 1; kinds[i] = 'trench'; } });
    for (let i = 0; i < N; i++) if (cut[i]) y[i] = gr[i] - 7;
    // 掘割の区間（tools/shinkan_route.json の cuts：折れ線から半径 r 以内の高架以外）は路面を一定の高さ y に
    for (const C of CFG.cuts || []) for (let i = 0; i < N; i++) {
      if (kinds[i] === 'viaduct') continue;
      const [x, z] = P[i]; let d = Infinity;
      for (let k = 0; k + 1 < C.pts.length; k++) { const [ax, az] = C.pts[k], [bx, bz] = C.pts[k + 1], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t)); }
      if (d < C.r) { y[i] = C.y; if (kinds[i] !== 'tunnel') kinds[i] = 'trench'; }
    }
    if (process.env.DBGRUNS) { const c = cum(P); console.log(runs.filter(([a]) => c[a] > +process.env.DBGRUNS && c[a] < +process.env.DBGRUNS + 2500).map(([a, b, k]) => `${c[a].toFixed(0)}-${c[b].toFixed(0)}${k[0]}${cut[a]}g${mean(a, b).toFixed(1)}`).join(' ')); }
    const R = 150, env = y.slice();
    const E0 = 750; // C1 側の両端 1.5km（浜崎橋・芝浦／江戸橋・箱崎の JCT が続く所）は、連絡路の高さに合うよう元の高さのまま
    for (let i = E0; i < N - E0; i++) if (kinds[i] === 'viaduct') { let m = -1e9; for (let j = Math.max(0, i - R); j <= Math.min(N - 1, i + R); j++) if (kinds[j] === 'viaduct') m = Math.max(m, y[j]); env[i] = m; }
    y = env;
    for (let pass = 0; pass < 3; pass++) y = avg(y, 60);
  } else for (let pass = 0; pass < 3; pass++) y = avg(y, win);
  if (y0 != null || y1 != null) { const a = y0 != null ? y0 - y[0] : 0, b = y1 != null ? y1 - y[N - 1] : 0; y = y.map((v, i) => v + a + ((b - a) * i) / (N - 1)); }
  const fx = []; if (y0 != null) fx.push([0, y0]); if (y1 != null) fx.push([N - 1, y1]);
  gradeLimit(y, grade, fx);
  return { y, kinds, ground: gr };
}
// 長大橋（横浜ベイブリッジ・鶴見つばさ橋）：半径内は指定の高さ、その外は勾配 4% で下りる（元より高い所だけ持ち上げる）
function applyLifts(P, prof) {
  const N = P.length, F = new Float64Array(N).fill(-1e9);
  for (const [lx, lz, r, h] of CFG.lifts) for (let i = 0; i < N; i++) if (Math.hypot(P[i][0] - lx, P[i][1] - lz) < r) F[i] = Math.max(F[i], h);
  const lim = 2 * 0.04;
  for (let i = 1; i < N; i++) F[i] = Math.max(F[i], F[i - 1] - lim);
  for (let i = N - 2; i >= 0; i--) F[i] = Math.max(F[i], F[i + 1] - lim);
  for (let i = 0; i < N; i++) if (F[i] > prof.y[i]) { prof.y[i] = F[i]; prof.kinds[i] = 'viaduct'; }
}
const K = { viaduct: 0, trench: 1, tunnel: 2 };
const pCW = profile(CW, { main: true }), pCCW = profile(CCW, { main: true });
applyLifts(CW, pCW); applyLifts(CCW, pCCW);
// 上下線の高さをそろえる（並んでいる区間は平均）
{
  const g = new Map(), key = (x, z) => Math.floor(x / 20) * 100003 + Math.floor(z / 20);
  CCW.forEach((p, j) => { const k = key(p[0], p[1]); (g.get(k) || g.set(k, []).get(k)).push(j); });
  const pairs = [];
  CW.forEach((p, i) => { let bj = -1, bd = 14; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of g.get(key(p[0] + a * 20, p[1] + b * 20)) || []) { const d = Math.hypot(CCW[j][0] - p[0], CCW[j][1] - p[1]); if (d < bd) { bd = d; bj = j; } } if (bj >= 0) pairs.push([i, bj]); });
  const yc = pCW.y.slice(), yd = pCCW.y.slice();
  for (const [i, j] of pairs) { const m = (yc[i] + yd[j]) / 2; pCW.y[i] = m; pCCW.y[j] = m; }
  gradeLimit(pCW.y, 0.06); gradeLimit(pCCW.y, 0.06);
  console.log('paired points', pairs.length);
}
const yC1 = (L, i) => L[((i % L.length) + L.length) % L.length][2];
// C1 の線に乗っている区間（合流後・分岐前）は C1 の高さそのもの。継ぎ目の前後 40m で差をなめらかに配る
function glueEnd(prof, yOf, attach) {
  const N = prof.y.length, jo = N - 31, d = yOf(attach) - prof.y[jo];
  for (let k = 0; k <= 30; k++) prof.y[N - 1 - k] = yOf(attach + 30 - k);
  for (let k = 1; k <= 40 && jo - k >= 0; k++) prof.y[jo - k] += d * (1 - k / 41);
}
function glueStart(prof, yOf, attach) {
  const d = yOf(attach + 30) - prof.y[30];
  for (let k = 0; k <= 30; k++) prof.y[k] = yOf(attach + k);
  for (let k = 1; k <= 40 && 30 + k < prof.y.length; k++) prof.y[30 + k] += d * (1 - k / 41);
}
const PROF = {};
for (const [k, r] of Object.entries(RAMPS)) {
  const y0 = r.from === 'CW' ? pCW.y[pCW.y.length - 1] : r.from === 'CCW' ? pCCW.y[pCCW.y.length - 1] : null;
  const y1 = r.to === 'CW' ? pCW.y[0] : r.to === 'CCW' ? pCCW.y[0] : null;
  const pr = profile(r.P, { y0: y0 ?? (C1L[r.from] ? yC1(C1L[r.from], r.attach) : null), y1: y1 ?? (C1L[r.to] ? yC1(C1L[r.to], r.attach + 30) : null), grade: 0.07, win: 12 });
  if (C1L[r.to]) glueEnd(pr, (i) => yC1(C1L[r.to], i), r.attach);
  if (C1L[r.from]) glueStart(pr, (i) => yC1(C1L[r.from], i), r.attach);
  PROF[k] = pr;
}
// 大黒PA：地上（周回路は平ら）
const yPA = RING.reduce((a, p) => Math.max(a, groundAt(...p)), 0) + 0.3; // 周回路の下で一番高い地盤より少し上（平ら）
const pRING = { y: RING.map(() => yPA), kinds: RING.map(() => 'viaduct'), ground: RING.map(() => yPA - 0.15) };
const mainOf = { CW: [CW, pCW], CCW: [CCW, pCCW] };
for (const [k, r] of Object.entries(PAR)) {
  const N = r.P.length;
  if (r.to === 'TOWN') {
    const [, pm] = mainOf[r.from], pr = profile(r.P, { y0: pm.y[r.fromI], y1: r.yEnd, grade: 0.07, win: 12 });
    glueStart(pr, (i) => pm.y[Math.min(pm.y.length - 1, i)], r.fromI);
    // 本線と重なる始まり（31点）の後は、街路の高さまで一定の勾配に近い S 字（smoothstep）で下りる
    const a = 31, b = N - 12, ya = pr.y[a];
    for (let i = a; i < N; i++) { const t = Math.min(1, (i - a) / (b - a)); pr.y[i] = ya + (r.yEnd - ya) * t * t * (3 - 2 * t); }
    PROF[k] = pr;
  } else if (r.from === 'TOWN') {
    const [, pm] = mainOf[r.to], pr = profile(r.P, { y0: r.yStart, y1: pm.y[r.toI], grade: 0.07, win: 12 });
    glueEnd(pr, (i) => pm.y[Math.max(0, Math.min(pm.y.length - 1, i))], r.toI - 30);
    const a = r.flat || 12, b = N - 31, yb = pr.y[b]; // a までは街路の高さ（街路から離れてから上る）
    for (let i = 0; i <= b; i++) { const t = Math.max(0, (i - a) / (b - a)); pr.y[i] = r.yStart + (yb - r.yStart) * t * t * (3 - 2 * t); }
    PROF[k] = pr;
  } else if (r.from === 'CW' || r.from === 'CCW') {
    const [, pm] = mainOf[r.from], pr = profile(r.P, { y0: pm.y[r.fromI], y1: yPA, grade: 0.08, win: 12 });
    glueStart(pr, (i) => pm.y[Math.min(pm.y.length - 1, i)], r.fromI);
    glueEnd(pr, () => yPA, r.attach);
    PROF[k] = pr;
  } else {
    const [, pm] = mainOf[r.to], pr = profile(r.P, { y0: yPA, y1: pm.y[r.toI], grade: 0.08, win: 12 });
    glueStart(pr, () => yPA, r.attach);
    glueEnd(pr, (i) => pm.y[Math.max(0, Math.min(pm.y.length - 1, i))], r.toI - 30);
    PROF[k] = pr;
  }
  // 地上の区間（地盤 + 1m 未満）は地面の上に
  const pr = PROF[k]; for (let i = 0; i < N; i++) if (pr.y[i] < pr.ground[i] + 0.15 && r.to !== 'TOWN' && r.from !== 'TOWN') pr.y[i] = pr.ground[i] + 0.15; // 街とつなぐ連絡路は街の路面の高さへなめらかに（地盤では持ち上げない）
}

// ---- 立体交差：平面で路面が重なる（向きが 12°以上違う）所は、下の道を上の路面から 6.0m 以上離す ----
// 動かせない車線（C1）とぶつかるときは、動かせる方を上か下へ。勾配 7% 以内でなめらかに。端の接続部は固定
const CLEAR_Y = 6.0, HW_MAIN = 3.25, HW_RAMP = 1.75;
const LANES = [
  { k: 'c1_outer', P: OUTER, y: OUTER.map((p) => p[2]), hw: HW_MAIN, fixed: true, conn: ['HO', 'UO', 'EO', 'XO'] },
  { k: 'c1_inner', P: INNER, y: INNER.map((p) => p[2]), hw: HW_MAIN, fixed: true, conn: ['HI', 'UI', 'EI', 'XI'] },
  { k: 'CW', P: CW, y: pCW.y, hw: HWM.CW, conn: ['HO', 'HI', 'EO', 'EI', 'PI1', 'PO1'], head: 3, tail: 3, grade: 0.06 },
  { k: 'CCW', P: CCW, y: pCCW.y, hw: HWM.CCW, conn: ['XO', 'XI', 'UO', 'UI', 'PI2', 'PO2'], head: 3, tail: 3, grade: 0.06 },
  ...Object.keys(RAMPS).map((k) => { const r = RAMPS[k]; return { k, P: r.P, y: PROF[k].y, hw: HW_RAMP, conn: [r.from, r.to], hk: r.from, tk: r.to, head: C1L[r.from] ? 31 : 3, tail: C1L[r.to] ? 31 : 3 }; }),
  { k: 'RING', P: RING, y: pRING.y, hw: HW_RAMP + 1.5, fixed: true, conn: ['PI1', 'PI2', 'PO1', 'PO2'] },
  ...Object.keys(PAR).map((k) => { const r = PAR[k], hk = r.from === 'PA' ? 'RING' : r.from, tk = r.to === 'PA' ? 'RING' : r.to; return { k, P: r.P, y: PROF[k].y, hw: HW_RAMP, conn: [hk, tk], hk, tk, head: 31, tail: 31, under: true, grade: 0.08 }; }),
];
for (const A of LANES) { A.grid = new Map(); A.P.forEach((p, i) => { const kk = Math.floor(p[0] / 20) * 100003 + Math.floor(p[1] / 20); (A.grid.get(kk) || A.grid.set(kk, []).get(kk)).push(i); }); }
const hwAt = (A, i) => (typeof A.hw === 'number' ? A.hw : A.hw[i]);
const linked = (A, B) => A.conn.includes(B.k) || B.conn.includes(A.k);
const tan2 = (P, i) => tang(P, Math.max(2, Math.min(P.length - 3, i)));
function crossings(A, B) {
  // A の各点で、B の路面と重なり、向きが違う（交差している）点 → [i, j]
  const out = [];
  for (let i = 0; i < A.P.length; i++) {
    const p = A.P[i], hb = typeof B.hw === 'number' ? B.hw : HW3; let bj = -1, bd = hwAt(A, i) + hb + 2.4;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of B.grid.get((Math.floor(p[0] / 20) + a) * 100003 + Math.floor(p[1] / 20) + b) || []) { const d = Math.hypot(B.P[j][0] - p[0], B.P[j][1] - p[1]); if (d < bd) { bd = d; bj = j; } }
    if (bj < 0) continue;
    const ta = tan2(A.P, i), tb = tan2(B.P, bj);
    // ほぼ平行（並走）は、つながらない（同じ車線から分かれた兄弟でもない）車線どうしで、路面（床版）が平面で重なり、高さが 2m 以上違う所（上の道の床版の下を、横にずれて並んでくぐる所）だけ
    if (Math.abs(ta[0] * tb[0] + ta[1] * tb[1]) > Math.cos((12 * Math.PI) / 180) && !(!linked(A, B) && !A.conn.some((c) => B.conn.includes(c)) && bd < hwAt(A, i) + hb + 1 && Math.abs(A.y[i] - B.y[bj]) > 2)) continue;
    out.push([i, bj]);
  }
  return out;
}
// 合流・分岐の直前直後で同じ車線へ向かう 2 本が寄り合う所／C1 の内回り・外回りの間で同じ高さのまま織り込む所は交差として扱わない
const nearEnd = (L, i, key, n) => (L.hk === key && i < n) || (L.tk === key && i >= L.P.length - n);
const other = (k) => (k === 'c1_outer' ? 'c1_inner' : 'c1_outer');
function exempt(A, B, i, j) {
  if (A.conn.some((c) => B.conn.includes(c) && nearEnd(A, i, c, 40) && nearEnd(B, j, c, 40))) return true;
  if (B.fixed && C1L[B.k] && nearEnd(A, i, other(B.k), 75)) return true;
  if (A.fixed && C1L[A.k] && nearEnd(B, j, other(A.k), 75)) return true;
  return false;
}
for (const A of LANES) A.y0 = Float64Array.from(A.y);
const VC = 0.004; // 縦曲線の曲がり具合（1点＝2m あたり。20m で勾配がおよそ 4% 変わる）
for (let it = 0; it < 4; it++) {
  const C = new Map(LANES.map((A) => [A.k, { ceil: new Float64Array(A.P.length).fill(Infinity), floor: new Float64Array(A.P.length).fill(-Infinity) }]));
  const report = [];
  for (let a = 0; a < LANES.length; a++) for (let b = a + 1; b < LANES.length; b++) {
    const A = LANES[a], B = LANES[b];
    if (A.fixed && B.fixed) continue;
    // つながる車線どうしは、つながる端の近く（120m）以外で交差する所だけ（例：PA の出口が上下線の下をくぐってから合流）
    const X = crossings(A, B).filter(([i, j]) => !linked(A, B) || !(nearEnd(A, i, B.k, 60) || nearEnd(B, j, A.k, 60))); if (!X.length) continue;
    // 交差ごと（連続した点のかたまり）に上下を決める
    const groups = []; let g = null;
    for (const x of X) { if (g && x[0] - g[g.length - 1][0] <= 3) g.push(x); else groups.push((g = [x])); }
    for (const G of groups) {
      const [gi, gj] = G[Math.floor(G.length / 2)];
      if (exempt(A, B, gi, gj)) continue;
      const dy = G.reduce((s, [i, j]) => s + A.y[i] - B.y[j], 0) / G.length;
      // PA のランプは本線の下をくぐる（地上へ下りていく）
      const lower = A.under && !B.under ? A : B.under && !A.under ? B : dy < 0 ? A : B, upper = lower === A ? B : A;
      for (const [i, j] of G) {
        const [li, ui] = lower === A ? [i, j] : [j, i];
        if (lower.fixed) { C.get(upper.k).floor[ui] = Math.max(C.get(upper.k).floor[ui], lower.y[li] + CLEAR_Y); continue; }
        if (upper.fixed) { C.get(lower.k).ceil[li] = Math.min(C.get(lower.k).ceil[li], upper.y[ui] - CLEAR_Y); continue; }
        const m = (lower.y0[li] + upper.y0[ui]) / 2, h = CLEAR_Y / 2 + 0.05; // 両方を半分ずつ動かす（はじめの高さの中間から。繰り返しで上がり続けないように）
        C.get(lower.k).ceil[li] = Math.min(C.get(lower.k).ceil[li], m - h);
        C.get(upper.k).floor[ui] = Math.max(C.get(upper.k).floor[ui], m + h);
      }
      if (it === 0) report.push(`${A.k}×${B.k} @${A.P[gi].map(Math.round)} ${lower.k} under`);
    }
  }
  // 交差でくぐる／越える点の高さの制限を、なだらかな縦曲線（放物線）で前後へ広げる（点ごとの制限だと、そこで勾配が折れて山・谷になる）
  // 本線だけ（連絡路は短く、分かれてすぐ別の車線と並ぶ所で高さがずれるので広げない）。合流・分岐の高さ合わせの制限も広げない
  for (const A of LANES) {
    if (A.fixed || (A.k !== 'CW' && A.k !== 'CCW')) continue;
    const { ceil, floor } = C.get(A.k), N = A.P.length, W = 50, f0 = Float64Array.from(floor), c0 = Float64Array.from(ceil);
    for (let i = 0; i < N; i++) {
      if (Number.isFinite(f0[i])) for (let k = -W; k <= W; k++) { const j = i + k; if (j >= 0 && j < N) floor[j] = Math.max(floor[j], f0[i] - VC * k * k); }
      if (Number.isFinite(c0[i])) for (let k = -W; k <= W; k++) { const j = i + k; if (j >= 0 && j < N) ceil[j] = Math.min(ceil[j], c0[i] + VC * k * k); }
    }
  }
  // 合流・分岐でつながる車線と平面で重なっている間は、連絡路をその車線の路面の高さ（±0.3m）に合わせる（並んで分かれていく区間）
  for (const R of LANES) {
    if (R.fixed || !(R.hk || R.tk)) continue;
    for (const M of LANES) {
      if (M === R || !linked(R, M)) continue;
      const c = C.get(R.k);
      for (let i = 0; i < R.P.length; i++) {
        const p = R.P[i], hb = typeof M.hw === 'number' ? M.hw : HW3; let bj = -1, bd = hwAt(R, i) + hb + 0.5;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of M.grid.get((Math.floor(p[0] / 20) + a) * 100003 + Math.floor(p[1] / 20) + b) || []) { const d = Math.hypot(M.P[j][0] - p[0], M.P[j][1] - p[1]); if (d < bd) { bd = d; bj = j; } }
        if (bj < 0 || Math.abs(R.y[i] - M.y[bj]) > 4) continue; // 上下に離れた所（ループの上の段など）は別
        c.ceil[i] = Math.min(c.ceil[i], M.y[bj] + 0.3); c.floor[i] = Math.max(c.floor[i], M.y[bj] - 0.3);
      }
    }
  }
  if (it === 0) console.log(report.join('\n'));
  // 包絡線（勾配の制限つき）に収める
  for (const A of LANES) {
    if (A.fixed) continue;
    const { ceil, floor } = C.get(A.k), N = A.P.length, y = A.y, lim = 2 * (A.grade || 0.07);
    if (process.env.DBG === A.k) { const r = []; for (let i = 190; i < 230 && i < N; i++) r.push(`${i}:${y[i].toFixed(1)}[${floor[i].toFixed(1)},${ceil[i].toFixed(1)}]`); console.log(it, A.k, N, A.head, A.tail, r.join(" ")); }
    const U = Float64Array.from(ceil), Lo = Float64Array.from(floor);
    for (let i = 0; i < N; i++) if (i < A.head || i >= N - A.tail) { U[i] = y[i]; Lo[i] = y[i]; }
    for (let i = 1; i < N; i++) { U[i] = Math.min(U[i], U[i - 1] + lim); Lo[i] = Math.max(Lo[i], Lo[i - 1] - lim); }
    for (let i = N - 2; i >= 0; i--) { U[i] = Math.min(U[i], U[i + 1] + lim); Lo[i] = Math.max(Lo[i], Lo[i + 1] - lim); }
    for (let i = A.head; i < N - A.tail; i++) y[i] = Math.max(Lo[i], Math.min(y[i], U[i]));
    for (let s = 0; s < 6; s++) for (let i = Math.max(1, A.head); i < N - Math.max(1, A.tail); i++) y[i] = Math.max(Lo[i], Math.min(U[i], (y[i - 1] + 2 * y[i] + y[i + 1]) / 4));
    // 本線は長い窓でもならす（交差の制約の中で。最後の回は連絡路が本線の高さに合わせられるよう動かさない）
    if ((A.k === 'CW' || A.k === 'CCW') && it < 3) for (let pass = 0; pass < 3; pass++) { const m = avg(Array.from(y), 40); for (let i = A.head; i < N - A.tail; i++) y[i] = Math.max(Lo[i], Math.min(U[i], m[i])); }
  }
}
// 本線から分かれる／本線へ合流する PA の連絡路：本線をならした後の高さに継ぎ直す（重なる 30 点は本線の高さ、その先 40 点で差を配る）
for (const [k, r] of Object.entries(PAR)) {
  const pr = PROF[k];
  if (r.from === 'CW' || r.from === 'CCW') { const pm = mainOf[r.from][1]; glueStart(pr, (i) => pm.y[Math.min(pm.y.length - 1, i)], r.fromI); }
  if (r.to === 'CW' || r.to === 'CCW') { const pm = mainOf[r.to][1]; glueEnd(pr, (i) => pm.y[Math.max(0, Math.min(pm.y.length - 1, i))], r.toI - 30); }
}
if (process.env.DBG) { const A = LANES.find((l) => l.k === process.env.DBG); console.log("final", A.y.slice(205, 222).map((v) => v.toFixed(2)).join(" ")); }
// 確認：交差の最小の高さの差
{
  let worst = [Infinity, ''];
  for (let a = 0; a < LANES.length; a++) for (let b = a + 1; b < LANES.length; b++) {
    const A = LANES[a], B = LANES[b]; if (A.fixed && B.fixed) continue;
    for (const [i, j] of crossings(A, B)) { if (exempt(A, B, i, j) || (linked(A, B) && (nearEnd(A, i, B.k, 60) || nearEnd(B, j, A.k, 60)))) continue; const d = Math.abs(A.y[i] - B.y[j]); if (d < worst[0]) worst = [d, `${A.k}×${B.k} @${A.P[i].map(Math.round)}`]; }
  }
  console.log('min crossing clearance', worst[0].toFixed(2), worst[1]);
}

// ---- 書き出し ----
const pack = (P, prof, extra = {}, H = null) => ({ length: +lenOf(P).toFixed(1), road: P.map((p, i) => { const r = [+p[0].toFixed(2), +p[1].toFixed(2), +prof.y[i].toFixed(2), K[prof.kinds[i]], +prof.ground[i].toFixed(1)]; if (H) r.push(+H[i].toFixed(2)); return r; }), ...extra });
// 地形（50m格子）：経路の周り。海は 0m
const T = { x0: -12600, z0: -2200, cell: 50 };
T.nx = Math.round((6200 - T.x0) / T.cell) + 1; T.nz = Math.round((28200 - T.z0) / T.cell) + 1;
const TH = [];
for (let j = 0; j < T.nz; j++) for (let i = 0; i < T.nx; i++) { const v = dem(...toLL(T.x0 + i * T.cell, T.z0 + j * T.cell)); TH.push(v === null ? -1.5 : Math.max(-1.5, v)); }
const hmin = TH.reduce((a, b) => Math.min(a, b), 1e9), hmax = TH.reduce((a, b) => Math.max(a, b), -1e9), scale = (hmax - hmin) / 65535 || 1;
const tbuf = Buffer.alloc(TH.length * 2); TH.forEach((v, k) => tbuf.writeUInt16LE(Math.round((v - hmin) / scale), k * 2));
const sOn = (P, i) => +cum(P)[i].toFixed(1);
const ringCum = cum([...RING, RING[0]]);
const out = {
  source: '国土地理院 ベクトルタイル（道路中心線）・標高タイル（DEM5A）を加工して作成',
  origin: C1.origin,
  CW: pack(CW, pCW, {}, HWM.CW), CCW: pack(CCW, pCCW, {}, HWM.CCW),
  RING: pack(RING, pRING, { closed: true }),
  pa: CFG.pa,
  terrain: { ...T, hmin: +hmin.toFixed(3), scale, data: tbuf.toString('base64') },
};
for (const [k, r] of Object.entries(RAMPS)) {
  const ex = { from: r.from, to: r.to };
  if (C1L[r.to]) ex.toS = +C1cum[r.to][(r.attach + 30) % C1L[r.to].length].toFixed(1);
  if (C1L[r.from]) ex.fromS = +C1cum[r.from][r.attach].toFixed(1);
  if (r.to === 'CW' || r.to === 'CCW') ex.toS = 0;
  if (r.from === 'CW') ex.fromS = +lenOf(CW).toFixed(1);
  if (r.from === 'CCW') ex.fromS = +lenOf(CCW).toFixed(1);
  out[k] = pack(r.P, PROF[k], ex);
}
for (const [k, r] of Object.entries(PAR)) {
  const ex = { from: r.from === 'PA' ? 'RING' : r.from, to: r.to === 'PA' ? 'RING' : r.to };
  if (r.from === 'PA') ex.fromS = +ringCum[r.attach].toFixed(1); else if (r.from === 'TOWN') ex.fromS = 0; else ex.fromS = sOn(mainOf[r.from][0], r.fromI);
  if (r.to === 'PA') ex.toS = +ringCum[(r.attach + 30) % RING.length].toFixed(1); else if (r.to === 'TOWN') ex.toS = 0; else ex.toS = sOn(mainOf[r.to][0], r.toI);
  out[k] = pack(r.P, PROF[k], ex);
}
// JCT・名所（看板・地図）
out.places = PLACES;
fs.writeFileSync(outFile, `// 自動生成（tools/shinkan_data.mjs）。${out.source}\n// road: [x, z, 路面の高さ, 構造(0高架 1掘割 2トンネル), 地盤の高さ(, 本線は片側の半幅)]。CW：浜崎橋→1号→K1→本牧→B湾岸→辰巳→9号→江戸橋、CCW：その逆\nexport default ${JSON.stringify(out)};\n`);
for (const k of Object.keys(out)) if (out[k]?.road) { const r = out[k].road; console.log(k, out[k].length + 'm', 'y', r.reduce((a, p) => Math.min(a, p[2]), 1e9).toFixed(1), '〜', r.reduce((a, p) => Math.max(a, p[2]), -1e9).toFixed(1), out[k].from || '', out[k].fromS ?? '', '→', out[k].to || '', out[k].toS ?? ''); }
console.log('size', (fs.statSync(outFile).size / 1e6).toFixed(2), 'MB');
if (dbgFile) fs.writeFileSync(dbgFile, JSON.stringify({ CW, CCW, RING, ...Object.fromEntries(Object.entries({ ...RAMPS, ...PAR }).map(([k, v]) => [k, v.P])) }));
