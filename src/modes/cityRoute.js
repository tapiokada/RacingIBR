// 南横浜・尼崎の道路網（実測の折れ線）の上の場所と道のり：依頼・店・名所の位置を「座標にいちばん近い道」から決め、道のりから制限時間を計算する。
// 道の形が変わっても（折れ線を作り直しても）座標だけを持つデータはそのまま使える。DOM を使わない（tools/city_story_test.mjs からも読む）
import AMA from '../data/amagasaki.js';
import YK from '../data/yokohama.js';
import { amagasakiCorridor, amaNearestRoad } from '../render/amagasaki.js';
import { yokohamaCorridor, yokoNearestRoad, yokoH } from '../render/yokohama.js';

const DEF = {
  amagasaki: { D: AMA, corr: amagasakiCorridor, near: amaNearestRoad, h: () => 0 },
  yokohama: { D: YK, corr: yokohamaCorridor, near: yokoNearestRoad, h: yokoH },
};
export const isCity = (area) => !!DEF[area];
export const cityCorridor = (area) => DEF[area].corr();
const G = 12, key = (gx, gz) => gx * 100003 + gz, graphs = {};

// 道の点をつないだグラフ（はじめて使うときに作る。約 50ms）
export function cityGraph(area) {
  if (graphs[area]) return graphs[area];
  const { D, corr } = DEF[area], C = corr(), P = [], E = [], grid = new Map();
  const add = (a, b, w) => { E[a].push([b, w]); E[b].push([a, w]); };
  D.roads.forEach((R, r) => R.p.forEach((q, i) => {
    const k = P.push({ x: q[0], z: q[1], hw: q[2], y: q[4] || 0, r, end: i === 0 || i === R.p.length - 1 }) - 1; E.push([]);
    if (i) add(k, k - 1, Math.hypot(q[0] - P[k - 1].x, q[1] - P[k - 1].z));
    const g = key(Math.floor(q[0] / G), Math.floor(q[1] / G)); (grid.get(g) || grid.set(g, []).get(g)).push(k);
  }));
  const near = (x, z, rad) => { const out = [], m = Math.ceil(rad / G), gx = Math.floor(x / G), gz = Math.floor(z / G); for (let a = -m; a <= m; a++) for (let b = -m; b <= m; b++) for (const k of grid.get(key(gx + a, gz + b)) || []) if (Math.hypot(P[k].x - x, P[k].z - z) <= rad) out.push(k); return out; };
  // 道と道のつなぎ：端の点から、ほかの道のいちばん近い点へ（道の幅の中・同じ高さ・間に分離帯なし）
  const clear = (a, b) => { for (const t of [0.25, 0.5, 0.75]) { C.levelY = a.y; if (C.query(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t).d > 0.2) return false; } return true; };
  const link = (k, cand) => { const best = new Map(); for (const j of cand) { const a = P[k], b = P[j]; if (b.r === a.r || Math.abs(a.y - b.y) > 0.8) continue; const d = Math.hypot(a.x - b.x, a.z - b.z), o = best.get(b.r); if ((!o || d < o[1]) && clear(a, b)) best.set(b.r, [j, d]); } for (const [j, d] of best.values()) add(k, j, d); };
  P.forEach((p, k) => { if (p.end) link(k, near(p.x, p.z, p.hw + 7)); });
  for (const [x, z, r] of D.junctions || []) { const c = near(x, z, r + 1); if (c.length) { let b = c[0]; for (const j of c) if (Math.hypot(P[j].x - x, P[j].z - z) < Math.hypot(P[b].x - x, P[b].z - z)) b = j; link(b, c); } }
  return (graphs[area] = { P, E, near });
}
const nearestNode = (g, x, z) => { let c = [], r = 15; while (!c.length && r < 400) { c = g.near(x, z, r); r *= 2; } let b = c[0]; for (const k of c) if (Math.hypot(g.P[k].x - x, g.P[k].z - z) < Math.hypot(g.P[b].x - x, g.P[b].z - z)) b = k; return b; };

// a → b の最短の道のり（車 1 台分ほどの細い道は 1.7 倍に数えて、広い道を選ぶ）。戻り値 { pts: [{x,z,hw,y}], dist } か null（つながっていない）
export function cityRoute(area, a, b) {
  const g = cityGraph(area), s = nearestNode(g, a.x, a.z), t = nearestNode(g, b.x, b.z);
  const D = new Float64Array(g.P.length).fill(Infinity), prev = new Int32Array(g.P.length).fill(-1), H = [[0, s]];
  D[s] = 0;
  const pop = () => { const top = H[0], l = H.pop(); if (H.length) { let i = 0; H[0] = l; for (;;) { let c = 2 * i + 1; if (c >= H.length) break; if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++; if (H[c][0] >= H[i][0]) break; [H[c], H[i]] = [H[i], H[c]]; i = c; } } return top; };
  const push = (x) => { H.push(x); let i = H.length - 1; while (i) { const p = (i - 1) >> 1; if (H[p][0] <= H[i][0]) break; [H[p], H[i]] = [H[i], H[p]]; i = p; } };
  while (H.length) {
    const [d, u] = pop();
    if (u === t) break;
    if (d > D[u]) continue;
    for (const [v, w0] of g.E[u]) { const m = Math.min(g.P[u].hw, g.P[v].hw), w = m < 2.6 && g.P[u].r === g.P[v].r ? w0 * 1.7 : w0; if (d + w < D[v]) { D[v] = d + w; prev[v] = u; push([D[v], v]); } }
  }
  if (!Number.isFinite(D[t])) return null;
  const pts = []; for (let k = t; k >= 0; k = prev[k]) pts.unshift(g.P[k]);
  return { pts, dist: pts.reduce((l, q, i) => l + (i ? Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z) : 0), 0) };
}

// 座標 → 止まれる場所：いちばん近い地上の道の、左側の車線の端（縁から約 1.5m。分離帯に近すぎれば縁へ寄せる）。h：道の向き（flip で反対）
export function citySpot(area, { x, z, flip = false }) {
  const { near, corr, h: H } = DEF[area], p = near(x, z), C = corr(), h = p.h + (flip ? Math.PI : 0), lx = Math.cos(h), lz = -Math.sin(h);
  let best = null;
  C.levelY = p.y ?? 0;
  for (let o = Math.max(0, p.hw - 1.4); o >= -p.hw; o -= 0.3) { const q = C.query(p.x + lx * o, p.z + lz * o); if (!best || q.d < best.d - 0.01) best = { o, d: q.d }; if (q.d <= -1.5) { best = { o, d: q.d }; break; } }
  const sx = p.x + lx * best.o, sz = p.z + lz * best.o;
  return { x: sx, z: sz, h, y: area === 'yokohama' ? H(sx, sz) : 0, hw: p.hw, clear: -best.d };
}
