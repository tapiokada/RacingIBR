// 招待レースの相手合わせ（data/kansaiRace.js）に使う：1台だけで1周走らせて測る。DOM は使わない
import { CircuitGround, CIRCUITS } from '../physics/circuit.js';
import { resolveWalls } from '../physics/track.js';
import { Vehicle } from '../physics/vehicle.js';
import { refreshSpecStats } from '../physics/spec.js';
import { RacePlanAI } from '../ai_race.js';

// 絞る：q（1 そのまま 〜 0）でトルク・タイヤのグリップを下げる。1 より大きいとき（〜1.75）は本番用のタイヤとブースト
export function matchSpec(sp, q) {
  if (q === 1) return sp;
  sp._bore *= 0.32 + 0.68 * q;
  sp.mu *= 0.74 + 0.26 * q;
  return refreshSpecStats(sp);
}
// 助走つきの1周のタイム[s]。計算を分けて進められるジェネレーター（戻り値がタイム）
export function* soloLap(path, spec, skill) {
  const PH = 1 / 240, car = new Vehicle(spec, { auto: true, ground: new CircuitGround(CIRCUITS[path.C.id]) }), s0 = path.length - 250, p = path.posAt(s0, 0);
  car.place(p.x, p.z, p.h, 18, p.y ?? null);
  const ai = new RacePlanAI(car, path, skill, { margin: 0.8, mistakes: false });
  let t = 0, d = -250, s = s0, h = -1, t0 = null;
  for (let k = 0; t < 500; k++) {
    if (k % 4 === 0) {
      ai.update(PH * 4, []);
      const q = path.project(car.x, car.z, h); h = q.i;
      let e = q.s - s; if (e < -path.length / 2) e += path.length; if (e > path.length / 2) e -= path.length;
      d += e; s = q.s;
      if (t0 == null && d >= 0) t0 = t;
      if (d >= path.length) return t - t0;
      if (k % 240 === 0) yield d / path.length;
    }
    car.step(PH); resolveWalls(car, path.corridor); t += PH;
  }
  return 500;
}
