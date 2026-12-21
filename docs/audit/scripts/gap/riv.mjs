import { ALL_RIVALS as RIVALS, isBoss } from '../../../../src/data/rivals.js';
console.log('n', RIVALS.length);
const keys = new Set(); for (const r of RIVALS) Object.keys(r).forEach(k=>keys.add(k)); console.log([...keys].join(','));
const by = {};
for (const r of RIVALS) { const a = r.area || r.zone || r.spot || '-'; (by[a] ||= []).push(r); }
for (const [a, rs] of Object.entries(by)) {
  console.log(a, rs.length, 'skill', Math.min(...rs.map(r=>r.skill)).toFixed(3), Math.max(...rs.map(r=>r.skill)).toFixed(3), 'minWins', Math.min(...rs.map(r=>r.minWins)), Math.max(...rs.map(r=>r.minWins)), 'reward', Math.min(...rs.map(r=>r.reward)), Math.max(...rs.map(r=>r.reward)));
}
for (const r of RIVALS) console.log(r.id, r.area||'', r.minWins, r.skill, r.reward, r.car, isBoss(r.id)?'BOSS':'', r.sp? JSON.stringify(r.sp):'');
