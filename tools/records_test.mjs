// TIME ATTACK の記録（B2）：読み込んだゴーストの検証・コースレコードから外す・削除、ライバルの参考タイム
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.indexedDB = undefined; globalThis.window = {};
const S = await import('../src/save.js');
const R = await import('../src/ui/ranking.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

const LAP = 1000; // 1周 1km → 360km/h で 10秒
const rec = (laps, extra = {}) => ({ id: 'x' + Math.random(), carId: '86-GR', laps, best: Math.min(...laps), total: laps.reduce((a, b) => a + b, 0), sectors: laps.map((l) => [l * 0.3, l * 0.3, l * 0.4]), ...extra });
const rep = (total, lead = 0, rate = 30) => ({ rate, frames: Math.round((total + lead) * rate), stride: 19, data: new Float32Array(Math.round((total + lead) * rate) * 19), lead });

const good = rec([40, 39, 39.5]);
ok(S.ghostImplausible(good, rep(good.total), LAP) === '', 'ふつうの記録は通る');
ok(/ありえない速さ/.test(S.ghostImplausible(rec([9, 40]), rep(49), LAP)), '360km/h より速い周は弾く');
ok(/TOTAL/.test(S.ghostImplausible({ ...good, total: good.total - 5 }, rep(good.total - 5), LAP)), '周の合計と TOTAL が合わないと弾く');
const badSec = rec([40, 39]); badSec.sectors[1] = [10, 10, 10];
ok(/セクター/.test(S.ghostImplausible(badSec, rep(badSec.total), LAP)), 'セクターの合計が周と合わないと弾く');
ok(/リプレイの長さ/.test(S.ghostImplausible(good, rep(good.total - 10), LAP)), 'リプレイの長さが TOTAL と合わないと弾く');
ok(S.ghostImplausible(good, rep(good.total + 1.5), LAP) === '', 'リプレイの長さは ±2秒まで許す');
ok(/足りません/.test(S.ghostImplausible(good, { ...rep(good.total), data: new Float32Array(10) }, LAP)), 'データが frames に足りないと弾く');

// 読み込んだゴーストは pv を信用せず、コースレコード・順位に入らない
const mine = rec([45, 44]);
const r0 = S.addRecord('speedway_f', mine);
const imp = rec([30, 31], { imported: true, pv: S.PHYS_VER, id: 'imp1' });
const ri = S.addRecord('speedway_f', imp);
const list = S.loadRecords().speedway_f;
ok(r0 === 0 && ri === -1, `自分の記録は1位、読み込んだゴーストは順位なし（${r0}, ${ri}）`);
ok(S.courseRecords(list)[0].id === mine.id && S.courseRecords(list).length === 1, 'コースレコードは自分の記録');
ok(list[list.length - 1].id === 'imp1' && list[list.length - 1].pv == null, '読み込んだゴーストは表の最後・pv を消す');
ok(!S.deleteRecord('speedway_f', mine.id), '自分の記録は消せない');
ok(S.deleteRecord('speedway_f', 'imp1') && S.loadRecords().speedway_f.length === 1, '読み込んだゴーストは消せる');

// ライバルの参考タイム（街のコース：周回数で割る。サーキットは対象外）
const refs = R.refLaps('wgp_f');
ok(refs.length > 5 && refs.every((r, i) => !i || refs[i - 1].lap <= r.lap), `WGP の参考タイム ${refs.length}人（速い順）`);
ok(Math.abs(refs[0].lap * 3 - Math.min(...Object.values((await import('../src/data/reftimes.js')).REF_TIMES.wgp_f))) < 1e-6, '1周あたり＝完走タイム÷3周');
ok(R.refLaps('tsukuba_2000').length === 0, 'サーキットは対象外');
const T = R.nextRefTarget(refs, refs[3].lap);
ok(T === refs[2], '次の目標＝自分より速い中でいちばん遅い相手');
ok(R.nextRefTarget(refs, null) === refs[refs.length - 1] && R.nextRefTarget(refs, 1) === null, '記録なし→いちばん遅い相手・全員より速い→なし');

// LICENSE CHALLENGE の印（_ch・_chAuto）はセーブに書かない（B1）
const st = S.newGameState(); st._ch = true; st._chAuto = true; S.saveGame(st, 2); S.autoSave(st);
ok(!/_ch/.test(mem.get('ibr.save.slot2')) && !/_ch/.test(mem.get('ibr.save.auto')) && st._ch === true, '_ch・_chAuto は保存しない（遊んでいる状態には残す）');
mem.set('ibr.save.slot3', JSON.stringify({ ...S.newGameState(), _ch: true, _chAuto: true }));
ok(S.loadSlot(3)._ch === undefined && S.loadSlot(3)._chAuto === undefined, '以前のセーブに残った印は読み込みで消す');

if (fails) { console.log(`${fails} 件失敗`); process.exit(1); }
console.log('records_test: すべて ok');
