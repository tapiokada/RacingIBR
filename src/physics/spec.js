// 車両 + 装着パーツ → 物理パラメータ
import { CARS } from '../data/cars.js';
import { PART_BY_ID, partFits } from '../data/parts.js';
import { applyChassis } from './setup.js';
import { SUS_TYPE, SUS_TYPE_NAME } from '../data/cars.js';
import { STOCK_LATG } from '../data/latg.js';

const lerpTable = (tbl, x) => {
  if (x <= tbl[0][0]) return tbl[0][1];
  for (let i = 1; i < tbl.length; i++) {
    if (x <= tbl[i][0]) {
      const [x0, y0] = tbl[i - 1];
      const [x1, y1] = tbl[i];
      return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
    }
  }
  return tbl[tbl.length - 1][1];
};

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// トルク表（最後の点より上は最後の区間の傾きで減らす。レブリミットを上げたときの頭打ち）
const torqueAt = (tbl, rpm) => {
  const n = tbl.length, [x1, y1] = tbl[n - 1];
  if (rpm <= x1) return lerpTable(tbl, rpm);
  const [x0, y0] = tbl[n - 2];
  const slope = Math.min(-0.02, (y1 - y0) / (x1 - x0)); // N·m/rpm
  return Math.max(y1 * 0.3, y1 + slope * (rpm - x1));
};

const clampN = (v, a, b, d) => (typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : d);

// 空燃比（全開時）による出力：NAは12.8、過給は冷却のため濃いめの12.0付近が最大。過給で薄いとノッキング（点火リタード）で大きく落ちる
const AFR_STOCK = 12.5;
const afrPower = (a, turbo) => {
  const best = turbo ? 12.0 : 12.8;
  return 1 - 0.015 * (a - best) ** 2 - (turbo && a > best ? 0.03 * (a - best) ** 2 : 0);
};

// 過給前提エンジン：そのエンジンを純正で積む車に純正ターボ（過給機）が付いている
const TURBO_READY = new Set(Object.values(CARS).filter((c) => c.stock.turbo).map((c) => c.stock.engine));
export const turboReady = (engId) => TURBO_READY.has(engId);
export const KNOCK_NA = 0.5; // NAエンジン（高圧縮）のノッキング限界 [bar]
const KNOCK_SLOPE = 0.15; // 限界を超えた過給圧のうち、点火を遅らせても効く割合

// ECU とエンジンチューンからエンジンの補正値を求める
// stretch：トルクカーブ・レブを高回転へ伸ばす倍率、rev：リミッターを上げる幅、mul：全域トルク倍率、boostMul：過給圧倍率、afr：全開時の空燃比
export function ecuParams(ecu, et, tb, setup, pis = null, ready = false) {
  const eff = et ? (ecu ? ecu.tuneEff : 0.5) : 0; // ECU で燃調・点火・リミッターを合わせないと効果は半分
  const S = setup || {};
  const custom = !!ecu?.custom;
  const afr = custom ? clampN(S.ecuAfr, 11, 14, AFR_STOCK) : AFR_STOCK;
  const boostMul = tb && ecu ? (custom ? clampN(S.ecuBoost, 70, pis?.boostMax || 130, 125) / 100 : ecu.boostMul) : 1;
  return {
    eff,
    lowLoss: (et?.lowLoss || 0) * eff,
    stretch: 1 + (et?.stretch || 0) * eff,
    rev: ecu ? (custom ? Math.round(clampN(S.ecuRev, 0, ecu.rev, 400) / 100) * 100 : ecu.rev) : 0,
    mul: Math.pow(et?.gain || 1, eff) * ((ready ? pis?.gainT : null) ?? pis?.gain ?? 1) * (ecu?.naMul || 1) * afrPower(afr, !!tb) / afrPower(AFR_STOCK, !!tb),
    boostMul, afr,
  };
}

// タイヤの曲線（vehicle.js の tireCurve：sin(C·atan(B·s))、s＝すべり÷ピークのすべり）：s=1 でピーク、滑りきったときにピークの slide 倍になる B・C
// （C＝2−2·asin(slide)/π、B＝tan(π/2C)。slide 0.809 で C 1.4・B 2.077。以前の共通の値 B 2.08・C 1.4 とほぼ同じ）
export function tireShape(slide) {
  const C = 2 - (2 * Math.asin(Math.max(0.6, Math.min(0.95, slide)))) / Math.PI;
  return { tireB: Math.tan(Math.PI / (2 * C)), tireC: C };
}
// slide を持たない銘柄（ストリートスポーツタイヤ）は以前の共通の曲線のまま（ピークの約 81%）
const LEGACY_TIRE = { tireB: 2.08, tireC: 1.4 };
// 荷重感度の基準荷重：タイヤ幅 225mm あたり 3300N（約 1350kg の車の1輪。racetire.js の FZ_REF と同じ）。幅に比例
export const FZ_N = 3300;
export const AX_WIDTH_EXP = 0.18; // 純正のタイヤ幅による接地面の倍率（幅/225mm の何乗か。B15 #43）
// ブレーキの熱容量 [J/°C]：86-GR の純正で 4.4kJ/°C。純正のブレーキの容量（車種の brakeTorque）の 1.5 乗に比例
// （大きなブレーキの車はローターの径も厚みも大きい。車重に比例させると、重くて速い車（R35）が1周の途中でフェードしてコースの外へ出ていた）。
// 1点の温度はパッドが当たる面の温度の代わりなので、ローターの重さ全体より小さい（2 倍では純正のブレーキでも 160→50km/h のフルブレーキの
// くり返しでほとんどフェードしなかった。tools/brakefade_test.mjs）
export const BRAKE_HEAT_CAP = 4445, BRAKE_HEAT_REF = 4200; // 86-GR（brakeTorque 4200・車重 1270kg）で以前の 車重×3.5 と同じ

// equipped: { cat: partId | null }
export function buildSpec(carId, equipped, setup = null) {
  const car = CARS[carId];
  const get = (cat) => (equipped[cat] ? PART_BY_ID[equipped[cat]] : null);
  const eng = get('engine') || PART_BY_ID[car.stock.engine];
  const bore = get('boreup');
  const muf = get('muffler') || PART_BY_ID.muf_stock;
  const ic = get('intercooler');
  const tb = get('turbo');
  const tire = get('tire') || PART_BY_ID[car.stock.tire] || PART_BY_ID.tire_street;
  const wheel = get('wheel') || PART_BY_ID.wh_stock;
  const tw = get('tirewidth') || PART_BY_ID.tw_stock;
  const sus = get('suspension') || PART_BY_ID.sus_stock;
  const brk = get('brake') || PART_BY_ID.brk_stock;
  const tm = get('transmission') || PART_BY_ID.tm_stock;
  const aero = get('aero');
  const lw = get('lightweight');
  const et = get('engtune');
  const ecu = get('ecu');
  const pis0 = get('piston');
  const pis = partFits(pis0, eng.id) ? pis0 : null; // エンジンに合わないピストン・ローターは効かない

  // 重量は純正装着パーツとの差分
  let partsWeight = 0;
  for (const p of [eng, bore, et, pis, ecu, muf, ic, tb, tire, sus, brk, tm, aero]) if (p) partsWeight += p.weight || 0; // ホイール・タイヤ幅は下で計算
  for (const id of Object.values(car.stock)) if (id) partsWeight -= PART_BY_ID[id].weight || 0;

  // エンジンチューン・ECU
  const E = ecuParams(ecu, et, tb, setup, pis, turboReady(eng.id));
  // ノッキング限界：NAエンジンは圧縮比が高く 0.5bar を超える過給はほとんど効かない（点火リタード）
  const knock = pis ? (turboReady(eng.id) ? (pis.knockT ?? Infinity) : pis.knockNA) : (turboReady(eng.id) ? Infinity : KNOCK_NA);
  const redline = Math.round((eng.redline * E.stretch + E.rev + (bore?.redlineDelta || 0)) / 50) * 50;
  const limiter = Math.round((eng.limiter * E.stretch + E.rev + (bore?.redlineDelta || 0)) / 50) * 50;
  const icEff = tb ? (ic ? ic.eff : 0.7) : 0;

  const top = car.gears[car.gears.length - 1];
  const gears = car.gears.map((g) => top * Math.pow(g / top, tm.close));
  const final = car.final * tm.final;

  // ホイール・タイヤ幅：4輪分の重量差
  const W0 = car.tireW || 215, Wn = W0 + tw.dw;
  const wheelMass = 4 * (wheel.wmass + tw.dw * 0.062);
  partsWeight += wheelMass;
  const mass = car.mass * (1 - (lw?.massCut || 0)) + partsWeight; // 軽量化は車体（車種の車重）を減らす
  // グリップ：接地面積（幅）に対して頭打ちで増える。扁平化で横剛性↑
  // 幅による荷重感度の差（同じ荷重でも幅の広いタイヤは荷重の割合が小さい）は vehicle.js で fzN（タイヤ幅に比例する基準荷重）から計算するので、
  // ここでは残りの接地面の分だけ（以前は荷重感度の分も含めて 0.25 乗。B15 で 0.18 乗）
  const widthGrip = Math.pow(Wn / W0, 0.18);
  // 軸ごとのタイヤ幅（B15 #43。GT3 235/305 など前後で幅の違う車）：軸ごとの基準荷重（荷重感度）と、接地面の倍率（純正の幅の 0.18 乗、225mm で 1）。
  // 以前は接地面の倍率が純正に対する比だけで、純正の幅の違い（AE86 185mm と R35 255/285mm）はグリップに出ていなかった。
  // 幅のパーツ（tw）は前後に同じ幅を足し、その分は widthGrip（spec.mu）に入る
  const WF = (car.tireWF || W0) + tw.dw, WR = (car.tireWR || W0) + tw.dw;
  const axGrip = (w) => Math.pow(w / 225, AX_WIDTH_EXP);
  const inchGrip = 1 + 0.015 * wheel.inch - 0.0025 * wheel.inch * (wheel.inch - 1);
  const stiff = 1 / (1 + 0.07 * wheel.inch + 0.25 * (Wn / W0 - 1)); // ピークに達するスリップ角・スリップ率が小さく＝応答が鋭く
  const frontWeight = car.frontWeight + (eng.weight - (PART_BY_ID[car.stock.engine].weight || 0)) * 0.0006;

  const spec = {
    car, carId, equipped: { ...equipped },
    engine: eng, turbo: tb, tire, sus, brakePart: brk, trans: tm, aero, muffler: muf,
    mass,
    frontWeight: Math.min(0.66, Math.max(0.36, frontWeight)), // 下限はリアエンジン（GT3-997）まで
    cgHeight: car.cgHeight - sus.cgDrop,
    wheelbase: car.wheelbase, trackF: car.trackF, trackR: car.trackR,
    tireRadius: car.tireRadius,
    drive: car.drive, awdFront: car.awdFront || 0,
    gears, reverse: car.reverse, final, shiftTime: tm.shift,
    // エンジン回転系の慣性（クランク＋フライホイール＋クラッチ）。実機相当に補正
    idle: eng.idle, redline, limiter, engineInertia: eng.inertia * 0.75 * (et ? et.inertia : 1) * (pis?.inertia || 1),
    cylinders: eng.cylinders,
    loud: muf.loud,
    mu: tire.mu * sus.grip * widthGrip * inchGrip, ...(tire.slide != null ? tireShape(tire.slide) : LEGACY_TIRE), fzN: FZ_N * (Wn / 225), fzNF: FZ_N * (WF / 225), fzNR: FZ_N * (WR / 225), muAxF: axGrip(car.tireWF || W0), muAxR: axGrip(car.tireWR || W0), tireWF: WF, tireWR: WR,
    camLossF: SUS_TYPE[car.susF] ?? 0.35, camLossR: SUS_TYPE[car.susR] ?? 0.35, muX: tire.muX || 1.12, peakAngle: tire.peakAngle * stiff, peakRatio: tire.peakRatio, steerRef: tire.peakAngle, // steerRef: 速度感応ステアの基準（タイヤ銘柄で決まり、扁平化では変えない）
    // fzN：荷重感度の基準荷重[N]（タイヤ幅 225mm で 3300N。vehicle.js）、tireB・tireC：タイヤの曲線（銘柄の slide から）
    wheelPart: wheel, widthPart: tw, tireW: Wn, rimIn: (car.rimIn || 17) + wheel.inch, wheelMass,
    wheelInertiaK: wheel.inertia * (1 + 0.004 * tw.dw), // 回転慣性の倍率
    rrK: 0.011 * (1 + 0.004 * tw.dw + 0.03 * wheel.inch), // 転がり抵抗係数（幅広・扁平で増） // muX: 縦（駆動・制動）の摩擦係数は横の約1.12倍（摩擦楕円）
    loadTau: sus.tau, rollFront: car.rollFront + sus.rollFront,
    length: car.length, width: car.width, height: car.height,
    brakeTorque: car.brakeTorque * brk.torque, brakeBias: car.brakeBias,
    // ブレーキの温度（vehicle.js の brakeT）：熱容量[J/°C]（純正のブレーキの容量に比例＝車に合わせたローターの大きさ）、冷え方、パッドの特性
    brakeHeat: { cap: BRAKE_HEAT_CAP * Math.pow(car.brakeTorque / BRAKE_HEAT_REF, 1.5) * (brk.cap || 1), cool: brk.cool || 1, pad: brk.pad || PART_BY_ID.brk_stock.pad },
    cd: car.cd + (aero?.cd || 0), area: car.area + 0.0012 * tw.dw, // 幅広タイヤで前面投影面積わずかに増
    // ボディの揚力（＋）とエアロパーツのダウンフォースの合計（ダウンフォース＝＋）
    clF: (aero?.clF || 0) - (car.liftF || 0), clR: (aero?.clR || 0) - (car.liftR || 0),
    center: car.center ? { ...car.center } : null,
    steerLock: car.steerLock,
    boostMax: tb ? tb.boost * E.boostMul : 0, turboLag: tb ? tb.lag : 0,
    icEff,
    _bore: bore ? bore.torqueMul : 1,
    ecuPart: ecu, engTune: et, piston: pis, knockLimit: knock, turboReady: turboReady(eng.id), ecu: E, afrFuel: 12.5 / E.afr,
    _mufLow: muf.low, _mufHigh: muf.high,
  };
  applyChassis(spec, setup);
  spec.setup = setup ? { ...setup } : null;
  spec.boostTarget = (rpm) => {
    if (!tb) return 0;
    let b = tb.boost * E.boostMul * smooth(tb.spool[0], tb.spool[1], rpm);
    if (rpm > tb.fade[0]) b *= Math.max(0.3, 1 - (tb.fade[1] * (rpm - tb.fade[0])) / 2000);
    return b;
  };
  // NA相当トルク（マフラー・ボアアップ込み）
  spec.naTorque = (rpm) => {
    // ハイカムなどで高回転側へ引き伸ばしたカーブ（stretch 倍の回転で同じトルク）。表の最後より上は最後の傾きで落ちる
    const base = torqueAt(eng.torque, rpm / E.stretch) * spec._bore * E.mul;
    const hi = smooth(redline * 0.45, redline * 0.75, rpm);
    const low = 1 - E.lowLoss * (1 - smooth(redline * 0.3, redline * 0.6, rpm)); // ハイカムで低回転が細くなる
    return base * low * (spec._mufLow * (1 - hi) + spec._mufHigh * hi);
  };
  spec.effBoost = (b) => (b <= knock ? b : knock + (b - knock) * KNOCK_SLOPE);
  spec.fullTorque = (rpm, boost) => spec.naTorque(rpm) * (1 + spec.effBoost(boost) * icEff);
  return refreshSpecStats(spec);
}

// 定常状態の最大トルク/出力・パワーウェイトレシオ・戦闘力（表示用）。諸元を後から書き換えたとき（カルマのチューン）も呼ぶ
export function refreshSpecStats(spec) {
  const redline = spec.redline, mass = spec.mass;
  let maxT = 0, maxTrpm = 0, maxP = 0, maxPrpm = 0;
  for (let rpm = 1000; rpm <= redline; rpm += 50) {
    const t = spec.fullTorque(rpm, spec.boostTarget(rpm));
    const p = (t * rpm * 2 * Math.PI) / 60 / 1000; // kW
    if (t > maxT) { maxT = t; maxTrpm = rpm; }
    if (p > maxP) { maxP = p; maxPrpm = rpm; }
  }
  spec.maxTorque = maxT; spec.maxTorqueRpm = maxTrpm;
  spec.maxPowerKW = maxP; spec.maxPowerPS = maxP * 1.3596; spec.maxPowerRpm = maxPrpm;
  spec.pwr = mass / spec.maxPowerPS;
  spec.rating = ratingOf(spec);
  return spec;
}

// 戦闘力（簡易指標）
// 車高調の効き：物理では車高・キャンバーから横G が伸びる（spec.mu には sus.grip の 0〜1% しか入らない）。
// 測った横G の伸び（parts.js の latG）を、タイヤの μ に直して足す。タイヤを替えたときは μ +1% で横G 約 +0.81%（tools/latg_fit.mjs の測り方・28車種の中央値。
// B15 #43 の前は 0.89：荷重感度を強くした分、μ を上げても旋回の外輪で少し頭打ちになる）
const LAT_PER_MU = 0.81;
export function ratingOf(s) {
  const power = s.maxPowerPS / (s.mass / 1000); // PS/t
  const susK = (1 + (s.sus.latG || 0) / LAT_PER_MU) / (s.sus.grip || 1); // sus.grip は s.mu に入っているので、その分を除いた残り
  // 純正のタイヤ幅による接地面の倍率（B15 #43。軸ごと：前後の重さの割合で平均）
  const axK = (s.muAxF || 1) * s.frontWeight + (s.muAxR || 1) * (1 - s.frontWeight);
  const grip = s.mu * axK * susK * (1 + (s.clF + s.clR) * 0.15);
  const brake = Math.min(1.3, s.brakeTorque / (s.mass * 3.4));
  return Math.round(power * 2.2 + grip * 220 + brake * 60 + (s.trans.close < 1 || s.trans.id === 'tm_full' ? 15 : 0) + (s.sus.custom ? 6 : 0));
}

export function stockEquip(carId) {
  return { ...CARS[carId].stock };
}

// 例 225/40R18（外径は純正のまま、扁平率をリム径から逆算して5刻み）。前後で幅の違う車は「前 / 後」（例 235/35R19 / 305/30R19）
export function tireSize(spec) {
  const d = spec.tireRadius * 2000, rim = spec.rimIn * 25.4;
  const one = (w) => `${w}/${Math.round((((d - rim) / 2) / w) * 20) * 5}R${spec.rimIn}`;
  const wF = spec.tireWF ?? spec.tireW, wR = spec.tireWR ?? spec.tireW;
  return wF === wR ? one(wF) : `${one(wF)} / ${one(wR)}`;
}

// 限界特性（B15 #29。ガレージ・ショップの諸元の表示）：純正の定常円旋回（80km/h）の横G と、限界でアンダーかオーバーか（data/latg.js。tools/latg_fit.mjs WRITE=1）と足回りの形式
const BAL_WORD = (b) => (b > 0.19 ? '強アンダー' : b > 0.14 ? 'アンダー' : b > 0.08 ? '弱アンダー' : b > -0.03 ? 'ニュートラル' : b > -0.1 ? '弱オーバー' : 'オーバー');
export function limitText(carId) {
  const r = STOCK_LATG[carId], car = CARS[carId];
  if (!r || !car) return '—';
  return `横G ${r.g.toFixed(2)}G・${BAL_WORD(r.bal)}`;
}
export const suspText = (carId) => { const c = CARS[carId]; return c?.susF ? `${SUS_TYPE_NAME[c.susF]}／${SUS_TYPE_NAME[c.susR]}` : '—'; };

