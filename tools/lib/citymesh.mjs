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
    for (const i of c.grid.get(k) || []) { const s = c.segs[i], dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0, d = s.hw - Math.hypot(x - s.ax - dx * t, z - s.az - dz * t); if (d <= best) continue; b ??= ground(x, z); if (thin) { const g = s.y != null ? surf(x, z, s.y) : base(x, z); /* 0.5m に丸めた高さだと、坂で 0.03m ほどずれて路面の下の物まで数える */ if (y - g < lo || y - g > hi) continue; best = d; continue; } const up = s.y != null && Math.abs(s.y - b) > 1, g = up ? s.y : b; if (y - g < (up ? lo + 0.3 : lo) || y - g > hi) continue; best = d; }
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
