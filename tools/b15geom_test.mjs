// B15 の続き（#24・#25・#28・#43）のチェック：車ごとの足回りの形・軸ごとのタイヤ幅・荷重感度・接触の責任の判定・タイヤサイズの表示
// node tools/b15geom_test.mjs
import { CARS, SUS_TYPE } from '../src/data/cars.js';
import { buildSpec, stockEquip, tireSize, limitText, suspText } from '../src/physics/spec.js';
import { Vehicle, TIRE_LS } from '../src/physics/vehicle.js';
import { LicenseRun } from '../src/license/engine.js';
import { STOCK_LATG } from '../src/data/latg.js';
import { PHYS_VER } from '../src/data/physver.js';

let fail = 0;
const ok = (c, msg) => { if (!c) fail++; console.log(c ? 'ok  ' : 'NG  ', msg); };

// 足回りの形：全車にロール勾配・形式・キャンバー・軸ごとの幅
for (const [id, c] of Object.entries(CARS)) {
  if (!(c.rollGrad >= 1.8 && c.rollGrad <= 7) || !(c.susF in SUS_TYPE) || !(c.susR in SUS_TYPE) || !(c.camberF >= 0) || !(c.camberR >= 0) || !(c.tireWF > 0 && c.tireWR >= c.tireWF)) ok(false, `${id} の足回りのデータ`);
  if (!STOCK_LATG[id]) ok(false, `${id} の限界特性（data/latg.js）が無い`);
}
ok(true, '全車の足回りのデータ・限界特性がある');
// 限界特性の幅（B15 の続き）：古い FR・ミッドシップ（AE86・FC・180SX・NSX NA1）は弱アンダー〜ニュートラル（余裕 0〜8%）、全体ではアンダーだけにならない
{
  const neu = ['AE86-LV', 'RX7-FC', '180-SX', 'NSX-NA1'].filter((id) => STOCK_LATG[id] && STOCK_LATG[id].bal >= 0 && STOCK_LATG[id].bal <= 0.08);
  const bals = Object.values(STOCK_LATG).map((v) => v.bal);
  ok(neu.length === 4 && Math.max(...bals) - Math.min(...bals) >= 0.12, `限界特性の幅：ニュートラル寄り ${neu.join('・')}、余裕 ${Math.min(...bals)}〜${Math.max(...bals)}`);
}
// 純正の銘柄（#24）
ok(CARS['MEGANE-RS'].stock.tire === 'tire_high' && CARS['M3-E46'].stock.tire === 'tire_street' && CARS['86-GR'].stock.tire === 'tire_high', '純正タイヤ：メガーヌ・GR86 ハイグリップ、M3 ストリート');
// 純正のロール勾配が足回りに入る（車高調は表の値）
{
  const a = buildSpec('AE86-LV', stockEquip('AE86-LV')), g = buildSpec('GT3-997', stockEquip('GT3-997'));
  ok(Math.abs(a.rollGrad - CARS['AE86-LV'].rollGrad) < 0.25 && Math.abs(g.rollGrad - CARS['GT3-997'].rollGrad) < 0.25, `純正のロール勾配 AE86 ${a.rollGrad.toFixed(2)}・GT3 ${g.rollGrad.toFixed(2)}deg/g`);
  const s = buildSpec('AE86-LV', { ...stockEquip('AE86-LV'), suspension: 'sus_street' });
  ok(s.rollGrad < a.rollGrad - 1.5, `ストリート車高調でロールが減る ${a.rollGrad.toFixed(2)} → ${s.rollGrad.toFixed(2)}`);
  ok(g.fzNR > g.fzNF * 1.25 && g.muAxR > g.muAxF && g.camLossF === SUS_TYPE.strut, 'GT3：後ろの基準荷重・接地面が大きい、前はストラット');
  ok(a.camLossR === SUS_TYPE.rigid && a.susp.camberR === 0, 'AE86：後ろはリジッド・キャンバー 0');
}
// タイヤサイズの表示（前後で違う車）
ok(tireSize(buildSpec('GT3-997', stockEquip('GT3-997'))) === '235/35R19 / 305/30R19', 'GT3 のタイヤサイズ 235/35R19 / 305/30R19');
ok(tireSize(buildSpec('86-GR', stockEquip('86-GR'))) === '215/40R18', '86 のタイヤサイズ 215/40R18');
ok(/横G 0\.\d\dG・/.test(limitText('AE86-LV')) && suspText('AE86-LV').includes('リジッド'), `限界特性の表示：${limitText('AE86-LV')}・${suspText('AE86-LV')}`);
// 荷重感度：重い輪ほど係数が下がる（静止で 1 輪の荷重を変えて、横力のピークの比）
{
  const sp = buildSpec('86-GR', stockEquip('86-GR')), v = new Vehicle(sp);
  const w = v.wheels[0], f = (Fz) => Math.max(0.6, 1 - TIRE_LS.k * (Fz / w.fzN - 1));
  ok(TIRE_LS.k >= 0.15 && TIRE_LS.k <= 0.18 && f(2 * w.fzN) < 0.86 && f(0.5 * w.fzN) > 1.07, `荷重感度 k=${TIRE_LS.k}：基準の 2 倍で ×${f(2 * w.fzN).toFixed(2)}`);
}
ok(PHYS_VER === 3, '物理の版 3（記録は旧ルールになる）');

// 接触の責任（#25）：並走中は、自分が 0.3m/s より速く相手へ寄り、相手の寄る速さより大きいときだけ
{
  const run = Object.create(LicenseRun.prototype); run.L = 25000;
  const o = (lat, latV, sAbs = 1000, speed = 30) => ({ sAbs, lat, latV, car: { speed } });
  const f = (latV, other, vNow = 30) => { run.latV = latV; run.vNow = vNow; return run.atFault(other, 1000, 0, 4.5, 1.8); };
  ok(f(0.2, o(1.9, 0)) === false, '並走：自分が 0.2m/s 寄った → 責任なし（0.3m/s 以下）');
  ok(f(0.5, o(1.9, 0)) === true, '並走：自分が 0.5m/s 寄った・相手は動かない → 自分の責任');
  ok(f(0.5, o(1.9, -0.8)) === false, '並走：相手の方が速く寄ってきた → 相手の責任');
  ok(f(-0.4, o(1.9, 0.3)) === false, '並走：自分は離れる向き → 責任なし');
  ok(f(0.5, o(1.9, 0, 997.5, 33.5)) === false, '後ろから 3m/s 以上速く並びかけてきた車 → 相手の責任');
  ok(f(0, o(0.2, 0, 1004)) === true, '前の車に追突 → 自分の責任');
}
if (fail) { console.log(`${fail} 件 NG`); process.exit(1); }
console.log('すべて ok');
