const ROOT = new URL('../../../../', import.meta.url).href;
const R=ROOT + 'src/data/';
const SC = await import(R+'schedule.js');
const { licState } = await import(R+'licenses.js');
const TM = await import(R+'team.js');
const TU = await import(R+'tune86.js');
const { teamState, recordEvent } = TM;

let seed=1; const rnd=()=>{ seed=(seed*16807)%2147483647; return seed/2147483647; };

const SPONSOR_SETS = {
  top: ['grantz','wangan','kanto_oil'],
  mid: ['sokki','hinode','nextgear'],
  low: ['ramen','otsuka','sokki'],
};
function mk(spSet, fund=TM.FUND_GOAL, pop=100){
  const st={ team:{ fund, open:true, popularity: pop }, wins:40, losses:10 };
  teamState(st); const L=licState(st);
  const T=teamState(st);
  for (const id of SPONSOR_SETS[spSet]) T.sponsors.push({ id, start:0, renew:0, earned:0 });
  return st;
}
// kakeru policy: function(st, w, where) -> action id ; noa policy: function(st,w) -> id|null
function run(spSet, kPol, nPol, {racePos=3, tunes=5, pop=100, fund=TM.FUND_GOAL}={}){
  const st=mk(spSet, fund, pop); const L=licState(st);
  SC.startSchedule(st); const S=st.sched; const T=teamState(st);
  const ev={debtWeeks:0, minSpare:null, sales:0, races:0, cf:0, evoW:0};
  let fundAt11=null;
  while(S.state==='season'){
    const w=S.week;
    // tune prompt
    if (TU.tuneDue(S)) { const ok = !SC.debtOf(S) && T.fund>=TU.TUNE_COST && (TU.tuneSteps(TU.tuneOf(st))<tunes); TU.chooseTune(S,T, ok? (['corner','power','corner','power','stable'][TU.tuneSteps(TU.tuneOf(st))]) : null); }
    if (SC.debtOf(S)) ev.debtWeeks++;
    if (SC.noaActs(S)) { const n=nPol(st,w); if(n) SC.setNoaAction(st,n); }
    const F=SC.fixedAt(w);
    if (w===8) L.granted.IC='x';
    if (w===10) { L.granted.N='x'; L.granted.DPN='x'; }
    if (w===14) L.tests['NLS-01']={passes:1,medal:'bronze'};
    if (w===17) L.tests['NLS-02']={passes:1,medal:'bronze'};
    if (w===23) L.granted['24H']='x';
    if (F) { SC.chooseAction(st,F.id); }
    else {
      const ok=new Set(SC.weekActions(st).filter(x=>x.ok).map(x=>x.a.id));
      let a=kPol(st,w,SC.whereAt(w),ok);
      if(a==='cf' && T.cfDone>=3 && !T.cf){ ev.cfCrash=(ev.cfCrash||0)+1; a = SC.whereAt(w)==='jp'?'sales':'practice'; }
      if(!ok.has(a)) a = ok.has('race')?'race': ok.has('cf')?'cf':[...ok][0];
      const r=SC.chooseAction(st,a,rnd,()=>true);
      if (a==='race'){ ev.races++; S.cur.lines=['レース']; recordEvent(st,{kind:'race',pos:racePos,n:8,grid:5,pen:0},{hasLic:()=>true,rand:rnd}); S.cur.done=true; }
      if (a==='sales') ev.sales++; if(a==='cf') ev.cf++; if(a==='evo') ev.evoW++;
      // auto-renew sponsors offers: accept offers back if slot
      for (const id of [...T.offers]) if (T.sponsors.length<3) TM.acceptOffer(st,id);
    }
    SC.finishDrive(st);
    if (w===11) fundAt11 = T.fund - SC.cost86Left(S, 12);
    if (w===12) ev.decided = S.twoClass===true ? (S.evoOnly24?'24':'full') : 'no';
    const r=SC.advanceWeek(st,rnd);
    if (r.fail) return {fail:r.fail};
  }
  // expected evo
  let sum=0,win=0,dnf=0,N=2000; const S2=structuredClone(S);
  for(let i=0;i<N;i++){ const x=SC.evoRace(S2,Math.random,12,24); if(!x.pos) dnf++; else { sum+=x.pos; if(x.pos===1) win++; } }
  return { twoClass:S.twoClass, only24:!!S.evoOnly24, build:S.evo.build, tune:S.evo.tune, noa:S.noa, eng:SC.hasEngineer(S), score:+SC.evoScore(S).toFixed(2), h24avg:+(sum/(N-dnf)||0).toFixed(1), h24win:+(win/N).toFixed(2), dnf:+(dnf/N).toFixed(2), spare11: Math.round(fundAt11/1e4), endFund:Math.round(T.fund/1e4), noaCF:Math.round((S.noaCF?.raised||0)/1e4), ...ev };
}
export { run, SC, rnd };
