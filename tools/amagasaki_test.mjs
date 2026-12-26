// 尼崎タウン（フリーラン）の確認：跨線橋を上って下りる／橋の下の道路をくぐる／道路網の上を AI が走って壁に当たらないか
// usage: node tools/amagasaki_test.mjs
import AMA from '../src/data/amagasaki.js';
import { amagasakiCorridor, AmaGround } from '../src/render/amagasaki.js';
import { resolveWalls } from '../src/physics/track.js';
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
const dt = 1 / 500, corr = amagasakiCorridor();
// 折れ線をたどる簡単な運転（前方 lookahead の点へ向ける・一定速度）
// 左側通行：中心線から車道の半幅の半分だけ左の線（中央分離帯や対向車線の中心を走らない）
const keepLeft = (Q) => Q.map((q, i) => { const a = Q[Math.max(0, i - 1)], b = Q[Math.min(Q.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = -(q[2] || 4) / 3; return [q[0] + (-(b[1] - a[1]) / l) * o, q[1] + ((b[0] - a[0]) / l) * o]; });
function drive(P, kmh, label) {
  const car = new Vehicle(buildSpec('86-GR', stockEquip('86-GR')), { auto: true, ground: new AmaGround() });
  const h0 = Math.atan2(P[1][0] - P[0][0], P[1][1] - P[0][1]);
  car.place(P[0][0], P[0][1], h0, kmh / 3.6);
  let k = 0, hits = 0, maxY = 0, t = 0, first = null, air = 0;
  while (k < P.length - 3 && t < 180) {
    while (k < P.length - 1 && Math.hypot(P[k][0] - car.x, P[k][1] - car.z) < 7) k++;
    const dx = P[k][0] - car.x, dz = P[k][1] - car.z, f0 = Math.sin(car.h), f1 = Math.cos(car.h);
    const lat = dx * -f1 + dz * f0, fwd = dx * f0 + dz * f1;
    car.input.steer = Math.max(-0.8, Math.min(0.8, Math.atan2(lat, fwd) * 1.2));
    // 先の曲がり（前方 25m〜、速いほど遠く）の向きの変化が大きければ減速
    let turn = 0; for (let j = k; j < Math.min(P.length - 1, k + Math.max(8, Math.round(kmh / 5))); j++) { const a = P[Math.max(0, j - 1)], b = P[j], c = P[j + 1]; turn += Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))); }
    const v = turn > 1.2 ? 12 : turn > 0.7 ? 20 : turn > 0.35 ? 32 : kmh;
    const err = v / 3.6 - car.vu; car.input.throttle = Math.max(0, Math.min(0.5, err * 0.25)); car.input.brake = Math.max(0, Math.min(1, -err * 0.3));
    car.step(dt); if (resolveWalls(car, corr) > 0) { hits++; if (!first) first = [Math.round(car.x), Math.round(car.z), +car.y.toFixed(1)]; }
    maxY = Math.max(maxY, car.y); air = Math.max(air, car.air); t += dt;
  }
  const ok = k >= P.length - 3 && hits < 500 && air < 0.1; // 壁への接触は合計1秒未満・全輪が浮くのは0.1秒未満
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${k}/${P.length} pts  time ${t.toFixed(1)}s  maxY ${maxY.toFixed(1)}m  wallhits ${hits}  浮いた時間 ${air.toFixed(2)}s${first ? '  最初の接触 ' + JSON.stringify(first) : ''}`);
  return ok;
}
let fail = 0;
// 跨線橋（階層1）の道路と、その前後につながる道路を1本の線に
const ups = AMA.roads.filter((R) => R.lv >= 1);
const used = new Set();
for (const R of ups) {
  if (used.has(R)) continue;
  // 同じ跨線橋の区間をつなぐ
  let P = R.p.map((q) => q.slice()); used.add(R);
  for (let grew = true; grew;) {
    grew = false;
    for (const S of ups) {
      if (used.has(S)) continue;
      const a = S.p[0], b = S.p.at(-1), e = P.at(-1), s0 = P[0], cl = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1]) < 2;
      if (cl(a, e)) P = P.concat(S.p.slice(1).map((q) => q.slice()));
      else if (cl(b, e)) P = P.concat(S.p.slice(0, -1).reverse().map((q) => q.slice()));
      else if (cl(b, s0)) P = S.p.slice(0, -1).map((q) => q.slice()).concat(P);
      else if (cl(a, s0)) P = S.p.slice(1).reverse().map((q) => q.slice()).concat(P);
      else continue;
      used.add(S); grew = true;
    }
  }
  const L = P.reduce((s, q, i) => s + (i ? Math.hypot(q[0] - P[i - 1][0], q[1] - P[i - 1][1]) : 0), 0);
  if (L < 150) continue;
  P = P.slice(3, -3); // 端（つながる交差点・中央分離帯の切れ目）は外す
  if (!drive(keepLeft(P), 60, `跨線橋 (${P[0].map(Math.round)})→(${P.at(-1).map(Math.round)}) ${L.toFixed(0)}m`)) fail++;
  if (!drive(keepLeft(P.slice().reverse()), 60, '  逆向き')) fail++;
  for (const v of [100, 130]) { if (!drive(keepLeft(P), v, `  ${v}km/h`)) fail++; if (!drive(keepLeft(P.slice().reverse()), v, `  ${v}km/h 逆向き`)) fail++; }
}
// 長い地上の道路を何本か走る
// 実在の路地の、車 1 台分しか無い直角の角（半幅 3m 未満で 9m のうちに 45°を超えて曲がる）は、この簡単な運転では切り返しが要るので外す
const crank = (R) => R.p.some((q, i) => { const P = R.p; if (i < 1 || q[2] > 2.4) return false; let t = 0, d = 0; for (let j = i; j < P.length - 1 && d < 9; j++) { const a = P[j - 1], b = P[j], c = P[j + 1], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]]; t += Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]); d += Math.hypot(...v); } return Math.abs(t) > 0.6; });
const ground = AMA.roads.filter((R) => !R.p.some((q) => q[4] > 0.05) && !crank(R)).map((R) => ({ R, L: R.p.length * 3 })).sort((a, b) => b.L - a.L).slice(0, 12);
for (const { R, L } of ground) {
  if (!drive(keepLeft(R.p), 50, `道路 ${R.w} ${L}m`)) fail++;
  if (!drive(keepLeft(R.p.slice().reverse()), 50, '  逆向き')) fail++;
}
console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
