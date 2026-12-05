// 既存のサーキットデータ（src/data/<name>.js）の中心線を、道路縁（国土地理院 RdEdg）の左右の中央へ補正する
// usage: node tools/recenter_circuit.mjs <name> <dataDir> [in.js] [out.js]
//   dataDir/rdedg.json：道路縁（circuit_data.mjs と同じ）、dataDir/dem5a15/：DEM5A z15 タイル（guides の区間の標高に使う）
//   in/out の既定は src/data/<name>.js（上書き）。設定は tools/recenter.json の <name>
// 経緯：circuit_data.mjs / tsukuba_data.mjs の経路探索は「縁から約6m」を安くするだけなので、
//   片側にしか縁のない芝・パドック・ランオフの上を通ったり、片側の縁に寄ったりした所があった（袖ヶ浦で判明）。
//   経路（走る順番・大まかな位置）はおおむね合っているので、作り直さずに既存の線を横へずらして中央に合わせる。
//   経路そのものが違う所（富士の第3セクター：場外の道を通っていた）は、航空写真で読んだ通過点（guides）で置き換えてから合わせる
// 手順：
//   0. guides：通過点の列で、元の線のうち最初と最後の点に最も近い点の間を置き換える
//   1. 2mごとの各点で法線方向に±r[m]の線を引き、道路縁と交わる位置を集める。交点の間（内側に縁石・ランオフ境の線を
//      2本まで挟んでもよい）で幅が wmin〜wmax のものが候補の「道」。見えない線（交差点の口を閉じる線）は使わない
//   2. 候補から1つずつ選ぶ。選び方は全体で最小コスト（ビタビ法）：今の線からの距離（cf[m]を超えると急に高い）・
//      前の点との中央位置の差・既存の幅との差・内側の線の本数。片側しか縁がない所は「候補なし」（直前の位置を持ち越す）。
//      これで並走する道・分岐・芝の帯へ飛び移らない
//   3. 中央位置のずれを前後で均して線を横へずらし、2m間隔に取り直す（3回反復）
//   4. 標高・幅は元の線の最も近い点から引き継ぐ（標高の平滑化・立体交差の補正をそのまま残す）。
//      guides で置き換えた区間の標高は DEM（設定 dem のタイル）から取り直して前後へなめらかにつなぐ。
//      コーナー位置は設定 corners（座標）があればそこから、なければ元の位置から
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { robustSmooth } from './profile_smooth.mjs';

const [name, dataDir, inArg, outArg] = process.argv.slice(2);
const rdedgFile = path.join(dataDir, 'rdedg.json');
const inFile = inArg || `src/data/${name}.js`, outFile = outArg || inFile;
const CFG = JSON.parse(fs.readFileSync(new URL('./recenter.json', import.meta.url)))[name];
const { wmin: WMIN = 8, wmax: WMAX = 42, r: RMAX = 30, cf: CF = 15, b: BJ = 2, sr: SR = 6, mp: MP = 1.5, gcf: GCF = 6 } = CFG;
const NONE = 2.5, A0 = 0.04, A1 = 0.15, CW = 0.15;
const header = fs.readFileSync(inFile, 'utf8').split('\n')[0];
const D = (await import(pathToFileURL(path.resolve(inFile)).href)).default;
const [LAT0, LON0] = D.origin;
const KX = Math.cos((LAT0 * Math.PI) / 180) * 111320, KZ = 110574;
const toLL = (x, z) => [LON0 + x / KX, LAT0 - z / KZ];
const ring = (i, n) => ((i % n) + n) % n;
const resample = (P, step) => {
  const n = P.length, cum = [0];
  for (let i = 1; i <= n; i++) { const a = P[i - 1], b = P[i % n]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const L = cum[n], m = Math.round(L / step), out = []; let j = 0;
  resample.src = []; // 新しい各点が元のどの点の近くか（gflag の引き継ぎ用）
  for (let k = 0; k < m; k++) { const s = (k * L) / m; while (cum[j + 1] < s) j++; const t = (s - cum[j]) / (cum[j + 1] - cum[j] || 1), a = P[j], b = P[(j + 1) % n]; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); resample.src.push(t < 0.5 ? j : (j + 1) % n); }
  return out;
};
const nrm = (P, i) => { const n = P.length, a = P[ring(i - 2, n)], b = P[ring(i + 2, n)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
const nearest = (P, x, z) => { let bi = 0, bd = 1e18; P.forEach((p, i) => { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; };

// ---- 0. guides で区間を置き換える ----
let P = D.road.map((r) => [r[0], r[1]]);
let gflag = P.map(() => null); // ガイドで置き換えた点はそのガイドの gcf（横ずらしの上限[m]）、それ以外は null
// 通過点の列は角を丸めてから使う（Chaikin 法2回。読み取りの誤差で尖った所ができないように）
const chaikin = (g) => { let q = g; for (let it = 0; it < 2; it++) { const o = [q[0]]; for (let k = 0; k < q.length - 1; k++) { const [a, b] = [q[k], q[k + 1]]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } o.push(q[q.length - 1]); q = o; } return q; };
// ガイドは通過点の配列、または { "gcf": 横ずらしの上限[m], "pts": 通過点 }（写真から正確に読んだ区間は gcf 0 でそのまま使う）
for (const g1 of CFG.guides || []) {
  const gc = Array.isArray(g1) ? GCF : g1.gcf ?? GCF;
  const g = chaikin(Array.isArray(g1) ? g1 : g1.pts);
  const a = nearest(P, ...g[0]), b = nearest(P, ...g[g.length - 1]);
  const n = P.length, seg = [];
  for (let k = 0; k < g.length - 1; k++) { const [x0, z0] = g[k], [x1, z1] = g[k + 1], m = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 2)); for (let t = 0; t < m; t++) seg.push([x0 + ((x1 - x0) * t) / m, z0 + ((z1 - z0) * t) / m]); }
  // a から進んで b に着く区間を seg に置き換える
  const keep = [], kf = [];
  for (let i = b; i !== a; i = ring(i + 1, n)) { keep.push(P[i]); kf.push(gflag[i]); }
  P = [...seg, ...keep];
  gflag = [...seg.map(() => gc), ...kf];
}
// 置き換えた区間の点の印（gflag）は、2m間隔に取り直すたびに、取り直す前の一番近い点（道のりで）から引き継ぐ
const regrid = (Q) => { const f = gflag; gflag = resample.src.map((j) => f[j]); return Q; };

// ---- 道路縁のラスタ ----
let bx0 = 1e9, bz0 = 1e9, bx1 = -1e9, bz1 = -1e9;
for (const [x, z] of P) { bx0 = Math.min(bx0, x); bz0 = Math.min(bz0, z); bx1 = Math.max(bx1, x); bz1 = Math.max(bz1, z); }
const RES = 0.5, X0 = bx0 - 60, Z0 = bz0 - 60, W = Math.ceil((bx1 + 60 - X0) / RES), H = Math.ceil((bz1 + 60 - Z0) / RES);
const edge = new Uint8Array(W * H);
const toPx = ([lo, la]) => [((lo - LON0) * KX - X0) / RES, (-(la - LAT0) * KZ - Z0) / RES];
const drawLine = (a, b) => {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 2) + 1;
  for (let i = 0; i <= n; i++) { const x = Math.round(a[0] + ((b[0] - a[0]) * i) / n), y = Math.round(a[1] + ((b[1] - a[1]) * i) / n); if (x >= 0 && y >= 0 && x < W && y < H) edge[y * W + x] = 1; }
};
for (const f of JSON.parse(fs.readFileSync(rdedgFile)).features) {
  const t = f.properties.type;
  if (t !== '庭園路等' && t !== '真幅道路') continue;
  if (f.properties.vis === '非表示') continue; // 交差点・合流部の口を閉じる見えない線（コースを横切る）は使わない
  const ls = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
  for (const l of ls) for (let i = 0; i < l.length - 1; i++) drawLine(toPx(l[i]), toPx(l[i + 1]));
}
const isE = (x, z) => { const px = Math.round((x - X0) / RES), py = Math.round((z - Z0) / RES); return px >= 0 && py >= 0 && px < W && py < H && edge[py * W + px]; };

const old = D.road.map((r) => [r[0], r[1]]), NO = old.length;
const oldW = D.road.map((r) => 2 * r[3]);
// 元の線で最も近い点（前回の対応から-10〜+60点の範囲を探す。並走区間・立体交差で別の区間へ飛ばない）。置き換えた区間は -1
const project = (P) => {
  const map = new Int32Array(P.length);
  let last = nearest(old, ...P[0]);
  for (let i = 0; i < P.length; i++) {
    if (gflag[i] !== null) { map[i] = -1; continue; }
    let b = last, best = 1e18;
    for (let k = -10; k <= 60; k++) { const j = ring(last + k, NO), d = (old[j][0] - P[i][0]) ** 2 + (old[j][1] - P[i][1]) ** 2; if (d < best) { best = d; b = j; } }
    if (best > 40 * 40) b = nearest(old, ...P[i]);
    map[i] = last = b;
  }
  return map;
};
const wAt = (map, i) => { if (map[i] >= 0) return oldW[map[i]]; const n = map.length; for (let k = 1; k < n; k++) { if (map[ring(i - k, n)] >= 0) return oldW[map[ring(i - k, n)]]; if (map[ring(i + k, n)] >= 0) return oldW[map[ring(i + k, n)]]; } return 14; };

P = regrid(resample(P, 2));
let unknown = 0;
for (let it = 0; it < 3; it++) {
  const N = P.length, map = project(P);
  // 1. 候補
  const cand = P.map((p, i) => {
    const [nx, nz] = nrm(P, i), hits = [];
    let on = false, a = 0;
    for (let s = -RMAX; s <= RMAX + 1e-9; s += 0.25) {
      const e = isE(p[0] + nx * s, p[1] + nz * s);
      if (e && !on) a = s; if (!e && on) hits.push((a + s - 0.25) / 2); on = e;
    }
    const c = [];
    for (let k = 0; k < hits.length - 1; k++) for (let m = 1; m <= 3 && k + m < hits.length; m++) {
      const w = hits[k + m] - hits[k];
      if (w >= WMIN && w <= WMAX) c.push({ c: (hits[k] + hits[k + m]) / 2, w, m });
    }
    return c;
  });
  // 2. ビタビ。状態 0 =「候補なし」（中央位置は直前の値を持ち越す）、1.. = 候補
  // 今の線からの距離：cf[m]までは安く、それより遠い候補（並走する道・芝の帯の向こう）は急に高く。guides の区間は gcf
  const A = it === 0 ? A0 : A1;
  const AC = (c, i) => A * Math.abs(c) + 0.5 * Math.max(0, Math.abs(c) - (map[i] < 0 ? gflag[i] : CF));
  const own = (q, i) => AC(q.c, i) + CW * Math.abs(q.w - wAt(map, i)) + MP * (q.m - 1);
  let prev = [{ cost: NONE, c: 0, from: -1 }, ...cand[0].map((q) => ({ cost: own(q, 0), c: q.c, from: -1 }))];
  const back = [prev];
  for (let i = 1; i < N; i++) {
    const cur = [];
    { let best = null; prev.forEach((s, k) => { const v = s.cost + (k === 0 ? 0 : 0.5); if (!best || v < best.cost) best = { cost: v + NONE, c: s.c, from: k }; }); cur.push(best); }
    for (const q of cand[i]) {
      let best = null;
      prev.forEach((s, k) => { const v = s.cost + BJ * Math.abs(q.c - s.c) + (k === 0 ? 0.5 : 0); if (!best || v < best.cost) best = { cost: v, c: q.c, from: k }; });
      best.cost += own(q, i);
      cur.push(best);
    }
    back.push(cur); prev = cur;
  }
  let k = 0; prev.forEach((s, j) => { if (s.cost < prev[k].cost) k = j; });
  const off = new Array(N).fill(null);
  for (let i = N - 1; i >= 0; i--) { const s = back[i][k]; if (k > 0) off[i] = s.c; k = s.from; }
  const known = off.map((v, i) => (v !== null ? i : -1)).filter((i) => i >= 0);
  unknown = N - known.length;
  const fill = off.map((v, i) => {
    if (v !== null) return v;
    let a = known[known.length - 1] - N, b = known[0] + N;
    for (const q of known) { if (q < i) a = q; else { b = q; break; } }
    const va = off[ring(a, N)], vb = off[ring(b, N)]; return va + ((vb - va) * (i - a)) / (b - a);
  });
  // 3. 前後で均して（中央値±3点 → 平均±sr点）横へずらす
  const med = fill.map((_, i) => { const a = []; for (let q = -3; q <= 3; q++) a.push(fill[ring(i + q, N)]); a.sort((x, y) => x - y); return a[3]; });
  const sm = med.map((_, i) => { let s = 0; for (let q = -SR; q <= SR; q++) s += med[ring(i + q, N)]; return s / (2 * SR + 1); });
  // guides の区間は横ずらしを ±gcf[m] までに抑える（読み取った位置を信じる）
  for (let i = 0; i < N; i++) if (map[i] < 0) sm[i] = Math.max(-gflag[i], Math.min(gflag[i], sm[i])); // 1回あたり ±gcf（3回繰り返すので合計は最大3倍）
  // 抑えた所の段差をもう一度均す（±10点）
  { const c = sm.slice(); for (let i = 0; i < N; i++) { if (map[i] >= 0 && map[ring(i - 10, N)] >= 0 && map[ring(i + 10, N)] >= 0) continue; let s = 0; for (let q = -10; q <= 10; q++) s += c[ring(i + q, N)]; sm[i] = s / 21; } }
  P = regrid(resample(P.map((p, i) => { const [nx, nz] = nrm(P, i); return [p[0] + nx * sm[i], p[1] + nz * sm[i]]; }), 2));
}

// smooth：指定した場所（[x, z, 半径]）の周りだけ線をならす（分岐・ガイドのつなぎ目に残る小さな段差を消す）
for (const [sx, sz, sr] of CFG.smooth || []) {
  for (let it = 0; it < 8; it++) {
    const N = P.length, Q = P.map((p) => [...p]);
    for (let i = 0; i < N; i++) {
      const d = Math.hypot(P[i][0] - sx, P[i][1] - sz); if (d > sr) continue;
      const w = 1 - d / sr; let x = 0, z = 0; for (let q = -6; q <= 6; q++) { x += P[ring(i + q, N)][0]; z += P[ring(i + q, N)][1]; }
      Q[i] = [P[i][0] + (x / 13 - P[i][0]) * w, P[i][1] + (z / 13 - P[i][1]) * w];
    }
    P = regrid(resample(Q, 2));
  }
}
// 区間 [a→b]（周回の番号、0をまたいでもよい）の値をガウス平均（σ[点]）でならす。両端 taper 点で元の値へ戻す
const gaussRange = (get, set, N, a, b, sig, taper = 10) => {
  const len = ring(b - a, N), K = Math.ceil(sig * 3), src = [];
  for (let q = -K; q <= len + K; q++) src.push(get(ring(a + q, N)));
  const dim = src[0].length;
  for (let q = 0; q <= len; q++) {
    const acc = new Array(dim).fill(0); let ws = 0;
    for (let k = -K; k <= K; k++) { const w = Math.exp(-(k * k) / (2 * sig * sig)), v = src[q + k + K]; ws += w; for (let d = 0; d < dim; d++) acc[d] += w * v[d]; }
    const e = Math.min(q, len - q), t = e >= taper ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * e) / taper), v0 = src[q + K];
    set(ring(a + q, N), v0.map((v, d) => v + (acc[d] / ws - v) * t));
  }
};
// fair：[x0, z0, x1, z1, σ[m]] の2点の間の線を大きくならす（ストレートで縁石が左右にぶれないように）
for (const [x0, z0, x1, z1, sg] of CFG.fair || []) {
  const N = P.length, Q = P.map((p) => [...p]);
  gaussRange((i) => P[i], (i, v) => { Q[i] = v; }, N, nearest(P, x0, z0), nearest(P, x1, z1), sg / 2, 15);
  P = regrid(resample(Q, 2));
}
// 始点：元の始点（コントロールライン）に最も近い点
{ const bi = nearest(P, ...old[0]); P = [...P.slice(bi), ...P.slice(0, bi)]; gflag = [...gflag.slice(bi), ...gflag.slice(0, bi)]; }
const N = P.length, map = project(P);
let L = 0;
for (let i = 0; i < N; i++) L += Math.hypot(P[ring(i + 1, N)][0] - P[i][0], P[ring(i + 1, N)][1] - P[i][1]);

// ---- 4. 標高・幅 ----
const y = P.map((_, i) => (map[i] >= 0 ? D.road[map[i]][2] : null));
const hw = P.map((_, i) => wAt(map, i) / 2);
if (y.some((v) => v === null)) {
  // DEM5A z15（双一次補間）。中心と左右±0.6×半幅の平均
  const tiles = {};
  const tile = (tx, ty) => { const k = `${tx}_${ty}`; if (!tiles[k]) tiles[k] = fs.readFileSync(path.join(dataDir, 'dem5a15', `${k}.txt`), 'utf8').trim().split('\n').map((r) => r.split(',').map((v) => (v.trim() === 'e' ? null : +v))); return tiles[k]; };
  const px = (gx, gy) => { const tx = Math.floor(gx / 256), ty = Math.floor(gy / 256); return tile(tx, ty)[gy - ty * 256][gx - tx * 256]; };
  const dem = (lon, lat) => {
    const n = 2 ** 15, gx = ((lon + 180) / 360) * n * 256 - 0.5, lr = (lat * Math.PI) / 180;
    const gy = ((1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2) * n * 256 - 0.5;
    const x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    let s = 0, ws = 0;
    for (const [dx, dy, w] of [[0, 0, (1 - fx) * (1 - fy)], [1, 0, fx * (1 - fy)], [0, 1, (1 - fx) * fy], [1, 1, fx * fy]]) { const v = px(x0 + dx, y0 + dy); if (v !== null) { s += v * w; ws += w; } }
    return ws ? s / ws : null;
  };
  const raw = P.map((p, i) => { const [nx, nz] = nrm(P, i); const v = [0, -0.6, 0.6].map((k) => dem(...toLL(p[0] + nx * hw[i] * k, p[1] + nz * hw[i] * k))).filter((q) => q !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; });
  const sm = robustSmooth(raw.map((v, i) => v ?? raw[ring(i + 1, N)] ?? 0), { lambda: 3e4, closed: true, ignore: [] });
  // 置き換えた区間ごと：平滑化した DEM に、両端で元の標高との差を直線でなめらかに足す
  // 周回の端（番号0）をまたぐ区間もあるので、元の標高がある点から数え始める
  const k0 = y.findIndex((v) => v !== null), runs = [];
  for (let q = 0; q < N; q++) { const i = ring(k0 + q, N); if (y[i] !== null) continue; const r = runs[runs.length - 1]; if (r && r[1] === q - 1) r[1] = q; else runs.push([q, q]); }
  for (const [a, b] of runs) {
    const ia = ring(k0 + a - 1, N), ib = ring(k0 + b + 1, N), da = y[ia] - sm[ia], db = y[ib] - sm[ib];
    for (let q = a; q <= b; q++) { const i = ring(k0 + q, N), t = (q - a + 1) / (b - a + 2); y[i] = sm[i] + da + (db - da) * t; }
  }
}
// 縦断の仕上げ（設定 ysm：±ysm 点の移動平均）。元の線との対応が飛んだ所の小さな段差を消す
if (CFG.ysm) { const r = CFG.ysm, y0 = y.slice(); for (let i = 0; i < N; i++) { let s = 0; for (let k = -r; k <= r; k++) s += y0[ring(i + k, N)]; y[i] = s / (2 * r + 1); } }
// yfair：[x0, z0, x1, z1, σ[m]] の2点の間の縦断を大きくならす（DEM の段差で車が跳ねる所）
for (const [x0, z0, x1, z1, sg] of CFG.yfair || []) gaussRange((i) => [y[i]], (i, v) => { y[i] = v[0]; }, N, nearest(P, x0, z0), nearest(P, x1, z1), sg / 2, 15);
const out = { ...D, step: +(L / N).toFixed(4), length: +L.toFixed(1) };
out.road = P.map((p, i) => [+p[0].toFixed(2), +p[1].toFixed(2), +y[i].toFixed(2), +hw[i].toFixed(2)]);
const sOf = (i) => +((i * L) / N).toFixed(0);
const inv = (j) => { let bi = 0, bd = 1e9; for (let i = 0; i < N; i++) { if (map[i] < 0) continue; const d = Math.abs(ring(map[i] - j + NO / 2, NO) - NO / 2); if (d < bd) { bd = d; bi = i; } } return bi; };
if (CFG.corners) out.corners = CFG.corners.map(([n, x, z]) => [n, sOf(nearest(P, x, z))]);
else if (D.corners) out.corners = D.corners.map(([n, s]) => [n, sOf(inv(Math.round(s / D.step)))]);
if (D.crossings) out.crossings = D.crossings.map(([i, j]) => [inv(i), inv(j)]);
const note = header.includes('recenter_circuit') ? header : `${header}。中心線は tools/recenter_circuit.mjs で道路縁の中央へ補正`;
fs.writeFileSync(outFile, `${note}\nexport default ${JSON.stringify(out)};\n`);
let dmax = 0; P.forEach((p, i) => { if (map[i] >= 0) dmax = Math.max(dmax, Math.hypot(p[0] - old[map[i]][0], p[1] - old[map[i]][1])); });
console.log(`${name}: points ${NO} → ${N}  length ${D.length} → ${L.toFixed(1)}m（公表 ${D.official ?? '-'}m）  候補なし ${unknown}点  元の線からの最大移動 ${dmax.toFixed(1)}m  置き換え ${map.filter((v) => v < 0).length}点`);
