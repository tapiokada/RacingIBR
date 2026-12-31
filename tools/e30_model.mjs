// BMW E30 325i 2ドア（車種 id 'E30-325'）の GLB を作る → assets/models/e30.glb
// 元の車体："(Low-poly) BMW E30 (free download)" by KrStolorz（Sketchfab, CC BY 4.0）
//   https://sketchfab.com/3d-models/low-poly-bmw-e30-free-download-e453bdae0ee1423ea79f1322db1c7459
//   メートル単位・Y-up・前が+z・左が+x・左ハンドル。前期型（メッキバンパー）の2ドア
// 使うもの：車体の外板・窓・室内・グリル・シート・下回り
// このスクリプトで作って差し替え・追加するもの：
//   - 後期型の樹脂バンパー（車体色＋黒いモール）、丸目4灯のレンズとリム、L字のテールランプ、フォグのレンズ
//   - 16インチのクロススポークのホイール・タイヤ・ブレーキディスク・キャリパー（cars.js のトレッド・タイヤ半径に合わせる）
//   - 「street」（ふだんの車：前後のシート・ナンバー・エンブレム文字）と「race」（24時間仕様：ロールケージ・バケットシート・ハーネス）の2組の部品。
//     どちらを出すかは src/render/glbCars.js（cfg.kit）が決める
// 窓枠のメッキは黒（シャドーライン）、ドアミラーは車体色にする（後期 325i の仕様）
// usage: node tools/e30_model.mjs <元の scene.gltf> <out.glb>
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, prune, dedup, reorder, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs';

const [inp, out] = process.argv.slice(2);
if (!inp || !out) { console.error('usage: node tools/e30_model.mjs <scene.gltf> <out.glb>'); process.exit(1); }
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const src = await io.read(inp);

// ---- 実車の寸法（src/data/cars.js の E30-325 と同じ） ----
const WB = 2.57, TRACK_F = 1.407, TRACK_R = 1.415, TIRE_R = 0.305, TIRE_W = 0.195, RIM_R = 0.203;
const ZC = (1.4002 - 1.1698) / 2; // 元のモデルのホイールベースの中心。出力はここを原点にする

// ---- ベクトル ----
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(...a), norm = (a) => mul(a, 1 / (len(a) || 1));
const lerp = (a, b, t) => a + (b - a) * t, lerpV = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

// ---- マテリアルごとに頂点をためる入れ物 ----
class Part {
  constructor() { this.m = new Map(); }
  buf(mat) { if (!this.m.has(mat)) this.m.set(mat, { p: [], n: [], t: [], i: [] }); return this.m.get(mat); }
  // 格子（rows×cols の点）を滑らかな面にする。closed：列方向に閉じる。flip：裏返す。uv(r,c)
  grid(mat, P, { closed = false, flip = false, uv = null } = {}) {
    const b = this.buf(mat), R = P.length, C = P[0].length, base = b.p.length / 3, k = flip ? -1 : 1;
    const at = (r, c) => P[r][closed ? (c + C) % C : Math.max(0, Math.min(C - 1, c))];
    const cols = closed ? C + 1 : C;
    for (let r = 0; r < R; r++) for (let c = 0; c < cols; c++) {
      const q = at(r, c), du = sub(at(r, c + 1), at(r, c - 1)), dv = sub(P[Math.min(R - 1, r + 1)][c % C], P[Math.max(0, r - 1)][c % C]);
      let n = norm(cross(du, dv));
      if (!len(n)) { const r2 = r ? r - 1 : 1; n = norm(cross(sub(at(r2, c + 1), at(r2, c - 1)), dv)); } // 軸の上の点（極）
      b.p.push(...q); b.n.push(...mul(n, k)); b.t.push(...(uv ? uv(r / (R - 1), c / (cols - 1), q) : [0, 0]));
    }
    for (let r = 0; r + 1 < R; r++) for (let c = 0; c + 1 < cols; c++) {
      const a = base + r * cols + c, d = a + 1, e = a + cols, f = e + 1;
      for (const t of [[a, d, f], [a, f, e]]) {
        const [x, y, z] = t.map((i) => b.p.slice(i * 3, i * 3 + 3));
        if (len(cross(sub(y, x), sub(z, x))) < 1e-10) continue;
        b.i.push(...(flip ? [t[0], t[2], t[1]] : t));
      }
    }
  }
  // 平らな多角形（凸）。pts は法線の側から見て反時計回り
  poly(mat, pts, uvs = null) {
    const b = this.buf(mat), base = b.p.length / 3, n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])));
    pts.forEach((q, i) => { b.p.push(...q); b.n.push(...n); b.t.push(...(uvs ? uvs[i] : [0, 0])); });
    for (let i = 1; i + 1 < pts.length; i++) b.i.push(base, base + i, base + i + 1);
  }
  // 折れ線に沿った丸い管
  tube(mat, pts, r, seg = 8) {
    let ref = Math.abs(norm(sub(pts[1], pts[0]))[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const rings = pts.map((q, i) => {
      const d = norm(sub(pts[Math.min(pts.length - 1, i + 1)], pts[Math.max(0, i - 1)]));
      const u = norm(cross(ref, d)), v = cross(d, u); ref = v;
      return Array.from({ length: seg }, (_, k) => { const a = (k / seg) * Math.PI * 2; return add(q, add(mul(u, r * Math.cos(a)), mul(v, r * Math.sin(a)))); });
    });
    this.grid(mat, rings, { closed: true });
  }
  // 軸まわりの回転体。prof：[半径, 軸方向]。O：中心、X/Y：半径方向の2軸、A：軸
  lathe(mat, prof, O, X, Y, A, seg = 40, uv = null, flip = false) {
    this.grid(mat, prof.map(([r, h]) => Array.from({ length: seg }, (_, k) => { const a = (k / seg) * Math.PI * 2; return add(O, add(mul(A, h), add(mul(X, r * Math.cos(a)), mul(Y, r * Math.sin(a))))); })), { closed: true, uv, flip });
  }
  // 面取りした直方体の代わりの8角断面の箱（c：中心、s：大きさ）
  box(mat, c, s) {
    const [x, y, z] = s.map((v) => v / 2), V = (a, b, d) => add(c, [a * x, b * y, d * z]);
    for (const f of [[[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]], [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]],
      [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]], [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]]]) this.poly(mat, f.map((q) => V(...q)));
  }
  // 元のモデルのメッシュの三角形。keep(三角形の重心, 連結部品の範囲) が真のものだけ。mapUv：UV を付け直す
  take(mat, i, keep = null, mapUv = null) {
    const pr = SRC[i], b = this.buf(mat), base = b.p.length / 3, used = new Map();
    const box = keep && keep.length > 1 ? components(pr) : null;
    for (let t = 0; t < pr.I.length; t += 3) {
      const tri = [pr.I[t], pr.I[t + 1], pr.I[t + 2]];
      if (keep && !keep(mul(tri.reduce((a, k) => add(a, pr.P[k]), [0, 0, 0]), 1 / 3), box && box[t / 3])) continue;
      for (const k of tri) {
        if (!used.has(k)) { used.set(k, base + used.size); b.p.push(...pr.P[k]); b.n.push(...pr.N[k]); b.t.push(...(mapUv ? mapUv(pr.P[k]) : pr.T ? pr.T[k] : [0, 0])); }
        b.i.push(used.get(k));
      }
    }
  }
}
const SRC = src.getRoot().listMeshes().map((m) => {
  const p = m.listPrimitives()[0], arr = (s) => { const a = p.getAttribute(s); return a ? Array.from({ length: a.getCount() }, (_, i) => a.getElement(i, [])) : null; };
  return { mat: p.getMaterial().getName(), P: arr('POSITION'), N: arr('NORMAL'), T: arr('TEXCOORD_0'), I: Array.from(p.getIndices().getArray()) };
});
// 位置を共有する三角形のかたまり（部品）ごとの範囲 { a: 最小, b: 最大 } を三角形ごとに返す
function components(pr) {
  if (pr.comp) return pr.comp;
  const key = pr.P.map((p) => p.map((v) => v.toFixed(4)).join()), par = new Map(key.map((k) => [k, k]));
  const f = (k) => { while (par.get(k) !== k) k = par.get(k); return k; };
  for (let t = 0; t < pr.I.length; t += 3) { const a = f(key[pr.I[t]]); par.set(f(key[pr.I[t + 1]]), a); par.set(f(key[pr.I[t + 2]]), a); }
  const g = new Map();
  pr.comp = [];
  for (let t = 0; t < pr.I.length; t += 3) {
    const r = f(key[pr.I[t]]);
    if (!g.has(r)) g.set(r, { a: [9, 9, 9], b: [-9, -9, -9] });
    const c = g.get(r); pr.comp.push(c);
    for (let q = 0; q < 3; q++) pr.P[pr.I[t + q]].forEach((v, j) => { c.a[j] = Math.min(c.a[j], v); c.b[j] = Math.max(c.b[j], v); });
  }
  return pr.comp;
}
// 外板の角ばりを取る：曲がっている辺だけ真ん中で割り、割った点を曲面の上へ動かす（1 段だけ。割る・割らないは辺の位置で決めるので隙間は出ない）
//  - 滑らかな辺（両側の法線が同じ）：両端の法線から（PN 三角形の辺の中点）
//  - 折れ目・縁の辺（ホイールアーチの縁など）：つながる折れ目の線の向きから。両側の面で同じ点になる
function refine(pr, minMove = 0.0004, maxMove = 0.012) {
  const K = pr.P.map((p) => p.map((v) => Math.round(v * 5000)).join()), E = new Map(), key = (a, b) => (K[a] < K[b] ? K[a] + '|' + K[b] : K[b] + '|' + K[a]);
  const same = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.995, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let t = 0; t < pr.I.length; t += 3) for (let q = 0; q < 3; q++) {
    let a = pr.I[t + q], b = pr.I[t + ((q + 1) % 3)]; if (K[a] === K[b]) continue; if (K[a] > K[b]) [a, b] = [b, a];
    const k = key(a, b), e = E.get(k);
    if (!e) E.set(k, { a, b, n: 1, smooth: true }); else { e.n++; if (!same(pr.N[a], pr.N[e.a]) || !same(pr.N[b], pr.N[e.b])) e.smooth = false; }
  }
  const crease = new Map(); // 位置 → つながる折れ目の辺の相手
  for (const e of E.values()) if (e.n !== 2) e.smooth = false;
  for (const e of E.values()) if (!e.smooth) for (const [x, y] of [[e.a, e.b], [e.b, e.a]]) { if (!crease.has(K[x])) crease.set(K[x], []); crease.get(K[x]).push(pr.P[y]); }
  // 折れ目の線の、点 x での向き（x→y の向きにほぼ真っすぐ続く辺が 1 本だけあるとき）
  const tangent = (x, y) => {
    const p = pr.P[x], d = norm(sub(pr.P[y], p)), c = (crease.get(K[x]) || []).map((q) => norm(sub(p, q))).filter((v) => dot(v, d) > 0.8);
    return c.length === 1 ? norm(add(d, c[0])) : d;
  };
  for (const e of E.values()) {
    const A = pr.P[e.a], B = pr.P[e.b], v = sub(B, A), L = len(v);
    let m;
    if (e.smooth) { const na = pr.N[e.a], nb = pr.N[e.b]; m = mul(sub(mul(nb, dot(v, nb)), mul(na, dot(v, na))), 1 / 8); } else m = mul(add(tangent(e.a, e.b), tangent(e.b, e.a)), L / 8); // tangent(b,a) は逆向き
    const l = len(m);
    if (l > minMove && l < maxMove) e.mid = add(mul(add(A, B), 0.5), m);
  }
  const I = [], cache = new Map();
  const mid = (a, b) => {
    const e = E.get(key(a, b)); if (!e?.mid) return -1;
    const k = Math.min(a, b) + '_' + Math.max(a, b);
    if (!cache.has(k)) { cache.set(k, pr.P.length); pr.P.push(e.mid); pr.N.push(norm(add(pr.N[a], pr.N[b]))); pr.T?.push([0, 0]); } // 外板は UV を使わない
    return cache.get(k);
  };
  for (let t = 0; t < pr.I.length; t += 3) {
    let v = [pr.I[t], pr.I[t + 1], pr.I[t + 2]], m = [mid(v[0], v[1]), mid(v[1], v[2]), mid(v[2], v[0])];
    const n = m.filter((x) => x >= 0).length, rot = () => { v = [v[1], v[2], v[0]]; m = [m[1], m[2], m[0]]; };
    if (n === 0) I.push(...v);
    else if (n === 3) I.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]);
    else if (n === 1) { while (m[0] < 0) rot(); I.push(v[0], m[0], v[2], m[0], v[1], v[2]); }
    else { while (m[2] >= 0) rot(); I.push(m[0], v[1], m[1], v[0], m[0], m[1], v[0], m[1], v[2]); }
  }
  pr.I = I; pr.comp = null;
}
// 元のメッシュの番号（材質と位置で確かめる：別のファイルを渡したときに気づけるように）
const EXPECT = { 0: 'Marrakesh_brown_metallic', 1: 'Black_plastic', 2: 'Glass', 7: 'Underbody', 8: 'Interior_1', 10: 'Chrom', 13: 'Emblem', 23: 'Black_plastic', 26: 'Headlight', 27: 'Interior_2', 31: 'Black_plastic' };
for (const [i, n] of Object.entries(EXPECT)) if (SRC[i]?.mat !== n) throw new Error(`元のモデルが違う（mesh ${i}: ${SRC[i]?.mat} ≠ ${n}）`);

const body = new Part(), street = new Part(), race = new Part();

// ================= 元のモデルから使う部品 =================
refine(SRC[0]);
body.take('paint', 0);
const isMirror = (c, k) => Math.abs(c[0]) > 0.6 && k.a[1] > 0.88 && k.b[1] < 1.06 && k.a[2] > 0.5;
body.take('black', 1, (c, k) => !isMirror(c, k));
body.take('paint', 1, (c, k) => isMirror(c, k) && Math.abs(c[0]) > 0.725); // ミラーの外側の覆いは車体色、付け根は黒
body.take('black', 1, (c, k) => isMirror(c, k) && Math.abs(c[0]) <= 0.725);
body.take('glass', 2);
body.take('mirror', 4);
body.take('under', 7);
body.take('cabin', 8);
body.take('trim', 9);
body.take('shadow', 10); // 窓枠
body.take('rubber', 11);
body.take('emblem', 13, (c) => Math.abs(c[0]) < 0.7); // ホイールのエンブレムは作り直す
body.take('steel', 22);
body.take('black', 23); body.take('chrome', 24); body.take('under', 25);
body.take('shadow', 29); body.take('rubber', 30);
body.take('dash', 31); body.take('steel', 32); body.take('rubber', 33); body.take('mirror', 34);
// シート：前後ともふだんの車だけ
street.take('seat', 27); street.take('steel', 28);

// ================= テールランプ（後期型：外側の上が橙、内側の上が白、下と内側をL字に赤） =================
const X0 = 0.285, X1 = 0.721, Y0 = 0.618, Y1 = 0.771;
const tailUv = (p) => [(Math.abs(p[0]) - X0) / (X1 - X0), 1 - (p[1] - Y0) / (Y1 - Y0)];
for (const i of [5, 6, 12]) body.take('tail', i, null, tailUv);

// ================= ヘッドライト（丸目4灯） =================
for (const sx of [1, -1]) for (const [cx, cy, z] of [[0.407, 0.644, 2.022], [0.579, 0.6425, 1.987]]) {
  const O = [sx * cx, cy, z], X = [1, 0, 0], Y = [0, 1, 0], A = [0, 0, 1], r = 0.0735;
  const uv = (v, u, q) => [0.5 + (q[0] - O[0]) / (2 * r), 0.5 - (q[1] - O[1]) / (2 * r)];
  body.lathe('head', [[r, 0.004], [r * 0.93, 0.0095], [r * 0.75, 0.0145], [r * 0.5, 0.018], [r * 0.25, 0.0195], [0, 0.02]], O, X, Y, A, 32, uv);
  body.lathe('chrome', [[r + 0.0035, -0.03], [r + 0.0035, 0.007], [r + 0.0015, 0.0095], [r - 0.0015, 0.0085], [r - 0.002, 0.003]], O, X, Y, A, 32);
}

// ================= 後期型のバンパー =================
// 平面図での外側の線 O と、車体に付く内側の線 I（右半分。元のモデルのバンパーの輪郭。同じ番号どうしが対応）
const BUMPER = {
  front: {
    O: [[0, 2.159], [0.22, 2.143], [0.431, 2.112], [0.62, 2.072], [0.688, 2.05], [0.729, 2.02], [0.756, 1.972], [0.774, 1.9], [0.788, 1.8], [0.796, 1.704]],
    I: [[0, 2.056], [0.222, 2.041], [0.435, 2.009], [0.6, 1.972], [0.655, 1.955], [0.678, 1.94], [0.69, 1.915], [0.702, 1.86], [0.709, 1.78], [0.712, 1.693]],
    low: [[0.07, 0.436], [0.12, 0.429], [0.5, 0.424], [0.95, 0.424]],
  },
  rear: {
    O: [[0, -2.158], [0.22, -2.158], [0.431, -2.15], [0.65, -2.137], [0.716, -2.118], [0.754, -2.078], [0.774, -2.01], [0.788, -1.84], [0.796, -1.644], [0.802, -1.475]],
    I: [[0, -2.055], [0.222, -2.058], [0.435, -2.049], [0.63, -2.038], [0.677, -2.028], [0.696, -2.008], [0.706, -1.96], [0.715, -1.8], [0.723, -1.611], [0.719, -1.464]],
    low: [[0.07, 0.436], [0.1, 0.425], [0.12, 0.40], [0.16, 0.372], [0.26, 0.35], [0.45, 0.338], [0.9, 0.338]],
  },
};
// 点列を滑らかに細かくする（centripetal Catmull-Rom）
function smooth(P, n) {
  const res = [], d = (a, b) => Math.max(1e-4, Math.hypot(a[0] - b[0], a[1] - b[1]) ** 0.5);
  const g = (i) => (i < 0 ? [-P[1][0], P[1][1]] : i >= P.length ? P[P.length - 1].map((v, k) => 2 * v - P[P.length - 2][k]) : P[i]); // 中央は左右対称に
  for (let i = 0; i + 1 < P.length; i++) for (let s = 0; s < n; s++) {
    const [a, b, c, e] = [g(i - 1), g(i), g(i + 1), g(i + 2)], t0 = 0, t1 = d(a, b), t2 = t1 + d(b, c), t3 = t2 + d(c, e), t = lerp(t1, t2, s / n);
    const L = (p, q, u, v) => p.map((w, k) => (w * (v - t) + q[k] * (t - u)) / (v - u));
    const A1 = L(a, b, t0, t1), A2 = L(b, c, t1, t2), A3 = L(c, e, t2, t3);
    res.push(L(L(A1, A2, t0, t2), L(A2, A3, t1, t3), t1, t2));
  }
  res.push(P[P.length - 1]);
  return res;
}
for (const [end, B] of Object.entries(BUMPER)) {
  const f = end === 'front' ? 1 : -1, n = 5, o1 = smooth(B.O, n), i1 = smooth(B.I, n);
  const full = (h) => [...h.slice(1).reverse().map(([x, z]) => [-x, z]), ...h], O = full(o1), I = full(i1);
  // 断面：[内側への割合 t（0＝外側の線、1＝車体側）, 高さ]
  const ring = ([t, y]) => O.map((p, k) => { const q = lerpV(p, I[k], t); return [q[0], y, q[1]]; });
  const rows = (mat, prof) => body.grid(mat, prof.map(ring), { flip: f < 0 });
  const top = [[1.02, 0.553], [0.6, 0.549], [0.32, 0.543], [0.16, 0.534], [0.085, 0.522], [0.07, 0.512]];
  const strip = [[0.07, 0.512], [0.01, 0.511], [-0.015, 0.506], [-0.02, 0.495], [-0.02, 0.453], [-0.015, 0.442], [0.01, 0.437], [0.07, 0.436]];
  // grid は上→下の並びで外向きになるように（列は −x → +x）
  rows('paint', [...top].reverse()); rows('black', [...strip].reverse()); rows('paint', [...B.low].reverse());
  // 前後の端（ホイールアーチ側）のふた
  for (const k of [0, O.length - 1]) {
    const pr = [...top, ...strip.slice(1), ...B.low.slice(1)].map((q) => { const w = lerpV(O[k], I[k], q[0]); return [w[0], q[1], w[1]]; });
    const c = mul(pr.reduce(add, [0, 0, 0]), 1 / pr.length);
    for (let j = 0; j + 1 < pr.length; j++) { const t = [c, pr[j], pr[j + 1]]; const nz = cross(sub(t[1], c), sub(t[2], c))[2]; body.poly('paint', nz * f < 0 ? t : [t[0], t[2], t[1]]); }
  }
  // 前のウインカー（モールの中の橙のレンズ）
  if (f > 0) for (const sx of [1, -1]) {
    const pts = [0.485, 0.53, 0.575, 0.62, 0.655].map((x) => { let k = 0; while (o1[k + 1][0] < x) k++; const t = (x - o1[k][0]) / (o1[k + 1][0] - o1[k][0]); return [x, lerp(o1[k][1], o1[k + 1][1], t) + 0.0055]; });
    if (sx < 0) pts.reverse();
    body.grid('amber', [0.452, 0.496].map((y) => pts.map(([x, z]) => [sx * x, y, z])));
  }
}
// フォグランプのレンズ（元の面にガラスの模様を付ける）
body.take('fog', 3, null, (p) => [(Math.abs(p[0]) - 0.499) / 0.161, 1 - (p[1] - 0.351) / 0.061]);

// ================= ナンバープレート・エンブレム文字（ふだんの車だけ） =================
const quad = (part, mat, cx, cy, z, w, h, dir, tilt = 0) => { // dir：+1＝前向き、−1＝後ろ向き
  const v = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [cx + dir * a * w / 2, cy + b * h / 2, z + tilt * b * h / 2]);
  part.poly(mat, v, [[0, 1], [1, 1], [1, 0], [0, 0]]);
};
quad(street, 'plate', 0, 0.475, 2.166, 0.42, 0.09, 1);
quad(street, 'plate', 0, 0.665, -2.083, 0.42, 0.095, -1);

// ================= ブレーキキャリパー（車体側。前輪は軸の後ろ、後輪は軸の前） =================
for (const sx of [1, -1]) for (const [z, dz, tr] of [[WB / 2 + ZC, -1, TRACK_F], [-WB / 2 + ZC, 1, TRACK_R]]) {
  const x = sx * (tr / 2 + 0.0), arc = (r, a) => [r * Math.sin(a), r * Math.cos(a)];
  const sec = [-0.42, -0.2, 0, 0.2, 0.42].map((a) => [[0.086, -0.034], [0.146, -0.034], [0.153, -0.02], [0.153, 0.008], [0.146, 0.02], [0.086, 0.02]].map(([r, h]) => { const [q, w] = arc(r, a + Math.PI / 2); return [x + sx * h, TIRE_R + w, z + dz * q]; }));
  body.grid('caliper', sec, { closed: true, flip: sx * dz > 0 });
}

// ================= ホイール（+x が外側。右側は 180° 回して使う） =================
const wheel = new Part();
{
  const O = [0, 0, 0], X = [0, 0, 1], Y = [0, 1, 0], A = [1, 0, 0], w = TIRE_W / 2, R = TIRE_R;
  // lathe：X×Y = −x なので軸 A=+x とは逆回り。外向きは prof を外側の面から内側へ並べる
  const tire = [[RIM_R - 0.004, w - 0.012], [RIM_R + 0.006, w - 0.004], [RIM_R + 0.03, w + 0.003], [RIM_R + 0.055, w + 0.003], [R - 0.028, w - 0.002], [R - 0.012, w - 0.012], [R - 0.003, w - 0.024], [R, w - 0.038]];
  const groove = (h) => [[R, h + 0.005], [R - 0.007, h + 0.004], [R - 0.007, h - 0.004], [R, h - 0.005]];
  const prof = [...tire, ...groove(0.03), ...groove(0), ...groove(-0.03), ...tire.map(([r, h]) => [r, -h]).reverse()];
  wheel.lathe('tire', prof, O, X, Y, A, 48);
  // リム：外側の縁（磨き）→ 内側の筒（暗い銀）
  const lip = w - 0.006;
  wheel.lathe('lip', [[RIM_R - 0.003, lip - 0.012], [RIM_R + 0.003, lip - 0.002], [RIM_R + 0.002, lip + 0.003], [RIM_R - 0.003, lip + 0.004], [RIM_R - 0.008, lip], [RIM_R - 0.011, lip - 0.012], [RIM_R - 0.018, lip - 0.03], [RIM_R - 0.021, lip - 0.034]].reverse(), O, X, Y, A, 48, null, true);
  wheel.lathe('barrel', [[RIM_R - 0.021, lip - 0.034], [RIM_R - 0.03, 0.02], [RIM_R - 0.026, -0.06], [RIM_R - 0.012, -w + 0.01]].reverse(), O, X, Y, A, 36, null, true);
  // クロススポーク（BBS 風：左右に傾けた 15 本ずつを交差させる）
  const N = 15, r0 = 0.05, r1 = RIM_R - 0.017, h0 = 0.074, h1 = lip - 0.03;
  for (const s of [1, -1]) for (let k = 0; k < N; k++) {
    const a0 = (k / N) * Math.PI * 2, sw = 0.36 * s, rings = [];
    for (let j = 0; j <= 4; j++) {
      const t = j / 4, r = lerp(r0, r1, t), a = a0 + sw * (t - 0.5), hw = lerp(0.0052, 0.0064, t), h = lerp(h0, h1, t ** 1.6) + 0.012 * Math.sin(Math.PI * t);
      const d = [0, Math.cos(a), Math.sin(a)], u = [0, -Math.sin(a), Math.cos(a)], c = add(mul(d, r), [h - (s > 0 ? 0 : 0.0015), 0, 0]);
      rings.push([[-hw, -0.022], [-hw, -0.003], [-hw * 0.45, 0], [hw * 0.45, 0], [hw, -0.003], [hw, -0.022]].map(([q, e]) => add(c, add(mul(u, q), [e, 0, 0]))));
    }
    wheel.grid('rim', rings, { closed: true });
  }
  // ハブとセンターキャップ（エンブレム）
  wheel.lathe('rim', [[0.036, h0 + 0.004], [0.052, h0 + 0.001], [0.06, h0 - 0.006], [0.061, h0 - 0.03], [0.05, h0 - 0.05]], O, X, Y, A, 32);
  wheel.lathe('lip', [[0.031, h0 + 0.009], [0.035, h0 + 0.008], [0.036, h0 + 0.004]], O, X, Y, A, 32);
  wheel.lathe('emblem', [[0, h0 + 0.0095], [0.031, h0 + 0.009]], O, X, Y, A, 32, (v, u, q) => [0.5 - q[2] / 0.062, 0.5 - q[1] / 0.062]);
  // ブレーキディスク（表・外周・裏）とベル
  wheel.lathe('disc', [[0.085, 0.006], [0.148, 0.006], [0.148, 0.0055], [0.148, -0.0155], [0.148, -0.016], [0.085, -0.016]], O, X, Y, A, 40);
  wheel.lathe('barrel', [[0, 0.036], [0.066, 0.036], [0.075, 0.03], [0.085, 0.006]], O, X, Y, A, 28);
}

// ================= 24時間仕様の室内（ロールケージ・バケットシート・ハーネス） =================
{
  const T = 0.017, both = (pts, r = T) => { for (const sx of [1, -1]) race.tube('cage', smooth3(pts.map(([x, y, z]) => [sx * x, y, z])), r); };
  // 角を丸めた折れ線
  function smooth3(P) {
    const res = [P[0]];
    for (let i = 1; i + 1 < P.length; i++) {
      const a = P[i - 1], b = P[i], c = P[i + 1], k = Math.min(0.09, len(sub(a, b)) / 2.2, len(sub(c, b)) / 2.2), p = add(b, mul(norm(sub(a, b)), k)), q = add(b, mul(norm(sub(c, b)), k));
      for (let s = 0; s <= 4; s++) { const t = s / 4; res.push(lerpV(lerpV(p, b, t), lerpV(b, q, t), t)); }
    }
    res.push(P[P.length - 1]);
    return res;
  }
  const HZ = -0.45, TY = 1.285;
  race.tube('cage', smooth3([[0.6, 0.3, HZ], [0.6, 0.86, HZ], [0.49, TY, HZ], [-0.49, TY, HZ], [-0.6, 0.86, HZ], [-0.6, 0.3, HZ]]), T); // メインフープ
  both([[0.61, 0.3, 0.86], [0.645, 0.86, 0.8], [0.525, 1.275, 0.25], [0.49, TY, HZ]]); // Aピラー〜屋根の縁
  race.tube('cage', [[0.515, 1.284, 0.17], [0.25, 1.3, 0.17], [-0.25, 1.3, 0.17], [-0.515, 1.284, 0.17]], T * 0.85); // 窓の上
  both([[0.47, 1.24, HZ - 0.01], [0.47, 0.62, -1.36]]); // 後ろの支え
  race.tube('cage', [[0.46, 1.24, HZ], [-0.58, 0.36, HZ]], T);  // 斜め
  race.tube('cage', [[0.59, 0.8, HZ], [-0.59, 0.8, HZ]], T * 0.9); // ハーネスの横棒
  both([[0.612, 0.36, 0.8], [0.6, 0.62, HZ]]); both([[0.605, 0.34, HZ], [0.622, 0.62, 0.8]]); // ドアの X

  // バケットシート（運転席だけ）：背骨の線に沿って U 字の断面をつなぐ
  const cx = 0.355;
  // [y, z, 幅の半分, 横の壁の高さ, 傾き（座面 0 → 背 1）]
  const S = [[0.47, 0.32, 0.2, 0.05, 0.05], [0.42, 0.2, 0.225, 0.1, 0], [0.395, 0.02, 0.235, 0.13, 0], [0.4, -0.12, 0.235, 0.15, 0.25], [0.46, -0.23, 0.225, 0.16, 0.7], [0.6, -0.3, 0.22, 0.15, 0.9], [0.78, -0.345, 0.235, 0.12, 0.92], [0.92, -0.38, 0.225, 0.07, 0.92], [0.98, -0.395, 0.15, 0.05, 0.92], [1.1, -0.42, 0.135, 0.09, 0.92], [1.16, -0.432, 0.11, 0.05, 0.92]];
  const shell = (off) => S.map(([y, z, w, h, k]) => {
    const up = norm([0, Math.cos(k * Math.PI / 2), Math.sin(k * Math.PI / 2)]); // 体の側へ向かう向き
    return [[-1, 1], [-0.97, 0.55], [-0.84, 0.16], [-0.5, 0.02], [0, 0], [0.5, 0.02], [0.84, 0.16], [0.97, 0.55], [1, 1]].map(([a, b]) => add([cx + a * (w + off), y, z], mul(up, b * h - off)));
  });
  race.grid('suede', shell(0), { flip: true }); race.grid('shell', shell(0.014));
  const rimIn = shell(0), rimOut = shell(0.014); // 縁
  race.grid('shell', [rimIn.map((r) => r[0]), rimOut.map((r) => r[0])]); race.grid('shell', [rimIn.map((r) => r[8]), rimOut.map((r) => r[8])], { flip: true });
  race.grid('shell', [rimIn.at(-1), rimOut.at(-1)], { flip: true }); race.grid('shell', [rimIn[0], rimOut[0]]);
  // ハーネス（肩2本・腰2本）
  for (const s of [1, -1]) {
    const x = cx + s * 0.075, belt = (P) => race.grid('harness', P.map(([q, y, z, dx, dy]) => [[q - dx, y - dy, z], [q + dx, y + dy, z]]), { flip: true });
    belt([[x, 0.83, -0.42, 0.025, 0], [x, 0.93, -0.35, 0.025, 0], [x, 0.8, -0.325, 0.025, 0], [x - s * 0.02, 0.6, -0.27, 0.025, 0], [cx + s * 0.03, 0.46, -0.13, 0.02, 0]]);
  }
}

// ================= テクスチャ（SVG を描いて WebP に） =================
const svg = (w, h, s) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${s}</svg>`);
const webp = (w, h, s, q = 88) => sharp(svg(w, h, s)).webp({ quality: q }).toBuffer();
const lines = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const TEX = {
  // u=0 が内側（車の中央）、v=0 が上
  tail: await webp(512, 192, `<rect width="512" height="192" fill="#a3060a"/>
    <rect x="0" y="0" width="118" height="104" fill="#d8d8d4"/><rect x="236" y="0" width="276" height="104" fill="#e06a08"/>
    ${lines(30, (i) => `<rect x="0" y="${i * 6.6}" width="512" height="2.4" fill="#000" opacity="0.2"/><rect x="0" y="${i * 6.6 + 3}" width="512" height="1.4" fill="#fff" opacity="0.13"/>`)}
    <rect x="250" y="122" width="248" height="56" rx="4" fill="#ff2a20" opacity="0.25"/><rect x="132" y="14" width="92" height="164" rx="4" fill="#ff2a20" opacity="0.22"/>
    <path d="M118 0V104H0M236 0V104H512" fill="none" stroke="#1a0304" stroke-width="5"/><rect x="2" y="2" width="508" height="188" fill="none" stroke="#120203" stroke-width="7"/>`),
  head: await webp(256, 256, `<defs><radialGradient id="g"><stop offset="0" stop-color="#fff"/><stop offset="0.14" stop-color="#d9dde0"/><stop offset="0.2" stop-color="#4a5156"/><stop offset="0.45" stop-color="#8b9398"/><stop offset="0.78" stop-color="#5d656a"/><stop offset="0.93" stop-color="#2c3135"/><stop offset="1" stop-color="#0e1012"/></radialGradient></defs>
    <rect width="256" height="256" fill="#24282b"/><circle cx="128" cy="128" r="128" fill="url(#g)"/>
    ${lines(26, (i) => `<rect x="${i * 10}" y="0" width="3.5" height="256" fill="#20262a" opacity="0.2"/><rect x="${i * 10 + 4}" y="0" width="2.5" height="256" fill="#fff" opacity="0.22"/>`)}
    <path d="M8 128H248M30 74H226M30 182H226" stroke="#20262a" stroke-width="2.5" opacity="0.35"/><circle cx="128" cy="128" r="25" fill="#e8ebec" stroke="#30363a" stroke-width="4"/>`),
  fog: await webp(128, 64, `<rect width="128" height="64" fill="#7d8488"/>${lines(16, (i) => `<rect x="${i * 8}" width="3" height="64" fill="#2a2f33" opacity="0.32"/>`)}<rect x="2" y="2" width="124" height="60" fill="none" stroke="#1c2022" stroke-width="5"/>`),
  plate: await webp(512, 112, `<rect width="512" height="112" rx="10" fill="#f1f1ec"/><rect x="5" y="5" width="502" height="102" rx="8" fill="none" stroke="#111" stroke-width="5"/><text x="256" y="87" font-family="DejaVu Sans,sans-serif" font-weight="700" font-size="82" text-anchor="middle" textLength="430" fill="#111">IBR-E 30</text>`),
  emblem: await sharp(Buffer.from(src.getRoot().listTextures()[0].getImage())).resize(128, 128).webp({ quality: 88 }).toBuffer(),
};

// ================= GLB に書き出す =================
const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('e30');
doc.getRoot().getAsset().extras = { title: 'E30-325', basedOn: '"(Low-poly) BMW E30 (free download)" by KrStolorz (Sketchfab), CC BY 4.0', source: 'https://sketchfab.com/3d-models/low-poly-bmw-e30-free-download-e453bdae0ee1423ea79f1322db1c7459', license: 'CC-BY-4.0', modified: 'tools/e30_model.mjs' };
// [色（リニア）, 金属感, 粗さ, 追加]
const lin = (h) => [16, 8, 0].map((s) => { const c = ((h >> s) & 255) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const MATS = {
  paint: [0xb3121b, 0.25, 0.28, { ds: 1 }], black: [0x15161a, 0, 0.55, { ds: 1 }], shadow: [0x0b0c0e, 0.2, 0.32, { ds: 1 }], under: [0x08080a, 0, 0.9, { ds: 1 }], rubber: [0x0c0c0d, 0, 0.8, { ds: 1 }],
  glass: [0x0c1216, 0.1, 0.05, { ds: 1, a: 0.2 }], mirror: [0xc8d0d6, 1, 0.05, { ds: 1 }], chrome: [0xe4e6e8, 1, 0.16, { ds: 1 }], steel: [0x8a8d90, 0.9, 0.35, { ds: 1 }],
  head: [0xffffff, 0.2, 0.12, { tex: 'head' }], fog: [0xffffff, 0.2, 0.15, { tex: 'fog', ds: 1 }], tail: [0xffffff, 0, 0.18, { tex: 'tail', ds: 1 }], amber: [0xe06a08, 0, 0.2, {}],
  emblem: [0xffffff, 0.1, 0.35, { tex: 'emblem', ds: 1 }], plate: [0xffffff, 0, 0.5, { tex: 'plate' }],
  cabin: [0x25262a, 0, 0.9, { ds: 1 }], trim: [0x1d1d20, 0, 0.9, { ds: 1 }], seat: [0x2b2b2f, 0, 0.95, { ds: 1 }], dash: [0x131417, 0, 0.7, { ds: 1 }],
  tire: [0x141415, 0, 0.88, {}], rim: [0xb9bdc2, 0.75, 0.32, {}], lip: [0xd9dcdf, 1, 0.18, {}], barrel: [0x2a2c2f, 0.6, 0.65, { ds: 1 }], disc: [0x8d8f92, 0.85, 0.36, {}], caliper: [0x3c3f43, 0.5, 0.5, { ds: 1 }],
  cage: [0x4a4d52, 0.1, 0.5, {}], suede: [0x17171a, 0, 0.95, { ds: 1 }], shell: [0x111215, 0.2, 0.35, { ds: 1 }], harness: [0xb0131a, 0, 0.8, { ds: 1 }],
};
const texs = {}, mats = {};
const matOf = (k) => {
  if (mats[k]) return mats[k];
  const [c, me, ro, o] = MATS[k], m = (mats[k] = doc.createMaterial('E30_' + k).setBaseColorFactor([...lin(c), o.a ?? 1]).setMetallicFactor(me).setRoughnessFactor(ro).setDoubleSided(!!o.ds));
  if (o.a) m.setAlphaMode('BLEND');
  if (o.tex) m.setBaseColorTexture((texs[o.tex] ??= doc.createTexture(o.tex).setMimeType('image/webp').setImage(new Uint8Array(TEX[o.tex]))));
  return m;
};
const meshOf = (part, shift) => {
  const mesh = doc.createMesh();
  for (const [k, b] of part.m) {
    if (!b.i.length) continue;
    const p = new Float32Array(b.p); if (shift) for (let i = 2; i < p.length; i += 3) p[i] -= ZC;
    const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buffer);
    const pr = doc.createPrimitive().setMaterial(matOf(k)).setAttribute('POSITION', acc('VEC3', p)).setAttribute('NORMAL', acc('VEC3', new Float32Array(b.n))).setIndices(acc('SCALAR', new Uint32Array(b.i)));
    if (MATS[k][3].tex) pr.setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(b.t)));
    mesh.addPrimitive(pr);
  }
  return mesh;
};
const node = (name, mesh) => doc.createNode(name).setMesh(mesh);
const bodyNode = node('body', meshOf(body, true));
bodyNode.addChild(node('street', meshOf(street, true))).addChild(node('race', meshOf(race, true)));
scene.addChild(bodyNode);
const wm = meshOf(wheel, false);
for (const [n, x, z] of [['FL', TRACK_F / 2, WB / 2], ['FR', -TRACK_F / 2, WB / 2], ['RL', TRACK_R / 2, -WB / 2], ['RR', -TRACK_R / 2, -WB / 2]]) scene.addChild(node('wheel_' + n, wm).setTranslation([x, TIRE_R, z]).setRotation(x > 0 ? [0, 0, 0, 1] : [0, 1, 0, 0]));
await doc.transform(dedup(), weld(), prune({ keepLeaves: true }), reorder({ encoder: MeshoptEncoder }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
const count = (part) => [...part.m.values()].reduce((a, b) => a + b.i.length / 3, 0);
await io.write(out, doc);
console.log(`車体 ${count(body)}、ふだん ${count(street)}、レース ${count(race)}、車輪 ${count(wheel)}×4 → 三角形 ${count(body) + count(street) + count(wheel) * 4}（ふだん）/ ${count(body) + count(race) + count(wheel) * 4}（24時間仕様）、${(fs.statSync(out).size / 1024).toFixed(0)}KB`);
