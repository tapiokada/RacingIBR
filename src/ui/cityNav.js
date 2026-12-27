// 街（南横浜・尼崎）の道のつながりと行き先ナビ（提案 C3）。DOM・three を使わない（node の試験 tools/city_nav_test.mjs からも使う）
//   const nav = new CityNav('yokohama');
//   nav.setTarget({ x, z, label })  行き先を決める（道順を引く）／ nav.clear() 解除 ／ nav.active 案内中か
//   nav.update(car, dt)  毎フレーム。戻り値 'arrive'（着いた）・'reroute'（引き直した）・null
//   nav.route { pts, s, len, turns } ／ nav.remain 残り [m] ／ nav.next { dist, ang, kind, name } 次の曲がり角（無ければ目的地）
import YK from '../data/yokohama.js';
import AMA from '../data/amagasaki.js';
import { streetAt } from '../data/cityStreets.js';
import { cityHas } from '../data/cityFeatures.js';

export const CITY_DATA = { yokohama: YK, amagasaki: AMA };
const JOIN = 1; // 同じ節とみなす端点の距離 [m]
const CELL = 16;
const key = (x, z) => Math.floor(x / CELL) * 73856093 ^ Math.floor(z / CELL) * 19349663;

// ===== 道のグラフ：道路の端点（1m 以内は同じ点）が節、道路が辺 =====
// 端が別の道の途中に触れている所（T字路・細い連絡路）は、その道を途中で切って節にする。離れた固まりどうしは、道幅の中で重なっている所だけつなぐ
export class RoadGraph {
  constructor(roads, medians = [], { lanes = false } = {}) { // lanes：車1台ぶんの路地（幅 4m 未満）を強く避ける
    this.lanes = lanes;
    this.med = medians.flatMap((M) => M.slice(1).map((q, i) => [M[i], q])); this.cross = new Map();
    const P = roads.map((R) => R.p.map((q) => ({ x: q[0], z: q[1], hw: q[2], y: q[4] || 0 })));
    const cut = P.map((p) => new Map([[0, -1], [p.length - 1, -1]])); // 道ごとの切る所：点の番号 → 節
    this.nodes = [];
    const ng = new Map(), near = (g, x, z, f) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const v of g.get(key(x + a * CELL, z + b * CELL)) || []) f(v); };
    const put = (g, x, z, v) => { const k = key(x, z), a = g.get(k); if (a) a.push(v); else g.set(k, [v]); };
    const nodeAt = (q) => {
      let best = -1, bd = JOIN;
      near(ng, q.x, q.z, (i) => { const n = this.nodes[i], d = Math.hypot(n.x - q.x, n.z - q.z); if (d <= bd && Math.abs(n.y - q.y) < 2) { bd = d; best = i; } });
      if (best < 0) { best = this.nodes.length; this.nodes.push({ x: q.x, z: q.z, y: q.y, hw: q.hw, out: [], deg: 0 }); put(ng, q.x, q.z, best); }
      return best;
    };
    P.forEach((p, r) => { for (const i of [0, p.length - 1]) { const n = nodeAt(p[i]); cut[r].set(i, n); this.nodes[n].deg++; this.nodes[n].hw = Math.max(this.nodes[n].hw, p[i].hw); } });
    const pg = new Map(); this.pg = pg;
    P.forEach((p, r) => p.forEach((q, i) => put(pg, q.x, q.z, [r, i])));
    const alias = new Map(), al = (n) => { while (alias.has(n)) n = alias.get(n); return n; };
    const join = (n, r, i) => { const t = cut[r].get(i); if (t == null || t < 0) cut[r].set(i, n); else if (al(t) !== al(n)) alias.set(al(t), al(n)); };
    // 行き止まりの端 → 触れている別の道の途中
    P.forEach((p, r) => { for (const i of [0, p.length - 1]) {
      const n = cut[r].get(i); if (this.nodes[n].deg > 1) continue;
      const q = p[i]; let best = null, bd = 1e9;
      near(pg, q.x, q.z, ([r2, i2]) => { if (r2 === r) return; const t = P[r2][i2], d = Math.hypot(t.x - q.x, t.z - q.z); if (d < bd && d < Math.min(10, Math.max(t.hw, q.hw) * 0.95) && Math.abs(t.y - q.y) < 1.2) { bd = d; best = [r2, i2]; } });
      if (best) join(n, ...best);
    } });
    // 継ぎ目がずれている節どうし（道幅の中で重なっていて、1本の道で直接つながっていない）
    const adj = new Set(); P.forEach((p, r) => { const a = al(cut[r].get(0)), b = al(cut[r].get(p.length - 1)); adj.add(`${a}_${b}`); adj.add(`${b}_${a}`); });
    this.nodes.forEach((n, i) => near(ng, n.x, n.z, (j) => {
      const m = this.nodes[j]; if (j <= i || al(i) === al(j) || adj.has(`${i}_${j}`)) return;
      if (Math.hypot(m.x - n.x, m.z - n.z) < Math.min(5, Math.min(m.hw, n.hw) * 0.6) && Math.abs(m.y - n.y) < 1) alias.set(al(j), al(i));
    }));
    // まだ離れている固まり：道幅が重なる一番近い所でつなぐ
    const par = P.map((_, i) => i), root = (i) => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    const byNode = new Map(); cut.forEach((m, r) => { for (const n of m.values()) { const a = al(n); if (byNode.has(a)) par[root(r)] = root(byNode.get(a)); else byNode.set(a, r); } });
    const size = new Map(); P.forEach((p, r) => size.set(root(r), (size.get(root(r)) || 0) + p.length));
    const big = [...size].sort((a, b) => b[1] - a[1])[0][0], cand = [];
    P.forEach((p, r) => { if (root(r) === root(big)) return; p.forEach((q, i) => near(pg, q.x, q.z, ([r2, i2]) => { if (root(r2) === root(r)) return; const t = P[r2][i2], d = Math.hypot(t.x - q.x, t.z - q.z); if (d < Math.min(8, (t.hw + q.hw) * 0.5) && Math.abs(t.y - q.y) < 1.2) cand.push([d, r, i, r2, i2]); })); });
    for (const [, r, i, r2, i2] of cand.sort((a, b) => a[0] - b[0])) {
      if (root(r) === root(r2)) continue;
      par[root(r)] = root(r2);
      let n = cut[r].get(i); if (n == null) { n = this.nodes.length; const q = P[r][i]; this.nodes.push({ x: q.x, z: q.z, y: q.y, hw: q.hw, out: [], deg: 1 }); cut[r].set(i, n); }
      join(n, r2, i2);
    }
    // 辺
    this.edges = []; this.byRoad = [];
    P.forEach((p, r) => {
      const ks = [...cut[r].keys()].sort((a, b) => a - b), list = [];
      for (let k = 0; k + 1 < ks.length; k++) {
        const i0 = ks[k], i1 = ks[k + 1], pts = p.slice(i0, i1 + 1), s = [0];
        for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
        const e = { id: this.edges.length, r, i0, pts, s, len: s.at(-1), a: al(cut[r].get(i0)), b: al(cut[r].get(i1)), hw: pts.reduce((m, q) => m + q.hw, 0) / pts.length, wrong: [false, false] };
        this.edges.push(e); list.push(e);
        this.nodes[e.a].out.push([e.id, 0]); this.nodes[e.b].out.push([e.id, 1]);
      }
      this.byRoad.push(list);
    });
    this.findOneWay(P);
  }

  // 中央で分かれた道（同じ幅の2本が並ぶ）：左側通行なので、右側にもう1本がある向きだけが順方向。反対は遠回りでも避ける
  findOneWay(P) {
    for (const e of this.edges) {
      if (e.len < 30 || e.hw < 3.2) continue;
      let L = 0, R = 0, n = 0;
      for (let i = 1; i < e.pts.length - 1; i += 3) {
        const q = e.pts[i], a = e.pts[i - 1], b = e.pts[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, tx = (b.x - a.x) / l, tz = (b.z - a.z) / l;
        let left = false, right = false; n++;
        for (let gx = -2; gx <= 2; gx++) for (let gz = -2; gz <= 2; gz++) for (const [r2, i2] of this.pg.get(key(q.x + gx * CELL, q.z + gz * CELL)) || []) {
          if (r2 === e.r) continue;
          const t = P[r2][i2], dx = t.x - q.x, dz = t.z - q.z; if (Math.abs(dx * tx + dz * tz) > 3) continue;
          const lat = -dx * tz + dz * tx, gap = Math.abs(lat) - t.hw - q.hw; if (gap < -1 || gap > 26 || Math.min(t.hw, q.hw) / Math.max(t.hw, q.hw) < 0.75) continue;
          const u = P[r2][Math.max(0, i2 - 1)], v = P[r2][Math.min(P[r2].length - 1, i2 + 1)], m = Math.hypot(v.x - u.x, v.z - u.z) || 1;
          if (Math.abs((v.x - u.x) * tx + (v.z - u.z) * tz) / m < 0.96) continue;
          if (lat > 0) right = true; else left = true;
        }
        L += left; R += right;
      }
      if (R > n * 0.7 && L < n * 0.2) e.wrong[1] = true;
      if (L > n * 0.7 && R < n * 0.2) e.wrong[0] = true;
    }
  }

  // 一番近い辺の上の点。h（向き）・y（高さ）があれば、向きの合う道・同じ高さの道を選ぶ
  project(x, z, { h = null, y = null } = {}) {
    let best = null, bs = 1e9;
    for (let ring = 0; ring < 40 && (!best || ring * CELL < bs + CELL); ring++) for (let a = -ring; a <= ring; a++) for (let b = -ring; b <= ring; b++) {
      if (Math.max(Math.abs(a), Math.abs(b)) !== ring) continue;
      for (const [r, i] of this.pg.get(key(x + a * CELL, z + b * CELL)) || []) {
        const e = this.byRoad[r].find((E) => i >= E.i0 && i < E.i0 + E.pts.length); if (!e) continue;
        const k = i - e.i0, q = e.pts[k]; if (y != null && Math.abs(q.y - y) > 3) continue;
        let d = Math.hypot(q.x - x, q.z - z);
        if (h != null) { const u = e.pts[Math.max(0, k - 1)], v = e.pts[Math.min(e.pts.length - 1, k + 1)], m = Math.hypot(v.x - u.x, v.z - u.z) || 1; d += 6 * (1 - Math.abs((v.x - u.x) * Math.sin(h) + (v.z - u.z) * Math.cos(h)) / m); }
        if (d < bs) { bs = d; best = { e, k, d: Math.hypot(q.x - x, q.z - z), x: q.x, z: q.z, y: q.y, hw: q.hw }; }
      }
    }
    return best || (y != null ? this.project(x, z, { h }) : null);
  }

  // 辺 e を dir（0：a→b、1：b→a）に走るときの、入口・出口の向き（端から 12m の平均）
  dirAt(e, dir, end) {
    const n = e.pts.length, last = end ? n - 1 : 0, i0 = dir ? n - 1 - last : last; let j = i0;
    const step = i0 === 0 ? 1 : -1; while (j + step >= 0 && j + step < n && Math.abs(e.s[j] - e.s[i0]) < 12) j += step;
    const A = e.pts[i0], B = e.pts[j], l = Math.hypot(B.x - A.x, B.z - A.z) || 1, sg = end ? -1 : 1;
    return [sg * (B.x - A.x) / l, sg * (B.z - A.z) / l];
  }

  // 曲がるときに中央分離帯（当たり判定がある）を横切るか：手前 14m の左の車線 → 交差点 → 先 16m の左の車線。短い辺が続く交差点では厳しめに出るので、禁止ではなく 1.5km 分の遠回りと同じ扱い
  overMedian(e, dir, e2, d2) {
    const k = `${e.id * 2 + dir}_${e2.id * 2 + d2}`; let v = this.cross.get(k); if (v != null) return v;
    const lane = (E, d, end, len) => { // 端から len [m] の所の、左の車線
      const i0 = (end ? !d : d) ? E.pts.length - 1 : 0, st = i0 ? -1 : 1; let i = i0; while (E.pts[i + st] && Math.abs(E.s[i] - E.s[i0]) < len) i += st;
      const [tx, tz] = this.dirAt(E, d, end), q = E.pts[i], o = Math.min(q.hw * 0.5, 4); return [q.x + tz * o, q.z - tx * o];
    };
    const nd = this.nodes[dir ? e.a : e.b], N = [nd.x, nd.z], A = lane(e, dir, true, 14), B = lane(e2, d2, false, 16);
    const w = (u, p, q) => (p[0] - u[0]) * (q[1] - u[1]) - (p[1] - u[1]) * (q[0] - u[0]), hit = (p, q, a, b) => w(p, q, a) * w(p, q, b) < 0 && w(a, b, p) * w(a, b, q) < 0;
    nd.med ||= this.medNear(nd); // 節の近くの中央分離帯だけを1回だけ選ぶ
    v = nd.med.some(([a, b]) => (hit(A, N, a, b) || hit(N, B, a, b)));
    this.cross.set(k, v); return v;
  }

  medNear(nd) {
    if (!this.mg) { this.mg = new Map(); for (const M of this.med) { const k = `${Math.floor(M[0][0] / 60)}_${Math.floor(M[0][1] / 60)}`, l = this.mg.get(k); if (l) l.push(M); else this.mg.set(k, [M]); } }
    const out = [], cx = Math.floor(nd.x / 60), cz = Math.floor(nd.z / 60);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const M of this.mg.get(`${cx + i}_${cz + j}`) || []) { const a = M[0]; if (Math.abs(a[0] - nd.x) < 60 && Math.abs(a[1] - nd.z) < 60 && Math.abs((a[2] || 0) - nd.y) < 3) out.push(M); }
    return out;
  }

  // 道順（ダイクストラ法。状態＝辺と向き）。Uターン（150°を超える折り返し）はしない。曲がる回数・細い道・逆向きの車線は少し遠回りでも避ける
  // from：{ x, z, h, y }（h があれば、今向いている方へ出る）。戻り値：{ pts:[[x,z]], s, len, turns, uturn（今の向きでは行けず、反対へ出る） } ／ null
  route(from, to) {
    const A = this.project(from.x, from.z, from), B = this.project(to.x, to.z, to); if (!A || !B) return null;
    let fwd = null;
    if (from.h != null) { const u = A.e.pts[Math.max(0, A.k - 1)], v = A.e.pts[Math.min(A.e.pts.length - 1, A.k + 1)]; fwd = (v.x - u.x) * Math.sin(from.h) + (v.z - u.z) * Math.cos(from.h) >= 0 ? 0 : 1; }
    let R = null, uturn = false;
    if (fwd == null) R = this.search(A, B, [0, 1]);
    else { R = this.search(A, B, [fwd]); if (!R) { R = this.search(A, B, [1 - fwd]); uturn = !!R; } }
    if (!R) return null;
    const pts = [], legs = []; // legs：辺の境目（曲がり角の候補）の点の番号と、そこでの分かれ道の数
    R.forEach(({ e, dir, k0, k1 }, n) => {
      if (n) legs.push([pts.length - 1, this.nodes[dir ? e.b : e.a].out.length]);
      for (let k = k0; dir ? k >= k1 : k <= k1; k += dir ? -1 : 1) { const q = e.pts[k], l = pts.at(-1); if (l && Math.hypot(l[0] - q.x, l[1] - q.z) < 0.3) continue; pts.push([q.x, q.z, q.hw, q.y]); }
    });
    const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const out = { pts, s, len: s.at(-1), uturn, legs: R };
    out.turns = this.turnsOf(out, legs);
    return out;
  }

  search(A, B, dirs) {
    for (const d of dirs) if (A.e === B.e && (d ? B.k <= A.k : B.k >= A.k)) return [{ e: A.e, dir: d, k0: A.k, k1: B.k }];
    const n = this.edges.length * 2, cost = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    const heap = []; // [コスト, 状態]
    const push = (c, v) => { let i = heap.length; heap.push([c, v]); while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= c) break; heap[i] = heap[p]; i = p; } heap[i] = [c, v]; };
    const pop = () => { const top = heap[0], x = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= x[0]) break; heap[i] = heap[c]; i = c; } heap[i] = x; } return top; };
    const K = (e, dir) => (e.wrong[dir] ? 6 : 1) * (this.lanes && e.hw < 2 ? 4 : e.hw < 3 ? 1.6 : e.hw < 4 ? 1.25 : 1);
    let best = Infinity, bestV = -1;
    for (const d of dirs) { const v = A.e.id * 2 + d; cost[v] = (d ? A.e.s[A.k] : A.e.len - A.e.s[A.k]) * K(A.e, d); push(cost[v], v); }
    while (heap.length) {
      const [c, v] = pop(); if (done[v]) continue; done[v] = 1; if (c >= best) break;
      const e = this.edges[v >> 1], dir = v & 1, nd = this.nodes[dir ? e.a : e.b], [dx, dz] = this.dirAt(e, dir, true);
      for (const [id2, d2] of nd.out) {
        if (id2 === e.id) continue;
        const e2 = this.edges[id2], [ex, ez] = this.dirAt(e2, d2, false), cs = dx * ex + dz * ez; if (cs < -0.866 && e.len > 6 && e2.len > 6) continue;
        const t = c + (1 - cs) * 25 * (nd.out.length > 2 ? 1 : 0) + (cs < 0.85 && this.overMedian(e, dir, e2, d2) ? 1500 : 0), v2 = id2 * 2 + d2;
        if (e2 === B.e) { const g = t + (d2 ? e2.len - e2.s[B.k] : e2.s[B.k]) * K(e2, d2); if (g < best) { best = g; bestV = v; this.goalDir = d2; } }
        const c2 = t + e2.len * K(e2, d2); if (c2 < cost[v2]) { cost[v2] = c2; prev[v2] = v; push(c2, v2); }
      }
    }
    if (bestV < 0) return null;
    const list = [{ e: B.e, dir: this.goalDir, k0: this.goalDir ? B.e.pts.length - 1 : 0, k1: B.k }];
    for (let v = bestV; v >= 0; v = prev[v]) { const e = this.edges[v >> 1], d = v & 1, first = prev[v] < 0; list.unshift({ e, dir: d, k0: first ? A.k : d ? e.pts.length - 1 : 0, k1: d ? 0 : e.pts.length - 1 }); }
    return list;
  }

  // 曲がり角：分かれ道のある節で、手前 15m と先 18m の向きが 32°以上変わる所（30m 以内に続く節は 1 つにまとめる）
  turnsOf(R, legs) {
    const { pts, s } = R, at = (d) => pointAt(R, d), out = [];
    const dirBetween = (a, b) => { const p = at(a), q = at(b), l = Math.hypot(q.x - p.x, q.z - p.z) || 1; return [(q.x - p.x) / l, (q.z - p.z) / l]; };
    const C = legs.filter(([, n]) => n > 2).map(([i]) => s[i]);
    for (let i = 0; i < C.length;) {
      let j = i; while (j + 1 < C.length && C[j + 1] - C[j] < 26 && C[j + 1] - C[i] < 45) j++;
      const a = dirBetween(C[i] - 16, C[i] - 3), b = dirBetween(C[j] + 5, C[j] + 20), ang = Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) * 180 / Math.PI;
      if (C[j] + 6 < R.len && Math.abs(ang) > 32) out.push({ s: (C[i] + C[j]) / 2, ang, kind: Math.abs(ang) < 55 ? (ang > 0 ? '右斜め' : '左斜め') : ang > 0 ? '右折' : '左折' });
      i = j + 1;
    }
    return out;
  }
}
// 道順の距離 d の点と向き
export function pointAt(R, d) {
  const { pts, s } = R; d = Math.max(0, Math.min(R.len, d));
  let a = 0, b = s.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (s[m] <= d) a = m; else b = m; }
  if (b < 0 || !pts[b]) return { x: pts[0][0], z: pts[0][1], i: 0, tx: 0, tz: 1 };
  const l = s[b] - s[a] || 1, t = (d - s[a]) / l;
  return { x: pts[a][0] + (pts[b][0] - pts[a][0]) * t, z: pts[a][1] + (pts[b][1] - pts[a][1]) * t, i: a, tx: (pts[b][0] - pts[a][0]) / l, tz: (pts[b][1] - pts[a][1]) / l };
}

const graphs = {};
export const cityGraph = (area) => (graphs[area] ||= new RoadGraph(CITY_DATA[area].roads, CITY_DATA[area].medians, { lanes: cityHas(area, 'lanes') })); // 初回だけ作る

// 道順に付ける次の通り名（曲がった先 10〜90m のうち、名前のある所）
const nameAfter = (area, R, s) => { for (const d of [25, 50, 90]) { if (s + d > R.len) break; const p = pointAt(R, s + d), n = streetAt(area, p.x, p.z, p.tx, p.tz); if (n) return n; } return ''; };

export const ARRIVE_R = 22, OFF_R = 32; // 着いたとみなす距離・道順から外れたとみなす距離 [m]
export class CityNav {
  constructor(area) { this.area = area; this.target = null; this.route = null; this.remain = 0; this.next = null; }
  get active() { return !!this.target; }
  // 戻り値：行き先として受け付けたか（道順は次の update で今の車の位置から引く）
  setTarget(t) { if (!t || !Number.isFinite(t.x) || !Number.isFinite(t.z)) return false; this.target = { ...t, label: t.label || '目的地' }; this.route = null; this.failT = 0; return true; }
  clear() { this.here = false; this.target = null; this.route = null; this.next = null; this.remain = 0; }
  plan(car) {
    const R = cityGraph(this.area).route({ x: car.x, z: car.z, h: car.h, y: car.y }, this.target);
    if (R) for (const t of R.turns) t.name = nameAfter(this.area, R, t.s);
    this.route = R; this.at = 0; this.max = 0; this.offT = 0;
    return R;
  }
  update(car, dt = 0) {
    if (!this.target) return null;
    let ev = null;
    const direct = Math.hypot(this.target.x - car.x, this.target.z - car.z);
    if (!this.route) {
      this.failT = (this.failT || 0) - dt; if (this.failT > 0) return null;
      if (!this.plan(car)) { this.failT = 3; this.remain = direct; this.next = null; return null; } // 道順が見つからない所：3秒おきに引き直す（それまでは直線の距離）
    }
    // 道順の上の位置：前の位置の近く（後ろ 40m〜先 120m）から探す
    const { pts, s } = this.route; let bd = 1e9, bs = this.at;
    let i = pointAt(this.route, this.at - 40).i;
    for (; i < pts.length - 1 && s[i] < this.at + 120; i++) {
      const [ax, az] = pts[i], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((car.x - ax) * dx + (car.z - az) * dz) / l2));
      const d = Math.hypot(car.x - ax - dx * t, car.z - az - dz * t) + Math.abs(s[i] - this.at) * 1e-3; if (d < bd) { bd = d; bs = s[i] + t * Math.sqrt(l2); }
    }
    this.at = bs; this.max = Math.max(this.max, bs); this.off = bd;
    this.remain = Math.max(0, this.route.len - bs);
    // 着いた：道順の終わり（行き先に一番近い道の上）
    if (this.target.hold) { // 依頼の目的地：着いても案内を消さない（依頼が終わったら clear される）。近くでは直線の距離、枠の中では here
      if (this.remain < 60) this.remain = Math.max(0, direct);
      this.here = direct < this.target.hold;
    } else if (this.remain < ARRIVE_R && bd < 25) { this.last = this.target; this.clear(); return 'arrive'; }
    // 外れた（1秒）・道順を逆に 30m 戻った → 引き直す
    this.offT = !(this.target.hold && direct < 40) && (bd > OFF_R || this.max - bs > 30) ? this.offT + dt : 0;
    if (this.offT > 1) { this.plan(car); ev = 'reroute'; if (!this.route) return ev; }
    const n = this.route.turns.find((t) => t.s > this.at + 4);
    this.next = n ? { dist: n.s - this.at, ang: n.ang, kind: n.kind, name: n.name } : { dist: this.remain, ang: 0, kind: '目的地', name: this.target.label, goal: true };
    return ev;
  }
}
