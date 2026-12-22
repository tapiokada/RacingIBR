// 実車の目安（雑誌のスキッドパッドの値からの概算、±0.03G）と、定常円旋回（80km/h・純正）で保てる横G の比較（B15 #29・#43）
// 定常円旋回：tools/latg_probe.mjs と同じ（速度を一定に保ち、ヨーレートが目標になるようハンドルを PI 制御。保てた横G の最大を二分法で探す）。
// 限界特性：限界で先に限界に達していない方の軸の余裕（ピークの力に対して使っていない割合。＋＝前が先に限界で後ろに余裕＝アンダー、−＝オーバー）
// usage: node tools/latg_fit.mjs [CAR,CAR...] [kmh]
//   K=0.16 COMP=1.035：荷重感度の係数・銘柄の μ の戻し（vehicle.js の TIRE_LS）を試す。WRITE=1：src/data/latg.js（ガレージの表示用）を書き出す
//   CHECK=1：目安の範囲 ±0.03G から外れた車があれば終了コード 1（tools/phys_test.mjs から使う）
import fs from 'fs';
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle, TIRE_LS } from '../src/physics/vehicle.js';
import { CARS } from '../src/data/cars.js';

// 目安の範囲 [下, 上]（G）。雑誌の測定（定常円・スキッドパッド）の概算。同じ世代の兄弟車は同じ範囲
export const LATG_TARGET = {
  'AE86-LV': [0.78, 0.80], 'R30-RS': [0.76, 0.80], 'E30-325': [0.76, 0.80],
  'RX7-FC': [0.82, 0.86], '180-SX': [0.82, 0.86], 'Z-32': [0.82, 0.86],
  'SWIFT-S': [0.86, 0.88], 'RS-RS': [0.88, 0.90], 'EK9-CTR': [0.88, 0.90],
  '86-GR': [0.95, 1.00], 'BRZ-ZD': [0.95, 1.00],
  'R32-GTR': [0.85, 0.88], 'R33-GTR': [0.87, 0.90], 'R34-GTR': [0.90, 0.93], 'WRX-IMP': [0.90, 0.93],
  'EVO-IX': [0.93, 0.96], 'M3-E46': [0.90, 0.93], 'CAYMAN-S': [0.95, 0.98], 'R35-GTR': [0.98, 1.00],
  'GT3-997': [1.00, 1.05], 'MEGANE-RS': [0.98, 1.02],
  // 表に無い車は近い車から：スープラ・Z32 の後の 90年代 GT、FD・NSX（ミッドシップ）、S2000、ゴルフ
  '80-Supra': [0.88, 0.91], 'RX7-FD': [0.91, 0.94], 'NSX-NA1': [0.88, 0.91], 'NSX-NA2': [0.91, 0.94],
  'S2K-AP': [0.92, 0.95], 'GOLF-GTI': [0.88, 0.91], 'GOLF-R': [0.89, 0.92],
};
export const LATG_TOL = 0.03;

const dt = 1 / 500;
// 速度感応ステアリングの上限（steerLimit）で前輪が切れ足りずに限界まで届かないことがないよう、測るときだけ基準の角度を広げる
// （以前の latg_probe.mjs は 140km/h ではハンドルの上限で頭打ちになり、アンダーの車ほど低く出て順番がおかしかった）
const probeSpec = (spec) => ({ ...spec, steerRef: (spec.steerRef || spec.peakAngle) * 4 });
function holds(spec, kmh, g, stat = null) {
  const car = new Vehicle(spec, { auto: true });
  const v0 = kmh / 3.6, wT = (g * 9.81) / v0;
  car.place(0, 0, 0, v0); let I = 0, t = 0, ayS = 0, n = 0, wS = 0, sF = 0, sR = 0, bS = 0;
  while (t < 7) {
    const e = wT - car.w; I += e * dt; const st = Math.max(-1, Math.min(1, 1.5 * e + 2.5 * I));
    const ev = v0 - car.vu; car.input = { throttle: Math.max(0, Math.min(1, 0.3 + ev * 0.8)), brake: 0, steer: st }; car.step(dt); t += dt;
    if (t > 5) {
      ayS += Math.abs(car.w * car.speed) / 9.81; wS += car.w; n++;
      const ws = car.wheelSy; sF += (Math.abs(ws[0]) * car.wheelLoads[0] + Math.abs(ws[1]) * car.wheelLoads[1]) / Math.max(1, car.wheelLoads[0] + car.wheelLoads[1]);
      sR += (Math.abs(ws[2]) * car.wheelLoads[2] + Math.abs(ws[3]) * car.wheelLoads[3]) / Math.max(1, car.wheelLoads[2] + car.wheelLoads[3]);
      bS += Math.atan2(car.vv, car.vu) * 57.3;
    }
  }
  const w = wS / n;
  if (stat) Object.assign(stat, { sF: sF / n, sR: sR / n, beta: bS / n, w, wT, roll: Math.abs(car.ph - car.gr) * 57.3 });
  return Math.abs(w - wT) < 0.03 * wT && Math.abs(car.speed - v0) < 1.5 ? ayS / n : 0;
}
// 保てる横G の最大と、そのときの前後のすべり（限界特性）
export function latLimit(spec0, kmh = 80) {
  const spec = probeSpec(spec0);
  let lo = 0.5, hi = 2.6, best = 0, st = null;
  for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2, s = {}, a = holds(spec, kmh, m, s); if (a > 0) { lo = m; best = a; st = s; } else hi = m; }
  // 限界を 4% 越えたときに、前が逃げる（ヨーが足りない＝アンダー）か、後ろが出る（車体スリップ角が外へ＝オーバー）か
  const over = {}; holds(spec, kmh, lo * 1.04, over);
  // 限界特性：先に限界に達していない方の軸が、ピークの力の何割を使っているか（タイヤの曲線 sin(C·atan(B·s))）。
  // 後ろに余裕がある（後ろの使っている割合が小さい）ほどアンダー。後ろが先に限界ならオーバー（負）
  const B = spec.tireB || 2.08, C = spec.tireC || 1.4, use = (x) => Math.sin(C * Math.atan(B * Math.min(1, x)));
  const bal = !st ? 0 : st.sF >= st.sR ? 1 - use(st.sR) : -(1 - use(st.sF));
  return { g: best, bal, sF: st?.sF || 0, sR: st?.sR || 0, beta: st?.beta || 0, roll: st?.roll || 0, overW: over.w / over.wT, overBeta: over.beta };
}
// 限界特性の言葉（ガレージの表示。physics/spec.js の BAL_WORD と同じ区切り）：後ろ（オーバーなら前）の余裕
export const balanceWord = (bal) => (bal > 0.19 ? '強アンダー' : bal > 0.14 ? 'アンダー' : bal > 0.08 ? '弱アンダー' : bal > -0.03 ? 'ニュートラル' : bal > -0.1 ? '弱オーバー' : 'オーバー');

if (import.meta.url === `file://${process.argv[1]}`) {
  if (process.env.K) TIRE_LS.k = +process.env.K;
  if (process.env.COMP) TIRE_LS.comp = +process.env.COMP;
  const ids = process.argv[2] && process.argv[2] !== 'all' ? process.argv[2].split(',') : Object.keys(CARS);
  const kmh = +(process.argv[3] || 80);
  let bad = 0, sq = 0, outBand = 0; const out = {};
  for (const id of ids) {
    const eq = stockEquip(id);
    for (const kv of (process.env.PARTS || '').split(',').filter(Boolean)) { const [k, v] = kv.split('='); eq[k] = v === 'null' ? null : v; } // PARTS='tire=tire_street'（純正に上書き）
    const spec = buildSpec(id, eq);
    const r = latLimit(spec, kmh), T = LATG_TARGET[id];
    const mid = T ? (T[0] + T[1]) / 2 : null, ok = !T || (r.g >= T[0] - LATG_TOL && r.g <= T[1] + LATG_TOL);
    if (!ok) bad++;
    const inBand = !T || (+r.g.toFixed(3) >= T[0] && +r.g.toFixed(3) <= T[1]); if (!inBand) outBand++; // 目安の範囲そのもの（許容 ±0.03G を含まない。小数3桁で比べる）
    if (T) sq += (r.g < T[0] ? T[0] - r.g : r.g > T[1] ? r.g - T[1] : 0) ** 2;
    out[id] = { g: +r.g.toFixed(3), bal: +r.bal.toFixed(2) };
    console.log(`${id.padEnd(10)} ${String(eq.tire).padEnd(13)} ${r.g.toFixed(3)}G 目安 ${T ? T.join('〜') : '-'}${ok ? (inBand ? '' : ' △') : ' ×'}  前${r.sF.toFixed(2)} 後${r.sR.toFixed(2)} 余裕${(r.bal * 100).toFixed(0)}% ${balanceWord(r.bal)}  β${r.beta.toFixed(1)}° ロール${r.roll.toFixed(1)}°  +4%: ヨー${(r.overW * 100).toFixed(0)}% β${r.overBeta.toFixed(1)}°`);
  }
  console.log(`範囲外 ${bad} 台（±${LATG_TOL}G）  目安の範囲から外れた車 ${outBand} 台  範囲からの二乗和 ${sq.toFixed(4)}  k=${TIRE_LS.k} comp=${TIRE_LS.comp}`);
  if (process.env.WRITE && kmh === 80 && ids.length === Object.keys(CARS).length) {
    fs.writeFileSync('src/data/latg.js', `// 自動生成（tools/latg_fit.mjs WRITE=1）：純正の定常円旋回（80km/h）の横G[G]と限界特性（前後のすべりの差。＋＝アンダー）。ガレージの「限界特性」の表示用\nexport const STOCK_LATG = ${JSON.stringify(out)};\n`);
    console.log('wrote src/data/latg.js');
  }
  if (process.env.CHECK && bad) process.exit(1);
}
