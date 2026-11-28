// 尼崎タウン（JR尼崎駅北口〜潮江〜上坂部・塚口・次屋）のデータを作る
// usage: node tools/amagasaki_data.mjs <dataDir> tools/amagasaki/courses.json src/data/amagasaki.js
//   dataDir/rdcl16/*.geojson : 国土地理院 ベクトルタイル「道路中心線」(experimental_rdcl z16)
//   dataDir/fgd18/*.geojson  : 国土地理院 ベクトルタイル「基盤地図情報」(experimental_fgd z18：建築物の外周線 BldL・鉄道中心線 RailCL)
// 座標は x：東 / z：南 [m]、原点は北緯34.74°・東経135.43°。標高は平坦（尼崎の市街地は海抜0〜5m）として 0
// コースの中心線（courses.json）は Googleマップのスクリーンショットのコース線を道路中心線に位置合わせしてたどったもの（tools/amagasaki/*.py）
import fs from 'fs';
import path from 'path';

const [dataDir, courseFile, outFile] = process.argv.slice(2);
const SRC = JSON.parse(fs.readFileSync(courseFile, 'utf8'));
const [LAT0, LON0] = SRC.origin;
const KX = Math.cos((LAT0 * Math.PI) / 180) * 111320, KZ = 110574;
const toXZ = ([lo, la]) => [(lo - LON0) * KX, -(la - LAT0) * KZ];
const r1 = (v) => Math.round(v * 10) / 10;

// ---- 道路中心線 ----
const HW = { '3m未満': 2.2, '3m-5.5m未満': 3.6, '5.5m-13m未満': 4.8, '13m-19.5m未満': 7.0, '19.5m以上': 9.0, '不明': 3.6 }; // ゲームの路面の半幅[m]
const rdLines = [], hwyLines = [];
for (const f of fs.readdirSync(path.join(dataDir, 'rdcl16'))) {
  for (const ft of JSON.parse(fs.readFileSync(path.join(dataDir, 'rdcl16', f))).features) {
    const p = ft.properties, g = ft.geometry;
    const ls = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
    for (const l of ls) {
      const P = l.map(toXZ);
      if (p.rdCtg === '高速自動車国道等') hwyLines.push({ P, lv: p.lvOrder || 0, w: p.rnkWidth });
      else rdLines.push({ P, hw: HW[p.rnkWidth] ?? 3.6, w: p.rnkWidth, lv: p.lvOrder || 0 });
    }
  }
}
// 近い道路中心線（格子）
const G = 25, grid = new Map();
const gk = (x, z) => Math.floor(x / G) * 7919 + Math.floor(z / G);
rdLines.forEach((L, li) => { for (let i = 0; i < L.P.length - 1; i++) { const [ax, az] = L.P[i], [bx, bz] = L.P[i + 1]; const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / G)); for (let k = 0; k <= n; k++) { const x = ax + ((bx - ax) * k) / n, z = az + ((bz - az) * k) / n, key = gk(x, z); (grid.get(key) || grid.set(key, []).get(key)).push([li, i]); } } });
function nearestRoad(x, z) {
  let bd = 1e9, best = null; const gx = Math.floor(x / G), gz = Math.floor(z / G), seen = new Set();
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [li, i] of grid.get((gx + a) * 7919 + gz + b) || []) {
    const k = li * 100000 + i; if (seen.has(k)) continue; seen.add(k);
    const [ax, az] = rdLines[li].P[i], [bx, bz] = rdLines[li].P[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < bd) { bd = d; best = rdLines[li]; }
  }
  return { d: bd, road: best };
}

// ---- コース：中心線と路面の半幅（近くの道路中心線の幅員区分から。交差点で横の道を拾わないよう前後の中央値）----
const courses = {};
let X0 = 1e9, X1 = -1e9, Z0 = 1e9, Z1 = -1e9;
for (const [id, P] of Object.entries(SRC.courses)) {
  const N = P.length;
  const raw = P.map(([x, z]) => { const q = nearestRoad(x, z); return q.d < 9 && q.road ? q.road.hw : 3.6; });
  const hw = raw.map((_, i) => { const w = []; for (let k = -12; k <= 12; k++) w.push(raw[(i + k + N) % N]); w.sort((a, b) => a - b); return w[12]; });
  // なめらかに（急に細くならないよう、広い方へ寄せる）
  const hs = hw.map((_, i) => { let s = 0; for (let k = -8; k <= 8; k++) s += hw[(i + k + N) % N]; return Math.max(3.6, s / 17); });
  // 小さな曲がり角（半径 12m 未満）は曲がれるよう幅を広げる（実際の交差点の角の隅切り・歩道の分）
  const R = P.map((_, i) => { const a = P[(i - 5 + N) % N], b = P[i], c = P[(i + 5) % N]; const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]; const ang = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)); return ang > 1e-3 ? 10 / ang : 1e9; });
  const boost = R.map((r) => (r < 12 ? Math.min(3.2, (12 - r) * 0.35) : 0));
  const hb = hs.map((h, i) => { let b = 0; for (let k = -10; k <= 10; k++) b = Math.max(b, boost[(i + k + N) % N] * (1 - Math.abs(k) / 11)); return h + b; });
  courses[id] = P.map(([x, z], i) => [r1(x), r1(z), r1(hb[i])]);
  for (const [x, z] of P) { X0 = Math.min(X0, x); X1 = Math.max(X1, x); Z0 = Math.min(Z0, z); Z1 = Math.max(Z1, z); }
}
// 範囲：コースの外側 250m
const M = 250; X0 -= M; X1 += M; Z0 -= M; Z1 += M;
const inBox = (x, z, m = 0) => x >= X0 - m && x <= X1 + m && z >= Z0 - m && z <= Z1 + m;

// ---- フリーランの道路網：幅員 5.5m 以上の道路（細い生活道路は除く。コースの道は courses で走れる）----
const roads = [];
for (const L of rdLines) {
  if (!(L.hw >= 4.8)) continue;
  const P = L.P.filter(([x, z]) => inBox(x, z, 40));
  if (P.length < 2) continue;
  roads.push({ hw: L.hw, p: P.map(([x, z]) => [r1(x), r1(z)]) });
}
// ---- 名神高速（高架）----
const expressway = hwyLines.filter((L) => L.P.some(([x, z]) => inBox(x, z, 300))).map((L) => L.P.map(([x, z]) => [r1(x), r1(z)]));

// ---- 鉄道・建物（基盤地図情報）----
const rails = [];
const byFid = new Map();
for (const f of fs.readdirSync(path.join(dataDir, 'fgd18'))) {
  let j; try { j = JSON.parse(fs.readFileSync(path.join(dataDir, 'fgd18', f))); } catch { continue; }
  for (const ft of j.features) {
    const p = ft.properties, g = ft.geometry;
    const ls = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
    if (p.class === 'RailCL' && p.type === '普通鉄道') for (const l of ls) { const P = l.map(toXZ); if (P.some(([x, z]) => inBox(x, z, 300))) rails.push(P.map(([x, z]) => [r1(x), r1(z)])); }
    if (p.class !== 'BldL') continue;
    let e = byFid.get(p.fid); if (!e) byFid.set(p.fid, (e = { type: p.type, segs: [], seen: new Set() }));
    for (const l of ls) { const key = JSON.stringify(l); if (e.seen.has(key)) continue; e.seen.add(key); e.segs.push(l.map(toXZ)); }
  }
}
const close = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.05;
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
function simplify(P, eps) {
  if (P.length < 4) return P;
  const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st = [[0, P.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; const [ax, az] = P[a], [bx, bz] = P[b], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1; for (let i = a + 1; i < b; i++) { const d = Math.abs((P[i][0] - ax) * dz - (P[i][1] - az) * dx) / l; if (d > md) { md = d; mi = i; } } if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return P.filter((_, i) => keep[i]);
}
const area = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
// 道路の空間（建物を置かない）：コースは路面＋壁の外 1.2m、道路網は路面＋歩道 1.0m
const CG = 10, cgrid = new Map();
const addC = (x, z, r) => { const k = Math.floor(x / CG) * 7919 + Math.floor(z / CG); (cgrid.get(k) || cgrid.set(k, []).get(k)).push([x, z, r]); };
for (const P of Object.values(courses)) for (const [x, z, hw] of P) addC(x, z, hw + 0.75 + 1.2);
for (const R of roads) for (let i = 0; i < R.p.length - 1; i++) { const [ax, az] = R.p[i], [bx, bz] = R.p[i + 1]; const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 2)); for (let k = 0; k <= n; k++) addC(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, R.hw + 1.0); }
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
const TYPE = { 普通建物: 0, 堅ろう建物: 1, 普通無壁舎: 2 };
const bld = []; let dropRoad = 0;
for (const [fid, e] of byFid) {
  for (let ring of joinRings(e.segs)) {
    const gap = Math.hypot(ring[0][0] - ring[ring.length - 1][0], ring[0][1] - ring[ring.length - 1][1]);
    if (gap > 12) continue;
    if (gap < 0.05) ring = ring.slice(0, -1);
    let fi = 0, fd = -1; ring.forEach((q, i) => { const d = Math.hypot(q[0] - ring[0][0], q[1] - ring[0][1]); if (d > fd) { fd = d; fi = i; } });
    ring = [...simplify(ring.slice(0, fi + 1), 0.5).slice(0, -1), ...simplify([...ring.slice(fi), ring[0]], 0.5).slice(0, -1)];
    if (ring.length < 3) continue;
    let A = area(ring); if (Math.abs(A) < 12) continue; if (A < 0) { ring.reverse(); A = -A; }
    const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length, cz = ring.reduce((s, p) => s + p[1], 0) / ring.length;
    if (!inBox(cx, cz)) continue;
    if (hitsRoad(ring)) { dropRoad++; continue; }
    const t = TYPE[e.type] ?? 0, r = hash(fid);
    // 高さ（推定）：尼崎の北部は低層の住宅・工場が中心。堅ろう建物は面積で、駅前は高め
    let h;
    if (t === 2) h = 3 + r * 2.5;
    else if (t === 0) h = 5.5 + r * 4.5;
    else if (A < 150) h = 8 + r * 8;
    else if (A < 600) h = 10 + r * 16;
    else if (A < 2500) h = 12 + r * 22;
    else h = 14 + r * 26;
    bld.push({ t, h: Math.round(h * 10), A, p: ring.map(([x, z]) => [Math.round(x * 10), Math.round(z * 10)]) });
  }
}
const arr = [];
for (const b of bld) { arr.push(b.t, b.h, b.p.length); for (const [x, z] of b.p) arr.push(x, z); }
const buf = Buffer.from(Int32Array.from(arr).buffer);
const out = {
  source: '国土地理院 ベクトルタイル（道路中心線・基盤地図情報 建築物の外周線・鉄道中心線）を加工して作成。コースの線形は Googleマップのスクリーンショットから',
  origin: SRC.origin, box: [r1(X0), r1(Z0), r1(X1), r1(Z1)],
  courses, roads, expressway, rails, landmarks: SRC.landmarks,
  buildings: { count: bld.length, data: buf.toString('base64') },
};
fs.writeFileSync(outFile, `// 自動生成（tools/amagasaki_data.mjs）。${out.source}\n// courses: { id: [[x, z, 路面の半幅], ...] }（2m間隔・順走の向き）/ roads: [{ hw, p: [[x, z], ...] }] / buildings: Int32（dm）[種別, 高さ, 点数, x0, z0, ...] の base64\nexport default ${JSON.stringify(out)};\n`);
console.log('courses', Object.entries(courses).map(([k, P]) => `${k}:${P.length}pts hw ${Math.min(...P.map((p) => p[2]))}-${Math.max(...P.map((p) => p[2]))}`).join(' '));
console.log('roads', roads.length, 'expressway', expressway.length, 'rails', rails.length, 'buildings', bld.length, '(dropped near road', dropRoad + ')', (buf.length / 1024).toFixed(0) + 'KB', 'box', out.box.join(','));
