// 南横浜タウン（山下・元町・山手・新山下・本牧ふ頭・本牧）のデータを作る
// usage: node tools/yokohama_data.mjs <dataDir> tools/yokohama/config.json src/data/yokohama.js
//   dataDir/rdcl16/*.geojson  : 国土地理院 ベクトルタイル「道路中心線」(experimental_rdcl z16)
//   dataDir/fgd18/*.geojson   : 国土地理院 ベクトルタイル「基盤地図情報」(experimental_fgd z18：道路縁・道路構成線・建築物の外周線・鉄道中心線・海岸線・水涯線・桟橋)
//   dataDir/dem5a15/*.txt     : 国土地理院 標高タイル DEM5A（z15。水面は 'e'）
// 座標は C1・新環状と同じ（原点 北緯35.672°・東経139.755°、x：東 / z：南 [m]）なので、新環状の高架の線をそのまま重ねられる。
// 尼崎タウン（tools/amagasaki_data.mjs）と同じ作り方（道幅は道路縁から実測・行き止まりの解消・跨線橋）に、
// 標高（山手の丘など）を加える：路面の高さは DEM をならした高さの場（同じ場所は同じ高さなので交差点で段差ができない）
import fs from 'fs';
import path from 'path';
import { splitCourse } from './yokohama/split_lanes.mjs';

const [dataDir, cfgFile, outFile] = process.argv.slice(2);
const CFG = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
const [LAT0, LON0] = CFG.origin;
const KX = Math.cos((LAT0 * Math.PI) / 180) * 111320, KZ = 110574;
const toXZ = ([lo, la]) => [(lo - LON0) * KX, -(la - LAT0) * KZ];
const toLL = (x, z) => [LON0 + x / KX, LAT0 - z / KZ];
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;
// 範囲：長方形をいくつか合わせた形（boxes。無ければ box 1つ）。地形の格子は全体を囲む長方形（box）
const BOXES = CFG.boxes || [CFG.box];
const [X0, Z0, X1, Z1] = [Math.min(...BOXES.map((b) => b[0])), Math.min(...BOXES.map((b) => b[1])), Math.max(...BOXES.map((b) => b[2])), Math.max(...BOXES.map((b) => b[3]))];
const inBox = (x, z, m = 0) => BOXES.some(([a, b, c, d]) => x >= a - m && x <= c + m && z >= b - m && z <= d + m);

// ---- 標高（DEM5A z15）----
const tiles = {};
const tile = (tx, ty) => { const k = `${tx}_${ty}`; if (!(k in tiles)) { const f = path.join(dataDir, 'dem5a15', `${k}.txt`); tiles[k] = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').map((r) => r.split(',').map((v) => (v.trim() === 'e' ? null : +v))) : null; } return tiles[k]; };
function dem(lon, lat) {
  const n = 2 ** 15, fx = ((lon + 180) / 360) * n, lr = (lat * Math.PI) / 180, fy = ((1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2) * n;
  const tx = Math.floor(fx), ty = Math.floor(fy), T = tile(tx, ty); if (!T) return null;
  const px = Math.min(255, Math.floor((fx - tx) * 256)), py = Math.min(255, Math.floor((fy - ty) * 256));
  return T[py]?.[px] ?? null;
}
// 高さの場：5m 格子に DEM（水面＝null は -2m）。ガウス（σ 約6m）でならす
const HC = 5, HM = 200, hx0 = X0 - HM, hz0 = Z0 - HM, hnx = Math.ceil((X1 - X0 + 2 * HM) / HC) + 1, hnz = Math.ceil((Z1 - Z0 + 2 * HM) / HC) + 1;
const RAW = new Float32Array(hnx * hnz), WET = new Uint8Array(hnx * hnz);
for (let j = 0; j < hnz; j++) for (let i = 0; i < hnx; i++) { const v = dem(...toLL(hx0 + i * HC, hz0 + j * HC)); RAW[j * hnx + i] = v == null ? -2 : v; WET[j * hnx + i] = v == null ? 1 : 0; }
function blur(A, rad) {
  const ker = []; for (let k = -rad; k <= rad; k++) ker.push(Math.exp(-(k * k) / (2 * (rad / 2) ** 2)));
  const T = new Float32Array(A.length), O = new Float32Array(A.length);
  for (let j = 0; j < hnz; j++) for (let i = 0; i < hnx; i++) { let s = 0, w = 0; for (let k = -rad; k <= rad; k++) { const ii = i + k; if (ii < 0 || ii >= hnx) continue; s += A[j * hnx + ii] * ker[k + rad]; w += ker[k + rad]; } T[j * hnx + i] = s / w; }
  for (let j = 0; j < hnz; j++) for (let i = 0; i < hnx; i++) { let s = 0, w = 0; for (let k = -rad; k <= rad; k++) { const jj = j + k; if (jj < 0 || jj >= hnz) continue; s += T[jj * hnx + i] * ker[k + rad]; w += ker[k + rad]; } O[j * hnx + i] = s / w; }
  return O;
}
// 路面用：水面（-2m）は岸壁の高さに寄せる（橋・岸壁際の道路が水面へ引っ張られないよう、水面の点は近くの陸の高さで埋めてからならす）
const FILL = Float32Array.from(RAW);
for (let pass = 0; pass < 6; pass++) for (let j = 1; j < hnz - 1; j++) for (let i = 1; i < hnx - 1; i++) {
  const k = j * hnx + i; if (!WET[k]) continue;
  let s = 0, c = 0; for (const d of [-1, 1, -hnx, hnx]) if (!WET[k + d] || pass > 0) { s += FILL[k + d]; c++; }
  if (c) FILL[k] = Math.max(1.5, s / c);
}
const HROAD = blur(FILL, 2); // σ 約5m
const sample = (A, x, z) => {
  const fx = Math.max(0, Math.min(hnx - 1.001, (x - hx0) / HC)), fz = Math.max(0, Math.min(hnz - 1.001, (z - hz0) / HC));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = (ii, jj) => A[jj * hnx + ii];
  return a(i, j) * (1 - u) * (1 - v) + a(i + 1, j) * u * (1 - v) + a(i, j + 1) * (1 - u) * v + a(i + 1, j + 1) * u * v;
};
// 地面の高さの格子（10m）：ゲームではこの格子の双一次補間を地面・路面の高さに使う（路面の点の高さも同じ補間なので、描画と物理が一致する）。
// 水面の点も岸の高さで埋めた値（岸壁沿いの道路が沈まない）。海かどうかは別のビット列
const T = { x0: X0 - 400, z0: Z0 - 400, cell: 10 };
T.nx = Math.round((X1 - X0 + 800) / T.cell) + 1; T.nz = Math.round((Z1 - Z0 + 800) / T.cell) + 1;
const G = new Float32Array(T.nx * T.nz), GW = new Uint8Array(T.nx * T.nz);
for (let j = 0; j < T.nz; j++) for (let i = 0; i < T.nx; i++) { const x = T.x0 + i * T.cell, z = T.z0 + j * T.cell; G[j * T.nx + i] = Math.max(0.6, sample(HROAD, x, z)); GW[j * T.nx + i] = dem(...toLL(x, z)) == null ? 1 : 0; }
const roadH = (x, z) => {
  const fx = Math.max(0, Math.min(T.nx - 1.001, (x - T.x0) / T.cell)), fz = Math.max(0, Math.min(T.nz - 1.001, (z - T.z0) / T.cell));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, a = (ii, jj) => G[jj * T.nx + ii];
  return a(i, j) * (1 - u) * (1 - v) + a(i + 1, j) * u * (1 - v) + a(i, j + 1) * (1 - u) * v + a(i + 1, j + 1) * u * v;
};

// ---- 道路中心線 ----
const HW = { '3m未満': 2.2, '3m-5.5m未満': 3.6, '5.5m-13m未満': 4.8, '13m-19.5m未満': 7.0, '19.5m以上': 9.0, '不明': 3.6 };
const rdLines = [], hwyLines = [];
for (const f of fs.readdirSync(path.join(dataDir, 'rdcl16'))) {
  for (const ft of JSON.parse(fs.readFileSync(path.join(dataDir, 'rdcl16', f))).features) {
    const p = ft.properties, g = ft.geometry;
    const ls = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
    for (const l of ls) {
      const P = l.map(toXZ);
      if (p.rdCtg === '高速自動車国道等') hwyLines.push({ P, lv: p.lvOrder || 0, w: p.rnkWidth });
      else if (p.type !== '石段' && p.type !== '徒歩道') rdLines.push({ P, hw: HW[p.rnkWidth] ?? 3.6, w: p.rnkWidth, lv: p.lvOrder || 0, type: p.type, tunnel: p.state === 'トンネル', bridge: p.state === '橋・高架' });
    }
  }
}

// ---- 基盤地図情報：道路縁・歩道・分離帯・建物・鉄道・海岸線・桟橋 ----
const EG = 5, egrid = new Map();
const edgeSegs = [];
const medianLines = [], coastSegs = [], pierSegs = [], riverSegs = [];
for (const f of fs.readdirSync(path.join(dataDir, 'fgd18'))) {
  let j; try { j = JSON.parse(fs.readFileSync(path.join(dataDir, 'fgd18', f))); } catch { continue; }
  for (const ft of j.features) {
    const p = ft.properties, g = ft.geometry;
    if (g.type !== 'LineString' && g.type !== 'MultiLineString') continue;
    const ls = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
    if (p.class === 'Cstline' || p.class === 'WStrL' || p.class === 'WL') {
      for (const l of ls) { const P = l.map(toXZ); if (P.some(([x, z]) => inBox(x, z, 600))) (p.class === 'Cstline' ? coastSegs : p.class === 'WStrL' ? pierSegs : riverSegs).push(P.map(([x, z]) => [r1(x), r1(z)])); }
      continue;
    }
    const kind = p.class === 'RdEdg' ? 0 : p.class === 'RdCompt' && p.type === '歩道' ? 1 : p.class === 'RdCompt' && p.type === '分離帯' ? 2 : p.class === 'BldL' ? 3 : p.class === 'RailCL' ? 4 : -1;
    if (kind < 0) continue;
    for (const l of ls) {
      const P = l.map(toXZ);
      if (!P.some(([x, z]) => inBox(x, z, 60))) continue;
      if (kind === 2) medianLines.push(P.map(([x, z]) => [r1(x), r1(z)]));
      for (let i = 0; i < P.length - 1; i++) {
        const si = edgeSegs.push([P[i][0], P[i][1], P[i + 1][0], P[i + 1][1], kind]) - 1;
        const [ax, az, bx, bz] = edgeSegs[si];
        for (let gx = Math.floor(Math.min(ax, bx) / EG); gx <= Math.floor(Math.max(ax, bx) / EG); gx++) for (let gz = Math.floor(Math.min(az, bz) / EG); gz <= Math.floor(Math.max(az, bz) / EG); gz++) {
          const k = gx * 7919 + gz; (egrid.get(k) || egrid.set(k, []).get(k)).push(si);
        }
      }
    }
  }
}
function rayHit(x, z, dx, dz, maxD, kinds) {
  let best = Infinity; const seen = new Set();
  for (let t = 0; t <= maxD + EG; t += EG * 0.5) {
    const k = Math.floor((x + dx * t) / EG) * 7919 + Math.floor((z + dz * t) / EG);
    for (const si of egrid.get(k) || []) {
      if (seen.has(si)) continue; seen.add(si);
      const [ax, az, bx, bz, kind] = edgeSegs[si];
      if (!kinds.includes(kind)) continue;
      const ex = bx - ax, ez = bz - az, den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const u = ((ax - x) * ez - (az - z) * ex) / den, v = ((ax - x) * dz - (az - z) * dx) / den;
      if (u > 0.3 && u < best && v >= 0 && v <= 1) best = u;
    }
    if (best < t) break;
  }
  return best <= maxD ? best : null;
}
const resample = (P, step) => {
  const out = [P[0]];
  let acc = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const [ax, az] = P[i], [bx, bz] = P[i + 1], l = Math.hypot(bx - ax, bz - az);
    let d = step - acc;
    while (d < l) { out.push([ax + ((bx - ax) * d) / l, az + ((bz - az) * d) / l]); d += step; }
    acc = l - (d - step);
  }
  if (Math.hypot(out.at(-1)[0] - P.at(-1)[0], out.at(-1)[1] - P.at(-1)[1]) > 0.5) out.push(P.at(-1));
  return out;
};
const robust = (A, win, q) => A.map((_, i) => {
  const w = []; for (let k = -win; k <= win; k++) { const v = A[i + k]; if (v != null) w.push(v); }
  if (w.length < 2) return null; w.sort((a, b) => a - b); return w[Math.min(w.length - 1, Math.floor(w.length * q))];
});
// ---- コース（TIME ATTACK）：中心線（courses.json）。コースの通る細い道は道路網に入れ、無い所は補った道（extra）を足す ----
const COURSE_SRC = (() => { const f = path.join(path.dirname(cfgFile), 'courses.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { courses: {}, extra: [] }; })();
for (const P of COURSE_SRC.extra || []) rdLines.push({ P, hw: 3.6, w: '3m-5.5m未満', lv: 0, type: '補った道', tunnel: false });
// 汽車道（遊歩道＝タイル敷きのプロムナード）：config.promenade の範囲の庭園路と補った道。道幅は一定（promenade.hw）、橋・高架の区間はトラス橋
const PROM = CFG.promenade;
if (PROM) { const [ax, az, bx, bz] = PROM.box; for (const L of rdLines) if (L.lv === 0 && (L.type === '庭園路' || L.type === '補った道') && L.P.filter(([x, z]) => x > ax && x < bx && z > az && z < bz).length >= L.P.length * 0.6) L.pm = true; }
// 汽車道の路面の高さ：運河の上の橋で標高の場が下がらないよう、線の近く（7m 以内）を promenade.y 以上に（14m までなめらかに）
if (PROM) {
  const segs = []; for (const L of rdLines) if (L.pm) for (let i = 0; i < L.P.length - 1; i++) segs.push([L.P[i], L.P[i + 1]]);
  const dSeg = (x, z) => { let m = 1e9; for (const [a, b] of segs) { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); m = Math.min(m, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t)); } return m; };
  const [ax, az, bx, bz] = PROM.box;
  for (let j = 0; j < T.nz; j++) for (let i = 0; i < T.nx; i++) { const x = T.x0 + i * T.cell, z = T.z0 + j * T.cell; if (x < ax - 20 || x > bx + 20 || z < az - 20 || z > bz + 20) continue; const d = dSeg(x, z), k = j * T.nx + i; if (d < 7) G[k] = Math.max(G[k], PROM.y); else if (d < 14) G[k] = Math.max(G[k], PROM.y + (G[k] - PROM.y) * ((d - 7) / 7)); }
}
const CRG = 10, cogrid = new Map();
for (const P of Object.values(COURSE_SRC.courses)) for (let i = 0; i < P.length; i += 2) { const k = Math.floor(P[i][0] / CRG) * 7919 + Math.floor(P[i][1] / CRG); (cogrid.get(k) || cogrid.set(k, []).get(k)).push(P[i]); }
const nearCourse = (x, z, r = 8) => { const gx = Math.floor(x / CRG), gz = Math.floor(z / CRG); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of cogrid.get((gx + a) * 7919 + gz + b) || []) if (Math.hypot(q[0] - x, q[1] - z) < r) return true; return false; };
const onCourse = (L) => { let n = 0; for (const [x, z] of L.P) if (nearCourse(x, z)) n++; return n >= L.P.length * 0.8; };

const HWMAX = { '3m未満': 3.5, '3m-5.5m未満': 4.5, '不明': 4.5, '5.5m-13m未満': 7.5, '13m-19.5m未満': 10.5, '19.5m以上': 16 };
const lenOf = (P) => { let s = 0; for (let i = 0; i < P.length - 1; i++) s += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); return s; };

// ---- 道路網：幅員 5.5m 以上の道路（ふ頭の構内道路＝庭園路も含む）。トンネルの道は除く ----
const inArea = (L) => L.P.every(([x, z]) => inBox(x, z, 40));
// 範囲の端で切れる跨線橋（階層1以上）は除く（切れた所が宙に浮いた行き止まりになる）
const inc = new Set(rdLines.filter((L) => (L.hw >= 4.8 || (L.lv === 0 && onCourse(L))) && !L.tunnel && L.P.some(([x, z]) => inBox(x, z, 0)) && lenOf(L.P) > 4 && !(L.lv >= 1 && !inArea(L))));
// ---- 行き止まりの解消（尼崎と同じ）：細い道を最短でたどってつなぎ、だめなら直線の連絡路、それもだめなら転回できる丸い路面 ----
const CONNECTORS = [], TURNS = [];
{
  const nk = ([x, z]) => Math.round(x * 2) + ',' + Math.round(z * 2);
  const byNode = new Map();
  rdLines.forEach((L, li) => { for (const e of [L.P[0], L.P.at(-1)]) { const k = nk(e); (byNode.get(k) || byNode.set(k, []).get(k)).push(li); } });
  const IG = 10, igrid = new Map();
  const addInc = (L) => { for (const q of resample(L.P, 2)) { const k = Math.floor(q[0] / IG) * 7919 + Math.floor(q[1] / IG); (igrid.get(k) || igrid.set(k, []).get(k)).push([q[0], q[1], L]); } };
  for (const L of inc) addInc(L);
  const touchesInc = (x, z, self) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [qx, qz, L] of igrid.get((Math.floor(x / IG) + a) * 7919 + Math.floor(z / IG) + b) || []) if (L !== self && Math.hypot(qx - x, qz - z) < 3) return true; return false; };
  // 勾配 16% を超える細い道（山手の崖の坂道・階段に近い路地）はつなぎに使わない
  const steepC = new Map();
  const steep = (L) => { if (!steepC.has(L)) { const Q = resample(L.P, 3); let g = 0; for (let i = 1; i < Q.length; i++) g = Math.max(g, Math.abs(roadH(...Q[i]) - roadH(...Q[i - 1])) / (Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]) || 1)); steepC.set(L, g > 0.16); } return steepC.get(L); };
  const deadEnds = [];
  for (const L of inc) for (const e of [L.P[0], L.P.at(-1)]) if (inBox(e[0], e[1], 0) && !touchesInc(e[0], e[1], L)) deadEnds.push([e, L]);
  let linked = 0, linkLen = 0;
  const unresolved = [];
  const narrowEnds = []; // 細い道の端（出発点の候補）
  for (const L of rdLines) if (!inc.has(L) && !L.tunnel && inArea(L)) for (const q of [L.P[0], L.P.at(-1)]) narrowEnds.push(q);
  for (const [e, L0] of deadEnds) {
    if (touchesInc(e[0], e[1], L0)) continue;
    const dist = new Map([[nk(e), 0]]), prev = new Map(), pos = new Map([[nk(e), e]]);
    const pq = [[0, nk(e)]]; let goal = null;
    for (const q of narrowEnds) { const d0 = Math.hypot(q[0] - e[0], q[1] - e[1]); if (d0 < 4 && d0 > 0) { const k = nk(q); if (d0 < (dist.get(k) ?? Infinity)) { dist.set(k, d0); pos.set(k, q); pq.push([d0, k]); } } }
    while (pq.length) {
      pq.sort((a, b) => b[0] - a[0]); const [d, k] = pq.pop();
      if (d > dist.get(k) || d > 400) continue;
      const p = pos.get(k);
      if (prev.has(k) && touchesInc(p[0], p[1], null)) { goal = k; break; }
      for (const li of byNode.get(k) || []) {
        const L = rdLines[li]; if (inc.has(L) || L.tunnel || !inArea(L) || steep(L)) continue;
        const other = nk(L.P[0]) === k ? L.P.at(-1) : L.P[0], ok = nk(other);
        const nd = d + lenOf(L.P) * (L.type === '庭園路' ? 2.5 : 1);
        if (nd < (dist.get(ok) ?? Infinity)) { dist.set(ok, nd); prev.set(ok, [k, li]); pos.set(ok, other); pq.push([nd, ok]); }
      }
    }
    if (!goal) { unresolved.push(e); continue; }
    for (let k = goal; prev.has(k); k = prev.get(k)[0]) { const L = rdLines[prev.get(k)[1]]; if (!inc.has(L)) { inc.add(L); addInc(L); L.link = true; linked++; linkLen += lenOf(L.P); } }
  }
  const segHit = (ax, az, bx, bz, kinds) => {
    const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
    const nx = -dz * 2.4, nz = dx * 2.4;
    for (const [ox, oz] of [[0, 0], [nx, nz], [-nx, -nz]]) { const d = rayHit(ax + ox, az + oz, dx, dz, L, kinds); if (d != null && d < L - 1) return true; }
    return false;
  };
  for (const e of unresolved) {
    let best = null;
    for (const L of inc) {
      if (L.P.some((q) => Math.hypot(q[0] - e[0], q[1] - e[1]) < 1)) continue;
      if (!L.P.some((q) => Math.abs(q[0] - e[0]) < 100 && Math.abs(q[1] - e[1]) < 100)) continue;
      for (const q of resample(L.P, 3)) { const d = Math.hypot(q[0] - e[0], q[1] - e[1]); if (d > 6 && d < 80 && (!best || d < best.d)) { if (Math.abs(roadH(...q) - roadH(...e)) < d * 0.1 && !segHit(e[0], e[1], q[0], q[1], [3, 4])) best = { d, q }; } }
    }
    if (best) { CONNECTORS.push([e, best.q]); linkLen += best.d; }
    else TURNS.push(e);
  }
  console.log('dead ends', deadEnds.length, '→ linked', linked, 'narrow roads', Math.round(linkLen) + 'm', 'connectors', CONNECTORS.length, 'turnarounds', TURNS.length);
}

// ---- 道路：中心と幅（基盤地図情報の道路縁・歩道の線から実測）、路面の高さ ----
// 地上の橋（道路中心線の「橋・高架」で階層0。運河・川に架かる橋）：橋の上で標高の場が下がらないよう、線の近く（橋の幅＋3m）を両端の高さを結んだ高さ以上に（さらに 8m でなめらかに）
{
  const brs = [...inc].filter((L) => L.bridge && L.lv === 0 && !L.pm);
  for (const L of brs) {
    const P = L.P, ya = roadH(...P[0]), yb = roadH(...P.at(-1)), Ltot = lenOf(P), w = (HWMAX[L.w] || 4.5) + 3;
    const xs = P.map((q) => q[0]), zs = P.map((q) => q[1]);
    const i0 = Math.max(0, Math.floor((Math.min(...xs) - w - 8 - T.x0) / T.cell)), i1 = Math.min(T.nx - 1, Math.ceil((Math.max(...xs) + w + 8 - T.x0) / T.cell));
    const j0 = Math.max(0, Math.floor((Math.min(...zs) - w - 8 - T.z0) / T.cell)), j1 = Math.min(T.nz - 1, Math.ceil((Math.max(...zs) + w + 8 - T.z0) / T.cell));
    const upd = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = T.x0 + i * T.cell, z = T.z0 + j * T.cell; let m = 1e9, sAt = 0, acc = 0;
      for (let k = 0; k < P.length - 1; k++) { const a = P[k], b = P[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (l * l))), d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); if (d < m) { m = d; sAt = acc + l * t; } acc += l; }
      const yl = ya + (yb - ya) * (sAt / (Ltot || 1)), k = j * T.nx + i;
      if (m < w) upd.push([k, Math.max(G[k], yl)]); else if (m < w + 8) upd.push([k, Math.max(G[k], yl + (G[k] - yl) * ((m - w) / 8))]);
    }
    for (const [k, v] of upd) G[k] = v;
  }
  console.log('bridges (at grade)', brs.length);
}
const roads = [];
let measured = 0, total = 0;
// 中心線のたわみを取る：線の端（交差点）を動かさず、元の線から tube[m] 以内で張った糸のようにまっすぐにする（ゆるいカーブはそのまま）
const taut = (P0, tube, iters = 40, closed = false, lock = null) => {
  const n = P0.length; let Q = P0.map((q) => [q[0], q[1]]);
  const lim = P0.map((_, i) => (lock && lock(i) ? 0 : closed ? tube : i === 0 || i === n - 1 ? 0 : Math.min(i, n - 1 - i) <= 3 ? Math.max(tube, 2.5) : tube)); // 端の点だけ固定（端の近くの小さなジグザグも取る）
  for (let it = 0; it < iters; it++) {
    Q = Q.map((q, i) => {
      if (lim[i] <= 0) return q;
      let sx = 0, sz = 0, c = 0;
      for (let k = -2; k <= 2; k++) { let j = i + k; if (closed) j = (j + n) % n; else if (j < 0 || j >= n) continue; sx += Q[j][0]; sz += Q[j][1]; c++; }
      let x = sx / c, z = sz / c; const dx = x - P0[i][0], dz = z - P0[i][1], d = Math.hypot(dx, dz);
      if (d > lim[i]) { x = P0[i][0] + (dx / d) * lim[i]; z = P0[i][1] + (dz / d) * lim[i]; }
      return [x, z];
    });
  }
  return Q;
};
// 1本ずつ：中心線（たわみ取り）・実測の道幅（中央値）・歩道
const RL = [];
for (const L of rdLines) {
  if (!inc.has(L)) continue;
  const P0 = L.P.filter(([x, z]) => inBox(x, z, 40));
  if (P0.length < 2) continue;
  const P = taut(resample(P0, 3), 1.0), n = P.length;
  const maxD = (HWMAX[L.w] || 4.5) + 6;
  const dL = [], dR = [], oL = [], oR = [], wL = [], wR = [];
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, nx = -tz, nz = tx;
    const [x, z] = P[i];
    dR.push(rayHit(x, z, nx, nz, maxD, [0, 1])); dL.push(rayHit(x, z, -nx, -nz, maxD, [0, 1]));
    oR.push(rayHit(x, z, nx, nz, maxD + 6, [0])); oL.push(rayHit(x, z, -nx, -nz, maxD + 6, [0]));
    const sR = rayHit(x, z, nx, nz, maxD, [1]), sL = rayHit(x, z, -nx, -nz, maxD, [1]);
    wR.push(sR != null && dR.at(-1) != null && Math.abs(sR - dR.at(-1)) < 0.3 ? 1 : 0); wL.push(sL != null && dL.at(-1) != null && Math.abs(sL - dL.at(-1)) < 0.3 ? 1 : 0);
  }
  const vote = (A) => A.map((_, i) => { let s = 0, c = 0; for (let k = -5; k <= 5; k++) { if (A[i + k] == null) continue; s += A[i + k]; c++; } return s / c >= 0.5 ? 1 : 0; });
  const SWL = vote(wL), SWR = vote(wR);
  const sL = robust(dL, 6, 0.3), sR = robust(dR, 6, 0.3), qL = robust(oL, 6, 0.3), qR = robust(oR, 6, 0.3);
  const ws = [], walk = [], OFF = [];
  for (let i = 0; i < n; i++) {
    total++;
    const l = sL[i], r = sR[i];
    if (!(l == null || r == null || l + r < (L.hw >= 4.8 ? 4.5 : 3.0) || l + r > 2 * (HWMAX[L.w] || 4.5))) { measured++; ws.push((l + r) / 2); OFF.push((r - l) / 2); } else OFF.push(null);
    const ll = l ?? L.hw, rr = r ?? L.hw;
    const wl = qL[i] != null && qL[i] > ll ? qL[i] - ll : 2, wr = qR[i] != null && qR[i] > rr ? qR[i] - rr : 2;
    walk.push(Math.min(6, (wl + wr) / 2));
  }
  ws.sort((x, y) => x - y);
  const hw0 = ws.length >= Math.max(3, n * 0.3) ? ws[Math.floor(ws.length / 2)] : L.hw;
  // 中心のずれ（実測の道路縁の中央と中心線の差）：前後 ±24m の中央値と平均で大きくならし（たわまないように）、ずれは 1.5m まで・両端 30m でなめらかに 0 へ（交差点で線がつながったまま）
  const offM = robust(OFF, 8, 0.5).map((v) => v ?? 0), Ltot = (n - 1) * 3;
  const offS = offM.map((_, i) => { let s = 0, c = 0; for (let k = -8; k <= 8; k++) { const j = i + k; if (j < 0 || j >= n) continue; s += offM[j]; c++; } return s / c; });
  const ss = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const Pc = L.pm ? P : P.map((q, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], ll = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = Math.max(-1.5, Math.min(1.5, offS[i])) * ss(Math.min(i * 3, Ltot - i * 3) / 30); return [q[0] - ((b[1] - a[1]) / ll) * o, q[1] + ((b[0] - a[0]) / ll) * o]; });
  RL.push({ L, P: Pc, n, hw0, len: Ltot, walk, sw: P.map((_, i) => SWL[i] | (SWR[i] << 1)) });
}
// 同じ通りは同じ道幅：端がつながり、ほぼまっすぐ続く同じ幅員区分の線を1本の通りにまとめ、通りの道幅＝長さで重みをつけた中央値
{
  const par = RL.map((_, k) => k), find = (k) => (par[k] === k ? k : (par[k] = find(par[k])));
  const nodes = new Map(), key = ([x, z]) => Math.round(x) + ',' + Math.round(z);
  RL.forEach((R, k) => { for (const end of [0, 1]) { const P = R.P, a = end ? P.at(-1) : P[0], b = end ? P[Math.max(0, P.length - 4)] : P[Math.min(P.length - 1, 3)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; (nodes.get(key(a)) || nodes.set(key(a), []).get(key(a))).push({ k, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l }); } });
  for (const list of nodes.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const A = list[i], Bb = list[j], RA = RL[A.k], RB = RL[Bb.k];
    if (RA.L.w !== RB.L.w || !!RA.L.pm !== !!RB.L.pm || RA.L.lv !== RB.L.lv) continue;
    if (A.dx * Bb.dx + A.dz * Bb.dz < -0.9) par[find(A.k)] = find(Bb.k); // 向かい合う＝まっすぐ続く（25°以内）
  }
  const groups = new Map(); RL.forEach((R, k) => (groups.get(find(k)) || groups.set(find(k), []).get(find(k))).push(R));
  for (const G of groups.values()) {
    const S = G.slice().sort((a, b) => a.hw0 - b.hw0), half = S.reduce((s, R) => s + R.len, 0) / 2;
    let acc = 0, hw = S.at(-1).hw0; for (const R of S) { acc += R.len; if (acc >= half) { hw = R.hw0; break; } }
    // コース（TIME ATTACK）の通る通りは車道を 8.6m 以上に（すれ違える幅）
    const oc = G.some((R) => onCourse(R.L));
    for (const R of G) R.hw = R.L.pm ? PROM.hw : Math.max(R.L.hw >= 4.8 ? 2.6 : 2.2, oc ? 4.3 : 0, hw);
  }
  console.log('streets', groups.size, 'from', RL.length, 'lines');
}
for (const R of RL) {
  const road = { w: R.L.w, lv: R.L.lv, link: !!R.L.link, p: R.P.map((q, i) => [r1(q[0]), r1(q[1]), r1(R.hw), r1(R.walk[i])]), sw: R.sw };
  if (R.L.bridge && R.L.lv === 0 && !R.L.pm) road.wb = 1; // 地上の橋（運河・川の上なら欄干と桁を描く）
  if (R.L.pm) { road.pm = 1; road.sw = R.sw.map(() => 0); if (R.L.bridge) road.tb = 1; }
  roads.push(road);
}
for (const [a, b] of CONNECTORS) {
  const P = resample([a, b], 3);
  roads.push({ w: '連絡路', lv: 0, link: true, p: P.map(([x, z]) => [r1(x), r1(z), 2.5, 0.5]), sw: P.map(() => 0) });
}
// 路面の高さ＝ならした標高の場（跨線橋・高架の一般道は、その上に端からなめらかに上がる高さを足す）
for (const R of roads) { R.p.forEach((q, i) => q.push(r2(roadH(q[0], q[1])), R.sw[i])); delete R.sw; }
const OVER_H = 7.5, OVER_G = 0.06, OVER_L = (1.5 * OVER_H) / OVER_G;
{
  const up = roads.filter((R) => R.lv >= 1);
  const nodes = []; up.forEach((R) => R.p.forEach((q, i) => nodes.push({ R, i, q })));
  const adj = nodes.map(() => []);
  const idx = new Map(nodes.map((n, k) => [n.q, k]));
  for (const R of up) for (let i = 0; i < R.p.length - 1; i++) { const a = idx.get(R.p[i]), b = idx.get(R.p[i + 1]); const d = Math.hypot(R.p[i][0] - R.p[i + 1][0], R.p[i][1] - R.p[i + 1][1]); adj[a].push([b, d]); adj[b].push([a, d]); }
  const endsUp = nodes.filter((n) => n.i === 0 || n.i === n.R.p.length - 1);
  for (const a of endsUp) for (const b of endsUp) if (a !== b && Math.hypot(a.q[0] - b.q[0], a.q[1] - b.q[1]) < 2) adj[idx.get(a.q)].push([idx.get(b.q), 0]);
  const terminals = endsUp.filter((a) => !endsUp.some((b) => b !== a && Math.hypot(a.q[0] - b.q[0], a.q[1] - b.q[1]) < 2));
  const dist = new Float64Array(nodes.length).fill(Infinity);
  const queue = terminals.map((n) => idx.get(n.q)); for (const k of queue) dist[k] = 0;
  while (queue.length) { queue.sort((a, b) => dist[b] - dist[a]); const k = queue.pop(); for (const [j, d] of adj[k]) if (dist[k] + d < dist[j]) { dist[j] = dist[k] + d; queue.push(j); } }
  const ss = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const base = nodes.map((n, k) => OVER_H * ss((isFinite(dist[k]) ? dist[k] : 0) / OVER_L));
  const G2 = 30, ng = new Map(); nodes.forEach((n, k) => { const key = Math.floor(n.q[0] / G2) * 7919 + Math.floor(n.q[1] / G2); (ng.get(key) || ng.set(key, []).get(key)).push(k); });
  const bump = nodes.map((n, k) => {
    if (!(dist[k] > 1)) return 0;
    let s = 0, w = 0; const gx = Math.floor(n.q[0] / G2), gz = Math.floor(n.q[1] / G2);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const j of ng.get((gx + a) * 7919 + gz + b) || []) { const m = nodes[j]; const d = Math.hypot(m.q[0] - n.q[0], m.q[1] - n.q[1]); if (d < 45) { const wt = Math.exp(-((d / 20) ** 2)); s += base[j] * wt; w += wt; } }
    return (s / w) * ss(dist[k] / 40); // 並んだ・分かれる跨線橋の高さをそろえ、端（地上）の 40m でなめらかに 0 へ
  });
  nodes.forEach((n, k) => { n.q[4] = r2(n.q[4] + bump[k]); n.q.push(r2(bump[k])); });
  for (const R of roads) for (const q of R.p) if (q.length < 7) q.push(0);
  console.log('overpass points', nodes.length, 'terminals', terminals.length, 'max bump', Math.max(0, ...bump).toFixed(1));
}
// q = [x, z, 車道の半幅, 歩道の幅, 路面の高さ, 歩道の有無(1=左 2=右), 橋の高さ（地面から）]
// ---- コースの道幅と高さ（実測）：近くの同じ向きの道路網の点の車道の半幅＋路肩 0.6m・路面の高さ。前後の中央値でならし、小さな曲がり角は広げる（尼崎と同じ）----
const courses = {};
{
  const RG = 8, grid = new Map();
  for (const R of roads) R.p.forEach((q, i) => { const a = R.p[Math.max(0, i - 1)], b = R.p[Math.min(R.p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const k = Math.floor(q[0] / RG) * 7919 + Math.floor(q[1] / RG); (grid.get(k) || grid.set(k, []).get(k)).push([q, (b[0] - a[0]) / l, (b[1] - a[1]) / l]); });
  for (const [id, P0] of Object.entries(COURSE_SRC.courses)) {
    let P = P0; const N = P.length;
    // keep：ならさない区間（横浜GPの新港の交差点の U ターン）。そこは路面の半幅も U ターンの半径＋0.3m に固定（行きと帰りの車線で道幅いっぱい）
    const KEEP = (COURSE_SRC.keep || {})[id] || [], kept = (i) => KEEP.some(([a, b]) => i >= a && i <= b);
    const UT = (COURSE_SRC.uturn || {})[id];
    // 交差点で折れ曲がる角を丸める（前後 ±6m の移動平均を3回）
    for (let it = 0; it < 3; it++) P = P.map((_, i) => { if (kept(i)) return P[i]; let sx = 0, sz = 0; for (let k = -3; k <= 3; k++) { const q = P[(i + k + N) % N]; sx += q[0]; sz += q[1]; } return [sx / 7, sz / 7]; });
    // たわみ取り：直線とゆるいカーブを、元の線から 1.2m 以内で張った糸のようにまっすぐに（U ターンの区間とその前後 6m は動かさない）、最後に軽くならす
    // 曲がり角（前後 ±16m で 20° 以上向きが変わる所）は丸めた形のまま
    const turnAt = P.map((_, i) => { const a = P[(i - 8 + N) % N], b = P[i], c = P[(i + 8) % N]; return Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))); });
    const corner = P.map((_, i) => { for (let k = -4; k <= 4; k++) if (turnAt[(i + k + N) % N] > 0.35) return true; return false; });
    P = taut(P, 1.2, 80, true, (i) => corner[i] || KEEP.some(([a, b]) => i >= a - 3 && i <= b + 3));
    P = P.map((_, i) => { if (kept(i)) return P[i]; let sx = 0, sz = 0; for (let k = -2; k <= 2; k++) { const q = P[(i + k + N) % N]; sx += q[0]; sz += q[1]; } return [sx / 5, sz / 5]; });
    const near = P.map(([x, z], i) => { const a = P[(i - 2 + N) % N], c = P[(i + 2) % N], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, tx = (c[0] - a[0]) / l, tz = (c[1] - a[1]) / l;
      let b = null, bd = 1e9; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const [q, dx, dz] of grid.get((Math.floor(x / RG) + u) * 7919 + Math.floor(z / RG) + v) || []) { if (Math.abs(dx * tx + dz * tz) < 0.7) continue; const d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; b = q; } }
      return b && bd < 8 ? [b[2] + 0.6 + Math.min(Math.max(0, bd - 1.2), 2.5) * 0.8, b[4]] : null; });
    const raw = near.map((n) => (n ? n[0] : 3.6));
    const med = raw.map((_, i) => { const w = []; for (let k = -6; k <= 6; k++) w.push(raw[(i + k + N) % N]); w.sort((a, b) => a - b); return w[6]; });
    const hs = med.map((_, i) => { let s = 0; for (let k = -4; k <= 4; k++) s += med[(i + k + N) % N]; return Math.max(3.2, s / 9); });
    const Rr = P.map((_, i) => { const a = P[(i - 5 + N) % N], b = P[i], c = P[(i + 5) % N]; const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]; const ang = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)); return ang > 1e-3 ? 10 / ang : 1e9; });
    const boost = Rr.map((r) => (r < 12 ? Math.min(3.0, (12 - r) * 0.35) : 0));
    const hb = hs.map((h, i) => { let b = 0; for (let k = -8; k <= 8; k++) b = Math.max(b, boost[(i + k + N) % N] * (1 - Math.abs(k) / 9)); return h + b; });
    if (UT) for (let i = 0; i < N; i++) if (kept(i)) hb[i] = UT.radius + 0.3;
    // バリケード（blocks：コースの中に置く壁。横浜GPの J1 の仕切りと万国橋通りの中央の仕切り）から 0.9m 離れるよう路面の半幅を詰める
    const BL = (COURSE_SRC.blocks || {})[id] || [];
    if (BL.length) for (let i = 0; i < N; i++) { const [x, z] = P[i]; let dm = 1e9; for (const [ax, az, bx, bz, w] of BL) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); dm = Math.min(dm, Math.hypot(x - ax - dx * t, z - az - dz * t) - w); } hb[i] = Math.min(hb[i], Math.max(3.0, dm - 0.9)); }
    const yRaw = P.map(([x, z], i) => (near[i] ? near[i][1] : roadH(x, z)));
    const yMed = yRaw.map((_, i) => { const w = []; for (let k = -3; k <= 3; k++) w.push(yRaw[(i + k + N) % N]); w.sort((a, b) => a - b); return w[3]; });
    const yS = yMed.map((_, i) => { let s = 0; for (let k = -3; k <= 3; k++) s += yMed[(i + k + N) % N]; return s / 7; });
    courses[id] = P.map(([x, z], i) => [r1(x), r1(z), r1(hb[i]), r2(yS[i])]);
    const miss = near.filter((n) => !n).length;
    console.log('course', id, N, 'pts', ((N * 2) / 1000).toFixed(2) + 'km', 'hw', Math.min(...hb).toFixed(1) + '-' + Math.max(...hb).toFixed(1), 'y', Math.min(...yS).toFixed(1) + '-' + Math.max(...yS).toFixed(1), 'off-network', miss);
  }
}
// ---- 交差点：隅切りの分の丸い路面（高さはその点の路面）----
const ends = [];
roads.forEach((R, ri) => { for (const q of [R.p[0], R.p.at(-1)]) ends.push({ x: q[0], z: q[1], hw: q[2], y: q[4], br: q[6], ri }); });
const RG = 20, rgrid = new Map();
roads.forEach((R, ri) => R.p.forEach((q) => { const k = Math.floor(q[0] / RG) * 7919 + Math.floor(q[1] / RG); (rgrid.get(k) || rgrid.set(k, []).get(k)).push([q, ri]); }));
const junctions = [];
for (const e of ends) {
  let deg = 0, hwMax = e.hw; const seen = new Set();
  const gx = Math.floor(e.x / RG), gz = Math.floor(e.z / RG);
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [q, ri] of rgrid.get((gx + a) * 7919 + gz + b) || []) {
    if (ri === e.ri || seen.has(ri)) continue;
    if (Math.hypot(q[0] - e.x, q[1] - e.z) < Math.max(2.5, q[2] * 0.6) && Math.abs(q[4] - e.y) < 1) { deg++; seen.add(ri); hwMax = Math.max(hwMax, q[2]); }
  }
  if (deg >= 1 && !junctions.some((j) => Math.hypot(j[0] - e.x, j[1] - e.z) < 3)) junctions.push([r1(e.x), r1(e.z), r1(Math.min(hwMax + 3, 14)), r2(e.y)]);
}
for (const e of TURNS) junctions.push([r1(e[0]), r1(e[1]), 9, r2(roadH(e[0], e[1]))]);
console.log('measured width at', measured, '/', total, 'points (' + ((measured / total) * 100).toFixed(0) + '%)');

// ---- 分離帯：道路網の上のものをひと続きの線に（高さは近くの路面）----
function close(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05; }
function joinRings(segs) {
  const rest = segs.map((s) => s.slice()), rings = [];
  while (rest.length) {
    let cur = rest.pop(), grew = true;
    while (grew && !close(cur[0], cur[cur.length - 1])) {
      grew = false;
      for (let i = 0; i < rest.length; i++) {
        const s = rest[i], a = cur[cur.length - 1];
        if (close(a, s[0])) cur = cur.concat(s.slice(1));
        else if (close(a, s[s.length - 1])) cur = cur.concat(s.slice(0, -1).reverse());
        else if (close(cur[0], s[s.length - 1])) cur = s.concat(cur.slice(1));
        else if (close(cur[0], s[0])) cur = s.slice().reverse().concat(cur.slice(1));
        else continue;
        rest.splice(i, 1); grew = true; break;
      }
    }
    rings.push(cur);
  }
  return rings;
}
const nearRoadQ = (x, z) => { let b = null, bd = 1e9; const gx = Math.floor(x / RG), gz = Math.floor(z / RG); for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const [q] of rgrid.get((gx + a) * 7919 + gz + c) || []) { const d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; b = q; } } return b && bd < b[2] + 1.5 ? b : null; };
// 中央分離帯は道路の中心線の近く（車道の半幅の 3 割以内）にあるものだけ（道路の端の植え込み・交通島は除く）
const centered = (x, z) => { const q = nearRoadQ(x, z); return q && q[6] < 0.05 && Math.hypot(q[0] - x, q[1] - z) < Math.max(1.2, q[2] * 0.3); };
const medians = joinRings(medianLines).filter((P) => P.length >= 2 && P.filter(([x, z]) => centered(x, z)).length >= P.length * 0.9).map((P) => P.map(([x, z]) => [x, z, r2(nearRoadQ(x, z)?.[4] ?? roadH(x, z))]));

// ---- 鉄道・建物 ----
const rails = [];
const byFid = new Map();
for (const f of fs.readdirSync(path.join(dataDir, 'fgd18'))) {
  let j; try { j = JSON.parse(fs.readFileSync(path.join(dataDir, 'fgd18', f))); } catch { continue; }
  for (const ft of j.features) {
    const p = ft.properties, g = ft.geometry;
    if (g.type !== 'LineString' && g.type !== 'MultiLineString') continue;
    const ls = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
    if (p.class === 'RailCL' && p.type === '普通鉄道') for (const l of ls) { const P = l.map(toXZ); if (P.some(([x, z]) => inBox(x, z, 300))) rails.push(P.map(([x, z]) => [r1(x), r1(z)])); }
    if (p.class !== 'BldL') continue;
    let e = byFid.get(p.fid); if (!e) byFid.set(p.fid, (e = { type: p.type, segs: [], seen: new Set() }));
    for (const l of ls) { const key = JSON.stringify(l); if (e.seen.has(key)) continue; e.seen.add(key); e.segs.push(l.map(toXZ)); }
  }
}
function simplify(P, eps) {
  if (P.length < 4) return P;
  const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st = [[0, P.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; const [ax, az] = P[a], [bx, bz] = P[b], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1; for (let i = a + 1; i < b; i++) { const d = Math.abs((P[i][0] - ax) * dz - (P[i][1] - az) * dx) / l; if (d > md) { md = d; mi = i; } } if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return P.filter((_, i) => keep[i]);
}
const area = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
const CG = 10, cgrid = new Map();
const addC = (x, z, r) => { const k = Math.floor(x / CG) * 7919 + Math.floor(z / CG); (cgrid.get(k) || cgrid.set(k, []).get(k)).push([x, z, r]); };
for (const R of roads) for (let i = 0; i < R.p.length - 1; i++) { const [ax, az, ha] = R.p[i], [bx, bz, hb] = R.p[i + 1]; const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2)); for (let k = 0; k <= n; k++) addC(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, Math.max(ha, hb) + 0.6); }
function hitsRoad(ring) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (const [x, z] of ring) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  for (let gx = Math.floor((x0 - 12) / CG); gx <= Math.floor((x1 + 12) / CG); gx++) for (let gz = Math.floor((z0 - 12) / CG); gz <= Math.floor((z1 + 12) / CG); gz++) {
    for (const [px, pz, r] of cgrid.get(gx * 7919 + gz) || []) {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[j];
        if ((az > pz) !== (bz > pz) && px < ((bx - ax) * (pz - az)) / (bz - az) + ax) inside = !inside;
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2));
        if (Math.hypot(px - ax - dx * t, pz - az - dz * t) < r) return true;
      }
      if (inside) return true;
    }
  }
  return false;
}
const TYPE = { 普通建物: 0, 堅ろう建物: 1, 普通無壁舎: 2, 堅ろう無壁舎: 2 };
const bld = []; let dropRoad = 0;
// 外周線は1つの建物でも複数の地物（fid）に分かれていることがある（みなとみらいの大きなビルなど）：fid ごとに閉じなかった線を、全体でもう一度つなぐ
const BGROUPS = new Map(), orphans = [];
for (const [fid, e] of byFid) {
  const rings = [];
  for (const ring of joinRings(e.segs)) { const gap = Math.hypot(ring[0][0] - ring.at(-1)[0], ring[0][1] - ring.at(-1)[1]); if (gap > 12) orphans.push({ ring, type: e.type }); else rings.push(ring); }
  if (rings.length) BGROUPS.set(fid, { type: e.type, rings });
}
{ const byType = new Map(); for (const o of orphans) (byType.get(o.type) || byType.set(o.type, []).get(o.type)).push(o.ring);
  let k = 0; for (const [type, segs] of byType) for (const ring of joinRings(segs)) BGROUPS.set('orphan-' + k++, { type, rings: [ring] });
  console.log('building outlines: open chains', orphans.length, '→ rejoined groups', k); }
for (const [fid, e] of BGROUPS) {
  for (let ring of e.rings) {
    const gap = Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]);
    if (gap > 12) continue;
    if (gap < 0.05) ring = ring.slice(0, -1);
    let fi = 0, fd = -1; ring.forEach((q, i) => { const d = Math.hypot(q[0] - ring[0][0], q[1] - ring[0][1]); if (d > fd) { fd = d; fi = i; } });
    ring = [...simplify(ring.slice(0, fi + 1), 0.5).slice(0, -1), ...simplify([...ring.slice(fi), ring[0]], 0.5).slice(0, -1)];
    if (ring.length < 3) continue;
    let A = area(ring); if (Math.abs(A) < 12) continue; if (A < 0) { ring.reverse(); A = -A; }
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    if (!inBox(cx, cz)) continue;
    const inRing = (x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
    if (hitsRoad(ring)) { if ((CFG.tall || []).some((T) => inRing(T.x, T.z))) console.log('tall building over a road (dropped):', ring.length); dropRoad++; continue; }
    const t = TYPE[e.type] ?? 0, r = hash(fid);
    // 高さ（推定）：山手・本牧は低層の住宅、山下・新山下・ふ頭は倉庫と中層のビル。堅ろう建物は面積で
    let h;
    if (t === 2) h = 3 + r * 2.5;
    else if (t === 0) h = 5.5 + r * 4.5;
    else if (A < 150) h = 8 + r * 8;
    else if (A < 600) h = 10 + r * 18;
    else if (A < 2500) h = 12 + r * 24;
    else h = 14 + r * 22;
    // 高層ビル：config の tall（その点を含む建物の高さ[m]）、highrise の範囲（みなとみらい）の大きな建物は高層
    const inPoly = (x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
    const tall = (CFG.tall || []).find((T) => inPoly(T.x, T.z));
    if ((CFG.clear || []).some((C) => Math.hypot(cx - C.x, cz - C.z) < C.r)) continue; // 専用のモデル（大観覧車）の場所
    const brick = (CFG.brick || []).some((T) => inPoly(T.x, T.z)); // レンガ倉庫（種別 9：レンガの壁で描く）
    if (brick) { bld.push({ t: 9, h: 170, b: Math.round((Math.min(...ring.map(([x, z]) => roadH(x, z))) - 0.3) * 10), p: ring.map(([x, z]) => [Math.round(x * 10), Math.round(z * 10)]) }); continue; }
    if (tall) h = tall.h;
    else if (t !== 0 && t !== 2 && A >= 900 && (CFG.highrise || []).some(([a, b, c, d]) => cx >= a && cx <= c && cz >= b && cz <= d)) h = 45 + r * 85;
    // 地盤：外形の点の標高の最小（斜面の建物は低い側から立ち上げる）
    let base = Infinity; for (const [x, z] of ring) base = Math.min(base, roadH(x, z));
    base -= 0.3;
    bld.push({ t, h: Math.round(h * 10), b: Math.round(base * 10), p: ring.map(([x, z]) => [Math.round(x * 10), Math.round(z * 10)]) });
  }
}
const arr = [];
for (const b of bld) { arr.push(b.t, b.h, b.b, b.p.length); for (const [x, z] of b.p) arr.push(x, z); }
const buf = Buffer.from(Int32Array.from(arr).buffer);

// ---- 地形：格子 G（uint16）と海のビット列 ----
let tmin = Infinity, tmax = -Infinity; for (const v of G) { tmin = Math.min(tmin, v); tmax = Math.max(tmax, v); }
const tscale = (tmax - tmin) / 65535 || 1;
const tbuf = Buffer.alloc(G.length * 2); G.forEach((v, k) => tbuf.writeUInt16LE(Math.round((v - tmin) / tscale), k * 2));
const wbuf = Buffer.alloc(Math.ceil(G.length / 8)); GW.forEach((w, k) => { if (w) wbuf[k >> 3] |= 1 << (k & 7); });
Object.assign(T, { min: tmin, scale: tscale, data: tbuf.toString('base64'), wet: wbuf.toString('base64') });

// ---- 海岸線・桟橋・川の水涯線（描画用）----
const simpL = (L) => simplify(L.map(([x, z]) => [x, z]), 0.8).map(([x, z]) => [r1(x), r1(z)]);
const coast = joinRings(coastSegs).map(simpL).filter((P) => P.length >= 2);
const piers = joinRings(pierSegs).map(simpL).filter((P) => P.length >= 2);
const rivers = joinRings(riverSegs).map(simpL).filter((P) => P.length >= 2);
// ---- 首都高（描画用。新環状の車線は別に描くので、それ以外：B湾岸線の本牧JCT より南・狩場線など）----
const expressway = hwyLines.filter((L) => L.P.some(([x, z]) => inBox(x, z, 200)) && L.w === '19.5m以上').map((L) => L.P.map(([x, z]) => [r1(x), r1(z), r1(Math.max(roadH(x, z), 2) + 14)]));

// 行きと帰りで同じ道を通るコース：中央の仕切りで車線を分ける（山下ふ頭へ渡る道。奥の周回は逆向きに回る。tools/yokohama/split_lanes.mjs）
const courseBlocks = { ...(COURSE_SRC.blocks || {}) };
for (const id of ['yamashita']) if (courses[id]) { const r = splitCourse(courses[id]); courses[id] = r.P; courseBlocks[id] = [...(courseBlocks[id] || []), ...r.blocks]; }

const out = {
  source: '国土地理院 ベクトルタイル（道路中心線・基盤地図情報 道路縁・道路構成線・建築物の外周線・鉄道中心線・海岸線・桟橋）と標高タイル（DEM5A）を加工して作成',
  origin: CFG.origin, box: [X0, Z0, X1, Z1], boxes: BOXES,
  courses, courseBlocks, roads, junctions, medians, rails, coast, piers, rivers, expressway, terrain: T,
  buildings: { count: bld.length, data: buf.toString('base64') },
};
fs.writeFileSync(outFile, `// 自動生成（tools/yokohama_data.mjs）。${out.source}\n// courses: { id: [[x, z, 路面の半幅, 高さ], ...] }（2m間隔・順走の向き）/ courseBlocks: { id: [[ax, az, bx, bz, 半幅, 名前], ...] }（コースの中のバリケード）/ roads: [{ w: 幅員区分, lv: 階層, link, p: [[x, z, 車道の半幅, 歩道の幅, 路面の高さ, 歩道の有無(1=左 2=右), 橋の高さ（地面から）], ...] }]（3m間隔）/ junctions: [x, z, 半径, 高さ] / medians: [[x, z, y], ...] / terrain: 10m格子（uint16、min + v*scale）/ buildings: Int32（dm）[種別, 高さ, 地盤, 点数, x0, z0, ...] の base64\nexport default ${JSON.stringify(out)};\n`);
console.log('roads', roads.length, 'junctions', junctions.length, 'medians', medians.length, 'rails', rails.length, 'buildings', bld.length, '(dropped near road', dropRoad + ')', (buf.length / 1024).toFixed(0) + 'KB', 'terrain', T.nx + 'x' + T.nz, 'coast', coast.length, 'piers', piers.length, 'expressway', expressway.length);
console.log('size', (fs.statSync(outFile).size / 1048576).toFixed(2), 'MB');
