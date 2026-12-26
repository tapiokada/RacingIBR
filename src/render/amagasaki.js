// 尼崎タウン（JR尼崎駅北口〜潮江〜上坂部・塚口・次屋）の夜景シーン
// 道路（国土地理院の道路中心線から。路面・歩道・区画線）、建物（基盤地図情報の外形を押し出し。高さは推定）、
// 鉄道（JR神戸線・福知山線。塚口付近は高架）、名神高速の高架橋、道路照明、ランドマーク（施設名は架空）
import * as THREE from 'three';
import AMA from '../data/amagasaki.js';
import { Corridor } from '../physics/track.js';
import { canvasTex, textSprite, signMat, rng } from './world.js';
import { CityKit } from './cityDetail.js';
import { buildCity, vending } from './cityBuild.js';
import { buildRails } from './cityRail.js';
import { Geo, hash } from './cityGeo.js';
import { districtOf } from '../data/cityDistricts.js';
import { citySpot } from '../physics/cityspot.js';
import { roomEnv } from './roomEnv.js';
import REAL from '../data/amagasaki_real.js';
import { RealCity } from './cityReal.js';
import { buildAmaReal, paintParks } from './amaReal.js';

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
    // 実在のデータ（data/amagasaki_real.js）どおりに、地面・建物・木・駐車場を描く（render/cityReal.js・amaReal.js）
    const R = (this.real = new RealCity(K, REAL)); paintParks(R); R.groundMaterial();
    this.buildGround();
    K.surfaces(); K.junctions();
    this.buildRoads();
    K.paint(); K.signals();
    K.markRails(AMA.rails);
    this.buildBuildings();
    this.buildRails();
    K.tick('landmarks');
    this.buildLandmarks();
    K.lights(); R.trees(() => -0.1); K.utility(); R.street(() => -0.12, vending); R.parking(() => -0.12);
    K.tick('expressway'); this.buildExpressway();
    K.finish(); this.stars = K.dome; this.lightCount = K.lampN; this.buildMs = K.time;
  }
  // 駐車車両の表示（コースを選んだとき＝バトル・TIME ATTACK は隠す）
  get parkedVisible() { return this.kit.parked; }
  set parkedVisible(v) { this.kit.parked = !!v; }

  // ---- 地面（25m 格子・地区ごとの色。路面より 12cm 低い平らな面）----
  buildGround() {
    this.kit.tick('terrain'); const COL = { station: 0xcac6be, residential: 0xc0b8a6, shopping: 0xc4bcb0, factory: 0xb8b2a6 }, [X0, Z0, X1, Z1] = AMA.box, D = 25, B = 16, C = this.kit.C, y = -0.12;
    const col = (g) => g.rgb(0xffffff); void COL; void hash; // 色は地面の種類の格子から（cityReal.js）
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
<<<<<<< HEAD
    const bin = atob((REAL.buildings || AMA.buildings).data), n = bin.length >> 2, b = new Uint8Array(n * 4); for (let k = 0; k < b.length; k++) b[k] = bin.charCodeAt(k); const I = new Int32Array(b.buffer), K = this.kit, list = [];
    for (let k = 0, id = 0; k < n; id++) {
      const t = I[k], h = I[k + 1] / 10, m = I[k + 2]; k += 3; const pts = []; let cx = 0, cz = 0, x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let j = 0; j < m; j++, k += 2) { const x = I[k] / 10, z = I[k + 1] / 10; pts.push([x, z]); cx += x / m; cz += z / m; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const B = { t, h, base: 0, pts, cx, cz, x0, x1, z0, z1, style: districtOf('amagasaki', cx, cz).style, R: this.real.building(id), noOcc: true }; if ((x1 - x0) * (z1 - z0) < 700 && Math.abs(cx - 203) < 40 && pts.some((p) => this.shimosakabe(p[0], p[1]) < 7)) { B.mall = true; if (h > 4.5 && (x1 - x0) * (z1 - z0) < 400) B.kind = 'shophouse'; } K.rasterPoly(pts, 1); list.push(B);
=======
    const bin = typeof atob === 'function' ? atob(AMA.buildings.data) : Buffer.from(AMA.buildings.data, 'base64').toString('binary');
    const n = bin.length / 4, I = new Int32Array(n);
    for (let k = 0; k < n; k++) I[k] = bin.charCodeAt(4 * k) | (bin.charCodeAt(4 * k + 1) << 8) | (bin.charCodeAt(4 * k + 2) << 16) | (bin.charCodeAt(4 * k + 3) << 24);
    this.bldList = [];
    let k = 0;
    while (k < n) {
      const t = I[k], h0 = I[k + 1] / 10, m = I[k + 2]; k += 3;
      const pts = []; for (let j = 0; j < m; j++) { pts.push([I[k] / 10, I[k + 1] / 10]); k += 2; }
      if (m < 3) continue; // 点数 0：道に重なって残らなかった物の印（順番と数は amagasaki_real.js と同じに保つ）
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
>>>>>>> worktree-agent-ab661674ef876aa7a
    }
    this.buildingCount = buildCity(K, list); this.realInfo = buildAmaReal(K, this.real, list);
  }
  // 下坂部商店街の通りからの距離
  shimosakabe(x, z) { let b = 1e9; const S = AMA_PLACES.shimosakabe.street; for (let k = 0; k < 1; k++) { const [ax, az] = S[k], [bx, bz] = S[k + 1], dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); b = Math.min(b, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return b; }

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
    this.buildOctopus(); // 潮江公園のタコの滑り台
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
  // タコの滑り台（赤い頭・足のスロープ・目）
  buildOctopus() {
    // 航空写真で赤い（色のあせた）遊具の見える所：大きさは約 8m、足は北と南東へ長く伸びる
    const { x, z } = this.kit.clear.fit(54, 84.5, 0, -4.2, 4.2, -4.2, 4.2), C = this.kit.C, g = C.at('two', x, z), RED = 0xc4545a, y = -0.12, eye = Math.atan2(75 - x, 90 - z); // 目はコースの方へ
    g.rgb(RED); g.blob(x, y + 2.5, z, 1.75, 1.75, 1.75, 0.82, 1.12, 14, 8, 0, 0); g.cyl(x, y, z, 2.1, 1.5, 2, 14);
    for (const [a, len, w] of [[3.35, 4.6, 0.95], [1.05, 4.9, 1], [0.25, 3.6, 0.85], [5.2, 3.4, 0.85], [2.2, 3.5, 0.85], [4.3, 3.2, 0.8]]) for (let k = 0; k < 7; k++) { // 足：すべり台のみぞ付き。先へ行くほど低く、少し曲がる
      const f0 = k / 7, f1 = (k + 1) / 7, q = (f, o) => { const A = a + 0.55 * f * f, r = 1.3 + (len - 1.3) * f; return [x + Math.sin(A) * r + Math.cos(A) * o, y + 0.12 + 2.1 * (1 - f) ** 1.6, z + Math.cos(A) * r - Math.sin(A) * o]; }, A = q(f0, 0), B = q(f1, 0); void B; for (const [o0, o1, h] of [[-w, -w * 0.7, 0.3], [-w * 0.7, w * 0.7, 0], [w * 0.7, w, 0.3]]) { const a0 = q(f0, o0), a1 = q(f0, o1), b0 = q(f1, o0), b1 = q(f1, o1); g.rgb(RED, h ? 1 : 0.8); g.quad(a0[0], a0[1] + h, a0[2], a1[0], a1[1] + h, a1[2], b1[0], b1[1] + h, b1[2], b0[0], b0[1] + h, b0[2], 0, 1, 0); for (const [s0, s1] of [[a0, b0], [a1, b1]]) g.quad(s0[0], y, s0[2], s1[0], y, s1[2], s1[0], s1[1] + h, s1[2], s0[0], s0[1] + h, s0[2], Math.cos(a), 0.2, -Math.sin(a)); } void A; }
    const X = Math.sin(eye), Z = Math.cos(eye); for (const s of [-1, 1]) for (const [r, c, d] of [[0.4, 0xe8e6e0, 1.5], [0.2, 0x181818, 1.72]]) { g.rgb(c); g.blob(x + X * d + Z * s * 0.62, y + 3, z + Z * d - X * s * 0.62, r, r, r * 0.9, 1, 1, 8, 5, 0, 0); }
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
