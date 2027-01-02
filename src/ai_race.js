// サーキットレースの AI（raceweekend.js のライバル・観戦・ゼロ。実験の経緯は docs/AI_EXPERIMENTS.md の方針 B）
// 追い抜き・接触回避・障害物の回避を、ひとつの選び方にまとめる：
//   候補の横位置（ラインからの横のずれ OFFS の 7 本）それぞれについて、数秒先（HOR）までの損失を足し、いちばん小さいものを毎回選ぶ。
//   損失＝①時間の損（ずらした線の目標速度で走ったときの、ラインとの時間の差）
//   ＋②後ろにつく損（その横位置で前の車に詰まり、後ろにつく位置を越える距離÷速さ。先読みより先も続くので W_FOL 倍）
//   ＋③ぶつかる危険（横・前で自分と相手の予測位置が重なる時間。後ろから追いつかれる分は後ろの車の役目なので、自分から寄るときだけ）
//   ＋④道の端 ＋⑤ためらい（前に選んだ候補から変えるときだけ足す）
//   ＋⑥前に出れば得られる時間（先読みの終わりにまだ前の車の後ろなら、この先半周を相手の速さで走る時間と自分の時間の差を失う）。
// 速さは、選んだ候補の上で重なる相手がいるときだけ、その相手の後ろにつく速さ（止まれる速さ）に抑える。
// 追い抜き・止まった車や遅い車の回避・並走・抜ききってからラインへ戻るのは、特別な状態を持たずにこの選び方から起きる。
// 相手の速さ：AI の車はその車の計画（aiProf）、プレイヤー（計画の無い車）は見えている走りからの見積もり（bObs）。
// 走りの基本（ライン・ブレーキの計画・ハンドル・ミス・タイヤ）は RaceAI をそのまま使う：
// RaceAI.update にはほかの車を渡さず（元の AI の回避・追い抜きは動かない）、選んだ横のずれ（offTarget）と速さの上限だけを外から与える。
// サーキットの中級・上級と、1対1 のバトルの相手（opts.hwPlan。街・峠・首都高・ニュルも）。初級・特級・超級・ニュルの混走では RaceAI と同じ（bOn が false）。
import { RaceAI, steerToward, otherLevel } from './ai.js';
import { offsetCornerV, brakeShare } from './aiplan.js';
import { carLimits } from './physics/limits.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const G = 9.81, VMAX = 95;
const HOLD_A = 4; // 横に並んでいる間、下がり始めを待てる見込み：いざとなれば下がれる加速度[m/s²]
// 白熱：前の車に HEAT_T 秒以内まで近づくと HEAT_UP 秒かけて熱くなり、離れると HEAT_DN 秒かけて冷める。熱いほど、腕前の余裕（mrg.lat）と調子・周のばらつきの分を削って、
// ペースを限界の HEAT_C 倍へ近づける（HEAT_K：どこまで近づけるか。1 まで上げると壁に当たる車が増えた）。代わりにミスが最大 HEAT_M 倍に増える
// 熱くなりやすさは安定性 calm（rivals.js。0 熱くなりやすい〜0.5 標準〜1 冷静）で変える：[calm 0, 0.5, 1] の値を直線でつなぐ
const HEAT_T = [2.8, 2, 1], HEAT_UP = [2, 4, 9], HEAT_DN = [9, 6, 4], HEAT_M = [2.2, 1.5, 1.1], HEAT_C = 0.98, HEAT_K = +(globalThis.process?.env?.HEAT ?? 0.5);
const byCalm = (a, c) => (c < 0.5 ? a[0] + (a[1] - a[0]) * c * 2 : a[1] + (a[2] - a[1]) * (c * 2 - 1));
 // HEAT=0：試験で白熱を切る
const EDGE_T = { mid: 1.3, pro: 0.8 }; // 道の外へふくらむのを見込む時間[s]（update の「コーナーの外へふくらんでいる」）。上級は RaceAI にも戻す処理があるので短い
const STOP_D = 60, STOP_V = 25; // 止まった車の近くの扱い：距離[m]・速さ[m/s]
const OFFS = [-4.5, -3, -1.5, 0, 1.5, 3, 4.5]; // 候補：ラインからの横のずれ[m]（+ が右）。ヘアピンのイン側に止まった車の横を抜けるには ±3m では足りない
const DT_P = 0.2, HOR = 4; // 予測の刻み・先読み[s]
const LAT_A = 2; // 横の速さを変えられる割合[m/s²]
const HIT_F = 0.25; // 止まった車に対して速さを抑えるのは、横のすき間が margin より 0.15m 以上足りないときだけ（かすめる余地だけで止まると、横を抜けられる車の後ろで止まっていた）
const ROOM = 2.5; // 止まった車の後ろに足す間[m]（横へ出るハンドルを切れるだけ空ける）
const JAM_V = 2.5; // 止まった車の後ろで詰まったとみる速さ[m/s]
const OBS_L = 100; // 相手の走りを見る区間の長さ[m]
const PLAN_DT = 1 / 30; // 選び直す間隔[s]（その間も速さの上限は毎回の位置で計算する）
const W_RISK = 4; // ぶつかる危険：重なる時間 1 秒あたりの損失[s]
const W_FOL = 3; // 後ろにつく損（後ろにつく位置を越える距離÷速さ）の重み：先読みより先も後ろにつき続けるので、先読みの中の分より重く見る
const W_EDGE = 0.3; // 道の端：端から車幅の半分＋1m より外（ラインがそこより外ならラインより外）へ出る 1m・1 秒あたりの損失[s]
const W_OFF = 0.004; // ラインから外れる 1m あたりの小さな損失[s]（直線で損が同じなら、ラインへ戻る）
const H_SW = 0.05, H_MV = 0.02, H_REL = 0.15; // ためらい：選ぶ候補を変えるときに足す損失[s]（＋動く横の距離 1m あたり、＋その候補の損の 15%）
const FOL_G = (v) => 0.6 + 0.08 * v; // 後ろにつくバンパーの間[m]（100km/h で約 2.8m：後流に入る）
const W_GAIN = 3; // ⑥前に出れば得られる時間の重み（1・3 を比べて 3）
const GAIN_L = 0.5; // ⑥を見積もる長さ（1 周の何倍）

// 車の加速度の見積もり（出力・空気抵抗・質量。タイヤの限界 0.6G まで）[m/s²]
function accOf(spec, v, dr = 0) {
  const P = (spec.maxPowerKW || spec.maxPowerPS / 1.36) * 1000 * 0.8;
  const a = (P / Math.max(v, 8) - 0.5 * 1.2 * (1 - dr) * (spec.cd || 0.32) * (spec.area || 2) * v * v) / spec.mass;
  return clamp(a, 0, 0.6 * G);
}

// 抜き返し（bHunt：SP バトルで抜かれてから少しの間。rivalbattle.js の applyCraft が bHunt・bDive を渡す）：横の余裕・道の端の余裕・後ろにつく間隔を詰めて、
// 仕掛ける側（bDive：コースの中心からの横の位置）を走る候補を選びやすくする
export const HUNT = { margin: 0.2, edge: 1.0, fol: 0.6, dive: 0.15 };

// 突っ込み（ブレーキで並ぶ）：コーナーで速い車は、立ち上がりでは差が縮んで並べないので、ブレーキから曲がり始めまでで並ぶ。
// 次のコーナーのイン側の線を、ブレーキを late 倍まで遅らせて走ったとき、曲がり始めで相手との中心の差が ov m 以下（ほぼ真横）になる見込みで、イン側が空いているときだけ仕掛ける。
// 届かなくなれば引く。8% 遅い相手（並ばれたら場所を空ける）を後ろから追う 18 コース 72 戦で、抜いた数 22 → 29、接触 7 → 8 回（ov 2.5 だと 37・16 回。試験は tools/dive_test.mjs）
// side：相手との横の余裕・gain：半周でこれだけ速い相手にだけ[s]・te：曲がり始めまでの時間の上限[s]・hold：低速点のあとイン側を保つ時間[s]・rest：引いたあと次まで[s]
export const DIVE = { on: globalThis.process?.env?.DIVE !== '0', ov: +(globalThis.process?.env?.DIVE_OV || 1.2), late: 1.1, side: 0.2, gain: 0.3, te: 3.2, hold: 1.5, rest: 2 };

// 街・街道コース（path.smooth）：走行ラインが道幅いっぱいに振れるので、大きく外れたままカーブへ入ると端まで押し出される。峠と同じく、先が緩い所だけ大きく外れる
// （12m 後ろから追う 33 戦で、壁 2.1 → 0.3 回）
const WIDE_ST = { t: 1, k: 0.006 };
export class RacePlanAI extends RaceAI {
  constructor(car, path, skill = 0.85, opts = {}) {
    super(car, path, skill, opts);
    this.bOn = !!(this.craft && this.P); // サーキットの中級・上級（計算した目標速度で走る AI）だけ。ほかはRaceAI のまま
    this.bSel = OFFS.indexOf(0); this.bT = 0; this.bOff = 0; this.bMem = new WeakMap(); this.bCap = []; this.bWhy = ''; this.bBack = 1e9; this.bJam = null;
    { const c = clamp(opts.calm ?? 0.5, 0, 1); this.hT = byCalm(HEAT_T, c); this.hUp = byCalm(HEAT_UP, c); this.hDn = byCalm(HEAT_DN, c); this.hM = byCalm(HEAT_M, c); }
    this.bWide = opts.wide || (path.smooth ? WIDE_ST : null);
    this.bDiveOn = opts.dive ?? !path.C?.highway; /* 首都高は使わない（強いブレーキの要るコーナーが無い） */ this.bDv2 = null; this.bDvWait = 0; this.diveN = [0, 0, 0]; // 突っ込み（DIVE）：いまの仕掛け・次に仕掛けてよい時刻・仕掛けた／前に出るか曲がり終えた／引いた 回数
    this.bFire = !!opts.heat; // バトルの相手：駆け引き rc（決勝）が無くても白熱する
    this.bEdge = opts.edge ?? 1.4; // 選ぶ横の位置（車の中心）を道の端から空ける幅[m]（首都高は狭いので 1.15）
    this.dbg = false; // true：候補ごとの損（時間・後ろにつく・危険）を bWhy に出す（tools の TRB=2）
    if (this.bOn) this.bInit();
  }

  // 候補ごとの目標速度（ずらした線のコーナーの速さから、計画の減速度で後ろ向きにつなぐ）
  bInit() {
    const path = this.path, n = path.n, P = this.P, L = P.L, M = P.M, open = path.open;
    this.bV = OFFS.map((off) => {
      const v = new Float32Array(n);
      for (let i = 0; i < n; i++) v[i] = offsetCornerV(P, path, i, off);
      for (let pass = 0; pass < (open ? 1 : 2); pass++) for (let i = n - 1; i >= 0; i--) {
        const j = open ? i + 1 : (i + 1) % n; if (j >= n) continue;
        const ds = path.lseg[i] || 2, vj = v[j], grade = (path.y[j] - path.y[i]) / ds;
        const use = (vj * vj * Math.abs(P.k[i])) / Math.max(0.1, M.lat * L.aLat(vj));
        const vb = Math.sqrt(vj * vj + 2 * Math.max(1.5, M.brk * L.aBrk(vj) * brakeShare(use) + G * grade) * ds);
        if (vb < v[i]) v[i] = vb;
      }
      // 立ち上がり：出力で加速できる速さまで（加速を見ないと、イン側の小さい半径の方が短くて速いと見積もっていた）
      for (let pass = 0; pass < (open ? 1 : 2); pass++) for (let i = 0; i < n; i++) {
        const j = open ? i + 1 : (i + 1) % n; if (j >= n) continue;
        const va = Math.sqrt(v[i] * v[i] + 2 * accOf(this.car.spec, v[i]) * (path.lseg[i] || 2));
        if (va < v[j]) v[j] = va;
      }
      return v;
    });
    const v0 = this.bV[OFFS.indexOf(0)];
    // ⑥：この先 GAIN_L 周の点（wIdx）と、目標速度ごとの累積時間（cumT）
    this.bW = new Int32Array(n); { const Lw = path.length * GAIN_L; let j = 0; for (let i = 0; i < n; i++) { while (true) { let d = path.s[j] - path.s[i]; if (d < 0) d += path.length; if (d >= Lw || (open && j >= n - 1)) break; j = (j + 1) % n; if (j === i) break; } this.bW[i] = j; } }
    this.bTc = new Map();
  }

  // 目標速度 p（その車の諸元 spec の出力で加速できる速さまで。目標速度は加速を見ていないので、そのままではパワーの差が出ない）で、点 i から wIdx[i] まで走る時間（倍率 k で割る）
  bWin(p, spec, k, i) {
    let C = this.bTc.get(p); const path = this.path, n = path.n, open = path.open;
    if (!C) {
      const v = Float32Array.from(p);
      for (let pass = 0; pass < (open ? 1 : 2); pass++) for (let q = 0; q < n; q++) { const j = open ? q + 1 : (q + 1) % n; if (j >= n) continue; const va = Math.sqrt(v[q] * v[q] + 2 * accOf(spec, v[q]) * (path.lseg[q] || 2)); if (va < v[j]) v[j] = va; }
      C = new Float64Array(n + 1); for (let q = 0; q < n; q++) C[q + 1] = C[q] + (path.lseg[q] || 2) / Math.max(3, v[q]); this.bTc.set(p, C);
    }
    const j = this.bW[i]; return (j >= i ? C[j] - C[i] : C[n] - C[i] + C[j]) / k;
  }

  // 見えている走りから、相手のこの先の速さを見積もる（相手の計画は見えない）。区間（OBS_L m）ごとに、区間の入口の速さから自分の計画どおりに走ったとき（加速は相手の諸元の出力）と
  // 比べた実際の速さの比 R を覚え、自分の計画に掛けたもの（m.pp）を相手の計画とみる。まだ見ていない区間は、これまでの平均 m.r
  bObs(m, vo, i, spec, tt) {
    const path = this.path, prof = this.profile, nb = Math.max(1, Math.round(path.length / OBS_L)), b = Math.min(nb - 1, Math.floor((path.s[i] / path.length) * nb));
    if (!m.R) { m.R = new Float32Array(nb); m.r = 1; m.b = b; m.vi = vo; m.sv = m.si = 0; m.pp = prof; }
    m.vi = Math.min(prof[i], m.vi + (spec ? accOf(spec, m.vi) : 3) * tt); m.sv += vo * tt; m.si += m.vi * tt;
    if (b === m.b) return;
    if (m.b < 0) { m.b = b; m.vi = vo; m.sv = m.si = 0; m.part = true; return; }
    if (m.part) { m.part = false; m.b = b; m.vi = vo; m.sv = m.si = 0; return; } // 途中から見た区間は数えない
    const x = clamp(m.sv / Math.max(0.1, m.si), 0.5, 1.1);
    m.R[m.b] = x; { let q = 0, w = 0; for (const y of m.R) if (y) { q += y; w++; } m.r = q / w; } // まだ見ていない区間は、見た区間（同じ区間は最新の 1 回）の平均とみる。「同じ速さ」を足して控えめにすると、遅い車に気付くのが遅れて接触が増えた（上級の 10% 遅いプレイヤー役 4 走行で 0 → 4 回）
    m.b = b; m.vi = vo; m.sv = m.si = 0;
    this.bTc.delete(m.pp);
    m.pp = Float32Array.from(prof, (p, q) => p * (m.R[Math.min(nb - 1, Math.floor((path.s[q] / path.length) * nb))] || m.r));
  }

  update(dt, others = []) {
    if (!this.bOn || this.holdLat != null || this.laneK != null || this.spAttack || (this.rc && this.rc.react > 0)) return super.update(dt, others);
    const car = this.car, path = this.path, v = car.speed;
    const pr = path.project(car.x, car.z, this.hint);
    this.clockB = (this.clockB || 0) + dt;
    if ((this.bT -= dt) <= 0) { this.bT = PLAN_DT; this.bPlan(pr, v, others); }
    if (this.bJam) { car.aiJam = this.bJam.o; if (this.bUnjam(dt, pr, v, others)) return; this.bOff = pr.lat - path.lineOff[pr.i]; this.offTarget = this.bOff; }
    // 止まった車が近く（STOP_D 以内）速度が低い（STOP_V 未満）間は、RaceAI の避け方に任せる：隊列では、候補を選び直すより接触が半分になった
    // （pack_test 88 場面の接触 135 → 63 回）。スタートの加速の間は使わない（動かない車の後ろで待つ時間が 2.4 → 6.7 秒に延びた）
    if (v > 12) this.bRun = true;
    this.bHold = this.bRun && v < 1 && this.bStop < 12 ? (this.bHold || 0) + dt : 0; // 止まった車の手前で動けない時間[s]：2 秒で bJam へ（横は空いているのに、RaceAI の避け方だけが狭いとみて、止まる・下がるを繰り返していた）
    if (this.bRun && !this.bJam && this.bStop < STOP_D && v < STOP_V) { super.update(dt, others); this.bOff = pr.lat - path.lineOff[pr.i]; this.bVCap = 1e9; car.aiPace = this.bPace(); return; }
    // 横のずれ：選んだ候補へ、横へ動く速さの上限（中級は小さめ：先読みの点へ向けて切るハンドルで行き過ぎない）で寄せる
    let tgt = OFFS[this.bSel]; const rL = this.bRate(v) * dt;
    if (this.bEdge > 1.4) { const j = path.open ? Math.min(path.n - 1, pr.i + 8) : (pr.i + 8) % path.n, m = Math.max(0, path.hw[j] - this.bEdge), lo = path.lineOff[j]; tgt = clamp(tgt, Math.min(0, -m - lo), Math.max(0, m - lo)); } // 峠：壁までの余裕を広くとる分、実際の横の位置もそこまで（ラインが外ならラインまで）
    this.bOff += clamp((tgt - this.bOff) * Math.min(1, dt * 4), -rL, rL);
    // 速さの上限：選んだ候補の上で重なる相手の後ろにつく（止まれる）速さ
    this.diveLat = null;
    if (this.bDv2) { this.bDiveRun(dt, pr, v); return; }
    let cap = 1e9;
    const CL = car.spec.car.length, aB = this.mrg.brk * this.lim.aBrk(v);
    for (const c of this.bCap) {
      const o = c.o, po = path.project(o.x, o.z, c.h);
      let ds = po.s - pr.s; if (!path.open) { if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; }
      const vo = Math.max(0, o.vu * Math.cos(o.h - Math.atan2(path.tx[po.i], path.tz[po.i])));
      const g = ds - CL / 2 - c.extU - FOL_G(v) * (this.bHunt ? HUNT.fol : 1) - c.room;
      // 攻めている間は、横にずれきって並んでいれば（車幅＋0.2m）下がらない
      if (this.bHunt && !c.room && Math.abs(ds) < CL + 1 && Math.abs(po.lat - pr.lat) > (car.spec.car.width + (o.spec?.car?.width || car.spec.car.width)) / 2 + 0.2) continue;
      // 横に並んでいる相手とは、ぶつかりそうになるまでの時間で下がれる間は、まだ下がらない（下がるのは HOLD_A で間に合うとき。数秒先に重なりそうというだけで下がると、並んでも抜ききれなかった）
      if (!c.room && g < 0 && c.t - this.clockB > Math.sqrt(2 * -g / HOLD_A) + 0.2 && Math.abs(po.lat - pr.lat) > (car.spec.car.width + (o.spec?.car?.width || car.spec.car.width)) / 2 + 0.1) continue;
      cap = Math.min(cap, vo + Math.max(-3, g) * 0.9 + (g > 0 ? 1e9 : 0), Math.sqrt(vo * vo + 2 * 0.6 * aB * Math.max(0, g)));
    }
    this.bVCap = cap;
    // RaceAI の走りの基本へ：ほかの車は渡さない。offTarget はRaceAI が 0 へ戻す分（update の中の寄せ方）を先に足しておく。
    // 攻める（push）は、前の車に 1 秒以内まで迫っている間（RaceAI と同じ決まり）。後ろに迫られているときのミスの増え方もRaceAI と同じ
    const k = Math.min(1, dt * 1.2), X = this.bOff;
    let pre = X / (1 - k);
    if (this.level === 'mid' && v > 8) { const r = clamp(45 / Math.max(v, 1), 1.0, 1.8) * dt; if (Math.abs(X) * k / (1 - k) > r) pre = X + Math.sign(X) * r; }
    this.offTarget = pre;
    const pN = clamp((this.push || 0) + (this.bPush > (this.push || 0) ? 2 : -1) * dt, 0, 1);
    this.push = pN + dt; this.pushF = this.bPushF || 0;
    if (this.bNear) this.mistake = null; // 競り合っている間はミスを引きずらない
    // 白熱（bHeat 0〜1）：上の HEAT_* のとおり。攻める（push）で上げた分は除く
    this.bHeat = this.rc || this.bFire ? clamp((this.bHeat || 0) + (this.bHot ? dt / this.hUp : -dt / this.hDn), 0, 1) : 0; // 決勝（駆け引き rc のある間）とバトル（bFire）だけ。練習・予選では熱くならない
    this.mistakeK = 1 + (this.hM - 1) * this.bHeat; // rc の無いバトルの相手のミス（mistakeRate）の倍率
    const pf = this.rc ? this.rc.pace * this.rc.form : 1;
    this.bHk = 1 + HEAT_K * this.bHeat * Math.max(0, Math.max(1, Math.sqrt(HEAT_C / this.mrg.lat) / (this.pushV || 1)) / Math.min(1, pf) - 1);
    const rate0 = this.rc?.rate, form0 = this.rc?.form;
    if (this.rc) { this.rc.form *= this.bHk; this.rc.rate *= 1 + (this.hM - 1) * this.bHeat; }
    if (this.rc && this.bPress) this.rc.rate *= 2.5;
    const boost0 = this.boost; if (!this.rc) this.boost *= this.bHk;
    super.update(dt, []);
    this.boost = boost0;
    if (this.rc) { this.rc.rate = rate0; this.rc.form = form0; }
    car.aiPace = this.bPace(); // ほかの車の AI が、燃費走行・クールダウン（boost）の分も見る
    this.offTarget = X; this.bOff = X;
    const I = car.input;
    // コーナーの外へふくらんでいる：EDGE_T 秒後に道の端（ラインがそこより外ならライン）を越えそうで、選んだ横の位置より外へ流れているなら、越える分だけアクセルを戻す
    // （ラインの外側を走っていて曲がりきれないと、戻さずに 3 秒かけて壁まで流れていた：鈴鹿の 3,370m・約 155km/h）。大きく越えるなら軽くブレーキ：
    // 30m/s を超えていて、横滑りしていないときだけ（80km/h のコーナーの途中で踏むと、後ろが流れて外へ飛び出した）
    { const lv = clamp((pr.lat - (this.bLat ?? pr.lat)) / Math.max(1e-4, dt), -8, 8); this.bLat = pr.lat; this.bLv = (this.bLv || 0) + (lv - (this.bLv || 0)) * Math.min(1, dt / 0.15);
      const kc = this.P.k[pr.i];
      if (I && I.reverse == null && Math.abs(kc) > 0.002 && v > 14) {
        const sg = -Math.sign(kc), over = sg * (pr.lat + this.bLv * (EDGE_T[this.level] || 0.8)) - Math.max(path.hw[pr.i] - car.spec.car.width / 2, sg * path.lineOff[pr.i] + 0.3);
        if (over > 0 && sg * (pr.lat - path.lineOff[pr.i] - X) > 0.5) { I.throttle *= clamp(1 - over / 0.8, 0, 1); if (over > 1.5 && v > 30 && Math.abs(car.vv) < 0.05 * v) I.brake = Math.max(I.brake, Math.min(0.3, (over - 1.5) * 0.15)); }
      } }
    if (I && I.reverse != null && this.bBack < 0.6) car.input = { throttle: 0, brake: 1, steer: 0 }; // 下がるのは後ろの車の手前まで
    if (cap < 1e8 && I && I.reverse == null) {
      // RaceAI の前の車に合わせる速さ（vCap）と同じ扱い：上限より速ければブレーキ
      I.throttle = Math.min(I.throttle, clamp((cap - v) / 0.5, 0, 1)); // 上限の 0.5m/s 手前までは踏む（差に比例して絞ると、後ろについている間に離されていた：方針 A の結果）
      if (v > cap) { I.throttle = 0; I.brake = Math.max(I.brake, clamp((v - cap) * 0.45, 0, 1)); }
    }
  }

  // 止まった車の後ろで詰まった（bJam）：①バンパーの間が 5m になるまで下がる（後ろの車の手前まで）→ ②空いている横の位置 X を通って、歩く速さで横を抜ける。
  // 止まった車が何台かあれば、いちばん近い車とその先 14m までの車をまとめて 1 つの障害物とみて、全部を避けられる X を選ぶ。抜けた・動いた・20 秒たったら終わり（false）
  bUnjam(dt, pr, v, others) {
    const J = this.bJam, car = this.car, path = this.path, W = car.spec.car.width, CL = car.spec.car.length;
    const end = () => { this.bJam = null; car.aiJam = null; car.aiJamN = 0; if (car.gear < 1) car.gear = 1; return false; };
    J.t += dt; this.stuck = 0; this.stuckLong = 0; this.mistake = null;
    if (J.t > 20 || Math.abs(pr.lat) > path.hw[pr.i] + 1) return end();
    // 近くの車：前後 d・横 l・横の半分 ext・前後の半分 extU・速さ。jam：同じように詰まって順番を待っている車
    const near = [], dead = [];
    for (const c of others) {
      if (Math.abs(c.x - car.x) > 60 || Math.abs(c.z - car.z) > 60 || otherLevel(path, car, pr, c)) continue;
      const p = path.project(c.x, c.z, -1), dh = c.h - Math.atan2(path.tx[p.i], path.tz[p.i]), sn = Math.abs(Math.sin(dh)), cs = Math.abs(Math.cos(dh)), Lo = c.spec?.car?.length || CL, Wo = c.spec?.car?.width || W;
      let d = p.s - pr.s; if (!path.open) { if (d < -path.length / 2) d += path.length; if (d > path.length / 2) d -= path.length; }
      if (Math.abs(d) > 60) continue;
      const q = { o: c, i: p.i, d, l: p.lat, ext: sn * Lo / 2 + cs * Wo / 2, extU: cs * Lo / 2 + sn * Wo / 2, vu: c.vu, jam: !!c.aiJam && !(c.aiJamN > 1) }; // 2 回下がり直しても抜けられない車は待たない（その間に、行ける車が行く）
      const still = !c.aiJam && Math.abs(c.vu) < 1; J.still.set(c, still ? (J.still.get(c) || 0) + dt : 0);
      if (still && (c === J.o || J.still.get(c) > 1.5)) dead.push(q); else near.push(q);
    }
    const ahead = dead.filter((q) => q.d > -(CL / 2 + q.extU) && q.d < 60).sort((a, b) => a.d - b.d);
    if (!ahead.length) return end();
    const grp = ahead.filter((q) => q.d < ahead[0].d + 14), lim = Math.min(...grp.map((q) => path.hw[q.i])) - W / 2 + 0.3;
    // 横の位置 X：それぞれの車の両脇のうち、ほかの車にも道の端にもかからず、今の位置から近い所。抜ける所が無ければ、いちばんましな所
    if (J.X == null || (J.xT -= dt) <= 0) {
      let bc = Infinity;
      for (const q of grp) for (const sd of [-1, 1]) {
        const x = q.l + sd * (W / 2 + q.ext + 0.8); let c = Math.abs(x - pr.lat) + Math.max(0, Math.abs(x) - lim) * 10 + (J.X != null && Math.abs(x - J.X) < 0.5 ? -1 : 0);
        for (const r of grp) c += Math.max(0, W / 2 + r.ext + 0.4 - Math.abs(x - r.l)) * (r.d < ahead[0].d + 8 ? 10 : 3); // 8m より先の車は、間を縫っても抜けられる
        if (c < bc) { bc = c; J.X = clamp(x, -lim, lim); }
      }
      J.xT = 1;
    }
    const X = J.X, myH = car.h - Math.atan2(path.tx[pr.i], path.tz[pr.i]);
    // すれ違えるか：前の両角で見る（鼻先が外を向いていれば、進むほど離れる）
    const nose = pr.lat - Math.sin(myH) * CL / 2, nw = Math.abs(Math.cos(myH)) * W / 2;
    const hit = grp.filter((q) => Math.abs(nose - q.l) < nw + q.ext + 0.15), clear = !hit.length;
    const f = hit[0] || grp[0], gap = f.d - CL / 2 - f.extU;
    const p = path.posAt(pr.s + (gap > 0 && !clear ? clamp(gap, 3, 7) : 7), clear ? X : clamp(X + (X - pr.lat), -lim - 0.3, lim + 0.3)), st = steerToward(car, p.x, p.z);
    let rear = 1e9; for (const q of near.concat(dead)) if (q.d < -1.5 && Math.abs(q.l - pr.lat) < W / 2 + q.ext + 0.6) rear = Math.min(rear, -q.d - CL / 2 - q.extU);
    // 順番：止まった車に近い車から抜ける。前で詰まっている車がいる間は、その車が下がれるだけ（5m）空けて待つ（まっすぐ下がる。同時に動くと、よけ合って絡んだ）
    if (!clear || gap > 1) {
      const lead = near.filter((q) => q.jam && q.d > 0.5 && q.d < f.d + 2 && q.vu < 2.5);
      if (lead.length) {
        const g = Math.min(...lead.filter((q) => Math.abs(q.l - pr.lat) < W + 2).map((q) => q.d - CL), 1e9);
        const bk = g < 5 && rear > 1; J.t -= dt; // 待つ間は、あきらめるまでの時間に数えない
        if (bk && car.gear !== -1 && car.speed < 1) car.gear = -1;
        car.input = { throttle: 0, brake: bk ? 0 : 0.8, reverse: bk && car.gear === -1 && v < 2.5 ? 0.7 : 0, steer: 0 };
        J.back = false; J.wait = 0; car.aiPace = this.bPace();
        return true;
      }
    }
    if (J.back) J.bt = (J.bt || 0) + dt;
    if (J.back && (clear && !J.n || (J.n ? Math.abs(pr.s - J.s0) > Math.min(12, 2 + 3 * J.n) : gap > 5) || rear < 0.6 && !J.push || J.bt > (J.push ? 2.5 : 7))) { J.back = false; J.wait = 0; J.bt = 0; }
    if (J.back) {
      const q = Math.abs(myH) > 0.6 ? path.posAt(pr.s + 8, pr.lat) : null; // 道に対して斜めになりすぎ：下がりながら向きを戻す（そのまま下がると、道の外へ出た）
      car.input = { throttle: 0, brake: 0, reverse: v < 2.5 ? 0.7 : 0, steer: -(q ? steerToward(car, q.x, q.z) : st) }; if (car.gear !== -1 && car.speed < 1) car.gear = -1; }
    else {
      if (car.gear < 1 && car.speed < 1.5) car.gear = 1;
      const block = near.some((q) => q.d > 0 && q.d < CL + 1.5 && Math.abs(q.l - pr.lat) < W + 0.2) || near.some((q) => Math.abs(q.d) <= CL && (q.l - pr.lat) * (X - pr.lat) > 0 && Math.abs(q.l - pr.lat) < W + 0.7 && Math.abs(X - pr.lat) > 0.4);
      const front = !clear && gap < 0.7 && gap > -1.5; // もう前に進めない：もう一度下がる（すでに真横にいるときは、そのまま抜ける）
      if (v < 0.3 && car.gear >= 1) J.wait += dt; else if (v > 0.8) J.wait = 0;
      if (J.wait > (block ? 1.5 : 0.8) && rear > 1 || J.wait > 4) { J.back = true; J.push = rear <= 1; /* 前後を挟まれて 4 秒動けない：軽く当たっても下がる */ J.n = (J.n || 0) + 1; J.s0 = pr.s; car.aiJamN = J.n; } // 前へ進めない（ほかの車にふさがれたときも）：もう一度下がる（5m、次からは 3m ずつ長く、12m まで）。列の最後の車から順に空く
      const vt = block || front ? 0 : clear ? 7 : 3, go = car.gear >= 1;
      car.input = go ? { throttle: clamp((vt - v) * 0.4, 0, 0.6), brake: v > vt + 0.5 || !vt ? 0.6 : 0, steer: st } : { throttle: 0, brake: 1, steer: st };
    }
    car.aiPace = this.bPace();
    return true;
  }

  bPace() { return (this.rc ? this.rc.pace * this.rc.form : 1) * this.boost * this.tyreK() * (this.bHk || 1); } // 計画の目標速度に対する今の速さ（タイヤの減りと温度・周ごとのばらつき・調子・燃費走行）
  bRate(v) { return this.level === 'mid' ? clamp(60 / Math.max(v, 1), 1.2, 2.5) : clamp(90 / Math.max(v, 1), 1.5, 3.5); } // 横へ動く速さの上限[m/s]

  // 突っ込みの見込み：次のコーナーのイン側（lat）を自分のブレーキで走ったとき、曲がり始め e での相手との中心の差 gE[m]。コーナーが無ければ null
  bDiveLook(pr, v, q) {
    const path = this.path, n = path.n, open = path.open, prof = this.profile, P = this.P, my = this.bPace(), sp = this.car.spec, W = sp.car.width, I = [pr.i], S = [0];
    for (let D = 0, j = pr.i; D < 230; ) { D += path.lseg[j] || 2; const t = open ? Math.min(n - 1, j + 1) : (j + 1) % n; if (t === j) break; j = t; I.push(j); S.push(D); }
    const m = I.length; let a = -1, lo = v; // a：目標速度が下がりきる点（低速点）
    for (let k = 1; k < m; k++) { const p = prof[I[k]] * my; if (p < lo - 1e-3) { lo = p; a = k; } else if (a > 0 && v - lo > 4 && p > lo + 1.5) break; }
    if (a < 2 || v - lo < 4) return null;
    const sg = Math.sign(path.curv[I[a]]); if (!sg || Math.abs(path.curv[I[a]]) < 0.012) return null;
    let e = a; while (e > 1 && sg * path.curv[I[e - 1]] > 0.008) e--;
    if (S[e] < 6) return null;
    let hw = 99; for (let k = Math.max(0, e - 3); k <= Math.min(m - 1, a + 2); k++) hw = Math.min(hw, path.hw[I[k]]);
    const lat = sg * (hw - W / 2 - 0.5), offAt = (i) => clamp(lat, -(path.hw[i] - W / 2 - 0.1), path.hw[i] - W / 2 - 0.1) - path.lineOff[i], V = new Float32Array(m);
    for (let k = 0; k < m; k++) V[k] = offsetCornerV(P, path, I[k], offAt(I[k])) * Math.min(1, my);
    for (let k = m - 2; k >= 0; k--) { const w = V[k + 1], u = Math.min(1, (w * w * Math.abs(P.k[I[k + 1]])) / Math.max(0.1, P.M.lat * P.L.aLat(w))); V[k] = Math.min(V[k], Math.sqrt(w * w + 2 * Math.max(1.5, DIVE.late * P.M.brk * P.L.aBrk(w) * brakeShare(u)) * (S[k + 1] - S[k]))); }
    const Tm = new Float32Array(e + 1); let vm = v, tm = 0; for (let k = 0; k < e; k++) { const ds = S[k + 1] - S[k], w = Math.min(Math.max(V[k + 1], Math.sqrt(Math.max(1, vm * vm - 20 * ds))), Math.sqrt(vm * vm + 2 * accOf(sp, vm) * ds)); tm += 2 * ds / (vm + w); vm = w; Tm[k + 1] = tm; }
    let vo = Math.max(3, q.o.vu), to = 0, so = q.ds, k = 0, km = 0, cross = false; while (k < m - 1 && S[k] < so) k++;
    while (to < tm && k < m - 1) {
      const ds = Math.max(0.05, S[k + 1] - Math.max(S[k], so)), p = q.pp[I[k + 1]] * q.pace; let w = Math.sqrt(vo * vo + 2 * accOf(q.o.spec || sp, vo) * ds); if (w > p) w = Math.max(p, Math.sqrt(Math.max(1, vo * vo - 18 * ds)));
      const t = 2 * ds / (vo + w); if (to + t > tm) { so += ds * (tm - to) / t; break; } to += t; so += ds; vo = w; k++;
      // 並ぶ前に、前にいる相手のラインがイン側（自分の前）を横切る
      while (km < e && Tm[km] < to) km++;
      if (so - S[km] > sp.car.length * 0.6 && so < S[e] - 3 && sg * (lat - path.lineOff[I[k]] - q.dev * Math.exp(-to / 1.5)) < W + 0.1) cross = true;
    }
    return { sg, lat, a: I[a], De: S[e], gE: so - S[e], te: tm, cross };
  }

  // 突っ込みを仕掛ける・続ける・引く（PLAN_DT ごと）
  bDiveStep(pr, v, opp) {
    const path = this.path, n = path.n, CL = this.car.spec.car.length, W = this.car.spec.car.width, X = this.bDv2;
    // イン側に、ほかの車（前後 1 台分〜先の D m）がいる
    const busy = (o, lat, D) => opp.some((z) => z.o !== o && z.ds > -(CL + 1.5) && z.ds < D && (z.room || Math.abs(path.lineOff[z.h] + z.dev - lat) < W + 0.3 || Math.abs(z.ds) < CL + 1));
    if (X) {
      const q = opp.find((z) => z.o === X.o); X.t += PLAN_DT;
      const past = path.open ? pr.i - X.a : ((pr.i - X.a + n + n / 2) % n) - n / 2;
      if (past > 0) X.ta += PLAN_DT;
      const L = q && past <= 0 && this.bDiveLook(pr, v, q); if (L && L.sg === X.sg) { X.gE = L.cross ? 99 : L.gE; X.lat = L.lat; }
      if (!q || q.room || X.t > 9 || busy(X.o, X.lat, 15) || (q.ds > CL * 0.8 && (X.gE > DIVE.ov + 1.5 || past > -3))) { this.bDv2 = null; this.bDvWait = this.clockB + DIVE.rest; this.diveN[2]++; } // 届かない・ほかの車がいる：引く
      else if (q.ds < -(CL + 0.6) || X.ta > DIVE.hold) { this.bDv2 = null; this.diveN[1]++; }
      return;
    }
    if (this.clockB < this.bDvWait || this.bJam || this.bHunt) return;
    for (const q of opp) {
      if (q.room || q.ds < CL * 0.5 || q.ds > CL + v || !(q.gain > DIVE.gain)) continue;
      const L = this.bDiveLook(pr, v, q); if (!L || L.cross || L.te > DIVE.te || L.gE > DIVE.ov) continue;
      const ol = path.lineOff[pr.i] + q.dev; if (L.sg * (L.lat - ol) < W + DIVE.side) continue; // 相手がイン側をふさいでいる
      if (Math.abs(L.lat - pr.lat) / this.bRate(v) > L.te - 0.2 || busy(q.o, L.lat, L.De + 10)) continue;
      this.bDv2 = { o: q.o, t: 0, ta: 0, lx: 0, ...L }; this.diveN[0]++; return;
    }
  }

  // 突っ込みの間の走り：イン側の位置（diveLat）と遅らせたブレーキは RaceAI が走る。ここでは相手に当たらない速さの上限
  bDiveRun(dt, pr, v) {
    const X = this.bDv2, car = this.car, path = this.path, o = X.o, CL = car.spec.car.length, W = car.spec.car.width, aB = this.mrg.brk * this.lim.aBrk(v), po = path.project(o.x, o.z, -1);
    let ds = po.s - pr.s; if (!path.open) { if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; }
    const vo = Math.max(0, o.vu), g = ds - CL - 0.5, need = (W + (o.spec?.car?.width || W)) / 2 + 0.3, miss = need - X.sg * (pr.lat - po.lat); let c = 1e9;
    if (Math.abs(po.lat - pr.lat) < W + 0.15 && ds > 1) c = Math.min(vo + Math.max(-3, g) * 0.9 + (g > 0 ? 1e9 : 0), Math.sqrt(vo * vo + aB * Math.max(0, g)), ds > CL * 0.75 ? vo + Math.max(0, ds - CL - 0.2) * 1.5 : 1e9); // まだ真後ろ：ふだんの車間
    if (miss > 0 && ds > CL * 0.75) c = Math.min(c, vo + Math.max(-2, (ds - CL - 0.5) / Math.max(0.25, miss / 1.6 + 0.2))); // 横へ出きる前に追いつかない
    X.lx = ds < CL + 1 ? clamp(X.lx + (miss > -0.15 ? 1.2 : -0.6) * dt, 0, 0.3) : 0; // 並んで間が足りなければ、縁の側へ
    if (ds > CL * 0.35 && ds < CL + 0.3 && miss > 0.2 && X.ta) c = Math.min(c, vo - 1.5); // 相手の方が前のまま寄せてきた：引く
    this.diveLat = X.lat + X.sg * X.lx; this.diveK = DIVE.late; this.offTarget = this.bOff; this.mistake = null; this.bVCap = c; this.bWhy = 'dive'; this.abortWhy = this.bWhy;
    const push = this.push; this.push = 0;
    super.update(dt, []);
    this.push = push; this.diveLat = null; this.bOff = this.offTarget; car.aiPace = this.bPace();
    const J = car.input;
    if (c < 1e8 && J && J.reverse == null) { J.throttle = Math.min(J.throttle, clamp((c - v) / 0.5, 0, 1)); if (v > c) { J.throttle = 0; J.brake = Math.max(J.brake, clamp((v - c) * 0.45, 0, 1)); } }
  }

  // 候補を選ぶ（PLAN_DT ごと）
  bPlan(pr, v, others) {
    const car = this.car, path = this.path, n = path.n, open = path.open, W = car.spec.car.width, CL = car.spec.car.length;
    const K = Math.round(HOR / DT_P) + 1, nx = open ? (i) => Math.min(n - 1, i + 1) : (i) => (i + 1) % n;
    const aB = this.mrg.brk * this.lim.aBrk(v), prof = this.profile, pV = this.pushV || 1;
    // 自分の予測：計画の目標速度（攻めている分も）へ、加速は出力から・減速は計画の減速度で近づける
    const d = new Float32Array(K), J = new Int32Array(K);
    { let j = pr.i, dj = 0, vv = v, acc = 0;
      for (let k = 0; k < K; k++) {
        d[k] = acc; J[k] = j;
        const p = Math.min(this.vmax, prof[j] * pV * this.boost * (this.bHk || 1));
        vv = p < vv ? Math.max(p, vv - aB * DT_P) : Math.min(p, vv + accOf(car.spec, vv) * DT_P);
        acc += vv * DT_P;
        while (dj + (path.lseg[j] || 2) <= acc && !(open && j === n - 1)) { dj += path.lseg[j] || 2; j = nx(j); }
      } }
    // 相手の予測：その車の目標速度（AI でなければ自分の目標速度）へ、加速は実際の加速度（出力からの見積もりまで）・減速はその車の計画の減速度で。
    // ほぼ止まった・横を向いた車は今の速さのまま。横の位置は、ラインからのずれを保つ所と、1.5 秒でラインへ戻る所の間のどこか
    const f0 = Math.sin(car.h), f1 = Math.cos(car.h), opp = [];
    this.bBack = 1e9; this.bStop = 1e9;
    let press = false, near = false, pushT = 0, pushF = 0, hot = false;
    for (const o of others) {
      if (otherLevel(path, car, pr, o)) continue;
      const rx = o.x - car.x, rz = o.z - car.z, u = rx * f0 + rz * f1, w = -rx * f1 + rz * f0;
      if (u < 0 && Math.abs(w) < W + 1) this.bBack = Math.min(this.bBack, -u - CL);
      if (u < 0 && -u < v + 5 && Math.abs(w) < 4) press = true;
      if (Math.abs(u) > v * HOR + 120 && Math.abs(w) > 60) continue;
      let m = this.bMem.get(o); if (!m) { m = { h: -1 }; this.bMem.set(o, m); }
      const po = path.project(o.x, o.z, m.h); m.h = po.i;
      let ds = po.s - pr.s; if (!open) { if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; }
      if (Math.abs(u) < 12 && Math.abs(ds) > 15) { if (Math.abs(w) < 8) ds = u; else continue; } // ヘアピンの反対側の車
      const dh = o.h - Math.atan2(path.tx[po.i], path.tz[po.i]), vo = o.vu * Math.cos(dh), dev = po.lat - path.lineOff[po.i];
      if (m.t != null && this.clockB > m.t) { const tt = this.clockB - m.t, f = Math.min(1, tt / 0.3); m.a += ((vo - m.v) / tt - m.a) * f; m.dv += ((dev - m.dev) / tt - m.dv) * f; } else { m.a = 0; m.dv = 0; }
      if (!o.aiProf && Math.abs(po.lat) < path.hw[po.i] + 2) { const tt = m.t != null ? this.clockB - m.t : 0; if (tt > 0.3 && m.R) { m.b = -1; } this.bObs(m, Math.max(0, vo), po.i, o.spec, tt > 0.3 ? 0 : tt); } // しばらく見ていなかった（遠かった）相手は、その区間を捨てて測り直す
      m.t = this.clockB; m.v = vo; m.dev = dev;
      if (ds < -(CL + 25) || ds > v * HOR + 60) continue;
      const Lo = o.spec?.car?.length || CL, Wo = o.spec?.car?.width || W;
      const ext = Math.abs(Math.sin(dh)) * Lo / 2 + Math.abs(Math.cos(dh)) * Wo / 2, extU = Math.abs(Math.cos(dh)) * Lo / 2 + Math.abs(Math.sin(dh)) * Wo / 2;
      const stall = vo < 3 || Math.cos(dh) < 0.5;
      if (stall && !this.bJam && ds > 0 && ds - CL / 2 - extU < 6 && v < JAM_V && (Math.abs(po.lat - pr.lat) < W / 2 + ext + this.margin + 0.3 || this.bHold > 2)) this.bJam = { o: o.aiJam || o, t: 0, back: true, wait: 0, still: new Map() };
      if (stall && ds > -CL) this.bStop = Math.min(this.bStop, ds);
      const seen = o.aiProf && o.aiProf.length === n, pp = seen ? o.aiProf : m.pp || prof, pace = (seen && o.aiPace) || 1;
      m.L ??= o.spec ? carLimits(o.spec) : this.lim;
      const aBo = (o.aiMrg?.brk || 0.9) * m.L.aBrk(Math.max(5, vo));
      const so = new Float32Array(K), lo = new Float32Array(K), hi = new Float32Array(K);
      let j = po.i, dj = 0, vv = Math.max(0, vo), acc = 0;
      for (let k = 0; k < K; k++) {
        const t = k * DT_P, base = path.lineOff[j], a1 = base + dev + clamp(m.dv, -4, 4) * Math.min(t, 0.6), a2 = stall ? a1 : base + dev * Math.exp(-t / 1.5);
        so[k] = acc; lo[k] = Math.min(a1, a2); hi[k] = Math.max(a1, a2);
        if (!stall) { const p = pp[j] * pace; vv = p < vv ? Math.max(p, vv - aBo * DT_P) : Math.min(p, vv + clamp(m.a, 0, o.spec ? accOf(o.spec, vv) : 3) * DT_P); }
        acc += vv * DT_P;
        while (dj + (path.lseg[j] || 2) <= acc && !(open && j === n - 1)) { dj += path.lseg[j] || 2; j = nx(j); }
      }
      // ⑥前に出れば得られる時間：この先 GAIN_L 周を、相手は相手の目標速度で・自分は自分の目標速度で走ったときの時間の差（相手が遅い分。諸元の差もここに出る）
      const gain = ds > 0 && pp !== prof && o.spec ? Math.max(0, this.bWin(pp, o.spec, pace, po.i) - this.bWin(prof, car.spec, this.bPace(), po.i)) : 0;
      opp.push({ room: stall ? ROOM : 0, o, ds, so, lo, hi, ext, extU, h: po.i, dev, gain, pp, pace });
      if (Math.abs(ds) < CL + 5 && Math.abs(po.lat - pr.lat) < W + this.margin + 0.6) near = true;
      if (!stall && ds > 0 && ds - CL < v * this.hT) hot = true;
      // 攻める（push）：自分の線の上の前の車に 1 秒以内まで迫っている
      if (ds > CL * 0.9 && ds - CL < v + 2 && Math.abs(po.lat - pr.lat) < W + this.margin + 0.6 && !stall) { pushT = 1; pushF = clamp((this.advOf(o).pace || 0) / 0.004, 0, 1); }
    }
    this.bHot = hot; this.bPress = press; this.bPush = pushT; this.bPushF = pushF;
    const dev0 = pr.lat - path.lineOff[pr.i], rLat = this.bRate(v), hunt = !!this.bHunt, mL = hunt ? Math.min(this.margin, HUNT.margin) : this.margin, bEdge = hunt ? Math.min(this.bEdge, HUNT.edge) : this.bEdge, folK = hunt ? HUNT.fol : 1, dive = hunt ? this.bDive : null;
    // 攻めている間、並んでいる相手（前後 1 台分以内）の反対側へは移らない（移るにはブレーキが要り、並んだ所から一気に離されていた）
    const beside = hunt ? opp.filter((q) => !q.room && Math.abs(q.ds) < CL + 1 && Math.abs(q.dev - (pr.lat - path.lineOff[pr.i])) > W * 0.8) : [];
    const V0 = this.bV[OFFS.indexOf(0)];
    // k までに右・左へ動ける距離（up・dn）：いまの横の速さから LAT_A で増え、上限は rLat と前へ進む速さの 0.35 倍（すぐ横へ動けると見ると、コーナーの中の止まった車の脇を抜けきれずに当たる）
    if (this.bDevT != null && this.clockB > this.bDevT) this.bDv += (clamp((dev0 - this.bDev0) / (this.clockB - this.bDevT), -4, 4) - this.bDv) * 0.3; else this.bDv = 0;
    this.bDev0 = dev0; this.bDevT = this.clockB;
    const up = new Float32Array(K), dn = new Float32Array(K);
    // 止まった車が先にいるときだけ：走っている車どうしでは、動ける見込みを小さく見ると隣の車へ寄る候補を軽く見て、接触が増えた（8 レースで 1〜2 回 → 5 回）
    if (!opp.some((q) => q.room && q.ds > 0)) for (let k = 1; k < K; k++) up[k] = dn[k] = rLat * k * DT_P;
    else for (let k = 1; k < K; k++) { const lm = Math.min(rLat * DT_P, 0.35 * (d[k] - d[k - 1])), a = LAT_A * k * DT_P; up[k] = up[k - 1] + clamp((this.bDv + a) * DT_P, 0, lm); dn[k] = dn[k - 1] + clamp((-this.bDv + a) * DT_P, 0, lm); }
    let best = Infinity, bi = this.bSel, capOf = null;
    const dbg = [];
    const Lg = (q) => CL / 2 + q.extU + FOL_G(v) * folK + q.room; // 後ろにつくときの中心どうしの距離
    // 峠（bWide）：ラインから 1.5m より大きく外れるのは、この先 t 秒のカーブがどれも k より緩い所か、もう並んでいるときだけ。
    // 左右に切り返すカーブで外れたまま走ると、ふくらんで壁に当たり続けた（1 戦 9 回 → 下の試験）
    let offMax = 9;
    if (this.bWide && !opp.some((q) => !q.room && Math.abs(q.ds) < CL + 1) && !opp.some((q) => q.room && q.ds > 0)) for (let k = 0; k * DT_P <= this.bWide.t; k++) if (Math.abs(path.curv[J[Math.min(k, K - 1)]]) > this.bWide.k) { offMax = 1.5; break; }
    for (let c = 0; c < OFFS.length; c++) {
      const oc = OFFS[c], Vc = this.bV[c];
      if (Math.abs(oc) > offMax && c !== 3) continue;
      if (beside.length && c !== this.bSel && beside.some((q) => (oc - q.dev) * (dev0 - q.dev) < 0)) continue;
      let loss = 0, risk = 0, edge = 0, fol = 0, win = 0, dv = 0;
      const hits = new Map(), st = new Uint8Array(opp.length), pen = new Float32Array(opp.length); // st：1 後ろについている・2 横・前で重なっている
      for (let k = 0; k < K; k++) {
        const t = k * DT_P, j = J[k], lim = Math.max(0, path.hw[j] - bEdge);
        const off = dev0 + clamp(oc - dev0, -dn[k], up[k]), lat = clamp(path.lineOff[j] + off, -lim, lim), latStay = clamp(path.lineOff[j] + dev0, -lim, lim);
        if (k > 0) { const dd = d[k] - d[k - 1], oe = clamp(path.lineOff[j] + oc, -lim, lim) - path.lineOff[j]; loss += ((1 - this.P.k[j] * oe) / Math.max(3, Vc[j]) - 1 / Math.max(3, V0[j])) * dd; } // ずらした線は曲がりの外側ほど長い
        if (dive != null && k > 0 && k <= 10) dv += Math.abs(lat - dive) / 10;
        edge += Math.max(0, Math.abs(lat) - Math.max(Math.abs(path.lineOff[j]), path.hw[j] - W / 2 - 1.0)) * DT_P; // ライン自身より端へ寄る分だけ
        for (let qi = 0; qi < opp.length; qi++) {
          const q = opp[qi], dsK = q.ds + q.so[k] - d[k];
          // 後ろの車：今の横の位置のまま走る分には、ぶつけないのは後ろの車の役目（見ないと、追いついてくる車を避けて道を譲っていた）。自分から寄る分だけ見る
          if (q.ds < -(CL / 2 + q.extU + 0.8) && Math.abs(lat - latStay) < 0.3) { st[qi] = 0; continue; } // 今並んでいる車は除く（並んだ車へ寄らない）
          const dl = Math.max(q.lo[k] - lat, lat - q.hi[k]);
          const latF = clamp((W / 2 + q.ext + mL - dl) / 0.6, 0, 1);
          if (latF <= 0) { st[qi] = 0; continue; }
          // 横で重なり始めたのが相手の後ろ（後ろにつく間隔より離れている）なら、後ろにつく（速さの上限で追突しない）：損は、後ろにつくと失う距離（時間）。
          // 横・前で重なる（並んでいる車へ寄る・抜いた直後に前へ入る）のが、ぶつかる危険
          const Lf = Lg(q), Ls = dsK > 0 ? Lf : CL / 2 + q.extU + 0.8;
          if (st[qi] === 0) st[qi] = dsK > Lf ? 1 : 2;
          if (st[qi] === 1) { const p = d[k] - (q.ds + q.so[k] - Lg(q)); if (p > 0) { pen[qi] = Math.max(pen[qi], latF * p); if (latF > (q.room ? HIT_F : 0) && !hits.has(q)) hits.set(q, t); } } // 実際に詰まる（後ろにつく位置を越える）ときだけ
          else { const lonF = clamp((Ls + 1 - Math.abs(dsK)) / 2, 0, 1); if (lonF > 0) { risk += latF * lonF * DT_P * (t < 1 ? 1.5 : 1); if (dsK > 0 && q.ds > 0 && latF > (q.room ? HIT_F : 0) && !hits.has(q)) hits.set(q, t); } }
        }
      }
      for (let qi = 0; qi < opp.length; qi++) {
        const q = opp[qi]; fol += W_FOL * Math.max(0, pen[qi]) / Math.max(5, v);
        // ⑥：先読みの終わりにまだ相手の後ろ（詰まって後ろについた・前に出きれない）なら、前に出れば得られる時間を失う
        if (q.gain > 0) { const Ls = CL / 2 + q.extU + 0.8, dsE = q.ds + q.so[K - 1] - d[K - 1]; win += W_GAIN * q.gain * (pen[qi] > 0 ? 1 : clamp((dsE + Ls) / (2 * Ls), 0, 1)); }
      }
      const cost = Math.max(0, loss) + fol + win + W_OFF * Math.abs(oc) + W_RISK * risk + W_EDGE * edge + HUNT.dive * dv + (c === this.bSel ? 0 : H_SW + H_MV * Math.abs(oc - OFFS[this.bSel]));
      const costH = c === this.bSel ? cost : cost + H_REL * (cost - win);
      if (this.dbg) dbg.push(`${OFFS[c]}:${Math.max(0, loss).toFixed(2)}/${(fol + win).toFixed(2)}/${risk.toFixed(2)}`);
      if (costH < best) { best = costH; bi = c; capOf = hits; }
    }
    if (DIVE.on && this.bDiveOn) this.bDiveStep(pr, v, opp);
    this.bSel = bi; this.bNear = near || (capOf && capOf.size > 0);
    this.bCap = capOf ? [...capOf].map(([q, t]) => ({ o: q.o, h: q.h, extU: q.extU, room: q.room, t: this.clockB + t })) : [];
    this.bWhy = `b${OFFS[bi]}${this.bCap.length ? 'c' : ''}`;
    if (this.dbg) this.bWhy += ' ' + dbg.join(' ');
    this.abortWhy = this.bWhy; // 試験の記録（TRB・WALLLOG）に出す
  }
}
