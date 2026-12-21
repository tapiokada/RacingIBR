const ROOT = new URL('../../../../', import.meta.url).href;
const T = await import(ROOT + 'src/data/team.js');
const S = await import(ROOT + 'src/data/schedule.js');
const st = { team: { cfDone: 3, fund: 0, popularity: 10 }, sched: { week: 5 } };
T.teamState(st);
try { const r = S.autoAction(st, 'cf'); console.log('ok', r); } catch (e) { console.log('ERR', e.message); }
