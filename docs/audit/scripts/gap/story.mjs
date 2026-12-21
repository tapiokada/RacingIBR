import { EVENT_QUESTS } from '../../../../src/data/eventquests.js';
let tot=0; const rows=[];
for (const q of EVENT_QUESTS) { const c = q.paras.join('').length; tot+=c; rows.push(`${q.id} ${q.type} ${q.paras.length}段 ${c}字 ${q.title}`); }
console.log(rows.join('\n')); console.log('total chars', tot, 'avg', Math.round(tot/EVENT_QUESTS.length), 'read min @500字/分', Math.round(tot/500));
const t = {}; for (const q of EVENT_QUESTS) { t[q.type]=(t[q.type]||0)+1 } console.log(t);
const e18 = EVENT_QUESTS.find(q=>q.id==='EQ018'); console.log('EQ018 ノア出現段', e18.paras.filter(p=>p.includes('ノア')).length);
for (const id of ['EQ001','EQ002','EQ003','EQ004','EQ005','EQ006','EQ007','EQ008','EQ009','EQ011','EQ012','EQ013','EQ014','EQ016','EQ017','EQ018']) { const q=EVENT_QUESTS.find(x=>x.id===id); const n=q.paras.filter(p=>p.includes('ノア')).length; if(n) console.log(id,'ノア',n); }
