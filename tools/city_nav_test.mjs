// 街（南横浜・尼崎）の分かりやすさの試験（提案 C2・C3）：道のどこでも地区名が空にならない／通り名のデータが道の上にある／
// 出発地点の名前と着いた所の表示がそろう／全部の出発地点・地区・コースのスタートどうしで道順が見つかり、道の上だけを通り、U ターン・並んだ車線の逆走をしない／計算時間
// usage: node tools/city_nav_test.mjs
import { cityGraph, CityNav, CITY_DATA, pointAt } from '../src/ui/cityNav.js';
import { DISTRICTS, districtOf, districtStay } from '../src/data/cityDistricts.js';
import { STREETS, streetAt } from '../src/data/cityStreets.js';
import { yokohamaCorridor, yokoSpawn } from '../src/render/yokohama.js';
import { amagasakiCorridor, amaNearestRoad } from '../src/render/amagasaki.js';
import fs from 'fs';

let fail = 0;
const ok = (c, t) => { if (!c) fail++; console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); };
// 出発地点は画面のモードのファイルから読む（モードは DOM が要るので import しない）
const spotsOf = (f, name) => { const s = fs.readFileSync(new URL(`../src/modes/${f}`, import.meta.url), 'utf8'), a = s.indexOf(`export const ${name} = [`); return [...s.slice(a, s.indexOf('\n];', a)).matchAll(/\{ label: '([^']+)'.*?x: (-?[\d.]+), z: (-?[\d.]+)(.*?)\}/g)].map((m) => ({ label: m[1], x: +m[2], z: +m[3], flip: /flip: true/.test(m[4]) })); };
const CITY = {
  yokohama: { name: '南横浜', spots: spotsOf('yokofree.js', 'YOKO_SPOTS'), corr: yokohamaCorridor(), place: (s) => yokoSpawn(s.x, s.z, s.flip) },
  amagasaki: { name: '尼崎', spots: spotsOf('amafree.js', 'AMA_SPOTS'), corr: amagasakiCorridor(), place: (s) => amaNearestRoad(s.x, s.z) },
};
for (const [area, C] of Object.entries(CITY)) {
  const t0 = performance.now(), G = cityGraph(area), tG = performance.now() - t0;
  // 地区名の空白 0・通りの線が道の上にあり、知らない通り名が出ない
  let n = 0, blank = 0, named = 0; const used = new Set();
  for (const e of G.edges) for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], q = e.pts[i], l = Math.hypot(q.x - a.x, q.z - a.z) || 1; n++; const D = districtOf(area, q.x, q.z); if (!D?.name) blank++; used.add(D?.id); if (streetAt(area, q.x, q.z, (q.x - a.x) / l, (q.z - a.z) / l)) named++; }
  ok(n > 1000 && blank === 0, `${C.name}：地区名の空白 ${blank}/${n} 点（通り名も出る ${Math.round(named / n * 100)}%）`);
  const unused = DISTRICTS[area].filter((D) => !used.has(D.id)); ok(!unused.length, `${C.name}：道のある地区だけ（${DISTRICTS[area].length} 地区${unused.length ? `　道が無い：${unused.map((D) => D.name)}` : ''}）`);
  let off = 0, worst = 0; for (const S of STREETS[area]) for (let i = 0; i < S.p.length - 1; i++) for (let k = 0; k <= 4; k++) { const x = S.p[i][0] + (S.p[i + 1][0] - S.p[i][0]) * k / 4, z = S.p[i][1] + (S.p[i + 1][1] - S.p[i][1]) * k / 4, d = G.project(x, z).d; worst = Math.max(worst, d); if (d > 12) { off++; if (process.env.V) console.log(S.name, x, z, d); } }
  ok(!off, `${C.name}：通り ${new Set(STREETS[area].map((S) => S.name)).size} 本の線が道の上（いちばん離れた所 ${worst.toFixed(1)}m）`);
  // 出発地点の名前と、着いた所の表示
  const bad = C.spots.filter((s) => { const p = C.place(s), D = districtOf(area, p.x, p.z).name, S = streetAt(area, p.x, p.z, Math.sin(p.h), Math.cos(p.h)), t = s.label.replace(/（.*/, ''); return t !== D && t !== S; });
  ok(C.spots.length >= 5 && !bad.length, `${C.name}：出発地点 ${C.spots.length} か所の名前＝着いた所の表示${bad.length ? `　違う：${bad.map((s) => { const p = C.place(s); return `${s.label}→${districtOf(area, p.x, p.z).name}／${streetAt(area, p.x, p.z, Math.sin(p.h), Math.cos(p.h))}`; })}` : ''}`);
  // 地区の境目を行き来しても、地区がばたつかない
  { let cur = null, ch = 0; const [A, B] = DISTRICTS[area]; for (let k = 0; k < 40; k++) { const f = 0.5 + (k % 2 ? 0.03 : -0.03), D = districtStay(area, A.x + (B.x - A.x) * f, A.z + (B.z - A.z) * f, cur); if (cur && D !== cur) ch++; cur = D; } ok(ch <= 1, `${C.name}：地区の境目を往復しても表示が替わるのは ${ch} 回`); }
  const MED = CITY_DATA[area].medians.flatMap((M) => M.slice(1).map((q, i) => [M[i], q])), w = (u, p, q) => (p[0] - u[0]) * (q[1] - u[1]) - (p[1] - u[1]) * (q[0] - u[0]), hit = (p, q, a, b) => w(p, q, a) * w(p, q, b) < 0 && w(a, b, p) * w(a, b, q) < 0;
  // 道順：出発地点（車の向きつき）→ 出発地点・地区・コースのスタート
  const goals = [...C.spots, ...DISTRICTS[area], ...Object.values(CITY_DATA[area].courses).map((c) => ({ x: c[0][0], z: c[0][1], label: 'コース' }))];
  let none = [], tMax = 0, tSum = 0, R = 0, wall = 0, med = 0, uturn = 0, sharp = 0, wrong = 0, len = 0, long = 0;
  for (const s of C.spots) { const p = C.place(s); for (const g of goals) {
    if (Math.hypot(g.x - p.x, g.z - p.z) < 60) continue;
    const t = performance.now(), r = G.route({ x: p.x, z: p.z, h: p.h, y: p.y }, g), dt = performance.now() - t; tMax = Math.max(tMax, dt); tSum += dt; R++;
    if (!r) { none.push(`${s.label}→${g.label || g.name}`); continue; }
    if (r.uturn) uturn++; len += r.len;
    if (r.len > 6 * Math.hypot(g.x - p.x, g.z - p.z) + 1500) long++;
    for (const { e, dir } of r.legs) if (e.wrong[dir]) wrong += e.len;
    // 壁抜け：2m ごとに走れる範囲の中か（高さも合わせる）
    for (let d = 0; d < r.len; d += 4) { const q = pointAt(r, d); C.corr.levelY = r.pts[q.i][3]; if (C.corr.query(q.x, q.z).d > 0.8) wall++; }
    // 曲がり角で中央分離帯（当たり判定あり）を横切らないか：手前 14m・先 16m の左の車線を結ぶ
    for (const t of r.turns) { const L = (d) => { const q = pointAt(r, d), o = Math.min(r.pts[q.i][2] * 0.5, 4); return [q.x + q.tz * o, q.z - q.tx * o]; }, q = pointAt(r, t.s), N = [q.x, q.z], y = r.pts[q.i][3], A = L(t.s - 14), B = L(t.s + 16); if (MED.some(([a, b]) => Math.abs((a[2] || 0) - y) < 3 && (hit(A, N, a, b) || hit(N, B, a, b)))) { med++; if (process.env.V) console.log('分離帯', N, s.label, g.label || g.name); } }
    for (let i = 0; i + 1 < r.legs.length; i++) { const a = r.legs[i], b = r.legs[i + 1], u = G.dirAt(a.e, a.dir, true), v = G.dirAt(b.e, b.dir, false); if (a.e.len > 6 && b.e.len > 6 && u[0] * v[0] + u[1] * v[1] < -0.87) sharp++; if (a.e === b.e) sharp++; }
  } }
  ok(!none.length, `${C.name}：道順 ${R} 通りが全部見つかる${none.length ? `　無い：${none.slice(0, 6)}` : ''}`);
  ok(!wall, `${C.name}：道順が走れる範囲の外を通る所 ${wall}`);
  ok(!med, `${C.name}：曲がり角で中央分離帯を横切る所 ${med}`);
  ok(!sharp && !uturn, `${C.name}：U ターン ${sharp}・出発の向きを変える ${uturn}`);
  ok(wrong < len * 0.005, `${C.name}：並んだ車線の逆走 ${Math.round(wrong)}m／${Math.round(len / 1000)}km`);
  ok(!long, `${C.name}：極端な遠回り ${long}`);
  ok(tSum / R < 8 && tMax < 60 && tG < 600, `${C.name}：計算時間 平均 ${(tSum / R).toFixed(1)}ms・最大 ${tMax.toFixed(0)}ms（道のグラフは初回だけ ${tG.toFixed(0)}ms）`);
  // 乱数の 300 通り：左の車線の線が、途中で中央分離帯を横切らないか（分離帯の端をかすめる所は残る。1.5% まで）
  { let seed = 5, N = 0, bad = []; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, A = CITY_DATA[area].roads, p = () => { const P = A[Math.floor(rnd() * A.length)].p, q = P[Math.floor(rnd() * P.length)]; return { x: q[0], z: q[1], y: q[4] || 0 }; };
    for (let i = 0; i < 300; i++) { const r = G.route(p(), p()); if (!r) continue; N++; const P = r.pts, L = P.map((q, k) => { const a = P[Math.max(0, k - 2)], b = P[Math.min(P.length - 1, k + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, o = Math.min(q[2] * 0.45, 4); return [q[0] + ((b[1] - a[1]) / l) * o, q[1] - ((b[0] - a[0]) / l) * o]; });
      const at = L.find((q, k) => k > 4 && k < L.length - 4 && MED.some(([a, b]) => Math.abs(a[0] - q[0]) < 80 && Math.abs(a[1] - q[1]) < 80 && hit(L[k - 1], q, a, b))); if (at) bad.push(at.map(Math.round).join()); }
    ok(bad.length <= N * 0.015, `${C.name}：乱数の道順 ${N} のうち、左の車線が分離帯を横切る ${bad.length} ${bad.slice(0, 3).join(' / ')}`); }
  // 案内：道順の上を走ると「到着」、外れると引き直す、解除できる
  { const p = C.place(C.spots[0]), g = C.spots[3], N = new CityNav(area), car = { x: p.x, z: p.z, h: p.h, y: p.y }; N.setTarget({ x: g.x, z: g.z, label: g.label });
    let ev = null, k = 0, re = 0, mono = true, last = 1e9; for (; k < 5000 && ev !== 'arrive'; k++) { if (N.route) { const q = pointAt(N.route, N.at + 4); if (k !== 200) { car.x = q.x; car.z = q.z; car.h = Math.atan2(q.tx, q.tz); car.y = N.route.pts[q.i][3]; } } ev = N.update(car, 0.25); if (ev === 'reroute') re++; if (N.remain > last + 5) mono = false; last = N.remain; }
    ok(ev === 'arrive' && !N.active && re === 0 && mono, `${C.name}：案内のとおり走ると到着（${k} 回・引き直し ${re}）`);
    N.setTarget({ x: g.x, z: g.z }); car.x = p.x; car.z = p.z; car.h = p.h; car.y = p.y; N.update(car, 0.1); const far = C.place(C.spots[4]); car.x = far.x; car.z = far.z; car.h = far.h; car.y = far.y; let r2 = null; for (let i = 0; i < 10 && r2 !== 'reroute'; i++) r2 = N.update(car, 0.25); const re2 = r2 === 'reroute' && N.route && Math.hypot(N.route.pts[0][0] - car.x, N.route.pts[0][1] - car.z) < 20; N.clear(); ok(re2 && !N.active && N.update(car, 0.1) === null, `${C.name}：外れたら今の場所から引き直す・解除できる`); }
}
// 追悼の場所（福知山線沿い）に名前・目印を付けない（README の方針）
ok(!/x: -294/.test(JSON.stringify(DISTRICTS)) && !fs.readFileSync(new URL('../src/modes/amafree.js', import.meta.url), 'utf8').includes("'inori'"), '追悼の場所は行き先・地区に入っていない');
console.log(fail ? `${fail} 件の失敗` : 'すべて合格'); process.exit(fail ? 1 : 0);
