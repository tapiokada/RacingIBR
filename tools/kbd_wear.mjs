// キーボード操作（ハンドルがオン・オフ）でのタイヤの減りを確かめる：お手本の AI のハンドルを、押す・離すだけの入力に置き換えて走らせる。
// usage: MODE=kbd HOLD=0.08 node tools/kbd_wear.mjs IC-09   （MODE=pad NOISE=0.03：ゲームパッド）
//  RAMP=5 FALL=2：キーの舵をゆっくり切る[1/s]・戻すのは FALL 倍（ゲームの「なめらか」と同じ）。VS：速いほど遅く。BOOST=0.92：目標速度の倍率。MODE=analog（お手本そのまま）/ kbd（キーのオン・オフ：AI の舵の平均に合うように押す・離す。押した・離した状態は最短 HOLD 秒続く）
import { TESTS } from '../src/data/licenses.js';
import { DemoSim } from '../src/license/engine.js';
import { venue } from './license_cal.mjs';
import { testLayoutKey, fmtMedalValue } from '../src/data/licenses.js';
import { padSteerValue, padPedalValue, DEFAULT_SETTINGS } from '../src/input.js';
const id = process.argv[2] || 'IC-09', mode = process.env.MODE || 'kbd', HOLD = +(process.env.HOLD || 0.08);
const test = TESTS.find((t) => t.id === id);
const { path, g } = venue(testLayoutKey(test));
const sim = new DemoSim(test, path, g, { skill: test.demoSkill ?? 0.97 });
const car = sim.car, drv = sim.drv, upd = drv.update.bind(drv);
if (process.env.TMODE) car.tireMode = process.env.TMODE; // タイヤマネジメント easy/normal/hard
if (process.env.BOOST) drv.boost = +process.env.BOOST; // 目標速度の倍率（人が走る速さに近づける）
const RAMP = +(process.env.RAMP || 0); // キーの舵を RAMP[1/s] でゆっくり増やす・戻す（0 でそのまま）
const FALL = +(process.env.FALL || 1), VS = +(process.env.VS || 0); // FALL：戻す速さ＝切る速さ×FALL
let sm = 0, acc = 0, out = 0, held = 0, n = 0, on = 0;
// MODE=pad：ゲームパッド（A2b）。お手本の舵・ペダルを、スティック（8bit 相当に丸め、NOISE の揺れ）とトリガーの値に直し、
// ゲームと同じ padSteerValue / padPedalValue（デッドゾーン・感度）を通す。DZ・CURVE で設定を変えられる
const DZ = +(process.env.DZ ?? DEFAULT_SETTINGS.padDeadzone), CURVE = +(process.env.CURVE ?? DEFAULT_SETTINGS.padSteerCurve), NOISE = +(process.env.NOISE || 0);
const dz = DZ * 0.025, q = (v, n) => Math.round(v * n) / n;
let seed = 1; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const stickOf = (v) => (Math.abs(v) < 1e-4 ? 0 : Math.sign(v) * Math.min(1, dz + (1 - dz - 0.02) * Math.min(1, Math.abs(v)) ** (1 / CURVE)));
drv.update = (dt, o) => {
  upd(dt, o);
  if (mode === 'pad') {
    const I = car.input;
    I.steer = padSteerValue(Math.max(-1, Math.min(1, q(stickOf(Math.max(-1, Math.min(1, I.steer))) + NOISE * rnd(), 127))), DZ, CURVE);
    I.throttle = padPedalValue(q(I.throttle > 0.001 ? 0.04 + 0.93 * I.throttle : 0, 255));
    I.brake = padPedalValue(q(I.brake > 0.001 ? 0.04 + 0.93 * I.brake : 0, 255));
    n++; return;
  }
  if (mode !== 'kbd') return;
  const s = Math.max(-1, Math.min(1, car.input.steer));
  held += dt;
  acc += (s - (RAMP > 0 ? sm : out)) * dt; // 出した舵の平均が AI の舵に合うように（シグマ・デルタ）
  if (held >= HOLD) {
    const nx = acc > HOLD * 0.5 ? 1 : acc < -HOLD * 0.5 ? -1 : 0;
    if (nx !== out) { out = nx; held = 0; }
  }
  const kmh = car.speed * 3.6, rr = VS ? Math.max(VS, RAMP - kmh / 40) : RAMP; // VS：速いほど遅く（下限 VS）
  const up = Math.abs(out) > Math.abs(sm) && Math.sign(out) !== -Math.sign(sm), r = up ? rr : rr * FALL;
  sm = RAMP > 0 ? sm + Math.max(-r * dt, Math.min(r * dt, out - sm)) : out;
  car.input.steer = sm; n++; if (out) on++;
};
const r = sim.runToEnd().result;
console.log(id, mode, mode === 'kbd' ? `HOLD ${HOLD}s 押している割合 ${(on / n * 100).toFixed(0)}%` : '', r.pass ? 'PASS' : 'FAIL', fmtMedalValue(test, r.value), r.reasons.join(' / '), 'タイヤ残り', car.rt ? car.rt.life.map((x) => (x * 100).toFixed(0) + '%').join(' ') : '-', JSON.stringify(r.detail || {}).slice(0, 200));
