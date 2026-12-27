// 南横浜タウン（フリーラン）の確認：跨線橋・新山下の出入口の連絡路を上り下りする／山手の坂道・長い道路を走って壁に当たらないか、浮かないか
// usage: node tools/yokohama_test.mjs
import AMA from '../src/data/yokohama.js';
import { yokohamaCorridor as amagasakiCorridor, YokoGround as AmaGround, YOKO_EXIT, YOKO_ENTRY } from '../src/render/yokohama.js';
import { resolveWalls } from '../src/physics/track.js';
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
const dt = 1 / 500, corr = amagasakiCorridor();
// 折れ線をたどる簡単な運転（前方 lookahead の点へ向ける・一定速度）
// 左側通行：中心線から車道の半幅の半分だけ左の線（中央分離帯や対向車線の中心を走らない）
const keepLeft = (Q) => Q.map((q, i) => { const a = Q[Math.max(0, i - 1)], b = Q[Math.min(Q.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = -(q[2] || 4) / 3; return [q[0] + (-(b[1] - a[1]) / l) * o, q[1] + ((b[0] - a[0]) / l) * o, i === 0 ? q[4] : undefined]; });
function drive(P, kmh, label, fast = false) {
  const car = new Vehicle(buildSpec('86-GR', stockEquip('86-GR')), { auto: true, ground: new AmaGround() });
  const h0 = Math.atan2(P[1][0] - P[0][0], P[1][1] - P[0][1]);
  car.place(P[0][0], P[0][1], h0, kmh / 3.6, P[0][2] ?? null);
  let k = 0, hits = 0, maxY = 0, t = 0, first = null, air = 0, firstAir = null;
  while (k < P.length - 3 && t < 300) {
    while (k < P.length - 1 && Math.hypot(P[k][0] - car.x, P[k][1] - car.z) < 7) k++;
    const dx = P[k][0] - car.x, dz = P[k][1] - car.z, f0 = Math.sin(car.h), f1 = Math.cos(car.h);
    const lat = dx * -f1 + dz * f0, fwd = dx * f0 + dz * f1;
    car.input.steer = Math.max(-0.8, Math.min(0.8, Math.atan2(lat, fwd) * 1.2));
    // 先の曲がり（前方 25m〜、速いほど遠く）の向きの変化が大きければ減速
    let turn = 0; for (let j = k; j < Math.min(P.length - 1, k + Math.max(8, Math.round(kmh / 5))); j++) { const a = P[Math.max(0, j - 1)], b = P[j], c = P[j + 1]; turn += Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))); }
    const v = turn > 1.2 ? 12 : turn > 0.7 ? 20 : turn > 0.35 ? 32 : kmh;
    const err = v / 3.6 - car.vu; car.input.throttle = Math.max(0, Math.min(0.5, err * 0.25)); car.input.brake = Math.max(0, Math.min(1, -err * 0.3));
    car.step(dt); if (resolveWalls(car, corr) > 0) { hits++; if (!first) first = [Math.round(car.x), Math.round(car.z), +car.y.toFixed(1)]; }
    maxY = Math.max(maxY, car.y); if (car.air > 0.05 && !firstAir) firstAir = [Math.round(car.x), Math.round(car.z), +car.y.toFixed(1), Math.round(car.vu * 3.6)]; air = Math.max(air, car.air); t += dt;
  }
  // 壁への接触は合計1秒未満・全輪が浮くのは0.1秒未満。
  // 高速（100・130km/h）は浮き（段差）だけを判定：この簡単な運転は短い橋の折れ曲がりでスピンすると立て直せず欄干に押し付けたままになるので、壁の接触は参考
  const ok = air < 0.1 && (fast || (k >= P.length - 3 && hits < 500));
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${k}/${P.length} pts  time ${t.toFixed(1)}s  maxY ${maxY.toFixed(1)}m  wallhits ${hits}  浮いた時間 ${air.toFixed(2)}s${first ? '  最初の接触 ' + JSON.stringify(first) : ''}${firstAir ? '  浮いた所 ' + JSON.stringify(firstAir) : ''}`);
  return ok;
}
let fail = 0;
// 跨線橋（階層1）の道路と、その前後につながる道路を1本の線に
const ups = AMA.roads.filter((R) => R.lv >= 1 && R.p.some((q) => q[6] > 0.05));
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
  // 端（交差点の中）は曲がりながら広がる所なので、地上の道路と同じく両端の 2 点を除いて、その先から一定速度で走り出す
  P = P.slice(2, -2);
  if (!drive(keepLeft(P), 60, `跨線橋 (${P[0].map(Math.round)})→(${P.at(-1).map(Math.round)}) ${L.toFixed(0)}m`)) fail++;
  if (!drive(keepLeft(P.slice().reverse()), 60, '  逆向き')) fail++;
  for (const v of [100, 130]) { if (!drive(keepLeft(P), v, `  ${v}km/h`, true)) fail++; if (!drive(keepLeft(P.slice().reverse()), v, `  ${v}km/h 逆向き`, true)) fail++; }
}
// 新山下の出入口：出口（新環状側の端から街路へ）・入口（街路から切り替えの所まで）
for (const [R, a, b, label] of [[YOKO_EXIT, YOKO_EXIT.s0 + 0.02, 1, '新山下出口'], [YOKO_ENTRY, 0, YOKO_ENTRY.switchAt + 0.05, '新山下入口']]) {
  const C = R.C, P = [];
  for (let i = 0; i < C.n; i++) if (C.s[i] >= a * C.length && C.s[i] <= b * C.length) P.push([C.x[i], C.z[i], i === 0 || !P.length ? C.y[i] : undefined]);
  for (const v of [40, 80]) if (!drive(P, v, `${label} ${v}km/h`)) fail++;
}
// 長い地上の道路（山手の坂道を含む）を何本か走る
// 直角に近い曲がり角のある道路は、この簡単な運転（先の点へ向けるだけ）では角の内側を削って曲がれないので除く
const sharp = (R) => R.p.some((q, i) => { if (i < 3 || i > R.p.length - 4) return false; const a = R.p[i - 3], c = R.p[i + 3]; return Math.abs(Math.atan2((q[0] - a[0]) * (c[1] - q[1]) - (q[1] - a[1]) * (c[0] - q[0]), (q[0] - a[0]) * (c[0] - q[0]) + (q[1] - a[1]) * (c[1] - q[1]))) > 0.9; });
const steep = (R) => R.p.some((q, i) => i && Math.abs(q[4] - R.p[i - 1][4]) / 3 > 0.08);
const ground = [
  ...AMA.roads.filter((R) => !R.p.some((q) => q[6] > 0.05) && !sharp(R)).map((R) => ({ R, L: R.p.length * 3 })).sort((a, b) => b.L - a.L).slice(0, 10),
  ...AMA.roads.filter((R) => !R.p.some((q) => q[6] > 0.05) && !sharp(R) && steep(R) && R.p.length > 30).map((R) => ({ R, L: R.p.length * 3 })).slice(0, 6),
];
for (const { R, L } of ground) {
  if (!drive(keepLeft(R.p.slice(2, -2)), 50, `道路 ${R.w} ${L}m`)) fail++;
  if (!drive(keepLeft(R.p.slice(2, -2).reverse()), 50, '  逆向き')) fail++;
}
// コースの高さ：1m ずつ、前の高さを引き継いで置いた車の高さとの差が 0.6m 以内（橋の所でコースの高さが下の地面になっていないか。街で流すライバルはこの高さに置かれる）
{
  const { getCoursePath } = await import('../src/physics/track.js'), { LAYOUTS } = await import('../src/data/map.js');
  const G = new AmaGround(), car = new Vehicle(buildSpec('86-GR', stockEquip('86-GR')), { auto: true, ground: G });
  for (const L of LAYOUTS.filter((l) => /^yk_/.test(l.key))) {
    const p = getCoursePath(L); let y = p.y[0], n = 0, mx = 0;
    for (let s = 0; s < p.length; s++) { const q = p.posAt(s, 0); car.place(q.x, q.z, q.h, 0, y + 0.05); car.step(dt); y = car.y; const C = p.C, i = q.i, j = (i + 1) % C.n, l = Math.hypot(C.x[j] - C.x[i], C.z[j] - C.z[i]) || 1, u = Math.min(1, Math.hypot(q.x - C.x[i], q.z - C.z[i]) / l), d = Math.abs(p.y[i] + (p.y[j] - p.y[i]) * u - y); // 点の間は直線でつなぐ（坂では点の間隔 3m だけで 0.7m 違う）
      mx = Math.max(mx, d); if (d > 0.6) n++; }
    if (n) fail++; console.log(`${n ? 'FAIL' : 'ok  '} コースの高さ ${L.key} 路面との差 最大 ${mx.toFixed(2)}m`);
  }
}
console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
