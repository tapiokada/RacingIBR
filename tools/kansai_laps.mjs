// 招待レースの相手の「絞り q → SAKABE のラップ」の表（src/data/kansaiRace.js の LAPS）を測る：node tools/kansai_laps.mjs（約3分）
import { getCoursePath } from '../src/physics/track.js';
import { LAYOUTS } from '../src/data/map.js';
import { buildSpec } from '../src/physics/spec.js';
import { AMAGASAKI_RIVALS } from '../src/data/rivals.js';
import { KANSAI_RACE } from '../src/data/kansai.js';
import { matchSpec, soloLap } from '../src/modes/kansaiLap.js';
const path = getCoursePath(LAYOUTS.find((l) => l.key === KANSAI_RACE)), out = {};
for (const r of AMAGASAKI_RIVALS) {
  out[r.id] = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].map((q) => { const J = soloLap(path, matchSpec(buildSpec(r.car, r.parts, r.setup || null), q), r.skill); let x; while (!(x = J.next()).done); return Math.round(x.value * 10) / 10; });
  console.log(`  ${r.id}: [${out[r.id].join(', ')}],`);
}
