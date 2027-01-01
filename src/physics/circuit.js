// 実在サーキットを国土地理院のデータから実寸・実標高で再現したコース（施設名はすべて架空）
//   tsukuba：つくば山麓サーキット 2000コース（筑波サーキット コース2000。tools/tsukuba_data.mjs → src/data/tsukuba.js）
//   suzuka ：鈴鹿丘陵サーキット 国際レーシングコース（鈴鹿サーキット 国際レーシングコース。立体交差あり）
//   fuji   ：富士山麓サーキット レーシングコース（富士スピードウェイ レーシングコース）
//   sodegaura：袖ヶ浦の森サーキット（袖ヶ浦フォレスト・レースウェイ。インフィールドを通る全長コース）
//   motegi ：茂木高原サーキット ロードコース（モビリティリゾートもてぎ ロードコース。オーバルの下を2か所でくぐる）
//   sugo   ：菅生丘陵サーキット 国際レーシングコース（スポーツランドSUGO 国際レーシングコース。高低差約70m）
//   （鈴鹿・富士・袖ヶ浦・茂木・菅生は tools/circuit_data.mjs → src/data/suzuka.js / fuji.js / sodegaura.js / motegi.js / sugo.js）
//   nring_ns ：ニュルブルクリンク 北コース（Nordschleife、T13 から1周）／nring_24h：24時間耐久コース（GP コース＋北コース）／nring_24ha：同・アリーナ経由／nring_gp：GP コース単体
//   （OpenStreetMap ＋ AWS Terrain Tiles。tools/nring_data.py → src/data/nring.js。区間1＝北コース：狭い芝とガードレール）
// 走行方向は時計回り。s=0 がコントロールライン。
import { lazySmoothLine } from './racingline.js';
import TSUKUBA from '../data/tsukuba.js';
import SUZUKA from '../data/suzuka.js';
import FUJI from '../data/fuji.js';
import SODE from '../data/sodegaura.js';
import MOTEGI from '../data/motegi.js';
import SUGO from '../data/sugo.js';
import C1 from '../data/c1.js';
import S5 from '../data/shuto5.js';
import SK from '../data/shinkan.js';
import AMA from '../data/amagasaki.js';
import YK from '../data/yokohama.js';
import NRING from '../data/nring.js';
import { CARS } from '../data/cars.js';
import { PITS, PIT_WALL_MIN, PIT_WALL_NOSE } from '../data/pits.js';
import { Corridor, CoursePath } from './track.js';
import { TougePath } from './touge.js';

// 路面の種類と摩擦係数倍率・転がり抵抗（荷重比）
export const SURF = {
  asphalt: { mu: 1.0, rr: 0 },
  kerb: { mu: 0.9, rr: 0.004 },
  paved: { mu: 0.95, rr: 0 }, // 舗装されたランオフ
  concrete: { mu: 0.95, rr: 0.006 }, // カルッセルのコンクリートのバンク（継ぎ目でガタガタする）
  grass: { mu: 0.55, rr: 0.05 },
  gravel: { mu: 0.45, rr: 0.15 },
};

export function buildCircuit(id, D) {
  const RAW = D.road, N = RAW.length;
  const PIT_WALL = id === 'tsukuba' ? [D.length - 150, 120] : D.pit ? [D.length + D.pit[0], D.pit[1]] : [Infinity, -Infinity];
  const C = {
    id, data: D,
    n: N, x: new Float64Array(N), z: new Float64Array(N), y: new Float64Array(N), hw: new Float64Array(N), s: new Float64Array(N),
    tx: new Float64Array(N), tz: new Float64Array(N), curv: new Float64Array(N),
    runL: new Float64Array(N), runR: new Float64Array(N), // コース端からバリアまでの距離（左・右）
    kerbL: new Uint8Array(N), kerbR: new Uint8Array(N), // 縁石の有無
    gravelL: new Uint8Array(N), gravelR: new Uint8Array(N), // グラベル（なければ芝／舗装）
    pavedL: new Uint8Array(N), pavedR: new Uint8Array(N),
    zone: new Uint8Array(N), // 1＝北コース（ニュルブルクリンク Nordschleife）：狭い芝の路肩とすぐ外のガードレール
  };
  let acc = 0;
  for (let i = 0; i < N; i++) {
    C.x[i] = RAW[i][0]; C.z[i] = RAW[i][1]; C.y[i] = RAW[i][2]; C.hw[i] = RAW[i][3]; C.zone[i] = RAW[i][4] || 0;
    if (i > 0) acc += Math.hypot(C.x[i] - C.x[i - 1], C.z[i] - C.z[i - 1]);
    C.s[i] = acc;
  }
  C.length = acc + Math.hypot(C.x[0] - C.x[N - 1], C.z[0] - C.z[N - 1]);
  const w = (i) => ((i % N) + N) % N;
  for (let i = 0; i < N; i++) {
    const a = w(i - 1), b = w(i + 1);
    const dx = C.x[b] - C.x[a], dz = C.z[b] - C.z[a], l = Math.hypot(dx, dz) || 1;
    C.tx[i] = dx / l; C.tz[i] = dz / l;
  }
  // 曲率（右旋回正）：前後10m
  for (let i = 0; i < N; i++) {
    const a = w(i - 5), b = w(i + 5);
    const ax = C.x[i] - C.x[a], az = C.z[i] - C.z[a], bx = C.x[b] - C.x[i], bz = C.z[b] - C.z[i];
    const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
    C.curv[i] = Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / ((la + lb) / 2);
  }
  // ---- ランオフ幅：コーナー外側は広く、内側・直線は狭く。他の区間（並走する直線など）とは間を空ける ----
  const kS = new Float64Array(N); // 前後30mで最大の曲率（コーナー手前からランオフを広げる）
  for (let i = 0; i < N; i++) { let m = 0, mi = 0; for (let k = -15; k <= 10; k++) { const v = C.curv[w(i + k)]; if (Math.abs(v) > Math.abs(m)) { m = v; mi = k; } } kS[i] = m; }
  // 近傍探索用グリッド
  const G = 12, grid = new Map();
  for (let i = 0; i < N; i++) { const k = Math.floor(C.x[i] / G) * 7919 + Math.floor(C.z[i] / G); let a = grid.get(k); if (!a) { grid.set(k, (a = [])); a.s0 = a.s1 = C.s[i]; } a.push(i); if (C.s[i] < a.s0) a.s0 = C.s[i]; if (C.s[i] > a.s1) a.s1 = C.s[i]; }
  // 点(x,z)から、s が離れた別区間のコース端までの距離
  const otherGap = (x, z, si) => {
    const gx = Math.floor(x / G), gz = Math.floor(z / G);
    let best = 1e9;
    for (let ix = gx - 3; ix <= gx + 3; ix++) for (let iz = gz - 3; iz <= gz + 3; iz++) {
      const a = grid.get(ix * 7919 + iz); if (!a || (a.s0 > C.s[si] - 60 && a.s1 < C.s[si] + 60)) continue; // 自分の前後 60m だけのます目は見ない
      for (const j of a) {
        let ds = Math.abs(C.s[j] - C.s[si]); ds = Math.min(ds, C.length - ds);
        if (ds < 60) continue;
        const dx = C.x[j] - x, dz = C.z[j] - z, m = best + C.hw[j]; if (m > 0 && dx * dx + dz * dz > m * m * 1.000001) continue; // 今の値より近くならない点は、平方根を取らずに飛ばす
        const d = Math.hypot(dx, dz) - C.hw[j];
        if (d < best) best = d;
      }
    }
    return best;
  };
  for (let i = 0; i < N; i++) {
    const k = kS[i], R = Math.abs(k) > 1e-4 ? 1 / Math.abs(k) : 1e4;
    const outer = Math.max(0, Math.min(1, (160 - R) / 110)); // 半径50mで最大
    const outSide = k > 0 ? -1 : 1; // 右コーナーの外側は左(-1)
    const rx = -C.tz[i], rz = C.tx[i];
    for (const side of [-1, 1]) {
      // 北コース：芝の路肩 2〜4m（コーナーの外側は少し広い）のすぐ外にガードレール。縁石はきついコーナーだけ、グラベルなし
      if (C.zone[i] === 1) {
        const run = 2.2 + (side === outSide ? outer * 1.8 : 0);
        if (side < 0) C.runL[i] = run; else C.runR[i] = run;
        (side < 0 ? C.kerbL : C.kerbR)[i] = R < 110 ? 1 : 0;
        continue;
      }
      let want = 7 + (side === outSide ? outer * 14 : 0);
      // 別区間との間：両側から近づくので、隙間の半分弱まで
      let lim = want;
      for (let d = 1; d <= want; d += 1) {
        const g = otherGap(C.x[i] + rx * side * (C.hw[i] + d), C.z[i] + rz * side * (C.hw[i] + d), i);
        if (g < d + 1.5) { lim = Math.max(2.5, (d + g) / 2 - 1.2); break; }
      }
      const run = Math.min(want, lim);
      if (side < 0) C.runL[i] = run; else C.runR[i] = run;
      const isOut = side === outSide && outer > 0.25;
      const tight = R < 90;
      (side < 0 ? C.kerbL : C.kerbR)[i] = R < 260 ? 1 : 0;
      (side < 0 ? C.gravelL : C.gravelR)[i] = isOut && tight && run > 9 ? 1 : 0;
    }
  }
  // ランオフ幅は前後になめらかに（最小値側へ寄せる）
  for (const arr of [C.runL, C.runR]) {
    const src = Float64Array.from(arr);
    for (let i = 0; i < N; i++) { let m = 1e9; for (let k = -4; k <= 4; k++) m = Math.min(m, src[w(i + k)] + Math.abs(k) * 1.2); let s = 0; for (let k = -3; k <= 3; k++) s += Math.min(src[w(i + k)], m + 3); arr[i] = Math.min(m, s / 7); }
  }
  // 縁石・グラベルはひとかたまりに（短い切れ目を埋め、短すぎるものは消す）
  for (const arr of [C.kerbL, C.kerbR, C.gravelL, C.gravelR]) {
    const src = Uint8Array.from(arr);
    for (let i = 0; i < N; i++) { let on = 0; for (let k = -4; k <= 4; k++) on += src[w(i + k)]; arr[i] = on >= 3 ? 1 : 0; }
  }
  // ホームストレート：右側（イン側）はピットウォール、左側は芝。グラベルなし
  const PL = PITS[id];
  if (PL) buildPitLane(C, PL);
  else {
    for (let i = 0; i < N; i++) {
      const s = C.s[i];
      if (s > PIT_WALL[0] || s < PIT_WALL[1]) { C.runR[i] = Math.min(C.runR[i], 1.6); C.pavedR[i] = 1; C.gravelL[i] = C.gravelR[i] = 0; C.kerbR[i] = 0; }
    }
    C.pitWall = PIT_WALL;
  }
  C.stand = id === 'tsukuba' ? [-70, 90] : D.stand || null;
  C.crossings = (D.crossings || []).map(([i, j]) => ({ i, j, s: [C.s[i], C.s[j]] }));
  C.terrain = decodeTerrain(D.terrain);
  buildDish(C);
  buildCorners(C);
  return C;
}

// ---- ピットロード（src/data/pits.js）：コースの右側に並行する道。コースの端から dIn 離れた所から幅 w。
// 走れる範囲（右のランオフ）をピットロードの外側の端まで広げ、間のピットウォールは壁（blocks）にする。
// C.pit = { pts, boxes, s0, s1（区間の始まりと終わり。L を法とする）, dIn・w（各点。区間外は -1）, wall: [s0, s1] }
function buildPitLane(C, PL) {
  const N = C.n, L = C.length;
  const rel = (s) => (s > L / 2 ? s - L : s);
  const P = PL.pts, a = P[0][0], b = P[P.length - 1][0];
  const dIn = new Float64Array(N).fill(-1), w = new Float64Array(N).fill(-1);
  const at = (s) => { for (let k = 0; k < P.length - 1; k++) if (s <= P[k + 1][0]) { const t = (s - P[k][0]) / (P[k + 1][0] - P[k][0]); return [P[k][1] + (P[k + 1][1] - P[k][1]) * t, P[k][2] + (P[k + 1][2] - P[k][2]) * t]; } return P[P.length - 1].slice(1); };
  let w0 = Infinity, w1 = -Infinity;
  for (let i = 0; i < N; i++) {
    const s = rel(C.s[i]);
    if (s < a || s > b) continue;
    const [d, ww] = at(s);
    dIn[i] = d; w[i] = ww;
    const out = d + ww;
    // ピットウォールのある所は外側の端（ガレージ側）が壁。分かれる所・合流する所は元のランオフとの広い方
    C.runR[i] = d >= PIT_WALL_MIN ? out : Math.max(C.runR[i], out);
    C.pavedR[i] = 1;
    C.gravelR[i] = 0; C.kerbR[i] = 0;
    if (d >= PIT_WALL_MIN) { w0 = Math.min(w0, s); w1 = Math.max(w1, s); C.gravelL[i] = 0; }
  }
  // ピットウォール（厚さ 0.6m。コース側の面がコースの端から dIn-0.9）
  const blocks = C.blocks || (C.blocks = []);
  for (let i = 0; i < N; i++) {
    const j = (i + 2) % N;
    if (dIn[i] < PIT_WALL_NOSE || dIn[j] < PIT_WALL_NOSE) continue;
    if (i % 2) continue;
    const off = (k) => C.hw[k] + dIn[k] - 0.6;
    blocks.push({ ax: C.x[i] - C.tz[i] * off(i), az: C.z[i] + C.tx[i] * off(i), bx: C.x[j] - C.tz[j] * off(j), bz: C.z[j] + C.tx[j] * off(j), hw: 0.3, pit: true });
  }
  const abs = (s) => (s + L) % L;
  C.pit = { pts: P, boxes: PL.boxes, s0: abs(a), s1: abs(b), dIn, w, wall: [abs(w0), abs(w1)] };
  C.pitWall = [abs(w0), abs(w1)];
}

// ---- カルッセル（ニュルブルクリンク北コース）：コーナーのイン側のコンクリートのバンク ----
// 元は排水溝だった所をコンクリートで固めた、すり鉢状の車線。アスファルトの縁から内側へ下り（平均約18°・最も急な所で約26°）、
// イン側の端の手前が底、その外に低い縁（芝）。OSM の道幅（約11m）にこの車線が含まれているので、道幅の内側 DISH.w を使う
export const DISH = { w: 3.6, depth: 1.0, flat: 0.5, lip: 0.35, lipW: 0.6, ramp: 14 };
const smooth01 = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
// イン側の端からの距離 u（0〜w）での深さ
export function dishDepth(u) { return DISH.depth * (1 - smooth01((u - DISH.flat) / (DISH.w - DISH.flat))); }
function buildDish(C) {
  C.dish = null;
  if (!/^nring/.test(C.id)) return;
  const N = C.n, w = (i) => ((i % N) + N) % N;
  // 半径 45m より小さい左コーナーで、向きが 180°以上変わる所（＝カルッセル。北コースでほかにない）
  const tight = (i) => C.curv[i] < -1 / 45;
  const dish = new Float64Array(N);
  let found = false;
  for (let i = 0; i < N; i++) {
    if (!tight(i) || tight(w(i - 1))) continue;
    let j = i, turn = 0;
    while (tight(w(j + 1)) && j - i < N) { j++; turn += -C.curv[w(j)] * (C.s[w(j)] - C.s[w(j - 1)] || 2); }
    if (turn < Math.PI) continue;
    found = true;
    const s0 = C.s[i], s1 = C.s[w(j)];
    for (let k = i - 40; k <= j + 40; k++) {
      const m = w(k), sm = C.s[m];
      const d = k < i ? s0 - sm : k > j ? sm - s1 : 0;
      if (k < i && d < 0) continue;
      dish[m] = Math.max(dish[m], smooth01(1 - d / DISH.ramp));
    }
  }
  if (!found) return;
  C.dish = dish;
  C.dishSide = -1; // 左コーナーのイン側
  for (let i = 0; i < N; i++) if (dish[i] > 0) { C.kerbL[i] = 0; C.runL[i] = Math.max(C.runL[i], 2.2); }
}
// バンクによる高さの差（lat：右正、wt：その位置のバンクの重み 0〜1）
export function dishDy(C, i, lat, wt = C.dish ? C.dish[i] : 0) {
  if (!wt || lat * C.dishSide <= 0) return 0;
  const a = Math.abs(lat), hw = C.hw[i];
  if (a <= hw) { const u = hw - a; return u < DISH.w ? -wt * dishDepth(u) : 0; }
  return -wt * (DISH.depth - DISH.lip * smooth01((a - hw) / DISH.lipW)); // イン側の縁（芝）
}

function decodeTerrain(T) {
  const bin = typeof atob === 'function' ? atob(T.data) : Buffer.from(T.data, 'base64').toString('binary');
  const H = new Float32Array(T.nx * T.nz);
  for (let i = 0; i < H.length; i++) H[i] = T.hmin + (bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)) * T.scale;
  return { ...T, H };
}

// ---------------- 路面（高さ・種類） ----------------
const GCELL = 16;
export class CircuitGround {
  constructor(C) {
    this.C = C;
    const N = C.n;
    // 次の点（周回コースは輪、片道の車線・ネットワークは C.nxt で。端は -1）
    const wrap = C.nxt ? (i) => C.nxt[((i % N) + N) % N] : (i) => ((i % N) + N) % N;
    this.wrap = wrap;
    this.refY = null; // 車体の高さ（立体交差でどちらの路面か選ぶ。null＝最寄り）
    this.grid = new Map();
    for (let i = 0; i < N; i++) {
      const j = C.nxt ? (C.nxt[i] < 0 ? i : C.nxt[i]) : wrap(i + 1);
      const pad = C.hw[i] + Math.max(C.runL[i], C.runR[i]) + 14;
      const x0 = Math.floor((Math.min(C.x[i], C.x[j]) - pad) / GCELL), x1 = Math.floor((Math.max(C.x[i], C.x[j]) + pad) / GCELL);
      const z0 = Math.floor((Math.min(C.z[i], C.z[j]) - pad) / GCELL), z1 = Math.floor((Math.max(C.z[i], C.z[j]) + pad) / GCELL);
      for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
        const k = gx * 73856093 ^ gz * 19349663;
        let a = this.grid.get(k); if (!a) this.grid.set(k, (a = [])); a.push(i);
      }
    }
    this.lastSurf = SURF.asphalt;
  }

  // 区間 i の終点（片道の端は i 自身＝長さ0の区間）
  nx(i) { const C = this.C; if (C.nxt) { const j = C.nxt[i]; return j < 0 ? i : j; } return (i + 1) % C.n; }

  // 最寄りの中心線区間 { i, t, s, lat(右正), d }
  nearest(x, z, refY = this.refY) {
    const C = this.C, wrap = this.wrap;
    const arr = this.grid.get(Math.floor(x / GCELL) * 73856093 ^ Math.floor(z / GCELL) * 19349663);
    if (!arr) return null;
    let best = -1, bd = 1e18, bt = 0, bs = 1e18;
    for (const i of arr) {
      const j = this.nx(i);
      const ax = C.x[i], az = C.z[i], dx = C.x[j] - ax, dz = C.z[j] - az, l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x - (ax + dx * t), ez = z - (az + dz * t), d = ex * ex + ez * ez;
      // 立体交差：車体の高さと3m以上違う路面は選ばない（どちらも違えば最寄り）。
      // 3m 以内でも高さの差を距離に足す（JCT で少し下を並んで走る連絡路の上で、車線の中なのに下の路面へ落ちないように。高さ 1m の差＝距離 2m 相当）
      const dy = refY != null ? Math.abs(C.y[i] + (C.y[j] - C.y[i]) * t - refY) : 0;
      // 道幅の外の距離も足す（幅の広い本線の端にいるのに、すぐ横の細い連絡路の路面を選ばないように）
      const out = Math.max(0, Math.sqrt(d) - C.hw[i]);
      const score = d + (dy > 3 ? 1e6 : 4 * dy * dy) + 30 * out * out;
      if (score < bs) { bs = score; bd = d; best = i; bt = t; }
    }
    // 格子のハッシュが遠くのセルと衝突したとき、遠く離れた区間を返さない
    if (best < 0 || bd > 70 * 70) return null;
    const i = best, j = this.nx(i);
    const dx = C.x[j] - C.x[i], dz = C.z[j] - C.z[i], l = Math.hypot(dx, dz) || 1;
    const lat = ((x - C.x[i]) * -dz + (z - C.z[i]) * dx) / l;
    return { i, t: bt, s: C.s[i] + bt * l, lat, d: Math.sqrt(bd) };
  }

  // 路面の種類（lat：右正）
  surfAt(i, lat) {
    const C = this.C;
    const hw = C.hw[i], a = Math.abs(lat);
    if (a <= hw) return SURF.asphalt;
    const right = lat > 0;
    if (a <= hw + 1.3 && (right ? C.kerbR[i] : C.kerbL[i])) return SURF.kerb;
    if (right ? C.pavedR[i] : C.pavedL[i]) return SURF.paved;
    if (a > hw + 2.5 && (right ? C.gravelR[i] : C.gravelL[i])) return SURF.gravel;
    return SURF.grass;
  }

  // 高さ（横断は水平。縁石は少し高く、芝・グラベルは路面より少し低い）。lastSurf に路面の種類を残す
  h(x, z) {
    const C = this.C;
    const q = this.nearest(x, z);
    if (!q) { this.lastSurf = SURF.grass; return terrainAt(C, x, z); }
    let y = this.blendY(x, z, q);
    if (C.dish) { // カルッセルのバンク
      const j = this.nx(q.i), wt = C.dish[q.i] + (C.dish[j] - C.dish[q.i]) * q.t;
      if (wt > 0 && q.lat * C.dishSide > 0) {
        const a = Math.abs(q.lat), hw = C.hw[q.i];
        y += dishDy(C, q.i, q.lat, wt);
        if (a <= hw && hw - a < DISH.w) { this.lastSurf = SURF.concrete; return y; }
        if (a > hw) { this.lastSurf = SURF.grass; return y; }
      }
    }
    const sf = this.surfAt(q.i, q.lat);
    this.lastSurf = sf;
    if (sf === SURF.asphalt || sf === SURF.paved) return y;
    const e = Math.abs(q.lat) - C.hw[q.i];
    if (sf === SURF.kerb) return y + 0.03 * Math.sin(Math.min(1, e / 1.3) * Math.PI);
    return y - Math.min(0.08, e * 0.04);
  }

  // 路面の高さ：近くの区間（同じ高さの階層だけ）を距離で重み付けして連続にする。
  // シケインやヘアピンで高さの違う区間どうしが近いとき、最寄りの区間が切り替わる所で段差ができないように
  blendY(x, z, q) {
    const C = this.C, wrap = this.wrap;
    const arr = this.grid.get(Math.floor(x / GCELL) * 73856093 ^ Math.floor(z / GCELL) * 19349663);
    const j0 = this.nx(q.i);
    const y0 = C.y[q.i] + (C.y[j0] - C.y[q.i]) * q.t;
    if (!arr) return y0;
    let sw = 0, sy = 0;
    for (const i of arr) {
      const j = this.nx(i);
      const ax = C.x[i], az = C.z[i], dx = C.x[j] - ax, dz = C.z[j] - az, l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const yi = C.y[i] + (C.y[j] - C.y[i]) * t;
      const dyi = Math.abs(yi - y0);
      if (dyi > 4) continue; // 立体交差の別の階層
      const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      const e = (d - q.d) / 3;
      if (e > 3) continue;
      // 高さの差が 1.5〜4m の区間（分かれて上り下りしていく連絡路など）は重みを徐々に減らす（急に外れると段差になる）
      let w = Math.exp(-e * e) * (dyi < 1.5 ? 1 : (4 - dyi) / 2.5);
      // 高さが 1m 以上違う区間は、その道幅の外（＋1m より先）では混ぜない（JCT で少し下を並んで走る連絡路に路面が引っ張られて凹まないように）
      if (dyi > 1) { const lf = Math.min(1, Math.max(0, (C.hw[i] + 1 - d) / 2)), m = Math.min(1, dyi - 1); w *= 1 - m + m * lf; }
      sw += w; sy += w * yi;
    }
    return sw > 0 ? sy / sw : y0;
  }

  // 景観の地面の高さ：近くのコースのうち一番低い路面に合わせる（立体交差の下の道を地面で埋めない）
  groundY(x, z) {
    const C = this.C, wrap = this.wrap;
    const arr = this.grid.get(Math.floor(x / GCELL) * 73856093 ^ Math.floor(z / GCELL) * 19349663);
    const T = terrainAt(C, x, z);
    if (!arr) return T;
    let ymin = 1e9, dmin = 1e9, hwm = 8;
    for (const i of arr) {
      const j = this.nx(i);
      const ax = C.x[i], az = C.z[i], dx = C.x[j] - ax, dz = C.z[j] - az, l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - ax) * dx + (z - az) * dz) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - (ax + dx * t), z - (az + dz * t));
      const reach = C.hw[i] + Math.max(C.runL[i], C.runR[i]) + 10;
      if (d < reach) ymin = Math.min(ymin, C.y[i] + (C.y[j] - C.y[i]) * t);
      if (d - C.hw[i] < dmin) { dmin = d - C.hw[i]; hwm = C.hw[i]; }
    }
    if (ymin > 1e8) { // 少し離れている：最寄りの路面から地形へなめらかに
      const q = this.nearest(x, z, null);
      if (!q) return T;
      ymin = C.y[q.i];
    }
    const k = Math.max(0, Math.min(1, 1 - (dmin - 24) / 30));
    let yg = T * (1 - k) + (ymin - 0.12) * k;
    if (C.dish) { // カルッセルのイン側：バンクの底より下へ（地面がバンクを覆わないように）
      const q = this.nearest(x, z, null);
      if (q && C.dish[q.i] > 0 && q.lat * C.dishSide > 0 && Math.abs(q.lat) > C.hw[q.i] - DISH.w - 1) yg = Math.min(yg, C.y[q.i] - C.dish[q.i] * (DISH.depth + 0.25) * Math.min(1, (Math.abs(q.lat) - C.hw[q.i] + DISH.w + 1) / 2) - 0.12);
    }
    return yg;
  }
}

// ---------------- 走行可能領域（コース＋ランオフ。外周はバリア） ----------------
const corrCache = {};
export function circuitCorridor(C) {
  if (corrCache[C.id]) return corrCache[C.id];
  const N = C.n, wrap = C.nxt ? (i) => C.nxt[i] : (i) => ((i % N) + N) % N;
  const segs = [];
  const off = new Float64Array(N), hwAll = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const L = C.hw[i] + C.runL[i], R = C.hw[i] + C.runR[i];
    off[i] = (R - L) / 2; hwAll[i] = (L + R) / 2;
  }
  for (let i = 0; i < N; i++) {
    const j = C.nxt ? C.nxt[i] : wrap(i + 1);
    if (j < 0) continue;
    const rxi = -C.tz[i], rzi = C.tx[i], rxj = -C.tz[j], rzj = C.tx[j];
    segs.push({ ax: C.x[i] + rxi * off[i], az: C.z[i] + rzi * off[i], bx: C.x[j] + rxj * off[j], bz: C.z[j] + rzj * off[j], hw: Math.min(hwAll[i], hwAll[j]), y: (C.y[i] + C.y[j]) / 2, road: 'circuit' });
  }
  const corr = new Corridor(segs, 20, C.blocks || []);
  if (C.crossings.length || C.leveled) corr.leveled = true; // 立体交差：車体の高さの路面だけを壁判定に使う
  // 首都高のネットワーク：高さが 1.5m 以上違う車線は壁の判定に使わない（並んで分かれていく連絡路の一方が上り・一方が下りのとき、間の分岐の所が壁になる。
  // 3.5m だと、まっすぐ突っ込んだ車が隣の上っていく連絡路の路面へ乗り上げて飛ぶ）
  if (C.levelTol) corr.levelTol = C.levelTol;
  return (corrCache[C.id] = corr);
}

// ---------------- 地形 ----------------
export function terrainAt(C, x, z) {
  const T = C.terrain;
  const fx = Math.max(0, Math.min(T.nx - 1.001, (x - T.x0) / T.cell)), fz = Math.max(0, Math.min(T.nz - 1.001, (z - T.z0) / T.cell));
  const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
  const at = (a, b) => T.H[b * T.nx + a];
  return at(i, j) * (1 - u) * (1 - v) + at(i + 1, j) * u * (1 - v) + at(i, j + 1) * (1 - u) * v + at(i + 1, j + 1) * u * v;
}

// ---------------- コース（周回） ----------------
export let CIRCUIT_BRAKE_K = +(globalThis.process?.env?.CBK || 0.85), CIRCUIT_V_K = +(globalThis.process?.env?.CVK || 0.96);
// CoursePath と同じインターフェース（project / posAt / レーシングライン / 速度プロファイル）
export class CircuitPath {
  constructor(layout) {
    const c = layout.course;
    this.name = layout.name;
    this.laps = c.laps;
    this.circuit = true;
    const C = (this.C = CIRCUITS[c.circuit]);
    const N = C.n;
    this.n = N;
    this.x = Float32Array.from(C.x); this.z = Float32Array.from(C.z); this.y = Float32Array.from(C.y);
    this.hw = Float32Array.from(C.hw); this.s = Float32Array.from(C.s);
    this.tx = Float32Array.from(C.tx); this.tz = Float32Array.from(C.tz);
    if (!CircuitPath.prototype.project) for (const k of ['normal', 'project', 'nearestAll', 'buildRacingLine']) CircuitPath.prototype[k] = CoursePath.prototype[k];
    this.extra = new Float32Array(N);
    this.length = C.length;
    this.corners = [];
    this.corridor = circuitCorridor(C);
    this.sectorBounds = C.sectorBounds;
    this.sectors = [0, ...this.sectorBounds];
    // カルッセル：イン側の車輪をバンクの底に落とす線（車の中心がイン側の端から 1.6m）
    if (C.dish) { this.forceOff = new Float32Array(N).fill(NaN); for (let i = 0; i < N; i++) if (C.dish[i] > 0.5) this.forceOff[i] = C.dishSide * (C.hw[i] - 1.6); }
    if (C.street) lazySmoothLine(this); else this.buildRacingLine(); // 街道コース（南横浜・尼崎）は街と同じなめらかな線
  }

  // サーキットはコース外が芝・グラベルで、はみ出すと立て直せないため、ブレーキングに余裕を持たせる
  speedProfile(spec, skill) {
    const v = CoursePath.prototype.speedProfile.call(this, { ...spec, brakeTorque: spec.brakeTorque * CIRCUIT_BRAKE_K }, skill);
    // 首都高は両側が壁で余裕がないので、さらに控えめに
    const VK = this.C.highway ? CIRCUIT_V_K * 0.94 : CIRCUIT_V_K;
    for (let i = 0; i < v.length; i++) v[i] *= VK;
    // 縦断の凸（クレスト）では荷重が抜けて横グリップが落ちる：有効な重力 g + v²κv（κv<0）
    const n = this.n, mu = spec.mu * (0.74 + 0.2 * skill) * VK * VK;
    for (let i = 0; i < n; i++) {
      const a = (i - 10 + n) % n, b = (i + 10) % n;
      const sa = this.s[i] - this.s[a] || 20, sb = this.s[b] - this.s[i] || 20;
      const ds1 = sa > 0 ? sa : sa + this.length, ds2 = sb > 0 ? sb : sb + this.length;
      const kv = ((this.y[b] - this.y[i]) / ds2 - (this.y[i] - this.y[a]) / ds1) / ((ds1 + ds2) / 2);
      if (kv >= 0) continue;
      const k = Math.abs(this.curv[i]);
      const vmax = Math.sqrt((mu * 9.81) / Math.max(1e-5, k + mu * -kv));
      if (vmax < v[i]) v[i] = vmax;
    }
    // カルッセル：バンクの傾き t（走行線の左右の車輪の高さの差）の分だけ速く回れる
    if (this.C.dish) for (let i = 0; i < n; i++) {
      const wt = this.C.dish[i];
      if (wt <= 0) continue;
      const lat = this.lineOff[i], tw = 0.9;
      const t = Math.abs(dishDy(this.C, i, lat - tw) - dishDy(this.C, i, lat + tw)) / (2 * tw);
      const k = Math.abs(this.curv[i]);
      if (t <= 0 || k < 1e-4) continue;
      v[i] = Math.max(v[i], Math.min(90, Math.sqrt((9.81 / k) * (mu + 0.8 * t)))); // 控えめに（理論上は (μ+t)/(1−μt)。ハンドルの切れ角の制限もある）
    }
    // 制動距離：坂の重力の分だけ減速度が変わる（下りは落ちる：ニュルの下りのコーナーで止まりきれずに外へはらむのを防ぐ。上りは増える。増える分は 3 割まで）
    const brakeA = mu * 9.81 * (0.62 + 0.25 * skill) * Math.min(1.25, (spec.brakeTorque * CIRCUIT_BRAKE_K) / (spec.mass * 3.4));
    for (let pass = 0; pass < 2; pass++) for (let k = n - 1; k >= 0; k--) {
      const j = (k + 1) % n, ds = this.lseg[k] || 2;
      const gr = (this.y[j] - this.y[k]) / ds;
      let a = Math.max(0.4 * brakeA, Math.min(1.3 * brakeA, brakeA + 9.81 * gr));
      // 下りでコーナーに向かって曲がりながらのブレーキは、横グリップに使う分だけ減速度を落とす（摩擦円。後輪が軽くなって巻き込むのを防ぐ）
      // 上級 AI のライン（frictionCircle）は全区間で：コーナーの手前から曲がりながら減速する区間が長いので
      if (gr < -0.03 || this.frictionCircle) { const u = Math.min(0.9, (v[j] * v[j] * Math.abs(this.curv[k])) / (mu * 9.81)); a *= this.frictionCircle ? 1 - u : Math.sqrt(1 - u * u); }
      v[k] = Math.min(v[k], Math.sqrt(v[j] * v[j] + 2 * a * ds));
    }
    return v;
  }

  posAt(s, lat = 0) {
    const p = CoursePath.prototype.posAt.call(this, s, lat);
    const j = (p.i + 1) % this.n;
    const s0 = this.s[p.i], s1 = j === 0 ? this.length : this.s[j];
    const ss = ((s % this.length) + this.length) % this.length;
    const t = s1 > s0 ? Math.max(0, Math.min(1, (ss - s0) / (s1 - s0))) : 0;
    p.y = this.y[p.i] + (this.y[j] - this.y[p.i]) * t;
    return p;
  }
}

// コーナーの頂点（曲率のピーク）・セクター境界・コーナー名の看板
function buildCorners(C) {
  const N = C.n, wrap = (i) => ((i % N) + N) % N;
  const peaks = [];
  for (let i = 0; i < N; i++) {
    const k = Math.abs(C.curv[i]);
    if (k < 1 / 70) continue;
    let isMax = true;
    for (let d = -20; d <= 20; d++) if (Math.abs(C.curv[wrap(i + d)]) > k) { isMax = false; break; }
    if (isMax) peaks.push({ i, s: C.s[i], k: C.curv[i] });
  }
  C.peaks = peaks;
  const near = (s0, s1, sign) => peaks.filter((p) => p.s >= s0 && p.s <= s1 && Math.sign(p.k) === sign)[0];
  const list = [];
  const add = (name, p, s) => { if (p || s != null) list.push({ name, s: p ? p.s : s, right: p ? p.k > 0 : true }); };
  if (C.id === 'tsukuba') {
    const tight = peaks.filter((p) => 1 / Math.abs(p.k) < 25);
    const HP1 = tight.find((p) => p.k < 0 && p.s > 400 && p.s < 900) || { s: C.length * 0.29 }; // 第1ヘアピン（左）
    const HP2 = tight.find((p) => p.k > 0 && p.s > 900 && p.s < 1500) || { s: C.length * 0.56 }; // 第2ヘアピン（右）
    // セクター：S1 ホームストレート〜S字／S2 第1ヘアピン〜第2ヘアピン／S3 バックストレート〜最終コーナー
    C.sectorBounds = [HP1.s - 50, HP2.s + 100];
    const c1 = near(100, 300, 1);
    add('1コーナー', null, c1 ? c1.s - 35 : 150);
    add('2コーナー', null, c1 ? c1.s + 45 : 230);
    add('S字', near(380, HP1.s - 60, 1), null);
    add('第1ヘアピン', HP1, null);
    add('ブリッジコーナー', near(HP1.s + 60, HP1.s + 260, 1), null);
    add('第2ヘアピン', HP2, null);
    add('バックストレート', null, HP2.s + 260);
    add('最終コーナー', near(C.length - 400, C.length - 150, 1), null);
  } else {
    // 設定のコーナー位置（s）の前後60mで一番きつい所。向きは曲率の符号
    for (const [name, s0] of C.data.corners) {
      let bi = -1, bk = 0;
      for (let i = 0; i < N; i++) { let ds = Math.abs(C.s[i] - s0); ds = Math.min(ds, C.length - ds); if (ds <= 60 && Math.abs(C.curv[i]) > Math.abs(bk)) { bk = C.curv[i]; bi = i; } }
      list.push({ name, s: bi >= 0 ? C.s[bi] : s0, right: bk >= 0 });
    }
    // セクター：全長の1/3・2/3付近（前後150m）で一番まっすぐな所
    const pick = (target) => { let best = target, bv = 1e9; for (let i = 0; i < N; i++) { if (Math.abs(C.s[i] - target) > 150) continue; let c = 0; for (let k = -15; k <= 15; k++) c += Math.abs(C.curv[wrap(i + k)]); if (c < bv) { bv = c; best = C.s[i]; } } return best; };
    C.sectorBounds = [pick(C.length / 3), pick((C.length * 2) / 3)];
  }
  C.signs = list;
}

// ---------------- 首都高速 都心環状線（C1）：外回り（時計回り）・内回り（反時計回り）の片側車線 ----------------
// 幅員：2車線（3.25m×2）＋路肩0.75m。両側は壁（高架の剛性防護柵・掘割の擁壁・トンネルの側壁）
export const C1_JCT = [
  ['江戸橋JCT', 1946, -1272], ['京橋JCT', 1600, -250], ['汐留JCT', 760, 940], ['浜崎橋JCT', 480, 1950], ['一ノ橋JCT', -1620, 1760],
  ['谷町JCT', -1520, 620], ['霞が関トンネル', -620, -330], ['三宅坂JCT', -995, -995], ['竹橋JCT', 100, -2100], ['神田橋JCT', 787, -1940],
];
// 首都高の車線（片側の走行路）。road: [x, z, 高さ, 構造, 地盤]。open=true は片道（ランプ・5号）
export function buildHighwayLane(id, road, { open = false, hw = 3.25, run = 0.75, terrain = null, signs = [], extra = {} } = {}) {
  const R = road, N = R.length;
  const C = {
    id, highway: true, open, ...extra,
    n: N, x: new Float64Array(N), z: new Float64Array(N), y: new Float64Array(N), hw: new Float64Array(N), s: new Float64Array(N),
    tx: new Float64Array(N), tz: new Float64Array(N), curv: new Float64Array(N), kind: new Uint8Array(N), ground: new Float64Array(N),
    runL: new Float64Array(N), runR: new Float64Array(N),
    kerbL: new Uint8Array(N), kerbR: new Uint8Array(N), gravelL: new Uint8Array(N), gravelR: new Uint8Array(N),
    pavedL: new Uint8Array(N).fill(1), pavedR: new Uint8Array(N).fill(1),
  };
  let acc = 0;
  for (let i = 0; i < N; i++) {
    C.x[i] = R[i][0]; C.z[i] = R[i][1]; C.y[i] = R[i][2]; C.kind[i] = R[i][3]; C.ground[i] = R[i][4];
    C.hw[i] = typeof hw === 'function' ? hw(i, N) : hw; C.runL[i] = C.runR[i] = run;
    if (i > 0) acc += Math.hypot(C.x[i] - C.x[i - 1], C.z[i] - C.z[i - 1]);
    C.s[i] = acc;
  }
  C.length = open ? acc : acc + Math.hypot(C.x[0] - C.x[N - 1], C.z[0] - C.z[N - 1]);
  const w = open ? (i) => Math.max(0, Math.min(N - 1, i)) : (i) => ((i % N) + N) % N;
  for (let i = 0; i < N; i++) {
    const a = w(i - 1), b = w(i + 1), dx = C.x[b] - C.x[a], dz = C.z[b] - C.z[a], l = Math.hypot(dx, dz) || 1;
    C.tx[i] = dx / l; C.tz[i] = dz / l;
    const p = w(i - 5), q = w(i + 5);
    const ax = C.x[i] - C.x[p], az = C.z[i] - C.z[p], bx = C.x[q] - C.x[i], bz = C.z[q] - C.z[i];
    C.curv[i] = Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / ((Math.hypot(ax, az) + Math.hypot(bx, bz)) / 2 || 1);
  }
  if (open) { C.nxt = new Int32Array(N); for (let i = 0; i < N; i++) C.nxt[i] = i < N - 1 ? i + 1 : -1; }
  C.pitWall = [0, 0]; C.stand = [0, 0]; C.crossings = []; C.peaks = [];
  C.terrain = terrain;
  C.signs = signs;
  C.sectorBounds = [C.length / 3, (C.length * 2) / 3];
  return C;
}
export function buildHighway(id, D, side) {
  const C = buildHighwayLane(id, D[side].road, { terrain: decodeTerrain(D.terrain), extra: { data: D[side], side } });
  // JCT の看板位置（その車線で一番近い点）
  C.signs = C1_JCT.map(([name, x, z]) => { let bi = 0, bd = 1e18; for (let i = 0; i < C.n; i++) { const d = (C.x[i] - x) ** 2 + (C.z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } } return { name, s: C.s[bi], i: bi, right: false }; }).sort((a, b) => a.s - b.s);
  return C;
}
// 車線の一部（s0〜s1）を片道の車線として切り出す（輪の車線は s0>s1 で継ぎ目をまたげる）
export function sliceLane(C, s0, s1, id) {
  const road = [];
  const L = C.length;
  const inR = (s) => (s0 <= s1 ? s >= s0 && s <= s1 : s >= s0 || s <= s1);
  let start = 0; for (let i = 0; i < C.n; i++) if (C.s[i] >= s0) { start = i; break; }
  for (let k = 0; k < C.n; k++) { const i = (start + k) % C.n; if (!inR(C.s[i])) { if (road.length) break; continue; } road.push([C.x[i], C.z[i], C.y[i], C.kind[i], C.ground[i]]); }
  return buildHighwayLane(id, road, { open: true, hw: C.hw[0], terrain: C.terrain, extra: { parent: C.id, parentS0: s0, parentL: L } });
}
// いくつかの車線をまとめた走行ネットワーク（路面の高さ・壁の判定用）。laneOf[i] でどの車線か分かる
export function makeNet(id, lanes) {
  let N = 0; for (const c of lanes) N += c.n;
  const keys = ['x', 'z', 'y', 'hw', 's', 'tx', 'tz', 'curv', 'ground', 'runL', 'runR'];
  const ukeys = ['kind', 'kerbL', 'kerbR', 'gravelL', 'gravelR', 'pavedL', 'pavedR'];
  const C = { id, highway: true, net: true, leveled: true, levelTol: 1.5, n: N, lanes, laneOf: new Int16Array(N), nxt: new Int32Array(N), crossings: [], pitWall: [0, 0], stand: [0, 0], peaks: [], signs: [], terrain: lanes[0].terrain };
  for (const k of keys) C[k] = new Float64Array(N);
  for (const k of ukeys) C[k] = new Uint8Array(N);
  let o = 0;
  lanes.forEach((c, li) => {
    for (const k of [...keys, ...ukeys]) C[k].set(c[k], o);
    for (let i = 0; i < c.n; i++) { C.laneOf[o + i] = li; C.nxt[o + i] = c.nxt ? (c.nxt[i] < 0 ? -1 : o + c.nxt[i]) : o + ((i + 1) % c.n); }
    o += c.n;
  });
  C.length = 0;
  return C;
}

export const CIRCUITS = {
  tsukuba: buildCircuit('tsukuba', TSUKUBA), suzuka: buildCircuit('suzuka', SUZUKA), fuji: buildCircuit('fuji', FUJI),
  sodegaura: buildCircuit('sodegaura', SODE), motegi: buildCircuit('motegi', MOTEGI), sugo: buildCircuit('sugo', SUGO),
  c1_outer: buildHighway('c1_outer', C1, 'outer'), c1_inner: buildHighway('c1_inner', C1, 'inner'),
  nring_ns: buildCircuit('nring_ns', { ...NRING.ns, terrain: NRING.terrain }),
  nring_24h: buildCircuit('nring_24h', { ...NRING.h24, terrain: NRING.terrain }),
  nring_24ha: buildCircuit('nring_24ha', { ...NRING.h24a, terrain: NRING.terrain }),
  nring_gp: buildCircuit('nring_gp', { ...NRING.gp, terrain: NRING.terrain }),
};
// 尼崎タウンの街道コース（JR尼崎駅北口〜潮江〜上坂部）：順走（f）・逆走（r）。平坦・路面の半幅は実際の道路の幅員区分から
for (const [id, P] of Object.entries(AMA.courses)) {
  for (const d of ['f', 'r']) {
    const Q = d === 'f' ? P : [P[0], ...P.slice(1).reverse()];
    const key = `ama_${id}_${d}`;
    CIRCUITS[key] = buildHighwayLane(key, Q.map(([x, z, , y]) => [x, z, y || 0, 0, 0]), { hw: (i) => Q[i][2], run: 0.6, extra: { highway: false, street: true } }); // y：跨線橋の上の路面の高さ
  }
}
// 南横浜の街道コース（本牧ホームコース・横浜GPコース）：順走（f）・逆走（r）。路面の高さは道路網の路面（丘・橋）から
for (const [id, P] of Object.entries(YK.courses || {})) {
  for (const d of ['f', 'r']) {
    const Q = d === 'f' ? P : [P[0], ...P.slice(1).reverse()];
    const key = `yk_${id}_${d}`;
    const blocks = ((YK.courseBlocks || {})[id] || []).map(([ax, az, bx, bz, hw]) => ({ ax, az, bx, bz, hw })); // コースの中のバリケード（壁）
    CIRCUITS[key] = buildHighwayLane(key, Q.map(([x, z, , y]) => [x, z, y || 0, 0, 0]), { hw: (i) => Q[i][2], run: 0.6, extra: { highway: false, street: true, blocks, ...(id === 'gp' ? { lineHold: [[-10350, 24121, 20, 55], [-10431, 24231, 4, 34], ...(d === 'r' ? [[-10255, 24823, 12, 60]] : [])], careful: [[-10431, 24231, 20], [-10424, 24216, 18], [-10350, 24121, 30]], ...(d === 'r' ? { slow: [[-10262, 24824, 14, 13]] } : {}) } : {}), ...(key === 'yk_futo_r' ? { lineHold: [[-7570, 25940, 30, 110], [-7704, 26036, 15, 60]], slow: [[-7797, 25998, 14, 12]] } : {}), ...(id === 'mm' ? { slow: [[-10830, 23637, 8, 12.5], ...(d === 'r' ? [[-11205, 23587, 20, 38], [-11190, 23578, 20, 38], [-11226, 24145, 10, 12], [-10970, 23430, 12, 12]] : [])] } : {}), ...(id === 'yamashita' ? { slow: [[-9246, 25287, 6, 16], [-9235, 25292, 7, 13.5], [-9946, 24790, 7, 15], [-10055, 24970, 8, 12.5], ...(d === 'r' ? [[-9933, 24791, 11, 14], [-9945, 24790, 8, 12]] : [])] } : {}) } }); // lineHold：新港の U ターンと万国橋の交差点の角は、走行ラインも道のまん中を回る。本牧ふ頭の逆走の最初の3つの角（右・左・右）も：端から端へ横切る線だと、並んで入った2台の進路が交わって、24 戦で 25 回ぶつかっていた（まん中寄りにして 0 回）。careful：急な交差点の角（AI が狭い通りの角と同じに減速する）
  }
}

// ---------------- 首都高速5号池袋線（北池袋〜竹橋JCT）と竹橋JCTの連絡路 ----------------
// 座標は C1 と同じ。U：上り本線 / D：下り本線 / UO・UI：上り→C1外回り・内回り / DO・DI：C1外回り・内回り→下り
// 分岐・合流の連絡路の高さ：本線（や並んで分かれていくもう1本の連絡路）と横に重なっている間は同じ高さにし、
// 横に離れていくにつれて元の高さへ（データでは重なったまま上り・下りに分かれ始める所があり、まっすぐ突っ込むと隣の路面の斜面に乗り上げて飛ぶ）。
// 連絡路の端（分かれ始め・合流する所）から、相手の車線と重ならなくなるまでの区間だけ直す（途中の立体交差は直さない）
function alignSplitHeights(lanes) {
  const G = 8, grid = new Map(), key = (x, z) => Math.floor(x / G) * 73856093 ^ Math.floor(z / G) * 19349663;
  lanes.forEach((L, li) => L.road.forEach((q, j) => { const k = key(q[0], q[1]); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push([li, j]); }));
  const orig = lanes.map((L) => L.road.map((q) => q[2]));
  const nearestOn = (li, x, z) => { let bd = 1e9, bj = -1; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [l, j] of grid.get(key(x + a * G, z + b * G)) || []) { if (l !== li) continue; const q = lanes[l].road[j], d = Math.hypot(q[0] - x, q[1] - z); if (d < bd) { bd = d; bj = j; } } return [bd, bj]; };
  lanes.forEach((A, ai) => {
    if (!A.ramp) return;
    const R = A.road, n = R.length, ny = orig[ai].slice(), lock = new Uint8Array(n);
    lock[0] = lock[n - 1] = 1;
    for (const [i0, step] of [[0, 1], [n - 1, -1]]) {
      lanes.forEach((B, bi) => {
        if (bi === ai || nearestOn(bi, R[i0][0], R[i0][1])[0] > 1.5) return;
        for (let i = i0; i >= 0 && i < n; i += step) {
          const [d, j] = nearestOn(bi, R[i][0], R[i][1]); if (j < 0) break;
          // 平面で重なっている間（d < 幅の和＋0.5）は高さをそろえる（相手が本線ならその高さ、ランプ同士なら平均）
          if (d >= A.hw(i, n) + B.hw(j, B.road.length) + 0.5) break;
          if (lock[i]) continue;
          lock[i] = 1;
          const yB = orig[bi][j];
          ny[i] = B.ramp ? (orig[ai][i] + yB) / 2 : yB;
        }
      });
    }
    // 離れてから元の高さへ戻る所は勾配 6.5% までに抑える（山・谷をならした後で 9% を超えないように）（前から・後ろから）
    const g = 0.065, dsAt = (i, j) => Math.hypot(R[i][0] - R[j][0], R[i][1] - R[j][1]);
    for (let i = 1; i < n; i++) if (!lock[i]) { const m = g * dsAt(i, i - 1); ny[i] = Math.max(ny[i - 1] - m, Math.min(ny[i - 1] + m, ny[i])); }
    for (let i = n - 2; i >= 0; i--) if (!lock[i]) { const m = g * dsAt(i, i + 1); ny[i] = Math.max(ny[i + 1] - m, Math.min(ny[i + 1] + m, ny[i])); }
    // 縦断の折れ（山・谷）をゆるめる：高速で入っても頂点で大きく跳ばないよう、曲率が kMax を超える所だけならす。そろえた点と端の点は動かさない
    const kMax = 0.0018, LM = R.map((_, i) => { const ds = (i > 0 && i < n - 1 && dsAt(i + 1, i - 1) / 2) || 1; return kMax * ds * ds; }); // 点の位置は変わらないので、間の距離は 1 回だけ求める
    for (let it = 0; it < 4000; it++) {
      let ch = false;
      for (let i = 1; i < n - 1; i++) {
        if (lock[i]) continue;
        const lim = LM[i], e = ny[i - 1] + ny[i + 1] - 2 * ny[i];
        if (Math.abs(e) > lim * 1.01) { ny[i] += (e - Math.sign(e) * lim) * 0.5; ch = true; }
        // 隣が固定点のとき、その点での折れも（固定点は動かせないので）こちら側で吸収する
        for (const j of [i - 1, i + 1]) {
          if (!lock[j] || j <= 0 || j >= n - 1) continue;
          const ej = ny[j - 1] + ny[j + 1] - 2 * ny[j];
          if (Math.abs(ej) > lim * 1.01) { ny[i] -= (ej - Math.sign(ej) * lim) * 0.5; ch = true; }
        }
      }
      if (!ch) break;
    }
    for (let i = 0; i < n; i++) R[i][2] = ny[i];
  });
}
const S5T = decodeTerrain(S5.terrain);
const rampHw = (i, n) => { const e = Math.min(i, n - 1 - i) * 2; return 1.75 + 1.5 * Math.max(0, 1 - e / 60); }; // 1車線。本線との接続部は広げる
alignSplitHeights([...['U', 'D'].map((k) => ({ road: S5[k].road, hw: () => 3.25 })), ...['UO', 'UI', 'DO', 'DI'].map((k) => ({ road: S5[k].road, hw: rampHw, ramp: true }))]);
export const SHUTO5 = {
  terrain: S5T,
  U: buildHighwayLane('s5_U', S5.U.road, { open: true, terrain: S5T, extra: { lane: 'U' } }),
  D: buildHighwayLane('s5_D', S5.D.road, { open: true, terrain: S5T, extra: { lane: 'D' } }),
  UO: buildHighwayLane('s5_UO', S5.UO.road, { open: true, hw: rampHw, terrain: S5T, extra: { lane: 'UO', ramp: true, to: S5.UO.to, toS: S5.UO.toS } }),
  UI: buildHighwayLane('s5_UI', S5.UI.road, { open: true, hw: rampHw, terrain: S5T, extra: { lane: 'UI', ramp: true, to: S5.UI.to, toS: S5.UI.toS } }),
  DO: buildHighwayLane('s5_DO', S5.DO.road, { open: true, hw: rampHw, terrain: S5T, extra: { lane: 'DO', ramp: true, from: S5.DO.from, fromS: S5.DO.fromS } }),
  DI: buildHighwayLane('s5_DI', S5.DI.road, { open: true, hw: rampHw, terrain: S5T, extra: { lane: 'DI', ramp: true, from: S5.DI.from, fromS: S5.DI.fromS } }),
};
{
  const L = SHUTO5;
  L.U.signs = [{ name: '竹橋JCT', s: L.U.length - 300, board: '竹橋JCT　C1 都心環状線' }, { name: 'fork', s: L.U.length - 60, board: '← 外回り 江戸橋・銀座　　内回り 霞が関・渋谷 →' }];
  L.D.signs = [{ name: '北池袋', s: L.D.length - 520, board: '北池袋 出口 500m' }];
  for (const [k, side] of [['DO', 'c1_outer'], ['DI', 'c1_inner']]) {
    const C = CIRCUITS[side];
    C.signs.push({ name: '5号', s: (L[k].fromS - 300 + C.length) % C.length, board: '5号池袋線　池袋・高島平　300m' });
  }
}
// ---------------- 新環状（首都高 1号羽田線・K1横羽線・B湾岸線・9号深川線）と浜崎橋JCT・江戸橋JCTの連絡路、大黒PA ----------------
// 座標は C1 と同じ。CW：浜崎橋JCT → 1号羽田線 → K1横羽線 → 金港JCT → 本牧JCT → B湾岸線 → 大黒JCT → 東京港トンネル → 辰巳JCT → 9号深川線 → 箱崎 → 江戸橋JCT
// CCW：その逆。連絡路（lane 名は sk＋キー）：HO・HI＝C1外回り・内回り→1号下り（CW の始まり）、UO・UI＝1号上り（CCW の終わり）→C1外回り・内回り、
// EO・EI＝6号上り（CW の終わり）→C1外回り・内回り、XO・XI＝C1外回り・内回り→6号下り（CCW の始まり）。
// 大黒PA：周回路 RING（反時計回り）と PI1（CW→PA）・PI2（CCW→PA）・PO1（PA→CW）・PO2（PA→CCW）
const SKT = decodeTerrain(SK.terrain);
const skLane = (k, opts = {}) => buildHighwayLane(`sk_${k}`, SK[k].road, { open: true, terrain: SKT, ...opts, extra: { lane: `sk${k}`, from: SK[k].from, fromS: SK[k].fromS, to: SK[k].to, toS: SK[k].toS, ...(opts.extra || {}) } });
export const SK_RAMPS = ['HO', 'HI', 'UO', 'UI', 'EO', 'EI', 'XO', 'XI'];
export const SK_PA_RAMPS = ['PI1', 'PI2', 'PO1', 'PO2'];
// 新山下 出口（SYO：CW → 南横浜タウン）・入口（SYI：南横浜タウン → CCW）。地上側の端は街路の上
export const SK_TOWN_RAMPS = ['SYO', 'SYI'];
alignSplitHeights([...['CW', 'CCW'].map((k) => ({ road: SK[k].road, hw: (i) => SK[k].road[i][5] ?? 3.25 })), ...[...SK_RAMPS, ...SK_PA_RAMPS].map((k) => ({ road: SK[k].road, hw: rampHw, ramp: true }))]);
export const SHINKAN = {
  terrain: SKT, places: SK.places, pa: SK.pa,
  // 本線の半幅：road[i][5]（B湾岸線は3車線 5.25m、ほかは2車線 3.25m）
  CW: skLane('CW', { hw: (i) => SK.CW.road[i][5] ?? 3.25 }), CCW: skLane('CCW', { hw: (i) => SK.CCW.road[i][5] ?? 3.25 }),
  RING: buildHighwayLane('sk_RING', SK.RING.road, { open: false, hw: 3.6, terrain: SKT, extra: { lane: 'skRING', pa: true } }),
};
for (const k of [...SK_RAMPS, ...SK_PA_RAMPS, ...SK_TOWN_RAMPS]) SHINKAN[k] = skLane(k, { hw: rampHw, extra: { ramp: true } });
// ---- 大黒PA の駐車場（周回路の内側。実在の大黒PA のように、駐車場の中に休憩施設と GS がある）----
// PA の座標：u＝長手方向（北東向き）・v＝南東向き。周回路の中心線は 半長 130・半幅 55・角の半径 40 の角の丸い長方形
const PAD = SK.pa, [pux, puz] = PAD.u, pvx = -puz, pvz = pux;
export const paXZ = (u, v) => [PAD.center[0] + pux * u + pvx * v, PAD.center[1] + puz * u + pvz * v];
export const PA_HEADING_U = Math.atan2(pux, puz); // +u を向く車の向き（car.h）
export const PA_LAYOUT = {
  building: { u: -15, v: -8, L: 64, D: 16 }, // 休憩施設（売店・パーツショップ・中古車店）。正面は +v 側
  gs: { u: 80, v: -4, L: 30, D: 16 }, // GS の屋根（給油機の島は屋根の中央を u 方向に）
  // 止まると案内が出る場所：shop＝休憩施設の正面、gs＝GS の屋根の下、quest＝依頼人が待つ所（休憩施設の南西）
  spots: { shop: { u: -15, v: 7, r: 14 }, gs: { u: 80, v: -4, r: 13 }, quest: { u: -84, v: -6, r: 10 } },
  // 照明の柱（背中合わせの駐車ますの間）
  poles: [-60, -20, 20, 60].map((u) => [u, 27]).concat([-40, 0].map((u) => [u, -31])),
  // 停まっている車 [駐車ますの列, 何番目のます, 頭の向き（+1＝+v／−1＝−v）, 車種, 色]。列は描画の駐車ます（C1World.buildPA）と同じ
  parked: [
    ['A', 5, 1, 'R34-GTR', 0x2a4b9b], ['A', 6, -1, '86-GR', 0xb8bec6], ['A', 9, 1, 'NSX-NA1', 0xc0141c], ['A', 22, 1, 'RX7-FD', 0xd8a417],
    ['A', 40, -1, 'R35-GTR', 0x2b2d31], ['A', 47, 1, 'EK9-CTR', 0xf2f2ee],
    ['B', 3, -1, '80-Supra', 0xe7e9ec], ['B', 14, -1, 'Z-32', 0x7b1e22], ['B', 15, 1, 'EVO-IX', 0xf2f2ee], ['B', 30, -1, 'S2K-AP', 0x1e1f22], ['B', 52, -1, 'R32-GTR', 0x3c3f44],
    ['C', 8, 1, 'WRX-IMP', 0x1b3d8f], ['C', 26, 1, 'RX7-FC', 0xb51a1a], ['C', 27, 1, 'AE86-LV', 0xeeeeea],
    ['D', 4, -1, '180-SX', 0x6a7078], ['D', 18, 1, 'R33-GTR', 0x4d5a66], ['E', 11, 1, 'BRZ-ZD', 0x2a62c9], ['F', 30, -1, 'SWIFT-S', 0xe0c000],
  ],
};
// 駐車ますの列（u0〜u1 に 2.6m 間隔。v0＝ますの入口側、v1＝奥）
export const PA_ROWS = { A: [-78, 78, 21, 27], B: [-78, 78, 33, 27], C: [-70, 70, 43, 49], D: [-62, 22, -25, -31], E: [-62, 22, -37, -31], F: [-72, 44, -43, -49] };
// 停まっている車の位置（PA の座標）：{ u, v（ますの中央）, dir, carId, color }
export const PA_PARKED = PA_LAYOUT.parked.map(([row, k, dir, carId, color]) => { const [u0, , v0, v1] = PA_ROWS[row]; return { u: u0 + 1.3 + 2.6 * k, v: (v0 + v1) / 2, dir, carId, color }; });
{
  // 走れる範囲：v=±15 の2本の線（u=-90〜90）から半径 40 の範囲の和＝周回路の中心線の角の丸い長方形（周回路とつながる。間に壁はない）
  const R0 = SK.RING.road[0], y = R0[2];
  const road = [[-90, -15], [90, -15], [90, 15], [-90, 15]].flatMap(([u0, v0], k, A) => {
    if (k === A.length - 1) return [[...paXZ(u0, v0), y, R0[3], R0[4]]];
    const [u1, v1] = A[k + 1], n = Math.ceil(Math.hypot(u1 - u0, v1 - v0) / 4);
    return Array.from({ length: n }, (_, j) => [...paXZ(u0 + ((u1 - u0) * j) / n, v0 + ((v1 - v0) * j) / n), y, R0[3], R0[4]]);
  });
  SHINKAN.LOT = buildHighwayLane('sk_LOT', road, { open: true, hw: 40, run: 0, terrain: SKT, extra: { lane: 'skLOT', lot: true, pa: true } });
  // 建物・給油機の島・柱は壁（障害物：線分＋半径）
  const L = PA_LAYOUT, B = L.building, G = L.gs, cap = (u0, v0, u1, v1, hw) => { const [ax, az] = paXZ(u0, v0), [bx, bz] = paXZ(u1, v1); return { ax, az, bx, bz, hw, y }; };
  SHINKAN.paBlocks = [
    cap(B.u - B.L / 2 + B.D / 2, B.v, B.u + B.L / 2 - B.D / 2, B.v, B.D / 2),
    cap(G.u - 9, G.v, G.u + 9, G.v, 0.9),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => cap(G.u + a * 13, G.v + b * 6, G.u + a * 13, G.v + b * 6, 0.35)),
    ...L.poles.map(([u, v]) => cap(u, v, u, v, 0.3)),
    // 停まっている車（車体の長さ方向の線分＋半幅）
    ...PA_PARKED.map(({ u, v, carId }) => { const c = CARS[carId], h = c.length / 2 - c.width / 2; return cap(u, v - h, u, v + h, c.width / 2 + 0.3); }),
  ];
}
// 止まると案内が出る場所（ワールド座標）
export function paSpot(name) { const p = PA_LAYOUT.spots[name], [x, z] = paXZ(p.u, p.v); return { x, z, r: p.r }; }
export const SHINKAN_LANES = ['CW', 'CCW', ...SK_RAMPS, 'RING', ...SK_PA_RAMPS, ...SK_TOWN_RAMPS, 'LOT'].map((k) => SHINKAN[k]);
// 本線の案内標識：JCT・名所の手前 300m（その本線で一番近い点）
for (const M of [SHINKAN.CW, SHINKAN.CCW]) {
  M.signs = SK.places.map(([name, x, z]) => { let bi = 0, bd = 1e18; for (let i = 0; i < M.n; i += 2) { const d = (M.x[i] - x) ** 2 + (M.z[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } } return bd < 600 ** 2 ? { name, s: M.s[bi], i: bi } : null; }).filter((g) => g && g.s > 400).sort((a, b) => a.s - b.s);
}
// 最高速度：B湾岸線 80km/h（本牧JCT〜辰巳JCT）、1号羽田線・K1横羽線・9号深川線 60km/h
for (const M of [SHINKAN.CW, SHINKAN.CCW]) {
  const sOf = (n) => M.signs.find((g) => g.name === n)?.s ?? 0, a = Math.min(sOf('本牧JCT'), sOf('辰巳JCT')), b = Math.max(sOf('本牧JCT'), sOf('辰巳JCT'));
  M.limitAt = (s) => (s > a && s < b ? 80 : 60);
}
SHINKAN.CW.signs.push({ name: 'fork', s: SHINKAN.CW.length - 120, board: '← C1 外回り 銀座・浜崎橋　　内回り 神田橋・竹橋 →' });
SHINKAN.CCW.signs.push({ name: 'fork', s: SHINKAN.CCW.length - 120, board: '← C1 外回り 霞が関　　内回り 汐留・銀座 →' });
for (const [M, at] of [[SHINKAN.CW, 'PI1'], [SHINKAN.CCW, 'PI2']]) M.signs.push({ name: '大黒PA', s: SK[at].fromS - 500, board: '大黒PA　500m' });
SHINKAN.CW.signs.push({ name: '新山下', s: SK.SYO.fromS - 400, board: '新山下 出口　400m　山下ふ頭・本牧ふ頭' });
for (const [k, side, board] of [['HO', 'c1_outer', '1号羽田線　羽田・横浜　300m'], ['HI', 'c1_inner', '1号羽田線　羽田・横浜　300m'], ['XO', 'c1_outer', '6号向島線・9号深川線　湾岸方面　300m'], ['XI', 'c1_inner', '6号向島線・9号深川線　湾岸方面　300m']]) {
  const C = CIRCUITS[side];
  C.signs.push({ name: k, s: (SK[k].fromS - 300 + C.length) % C.length, board });
}
// 1周のコース（TIME ATTACK）：本線 → 江戸橋JCT（または浜崎橋JCT）の連絡路 → C1 → 浜崎橋JCT（江戸橋JCT）の連絡路 → 本線の始まり
function skLoop(id, main, toC1, c1side, fromC1) {
  const C1L = CIRCUITS[c1side], road = [], hws = [];
  const add = (r, hw) => { for (const p of r) { const q = road[road.length - 1]; if (q && Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.8) continue; road.push(p); hws.push(hw); } };
  for (const p of SK[main].road) add([p], p[5] ?? 3.25); // 本線の半幅（B湾岸線は3車線）
  const a = SK[toC1].road; a.forEach((p, i) => add([p], rampHw(i, a.length)));
  const s0 = SK[toC1].toS, s1 = SK[fromC1].fromS, L = C1L.length;
  let start = 0; for (let i = 0; i < C1L.n; i++) if (C1L.s[i] > s0) { start = i; break; }
  for (let k = 0; k < C1L.n; k++) { const i = (start + k) % C1L.n, d = (C1L.s[i] - s0 + L) % L; if (d >= (s1 - s0 + L) % L) break; add([[C1L.x[i], C1L.z[i], C1L.y[i], C1L.kind[i], C1L.ground[i]]], 3.25); }
  const b = SK[fromC1].road; b.forEach((p, i) => add([p], rampHw(i, b.length)));
  const q = road[road.length - 1], f = road[0]; if (Math.hypot(q[0] - f[0], q[1] - f[1]) < 0.8) { road.pop(); hws.pop(); }
  const C = buildHighwayLane(id, road, { open: false, hw: (i) => hws[i], terrain: SKT, extra: { loop: true } });
  C.signs = [];
  for (const g of SHINKAN[main].signs) C.signs.push({ ...g });
  return C;
}
CIRCUITS.shinkan_cw = skLoop('shinkan_cw', 'CW', 'EO', 'c1_outer', 'HO');
CIRCUITS.shinkan_ccw = skLoop('shinkan_ccw', 'CCW', 'UI', 'c1_inner', 'XI');

// 走行ネットワーク：5号エリア（全6車線）／新環状エリア（全車線）／C1エリア（その車線＋連絡路の端）
const netCache = {};
export function shuto5Net() { return (netCache.s5 ||= makeNet('net_s5', [SHUTO5.U, SHUTO5.D, SHUTO5.UO, SHUTO5.UI, SHUTO5.DO, SHUTO5.DI])); }
export function shinkanNet() { if (!netCache.sk) { netCache.sk = makeNet('net_sk', SHINKAN_LANES); netCache.sk.blocks = SHINKAN.paBlocks; } return netCache.sk; } // 大黒PA の建物などは壁
export const C1_LINK_LEN = 220; // C1 エリアで走れる連絡路の長さ（合流側は終わりの、分岐側は始まりの 220m）
// C1 の各車線へ合流する連絡路／C1 の各車線から分かれる連絡路
export const C1_MERGES = { c1_outer: [SHUTO5.UO, SHINKAN.UO, SHINKAN.EO], c1_inner: [SHUTO5.UI, SHINKAN.UI, SHINKAN.EI] };
export const C1_DIVERGES = { c1_outer: [SHUTO5.DO, SHINKAN.HO, SHINKAN.XO], c1_inner: [SHUTO5.DI, SHINKAN.HI, SHINKAN.XI] };
export function c1Net(side) {
  if (netCache[side]) return netCache[side];
  const C = CIRCUITS[side];
  const tails = C1_MERGES[side].map((inn) => { const t = sliceLane(inn, inn.length - C1_LINK_LEN, inn.length, `${inn.id}_tail`); t.lane = inn.lane; return t; });
  const heads = C1_DIVERGES[side].map((out) => { const h = sliceLane(out, 0, C1_LINK_LEN, `${out.id}_head`); h.lane = out.lane; return h; });
  return (netCache[side] = makeNet(`net_${side}`, [C, ...tails, ...heads]));
}

// 片道の車線を AI が走るための経路（TougePath と同じインターフェース。テスト・確認用）
export class LanePath {
  constructor(C, corridor = null) {
    for (const k of ['project', 'posAt', 'buildRacingLine', 'normal']) if (!LanePath.prototype[k]) LanePath.prototype[k] = TougePath.prototype[k];
    this.open = true; this.laps = 1; this.name = C.id; this.C = C;
    const n = (this.n = C.n);
    this.x = Float32Array.from(C.x); this.z = Float32Array.from(C.z); this.y = Float32Array.from(C.y);
    this.hw = Float32Array.from(C.hw); this.s = Float32Array.from(C.s); this.extra = new Float32Array(n);
    this.tx = Float32Array.from(C.tx); this.tz = Float32Array.from(C.tz);
    this.length = C.length; this.startS = 0; this.finishS = C.length; this.raceLen = C.length;
    this.sectorBounds = [C.length / 3, (C.length * 2) / 3];
    this.corridor = corridor || circuitCorridor(C);
    this.corners = [];
    this.buildRacingLine();
  }

  // 首都高は両側が壁なので控えめに
  speedProfile(spec, skill) { const v = TougePath.prototype.speedProfile.call(this, spec, skill); for (let i = 0; i < v.length; i++) v[i] *= 0.88; return v; }
}

// 車線 C の距離 s の位置と向き
export function lanePose(C, s) {
  s = C.open ? Math.max(0, Math.min(C.length - 0.01, s)) : ((s % C.length) + C.length) % C.length;
  let lo = 0, hi = C.n - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (C.s[m] <= s) lo = m; else hi = m - 1; }
  const j = C.open ? Math.min(C.n - 1, lo + 1) : (lo + 1) % C.n;
  const seg = (j === 0 ? C.length : C.s[j]) - C.s[lo], t = seg > 0 ? (s - C.s[lo]) / seg : 0;
  return { x: C.x[lo] + (C.x[j] - C.x[lo]) * t, z: C.z[lo] + (C.z[j] - C.z[lo]) * t, h: Math.atan2(C.tx[lo], C.tz[lo]), y: C.y ? C.y[lo] + (C.y[j] - C.y[lo]) * t : null };
}

