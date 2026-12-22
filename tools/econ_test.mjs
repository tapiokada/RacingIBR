// 経済・ライバル・バトルのテスト（第5段階 #1〜#4・#13・#14・#17・#21・#35・#37・#38）
// node tools/econ_test.mjs
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const SV = await import('../src/save.js');
const RM = await import('../src/data/rivalmeta.js');
const SP = await import('../src/data/storyparts.js');
const DL = await import('../src/data/dealer.js');
const TM = await import('../src/data/team.js');
const SC = await import('../src/data/schedule.js');
const RB = await import('../src/modes/rivalbattle.js');
const { ALL_RIVALS, RIVAL_BY_ID } = await import('../src/data/rivals.js');
const { CARS } = await import('../src/data/cars.js');
const { PART_BY_ID, CATEGORIES } = await import('../src/data/parts.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// #1 再戦の勝ちは st.rematchWins（st.wins は初めて倒した相手だけ）。以前のセーブは st.wins のまま
{
  const st = SV.newGameState(), r = RIVAL_BY_ID.minato;
  const a = RM.recordRivalWin(st, r), b = RM.recordRivalWin(st, r), c = RM.recordRivalWin(st, r);
  ok(!a && b && c && st.wins === 1 && st.rematchWins === 2 && st.defeated.minato === 3, `#1 同じ相手に3勝 → 勝利数 ${st.wins}・再戦の勝ち ${st.rematchWins}`);
  const old = SV.newGameState(); delete old.rematchWins; old.wins = 17; old.defeated = { minato: 9 };
  SV.repairState(old);
  ok(old.wins === 17 && old.rematchWins === 0 && old.winsB6 === 17, '#1 以前のセーブ：勝利数はそのまま・再戦の勝ちは 0 から・winsB6 に控える');
  RM.recordRivalWin(old, r); ok(old.wins === 17 && old.rematchWins === 1, '#1 以前のセーブでも、その後の再戦は分ける');
  const E = TM.teamEval({ ...SV.newGameState(), wins: 4, rematchWins: 4, losses: 2, defeated: { a: 2, b: 1, c: 3, d: 2 } });
  ok(Math.abs(E.rate - 0.8) < 1e-9 && E.items[0].text.includes('撃破 4人') && E.items[0].text.includes('勝ち 8'), `#1 チーム評価：撃破は人数、勝率は再戦も（${(E.rate * 100).toFixed(0)}%）`);
  // 撃破数と勝利数を分ける（オーナー指示）：再戦だけを繰り返しても撃破数は増えず、新しいライバルは出ない。勝利数・中古車の入荷は進む
  { const s2 = SV.newGameState(), rr = RIVAL_BY_ID.souma; RM.recordRivalWin(s2, rr); const d0 = SV.defeatedCount(s2), p0 = DL.dealerBattles(s2);
    for (let i = 0; i < 6; i++) RM.recordRivalWin(s2, rr);
    ok(SV.defeatedCount(s2) === d0 && d0 === 1 && SV.totalWins(s2) === 7 && DL.dealerBattles(s2) === p0 + 6, `撃破数と勝利数：再戦6勝 → 撃破 ${SV.defeatedCount(s2)}人のまま・勝利 ${SV.totalWins(s2)}・入荷の数 +${DL.dealerBattles(s2) - p0}`); }
}

// #1 の続き：戦績の表示は再戦の勝ちも入れる（解放は st.wins だけ）。中古車の入荷は再戦の勝ちでも進み、以前のセーブは読み込んでも入れ替わらない
{
  const st = SV.newGameState(), r = RIVAL_BY_ID.souma;
  for (let i = 0; i < 3; i++) RM.recordRivalWin(st, r);
  st.losses = 1;
  ok(SV.recordText(st) === '3勝1敗・撃破1人' && SV.totalWins(st) === 3 && st.wins === 1, `#1 戦績の表示：${SV.recordText(st)}（以前は「1勝1敗」）`);
  ok(SV.recordText(SV.newGameState()) === '0勝0敗・撃破0人' && SV.winsText({ wins: 5, defeated: { a: 1, b: 2 } }) === '5勝・撃破2人', '#1 撃破は倒した人数');
  const d = SV.newGameState(), p0 = DL.dealerPeriod(d);
  RM.recordRivalWin(d, r); RM.recordRivalWin(d, r); RM.recordRivalWin(d, r); RM.recordRivalWin(d, r); // 初勝利1・再戦3
  ok(DL.dealerPeriod(d) === p0 + 2, `#1 入荷：再戦の勝ちも1戦に数える（4戦で ${DL.dealerPeriod(d) - p0} 回入れ替わり）`);
  const old = SV.newGameState(); delete old.dealerRw0; old.wins = 9; old.losses = 4; old.rematchWins = 7;
  const before = Math.floor((9 + 4) / 2); // この決まりの前の dealerPeriod
  SV.repairState(old);
  ok(old.dealerRw0 === 7 && DL.dealerPeriod(old) === before, `#1 以前のセーブ：読み込んでも入荷の時期は同じ（${DL.dealerPeriod(old)}）`);
  const s0 = JSON.stringify(DL.dealerStock('west', old).cars.map((c) => c.id));
  old.rematchWins += 2; ok(DL.dealerPeriod(old) === before + 1 && JSON.stringify(DL.dealerStock('west', old).cars.map((c) => c.id)) !== s0, '#1 以前のセーブでも、その後の再戦2回で入れ替わる');
}

// #3 の続き：目標の案内。噂の相手がまだ出ていない（rivalOpen でない）ときは「あと◯勝」を出す
{
  const st = SV.newGameState();
  const R = SP.rumorRivals(st);
  ok(R.length >= 3 && R.every((x) => x.open === SP.rivalOpen(st, x.r)), `#3 噂の相手 ${R.map((x) => `${x.r.name}${x.open ? '' : `（あと${x.need}勝）`}`).join('・')}`);
  ok(R.filter((x) => !x.open).every((x) => x.need >= 1), '#3 出ていない相手はあと1勝以上');
  const CM = await import('../src/modes/common.js');
  const g0 = CM.goalInfo(st, { area: 'west', entries: [] }).t;
  ok(!R[0].open && !/黄色い輪/.test(g0) && /あと\d+人倒すと現れる/.test(g0), `#3 目標：まだ出ていない噂の相手は「黄色い輪を探す」でなく ${g0}`);
  const o = SV.newGameState(); const so = R[0].r; o.wins = 5; o.winsB6 = 5;
  const g1 = CM.goalInfo(o, { area: 'west', entries: [] }).t;
  ok(SP.rivalOpen(o, so) && /黄色い輪/.test(g1) && g1.includes(so.name), `#3 目標：出ている噂の相手は黄色い輪（${g1}）`);
  // 出ていない相手を、言われた勝ち数だけそのエリアで勝つと出てくる
  const c = R.find((x) => !x.open);
  if (c) {
    const t = SV.newGameState(); let k = 0;
    for (const x of ALL_RIVALS.filter((y) => y.area === c.r.area && y.id !== c.r.id && y.id !== 'zero')) { if (k >= c.need) break; if (SP.rivalOpen(t, x)) { t.defeated[x.id] = 1; t.wins++; k++; } }
    ok(SP.rivalOpen(t, c.r), `#3 ${c.r.name}：${c.r.area} であと${c.need}勝すると出てくる`);
  }
}

// #2 ★は腕前と戦闘力から：エリアごとの★と戦闘力の順位相関 0.85 以上
{
  const rank = (a) => { const idx = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]); const r = []; for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2; i = j + 1; } return r; };
  const corr = (a, b) => { const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n; let c = 0, va = 0, vb = 0; for (let i = 0; i < n; i++) { c += (a[i] - ma) * (b[i] - mb); va += (a[i] - ma) ** 2; vb += (b[i] - mb) ** 2; } return c / Math.sqrt(va * vb); };
  const out = [];
  for (const area of [...new Set(ALL_RIVALS.map((r) => r.area))]) {
    const R = ALL_RIVALS.filter((r) => r.area === area);
    out.push([area, corr(rank(R.map(RM.rivalStars)), rank(R.map(RM.rivalRating)))]);
  }
  ok(out.every(([, c]) => c >= 0.85), `#2 ★と戦闘力の順位相関：${out.map(([a, c]) => `${a} ${c.toFixed(2)}`).join('・')}`);
  const all = ALL_RIVALS.map(RM.rivalStars);
  ok([1, 2, 3, 4, 5].every((k) => all.includes(k)), `#2 ★1〜5 がそろう（${[1, 2, 3, 4, 5].map((k) => all.filter((x) => x === k).length).join('/')}）`);
}

// #35 出現：西・東はエリアごとの撃破数、首都高・南横浜は1人倒すごとに1〜2人
{
  const mk = () => ({ wins: 0, rematchWins: 0, defeated: {}, prog: { v: 2, clues: {}, legacy: { haruna: true, shuto: true }, seenPart: 0 } });
  const st = mk(), G = SP.SHUTO_GROUP, cnt = () => ALL_RIVALS.filter((r) => G.includes(r.area) && SP.rivalOpen(st, r)).length;
  const seq = [cnt()];
  for (let i = 0; i < 12; i++) { const r = ALL_RIVALS.find((x) => G.includes(x.area) && SP.rivalOpen(st, x) && !st.defeated[x.id]); st.defeated[r.id] = 1; st.wins++; seq.push(cnt()); }
  const steps = seq.slice(1).map((n, i) => n - seq[i]);
  ok(seq[0] === 5 && steps.every((d) => d >= 1 && d <= 2), `#35 首都高・南横浜：${seq.join('→')}`);
  // 東池袋：東だけで鳳ガイまで開く／西で勝ってから行っても一度に全員は出ない
  const e = mk(); let guard = 0;
  while (guard++ < 20) { const r = ALL_RIVALS.find((x) => x.area === 'east' && x.id !== 'gai' && SP.rivalOpen(e, x) && !e.defeated[x.id]); if (!r) break; e.defeated[r.id] = 1; e.wins++; }
  ok(SP.rivalOpen(e, RIVAL_BY_ID.gai), '#35 東池袋：東の相手だけで鳳ガイが出る');
  const w = mk(); for (const r of ALL_RIVALS.filter((x) => x.area === 'west' && x.id !== 'zero').slice(0, 10)) { w.defeated[r.id] = 1; w.wins++; }
  const eastN = ALL_RIVALS.filter((r) => r.area === 'east' && SP.rivalOpen(w, r)).length;
  ok(eastN >= 3 && eastN <= 7, `#35 西で10人倒してから東へ：東の相手 ${eastN}人（以前は 9人）`);
  const old = mk(); old.winsB6 = 9; ok(SP.rivalOpen(old, RIVAL_BY_ID.sena), '#35 以前のセーブ（winsB6 9）：そのとき出ていた相手は残る');
}

// #3 下取り：外して手元に置いた純正パーツも引く。売ってしまった分は売値を下取り価格から引く
{
  const st = SV.newGameState();
  const id = 'WRX-IMP', stock = { ...CARS[id].stock };
  for (const pid of Object.values(stock)) if (pid) SV.addPart(st, pid);
  const muf = stock.muffler; st.garage.push({ carId: id, year: 2012, km: 30000, equipped: { ...stock, muffler: 'muf_sport' } }); SV.addPart(st, 'muf_sport');
  const q = DL.tradeInQuote(st, 1), had = st.owned[muf];
  DL.tradeIn(st, 1);
  ok(q.deduct === 0 && st.owned[muf] === had - 1 && st.owned.muf_sport === 1, `#3 外した純正マフラー（予備）も引き取る（${had} → ${st.owned[muf]}）・社外マフラーは残る`);
  const st2 = SV.newGameState();
  for (const pid of Object.values(stock)) if (pid) SV.addPart(st2, pid);
  st2.garage.push({ carId: id, year: 2012, km: 30000, equipped: { ...stock, muffler: 'muf_sport' } }); SV.addPart(st2, 'muf_sport');
  st2.owned[muf]--; // 外した純正マフラーを売ってしまった
  const q2 = DL.tradeInQuote(st2, 1);
  ok(q2.deduct === DL.partSellValue(PART_BY_ID[muf]) && q2.price === q2.base - q2.deduct, `#3 売ってしまった純正パーツの売値 ${q2.deduct} を引く`);
}

// #4 スペシャルカー：買ってチューニングパーツを売ると、同じ車を純正で買うより安くなる（裁定）がない。下取りまでしても得をしない
{
  let n = 0, worst = -Infinity, bad = 0, worstT = -Infinity;
  for (const shop of ['west', 'east', 'yoko', 'nring']) for (let per = 0; per < 60; per++) {
    const st = SV.newGameState(); st.wins = per; st.losses = per;
    const L = DL.dealerStock(shop, st).special;
    if (!L) continue;
    n++;
    const sell = L.extras.reduce((a, pid) => a + DL.partSellValue(PART_BY_ID[pid]), 0);
    const net = L.price - sell; // パーツを売ったあとの、車だけの値段
    worst = Math.max(worst, L.carPrice - net); if (net <= L.carPrice) bad++;
    const b = SV.newGameState(); for (const pid of Object.values(L.equipped)) if (pid) SV.addPart(b, pid);
    b.garage.push({ carId: L.carId, year: L.year, km: L.km, equipped: { ...L.equipped } });
    worstT = Math.max(worstT, DL.tradeIn(b, 1) + sell - L.price);
  }
  ok(n > 20 && bad === 0 && worstT < 0, `#4 スペシャルカー ${n}台：パーツを売った後の車の値段は、同じ車の純正の値段より最小でも ${(-worst).toLocaleString()}円 高い・下取りまでしても最も得で ${worstT.toLocaleString()}円`);
  ok(DL.SPECIAL_K >= 0.5, `#4 価格はパーツ価値の ${Math.round(DL.SPECIAL_K * 100)}% 以上`);
}

// #38 第五部：テスト走行日・予備エンジンは所持金が足りれば所持金から
{
  const st = SV.newGameState(); st.money = 5000000; const T = TM.teamState(st); T.fund = 30000000;
  SC.startSchedule(st); st.sched.week = 3;
  const f0 = T.fund, out = SC.autoAction(st, 'testday', () => 0.5);
  ok(st.money === 5000000 - SC.TESTDAY_COST && T.fund === f0 && out.money === -SC.TESTDAY_COST && out[0].includes('所持金から'), '#38 テスト走行日：所持金から');
  st.money = 100; const f1 = T.fund; const out2 = SC.autoAction(st, 'testday', () => 0.5);
  ok(st.money === 100 && T.fund === f1 - SC.TESTDAY_COST && out2.fund === -SC.TESTDAY_COST, '#38 所持金が足りなければ参戦資金から');
  ok(TM.moneyUses(st).some((l) => l.includes('テスト走行日')), '#38 所持金の使い道の一覧');
}

// #13 SP の減り方（base 0.5・perM 0.04、壁 ×0.6）・#14 入れ替わりの数え方
{
  ok(Math.abs(RB.spDrain(20) - (0.5 + 0.04 * 20)) < 1e-9 && RB.spDrain(2) === 0, `#13 差 20m で ${RB.spDrain(20).toFixed(2)}%/秒`);
  ok(Math.abs(RB.spWall(100 / 3.6) - 0.6 * (2 + 0.013 * (100 / 3.6) ** 2)) < 1e-9, `#13 100km/h の壁 −${RB.spWall(100 / 3.6).toFixed(1)}%`);
  const bt = { gap: -10, spP: 100, spR: 100 };
  RB.spStep(bt, 0.1); bt.gap = 10; const r = RB.spStep(bt, 0.1); bt.gap = -10; RB.spStep(bt, 0.1);
  ok(r.swap === 1 && bt.swaps === 2, '#14 前後の入れ替わりを数える');
  const S = TM.battleStats({ log: [{ kind: 'battle', how: 'sp', dur: 50, swaps: 1 }, { kind: 'battle', how: 'sp', dur: 30, swaps: 0 }, { kind: 'battle', how: 'sp', dur: 70, swaps: 0 }, { kind: 'battle', how: 'finish', win: true, passed: 1 }, { kind: 'battle', how: 'two', win: true, passed: 0, two: 1 }, { kind: 'battle', how: 'two', win: false, two: 1, draw: 1 }] });
  ok(S.sp === 3 && S.med === 50 && Math.abs(S.inBand - 2 / 3) < 1e-9 && S.passWins === 1 && S.wins === 2 && S.two === 2 && S.draws === 1, '#14 チーム画面の集計（時間の中央値・45〜90秒・抜いて勝った・2本勝負・引き分け）');
  // #36 抜き返し：抜かれた直後は（この先にコーナーがあるブレーキの区間で）速さを上げ、空いている側へ並びにいき、後流に食らいつく（tow）。
  // 前にいて迫られたら相手の側へ寄る（蛇行しない）
  const n = 40, path = { open: false, curv: Float64Array.from({ length: n }, (_, i) => (i >= 6 && i < 12 ? 0.02 : 0)), lseg: new Float64Array(n).fill(5) }; // 30m 先に右コーナー
  const c = {}; const a = RB.spCraft(c, 0.1, { gap: 5, latMe: 0, latOpp: 0.5, hw: 5.5, v: 30, swap: -1, W: 1.8, path, i: 0 });
  const d1 = RB.spCraft({}, 0.1, { gap: -8, latMe: 1, latOpp: -2, hw: 5.5, v: 30, swap: 0, W: 1.8 });
  const slow = RB.spCraft({}, 0.1, { gap: 5, latMe: 0, latOpp: 0, hw: 5.5, v: 10, swap: -1, W: 1.8 });
  ok(a.boost > 1 && a.tow > 0 && a.spAttack && a.holdLat != null && Math.abs(a.holdLat - 0.5) >= 1.8 && d1.holdLat < 0 && slow.boost === 1 && slow.holdLat == null && !slow.tow, '#36 抜き返し（攻め・守り・低速では何もしない）');
}

// #17・#37 2本勝負：本当の先行・後追い。同点は3本目、3本目も引き分けなら引き分け
{
  const F = 30;
  const j = (run, gap) => RM.judgeRun(run, gap, F).score;
  ok(j(1, 40) === 1 && j(1, 10) === 0 && j(1, -5) === -1 && j(2, 5) === 1 && j(2, -10) === 0 && j(2, -40) === -1, '#37 先行は引き離せば勝ち・抜かれたら負け、後追いは抜けば勝ち・離されなければ引き分け');
  const O = (...s) => RM.twoRunOutcome(s.map((score) => ({ score })));
  ok(O(1, 0).win && !O(-1, 0).win && !O(-1, 0).more && O(1, -1).more && O(0, 0).more && O(1, -1, 1).win && O(1, -1, 0).draw && O(0, 0, -1).win === false && !O(0, 0, -1).draw, '#17 合計で決着・0 なら3本目・3本目も引き分けなら引き分け');
  ok(RM.followGapFor(120) === 25 && RM.followGapFor(300) === 50 && RM.followGapFor(200) === 40, `#37 ついていった差 ${RM.followGapFor(120)}〜${RM.followGapFor(300)}m`);
}

// #21 24時間の再開：過ぎた無線をまとめて流さない
{
  const tl = SC.evoTimeline({ pos: 4, classN: 12 }, 10);
  const R = SC.evoResume(tl, 6);
  ok(R.now && R.now.lap <= 6 && R.rest.every((x) => x.lap > 6) && R.rest.length + tl.filter((x) => x.lap <= 6).length === tl.length, `#21 6周目から再開：今の状況 1件（${R.now?.lap}周目の無線）、これから ${R.rest.length}件`);
  ok(SC.evoResume(tl, 0).now === null && SC.evoResume(tl, 0).rest.length === tl.length, '#21 最初からなら全部これから');
}

console.log(fails ? `${fails} failed` : 'all ok');
process.exit(fails ? 1 : 0);
