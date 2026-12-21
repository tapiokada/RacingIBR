const ROOT = new URL('../../../../', import.meta.url).href;
const S = await import(ROOT + 'src/data/schedule.js');
for (const eng of [false,true]) for (const only of [false,true]) {
const st = { evo:{build:5,tune:3}, noa:5, evoOnly24: only };
if (eng) st.noaEng = {found:true};
let w=0,n=20000,dnf=0; for(let i=0;i<n;i++){const r=S.evoRace(st,Math.random,12,24); if(!r.pos)dnf++; else if(r.pos===1)w++;}
console.log({eng, only, score:S.evoScore(st), win:w/n, dnf:dnf/n});
}
