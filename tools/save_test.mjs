// セーブ枠（3枠＋オート）・書き出し/読み込みのテスト（A10）
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const S = await import('../src/save.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// 以前のセーブ（枠の印なし・'ibr.save.v1'）は1枠目
const old = S.newGameState(); old.money = 123; old.savedAt = '2025-01-01T00:00:00Z';
mem.set('ibr.save.v1', JSON.stringify(old));
ok(S.hasSave() && S.loadGame().slot === 1 && S.loadGame().money === 123, '以前のセーブは1枠目として読める');

// 別の枠へ保存すると以後その枠
const st = S.loadGame(); st.money = 500; S.saveGame(st, 2);
ok(st.slot === 2 && S.loadSlot(2).money === 500 && S.loadSlot(1).money === 123, 'スロット2へ保存・1枠目は変わらない');
st.money = 600; S.saveGame(st);
ok(S.loadSlot(2).money === 600, '以後はスロット2へ');

// オートセーブ：いちばん新しいので CONTINUE はオート。手動の枠は変わらない
await new Promise((r) => setTimeout(r, 5));
st.money = 700; st.area = 'east'; st.pos = { x: 1, z: 2, h: 0, area: 'west' };
S.autoSave(st);
const a = S.loadSlot('auto');
ok(a.money === 700 && a.slot === 2 && a.pos === null && !!a.autoAt, 'オートセーブ：枠の番号を保ち、別エリアの位置は捨てる');
ok(S.loadGame().money === 700 && S.loadSlot(2).money === 600, 'CONTINUE は新しいオート・手動の枠はそのまま');
// オートから読んで手動で保存すると、オートの印は消える
S.saveGame(a); ok(!S.loadSlot(2).autoAt && S.loadSlot(2).money === 700, 'オートを読んで保存するとスロット2へ（印は消える）');

// 書き出し → 全部消す → 読み込み
const txt = S.exportSaves(); mem.clear();
ok(!S.hasSave(), '消した');
ok(S.importSaves(txt) === 3 && S.loadSlot(2).money === 700 && S.loadSlot(1).money === 123, '書き出したファイルから3枠を戻せる');
let threw = false; try { S.importSaves('{"a":1}'); } catch (e) { threw = true; }
ok(threw, '違う形式のファイルは断る');

// ARCADE のメダル（B12）：別のキーに保存。良い順位のときだけ更新し、セーブ枠には影響しない
const before = JSON.stringify([S.loadSlot(1), S.loadSlot(2), S.loadSlot(3)]);
ok(S.recordArcade('cup', 'kanto', 5, 2, { pts: 24 }) && S.loadArcadeRecords().cup.kanto[5].pos === 2, 'カップの記録（2位＝銀）');
ok(!S.recordArcade('cup', 'kanto', 5, 3) && S.loadArcadeRecords().cup.kanto[5].pos === 2, '悪い順位では書き換えない');
ok(S.recordArcade('cup', 'kanto', 5, 1) && S.loadArcadeRecords().cup.kanto[5].pos === 1, '良い順位で更新（金）');
ok(S.recordArcade('course', 'suzuka_gp', 7, 3) && S.loadArcadeRecords().course.suzuka_gp[7].pos === 3 && !S.recordArcade('course', 'suzuka_gp', 7, null), 'コースの記録・リタイアは記録しない');
ok(JSON.stringify([S.loadSlot(1), S.loadSlot(2), S.loadSlot(3)]) === before && mem.has('ibr.arcade.v1'), 'セーブ枠は変わらない（ibr.arcade.v1 に保存）');
// B15：版1のセーブでコーナリング重視を重ねていたら、上がり幅が減った分を参戦資金に返す（1回だけ）。新しいセーブは版2
{
  const o = S.newGameState(); ok(o.version === S.SAVE_VERSION && S.SAVE_VERSION === 3, '新しいセーブは版3');
  { const v2 = S.newGameState(); v2.version = 2; const c = v2.garage[0]; c.equipped.tire = 'tire_street'; v2.owned = { ...v2.owned, tire_street: 1 }; delete v2.owned.tire_high;
    v2.garage.push({ carId: 'M3-E46', equipped: { tire: 'tire_high' } }); S.repairState(v2);
    ok(v2.version === 3 && c.equipped.tire === 'tire_high' && v2.owned.tire_high === 1 && !v2.owned.tire_street && v2.garage[1].equipped.tire === 'tire_high', '版2→3：GR86 の旧純正ストリートはハイグリップへ、M3 はそのまま'); }
  const v1 = S.newGameState(); v1.version = 1; v1.team = { fund: 1000000 }; v1.sched = { tune86: { power: 0, corner: 5, stable: 0, asked: {}, log: [] } };
  S.repairState(v1);
  ok(v1.version === 3 && v1.team.fund === 1000000 + 2210000 && v1.team.inbox.length === 1 && v1.sched.tune86.refundB15 === 2210000, '版1・コーナリング5回：¥2,210,000 を返す');
  S.repairState(v1); ok(v1.team.fund === 3210000, '2回読んでも返すのは1回だけ');
  ok(S.cornerRefund(1) === 0 && S.cornerRefund(2) === 290000 && S.cornerRefund(3) === 790000, '1回は変わらない・2回 ¥290,000・3回 ¥790,000');
  const v1b = S.newGameState(); v1b.version = 1; S.repairState(v1b); ok(v1b.version === 3 && !v1b.team, 'チューンしていないセーブはお金を足さない');
  // TIME ATTACK の記録：版の無い記録は旧ルール。今のルールの記録が先
  S.addRecord('t_b15', { id: 'a', best: 60, carId: '86-GR', pv: 1 });
  S.addRecord('t_b15', { id: 'b', best: 62, carId: '86-GR' });
  const L = S.loadRecords().t_b15;
  ok(L[0].id === 'b' && S.oldRule(L[1]) && S.ruleRecords(L).length === 1 && S.ruleRecords(L, false)[0].id === 'a', '旧ルールの記録は後ろに分ける');
  // ライセンス試験の自己ベスト：版の無い記録は旧ルール。今のルールで合格すると（遅くても）置き換え、メダルはそのまま
  const Lc = await import('../src/data/licenses.js');
  const T = Lc.TEST_BY_ID['A-09'], ls = S.newGameState();
  Lc.licState(ls).tests['A-09'] = { tries: 1, passes: 1, best: 77.0, medal: 'gold' };
  ok(Lc.bestOld(T, Lc.testRec(ls, 'A-09')) && Lc.fmtBest(T, Lc.testRec(ls, 'A-09')).includes('旧ルール'), '版の無い自己ベストは旧ルール');
  Lc.recordResult(ls, T, { pass: true, value: T.medal.silver - 0.1 });
  const r9 = Lc.testRec(ls, 'A-09');
  ok(r9.best === T.medal.silver - 0.1 && r9.pv === S.PHYS_VER && r9.oldBest === 77.0 && r9.medal === 'gold' && !Lc.bestOld(T, r9), '今のルールの合格で置き換え・メダルはそのまま');
  Lc.recordResult(ls, T, { pass: true, value: T.medal.bronze - 0.1 }); ok(Lc.testRec(ls, 'A-09').best === T.medal.silver - 0.1, '今のルールの記録は遅い記録で上書きしない');
  // ブロンズは B15 の前より厳しくしない
  ok(Object.entries(Lc.PRE_B15_BRONZE).every(([id, b]) => id === 'DPN-04' || Lc.TEST_BY_ID[id].medal.bronze >= b) && Lc.TEST_BY_ID['DPN-04'].medal.bronze === 243.6 && Lc.TEST_BY_ID['DPN-04'].medal.silver === 229.2, 'ブロンズは B15 の前の値以上（DPN-04 は測り直した ゴールド 221.43・シルバー 229.2・ブロンズ 243.6）');
}

// 批評の修正：読み込むゴーストの確認（中-4）・仕様の印（中-5）・読み込んだ記録は別枠
{
  const good = { best: 60, total: 125, laps: [65, 60], sectors: [[20, 20, 25], [19, 20, 21]], carId: '86-GR' };
  ok(S.validGhostRecord(good) && !S.validGhostRecord({ best: 60, carId: '86-GR' }) && !S.validGhostRecord({ ...good, laps: [65, 'x'] }) && !S.validGhostRecord({ ...good, best: 59 }) && !S.validGhostRecord({ ...good, carId: 'NOPE' }), '壊れたゴーストの記録は通さない');
  const { CARS } = await import('../src/data/cars.js');
  const st = CARS['86-GR'].stock;
  ok(S.tuneKey('86-GR', { ...st }) === 'stock' && S.tuneKey('86-GR', { ...st, muffler: 'muf_sport' }) !== 'stock' && S.tuneKey('86-GR', { ...st, muffler: 'muf_sport' }) === S.tuneKey('86-GR', { muffler: 'muf_sport', ...Object.fromEntries(Object.entries(st).filter(([k]) => k !== 'muffler')) }), '仕様の印：純正は stock、パーツを替えると別の印（並び順によらない）');
  ok(S.sameTune({ carId: '86-GR', tune: 'stock' }, '86-GR', 'stock') && !S.sameTune({ carId: '86-GR', tune: 'tx' }, '86-GR', 'stock') && S.sameTune({ carId: '86-GR' }, '86-GR', 'stock'), '同じ仕様の記録だけ（印の無い以前の記録は同じ車種なら使う）');
  for (let k = 0; k < 22; k++) S.addRecord('t_imp', { id: `own${k}`, best: 60 + k, total: 120, laps: [60 + k], sectors: [[]], carId: k % 2 ? '86-GR' : 'RS-RS' });
  for (let k = 0; k < 7; k++) S.addRecord('t_imp', { id: `t_imp_imp_${1000 + k}`, best: 50, total: 100, laps: [50], sectors: [[]], carId: '86-GR', imported: true });
  const L = S.loadRecords().t_imp, own = L.filter((r) => !r.imported), imp = L.filter((r) => r.imported);
  ok(own.length >= 20 && own.some((r) => r.id === 'own0') && imp.length === 5 && imp.every((r) => +r.id.slice(-4) >= 1002), `読み込んだ記録は別枠（自分 ${own.length}件・読込 ${imp.length}件）`);
}

if (fails) { console.log(`${fails} 件失敗`); process.exit(1); }
