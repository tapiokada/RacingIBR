// 地図画像の点線（位置合わせ済み）と経由地から、地理院の道路中心線の上で経路をたどる（SHIOE ショート／LONG の作成に使用）
// usage: node tools/amagasaki/route_on_roads.mjs <作業フォルダ>（sl_reg.json・sl_mask.json・sl_newroads.json・ama/rdcl16 を置く。SEQ=経由地の列）
import fs from 'fs';
import AMA from '../../src/data/amagasaki.js';
const S = process.argv[2];
const reg = JSON.parse(fs.readFileSync(S + '/sl_reg.json'));
const tf = ([x, y]) => { const c = Math.cos(reg.th), s = Math.sin(reg.th); return [reg.s * (c * x - s * y) + reg.t[0], reg.s * (s * x + c * y) + reg.t[1]]; };
const mask = JSON.parse(fs.readFileSync(S + '/sl_mask.json')).map(tf);
const G = 6, mg = new Map(); for (const [x, z] of mask) { const k = Math.floor(x / G) * 7919 + Math.floor(z / G); (mg.get(k) || mg.set(k, []).get(k)).push([x, z]); }
const dMask = (x, z) => { let b = 99; for (let a = -3; a <= 3; a++) for (let c = -3; c <= 3; c++) for (const [px, pz] of mg.get((Math.floor(x / G) + a) * 7919 + Math.floor(z / G) + c) || []) b = Math.min(b, Math.hypot(px - x, pz - z)); return b; };
const LAT0 = 34.74, LON0 = 135.43, KX = Math.cos((LAT0 * Math.PI) / 180) * 111320, KZ = 110574;
const lines = [];
for (const f of fs.readdirSync(S + '/ama/rdcl16')) for (const F of JSON.parse(fs.readFileSync(S + '/ama/rdcl16/' + f)).features) {
  if (F.properties.rdCtg === '高速自動車国道等') continue;
  const g = F.geometry, ls = g.type === 'LineString' ? [g.coordinates] : g.coordinates;
  for (const l of ls) { const P = l.map(([lo, la]) => [(lo - LON0) * KX, -(la - LAT0) * KZ]); if (P.every(([x, z]) => x > -750 && x < 750 && z > -350 && z < 950)) lines.push({ P, w: F.properties.rnkWidth, type: F.properties.type }); }
}
// 新しく補う道（緑遊公園〜JR沿いの遊歩道、西側の南北のすき間）と、両端から 35m 以内の既存の道への接続
const NEWS = process.env.NONEW ? [] : JSON.parse(fs.readFileSync(S + '/sl_newroads.json'));
for (const NEW of NEWS) {
  lines.push({ P: NEW, w: '新設', type: '通常部', isNew: true });
  for (const e of [NEW[0], NEW.at(-1)]) {
    const cands = [];
    for (const L of lines) { if (L.isNew) continue; let b = null; for (const q of L.P) { const d = Math.hypot(q[0] - e[0], q[1] - e[1]); if (!b || d < b.d) b = { d, q }; } if (b && b.d < 35) cands.push(b); }
    cands.sort((a, b) => a.d - b.d);
    for (const b of cands.slice(0, 3)) if (b.d > 1.5) lines.push({ P: [e, b.q], w: '新設', type: '通常部', isNew: true, conn: true });
  }
}
// 頂点のグラフ：線の頂点どうし＋端点が別の線の途中（2.5m以内）に接する所は分割してつなぐ＋1.5m以内の端点どうし
for (const L of lines) if (!L.isNew) for (const e of [L.P[0], L.P.at(-1)]) for (const M of lines) {
  if (M === L || M.isNew) continue;
  for (let i = 0; i < M.P.length - 1; i++) {
    const [ax, az] = M.P[i], [bx, bz] = M.P[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = ((e[0] - ax) * dx + (e[1] - az) * dz) / l2;
    if (t <= 0.02 || t >= 0.98) continue;
    const px = ax + dx * t, pz = az + dz * t;
    if (Math.hypot(px - e[0], pz - e[1]) < 2.5) { M.P.splice(i + 1, 0, [e[0], e[1]]); M.split = (M.split || 0) + 1; break; }
  }
}
const V = []; const vid = new Map();
const key = ([x, z]) => Math.round(x) + ',' + Math.round(z);
const getV = (p, r = 1.5) => { const k = key(p); const n = Math.ceil(r); let best = -1, bd = r; for (let dx = -n; dx <= n; dx++) for (let dz = -n; dz <= n; dz++) { const k2 = (Math.round(p[0]) + dx) + ',' + (Math.round(p[1]) + dz); if (vid.has(k2)) { const d = Math.hypot(V[vid.get(k2)][0] - p[0], V[vid.get(k2)][1] - p[1]); if (d < bd) { bd = d; best = vid.get(k2); } } } if (best >= 0) return best; V.push(p); vid.set(k, V.length - 1); return V.length - 1; };
// 線の端どうしは 4m 以内なら同じ点に（データ上の小さなずれでつながっていない所）
const endV = new Map();
for (const L of lines) for (const e of [L.P[0], L.P.at(-1)]) endV.set(e, getV(e, 4));
const adjV = new Map();
lines.forEach((L, li) => {
  L.len = 0;
  for (let i = 0; i < L.P.length - 1; i++) {
    const a = i === 0 ? endV.get(L.P[0]) : getV(L.P[i]), b = i + 1 === L.P.length - 1 ? endV.get(L.P.at(-1)) : getV(L.P[i + 1]); if (a === b) continue;
    const l = Math.hypot(L.P[i + 1][0] - L.P[i][0], L.P[i + 1][1] - L.P[i][1]); L.len += l;
    const m = [(L.P[i][0] + L.P[i + 1][0]) / 2, (L.P[i][1] + L.P[i + 1][1]) / 2];
    const d = Math.min(dMask(...L.P[i]), dMask(...m), dMask(...L.P[i + 1]));
    const c = l * (1 + Math.min(5, (Math.max(0, d - 6) / 3) ** 2)) * (L.type === "庭園路" ? 1.5 : 1);
    (adjV.get(a) || adjV.set(a, []).get(a)).push([b, c, li, l]); (adjV.get(b) || adjV.set(b, []).get(b)).push([a, c, li, l]);
  }
});
const WP = {};
const WW = { W0: [-330, -65], W1: [-500, 325], W2: [384, 617], W3: [475, 663], W4: [202, 559], W5: [80, 44] };
const seq = (process.env.SEQ || 'W0,w-475:321,w-382:420,w-366:540,w-300:735,W2,W3,W4,w140:300,w33:267,w8:158,w95:44,W0').split(',').map((k) => (WW[k] ? WW[k] : k[0] === 'w' ? k.slice(1).split(':').map(Number) : tf(k.split(':').map(Number))));
if (process.env.DBG) { const [qx, qz] = process.env.DBG.split(':').map(Number); V.forEach((p, k) => { if (Math.hypot(p[0] - qx, p[1] - qz) < 12) console.log('V', k, p.map((v) => v.toFixed(1)).join(','), (adjV.get(k) || []).map(([o, c, li]) => o + '(' + V[o].map(Math.round).join(',') + ' c' + c.toFixed(0) + ' ' + lines[li].w + ')').join(' ')); }); }
const nearestV = ([x, z]) => { let b = -1, bd = 1e9; V.forEach((p, k) => { if (!adjV.has(k)) return; const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; b = k; } }); return [b, bd]; };
const pathV = [], usedLines = new Set(), usedV = new Set();
for (let w = 0; w < seq.length - 1; w++) {
  const [s0, d0] = nearestV(seq[w]), [s1, d1] = nearestV(seq[w + 1]);
  const dist = new Map([[s0, 0]]), prev = new Map(), pq = [[0, s0]];
  while (pq.length) { pq.sort((a, b) => b[0] - a[0]); const [d, k] = pq.pop(); if (k === s1) break; if (d > dist.get(k)) continue; for (const [o, c, li, l] of adjV.get(k) || []) { const nd = d + c * (usedV.has(o) && o !== s1 ? 50 : 1); if (nd < (dist.get(o) ?? Infinity)) { dist.set(o, nd); prev.set(o, [k, li]); pq.push([nd, o]); } } }
  if (!prev.has(s1) && s0 !== s1) { console.log('leg', w, 'unreachable'); continue; }
  const leg = []; for (let k = s1; k !== s0; k = prev.get(k)[0]) { leg.unshift(k); usedLines.add(prev.get(k)[1]); }
  for (const k of leg) usedV.add(k);
  if (!pathV.length) pathV.push(s0);
  pathV.push(...leg);
  console.log('leg', w, 'snap', d0.toFixed(1), d1.toFixed(1), 'verts', leg.length);
}
const route = [...usedLines].map((li) => ({ li }));
// 道路網に入っているか
const inNet = (L) => { if (L.isNew) return false; const m = L.P[Math.floor(L.P.length / 2)]; return AMA.roads.some((R) => R.p.some((q) => Math.hypot(q[0] - m[0], q[1] - m[1]) < 3)); };
let total = 0; const missing = [];
const pts = pathV.map((k) => V[k]);
for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
for (const { li } of route) { const L = lines[li]; if (!inNet(L)) missing.push(L); }
console.log('route length', total.toFixed(0), 'lines', route.length, 'not in network', missing.length, missing.map((L) => L.w + ' ' + L.type + ' ' + L.len.toFixed(0)).join(' | '));
let off = 0; for (const p of pts) off = Math.max(off, dMask(...p)); console.log('max dist from blue dots', off.toFixed(1));
fs.writeFileSync(S + '/sl_route.json', JSON.stringify({ pts, missing: missing.map((L) => L.P.map(([x, z]) => [LAT0 - z / KZ, LON0 + x / KX])), newroads: [...usedLines].map((li) => lines[li]).filter((L) => L.isNew).map((L) => L.P) }));
