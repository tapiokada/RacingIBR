// 称号（第6段階 第3章）：生涯の累計（st.stats）・取った称号（st.titles）・選び方・以前のセーブからの推定
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.indexedDB = undefined; globalThis.window = {};
const S = await import('../src/save.js');
const TT = await import('../src/data/titles.js');
const { logTeamEvent, countTitleEvent } = await import('../src/modes/teamui.js');
const { HARUNA_RIVALS, ALL_RIVALS } = await import('../src/data/rivals.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const fresh = () => S.newGameState();
const G = (st) => ({ story: st, ui: null, audio: null });
const battle = (o = {}) => ({ kind: 'battle', win: true, how: 'finish', gap: 40, skill: 0.8, boss: false, pen: 0, rival: 'x', passed: 0, two: 0, ...o });
const race = (o = {}) => ({ kind: 'race', win: false, pos: 4, n: 8, grid: 4, pen: 0, layout: 'tsukuba_2000', endu: null, ...o });
const run = (st, evs) => { for (const e of evs) logTeamEvent(G(st), e); };

// 新しいゲーム：駆け出しの走り屋
{
  const st = fresh();
  ok(TT.titleText(st) === '駆け出しの走り屋', `新しいゲームは「駆け出しの走り屋」（${TT.titleText(st)}）`);
  ok(st.stats && st.stats.n === 0 && st.titles.got.p_rookie && st.titles.got.n_base, '累計 0・接頭語と本体を1つずつ持っている');
}
// 10戦 → 11戦で接頭語が変わる
{
  const st = fresh();
  run(st, Array.from({ length: 10 }, () => battle({ win: false })));
  ok(TT.currentTitle(st).p.id === 'p_rookie', `10戦は「駆け出しの」（${TT.titleText(st)}）`);
  logTeamEvent(G(st), battle({ win: false }));
  ok(TT.currentTitle(st).p.id === 'p_rumor', `11戦で「噂の」（${TT.titleText(st)}）`);
  ok(TT.lastNewTitles(st).includes('噂の'), '決着画面の知らせ（直前の1戦で取った称号）に「噂の」');
  ok(st.team.inbox.some((n) => n.lines.some((l) => l.includes('★ 新しい称号『噂の』'))), 'チームの知らせに「★ 新しい称号『噂の』」');
}
// 先駆者：ちぎり勝ち率 70%（10勝以上）
{
  const mk = (snap, wins) => { const st = fresh(); run(st, Array.from({ length: wins }, (_, i) => battle({ how: i < snap ? 'snap' : 'finish', gap: i < snap ? 200 : 40 }))); return st; };
  ok(TT.hasTitle(mk(7, 10), 'n_snap'), '先駆者：10勝のうち7がちぎり（70%）で取れる');
  ok(!TT.hasTitle(mk(6, 10), 'n_snap'), '先駆者：10勝のうち6（60%）では取れない');
  ok(!TT.hasTitle(mk(9, 9), 'n_snap'), '先駆者：9勝・100% は勝ちが足りず取れない');
}
// 先駆者・差し屋の分母：先駆者は1本勝負（ちぎり決着のある）の勝ちだけ、差し屋は SP 以外の勝ち（SP・2本勝負の勝ちで率が下がらない）
{
  const st = fresh();
  run(st, [...Array.from({ length: 7 }, () => battle({ how: 'snap', gap: 200, one: 1 })), ...Array.from({ length: 3 }, () => battle({ one: 1 })),
    ...Array.from({ length: 6 }, () => battle({ how: 'sp', gap: 99 })), ...Array.from({ length: 6 }, () => battle({ how: 'two', two: 1 }))]);
  ok(st.stats.oneW === 10 && st.stats.bw === 22 && TT.hasTitle(st, 'n_snap'), `先駆者：1本勝負 10勝のうち7ちぎり（SP 6勝・2本勝負 6勝は分母に入らない。勝ち ${st.stats.bw}・1本勝負 ${st.stats.oneW}）`);
  const st2 = fresh();
  run(st2, [...Array.from({ length: 6 }, () => battle({ passed: 1, one: 1 })), ...Array.from({ length: 4 }, () => battle({ how: 'two', two: 1, passed: 0 })), ...Array.from({ length: 8 }, () => battle({ how: 'sp', gap: 99 }))]);
  ok(st2.stats.roadW === 10 && TT.hasTitle(st2, 'n_pass'), `差し屋：SP 以外 10勝のうち6が抜いて勝った（SP 8勝は分母に入らない。SP 以外 ${st2.stats.roadW}）`);
  const st3 = fresh();
  run(st3, [...Array.from({ length: 7 }, () => battle({ how: 'snap', gap: 200, one: 1 })), ...Array.from({ length: 3 }, () => battle({ one: 0, how: 'finish' }))]);
  ok(!TT.hasTitle(st3, 'n_snap') && st3.stats.oneW === 7, '本編の決勝の再現など、ちぎり決着の無いバトル（one: 0）は 1本勝負の分母にも数えない');
  // 以前の累計（oneW・roadW の無い st.stats）：今の数から推定
  const st4 = fresh();
  run(st4, Array.from({ length: 12 }, () => battle({ how: 'sp', gap: 99 })));
  delete st4.stats.oneW; delete st4.stats.roadW;
  TT.statsOf(st4);
  ok(st4.stats.oneW === 0 && st4.stats.roadW === 0, `oneW・roadW の無い累計は「勝ち − 2本勝負 − SP」から（${st4.stats.oneW}・${st4.stats.roadW}）`);
}
// 本編の課題（countTitleEvent）：累計には入るが、チームの記録・シーズンの支援金には入れない（2重に数えない）
{
  const st = fresh();
  const log0 = (st.team?.log || []).length;
  countTitleEvent(G(st), battle({ story: 1, how: 'snap', gap: 200, one: 1 }));
  countTitleEvent(G(st), battle({ story: 1, win: false }));
  countTitleEvent(G(st), race({ story: 1, pos: 1, grid: 6 }));
  ok(st.stats.n === 3 && st.stats.b === 2 && st.stats.bw === 1 && st.stats.bl === 1 && st.stats.r === 1 && st.stats.rw === 1 && st.stats.podium === 1 && st.stats.gained === 5, `本編のバトル2・レース1を累計に（戦数 ${st.stats.n}・${st.stats.bw}勝${st.stats.bl}敗・優勝 ${st.stats.rw}・上げた順位 ${st.stats.gained}）`);
  ok((st.team?.log || []).length === log0 && !(st.team?.popularity > 0), 'チームの記録・人気は変わらない');
  run(st, Array.from({ length: 8 }, () => battle({ win: false })));
  ok(TT.hasTitle(st, 'p_rumor') && TT.lastNewTitles(st).includes('噂の'), '本編の戦と街の戦を合わせて 11戦で「噂の」');
}
// 再戦の勝ち・負けの両方を数える（ev は同じ形。累計は勝ち・負けとも数える）
{
  const st = fresh();
  st.defeated.gou = 1; // 一度倒した相手（再戦）
  run(st, [battle({ rival: '剛', rid: 'gou' }), battle({ win: false, rival: '剛', rid: 'gou' })]);
  ok(st.stats.bw === 1 && st.stats.bl === 1 && st.stats.b === 2, `再戦の勝ちも負けも数える（${st.stats.bw}勝${st.stats.bl}敗）`);
}
// シーズン中の支援金の対象外の戦も数える
{
  const st = fresh();
  st.sched = { state: 'season', year: 1, week: 3, cur: { action: 'rest' }, results: {} };
  const before = (st.team?.log || []).length;
  run(st, [battle(), race()]);
  ok(st.stats.n === 2 && (st.team?.log || []).length === before, `シーズン中の支援金の対象外の戦も累計に入る（累計 ${st.stats.n}・チームの記録 ${(st.team?.log || []).length}件）`);
}
// 記録（T.log）が200件を超えても累計は減らない
{
  const st = fresh();
  run(st, Array.from({ length: 230 }, (_, i) => battle({ win: i % 2 === 0 })));
  ok(st.team.log.length === 200 && st.stats.n === 230 && st.stats.bw === 115, `T.log は 200件・累計は ${st.stats.n}`);
  ok(TT.currentTitle(st).p.id === 'p_veteran', `230戦で「百戦錬磨の」（伝説のは撃破が足りない）：${TT.titleText(st)}`);
}
// 一度取った称号は、率が下がっても消えない
{
  const st = fresh();
  run(st, Array.from({ length: 10 }, () => battle({ how: 'snap', gap: 200 })));
  ok(TT.hasTitle(st, 'n_snap'), '先駆者を取る');
  run(st, Array.from({ length: 20 }, () => battle()));
  ok(!TT.titleProgress(st, TT.TITLE_BY_ID.n_snap).ok && TT.hasTitle(st, 'n_snap') && TT.currentTitle(st).n.id !== 'n_base', `率が下がっても消えない（今 ${TT.titleProgress(st, TT.TITLE_BY_ID.n_snap).text}）`);
}
// 以前のセーブ：今ある戦績から推定。何度読み込んでも同じ
{
  const st = fresh();
  delete st.stats; delete st.titles;
  Object.assign(st, { wins: 14, rematchWins: 6, losses: 5, defeated: { gou: 2, kenji: 1, ryuu: 1 }, lostTo: { gou: 1, ryuu: 2, zero: 1 } });
  st.team = { log: [...Array.from({ length: 8 }, () => battle({ how: 'snap', gap: 200 })), race({ pos: 1, grid: 6 }), race({ pos: 2, grid: 8, endu: 60 })] };
  st.raceRecords = { a: { starts: 5, wins: 2, best: 1 } };
  const A = JSON.parse(JSON.stringify(S.repairState(st)));
  ok(A.stats.mig && A.stats.bw === 20 && A.stats.bl === 5 && A.stats.r === 5 && A.stats.n === 30, `推定：${A.stats.bw}勝${A.stats.bl}敗・レース ${A.stats.r}・戦数 ${A.stats.n}`);
  ok(Object.keys(A.stats.revenge).length === 2 && A.stats.gained === 11 && A.stats.enduFin === 1, '雪辱（負けた相手を倒した2人）・上げた順位・耐久の完走を記録から');
  ok(A.titles.got.p_rumor?.mig && TT.titleText(A) === '噂の走り屋', `推定で取った称号に印（${TT.titleText(A)}）`);
  ok(A.titles.got.p_rookie && !A.titles.got.p_rookie.mig, `10戦を超えた以前のセーブでも「駆け出しの」を持っている（一覧を埋められる）`);
  const B = JSON.parse(JSON.stringify(S.repairState(JSON.parse(JSON.stringify(A)))));
  ok(JSON.stringify(A.stats) === JSON.stringify(B.stats) && JSON.stringify(A.titles) === JSON.stringify(B.titles), '2回目の読み込みでは何も変わらない');
  // セーブ → 読み込みで選んだ称号が残る
  const C = S.repairState(B);
  ok(TT.selectTitle(C, 'n', 'n_base') && TT.selectTitle(C, 'p', 'p_rumor'), '取った称号は選べる');
}
// 選び方：取っていない称号は選べない・自動・おふざけ枠
{
  const st = fresh();
  ok(!TT.selectTitle(st, 'n', 'n_champ') && st.titles.sel.n === 'auto', '取っていない本体は選べない');
  ok(!TT.selectTitle(st, 'sp', 's_west'), '取っていない特別称号は選べない');
  ok(!TT.selectTitle(st, 'p', 'n_base'), '本体を接頭語の欄には選べない');
  // 暴れ馬：取っても自動では出さない。選ぶと出る
  run(st, Array.from({ length: 15 }, () => battle({ win: false, pen: 2 })));
  ok(TT.hasTitle(st, 'n_wild') && TT.currentTitle(st).n.id !== 'n_wild', `暴れ馬は取っても自動では出ない（${TT.titleText(st)}）`);
  ok(TT.selectTitle(st, 'n', 'n_wild') && TT.titleText(st).endsWith('暴れ馬'), `選ぶと出る（${TT.titleText(st)}）`);
  ok(TT.selectTitle(st, 'n', 'auto') && !TT.titleText(st).endsWith('暴れ馬'), '自動に戻せる');
  // 特別称号：自動なら組み合わせより優先。接頭語を選んだら組み合わせ。「使わない」
  for (const r of HARUNA_RIVALS) st.defeated[r.id] = 1;
  for (const r of ALL_RIVALS.filter((x) => x.area === 'west')) st.defeated[r.id] = 1;
  TT.checkTitles(st);
  ok(TT.hasTitle(st, 'n_touge') && TT.hasTitle(st, 's_west'), '峠の主・西池袋の頂点を取る');
  ok(TT.titleText(st) === '西池袋の頂点', `自動では特別称号（${TT.titleText(st)}）`);
  TT.selectTitle(st, 'p', 'p_rumor');
  ok(TT.titleText(st) === '噂の峠の主', `接頭語を選ぶと組み合わせ（${TT.titleText(st)}）`);
  TT.selectTitle(st, 'p', 'auto'); TT.selectTitle(st, 'sp', 'none');
  ok(!TT.currentTitle(st).special, '特別称号「使わない」');
  TT.selectTitle(st, 'sp', 's_west');
  ok(TT.titleText(st) === '西池袋の頂点', '特別称号を選べる');
  // セーブ・読み込みで選び方が残る
  mem.clear(); st.slot = 1; S.saveGame(st);
  const L = S.loadSlot(1);
  ok(L.titles.sel.sp === 's_west' && TT.titleText(L) === '西池袋の頂点', 'セーブ・読み込みのあとも選んだ称号のまま');
}
// 組み合わせの数・文字数・まだの特別称号の名前を出さない
{
  ok(TT.COMBOS === 204 && TT.COMBOS === TT.PREFIXES.length * TT.NOUNS.length && TT.PREFIXES.length === 12 && TT.NOUNS.length === 17 && TT.SPECIALS.length === 12, `組み合わせ ${TT.COMBOS}通り（接頭語 ${TT.PREFIXES.length}・本体 ${TT.NOUNS.length}・特別 ${TT.SPECIALS.length}）`);
  const long = TT.ALL_TITLES.filter((d) => [...d.name].length > 12);
  ok(!long.length, `どの称号も 12 文字以内${long.length ? `（${long.map((d) => d.name)}）` : ''}`);
  ok(new Set(TT.ALL_TITLES.map((d) => d.name)).size === TT.ALL_TITLES.length && new Set(TT.ALL_TITLES.map((d) => d.id)).size === TT.ALL_TITLES.length, '名前・id の重複なし');
  const st = fresh();
  const leak = TT.SPECIALS.filter((d) => d.hint.includes(d.name) || TT.titleProgress(st, d).text.includes(d.name));
  ok(!leak.length && TT.SPECIALS.every((d) => d.hint && d.hint !== d.name), 'まだの特別称号のヒント・進み具合に名前を出さない');
  ok(TT.nearestTitles(st, 3).length === 3 && TT.nearestTitles(st, 3).every(({ d }) => !d.joke && !TT.hasTitle(st, d.id)), 'あと少しの称号 3つ（取っていない・おふざけを除く）');
}
// 雪辱・接戦・無敗・レース
{
  const st = fresh();
  for (let i = 0; i < 8; i++) { const r = ALL_RIVALS[i]; st.lostTo[r.id] = 1; logTeamEvent(G(st), battle({ rival: r.name, rid: r.id, gap: 8 })); }
  ok(TT.hasTitle(st, 'p_revenge'), '負けた相手 8人に勝って「雪辱の」');
  logTeamEvent(G(st), battle({ gap: 3 })); logTeamEvent(G(st), battle({ gap: -2, how: 'two', two: 1 }));
  ok(TT.hasTitle(st, 'n_close') && st.stats.closeW === 10, `接戦の勝ち 10 で「勝負師」（${st.stats.closeW}）`);
  run(st, Array.from({ length: 10 }, () => battle({ draw: 1, win: false })));
  ok(st.stats.unbMax >= 10 && st.stats.bd === 10 && st.stats.bl === 0, '引き分けは負けなしの連続を切らない');
  run(st, Array.from({ length: 10 }, () => battle()));
  ok(TT.hasTitle(st, 's_unbeaten'), '負けなし 20戦で「無敗伝説」');
  run(st, Array.from({ length: 3 }, () => race({ pos: 1, grid: 8, endu: 60 })));
  ok(st.stats.rw === 3 && st.stats.podium === 3 && st.stats.gained === 21 && st.stats.enduFin === 3 && TT.hasTitle(st, 'n_iron'), `レース：優勝 ${st.stats.rw}・上げた順位 ${st.stats.gained}・耐久の完走 ${st.stats.enduFin}（鉄人）`);
}
// 走行距離：距離計の増えた分（車の入れ替わりでとんだ分は数えない）
{
  const st = fresh();
  TT.checkTitles(st);
  st.garage[0].km += 120; TT.checkTitles(st);
  st.garage.push({ carId: 'x', km: 80000 }); TT.checkTitles(st);
  st.garage[1].km += 30; TT.checkTitles(st);
  ok(Math.round(st.stats.km) === 150, `走行距離の累計 ${Math.round(st.stats.km)}km（買った車の距離計は数えない）`);
}
{
  // 2本勝負をちぎりで勝っても、先駆者の率（分母は1本勝負の勝ち）には数えない
  const st = fresh();
  run(st, [...Array.from({ length: 7 }, () => battle({ how: 'snap', gap: 200, one: 0, two: 1 })), ...Array.from({ length: 10 }, () => battle({ one: 1, how: 'finish' }))]);
  ok(st.stats.snapW === 0 && st.stats.oneW === 10 && !TT.hasTitle(st, 'n_snap'), `2本勝負のちぎり勝ちは snapW に数えない（snapW ${st.stats.snapW}・oneW ${st.stats.oneW}）`);
}
if (fails) { console.log(`${fails} 件失敗`); process.exit(1); }
console.log('すべて成功');
