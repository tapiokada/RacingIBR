const ROOT = new URL('../../../../', import.meta.url).href;
const T = await import(ROOT + 'src/data/team.js');
const S = await import(ROOT + 'src/data/schedule.js');
const st = { team: { cfDone: 3, fund: 0, popularity: 10 }, sched: { week: 5 } };
T.teamState(st);
for (let i=0;i<6;i++){ try { const r = S.autoAction(st, 'cf'); console.log(i,'ok', r.join(' | ').slice(0,120)); } catch (e) { console.log(i,'ERR', e.message, 'fund', st.team.fund, 'cfDone', st.team.cfDone, 'cf', !!st.team.cf); } }
