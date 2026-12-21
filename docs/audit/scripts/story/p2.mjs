const ROOT = new URL('../../../../', import.meta.url).href;
import { run, SC } from './sim.mjs';
const k=(st,w,where,ok)=> w===3?'license': (where==='de'&&w>=9&&w<=10)?'license_de': (w>=12 && ok.has('evo'))?'evo': where==='jp'?'race':'practice';
const nb=(st,w)=> { const S=st.sched; if(S.noaEng && !S.noaEng.found && SC.whereAt(w)==='jp') return 'noa_engineer'; if(S.noaCF&&!S.noaCF.closed) return 'noa_cf'; if(S.noa<5) return 'noa_practice'; return 'noa_tune'; };
for (const pop of [0,30,100,300]) for (const sp of ['low','top']) { const rs=[]; for(let i=0;i<30;i++) rs.push(run(sp,k,nb,{pop})); const avg=(x)=>(rs.reduce((a,r)=>a+(+r[x]||0),0)/rs.length).toFixed(1);
 console.log('pop',pop,sp,'dec',['full','24','no'].map(d=>rs.filter(r=>r.decided===d).length).join('/'),'spare11',avg('spare11'),'noaCF',avg('noaCF'),'end',avg('endFund'),'h24avg',avg('h24avg'),'win',avg('h24win')); }
// minimal: Kakeru only race, Noa default; how much would we lose if fund starts 30M and no sponsors?
