// 車両運動モデル（4輪・荷重移動・コンバインドスリップ・ドライブトレイン）
// 座標: x=東, z=南。heading h の前方ベクトル f=(sin h, cos h), 右ベクトル r=(-cos h, sin h)
// yawRate w: 右旋回(上から見て時計回り)を正。dh/dt = -w

import { RaceTires, StreetWear } from './racetire.js';
const G = 9.81;
export const FUEL_RATE = 2; // 燃料の減り方（実燃費の何倍で減るか）
// ブレーキ装置の容量：車種データの brakeTorque（≒ ブレーキだけで出せる減速度[G]×質量×3.4）に掛ける倍率。
// 実車はペダルを踏み切ればタイヤの限界を超える（ABS が効く）だけの容量があり、乾燥路の 100→0km/h は約 35〜38m（平均 1.05〜1.1G）。
// 1.0 ではブレーキの方が先に頭打ちになり 39〜40m（1.0G）と実車より止まらなかった。AI の目標速度（speedProfile）は従来の brakeTorque のまま
export const BRAKE_SYSTEM = 1.35;
export const ESC_B0 = 0.035, ESC_B1 = 0.05, ESC_T = 0.3; // スピン防止アシスト（ブレーキ中・アクセルを戻したとき）：効き始めの車体スリップ角[rad]・全開までの幅・外側前輪のブレーキ（ブレーキ容量に対する比）
export const ABS_COMB = 1.05; // ABS：曲がりながらのとき、縦横の合成のすべり（ピークに対する比）がこれを越えないように緩める

// トラクションコントロールの段階配分：許容スリップ＝ピークスリップ比×1.1×10^((10-L)/9)
// （L10≒ピーク付近、L1≒ピークの約11倍＝かなり空転を許す）
const TCS_MIN_SLIP = 1.1, TCS_RANGE = 10;
const TCS_CUT_RATE = 9, TCS_RELEASE_RATE = 2.5; // 絞る速さ／戻す速さ[1/s]

// true/false（旧設定）または 0〜10 の数値をレベルに変換
function levelOf(v, def) {
  if (v === true) return 10;
  if (v === false) return 0;
  if (typeof v === 'number') return Math.max(0, Math.min(10, Math.round(v)));
  return def;
}
const RHO = 1.2;
// 荷重感度（B15 #28）：グリップの係数 ×(1 − k×(輪荷重/基準荷重 − 1))×comp。基準荷重は軸ごとのタイヤ幅に比例（spec.fzNF・fzNR）。
// 以前は k 0.08 で、重い車・旋回の外輪でもグリップがほとんど落ちなかった（実車のタイヤは荷重が 2 倍で係数が 15〜20% 落ちる）。
// k を上げると旋回中の合計のグリップが下がるので、comp（銘柄の μ を約 3.5% 戻す分）で 86-GR がほぼ同じになるようにした（tools/latg_fit.mjs）
const STEP_V = 1.5; // 切り立った段差を乗り上げる速さ [m/s]
export const TIRE_LS = { k: 0.16, comp: 1.035 };
// キャンバー変化の係数の既定値（ロール 1° あたりの対地キャンバーの変化。車ごとのサスペンション形式は cars.js の susType）
export const CAMBER_LOSS_DEF = 0.35;

// 速度感応ステアリング（プレイヤー・AI 共通）
// 低速：グリップで曲がれる角度＋コンプライアンスステアの分＋タイヤのピーク角×1.25。高速ほどピーク角に掛ける係数を下げ（160km/h以上で0.3）、
// キーを押した瞬間に前輪がグリップの限界を大きく越えないようにする
export const STEER = { kLow: 1.25, kHigh: 0.3, v0: 60, v1: 160, tLow: 0.08, tHigh: 0.3, tV1: 180, cs: 1.0, csBase: 0.5,
  // コンプライアンスステア[deg/g]：横力でステアリング系がたわみ前輪の切れ角が減る（cf）、後輪は横力で旋回方向へトーが付く（cr）。
  // どちらも弱アンダーステア側。高速で舵に対する回頭の反応が過大にならず、ヨーの揺れが収まりやすくなる
  cf: 1.5, cr: 1.0 };
// コンプライアンスステアの量の倍率（ピーク角/μ が 0.08 以上＝量産・ハイグリップ・S タイヤは 1）。グリップが高く滑り角の小さいレース用タイヤでは
// たわみ（横G あたりの角度）がタイヤの滑り角に比べて大きくなりすぎ、前後の横力が 1 ステップごとに反転する振動（直線で車が揺れて失速）が
// 起きていたので、その割合が 0.08 になるまで減らす（レース用の足回りはブッシュが硬い・ピロボール。レースタイヤ 0.63〜0.71）。
// 0.1 まで減らすと S タイヤも 0.82 になり、後ろのたわみ（トーイン）が減った分 GT3 がブレーキしながらの旋回で滑りやすくなった
export const compK = (s) => Math.min(1, (s.peakAngle / s.mu) / 0.08);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
export function steerLimit(spec, L, speed) {
  const kmh = speed * 3.6, k = STEER.kLow + (STEER.kHigh - STEER.kLow) * clamp01((kmh - STEER.v0) / (STEER.v1 - STEER.v0));
  return Math.max(0.06, Math.min(spec.steerLock, (L * spec.mu * G) / Math.max(speed * speed, 1) + (STEER.cf + STEER.cr) * compK(spec) * (Math.PI / 180) * spec.mu + (spec.steerRef || spec.peakAngle) * k));
}
// タイヤの曲線：s=1 でピーク。滑った後の落ち方はタイヤの銘柄ごと（B15。spec.tireB・tireC は physics/spec.js の tireShape：
// 滑りきったときにピークの slide 倍。コンフォート 0.87・ストリート 0.81・ハイグリップ 0.77・S タイヤ 0.72・レーシング 0.80）
const TIRE_B = 2.08, TIRE_C = 1.4; // 諸元に無いとき（以前の共通の値。ピークの約 81%）

function tireCurve(s, B = TIRE_B, C = TIRE_C) {
  return Math.sin(C * Math.atan(B * s));
}
// ブレーキのパッドの効き（摩擦の倍率）：ローターの温度 T[°C] から（pad：data/parts.js のブレーキの pad）
export const BRAKE_AMBIENT = 25;
export function padGrip(pad, T) {
  if (T < pad.warm) return pad.cold + (1 - pad.cold) * Math.max(0, (T - BRAKE_AMBIENT) / (pad.warm - BRAKE_AMBIENT));
  if (T <= pad.fade) return 1;
  return Math.max(pad.min, 1 - (1 - pad.min) * (T - pad.fade) / (pad.end - pad.fade));
}
// ローターの冷え方 [1/s]：止まっていても少し（約 100 秒で 1/e）、走行風で速く（100km/h で約 28 秒）。×ブレーキの cool
const BRAKE_COOL0 = 0.01, BRAKE_COOLV = 0.00093;
export const FUEL_DENSITY = 0.74; // ガソリン [kg/L]（車重に燃料の重さを入れる：車種の車重は満タンの値）

export const MANUAL_HOLD = 4; // AT の手動変速を保つ時間[s]

// ライバルの燃料（B9）：耐久でないレース・バトルは 45〜85% を積んで出る（自分の車だけが燃料の分軽くならないように）
export const rivalFuel = (tank, k = 0) => tank * (0.45 + 0.4 * (((k * 0.618034) % 1 + 1) % 1));

export class Vehicle {
  constructor(spec, opts = {}) {
    this.om = new Float64Array(4); // 各輪の角速度
    this.fyAx = new Float64Array(2); // 前後軸の横力（コンプライアンスステア用）
    this.ground = opts.ground || null; // 路面高さ { h(x,z) }（null=平地）
    this.setSpec(spec);
    this.x = 0; this.z = 0; this.h = 0;
    this.vu = 0; this.vv = 0; this.w = 0;
    this.steer = 0;
    this.draft = 0; // スリップストリーム（前の車の後流）：空気抵抗の減少率 0〜（session.js が毎フレーム決める）
    this.rpm = spec.idle; this.gear = 1;
    this.shiftTimer = 0; this.boost = 0;
    this.axF = 0; this.ayF = 0;
    this.spinF = 0; this.spinR = 0;
    // ばね上の運動：上下(y,vy)・ピッチ(th:ノーズアップ正)・ロール(ph:右下がり正)
    this.y = 0; this.vy = 0; this.th = 0; this.dth = 0; this.ph = 0; this.dph = 0;
    this.gy = 0; this.gp = 0; this.gr = 0; // 重心直下の路面高さ・路面ピッチ・路面ロール（描画用）
    this.pitch = 0; this.roll = 0; this.heave = 0; // 路面に対する車体の姿勢（描画用）
    this.yrLag = new Float64Array(4); // 段差をゆっくり乗り上げている残り [m]
    this.comp = new Float64Array(4); // 各輪のストローク（静止位置からの縮み量）
    this.yr = new Float64Array(4); this.yrPrev = new Float64Array(4);
    this.vl = new Float64Array(4);
    this.slip = 0; this.slipLong = 0;
    this.input = { throttle: 0, brake: 0, steer: 0 };
    this.auto = !!opts.auto; // オートマ
    // ABS・トラクションコントロールの効き（0=OFF、1〜10。10が最も強い）
    this.absLevel = levelOf(opts.abs, 10);
    this.tcsLevel = levelOf(opts.tcs, 0);
    // スピン防止アシスト（0=OFF、1〜10。10が最も強い）：アクセル時・ニュートラル時（アクセルもブレーキも踏まない）・ブレーキ時で別々に。
    // opts.spin = { accel, neutral, brake }。旧形式 opts.spinAssist（true＝すべて10）も受け付ける
    this.setSpinAssist(opts.spin ?? (opts.spinAssist ? 10 : 0));
    this.absCorner = !!opts.absCorner; // ABS のコーナリング制御（プレイヤーの車。AI・お手本は従来の縦だけの ABS：速度の計画がそれに合わせてある）
    // 燃料（ストーリーのプレイヤー車のみ。null＝燃料を計算しない）{ liters, tank }
    this.fuel = opts.fuel || null;
    this.fuelLph = 0; // 瞬間燃費[L/h]（実燃費相当）
    // レーシングタイヤ：温度と摩耗（opts.tireLife：各輪の残りの配列。ストーリーではガレージの車に保存）
    this.rt = spec.tire && spec.tire.race ? new RaceTires(spec.tire.race, opts.tireLife || null) : null;
    this.tireP = [0, 0, 0, 0];
    this.tireWearK = 1; // 摩耗の倍率（ARCADE の「タイヤの摩耗 OFF」で 0）
    this.sw = null; // ストリートタイヤの摩耗（StreetWear。ARCADE の「タイヤの摩耗 ON」と第五部より前の耐久レース）
    this.tireE = [0, 0, 0, 0]; // タイヤマネジメント Easy の摩耗の仕事率（力から決める。すべりすぎは数えない）
    this.tireMode = 'hard'; // タイヤの減り方（プレイヤーの車は共通設定 tireMgmt）
    this.limiterHit = 0;
    // ブレーキのローターの温度 [°C]（1点。ブレーキの仕事で温まり、走行風で冷える。熱すぎるとパッドの効きが落ちる＝フェード）
    this.brakeT = opts.brakeT ?? 80;
    this.wheelLoads = [0, 0, 0, 0];
    this.wheelSlip = [0, 0, 0, 0]; this.wheelSy = [0, 0, 0, 0];
    this.reverseHold = 0;
    this.offRoad = 0;
    this.surfMu = [1, 1, 1, 1]; this.surfRr = [0, 0, 0, 0]; // 各輪の路面（摩擦倍率・転がり抵抗）
    this.bottom = 0; // 底打ち
    this.air = 0; // 全輪接地していない時間
  }

  setSpec(s) {
    this.spec = s;
    // 各輪の静的荷重 [N]（前左・前右・後左・後右）。レーシングタイヤの温度・摩耗の基準（重い車ほど大きいタイヤ）
    { const W = s.mass * 9.81 / 2; this.fz0 = [W * s.frontWeight, W * s.frontWeight, W * (1 - s.frontWeight), W * (1 - s.frontWeight)]; }
    this.m = s.mass;
    this.L = s.wheelbase;
    this.b = this.L * s.frontWeight; // CG→後軸
    this.a = this.L - this.b; // CG→前軸
    // ヨー慣性：前後重量配分とホイールベースから（Iz = m·a·b·動的指数）。エンジン位置・重量物の配置で変わる
    this.Iz = s.mass * this.a * this.b * (s.car.yawK || 0.95) * 1.08;
    this.Ip = (s.mass * (s.car.length ** 2 + s.car.height ** 2)) / 12 * 0.9; // ピッチ
    this.Ir = (s.mass * (s.car.width ** 2 + s.car.height ** 2)) / 12 * 0.8; // ロール
    this.Iw = 1.1 * s.car.inertiaK * (s.wheelInertiaK || 1); // 1輪あたり（ホイール・タイヤで変わる）
    const W = s.mass * G;
    const sp = s.susp;
    const deg = Math.PI / 180;
    this.wheels = [
      { pu: this.a, pv: -s.trackF / 2, front: true, side: -1 },
      { pu: this.a, pv: s.trackF / 2, front: true, side: 1 },
      { pu: -this.b, pv: -s.trackR / 2, front: false, side: -1 },
      { pu: -this.b, pv: s.trackR / 2, front: false, side: 1 },
    ];
    for (const wh of this.wheels) {
      const F = wh.front;
      wh.fs = (W * (F ? this.b : this.a)) / this.L / 2; // 静止輪荷重
      wh.k = F ? sp.kF : sp.kR;
      wh.cc = F ? sp.cCF : sp.cCR; wh.ce = F ? sp.cEF : sp.cER;
      wh.arb = F ? sp.arbLinF : sp.arbLinR;
      wh.travel = F ? sp.travelF : sp.travelR;
      wh.camber = F ? sp.camberF : sp.camberR;
      // トー：+イン。左輪(+)は右へ、右輪は左へ向く
      wh.toe = -wh.side * (F ? sp.toeF : sp.toeR) * deg;
      // 軸ごと（B15 #43）：キャンバー変化の係数（サスペンションの形式）・荷重感度の基準荷重（タイヤ幅）・タイヤ幅による接地面の倍率
      wh.camL = (F ? s.camLossF : s.camLossR) ?? CAMBER_LOSS_DEF;
      wh.fzN = (F ? s.fzNF : s.fzNR) || s.fzN || 0;
      wh.muAx = (F ? s.muAxF : s.muAxR) || 1;
      // 縦方向の摩擦係数は横より大きい（摩擦楕円）× キャンバーによる縦グリップ低下
      wh.longMul = (s.muX || 1) * (1 - 0.004 * wh.camber * wh.camber);
    }
  }

  get wF() { return (this.om[0] + this.om[1]) / 2; }
  set wF(v) { this.om[0] = this.om[1] = v; }
  get wR() { return (this.om[2] + this.om[3]) / 2; }
  set wR(v) { this.om[2] = this.om[3] = v; }

  groundAt(x, z) { return this.ground ? this.ground.h(x, z) : 0; }

  // 4輪位置の路面高さ
  sampleRoad(out) {
    const f0 = Math.sin(this.h), f1 = Math.cos(this.h);
    const r0 = -f1, r1 = f0;
    if (this.ground && 'refY' in this.ground) this.ground.refY = this.y; // 立体交差：今いる高さの路面を選ぶ
    for (let i = 0; i < 4; i++) {
      const wh = this.wheels[i];
      out[i] = this.groundAt(this.x + f0 * wh.pu + r0 * wh.pv, this.z + f1 * wh.pu + r1 * wh.pv);
      // 路面の種類（サーキットの縁石・芝・グラベル）
      const sf = this.ground && this.ground.lastSurf;
      this.surfMu[i] = sf ? sf.mu : 1; this.surfRr[i] = sf ? sf.rr : 0;
    }
  }

  // 路面に合わせて車体姿勢を初期化
  settle() {
    this.sampleRoad(this.yr);
    this.yrPrev.set(this.yr);
    const yr = this.yr;
    const yF = (yr[0] + yr[1]) / 2, yR = (yr[2] + yr[3]) / 2;
    this.th = (yF - yR) / this.L;
    this.ph = -(((yr[1] - yr[0]) / this.spec.trackF + (yr[3] - yr[2]) / this.spec.trackR) / 2);
    this.y = yF * (this.b / this.L) + yR * (this.a / this.L);
    this.vy = this.vu * (yF - yR) / this.L; this.dth = 0; this.dph = 0;
    this.comp.fill(0);
    this.updateGroundPose();
  }

  updateGroundPose() {
    const yr = this.yr;
    const yF = (yr[0] + yr[1]) / 2, yR = (yr[2] + yr[3]) / 2;
    this.gp = Math.atan((yF - yR) / this.L);
    this.gr = -Math.atan(((yr[1] - yr[0]) / this.spec.trackF + (yr[3] - yr[2]) / this.spec.trackR) / 2);
    this.gy = yF * (this.b / this.L) + yR * (this.a / this.L);
    const vis = 1.5; // 見た目の強調
    this.pitch = -(this.th - this.gp) * vis;
    this.roll = -(this.ph - this.gr) * vis;
    this.heave = this.y - this.gy;
  }

  // y：置く路面の高さの目安（立体交差でどの高さの路面に置くかを選ぶ。省略すると今の高さに近い路面）
  // スピン防止アシストのレベル（数値ならすべて同じ、{ accel, neutral, brake } なら別々）
  setSpinAssist(v) {
    const o = typeof v === 'object' && v ? v : { accel: v, neutral: v, brake: v };
    this.spinAccel = levelOf(o.accel, 0); this.spinNeutral = levelOf(o.neutral, 0); this.spinBrake = levelOf(o.brake, 0);
    this.spinAssist = this.spinAccel + this.spinNeutral + this.spinBrake > 0;
  }

  place(x, z, h, speed = 0, y = null) {
    this.x = x; this.z = z; this.h = h;
    if (y != null) this.y = y;
    this.vu = speed; this.vv = 0; this.w = 0;
    const R = this.spec.tireRadius;
    this.om.fill(speed / R);
    this.gear = speed > 1 ? this.bestGear(speed) : 1;
    this.rpm = Math.max(this.spec.idle, this.wheelRpm());
    this.shiftTimer = 0;
    this.axF = this.ayF = 0;
    this.settle();
    this.fresh = true; // 次の1ステップは路面速度が不明なのでダンパーを効かせない
    this.fyAx.fill(0);
  }
  get speed() { return Math.hypot(this.vu, this.vv); }
  get kmh() { return this.vu * 3.6; }
  fwd() { return [Math.sin(this.h), Math.cos(this.h)]; }
  right() { return [-Math.cos(this.h), Math.sin(this.h)]; }

  ratio(g = this.gear) {
    const s = this.spec;
    if (g > 0) return s.gears[g - 1] * s.final;
    if (g < 0) return -s.reverse * s.final;
    return 0;
  }

  drivenOmega() {
    const d = this.spec.drive;
    if (d === 'FF') return this.wF;
    if (d === 'FR') return this.wR;
    const sp = this.spec.center ? this.spec.center.split : 0.5; // センターデフのキャリア回転
    return this.wF * sp + this.wR * (1 - sp);
  }

  wheelRpm(g = this.gear) {
    return Math.abs((this.drivenOmega() * this.ratio(g) * 60) / (2 * Math.PI));
  }

  bestGear(speed) {
    const s = this.spec;
    for (let g = 1; g <= s.gears.length; g++) {
      const rpm = ((speed / s.tireRadius) * s.gears[g - 1] * s.final * 60) / (2 * Math.PI);
      if (rpm < s.redline * 0.75) return g;
    }
    return s.gears.length;
  }

  upshiftRpm(throttle) {
    const s = this.spec, top = s.redline - 120;
    if (throttle < 0.05) return top;
    const f = Math.max(0, Math.min(1, (throttle - 0.2) / 0.65));
    return s.redline * 0.6 + (top - s.redline * 0.6) * f;
  }

  // AT で手動変速したときは MANUAL_HOLD 秒そのギアを保つ（autoShift 参照）
  manualShift(dir) {
    if (dir > 0) this.shiftUp(); else this.shiftDown();
    if (this.auto) { this.manualHold = MANUAL_HOLD; this.shiftCool = 0; }
  }

  shiftUp() {
    if (this.gear < this.spec.gears.length) {
      if (this.gear === -1 || this.gear === 0) { this.gear++; this.shiftTimer = 0.08; return; }
      this.gear++; this.shiftTimer = this.spec.shiftTime;
    }
  }

  shiftDown() {
    if (this.gear > 1) { this.gear--; this.shiftTimer = this.spec.shiftTime; }
    else if (this.gear === 1) { this.gear = 0; }
    else if (this.gear === 0 && this.speed < 2.5) { this.gear = -1; this.shiftTimer = 0.1; }
  }

  autoShift(dt) {
    const s = this.spec;
    const inp = this.input;
    // 停止保持中（店・GSなど）はブレーキを踏んだ扱いでもリバースに入れない
    if (this.held) { if (this.gear === -1) this.gear = 1; this.reverseHold = 0; }
    // 停止付近：バックボタンでR、アクセルで1速（ブレーキではRに入らない）
    else if (this.speed < 1.0) {
      const rev = inp.reverse || 0;
      if (rev > 0.5 && inp.throttle < 0.05) {
        this.reverseHold += dt;
        if (this.reverseHold > 0.12 && this.gear !== -1) { this.gear = -1; }
      } else this.reverseHold = 0;
      if (inp.throttle > 0.1 && rev < 0.05 && this.gear <= 0 && this.vu > -0.5) this.gear = 1;
    }
    this.shiftCool = Math.max(0, (this.shiftCool || 0) - dt);
    // 手動で変速した直後（manualHold 秒）は自動変速しない。回転がレブリミットに達したら自動に戻す
    if (this.manualHold > 0) this.manualHold = Math.max(0, this.manualHold - dt);
    if (this.gear < 1 || this.shiftTimer > 0) return;
    const wr = this.wheelRpm();
    if (this.manualHold > 0) { if (this.limiterHit <= 0 && Math.max(wr, this.rpm) < s.limiter - 30) return; this.manualHold = 0; } // レブリミット（リミッター）に当たったら自動に戻す
    const rpm = Math.min(wr, Math.abs((this.vu / s.tireRadius) * this.ratio() * 60 / (2 * Math.PI)) * 1.12), rpmW = rpm;
    // シフトアップする回転：全開（85%以上）はレッドライン手前、部分開度では開度に応じて早め（40%で約72%）。
    // 部分開度ではエンジンがレッドラインまで回り切らないので、レッドラインだけを基準にすると低いギアに張り付く。
    // アクセルを離している（減速中）ときはレッドラインだけ（エンジンブレーキ・次の加速のために低いギアを保つ）
    const upRpm = this.upshiftRpm(inp.throttle);
    if (wr > upRpm && rpm > upRpm * 0.85 && this.gear < s.gears.length) { this.shiftUp(); this.shiftCool = 1.0; return; }
    // 軽いアクセルで巡航しているときは早めにシフトアップ（燃費）。踏み込めばキックダウン
    this.thrAvg = (this.thrAvg || 0) + (inp.throttle - (this.thrAvg || 0)) * Math.min(1, dt * 2);
    const eco = !this.sportShift && this.thrAvg < 0.3 && inp.throttle < 0.45 && inp.brake < 0.05; // sportShift：サーキットの AI（コーナーの途中でアクセルを緩めても上げない）
    if (eco && this.gear < s.gears.length && this.shiftCool <= 0) {
      const next = (rpm * s.gears[this.gear]) / s.gears[this.gear - 1];
      if (rpm > 2600 && next > 1700) { this.shiftUp(); this.shiftCool = 1.0; return; }
    }
    if (this.gear > 1 && this.shiftCool <= 0) {
      // シフトダウンの回転：車輪の回転から（ABS の滑りの分だけ早めに落ちる）。ただし車速の 7 割より低くは見ない
      // （ブレーキで後輪がロックしかけると、車輪の回転では遅く見えて 100km/h で 1速まで落とし、エンジンブレーキで後輪がロックしていた。
      // 車速だけで決めるとシフトダウンが遅れてコーナーの途中で落ち、旋回中のフルブレーキで GT3・NSX がスピンした）
      const rpmV = Math.abs((this.vu / s.tireRadius) * this.ratio() * 60 / (2 * Math.PI));
      const rpm = Math.max(rpmW, 0.7 * rpmV);
      const lower = (rpm * s.gears[this.gear - 2]) / s.gears[this.gear - 1];
      const thr = inp.brake > 0.2 ? 0.72 : 0.5;
      if (eco ? rpm < 1300 : rpm < s.redline * thr && lower < Math.min(s.redline - 700, upRpm - 500)) this.shiftDown(); // 落とした直後にまた上げない
    }
  }

  // 入力：バックボタン（input.reverse）は R のときのアクセル。
  // AT：R ではアクセルボタンがブレーキ代わり、前進ギアではバックボタンがブレーキ代わり（止まってから切り替わる）。
  // MT：止まりかけ（2.5m/s未満）でバックボタンを押すと R に入る。R ではアクセル・バックボタンのどちらでも進む
  effectiveInputs() {
    let { throttle, brake } = this.input;
    const rev = this.input.reverse || 0;
    if (this.auto) {
      if (this.gear === -1) { brake = Math.max(brake, throttle); throttle = rev; }
      else brake = Math.max(brake, rev);
    } else if (this.gear === -1) throttle = Math.max(throttle, rev);
    return { throttle, brake };
  }

  // 燃料消費：エンジンが発生しているトルク（摩擦分を含む図示出力）× 燃料消費率。アイドル時はアイドル流量。
  // 燃料消費率は最良約235g/kWh。低負荷（ポンプ損失）・高回転・過給（燃料増量で冷却）で悪化。
  // ゲームでは減り方を実燃費の FUEL_RATE 倍にする
  // loaded=false：クラッチが切れている・滑っている（停車中の空ぶかし・発進時）。
  // 駆動輪に仕事をしていないので、エンジンが消費するのは内部摩擦とフライホイールを回す分だけ
  burnFuel(dt, Te, rpm, thr, loaded = true) {
    const s = this.spec;
    const om = (rpm * 2 * Math.PI) / 60;
    const Tfr = s.maxTorque * (0.03 + 0.12 * (rpm / s.redline)); // 摩擦トルク（エンジンブレーキと同じ）
    const P = Math.max(0, (loaded ? Te : Math.min(Te, Tfr * 1.3)) * om); // W
    const disp = (s.engine.displacement || 2000) / 1000;
    const idle = 0.16 * disp; // g/s（アイドル 約0.8L/h @2L）
    const load = Math.min(1, thr);
    const boostK = loaded && s.boostMax > 0 ? Math.max(0, this.boost) / s.boostMax : 0; // 無負荷ではほとんど過給しない
    let bsfc = 235 * (1 + 0.25 * (1 - load) ** 2) * (1 + 0.1 * (rpm / s.redline) ** 2); // 図示（摩擦込み）出力あたり
    bsfc *= 1 + 0.3 * boostK; // 過給時の燃料増量
    if (load > 0.9) bsfc *= 1.08 * (s.afrFuel || 1); // 全開時の出力空燃比（フルコンで空燃比を変えると燃料の量が変わる）
    const gps = Math.max(thr > 0.01 || rpm < s.idle * 1.3 ? idle : idle * 0.2, idle * 0.3 + (P * bsfc) / 3.6e6); // 減速時は燃料カット
    const lph = (gps * 3600) / 740; // ガソリン密度 0.74kg/L
    this.fuelLph += (lph - this.fuelLph) * Math.min(1, dt * 3);
    // 減りを実燃費の FUEL_RATE 倍にするのは、走って距離を稼いでいるとき（駆動輪に仕事をしている）だけ。
    // 停車中のアイドリングや空ぶかしは実際の燃費どおり（すぐにガス欠にならないように）
    const rate = loaded && Math.abs(this.vu) > 1 ? (this.fuelRate ?? FUEL_RATE) : 1;
    const used = (lph / 3600) * dt * rate * (s.fuelK || 1); // fuelK：安定性重視のチューンで燃費が良い（data/tune86.js）
    if (Number.isFinite(used)) this.fuel.liters = Math.max(0, this.fuel.liters - used); // 物理が一瞬 NaN になっても燃料を壊さない
  }

  step(dt) {
    const s = this.spec;
    const R = s.tireRadius;
    if (this.hazardT > 0) this.hazardT -= dt; // 止まった車のために減速している印（RaceAI の hazardOn。運転が AI から外れても消える）
    if (this.auto) this.autoShift(dt);
    else if ((this.input.reverse || 0) > 0.5 && this.gear !== -1 && this.speed < 2.5 && !this.held) { this.gear = -1; this.shiftTimer = 0.1; }
    let { throttle, brake } = this.effectiveInputs();
    const hb = this.input.handbrake || 0; // ハンドブレーキ（後輪のみ、ABSは効かない）
    if (this.shiftTimer > 0) this.shiftTimer -= dt;
    const shifting = this.shiftTimer > 0;

    const speed = this.speed;
    // ---- ステアリング（速度感応・カウンター許容） ----
    const target = this.input.steer;
    const beta = Math.atan2(this.vv, Math.max(Math.abs(this.vu), 2));
    const lim = steerLimit(s, this.L, speed);
    let desired = target * lim;
    // カウンターステア：滑っている方向へは、前輪を進行方向にそろえる角度（車体スリップ角）＋上限の半分まで切れる
    const counter = target !== 0 && Math.sign(target) === Math.sign(beta);
    if (counter) desired = target * Math.min(s.steerLock, Math.max(lim, lim * STEER.csBase + Math.abs(beta) * STEER.cs));
    // 切る速さ：上限まで切れるのにかかる時間を、低速0.08秒→高速（180km/h）0.3秒へ。戻す・カウンターは速いまま
    let rate;
    if (target === 0) rate = 3.2;
    else if (counter || Math.sign(desired - this.steer) !== Math.sign(target)) rate = 2.4;
    else rate = Math.min(2.4, lim / (STEER.tLow + (STEER.tHigh - STEER.tLow) * clamp01((speed * 3.6 - STEER.v0) / (STEER.tV1 - STEER.v0))));
    rate *= dt;
    this.steer += Math.max(-rate, Math.min(rate, desired - this.steer));
    const delta = this.steer;

    // ---- サスペンション（4輪のばね・ダンパー・スタビ、ばね上の上下/ピッチ/ロール） ----
    const yr = this.yr, yp = this.yrPrev, comp = this.comp;
    yp.set(yr);
    this.sampleRoad(yr);
    // 切り立った段差（1 刻みで 6cm＋坂 50% ぶんを超えて上がる）：そのまま押し上げると 1 輪に十数トンかかって車が何 m も打ち上がるので、
    // 超えたぶんは STEP_V [m/s] でゆっくり乗り上げる。ふつうの路面・縁石・坂では働かない
    const lag = this.yrLag, cap = Math.abs(this.vu) * dt * 0.5 + 0.06;
    for (let i = 0; i < 4; i++) {
      if (this.fresh) { lag[i] = 0; continue; }
      const up = yr[i] - lag[i] - yp[i];
      if (up > cap) lag[i] += up; else if (lag[i] === 0) continue;
      lag[i] = Math.max(0, Math.min(lag[i], yr[i] - yp[i]) - STEP_V * dt); yr[i] -= lag[i];
    }
    const v2 = this.vu * this.vu;
    const q = 0.5 * RHO * v2;
    // 後流の中ではダウンフォースも少し抜ける（乱れた空気）
    const wake = 1 - 0.35 * (this.draft || 0);
    const dfF = q * s.area * s.clF * (s.clF < 0 ? wake : 1);
    const dfR = q * s.area * s.clR * (s.clR < 0 ? wake : 1);
    const loads = this.wheelLoads;
    // 燃料の重さ（B9）：車種の車重は満タンの値なので、減った分だけ軽くなる。燃料を計算しない車（null）は満タンのまま
    if (this.fuel && Number.isFinite(this.fuel.liters) && this.fuel.tank > 0) this.m = s.mass + (this.fuel.liters - this.fuel.tank) * FUEL_DENSITY;
    const W = this.m * G;
    let sumN = 0;
    let bump = 0;
    for (let i = 0; i < 4; i++) {
      const wh = this.wheels[i];
      const yb = this.y + wh.pu * this.th - wh.pv * this.ph;
      const c = yr[i] - yb;
      // 路面の段差（隣の高い路面・立体交差の切り替わり）で、車輪の位置の路面が急に車体より大きく上になったとき：
      // そこはばねで押し上げず（壁と同じ扱い。高速で突っ込むと何十 m/s で打ち上げられて吹っ飛ぶ）、路面の上下の速さも ±10m/s まで
      if (c > wh.travel + 0.4) { comp[i] = wh.travel; loads[i] = 0; continue; }
      let cd = this.fresh ? 0 : (yr[i] - yp[i]) / dt - (this.vy + wh.pu * this.dth - wh.pv * this.dph);
      cd = cd > 10 ? 10 : cd < -10 ? -10 : cd;
      comp[i] = c;
      let F = wh.fs + wh.k * c + (cd > 0 ? wh.cc : wh.ce) * cd;
      if (c > wh.travel) { // バンプラバー→底打ち
        const e = c - wh.travel;
        F += wh.k * 10 * e + wh.cc * 3 * Math.max(0, cd);
        if (e > 0.012) bump += (e - 0.012) * wh.k * 25;
      }
      loads[i] = F;
    }
    // スタビライザー
    // 片輪だけ高い路面に当たり、もう片輪が宙にある（何 m も離れている）とき、差をそのまま使うと車が打ち上げられるので、伸び側は 0.5m まで
    const dr = (c) => (c < -0.5 ? -0.5 : c);
    const aF = this.wheels[0].arb * (dr(comp[0]) - dr(comp[1]));
    const aR = this.wheels[2].arb * (dr(comp[2]) - dr(comp[3]));
    loads[0] += aF; loads[1] -= aF; loads[2] += aR; loads[3] -= aR;
    for (let i = 0; i < 4; i++) { if (loads[i] < 0) loads[i] = 0; sumN += loads[i]; }
    this.bottom = bump;
    this.fresh = false;
    this.air = sumN < W * 0.05 ? this.air + dt : 0;
    // 荷重感度の基準：荷重の絶対値とタイヤ幅（B15。spec.fzN：幅 225mm で 3300N）。以前はその車自身の静止荷重（W/4）が基準で、
    // 重い車も軽い車も同じグリップになっていた。重い車・細いタイヤほどグリップの係数が下がる
    const fzN = s.fzN || W / 4, fz0 = W / 4;
    const tB = s.tireB || TIRE_B, tC = s.tireC || TIRE_C;

    // ---- エンジン / ドライブトレイン ----
    const ratio = this.ratio();
    // ハンドブレーキを引いている間はクラッチを切る（後輪をロックさせてもエンストさせない操作。FFは後輪が駆動輪でないので切らない）
    const engaged = ratio !== 0 && !shifting && !(hb > 0.5 && s.drive !== 'FF');
    let rpm;
    const wheelRpm = this.wheelRpm();
    let slipping = false;
    if (engaged) {
      // 半クラッチ：発進回転数までクラッチを滑らせる
      const launch = s.idle * 1.4 + throttle * (s.redline * 0.5 - s.idle);
      if (wheelRpm < launch && Math.abs(this.gear) === 1) {
        slipping = true;
        rpm = this.rpm + (launch - this.rpm) * Math.min(1, dt * 12);
      } else if (wheelRpm < s.idle * 1.2) {
        slipping = true;
        rpm = this.rpm + (s.idle * 1.2 - this.rpm) * Math.min(1, dt * 12);
      } else rpm = wheelRpm;
    } else {
      const tgt = s.idle + throttle * (s.limiter - s.idle);
      const k = tgt > this.rpm ? 8 : 3;
      rpm = this.rpm + (tgt - this.rpm) * Math.min(1, dt * k);
    }
    // ブースト
    const btgt = s.boostTarget(rpm) * throttle;
    const btau = btgt > this.boost ? Math.max(0.02, s.turboLag) : 0.12;
    this.boost += (btgt - this.boost) * Math.min(1, dt / btau);
    let thr = throttle;
    if (rpm >= s.limiter) { thr = 0; this.limiterHit = 0.08; }
    if (this.limiterHit > 0) { this.limiterHit -= dt; thr = 0; }
    // トラクションコントロール：レベルごとの「許容スリップ」を超えないようスロットルを自動で絞る（フィードバック制御）。
    // 低い段階ほど大きな空転を許し、10で空転をほぼ抑える。車の馬力に関係なく段階ごとの効きが揃う。
    if (this.tcsLevel > 0) {
      const target = s.peakRatio * TCS_MIN_SLIP * Math.pow(TCS_RANGE, (10 - this.tcsLevel) / 9);
      const over = Math.min(2, (this.slipLong - target) / target);
      this.tcsCut = Math.max(0, Math.min(0.95, (this.tcsCut || 0) + dt * (over > 0 ? TCS_CUT_RATE * over : -TCS_RELEASE_RATE)));
      thr *= 1 - this.tcsCut;
    } else this.tcsCut = 0;
    // スピン防止アシスト（初心者用）：アクセルON＋ハンドル操作中、駆動輪とリアタイヤが限界（摩擦円のピーク）を
    // 超えないよう、また車体がオーバーステアに入らないようにアクセル開度を自動で調整する。
    // 曲がりながら、タイヤが出せる最大の駆動力で加速できる開度に保つ。
    if (this.spinAccel > 0 && throttle > 0.05 && speed > 2.5) {
      // レベルが低いほど、許すタイヤの滑り・オーバーステア（車体スリップ角）を大きく、アクセルを絞る量を小さくする（10＝従来の効き）
      const r = (10 - this.spinAccel) / 9, kS = 1 + r, kB = 1 + 2 * r;
      const steering = Math.abs(this.input.steer) > 0.05;
      const ws = this.wheelSlip;
      const drv = s.drive === 'FF' ? [0, 1] : s.drive === 'FR' ? [2, 3] : [0, 1, 2, 3];
      let sD = 0; for (const i of drv) if (this.wheelLoads[i] > 0) sD = Math.max(sD, ws[i]);
      const sR = Math.max(ws[2], ws[3]);
      const b = Math.atan2(this.vv, Math.max(Math.abs(this.vu), 3));
      const os = -b * Math.sign(this.w || 1); // オーバーステア側の車体スリップ角[rad]
      const over = Math.max((sD - kS) / kS, (sR - 1.05 * kS) / (1.05 * kS), (os - 0.06 * kB) / (0.06 * kB));
      if (steering || os > 0.04 * kB) {
        this.assistCut = Math.max(0, Math.min(0.97 - 0.5 * r, (this.assistCut || 0) + dt * (over > 0 ? 12 * (1 - 0.5 * r) * Math.min(2, over) : -3)));
      } else this.assistCut = Math.max(0, (this.assistCut || 0) - dt * 3);
      thr *= 1 - this.assistCut;
    } else this.assistCut = 0;
    // ガス欠：エンジンはほとんど力が出ず、時速30km以下でだけ自走できる（GSまでの救済措置）
    if (this.fuel && this.fuel.liters <= 0) {
      const v30 = 30 / 3.6;
      thr = Math.min(thr, 0.35) * Math.max(0, Math.min(1, (v30 - speed) / 1.5));
    }
    const Te = s.fullTorque(rpm, this.boost) * thr;
    if (this.fuel) this.burnFuel(dt, Te, rpm, thr, engaged && !slipping);
    const Tf = (s.maxTorque * (0.03 + 0.12 * (rpm / s.redline))) * (1 - thr);
    let Teng = Te - Tf;
    // 半クラッチで滑っている（エンジンの方が速く回っている）ときは、クラッチはタイヤを前へ引く向きにしか力を伝えない。
    // エンジンの摩擦（エンジンブレーキ）を負のトルクで伝えると、停車中に何も押さないと 1速のままゆっくりバックしていた
    if ((slipping || rpm <= s.idle * 1.02) && Teng < 0) Teng = 0;
    this.rpm = Math.max(s.idle * 0.9, Math.min(s.limiter + 50, rpm));

    let Tdrive = 0;
    if (engaged) Tdrive = Teng * ratio * 0.92;
    const Ie = s.engineInertia * ratio * ratio * (engaged && !slipping ? 1 : 0);

    // 駆動配分
    let tF = 0, tR = 0, IeF = 0, IeR = 0;
    if (s.drive === 'FF') { tF = Tdrive; IeF = Ie; }
    else if (s.drive === 'FR') { tR = Tdrive; IeR = Ie; }
    else {
      const sp = s.center ? s.center.split : s.awdFront;
      const ish = Math.max(0.25, Math.min(0.75, sp)); // エンジン慣性の割り当て
      tF = Tdrive * sp; tR = Tdrive * (1 - sp); IeF = Ie * ish; IeR = Ie * (1 - ish);
    }

    // ブレーキ（各輪）
    const bk = [0, 0, 0, 0];
    // パッドの効き（ローターの温度。冷えたレース用パッド・熱すぎてフェード）
    const bh = s.brakeHeat, padK = bh ? padGrip(bh.pad, this.brakeT) : 1;
    this.padK = padK;
    bk[0] = bk[1] = s.brakeTorque * BRAKE_SYSTEM * padK * brake * s.brakeBias / 2;
    bk[2] = bk[3] = s.brakeTorque * BRAKE_SYSTEM * padK * brake * (1 - s.brakeBias) / 2;
    // EBD（電子制御制動力配分。ABS の一部。ABS OFF では効かない）：減速で後輪の荷重が抜けた分だけ後輪のブレーキを弱め、
    // 後輪が前輪より先に限界に達しない（強いブレーキで後輪が滑ってスピンしない）。前後の荷重比までに制限
    if (this.absLevel > 0 && brake > 0) {
      const nF = loads[0] + loads[1], nR = loads[2] + loads[3], tF = bk[0] + bk[1], tR = bk[2] + bk[3];
      const lim = nF > 1 ? tF * (nR / nF) * 1.05 : tR;
      if (tR > lim) { const k = lim / tR; bk[2] *= k; bk[3] *= k; }
    }
    // スピン防止アシスト（ブレーキ中・アクセルを戻したとき。横滑り防止装置 ESC 相当）：車体がオーバーステアに入ったら（車体スリップ角 2°〜）、
    // 後輪のブレーキを緩め、外側の前輪にブレーキをかけて戻す向きのヨーモーメントを作る。アクセル中はアクセル開度の調整（上）
    this.escK = 0;
    // ブレーキを踏んでいればブレーキ時のレベル、アクセルもブレーキも踏んでいなければニュートラル時のレベル。
    // レベルが低いほど効き始めの車体スリップ角が大きく（10＝2°、1＝4°）、効きも弱い（1＝10 の 40%）
    const escLv = throttle > 0.05 ? 0 : brake > 0.05 ? this.spinBrake : this.spinNeutral;
    if (escLv > 0 && speed > 5) {
      const r = (10 - escLv) / 9;
      const b = Math.atan2(this.vv, Math.max(Math.abs(this.vu), 3)), os = -b * Math.sign(this.w || 1);
      const e = Math.max(0, Math.min(1, (os - ESC_B0 * (1 + r)) / (ESC_B1 * (1 + 0.5 * r)))) * (1 - 0.6 * r);
      if (e > 0) {
        this.escK = e;
        bk[2] *= 1 - 0.8 * e; bk[3] *= 1 - 0.8 * e;
        bk[this.w > 0 ? 0 : 1] += e * ESC_T * s.brakeTorque * BRAKE_SYSTEM; // 右へ回っている（w > 0）ときの外側は左前
      }
    }

    // ---- タイヤ力 ----
    let Fu = 0, Fv = 0, Tz = 0;
    const Fx = [0, 0, 0, 0], ks = [0, 0, 0, 0];
    let slipMax = 0, slipLong = 0, FuT = 0, FvT = 0;
    // コンプライアンスステア（前のステップの前後軸の横力から。軸荷重比[g]×係数）
    const fyAx = this.fyAx, DEG = Math.PI / 180;
    const cK = compK(s);
    const compF = STEER.cf * cK * DEG * fyAx[0] / (this.m * G * this.b / this.L);
    const compR = STEER.cr * cK * DEG * fyAx[1] / (this.m * G * this.a / this.L);
    let fyF = 0, fyR = 0;
    const kp = s.peakRatio, ap = s.peakAngle;
    // 路面に対するロール角（右下がり正）→キャンバー変化
    const relRollDeg = (this.ph - this.gr) * 57.3;
    const offMul = this.offRoad ? 0.7 : 1;
    for (let i = 0; i < 4; i++) {
      const wh = this.wheels[i];
      const vuw = this.vu - this.w * wh.pv;
      const vvw = this.vv + this.w * wh.pu;
      const dl = (wh.front ? delta - compF : compR) + wh.toe;
      const cdl = Math.cos(dl), sdl = Math.sin(dl);
      const vl = vuw * cdl + vvw * sdl, vt = -vuw * sdl + vvw * cdl;
      this.vl[i] = vl;
      const om = this.om[i];
      const vden = Math.max(Math.abs(vl), 4);
      const kappa = (om * R - vl) / vden;
      const alpha = Math.atan2(vt, Math.max(Math.abs(vl), 1.5));
      const Fz = loads[i];
      // キャンバー：ネガティブ量（ロールで外輪は減る）。横グリップは2.5°付近が最大、縦グリップは静的キャンバーで低下
      const e = wh.camber - wh.side * relRollDeg * wh.camL;
      const latMul = 1 + 0.024 * e - 0.0048 * e * e;
      const mu = s.mu * wh.muAx * TIRE_LS.comp * Math.max(0.6, 1 - TIRE_LS.k * (Fz / (wh.fzN || fzN) - 1)) * offMul * this.surfMu[i] * (this.rt ? this.rt.grip[i] : this.sw ? this.sw.grip[i] : 1) * (this.wheelGrip ? this.wheelGrip[i] : 1) * (this.dmgGrip ?? 1); // dmgGrip：ぶつけたときの損傷（physics/driver.js） // wheelGrip：パンクした輪のグリップ（ライセンス試験）
      const sx = kappa / kp, sy = alpha / ap;
      const sm = Math.hypot(sx, sy);
      let fx = 0, fy = 0, slope = 0;
      if (Fz > 0) {
        if (sm > 1e-6) {
          const Fm = mu * Fz * tireCurve(sm, tB, tC);
          fx = (Fm * sx) / sm * wh.longMul; fy = (-Fm * sy) / sm * latMul;
          // 縦剛性（陰解法用）
          const sx2 = (kappa + 0.01) / kp;
          const sm2 = Math.hypot(sx2, sy);
          const Fx2 = (mu * Fz * tireCurve(sm2, tB, tC) * sx2) / sm2 * wh.longMul;
          slope = Math.max(0, (Fx2 - fx) / 0.01);
        } else {
          slope = (mu * Fz * tB * tC) / kp * wh.longMul;
        }
      }
      this.wheelSlip[i] = sm; this.wheelSy[i] = sy;
      if (this.rt || this.sw) { // sw：ARCADE のストリートタイヤの摩耗
        this.tireP[i] = Math.abs(fx * (om * R - vl)) + Math.abs(fy * vt); // すべりの仕事率（タイヤの発熱・摩耗）
        // Easy：実際に出ている力から「グリップの範囲で滑ったとき」のすべりの仕事率を見積もる（力の使用率 u ×ピーク角ぶん滑ったとみなす）。
        // 切りすぎ・空転・ロックで余計に滑っても力は増えないので、減りは増えない
        if (this.tireMode === 'easy') { const F = Math.hypot(fx, fy), u = Fz > 0 ? Math.min(1, F / (mu * Fz)) : 0; this.tireE[i] = F * u * ap * Math.abs(vl); }
      }
      if (Fz > 0 && sm > slipMax) slipMax = sm;
      if (Fz > fz0 * 0.25 && Math.abs(kappa) > slipLong) slipLong = Math.abs(kappa);
      const fu = fx * cdl - fy * sdl, fv = fx * sdl + fy * cdl;
      Fx[i] = fx; ks[i] = (slope * R) / vden;
      Fu += fu; Fv += fv;
      if (wh.front) fyF += fv; else fyR += fv;
      Tz += wh.pu * fv - wh.pv * fu;
    }
    fyAx[0] = fyF; fyAx[1] = fyR;
    if (this.rt) this.rt.wearK = s.wearK || 1;
    if (this.rt) this.rt.step(dt, this.tireP, loads, this.vu, this.fz0, this.tireMode, this.tireE, this.tireWearK);
    else if (this.sw) this.sw.step(dt, this.tireP, this.fz0, this.tireWearK * (s.wearK || 1), this.tireMode, this.tireE);
    FuT = Fu; FvT = Fv;
    this.slip = slipMax;
    this.slipLong = slipLong;

    // ---- ABS（各輪） ----
    if (this.absLevel > 0 && brake > 0) {
      const keep = 1 - 0.065 * this.absLevel;
      for (let i = 0; i < 4; i++) {
        // 曲がりながら（横のすべり sy）のときは、縦に使える分（合成のすべりがピークを越えない分）までで緩める：縦だけで見ると、荷重の抜けた内側の後輪が
        // 横のグリップを失うまで滑らせてスピンした（コーナリング中のブレーキ制御）
        const sy = this.absCorner ? this.wheelSy[i] : 0, room = this.absCorner ? Math.sqrt(Math.max(0.09, ABS_COMB * ABS_COMB - sy * sy)) : 9;
        const lim = -kp * Math.min(2.0 - 0.09 * this.absLevel, room) * Math.max(Math.abs(this.vl[i]), 4);
        if (this.om[i] * R - this.vl[i] < lim) bk[i] *= keep;
      }
    }

    // ハンドブレーキ：後輪にロックできる強さのブレーキ（ABSの制御外）
    if (hb > 0) { const T = (s.handbrakeTorque || 1600) * hb; bk[2] += T; bk[3] += T; }

    // ---- 車輪回転（陰解法）：各軸を「平均回転」と「左右差（デフ）」に分けて解く ----
    const om = this.om, Iw = this.Iw;
    const diffs = [s.diffF, s.diffR];
    const Ts = [tF, tR], Ies = [IeF, IeR];
    const mean = [0, 0], dmean = [0, 0];
    const awdOn = s.drive === 'AWD' && engaged && !slipping;
    let brakeP = 0;
    for (let ax = 0; ax < 2; ax++) {
      const l = ax * 2, r = l + 1;
      mean[ax] = (om[l] + om[r]) / 2;
    }
    const DF = 2 * Iw + Ies[0] + dt * R * (ks[0] + ks[1]), DR = 2 * Iw + Ies[1] + dt * R * (ks[2] + ks[3]);
    const FF = R * (Fx[0] + Fx[1]), FR = R * (Fx[2] + Fx[3]);
    if (awdOn && !s.center) {
      // センターデフ直結（旧来の扱い）
      const o = (mean[0] + mean[1]) / 2;
      const d = (Tdrive - FF - FR) / (DF + DR);
      mean[0] = mean[1] = o + dt * d;
    } else {
      let Tc = 0;
      if (awdOn) {
        // センターデフ：前後の回転差を止めるのに必要なトルクを、差動制限の上限までかける（＋で後→前へ移す）
        const c = s.center;
        const need = (mean[1] + (dt * (Ts[1] - FR)) / DR - mean[0] - (dt * (Ts[0] - FF)) / DF) / (dt / DF + dt / DR);
        const dw = Math.abs(mean[1] - mean[0]);
        let lim = c.pre + c.acc * Math.abs(Tdrive) + c.visc * dw;
        if (c.capK > 0) lim = Math.min(lim, c.capK * Math.abs(Tdrive) + 30);
        Tc = Math.max(-lim, Math.min(lim, need));
        this.centerT = Tc;
      }
      Ts[0] += Tc; Ts[1] -= Tc;
      mean[0] += (dt * (Ts[0] - FF)) / DF;
      mean[1] += (dt * (Ts[1] - FR)) / DR;
    }
    for (let ax = 0; ax < 2; ax++) {
      const l = ax * 2, r = l + 1;
      const T = Ts[ax];
      const dif = diffs[ax];
      const D = om[l] - om[r];
      const den = Iw + dt * R * (ks[l] + ks[r]) / 2;
      const free = -R * (Fx[l] - Fx[r]);
      // LSD：差動を止めるのに必要なトルク（上限 = イニシャル + 感度×入力トルク）
      let Tl = (D * den) / dt + free;
      const drv = (ax === 0 ? s.drive !== 'FR' : s.drive !== 'FF') && engaged;
      const bias = drv ? dif.pre + (T >= 0 ? dif.acc : dif.dec) * Math.abs(T) : 0;
      Tl = Math.max(-bias, Math.min(bias, Tl));
      const Dn = D + (dt * (free - Tl)) / den;
      om[l] = mean[ax] + Dn / 2; om[r] = mean[ax] - Dn / 2;
      // ブレーキ（各輪で回転を0へ）
      const IeHalf = Ies[ax] / 2;
      for (const i of [l, r]) {
        if (bk[i] <= 0) continue;
        brakeP += bk[i] * Math.abs(om[i]); // ブレーキの仕事率（ローターの発熱）。ロックした輪は回っていないので温まらない
        const dB = (bk[i] * dt) / (Iw + IeHalf + dt * R * ks[i]);
        if (Math.abs(om[i]) <= dB) om[i] = 0; else om[i] -= Math.sign(om[i]) * dB;
      }
    }

    // ブレーキのローターの温度：仕事で温まり、走行風で冷える
    if (bh) this.brakeT += ((brakeP - bh.cap * bh.cool * (BRAKE_COOL0 + BRAKE_COOLV * speed) * (this.brakeT - BRAKE_AMBIENT)) / bh.cap) * dt;

    // ---- 勾配（垂直抗力の水平成分）・空気抵抗・転がり抵抗 ----
    const sU = ((yr[0] + yr[1]) / 2 - (yr[2] + yr[3]) / 2) / this.L; // 前上がり正
    const sV = ((yr[1] - yr[0]) / s.trackF + (yr[3] - yr[2]) / s.trackR) / 2; // 右上がり正
    Fu -= sumN * sU;
    Fv -= sumN * sV;
    const dragF = 0.5 * RHO * s.cd * s.area * speed * speed * (1 - (this.draft || 0)); // スリップストリームで減る
    if (speed > 0.01) {
      Fu -= (dragF * this.vu) / speed;
      Fv -= (dragF * this.vv) / speed;
    }
    let surfDrag = 0;
    for (let i = 0; i < 4; i++) surfDrag += this.surfRr[i] * Math.max(0, loads[i]);
    const rr = (s.rrK || 0.011) * sumN + (this.offRoad ? 0.08 * sumN : 0) + surfDrag + bump * 0.5;
    if (Math.abs(this.vu) > 0.05) Fu -= Math.sign(this.vu) * Math.min(rr, Math.abs(this.vu) * this.m / dt * 0.5);

    // ---- 車体運動（平面） ----
    const ax = Fu / this.m, ay = Fv / this.m;
    this.vu += (ax + this.w * this.vv) * dt;
    this.vv += (ay - this.w * this.vu) * dt;
    this.w += (Tz / this.Iz) * dt;

    // 低速での停止処理
    if (speed < 1.2 && throttle < 0.05 && (brake > 0.05 || speed < 0.25)) {
      const k = Math.exp(-dt * (brake > 0.05 ? 10 : 4));
      this.vu *= k; this.vv *= k; this.w *= k;
      if (brake > 0.05) for (let i = 0; i < 4; i++) om[i] *= k;
    }
    if (speed < 3) this.vv *= Math.exp(-dt * 2); // 低速横すべり抑制

    // ---- ばね上の上下・ピッチ・ロール ----
    // タイヤ力は接地面（重心より cgHeight 下）に働くのでピッチ・ロールモーメントを生む
    const hcg = s.cgHeight;
    // 横断勾配（バンク）：路面に沿った横向きのタイヤ力の上下成分。下り側へ向く力は車を路面へ押しつける（バンクで荷重が増える）
    let Fy = -W + bump + FvT * sV;
    let Mp = -dfF * this.a + dfR * this.b + FuT * hcg;
    let Mr = -FvT * hcg;
    Fy -= dfF + dfR;
    for (let i = 0; i < 4; i++) {
      const wh = this.wheels[i];
      Fy += loads[i];
      Mp += loads[i] * wh.pu;
      Mr -= loads[i] * wh.pv;
    }
    this.vy += (Fy / this.m) * dt;
    this.dth += (Mp / this.Ip) * dt;
    this.dph += (Mr / this.Ir) * dt;
    this.y += this.vy * dt;
    this.th += this.dth * dt;
    this.ph += this.dph * dt;

    this.axF += (ax - this.axF) * Math.min(1, dt / 0.1);
    this.ayF += (ay - this.ayF) * Math.min(1, dt / 0.1);

    const f0 = Math.sin(this.h), f1 = Math.cos(this.h);
    const r0 = -f1, r1 = f0;
    this.x += (this.vu * f0 + this.vv * r0) * dt;
    this.z += (this.vu * f1 + this.vv * r1) * dt;
    this.h -= this.w * dt;

    this.spinF += this.wF * dt;
    this.spinR += this.wR * dt;
    this.updateGroundPose();
  }

  // ワールド速度
  worldVel() {
    const f0 = Math.sin(this.h), f1 = Math.cos(this.h);
    return [this.vu * f0 - this.vv * f1, this.vu * f1 + this.vv * f0];
  }

  setWorldVel(vx, vz) {
    const f0 = Math.sin(this.h), f1 = Math.cos(this.h);
    this.vu = vx * f0 + vz * f1;
    this.vv = -vx * f1 + vz * f0;
  }

  // 衝突インパルス（静止壁）。p: 接触点(world), n: 押し戻し方向(単位), depth: 侵入量
  wallImpulse(px, pz, nx, nz, depth, e = 0.15, mu = 0.35) {
    const rx = px - this.x, rz = pz - this.z;
    let [vx, vz] = this.worldVel();
    const pvx = vx + this.w * -rz, pvz = vz + this.w * rx;
    const vn = pvx * nx + pvz * nz;
    this.x += nx * depth; this.z += nz * depth;
    if (vn >= 0) return 0;
    const rn = rx * nz - rz * nx;
    const j = (-(1 + e) * vn) / (1 / this.m + (rn * rn) / this.Iz);
    vx += (j * nx) / this.m; vz += (j * nz) / this.m;
    this.w += (j * rn) / this.Iz;
    // 摩擦
    const tx = -nz, tz = nx;
    const vt = pvx * tx + pvz * tz;
    const rt = rx * tz - rz * tx;
    let jt = -vt / (1 / this.m + (rt * rt) / this.Iz);
    jt = Math.max(-mu * j, Math.min(mu * j, jt));
    vx += (jt * tx) / this.m; vz += (jt * tz) / this.m;
    this.w += (jt * rt) / this.Iz;
    this.setWorldVel(vx, vz);
    // 車輪も追従
    const R = this.spec.tireRadius;
    for (const i of this.spec.drive !== 'FR' ? [0, 1, 2, 3] : [0, 1]) this.om[i] = this.om[i] * 0.7 + (this.vu / R) * 0.3;
    return j;
  }

  corners(pad = 0) {
    const s = this.spec.car;
    const hl = s.length / 2 + pad, hw = s.width / 2 + pad;
    const f0 = Math.sin(this.h), f1 = Math.cos(this.h);
    const r0 = -f1, r1 = f0;
    const out = [];
    for (const [u, v] of [[hl, -hw], [hl, hw], [-hl, -hw], [-hl, hw], [0, -hw], [0, hw]]) {
      out.push([this.x + f0 * u + r0 * v, this.z + f1 * u + r1 * v]);
    }
    return out;
  }
}

// 車同士の衝突：車体を向きのついた長方形（OBB）として分離軸で判定する。
// 以前の 3円近似は、少しずれた追突でも円の中心どうしを結ぶ向き（＝横向き）に押してしまい、横への押し出しとヨーが大きすぎた。
// 長方形ならバンパーどうしの接触は前後方向に押し、接触点は重なった範囲の中央になる
export function collideCars(A, B) {
  const c = carContact(A, B, 0);
  if (!c) return 0;
  const imp = pairImpulse(A, B, c.px, c.pz, c.nx, c.nz, c.depth);
  if (imp > 0) { A.hitX = B.hitX = c.px; A.hitZ = B.hitZ = c.pz; A.hitNx = c.nx; A.hitNz = c.nz; B.hitNx = -c.nx; B.hitNz = -c.nz; } // 当たった点（火花の演出）
  return imp;
}

// 2台の車体が重なっているか（margin：余裕 m）。リセット直後のすり抜け（ghostT）を、重なりが解けるまで続けるのに使う
export function carsOverlap(A, B, margin = 0.3) {
  return carContact(A, B, margin / 2) != null;
}

function box(c, pad) {
  const s = c.spec.car;
  const f0 = Math.sin(c.h), f1 = Math.cos(c.h);
  return { x: c.x, z: c.z, f: [f0, f1], r: [-f1, f0], hl: s.length / 2 + pad, hw: s.width / 2 + pad };
}
function boxVerts(b) {
  const out = [];
  for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) out.push([b.x + b.f[0] * b.hl * u + b.r[0] * b.hw * v, b.z + b.f[1] * b.hl * u + b.r[1] * b.hw * v]);
  return out;
}
function inBox(b, p, m = 1e-6) {
  const dx = p[0] - b.x, dz = p[1] - b.z;
  return Math.abs(dx * b.f[0] + dz * b.f[1]) <= b.hl + m && Math.abs(dx * b.r[0] + dz * b.r[1]) <= b.hw + m;
}

// 接触：n は B から A へ向く単位ベクトル（A を n の向きに押し戻す）、depth は侵入量、p は接触点。
// 車体は角を丸めた長方形（角の半径 CAR_RC）：内側の長方形どうしの最短距離で判定するので、正面・側面は平らに、角は丸く当たる
// （角が尖った長方形だと、集団の中で角どうしが引っかかって強く回されることが多かった）
const CAR_RC = 0.65;
function segPt(px, pz, ax, az, bx, bz) { // 線分 ab 上で p に最も近い点
  const ux = bx - ax, uz = bz - az, L2 = ux * ux + uz * uz;
  const t = L2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * ux + (pz - az) * uz) / L2)) : 0;
  return [ax + ux * t, az + uz * t];
}
// 立体交差（鈴鹿の上下の道・首都高の上下の車線）：高さが CAR_DY m 以上違う車どうしは当たらない（真下・真上を通る車と平面だけで判定してぶつかっていた）
const CAR_DY = 2;
function carContact(A, B, pad) {
  if (Math.abs((A.y || 0) - (B.y || 0)) > CAR_DY) return null;
  const a = box(A, pad), b = box(B, pad);
  const rc = Math.min(CAR_RC, a.hw * 0.85, b.hw * 0.85);
  const ia = { ...a, hl: a.hl - rc, hw: a.hw - rc }, ib = { ...b, hl: b.hl - rc, hw: b.hw - rc };
  if (!satOverlap(ia, ib)) {
    // 内側の長方形が離れている：最短距離が 2·rc より短ければ接触（最短の組は必ず一方の角ともう一方の辺）
    const va = boxVerts(ia), vb = boxVerts(ib), E = [[0, 1], [1, 3], [3, 2], [2, 0]];
    const pairs = [];
    for (const p of va) for (const [i, j] of E) { const q = segPt(p[0], p[1], vb[i][0], vb[i][1], vb[j][0], vb[j][1]); pairs.push([Math.hypot(p[0] - q[0], p[1] - q[1]), p, q]); }
    for (const p of vb) for (const [i, j] of E) { const q = segPt(p[0], p[1], va[i][0], va[i][1], va[j][0], va[j][1]); pairs.push([Math.hypot(p[0] - q[0], p[1] - q[1]), q, p]); }
    let best = Infinity, pa = null, pb = null;
    for (const [d, x, y] of pairs) if (d < best) { best = d; pa = x; pb = y; }
    if (best >= 2 * rc || best < 1e-6) return null;
    const nx = (pa[0] - pb[0]) / best, nz = (pa[1] - pb[1]) / best;
    // 面どうしが平行に近いときは最短の組が複数ある（バンパーどうしの真後ろからの追突など）：その範囲の中央を接触点に
    let px = 0, pz = 0, k = 0;
    for (const [d, x, y] of pairs) if (d < best + 0.02) { px += x[0] + y[0]; pz += x[1] + y[1]; k += 2; }
    return { px: px / k, pz: pz / k, nx, nz, depth: 2 * rc - best };
  }
  // 深く重なっている（内側の長方形まで重なった）：外形の長方形を分離軸で
  const c = satOverlap(a, b);
  if (!c) return null;
  let px = 0, pz = 0, k = 0;
  for (const p of boxVerts(a)) if (inBox(b, p)) { px += p[0]; pz += p[1]; k++; }
  for (const p of boxVerts(b)) if (inBox(a, p)) { px += p[0]; pz += p[1]; k++; }
  if (k) { px /= k; pz /= k; } else { px = (a.x + b.x) / 2; pz = (a.z + b.z) / 2; } // 角が入っていない十字の重なり
  return { px, pz, nx: c.nx, nz: c.nz, depth: c.depth };
}
// 分離軸：重なっていれば一番浅い軸（B→A の向き）と重なり量
function satOverlap(a, b) {
  const dx = a.x - b.x, dz = a.z - b.z;
  let best = Infinity, nx = 0, nz = 0;
  for (const ax of [a.f, a.r, b.f, b.r]) {
    const ra = a.hl * Math.abs(a.f[0] * ax[0] + a.f[1] * ax[1]) + a.hw * Math.abs(a.r[0] * ax[0] + a.r[1] * ax[1]);
    const rb = b.hl * Math.abs(b.f[0] * ax[0] + b.f[1] * ax[1]) + b.hw * Math.abs(b.r[0] * ax[0] + b.r[1] * ax[1]);
    const d = dx * ax[0] + dz * ax[1];
    const ov = ra + rb - Math.abs(d);
    if (ov <= 0) return null;
    if (ov < best) { best = ov; const sg = d >= 0 ? 1 : -1; nx = ax[0] * sg; nz = ax[1] * sg; }
  }
  return { nx, nz, depth: best };
}

const CAR_MU = 0.2; // 車体どうしの摩擦係数（塗装・樹脂バンパーどうし）

function pairImpulse(A, B, px, pz, nx, nz, depth) {
  const ma = A.m, mb = B.m;
  const tot = ma + mb;
  depth = Math.min(depth, 0.02); // 1ステップで押し戻すのは 2cm まで（深く重なったとき車が瞬間移動して壁や地形に飛びこまないように。残りは速度の力積と次のステップで）
  A.x += nx * depth * (mb / tot); A.z += nz * depth * (mb / tot);
  B.x -= nx * depth * (ma / tot); B.z -= nz * depth * (ma / tot);
  let [ax, az] = A.worldVel();
  let [bx, bz] = B.worldVel();
  const rax = px - A.x, raz = pz - A.z, rbx = px - B.x, rbz = pz - B.z;
  const pa = [ax - A.w * raz, az + A.w * rax];
  const pb = [bx - B.w * rbz, bz + B.w * rbx];
  const vn = (pa[0] - pb[0]) * nx + (pa[1] - pb[1]) * nz;
  if (vn >= 0) return 0;
  const rna = rax * nz - raz * nx, rnb = rbx * nz - rbz * nx;
  const e = 0.2;
  const j = (-(1 + e) * vn) / (1 / ma + 1 / mb + (rna * rna) / A.Iz + (rnb * rnb) / B.Iz);
  ax += (j * nx) / ma; az += (j * nz) / ma; A.w += (j * rna) / A.Iz;
  bx -= (j * nx) / mb; bz -= (j * nz) / mb; B.w -= (j * rnb) / B.Iz;
  // 車体どうしの摩擦（こすれ合う方向の速度差を、法線の力積×CAR_MU までで止める）
  const tx = -nz, tz = nx;
  const qa = [ax - A.w * raz, az + A.w * rax], qb = [bx - B.w * rbz, bz + B.w * rbx];
  const vt = (qa[0] - qb[0]) * tx + (qa[1] - qb[1]) * tz;
  const rta = rax * tz - raz * tx, rtb = rbx * tz - rbz * tx;
  let jt = -vt / (1 / ma + 1 / mb + (rta * rta) / A.Iz + (rtb * rtb) / B.Iz);
  jt = Math.max(-CAR_MU * j, Math.min(CAR_MU * j, jt));
  ax += (jt * tx) / ma; az += (jt * tz) / ma; A.w += (jt * rta) / A.Iz;
  bx -= (jt * tx) / mb; bz -= (jt * tz) / mb; B.w -= (jt * rtb) / B.Iz;
  A.setWorldVel(ax, az); B.setWorldVel(bx, bz);
  return j;
}
