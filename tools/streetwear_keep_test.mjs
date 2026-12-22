// 耐久レースのストリートタイヤの減りがガレージの車に残るか（第5段階 B9）：node tools/streetwear_keep_test.mjs
//   レースの StreetWear がガレージの車の rec.tireLife[タイヤ] と同じ配列を使う → 走った分の減りがそのまま残る
//   ピットで新品に替えた（配列を新品に戻して同じ配列で作り直す）→ 替えた新品の減りが残る
//   街・ピットの「タイヤ交換」に、減ったストリートタイヤの新品（半額）が出る。減っていなければ出ない
import { StreetWear } from '../src/physics/racetire.js';
import { tireLife } from '../src/save.js';
import { tireChangeItems } from '../src/modes/tires.js';
import { PART_BY_ID } from '../src/data/parts.js';

let fail = 0;
const ng = (m) => { console.log('NG', m); fail++; };
const rec = { carId: '86-GR', equipped: { tire: 'tire_street' } };
const st = { money: 1e6 };
const game = { story: st, audio: { beep() {} } };
if (tireChangeItems(game, rec, () => {}).length) ng('新品のストリートタイヤに交換の項目が出る');
// レース：ガレージの配列をそのまま使って減らす
const life = tireLife(rec, rec.equipped.tire);
let sw = new StreetWear(life);
for (let i = 0; i < 4; i++) sw.life[i] -= 0.3 + 0.05 * i;
console.log('レースのあと（前半）', rec.tireLife.tire_street.map((x) => x.toFixed(2)).join(' '));
if (!(rec.tireLife.tire_street[0] < 0.75)) ng('レースの減りがガレージに残らない');
// ピットで新品に：配列を新品に戻して同じ配列で作り直す（pitstop.js の finishService と同じ）
const l2 = tireLife(rec, rec.equipped.tire); l2.fill(1); sw = new StreetWear(l2);
for (let i = 0; i < 4; i++) sw.life[i] -= 0.12;
console.log('ピットで替えた新品のあと', rec.tireLife.tire_street.map((x) => x.toFixed(2)).join(' '));
if (Math.abs(rec.tireLife.tire_street[0] - 0.88) > 1e-9) ng('替えた新品の減りがガレージに残らない');
// セーブ（JSON）を通っても残る
const back = JSON.parse(JSON.stringify(rec));
if (Math.abs(tireLife(back, 'tire_street')[2] - 0.88) > 1e-9) ng('セーブで減りが消える');
// 街・ピットのタイヤ交換：半額で新品に
const it = tireChangeItems(game, rec, (m) => console.log('  ', m));
if (it.length !== 1) ng('減ったストリートタイヤの交換の項目が無い');
else {
  console.log('交換の項目：', it[0].label, '／', it[0].sub);
  it[0].action();
  if (!rec.tireLife.tire_street.every((x) => x === 1)) ng('交換しても新品にならない');
  const want = Math.round(PART_BY_ID.tire_street.price / 2 / 1000) * 1000; // ピットと同じ半額
  if (st.money !== 1e6 - want) ng(`値段が違う（${1e6 - st.money}。ピットは ${want}）`);
}
if (fail) { console.log(`${fail} 件 NG`); process.exit(1); }
console.log('OK');
