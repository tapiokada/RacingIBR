import { PARTS, CATEGORIES } from '../../../../src/data/parts.js';
import { ALL_RIVALS } from '../../../../src/data/rivals.js';
console.log('parts', PARTS.length, 'cats', CATEGORIES.length);
const keys=new Set(); PARTS.forEach(p=>Object.keys(p).forEach(k=>keys.add(k))); console.log([...keys].join(','));
const pr = PARTS.map(p=>p.price||0).sort((a,b)=>a-b); console.log('price min',pr[0],'med',pr[pr.length>>1],'max',pr.at(-1),'sum',pr.reduce((a,b)=>a+b,0));
const noDesc = PARTS.filter(p=>!p.desc && !p.note && !p.text); console.log('no desc', noDesc.length);
const byCat={}; for(const p of PARTS){(byCat[p.cat]||=[]).push(p)} for(const[c,ps] of Object.entries(byCat)) console.log(c, ps.length, ps.map(p=>`${p.name}:${(p.price/1e4)|0}万★${p.rank||''}`).join(' '));
const w = ALL_RIVALS.filter(r=>['west','east'].includes(r.area)).map(r=>r.reward); console.log('west/east reward avg', Math.round(w.reduce((a,b)=>a+b,0)/w.length));
