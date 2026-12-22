// UI のロジックの確認（node だけで動く。B3・B18・A2b）
//  ショップ：停止距離の目安・相場の回帰（コレクター印は車種ごと）・予算内で最強／パッド：軸のトリガー・ボタンの入れ替え
// usage: node tools/ui_logic_test.mjs
import assert from 'node:assert/strict';
import { stopDist, marketFit, isCollector, bestInBudget, partDelta } from '../src/ui/shop.js';
import { trigAxisValue, padButtonMap, padUsesAxes, PAD_BUTTONS } from '../src/input.js';
import { buildSpec } from '../src/physics/spec.js';
import { CARS } from '../src/data/cars.js';
import { MARKET } from '../src/data/dealer.js';
import { PART_BY_ID } from '../src/data/parts.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };

// 停止距離：86-GR 純正 40〜48m、スポーツパッドで短くなる、グリップの高いタイヤでさらに短くなる
const car = (eq = {}) => ({ carId: '86-GR', equipped: { ...CARS['86-GR'].stock, ...eq }, setup: null });
const d0 = stopDist(buildSpec('86-GR', car().equipped));
ok(d0 > 40 && d0 < 48, `86-GR 純正の停止距離 ${d0.toFixed(1)}m`);
const pad = partDelta(car(), PART_BY_ID.brk_pad);
ok(/停止距離/.test(pad.note) && stopDist(pad.b) < d0, `スポーツパッドの一言：${pad.note}`);
// NA 車のインタークーラーは「効かない」（暗くして確認）
const ic = Object.values(PART_BY_ID).find((p) => p.cat === 'intercooler');
const dic = partDelta(car(), ic);
ok(dic.noEffect && /効かない/.test(dic.note), 'NA のインタークーラーは効かない');
const sus = partDelta(car(), PART_BY_ID.sus_street);
ok(/応答/.test(sus.note), `サスペンションの一言：${sus.note}`);

// 相場の回帰：全車種で決まり、店の顔ぶれに左右されない。R34・NSX-NA2・80 スープラはコレクター、86-GR・WRX は違う
const fit = marketFit();
ok(fit.B > 0, '戦闘力が高いほど相場が高い（傾き > 0）');
for (const id of ['R34-GTR', 'NSX-NA2', '80-Supra']) ok(isCollector(id), `${id} はコレクター価格`);
for (const id of ['86-GR', 'WRX-IMP', 'SWIFT-S', 'R35-GTR', 'GT3-997']) ok(!isCollector(id), `${id} はコレクター価格ではない`);
ok(Object.keys(MARKET).filter(isCollector).length <= 6, `コレクター印は一部だけ（${Object.keys(MARKET).filter(isCollector).join(',')}）`);

// 予算内で最強：所持金以内・在庫ありの中で戦闘力がいちばん高い（同じなら安いほう）
const L = [{ id: 'a', price: 100, rating: 600, left: 1 }, { id: 'b', price: 300, rating: 700, left: 1 }, { id: 'c', price: 250, rating: 700, left: 1 }, { id: 'd', price: 200, rating: 900, left: 0 }, { id: 'e', price: 999, rating: 990, left: 1 }];
ok(bestInBudget(L, 300).id === 'c', '予算内で最強：同じ戦闘力なら安いほう・売り切れは除く');
ok(bestInBudget(L, 50) === null, '買える車が無ければ印なし');

// パッド：軸のトリガー（−1 → 0、+1 → 1）
ok(trigAxisValue(-1) === 0 && trigAxisValue(1) === 1 && trigAxisValue(0) === 0.5, '軸のトリガー −1→0・0→0.5・+1→1');
ok(padUsesAxes({ mapping: 'standard', index: 0 }, 'auto', { 0: true }) === false, '標準配置は自動ではボタン');
ok(padUsesAxes({ mapping: '', index: 0 }, 'auto', {}) === false, '離した位置を見るまでは軸を使わない');
ok(padUsesAxes({ mapping: '', index: 0 }, 'auto', { 0: true }) === true, '標準配置でない・離した位置を見た → 軸');
ok(padUsesAxes({ mapping: 'standard', index: 0 }, 'axis', {}) === true, '設定「軸」は常に軸');
// ボタンの入れ替え：シフトと X・Y。メニューのコードはボタンの位置のまま
const m0 = padButtonMap({}), m1 = padButtonMap({ padShift: 'rblb', padSwapXY: true });
const by = (m, b) => m.find((x) => x.b === b);
ok(m0 === m0 && by(m0, 4).action === 'shiftDown' && by(m0, 2).action === 'handbrake', '標準の割り当て');
ok(by(m1, 4).action === 'shiftUp' && by(m1, 5).action === 'shiftDown' && by(m1, 2).action === 'reverse' && by(m1, 3).action === 'handbrake', '入れ替えた割り当て');
ok(by(m1, 2).code === 'PadX' && by(m1, 4).code === 'PadLB' && /^バック/.test(by(m1, 2).what), 'メニューのコードはそのまま・説明は入れ替わる');
ok(PAD_BUTTONS.find((x) => x.b === 4).action === 'shiftDown', '元の表は変えない');
console.log(`ui_logic_test: ${n} 件 OK`);
