// 尼崎タウン：跨線橋（盛土・擁壁）の横を走る地上の道路から、跨線橋の側面へ斜めに突っ込む。
// 擁壁を地上の車がすり抜けない（盛土＝高さ 4.2m までの跨線橋の路面の内側へ入らない。高い橋桁の下はくぐれる）・横から坂へ乗り上げて飛ばない（車の高さが 0.6m を超えない・浮かない）ことを確認する
// usage: node tools/ama_bank_test.mjs
import AMA from '../src/data/amagasaki.js';
import { amagasakiCorridor, AmaGround } from '../src/render/amagasaki.js';
import { resolveWalls } from '../src/physics/track.js';
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
const dt = 1 / 500, corr = amagasakiCorridor();
const el = (q) => q[4] > 0.05;
// 跨線橋の点（高さ 1.2〜4m）のすぐ横に地上の道路の点がある所
const cases = [], seen = new Set();
for (const E of AMA.roads) {
  if (!E.p.some(el)) continue;
  for (let i = 1; i < E.p.length - 1; i++) {
    const q = E.p[i]; if (q[4] < 1.2 || q[4] > 4) continue;
    for (const G of AMA.roads) {
      if (G === E || G.p.some(el)) continue;
      for (const g of G.p) {
        const d = Math.hypot(g[0] - q[0], g[1] - q[1]);
        if (d < q[2] + g[2] + 1.2 && d > q[2] + 0.8) {
          const k = `${Math.round(q[0] / 30)},${Math.round(q[1] / 30)}`;
          if (!seen.has(k)) { seen.add(k); cases.push({ q, g, E, i }); }
        }
      }
    }
  }
}
let fail = 0;
for (const { q, g, E, i } of cases) for (const [kmh, ang] of [[60, 0.35], [120, 0.25], [180, 0.15]]) {
  // 跨線橋の向き（側道と並行）に走りながら、跨線橋の方へ ang ラジアン向ける
  const a = E.p[i - 1], b = E.p[i + 1], hb = Math.atan2(b[0] - a[0], b[1] - a[1]);
  const toward = Math.atan2(q[0] - g[0], q[1] - g[1]);
  const side = Math.sign(Math.sin(toward - hb)) || 1;
  const car = new Vehicle(buildSpec('86-GR', stockEquip('86-GR')), { auto: true, ground: new AmaGround() });
  car.place(g[0], g[1], hb + side * ang, kmh / 3.6, 0);
  let maxY = 0, air = 0, inside = 0, t = 0;
  while (t < 2.5) {
    car.input = { throttle: 0.3, brake: 0, steer: 0 };
    car.step(dt); resolveWalls(car, corr); t += dt;
    maxY = Math.max(maxY, car.y); air = Math.max(air, car.air);
    // 跨線橋の路面の中心からの距離（盛土の上＝路面の半幅以内に地上の高さで入ったらすり抜け）
    let dmin = 1e9; for (let j = 0; j < E.p.length - 1; j++) { const p = E.p[j], r = E.p[j + 1]; if (Math.min(p[4], r[4]) < 1.0 || (p[4] + r[4]) / 2 > 4.2) continue; /* 盛土の区間だけ（高い橋桁の下はくぐれる） */ const dx = r[0] - p[0], dz = r[1] - p[1], l2 = dx * dx + dz * dz || 1, s = Math.max(0, Math.min(1, ((car.x - p[0]) * dx + (car.z - p[1]) * dz) / l2)); dmin = Math.min(dmin, Math.hypot(car.x - p[0] - dx * s, car.z - p[1] - dz * s) - p[2]); }
    if (dmin < 0 && car.y < 0.5) inside += dt;
  }
  const ok = maxY < 0.6 && air < 0.05 && inside === 0;
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'NG  '} (${q[0].toFixed(0)},${q[1].toFixed(0)}) 橋の高さ ${q[4].toFixed(1)}m  ${kmh}km/h ${ang}rad: 最高 ${maxY.toFixed(2)}m  浮いた ${air.toFixed(2)}s  擁壁の内側 ${inside.toFixed(2)}s`);
}
console.log(fail ? `NG ${fail}` : 'all ok');
process.exit(fail ? 1 : 0);
