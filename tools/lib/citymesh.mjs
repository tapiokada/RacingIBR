// 街（南横浜・尼崎）の 3D をブラウザなしで組み立て、見える物の面と「車が走れる範囲（corridor）」を照合する
// 絵（canvas）は中身が要らないので、何をしても受け流す代役にする
import * as THREE from 'three';
const eat = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(4) : k === 'width' ? 40 : k === Symbol.iterator ? undefined : eat()), set: () => true, apply: () => eat() });
const ctx = (c) => new Proxy({}, { get: (t, k) => (k === 'canvas' ? c : k === 'measureText' ? () => ({ width: 40 }) : k === 'getImageData' || k === 'createImageData' ? (a, b, w, h) => ({ width: w ?? a, height: h ?? b, data: new Uint8ClampedArray((w ?? a) * (h ?? b) * 4) }) : k in t ? t[k] : eat()), set: (t, k, v) => { t[k] = v; return true; } });
const canvas = () => { const c = { width: 1, height: 1, style: {}, toDataURL: () => '', addEventListener() {} }; c.getContext = () => c._x || (c._x = ctx(c)); return c; };
export function stubDom() {
  globalThis.document ||= { createElement: () => canvas(), createElementNS: () => canvas(), body: { appendChild() {} }, addEventListener() {} };
  THREE.PMREMGenerator.prototype.fromScene = () => ({ texture: null, dispose() {} });
}
export async function buildWorld(area) {
  stubDom();
  const yk = area === 'yokohama', M = await import(`../../src/render/${area}.js`), W = new (yk ? M.YokohamaWorld : M.AmagasakiWorld)({ compile() {}, capabilities: { getMaxAnisotropy: () => 1 }, getRenderTarget: () => null, setRenderTarget() {} }, area);
  W.kit?.flush(); W.scene.updateMatrixWorld(true);
  const G = new (yk ? M.YokoGround : M.AmaGround)(), surf = (x, z, y) => { G.refY = y; return G.h(x, z); }; // surf：車輪が乗る路面の高さ（橋の上は橋の路面）
  return { W, M, base: yk ? M.yokoH : () => 0, surf };
}
// 車道の上の高さ lo〜hi に面がかかる所。skip(mesh) で除く。返り値 [{ x, z, y, d（車道の端からの深さ）, name }]
// thin：路面すれすれ（lo〜hi が 0.3m 未満）を見る。高さは車輪が乗る路面（surf）から測る
export function meshOnRoad({ W, base, surf }, { lo = 0.35, hi = 1.9, margin = 0.45, skip = null, thin = false } = {}) {
  const c = W.corridor, hits = [], [bx0, bz0, bx1, bz1] = c.segs.reduce((b, s) => [Math.min(b[0], s.ax - 60), Math.min(b[1], s.az - 60), Math.max(b[2], s.ax + 60), Math.max(b[3], s.az + 60)], [1e9, 1e9, -1e9, -1e9]).map(Math.floor), nw = bx1 - bx0, nh = bz1 - bz0, bits = new Uint8Array(nw * nh);
  const near = { has: (x, z) => { const i = Math.floor(x) - bx0, j = Math.floor(z) - bz0; return i >= 0 && j >= 0 && i < nw && j < nh && bits[j * nw + i] === 1; } };
  for (const s of c.segs) { const x0 = Math.min(s.ax, s.bx) - s.hw, x1 = Math.max(s.ax, s.bx) + s.hw, z0 = Math.min(s.az, s.bz) - s.hw, z1 = Math.max(s.az, s.bz) + s.hw; const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz; for (let x = Math.floor(x0) + 0.5; x < x1; x++) for (let z = Math.floor(z0) + 0.5; z < z1; z++) { const t = l2 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0; if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.hw - margin + 0.8) bits[(Math.floor(z) - bz0) * nw + Math.floor(x) - bx0] = 1; } }
  const inObs = (x, z, k) => { for (const i of c.ogrid.get(k) || []) { const s = c.obs[i], dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0; if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.hw + 0.45) return true; } return false; };
  const bc = new Map(), ground = (x, z) => { const k = Math.round(x * 2) * 262144 + Math.round(z * 2); let v = bc.get(k); if (v === undefined) bc.set(k, (v = base(Math.round(x * 2) / 2, Math.round(z * 2) / 2))); return v; };
  const depth = (x, y, z) => {
    if (!near.has(x, z)) return 0; const k = (Math.floor(x / c.cell) * 73856093) ^ (Math.floor(z / c.cell) * 19349663); let best = margin, b = null;
    for (const i of c.grid.get(k) || []) { const s = c.segs[i], dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0, d = s.hw - Math.hypot(x - s.ax - dx * t, z - s.az - dz * t); if (d <= best) continue; b ??= ground(x, z); if (thin) { const g = s.y != null ? surf(x, z, s.y) : base(x, z); /* 0.5m に丸めた高さだと、坂で 0.03m ほどずれて路面の下の物まで数える */ if (y - g < lo || y - g > hi) continue; best = d; continue; } const up = s.y != null && Math.abs(s.y - b) > (s.road === 'ramp' ? 0.3 : 1) /* 出入口の坂の低い所（0.3〜1m）も、坂の路面から測る */, g = up ? s.y : b; if (y - g < (up ? lo + 0.3 : lo) || y - g > hi) continue; best = d; }
    return best > margin && !inObs(x, z, k) ? best : 0;
  };
  // 四角の中に道があるか：累積和で 1 回で調べる
  const sum = new Uint32Array((nw + 1) * (nh + 1)); for (let j = 0; j < nh; j++) { let r = 0; for (let i = 0; i < nw; i++) { r += bits[j * nw + i]; sum[(j + 1) * (nw + 1) + i + 1] = sum[j * (nw + 1) + i + 1] + r; } }
  const cl = (v, n) => (v < 0 ? 0 : v > n ? n : v), any = (x0, z0, x1, z1) => { const a = cl(Math.floor(x0) - bx0, nw), b = cl(Math.floor(z0) - bz0, nh), c1 = cl(Math.floor(x1) - bx0 + 1, nw), d = cl(Math.floor(z1) - bz0 + 1, nh), w = nw + 1; return sum[d * w + c1] - sum[b * w + c1] - sum[d * w + a] + sum[b * w + a] > 0; };
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), m4 = new THREE.Matrix4();
  const tri = (name, col) => {
    const lx = Math.min(A.x, B.x, C.x), hx = Math.max(A.x, B.x, C.x), lz = Math.min(A.z, B.z, C.z), hz = Math.max(A.z, B.z, C.z); if (!any(lx, lz, hx, hz) || hx - lx > 60 || hz - lz > 60) return;
    const L = Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A)), n = Math.min(80, Math.max(1, Math.ceil(L / 0.6))); let w = null;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, q = 1 - u - v, x = A.x * q + B.x * u + C.x * v, z = A.z * q + B.z * u + C.z * v, y = A.y * q + B.y * u + C.y * v, d = depth(x, y, z); if (d && (!w || d > w.d)) w = { x, y, z, d, name, col }; }
    if (w) hits.push(w);
  };
  W.scene.traverse((o) => {
    if (!o.isMesh || !o.geometry?.attributes.position || (skip && skip(o))) return; for (let p = o; p; p = p.parent) if (p === W.kit.dome) return;
    const g = o.geometry, P = g.attributes.position, I = g.index, name = W.kit.C.list.find((e) => e.o === o)?.kind || o.name || o.material.name || '#' + (o.material.color?.getHexString() || ''), N = I ? I.count : P.count, flat = ['road', 'terr', 'paint', 'mark', 'pool'].includes(name), K = flat ? 0 : o.isInstancedMesh ? o.count : 1, cl = g.attributes.color;
    for (let k = 0; k < K; k++) {
      m4.copy(o.matrixWorld); if (o.isInstancedMesh) { const im = new THREE.Matrix4(); o.getMatrixAt(k, im); m4.multiply(im); }
      for (let i = 0; i < N; i += 3) { const a = I ? I.getX(i) : i, b = I ? I.getX(i + 1) : i + 1, e = I ? I.getX(i + 2) : i + 2; if (a === b) continue; A.fromBufferAttribute(P, a).applyMatrix4(m4); B.fromBufferAttribute(P, b).applyMatrix4(m4); C.fromBufferAttribute(P, e).applyMatrix4(m4); tri(name, cl ? [cl.array[a * cl.itemSize], cl.array[a * cl.itemSize + 1], cl.array[a * cl.itemSize + 2]].join() : ''); }
    }
  });
  return hits;
}
// 近い物をまとめる
export function group(hits, R = 4) { const o = []; for (const h of [...hits].sort((a, b) => b.d - a.d)) { const g = o.find((q) => q.name === h.name && Math.hypot(q.x - h.x, q.z - h.z) < R); if (g) g.n++; else o.push({ ...h, n: 1 }); } return o; }
// 描かれた面を真上から見る：車が乗る高さ（surf）と、いちばん上に見える不透明な面との差。cover＝路面・区画線でない面が路面の上に出て隠す、sink＝描かれた路面が車の乗る高さから離れる・面が無い（穴）
//   P：調べる点 [{ x, z, y（近くの路面の高さ。省くと地面）, u（コース沿い・道の種類の印） }]。返り値 [{ x, z, d（面の高さ − 乗る高さ）, name, u }]。透けて見える光だまり・汚れ、しま模様の柵・木の葉などの 1.2m より高い物は見ない
export function topOnRoad({ W, base, surf }, P) {
  const G = 2, X0 = P.reduce((m, p) => Math.min(m, p.x), 1e9) - 4, Z0 = P.reduce((m, p) => Math.min(m, p.z), 1e9) - 4, nw = Math.ceil((P.reduce((m, p) => Math.max(m, p.x), -1e9) - X0) / G) + 4, nh = Math.ceil((P.reduce((m, p) => Math.max(m, p.z), -1e9) - Z0) / G) + 4;
  const first = new Int32Array(nw * nh).fill(-1), next = new Int32Array(P.length), px = new Float64Array(P.length), pz = new Float64Array(P.length), ride = new Float64Array(P.length), top = new Float64Array(P.length).fill(-1e9), who = new Int32Array(P.length).fill(-1), names = [];
  P.forEach((p, i) => { const c = Math.floor((p.z - Z0) / G) * nw + Math.floor((p.x - X0) / G); next[i] = first[c]; first[c] = i; px[i] = p.x; pz[i] = p.z; ride[i] = surf(p.x, p.z, p.y ?? base(p.x, p.z)); });
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), m4 = new THREE.Matrix4(), im = new THREE.Matrix4();
  W.scene.traverse((o) => {
    if (!o.isMesh || !o.visible || !o.geometry?.attributes.position) return; for (let p = o; p; p = p.parent) if (p === W.kit.dome) return; const mt = [].concat(o.material)[0]; if (mt.transparent || mt.blending === THREE.AdditiveBlending) return;
    const kind = W.kit.C.list.find((e) => e.o === o)?.kind || o.name || mt.name || '#' + (mt.color?.getHexString() || ''); if (/^leaf|^glow|^pool|^mark|^car/.test(kind)) return; const id = names.push(kind) - 1;
    const g = o.geometry, Q = g.attributes.position, I = g.index, N = I ? I.count : Q.count, K = o.isInstancedMesh ? o.count : 1;
    for (let k = 0; k < K; k++) { m4.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(k, im); m4.multiply(im); }
      for (let t = 0; t < N; t += 3) {
        A.fromBufferAttribute(Q, I ? I.getX(t) : t).applyMatrix4(m4); B.fromBufferAttribute(Q, I ? I.getX(t + 1) : t + 1).applyMatrix4(m4); C.fromBufferAttribute(Q, I ? I.getX(t + 2) : t + 2).applyMatrix4(m4);
        const D = (B.z - C.z) * (A.x - C.x) + (C.x - B.x) * (A.z - C.z); if (Math.abs(D) < 1e-7) continue; if (mt.side === THREE.FrontSide && D > 0) continue;
        const x0 = Math.max(0, Math.floor((Math.min(A.x, B.x, C.x) - X0) / G)), x1 = Math.min(nw - 1, Math.floor((Math.max(A.x, B.x, C.x) - X0) / G)), z0 = Math.max(0, Math.floor((Math.min(A.z, B.z, C.z) - Z0) / G)), z1 = Math.min(nh - 1, Math.floor((Math.max(A.z, B.z, C.z) - Z0) / G));
        for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) for (let q = first[j * nw + i]; q >= 0; q = next[q]) { const a = ((B.z - C.z) * (px[q] - C.x) + (C.x - B.x) * (pz[q] - C.z)) / D, b = ((C.z - A.z) * (px[q] - C.x) + (A.x - C.x) * (pz[q] - C.z)) / D; if (a < -1e-6 || b < -1e-6 || a + b > 1 + 1e-6) continue; const h = a * A.y + b * B.y + (1 - a - b) * C.y; if (h > top[q] && h < ride[q] + 1.2) { top[q] = h; who[q] = id; } }
      } }
  });
  return P.map((p, i) => ({ x: p.x, z: p.z, u: p.u, d: top[i] - ride[i], name: who[i] < 0 ? 'なし' : names[who[i]] }));
}
// 車道の点：コース沿い（1m ごと・幅いっぱい 0.5m おき、u＝コース名）と、街ぜんぶの道（1.5m ごと、u＝'街'。端の縁石の幅 0.4m は除く）
export function roadPoints({ W, base }, layouts = [], step = 1.5, edge = 0.4) {
  const P = [], c = W.corridor, inObs = (x, z) => { for (const i of c.ogrid?.get((Math.floor(x / c.cell) * 73856093) ^ (Math.floor(z / c.cell) * 19349663)) || []) { const s = c.obs[i], dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0; if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.hw + 0.45) return true; } return false; }, add = (x, z, y, u) => { if (!inObs(x, z)) P.push({ x, z, y, u }); };
  for (const p of layouts) for (let s = 0; s < p.length; s++) { const q = p.posAt(s, 0), h = p.hw[q.i] - edge; for (let o = -h; o <= h + 0.01; o += Math.max(0.3, h / Math.ceil(h / 0.6))) { const e = p.posAt(s, o); add(e.x, e.z, p.y[q.i] + 0.1, p.key || p.layout?.key || 'コース'); } }
  for (const s of c.segs) { if (s.road === 'ramp' && s.y > base((s.ax + s.bx) / 2, (s.az + s.bz) / 2) + 0.35) continue; /* 首都高の出入口の坂の上は首都高の描画 */ const dx = s.bx - s.ax, dz = s.bz - s.az, l = Math.hypot(dx, dz), h = s.hw - edge; if (h <= 0) continue; if (l < 0.01) { for (let r = h; r > 0; r -= 1.5) for (let k = 0, n = Math.max(4, Math.ceil((r * 6.28) / 1.5)); k < n; k++) add(s.ax + Math.cos((k / n) * 6.283) * r, s.az + Math.sin((k / n) * 6.283) * r, s.y, '街'); continue; }
    for (let t = step / 2 > l ? l / 2 : (step / 2); t < l; t += step) for (const f of [-1, -0.6, -0.2, 0.2, 0.6, 1]) add(s.ax + (dx * t - dz * f * h) / l, s.az + (dz * t + dx * f * h) / l, s.y, '街'); }
  return P;
}
// 交差点の広い面のまん中に残った線（中央線・停止線・矢印など）：線の三角形の中心が、のっているどの道から見ても、道の両側とも端の 1.8m 外まで車道が続く所（前後 1.2m も）にある物。[x, z, 種類] の一覧
export function strayPaint({ W, base }) {
  const N = W.kit.net, c = W.corridor, out = [], v = new THREE.Vector3(), wide = (x, z, y) => { c.levelY = y; return c.query(x, z).d < -0.3; };
  W.scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return; const kind = W.kit.C.list.find((e) => e.o === o)?.kind; if (kind !== 'paint' && kind !== 'mark') return; const Q = o.geometry.attributes.position, I = o.geometry.index;
    for (let t = 0; t < I.count; t += 3) {
      let x = 0, y = 0, z = 0; for (let k = 0; k < 3; k++) { v.fromBufferAttribute(Q, I.getX(t + k)); x += v.x / 3; y += v.y / 3; z += v.z / 3; } let any = 0, mid = 0;
      const A = N.seg.get(Math.floor(x / 16) * 7919 + Math.floor(z / 16)) || []; for (let k = 0; k < A.length; k += 2) {
        const L = A[k], a = L.P[A[k + 1]], b = L.P[A[k + 1] + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.01 || Math.abs(a[4] - y) > 1.2 || L.up[A[k + 1]]) continue; const u = ((x - a[0]) * dx + (z - a[1]) * dz) / (l * l), d = ((x - a[0]) * -dz + (z - a[1]) * dx) / l; if (u < -0.02 || u > 1.02 || Math.abs(d) > a[2]) continue; any++;
        const ok = [-1.2, 0, 1.2].every((f) => { const px = a[0] + dx * u + (dx / l) * f, pz = a[1] + dz * u + (dz / l) * f, h = Math.max(a[2], b[2]); return [-1, 1].every((s) => { for (const o of [0.6, 1.2, 1.8]) { const X = px - (dz / l) * (h + o) * s, Z = pz + (dx / l) * (h + o) * s; if (!wide(X, Z, a[4])) return false; if (o > 1) { const r = N.inside(L, X, Z, dx / l, dz / l, a[4]); if (!r && N.par) return false; } } return true; }); }); if (ok) mid++;
      }
      if (any && mid === any) out.push([x, z, kind]);
    }
  }); void base; return out;
}
