// 南横浜タウン（山下・元町・山手・新山下・本牧ふ頭・本牧）の夜景シーン
// 道路（国土地理院の道路中心線・道路縁から。山手の丘の高低差は標高タイルから）、建物（基盤地図情報の外形を押し出し。高さは推定）、
// 首都高 新環状（K1横羽線・B湾岸線）の高架と新山下の出入口、ランドマーク（形は実在のものに似せ、名称は架空）、
// 山下ふ頭の架空の超高層ビル群「ラグーンタワー」
import * as THREE from 'three';
import YK from '../data/yokohama.js';
import { SHINKAN } from '../physics/circuit.js';
import { Corridor } from '../physics/track.js';
import { canvasTex, asphaltTex, textSprite, signMat, rng } from './world.js';
import { Merge } from './amagasaki.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// 施設（位置は国土地理院の地図データから。名称は架空）
export const YOKO_PLACES = {
  park: { name: 'ハーバーガーデン公園', x: -9590, z: 24930 },
  ship: { name: '係留船 白鴎丸', x: -9385, z: 24915 },
  tower: { name: 'ハーバーライトタワー', x: -9417, z: 25220 },
  china: { name: '港華街', x: -9700, z: 25330 },
  motomachi: { name: '元浜ストリート', x: -9620, z: 25700 },
  hill: { name: '港見ヶ丘公園', x: -9300, z: 25800 },
  lagoon: { name: 'ラグーンタワー（山下ふ頭）', x: -9050, z: 24860 },
  shinyama: { name: '新山下 出入口（首都高）', x: -8380, z: 25725 },
  honmokuPier: { name: '南埠頭コンテナターミナル', x: -7100, z: 26100 },
  honmoku: { name: '本牧通り', x: -8000, z: 27000 },
  yamate: { name: '山手の丘', x: -9550, z: 26050 },
  // みなとみらい・新港・関内（拡張した範囲）
  mmTower: { name: 'スカイポートタワー', x: -11169, z: 24028 },
  wheel: { name: '星見の大観覧車', x: -10662, z: 23967 },
  brick: { name: '港レンガ館', x: -10120, z: 24290 },
  kisha: { name: '汽笛の道（運河の上の道）', x: -10800, z: 24210 },
  bashamichi: { name: '馬車通り', x: -10640, z: 24600 },
  ginkgo: { name: '銀杏大通り', x: -10200, z: 24750 },
  sail: { name: 'ホテル・ヴォワール（帆の形のホテル）', x: -10563, z: 23575 },
  juniten: { name: '本牧十二天', x: -7964, z: 26419 },
};
// 中華街風の門（牌楼）の位置の目安（一番近い道路の上に、道路に直角に置く）
const CHINA_GATES = [[-9909, 25307], [-9441, 25254], [-9640, 25200], [-9760, 25440]];
// 元町の商店街（通りの両端にアーチ）
const MOTOMACHI_STREET = [[-9416, 25672], [-9554, 25671], [-9664, 25664], [-9743, 25702], [-9843, 25811]];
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
if (!YK.smoothed) { YK.smoothed = true; flattenLowBridges(); for (const R of YK.roads) smoothLine(R.p, SMOOTH_S, MAX_SHIFT, (q) => q[6] > 0.05); for (const P of YK.medians) smoothLine(P); for (const P of YK.rails) smoothLine(P); smoothBridges(); }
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
for (const R of YK.roads) {
  const P = R.p, RH = roadHeights(P, R.fill), FK = footK(P);
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    if (isBridge(a) || isBridge(b)) continue;
    const flat = Math.max(a[2], b[2]) + 0.3 + (a[5] || b[5] ? Math.min(5, Math.max(1.2, Math.max(a[3], b[3]))) : 0.6);
    const sg = { ax: a[0], az: a[1], bx: b[0], bz: b[1], ha: RH[i], hb: RH[i + 1], ka: FK[i], kb: FK[i + 1], flat, reach: flat + RAMP };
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
const bridgeFade = (x, z) => {
  let d2 = BF1 * BF1; const gx = Math.floor(x / RG), gz = Math.floor(z / RG);
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const a = bgrid.get((gx + i) * 7919 + gz + j); if (a) for (const q of a) { const e = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (e < d2) d2 = e; } }
  const t = Math.max(0, Math.min(1, (Math.sqrt(d2) - BF0) / (BF1 - BF0))); return t * t * (3 - 2 * t);
};
export function yokoH(x, z) {
  const b = baseH(x, z), arr = rgrid.get(Math.floor(x / RG) * 7919 + Math.floor(z / RG));
  if (!arr) return b;
  let sw = 0, sf = 0, wmax = 0, wf = 0;
  for (const k of arr) {
    const sg = rsegs[k], dx = sg.bx - sg.ax, dz = sg.bz - sg.az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - sg.ax) * dx + (z - sg.az) * dz) / l2)), o = Math.hypot(x - sg.ax - dx * t, z - sg.az - dz * t);
    if (o >= sg.reach) continue;
    const hc = sg.ha + (sg.hb - sg.ha) * t, kf = sg.ka + (sg.kb - sg.ka) * t, lim = XS * Math.min(o, sg.flat) * kf;
    const f = hc + Math.max(-lim, Math.min(lim, b - hc));
    let w = o <= sg.flat ? 1 : 1 - (o - sg.flat) / RAMP; w = w * w * (3 - 2 * w);
    if (w <= 0) continue;
    if (w > wmax) wmax = w;
    const wk = kf < 1 ? w * (1 + 8 * (1 - kf) * w ** 4) : w; // たもとの道路の上では、すぐ横の低い道路に引っ張られないよう重く
    sw += wk; sf += wk * f;
    if (kf < 1) wf = Math.max(wf, w); // 橋のたもとの道路の上：補正を消さない（下の bf）
  }
  if (sw <= 0) return b;
  const bf = Math.max(wf, bridgeFade(x, z));
  return bf > 0 ? b + bf * wmax * (sf / sw - b) : b;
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
  const onStreet = (x, z) => segs.some((s) => { if (s.road !== 'yoko' || Math.abs(s.ax - x) > 40 || Math.abs(s.az - z) > 40) return false; const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)); return Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.hw + 0.5; });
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

// 出発地点：一番近い道路の上。中央分離帯（植え込み）の上や間に出ると出られないので、分離帯から 2.5m 以上離れた所（左側通行：進む向きの左の車線を優先）へずらす
export function yokoSpawn(x, z, flip = false) {
  const p = yokoNearestRoad(x, z), h = p.h + (flip ? Math.PI : 0), lx = Math.cos(h), lz = -Math.sin(h);
  const clear = (qx, qz) => {
    let m = 1e9;
    for (const P of YK.medians) for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1]; if (Math.abs(a[0] - qx) > 60 || Math.abs(a[1] - qz) > 60) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((qx - a[0]) * dx + (qz - a[1]) * dz) / l2));
      m = Math.min(m, Math.hypot(qx - a[0] - dx * t, qz - a[1] - dz * t));
    }
    return m;
  };
  if (clear(p.x, p.z) >= 2.5) return { ...p, h };
  let best = null;
  for (const f of [0.5, 0.3, 0.7, 0.9, -0.5, -0.3, -0.7, -0.9]) {
    const o = f * p.hw, qx = p.x + lx * o, qz = p.z + lz * o, c = clear(qx, qz);
    if (c >= 2.5) return { ...p, x: qx, z: qz, h };
    if (!best || c > best.c) best = { c, x: qx, z: qz };
  }
  return { ...p, x: best.x, z: best.z, h };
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
    this.scene.background = new THREE.Color(0x060914);
    this.scene.fog = new THREE.Fog(0x0a1020, 160, 2200);
    const pm = new THREE.PMREMGenerator(renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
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
    const S = this.scene;
    S.add(new THREE.HemisphereLight(0x8aa0d8, 0x2a2a34, 1.7));
    const moon = new THREE.DirectionalLight(0x9fb4ff, 0.45); moon.position.set(-300, 500, -200); S.add(moon);
    this.buildTerrain();
    this.buildRoads();
    this.buildBuildings();
    this.buildLights();
    this.buildExpressway();
    this.buildPiers();
    this.buildLandmarks();
    this.buildLagoonTower();
    this.buildMinatoMirai();
    this.buildStars();
  }

  // ---- 地形（10m 格子）と海 ----
  buildTerrain() {
    const PG = 10, pset = new Set();
    for (const R of YK.roads) if (R.pm) for (const q of R.p) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) pset.add((Math.floor(q[0] / PG) + a) * 7919 + Math.floor(q[1] / PG) + b);
    const nearProm = (x, z) => pset.has(Math.floor(x / PG) * 7919 + Math.floor(z / PG));
    const nx = T.nx, nz = T.nz, pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), idx = [];
    const c = new THREE.Color();
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, h = G[k];
      pos[3 * k] = T.x0 + i * T.cell; pos[3 * k + 2] = T.z0 + j * T.cell;
      const hy = WET[k] ? h : yokoH(pos[3 * k], pos[3 * k + 2]); // 道路の近くは横断の傾きを抑えた高さ（yokoH）
      pos[3 * k + 1] = WET[k] ? -5 : nearProm(pos[3 * k], pos[3 * k + 2]) ? hy - 0.9 : hy - (hy < h - 0.05 || hy > h + 0.05 ? 0.3 : 0.12); // 切土・盛土の所は格子の面が路面の上に出ないよう少し下げる // 汽車道の下は地面を下げる（格子の三角形がタイルの上に出ないように）
      // 丘（山手・本牧の高台）は木の多い暗い緑、低地は舗装の灰色
      const t = Math.max(0, Math.min(1, (h - 8) / 20));
      c.setRGB(0.09 + 0.0 * t, 0.095 + 0.03 * t, 0.1 - 0.03 * t); if (WET[k]) c.setRGB(0.05, 0.06, 0.07);
      col[3 * k] = c.r; col[3 * k + 1] = c.g; col[3 * k + 2] = c.b;
    }
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1;
      if (WET[a] && WET[b] && WET[d] && WET[e]) continue;
      idx.push(a, d, b, b, d, e);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    this.scene.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })));
    // 海（港の水面。街の明かりを映す暗い水面）
    const [X0, Z0, X1, Z1] = YK.box;
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0 + 9000, Z1 - Z0 + 9000), new THREE.MeshLambertMaterial({ color: 0x03070d }));
    sea.rotation.x = -Math.PI / 2; sea.position.set((X0 + X1) / 2, 0.05, (Z0 + Z1) / 2); this.scene.add(sea);
    // 丘の木立（高台の格子点のうち、道路・建物から離れた所にまばらに）
    const trees = [], r = rng(7);
    for (let j = 0; j < nz; j += 2) for (let i = 0; i < nx; i += 2) {
      const k = j * nx + i, x = T.x0 + i * T.cell + (r() - 0.5) * 12, z = T.z0 + j * T.cell + (r() - 0.5) * 12;
      if (WET[k] || G[k] < 14 || r() < 0.45) continue;
      if (this.corridor.query(x, z).d < 4) continue;
      trees.push([x, z, 6 + r() * 7, yokoH(x, z)]);
    }
    this.treeSpots = trees;
  }

  addTrees(list) {
    if (!list.length) return;
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.18, 0.25, 1, 6).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0x3a2a1c }), list.length);
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x1d4224, emissive: 0x07120a }), list.length);
    const m = new THREE.Matrix4();
    list.forEach(([x, z, h, y], i) => {
      m.makeScale(1, h * 0.45, 1).setPosition(x, y, z); trunk.setMatrixAt(i, m);
      m.makeScale(h * 0.32, h * 0.36, h * 0.32).setPosition(x, y + h * 0.62, z); crown.setMatrixAt(i, m);
    });
    this.scene.add(trunk, crown);
  }

  // ---- 道路：車道（地面に沿う）・区画線・歩道・縁石・ガードレール、跨線橋の桁・高欄・橋脚、中央分離帯 ----
  buildRoads() {
    const road = new DMerge(), walk = new DMerge(), white = new DMerge(), yellow = new DMerge(), bridge = new Merge(), rail = new Merge(), median = new DMerge();
    const curb = new DMerge(), side = new DMerge(), grail = new DMerge(), posts = [], parapet = new Merge(), fence = new Merge(), medianDeck = new Merge(), curbB = new Merge();
    const c = this.corridor;
    const prom = [];
    for (const R of YK.roads) {
      if (R.pm) { prom.push(R); continue; } // 汽車道は別に（タイル敷きの遊歩道）
      const P = R.p, N = P.length, HW = (i) => P[i][2];
      const Y = (d) => (i, x, z) => roadY(P[i], x, z) + d;
      road.dribbon(P, (i) => HW(i) + EDGE, Y(0.03));
      for (const q of [P[0], P.at(-1)]) if (!isBridge(q)) road.ddisc(q[0], q[1], q[2] + EDGE, (x, z) => yokoH(x, z) + 0.031, 16);
      const wide = P.reduce((s, q) => s + q[2], 0) / N >= 6;
      if (wide) { yellow.dribbon(P, 0.08, Y(0.05), { off: -0.15 }); yellow.dribbon(P, 0.08, Y(0.05), { off: 0.15 }); }
      else { let acc = 0; const dash = P.map((q, i) => { if (i) acc += Math.hypot(q[0] - P[i - 1][0], q[1] - P[i - 1][1]); return Math.floor(acc / 5) % 2 === 1; }); white.dribbon(P, 0.08, Y(0.05), { skip: (i) => dash[i] }); }
      white.dribbon(P, 0.08, Y(0.05), { off: (i) => HW(i) - 0.3 }); white.dribbon(P, 0.08, Y(0.05), { off: (i) => -(HW(i) - 0.3) });
      // 道路の縁：外側が別の道路・交差点なら開け、歩道のある側は縁石＋歩道＋ガードレール、ない側は縁石だけ
      for (const sd of [-1, 1]) {
        const bit = sd < 0 ? 1 : 2;
        const openRaw = P.map((q, i) => {
          if (isBridge(q)) return true;
          const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, rx = -(b[1] - a[1]) / l, rz = (b[0] - a[0]) / l;
          c.levelY = q[4];
          for (const d of [1.0, 2.5]) { const o = sd * (HW(i) + EDGE + d); if (c.query(q[0] + rx * o, q[1] + rz * o).d < -0.2) return true; }
          return false;
        });
        const open = openRaw.map((_, i) => openRaw[Math.max(0, i - 1)] || openRaw[i] || openRaw[Math.min(N - 1, i + 1)]);
        const has = (i) => (P[i][5] & bit) !== 0;
        const e0 = (i) => sd * (HW(i) + EDGE);
        curb.dwall(P, e0, Y(0), Y(0.15), (i) => open[i]);
        const wW = (i) => Math.max(1.2, Math.min(5, P[i][3]));
        side.dribbon(P, (i) => wW(i) / 2, Y(0.15), { off: (i) => sd * (HW(i) + EDGE + wW(i) / 2), skip: (i) => open[i] || !has(i) });
        const g0 = (i) => sd * (HW(i) + EDGE + 0.3), noRail = (i) => open[i] || !has(i);
        grail.dwall(P, g0, Y(0.7), Y(0.77), noRail);
        grail.dwall(P, g0, Y(0.95), Y(1.02), noRail);
        let acc = 0;
        for (let i = 0; i < N - 1; i++) {
          const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (Math.floor((acc + l) / 5) > Math.floor(acc / 5) && !noRail(i)) {
            const rx = -(b[1] - a[1]) / (l || 1), rz = (b[0] - a[0]) / (l || 1), o = g0(i), px = a[0] + rx * o, pz = a[1] + rz * o;
            posts.push([px, roadY(a, px, pz) + 0.15, pz]);
          }
          acc += l;
        }
      }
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
    const pmEnds = prom.flatMap((R) => [R.p[0], R.p.at(-1)]), otherEnds = YK.roads.filter((R) => !R.pm).flatMap((R) => [R.p[0], R.p.at(-1)]);
    for (const [x, z, r, y] of YK.junctions) {
      // 汽車道どうしのつなぎ目（ほかの道の端がない所）はタイルの続き（buildPromenade で）
      if (pmEnds.some((q) => Math.hypot(q[0] - x, q[1] - z) < r + 1) && !otherEnds.some((q) => Math.hypot(q[0] - x, q[1] - z) < r + 1)) continue;
      const near = YK.roads.some((R) => R.p.some((q) => isBridge(q) && Math.hypot(q[0] - x, q[1] - z) < r + 3));
      const yAt = near ? () => y + 0.029 : (px, pz) => yokoH(px, pz) + 0.029;
      road.ddisc(x, z, r, yAt, 24); walk.ddisc(x, z, r + 2.5, near ? () => y + 0.012 : (px, pz) => yokoH(px, pz) + 0.012, 24);
    }
    YK.medians.forEach((P) => { const Y = (d) => (i) => P[i][2] + d; median.dribbon(P, 0.35, Y(0.2)); median.dwall(P, () => 0.35, Y(0), Y(0.2)); median.dwall(P, () => -0.35, Y(0), Y(0.2)); });
    const S = this.scene, asp = asphaltTex();
    S.add(walk.mesh(new THREE.MeshLambertMaterial({ color: 0x34373e })));
    S.add(road.mesh(new THREE.MeshLambertMaterial({ map: asp, color: 0xc8ccd8 })));
    S.add(white.mesh(new THREE.MeshBasicMaterial({ color: 0xcfd0c8 })));
    S.add(yellow.mesh(new THREE.MeshBasicMaterial({ color: 0xd8b040 })));
    S.add(bridge.mesh(new THREE.MeshLambertMaterial({ color: 0x8a8d94 })));
    S.add(rail.mesh(new THREE.MeshLambertMaterial({ color: 0xb8bcc4, emissive: 0x1a1c20 })));
    S.add(median.mesh(new THREE.MeshLambertMaterial({ color: 0x4f6a48 })));
    S.add(medianDeck.mesh(new THREE.MeshLambertMaterial({ color: 0x2e4a2c, emissive: 0x0a140a })));
    S.add(curbB.mesh(new THREE.MeshLambertMaterial({ color: 0xb4b6ba, emissive: 0x1c1d20 })));
    S.add(parapet.mesh(new THREE.MeshLambertMaterial({ color: 0xc8c8c4, emissive: 0x262624 })));
    { const ft = canvasTex(64, 16, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#141416'; g.fillRect(0, 0, w, 3); for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 2, h); }, false); ft.wrapS = THREE.RepeatWrapping; S.add(fence.mesh(new THREE.MeshLambertMaterial({ map: ft, transparent: true, alphaTest: 0.5 }))); }
    S.add(curb.mesh(new THREE.MeshLambertMaterial({ color: 0xb4b6ba, emissive: 0x1c1d20 })));
    const tile = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#6c6a66'; g.fillRect(0, 0, w, h); g.strokeStyle = '#55534f'; g.lineWidth = 2; for (let k = 0; k <= w; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, h); g.moveTo(0, k); g.lineTo(w, k); g.stroke(); } });
    tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
    S.add(side.mesh(new THREE.MeshLambertMaterial({ map: tile, color: 0xd8d4cc, emissive: 0x141414 })));
    S.add(grail.mesh(new THREE.MeshLambertMaterial({ color: 0xf2f2f0, emissive: 0x3a3a3a })));
    const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6).translate(0, 0.45, 0), new THREE.MeshLambertMaterial({ color: 0xf2f2f0, emissive: 0x3a3a3a }), posts.length);
    const m = new THREE.Matrix4();
    posts.forEach(([x, y, z], i) => { m.makeTranslation(x, y, z); post.setMatrixAt(i, m); });
    S.add(post);
    this.roadsideCount = { posts: posts.length };
    // 鉄道（地上・高架の区別はせず、地面の上にバラストとレール）
    const ballast = new DMerge(), steel = new DMerge();
    for (const P of YK.rails) {
      const Y = (d) => (i, x, z) => yokoH(x, z) + d;
      ballast.dribbon(P, 1.7, Y(0.05)); steel.dribbon(P, 0.05, Y(0.2), { off: 0.72 }); steel.dribbon(P, 0.05, Y(0.2), { off: -0.72 });
    }
    S.add(ballast.mesh(new THREE.MeshLambertMaterial({ color: 0x3a3530 })));
    S.add(steel.mesh(new THREE.MeshLambertMaterial({ color: 0x9aa0a8, emissive: 0x202428 })));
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
      for (const q of [P[0], P.at(-1)]) disc.ddisc(q[0], q[1], q[2] + EDGE, (x, z) => yokoH(x, z) + 0.033, 20);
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
      const pt = (k, sd, h) => { const p = at((k / np) * tot); return [p.x + p.rx * sd * hw, p.y + h, p.z + p.rz * sd * hw]; };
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
    const winTex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#22252c'; g.fillRect(0, 0, w, h); const r = rng(23);
      for (let fy = 0; fy < 16; fy++) for (let fx = 0; fx < 16; fx++) { const lit = r() < 0.42; g.fillStyle = lit ? (r() < 0.7 ? `rgba(255,${205 + r() * 40},${150 + r() * 70},1)` : `rgba(${190 + r() * 40},${220 + r() * 30},255,1)`) : `rgba(${30 + r() * 20},${34 + r() * 20},${44 + r() * 20},1)`; g.fillRect(fx * 16 + 3, fy * 16 + 4, 10, 8); }
    });
    const lowTex = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#34343a'; g.fillRect(0, 0, w, h); const r = rng(5); for (let k = 0; k < 8; k++) { g.fillStyle = r() < 0.45 ? '#d2a868' : '#22252c'; g.fillRect(6 + (k % 4) * 30, 10 + Math.floor(k / 4) * 28, 14, 12); } });
    const shedTex = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#4a4e56'; g.fillRect(0, 0, w, h); g.fillStyle = '#3c4048'; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 3, h); });
    // レンガ倉庫：赤レンガの壁にアーチ窓（夜は窓に明かり）
    const brickTex = canvasTex(128, 64, (g, w, h) => {
      g.fillStyle = '#7a3524'; g.fillRect(0, 0, w, h); const r = rng(9);
      for (let y = 0; y < h; y += 4) for (let x = ((y / 4) % 2) * 4; x < w; x += 8) { g.fillStyle = `rgb(${120 + r() * 40},${48 + r() * 18},${30 + r() * 12})`; g.fillRect(x, y, 7, 3); }
      for (let k = 0; k < 4; k++) { const x = 10 + k * 30; g.fillStyle = '#ffc979'; g.fillRect(x, 26, 12, 22); g.beginPath(); g.arc(x + 6, 26, 6, Math.PI, 0); g.fill(); g.fillStyle = '#e6dccb'; g.fillRect(x - 2, 48, 16, 3); }
    });
    for (const t of [winTex, lowTex, shedTex, brickTex]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    const chunks = new Map();
    const getChunk = (x, z, kind) => { const key = `${Math.floor(x / 300)},${Math.floor(z / 300)},${kind}`; let c = chunks.get(key); if (!c) chunks.set(key, (c = { pos: [], uv: [], idx: [], kind })); return c; };
    const inShip = (x, z) => { const [ax, az] = SHIP.a, [bx, bz] = SHIP.b, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = ((x - ax) * dx + (z - az) * dz) / l2; return t > -0.05 && t < 1.05 && Math.hypot(x - ax - dx * t, z - az - dz * t) < SHIP.w; };
    const P = YOKO_PLACES;
    let k = 0, count = 0;
    while (k < n) {
      const t = I[k], h0 = I[k + 1] / 10, base = I[k + 2] / 10, m = I[k + 3]; k += 4;
      const pts = []; for (let j = 0; j < m; j++) { pts.push([I[k] / 10, I[k + 1] / 10]); k += 2; }
      let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= m; cz /= m;
      // ラグーンタワーの敷地・係留船・タワー（専用のモデル）と重なる建物は置かない
      if (Math.hypot(cx - LAGOON.x, cz - LAGOON.z) < LAGOON.r || inShip(cx, cz) || Math.hypot(cx - P.tower.x, cz - P.tower.z) < 22) continue;
      let h = h0;
      const kind = t === 9 ? 'brick' : t === 1 ? 'hi' : t === 2 || h < 7 ? 'shed' : 'lo';
      count++;
      const c = getChunk(cx, cz, kind), top = base + h;
      let per = 0;
      for (let j = 0; j < m; j++) {
        const a = pts[j], b = pts[(j + 1) % m], len = Math.hypot(b[0] - a[0], b[1] - a[1]), v0 = c.pos.length / 3;
        c.pos.push(a[0], base, a[1], b[0], base, b[1], b[0], top, b[1], a[0], top, a[1]);
        const su = kind === 'hi' ? 3.2 * 16 : kind === 'brick' ? 16 : 12.8, sv = kind === 'hi' ? 3.4 * 16 : kind === 'brick' ? 8.5 : 6.4;
        const u0 = per / su, u1 = (per + len) / su, vt = h / sv;
        c.uv.push(u0, 0, u1, 0, u1, vt, u0, vt);
        c.idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3);
        per += len;
      }
      let tris; try { tris = THREE.ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(p[0], p[1])), []); } catch { tris = []; }
      const v0 = c.pos.length / 3;
      for (const p of pts) { c.pos.push(p[0], top, p[1]); c.uv.push(0.01, 0.01); }
      for (const tr of tris) c.idx.push(v0 + tr[0], v0 + tr[2], v0 + tr[1]);
    }
    const mats = {
      hi: new THREE.MeshLambertMaterial({ map: winTex, emissiveMap: winTex, emissive: 0xffffff, emissiveIntensity: 1.0, color: 0xb0b6c0, side: THREE.DoubleSide }),
      lo: new THREE.MeshLambertMaterial({ map: lowTex, emissiveMap: lowTex, emissive: 0xffffff, emissiveIntensity: 0.8, color: 0xc4beb4, side: THREE.DoubleSide }),
      shed: new THREE.MeshLambertMaterial({ map: shedTex, color: 0xa8acb4, emissive: 0x1c1e24, side: THREE.DoubleSide }),
      brick: new THREE.MeshLambertMaterial({ map: brickTex, emissiveMap: brickTex, emissive: 0xffffff, emissiveIntensity: 0.55, color: 0xd8b0a0, side: THREE.DoubleSide }),
    };
    for (const c of chunks.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(c.uv, 2));
      g.setIndex(c.idx); g.computeVertexNormals(); g.computeBoundingSphere();
      this.scene.add(new THREE.Mesh(g, mats[c.kind]));
    }
    this.buildingCount = count;
    // 丘の木立（建物の中に立たないよう、建物のある 50m 区画は間引く）
    this.addTrees(this.treeSpots.filter(([x, z]) => !chunks.has(`${Math.floor(x / 300)},${Math.floor(z / 300)},hi`) || rng(Math.floor(x * 13 + z))() < 0.3));
  }

  // ---- 道路照明（約36m間隔で左右交互。オレンジのナトリウム灯） ----
  buildLights() {
    const spots = [];
    for (const R of YK.roads) {
      const P = R.p; let acc = 0, sideS = 1;
      if (P.some(isBridge) || R.pm) continue;
      for (let i = 0; i < P.length - 1; i++) {
        const a = P[i], b = P[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (Math.floor((acc + len) / 36) > Math.floor(acc / 36)) {
          const rx = -(b[1] - a[1]) / (len || 1), rz = (b[0] - a[0]) / (len || 1), o = (a[2] + a[3] - 1.2 + 1.6) * sideS;
          const x = a[0] + rx * o, z = a[1] + rz * o;
          this.corridor.levelY = a[4];
          if (this.corridor.query(x, z).d > 0.6 && !underLagoon(x, z)) spots.push([x, z, Math.atan2(-rx * sideS, -rz * sideS), yokoH(x, z)]);
          sideS = -sideS;
        }
        acc += len;
      }
    }
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.09, 0.12, 8, 6).translate(0, 4, 0), new THREE.MeshLambertMaterial({ color: 0x5a5e66 }), spots.length);
    const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.18, 1.2), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), spots.length);
    const pool = new THREE.InstancedMesh(new THREE.CircleGeometry(7, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff9f50, transparent: true, opacity: 0.09, depthWrite: false, blending: THREE.AdditiveBlending }), spots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    spots.forEach(([x, z, a, y], i) => {
      m.makeTranslation(x, y, z); pole.setMatrixAt(i, m);
      q.setFromEuler(e.set(0, a, 0)); m.compose(p.set(x + Math.sin(a) * 1.2, y + 7.9, z + Math.cos(a) * 1.2), q, one); head.setMatrixAt(i, m);
      const px = x + Math.sin(a) * 2.5, pz = z + Math.cos(a) * 2.5;
      m.makeTranslation(px, yokoH(px, pz) + 0.08, pz); pool.setMatrixAt(i, m);
    });
    this.scene.add(pole, head, pool);
    this.lightCount = spots.length;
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
      const green = new DMerge(), r = rng(41), trees = [], lamps = [];
      const edge = [[-9785, 24805], [-9700, 24840], [-9590, 24890], [-9480, 24950], [-9395, 25010]];
      green.dribbon(edge, 26, (i, x, z) => yokoH(x, z) + 0.02, { off: 30 });
      S.add(green.mesh(new THREE.MeshLambertMaterial({ color: 0x1d3a22 })));
      for (let k = 0; k < edge.length - 1; k++) for (let t = 0; t < 1; t += 0.08) {
        const x = edge[k][0] + (edge[k + 1][0] - edge[k][0]) * t, z = edge[k][1] + (edge[k + 1][1] - edge[k][1]) * t;
        const dx = edge[k + 1][0] - edge[k][0], dz = edge[k + 1][1] - edge[k][1], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
        for (const o of [12, 46]) { const px = x + nx * o + (r() - 0.5) * 4, pz = z + nz * o + (r() - 0.5) * 4; if (this.corridor.query(px, pz).d > 3) trees.push([px, pz, 7 + r() * 4, yokoH(px, pz)]); }
        lamps.push([x + nx * 4, z + nz * 4]);
      }
      this.addTrees(trees);
      const lm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.4, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff0d0 }), lamps.length);
      const pl = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.09, 4, 6).translate(0, 2, 0), new THREE.MeshLambertMaterial({ color: 0x2a2e36 }), lamps.length);
      const m = new THREE.Matrix4();
      lamps.forEach(([x, z], i) => { const y = yokoH(x, z); m.makeTranslation(x, y, z); pl.setMatrixAt(i, m); m.makeTranslation(x, y + 4.2, z); lm.setMatrixAt(i, m); });
      S.add(lm, pl);
      this.sign(L.park.name, L.park.x + 60, yokoH(L.park.x + 60, L.park.z + 50) + 3, L.park.z + 50, facing({ x: L.park.x + 60, z: L.park.z + 50 }), 12, 1.6, '#dfffe0', 'rgba(10,40,20,0.92)', '#3ddc6a');
    }
    this.buildShip();
    this.buildHarborTower();
    // 中華街風の門（牌楼）：朱の柱・緑の瓦屋根・金の扁額
    for (const [gx, gz] of CHINA_GATES) {
      const c = this.nearCourse(gx, gz);
      if (c.d > 60) continue;
      const g = new THREE.Group(), w = c.hw + 2.2, red = new THREE.MeshLambertMaterial({ color: 0xc8202a, emissive: 0x3a0808 }), roof = new THREE.MeshLambertMaterial({ color: 0x1f7a4a, emissive: 0x06200f }), gold = new THREE.MeshLambertMaterial({ color: 0xe8c050, emissive: 0x5a4010 });
      for (const sd of [-1, -0.36, 0.36, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 7.5, 10), red); p.position.set(sd * w, 3.75, 0); g.add(p); }
      for (const [y, wd] of [[7.6, 2 * w + 2.4], [9.6, w * 0.9]]) { const r = new THREE.Mesh(new THREE.BoxGeometry(wd, 0.5, 2.6), roof); r.position.y = y; g.add(r); const b = new THREE.Mesh(new THREE.BoxGeometry(wd - 1, 1.1, 0.9), red); b.position.y = y - 0.8; g.add(b); }
      const board = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.2), signMat(textSprite('港華街', '#ffe08a', 'rgba(120,10,10,0.98)', 92, '#ffd24a')));
      board.position.set(0, 6.6, 0.5); g.add(board);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.4, 8, 6), gold); tip.position.y = 10.4; g.add(tip);
      g.position.set(c.x, c.y, c.z); g.rotation.y = c.h; S.add(g);
    }
    // 港華街の提灯（門の近くの通り）
    this.buildLanternStreet([[-9909, 25307], [-9700, 25285], [-9441, 25254]], [0xff3030, 0xff5a3a, 0xffc040]);
    // 元町の商店街：通りの街灯・提灯と、両端に鳥をのせたアーチ
    this.buildLanternStreet(MOTOMACHI_STREET, [0xfff0c8, 0xffe0a0, 0xd8f0ff], true);
    for (const [x, z] of [MOTOMACHI_STREET[0], MOTOMACHI_STREET.at(-1)]) {
      const c = this.nearCourse(x, z); if (c.d > 60) continue;
      const g = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color: 0xd8d8d0, emissive: 0x303028 }), w = c.hw + 1.8;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(w, 0.25, 8, 32, Math.PI), mat); arch.position.y = 3; g.add(arch);
      for (const sd of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 3, 8), mat); p.position.set(sd * w, 1.5, 0); g.add(p); }
      const bird = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.6, 4), new THREE.MeshLambertMaterial({ color: 0xe8c050, emissive: 0x5a4010 })); bird.rotation.z = Math.PI / 2; bird.position.y = 3 + w + 0.6; g.add(bird);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(7, 0.9), signMat(textSprite(L.motomachi.name, '#fff', 'rgba(20,30,60,0.95)', 80, '#9fd0ff')));
      board.position.y = 3 + w * 0.75; g.add(board);
      g.position.set(c.x, c.y, c.z); g.rotation.y = c.h; S.add(g);
    }
    // 丘の上の公園：展望台（テラス・手すり・あずまや）と灯り
    {
      const P = L.hill, y = yokoH(P.x, P.z), deck = new Merge();
      deck.box(P.x, y - 1, P.z, 30, 1.2, 14, 0.6);
      deck.box(P.x, y + 0.2, P.z, 9, 0.3, 9, 0.6); for (const [a, b] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) deck.box(P.x + a * Math.cos(0.6) + b * Math.sin(0.6), y, P.z - a * Math.sin(0.6) + b * Math.cos(0.6), 0.3, 3.2, 0.3);
      deck.box(P.x, y + 3.2, P.z, 10, 0.4, 10, 0.6);
      S.add(deck.mesh(new THREE.MeshLambertMaterial({ color: 0xcfc6b4, emissive: 0x2a261e })));
      const glow = new THREE.PointLight(0xffe0b0, 30, 40, 1.6); glow.position.set(P.x, y + 3, P.z); S.add(glow);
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
    const g = new THREE.Group();
    const hullShape = new THREE.Shape();
    const hw = 10;
    hullShape.moveTo(-L / 2, -hw * 0.8); hullShape.lineTo(L / 2 - 26, -hw); hullShape.quadraticCurveTo(L / 2 - 4, -hw * 0.6, L / 2, 0); hullShape.quadraticCurveTo(L / 2 - 4, hw * 0.6, L / 2 - 26, hw); hullShape.lineTo(-L / 2, hw * 0.8); hullShape.quadraticCurveTo(-L / 2 - 6, 0, -L / 2, -hw * 0.8);
    const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(hullShape, { depth: 12, bevelEnabled: false }), new THREE.MeshLambertMaterial({ color: 0x15161a, emissive: 0x050506 }));
    hull.rotation.x = -Math.PI / 2; hull.position.y = -3; g.add(hull);
    const red = new THREE.Mesh(new THREE.ExtrudeGeometry(hullShape, { depth: 1.5, bevelEnabled: false }), new THREE.MeshLambertMaterial({ color: 0x8a1a1a }));
    red.rotation.x = -Math.PI / 2; red.position.y = -3.2; red.scale.set(0.99, 0.99, 1); g.add(red);
    const white = new THREE.MeshLambertMaterial({ color: 0xe8e6e0, emissive: 0x2a2a28 });
    const sup = [[-18, 9, 60, 16], [-14, 13, 40, 14], [-10, 16.5, 22, 12]];
    for (const [x, y, w, d] of sup) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 3.6, d), white); b.position.set(x, y, 0); g.add(b); }
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.2, 9, 14), new THREE.MeshLambertMaterial({ color: 0xd8c8a0, emissive: 0x2a2418 }));
    funnel.position.set(-8, 23, 0); funnel.scale.set(1.3, 1, 1); g.add(funnel);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(2.85, 2.95, 2.2, 14), new THREE.MeshLambertMaterial({ color: 0x15161a })); band.position.set(-8, 26.6, 0); band.scale.set(1.3, 1, 1); g.add(band);
    const mastM = new THREE.MeshLambertMaterial({ color: 0x9a8a70 });
    const masts = [[42, 30], [-52, 26]];
    for (const [x, h] of masts) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, h, 6), mastM); m.position.set(x, 9 + h / 2, 0); g.add(m); }
    // 電飾（船首 → マスト → 煙突 → マスト → 船尾の線に電球）
    const pts = [[L / 2, 10], [42, 9 + 30], [-8, 28], [-52, 9 + 26], [-L / 2, 10]], bulbs = [];
    for (let k = 0; k < pts.length - 1; k++) for (let t = 0; t < 1; t += 0.05) bulbs.push([pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t - Math.sin(t * Math.PI) * 3]);
    const bm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.35, 6, 5), new THREE.MeshBasicMaterial({ color: 0xfff2b0 }), bulbs.length);
    const m = new THREE.Matrix4(); bulbs.forEach(([x, y], i) => { m.makeTranslation(x, y, 0); bm.setMatrixAt(i, m); }); g.add(bm);
    // 舷窓の明かり
    const win = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.8, 0.6), new THREE.MeshBasicMaterial({ color: 0xffd890, side: THREE.DoubleSide }), 60);
    for (let k = 0; k < 30; k++) for (const sd of [-1, 1]) { m.makeRotationY(Math.PI / 2).setPosition(-60 + k * 4, 6.5, sd * (hw * 0.82 + 0.05)); win.setMatrixAt(k * 2 + (sd > 0 ? 1 : 0), m); }
    g.add(win);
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

  // 通りの両側の提灯・街灯
  buildLanternStreet(pts, cols, lamps = false) {
    const lanterns = [], pole = new Merge();
    for (let k = 0; k < pts.length - 1; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[k + 1], len = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / len, tz = (bz - az) / len;
      for (let d = 4; d < len; d += 9) {
        const c = this.nearCourse(ax + tx * d, az + tz * d); if (c.d > 25) continue;
        const nx = Math.cos(c.h), nz = -Math.sin(c.h);
        for (const sd of [-1, 1]) {
          const o = (c.hw + EDGE + 1.6) * sd, x = c.x + nx * o, z = c.z + nz * o;
          this.corridor.levelY = c.y; if (this.corridor.query(x, z).d < 0.4) continue;
          const y = yokoH(x, z);
          pole.box(x, y, z, 0.12, lamps ? 4.6 : 4.2, 0.12);
          lanterns.push([x, y + (lamps ? 4.6 : 3.9), z, cols[(lanterns.length + k) % cols.length]]);
        }
      }
    }
    this.scene.add(pole.mesh(new THREE.MeshLambertMaterial({ color: 0x6a6e76 })));
    const lm = new THREE.InstancedMesh(new THREE.SphereGeometry(lamps ? 0.45 : 0.35, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }), lanterns.length);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    lanterns.forEach(([x, y, z, col], i) => { m.makeScale(1, lamps ? 1 : 1.4, 1).setPosition(x, y, z); lm.setMatrixAt(i, m); lm.setColorAt(i, c.set(col)); });
    this.scene.add(lm);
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
      if (this.corridor.query(px, pz).d < 3) continue;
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
      for (let fy = 0; fy < 64; fy++) for (let fx = 0; fx < 16; fx++) { const lit = r() < 0.55; g.fillStyle = lit ? (r() < 0.6 ? `rgba(${170 + r() * 50},${220 + r() * 35},255,1)` : `rgba(255,${225 + r() * 25},${190 + r() * 40},1)`) : `rgba(${18 + r() * 14},${30 + r() * 18},${46 + r() * 20},1)`; g.fillRect(fx * 16 + 2, fy * 8 + 1, 12, 6); }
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
      for (const [u, v] of [[-60, 0], [0, 0], [60, 0]]) { const [x, z] = toW(u, v); const L = new THREE.PointLight(0xcfefff, 60, 70, 1.6); L.position.set(x, y0 + CLEAR - 1, z); S.add(L); }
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
      const beam = new THREE.PointLight(t.crown, 400, 220, 1.5); beam.position.y = 0.95 * t.h; g.add(beam);
      g.position.set(x, y0 + CLEAR, z); g.rotation.y = t.rot; S.add(g);
      this.blink.push(this.redLight(x, y0 + CLEAR + t.h * 1.12 + 1, z));
    }
    this.sign('LAGOON TOWER  ラグーンタワー', cx, y0 + 22, cz + 106, 0.12, 40, 4, '#e8fffd', 'rgba(4,30,40,0.95)', '#3cf0dc');
    // 敷地の植栽と照明
    const trees = [], r = rng(88);
    for (let k = 0; k < 60; k++) { const a = r() * Math.PI * 2, d = 120 + r() * 45, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (this.corridor.query(x, z).d > 3 && !underLagoon(x, z, 4)) trees.push([x, z, 6 + r() * 4, yokoH(x, z)]); }
    this.addTrees(trees);
  }

  buildStars() {
    const pos = [], r = rng(99);
    for (let i = 0; i < 500; i++) { const a = r() * Math.PI * 2, e = 0.12 + r() * 0.9, R = 3000; pos.push(Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false }));
    this.scene.add(this.stars);
  }

  // ---- みなとみらい・新港（形は実在のものに似せ、名前は架空）：大観覧車・ロープウェイ・一番高いタワーの航空障害灯・レンガ館の看板 ----
  buildMinatoMirai() {
    const S = this.scene, P = YOKO_PLACES;
    // 大観覧車：A 字の脚・車輪（外輪・スポーク・60 のゴンドラ）・中心の時計の光る円盤。車輪はゆっくり回る
    {
      const W = WHEEL, y0 = yokoH(W.x, W.z), hub = y0 + W.r + 7, g = new THREE.Group();
      g.position.set(W.x, hub, W.z); g.rotation.y = W.rot; S.add(g);
      const legs = new Merge();
      for (const sd of [-1, 1]) for (const fx of [-1, 1]) { // 脚：中心から地面へ斜めに4本（車輪の前後に2本ずつ）
        const bx = fx * 26, bz = sd * 9, L = Math.hypot(bx, hub - y0, bz), n = 12;
        for (let k = 0; k < n; k++) { const t0 = k / n; legs.box(bx * t0, -(hub - y0) * t0 - L / n, bz * t0, 1.6, L / n + 0.4, 1.6, 0); }
      }
      const steel = new THREE.MeshLambertMaterial({ color: 0xc8ccd4, emissive: 0x20242c });
      g.add(legs.mesh(steel));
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
      const clock = canvasTex(256, 256, (c, w, h) => { c.fillStyle = '#0a1a30'; c.beginPath(); c.arc(128, 128, 126, 0, Math.PI * 2); c.fill(); c.strokeStyle = '#7fe0ff'; c.lineWidth = 6; c.stroke(); c.fillStyle = '#ffe9a8'; c.font = 'bold 72px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('21:45', 128, 128); }, false);
      for (const dz of [-4.2, 4.2]) { const d = new THREE.Mesh(new THREE.CircleGeometry(11, 32), new THREE.MeshBasicMaterial({ map: clock, side: THREE.DoubleSide, fog: false })); d.position.z = dz; g.add(d); }
      this.blink.push(this.redLight(W.x, hub + W.r + 3, W.z));
    }
    // ロープウェイ：両端の駅・途中の支柱・ケーブル・ゴンドラ（ケーブルに沿って動く）
    {
      const R = ROPEWAY, [ax, az] = R.a, [bx, bz] = R.b, L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L, nx = -tz, nz = tx, rot = Math.atan2(tx, tz);
      const st = new Merge(), towers = new Merge();
      for (const [x, z] of [R.a, R.b]) { const y = yokoH(x, z); st.box(x, y + R.h - 8, z, 14, 10, 22, rot); for (const sx of [-1, 1]) for (const sz of [-1, 1]) st.box(x + nx * sx * 6 + tx * sz * 9, y, z + nz * sx * 6 + tz * sz * 9, 1.4, R.h - 8, 1.4, rot); }
      for (const f of [0.33, 0.66]) { const x = ax + (bx - ax) * f, z = az + (bz - az) * f, y = yokoH(x, z); towers.box(x, y, z, 2.2, R.h + 4 - y + yokoH(ax, az), 2.2, rot); towers.box(x, y + R.h + 3 - y + yokoH(ax, az), z, 12, 1.2, 1.6, rot + Math.PI / 2); }
      S.add(st.mesh(new THREE.MeshLambertMaterial({ color: 0xd6dbe2, emissive: 0x30343c })));
      S.add(towers.mesh(new THREE.MeshLambertMaterial({ color: 0xbfc4cc, emissive: 0x1c2026 })));
      const ya = yokoH(ax, az) + R.h, yb = yokoH(bx, bz) + R.h, cab = [];
      for (const sd of [-1, 1]) { const o = sd * 5; cab.push(ax + nx * o, ya + 2, az + nz * o, bx + nx * o, yb + 2, bz + nz * o); }
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cab, 3));
      S.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0x9aa4b0 })));
      const gm = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xfff0c8, emissiveIntensity: 0.5 }), gg = new THREE.BoxGeometry(2.6, 2.6, 2.6);
      this.gondolas = [];
      for (let k = 0; k < 12; k++) { const m = new THREE.Mesh(gg, gm); S.add(m); this.gondolas.push({ m, f: k / 12, sd: k % 2 ? 1 : -1 }); }
      this.rope = { ax, az, bx, bz, ya, yb, nx, nz, rot };
    }
    // 一番高いタワー：屋上の航空障害灯と、名前の看板
    { const T = P.mmTower, y = yokoH(T.x, T.z); for (const [dx, dz] of [[-14, -14], [14, 14], [-14, 14], [14, -14]]) this.blink.push(this.redLight(T.x + dx, y + 297, T.z + dz)); }
    // レンガ館の看板（2つの倉庫の間の広場）
    this.sign(P.brick.name, P.brick.x, yokoH(P.brick.x, P.brick.z) + 6, P.brick.z, 0.27, 12, 1.8, '#fff3d8', 'rgba(90,30,20,0.95)', '#ffb070');
  }

  // TIME ATTACK のコース（本牧ホームコース・横浜GPコース）：コースの外へ出る脇道・交差点の入口に赤白のバリア（見えない壁の位置）と、スタート／フィニッシュライン
  setCourse(path) {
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
    const on = t % 1.5 < 0.7;
    for (const m of this.blink) m.visible = on;
    if (this.wheel) this.wheel.rotation.z = -t * 0.012;
    if (this.rope) { const R = this.rope; for (const G of this.gondolas) { let f = (G.f + t * 0.004) % 1; if (G.sd > 0) f = 1 - f; const o = G.sd * 5; G.m.position.set(R.ax + (R.bx - R.ax) * f + R.nx * o, R.ya + (R.yb - R.ya) * f - 1.6, R.az + (R.bz - R.az) * f + R.nz * o); G.m.rotation.y = R.rot; } }
  }
}
