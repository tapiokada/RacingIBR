// 実在の街のエリア（南横浜・尼崎）の街並み：両エリア共通の部品。
// 道の線（中心線・幅・歩道）はデータから毎回計算するので、道の形が変わっても線・信号・街灯・店はそのままついていく。
//   道の網（Net）→ 路面・縁石・歩道・柵 → 区画線・横断歩道・停止線・矢印・信号 → 建物（cityBuild.js）→ 街灯・電柱・並木・駐車車両 → 空・星・海の映り込み
import { inPoly } from './cityReal.js';
import * as THREE from 'three';
import { answers } from './cityTape.js';
import { Chunks, hash, dropPool } from './cityGeo.js';
import { farCity } from './cityFar.js';
import { roadTex, walkTex, groundTex, glowTex, facadeTex, shopAtlas, markTex, leafTex, netTex, shopSet, vsignUV, boardUV, PARK_BOARD } from './cityTex.js';
import { districtOf } from '../data/cityDistricts.js';
import { rng } from './world.js';
import { Drivable } from './cityClear.js';

export const EDGE = 0.6; // 車道の半幅の外の路肩（走れる範囲の端）
// 地図の点に無いが、航空写真で確かめた南横浜の横断歩道 [x, z]：小港の交差点の北西の口（2 本の道のデータが重なる）・北東の口
const PHOTO_CROSS = [[-8094, 26012], [-8099, 26019], [-8060, 26020]];
const ROAD = 0xe2dfda, WHITE = 0xe4e2d8, YELLOW = 0xe0a83a, SOIL = 0xc9ad84, RUT = 0xa98d68, LIME = 0xe8e4d8;
export const SKY = { horizon: 0x241f2c, mid: 0x10131f, zenith: 0x05070e, glow: 0x6a4a3a };

// ===== 材質（ワールドごとに 1 組）=====
export function cityMaterials(area) {
  const lam = (o) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
  const off = (m, k) => { m.polygonOffset = true; m.polygonOffsetFactor = -k; m.polygonOffsetUnits = -k * 4; return m; };
  const rt = roadTex(), gt = groundTex();
  // 繰り返しが目立たないよう、大きな周期でもう一度同じ絵を読んで明るさにむらをつける
  const macro = (m, f, a, b) => { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n  diffuseColor.rgb *= ${a.toFixed(2)} + ${b.toFixed(2)} * texture2D( map, vMapUv.yx * ${f.toFixed(3)} + 0.37 ).g;`); }; m.customProgramCacheKey = () => `macro${f}${a}${b}`; return m; };
  const bld = lam({ emissive: 0xffffff });
  const fac = bld.facade = facadeTex(); // 材質にも持たせる（disposeWorld が見つけて捨てる）
  bld.onBeforeCompile = (sh) => {
    sh.uniforms.uFac = { value: fac };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aB; varying vec2 vC; varying vec4 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vC = uv; vB = aB;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform mediump sampler2DArray uFac; varying vec2 vC; varying vec4 vB;
        float hB(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }`)
      .replace('#include <map_fragment>', `
        float bL = floor(vB.x + 0.5), bS = floor(vB.y + 0.5), bP = vB.z / 255.0;
        vec4 fc = texture(uFac, vec3(vC.x * 0.25, -vC.y * 0.25, bL));
        diffuseColor.rgb *= fc.rgb;`)
      .replace('#include <emissivemap_fragment>', `
        vec2 cl = floor(vC); vec2 fw = fwidth(vC); float far = clamp(max(fw.x, fw.y) * 1.6 - 0.35, 0.0, 1.0);
        float r1 = hB(cl * 0.731 + bS * 1.37), r2 = hB(cl.yx * 0.517 + bS * 2.11 + 7.7), rf = hB(vec2(cl.y * 1.91 + bS, bS * 0.73));
        float isOf = step(6.5, bL) * step(bL, 8.5), isY = step(16.5, bL) * (1.0 - step(18.5, bL)) + step(20.5, bL), isCo = step(4.5, bL) * step(bL, 5.5);
        float p = mix(bP, rf < 0.36 ? min(1.0, bP * 2.0) : bP * 0.45, isOf);
        float lit = mix(step(r1, p), p, far);
        vec3 warm = r2 < 0.34 ? vec3(1.0, 0.58, 0.27) : r2 < 0.66 ? vec3(1.0, 0.71, 0.42) : r2 < 0.86 ? vec3(1.0, 0.88, 0.70) : vec3(0.72, 0.86, 1.0);
        vec3 cool = r2 < 0.5 ? vec3(0.86, 0.94, 1.0) : r2 < 0.8 ? vec3(1.0, 0.95, 0.84) : vec3(1.0, 0.82, 0.58);
        vec3 lc = mix(warm, cool, max(max(isOf, isCo), isY));
        float amt = mix(0.35 + 0.65 * r1 / max(p, 0.05), 0.62, max(far, isCo));
        totalEmissiveRadiance = lc * (fc.a * lit * amt * 0.62);
        // 通りの明かりが 1〜3 階の壁を下から照らす
        totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.74, 0.48) * (0.26 * exp(-vB.w / 5.5) + (bL > 12.5 ? 0.55 * exp(-vB.w / 7.0) : 0.0) + (bL > 9.5 && bL < 10.5 ? 0.30 * exp(-vB.w / 11.0) : 0.0));`);
  };
  const glow = glowTex(1.5), hal = glowTex(4.4), leaf = leafTex();
  const mark = markTex();
  return {
    road: macro(lam({ map: rt }), 0.17, 0.62, 0.8), walk: lam({ map: walkTex() }), ground: macro(lam({ map: gt }), 0.13, 0.55, 0.95),
    prop: lam({ emissive: 0x000000 }), leaf: lam({ map: leaf, alphaTest: 0.42, side: THREE.DoubleSide }), hedge: lam({ map: leaf }), net: lam({ map: netTex(), alphaTest: 0.3, side: THREE.DoubleSide }), two: lam({ side: THREE.DoubleSide }), car: lam({}),
    paint: off(lam({ emissive: 0x15151a }), 2), mark: off(new THREE.MeshLambertMaterial({ map: mark, transparent: true, depthWrite: false, color: 0xe4e2d8, emissive: 0x15151a }), 2),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    pool: off(poolMat(glow), 5),
    bld, shop: new THREE.MeshBasicMaterial({ map: shopAtlas(area), vertexColors: true, side: THREE.DoubleSide }),
    halo: new THREE.PointsMaterial({ map: hal, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, size: 4.3, fog: true }),
    wire: new THREE.LineBasicMaterial({ color: 0x17181c }),
  };
}

// 光だまり：下の路面の色に掛けて明るくする（絵の模様と白線が残る）。結果 = 下の色 × (1 + 光)
function poolMat(map) {
  const m = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <colorspace_fragment>', '').replace('#include <fog_fragment>', '#ifdef USE_FOG\n gl_FragColor.rgb *= 1.0 - smoothstep( 260.0, 560.0, vFogDepth );\n#endif'); };
  return m;
}

const smooth = (P, i) => { const n = P.length, a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)]; const tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1; return [tx / l, tz / l]; };

// ===== 道の網：継ぎ目（2本だけつながる点）をまたいで 1 本の「線（link）」にまとめ、3本以上の点を交差点とする =====
export class Net {
  constructor(roads, lifted) {
    this.lifted = lifted;
    const R = roads.filter((r) => r.p.length > 1), nodes = [], grid = new Map(), key = (x, z) => x * 7919 + z;
    const nodeAt = (q) => {
      const gx = Math.floor(q[0] / 3), gz = Math.floor(q[1] / 3);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const n of grid.get(key(gx + a, gz + b)) || []) if (Math.hypot(n.x - q[0], n.z - q[1]) < 1.3 && Math.abs(n.y - q[4]) < 1) return n;
      const n = { x: q[0], z: q[1], y: q[4], e: [] }; nodes.push(n); const k = key(gx, gz); (grid.get(k) || grid.set(k, []).get(k)).push(n); return n;
    };
    const E = R.map((r) => { const a = nodeAt(r.p[0]), b = nodeAt(r.p.at(-1)), e = { r, a, b, used: false }; a.e.push([e, 0]); b.e.push([e, 1]); return e; });
    this.nodes = nodes; this.links = [];
    const walk = (e, fwd) => { // e から fwd の向きへ、つながりが 2 本の点を通り抜けて集める
      const seq = []; let cur = e, f = fwd;
      for (;;) { cur.used = true; seq.push([cur, f]); const n = f ? cur.b : cur.a; if (n.e.length !== 2) return [seq, n]; const o = n.e[0][0] === cur ? n.e[1] : n.e[0]; if (o[0].used || o[0].r.soil !== cur.r.soil) return [seq, n]; cur = o[0]; f = o[1] === 0; }
    };
    const make = (seq, na, nb) => {
      const P = []; for (const [e, f] of seq) { const Q = f ? e.r.p : [...e.r.p].reverse(); Q.forEach((q, i) => { if (P.length && i === 0) return; P.push(f ? q : [q[0], q[1], q[2], q[3], q[4], q[5] === 1 ? 2 : q[5] === 2 ? 1 : q[5], q[6]]); }); }
      const L = { P, n: P.length, a: na, b: nb, s: new Float32Array(P.length), nx: new Float32Array(P.length), nz: new Float32Array(P.length), id: this.links.length, wb: seq.some(([e]) => e.r.wb), brk: new Set(), soil: seq[0][0].r.soil || 0 }; // soil：1 土の上を通るコース（潮江公園） 2 白線の無い構内の通り（市場）
      let hw = 0; for (let i = 0; i < L.n; i++) { if (i) L.s[i] = L.s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); const [tx, tz] = smooth(P, i); L.nx[i] = -tz; L.nz[i] = tx; hw += P[i][2]; }
      L.len = L.s[L.n - 1]; L.hw = hw / L.n; const m = P[L.n >> 1]; L.mx = m[0]; L.mz = m[1]; L.up = P.map(lifted); L.anyUp = L.up.some(Boolean); L.trim = [0, 0]; L.stop = [0, 0]; L.phase = 0; L.dir = 1;
      this.links.push(L);
    };
    for (const n of nodes) if (n.e.length !== 2) for (const [e, d] of n.e) if (!e.used) { const [seq, nb] = walk(e, d === 0); make(seq, n, nb); }
    for (const e of E) if (!e.used) { const [seq, nb] = walk(e, true); make(seq, e.a, nb); } // 輪になった道
    for (const L of this.links) { (L.a.l || (L.a.l = [])).push([L, 0]); (L.b.l || (L.b.l = [])).push([L, 1]); }
    // 近くの線を引く格子（16m）
    this.cell = 16; this.seg = new Map();
    for (const L of this.links) for (let i = 0; i < L.n - 1; i++) {
      const a = L.P[i], b = L.P[i + 1], w = Math.max(a[2], b[2]) + 2;
      for (let gx = Math.floor((Math.min(a[0], b[0]) - w) / 16); gx <= Math.floor((Math.max(a[0], b[0]) + w) / 16); gx++) for (let gz = Math.floor((Math.min(a[1], b[1]) - w) / 16); gz <= Math.floor((Math.max(a[1], b[1]) + w) / 16); gz++) { const k = key(gx, gz); (this.seg.get(k) || this.seg.set(k, []).get(k)).push(L, i); }
    }
    // まっすぐ続く道どうしの距離の通算（街灯・電柱・破線の間隔が交差点で 0 に戻らないように）
    const seen = new Set();
    for (const L0 of [...this.links].sort((a, b) => b.len - a.len)) {
      if (seen.has(L0)) continue; seen.add(L0); L0.phase = 0; L0.dir = 1;
      for (const start of [1, 0]) { let L = L0, e = start; for (let g = 0; g < 400; g++) { const nx = this.straight(L, e); if (!nx || seen.has(nx[0])) break; const S = e ? L.phase + L.dir * L.len : L.phase, M = nx[0]; seen.add(M); M.dir = (nx[1] === 0 ? 1 : -1) * (e ? L.dir : -L.dir); M.phase = nx[1] === 0 ? S : S - M.dir * M.len; L = M; e = 1 - nx[1]; } }
    }
  }
  // 端 e で外向き（交差点から離れる向き）の単位ベクトル。12m 先で測る
  out(L, e, d = 12) { const p = this.at(L, e ? L.len - Math.min(d, L.len) : Math.min(d, L.len)), q = L.P[e ? L.n - 1 : 0], l = Math.hypot(p.x - q[0], p.z - q[1]) || 1; return [(p.x - q[0]) / l, (p.z - q[1]) / l]; }
  straight(L, e) { const n = e ? L.b : L.a, u = this.out(L, e); let best = null, bc = -0.86; for (const [M, f] of n.l || []) { if (M === L && f === e) continue; const v = this.out(M, f), c = u[0] * v[0] + u[1] * v[1]; if (c < bc) { bc = c; best = [M, f]; } } return best; }
  at(L, s) {
    s = Math.max(0, Math.min(L.len, s)); let a = 0, b = L.n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (L.s[m] <= s) a = m; else b = m; }
    const t = (s - L.s[a]) / (L.s[b] - L.s[a] || 1), P = L.P[a], Q = L.P[b]; let nx = L.nx[a] + (L.nx[b] - L.nx[a]) * t, nz = L.nz[a] + (L.nz[b] - L.nz[a]) * t; const l = Math.hypot(nx, nz) || 1;
    return { x: P[0] + (Q[0] - P[0]) * t, z: P[1] + (Q[1] - P[1]) * t, nx: nx / l, nz: nz / l, hw: Math.min(P[2], Q[2]), wk: Math.min(P[3], Q[3]), y: P[4] + (Q[4] - P[4]) * t, bits: P[5], up: L.up[a] || L.up[b], i: a, t };
  }
  // (x,z) がほかの道の車道の中か。cross：交わる道（向きが 25° 以上違う）の [深さ, 半幅]、par：並ぶ道の中
  inside(L, x, z, tx, tz, y, clamp = false, m = 0) {
    const A = this.seg.get(Math.floor(x / 16) * 7919 + Math.floor(z / 16)); this.par = 0; let r = 0; if (!A) return 0;
    for (let k = 0; k < A.length; k += 2) {
      const M = A[k]; if (M === L) continue; const i = A[k + 1], a = M.P[i], b = M.P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.01 || Math.abs(a[4] - y) > 1.2) continue;
      let u = ((x - a[0]) * dx + (z - a[1]) * dz) / (l * l); const cr = Math.abs((dx * tz - dz * tx) / l), par = cr < 0.42;
      if (u < 0) { if (!(i > 0) && (!clamp || par)) { if (u * l < -0.05) continue; } u = 0; } else if (u > 1) { if (i === M.n - 2 && (!clamp || par) && (u - 1) * l > 0.05) continue; u = 1; }
      const d = Math.hypot(x - a[0] - dx * u, z - a[1] - dz * u), w = a[2] + (b[2] - a[2]) * u; if (d > w - m) continue;
      if (par) { if (d < w - 0.7) this.par = Math.max(this.par, w); } else if (w > r) r = w;
    }
    return r;
  }
}

// ===== 街並み =====
// 縁石の区間の鍵（中点、10cm 単位）
export const segKey = (a, b) => Math.round((a.x + b.x) * 5) + ',' + Math.round((a.z + b.z) * 5);
export class CityKit {
  // o: { scene, area, roads, box, gnd(x,z), lifted(q), corridor, wet(x,z), discs:[[x,z,r,yAt?]], medians, skipRoad(R) }
  constructor(o) {
    Object.assign(this, o); this.time = {}; this.tick('tex'); this.mat = cityMaterials(o.area); this.shops = shopSet(o.area); this.tick('net'); this.r = rng(4242);
    const M = this.mat, k = (mat, far, size = 300, x = {}) => ({ mat, far, size, ...x });
    this.C = new Chunks(o.scene, { road: k(M.road, 1500, 400), terr: k(M.ground, 2000, 1), walk: k(M.walk, 700), prop: k(M.prop, 520), tree: k(M.prop, 760), leaf: k(M.leaf, 260, 300, { lod: true }), hedge: k(M.hedge, 420), net: k(M.net, 200), cover: k(M.ground, 520), leafF: k(M.prop, 1100, 300, { lod: true, near: 260 }), big: k(M.prop, 2400, 600), two: k(M.two, 420), paint: k(M.paint, 480, 300, { order: 1 }), mark: k(M.mark, 260, 300, { order: 2 }), glow: k(M.glow, 1100, 400), pool: k(M.pool, 620, 300, { order: 3 }), bld: k(M.bld, 1300, 400, { ex: true }), bldT: k(M.bld, 2600, 600, { ex: true }), shop: k(M.shop, 850, 400), car: k(M.car, 420) });
    this.halo = { p: [], c: [] }; this.wires = new Map(); this.water = []; this.lampN = 0; this.posts = [];
    this.net = new Net(o.roads.filter((r) => !(o.skipRoad && o.skipRoad(r))), o.lifted);
    const sty = new Map(); this.style = (x, z) => { const a = Math.floor(x / 20), b = Math.floor(z / 20), k = a * 65536 + b; let s = sty.get(k); if (!s) sty.set(k, (s = districtOf(o.area, a * 20 + 10, b * 20 + 10)?.style || 'residential')); return s; }; // 20m のマスごとに覚えておく
    for (const L of this.net.links) L.style = districtOf(o.area, L.mx, L.mz)?.style || 'residential';
    // 占有の格子（2m）：1 建物 2 道路と歩道 4 水面 8 置いた物 16 車道（1.2m 広げた範囲）
    const [X0, Z0, X1, Z1] = o.box; this.ox = X0 - 40; this.oz = Z0 - 40; this.ow = Math.ceil((X1 - X0 + 80) / 2); this.oh = Math.ceil((Z1 - Z0 + 80) / 2); this.occ = new Uint8Array(this.ow * this.oh);
    for (const L of this.net.links) for (let i = 0; i < L.n - 1; i++) {
      if (L.up[i] && L.P[i][4] > 4) continue; const p = L.P[i], q = L.P[i + 1], n = Math.max(1, Math.ceil((L.s[i + 1] - L.s[i]) / 1.6)), a = -p[2] - EDGE - (p[5] & 1 ? Math.max(1.2, Math.min(5, p[3])) : 0), b = p[2] + EDGE + (p[5] & 2 ? Math.max(1.2, Math.min(5, p[3])) : 0);
      for (let k2 = 0; k2 < n; k2++) { const t = k2 / n, x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t; for (let f = a; f <= b + 0.7; f += 1.5) this.mark(x + L.nx[i] * f, z + L.nz[i] * f, 2); for (let f = -p[2] - EDGE - 1.2; f <= p[2] + EDGE + 1.9; f += 1.4) this.mark(x + L.nx[i] * f, z + L.nz[i] * f, 16); }
    }
    // 交差点の円も車道（線だけだと、角の切れた所に車・資材・木を置いてしまう）
    for (const [x, z, r] of o.discs) for (let a = -r - 1; a <= r + 1; a += 1.5) for (let b = -r - 1; b <= r + 1; b += 1.5) if (a * a + b * b < (r + 1) ** 2) this.mark(x + a, z + b, 18);
    this.gndL = o.gnd; if (o.wet) { this.gnd = this.fastGround(o.road || o.gnd, 16); this.gndL = this.fastGround(o.gnd, 0); } // gndL：路面の上でも格子で引く（光だまり用）
    this.clear = new Drivable(o.corridor, this.gndL, !o.wet); // 走れる範囲の上の物の判定（render/cityClear.js）
    if (o.area === 'yokohama') this.medY = o.medians;
    for (const P of o.medians || []) for (let i = 0; i < P.length - 1; i++) { const [ax, az] = P[i], [bx, bz] = P[i + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az)) || 1; for (let q = 0; q <= n; q++) for (const d of [-1, 1]) for (const e of [-1, 1]) this.mark(ax + ((bx - ax) * q) / n + d, az + ((bz - az) * q) / n + e, 32); } // 32：中央分離帯（中央線を引かない）
  }
  // 地面の高さを速く引く：車道の上は元の関数のまま（車の接地と同じ）、それ以外は 2.5m 格子の値を必要な所だけ求めて補間
  fastGround(f, exact) {
    const D = 2.5, w = Math.ceil((this.ow * 2) / D) + 2, h = Math.ceil((this.oh * 2) / D) + 2, H = this._H || (this._H = new Float32Array(w * h).fill(NaN)), ox = this.ox, oz = this.oz, at = (i, j) => { const k = j * w + i, v = H[k]; return v === v ? v : (H[k] = f(ox + i * D, oz + j * D)); };
    return (x, z) => { const a = (x - ox) / D, b = (z - oz) / D, i = Math.floor(a), j = Math.floor(b); if (i < 0 || j < 0 || i > w - 2 || j > h - 2 || (exact && this.look(x, z) & exact)) return f(x, z); const u = a - i, v = b - j; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v; };
  }
  tick(name) { const t = performance.now(); if (this._t) this.time[this._n] = Math.round(t - this._t + (this.time[this._n] || 0)); this._t = t; this._n = name; }
  mark(x, z, b) { const i = ((x - this.ox) / 2) | 0, j = ((z - this.oz) / 2) | 0; if (i >= 0 && j >= 0 && i < this.ow && j < this.oh) this.occ[j * this.ow + i] |= b; }
  look(x, z) { const i = ((x - this.ox) / 2) | 0, j = ((z - this.oz) / 2) | 0; return i >= 0 && j >= 0 && i < this.ow && j < this.oh ? this.occ[j * this.ow + i] : 2; }
  // 半径 r の中が空いているか
  free(x, z, r, bits = 11) { if (this.look(x, z) & bits) return false; for (let a = -r; a <= r + 0.01; a += Math.min(2, r || 1)) for (let b = -r; b <= r + 0.01; b += Math.min(2, r || 1)) if (this.look(x + a, z + b) & bits) return false; return !(this.wet && this.wet(x, z)) && !this.onAny(x, z, Math.max(1.2, r * 0.8), null); } // 走れる範囲（交差点の円・遊歩道のコースも）の 1m 外まで
  rasterPoly(P, bit) {
    let z0 = Infinity, z1 = -Infinity; for (const p of P) { if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1]; }
    for (let j = Math.max(0, Math.floor((z0 - this.oz) / 2)); j <= Math.min(this.oh - 1, Math.floor((z1 - this.oz) / 2)); j++) {
      const z = this.oz + j * 2 + 1, X = []; for (let i = 0, n = P.length; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; if ((a[1] > z) !== (b[1] > z)) X.push(a[0] + ((z - a[1]) / (b[1] - a[1])) * (b[0] - a[0])); }
      X.sort((a, b) => a - b); for (let k = 0; k + 1 < X.length; k += 2) for (let i = Math.max(0, Math.floor((X[k] - this.ox) / 2)); i <= Math.min(this.ow - 1, Math.floor((X[k + 1] - this.ox) / 2)); i++) this.occ[j * this.ow + i] |= bit;
    }
    for (const p of P) this.mark(p[0], p[1], bit);
  }
  // 路面の高さ（線 L の点 i の近く）
  hy(L, i, x, z) { return L.up[i] ? L.P[i][4] : this.gnd(x, z); }

  // ---- 路面・縁石・歩道・柵 ----
  surfaces() {
    const tp = this.tape; if (!tp || tp.w) this.surfaces0(); else {
      try { this.surfaces0(); tp.mark(0xa5a); } catch (e) { console.warn('街の形の記録が使えないので計算し直す', e.message); this.tapeBad = true; this.tape = null; for (const K of Object.values(this.C.kinds)) K.map = K.lg = null; this.C.map.clear(); this.runs = this.ends = this.arcs = undefined; this.surfaces0(); }
    }
    if (tp?.w) tp.mark(0xa5a); this.tape = null; // 記録は路面・縁石だけ（地面は cityGround.js）
  }
  surfaces0() {
    this.tick('roads'); const C = this.C, U = 1 / 9.5, c = this.corridor;
    for (const L of this.net.links) {
      const P = L.P, n = L.n, W = (i) => P[i][2] + EDGE;
      L.hL = new Float32Array(n); L.hC = new Float32Array(n); L.hR = new Float32Array(n);
      for (let i = 0; i < n; i++) { const w = W(i), p = P[i]; L.hL[i] = this.hy(L, i, p[0] - L.nx[i] * w, p[1] - L.nz[i] * w); L.hC[i] = this.hy(L, i, p[0], p[1]); L.hR[i] = this.hy(L, i, p[0] + L.nx[i] * w, p[1] + L.nz[i] * w); }
      if (L.soil === 1 && this.real) { this.real.soilRoad(L); this.ruts(L); L.inner = true; continue; } // 公園の中のコース：地面の種類（土・芝）のまま
      const fn = this.stream && L.soil !== 1 ? this.fineStrip(L, W) : null;
      for (let i = 0; i < n - 1; i++) {
        if (fn && fn(i)) continue;
        const p = P[i], q = P[i + 1], g = C.at(L.soil === 1 ? 'terr' : 'road', p[0], p[1]); g.rgb(L.soil === 1 ? SOIL : ROAD);
        const a = W(i), b = W(i + 1), y = 0.03, v = (x, h, z) => [x, h + y, z];
        const A = v(p[0] - L.nx[i] * a, L.hL[i], p[1] - L.nz[i] * a), B = v(p[0], L.hC[i], p[1]), D = v(p[0] + L.nx[i] * a, L.hR[i], p[1] + L.nz[i] * a), A2 = v(q[0] - L.nx[i + 1] * b, L.hL[i + 1], q[1] - L.nz[i + 1] * b), B2 = v(q[0], L.hC[i + 1], q[1]), D2 = v(q[0] + L.nx[i + 1] * b, L.hR[i + 1], q[1] + L.nz[i + 1] * b);
        g.need(6, 12); const k = g.n; for (const V of [A, B, D, A2, B2, D2]) g.v(V[0], V[1], V[2], 0, 1, 0, V[0] * U, V[2] * U);
        g.i3(k, k + 1, k + 3); g.i3(k + 1, k + 4, k + 3); g.i3(k + 1, k + 2, k + 4); g.i3(k + 2, k + 5, k + 4);
      }
      if (L.soil === 1) { this.ruts(L); L.inner = true; } else this.sides(L, c); // 土のコースには、縁石・歩道・白線・街灯・電柱を置かない
    }
    for (const R of this.ramps || []) this.ramp(R);
    this.runWidths(); this.tick('roads2');
    // 橋・高架の下と横には、木・家・駐車場を置かない（橋の面から突き出る）
    for (const L of this.net.links) for (let i = 0; i < L.n; i++) if (L.up[i]) { const p = L.P[i], w = p[2] + EDGE + 3; for (let a = -w; a <= w; a += 2) for (let b = -w; b <= w; b += 2) if (a * a + b * b < w * w) this.mark(p[0] + a, p[1] + b, 8); }
    // 交差点・道の端の円：路面と同じ材質・同じ UV なので継ぎ目が見えない。外側に歩道の帯と縁石
    const disc0 = (g, x, z, r, yAt, dy, seg, U2) => { g.need(seg + 2, seg * 3); const c0 = g.v(x, yAt(x, z) + dy, z, 0, 1, 0, x * U2, z * U2); for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; g.v(px, yAt(px, pz) + dy, pz, 0, 1, 0, px * U2, pz * U2); } for (let k = 0; k < seg; k++) g.i3(c0, c0 + 2 + k, c0 + 1 + k); };
    const disc = (g, x, z, r, yAt, dy, seg, U2) => { const tp = this.tape, m = !this.stream ? 1 : tp && !tp.w ? tp.get(3) : this.rings(x, z, r, yAt, yAt(x, z)); if (tp?.w) tp.put(m, 3); if (m === 1) return disc0(g, x, z, r, yAt, dy, seg, U2); g.need(seg * m + 1, seg * (m * 6 - 3)); const v = (a, b) => g.v(a, yAt(a, b) + dy, b, 0, 1, 0, a * U2, b * U2), c0 = v(x, z); for (let q = 1; q <= m; q++) for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2; v(x + (Math.cos(a) * r * q) / m, z + (Math.sin(a) * r * q) / m); } for (let k = 0; k < seg; k++) { const l = (k + 1) % seg; g.i3(c0, c0 + 1 + l, c0 + 1 + k); for (let q = 1; q < m; q++) { const a = c0 + 1 + (q - 1) * seg, b = a + seg; g.i3(a + k, a + l, b + k); g.i3(a + l, b + l, b + k); } } };
    const DG = new Map(), dk = (x, z) => Math.floor(x / 30) * 65536 + Math.floor(z / 30); for (const d of this.discs) { const k = dk(d[0], d[1]); (DG.get(k) || DG.set(k, []).get(k)).push(d); }
    const covered = (q) => { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const d of DG.get(dk(q[0] + a * 30, q[1] + b * 30)) || []) if (d[2] - Math.hypot(d[0] - q[0], d[1] - q[1]) >= q[2] + EDGE) return true; return false; }; // 交差点の円にすっぽり入る端は描かない
    for (const L of this.net.links) for (const e of [0, n1(L)]) if (!L.up[e] && !covered(L.P[e]) && L.soil !== 1) { const q = L.P[e], g = C.at('road', q[0], q[1]); g.rgb(ROAD); disc(g, q[0], q[1], q[2] + EDGE, (x, z) => this.gnd(x, z), 0.029, 16, U); }
    // 途中の継ぎ目（折れた所）の外側のすき間
    for (const L of this.net.links) for (let i = 1; i < L.n - 1; i++) if (!L.up[i] && L.soil !== 1 && L.nx[i - 1] * L.nx[i + 1] + L.nz[i - 1] * L.nz[i + 1] < 0.9) { const q = L.P[i], g = C.at('road', q[0], q[1]); g.rgb(ROAD); disc(g, q[0], q[1], q[2] + EDGE, (x, z) => this.gnd(x, z), 0.029, 14, U); }
    // 円の高さの値が、車の走る道（橋）の高さと違う所：いちばん近い道の中心線の高さに合わせる（宙に浮いた円・沈んだ円を作らない）
    const LS = []; for (const L of this.net.links) for (let i = 0; i < L.n - 1; i++) LS.push([L, i]); const LX = Float64Array.from(LS, ([L, i]) => L.P[i][0]), LZ = Float64Array.from(LS, ([L, i]) => L.P[i][1]), LG = new Map(); for (let k = 0; k < LX.length; k++) { const c = Math.floor(LX[k] / 60) * 65536 + Math.floor(LZ[k] / 60); (LG.get(c) || LG.set(c, []).get(c)).push(k); }
    const alongRoad = (x, z, r, y) => {
      const Q = [], R = r + 14, K = []; for (let a = Math.floor((x - R) / 60); a <= Math.floor((x + R) / 60); a++) for (let b = Math.floor((z - R) / 60); b <= Math.floor((z + R) / 60); b++) for (const k of LG.get(a * 65536 + b) || []) K.push(k); K.sort((a, b) => a - b); for (const k of K) { const ex = LX[k] - x, ez = LZ[k] - z; if (ex >= R || ex <= -R || ez >= R || ez <= -R) continue; const [L, i] = LS[k], a = L.P[i], b = L.P[i + 1]; if (Math.hypot(ex, ez) < R) Q.push([a[0], a[1], L.hC[i], b[0] - a[0], b[1] - a[1], L.hC[i + 1] - L.hC[i]]); }
      const f = (px, pz) => { let bd = 1e9, h = y; for (const q of Q) { const l = q[3] * q[3] + q[4] * q[4] || 1, t = Math.max(0, Math.min(1, ((px - q[0]) * q[3] + (pz - q[1]) * q[4]) / l)), e = Math.hypot(q[0] + q[3] * t - px, q[1] + q[4] * t - pz); if (e < bd) { bd = e; h = q[2] + q[5] * t; } } return h; }; return Math.abs(f(x, z) - y) > 0.3 ? f : null;
    };
    for (const [x, z, r, y0] of this.discs) {
      const fit = y0 ? alongRoad(x, z, r, y0) : null, y = fit ? fit(x, z) : y0; const rim = this.stream ? null : new Map(), yAt = fit || (y != null ? () => y : this.stream ? this.gnd : (a, b) => { const k = Math.round(a * 20) * 1e6 + Math.round(b * 20); let v = rim.get(k); if (v == null) rim.set(k, (v = this.gnd(a, b))); return v; }); let g = C.at('road', x, z); // 円周の高さは路面・歩道・縁石で使い回す
       g.rgb(ROAD); if (this.stream && r < 6.01 && !y0) this.fan(g, x, z, r, yAt, r < 1.5 ? 10 : r < 3 ? 14 : 20, U); else disc(g, x, z, r, yAt, 0.029, 24, U); // 南横浜の隅切りは小さい円の列（約2万個）：分割は縁の誤差 8cm 以内で少なく
      if (this.stream) { // 歩道の輪は、道の中に隠れない所だけ高さを求めて描く
        const tp = this.tape, rd = tp && !tp.w, N = r < 6.01 ? 12 : 24, cy = y ?? this.gnd(x, z), V = []; let m = 0; this.corridor.levelY = cy; if (rd) { if (tp.get(1)) for (let k = 0; k < N; k++) { const v = tp.get(1); V.push(v); m += v; } } else for (let k = 0; k < N; k++) { const q = ((k + 0.5) / N) * Math.PI * 2, X = Math.cos(q), Z = Math.sin(q), v = r < 6.01 ? !(this.within(x + X * (r + 1.3), z + Z * (r + 1.3), -0.2) && this.within(x + X * (r + 2.6), z + Z * (r + 2.6), 0)) : !this.within(x + X * (r + 1.3), z + Z * (r + 1.3), -1.5); V.push(v); m += v; }
        if (tp?.w) { tp.put(!!m, 1); if (m) for (const v of V) tp.put(v, 1); }
        if (m) { g = C.at('walk', x, z); g.rgb(0xd0ccc2); g.need(m * 4, m * 6); const at = (k) => { const a = (k / N) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a); let k0 = 0; for (const [q, d] of [[r, -0.012], [r + 2.6, -0.005]]) { const px = x + ca * q, pz = z + sa * q; k0 = g.v(px, yAt(px, pz) + d, pz, 0, 1, 0, px * 0.5, pz * 0.5); } return k0 - 1; }; let last = -1, lk = -2; for (let k = 0; k < N; k++) if (V[k]) { const a = lk === k ? last : at(k), b = at(k + 1); g.i3(a, b, a + 1); g.i3(a + 1, b, b + 1); last = b; lk = k + 1; } }
        this.rim(x, z, r, yAt, cy); continue;
      }
      g = C.at('walk', x, z); g.rgb(0xd0ccc2); g.need(50, 144); { const k0 = g.n; for (let k = 0; k <= 24; k++) { const a = (k / 24) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a); for (const [q, d] of [[r, 0.0], [r + 2.6, 0.01]]) { const px = x + ca * q, pz = z + sa * q; g.v(px, yAt(px, pz) + d, pz, 0, 1, 0, px * 0.5, pz * 0.5); } } this.corridor.levelY = y ?? this.gnd(x, z); for (let k = 0; k < 24; k++) { const a = k0 + k * 2, q = ((k + 0.5) / 24) * Math.PI * 2; if (this.within(x + Math.cos(q) * (r + 1.3), z + Math.sin(q) * (r + 1.3), -1.5)) continue; g.i3(a, a + 2, a + 1); g.i3(a + 1, a + 2, a + 3); } }
      this.rim(x, z, r, yAt, y ?? this.gnd(x, z));
    }
    this.tick('smooth'); this.smoothEdges(); if (this.stream) { this.trimEdges(); this.easeEdges(); this.joinEdges(); } this.tick('edges'); this.drawSides();
  }
  // 南横浜だけ：首都高の出入口の、街路と同じ高さの区間。街路と同じ舗装にし、縁石・外側線は街路の線とつなぐ（形は出入口の線 C のまま。at0：先の丸い端が始点か）
  ramp({ P: Q, end }) {
    const n = Q.length, U = 1 / 9.5, C = this.C, W = (i) => Q[i][2] + EDGE, L = { P: Q, n, s: new Float32Array(n), nx: new Float32Array(n), nz: new Float32Array(n), id: 1, up: Q.map(() => false), trim: [0, 0], soil: 0 };
    for (let i = 0; i < n; i++) { if (i) L.s[i] = L.s[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]); const [x, z] = smooth(Q, i); L.nx[i] = -z; L.nz[i] = x; } L.len = L.s[n - 1];
    const on = (x, z, y) => (this.surf ? this.surf(x, z, y) : Math.max(y - 0.01, this.gnd(x, z))), h = (i, o) => on(Q[i][0] + L.nx[i] * o, Q[i][1] + L.nz[i] * o, Q[i][4]); /* 車が乗る高さ（すその 0.4m は地面から少しずつ上がる） */ const hs = (i, o) => { const y = this.gnd(Q[i][0] + L.nx[i] * o, Q[i][1] + L.nz[i] * o); return Math.abs(y - Q[i][4]) < 0.2 ? y : Math.max(Q[i][4] - 0.01, y); }; /* 縁（車の乗る幅の外）は街路の面に */ L.hL = Q.map((q, i) => hs(i, -W(i))); L.hC = Q.map((q, i) => h(i, 0)); L.hR = Q.map((q, i) => hs(i, W(i)));
    const v = (g, x, y, z) => g.v(x, y + 0.026, z, 0, 1, 0, x * U, z * U);
    for (let i = 0; i < n - 1; i++) { const g = C.at('road', Q[i][0], Q[i][1]), N = 6; g.rgb(ROAD); g.need(N * 2 + 2, N * 6); const k = g.n; for (const j of [i, i + 1]) for (let c = 0; c <= N; c++) { const o = c === 0 ? -W(j) : c === N ? W(j) : (((c - 1) / (N - 2)) * 2 - 1) * Q[j][2]; v(g, Q[j][0] + L.nx[j] * o, c === 0 ? L.hL[j] : c === N ? L.hR[j] : h(j, o), Q[j][1] + L.nz[j] * o); } for (let c = 0; c < N; c++) { const a = k + c, b = a + N + 1; g.i3(a, a + 1, b); g.i3(a + 1, b + 1, b); } } // 街路と重なる所で折れるので横に細かく
    this.sides(L, this.corridor); const e = end ? n - 1 : 0, [x, z] = Q[e], r = W(e), y = (a, b) => on(a, b, Q[e][4]), g = C.at('road', x, z); g.rgb(ROAD); g.need(26, 72); const c0 = v(g, x, y(x, z), z); // 先の丸い端
    for (let k = 0; k <= 24; k++) { const a = (k / 24) * Math.PI * 2, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r; v(g, X, y(X, Z), Z); } for (let k = 0; k < 24; k++) g.i3(c0, c0 + 2 + k, c0 + 1 + k); this.rim(x, z, r, y, Q[e][4]);
  }
  // 南横浜の隅切りの小さい円：ほかの面 1 つの中にすっぽり入る扇形は描かない（道の区間と、先に描いた円だけを見る。互いに相手まかせにして穴が開かないように）
  fan(g, x, z, r, yAt, N, U, twice) {
    const tp = this.tape, rd = tp && !tp.w; if (rd && !tp.get(1)) return; const c = this.corridor, key = (a, b, q) => a + ',' + b + ',' + q; if (!rd && !this.dOrd) { this.onAny(x, z, 0, null); this.dOrd = new Map(); this.discs.forEach((d, i) => { const k = key(d[0], d[1], d[2]); if (!d[3] && !this.dOrd.has(k)) this.dOrd.set(k, i); }); this.sOrd = Float64Array.from(c.segs, (s) => (s.ax === s.bx && s.az === s.bz ? this.dOrd.get(key(s.ax, s.az, s.hw)) ?? 1e9 : -1)); }
    const me = rd ? 0 : this.dOrd.get(key(x, z, r)) ?? 0, hide = new Uint8Array(N), CS = 10, cy = yAt(x, z), P = []; for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2; P.push([x + Math.cos(a) * r, z + Math.sin(a) * r]); }
    if (rd) for (let k = 0; k < N; k++) hide[k] = tp.get(1); else for (const i of this.sg.get(Math.floor(x / CS) * 65536 + Math.floor(z / CS)) || []) {
      const s = c.segs[i], dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz; if (this.sOrd[i] >= me || s.road === 'ramp' || (s.y != null && Math.abs(s.y - cy) > 0.5) || (l2 < 1e-6 && this.sOrd[i] < 0)) continue;
      const hw = s.hw - 0.03, inn = (a, b) => { const t = l2 > 0 ? ((a - s.ax) * dx + (b - s.az) * dz) / l2 : 0; if (t < 0 || t > 1) return false; /* 描いた面は区間の四角形だけ（端の丸みは描いていない） */ return hw > 0 && (a - s.ax - dx * t) ** 2 + (b - s.az - dz * t) ** 2 < hw * hw; }; if (!inn(x, z)) continue;
      let p = inn(...P[N - 1]); for (let k = 0; k < N; k++) { const q = inn(...P[k]); if (p && q) hide[(k + N - 1) % N] = 1; p = q; }
    }
    let m = 0; for (const h of hide) m += !h; if (tp?.w) { tp.put(!!m, 1); if (m) for (const h of hide) tp.put(h, 1); } if (!m) return; const nr0 = rd ? tp.get(3) : 0; if (nr0 > 2 && !twice) return this.fan(g, x, z, r, yAt, N * 2, U, nr0); const RY = nr0 > 1 ? null : P.map((p, k) => (hide[k] && hide[(k + N - 1) % N] ? cy : yAt(p[0], p[1]))), nr = rd ? nr0 : r < 0.8 ? 1 : Math.max(twice || 0, this.rings(x, z, r, yAt, cy, RY)); if (tp?.w) tp.put(nr, 3); if (nr > 2 && !twice) return this.fan(g, x, z, r, yAt, N * 2, U, nr); // うねりの強い所は角も 2 倍に
    if (nr > 1) { g.need(1 + m * 2 * nr, m * (nr * 6 - 3)); const v = (a, b) => g.v(a, yAt(a, b) + 0.029, b, 0, 1, 0, a * U, b * U), c0 = v(x, z), ray = (k) => { const s = g.n, p = P[k % N]; for (let q = 1; q <= nr; q++) v(x + ((p[0] - x) * q) / nr, z + ((p[1] - z) * q) / nr); return s; }; let last = 0, lk = -1; for (let k = 0; k < N; k++) if (!hide[k]) { const a = lk === k ? last : ray(k), b = ray(k + 1); g.i3(c0, b, a); for (let q = 1; q < nr; q++) { g.i3(a + q - 1, b + q - 1, a + q); g.i3(b + q - 1, b + q, a + q); } last = b; lk = k + 1; } return; }
    g.need(m * 2 + 1, m * 3); const v = (a, b, y) => g.v(a, y + 0.029, b, 0, 1, 0, a * U, b * U), c0 = v(x, z, cy); let last = 0, lk = -1; for (let k = 0; k < N; k++) if (!hide[k]) { const p = P[k], q = P[(k + 1) % N], a = lk === k ? last : v(p[0], p[1], RY[k]), b = v(q[0], q[1], RY[(k + 1) % N]); g.i3(c0, b, a); last = b; lk = k + 1; }
  }
  // 南横浜の坂・ねじれた路面：点の間をまっすぐ張ると、車の乗る高さから 1.5cm より離れる所だけ、縦（2〜4）・横（4）に分けて張る。となりの区間との境は同じ点を使う（すき間を作らない）
  fineStrip(L, W) {
    const P = L.P, n = L.n, T1 = 0.012, T2 = 0.02, tol = (i) => (!this.onCourse || this.onCourse(P[i][0], P[i][1]) ? T1 : T2), U = 1 / 9.5, gnd = this.gnd, Q = new Array(n), at = (i, t, o) => { const p = P[i], q = P[i + 1], w = (W(i) * (1 - t) + W(i + 1) * t) * o; return [p[0] + (q[0] - p[0]) * t + (L.nx[i] * (1 - t) + L.nx[i + 1] * t) * w, p[1] + (q[1] - p[1]) * t + (L.nz[i] * (1 - t) + L.nz[i + 1] * t) * w]; };
    const flat = (i) => Math.max(L.hL[i], L.hC[i], L.hR[i], L.hL[i + 1], L.hC[i + 1], L.hR[i + 1]) - Math.min(L.hL[i], L.hC[i], L.hR[i], L.hL[i + 1], L.hC[i + 1], L.hR[i + 1]) < 0.02;
    const X = (i, o) => { const w = W(i) * o; return gnd(P[i][0] + L.nx[i] * w, P[i][1] + L.nz[i] * w); };
    // 横の並び：点 i の 9 点の高さ。段 0＝左・中・右だけ、1＝4 等分、2＝8 等分（間はまっすぐ）
    const tp = this.tape, rd = tp && !tp.w; if (tp) tp.mark(n & 4095);
    for (let i = 0; i < n; i++) {
      const l = L.hL[i], c = L.hC[i], r = L.hR[i]; if (rd) { const k = tp.get(1) ? 1 + tp.get(1) : 0; if (!k) { Q[i] = 0; continue; } const a = X(i, -0.5), b = X(i, 0.5); Q[i] = k === 2 ? [l, X(i, -0.75), a, X(i, -0.25), c, X(i, 0.25), b, X(i, 0.75), r, 2] : [l, (l + a) / 2, a, (a + c) / 2, c, (c + b) / 2, b, (b + r) / 2, r, 1]; continue; }
      if (L.up[i] || ((i === 0 || flat(i - 1)) && (i === n - 1 || flat(i)))) { Q[i] = 0; continue; }
      const TOL = tol(i), a = X(i, -0.5), b = X(i, 0.5); if (Math.abs(a - (l + c) / 2) <= TOL && Math.abs(b - (r + c) / 2) <= TOL && Math.abs(l - c) < 0.12 && Math.abs(r - c) < 0.12) { Q[i] = 0; continue; }
      const q = [X(i, -0.75), X(i, -0.25), X(i, 0.25), X(i, 0.75)], e = Math.max(Math.abs(q[0] - (l + a) / 2), Math.abs(q[1] - (a + c) / 2), Math.abs(q[2] - (c + b) / 2), Math.abs(q[3] - (b + r) / 2)); Q[i] = e > TOL * 1.6 ? [l, q[0], a, q[1], c, q[2], b, q[3], r, 2] : [l, (l + a) / 2, a, (a + c) / 2, c, (c + b) / 2, b, (b + r) / 2, r, 1];
    }
    if (tp?.w) for (let i = 0; i < n; i++) { tp.put(!!Q[i], 1); if (Q[i]) tp.put(Q[i][9] === 2, 1); }
    const row = (i) => { if (Q[i]) return Q[i]; const l = L.hL[i], c = L.hC[i], r = L.hR[i]; return [l, l * 0.75 + c * 0.25, (l + c) / 2, l * 0.25 + c * 0.75, c, c * 0.75 + r * 0.25, (c + r) / 2, c * 0.25 + r * 0.75, r, 0]; };
    const G = new Float64Array(9); L.fn = new Uint8Array(n); // 印：線（paint）も実際の路面の高さで引く区間
    return (i) => {
      let m = 1, wide = 0, slim = 0; const TOL = tol(i); if (rd) { if (!tp.get(1)) return false; m = tp.get(2) + 1; wide = tp.get(1); slim = tp.get(1); } else if (!L.up[i] && !L.up[i + 1] && !flat(i)) { let e = 0; const A = row(i), B = row(i + 1); if (!Q[i] && !Q[i + 1]) { for (let c = 0; c < 9; c += 4) { const p = at(i, 0.5, c / 4 - 1); e = Math.max(e, Math.abs(gnd(p[0], p[1]) - (A[c] + B[c]) / 2)); } if (e < TOL * 0.5) { if (tp) tp.put(0, 1); return false; } } const p8 = at(i, 0.5, 1), g8 = gnd(p8[0], p8[1]); e = Math.max(e, Math.abs(g8 - (A[8] + B[8]) / 2)); for (let c = 0; c < 8; c++) { const p = at(i, 0.5, c / 4 - 1), q = c & 1 ? at(i, 0.5, c / 4 - 0.75) : null, gm = gnd(p[0], p[1]), d = Math.abs(gm - (A[c] + B[c]) / 2); if (d > e) e = d; if ((c & 1) && d > TOL) wide = 1; G[c] = gm; if (q) { const d2 = Math.abs(gnd((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) - (A[c + 1] + B[c]) / 2); if (d2 > e) e = d2; } } m = e < TOL ? 1 : e < TOL * 2.5 ? 2 : e < TOL * 5.8 ? 3 : 4; if (!Q[i] && !Q[i + 1]) { slim = 1; for (let c = 1; c < 8; c++) { const k = c < 4 ? 0 : 4, w = (c - k) / 4; if (Math.abs(G[k] * (1 - w) + (k ? g8 : G[4]) * w - G[c]) > 0.008) slim = 0; } } /* 横にはまっすぐ：縦だけ分ける */ } // up：橋の面はまっすぐ
      if (!rd) { const no = m === 1 && !Q[i] && !Q[i + 1]; if (tp) { tp.put(!no, 1); if (!no) { tp.put(m - 1, 2); tp.put(wide, 1); tp.put(slim, 1); } } if (no) return false; } L.fn[i] = 1;
      const g = this.C.at('road', P[i][0], P[i][1]), A = row(i), B = row(i + 1), N = wide || A[9] === 2 || B[9] === 2 ? 8 : slim ? 2 : 4, f = 8 / N; g.rgb(ROAD); g.need((m + 1) * (N + 1), m * N * 6); const k0 = g.n;
      for (let j = 0; j <= m; j++) for (let c = 0; c <= N; c++) { const p = at(i, j / m, (c / N) * 2 - 1), y = j === 0 ? A[c * f] : j === m ? B[c * f] : gnd(p[0], p[1]); g.v(p[0], y + 0.03, p[1], 0, 1, 0, p[0] * U, p[1] * U); }
      for (let j = 0; j < m; j++) for (let c = 0; c < N; c++) { const k = k0 + j * (N + 1) + c, l = k + N + 1; g.i3(k, k + 1, l); g.i3(k + 1, l + 1, l); }
      return true;
    };
  }
  // 円の中が曲がっている（中心と縁をまっすぐ結ぶと 1.5cm より離れる）ときの、輪の数
  rings(x, z, r, yAt, c, H) { let e = 0; if (!H && r > 6) { H = []; for (let k = 0; k < 12; k++) H.push(yAt(x + Math.cos(k * 0.5236) * r, z + Math.sin(k * 0.5236) * r)); } if (H) for (const h of H) e = Math.max(e, Math.abs(h - c)); else for (let k = 0; k < 3; k++) { const a = k * 2.0944 + 0.2; e = Math.max(e, Math.abs(yAt(x + Math.cos(a) * r, z + Math.sin(a) * r) - c)); } if (e < 0.02) return 1; e = 0; if (H) { const n = H.length, st = n < 16 ? 1 : 2; for (let q = 0; q < n; q += st) { const a = (q / n) * Math.PI * 2; if (H[q] === c) continue; e = Math.max(e, Math.abs(yAt(x + (Math.cos(a) * r) / 2, z + (Math.sin(a) * r) / 2) - (c + H[q]) / 2)); } for (let q = 0; q < n; q++) { const u = H[q], v = H[(q + 1) % n]; if (u !== c && v !== c && Math.abs(u - v) > 0.13) e = Math.max(e, 0.014); } } else for (let k = 0; k < 6; k++) { const a = k * 1.0472 + 0.4, X = Math.cos(a) * r, Z = Math.sin(a) * r; e = Math.max(e, Math.abs(yAt(x + X / 2, z + Z / 2) - (c + yAt(x + X, z + Z)) / 2)); } const q = !this.onCourse || this.onCourse(x, z) ? 1 : 1.15; return e < 0.013 * q ? 1 : e < 0.04 * q ? 2 : e < 0.1 * q ? 3 : 5; }
  // 縁石 1 区間（道側の面と上の面。n は道から外へ向く向き）
  curb(g, ax, ay, az, bx, by, bz, nx, nz, h = 0.15) { g.quad(ax, ay, az, bx, by, bz, bx, by + h, bz, ax, ay + h, az, -nx, 0, -nz); g.quad(ax, ay + h, az, bx, by + h, bz, bx + nx * 0.18, by + h, bz + nz * 0.18, ax + nx * 0.18, ay + h, az + nz * 0.18, 0, 1, 0); }
  // 道の縁の点（線 L の点 i と i+1 の間の t、横 sd 側）
  edgeAt(L, sd, i, t) {
    const P = L.P, j = Math.min(i + 1, L.n - 1), p = P[i], q = P[j], u = 1 - t, H = sd < 0 ? L.hL : L.hR, bit = sd < 0 ? 1 : 2; let X = (L.nx[i] * u + L.nx[j] * t) * sd, Z = (L.nz[i] * u + L.nz[j] * t) * sd; const l = Math.hypot(X, Z) || 1; X /= l; Z /= l; const w = p[2] * u + q[2] * t + EDGE;
    return { x: p[0] * u + q[0] * t + X * w, z: p[1] * u + q[1] * t + Z * w, X, Z, y: H[i] * u + H[j] * t + 0.02, s: L.s[i] * u + L.s[j] * t, cy: p[4] * u + q[4] * t, wk: Math.max(1.2, Math.min(5, p[3] * u + q[3] * t)), side: !!(p[5] & bit) && !!(q[5] & bit), w: 0, r: w, cx: p[0] * u + q[0] * t, cz: p[1] * u + q[1] * t };
  }
  // 道・交差点の円の縁から lim m 以内か（corridor.query と同じ形。はい・いいえだけなので、細かい格子で速く。cy が null なら高さを見ない）
  onAny(x, z, lim, cy) {
    const CS = 10, c = this.corridor, far = lim > 0.3; const mk = (pad) => { const m = new Map(); c.segs.forEach((s, k) => { const e = s.hw + pad; for (let a = Math.floor((Math.min(s.ax, s.bx) - e) / CS); a <= Math.floor((Math.max(s.ax, s.bx) + e) / CS); a++) for (let b = Math.floor((Math.min(s.az, s.bz) - e) / CS); b <= Math.floor((Math.max(s.az, s.bz) + e) / CS); b++) { const q = a * 65536 + b; (m.get(q) || m.set(q, []).get(q)).push(k); } }); return m; };
    const big = (m) => { for (const A of m.values()) A.sort((a, b) => c.segs[b].hw - c.segs[a].hw); return m; }; // 広い物から調べる（中に入っていれば、すぐ答えが出る）
    if (!this.sF) { const F = (this.sF = new Float64Array(c.segs.length * 7)); c.segs.forEach((s, k) => { const dx = s.bx - s.ax, dz = s.bz - s.az; F.set([s.ax, s.az, dx, dz, dx * dx + dz * dz || 1, s.hw, s.y ?? NaN], k * 7); }); }
    const A = (far ? this.sg2 || (this.sg2 = big(mk(3))) : this.sg1 || (this.sg1 = big(new Map([...(this.sg ||= mk(0.3))].map(([k, v]) => [k, v.slice()]))))).get(Math.floor(x / CS) * 65536 + Math.floor(z / CS)); if (!A) return false; const tol = c.leveled ? c.levelTol || 3.5 : 1e9, F = this.sF;
    for (let k = 0; k < A.length; k++) { const i = A[k] * 7, px = x - F[i], pz = z - F[i + 1], dx = F[i + 2], dz = F[i + 3], r = F[i + 5] + lim; let t = (px * dx + pz * dz) / F[i + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px - dx * t, ez = pz - dz * t; if (r > 0 && ex * ex + ez * ez < r * r && !(cy !== null && Math.abs(F[i + 6] - cy) > tol)) return true; } // 高さの無い物（NaN）は、いつも同じ高さとみなす
    return false;
  }
  // corridor.query(x, z).d < lim と同じ答え（近い格子だけを見る。中央分離帯などの当たりの上は道の外として扱う）
  within(x, z, lim) {
    const c = this.corridor, lv = c.leveled ? c.levelY ?? null : null, CS = 10; if (!this.onAny(x, z, lim, lv)) return false; const pad = 2.2;
    if (!this.og) { this.og = new Map(); c.obs.forEach((s) => { const e = s.hw + pad; for (let a = Math.floor((Math.min(s.ax, s.bx) - e) / CS); a <= Math.floor((Math.max(s.ax, s.bx) + e) / CS); a++) for (let b = Math.floor((Math.min(s.az, s.bz) - e) / CS); b <= Math.floor((Math.max(s.az, s.bz) + e) / CS); b++) { const q = a * 65536 + b; (this.og.get(q) || this.og.set(q, []).get(q)).push(s); } }); }
    for (const s of this.og.get(Math.floor(x / CS) * 65536 + Math.floor(z / CS)) || []) { if (lv != null && s.y != null && Math.abs(s.y - lv) > (c.levelTol || 3.5)) continue; const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz; let t = l2 > 0 ? ((x - s.ax) * dx + (z - s.az) * dz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = x - s.ax - dx * t, ez = z - s.az - dz * t, r = s.hw - lim; if (r >= 0 && ex * ex + ez * ez <= r * r) return false; }
    return true;
  }
  covered(x, z, X, Z, cy) { return this.onAny(x + X * 0.3, z + Z * 0.3, 0.1, cy); } // 縁の少し外が、ほかの道・交差点の中か
  // 歩道の幅（隣の道の車道にかからない所まで）
  walkW(x, z, X, Z, cy, w) { const tp = this.tape; if (tp && !tp.w) return w * (tp.get(3) / 4); let k = 4; while (k && this.onAny(x + X * w * (k / 4), z + Z * w * (k / 4), 0.05, cy)) k--; if (tp) tp.put(k, 3); return w * (k / 4); }
  // 縁石と歩道。縁は「道と交差点の円を合わせた形の外側の線」なので、境目をはさみうちで求めて円弧の縁石とぴったりつなぐ
  // 土のコースの薄い轍（左右 1 本ずつ）と、両端の石灰の線（とびとび）
  ruts(L) {
    const C = this.C, at = (i, o) => { const p = L.P[i], x = p[0] + L.nx[i] * o, z = p[1] + L.nz[i] * o; return [x, this.hy(L, i, x, z) + 0.034, z]; };
    for (let i = 0; i < L.n - 1; i++) for (const [o, w, m, c] of [...(this.real ? [] : [[-0.8, 0.22, 'terr', RUT], [0.8, 0.22, 'terr', RUT]]), ...(i % 4 ? [] : [[-1, 0.05, 'paint', LIME], [1, 0.05, 'paint', LIME]])]) {
      const e = Math.abs(o) === 1 && m === 'paint', a = e ? o * (L.P[i][2] + EDGE - 0.25) : o, b = e ? o * (L.P[i + 1][2] + EDGE - 0.25) : o, g = C.at(m, L.P[i][0], L.P[i][1]); g.rgb(c); g.quad(...at(i, a - w), ...at(i, a + w), ...at(i + 1, b + w), ...at(i + 1, b - w), 0, 1, 0);
    }
  }
  sides(L, c) {
    const tp = this.tape, rec = (v) => { if (tp) tp.put(v, 1); return v; }, C = this.C, n = L.n; this.runs || (this.runs = []); this.ends || (this.ends = new Map());
    for (const sd of [-1, 1]) {
      const raw = [], E = []; for (let i = 0; i < n; i++) { const e = this.edgeAt(L, sd, i, 0); E.push(e); raw.push(L.up[i] ? true : tp && !tp.w ? tp.get(1) === 1 : rec(this.covered(e.x, e.z, e.X, e.Z, e.cy))); } L[sd < 0 ? 'openL' : 'openR'] = raw;
      let run = null; const close = () => { if (run && run.length > 1) { this.runs.push({ L, sd, V: run }); for (const e of [run[0], run.at(-1)]) if (e.side) { const k = Math.floor(e.x / 4) * 65536 + Math.floor(e.z / 4); (this.ends.get(k) || this.ends.set(k, []).get(k)).push(e); } } run = null; };
      const find = (i, a, b) => { for (let k = 0; k < 6; k++) { const m = (a + b) / 2; let on; if (tp && !tp.w) on = tp.get(1); else { const e = this.edgeAt(L, sd, i, m); on = rec(this.covered(e.x, e.z, e.X, e.Z, e.cy)); } if (on) a = m; else b = m; } return b; }; // a：道の中 b：外
      for (let i = 0; i < n - 1; i++) {
        if (L.up[i] || L.up[i + 1]) { close(); continue; } const o0 = raw[i], o1 = raw[i + 1]; if (o0 && o1) { close(); continue; }
        if (o0) { close(); const t = find(i, 0, 1); if (t < 0.98) run = [this.edgeAt(L, sd, i, t)]; else continue; } else if (!run) run = [E[i]];
        const V1 = o1 ? this.edgeAt(L, sd, i, find(i, 1, 0)) : E[i + 1], V0 = run.at(-1); if (V1.s - V0.s < 0.05) { if (o1) close(); continue; } run.push(V1); if (o1) close();
      }
      close();
    }
  }
  // 歩道の幅を先に決め、道の折れた所の外側は円弧にする
  runWidths() {
    for (const { V } of this.runs) {
      for (const e of V) if (e.side) e.w = this.walkW(e.x, e.z, e.X, e.Z, e.cy, e.wk);
      for (let k = V.length - 2; k > 0; k--) { const a = V[k - 1], b = V[k], c = V[k + 1], N = [[a, b], [b, c]].map(([p, q]) => { let x = -(q.cz - p.cz), z = q.cx - p.cx; const l = Math.hypot(x, z) || 1, s = x * b.X + z * b.Z < 0 ? -1 : 1; return [(x / l) * s, (z / l) * s]; }), [n0, n1] = N, dt = n0[0] * n1[0] + n0[1] * n1[1]; if (dt > 0.985 || dt < -0.5 || (n1[0] - n0[0]) * (c.cx - a.cx) + (n1[1] - n0[1]) * (c.cz - a.cz) < 0) continue; const m = Math.ceil(Math.acos(dt) / 0.2), O = []; for (let i = 0; i <= m; i++) { let X = n0[0] * (1 - i / m) + n1[0] * (i / m), Z = n0[1] * (1 - i / m) + n1[1] * (i / m); const l = Math.hypot(X, Z) || 1; X /= l; Z /= l; O.push({ ...b, X, Z, x: b.cx + X * b.r, z: b.cz + Z * b.r, s: b.s + (i - m / 2) * 0.02 }); } V.splice(k, 1, ...O); }
    }
  }
  // 縁の線（道の縁・交差点の円弧）の端どうしをつなぎ、つなぎ目のとがった所を外側へだけ広げてなめらかな曲線にする（走れる範囲は変えない。広げた分は路面で埋める）
  smoothEdges() {
    const PL = [...this.runs.map((r) => r.V), ...this.arcs.map((r) => r.V)], G = new Map(), E = [], REACH = 8, CAP = 2.6;
    PL.forEach((V, k) => { for (const q of [0, 1]) { const e = q ? V.at(-1) : V[0], o = { e, k, q, id: E.length, to: null }; E.push(o); const c = Math.floor(e.x / 4) * 65536 + Math.floor(e.z / 4); (G.get(c) || G.set(c, []).get(c)).push(o); } });
    const prs = []; for (const o of E) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const p of G.get((Math.floor(o.e.x / 4) + a) * 65536 + Math.floor(o.e.z / 4) + b) || []) if (p.id > o.id && p.k !== o.k && Math.abs(p.e.y - o.e.y) < 0.6) { const l = Math.hypot(p.e.x - o.e.x, p.e.z - o.e.z); if (l < 2.2) prs.push([l, o, p]); }
    prs.sort((a, b) => a[0] - b[0]); for (const [, o, p] of prs) if (!o.to && !p.to) { o.to = p; p.to = o; }
    // 端の近くの長い区間を 1m ほどに分ける
    const mix = (a, b, t) => { const m = (k) => a[k] + (b[k] - a[k]) * t, X = m('X'), Z = m('Z'), l = Math.hypot(X, Z) || 1; return { x: m('x'), z: m('z'), X: X / l, Z: Z / l, y: m('y'), s: m('s'), cy: a.cy, w: m('w'), wk: a.wk, side: a.side, r: a.r, cx: a.cx, cz: a.cz, add: true }; };
    PL.forEach((V, k) => { const n = V.length, D = [0]; for (let i = 1; i < n; i++) D.push(D[i - 1] + Math.hypot(V[i].x - V[i - 1].x, V[i].z - V[i - 1].z)); const T = D[n - 1], j0 = E[2 * k].to, j1 = E[2 * k + 1].to, near = (d) => (j0 && d < REACH) || (j1 && T - d < REACH), O = [V[0]]; for (let i = 1; i < n; i++) { const l = D[i] - D[i - 1]; if (l > 1.2 && l < 400) { const C = []; if (j0) for (let d = D[i - 1] + 1.3; d < Math.min(REACH + 1, D[i] - 0.4); d += 1.3) C.push(d); if (j1) for (let d = Math.max(T - REACH - 1, D[i - 1] + 0.4); d < D[i] - 0.4; d += 1.3) if (!C.length || d > C.at(-1) + 0.4) C.push(d); for (const d of C) O.push(mix(V[i - 1], V[i], (d - D[i - 1]) / l)); } O.push(V[i]); } V.length = 0; V.push(...O); let d = 0; V.forEach((e, i) => { if (i) d += Math.hypot(e.x - V[i - 1].x, e.z - V[i - 1].z); e.k = near(d) ? Math.min(1, Math.max(0, (REACH - Math.min(j0 ? d : 99, j1 ? T - d : 99)) / 4)) : 0; }); });
    // つながった列ごとにならす
    const used = new Set(); this.edgeMoved = 0;
    const run = (k0, q0) => { const L = []; let k = k0, q = q0, cyc = false; for (;;) { used.add(k); const V = PL[k], A = q ? [...V].reverse() : V, o = E[2 * k + (q ? 0 : 1)]; A.forEach((e, i) => { if (i === 0 && L.length) { const p = L.at(-1); const X = p.X + e.X, Z = p.Z + e.Z, l = Math.hypot(X, Z) || 1; p.x = (p.x + e.x) / 2; p.z = (p.z + e.z) / 2; p.X = X / l; p.Z = Z / l; p.k = 1; e.same = p; } else { const p = L.at(-1); if (p && e.k && Math.abs(p.x - e.x) + Math.abs(p.z - e.z) < 0.6) { const X = p.X + e.X, Z = p.Z + e.Z, l = Math.hypot(X, Z) || 1; p.X = X / l; p.Z = Z / l; e.same = p; } else L.push(e); } }); const p = o.to; if (!p) break; if (used.has(p.k)) { if (p.k === k0 && p.q === q0 && L.length > 4) { cyc = true; const a = L[0], b = L.at(-1), X = a.X + b.X, Z = a.Z + b.Z, l = Math.hypot(X, Z) || 1; a.x = (a.x + b.x) / 2; a.z = (a.z + b.z) / 2; a.X = X / l; a.Z = Z / l; a.k = 1; b.same = a; L.pop(); } break; } k = p.k; q = p.q; }
      const n = L.length; if (n < 3) return; for (const e of L) { e.ox = e.x; e.oz = e.z; e.m = 0; }
      const act = [], x = new Float64Array(n), z = new Float64Array(n), M = new Float64Array(n), EX = new Float64Array(n), EZ = new Float64Array(n), EK = new Float64Array(n); for (let j = 0; j < n; j++) { const e = L[j]; EX[j] = e.X; EZ[j] = e.Z; EK[j] = 0.8 * e.k; x[j] = e.x; z[j] = e.z; if (e.k && (cyc || (j > 0 && j < n - 1))) act.push(j); }
      const c = act.length, T = new Float64Array(c); for (let q = 0; q < c; q++) { const j = act[q], a = (j + n - 1) % n, b = (j + 1) % n, la = Math.sqrt((x[a] - x[j]) ** 2 + (z[a] - z[j]) ** 2) || 1e-6, lb = Math.sqrt((x[b] - x[j]) ** 2 + (z[b] - z[j]) ** 2) || 1e-6; T[q] = la / (la + lb); }
      for (let it = 0, mv = 1; it < 40 && mv > 0.004; it++) { mv = 0; for (let q = 0; q < c; q++) { const j = act[q], a = j ? j - 1 : n - 1, b = j === n - 1 ? 0 : j + 1, t = T[q], o = ((x[a] + (x[b] - x[a]) * t - x[j]) * EX[j] + (z[a] + (z[b] - z[a]) * t - z[j]) * EZ[j]) * EK[j]; if (o > 0.001 && M[j] < CAP) { const m = Math.min(CAP - M[j], o); M[j] += m; x[j] += EX[j] * m; z[j] += EZ[j] * m; if (m > mv) mv = m; } } }
      for (const j of act) { const e = L[j]; e.x = x[j]; e.z = z[j]; e.m = M[j]; }
      for (const e of L) if (e.m > 0.3 && this.look(e.x + e.X * 0.4, e.z + e.Z * 0.4) & 1) { const f = 0.3 / e.m; e.x = e.ox + (e.x - e.ox) * f; e.z = e.oz + (e.z - e.oz) * f; e.m = 0.3; }
      for (let j = 0; j < n; j++) { const e = L[j]; if (e.m > 0.02) this.edgeMoved++; if (!e.k) continue; const a = L[cyc ? (j + n - 1) % n : Math.max(0, j - 1)], b = L[cyc ? (j + 1) % n : Math.min(n - 1, j + 1)]; let X = -(b.z - a.z), Z = b.x - a.x; const l = Math.hypot(X, Z); if (l < 0.05) continue; if (X * e.X + Z * e.Z < 0) { X = -X; Z = -Z; } e.NX = X / l; e.NZ = Z / l; }
      for (const e of L) { if (e.NX != null) { e.X = e.NX; e.Z = e.NZ; } if (e.m) e.w = e.w - e.m > 0.3 ? e.w - e.m : 0; } };
    PL.forEach((V, k) => { if (used.has(k)) return; if (!E[2 * k].to) run(k, 0); else if (!E[2 * k + 1].to) run(k, 1); }); PL.forEach((V, k) => { if (!used.has(k)) run(k, 0); });
    for (const V of PL) { for (const e of V) if (e.same) { const p = e.same; e.x = p.x; e.z = p.z; e.X = p.X; e.Z = p.Z; e.ox = p.ox; e.oz = p.oz; e.m = p.m; e.w = Math.min(e.w || p.w, p.w || e.w); }
      for (let i = V.length - 2; i > 0; i--) { const e = V[i], a = V[i - 1], b = V[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z); if (e.add && (l < 3.5 ? 0.985 : l < 9 ? 0.9995 : 2) < Math.min(e.X * a.X + e.Z * a.Z, e.X * b.X + e.Z * b.Z)) V.splice(i, 1); } }
  }
  // 縁石を外へ広げた所で、縁石の線から 0.3m 外より内側か（柱・木を路面の上に立てない）
  inFill(x, z) {
    if (!this.fg) { this.fg = new Map(); for (const { V } of [...this.runs, ...this.arcs]) for (const e of V) if (e.m > 0.15) { const k = Math.floor(e.x / 4) * 65536 + Math.floor(e.z / 4); (this.fg.get(k) || this.fg.set(k, []).get(k)).push(e); } }
    let b = null, bd = 6; const a = Math.floor(x / 4), c = Math.floor(z / 4); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const e of this.fg.get((a + i) * 65536 + c + j) || []) { const q = (e.x - x) ** 2 + (e.z - z) ** 2; if (q < bd) { bd = q; b = e; } }
    return !!b && (x - b.x) * b.X + (z - b.z) * b.Z < 0.3;
  }
  // 縁石・歩道を描く（sides・rim で集め、smoothEdges でつないだ線から）
  // ほぼ重なる 2 本の道の片方だけが外へならされた所：路面の上に残った、もう片方の縁石の端を切り詰める（南横浜だけ）
  trimEdges() {
    const tp = this.tape, rd = tp && !tp.w, PL = [...this.runs, ...this.arcs].map((r) => r.V), G = new Map(), key = (x, z) => Math.floor(x / 6) * 65536 + Math.floor(z / 6); this.edgeTrim = 0; if (tp) tp.mark(PL.length & 4095);
    if (!rd) PL.forEach((V, k) => { for (let i = 0; i < V.length - 1; i++) { const a = V[i], b = V[i + 1]; const l = Math.hypot(b.x - a.x, b.z - a.z); if (l < 0.05 || l > 20) continue; const S = new Set(); for (let t = 0; t <= l + 1; t += 1) S.add(key(a.x + ((b.x - a.x) * Math.min(t, l)) / l, a.z + ((b.z - a.z) * Math.min(t, l)) / l)); for (const c of S) (G.get(c) || G.set(c, []).get(c)).push([a, b, k, l]); } });
    const inside = (e, k) => { for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const [a, b, o, l] of G.get(key(e.x + u * 2, e.z + v * 2)) || []) { if (o === k || Math.abs(a.y - e.y) > 0.6) continue; const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, t = ((e.x - a.x) * dx + (e.z - a.z) * dz) / l; if (t < -0.02 || t > 1.02) continue; let X = -dz, Z = dx; if (X * a.X + Z * a.Z < 0) { X = -X; Z = -Z; } if (X * e.X + Z * e.Z < 0.9) continue; const d = (a.x - e.x) * X + (a.z - e.z) * Z; if (d > 0.1 && d < 1.3) return true; } return false; };
    const mix = (a, b, t) => { const o = { ...a, m: 0, same: null }; for (const q of ['x', 'z', 'X', 'Z', 'y', 's', 'w']) o[q] = (a[q] || 0) + ((b[q] || 0) - (a[q] || 0)) * t; return o; };
    if (rd) { for (const V of PL) for (const back of [0, 1]) { const c = tp.get(1); if (!c) continue; const i = tp.get(7), part = tp.get(1); if (i + part > V.length) throw new Error('Tape：縁石の線'); if (back) V.reverse(); if (part) { let t = 0; for (let q = tp.get(9); q > 0; q--) t += 0.4; const a = V[i], b = V[i + 1]; V.splice(0, i + 1, mix(a, b, t / Math.hypot(b.x - a.x, b.z - a.z))); } else V.splice(0, i); this.edgeTrim++; if (back) V.reverse(); } return; } // 記録：切る区間の数と、最後の区間の 0.4m ごとの位置
    PL.forEach((V, k) => { for (const back of [0, 1]) { let cut = 0; if (back) V.reverse(); let i = 0, t = 0, go = V.length > 1 && !V[0].m && inside(V[0], k), D = 0; while (go) { const a = V[i], b = V[i + 1]; if (!b || a.m || b.m || D > 14) break; const l = Math.hypot(b.x - a.x, b.z - a.z); for (t = 0; t < l; t += 0.4) if (!inside(mix(a, b, t / l), k)) { go = 0; break; } D += Math.min(t, l); if (go) { i++; t = 0; } else { if (tp) { cut = 1; tp.put(1, 1); tp.put(i, 7); tp.put(1, 1); tp.put(Math.round(t / 0.4), 9); } V.splice(0, i + 1, mix(a, b, t / l)); i = 0; this.edgeTrim++; } } if (go && i) { if (tp) { cut = 1; tp.put(1, 1); tp.put(i, 7); tp.put(0, 1); } V.splice(0, i); this.edgeTrim++; } if (tp && !cut) tp.put(0, 1); if (back) V.reverse(); } });
  }
  // 縁石の線の仕上げ（南横浜）：行って戻る折り返しを消し、6m の内に左右へ折れるぎざぎざを、道の外側へだけ動かして（1m まで）なめらかにする。
  // 外へ動かした分の路面は drawSides が埋める。走れる範囲の内側へは動かさない
  easeEdges() {
    const bend = (a, b, c) => { const x = b.x - a.x, z = b.z - a.z, X = c.x - b.x, Z = c.z - b.z; return Math.atan2(x * Z - z * X, x * X + z * Z); }; this.edgeEased = 0;
    const fold = (V) => {
      for (let i = V.length - 2; i > 0; i--) if (Math.hypot(V[i].x - V[i + 1].x, V[i].z - V[i + 1].z) < 0.05 || Math.hypot(V[i].x - V[i - 1].x, V[i].z - V[i - 1].z) < 0.05) V.splice(i, 1); // 同じ所の点
      for (let go = true, g = 0; go && g < 20; g++) { go = false; for (let i = V.length - 2; i > 0; i--) { const a = V[i - 1], b = V[i], c = V[i + 1]; if (Math.hypot(b.x - a.x, b.z - a.z) < 0.02 || Math.hypot(b.x - c.x, b.z - c.z) < 0.02) continue; const w = Math.abs(bend(a, b, c)); if ((w > 1.7 || (w > 0.7 && Math.min(Math.hypot(b.x - a.x, b.z - a.z), Math.hypot(c.x - b.x, c.z - b.z)) < 0.8)) && Math.min(Math.hypot(b.x - a.x, b.z - a.z), Math.hypot(c.x - b.x, c.z - b.z)) < 6) { V.splice(i, 1); go = true; this.edgeEased++; } } }
    };
    for (const { V } of [...this.runs, ...this.arcs]) {
      fold(V);
      const n = V.length; if (n < 4) continue; const T = V.map((e, i) => (i && i < n - 1 ? bend(V[i - 1], e, V[i + 1]) : 0)), S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(V[i].x - V[i - 1].x, V[i].z - V[i - 1].z));
      const on = new Uint8Array(n); let any = false; for (let i = 1; i < n - 1; i++) { if (Math.abs(T[i]) < 0.12) continue; for (let j = i + 1; j < n - 1 && S[j] - S[i] < 7; j++) if (T[i] * T[j] < 0 && Math.abs(T[j]) > 0.12) { any = true; for (let k = 1; k < n - 1; k++) if (S[k] > S[i] - 4 && S[k] < S[j] + 4) on[k] = 1; } }
      if (!any) continue; const M = new Float64Array(n);
      for (let it = 0; it < 60; it++) for (let i = 1; i < n - 1; i++) { if (!on[i] || M[i] > 1) continue; const a = V[i - 1], b = V[i + 1], e = V[i], la = Math.hypot(a.x - e.x, a.z - e.z), lb = Math.hypot(b.x - e.x, b.z - e.z), t = la / (la + lb || 1), o = Math.min(0.25, 0.7 * ((a.x + (b.x - a.x) * t - e.x) * e.X + (a.z + (b.z - a.z) * t - e.z) * e.Z)); if (o < 0.002) continue; if (!e.m) { e.ox = e.x; e.oz = e.z; } M[i] += o; e.x += e.X * o; e.z += e.Z * o; e.m = (e.m || 0) + o; }
      for (let i = 1; i < n - 1; i++) if (M[i] > 0.02) { this.edgeEased++; const e = V[i]; if (e.w) e.w = e.w - M[i] > 0.3 ? e.w - M[i] : 0; }
      fold(V);
    }
  }
  // 縁石の線の後始末（南横浜）：ほかの縁石の線の車道側に残った線（二重の縁石・車道へ突き出た切れ端・交わった先）を消し、残った端をとなりの線の上にぴったり合わせる
  joinEdges() {
    const tp = this.tape, rd = tp && !tp.w, PL = [...this.runs.map((r) => [this.runs, r]), ...this.arcs.map((r) => [this.arcs, r])], G = new Map(), S = 4; let want = null; this.edgeJoin = 0; if (tp) tp.mark(PL.length & 4095);
    // ます目（4m）には、届く線（外へ広げた幅＋0.45m、端を合わせる時は 1.8m）の番号を入れておく（1 つのます目だけを見ればよい）
    // 先に表 HB で、2 本以上の線が来る（mark で印を付けた）ます目だけを選び、そこの区間だけを G に入れる
    const HB = new Int32Array(1 << 20), hb = (u, v) => (Math.imul(u, 73856093) ^ Math.imul(v, 19349663)) >>> 12, cells = (k, f) => { const V = PL[k][1].V; for (let i = 0; i < V.length - 1; i++) { const a = V[i], b = V[i + 1], R = want ? 1.8 : Math.max(a.m || 0, b.m || 0) + 0.45, dx = b.x - a.x, dz = b.z - a.z, l = Math.sqrt(dx * dx + dz * dz); if (l < 0.02 || l > 40) continue; const x0 = Math.floor(((dx < 0 ? b.x : a.x) - R) / S), x1 = Math.floor(((dx > 0 ? b.x : a.x) + R) / S), z0 = Math.floor(((dz < 0 ? b.z : a.z) - R) / S), z1 = Math.floor(((dz > 0 ? b.z : a.z) + R) / S), far = R + S * 0.71; for (let u = x0; u <= x1; u++) for (let v = z0; v <= z1; v++) { if (l > 5) { const px = (u + 0.5) * S - a.x, pz = (v + 0.5) * S - a.z; if (Math.abs(px * dz - pz * dx) / l > far) continue; } f(u, v, k, i); } } };
    const own1 = (u, v, k) => { const h = hb(u, v); if (HB[h] === 0) HB[h] = k + 1; else if (HB[h] !== k + 1) HB[h] = -1; }, put = (u, v, k, i) => { if (HB[hb(u, v)] !== -1) return; const c = u * 65536 + v; if (want && !want.has(c)) return; let L = G.get(c); if (!L) { L = []; L.one = k; G.set(c, L); } else if (L.one !== k) L.one = -1; L.push(k, i); };
    if (!rd) { for (let k = 0; k < PL.length; k++) cells(k, own1); for (let k = 0; k < PL.length; k++) cells(k, put); }
    // e に近い、ほかの線の点：f(線の番号, 横のずれ（＋＝e は車道側）, 距離, 向きの一致, 足の点 x・z・y, 外へ広げた幅, 線の端より内か)。f が true を返したら終わり
    const each = (e, k, f) => { const L = G.get(Math.floor(e.x / S) * 65536 + Math.floor(e.z / S)); if (!L || L.one === k) return false; for (let j = 0; j < L.length; j += 2) { const o = L[j]; if (o === k) continue; const V = PL[o][1].V, a = V[L[j + 1]], b = V[L[j + 1] + 1], ay = a.y - e.y; if (ay > 0.6 || ay < -0.6) continue; const dx = b.x - a.x, dz = b.z - a.z, t0 = ((e.x - a.x) * dx + (e.z - a.z) * dz) / (dx * dx + dz * dz), t = t0 < 0 ? 0 : t0 > 1 ? 1 : t0, x = a.x + dx * t, z = a.z + dz * t, ex = x - e.x, ez = z - e.z, l2 = ex * ex + ez * ez; if (l2 > 9.6) continue; const X = a.X + (b.X - a.X) * t, Z = a.Z + (b.Z - a.Z) * t; if (f(o, ex * X + ez * Z, Math.sqrt(l2), X * e.X + Z * e.Z, x, z, a.y + (b.y - a.y) * t, (a.m || 0) + ((b.m || 0) - (a.m || 0)) * t, t0 >= -0.001 && t0 <= 1.001, L[j + 1])) return true; } return false; };
    let ko = 0; const test = (o, d, l, c, x, z, y, m, in1) => in1 && c >= 0.3 && (d > 0.04 ? d < m + 0.4 : l < 0.05 && c > 0.95 && o < ko), over = (e, k) => { ko = k; return each(e, k, test); };
    const mix = (a, b, t) => { const o = { ...a, m: (a.m || 0) + ((b.m || 0) - (a.m || 0)) * t, same: null }; for (const q of ['x', 'z', 'X', 'Z', 'y', 's', 'w']) o[q] = (a[q] || 0) + ((b[q] || 0) - (a[q] || 0)) * t; if (o.m) { const A = a.m ? [a.ox, a.oz] : [a.x, a.z], B = b.m ? [b.ox, b.oz] : [b.x, b.z]; o.ox = A[0] + (B[0] - A[0]) * t; o.oz = A[1] + (B[1] - A[1]) * t; } return o; };
    const tmp = {}, at = (a, b, t) => { tmp.x = a.x + (b.x - a.x) * t; tmp.z = a.z + (b.z - a.z) * t; tmp.X = a.X + (b.X - a.X) * t; tmp.Z = a.Z + (b.Z - a.Z) * t; tmp.y = a.y + (b.y - a.y) * t; return tmp; }; // 調べるだけの点（使い回す）
    // 記録：線ごとに、始めが消えているか、切り替わる所（点の番号・その区間の分け数 n・何番目か j・はさみうちの 5 回の答え）
    const replay = ([, r]) => {
      if (!tp.get(1)) return null; const V = r.V, P = []; let on = tp.get(1) === 1, cur = null, c = tp.get(8); const next = () => (c-- > 0 ? [tp.get(9), tp.get(7), tp.get(7), tp.get(5)] : [1e9]), end = () => { if (cur && cur.length > 1) P.push(cur); cur = null; }; let e = next(); if (e[0] < 1e9 && e[0] >= V.length) throw new Error('Tape：縁石の線');
      for (let i = 0; i < V.length; i++) { const a = V[i], b = V[i + 1]; let first = true; for (;;) {
        const hit = e[0] === i && (e[2] === 0) === first && (first || e[2] > 0); if (hit) { const [, n, j, bits] = e, pa = j ? a : V[i - 1], pb = j ? b : a; let p = j ? (j - 1) / n : (n - 1) / n, q = j ? j / n : 1; for (let g = 0; g < 5; g++) { const m = (p + q) / 2; if ((bits >> g) & 1) p = m; else q = m; } on = !on; this.edgeJoin++; if (on) { cur?.push(p ? mix(pa, pb, p) : pa); end(); } else cur = [q < 1 ? mix(pa, pb, q) : pb]; e = next(); }
        if (first) { if (!on) { if (!cur) cur = []; if (cur.at(-1) !== a) cur.push(a); } first = false; continue; } if (!hit) break; } }
      if (e[0] < 1e9) throw new Error('Tape：縁石の線'); end(); return P.length === 1 && P[0].length === V.length ? null : P;
    };
    const out = rd ? PL.map(replay) : PL.map(([, r], k) => {
      const ev = []; let on0 = false, np = 1; const V = r.V, P = [], own = (e) => { const L = G.get(Math.floor(e.x / S) * 65536 + Math.floor(e.z / S)); return !L || L.one === k; }; if (V.every((e, i) => own(e) && (!i || Math.abs(e.x - V[i - 1].x) + Math.abs(e.z - V[i - 1].z) < 4))) { if (tp) tp.put(0, 1); return null; } /* 近くにほかの線が無い */ let cur = null, prev = 0, was = false; const end = () => { if (cur && cur.length > 1) P.push(cur); cur = null; };
      for (let i = 0; i < V.length; i++) { const a = V[i], b = V[i + 1], l = b ? Math.hypot(b.x - a.x, b.z - a.z) : 0, n = b ? Math.max(1, Math.ceil(l / 1.2)) : 1;
        for (let j = 0; j < n; j++) { const on = over(j ? at(a, b, j / n) : a, k), pa = j ? a : V[i - 1], pb = j ? b : a, q1 = j ? j / n : 1; // 境目は 3cm まで絞る
          if (!(i + j)) on0 = on; if (i + j && on !== was) { let p = prev, q = q1, bits = 0; for (let g = 0; g < 5; g++) { const m = (p + q) / 2; if (over(at(pa, pb, m), k) === was) { p = m; bits |= 1 << g; } else q = m; } ev.push([i, j ? n : np, j, bits]); if (on) { cur?.push(p ? mix(pa, pb, p) : pa); end(); } else cur = [q < 1 ? mix(pa, pb, q) : pb]; this.edgeJoin++; }
          if (!on) { if (!cur) cur = []; if (!j && cur.at(-1) !== a) cur.push(a); } prev = j / n; was = on; } if (n > 0) prev = i + 1 < V.length ? (n - 1) / n : 0; np = n; }
      if (tp) { tp.put(1, 1); tp.put(on0, 1); tp.put(ev.length, 8); for (const e of ev) { tp.put(e[0], 9); tp.put(e[1], 7); tp.put(e[2], 7); tp.put(e[3], 5); } }
      end(); return P.length === 1 && P[0].length === V.length ? null : P;
    });
    this.runs = []; this.arcs = []; const N = []; PL.forEach(([A, r], k) => { const P = out[k] || [r.V]; for (const V of P) { let l = 0; for (let i = 1; i < V.length; i++) l += Math.hypot(V[i].x - V[i - 1].x, V[i].z - V[i - 1].z); if (out[k] && l < 0.4) continue; const o = out[k] ? { ...r, V } : r; N.push([A, o]); } });
    G.clear(); PL.length = 0; want = new Set(); HB.fill(0); if (tp) tp.mark(N.length & 4095); if (rd) for (const n of N) PL.push(n); else for (const n of N) { PL.push(n); for (const e of [n[1].V[0], n[1].V.at(-1)]) { const u = Math.floor(e.x / S), v = Math.floor(e.z / S); want.add(u * 65536 + v); HB[hb(u, v)] = -1; } } if (!rd) for (let k = 0; k < PL.length; k++) cells(k, put); // 端をとなりの線に合わせる
    for (let k = 0; k < PL.length; k++) { const V = PL[k][1].V; for (const e of [V[0], V.at(-1)]) { let bd = 0.7, b = null; if (rd) { if (tp.get(1)) { const W = PL[tp.get(14)]?.[1].V, s = tp.get(9); if (!W || s + 1 >= W.length) throw new Error('Tape：縁石の端'); const a = W[s], c = W[s + 1], dx = c.x - a.x, dz = c.z - a.z, t0 = ((e.x - a.x) * dx + (e.z - a.z) * dz) / (dx * dx + dz * dz), t = t0 < 0 ? 0 : t0 > 1 ? 1 : t0; b = [a.x + dx * t, a.z + dz * t, a.y + (c.y - a.y) * t]; } } else each(e, k, (o, d, l, c, x, z, y, m, in1, s) => { if ((l < bd && c > 0.2) || (!b && !in1 && l < 1.8 && c > 0.8)) { bd = l; b = [x, z, y, o, s]; } }); if (tp?.w) { const go = !!b && bd > 0.005; tp.put(go, 1); if (go) { tp.put(b[3], 14); tp.put(b[4], 9); } } /* 端どうしの短いすき間もつなぐ */ if (b && bd > 0.005) { if (!e.m) { e.ox = e.x; e.oz = e.z; e.m = 0.001; } e.x = b[0]; e.z = b[1]; e.y = b[2]; } } }
    for (const [, { V }] of PL) for (const q of [0, 1]) while (V.length > 2) { const i = q ? V.length - 1 : 0, d = q ? -1 : 1, a = V[i], b = V[i + d], c = V[i + 2 * d], l = Math.hypot(b.x - a.x, b.z - a.z); if (l < 0.02 || (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z) < 0.3 * l * Math.hypot(c.x - b.x, c.z - b.z)) V.splice(i + d, 1); else break; } // 端を寄せた分だけ行き過ぎた点（折り返し）を除く
    for (const [, r] of PL) (r.L ? this.runs : this.arcs).push(r);
  }
  // 区画 g に描く仕事：少しずつ仕上げる街（南横浜）では後回し（32 個ずつ）、ほかの街ではすぐ描く
  job(g, f) { if (!this.stream) return f(); const J = g.jobs || (g.jobs = []); let E = J.at(-1); if (!E?.F || E.F.length > 31) { const F = []; E = () => { for (const f of F) f(); }; E.F = F; J.push(E); } E.F.push(f); }
  // 建物の平面（縁石を壁の所で止めるため）：16m のます目に、建物の番号を鎖でつなぐ。角の点は最初に調べる時に並べ直す
  setWalls(list) {
    const n = list.length, B = new Float64Array(n * 4), H = new Int32Array(65536).fill(-1); let m = 0, I = new Int32Array(n * 6), X = new Int32Array(n * 6);
    for (let q = 0; q < n; q++) { if (list[q].kind === 'deck') continue; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of list[q].pts) { const x = p[0], z = p[1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } B[q * 4] = x0; B[q * 4 + 1] = x1; B[q * 4 + 2] = z0; B[q * 4 + 3] = z1;
      for (let u = Math.floor(x0 / 16), u1 = Math.floor(x1 / 16), v1 = Math.floor(z1 / 16); u <= u1; u++) for (let v = Math.floor(z0 / 16); v <= v1; v++) { if (m === I.length) { const a = new Int32Array(m * 2), b = new Int32Array(m * 2); a.set(I); b.set(X); I = a; X = b; } const h = (Math.imul(u, 73856093) ^ Math.imul(v, 19349663)) >>> 16; I[m] = q; X[m] = H[h]; H[h] = m++; } }
    this.walls = { B, H, I, X, list, P: [] };
  }
  walled(x, z) { const W = this.walls; if (!W) return false; const { B, I, X } = W; for (let k = W.H[(Math.imul(Math.floor(x / 16), 73856093) ^ Math.imul(Math.floor(z / 16), 19349663)) >>> 16]; k >= 0; k = X[k]) { const q = I[k], o = q * 4; if (x > B[o] && x < B[o + 1] && z > B[o + 2] && z < B[o + 3] && inPoly(W.P[q] || (W.P[q] = W.list[q].pts.flat()), x, z)) return true; } return false; }
  // どの線にもつながらず、合わせても 1.5m に満たない縁石のかけら（南横浜）
  crumbs() {
    const tp = this.tape, out = new Set(), all = [...this.runs, ...this.arcs]; if (tp && !tp.w) { for (let n = (this.edgeCrumb = tp.get(12)); n > 0; n--) { const q = all[tp.get(15)]; if (!q) throw new Error('Tape：縁石のかけら'); out.add(q.V); } return out; }
    const len = (V) => { let l = 0; for (let i = 1; i < V.length; i++) l += Math.hypot(V[i].x - V[i - 1].x, V[i].z - V[i - 1].z); return l; }, A = all.map((r) => ({ V: r.V, r, l: len(r.V) })), key = (x, z) => Math.floor(x / 2) * 65536 + Math.floor(z / 2), want = new Set(), G = new Map(), sm = A.filter((a) => a.l < 1.5);
    for (const { V } of sm) for (const e of V) for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) want.add(key(e.x + u * 0.7, e.z + v * 0.7));
    for (const a of A) for (let i = 0; i < a.V.length - 1; i++) { const p = a.V[i], q = a.V[i + 1], l = Math.hypot(q.x - p.x, q.z - p.z), n = Math.max(1, Math.ceil(l / 0.5)); for (let k = 0; k <= n; k++) { const x = p.x + ((q.x - p.x) * k) / n, z = p.z + ((q.z - p.z) * k) / n, c = key(x, z); if (want.has(c)) (G.get(c) || G.set(c, []).get(c)).push(a, x, z, p.y); } }
    for (const a of sm) { if (a.ok != null) continue; const S = new Set([a]); let l = 0, ok = false; for (const b of S) { l += b.l; if (l >= 1.5 || b.ok) { ok = true; break; } for (const e of b.V) { for (const u of [-0.7, 0.7]) for (const v of [-0.7, 0.7]) { const Q = G.get(key(e.x + u, e.z + v)); if (Q) for (let k = 0; k < Q.length; k += 4) if (!S.has(Q[k]) && Math.abs(Q[k + 3] - e.y) < 0.6 && Math.hypot(Q[k + 1] - e.x, Q[k + 2] - e.z) < 0.7) S.add(Q[k]); } } } for (const b of S) if (b.l < 1.5) b.ok = ok; if (!ok) for (const b of S) out.add(b.r.V); }
    this.edgeCrumb = out.size; if (tp) { tp.put(out.size, 12); all.forEach((r, i) => { if (out.has(r.V)) tp.put(i, 15); }); } return out;
  }
  // 縁石 1 区間（南横浜）：車道側の面まで建物の中に入った所は描かない（壁に沿う縁石は残す）。壁へ折れて入る 1.2m 未満の端は描かず、切り口をふさぐ
  curbW(g, a, b, X, Z) {
    if (this.wallBits?.has(segKey(a, b))) return; // 壁で切った後に残るかけら（作る時に調べた表、city_shape.js の bits）
    const inw = (t, o) => this.walled(a.x + (b.x - a.x) * t + X * o, a.z + (b.z - a.z) * t + Z * o), l = Math.hypot(b.x - a.x, b.z - a.z) || 1, A = inw(0, 0.03), B = inw(1, 0.03); if (A && B) return; let t0 = 0, t1 = 1;
    const a1 = A || inw(0, 0.17), b1 = B || inw(1, 0.17);
    if (l < 1.2 && a1 !== b1 && inw(a1 ? -0.6 / l : 1 + 0.6 / l, 0.03)) { const e = a1 ? b : a, d = a1 ? -1 : 1, x = e.x, z = e.z, y = e.y; g.quad(x, y, z, x + X * 0.18, y, z + Z * 0.18, x + X * 0.18, y + 0.15, z + Z * 0.18, x, y + 0.15, z, ((b.x - a.x) / l) * d, 0, ((b.z - a.z) / l) * d); return; }
    if (A || B) { let p = 0, q = 1; for (let k = 0; k < 6; k++) { const m = (p + q) / 2; if (inw(m, 0.03) === A) p = m; else q = m; } if (A) t0 = p; else t1 = q; if ((t1 - t0) * l < 0.3) return; }
    const at = (t) => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t]; this.curb(g, ...at(t0), ...at(t1), X, Z);
  }
  drawSides() {
    const C = this.C, U = 1 / 9.5, bits = (this.edgeBits = this.stream ? this.crumbs() : null);
    for (const { L, V, r } of [...this.runs, ...this.arcs]) { if (bits?.has(V)) continue;
      const dy = L ? (L.id % 4) * 0.004 : 0.012; for (const e of V) { if (e.w) { const x = e.x + e.X * e.w, z = e.z + e.Z * e.w; e.o = [x, this.gnd(x, z) + 0.17 + dy, z]; } else e.o = [e.x + e.X * 0.18, e.y + 0.15 + dy, e.z + e.Z * 0.18]; } // 高さは今（道のほかの印が付く前の地面で）、面は後で
      for (let k = 0; k < V.length - 1; k++) { const a = V[k], b = V[k + 1], g = C.at('prop', a.x, a.z); if (Math.abs(a.x - b.x) + Math.abs(a.z - b.z) < 0.01) continue; this.job(g, () => { g.rgb(0xb2b2ae); if (this.stream) return this.curbW(g, a, b, (a.X + b.X) / 2, (a.Z + b.Z) / 2); this.curb(g, a.x, a.y, a.z, b.x, b.y, b.z, (a.X + b.X) / 2, (a.Z + b.Z) / 2); });
        if (a.m > 0.02 || b.m > 0.02) { const R = C.at('road', a.x, a.z), p = [a.m ? a.ox - a.X * 0.1 : a.x, a.m ? a.oz - a.Z * 0.1 : a.z], q = [b.m ? b.ox - b.X * 0.1 : b.x, b.m ? b.oz - b.Z * 0.1 : b.z], up = (b.x - a.x) * (p[1] - a.z) - (b.z - a.z) * (p[0] - a.x); R.rgb(ROAD); R.need(4, 6); const k0 = R.n; for (const [x, z, y] of [[a.x, a.z, a.y], [b.x, b.z, b.y], [q[0], q[1], b.y], [p[0], p[1], a.y]]) R.v(x, y + (this.stream ? 0.012 : 0.008), z, 0, 1, 0, x * U, z * U); if (up < 0) { R.i3(k0, k0 + 1, k0 + 2); R.i3(k0, k0 + 2, k0 + 3); } else { R.i3(k0, k0 + 2, k0 + 1); R.i3(k0, k0 + 3, k0 + 2); } }
        if (!a.w && !b.w) continue; const G = C.at('walk', a.x, a.z); this.job(G, () => { G.rgb(0xe6e2da); G.quad(a.x, a.y + 0.15 + dy, a.z, b.x, b.y + 0.15 + dy, b.z, ...b.o, ...a.o, 0, 1, 0, a.s * 0.5, 0, b.s * 0.5, Math.max(a.w, b.w) * 0.5); }); }
      void r;
    }
  }
  // 交差点の円の外側：縁石と歩道（両側の道の歩道の幅をなめらかにつなぐ）
  rim(x, z, r, yAt, cy) { // 橋の上の道も「道がある所」に数える（路面を横切る縁石の輪を描かない）
    const C = this.C, N = 24, at = (a) => { const X = Math.cos(a), Z = Math.sin(a); return { x: x + X * r, z: z + Z * r, X, Z }; }, tp = this.tape, rd = tp && !tp.w, cov = (a) => { if (rd) return tp.get(1) === 1; const e = at(a); if (this.covered(e.x, e.z, e.X, e.Z, cy)) return true; this.corridor.levelY = cy; return this.within(e.x, e.z, -0.8); }, S = []; if (rd && !tp.get(1)) return; for (let k = 0; k < N; k++) S.push(cov((k / N) * Math.PI * 2)); if (tp?.w) { const o = S.includes(false); tp.put(o, 1); if (o) for (const s of S) tp.put(s, 1); } const k0 = S.indexOf(true); if (k0 < 0 || !S.includes(false)) { if (k0 >= 0) return; }
    const find = (a, b) => { for (let k = 0; k < 6; k++) { const m = (a + b) / 2, o = cov(m); if (tp?.w) tp.put(o, 1); if (o) a = m; else b = m; } return b; }, st = (Math.PI * 2) / N, base = Math.max(0, k0); let arc = null; const arcs = [];
    for (let j = 0; j <= N; j++) { const k = base + j, a = k * st, o = S[k % N]; if (!o) { if (!arc) arc = j ? [find(a - st, a)] : []; arc.push(a); } else if (arc) { arc.push(find(a, a - st)); arcs.push(arc); arc = null; } } if (arc) arcs.push(arc);
    const near = (e) => { let b = null, bd = 2.2; for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const q of this.ends.get((Math.floor(e.x / 4) + u) * 65536 + Math.floor(e.z / 4) + v) || []) { const d = Math.hypot(q.x - e.x, q.z - e.z); if (d < bd) { bd = d; b = q; } } return b ? b.w : 0; };
    void C; this.arcs || (this.arcs = []);
    for (const A0 of arcs) {
      if ((A0.at(-1) - A0[0]) * r < 0.25) continue; const A = [A0[0]], mid = new Set(); for (let i = 1; i < A0.length; i++) { const l = (A0[i] - A0[i - 1]) * r, m = Math.max(1, Math.ceil(l / 1.3)); for (let q = 1; q <= m; q++) { if (q < m) mid.add(A.length); A.push(A0[i - 1] + ((A0[i] - A0[i - 1]) * q) / m); } }
      const E = A.map(at), w0 = near(E[0]), w1 = near(E.at(-1)), n = E.length; E.forEach((e, i) => { const u = i / (n - 1), w = w0 * (1 - u) + w1 * u; e.y = yAt(e.x, e.z) + 0.02; e.s = A[i] * r; e.cy = cy; if (mid.has(i)) { e.add = true; return; } e.w = w > 0.3 ? this.walkW(e.x, e.z, e.X, e.Z, cy, w) : 0; }); for (const i of mid) E[i].w = Math.min(E[i - 1].w, (E[i + 1] || E[i - 1]).w ?? 9); this.arcs.push({ V: E, r });
    }
  }
  // 歩道と車道の間：地区と道幅で変える（池袋より細かく）
  railKind(L) { const s = L.style; if (s === 'shopping' || s === 'china' || s === 'historic') return 'bollard'; if ((s === 'waterfront' || s === 'office' || s === 'station') && L.hw > 4.5) return 'hedge'; return L.hw > 5.6 || s === 'port' || s === 'factory' ? 'beam' : 'pipe'; }
  // 柵・塀・植え込みを最後にまとめて立てる：建物・駐車場の入口・横断歩道の前はあけ、6m に満たない切れ端は出さない。端には柱・小口を付ける
  barriers() {
    this.tick('barriers');
    for (const { L, V } of this.runs) {
      const t0 = L.trim[0], t1 = L.len - L.trim[1], rk = this.railKind(L); let cur = null; const out = [], add = (k, a, b) => { if (cur && cur.k === k) cur.R.push(b); else { if (cur) out.push(cur); cur = k ? { k, R: [a, b] } : null; } };
      for (let i = 0; i < V.length - 1; i++) { const a = V[i], b = V[i + 1], m = (a.s + b.s) / 2, x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, w = Math.max(a.w, b.w); let k = null; if (m > t0 && m < t1) { const lot = this.onAny(a.x + a.X * 0.75, a.z + a.Z * 0.75, 0.3, a.cy) || this.onAny(b.x + b.X * 0.75, b.z + b.Z * 0.75, 0.3, b.cy) || [1, 2.6].some((d) => this.look(x + a.X * (w + d), z + a.Z * (w + d)) & 128); if (lot) k = null; else if (w > 0.9) k = rk === 'hedge' && (w < 1.8 || Math.floor((L.phase + L.dir * m) / 14) % 6 === 5) ? (w < 1.8 ? 'pipe' : null) : rk; else if (!a.side) k = this.fenceKind(L, x, z, a.X, a.Z, m); } add(k, a, b); }
      if (cur) out.push(cur); for (const { k, R } of out) if (R.at(-1).s - R[0].s >= (k === 'bollard' ? 5 : 6)) this.barrier(k, R, R[0].w > 0.9 || R[1].w > 0.9 ? [0.32, 0.15] : [0.3, 0]);
    }
  }
  // 歩道のない側：すぐ後ろに建物があれば何も置かず、空いていれば地区ごとの塀（ブロック塀・生け垣・金網）。商店街・駅前・ビル街には塀を立てない
  fenceKind(L, x, z, X, Z, s) {
    for (const d of [1, 2.5, 4, 6]) if (this.look(x + X * d, z + Z * d) & 1) return null; const k = hash(L.id * 3.7 + X * 0.01, Math.floor((L.phase + L.dir * s) / 34)), st = L.style;
    if (st === 'port') return k < 0.5 ? 'net' : null; if (st === 'factory') return k < 0.3 ? 'wall2' : k < 0.62 ? 'net' : null; if (st === 'office' || st === 'waterfront' || st === 'historic' || st === 'shopping' || st === 'china' || st === 'station') return k < 0.42 ? 'hedge' : null; return k < 0.3 ? 'wall' : k < 0.6 ? 'hedge' : k < 0.72 ? 'net' : null;
  }
  barrier(k, R, [o, dy]) {
    const C = this.C, n = R.length, P = R.map((e) => [e.x + e.X * o, e.y + dy, e.z + e.Z * o]), Q = (t) => R.map((e, i) => [P[i][0] + e.X * t, P[i][1], P[i][2] + e.Z * t]), up = (p, h) => [p[0], p[1] + h, p[2]];
    const face = (G, A, h0, B, h1, i, nx, ny, nz, v0 = 0, v1 = 1, us = 1) => G.quad(...up(A[i], h0), ...up(A[i + 1], h0), ...up(B[i + 1], h1), ...up(B[i], h1), nx, ny, nz, R[i].s * us, v0, R[i + 1].s * us, v1);
    const posts = (st, f) => { f(P[0], R[0], 0); for (let i = 0; i < n - 1; i++) { const a = R[i].s, l = R[i + 1].s - a; for (let q = Math.floor(a / st) + 1; q * st < R[i + 1].s; q++) { const t = (q * st - a) / l; if (q * st - R[0].s < st * 0.4 || R[n - 1].s - q * st < st * 0.4) continue; f([0, 1, 2].map((j) => P[i][j] + (P[i + 1][j] - P[i][j]) * t), R[i], q); } } f(P[n - 1], R[n - 1], 1); };
    const solid = (G, c1, c2, t, h, b0, vs, us) => { // 厚みのある壁：両面・上・両端
      const B = Q(t); for (let i = 0; i < n - 1; i++) { const e = R[i]; G.rgb(c1); face(G, P, b0, P, h, i, -e.X, 0, -e.Z, 0, vs, us); face(G, B, b0, B, h, i, e.X, 0, e.Z, 0, vs, us); G.rgb(c2); face(G, P, h, B, h, i, 0, 1, 0, 0, t * us, us); }
      G.rgb(c1); for (const [i, s] of [[0, 1], [n - 1, -1]]) { const j = i ? i - 1 : 1, dx = (P[i][0] - P[j][0]), dz = (P[i][2] - P[j][2]), l = Math.hypot(dx, dz) || 1; G.quad(...up(P[i], b0), ...up(B[i], b0), ...up(B[i], h), ...up(P[i], h), dx / l, 0, dz / l, 0, 0, t * us, vs); void s; }
    };
    if (k === 'hedge') { const g = C.at('prop', P[0][0], P[0][2]), t = 0.72, h = 0.6 + 0.16 * hash(P[0][0], P[0][2]); solid(g, 0x9c9c98, 0xa8a8a4, t + 0.16, 0.16, -0.15, 1, 1); const S = P.map((p) => p.slice()); R.forEach((e, i) => { P[i][0] += e.X * 0.08; P[i][2] += e.Z * 0.08; }); solid(C.at('hedge', S[0][0], S[0][2]), 0x5a8a48, 0x84b45c, t, h, 0.12, 0.7, 0.85); return; }
    if (k === 'wall' || k === 'wall2') { const W = C.at('walk', P[0][0], P[0][2]); solid(W, k === 'wall' ? 0xf0ebe0 : 0xe0e8ea, 0xffffff, 0.15, k === 'wall' ? 1.15 : 1.9, -0.3, k === 'wall' ? 0.85 : 1.25, 0.5); return; }
    const G = C.at('two', P[0][0], P[0][2]);
    if (k === 'bollard') { posts(3.2, (p) => { G.rgb(0x34383e); G.cyl(p[0], p[1], p[2], 0.075, 0.065, 0.82, 5, true); G.rgb(0xd8c48a); G.cyl(p[0], p[1] + 0.68, p[2], 0.08, 0.08, 0.07, 5); }); return; }
    if (k === 'net') { const c = 0x9aa8a0, N = C.at('net', P[0][0], P[0][2]); N.rgb(0x8c9a92); for (let i = 0; i < n - 1; i++) { face(N, P, 0.05, P, 1.5, i, -R[i].X, 0.2, -R[i].Z, 0, 1.5, 1); G.rgb(c); for (const h of [0.03, 1.48]) face(G, P, h, P, h + 0.05, i, -R[i].X, 0.2, -R[i].Z); } posts(2.4, (p) => { G.rgb(c); G.cyl(p[0], p[1] - 0.1, p[2], 0.032, 0.032, 1.66, 4); }); return; }
    if (k === 'beam') { for (let i = 0; i < n - 1; i++) { const e = R[i]; G.rgb(0xd6d8d8); face(G, P, 0.42, P, 0.6, i, -e.X, 0.35, -e.Z); G.rgb(0xb4b8ba); face(G, P, 0.6, P, 0.76, i, -e.X, -0.2, -e.Z); } posts(4, (p, e, q) => { G.rgb(0xaeb2b4); G.cyl(p[0] + e.X * 0.08, p[1], p[2] + e.Z * 0.08, 0.06, 0.06, 0.8, 4); G.rgb(q % 2 ? 0xff9a30 : 0xf4f4ec); const tx = -e.Z * 0.09, tz = e.X * 0.09; G.quad(p[0] - tx, p[1] + 0.78, p[2] - tz, p[0] + tx, p[1] + 0.78, p[2] + tz, p[0] + tx, p[1] + 0.9, p[2] + tz, p[0] - tx, p[1] + 0.9, p[2] - tz, -e.X, 0, -e.Z); }); return; }
    G.rgb(0xe4e4e0); for (let i = 0; i < n - 1; i++) for (const h of [0.46, 0.76]) face(G, P, h, P, h + 0.065, i, -R[i].X, 0.3, -R[i].Z); posts(3, (p) => G.cyl(p[0], p[1], p[2], 0.036, 0.036, 0.84, 4));
  }

  // ---- 交差点の処理：線を消す範囲・横断歩道・停止線・矢印・信号 ----
  junctions() {
    this.tick('junctions'); const N = this.net, legs0 = (this.legD = answers(this.tape, 6)); this.sig = []; this.jc = [];
    // 並んで走る相手（中央分離帯のある道の上り・下り）：一方通行として車線を引く。twin = 相手のいる側（線の向きに対して右 +1）
    for (const L of N.links) {
      if (L.len < 30 || L.hw < 2.6) continue; let v = [0, 0], m = 0;
      for (let s = 8; s < L.len; s += 12) { m++; const p = N.at(L, s); for (const sd of [-1, 1]) { let ok = false; for (let d = p.hw + 3; d < p.hw + 13 && !ok; d += 2.5) { N.inside(L, p.x + p.nx * sd * d, p.z + p.nz * sd * d, p.nz, -p.nx, p.y); if (N.par > 2.4) ok = true; } if (ok) v[sd > 0 ? 1 : 0]++; } }
      for (const k of [0, 1]) if (v[k] > m * 0.7 && v[1 - k] < m * 0.3) L.twin = k ? 1 : -1;
    }
    for (const L of N.links) { // 車線：片側 n 車線。相手のいる一方通行は全幅
      if (L.twin) { L.lanes = Math.max(1, Math.min(4, Math.floor((2 * L.hw - 0.6) / 3.05))); L.one = true; } else L.lanes = L.hw >= 5.9 ? Math.min(3, Math.floor((L.hw - 0.3) / 2.85)) : 1;
    }
    // 近い交差点をひとまとめに（短い道でつながる点どうし）
    const G = new Map(), find = (n) => { while (G.get(n) && G.get(n) !== n) n = G.get(n); return n; };
    for (const L of N.links) if (L.a !== L.b && L.len < 24 && (L.a.l.length > 2 && L.b.l.length > 2)) { const a = find(L.a), b = find(L.b); if (a !== b) G.set(a, b); }
    const cl = new Map(); for (const n of N.nodes) if (n.l && n.l.length > 2) { const r = find(n); (cl.get(r) || cl.set(r, []).get(r)).push(n); }
    const big = [];
    for (const ns of cl.values()) {
      const set = new Set(ns), legs = [];
      for (const n of ns) for (const [L, e] of n.l) { const o = e ? L.a : L.b; if (set.has(o) && L.len < 30) { L.inner = true; continue; } if (L.P[e ? L.n - 1 : 0].length && !L.up[e ? L.n - 1 : 0]) legs.push(this.leg(L, e, n)); }
      if (legs.length < 2) continue;
      const w = legs.map((l) => 2 * l.w).sort((a, b) => b - a), axis = legs.reduce((a, b) => (b.w > a.w ? b : a)), cross = Math.max(0, ...legs.filter((l) => Math.abs(l.ux * axis.ux + l.uz * axis.uz) < 0.8).map((l) => 2 * l.w));
      const cx = ns.reduce((s, n) => s + n.x, 0) / ns.length, cz = ns.reduce((s, n) => s + n.z, 0) / ns.length;
      big.push({ legs, w: w[0], cross, axis, cx, cz, y: ns[0].y });
    }
    big.sort((a, b) => b.w + b.cross - a.w - a.cross); const done = [];
    for (const J of big) {
      const near = done.some((K) => Math.hypot(K.cx - J.cx, K.cz - J.cz) < (this.real ? 26 : 45)); let zebra = J.w >= 7 && J.cross >= 6.6 && !near && !J.legs.every((l) => l.L.up[l.i0]), signal = zebra && J.w >= 9 && J.cross >= 6.8;
      const RD = this.real; if (RD) { // 実在のデータがある街：信号と横断歩道は、地図にある所だけ
        const up = J.legs.every((l) => l.L.up[l.i0]); signal = !up && !near && J.w >= 4.8 && RD.hasPt('signal', J.cx, J.cz, 14 + J.w); for (const l of J.legs) { const p = l.at(l.d0 + 2.6); l.cross = RD.hasPt('cross', p.x, p.z, 5 + l.w); if (this.stream) for (const q of PHOTO_CROSS) if (Math.abs(p.x - q[0]) < 60 && Math.abs(p.z - q[1]) < 60) for (let d = l.d0 + 1; d < Math.min(l.L.len - 12, l.d0 + 34); d++) { const a = l.at(d); if (Math.hypot(a.x - q[0], a.z - q[1]) < 2) { l.cross = true; l.d0 = d - 2.6; break; } } } zebra = !up && (signal || J.legs.some((l) => l.cross)); }
      if (zebra) done.push(J); this.jc.push([J.cx, J.cz, zebra, signal]);
      for (const l of J.legs) {
        const { L, e } = l, main = Math.abs(l.ux * J.axis.ux + l.uz * J.axis.uz) > 0.8 && l.w > J.axis.w * 0.6;
        const room = L.len - (e ? L.trim[0] : L.trim[1]);
        if (RD && zebra && !l.cross) { if (signal && l.w >= 2.3 && room > l.d0 + 6) { l.stop = l.d0 + 1.6; L.trim[e] = l.stop; l.signal = true; } else L.trim[e] = l.d0; }
        else if (zebra && l.w >= 2.3 && room > l.d0 + 11) { l.zebra = true; l.dz = l.d0 + 2.6; l.stop = l.d0 + 5.4; L.trim[e] = l.stop; l.signal = signal; }
        else if (!main && l.w >= 2.1 && room > l.d0 + 6) { l.tom = true; l.stop = l.d0 + 0.9; L.trim[e] = l.stop; }
        else L.trim[e] = zebra ? l.d0 : 0;
      }
      if (signal) this.sig.push(J);
    }
    legs0.end(); this.big = big;
    // 南横浜：短い道の両端に停止線があって、間が 13m（車 2 台ほど）も無い所は、大きい交差点の側の 1 本だけにする
    this.lineOff = 0; if (this.area === 'yokohama') { const E = new Map(); for (const J of big) for (const l of J.legs) if (l.stop) { const o = E.get(l.L); if (!o) E.set(l.L, [J, l]); else if (o[1].e !== l.e && l.L.len - l.stop - o[1].stop < 13) { const v = (K, k) => (k.signal ? 100 : 0) + K.w + K.cross / 10 + (k.e ? 0.01 : 0); (v(J, l) < v(o[0], o[1]) ? l : o[1]).noLine = true; this.lineOff++; } } }
    for (const L of N.links) if (L.inner) L.trim = [L.len, L.len];
  }
  // 南横浜：道 L の s の所が、交差点の広い面のまん中か（道の両側とも、端から 1.2m 外までほかの向きの道・隅切りの面が続く）。そこには中央線・停止線などを引かない
  mid(L, s) {
    if (!this.stream) return false; const D = 1, n = Math.ceil(L.len / D) + 1, M = L.mo || (L.mo = new Int8Array(n + 1)), i = Math.max(0, Math.min(n, Math.round(s / D))); if (M[i]) return M[i] === 1;
    const p = this.net.at(L, i * D), c = this.corridor, oL = L.openL, oR = L.openR; let on = !p.up && !(oL && !((oL[p.i] || oL[p.i + 1]) && (oR[p.i] || oR[p.i + 1]))); /* 左右の縁石の有無（sides）で先に外す */ for (const sd of [-1, 1]) { if (!on) break; const o = sd * (Math.max(p.hw, L.P[p.i][2], L.P[p.i + 1][2]) + 1.2), x = p.x + p.nx * o, z = p.z + p.nz * o; c.levelY = p.y; if (!this.within(x, z, 0)) { on = false; break; } const h = this.net.inside(L, x, z, p.nz, -p.nx, p.y); if (!h && this.net.par > 0) on = false; }
    M[i] = on ? 1 : -1; return on;
  }
  // 点 (x,z) がのっている道のどれから見ても、交差点のまん中か
  midAt(x, z, y) {
    const A = this.net.seg.get(Math.floor(x / 16) * 7919 + Math.floor(z / 16)); if (!A) return false; let any = false;
    for (let k = 0; k < A.length; k += 2) { const L = A[k], i = A[k + 1], a = L.P[i], b = L.P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz; if (l2 < 1e-4 || Math.abs(a[4] - y) > 1.2 || L.up[i]) continue; const u = ((x - a[0]) * dx + (z - a[1]) * dz) / l2, d = ((x - a[0]) * -dz + (z - a[1]) * dx) / Math.sqrt(l2); if (u < -0.02 || u > 1.02 || Math.abs(d) > a[2]) continue; const s = L.s[i] + u * (L.s[i + 1] - L.s[i]); if (!this.mid(L, s) && !this.mid(L, s - 0.7) && !this.mid(L, s + 0.7)) return false; any = true; }
    return any;
  }
  leg(L, e, node) {
    const N = this.net, at = (d) => N.at(L, e ? L.len - d : d); let d0 = 0.5; const far = () => {
    for (let d = 0.5; d < Math.min(24, L.len); d += 0.75) { const p = at(d), t = [p.nz, -p.nx]; let hit = false; for (const f of [0, -0.85, 0.85]) if (N.inside(L, p.x + p.nx * p.hw * f, p.z + p.nz * p.hw * f, t[0], t[1], p.y, true, 0.15)) { hit = true; break; } if (hit) d0 = d + 0.75; else if (d > d0 + 3) break; }
    if (this.stream) for (let d = d0; d < Math.min(40, L.len); d += 0.75) { if (this.mid(L, e ? L.len - d : d) || this.mid(L, e ? L.len - d - 1.2 : d + 1.2)) d0 = d + 0.75; else if (d > d0 + 4.5) break; } // 隅切りで広がった形の外まで
    return (d0 - 0.5) / 0.75; }; d0 = 0.5 + this.legD.ask(far) * 0.75;
    const p = at(Math.min(L.len, d0 + 6)), k = e ? -1 : 1; // 交差点へ向かう向き u（link の向きは t=(nz,-nx)）
    return { L, e, node, d0, w: p.hw, ux: -k * p.nz, uz: k * p.nx, i0: e ? L.n - 1 : 0, at };
  }
  // 点 p から横 o・前後 d の位置の高さ（路面の 3 点から直線で）
  yAt(L, p, o) { const i = p.i, t = p.t, w = p.hw + EDGE, c = L.hC[i] + (L.hC[i + 1] - L.hC[i]) * t, q = o < 0 ? L.hL : L.hR, e = q[i] + (q[i + 1] - q[i]) * t; return c + (e - c) * Math.min(1.2, Math.abs(o) / w) + 0.045; }
  // 線 L の s0〜s1、横 o0〜o1 の塗り
  strip(g, L, s0, s1, o0, o1, step = 3) {
    if (s1 - s0 < 0.05) return; if (this.stream) return this.strip2(g, L, s0, s1, o0, o1, step); const n = Math.max(1, Math.ceil((s1 - s0) / step)); let p = this.net.at(L, s0);
    const fo = (o, p2) => (typeof o === 'function' ? o(p2) : o);
    for (let k = 1; k <= n; k++) { const q = this.net.at(L, s0 + ((s1 - s0) * k) / n), a0 = fo(o0, p), a1 = fo(o1, p), b0 = fo(o0, q), b1 = fo(o1, q); g.quad(p.x + p.nx * a0, this.yAt(L, p, a0), p.z + p.nz * a0, p.x + p.nx * a1, this.yAt(L, p, a1), p.z + p.nz * a1, q.x + q.nx * b1, this.yAt(L, q, b1), q.z + q.nz * b1, q.x + q.nx * b0, this.yAt(L, q, b0), q.z + q.nz * b0, 0, 1, 0); p = q; }
  }
  // 南横浜：線は道の点をなめらかに結ぶ曲線の上に、曲がりに合わせた長さで引く（6m ごとの点で折れて見えない）。坂・ねじれた所は実際の路面の高さに沿わせる
  strip2(g, L, s0, s1, o0, o1, step) {
    const f0 = typeof o0 === 'function' ? o0 : () => o0, f1 = typeof o1 === 'function' ? o1 : () => o1, V = (p, o) => [p.x + p.nx * o, this.yAt(L, p, o), p.z + p.nz * o]; let s = s0, p = this.curveAt(L, s0), a0 = V(p, f0(p)), a1 = V(p, f1(p));
    while (s < s1 - 0.01) {
      let st = step; if (step < 5) { const i = p.t > 0.98 && p.i < L.n - 2 ? p.i + 1 : p.i, k = Math.hypot(L.nx[i + 1] - L.nx[i], L.nz[i + 1] - L.nz[i]) / (L.s[i + 1] - L.s[i] || 1); st = Math.max(1, Math.min(step, 0.045 / (k || 1e-6))); }
      s = s1 - s < st * 1.3 ? s1 : s + st; const q = this.curveAt(L, s), b0 = V(q, f0(q)), b1 = V(q, f1(q)); this.band(g, a0, a1, b0, b1, L, p, q); p = q; a0 = b0; a1 = b1;
    }
  }
  // 帯の四角形 1 枚（a0・a1 が手前の左右、b0・b1 が先の左右）。路面を細かく張った区間では約 1.8m ごとに分け、路面の高さ＋4.5cm にそろえる
  // 計算は区画の仕上げ（work）まで後回し：読み込みでは、カメラの近くの区画の分だけで済む
  band(g, ...a) { const J = g.jobs || (g.jobs = []); let E = J.at(-1); if (!E?.B || E.B.length > 63 || E.r !== g.r || E.g !== g.g || E.b !== g.b) { const B = []; E = () => { g.r = E.r; g.g = E.g; g.b = E.b; const c = this.corridor, y = c.levelY, G = this.gnd; this.gnd = this.gndR || G; for (const v of B) this.band1(g, ...v); this.gnd = G; c.levelY = y; }; E.B = B; E.r = g.r; E.g = g.g; E.b = g.b; J.push(E); } E.B.push(a); }
  band1(g, a0, a1, b0, b1, L, p, q, zebra) {
    const sm = (L.s[p.i] + (L.s[p.i + 1] - L.s[p.i]) * p.t + L.s[q.i] + (L.s[q.i + 1] - L.s[q.i]) * q.t) / 2; if (this.mid(L, sm) || (zebra && (this.mid(L, sm - 1.6) || this.mid(L, sm + 1.6) || this.mid(L, sm - 0.55) || this.mid(L, sm + 0.55))) || ((this.mid(L, sm - 0.7) || this.mid(L, sm + 0.7) || Math.abs(L.s[q.i] + (L.s[q.i + 1] - L.s[q.i]) * q.t - L.s[p.i] - (L.s[p.i + 1] - L.s[p.i]) * p.t) < 1.6) && this.midAt((a0[0] + b1[0]) / 2, (a0[2] + b1[2]) / 2, a0[1])) || (zebra && (this.midAt((a0[0] + b1[0]) / 2, (a0[2] + b1[2]) / 2, a0[1]) || this.midAt(a0[0], a0[2], a0[1]) || this.midAt(b1[0], b1[2], b1[1])))) return; // 交差点のまん中
    let fine = false; if (L.fn) for (let i = p.i; i <= q.i; i++) if (L.fn[i]) { fine = true; break; }
    if (!L.up[p.i] && !L.up[q.i]) { const x = (a0[0] + b1[0]) / 2, z = (a0[2] + b1[2]) / 2; if (fine || this.nearDisc(x, z, 0)) { const e = this.gnd(x, z) + 0.045 - (a0[1] + b1[1]) / 2; fine = fine ? e > 0.008 || e < -0.012 : e > 0.01; } } // 路面が帯より上に出る・離れる所だけ細かく（円の面も）
    if (!fine) return g.quad(...a0, ...a1, ...b1, ...b0, 0, 1, 0);
    const w = Math.hypot(a1[0] - a0[0], a1[2] - a0[2]), ln = Math.hypot(b0[0] - a0[0], b0[2] - a0[2]), m = Math.max(1, Math.ceil(ln / 1.8)), c = Math.max(1, Math.ceil(w / 1.5)); // c：停止線のように横に長い帯
    const at = (u, v) => { const x = (a0[0] + (a1[0] - a0[0]) * v) * (1 - u) + (b0[0] + (b1[0] - b0[0]) * v) * u, z = (a0[2] + (a1[2] - a0[2]) * v) * (1 - u) + (b0[2] + (b1[2] - b0[2]) * v) * u; return [x, L.up[p.i] || L.up[q.i] ? (a0[1] + (a1[1] - a0[1]) * v) * (1 - u) + (b0[1] + (b1[1] - b0[1]) * v) * u : Y(u, x, z, v), z]; }, Y = (u, x, z, v) => { const h = this.gnd(x, z) + 0.045; if (u > 0 && u < 1) return h; const e = u ? b0[1] + (b1[1] - b0[1]) * v : a0[1] + (a1[1] - a0[1]) * v; return e > h - 0.02 && e < h + 0.05 ? e : h; }; // 区切りの高さは、となりの帯と同じ（そのままの）高さにそろえる（低い目線で細い切れ目に見えないように）
    for (let j = 0; j < c; j++) { let A = at(0, j / c), B = at(0, (j + 1) / c); for (let i = 1; i <= m; i++) { const C = at(i / m, j / c), D = at(i / m, (j + 1) / c); g.quad(...A, ...B, ...D, ...C, 0, 1, 0); A = C; B = D; } }
  }
  // 線 L の s の点を、道の点の向きに沿う曲線（エルミート）の上で返す。急な角（15° 以上）ではまっすぐのまま
  curveAt(L, s) {
    const p = this.net.at(L, s), i = p.i, t = p.t, a = L.P[i], b = L.P[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); if (l < 0.3 || L.up[i] || L.up[i + 1]) return p;
    const ax = L.nz[i] * l, az = -L.nx[i] * l, bx = L.nz[i + 1] * l, bz = -L.nx[i + 1] * l, c = 0.966 * l * l; if (ax * dx + az * dz < c || bx * dx + bz * dz < c) return p;
    const u = t * (1 - t) * (1 - t), v = t * t * (t - 1), e = 3 * t * t - 2 * t * t * t - t; p.x += dx * e + ax * u + bx * v; p.z += dz * e + az * u + bz * v; return p;
  }
  decal(L, s, o, w, len, k, fwd) { // 矢印・文字（markTex の k 番目）。fwd：読む車の進む向き（link の向き +1 / −1）
    const g = this.C.at('mark', L.mx, L.mz), a = this.net.at(L, s - (len / 2) * fwd), b = this.net.at(L, s + (len / 2) * fwd), u0 = (k * 128 + 2) / 1024, u1 = (k * 128 + 126) / 1024, r = fwd; g.rgb(0xffffff); // 進む向きの右＝link の右 × fwd
    g.quad(a.x + a.nx * (o - (w / 2) * r), this.yAt(L, a, o - (w / 2) * r), a.z + a.nz * (o - (w / 2) * r), a.x + a.nx * (o + (w / 2) * r), this.yAt(L, a, o + (w / 2) * r), a.z + a.nz * (o + (w / 2) * r), b.x + b.nx * (o + (w / 2) * r), this.yAt(L, b, o + (w / 2) * r), b.z + b.nz * (o + (w / 2) * r), b.x + b.nx * (o - (w / 2) * r), this.yAt(L, b, o - (w / 2) * r), b.z + b.nz * (o - (w / 2) * r), 0, 1, 0, u0, 0, u1, 1);
  }
  // 車線の線・矢印に使う半幅。実測の幅は 1m 足らずの増減があり、そのまま使うと破線が波打つので、前後 24m のまん中の値を 12m でならす（南横浜だけ。尼崎は実測のまま）
  laneHw(L, p) {
    if (this.area !== 'yokohama') return p.hw; let H = L.hwS;
    if (!H) { const n = L.n, M = new Float32Array(n), w = (i, d) => { let a = i, b = i; while (a > 0 && L.s[i] - L.s[a - 1] <= d) a--; while (b < n - 1 && L.s[b + 1] - L.s[i] <= d) b++; return [a, b]; }; for (let i = 0; i < n; i++) { const [a, b] = w(i, 24), Q = []; for (let k = a; k <= b; k++) Q.push(L.P[k][2]); Q.sort((x, y) => x - y); M[i] = Q[Q.length >> 1]; }
      H = L.hwS = new Float32Array(n); for (let i = 0; i < n; i++) { const [a, b] = w(i, 12); let t = 0; for (let k = a; k <= b; k++) t += M[k]; H[i] = t / (b - a + 1); } }
    const j = Math.min(p.i + 1, L.n - 1); return H[p.i] + (H[j] - H[p.i]) * p.t;
  }
  paint() {
    const log = (this.marks = []); /* 検査用：中央線 c・停止線 s・横断歩道 z（tools/yoko_paint_test.mjs） */ this.tick('paint'); const seen = (this.seen = answers(this.tape, 1)); const N = this.net, C = this.C, yk = this.area === 'yokohama';
    for (const L of N.links) {
      const s0 = L.trim[0], s1 = L.len - L.trim[1]; if (s1 - s0 < 1 || L.inner || L.soil) continue;
      const n = Math.max(1, Math.round((s1 - s0) / 3)), wide = L.lanes > 1 || L.hw >= 5.2, tw = L.twin, ph = (s) => { const v = L.phase + L.dir * s; return ((v % 10) + 10) % 10; };
      const minor = 0.62 * L.hw, bends = []; for (let i = 1; i < L.n - 1; i++) { const [a, b, c] = [L.P[i - 1], L.P[i], L.P[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]); if (l > 0.1 && ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / l < 0.88) bends.push(L.s[i]); } // 急に折れる所（中央線はここで切る）
      const lineTo = (o, w, col, kind) => { // kind: 0 外側線 1 中央線・車線（細い脇道の口では切らない）
        const fo = typeof o === 'function' ? o : () => o; let run = null, cut = false; const flush = (s, hid) => { /* 南横浜：隠れた所の間や交差点の口に残る 4m 未満の切れ端は引かない（次の道へ続く端は残す） */ if (run != null && s - run > 0.4 && !(this.stream && kind && s - run < 4 && (hid || cut) && (hid && cut || (hid ? L.trim[0] > 0 || L.a.l.length !== 2 : L.trim[1] > 0 || L.b.l.length !== 2)))) { const g = C.at('paint', L.mx, L.mz); g.rgb(col); if (kind === 1) log.push(['c', L, run, s, fo(N.at(L, run))]); if (kind === 2) { for (let a = run; a < s; a += 0.5) { const v = ph(a); if (v < 5) { let b = a; while (b < s && ph(b) < 5) b += 0.5; this.strip(g, L, a, Math.min(b, s), (p) => fo(p) - w / 2, (p) => fo(p) + w / 2, yk ? 9 : 2.6 /* 南横浜：1 本ごとにまっすぐ引く（途中で折れて見えないように） */); a = b; } } } else this.strip(g, L, run, s, (p) => fo(p) - w / 2, (p) => fo(p) + w / 2, 3.2); } run = null; };
        for (let k = 0; k <= n; k++) { const s = s0 + ((s1 - s0) * k) / n, p = N.at(L, s), q = fo(p); const hide = seen.ask(() => { const x = p.x + p.nx * q, z = p.z + p.nz * q, h = N.inside(L, x, z, p.nz, -p.nx, p.y, kind > 0, kind ? 0 : 0.15), par = N.par; const ope = kind === 0 && !p.up && (q < 0 ? L.openL : L.openR); return (yk && this.mid(L, s)) || (fo.off && fo.off(p, q)) || (kind === 0 && !p.up) || (kind && bends.some((b) => Math.abs(b - s) < 5)) ? true : kind === 1 && this.look(x, z) & 32 ? true : kind ? h > minor || (par && k > 0 && k < n) : h > 0 || par > 0 || (ope && ope[p.t < 0.5 ? p.i : p.i + 1]); }); if (hide) { flush(s - (s1 - s0) / n / 2, true); cut = true; } else if (run == null) run = k ? s - (s1 - s0) / n / 2 : s; }
        flush(s1);
      };
      const lane = (f) => { const o = (p) => f(this.laneHw(L, p)); if (yk) o.off = (p, q) => { if (Math.abs(q) > p.hw - 1.7) return true; const a = Math.max(0, p.i - 1), b = Math.min(L.n - 1, p.i + 2); return 1 + (q * ((L.nx[b] - L.nx[a]) * p.nz - (L.nz[b] - L.nz[a]) * p.nx)) / (L.s[b] - L.s[a] || 1) < 0.35; }; return o; }; // 車線の線：ならした幅で引く。道がせばまって車線が足りない所と、きつい角の内側で線が折れ返る所は引かない
      if (L.anyUp) for (const sd of [-1, 1]) lineTo((p) => sd * (p.hw - 0.25), 0.15, WHITE, 0); // 橋の上（地上は下の edgeLines）
      if (L.hw < (this.real ? 3.3 : 2.45)) continue; // 細い道は外側線だけ（実在の街：6.5m ほどまでの道には中央線がない）
      if (L.one) { for (let k = 1; k < L.lanes; k++) lineTo(lane((h) => -h + 0.3 + ((2 * h - 0.6) * k) / L.lanes), 0.13, WHITE, 2); continue; }
      if (wide) { lineTo(-0.16, 0.13, YELLOW, 1); lineTo(0.16, 0.13, YELLOW, 1); } else if (L.hw >= 3.4 && hash(L.id, 5) < 0.35) lineTo(0, 0.14, YELLOW, 1); else lineTo(0, 0.13, WHITE, 2);
      for (let k = 1; k < L.lanes; k++) for (const sd of [-1, 1]) lineTo(lane((h) => sd * (0.2 + ((h - 0.5) * k) / L.lanes)), 0.12, WHITE, 2);
    }
    this.edgeLines(); seen.end(); if (this.stream) this.oneMark(); for (const J of this.big) for (const l of J.legs) this.legPaint(J, l);
    // 中央分離帯のない広い道の導流帯などは省く
  }
  // 外側線：縁石の線から 0.85m 内側に引く（曲がりは縁石と同じなめらかな線）。交差点の円の中・ほかの道の中では引かない
  edgeLines() {
    const N = this.net, yk = this.area === 'yokohama', G = new Map(); let id = 0; // G：4.4m の升ごとに、引いた線の点 [x, z, 向き X, Z, 番号, …]
    // 南横浜：同じ通りに道のデータが重なっている所では、先に引いた線（長い方）のそば（2.2m 以内で同じ向き）に 2 本目を引かない
    const twice = (x, z, X, Z) => { const u = x / 4.4 - 0.5, v = z / 4.4 - 0.5, i = Math.floor(u), j = Math.floor(v); for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const q = G.get((i + a) * 65536 + j + b); if (q) for (let k = 0; k < q.length; k += 5) { const dx = q[k] - x, dz = q[k + 1] - z; if (dx * dx + dz * dz < 4.84 && q[k + 4] !== id && q[k + 2] * X + q[k + 3] * Z > 0.6) return true; } } return false; }, note = (Q) => { for (let i = 1; i < Q.length; i++) { const a = Q[i - 1], b = Q[i], l = Math.hypot(b.x - a.x, b.z - a.z), m = Math.max(1, Math.ceil(l / 1.8)); for (let k = i > 1 ? 1 : 0; k <= m; k++) { const x = a.x + ((b.x - a.x) * k) / m, z = a.z + ((b.z - a.z) * k) / m, c = Math.floor(x / 4.4) * 65536 + Math.floor(z / 4.4); let q = G.get(c); if (!q) G.set(c, (q = [])); q.push(x, z, a.X, a.Z, id); } } };
    const len = (V) => { let l = 0; for (let i = 1; i < V.length; i++) l += Math.hypot(V[i].x - V[i - 1].x, V[i].z - V[i - 1].z); return l; };
    for (const { L, V, sd } of yk ? this.runs.map((r) => [len(r.V), r]).sort((a, b) => b[0] - a[0]).map((r) => r[1]) : this.runs) { id++;
      const s0 = L.trim[0], s1 = L.len - L.trim[1]; if (s1 - s0 < 1 || L.inner || L.soil) continue; let Q = []; const flush = () => { let l = 0; for (let i = 1; i < Q.length; i++) l += Math.hypot(Q[i].x - Q[i - 1].x, Q[i].z - Q[i - 1].z); if (l > 2.5) { if (yk) note(Q); const g = this.C.at('paint', Q[0].x, Q[0].z); g.rgb(WHITE); for (let i = 1; i < Q.length; i++) { const a = Q[i - 1], b = Q[i], w = 0.075; if (yk) { this.band(g, [a.x - a.X * w, a.y, a.z - a.Z * w], [a.x + a.X * w, a.y, a.z + a.Z * w], [b.x - b.X * w, b.y, b.z - b.Z * w], [b.x + b.X * w, b.y, b.z + b.Z * w], L, a.p, b.p); continue; } g.quad(a.x - a.X * w, a.y, a.z - a.Z * w, a.x + a.X * w, a.y, a.z + a.Z * w, b.x + b.X * w, b.y, b.z + b.Z * w, b.x - b.X * w, b.y, b.z - b.Z * w, 0, 1, 0); } } Q = []; };
      const put = (x, z, X, Z, s, cy) => { if (s < s0 || s > s1) return flush(); const p = N.at(L, s); const end = Math.min(s - V[0].s, V.at(-1).s - s) < 7; if (this.seen.ask(() => (yk && this.mid(L, s)) || (end && (X * p.nx + Z * p.nz) * sd < 0.95) || this.nearDisc(x, z, -0.2) || N.inside(L, x, z, p.nz, -p.nx, cy, false, 0.15) > 0 || N.par > 0 || (yk && twice(x, z, X, Z)))) return flush(); Q.push({ x, z, X, Z, p, y: this.yAt(L, p, sd * (p.hw - 0.25)) }); };
      for (let i = 0; i < V.length; i++) { const e = V[i], f = V[i + 1], x = e.x - e.X * 0.85, z = e.z - e.Z * 0.85; put(x, z, e.X, e.Z, e.s, e.cy); if (!f) break; const x1 = f.x - f.X * 0.85, z1 = f.z - f.Z * 0.85, m = Math.floor(Math.hypot(x1 - x, z1 - z) / 3); for (let k = 1; k <= m; k++) { const t = k / (m + 1), X = e.X + (f.X - e.X) * t, Z = e.Z + (f.Z - e.Z) * t, l = Math.hypot(X, Z) || 1; put(x + (x1 - x) * t, z + (z1 - z) * t, X / l, Z / l, e.s + (f.s - e.s) * t, e.cy); } } flush();
    }
  }
  // 南横浜：道のデータが重なる交差点の口では、横断歩道・停止線を 1 組だけにする（信号のある足・広い足を残す）。向きの違う足とは、重なる縞・重なる停止線だけを省く
  oneMark() {
    const A = []; this.markOff = [0, 0, 0];
    for (const J of this.big) for (const l of J.legs) { const { L, e } = l, sd = (d) => (e ? L.len - d : d); if (!l.stop || this.mid(L, sd(l.stop))) continue; const fwd = e ? 1 : -1, c0 = l.zebra ? l.at(l.dz) : null; let p = l.at(l.stop + 0.21); if (c0) for (let k = 0; k < 5; k++) { const w = p.hw - 0.35; if (![-w, w].some((o) => { const dx = p.x + p.nx * o - c0.x, dz = p.z + p.nz * o - c0.z; return Math.abs(dx * c0.nz - dz * c0.nx) < 2.1; })) break; l.stop += 0.6; p = l.at(l.stop + 0.21); } /* 曲がった道で自分の横断歩道に触れる停止線は、少し手前へ */ const lo = L.one ? -(p.hw - 0.35) : 0.12, hi = p.hw - 0.35, c = c0; A.push({ l, p, c, a: Math.min(-fwd * lo, -fwd * hi), b: Math.max(-fwd * lo, -fwd * hi), stop: !l.noLine && (!L.one || L.twin === fwd), v: (l.signal ? 100 : 0) + (l.zebra ? 50 : 0) + l.w + (L.id % 97) / 1e4 }); }
    A.sort((a, b) => b.v - a.v); const near = (q, x, z, m) => { const dx = x - q.c.x, dz = z - q.c.z; return Math.abs(dx * q.c.nz - dz * q.c.nx) < 1.6 + m && Math.abs(dx * q.c.nx + dz * q.c.nz) < q.c.hw - 0.1; }, G = new Map(), key = (x, z) => Math.floor(x / 32) * 65536 + Math.floor(z / 32);
    for (const q of A) { const { l, p, c } = q, B = []; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of G.get(key(p.x + i * 32, p.z + j * 32)) || []) { const R = p.hw + o.p.hw + 9, dx = p.x - o.p.x, dz = p.z - o.p.z; if (dx * dx + dz * dz < R * R) B.push(o); }
      for (const o of B) { const same = l.ux * o.l.ux + l.uz * o.l.uz > 0.8, X = (w) => p.x + p.nx * w, Z = (w) => p.z + p.nz * w;
        if (c && o.c && !o.l.noZ && !l.noZ) { const S = []; let n = 0; const par = Math.abs(c.nx * o.c.nx + c.nz * o.c.nz) > 0.9; for (let w = -c.hw + 0.35; w <= c.hw - 0.6; w += 0.9) { n++; if (par && near(o, c.x + c.nx * (w + 0.22), c.z + c.nz * (w + 0.22), 3.4)) S.push(Math.round(w * 100)); else if ([-1.6, 0, 1.6].some((d) => near(o, c.x + c.nx * (w + 0.22) - c.nz * d, c.z + c.nz * (w + 0.22) + c.nx * d, 0.2))) S.push(Math.round(w * 100)); } if (S.length > n * 0.5 || (same && S.length > 1)) { l.noZ = true; this.markOff[0]++; if (same) { q.stop = false; l.noLine = true; this.markOff[1]++; } } else for (const w of S) { (l.skip || (l.skip = new Set())).add(w); this.markOff[2]++; } }
        if (c && !l.noZ && o.stop) for (let w = o.a; w <= o.b; w += 0.4) if (near(q, o.p.x + o.p.nx * w, o.p.z + o.p.nz * w, 0.1)) { o.stop = false; o.l.noLine = true; this.markOff[1]++; break; } // 止まる線がほかの足の横断歩道の上にある所は、横断歩道を残す
        if (!q.stop) continue; let hit = false;
        for (let w = q.a; w <= q.b && !hit; w += 0.4) { if (o.c && !o.l.noZ && near(o, X(w), Z(w), 0.1)) hit = true; if (o.stop) { const dx = X(w) - o.p.x, dz = Z(w) - o.p.z, u = dx * o.p.nx + dz * o.p.nz, v = Math.abs(dx * o.p.nz - dz * o.p.nx); if (u > o.a && u < o.b && v < (same ? 5.5 : 0.5)) hit = true; } }
        if (hit) { q.stop = false; l.noLine = true; this.markOff[1]++; } }
      const k = key(p.x, p.z); (G.get(k) || G.set(k, []).get(k)).push(q); }
  }
  legPaint(J, l) {
    const { L, e } = l, N = this.net, C = this.C, S = (d) => (e ? L.len - d : d), fwd = e ? 1 : -1; // fwd：交差点へ向かう向きが link の向きと同じか
    if (!l.stop || this.mid(L, S(l.stop))) return; const p0 = l.at(l.stop), g = C.at('paint', p0.x, p0.z); g.rgb(WHITE);
    // 交差点へ向かう車の通る側（左側通行）：左＝link の右 n × −fwd
    const incoming = !L.one || (L.twin === fwd), lo = L.one ? -(p0.hw - 0.35) : 0.12, hi = p0.hw - 0.35, sL = -fwd;
    if (l.zebra && !l.noZ) this.marks.push(['z', J, l]);
    if (l.zebra && !l.noZ) for (let w = -p0.hw + 0.35; w <= p0.hw - 0.6; w += 0.9) { if (l.skip && [...l.skip].some((q) => Math.abs(q - w * 100) < 45)) continue; const a = l.at(l.dz - 1.6), b = l.at(l.dz + 1.6); if (this.stream) { const v = (p, o) => [p.x + p.nx * o, this.yAt(L, p, o), p.z + p.nz * o], [c, d] = a.i <= b.i ? [a, b] : [b, a]; this.band(g, v(c, w), v(c, w + 0.45), v(d, w), v(d, w + 0.45), L, c, d, true); continue; } g.quad(a.x + a.nx * w, this.yAt(L, a, w), a.z + a.nz * w, a.x + a.nx * (w + 0.45), this.yAt(L, a, w + 0.45), a.z + a.nz * (w + 0.45), b.x + b.nx * (w + 0.45), this.yAt(L, b, w + 0.45), b.z + b.nz * (w + 0.45), b.x + b.nx * w, this.yAt(L, b, w), b.z + b.nz * w, 0, 1, 0); }
    if (!incoming || (l.noLine && !l.zebra)) return;
    const a = S(l.stop), b = S(l.stop + 0.42); if (!l.noLine) this.marks.push(['s', J, l, sL * lo, sL * hi]); if (!l.noLine) this.strip(g, L, Math.min(a, b), Math.max(a, b), Math.min(sL * lo, sL * hi), Math.max(sL * lo, sL * hi), 1);
    if (l.tom && !l.noLine && l.w >= 2.3) { const len = 4.2, d = l.stop + 1.4 + len / 2; if (L.len > d + 4) this.decal(L, S(d), L.one ? 0 : sL * p0.hw * 0.5, Math.min(1.7, p0.hw * 0.72), len, 5, fwd); }
    if (!l.zebra) return;
    // 曲がれる向き：ほかの足の向きから
    let left = 0, right = 0, go = 0; for (const m of J.legs) { if (m === l) continue; const vx = -m.ux, vz = -m.uz, c = l.ux * vx + l.uz * vz, s = l.ux * vz - l.uz * vx; if (c > 0.7) go = 1; else if (s < 0) left = 1; else right = 1; }
    const n = L.lanes;
    for (const d of [l.stop + 6, l.stop + 22]) { if (L.len < d + 12 || (n < 2 && (l.w < 3.2 || d > l.stop + 10)) || this.mid(L, S(d))) continue; const p = l.at(d); if (N.inside(L, p.x, p.z, p.nz, -p.nx, p.y)) continue; const yk = this.area === 'yokohama', h = yk ? this.laneHw(L, p) : p0.hw, W = L.one ? 2 * h - 0.6 : h - 0.45, x0 = L.one ? -(h - 0.3) : 0.2;
      for (let k = 0; k < n; k++) { // k=0 が中央寄り（右折側）
        const o = sL * (x0 + (W * (k + 0.5)) / n), first = k === 0, last = k === n - 1; let a = 0; if (n === 1) a = go ? (left && !right ? 3 : right && !left ? 4 : 0) : left ? 1 : 2; else if (first && right) a = 2; else if (last && left) a = go ? 3 : 1; else a = 0; if ((n === 1 && go && left && right) || (yk && Math.abs(o) > p.hw - 1)) continue; this.decal(L, S(d), o, 1.15, 4.6, a, fwd); }
    }
  }
  // 信号機（灯火は 2 組 × 3 色の材質で切り替える。走りには影響しない）
  signals() {
    this.tick('signals'); const lens = [0, 1].map(() => ({ g: { P: [], h: [] }, y: { P: [], h: [] }, r: { P: [], h: [] } })); let count = 0;
    const put = (J, l, x, z, y, fx, fz, lx, lz, reach) => { // f：車の進む向き、l：車道の側へ向く向き
      const c = this.corridor; c.levelY = y; let k = 0; while ((c.query(x, z).d < 0.65 || this.inFill(x, z)) && k++ < 8) { x -= lx * 0.5; z -= lz * 0.5; reach += 0.5; } if (k >= 8 || (this.look(x, z) & 1)) return false;
      const yb = this.gnd(x, z), g = this.C.at('tree', x, z); this.posts.push([x, z, yb, 'signal']); const hx = x + lx * reach, hz = z + lz * reach, H = yb + 5.7, rot = Math.atan2(-fx, -fz); g.rgb(0x8d9296);
      g.cyl(x, yb, z, 0.13, 0.1, 6.4, 6); g.beam(x, H + 0.32, z, hx, H + 0.32, hz, 0.1); g.beam(x, H - 0.5, z, x + lx * reach * 0.4, H + 0.3, z + lz * reach * 0.4, 0.06);
      g.rgb(0x3a3e40); g.box(hx, H - 0.23, hz, 1.34, 0.46, 0.22, rot); g.rgb(0x26282a); for (const o of [-0.42, 0, 0.42]) { const rx = Math.cos(rot) * o, rz = -Math.sin(rot) * o; g.box(hx + rx - fx * 0.22, H + 0.14, hz + rz - fz * 0.22, 0.4, 0.05, 0.28, rot); }
      const grp = Math.abs(l.ux * J.axis.ux + l.uz * J.axis.uz) > 0.75 ? 0 : 1; // 左から青・黄・赤（運転する人から見て）
      ['g', 'y', 'r'].forEach((q, j) => { const o = (j - 1) * 0.42, rx = -(-fz) * o, rz = -fx * o; const px = hx + (-fz) * o * 1 - fx * 0.125, pz = hz + fx * o - fz * 0.125; lens[grp][q].P.push(px, H, pz, fx, fz); lens[grp][q].h.push(px - fx * 0.2, H, pz - fz * 0.2); });
      count++; this.mark(x, z, 8); return true;
    };
    for (const J of this.sig) for (const l of J.legs) {
      if (!l.signal) continue; const { L } = l; if (L.one && L.twin !== (l.e ? 1 : -1)) continue; // 出ていくだけの車線
      const f = [l.ux, l.uz], lf = [f[1], -f[0]]; // 進む向きと左
      let opp = null, bc = 0.8; for (const m of J.legs) { if (m === l || !m.stop) continue; const c = -(m.ux * f[0] + m.uz * f[1]); if (c > bc) { bc = c; opp = m; } }
      const T = opp ? opp.at(Math.max(1, opp.d0 + 0.6)) : l.at(l.stop + 0.4), y = T.y, w = T.hw + EDGE + 0.75, sg = T.nx * lf[0] + T.nz * lf[1] > 0 ? 1 : -1, x = T.x + T.nx * sg * w, z = T.z + T.nz * sg * w;
      put(J, l, x, z, y, f[0], f[1], -T.nx * sg, -T.nz * sg, Math.min(5.5, T.hw * 0.62 + 1));
      if (opp && l.w >= 5.5) { const q = l.at(l.stop + 0.2), s2 = q.nx * lf[0] + q.nz * lf[1] > 0 ? 1 : -1, w2 = q.hw + EDGE + 0.75; put(J, l, q.x + q.nx * s2 * w2, q.z + q.nz * s2 * w2, q.y, f[0], f[1], -q.nx * s2, -q.nz * s2, 3.2); }
    }
    const off = { g: 0x0a2a20, y: 0x2c2008, r: 0x2c0a0a }, on = { g: 0x30ffc0, y: 0xffb81a, r: 0xff2a20 }; this.sigM = lens.map((G) => ({}));
    lens.forEach((G, gi) => { for (const q of ['g', 'y', 'r']) {
      const S = G[q].P, n = S.length / 5; if (!n) continue; const pos = [], idx = []; for (let k = 0; k < n; k++) { const [x, y, z, fx, fz] = S.slice(k * 5, k * 5 + 5), v = pos.length / 3; pos.push(x, y, z); for (let j = 0; j < 12; j++) { const a = (j / 12) * Math.PI * 2; pos.push(x + -fz * Math.cos(a) * 0.155, y + Math.sin(a) * 0.155, z + fx * Math.cos(a) * 0.155); idx.push(v, v + 1 + j, v + 1 + ((j + 1) % 12)); } }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); const mat = new THREE.MeshBasicMaterial({ color: off[q], side: THREE.DoubleSide }); this.scene.add(new THREE.Mesh(geo, mat));
      const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(G[q].h, 3)); const halo = new THREE.Points(hg, new THREE.PointsMaterial({ map: this.mat.halo.map, color: on[q], transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, size: 2.5 })); halo.visible = false; this.scene.add(halo);
      this.sigM[gi][q] = { mat, halo, on: on[q], off: off[q] };
    } });
    this.signalCount = count;
  }

  // ---- 街灯：道をまたいで通算した間隔。地区ごとに形と色を変え、光だまりは路面の傾きに沿わせる ----
  pool(x, z, tx, tz, L, W, hex, k, y = null) { // 中心・長い向き・長さ・幅
    const g = this.C.at('pool', x, z); if (this.stream && !this.late) { (g.todo || (g.todo = [])).push([x, z, tx, tz, L, W, hex, k, y]); return; } g.rgb(hex, k * 3); const n = 3, H = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const a = (i / n - 0.5) * L, b = (j / n - 0.5) * W, px = x + tx * a - tz * b, pz = z + tz * a + tx * b; H.push([px, (y ?? this.gndL(px, pz)) + 0.09, pz]); }
    g.need(16, 54); const k0 = g.n; H.forEach((p, q) => g.v(p[0], p[1], p[2], 0, 1, 0, Math.floor(q / 4) / n, (q % 4) / n)); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = k0 + i * 4 + j; g.i3(a, a + 1, a + 4); g.i3(a + 1, a + 5, a + 4); }
    if (k > 0.23) { g.need(0, 54); for (let q = 0, m0 = g.m - 54; q < 54; q++) g.idx[g.m++] = g.idx[m0 + q]; } // 強い灯りは 2 度掛ける（1 回で 2 倍までしか明るくできない）
  }
  haloAt(x, y, z, hex, k = 1) { const c = new THREE.Color(hex); this.halo.p.push(x, y, z); this.halo.c.push(c.r * k, c.g * k, c.b * k); if (this.seaNear && this.seaNear(x, z)) this.water.push([x, y, z, hex, k]); }
  lamp(type, x, z, rx, rz, y) { // r：車道へ向く向き
    if (!this.clear.free(x, z, 0.05, y, 8)) return; // 上を通る橋・別の道の車道も見る
    const g = this.C.at('tree', x, z), e = this.C.at('glow', x, z), tx = -rz, tz = rx, rot = Math.atan2(rx, rz); this.lampN++; this.posts.push([x, z, y, type]);
    const T = { led: [0xfff0d6, 0x6f757a, 9, 2.4], sodium: [0xffa850, 0x7a7f80, 10, 2.6], small: [0xf2f7ff, 0x8a8e90, 5, 1], gas: [0xffc878, 0x1a2a26, 3.9, 0], globe: [0xffe6bc, 0x1c2024, 4.4, 0], moto: [0xfff0dc, 0xd6d8d4, 4.8, 0.5], china: [0xffb060, 0xa81820, 4.6, 0], quay: [0xffe2b0, 0x24282c, 3.6, 0] }[type], [col, pc, H, arm] = T; g.rgb(pc); e.rgb(col);
    if (type === 'led' || type === 'sodium') { g.cyl(x, y, z, 0.12, 0.07, H - 0.6, 6); g.beam(x, y + H - 0.7, z, x + rx * arm * 0.5, y + H - 0.1, z + rz * arm * 0.5, 0.09); g.beam(x + rx * arm * 0.5, y + H - 0.1, z + rz * arm * 0.5, x + rx * arm, y + H, z + rz * arm, 0.08); const hx = x + rx * (arm + 0.2), hz = z + rz * (arm + 0.2); g.box(hx, y + H - 0.02, hz, 0.34, 0.12, 0.95, rot); e.quad(hx - tx * 0.15 - rx * 0.42, y + H - 0.04, hz - tz * 0.15 - rz * 0.42, hx + tx * 0.15 - rx * 0.42, y + H - 0.04, hz + tz * 0.15 - rz * 0.42, hx + tx * 0.15 + rx * 0.42, y + H - 0.04, hz + tz * 0.15 + rz * 0.42, hx - tx * 0.15 + rx * 0.42, y + H - 0.04, hz - tz * 0.15 + rz * 0.42, 0, -1, 0); e.box(hx, y + H - 0.07, hz, 0.26, 0.05, 0.8, rot); this.haloAt(hx, y + H - 0.15, hz, col, 0.55); this.pool(x + rx * (arm + 2.2), z + rz * (arm + 2.2), tx, tz, 24, 15, col, type === 'led' ? 0.30 : 0.36); }
    else if (type === 'small') { g.cyl(x, y, z, 0.06, 0.05, H, 5); g.beam(x, y + H - 0.1, z, x + rx * arm, y + H, z + rz * arm, 0.05); e.box(x + rx * arm, y + H - 0.08, z + rz * arm, 0.16, 0.08, 0.5, rot); this.haloAt(x + rx * arm, y + H - 0.15, z + rz * arm, col, 0.4); this.pool(x + rx * 2.2, z + rz * 2.2, tx, tz, 13, 9, col, 0.24); }
    else if (type === 'gas') { g.cyl(x, y, z, 0.17, 0.13, 0.7, 6); g.cyl(x, y + 0.7, z, 0.075, 0.055, H - 1.2, 6); g.beam(x - tx * 0.3, y + H - 0.75, z - tz * 0.3, x + tx * 0.3, y + H - 0.75, z + tz * 0.3, 0.05); e.cyl(x, y + H - 0.5, z, 0.13, 0.24, 0.46, 4, false); g.cyl(x, y + H - 0.04, z, 0.31, 0.05, 0.3, 4, true); g.cyl(x, y + H - 0.56, z, 0.09, 0.15, 0.06, 4); this.haloAt(x, y + H - 0.25, z, col, 0.75); this.pool(x + rx * 1.2, z + rz * 1.2, tx, tz, 15, 11, col, 0.36); }
    else if (type === 'globe') { g.cyl(x, y, z, 0.13, 0.07, H - 0.7, 6); g.beam(x - tx * 0.55, y + H - 0.55, z - tz * 0.55, x + tx * 0.55, y + H - 0.55, z + tz * 0.55, 0.07); g.cyl(x, y + H - 0.6, z, 0.05, 0.05, 0.4, 5); for (const [q, h] of [[-0.55, -0.25], [0.55, -0.25], [0, 0.1]]) { e.blob(x + tx * q, y + H + h, z + tz * q, 0.23, 0.23, 0.23, 1, 1, 7, 4); } this.haloAt(x, y + H - 0.1, z, col, 0.75); this.pool(x + rx * 1.4, z + rz * 1.4, tx, tz, 17, 13, col, 0.32); }
    else if (type === 'moto') { g.cyl(x, y, z, 0.13, 0.08, H, 6); g.beam(x, y + H - 0.4, z, x + rx * 0.8, y + H - 0.1, z + rz * 0.8, 0.06); g.beam(x, y + H - 0.8, z, x - rx * 0.6, y + H - 0.6, z - rz * 0.6, 0.05); for (const [q, h] of [[0.8, -0.35], [-0.6, -0.85]]) { e.cyl(x + rx * q, y + H + h, z + rz * q, 0.2, 0.12, 0.3, 6); g.cyl(x + rx * q, y + H + h + 0.3, z + rz * q, 0.16, 0.03, 0.14, 6); } g.rgb(0x2a4a8a); g.quad2(x + tx * 0.1, y + 2.5, z + tz * 0.1, x + tx * 0.62, y + 2.5, z + tz * 0.62, x + tx * 0.62, y + 3.9, z + tz * 0.62, x + tx * 0.1, y + 3.9, z + tz * 0.1, rx, 0, rz); this.haloAt(x + rx * 0.8, y + H - 0.3, z + rz * 0.8, col, 0.7); this.pool(x + rx * 1.6, z + rz * 1.6, tx, tz, 17, 13, col, 0.225); }
    else if (type === 'china') { g.cyl(x, y, z, 0.15, 0.1, H, 6); g.rgb(0xe0b040); g.cyl(x, y + H, z, 0.16, 0.02, 0.3, 6); g.cyl(x, y + 1, z, 0.17, 0.17, 0.12, 6); g.rgb(pc); g.beam(x - tx * 0.75, y + H - 0.25, z - tz * 0.75, x + tx * 0.75, y + H - 0.25, z + tz * 0.75, 0.08); for (const q of [-0.7, 0.7]) this.lantern(x + tx * q, y + H - 0.85, z + tz * q, 0.32); this.haloAt(x, y + H - 0.8, z, 0xff7a38, 0.8); this.pool(x + rx * 1.4, z + rz * 1.4, tx, tz, 16, 12, 0xffa86a, 0.225); }
    else if (type === 'quay') { g.cyl(x, y, z, 0.1, 0.06, H, 6); e.blob(x, y + H + 0.2, z, 0.24, 0.24, 0.24, 1, 1, 7, 4); this.haloAt(x, y + H + 0.2, z, col, 0.8); this.pool(x, z, tx, tz, 13, 13, col, 0.3); }
  }
  lantern(x, y, z, r = 0.3, col = 0xff3a20) { const e = this.C.at('glow', x, z), g = this.C.at('two', x, z); e.rgb(col); e.blob(x, y, z, r, r * 1.05, r, 0.75, 1.25, 7, 4); g.rgb(0xe0b040); g.cyl(x, y + r * 0.85, z, r * 0.5, r * 0.5, r * 0.25, 6); g.cyl(x, y - r * 1.1, z, r * 0.5, r * 0.5, r * 0.25, 6); }
  // 交差点の円の縁から m 以内か
  nearDisc(x, z, m) { // m は 4.5 まで（円の届くます目すべてに入れておき、1 つのます目だけを見る）
    if (!this.dg) { this.dg = new Map(); for (const D of this.discs) { const e = D[2] + 4.6; for (let i = Math.floor((D[0] - e) / 12); i <= Math.floor((D[0] + e) / 12); i++) for (let j = Math.floor((D[1] - e) / 12); j <= Math.floor((D[1] + e) / 12); j++) { const k = i * 65536 + j; (this.dg.get(k) || this.dg.set(k, []).get(k)).push(D); } } for (const A of this.dg.values()) A.sort((p, q) => q[2] - p[2]); }
    for (const D of this.dg.get(Math.floor(x / 12) * 65536 + Math.floor(z / 12)) || []) { const r = D[2] + m, dx = D[0] - x, dz = D[1] - z; if (r > 0 && dx * dx + dz * dz < r * r) return true; } return false;
  }
  lampType(L) { const s = L.style; if (s === 'china') return ['china', 17, 2]; if (s === 'shopping' && districtOf(this.area, L.mx, L.mz).id === 'motomachi') return ['moto', 18, 2]; if (s === 'historic') return L.hw > 5.6 && this.style2 !== 'x' && districtOf(this.area, L.mx, L.mz).id === 'nihonodori' ? ['globe', 24, 2] : ['gas', 20, 2]; if (s === 'waterfront') return L.hw > 5 ? ['led', 32, 2] : ['globe', 24, 2]; if (s === 'port') return ['sodium', 36, 1]; if (s === 'factory') return L.hw > 5 ? ['sodium', 34, 1] : ['small', 27, 1]; if (L.hw > 4.4) return ['led', L.hw > 6 ? 32 : 30, L.hw > 6 ? 2 : 1]; return ['small', 26, 1]; }
  lights(skip = () => false) {
    this.tick('lights'); const N = this.net, c = this.corridor;
    for (const L of N.links) {
      if (L.inner || L.soil) continue; const [type, gap, both] = this.lampType(L), d = L.dir, a = Math.min(L.phase, L.phase + d * L.len), b = Math.max(L.phase, L.phase + d * L.len), poles = this.poleSide(L), st = poles ? 30 : gap;
      if (poles && L.hw <= 5) continue; // 電柱に付く防犯灯（utility）
      for (let k = Math.ceil(a / (st / (both > 1 ? 1 : 1))); k * st <= b; k++) for (const sd of both > 1 ? [-1, 1] : [k % 2 ? 1 : -1]) {
        const s0 = (k * st + (both > 1 && sd > 0 ? 0 : 0) - L.phase) * d;
        for (const ds of [0, 3, -3, 6, -6, 9, -9]) {
          const s = s0 + ds; if (s < 1 || s > L.len - 1) continue; const p = N.at(L, s); if (p.up && p.y > 1.5) break; const walk = p.bits & (sd < 0 ? 1 : 2); let o = p.hw + EDGE + 0.75, x, z, q = 0; c.levelY = p.y; for (; q < 4; q++, o += 0.3) { x = p.x + p.nx * sd * o; z = p.z + p.nz * sd * o; if (c.query(x, z).d >= 0.65 && !this.inFill(x, z)) break; }
          // 角のすぐ脇には立てない（後ろから見る車に重なる）
          void walk; if (q > 3 || (this.look(x, z) & 9) || skip(x, z) || (!p.up && this.nearDisc(x, z, 4.5))) continue; this.lamp(p.up ? 'led' : type, x, z, -p.nx * sd, -p.nz * sd, p.up ? p.y : this.gnd(x, z)); this.mark(x, z, 8); break;
        }
      }
    }
  }
  // 電柱を立てる側（0 なし）：住宅街・工場・尼崎の商店街の細い道
  poleSide(L) { const s = L.style, ok = s === 'residential' || s === 'hill' || s === 'factory' || (this.area === 'amagasaki' && s !== 'station'); return ok && L.hw < 6.5 && !L.wb ? (hash(Math.floor(L.mx / 200), Math.floor(L.mz / 200)) < 0.5 ? -1 : 1) : 0; }
  utility() {
    this.tick('utility'); const N = this.net, c = this.corridor, W = (x, z) => { const k = Math.floor(x / 300) + ',' + Math.floor(z / 300); let a = this.wires.get(k); if (!a) this.wires.set(k, (a = [])); return a; }; let n = 0;
    for (const L of N.links) {
      const sd = this.poleSide(L); if (!sd || L.inner || L.soil || L.len < 14) continue; const cnt = Math.max(1, Math.round(L.len / 31)); let prev = null;
      for (let k = 0; k <= cnt; k++) {
        let ok = null; for (const ds of [0, 2.5, -2.5, 5, -5]) { const s = Math.min(L.len - 4, Math.max(4, (L.len * k) / cnt + ds)), p = N.at(L, s); if (p.up) continue; let o = p.hw + EDGE + 0.75, x, z, q = 0; c.levelY = p.y; for (; q < 3; q++, o += 0.3) { x = p.x + p.nx * sd * o; z = p.z + p.nz * sd * o; if (c.query(x, z).d >= 0.65 && !this.inFill(x, z)) break; } if (q > 2 || (this.look(x, z) & 9)) continue; ok = { x, z, p, y: this.gnd(x, z), rx: -p.nx * sd, rz: -p.nz * sd }; break; }
        if (!ok) { prev = null; continue; } if (prev && Math.hypot(ok.x - prev.x, ok.z - prev.z) < 12) continue;
        const { x, z, y, rx, rz } = ok, g = this.C.at('tree', x, z), tx = -rz, tz = rx; g.rgb(0x86847e); g.cyl(x, y, z, 0.17, 0.11, 10.6, 6); g.rgb(0x6c6e70); for (const h of [10, 9.2]) g.beam(x - rx * 0.9, y + h, z - rz * 0.9, x + rx * 0.9, y + h, z + rz * 0.9, 0.09); g.rgb(0xd8b020); g.cyl(x, y + 0.5, z, 0.175, 0.172, 1.1, 6); n++; this.posts.push([x, z, y, 'pole']);
        if (hash(x, z) < 0.45) { g.rgb(0x9a9ea0); g.cyl(x + tx * 0.42, y + 7.3, z + tz * 0.42, 0.3, 0.3, 0.95, 7, true); } if (hash(z, x) < 0.35) { const G = this.C.at('two', x, z); G.rgb(0xe8e4d8); G.quad(x + rx * 0.2 - tx * 0.18, y + 2.2, z + rz * 0.2 - tz * 0.18, x + rx * 0.2 + tx * 0.18, y + 2.2, z + rz * 0.2 + tz * 0.18, x + rx * 0.2 + tx * 0.18, y + 3.4, z + rz * 0.2 + tz * 0.18, x + rx * 0.2 - tx * 0.18, y + 3.4, z + rz * 0.2 - tz * 0.18, rx, 0, rz); }
        const e = this.C.at('glow', x, z); e.rgb(0xf4f8ff); g.rgb(0x8a8e90); g.beam(x, y + 5.1, z, x + rx * 1, y + 5.3, z + rz * 1, 0.05); e.box(x + rx * 1.05, y + 5.2, z + rz * 1.05, 0.18, 0.08, 0.55, Math.atan2(rx, rz)); this.haloAt(x + rx * 1.05, y + 5.1, z + rz * 1.05, 0xf4f8ff, 0.42); this.lampN++; this.pool(x + rx * 2.6, z + rz * 2.6, tx, tz, 17, 10, 0xf0f4ff, 0.24); this.mark(x, z, 8);
        const cur = { x, z, y, rx, rz }; if (prev && Math.hypot(x - prev.x, z - prev.z) < 48) { const A = W(x, z); for (const [o, h, sag] of [[-0.8, 10.15, 0.5], [0, 10.15, 0.55], [0.8, 10.15, 0.5], [-0.6, 9.35, 0.6], [0.6, 9.35, 0.6], [0.1, 6.6, 0.75], [0.15, 6.2, 0.9]]) { let q = null; for (let t = 0; t <= 5; t++) { const f = t / 5, px = prev.x + prev.rx * o + (x + rx * o - prev.x - prev.rx * o) * f, pz = prev.z + prev.rz * o + (z + rz * o - prev.z - prev.rz * o) * f, py = prev.y + (y - prev.y) * f + h - sag * 4 * f * (1 - f); if (q) A.push(...q, px, py, pz); q = [px, py, pz]; } } }
        prev = cur;
        // 家への引き込み線
        if (k % 2 === 0) for (const [dx, dz] of [[-rx * 6 + tx * 4, -rz * 6 + tz * 4], [rx * (2 * ok.p.hw + 5) + tx * 3, rz * (2 * ok.p.hw + 5) + tz * 3]]) if (this.look(x + dx, z + dz) & 1) W(x, z).push(x, y + 6.6, z, x + dx, y + 5.6, z + dz);
      }
    }
    this.poleCount = n;
  }

  bush(x, z, y) { if (this.onAny(x, z, 1.4, null)) return; const g = this.C.at('leaf', x, z); g.rgb(0x7aa058, 0.8 + 0.3 * hash(x, z)); const q = 0.7 + 0.35 * hash(z, x); g.blob(x, y + 0.35, z, q, 0.6, q, 1.05, 0.8, 8, 4, 0.18, 1); g.blob(x + q, y + 0.25, z + 0.3, q * 0.7, 0.45, q * 0.7, 1, 0.75, 7, 4, 0.18, 1); }
  // 交差点の中の植え込みの島：描いた縁石の線の内側（縁石の幅を残す）を芝にし、低い株と、写真で枝の見える所の木を置く
  greenIsland(cx, cz, R, trees, bushes) {
    const g = this.C.at('hedge', cx, cz), N = 40, U = 0.4, E = [], KB = []; let y0 = 0; for (const { V } of [...this.runs, ...this.arcs]) for (let i = 1; i < V.length; i++) { const a = V[i - 1], b = V[i]; if (Math.hypot(a.x - cx, a.z - cz) < R && Math.hypot(b.x - cx, b.z - cz) < R) KB.push([a.x - cx, a.z - cz, b.x - a.x, b.z - a.z]); }
    for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2, X = Math.cos(a), Z = Math.sin(a); let r = R; for (const [x, z, u, v] of KB) { const D = X * v - Z * u; if (Math.abs(D) < 1e-6) continue; const t = (x * v - z * u) / D, s = (x * Z - z * X) / D; if (t > 0 && s > -0.02 && s < 1.02 && t < r) r = t; } r = Math.max(0.5, r - 0.24); const x = cx + X * r, z = cz + Z * r; E.push([x, this.gnd(x, z) + 0.19, z]); y0 += E[k][1] / N; }
    g.rgb(0x7a9a56, 0.8); g.need(1 + N * 2, N * 9); const c = g.v(cx, y0 + 0.16, cz, 0, 1, 0, cx * U, cz * U); // まん中を少し盛る
    for (const [f, h] of [[0.7, 0.1], [1, 0]]) for (const [x, y, z] of E) { const X = cx + (x - cx) * f, Z = cz + (z - cz) * f; g.v(X, y + (y0 - y) * (1 - f) + h, Z, 0, 1, 0, X * U, Z * U); }
    for (let k = 0; k < N; k++) { const l = (k + 1) % N, a = c + 1 + k, b = c + 1 + l; g.i3(c, b, a); g.i3(a, b, a + N); g.i3(b, b + N, a + N); }
    for (const [x, z] of bushes) this.bush(x, z, y0 + 0.05); for (const [x, z, h] of trees) this.tree(x, z, h, y0 + 0.1);
  }
  // 車道に囲まれた細い地面（四角 x0〜x1・z0〜z1 の中で、走れる範囲の外）を、低い植え込みで埋める：0.5m ごとの行で、車道の縁から縁まで
  greenWedge(x0, z0, x1, z1) {
    const g = this.C.at('hedge', (x0 + x1) / 2, (z0 + z1) / 2), c = this.corridor, U = 0.4, D = (x, z) => { c.levelY = this.gnd(x, z); return c.query(x, z).d; }; let last = null; g.rgb(0x7a9a56, 0.8);
    for (let z = z0; z <= z1 + 1e-6; z += 0.5) { let a = null, b = null; for (let x = x0; x <= x1; x += 0.3) if (D(x, z) > 0.04) { a ??= x; b = x; } else if (a != null) break; if (a != null) { const cut = (p, q) => { for (let k = 0; k < 4; k++) { const m = (p + q) / 2; if (D(m, z) > 0.04) p = m; else q = m; } return p; }; a = cut(a, a - 0.3); b = cut(b, b + 0.3); } const R = a != null && b - a > 0.1 ? [a, b, z] : null; if (R && last) { const v = (x, q) => [x, this.gnd(x, q) + 0.15, q]; g.quad(...v(last[0], last[2]), ...v(last[1], last[2]), ...v(b, z), ...v(a, z), 0, 1, 0, last[0] * U, last[2] * U, b * U, z * U); } last = R; }
  }
  // 線路の敷地には木・駐車場などを置かない（64：線路）
  markRails(A) { for (const R of A) for (let i = 0; i < R.length - 1; i++) { const [ax, az] = R[i], [bx, bz] = R[i + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5) || 1; for (let q = 0; q <= n; q++) for (let a = -4; a <= 4; a += 2) for (let b = -4; b <= 4; b += 2) this.mark(ax + ((bx - ax) * q) / n + a, az + ((bz - az) * q) / n + b, 72); } }
  // 中央分離帯の植え込み（刈り込んだ低木。12m ごとに切れ目）
  medianHedge() {
    if (this.area === 'yokohama') return this.medianHedgeY();
    for (const P of this.medians || []) { let acc = 0; for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); acc += l; if (l < 0.05 || Math.floor(acc / 12) % 5 === 4) continue; const nx = -(b[1] - a[1]) / l * 0.27, nz = (b[0] - a[0]) / l * 0.27, ya = (a[2] ?? 0) + 0.18, yb = (b[2] ?? 0) + 0.18, h = 0.5 + 0.1 * hash(a[0], a[1]), g = this.C.at('hedge', a[0], a[1]); g.rgb(0x5a8a48); for (const s of [-1, 1]) g.quad(a[0] + nx * s, ya, a[1] + nz * s, b[0] + nx * s, yb, b[1] + nz * s, b[0] + nx * s * 0.8, yb + h, b[1] + nz * s * 0.8, a[0] + nx * s * 0.8, ya + h, a[1] + nz * s * 0.8, nx * s * 3.6, 0.2, nz * s * 3.6, acc * 0.85, 0, (acc + l) * 0.85, 0.5); g.rgb(0x84b45c, 0.85 + 0.3 * hash(a[1], a[0])); g.quad(a[0] - nx * 0.8, ya + h, a[1] - nz * 0.8, a[0] + nx * 0.8, ya + h, a[1] + nz * 0.8, b[0] + nx * 0.8, yb + h, b[1] + nz * 0.8, b[0] - nx * 0.8, yb + h, b[1] - nz * 0.8, 0, 1, 0, 0, acc * 0.85, 0.4, (acc + l) * 0.85); } }
  }

  // 南横浜：両側に明るい縁石、間に土と低い植え込み。株ごとに高さ・幅・色を変え、上に葉の房をのせる（一色の緑の帯にしない）
  medianHedgeY() {
    this.medR = []; for (const P of this.medY || []) { for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue; const put = () => { const tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, X = -tz, Z = tx, ya = a[2] ?? 0, yb = b[2] ?? 0, k = this.C.at('two', a[0], a[1]), H = this.C.at('hedge', a[0], a[1]), L = this.C.at('leaf', a[0], a[1]), m0 = [k.m, H.m, L.m], at = (s, o, h) => [a[0] + tx * s + X * o, ya + ((yb - ya) * s) / l + h, a[1] + tz * s + Z * o];
      for (const s of [-1, 1]) { k.rgb(0xb8b8b2, 0.9); k.quad(...at(0, s * 0.36, 0), ...at(l, s * 0.36, 0), ...at(l, s * 0.36, 0.22), ...at(0, s * 0.36, 0.22), X * s, 0, Z * s); k.quad(...at(0, s * 0.36, 0.22), ...at(l, s * 0.36, 0.22), ...at(l, s * 0.22, 0.22), ...at(0, s * 0.22, 0.22), 0, 1, 0); } k.rgb(0x4a4034); k.quad(...at(0, -0.22, 0.2), ...at(l, -0.22, 0.2), ...at(l, 0.22, 0.2), ...at(0, 0.22, 0.2), 0, 1, 0);
      const n = Math.max(1, Math.round(l / 1.15)), d = l / n; for (let q = 0; q < n; q++) { const s = q * d, r = hash(a[0] + s, a[1]), r2 = hash(a[1] - s, a[0] * 1.3), w = 0.2 + 0.06 * r, h = 0.52 + 0.24 * r2, col = [0x4e7a3c, 0x5f8a44, 0x466e42, 0x6c8e46][Math.floor(r * 3.99)], s0 = s + 0.03, s1 = s + d - 0.03;
        H.rgb(col, 0.95); for (const e of [-1, 1]) H.quad(...at(s0, e * w, 0.2), ...at(s1, e * w, 0.2), ...at(s1, e * w * 0.8, h), ...at(s0, e * w * 0.8, h), X * e, 0.25, Z * e, 0, 0, 0.8, 0.45); H.rgb(col, 1.25); H.quad(...at(s0, -w * 0.8, h), ...at(s0, w * 0.8, h), ...at(s1, w * 0.8, h), ...at(s1, -w * 0.8, h), 0, 1, 0, r, r2, r + 0.4, r2 + 0.8); H.rgb(col, 0.55); H.quad(...at(s0, -w, 0.2), ...at(s0, w, 0.2), ...at(s0, w * 0.8, h), ...at(s0, -w * 0.8, h), -tx, 0, -tz, 0, 0, 0.3, 0.4);
        L.rgb(col, 1.15); const u = r * 0.5, o = (r2 - 0.5) * 0.12; L.quad(...at(s, o, h - 0.16), ...at(s + d, -o, h - 0.16), ...at(s + d, -o, h + 0.16), ...at(s, o, h + 0.16), X, 0.6, Z, u, u, u + 0.7, u + 0.24); } [k, H, L].forEach((g, j) => this.medR.push([g, m0[j], g.m, P, i])); }; if (this.stream) this.later(a[0], a[1], put); else put(); } } // 仕上げは近い区画から
  }
  // コースを走る間だけ、コースの範囲にかかる分離帯を外す（コースの走行範囲には分離帯の当たりが無い）。on(x, z)：コースの上か。null で戻す
  medianCourse(on) {
    const M = this.medOff = new Map(); if (on) for (const P of this.medY || []) { const F = P.map((p, i) => { const q = P[Math.min(i + 1, P.length - 1)]; return on(p[0], p[1]) || on((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) || on(q[0], q[1]); }); for (let i = 0, last = -1, s = 0; i < F.length; i++) { if (F[i]) { if (last >= 0 && i - last > 1 && s < 12) F.fill(true, last, i); last = i; s = 0; } else if (i) s += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); } M.set(P, F); } // 間に残る 12m より短い切れ端も外す
    for (const r of this.medR || []) this.medianShow(r);
  }
  medianShow(r) {
    const [g, a, b, P, i] = r, X = g.o?.geometry.index; if (!X) return; const off = !!this.medOff?.get(P)?.[i]; if (off === !!r.save) return;
    if (off) { r.save = X.array.slice(a, b); X.array.fill(X.array[a], a, b); } else { X.array.set(r.save, a); r.save = null; } X.needsUpdate = true;
  }

  // ---- 木（幹・枝と葉の塊。葉はすき間のある絵）。形：丸い木・ほうき形（けやき）・縦長・とがった木・銀杏 ----
  tree(x, z, h, y, kind = 'leaf') {
    const C = this.C, g = C.at('tree', x, z), L = C.at('leaf', x, z), F = C.at('leafF', x, z), a = hash(x, z), b = hash(z, x * 1.3), t = b * 6.28, gk = kind === 'ginkgo' || kind === 'ginkgoG', f0 = gk ? 4 : kind === 'cone' ? 3 : kind === 'street' ? (a < 0.6 ? 1 : 2) : a < 0.42 ? 0 : a < 0.68 ? 1 : a < 0.88 ? 2 : 3;
    if (this.onAny(x, z, 0.7, null) || this.inFill(x, z)) return; (this.putLog || (this.putLog = [])).push(['tree', x, z]); let form = f0; { // 葉が走れる範囲の上（4m より低い所。跨線橋では橋の面のあたり）に出ないよう、細い形・小さい木にかえる
      const fits = (f, q) => { const [r, lo] = [[0.4, 0.4], [0.38, 0.53], [0.26, 0.33], [0.21, 0.17], [0.19, 0.25]][f]; if (q * lo <= 4) return !this.onAny(x, z, q * r, null); for (let u = Math.max(4.5, q * lo - 1); u < q; u += 1.5) if (this.onAny(x, z, q * r + 0.3, y + u)) return false; return true; }; if (!fits(form, h)) { if (!gk && fits(2, h)) form = 2; else if (fits(gk ? 4 : 2, h * 0.78)) { form = gk ? 4 : 2; h *= 0.78; } else return; } }
    const c = kind === 'sakura' ? 0xd4a4ae : kind === 'ginkgoG' ? [0xa8b440, 0xb8b83c, 0x98aa44][Math.floor(b * 3)] : gk ? [0xf0bc30, 0xe0a828, 0xd8c04a][Math.floor(b * 3)] : form === 3 ? 0x4c7a58 : [0x6e9c4c, 0x86a452, 0x5c9058, 0x98a850][Math.floor(b * 3.99)], k = 0.82 + a * 0.3, B = (dx, dy, dz, rx, ry, lo = 1.12, hi = 0.78, seg = 8, rows = 4) => L.blob(x + dx, y + dy, z + dz, rx, ry, rx, lo, hi, seg, rows, gk ? 0.11 : 0.18, 1), R = (q, r) => [Math.cos(t + q) * r, Math.sin(t + q) * r];
    g.rgb(gk ? 0x7a6a58 : 0x64523f); L.rgb(c, k); F.rgb(c, k * 0.62);
    if (kind === 'bare') { g.rgb(0x6e5e4c); g.cyl(x, y - 0.3, z, 0.17, 0.07, h * 0.6, 5); for (let q = 0; q < 6; q++) { const [X, Z] = R(q * 1.05, h * (0.14 + 0.07 * (q & 1))); g.beam(x, y + h * (0.3 + 0.05 * q), z, x + X, y + h * (0.62 + 0.06 * q), z + Z, 0.06); } B(0, h * 0.72, 0, h * 0.2, h * 0.16, 0.7, 0.6, 6, 3); return; } // 冬枯れの木（写真で葉の無い物）
    if (kind === 'grove') { g.cyl(x, y - 0.3, z, 0.18, 0.1, h * 0.5, 4); const [X, Z] = R(0, h * 0.13); B(X, h * 0.56, Z, h * 0.24, h * 0.2, 1.1, 0.8, 6, 3); B(-X, h * 0.76, -Z, h * 0.22, h * 0.18, 1.05, 0.75, 6, 3); return; } // 林の中の木（簡単な形）
    if (form === 4) { g.cyl(x, y - 0.3, z, 0.17, 0.05, h * 0.86, 5); for (const [f, r, q] of [[0.38, 0.135, 0], [0.47, 0.15, 2.1], [0.58, 0.14, 4.2], [0.7, 0.11, 1], [0.82, 0.075, 3], [0.92, 0.04, 5]]) { const [X, Z] = R(q, h * r * 0.28); B(X, h * f, Z, h * r, h * 0.125, 1.12, 0.92, f > 0.75 ? 6 : 8, 4); } F.blob(x, y + h * 0.6, z, h * 0.15, h * 0.38, h * 0.15, 1.1, 0.8, 6, 4); return; }
    if (form === 3) { g.cyl(x, y - 0.3, z, 0.16, 0.05, h * 0.7, 5); for (const [f, r] of [[0.3, 0.19], [0.5, 0.155], [0.68, 0.115], [0.86, 0.065]]) B(0, h * f, 0, h * r, h * 0.13, 0.8, 1.15, 7, 4); F.blob(x, y + h * 0.52, z, h * 0.16, h * 0.42, h * 0.16, 1, 0.7, 6, 4); return; }
    if (form === 1) { g.cyl(x, y - 0.3, z, 0.19, 0.12, h * 0.38 + 0.3, 5); for (let q = 0; q < 4; q++) { const [X, Z] = R(q * 1.57, h * 0.17); g.beam(x, y + h * 0.34, z, x + X, y + h * 0.68, z + Z, 0.09); B(X * 1.15, h * (0.66 + 0.05 * (q & 1)), Z * 1.15, h * 0.155, h * 0.13); } B(0, h * 0.84, 0, h * 0.19, h * 0.13, 1, 0.75); F.blob(x, y + h * 0.72, z, h * 0.28, h * 0.22, h * 0.28, 1.1, 0.75, 7, 4); return; }
    if (form === 2) { g.cyl(x, y - 0.3, z, 0.15, 0.08, h * 0.6, 5); const [X, Z] = R(0, h * 0.06); B(X, h * 0.48, Z, h * 0.17, h * 0.15); B(-X, h * 0.66, -Z, h * 0.18, h * 0.16); B(X * 0.6, h * 0.84, Z * 0.6, h * 0.12, h * 0.13, 1, 0.75, 7, 4); F.blob(x, y + h * 0.65, z, h * 0.18, h * 0.33, h * 0.18, 1.1, 0.75, 6, 4); return; }
    g.cyl(x, y - 0.3, z, 0.22, 0.12, h * 0.46 + 0.3, 5); for (let q = 0; q < 3; q++) { const [X, Z] = R(q * 2.1, h * 0.16); g.beam(x, y + h * 0.36, z, x + X * 0.8, y + h * 0.56, z + Z * 0.8, 0.11); B(X, h * (0.55 + 0.06 * q), Z, h * 0.18, h * 0.145); } B(0, h * 0.8, 0, h * 0.19, h * 0.14, 1, 0.72); F.blob(x, y + h * 0.66, z, h * 0.29, h * 0.27, h * 0.29, 1.1, 0.7, 7, 4);
  }
  // 並木：広い道の歩道に。日本大通りは銀杏、山下公園通りも銀杏
  streetTrees() {
    this.medianHedge();
    this.tick('trees'); const N = this.net, c = this.corridor;
    for (const L of N.links) {
      if (L.inner || L.anyUp) continue; const id = districtOf(this.area, L.mx, L.mz)?.id, gk = id === 'nihonodori' || id === 'yamashita', ok = gk ? L.hw > 3.4 : ['office', 'waterfront', 'historic', 'station'].includes(L.style) ? L.hw > 5 : L.hw > 6.6 && L.style !== 'port'; if (!ok) continue;
      const st = gk ? 11 : 16, d = L.dir, a = Math.min(L.phase, L.phase + d * L.len), b = Math.max(L.phase, L.phase + d * L.len);
      for (let k = Math.ceil(a / st); k * st <= b; k++) for (const sd of [-1, 1]) { const s = (k * st + 5 - L.phase) * d; if (s < 6 || s > L.len - 6) continue; const p = N.at(L, s), w = p.bits & (sd < 0 ? 1 : 2), o = p.hw + EDGE + (w && p.wk > 2 ? 1.5 : 1.7), x = p.x + p.nx * sd * o, z = p.z + p.nz * sd * o; c.levelY = p.y; if (c.query(x, z).d < 0.9 || (this.look(x, z) & 9) || (this.look(x + p.nx * sd * 1.6, z + p.nz * sd * 1.6) & 1)) continue; this.tree(x, z, gk ? 7.4 + hash(x, z) * 2 : 5.4 + hash(x, z) * 1.5, this.gnd(x, z), gk ? 'ginkgo' : 'street'); this.mark(x, z, 8); }
    }
  }

  // ---- 駐車車両（道路の外だけ：空き地の駐車場・家の前）。当たり判定はない ----
  // 駐車車両：実在の駐車場のデータが入るまで置かない（空いている所に作った車を並べない）
  car(x, z, rot, y, t) { if (!this.realParking) return; for (const q of [-2.2, 0, 2.2]) if (this.onAny(x + Math.sin(rot) * q, z + Math.cos(rot) * q, 1.4, null)) return; (this.putLog || (this.putLog = [])).push(['car', x, z]);
    const g = this.C.at('car', x, z), k = Math.floor(t * 3), col = [0xe8e8e6, 0xd0d2d4, 0x1a1c20, 0x8a8e94, 0xf0f0ee, 0x24345a, 0x7a1a1c, 0x4a5a52, 0xb8b0a0][Math.floor(hash(t, 3) * 9)], [LL, W, H, cab0, cab1, hood] = [[4.4, 1.7, 1.44, -1.75, 0.85, 0.86], [3.4, 1.47, 1.72, -1.62, 1.02, 0.95], [4.7, 1.7, 1.86, -2.2, 1.35, 1.0]][k];
    const c = Math.cos(rot), s = Math.sin(rot), P = (a, h, b) => [x + a * c + b * s, y + h, z - a * s + b * c], q = (A, B, C2, D, n) => { const nx = n[0] * c + n[2] * s, nz = -n[0] * s + n[2] * c; g.quad(...A, ...B, ...C2, ...D, nx, n[1], nz); };
    const w = W / 2, l = LL / 2, b0 = 0.28, tw = w * 0.82; g.rgb(col);
    for (const sd of [-1, 1]) q(P(sd * w, b0, -l), P(sd * w, b0, l), P(sd * w, hood, l - 0.08), P(sd * w, hood, -l + 0.05), [sd, 0, 0]);
    q(P(-w, b0, l), P(w, b0, l), P(w, hood * 0.86, l), P(-w, hood * 0.86, l), [0, 0, 1]); q(P(-w, b0, -l), P(w, b0, -l), P(w, hood, -l + 0.05), P(-w, hood, -l + 0.05), [0, 0, -1]); q(P(-w, hood * 0.86, l), P(w, hood * 0.86, l), P(w, hood, cab1), P(-w, hood, cab1), [0, 1, 0.1]); q(P(-w, hood, -l + 0.05), P(w, hood, -l + 0.05), P(w, hood, cab0), P(-w, hood, cab0), [0, 1, 0]);
    const f1 = cab1 - 0.62, r1 = cab0 + 0.35; q(P(-tw, H, r1), P(tw, H, r1), P(tw, H, f1), P(-tw, H, f1), [0, 1, 0]); g.rgb(0x0c1014); q(P(-w, hood, cab1), P(w, hood, cab1), P(tw, H, f1), P(-tw, H, f1), [0, 0.5, 0.8]); q(P(-w, hood, cab0), P(w, hood, cab0), P(tw, H, r1), P(-tw, H, r1), [0, 0.4, -0.9]); for (const sd of [-1, 1]) q(P(sd * w, hood, cab0), P(sd * w, hood, cab1), P(sd * tw, H, f1), P(sd * tw, H, r1), [sd, 0.3, 0]);
    g.rgb(0x101012); for (const sd of [-1, 1]) for (const a of [-l * 0.62, l * 0.62]) { for (const [R, o, col2] of [[0.34, 0.012, 0x101012], [0.19, 0.02, 0x8c9094]]) { g.rgb(col2); const V = (i) => P(sd * (w + o), 0.33 + Math.sin(i * 0.7854 + 0.39) * R, a + Math.cos(i * 0.7854 + 0.39) * R); for (const [i, j, m, n] of [[0, 1, 2, 3], [0, 3, 4, 7], [4, 5, 6, 7]]) q(V(i), V(j), V(m), V(n), [sd, 0, 0]); } } g.rgb(0x101012); q(P(-w * 0.9, 0.12, l - 0.02), P(w * 0.9, 0.12, l - 0.02), P(w * 0.9, b0, l), P(-w * 0.9, b0, l), [0, 0, 1]); q(P(-w * 0.9, 0.12, -l + 0.02), P(w * 0.9, 0.12, -l + 0.02), P(w * 0.9, b0, -l), P(-w * 0.9, b0, -l), [0, 0, -1]);
    for (const sd of [-1, 1]) { g.rgb(0xd8dce0); q(P(sd * w * 0.95, 0.56, l + 0.01), P(sd * w * 0.55, 0.56, l + 0.01), P(sd * w * 0.55, 0.7, l + 0.01), P(sd * w * 0.95, 0.7, l + 0.01), [0, 0, 1]); g.rgb(0x9a1414); q(P(sd * w * 0.95, 0.6, -l - 0.005), P(sd * w * 0.62, 0.6, -l - 0.005), P(sd * w * 0.62, 0.78, -l + 0.02), P(sd * w * 0.95, 0.78, -l + 0.02), [0, 0, -1]); }
    this.carN = (this.carN || 0) + 1; this.mark(x, z, 8);
  }
  // 道に面した空き地をコインパーキングに（舗装・枠線・車・看板の灯り）。残りの空き地には植え込みや資材
  lots() {
    this.tick('lots'); const N = this.net; let n = 0;
    for (const L of N.links) {
      if (L.inner || L.anyUp || L.len < 24) continue; const dens = { china: 0.6, shopping: 0.6, station: 0.75, residential: 0.6, hill: 0.4, office: 0.6, historic: 0.6, waterfront: 0.45, factory: 0.7, port: 0.55 }[L.style] ?? 0.5;
      for (const sd of [-1, 1]) for (let s = 10; s < L.len - 10; s += 7) {
        const p = N.at(L, s), wk = p.bits & (sd < 0 ? 1 : 2) ? Math.max(1.2, Math.min(5, p.wk)) : 0, o = p.hw + EDGE + wk + 1.2; const X = p.nx * sd, Z = p.nz * sd, tx = p.nz, tz = -p.nx;
        const f = (a, d) => [p.x + tx * a + X * (o + d), p.z + tz * a + Z * (o + d)]; let W = 0; // 横幅（道に沿う）を広げる。奥行き 6m＋通路
        const ok = (a0, a1, D) => { for (let a = a0; a <= a1; a += 2) for (let d = 0; d <= D; d += 2) { const [x, z] = f(a, d); if ((this.look(x, z) & 11) || (this.wet && this.wet(x, z)) || this.onAny(x, z, 1, null)) return false; } return true; };
        if (hash(p.x, p.z) > dens || !ok(-4, 4, 6)) continue; W = 4; while (W < 11 && s + W < L.len - 6 && s - W > 6 && ok(-W - 2, W + 2, 6)) W += 2; const D = ok(-W, W, 13) ? 13 : 6.5;
        // 舗装
        const g = this.C.at('road', p.x, p.z), nn = Math.max(1, Math.round(W / 3)); g.rgb(0xd0cec8); const yy = (x, z) => this.gnd(x, z) + 0.03; for (let i = -nn; i < nn; i++) for (const [d0, d1] of D > 7 ? [[-1, 6], [6, 13.5]] : [[-1, 6.8]]) { const a = f((i / nn) * W, d0), b = f(((i + 1) / nn) * W, d0), c = f(((i + 1) / nn) * W, d1), e = f((i / nn) * W, d1); g.quad(a[0], yy(...a), a[1], b[0], yy(...b), b[1], c[0], yy(...c), c[1], e[0], yy(...e), e[1], 0, 1, 0, a[0] / 9.5, a[1] / 9.5, c[0] / 9.5, c[1] / 9.5); }
        const pa = this.C.at('paint', p.x, p.z); pa.rgb(0xc8c6be); const row = D > 7 ? 8 : 1.3, m = Math.floor((2 * W) / 2.6), back = D > 7 ? 13 : 6.4;
        for (let i = 0; i <= m; i++) { const a = -W + 0.1 + i * 2.6 - (0.05), u = f(a - 0.05, row), v = f(a + 0.05, row), w = f(a + 0.05, back), q = f(a - 0.05, back); pa.quad(u[0], yy(...u) + 0.02, u[1], v[0], yy(...v) + 0.02, v[1], w[0], yy(...w) + 0.02, w[1], q[0], yy(...q) + 0.02, q[1], 0, 1, 0); if (i < m && hash(p.x + i, p.z) < 0.62) { const c = f(a + 1.3, (row + back) / 2 + 0.1); this.car(c[0], c[1], Math.atan2(-X, -Z) + (hash(i, p.x) < 0.3 ? Math.PI : 0), yy(...c), hash(p.x * 1.7 + i, p.z)); } }
        for (let a = -W; a <= W; a += 2) for (let d = -1; d <= D; d += 2) this.mark(...f(a, d), 136); // 128：駐車場（柵・塀をあける）
        this.lotFit(f, W, D, X, Z, tx, tz, yy, row, back, m, hash(p.x, p.z * 1.7), L.style);
        if (this.onLot) this.onLot(f(-W + 0.6, 0.4), Math.atan2(-X, -Z), [-X, -Z], p); const l = f(W - 0.8, D * 0.6); this.pool(...f(0, D * 0.55), tx, tz, 2 * W + 6, D + 7, 0xe8f0ff, 0.2); if (n % 2 === 0) this.lampAt('small', l[0], l[1], X, Z); n++; s += W;
      }
    }
    this.lotN = n;
  }
  // 駐車場の付属品：車止め・奥の金網・料金の看板（時間貸し）か「月極駐車場」の板
  lotFit(f, W, D, X, Z, tx, tz, yy, row, back, m, k, st) {
    const p = f(0, D), g = this.C.at('prop', ...p), rot = Math.atan2(X, Z); g.rgb(0xc8c8c4); for (let i = 0; i < m; i++) for (const o of [0.75, 1.85]) { const q = f(-W + 0.1 + i * 2.6 + o, back - 0.6); g.box(q[0], yy(...q), q[1], 0.62, 0.12, 0.16, rot); }
    { const N = this.C.at('net', ...p), G = this.C.at('two', ...p), n = Math.ceil(W); for (let i = 0; i < n; i++) { const a = f(-W + (2 * W * i) / n, D + 0.1), b = f(-W + (2 * W * (i + 1)) / n, D + 0.1), ya = yy(...a), yb = yy(...b); if (this.look(...a) & 1 || this.look(...b) & 1) continue; N.rgb(0x8c9a92); N.quad(a[0], ya, a[1], b[0], yb, b[1], b[0], yb + 1.3, b[1], a[0], ya + 1.3, a[1], -X, 0.2, -Z, 0, 0, (2 * W) / n, 1.3); G.rgb(0x9aa8a0); G.cyl(a[0], ya, a[1], 0.035, 0.035, 1.35, 4); G.quad(a[0], ya + 1.28, a[1], b[0], yb + 1.28, b[1], b[0], yb + 1.34, b[1], a[0], ya + 1.34, a[1], -X, 0.2, -Z); } }
    const s = f(W - 0.5, 0.2), y = yy(...s), S = this.C.at('shop', ...s), q = k < 0.45, w = q ? 2.5 : 0.95, h = q ? 0.94 : 2.4, yb = q ? 1.1 : 1.6, u = q ? boardUV(PARK_BOARD) : vsignUV(this.shops.P); g.rgb(0x7c8286); for (const o of q ? [-1.1, 1.1] : [0]) g.box(s[0] + tx * o * 0.98, y - 0.2, s[1] + tz * o * 0.98, 0.1, yb + (q ? h : 0.2) + 0.2, 0.1, rot); S.rgb(0xffffff, q ? 0.42 : 0.8);
    const dx = q ? tx : X, dz = q ? tz : Z, nx = q ? -X : tx, nz = q ? -Z : tz; for (const sg of [1, -1]) { const ex = dx * sg * (q ? -1 : 1), ez = dz * sg * (q ? -1 : 1), ox = nx * sg * 0.07, oz = nz * sg * 0.07, rx = nz * sg, rz = -nx * sg; void ex; void ez; S.quad(s[0] - rx * w / 2 + ox, y + yb, s[1] - rz * w / 2 + oz, s[0] + rx * w / 2 + ox, y + yb, s[1] + rz * w / 2 + oz, s[0] + rx * w / 2 + ox, y + yb + h, s[1] + rz * w / 2 + oz, s[0] - rx * w / 2 + ox, y + yb + h, s[1] - rz * w / 2 + oz, nx * sg, 0, nz * sg, ...u); }
    void st;
  }
  // 道ばたの地面：空いている所に舗装・砂利・草地・コンクリートの帯を敷く（土のままにしない）
  covers() {
    this.tick('covers'); const N = this.net, C = this.C, T = { pave: ['walk', 0xd8d4ca, 0.5], conc: ['cover', 0xe8e6e0, 0.07], grav: ['cover', 0xf4ecd8, 0.16], grass: ['cover', 0x8cae62, 0.14], asph: ['road', 0xb8b6b2, 1 / 9.5] };
    const K = { residential: ['conc', 'grav', 'grass', 'conc', 'asph'], hill: ['grass', 'grav', 'grass', 'conc'], shopping: ['pave', 'asph', 'pave', 'conc'], china: ['pave', 'asph', 'pave'], station: ['pave', 'asph', 'conc'], office: ['pave', 'pave', 'grass'], historic: ['pave', 'pave', 'asph'], waterfront: ['pave', 'grass', 'pave'], factory: ['conc', 'asph', 'grav'], port: ['asph', 'conc', 'asph'] };
    for (const L of N.links) {
      if (L.inner || L.anyUp) continue; const S = K[L.style] || K.residential;
      for (const sd of [-1, 1]) { let pv = null; const n = Math.max(1, Math.round(L.len / 5));
        for (let i = 0; i <= n; i++) {
          const p = N.at(L, (L.len * i) / n), wk = p.bits & (sd < 0 ? 1 : 2) ? Math.max(1.2, Math.min(5, p.wk)) : 0, o = p.hw + EDGE + wk + 0.15, X = p.nx * sd, Z = p.nz * sd; let D = 0; while (D < 18) { const x = p.x + X * (o + D + 1.5), z = p.z + Z * (o + D + 1.5), v = this.look(x, z); if (v & 77 || (D > 1 && v & 18) || (this.wet && this.wet(x, z)) || this.onAny(x, z, D ? 1 : 0.2, null)) break; D += 2; }
          const k = Math.floor((L.phase + L.dir * L.len * i / n) / 26), cur = { p, o, X, Z, D: D ? D + 0.6 : 0, k: S[Math.floor(hash(L.id * 1.3 + sd, k) * S.length)], s: L.phase + L.dir * (L.len * i) / n };
          const m = 2, row = (q) => q.R || (q.R = [0, 1, 2].map((f) => { const e = q.o + (q.D * f) / m, x = q.p.x + q.X * e, z = q.p.z + q.Z * e; return [x, this.gnd(x, z) + 0.003 + ((L.id * 7) % 11) * 0.0016 + (sd > 0 ? 0.0008 : 0), z]; }));
          if (pv && Math.max(pv.D, cur.D) > 0.5) { const [kind, col, U] = T[pv.k], A = row(pv), B = row(cur); for (let j = 0; j < m; j++) { const a = A[j], b = B[j], c = B[j + 1], e = A[j + 1], g = C.at(kind, a[0], a[2]); g.rgb(col, 0.94 + 0.1 * hash(k, j)); g.need(4, 6); const q0 = g.n, up = (b[0] - a[0]) * (e[2] - a[2]) - (b[2] - a[2]) * (e[0] - a[0]); for (const v of [a, b, c, e]) g.v(v[0], v[1], v[2], 0, 1, 0, v[0] * U, v[2] * U); if (up < 0) { g.i3(q0, q0 + 1, q0 + 2); g.i3(q0, q0 + 2, q0 + 3); } else { g.i3(q0, q0 + 2, q0 + 1); g.i3(q0, q0 + 3, q0 + 2); } } }
          pv = cur;
        } }
    }
  }
  // 道から見える空き地を地区らしい物で埋める：ふ頭＝コンテナ・トレーラー、工場＝資材とトラック、海沿い・オフィス街＝芝生と木立、住宅街＝庭木と物置
  fill() {
    this.tick('fill'); const N = this.net, C = this.C, cols = [0xa03a2c, 0x2c5488, 0x3a7a4c, 0xb0843a, 0x74787a, 0x6e4474, 0x9c9c98]; let n = 0;
    for (const L of N.links) {
      if (L.inner || L.anyUp) continue; const st = L.style;
      for (const sd of [-1, 1]) for (let s = 6; s < L.len - 4; s += st === 'port' ? 14 : 9) for (const d of st === 'port' ? [9, 24, 40] : [5, 14, 24]) {
        const p = N.at(L, s), k = hash(p.x + d, p.z * sd), wk = p.bits & (sd < 0 ? 1 : 2) ? Math.max(1.2, Math.min(5, p.wk)) : 0, o = p.hw + EDGE + wk + d + (k - 0.5) * 3, x = p.x + p.nx * sd * o, z = p.z + p.nz * sd * o, rot = Math.atan2(p.nz, -p.nx);
        if (st === 'port') { if (k > 0.72 || !this.free(x, z, 6)) continue; const g = C.at('tree', x, z), m = k < 0.15 ? 1 : 1 + Math.floor(hash(z, x) * 3.4), y = this.gnd(x, z); for (let q = 0; q < 2; q++) for (let j = 0; j < m; j++) { if (q && hash(x, j) < 0.3) continue; const c = Math.floor(hash(x + j, z + q) * 7), ox = p.nx * sd * q * 2.6, oz = p.nz * sd * q * 2.6; g.rgb(cols[c], 0.9); g.box(x + ox, y + j * 2.6, z + oz, 2.44, 2.55, 12.1, rot); const R2 = C.at('two', x, z); R2.rgb(cols[c], 0.6); for (let e = -5; e <= 5; e += 2) for (const w of [-1.24, 1.24]) R2.box(x + ox + Math.cos(rot) * w + Math.sin(rot) * e, y + j * 2.6 + 0.2, z + oz - Math.sin(rot) * w + Math.cos(rot) * e, 0.05, 2.1, 0.8, rot); } for (let a = -6; a <= 6; a += 2) for (let b = -1; b <= 4; b += 2) this.mark(x + Math.sin(rot) * a + p.nx * sd * b, z + Math.cos(rot) * a + p.nz * sd * b, 8); n++; continue; }
        if (k > (st === 'factory' ? 0.42 : st === 'residential' || st === 'hill' || st === 'shopping' || st === 'china' ? 0.66 : 0.75) || !this.free(x, z, 2) || (st === 'factory' && this.onAny(x, z, 2.7, null)) || this.inFill(x, z)) continue; const y = this.gnd(x, z);
        if (st === 'factory') { if (k < 0.3) { const g = C.at('prop', x, z); g.rgb([0x7a6a50, 0x6a7074, 0x8a5a3a][Math.floor(k * 10)], 0.9); for (let q = 0; q < 3; q++) g.box(x, y + q * 0.5, z, 2.4 - q * 0.3, 0.42, 3.6, rot); } else if (k < 0.42) this.car(x, z, rot, y, 0.9); }
        else if ((st === 'residential' || st === 'hill') && k < 0.16) this.yard(x, z, rot, y, k * 6.2);
        else if (st === 'residential' || st === 'hill' || st === 'shopping' || st === 'china') { if (k < 0.5) this.tree(x, z, 3 + k * 6, y); else this.bush(x, z, y); }
        else if (k < 0.55) this.tree(x, z, 5.5 + k * 7, y); else this.bush(x, z, y);
        this.mark(x, z, 8); n++;
      }
    }
    this.fillN = n;
  }
  // 庭先の小物：畑のうね・物置・自転車・植木鉢
  yard(x, z, rot, y, k) {
    const g = this.C.at('prop', x, z), c = Math.cos(rot), s = Math.sin(rot), at = (a, b) => [x + a * c + b * s, z - a * s + b * c];
    if (k < 0.45 && this.free(x, z, 4)) { const H = this.C.at('hedge', x, z); for (let i = -3; i <= 3; i++) { const p = at(i * 1.05, 0), q = 0.5 + 0.5 * hash(i, x); g.rgb(0x6a5238); g.box(p[0], y - 0.05, p[1], 0.7, 0.2, 7, rot); H.rgb([0x7ab050, 0x5a9048, 0xa0b860][Math.floor(q * 2.99)]); H.box(p[0], y + 0.12, p[1], 0.42, 0.14 + 0.26 * q, 6.6, rot); } for (let a = -4; a <= 4; a += 2) for (let b = -4; b <= 4; b += 2) this.mark(...at(a, b), 8); return; }
    if (k < 0.8) { g.rgb(k < 0.62 ? 0xc8ccc4 : 0xb4b09c); g.box(x, y - 0.1, z, 2.2, 2.0, 1.5, rot); g.rgb(0x5a6468); g.box(x, y + 1.9, z, 2.4, 0.12, 1.75, rot); g.rgb(0x9aa09c); const p = at(0, 0.77); g.box(p[0], y + 0.1, p[1], 1.9, 1.65, 0.04, rot); g.rgb(0x6a7074); g.box(...[p[0], y + 0.1, p[1]], 0.05, 1.65, 0.07, rot); return; }
    for (let i = 0; i < 4; i++) { const p = at(i * 0.7 - 1, 0); g.rgb(0x9a5a3c); g.cyl(p[0], y, p[1], 0.18, 0.24, 0.35, 6, true); const L = this.C.at('leaf', x, z); L.rgb(i % 2 ? 0x86b058 : 0xd87a8a); L.blob(p[0], y + 0.55, p[1], 0.32, 0.34, 0.32, 1, 0.8, 6, 3, 0.15, 1); }
  }
  lampAt(type, x, z, rx, rz) { this.corridor.levelY = this.gnd(x, z); if (this.look(x, z) & 3 || this.within(x, z, 0.65) || this.inFill(x, z)) return; this.lamp(type, x, z, rx, rz, this.gnd(x, z)); }

  // ---- 少しずつ仕上げる（stream の街だけ）----
  // 区画ごとの仕上げ（木を作る・車道の上の点検・メッシュにする）は互いに関係しないので、読み込みでは後回しにして、
  // 最初の絵の前にカメラの近くだけ、残りは走りながら近い順に 1 コマ数 ms ずつ進める。flush() で全部を終わらせる（試験用）
  later(x, z, f) { const k = Math.floor(x / 300) * 65536 + Math.floor(z / 300), M = this.tiles || (this.tiles = new Map()); let T = M.get(k); if (!T) { M.set(k, (T = [])); T.x = x; T.z = z; T.at = 0; } T.push(f); }
  queue() {
    const Q = (this.wait = []); for (const T of this.tiles?.values() || []) for (const k of ['tree', 'leaf', 'leafF', 'prop', 'two', 'hedge']) this.C.at(k, T.x, T.z).tile = T;
    for (const g of this.C.map) { const s = this.C.kinds[g.kind].size || 300; g.rad = s * 0.7; if (s < 10 && g.m) { g.cx = g.pos[0]; g.cz = g.pos[2]; g.rad = 500; } g.at = 0; if (g.jobs) { if (g.tile) g.tile.unshift(...g.jobs); /* 区画の仕事はほかの種類と 1 つを共用 */ else { g.tile = g.jobs; g.tile.at = 0; } g.jobs = null; } Q.push(g); } // 地形は区画の番号が座標ではないので、頂点から
    this.tiles = null; this.pumped = 0; // 区画の仕事は Q の側が持つ。済んだ物から手放す
  }
  // 区画 1 つを end の時刻まで進める。終わったら true
  work(g, end) {
    const T = g.tile; if (T) { while (T.at < T.length) { T[T.at++](); if (performance.now() > end) return false; } g.tile = null; }
    if (g.todo) { this.late = true; for (; g.at < g.todo.length; ) { this.pool(...g.todo[g.at++]); if (performance.now() > end) break; } this.late = false; if (g.at < g.todo.length) return false; g.todo = null; }
    if (SWEEP.has(g.kind)) while (g.at < g.m) {
      if (g.cut == null) { const n = this.clear.sweep(g.pos, g.idx, g.m, g.at, g.at + 1200); if (n) this.swept[g.kind] = (this.swept[g.kind] || 0) + n; g.cut = g.at; g.end = Math.min(g.m, g.at + 1200); }
      if (this.surf && (g.kind === 'walk' || g.kind === 'prop')) while (g.cut < g.end) { this.trimmed = (this.trimmed || 0) + this.trim(g, g.cut, Math.min(g.end, g.cut + 30)); g.cut += 30; if (performance.now() > end) return false; } // 切り取りは重いので 10 枚ずつ（1 コマを止めない）
      g.cut = null; g.at += 1200; if (performance.now() > end) return false; }
    this.C.one(g); if (this.medOff?.size && this.medR && (g.kind === 'two' || g.kind === 'hedge' || g.kind === 'leaf')) for (const r of this.medR) if (r[0] === g) this.medianShow(r); return true;
  }
  // 南横浜だけ：となりの道の車道の上に、路面すれすれ（0.03〜0.35m）で重なる歩道・縁石を切り取る。三角形を車道にかかる所だけ細かく割って、かかる分を捨てる。this.surf(x, z, y)＝車輪が乗る路面の高さ
  // 路面の高さの 1m 格子の近い値（間はまっすぐ）。はっきり下・上の点は、これだけで決める
  near1(x, z) {
    const M = (this.lat ||= new Map()), a = Math.floor(x), b = Math.floor(z), k = (a >> 5) * 65536 + (b >> 5); let T = M.get(k); if (!T) M.set(k, (T = new Float32Array(1089).fill(NaN))); const i = (b & 31) * 33 + (a & 31), u = x - a, v = z - b;
    let p = T[i], q = T[i + 1], r = T[i + 33], s = T[i + 34]; if (p !== p) p = T[i] = this.gnd(a, b); if (q !== q) q = T[i + 1] = this.gnd(a + 1, b); if (r !== r) r = T[i + 33] = this.gnd(a, b + 1); if (s !== s) s = T[i + 34] = this.gnd(a + 1, b + 1); return (p * (1 - u) + q * u) * (1 - v) + (r * (1 - u) + s * u) * v;
  }
  onSurf(x, y, z) {
    const D = this.clear; if (!D.near(x, z)) return false; const L = D.fine[Math.floor((z - D.z0) / 8) * D.cw + Math.floor((x - D.x0) / 8)]; if (!L) return false; let on = false, low = false; // low：地面の高さの道・円は、どれも同じ高さなので 1 回だけ調べる
    let F = L.F; if (!F) { F = L.F = new Float64Array(L.length * 7); L.lo = L.every((s) => s.y == null); L.forEach((s, k) => { const dx = s.bx - s.ax, dz = s.bz - s.az, r = s.hw - 0.4; F.set([s.ax, s.az, dx, dz, dx * dx + dz * dz || 1, r < 0 ? -1 : r * r, s.y ?? NaN], k * 7); }); } // 値を 1 列に（オブジェクトをたどらない）
    let h1 = null; if (L.lo) { h1 = y - this.near1(x, z); if (h1 < 0 || h1 > 0.4) return false; } // 地面の高さの道だけのます目：高さが外れる点は、距離を見るまでもない
    for (let i = 0, e = F.length; i < e; i += 7) { const sy = F[i + 6], lo = sy !== sy; if (low && lo) continue; const dx = F[i + 2], dz = F[i + 3], px = x - F[i], pz = z - F[i + 1]; let t = (px * dx + pz * dz) / F[i + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px - dx * t, ez = pz - dz * t; if (ex * ex + ez * ez > F[i + 5]) continue; if (lo) { low = true; if (h1 === null) { const h = y - this.near1(x, z); if (h < 0 || h > 0.4) continue; } } const h = y - (lo ? this.gnd(x, z) : this.surf(x, z, sy)); if (h > 0.03 && h < 0.35) { on = true; break; } }
    if (!on) return false; const c = this.corridor;
    for (const i of c.ogrid.get((Math.floor(x / c.cell) * 73856093) ^ (Math.floor(z / c.cell) * 19349663)) || []) { const s = c.obs[i], dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0; if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.hw + 0.5) return false; } // 中央分離帯の縁石は残す
    return true;
  }
  trim(g, from, to) {
    const D = this.clear, near = (x0, z0, x1, z1) => { const W = D.cw, a = Math.max(0, Math.floor((x0 - D.x0) / 8)), b = Math.min(W - 1, Math.floor((x1 - D.x0) / 8)), c = Math.max(0, Math.floor((z0 - D.z0) / 8)), d = Math.min(Math.floor(D.nb.length / W) - 1, Math.floor((z1 - D.z0) / 8)); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) if (D.nb[j * W + i]) return true; return false; };
    const mid = (a, b) => { g.need(1, 0); const k = g.n++; for (const [A, w] of [[g.pos, 3], [g.uv, 2]]) for (let q = 0; q < w; q++) A[k * w + q] = (A[a * w + q] + A[b * w + q]) / 2; for (const A of [g.nor, g.col, g.ex]) if (A) for (let q = 0; q < 4; q++) A[k * 4 + q] = A[a * 4 + q]; return k; };
    const cut = (a, b, c, top) => {
      const P = g.pos, ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3], by = P[b * 3 + 1], bz = P[b * 3 + 2], cx = P[c * 3], cy = P[c * 3 + 1], cz = P[c * 3 + 2], l0 = Math.hypot(ax - bx, az - bz), l1 = Math.hypot(bx - cx, bz - cz), l2 = Math.hypot(cx - ax, cz - az), l = Math.max(l0, l1, l2), n = Math.max(1, Math.ceil(l / 0.5)); let on = false;
      for (let i = 0; i <= n && !on; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v; if (this.onSurf(ax * w + bx * u + cx * v, ay * w + by * u + cy * v, az * w + bz * u + cz * v)) { on = true; break; } }
      if (!on) { if (!top) { g.need(0, 3); g.i3(a, b, c); } return false; } if (l < 0.6) return true;
      if (l === l0) { const m = mid(a, b); cut(a, m, c); cut(m, b, c); } else if (l === l1) { const m = mid(b, c); cut(a, b, m); cut(a, m, c); } else { const m = mid(c, a); cut(a, b, m); cut(m, b, c); } return true;
    };
    let k = 0; for (let i = from; i < to; i += 3) { const a = g.idx[i], b = g.idx[i + 1], c = g.idx[i + 2]; if (a === b) continue; const P = g.pos, x0 = Math.min(P[a * 3], P[b * 3], P[c * 3]), x1 = Math.max(P[a * 3], P[b * 3], P[c * 3]), z0 = Math.min(P[a * 3 + 2], P[b * 3 + 2], P[c * 3 + 2]), z1 = Math.max(P[a * 3 + 2], P[b * 3 + 2], P[c * 3 + 2]); if (!near(x0, z0, x1, z1) || x1 - x0 + z1 - z0 > 80) continue; if (cut(a, b, c, true)) { g.idx[i + 1] = g.idx[i + 2] = a; k++; } } return k;
  }
  pump(x, z) {
    const Q = this.wait, t0 = performance.now(), dist = (g) => Math.max(0, Math.hypot(g.cx - x, g.cz - z) - g.rad), far = (g) => (FIRST.has(g.kind) ? 2400 : 520);
    // モードの始まり（暗転の間）は、近くと、遠くからも見える大きな物をその場で仕上げる（pumped＝0 は setCourse が付ける）。走っている途中で遠くへ飛んだ時は、すぐ近く（180m）だけをその場で、残りは 1 コマ 10ms ずつ。走っている間は 120m ごとに順番を並べ直すだけ（引っかからない）
    const mv = this.pumped ? Math.hypot(x - this.px, z - this.pz) : 1e9;
    if (mv > 250) { const lim = this.pumped ? 180 : 1e9; this.wait = Q.filter((g) => dist(g) > Math.min(far(g), this.C.kinds[g.kind].far, lim) || !this.work(g, Infinity)); this.rush = lim < 1e9; }
    if (mv > 120) { for (const g of this.wait) g.d = dist(g); this.wait.sort((a, b) => b.d - a.d); this.px = x; this.pz = z; this.pumped = 1; }
    else { const e = Q.at(-1); if (this.rush && e.d > Math.min(520, this.C.kinds[e.kind].far)) this.rush = false; const end = t0 + (this.rush ? 10 : e.d < 1300 ? 4 : 2.5); do if (this.work(Q.at(-1), end)) Q.pop(); while (Q.length && performance.now() < end); }
    if (!this.wait.length) this.done();
  }
  flush() { if (!this.wait) return; for (const g of this.wait) this.work(g, Infinity); this.done(); }
  done() { this.wait = null; this.lat = null; this.C.finish0(); dropPool(); }

  // ---- 仕上げ ----
  finish() {
    const S = this.scene; this.tick('clear'); this.swept = {}; // 柵・欄干・柱など、車道の上 0.3〜2.1m にはみ出した面を消す（当たりの無い物を素通りさせない）
    const cut = (name, n) => { if (n) this.swept[name] = (this.swept[name] || 0) + n; };
    if (!this.stream) for (const g of this.C.map) if (SWEEP.has(g.kind)) cut(g.kind, this.clear.sweep(g.pos, g.idx, g.m));
    S.updateMatrixWorld(true); const I = new THREE.Matrix4(); S.traverse((o) => { const G = o.geometry; if (o.isMesh && !o.isInstancedMesh && !o.userData.floor && G.index && G.attributes.position.count > 8 && o.matrixWorld.equals(I)) cut(o.material.color?.getHexString() || '-', this.clear.sweep(G.attributes.position.array, G.index.array)); });
    this.tick('finish'); if (this.stream) this.queue(); else { this.C.finish(); dropPool(); }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(this.halo.p, 3)); hg.setAttribute('color', new THREE.Float32BufferAttribute(this.halo.c, 3)); S.add(new THREE.Points(hg, this.mat.halo));
    for (const A of this.wires.values()) { const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); this.C.add(new THREE.LineSegments(w, this.mat.wire), 260); }
    this.sky(); if (this.wet) this.sea(); this.tick('end');
    const hide = {}; this.parked = true; const kit = this;
    S.onBeforeRender = (r, sc, cam) => { const e = cam.matrixWorld.elements, x = e[12], z = e[14]; hide.car = !kit.parked; if (kit.wait) kit.pump(x, z); kit.C.update(x, z, hide); kit.dome.position.set(x, 0, z); kit.dome.updateMatrixWorld(); };
  }
  // 空：地平線にほのかな街明かり。星はカメラについてくる（遠くへ走っても見える）
  sky() {
    const col = (h) => new THREE.Color(h), mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { h: { value: col(SKY.horizon) }, m: { value: col(SKY.mid) }, z: { value: col(SKY.zenith) }, g: { value: col(SKY.glow) }, gd: { value: new THREE.Vector3(...(this.glowDir || [0, 0, -1])).normalize() } }, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: `uniform vec3 h,m,z,g,gd; varying vec3 d; void main(){ vec3 v = normalize(d); float t = max(v.y, 0.0); vec3 c = mix(h, m, smoothstep(0.0, 0.16, t)); c = mix(c, z, smoothstep(0.10, 0.62, t)); float a = 0.35 + 0.65 * pow(max(0.0, dot(normalize(vec3(v.x,0.0,v.z)), gd)) , 2.0); c += g * a * 0.55 * exp(-t * 11.0); gl_FragColor = vec4(c, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }` });
    const D = new THREE.Mesh(new THREE.SphereGeometry(2400, 32, 20), mat); D.frustumCulled = false; D.renderOrder = -10;
    const pos = [], c = [], r = rng(99); for (let i = 0; i < 900; i++) { const a = r() * Math.PI * 2, e = 0.1 + Math.pow(r(), 0.8) * 1.4, R = 2300, k = 0.25 + Math.pow(r(), 3) * 0.9; pos.push(Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R); const w = r(), f = k * Math.min(1, 0.35 + e); c.push(f * (w < 0.2 ? 1 : 0.9), f * 0.92, f * (w > 0.6 ? 1 : 0.85)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); this.stars = new THREE.Points(g, new THREE.PointsMaterial({ vertexColors: true, size: 1.9, sizeAttenuation: false, fog: false, transparent: true, depthWrite: false })); this.stars.frustumCulled = false; this.stars.renderOrder = -9; D.add(this.stars);
    D.add(farCity(this.area)); this.scene.add(D); this.dome = D;
  }
  // 海：さざ波で揺れる暗い水面と、岸の明かり（街灯・ビル・観覧車など water に積んだ物）の縦長の映り込み
  sea() {
    const [X0, Z0, X1, Z1] = this.box, u = (this.seaU = { t: { value: 0 } }), mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    mat.onBeforeCompile = (sh) => { sh.uniforms.uT = u.t; sh.uniforms.uH = { value: new THREE.Color(SKY.horizon) }; sh.uniforms.uG = { value: new THREE.Color(SKY.glow) }; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vW = (modelMatrix * vec4(position,1.0)).xyz;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uT; uniform vec3 uH, uG;\nfloat wv(vec2 p){ return sin(p.x*0.9+p.y*0.5+uT*1.1)+sin(p.x*-0.6+p.y*1.1-uT*0.8)+0.6*sin(p.x*2.1+p.y*1.7+uT*1.9)+0.5*sin(p.y*3.1-p.x*1.3+uT*2.3); }').replace('#include <map_fragment>', 'vec3 V = cameraPosition - vW; float dist = length(V); float c = clamp(V.y / dist, 0.0, 1.0); float f = pow(1.0 - c, 5.0); float w = wv(vW.xz * 0.55) * exp(-dist / 160.0) + 0.7 * wv(vW.xz * 0.09) * exp(-dist / 900.0); diffuseColor.rgb = vec3(0.0022, 0.0042, 0.0085) + (uH * 0.75 + uG * 0.10) * f * (0.62 + 0.16 * w);'); };
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0 + 9000, Z1 - Z0 + 9000), mat); sea.rotation.x = -Math.PI / 2; sea.position.set((X0 + X1) / 2, 0.05, (Z0 + Z1) / 2); this.scene.add(sea);
    const W = this.water, n = W.length; if (!n) return; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
    const L = new Float32Array(n * 3), K = new Float32Array(n * 4), c = new THREE.Color(); W.forEach(([x, y, z, hex, k], i) => { L.set([x, y, z], i * 3); c.set(hex); K.set([c.r, c.g, c.b, k], i * 4); }); g.setAttribute('aL', new THREE.InstancedBufferAttribute(L, 3)); g.setAttribute('aK', new THREE.InstancedBufferAttribute(K, 4)); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: u.t }, vertexShader: `attribute vec3 aL; attribute vec4 aK; varying vec2 q; varying vec4 k; varying vec3 w; void main(){ vec2 C = cameraPosition.xz, D = C - aL.xz; float d = max(length(D), 1.0); vec2 u = D / d; float hc = max(cameraPosition.y, 1.0), sp = aL.y / (aL.y + hc); float a = max(0.0, sp - 0.55 - 6.0 / d), b = min(0.985, sp + (1.0 - sp) * 0.9); float t = mix(a, b, position.y); float rem = d * (1.0 - t); float hw = 0.25 + rem * (0.004 + 0.00006 * aL.y); vec2 p = aL.xz + u * d * t + vec2(-u.y, u.x) * position.x * hw; q = vec2(position.x, (t - sp) / max(0.05, b - a)); k = vec4(aK.rgb, aK.a * smoothstep(1700.0, 300.0, d) * smoothstep(4.0, 20.0, d)); w = vec3(p, rem); gl_Position = projectionMatrix * viewMatrix * vec4(p.x, 0.09, p.y, 1.0); }`, fragmentShader: `uniform float uT; varying vec2 q; varying vec4 k; varying vec3 w; void main(){ float g = log(w.z + 3.0); float r = 0.55 + 0.45 * sin(g * 26.0 + uT * 1.7 + w.x * 0.05) * sin(g * 11.0 + q.x * 2.6 - uT * 1.1 + w.y * 0.04); float e = (1.0 - q.x * q.x); float v = exp(-q.y * q.y * 7.0); gl_FragColor = vec4(k.rgb * k.a * e * e * v * r * 0.13 * smoothstep(3.0, 26.0, w.z)${this.area === 'yokohama' ? ' * (1.0 - smoothstep(0.35, 0.9, cameraPosition.y / max(w.z, 1.0)))' : ''}, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }` });
    const M = new THREE.Mesh(g, m); M.frustumCulled = false; M.renderOrder = 4; this.scene.add(M); this.streaks = M;
  }
  update(t) {
    if (this.seaU) this.seaU.t.value = t; const cyc = t % 36, ph = (g) => { const c = (cyc + g * 18) % 36; return c < 13 ? 'g' : c < 16 ? 'y' : 'r'; };
    if (this.sigM) this.sigM.forEach((G, i) => { const p = ph(i); if (G.cur === p) return; G.cur = p; for (const q of ['g', 'y', 'r']) if (G[q]) { G[q].mat.color.setHex(p === q ? G[q].on : G[q].off); G[q].halo.visible = p === q; } });
  }
}
const n1 = (L) => L.n - 1;
const SWEEP = new Set(['prop', 'two', 'walk', 'tree', 'glow', 'big', 'cover', 'hedge', 'net']), FIRST = new Set(['terr', 'road', 'bldT', 'big']); // SWEEP：車道の上の点検をする種類／FIRST：遠くからも見えるので先に作る種類
