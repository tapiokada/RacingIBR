// 南横浜の道：tools/real/net.py の網（尼崎と同じ作り方）に、高さ・橋・汽車道を付けて src/data/yokohama.js の形にする
// usage: python3 tools/real/net.py tools/real/yoko_net.json <seg.json> <edges.json> <bld.pkl> <net.json>
//        node tools/real/yoko_roads.mjs pre <元の yokohama.js> <net.json> <raw.json>
//        node tools/real/fit.mjs tools/real/yoko_net.json <raw.json> <edges.json> <元の yokohama.js> <fit.js>
//        node tools/real/yoko_roads.mjs post <元の yokohama.js> <raw.json> <fit.js> <出力>  … 続けて tools/yokohama/course_heights.mjs
// pre：前の街に無い高架（首都高のそばの国道357号など）を外し、橋の持ち上げ（地面からの高さ）を前の道から写す。汽車道は前の形のまま足す
// post：地面の格子から高さを出し、水の上の区間を橋（wb）として切り分ける
import fs from 'fs'; import path from 'path'; import { pathToFileURL } from 'url';
const H = Math.hypot, [mode, bf, ...F] = process.argv.slice(2), D = JSON.parse(JSON.stringify((await import(pathToFileURL(path.resolve(bf)))).default)), r2 = (v) => Math.round(v * 100) / 100;
const cell = (x, z) => Math.floor(x / 16) * 7919 + Math.floor(z / 16), G = new Map();
D.roads.forEach((R, r) => { if (R.w === '連絡路') return; for (let j = 0; j + 1 < R.p.length; j++) { const a = R.p[j], b = R.p[j + 1], k = cell((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); (G.get(k) || G.set(k, []).get(k)).push([r, j]); } });
// 前の街の道のうち、同じ向きでいちばん近い物：{r, d, lift}
const near = (x, z, tx, tz, M) => { let b = null, bd = M; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const [r, j] of G.get(cell(x + u * 16, z + v * 16)) || []) { const a = D.roads[r].p[j], c = D.roads[r].p[j + 1], dx = c[0] - a[0], dz = c[1] - a[1], L = H(dx, dz) || 1; if (Math.abs(dx * tx + dz * tz) / L < 0.85) continue; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L / L)), d = H(x - a[0] - dx * t, z - a[1] - dz * t); if (d < bd) { bd = d; b = { r, d, lift: a[6] + (c[6] - a[6]) * t }; } } return b; };
const tan = (P, j) => { const a = P[Math.max(0, j - 1)], b = P[Math.min(P.length - 1, j + 1)], l = H(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }, len = (P) => P.reduce((s, q, i) => (i ? s + H(q[0] - P[i - 1][0], q[1] - P[i - 1][1]) : 0), 0);
if (mode === 'pre') {
  const [nf, out] = F, N = JSON.parse(fs.readFileSync(nf, 'utf8')), O = [], IN = (q) => D.boxes.some(([a, b, c, d]) => q[0] > a - 45 && q[0] < c + 45 && q[1] > b - 45 && q[1] < d + 45), gone = [];
  for (const e of N.flatMap((e) => { const o = []; let r = []; const fl = (end) => { if (r.length > 2 || r.length === e.pts.length) o.push({ ...e, a: r[0] === e.pts[0] ? e.a : `x${N.indexOf(e)}_${o.length}`, b: end ? e.b : `y${N.indexOf(e)}_${o.length}`, pts: r }); r = []; }; for (const q of e.pts) if (IN(q)) r.push(q); else if (r.length) fl(false); if (r.length) fl(true); return o; })) { // 街の範囲（45m 外まで）で切る
    const m = e.pts.map((q, j) => near(q[0], q[1], ...tan(e.pts, j), 12)), f = m.filter(Boolean).length / m.length;
    if (f < 0.5 && ((e.up && len(e.pts) > 110) || /東京湾岸道路/.test(e.n || ''))) { gone.push([e.id, e.n, Math.round(len(e.pts))]); continue; }
    e.pts.forEach((q, j) => { q[6] = m[j] && m[j].lift > 0.05 ? r2(m[j].lift) : 0; }); const lv = m.filter((x) => x && D.roads[x.r].lv).length > m.length / 2; if (lv) e.lv = 1; O.push(e);
  }
  D.roads.forEach((R, r) => { if (R.pm) O.push({ id: 'pm' + r, k: 1, n: null, pm: r, a: `pm${R.p[0].slice(0, 2)}`, b: `pm${R.p.at(-1).slice(0, 2)}`, pts: R.p.map((q) => [q[0], q[1], q[2] + 0.6, q[3], q[5], 1, q[6]]) }); });
  fs.writeFileSync(out, JSON.stringify(O)); console.log('道', N.length, '→', O.length, '外した高架', gone.length, gone.map((g) => g.join(':')).join(' '));
} else {
  const [rf, ff, out] = F, NET = JSON.parse(fs.readFileSync(rf, 'utf8')), N = JSON.parse(JSON.stringify((await import(pathToFileURL(path.resolve(ff)))).default)), T = D.terrain;
  const B = Buffer.from(T.data, 'base64'), U = new Uint16Array(B.buffer.slice(B.byteOffset, B.byteOffset + B.length)), at = (i, j) => T.min + U[Math.max(0, Math.min(T.nz - 1, j)) * T.nx + Math.max(0, Math.min(T.nx - 1, i))] * T.scale;
  const cr = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))), gy = (x, z) => { const u = (x - T.x0) / T.cell, v = (z - T.z0) / T.cell, i = Math.floor(u), j = Math.floor(v), r = [-1, 0, 1, 2].map((k) => cr(at(i - 1, j + k), at(i, j + k), at(i + 1, j + k), at(i + 2, j + k), u - i)); return cr(...r, v - j); };
  const inP = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > z) !== (P[j][1] > z) && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; }, wbOld = D.roads.filter((R) => R.wb).map((R) => R.p), onWb = (q) => wbOld.some((P) => P.some((p) => H(p[0] - q[0], p[1] - q[1]) < 9));
  const roads = []; let nb = 0;
  N.roads.forEach((R, i) => {
    const e = NET[i]; if (e.pm != null) { roads.push(D.roads[e.pm]); return; }
    const P = R.p.map((q, j) => { const l = q[4] > 0.05 ? q[4] : 0; return [q[0], q[1], q[2], q[3], 0, q[5], l]; }), base = { w: ['3m-5.5m未満', '5.5m-13m未満', '13m-19.5m未満', '19.5m以上'][e.k], lv: e.lv || 0, ...(e.n ? { n: e.n } : {}) };
    // 橋：前の街の橋と重なる所・OpenStreetMap で橋の区間（短い物）。前後 1 点をつけて切り分ける
    const b = P.map((q) => (!q[6] && onWb(q)) || false); if (e.up && !P.some((q) => q[6]) && len(P) < 112) b.fill(true);
    const cut = [0]; for (let j = 1; j < P.length - 1; j++) if (b[j] !== b[j - 1] && j - cut.at(-1) > 1 && P.length - 1 - j > 1) cut.push(j); cut.push(P.length - 1);
    for (const q of P) q[4] = r2(gy(q[0], q[1]) + q[6]);
    for (let c = 0; c + 1 < cut.length; c++) { const Q = P.slice(cut[c], cut[c + 1] + 1).map((q) => q.slice()), w = Q.filter((_, j) => b[cut[c] + j]).length > Q.length / 2; if (w) { nb++; const y0 = Q[0][4], y1 = Q.at(-1)[4], L = len(Q); let s = 0; Q.forEach((q, j) => { if (j) s += H(q[0] - Q[j - 1][0], q[1] - Q[j - 1][1]); const y = y0 + ((y1 - y0) * s) / L; if (q[4] < y - 1) { q[6] = r2(y - 0.3 - q[4]); q[4] = r2(y - 0.3); } }); } roads.push({ ...base, ...(w ? { wb: 1 } : {}), p: Q }); }
  });
  N.roads = roads; const E = new Map(), k4 = (x, z) => Math.floor(x / 6) * 7919 + Math.floor(z / 6); for (const R of roads) for (const q of R.p) { const k = k4(q[0], q[1]); (E.get(k) || E.set(k, []).get(k)).push(q); }
  const yAt = (x, z) => { let b = null, bd = 9; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const q of E.get(k4(x + u * 6, z + v * 6)) || []) { const d = H(q[0] - x, q[1] - z); if (d < bd) { bd = d; b = q; } } return b ? b[4] : r2(gy(x, z)); };
  N.junctions = N.junctions.map(([x, z, r]) => [x, z, r, yAt(x, z)]); { const en = D.roads.filter((R) => R.pm).flatMap((R) => [R.p[0], R.p.at(-1)]); for (const j of D.junctions) if (en.some((q) => H(q[0] - j[0], q[1] - j[1]) < 1.5) && !N.junctions.some((k) => H(k[0] - j[0], k[1] - j[1]) < 3)) N.junctions.push(j); }
  // 分離帯：新しい道の車線の中に出てしまう物（道の中で、中心から半幅の 35% より離れる）は外す
  { const n0 = N.medians.length, seg = roads.flatMap((R) => R.p.slice(1).map((b, i) => [R.p[i], b])); N.medians = N.medians.filter((M) => { let bad = 0; for (const q of M) { let b = 1e9, h = 1; for (const [a, c] of seg) { if (Math.abs(a[0] - q[0]) > 30 || Math.abs(a[1] - q[1]) > 30) continue; const dx = c[0] - a[0], dz = c[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))), d = H(q[0] - a[0] - dx * t, q[1] - a[1] - dz * t); if (d < b) { b = d; h = a[2]; } } if (b < h + 0.6 && b > Math.max(1, 0.35 * h)) bad++; } return bad <= M.length * 0.2; }); console.log('分離帯', n0, '→', N.medians.length); }
  for (const M of N.medians) for (const q of M) q[2] ??= r2(gy(q[0], q[1])); delete N.smooth;
  N.source = D.source.includes('OpenStreetMap') ? D.source : D.source + '。道の線のつながりは © OpenStreetMap contributors（ODbL）/ Overture Maps';
  const head = fs.readFileSync(bf, 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n'); fs.writeFileSync(out, `${head}\nexport default ${JSON.stringify(N)};\n`); console.log('道', roads.length, '橋', nb, '交差点', D.junctions.length, '→', N.junctions.length, '隅切り', N.pads.length);
}
