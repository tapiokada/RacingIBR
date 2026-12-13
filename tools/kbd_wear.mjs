// キーボード操作（ハンドルがオン・オフ）でのタイヤの減りを確かめる：お手本の AI のハンドルを、押す・離すだけの入力に置き換えて走らせる。
// usage: MODE=kbd HOLD=0.08 node tools/kbd_wear.mjs IC-09
//  RAMP=5 FALL=2：キーの舵をゆっくり切る[1/s]・戻すのは FALL 倍（ゲームの「なめらか」と同じ）。VS：速いほど遅く。BOOST=0.92：目標速度の倍率。MODE=analog（お手本そのまま）/ kbd（キーのオン・オフ：AI の舵の平均に合うように押す・離す。押した・離した状態は最短 HOLD 秒続く）
import { TESTS } from '../src/data/licenses.js';
import { DemoSim } from '../src/license/engine.js';
import { venue } from './license_cal.mjs';
import { testLayoutKey, fmtMedalValue } from '../src/data/licenses.js';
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
drv.update = (dt, o) => {
  upd(dt, o);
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
