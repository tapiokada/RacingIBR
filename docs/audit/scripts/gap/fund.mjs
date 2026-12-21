import * as TM from '../../../../src/data/team.js';
import { TESTS } from '../../../../src/data/licenses.js';
const { teamState, recordEvent, acceptOffer, startCF, FUND_GOAL, SPONSOR_BY_ID, teamEval, MAX_SPONSORS } = TM;
function mulberry(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function run(prof, seed){
  const rand = mulberry(seed);
  const st = { wins: prof.preWins, losses: prof.preLoss, licenses: { tests: {}, granted: { B: true, A: true } } };
  // medals for B/A tests
  for (const t of TESTS.filter(t=>t.stage==='B'||t.stage==='A')) st.licenses.tests[t.id] = { medal: prof.medal };
  const T = teamState(st);
  // pre part4 log: 15 battles
  for (let i=0;i<15;i++) recordEvent(st, { kind:'battle', win: rand()<prof.bw, how:'sp', skill:0.9, pen: rand()<prof.penP?1:0 }, { rand });
  T.open = true; acceptOffer(st,'sokki');
  const hasLic = () => true;
  let n=0, quests=0;
  while (T.fund < FUND_GOAL && n < 400) {
    // accept best offers
    T.offers.sort((a,b)=>SPONSOR_BY_ID[b].per-SPONSOR_BY_ID[a].per);
    while (T.offers.length && T.sponsors.length < MAX_SPONSORS) acceptOffer(st, T.offers.shift());
    if (!T.cf && T.cfDone < 3) startCF(st);
    const isRace = rand() < prof.raceShare; let ev;
    const pen = rand()<prof.penP ? 1 : 0;
    if (isRace) { const r=rand(); const pos = r<prof.p1?1: r<prof.p1+prof.p23? 2+(rand()<.5?1:0) : r<0.95? 4+Math.floor(rand()*4): 0;
      ev = { kind:'race', win: pos===1, pos, n:8, grid: 4+Math.floor(rand()*5), pen }; }
    else { const win = rand()<prof.bw; ev = { kind:'battle', win, how: prof.how, gap: rand()<.3?5:99, skill: 0.92, boss: rand()<0.1, pen };
      if (ev.win) st.wins++; else st.losses++; }
    recordEvent(st, ev, { hasLic, rand }); n++;
    if (prof.questEvery && n % prof.questEvery === 0) { TM.recordQuest(st, 3, rand); quests++; }
  }
  return { n, rank: teamEval(st).rank, cf: T.cfLog?.map(c=>Math.round(c.raised/1e4)).join('/'), quests };
}
const P = {
  '上手(バトル勝率80%/優勝30%)': { preWins: 25, preLoss: 6, medal:'gold', bw:.8, p1:.3, p23:.35, raceShare:.5, penP:.15, how:'sp' },
  '標準(勝率60%/優勝15%)': { preWins: 18, preLoss: 10, medal:'silver', bw:.6, p1:.15, p23:.3, raceShare:.5, penP:.3, how:'sp' },
  '苦手(勝率45%/優勝5%)': { preWins: 14, preLoss: 14, medal:'bronze', bw:.45, p1:.05, p23:.2, raceShare:.5, penP:.5, how:'sp' },
  '標準・バトルのみ': { preWins: 18, preLoss: 10, medal:'silver', bw:.6, p1:.15, p23:.3, raceShare:0, penP:.3, how:'sp' },
  '標準・レースのみ': { preWins: 18, preLoss: 10, medal:'silver', bw:.6, p1:.15, p23:.3, raceShare:1, penP:.3, how:'sp' },
  '標準(how=finish扱い)': { preWins: 18, preLoss: 10, medal:'silver', bw:.6, p1:.15, p23:.3, raceShare:.5, penP:.3, how:'finish' },
};
for (const [k,p] of Object.entries(P)) {
  const rs = Array.from({length:200},(_,i)=>run(p, i+1)); const ns = rs.map(r=>r.n).sort((a,b)=>a-b);
  const ranks = {}; rs.forEach(r=>ranks[r.rank]=(ranks[r.rank]||0)+1);
  console.log(k, 'median', ns[100], 'p10', ns[20], 'p90', ns[180], 'rank', JSON.stringify(ranks), 'CF万 e.g.', rs[0].cf);
}
