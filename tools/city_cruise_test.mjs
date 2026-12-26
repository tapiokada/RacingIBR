// 街を流すライバル：バトルコース（尼崎：SHIOE ショート・LONG・SAKABE、南横浜：本牧・山下など。順走・逆走）を、街と同じ走れる範囲（街の道の縁・中央分離帯）・同じ速さ（45〜65km/h）で流して壁に当たらないか
// usage: node tools/city_cruise_test.mjs　（AREA=yokohama・amagasaki で片方。QUICK=1 でコースごとに 1 人（npm test 用。45・65km/h を交互に。SHIOE LONG・本牧ふ頭は省く）。R=id でその1人だけ、ALL=1 で全員）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { amagasakiCorridor, AmaGround } from '../src/render/amagasaki.js';
import { yokohamaCorridor, YokoGround } from '../src/render/yokohama.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { cruisePath, toCruise } from '../src/modes/cityCruise.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
const E = process.env, PH = 1 / 240;
let bad = 0, n = 0;
for (const AREA of E.AREA ? [E.AREA] : ['amagasaki', 'yokohama']) {
const yk = AREA === 'yokohama', corr = yk ? yokohamaCorridor() : amagasakiCorridor(), R = ALL_RIVALS.filter((r) => r.area === AREA && (!E.R || r.id === E.R));
for (const [k, L] of LAYOUTS.filter((l) => l.area === AREA && (!yk || l.course.ykBattle) && !(E.QUICK && /shioe_long|yk_futo/.test(l.key))).entries()) {
  const t0 = performance.now(), path = cruisePath(getCoursePath(L), corr), ms = performance.now() - t0;
  let wmin = 1e9, mis = 0; for (let i = 0; i < path.n; i++) { wmin = Math.min(wmin, path.hw[i]); corr.levelY = path.C?.y?.[i] ?? 0; const q = corr.query(path.lx[i], path.lz[i]); if (q.d > -1.1) mis++; }
  for (let j = E.QUICK ? k % 2 : 0; j < (E.ALL ? R.length : E.QUICK ? (k % 2) + 1 : 2); j++) {
    const r = R[(k * 3 + j * 4) % R.length], car = new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ground: yk ? new YokoGround() : new AmaGround() });
    const v = [45, 65][j % 2] / 3.6, p = path.posAt(100, path.lineOff[Math.max(0, path.s.findIndex((x) => x >= 100))]);
    const ai = toCruise(new RaceAI(car, path, r.skill, { margin: r.margin, vmax: v }), path);
    car.place(p.x, p.z, p.h, Math.min(v, ai.profile[path.project(p.x, p.z, -1).i]), p.y ?? null); // 出る速さはゲーム（cityStory.js の cruiseAI）と同じ
    let t = 0, hit = 0, d = 0, s = null, slow = 0; const at = [];
    while (d < path.length && t < path.length / v * 2) {
      if (Math.round(t / PH) % 4 === 0) ai.update(PH * 4, []);
      car.step(PH); if (resolveWalls(car, corr) > 0.3) { hit++; if (at.length < 4) at.push(`${Math.round(car.x)},${Math.round(car.z)}`); } t += PH;
      const q = path.project(car.x, car.z, -1); if (s != null) { let e = q.s - s; if (e < -path.length / 2) e += path.length; if (Math.abs(e) < 30) d += e; } s = q.s; if (car.speed < 2) slow += PH;
    }
    n++; const ok = d >= path.length && hit === 0 && slow < 3; if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${L.key.padEnd(18)} ${r.id.padEnd(11)} ${Math.round(v * 3.6)}km/h　1周 ${t.toFixed(0)}s（${Math.round(path.length)}m・道の半幅の最小 ${wmin.toFixed(1)}m）　線の計算 ${ms.toFixed(0)}ms　壁 ${hit}${hit ? `　${at.join(' ')}` : ''}${mis ? `　街の道から外れる点 ${mis}` : ''}`);
  }
}
}
console.log(`city_cruise_test: ${n - bad}/${n} OK`); process.exit(bad ? 1 : 0);
