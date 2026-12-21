const ROOT = new URL('../../../../', import.meta.url).href;
const SC=await import(ROOT + 'src/data/schedule.js'); const TM=await import(ROOT + 'src/data/team.js'); const {licState}=await import(ROOT + 'src/data/licenses.js');
const st={team:{fund:3e7,open:true,cfDone:3}}; TM.teamState(st); licState(st); SC.startSchedule(st);
try { SC.chooseAction(st,'cf'); console.log('ok'); } catch(e){ console.log('CRASH:', e.message); }
