// 第五部のスケジュール（src/data/schedule.js）の確認
import * as SC from '../src/data/schedule.js';
import { TEST_BY_ID, licState } from '../src/data/licenses.js';
import { teamState, FUND_GOAL } from '../src/data/team.js';
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('NG', m); } else console.log('ok', m); };
const mk = (fund) => { const st = { team: { fund, open: true } }; teamState(st); licState(st); return st; };
let rs = 1; const rand = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };

let st = mk(FUND_GOAL);
ok(SC.startSchedule(st) && SC.weekLabel(st.sched.week) === '12月第1週', '12月第1週から始まる');
const ids = SC.weekActions(st).map((x) => x.a.id);
ok(ids.includes('race') && ids.includes('license') && !ids.includes('license_de') && !ids.includes('practice'), '日本の週の行動');
ok(!SC.weekActions(st).find((x) => x.a.id === 'evo').ok, '出発前は 86 のエントリー費を残す（エボを作れない）');
ok(SC.scheduleTestLock(st, TEST_BY_ID['IC-01']), '国際C-Cはライセンスの週だけ');
SC.chooseAction(st, 'license');
ok(!SC.scheduleTestLock(st, TEST_BY_ID['IC-01']), 'ライセンスの週は国際C-Cを受けられる');
ok(SC.scheduleTestLock(st, TEST_BY_ID['NLS-01']), 'NLS は決まった週だけ');
SC.advanceWeek(st, rand);
let r = SC.advanceWeek(st, rand);
ok(r.to === 'de' && SC.fixedAt(st.sched.week)?.id === 'scout', '12月第3週：1回目のドイツ行き（下見）');
r = SC.advanceWeek(st, rand);
ok(r.from === 'de' && r.to === 'jp', '帰国');
// 2クラスの資金
teamState(st).fund = SC.twoClassNeed() + 2000000;
SC.chooseAction(st, 'evo', rand);
ok(st.sched.evo.build === 1 && teamState(st).fund === SC.twoClassNeed() + 1000000, 'エボの製作 1週');
while (st.sched.week < SC.PAY_WEEK) SC.advanceWeek(st, rand);
ok(st.sched.twoClass === true && teamState(st).fund === 1000000, '2月第2週の出発で2台ぶんのエントリー費を払う');
ok(SC.whereNow(st) === 'de' && SC.weekActions(st).some((x) => x.a.id === 'license_de'), '2回目のドイツ行き');
SC.chooseAction(st, 'cf', rand);
ok(teamState(st).cf && teamState(st).cf.backers > 0, 'クラウドファンディングの広報');
SC.advanceWeek(st, rand); SC.advanceWeek(st, rand);
r = SC.advanceWeek(st, rand);
ok(r.fail && st.sched.state === 'funding' && st.sched.year === 2, 'DMSB Permit が取れなければ翌年に持ち越し');
ok(SC.scheduleTestLock(st, TEST_BY_ID['NLS-01']) && !SC.scheduleTestLock(st, TEST_BY_ID['IC-01']), '集め直しのあいだ');
ok(!SC.checkRefund(st), 'まだ資金が足りない');
teamState(st).fund = FUND_GOAL;
ok(SC.checkRefund(st) && st.sched.week === 0 && st.sched.evo.build === 1, '集め直したら12月から（エボの製作は残る）');
// エボの結果
const top = { evo: { build: 5, tune: 3 }, noa: 5 }, low = { evo: { build: 5, tune: 0 }, noa: 0 };
const avg = (S) => { let s = 0, n = 0, w = 0; for (let i = 0; i < 400; i++) { const x = SC.evoRace(S, rand, 12, 24); if (x.pos) { s += x.pos; n++; if (x.pos === 1) w++; } } return { avg: s / n, win: w / 400 }; };
const A = avg(top), B = avg(low);
console.log('エボ 最高', A, '最低', B);
ok(A.win > 0.4 && B.win < 0.02 && B.avg > 6, 'エボの順位は製作・熟成・ノアの練習で決まる');
// NLS 第2戦の週までに製作が終わらないと取り下げ
st = mk(SC.twoClassNeed()); SC.startSchedule(st);
while (st.sched.week < SC.NLS2_WEEK) { if (st.sched.week === 11) licState(st).granted.DPN = 'x'; if (st.sched.week === SC.NLS1_WEEK) licState(st).tests['NLS-01'] = { medal: 'bronze' }; SC.advanceWeek(st, rand); }
licState(st).tests['NLS-02'] = { medal: 'bronze' };
r = SC.advanceWeek(st, rand);
ok(!r.fail && st.sched.twoClass === false, 'エボが間に合わなければ2台目は取り下げ');
if (fails) { console.log(fails, 'failed'); process.exit(1); }
