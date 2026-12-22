// 第五部のスケジュール（src/data/schedule.js）の確認
import * as SC from '../src/data/schedule.js';
import { TEST_BY_ID, licState } from '../src/data/licenses.js';
import { teamState, FUND_GOAL } from '../src/data/team.js';
let fails = 0;
const SC_CAR = (await import('../src/data/cars.js')).CARS['86-GR'].stock;
const ok = (c, m) => { if (!c) { fails++; console.log('NG', m); } else console.log('ok', m); };
const mk = (fund, ic = true) => { const st = { team: { fund, open: true } }; teamState(st); licState(st); if (ic) licState(st).granted.IC = 'x'; return st; }; // 国際C-C は取ってある（期日のテストは下で別に）
let rs = 1; const rand = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };

let st = mk(FUND_GOAL);
ok(SC.startSchedule(st) && SC.weekLabel(st.sched.week) === '12月第1週', '12月第1週から始まる');
const ids = SC.weekActions(st).map((x) => x.a.id);
ok(ids.includes('race') && ids.includes('license') && !ids.includes('license_de') && !ids.includes('practice'), '日本の週の行動');
ok(/鈴鹿のあと/.test(SC.weekActions(st).find((x) => x.a.id === 'evo').why) && !SC.weekActions(st).some((x) => x.a.id === 'noa') && !SC.noaActs(st.sched), 'エボの製作・ノアの行動はノアの参戦の話（鈴鹿のあと）から');
ok(SC.scheduleTestLock(st, TEST_BY_ID['IC-01']), '国際C-Cはライセンスの週だけ');
SC.chooseAction(st, 'license');
ok(!SC.scheduleTestLock(st, TEST_BY_ID['IC-01']), 'ライセンスの週は国際C-Cを受けられる');
ok(SC.scheduleTestLock(st, TEST_BY_ID['NLS-01']), 'NLS は決まった週だけ');
SC.advanceWeek(st, rand);
ok(SC.fixedAt(st.sched.week)?.id === 'suzuka' && SC.weekLabel(st.sched.week) === '12月第2週', '12月第2週：鈴鹿の1時間耐久（固定）');
ok(SC.chooseAction(st, 'suzuka').drive && !SC.chooseAction(st, 'sales'), '鈴鹿の週は行動を選べない');
ok(SC.finishDrive(st).some((l) => l.includes('出なかった')), '出走しないまま週を終えられる');
ok(SC.weekYear(1, 0) === 2026 && SC.weekYear(1, 14) === 2027 && SC.weekYear(2, 0) === 2027, '年（2026年12月〜2027年5月）');
ok(SC.NLS1_WEEK === 14 && SC.weekLabel(SC.NLS1_WEEK) === '3月第3週' && SC.tripAt(14)?.n === 3 && !SC.tripAt(13), 'NLS 第1戦は3月第3週（2027年3月20日）。3回目のドイツ行きもそこから');
let r = SC.advanceWeek(st, rand);
ok(st.sched.noaCF && st.sched.noaCF.raised === SC.NOA_CF.first && !st.sched.noaCF.seen && r.lines.some((l) => l.includes('ダイチ')), '鈴鹿の週を終えると、ノアの第二次クラウドファンディング（最初の支援者はダイチ）');
ok(!SC.weekActions(st).find((x) => x.a.id === 'evo').ok && !/鈴鹿/.test(SC.weekActions(st).find((x) => x.a.id === 'evo').why || '') || SC.whereNow(st) === 'de', 'ノアの参戦のあと：エボは資金の条件だけ');
ok(r.to === 'de' && SC.fixedAt(st.sched.week)?.id === 'scout', '12月第3週：1回目のドイツ行き（下見）');
r = SC.advanceWeek(st, rand);
ok(r.from === 'de' && r.to === 'jp', '帰国');
// 2クラスの資金
teamState(st).fund = SC.twoClassNeed() + 2000000;
SC.chooseAction(st, 'evo', rand);
ok(st.sched.evo.build === 1 && teamState(st).fund === SC.twoClassNeed() + 1000000, 'エボの製作 1週');
ok(SC.noaActs(st.sched) && SC.noaWeekActions(st).find((x) => x.a.id === 'noa_race').ok, 'ノアの行動：日本の週はレースにも出られる');
ok(SC.tripNo(2) === 1 && SC.tripNo(9) === 2 && SC.tripNo(14) === 3 && SC.tripNo(5) === 0, '何回目のドイツ行きか');
ok(SC.setNoaAction(st, 'noa_sponsor') && st.sched.noaAct === 'noa_sponsor', 'ノアの行動を選ぶ');
ok(!SC.noaWeekActions(st).find((x) => x.a.id === 'noa_engineer').ok, 'エンジニア探しは S504 のあとから');
SC.startNoaEng(st.sched);
ok(SC.noaWeekActions(st).find((x) => x.a.id === 'noa_engineer').ok && !SC.hasEngineer(st.sched), 'S504 のあと：エンジニアを探せる');
let f0 = 0, cfLines = [], noaPlan = ['noa_engineer', 'noa_race', 'noa_engineer', 'noa_tune', 'noa_engineer'];
while (st.sched.week < SC.PAY_WEEK) { if (st.sched.week === SC.PAY_WEEK - 1) f0 = teamState(st).fund; if (st.sched.week > 3) SC.setNoaAction(st, noaPlan.shift() || 'noa_cf'); const x = SC.advanceWeek(st, rand); cfLines.push(...x.lines); }
const C = st.sched.noaCF;
console.log('ノアの第二次CF', C.backers, '人', C.raised, '円'); console.log(cfLines.filter((l) => !l.startsWith('ノアの第二次')).join('\n'));
ok(C.closed && cfLines.filter((l) => l.startsWith('ノア：')).length === SC.PAY_WEEK - 3 && cfLines.some((l) => l.includes('終了')), 'ノアは参戦の話のあと毎週行動し、出発前にクラウドファンディングを締める');
ok(cfLines.some((l) => /台中|リタイア/.test(l)) && cfLines.some((l) => l.includes('（ノアとカルマ')) && r.lines.some((l) => l.includes('自分で決めた')), 'ノアのレース・チューニング・自分で決めた週');
ok(SC.noaPop(st.sched) > SC.NOA_POP0, 'ノアの人気は行動で上がる');
{ const S3 = { noaCF: { seen: true, closed: false }, week: SC.NOA_DRIVE.week }; ok(SC.noaDriveDue(S3) && !SC.noaDriveDue({ ...S3, week: SC.NOA_DRIVE.week - 1 }) && !SC.noaDriveDue({ ...S3, noaDrive: true }), '1月第3週を終えると S505（鬼気迫るノア）'); }
{ // 観戦したノアのレースは、実際の順位が結果になる
  const s2 = structuredClone(st); s2.sched.week = 12; s2.sched.noaAct = 'noa_race'; s2.sched.noaCF.closed = true;
  ok(SC.noaWatchDue(s2) && SC.noaRaceTrack(s2.sched) === SC.noaRaceTrack(s2.sched), '観戦するか聞く週・コースは一度決めたら同じ');
  s2.sched.noaWatch = { w: 12, ran: true, pos: 2, classN: 7, track: '筑波' };
  ok(!SC.noaWatchDue(s2), '観戦したあとは聞かない');
  const r2 = SC.resolveNoa(s2, 12, rand);
  ok(r2.lines.some((l) => l.includes('筑波のサーキットレース（エボ・観戦）：7台中 2位') && l.includes('500,000')), '観戦した順位と賞金');
}
ok(SC.hasEngineer(st.sched) && cfLines.some((l) => l.includes('エンジニアが見つかった')), 'エンジニアは3回目までに見つかる');
{ const S2 = structuredClone(st.sched), e0 = SC.evoScore(S2); S2.noaEng.found = false; ok(e0 > SC.evoScore(S2), 'エンジニアがいるとエボのレースが強い'); }
ok(st.sched.twoClass == null && st.sched.carPaid && st.sched.miscPaid[8] && !st.sched.lucasPaid, '2月：車両・毎月の諸経費は払った。エボの参戦は2月第4週の終わりに決める');
ok(SC.whereNow(st) === 'de' && SC.weekActions(st).some((x) => x.a.id === 'license_de'), '2回目のドイツ行き');
SC.chooseAction(st, 'cf', rand);
ok(teamState(st).cf && teamState(st).cf.backers > 0, 'クラウドファンディングの広報');
SC.advanceWeek(st, rand); SC.advanceWeek(st, rand);
// A9：難易度ごとの失敗の重さ（DMSB Permit なしで2月第4週を終える）
{
  const b = structuredClone(st); b.diff = 'beginner'; const f0 = teamState(b).fund, w0 = b.sched.week;
  const rb = SC.advanceWeek(b, rand);
  ok(!rb.fail && rb.retry && b.sched.week === w0 && b.sched.year === 1 && teamState(b).fund === f0 - SC.FAIL_STAGES[w0].fee, `ビギナー：同じ週をやり直し（費用 ${SC.FAIL_STAGES[w0].fee / 10000}万円）`);
  const noa0 = b.sched.noa, evo0 = JSON.stringify(b.sched.evo);
  ok(b.sched.cur?.retry && b.sched.cur.action === 'license_de' && !SC.weekActions(b).some((x) => x.ok && x.a.id === 'cf'), 'ビギナー：やり直しの週はその試験だけ（広報などは選べない）');
  b.sched.noaAct = 'noa_practice'; SC.advanceWeek(b, rand);
  ok(b.sched.noa === noa0 && JSON.stringify(b.sched.evo) === evo0, 'ビギナー：やり直しでノアの行動は進まない（週を増やせない）');
  { const d = structuredClone(st); d.diff = 'standard'; d.sched.debt = [{ name: 'テスト', amount: 12345 }]; SC.advanceWeek(d, rand); ok(d.sched.debt?.some((x) => x.name === 'テスト'), 'スタンダード：失敗しても未払いは消えない'); }
  { const h = structuredClone(st); h.diff = 'standard'; h.sched.week = SC.H24_WEEK; licState(h).tests['NLS-01'] = { medal: 'bronze', tries: 1 }; licState(h).tests['NLS-02'] = { medal: 'bronze', tries: 1 }; licState(h).tests['24H-01'] = { medal: 'bronze', tries: 1 }; delete licState(h).suspendRun;
    const rh = SC.advanceWeek(h, rand); ok(rh.stage && h.sched.week === SC.H24_WEEK - 1 && licState(h).tests['24H-01'] && licState(h).tests['NLS-02'], 'スタンダード：24時間で失敗 → 翌年5月第3週から。予選・NLS の記録は残る（決勝だけ走り直し）'); }
  const sd = structuredClone(st); sd.diff = 'standard'; const f1 = teamState(sd).fund;
  const rs = SC.advanceWeek(sd, rand);
  ok(rs.fail && rs.stage && sd.sched.state === 'season' && sd.sched.year === 2 && sd.sched.week === SC.FAIL_STAGES[w0].from && licState(sd).granted.IC && sd.sched.twoClass == null, 'スタンダード：翌年、その段階（2回目のドイツ行き）から。ライセンスは残る・エボの参戦は決め直し');
  ok(teamState(sd).fund < f1 && rs.lines.some((l) => l.includes('再エントリー費')), 'スタンダード：再エントリー費を払う');
  // 週の挑戦回数（リアル：3回）
  const rl = structuredClone(sd); rl.diff = 'real'; SC.chooseAction(rl, 'license_de', rand); const T = TEST_BY_ID['DPN-02'] || Object.values(TEST_BY_ID).find((t) => t.stage === 'DPN' && t.kind !== 'quiz');
  ok(!SC.scheduleTestLock(rl, T), 'リアル：最初は受けられる');
  const rec = (licState(rl).tests[T.id] ||= { tries: 0, passes: 0 }); rec.tries += 3;
  ok(/3回まで/.test(SC.scheduleTestLock(rl, T) || ''), 'リアル：同じ週に同じ試験は3回まで');
  const bb = structuredClone(rl); bb.diff = 'beginner'; ok(!SC.scheduleTestLock(bb, T), 'ビギナー：同じ週に何度でも');
}
st.diff = 'real';
r = SC.advanceWeek(st, rand);
ok(r.fail && st.sched.state === 'funding' && st.sched.year === 2, 'DMSB Permit が取れなければ翌年に持ち越し');
ok(SC.scheduleTestLock(st, TEST_BY_ID['NLS-01']) && !SC.scheduleTestLock(st, TEST_BY_ID['IC-01']), '集め直しのあいだ');
teamState(st).fund = 1000000;
ok(!SC.checkRefund(st), 'まだ資金が足りない');
teamState(st).fund = FUND_GOAL;
ok(SC.checkRefund(st) && st.sched.week === 0 && st.sched.evo.build >= 1 && teamState(st).fund === FUND_GOAL - SC.FIN.miscJp, '集め直したら12月から（エボの製作は残る。車両は買い直さない・12月の諸経費）');
// エボの結果
const top = { evo: { build: 5, tune: 5, rel: 3 }, noa: 8, noaEng: { found: true }, spare: true }, mid = { evo: { build: 5, tune: 3 }, noa: 5 }, low = { evo: { build: 5, tune: 0 }, noa: 0 };
const avg = (S) => { let s = 0, n = 0, w = 0; for (let i = 0; i < 400; i++) { const x = SC.evoRace(S, rand, 12, 24); if (x.pos) { s += x.pos; n++; if (x.pos === 1) w++; } } return { avg: s / n, win: w / 400 }; };
const A = avg(top), B = avg(low);
console.log('エボ 最高', A, '最低', B);
const M = avg(mid); console.log('エボ 以前の最大', M);
ok(A.win > 0.75 && M.win > 0.05 && M.win < 0.5 && B.win < 0.02 && B.avg > 6, 'エボの順位は製作・熟成・耐久テスト・ノアの練習で決まる（全部を最大にして約9割。以前の最大では届きにくい。A7）');
// NLS 第2戦の週までに製作が終わらないと取り下げ
st = mk(SC.twoClassNeed() + SC.FIN.car + 3 * SC.FIN.miscJp); SC.startSchedule(st);
while (st.sched.week < SC.NLS2_WEEK) { if (st.sched.week === 11) licState(st).granted.DPN = 'x'; if (st.sched.week === SC.NLS1_WEEK) licState(st).tests['NLS-01'] = { medal: 'bronze' }; st.sched.noaAct = 'noa_cf'; SC.advanceWeek(st, rand); }
licState(st).tests['NLS-02'] = { medal: 'bronze' };
r = SC.advanceWeek(st, rand);
ok(!r.fail && st.sched.twoClass === true && st.sched.evoOnly24, 'エボが NLS 第2戦に間に合わなければ、取り下げずに24時間だけに切り替え（A6）');
// 参戦資金の使い道：12月の車両・毎月の諸経費・3月のルーカス。2月第4週の終わりにエボの参戦（2台・24時間だけ・なし）
{
  const run = (fund0, upto, hook = (s) => { s.sched.noaAct = 'noa_practice'; s.sched.noa = 0; }) => { const s = mk(fund0); SC.startSchedule(s); s.sched.noaCF = { closed: true, seen: true, raised: 0, backers: 0, weeks: 0, found: [] }; s.sched.noaDrive = true; const L = [];
    while (s.sched.week < upto && s.sched.state === 'season') { if (s.sched.week === 11) licState(s).granted.DPN = 'x'; if (s.sched.week === SC.NLS1_WEEK) licState(s).tests['NLS-01'] = { medal: 'bronze' }; hook(s); L.push(...SC.advanceWeek(s, rand).lines); }
    return { s, L }; };
  let x = run(FUND_GOAL, 1);
  ok(teamState(x.s).fund === FUND_GOAL - SC.FIN.car - SC.FIN.miscJp, '12月の初め：ベースのレース車両 500万円・諸経費 100万円');
  x = run(FUND_GOAL, 15);
  ok(x.s.sched.lucasPaid && teamState(x.s).fund === FUND_GOAL - SC.FIN.car - 3 * SC.FIN.miscJp - SC.FIN.miscDe - SC.FIN.lucas && x.s.sched.twoClass === false && !x.s.sched.debt, '3月第3週の出発：ルーカスとの契約・渡航・滞在費 1,000万円（エボは出ない）');
  const at11 = (extra) => FUND_GOAL + extra; // 30M なら2月末に 2,200万円、86 の残り 1,600万円を除いて 600万円
  x = run(at11(14000000), 12);
  ok(x.s.sched.twoClass === true && !x.s.sched.evoOnly24 && x.L.some((l) => l.includes('2台')), '86 の分を除いて 2,000万円あれば NLS 第2戦から2台');
  x = run(at11(9000000), 12);
  ok(x.s.sched.twoClass === true && !x.s.sched.evoOnly24, '86 の分を除いて「契約・渡航 1,000万円＋残りの製作 500万円」あれば2台（A6：残りの費用で判定）');
  x = run(at11(5000000), 12);
  ok(x.s.sched.twoClass === false, '足りなければエボは出ない');
  x = run(at11(14000000), 12, (s) => { s.sched.noaAct = 'noa_practice'; s.sched.noa = 0; s.sched.evoPick = '24h'; });
  ok(x.s.sched.twoClass === true && x.s.sched.evoOnly24 && SC.evoScore(x.s.sched) < SC.evoScore({ ...x.s.sched, evoOnly24: false }), '「24時間だけ」を選べる（上位は難しい）');
  x = run(at11(14000000), 12, (s) => { s.sched.noaAct = 'noa_practice'; s.sched.noa = 0; s.sched.evoPick = 'none'; });
  ok(x.s.sched.twoClass === false && !x.s.sched.debt, '「出ない」を選べる（お金は払わない）');
  { const s2 = mk(FUND_GOAL); SC.startSchedule(s2); s2.sched.week = 12; s2.sched.twoClass = true; s2.sched.evo.build = 0; s2.sched.noaCF = { closed: true, seen: true }; ok(SC.evoDelayWarn(s2) == null && (s2.sched.week = 15, !!SC.evoDelayWarn(s2)), 'エボの製作が遅れていると警告'); }
  x = run(at11(0), 12);
  ok(x.s.sched.twoClass === false, '足りなければエボは出ない');
  // 払えない → 未払い。払い終わるまで資金集めだけ
  x = run(5500000, 1);
  ok(x.s.sched.debt?.length === 1 && SC.weekActions(x.s).filter((a) => a.ok).every((a) => SC.FUNDRAISE.includes(a.a.id)), '払えない：未払いになり、週の行動は資金集めだけ');
  teamState(x.s).fund += 3000000; x.s.sched.week = 1; const L2 = SC.advanceWeek(x.s, rand).lines;
  ok(!x.s.sched.debt && L2.some((l) => l.includes('未払い')), 'お金が入ったら未払いを払う');
}
// レース仕様の 86 のチューン（data/tune86.js）
{
  const TU = await import('../src/data/tune86.js');
  const { buildSpec } = await import('../src/physics/spec.js');
  const st2 = mk(FUND_GOAL); SC.startSchedule(st2);
  const S2 = st2.sched, T2 = teamState(st2);
  ok(!TU.tuneDue(S2), '12月第1週はチューンの週ではない');
  S2.week = 4; ok(TU.tuneDue(S2), '12月の終わり（1月第1週）に方向を選ぶ');
  const f0 = T2.fund; TU.chooseTune(S2, T2, 'power');
  ok(T2.fund === f0 - TU.TUNE_COST && TU.tuneOf(st2).power === 1 && !TU.tuneDue(S2), 'パワー重視：参戦資金から払って1回目');
  S2.week = 8; TU.chooseTune(S2, T2, null); ok(T2.fund === f0 - TU.TUNE_COST && !TU.tuneDue(S2), '見送り：お金は減らない');
  S2.week = 12; TU.chooseTune(S2, T2, 'stable');
  const b = buildSpec('86-GR', { ...SC_CAR }, null), t = TU.applyTune86(buildSpec('86-GR', { ...SC_CAR }, null), TU.tuneOf(st2));
  const ps = (n) => TU.tuneStats(TU.applyTune86(buildSpec('86-GR', { ...SC_CAR }, null), { power: n })).ps;
  const P = [0, 1, 2, 3, 4, 5].map(ps), inc = P.slice(1).map((x, i) => x - P[i]);
  console.log('パワー重視の出力', P.map((x) => x.toFixed(1)).join(' → '));
  ok(inc.every((d, i) => i === 0 || d < inc[i - 1]) && Math.abs(P[5] / P[0] - 1.255) < 0.01, 'パワー重視：上がり幅は回を重ねるほど小さく、5回で +25.5%');
  // B15：コーナリング重視も回を重ねるほど上がり幅が小さく（5回で +19.5%）、タイヤの減りが速くなる
  const C = [0, 1, 2, 3, 4, 5].map((n) => TU.applyTune86(buildSpec('86-GR', { ...SC_CAR }, null), { corner: n })), cinc = C.slice(1).map((x, i) => x.mu - C[i].mu);
  console.log('コーナリング重視のグリップ', C.map((x) => x.mu.toFixed(3)).join(' → '));
  ok(cinc.every((d, i) => i === 0 || d < cinc[i - 1]) && Math.abs(C[5].mu / C[0].mu - 1.195) < 0.001 && C[5].wearK > C[1].wearK && C[1].wearK > 1, 'コーナリング重視：上がり幅は回を重ねるほど小さく、5回で +19.5%、タイヤの減りが増える');
  const cmp = TU.tuneCompare(() => buildSpec('86-GR', { ...SC_CAR }, null), TU.tuneOf(st2));
  ok(cmp.power.ps > cmp.now.ps && cmp.corner.muI > cmp.now.muI && cmp.stable.fuel < cmp.now.fuel, '比較表：それぞれ選んだあとのスペック');
  ok(t._bore > b._bore && t.fuelK < 1 && t.dmgK < 1 && t.fatigueK < 1 && t.troubleK < 1 && t.mu === b.mu, '諸元：パワーは排気量、安定性は燃費・損傷・体力・トラブル');
}
// 目的と期日：国際C-C は2月第1週の終わり（2回目のドイツ行きの前）、DMSB Permit は2月末
{
  const s = mk(FUND_GOAL * 3, false); s.diff = 'real'; SC.startSchedule(s);
  ok(SC.GOALS.map((g) => g.by).join() === [SC.IC_WEEK, SC.DPN_WEEK, SC.NLS1_WEEK, SC.NLS2_WEEK, SC.H24_WEEK].join() && SC.weekLabel(SC.IC_WEEK) === '2月第1週' && SC.weekLabel(SC.DPN_WEEK) === '2月第4週', '目的の期日：国際C-C 2月第1週・DMSB 2月第4週・NLS・24時間');
  ok(SC.goalStatus(s)[0].next && SC.goalStatus(s)[0].left === SC.IC_WEEK, '最初の目的は国際C-C（あと8週）');
  let f = null;
  while (s.sched.state === 'season' && !f) { if (s.sched.week === SC.IC_WEEK) ok(/国際C-C/.test(SC.deadlineWarn(s) || ''), '2月第1週：国際C-C の期日の警告'); f = SC.advanceWeek(s, rand).fail; }
  ok(f && /国際C-C/.test(f) && s.sched.state === 'funding' && s.sched.year === 2, '国際C-C が無いまま2月第1週を終えるとシーズン終了（翌年に持ち越し）');
  const s2 = mk(FUND_GOAL * 3); SC.startSchedule(s2);
  while (s2.sched.week <= SC.IC_WEEK) SC.advanceWeek(s2, rand);
  ok(s2.sched.state === 'season' && SC.goalStatus(s2)[0].done && SC.goalStatus(s2)[1].next, '国際C-C があれば2回目のドイツへ。次の目的は DMSB Permit');
}

// 目的②：平均ラップの目安（記録 save.js の recordCircuitAvg）
{
  const { recordCircuitAvg } = await import('../src/save.js');
  const s3 = {};
  ok(SC.paceStatus(s3).every((r) => r.avg == null && !r.done) && SC.PACE_GOAL.target === 630, '目的②：記録がなければ未達成。ニュルの目安 10分30秒');
  ok(!recordCircuitAvg(s3, 'tsukuba_2000', [67.5, 66.9], { carId: 'gr86' }), '平均は3周から');
  recordCircuitAvg(s3, 'tsukuba_2000', [67.2, 66.8, 90.0, 66.9, 67.0], { carId: 'gr86' }); // 90 秒（ピットの周）は除く
  const r = SC.paceStatus(s3)[0];
  ok(Math.abs(r.avg - 66.975) < 1e-6 && r.done && r.gap < 0, '筑波の平均 1:06.975 は目安 1:07 を達成（ピットの周は除く）');
  ok(!recordCircuitAvg(s3, 'tsukuba_2000', [68, 68, 68], { carId: 'gr86' }) && s3.circuitAvg.tsukuba_2000.avg === 66.975, '遅い平均では更新しない');
}

// チームのドライバーの伸び（週の行動）。カケルの評価はライセンスの記録のまま
{
  const { teamRatings, driverRatings } = await import('../src/data/licenses.js');
  const s4 = mk(30000000); SC.startSchedule(s4); const me0 = JSON.stringify(driverRatings(s4));
  const z0 = teamRatings(s4).find((m) => m.name === 'ゼロ').v;
  s4.sched.cur = { action: 'license', done: true, att0: 0 }; ok(!SC.finishDrive(s4).some((l) => /安定性 \+1/.test(l)), '試験を受けなかった週は伸びない（A7）');
  licState(s4).stats.attempts = 1; s4.sched.cur = { action: 'license', done: true, att0: 0 }; const l1 = SC.finishDrive(s4);
  s4.sched.cur = { action: 'race', done: true }; SC.finishDrive(s4); // レースを走っていない週は伸びない
  s4.sched.cur = { action: 'race', done: true, lines: ['レース 3位'] }; SC.finishDrive(s4);
  s4.sched.cur = { action: 'practice', done: true, km: 3 }; SC.finishDrive(s4); // 15km 未満は伸びない
  s4.sched.cur = { action: 'practice', done: true, km: 20 }; SC.finishDrive(s4);
  s4.sched.cur = { action: 'sales', done: true }; SC.finishDrive(s4);
  const g = s4.teamGrow, z = teamRatings(s4).find((m) => m.name === 'ゼロ').v;
  ok(g.stable === 2 && g.manage === 1 && g.battle === 1 && g.speed === 2 && !g.safety, 'ライセンス：安定性+1・管理能力+1／レース：バトル+1・安定性+1（走った週だけ）／練習：スピード+2');
  ok(z.manage === z0.manage + 1 && z.battle === z0.battle + 1 && z.speed === Math.min(100, z0.speed + 2) && l1.some((l) => /安定性 \+1・管理能力 \+1/.test(l)), 'ゼロの評価に足される（100まで）・週の結果に出る');
  ok(JSON.stringify(driverRatings(s4)) === me0, 'カケルの評価は変わらない（ライセンスの記録から）');
}

// 不具合の修正の確認
{
  const TM = await import('../src/data/team.js');
  // BUG-1：クラウドファンディングを3弾とも終えた後の「広報」（例外にならない・資金は1回ずつ）
  const s5 = mk(30000000); SC.startSchedule(s5); const T5 = teamState(s5); T5.cfDone = TM.CF_ROUNDS.length;
  let err = null, adds = [];
  for (let i = 0; i < 4; i++) { try { const f0 = T5.fund; const o = SC.autoAction(s5, 'cf', rand); adds.push(T5.fund - f0 === o.fund && o.fund > 0); } catch (e) { err = e; } }
  ok(!err && adds.every(Boolean) && !T5.cf && T5.cfDone === TM.CF_ROUNDS.length, 'BUG-1：3弾とも終えた後の広報は例外なし・グッズ収入が毎週1回だけ入る');
  T5.cfDone = 5; TM.startCF(s5); ok(T5.cf.round === TM.CF_ROUNDS.length - 1 && /第3弾/.test(TM.finishCF(s5)), 'BUG-1：startCF の弾の番号は範囲内');
  // BUG-2：シーズン失敗の翌年もカルマのチューンを聞かれる
  const s6 = mk(30000000); SC.startSchedule(s6); s6.sched.tune86 = { power: 1, corner: 0, stable: 0, asked: { 3: 'power' }, log: [] };
  SC.failSeason(s6, 'test');
  ok(Object.keys(s6.sched.tune86.asked).length === 0 && s6.sched.tune86.power === 1, 'BUG-2：失敗の翌年は聞いた週の記録を消す（チューンの回数は残す）');
  // BUG-3：SP バトルの接戦・ちぎり勝ち
  const close = TM.playsOf({ kind: 'battle', win: true, how: 'sp', gap: 0, skill: 0.9, spLeft: 10 }).tags;
  const snap = TM.playsOf({ kind: 'battle', win: true, how: 'sp', gap: 99, skill: 0.9, spLeft: 70 }).tags;
  const plain = TM.playsOf({ kind: 'battle', win: true, how: 'sp', gap: 99, skill: 0.9, spLeft: 30 }).tags;
  ok(close.includes('接戦の決着') && snap.includes('ちぎり勝ち') && !plain.includes('ちぎり勝ち') && !plain.includes('接戦の決着'), 'BUG-3：SP バトルにも接戦・ちぎり勝ちが付く');
}

// B6：首都高・南横浜を開いた直後に出てくる相手は、勝利数に関係なく5人以下。再戦の賞金は 100%→50%→25%
{
  const SP = await import('../src/data/storyparts.js'), { ALL_RIVALS } = await import('../src/data/rivals.js'), RM = await import('../src/data/rivalmeta.js');
  const ns = [12, 21, 40].map((wins) => { const s = { wins, defeated: {}, prog: { v: 2, clues: {}, legacy: { haruna: true, shuto: true }, seenPart: 0 } }; return ALL_RIVALS.filter((r) => SP.SHUTO_GROUP.includes(r.area) && SP.rivalOpen(s, r)).length; });
  ok(ns.every((n) => n > 0 && n <= 5), `B6：首都高を開いた直後の相手 ${ns.join('・')}人（12・21・40勝）`);
  const r = ALL_RIVALS.find((x) => x.reward >= 100000);
  ok(RM.rematchReward({ defeated: {} }, r) === r.reward && RM.rematchReward({ defeated: { [r.id]: 1 } }, r) === Math.round(r.reward * 0.5 / 1000) * 1000 && RM.rematchReward({ defeated: { [r.id]: 5 } }, r) === Math.round(r.reward * 0.25 / 1000) * 1000, 'B6：再戦の賞金');
}
// B10：寄付（1区切り30万円まで）・下取り（相場の60%、乗っている車・最初の86は売れない）・★4/★5 パーツでチューン割引（最大半額）
{
  const TM = await import('../src/data/team.js'), DL = await import('../src/data/dealer.js'), TU = await import('../src/data/tune86.js'), SV = await import('../src/save.js');
  const st = SV.newGameState(); st.money = 1000000;
  const a = TM.donate(st, 500000), room0 = TM.donateRoom(st); TM.recordEvent(st, { kind: 'battle', win: true }); const room1 = TM.donateRoom(st);
  ok(a === TM.DONATE_CAP && room0 === 0 && room1 === TM.DONATE_CAP && st.money === 1000000 - a && TM.teamState(st).fund === a, `B10：寄付 ${a}、区切りの後 ${room1}`);
  const id = Object.keys(DL.MARKET)[0];
  st.garage.push({ carId: id, year: DL.MARKET[id].years[1], km: 1000, equipped: {} });
  const p = DL.tradeInPrice(st.garage[1]);
  ok(DL.tradeBlock(st, 0) && !DL.tradeBlock(st, 1) && p > 0 && p <= DL.MARKET[id].high * DL.TRADE_RATE, `B10：下取り ${id} ¥${p}`);
  const before = st.money, q = DL.tradeInQuote(st, 1); DL.tradeIn(st, 1);
  ok(st.garage.length === 1 && st.money === before + q.price && q.price === Math.max(0, p - q.deduct), 'B10：売ると所持金が増え（手元に無い純正パーツの売値を引く）、ガレージから消える');
  // 純正パーツは車と一緒に引き取る（残すと売却で二重に稼げる）。チューニングパーツは手元に残る
  {
    const cid = 'RX7-FC' in DL.MARKET ? 'RX7-FC' : id, stk = (await import('../src/data/cars.js')).CARS[cid].stock;
    const eq = { ...stk, muffler: 'muf_sport' };
    for (const pid of Object.values(eq)) if (pid) SV.addPart(st, pid);
    st.garage.push({ carId: cid, year: DL.MARKET[cid].years[1], km: 1000, equipped: eq });
    DL.tradeIn(st, st.garage.length - 1);
    const left = Object.entries(stk).filter(([, pid]) => pid && pid !== eq.muffler && (st.owned[pid] || 0) - (st.garage.some((g) => Object.values(g.equipped).includes(pid)) ? 1 : 0) > 0);
    ok(!left.length && (st.owned.muf_sport || 0) >= 1, `B10：下取りで純正パーツは残らない（残り ${left.map((x) => x[1]).join(',') || 'なし'}）・社外マフラーは残る`);
  }
  st.owned.sus_race = 3; st.owned.brk_big = 1;
  const D = TU.tuneDiscount(st), S = { week: 4 }, T = TM.teamState(st); T.fund = 2000000;
  TU.chooseTune(S, T, 'corner', st, true);
  ok(D.off === TU.DISCOUNT_MAX && T.fund === 2000000 - (TU.TUNE_COST - D.off) && D.parts.length === 2 && st.owned.sus_race === 2, `B10：チューン割引 −${D.off}（パーツ ${D.parts.map((x) => x.id).join('・')}）`);
}
// B11：24時間の決勝中にエボの状況が3回以上伝わる（完走・リタイアとも）。最後の無線は結果と同じ
{
  let minN = 99, okEnd = true;
  for (let seed = 1; seed < 200; seed++) for (const res of [{ pos: 1 + (seed % 12), classN: 12 }, { pos: null, classN: 12 }]) {
    const tl = SC.evoTimeline(res, seed); minN = Math.min(minN, tl.length);
    const last = tl[tl.length - 1]; if (last.pos !== res.pos) okEnd = false;
  }
  ok(minN >= 3 && okEnd, `B11：エボの無線 最少 ${minN} 回、最後は結果どおり`);
  ok(SC.evoBonus({ pos: 1 }) === 1000000 && SC.evoBonus({ pos: null }) === 0 && SC.evoAwards(1, { pos: 1 }).includes('称号「2クラス制覇」'), 'B11：NLS 第2戦のボーナス・24時間の称号');
}
if (fails) { console.log(fails, 'failed'); process.exit(1); }
