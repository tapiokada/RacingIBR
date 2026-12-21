const ROOT = new URL('../../../../', import.meta.url).href;
const TM=await import(ROOT + 'src/data/team.js'); const {licState}=await import(ROOT + 'src/data/licenses.js');
function sim(winRate, raceShare, penP, seed0){
  let s=seed0; const rnd=()=>{s=(s*16807)%2147483647; return s/2147483647;};
  const st={team:{open:true}, wins:15, losses:5}; const T=TM.teamState(st); const L=licState(st); L.granted.A='x'; L.granted.B='x';
  // medals: assume 20 bronze-ish
  let n=0; const firstSp={}; 
  while(T.fund<TM.FUND_GOAL && n<300){
    n++;
    if(!T.cf && T.cfDone<3) TM.startCF(st);
    for(const id of [...T.offers]) { if(T.sponsors.length<3){ TM.acceptOffer(st,id);} }
    // replace weakest if better offer: simple
    const race = rnd()<raceShare; const pen = rnd()<penP?1:0;
    if(race){ const pos = 1+Math.floor(rnd()*5); TM.recordEvent(st,{kind:'race',pos,n:8,grid:5,pen},{hasLic:()=>true,rand:rnd}); }
    else { const win=rnd()<winRate; if(win) st.wins++; else st.losses++; TM.recordEvent(st,{kind:'battle',win,how:'finish',gap:50,skill:0.9,pen},{hasLic:()=>true,rand:rnd}); }
  }
  return {n, sponsors:T.sponsors.map(c=>c.id).join(','), pop:Math.round(T.popularity), rank:TM.teamEval(st).rank, cf:T.cfDone};
}
for (const [w,r,p] of [[0.8,0.3,0.1],[0.6,0.2,0.3],[0.5,0.1,0.5],[0.9,0.5,0.05]]) { const xs=[1,2,3,4,5].map(i=>sim(w,r,p,i*7)); console.log(w,r,p, xs.map(x=>x.n).join(' '), xs[0]); }
