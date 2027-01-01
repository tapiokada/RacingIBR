// 南横浜タウン（山下・元町・山手・新山下・本牧ふ頭・本牧）の夜景シーン
// 道路（国土地理院の道路中心線・道路縁から。山手の丘の高低差は標高タイルから）、建物（基盤地図情報の外形を押し出し。高さは推定）、
// 首都高 新環状（K1横羽線・B湾岸線）の高架と新山下の出入口、ランドマーク（形は実在のものに似せ、名称は架空）、
// 山下ふ頭の「ラグーンタワー」は、実在の倉庫に付けた架空の名前
import REAL from '../data/yokohama_real.js';
import { fitGround, SUB } from './cityGround.js';
import { RealCity } from './cityReal.js';
import COAST from '../data/yokohama_coast.js';
import * as THREE from 'three';
import YK from '../data/yokohama.js';
import { SHINKAN, CIRCUITS } from '../physics/circuit.js';
import { Corridor } from '../physics/track.js';
import { canvasTex, textSprite, signMat, rng } from './world.js';
import { citySpot } from '../physics/cityspot.js';
import { Merge } from './amagasaki.js';
import { easeGrades } from './cityGrade.js';
import GPRE from '../data/yokohama_grades.js';
import SHAPE from '../data/city_shape.js';
import { Tape } from './cityTape.js';
import { easeJoints } from './cityJoints.js';
import { CityKit } from './cityDetail.js';
import { buildCity, vending, obb } from './cityBuild.js';
import { shipModel, tallShip, clockFace, ropeStation, gondolaMesh } from './yokoMarks.js';
import { buildRails } from './cityRail.js';
import { Geo, hash } from './cityGeo.js';
import { districtOf } from '../data/cityDistricts.js';
import { YOKO_PARKS } from '../data/yoko_parks.js';
import { YOKO_KINDS } from '../data/yoko_kinds.js';
import { roomEnv } from './roomEnv.js';

// 施設（位置は国土地理院の地図データから。名称は架空）
export const YOKO_PLACES = {
  park: { name: '山下公園', x: -9590, z: 24930 },
  ship: { name: '係留船 白鴎丸', x: -9385, z: 24915 },
  tower: { name: 'ハーバーライトタワー', x: -9414.6, z: 25218.8 },
  china: { name: '中華街', x: -9700, z: 25330 },
  motomachi: { name: '元町', x: -9560, z: 25600 },
  hill: { name: '港の見える丘公園', x: -9300, z: 25800 },
  lagoon: { name: 'ラグーンタワー（山下ふ頭）', x: -8969, z: 24929 },
  shinyama: { name: '新山下 出入口（首都高）', x: -8380, z: 25725 },
  honmokuPier: { name: '本牧ふ頭', x: -7100, z: 26100 },
  honmoku: { name: '本牧通り', x: -8000, z: 27000 },
  yamate: { name: '山手', x: -9550, z: 26050 },
  // みなとみらい・新港・関内（拡張した範囲）
  mmTower: { name: 'スカイポートタワー', x: -11169, z: 24028 },
  wheel: { name: '星見の大観覧車', x: -10692, z: 23953 },
  brick: { name: '港レンガ館', x: -10120, z: 24290 },
  kisha: { name: '汽車道', x: -10800, z: 24210 },
  bashamichi: { name: '馬車道', x: -10640, z: 24600 },
  ginkgo: { name: '日本大通り', x: -10200, z: 24750 },
  sail: { name: 'ホテル・ヴォワール（帆の形のホテル）', x: -10563, z: 23575 },
  juniten: { name: '本牧十二天', x: -7964, z: 26419 },
};
// 中華街の門（牌楼）10 基：位置と名前は OpenStreetMap の門の点・形。走れる通りをまたぐ（柱は車道の外。西陽門だけは道の横の歩道の上）
const CHINA_GATES = [['朝陽門', -9687.1, 25209.4], ['朱雀門', -9658.5, 25499.6], ['延平門', -10181.1, 25527.2], ['玄武門', -10194.9, 25211.3], ['善隣門', -10028.8, 25312.8], ['天長門', -9695, 25374.2], ['地久門', -9998.9, 25427.8], ['市場通り', -9822, 25388], ['市場通り', -9847.1, 25280.8], ['西陽門', -10166.1, 25664]].map(([name, x, z]) => ({ name, x, z }));
// 元町のアーチ：通りの両端の 2 基（OpenStreetMap）
const MOTO_ARCHES = [[-9895, 25757.2], [-9405.5, 25462]];
// 山下ふ頭：実在の建物のうち一番高い倉庫（31m。測量の外形と高さのまま）に、架空の名前「ラグーンタワー」の看板だけを付ける
const LAGOON = { x: -8969.2, z: 24929.1 };
// 三塔の建物（外形の中心）：県庁本庁舎・税関本関は石張り、開港記念会館はれんが
// 大きな建物の種類と壁を、実物に合わせて決めた物 [x, z, 種類, 壁の絵, 壁の色, 窓の明かりの多さ 0〜255]。種類は OpenStreetMap の名前・種別、国土交通省 PLATEAU の用途、航空写真から。壁の絵と色は、写真の屋根・斜めに写った壁と、その施設の一般に知られた外観からの推定
const KIND_FIX = new Map(); for (const f of [
  // 基盤地図情報で「無壁舎」（柱と屋根だけ）だが、実際は建物：みなとみらいの 30 階の集合住宅 3 棟、事務所と店の 14 階、山下町の集合住宅 2 棟、ほか
  [-11066, 23437, 'mansion', , 0xd8ccb8], [-11132, 23338, 'mansion', , 0xd8ccb8], [-11058, 23358, 'mansion', , 0xd8ccb8], [-11415, 23522, 'curtain'], [-9641, 25271, 'mansion', , 0xd8d8d4], [-9672, 25254, 'mansion', , 0xd8d8d4], [-10510, 24970, 'office'], [-11301, 23483, 'office', 'officeC'], [-10941, 23887, 'mall', 'cladC'], [-7828, 28157, 'plainOffice'], [-10891, 23782, 'mall', 'glazed', 0xd0d4d4],
  // 展示場・会議場・公演場（屋根が白い）
  [-10851, 23477, 'hall', 'glazed', 0xeef0ee], [-10649, 23704, 'hall', 'glazed', 0xeceeec], [-10951, 23282, 'hall', 'glazed', 0xeceeec], [-10639, 23585, 'hall', 'panel', 0xf0f0ec], [-10674, 23608, 'hall', 'panel', 0xf0f0ec], [-10605, 23565, 'hall', 'panel', 0xf0f0ec], [-10906, 23332, 'hall', 'glazed', 0xeceeec], [-10915, 23392, 'hall', 'glazed', 0xeceeec], [-10933, 23347, 'hall', 'glazed', 0xeceeec],
  [-11435, 23910, 'hall', 'glazed', 0xb8bcc0], [-11443, 23887, 'hall', 'glazed', 0xb8bcc0], [-11219, 24425, 'hall', 'glazed', 0xd8d8d4], [-10665, 25281, 'hall', 'glazed', 0xd0d0cc], [-10564, 23894, 'hall', 'officeB', 0xb8a898], [-10553, 23889, 'hall', 'officeB', 0xb8a898],
  // 美術館（石張り）、劇場
  [-11258, 23769, 'hall', 'clad', 0xc8c6c2, 14], [-11206, 23832, 'hall', 'clad', 0xc8c6c2, 14], [-11271, 23776, 'hall', 'clad', 0xc8c6c2, 14], [-9769, 24963, 'hall', 'officeB', 0xb09c8c], [-9757, 24992, 'hall', 'clad', 0xb09c8c], [-9724, 24981, 'hall', 'officeB', 0xb09c8c], [-10743, 24853, 'hall', 'officeC', 0xc8c0b4],
  // 商業（壁の絵 3 種は館ごとにそろえる。外観の写真は無いので、どの館をどれにするかは一般に知られた外観からの推定）
  [-10499, 24109, 'mall', 'cladC', 0xc6bcac], [-10437, 24165, 'mall', 'deck', 0xc6bcac], [-10535, 24072, 'mall', 'cladC', 0xc6bcac], [-11136, 23688, 'mall', 'cladB', 0xd2cabc], [-11151, 23717, 'mall', 'cladB', 0xd2cabc], [-11171, 23634, 'mall', 'cladB', 0xd2cabc], [-11208, 23984, 'mall', 'clad', 0xccc4b8], [-11141, 23952, 'mall', 'clad', 0xccc4b8], [-11242, 24011, 'mall', 'clad', 0xccc4b8], [-11117, 23959, 'mall', 'clad', 0xccc4b8], [-11048, 23826, 'mall', 'cladC', 0xbcb2a4], [-10971, 23790, 'mall', 'cladC', 0xbcb2a4],
  [-10235, 23879, 'mall', 'glazed', 0xd8d8d4], [-10767, 24402, 'mall', 'glazed', 0xdcdcd8], [-10736, 24445, 'store', 'clad', 0xe0dcd4],
  // 屋上が駐車場の、板張りの大型店
  [-8565, 25681, 'mall', 'panel', 0xd0cec8], [-9164, 25402, 'mall', 'deck', 0xccccc8], [-8749, 25508, 'mall', 'panel', 0xd0cec8], [-8733, 25550, 'mall', 'panel', 0xd8d4c8], [-11456, 23666, 'mall', 'panel', 0xd8d4c8],
  // 事務所・ホテル・集合住宅・学校
  [-11170, 24040, 'office', 'hotel', 0xd0c8bc], [-9929, 25004, 'hotel'], [-11532, 25084, 'mansion'], [-10900, 24970, 'mansion'], [-11383, 24651, 'mansion'], [-9860, 25055, 'office', 'officeC'], [-9845, 25060, 'office', 'officeC'], [-9814, 25068, 'office', 'officeC'], [-9378, 25323, 'office', 'officeB'], [-9332, 26132, 'school'], [-10493, 25143, 'school'], [-9986, 25623, 'parking'], [-10066, 25115, 'parking'], [-9953, 27077, 'school'],
]) for (const k of [-1, 0, 1]) { const q = Math.floor((f[0] + k * 2) / 100); if (k && q === Math.floor(f[0] / 100)) continue; (KIND_FIX.get(q) || KIND_FIX.set(q, []).get(q)).push(f); }
const TOWERS = [[-10168.7, 24795.5, 'stone'], [-10162.4, 24801.2, 'stone'], [-10191.7, 24640.8, 'stone'], [-10214.1, 24633, 'stone'], [-10180.8, 24648.1, 'stone'], [-10187.6, 24640.9, 'stone'], [-10236, 24645.1, 'stone'], [-10210.8, 24663.5, 'stone'], [-10292.5, 24853.1, 'brick']];
const BRICK = [[-10170.8, 24272.7], [-10087.4, 24318.4], [-10142.4, 24244.3]]; // 3 つ目は 1 棟目の北側のひさし・バルコニー（写真で倉庫の一部）
// 係留船（船体の船尾 → 船首）
const SHIP = { a: [-9430, 24980], b: [-9340, 24851], w: 20 };
// 大観覧車（中心・車輪の半径・向き）とロープウェイ（桜木町 → 運河の公園）
const WHEEL = { x: -10692.3, z: 23953.4, r: 50, rot: 1.483 }; // 位置と向きは OpenStreetMap の形（53×21m）、高さ 112.5m
const ROPEWAY = { a: [-11166, 24382], b: [-10541, 24182], sh: 12.5, h: 38, py: [[-10970.4, 24308.9], [-10872.2, 24278.2], [-10663.9, 24213.3]] }; // 駅は実測の建物の真ん中と高さ（約13m）、支柱の位置は OpenStreetMap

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
if (!YK.smoothed) { YK.smoothed = true; flattenLowBridges(); if (YK.smooth !== 2) { for (const R of YK.roads) smoothLine(R.p, SMOOTH_S, MAX_SHIFT, (q) => q[6] > 0.05); easeJoints(YK.roads, YK.junctions, (q) => q[6] > 0.05); } for (const P of YK.medians) smoothLine(P); for (const P of YK.rails) smoothLine(P); smoothBridges(); }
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
  const n = P.length, H = P.map((q) => q.e ?? (isBridge(q) ? q[4] : baseH(q[0], q[1])));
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
// 橋のすその低い所（地面から BANK 未満）は、橋の面ではなく盛り土の道にする：同じ地面の関数で描いて当てるので、横の地上の道・交差点と段にならない
// 判断は橋の点ごとに：幅の重なる地上の道があれば、その道との高さの差（BANK 未満だけなら盛り土。大きければ別の高さの道なので橋のまま）、
// なければ地面からの持ち上げ。盛り土は地上の端から続く所だけ（高い所にはさまれた低い所は橋のまま）
const FORK = 0.04; // 重なる道どうしの高さの差の上限 [中心線の間の距離 1m あたり]
const BANK = 0.65, NEAR = 0.25;
{
  const K = 25, g = new Map(), key = (q) => Math.floor(q[0] / K) * 7919 + Math.floor(q[1] / K); YK.roads.forEach((R) => R.p.forEach((q) => { if (!isBridge(q)) { const k = key(q); (g.get(k) || g.set(k, []).get(k)).push(q); } }));
  const low = (q, P) => { let any = false; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const o of g.get((Math.floor(q[0] / K) + a) * 7919 + Math.floor(q[1] / K) + b) || []) if (Math.hypot(o[0] - q[0], o[1] - q[1]) < o[2] + q[2] + 1 && !P.includes(o)) { if (Math.abs(o[4] - q[4]) >= NEAR + FORK * Math.hypot(o[0] - q[0], o[1] - q[1])) return false; any = true; } return any || q[6] < BANK; };
  const ends = []; let L = []; for (const R of YK.roads) { const P = R.p; if (!P.some(isBridge)) continue; P.forEach((q, i) => { if (isBridge(q) && low(q, P)) L.push({ q, P, i }); }); }
  for (const R of YK.roads) for (const q of [R.p[0], R.p.at(-1)]) if (!isBridge(q)) ends.push(q); // 地上の端
  for (let more = true; more;) { more = false; L = L.filter((c) => { const { q, P, i } = c, o = [P[i - 1], P[i + 1]].filter(Boolean); if (!(o.some((r) => !isBridge(r)) || ((i === 0 || i === P.length - 1) && ends.some((e) => Math.hypot(e[0] - q[0], e[1] - q[1]) < 0.7)))) return true; q.e = q[4]; q[6] = 0; if (i === 0 || i === P.length - 1) ends.push(q); more = true; return false; }); }
}
const HP = YK.roads.map((R) => R.p.flatMap((a, i) => {
  const b = R.p[i + 1], n = !b || isBridge(a) || isBridge(b) ? 1 : Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3.3), o = [a];
  for (let k = 1; k < n; k++) { const m = a.map((v, j) => v + (b[j] - v) * (k / n)); if (a.e != null || b.e != null) { const ya = a.e ?? baseH(a[0], a[1]), yb = b.e ?? baseH(b[0], b[1]); m.e = ya + ((yb - ya) * k) / n; } o.push(m); }
  return o;
}));
// 坂道（勾配 STEEP 超）は、点の間を 3 次の曲線で約 1m ごとに細かく分ける：折れ線のままだと、曲がり角の内側で勾配が 0.5m のうちに 10% も変わる
const STEEP = 0.05, crom = (a, b, c, d, t) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
const fineRoad = (P, Y) => {
  if (!P.some((q, i) => i && Math.abs(Y[i] - Y[i - 1]) > STEEP * Math.hypot(q[0] - P[i - 1][0], q[1] - P[i - 1][1]))) return null; const O = [], H = [], n = P.length, at = (i) => Math.max(0, Math.min(n - 1, i));
  for (let i = 0; i < n; i++) { O.push(P[i]); H.push(Y[i]); if (i === n - 1 || isBridge(P[i]) || isBridge(P[i + 1])) continue; const L = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]), m = Math.ceil(L / 1.2), A = P[at(i - 1)], B = P[i], C = P[i + 1], D = P[at(i + 2)];
    for (let k = 1; k < m; k++) { const t = k / m, q = B.map((v, j) => v + (C[j] - v) * t); q[0] = crom(A[0], B[0], C[0], D[0], t); q[1] = crom(A[1], B[1], C[1], D[1], t); O.push(q); H.push(crom(Y[at(i - 1)], Y[i], Y[i + 1], Y[at(i + 2)], t)); } }
  return { P: O, H };
};
const layRoads = (fine) => { rsegs.length = 0; rgrid.clear(); for (const [ri, P0] of HP.entries()) {
  const F = fine ? fineRoad(P0, GRADES[ri].y) : null, P = F ? F.P : P0, RH = F ? F.H : GRADES[ri].y, FK = footK(P);
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1];
    if (isBridge(a) ? isBridge(b) || b.e == null : isBridge(b) && a.e == null) continue; // 盛り土から橋へ移る 1 区間は、地面も橋の高さへ上げておく（手前の低い区間に引っ張られて、たもとで沈まないように）
    const flat = Math.max(a[2], b[2]) + 0.3 + (a[5] || b[5] ? Math.min(5, Math.max(1.2, Math.max(a[3], b[3]))) : 0.6);
    const sg = { ri, i, ax: a[0], az: a[1], bx: b[0], bz: b[1], ha: RH[i], hb: RH[i + 1], ka: FK[i], kb: FK[i + 1], flat, core: Math.max(a[2], b[2]) + 0.9, reach: flat + RAMP };
    const k = rsegs.push(sg) - 1;
    for (let gx = Math.floor((Math.min(sg.ax, sg.bx) - sg.reach) / RG); gx <= Math.floor((Math.max(sg.ax, sg.bx) + sg.reach) / RG); gx++)
      for (let gz = Math.floor((Math.min(sg.az, sg.bz) - sg.reach) / RG); gz <= Math.floor((Math.max(sg.az, sg.bz) + sg.reach) / RG); gz++) {
        const key = gx * 7919 + gz; (rgrid.get(key) || rgrid.set(key, []).get(key)).push(k);
      }
  }
} };
// 高さの違う道が集まって、交差点の中で路面がねじれる・急に上がる所 [x, z, 半径, ならす幅 σ]：まわりの道の点の高さに平面を当てて（近いほど重い）、長い区間でなだらかにする。坂そのものの勾配は残る
const LEVEL = [[-9166, 25342, 34, 10], [-9205, 25300, 36, 10, 1, 7], [-11582, 24752, 24, 8], [-8217, 27468, 20, 6], [-9331, 27265, 22, 8], [-11503, 24436, 22, 8], [-10008, 25940, 16, 5, 1, 3], [-10031, 26064, 16, 5, 1, 3], [-9985, 26105, 20, 5, 1, 4.5], [-9222, 26157, 16, 5, 1, 3], [-8185, 27453, 16, 5, 1, 3]]; // 5 つ目：1 なら縦断は平面を当てるだけ。6 つ目：面のならす幅
// A の点 [x, z, 高さ, 重み] に、(x, z) のまわりで平面を当てた高さ
const planeAt = (A, x, z, sg) => { let n = 0, u = 0, v = 0, h = 0, uu = 0, uv = 0, vv = 0, uh = 0, vh = 0; for (const e of A) { const a = e[0] - x, b = e[1] - z, r = a * a + b * b; if (r > 9 * sg * sg) continue; const w = e[3] * Math.exp(-r / (2 * sg * sg)), Y = e[2]; n += w; u += w * a; v += w * b; h += w * Y; uu += w * a * a; uv += w * a * b; vv += w * b * b; uh += w * a * Y; vh += w * b * Y; } if (!n) return null;
  u /= n; v /= n; h /= n; uu = uu / n - u * u + 1; vv = vv / n - v * v + 1; uv = uv / n - u * v; uh = uh / n - u * h; vh = vh / n - v * h; const D = uu * vv - uv * uv; return h - ((uh * vv - vh * uv) * u + (vh * uu - uh * uv) * v) / D; };
const levelRoads = (L, [cx, cz, R, sg]) => { const A = [], E = R + 2.5 * sg; L.forEach((l, k) => l.p.forEach((q, i) => { const d = Math.hypot(q[0] - cx, q[1] - cz); if (d > E || isBridge(q)) return; const a = l.p[Math.max(0, i - 1)], b = l.p[Math.min(l.p.length - 1, i + 1)]; A.push([q[0], q[1], l.y[i], (Math.hypot(q[0] - a[0], q[1] - a[1]) + Math.hypot(b[0] - q[0], b[1] - q[1])) * (q[2] + 1), d, k, i]); }));
  const O = A.map(([x, z, y, , d]) => { if (d > R) return y; const t = Math.min(1, (R - d) / (R * 0.4)); return y + (planeAt(A, x, z, sg) - y) * t * t * (3 - 2 * t); }); A.forEach((e, j) => { L[e[5]].y[e[6]] = O[j]; }); };
// 路面の高さの計算（下の solveGrades）は重いので、結果を data/yokohama_grades.js に入れておき（作る：tools/yokohama/grades.mjs）、起動時は当てはめるだけにする。
// 元の道・地形とちがえば（照合の番号 GKEY が合わなければ）、その場で計算し直す。同じ値になる事は tools/yoko_grades_test.mjs で確かめる
const GKEY = (() => { let h = 2166136261; const f = (v) => { h = Math.imul(h ^ (v | 0), 16777619); }; for (const P of HP) { f(P.length); for (const q of P) { f(q[0] * 100); f(q[1] * 100); f(q[2] * 100); f(q[4] * 100); f(q[6] * 100); f(q.e * 100); } } for (let i = 0; i < T.data.length; i += 3) f(T.data.charCodeAt(i) * 256 + T.data.charCodeAt(i + 1)); return h >>> 0; })();
const GN = HP.reduce((n, P) => n + P.length, 0), GRADES = HP.map((P) => ({ p: P, y: null })), GB = Int32Array.from(HP.flatMap((P) => P.map((q) => (isBridge(q) ? 0 : Math.round(q[4] * 1000))))); // 1 点 1 つの整数 [mm]：地上の点は高さ、橋の点は元の路面からの上げ下げ
export const YOKO_GRADES = { key: GKEY, mm: GPRE.key === GKEY && GPRE.n === GN && !globalThis.__YK_SOLVE ? unpackMM(GPRE.d) : null, solved: false };
function unpackMM(d) { const b = Uint8Array.from(atob(d), (c) => c.charCodeAt(0)), D = new Int16Array(b.buffer), O = new Int32Array(D.length); for (let k = 0; k < D.length; k++) O[k] = GB[k] + D[k]; return O; }
const solveGrades = () => {
const B0 = HP.flatMap((P) => P.filter(isBridge).map((q) => [q, q[4], q[6]]));
HP.forEach((P, k) => Object.assign(GRADES[k], { y: roadHeights(HP[k], YK.roads[k].fill).map((h, i) => (isBridge(HP[k][i]) ? HP[k][i][4] : h)), lo: HP[k].map((q) => (isBridge(q) ? q[6] - 0.06 : 2)) }));
// 道どうしが重なる所（分かれ道・合流の、幅が重なっている間）：中心線の高さの差を、中心線の間の距離 × FORK 以内にそろえる。
// 別々の高さのまま重なると、片側の車輪だけが急な斜面に乗る（路面の横の段差）。実物の分かれ道と同じく、離れてから高さが分かれる
const wide = (q) => q[2] + 1.2, FPAIR = (() => {
  const g = new Map(), K = 12, out = []; HP.forEach((P, r) => P.forEach((q, i) => { if (i + 1 < P.length && !isBridge(q) && !isBridge(P[i + 1])) { const k = Math.floor(q[0] / K) * 7919 + Math.floor(q[1] / K); (g.get(k) || g.set(k, []).get(k)).push([r, i]); } }));
  HP.forEach((P, r) => P.forEach((q, i) => { if (isBridge(q)) return; const gx = Math.floor(q[0] / K), gz = Math.floor(q[1] / K), W = wide(q), best = new Map();
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const [r2, j] of g.get((gx + a) * 7919 + gz + b) || []) { if (r2 === r) continue; const u = HP[r2][j], v = HP[r2][j + 1], far = W + wide(u); if ((u[0] < v[0] ? u[0] - q[0] : v[0] - q[0]) >= far || (u[0] > v[0] ? q[0] - u[0] : q[0] - v[0]) >= far || (u[1] < v[1] ? u[1] - q[1] : v[1] - q[1]) >= far || (u[1] > v[1] ? q[1] - u[1] : q[1] - v[1]) >= far) continue; const dx = v[0] - u[0], dz = v[1] - u[1], t = Math.max(0, Math.min(1, ((q[0] - u[0]) * dx + (q[1] - u[1]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(q[0] - u[0] - dx * t, q[1] - u[1] - dz * t); if (d < far && d < (best.get(r2)?.[4] ?? 1e9)) best.set(r2, [r, i, r2, j, d, t]); }
    for (const p of best.values()) out.push(p); }));
  return out;
})();
const F0 = []; { let n = 0; for (const P of HP) { F0.push(n); n += P.length; } F0.push(n); } // 点の通し番号（1 本の配列で計算する）
// 相手までのずれのうち、自分の道の前後の向きの長さ [m]：交差点の手前や、相手の道が終わった先では、坂の勾配のぶん高さが違って当たり前。
// ここまでそろえると、交差点ごとに坂が平らになって波を打つ。そろえるのは真横に並ぶ分（分かれ道）だけ
const ALONG = 0.1, alongRoad = (r, i, r2, j, t) => { const P = HP[r], q = P[i], a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], u = HP[r2][j], v = HP[r2][j + 1], x = b[0] - a[0], z = b[1] - a[1]; return Math.abs((u[0] + (v[0] - u[0]) * t - q[0]) * x + (u[1] + (v[1] - u[1]) * t - q[1]) * z) / (Math.hypot(x, z) || 1); };
const FI = new Int32Array(FPAIR.length * 2), FV = new Float64Array(FPAIR.length * 3); FPAIR.forEach(([r, i, r2, j, d, t], k) => { FI[k * 2] = F0[r] + i; FI[k * 2 + 1] = F0[r2] + j; { const q = HP[r][i], f = LEVEL.some((c) => !c[4] && Math.hypot(q[0] - c[0], q[1] - c[1]) < c[2]); FV[k * 3] = (f ? 0.03 : FORK) * d + (f ? 0.05 : ALONG) * alongRoad(r, i, r2, j, t); } FV[k * 3 + 1] = t; FV[k * 3 + 2] = 1 / (1 + (1 - t) * (1 - t) + t * t); });
const FM = new Float64Array(F0.at(-1)).fill(1); HP.forEach((P, k) => P.forEach((q, i) => { if (q.e != null) FM[F0[k] + i] = 0.05; })); // 動きやすさ：橋へ続く盛り土は（橋の高さに合わせて）ほとんど動かさず、相手の道を寄せる
FPAIR.forEach(([, , , , , t], k) => { const a = FM[FI[k * 2]], b = FM[FI[k * 2 + 1]], c = FM[FI[k * 2 + 1] + 1]; FV[k * 3 + 2] = 1 / (a + b * (1 - t) * (1 - t) + c * t * t); });
const matchForks = (L) => {
  const Y = new Float64Array(F0.at(-1)); L.forEach((l, k) => { for (let i = 0; i < l.y.length; i++) Y[F0[k] + i] = l.y[i]; });
  // 1 回目に全部の組を見て、2 回目からは、すき間が 5cm 未満しか残っていない組だけ（10 回ごとに全部を見直す）
  const n = FI.length / 2, A = new Int32Array(n); let na = 0;
  for (let it = 0; it < 60; it++) { let m = 0; const all = it % 10 === 0, c = all ? n : na; if (all) na = 0; for (let q = 0; q < c; q++) { const k = all ? q : A[q], a = FI[k * 2], b = FI[k * 2 + 1], t = FV[k * 3 + 1], e = Y[a] - Y[b] * (1 - t) - Y[b + 1] * t, x = (e < 0 ? -e : e) - FV[k * 3]; if (all && x > -0.05) A[na++] = k; if (x <= 0.002) continue; const v = (e < 0 ? -x : x) * FV[k * 3 + 2]; Y[a] -= v * FM[a]; Y[b] += v * (1 - t) * FM[b]; Y[b + 1] += v * t * FM[b + 1]; if (x > m) m = x; } if (m < 0.004) { if (all) break; it = Math.ceil((it + 1) / 10) * 10 - 1; } }
  L.forEach((l, k) => { for (let i = 0; i < l.y.length; i++) l.y[i] = Y[F0[k] + i]; });
};
LEVEL.forEach((c) => levelRoads(GRADES, c)); for (let k = 0; k < 8; k++) { matchForks(GRADES); if (k < 3) easeGrades(GRADES, { iter: 200 }); }
easeGrades(GRADES); // 勾配が急に変わる所をならす（橋の路面も。render/cityGrade.js）
HP.forEach((P, k) => P.forEach((q, i) => { if (isBridge(q)) { const d = GRADES[k].y[i] - q[4]; q[4] += d; q[6] += d; } }));
layRoads(false); resetH();
// 仕上げ：近くを通る別の道・橋のたもとの補正と混ざったあとの、実際の路面の高さでもう一度ならす（道の中心線。直した分を区間の高さへ書き戻す）
const BANKY = GRADES.map((g) => g.y.slice()); // 盛り土のめざす高さ（橋へまっすぐ続く勾配）
for (let t = 0; t < 3; t++) {
  const L = HP.map((P) => ({ p: P, y: P.map((q) => (isBridge(q) ? q[4] : yokoH(q[0], q[1]))), lo: P.map((q) => (isBridge(q) ? q[6] - 0.06 : 2)) })), Y = L.map((l) => l.y.slice());
  LEVEL.forEach((c) => levelRoads(L, c)); for (let k = 0; k < 3; k++) { matchForks(L); easeGrades(L, { iter: 300, sag: 0.015 }); } matchForks(L);
  HP.forEach((P, k) => P.forEach((q, i) => { const d = L[k].y[i] - Y[k][i]; if (isBridge(q)) { q[4] += d; q[6] += d; } else GRADES[k].y[i] += q.e != null ? 1.4 * (BANKY[k][i] - Y[k][i]) : d; }));
  for (const g of rsegs) { g.ha = GRADES[g.ri].y[g.i]; g.hb = GRADES[g.ri].y[g.i + 1]; }
  resetH();
}
// 橋の点を元に戻し、整数 [mm] にして返す（当てはめは、データから読んだ時と同じ所でする）
const O = new Int32Array(GN), D0 = new Map(B0.map(([q, y]) => [q, y])); { let k = 0; HP.forEach((P, r) => P.forEach((q, i) => { O[k++] = Math.round((D0.has(q) ? q[4] - D0.get(q) : GRADES[r].y[i]) * 1000); })); } for (const [q, y, l] of B0) { q[4] = y; q[6] = l; }
YOKO_GRADES.mm = O; YOKO_GRADES.solved = true;
};
// 表 → 文字（tools/yokohama/grades.mjs が使う）：道のデータの高さとの差を 2 バイトずつ
export const packMM = (O) => { const D = new Int16Array(O.length); O.forEach((v, k) => { D[k] = v - GB[k]; if (D[k] !== v - GB[k]) throw new Error('差が大きすぎる'); }); let t = ''; for (const c of new Uint8Array(D.buffer)) t += String.fromCharCode(c); return btoa(t); };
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
const RB = [1e9, 1e9, -1e9, -1e9]; for (const P of HP) for (const q of P) { const w = q[2] + RAMP + 8; RB[0] = Math.min(RB[0], q[0] - w); RB[1] = Math.min(RB[1], q[1] - w); RB[2] = Math.max(RB[2], q[0] + w); RB[3] = Math.max(RB[3], q[1] + w); }
const RX0 = Math.floor(RB[0] / RG) - 1, RZ0 = Math.floor(RB[1] / RG) - 1, RNX = Math.floor(RB[2] / RG) + 60 - RX0, RNZ = Math.floor(RB[3] / RG) + 60 - RZ0, rcell = new Array(RNX * RNZ).fill(null), rsub = new Int32Array(RNX * RNZ * 4).fill(-2);
// 20m のます目を 10m に分けて、届く区間の番号だけにする（届かない区間は計算に入らないので、値は同じ）
// 番号は 1 本の長い配列 SP にためて、rsub にはその始まりだけを置く（-2：まだ、-1：なし。小さい配列を何万個も作らない）
// 道の区間の値（12 個ずつ）は 1 本の表 RS に置き、ます目には番号だけを持たせる
let SP = new Uint32Array(1 << 18), sn = 0, RS = null; const rtab = () => { RS = new Float64Array(rsegs.length * 12); let i = 0; for (const s of rsegs) { const dx = s.bx - s.ax, dz = s.bz - s.az; RS[i] = s.ax; RS[i + 1] = s.az; RS[i + 2] = dx; RS[i + 3] = dz; RS[i + 4] = dx * dx + dz * dz || 1; RS[i + 5] = s.reach; RS[i + 6] = s.ha; RS[i + 7] = s.hb - s.ha; RS[i + 8] = s.ka; RS[i + 9] = s.kb - s.ka; RS[i + 10] = s.flat; RS[i + 11] = s.core; i += 12; } };
const sfill = (L, x, z, c) => { const cx = (Math.floor(x / 10) + 0.5) * 10, cz = (Math.floor(z / 10) + 0.5) * 10, D = RS, m = L.length, s0 = sn; if (sn + m + 1 > SP.length) { const q = new Uint32Array(SP.length * 2); q.set(SP); SP = q; } let n = sn + 1; for (let k = 0; k < m; k++) { const i = L[k] * 12, px = cx - D[i], pz = cz - D[i + 1]; let t = (px * D[i + 2] + pz * D[i + 3]) / D[i + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t; const a = px - D[i + 2] * t, b = pz - D[i + 3] * t, r = D[i + 5] + 7.1; if (a * a + b * b < r * r) SP[n++] = i; } if (n === s0 + 1) return (rsub[c] = -1); SP[s0] = n - s0 - 1; sn = n; return (rsub[c] = s0); };
const rfill = (gx, gz, c) => { if (!RS) rtab(); return (rcell[c] = rgrid.get(gx * 7919 + gz) || false); };
// 同じ点を続けて聞かれることが多い（隣り合う面の頂点）ので、直前の値を覚えておく
const HN = 1 << 16, HX = new Float64Array(HN).fill(NaN), HZ = new Float64Array(HN), HV = new Float64Array(HN);
// 山下公園の東の高い広場（駐車場の上の庭）。形と高さ（まわりの地面から h m）は実測（付録の areas の h）。扇の石畳は写真
const PLAZA = { y: 0, fan: [-9250.5, 25198.5, 14.5], p: [] };
const initPlaza = () => { const a = REAL.areas.find((a) => a.h), P = []; if (!a || PLAZA.y) return; for (let i = 0; i < a.p.length; i += 2) P.push([a.p[i], a.p[i + 1]]); PLAZA.p = P; PLAZA.y = Math.min(...P.map((p) => yokoH(...p))) + a.h; };
const inPlaza = (x, z) => { if (x < -9332 || x > -9188 || z < 25128 || z > 25281) return false; let c = false; const P = PLAZA.p; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > z !== P[j][1] > z && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
const topH = (x, z) => (inPlaza(x, z) ? PLAZA.y : yokoH(x, z)); // 広場の上の木などの高さ
const PATCH = []; // LEVEL の所の、なめらかにした面（下の levelPatch）
export function yokoH(x, z) { const k = (Math.imul((x * 64) | 0, 73856093) ^ Math.imul((z * 64) | 0, 19349663)) >>> 16; if (HX[k] === x && HZ[k] === z) return HV[k]; let v = yokoH0(x, z); for (const Q of PATCH) if (Math.abs(x - Q.x) < Q.R && Math.abs(z - Q.z) < Q.R) v = Q.at(x, z, v); HX[k] = x; HZ[k] = z; return (HV[k] = v); }
function yokoH0(x, z) {
  const b = baseH(x, z), gx = Math.floor(x / RG) - RX0, gz = Math.floor(z / RG) - RZ0; if (gx < 0 || gz < 0 || gx >= RNX || gz >= RNZ) return b;
  const c = gx * RNZ + gz; let L = rcell[c]; if (L === null) L = rfill(gx + RX0, gz + RZ0, c); if (L === false) return b; const D = RS;
  let sw = 0, sf = 0, wmax = 0, wf = 0;
  const sc = c * 4 + ((Math.floor(x / 10) & 1) << 1) + (Math.floor(z / 10) & 1); let I = rsub[sc]; if (I === -2) I = sfill(L, x, z, sc); if (I === -1) return b;
  for (let q = I + 1, qe = I + SP[I]; q <= qe; q++) {
    const i = SP[q], px = x - D[i], pz = z - D[i + 1], dx = D[i + 2], dz = D[i + 3], reach = D[i + 5]; let t = (px * dx + pz * dz) / D[i + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = px - dx * t, ez = pz - dz * t, o2 = ex * ex + ez * ez; if (o2 >= reach * reach) continue; const o = Math.sqrt(o2), flat = D[i + 10];
    const hc = D[i + 6] + D[i + 7] * t, kf = D[i + 8] + D[i + 9] * t, lim = XS * (o < flat ? o : flat) * kf, e = b - hc, f = hc + (e < -lim ? -lim : e > lim ? lim : e);
    let w = o <= flat ? 1 : 1 - (o - flat) / RAMP; w = w * w * (3 - 2 * w);
    if (w <= 0) continue;
    if (w > wmax) wmax = w;
    const core = D[i + 11], u = 1 - o / core, xo = o - core, on = u > 0 ? 1 + 12 * u * u : 1 / (1 + xo * xo); // 道の上では、その道の高さを重く（隣の低い道に引っ張られて、勾配が急に変わらないように）
    const wk = kf < 1 && xo < 3 ? w * (on + 8 * (1 - kf) * (xo <= 0 ? 1 : 1 - xo / 3)) : w * on; // たもとの道路の上では、すぐ横の低い道路に引っ張られないよう重く
    sw += wk; sf += wk * f;
    const wc = xo <= 0 ? 1 : xo < 6 ? 1 - xo / 6 : 0; if (wc > wf) wf = wc; // 地上の道の上では、橋の近くでも補正を消さない（下の bf。消すと、橋の盛り土を拾った標高のまま片側が持ち上がる）
  }
  if (sw <= 0) return b;
  const bf = Math.max(wf, bridgeFade(x, z));
  return bf > 0 ? b + bf * wmax * (sf / sw - b) : b;
}
const resetH = () => { rcell.fill(null); rsub.fill(-2); sn = 0; RS = null; HX.fill(NaN); }; // 格子にまとめた値を作り直す
// LEVEL の所：道と道の高さが混ざる境目の折れは、道ごとの縦断をならしても残るので、仕上がった路面に平面を当てた、なめらかな面（1m の格子）に置き換える。まわりへは半径の外側 4 割でつなぐ
function levelPatch([cx, cz, R, sg, , ps = Math.min(5, sg)]) {
  const A = [], E = R + 2.5 * ps, st = ps > 3 ? 1.5 : 1, S = rsegs.filter((s) => Math.min(s.ax, s.bx) < cx + E + 12 && Math.max(s.ax, s.bx) > cx - E - 12 && Math.min(s.az, s.bz) < cz + E + 12 && Math.max(s.az, s.bz) > cz - E - 12);
  for (let a = -E; a <= E; a += st) for (let b = -E; b <= E; b += st) { const x = cx + a, z = cz + b; let w = 0.02; for (const s of S) { const dx = s.bx - s.ax, dz = s.bz - s.az, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.core + 0.6) { w = 1; break; } } A.push([x, z, yokoH(x, z), w]); }
  const n = Math.ceil(R) * 2 + 4, x0 = cx - n / 2, z0 = cz - n / 2, G = new Float64Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) G[j * n + i] = planeAt(A, x0 + i, z0 + j, ps);
  const c3 = (p, q, r, s, t) => q + 0.5 * t * (r - p + t * (2 * p - 5 * q + 4 * r - s + t * (3 * (q - r) + s - p)));
  PATCH.push({ x: cx, z: cz, R, at: (x, z, y) => { const d = Math.hypot(x - cx, z - cz); if (d >= R) return y; const t = Math.min(1, (R - d) / (R * 0.4)), u = x - x0, v = z - z0, i = Math.floor(u), j = Math.floor(v), r = (k) => { const o = (j + k) * n + i; return c3(G[o - 1], G[o], G[o + 1], G[o + 2], u - i); }; return y + (c3(r(-1), r(0), r(1), r(2), v - j) - y) * t * t * (3 - 2 * t); } }); HX.fill(NaN);
}
if (!YOKO_GRADES.mm) { solveGrades(); resetH(); }
{ const G = YOKO_GRADES.mm; let k = 0; HP.forEach((P, r) => { const y = (GRADES[r].y = new Array(P.length)); P.forEach((q, i) => { const v = G[k++] / 1000; if (isBridge(q)) { q[4] += v; q[6] += v; y[i] = q[4]; } else y[i] = v; }); }); layRoads(true); resetH(); }
for (const c of LEVEL) levelPatch(c);
// 橋の路面が、橋のたもとで地面（となりの道から続く高さ）より低くなっている所：路面を地面まで上げ、RISE m でなめらかに元の高さへ（地面が路面の上に出て、車輪が沈んで見えた）
const RISE = 24; { const B = YK.roads.flatMap((R) => R.p.filter(isBridge)), low = B.map((q) => [q[0], q[1], q[4], yokoH(q[0], q[1]) + 0.02 - q[4]]).filter((e) => e[3] > 0), up = B.map((q) => { let m = 0; for (const [x, z, y, d] of low) { if (Math.abs(x - q[0]) > RISE || Math.abs(z - q[1]) > RISE || Math.abs(y - q[4]) > 1.5) continue; const t = Math.min(1, Math.hypot(x - q[0], z - q[1]) / RISE); m = Math.max(m, d * (1 - t * t * (3 - 2 * t))); } return m; }); B.forEach((q, i) => { q[4] += up[i]; q[6] += up[i]; }); }
for (const R of YK.roads) for (const q of R.p) if (!isBridge(q)) q[4] = yokoH(q[0], q[1]); // 地上の道の点の高さも、ならした路面にそろえる
const wetAt = (x, z) => { const i = Math.round((x - T.x0) / T.cell), j = Math.round((z - T.z0) / T.cell); return i >= 0 && j >= 0 && i < T.nx && j < T.nz && WET[j * T.nx + i] === 1; };
// 路面の高さ：跨線橋（持ち上げのある点）は橋の路面の高さ、それ以外は地面の格子
const roadY = (q, x, z) => (isBridge(q) ? q[4] : yokoH(x, z));

// 新山下の出入口（新環状の連絡路）。タウンで走れる範囲：出口は下の方、入口は上の方の途中まで（その先で新環状へ切り替え）
// 南横浜で使う坂は写し（TR）：首都高エリアの線・高さは変えない。切り替えの位置（入口 0.6・出口 0.55）より先は、同じ線・同じ高さ
const TR = Object.fromEntries(['SYO', 'SYI'].map((k) => { const C = SHINKAN[k]; return [k, { ...C, x: C.x.slice(), z: C.z.slice(), y: C.y.slice(), tx: C.tx.slice(), tz: C.tz.slice() }]; }));
// 出口を街から逆に上ると s0 の防護柵で止まる（新環状から降りて来る車は 0.55 でこの街に入るので、柵に当たらない）
export const YOKO_EXIT = { C: TR.SYO, s0: 0.5, switchAt: null };
export const YOKO_ENTRY = { C: TR.SYI, s1: 0.72, switchAt: 0.6 };
// 出入口の坂を街路からなめらかに分ける：車線の幅が重なっている間は街路と同じ高さ（路面は街路の地面そのもの）、離れてから坂になる。
// C.rise＝地面からの持ち上がり（0＝街路と同じ面）。街路の線・幅が変わっても、その場で計算し直す
const RGAP = 0.75, REDGE = 0.6; // 街路の縁〜坂の縁に要るすき間（擁壁）・街路の路肩
const streetGap = (() => {
  const S = []; for (const R of YK.roads) for (let i = 0; i < R.p.length - 1; i++) { const a = R.p[i], b = R.p[i + 1]; if (Math.min(a[0], b[0]) < -8200 && Math.max(a[0], b[0]) > -8650 && Math.min(a[1], b[1]) < 25900 && Math.max(a[1], b[1]) > 25450) S.push([a[0], a[1], b[0], b[1], Math.max(a[2], b[2]) + REDGE]); }
  for (const [x, z, r] of [...YK.junctions, ...(YK.pads || [])]) if (x > -8650 && x < -8200 && z > 25450 && z < 25900) S.push([x, z, x, z, r]);
  return (x, z) => { let m = 1e9; for (const [ax, az, bx, bz, w] of S) { const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)); m = Math.min(m, Math.hypot(x - ax - dx * u, z - az - dz * u) - w); } return m; };
})();
const ss = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
function settleRamp(C, end, away) {
  const n = C.n, I = Array.from({ length: n }, (_, k) => (end ? n - 1 - k : k)), D = I.map((i) => (end ? C.length - C.s[i] : C.s[i])), gap = (i) => streetGap(C.x[i], C.z[i]) - C.hw[i] - 0.4;
  if (away) { // 横へ動かす量 [始点からの距離, 横のずれ]。間は直線でつなぎ、12m の窓でならす
    const f = (s) => { let k = 1; while (k < away.length - 1 && away[k][0] < s) k++; const [a, u] = away[k - 1], [b, v] = away[k]; return u + (v - u) * Math.max(0, Math.min(1, (s - a) / (b - a))); };
    const X = C.x.slice(), Z = C.z.slice(); for (let i = 0; i < n; i++) { let o = 0, w = 0; for (let e = -12; e <= 12; e += 2) { const q = 1 - Math.abs(e) / 13; o += q * f(C.s[i] + e); w += q; } o /= w; C.x[i] = X[i] + C.tz[i] * o; C.z[i] = Z[i] - C.tx[i] * o; }
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), l = Math.hypot(C.x[b] - C.x[a], C.z[b] - C.z[a]) || 1; C.tx[i] = (C.x[b] - C.x[a]) / l; C.tz[i] = (C.z[b] - C.z[a]) / l; }
  }
  let j = 0; for (let k = 0; k < n && D[k] < 260; k++) { const i = I[k]; if (gap(i) < RGAP && C.y[i] - yokoH(C.x[i], C.z[i]) < 3) j = k; } // 街路と重なる最後の所
  C.rise = new Float64Array(n); C.join = D[j];
  I.forEach((i, k) => { const g = yokoH(C.x[i], C.z[i]), t = ss((D[k] - D[j]) / 60); C.rise[i] = Math.max(0, C.y[i] - g) * t; C.y[i] = g + C.rise[i]; });
}
// 入口の横のずれ：実測の街路（道路縁）の上に載っていたのを、実物の高架のある側（北東）へ約 3m。始まりは街路に合流したまま、切り替えの手前で元の線へ戻る
settleRamp(TR.SYI, false, [[8, 0], [47, -4.8], [71, -3.7], [96, -3.2], [120, -2.95], [144, -2.75], [168, -2.7], [192, -2.75], [216, -2.9], [240, -3.05], [252, -3.1], [306, 0]]); settleRamp(TR.SYO, true);
// 坂の路面：持ち上がりが小さい間（BLEND 未満）は街路の地面の傾きから坂の水平な面へ少しずつ移る（始まりに段を作らない）
const BLEND = 0.4, rampY = (y, rise, x, z) => { if (rise >= BLEND) return y; const g = yokoH(x, z); return g + (y - g) * (rise / BLEND); };
const SYO_SIGNS = [[520, [-3.7, 3.7]]]; // 進入禁止の標識 [坂の始めからの距離, 横へ（走れる範囲の端から約 0.9m 外）]
const rampRange = (R, a, b) => { const C = R.C, out = []; for (let i = 0; i < C.n; i++) if (C.s[i] >= a * C.length && C.s[i] <= b * C.length) out.push(i); return out; };
const RAMPS = [{ ...YOKO_EXIT, idx: rampRange(YOKO_EXIT, YOKO_EXIT.s0, 1) }, { ...YOKO_ENTRY, idx: rampRange(YOKO_ENTRY, 0, YOKO_ENTRY.s1) }];

// 立体交差のある所（跨線橋・出入口の連絡路の近く 40m）：そこだけ路面に高さを持たせ、高さの違う路面を壁判定で分ける
const MG = 20, multi = new Set();
{
  const mark = (x, z) => { const gx = Math.floor(x / MG), gz = Math.floor(z / MG); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) multi.add((gx + a) * 7919 + gz + b); };
  for (const R of YK.roads) for (const q of R.p) if (isBridge(q)) mark(q[0], q[1]);
  for (const R of RAMPS) for (const i of R.idx) if (R.C.rise[i] > 0) mark(R.C.x[i], R.C.z[i]);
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
  for (const [x, z, r] of YK.pads || []) if (!isMulti(x, z)) segs.push({ ax: x, az: z, bx: x, bz: z, hw: r, y: null, road: 'junction' }); // 隅切り（道路縁までの円）
  // 地上の街路の上（車線の内側）か：擁壁を置かない（街路が優先。連絡路は高さの違いで分かれる）
  const SG = 20, sg = new Map(); for (const s of segs) if (s.road === 'yoko') { const e = s.hw + 1; for (let gx = Math.floor((Math.min(s.ax, s.bx) - e) / SG); gx <= Math.floor((Math.max(s.ax, s.bx) + e) / SG); gx++) for (let gz = Math.floor((Math.min(s.az, s.bz) - e) / SG); gz <= Math.floor((Math.max(s.az, s.bz) + e) / SG); gz++) { const k = gx * 7919 + gz; (sg.get(k) || sg.set(k, []).get(k)).push(s); } }
  const onStreet = (x, z) => (sg.get(Math.floor(x / SG) * 7919 + Math.floor(z / SG)) || []).some((s) => { if (Math.abs(s.ax - x) > 40 || Math.abs(s.az - z) > 40) return false; const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)); return Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < s.hw + 0.5; });
  for (const R of RAMPS) {
    const C = R.C;
    for (let k = 0; k < R.idx.length - 1; k++) {
      const i = R.idx[k], j = R.idx[k + 1];
      segs.push({ ax: C.x[i], az: C.z[i], bx: C.x[j], bz: C.z[j], hw: Math.min(C.hw[i], C.hw[j]) + 0.4, y: (C.y[i] + C.y[j]) / 2, road: 'ramp' });
      // 擁壁（持ち上がりの始まりから 2m まで）：下の街路から連絡路へ入れないように、地面の高さの障害物
      const gi = yokoH(C.x[i], C.z[i]);
      if (Math.max(C.rise[i], C.rise[j]) > 0 && C.rise[i] < 2) for (const sd of [-1, 1]) { // 低い所（段差 2m 未満）だけ。それより高い所は高さの違いで分かれる（leveled）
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
      if (isBridge(a) || isBridge(b)) add(a[0], a[1], b[0], b[1], isBridge(a) ? a[4] : yokoH(a[0], a[1]), isBridge(b) ? b[4] : yokoH(b[0], b[1]), Math.max(a[2], b[2]) + 1.0), Object.assign(this.segs.at(-1), { ga: !isBridge(a), gb: !isBridge(b) }); // 地面側の端は地面の高さ（橋のたもとで段差を作らない）
    }
    for (const R of RAMPS) { const C = R.C; for (let k = 0; k < R.idx.length - 1; k++) { const i = R.idx[k], j = R.idx[k + 1]; add(C.x[i], C.z[i], C.x[j], C.z[j], C.y[i], C.y[j], Math.max(C.hw[i], C.hw[j]) + 0.75); Object.assign(this.segs.at(-1), { ramp: true, ra: C.rise[i], rb: C.rise[j] }); } }
    // 端の先を丸く延ばすのは、隣の区間との間のくさび形のすき間（折れ曲がりの外側）だけ：隣の区間の上まで延ばすと、
    // 坂の途中の高い路面が手前の低い路面へ丸くはみ出して段差になる（本牧橋の西のたもとで 0.4m）。ja・jb：端につながる隣の区間の、端へ向かう向き
    for (const s of this.segs) for (const [jk, x, z] of [['ja', s.ax, s.az], ['jb', s.bx, s.bz]]) {
      s[jk] = [];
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
        const dist = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t); let y = s.ya + (s.yb - s.ya) * t;
        over = Math.max(over, dist - s.hw);
        if (over > 0) { // すその低い所（地面との差 SKIRT_H 未満）の縁：段差にせず SKIRT m で地面へすり付ける（交差点の中で橋のすその縁を横切る所）
          if (s.ramp) continue; // 坂の横は擁壁（すり付けると、並んで走る街路の側が盛り上がる）
          if (u !== t && (u < 0 ? s.ja : s.jb).length && (u - t) * (u - t) * l2 > 1) continue; // 先に橋が続いている端の先：続きの区間に任せる
          if (over < SKIRT) { g ??= yokoH(x, z); const d = (y - g) * (s.ga === s.gb ? 1 : s.ga ? t * (2 - t) : 1 - t * t); if (d > 0 && d < SKIRT_H) sk = Math.max(sk, d * (1 - over / SKIRT)); }
          continue;
        }
        if (s.ga !== s.gb) { const q = s.ga ? t : 1 - t, k = q * (2 - q); g ??= yokoH(x, z); y = g + (y - g) * k; } // 橋のたもと：地面の横の傾きから橋の水平な面へ、区間 1 つ分で移る
        if (s.ramp) y = rampY(y, s.ra + (s.rb - s.ra) * t, x, z);
        if (y - ref > 0.8 || ref - y > 2) continue; // 車体より 0.8m 以上高い路面（横の連絡路・橋）は選ばない（車輪が持ち上げられて飛ばないよう）。下は 2m まで（着地）
        C.push(y, (1 - dist / s.hw) * Math.max(0.001, 1 - Math.abs(u - t) * Math.sqrt(l2))); // 端の先（1m まで）は重みを消していく（急に外れて折れないように）
        if (dist < bs) { bs = dist; best = y; }
      }
      if (best == null) return (g ?? yokoH(x, z)) + sk;
      // 折れ曲がり・道路の継ぎ目の所：いちばん近い区間だけだと、斜面で区間の切り替わりに段差ができるので、
      // 同じ高さの面（いちばん近い区間から 0.6m 以内）の区間を、中心からの近さの重みで滑らかに混ぜる
      let sw = 0, sy = 0;
      for (let i = 0; i < C.length; i += 2) if (Math.abs(C[i] - best) < 0.6) { const w = C[i + 1] * C[i + 1]; sw += w; sy += w * C[i]; }
      const v = sw > 1e-6 ? sy / sw : best; return sk > 0 ? Math.max(v, g + sk) : v; // 並んだ道（橋）のすそが重なる所：すそのほうが高ければすそに乗る（区間の端で段差にしない）
    }
    return yokoH(x, z);
  }
}
// 街の形の記録（data/city_shape.js）を作った時と、道・当たりの形・高さが同じかを見る番号
const shapeKey = (K) => { let h = GKEY; const f = (v) => { h = Math.imul(h ^ Math.round((v ?? -9) * 1000), 16777619); }; for (let i = 0; i < GPRE.d.length; i += 3) h = Math.imul(h ^ (GPRE.d.charCodeAt(i) * 65536 + GPRE.d.charCodeAt(i + 1) * 256 + GPRE.d.charCodeAt(i + 2)), 16777619);
  for (const s of [...K.corridor.segs, ...K.corridor.obs]) { f(s.ax); f(s.az); f(s.bx); f(s.bz); f(s.hw); f(s.y); } for (const d of K.discs) for (const v of d) f(v); for (const R of YK.roads) for (const q of R.p) for (const v of q) f(+v); for (const C of K.ramps) for (const q of C.P) for (const v of q) f(+v); return h >>> 0; };
// 路面を描く高さ：地面の道のうち、橋のすそのすり付け（YokoGround の sk）が地面を 5mm より持ち上げる 5m のます目だけは、車が乗る高さで描く
const toeH = (G) => {
  const M = new Set(), key = (a, b) => a * 65536 + b, at = (x, z) => { const g = yokoH(x, z), r = G.refY, l = G.lastSurf; G.refY = g; const h = G.h(x, z); G.refY = r; G.lastSurf = l; return h > g && h < g + SKIRT_H ? h : g; };
  for (const s of G.segs) { if (s.ramp || (s.ya - yokoH(s.ax, s.az) > SKIRT_H + 0.3 && s.yb - yokoH(s.bx, s.bz) > SKIRT_H + 0.3)) continue; const e = s.hw + SKIRT; for (let a = Math.floor((Math.min(s.ax, s.bx) - e) / 5); a <= (Math.max(s.ax, s.bx) + e) / 5; a++) for (let b = Math.floor((Math.min(s.az, s.bz) - e) / 5); b <= (Math.max(s.az, s.bz) + e) / 5; b++) if (!M.has(key(a, b))) for (let q = 0; q < 9; q++) { const x = (a + (q % 3) / 2) * 5, z = (b + Math.floor(q / 3) / 2) * 5; if (at(x, z) - yokoH(x, z) > 0.005) { M.add(key(a, b)); break; } } }
  return (x, z) => (M.has(key(Math.floor(x / 5), Math.floor(z / 5))) ? at(x, z) : yokoH(x, z));
};
// コースの点の高さを、車が乗る路面（ならした後）にそろえる：前の点から続けてたどる。データの高さと 1.5m 以上違う所は、別の高さの路面なのでそのまま
{
  const G = new YokoGround();
  for (const [k, C] of Object.entries(CIRCUITS)) if (/^yk_/.test(k)) { let y = C.y[0]; for (let i = 0; i < C.n; i++) { G.refY = y + 0.3; const v = G.h(C.x[i], C.z[i]); if (Math.abs(v - C.y[i]) < 1.5) y = C.y[i] = v; else y = C.y[i]; } }
}

// マップ表示用の線：街の道路と、範囲内の新環状
export function yokohamaMapLines() {
  const L = YK.roads.map((R) => R.p.map((q) => [q[0], q[1]]));
  const [X0, Z0, X1, Z1] = YK.box;
  for (const C of [SHINKAN.CW, SHINKAN.CCW, TR.SYO, TR.SYI]) {
    let cur = [];
    for (let i = 0; i < C.n; i += 4) { const inb = C.x[i] > X0 - 300 && C.x[i] < X1 + 300 && C.z[i] > Z0 - 300 && C.z[i] < Z1 + 300; if (inb) cur.push([C.x[i], C.z[i]]); else if (cur.length) { L.push(cur); cur = []; } }
    if (cur.length) L.push(cur);
  }
  return L;
}
// 首都高の出入口の連絡路で、街路と同じ高さの所（地面から 0.3m 未満）。街路と同じ舗装で描く
const rampFlat = (C, i) => C.rise[i] < BLEND;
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
  // 縦の面（折れ目で面どうしの端が合う。橋の高欄・擁壁）
  mwall(P, off, y0, y1, skip = null) { // UV は 6m で 1（横は道のり、縦は上端から下へ）
    let s = 0; const N = P.length, at = (i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = off(i); return [P[i][0] - ((b[1] - a[1]) / l) * o, P[i][1] + ((b[0] - a[0]) / l) * o]; };
    for (let i = 0; i < N - 1; i++) {
      const [ax, az] = at(i), [bx, bz] = at(i + 1), l = Math.hypot(bx - ax, bz - az), s0 = s; s += l; if (skip && (skip(i) || skip(i + 1))) continue; const v = this.pos.length / 3;
      this.pos.push(ax, y0(i), az, bx, y0(i + 1), bz, bx, y1(i + 1), bz, ax, y1(i), az); this.uv.push(s0 / 6, (y0(i) - y1(i)) / 6, s / 6, (y0(i + 1) - y1(i + 1)) / 6, s / 6, 0, s0 / 6, 0); this.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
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

// 長くつながった大きな形（高架）を 1.2km の区画に分け、視野の外と遠い所を描かないようにする
function tiles(C, mesh, far, sz = 1200, floor = false) { // floor：路面（車道の上に出た面を消す仕上げから外す）
  const G = mesh.geometry, I = G.index.array, P = G.attributes.position.array, T = new Map();
  for (let i = 0; i < I.length; i += 3) { const k = Math.floor(P[I[i] * 3] / sz) * 4096 + Math.floor(P[I[i] * 3 + 2] / sz); (T.get(k) || T.set(k, []).get(k)).push(I[i], I[i + 1], I[i + 2]); }
  for (const L of T.values()) {
    const m = new Map(), J = new Uint32Array(L.length), src = []; L.forEach((v, i) => { let q = m.get(v); if (q == null) { m.set(v, (q = src.length)); src.push(v); } J[i] = q; });
    const g = new THREE.BufferGeometry(); for (const [n, A] of Object.entries(G.attributes)) { const w = A.itemSize, a = new A.array.constructor(src.length * w); src.forEach((v, i) => { for (let c = 0; c < w; c++) a[i * w + c] = A.array[v * w + c]; }); g.setAttribute(n, new THREE.BufferAttribute(a, w, A.normalized)); }
    g.setIndex(new THREE.BufferAttribute(src.length < 65536 ? new Uint16Array(J) : J, 1)); const o = new THREE.Mesh(g, mesh.material); o.userData.floor = floor; C.add(o, far);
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
      scene: S, area: 'yokohama', roads: YK.roads, box: YK.box, gnd: yokoH, road: toeH(this.ground), lifted: isBridge, corridor: this.corridor, wet: wetAt, skipRoad: (R) => R.pm, medians: YK.medians, discs: this.junctionDiscs(), glowDir: [-0.7, 0, -0.7],
      seaNear: (x, z) => { for (const d of [30, 75, 130]) for (let k = 0; k < 8; k++) if (wetAt(x + Math.cos(k * 0.785) * d, z + Math.sin(k * 0.785) * d)) return true; return false; },
    });
    K.red = (x, y, z) => this.blink.push(this.redLight(x, y, z));
    K.shopStyle = (x, z) => (districtOf('yokohama', x, z).id === 'noge' ? 'noge' : null);
    K.onLot = (p, rot, n, q) => this.lotSign(p, rot, n, q);
    S.add(new THREE.HemisphereLight(0xb2b4be, 0x5a5248, 2.1));
    const moon = new THREE.DirectionalLight(0xc4ccdf, 0.42); moon.position.set(-300, 500, -200); S.add(moon);
    K.C.kinds.leaf.far = K.C.kinds.leafF.near = 70; K.C.kinds.leafF.far = 850; K.C.kinds.tree.far = 365; K.C.kinds.prop.far = 395; K.C.kinds.two.far = 340; K.C.kinds.walk.far = 520; K.C.kinds.pool.far = 520; K.C.kinds.glow.far = 900; // 木と建物が多い街なので、細かい木は少し近くまで
    K.surf = (x, z, y) => { const G = this.ground, r = G.refY, l = G.lastSurf; G.refY = y; const h = G.h(x, z); G.refY = r; G.lastSurf = l; return h; }; // 車輪が乗る路面の高さ（路面すれすれの物の切り取り・護岸の上端）
    K.stream = !globalThis.__noStream; // 仕上げは近い区画から、残りは走りながら（cityDetail.js の pump）
    const R = (this.real = new RealCity(K, REAL)); R.water(COAST); initPlaza(); R.paint([-10085.2,24095.7,-10026.8,24112.7,-9990.5,24285.5,-9949.2,24428.9,-10018.9,24428.9,-9990.5,24374.5,-9990.5,24294.0,-10005.8,24260.0,-10041.5,24247.5,-10058.5,24211.8,-10073.8,24146.7,-10099.3,24125.1], 'tiles', 'asphalt'); for (const p of [[-10208.8,24287.0,-10065.0,24256.2,-10060.0,24267.5,-10054.5,24287.5,-10128.8,24304.5,-10127.5,24325.0,-10122.0,24349.5,-10188.8,24363.8,-10202.0,24350.0,-10210.0,24310.0], [-10037.5,24250.0,-10005.0,24258.8,-10001.2,24290.0,-10032.5,24297.5]]) R.paint(p, 'pale', 'asphalt'); /* 倉庫2棟の間と東の広場：薄い桃色の舗装（写真） */ for (const a of REAL.areas) if (a.k === 'pool') R.paint(a.p, 'pool'); R.shade(); for (const a of R.areas) if (a.k === 'parking') for (const k of ['grass', 'trees']) R.paint(a.p, 'asphalt', k); /* 地図の駐車場の中で緑に写る所は、枝の下の舗装 */ { const t = performance.now(); R.roadsideGrass(K.net.links, EDGE); R.stats.grassMs = performance.now() - t; } R.groundMaterial(YOKO_PARKS, COAST);
    { // 日本大通り・山下公園通りの並木は銀杏（木の位置と本数はデータのまま、形だけ）。臨港線プロムナードの真上に出る木は置かない
      const seg = []; for (const r of YK.roads) if (r.n === '日本大通り' || r.n === '山下公園通り') for (let i = 0; i < r.p.length - 1; i++) seg.push([...r.p[i].slice(0, 2), ...r.p[i + 1].slice(0, 2)]);
      const box = (Q, m) => [Math.min(...Q.map((q) => Math.min(q[0], q[2]))) - m, Math.max(...Q.map((q) => Math.max(q[0], q[2]))) + m, Math.min(...Q.map((q) => Math.min(q[1], q[3]))) - m, Math.max(...Q.map((q) => Math.max(q[1], q[3]))) + m], near = (Q, m) => { const b = box(Q, m); return (x, z) => x > b[0] && x < b[1] && z > b[2] && z < b[3] && Q.some(([ax, az, bx, bz]) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * t - x, az + dz * t - z) < m; }); };
      R.ginkgo = near(seg, 17); const L = YOKO_PARKS.prom.line; R.noTree = near(L.slice(1).map((p, i) => [...L[i], ...p]), YOKO_PARKS.prom.w / 2 + 0.6);
    } // 実在のデータ（data/yokohama_real.js）
    K.ramps = [TR.SYI, TR.SYO].map((C) => { const P = []; for (let i = 0; i < C.n; i++) if (rampFlat(C, i)) P.push([C.x[i], C.z[i], C.hw[i], 0, C.y[i], 0, 0]); return { P, end: C === TR.SYO }; });
    { const M = new Set(); for (const [k, C] of Object.entries(CIRCUITS)) if (/^yk_/.test(k)) for (let i = 0; i < C.n; i += 2) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) M.add((Math.floor(C.x[i] / 16) + a) * 65536 + Math.floor(C.z[i] / 16) + b); K.onCourse = (x, z) => M.has(Math.floor(x / 16) * 65536 + Math.floor(z / 16)); } // コースのまわり：路面を細かく（3cm 以内）描く。ほかの道は 5cm 以内
    const key = shapeKey(K), REC = globalThis.__YK_TAPE, tape = REC ? new Tape() : SHAPE.key === key && !globalThis.__YK_NOTAPE ? new Tape(SHAPE.d) : null; K.tape = tape; K.wallBits = !REC && SHAPE.key === key && SHAPE.bits ? new Set(SHAPE.bits) : null; // 計算済みの答え（道のデータ・当たりの形が作った時と同じ時だけ）
    K.surfaces(); K.tape = this.tape = K.tapeBad ? null : tape; K.junctions();
    K.markRails(YK.rails);
    this.buildRoads();
    this.buildTerrain(); // 描いた路面の下へ収めるので、路面の後
    K.paint(); if (REC) globalThis.__YK_TAPE = { key, d: tape.text() }; this.shapeFrom = this.tape && !this.tape.bad && !REC ? 'data' : 'solve'; this.tape = K.tape = null; K.gndR = K.gnd; K.gnd = K.fastGround(yokoH, 16); K.signals(); // ここから先の置く物は、地面の高さで
    this.buildBuildings();
    this.buildStreets();
    K.greenWedge(-11109.5, 24798, -11100, 24810.5); // 大岡川の橋の合流の三角（写真では植え込みのある地面）
    K.greenIsland(-9149.5, 25354.4, 6.6, [[-9146.95, 25354.6, 7.4]], [[-9153.6, 25353.4], [-9151.2, 25354.6], [-9149, 25353.4]]); // 山下の交差点の島（形は道のデータ、緑は航空写真、木は実測の 1 本。実物は高さ 10m で枝が道の上へ張り出すので、小さめの形で）
    K.medianHedge(); K.lights(); this.buildPlaza(); R.trees(topH); K.utility(); R.street((x, z) => topH(x, z) + 0.02, vending); R.parking((x, z) => yokoH(x, z) + 0.02);
    K.tick('landmarks');
    this.buildExpressway();
    this.buildPiers();
    this.buildLandmarks();
    this.buildLagoonTower();
    this.buildMinatoMirai();
    this.buildWaterfront();
    this.buildDeckWalk(); this.buildTowers();
    { // 航空障害灯（80 灯ほど）を 1 回の描画にまとめる
      const L = this.blink.filter((m) => m.parent === S && m.isMesh); if (L.length > 1) { const I = new THREE.InstancedMesh(L[0].geometry, L[0].material, L.length); L.forEach((m, i) => { m.updateMatrix(); I.setMatrixAt(i, m.matrix); S.remove(m); }); I.frustumCulled = false; S.add(I); this.blink = [...this.blink.filter((m) => !L.includes(m)), I]; }
    }
    K.finish(); this.stars = K.dome; this.lightCount = K.lampN; this.buildMs = K.time;
  }
  // 駐車車両の表示（コースを選んだとき＝バトル・TIME ATTACK は隠す）
  get parkedVisible() { return this.kit.parked; }
  set parkedVisible(v) { this.kit.parked = !!v; }
  // 交差点の円（汽車道どうしのつなぎ目は除く）。橋の近くは橋の高さで平らに
  junctionDiscs() {
    const grid = (A) => { const G = new Map(); for (const q of A) { const k = Math.floor(q[0] / 90) * 65536 + Math.floor(q[1] / 90); (G.get(k) || G.set(k, []).get(k)).push(q); } return (x, z, f) => { const i = Math.floor(x / 90), j = Math.floor(z / 90); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) { const L = G.get(a * 65536 + b); if (L && L.some(f)) return true; } return false; }; }; // 90m のます目で近くの点だけ調べる
    const pm = YK.roads.filter((R) => R.pm).flatMap((R) => R.p.flatMap((a, i) => { const b = R.p[i + 1], n = b ? Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4) : 1, o = []; for (let k = 0; k < n; k++) o.push(k ? [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n] : a); return o; })), RS = grid(YK.roads.flatMap((R) => (R.pm ? [] : R.p.slice(0, -1).map((a, i) => [a[0], a[1], a, R.p[i + 1]])))), on = (x, z) => RS(x, z, ([, , a, b]) => { if (Math.abs(a[0] - x) > 90 || Math.abs(a[1] - z) > 90) return false; const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < Math.max(a[2], b[2]) + 1; }), /* 汽車道の途中の継ぎ目（普通の道の上に無い円）は、舗装の円を描かない（床は1本の帯） */ bq = grid(YK.roads.flatMap((R) => R.p.filter(isBridge))), pg = grid(pm), near = (A, x, z, r) => A(x, z, (q) => Math.abs(q[0] - x) < r && Math.hypot(q[0] - x, q[1] - z) < r);
    return [...YK.junctions, ...(YK.pads || []).filter(([x, z]) => !isMulti(x, z))].filter(([x, z, r]) => !(near(pg, x, z, r + 1) && !on(x, z))).map(([x, z, r, y]) => [x, z, r, near(bq, x, z, r + 3) ? y : null]);
  }
  lotSign() {}

  // ---- 地形（10m 格子）。区画に分け、地区ごとに落ち着いた色（路面より明るい土・コンクリート、丘は草地）----
  buildTerrain() {
    this.kit.tick('terrain');
    const PG = 10, pset = new Set();
    for (const R of YK.roads) if (R.pm) for (const q of R.p) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) pset.add((Math.floor(q[0] / PG) + a) * 7919 + Math.floor(q[1] / PG) + b);
    const nearProm = (x, z) => pset.has(Math.floor(x / PG) * 7919 + Math.floor(z / PG));
    const nx = T.nx, nz = T.nz, Y = new Float32Array(nx * nz), shore = new Uint8Array(nx * nz), W2 = (k) => WET[k] && !shore[k];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, h = G[k], x = T.x0 + i * T.cell, z = T.z0 + j * T.cell; if (WET[k]) { Y[k] = -5; if (this.real.sea) for (const d of [1, -1, nx, -nx, nx + 1, nx - 1, 1 - nx, -nx - 1, 2, -2, 2 * nx, -2 * nx]) if (k + d >= 0 && k + d < G.length && !WET[k + d]) { Y[k] = Math.max(Y[k], G[k + d] - 0.12); } if (Y[k] > -5) shore[k] = 1; continue; } // 岸のとなりは陸の高さのまま延ばし、正確な岸の線（2m 格子）で切る
      const hy = yokoH(x, z); // 道路の近くは横断の傾きを抑えた高さ（yokoH）
      Y[k] = nearProm(x, z) ? hy - 0.9 : hy - (Math.abs(hy - h) > 0.05 ? 0.3 : 0.12); // 切土・盛土の所は格子の面が路面の上に出ないよう少し下げる。汽車道の下は地面を下げる
    }
    const COL = { port: [0.62, 0.60, 0.56], office: [0.56, 0.55, 0.54], waterfront: [0.54, 0.54, 0.51], china: [0.46, 0.45, 0.43], shopping: [0.51, 0.50, 0.47], historic: [0.53, 0.52, 0.50], residential: [0.51, 0.49, 0.44], hill: [0.45, 0.46, 0.36] };
    const B = 32, C = this.kit.C, floor = () => { const pts = [], GR = new YokoGround(); for (const R of YK.roads) if (R.pm) for (let i = 0; i < R.p.length - 1; i++) { const a = R.p[i], b = R.p[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; for (let t = 0; t < l; t += 1.5) for (let o = -1; o <= 1; o += 0.25) { const u = t / l, w = (a[2] + EDGE) * o, x = a[0] + (b[0] - a[0]) * u - ((b[1] - a[1]) / l) * w, z = a[1] + (b[1] - a[1]) * u + ((b[0] - a[0]) / l) * w; GR.refY = a[4] + (b[4] - a[4]) * u; pts.push(x, z, GR.h(x, z) + 0.02); } } return pts; }; // 汽車道の床
    const fit = (tp) => fitGround(Y, nx, nz, T.x0, T.z0, T.cell, tp && !tp.w ? [] : [...C.map].filter((g) => g.kind === 'road'), tp && !tp.w ? [] : floor(), 0.06, tp); let FIT; try { FIT = fit(this.tape); } catch (e) { console.warn('地面の形の記録が使えないので計算し直す', e.message); this.tape = this.kit.tape = null; FIT = fit(null); } this.groundFit = FIT;
    const fine = (g, i, j, H) => { const n = SUB + 1, s = T.cell / SUB, f = 230 * (0.9 + 0.2 * hash(i, j)); g.need(n * n, SUB * SUB * 6); g.r = g.g = g.b = f; const k0 = g.n; for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const h = (p, q) => H[Math.max(0, Math.min(SUB, q)) * n + Math.max(0, Math.min(SUB, p))], X = (h(a - 1, b) - h(a + 1, b)) / (s * (a % SUB ? 2 : 1)), Z = (h(a, b - 1) - h(a, b + 1)) / (s * (b % SUB ? 2 : 1)), l = Math.hypot(X, 1, Z), x = T.x0 + i * T.cell + a * s, z = T.z0 + j * T.cell + b * s; g.v(x, H[b * n + a], z, X / l, 1 / l, Z / l, x / 13, z / 13); } for (let b = 0; b < SUB; b++) for (let a = 0; a < SUB; a++) { const k = k0 + b * n + a; g.i3(k, k + n, k + 1); g.i3(k + 1, k + n, k + n + 1); } };
    for (let bj = 0; bj < nz - 1; bj += B) for (let bi = 0; bi < nx - 1; bi += B) {
      const w = Math.min(B, nx - 1 - bi), h = Math.min(B, nz - 1 - bj), st = COL[this.kit.style(T.x0 + (bi + w / 2) * T.cell, T.z0 + (bj + h / 2) * T.cell)] || COL.residential, map = new Int32Array((w + 1) * (h + 1)).fill(-1), g = C.at('terr', T.x0 + bi * 1e4, bj * 1e4);
      const V = (i, j) => { const q = j * (w + 1) + i; if (map[q] >= 0) return map[q]; const I2 = bi + i, J = bj + j, k = J * nx + I2, x = T.x0 + I2 * T.cell, z = T.z0 + J * T.cell, c = COL[this.kit.style(x, z)] || st; g.need(1, 6); const t = Math.max(0, Math.min(1, (G[k] - 9) / 14)), f = 0.9 + 0.2 * hash(I2, J), nr = this.kit.look(x, z) & 2 ? 0.8 : 1;
        const X = (Y[k - (I2 > 0 ? 1 : 0)] - Y[k + (I2 < nx - 1 ? 1 : 0)]) / 20, Z = (Y[k - (J > 0 ? nx : 0)] - Y[k + (J < nz - 1 ? nx : 0)]) / 20, l = Math.hypot(X, 1, Z); g.r = g.g = g.b = 230 * f; void c; void t; void nr; return (map[q] = g.v(x, Y[k], z, WET[k] ? 0 : X / l, 1 / l, WET[k] ? 0 : Z / l, x / 13, z / 13)); };
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (bj + j) * nx + bi + i; if (W2(k) && W2(k + 1) && W2(k + nx) && W2(k + nx + 1)) continue; const H = FIT.get(k); if (H) { fine(g, bi + i, bj + j, H); continue; } const a = V(i, j), b = V(i + 1, j), d = V(i, j + 1), e = V(i + 1, j + 1); g.need(0, 6); g.i3(a, d, b); g.i3(b, d, e); }
    }
  }

  // ---- 道路：車道（地面に沿う）・区画線・歩道・縁石・ガードレール、跨線橋の桁・高欄・橋脚、中央分離帯 ----
  buildRoads() { // 路面・縁石・歩道・柵・区画線は CityKit。ここは橋（桁・高欄・欄干・橋脚）・中央分離帯・鉄道
    this.kit.tick('bridges');
    const bridge = new DMerge(), rail = new DMerge(), parapet = new DMerge(), bank = new DMerge(), fence = new Merge(), walkD = new DMerge(), prom = [];
    for (const R of YK.roads) {
      if (R.pm) { prom.push(R); continue; } // 汽車道は別に（タイル敷きの遊歩道）
      const P = R.p, N = P.length, HW = (i) => P[i][2];
      // 運河・川に架かる地上の橋：歩道の外にコンクリートの欄干（上に黒い鉄柵）、路面の下に桁、長い橋は中ほどに橋脚
      if (R.wb && P.some((q) => wetAt(q[0], q[1]))) {
        // 車道が地面より上がっている橋（国際橋など）は、上がった車道の高さで作る。歩道の無い側は、下の高欄だけ（対面通行の広い橋は、写真のとおり両側に歩道）。並んだ橋の間は水面のまま
        const Yg = (i) => (isBridge(P[i]) ? Math.max(P[i][4], yokoH(P[i][0], P[i][1])) : yokoH(P[i][0], P[i][1])), inn = (i) => HW(i) + EDGE, wide = HW(N >> 1) > 6 && P.some((q) => q[5]) && P.some(isBridge), walk = (i, sd) => (wide || P[i][5] & (sd < 0 ? 1 : 2) ? Math.max(1.2, Math.min(5, P[i][3])) : 0.3), lift = P.some((q, i) => isBridge(q) && Yg(i) - yokoH(q[0], q[1]) > 0.3), M = N >> 1;
        for (const sd of [-1, 1]) {
          if (lift && walk(M, sd) < 1) continue; const outer = (i) => inn(i) + walk(i, sd), half = (i) => walk(i, sd) / 2 + 0.15, off = (i) => sd * (inn(i) + half(i));
          // 外側 2m の内に別の車道がある所（合流の細い三角）には、欄干を立てない
          const shut = P.map((q, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = sd * (outer(i) + 2), c = this.corridor; c.levelY = Yg(i); return walk(i, sd) < 1 && c.query(q[0] - ((b[1] - a[1]) / l) * o, q[1] + ((b[0] - a[0]) / l) * o).d < 1; }), runs = []; for (let i = 0; i < N; i++) if (!shut[i]) { if (!i || shut[i - 1]) runs.push([]); runs.at(-1).push(i); }
          for (const o of [0, 0.3]) parapet.mwall(P, (i) => sd * (outer(i) + o), (i) => Yg(i) - 1.4, (i) => Yg(i) + 0.95, (i) => shut[i]);
          for (const I of runs) { if (I.length < 2) continue; const F = (v) => (k) => v(I[k]), D = I.map((i) => P[i]); parapet.ribbon(D, 0.15, F((i) => Yg(i) + 0.95), { off: F((i) => sd * (outer(i) + 0.15)) }); fence.wall(D, F((i) => sd * (outer(i) + 0.15)), F((i) => Yg(i) + 0.95), F((i) => Yg(i) + 1.25)); }
          if (shut.some(Boolean)) (this.shutN = this.shutN || []).push([R.n, shut.filter(Boolean).length, N]);
          bridge.ribbon(P, half, (i) => Yg(i) - 1.4, { off }); if (!lift) continue;
          const Q = [], W = []; for (let i = 0; i < N; i++) { const a = P[i], b = P[i + 1], m = b ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]))) : 1, f = (v, k) => v(i) + (b ? (v(i + 1) - v(i)) * k : 0); for (let j = 0; j < m; j++) { const k = j / m; Q.push(b ? [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] : [a[0], a[1]]); W.push([f(half, k) - 0.05, f(off, k), f(Yg, k)]); } } // 歩道の床（1m ごと。たもとで交わる道の車道にかかる所は張らない）
          const over = (i) => { const a = Q[Math.max(0, i - 1)], b = Q[Math.min(Q.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, [h, c, y] = W[i]; this.corridor.levelY = y; for (const o of [0.5 - h, 0, h / 2, h]) { const d = c + sd * o; if (this.corridor.query(Q[i][0] - ((b[1] - a[1]) / l) * d, Q[i][1] + ((b[0] - a[0]) / l) * d).d < 0.25) return true; } return false; };
          walkD.dribbon(Q, (i) => W[i][0], (i, x, z) => Math.max(W[i][2] + 0.14, yokoH(x, z) + 0.05), { off: (i) => W[i][1], skip: over });
        }
        if (!lift) bridge.ribbon(P, inn, (i) => Yg(i) - 1.4); const outer = (i) => inn(i) + Math.min(walk(i, -1), walk(i, 1));
        let L = 0; for (let i = 0; i < N - 1; i++) L += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
        if (L > 40) { const i = Math.floor(N / 2), a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)]; bridge.box(P[i][0], -3, P[i][1], 2 * outer(i), Yg(i) - 1.4 + 3, 1.4, Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.PI / 2); }
      }
      // 跨線橋：高欄と桁・擁壁、橋脚
      if (P.some(isBridge)) {
        const Yb = (i) => P[i][4], gnd = (i) => yokoH(P[i][0], P[i][1]), outer = (i) => HW(i) + EDGE, under = (i) => (Yb(i) - gnd(i) > 4 ? Yb(i) - 1.3 : Math.min(gnd(i) - 0.15, Yb(i) - 0.2) - (isBridge(P[i]) ? 0 : 0.6)); // 盛り土の区間（橋でない点）は、横の傾きで路面の上に出ないよう深く
        const fill = (i) => !isBridge(P[i]) && !(i && isBridge(P[i - 1])) && !(i < N - 1 && isBridge(P[i + 1]));  // under：桁の下の面・擁壁の足元（路面より必ず下）
        for (const sd of [-1, 1]) {
          const cut = P.map((q, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(N - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = sd * (outer(i) + 0.15), c = this.corridor; c.levelY = Yb(i); return c.query(q[0] - ((b[1] - a[1]) / l) * o, q[1] + ((b[0] - a[0]) / l) * o).d < 0; }), S = P.reduce((s, q, i) => (s.push(i ? s[i - 1] + Math.hypot(q[0] - P[i - 1][0], q[1] - P[i - 1][1]) : 0), s), []);
          const low = Math.max(...P.map((q) => q[6]));
          for (let i = 0; i < N; ) { if (cut[i]) { i++; continue; } let j = i; while (j + 1 < N && !cut[j + 1]) j++; if (low < 0.5 || ((i > 0 || j < N - 1 || low < 0.6) && S[j] - S[i] < 10)) for (let k = i; k <= j; k++) cut[k] = true; i = j + 1; } // 間に残った短い切れ端（10m 未満）と、地面とほぼ同じ高さ（0.5m 未満）の道にも立てない
          const open = (i) => cut[i] || fill(i); // ほかの車道の上（合流・交差点の中）には高欄・擁壁を立てない
          rail.mwall(P, (i) => sd * (outer(i) + 0.1), Yb, (i) => Yb(i) + (isBridge(P[i]) ? 1.1 : 0), open);
          bank.mwall(P, (i) => sd * (outer(i) + 0.15), under, Yb, open);
        }
        bridge.ribbon(P, (i) => outer(i) + 0.15, under);
        let acc = 0;
        for (let i = 0; i < N - 1; i++) {
          acc += Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
          if (Yb(i) - gnd(i) > 4 && Math.floor(acc / 24) !== Math.floor((acc - 3) / 24)) bridge.box(P[i][0], gnd(i), P[i][1], 1.6, Yb(i) - 1.3 - gnd(i), 1.6, Math.atan2(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]));
        }
      }
    }
    const S = this.scene;
    S.add(bridge.mesh(new THREE.MeshLambertMaterial({ color: 0x888680 })));
    // 高欄・欄干・擁壁：打ちっぱなしのコンクリート（笠木、2m ごとの目地、型枠の穴、雨だれのしみ）。1 枚 = 6m 四方、上の辺が壁の上端
    const conc = canvasTex(512, 512, (g, w, h) => { const q = rng(77), m = w / 6; g.fillStyle = '#b1afaa'; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 420; k++) { const v = 150 + q() * 50; g.fillStyle = `rgba(${v},${v - 2},${v - 7},0.14)`; g.fillRect(q() * w, q() * h, 12 + q() * 68, 6 + q() * 28); }
      for (let k = 0; k < 46; k++) { const x = q() * w, l = m * (0.25 + q() * 1.5), a = 0.05 + q() * 0.13; for (let j = 0; j < 6; j++) { g.fillStyle = `rgba(52,48,42,${a * (1 - j / 6)})`; g.fillRect(x, 10 + (l * j) / 6, 2 + q() * 7, l / 6 + 1); } }
      g.fillStyle = 'rgba(48,45,40,0.6)'; for (let k = 0; k < 3; k++) g.fillRect(k * 2 * m, 10, 3, h); for (let y = 1.25 * m; y < h - 4; y += 1.6 * m) { g.fillStyle = 'rgba(48,45,40,0.35)'; g.fillRect(0, y, w, 2); }
      g.fillStyle = 'rgba(40,38,34,0.55)'; for (let k = 0; k < 6; k++) for (let y = 0.62 * m; y < h; y += 0.8 * m) g.fillRect((k + 0.5) * m, y, 5, 5);
      g.fillStyle = '#c9c7c0'; g.fillRect(0, 0, w, 10); g.fillStyle = 'rgba(40,38,34,0.5)'; g.fillRect(0, 10, w, 3); });
    S.add(rail.mesh(new THREE.MeshLambertMaterial({ map: conc, color: 0xd6d4ce, emissive: 0x171613 })));
    S.add(bank.mesh(new THREE.MeshLambertMaterial({ map: conc, color: 0xb6b4ae, emissive: 0x100f0d })));
    for (let i = 0; i < walkD.pos.length / 3; i++) { walkD.uv[i * 2] = walkD.pos[i * 3] * 0.5; walkD.uv[i * 2 + 1] = walkD.pos[i * 3 + 2] * 0.5; } S.add(walkD.mesh(new THREE.MeshLambertMaterial({ map: this.kit.mat.walk.map, color: 0xd0ccc2 })));
    S.add(parapet.mesh(new THREE.MeshLambertMaterial({ map: conc, color: 0xe2e0da, emissive: 0x1c1b18 })));
    { const ft = canvasTex(64, 16, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#141416'; g.fillRect(0, 0, w, 3); for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 2, h); }, false); ft.wrapS = THREE.RepeatWrapping; S.add(fence.mesh(new THREE.MeshLambertMaterial({ map: ft, transparent: true, alphaTest: 0.5 }))); }
    // 鉄道：根岸線（桜木町〜石川町。丘の下はトンネル）は高架、本牧の貨物線などは地上と踏切（render/cityRail.js）
    this.crossings = buildRails(this.kit, YK.rails, { up: (R) => R[0][1] < 26300 && R[0][0] < -9900, top: 10.2 });
    this.buildPromenade(prom);
  }

  // ---- 汽車道（運河の上の遊歩道）：石の平板のタイル敷き・両端と中央の赤レンガの帯・中央に埋め込んだ線路、
  // 水際の黒い車止め（ボラード）と鎖、陸側の植え込み、レトロな街灯、白いトラス橋（3か所）----
  buildPromenade(list) {
    if (!list.length) return;
    const S = this.scene, pave = new DMerge(), stone = new Merge(), chain = new Merge(), hedge = new Merge(), steel = new Merge(), deck = new Merge();
    const bollards = [], lamps = [], shrubs = [];
    const c = this.corridor, W = 2 * (list[0].p[0][2] + EDGE);
    { // 床：データの切れ目（橋の端など）で途切れないように 1 本につなぎ、横 6 等分で車の乗る高さに沿わせる。ほかの道と重なる所では、その道の舗装が上に見える（床は少し下）
      const L = list.map((R) => R.p.slice()), D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), go = (A, B) => { const a = A.at(-2), b = A.at(-1), l = D(a, b) || 1; let k = 0; while (k < B.length - 1 && ((B[k][0] - b[0]) * (b[0] - a[0]) + (B[k][1] - b[1]) * (b[1] - a[1])) / l < 1.2) k++; return A.concat(B.slice(k)); }; // 戻る点は除いてつなぐ
      const G = new YokoGround(), M = 6;
      while (L.length) {
        let P = L.pop(), more = true; while (more) { more = false; for (let k = 0; k < L.length; k++) { const Q = L[k], q = Q.slice().reverse(); if (D(P.at(-1), Q[0]) < 3) P = go(P, Q); else if (D(P.at(-1), q[0]) < 3) P = go(P, q); else if (D(P[0], Q[0]) < 3) P = go(P.slice().reverse(), Q); else if (D(P[0], q[0]) < 3) P = go(P.slice().reverse(), q); else continue; L.splice(k, 1); more = true; break; } }
        let s = 0; const v0 = pave.pos.length / 3; for (let i = 0; i < P.length; i++) { const p = P[i], a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = D(a, b) || 1, X = -(b[1] - a[1]) / l, Z = (b[0] - a[0]) / l; if (i) s += D(p, P[i - 1]); G.refY = p[4]; for (let c = 0; c <= M; c++) { const o = ((c / M) * 2 - 1) * (p[2] + EDGE), x = p[0] + X * o, z = p[1] + Z * o; pave.pos.push(x, G.h(x, z) + 0.015, z); pave.uv.push(c / M, s / W); } if (i) for (let c = 0; c < M; c++) { const k = v0 + i * (M + 1) + c, j = k - M - 1; pave.idx.push(j, j + 1, k, j + 1, k + 1, k); } }
      }
    }
    let lampAcc = 0, lampSide = 1;
    for (const R of list) {
      const P = R.p, N = P.length, HW = (i) => P[i][2] + EDGE, Y = (i, x, z) => yokoH(x, z);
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
      for (let y = 0; y < h; y += slab) for (let x = 0; x < w; x += slab) { const v = 142 + r() * 26; g.fillStyle = `rgb(${v},${v - 14},${v - 24})`; /* 航空写真の色：桃色がかった薄茶 */ g.fillRect(x + 1, y + 1, slab - 2, slab - 2); }
      const brick = (x0, x1) => { g.fillStyle = '#5a2a20'; g.fillRect(x0, 0, x1 - x0, h); for (let y = 0; y < h; y += 6) for (let x = x0 + ((y / 6) % 2) * 5; x < x1; x += 10) { g.fillStyle = `rgb(${126 + r() * 28},${72 + r() * 16},${58 + r() * 12})`; g.fillRect(x, y, Math.min(9, x1 - x), 5); } };
      brick(0, 16); brick(w - 16, w); brick(w / 2 - 22, w / 2 + 22);
      for (const x of [w / 2 - 14, w / 2 + 11]) { g.fillStyle = '#2a2a2c'; g.fillRect(x - 1, 0, 6, h); g.fillStyle = '#c8ccd0'; g.fillRect(x + 1, 0, 2, h); }
      for (let y = 0; y < h; y += 20) { g.fillStyle = '#4a3a30'; g.fillRect(w / 2 - 16, y, 32, 4); } // 枕木の跡
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    { const o = pave.mesh(new THREE.MeshLambertMaterial({ map: tex, color: 0xe6e2dc, emissive: 0x1a1816, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })); o.userData.floor = true; S.add(o); } // floor：走る床なので、車道の上の物を消す処理にかけない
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
      const pool = new THREE.InstancedMesh(((G) => { const n = G.attributes.position.count, c = new Float32Array(n * 3); c.fill(1, 0, 3); G.setAttribute('color', new THREE.BufferAttribute(c, 3)); return G.rotateX(-Math.PI / 2); })(new THREE.CircleGeometry(6, 16)), new THREE.MeshBasicMaterial({ color: 0xffe0b0, vertexColors: true, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending }), lamps.length);
      lamps.forEach(([x, y, z], i) => { m.makeTranslation(x, y, z); pole.setMatrixAt(i, m); m.compose(pv.set(x, y + 4.45, z), qn, one); globe.setMatrixAt(i, m); m.makeTranslation(x, y + 0.08, z); pool.setMatrixAt(i, m); });
      S.add(pole, globe, pool);
    }
    this.promenadeCount = { bollards: bollards.length, lamps: lamps.length, shrubs: shrubs.length, bridges: spans.length };
  }

  // ---- 建物（外形を押し出し・地盤の高さから。窓の明かり）。300m四方ごとにまとめる ----
  buildPlaza() {
    let u = 0; const P = PLAZA.p, y = PLAZA.y, g = new Geo(), w = new Geo(), [fx, fz, fr] = PLAZA.fan, n = P.length, ccw = P.reduce((a, p, i) => a + p[0] * P[(i + 1) % n][1] - P[(i + 1) % n][0] * p[1], 0) > 0 ? 1 : -1;
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (ccw * (b[1] - a[1])) / l, nz = (-ccw * (b[0] - a[0])) / l; w.rgb(0x9a958a, 0.8); { const ya = yokoH(...a) - 0.6, yb = yokoH(...b) - 0.6, q = w.v(a[0], ya, a[1], nx, 0, nz, u, ya - y); w.v(b[0], yb, b[1], nx, 0, nz, u + l, yb - y); w.v(b[0], y, b[1], nx, 0, nz, u + l, 0); w.v(a[0], y, a[1], nx, 0, nz, u, 0); w.i3(q, q + 1, q + 2); w.i3(q, q + 2, q + 3); u += l; } g.rgb(0xb4b0a4, 0.85); g.quad(a[0], y, a[1], b[0], y, b[1], b[0], y + 0.9, b[1], a[0], y + 0.9, a[1], nx, 0, nz); g.quad(a[0], y, a[1], b[0], y, b[1], b[0], y + 0.9, b[1], a[0], y + 0.9, a[1], -nx, 0, -nz); }
    g.rgb(0x3a4a2c); for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(P.map((p) => new THREE.Vector2(p[0], p[1])), [])) g.tri(P[a][0], y, P[a][1], P[b][0], y, P[b][1], P[c][0], y, P[c][1], 0, 1, 0);
    for (let k = 0; k < 32; k++) { const a = (k / 32) * 6.2832, b = ((k + 1) / 32) * 6.2832; g.rgb(k % 2 ? 0xc0a68c : 0x94765c, 0.75); g.tri(fx, y + 0.05, fz, fx + Math.cos(a) * fr, y + 0.05, fz + Math.sin(a) * fr, fx + Math.cos(b) * fr, y + 0.05, fz + Math.sin(b) * fr, 0, 1, 0); } // 扇の模様の石畳（写真）
    this.scene.add(new THREE.Mesh(g.build(), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
    // 側面：打ち放しのコンクリート（型枠の目地・雨だれ・すその汚れ）。真上の写真では側面が見えないので、材質は推定。uv は m（v は上の縁から下へ負）
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, map: this.kit.mat.ground.map });
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      vec2 q = vMapUv, f = abs(fract(q / vec2(3.6, 1.8)) - 0.5) * vec2(3.6, 1.8), px = fwidth(q) + 0.001; float nA = texture2D(map, q * 0.21).g, nB = texture2D(map, q * vec2(0.55, 0.018) + 0.3).g, nC = texture2D(map, q * 0.043 + 0.6).g;
      vec2 id = floor(q / vec2(3.6, 1.8)); float pan = fract(sin(dot(id, vec2(12.9, 78.2))) * 43758.5), ln = max(1.0 - smoothstep(0.02, 0.03 + px.x, 1.8 - f.x), 1.0 - smoothstep(0.02, 0.03 + px.y, 0.9 - f.y));
      float drip = smoothstep(0.3, 0.46, nB) * smoothstep(-6.0, -0.2, q.y);
      diffuseColor.rgb *= (0.86 + 0.16 * pan) * (0.72 + 0.8 * nA) * (0.75 + 0.7 * nC) * (1.0 - 0.38 * drip) * (1.0 - 0.45 * ln) * mix(0.72, 1.0, smoothstep(-7.6, -5.6, q.y));`); };
    m.customProgramCacheKey = () => 'plazaWall'; this.scene.add(new THREE.Mesh(w.build(), m));
  }
  buildBuildings() {
    const bin = atob((REAL.buildings || YK.buildings).data);
    const n = bin.length / 4, I = new Int32Array(n);
    for (let k = 0; k < n; k++) I[k] = bin.charCodeAt(4 * k) | (bin.charCodeAt(4 * k + 1) << 8) | (bin.charCodeAt(4 * k + 2) << 16) | (bin.charCodeAt(4 * k + 3) << 24);
    const list = [];
    const KIND = new Map(); for (const [k, a] of Object.entries(YOKO_KINDS)) for (let j = 0; j < a.length; j += 2) { const c = Math.floor(a[j] / 40) * 9973 + Math.floor(a[j + 1] / 40); (KIND.get(c) || KIND.set(c, []).get(c)).push([a[j], a[j + 1], k]); } // 資料で決めた建物の種類（中の点）
    const kindOf = (P) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } for (let a = Math.floor(x0 / 40); a <= x1 / 40; a++) for (let b = Math.floor(z0 / 40); b <= z1 / 40; b++) for (const [x, z, k] of KIND.get(a * 9973 + b) || []) { if (x < x0 || x > x1 || z < z0 || z > z1) continue; let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > z !== P[j][1] > z && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; if (c) return k; } return null; };
    const inShip = (x, z) => { const [ax, az] = SHIP.a, [bx, bz] = SHIP.b, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = ((x - ax) * dx + (z - az) * dz) / l2; return t > -0.05 && t < 1.05 && Math.hypot(x - ax - dx * t, z - az - dz * t) < SHIP.w; };
    const P = YOKO_PLACES;
    let k = 0, id = -1; const over = new Map((REAL.buildings || YK.buildings).over || []); // over：道の上を通る物（歩道橋・デッキ・庇）→ 下の面の高さ dm
    while (k < n) {
      id++;
      const t = I[k], h0 = I[k + 1] / 10, base = I[k + 2] / 10, m = I[k + 3]; k += 4;
      const pts = []; for (let j = 0; j < m; j++) { pts.push([I[k] / 10, I[k + 1] / 10]); k += 2; }
      if (m < 3) continue; // 点数 0：道に重なって残らなかった物の印（順番と数は yokohama_real.js と同じ）
      let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= m; cz /= m;
      // 専用のモデルで描く物（係留船・タワーの塔の部分）は置かない
      if (inShip(cx, cz) || (h0 > 60 && Math.hypot(cx - P.tower.x, cz - P.tower.z) < 22)) continue;
      const B = { t, h: h0, base, pts, cx, cz, style: districtOf('yokohama', cx, cz).style, R: this.real.building(id) }; if (over.has(id)) { const u = over.get(id) / 10; B.base += u; B.h = Math.max(1.2, h0 - u); B.kind = 'deck'; } else if (t !== 9 && t !== 2) { const q = kindOf(pts); if (q) B.kind = q; } list.push(B);
    }
    for (const B of list) if (B.h > 10 && B.h < 20 && BRICK.some(([x, z]) => Math.hypot(B.cx - x, B.cz - z) < 8)) B.kind = 'brick'; // 赤レンガの倉庫 2 棟
    for (const B of list) if (inPlaza(B.cx, B.cz)) { const t = B.base + B.h; B.base = PLAZA.y; B.h = Math.max(2.6, t - PLAZA.y); } // 広場の上の小屋
    for (const B of list) { const t = Math.abs(B.cx + 10220) < 90 && TOWERS.find(([x, z]) => Math.hypot(B.cx - x, B.cz - z) < 1.5); if (t) B.kind = t[2]; }
    for (const B of list) for (const f of KIND_FIX.get(Math.floor(B.cx / 100)) || []) if (Math.hypot(B.cx - f[0], B.cz - f[1]) < 2) { B.kind = f[2]; B.fix = true; B.wall = f[3]; B.tint = f[4]; B.lit = f[5]; }
    this.kit.tick('lanes'); for (const B of list) if (B.kind !== 'deck') this.kit.rasterPoly(B.pts, 1); for (const B of list) B.noOcc = true;
    this.kit.setWalls(list); // 縁石を建物の壁の所で止める
    this.lagoonB = list.filter((B) => Math.hypot(B.cx - LAGOON.x, B.cz - LAGOON.z) < 3 && B.h > 25);
    this.tall = []; for (const B of list) if (B.h > 24) { let near = false; for (let k = 0; k < 8 && !near; k++) near = wetAt(B.cx + Math.cos(k * 0.785) * 170, B.cz + Math.sin(k * 0.785) * 170); if (near) this.tall.push([B.cx, B.cz, B.h, hash(B.cx, B.cz)]); }
    this.buildingCount = buildCity(this.kit, list);
  }

  // ---- 首都高 新環状（K1横羽線・B湾岸線）と新山下の出入口の高架、横浜港の斜張橋の主塔 ----
  buildExpressway() {
    const deck = new Merge(), wall = new Merge(), lamp = new Merge(), pier = new Merge(), line = new Merge();
    const [X0, Z0, X1, Z1] = YK.box, M = 900;
    const lanes = [SHINKAN.CW, SHINKAN.CCW, TR.SYO, TR.SYI];
    for (const C of lanes) {
      const runs = []; let cur = null;
      for (let i = 0; i < C.n; i++) {
        const ok = C.x[i] > X0 - M && C.x[i] < X1 + M && C.z[i] > Z0 - M && C.z[i] < Z1 + M && (C.kind[i] === 0 || C.rise); // 出入口の坂は全部（本線のわきの壁に囲まれた区間も、街からは橋桁が見える）
        if (ok) { if (!cur) runs.push((cur = [])); cur.push(i); } else cur = null;
      }
      for (const run of runs) {
        if (run.length < 2) continue;
        const P = run.map((i) => [C.x[i], C.z[i]]), Y = (k) => C.y[run[k]], HW = (k) => C.hw[run[k]] + 0.6, gnd = (k) => yokoH(P[k][0], P[k][1]);
        const elev = (k) => Y(k) - gnd(k) > 1.2;
        // 出入口の連絡路の地上の区間（街路と同じ高さ・街路の上）には壁を立てない（物理の擁壁と同じく、地面から 0.3m 以上の所だけ）
        const atGrade = C.rise ? (k) => rampFlat(C, run[k]) : null;
        const seam = atGrade && ((k) => atGrade(k) && atGrade(Math.max(0, k - 1)) && atGrade(Math.min(P.length - 1, k + 1))); // 街路の舗装の終わりの点から床版を始める（間に 1 区間の穴を作らない）
        deck.ribbon(P, HW, (k) => Y(k) + 0.02, { skip: seam });
        deck.ribbon(P, HW, (k) => (elev(k) ? Y(k) - 1.6 : gnd(k)), { skip: atGrade });
        for (const sd of [-1, 1]) {
          wall.wall(P, (k) => sd * HW(k), (k) => (elev(k) ? Y(k) - 1.6 : gnd(k)), (k) => Y(k) + 1.1, atGrade);
          line.ribbon(P, 0.08, (k) => Y(k) + 0.05, { off: (k) => sd * (HW(k) - 0.9), skip: atGrade });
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
    tiles(this.kit.C, deck.mesh(new THREE.MeshLambertMaterial({ color: 0x6e7178 })), 2600, 1200, true);
    tiles(this.kit.C, wall.mesh(new THREE.MeshLambertMaterial({ color: 0x9a9ea6, emissive: 0x16181c })), 2200);
    tiles(this.kit.C, pier.mesh(new THREE.MeshLambertMaterial({ color: 0x8a8d94 })), 2200);
    tiles(this.kit.C, lamp.mesh(new THREE.MeshBasicMaterial({ color: 0xffd59a })), 2200);
    tiles(this.kit.C, line.mesh(new THREE.MeshBasicMaterial({ color: 0xcfd0c8 })), 900, 1200, true);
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
    // 海沿いの公園：水辺の街灯（芝と木は実在のデータから）
    {
      const lamps = [];
      const edge = [[-9785, 24805], [-9700, 24840], [-9590, 24890], [-9480, 24950], [-9395, 25010]];
      for (let k = 0; k < edge.length - 1; k++) for (let t = 0; t < 1; t += 0.08) {
        const x = edge[k][0] + (edge[k + 1][0] - edge[k][0]) * t, z = edge[k][1] + (edge[k + 1][1] - edge[k][1]) * t;
        const dx = edge[k + 1][0] - edge[k][0], dz = edge[k + 1][1] - edge[k][1], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
        // 実測の岸の線から 3m 陸の側へ（海の側から陸へ向かって探す）。車道の中には立てない
        for (let o = -30, hit = 0; o <= 40; o += 1) { const X = x + nx * o, Z = z + nz * o; if (this.real.kindAt(X, Z) === 5) { hit = 1; continue; } if (!hit || this.real.kindAt(X + nx * 3, Z + nz * 3) === 5) continue; if (this.corridor.query(X + nx * 3, Z + nz * 3).d > 0.6) lamps.push([X + nx * 3, Z + nz * 3]); break; }
      }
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
    // 丘の上の公園：展望台（弧の形の屋根）は建物のデータの物。灯りと名前の板だけ
    { const P = { x: -9076, z: 25586 }, y = yokoH(P.x, P.z); this.kit.haloAt(P.x, y + 4, P.z, 0xffe0b0, 1); this.kit.pool(P.x, P.z, 1, 0, 34, 24, 0xffd8a0, 0.4); }
    this.buildCranes();
    // 新山下の出入口の案内（街路側の端）
    {
      const C = TR.SYI, i = 6;
      const at = (o) => [C.x[i] - C.tz[i] * o, C.z[i] + C.tx[i] * o], y = C.y[i], rot = Math.atan2(C.tx[i], C.tz[i]), m = new Merge(), [x, z] = at(2);
      for (const o of [-5, 9]) { const [a, b] = at(o); m.box(a, yokoH(a, b) - 0.2, b, 0.3, y + 6.6 - yokoH(a, b), 0.3, rot); } m.box(x + C.tx[i] * 0.2, y + 6, z + C.tz[i] * 0.2, 14.3, 0.25, 0.25, rot); // 門型の支柱（走れる範囲の端から 1.5m 外）
      this.scene.add(m.mesh(new THREE.MeshLambertMaterial({ color: 0x9a9ea6, emissive: 0x16181c })));
      this.sign('首都高 新山下入口 ↑  湾岸線・横羽線 東京方面', x, y + 5.5, z, Math.atan2(C.tx[i], C.tz[i]) + Math.PI, 12, 1.6, '#fff', 'rgba(0,110,60,0.97)', '#6bff9a');
    }
    // 新山下出口（街からは進入禁止）：坂の下の両わきに進入禁止の標識、走れる範囲の終わり（YOKO_EXIT.s0）に赤白の防護柵
    {
      const C = TR.SYO, at = (i, o) => [C.x[i] + C.tz[i] * o, C.z[i] - C.tx[i] * o], rot = (i) => Math.atan2(C.tx[i], C.tz[i]), pole = new Merge(), red = new Merge(), white = new Merge();
      const face = new THREE.MeshBasicMaterial({ map: canvasTex(128, 128, (g) => { for (const [r, k] of [[64, '#f4f4f4'], [59, '#c8141e']]) { g.fillStyle = k; g.beginPath(); g.arc(64, 64, r, 0, 7); g.fill(); } g.fillStyle = '#f4f4f4'; g.fillRect(20, 52, 88, 24); }, false) }), disc = new THREE.CircleGeometry(0.45, 24);
      const mark = (x, y, z, r) => { const m = new THREE.Mesh(disc, face); m.position.set(x + Math.sin(r) * 0.06, y, z + Math.cos(r) * 0.06); m.rotation.y = r; this.scene.add(m); };
      for (const [s, sides] of SYO_SIGNS) { const i = C.s.findIndex((v) => v >= s); for (const o of sides) { const [x, z] = at(i, o), y = yokoH(x, z); pole.box(x, y - 0.3, z, 0.08, 3.2, 0.08, rot(i)); mark(x, y + 2.45, z, rot(i)); } }
      const e = RAMPS[0].idx[0], w = C.hw[e] + 0.5, n = 4, y = C.y[e], r = rot(e); // 当たり（yokohamaCorridor の端の壁）と同じ所
      for (let k = 0; k < n; k++) { const [x, z] = at(e, (((k + 0.5) / n) * 2 - 1) * w); red.box(x, y, z, ((2 * w) / n) * 0.96, 0.95, 0.9, r); white.box(x, y + 0.36, z, ((2 * w) / n) * 0.965, 0.3, 0.93, r); if (k % 3 === 0) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffa020 })); m.position.set(x, y + 1.08, z); this.scene.add(m); } }
      { const [x, z] = at(e, 0); pole.box(x, y + 0.9, z, 0.08, 1.1, 0.08, r); mark(x, y + 1.75, z, r); }
      for (const [m, color, emissive] of [[pole, 0x9a9ea6, 0x16181c], [red, 0xd8282a, 0x401010], [white, 0xe4e4e4, 0x2a2a2a]]) { const o = m.mesh(new THREE.MeshLambertMaterial({ color, emissive })); this.scene.add(o); }
    }
  }

  // 係留された昔の客船（黒い船体・白い上部構造・煙突 1 本・マスト 2 本。夜は電飾）
  buildShip() {
    const [ax, az] = SHIP.a, [bx, bz] = SHIP.b, L = Math.hypot(bx - ax, bz - az), rot = Math.atan2(bx - ax, bz - az);
    const g = shipModel(L);
    g.position.set((ax + bx) / 2, 0, (az + bz) / 2); g.rotation.y = rot - Math.PI / 2;
    this.scene.add(g);
    { const t = tallShip(82); t.position.set(-11096.6, 0, 24135); t.rotation.y = Math.atan2(0.468, -0.884) - Math.PI / 2; this.scene.add(t); } // 帆船（ドックの中。位置・向き・長さは写真と OpenStreetMap）
    this.sign(YOKO_PLACES.ship.name, (ax + bx) / 2 + 20, 5, (az + bz) / 2 + 26, rot, 10, 1.4, '#fff', 'rgba(10,20,50,0.92)', '#7fb2ff');
  }

  // 十角形の展望塔（格子の外殻・頂部の展望室・赤い航空障害灯。夜は外殻がライトアップ）
  buildHarborTower() {
    const P = YOKO_PLACES.tower, y = yokoH(P.x, P.z), g = new THREE.Group(), H = 106;
    const lattice = canvasTex(64, 128, (c, w, h) => { c.fillStyle = 'rgba(0,0,0,0)'; c.clearRect(0, 0, w, h); c.strokeStyle = '#c4ccd4'; c.lineWidth = 5; for (let k = -h; k < h * 2; k += 32) { c.beginPath(); c.moveTo(0, k); c.lineTo(w, k + 32); c.moveTo(w, k); c.lineTo(0, k + 32); c.stroke(); } });
    lattice.wrapS = lattice.wrapT = THREE.RepeatWrapping; lattice.repeat.set(10, 12);
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(7.5, 13, H - 12, 10, 1, true), new THREE.MeshBasicMaterial({ map: lattice, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    shell.position.y = (H - 12) / 2; g.add(shell);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.4, H - 8, 10), new THREE.MeshLambertMaterial({ color: 0xbfc4cc, emissive: 0x30343a })); core.position.y = (H - 8) / 2; g.add(core);
    const deck = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 8.5, 8, 10), new THREE.MeshLambertMaterial({ color: 0xe8ecf0, emissive: 0x5c6470 })); deck.position.y = H - 10; g.add(deck);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(4, 9.5, 3, 10), new THREE.MeshLambertMaterial({ color: 0xd8dce2 })); cap.position.y = H - 4.5; g.add(cap);
    g.position.set(P.x, y, P.z); this.scene.add(g);
    this.blink.push(this.redLight(P.x, y + H - 1.5, P.z));
    this.sign(P.name, P.x, y + 13, P.z + 15.5, 0, 12, 1.6, '#fff', 'rgba(40,60,84,0.95)', '#c8dcf0');
  }

  // 一番近い走れる道の点（網の上）：{x,z,nx,nz,hw,L,s,tx,tz}
  onRoad(x, z) {
    let b = null, bd = 1e9; for (const L of this.kit.net.links) for (let i = 0; i < L.n; i++) { const q = L.P[i], d = (q[0] - x) ** 2 + (q[1] - z) ** 2; if (d < bd) { bd = d; b = [L, L.s[i]]; } }
    const p = this.kit.net.at(b[0], b[1]); return { ...p, L: b[0], s: b[1], tx: p.nz, tz: -p.nx, d: Math.sqrt(bd) };
  }
  // 車では入れない通り：建物の間の真ん中を探してなめらかな線にし、建物を描く前に「道」として印をつける（店先が通りを向く）
  // 元町（白いアーチと街灯）・中華街（門 10 基・提灯の列）
  buildStreets() {
    const K = this.kit; K.tick('streets');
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
    { const c = this.corridor, d = (a) => { c.levelY = y; return c.query(x + nx * a, z + nz * a).d; }; for (let k = 0; k < 20 && Math.min(d(-w), d(w)) < 0.6; k++) w += 0.1; } // 柱は走れる範囲の端から 0.5m 以上（隅切りも含めて）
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
  // 山下臨港線プロムナード：貨物線の跡の高架の遊歩道。平面の形と幅は OSM（写真とも一致）。高さ・柱の間隔・手すりは推定（下の道の上で、けたの下が 5m 以上あく高さ）
  buildDeckWalk() {
    const K = this.kit, C = K.C, c = this.corridor, { line, w } = YOKO_PARKS.prom, hw = w / 2, P = []; { let s = 0; for (let i = 0; i < line.length - 1; i++) { const [ax, az] = line[i], [bx, bz] = line[i + 1], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 4)); for (let k = i ? 1 : 0; k <= n; k++) P.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, s + (l * k) / n]); s += l; } }
    const g = (x, z) => (wetAt(x, z) ? 2 : Math.max(0.5, K.gnd(x, z))), road = (x, z) => { c.levelY = g(x, z); return c.query(x, z).d; }, over = P.filter((p) => road(p[0], p[1]) < 1), top = Math.max(...(over.length ? over : P).map((p) => g(p[0], p[1]))) + 6.2, g0 = g(P[0][0], P[0][1]), len = P.at(-1)[2], RAMP = 88;
    const Q = P.map(([x, z, s], i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = Math.min(1, s / RAMP); return { x, z, s, X: -(b[1] - a[1]) / l, Z: (b[0] - a[0]) / l, y: g0 + 0.1 + (top - g0 - 0.1) * t }; }), at = (q, o, y) => [q.x + q.X * o, q.y + y, q.z + q.Z * o];
    this.promY = { top, over: over.length }; for (let i = 0; i < Q.length - 1; i++) {
      const a = Q[i], b = Q[i + 1], G = C.at('two', a.x, a.z), F = C.at('big', a.x, a.z), band = (o0, y0, o1, y1, nx, ny, nz) => G.quad(...at(a, o0, y0), ...at(b, o0, y0), ...at(b, o1, y1), ...at(a, o1, y1), nx, ny, nz, 0, 0, 1, 1);
      G.rgb(0xa8a296, 0.9 + 0.12 * hash(a.x, a.z)); band(-hw, 0, hw, 0, 0, 1, 0); const low = a.y - g(a.x, a.z) < 1.6; // 低い所は盛土の擁壁
      for (const s of [-1, 1]) { F.rgb(0xb4b0a6); const y0 = low ? -2.2 : -0.45, e = s * (hw + 0.12); F.quad(...at(s > 0 ? b : a, e, y0), ...at(s > 0 ? a : b, e, y0), ...at(s > 0 ? a : b, e, 0.22), ...at(s > 0 ? b : a, e, 0.22), a.X * s, 0, a.Z * s); F.quad(...at(s > 0 ? a : b, e, y0), ...at(s > 0 ? b : a, e, y0), ...at(s > 0 ? b : a, e, 0.22), ...at(s > 0 ? a : b, e, 0.22), a.X * s, 0, a.Z * s); G.rgb(0xc4c0b6); band(s * hw, 0.22, e, 0.22, 0, 1, 0);
        G.rgb(0x8f979c); for (const y of [0.62, 1.2]) { band(s * hw, y - 0.03, s * hw, y + 0.03, a.X * s, 0, a.Z * s); } const p = at(a, s * hw, 0.2); G.box(p[0], p[1], p[2], 0.06, 1.0, 0.06); if (!low) { G.rgb(0x6c6e70); band(s * 1.35, -1.15, s * 1.35, -0.45, a.X * s, 0, a.Z * s); band(s * 1.35, -1.15, s * 1.0, -1.15, 0, -1, 0); } }
      if (!low) { G.rgb(0x7c7a74); band(-hw - 0.12, -0.45, hw + 0.12, -0.45, 0, -1, 0); }
    }
    { const e = Q.at(-1), G = C.at('two', e.x, e.z), a = at(e, -hw, 0.2), b = at(e, hw, 0.2); G.rgb(0x8f979c); G.quad(...a, ...b, b[0], b[1] + 1, b[2], a[0], a[1] + 1, a[2], e.X, 0, e.Z); } // 東の端：先の階段・斜路の形の資料が無いので、ここで閉じる
    let n = 0; for (let s = 40; s < len; s += 17) { let q = null; for (const d of [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10]) { const t = Q.reduce((m, v) => (Math.abs(v.s - s - d) < Math.abs(m.s - s - d) ? v : m)); if ([-1, 0, 1].every((o) => road(t.x + t.X * o, t.z + t.Z * o) > 1.2) && !K.inFill(t.x, t.z)) { q = t; break; } } if (!q || q.y - g(q.x, q.z) < 2) continue;
      const y = wetAt(q.x, q.z) ? -3 : g(q.x, q.z) - 0.3, G = C.at('big', q.x, q.z), rot = Math.atan2(q.X, q.Z); G.rgb(0xa09c92); G.cyl(q.x, y, q.z, 0.5, 0.5, q.y - 1.6 - y, 10); G.box(q.x, q.y - 1.65, q.z, 0.9, 0.5, 3.4, rot, true); K.posts.push([q.x, q.z, g(q.x, q.z), 'viaduct']); n++; }
    this.promY.piers = n;
  }
  // 横浜三塔（県庁＝キング、税関＝クイーン、開港記念会館＝ジャック）：建物データに無い塔と、塔の頭。位置は写真、高さは OSM（49・51・35m）。細部は推定。夜は下から照らされている
  buildTowers() {
    const K = this.kit, C = K.C, rot = Math.atan2(-0.571, 0.821), U = [0.821, 0.571], V = [-0.571, 0.821], y0 = (x, z) => K.gnd(x, z), T = (x, z, y, w, h, col, k = 1, d = w) => { const G = C.at('glow', x, z); G.rgb(col, 1); const F = [[U, V, w / 2, d / 2], [V, [-U[0], -U[1]], d / 2, w / 2], [[-U[0], -U[1]], [-V[0], -V[1]], w / 2, d / 2], [[-V[0], -V[1]], U, d / 2, w / 2]], S = [0.62, 0.5, 0.42, 0.7];
      F.forEach(([n, t, a, b], i) => { const p = (o, yy) => [x + n[0] * a + t[0] * o, yy, z + n[1] * a + t[1] * o], put = (l, f) => { G.rgb(col, S[i] * k * f); G.quad(...p(b, l[0]), ...p(-b, l[0]), ...p(-b, l[1]), ...p(b, l[1]), n[0], 0, n[1]); }; const m = Math.max(1, Math.round(h / 3)); for (let q = 0; q < m; q++) put([y + (h * q) / m, y + (h * (q + 1)) / m], 1.12 - 0.35 * (q / m)); }); G.rgb(col, 0.4 * k); const q = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, b]) => [x + U[0] * a * w / 2 + V[0] * b * d / 2, y + h, z + U[1] * a * w / 2 + V[1] * b * d / 2]); G.quad(...q[0], ...q[1], ...q[2], ...q[3], 0, 1, 0); },
      face = (x, z, w, f) => { for (const [n, t] of [[U, V], [V, U], [[-U[0], -U[1]], V], [[-V[0], -V[1]], U]]) f((o, y, e = 0.06) => [x + n[0] * (w / 2 + e) + t[0] * o, y, z + n[1] * (w / 2 + e) + t[1] * o], n); }, D = C.at.bind(C, 'two'), pane = (x, z, w, os, b, lo, hi, col, k, e) => face(x, z, w, (p, n) => { const G = C.at('glow', x, z); G.rgb(col, k); for (const o of os) { G.quad(...p(o - b, lo, e), ...p(o + b, lo, e), ...p(o + b, hi, e), ...p(o - b, hi, e), n[0], 0, n[1]); G.quad(...p(o + b, lo, e), ...p(o - b, lo, e), ...p(o - b, hi, e), ...p(o + b, hi, e), n[0], 0, n[1]); } }),
      pyr = (x, z, y, w, h, col, k) => { const G = C.at('glow', x, z), q = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, b]) => [x + (U[0] * a + V[0] * b) * w / 2, y, z + (U[1] * a + V[1] * b) * w / 2]); q.forEach((p, i) => { const r = q[(i + 1) % 4]; G.rgb(col, k * [0.5, 0.62, 0.7, 0.42][i]); for (const [A, B] of [[p, r], [r, p]]) G.quad(...A, ...B, x, y + h, z, x, y + h, z, 0, 1, 0); }); },
      dome = (x, z, y, r, h, col, k) => { const G = C.at('glow', x, z), pr = [[1, 0], [1.1, 0.16], [1.04, 0.36], [0.8, 0.58], [0.46, 0.78], [0.16, 0.92], [0.05, 1]]; for (let i = 0; i < pr.length - 1; i++) { G.rgb(col, k * (0.75 - 0.07 * i)); G.cyl(x, y + h * pr[i][1], z, r * pr[i][0], r * pr[i + 1][0], h * (pr[i + 1][1] - pr[i][1]), 12); } };
    void rot; void D;
    { const x = -10162.4, z = 24801.2, b = y0(x, z), w = 9.5; T(x, z, b + 45, w, 1.6, 0xb89a78, 1); pane(x, z, w + 4.6, [-3.6, 0, 3.6], 0.45, b + 27, b + 43, 0xffd08a, 0.75, 0.3); for (const s of [-1, 1]) for (const t of [-1, 1]) T(x + (U[0] * s + V[0] * t) * 4.6, z + (U[1] * s + V[1] * t) * 4.6, b + 43, 1.3, 4, 0xc8aa84); pyr(x, z, b + 46.6, w * 0.9, 3.4, 0x6a7a66, 1); C.at('glow', x, z).rgb(0xd8c8a0, 0.6).cyl(x, b + 49.6, z, 0.18, 0.04, 3.2, 5); } // キング
    { const x = -10174, z = 24641.5, b = y0(x, z); T(x, z, b + 7, 6.6, 23, 0xe4d6bc, 1); pane(x, z, 6.6, [-1.5, 1.5], 0.35, b + 12, b + 27, 0x3a2c1c, 0.8, 0.05); T(x, z, b + 30, 7.4, 0.8, 0xf0e4cc, 1.1); T(x, z, b + 30.8, 5.6, 7.2, 0xe8dcc4, 1.05); pane(x, z, 5.6, [-1.35, 0, 1.35], 0.42, b + 32, b + 36.4, 0xffc874, 0.95, 0.05); T(x, z, b + 38, 6.4, 0.7, 0xf0e4cc, 1.1); dome(x, z, b + 38.7, 2.9, 8.2, 0x4fa88c, 1.15); C.at('glow', x, z).rgb(0xe8d8a0, 0.7).cyl(x, b + 46.6, z, 0.14, 0.03, 4.4, 5); } // クイーン
    { const x = -10275.6, z = 24838.4, b = y0(x, z); T(x, z, b + 16, 6.2, 11, 0x94432f, 0.9); face(x, z, 6.2, (p, n) => { const G = C.at('glow', x, z), q = (o0, o1, lo, hi, e) => { G.quad(...p(o0, lo, e), ...p(o1, lo, e), ...p(o1, hi, e), ...p(o0, hi, e), n[0], 0, n[1]); G.quad(...p(o1, lo, e), ...p(o0, lo, e), ...p(o0, hi, e), ...p(o1, hi, e), n[0], 0, n[1]); }; for (let y = 16.6; y < 27; y += 1.55) { G.rgb(0xe8dcc8, 0.6); q(-3.14, 3.14, b + y, b + y + 0.28, 0.05); }
        const c0 = b + 23.1, disc = (r, col, k, e) => { G.rgb(col, k); for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.283, d = ((i + 1) / 16) * 6.283, A = p(Math.cos(a) * r, c0 + Math.sin(a) * r, e), B = p(Math.cos(d) * r, c0 + Math.sin(d) * r, e), O = p(0, c0, e); G.tri(...O, ...A, ...B, n[0], 0, n[1]); G.tri(...O, ...B, ...A, n[0], 0, n[1]); } }; disc(1.75, 0xd8ccb4, 0.6, 0.09); disc(1.5, 0xfff2d0, 0.95, 0.12); G.rgb(0x1c1a18, 1); q(-0.07, 0.07, c0, c0 + 1.2, 0.15); q(0, 0.8, c0 - 0.07, c0 + 0.07, 0.15); }); // 時計の文字盤（夜は内から光る）
      T(x, z, b + 27, 7, 0.9, 0xe8dcc8, 0.85); T(x, z, b + 27.9, 4.8, 2.6, 0x94432f, 0.9); pane(x, z, 4.8, [-1.1, 1.1], 0.4, b + 28.3, b + 30, 0xffc874, 0.8, 0.05); dome(x, z, b + 30.5, 2.5, 3.8, 0x5fa08a, 1.05); C.at('glow', x, z).rgb(0xd8ccb0, 0.7).cyl(x, b + 33.8, z, 0.12, 0.03, 2, 5); const tx = -10298, tz = 24874, tb = y0(tx, tz); { const G = C.at('glow', tx, tz); G.rgb(0x94432f, 0.5); G.cyl(tx, tb + 14, tz, 2.6, 2.6, 5.4, 8); G.rgb(0xe8dcc8, 0.6); G.cyl(tx, tb + 19.4, tz, 2.9, 2.9, 0.5, 8, true); } dome(tx, tz, tb + 19.9, 2.6, 3.4, 0x5fa08a, 0.95); } // ジャック（角の時計塔と、北西の角の小さな塔屋）
  }
  buildWaterfront() {
    this.real.quay(COAST, yokoH, -2);
    const K = this.kit; let n = 0;
    for (const P of YK.coast) { let acc = 0; for (let k = 0; k < P.length - 1; k++) { const [ax, az] = P[k], [bx, bz] = P[k + 1], l = Math.hypot(bx - ax, bz - az); if (l < 0.5) continue; for (let d = 26 - (acc % 26); d < l; d += 26) { let x = ax + ((bx - ax) * d) / l, z = az + ((bz - az) * d) / l, nx = -(bz - az) / l, nz = (bx - ax) / l; if (wetAt(x + nx * 14, z + nz * 14)) { nx = -nx; nz = -nz; } if (wetAt(x + nx * 9, z + nz * 9)) continue; x += nx * 3; z += nz * 3; if (wetAt(x, z) || K.look(x, z) & 3 || !K.free(x, z, 2, 2) || this.corridor.query(x, z).d > 12) continue; const port = K.style(x, z) === 'port'; if (port && n % 2) { n++; continue; } K.lamp(port ? 'sodium' : 'quay', x, z, nx, nz, yokoH(x, z)); n++; } acc += l; } }
    const W = WHEEL; for (const [dx, c, k] of [[-30, 0x7fe0ff, 2.4], [0, 0xff8ad0, 2.6], [30, 0xffe08a, 2.4]]) K.water.push([W.x + dx * 0.7, 60, W.z + dx * 0.7, c, k]); { const T = YOKO_PLACES.tower; K.water.push([T.x, 90, T.z, 0xd8e4f0, 2.2]); }
    for (const [x, z, h, r] of this.tall) K.water.push([x, h * 0.55, z, r < 0.6 ? 0xffe0b0 : 0xcfe4ff, 0.9]);
  }

  // 本牧ふ頭のコンテナクレーン（赤白の脚・ブーム、夜は照明）とコンテナの山
  buildCranes() {
    const cr = new Merge(), wh = new Merge(), cont = [], spots = this.real.O.cranes; // 位置は航空写真で見える所
    for (const [x, z, rot] of spots.slice(0, 26)) {
      const y = yokoH(x, z), c = Math.cos(rot), s = Math.sin(rot);
      const P = (f, l) => [x + s * f + c * l, z + c * f - s * l]; // f：海の方向、l：岸壁に沿う方向
      for (const [f, l] of [[-15, -9], [-15, 9], [15, -9], [15, 9]]) { const [px, pz] = P(f, l); (l < 0 ? cr : wh).box(px, y, pz, 1.4, 38, 1.4, rot); }
      for (const l of [-9, 9]) { const [px, pz] = P(0, l); cr.box(px, y + 38, pz, 2, 2.4, 34, rot); }
      const [bx, bz] = P(18, 0); cr.box(bx, y + 44, bz, 3, 2.2, 110, rot); // ブーム（海側へ）
      const [hx, hz] = P(-6, 0); wh.box(hx, y + 40, hz, 12, 6, 10, rot);
      const [lx, lz] = P(40, 0); this.blink.push(this.redLight(lx, y + 47, lz));
    }
    // コンテナ：写真に写っている位置と色。段の数だけは推定（1〜3 段）
    const I = this.real.objects('containers'), [ox, oz] = this.real.O.origin;
    for (let i = 0; i + 3 < I.length; i += 4) { const x = ox + I[i] / 10, z = oz + I[i + 1] / 10; if (this.corridor.query(x, z).d < 7 || wetAt(x, z)) continue; const n = 1 + Math.floor(hash(Math.floor(x / 9), Math.floor(z / 14)) * 3); for (let j = 0; j < n; j++) cont.push([x, yokoH(x, z) + j * 2.6, z, (-I[i + 2] * Math.PI) / 180, j === n - 1 ? I[i + 3] : Math.floor(hash(x + j, z) * 6)]); }
    this.scene.add(cr.mesh(new THREE.MeshLambertMaterial({ color: 0xc83030, emissive: 0x2a0808 })));
    this.scene.add(wh.mesh(new THREE.MeshLambertMaterial({ color: 0xe6e6e0, emissive: 0x2a2a28 })));
    const cols = [0x9c4034, 0x3c5684, 0x3f7a5c, 0xb0602c, 0xb8b4ac, 0x707478];
    const cm = new THREE.InstancedMesh(new THREE.BoxGeometry(12.2, 2.6, 2.44).translate(0, 1.3, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), cont.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), c = new THREE.Color();
    cont.forEach(([x, y, z, rr, ci], i) => { q.setFromEuler(e.set(0, rr, 0)); m.compose(p.set(x, y, z), q, one); cm.setMatrixAt(i, m); cm.setColorAt(i, c.set(cols[ci])); });
    this.scene.add(cm);
    // 照明塔（オレンジの強い灯り）
    if (spots.length) { const s0 = spots[Math.floor(spots.length / 2)]; this.sign(YOKO_PLACES.honmokuPier.name, s0[0] - Math.sin(s0[2]) * 60, yokoH(s0[0], s0[1]) + 12, s0[1] - Math.cos(s0[2]) * 60, s0[2], 22, 2.6, '#fff', 'rgba(10,30,70,0.95)', '#7fb2ff'); }
    this.craneCount = Math.min(26, spots.length);
  }

  // ---- 山下ふ頭：実在の倉庫の壁に、架空の名前の看板 ----
  buildLagoonTower() {
    const { x, z } = LAGOON, y = yokoH(x, z), n = this.nearCourse(x, z), a = Math.atan2(n.x - x, n.z - z); let B = null; for (const b of this.lagoonB || []) B = b; if (!B) return;
    let e = null, best = -1; for (let i = 0; i < B.pts.length; i++) { const p = B.pts[i], q = B.pts[(i + 1) % B.pts.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); let nx = (q[1] - p[1]) / l, nz = -(q[0] - p[0]) / l; const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2; if (nx * (mx - B.cx) + nz * (mz - B.cz) < 0) { nx = -nx; nz = -nz; } const s = nx * Math.sin(a) + nz * Math.cos(a); if (l > 14 && s > best) { best = s; e = [mx + nx * 0.3, mz + nz * 0.3, Math.atan2(nx, nz), l]; } }
    if (e) this.sign('LAGOON TOWER  ラグーンタワー', e[0], y + B.h - 4, e[1], e[2], Math.min(22, e[3] * 0.85), 2.4, '#e8fffd', 'rgba(4,30,40,0.95)', '#3cf0dc');
  }

  // ---- みなとみらい・新港（形は実在のものに似せ、名前は架空）：大観覧車・ロープウェイ・一番高いタワーの航空障害灯・レンガ館の看板 ----
  buildMinatoMirai() {
    const S = this.scene, P = YOKO_PLACES;
    // 大観覧車：A 字の脚・車輪（外輪・スポーク・60 のゴンドラ）・中心の時計の光る円盤。車輪はゆっくり回る
    {
      const W = WHEEL, y0 = yokoH(W.x, W.z), hub = y0 + W.r + 12.5, g = new THREE.Group();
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
      const R = ROPEWAY, F = R.sh - 6.5, towers = new Merge(), free = (x, z) => this.corridor.query(x, z).d > 1.6 && !wetAt(x, z);
      const Q = [R.a, ...R.py, R.b].map(([x, z], k, A) => ({ x, z, y: k && k < A.length - 1 ? yokoH(...R.a) + R.h : yokoH(x, z) + F + 4.1 })); let s = 0; // 駅から支柱へ上がり、最後にまた駅へ下りる
      Q.forEach((q, k) => { const n = Q[k + 1]; q.s = s; if (!n) return; const l = Math.hypot(n.x - q.x, n.z - q.z); q.nx = -(n.z - q.z) / l; q.nz = (n.x - q.x) / l; q.rot = Math.atan2(n.x - q.x, n.z - q.z); s += l; });
      ropeStation(S, R.a[0], yokoH(...R.a), R.a[1], R.sh, Q[0].rot, '桜木町のりば', free); ropeStation(S, R.b[0], yokoH(...R.b), R.b[1], R.sh, Q.at(-2).rot + Math.PI, '運河公園のりば', free);
      for (const q of Q.slice(1, -1)) { const y = yokoH(q.x, q.z); towers.box(q.x, y, q.z, 2.2, q.y + 4 - y, 2.2, q.rot); towers.box(q.x, q.y + 3, q.z, 12, 1.2, 1.6, q.rot + Math.PI / 2); }
      S.add(towers.mesh(new THREE.MeshLambertMaterial({ color: 0xbfc4cc, emissive: 0x1c2026 })));
      const cab = []; for (let k = 0; k + 1 < Q.length; k++) for (const o of [-5, 5]) { const q = Q[k], n = Q[k + 1], m = n.nx == null ? q : n; cab.push(q.x + q.nx * o, q.y + 2, q.z + q.nz * o, n.x + m.nx * o, n.y + 2, n.z + m.nz * o); }
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cab, 3));
      S.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0x9aa4b0 })));
      this.gondolas = [];
      for (let k = 0; k < 12; k++) { const m = gondolaMesh(k); S.add(m); this.gondolas.push({ m, f: k / 12, sd: k % 2 ? 1 : -1 }); }
      this.rope = { Q, s };
    }
    // 一番高いタワー：屋上の航空障害灯と、名前の看板
    { const T = P.mmTower, y = yokoH(T.x, T.z); for (const [dx, dz] of [[-14, -14], [14, 14], [-14, 14], [14, -14]]) this.blink.push(this.redLight(T.x + dx, y + 297, T.z + dz)); }
    // レンガ館の看板（2つの倉庫の間の広場）
    this.sign(P.brick.name, P.brick.x, yokoH(P.brick.x, P.brick.z) + 6, P.brick.z, 0.27, 12, 1.8, '#fff3d8', 'rgba(90,30,20,0.95)', '#ffb070');
  }

  // コースの点ごとの路面の高さ：車と同じように、前の点の高さから続く路面をたどる（万国橋では、コースのデータの高さが橋の下の地面に落ちている所がある）
  courseY(C) { const M = this.cyMap || (this.cyMap = new WeakMap()); let Y = M.get(C); if (!Y) { Y = new Float64Array(C.n); let y = C.y[0]; for (let i = 0; i < C.n; i++) y = Y[i] = this.kit.surf(C.x[i], C.z[i], y + 0.3); M.set(C, Y); } return Y; }
  // コースの当たりの線（走れる範囲 pc の端）から、見える物（縁石・仕切りの箱・出ている中央分離帯・橋の高欄・汽車道の縁）までの距離。(x, z) は当たりの線の上の点、y は路面の高さ
  //   soft：交差点の角で、縁石だけを外へ丸めた所（当たりの線は街路の端のまま、縁石が 2.7m 以内）。見た目に自然なので柵は置かない
  courseSeen(C) {
    const K = this.kit, corr = this.corridor, near = new Set(), G = new Map(), key = (i, j) => i * 65536 + j, f = (v) => Math.floor(v / 6), PAD = 2.8;
    for (let i = 0; i < C.n; i += 2) for (let a = -3; a < 4; a++) for (let b = -3; b < 4; b++) near.add(key(f(C.x[i]) + a, f(C.z[i]) + b));
    const add = (ax, az, bx, bz, y, r) => { if (!near.has(key(f(ax), f(az))) && !near.has(key(f(bx), f(bz)))) return; for (let u = f(Math.min(ax, bx) - PAD); u <= f(Math.max(ax, bx) + PAD); u++) for (let v = f(Math.min(az, bz) - PAD); v <= f(Math.max(az, bz) + PAD); v++) { const q = key(u, v); (G.get(q) || G.set(q, []).get(q)).push([ax, az, bx, bz, y, r]); } };
    for (const { V } of [...K.runs, ...K.arcs]) for (let k = 1; k < V.length; k++) add(V[k - 1].x, V[k - 1].z, V[k].x, V[k].z, V[k].y, 0);
    for (const P of K.medY || []) { const off = K.medOff?.get(P); for (let i = 1; i < P.length; i++) if (!off?.[i - 1]) add(P[i - 1][0], P[i - 1][1], P[i][0], P[i][1], P[i][2] ?? yokoH(P[i][0], P[i][1]), 0.35); }
    for (const R of YK.roads) for (let i = 1; i < R.p.length; i++) { const a = R.p[i - 1], b = R.p[i]; if (!R.pm && !isBridge(a) && !isBridge(b)) continue; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, X = -(b[1] - a[1]) / l, Z = (b[0] - a[0]) / l; for (const sd of [-1, 1]) { const u = sd * (a[2] + EDGE), v = sd * (b[2] + EDGE); add(a[0] + X * u, a[1] + Z * u, b[0] + X * v, b[1] + Z * v, b[4], 0); } }
    const seg = (x, z, ax, az, bx, bz) => { const X = bx - ax, Z = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * X + (z - az) * Z) / (X * X + Z * Z || 1))); return Math.hypot(ax + X * t - x, az + Z * t - z); };
    const dist = (x, z, y) => { let d = 9; for (const B of C.blocks || []) d = Math.min(d, Math.max(0, seg(x, z, B.ax, B.az, B.bx, B.bz) - B.hw - 0.1)); for (const q of G.get(key(f(x), f(z))) || []) if (Math.abs(q[4] - y) < 1.5) d = Math.min(d, Math.max(0, seg(x, z, q[0], q[1], q[2], q[3]) - q[5])); return d; };
    const soft = (x, z, y, d) => { if (d > 2.7) return false; corr.levelY = y; return corr.query(x, z).d > -0.8; };
    return { dist, soft };
  }

  // コースの柵の線（[x, z, 路面の高さ, コースの点の番号] の列の列）。当たりの線（pc.query の d = 0）を 0.5m の格子で正確にたどり、見える物が 0.5m 以内に無い所だけに立てる。
  // 当たりの線そのものに立てるので、見えない壁も、すり抜ける柵もできない。点の並びは、コースの側が表になる向き
  courseFences(C, pc = C.corridor) {
    const { dist: seen, soft } = this.courseSeen(C), Y = this.courseY(C), N = C.n, S = 0.5, D = new Map(), out = [], used = new Set(), key = (i, j) => i * 1048576 + j;
    const val = (i, j) => { const k = key(i, j); let d = D.get(k); if (d === undefined) D.set(k, (d = pc.query(i * S, j * S).d || 1e-9)); return d; };
    // 格子の 1 マスの中の線：辺 e（0 上 1 右 2 下 3 左）の、値が 0 になる点
    const at = (i, j, e) => { const [a, b] = [[[0, 0], [1, 0]], [[1, 0], [1, 1]], [[0, 1], [1, 1]], [[0, 0], [0, 1]]][e], p = val(i + a[0], j + a[1]), q = val(i + b[0], j + b[1]); if (p < 0 === q < 0) return null; const t = p / (p - q); return [(i + a[0] + (b[0] - a[0]) * t) * S, (j + a[1] + (b[1] - a[1]) * t) * S]; }, OPP = [2, 3, 0, 1], DI = [0, 1, 0, -1], DJ = [-1, 0, 1, 0];
    const spot = (p, h) => { let b = h, bd = 1e9; for (let k = -40; k <= 40; k++) { const i = (h + k + N) % N, d = (C.x[i] - p[0]) ** 2 + (C.z[i] - p[1]) ** 2 - C.hw[i] ** 2; if (d < bd) { bd = d; b = i; } } return b; };
    const follow = (i, j, e, h) => { const L = []; for (let n = 0; n < 2000; n++) { // 辺 e から出て、となりのマスへ
      const p = at(i, j, e), c = spot(p, h), q = [p[0], p[1], Y[c], c]; h = c; L.push(q); if (seen(p[0], p[1], Y[c]) <= 0.5) break; i += DI[e]; j += DJ[e]; const k = key(i, j), f = OPP[e]; if (used.has(k)) break; used.add(k);
      let m = null, md = 9; for (let g = 0; g < 4; g++) if (g !== f) { const r = at(i, j, g); if (r) { const d = Math.hypot(r[0] - p[0], r[1] - p[1]); if (d < md) { md = d; m = g; } } } if (m === null) break; e = m; } return L; };
    // 出発点：各区間の両側と、つなぎ目の丸（1m ごと）のうち、当たりの線の上にあって見える物から 1m を超えて離れた点
    const from = (x, z, c) => {
      if (Math.abs(pc.query(x, z).d) > 0.06 || seen(x, z, Y[c]) <= 1) return;
      // この点のまわりで、線の通るマスを探す
      let hit = null; const I = Math.floor(x / S), J = Math.floor(z / S); for (let R = 0; R < 3 && !hit; R++) for (let a = -R; a <= R && !hit; a++) for (let b = -R; b <= R && !hit; b++) { if (used.has(key(I + a, J + b))) { hit = 1; break; } const E = [0, 1, 2, 3].filter((e) => at(I + a, J + b, e)); if (E.length >= 2) hit = [I + a, J + b, E]; }
      if (hit && hit !== 1) { const [i, j, E] = hit; used.add(key(i, j)); const A = follow(i, j, E[0], c), B = follow(i, j, E[1], c); out.push([...A.reverse(), ...B]); }
    };
    pc.segs.forEach((q, c) => { c = Math.min(c, N - 1); const X = q.bx - q.ax, Z = q.bz - q.az, l = Math.hypot(X, Z) || 1; for (const sd of [-1, 1]) for (let t = 0; t < l; t += 1) from(q.ax + (X * t - Z * sd * q.hw) / l, q.az + (Z * t + X * sd * q.hw) / l, c); for (let a = 0; a < 6.28; a += 1 / q.hw) from(q.bx + Math.cos(a) * q.hw, q.bz + Math.sin(a) * q.hw, c); });
    // ごく短い点をまとめ、まっすぐな所の点を減らし、向きをそろえる。見える物から 1.4m を超えて離れる所が無い線は、縁石だけで足りるので置かない
    const thin = (Q) => { const keep = new Uint8Array(Q.length); keep[0] = keep[Q.length - 1] = 1; const go = (a, b) => { let m = 0, w = 0; const X = Q[b][0] - Q[a][0], Z = Q[b][1] - Q[a][1], l = Math.hypot(X, Z) || 1e-6; for (let k = a + 1; k < b; k++) { const d = l < 0.01 ? Math.hypot(Q[k][0] - Q[a][0], Q[k][1] - Q[a][1]) : Math.abs((Q[k][0] - Q[a][0]) * Z - (Q[k][1] - Q[a][1]) * X) / l; if (d > m) { m = d; w = k; } } if (m > 0.04) { keep[w] = 1; go(a, w); go(w, b); } }; go(0, Q.length - 1); return Q.filter((q, k) => keep[k]); };
    const twin = (Q) => out.some((P) => P !== Q && P.length > Q.length && Q.every((q) => P.some((v) => Math.abs(v[0] - q[0]) + Math.abs(v[1] - q[1]) < 0.3))); // 同じ線を 2 度たどった切れ端
    return out.filter((Q) => Q.length > 2 && !twin(Q) && Q.some((q) => { const d = seen(q[0], q[1], q[2]); return d > 1.4 && !soft(q[0], q[1], q[2], d); })).map((Q) => { const m = Q.length >> 1, a = Q[m - 1], b = Q[m + 1], X = b[0] - a[0], Z = b[1] - a[1], l = Math.hypot(X, Z) || 1, T = thin(Q); return pc.query(Q[m][0] - (Z / l) * 0.4, Q[m][1] + (X / l) * 0.4).d < pc.query(Q[m][0] + (Z / l) * 0.4, Q[m][1] - (X / l) * 0.4).d ? T : T.reverse(); });
  }

  // コースの中の仕切り（赤白の樹脂の箱）で、走れる範囲に面している物だけ：[x, z, 路面の高さ, 長さ, 向き, 何番目, 全部の数, 幅]
  courseBlocks(C, pc = C.corridor) {
    const out = [], Y = this.courseY(C);
    for (const B of C.blocks || []) {
      const L = Math.hypot(B.bx - B.ax, B.bz - B.az), n = Math.max(1, Math.round(L / 2)), X = (B.bx - B.ax) / (L || 1), Z = (B.bz - B.az) / (L || 1), rot = Math.atan2(X, Z), w = B.hw + 0.15;
      for (let k = 0; k < n; k++) { const x = B.ax + X * L * (k + 0.5) / n, z = B.az + Z * L * (k + 0.5) / n, h = L / n / 2; if (![[0, 1], [0, -1], [h, 1], [h, -1], [-h, 1], [-h, -1], [h + w, 0], [-h - w, 0]].some(([a, b]) => pc.query(x + X * a - Z * b * w, z + Z * a + X * b * w).d < 0)) continue; let i = 0, bd = 1e9; for (let c = 0; c < C.n; c++) { const d = (C.x[c] - x) ** 2 + (C.z[c] - z) ** 2; if (d < bd) { bd = d; i = c; } } out.push([x, z, Y[i], L / n, rot, k, n, B.hw * 2]); }
    }
    return out;
  }

  // TIME ATTACK のコース（本牧ホームコース・横浜GPコース）：コースの外へ出る脇道・交差点の入口に赤白のバリア（見えない壁の位置）と、スタート／フィニッシュライン
  setCourse(path) {
    this.parkedVisible = !path;
    this.kit.pumped = 0; // 次の 1 コマ（暗転の間）で、近くをまとめて仕上げる
    if (this.courseGroup) { this.scene.remove(this.courseGroup); this.courseGroup = null; }
    if (!path || !path.C) { this.kit.medianCourse(null); return; }
    { const C = path.C, G = new Map(), key = (x, z) => Math.floor(x / 16) * 7919 + Math.floor(z / 16); for (let i = 0; i < C.n; i++) { const k = key(C.x[i], C.z[i]); (G.get(k) || G.set(k, []).get(k)).push(i); }
      this.kit.medianCourse((x, z) => { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const i of G.get(key(x + a * 16, z + b * 16)) || []) if (Math.hypot(C.x[i] - x, C.z[i] - z) < C.hw[i] + 0.6) return true; return false; }); }
    const C = path.C, g = new THREE.Group(), N = C.n, runs = this.courseFences(C, path.corridor);
    {
      const bar = new Merge();
      for (const Q of runs) { let u = 0; for (let k = 1; k < Q.length; k++) { const [ax, az, ya] = Q[k - 1], [bx, bz, yb] = Q[k], l = Math.hypot(bx - ax, bz - az), v0 = bar.pos.length / 3; bar.pos.push(ax, ya - 0.2, az, bx, yb - 0.2, bz, bx, yb + 0.9, bz, ax, ya + 0.9, az); bar.uv.push(u / 2, 0, (u + l) / 2, 0, (u + l) / 2, 1, u / 2, 1); bar.idx.push(v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3); u += l; } }
      if (bar.pos.length) {
        const stripe = canvasTex(64, 32, (c, w, h) => { for (let k = 0; k < 2; k++) { c.fillStyle = k ? '#f4f4f4' : '#d8282a'; c.fillRect(k * 32, 0, 32, h); } }, false);
        stripe.wrapS = THREE.RepeatWrapping;
        g.add(bar.mesh(new THREE.MeshLambertMaterial({ map: stripe, emissive: 0x401414 }), false));
      }
    }
    // コースの中のバリケード（横浜GPの万国橋の交差点の仕切りと、万国橋通りの中央の仕切り）：赤白の樹脂製の防護柵を並べる
    if (C.blocks && C.blocks.length) {
      const red = new Merge(), white = new Merge(), lamp = [];
      for (const [px, pz, py, l, rot, k, n, w] of this.courseBlocks(C, path.corridor)) { red.box(px, py - 0.1, pz, w, 0.95, l * 0.94, rot); white.box(px, py + 0.28, pz, w + 0.03, 0.3, l * 0.945, rot); if (k % 8 === 4 && n > 14) lamp.push([px, py + 1, pz]); }
      for (const [m, color, emissive] of [[red, 0xd8282a, 0x401010], [white, 0xe4e4e4, 0x2a2a2a]]) if (m.pos.length) g.add(m.mesh(new THREE.MeshLambertMaterial({ color, emissive })));
      for (const p of lamp) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffa020 })); m.position.set(...p); g.add(m); } // 上の警告灯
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
    if (this.rope) { const R = this.rope; for (const G of this.gondolas) { let f = (G.f + t * 0.004) % 1; if (G.sd > 0) f = 1 - f; const o = G.sd * 5, w = f * R.s; let k = 0; while (k < R.Q.length - 2 && w > R.Q[k + 1].s) k++; const q = R.Q[k], n = R.Q[k + 1], u = (w - q.s) / (n.s - q.s); G.m.position.set(q.x + (n.x - q.x) * u + q.nx * o, q.y + (n.y - q.y) * u - 1.4, q.z + (n.z - q.z) * u + q.nz * o); G.m.rotation.y = q.rot; } }
  }
}
