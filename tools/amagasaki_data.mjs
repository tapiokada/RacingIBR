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
      else rdLines.push({ P, hw: HW[p.rnkWidth] ?? 3.6, w: p.rnkWidth, lv: p.lvOrder || 0, type: p.type });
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
// 実測の道路網の上で作り直したコース（道幅は道路網の実測の車道＋路肩から。下の「コースの道幅（実測）」で計算）
const MEASURED_COURSES = new Set(['shioe_short', 'shioe_long', 'sakabe']);
for (const [id, P] of Object.entries(SRC.courses)) {
  if (MEASURED_COURSES.has(id)) continue;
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
// 範囲：JR尼崎駅北口〜潮江〜上坂部・塚口・次屋（最初のコース一式の外側 250m で決めた範囲に固定）
[X0, Z0, X1, Z1] = [-977, -1416.5, 1298.4, 1087.1];
const inBox = (x, z, m = 0) => x >= X0 - m && x <= X1 + m && z >= Z0 - m && z <= Z1 + m;

// ---- 基盤地図情報（縮尺 1/2500 の実測）の道路縁・歩道・分離帯 ----
const EG = 5, egrid = new Map(); // 線分の格子
const edgeSegs = []; // [ax, az, bx, bz, kind]  kind 0=道路縁 1=歩道（車道との境）2=分離帯
const medianLines = [];
for (const f of fs.readdirSync(path.join(dataDir, 'fgd18'))) {
  let j; try { j = JSON.parse(fs.readFileSync(path.join(dataDir, 'fgd18', f))); } catch { continue; }
  for (const ft of j.features) {
    const p = ft.properties, g = ft.geometry;
    const kind = p.class === 'RdEdg' ? 0 : p.class === 'RdCompt' && p.type === '歩道' ? 1 : p.class === 'RdCompt' && p.type === '分離帯' ? 2 : p.class === 'BldL' ? 3 : p.class === 'RailCL' ? 4 : -1;
    if (kind < 0) continue;
    const ls = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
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
// 点 (x,z) から向き (dx,dz) へ maxD まで進む光線が最初に当たる線（kinds の種類だけ）までの距離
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
// 前後 ±win の有効な値の下側の分位（交差点では横の道へ光線が抜けて大きい値になるので、小さい側を採る）
const robust = (A, win, q) => A.map((_, i) => {
  const w = []; for (let k = -win; k <= win; k++) { const v = A[i + k]; if (v != null) w.push(v); }
  if (w.length < 2) return null; w.sort((a, b) => a - b); return w[Math.min(w.length - 1, Math.floor(w.length * q))];
});
const HWMAX = { '3m未満': 3.5, '3m-5.5m未満': 4.5, '不明': 4.5, '5.5m-13m未満': 7.5, '13m-19.5m未満': 10.5, '19.5m以上': 16 };
// 追加で走れるようにする狭い道（幅員 5.5m 未満）：tools/amagasaki/extra_roads.json の { roads: [{ name, pts: [[緯度, 経度], ...] }] }
// 折れ線から 8m 以内にある道路中心線を入れる
const extraFile = path.join(path.dirname(courseFile), 'extra_roads.json');
const EXTRA = fs.existsSync(extraFile) ? JSON.parse(fs.readFileSync(extraFile, 'utf8')).roads || [] : [];
const extraLines = EXTRA.map((e) => e.pts.map(([la, lo]) => toXZ([lo, la])));
const nearExtra = (x, z) => extraLines.some((P) => P.some((q, i) => i < P.length - 1 && (() => { const [ax, az] = q, [bx, bz] = P[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); return Math.hypot(x - ax - dx * t, z - az - dz * t) < 8; })()));

// ---- フリーランの道路網：幅員 5.5m 以上の道路。中心と幅は基盤地図情報の道路縁・歩道の線から実測 ----
const inArea = (L) => L.P.every(([x, z]) => inBox(x, z, 40));
const inc = new Set(rdLines.filter((L) => (L.hw >= 4.8 || (extraLines.length && L.P.every(([x, z]) => nearExtra(x, z)))) && L.P.some(([x, z]) => inBox(x, z, 40))));
// ---- 行き止まりの解消：幅員 5.5m 以上の道路の端がどこにもつながっていない所は、細い道（幅員 5.5m 未満）を最短でたどって道路網につなぐ ----
{
  const nk = ([x, z]) => Math.round(x * 2) + ',' + Math.round(z * 2);
  const byNode = new Map();
  rdLines.forEach((L, li) => { for (const e of [L.P[0], L.P.at(-1)]) { const k = nk(e); (byNode.get(k) || byNode.set(k, []).get(k)).push(li); } });
  // 道の途中に接する所も「つながっている」とみなすための、含まれる道路の点の格子
  const IG = 10, igrid = new Map();
  const addInc = (L) => { for (const q of resample(L.P, 2)) { const k = Math.floor(q[0] / IG) * 7919 + Math.floor(q[1] / IG); (igrid.get(k) || igrid.set(k, []).get(k)).push([q[0], q[1], L]); } };
  for (const L of inc) addInc(L);
  const touchesInc = (x, z, self) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [qx, qz, L] of igrid.get((Math.floor(x / IG) + a) * 7919 + Math.floor(z / IG) + b) || []) if (L !== self && Math.hypot(qx - x, qz - z) < 3) return true; return false; };
  const deadEnds = [];
  for (const L of inc) for (const e of [L.P[0], L.P.at(-1)]) if (inBox(e[0], e[1], 0) && !touchesInc(e[0], e[1], L)) deadEnds.push([e, L]);
  let linked = 0, linkLen = 0;
  const unresolved = [];
  for (const [e, L0] of deadEnds) {
    if (touchesInc(e[0], e[1], L0)) continue; // 先に足した道でつながった
    // ダイクストラ（ノード＝道路中心線の端）。通れるのは含まれていない一般道（庭園路は割高）、エリア内のみ、600m まで
    const dist = new Map([[nk(e), 0]]), prev = new Map(), pos = new Map([[nk(e), e]]);
    const pq = [[0, nk(e)]]; let goal = null;
    // 端から 4m 以内にある細い道の端も出発点に（タイルの切れ目などで座標がわずかにずれている）
    for (const L of rdLines) { if (inc.has(L) || !inArea(L)) continue; for (const q of [L.P[0], L.P.at(-1)]) { const d0 = Math.hypot(q[0] - e[0], q[1] - e[1]); if (d0 < 4 && d0 > 0) { const k = nk(q); if (d0 < (dist.get(k) ?? Infinity)) { dist.set(k, d0); pos.set(k, q); pq.push([d0, k]); } } } }
    while (pq.length) {
      pq.sort((a, b) => b[0] - a[0]); const [d, k] = pq.pop();
      if (d > dist.get(k) || d > 600) continue;
      const p = pos.get(k);
      if (prev.has(k) && touchesInc(p[0], p[1], null)) { goal = k; break; }
      for (const li of byNode.get(k) || []) {
        const L = rdLines[li]; if (inc.has(L) || !inArea(L)) continue;
        const other = nk(L.P[0]) === k ? L.P.at(-1) : L.P[0], ok = nk(other);
        let len = 0; for (let i = 0; i < L.P.length - 1; i++) len += Math.hypot(L.P[i + 1][0] - L.P[i][0], L.P[i + 1][1] - L.P[i][1]);
        const nd = d + len * (L.type === '庭園路' ? 2.5 : 1);
        if (nd < (dist.get(ok) ?? Infinity)) { dist.set(ok, nd); prev.set(ok, [k, li]); pos.set(ok, other); pq.push([nd, ok]); }
      }
    }
    if (!goal) { unresolved.push(e); continue; }
    for (let k = goal; prev.has(k); k = prev.get(k)[0]) { const L = rdLines[prev.get(k)[1]]; if (!inc.has(L)) { inc.add(L); addInc(L); L.link = true; linked++; let len = 0; for (let i = 0; i < L.P.length - 1; i++) len += Math.hypot(L.P[i + 1][0] - L.P[i][0], L.P[i + 1][1] - L.P[i][1]); linkLen += len; } }
  }
  // 細い道でもつながらない行き止まり（道路中心線が敷地の手前で終わっている所など）：80m 以内の別の道路へ、
  // 建物・線路を横切らない直線の連絡路（幅 約5m）でつなぐ。それもできなければ転回できる丸い路面（junctions に入れる）
  const segHit = (ax, az, bx, bz, kinds) => {
    const L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L;
    const nx = -dz * 2.4, nz = dx * 2.4; // 幅 約5m の帯の中心と両端の3本
    for (const [ox, oz] of [[0, 0], [nx, nz], [-nx, -nz]]) { const d = rayHit(ax + ox, az + oz, dx, dz, L, kinds); if (d != null && d < L - 1) return true; }
    return false;
  };
  globalThis.AMA_CONNECTORS = []; globalThis.AMA_TURNS = [];
  for (const e of unresolved) {
    if (touchesInc(e[0], e[1], null) && false) continue;
    let best = null;
    for (const L of inc) {
      if (L.P.some((q) => Math.hypot(q[0] - e[0], q[1] - e[1]) < 1)) continue; // 自分の道
      for (const q of resample(L.P, 3)) { const d = Math.hypot(q[0] - e[0], q[1] - e[1]); if (d > 6 && d < 80 && (!best || d < best.d)) { if (!segHit(e[0], e[1], q[0], q[1], [3, 4])) best = { d, q }; } }
    }
    if (best) { AMA_CONNECTORS.push([e, best.q]); linkLen += best.d; }
    else AMA_TURNS.push(e);
  }
  console.log('connectors', AMA_CONNECTORS.length, 'turnarounds', AMA_TURNS.length);
  console.log('dead ends', deadEnds.length, '→ linked with', linked, 'narrow roads', Math.round(linkLen) + 'm', 'unresolved', unresolved.length, JSON.stringify(unresolved.map((e) => e.map(Math.round))));
}
const roads = [];
let measured = 0, total = 0;
for (const L of rdLines) {
  if (!inc.has(L)) continue;
  const P0 = L.P.filter(([x, z]) => inBox(x, z, 40));
  if (P0.length < 2) continue;
  const P = resample(P0, 3), n = P.length;
  const maxD = (HWMAX[L.w] || 4.5) + 6;
  const dL = [], dR = [], oL = [], oR = [], wL = [], wR = [];
  for (let i = 0; i < n; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, nx = -tz, nz = tx; // 右手方向 = (−tz, tx)
    const [x, z] = P[i];
    dR.push(rayHit(x, z, nx, nz, maxD, [0, 1])); dL.push(rayHit(x, z, -nx, -nz, maxD, [0, 1]));
    oR.push(rayHit(x, z, nx, nz, maxD + 6, [0])); oL.push(rayHit(x, z, -nx, -nz, maxD + 6, [0]));
    // 歩道があるか：車道の端が「歩道（車道との境）」の線
    const sR = rayHit(x, z, nx, nz, maxD, [1]), sL = rayHit(x, z, -nx, -nz, maxD, [1]);
    wR.push(sR != null && dR.at(-1) != null && Math.abs(sR - dR.at(-1)) < 0.3 ? 1 : 0); wL.push(sL != null && dL.at(-1) != null && Math.abs(sL - dL.at(-1)) < 0.3 ? 1 : 0);
  }
  // 歩道の有無は前後 ±15m の多数決
  const vote = (A) => A.map((_, i) => { let s = 0, c = 0; for (let k = -5; k <= 5; k++) { if (A[i + k] == null) continue; s += A[i + k]; c++; } return s / c >= 0.5 ? 1 : 0; });
  const SWL = vote(wL), SWR = vote(wR);
  const sL = robust(dL, 6, 0.3), sR = robust(dR, 6, 0.3), qL = robust(oL, 6, 0.3), qR = robust(oR, 6, 0.3);
  const lenS = (i) => i * 3, Ltot = (n - 1) * 3;
  const pts = [], OFF = [], HWS = [];
  for (let i = 0; i < n; i++) {
    total++;
    let l = sL[i], r = sR[i];
    if (l == null || r == null || l + r < (L.hw >= 4.8 ? 4.5 : 3.0) || l + r > 2 * (HWMAX[L.w] || 4.5)) { l = r = L.hw; } else measured++;
    OFF.push((r - l) / 2); HWS.push((l + r) / 2);
  }
  // 前後 ±12m の三角窓でなめらかに（区画線が波打たないよう）
  const smooth = (A) => A.map((_, i) => { let s = 0, w = 0; for (let k = -4; k <= 4; k++) { const j = i + k; if (j < 0 || j >= n) continue; const wt = 5 - Math.abs(k); s += A[j] * wt; w += wt; } return s / w; });
  const OFFs = smooth(OFF), HWs = smooth(HWS);
  for (let i = 0; i < n; i++) {
    const l = HWs[i] - OFFs[i], r = HWs[i] + OFFs[i];
    let off = OFFs[i], hw = HWs[i];
    // 道路の両端（交差点のノード）では元の中心線に戻して、隣の道路とつながったままにする（ずれた分は幅で覆う）
    const taper = Math.min(1, lenS(i) / 8, (Ltot - lenS(i)) / 8);
    const offT = off * taper; hw += Math.abs(off - offT);
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], ll = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / ll, nz = (b[0] - a[0]) / ll;
    // 歩道：道路縁（外側）までの幅。なければ車道の外 2m
    const wl = qL[i] != null && qL[i] > l ? qL[i] - l : 2, wr = qR[i] != null && qR[i] > r ? qR[i] - r : 2;
    pts.push([r1(P[i][0] + nx * offT), r1(P[i][1] + nz * offT), r1(Math.max(L.hw >= 4.8 ? 2.6 : 2.2, hw)), r1(Math.min(6, (wl + wr) / 2))]);
  }
  roads.push({ w: L.w, lv: L.lv, link: !!L.link, p: pts, sw: pts.map((_, i) => SWL[i] | (SWR[i] << 1)) });
}
// 道路中心線のデータがない所に新しく補う道（extra_roads.json の newRoads：幅 6m・両側に歩道とガードレール）
const NEWROADS = fs.existsSync(extraFile) ? JSON.parse(fs.readFileSync(extraFile, 'utf8')).newRoads || [] : [];
for (const N of NEWROADS) {
  const P = resample(N.pts.map(([la, lo]) => toXZ([lo, la])), 3);
  if (P.length < 2) continue;
  roads.push({ w: '新設', lv: 0, link: true, p: P.map(([x, z]) => [r1(x), r1(z), 3.0, 2.0]), sw: P.map(() => 3) });
}
console.log('new roads', NEWROADS.length, NEWROADS.map((N) => N.pts.length).join('/'));
// 直線の連絡路（幅 約5m・歩道なし）
for (const [a, b] of globalThis.AMA_CONNECTORS) {
  const P = resample([a, b], 3);
  roads.push({ w: '連絡路', lv: 0, link: true, p: P.map(([x, z]) => [r1(x), r1(z), 2.5, 0.5]), sw: P.map(() => 0) });
}
// ---- 立体交差（道路中心線の階層 lvOrder=1：鉄道をまたぐ跨線橋）：端から勾配 6% で上がり、最高 7.5m ----
const OVER_H = 7.5, OVER_G = 0.06;
const OVER_L = (1.5 * OVER_H) / OVER_G; // なめらかな坂（smoothstep）の長さ：最大勾配が 6% になる
for (const R of roads) { R.p.forEach((q, i) => q.push(0, R.sw[i])); delete R.sw; }
{
  const up = roads.filter((R) => R.lv >= 1);
  // 跨線橋の点のグラフ（同じ道の隣どうし＋別の跨線橋の端どうし）
  const nodes = []; up.forEach((R) => R.p.forEach((q, i) => nodes.push({ R, i, q })));
  const key = (n) => n.R.p.indexOf(n.q);
  const adj = nodes.map(() => []);
  const idx = new Map(nodes.map((n, k) => [n.q, k]));
  for (const R of up) for (let i = 0; i < R.p.length - 1; i++) { const a = idx.get(R.p[i]), b = idx.get(R.p[i + 1]); const d = Math.hypot(R.p[i][0] - R.p[i + 1][0], R.p[i][1] - R.p[i + 1][1]); adj[a].push([b, d]); adj[b].push([a, d]); }
  const endsUp = nodes.filter((n) => n.i === 0 || n.i === n.R.p.length - 1);
  for (const a of endsUp) for (const b of endsUp) if (a !== b && Math.hypot(a.q[0] - b.q[0], a.q[1] - b.q[1]) < 2) adj[idx.get(a.q)].push([idx.get(b.q), 0]);
  // 端（ほかの跨線橋の端とつながっていない端）＝地上の道路とつながる所
  const terminals = endsUp.filter((a) => !endsUp.some((b) => b !== a && Math.hypot(a.q[0] - b.q[0], a.q[1] - b.q[1]) < 2));
  const dist = new Float64Array(nodes.length).fill(Infinity);
  const queue = terminals.map((n) => idx.get(n.q)); for (const k of queue) dist[k] = 0;
  while (queue.length) { queue.sort((a, b) => dist[b] - dist[a]); const k = queue.pop(); for (const [j, d] of adj[k]) if (dist[k] + d < dist[j]) { dist[j] = dist[k] + d; queue.push(j); } }
  // 端からの距離 d に対して y = H·smoothstep(d / L)：上り始めと頂上で勾配が 0 から連続して変わる（縦断曲線）。
  // 短い橋で両側の坂が頂上でぶつかる所の折れ目も、まわり 20m のガウス平均でならす
  const ss = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const base = nodes.map((n, k) => OVER_H * ss((isFinite(dist[k]) ? dist[k] : 0) / OVER_L));
  nodes.forEach((n, k) => {
    if (!(dist[k] > 1)) { n.q[4] = 0; return; }
    let s = 0, w = 0;
    nodes.forEach((m, j) => { const d = Math.hypot(m.q[0] - n.q[0], m.q[1] - n.q[1]); if (d < 45) { const wt = Math.exp(-((d / 20) ** 2)); s += base[j] * wt; w += wt; } });
    n.q[4] = Math.round((s / w) * Math.min(1, dist[k] / 6) * 100) / 100;
  });
  console.log('overpass points', nodes.length, 'terminals', terminals.length, 'max y', Math.max(...nodes.map((n) => n.q[4])));
}
// 交差点：3本以上の道路の端が集まる点（または道の途中に別の道の端が接する点）に、隅切りの分の丸い路面
const ends = [];
roads.forEach((R, ri) => { for (const q of [R.p[0], R.p.at(-1)]) ends.push({ x: q[0], z: q[1], hw: q[2], ri }); });
const junctions = [];
for (const e of ends) {
  let deg = 0, hwMax = e.hw;
  roads.forEach((R, ri) => {
    if (ri === e.ri) return;
    for (const q of R.p) if (Math.hypot(q[0] - e.x, q[1] - e.z) < Math.max(2.5, q[2] * 0.6)) { deg++; hwMax = Math.max(hwMax, q[2]); break; }
  });
  if (deg >= 1 && !junctions.some((j) => Math.hypot(j[0] - e.x, j[1] - e.z) < 3)) junctions.push([r1(e.x), r1(e.z), r1(Math.min(hwMax + 3, 14))]);
}
for (const e of globalThis.AMA_TURNS) junctions.push([r1(e[0]), r1(e[1]), 9]);
// ---- コースの道幅（実測）：近くの道路網の点（地上）の車道の半幅＋路肩 0.6m＋中心のずれ。前後の中央値でならし、小さな曲がり角は広げる ----
for (const id of MEASURED_COURSES) {
  let P = SRC.courses[id]; if (!P) continue;
  const N = P.length;
  // 交差点で折れ曲がる角を丸める（前後 ±6m の移動平均を3回。曲がり角が半径数mの弧になり、直線は変わらない）
  for (let it = 0; it < 3; it++) P = P.map((_, i) => { let sx = 0, sz = 0; for (let k = -3; k <= 3; k++) { const q = P[(i + k + N) % N]; sx += q[0]; sz += q[1]; } return [sx / 7, sz / 7]; });
  const RG = 10, rgrid = new Map();
  for (const R of roads) for (const q of R.p) { if (q[4] > 0.05) continue; const k = Math.floor(q[0] / RG) * 7919 + Math.floor(q[1] / RG); (rgrid.get(k) || rgrid.set(k, []).get(k)).push(q); }
  const raw = P.map(([x, z]) => { let b = null, bd = 1e9; for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const q of rgrid.get((Math.floor(x / RG) + a) * 7919 + Math.floor(z / RG) + c) || []) { const d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; b = q; } } return b && bd < 8 ? b[2] + 0.6 + bd * 0.8 : 3.6; });
  const med = raw.map((_, i) => { const w = []; for (let k = -6; k <= 6; k++) w.push(raw[(i + k + N) % N]); w.sort((a, b) => a - b); return w[6]; });
  const hs = med.map((_, i) => { let s = 0; for (let k = -4; k <= 4; k++) s += med[(i + k + N) % N]; return Math.max(3.2, s / 9); });
  const Rr = P.map((_, i) => { const a = P[(i - 5 + N) % N], b = P[i], c = P[(i + 5) % N]; const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]; const ang = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)); return ang > 1e-3 ? 10 / ang : 1e9; });
  const boost = Rr.map((r) => (r < 12 ? Math.min(3.0, (12 - r) * 0.35) : 0));
  const hb = hs.map((h, i) => { let b = 0; for (let k = -8; k <= 8; k++) b = Math.max(b, boost[(i + k + N) % N] * (1 - Math.abs(k) / 9)); return h + b; });
  // 路面の高さ（跨線橋）：近くの道路網の点の高さ。前後の中央値でならす
  const RY = 6, ygrid = new Map();
  for (const R of roads) for (const q of R.p) { const k = Math.floor(q[0] / RY) * 7919 + Math.floor(q[1] / RY); (ygrid.get(k) || ygrid.set(k, []).get(k)).push(q); }
  const yRaw = P.map(([x, z]) => { let b = null, bd = 1e9; for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) for (const q of ygrid.get((Math.floor(x / RY) + a) * 7919 + Math.floor(z / RY) + c) || []) { const d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; b = q; } } return b && bd < 6 ? b[4] : 0; });
  const yMed = yRaw.map((_, i) => { const w = []; for (let k = -3; k <= 3; k++) w.push(yRaw[(i + k + N) % N]); w.sort((a, b) => a - b); return w[3]; });
  const yS = yMed.map((_, i) => { let s = 0; for (let k = -3; k <= 3; k++) s += yMed[(i + k + N) % N]; return s / 7; });
  courses[id] = P.map(([x, z], i) => (yS[i] > 0.02 ? [r1(x), r1(z), r1(hb[i]), Math.round(yS[i] * 100) / 100] : [r1(x), r1(z), r1(hb[i])]));
}
// 分離帯：名神高速（高架）の下のものと、道路網から離れたものは除き、ひと続きの線にまとめる
const nearHwy = (x, z) => hwyLines.some((L) => L.P.some((q, i) => i < L.P.length - 1 && (() => { const [ax, az] = q, [bx, bz] = L.P[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); return Math.hypot(x - ax - dx * t, z - az - dz * t) < 18; })()));
const onRoad = (x, z) => roads.some((R) => R.p.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + 1.5));
const medians = joinRings(medianLines.map((P) => P.map(([x, z]) => [x, z]))).filter((P) => { const m = P[Math.floor(P.length / 2)]; return !nearHwy(m[0], m[1]) && onRoad(m[0], m[1]); });
console.log('measured width at', measured, '/', total, 'points (' + ((measured / total) * 100).toFixed(0) + '%)');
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
function simplify(P, eps) {
  if (P.length < 4) return P;
  const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1; const st = [[0, P.length - 1]];
  while (st.length) { const [a, b] = st.pop(); let md = 0, mi = -1; const [ax, az] = P[a], [bx, bz] = P[b], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1; for (let i = a + 1; i < b; i++) { const d = Math.abs((P[i][0] - ax) * dz - (P[i][1] - az) * dx) / l; if (d > md) { md = d; mi = i; } } if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  return P.filter((_, i) => keep[i]);
}
const area = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
// 道路の空間（建物を置かない）：実測の車道＋0.6m（歩道の上は基盤地図情報の建物がもともとない）
const CG = 10, cgrid = new Map();
const addC = (x, z, r) => { const k = Math.floor(x / CG) * 7919 + Math.floor(z / CG); (cgrid.get(k) || cgrid.set(k, []).get(k)).push([x, z, r]); };
// （コースの線は実際の道路からずれていたため、建物を消す範囲には使わない）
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
  source: '国土地理院 ベクトルタイル（道路中心線・基盤地図情報 道路縁・道路構成線・建築物の外周線・鉄道中心線）を加工して作成。コースの線形は Googleマップのスクリーンショットから',
  origin: SRC.origin, box: [r1(X0), r1(Z0), r1(X1), r1(Z1)],
  courses, roads, junctions, medians, expressway, rails, landmarks: SRC.landmarks,
  buildings: { count: bld.length, data: buf.toString('base64') },
};
fs.writeFileSync(outFile, `// 自動生成（tools/amagasaki_data.mjs）。${out.source}\n// courses: { id: [[x, z, 路面の半幅], ...] }（2m間隔・順走の向き）/ roads: [{ w: 幅員区分, lv: 階層, link: 行き止まりをつなぐ細い道, p: [[x, z, 車道の半幅, 歩道の幅, 路面の高さ, 歩道の有無(1=左 2=右)], ...] }]（3m間隔。中心と幅は基盤地図情報の道路縁・歩道の線から実測）/ medians: 分離帯の外周線 / buildings: Int32（dm）[種別, 高さ, 点数, x0, z0, ...] の base64\nexport default ${JSON.stringify(out)};\n`);
console.log('courses', Object.entries(courses).map(([k, P]) => `${k}:${P.length}pts hw ${Math.min(...P.map((p) => p[2]))}-${Math.max(...P.map((p) => p[2]))}`).join(' '));
console.log('roads', roads.length, 'junctions', junctions.length, 'medians', medians.length, '/', medianLines.length, 'expressway', expressway.length, 'rails', rails.length, 'buildings', bld.length, '(dropped near road', dropRoad + ')', (buf.length / 1024).toFixed(0) + 'KB', 'box', out.box.join(','));
