const ROOT = new URL('../../../../', import.meta.url).href;
import { run, SC } from './sim.mjs';
const NOA_ORDER = ['noa_cf'];
const kPols = {
  race:  (st,w,where)=> w===3?'license': where==='jp'?'race':(w>=9&&w<=10?'license_de':'practice'),
  sales: (st,w,where)=> w===3?'license': where==='jp'?'sales':(w>=9&&w<=10?'license_de':'practice'),
  cf:    (st,w,where)=> w===3?'license': where==='jp'?'cf':(w>=9&&w<=10?'license_de':'cf'),
  evoFirst:(st,w,where,ok)=> w===3?'license': (where==='de'&&w>=9&&w<=10)?'license_de': ok.has('evo')?'evo': where==='jp'?'sales':'practice',
  salesThenEvo:(st,w,where,ok)=> w===3?'license': (where==='de'&&w>=9&&w<=10)?'license_de': (w>=12 && ok.has('evo'))?'evo': where==='jp'?'sales':'practice',
};
const nPols = {
  auto: ()=>null,
  cfThenPractice: (st,w)=> (st.sched.noaCF && !st.sched.noaCF.closed)?'noa_cf':'noa_practice',
  practiceFirst: (st,w)=> st.sched.noa<5?'noa_practice':'noa_tune',
  balanced: (st,w)=> { const S=st.sched; if(S.noaEng && !S.noaEng.found && SC.whereAt(w)==='jp') return 'noa_engineer'; if(S.noaCF&&!S.noaCF.closed) return 'noa_cf'; if(S.noa<5) return 'noa_practice'; return 'noa_tune'; },
  race: (st,w)=> SC.whereAt(w)==='jp'?'noa_race':'noa_practice',
};
for (const sp of ['top','mid','low']) for (const [kn,k] of Object.entries(kPols)) for (const [nn,n] of Object.entries(nPols)) {
  const rs=[]; for(let i=0;i<20;i++) rs.push(run(sp,k,n));
  const f=rs.filter(r=>r.fail).length; const ok=rs.filter(r=>!r.fail);
  const avg=(k)=> (ok.reduce((a,r)=>a+(+r[k]||0),0)/ok.length).toFixed(2);
  const two=ok.filter(r=>r.twoClass&&!r.only24).length, o24=ok.filter(r=>r.only24&&r.twoClass).length;
  console.log(sp.padEnd(4),kn.padEnd(13),nn.padEnd(15),'dec', ['full','24','no'].map(d=>ok.filter(r=>r.decided===d).length).join('/'),'final2',ok.filter(r=>r.twoClass).length,'cfX',avg('cfCrash'),'| build',avg('build'),'tune',avg('tune'),'noa',avg('noa'),'score',avg('score'),'h24avg',avg('h24avg'),'win',avg('h24win'),'spare11',avg('spare11'),'end',avg('endFund'),'noaCF',avg('noaCF'),'debtW',avg('debtWeeks'));
}
