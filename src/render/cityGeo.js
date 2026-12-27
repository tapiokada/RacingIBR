// 実在の街のエリア（南横浜・尼崎）で共用する描画の土台：頂点を直接積むバッチと、約 300m の区画ごとの表示の切り替え
import * as THREE from 'three';

const _c = new THREE.Color();
const LIN = new Map();
// 16 進の色 → 頂点カラー（リニア 0〜255）
export function lin(hex) {
  let a = LIN.get(hex);
  if (!a) { _c.setHex(hex); LIN.set(hex, (a = [Math.round(_c.r * 255), Math.round(_c.g * 255), Math.round(_c.b * 255)])); }
  return a;
}
export const hash = (a, b = 0) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

// 塊の形の sin・cos の表（分け方ごとに 1 回だけ計算）
const BT = {};
const blobT = (seg, rows) => { const k = seg * 64 + rows; if (BT[k]) return BT[k]; const T = new Float64Array((rows + 1) * (seg + 1) * 4); let o = 0; for (let j = 0; j <= rows; j++) { const p = (j / rows) * Math.PI, cy = -Math.cos(p), sy = Math.sin(p); for (let i = 0; i <= seg; i++) { const a = ((i + j * 0.5) / seg) * Math.PI * 2; T[o++] = Math.cos(a) * sy; T[o++] = cy; T[o++] = Math.sin(a) * sy; T[o++] = (i + j * 0.5) / seg; } } return (BT[k] = T); };
// でこぼこ用の乱数の表（頂点ごとに計算しない）
const RT = new Float32Array(1024); for (let k = 0; k < 1024; k++) RT[k] = hash(k * 1.37, k * 0.11);
// 組み立て用の配列は、伸ばした後・組み立て後に使い回す（作り直しと後片付けの時間を減らす。中身は使う分だけ必ず書くので消さなくてよい）
const POOL = new Map(), take = (T, n) => { const L = POOL.get(T)?.get(n); return L?.length ? L.pop() : new T(n); };
const give = (A) => { const T = A.constructor; let m = POOL.get(T); if (!m) POOL.set(T, (m = new Map())); const L = m.get(A.length); if (L) { if (L.length < 64) L.push(A); } else m.set(A.length, [A]); };
// 外接の球（three の computeBoundingSphere と同じ値を、配列から直接）
export function sphere(P) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, r = 0; const n = P.length;
  for (let i = 0; i < n; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const c = new THREE.Vector3((x0 + x1) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5), { x, y, z } = c; for (let i = 0; i < n; i += 3) { const a = P[i] - x, b = P[i + 1] - y, d = P[i + 2] - z, q = a * a + b * b + d * d; if (q > r) r = q; }
  return new THREE.Sphere(c, Math.sqrt(r));
}
export const dropPool = () => POOL.clear();
const grow = (A, n, u) => { const B = take(A.constructor, n); B.set(u < A.length ? A.subarray(0, u) : A); give(A); return B; };

// 余りが大きい入れ物は詰め直す（メモリを持ち続けない）
const fit = (A, n) => { if (A.length <= n * 2.2) return A.subarray(0, n); const B = A.slice(0, n); give(A); return B; };

// 頂点の入れ物（位置・法線・UV・色、建物用の追加 4 バイト）。面の向きは法線に合わせて自動でそろえる
export class Geo {
  constructor(ex = false) {
    this.n = 0; this.m = 0; this.cap = 1024; this.icap = 2048;
    this.pos = take(Float32Array, 3072); this.nor = take(Int8Array, 4096); this.uv = take(Float32Array, 2048); this.col = take(Uint8Array, 4096); this.idx = take(Uint32Array, 2048);
    this.ex = ex ? take(Uint8Array, 4096) : null;
    this.r = this.g = this.b = 255; this.e0 = this.e1 = this.e2 = 0;
  }
  rgb(hex, k = 1) { const a = lin(hex); this.r = Math.min(255, a[0] * k); this.g = Math.min(255, a[1] * k); this.b = Math.min(255, a[2] * k); return this; }
  need(v, i) {
    if (this.n + v > this.cap) { this.cap = Math.max(this.cap * 4, this.n + v); const n = this.n; this.pos = grow(this.pos, this.cap * 3, n * 3); this.nor = grow(this.nor, this.cap * 4, n * 4); this.uv = grow(this.uv, this.cap * 2, n * 2); this.col = grow(this.col, this.cap * 4, n * 4); if (this.ex) this.ex = grow(this.ex, this.cap * 4, n * 4); }
    if (this.m + i > this.icap) { this.icap = Math.max(this.icap * 4, this.m + i); this.idx = grow(this.idx, this.icap, this.m); }
  }
  v(x, y, z, nx, ny, nz, u = 0, w = 0, e3 = 0) {
    const n = this.n++, a = n * 3, b = n * 4;
    this.pos[a] = x; this.pos[a + 1] = y; this.pos[a + 2] = z;
    this.nor[b] = nx * 127; this.nor[b + 1] = ny * 127; this.nor[b + 2] = nz * 127; this.nor[b + 3] = 0;
    this.uv[n * 2] = u; this.uv[n * 2 + 1] = w;
    this.col[b] = this.r; this.col[b + 1] = this.g; this.col[b + 2] = this.b; this.col[b + 3] = 255;
    if (this.ex) { this.ex[b] = this.e0; this.ex[b + 1] = this.e1; this.ex[b + 2] = this.e2; this.ex[b + 3] = Math.max(0, Math.min(255, e3)); }
    return n;
  }
  i3(a, b, c) { this.idx[this.m++] = a; this.idx[this.m++] = b; this.idx[this.m++] = c; }
  // 四角形 a→b→c→d（a,b が下、d,c が上。UV は a=(u0,v0) c=(u1,v1)）
  quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, nx, ny, nz, u0 = 0, v0 = 0, u1 = 1, v1 = 1, h0 = 0, h1 = 0) {
    this.need(4, 6);
    const k = this.n; this.n += 4; let a = k * 3; const P = this.pos; // v() を 4 回呼ぶのと同じ（数が多いので直接書く）
    P[a++] = ax; P[a++] = ay; P[a++] = az; P[a++] = bx; P[a++] = by; P[a++] = bz; P[a++] = cx; P[a++] = cy; P[a++] = cz; P[a++] = dx; P[a++] = dy; P[a] = dz;
    const T = this.uv; a = k * 2; T[a] = u0; T[a + 1] = v0; T[a + 2] = u1; T[a + 3] = v0; T[a + 4] = u1; T[a + 5] = v1; T[a + 6] = u0; T[a + 7] = v1;
    const N = this.nor, C = this.col, X = nx * 127, Y = ny * 127, Z = nz * 127, r = this.r, g = this.g, b = this.b; for (let q = k * 4, e = q + 16; q < e; q += 4) { N[q] = X; N[q + 1] = Y; N[q + 2] = Z; N[q + 3] = 0; C[q] = r; C[q + 1] = g; C[q + 2] = b; C[q + 3] = 255; }
    if (this.ex) { const E = this.ex; h0 = Math.max(0, Math.min(255, h0)); h1 = Math.max(0, Math.min(255, h1)); for (let q = k * 4, j = 0; j < 4; j++, q += 4) { E[q] = this.e0; E[q + 1] = this.e1; E[q + 2] = this.e2; E[q + 3] = j < 2 ? h0 : h1; } }
    const ex = cx - ax, ey = cy - ay, ez = cz - az, fx = dx - bx, fy = dy - by, fz = dz - bz;
    if ((ey * fz - ez * fy) * nx + (ez * fx - ex * fz) * ny + (ex * fy - ey * fx) * nz >= 0) { this.i3(k, k + 1, k + 2); this.i3(k, k + 2, k + 3); } else { this.i3(k, k + 2, k + 1); this.i3(k, k + 3, k + 2); }
  }
  quad2(...a) { this.quad(...a); a[12] = -a[12]; a[13] = -a[13]; a[14] = -a[14]; this.quad(...a); }
  tri(ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, uv = [0, 0, 1, 0, 0.5, 1]) {
    this.need(3, 3);
    const k = this.v(ax, ay, az, nx, ny, nz, uv[0], uv[1], 255); this.v(bx, by, bz, nx, ny, nz, uv[2], uv[3], 255); this.v(cx, cy, cz, nx, ny, nz, uv[4], uv[5], 255);
    const ex = bx - ax, ey = by - ay, ez = bz - az, fx = cx - ax, fy = cy - ay, fz = cz - az;
    if ((ey * fz - ez * fy) * nx + (ez * fx - ex * fz) * ny + (ex * fy - ey * fx) * nz >= 0) this.i3(k, k + 1, k + 2); else this.i3(k, k + 2, k + 1);
  }
  // 箱（底面の中心 x,z・下端 y。rot は y 回転。w=ローカルx、d=ローカルz）
  box(x, y, z, w, h, d, rot = 0, bottom = false) {
    const c = Math.cos(rot), s = Math.sin(rot), a = w / 2, b = d / 2, y1 = y + h;
    const X = [-a * c - b * s, a * c - b * s, a * c + b * s, -a * c + b * s], Z = [a * s - b * c, -a * s - b * c, -a * s + b * c, a * s + b * c];
    const N = [[-s, -c], [c, -s], [s, c], [-c, s]], W = [w, d, w, d];
    for (let k = 0; k < 4; k++) { const j = (k + 1) & 3; this.quad(x + X[k], y, z + Z[k], x + X[j], y, z + Z[j], x + X[j], y1, z + Z[j], x + X[k], y1, z + Z[k], N[k][0], 0, N[k][1], 0, 0, W[k], h); }
    this.quad(x + X[0], y1, z + Z[0], x + X[1], y1, z + Z[1], x + X[2], y1, z + Z[2], x + X[3], y1, z + Z[3], 0, 1, 0, 0, 0, w, d);
    if (bottom) this.quad(x + X[0], y, z + Z[0], x + X[1], y, z + Z[1], x + X[2], y, z + Z[2], x + X[3], y, z + Z[3], 0, -1, 0, 0, 0, w, d);
  }
  // 2点を結ぶ角材（太さ t、縦 th）
  beam(ax, ay, az, bx, by, bz, t, th = t) {
    const dx = bx - ax, dy = by - ay, dz = bz - az, lh = Math.hypot(dx, dz);
    if (lh < 0.05 * Math.abs(dy)) { this.box(ax, Math.min(ay, by), az, t, Math.abs(dy), t); return; }
    const rx = -dz / lh, rz = dx / lh, a = t / 2, b = th / 2;
    for (const sd of [-1, 1]) this.quad(ax + rx * a * sd, ay - b, az + rz * a * sd, bx + rx * a * sd, by - b, bz + rz * a * sd, bx + rx * a * sd, by + b, bz + rz * a * sd, ax + rx * a * sd, ay + b, az + rz * a * sd, rx * sd, 0, rz * sd);
    for (const sd of [-1, 1]) this.quad(ax - rx * a, ay + b * sd, az - rz * a, ax + rx * a, ay + b * sd, az + rz * a, bx + rx * a, by + b * sd, bz + rz * a, bx - rx * a, by + b * sd, bz - rz * a, 0, sd, 0);
  }
  cyl(x, y, z, r0, r1, h, seg = 6, cap = false) {
    this.need(seg * 2 + 2 + (cap ? seg + 1 : 0), seg * 6 + (cap ? seg * 3 : 0));
    const k = this.n;
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); this.v(x + c * r0, y, z + s * r0, c, 0, s, i / seg, 0); this.v(x + c * r1, y + h, z + s * r1, c, 0, s, i / seg, 1); }
    for (let i = 0; i < seg; i++) { const a = k + i * 2; this.i3(a, a + 1, a + 2); this.i3(a + 1, a + 3, a + 2); }
    if (cap) { const c0 = this.v(x, y + h, z, 0, 1, 0); for (let i = 0; i < seg; i++) { const a = (i / seg) * Math.PI * 2; this.v(x + Math.cos(a) * r1, y + h, z + Math.sin(a) * r1, 0, 1, 0); } for (let i = 0; i < seg; i++) this.i3(c0, c0 + 1 + ((i + 1) % seg), c0 + 1 + i); }
  }
  // 低ポリの丸い塊（木の葉・玉ぼんやり）。tex：絵の細かさ（大きさに合わせて繰り返す）。lo/hi：下と上の明るさ
  blob(x, y, z, rx, ry, rz, lo = 1, hi = 1, seg = 6, rows = 3, jag = 0, tex = 0) {
    const r = this.r, g = this.g, b = this.b, rb = jag ? (Math.abs(x * 71.3 + z * 193.7) * 7) | 0 : 0, tu = tex ? Math.max(2, Math.round(rx * tex * 3.6)) : 1, tv = Math.max(0.8, ry * tex * 2); this.need((rows + 1) * (seg + 1), rows * seg * 6); const k = this.n, BL = blobT(seg, rows); let o = 0;
    for (let j = 0; j <= rows; j++) {
      const f = lo + (hi - lo) * (j / rows); this.r = Math.min(255, r * f); this.g = Math.min(255, g * f); this.b = Math.min(255, b * f);
      for (let i = 0; i <= seg; i++) { const X = BL[o], cy = BL[o + 1], Z = BL[o + 2], ua = BL[o + 3]; o += 4; let q = 1; if (jag) { const t = RT[(rb + (i % seg) * 37 + j * 131) & 1023]; q = 1 - jag + 2 * jag * t; const e = f * (0.72 + 0.56 * t); this.r = Math.min(255, r * e); this.g = Math.min(255, g * e); this.b = Math.min(255, b * e); } this.v(x + X * rx * q, y + cy * ry * q, z + Z * rz * q, X, cy, Z, ua * tu, (j / rows) * tv); }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = k + j * (seg + 1) + i, c = a + seg + 1; if (j > 0) this.i3(a, c, a + 1); if (j < rows - 1) this.i3(a + 1, c, c + 1); }
    this.r = r; this.g = g; this.b = b;
  }
  build() {
    const G = new THREE.BufferGeometry(), n = this.n;
    G.setAttribute('position', new THREE.BufferAttribute(fit(this.pos, n * 3), 3));
    G.setAttribute('normal', new THREE.BufferAttribute(fit(this.nor, n * 4), 4, true));
    G.setAttribute('uv', new THREE.BufferAttribute(fit(this.uv, n * 2), 2));
    G.setAttribute('color', new THREE.BufferAttribute(fit(this.col, n * 4), 4, true));
    if (this.ex) G.setAttribute('aB', new THREE.BufferAttribute(fit(this.ex, n * 4), 4, false));
    G.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(this.idx.subarray(0, this.m)) : this.idx.subarray(0, this.m), 1));
    if (n < 65536) give(this.idx); G.boundingSphere = sphere(G.attributes.position.array); this.pos = this.nor = this.uv = this.col = this.idx = this.ex = null;
    return G;
  }
}

// 区画ごとのバッチ。kinds[種類] = { mat, far（見える距離 m）, size（区画の大きさ）, ex, order }
export class Chunks {
  constructor(scene, kinds) { this.scene = scene; this.kinds = kinds; this.map = new Set(); this.list = []; this.groups = {}; }
  at(kind, x, z) {
    const K = this.kinds[kind], sz = K.size || 300, i = Math.floor(x / sz), j = Math.floor(z / sz); if (K.lg && K.li === i && K.lj === j) return K.lg; // 直前と同じ区画
    const M = K.map || (K.map = new Map()), key = i * 65536 + j;
    let g = M.get(key); if (!g) { M.set(key, (g = new Geo(K.ex))); g.kind = kind; g.cx = (i + 0.5) * sz; g.cz = (j + 0.5) * sz; g.cr = sz * 0.7; this.map.add(g); }
    K.li = i; K.lj = j; return (K.lg = g);
  }
  // 出来上がった形（地形など）を同じ仕組みに載せる
  add(mesh, far) { const s = mesh.geometry.boundingSphere || (mesh.geometry.computeBoundingSphere(), mesh.geometry.boundingSphere); this.scene.add(mesh); mesh.matrixAutoUpdate = false; this.list.push({ o: mesh, x: s.center.x + mesh.position.x, z: s.center.z + mesh.position.z, r: s.radius, far, show: null }); return mesh; }
  one(g) {
    if (!g.m) return;
    const K = this.kinds[g.kind], o = new THREE.Mesh(g.build(), K.mat);
    if (K.order) o.renderOrder = K.order;
    this.add(o, K.far); g.o = o; const e = this.list.at(-1); e.kind = g.kind; if (K.lod) { e.x = g.cx; e.z = g.cz; e.r = g.cr; e.near = K.near || 0; } // 近くと遠くで描き分ける種類は区画の中心で切り替える
  }
  finish() {
    for (const g of this.map) this.one(g); this.finish0();
  }
  finish0() {
    this.map.clear(); for (const K of Object.values(this.kinds)) K.map = K.lg = null;
  }
  // カメラから遠い区画を隠す（視野の外は three.js が除く）
  update(cx, cz, hide) {
    for (const e of this.list) { const d = Math.hypot(e.x - cx, e.z - cz) - e.r * 0.8; e.o.visible = d < e.far && !(e.near && d < e.near) && !(e.kind && hide && hide[e.kind]); }
  }
}
