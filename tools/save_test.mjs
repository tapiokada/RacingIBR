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
  const o = S.newGameState(); ok(o.version === S.SAVE_VERSION && S.SAVE_VERSION === 2, '新しいセーブは版2');
  const v1 = S.newGameState(); v1.version = 1; v1.team = { fund: 1000000 }; v1.sched = { tune86: { power: 0, corner: 5, stable: 0, asked: {}, log: [] } };
  S.repairState(v1);
  ok(v1.version === 2 && v1.team.fund === 1000000 + 2210000 && v1.team.inbox.length === 1 && v1.sched.tune86.refundB15 === 2210000, '版1・コーナリング5回：¥2,210,000 を返す');
  S.repairState(v1); ok(v1.team.fund === 3210000, '2回読んでも返すのは1回だけ');
  ok(S.cornerRefund(1) === 0 && S.cornerRefund(2) === 290000 && S.cornerRefund(3) === 790000, '1回は変わらない・2回 ¥290,000・3回 ¥790,000');
  const v1b = S.newGameState(); v1b.version = 1; S.repairState(v1b); ok(v1b.version === 2 && !v1b.team, 'チューンしていないセーブはお金を足さない');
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
  ok(Object.entries(Lc.PRE_B15_BRONZE).every(([id, b]) => Lc.TEST_BY_ID[id].medal.bronze >= b) && Lc.TEST_BY_ID['DPN-04'].medal.bronze === 328.4, 'ブロンズは B15 の前の値以上');
}

if (fails) { console.log(`${fails} 件失敗`); process.exit(1); }
