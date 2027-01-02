// サーキット走行会（modes/trackday.js）に来るライバルの選び方
import { ALL_RIVALS, isBoss } from './rivals.js';
import { rivalOpen } from './storyparts.js';
import { buildSpec } from '../physics/spec.js';

const POOL_N = 10; // 走行会に来るライバル：自分の車に戦闘力の近い順にこの人数まで

// 走行会に来るライバル：ニュル・横浜GP・SAKABE はその土地の走り屋、国内のサーキットはドイツ以外の全員から。もう会えるようになっている相手だけ。
// 各エリアの王（isBoss）は、本来の場所で一度倒してから（ゼロなど、倒すと物語が進む相手がいるため）
export function trackdayRivals(st, layoutKey, rating, kit = null) {
  const home = /^nring/.test(layoutKey) ? 'nring' : /^yk_/.test(layoutKey) ? 'yokohama' : /^ama_/.test(layoutKey) ? 'amagasaki' : null;
  const ok = ALL_RIVALS.filter((r) => rivalOpen(st, r) && (!isBoss(r.id) || (st.defeated?.[r.id] || 0) > 0));
  const local = home ? ok.filter((r) => r.area === home) : [], japan = ok.filter((r) => r.area !== 'nring');
  // 地元の相手が3人に足りなければ、横浜GP・SAKABE は国内のほかの相手も来る（ニュルはドイツの相手だけ）
  const pool = home === 'nring' && local.length || local.length >= 3 ? local : japan;
  const d = new Map(pool.map((r) => [r, Math.abs(buildSpec(r.car, kit ? { ...r.parts, ...kit } : r.parts, r.setup || null).rating - rating)]));
  return pool.sort((a, b) => d.get(a) - d.get(b)).slice(0, POOL_N);
}
