// 耐久の AI のピット戦略（aipit.js の pitPlan）と ARCADE の積み込み・解放（data/arcade.js）の計算を確かめる（速い。npm test に入れる）
// usage: node tools/pitplan_test.mjs
import { pitPlan, wearAhead, STRETCH_FLOOR, SAVE_WEAR } from '../src/modes/aipit.js';
import { fuelLoad, fuelPerLapEst, cupUnlocked, unlockedLiveries, arcadeBoost, BOOST_MAX, FUEL_KM, condText } from '../src/data/arcade.js';
import { buildSpec } from '../src/physics/spec.js';
import { CARS } from '../src/data/cars.js';
let bad = 0;
const ok = (c, msg) => { if (!c) { bad++; console.log('NG', msg); } };
const base = { tank: 50, perLap: 1.5, wear: true, n: 8, k: 0 };
// 燃料：足りない・次の次の入口までもたない → 給油（ゴールまで＋半周分）
let p = pitPlan({ ...base, liters: 3.5, lapsLeft: 10, life: 0.9, wearLap: 0.01, pos: 4 });
ok(p.pit && !p.tires && p.liters > 10 * 1.5 * 1.04 - 3.5, `給油 ${JSON.stringify(p)}`);
// 燃料：足りているなら入らない
p = pitPlan({ ...base, liters: 30, lapsLeft: 10, life: 0.9, wearLap: 0.01, pos: 4 });
ok(!p.pit && !p.save, `足りている ${JSON.stringify(p)}`);
// 燃費走行：少しだけ足りない（下位ほど大きな不足まで賭ける）
p = pitPlan({ ...base, liters: 15, lapsLeft: 10, life: 0.9, wearLap: 0.005, pos: 8 });
ok(!p.pit && p.save, `下位は燃費走行 ${JSON.stringify(p)}`);
p = pitPlan({ ...base, liters: 15, lapsLeft: 10, life: 0.9, wearLap: 0.005, pos: 1 });
ok(!p.pit && !p.save, `トップは燃費走行で引っ張らない ${JSON.stringify(p)}`);
// タイヤ：ゴールまでもたず、2周で限度 → 交換（燃料が足りていれば給油なし）
p = pitPlan({ ...base, liters: 40, lapsLeft: 15, life: 0.37, wearLap: 0.025, pos: 4 });
ok(p.pit && p.tires && p.liters === 0, `タイヤだけ ${JSON.stringify(p)}`);
// タイヤ：残り3周以下なら替えない
p = pitPlan({ ...base, liters: 40, lapsLeft: 3, life: 0.32, wearLap: 0.03, pos: 4 });
ok(!p.pit, `残り少ないので替えない ${JSON.stringify(p)}`);
// 給油と同時に、新品がゴールまでもつなら替える（ピット1回）
p = pitPlan({ ...base, liters: 3, lapsLeft: 20, life: 0.6, wearLap: 0.025, pos: 4 });
ok(p.pit && p.tires, `給油と一緒にタイヤ ${JSON.stringify(p)}`);
// 上位は早めに替える（同じ減りで、トップは入るが最後尾はまだ）
const a = pitPlan({ ...base, liters: 40, lapsLeft: 15, life: 0.38, wearLap: 0.02, pos: 1 }), b = pitPlan({ ...base, liters: 40, lapsLeft: 15, life: 0.38, wearLap: 0.02, pos: 8 });
ok(a.pit && !b.pit, `順位で替える時期 ${JSON.stringify(a)} ${JSON.stringify(b)}`);
// 燃料を計算しない車（ARCADE の燃料 OFF）はタイヤだけ
p = pitPlan({ ...base, liters: 1e9, tank: 1e9, perLap: 0, lapsLeft: 10, life: 0.35, wearLap: 0.03, pos: 4 });
ok(p.pit && p.tires && p.liters === 0, `燃料なし ${JSON.stringify(p)}`);
// 減りの見込み：30% より上はまっすぐ、30% を切ると速く減る
ok(Math.abs(wearAhead(0.9, 0.1, 3) - 0.6) < 1e-9 && wearAhead(0.4, 0.1, 3) < 0.4 - 0.3 && wearAhead(0.5, 0.1, 2.5) < 0.5 - 0.25 + 1e-9, `見込み ${wearAhead(0.4, 0.1, 3)}`);
// 引っ張り：見込みでゴールまで 18% 以上残る → 入らない。まっすぐの見込みでは 18% 残るが、30% を切ってからの減りで割る → 入る（限度を割らない）
p = pitPlan({ ...base, liters: 40, lapsLeft: 4, life: 0.6, wearLap: 0.09, pos: 1, type: 'stretch' });
ok(!p.pit, `引っ張り：もつなら入らない ${JSON.stringify(p)}`);
p = pitPlan({ ...base, liters: 40, lapsLeft: 4.5, life: 0.58, wearLap: 0.088, pos: 1, type: 'stretch' });
ok(0.58 - 0.088 * 4.5 >= STRETCH_FLOOR && wearAhead(0.58, 0.088, 4.5) < STRETCH_FLOOR, '引っ張り：試す場面');
for (let life = 0.58, lap = 0; lap < 4; lap++, life -= 0.088) { p = pitPlan({ ...base, liters: 40, lapsLeft: 4.5 - lap, life, wearLap: 0.088, pos: 1, type: 'stretch' }); if (p.pit) break; }
ok(p.pit && p.tires, `引っ張り：もたないなら替える ${JSON.stringify(p)}`);
// 温存：労われば（減り SAVE_WEAR 倍）タイヤを替えずに走りきれる → 入らずに労わる。労わっても無理 → 普通へ切り替え（giveUp）
p = pitPlan({ ...base, liters: 40, lapsLeft: 9, life: 0.9, wearLap: 0.08, pos: 8, type: 'save' });
ok(!p.pit && p.save && !p.giveUp && wearAhead(0.9, 0.08 * SAVE_WEAR, 9) >= 0.2, `温存：労わる ${JSON.stringify(p)}`);
p = pitPlan({ ...base, liters: 40, lapsLeft: 10, life: 0.9, wearLap: 0.1, pos: 8, type: 'save' });
ok(!p.save && p.giveUp, `温存：省けないなら普通へ ${JSON.stringify(p)}`);
// 温存：燃料の不足が少し（12% 以内）なら給油せずに労わる・大きければ普通へ
p = pitPlan({ ...base, liters: 14, lapsLeft: 10, life: 0.9, wearLap: 0.005, pos: 8, type: 'save' });
ok(!p.pit && p.save, `温存：燃費走行 ${JSON.stringify(p)}`);
p = pitPlan({ ...base, liters: 10, lapsLeft: 10, life: 0.9, wearLap: 0.005, pos: 8, type: 'save' });
ok(!p.save && p.giveUp, `温存：燃料が足りなすぎ ${JSON.stringify(p)}`);
// ARCADE の積み込み
const sp = buildSpec('86-GR', CARS['86-GR'].stock, null), est = fuelPerLapEst('86-GR', sp, 2045);
ok(Math.abs(est - FUEL_KM['86-GR'] * 2.045 * 1.04) < 0.01, `見積もり ${est}`);
ok(fuelLoad(0, est, 50) === 50 && Math.abs(fuelLoad(1.5, est, 50) - (1.5 * est + 0.3)) < 0.06 && fuelLoad(500, est, 50) === 50, '積み込み');
ok(Object.keys(CARS).every((id) => FUEL_KM[id] > 0.1), '全車種の燃費');
ok(condText({ fuel: true, fuelLaps: 2.5 }).includes('2.5周分'), 'condText');
// 解放：最初のカップは開いている・メダルで次が開く・カラーリング
ok(cupUnlocked({}, 'kanto') && !cupUnlocked({}, 'street') && cupUnlocked({ kanto: { 3: { pos: 3 } } }, 'street') && !cupUnlocked({ kanto: { 3: { pos: 4 } } }, 'street'), '解放');
ok(unlockedLiveries({ kanto: { 3: { pos: 2 } } }).join() === 'kanto', 'カラーリング');
ok(arcadeBoost(10, 3000, ['zero']) === BOOST_MAX && BOOST_MAX === 8, '上乗せの上限');
console.log(bad ? `NG ${bad}` : 'OK pitplan');
process.exit(bad ? 1 : 0);
