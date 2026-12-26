// 尼崎タウン（JR尼崎駅北口〜潮江〜上坂部・塚口・次屋）の夜景シーン
// 道路（国土地理院の道路中心線から。路面・歩道・区画線）、建物（基盤地図情報の外形を押し出し。高さは推定）、
// 鉄道（JR神戸線・福知山線。塚口付近は高架）、名神高速の高架橋、道路照明、ランドマーク（施設名は架空）
import * as THREE from 'three';
import AMA from '../data/amagasaki.js';
import { Corridor } from '../physics/track.js';
import { canvasTex, textSprite, signMat, rng } from './world.js';
import { CityKit } from './cityDetail.js';
import { buildCity, pickShop, stall } from './cityBuild.js';
import { buildRails } from './cityRail.js';
import { Geo, hash } from './cityGeo.js';
import { buildStation, markStation, stationFilter } from './amaStation.js';
import { infill } from './cityInfill.js';
import { buildShow } from './amaShow.js';
import { districtOf } from '../data/cityDistricts.js';
import { citySpot } from '../physics/cityspot.js';
import { roomEnv } from './roomEnv.js';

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
export class Merge {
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
      const c = typeof off === 'function' ? off(i) : off, yy = typeof y === 'function' ? y(i) : y;
      this.pos.push(p[0] + rx * (c - hw), yy, p[1] + rz * (c - hw), p[0] + rx * (c + hw), yy, p[1] + rz * (c + hw));
      this.uv.push(0, acc * uvScale, 1, acc * uvScale);
      const v = this.pos.length / 3 - 2;
      if (prev >= 0) this.idx.push(prev, prev + 1, v, prev + 1, v + 1, v);
      prev = v;
    }
  }
  // 折れ線に沿った縦の面（横へ off(i) ずらした位置、高さ y0(i)〜y1(i)）
  wall(P, off, y0, y1, skip = null) {
    for (let i = 0; i < P.length - 1; i++) {
      if (skip && (skip(i) || skip(i + 1))) continue;
      const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, rx = -(b[1] - a[1]) / l, rz = (b[0] - a[0]) / l;
      const oa = off(i), ob = off(i + 1), v0 = this.pos.length / 3;
      this.pos.push(a[0] + rx * oa, y0(i), a[1] + rz * oa, b[0] + rx * ob, y0(i + 1), b[1] + rz * ob, b[0] + rx * ob, y1(i + 1), b[1] + rz * ob, a[0] + rx * oa, y1(i), a[1] + rz * oa);
      this.uv.push(0, 0, l * 0.1, 0, l * 0.1, 1, 0, 1);
      this.idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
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

// 走行可能領域（フリーラン）：基盤地図情報の道路縁から実測した車道（幅員 5.5m 以上の道路）＋交差点の隅切り。
// 跨線橋は路面の高さを持ち、車体の高さに近い路面だけを壁判定に使う（立体交差）。中央分離帯は障害物
let corrCache = null;
const elevated = (q) => q[4] > 0.05;
const EDGE = 0.6; // 車道の半幅の外の路肩（走れる範囲の端）
const RAMP_Y = 0.3; // これより高い所は橋（高欄）
const LEVEL_TOL = 0.5; // 立体交差：この高さの差までを同じ路面とみなす（走行範囲・路面の高さで共通）
const BANK_Y0 = 1.0; // 跨線橋の坂がこの高さを超えた所から、地上の車に対して擁壁（障害物）
// 中央分離帯の点の高さ（跨線橋の上の分離帯は橋の高さ）
const RYG = 40, ryGrid = new Map(); for (const R of AMA.roads) for (const q of R.p) { const k = Math.floor(q[0] / RYG) * 7919 + Math.floor(q[1] / RYG); (ryGrid.get(k) || ryGrid.set(k, []).get(k)).push(q); }
const roadY = (x, z) => { let best = 1e18, y = 0; const gx = Math.floor(x / RYG), gz = Math.floor(z / RYG); for (let r = 0; r < 60 && (r < 2 || best > ((r - 1) * RYG) ** 2); r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b += Math.abs(a) === r ? 1 : 2 * r || 1) for (const q of ryGrid.get((gx + a) * 7919 + gz + b) || []) { const dx = q[0] - x, dz = q[1] - z, d = dx * dx + dz * dz; if (d < best) { best = d; y = q[4]; } } return y; };
let medY = null, medP = null;
// 跨線橋の上の分離帯は位置が路面の中心線とそろわないので使わない（地上の分離帯だけ）
const medians = () => medP || (medP = AMA.medians.filter((P) => P.every(([x, z]) => roadY(x, z) < 0.05)));
const medianYs = () => medY || (medY = medians().map((P) => P.map(() => 0)));
// pads：TIME ATTACK のコースが曲がり角の内側を通る所の隅切り（tools/amagasaki_smooth.mjs。交差点ではない）
let discs = null; const junctionDiscs = () => { if (discs) return discs; const up = AMA.roads.flatMap((R) => R.p.filter(elevated)); return (discs = [...AMA.junctions, ...(AMA.pads || [])].filter(([x, z]) => !up.some((q) => Math.abs(q[0] - x) < 3 && Math.hypot(q[0] - x, q[1] - z) < 3))); };
export function amagasakiCorridor() {
  if (corrCache) return corrCache;
  const segs = [], obs = [];
  for (const R of AMA.roads) for (let i = 0; i < R.p.length - 1; i++) {
    const a = R.p[i], b = R.p[i + 1];
    segs.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], hw: Math.min(a[2], b[2]) + 0.6, y: (a[4] + b[4]) / 2, road: 'ama' });
  }
  for (const [x, z, r] of junctionDiscs()) segs.push({ ax: x, az: z, bx: x, bz: z, hw: r, y: 0, road: 'junction' });
  const MY = medianYs();
  medians().forEach((P, m) => { for (let i = 0; i < P.length - 1; i++) obs.push({ ax: P[i][0], az: P[i][1], bx: P[i + 1][0], bz: P[i + 1][1], hw: 0.35, y: (MY[m][i] + MY[m][i + 1]) / 2 }); });
  // 跨線橋の盛土・擁壁（路面の高さ BANK_Y0〜4m の所は地面から路面まで壁。描画の bridge.wall と同じ外縁）と、高い所の橋脚：
  // 地上（y=0）を走る車にだけ効く障害物。並んで走る側道から擁壁の中へすり抜けない・横から乗り上げて飛ばない
  for (const R of AMA.roads) {
    const P = R.p;
    if (!P.some(elevated)) continue;
    let acc = 0;
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], ya = a[4], yb = b[4];
      if (Math.min(ya, yb) >= BANK_Y0 && (ya + yb) / 2 <= 4.2) obs.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], hw: Math.max(a[2], b[2]) + EDGE + 0.15, y: 0 });
      acc += Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (ya > 4 && Math.floor(acc / 24) !== Math.floor((acc - 3) / 24)) obs.push({ ax: a[0], az: a[1], bx: a[0], bz: a[1], hw: 0.8, y: 0 });
    }
  }
  const c = new Corridor(segs, 24, obs);
  // 立体交差：今の路面と高さが LEVEL_TOL 以内の路面だけ走れる（区間は約3m なので坂の途中でも隣の区間とは 0.3m 以内。
  // 側道と跨線橋の坂は、坂の高さが LEVEL_TOL を超えた所から別の路面＝境目は壁）
  c.leveled = true; c.levelTol = LEVEL_TOL;
  c.city = true; // リセットの置き方（physics/cityspot.js）
  return (corrCache = c);
}
// 跨線橋の路面の高さ（Vehicle の ground）。refY＝車体の高さに近い路面を選び、なければ地面（0）
export class AmaGround {
  constructor() {
    this.refY = null; this.lastSurf = null; this.grid = new Map(); this.segs = [];
    for (const R of AMA.roads) for (let i = 0; i < R.p.length - 1; i++) {
      const a = R.p[i], b = R.p[i + 1];
      if (!elevated(a) && !elevated(b)) continue;
      const k = this.segs.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], ya: a[4], yb: b[4], hw: Math.max(a[2], b[2]) + EDGE + 0.15 }) - 1;
      for (let gx = Math.floor((Math.min(a[0], b[0]) - 12) / 20); gx <= Math.floor((Math.max(a[0], b[0]) + 12) / 20); gx++)
        for (let gz = Math.floor((Math.min(a[1], b[1]) - 12) / 20); gz <= Math.floor((Math.max(a[1], b[1]) + 12) / 20); gz++) {
          const key = gx * 7919 + gz; (this.grid.get(key) || this.grid.set(key, []).get(key)).push(k);
        }
    }
  }
  h(x, z) {
    const arr = this.grid.get(Math.floor(x / 20) * 7919 + Math.floor(z / 20));
    if (!arr) return 0;
    const ref = this.refY;
    let best = 0, bs = Infinity; // 橋・盛土の上なら、車体の高さに近い路面（上へは LEVEL_TOL まで、下へは跳ねて浮いた分を見て 2.5m まで）。なければ地面
    for (const k of arr) {
      const s = this.segs[k], dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2));
      const dist = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t);
      if (dist > s.hw) continue;
      const y = s.ya + (s.yb - s.ya) * t;
      if (ref == null || y - ref > LEVEL_TOL || ref - y > 2.5) continue; // 置き直し直後は地面を優先。高さの違う路面（橋の上・下）は選ばない：横から段差を一気に乗り上げない
      if (dist < bs) { bs = dist; best = y; } // 重なる区間のうち一番近い中心線の区間
    }
    return best;
  }
}
// 道路網の折れ線（マップ表示用）
export function amagasakiMapLines() {
  return AMA.roads.map((R) => R.p.map((q) => [q[0], q[1]]));
}
// 道路の一番近い点（地上の道路）と向き
export function amaNearestRoad(x, z) {
  let best = null;
  for (const R of AMA.roads) for (let i = 0; i < R.p.length; i++) {
    const q = R.p[i]; if (elevated(q)) continue;
    const d = Math.hypot(q[0] - x, q[1] - z); if (!best || d < best.d) best = { d, R, i };
  }
  const { R, i } = best, a = R.p[Math.max(0, i - 2)], b = R.p[Math.min(R.p.length - 1, i + 2)];
  return { d: best.d, x: R.p[i][0], z: R.p[i][1], hw: R.p[i][2], h: Math.atan2(b[0] - a[0], b[1] - a[1]) };
}

// 出発地点：一番近い道の左車線の中央（決め方は physics/cityspot.js。リセットと同じ）
export function amaSpawn(x, z, flip = false) {
  const p = amaNearestRoad(x, z), q = citySpot(amagasakiCorridor(), { x: p.x, z: p.z, y: 0, h: p.h + (flip ? Math.PI : 0) }, { ahead: 45 });
  return { ...p, x: q.x, z: q.z, h: q.h, y: q.y ?? 0 };
}

export class AmagasakiWorld {
  constructor(renderer, area = 'amagasaki') {
    this.area = area;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x241f2c);
    this.scene.fog = new THREE.Fog(0x251d26, 180, 1600);
    this.scene.environment = roomEnv(renderer);
    this.scene.environmentIntensity = 0.3;
    this.corridor = amagasakiCorridor();
    this.ground = new AmaGround(); // 平坦（尼崎の市街地は海抜0〜5m）＋跨線橋
    this.poiMarkers = [];
    this.gateMarkers = [];
    this.courseGroup = null;
    this.build();
  }

  build() {
    const S = this.scene, K = this.kit = new CityKit({ scene: S, area: 'amagasaki', roads: AMA.roads, box: AMA.box, gnd: () => 0, lifted: elevated, corridor: this.corridor, medians: medians(), discs: junctionDiscs().map(([x, z, r]) => [x, z, r, 0]), glowDir: [0.8, 0, 0.6] });
    S.add(new THREE.HemisphereLight(0xb2b4be, 0x5a5248, 2.1));
    const moon = new THREE.DirectionalLight(0xc4ccdf, 0.42); moon.position.set(-300, 500, -200); S.add(moon);
    this.buildGround();
    K.surfaces(); K.junctions();
    this.buildRoads();
    K.paint(); K.signals();
    K.markRails(AMA.rails);
    this.buildParks();
    this.buildBuildings();
    this.buildRails();
    K.tick('landmarks');
    this.buildLandmarks();
    K.lights(); K.streetTrees(); K.utility(); K.lots(); K.covers(); K.fill(); K.barriers();
    K.tick('expressway'); this.buildExpressway();
    K.finish(); this.stars = K.dome; this.lightCount = K.lampN; this.buildMs = K.time;
  }
  // 駐車車両の表示（コースを選んだとき＝バトル・TIME ATTACK は隠す）
  get parkedVisible() { return this.kit.parked; }
  set parkedVisible(v) { this.kit.parked = !!v; }

  // ---- 地面（25m 格子・地区ごとの色。路面より 12cm 低い平らな面）----
  buildGround() {
    this.kit.tick('terrain'); const COL = { station: 0xcac6be, residential: 0xc0b8a6, shopping: 0xc4bcb0, factory: 0xb8b2a6 }, [X0, Z0, X1, Z1] = AMA.box, D = 25, B = 16, C = this.kit.C, y = -0.12;
    const col = (g, x, z) => { g.rgb(COL[this.kit.style(x, z)] || COL.residential, 0.9 + 0.2 * hash(x, z)); };
    for (let x0 = X0 - 100; x0 < X1 + 100; x0 += D * B) for (let z0 = Z0 - 100; z0 < Z1 + 100; z0 += D * B) { const g = C.at('terr', x0 + 1, z0 + 1), k = g.n; g.need((B + 1) ** 2, B * B * 6); for (let j = 0; j <= B; j++) for (let i = 0; i <= B; i++) { const x = x0 + i * D, z = z0 + j * D; col(g, x, z); g.v(x, y, z, 0, 1, 0, x / 13, z / 13); } for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) { const a = k + j * (B + 1) + i; g.i3(a, a + B + 1, a + 1); g.i3(a + 1, a + B + 1, a + B + 2); } }
    const far = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0 + 5000, Z1 - Z0 + 5000), new THREE.MeshLambertMaterial({ color: 0x1c1a18 })); far.rotation.x = -Math.PI / 2; far.position.set((X0 + X1) / 2, -0.6, (Z0 + Z1) / 2); this.scene.add(far);
  }

  // ---- 跨線橋の橋桁・高欄・橋脚、中央分離帯（路面・縁石・歩道・柵・区画線は CityKit）----
  buildRoads() {
    this.kit.tick('bridges'); const bridge = new Merge(), rail = new Merge(), median = new Merge();
    for (const R of AMA.roads) {
      const P = R.p, Y = (i) => P[i][4], HW = (i) => P[i][2]; if (!P.some(elevated)) continue;
      const outer = (i) => HW(i) + EDGE;
      for (const sd of [-1, 1]) {
        rail.wall(P, (i) => sd * (outer(i) + 0.1), (i) => Y(i), (i) => Y(i) + (Y(i) > RAMP_Y ? 1.1 : 0));
        bridge.wall(P, (i) => sd * (outer(i) + 0.15), (i) => (Y(i) > 4 ? Y(i) - 1.3 : -0.2), (i) => Y(i));
      }
      bridge.ribbon(P, (i) => outer(i) + 0.15, (i) => (Y(i) > 4 ? Y(i) - 1.3 : -0.2));
      let acc = 0;
      for (let i = 0; i < P.length - 1; i++) {
        acc += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
        if (Y(i) > 4 && Math.floor(acc / 24) !== Math.floor((acc - 3) / 24)) bridge.box(P[i][0], 0, P[i][1], 1.6, Y(i) - 1.3, 1.6, Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]));
      }
    }
    const MY = medianYs();
    medians().forEach((P, m) => { const Y = (i) => MY[m][i]; median.ribbon(P, 0.35, (i) => Y(i) + 0.2); median.wall(P, () => 0.35, Y, (i) => Y(i) + 0.2); median.wall(P, () => -0.35, Y, (i) => Y(i) + 0.2); });
    this.scene.add(bridge.mesh(new THREE.MeshLambertMaterial({ color: 0x8c8b87 })), rail.mesh(new THREE.MeshLambertMaterial({ color: 0xa8a9a8 })), median.mesh(new THREE.MeshLambertMaterial({ color: 0x9a9a96 })));
  }

  // ---- 公園（芝生・植え込みの木）：潮江公園・近松公園・上坂部西公園 ----
  buildParks() {
    this.kit.tick('parks'); const K = this.kit;
    const parks = [[AMA_PLACES.shioePark.x + 25, AMA_PLACES.shioePark.z - 20, 62], [AMA_PLACES.chikamatsu.x, AMA_PLACES.chikamatsu.z, 58], [AMA_LM.kamisakabe_w_park[0], AMA_LM.kamisakabe_w_park[1] + 10, 45],
      [AMA_PLACES.ryokuyu.x, AMA_PLACES.ryokuyu.z, 52], [AMA_PLACES.inori.x, AMA_PLACES.inori.z, 34]];
    for (const [x, z, r] of parks) { const g = K.C.at('terr', x, z), k = g.n; g.need(33, 96); g.rgb(0x6f8c4c); g.v(x, -0.05, z, 0, 1, 0, x / 9, z / 9); for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; g.v(px, -0.05, pz, 0, 1, 0, px / 9, pz / 9); } for (let i = 0; i < 32; i++) g.i3(k, k + 1 + ((i + 1) % 32), k + 1 + i); }
    // 公園の中には駐車場や物置を置かない
    for (const [x, z, r] of parks) for (let a = -r; a <= r; a += 2) for (let b = -r; b <= r; b += 2) if (a * a + b * b < r * r && !(K.look(x + a, z + b) & 18)) K.mark(x + a, z + b, 8);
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

  addTrees(list) { for (const [x, z, h] of list) if (!(this.kit.look(x, z) & 65)) this.kit.tree(x, z, h, -0.1); }

  // ---- 鉄道と踏切（render/cityRail.js）。北東の新幹線は高架。追悼の場の近くは踏切の設備を描かない ----
  buildRails() { const I = AMA_PLACES.inori; this.crossings = buildRails(this.kit, AMA.rails, { up: (R) => R[0][0] > 930 && R[0][1] < 0, top: 11.5, quiet: (x, z) => Math.hypot(x - I.x, z - I.z) < 110 }); }

  // ---- 名神高速の高架橋：床版・桁・橋脚と、高い防音壁（支柱と曲がった上端）・照明の柱 ----
  buildExpressway() {
    const K = this.kit, C = K.C, Y = 11, E = AMA.expressway.filter((L) => L.length > 1), pt = E.flatMap((L, i) => L.map((p) => [p[0], p[1], i]));
    const other = (x, z, i) => pt.some((p) => p[2] !== i && Math.abs(p[0] - x) < 7 && Math.hypot(p[0] - x, p[1] - z) < 7);
    E.forEach((L, li) => {
      let acc = 0; for (let i = 0; i < L.length - 1; i++) {
        const [ax, az] = L[i], [bx, bz] = L[i + 1], len = Math.hypot(bx - ax, bz - az); if (len < 0.1) continue; const tx = (bx - ax) / len, tz = (bz - az) / len, rx = -tz, rz = tx, n = Math.max(1, Math.ceil(len / 8));
        for (let k = 0; k < n; k++) {
          const d0 = (len * k) / n, d1 = (len * (k + 1)) / n, x0 = ax + tx * d0, z0 = az + tz * d0, x1 = ax + tx * d1, z1 = az + tz * d1, g = C.at('big', x0, z0), P = (o, h, e) => (e ? [x1 + rx * o, h, z1 + rz * o] : [x0 + rx * o, h, z0 + rz * o]), q = (o0, h0, o1, h1, a, b, c) => g.quad(...P(o0, h0, 0), ...P(o0, h0, 1), ...P(o1, h1, 1), ...P(o1, h1, 0), a, b, c);
          g.rgb(0x77777a); q(-5.6, Y, 5.6, Y, 0, 1, 0); g.rgb(0x77756f); q(-5.6, Y - 1.7, 5.6, Y - 1.7, 0, -1, 0);
          for (const sd of [-1, 1]) {
            const O = 5.6 * sd, X = rx * sd, Z = rz * sd, mx = (x0 + x1) / 2 + X * 9, mz = (z0 + z1) / 2 + Z * 9; g.rgb(0x8e8c86); q(O, Y - 1.7, O, Y + 0.9, X, 0, Z); q(O - 0.25 * sd, Y, O - 0.25 * sd, Y + 0.9, -X, 0, -Z); q(O, Y + 0.9, O - 0.25 * sd, Y + 0.9, 0, 1, 0); if (other(mx, mz, li)) continue;
            const w = O - 0.1 * sd; for (let r = 0; r < 4; r++) { g.rgb(r === 2 ? 0x8fa8ae : 0xa6aca4, 0.86 + 0.1 * (r % 2)); for (const s of [1, -1]) q(w + s * sd * 0.05, Y + 0.9 + r * 0.8, w + s * sd * 0.05, Y + 1.66 + r * 0.8, X * s, 0, Z * s); } g.rgb(0xa6aca4, 0.8); for (const s of [1, -1]) q(w + s * sd * 0.05, Y + 4.1, w - 0.8 * sd + s * sd * 0.05, Y + 4.8, X * s * 0.66, 0.75 * s, Z * s * 0.66); g.rgb(0x5e6466); const a = P(w + 0.12 * sd, 0, 0); g.box(a[0], Y + 0.5, a[2], 0.16, 3.7, 0.16, Math.atan2(X, Z));
          }
          const N = Math.floor((acc + d1) / 32) > Math.floor((acc + d0) / 32); if (N) { this.corridor.levelY = 0; if (this.corridor.query(x0, z0).d > 1.8) { g.rgb(0x8e8c86); const rot = Math.atan2(tx, tz); g.box(x0, -0.2, z0, 2.6, Y - 3.2, 2.2, rot); g.box(x0, Y - 3.0, z0, 10, 1.4, 2.2, rot, true); } g.rgb(0x9a9ea2); const s = Math.floor((acc + d1) / 32) % 2 ? 1 : -1, a = P(5.2 * s, 0, 0); g.cyl(a[0], Y, a[2], 0.13, 0.09, 9, 6); g.beam(a[0], Y + 9, a[2], a[0] - rx * s * 2.6, Y + 9.3, a[2] - rz * s * 2.6, 0.1); const e = C.at('glow', x0, z0); e.rgb(0xffc070); e.box(a[0] - rx * s * 2.8, Y + 9.2, a[2] - rz * s * 2.8, 0.35, 0.12, 0.9, Math.atan2(rx, rz)); K.haloAt(a[0] - rx * s * 2.8, Y + 9.1, a[2] - rz * s * 2.8, 0xffb060, 0.9); }
        }
        acc += len;
      }
    });
  }

  // ---- 建物（外形を押し出し。窓の明かり）。300m四方ごとにまとめる ----
  buildBuildings() {
    const bin = typeof atob === 'function' ? atob(AMA.buildings.data) : Buffer.from(AMA.buildings.data, 'base64').toString('binary');
    const n = bin.length / 4, I = new Int32Array(n);
    for (let k = 0; k < n; k++) I[k] = bin.charCodeAt(4 * k) | (bin.charCodeAt(4 * k + 1) << 8) | (bin.charCodeAt(4 * k + 2) << 16) | (bin.charCodeAt(4 * k + 3) << 24);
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
      // バッティングセンター（専用のモデル）と重なる建物は置かない
      { const P = AMA_PLACES.shalom; if (pts.some(([x, z]) => Math.abs(x - P.x) < 17 && Math.abs(z - P.z) < 15)) continue; }
      this.bldList.push({ t, cx, cz, h, base: 0, pts, style: districtOf('amagasaki', cx, cz).style });
    }
    this.platforms = []; const list = this.bldList = this.bldList.filter((B) => stationFilter(B, this.platforms)), K = this.kit; for (const B of list) { K.rasterPoly(B.pts, 1); B.noOcc = true; }
    K.noAds = (x, z) => Math.hypot(x - AMA_PLACES.hospital.x, z - AMA_PLACES.hospital.z) < 75; markStation(K); { const P = AMA_PLACES.inori, L = AMA_PLACES.shalom; for (const B of list) if (this.mallNear(B.cx, B.cz) < 26) { B.style = 'shopping'; if (B.t !== 1 && B.h < 11) B.kind = 'shophouse', B.h = Math.max(B.h, 6.4); } for (const Q of K.net.links) if (this.mallNear(Q.mx, Q.mz) < 11) Q.style = 'shopping'; this.show = buildShow(K, list); infill(K, list, (x, z) => Math.hypot(x - P.x, z - P.z) < 90 || Math.hypot(x - L.x, z - L.z) < 40 || Math.hypot(x - 180, z - 825) < 34 || Math.hypot(x - 160, z - 950) < 60); }
    this.buildingCount = buildCity(this.kit, list); this.bldList = null;
  }

  // 看板（両面）
  sign(text, x, y, z, rot, w = 10, h = 1.6, color = '#fff', bg = 'rgba(10,14,30,0.92)', glow = '#33e1ff') {
    const mat = signMat(textSprite(text, color, bg, Math.min(92, Math.floor(960 / Math.max(1, text.length))), glow));
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    s.position.set(x, y, z); s.rotation.y = rot; this.scene.add(s);
    return s;
  }
  // 一番近い道路の点と向き
  nearCourse(x, z) { return amaNearestRoad(x, z); }

  // ---- ランドマーク ----
  buildLandmarks() {
    const S = this.scene, L = AMA_PLACES;
    const facing = (P) => { const c = this.nearCourse(P.x, P.z); return Math.atan2(c.x - P.x, c.z - P.z); };
    // JR尼崎駅：橋上駅舎・ホーム・北口のロータリー（render/amaStation.js）
    this.stationFront(); buildStation(this.kit, S, this.platforms);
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
    // バッティングセンター：手前に入口の建物、奥に鉄骨の柱とネットの打席（夜間照明）
    {
      const P = { ...L.shalom }, rot = facing(P), K = this.kit; Object.assign(P, K.clear.fit(P.x, P.z, rot, -15.5, 15.5, -19, 9)); // 道から離れた一番近い所へ
      const X = Math.sin(rot), Z = Math.cos(rot), at = (a, d) => [P.x + Z * a + X * d, P.z - X * a + Z * d], g = K.C.at('big', P.x, P.z), e = K.C.at('glow', P.x, P.z), N = K.C.at('net', P.x, P.z), T = K.C.at('two', P.x, P.z), box = (G, a, y, d, w, h, t, b) => { const p = at(a, d); G.box(p[0], y, p[1], w, h, t, rot, b); };
      g.rgb(0xcfc8ba); box(g, 0, -0.1, 3.4, 26, 4.6, 7); g.rgb(0x2c4a6a); box(g, 0, 4.5, 3.4, 26.4, 0.7, 7.4); g.rgb(0x6a6e70); box(g, 0, 5.2, 3.4, 25.6, 0.15, 6.8); g.rgb(0x3a3e42); box(g, 0, -0.1, 6.93, 26, 0.7, 0.08);
      for (const [a, w] of [[-9, 6], [7.5, 9]]) { e.rgb(0xffe8c0, 0.8); box(e, a, 0.95, 6.92, w, 2.3, 0.06); g.rgb(0x4a5056); for (let q = -w / 2; q <= w / 2 + 0.01; q += w / 4) box(g, a + q, 0.9, 6.96, 0.12, 2.4, 0.1); box(g, a, 2.45, 6.96, w, 0.08, 0.1); } // 窓
      e.rgb(0xfff4dc, 0.95); box(e, -1.4, 0, 6.92, 4.2, 2.9, 0.06); g.rgb(0x4a5056); for (const q of [-3.5, -1.4, 0.7]) box(g, q, 0, 6.97, 0.14, 2.95, 0.12); g.rgb(0xb8402c); box(g, -1.4, 3.05, 7.7, 5.4, 0.28, 1.7, true); // 入口とひさし
      for (let k = 0; k < 3; k++) { g.rgb([0xb01c1c, 0xe0e4e8, 0x1c4a98][k]); box(g, 3.2 + k * 1.15 - 1.4, 0, 7.4, 1.05, 1.85, 0.7); e.rgb(0xf4faff, 0.8); box(e, 1.8 + k * 1.15, 0.85, 7.77, 0.85, 0.85, 0.04); }
      const D0 = -0.1, D1 = -18, W2 = 14.6, H = 12.5; g.rgb(0x4e8068); box(g, 0, -0.1, (D0 + D1) / 2, 2 * W2, 0.13, D0 - D1); // 人工芝
      const pole = (a, d) => { g.rgb(0x6a7a72); const p = at(a, d); g.cyl(p[0], 0, p[1], 0.17, 0.12, H, 6); }; for (let a = -W2; a <= W2 + 0.1; a += W2 / 2) { pole(a, D1); pole(a, D0); } for (const d of [D1 * 0.33, D1 * 0.66]) { pole(-W2, d); pole(W2, d); }
      const net = (a0, d0, a1, d1, y0, y1, nx, nz) => { const p = at(a0, d0), q = at(a1, d1), l = Math.hypot(q[0] - p[0], q[1] - p[1]); N.rgb(0x5a9a74); N.quad(p[0], y0, p[1], q[0], y0, q[1], q[0], y1, q[1], p[0], y1, p[1], nx, 0.2, nz, 0, 0, l * 0.55, (y1 - y0) * 0.55); T.rgb(0x7a8a82); for (const y of [y0, (y0 + y1) / 2, y1]) T.quad(p[0], y, p[1], q[0], y, q[1], q[0], y + 0.12, q[1], p[0], y + 0.12, p[1], nx, 0.2, nz); };
      net(-W2, D1, W2, D1, 0.2, H, X, Z); net(-W2, D0, -W2, D1, 0.2, H, Z, -X); net(W2, D0, W2, D1, 0.2, H, -Z, X); net(-W2, D0, W2, D0, 5.3, H, X, Z); { const A = at(-W2, D0), B = at(W2, D0), C2 = at(W2, D1), D = at(-W2, D1); N.rgb(0x5a9a74); N.quad(A[0], H, A[1], B[0], H, B[1], C2[0], H, C2[1], D[0], H, D[1], 0, 1, 0, 0, 0, 16, 10); }
      for (const a of [-W2, 0, W2]) { const p = at(a, D0); e.rgb(0xf8fcff); e.box(p[0], H + 0.2, p[1], 2.2, 0.55, 0.25, rot); K.haloAt(p[0], H + 0.4, p[1], 0xeaf4ff, 0.5); } K.pool(...at(0, -9), Z, -X, 34, 24, 0xe4f4ea, 0.4, 0); K.pool(...at(0, 9.5), Z, -X, 28, 8, 0xffe8c8, 0.4, 0);
      this.sign('バッティングセンター シャロン', ...((p) => [p[0], 6.6, p[1]])(at(0, 6.9)), rot, 15, 2, '#fff', 'rgba(24,44,70,0.97)', '#ffd24a');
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
      const board = new THREE.Mesh(new THREE.PlaneGeometry(7, 1.8), signMat(textSprite('山手幹線  ← 園田  塚口 →', '#fff', 'rgba(0,70,160,0.97)', 84, '#7fb2ff')));
      board.position.y = 7.4; g.add(board);
      g.position.set(c.x, 0, c.z); g.rotation.y = c.h; S.add(g);
    }
  }

  // 一番近い走れる道の点（網の上）
  onRoad(x, z) {
    let b = null, bd = 1e9; for (const L of this.kit.net.links) for (let i = 0; i < L.n; i++) { const q = L.P[i], d = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (d < bd && !L.up[i]) { bd = d; b = [L, L.s[i]]; } }
    const p = this.kit.net.at(b[0], b[1]); return { ...p, L: b[0], s: b[1], tx: p.nz, tz: -p.nx, d: Math.sqrt(bd) };
  }
  // 駅前：バス停（上屋・ベンチ・時刻表の灯り）と背の高い照明
  stationFront() {
    const K = this.kit, S = AMA_PLACES.station; let n = 0; this.busStops = [];
    for (const L of K.net.links) {
      if (L.inner || L.anyUp || Math.hypot(L.mx - S.x, L.mz - S.z) > 190 || L.len < 22) continue;
      for (const sd of [-1, 1]) {
        if (n >= 7) return; const s = L.len / 2, p = K.net.at(L, s), o = p.hw + EDGE + 1.5, x = p.x + p.nx * sd * o, z = p.z + p.nz * sd * o, X = -p.nx * sd, Z = -p.nz * sd, tx = p.nz, tz = -p.nx, rot = Math.atan2(X, Z); if (!(p.bits & (sd < 0 ? 1 : 2)) || p.wk < 2.4) continue; this.corridor.levelY = 0; if (this.corridor.query(x, z).d < 0.9 || [-4, 0, 4].some((a) => K.look(x + tx * a, z + tz * a) & 9)) continue;
        const g = K.C.at('tree', x, z), e = K.C.at('glow', x, z), at = (a, d) => [x + tx * a + X * d, z + tz * a + Z * d]; g.rgb(0x5a6066); for (const a of [-3.6, 0, 3.6]) { const q = at(a, -0.5); g.box(q[0], 0.1, q[1], 0.12, 2.5, 0.12, rot); } g.rgb(0x3e5a78); g.box(x, 2.6, z, 8.2, 0.14, 2.0, rot, true); e.rgb(0xf4f8ff); for (const a of [-2, 2]) { const q = at(a, 0); e.box(q[0], 2.52, q[1], 1.6, 0.07, 0.14, rot); } g.rgb(0x8a5a34); { const q = at(-1.6, -0.35); g.box(q[0], 0.5, q[1], 2.6, 0.1, 0.42, rot); } { const q = at(4.6, 0.4); g.rgb(0xd8dcde); g.cyl(q[0], 0.1, q[1], 0.05, 0.05, 2.4, 5); e.rgb(0x2a6ad8); e.cyl(q[0], 2.35, q[1], 0.32, 0.32, 0.5, 10, true); e.rgb(0xf4f6f0, 0.8); e.box(q[0], 1.1, q[1], 0.5, 0.9, 0.06, rot); } K.pool(x + X * 1.5, z + Z * 1.5, tx, tz, 13, 9, 0xeaf2ff, 0.42); for (const a of [-4, -2, 0, 2, 4]) K.mark(...at(a, 0), 8); this.busStops.push([x, z]); n++;
      }
    }
  }
  mallNear(x, z) { let b = 1e9; for (const P of [AMA_PLACES.aming, AMA_PLACES.shimosakabe]) for (let k = 0; k < P.street.length - 1; k++) { const [ax, az] = P.street[k], [bx, bz] = P.street[k + 1], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); b = Math.min(b, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return b; }
  // 商店街：通りにかかるアーケード（かまぼこ形の屋根・梁・蛍光灯の列・吊り看板）と、両端の名前の入ったゲート
  buildStreetMall(P) {
    const K = this.kit, C = K.C, near = (x, z) => { let b = 1e9; for (let k = 0; k < P.street.length - 1; k++) { const [ax, az] = P.street[k], [bx, bz] = P.street[k + 1], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); b = Math.min(b, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return b; };
    let m = 0; const bn = new Geo();
    for (const L of K.net.links) {
      if (L.inner || L.anyUp || L.len < 12 || L.hw > 5 || near(L.mx, L.mz) > 11 || near(L.P[0][0], L.P[0][1]) > 14 || near(L.P[L.n - 1][0], L.P[L.n - 1][1]) > 14) continue; const n = Math.max(1, Math.round((L.len - 3) / 6)), d = (L.len - 3) / n;
      for (let k = 0; k < n; k++) {
        const A = K.net.at(L, 1.5 + k * d), B = K.net.at(L, 1.5 + (k + 1) * d), wa = A.hw + EDGE + 1.0, wb = B.hw + EDGE + 1.0, g = C.at('two', A.x, A.z), t = C.at('tree', A.x, A.z), e = C.at('glow', A.x, A.z), N = 6, pt = (q, w, u, lift = 0) => [q.x + q.nx * w * u, 5.7 + 2.0 * Math.sqrt(Math.max(0, 1 - u * u * 0.98)) + lift, q.z + q.nz * w * u];
        for (let j = 0; j < N; j++) { const u0 = -1 + (2 * j) / N, u1 = -1 + (2 * (j + 1)) / N, um = (u0 + u1) / 2; g.rgb(j === 2 || j === 3 ? 0xd8dcd4 : 0xb8c4bc, 1); g.quad(...pt(A, wa, u0), ...pt(B, wb, u0), ...pt(B, wb, u1), ...pt(A, wa, u1), -A.nx * um * 0.7, -0.8, -A.nz * um * 0.7); t.rgb(0xd4d8d6); t.beam(...pt(A, wa, u0, -0.06), ...pt(A, wa, u1, -0.06), 0.14); }
        t.rgb(0xc8ccca); t.beam(...pt(A, wa, -1, 0), ...pt(A, wa, 1, 0), 0.12); for (const sd of [-1, 1]) { const x = A.x + A.nx * wa * sd, z = A.z + A.nz * wa * sd; t.beam(...pt(A, wa, sd), ...pt(B, wb, sd), 0.16); this.corridor.levelY = 0; if (this.corridor.query(x, z).d > 0.2) { K.posts.push([x, z, 0, 'arcade']); t.box(x, 0, z, 0.22, 5.8, 0.22, Math.atan2(A.nx, A.nz)); K.mark(x, z, 8); } }
        for (const u of [-0.45, 0.45]) { e.rgb(0xfff4dc); e.beam(...pt(A, wa, u, -0.35), ...pt(B, wb, u, -0.35), 0.11); } K.pool((A.x + B.x) / 2, (A.z + B.z) / 2, A.nz, -A.nx, d * 2.1, 2 * wa + 5, 0xfff0d8, 0.22);
        if (k % 2 === 1) for (const u of [-0.5, 0, 0.5]) { const q = pt(A, wa, u), w = 0.62, tt = m++ % 5; for (const s of [1, -1]) bn.quad(q[0] - A.nx * w * s + A.nz * 0.01 * s, 4.75, q[2] - A.nz * w * s - A.nx * 0.01 * s, q[0] + A.nx * w * s + A.nz * 0.01 * s, 4.75, q[2] + A.nz * w * s - A.nx * 0.01 * s, q[0] + A.nx * w * s + A.nz * 0.01 * s, 6.0, q[2] + A.nz * w * s - A.nx * 0.01 * s, q[0] - A.nx * w * s + A.nz * 0.01 * s, 6.0, q[2] - A.nz * w * s - A.nx * 0.01 * s, -A.nz * s, 0, A.nx * s, tt / 5, 0, (tt + 1) / 5, 1); } // 文字入りの垂れ幕（両面とも正しく読める）
        // 建物のデータがない側：薄い店を並べて通りをふさぐ
        for (const sd of [-1, 1]) { const M = K.net.at(L, 1.5 + (k + 0.5) * d), nx = M.nx * sd, nz = M.nz * sd, o = M.hw + EDGE + 2.0, at = (a, e2) => [M.x + nx * (o + e2) + M.nz * a, M.z + nz * (o + e2) - M.nx * a]; let ok = true; for (const a of [-0.45, 0, 0.45]) for (const e2 of [0.3, 1.4, 2.6]) { const p = at(a * d, e2); if (K.look(p[0], p[1]) & 87 || this.corridor.query(p[0], p[1]).d < 1) ok = false; } if (!ok) continue; const S2 = K.shops.by.shopping, p = at(0, 0), id = pickShop(K, S2, S2[Math.floor(hash(p[0], p[1]) * S2.length)], p[0], p[1]); stall(K, p[0], p[1], -nx, -nz, d - 0.1, id >= 0 ? id : S2[(k * 7) % S2.length]); for (let a = -0.5; a <= 0.5; a += 0.25) for (const e2 of [0.4, 1.6]) K.mark(...at(a * d, e2), 1); }
      }
      this.arcadeN = (this.arcadeN || 0) + n;
    }
    if (bn.m) { const map = canvasTex(640, 128, (c) => { [['大売出し', '#c8402c', '#fff'], ['ようこそ', '#2c7a58', '#ffe9a8'], ['お買得', '#d09a28', '#5a1408'], ['新鮮 毎日', '#2c5a9a', '#fff'], ['夜市', '#8a3a7a', '#ffe9a8']].forEach(([s, bg, fg], k) => { c.fillStyle = bg; c.fillRect(k * 128, 0, 128, 128); c.strokeStyle = fg; c.lineWidth = 4; c.strokeRect(k * 128 + 7, 7, 114, 114); c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; const n = s.replace(' ', ''), r = n.length > 2 ? [n.slice(0, 2), n.slice(2)] : [n]; c.font = `900 ${r.length > 1 ? 50 : 54}px sans-serif`; r.forEach((q, j) => c.fillText(q, k * 128 + 64, r.length > 1 ? 37 + j * 54 : 66, 108)); }); }, false); K.C.add(new THREE.Mesh(bn.build(), new THREE.MeshBasicMaterial({ map, color: 0xd0d0d0 })), 260); }
    for (const q of [P.street[0], P.street.at(-1)]) {
      const p = K.clear.gate((x, z) => this.onRoad(x, z), q[0], q[1], (h) => [h + 1.7]), w = p.hw + 1.7, g = C.at('tree', p.x, p.z), rot = Math.atan2(-p.nz, p.nx); g.rgb(0xb03a28); for (const sd of [-1, 1]) g.box(p.x + p.nx * w * sd, 0, p.z + p.nz * w * sd, 0.45, 6.4, 0.45, rot); g.box(p.x, 6.2, p.z, 2 * w + 1, 0.35, 0.5, rot, true); g.box(p.x, 8.0, p.z, 2 * w + 1.4, 0.25, 0.8, rot, true);
      const bm = new THREE.MeshBasicMaterial({ map: textSprite(P.name, '#fff', 'rgba(150,40,30,0.98)', 92, '#ffb347') }), W = Math.min(10, 2 * w); for (const s of [-1, 1]) { const b = new THREE.Mesh(new THREE.PlaneGeometry(W, 1.45), bm); b.position.set(p.x + p.tx * 0.3 * s, 7.28, p.z + p.tz * 0.3 * s); b.rotation.y = Math.atan2(p.tx * s, p.tz * s); C.add(b, 700); b.updateMatrix(); b.updateMatrixWorld(); } K.haloAt(p.x, 7.3, p.z, 0xffb060, 0.6);
    }
  }

  // タコの滑り台（赤い頭・足のスロープ・目）
  buildOctopus() {
    const P = AMA_PLACES.shioePark;
    const c = this.nearCourse(P.x - 30, P.z - 40);
    // コースの内側（公園側）へ 14m
    const dx = P.x - c.x, dz = P.z - c.z, l = Math.hypot(dx, dz) || 1;
    const { x, z } = this.kit.clear.fit(c.x + (dx / l) * 16, c.z + (dz / l) * 16, 0, -8.5, 8.5, -8.5, 8.5); // 足が道に出ない所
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
    this.kit.pool(x, z, 1, 0, 26, 26, 0xffe0c0, 0.4, 0); this.kit.lamp('globe', x + 6, z + 5, -0.7, -0.7, 0);
    g.position.set(x, 0, z); this.scene.add(g);
    this.octopus = { x, z };
  }

  // スタート／フィニッシュライン（コースを選んだとき）
  setCourse(path) {
    this.parkedVisible = !path;
    if (this.courseGroup) { this.scene.remove(this.courseGroup); this.courseGroup = null; }
    if (!path || !path.C) return;
    const C = path.C, g = new THREE.Group();
    // コースの外へ出る脇道・交差点の入口（道路網の上では開いている所）に、赤白のバリア（見えない壁の位置に合わせる）
    {
      const corr = this.corridor, bar = new Merge(), N = C.n, posts = [];
      for (const sd of [-1, 1]) {
        const open = [];
        for (let i = 0; i < N; i++) {
          const nx = C.tz[i] * sd, nz = -C.tx[i] * sd, o = C.hw[i] + 0.15; // 右手方向 = (tz, -tx)
          corr.levelY = C.y[i];
          open.push(C.y[i] < 0.3 && corr.query(C.x[i] + nx * (o + 1.2), C.z[i] + nz * (o + 1.2)).d < -0.3); // 橋の上は高欄があるので置かない
        }
        for (let i = 0; i < N; i++) {
          if (!open[i] || !open[(i + 1) % N]) continue;
          const j = (i + 1) % N, o = sd * (C.hw[i] + 0.15), oj = sd * (C.hw[j] + 0.15);
          const ax = C.x[i] + C.tz[i] * o, az = C.z[i] - C.tx[i] * o, bx = C.x[j] + C.tz[j] * oj, bz = C.z[j] - C.tx[j] * oj;
          const v0 = bar.pos.length / 3, l = Math.hypot(bx - ax, bz - az);
          bar.pos.push(ax, 0, az, bx, 0, bz, bx, 0.9, bz, ax, 0.9, az); bar.uv.push(0, 0, l / 2, 0, l / 2, 1, 0, 1); bar.idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
        }
      }
      if (bar.pos.length) {
        const stripe = canvasTex(64, 32, (g, w, h) => { for (let k = 0; k < 2; k++) { g.fillStyle = k ? '#f4f4f4' : '#d8282a'; g.fillRect(k * 32, 0, 32, h); } }, false);
        stripe.wrapS = THREE.RepeatWrapping;
        g.add(bar.mesh(new THREE.MeshLambertMaterial({ map: stripe, emissive: 0x301010 })));
      }
    }
    const x = C.x[0], z = C.z[0], h = Math.atan2(C.tx[0], C.tz[0]), w = C.hw[0] * 2;
    const chk = canvasTex(256, 32, (c) => { for (let a = 0; a < 32; a++) for (let b = 0; b < 4; b++) { c.fillStyle = (a + b) % 2 ? '#111' : '#eee'; c.fillRect(a * 8, b * 8, 8, 8); } }, false);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.2), new THREE.MeshBasicMaterial({ map: chk }));
    line.rotation.x = -Math.PI / 2; line.rotation.z = h; line.position.set(x, C.y[0] + 0.06, z); g.add(line);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(8, w), 1.2), signMat(textSprite('START / FINISH', '#fff', 'rgba(0,0,0,0.9)', 100, '#33e1ff')));
    board.position.set(x, 5.6, z); board.rotation.y = h + Math.PI; g.add(board);
    const post = new THREE.MeshLambertMaterial({ color: 0x888c94 });
    for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.25, 6, 0.25), post); p.position.set(x + Math.cos(h) * sd * (w / 2 + 0.8), 3, z - Math.sin(h) * sd * (w / 2 + 0.8)); g.add(p); }
    this.scene.add(g); this.courseGroup = g;
  }

  update(t = 0) { this.kit.update(t); }
}
