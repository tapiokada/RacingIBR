// 南横浜タウン（山下・元町・山手・新山下・本牧ふ頭・本牧）の夜景シーン
// 道路（国土地理院の道路中心線・道路縁から。山手の丘の高低差は標高タイルから）、建物（基盤地図情報の外形を押し出し。高さは推定）、
// 首都高 新環状（K1横羽線・B湾岸線）の高架と新山下の出入口、ランドマーク（形は実在のものに似せ、名称は架空）、
// 山下ふ頭の架空の超高層ビル群「ラグーンタワー」
import * as THREE from 'three';
import YK from '../data/yokohama.js';
import { SHINKAN } from '../physics/circuit.js';
import { Corridor } from '../physics/track.js';
import { canvasTex, textSprite, signMat, rng } from './world.js';
import { citySpot } from '../physics/cityspot.js';
import { Merge } from './amagasaki.js';
import { easeGrades } from './cityGrade.js';
import { easeJoints } from './cityJoints.js';
import { CityKit } from './cityDetail.js';
import { buildCity, obb } from './cityBuild.js';
import { shipModel, clockFace, ropeStation, gondolaMesh } from './yokoMarks.js';
import { infill } from './cityInfill.js';
import { buildRails } from './cityRail.js';
import { Geo, hash } from './cityGeo.js';
import { districtOf } from '../data/cityDistricts.js';
import { roomEnv } from './roomEnv.js';

// 施設（位置は国土地理院の地図データから。名称は架空）
export const YOKO_PLACES = {
  park: { name: '山下公園', x: -9590, z: 24930 },
  ship: { name: '係留船 白鴎丸', x: -9385, z: 24915 },
  tower: { name: 'ハーバーライトタワー', x: -9417, z: 25220 },
  china: { name: '中華街', x: -9700, z: 25330 },
  motomachi: { name: '元町', x: -9560, z: 25600 },
  hill: { name: '港の見える丘公園', x: -9300, z: 25800 },
  lagoon: { name: 'ラグーンタワー（山下ふ頭）', x: -9050, z: 24860 },
  shinyama: { name: '新山下 出入口（首都高）', x: -8380, z: 25725 },
  honmokuPier: { name: '本牧ふ頭', x: -7100, z: 26100 },
  honmoku: { name: '本牧通り', x: -8000, z: 27000 },
  yamate: { name: '山手', x: -9550, z: 26050 },
  // みなとみらい・新港・関内（拡張した範囲）
  mmTower: { name: 'スカイポートタワー', x: -11169, z: 24028 },
  wheel: { name: '星見の大観覧車', x: -10662, z: 23967 },
  brick: { name: '港レンガ館', x: -10120, z: 24290 },
  kisha: { name: '汽車道', x: -10800, z: 24210 },
  bashamichi: { name: '馬車道', x: -10640, z: 24600 },
  ginkgo: { name: '日本大通り', x: -10200, z: 24750 },
  sail: { name: 'ホテル・ヴォワール（帆の形のホテル）', x: -10563, z: 23575 },
  juniten: { name: '本牧十二天', x: -7964, z: 26419 },
};
// 中華街の門（牌楼）4 基：走れる通りの上の点（一番近い道に直角に。柱は車道の外）。朝陽門（東）・朱雀門（南）・延平門（西）・玄武門（北）
const CHINA_GATES = [{ x: -9712, z: 25236, name: '朝陽門' }, { x: -9661, z: 25488, name: '朱雀門' }, { x: -9976, z: 25426, name: '延平門' }, { x: -9702, z: 25378, name: '中華街' }];
// 車では入れないが、交差する道から見える通り（建物の列のすき間）：舗装・店先・灯りをつける
const LANES = [{ pts: [[-9894, 25719], [-9760, 25650], [-9621, 25582], [-9457, 25505]], w: 4, style: 'shopping' }, { pts: [[-9716, 25240], [-9790, 25248], [-9900, 25278], [-10030, 25306]], w: 3.6, style: 'china' }];
// 元町のアーチ（走れる通りの上）
const MOTO_ARCHES = [[-9590, 25613], [-9440, 25545], [-9400, 25634]];
// ラグーンタワー（山下ふ頭）：中心・敷地の半径
const LAGOON = { x: -9050, z: 24860, r: 175 };
// ラグーンタワーの基壇（ピロティ）の範囲：中心 (x, z+45)、230m × 120m、向き 0.12rad。下を道路が通り抜ける（天井の下に街灯・木は置かない）
const LAGOON_POD = { dz: 45, hu: 115, hv: 60, rot: 0.12 };
const LAGOON_TOWERS = [[0, 0, 30], [-95, 70, 25], [85, 80, 22]];
function underLagoon(x, z, m = 2) {
  const dx = x - LAGOON.x, dz = z - LAGOON.z - LAGOON_POD.dz, c = Math.cos(LAGOON_POD.rot), s = Math.sin(LAGOON_POD.rot);
  if (Math.abs(dx * c - dz * s) < LAGOON_POD.hu + m && Math.abs(dx * s + dz * c) < LAGOON_POD.hv + m) return true;
  return LAGOON_TOWERS.some(([tx, tz, r]) => Math.hypot(x - LAGOON.x - tx, z - LAGOON.z - tz) < r + m);
}
// 係留船（船体の船尾 → 船首）
const SHIP = { a: [-9430, 24980], b: [-9340, 24851], w: 20 };
// 大観覧車（中心・車輪の半径・向き）とロープウェイ（桜木町 → 運河の公園）
const WHEEL = { x: -10662, z: 23967, r: 50, rot: 2.36 }; // 脚・車輪の真下が道路・水面にかからない位置と向き（道路縁から約14m）
const ROPEWAY_ENDS = [[-11195, 24488], [-10570, 24165]];
const ROPEWAY = { a: [-11195, 24488], b: [-10570, 24165], h: 38 };

// ---- 地面の高さ（10m 格子の Catmull-Rom 補間。路面の点の高さも同じ）----
// 道路の線をなめらかに：国土地理院の中心線（約 3m 間隔）は左右に小刻みに振れていて（ジグザグ）、ハンドルが取られる・壁（縁）がでこぼこになる。
// 道に沿った距離のガウス重み（σ = SMOOTH_S m）で途中の点を均す。両端（交差点・ほかの道路とのつながり）は動かさず、動かすのは MAX_SHIFT m まで
// （本当の曲がり角を削りすぎない）。中央分離帯・ガードレールの線も同じように均す（道路と一緒に動くので、ずれは小さい）
const SMOOTH_S = 4.5, MAX_SHIFT = 0.8;
// 動かさない点からの道に沿った距離（両端と、fixed の点：道路の橋の区間。橋は路面・桁・欄干・新環状の連絡路と合わせてあるので動かさない）
function anchorDist(P, s, fixed) {
  const n = P.length, D = new Float64Array(n).fill(Infinity);
  let last = -Infinity; for (let i = 0; i < n; i++) { if (i === 0 || i === n - 1 || fixed(P[i])) last = s[i]; D[i] = s[i] - last; }
  last = Infinity; for (let i = n - 1; i >= 0; i--) { if (i === 0 || i === n - 1 || fixed(P[i])) last = s[i]; D[i] = Math.min(D[i], last - s[i]); }
  return D;
}
function smoothLine(P, sigma = SMOOTH_S, maxShift = MAX_SHIFT, fixed = () => false) {
  const n = P.length; if (n < 4) return;
  const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const D = anchorDist(P, s, fixed);
  const out = [];
  for (let i = 1; i < n - 1; i++) {
    let sw = 0, sx = 0, sz = 0;
    for (let j = i; j >= 0 && s[i] - s[j] < 3 * sigma; j--) { const w = Math.exp(-(((s[i] - s[j]) / sigma) ** 2) / 2); sw += w; sx += w * P[j][0]; sz += w * P[j][1]; }
    for (let j = i + 1; j < n && s[j] - s[i] < 3 * sigma; j++) { const w = Math.exp(-(((s[j] - s[i]) / sigma) ** 2) / 2); sw += w; sx += w * P[j][0]; sz += w * P[j][1]; }
    // 端の近くは動きを小さく（端の向きを保つ：交差点で隣の道路とつながる所に折れを作らない）
    const e = Math.min(1, D[i] / (2 * sigma));
    let dx = (sx / sw - P[i][0]) * e, dz = (sz / sw - P[i][1]) * e; const d = Math.hypot(dx, dz);
    if (d > maxShift) { dx *= maxShift / d; dz *= maxShift / d; }
    out.push([P[i][0] + dx, P[i][1] + dz]);
  }
  for (let i = 1; i < n - 1; i++) { P[i][0] = out[i - 1][0]; P[i][1] = out[i - 1][1]; }
}
// 陸橋（跨線橋）の路面の高さ：データの路面は途中で勾配が急に変わり（例：本牧十二天の近くの陸橋は 5%→15% で上ってから、てっぺんの
// 道路の継ぎ目で −11% へ折れる）、60〜80km/h でも車が飛んでいた。橋の区間を道路の継ぎ目をまたいで 1 本の線につなぎ、
// 道に沿った距離のガウス重み（σ = BRIDGE_S m）で路面の高さを均す。橋の両端（地面との取り付け）は動かさず、変えるのは BRIDGE_DH m まで。
// 地面からの持ち上げ（q[6]）も同じだけ変える（橋の区間のまま：0.06m 以上）
const BRIDGE_S = 14, BRIDGE_DH = 0.8;
// 橋げたの高さを一定にする橋（データの路面が川の上で山なり・谷になっている所）。[x, z]：橋の上の点
// 本牧橋：データでは西のたもとで川べりの斜面に沿って 4.3m→2.3m へ下り、橋の上で 5.9m（東のたもと）まで上って、また 2.8m へ下りていた。
// 東から渡ると西のたもとで −4% から +11% へ急に折れて車が跳ね上げられた
// 桜木町の北の橋：橋の路面が川べりの低い所に沿って 1.2m 下がり、横の道路より低い穴になっていた
const FLAT_BRIDGES = [[-7955, 26158], [-11105, 24765]];
const DECK_G = 0.035, DECK_CLR = 0.3, DECK_FOOT = 9;
// 橋げたを水平に：両端（つながる道路の高さ）から勾配 DECK_G までの坂で上り、橋の上は一定の高さ（いちばん高い地面＋DECK_CLR）。
// 坂と水平の折れ目は少しだけ丸める。地面より低くならない所は橋の区間（q[6] > 0.05）、両端の地面に着く所は地面のまま
function flatDeck(Q, sd) {
  const n = Q.length, S = sd[n - 1], G = Q.map((q) => q[4] - q[6]), yA = Q[0][4], yB = Q[n - 1][4];
  let L = Math.max(yA, yB); for (let i = 1; i < n - 1; i++) if (Q[i][6] > 0.05) L = Math.max(L, G[i] + DECK_CLR);
  const raw = sd.map((s) => Math.min(L, yA + DECK_G * Math.max(0, s - DECK_FOOT), yB + DECK_G * Math.max(0, S - s - DECK_FOOT))); // 両端の DECK_FOOT m（交差点の中）は上らない：横切る車が坂の横の縁に当たらない
  const Y = raw.map((y, i) => {
    if (i === 0 || i === n - 1) return y;
    let sw = 0, sy = 0; for (let j = 0; j < n; j++) { const d = Math.abs(sd[j] - sd[i]); if (d > 15) continue; const w = Math.exp(-((d / 5) ** 2) / 2); sw += w; sy += w * raw[j]; }
    return Math.min(sy / sw, raw[i]); // 丸めても両端の坂より高くしない（端の地面との取り付けに段差を作らない）
  });
  for (let i = 1; i < n - 1; i++) { const lift = Y[i] - G[i]; if (lift > 0.05) { Q[i][4] = Y[i]; Q[i][6] = lift; } else { Q[i][4] = G[i]; Q[i][6] = 0; } }
}
function smoothBridges() {
  // 道路の端どうし（0.6m 以内。データでは継ぎ目の点が 0.3m ほどずれている所がある）を、橋の区間の端だけ見てつなぐ
  const br = (q) => q[6] > 0.05, ends = new Map(), cell = (x, z) => Math.floor(x / 4) * 7919 + Math.floor(z / 4);
  YK.roads.forEach((R, k) => { for (const e of [0, 1]) { const q = e ? R.p.at(-1) : R.p[0]; if (!br(q)) continue; const kk = cell(q[0], q[1]); (ends.get(kk) || ends.set(kk, []).get(kk)).push([k, e]); } });
  const used = new Set();
  const nextOf = (k, e) => {
    const R = YK.roads[k], q = e ? R.p.at(-1) : R.p[0], o = [], gx = Math.floor(q[0] / 4), gz = Math.floor(q[1] / 4);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [k2, e2] of ends.get((gx + a) * 7919 + gz + b) || []) {
      if (k2 === k) continue; const r = e2 ? YK.roads[k2].p.at(-1) : YK.roads[k2].p[0]; if (Math.hypot(r[0] - q[0], r[1] - q[1]) < 0.6) o.push([k2, e2]);
    }
    return o.length === 1 ? o[0] : null;
  };
  YK.roads.forEach((R, k0) => {
    if (used.has(k0) || !R.p.some(br)) return;
    // つながった橋の道路をさかのぼって先頭を見つけ、そこから順に並べる（道路の向きはそろえる）
    let k = k0, e = 0, guard = 0;
    for (let nx = nextOf(k, 0); nx && !used.has(nx[0]) && nx[0] !== k0 && guard++ < 50; nx = nextOf(k, e)) { k = nx[0]; e = 1 - nx[1]; }
    const chain = []; let cur = [k, 1 - e]; guard = 0;
    while (cur && !used.has(cur[0]) && guard++ < 50) { used.add(cur[0]); const P = YK.roads[cur[0]].p, fw = cur[1] === 1; chain.push(fw ? P : [...P].reverse()); const nx = nextOf(cur[0], fw ? 1 : 0); cur = nx ? [nx[0], 1 - nx[1]] : null; }
    const Q = [], dup = []; chain.forEach((P, c) => P.forEach((q, i) => { if (c && !i) { dup.push([q, Q[Q.length - 1]]); return; } Q.push(q); })); // dup：継ぎ目の点（隣の道路の端と同じ所。最後に同じ高さにそろえる）
    if (Q.length < 5) return;
    const n = Q.length, sd = [0]; for (let i = 1; i < n; i++) sd.push(sd[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
    if (FLAT_BRIDGES.some(([x, z]) => Q.some((q) => Math.hypot(q[0] - x, q[1] - z) < 20))) { flatDeck(Q, sd); for (const [q, r] of dup) { q[4] = r[4]; q[6] = r[6]; } return; }
    const D = anchorDist(Q, sd, (q) => !br(q)), Y = Q.map((q) => q[4]);
    for (let i = 0; i < n; i++) {
      if (!br(Q[i])) continue;
      let sw = 0, sy = 0;
      for (let j = 0; j < n; j++) { const d = Math.abs(sd[j] - sd[i]); if (d > 3 * BRIDGE_S) continue; const w = Math.exp(-((d / BRIDGE_S) ** 2) / 2); sw += w; sy += w * Y[j]; }
      const f = Math.min(1, D[i] / BRIDGE_S), f2 = f * f * (3 - 2 * f);
      const g = Q[i][4] - Q[i][6], ny = Math.max(g + 0.06, Y[i] + Math.max(-BRIDGE_DH, Math.min(BRIDGE_DH, (sy / sw - Y[i]) * f2)));
      Q[i][4] = ny; Q[i][6] = ny - g;
    }
    for (const [q, r] of dup) { q[4] = r[4]; q[6] = r[6]; }
  });
}
// 地面からの持ち上げがごく小さい「橋」は地面に戻す：データの細かい高低差で 0.05〜0.3m だけ持ち上がった区間を橋とみなすと、
// 橋の路面の幅の端・たもとの補正（bridgeFade）で隣の道路と段差ができ、車が跳ね飛ばされた（-11278,24194 で約 10m）。
// 道路をまたいで続く橋は、つながり全体のいちばん高い持ち上げで見る（本物の橋の低いすそは残す）
const LOW_BRIDGE = 0.3;
function flattenLowBridges() {
  const br = (q) => q[6] > 0.05, cl = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.7, runs = [];
  for (const R of YK.roads) { const P = R.p; for (let i = 0; i < P.length; i++) { if (!br(P[i])) continue; let j = i; while (j + 1 < P.length && br(P[j + 1])) j++; const Q = P.slice(i, j + 1); runs.push({ R, Q, m: Math.max(...Q.map((q) => q[6])), ends: [...(i === 0 ? [P[0]] : []), ...(j === P.length - 1 ? [P[j]] : [])] }); i = j; } }
  for (let g = true; g;) { g = false; for (const A of runs) for (const B of runs) if (A.m < B.m && A.ends.some((a) => B.ends.some((b) => cl(a, b)))) { A.m = B.m; g = true; } }
  for (const A of runs) if (A.m < LOW_BRIDGE) { A.R.fill = A.R.lv >= 1; for (const q of A.Q) { q[4] -= q[6]; q[6] = 0; } }
}
if (!YK.smoothed) { YK.smoothed = true; flattenLowBridges(); for (const R of YK.roads) smoothLine(R.p, SMOOTH_S, MAX_SHIFT, (q) => q[6] > 0.05); easeJoints(YK.roads, YK.junctions, (q) => q[6] > 0.05); for (const P of YK.medians) smoothLine(P); for (const P of YK.rails) smoothLine(P); smoothBridges(); }
const T = YK.terrain;
const G = new Float32Array(T.nx * T.nz), WET = new Uint8Array(T.nx * T.nz);
{
  const bin = typeof atob === 'function' ? atob(T.data) : Buffer.from(T.data, 'base64').toString('binary');
  for (let k = 0; k < G.length; k++) G[k] = T.min + (bin.charCodeAt(2 * k) | (bin.charCodeAt(2 * k + 1) << 8)) * T.scale;
  const wb = typeof atob === 'function' ? atob(T.wet) : Buffer.from(T.wet, 'base64').toString('binary');
  for (let k = 0; k < G.length; k++) WET[k] = (wb.charCodeAt(k >> 3) >> (k & 7)) & 1;
}
// 格子の間は 3 次の Catmull-Rom 補間（格子点の高さを通り、勾配が格子点で折れない）。双一次補間だと 10m ごとに勾配が急に変わり、
// 速い速度では路面の継ぎ目で車が跳ねる（横浜GPコースなど）
const crw = (t, w) => { const t2 = t * t, t3 = t2 * t; w[0] = (-t3 + 2 * t2 - t) / 2; w[1] = (3 * t3 - 5 * t2 + 2) / 2; w[2] = (-3 * t3 + 4 * t2 + t) / 2; w[3] = (t3 - t2) / 2; return w; };
const WU = [0, 0, 0, 0], WV = [0, 0, 0, 0];
function baseH(x, z) {
  const fx = Math.max(0, Math.min(T.nx - 1.001, (x - T.x0) / T.cell)), fz = Math.max(0, Math.min(T.nz - 1.001, (z - T.z0) / T.cell));
  const i = Math.floor(fx), j = Math.floor(fz), n = T.nx;
  crw(fx - i, WU); crw(fz - j, WV);
  if (i > 0 && j > 0 && i < n - 2 && j < T.nz - 2) { let q = (j - 1) * n + i - 1; const a = WU[0], b = WU[1], c = WU[2], d = WU[3]; let h = 0; for (let k = 0; k < 4; k++, q += n) { h += WV[k] * (0 + a * G[q] + b * G[q + 1] + c * G[q + 2] + d * G[q + 3]); } return h; } // 端でない所（ほとんど）
  let h = 0;
  for (let b = 0; b < 4; b++) {
    const jj = Math.max(0, Math.min(T.nz - 1, j - 1 + b)) * n;
    let r = 0;
    for (let a = 0; a < 4; a++) r += WU[a] * G[jj + Math.max(0, Math.min(n - 1, i - 1 + a))];
    h += WV[b] * r;
  }
  return h;
}
const isBridge = (q) => q[6] > 0.05;
// 道路の横断の傾きを XS 以内に：斜面（山手の丘など）を横切る道路は、地形のままだと横に大きく傾くので、道路の中心線の高さから
// 横へ ±XS×距離 の範囲に収める（歩道の外まで）。その外 RAMP m で元の地形へなめらかに戻す（切土・盛土）。
// 地面の高さ（yokoH）そのものに入れるので、車の路面・道路と歩道の見た目・地形の面・街灯や建物の足元がそろう。橋の区間は除く
const XS = 0.03, RAMP = 15, RG = 20, rgrid = new Map(), rsegs = [];
// 道路の中心線の高さ：地形の格子（10m）をそのまま使うと、道に沿って細かく上下して（60km/h で上下に 2m/s² 以上揺れる所が約350か所）跳ねる。
// 道に沿った距離のガウス重み（σ = SMOOTH_H m）で均す。両端（交差点）と橋のたもとは元の高さのまま（つながる道路・橋と段差を作らない）、動かすのは MAX_DH m まで
const SMOOTH_H = 9, MAX_DH = 0.6;
function roadHeights(P, fill = false) {
  const n = P.length, H = P.map((q) => baseH(q[0], q[1]));
  if (n < 4) return H;
  const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  // 地面に戻した低い橋（flattenLowBridges）：標高データは橋の下の川べりの低い所を拾っていて深い谷になる（13% で下って上る）ので、両端を結ぶ線まで埋める
  if (fill) for (let i = 1; i < n - 1; i++) H[i] = Math.max(H[i], H[0] + ((H[n - 1] - H[0]) * s[i]) / s[n - 1]);
  const D = anchorDist(P, s, isBridge), out = H.slice();
  for (let i = 1; i < n - 1; i++) {
    let sw = 0, sh = 0;
    for (let j = 0; j < n; j++) { const d = Math.abs(s[j] - s[i]); if (d > 3 * SMOOTH_H) continue; const w = Math.exp(-((d / SMOOTH_H) ** 2) / 2); sw += w; sh += w * H[j]; }
    const e = Math.min(1, D[i] / (1.5 * SMOOTH_H)), e2 = e * e * (3 - 2 * e);
    out[i] = H[i] + Math.max(-MAX_DH, Math.min(MAX_DH, (sh / sw - H[i]) * e2));
  }
  return out;
}
// 橋のたもと（橋の区間につながる地上の道路の FOOT m）：橋の路面は横に水平なので、地上の道路も横の傾きをたもとに向けて 0 にする
// （傾いたままだと、車線の所で橋の路面と最大 0.4m の段差になる）。k＝その点の横の傾きの割合（0＝水平、1＝ふつう）
const FOOT = 26, bridgeEnds = [];
for (const R of YK.roads) for (const q of [R.p[0], R.p.at(-1)]) if (isBridge(q)) bridgeEnds.push(q);
for (const R of YK.roads) if (R.p.some(isBridge)) for (const q of [R.p[0], R.p.at(-1)]) if (!isBridge(q)) bridgeEnds.push(q); // 地面に着いた端（この先は地上の道路）
function footK(P) {
  const n = P.length, s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const at = []; P.forEach((q, i) => { if (isBridge(q) || ((i === 0 || i === n - 1) && bridgeEnds.some((e) => Math.hypot(e[0] - q[0], e[1] - q[1]) < 0.7))) at.push(s[i]); });
  return s.map((v) => { let d = FOOT; for (const a of at) d = Math.min(d, Math.abs(a - v)); const t = d / FOOT; return t * t * (3 - 2 * t); });
}
// 高さの点：道の点の間が広い所（交差点の手前など）は 3m 以下に分ける（間でほかの道の高さと混ざって、勾配がうねらないように）
const HP = YK.roads.map((R) => R.p.flatMap((a, i) => {
  const b = R.p[i + 1], n = !b || isBridge(a) || isBridge(b) ? 1 : Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3.3), o = [a];
  for (let k = 1; k < n; k++) o.push(a.map((v, j) => v + (b[j] - v) * (k / n)));
  return o;
}));
const GRADES = YK.roads.map((R, k) => ({ p: HP[k], y: roadHeights(HP[k], R.fill).map((h, i) => (isBridge(HP[k][i]) ? HP[k][i][4] : h)), lo: HP[k].map((q) => (isBridge(q) ? q[6] - 0.06 : 2)) }));
easeGrades(GRADES); // 勾配が急に変わる所をならす（橋の路面も。render/cityGrade.js）
HP.forEach((P, k) => P.forEach((q, i) => { if (isBridge(q)) { const d = GRADES[k].y[i] - q[4]; q[4] += d; q[6] += d; } }));
for (const [ri, P] of HP.entries()) {
  const RH = GRADES[ri].y, FK = footK(P);
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    if (isBridge(a) || isBridge(b)) continue;
    const flat = Math.max(a[2], b[2]) + 0.3 + (a[5] || b[5] ? Math.min(5, Math.max(1.2, Math.max(a[3], b[3]))) : 0.6);
    const sg = { ri, i, ax: a[0], az: a[1], bx: b[0], bz: b[1], ha: RH[i], hb: RH[i + 1], ka: FK[i], kb: FK[i + 1], flat, reach: flat + RAMP };
    const k = rsegs.push(sg) - 1;
    for (let gx = Math.floor((Math.min(sg.ax, sg.bx) - sg.reach) / RG); gx <= Math.floor((Math.max(sg.ax, sg.bx) + sg.reach) / RG); gx++)
      for (let gz = Math.floor((Math.min(sg.az, sg.bz) - sg.reach) / RG); gz <= Math.floor((Math.max(sg.az, sg.bz) + sg.reach) / RG); gz++) {
        const key = gx * 7919 + gz; (rgrid.get(key) || rgrid.set(key, []).get(key)).push(k);
      }
  }
}
// 橋の取り付け部は橋の路面（元の地面に合わせて作ってある）と段差が出ないよう、補正を橋の端の近くで消す
const BF0 = 6, BF1 = 30, bgrid = new Map();
for (const R of YK.roads) for (const q of R.p) if (isBridge(q)) {
  const key = Math.floor(q[0] / RG) * 7919 + Math.floor(q[1] / RG); (bgrid.get(key) || bgrid.set(key, []).get(key)).push(q);
}
const bnear = new Map(); // 格子ごとに、まわり 2 マスの橋の点をまとめておく
const bridgeFade = (x, z) => {
  const gx = Math.floor(x / RG), gz = Math.floor(z / RG), key = gx * 7919 + gz; let A = bnear.get(key);
  if (A === undefined) { const o = []; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const q of bgrid.get((gx + i) * 7919 + gz + j) || []) o.push(q[0], q[1]); bnear.set(key, (A = o.length ? Float64Array.from(o) : null)); }
  if (!A) return 1; let d2 = BF1 * BF1; for (let i = 0; i < A.length; i += 2) { const dx = A[i] - x, dz = A[i + 1] - z, e = dx * dx + dz * dz; if (e < d2) d2 = e; }
  const t = Math.max(0, Math.min(1, (Math.sqrt(d2) - BF0) / (BF1 - BF0))); return t * t * (3 - 2 * t);
};
// 道の区間の値を格子のマスごとに 1 列に並べておく（1 区間 12 個。連想配列・オブジェクトをたどらない）
const RX0 = Math.floor(rsegs.reduce((m, s) => Math.min(m, s.ax - s.reach), 1e9) / RG) - 1, RZ0 = Math.floor(rsegs.reduce((m, s) => Math.min(m, s.az - s.reach), 1e9) / RG) - 1, RNX = Math.floor(rsegs.reduce((m, s) => Math.max(m, s.bx + s.reach), -1e9) / RG) + 60 - RX0, RNZ = Math.floor(rsegs.reduce((m, s) => Math.max(m, s.bz + s.reach), -1e9) / RG) + 60 - RZ0, rcell = new Array(RNX * RNZ).fill(null);
const rfill = (gx, gz, c) => { const arr = rgrid.get(gx * 7919 + gz); if (!arr) return (rcell[c] = false); const D = new Float64Array(arr.length * 12); arr.forEach((k, i) => { const s = rsegs[k], dx = s.bx - s.ax, dz = s.bz - s.az; D.set([s.ax, s.az, dx, dz, dx * dx + dz * dz || 1, s.reach, s.ha, s.hb - s.ha, s.ka, s.kb - s.ka, s.flat, 0], i * 12); }); return (rcell[c] = D); };
export function yokoH(x, z) {
  const b = baseH(x, z), gx = Math.floor(x / RG) - RX0, gz = Math.floor(z / RG) - RZ0; if (gx < 0 || gz < 0 || gx >= RNX || gz >= RNZ) return b;
  const c = gx * RNZ + gz; let D = rcell[c]; if (D === null) D = rfill(gx + RX0, gz + RZ0, c); if (D === false) return b;
  let sw = 0, sf = 0, wmax = 0, wf = 0;
  for (let i = 0; i < D.length; i += 12) {
    const px = x - D[i], pz = z - D[i + 1], dx = D[i + 2], dz = D[i + 3], reach = D[i + 5]; let t = (px * dx + pz * dz) / D[i + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - dx * t, ez = pz - dz * t, o2 = ex * ex + ez * ez; if (o2 >= reach * reach) continue; const o = Math.sqrt(o2), flat = D[i + 10];
    const hc = D[i + 6] + D[i + 7] * t, kf = D[i + 8] + D[i + 9] * t, lim = XS * (o < flat ? o : flat) * kf, e = b - hc, f = hc + (e < -lim ? -lim : e > lim ? lim : e);
    let w = o <= flat ? 1 : 1 - (o - flat) / RAMP; w = w * w * (3 - 2 * w);
    if (w <= 0) continue;
    if (w > wmax) wmax = w;
    const u = 1 - o / flat, on = u > 0 ? 1 + 30 * u * u : 1; // 道の上では、その道の高さを重く（隣の低い道に引っ張られて、勾配が急に変わらないように）
    const wk = kf < 1 ? w * (on + 8 * (1 - kf) * w * w * w * w) : w * on; // たもとの道路の上では、すぐ横の低い道路に引っ張られないよう重く
    sw += wk; sf += wk * f;
    if (kf < 1 && w > wf) wf = w; // 橋のたもとの道路の上：補正を消さない（下の bf）
  }
  if (sw <= 0) return b;
  const bf = Math.max(wf, bridgeFade(x, z));
  return bf > 0 ? b + bf * wmax * (sf / sw - b) : b;
}
// 仕上げ：近くを通る別の道・橋のたもとの補正と混ざったあとの、実際の路面の高さでもう一度ならす（道の中心線。直した分を区間の高さへ書き戻す）
for (let t = 0; t < 2; t++) {
  const L = HP.map((P) => ({ p: P, y: P.map((q) => (isBridge(q) ? q[4] : yokoH(q[0], q[1]))), lo: P.map((q) => (isBridge(q) ? q[6] - 0.06 : 2)) })), Y = L.map((l) => l.y.slice());
  easeGrades(L);
  HP.forEach((P, k) => P.forEach((q, i) => { const d = L[k].y[i] - Y[k][i]; if (isBridge(q)) { q[4] += d; q[6] += d; } else GRADES[k].y[i] += d; }));
  for (const g of rsegs) { g.ha = GRADES[g.ri].y[g.i]; g.hb = GRADES[g.ri].y[g.i + 1]; }
  rcell.fill(null); // 格子にまとめた値を作り直す
}
const wetAt = (x, z) => { const i = Math.round((x - T.x0) / T.cell), j = Math.round((z - T.z0) / T.cell); return i >= 0 && j >= 0 && i < T.nx && j < T.nz && WET[j * T.nx + i] === 1; };
// 路面の高さ：跨線橋（持ち上げのある点）は橋の路面の高さ、それ以外は地面の格子
const roadY = (q, x, z) => (isBridge(q) ? q[4] : yokoH(x, z));

// 新山下の出入口（新環状の連絡路）。タウンで走れる範囲：出口は下の方、入口は上の方の途中まで（その先で新環状へ切り替え）
export const YOKO_EXIT = { C: SHINKAN.SYO, s0: 0.42, switchAt: null };
export const YOKO_ENTRY = { C: SHINKAN.SYI, s1: 0.72, switchAt: 0.6 };
const rampRange = (R, a, b) => { const C = R.C, out = []; for (let i = 0; i < C.n; i++) if (C.s[i] >= a * C.length && C.s[i] <= b * C.length) out.push(i); return out; };
const RAMPS = [{ ...YOKO_EXIT, idx: rampRange(YOKO_EXIT, YOKO_EXIT.s0, 1) }, { ...YOKO_ENTRY, idx: rampRange(YOKO_ENTRY, 0, YOKO_ENTRY.s1) }];

// 立体交差のある所（跨線橋・出入口の連絡路の近く 40m）：そこだけ路面に高さを持たせ、高さの違う路面を壁判定で分ける
const MG = 20, multi = new Set();
{
  const mark = (x, z) => { const gx = Math.floor(x / MG), gz = Math.floor(z / MG); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) multi.add((gx + a) * 7919 + gz + b); };
  for (const R of YK.roads) for (const q of R.p) if (isBridge(q)) mark(q[0], q[1]);
  for (const R of RAMPS) for (const i of R.idx) if (R.C.y[i] - yokoH(R.C.x[i], R.C.z[i]) > 0.3) mark(R.C.x[i], R.C.z[i]);
}
const isMulti = (x, z) => multi.has(Math.floor(x / MG) * 7919 + Math.floor(z / MG));

// 走行可能領域：幅員 5.5m 以上の道路（実測の車道＋路肩 0.6m）、交差点の隅切り、新山下の出入口。中央分離帯・連絡路の擁壁は障害物
const EDGE = 0.6;
let corrCache = null;
export function yokohamaCorridor() {
  if (corrCache) return corrCache;
  const segs = [], obs = [];
  for (const R of YK.roads) for (let i = 0; i < R.p.length - 1; i++) {
    const a = R.p[i], b = R.p[i + 1], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    segs.push({ ax: a[0], az: a[1], bx: b[0], bz: b[1], hw: Math.min(a[2], b[2]) + EDGE, y: isMulti(mx, mz) ? (a[4] + b[4]) / 2 : null, road: 'yoko' });
  }
  for (const [x, z, r, y] of YK.junctions) segs.push({ ax: x, az: z, bx: x, bz: z, hw: r, y: isMulti(x, z) ? y : null, road: 'junction' });
  // 地上の街路の上（車線の内側）か：擁壁を置かない（街路が優先。連絡路は高さの違いで分かれる）
  const SG = 20, sg = new Map(); for (const s of segs) if (s.road === 'yoko') { const e = s.hw + 1; for (let gx = Math.floor((Math.min(s.ax, s.bx) - e) / SG); gx <= Math.floor((Math.max(s.ax, s.bx) + e) / SG); gx++) for (let gz = Math.floor((Math.min(s.az, s.bz) - e) / SG); gz <= Math.floor((Math.max(s.az, s.bz) + e) / SG); gz++) { const k = gx * 7919 + gz; (sg.get(k) || sg.set(k, []).get(k)).push(s); } }
  const onStreet = (x, z) => (sg.get(Math.floor(x / SG) * 7919 + Math.floor(z / SG)) || []).some((s) => { if (Math.abs(s.ax - x) > 40 || Math.abs(s.az - z) > 40) return false; const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)); return Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.hw + 0.5; });
  for (const R of RAMPS) {
    const C = R.C;
    for (let k = 0; k < R.idx.length - 1; k++) {
      const i = R.idx[k], j = R.idx[k + 1];
      segs.push({ ax: C.x[i], az: C.z[i], bx: C.x[j], bz: C.z[j], hw: Math.min(C.hw[i], C.hw[j]) + 0.4, y: (C.y[i] + C.y[j]) / 2, road: 'ramp' });
      // 擁壁（地面から 0.3〜4m の所）：下の街路から連絡路へ入れないように、地面の高さの障害物
      const gi = yokoH(C.x[i], C.z[i]);
      if (C.y[i] - gi > 0.3 && C.y[i] - gi < 2) for (const sd of [-1, 1]) { // 低い所（段差 2m 未満）だけ。それより高い所は高さの違いで分かれる（leveled）
        const o = sd * (C.hw[i] + 0.75), oj = sd * (C.hw[j] + 0.75);
        const W = { ax: C.x[i] + C.tz[i] * o, az: C.z[i] - C.tx[i] * o, bx: C.x[j] + C.tz[j] * oj, bz: C.z[j] - C.tx[j] * oj, hw: 0.35, y: gi };
        if (!onStreet(W.ax, W.az) && !onStreet(W.bx, W.bz)) obs.push(W);
      }
    }
    // 走れる範囲の端（新環状側）：壁
    const e = R === RAMPS[0] ? R.idx[0] : R.idx.at(-1);
    obs.push({ ax: C.x[e] + C.tz[e] * (C.hw[e] + 1), az: C.z[e] - C.tx[e] * (C.hw[e] + 1), bx: C.x[e] - C.tz[e] * (C.hw[e] + 1), bz: C.z[e] + C.tx[e] * (C.hw[e] + 1), hw: 0.5, y: C.y[e] });
  }
  YK.medians.forEach((P) => { for (let i = 0; i < P.length - 1; i++) obs.push({ ax: P[i][0], az: P[i][1], bx: P[i + 1][0], bz: P[i + 1][1], hw: 0.35, y: isMulti(P[i][0], P[i][1]) ? P[i][2] : null }); });
  const c = new Corridor(segs, 24, obs);
  c.leveled = true; c.levelTol = 1.5;
  c.city = true; // リセットの置き方（physics/cityspot.js）
  return (corrCache = c);
}

const SKIRT = 4, SKIRT_H = 0.4;
const beyond = (J, dx, dz) => { for (const [a, b] of J) if (dx * a + dz * b < 0) return false; return true; };
// 路面の高さ：跨線橋・出入口の連絡路の上（車体の高さに近い路面）ならその高さ、それ以外は地面（格子）
export class YokoGround {
  constructor() {
    this.refY = null; this.lastSurf = null; this.grid = new Map(); this.segs = [];
    const add = (ax, az, bx, bz, ya, yb, hw) => {
      const k = this.segs.push({ ax, az, bx, bz, ya, yb, hw, ca: ya - yokoH(ax, az) > 0.3, cb: yb - yokoH(bx, bz) > 0.3 }) - 1;
      for (let gx = Math.floor((Math.min(ax, bx) - 16) / 20); gx <= Math.floor((Math.max(ax, bx) + 16) / 20); gx++)
        for (let gz = Math.floor((Math.min(az, bz) - 16) / 20); gz <= Math.floor((Math.max(az, bz) + 16) / 20); gz++) {
          const key = gx * 7919 + gz; (this.grid.get(key) || this.grid.set(key, []).get(key)).push(k);
        }
    };
    for (const R of YK.roads) for (let i = 0; i < R.p.length - 1; i++) {
      const a = R.p[i], b = R.p[i + 1];
      if (isBridge(a) || isBridge(b)) add(a[0], a[1], b[0], b[1], isBridge(a) ? a[4] : yokoH(a[0], a[1]), isBridge(b) ? b[4] : yokoH(b[0], b[1]), Math.max(a[2], b[2]) + 1.0); // 地面側の端は地面の高さ（橋のたもとで段差を作らない）
    }
    for (const R of RAMPS) { const C = R.C; for (let k = 0; k < R.idx.length - 1; k++) { const i = R.idx[k], j = R.idx[k + 1]; add(C.x[i], C.z[i], C.x[j], C.z[j], C.y[i], C.y[j], Math.max(C.hw[i], C.hw[j]) + 0.4); } }
    // 端の先を丸く延ばすのは、隣の区間との間のくさび形のすき間（折れ曲がりの外側）だけ：隣の区間の上まで延ばすと、
    // 坂の途中の高い路面が手前の低い路面へ丸くはみ出して段差になる（本牧橋の西のたもとで 0.4m）。ja・jb：端につながる隣の区間の、端へ向かう向き
    for (const s of this.segs) for (const [on, jk, x, z] of [[s.ca, 'ja', s.ax, s.az], [s.cb, 'jb', s.bx, s.bz]]) {
      s[jk] = []; if (!on) continue;
      for (const k of this.grid.get(Math.floor(x / 20) * 7919 + Math.floor(z / 20)) || []) {
        const o = this.segs[k]; if (o === s) continue;
        if (Math.hypot(o.bx - x, o.bz - z) < 0.7) s[jk].push([o.bx - o.ax, o.bz - o.az]); else if (Math.hypot(o.ax - x, o.az - z) < 0.7) s[jk].push([o.ax - o.bx, o.az - o.bz]);
      }
    }
  }
  h(x, z) {
    const arr = this.grid.get(Math.floor(x / 20) * 7919 + Math.floor(z / 20)), ref = this.refY;
    if (arr && ref != null) {
      let best = null, bs = Infinity, g = null, sk = 0; const C = this._c || (this._c = []); C.length = 0;
      for (const k of arr) {
        const s = this.segs[k], dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1;
        let over = 0; const u = ((x - s.ax) * dx + (z - s.az) * dz) / l2, t = Math.max(0, Math.min(1, u));
        // 区間の端の先：橋の上（地面から 0.3m 以上）の端は丸く延ばす（折れ曲がりの継ぎ目に穴をあけない）。すその端は延ばさない（地面に任せる）
        if ((u - t) * (u - t) * l2 > 1 && (!(u < 0 ? s.ca : s.cb) || !beyond(u < 0 ? s.ja : s.jb, x - (u < 0 ? s.ax : s.bx), z - (u < 0 ? s.az : s.bz)))) over = Math.abs(u - t) * Math.sqrt(l2) - 1;
        const dist = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t), y = s.ya + (s.yb - s.ya) * t;
        over = Math.max(over, dist - s.hw);
        if (over > 0) { // すその低い所（地面との差 SKIRT_H 未満）の縁：段差にせず SKIRT m で地面へすり付ける（交差点の中で橋のすその縁を横切る所）
          if (over < SKIRT) { g ??= yokoH(x, z); const d = y - g; if (d > 0 && d < SKIRT_H) sk = Math.max(sk, d * (1 - over / SKIRT)); }
          continue;
        }
        if (y - ref > 0.8 || ref - y > 2) continue; // 車体より 0.8m 以上高い路面（横の連絡路・橋）は選ばない（車輪が持ち上げられて飛ばないよう）。下は 2m まで（着地）
        C.push(y, 1 - dist / s.hw);
        if (dist < bs) { bs = dist; best = y; }
      }
      if (best == null) return (g ?? yokoH(x, z)) + sk;
      // 折れ曲がり・道路の継ぎ目の所：いちばん近い区間だけだと、斜面で区間の切り替わりに段差ができるので、
      // 同じ高さの面（いちばん近い区間から 0.6m 以内）の区間を、中心からの近さの重みで滑らかに混ぜる
      let sw = 0, sy = 0;
      for (let i = 0; i < C.length; i += 2) if (Math.abs(C[i] - best) < 0.6) { const w = C[i + 1] * C[i + 1]; sw += w; sy += w * C[i]; }
      return sw > 1e-6 ? sy / sw : best;
    }
    return yokoH(x, z);
  }
}

// マップ表示用の線：街の道路と、範囲内の新環状
export function yokohamaMapLines() {
  const L = YK.roads.map((R) => R.p.map((q) => [q[0], q[1]]));
  const [X0, Z0, X1, Z1] = YK.box;
  for (const C of [SHINKAN.CW, SHINKAN.CCW, SHINKAN.SYO, SHINKAN.SYI]) {
    let cur = [];
    for (let i = 0; i < C.n; i += 4) { const inb = C.x[i] > X0 - 300 && C.x[i] < X1 + 300 && C.z[i] > Z0 - 300 && C.z[i] < Z1 + 300; if (inb) cur.push([C.x[i], C.z[i]]); else if (cur.length) { L.push(cur); cur = []; } }
    if (cur.length) L.push(cur);
  }
  return L;
}
// 一番近い地上の道路の点と向き
export function yokoNearestRoad(x, z) {
  let best = null;
  for (const R of YK.roads) for (let i = 0; i < R.p.length; i++) {
    const q = R.p[i]; if (isBridge(q)) continue;
    const d = Math.hypot(q[0] - x, q[1] - z); if (!best || d < best.d) best = { d, R, i };
  }
  const { R, i } = best, a = R.p[Math.max(0, i - 2)], b = R.p[Math.min(R.p.length - 1, i + 2)];
  return { d: best.d, x: R.p[i][0], z: R.p[i][1], y: R.p[i][4], hw: R.p[i][2], h: Math.atan2(b[0] - a[0], b[1] - a[1]) };
}

// 出発地点：一番近い道の左車線の中央（決め方は physics/cityspot.js。リセットと同じ）
export function yokoSpawn(x, z, flip = false) {
  const p = yokoNearestRoad(x, z), q = citySpot(yokohamaCorridor(), { x: p.x, z: p.z, y: p.y, h: p.h + (flip ? Math.PI : 0) }, { ahead: 45 });
  return { ...p, x: q.x, z: q.z, h: q.h, y: q.y ?? yokoH(q.x, q.z) };
}

// 地面に沿う帯・縦の面・円（頂点ごとに高さ yAt(i, x, z)）
class DMerge extends Merge {
  dribbon(P, halfW, yAt, { off = 0, uvScale = 0.12, skip = null } = {}) {
    const N = P.length; if (N < 2) return;
    let prev = -1, acc = 0;
    for (let i = 0; i < N; i++) {
      const p = P[i], a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const rx = -tz, rz = tx;
      if (i > 0) acc += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]);
      if (skip && skip(i)) { prev = -1; continue; }
      const hw = typeof halfW === 'function' ? halfW(i) : halfW, c = typeof off === 'function' ? off(i) : off;
      const lx = p[0] + rx * (c - hw), lz = p[1] + rz * (c - hw), qx = p[0] + rx * (c + hw), qz = p[1] + rz * (c + hw);
      this.pos.push(lx, yAt(i, lx, lz), lz, qx, yAt(i, qx, qz), qz);
      this.uv.push(0, acc * uvScale, 1, acc * uvScale);
      const v = this.pos.length / 3 - 2;
      if (prev >= 0) this.idx.push(prev, prev + 1, v, prev + 1, v + 1, v);
      prev = v;
    }
  }
  dwall(P, off, y0, y1, skip = null) {
    for (let i = 0; i < P.length - 1; i++) {
      if (skip && (skip(i) || skip(i + 1))) continue;
      const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, rx = -(b[1] - a[1]) / l, rz = (b[0] - a[0]) / l;
      const oa = off(i), ob = off(i + 1), v0 = this.pos.length / 3;
      const ax = a[0] + rx * oa, az = a[1] + rz * oa, bx = b[0] + rx * ob, bz = b[1] + rz * ob;
      this.pos.push(ax, y0(i, ax, az), az, bx, y0(i + 1, bx, bz), bz, bx, y1(i + 1, bx, bz), bz, ax, y1(i, ax, az), az);
      this.uv.push(0, 0, l * 0.1, 0, l * 0.1, 1, 0, 1);
      this.idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
    }
  }
  ddisc(x, z, r, yAt, seg = 24) {
    const v0 = this.pos.length / 3;
    this.pos.push(x, yAt(x, z), z); this.uv.push(0.5, 0.5);
    for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; this.pos.push(px, yAt(px, pz), pz); this.uv.push(0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5); }
    for (let k = 0; k < seg; k++) this.idx.push(v0, v0 + 2 + k, v0 + 1 + k);
  }
}

export class YokohamaWorld {
  constructor(renderer, area = 'yokohama') {
    this.area = area;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x241f2c);
    this.scene.fog = new THREE.Fog(0x251d26, 200, 2300);
    this.scene.environment = roomEnv(renderer);
    this.scene.environmentIntensity = 0.3;
    this.corridor = yokohamaCorridor();
    this.ground = new YokoGround();
    this.poiMarkers = [];
    this.gateMarkers = [];
    this.courseGroup = null;
    this.blink = [];
    this.t = 0;
    this.build();
  }

  build() {
    const S = this.scene, K = this.kit = new CityKit({
      scene: S, area: 'yokohama', roads: YK.roads, box: YK.box, gnd: yokoH, lifted: isBridge, corridor: this.corridor, wet: wetAt, skipRoad: (R) => R.pm, medians: YK.medians, discs: this.junctionDiscs(), glowDir: [-0.7, 0, -0.7],
      seaNear: (x, z) => { for (const d of [30, 75, 130]) for (let k = 0; k < 8; k++) if (wetAt(x + Math.cos(k * 0.785) * d, z + Math.sin(k * 0.785) * d)) return true; return false; },
    });
    K.red = (x, y, z) => this.blink.push(this.redLight(x, y, z));
    K.shopStyle = (x, z) => (districtOf('yokohama', x, z).id === 'noge' ? 'noge' : null);
    K.onLot = (p, rot, n, q) => this.lotSign(p, rot, n, q);
    S.add(new THREE.HemisphereLight(0xb2b4be, 0x5a5248, 2.1));
    const moon = new THREE.DirectionalLight(0xc4ccdf, 0.42); moon.position.set(-300, 500, -200); S.add(moon);
    this.buildTerrain();
    K.surfaces(); K.junctions();
    K.markRails(YK.rails);
    this.buildRoads();
    K.paint(); K.signals();
    this.buildBuildings();
    this.buildStreets();
    K.lights((x, z) => underLagoon(x, z)); K.streetTrees(); K.utility(); K.lots(); K.covers(); K.fill(); K.barriers();
    K.tick('landmarks');
    this.buildExpressway();
    this.buildPiers();
    this.buildLandmarks();
    this.buildLagoonTower();
    this.buildMinatoMirai();
    this.buildWaterfront();
    K.finish(); this.stars = K.dome; this.lightCount = K.lampN; this.buildMs = K.time;
  }
  // 駐車車両の表示（コースを選んだとき＝バトル・TIME ATTACK は隠す）
  get parkedVisible() { return this.kit.parked; }
  set parkedVisible(v) { this.kit.parked = !!v; }
  // 交差点の円（汽車道どうしのつなぎ目は除く）。橋の近くは橋の高さで平らに
  junctionDiscs() {
    const ends = (f) => YK.roads.filter(f).flatMap((R) => [R.p[0], R.p.at(-1)]), pm = ends((R) => R.pm), ot = ends((R) => !R.pm), bq = YK.roads.flatMap((R) => R.p.filter(isBridge)), near = (A, x, z, r) => A.some((q) => Math.abs(q[0] - x) < r && Math.hypot(q[0] - x, q[1] - z) < r);
    return YK.junctions.filter(([x, z, r]) => !(near(pm, x, z, r + 1) && !near(ot, x, z, r + 1))).map(([x, z, r, y]) => [x, z, r, near(bq, x, z, r + 3) ? y : null]);
  }
  lotSign() {}

  // ---- 地形（10m 格子）。区画に分け、地区ごとに落ち着いた色（路面より明るい土・コンクリート、丘は草地）----
  buildTerrain() {
    this.kit.tick('terrain');
    const PG = 10, pset = new Set();
    for (const R of YK.roads) if (R.pm) for (const q of R.p) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) pset.add((Math.floor(q[0] / PG) + a) * 7919 + Math.floor(q[1] / PG) + b);
    const nearProm = (x, z) => pset.has(Math.floor(x / PG) * 7919 + Math.floor(z / PG));
    const nx = T.nx, nz = T.nz, Y = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, h = G[k], x = T.x0 + i * T.cell, z = T.z0 + j * T.cell; if (WET[k]) { Y[k] = -5; continue; }
      const hy = yokoH(x, z); // 道路の近くは横断の傾きを抑えた高さ（yokoH）
      Y[k] = nearProm(x, z) ? hy - 0.9 : hy - (Math.abs(hy - h) > 0.05 ? 0.3 : 0.12); // 切土・盛土の所は格子の面が路面の上に出ないよう少し下げる。汽車道の下は地面を下げる
    }
    const COL = { port: [0.62, 0.60, 0.56], office: [0.56, 0.55, 0.54], waterfront: [0.54, 0.54, 0.51], china: [0.46, 0.45, 0.43], shopping: [0.51, 0.50, 0.47], historic: [0.53, 0.52, 0.50], residential: [0.51, 0.49, 0.44], hill: [0.45, 0.46, 0.36] };
    const B = 32, C = this.kit.C;
    for (let bj = 0; bj < nz - 1; bj += B) for (let bi = 0; bi < nx - 1; bi += B) {
      const w = Math.min(B, nx - 1 - bi), h = Math.min(B, nz - 1 - bj), st = COL[this.kit.style(T.x0 + (bi + w / 2) * T.cell, T.z0 + (bj + h / 2) * T.cell)] || COL.residential, map = new Int32Array((w + 1) * (h + 1)).fill(-1), g = C.at('terr', T.x0 + bi * 1e4, bj * 1e4);
      const V = (i, j) => { const q = j * (w + 1) + i; if (map[q] >= 0) return map[q]; const I2 = bi + i, J = bj + j, k = J * nx + I2, x = T.x0 + I2 * T.cell, z = T.z0 + J * T.cell, c = COL[this.kit.style(x, z)] || st; g.need(1, 6); const t = Math.max(0, Math.min(1, (G[k] - 9) / 14)), f = 0.9 + 0.2 * hash(I2, J), nr = this.kit.look(x, z) & 2 ? 0.8 : 1;
        const X = (Y[k - (I2 > 0 ? 1 : 0)] - Y[k + (I2 < nx - 1 ? 1 : 0)]) / 20, Z = (Y[k - (J > 0 ? nx : 0)] - Y[k + (J < nz - 1 ? nx : 0)]) / 20, l = Math.hypot(X, 1, Z); g.r = 255 * f * nr * (c[0] + (0.13 - c[0]) * t); g.g = 255 * f * nr * (c[1] + (0.19 - c[1]) * t); g.b = 255 * f * nr * (c[2] + (0.09 - c[2]) * t); return (map[q] = g.v(x, Y[k], z, WET[k] ? 0 : X / l, 1 / l, WET[k] ? 0 : Z / l, x / 13, z / 13)); };
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (bj + j) * nx + bi + i; if (WET[k] && WET[k + 1] && WET[k + nx] && WET[k + nx + 1]) continue; const a = V(i, j), b = V(i + 1, j), d = V(i, j + 1), e = V(i + 1, j + 1); g.need(0, 6); g.i3(a, d, b); g.i3(b, d, e); }
    }
    // 丘の木立（高台の格子点のうち、道路・建物から離れた所にまばらに）
    const trees = [], r = rng(7);
    for (let j = 0; j < nz; j += 2) for (let i = 0; i < nx; i += 2) {
      const k = j * nx + i, x = T.x0 + i * T.cell + (r() - 0.5) * 12, z = T.z0 + j * T.cell + (r() - 0.5) * 12;
      if (WET[k] || G[k] < 14 || r() < 0.45 || !this.kit.free(x, z, 3, 2)) continue;
      trees.push([x, z, 6 + r() * 7]);
    }
    this.treeSpots = trees;
  }

  addTrees(list, kind) { for (const [x, z, h, y] of list) this.kit.tree(x, z, h, y ?? yokoH(x, z), kind); }

  // ---- 道路：車道（地面に沿う）・区画線・歩道・縁石・ガードレール、跨線橋の桁・高欄・橋脚、中央分離帯 ----
  buildRoads() { // 路面・縁石・歩道・柵・区画線は CityKit。ここは橋（桁・高欄・欄干・橋脚）・中央分離帯・鉄道
    this.kit.tick('bridges');
    const bridge = new Merge(), rail = new Merge(), median = new DMerge(), parapet = new Merge(), fence = new Merge(), medianDeck = new Merge(), curbB = new Merge(), prom = [];
    for (const R of YK.roads) {
      if (R.pm) { prom.push(R); continue; } // 汽車道は別に（タイル敷きの遊歩道）
      const P = R.p, N = P.length, HW = (i) => P[i][2];
      // 運河・川に架かる地上の橋：歩道の外にコンクリートの欄干（上に黒い鉄柵）、路面の下に桁、長い橋は中ほどに橋脚
      if (R.wb && P.some((q) => wetAt(q[0], q[1]))) {
        const Yg = (i) => yokoH(P[i][0], P[i][1]), outer = (i) => HW(i) + EDGE + (P[i][5] ? Math.max(1.2, Math.min(5, P[i][3])) : 0.3);
        // 上り・下りで別の線になっている橋（並んだ橋）：間の側は欄干を付けず、間を中央分離帯（植え込み）の床でつなぐ
        const mid = P[Math.floor(N / 2)], ta = P.at(-1), tb = P[0], tl = Math.hypot(ta[0] - tb[0], ta[1] - tb[1]) || 1, tx = (ta[0] - tb[0]) / tl, tz = (ta[1] - tb[1]) / tl;
        let pairSide = 0, gap = 0;
        for (const S2 of YK.roads) {
          if (S2 === R || !S2.wb) continue;
          const ua = S2.p.at(-1), ub = S2.p[0], ul = Math.hypot(ua[0] - ub[0], ua[1] - ub[1]) || 1;
          if (Math.abs(((ua[0] - ub[0]) * tx + (ua[1] - ub[1]) * tz) / ul) < 0.95) continue;
          let bq = null, bd = 1e9; for (const q of S2.p) { const d = Math.hypot(q[0] - mid[0], q[1] - mid[1]); if (d < bd) { bd = d; bq = q; } }
          const lat = (bq[0] - mid[0]) * -tz + (bq[1] - mid[1]) * tx; // 右の法線（ribbon の off の正の向き）＝(-tz, tx) の向きの距離
          if (bd > 45 || Math.abs(lat) < 6 || Math.abs(lat) < bd * 0.8) continue; // 同じ道の続き（前後につながる線）は除く
          if (!pairSide || Math.abs(lat) < gap) { pairSide = Math.sign(lat); gap = Math.abs(lat); }
        }
        if (pairSide) {
          const half = (i) => Math.max(0, gap / 2 - outer(i)) / 2 + 0.05;
          bridge.ribbon(P, half, (i) => Yg(i) - 1.4, { off: (i) => pairSide * (outer(i) + half(i)) });
          medianDeck.ribbon(P, half, (i) => Yg(i) + 0.12, { off: (i) => pairSide * (outer(i) + half(i)) });
        }
        for (const sd of [-1, 1]) {
          if (sd === pairSide) { curbB.wall(P, (i) => sd * outer(i), (i) => Yg(i), (i) => Yg(i) + 0.15); continue; }
          for (const o of [0, 0.3]) parapet.wall(P, (i) => sd * (outer(i) + o), (i) => Yg(i) - 1.4, (i) => Yg(i) + 0.95);
          parapet.ribbon(P, 0.15, (i) => Yg(i) + 0.95, { off: (i) => sd * (outer(i) + 0.15) });
          fence.wall(P, (i) => sd * (outer(i) + 0.15), (i) => Yg(i) + 0.95, (i) => Yg(i) + 1.25);
        }
        bridge.ribbon(P, (i) => outer(i) + 0.3, (i) => Yg(i) - 1.4);
        let L = 0; for (let i = 0; i < N - 1; i++) L += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
        if (L > 40) { const i = Math.floor(N / 2), a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)]; bridge.box(P[i][0], -3, P[i][1], 2 * outer(i), Yg(i) - 1.4 + 3, 1.4, Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.PI / 2); }
      }
      // 跨線橋：高欄と桁・擁壁、橋脚
      if (P.some(isBridge)) {
        const Yb = (i) => P[i][4], gnd = (i) => yokoH(P[i][0], P[i][1]), outer = (i) => HW(i) + EDGE;
        for (const sd of [-1, 1]) {
          rail.wall(P, (i) => sd * (outer(i) + 0.1), Yb, (i) => Yb(i) + (isBridge(P[i]) ? 1.1 : 0));
          bridge.wall(P, (i) => sd * (outer(i) + 0.15), (i) => (Yb(i) - gnd(i) > 4 ? Yb(i) - 1.3 : gnd(i)), Yb);
        }
        bridge.ribbon(P, (i) => outer(i) + 0.15, (i) => (Yb(i) - gnd(i) > 4 ? Yb(i) - 1.3 : gnd(i) + 0.005));
        let acc = 0;
        for (let i = 0; i < N - 1; i++) {
          acc += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
          if (Yb(i) - gnd(i) > 4 && Math.floor(acc / 24) !== Math.floor((acc - 3) / 24)) bridge.box(P[i][0], gnd(i), P[i][1], 1.6, Yb(i) - 1.3 - gnd(i), 1.6, Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]));
        }
      }
    }
    YK.medians.forEach((P) => { const Y = (d) => (i) => P[i][2] + d; median.dribbon(P, 0.35, Y(0.18)); median.dwall(P, () => 0.35, Y(0), Y(0.2)); median.dwall(P, () => -0.35, Y(0), Y(0.2)); });
    const S = this.scene;
    S.add(bridge.mesh(new THREE.MeshLambertMaterial({ color: 0x8a8d94 })));
    S.add(rail.mesh(new THREE.MeshLambertMaterial({ color: 0xb8bcc4, emissive: 0x1a1c20 })));
    S.add(median.mesh(new THREE.MeshLambertMaterial({ color: 0x4f6a48 })));
    S.add(medianDeck.mesh(new THREE.MeshLambertMaterial({ color: 0x2e4a2c, emissive: 0x0a140a })));
    S.add(curbB.mesh(new THREE.MeshLambertMaterial({ color: 0xb4b6ba, emissive: 0x1c1d20 })));
    S.add(parapet.mesh(new THREE.MeshLambertMaterial({ color: 0xc8c8c4, emissive: 0x262624 })));
    { const ft = canvasTex(64, 16, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#141416'; g.fillRect(0, 0, w, 3); for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 2, h); }, false); ft.wrapS = THREE.RepeatWrapping; S.add(fence.mesh(new THREE.MeshLambertMaterial({ map: ft, transparent: true, alphaTest: 0.5 }))); }
    // 鉄道：根岸線（桜木町〜石川町。丘の下はトンネル）は高架、本牧の貨物線などは地上と踏切（render/cityRail.js）
    this.crossings = buildRails(this.kit, YK.rails, { up: (R) => R[0][1] < 26300 && R[0][0] < -9900, top: 10.2 });
    this.buildPromenade(prom);
  }

  // ---- 汽車道（運河の上の遊歩道）：石の平板のタイル敷き・両端と中央の赤レンガの帯・中央に埋め込んだ線路、
  // 水際の黒い車止め（ボラード）と鎖、陸側の植え込み、レトロな街灯、白いトラス橋（3か所）----
  buildPromenade(list) {
    if (!list.length) return;
    const S = this.scene, pave = new DMerge(), disc = new DMerge(), stone = new Merge(), chain = new Merge(), hedge = new Merge(), steel = new Merge(), deck = new Merge();
    const bollards = [], lamps = [], shrubs = [];
    const c = this.corridor, W = 2 * (list[0].p[0][2] + EDGE);
    let lampAcc = 0, lampSide = 1;
    for (const R of list) {
      const P = R.p, N = P.length, HW = (i) => P[i][2] + EDGE, Y = (i, x, z) => yokoH(x, z);
      pave.dribbon(P, HW, (i, x, z) => Y(i, x, z) + 0.035, { uvScale: 1 / W });
      for (const q of [P[0], P.at(-1)]) disc.ddisc(q[0], q[1], q[2] + EDGE, (x, z) => yokoH(x, z) + 0.005, 20);
      const nrm = (i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
      for (const sd of [-1, 1]) {
        // 水際か（外側 2〜6m が海・運河）。トラス橋の上は高欄の代わりにトラスがあるので車止めは置かない
        const water = P.map((q, i) => { const [rx, rz] = nrm(i); return [2.5, 5].some((d) => { const o = sd * (HW(i) + d); return wetAt(q[0] + rx * o, q[1] + rz * o); }); });
        let prev = null;
        for (let i = 0; i < N; i++) {
          const q = P[i], [rx, rz] = nrm(i), o = sd * (HW(i) + 0.3), px = q[0] + rx * o, pz = q[1] + rz * o, y = yokoH(px, pz);
          if (water[i] && !R.tb) {
            bollards.push([px, y, pz]);
            if (prev) { // 鎖：柱の間で少したるむ
              const [ax, ay, az] = prev, mx = (ax + px) / 2, mz = (az + pz) / 2, my = (ay + y) / 2 + 0.42;
              for (const [x0, y0, z0, x1, y1, z1] of [[ax, ay + 0.58, az, mx, my, mz], [mx, my, mz, px, y + 0.58, pz]]) { const v0 = chain.pos.length / 3; chain.pos.push(x0, y0, z0, x1, y1, z1, x1, y1 + 0.05, z1, x0, y0 + 0.05, z0); chain.uv.push(0, 0, 1, 0, 1, 1, 0, 1); chain.idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3); }
            }
            prev = [px, y, pz];
          } else prev = null;
        }
        // 水際の石積みの護岸（路面の端から水面の下まで）
        stone.wall(P, (i) => sd * (HW(i) + 0.6), () => -2, (i) => yokoH(P[i][0], P[i][1]) + 0.02, (i) => !water[i] || !!R.tb);
        // 陸側の植え込み（ほかの道路にかからない所）
        if (!R.tb) for (let i = 1; i < N - 1; i += 2) {
          if (water[i]) continue;
          const q = P[i], [rx, rz] = nrm(i), o = sd * (HW(i) + 1.1), px = q[0] + rx * o, pz = q[1] + rz * o;
          c.levelY = q[4]; if (c.query(px, pz).d < 1.2) continue;
          shrubs.push([px, yokoH(px, pz), pz, 0.7 + ((i * 37) % 5) * 0.08]);
          if (i % 6 === 1) hedge.box(px, yokoH(px, pz), pz, 1.0, 0.25, 5.6, Math.atan2(rx, rz) + Math.PI / 2); // 植え込みの縁石
        }
      }
      // レトロな街灯（約24m おきに左右交互。トラス橋の上は除く）
      for (let i = 0; i < N - 1; i++) {
        const a = P[i], b = P[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!R.tb && Math.floor((lampAcc + len) / 24) > Math.floor(lampAcc / 24)) { const [rx, rz] = nrm(i), o = lampSide * (HW(i) + 0.55), px = a[0] + rx * o, pz = a[1] + rz * o; lamps.push([px, yokoH(px, pz), pz]); lampSide = -lampSide; }
        lampAcc += len;
      }
    }
    // トラス橋：つながった橋の区間をまとめ、両側に白い鋼のトラス（上弦・下弦・斜材・垂直材）と上の横つなぎ、下に桁
    const spans = []; const tbs = list.filter((R) => R.tb).map((R) => R.p.map((q) => [q[0], q[1], q[2]]));
    while (tbs.length) {
      let cur = tbs.pop(), grown = true;
      while (grown) { grown = false; for (let k = 0; k < tbs.length; k++) { const Q = tbs[k], d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]); if (d(cur.at(-1), Q[0]) < 1) cur = cur.concat(Q.slice(1)); else if (d(cur.at(-1), Q.at(-1)) < 1) cur = cur.concat(Q.slice(0, -1).reverse()); else if (d(cur[0], Q.at(-1)) < 1) cur = Q.slice(0, -1).concat(cur); else if (d(cur[0], Q[0]) < 1) cur = Q.slice(1).reverse().concat(cur); else continue; tbs.splice(k, 1); grown = true; break; } }
      spans.push(cur);
    }
    const beam = (M, a, b, t) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.hypot(dx, dy, dz) || 1, d = [dx / l, dy / l, dz / l];
      let u = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const cr = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      let v = cr(d, u); const lv = Math.hypot(...v); v = v.map((x) => (x / lv) * t / 2); u = cr(v, d).map((x) => x / (t / 2) * t / 2);
      const v0 = M.pos.length / 3;
      for (const p of [a, b]) for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { M.pos.push(p[0] + u[0] * su + v[0] * sv, p[1] + u[1] * su + v[1] * sv, p[2] + u[2] * su + v[2] * sv); M.uv.push(0, 0); }
      for (let k = 0; k < 4; k++) { const p = v0 + k, q = v0 + ((k + 1) % 4); M.idx.push(p, q, p + 4, q, q + 4, p + 4); }
    };
    for (const SP of spans) {
      const L = [0]; for (let i = 1; i < SP.length; i++) L.push(L[i - 1] + Math.hypot(SP[i][0] - SP[i - 1][0], SP[i][1] - SP[i - 1][1]));
      const tot = L.at(-1), np = Math.max(3, Math.round(tot / 6)), hw = SP[0][2] + EDGE + 0.4, H = 6.2;
      const at = (s) => { let i = 1; while (i < SP.length - 1 && L[i] < s) i++; const a = SP[i - 1], b = SP[i], f = Math.max(0, Math.min(1, (s - L[i - 1]) / ((L[i] - L[i - 1]) || 1))), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f; return { x, z, rx: -(b[1] - a[1]) / l, rz: (b[0] - a[0]) / l, y: yokoH(x, z) }; };
      let sa = 0, sb = tot; { const bad = (s) => { const p = at(s); return [-1, 1].some((d) => !this.kit.clear.free(p.x + p.rx * d * hw, p.z + p.rz * d * hw, 0)); }; while (sa < tot * 0.3 && bad(sa)) sa += 0.5; while (sb > tot * 0.7 && bad(sb)) sb -= 0.5; } // 両端の柱は交差点の円の外から
      const pt = (k, sd, h) => { const p = at(sa + (k / np) * (sb - sa)); return [p.x + p.rx * sd * hw, p.y + h, p.z + p.rz * sd * hw]; };
      for (const sd of [-1, 1]) {
        for (let k = 0; k < np; k++) {
          beam(steel, pt(k, sd, 0.1), pt(k + 1, sd, 0.1), 0.45); // 下弦
          if (k > 0 && k < np - 1) beam(steel, pt(k, sd, H), pt(k + 1, sd, H), 0.5); // 上弦
          if (k > 0) beam(steel, pt(k, sd, 0.1), pt(k, sd, H), 0.3); // 垂直材
          // 斜材（中央へ向かって下がる向き）。両端は斜めの端柱
          if (k === 0) beam(steel, pt(0, sd, 0.1), pt(1, sd, H), 0.5);
          else if (k === np - 1) beam(steel, pt(np - 1, sd, H), pt(np, sd, 0.1), 0.5);
          else if (k < np / 2) beam(steel, pt(k, sd, H), pt(k + 1, sd, 0.1), 0.25); else beam(steel, pt(k, sd, 0.1), pt(k + 1, sd, H), 0.25);
        }
      }
      for (let k = 1; k < np; k++) { beam(steel, pt(k, -1, H), pt(k, 1, H), 0.25); if (k < np - 1) { beam(steel, pt(k, -1, H), pt(k + 1, 1, H), 0.12); beam(steel, pt(k, 1, H), pt(k + 1, -1, H), 0.12); } }
      // 桁（路面の下）と橋台
      deck.ribbon(SP, hw + 0.2, (i) => yokoH(SP[i][0], SP[i][1]) - 1.1);
      for (const sd of [-1, 1]) deck.wall(SP, () => sd * (hw + 0.2), (i) => yokoH(SP[i][0], SP[i][1]) - 1.1, (i) => yokoH(SP[i][0], SP[i][1]) + 0.03);
      for (const s of [0, tot]) { const p = at(s); deck.box(p.x, -3, p.z, 2 * hw + 1.5, p.y + 2.9, 2.4, Math.atan2(p.rx, p.rz) + Math.PI / 2); }
    }
    // 路面のタイル：グレーの石の平板（目地）、両端と中央に赤レンガの帯、中央の帯に線路（2本）
    const tex = canvasTex(256, 256, (g, w, h) => {
      const r = rng(41);
      g.fillStyle = '#8e8c88'; g.fillRect(0, 0, w, h);
      const slab = 16;
      for (let y = 0; y < h; y += slab) for (let x = 0; x < w; x += slab) { const v = 128 + r() * 34; g.fillStyle = `rgb(${v},${v - 2},${v - 6})`; g.fillRect(x + 1, y + 1, slab - 2, slab - 2); }
      const brick = (x0, x1) => { g.fillStyle = '#5a2a20'; g.fillRect(x0, 0, x1 - x0, h); for (let y = 0; y < h; y += 6) for (let x = x0 + ((y / 6) % 2) * 5; x < x1; x += 10) { g.fillStyle = `rgb(${130 + r() * 40},${52 + r() * 20},${38 + r() * 14})`; g.fillRect(x, y, Math.min(9, x1 - x), 5); } };
      brick(0, 16); brick(w - 16, w); brick(w / 2 - 22, w / 2 + 22);
      for (const x of [w / 2 - 14, w / 2 + 11]) { g.fillStyle = '#2a2a2c'; g.fillRect(x - 1, 0, 6, h); g.fillStyle = '#c8ccd0'; g.fillRect(x + 1, 0, 2, h); }
      for (let y = 0; y < h; y += 20) { g.fillStyle = '#4a3a30'; g.fillRect(w / 2 - 16, y, 32, 4); } // 枕木の跡
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    S.add(pave.mesh(new THREE.MeshLambertMaterial({ map: tex, color: 0xe6e2dc, emissive: 0x1a1816 })));
    S.add(disc.mesh(new THREE.MeshLambertMaterial({ color: 0x9a9690, emissive: 0x161412 })));
    S.add(stone.mesh(new THREE.MeshLambertMaterial({ color: 0x6e6a62 })));
    S.add(chain.mesh(new THREE.MeshLambertMaterial({ color: 0x1a1a1c })));
    S.add(hedge.mesh(new THREE.MeshLambertMaterial({ color: 0x8a8680 })));
    S.add(steel.mesh(new THREE.MeshLambertMaterial({ color: 0xf2f2ee, emissive: 0x3c3c3a })));
    S.add(deck.mesh(new THREE.MeshLambertMaterial({ color: 0x5a5c60 })));
    const m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), qn = new THREE.Quaternion(), pv = new THREE.Vector3();
    for (const A of [bollards, shrubs, lamps]) for (let i = A.length - 1; i >= 0; i--) if (!this.kit.clear.free(A[i][0], A[i][2], 0)) A.splice(i, 1); // ほかの道の車道の中は除く（鎖は CityKit.finish が消す）
    if (bollards.length) {
      const b = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.14, 0.75, 8).translate(0, 0.375, 0), new THREE.MeshLambertMaterial({ color: 0x18181a, emissive: 0x060606 }), bollards.length);
      bollards.forEach(([x, y, z], i) => { m.makeTranslation(x, y, z); b.setMatrixAt(i, m); }); S.add(b);
    }
    if (shrubs.length) {
      const sh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0x24502a, emissive: 0x0a160c }), shrubs.length);
      shrubs.forEach(([x, y, z, s], i) => { m.compose(pv.set(x, y + 0.45 * s, z), qn, new THREE.Vector3(1.0 * s, 0.75 * s, 1.0 * s)); sh.setMatrixAt(i, m); }); S.add(sh);
    }
    if (lamps.length) {
      const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.13, 4.2, 8).translate(0, 2.1, 0), new THREE.MeshLambertMaterial({ color: 0x1c1d20 }), lamps.length);
      const globe = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff2d8 }), lamps.length);
      const pool = new THREE.InstancedMesh(new THREE.CircleGeometry(6, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe0b0, transparent: true, opacity: 0.08, depthWrite: false, blending: THREE.AdditiveBlending }), lamps.length);
      lamps.forEach(([x, y, z], i) => { m.makeTranslation(x, y, z); pole.setMatrixAt(i, m); m.compose(pv.set(x, y + 4.45, z), qn, one); globe.setMatrixAt(i, m); m.makeTranslation(x, y + 0.08, z); pool.setMatrixAt(i, m); });
      S.add(pole, globe, pool);
    }
    this.promenadeCount = { bollards: bollards.length, lamps: lamps.length, shrubs: shrubs.length, bridges: spans.length };
  }

  // ---- 建物（外形を押し出し・地盤の高さから。窓の明かり）。300m四方ごとにまとめる ----
  buildBuildings() {
    const bin = typeof atob === 'function' ? atob(YK.buildings.data) : Buffer.from(YK.buildings.data, 'base64').toString('binary');
    const n = bin.length / 4, I = new Int32Array(n);
    for (let k = 0; k < n; k++) I[k] = bin.charCodeAt(4 * k) | (bin.charCodeAt(4 * k + 1) << 8) | (bin.charCodeAt(4 * k + 2) << 16) | (bin.charCodeAt(4 * k + 3) << 24);
    const list = [];
    const inShip = (x, z) => { const [ax, az] = SHIP.a, [bx, bz] = SHIP.b, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = ((x - ax) * dx + (z - az) * dz) / l2; return t > -0.05 && t < 1.05 && Math.hypot(x - ax - dx * t, z - az - dz * t) < SHIP.w; };
    const P = YOKO_PLACES;
    let k = 0;
    while (k < n) {
      const t = I[k], h0 = I[k + 1] / 10, base = I[k + 2] / 10, m = I[k + 3]; k += 4;
      const pts = []; for (let j = 0; j < m; j++) { pts.push([I[k] / 10, I[k + 1] / 10]); k += 2; }
      let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= m; cz /= m;
      // ラグーンタワーの敷地・係留船・タワー（専用のモデル）と重なる建物は置かない
      if (Math.hypot(cx - LAGOON.x, cz - LAGOON.z) < LAGOON.r || inShip(cx, cz) || Math.hypot(cx - P.tower.x, cz - P.tower.z) < 22) continue;
      list.push({ t, h: h0, base, pts, cx, cz, style: districtOf('yokohama', cx, cz).style });
    }
    // 赤レンガの倉庫の壁に接する小さな建物は描かない（名所の形をくずす）
    { const Q = list.filter((B) => B.t === 9).map((B) => obb(B.pts)); for (let i = list.length - 1; i >= 0; i--) { const B = list[i]; if (B.t !== 9 && Q.some((o) => { const dx = B.cx - o.x, dz = B.cz - o.z; return Math.abs(dx * o.ux + dz * o.uz) < o.L / 2 + 26 && Math.abs(-dx * o.uz + dz * o.ux) < o.W / 2 + 22; })) list.splice(i, 1); } }
    this.kit.tick('lanes'); for (const B of list) this.kit.rasterPoly(B.pts, 1); this.prepareLanes(); for (const B of list) B.noOcc = true;
    { const L = YOKO_PLACES, out = [[L.hill, 120], [L.park, 150], [L.tower, 60], [LAGOON, LAGOON.r + 20], [L.brick, 170], [L.wheel, 90], [L.sail, 90]]; infill(this.kit, list, (x, z) => out.some(([q, r]) => Math.hypot(q.x - x, q.z - z) < r) || ROPEWAY_ENDS.some(([a, b]) => Math.hypot(a - x, b - z) < 45)); }
    this.tall = []; for (const B of list) if (B.h > 24) { let near = false; for (let k = 0; k < 8 && !near; k++) near = wetAt(B.cx + Math.cos(k * 0.785) * 170, B.cz + Math.sin(k * 0.785) * 170); if (near) this.tall.push([B.cx, B.cz, B.h, hash(B.cx, B.cz)]); }
    this.buildingCount = buildCity(this.kit, list);
    // 丘の木立（建物の中・道の上には立てない）
    for (const [x, z, h] of this.treeSpots) if (this.kit.free(x, z, 2, 1)) this.kit.tree(x, z, h, yokoH(x, z));
  }

  // ---- 首都高 新環状（K1横羽線・B湾岸線）と新山下の出入口の高架、横浜港の斜張橋の主塔 ----
  buildExpressway() {
    const deck = new Merge(), wall = new Merge(), lamp = new Merge(), pier = new Merge(), line = new Merge();
    const [X0, Z0, X1, Z1] = YK.box, M = 900;
    const lanes = [SHINKAN.CW, SHINKAN.CCW, SHINKAN.SYO, SHINKAN.SYI];
    for (const C of lanes) {
      const runs = []; let cur = null;
      for (let i = 0; i < C.n; i++) {
        const ok = C.x[i] > X0 - M && C.x[i] < X1 + M && C.z[i] > Z0 - M && C.z[i] < Z1 + M && C.kind[i] === 0;
        if (ok) { if (!cur) runs.push((cur = [])); cur.push(i); } else cur = null;
      }
      for (const run of runs) {
        if (run.length < 2) continue;
        const P = run.map((i) => [C.x[i], C.z[i]]), Y = (k) => C.y[run[k]], HW = (k) => C.hw[run[k]] + 0.6, gnd = (k) => yokoH(P[k][0], P[k][1]);
        const elev = (k) => Y(k) - gnd(k) > 1.2;
        deck.ribbon(P, HW, (k) => Y(k) + 0.02);
        deck.ribbon(P, HW, (k) => (elev(k) ? Y(k) - 1.6 : gnd(k)));
        // 出入口の連絡路の地上の区間（街路と同じ高さ・街路の上）には壁を立てない（物理の擁壁と同じく、地面から 0.3m 以上の所だけ）
        const atGrade = C === SHINKAN.SYO || C === SHINKAN.SYI ? (k) => Y(k) - gnd(k) < 0.3 : null;
        for (const sd of [-1, 1]) {
          wall.wall(P, (k) => sd * HW(k), (k) => (elev(k) ? Y(k) - 1.6 : gnd(k)), (k) => Y(k) + 1.1, atGrade);
          line.ribbon(P, 0.08, (k) => Y(k) + 0.05, { off: (k) => sd * (HW(k) - 0.9) });
        }
        let acc = 0;
        for (let k = 0; k < P.length - 1; k++) {
          const len = Math.hypot(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]);
          if (Math.floor((acc + len) / 34) > Math.floor(acc / 34)) {
            const rot = Math.atan2(P[k + 1][0] - P[k][0], P[k + 1][1] - P[k][1]);
            if (Y(k) - gnd(k) > 5 && this.corridor.query(P[k][0], P[k][1]).d > 1.5) pier.box(P[k][0], gnd(k), P[k][1], 2.4, Y(k) - 1.6 - gnd(k), 2.4, rot);
            lamp.box(P[k][0] + Math.cos(rot) * HW(k), Y(k) + 1.1, P[k][1] - Math.sin(rot) * HW(k), 0.18, 9, 0.18);
            lamp.box(P[k][0] + Math.cos(rot) * (HW(k) - 1.4), Y(k) + 9.9, P[k][1] - Math.sin(rot) * (HW(k) - 1.4), 1.6, 0.2, 0.5, rot);
          }
          acc += len;
        }
      }
    }
    this.scene.add(deck.mesh(new THREE.MeshLambertMaterial({ color: 0x6e7178 })));
    this.scene.add(wall.mesh(new THREE.MeshLambertMaterial({ color: 0x9a9ea6, emissive: 0x16181c })));
    this.scene.add(pier.mesh(new THREE.MeshLambertMaterial({ color: 0x8a8d94 })));
    this.scene.add(lamp.mesh(new THREE.MeshBasicMaterial({ color: 0xffd59a })));
    this.scene.add(line.mesh(new THREE.MeshBasicMaterial({ color: 0xcfd0c8 })));
    // 港の斜張橋（本牧の北。B湾岸線の一番高い所の前後に H 形の主塔 2 基と斜めのケーブル。夜は白くライトアップ）
    const C = SHINKAN.CW;
    let pk = -1;
    for (let i = 0; i < C.n; i++) if (C.z[i] < Z0 + 200 && C.z[i] > Z0 - 1500 && C.x[i] > -8200 && C.x[i] < -6800 && (pk < 0 || C.y[i] > C.y[pk])) pk = i;
    if (pk >= 0 && C.y[pk] > 30) {
      const tw = new Merge(), cab = [], s0 = C.s[pk];
      const at = (s) => { let i = pk; while (i > 0 && C.s[i] > s) i--; while (i < C.n - 1 && C.s[i] < s) i++; return i; };
      for (const ds of [-230, 230]) {
        const i = at(s0 + ds), x = C.x[i], z = C.z[i], rot = Math.atan2(C.tx[i], C.tz[i]), y0 = C.y[i];
        const nx = C.tz[i], nz = -C.tx[i], w = 22;
        for (const sd of [-1, 1]) tw.box(x + nx * w * sd, -2, z + nz * w * sd, 5, 172, 6, rot);
        tw.box(x, 158, z, 4, 5, 2 * w + 5, rot + Math.PI / 2); tw.box(x, y0 - 6, z, 4, 3.5, 2 * w + 5, rot + Math.PI / 2);
        // ケーブル（主塔の上から橋桁へ、前後 11 本ずつ）
        for (const sd of [-1, 1]) for (const dir of [-1, 1]) for (let k = 1; k <= 11; k++) {
          const j = at(C.s[i] + dir * k * 20), tx = x + nx * w * sd, tz = z + nz * w * sd;
          cab.push(tx, 150 - k * 3, tz, C.x[j] + nx * (w - 2) * sd, C.y[j] + 1, C.z[j] + nz * (w - 2) * sd);
        }
        this.blink.push(this.redLight(x, 172.5, z));
      }
      this.scene.add(tw.mesh(new THREE.MeshLambertMaterial({ color: 0xdfe6f0, emissive: 0x4a5668 })));
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cab, 3));
      this.scene.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0xcfe4ff })));
    }
  }

  // ---- 桟橋・岸壁（桟橋の線を低い床版に）----
  buildPiers() {
    const d = new Merge();
    for (const P of YK.piers) d.ribbon(P, 0.6, 2.2);
    this.scene.add(d.mesh(new THREE.MeshLambertMaterial({ color: 0x6a6660 })));
  }

  redLight(x, y, z) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2020, fog: false }));
    m.position.set(x, y, z); this.scene.add(m);
    return m;
  }

  // 看板（両面）
  sign(text, x, y, z, rot, w = 10, h = 1.6, color = '#fff', bg = 'rgba(10,14,30,0.92)', glow = '#33e1ff') {
    const mat = signMat(textSprite(text, color, bg, Math.min(92, Math.floor(960 / Math.max(1, text.length))), glow));
    const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    s.position.set(x, y, z); s.rotation.y = rot; this.scene.add(s);
    return s;
  }
  nearCourse(x, z) { return yokoNearestRoad(x, z); }

  // ---- ランドマーク（形は実在のものに似せ、名前は架空）----
  buildLandmarks() {
    const S = this.scene, L = YOKO_PLACES;
    const facing = (P) => { const c = this.nearCourse(P.x, P.z); return Math.atan2(c.x - P.x, c.z - P.z); };
    // 海沿いの公園：芝生・並木・水辺の柵と街灯
    {
      const r = rng(41), trees = [], lamps = [];
      const edge = [[-9785, 24805], [-9700, 24840], [-9590, 24890], [-9480, 24950], [-9395, 25010]];
      { // 芝生：4m のます目で地面に沿わせ、車道・歩道・水面にはかけない
        const K = this.kit, inL = (x, z) => { for (let k = 0; k < edge.length - 1; k++) { const [ax, az] = edge[k], [bx, bz] = edge[k + 1], l = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / l, tz = (bz - az) / l, u = (x - ax) * tx + (z - az) * tz, v = -(x - ax) * tz + (z - az) * tx; if (u >= -1 && u <= l + 1 && v > 4 && v < 56) return true; } return false; }, H = new Map(), hy = (x, z) => { const k = x * 65536 + z; let v = H.get(k); if (v === undefined) H.set(k, (v = yokoH(x, z) + 0.035)); return v; };
        for (let x = -9812; x < -9380; x += 4) for (let z = 24800; z < 25064; z += 4) { if (!inL(x + 2, z + 2)) continue; let ok = true; for (const [a, b] of [[0.4, 0.4], [3.6, 0.4], [0.4, 3.6], [3.6, 3.6]]) if (K.look(x + a, z + b) & 6 || wetAt(x + a, z + b)) ok = false; if (!ok || K.onAny(x + 2, z + 2, 4.6, hy(x, z))) continue; const g = K.C.at('cover', x, z); g.rgb(0x7fa055, 0.9 + 0.2 * hash(x, z)); g.quad(x, hy(x, z), z, x + 4, hy(x + 4, z), z, x + 4, hy(x + 4, z + 4), z + 4, x, hy(x, z + 4), z + 4, 0, 1, 0, x * 0.14, z * 0.14, (x + 4) * 0.14, (z + 4) * 0.14); }
      }
      for (let k = 0; k < edge.length - 1; k++) for (let t = 0; t < 1; t += 0.08) {
        const x = edge[k][0] + (edge[k + 1][0] - edge[k][0]) * t, z = edge[k][1] + (edge[k + 1][1] - edge[k][1]) * t;
        const dx = edge[k + 1][0] - edge[k][0], dz = edge[k + 1][1] - edge[k][1], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
        for (const o of [12, 46]) { const px = x + nx * o + (r() - 0.5) * 4, pz = z + nz * o + (r() - 0.5) * 4; if (this.corridor.query(px, pz).d > 3) trees.push([px, pz, 7 + r() * 4, yokoH(px, pz)]); }
        if (this.corridor.query(x + nx * 4, z + nz * 4).d > 0.6) lamps.push([x + nx * 4, z + nz * 4]); // 車道の中には立てない
      }
      this.addTrees(trees);
      const lm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.4, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff0d0 }), lamps.length);
      const pl = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.09, 4, 6).translate(0, 2, 0), new THREE.MeshLambertMaterial({ color: 0x2a2e36 }), lamps.length);
      const m = new THREE.Matrix4();
      lamps.forEach(([x, z], i) => { const y = yokoH(x, z); m.makeTranslation(x, y, z); pl.setMatrixAt(i, m); m.makeTranslation(x, y + 4.2, z); lm.setMatrixAt(i, m); });
      S.add(lm, pl);
{ // 公園の名前の板（芝生の中・道から離して・柱つき）
        const x = L.park.x + 48, z = L.park.z + 14, y = yokoH(x, z), a = facing({ x, z }), g = this.kit.C.at('tree', x, z); this.sign(L.park.name, x, y + 1.9, z, a, 7, 1.1, '#dfffe0', 'rgba(10,40,20,0.96)', '#3ddc6a'); g.rgb(0x5a4632); g.box(x - Math.sin(a) * 0.12, y - 0.2, z - Math.cos(a) * 0.12, 7.4, 2.8, 0.12, a); for (const s of [-1, 1]) g.box(x + Math.cos(a) * s * 3.5 - Math.sin(a) * 0.1, y - 0.3, z - Math.sin(a) * s * 3.5 - Math.cos(a) * 0.1, 0.35, 3.2, 0.35, a);
      }
    }
    this.buildShip();
    this.buildHarborTower();
    // 丘の上の公園：展望台（テラス・手すり・あずまや）と灯り
    {
      const P = L.hill, y = yokoH(P.x, P.z), deck = new Merge();
      deck.box(P.x, y - 1, P.z, 30, 1.2, 14, 0.6);
      deck.box(P.x, y + 0.2, P.z, 9, 0.3, 9, 0.6); for (const [a, b] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) deck.box(P.x + a * Math.cos(0.6) + b * Math.sin(0.6), y, P.z - a * Math.sin(0.6) + b * Math.cos(0.6), 0.3, 3.2, 0.3);
      deck.box(P.x, y + 3.2, P.z, 10, 0.4, 10, 0.6);
      S.add(deck.mesh(new THREE.MeshLambertMaterial({ color: 0xcfc6b4, emissive: 0x2a261e })));
      this.kit.haloAt(P.x, y + 3, P.z, 0xffe0b0, 1); this.kit.pool(P.x, P.z, 1, 0, 34, 24, 0xffd8a0, 0.4, y + 0.25);
      this.sign(L.hill.name, P.x + 12, y + 2.5, P.z + 10, facing(P), 9, 1.3, '#dfffe0', 'rgba(10,40,20,0.92)', '#3ddc6a');
    }
    this.buildCranes();
    // 新山下の出入口の案内（街路側の端）
    {
      const C = SHINKAN.SYI, i = 6;
      this.sign('首都高 新山下入口 ↑  湾岸線・横羽線 東京方面', C.x[i] - C.tz[i] * 6, C.y[i] + 5.5, C.z[i] + C.tx[i] * 6, Math.atan2(C.tx[i], C.tz[i]) + Math.PI, 12, 1.6, '#fff', 'rgba(0,110,60,0.97)', '#6bff9a');
    }
  }

  // 係留された昔の客船（黒い船体・白い上部構造・煙突 1 本・マスト 2 本。夜は電飾）
  buildShip() {
    const [ax, az] = SHIP.a, [bx, bz] = SHIP.b, L = Math.hypot(bx - ax, bz - az), rot = Math.atan2(bx - ax, bz - az);
    const g = shipModel(L);
    g.position.set((ax + bx) / 2, 0, (az + bz) / 2); g.rotation.y = rot - Math.PI / 2;
    this.scene.add(g);
    this.sign(YOKO_PLACES.ship.name, (ax + bx) / 2 + 20, 5, (az + bz) / 2 + 26, rot, 10, 1.4, '#fff', 'rgba(10,20,50,0.92)', '#7fb2ff');
  }

  // 十角形の展望塔（格子の外殻・頂部の展望室・赤い航空障害灯。夜は外殻がライトアップ）
  buildHarborTower() {
    const P = YOKO_PLACES.tower, y = yokoH(P.x, P.z), g = new THREE.Group(), H = 106;
    const lattice = canvasTex(64, 128, (c, w, h) => { c.fillStyle = 'rgba(0,0,0,0)'; c.clearRect(0, 0, w, h); c.strokeStyle = '#ff5a3a'; c.lineWidth = 5; for (let k = -h; k < h * 2; k += 32) { c.beginPath(); c.moveTo(0, k); c.lineTo(w, k + 32); c.moveTo(w, k); c.lineTo(0, k + 32); c.stroke(); } });
    lattice.wrapS = lattice.wrapT = THREE.RepeatWrapping; lattice.repeat.set(10, 12);
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 13, H - 12, 10, 1, true), new THREE.MeshBasicMaterial({ map: lattice, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    shell.position.y = (H - 12) / 2; g.add(shell);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.4, H - 8, 10), new THREE.MeshLambertMaterial({ color: 0xbfc4cc, emissive: 0x30343a })); core.position.y = (H - 8) / 2; g.add(core);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 8.5, 8, 10), new THREE.MeshLambertMaterial({ color: 0x9fb8d8, emissive: 0x7088b0 })); deck.position.y = H - 10; g.add(deck);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(4, 9.5, 3, 10), new THREE.MeshLambertMaterial({ color: 0xd8dce2 })); cap.position.y = H - 4.5; g.add(cap);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 6, 10), new THREE.MeshLambertMaterial({ color: 0xc8c4bc, emissive: 0x24221e })); base.position.y = 3; g.add(base);
    g.position.set(P.x, y, P.z); this.scene.add(g);
    this.blink.push(this.redLight(P.x, y + H - 1.5, P.z));
    this.sign(P.name, P.x, y + 9, P.z + 16, 0, 12, 1.6, '#fff', 'rgba(140,20,20,0.95)', '#ff8a6a');
  }

  // 一番近い走れる道の点（網の上）：{x,z,nx,nz,hw,L,s,tx,tz}
  onRoad(x, z) {
    let b = null, bd = 1e9; for (const L of this.kit.net.links) for (let i = 0; i < L.n; i++) { const q = L.P[i], d = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (d < bd) { bd = d; b = [L, L.s[i]]; } }
    const p = this.kit.net.at(b[0], b[1]); return { ...p, L: b[0], s: b[1], tx: p.nz, tz: -p.nx, d: Math.sqrt(bd) };
  }
  // 車では入れない通り：建物の間の真ん中を探してなめらかな線にし、建物を描く前に「道」として印をつける（店先が通りを向く）
  prepareLanes() {
    const K = this.kit; this.lanes = [];
    for (const R of LANES) {
      const Q = []; for (let k = 0; k < R.pts.length - 1; k++) { const [ax, az] = R.pts[k], [bx, bz] = R.pts[k + 1], l = Math.hypot(bx - ax, bz - az), n = Math.round(l / 4); for (let j = 0; j < n; j++) Q.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n, -(bz - az) / l, (bx - ax) / l]); }
      const o = Q.map(([x, z, nx, nz]) => { let best = 0, bw = -1; for (let c = -9; c <= 9; c += 1) { let w = 0; while (w < 6 && !(K.look(x + nx * (c + w), z + nz * (c + w)) & 1) && !(K.look(x + nx * (c - w), z + nz * (c - w)) & 1)) w += 1; const v = w - Math.abs(c) * 0.12; if (v > bw) { bw = v; best = c; } } return best; });
      const P = Q.map(([x, z, nx, nz], i) => { let s = 0, m = 0; for (let j = -6; j <= 6; j++) if (o[i + j] != null) { s += o[i + j]; m++; } const c = s / m; return { x: x + nx * c, z: z + nz * c, nx, nz }; });
      for (const p of P) for (let f = -R.w; f <= R.w; f += 1.5) if (!(K.look(p.x + p.nx * f, p.z + p.nz * f) & 1)) K.mark(p.x + p.nx * f, p.z + p.nz * f, 2);
      this.lanes.push({ ...R, P });
    }
  }
  // 元町（白いアーチと街灯）・中華街（門 4 基・提灯の列）
  buildStreets() {
    const K = this.kit, C = K.C; K.tick('streets');
    for (const R of this.lanes) {
      let n = 0; R.P.forEach((p, i) => {
        const q = R.P[i + 1]; if (!q) return; const y = (x, z) => yokoH(x, z) + 0.02, g = C.at('walk', p.x, p.z); g.rgb(R.style === 'china' ? 0xc8a088 : 0xd8d2c6); const A = [p.x - p.nx * R.w, p.z - p.nz * R.w], B = [p.x + p.nx * R.w, p.z + p.nz * R.w], D = [q.x + q.nx * R.w, q.z + q.nz * R.w], E = [q.x - q.nx * R.w, q.z - q.nz * R.w];
        g.quad(A[0], y(...A), A[1], B[0], y(...B), B[1], D[0], y(...D), D[1], E[0], y(...E), E[1], 0, 1, 0, 0, i * 2, R.w, i * 2 + 2);
        if (K.corridor.query(p.x, p.z).d < 5) return;
        if (i % 4 === 2) for (const sd of [-1, 1]) { const x = p.x + p.nx * sd * (R.w - 0.6), z = p.z + p.nz * sd * (R.w - 0.6); if (!(K.look(x, z) & 1)) { K.lamp(R.style === 'china' ? 'china' : 'moto', x, z, -p.nx * sd, -p.nz * sd, y(x, z)); n++; } }
        if (R.style === 'china' && i % 3 === 0) this.lanternRow(p.x, p.z, p.nx, p.nz, R.w, y(p.x, p.z));
      });
      // 通りの口（走れる道と交わる所）に門・アーチ
      let last = -99; R.P.forEach((p, i) => { const d = K.corridor.query(p.x, p.z).d; if (d > 1.2 && d < 5.5 && i - last > 6) { last = i; const h = Math.atan2(-p.nz, p.nx) + Math.PI / 2; void h; if (R.style === 'shopping') this.motoArch(p.x, p.z, p.nx, p.nz, R.w + 0.4, yokoH(p.x, p.z)); } });
    }
    const at = (x, z) => this.onRoad(x, z); // 柱が車道の外になる所
    for (const g of CHINA_GATES) { const p = K.clear.gate(at, g.x, g.z, (w) => [w + 1.5, w + 3.5]); this.chinaGate(p.x, p.z, p.nx, p.nz, p.hw + 1.5, yokoH(p.x, p.z), g.name); }
    for (const [x, z] of MOTO_ARCHES) { const p = K.clear.gate(at, x, z, (w) => [w + 1.4]); this.motoArch(p.x, p.z, p.nx, p.nz, p.hw + 1.4, yokoH(p.x, p.z)); }
    // 中華街の走れる通り：道をまたぐ提灯の列
    for (const L of K.net.links) if (L.style === 'china' && !L.inner && L.hw < 6 && districtOf('yokohama', L.mx, L.mz).id === 'china') for (let s = 9; s < L.len - 6; s += 15) { const p = K.net.at(L, s); if (p.up) continue; this.lanternRow(p.x, p.z, p.nx, p.nz, p.hw + 1.6, yokoH(p.x, p.z)); }
  }
  lanternRow(x, z, nx, nz, w, y) { const K = this.kit, W = K.wires, k = Math.floor(x / 300) + ',' + Math.floor(z / 300); if (!W.get(k)) W.set(k, []); const n = Math.max(3, Math.round((2 * w) / 1.5)); let q = null; for (let i = 0; i <= n; i++) { const f = i / n, a = (f - 0.5) * 2 * w, h = y + 6.3 - 1.0 * 4 * f * (1 - f) * 0.7, p = [x + nx * a, h, z + nz * a]; if (q) W.get(k).push(...q, ...p); q = p; if (i && i < n) K.lantern(p[0], p[1] - 0.42, p[2], 0.26, i % 3 ? 0xff3a20 : 0xffb030); } K.haloAt(x, y + 5.2, z, 0xff6a30, 0.45); }
  // 牌楼：4 本の朱の柱・青緑の組物・三段の反り屋根・金の扁額。w：中央の間の半幅（柱は車道の外）
  chinaGate(x, z, nx, nz, w, y, name) {
    w = this.outside(x, z, nx, nz, w, 0);
    const K = this.kit, g = K.C.at('tree', x, z), rot = Math.atan2(-nz, nx), tx = nz, tz = -nx, at = (a, h, b = 0) => [x + nx * a + tx * b, y + h, z + nz * a + tz * b], R = 0xc01a1c, box = (a, h, W, H, D, c, k = 1) => { g.rgb(c, k); const p = at(a, h); g.box(p[0], p[1], p[2], W, H, D, rot, true); };
    for (const a of [-w - 2, -w, w, w + 2]) { const inn = Math.abs(a) === w, H = inn ? 8 : 5.6, p = at(a, 0); K.posts.push([p[0], p[2], y, 'gate']); g.rgb(0xb8b4a8); g.box(p[0], y - 0.2, p[2], 0.95, 0.9, 0.95, rot); g.rgb(R); g.cyl(p[0], y, p[2], 0.32, 0.3, H, 9); g.rgb(0xe0b040); g.cyl(p[0], y + H - 1.1, p[2], 0.35, 0.35, 0.16, 9); }
    box(0, 6.5, 2 * w, 0.55, 0.42, R); box(0, 7.6, 2 * w + 0.6, 0.6, 0.5, 0x1c6a78); box(0, 8.2, 2 * w + 0.9, 0.35, 0.8, 0xd8a838); for (const s of [-1, 1]) { box(s * (w + 1), 4.6, 2, 0.45, 0.4, R); box(s * (w + 1), 5.2, 2.4, 0.4, 0.5, 0x1c6a78); box(s * (w + 1), 5.6, 2.6, 0.25, 0.75, 0xd8a838); }
    // 反り屋根：中央が低く端が上がる
    const roof = (a0, W, h, D, H) => { const n = 8, f = (t) => H * 0.42 * Math.pow(Math.abs(t), 2.6); for (let i = 0; i < n; i++) { const t0 = -1 + (2 * i) / n, t1 = -1 + (2 * (i + 1)) / n; for (const s of [-1, 1]) { g.rgb(0x2a8a5c, i % 2 ? 1 : 0.86); const A = at(a0 + t0 * W, h + f(t0), s * D), B = at(a0 + t1 * W, h + f(t1), s * D), E = at(a0 + t1 * W * 0.88, h + H + f(t1) * 0.7, 0), F = at(a0 + t0 * W * 0.88, h + H + f(t0) * 0.7, 0); g.quad(...A, ...B, ...E, ...F, tx * s * 0.6, 0.8, tz * s * 0.6); g.rgb(0xe0b040); const A2 = at(a0 + t0 * W, h + f(t0) - 0.16, s * D), B2 = at(a0 + t1 * W, h + f(t1) - 0.16, s * D); g.quad(...A2, ...B2, ...B, ...A, tx * s, 0, tz * s); g.rgb(0x8a1418); g.quad(...A2, ...B2, ...at(a0 + t1 * W, h - 0.1, 0), ...at(a0 + t0 * W, h - 0.1, 0), 0, -1, 0); } g.rgb(0xe0b040); const E = at(a0 + t0 * W * 0.88, h + H + f(t0) * 0.7 + 0.08, 0), F = at(a0 + t1 * W * 0.88, h + H + f(t1) * 0.7 + 0.08, 0); g.beam(...E, ...F, 0.26, 0.3); } };
    roof(0, w + 0.9, 8.6, 1.5, 1.15); roof(0, w * 0.55, 10.3, 1.2, 1.0); box(0, 9.5, w, 0.9, 0.6, R); for (const s of [-1, 1]) roof(s * (w + 1.2), 1.7, 5.9, 1.15, 0.85);
    this.gateBoard(name, x, y + 7.1, z, tx, tz, 3.4, 1.15, 'rgba(18,40,110,0.98)', '#ffd860'); for (const a of [-w + 0.9, w - 0.9]) K.lantern(...at(a, 5.6), 0.46); for (const s of [-1, 1]) K.pool(...[0, 2].map((k) => at(0, 0, s * 4)[k]), nx, nz, 2 * w + 8, 12, 0xff9a5a, 0.3); K.haloAt(...at(0, 8.4), 0xffa050, 1.1);
    for (const s of [-1, 1]) for (const a of [-w + 0.3, 0, w - 0.3]) { const e = K.C.at('glow', x, z); e.rgb(0xffd890); const p = at(a * 0.7, 8.05, s * 0.45); e.box(p[0], p[1], p[2], 0.5, 0.1, 0.12, rot); }
  }
  // 門・アーチの半幅：柱が縁石（角を丸めて外へ広げた所も）の外に立つまで広げる
  outside(x, z, nx, nz, w, b) { const K = this.kit; for (let k = 0; k < 10; k++, w += 0.2) if (![-1, 1].some((s) => [-b, b].some((t) => K.inFill(x + nx * w * s + nz * t, z + nz * w * s - nx * t)))) break; return w; }
  gateBoard(text, x, y, z, tx, tz, w, h, bg, fg) { for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: textSprite(text, fg, bg, 118, fg) })); m.position.set(x + tx * 0.34 * s, y, z + tz * 0.34 * s); m.rotation.y = Math.atan2(tx * s, tz * s); m.material.map.repeat.set(0.62, 1); m.material.map.offset.set(0.19, 0); this.kit.C.add(m, 700); m.updateMatrix(); m.updateMatrixWorld(); } }
  // 元町のアーチ：白い鋼の二重アーチと鳥の飾り・電球の列
  motoArch(x, z, nx, nz, w, y) {
    w = this.outside(x, z, nx, nz, w, 0.45);
    const K = this.kit, g = K.C.at('tree', x, z), e = K.C.at('glow', x, z), tx = nz, tz = -nx, at = (a, h, b = 0) => [x + nx * a + tx * b, y + h, z + nz * a + tz * b], n = 14, H0 = 5.2, R = Math.min(3.2, w * 0.5); g.rgb(0xf0f0ea);
    for (const s of [-1, 1]) { for (const b of [-0.45, 0.45]) { const p = at(s * w, 0, b); K.posts.push([p[0], p[2], y, 'arch']); g.cyl(p[0], y - 0.3, p[2], 0.2, 0.15, H0 + 0.3, 7); } g.beam(...at(s * w, 2.2, -0.45), ...at(s * w, 2.2, 0.45), 0.08); g.rgb(0xb8b4a8); const p = at(s * w, 0); g.box(p[0], y - 0.2, p[2], 0.9, 0.7, 1.6, Math.atan2(-nz, nx)); g.rgb(0xf0f0ea); }
    for (let i = 0; i < n; i++) { const t0 = Math.PI * (i / n), t1 = Math.PI * ((i + 1) / n); for (const b of [-0.45, 0.45]) { g.beam(...at(-Math.cos(t0) * w, H0 + Math.sin(t0) * R, b), ...at(-Math.cos(t1) * w, H0 + Math.sin(t1) * R, b), 0.22); g.beam(...at(-Math.cos(t0) * w * 0.94, H0 - 0.5 + Math.sin(t0) * R, b), ...at(-Math.cos(t1) * w * 0.94, H0 - 0.5 + Math.sin(t1) * R, b), 0.12); } g.beam(...at(-Math.cos(t0) * w, H0 + Math.sin(t0) * R, -0.45), ...at(-Math.cos(t0) * w, H0 + Math.sin(t0) * R, 0.45), 0.08); e.rgb(0xfff0c8); for (const b of [-0.6, 0.6]) { const q = at(-Math.cos(t0) * w, H0 + 0.05 + Math.sin(t0) * R, b); e.blob(q[0], q[1], q[2], 0.1, 0.1, 0.1, 1, 1, 5, 3); } }
    // 鳥：広げた翼
    const top = H0 + R + 0.35; g.rgb(0xe8c860); for (const s of [-1, 1]) { g.quad2(...at(0, top + 0.2), ...at(s * 1.9, top + 1.5), ...at(s * 1.4, top + 0.8), ...at(s * 0.4, top + 0.1), tx, 0, tz); g.quad2(...at(0, top + 0.6), ...at(s * 1.0, top + 1.9), ...at(s * 0.9, top + 1.1), ...at(0, top + 0.2), tx, 0, tz); } g.beam(...at(0, top - 0.3), ...at(0, top + 1.5), 0.2);
    this.gateBoard('元町', x, y + H0 + R * 0.42, z, tx, tz, 3.4, 1.0, 'rgba(24,46,96,0.97)', '#ffffff'); K.haloAt(...at(0, H0 + R * 0.6), 0xfff0d0, 0.9); for (const s of [-1, 1]) { const p = at(0, 0, s * 3); K.pool(p[0], p[2], nx, nz, 2 * w + 8, 11, 0xffe8c0, 0.2); }
  }
  // 岸壁の灯り（海沿いの公園・新港・ふ頭）と、対岸から見える高い建物・観覧車の映り込み
  buildWaterfront() {
    const K = this.kit; let n = 0;
    for (const P of YK.coast) { let acc = 0; for (let k = 0; k < P.length - 1; k++) { const [ax, az] = P[k], [bx, bz] = P[k + 1], l = Math.hypot(bx - ax, bz - az); if (l < 0.5) continue; for (let d = 26 - (acc % 26); d < l; d += 26) { let x = ax + ((bx - ax) * d) / l, z = az + ((bz - az) * d) / l, nx = -(bz - az) / l, nz = (bx - ax) / l; if (wetAt(x + nx * 14, z + nz * 14)) { nx = -nx; nz = -nz; } if (wetAt(x + nx * 9, z + nz * 9)) continue; x += nx * 3; z += nz * 3; if (wetAt(x, z) || K.look(x, z) & 3 || !K.free(x, z, 2, 2)) continue; const port = K.style(x, z) === 'port'; if (port && n % 2) { n++; continue; } K.lamp(port ? 'sodium' : 'quay', x, z, nx, nz, yokoH(x, z)); n++; } acc += l; } }
    const W = WHEEL; for (const [dx, c, k] of [[-30, 0x7fe0ff, 2.4], [0, 0xff8ad0, 2.6], [30, 0xffe08a, 2.4]]) K.water.push([W.x + dx * 0.7, 60, W.z + dx * 0.7, c, k]); { const T = YOKO_PLACES.tower; K.water.push([T.x, 90, T.z, 0xff6a3a, 2.4]); }
    for (const [x, z, h, r] of this.tall) K.water.push([x, h * 0.55, z, r < 0.6 ? 0xffe0b0 : 0xcfe4ff, 0.9]);
  }

  // 本牧ふ頭のコンテナクレーン（岸壁の長い直線に沿って。赤白の脚・ブーム、夜は照明）とコンテナの山
  buildCranes() {
    const cr = new Merge(), wh = new Merge(), cont = [], r = rng(77), spots = [];
    for (const P of YK.coast) for (let k = 0; k < P.length - 1; k++) {
      const [ax, az] = P[k], [bx, bz] = P[k + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 160 || ax < -7700 || bx < -7700 || az < 25300 || bz < 25300 || az > 27800) continue;
      const tx = (bx - ax) / len, tz = (bz - az) / len;
      // 海の側（法線の向き）：格子で水面のある側
      let nx = -tz, nz = tx; const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const wetAt = (x, z) => { const i = Math.round((x - T.x0) / T.cell), j = Math.round((z - T.z0) / T.cell); return WET[j * T.nx + i]; };
      if (!wetAt(mx + nx * 25, mz + nz * 25)) { nx = -nx; nz = -nz; }
      if (!wetAt(mx + nx * 25, mz + nz * 25)) continue;
      for (let d = 40; d < len - 30; d += 85) spots.push([ax + tx * d - nx * 14, az + tz * d - nz * 14, Math.atan2(nx, nz)]);
    }
    for (const [x, z, rot] of spots.slice(0, 26)) {
      const y = yokoH(x, z), c = Math.cos(rot), s = Math.sin(rot);
      const P = (f, l) => [x + s * f + c * l, z + c * f - s * l]; // f：海の方向、l：岸壁に沿う方向
      for (const [f, l] of [[-15, -9], [-15, 9], [15, -9], [15, 9]]) { const [px, pz] = P(f, l); (l < 0 ? cr : wh).box(px, y, pz, 1.4, 38, 1.4, rot); }
      for (const l of [-9, 9]) { const [px, pz] = P(0, l); cr.box(px, y + 38, pz, 2, 2.4, 34, rot); }
      const [bx, bz] = P(18, 0); cr.box(bx, y + 44, bz, 3, 2.2, 110, rot); // ブーム（海側へ）
      const [hx, hz] = P(-6, 0); wh.box(hx, y + 40, hz, 12, 6, 10, rot);
      const [lx, lz] = P(40, 0); this.blink.push(this.redLight(lx, y + 47, lz));
    }
    // コンテナ（岸壁の後ろに 5 段まで）
    for (const [x, z, rot] of spots.slice(0, 26)) for (let k = 0; k < 14; k++) {
      const f = -40 - r() * 90, l = (r() - 0.5) * 80, c = Math.cos(rot), s = Math.sin(rot), px = x + s * f + c * l, pz = z + c * f - s * l;
      if (this.corridor.query(px, pz).d < 7) continue; // 長さ 12m（向きによらず道に出ない）
      const n = 1 + Math.floor(r() * 5); for (let j = 0; j < n; j++) cont.push([px, yokoH(px, pz) + j * 2.6, pz, rot + Math.PI / 2, Math.floor(r() * 6)]);
    }
    this.scene.add(cr.mesh(new THREE.MeshLambertMaterial({ color: 0xc83030, emissive: 0x2a0808 })));
    this.scene.add(wh.mesh(new THREE.MeshLambertMaterial({ color: 0xe6e6e0, emissive: 0x2a2a28 })));
    const cols = [0xb03028, 0x2a5aa0, 0x2f8a4a, 0xc89030, 0x707478, 0x8a3a8a];
    const cm = new THREE.InstancedMesh(new THREE.BoxGeometry(12.2, 2.6, 2.44).translate(0, 1.3, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), cont.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), c = new THREE.Color();
    cont.forEach(([x, y, z, rr, ci], i) => { q.setFromEuler(e.set(0, rr, 0)); m.compose(p.set(x, y, z), q, one); cm.setMatrixAt(i, m); cm.setColorAt(i, c.set(cols[ci])); });
    this.scene.add(cm);
    // 照明塔（オレンジの強い灯り）
    if (spots.length) { const s0 = spots[Math.floor(spots.length / 2)]; this.sign(YOKO_PLACES.honmokuPier.name, s0[0] - Math.sin(s0[2]) * 60, yokoH(s0[0], s0[1]) + 12, s0[1] - Math.cos(s0[2]) * 60, s0[2], 22, 2.6, '#fff', 'rgba(10,30,70,0.95)', '#7fb2ff'); }
    this.craneCount = Math.min(26, spots.length);
  }

  // ---- ラグーンタワー（山下ふ頭の架空の超高層ビル群）：320m・245m・190m の八角形の塔と低層の基壇。夜は青緑の帯と頂部の光 ----
  buildLagoonTower() {
    const S = this.scene, { x: cx, z: cz } = LAGOON, y0 = yokoH(cx, cz);
    const glass = canvasTex(256, 512, (g, w, h) => {
      g.fillStyle = '#0b1622'; g.fillRect(0, 0, w, h); const r = rng(5150);
      for (let fy = 0; fy < 64; fy++) for (let fx = 0; fx < 16; fx++) { const f = r(), lit = r() < 0.2 + 0.24 * Math.abs(Math.sin(fy * 0.37)), k = 0.35 + 0.5 * f, c = r() < 0.55 ? [255, 214, 160] : [196, 224, 255]; g.fillStyle = lit ? `rgb(${c.map((v) => (v * k) | 0)})` : `rgb(${16 + r() * 8 | 0},${24 + r() * 10 | 0},${34 + r() * 10 | 0})`; g.fillRect(fx * 16 + 2, fy * 8 + 1, 12, 6); }
      g.fillStyle = 'rgba(60,240,220,0.9)'; for (let fy = 0; fy < h; fy += 128) g.fillRect(0, fy, w, 3);
    });
    glass.wrapS = glass.wrapT = THREE.RepeatWrapping;
    const towers = [
      { dx: 0, dz: 0, h: 320, r: 30, rot: 0.2, crown: 0x3cf0dc },
      { dx: -95, dz: 70, h: 245, r: 25, rot: 0.6, crown: 0xff5adc },
      { dx: 85, dz: 80, h: 190, r: 22, rot: -0.2, crown: 0x5aa0ff },
    ];
    // 基壇（3 棟をつなぐ低層部）：1階は道路が通り抜けられるピロティ（天井高 CLEAR m）。柱は道路の上に立てない。道路の上の天井には照明
    const CLEAR = 7.5, POD_TOP = 18, ROT = 0.12;
    const offRoad = (x, z, m) => this.corridor.query(x, z).d > m;
    const pcx = cx, pcz = cz + 45;
    const podMat = new THREE.MeshLambertMaterial({ color: 0x2a3440, emissive: 0x0c1218 });
    const pod = new THREE.Mesh(new THREE.BoxGeometry(230, POD_TOP - CLEAR, 120), podMat);
    pod.position.set(pcx, y0 + (POD_TOP + CLEAR) / 2, pcz); pod.rotation.y = ROT; S.add(pod);
    const podBand = new THREE.Mesh(new THREE.BoxGeometry(232, 1.2, 122), new THREE.MeshBasicMaterial({ color: 0x3cf0dc })); podBand.position.set(pcx, y0 + 15, pcz); podBand.rotation.y = ROT; S.add(podBand);
    // 天井（暗いグレー）と、通り抜ける入口の上の光る縁取り
    const ceil = new THREE.Mesh(new THREE.BoxGeometry(229, 0.4, 119), new THREE.MeshLambertMaterial({ color: 0x1c242c, emissive: 0x0a0e12 })); ceil.position.set(pcx, y0 + CLEAR + 0.15, pcz); ceil.rotation.y = ROT; S.add(ceil);
    const edgeM = new THREE.MeshBasicMaterial({ color: 0x3cf0dc });
    for (const [w, d, u, v] of [[231, 0.6, 0, 60.3], [231, 0.6, 0, -60.3], [0.6, 121, 115.3, 0], [0.6, 121, -115.3, 0]]) { const e = new THREE.Mesh(new THREE.BoxGeometry(w, 0.6, d), edgeM); const ex = pcx + u * Math.cos(ROT) + v * Math.sin(ROT), ez = pcz - u * Math.sin(ROT) + v * Math.cos(ROT); e.position.set(ex, y0 + CLEAR + 0.3, ez); e.rotation.y = ROT; S.add(e); }
    const cR = Math.cos(ROT), sR = Math.sin(ROT), toW = (u, v) => [pcx + u * cR + v * sR, pcz - u * sR + v * cR];
    const cols = [], lamps = [];
    for (let u = -108; u <= 108; u += 18) for (let v = -54; v <= 54; v += 18) { const [x, z] = toW(u, v); if (offRoad(x, z, 3.5)) cols.push([x, z, ROT]); }
    for (let u = -112; u <= 112; u += 8) for (let v = -56; v <= 56; v += 8) { const [x, z] = toW(u, v); if (!offRoad(x, z, -0.5)) lamps.push([x, z]); }
    // 塔：基壇と同じ高さ CLEAR から上に建て、足元は外周の柱（道路の上は除く）
    for (const t of towers) {
      const x = cx + t.dx, z = cz + t.dz;
      for (let k = 0; k < 8; k++) { const a = t.rot + (k + 0.5) * Math.PI / 4, px = x + Math.cos(a) * t.r * 0.82, pz = z + Math.sin(a) * t.r * 0.82; if (offRoad(px, pz, 3)) cols.push([px, pz, -a]); }
      if (offRoad(x, z, 3)) cols.push([x, z, t.rot]); // 中心のコア
      for (let u = -t.r + 4; u <= t.r - 4; u += 8) for (let v = -t.r + 4; v <= t.r - 4; v += 8) if (Math.hypot(u, v) < t.r - 3 && !offRoad(x + u, z + v, -0.5)) lamps.push([x + u, z + v]);
    }
    {
      const cg = new THREE.BoxGeometry(1.8, CLEAR, 1.8), cm = new THREE.MeshLambertMaterial({ color: 0x3a4652, emissive: 0x10161c });
      const im = new THREE.InstancedMesh(cg, cm, cols.length), o = new THREE.Object3D();
      cols.forEach(([x, z, h], i) => { o.position.set(x, yokoH(x, z) + CLEAR / 2 - 0.3, z); o.rotation.set(0, h, 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
      S.add(im);
      const lg = new THREE.BoxGeometry(3.2, 0.15, 0.7), lm = new THREE.MeshBasicMaterial({ color: 0xdff8ff });
      const il = new THREE.InstancedMesh(lg, lm, lamps.length);
      lamps.forEach(([x, z], i) => { o.position.set(x, y0 + CLEAR - 0.1, z); o.rotation.set(0, ROT, 0); o.updateMatrix(); il.setMatrixAt(i, o.matrix); });
      S.add(il);
      // ピロティの下の明るさ（数灯のポイントライト）
      for (let u = -100; u <= 100; u += 20) for (let v = -50; v <= 50; v += 20) this.kit.pool(...toW(u, v), 1, 0, 30, 30, 0xcfefff, 0.2);
    }
    for (const t of towers) {
      const x = cx + t.dx, z = cz + t.dz, g = new THREE.Group();
      // 上へ行くほど細くなる八角柱を 3 段に（段の境目に光の帯）
      const segs = [[0, 0.45, 1.0, 0.92], [0.45, 0.8, 0.92, 0.78], [0.8, 0.96, 0.78, 0.55]];
      for (const [a, b, ra, rb] of segs) {
        const hh = (b - a) * t.h, tex = glass.clone(); tex.needsUpdate = true; tex.repeat.set(4, hh / 70);
        const m = new THREE.Mesh(new THREE.CylinderGeometry(t.r * rb, t.r * ra, hh, 8, 1), new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 1.1, color: 0x9ab4c8 }));
        m.position.y = a * t.h + hh / 2; g.add(m);
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(t.r * rb + 0.6, t.r * rb + 0.6, 1.6, 8, 1, true), new THREE.MeshBasicMaterial({ color: t.crown, side: THREE.DoubleSide }));
        ring.position.y = b * t.h; g.add(ring);
      }
      // 頂部：光る冠と尖塔
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(t.r * 0.3, t.r * 0.55, 0.04 * t.h, 8, 1, true), new THREE.MeshBasicMaterial({ color: t.crown, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
      crown.position.y = 0.96 * t.h + 0.02 * t.h; g.add(crown);
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 1.6, 0.12 * t.h, 8), new THREE.MeshLambertMaterial({ color: 0xd0d8e0, emissive: 0x404850 }));
      spire.position.y = t.h + 0.06 * t.h; g.add(spire);
      this.kit.water.push([x, t.h * 0.9, z, t.crown, 2.2], [x, t.h * 0.45, z, 0xbfe8ff, 1.6]);
      g.position.set(x, y0 + CLEAR, z); g.rotation.y = t.rot; S.add(g);
      this.blink.push(this.redLight(x, y0 + CLEAR + t.h * 1.12 + 1, z));
    }
    this.sign('LAGOON TOWER  ラグーンタワー', cx, y0 + 22, cz + 106, 0.12, 40, 4, '#e8fffd', 'rgba(4,30,40,0.95)', '#3cf0dc');
    // 敷地の植栽と照明
    const trees = [], r = rng(88);
    for (let k = 0; k < 60; k++) { const a = r() * Math.PI * 2, d = 120 + r() * 45, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (this.corridor.query(x, z).d > 3 && !underLagoon(x, z, 4)) trees.push([x, z, 6 + r() * 4, yokoH(x, z)]); }
    this.addTrees(trees);
  }

  // ---- みなとみらい・新港（形は実在のものに似せ、名前は架空）：大観覧車・ロープウェイ・一番高いタワーの航空障害灯・レンガ館の看板 ----
  buildMinatoMirai() {
    const S = this.scene, P = YOKO_PLACES;
    // 大観覧車：A 字の脚・車輪（外輪・スポーク・60 のゴンドラ）・中心の時計の光る円盤。車輪はゆっくり回る
    {
      const W = WHEEL, y0 = yokoH(W.x, W.z), hub = y0 + W.r + 7, g = new THREE.Group();
      g.position.set(W.x, hub, W.z); g.rotation.y = W.rot; S.add(g);
      const legs = new Geo(); legs.rgb(0xd4d8de); // 脚：中心から地面へ斜めに4本（車輪の前後に2本ずつ）と横のつなぎ
      for (const sd of [-1, 1]) { for (const fx of [-1, 1]) legs.beam(0, 0, sd * 6, fx * 26, y0 - hub - 0.5, sd * 9, 1.9); for (const t of [0.45, 0.75]) legs.beam(-26 * t, (y0 - hub) * t, sd * (6 + 3 * t), 26 * t, (y0 - hub) * t, sd * (6 + 3 * t), 0.9); } legs.beam(0, 0, -6, 0, 0, 6, 2.4);
      const steel = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x20242c });
      g.add(new THREE.Mesh(legs.build(), steel));
      const wheel = new THREE.Group(); g.add(wheel); this.wheel = wheel;
      const rimMat = new THREE.MeshBasicMaterial({ color: 0x7fe0ff, fog: false });
      for (const dz of [-3.5, 3.5]) { const rim = new THREE.Mesh(new THREE.TorusGeometry(W.r, 0.5, 6, 96), rimMat); rim.position.z = dz; wheel.add(rim); }
      const sp = [], cols = [];
      for (let k = 0; k < 60; k++) { const a = (k / 60) * Math.PI * 2, c = new THREE.Color().setHSL((k / 60 + 0.55) % 1, 0.8, 0.6); for (const dz of [-3.5, 3.5]) { sp.push(0, 0, dz, Math.cos(a) * W.r, Math.sin(a) * W.r, dz); cols.push(c.r, c.g, c.b, c.r, c.g, c.b); } }
      const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
      wheel.add(new THREE.LineSegments(sg, new THREE.LineBasicMaterial({ vertexColors: true, fog: false })));
      const gon = new Merge();
      for (let k = 0; k < 60; k++) { const a = (k / 60) * Math.PI * 2; gon.box(Math.cos(a) * (W.r + 2.2), Math.sin(a) * (W.r + 2.2) - 1.4, 0, 2.4, 2.8, 2.4, 0); }
      wheel.add(gon.mesh(new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 0.6 })));
      clockFace(g);
      this.blink.push(this.redLight(W.x, hub + W.r + 3, W.z));
    }
    // ロープウェイ：両端の駅・途中の支柱・ケーブル・ゴンドラ（ケーブルに沿って動く）
    {
      const R = ROPEWAY, [ax, az] = R.a, [bx, bz] = R.b, L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L, nx = -tz, nz = tx, rot = Math.atan2(tx, tz);
      const towers = new Merge();
      [R.a, R.b].forEach(([x, z], k) => ropeStation(S, x, yokoH(x, z), z, R.h, rot + (k ? Math.PI : 0), k ? '運河公園のりば' : '桜木町のりば'));
      for (const f of [0.33, 0.66]) { const x = ax + (bx - ax) * f, z = az + (bz - az) * f, y = yokoH(x, z); towers.box(x, y, z, 2.2, R.h + 4 - y + yokoH(ax, az), 2.2, rot); towers.box(x, y + R.h + 3 - y + yokoH(ax, az), z, 12, 1.2, 1.6, rot + Math.PI / 2); }
      S.add(towers.mesh(new THREE.MeshLambertMaterial({ color: 0xbfc4cc, emissive: 0x1c2026 })));
      const ya = yokoH(ax, az) + R.h, yb = yokoH(bx, bz) + R.h, cab = [];
      for (const sd of [-1, 1]) { const o = sd * 5; cab.push(ax + nx * o, ya + 2, az + nz * o, bx + nx * o, yb + 2, bz + nz * o); }
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cab, 3));
      S.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0x9aa4b0 })));
      this.gondolas = [];
      for (let k = 0; k < 12; k++) { const m = gondolaMesh(k); S.add(m); this.gondolas.push({ m, f: k / 12, sd: k % 2 ? 1 : -1 }); }
      this.rope = { ax, az, bx, bz, ya, yb, nx, nz, rot };
    }
    // 一番高いタワー：屋上の航空障害灯と、名前の看板
    { const T = P.mmTower, y = yokoH(T.x, T.z); for (const [dx, dz] of [[-14, -14], [14, 14], [-14, 14], [14, -14]]) this.blink.push(this.redLight(T.x + dx, y + 297, T.z + dz)); }
    // レンガ館の看板（2つの倉庫の間の広場）
    this.sign(P.brick.name, P.brick.x, yokoH(P.brick.x, P.brick.z) + 6, P.brick.z, 0.27, 12, 1.8, '#fff3d8', 'rgba(90,30,20,0.95)', '#ffb070');
  }

  // TIME ATTACK のコース（本牧ホームコース・横浜GPコース）：コースの外へ出る脇道・交差点の入口に赤白のバリア（見えない壁の位置）と、スタート／フィニッシュライン
  setCourse(path) {
    this.parkedVisible = !path;
    if (this.courseGroup) { this.scene.remove(this.courseGroup); this.courseGroup = null; }
    if (!path || !path.C) return;
    const C = path.C, g = new THREE.Group(), corr = this.corridor, N = C.n;
    {
      const bar = new Merge();
      // コースが自分と交わる・並ぶ所（横浜GPの U ターン・同じ交差点を2回通る所）は、コースの別の区間の路面の上にバリアを置かない
      const CG = 12, cg = new Map();
      for (let j = 0; j < N; j++) { const k = Math.floor(C.x[j] / CG) * 7919 + Math.floor(C.z[j] / CG); (cg.get(k) || cg.set(k, []).get(k)).push(j); }
      const onOther = (px, pz, i) => { const gx = Math.floor(px / CG), gz = Math.floor(pz / CG); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of cg.get((gx + a) * 7919 + gz + b) || []) { const di = Math.abs(j - i), dc = Math.min(di, N - di); if (dc > 12 && Math.hypot(C.x[j] - px, C.z[j] - pz) < C.hw[j] + 0.5) return true; } return false; };
      for (const sd of [-1, 1]) {
        const open = [];
        for (let i = 0; i < N; i++) {
          const nx = C.tz[i] * sd, nz = -C.tx[i] * sd, o = C.hw[i] + 1.35, px = C.x[i] + nx * o, pz = C.z[i] + nz * o;
          corr.levelY = C.y[i];
          open.push(C.y[i] - yokoH(C.x[i], C.z[i]) < 1.5 && corr.query(px, pz).d < -0.3 && !onOther(px, pz, i)); // 橋の上は高欄があるので置かない
        }
        for (let i = 0; i < N; i++) {
          if (!open[i] || !open[(i + 1) % N]) continue;
          const j = (i + 1) % N, o = sd * (C.hw[i] + 0.15), oj = sd * (C.hw[j] + 0.15);
          const ax = C.x[i] + C.tz[i] * o, az = C.z[i] - C.tx[i] * o, bx = C.x[j] + C.tz[j] * oj, bz = C.z[j] - C.tx[j] * oj;
          const v0 = bar.pos.length / 3, l = Math.hypot(bx - ax, bz - az), ya = C.y[i], yb = C.y[j];
          bar.pos.push(ax, ya - 0.2, az, bx, yb - 0.2, bz, bx, yb + 0.9, bz, ax, ya + 0.9, az); bar.uv.push(0, 0, l / 2, 0, l / 2, 1, 0, 1); bar.idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
        }
      }
      if (bar.pos.length) {
        const stripe = canvasTex(64, 32, (c, w, h) => { for (let k = 0; k < 2; k++) { c.fillStyle = k ? '#f4f4f4' : '#d8282a'; c.fillRect(k * 32, 0, 32, h); } }, false);
        stripe.wrapS = THREE.RepeatWrapping;
        g.add(bar.mesh(new THREE.MeshLambertMaterial({ map: stripe, emissive: 0x401414, side: THREE.DoubleSide })));
      }
    }
    // コースの中のバリケード（横浜GPの万国橋の交差点の仕切りと、万国橋通りの中央の仕切り）：赤白の樹脂製の防護柵を並べる
    if (C.blocks && C.blocks.length) {
      const bm = new Merge(), yAt = (px, pz) => { let b = 0, bd = 1e9; for (let j = 0; j < N; j++) { const d = (C.x[j] - px) ** 2 + (C.z[j] - pz) ** 2; if (d < bd) { bd = d; b = j; } } return C.y[b]; };
      for (const B of C.blocks) {
        const L = Math.hypot(B.bx - B.ax, B.bz - B.az), n = Math.max(1, Math.round(L / 2)), rot = Math.atan2(B.bx - B.ax, B.bz - B.az);
        for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, px = B.ax + (B.bx - B.ax) * t, pz = B.az + (B.bz - B.az) * t; bm.box(px, yAt(px, pz) - 0.1, pz, 0.8, 1.1, (L / n) * 0.92, rot); }
      }
      const tex = canvasTex(64, 32, (c, w, h) => { c.fillStyle = '#d8282a'; c.fillRect(0, 0, w, h); c.fillStyle = '#f4f4f4'; c.fillRect(0, 12, w, 8); }, false);
      g.add(bm.mesh(new THREE.MeshLambertMaterial({ map: tex, emissive: 0x401010 })));
      for (const B of C.blocks) { const L = Math.hypot(B.bx - B.ax, B.bz - B.az); if (L < 30) continue; for (const f of [0.2, 0.5, 0.8]) { const px = B.ax + (B.bx - B.ax) * f, pz = B.az + (B.bz - B.az) * f, m = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffa020 })); m.position.set(px, yAt(px, pz) + 1.15, pz); g.add(m); } } // 上の警告灯
    }
    const x = C.x[0], z = C.z[0], y = C.y[0], h = Math.atan2(C.tx[0], C.tz[0]), w = C.hw[0] * 2;
    const chk = canvasTex(256, 32, (c) => { for (let a = 0; a < 32; a++) for (let b = 0; b < 4; b++) { c.fillStyle = (a + b) % 2 ? '#111' : '#eee'; c.fillRect(a * 8, b * 8, 8, 8); } }, false);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.2), new THREE.MeshBasicMaterial({ map: chk }));
    line.rotation.x = -Math.PI / 2; line.rotation.z = h; line.position.set(x, y + 0.08, z); g.add(line);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(8, w), 1.2), signMat(textSprite('START / FINISH', '#fff', 'rgba(0,0,0,0.9)', 100, '#33e1ff')));
    board.position.set(x, y + 5.6, z); board.rotation.y = h + Math.PI; g.add(board);
    const post = new THREE.MeshLambertMaterial({ color: 0x888c94 });
    for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.25, 6, 0.25), post); p.position.set(x + Math.cos(h) * sd * (w / 2 + 0.8), y + 3, z - Math.sin(h) * sd * (w / 2 + 0.8)); g.add(p); }
    this.scene.add(g); this.courseGroup = g;
  }

  // 航空障害灯の点滅
  update(t = 0) {
    this.kit.update(t);
    const on = t % 1.5 < 0.7;
    for (const m of this.blink) m.visible = on;
    if (this.wheel) this.wheel.rotation.z = -t * 0.012;
    if (this.rope) { const R = this.rope; for (const G of this.gondolas) { let f = (G.f + t * 0.004) % 1; if (G.sd > 0) f = 1 - f; const o = G.sd * 5; G.m.position.set(R.ax + (R.bx - R.ax) * f + R.nx * o, R.ya + (R.yb - R.ya) * f - 1.4, R.az + (R.bz - R.az) * f + R.nz * o); G.m.rotation.y = R.rot; } }
  }
}
