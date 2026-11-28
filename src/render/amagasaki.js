// 尼崎タウン（JR尼崎駅北口〜潮江〜上坂部・塚口・次屋）の夜景シーン
// 道路（国土地理院の道路中心線から。路面・歩道・区画線）、建物（基盤地図情報の外形を押し出し。高さは推定）、
// 鉄道（JR神戸線・福知山線。塚口付近は高架）、名神高速の高架橋、道路照明、ランドマーク（施設名は架空）
import * as THREE from 'three';
import AMA from '../data/amagasaki.js';
import { Corridor } from '../physics/track.js';
import { canvasTex, asphaltTex, textSprite, rng } from './world.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const AMA_LM = AMA.landmarks;
// 施設（位置は国土地理院の建物データ・地図の画像から。名称は架空）
export const AMA_PLACES = {
  station: { name: 'JR尼崎駅 北口', x: 151, z: 921 },
  market: { name: '潮江中央市場（卸売市場）', x: -290, z: 200 },
  hospital: { name: '尼崎セントラル病院', x: 359, z: 680 },
  shioePark: { name: '潮江公園', x: 40.6, z: 176.1 },
  chikamatsu: { name: '近松公園', x: 156.8, z: -806.4 },
  piccolo: { name: 'ピッコラ劇場', x: -544, z: -1147 },
  tsukaguchi: { name: 'JR塚口駅', x: -460, z: -1194 },
  coco: { name: 'カレーハウス ココ十番', x: 492, z: 344 },
  kura: { name: 'くるくる寿司', x: 864, z: -101 },
  stella: { name: 'ステラモール尼崎', x: 978, z: -137 },
  yamate: { name: '山手幹線', x: 900, z: -330 },
  shalom: { name: 'バッティングセンター シャロン', x: 226, z: -557 },
  ryokuyu: { name: '潮江緑遊公園', x: -432, z: 612 },
  inori: { name: '', x: -294, z: -116 }, // 福知山線沿いの追悼の場（名前・看板は出さず、緑地と木立だけ）
  aming: { name: 'アミーナ潮江', x: 340, z: 564, street: [[211, 557], [467, 571]] },
  shimosakabe: { name: '下坂部商店街', x: 200, z: -250, street: [[204, -362], [198, -130], [482, 351]] },
};

// 折れ線を帯（リボン）にして配列に追加する。halfW は数値か (i)=>数値、y は高さ
class Merge {
  constructor() { this.pos = []; this.uv = []; this.idx = []; }
  ribbon(P, halfW, y, { closed = false, off = 0, uvScale = 0.12, skip = null } = {}) {
    const N = P.length; if (N < 2) return;
    let prev = -1, acc = 0;
    const cnt = closed ? N + 1 : N;
    for (let k = 0; k < cnt; k++) {
      const i = k % N, p = P[i];
      const a = P[closed ? (i - 1 + N) % N : Math.max(0, i - 1)], b = P[closed ? (i + 1) % N : Math.min(N - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const rx = -tz, rz = tx;
      if (k > 0) { const q = P[(k - 1) % N]; acc += Math.hypot(p[0] - q[0], p[1] - q[1]); }
      if (skip && skip(i, acc)) { prev = -1; continue; }
      const hw = typeof halfW === 'function' ? halfW(i) : halfW;
      const c = typeof off === 'function' ? off(i) : off;
      this.pos.push(p[0] + rx * (c - hw), y, p[1] + rz * (c - hw), p[0] + rx * (c + hw), y, p[1] + rz * (c + hw));
      this.uv.push(0, acc * uvScale, 1, acc * uvScale);
      const v = this.pos.length / 3 - 2;
      if (prev >= 0) this.idx.push(prev, prev + 1, v, prev + 1, v + 1, v);
      prev = v;
    }
  }
  disc(x, z, r, y, seg = 20) {
    const v0 = this.pos.length / 3;
    this.pos.push(x, y, z); this.uv.push(0.5, 0.5);
    for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2; this.pos.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r); this.uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5); }
    for (let k = 0; k < seg; k++) this.idx.push(v0, v0 + 2 + k, v0 + 1 + k);
  }
  box(x, y, z, w, h, d, rot = 0) {
    const c = Math.cos(rot), s = Math.sin(rot), v0 = this.pos.length / 3;
    const cs = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
    for (const yy of [y, y + h]) for (const [a, b] of cs) { this.pos.push(x + a * c + b * s, yy, z - a * s + b * c); this.uv.push((a + b) * 0.1, yy * 0.1); }
    for (let k = 0; k < 4; k++) { const a = v0 + k, b = v0 + ((k + 1) % 4); this.idx.push(a, b, a + 4, b, b + 4, a + 4); }
    this.idx.push(v0 + 4, v0 + 5, v0 + 6, v0 + 4, v0 + 6, v0 + 7);
  }
  mesh(mat, double = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    if (double) mat.side = THREE.DoubleSide;
    return new THREE.Mesh(g, mat);
  }
}

// 走行可能領域（フリーラン）：道路網＋4コース
let corrCache = null;
export function amagasakiCorridor() {
  if (corrCache) return corrCache;
  const segs = [];
  for (const R of AMA.roads) for (let i = 0; i < R.p.length - 1; i++) segs.push({ ax: R.p[i][0], az: R.p[i][1], bx: R.p[i + 1][0], bz: R.p[i + 1][1], hw: R.hw + 0.5, road: 'ama' });
  for (const P of Object.values(AMA.courses)) for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; segs.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], hw: Math.min(a[2], b[2]) + 0.6, road: 'course' }); }
  // 道路の端（行き止まり）の転回場と、駅前のロータリー
  segs.push({ ax: 230, az: 850, bx: 230, bz: 850, hw: 16, road: 'rotary' });
  return (corrCache = new Corridor(segs, 24));
}
// 道路網の折れ線（マップ表示用）
export function amagasakiMapLines() {
  return [...AMA.roads.map((R) => R.p), ...Object.values(AMA.courses).map((P) => [...P.map((p) => [p[0], p[1]]), [P[0][0], P[0][1]]])];
}

export class AmagasakiWorld {
  constructor(renderer, area = 'amagasaki') {
    this.area = area;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070a14);
    this.scene.fog = new THREE.Fog(0x0b1020, 120, 1300);
    const pm = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.3;
    this.corridor = amagasakiCorridor();
    this.ground = null; // 平坦
    this.poiMarkers = [];
    this.gateMarkers = [];
    this.courseGroup = null;
    this.build();
  }

  build() {
    const S = this.scene;
    S.add(new THREE.HemisphereLight(0x8aa0d8, 0x2a2a34, 1.8));
    const moon = new THREE.DirectionalLight(0x9fb4ff, 0.45); moon.position.set(-300, 500, -200); S.add(moon);
    const [X0, Z0, X1, Z1] = AMA.box;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0 + 2000, Z1 - Z0 + 2000), new THREE.MeshLambertMaterial({ color: 0x17181d }));
    ground.rotation.x = -Math.PI / 2; ground.position.set((X0 + X1) / 2, 0, (Z0 + Z1) / 2); S.add(ground);
    this.buildRoads();
    this.buildParks();
    this.buildRails();
    this.buildExpressway();
    this.buildBuildings();
    this.buildLights();
    this.buildLandmarks();
    this.buildStars();
  }

  // ---- 道路：歩道（暗い灰色）・路面・区画線 ----
  buildRoads() {
    const walk = new Merge(), road = new Merge(), white = new Merge(), yellow = new Merge();
    for (const R of AMA.roads) {
      walk.ribbon(R.p, R.hw + 3.0, 0.01);
      road.ribbon(R.p, R.hw, 0.02);
      walk.disc(R.p[0][0], R.p[0][1], R.hw + 3.0, 0.011); walk.disc(R.p.at(-1)[0], R.p.at(-1)[1], R.hw + 3.0, 0.011);
      road.disc(R.p[0][0], R.p[0][1], R.hw, 0.021); road.disc(R.p.at(-1)[0], R.p.at(-1)[1], R.hw, 0.021);
      // 中央線：片側2車線以上は黄色の実線、それ以外は白の破線
      if (R.hw >= 7) yellow.ribbon(R.p, 0.08, 0.04, { off: -0.15 }), yellow.ribbon(R.p, 0.08, 0.04, { off: 0.15 });
      else if (R.hw >= 4.8) white.ribbon(R.p, 0.08, 0.04, { skip: (i, s) => Math.floor(s / 5) % 2 === 1 });
    }
    for (const P0 of Object.values(AMA.courses)) {
      const P = P0.map((p) => [p[0], p[1]]), H = (i) => P0[i][2];
      walk.ribbon(P, (i) => H(i) + 3.2, 0.012, { closed: true });
      road.ribbon(P, (i) => H(i) + 0.3, 0.022, { closed: true });
      // 外側線（両側の白線）
      white.ribbon(P, 0.1, 0.045, { closed: true, off: (i) => H(i) - 0.35 });
      white.ribbon(P, 0.1, 0.045, { closed: true, off: (i) => -(H(i) - 0.35) });
    }
    const asp = asphaltTex();
    this.scene.add(walk.mesh(new THREE.MeshLambertMaterial({ color: 0x34373e })));
    this.scene.add(road.mesh(new THREE.MeshLambertMaterial({ map: asp, color: 0xc8ccd8 })));
    this.scene.add(white.mesh(new THREE.MeshBasicMaterial({ color: 0xcfd0c8 })));
    this.scene.add(yellow.mesh(new THREE.MeshBasicMaterial({ color: 0xd8b040 })));
  }

  // ---- 公園（芝生・植え込みの木）：潮江公園・近松公園・上坂部西公園 ----
  buildParks() {
    const green = new Merge();
    const parks = [[AMA_PLACES.shioePark.x + 25, AMA_PLACES.shioePark.z - 20, 62], [AMA_PLACES.chikamatsu.x, AMA_PLACES.chikamatsu.z, 58], [AMA_LM.kamisakabe_w_park[0], AMA_LM.kamisakabe_w_park[1] + 10, 45],
      [AMA_PLACES.ryokuyu.x, AMA_PLACES.ryokuyu.z, 52], [AMA_PLACES.inori.x, AMA_PLACES.inori.z, 34]];
    for (const [x, z, r] of parks) green.disc(x, z, r, 0.006, 32);
    this.scene.add(green.mesh(new THREE.MeshLambertMaterial({ color: 0x1d3a22 })));
    const trees = [];
    const r = rng(31);
    for (const [x, z, R] of parks) for (let k = 0; k < 40; k++) {
      const a = r() * Math.PI * 2, d = R * (0.55 + r() * 0.42), tx = x + Math.cos(a) * d, tz = z + Math.sin(a) * d;
      if (this.corridor.query(tx, tz).d < 2.5) continue;
      trees.push([tx, tz, 5 + r() * 5]);
    }
    this.addTrees(trees);
    this.parks = parks;
  }

  addTrees(list) {
    if (!list.length) return;
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.25, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0x3a2a1c }), list.length);
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x1f4a26, emissive: 0x08140a }), list.length);
    const m = new THREE.Matrix4();
    list.forEach(([x, z, h], i) => {
      m.makeScale(1, h * 0.45, 1).setPosition(x, 0, z); trunk.setMatrixAt(i, m);
      m.makeScale(h * 0.32, h * 0.36, h * 0.32).setPosition(x, h * 0.62, z); crown.setMatrixAt(i, m);
    });
    this.scene.add(trunk, crown);
  }

  // ---- 鉄道（バラスト・レール）。福知山線の塚口付近（コースと交差する所）は高架 ----
  buildRails() {
    const C = AMA.courses.sakabe;
    // コースと交差する線路の点の近く（±260m）を高架に
    const elevAt = (x, z) => {
      let best = 1e9;
      for (const q of this.railCross || []) best = Math.min(best, Math.hypot(x - q[0], z - q[1]));
      return best < 140 ? 7.5 : best < 300 ? 7.5 * (1 - (best - 140) / 160) : 0;
    };
    this.railCross = [];
    for (const R of AMA.rails) for (const [x, z] of R) for (let i = 0; i < C.length; i += 3) if (Math.hypot(C[i][0] - x, C[i][1] - z) < 10) { this.railCross.push([x, z]); break; }
    const ballast = new Merge(), steel = new Merge(), deck = new Merge();
    for (const R of AMA.rails) {
      const P = R.map((p) => [p[0], p[1]]);
      const ys = P.map(([x, z]) => elevAt(x, z));
      const Y = (i) => ys[i];
      // 高さが変わる帯は区間ごとに作る（ribbon は一定の高さなので点ごとに分割）
      for (let i = 0; i < P.length - 1; i++) {
        const seg = [P[i], P[i + 1]], y0 = Math.max(Y(i), Y(i + 1));
        ballast.ribbon(seg, 1.7, y0 + 0.05); steel.ribbon(seg, 0.05, y0 + 0.2, { off: 0.72 }); steel.ribbon(seg, 0.05, y0 + 0.2, { off: -0.72 });
        if (y0 > 0.5) {
          deck.ribbon(seg, 2.4, y0 - 0.1);
          const mx = (P[i][0] + P[i + 1][0]) / 2, mz = (P[i][1] + P[i + 1][1]) / 2;
          if (i % 6 === 0 && this.corridor.query(mx, mz).d > 1) deck.box(mx, 0, mz, 1.4, y0 - 0.1, 1.4);
        }
      }
    }
    this.scene.add(ballast.mesh(new THREE.MeshLambertMaterial({ color: 0x3a3530 })));
    this.scene.add(steel.mesh(new THREE.MeshLambertMaterial({ color: 0x9aa0a8, emissive: 0x202428 })));
    this.scene.add(deck.mesh(new THREE.MeshLambertMaterial({ color: 0x80848c })));
  }

  // ---- 名神高速の高架橋（床版・遮音壁・橋脚） ----
  buildExpressway() {
    const deck = new Merge(), wall = new Merge(), lamp = new Merge();
    const Y = 11;
    for (const L of AMA.expressway) {
      if (L.length < 2) continue;
      deck.ribbon(L, 5.6, Y);
      deck.ribbon(L, 5.6, Y - 1.6);
      wall.ribbon(L, 0.12, Y + 0.05, { off: 5.5 }); wall.ribbon(L, 0.12, Y + 0.05, { off: -5.5 });
      let acc = 0;
      for (let i = 0; i < L.length - 1; i++) {
        const [ax, az] = L[i], [bx, bz] = L[i + 1], len = Math.hypot(bx - ax, bz - az);
        // 側面（桁）
        for (const sd of [-1, 1]) {
          const rx = -(bz - az) / (len || 1), rz = (bx - ax) / (len || 1), o = 5.6 * sd;
          const v0 = wall.pos.length / 3;
          wall.pos.push(ax + rx * o, Y - 1.6, az + rz * o, bx + rx * o, Y - 1.6, bz + rz * o, bx + rx * o, Y + 1.3, bz + rz * o, ax + rx * o, Y + 1.3, az + rz * o);
          wall.uv.push(0, 0, 1, 0, 1, 1, 0, 1);
          wall.idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
        }
        const n = Math.floor((acc + len) / 32) - Math.floor(acc / 32);
        for (let k = 1; k <= n; k++) {
          const t = (32 * (Math.floor(acc / 32) + k) - acc) / len, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
          if (this.corridor.query(x, z).d > 1.5) deck.box(x, 0, z, 2.6, Y - 1.6, 2.6, Math.atan2(bx - ax, bz - az));
          lamp.box(x, Y + 1.3, z, 0.6, 0.15, 0.6);
        }
        acc += len;
      }
    }
    this.scene.add(deck.mesh(new THREE.MeshLambertMaterial({ color: 0x8a8d94 })));
    this.scene.add(wall.mesh(new THREE.MeshLambertMaterial({ color: 0x6f7378, emissive: 0x101216 })));
    this.scene.add(lamp.mesh(new THREE.MeshBasicMaterial({ color: 0xffcf8a })));
  }

  // ---- 建物（外形を押し出し。窓の明かり）。300m四方ごとにまとめる ----
  buildBuildings() {
    const bin = typeof atob === 'function' ? atob(AMA.buildings.data) : Buffer.from(AMA.buildings.data, 'base64').toString('binary');
    const n = bin.length / 4, I = new Int32Array(n);
    for (let k = 0; k < n; k++) I[k] = bin.charCodeAt(4 * k) | (bin.charCodeAt(4 * k + 1) << 8) | (bin.charCodeAt(4 * k + 2) << 16) | (bin.charCodeAt(4 * k + 3) << 24);
    const winTex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#22252c'; g.fillRect(0, 0, w, h); const r = rng(23);
      for (let fy = 0; fy < 16; fy++) for (let fx = 0; fx < 16; fx++) { const lit = r() < 0.4; g.fillStyle = lit ? (r() < 0.7 ? `rgba(255,${205 + r() * 40},${150 + r() * 70},1)` : `rgba(${190 + r() * 40},${220 + r() * 30},255,1)`) : `rgba(${30 + r() * 20},${34 + r() * 20},${44 + r() * 20},1)`; g.fillRect(fx * 16 + 3, fy * 16 + 4, 10, 8); }
    });
    // 住宅・工場（低層）：壁の色と小さな窓
    const lowTex = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#34343a'; g.fillRect(0, 0, w, h); const r = rng(5); for (let k = 0; k < 8; k++) { g.fillStyle = r() < 0.45 ? '#d2a868' : '#22252c'; g.fillRect(6 + (k % 4) * 30, 10 + Math.floor(k / 4) * 28, 14, 12); } });
    const shedTex = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#4a4e56'; g.fillRect(0, 0, w, h); g.fillStyle = '#3c4048'; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 3, h); });
    for (const t of [winTex, lowTex, shedTex]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    const chunks = new Map();
    const getChunk = (x, z, kind) => { const key = `${Math.floor(x / 300)},${Math.floor(z / 300)},${kind}`; let c = chunks.get(key); if (!c) chunks.set(key, (c = { pos: [], uv: [], idx: [], kind })); return c; };
    this.bldList = [];
    let k = 0;
    while (k < n) {
      const t = I[k], h0 = I[k + 1] / 10, m = I[k + 2]; k += 3;
      const pts = []; for (let j = 0; j < m; j++) { pts.push([I[k] / 10, I[k + 1] / 10]); k += 2; }
      let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= m; cz /= m;
      let h = h0;
      // ランドマークの建物は高さ・見た目を調整
      const near = (P, r) => Math.hypot(cx - P.x, cz - P.z) < r;
      if (near(AMA_PLACES.hospital, 18)) h = 34;
      if (near(AMA_PLACES.piccolo, 18)) h = 16;
      if (near(AMA_PLACES.stella, 30)) h = 18;
      const kind = t === 1 ? 'hi' : t === 2 || h < 7 ? 'shed' : 'lo';
      this.bldList.push({ cx, cz, h, pts });
      const c = getChunk(cx, cz, kind);
      let per = 0;
      for (let j = 0; j < m; j++) {
        const a = pts[j], b = pts[(j + 1) % m], len = Math.hypot(b[0] - a[0], b[1] - a[1]), v0 = c.pos.length / 3;
        c.pos.push(a[0], 0, a[1], b[0], 0, b[1], b[0], h, b[1], a[0], h, a[1]);
        // 窓の大きさ：高層は 16×16 窓の画像（1窓 3.2m×3.4m）、低層は 4×2 窓の画像
        const su = kind === 'hi' ? 3.2 * 16 : 12.8, sv = kind === 'hi' ? 3.4 * 16 : 6.4;
        const u0 = per / su, u1 = (per + len) / su, vt = h / sv;
        c.uv.push(u0, 0, u1, 0, u1, vt, u0, vt);
        c.idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
        per += len;
      }
      let tris; try { tris = THREE.ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(p[0], p[1])), []); } catch { tris = []; }
      const v0 = c.pos.length / 3;
      for (const p of pts) { c.pos.push(p[0], h, p[1]); c.uv.push(0.01, 0.01); }
      for (const tr of tris) c.idx.push(v0 + tr[0], v0 + tr[2], v0 + tr[1]);
    }
    const mats = {
      hi: new THREE.MeshLambertMaterial({ map: winTex, emissiveMap: winTex, emissive: 0xffffff, emissiveIntensity: 1.0, color: 0xb0b6c0, side: THREE.DoubleSide }),
      lo: new THREE.MeshLambertMaterial({ map: lowTex, emissiveMap: lowTex, emissive: 0xffffff, emissiveIntensity: 0.8, color: 0xc4beb4, side: THREE.DoubleSide }),
      shed: new THREE.MeshLambertMaterial({ map: shedTex, color: 0xa8acb4, emissive: 0x1c1e24, side: THREE.DoubleSide }),
    };
    for (const c of chunks.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(c.uv, 2));
      g.setIndex(c.idx); g.computeVertexNormals(); g.computeBoundingSphere();
      this.scene.add(new THREE.Mesh(g, mats[c.kind]));
    }
    this.buildingCount = AMA.buildings.count;
  }

  // ---- 道路照明（幅 5.5m 以上の道路とコース沿い、約35m間隔で左右交互） ----
  buildLights() {
    const spots = [];
    const along = (P, hwOf, closed) => {
      let acc = 0, side = 1;
      const N = P.length;
      for (let i = 0; i < (closed ? N : N - 1); i++) {
        const a = P[i], b = P[(i + 1) % N], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (Math.floor((acc + len) / 36) > Math.floor(acc / 36)) {
          const rx = -(b[1] - a[1]) / (len || 1), rz = (b[0] - a[0]) / (len || 1), o = (hwOf(i) + 1.6) * side;
          const x = a[0] + rx * o, z = a[1] + rz * o;
          if (this.corridor.query(x, z).d > 0.6) spots.push([x, z, Math.atan2(-rx * side, -rz * side)]);
          side = -side;
        }
        acc += len;
      }
    };
    for (const R of AMA.roads) if (R.hw >= 4.8) along(R.p, () => R.hw, false);
    for (const P of Object.values(AMA.courses)) along(P, (i) => P[i][2], true);
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.12, 8, 6).translate(0, 4, 0), new THREE.MeshLambertMaterial({ color: 0x5a5e66 }), spots.length);
    const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.18, 1.2), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), spots.length);
    const pool = new THREE.InstancedMesh(new THREE.CircleGeometry(7, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff9f50, transparent: true, opacity: 0.09, depthWrite: false, blending: THREE.AdditiveBlending }), spots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    spots.forEach(([x, z, a], i) => {
      m.makeTranslation(x, 0, z); pole.setMatrixAt(i, m);
      q.setFromEuler(e.set(0, a, 0)); m.compose(p.set(x + Math.sin(a) * 1.2, 7.9, z + Math.cos(a) * 1.2), q, one); head.setMatrixAt(i, m);
      m.makeTranslation(x + Math.sin(a) * 2.5, 0.05, z + Math.cos(a) * 2.5); pool.setMatrixAt(i, m);
    });
    this.scene.add(pole, head, pool);
    this.lightCount = spots.length;
  }

  // 看板（両面）
  sign(text, x, y, z, rot, w = 10, h = 1.6, color = '#fff', bg = 'rgba(10,14,30,0.92)', glow = '#33e1ff') {
    const mat = new THREE.MeshBasicMaterial({ map: textSprite(text, color, bg, Math.min(92, Math.floor(960 / Math.max(1, text.length))), glow), side: THREE.DoubleSide });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    s.position.set(x, y, z); s.rotation.y = rot; this.scene.add(s);
    return s;
  }
  // 一番近いコースの点と向き
  nearCourse(x, z) {
    let best = null;
    for (const P of Object.values(AMA.courses)) for (let i = 0; i < P.length; i++) { const d = Math.hypot(P[i][0] - x, P[i][1] - z); if (!best || d < best.d) best = { d, P, i }; }
    const { P, i } = best, a = P[(i - 2 + P.length) % P.length], b = P[(i + 2) % P.length];
    return { ...best, x: P[i][0], z: P[i][1], hw: P[i][2], h: Math.atan2(b[0] - a[0], b[1] - a[1]) };
  }

  // ---- ランドマーク ----
  buildLandmarks() {
    const S = this.scene, L = AMA_PLACES;
    const facing = (P) => { const c = this.nearCourse(P.x, P.z); return Math.atan2(c.x - P.x, c.z - P.z); };
    // JR尼崎駅 北口：駅舎・ペデストリアンデッキ・ロータリーの照明
    {
      const st = new Merge();
      st.box(L.station.x + 20, 0, L.station.z + 6, 150, 13, 26, Math.PI / 2 - 0.12); // 駅舎（線路沿いの東西に長い）
      st.box(205, 6.5, 868, 46, 0.8, 14, 0.25); // デッキ
      for (const [x, z] of [[188, 862], [222, 873], [205, 880], [190, 875]]) st.box(x, 0, z, 0.9, 6.5, 0.9);
      S.add(st.mesh(new THREE.MeshLambertMaterial({ color: 0xb8bcc4, emissive: 0x23262c })));
      this.sign('JR 尼崎駅  北口', L.station.x + 30, 15.5, L.station.z - 8, Math.PI, 26, 3.2, '#fff', 'rgba(0,70,160,0.95)', '#7fb2ff');
    }
    // 卸売市場：大屋根の上屋群と看板
    this.sign('潮江中央市場', L.market.x + 40, 13, L.market.z + 30, facing(L.market), 18, 2.6, '#ffe9b0', 'rgba(40,20,10,0.92)', '#ffb347');
    // 潮江公園：タコの滑り台（低速S字の内側から見える位置）
    this.buildOctopus();
    this.sign('潮江公園', L.shioePark.x - 20, 3.2, L.shioePark.z + 40, facing(L.shioePark), 7, 1.2, '#dfffe0', 'rgba(10,40,20,0.92)', '#3ddc6a');
    // 尼崎セントラル病院：赤十字の灯り
    {
      const rot = facing(L.hospital);
      this.sign('尼崎セントラル病院', L.hospital.x, 30, L.hospital.z, rot, 22, 3, '#fff', 'rgba(150,10,20,0.95)', '#ff6b7a');
      const cross = new THREE.Group();
      const red = new THREE.MeshBasicMaterial({ color: 0xff2030 });
      cross.add(new THREE.Mesh(new THREE.BoxGeometry(4, 1.2, 0.3), red), new THREE.Mesh(new THREE.BoxGeometry(1.2, 4, 0.3), red));
      cross.position.set(L.hospital.x, 36, L.hospital.z); cross.rotation.y = rot; S.add(cross);
    }
    // 近松公園
    this.sign('近松公園', L.chikamatsu.x - 30, 3, L.chikamatsu.z + 20, facing(L.chikamatsu), 7, 1.2, '#dfffe0', 'rgba(10,40,20,0.92)', '#3ddc6a');
    // ピッコラ劇場
    this.sign('ピッコラ劇場  PICCOLA THEATER', L.piccolo.x, 18, L.piccolo.z, facing(L.piccolo), 26, 3, '#fff', 'rgba(70,20,90,0.95)', '#e08cff');
    // JR塚口駅（高架の駅）
    this.sign('JR 塚口駅', L.tsukaguchi.x + 15, 14, L.tsukaguchi.z, facing(L.tsukaguchi), 14, 2.4, '#fff', 'rgba(0,70,160,0.95)', '#7fb2ff');
    // 飲食店・ショッピングモール（架空名）
    this.sign('カレーハウス ココ十番', L.coco.x, 7, L.coco.z, facing(L.coco), 12, 2, '#3a1f00', 'rgba(255,200,40,0.96)', '#ffd24a');
    this.sign('くるくる寿司', L.kura.x, 10, L.kura.z, facing(L.kura), 12, 2.2, '#fff', 'rgba(200,30,30,0.95)', '#ff6b6b');
    this.sign('ステラモール尼崎', L.stella.x, 21, L.stella.z, facing(L.stella), 24, 3.4, '#fff', 'rgba(130,20,120,0.95)', '#ff8cf0');
    // バッティングセンター（黄色い建物・緑のネット）
    {
      const P = L.shalom, rot = facing(P);
      const b = new Merge();
      b.box(P.x, 0, P.z, 30, 11, 17, rot);
      S.add(b.mesh(new THREE.MeshLambertMaterial({ color: 0xf0d020, emissive: 0x3a3000 })));
      const net = new Merge(); net.box(P.x - Math.sin(rot) * 14, 0, P.z - Math.cos(rot) * 14, 34, 15, 9, rot);
      S.add(net.mesh(new THREE.MeshLambertMaterial({ color: 0x2f6a3a, transparent: true, opacity: 0.45, depthWrite: false })));
      this.sign('バッティングセンター シャロン', P.x + Math.sin(rot) * 8.7, 8.5, P.z + Math.cos(rot) * 8.7, rot, 16, 2.2, '#1a1a1a', 'rgba(255,230,40,0.97)', '#fff36a');
    }
    // 商店街（アーケードの街灯・提灯・入口のゲート）
    for (const P of [L.aming, L.shimosakabe]) this.buildStreetMall(P);
    // 山手幹線の案内標識（門型）
    {
      const c = this.nearCourse(L.yamate.x, L.yamate.z);
      const g = new THREE.Group();
      const post = new THREE.MeshLambertMaterial({ color: 0x8a8e96 });
      for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.3, 6.8, 0.3), post); p.position.set(sd * (c.hw + 1.2), 3.4, 0); g.add(p); }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(c.hw * 2 + 2.6, 0.3, 0.3), post); beam.position.y = 6.6; g.add(beam);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.8), new THREE.MeshBasicMaterial({ map: textSprite('山手幹線  ← 園田  塚口 →', '#fff', 'rgba(0,70,160,0.97)', 84, '#7fb2ff'), side: THREE.DoubleSide }));
      board.position.y = 7.4; g.add(board);
      g.position.set(c.x, 0, c.z); g.rotation.y = c.h; S.add(g);
    }
  }

  // 商店街：通りの両側に提灯（色とりどり）と街灯、両端に名前の入ったゲート
  buildStreetMall(P) {
    const pts = [], cols = [0xff5a5a, 0xffc14a, 0x5ad1ff, 0xff7ad9, 0x8cff6a];
    const ln = new Merge(), pole = new Merge();
    const lanterns = [];
    for (let k = 0; k < P.street.length - 1; k++) {
      const [ax, az] = P.street[k], [bx, bz] = P.street[k + 1], len = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / len, tz = (bz - az) / len;
      for (let d = 4; d < len; d += 9) for (const sd of [-1, 1]) {
        const x = ax + tx * d - tz * sd * 5.2, z = az + tz * d + tx * sd * 5.2;
        if (this.corridor.query(x, z).d < 0.4) continue;
        pole.box(x, 0, z, 0.12, 4.2, 0.12);
        lanterns.push([x, 3.9, z, cols[(lanterns.length + k) % cols.length]]);
      }
      pts.push([ax, az, tx, tz]);
      if (k === P.street.length - 2) pts.push([bx, bz, tx, tz]);
    }
    this.scene.add(pole.mesh(new THREE.MeshLambertMaterial({ color: 0x6a6e76 })));
    const lm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), lanterns.length);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    lanterns.forEach(([x, y, z, col], i) => { m.makeScale(1, 1.4, 1).setPosition(x, y, z); lm.setMatrixAt(i, m); lm.setColorAt(i, c.set(col)); });
    this.scene.add(lm);
    // 入口のゲート（両端）
    for (const [x, z, tx, tz] of [pts[0], pts[pts.length - 1]]) {
      const h = Math.atan2(tx, tz), g = new THREE.Group();
      const post = new THREE.MeshLambertMaterial({ color: 0x9a6a3a });
      for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 5.6, 0.4), post); p.position.set(sd * 6, 2.8, 0); g.add(p); }
      // 表裏どちらから見ても読めるよう、2枚を背中合わせに
      const bm = new THREE.MeshBasicMaterial({ map: textSprite(P.name, '#fff', 'rgba(150,40,30,0.95)', 92, '#ffb347') });
      for (const r of [0, Math.PI]) { const board = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.5), bm); board.position.set(0, 5.4, r ? -0.03 : 0.03); board.rotation.y = r; g.add(board); }
      g.position.set(x, 0, z); g.rotation.y = h; this.scene.add(g);
    }
  }

  // タコの滑り台（赤い頭・足のスロープ・目）
  buildOctopus() {
    const P = AMA_PLACES.shioePark;
    const c = this.nearCourse(P.x - 30, P.z - 40);
    // コースの内側（公園側）へ 14m
    const dx = P.x - c.x, dz = P.z - c.z, l = Math.hypot(dx, dz) || 1;
    const x = c.x + (dx / l) * 16, z = c.z + (dz / l) * 16;
    const g = new THREE.Group();
    const red = new THREE.MeshLambertMaterial({ color: 0xe2483a, emissive: 0x3a0c08 });
    const head = new THREE.Mesh(new THREE.SphereGeometry(3.2, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), red); head.position.y = 3.6; head.scale.set(1, 1.25, 1); g.add(head);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(3.0, 3.6, 3.6, 18, 1, true), red); body.position.y = 1.8; g.add(body);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.35, 6.5), red);
      leg.position.set(Math.sin(a) * 5, 1.2, Math.cos(a) * 5); leg.rotation.set(0.32, a, 0); g.add(leg);
    }
    const eyeW = new THREE.MeshBasicMaterial({ color: 0xffffff }), eyeB = new THREE.MeshBasicMaterial({ color: 0x111111 });
    const toCourse = Math.atan2(c.x - x, c.z - z);
    for (const sd of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.CircleGeometry(0.7, 16), eyeW), b = new THREE.Mesh(new THREE.CircleGeometry(0.32, 12), eyeB);
      const ex = Math.sin(toCourse) * 3.05 + Math.cos(toCourse) * sd * 1.1, ez = Math.cos(toCourse) * 3.05 - Math.sin(toCourse) * sd * 1.1;
      e.position.set(ex, 4.6, ez); e.rotation.y = toCourse; b.position.set(ex * 1.02, 4.6, ez * 1.02); b.rotation.y = toCourse; g.add(e, b);
    }
    const spot = new THREE.PointLight(0xffe0c0, 18, 26, 1.6); spot.position.set(0, 8, 0); g.add(spot);
    g.position.set(x, 0, z); this.scene.add(g);
    this.octopus = { x, z };
  }

  buildStars() {
    const pos = [], r = rng(99);
    for (let i = 0; i < 500; i++) { const a = r() * Math.PI * 2, e = 0.12 + r() * 0.9, R = 3000; pos.push(Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false }));
    this.scene.add(this.stars);
  }

  // スタート／フィニッシュライン（コースを選んだとき）
  setCourse(path) {
    if (this.courseGroup) { this.scene.remove(this.courseGroup); this.courseGroup = null; }
    if (!path || !path.C) return;
    const C = path.C, g = new THREE.Group();
    const x = C.x[0], z = C.z[0], h = Math.atan2(C.tx[0], C.tz[0]), w = C.hw[0] * 2;
    const chk = canvasTex(256, 32, (c) => { for (let a = 0; a < 32; a++) for (let b = 0; b < 4; b++) { c.fillStyle = (a + b) % 2 ? '#111' : '#eee'; c.fillRect(a * 8, b * 8, 8, 8); } }, false);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.2), new THREE.MeshBasicMaterial({ map: chk }));
    line.rotation.x = -Math.PI / 2; line.rotation.z = h; line.position.set(x, 0.06, z); g.add(line);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(8, w), 1.2), new THREE.MeshBasicMaterial({ map: textSprite('START / FINISH', '#fff', 'rgba(0,0,0,0.9)', 100, '#33e1ff'), side: THREE.DoubleSide }));
    board.position.set(x, 5.6, z); board.rotation.y = h + Math.PI; g.add(board);
    const post = new THREE.MeshLambertMaterial({ color: 0x888c94 });
    for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.25, 6, 0.25), post); p.position.set(x + Math.cos(h) * sd * (w / 2 + 0.8), 3, z - Math.sin(h) * sd * (w / 2 + 0.8)); g.add(p); }
    this.scene.add(g); this.courseGroup = g;
  }

  update() {}
}
