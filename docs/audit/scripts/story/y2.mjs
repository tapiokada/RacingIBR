const ROOT = new URL('../../../../', import.meta.url).href;
const SC=await import(ROOT + 'src/data/schedule.js'); const TM=await import(ROOT + 'src/data/team.js'); const TU=await import(ROOT + 'src/data/tune86.js'); const {licState}=await import(ROOT + 'src/data/licenses.js');
const st={team:{fund:3e7,open:true}}; TM.teamState(st); licState(st); SC.startSchedule(st); const S=st.sched;
licState(st).granted.IC='x';
while(S.week<5){ if(TU.tuneDue(S)) TU.chooseTune(S,TM.teamState(st),null); SC.chooseAction(st, SC.fixedAt(S.week)?SC.fixedAt(S.week).id:'sales'); SC.advanceWeek(st); }
console.log('y1 week',S.week,'asked',JSON.stringify(S.tune86.asked));
SC.failSeason(st,'test'); TM.teamState(st).fund=3e7; SC.checkRefund(st);
while(S.week<5){ if(TU.tuneDue(S)) console.log('y2 tuneDue at',S.week); SC.chooseAction(st, SC.fixedAt(S.week)?SC.fixedAt(S.week).id:'sales'); SC.advanceWeek(st); }
console.log('y2 week',S.week,'year',S.year,'tuneDue ever? see above; noaCF closed?',S.noaCF?.closed, 'noaCF exists', !!S.noaCF, 'evo', JSON.stringify(S.evo));
