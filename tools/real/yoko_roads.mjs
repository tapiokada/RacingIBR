// 南横浜の道：tools/real/net.py の網（尼崎と同じ作り方）に、高さ・橋・汽車道を付けて src/data/yokohama.js の形にする
// usage: python3 tools/real/net.py tools/real/yoko_net.json <seg.json> <edges.json> <bld.pkl> <net.json>
//        node tools/real/yoko_roads.mjs pre <元の yokohama.js> <net.json> <raw.json>
//        node tools/real/fit.mjs tools/real/yoko_net.json <raw.json> <edges.json> <元の yokohama.js> <fit.js>
//        node tools/real/yoko_roads.mjs post <元の yokohama.js> <raw.json> <fit.js> <出力>  … 続けて tools/yokohama/course_heights.mjs
// pre：前の街に無い高架（首都高のそばの国道357号など）を外し、橋の持ち上げ（地面からの高さ）を前の道から写す。汽車道は前の形のまま足す
// post：地面の格子から高さを出し、水の上の区間を橋（wb）として切り分ける
import { easeJoints } from '../../src/render/cityJoints.js';
import fs from 'fs'; import path from 'path'; import { pathToFileURL } from 'url';
const H = Math.hypot, [mode, bf, ...F] = process.argv.slice(2), D = JSON.parse(JSON.stringify((await import(pathToFileURL(path.resolve(bf)))).default)), r2 = (v) => Math.round(v * 100) / 100;
const cell = (x, z) => Math.floor(x / 16) * 7919 + Math.floor(z / 16), G = new Map();
D.roads.forEach((R, r) => { if (R.w === '連絡路') return; for (let j = 0; j + 1 < R.p.length; j++) { const a = R.p[j], b = R.p[j + 1], k = cell((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); (G.get(k) || G.set(k, []).get(k)).push([r, j]); } });
// 前の街の道のうち、同じ向きでいちばん近い物：{r, d, lift}
const near = (x, z, tx, tz, M) => { let b = null, bd = M; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const [r, j] of G.get(cell(x + u * 16, z + v * 16)) || []) { const a = D.roads[r].p[j], c = D.roads[r].p[j + 1], dx = c[0] - a[0], dz = c[1] - a[1], L = H(dx, dz) || 1; if (Math.abs(dx * tx + dz * tz) / L < 0.85) continue; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L / L)), d = H(x - a[0] - dx * t, z - a[1] - dz * t); if (d < bd) { bd = d; b = { r, d, lift: a[6] + (c[6] - a[6]) * t }; } } return b; };
const tan = (P, j) => { const a = P[Math.max(0, j - 1)], b = P[Math.min(P.length - 1, j + 1)], l = H(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, len = (P) => P.reduce((s, q, i) => (i ? s + H(q[0] - P[i - 1][0], q[1] - P[i - 1][1]) : 0), 0);
if (mode === 'pre') {
  const [nf, out] = F, N = JSON.parse(fs.readFileSync(nf, 'utf8')), O = [], IN = (q) => D.boxes.some(([a, b, c, d]) => q[0] > a - 15 && q[0] < c + 15 && q[1] > b - 15 && q[1] < d + 15), gone = [];
  for (const e of N.flatMap((e) => { const o = []; let r = []; const fl = (end) => { if (r.length > 2 || r.length === e.pts.length) o.push({ ...e, a: r[0] === e.pts[0] ? e.a : `x${N.indexOf(e)}_${o.length}`, b: end ? e.b : `y${N.indexOf(e)}_${o.length}`, pts: r }); r = []; }; for (const q of e.pts) if (IN(q)) r.push(q); else if (r.length) fl(false); if (r.length) fl(true); return o; })) { // 街の範囲（15m 外まで）で切る
    const m = e.pts.map((q, j) => near(q[0], q[1], ...tan(e.pts, j), 12)), f = m.filter(Boolean).length / m.length;
    if (f < 0.5 && ((e.up && len(e.pts) > 110) || /東京湾岸道路/.test(e.n || ''))) { gone.push([e.id, e.n, Math.round(len(e.pts))]); continue; }
    e.pts.forEach((q, j) => { q[6] = m[j] && m[j].lift > 0.05 ? r2(m[j].lift) : 0; }); const lv = m.filter((x) => x && D.roads[x.r].lv).length > m.length / 2; if (lv) e.lv = 1; O.push(e);
  }
  // 設定の narrow：[番号, x, z, 半径, 半幅]（家の間の細い所。道路縁が無くて前後の幅になっていた所）
  for (const [id, x, z, r, h] of JSON.parse(fs.readFileSync(new URL('./yoko_net.json', import.meta.url))).narrow || []) for (const e of O) if (e.id.startsWith(id)) for (const q of e.pts) if (H(q[0] - x, q[1] - z) < r) { q[2] = h; q[3] = q[4] = 0; }
  D.roads.forEach((R, r) => { if (R.pm) O.push({ id: 'pm' + r, k: 1, n: null, pm: r, a: `pm${R.p[0].slice(0, 2)}`, b: `pm${R.p.at(-1).slice(0, 2)}`, pts: R.p.map((q) => [q[0], q[1], q[2] + 0.6, q[3], q[5], 1, q[6]]) }); });
  fs.writeFileSync(out, JSON.stringify(O)); console.log('道', N.length, '→', O.length, '外した高架', gone.length, gone.map((g) => g.join(':')).join(' '));
} else {
  const [rf, ff, out] = F, NET = JSON.parse(fs.readFileSync(rf, 'utf8')), N = JSON.parse(JSON.stringify((await import(pathToFileURL(path.resolve(ff)))).default)), T = D.terrain;
  const B = Buffer.from(T.data, 'base64'), U = new Uint16Array(B.buffer.slice(B.byteOffset, B.byteOffset + B.length)), at = (i, j) => T.min + U[Math.max(0, Math.min(T.nz - 1, j)) * T.nx + Math.max(0, Math.min(T.nx - 1, i))] * T.scale;
  const cr = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))), gy = (x, z) => { const u = (x - T.x0) / T.cell, v = (z - T.z0) / T.cell, i = Math.floor(u), j = Math.floor(v), r = [-1, 0, 1, 2].map((k) => cr(at(i - 1, j + k), at(i, j + k), at(i + 1, j + k), at(i + 2, j + k), u - i)); return cr(...r, v - j); };
  const inP = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; }, wbOld = D.roads.filter((R) => R.wb).map((R) => R.p), onWb = (q) => wbOld.some((P) => P.some((p) => H(p[0] - q[0], p[1] - q[1]) < 9));
  const roads = [], flat = JSON.parse(fs.readFileSync(new URL('./yoko_net.json', import.meta.url))).noLift || []; let nb = 0; // noLift：地面の格子がもう橋の高さの橋
  N.roads.forEach((R, i) => {
    const e = NET[i]; if (e.pm != null) { roads.push(D.roads[e.pm]); return; }
    const P = R.p.map((q, j) => { const l = q[4] > 0.05 ? q[4] : 0; return [q[0], q[1], q[2], q[3], 0, q[5], l]; }), base = { w: ['3m-5.5m未満', '5.5m-13m未満', '13m-19.5m未満', '19.5m以上'][e.k], lv: e.lv || 0, ...(e.n ? { n: e.n } : {}) };
    // 橋：前の街の橋と重なる所・OpenStreetMap で橋の区間（短い物）。前後 1 点をつけて切り分ける
    const b = P.map((q) => (!q[6] && onWb(q)) || false); if (e.up && !P.some((q) => q[6]) && len(P) < 112) b.fill(true);
    const cut = [0]; for (let j = 1; j < P.length - 1; j++) if (b[j] !== b[j - 1] && j - cut.at(-1) > 1 && P.length - 1 - j > 1) cut.push(j); cut.push(P.length - 1);
    for (const q of P) q[4] = r2(gy(q[0], q[1]) + q[6]);
    for (let c = 0; c + 1 < cut.length; c++) { const Q = P.slice(cut[c], cut[c + 1] + 1).map((q) => q.slice()), w = Q.filter((_, j) => b[cut[c] + j]).length > Q.length / 2; if (w) { nb++; const y0 = Q[0][4], y1 = Q.at(-1)[4], L = len(Q); let s = 0; Q.forEach((q, j) => { if (j) s += H(q[0] - Q[j - 1][0], q[1] - Q[j - 1][1]); const y = y0 + ((y1 - y0) * s) / L; if (q[4] < y - 1 && !flat.includes(e.id.slice(0, 8))) { q[6] = r2(y - 0.3 - q[4]); q[4] = r2(y - 0.3); } }); } roads.push({ ...base, ...(w ? { wb: 1 } : {}), p: Q }); }
  });
  // 橋の持ち上げ：地面のままの別の道と重なる所では持ち上げず（なだらかに下ろす）、つながる道の端は同じ高さに、道なりには 1m で 6cm まで
  { const seg = new Map(), kk = (x, z) => Math.floor(x / 20) * 7919 + Math.floor(z / 20); roads.forEach((R, r) => R.p.slice(1).forEach((b, i) => { const a = R.p[i]; if (a[6] > 0.05 || b[6] > 0.05) return; const w = Math.max(a[2], b[2]) + 0.6; for (let u = Math.floor((Math.min(a[0], b[0]) - 14) / 20); u <= Math.floor((Math.max(a[0], b[0]) + 14) / 20); u++) for (let v = Math.floor((Math.min(a[1], b[1]) - 14) / 20); v <= Math.floor((Math.max(a[1], b[1]) + 14) / 20); v++) { const k = u * 7919 + v; (seg.get(k) || seg.set(k, []).get(k)).push([a, b, w, r]); } }));
    const lift = (q, v) => { q[4] = r2(q[4] + v - q[6]); q[6] = r2(v); }; let n0 = 0, n1 = 0;
    roads.forEach((R, r) => { if (!R.wb) return; const z = []; let s = 0; const S = R.p.map((q, i) => (s += i ? H(q[0] - R.p[i - 1][0], q[1] - R.p[i - 1][1]) : 0)); R.p.forEach((q, i) => { if (q[6] < 0.05) return; for (const [a, b, w, o] of seg.get(kk(q[0], q[1])) || []) { if (o === r) continue; const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); if (H(q[0] - a[0] - dx * t, q[1] - a[1] - dz * t) < w + q[2] * 0.6) { z.push(S[i]); return; } } }); R.p.forEach((q, i) => { if (q[6] < 0.05) return; const d = Math.min(99, ...z.map((v) => Math.abs(v - S[i]))) * 0.08; if (d < q[6]) { n0++; lift(q, d); } }); });
    const nd = new Map(); for (const R of roads) for (const q of [R.p[0], R.p.at(-1)]) { const k = Math.round(q[0]) + ',' + Math.round(q[1]); (nd.get(k) || nd.set(k, []).get(k)).push(q); }
    for (let it = 0; it < 6; it++) { for (const L of nd.values()) { const m = Math.max(...L.map((q) => q[6])); if (m > 0.05) for (const q of L) if (q[6] < m) { n1++; lift(q, m); } } for (const R of roads) { if (R.pm || !R.p.some((q) => q[6] > 0.05)) continue; for (const d of [1, -1]) for (let i = d > 0 ? 1 : R.p.length - 2; i >= 0 && i < R.p.length; i += d) { const a = R.p[i - d], q = R.p[i], v = a[6] - 0.06 * H(q[0] - a[0], q[1] - a[1]); if (v > q[6] + 0.01) { n1++; lift(q, v); } } } }
    console.log('橋の持ち上げ：下ろした', n0, 'そろえた', n1); }
  N.roads = roads; const E = new Map(), k4 = (x, z) => Math.floor(x / 6) * 7919 + Math.floor(z / 6); for (const R of roads) for (const q of R.p) { const k = k4(q[0], q[1]); (E.get(k) || E.set(k, []).get(k)).push(q); }
  const yAt = (x, z) => { let b = null, bd = 9; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const q of E.get(k4(x + u * 6, z + v * 6)) || []) { const d = H(q[0] - x, q[1] - z); if (d < bd) { bd = d; b = q; } } return b ? b[4] : r2(gy(x, z)); };
  N.junctions = N.junctions.map(([x, z, r]) => [x, z, r, yAt(x, z)]); { const en = D.roads.filter((R) => R.pm).flatMap((R) => [R.p[0], R.p.at(-1)]); for (const j of D.junctions) if (en.some((q) => H(q[0] - j[0], q[1] - j[1]) < 1.5) && !N.junctions.some((k) => H(k[0] - j[0], k[1] - j[1]) < 3)) N.junctions.push(j); }
  for (let i = 0; i < 2; i++) console.log('継ぎ目をならした', easeJoints(roads, N.junctions, (q) => q[6] > 0.05)); // 折れ・こぶ（動かすのは 1.5m まで）
  // 設定の trimEnd：[x, z, 半径]。写真で舗装が終わっている所より先（急な土の斜面）の、行き止まりの端の点を外す
  for (const [x, z, r] of JSON.parse(fs.readFileSync(new URL('./yoko_net.json', import.meta.url))).trimEnd || []) for (const R of roads) for (const e of [0, 1]) { const q = e ? R.p.at(-1) : R.p[0]; if (R.p.length > 3 && H(q[0] - x, q[1] - z) < r) e ? R.p.pop() : R.p.shift(); }
  straighten(roads, N, JSON.parse(fs.readFileSync(new URL('./yoko_net.json', import.meta.url))).straight || []); for (const R of roads) if (!R.pm) for (const q of R.p) if (q.mv) { q[4] = r2(gy(q[0], q[1]) + q[6]); delete q.mv; }
  unkink(roads, N.junctions); taper(roads, N.junctions);
  // 2 本の道の端がかぎ形に合う所の外側の角と、設定の pads（写真で舗装の続いている曲がり角）
  { const nd = new Map(); for (const R of roads) for (const [q, b] of [[R.p[0], R.p[1]], [R.p.at(-1), R.p.at(-2)]]) { const k = Math.round(q[0]) + ',' + Math.round(q[1]); (nd.get(k) || nd.set(k, []).get(k)).push([q, Math.atan2(b[0] - q[0], b[1] - q[1])]); } let n = 0;
    for (const L of nd.values()) if (L.length === 2 && L.every(([q]) => q[6] < 0.05) && Math.abs(Math.PI - Math.abs(Math.atan2(Math.sin(L[0][1] - L[1][1]), Math.cos(L[0][1] - L[1][1])))) > 0.5) { const q = L[0][0]; N.pads.push([q[0], q[1], r2(Math.min(L[0][0][2], L[1][0][2]) + 0.6)]); n++; }
    N.pads.push(...(JSON.parse(fs.readFileSync(new URL('./yoko_net.json', import.meta.url))).pads || [])); console.log('かぎ形の角', n); }
  // 隅切りの円のうち、道の外へはみ出した物（中心が 2 本の道の端のどちらにも届いていない。木や庭の中に舗装ができる）は外す。コースの上の円は残す
  { const g = new Map(), C = 40; roads.forEach((R, r) => { for (let i = 1; i < R.p.length; i++) { const a = R.p[i - 1], b = R.p[i]; for (const k of new Set([a, b].flatMap((q) => [-1, 0, 1].flatMap((u) => [-1, 0, 1].map((v) => (Math.floor(q[0] / C) + u) * 7919 + Math.floor(q[1] / C) + v))))) (g.get(k) || g.set(k, []).get(k)).push([a, b, r]); } });
    const cs = Object.values(N.courses).flat(), keep = (JSON.parse(fs.readFileSync(new URL('./yoko_net.json', import.meta.url))).pads || []), n0 = N.pads.length;
    N.pads = N.pads.filter((p) => { if (keep.some((k) => H(k[0] - p[0], k[1] - p[1]) < 0.1) || cs.some((q) => Math.abs(q[0] - p[0]) < p[2] + 2 && Math.abs(q[1] - p[1]) < p[2] + 2 && H(q[0] - p[0], q[1] - p[1]) < p[2] + 1)) return true; const m = new Map(); for (const [a, b, r] of g.get(Math.floor(p[0] / C) * 7919 + Math.floor(p[1] / C)) || []) { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))), d = H(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t) - a[2] - (b[2] - a[2]) * t - 0.6; m.set(r, Math.min(d, m.get(r) ?? 99)); } const L = [...m.values()].sort((u, v) => u - v); return L[0] < 0 || L[1] < p[2] * 0.8; });
    console.log('道の外へ出た隅切りを外した', n0 - N.pads.length, '/', n0); }
  // 交差点・隅切りの円は建物に入らない大きさに（コースの近くの円はそのまま。道の帯は変えない）
  { const u = Buffer.from(D.buildings.data, 'base64'), I = new Int32Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.length)), g = new Map(), ov = JSON.parse(fs.readFileSync(new URL('./yoko_net.json', import.meta.url))).overhead || [];
    for (let i = 0; i < I.length; ) { const n = I[i + 3], P = []; for (let k = 0; k < n; k++) P.push([I[i + 4 + 2 * k] / 10, I[i + 5 + 2 * k] / 10]); i += 4 + 2 * n; if (n < 3 || ov.some((o) => inP(P, o[0], o[1]))) continue; const x = P.map((q) => q[0]), z = P.map((q) => q[1]); for (let a = Math.floor((Math.min(...x) - 20) / 40); a <= Math.floor((Math.max(...x) + 20) / 40); a++) for (let b = Math.floor((Math.min(...z) - 20) / 40); b <= Math.floor((Math.max(...z) + 20) / 40); b++) { const k = a * 7919 + b; (g.get(k) || g.set(k, []).get(k)).push(P); } }
    const free = (x, z) => { let d = 99; for (const P of g.get(Math.floor(x / 40) * 7919 + Math.floor(z / 40)) || []) { if (inP(P, x, z)) return 0; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[j], b = P[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, H(x - a[0] - dx * t, z - a[1] - dz * t)); } } return d; };
    const cs = Object.values(N.courses).flat(), onC = (x, z, r) => cs.some((q) => Math.abs(q[0] - x) < r + 12 && Math.abs(q[1] - z) < r + 12), n = [0, 0]; const fit = (L, lo, k) => L.map((q) => { if (onC(q[0], q[1], q[2])) return q; const d = Math.max(lo, r2(free(q[0], q[1]) - 0.15)); if (d >= q[2]) return q; n[k]++; return [q[0], q[1], d, ...q.slice(3)]; }).filter((q) => q[2] >= 0.6);
    N.junctions = fit(N.junctions, 2.5, 0); N.pads = fit(N.pads, 0, 1); console.log('建物に入らないように小さくした円：交差点', n[0], '隅切り', n[1]); }
  // 設定の medianTrim：[x, z, 半径]。写真で白いゼブラ（走れる舗装）の所まで延びていた分離帯の先を切る
  for (const [x, z, r] of JSON.parse(fs.readFileSync(new URL('./yoko_net.json', import.meta.url))).medianTrim || []) N.medians = N.medians.map((M) => M.filter((q) => H(q[0] - x, q[1] - z) > r)).filter((M) => M.length > 1);
  // 設定の medianMove：[x, z, 半径, dx, dz]。写真の島の縁より車道側へ出ていた分離帯を寄せる
  for (const [x, z, r, dx, dz] of JSON.parse(fs.readFileSync(new URL('./yoko_net.json', import.meta.url))).medianMove || []) for (const M of N.medians) for (const q of M) if (H(q[0] - x, q[1] - z) < r) { q[0] = r2(q[0] + dx); q[1] = r2(q[1] + dz); }
  // 設定の medianDrop：[x, z, 半径]。写真で車線の線だけの所（中央の島が無い）の分離帯は外す
  for (const [x, z, r] of JSON.parse(fs.readFileSync(new URL('./yoko_net.json', import.meta.url))).medianDrop || []) N.medians = N.medians.filter((M) => !M.some((q) => H(q[0] - x, q[1] - z) < r));
  // 分離帯：新しい道の車線の中に出てしまう物（道の中で、中心から半幅の 35% より離れる）は外す
  { const n0 = N.medians.length, seg = roads.flatMap((R) => R.p.slice(1).map((b, i) => [R.p[i], b])); N.medians = N.medians.filter((M) => { let bad = 0; for (const q of M) { let b = 1e9, h = 1; for (const [a, c] of seg) { if (Math.abs(a[0] - q[0]) > 30 || Math.abs(a[1] - q[1]) > 30) continue; const dx = c[0] - a[0], dz = c[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))), d = H(q[0] - a[0] - dx * t, q[1] - a[1] - dz * t); if (d < b) { b = d; h = a[2]; } } if (b < h + 0.6 && b > Math.max(1, 0.35 * h)) bad++; } return bad <= M.length * 0.2; }); console.log('分離帯', n0, '→', N.medians.length); }
  for (const M of N.medians) for (const q of M) q[2] ??= r2(gy(q[0], q[1])); { const B = JSON.parse(fs.readFileSync(new URL('./yoko_net.json', import.meta.url))).courseBlocks || {}; N.courseBlocks = { ...(N.courseBlocks || D.courseBlocks), ...B }; } // 設定の courseBlocks：コースを仕切るバリケードの置き直し（実測の分離帯がある所には置かない）
  // 設定の closeGap：[x, z, 半径, 足す幅, 道の名前]。写真では一枚の舗装なのに、並んだ 2 本の道の間に細い隙間（0.3m 以下）が残り、縁の線や高欄の切れ端が出る所。片方の縁を寄せて閉じる
  for (const [x, z, r, w, nm] of JSON.parse(fs.readFileSync(new URL('./yoko_net.json', import.meta.url))).closeGap || []) for (const R of N.roads) if (!nm || R.n === nm) for (const q of R.p) { const d = r - H(q[0] - x, q[1] - z); if (d > 0) q[2] = r2(q[2] + w * Math.min(1, d / 18)); }
  splitCourses(N); centerCourses(N); N.smooth = 2; // 道の線はもうなめらか（読み込みのときに均さない）
  N.source = D.source.includes('OpenStreetMap') ? D.source : D.source + '。道の線のつながりは © OpenStreetMap contributors（ODbL）/ Overture Maps';
  const head = fs.readFileSync(bf, 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n'); fs.writeFileSync(out, `${head}\nexport default ${JSON.stringify(N)};\n`); console.log('道', roads.length, '橋', nb, '交差点', D.junctions.length, '→', N.junctions.length, '隅切り', N.pads.length);
}

// 道の線の「とがり」をとる：交差点の点が道の中心から横へずれている所で、線が折れたり、行って戻ったりしていた。
//   1. 端の近くで 40° より折れ、外しても線が 3m と動かない点を外す  2. まわりより 8° 以上とがった点を、前後の線の上へ少しずつ寄せる（1.5m まで。本当の曲がりはまわりも曲がっているので動かない）
function unkink(roads, junctions) {
  const wr = (a) => Math.atan2(Math.sin(a), Math.cos(a)), turn = (a, b, c) => wr(Math.atan2(c[0] - b[0], c[1] - b[1]) - Math.atan2(b[0] - a[0], b[1] - a[1])), D = Math.PI / 180; let cut = 0, mv = 0;
  for (const R of roads) for (let go = true; go;) { go = false; const P = R.p, n = P.length; let w = -1, wk = 40 * D; for (let i = 1; i < n - 1; i++) { if (Math.min(i, n - 1 - i) > 3) continue; const k = Math.abs(turn(P[i - 1], P[i], P[i + 1])); if (k <= wk) continue; const a = P[i - 1], b = P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((P[i][0] - a[0]) * dx + (P[i][1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); if (H(P[i][0] - a[0] - dx * t, P[i][1] - a[1] - dz * t) < 3) { wk = k; w = i; } } if (w > 0) { P.splice(w, 1); cut++; go = true; } }
  const nodes = new Map(); for (const R of roads) for (const e of [0, 1]) { const q = e ? R.p.at(-1) : R.p[0], k = Math.round(q[0]) + ',' + Math.round(q[1]) + ',' + Math.round(q[4]); (nodes.get(k) || nodes.set(k, []).get(k)).push({ R, e }); }
  const P0 = new Map(), at = (g, i) => g.R.p[g.e ? g.R.p.length - 1 - i : i], put = (q, x, z) => { const o = P0.get(q) || P0.set(q, [q[0], q[1]]).get(q); let dx = x - o[0], dz = z - o[1]; const l = H(dx, dz), c = l > 1.5 ? 1.5 / l : 1; q[0] = o[0] + dx * c; q[1] = o[1] + dz * c; };
  const step = (a, b, c) => [b[0] + ((a[0] + c[0]) / 2 - b[0]) * 0.3, b[1] + ((a[1] + c[1]) / 2 - b[1]) * 0.3];
  for (let it = 0; it < 80; it++) {
    for (const { p: P } of roads) { const T = P.map((q, i) => (i && i < P.length - 1 ? turn(P[i - 1], q, P[i + 1]) : 0)); for (let i = 1; i < P.length - 1; i++) { if (P[i][6] > 0.05) continue; const nb = P.length < 4 ? 0 : i === 1 ? T[2] : i === P.length - 2 ? T[i - 1] : (T[i - 1] + T[i + 1]) / 2; if (Math.abs(T[i] - nb) < 8 * D || Math.abs(T[i]) < 8 * D) continue; put(P[i], ...step(P[i - 1], P[i], P[i + 1])); mv++; } }
    for (const L of nodes.values()) { if (L.length < 2 || L.some((g) => at(g, 0)[6] > 0.05)) continue; let b = null, bk = 60 * D; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const k = Math.abs(turn(at(L[i], 1), at(L[i], 0), at(L[j], 1))); if (k < bk) { bk = k; b = [L[i], L[j]]; } } if (!b || bk < 10 * D) continue;
      const q = at(b[0], 0), [x, z] = step(at(b[0], 1), q, at(b[1], 1)), x0 = q[0], z0 = q[1]; put(q, x, z); const dx = q[0] - x0, dz = q[1] - z0; for (const g of L) { const r = at(g, 0); if (r !== q) { r[0] += dx; r[1] += dz; } } for (const J of junctions) if (H(J[0] - x0, J[1] - z0) < 1.5) { J[0] += dx; J[1] += dz; } mv++; }
  }
  for (const R of roads) for (const q of R.p) { q[0] = r2(q[0]); q[1] = r2(q[1]); } console.log('とがり：外した点', cut, '動かした点', P0.size, '最大', Math.max(0, ...[...P0].map(([q, o]) => H(q[0] - o[0], q[1] - o[1]))).toFixed(2));
}

// 広い道と細い道が折れてつながる所：広い道の端が余って壁がくぼみ、車がはまる。広い側の幅を、つなぎ目へ 1m につき 0.35m で絞る（幅の差が 0.4〜3m、交差点の円の無い所だけ）
function taper(roads, junctions) {
  const nodes = new Map(); for (const R of roads) for (const e of [0, 1]) { const q = e ? R.p.at(-1) : R.p[0], k = Math.round(q[0]) + ',' + Math.round(q[1]); (nodes.get(k) || nodes.set(k, []).get(k)).push({ R, e, q }); }
  let n = 0; for (const L of nodes.values()) { if (L.length !== 2 || L.some((g) => g.R.pm || g.q[6] > 0.05)) continue; const [a, b] = L[0].q[2] > L[1].q[2] ? L : [L[1], L[0]], d = a.q[2] - b.q[2], h = b.q[2] + 0.3; if (d < 0.4 || d > 3 || junctions.some((J) => H(J[0] - a.q[0], J[1] - a.q[1]) < 2)) continue;
    const P = a.e ? a.R.p.slice().reverse() : a.R.p, S = [0]; for (let i = 1; i < P.length; i++) S.push(S[i - 1] + H(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); P.forEach((q, i) => { q[2] = r2(Math.min(q[2], h + 0.35 * S[i])); }); n++; }
  console.log('幅を絞ったつなぎ目', n);
}

// 設定の straight：[x, z, 半径, 向き°]。写真ではまっすぐな道が、左右の車線の片方ずつに寄って S 字にうねっていた所。円の中の、その向き（±40°）の道とコースの点を、円の外の前後を結ぶ線へ寄せる
function straighten(roads, N, list) {
  const D = Math.PI / 180; for (const [cx, cz, r, deg] of list) {
    const inn = (q) => H(q[0] - cx, q[1] - cz) < r, along = (a, b) => Math.abs(Math.sin(Math.atan2(b[1] - a[1], b[0] - a[0]) - deg * D)) < Math.sin(40 * D), nd = new Map(), O = new Map();
    const PS = [...roads.filter((R) => !R.pm).map((R) => R.p), ...Object.values(N.courses)].filter((P) => P.some(inn));
    for (const R of roads) if (!R.pm) for (const e of [0, 1]) { const q = e ? R.p.at(-1) : R.p[0], n = e ? R.p.at(-2) : R.p[1]; if (!inn(q)) continue; const k = Math.round(q[0]) + ',' + Math.round(q[1]); (nd.get(k) || nd.set(k, []).get(k)).push({ q, n, a: along(q, n) }); }
    for (const P of PS) for (const q of P) if (inn(q)) O.set(q, [q[0], q[1]]);
    for (let it = 0; it < 1500; it++) {
      for (const P of PS) { const c = H(P[0][0] - P.at(-1)[0], P[0][1] - P.at(-1)[1]) < 12 && P.length > 60, n = P.length; for (let i = c ? 0 : 1; i < (c ? n : n - 1); i++) { const q = P[i], a = P[(i - 1 + n) % n], b = P[(i + 1) % n]; if (!O.has(q) || !along(a, b)) continue; q[0] += ((a[0] + b[0]) / 2 - q[0]) * 0.8; q[1] += ((a[1] + b[1]) / 2 - q[1]) * 0.8; } }
      for (const L of nd.values()) { const T = L.filter((g) => g.a); if (T.length !== 2) continue; const q = T[0].q, dx = ((T[0].n[0] + T[1].n[0]) / 2 - q[0]) * 0.8, dz = ((T[0].n[1] + T[1].n[1]) / 2 - q[1]) * 0.8; for (const g of L) { g.q[0] += dx; g.q[1] += dz; } }
    }
    let m = 0; for (const [q, o] of O) { const d = H(q[0] - o[0], q[1] - o[1]); if (d > 0.01) q.mv = 1; const J = N.junctions.filter((j) => H(j[0] - o[0], j[1] - o[1]) < 1.5); for (const j of J) { j[0] = q[0]; j[1] = q[1]; } const u = [Math.sin(deg * D), -Math.cos(deg * D)]; m = Math.max(m, Math.abs((q[0] - o[0]) * u[0] + (q[1] - o[1]) * u[1])); }
    console.log('まっすぐに', cx, cz, '点', O.size, '横へ', m.toFixed(2));
  }
}

// コースの走れる範囲に分離帯が入る所：範囲を分離帯の片側（走る向きの左の車線。左が 2車線分 5.8m に足りなければ広い側。横浜GP のスタートの所は、写真で左にれんが敷きの島があり、右を走る）だけにする。前後は 1m につき TAP m で元の範囲へ戻す（細めるのは分離帯の手前と先だけ。もともと狭い角の前後は変えない）
function splitCourses(N, TAP = 0.1, GAP = 0.8) { // GAP：分離帯の中心から走れる範囲の縁まで（描く半幅 0.35m＋余り）
  const S = N.medians.flatMap((M) => M.slice(1).flatMap((b, i) => { const a = M[i], n = Math.max(1, Math.ceil(H(b[0] - a[0], b[1] - a[1]) / 0.5)); return Array.from({ length: n + 1 }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, a[2] + ((b[2] - a[2]) * k) / n]); }));
  for (const [id, P] of Object.entries(N.courses)) {
    const n = P.length, T = P.map((q, i) => { const a = P[(i - 1 + n) % n], b = P[(i + 1) % n], l = H(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }), ds = P.map((q, i) => H(P[(i + 1) % n][0] - q[0], P[(i + 1) % n][1] - q[1]));
    const lo = P.map((q) => -q[2]), hi = P.map((q) => q[2]), R = P.map((q, i) => { let a = 99, b = -99; const [tx, tz] = T[i]; for (const m of S) { const dx = m[0] - q[0], dz = m[1] - q[1]; if (Math.abs(dx) > 22 || Math.abs(dz) > 22 || Math.abs(dx * tx + dz * tz) > 1.6 || Math.abs(m[2] - (q[3] ?? m[2])) > 3) continue; const d = dx * tz - dz * tx; if (Math.abs(d) < q[2] + GAP) { a = Math.min(a, d); b = Math.max(b, d); } } return b > -99 ? [a - GAP, b + GAP] : null; }); // d：左が正
    if (!R.some(Boolean)) continue; let s0 = R.findIndex((r, i) => !r && !R[(i - 1 + n) % n]); if (s0 < 0) s0 = 0; let run = null, sum = 0;
    const end = () => { if (!run) return; const L = Math.min(...run.map((i) => P[i][2] - R[i][1])), Rr = Math.min(...run.map((i) => R[i][0] + P[i][2])), left = L >= 5.8 || L >= Rr; for (const i of run) if (left) lo[i] = Math.max(lo[i], R[i][1]); else hi[i] = Math.min(hi[i], R[i][0]); sum += run.length; console.log('  コース', id, '分離帯の', left ? '左' : '右', P[run[0]].slice(0, 2).map(r2).join(), run.length, '点 幅', (left ? L : Rr).toFixed(1)); run = null; };
    for (let k = 0, gap = 0; k < n; k++) { const i = (s0 + k) % n; if (R[i]) { (run ||= []).push(i); gap = 0; } else if (run && ++gap > 12) end(); } end();
    const l0 = lo.map((v, i) => (R[i] && v > -P[i][2] ? v : -99)), h0 = hi.map((v, i) => (R[i] && v < P[i][2] ? v : 99)); // 分離帯の横の点だけから、前後へ斜めに戻す
    for (let k = 0; k < 2 * n; k++) { const i = k % n, j = (i + 1) % n; l0[j] = Math.max(l0[j], l0[i] - TAP * ds[i]); h0[j] = Math.min(h0[j], h0[i] + TAP * ds[i]); } for (let k = 2 * n; k > 0; k--) { const j = k % n, i = (j - 1 + n) % n; l0[i] = Math.max(l0[i], l0[j] - TAP * ds[i]); h0[i] = Math.min(h0[i], h0[j] + TAP * ds[i]); }
    P.forEach((q, i) => { lo[i] = Math.max(-q[2], l0[i]); hi[i] = Math.min(q[2], h0[i]); });
    // 戻している区間（前後 16m まで）の中では、元の幅の変わり目も同じ傾きでならして、まん中の線を折らない。区間の外（もともと狭い角など）へは広げない
    const act = P.map((q, i) => { for (let k = -8; k <= 8; k++) { const j = (i + k + n) % n; if (l0[j] > -P[j][2] || h0[j] < P[j][2]) return true; } return false; });
    for (let k = 0; k < 2 * n; k++) { const i = k % n, j = (i + 1) % n; if (act[i] && act[j]) { lo[j] = Math.max(lo[j], lo[i] - TAP * ds[i]); hi[j] = Math.min(hi[j], hi[i] + TAP * ds[i]); } } for (let k = 2 * n; k > 0; k--) { const j = k % n, i = (j - 1 + n) % n; if (act[i] && act[j]) { lo[i] = Math.max(lo[i], lo[j] - TAP * ds[i]); hi[i] = Math.min(hi[i], hi[j] + TAP * ds[i]); } }
    P.forEach((q, i) => { const c = (lo[i] + hi[i]) / 2, w = (hi[i] - lo[i]) / 2; if (w > q[2] - 0.005) return; q[0] = r2(q[0] + T[i][1] * c); q[1] = r2(q[1] - T[i][0] * c); q[2] = r2(w); });
  }
}

// 設定の courseCenter：{ コース: [[x, z, 半径, 半幅の上限, 縁から空ける幅, 1 なら角を内側へ引いて大きく回る（9 は引かない）, 2m ごとの幅の変わり方の上限], …] }。コースの線が道の端に乗っていて、走れる範囲が実際の車道よりずっと狭い所：線を車道（分離帯があれば片側）のまん中へ寄せ、半幅を車道の縁までにする
function centerCourses(N, WANT = 5, GAP = 0.8) {
  const Z = JSON.parse(fs.readFileSync(new URL('./yoko_net.json', import.meta.url))).courseCenter || {}, sd = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return [H(x - a[0] - dx * t, z - a[1] - dz * t), t]; };
  for (const [id, zs] of Object.entries(Z)) {
    const P = N.courses[id], n = P.length, ix = (i) => ((i % n) + n) % n, near = (x, z, m) => zs.some((c) => H(x - c[0], z - c[1]) < c[2] + m), S = [], M = [];
    for (const R of N.roads) for (let i = 1; i < R.p.length; i++) if (near(R.p[i][0], R.p[i][1], 40)) S.push([R.p[i - 1], R.p[i]]);
    for (const j of N.junctions) if (near(j[0], j[1], 40)) S.push([[j[0], j[1], j[2] - 0.6], [j[0], j[1], j[2] - 0.6]]);
    for (const L of N.medians) for (let i = 1; i < L.length; i++) if (near(L[i][0], L[i][1], 40)) M.push([L[i - 1], L[i], GAP]);
    for (const B of (N.courseBlocks[id] || [])) M.push([[B[0], B[1]], [B[2], B[3]], B[4] + 0.3]); // コースを仕切るバリケード
    // 重なった舗装の全体で、縁（または分離帯・バリケード）までの近さを測る（0.25m の升目で、舗装の外からの距離）
    const x0 = Math.min(...zs.map((c) => c[0] - c[2])) - 12, z0 = Math.min(...zs.map((c) => c[1] - c[2])) - 12, G = 0.25, gx = Math.ceil((Math.max(...zs.map((c) => c[0] + c[2])) + 12 - x0) / G), gz = Math.ceil((Math.max(...zs.map((c) => c[1] + c[2])) + 12 - z0) / G), E = new Float32Array(gx * gz);
    const paint = (a, b, r, v) => { const m = Math.max(r(0), r(1)); for (let i = Math.max(0, Math.floor((Math.min(a[0], b[0]) - m - x0) / G)); i <= Math.min(gx - 1, (Math.max(a[0], b[0]) + m - x0) / G); i++) for (let j = Math.max(0, Math.floor((Math.min(a[1], b[1]) - m - z0) / G)); j <= Math.min(gz - 1, (Math.max(a[1], b[1]) + m - z0) / G); j++) { const [e, t] = sd(x0 + i * G, z0 + j * G, a, b); if (e <= r(t)) E[j * gx + i] = v; } };
    for (const [a, b] of S) paint(a, b, (t) => a[2] + (b[2] - a[2]) * t, 99); for (const [a, b, r] of M) paint(a, b, () => r, 0);
    for (const o of [1, -1]) for (let k = 0; k < E.length; k++) { const q = o > 0 ? k : E.length - 1 - k, i = q % gx, j = (q / gx) | 0; if (!E[q]) continue; let m = E[q]; for (const [u, v, l] of [[-1, 0, 1], [0, -1, 1], [-1, -1, 1.414], [1, -1, 1.414], [-1, -2, 2.236], [1, -2, 2.236], [-2, -1, 2.236], [2, -1, 2.236]]) { const c = i + u * o, d = j + v * o; m = Math.min(m, (c < 0 || d < 0 || c >= gx || d >= gz ? 99 : E[d * gx + c]) + l * G); } E[q] = m; }
    const depth = (x, z) => { const u = (x - x0) / G, v = (z - z0) / G, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= gx - 1 || j >= gz - 1) return 9; const f = u - i, g = v - j; return (E[j * gx + i] * (1 - f) + E[j * gx + i + 1] * f) * (1 - g) + (E[(j + 1) * gx + i] * (1 - f) + E[(j + 1) * gx + i + 1] * f) * g; };
    const zv = (k, v) => P.map((q) => Math.min(v, ...zs.filter((c) => c[k] && H(q[0] - c[0], q[1] - c[1]) < c[2]).map((c) => c[k]))), cap = zv(3, 7.5), want = zv(4, WANT), pull = zv(5, 9), rate = zv(6, 0.5), w = P.map((q) => { const m = Math.max(...zs.map((c) => c[2] - H(q[0] - c[0], q[1] - c[1]))); return Math.max(0, Math.min(1, m / 12)); }); let Q = P.map((q) => [q[0], q[1]]);
    for (let it = 0; it < 400; it++) {
      const T = Q.map((q, i) => { if (!w[i]) return q; const d = depth(q[0], q[1]); if (d >= want[i]) return q; const a = Q[ix(i - 1)], b = Q[ix(i + 1)], l = H(b[0] - a[0], b[1] - a[1]) || 1, nx = ((b[1] - a[1]) / l) * 0.2, nz = (-(b[0] - a[0]) / l) * 0.2, u = depth(q[0] + nx, q[1] + nz), v = depth(q[0] - nx, q[1] - nz), s = u > d + 0.01 && u >= v ? 1 : v > d + 0.01 ? -1 : 0; return [q[0] + nx * s * w[i], q[1] + nz * s * w[i]]; });
      Q = T.map((q, i) => { if (!w[i]) return q; const a = T[ix(i - 1)], b = T[ix(i + 1)], c = T[ix(i - 2)], e = T[ix(i + 2)], k = 0.35 * w[i]; if (pull[i] < 9) return [q[0] + ((a[0] + b[0]) / 2 - q[0]) * k, q[1] + ((a[1] + b[1]) / 2 - q[1]) * k]; return [q[0] + ((4 * (a[0] + b[0]) - c[0] - e[0]) / 6 - q[0]) * k, q[1] + ((4 * (a[1] + b[1]) - c[1] - e[1]) / 6 - q[1]) * k]; }); // 4 次のならし（角を内側へ縮めない）
    }
    const W = Q.map((q, i) => (w[i] ? Math.max(1.3, Math.min(cap[i], depth(q[0], q[1]))) : P[i][2])); for (let k = 0; k < 2 * n; k++) { const i = k % n, j = ix(i + 1); if (w[j]) W[j] = Math.min(W[j], W[i] + rate[j]); } for (let k = 2 * n; k > 0; k--) { const j = k % n, i = ix(j - 1); if (w[i]) W[i] = Math.min(W[i], W[j] + rate[i]); }
    let mv = 0, m0 = 99, m1 = 99; P.forEach((q, i) => { if (!w[i]) return; mv = Math.max(mv, H(Q[i][0] - q[0], Q[i][1] - q[1])); m0 = Math.min(m0, q[2]); m1 = Math.min(m1, W[i]); q[0] = r2(Q[i][0]); q[1] = r2(Q[i][1]); q[2] = r2(W[i]); });
    console.log('  コース', id, '車道のまん中へ', mv.toFixed(1), 'm 最小の半幅', m0, '→', m1.toFixed(2));
  }
}
