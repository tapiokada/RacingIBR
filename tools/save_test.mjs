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

if (fails) { console.log(`${fails} 件失敗`); process.exit(1); }
