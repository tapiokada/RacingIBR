// AIドライバー（レース用 / 街流し用）
import { steerLimit, BRAKE_SYSTEM, STEER, compK } from './physics/vehicle.js';
import { NODES, townRoadBetween, laneOffset, roadPolyline } from './data/map.js';
import { NRING_LEARN } from './data/nring_learn.js';
import { planProfile, brakeShare, offsetCornerV, offsetEnvelope } from './aiplan.js';
import { carLimits } from './physics/limits.js';
import { narrow } from './physics/racingline.js';

const polyCache = new Map();
function cachedPoly(r) { if (!polyCache.has(r)) polyCache.set(r, roadPolyline(r)); return polyCache.get(r); }

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const G_ACC = 9.81;
const WALL_LOOK = 0.5, WALL_K = 1.5; // 壁へ向かう横の速さの先読み[s]と、越える分に対する目標の戻し量の倍率（RaceAI.update）
const LPOK = (ai, line) => ai.laneK != null && !line; // 車線の中央をたどる（ultraSteer）

// 立体交差の上下など、別の高さの道にいる車か。高さの差が 2m を越えても、坂の先の同じ道の車なら false（高さの差だけで見ると、坂では 30m 手前まで前の車が見えず、減速せずに追突した）。
// 同じ道：その車の所の路面の高さに合い、道なりの距離が直線の距離と大きく違わない
export function otherLevel(path, car, pr, o, hint = -1) {
  const dy = Math.abs((o.y || 0) - (car.y || 0));
  if (dy <= 2) return false;
  if (!path.y) return true;
  const p = path.project(o.x, o.z, hint);
  if (Math.abs((o.y || 0) - path.y[p.i]) > 2.5) return true;
  let ds = Math.abs(p.s - pr.s); if (!path.open) ds = Math.min(ds, path.length - ds);
  return ds > Math.hypot(o.x - car.x, o.z - car.z) * 1.5 + 30;
}

export function steerToward(car, tx, tz) {
  const dx = tx - car.x, dz = tz - car.z;
  const f0 = Math.sin(car.h), f1 = Math.cos(car.h);
  const u = dx * f0 + dz * f1;
  const v = dx * -f1 + dz * f0;
  const ld2 = Math.max(4, dx * dx + dz * dz);
  const kappa = (2 * v) / ld2;
  let delta = Math.atan(car.L * kappa);
  if (u < 0) delta = Math.sign(v || 1) * car.spec.steerLock;
  const speed = car.speed;
  const lim = steerLimit(car.spec, car.L, speed);
  return clamp(delta / lim, -1, 1);
}

// ---- AI レベル（CommonSetting の「AIレベル」）----
// easy（初級）：アクセル・ブレーキの開度を低く保ち（早めにゆっくりブレーキ）、ラインにゆっくり揺らぐランダムなずれを入れる
// mid（中級）：これまでの AI（道の端から約 2.1〜2.2m 内側までを使う最小曲率に近いライン）
// pro（上級）：アウト・イン・アウト。サーキットで道幅いっぱい（端から約 1.45m）を使い、外から入ってイン側の縁石をかすめ外へ立ち上がる、
//   半径の大きい最小曲率ラインを走る（はらんだら切り増し・アクセルを戻し、滑り始めたらブレーキを抜く）。壁に囲まれた道（首都高・街・峠・ニュル北コース）では中級と同じ
export const AI_LEVELS = ['easy', 'mid', 'pro', 'special', 'super'];
export const AI_LEVEL_NAME = { easy: '初級', mid: '中級', pro: '上級', special: '特級', super: '超級' };
// 特級・超級（ultra 系）：ニュル24h 専用の新しいハンドル操作とライン。特級は目標速度を抑えて中級より約 5% 速い、超級は抑えない（約 10% 速い）
export const ULTRA_LEVELS = ['special', 'super'];
let aiLevel = 'mid';
const COLD_EXP = 0.5; // 冷えたタイヤで目標速度を下げる度合い（温度によるグリップ倍率の何乗か）
const COLD_REF = 0.95; // 温度によるグリップ倍率がこれ以上なら温まっているとみなす（後輪は走っていても適温の下限より少し低いところで落ち着くので、そこまでは今までどおり）
export function setAiLevel(l) { if (l === 'ultra') l = 'special'; if (AI_LEVELS.includes(l)) aiLevel = l; } // 'ultra'：以前の「超上級」（＝特級）
export function getAiLevel() { return aiLevel; }
export const AI_EASY = { throttle: 0.6, brake: 0.45, skill: 0.85, wander: 0.45 }; // 初級：開度の上限、目標速度の腕前の係数、ラインのずれ（道の余裕に対する割合）
// 上級のライン：同じ経路を元に、ラインだけ引き直したもの（経路ごとにキャッシュ）。
// サーキット・街のコース：最小曲率ライン（曲率の2乗の和が最小になる線＝アウトから入ってインの縁石をかすめ、アウトへ立ち上がる）を
// 勾配法で求める（道の端から PRO_EDGE m まで。カルッセルのバンクなど決まった線はそのまま）。峠・首都高・街（両側が壁）は中級と同じ
const PRO_EDGE = 1.45;
// lo/hi：点ごとの横の範囲（省略時は ±(道幅の半分 − edge)）。init：初期の線（省略時は今のライン）。ks・iters：粗い間隔→細かい間隔と各回の繰り返し数
export function minCurvatureOffsets(path, edge = PRO_EDGE, closed = !path.open, edgeAt = null, lo = null, hi = null, init = null, ks = [16, 8, 4, 2], iters = 1500) {
  const n = path.n, off = Float64Array.from(init || path.lineOff), nx = new Float64Array(n), nz = new Float64Array(n);
  for (let i = 0; i < n; i++) { const [a, b] = path.normal(i); nx[i] = a; nz[i] = b; }
  const fixed = new Uint8Array(n);
  if (path.forceOff) for (let i = 0; i < n; i++) if (!Number.isNaN(path.forceOff[i])) { fixed[i] = 1; off[i] = path.forceOff[i]; }
  if (!closed) { fixed[0] = fixed[n - 1] = 1; }
  const lim = (i) => Math.max(0, path.hw[i] - (edgeAt ? edgeAt(i) : edge));
  const px = new Float64Array(n), pz = new Float64Array(n), dx = new Float64Array(n), dz = new Float64Array(n);
  const at = (i) => (closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i)));
  // 粗い間隔（16点）から細かく（2点）：曲率 ≒ 2階差分。E = Σ|p[i-k] − 2p[i] + p[i+k]|² の勾配で offset を動かす
  if (lo) for (let i = 0; i < n; i++) if (!fixed[i]) off[i] = Math.max(lo[i], Math.min(hi[i], off[i]));
  for (const k of ks) {
    for (let it = 0; it < iters; it++) {
      for (let i = 0; i < n; i++) { px[i] = path.x[i] + nx[i] * off[i]; pz[i] = path.z[i] + nz[i] * off[i]; }
      for (let i = 0; i < n; i++) { const a = at(i - k), b = at(i + k); dx[i] = px[a] - 2 * px[i] + px[b]; dz[i] = pz[a] - 2 * pz[i] + pz[b]; }
      for (let i = 0; i < n; i++) {
        if (fixed[i]) continue;
        const a = at(i - k), b = at(i + k);
        const gx = dx[a] - 2 * dx[i] + dx[b], gz = dz[a] - 2 * dz[i] + dz[b];
        const L = lim(i), o = off[i] - 0.05 * (gx * nx[i] + gz * nz[i]);
        off[i] = lo ? Math.max(lo[i], Math.min(hi[i], o)) : Math.max(-L, Math.min(L, o));
      }
    }
  }
  return off;
}
// 最小曲率の線は、最後の段（2点おき）で偶数番目と奇数番目の点が別々に動き、隣どうしで ±0.4m ほどジグザグに残る
// （先読み点へ向けて切るハンドルでは目立たないが、ラインの向きから切るハンドル（ultraSteer）では1点ごとに左右へ振れる）。隣の点と平均してならす
function smoothOffsets(path, off, passes = 3) {
  const n = path.n, closed = !path.open, out = Float64Array.from(off), tmp = new Float64Array(n);
  const fixed = (i) => (path.forceOff && !Number.isNaN(path.forceOff[i])) || (!closed && (i === 0 || i === n - 1));
  for (let k = 0; k < passes; k++) {
    for (let i = 0; i < n; i++) {
      if (fixed(i)) { tmp[i] = out[i]; continue; }
      const a = closed ? (i - 1 + n) % n : Math.max(0, i - 1), b = closed ? (i + 1) % n : Math.min(n - 1, i + 1);
      tmp[i] = (out[a] + 2 * out[i] + out[b]) / 4;
    }
    out.set(tmp);
  }
  return out;
}
const proPaths = new WeakMap(), proPathsRaw = new WeakMap(); // Raw：ならさない線（計算した目標速度を使わない AI：ライセンス試験の他車など、試験を作ったときの線）
// 上級のラインを使える経路か：サーキット（コースの外がランオフ）だけ。首都高・街・峠（両側が壁・ガードレールで道幅が狭い）は中級と同じ走り
// 北コース（ガードレールに囲まれた狭い区間 zone=1 を含むコース）は首都高・峠と同じ扱い：道幅いっぱいのラインは壁に当たる
// 街道コース（南横浜・尼崎：path.smooth）は、走行ライン自体が最小曲率のなめらかな線なので使わない（proPath だと 4〜8% 遅かった）
export function proCapable(path) { return !!(path.circuit && path.C && !path.smooth && !path.C.highway && !(path.C.zone && path.C.zone.some((z) => z === 1)) && path.buildRacingLine && path.lineOff); }
// 特級・超級を使えるコース（まずはニュル24時間耐久コースだけ）
// ニュル（長いコース・混走の台数が多い）：遠い車を見ない・射影は前回の点から探す（全体を探す射影が重い）
const NR_CULL = (path) => !!(path.C && /^nring/.test(path.C.id));
export function ultraCapable(path) { return !!(path.C && /^nring_24h/.test(path.C.id)); }
// 特級・超級のライン：上級と同じ最小曲率ライン。ただし北コースの区間（zone=1：路肩のすぐ外がガードレール）は道の端から ULTRA_EDGE_NS m まで
// 特級の目標速度の倍率（ライン追従と広いラインだけで中級より約 9〜10% 速くなるので、狙いの「上級（ニュル24h では中級）より約 5% 速い」に抑える）
const ULTRA_EDGE_NS = 1.45; // 段階1 では 2.5m。新しいハンドル操作ではラインからのずれが平均 0.2m なので、GP 区間と同じ 1.45m まで使っても壁に当たらない（1周 −2.1%）
export const ULTRA_V_K = { special: +(globalThis.process?.env?.ULTRA_K || 0.91), super: 1.0 };
const ultraPaths = new WeakMap(), ultraPathsRaw = new WeakMap();
export function ultraPath(path, smooth = true) {
  const M = smooth ? ultraPaths : ultraPathsRaw;
  let p = M.get(path);
  if (!p) {
    p = Object.create(path);
    const Z = path.C.zone;
    const off = minCurvatureOffsets(path, PRO_EDGE, !path.open, (i) => (Z && Z[i] === 1 ? ULTRA_EDGE_NS : PRO_EDGE));
    p.forceOff = Float32Array.from(smooth ? smoothOffsets(path, off) : off);
    p.frictionCircle = true;
    p.buildRacingLine();
    M.set(path, p);
  }
  return p;
}
// 段階3（超級・ニュル24h）：ライバルごとに学習した区間（LEARN_SEG m）ごとの目標速度の倍率 f を掛け、
// ブレーキの効き（元の目標速度の最大の減速度の 0.9 倍）で後ろ向きにつなぎ直す（倍率を上げた区間の手前でブレーキを始められるように）。
// tools/nring_learn.mjs と同じ計算
export const LEARN_SEG = 100;
export function learnedFactors(courseId, rid) {
  const t = NRING_LEARN[courseId]?.[rid];
  if (!t) return null;
  const b = typeof atob === 'function' ? atob(t) : Buffer.from(t, 'base64').toString('binary');
  return Float64Array.from(b, (c) => 0.8 + c.charCodeAt(0) / 500); // 0.8〜1.31 を 1/500 刻み
}
export function encodeFactors(f) {
  const s = String.fromCharCode(...Array.from(f, (x) => Math.max(0, Math.min(255, Math.round((x - 0.8) * 500)))));
  return typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64');
}
export function applyFactors(prof0, path, f) {
  const n = path.n, v = new Float32Array(n);
  let aBrake = 0;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, ds = path.lseg[i] || 2; aBrake = Math.max(aBrake, (prof0[i] ** 2 - prof0[j] ** 2) / (2 * ds)); }
  aBrake *= 0.9;
  for (let i = 0; i < n; i++) v[i] = Math.min(95, prof0[i] * f[Math.floor(path.s[i] / LEARN_SEG) % f.length]);
  for (let pass = 0; pass < 2; pass++) for (let k = n - 1; k >= 0; k--) { const j = (k + 1) % n; v[k] = Math.min(v[k], Math.sqrt(v[j] * v[j] + 2 * aBrake * (path.lseg[k] || 2))); }
  return v;
}
// 段階4（特級・超級の追い抜き）：ライン候補。第1候補＝そのコースの最速ライン（ultraPath）。第2・第3候補＝第1候補から左・右へ
// 少なくとも OVT_G m 離れた範囲で曲率が最小の線（前の車が第1候補を走っていても横に並べる線）。離れられない所（第1候補が道の端に寄っている所）は道の端
export const OVT_G = 2.8;
export let OVERTAKE_ON = globalThis.process?.env?.OVT !== '0'; // 特級・超級（24h コース）で使う。tools では OVT=0 で切
export function setOvertake(on) { OVERTAKE_ON = !!on; }
const ovtCache = new WeakMap();
export function overtakeLines(L1) {
  let c = ovtCache.get(L1);
  if (c) return c;
  const n = L1.n, Z = L1.C?.zone, edge = (i) => (Z && Z[i] === 1 ? ULTRA_EDGE_NS : PRO_EDGE);
  const lim = (i) => Math.max(0, L1.hw[i] - edge(i));
  const mk = (side) => {
    const lo = new Float64Array(n), hi = new Float64Array(n), init = new Float64Array(n), sep = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = L1.lineOff[i] + side * OVT_G, L = lim(i);
      if (side < 0) { lo[i] = -L; hi[i] = Math.max(-L, Math.min(L, a)); } else { hi[i] = L; lo[i] = Math.min(L, Math.max(-L, a)); }
      init[i] = Math.max(lo[i], Math.min(hi[i], a));
    }
    const p = Object.create(L1);
    p.forceOff = Float32Array.from(minCurvatureOffsets(Object.getPrototypeOf(L1), PRO_EDGE, !L1.open, null, lo, hi, init, [4, 2], 400)); // 元の経路（決まった線はカルッセルだけ）
    p.frictionCircle = true; p.buildRacingLine();
    for (let i = 0; i < n; i++) sep[i] = Math.abs(p.lineOff[i] - L1.lineOff[i]); // 第1候補との横の間隔
    p.sep = sep; p.side = side;
    return p;
  };
  c = [mk(-1), mk(1)];
  ovtCache.set(L1, c);
  return c;
}
// 相手の車（spec）が第1候補を走ったときの目標速度と累積時間（追い抜きの見積もり用。経路と車ごとにキャッシュ）
const oppCache = new WeakMap();
function oppTimes(path, spec) {
  let m = oppCache.get(path); if (!m) oppCache.set(path, (m = new WeakMap()));
  let r = m.get(spec);
  if (!r) {
    const v = path.speedProfile(spec, 0.92), T = new Float64Array(path.n + 1);
    for (let i = 0; i < path.n; i++) T[i + 1] = T[i] + (path.lseg[i] || 2) / Math.max(3, v[i]);
    r = { v, T }; m.set(spec, r);
  }
  return r;
}
export function proPath(path, smooth = true) {
  if (!proCapable(path)) return path;
  const M = smooth ? proPaths : proPathsRaw;
  let p = M.get(path);
  if (!p) {
    p = Object.create(path);
    // 求めた線を「決まった線」として渡し、ライン上の距離・曲率・目標速度の元を引き直す
    const off = minCurvatureOffsets(path);
    p.forceOff = Float32Array.from(smooth ? smoothOffsets(path, off) : off);
    p.frictionCircle = true; // 曲がりながらのブレーキは横に使う分だけ減速度を落とす
    p.buildRacingLine();
    M.set(path, p);
  }
  return p;
}

// 車線の中央の横の位置（+ が右）：幅員 2hw を 3.25m 前後の車線に分け、左から k 番目（車線が少なければ一番右の車線）
export function laneLat(hw, k) {
  const n = Math.max(1, Math.round((2 * hw) / 3.25)), w = (2 * hw) / n;
  return -hw + w * (Math.min(k, n - 1) + 0.5);
}

// 車線の中央を「決まった線」にした経路（proPath と同じ作り方。ハンドルは ultraSteer でこの線をたどる。目標速度もこの線で求める）
const lanePaths = new WeakMap();
export function lanePath(path, k) {
  let m = lanePaths.get(path); if (!m) lanePaths.set(path, (m = new Map()));
  let p = m.get(k);
  if (!p) {
    // 線・線上の距離・曲率を直接作る（buildRacingLine は経路の種類で作り方が違い、新環状などの LanePath は forceOff を見ない）
    p = Object.create(path);
    const n = path.n, wrap = (i) => (path.open ? Math.max(0, Math.min(n - 1, i)) : ((i % n) + n) % n);
    const off = (p.lineOff = Float32Array.from(path.hw, (hw) => laneLat(hw, k)));
    p.lx = new Float32Array(n); p.lz = new Float32Array(n); p.lseg = new Float32Array(n); p.curv = new Float32Array(n);
    for (let i = 0; i < n; i++) { const [rx, rz] = path.normal(i); p.lx[i] = path.x[i] + rx * off[i]; p.lz[i] = path.z[i] + rz * off[i]; }
    for (let i = 0; i < n; i++) { const j = wrap(i + 1); p.lseg[i] = Math.hypot(p.lx[j] - p.lx[i], p.lz[j] - p.lz[i]); }
    for (let i = 0; i < n; i++) {
      let a = i, b = i, da = 0, db = 0;
      while (da < 7 && wrap(a - 1) !== a && wrap(a - 1) !== wrap(i + 1)) { a = wrap(a - 1); da += p.lseg[a]; }
      while (db < 7 && wrap(b + 1) !== b && wrap(b + 1) !== wrap(i - 1)) { db += p.lseg[b]; b = wrap(b + 1); }
      const ax = p.lx[i] - p.lx[a], az = p.lz[i] - p.lz[a], bx = p.lx[b] - p.lx[i], bz = p.lz[b] - p.lz[i];
      const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
      p.curv[i] = la && lb ? Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / ((la + lb) / 2) : 0; // 右旋回が正（buildRacingLine と同じ）
    }
    m.set(k, p);
  }
  return p;
}

// レースAI
// opts.level：'easy'|'mid'|'pro'（省略時は CommonSetting の AI レベル）
// opts.margin：他車との横の間隔の余裕[m]（性格：攻撃的0.35〜慎重1.4、標準0.8）
// opts.mistakes：ミスをするか（タイムランキングの計算では false）
let AI_NO = 0;
// ---- 第6段階 第2章：相手の車に対して自分の車が何で勝っているか（追い抜きの仕掛け方と場所を決める） ----
// パワーで勝る → 直線と立ち上がり（スリップストリームから早めに横へ出る・前のコーナーは立ち上がり重視）
// 軽い・ブレーキで勝る → ブレーキング（ブレーキの手前で詰めてイン側へ。遅らせたブレーキを強めに）
// グリップで勝る → コーナーの中（中速のコーナーで、速く回れる分だけ横へ出て並ぶ）
// 点数（自分 ÷ 相手 − 1）：straight＝最高速（出力 ÷ 空気抵抗の 1/3 乗：質量によらない）＋立ち上がりの加速（出力 ÷ 質量）の半分、
// corner＝計画の横G（物理で測った限界 × 計画の余裕：腕前も入る）、brake＝計画の減速度のうちグリップで説明できない分＋軽さ（1 − 質量比）。
// いちばん大きい点数が ADV_MIN 未満（ほぼ同じ車）ならブレーキング（ふつうの駆け引き：スリップから横へ出てブレーキ勝負）
export const ADV_MIN = 0.03;
// 何で勝っているか（carAdvantage の type）ごとの仕掛け方の数値（第6段階 第3章：ばらばらに書いていた分を 1 つの表へ）
// hp：ヘアピンへのダイブに出る車間（車長の何倍まで詰めていれば）　bk：ブレーキの区間で後ろにつく車間の上乗せ[s]（bkLong：この先が 150m 以上の直線のとき）
// brk：きついコーナーの手前のブレーキ勝負（go・ダイブ）へ出るか（パワーで勝つ車は出ない：直線で並ぶ）　cor：コーナーの中で並びにいくか（cornerGo）
// long：150m 以上の直線ではブレーキの 4 秒手前から出る　ovBrk：ブレーキを始める所で要る並び（鼻先が相手の鼻先より何車長前か＋1。null は見ない：パワーの車は 1.2）
// late：遅らせたブレーキの上乗せ（計画の減速度の余裕に足す分・限界の何倍まで。null は腕前で決めるふつうの値）
const ADV = {
  straight: { hp: 0.3, bk: 0.08, bkLong: 0.06, brk: false, cor: false, long: true, ovBrk: 1.2, late: null },
  brake: { hp: 0.5, bk: 0.04, bkLong: 0.04, brk: true, cor: false, long: false, ovBrk: null, late: [0.07, 0.975] },
  corner: { hp: 0.3, bk: 0.04, bkLong: 0.04, brk: true, cor: true, long: false, ovBrk: null, late: null },
};
const DEF_MRG = { lat: 0.95, brk: 0.9 }; // 相手がプレイヤー（計画の余裕が無い）のとき
export function carAdvantage(mySpec, myM, oSpec, oM) {
  const Lm = carLimits(mySpec), Lo = carLimits(oSpec), mm = myM || DEF_MRG, om = oM || DEF_MRG;
  const top = (s) => Math.cbrt(s.maxPowerPS / Math.max(0.1, s.cd * s.area)), acc = (s) => s.maxPowerPS / s.mass;
  const dTop = top(mySpec) / top(oSpec) - 1, dAcc = acc(mySpec) / acc(oSpec) - 1;
  const dG = (mm.lat * Lm.aLat(25)) / (om.lat * Lo.aLat(25)) - 1, dB = (mm.brk * Lm.aBrk(30)) / (om.brk * Lo.aBrk(30)) - 1, dM = 1 - mySpec.mass / oSpec.mass;
  const sc = { straight: dTop + 0.5 * dAcc, brake: dB - Math.max(0, dG) + dM, corner: dG };
  let type = 'brake', best = ADV_MIN;
  for (const k of ['straight', 'corner', 'brake']) if (sc[k] > best) { best = sc[k]; type = k; }
  return { type, sc };
}

export class RaceAI {
  constructor(car, path, skill = 0.85, opts = {}) {
    this.level = opts.level || aiLevel;
    if (this.level === 'ultra') this.level = 'special';
    if (ULTRA_LEVELS.includes(this.level) && !ultraCapable(path) && !(opts.ultraAny && proCapable(path))) this.level = 'pro'; // 特級・超級はまずニュル24h だけ。ほかのコースでは上級（ultraAny：ライセンス試験のお手本はつくばでも超級）
    const canPlan = opts.plan !== false && (globalThis.__aiPlan ?? true) && (!!opts.hwPlan || (!!path.circuit && !path.C?.highway)); // hwPlan：バトルの相手（rivalbattle.js の spBattleAI・raceBattleAI）。首都高・街・峠・ニュルでも、計算した目標速度で走る（下）
    if (this.level === 'pro') { if (proCapable(path)) path = proPath(path, canPlan); else this.level = 'mid'; }
    this.ultra = ULTRA_LEVELS.includes(this.level);
    if (this.ultra) path = ultraPath(path, canPlan);
    this.lastSt = 0;
    this.car = car; this.path = path; this.skill = skill;
    car.aiNo ??= ++AI_NO; // 並んで止まったときの譲る順（下）
    this.runT = 0;
    this.hazardOn = !!opts.hazard; // 止まった・スピンした車への対応（早めの減速・後ろへの伝達・横をゆっくり抜ける・少し下がる）。サーキットのレースウィークエンドだけ
    // 初級はブレーキを AI_EASY.brake までしか踏まないので、その分だけ早めにブレーキを始める目標速度にする
    this.profile = this.level === 'easy' ? path.speedProfile({ ...car.spec, brakeTorque: car.spec.brakeTorque * AI_EASY.brake }, skill * AI_EASY.skill) : path.speedProfile(car.spec, skill);
    if (this.ultra) { const k = ULTRA_V_K[this.level]; for (let i = 0; i < this.profile.length; i++) this.profile[i] *= k; }
    // サーキットの中級・上級：車の限界（横G・減速G を物理で測ったもの）からコーナーの速さとブレーキポイントを計算し、少し余裕を持たせた目標速度（aiplan.js）。
    // ペダルはブレーキポイントで要る減速度から踏む量を決め、ハンドルはラインの曲がりから前もって切る（ultraSteer）
    // 初級は限界から大きく余裕（1 周で中級より 1 割ほど遅い）、特級・超級は限界のすぐ手前まで（planMargins）
    if (canPlan && !path.y) path.y = new Float32Array(path.n); // 街のコースには高低のデータが無い（平ら）。計画は勾配を見る
    this.planned = canPlan; this.fullBrake = opts.fullBrake !== false;
    if (this.planned) { const P = planProfile(path, car.spec, skill, this.level, opts.planS ? { sMax: opts.planS } : {}); this.profile = P.v; this.lim = P.L; this.mrg = P.M; this.kS = P.k; this.P = P; car.sportShift = true; }
    // 第6段階 A1：止まった・ずっと遅い車を、自分の進む線の上で 3 秒以上前に見つけて避ける（scanOn）。サーキットの計算した目標速度で走る AI は、
    // レースウィークエンド（hazardOn）でなくても使う（練習走行・バトル・トラックデイでも止まった車の後ろで止まらない）。ニュルの混走は今までどおり（closeBrake）
    this.scanOn = this.hazardOn || (opts.scan ?? (this.planned && !NR_CULL(path)));
    // 第6段階 B1〜B6：追い抜きの駆け引き（スリップストリームから横へ出る・ブレーキ勝負・立ち上がり重視・並んで回る・守り）。サーキットの中級・上級（計算した目標速度）だけ。
    // 特級・超級（ニュル24h の追い抜きの計画）と初級は今までどおり
    this.craft = opts.craft ?? (this.planned && !this.ultra && this.level !== 'easy' && (!!opts.hwPlan || !NR_CULL(path)));
    this.atk = null; this.defT = 0; this.defCorner = -1; this.lateOn = false; this.latV = 0; this.prevLat = null;
    // 超級：ライバルごとに学習した目標速度（opts.rid：ライバルの id。学習していない車はそのまま。計算した目標速度で走るときは使わない）
    if (this.level === 'super' && !this.planned && opts.rid && opts.learn !== false) { const f = learnedFactors(path.C.id, opts.rid); if (f) { this.profile = applyFactors(this.profile, path, f); this.learned = true; } }
    // 段階4：追い抜き（ライン候補・それぞれの目標速度・ライン上の累積時間）
    this.ovtOn = this.ultra && (opts.overtake ?? OVERTAKE_ON);
    if (this.ovtOn) {
      this.cands = overtakeLines(path);
      const k = ULTRA_V_K[this.level];
      this.cProf = this.cands.map((p) => { if (this.planned) return planProfile(p, car.spec, skill, this.level).v; const v = p.speedProfile(car.spec, skill); for (let i = 0; i < v.length; i++) v[i] *= k; return v; });
      const cum = (v, p) => { const T = new Float64Array(p.n + 1); for (let i = 0; i < p.n; i++) T[i + 1] = T[i] + (p.lseg[i] || 2) / Math.max(3, v[i]); return T; };
      this.T1 = cum(this.profile, path); this.Tc = this.cProf.map((v, j) => cum(v, this.cands[j]));
      this.plan = null; this.planT = 0; this.retreat = null;
    }
    this.wander = 0; this.wanderTo = 0; this.wanderT = 0; // 初級：ラインのランダムなずれ（ゆっくり動く）
    this.hint = -1; this.offset = 0; this.offTarget = 0;
    this.avoidSide = new WeakMap(); // 回避の相手ごとに選んだ側（-1 / 1）
    this.avoidT = new WeakMap(); // 回避の相手ごとに、最後に回避した時刻（clockT）
    this.stuck = 0; this.reverseT = 0;
    this.sideHeld = false;
    this.sideCheck = false; // 横の確認（上の説明）を、ニュル以外でもする（青旗の試験のお手本）
    this.holdLat = null; // 外から指定する横の位置（青旗で譲る）
    this.laneK = null; // 走る車線（左から 0, 1, …。首都高を流しているライバル。null：ライン取りどおり）
    this.boost = 1;
    // spAttack（SP バトルで抜き返しにいく相手だけ。第5段階 #36）：①抜く側を、前の車の今の位置で選ぶ（この先のラインへ寄ってくる分を見ると、2車線の首都高では
    // どちらの側も「入らない」になり、中級は前の車を抜けなかった）②横の位置をコースの中心から測って保つ（ラインの横の流れにつられて並んだ車へ寄り、自分から下がっていた）
    // ③横の間隔の余裕（margin）を 0.4m までに詰め、横へ出るときは白線の近くまで寄る（下の lim）④もう横にずれきっていれば後ろで待たない⑤横の位置は holdLat（ほかの車を避ける判断より優先。速さの制限＝追突しない判断はそのまま）
    // ⑦後ろにつく間隔を詰める ⑧並んだときに下がるのは、実際の横の間隔が車幅＋0.2m を切ったときだけ（道の端の手前の位置で測ると、白線の近くで並んでいても下がっていた）
    this.spAttack = false;
    this.margin = opts.margin ?? 0.8;
    this.vmax = opts.vmax ?? Infinity; // 速度の上限[m/s]（首都高の巡航・バトル前の自動走行）
    // ミスの起こりやすさ（コーナー1つあたり）：腕が上がるほど減り、トップクラス（0.955以上）はほぼゼロ
    this.mistakeRate = opts.mistakes === false ? 0 : clamp((0.955 - skill) * 1.6, 0, 0.22);
    this.mistake = null; // { type: 'late'|'throttle', until, apex }
    this.cornerSeen = -1;
    this.rand = opts.rand || Math.random;
    // チームメイト（交代したときのゼロたち）：評価のスピード → 目標速度の倍率（paceK）。ミスは時間を失う形（mistakeLoss：コースをはみ出して減速する）
    if (opts.paceK && opts.paceK !== 1) for (let i = 0; i < this.profile.length; i++) this.profile[i] *= opts.paceK;
    this.mistakeLoss = !!opts.mistakeLoss;
    // レースの駆け引き（A4。本編のサーキットレースのライバル）：周ごとのペースのばらつき、後ろに迫られたときのミス、スタートの反応のばらつき
    if (opts.racecraft) {
      const r = this.rand;
      this.rc = {
        sigma: clamp((1 - skill) * 0.08, 0.003, 0.01), // 1周のペースのばらつき（σ。腕前 0.85 で 1%、0.97 で 0.3%）
        pace: 1, lastI: -1,
        form: 1 + clamp(Math.sqrt(-2 * Math.log(Math.max(1e-6, r()))) * Math.cos(2 * Math.PI * r()), -2.5, 0.3) * clamp((1 - skill) * 0.1, 0.005, 0.012), // その日の調子（レースを通した速さ。σ 0.5〜1.2%。速い側は +0.3σ まで：限界を超えて壁に当たる）
        react: 0.15 + 0.3 * r() * clamp((1 - skill) * 8, 0.4, 1), // スタートの反応 0.15〜0.45 秒（腕の良い人ほど短め）
        rate: clamp((0.99 - skill) * 1.0, 0.02, 0.1), // コーナーでミス（はらむ）をする確率
      };
    }
    car.aiMrg = this.mrg || null; // ほかの AI が、この車との差（carAdvantage）を見る
    car.aiProf = this.profile; // ほかの AI がこの車の遅さ（odd）をこの車自身の目標速度で見る
  }

  // タイヤの減り・温度で目標速度に掛ける倍率（RacePlanAI も使う）。計算した目標速度で走るお手本（wearSlow=false）も、冷えたタイヤの分は落とす（減りの分は落とさない）。sw：ストリートタイヤの摩耗（耐久・ARCADE。温度は 1）
  tyreK() {
    const car = this.car;
    if (!(car.rt || car.sw) || !(this.wearSlow !== false || this.planned)) return 1;
    const rt = car.rt || car.sw, gw = this.wearSlow === false ? 1 : Math.min(1, 0.01 + Math.min(...rt.life.map((l) => rt.wearGrip(l)))), gt = Math.min(1, Math.min(...rt.T.map((T) => rt.tempGrip(T))) / COLD_REF);
    return Math.sqrt(gw) * Math.pow(gt, COLD_EXP);
  }

  update(dt, others = []) {
    const car = this.car, path = this.path;
    if (this.rc && this.rc.react > 0) { this.rc.react -= dt; car.input = { throttle: 0, brake: 1, steer: 0 }; return; } // スタートの反応
    const pr = path.project(car.x, car.z, this.hint);
    this.hint = pr.i;
    const n = path.n;
    const v = car.speed;
    // ---- 他車の回避（ぶつけない・追い抜きは横に間隔を空ける）----
    const W = car.spec.car.width, CL = car.spec.car.length;
    const G = W + (this.spAttack ? Math.min(this.margin, 0.4) : this.margin); // 中心間で確保したい横の間隔（spAttack：抜き返しにいく SP バトルの相手は詰めて並ぶ）
    const hwNow = path.hw[pr.i];
    let want = 0, conflict = false, vCap = 1e9, hazCap = false, passing = false, besideYield = false;
    this.clockT = (this.clockT || 0) + dt;
    if (this.started) this.runT += dt;
    const creep = new Set(); // 止まった車の横をゆっくり抜けている相手
    // 他車のコース上の位置（この更新の間だけ覚えておく。回避する側を選ぶとき、ほかの車がそこにいないかも見る）
    const pc = new Map();
    const projOf = (o) => {
      let r = pc.get(o);
      if (r) return r;
      const po = path.project(o.x, o.z, NR_CULL(path) ? o.prHint ?? -1 : -1); o.prHint = po.i; // prHint：その車の前回の射影の点（コースの点の番号はライン違いの経路でも同じ）。長いコース（ニュル）だけ：全体を探す射影が重い
      let ds = po.s - pr.s;
      if (!path.open) { if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; }
      // 自車基準の相対位置（前後u・左右w）。ヘアピンなどでコース上の距離がずれても実際の位置で判断する
      const f0 = Math.sin(car.h), f1 = Math.cos(car.h);
      const rx0 = o.x - car.x, rz0 = o.z - car.z;
      const u = rx0 * f0 + rz0 * f1, w = rx0 * -f1 + rz0 * f0;
      // コースの射影が別の区間を拾ったとき：実際の前後の位置 u を使う。ただし横に大きく離れている（ヘアピンの反対側の車：横に約 40m）なら別の区間を走っている車なので見ない
      // （前は反対側の車を真ん前と見て、ヘアピンで止まった車の団子が解けなかった）
      let xs = false, sw = false;
      if (Math.abs(u) < 12 && Math.abs(ds) > 15) { if (Math.abs(w) < 8) { ds = u; sw = true; } else xs = true; }
      // vAlong：コースの向きに沿った速さ（スピンして横・後ろを向いた車は小さい・負）。odd：止まった・スピンした・異常に遅い車（この先の目標速度の 55% 未満）
      // 別の区間の点を拾ったとき（sw）は、コースの向きの代わりに自車の向きとの差
      const dh = o.h - (sw ? car.h : Math.atan2(path.tx[po.i], path.tz[po.i])), vAlong = o.vu * Math.cos(dh);
      // odd（hazardOn：サーキットのレースウィークエンドのライバルなど）：止まった・スピンした・その車自身の目標速度の 55% 未満で走っている車。スタート直後（5 秒）は除く
      // hazardT：その車が前の止まった車のために減速している（後ろの車へ伝わる。局所的な黄旗に近い）。ニュル（nrCull）は今までどおり別の扱い
      // stopC：本当に止まった・スピンした・異常に遅い車（自分の速さとその車の目標速度の半分未満。直線の目標速度は上限なので、それだけと比べると加速中の車まで遅いと見た）。横をすり抜ける相手。odd はそれに加えて、止まった車のために減速している車（早めに減速するだけ。抜きにはいかない）
      const stopC = this.scanOn && this.runT > 5 && !NR_CULL(path) && (vAlong < 4 || Math.cos(dh) < 0.5 || vAlong < 0.5 * Math.min(v, (o.aiProf ?? this.profile)[po.i]));
      // A4：止まった車のために減速している車（hazardT）に反応するのは、その車が自分の進む線の上（横 W+1m 以内）にいるときだけ（隣の線で減速している車にまで減速が連鎖していた）
      const odd = stopC || (this.scanOn && this.runT > 5 && !NR_CULL(path) && o.hazardT > 0 && vAlong < v && Math.abs(po.lat - (path.lineOff[po.i] + this.offTarget)) < W + 1);
      const extU = Math.abs(Math.cos(dh)) * (o.spec?.car?.length || CL) / 2 + Math.abs(Math.sin(dh)) * (o.spec?.car?.width || W) / 2; // 前後方向の半分
      // 横から見た相手の幅の半分（横を向いた車は車長の分だけ道をふさぐ）
      const ext = Math.abs(Math.sin(dh)) * (o.spec?.car?.length || CL) / 2 + Math.abs(Math.cos(dh)) * (o.spec?.car?.width || W) / 2;
      r = { po, ds, u, w, xs, sw, vAlong, odd, stopC, ext, extU }; pc.set(o, r); return r;
    };
    const nrCull = NR_CULL(path);
    const farC = new Map(), far = (o) => { let r = farC.get(o); if (r == null) farC.set(o, r = (nrCull && (Math.abs(o.x - car.x) > 160 || Math.abs(o.z - car.z) > 160)) || otherLevel(path, car, pr, o)); return r; }; // 遠い車は見ない（全体を探す射影が重い：ニュルの混走）。立体交差の上下の道の車も見ない
    // 横の位置 x に、回避の相手（self）以外の車が並んでいる・すぐ前後にいる（そちらへ寄るとぶつかる）
    const blocked = (x, self) => others.some((o2) => {
      if (o2 === self || far(o2)) return false;
      const q = projOf(o2);
      if (q.xs) return false;
      if (Math.abs(q.po.lat - x) >= (q.stopC ? Math.max(G, W / 2 + q.ext + this.margin) : G) - 0.3 || q.ds <= -(CL + 3) || q.ds >= (q.stopC ? 30 : CL + 8)) return false;
      // 少し前でも同じ速さ以上で離れていく車・少し後ろでも遅くて近づいてこない車はふさがない（追い越しに出られなかった）。止まった車（stopC）はふさぐ（自分も遅いと「離れていく」と見ていた）
      if (q.ds > CL + 2 && o2.vu >= v - 1 && !q.stopC) return false;
      if (q.ds < -(CL + 1) && o2.vu <= v + 1) return false;
      return true;
    });
    // 止まった車の横を抜ける位置（passX）：この先 40m までの止まった車（stopC）それぞれの幅＋余裕をふさいだ残りの、通れるすき間のうち、
    // 今の位置（前に選んだ位置）に近い所。2台が並んで止まっていても、その外側を通る（1台ずつ側を選ぶと、もう1台の方へ寄っていた）
    // ---- A1：自分の進む線の予測（0〜H 秒先を 0.1 秒刻み）と、その上の止まった・ずっと遅い車（stopC）までの TTC ----
    // 自分は計画の目標速度（加速は約 3m/s²・減速は計画の減速度）で、ライン＋今のずらし量を進むとみる。相手は今の速さ（コースに沿った分）のまま進むとみる。
    // H：3.5 秒か、止まるまでの時間＋1 秒の大きいほう（遠くで気付いて、ブレーキではなく横へ動いて避ける）
    const aB = this.planned ? this.mrg.brk * this.lim.aBrk(v) : 7;
    const H = Math.max(this.level === 'mid' ? 4.0 : 3.5, v / Math.max(4, aB) + 1); // 第6段階 第4章：中級は 3.5 → 4.0 秒（上級は 4.0 にするとヘアピンの頂点の止まった車の手前で早く落としすぎた）（コーナーの入口の止まった車で、中級の横へ動き始めが TTC 2.91 秒だった）
    const own = this.scanOn ? this.predictOwn(pr, v, H, aB) : null;
    const ttcOf = (q) => {
      const vo = Math.max(0, q.vAlong), rW = W / 2 + q.ext + this.margin * 0.5;
      for (let k = 0; k < own.d.length; k++) {
        const t = k * 0.1, gapF = q.ds + vo * t - q.extU - (own.d[k] + CL / 2 + 0.5);
        if (gapF > 0) continue;
        const j = own.i[k], lo = path.lineOff[j];
        // ライン（ずらさない）か、今のずらし量の線のどちらかと重なれば、自分の進路の上の障害物（避けている途中で「もう進路の外」と見て戻らない）
        return Math.abs(lo - q.po.lat) < rW || Math.abs(lo + this.offTarget - q.po.lat) < rW || Math.abs(pr.lat - q.po.lat) < rW && q.ds < CL + 6 ? t : Infinity;
      }
      return Infinity;
    };
    // 自分の横の動き（コースの中心から測った横の位置の変化 m/s。B1 の「横へずれきれるか」の予測）
    this.latV = this.prevLat == null || dt <= 0 ? 0 : this.latV + (clamp((pr.lat - this.prevLat) / dt, -8, 8) - this.latV) * Math.min(1, dt * 10);
    this.prevLat = pr.lat;
    // ---- B：この先のブレーキの区間とコーナー（brakeD：目標速度が今の速さの 92% を切る所までの距離、cornerJ：その先でいちばん遅い点、cornerSg：曲がる向き ＋＝右） ----
    let brakeD = Infinity, cornerJ = -1, cornerSg = 0, cornerD = Infinity, exitStr = 0;
    if (this.craft && others.length) {
      let vMin = 1e9;
      for (let k = 1, d = 0; d < 400; k++) {
        const j = path.open ? Math.min(n - 1, pr.i + k) : (pr.i + k) % n, p = this.profile[j];
        if (brakeD === Infinity && p < v * 0.92 - 1) brakeD = d;
        if (brakeD < Infinity) { if (p < vMin) { vMin = p; cornerJ = j; cornerD = d; } else if (p > vMin + 1) break; } // 最初の頂点
        d += path.lseg[j] || 2;
        if (path.open && j === n - 1) break;
      }
      // exitStr：そのコーナーの頂点から先の全開の区間の長さ（次に目標速度が下がり始めるまで。パワーで勝る相手には、この直線の前のコーナーで立ち上がり重視にする）
      // 計画（profile）が同じ間は点ごとに覚えておく（毎回 800m 先まで数えると、多台数のレースで重かった）
      if (cornerJ >= 0 && this.exitC?.p === this.profile && this.exitC.v[cornerJ] >= 0) exitStr = this.exitC.v[cornerJ];
      else if (cornerJ >= 0) { if (this.exitC?.p !== this.profile) this.exitC = { p: this.profile, v: new Float32Array(n).fill(-1) }; let pk = 0; exitStr = 0; for (let k = 1; exitStr < 800; k++) { const j = path.open ? Math.min(n - 1, cornerJ + k) : (cornerJ + k) % n, p = this.profile[j]; if (p > pk) pk = p; else if (p < pk * 0.92 - 1) break; exitStr += path.lseg[j] || 2; if (path.open && j === n - 1) break; } this.exitC.v[cornerJ] = exitStr; }
      if (cornerJ >= 0) { let ks = 0; for (let k = -10; k <= 10; k++) ks += this.kS[path.open ? clamp(cornerJ + k, 0, n - 1) : (cornerJ + k + n) % n]; cornerSg = Math.abs(ks) > 0.02 ? Math.sign(ks) : 0; } // コーナーの向き（頂点の前後 20m の曲率の和）
    }
    const tow = car.draft || 0, cornerPhase = brakeD < v * 0.3; // cornerPhase：ブレーキの区間かコーナーの中（頂点まで）
    // ---- A2：止まった車の横を抜ける位置（passX）：横の位置の候補（0.25m 刻み）ごとに費用を見て、いちばん安い所 ----
    // ふさがれている（止まった車の幅＋余裕・ほかの車）所は使えない。費用＝失う速さ（ずらした線の曲がれる速さ：A0）＋ラインからの距離＋今の位置からの距離＋前に選んだ位置からの距離、
    // さらに TTC までに横へずれきれない（摩擦円の残りの横の加速度で）所は大きく足す。対象は、最初の障害物から 30m 以内の止まった車（離れた2台を同じ所にいるとみない）
    let passTgt = null, passTTC = Infinity, passIo = -1;
    const passSet = new Set();
    if (this.scanOn) {
      const cand = [];
      for (const o of others) {
        if (far(o)) continue; const q = projOf(o);
        if (q.xs || !q.stopC || q.ds < -CL / 2 || q.ds > v * H + 40) continue;
        const ttc = q.ds < 40 ? Math.min(ttcOf(q), q.ds / Math.max(1, v)) : ttcOf(q); // 40m 以内は今までどおり必ず見る
        if (ttc <= H || (this.passX != null && q.ds < 40 && q.ds > -CL / 2)) cand.push([q, o, ttc]);
      }
      if (cand.length) {
        cand.sort((a, b) => a[0].ds - b[0].ds);
        const d0 = cand[0][0].ds, st = [];
        passIo = cand[0][0].po.i;
        // 動いている遅い車は、この先もラインからのずれを保ってラインに沿って動くとみて、今の横の位置と出会うとき（TTC）の横の位置の両方をふさぐ
        for (const [q, o, ttc] of cand) {
          if (q.ds > d0 + 30) continue;
          passSet.add(o); passTTC = Math.min(passTTC, ttc);
          const r = W / 2 + q.ext + this.margin, vo = Math.max(0, q.vAlong);
          let a = q.po.lat, b = q.po.lat;
          if (vo > 2) {
            let j = q.po.i; const dev = q.po.lat - path.lineOff[q.po.i];
            for (let dd = 0, D = vo * Math.min(Number.isFinite(ttc) ? ttc : H, H) + 5; dd < D; ) { dd += path.lseg[j] || 2; j = path.open ? Math.min(n - 1, j + 1) : (j + 1) % n; const x = path.lineOff[j] + dev; a = Math.min(a, x); b = Math.max(b, x); }
          }
          st.push([a - r, b + r, q.po.lat]);
        }
        const lim = Math.min(hwNow, path.hw[passIo]) - W / 2 - 0.3;
        // 横の加速度の残り（曲がりに使っている分を引いた摩擦円の残り）。ハンドルの遅れ 0.35 秒＋加速して止まる（bang-bang）までの時間で、横へ y ずれるのに要る時間
        const aLatMax = this.planned ? this.mrg.lat * this.lim.aLat(v) : 7, used = v * v * Math.abs(path.curv[pr.i]);
        const aY = clamp(0.4 * Math.sqrt(Math.max(0, aLatMax * aLatMax - used * used)), 1.0, 4);
        const ref = this.passX, lo0 = path.lineOff[passIo], v0c = this.P ? offsetCornerV(this.P, path, passIo, 0) : 1;
        let bc = Infinity;
        for (let x = -lim; x <= lim + 1e-6; x += 0.25) {
          if (st.some(([a, b]) => x > a && x < b)) continue;
          if (blocked(x, null)) continue;
          const y = Math.abs(x - pr.lat), tNeed = 0.35 + 2 * Math.sqrt(y / aY);
          let c = Math.abs(x - lo0) * 0.3 + y * 0.2 + (ref != null ? Math.abs(x - ref) * 0.5 : 0);
          if (ref != null && st.some(([, , m]) => (x - m) * (ref - m) < 0)) c += 8; // 一度選んだ側から、相手の反対側へは移らない（相手の前を横切る）。その側がふさがれたときだけ
          if (this.P) c += Math.max(0, 1 - offsetCornerV(this.P, path, passIo, x - lo0) / Math.max(1, v0c)) * 20;
          if (this.laneK != null) c += Math.max(0, 0.9 - Math.min(...st.map(([a, b]) => Math.max(a - x, x - b) + this.margin))) * 6; // 首都高を流しているとき：margin は狭いすき間も通れるように小さいので、広い側があればそちらを選ぶ
          if (tNeed > passTTC) c += 10 + (tNeed - passTTC) * 10; // 間に合わない（減速が要る）
          if (c < bc) { bc = c; passTgt = x; }
        }
      }
    }
    this.passX = passTgt;
    // ---- B1〜B4：追い抜きの相手（atk）。自分の線の上（横 G＋0.6m 以内）にいる、いちばん近い前の動いている車。状態：
    // follow（ラインの上で後ろにつく）→ pull（スリップストリームから横へ出る）→ along（並ぶ）→ 抜ききったら終わり（ラインへ戻る：A3）／並べなければ follow へ戻る ----
    // atkLat：並びにいく横の位置（コースの中心から）。atkHard：追い抜きの相手に合わせてすぐ踏む（hazCap のうち、止まった車のためでないもの）
    let atkT = null, atkAbs = false, atkLat = null, atkHard = false; this.fol = null;
    if (this.craft && v > 8) {
      const ok = (o, q) => !q.xs && !q.odd && !q.stopC && o.yieldLat == null;
      const A = this.atk;
      if (A && others.includes(A.o) && !far(A.o)) { const q = projOf(A.o); if (ok(A.o, q) && q.ds > -(CL + 2) && q.ds < CL + 40) atkT = A.o; }
      if (!atkT) {
        let bd = Infinity;
        for (const o of others) {
          if (far(o)) continue;
          const q = projOf(o);
          if (!ok(o, q) || q.ds < CL * 0.9 || q.ds > CL + 30 || q.ds > bd) continue;
          if (Math.abs(q.po.lat - (path.lineOff[q.po.i] + this.offTarget)) >= G + 0.6 && Math.abs(q.po.lat - pr.lat) >= G + 0.6) continue;
          bd = q.ds; atkT = o;
        }
        if (atkT) { const ad = this.advOf(atkT); this.atk = { o: atkT, st: 'follow', side: 0, t: 0, type: ad.type, sc: Math.max(0, ad.sc.straight || 0) }; } else this.atk = null;
      }
    } else this.atk = null;
    // 攻める（push）：前の車に 1 秒以内まで迫っている間は、限界に少し近づけて走る（横 +0.015・ブレーキ +0.03。上限 0.975・0.95）。
    // 0.5 秒かけて上げ、離れたら 1 秒で戻す。一人で走るとき（参考タイム・お手本）は変わらない
    {
      let tgtP = 0;
      if (atkT) { const q = projOf(atkT); if (q.ds > 0 && q.ds - CL < v * 1.0 + 2) tgtP = 1; this.pushF = clamp((this.advOf(atkT).pace || 0) / 0.004, 0, 1); }
      this.push = clamp((this.push || 0) + (tgtP > (this.push || 0) ? 2 : -1) * dt, 0, 1);
    }
    for (const o of others) {
      if (far(o)) continue;
      const { po, u, w, xs, sw, vAlong, odd, stopC, ext, extU } = projOf(o);
      if (xs) continue;
      let ds = projOf(o).ds;
      const dlat = !sw && Math.abs(ds - u) < 6 ? po.lat - pr.lat : w;
      // 止まった車の横のすき間（passTgt）を、先に動いている車が通っている：1台ずつ、その車の後ろについて通る（2台が同じすき間へ並んで入って接触していた）
      if (passTgt != null && !stopC && ds > -1 && ds < CL + 12 && Math.abs(po.lat - passTgt) < G) vCap = Math.min(vCap, Math.max(0, vAlong) + Math.max(-3, ds - (CL + 1.5 + v * 0.1)) * 0.9);
      const closing = v - Math.max(0, vAlong);
      // A1〜A2：進路の上の止まった・ずっと遅い車（passSet）で、通れる側（passTgt）がある：速さを保ってそちらへ寄る。
      // 遠い間（far）はラインからのずらし量で寄り（手前のコーナーはラインどおり）、近づいたらコースの中心から測った位置で保つ（passing）。
      // 速さの上限は、相手の後端までに横へずれきれる速さだけ（ずれきっていれば上限なし＝ずらした線の目標速度：A0）
      if (stopC && passTgt != null && passSet.has(o)) {
        const Gs = Math.max(G, W / 2 + ext + this.margin);
        conflict = true; this.avoidT.set(o, this.clockT);
        const near = ds < CL + 4 + v * 0.6;
        if (near) passing = true; else if (!passing) { want = passTgt - path.lineOff[po.i]; }
        const need = Math.max(0, Math.min(Math.abs(passTgt - pr.lat), Gs - 0.2 - Math.abs(dlat))); // あと横へずれる量
        const room = Math.max(0, u - CL / 2 - extU - 0.5); // 相手の後端までの距離
        if (need > 0.05 && ds > 0) {
          const aLatMax = this.planned ? this.mrg.lat * this.lim.aLat(v) : 7, used = v * v * Math.abs(path.curv[pr.i]);
          const aY = clamp(0.4 * Math.sqrt(Math.max(0, aLatMax * aLatMax - used * used)), 1.0, 4);
          const cap = Math.max(2.5, room / (0.35 + 2 * Math.sqrt(need / aY)));
          if (cap < v - 1) { car.hazardT = 1.2; if (cap < vCap) hazCap = true; }
          vCap = Math.min(vCap, cap);
        }
        creep.add(o);
        continue;
      }
      if (o === atkT) {
        const A = this.atk, r = this.attack(A, o, { po, ds, u, dlat, vAlong, closing, tow, brakeD, cornerD, cornerSg, cornerJ, cornerPhase, hwNow, G, blocked, dt, pi: pr.i, exitStr });
        if (A.st === 'done') this.atk = null;
        if (!r.skip) {
          if (r.want != null) { want = r.want; conflict = true; atkAbs = true; this.avoidSide.set(o, A.side); atkLat = r.want + path.lineOff[pr.i]; }
          if (r.cap != null) { if (r.hard && r.cap < vCap) { hazCap = true; atkHard = true; } vCap = Math.min(vCap, r.cap); } // hard：すぐ踏む（踏み込みの遅れ 0.25 秒で前の車に当たっていた）
          continue;
        }
      }
      // ずっと遅い車（止まりかけ・ピットへ入る車）：ニュルは 29km/h 以上遅い車すべて。ほかのサーキットは止まった・スピンした・異常に遅い車（odd）だけ
      // （普通にコーナーへ減速している前の車で早くからブレーキを踏まない。鈴鹿のヘアピンでスピンして止まった車に後続が次々追突していた）
      const crawl = (nrCull || odd) && closing > 8; // ずっと遅い車（29km/h 以上遅い：遅いクラス・止まりかけ・ピットへ入る車）。ニュルだけ（鈴鹿のセーフティカー明けで接触した）
      // 近づいて追い越しにかかる距離（並走中を含む）だけ回避する。離れていればレーシングラインを走る
      // ずっと遅い車（止まりかけ・ピットへ入る車）には止まれる距離（減速 7m/s²）から気づく
      const ahead = ds > -(CL + 1) && ds < CL + 3 + Math.max(0, closing) * 1.2 + v * 0.15 + (crawl ? closing * closing / 14 : 0);
      const wide = odd ? Math.max(0, ext - W / 2) : 0; // 横を向いた車はその分だけ広く避ける
      // ずっと遅い前の車（14km/h 以上遅い）を直前（0.8 秒以内）まで回避していたときは、横の間隔が 0.8m 広がるまで回避を続ける（B15 #25 の測り直しで見つかった：
      // 横に G＋0.6m ちょうどまで離れたところで回避をやめてラインへ戻り、減速する周回遅れの車の斜め後ろへ寄って接触していた。鈴鹿 IC-06。
      // 速さの近い車（ローリングスタートの隊列など）には使わない：IC-02 で隊列の横の車へ寄って接触した）
      const recent = closing > 4 && ds > 0 && this.clockT - (this.avoidT.get(o) ?? -9) < 0.8 ? 0.8 : 0;
      if (!ahead || Math.abs(dlat) >= G + 0.6 + wide + recent) continue;
      conflict = true; this.avoidT.set(o, this.clockT);
      // 追い抜く側：相手の横に G だけ離れた位置（コース内に収まる側。広い方を優先）
      const lim = hwNow - W / 2 - 0.3;
      // 相手はこの先レーシングラインへ寄っていく（プレイヤーも大抵ライン取りをする）ので、その位置とも間隔を取れる側を選ぶ
      let pred = po.lat;
      const Gs = odd ? Math.max(G, W / 2 + ext + this.margin) : G; // 横を向いた車はその車の幅（車長）の分だけ離れる
      if (o.yieldLat == null && !odd && !this.spAttack) for (let k = 2; k <= 12; k += 2) { const j = path.open ? Math.min(n - 1, po.i + k) : (po.i + k) % n; const L2 = path.lineOff[j]; if (Math.abs(L2 - po.lat) > Math.abs(pred - po.lat)) pred = L2; } // yieldLat：道を譲って端に寄っている車（ラインへ戻ってこない）
      const okSide = (x) => Math.abs(x) <= lim && Math.abs(x - pred) >= Gs - 0.2 && !blocked(x, o);
      const lo = Math.min(po.lat, pred) - Gs, hi = Math.max(po.lat, pred) + Gs;
      const sides = [lo, hi].filter(okSide);
      const pref = dlat > 0 ? lo : hi; // 今いる側
      // 前に選んだ側がまだ使えるなら続ける（並んだ車の位置で毎回選び直すと、左右へ大きく振れて姿勢を崩した）
      const prevSide = this.avoidSide.get(o), keep = prevSide === -1 ? lo : prevSide === 1 ? hi : null;
      let tgt = keep != null && sides.includes(keep) ? keep : sides.includes(pref) ? pref : sides.length ? sides[0] : null;
      if (stopC && passTgt != null) tgt = passTgt; // 止まった車は、全部の止まった車を見て選んだすき間（passX。無ければ後ろで止まる）
      else if (stopC) tgt = null;
      if (tgt != null) this.avoidSide.set(o, tgt === lo ? -1 : 1);
      if (Math.abs(ds) < CL + 1) {
        // 並走中：反対側へ横切らない。今の側で端いっぱいまで離れ、それでも間隔が足りなければアクセルを戻して後ろへ下がる
        const away = dlat > 0 ? -1 : 1;
        // 止まった車（stopC）は、選んだ側を続ける（横を向いた車はその幅の分 Gs だけ離れる。G に戻すと近すぎて止まった）
        if (!(stopC && tgt != null)) tgt = clamp(po.lat + away * (stopC ? Gs : G), -lim, lim);
        // 下がるのは相手が横か前にいる車だけ（真後ろの車にまで下がっていて、止まった車の団子で前後の2台が互いに待ち続けた）。
        // ほぼ真横（0.5m 以内）は、決まった順（aiNo の大きい方）だけが下がる（両方が下がると並んだまま止まる）
        // 一度決めた順は 1.5m 離れるまで続ける（0.5m の境目で入れ替わらない）
        const yp = this.yieldPair;
        let yieldMe;
        if (yp && yp.o === o && Math.abs(ds) < 1.5) yieldMe = yp.y;
        else { yieldMe = Math.abs(ds) < 0.5 ? (car.aiNo ?? 0) > (o.aiNo ?? 0) : ds > 0; this.yieldPair = { o, y: yieldMe }; }
        if ((this.spAttack ? Math.abs(pr.lat - po.lat) < W + 0.2 : Math.abs(tgt - po.lat) < G - 0.3) && yieldMe) vCap = Math.min(vCap, Math.max(0, vAlong) - 2.5);
      }
      if (tgt != null) {
        want = tgt - path.lineOff[pr.i];
        // 青旗で端に寄って譲っている車（yieldLat）の横を抜けている間は、横の位置をコースの中心から測って保つ（B15 #25 DPN-04。
        // ラインに沿ってずらすと、コーナーの出口でラインが相手の寄っている側へ流れていくのにつられて、並んだ GT3 が譲っている車へ寄っていった）
        if (o.yieldLat != null && ds > -(CL + 2) && ds < CL + 8) besideYield = true;
      }
      // 横に並べない／まだ横にずれきっていないときは後ろで待つ（追突しない）
      // spAttack（SP バトルの抜き返し）：もう横にずれきっていれば、抜く側の位置（tgt）が道幅の内に取れなくても待たない（白線の近くまで寄って並んでいるのに「入る幅が無い」で下がっていた）
      if (ds > 0 && ((tgt == null && !(this.spAttack && Math.abs(dlat) >= Gs - 0.2)) || Math.abs(dlat) < Gs - 0.2)) {
        const vo = Math.max(0, vAlong);
        const gap = Math.min(ds, u > 0 ? u : ds) - (CL + 1.0 + (this.spAttack ? 0.3 + v * 0.05 : this.margin + v * 0.12)); // spAttack：抜き返しにいく SP バトルの相手は詰めてつく（100km/h で約 7m→6m 後ろ）
        // 間隔が詰まっていれば比例で、離れていても止まれる速さ（減速 6m/s²）まで
        let cap = Math.min(vo + Math.max(-3, gap) * 0.9, gap > 0 && crawl ? Math.sqrt(vo * vo + 12 * gap) : 1e9);
        if (odd && crawl && cap < v - 1) { car.hazardT = 1.2; if (cap < vCap) hazCap = true; } // hazardT は Vehicle.step で減る // 止まった車のために減速している（後ろの車にも早めに減速させる）
        vCap = Math.min(vCap, cap);
      }
    }
    // B5：並んで曲がる。横に並んでいる（前後の重なりがある）車がいるときは、コースの中心から測った横の位置で、相手から G 離れた所より相手の側へ寄らない
    // （ラインはコーナーでイン側へ寄っていくので、ラインからのずらし量で保つと、アウト側の車がイン側の車へ寄っていって接触した）。
    // 相手の側へ寄れる幅が無い（端に押された）ときは、後ろにいる方が少し下がる
    let sbsAbs = false;
    if (this.craft && v > 5) {
      for (const o of others) {
        if (far(o)) continue;
        const q = projOf(o);
        if (q.xs || q.stopC || q.ds >= CL || q.ds <= -(CL + 1.5) || o === this.atk?.o && this.atk.st !== 'follow') continue;
        const dl = q.po.lat - pr.lat;
        const sg = dl > 0 ? 1 : -1, oLatV = Math.max(0, o.vu) * Math.sin(Math.atan2(path.tx[q.po.i], path.tz[q.po.i]) - o.h);
        const clLat = Math.max(0, sg * (this.latV - oLatV)); // 横に近づく速さ（ラインがコースを横切る所で、横に 4m 離れていても 1 秒で寄っていた）
        if (Math.abs(dl) - clLat * 1.0 >= G + 0.8 || (q.ds <= -CL && Math.abs(dl) < W * 0.8)) continue; // 後ろの車は、鼻先が自分の後端の 1.5m 後ろまで来て、横にずれているときだけ
        // 相手がコーナーのイン側にいるときは、先読みの点へ向けて切る分（弦がイン側を削る：先読みの距離² × 曲率 / 8）だけ余分に離れる
        const kc = this.kS[pr.i], Ld0 = 4 + v * 0.4, chord = sg === Math.sign(kc) ? Math.min(1.5, (Ld0 * Ld0 * Math.abs(kc)) / 8) : 0;
        const bound = q.po.lat - sg * (G + chord), limE = hwNow - W / 2 - 0.2;
        const cur = path.lineOff[pr.i] + want;
        if (sg * (cur - bound) > 0) want = clamp(bound, -limE, limE) - path.lineOff[pr.i];
        sbsAbs = true; conflict = true;
        if (Math.abs(bound) > limE + 0.1 && q.ds > 0) vCap = Math.min(vCap, Math.max(0, q.vAlong) - 1.5);
      }
    }
    // B3：ブレーキ勝負（遅らせたブレーキ）。次のコーナーのイン側で、相手に車長の半分以上並んでいたら、そのブレーキの区間だけ計画の減速度を +0.05（限界の 97% まで）にする。
    // 使うかはコーナーごとに一度だけ決める（腕前 0.88 以上で、腕前が高いほど・攻撃的な性格ほど多く使う）
    this.lateOn = false;
    const hpDive = this.atk && this.atk.st !== 'follow' && this.atk.side === cornerSg && cornerSg !== 0; // ヘアピンへのダイブ中（attack）も遅らせたブレーキ
    if (this.craft && this.skill >= 0.88 && cornerJ >= 0 && (Math.abs(this.kS[cornerJ]) < 1 / 30 || (hpDive && Math.abs(this.kS[cornerJ]) < 1 / 22 && this.atk.type === 'brake')) && cornerD < (v * v) / (2 * Math.max(3, aB)) + 40) {
      let side = false;
      for (const o of others) {
        if (far(o)) continue;
        const q = projOf(o);
        if (q.xs || q.odd) continue;
        // 並んでいる（車長の半分以上。一度始めたら車長まで）か、イン側へ出たダイブ（B2 の pull でバンパーの間 0.35 秒以内）
        const dive = this.atk && this.atk.o === o && this.atk.st === 'pull' && this.atk.side === cornerSg && q.ds - CL < v * 0.35 + 2 && cornerSg * (pr.lat - q.po.lat) > -0.5;
        if (dive || (q.ds < (this.lateCorner === cornerJ && this.lateGo ? CL : CL * 0.5) && q.ds > -(CL + 2) && cornerSg * (pr.lat - q.po.lat) > W * 0.8)) { side = true; this.lateO = o; }
      }
      if (side) {
        if (this.lateCorner !== cornerJ) { this.lateCorner = cornerJ; this.lateGo = this.rand() < clamp((this.skill - 0.86) / 0.08, 0, 1) * (this.margin <= 0.8 ? 1 : 0.7); }
        this.lateOn = this.lateGo;
      }
    }
    // B6：守り。後ろ（0.6 秒以内）に真後ろから迫られていて、次のブレーキの区間が近い（0.5〜2 秒先）ときは、そのコーナーのイン側へ最大 1.2m 寄せて閉める。
    // コーナーごとに一度だけ（寄せたら頂点を過ぎるまで保ち、蛇行しない）。もう並ばれている（車長の半分以上）ときは寄せない。イン側を回るぶん少し遅くなる（A0）
    if (this.craft && !conflict && !passing && this.atk == null) {
      const D = this.def;
      if (D && (D.corner !== cornerJ || this.clockT > D.until)) this.def = null;
      if (!this.def && cornerJ >= 0 && cornerSg !== 0 && cornerJ !== this.defCorner && brakeD > v * 0.5 && brakeD < v * 2 && v > 15) {
        const f0 = Math.sin(car.h), f1 = Math.cos(car.h);
        for (const o of others) {
          if (far(o)) continue;
          const rx = o.x - car.x, rz = o.z - car.z, uu = rx * f0 + rz * f1, ww = -rx * f1 + rz * f0;
          if (uu > -CL * 0.5 || -uu - CL > v * 0.6 || Math.abs(ww) > W + 0.5 || o.vu < v - 2) continue;
          const lo = path.lineOff[cornerJ], room = Math.max(0, path.hw[pr.i] - W / 2 - 0.6 - cornerSg * (path.lineOff[pr.i]));
          const off = cornerSg * Math.min(1.2, room);
          if (Math.abs(off) > 0.3 && Number.isFinite(lo)) { this.def = { corner: cornerJ, off, until: this.clockT + 2 * brakeD / Math.max(5, v) + 1.5 }; this.defCorner = cornerJ; }
          break;
        }
      }
      if (this.def) want = this.def.off;
    } else if (this.def && (conflict || passing)) this.def = null;
    if (passing) want = passTgt - path.lineOff[pr.i]; // 止まった車を抜けている間は、選んだすき間へ（ほかの車の回避で上書きしない）
    // 最終安全策：実際の位置で前方近くに相手がいて横の間隔が足りなければ減速（追突防止）
    for (const o of others) {
      const f0 = Math.sin(car.h), f1 = Math.cos(car.h);
      const rx0 = o.x - car.x, rz0 = o.z - car.z;
      const u = rx0 * f0 + rz0 * f1, w = rx0 * -f1 + rz0 * f0;
      const q = creep.size || this.scanOn || this.craft ? projOf(o) : null, wo = q?.odd ? W / 2 + q.ext + (v < 4 ? 0.12 : 0.35) : W + (this.spAttack ? 0.2 : 0.35); // spAttack：並びにいく SP バトルの相手は 0.2m の間隔まで // 横を向いた車はその幅で見る（歩く速さで横をすり抜けるときは 0.12m の間隔でよい）
      const cr = creep.has(o) && (Math.abs(w) >= W / 2 + q.ext + 0.1 || (v < 2.5 && u - CL / 2 - q.extU > 0.8)); // 横へ抜けている途中（もう横にずれている・前に余地があって歩く速さ）
      // B2：横へ出ている途中（atk）で、バンパーに届くまでに横へずれきれる見込みなら抑えない（前は横へずれきるまで前の車の速さに抑えられていた）
      let pc2 = false;
      if (this.craft && this.atk && this.atk.o === o && this.atk.st !== 'follow' && q && u > CL + 1.2) {
        const dl = q.po.lat - pr.lat, oLatV = Math.max(0, o.vu) * Math.sin(Math.atan2(path.tx[q.po.i], path.tz[q.po.i]) - o.h);
        const tR = clamp((u - CL - 0.8) / Math.max(0.5, v - Math.max(0, q.vAlong)), 0, 1.2);
        pc2 = Math.abs(dl) > 0.6 && Math.abs(dl + (oLatV - this.latV) * tR) >= wo;
      }
      if (!cr && !pc2 && u > 0 && u < CL + 4 + v * 0.3 && Math.abs(w) < wo) vCap = Math.min(vCap, Math.max(0, o.vu * Math.cos(o.h - car.h)) + Math.max(-3, u - CL - 1.2) * 0.8);
      // closeBrake（ライセンス試験のお手本・ニュルの混走）：ずっと遅い車へ速く近づいているときは、遠くから止まれる速さ（減速 6.5m/s²）に抑える。
      // 横の間隔は広めに見る（コーナーの手前で相手がラインへ寄ってくる）。追い抜きの計画中は除く
      if (this.closeBrake && !this.plan && u > 0 && u < 70 && Math.abs(w) < W + 1.2) {
        const vo = Math.max(0, o.vu * Math.cos(o.h - car.h));
        if (v - vo > 3) vCap = Math.min(vCap, Math.sqrt(vo * vo + 13 * Math.max(0, u - CL - 3)));
      }
    }
    let line = null; // 追い抜き中に沿う候補の線
    if (this.ovtOn) {
      this.overtakePlan(dt, pr, others);
      if (this.plan) {
        const C = this.cands[this.plan.c];
        want = C.lineOff[pr.i] - path.lineOff[pr.i]; conflict = true;
        // 横に並んでいる間は、相手の実際の位置から OVT_G 以上離れる（相手は第1候補からずれていることがある）。道幅が足りなければ下がる
        const o = this.plan.o, po = path.project(o.x, o.z, pr.i);
        let ds = po.s - pr.s; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length;
        if (Math.abs(ds) < CL + 6) {
          const sg = Math.sign(want) || 1;
          // 相手がこちらへ寄ってきている（ラインから外れていて戻る途中など）ときは、0.6 秒先の位置から離れる
          const oLatV = Math.max(0, o.vu) * Math.sin(Math.atan2(path.tx[po.i], path.tz[po.i]) - o.h);
          const oRel = po.lat - path.lineOff[pr.i] + (sg * oLatV > 0 ? clamp(oLatV, -4, 4) * 0.6 : 0);
          const edge = path.hw[pr.i] - car.spec.car.width / 2 - 0.4;
          const need = clamp(oRel + sg * OVT_G, -edge - path.lineOff[pr.i], edge - path.lineOff[pr.i]);
          if (sg * need > sg * want) want = need;
          if (sg * (want - oRel) < OVT_G - 0.5 && ds > -CL) { vCap = Math.min(vCap, Math.max(0, o.vu) - 3); if (ds > 2) { this.retreat = { o, t: 12 }; this.plan = null; this.why = "narrow"; } }
        }
        if (Math.abs(this.offTarget - want) < 0.6) line = C;
      } else if (this.retreat) {
        // 追い抜きをやめたあと：相手の後ろ（車長＋3m）について走る。並んでいる間は相手の前へ寄らず、横に離れる。
        // 後ろについたら第1候補を走り、計画がまた立つ（この先に候補の間隔がある）まで並びにいかない（最長 12 秒）
        const R = this.retreat, o = R.o, po = path.project(o.x, o.z, pr.i);
        let ds = po.s - pr.s; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length;
        R.t -= dt;
        if (R.t <= 0 || ds < -(CL + 8) || ds > 80 || o.yieldLat != null) this.retreat = null;
        else {
          const gapT = CL + 3 + v * 0.1;
          vCap = Math.min(vCap, Math.max(0, o.vu) + clamp((ds - gapT) * 0.9, -4, 2));
          const oRel = po.lat - path.lineOff[pr.i];
          if (ds < CL + 1) {
            const sg = Math.sign(this.offTarget - oRel) || 1, edge = path.hw[pr.i] - car.spec.car.width / 2 - 0.4;
            const need = clamp(oRel + sg * OVT_G, -edge - path.lineOff[pr.i], edge - path.lineOff[pr.i]);
            want = sg * need > sg * this.offTarget ? need : this.offTarget;
          } else want = 0;
          conflict = true;
        }
      }
    }
    // holdLat（青旗で譲る：コースの中心からの横の位置）：避ける車がいなければ、その位置へ寄って走る
    // laneK（首都高を流す）：車線の中央（幅員を 3.25m 前後の車線に分け、左から laneK 番目。横の位置は + が右）
    const hold = this.laneK != null ? laneLat(hwNow, this.laneK) : this.holdLat;
    const holdOn = hold != null && (!conflict || (this.spAttack && this.laneK == null && !passing)); // spAttack：SP バトルの抜き返しは、並びにいく横の位置（holdLat）を外（rivalbattle.js の spCraft）が決める
    const holdAbs = holdOn && this.laneK == null; // holdLat：コースの中心から測った位置で止まる（下の lsh）
    // diveLat（ai_race.js の突っ込み）：コーナーのイン側の、コースの中心から測った横の位置。ブレーキは diveK 倍まで遅らせる
    if (this.diveLat != null) { atkLat = this.diveLat; atkAbs = true; conflict = true; want = clamp(atkLat, -(hwNow - W / 2 - 0.4), hwNow - W / 2 - 0.4) - path.lineOff[pr.i]; }
    if (holdOn) want = clamp(hold, -(hwNow - W / 2 - 0.4), hwNow - W / 2 - 0.4) - path.lineOff[pr.i];
    {
      let d = (want - this.offTarget) * Math.min(1, dt * (passing || sbsAbs || atkAbs ? 6 : conflict ? 3 : 1.2)); // 止まった車を避けるとき・並んで曲がるとき（B5）は早く寄せる
      // 特級・超級：横へ動く速さを速度に応じて制限する（高速の S 字で左右へ大きく振ると姿勢を崩す。170km/h で約 1.4m/s）
      if (this.ultra) { const r = clamp(65 / Math.max(v, 1), 1.2, 4) * dt; d = clamp(d, -r, r); }
      // 中級のレース（racecraft）：止まった車を避けるとき（passing）のほかは、横へ動く速さを 1.0〜1.8m/s までにする（先読みの点へ向けて切るハンドルなので、
      // 速く振ると行き過ぎてコースの外へ出ていた。SUGO の最終コーナーの手前で、並んで曲がる（B5）相手から 6m/s で離れた車がハンドルを左右いっぱいに切り、壁に当たった）
      else if (!passing && this.craft && this.level === 'mid' && !holdOn && v > 8) { const r = clamp(45 / Math.max(v, 1), 1.0, 1.8) * dt; d = clamp(d, -r, r); }
      this.offTarget += d;
    }

    const Ld = 4 + v * 0.4;
    let ti = pr.i, acc = 0;
    const nxt = path.open ? (i) => Math.min(n - 1, i + 1) : (i) => (i + 1) % n;
    while (acc < Ld && (!path.open || ti < n - 1)) { acc += path.lseg[ti]; ti = nxt(ti); }
    let lsh = 0;
    {
      // 横へ動く前に、動く側の横・斜め後ろ（速く近づいてくる車は遠くから）を確かめる。いれば今の横の位置で待つ
      // （ラインへ戻るときも同じ。後ろから並びかけてきた車へ寄って当てていた）
      // laneK：offTarget は今の点のライン基準。先読みの点でも車線の中央になるように、ラインの横の位置の違い（lsh）を足す
      lsh = this.laneK != null ? (laneLat(path.hw[ti], this.laneK) - path.lineOff[ti]) - (laneLat(hwNow, this.laneK) - path.lineOff[pr.i]) : 0;
      // 止まった車の横を抜けている間（passing）：横の位置をコースの中心から測って保つ（ラインに沿うと、ヘアピンではラインがイン側へ寄るので止まった車へ向かっていった）
      // holdLat（青旗で端に寄って譲る）も同じ：ラインに沿ってずらすと、ラインがコースを横切る所で端から内側へ戻っていき、並んだ GT3 に寄って接触した（B15 #25）
      if ((passing || besideYield || holdAbs || this.spAttack || atkAbs || sbsAbs) && this.laneK == null) lsh = path.lineOff[pr.i] - path.lineOff[ti];
      let tgt = path.lineOff[ti] + this.offTarget + lsh;
      const mv = tgt - pr.lat;
      this.sideHeld = false;
      // ニュル（混走）の特級・超級と、sideCheck（青旗の試験のお手本）だけ。鈴鹿の短い試験で全員にかけると、前の車の後ろへ入れずに並んだままになった
      const nr = NR_CULL(path);
      if (Math.abs(mv) > 0.05 && this.ultra && (nr || this.sideCheck)) {
        // 横・斜め後ろの車から G 離れていられる範囲 [loB, hiB]（左右の両方に車がいれば両方から）
        let loB = -Infinity, hiB = Infinity;
        for (const o of others) {
          if (far(o)) continue;
          const q = projOf(o), dl = q.po.lat - pr.lat;
          if (!nr && o.vu < v + 1) continue; // ニュル以外は、速く近づいてくる・抜いていく車（上位クラス）だけ
          if (q.ds < -(CL + 2 + Math.max(0, o.vu - v) * 2) || q.ds > CL + 1) continue;
          if (dl > 0) hiB = Math.min(hiB, q.po.lat - G); else loB = Math.max(loB, q.po.lat + G);
        }
        // 動く側の範囲を越えるときだけ止める（すでに近すぎれば離れる方へ）。挟まれて範囲が無ければ真ん中
        let lim2 = null;
        if (loB > hiB) lim2 = (loB + hiB) / 2;
        else if (mv > 0 && tgt > hiB) lim2 = hiB;
        else if (mv < 0 && tgt < loB) lim2 = loB;
        if (lim2 != null) {
          // 目標を急に動かさない（1コマで数 m 跳ぶと、ハンドルがいっぱいまで振れて姿勢を崩した）
          const r = 4 * dt;
          tgt = clamp(lim2, path.lineOff[ti] + this.offTarget + lsh - r, path.lineOff[ti] + this.offTarget + lsh + r);
          this.sideHeld = true;
          this.offTarget = tgt - path.lineOff[ti] - lsh;
        }
      }
    }
    const [rx, rz] = path.normal(ti);
    // 横の車から離れているとき（sideHeld）は、端の近く（白線まで 0.1m）まで寄ってよい（端から 1.4m の制限で相手の方へ戻されて当たった）
    // spAttack（SP バトルの抜き返し）：横へ出るときは白線まで 0.3m まで（2車線の首都高で、端から 1.4m の制限では前の車の横に並ぶ幅が無かった）
    const lim = Math.max(0, path.hw[ti] - 1.4, this.sideHeld ? Math.min(path.hw[ti] - W / 2 - 0.1, Math.abs(path.lineOff[ti] + this.offTarget)) : 0, this.spAttack ? path.hw[ti] - W / 2 - 0.3 : 0);
    let wob = 0;
    if (this.level === 'easy') {
      // 2〜5 秒ごとに次のずれの目標を決め、そこへゆっくり寄せる（道の余裕の AI_EASY.wander 倍まで）
      if ((this.wanderT -= dt) <= 0) { this.wanderT = 2 + this.rand() * 3; this.wanderTo = (this.rand() * 2 - 1) * AI_EASY.wander; }
      this.wander += (this.wanderTo - this.wander) * Math.min(1, dt * 0.6);
      wob = this.wander * Math.max(0, lim - Math.abs(path.lineOff[ti]));
    }
    let extra = clamp(this.offTarget + lsh + wob, -lim - path.lineOff[ti], lim - path.lineOff[ti]);
    // 中級のレース（先読みの点へ向けて切るハンドル）：ブレーキの区間で、目標の横の位置から 0.8m 以上ずれているときは、先読みの点を今の横の位置から 0.8m までにする
    // （ほかの車がいるときだけ：単独の走り＝参考タイムは変えない。第6段階 第4章：後ろについた・並びかけた位置からフルブレーキのままラインへ戻ろうとして大きく切り、後ろが流れて反対側まで振られていた：SUGO の 2km 付近の右）
    if (this.craft && others.length && path.circuit && !this.ultra && this.level === 'mid' && v > 20 && v > this.profile[pr.i] + 1 && Math.abs(path.lineOff[pr.i] + this.offTarget - pr.lat) > 0.8) {
      const cur = pr.lat - path.lineOff[ti]; extra = clamp(extra, cur - 0.8, cur + 0.8);
    }
    // 壁へ向かう横の速さ（先読みの点へ向けて切るだけのハンドル。中級・上級の街のコース・峠・首都高）：ヘアピンの立ち上がりでラインを越えて反対側へ振られ、
    // 外の壁に当たっていた（物理の版 3 で切り返しの応答が少し遅くなり、東口・サンシャインで WRX の接触が倍に増えた）。
    // 0.5 秒後の横の位置が端（壁まで 0.3m）を越えるときは、越える分だけ目標を内へ戻し（早めに切り返す）、アクセルも戻す
    this.wallK = 0;
    if (!this.ultra && !path.circuit && !LPOK(this, line) && v > 8) { // サーキットは使わない（ライセンス試験のほかの車の走りが変わり、IC-04 のお手本が 36 秒遅くなった）
      const [nx0, nz0] = path.normal(pr.i), f0 = Math.sin(car.h), f1 = Math.cos(car.h);
      const latV = (car.vu * f0 - car.vv * f1) * nx0 + (car.vu * f1 + car.vv * f0) * nz0;
      const sg = Math.sign(latV), over = sg * (pr.lat + latV * WALL_LOOK) - (path.hw[pr.i] - W / 2 - 0.3);
      if (over > 0 && sg * pr.lat > 0) { extra -= sg * Math.min(3, over * WALL_K); this.wallK = clamp(over, 0, 1); }
    }
    const tx = path.lx[ti] + rx * extra, tz = path.lz[ti] + rz * extra;
    // laneK：車線の中央の線（LP）をたどる。先読みの点へ向けて切るだけだと、C1 の S 字で 2m 前後ずれて壁に当たった
    const LP = this.laneK != null && !line ? lanePath(path, this.laneK) : null;
    let steer = LP ? this.ultraSteer(pr, clamp(path.lineOff[pr.i] + this.offTarget, -(hwNow - W / 2 - 0.3), hwNow - W / 2 - 0.3) - LP.lineOff[pr.i], dt, LP) : !passing && (this.ultra || path.smooth || (this.planned && this.level === 'pro')) ? (line ? this.ultraSteer(pr, extra - (line.lineOff[pr.i] - path.lineOff[pr.i]), dt, line) : this.ultraSteer(pr, extra, dt)) : steerToward(car, tx, tz);
    // 小さなコーナーでイン側の縁に寄りすぎたら切り増しを抑える（先読み点への直線がインを削るため）
    {
      const k = path.curv[pr.i];
      const inside = Math.abs(k) > 0.02 ? Math.sign(k) : 0; // +1 = 右コーナー（イン側=右）
      if (!this.ultra && inside !== 0 && Math.sign(steer) === inside) {
        const room = path.hw[pr.i] - inside * pr.lat - car.spec.car.width / 2;
        const q = path.smooth ? clamp((path.hw[pr.i] - 1.9) * 0.6, 0.3, 1) : 1; // 狭い通りでは、内側の縁の近くまで使ってよい
        if (room < 0.2 + q) steer *= clamp((room - 0.2) / q, 0, 1);
      }
    }

    // 速度
    let vt = 1e9;
    let prof = this.plan ? (line ? this.cProf[this.plan.c] : null) : this.profile;
    if (LP) { this.laneProf ??= new Map(); if (!this.laneProf.has(this.laneK)) this.laneProf.set(this.laneK, LP.speedProfile(car.spec, this.skill)); prof = this.laneProf.get(this.laneK); } // 候補へ移る途中は両方の遅い方
    for (let k = 1, d = 0; d < 8; k++) { const j = path.open ? Math.min(n - 1, pr.i + k) : (pr.i + k) % n; vt = Math.min(vt, prof ? prof[j] : Math.min(this.profile[j], this.cProf[this.plan.c][j])); d += path.lseg[j]; if (path.open && j === n - 1) break; }
    // タイヤの摩耗と温度（レーシングタイヤ）：グリップが落ちた分だけ曲がれる速さ・ブレーキを下げる（√グリップ。目標速度全体を縮めるのでブレーキの距離もグリップに合う）。
    // 冷えたタイヤ（スタート直後・ピットアウト直後の新品）は温まるまで抑えて走る（1周目の最初のコーナーで軒並みコースアウトしていた）。減りはじめの 1% は無視
    const vt0 = vt;
    // A0：ラインから横へずれて走っているときは、ずらした線の曲がれる速さ（イン側は遅く、アウト側は少し速い）。ずらした線とラインの包絡線（その先のコーナーから
    // 計画の減速度でつないだ速さ）の比を掛ける。比はブレーキの計画（planBrake の sc）にも入る（イン側へずれているときは早めに踏む）
    // B3：遅らせたブレーキの間は、包絡線を大きい減速度（lateK 倍）でつなぐ（ブレーキの区間で目標速度が上がる＝ブレーキを遅らせる）
    this.offK = 1; this.offAt = null; this.pushV = 1;
    // 中級は横の余裕を詰めない（ブレーキだけ）：SUGO の最終コーナー（半径 35m が長く続く）で、前の車の後ろについて横を詰めた車が外へ滑り出て壁に当たっていた
    if (this.push > 0 && this.P && (this.level !== 'mid' || !this.craft)) { const M = this.mrg, f = 1 + (this.pushF || 0); this.pushV = 1 + this.push * (Math.sqrt(Math.min(0.975 + 0.005 * f, M.lat + 0.015 * f) / M.lat) - 1); vt *= this.pushV; } // pushF：計画のペースで相手より速いほど強く（下の advOf）
    if (this.P && !line && (Math.abs(this.offTarget) > 0.3 || passing || this.lateOn || atkLat != null)) {
      // 並びにいく間（atkLat）は、コースの中心から測った位置を保つので、この先の点ではラインとの差が変わる（ヘアピンのイン側で、ラインからのずれを一定とみると
      // 頂点の手前のきつい半径を見落として、遅らせたブレーキで速すぎるまま入っていた）
      const off = this.offTarget, eW = W / 2 + 0.1;
      const offAt = passing ? (j) => passTgt - path.lineOff[j] : atkLat != null ? (j) => clamp(atkLat, -(path.hw[j] - eW), path.hw[j] - eW) - path.lineOff[j] : () => off;
      const D = (v * v) / (2 * Math.max(3, aB)) + 20, lk = this.diveLat != null ? this.diveK : this.lateOn ? this.lateK() : 1;
      const e1 = offsetEnvelope(this.P, path, pr.i, offAt, D, lk), e0 = offsetEnvelope(this.P, path, pr.i, () => 0, D);
      this.offK = clamp(e1 / Math.max(1, e0), 0.5, this.lateOn || this.diveLat != null ? 1.6 : 1.05);
      this.offAt = offAt;
      vt *= this.offK;
    }
    car.aiOffK = this.offK; // 後ろの AI が、この車のラインから外れた分の遅さを見る（slowO：守りでイン側へ寄った車を「ミスで遅い」と見ない）
    vt *= this.tyreK();
    vt = Math.min(vt * this.boost, this.vmax);
    if (this.rc) {
      const R = this.rc;
      if (R.lastI >= 0 && pr.i < R.lastI - n / 2) { const g = Math.sqrt(-2 * Math.log(Math.max(1e-6, this.rand()))) * Math.cos(2 * Math.PI * this.rand()); R.pace = 1 + clamp(g, -2.5, 1) * R.sigma; } // 新しい周
      R.lastI = pr.i;
      vt *= R.pace * R.form;
      car.aiPace = R.pace * R.form; // 後ろの AI が、この車の計画の速さ（aiProf）にこの倍率を掛けて見る（fol）
    }
    // 上級：ラインよりコーナーの外側へはらんだら（限界を超えている）アクセルを戻す（ブレーキは踏まない：曲がりながらのブレーキでスライドする）
    let lift = 0;
    if (this.level === 'pro' || this.ultra) {
      const k = path.curv[pr.i], out = Math.abs(k) > 0.001 ? -Math.sign(k) * (pr.lat - path.lineOff[pr.i]) : 0;
      lift = clamp(out - 1.2, 0, 1); // 1.2m を超えてはらんだら、1m ごとに全開→全閉
      // 目標速度より十分遅い（曲がりきれずに速度が落ちた・立ち上がりで目標が上がった）ときは戻さない：ヘアピンで止まってしまう・遅くなる。
      // ただし外側の端（壁・コース外）まで 1.5m を切ったら速度に関係なく戻す
      const room = Math.abs(k) > 0.001 ? path.hw[pr.i] + Math.sign(k) * pr.lat - car.spec.car.width / 2 : 1e9;
      lift = Math.max(lift * clamp((v / Math.max(vt, 1) - 0.85) / 0.1, 0, 1), out > 1.2 && v > 14 ? clamp(1.5 - room, 0, 1) : 0);
      // はらんだ分だけイン側へ切り増す（先読みだけでは戻りきらない）。ブレーキ中・リアが滑っているときは切り増さない（スピンする）
      const beta = Math.atan2(car.vv, Math.max(Math.abs(car.vu), 3));
      if (!this.ultra && !this.planned && out > 1 && v > 14 && !(car.input && car.input.brake > 0) && Math.abs(beta) < 0.05) steer = clamp(steer + Math.sign(k) * clamp((out - 1) * 0.15, 0, 0.4), -1, 1);
    }
    // ---- ミス（オーバーラン・立ち上がりでアクセルを開けすぎる）----
    {
      let jMin = -1, vMin = 1e9;
      for (let k = 1, d = 0; d < 70; k++) { const j = path.open ? Math.min(n - 1, pr.i + k) : (pr.i + k) % n; if (this.profile[j] < vMin) { vMin = this.profile[j]; jMin = j; } d += path.lseg[j]; if (path.open && j === n - 1) break; }
      const corner = vMin < v * 0.82 ? jMin : -1; // この先で大きく減速するコーナー
      if (corner >= 0 && Math.abs(corner - this.cornerSeen) > 20 && !this.mistake) {
        this.cornerSeen = corner;
        if (this.rc && !conflict) {
          // 後ろ（1秒以内）に迫られていると、ミスが 2.5 倍。ミスは「はらむ」（コーナーで速度を落とし 0.8〜2 秒立て直す）か、大きくはらむ（1.2〜2.7 秒、5m/s まで減速）
          const f0 = Math.sin(car.h), f1 = Math.cos(car.h);
          let press = false;
          for (const o of others) { const rx = o.x - car.x, rz = o.z - car.z, u = rx * f0 + rz * f1, w = -rx * f1 + rz * f0; if (u < 0 && -u < v * 1.0 + 5 && Math.abs(w) < 4) { press = true; break; } }
          if (this.rand() < this.rc.rate * (press ? 2.5 : 1)) this.mistake = this.rand() < 0.25 ? { type: 'wide', apex: corner, t: 0, hold: 1.2 + 1.5 * this.rand(), w: 0 } : { type: 'run', apex: corner, t: 0, hold: 0.8 + 1.2 * this.rand(), w: 0, k: 0.7 + 0.1 * this.rand() }; // 4回に1回は大きくはらむ（コース外へ出て減速）
        } else if (!conflict && this.rand() < this.mistakeRate * (this.mistakeK || 1)) this.mistake = this.mistakeLoss ? { type: 'wide', apex: corner, t: 0, hold: 3 + 3 * this.rand(), w: 0 } : { type: this.rand() < 0.55 ? 'late' : 'throttle', apex: corner, t: 0 };
      }
      const m = this.mistake;
      if (m) {
        m.t += dt;
        const past = ((pr.i - m.apex + n) % n) < n / 2 && ((pr.i - m.apex + n) % n) < 60;
        if (conflict) this.mistake = null; // 他車と競り合っている間はミスを引きずらない（ぶつけない）
        else if (m.type === 'run') { const toApex = (m.apex - pr.i + n) % n; if (past || toApex <= 10) { m.w += dt; vt = Math.min(vt, this.profile[pr.i] * m.k); if (m.w >= m.hold) this.mistake = null; } } // はらんで立て直す（A4）
        else if (m.type === 'wide') { const toApex = (m.apex - pr.i + n) % n; if (past || toApex <= 15) { m.w += dt; vt = Math.min(vt, 5); if (m.w >= m.hold) this.mistake = null; } } // コースをはみ出して立て直す（アクセルを戻して減速）
        else if (m.type === 'late') { const toApex = (m.apex - pr.i + n) % n; if (!past && toApex > 12) vt *= 1.08; else this.mistake = null; } // ブレーキが遅れて突っ込み、アウトへはらむ // ブレーキが遅れて突っ込む
        else if (past) { m.exit = (m.exit || 0) + dt; if (m.exit > 0.8) this.mistake = null; } // 立ち上がりで開けすぎ
        if (m.t > 12) this.mistake = null;
      }
    }
    // 第6段階 第2章：前の車に合わせる上限（vCap）は、計画のブレーキ（planBrake）の目標速度の比（sc）に入れない。入れると、この先の点すべての目標速度を
    // その比で縮めたことになり、すぐ先の点で要る減速度が数十 m/s² になって踏み切っていた（追いかけている車が、前の車がブレーキを踏み始めた瞬間に
    // 単独のときより 10m 以上手前でフルブレーキ：つくばの1コーナーで 1 周 0.25 秒ずつ離されていた）。上限を越えた分は下の比例のブレーキで落とす。
    // 止まった車のための減速（hazCap）は今までどおり入れる
    const vtPlan = this.craft && (!hazCap || atkHard) ? vt : Math.min(vt, vCap);
    vt = Math.min(vt, vCap);
    const err = vt - v;
    let throttle = clamp(0.35 + err * 0.35, 0, 1);
    let brake = clamp(-err * 0.22 - 0.05, 0, 1);
    if (this.planned) brake = this.planBrake(pr, v, vtPlan, vt0, brake);
    if (vCap < 1e8 && v > vCap) { throttle = 0; brake = Math.max(brake, clamp((v - vCap) * 0.45, 0, 1)); } // 前の車に追突しない
    if (brake > 0) throttle = 0;
    throttle *= 1 - lift;
    if (this.planned) {
      let sl = 0; for (let i = 0; i < 4; i++) sl = Math.max(sl, Math.abs(car.wheelSy[i])); // 横の滑り（ピーク角に対する比）
      if (brake > 0 && sl > 1.8) brake *= clamp(1 - (sl - 1.8) * 0.4, 0.5, 1);
    } // 計画どおりの減速を守る（縦の滑り・ロックは ABS に任せ、横に大きく滑ったときだけ抜く。シフトダウンで後輪が一瞬滑ったのでブレーキを抜くと、ヘアピンへ突っ込んでいた）
    else if ((this.level === 'pro' || this.ultra) && brake > 0 && car.slip > 1.0) brake *= clamp(1.6 - car.slip * 0.6, 0.3, 1); // 上級：タイヤが滑り始めたらブレーキを抜く（スピンしない）
    // スライド時のカウンターステア（車体スリップ角の方向へ当て舵）とアクセルオフ
    {
      const beta = Math.atan2(car.vv, Math.max(Math.abs(car.vu), 3));
      const k = clamp((Math.abs(beta) - 0.09) / 0.22, 0, 1) * clamp((v - 7) / 5, 0, 1); // 低速の小回りでは効かせない
      if (k > 0) { steer = steer * (1 - k) + Math.sign(beta) * k; throttle *= 1 - 0.85 * k; }
    }
    // トラクション（開けすぎのミス中は抑えない）
    const overThrottle = this.mistake && this.mistake.type === 'throttle' && this.mistake.exit > 0 && vCap > 1e8;
    if (overThrottle) throttle = 1;
    else {
      if (car.slipLong > car.spec.peakRatio * 1.4) throttle *= 0.4;
      if (car.slip > 1.6) throttle *= 0.6;
    }
    // コース外れの補正
    if (Math.abs(pr.lat) > path.hw[pr.i] - 0.5) throttle *= 0.7;
    if (this.wallK > 0) throttle *= 1 - 0.6 * this.wallK; // 壁へ向かって振られている（上）
    // 並んでいる車へ横に寄っていく（0.4 秒後の横の間隔が車幅＋0.3m を切る）ときはアクセルを戻す（第6段階 第3章）：イン側で並んだ車が立ち上がりで踏んではらみ、
    // アウト側の相手へ寄って当たっていた（つくばの1コーナーの先。トルク 1.25 倍の車）。追い抜きの駆け引きをする AI（craft）だけ
    if (this.craft && throttle > 0 && v > 5) {
      for (const o of others) {
        if (far(o)) continue;
        const q = projOf(o);
        if (q.xs || Math.abs(q.ds) > CL || Math.abs(q.po.lat - pr.lat) > G + 0.5) continue;
        const dl = q.po.lat - pr.lat, sg = Math.sign(dl), oLatV = Math.max(0, o.vu) * Math.sin(Math.atan2(path.tx[q.po.i], path.tz[q.po.i]) - o.h);
        const vLat = sg * (this.latV - oLatV);
        if (vLat > 0.4 && Math.abs(dl) - vLat * 0.4 < W + 0.3) throttle *= clamp((Math.abs(dl) - vLat * 0.4 - W) / 0.3, 0, 1) * 0.7;
      }
    }

    // スタック回復
    // 後ろの車までのすき間（車の後端どうし。真後ろ近くの車だけ）
    const gapBehind = () => { const f0 = Math.sin(car.h), f1 = Math.cos(car.h); let g = 1e9; for (const o of others) { const rx = o.x - car.x, rz = o.z - car.z, u = rx * f0 + rz * f1, w = -rx * f1 + rz * f0; if (u < 0 && Math.abs(w) < W + 1.0) g = Math.min(g, -u - CL); } return g; }; // 斜め後ろも（バックでハンドルを切ると後ろが横へ振れる）
    if (this.reverseT > 0) {
      this.reverseT -= dt;
      if (this.revShort && gapBehind() < 0.6) this.reverseT = 0; // 後ろの車の手前まで
      car.input = { throttle: 0, brake: 0, reverse: 0.8, steer: -steer };
      if (car.gear !== -1 && car.speed < 1) car.gear = -1;
      if (this.reverseT <= 0) car.gear = 1;
      return;
    }
    // 前の車を待って止まっているとき（vCap）は 6 秒待ってから（斜めに並んで止まった2台が互いに相手を待つときの抜け出し）。
    // すぐ後ろ（車長＋3m 以内）に車がいればバックしない（後ろに詰まった車に当たる）
    if (v < 1.5 && this.started && !(path.open && pr.i > n - 40)) {
      this.stuck += dt; this.stuckLong = (this.stuckLong || 0) + dt;
      // creep：止まった車（スピンした車など）の真後ろに詰まっていて、横に通れる側がある。1.5 秒待ったら、後ろの車の手前まで少し下がって（最長 0.8 秒）横へ出る
      if (this.stuck > (creep.size ? 1.5 : vCap > 3 ? 2.2 : 6)) {
        this.stuck = 0;
        const gb = gapBehind();
        this.revShort = gb < 3;
        if (gb >= 3) this.reverseT = 1.4;
        else if (creep.size && gb > 1.2) this.reverseT = 0.8;
      }
    }
    else { this.stuck = 0; if (v > 4 && !(v < 6 && Math.abs(pr.lat) > path.hw[pr.i] - 0.5)) this.stuckLong = 0; else if (v >= 1.5) this.stuckLong = (this.stuckLong || 0) + dt; } // コースの外で壁に沿ってのろのろ動いている間も数える
    // グラベル・バリアで長く動けないとき（約8秒）はコースへ戻す（オフィシャルの救出に相当。その分のタイムは失う）
    if ((this.stuckLong || 0) > 8 && Math.abs(pr.lat) > path.hw[pr.i] - 0.5) {
      this.stuckLong = 0; this.reverseT = 0;
      const p = path.posAt(pr.s - 6, path.lineOff[pr.i]);
      car.place(p.x, p.z, p.h, 0); car.gear = 1; car.ghostT = 3; // リセット直後はすり抜け（DriveSession の GHOST_T）
      return;
    }
    if (car.gear < 1) car.gear = 1;
    if (this.level === 'easy' && !this.planned) { throttle = Math.min(throttle, AI_EASY.throttle); brake = Math.min(brake, AI_EASY.brake); }
    if (this.planned) { if (!hazCap) brake = Math.min(brake, (this.lastBrk || 0) + 4 * dt); this.lastBrk = brake; } // 止まった車のための減速（hazCap）はすぐ踏む // 踏み始めは 0.25 秒かけて踏み込む（急に踏むと荷重が前へ抜けて後ろが流れる）
    // パッドが熱すぎて効きが落ちている（フェード。physics/vehicle.js の padK。B15）分だけ深く踏んで、同じ減速度を出す（踏み切っても足りない分は planBrake で早めに踏み始める）
    const pk = this.padFade();
    car.input = { throttle, brake: this.planned ? brake : Math.min(1, brake / (BRAKE_SYSTEM * pk)), steer }; // AI のペダル量は BRAKE_SYSTEM 導入前の効き（目標速度・ペダルの調整はその効きで合わせてある）
    this.started = true;
  }

  // B1〜B4：追い抜きの相手 o への動き（update の中から。c：その相手の位置と、この先のコーナーの情報）。
  // 戻り値 want：ラインからの横のずらし量（null：ラインのまま）、cap：速さの上限
  attack(A, o, c) {
    const car = this.car, path = this.path, v = car.speed, W = car.spec.car.width, CL = car.spec.car.length;
    const { po, ds, u, dlat, vAlong, closing, tow, brakeD, cornerD, cornerSg, cornerPhase, hwNow, blocked, dt, pi, exitStr = 0 } = c;
    const ty = A.type || 'brake', tk = ADV[ty] ?? ADV.brake; // 何で勝っているか（carAdvantage）と、その仕掛け方の数値（表 ADV）
    A.t += dt;
    const vo = Math.max(0, vAlong), cl = Math.max(0, closing);
    // 前の車の減速度（なめらかにした値）：ブレーキの区間で、自分の減速度の余り（自分の計画 − 相手）でしか近づく速さを消せない
    if (A.vPrev != null && dt > 0) A.aO = (A.aO ?? 0) + (clamp((A.vPrev - vo) / dt, -5, 15) - (A.aO ?? 0)) * Math.min(1, dt * 8);
    A.vPrev = vo;
    // 並ぶときの横の間隔は車幅＋0.3〜0.5m（ふつうの回避の余裕より詰める）、コースの端は白線まで 0.25m（上級）・0.6m（中級）
    const G = W + clamp(this.margin, 0.3, 0.5) + (this.level !== 'mid' ? 0 : 0.4), lim = Math.min(hwNow, path.hw[po.i]) - W / 2 - (this.level !== 'mid' ? 0.25 : Math.abs(this.kS[c.pi]) > 0.002 ? 1.0 : 0.6); // 中級は横の間隔 G も +0.4m（コーナーで頂点へ切り込み、並んだ相手へ寄って当たっていた）。端の余裕：中級は先読みの点へ向けて切るハンドルでずれやすいので 0.6m、曲がっている所（半径 500m 未満）は 1.0m（白線まで 0.1m では、鈴鹿の 130R などで外へ出て壁に当たっていた）
    const sideX = (sg) => po.lat + sg * G; // 相手の横に G 離れた位置（コースの中心から）
    const roomOK = (sg, tol = 0.1) => sg !== 0 && Math.abs(sideX(sg)) <= lim + tol && !blocked(clamp(sideX(sg), -lim, lim), o); // tol：始めるときは 0.1m、続けるときは 0.6m まではみ出してよい（目標は道の内に収める）
    const overl = ds < CL * 0.9; // 並んでいる（相手の後端より前に出ている）
    const gapB = Math.min(ds, u > 0 ? u : ds) - CL, pr0lat = po.lat - dlat; // バンパーの間・自分の横の位置
    const inCorner = cornerPhase || Math.abs(this.kS[pi]) > 0.004; // ブレーキの区間・コーナーの中（半径 250m 未満）
    // dive（B3 へつなぐ）：ブレーキの区間の手前〜入口で、相手のすぐ後ろ（0.35 秒以内）にいて、次のコーナーのイン側が空いている → イン側へ出て遅らせたブレーキで並ぶ
    // 相手がこの先 0.8 秒のうちに寄っていくラインの位置（イン側）でも、横に車幅＋0.2m 入る幅が残ること
    let lineIn = -Infinity;
    if (cornerSg !== 0) for (let k = 0, d = 0, j = po.i; d < Math.max(10, vo * 0.8); k++) { lineIn = Math.max(lineIn, cornerSg * path.lineOff[j]); d += path.lseg[j] || 2; j = path.open ? Math.min(path.n - 1, j + 1) : (j + 1) % path.n; if (path.open && j === path.n - 1) break; }
    // 相手がラインからイン側へずれている（守りでイン側へ寄せた：B6）ときは、その半分をラインの先の位置に足す（ラインへ戻りながら頂点へ向かう）
    const oDevIn = cornerSg !== 0 ? Math.max(0, cornerSg * (po.lat - path.lineOff[po.i])) : 0;
    const diveRoom = cornerSg !== 0 && lim - Math.max(lineIn + oDevIn * 0.5, cornerSg * po.lat) >= W + 0.2;
    // 締め出し（squeeze）の予測：相手がラインに沿って走ると、こちらの並ぶ位置（x）から車幅＋0.35m 以内へ寄ってくるまでの時間。
    // それまでに鼻先が相手の後端の 1.5m 後ろ（相手が B5 で幅を残す所）まで出られる見込み（今の近づく速さ×時間。ブレーキの区間に入るならブレーキ勝負で +5m）が無ければ出ない・やめる
    // ブレーキ勝負で詰められる距離（gainB）：次のコーナーの速さ vc まで、相手の計画の減速度と自分の遅らせたブレーキの減速度で止まる距離の差。
    // 相手の減速度は相手の車の限界（carLimits）× 相手の計画の余裕（軽い・ブレーキのよい車ほど大きく詰められる）。前は一律 5m で、5m より大きい分だけ足す（小さい分は引かない：同じ車でも前の車のミスや後流で詰められる）
    const ad = this.advOf(o), cJ0 = c.cornerJ ?? -1, vc = cJ0 >= 0 ? Math.min(v, this.profile[cJ0]) : v;
    const myDec = this.planned ? this.mrg.brk * this.lim.aBrk(v) * this.lateK() : 7, oDec = ad.Lo ? (o.aiMrg?.brk ?? DEF_MRG.brk) * ad.Lo.aBrk(v) : myDec / 1.05;
    const gainB = clamp(((v * v - vc * vc) / 2) * (1 / Math.max(1, oDec) - 1 / Math.max(1, myDec)), 0, 25);
    // 加速で勝つ分（第6段階 第3章）：今の速さでの加速度の差（馬力×0.8÷（車重×速さ）−空気抵抗。相手より大きい分だけ）。直線の残り（ブレーキまで）で詰められる距離 ½Δa·t² の見積もりに使う
    const accAt = (sp) => (sp.maxPowerKW * 800) / (sp.mass * Math.max(8, v)) - (0.6 * sp.cd * sp.area * v * v) / sp.mass;
    const dAcc = o.spec ? clamp(accAt(car.spec) - accAt(o.spec), 0, 3) : 0, pw = (t) => 0.5 * dAcc * t * t;
    const reach = (x, bonus = 0, pwT = false) => {
      for (let d = 0, j = po.i; d < 150; ) { if (Math.abs(path.lineOff[j] - x) < W + 0.35) { const t = d / Math.max(5, vo); return gapB - 1.5 < cl * t + (brakeD < v * t ? Math.max(5, gainB) : 0) + bonus + (pwT ? pw(Math.min(t, brakeD / Math.max(5, v))) : 0); } d += path.lseg[j] || 2; j = path.open ? Math.min(path.n - 1, j + 1) : (j + 1) % path.n; if (path.open && j === path.n - 1) break; }
      return true;
    };
    // ヘアピン（半径 30m 未満）へはダイブしない：小さく回るコーナーでは相手がラインの頂点へ寄るのを止めきれず、イン側で並びかけた車に当たっていた
    const cJ = c.cornerJ ?? -1, wideC = cJ >= 0 && Math.abs(this.kS[cJ]) < 1 / 30;
    // 第6段階 第2章：ヘアピンへのダイブ。ブレーキの手前で相手のバンパーに半車長以内まで詰めていて（後流・近づいている）、イン側が空いていれば出る。
    // 切り込み（頂点の手前 v×0.9 秒）までに 40% 以上並べなければやめて後ろへ（下の overlap）。並んだら相手は B5 で幅を残す
    const hpClose = !wideC && gapB < CL * tk.hp + 0.5 && (tow > 0.1 || cl > 0.3); // ブレーキングで勝る相手には半車長、ほかは 0.3 車長まで詰めていれば
    const diveOK = (wideC || hpClose || (A.st !== 'follow' && !wideC && A.side === cornerSg)) && cornerSg !== 0 && diveRoom && brakeD < v * 0.6 && gapB < v * 0.3 + 2 && cornerD > 20;
    if (A.st === 'follow') {
      // B2：直線で、後流が効いている・近づいている、次のブレーキまで 3 秒以内（横へ出て並びかけ、並びきれなくてもブレーキの区間で B3 にもちこむ）
      // 出るのは、ブレーキまで 2 秒以内で、そこまでに近づく分（今の近づく速さ×時間）とブレーキ勝負で詰める分（約 8m）で相手の車長の半分まで並べる見込みのとき
      // （早く出すぎると後流を失って近づけない）
      // パワーで勝る相手（straight）：150m 以上の直線では、ブレーキの 4 秒手前から出る（直線のうちに前へ出る。届く見込みは近づく速さ＋パワーの差の分）
      // 出始め：ブレーキの 2 秒前（後流・ゆっくり近づいているときは 3 秒前。3m/s 以上で近づいているときは 2 秒前のまま：早く出ると、頂点までに並べずにアウトへはらんでいた）
      const longS = tk.long && brakeD > 150, goT = longS ? 4 : (cl > 0.5 && cl < 3) || (tow > 0.25 && cl < 3) ? 3 : 2, goB = longS ? 3 + 40 * (A.sc ?? 0) : 8 + Math.max(0, gainB - 5);
      // パワーで勝つ相手（straight）は、きついコーナー（半径 30m 未満）の手前のブレーキ勝負へは出ない（直線と立ち上がりで仕掛ける。同じブレーキの車がイン側へ飛び込んで滑り、並んだ相手へ寄っていた）
      const noBrk = !tk.brk && !wideC && !longS;
      const go = !noBrk && !inCorner && Number.isFinite(brakeD) && brakeD < v * goT && gapB + CL * 0.5 < Math.max(0, cl) * (Math.min(brakeD, v * goT) / Math.max(5, v)) + goB && (tow > 0.12 || cl > 0.8) && this.clockT - (this.lastAbort ?? -9) > 2;
      // 前の車がずっと遅い（ミスで立て直している・遅いペース：近づく速さ 2.5m/s 以上）：コーナーの中でも、空いている側へ出て速さを保って抜く
      const oP = o.aiProf && o.aiProf.length === path.n ? o.aiProf : this.profile; // 前の車（AI）は、その車自身の計画の速さで見る
      // 急に近づいている（前の車がミスで急に遅くなった：バンパーまで 1 秒以内）ときは、やめた直後でも、もう寄っている側へ避けて抜く
      const urgent = cl > 3 && gapB < cl * 1.0 && Math.abs(dlat) > 0.5;
      const slowO = cl > 2.5 && gapB < cl * 1.5 + 3 && vo < oP[po.i] * Math.min(1, o.aiOffK ?? 1) * 0.93 && (A.aO ?? 0) > -0.3 && (urgent || this.clockT - (this.lastAbort ?? -9) > 2);
      // グリップで勝る相手（corner）：中速のコーナー（半径 25〜200m）の中で、すぐ後ろ（0.4 車長以内）について近づいているとき、空いている側へ出て並ぶ（速く回れる分で前へ）
      const kNow = Math.abs(this.kS[pi]), midC = kNow > 1 / 200 && kNow < 1 / 25;
      const cornerGo = tk.cor && midC && !slowO && gapB < CL * 0.6 + 1.0 + Math.max(0, cl) && cl > -0.3 && this.clockT - (this.lastAbort ?? -9) > 2;
      // 立ち上がりで速く近づいている（前のコーナーの出口で相手より速い・後流）：直線の途中でも、その勢いのまま横へ出て並ぶ（ブレーキの 3 秒手前まで待つと、近づく速さが消えて真後ろに収まっていた）
      const runGo = !inCorner && !go && Number.isFinite(brakeD) && brakeD > v * 1.0 && cl > 1.2 && gapB < cl * 2 + 1 && this.clockT - (this.lastAbort ?? -9) > 2;
      // 加速で勝つ相手（パワー・軽さ）：直線（ブレーキまで 1.5 秒以上）で後ろについていて、ブレーキまでに加速の差（½Δa·t²）と近づく速さで前に出られる見込みなら、
      // 直線の始めから横へ出る（後流の中で前の車の速さに合わせていると、加速の差が使えないまま次のコーナーへ入っていた：トルク 1.25 倍の車が直線で抜けなかった原因）
      // tS：加速の差が効く時間＝この先で自分の計画の速さに頭を抑えられる（加速していった速さが計画の目標速度に届く：ブレーキの点か、全開で回れない曲がり）までの時間（8 秒まで）。
      // つくばの最終の直線は途中の曲がり（約 150km/h）で両方とも抑えられるので、ブレーキの点までの時間で見ると、出るのが遅すぎて並べなかった
      let tS = 0;
      if (!inCorner && dAcc > 0.15) { const aMe = Math.max(0.5, accAt(car.spec)); for (let d = 0, j = pi, vv = v; tS < 8; ) { const l = path.lseg[j] || 2; const v2 = Math.sqrt(vv * vv + 2 * aMe * l); if (this.profile[j] < v2) break; tS += l / Math.max(5, (vv + v2) / 2); vv = v2; d += l; j = path.open ? Math.min(path.n - 1, j + 1) : (j + 1) % path.n; if (path.open && j === path.n - 1) break; } }
      // この先（ブレーキまで、120m まで）がほぼ直線（半径 400m 以上：中級。上級より上は 140m のまま＝400m にすると鈴鹿の青旗の試験 IC-07 で上位クラスの車が譲る車に当たった。第6段階 第4章：中級は 140m では鈴鹿の 3km 付近の長い右（半径 200m 前後・150km/h で横の限界の近く）のアウト側から出て、外へ滑り出ていた）のときだけ（S 字の切り返しの間の短いまっすぐで出ると、相手のラインが寄ってきて tight でやめていた：鈴鹿の S 字）
      let strK = 0;
      if (!inCorner && dAcc > 0.15) for (let d = 0, j = pi; d < Math.min(120, Number.isFinite(brakeD) ? brakeD : 120); ) { strK = Math.max(strK, Math.abs(this.kS[j])); d += path.lseg[j] || 2; j = path.open ? Math.min(path.n - 1, j + 1) : (j + 1) % path.n; if (path.open && j === path.n - 1) break; }
      const powGo = !inCorner && !go && !runGo && dAcc > 0.15 && tS > 1.5 && strK < (this.level === 'mid' ? 1 / 400 : 1 / 140) && gapB < v * 0.5 + 4 && gapB + CL * 1.1 + 1 < pw(tS) + Math.max(0, cl) * tS && this.clockT - (this.lastAbort ?? -9) > 2;
      if (go || runGo || powGo || slowO || cornerGo || (diveOK && !noBrk && this.clockT - (this.lastAbort ?? -9) > 2)) {
        const cur = Math.abs(dlat) > 0.5 ? (dlat > 0 ? -1 : 1) : 0; // もう寄っている側（相手の前を横切らない）
        const cS = cornerSg || (dlat > 0 ? -1 : 1);
        const inS = powGo && !go ? (roomOK(cS) ? cS : -cS) : cornerGo && !go ? (cur || Math.sign(this.kS[pi]) || 1) : slowO && !go && cur ? cur : slowO && !go ? (Math.abs(sideX(1)) <= lim ? (Math.abs(sideX(-1)) <= lim ? (cornerSg || (dlat > 0 ? -1 : 1)) : 1) : -1) : cornerSg || (dlat > 0 ? -1 : 1);
        // 相手のすぐ後ろ（0.3 秒＋4m 以内）で、もう寄っている側の反対へは出ない（相手の後ろを横切ってぶつかった）
        const okS = (sg) => roomOK(sg) && reach(clamp(sideX(sg), -lim, lim), 0, powGo) && !(cur && sg !== cur && gapB < v * 0.3 + 4);
        // アウト側から出るのは、ブレーキの 1 秒より手前（直線のうち）から。中級（先読みの点へ向けて切るハンドル）は半径 40m 以上のコーナーだけ（アウト側の端を回りきれずにコースの外へ出た）
        const outOK = cornerGo || (brakeD > v * 1.0 && (this.level !== 'mid' || (cJ >= 0 && Math.abs(this.kS[cJ]) < 1 / 40)));
        const sg = okS(inS) ? inS : (go || cornerGo || runGo || powGo) && (outOK || runGo || powGo) && okS(-inS) ? -inS : 0; // イン側が閉まっていればアウト側から（並んで回り、次のコーナーのイン側になる）
        if (sg) { A.st = 'pull'; A.side = sg; A.t = 0; A.dive = !go && !slowO && !cornerGo; A.maxLat = 0; A.slow = slowO; A.cg = cornerGo && !go; A.pow = powGo; A.where = go ? (longS ? 'straight' : 'brake') : runGo ? 'exit' : powGo ? 'power' : cornerGo ? 'corner' : slowO ? 'slow' : 'brake'; }
      }
    } else if (A.st === 'pull' || A.st === 'along') {
      if (overl) A.st = 'along';
      // やめる：出る側の幅が無くなった・並べないままコーナーに入った（イン側のダイブで間に合う間は続ける）・長すぎる
      const fit = Math.abs(clamp(sideX(A.side), -lim, lim) - po.lat) >= W + 0.25; // 道の端までに、相手の横へ入る幅がある
      A.maxLat = Math.max(A.maxLat || 0, Math.abs(dlat));
      const tight = A.maxLat > W + 0.6 && Math.abs(dlat) < W + 0.15 && ds > CL * 0.3; // 一度横へ出たあと、横の間隔が詰まってきた（相手がラインへ寄ってきた）のに、まだ前に出ていない
      // やめる条件（第6段階 第4章で 2 つの見込みにまとめた。前は pw・cross・overlap・hp・cg・fit・room・tight・fall・time の 10 種類）：
      //  ov（並べる見込みが無い）：決める所で、そこまでに近づく分を足しても並べていない見込み。ovAt(t)＝t 秒後に相手の車長の何割まで並んでいるか（近づく速さのまま）
      //    ・頂点の 1.6 秒＋10m 手前（turnIn）で 40% 未満（前の overlap。相手は頂点へ寄ってくる。40% 以上なら相手は B5 で幅を残す）
      //    ・きついコーナー（ヘアピン。中級は半径 60m 未満も）のアウト側で、ブレーキの 1 秒手前までにバンパーが並んでいない（前の hp）
      //    ・表 ADV の ovBrk（パワーの車）：ブレーキを始める所（0.6 秒手前か、もう減速している）で前に出きっていない（前の pw）
      //  room（出る側に幅が無い見込み）：ブレーキを始める所でまだ横へずれきっていない（前の cross）、相手の横へ入る幅が道の端までに無い（fit）・
      //    ほかの車がいる（room）、一度横へ出たあと相手が寄ってきて横の間隔が詰まった（tight）。並んでいる（overl）間は cross だけ見る（B5 で相手が幅を残す）
      //  time：並べないまま 12 秒（ずっと遅い車を抜きにいった（slowO）のは 4 秒：鈴鹿の 3km 付近からの長い右で、計画より遅い前の車の斜め後ろのアウト側に 12 秒いてコースの外へ滑り出ていた）、コーナーの中で並びにいった（cornerGo）のが 6 秒・半径 25m 未満のきつい所に入った（前の cg）。並んでいる間は見ない
      //  （前の fall「直線で離されていく」は、近づく速さを 0 以上にした値で見ていて一度も当たらなかったので外した）
      const turnIn = cornerSg !== 0 && cornerD < Math.max(20, v * 1.6 + 10); // 決める所：頂点の 1.6 秒＋10m 手前（まだまっすぐブレーキを踏んでいる間に、並べなければ後ろへ下がる）
      const ovAt = (t) => (CL - ds + cl * t) / CL;
      const brkNow = (Number.isFinite(brakeD) && brakeD < v * 0.6) || v > this.profile[pi] + 0.5;
      const tightC = (!wideC || (this.level === 'mid' && cJ >= 0 && Math.abs(this.kS[cJ]) > 1 / 60)) && A.side !== cornerSg;
      const ovLow = (!A.slow && !A.cg && turnIn && ovAt(Math.min(1.5, cornerD / Math.max(5, v))) < 0.4) // 速く近づいているときは、頂点までに近づく分（1.5 秒まで）を足して見る
        || (!A.slow && tightC && Number.isFinite(brakeD) && brakeD < v * 1.0 && gapB > -0.3)
        || (A.pow && tk.ovBrk != null && brkNow && ovAt(0) < tk.ovBrk);
      const clearLat = A.side * -dlat >= W + 0.2;
      // 自分が出る側の端（目標の端 lim より 0.4m 外）を越えて滑り出ている：並んでいてもやめる（第6段階 第4章：鈴鹿の 3.3km 付近の長い右で、アウト側に並んだまま 150km/h で外へ滑り出ていた）
      const offEdge = A.side * pr0lat > lim + 0.4;
      const roomLow = offEdge || (!A.slow && Number.isFinite(brakeD) && brakeD < v * 0.3 && !clearLat && gapB > -0.5) || (!overl && (!fit || !roomOK(A.side, 0.6) || tight));
      const tEnd = !overl && (A.t > 12 || (A.slow && A.t > 4) || (A.cg && (A.t > 6 || Math.abs(this.kS[pi]) > 1 / 25)));
      const why = ovLow ? 'ov' : roomLow ? 'room' : tEnd ? 'time' : null;
      if (why) { A.st = 'follow'; A.t = 0; A.side = 0; this.lastAbort = this.clockT; this.abortWhy = why; }
      if (ds < -(CL + 2)) A.st = 'done'; // 抜ききった
    }
    if (A.st === 'follow') {
      // 並びかけをやめた直後で、まだ相手の斜め後ろ（横にずれたまま）：横の位置を保って（近ければ 0.6m 離れて）下がり、後ろへ回ってからラインへ戻る（すぐ戻ると相手に当たる。速く近づいているときは、その 2 秒分だけ手前から）
      // ただし次のコーナーのアウト側にいるときは保たない（相手は頂点へ離れていく。アウトの位置のままブレーキの区間に入ると、その線で曲がれる速さを越えて
      // コースの外へ出ていた：SUGO の最終コーナー）。下のふつうの後ろにつく走りでラインへ戻る
      // vRef：前の車の速さと比べる自分の速さ（計画の目標速度。直線の目標速度は届かない上限（ブレーキの点から逆算した値で 250km/h を越える）なので、今の速さ＋12m/s まで。
      // 計画のままでは、直線でふつうに走っている前の車まで「ずっと遅い（60% 未満）」と見て後ろにつく走りを外し、ふつうの回避の広い車間（1.8m＋0.12 秒）で抑えていた）
      const vRef = Math.min(this.profile[po.i], Math.max(v, vo) + 12);
      // 速い（120km/h 超）長いコーナーの中（半径 150〜400m）でアウト側にいるときも同じ（ブレーキの区間が無いので見ていなかった：鈴鹿の 3.3km 付近の長い右で、アウト側の位置を保ってコースの外へ）
      const kSg = v > 33 && Math.abs(this.kS[pi]) > 1 / 400 && Math.abs(this.kS[pi]) < 1 / 150 ? Math.sign(this.kS[pi]) : 0;
      const outSide = (cornerSg !== 0 && Math.sign(-dlat) === -cornerSg && Number.isFinite(brakeD) && brakeD < v * 2) || (kSg !== 0 && Math.sign(-dlat) === -kSg);
      // 前の車がずっと遅い（自分の計画の 70% 未満）ときは、やめてから 3 秒まで（ずっと保つと、ゆっくり譲っている前の車の斜め後ろで同じ速さのまま止まっていた：鈴鹿の青旗の試験）
      if (!outSide && (vo > vRef * 0.7 || this.clockT - (this.lastAbort ?? -9) < 3) && ds > 0 && Math.abs(dlat) >= 0.6 && Math.abs(dlat) < G + 1.5 && ds < CL + 2.5 + cl * 2) return { want: clamp(pr0lat + (dlat > 0 ? -1 : 1) * (Math.abs(dlat) < G + 0.5 ? 0.6 : 0), -lim, lim) - path.lineOff[pi], cap: vo - (cornerPhase ? 3 : 1.5), hard: true }; // ブレーキの区間・コーナーの中は強めに下がる（相手は頂点へ寄ってくる）
      if (ds <= 0) return { skip: true }; // 横に並んでいる：ふつうの回避に任せる
      // 前の車がずっと遅い（自分の計画の 60% 未満：譲っている・ミスで止まりかけている）ときは、ふつうの回避（遅い車を速さを保って避ける）に任せる。
      // 後ろにつく速さの上限で同じ速さに落とすと近づく速さが無くなり、出る条件（slowO）を満たせずに後ろで待ち続けていた（鈴鹿の青旗の試験：シケインで 25km/h）
      if (vo < vRef * 0.6) return { skip: true };
      // 斜め後ろ（横に G 以上ずれている）でも、ラインのまま真後ろと同じ車間で走る（ふつうの回避に任せると、ヘアピンで前の車から横へ逃げてアウトへはらみ、
      // 立ち上がりで大きく離されていた。車間を見ないと、ラインが相手の位置へ寄っていく所で速く近づいて当たった）
      // ヘアピン（半径 30m 未満）の手前・中以外では、斜め後ろ（横に G 以上）ならふつうの回避に任せる（遅い車の横へ速さを保って出ていく。第1章のまま）
      // やめた直後（3 秒以内）で、まだ前の車の斜め後ろ（鼻先が相手の真ん中より後ろ）にいて、ブレーキの区間が近い（1.5 秒以内）・コーナーの中のときは、ふつうの回避に任せず
      // 後ろにつく車間で下がる（横の位置は相手の後ろへ回るまで保つ）。ふつうの回避は横に G 離れていれば抑えないので、軽い車が自分の遅いブレーキのまま斜め後ろで
      // コーナーへ入り、頂点へ寄る相手の後ろの角に当たっていた（つくばの1コーナー。第6段階 第3章）
      const backOff = this.clockT - (this.lastAbort ?? -9) < 3 && ds > CL * 0.6 && (cornerPhase || (Number.isFinite(brakeD) && brakeD < v * 1.5));
      if (!backOff && Math.abs(dlat) >= G - (this.level !== 'mid' ? 0 : 0.4) && (ds <= CL + 0.5 || !cornerPhase || wideC)) return { skip: true };
      // 前の車（AI）の計画の速さ（aiProf）：相手が先へ進む点では、相手の計画より速くならないようにブレーキを踏む（planBrake の fol）。
      // 前の車の方がブレーキが早い（腕前が低い）と、ブレーキの区間で近づく速さを消しきれずに追突していた
      // 近い（バンパーの間が 0.6 秒＋3m 以内）ときだけ：離れているのに前の車と同じ所でブレーキを踏むと、速い車でも追いつけなかった
      if (o.aiProf && o.aiProf.length === path.n && gapB < v * 0.6 + 3) this.fol = { prof: o.aiProf, i0: po.i, k: Math.min(1, o.aiPace ?? 1) * (vo < o.aiProf[po.i] * 0.97 ? Math.max(0.6, vo / Math.max(1, o.aiProf[po.i])) : 1) }; // 今、計画より遅く走っている（ミス）ならその割合も
      // B1：後ろにつく車間（バンパーの間）は 0.8m＋速さ×0.06 秒（100km/h で約 2.5m。前は 0.8m＋0.12 秒で約 4.1m）。
      // B4（立ち上がり重視）：ブレーキの区間（減速している間）だけ +0.12 秒分あけて、少し早めにブレーキを踏む。頂点から先は詰めた車間に戻るので、
      // 前の車の速さに抑えられずに自分の速さで頂点を回って早くアクセルを踏み、立ち上がりで近づいて次の直線の後流（B2）につなぐ
      const braking = cornerPhase && v > this.profile[pi] + 0.5;
      // 何で勝っているかで変える（表 ADV の bk）：パワー（straight）は +0.08 秒・この先が 150m 以上の直線なら +0.06 秒（第2章は +0.12：離れすぎて直線で後流に入れなかった）。
      // ブレーキング（brake）・グリップ（corner）は +0.04 秒だけ（詰めたままブレーキの区間に入り、イン側へ・コーナーの中で並ぶ）
      const bk = exitStr > 150 ? tk.bkLong : tk.bk;
      // 直線でも、ブレーキの区間の手前（1.5 秒以内）は 0.8m＋0.06 秒まで広げる（前の車が強くブレーキを踏みそうな所。第6段階 第4章：直線で詰めた車間 1.7m のまま
      // ブレーキの区間に入り、ミスで早く・強く踏んだ前の車に追突していた：富士のヘアピンの手前）
      const preB = !inCorner && Number.isFinite(brakeD) && brakeD < v * 1.5;
      const gap = Math.min(ds, u > 0 ? u : ds) - (CL + (braking ? 0.8 + v * bk : inCorner ? 0.8 + v * 0.04 : preB ? 0.8 + v * 0.06 : 0.5 + v * 0.035));
      // 近づく速さの上限：バンパーの間 0.8m を残して前の車の速さまで落とせる速さ（計画の減速度の 0.8 倍。前の車がブレーキを踏んで急に近づいたとき）
      const aB = (this.planned ? this.mrg.brk * this.lim.aBrk(v) : 7) * this.pushK(), bump = Math.min(ds, u > 0 ? u : ds) - CL;
      const rel = Math.max(0.6, aB * 0.85 - Math.max(0, A.aO ?? 0)); // 相手より強く踏める分（相手がブレーキを踏んでいる間は小さい）
      const cap = Math.min(vo + Math.max(-3, gap) * 0.9, vo + Math.sqrt(2 * rel * Math.max(0, bump - 0.8)));
      return { want: backOff && ds < CL + 1.5 && Math.abs(dlat) >= 0.6 ? clamp(pr0lat, -lim, lim) - path.lineOff[pi] : null, cap, hard: cap < v - 2 || backOff || ((A.aO ?? 0) > 4 && cl > 0 && bump < v * 0.25 + 2) }; // 前の車が強くブレーキを踏んでいて、近く（0.25 秒＋2m 以内）で近づいている：踏み込みの遅れ（0.25 秒）なしで踏む（つくばの2ヘアピンの手前で、後ろからバンパーに当たっていた）
    }
    if (A.st === 'done') return { skip: true };
    // アウト側で並んでいる間（pull・along で、次のコーナーのイン側でない）は、前の車の計画より遅くブレーキを踏まない（planBrake の fol）。アウト側から
    // ブレーキ勝負はしない：遅らせると曲がりきれずにはらみ、立ち上がりで相手に離されていた
    if (cornerSg !== 0 && A.side === -cornerSg && ds > -CL && o.aiProf && o.aiProf.length === path.n) this.fol = { prof: o.aiProf, i0: po.i, k: Math.min(1, o.aiPace ?? 1) };
    // pull・along：相手の横 G の位置（コースの中心から測って保つ）。届くまでにずれきれない見込みのときだけ後ろで待つ（B1）。
    // 道の端に押されて相手の横（車幅＋0.25m）に収まらないときは、横の位置はそのまま（相手へ寄らない）で下がる
    // 相手が横へ動いているときは 0.4 秒先の位置から G（こちらへ寄ってくる分だけ。離れていく分は追わない）
    const oLatV0 = Math.max(0, o.vu) * Math.sin(Math.atan2(path.tx[po.i], path.tz[po.i]) - o.h);
    let tgt = clamp(sideX(A.side) + (A.side * oLatV0 > 0 ? oLatV0 * 0.4 : 0), -lim, lim), cap = null;
    if (Math.abs(tgt - po.lat) < W + 0.25) { tgt = A.side * (pr0lat - po.lat) > 0 ? clamp(pr0lat, -lim, lim) : tgt; if (ds > -CL * 0.5) cap = vo - 2; }
    if (ds > 0) {
      const oLatV = Math.max(0, o.vu) * Math.sin(Math.atan2(path.tx[po.i], path.tz[po.i]) - o.h);
      const tR = clamp((Math.min(ds, u > 0 ? u : ds) - CL - 0.8) / Math.max(0.5, cl), 0, 1.2);
      const sg = A.side, room = Math.max(0, sg * (tgt - (po.lat - dlat)));
      const sep = Math.abs(dlat) + Math.min(room, Math.max(0, sg * (this.latV - oLatV)) * tR);
      // 加速の差で直線の上で並びにいくとき（A.pow）は、車幅＋0.2m 離れていれば抑えない（相手のラインが横へ動く所で 0.2〜0.3m 遅れただけで踏み、離されて tight でやめていた：鈴鹿の裏の直線）
      const gS = A.pow && !inCorner ? W + 0.2 : G - 0.2;
      if (Math.abs(dlat) < gS && sep < gS) {
        const gap = Math.min(ds, u > 0 ? u : ds) - (CL + 1.0 + 0.4 + v * 0.04);
        cap = Math.min(cap ?? 1e9, vo + Math.max(-3, gap) * 0.9);
      }
      // 並んでいて横の間隔が足りない（相手が寄ってきた）：少し下がる
      if (overl && Math.abs(dlat) < W + 0.2) cap = Math.min(cap ?? 1e9, vo - 1.5);
      // まだ横へずれきっていない（相手と横に車幅＋0.2m 離れていない）間は、やめたときに相手の後ろで止まれる速さまで（follow と同じ：計画の減速度の 0.85 倍から
      // 相手の減速度を引いた分で、バンパーの間 0.8m を残して相手の速さまで落とせる）。遅らせたブレーキで速く近づいたまま、並べずに相手の後ろへ当たっていた
      if (Math.abs(dlat) < W + 0.2) {
        const aB = (this.planned ? this.mrg.brk * this.lim.aBrk(v) : 7) * this.pushK(), bump = Math.min(ds, u > 0 ? u : ds) - CL;
        const rel = Math.max(0.6, aB * 0.85 - Math.max(0, A.aO ?? 0));
        cap = Math.min(cap ?? 1e9, vo + Math.sqrt(2 * rel * Math.max(0, bump - 0.8)));
      }
      if (cap != null && cap > 1e8) cap = null;
    }
    return { want: tgt - path.lineOff[pi], cap };
  }

  // B3：遅らせたブレーキの減速度の倍率（計画の余裕 brk を +0.05、限界の 97% まで）
  // ブレーキングで勝る相手（atk.type が brake）には +0.07（限界の 97.5% まで）。中級（先読みの点へ向けて切るハンドル）は +0.04・95% まで（イン側で止まりきれずに相手へ寄っていた）
  lateK() { const b = this.mrg?.brk || 0.9, lt = this.atk && this.lateO === this.atk.o ? (ADV[this.atk.type] ?? ADV.brake).late : null, mid = this.level === 'mid'; return Math.max(1, Math.min(mid ? 0.95 : lt ? lt[1] : 0.97, b + (mid ? 0.04 : lt ? lt[0] : 0.05)) / b); }
  // 相手の車 o に対して何で勝っているか（carAdvantage。相手ごとに一度だけ測る）
  advOf(o) {
    this.advC ??= new WeakMap();
    let a = this.advC.get(o);
    if (!a) {
      a = o.spec ? carAdvantage(this.car.spec, this.mrg, o.spec, o.aiMrg) : { type: 'brake', sc: {} };
      if (o.spec) a.Lo = carLimits(o.spec); // 相手の車の限界（ブレーキ勝負で詰められる距離 gainB）
      // pace：計画の目標速度で 1 周したときの時間の比（相手 ÷ 自分 − 1。相手が AI のときだけ）。速いほど攻める（push）を強める：0.4% 速いと 2 倍
      const pp = o.aiProf, path = this.path;
      if (pp && pp.length === path.n) { let tm = 0, to = 0; for (let i = 0; i < path.n; i++) { const l = path.lseg[i] || 2; tm += l / Math.max(3, this.profile[i]); to += l / Math.max(3, pp[i]); } a.pace = to / tm - 1; }
      this.advC.set(o, a);
    }
    return a;
  }
  pushK() { const b = this.mrg?.brk || 0.9, p = this.push || 0, f = 1 + (this.pushF || 0); return 1 + p * Math.max(0, Math.min(0.95 + 0.01 * f, b + 0.03 * f) / b - 1); } // 攻めている間のブレーキ（push）

  // A1：自分の進む線の予測。0〜H 秒先を 0.1 秒刻みで、今の点からの距離 d[k] と点の番号 i[k]（目標速度へ加速 3m/s²・減速 aB で近づける）
  predictOwn(pr, v, H, aB) {
    const path = this.path, n = path.n, prof = this.profile, K = Math.ceil(H / 0.1) + 1;
    if (!this._ownD || this._ownD.length < K) { this._ownD = new Float32Array(K + 10); this._ownI = new Int32Array(K + 10); }
    const d = this._ownD, ix = this._ownI;
    let j = pr.i, dj = 0, vv = v, acc = 0; // dj：点 j までの距離（今の点から）
    const nx = path.open ? (i) => Math.min(n - 1, i + 1) : (i) => (i + 1) % n;
    for (let k = 0; k < K; k++) {
      d[k] = acc; ix[k] = j;
      const p = prof[j] * (this.boost || 1);
      vv = p < vv ? Math.max(p, vv - aB * 0.1) : Math.min(p, vv + 0.3);
      acc += vv * 0.1;
      while (dj + (path.lseg[j] || 2) <= acc && !(path.open && j === n - 1)) { dj += path.lseg[j] || 2; j = nx(j); }
    }
    return { d: d.subarray(0, K), i: ix.subarray(0, K) };
  }

  // 計画した目標速度（planned）のブレーキ：この先の各点の目標速度まで、今の速さから減速するのに要る減速度の最大（＝ブレーキポイントに来たか）。
  // 計画の減速度の 0.9 倍を越えたらブレーキを始め、要る減速度に見合う量を踏む（ブレーキ装置の効き：踏み切りで brakeTorque×BRAKE_SYSTEM／(質量×3.4) G。空気抵抗の分は引く）。
  // 戻り値：ペダル（0〜1。BRAKE_SYSTEM で割らない）。oldBrake：目標速度との差だけで踏む従来の量（P 制御）
  // フェードしたパッドの効き（1 未満のとき AI が補う）。冷えたレース用パッドの弱さは補わない（目標速度・お手本の走りはそれを含めて合わせてあり、
  // 補うとライセンス試験のローリングスタートなどで踏み方が変わって接触した）
  padFade() {
    const car = this.car, bh = car.spec.brakeHeat;
    return bh && car.brakeT > bh.pad.fade ? car.padK ?? 1 : 1;
  }

  planBrake(pr, v, vt, vt0, oldBrake) {
    const car = this.car, path = this.path, n = path.n, prof = this.profile, sc = vt0 > 0 ? vt / vt0 : 1, L = this.lim, M = this.mrg;
    const s = car.spec, drag = (0.5 * 1.2 * s.cd * s.area * v * v) / s.mass, pk = this.padFade();
    const aPedal = (9.81 * s.brakeTorque * BRAKE_SYSTEM * pk) / (s.mass * 3.4); // 踏み切ったときのブレーキだけの減速度（タイヤの限界は超えうる：ABS）。パッドの効き（pk）の分だけ弱い
    // パッドの効きが落ちて、踏み切ってもタイヤの限界まで減速できないときは、その分だけ計画の減速度を下げる（早めに踏み始める。B15）
    const aPlan = M.brk * L.aBrk(v) * (pk < 1 ? Math.min(1, aPedal / Math.min(aPedal / pk, L.aBrk(v))) : 1) * (this.lateOn ? this.lateK() : this.pushK()); // B3：遅らせたブレーキ・攻める
    // A0：ラインから横へずれているときは、この先の点ごとのずらした線の曲がれる速さの比（ofs）で目標速度を見る（今の点の比 offK は sc から外す）
    const offAt = this.offAt, P0 = this.P, pV = this.pushV || 1, scN = (offAt ? sc / Math.max(0.3, this.offK) : sc) / pV;
    let req = 0, req0 = 0; // req0：前の車に合わせて落とした分を入れない（コースの計画だけの）要る減速度
    // 坂：その点までの高さの差の分だけ、ブレーキで取る減速が増える（下り）・減る（上り）。
    // ½v² + g·y0 = ½vj² + g·yj + （ブレーキ・抵抗の仕事）→ 要るブレーキの減速度 = (v²−vj²)/(2d) + g·(y0−yj)/d
    const Y = path.y, y0 = Y ? Y[pr.i] : 0;
    const D = (v * v) / (2 * Math.max(2, aPlan * 0.8)) + 25; // 下りの分だけ遠くまで見る
    const fol = this.fol;
    let folOn = false, reqF = 0; // reqF：前の車の計画に合わせるのに要る減速度（前の車と同じ所でブレーキを始める）
    for (let k = 1, d = path.lseg[pr.i] || 2; d < D; k++) {
      const j = path.open ? Math.min(n - 1, pr.i + k) : (pr.i + k) % n;
      if (fol && j === fol.i0) folOn = true;
      if (folOn && fol.prof[j] * fol.k + 0.3 < v) reqF = Math.max(reqF, (v * v - (fol.prof[j] * fol.k + 0.3) ** 2) / (2 * d) + (Y ? (G_ACC * (y0 - Y[j])) / d : 0));
      const tj = prof[j] * pV * Math.min(1, scN) * (offAt ? clamp(offsetCornerV(P0, path, j, offAt(j)) / Math.max(1, offsetCornerV(P0, path, j, 0)), 0.5, 1.05) : 1);
      const gy = Y ? (G_ACC * (y0 - Y[j])) / d : 0;
      if (tj < v) req = Math.max(req, (v * v - tj * tj) / (2 * d) + gy);
      if (prof[j] < v) req0 = Math.max(req0, (v * v - prof[j] * prof[j]) / (2 * d) + gy);
      d += path.lseg[j] || 2;
      if (path.open && j === n - 1) break;
    }
    let b = 0;
    if (req > 0.9 * aPlan || v > vt + 0.5) b = clamp((req - drag) / aPedal + 0.08 * (v - vt), 0, 1);
    if (reqF > 0.75 * aPlan) b = Math.max(b, clamp((reqF - drag) / aPedal, 0, 1));
    // 横に使っている割合：その分だけ踏む量を抑える。計画の速さ（目標速度）で見る：今の速さで見ると、計画より速くコーナーへ入ったとき
    // 横に使う割合が大きく見えてブレーキを弱め、さらに速いまま入ってしまう（鈴鹿のヘアピンへ 20m はみ出していた）
    const vu = Math.min(v, vt), use = (vu * vu * Math.abs(this.kS[pr.i])) / Math.max(0.1, M.lat * L.aLat(v));
    b = Math.min(b, Math.max(0, (aPlan * brakeShare(use) * 1.1 - drag) / aPedal));
    // コースの計画よりずっと遅れている（計画だけで見た要る減速度が計画の 1.5 倍を越えた）ときは踏み切る（ABS に任せる）。横の割合や横滑りで踏む量を
    // 抑えたままヘアピンへ着くと、曲がり切れずにコースの外へ出る（ニュル GP の 1 コーナーで GT-R・スープラが 10 秒以上失っていた）。
    // 前の車に合わせて目標速度を落とした分（sc）では踏み切らない（混走で急に踏み切ると後ろの車とぶつかった）
    // ライセンス試験（お手本・他車）では使わない（fullBrake: false。ゴールドはこれを入れる前の走りで測ってあり、混走の展開が変わって接触した）
    if (req0 > 1.5 * aPlan && this.fullBrake) b = 1;
    this.req = req;
    return Math.max(b, (oldBrake * 0.5) / BRAKE_SYSTEM);
  }

  // 特級・超級のハンドル：ラインの曲がりから必要な舵角を前もって切り（フィードフォワード）、ラインからの横のずれ・向きのずれ・ヨーレートの偏差を打ち消す（フィードバック）。
  // 先読みの点へ向けて切るだけ（steerToward）だと、高速では先読みが遠くなってコーナーの内側を削る・反応が遅れて外へはらむ（ニュルで 2m 前後ずれる）。
  // extra：ラインからの目標のずらし量（追い抜き・回避）
  // 段階4：追い抜きの計画（0.2 秒ごと）。前の車（150m 以内）より第1候補の目標速度が速いとき、
  // 「第2・第3候補へ移る地点（今から 0〜300m 先）」のそれぞれについて、ライン上の累積時間で自分と相手がその先の各地点を通る時刻を見積もり、
  // 移るまでは相手の後ろ（追いついたら相手の速さ）、移ったあとは候補の目標速度で走るとして、相手の前に（車長＋4m）出る地点を求める。
  // 横に並んでいる間に候補と相手の線（第1候補）の間隔が足りない所があれば、その案は使えない。一番早く前に出られる案の移る地点が「今」なら候補へ移る
  overtakePlan(dt, pr, others) {
    const car = this.car, path = this.path, n = path.n, CL = car.spec.car.length;
    if ((this.planT -= dt) > 0 && !this.plan) return;
    this.planT = 0.2;
    // 前の一番近い車
    let opp = null;
    for (const o of others) {
      if (NR_CULL(path) && (Math.abs(o.x - car.x) > 200 || Math.abs(o.z - car.z) > 200)) continue;
      const po = path.project(o.x, o.z, NR_CULL(path) ? o.prHint ?? -1 : -1); o.prHint = po.i;
      let ds = po.s - pr.s; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length;
      if (ds > -(CL + 6) && ds < 150 && (!opp || ds < opp.ds)) opp = { o, po, ds };
    }
    const P = this.plan;
    // 前の車が青旗で端に寄って譲っている（yieldLat）：候補の線で計画を立てず、回避（反対側を空けて抜く）に任せる
    if (opp && opp.o.yieldLat != null) { if (P) { this.why = "yield"; this.plan = null; } return; }
    if (P) {
      P.t += dt;
      // 前に出た・相手がいなくなった・長すぎる → 第1候補へ戻る
      if (!opp || opp.o !== P.o || opp.ds < -(CL + 8) || P.t > 20) { this.why = !opp ? "noopp" : opp.o !== P.o ? "chg" : P.t > 20 ? "time" : "done"; this.plan = null; return; }
      // この先 60m で候補の間隔が足りなくなるのに、まだ前に出ていない → やめて後ろへ
      // まだ横に並んでいない（相手の後ろ 2m 以上）のに、この先 80m で候補の間隔が足りなくなる → やめて後ろへ。並んだあとは候補を走り切る（間隔は通常の回避と速度の制限で取る）
      if (opp.ds > CL * 0.6 && !this.bold) { const C = this.cands[P.c]; for (let k = 0, d = 0; d < 80; k++) { const j = (pr.i + k) % n; if (C.sep[j] < OVT_G - 0.4) { this.why = "sep80"; this.retreat = { o: P.o, t: 12 }; this.plan = null; return; } d += path.lseg[j]; } }
      return;
    }
    if (!opp || opp.ds < (this.retreat ? CL + 3 : CL)) return; // 横に並んでいる車は通常の回避に任せる
    const io = opp.po.i, vo = Math.max(3, opp.o.vu);
    const tAt = (T, a, b) => { let x = T[b] - T[a]; if (x < 0) x += T[T.length - 1]; return x; }; // ライン上の a→b の時間
    // 相手の走り：相手の車の性能で第1候補を走ったときの累積時間（車ごとにキャッシュ）を、今の速さとの比で合わせる
    const To = oppTimes(path, opp.o.spec);
    const rho = clamp(vo / Math.max(5, To.v[io]), 0.5, 1.3);
    const oppT = (j) => tAt(To.T, io, j) / rho; // 相手がライン上の点 j を通る時刻（今から）
    // この先 400m で、相手より速く走れる見込みがなければ追い抜かない
    { let j = pr.i; for (let d = 0; d < 400; ) { d += path.lseg[j]; j = (j + 1) % n; } if (tAt(this.T1, pr.i, j) > oppT(j) - 0.05) return; }
    const follow = (CL + 3) / vo;
    const oDev = opp.po.lat - path.lineOff[io]; // 相手の第1候補からのずれ（＋＝右）：この先も同じだけずれているとみる
    let best = null;
    for (let c = 0; c < 2; c++) {
      const C = this.cands[c], Tc = this.Tc[c];
      // 相手のすぐ後ろ（車長＋6m 以内）で、相手の反対側にいるときはその側の候補へ移らない（相手の後ろを横切る）
      if (opp.ds < CL + 6 && C.side * (pr.lat - opp.po.lat) < -0.5) continue;
      for (let d0 = 0; d0 <= 300; d0 += 20) {
        let myT = 0, j = pr.i, s = 0, sw = false, ok = true, done = null, prevJ = pr.i;
        while (s < 1500) {
          const step = 5; let jj = j; for (let q = 0; q < step; q++) { s += path.lseg[jj]; jj = (jj + 1) % n; }
          if (!sw && s >= d0) sw = true;
          myT += tAt(sw ? Tc : this.T1, prevJ, jj);
          prevJ = jj; j = jj;
          let ds = ((j - io + n) % n); const ahead = ds < n / 2; // j が相手より先か
          const to = ahead ? oppT(j) : -1;
          if (!sw) { if (ahead) myT = Math.max(myT, to + follow); continue; }
          // 候補の上：相手の近く（前後に車長＋6m 分と 0.6 秒）では、第1候補との間隔が要る
          if (ahead && Math.abs(myT - to) < (CL + 6) / vo + 0.6 && C.sep[j] - Math.max(0, C.side * oDev) < OVT_G - 0.1) { ok = false; break; }
          if (ahead && myT + (CL + 8) / vo < to) { done = { myT, j }; break; }
        }
        if (ok && done && (!best || done.myT < best.myT)) best = { c, d0, myT: done.myT };
      }
    }
    if (best && best.d0 === 0) { this.plan = { c: best.c, o: opp.o, t: 0 }; this.retreat = null; }
    this.lastBest = best;
  }

  // line：沿う線（追い抜き中は第2・第3候補。extra はその線からのずらし量）
  ultraSteer(pr, extra, dt, line = this.path) {
    const car = this.car, path = line, n = path.n, v = Math.max(car.speed, 1);
    const nxt = (i) => (i + 1) % n;
    // ラインの曲率は 2m ごとの点から求めるので細かく揺れる（そのまま使うとハンドルが小刻みに振れる）：前後 8m で平均したもの
    if (!Object.prototype.hasOwnProperty.call(path, 'curvS')) { // 候補の線は第1候補を継いでいるので、自分の曲率で作る
      const cs = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let sum = path.curv[i] * path.lseg[i], w = path.lseg[i]; const R = narrow(path, i) ? 3 : 8; // 狭い通りの角は長さ 8m ほどしか無い：ならしすぎると切り足りない
        for (let k = (i + 1) % n, d = path.lseg[i]; d < R; k = (k + 1) % n) { sum += path.curv[k] * path.lseg[k]; w += path.lseg[k]; d += path.lseg[k]; }
        for (let k = (i - 1 + n) % n, d = 0; d < R; k = (k - 1 + n) % n) { sum += path.curv[k] * path.lseg[k]; w += path.lseg[k]; d += path.lseg[k]; }
        cs[i] = sum / (w || 1);
      }
      path.curvS = cs;
    }
    // ライン上の向き（h と同じ向きの取り方）と、横のずれ（＋＝ラインより右）
    const i = pr.i, j = nxt(i);
    const psi = Math.atan2(path.lx[j] - path.lx[i], path.lz[j] - path.lz[i]);
    let he = car.h - psi; he = Math.atan2(Math.sin(he), Math.cos(he)); // ＋＝ラインより左を向いている（右旋回で h は減る）
    const e = pr.lat - (path.lineOff[i] + extra);
    // 先読みの曲率：舵の遅れ（切る速さの制限・タイヤの遅れ）の分だけ先（0.12〜0.35 秒先）の平均
    const t0 = 0.12, t1 = 0.35;
    let k = i, d = 0, ks = 0, kn = 0;
    while (d < Math.max(3, v * t1) && kn < 400) { if (d >= v * t0) { ks += path.curvS[k]; kn++; } d += path.lseg[k]; k = nxt(k); }
    const kap = kn ? ks / kn : path.curvS[i];
    // 必要な舵角：幾何（L·κ）＋コンプライアンスステア（横Gで切れ角が減る分）
    const ay = v * v * kap;
    const ff = Math.atan(car.L * kap) + ((STEER.cf + STEER.cr) * compK(car.spec) * Math.PI / 180) * clamp(ay / 9.81, -1.3, 1.3);
    // フィードバック：横のずれ（速度で割って高速ほど穏やかに）・向きのずれ・ヨーレート（w＞0＝右へ回る）
    const E = globalThis.process?.env || {}, KHE = +(E.KHE || 0.9), KHV = +(E.KHV || 30), KYAW = +(E.KYAW || 0.1); // 向きの補正は高速（30m/s〜）ほど弱く、ヨーレートの偏差で揺れを抑える（強すぎると 180km/h からのブレーキでハンドルが振れてスピン）
    const fb = -Math.atan((0.9 * e) / (v * 0.55 + 4)) + he * KHE * (KHV ? clamp(KHV / v, 0.3, 1) : 1) - KYAW * (car.w - v * path.curvS[i]);
    const lim = steerLimit(car.spec, car.L, car.speed);
    let st = clamp((ff + fb) / lim, -1, 1);
    // 前輪がグリップの頂点を越えて押し出している（アンダーステア）ときは、それ以上切り増さない（切るほど曲がらなくなる）
    if (car.slip > 1.15 && Math.abs(st) > Math.abs(this.lastSt || 0) && v > 8) st = this.lastSt + (st - this.lastSt) * 0.2;
    this.lastSt = st;
    return st;
  }
}

// 街を流すAI（道路グラフをランダムに巡回、左側通行）
// 曲がりのパスが縁石・分離帯から最低限とるべき距離（車線そのものがこれより狭いときは車線の余裕まで）
const TURN_MARGIN = -2.2;

export class CruiseAI {
  constructor(car, graph, from, to, cruise = 13, corridor = null) {
    this.car = car; this.graph = graph;
    this.corridor = corridor; // 曲がりのパスが道路からはみ出さないかの確認用
    this.a = from; this.b = to; this.c = this.pick(to, from);
    this.cruise = cruise;
    this.paused = false;
    this.stuck = 0; this.reverseT = 0;
    this.build();
  }

  pick(at, prev) {
    let opts = (this.graph[at] || []).map((e) => e.to).filter((x) => x !== prev);
    if (!opts.length) return prev;
    // 行き止まり（ショップ前など）には入らない
    const through = opts.filter((o) => (this.graph[o] || []).length > 1);
    if (through.length) opts = through;
    // 鋭角（Uターンに近い）曲がりは避ける
    const P = NODES[prev], A = NODES[at];
    if (P && A) {
      const ux = A.x - P.x, uz = A.z - P.z, ul = Math.hypot(ux, uz) || 1;
      const ok = opts.filter((o) => { const B = NODES[o]; const vx = B.x - A.x, vz = B.z - A.z; return (ux * vx + uz * vz) / (ul * (Math.hypot(vx, vz) || 1)) > -0.35; });
      if (ok.length) opts = ok;
    }
    return opts[Math.floor(Math.random() * opts.length)];
  }

  // 左側車線の中心線 a→b（道路の折れ線に沿う）
  laneLine(a, b) {
    const r = townRoadBetween(a, b);
    const A = NODES[a], B = NODES[b];
    let P = [A, B];
    if (r && r.smooth) { // 曲線補間した道路だけ折れ線を辿る（ループ道路で同じノードが2回出るため）
      const poly = cachedPoly(r);
      const near = (n) => { let bi = 0, bd = 1e18; poly.forEach((p, i) => { const d = (p.x - n.x) ** 2 + (p.z - n.z) ** 2; if (d < bd) { bd = d; bi = i; } }); return bi; };
      const ia = near(A), ib = near(B);
      P = ia <= ib ? poly.slice(ia, ib + 1) : poly.slice(ib, ia + 1).reverse();
      if (P.length < 2) P = [A, B];
    }
    // 分離帯のある道路は左側（走行）車線、分離帯のない複数車線道路は内側車線を走る
    const o = r ? (r.lanes >= 2 && !r.median ? r.laneW * 0.5 : laneOffset(r)) : 0;
    const out = [];
    for (let i = 0; i < P.length; i++) {
      const p0 = P[Math.max(0, i - 1)], p1 = P[Math.min(P.length - 1, i + 1)];
      const dx = p1.x - p0.x, dz = p1.z - p0.z, l = Math.hypot(dx, dz) || 1;
      out.push({ x: P[i].x + (dz / l) * o, z: P[i].z - (dx / l) * o }); // 左 = (fz, -fx)
    }
    const cum = [0];
    for (let i = 1; i < out.length; i++) cum.push(cum[i - 1] + Math.hypot(out[i].x - out[i - 1].x, out[i].z - out[i - 1].z));
    const L = cum[cum.length - 1];
    const at = (d) => {
      d = Math.max(0, Math.min(L, d));
      let i = 0;
      while (i < cum.length - 2 && cum[i + 1] < d) i++;
      const t = (d - cum[i]) / ((cum[i + 1] - cum[i]) || 1);
      const a0 = out[i], a1 = out[i + 1];
      return { x: a0.x + (a1.x - a0.x) * t, z: a0.z + (a1.z - a0.z) * t, fx: (a1.x - a0.x) / ((cum[i + 1] - cum[i]) || 1), fz: (a1.z - a0.z) / ((cum[i + 1] - cum[i]) || 1) };
    };
    return { pts: out, cum, len: L, at };
  }

  // a→b の車線 → 交差点bの曲がり（2次ベジェ）→ b→c の車線 の折れ線を作る
  build() {
    const L1 = this.laneLine(this.a, this.b), L2 = this.laneLine(this.b, this.c);
    const e1 = L1.at(L1.len), s2 = L2.at(0);
    const cos = e1.fx * s2.fx + e1.fz * s2.fz;
    const Rmax = Math.min(14 + (1 - cos) * 6, L1.len * 0.45, L2.len * 0.45);
    // 道路（縁石の内側）に収まる最大の R を探す
    const search = () => {
      let b = null;
      for (let R = Rmax; R >= 1.5; R *= 0.82) {
        const cand = this.turnCurve(L1, L2, R, cos);
        let need = TURN_MARGIN;
        if (this.corridor) need = Math.max(TURN_MARGIN, Math.max(this.corridor.query(cand.E.x, cand.E.z).d, this.corridor.query(cand.X.x, cand.X.z).d) - 0.05);
        if (!this.corridor || cand.curve.every((p) => this.corridor.query(p.x, p.z).d < need)) return { ...cand, ok: true };
        if (!b || cand.worst < b.worst) b = cand;
      }
      return b;
    };
    this.swing = 0;
    // 同じ道路のゆるい折れ（交差点ではない）は、車線をそのまま折り曲げる（分離帯の角を切らない）
    const rA = townRoadBetween(this.a, this.b), rB = townRoadBetween(this.b, this.c);
    const midBend = rA && rA === rB && cos > 0.3 && rA.nodes.indexOf(this.b) > 0 && rA.nodes.indexOf(this.b) < rA.nodes.length - 1;
    let best = midBend ? this.turnCurve(L1, L2, 0.01, cos) : search();
    // 収まらない鋭い曲がり（分離帯のない狭い道）は、外側へ膨らんでから曲がる
    const r1 = townRoadBetween(this.a, this.b), r2 = townRoadBetween(this.b, this.c);
    if (!best.ok && cos < -0.3 && r1 && r2 && !r1.median && !r2.median) {
      const cross = e1.fx * s2.fz - e1.fz * s2.fx; // 正＝右折
      const hw = Math.min(r1.width, r2.width) / 2;
      const o = laneOffset(r1);
      this.swing = (cross > 0 ? 1 : -1) * Math.max(0, hw - 2.1) - o; // 左の法線方向
      const alt = search();
      if (alt.ok || alt.worst < best.worst) best = alt; else this.swing = 0;
    }
    const { R, E, X, curve } = best;
    const pts = [];
    for (let i = 0; i < L1.pts.length && L1.cum[i] < L1.len - R - (this.swing ? 10 : 0); i++) pts.push(L1.pts[i]);
    pts.push(E);
    const turnStart = pts.length - 1;
    pts.push(...curve);
    pts.push(X);
    const exitIdx = pts.length - 1;
    for (let i = 0; i < L2.pts.length; i++) if (L2.cum[i] > R) pts.push(L2.pts[i]);
    if (pts.length === exitIdx + 1) pts.push(L2.at(L2.len));
    this.pts = pts;
    this.cum = [0];
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    this.exitS = this.cum[exitIdx];
    this.turnS0 = this.cum[turnStart];
    this.turnCos = cos;
    this.turnLen = this.exitS - this.turnS0;
    this.turnR = R;
  }

  turnCurve(L1, L2, R, cos) {
    const E = L1.at(L1.len - R), X = L2.at(R);
    if (this.swing) {
      // 左の法線 = (fz, -fx)
      E.x += E.fz * this.swing; E.z -= E.fx * this.swing;
      X.x += X.fz * this.swing; X.z -= X.fx * this.swing;
    }
    let C;
    if (cos < -0.9) {
      C = { x: (E.x + X.x) / 2 + E.fx * R * 1.2, z: (E.z + X.z) / 2 + E.fz * R * 1.2 };
    } else {
      const den = E.fx * X.fz - E.fz * X.fx;
      if (Math.abs(den) < 0.05) C = { x: (E.x + X.x) / 2, z: (E.z + X.z) / 2 };
      else {
        const t = ((X.x - E.x) * X.fz - (X.z - E.z) * X.fx) / den;
        C = { x: E.x + E.fx * t, z: E.z + E.fz * t };
        // 交点が離れすぎる場合は中点寄りに
        const mx = (E.x + X.x) / 2, mz = (E.z + X.z) / 2;
        if (Math.hypot(C.x - mx, C.z - mz) > R * 2) C = { x: mx, z: mz };
      }
    }
    const curve = [];
    for (let k = 1; k < 12; k++) {
      const u = k / 12;
      curve.push({ x: (1 - u) * (1 - u) * E.x + 2 * (1 - u) * u * C.x + u * u * X.x, z: (1 - u) * (1 - u) * E.z + 2 * (1 - u) * u * C.z + u * u * X.z });
    }
    let worst = -1e9;
    if (this.corridor) for (const p of [E, ...curve, X]) worst = Math.max(worst, this.corridor.query(p.x, p.z).d);
    return { R, E, X, curve, worst };
  }

  project(x, z) {
    let best = 0, bd = 1e18;
    for (let i = 0; i < this.pts.length - 1; i++) {
      const a = this.pts[i], b = this.pts[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l2));
      const px = a.x + dx * t, pz = a.z + dz * t;
      const d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < bd) { bd = d; best = this.cum[i] + Math.sqrt(l2) * t; }
    }
    return best;
  }

  pointAt(s) {
    const c = this.cum;
    if (s >= c[c.length - 1]) { const p = this.pts[this.pts.length - 1]; return { x: p.x, z: p.z }; }
    let i = 0;
    while (i < c.length - 2 && c[i + 1] < s) i++;
    const a = this.pts[i], b = this.pts[i + 1];
    const t = (s - c[i]) / ((c[i + 1] - c[i]) || 1);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }

  update(dt, others = []) {
    const car = this.car;
    if (this.paused) { car.input = { throttle: 0, brake: 1, steer: 0 }; this.reverseT = 0; this.stuck = 0; if (car.gear < 1) car.gear = 1; return; } // 止めている間（パッシングの会話中など）はバックしない
    // 峠道の行き止まり（道の端）：手前で向きを変える（町のモードでは見えない所で入れ替える）
    const rd = townRoadBetween(this.a, this.b);
    if (rd && rd.touge && (this.graph[this.b] || []).length <= 1 && Math.hypot(NODES[this.b].x - car.x, NODES[this.b].z - car.z) < 14) {
      if (this.onDeadEnd && this.onDeadEnd()) return;
      const lo = laneOffset(rd) * 2;
      const h = car.h + Math.PI;
      car.place(car.x - Math.cos(car.h) * lo, car.z + Math.sin(car.h) * lo, h, 0); // 旧進行方向の右へ（左 = (cos h, -sin h)）
      const nb = this.a; this.a = this.b; this.b = nb; this.c = this.pick(this.b, this.a);
      this.build();
      return;
    }
    let s = this.project(car.x, car.z);
    if (s >= this.exitS) {
      this.a = this.b; this.b = this.c; this.c = this.pick(this.b, this.a);
      this.build();
      s = this.project(car.x, car.z);
    }
    const look = 5 + car.speed * 0.45;
    const tgt = this.pointAt(s + look);
    const steer = steerToward(car, tgt.x, tgt.z);
    // 曲がりの手前で減速（曲がりの鋭さと半径から）
    const cos = this.turnCos;
    const rad = this.turnR / Math.max(0.3, Math.tan(Math.max(0.05, Math.acos(Math.max(-1, Math.min(1, cos)))) / 2));
    const vTurn = cos > 0.95 ? this.cruise : Math.max(2.5, Math.min(this.cruise, Math.sqrt(4.0 * Math.max(2, rad))));
    const toTurn = this.turnS0 - s;
    let vt = this.cruise;
    if (s < this.exitS) vt = Math.min(vt, toTurn > 0 ? Math.sqrt(vTurn * vTurn + 2 * 2.2 * toTurn) : vTurn);
    // 峠道：先のノード列の曲がり具合から減速（ノード間隔10mの1本道）
    const road = townRoadBetween(this.a, this.b);
    if (road && road.touge) {
      vt = this.cruise;
      const ia = road.nodes.indexOf(this.a), ib = road.nodes.indexOf(this.b);
      const dir = ib > ia ? 1 : -1;
      const here = s - this.project(NODES[this.b].x, NODES[this.b].z); // b からの距離（負＝手前）
      for (let k = 0; k < 6; k++) {
        const i0 = ib + dir * (k - 1), i1 = ib + dir * k, i2 = ib + dir * (k + 1);
        if (i0 < 0 || i2 < 0 || i0 >= road.nodes.length || i2 >= road.nodes.length) break;
        const A = NODES[road.nodes[i0]], B = NODES[road.nodes[i1]], C = NODES[road.nodes[i2]];
        const ux = B.x - A.x, uz = B.z - A.z, vx = C.x - B.x, vz = C.z - B.z;
        const ang = Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz));
        const R = Math.hypot(vx, vz) / Math.max(1e-3, ang);
        const vlim = Math.sqrt(2.6 * R);
        const dist = Math.max(0, k * 10 - here);
        vt = Math.min(vt, Math.sqrt(vlim * vlim + 2 * 2.0 * dist));
      }
    }
    // 進行方向とパスの向きがずれている間（曲がった直後など）は加速しない
    const p0 = this.pointAt(s), p1 = this.pointAt(s + 3);
    const ang = Math.atan2(p1.x - p0.x, p1.z - p0.z);
    let herr = Math.abs(((car.h - ang + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (herr > 0.25) vt = Math.min(vt, Math.max(2.5, 9 * (1 - (herr - 0.25) / 0.8)));
    // 前方の同じ向きの車には追従。待ちが長いときは横をすり抜ける（デッドロック防止）
    const f0 = Math.sin(car.h), f1 = Math.cos(car.h);
    let blocked = false;
    if (this.squeeze > 0) this.squeeze -= dt;
    else {
      for (const o of others) {
        const ox = o.x - car.x, oz = o.z - car.z;
        const u = ox * f0 + oz * f1, w = ox * -f1 + oz * f0;
        const same = Math.cos(o.h - car.h) > 0.3;
        if (u > 0 && u < 22 && Math.abs(w) < 2.6 && (same || u < 9)) { vt = Math.min(vt, Math.max(0, (u - 7) * 0.6)); blocked = true; }
      }
    }
    this.wait = blocked && car.speed < 1 ? (this.wait || 0) + dt : 0;
    if (this.wait > 2.5) { this.wait = 0; this.squeeze = 3; }
    const err = vt - car.speed;
    let throttle = clamp(0.2 + err * 0.3, 0, 0.75);
    let brake = clamp(-err * 0.25, 0, 1);
    if (brake > 0.02) throttle = 0;
    if (this.reverseT > 0) {
      this.reverseT -= dt;
      if (car.gear !== -1) car.gear = -1;
      car.input = { throttle: 0, brake: 0, reverse: 0.5, steer: -steer };
      if (this.reverseT <= 0) car.gear = 1;
      return;
    }
    if (vt > 1.5 && car.speed < 0.8) { this.stuck += dt; if (this.stuck > 2.5) { this.stuck = 0; this.reverseT = 1.5; } } else this.stuck = 0;
    if (car.gear < 1) car.gear = 1;
    car.input = { throttle, brake: brake / BRAKE_SYSTEM, steer }; // AI のペダル量は BRAKE_SYSTEM 導入前の効き（目標速度・ペダルの調整はその効きで合わせてある）
  }
}
