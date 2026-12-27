// 狭いコース（元町など）の街のバトル：1本勝負・追走勝負（battle.js の CHASE）・2本勝負（TWO=1）で、腕の差がどれだけ勝敗に出るかを AI どうしで測る
//   KEYS=yk_motomachi_f,yk_motomachi_r D=-0.05,0,0.05 N=4 node tools/tight_battle.mjs　… D：自分役の腕前の差（skill）　N：戦の数（FROM 番目から）　CHASE=1：追走勝負だけ
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';
import { updateDraft } from '../src/physics/draft.js';
import { raceBattleAI } from '../src/modes/rivalbattle.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
import { judgeRun, twoRunOutcome, runLeader, followGapFor, chaseWin, gridLat, CHASE_START } from '../src/data/rivalmeta.js';

const E = process.env, PH = 1 / 240, FR = 1 / 60, LAPS2 = +(E.LAPS2 || 1);
const snapOf = (L) => Math.round(Math.max(120, Math.min(300, L * 0.07)) / 10) * 10; // battle.js の snapGapOf と同じ
const seeded = (s) => () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
// 1 回走る。gp・gr：発進のときの後ろへの下がり。戻り値：差 [m]（+ 自分が前）・時間・前後の入れ替わり
export function heat(path, r, d, { laps, gp = 0, gr = 0, seed = 1, key = null }) {
  const mk = () => new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true }), P = mk(), R = mk(), line = gp || gr, lat = line ? 0 : gridLat(path.hw[0], key), L = path.length;
  for (const [c, b, x] of [[P, gp, lat], [R, gr, -lat]]) { const p = path.posAt(-9 - b, x); c.place(p.x, p.z, p.h, 0); }
  const rand = seeded(seed * 97 + 7), aP = raceBattleAI(P, path, { ...r, id: undefined, skill: r.skill + d }, { rand, heat: false }), aR = raceBattleAI(R, path, r, { rand });
  const A = [[P, gp], [R, gr]].map(([c, b]) => ({ c, h: -1, s: ((-9 - b) % L + L) % L, d: -9 - b })), snap = snapOf(L);
  let t = 0, lead = 0, pass = 0, gap = 0;
  while (t < 500) {
    aP.update(FR, [R]); aR.boost = gap > 80 ? 1.03 : gap < -100 ? 0.985 : 1; aR.update(FR, [P]); updateDraft([P, R], FR);
    for (let k = 0; k < 4; k++) { P.step(PH); R.step(PH); resolveWalls(P, path.corridor); resolveWalls(R, path.corridor); if (Math.hypot(P.x - R.x, P.z - R.z) < 8) collideCars(P, R); }
    t += FR; for (const a of A) { const p = path.project(a.c.x, a.c.z, a.h); a.h = p.i; let e = p.s - a.s; if (e > L / 2) e -= L; if (e < -L / 2) e += L; a.d += e; a.s = p.s; }
    gap = A[0].d - A[1].d; const n = gap > 1.5 ? 1 : gap < -1.5 ? -1 : lead; if (n !== lead) { if (lead) pass++; lead = n; }
    if (Math.abs(gap) >= snap) return { gap: Math.sign(gap) * snap, t, pass, snap: 1 };
    if (Math.max(A[0].d, A[1].d) >= laps * L) break;
  }
  return { gap, t, pass, snap: 0 };
}
export function twoRun(path, r, d, seed, gapM = 12) {
  const log = [], F = followGapFor(snapOf(path.length)); let t = 0, pass = 0;
  for (let run = 1; run <= 3; run++) { const me = runLeader(run) === 'player', h = heat(path, r, d, { laps: LAPS2, gp: me ? 0 : gapM, gr: me ? gapM : 0, seed: seed * 10 + run }); t += h.t; pass += h.pass; log.push(judgeRun(run, h.gap, F)); const O = twoRunOutcome(log); if (!O.more) return { ...O, t, pass, log }; }
}
if (process.argv[1]?.endsWith('tight_battle.mjs')) {
  const pool = ALL_RIVALS.filter((r) => r.area === 'yokohama'), N = +(E.N || 4);
  for (const key of (E.KEYS || 'yk_motomachi_f,yk_motomachi_r').split(',')) for (const d of (E.D || '-0.05,0,0.05').split(',').map(Number)) {
    const lay = LAYOUTS.find((l) => l.key === key), path = getCoursePath(lay), a = { w: 0, p: 0, t: 0 }, c = { w: 0, g: [] }, b = { w: 0, d: 0, p: 0, t: 0, s: [] };
    for (let q = +(E.FROM || 0), e = q + N; q < e; q++) {
      const r = pool[(q * 5 + 1) % pool.length], h = E.CHASE ? { gap: 0, pass: 0, t: 0 } : heat(path, r, d, { laps: lay.course.laps, seed: q + 1, key }), H = heat(path, r, d, { laps: lay.course.laps, gp: CHASE_START, seed: q + 1 }), T = E.TWO ? twoRun(path, r, d, q + 1) : null;
      c.w += chaseWin(H.gap, lay); c.g.push(H.gap.toFixed(0));
      a.w += h.gap > 0; a.p += h.pass; a.t += h.t; if (!T) continue; b.w += T.win; b.d += T.draw; b.p += T.pass; b.t += T.t; b.s.push(T.log.map((x) => x.why).join('・'));
    }
    console.log(`${key} 自分の腕前 ${d >= 0 ? '+' : ''}${d}　1本勝負：勝ち ${a.w}/${N}・入れ替わり ${(a.p / N).toFixed(1)}・${(a.t / N).toFixed(0)}秒　追走勝負：勝ち ${c.w}/${N}（差 ${c.g.join('・')}m）${E.TWO ? `　2本勝負：勝ち ${b.w}・引き分け ${b.d}・負け ${N - b.w - b.d}・${(b.t / N).toFixed(0)}秒` : ''}${E.V ? `\n   ${b.s.join(' / ')}` : ''}`);
  }
}
