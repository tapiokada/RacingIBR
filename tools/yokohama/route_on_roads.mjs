// 赤線（位置合わせ済みの座標）に沿って、道路中心線（全幅員・地上）の上の閉じた経路を作る
// 本牧：DS=20 node route_on_roads.mjs <rdcl16> honmoku_red.json out.json 150 / 横浜GP：EXTRA='[[[-10606,24206],[-10520,24214],[-10428,24228]]]' DS=10 node route_on_roads.mjs <rdcl16> gp_waypoints.json out.json 60（経由点を手で置いたもの）
// usage: node route.mjs <rdcl dir> <red.json> <out.json> [step]
import fs from 'fs'; import path from 'path';
const [dir, redF, outF, stepS] = process.argv.slice(2); const STEP = +(stepS || 150);
const LAT0 = 35.672, LON0 = 139.755, KX = Math.cos(LAT0 * Math.PI / 180) * 111320, KZ = 110574;
const toXZ = ([lo, la]) => [(lo - LON0) * KX, -(la - LAT0) * KZ];
const RED = JSON.parse(fs.readFileSync(redF));
const [rx0, rz0, rx1, rz1] = [Math.min(...RED.map((p) => p[0])) - 300, Math.min(...RED.map((p) => p[1])) - 300, Math.max(...RED.map((p) => p[0])) + 300, Math.max(...RED.map((p) => p[1])) + 300];
const dRed = (x, z) => { let b = 1e9; for (let i = 0; i < RED.length - 1; i++) { const [ax, az] = RED[i], [bx, bz] = RED[i + 1], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); b = Math.min(b, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return b; };
const lines = [];
const seen = new Set();
for (const f of fs.readdirSync(dir)) { let j; try { j = JSON.parse(fs.readFileSync(path.join(dir, f))); } catch { continue; }
  for (const F of j.features) { const g = F.geometry, p = F.properties; if (!g) continue; const ls = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    if (p.type === '徒歩道' || p.type === '石段' || p.state === 'トンネル' || (p.lvOrder || 0) >= 1 || p.rdCtg === '高速自動車国道等') continue;
    for (const l of ls) { const P = l.map(toXZ); if (!P.some(([x, z]) => x > rx0 && x < rx1 && z > rz0 && z < rz1)) continue; const key = JSON.stringify(P[0]) + JSON.stringify(P.at(-1)); if (seen.has(key)) continue; seen.add(key); const Q = [P[0]]; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], [bx, bz] = P[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 10); for (let k = 1; k <= n; k++) Q.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); }
      lines.push({ P: Q, w: p.rnkWidth }); } } }
if (process.env.EXTRA) for (const P of JSON.parse(process.env.EXTRA)) { const Q = [P[0]]; for (let i = 1; i < P.length; i++) { const [ax, az] = P[i - 1], [bx, bz] = P[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 10); for (let k = 1; k <= n; k++) Q.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]); } lines.push({ P: Q, w: '3m-5.5m未満' }); }
// グラフ：線の端点（1m で丸め）と頂点
const nodes = new Map(), xy = [], adj = [];
const nid = (x, z) => { const k = Math.round(x) + ',' + Math.round(z); if (!nodes.has(k)) { nodes.set(k, xy.length); xy.push([x, z]); adj.push([]); } return nodes.get(k); };
const nodeW = [];
for (const L of lines) {
  const wpen = L.w === '3m未満' ? 2.5 : L.w === '3m-5.5m未満' ? 1.3 : 1;
  for (let i = 0; i < L.P.length - 1; i++) { const a = nid(...L.P[i]), b = nid(...L.P[i + 1]); const [ax, az] = L.P[i], [bx, bz] = L.P[i + 1], len = Math.hypot(bx - ax, bz - az);
    const d = Math.max(dRed(ax, az), dRed(bx, bz), dRed((ax + bx) / 2, (az + bz) / 2)); const c = len * wpen * (1 + (d / (+process.env.DS || 20)) ** 2) * (d > (+process.env.DMAX || 80) ? 30 : 1);
    adj[a].push([b, c, len]); adj[b].push([a, c, len]); nodeW[a] = Math.min(nodeW[a] ?? 9, wpen); nodeW[b] = Math.min(nodeW[b] ?? 9, wpen); } }
// 近い端点どうし（2m 以内）をつなぐ
const G = new Map(); xy.forEach(([x, z], i) => { const k = Math.floor(x / 4) * 7919 + Math.floor(z / 4); (G.get(k) || G.set(k, []).get(k)).push(i); });
xy.forEach(([x, z], i) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of G.get((Math.floor(x / 4) + a) * 7919 + Math.floor(z / 4) + b) || []) if (j > i && Math.hypot(xy[j][0] - x, xy[j][1] - z) < (+process.env.JOIN || 4)) { adj[i].push([j, 1, 0]); adj[j].push([i, 1, 0]); } });
{ const lineOf = []; let li = 0; for (const L of lines) { for (const q of L.P) lineOf[nid(...q)] ??= li; li++; }
  for (const L of lines) for (const e of [L.P[0], L.P.at(-1)]) { const i = nid(...e), [x, z] = e; let bj = -1, bd = +process.env.TJ || 8;
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) for (const j of G.get((Math.floor(x / 4) + a) * 7919 + Math.floor(z / 4) + b) || []) if (lineOf[j] !== lineOf[i]) { const d = Math.hypot(xy[j][0] - x, xy[j][1] - z); if (d < bd) { bd = d; bj = j; } }
    if (bj >= 0) { adj[i].push([bj, bd + 1, bd]); adj[bj].push([i, bd + 1, bd]); } } }
function dijkstra(s, t) { const dist = new Float64Array(xy.length).fill(Infinity), prev = new Int32Array(xy.length).fill(-1); dist[s] = 0; const H = [[0, s]];
  while (H.length) { let bi = 0; for (let i = 1; i < H.length; i++) if (H[i][0] < H[bi][0]) bi = i; const [d, u] = H.splice(bi, 1)[0]; if (d > dist[u]) continue; if (u === t) break; for (const [v, c] of adj[u]) if (d + c < dist[v]) { dist[v] = d + c; prev[v] = u; H.push([dist[v], v]); } }
  const p = []; for (let u = t; u >= 0; u = prev[u]) p.unshift(u); return p; }
// 経由点：赤線を STEP m ごとに。一番近い（赤線から 25m 以内の）節点
const wp = []; { let acc = 0; for (let i = 0; i < RED.length - 1; i++) { const [ax, az] = RED[i], [bx, bz] = RED[i + 1], l = Math.hypot(bx - ax, bz - az); for (let s = (STEP - acc) % STEP; s < l; s += STEP) wp.push([ax + (bx - ax) * s / l, az + (bz - az) * s / l]); acc = (acc + l) % STEP; } }
const snap = ([x, z]) => { let b = -1, bd = 1e9; xy.forEach(([u, v], i) => { if (!adj[i].length) return; const d = Math.hypot(u - x, v - z) + ((nodeW[i] ?? 1) - 1) * (+process.env.SW || 4); if (d < bd) { bd = d; b = i; } }); return b; };
const W = wp.map(snap); W.push(W[0]);
let route = [W[0]]; for (let k = 0; k < W.length - 1; k++) { const p = dijkstra(W[k], W[k + 1]); route.push(...p.slice(1)); if (process.env.DBG) { let l = 0; for (let q = 1; q < p.length; q++) l += Math.hypot(xy[p[q]][0] - xy[p[q - 1]][0], xy[p[q]][1] - xy[p[q - 1]][1]); console.log('leg', k, xy[W[k]].map(Math.round), '→', xy[W[k + 1]].map(Math.round), 'path', l.toFixed(0), 'straight', Math.hypot(xy[W[k+1]][0]-xy[W[k]][0], xy[W[k+1]][1]-xy[W[k]][1]).toFixed(0)); } }
console.log('raw route', route.length, 'nodes');
// 行って戻る枝（同じ節点に戻る短い寄り道）を除く
for (let changed = true; changed;) { changed = false; const last = new Map(); for (let i = 0; i < route.length; i++) { const u = route[i]; if (last.has(u) && i < route.length - 1) { const j = last.get(u); let L = 0; for (let k = j; k < i; k++) L += Math.hypot(xy[route[k + 1]][0] - xy[route[k]][0], xy[route[k + 1]][1] - xy[route[k]][1]); let pal = true; for (let k = 0; j + k < i - k; k++) if (route[j + k] !== route[i - k]) { pal = false; break; } if (pal && i - j < route.length / 2) { if (process.env.DBG) console.log('cut', j, i, L.toFixed(0), xy[u].map(Math.round)); route.splice(j, i - j); changed = true; break; } } last.set(u, i); } }
const P = route.map((i) => xy[i].map((v) => Math.round(v * 10) / 10));
let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
const dd = P.map(([x, z]) => dRed(x, z)).sort((a, b) => a - b);
console.log('waypoints', W.length - 1, 'route nodes', P.length, 'length', L.toFixed(0), 'm  dist to red: median', dd[dd.length >> 1].toFixed(1), 'max', dd.at(-1).toFixed(1));
fs.writeFileSync(outF, JSON.stringify(P));
