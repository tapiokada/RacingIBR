// 街（南横浜・尼崎）の見える物が、車の走れる範囲の上に出ていないか：ブラウザなしで 3D を組み立て、すべての面（結合メッシュ・InstancedMesh）を corridor と照合する
// （高さ 0.35〜1.9m・車道の端から 0.45m より内側。空・地面・区画線・当たりのある中央分離帯は除く）。両方で 1 分以内
// usage: node tools/city_mesh_test.mjs [yokohama|amagasaki]
import { buildWorld, meshOnRoad, group } from './lib/citymesh.mjs';
// ほかに見る所：① 路面の上 0.035〜0.3m をふさぐ面（車輪が沈んで見える板・またぐ低い壁。路面は +0.03m に描くので、それより低い物は隠れて見えない） ② 橋の路面が地面より低い所（地面が路面の上に出る）
//   除く物：two＝踏切のレール、#cfd0c8・#6e7178＝首都高の出入口の路面とその縁（車輪はその上に乗る）、#e6e2dc・#ffe0b0・#9a9690・#5a5c60・#6e6a62＝山下の遊歩道の床の印と灯
//   MAX：まだ残っている物の数。増えたら不合格。直したら小さくする（walk＝隅切りの歩道がとなりの道に重なる、prop＝縁石などの低い物。南横浜は 0）
const OKAY = new Set(['two', '#cfd0c8', '#6e7178', '#e6e2dc', '#ffe0b0', '#9a9690', '#5a5c60', '#6e6a62']), MAX = { amagasaki: { prop: 25, walk: 23 }, yokohama: {} };
let ng = 0;
for (const n of ['amagasaki', 'yokohama'].filter((k) => !process.argv[2] || k === process.argv[2])) {
  const t0 = Date.now(), W = await buildWorld(n), t1 = Date.now(), g = group(meshOnRoad(W)), t2 = Date.now(); if (g.length) ng++;
  console.log(`${g.length ? 'NG  ' : 'ok  '} ${n}：車道の上に出ている物 ${g.length}（組み立て ${((t1 - t0) / 1000).toFixed(1)}秒・照合 ${((t2 - t1) / 1000).toFixed(1)}秒） ${g.slice(0, 12).map((h) => `${h.name}(${h.x.toFixed(0)},${h.z.toFixed(0)}) 高さ${(h.y - W.base(h.x, h.z)).toFixed(1)}m 奥${h.d.toFixed(1)}m`).join(' / ')}`);
  const n1 = {}, bad = []; for (const h of group(meshOnRoad(W, { lo: 0.035, hi: 0.3, margin: 0.6, thin: true }), 6)) if (!OKAY.has(h.name)) { n1[h.name] = (n1[h.name] || 0) + 1; if (!MAX[n][h.name]) bad.push(h); }
  const over = Object.keys(MAX[n]).filter((k) => (n1[k] || 0) > MAX[n][k]), t = bad.length + over.length; if (t) ng++;
  console.log(`${t ? 'NG  ' : 'ok  '} ${n}：路面すれすれ（0.035〜0.3m）をふさぐ面 ${bad.length} ${bad.slice(0, 12).map((h) => `${h.name}(${h.x.toFixed(0)},${h.z.toFixed(0)})`).join(' ')}　残り ${JSON.stringify(n1)}${over.length ? ` 増えた ${over}` : ''}`);
  if (n === 'yokohama') { const D = (await import('../src/data/yokohama.js')).default, L = []; for (const R of D.roads) for (const q of R.p) if (q[6] > 0.05) { const d = W.base(q[0], q[1]) - q[4]; if (d > 0.005) L.push([d, q[0], q[1]]); } L.sort((a, b) => b[0] - a[0]); if (L.length) ng++; console.log(`${L.length ? 'NG  ' : 'ok  '} ${n}：橋の路面が地面より低い点 ${L.length} ${L.slice(0, 8).map((e) => `(${e[1].toFixed(0)},${e[2].toFixed(0)}) ${e[0].toFixed(2)}m`).join(' ')}`); }
  if (n === 'yokohama') { // コースの柵：同じ側に 2 枚が重なっていない（縞が段違いに見える）・端が縁石などに着かない 3m 未満の切れ端が無い
    const { LAYOUTS } = await import('../src/data/map.js'), { getCoursePath } = await import('../src/physics/track.js'), bad = []; let m = 0;
    for (const l of LAYOUTS.filter((v) => /^yk_/.test(v.key))) { const p = getCoursePath(l), F = W.W.courseFences(p.C || p, p.corridor), see = W.W.courseSeen(p.C || p).dist; m += F.length; F.forEach((Q, i) => { let len = 0; for (let k = 1; k < Q.length; k++) len += Math.hypot(Q[k][0] - Q[k - 1][0], Q[k][1] - Q[k - 1][1]); if (len < 3 && [Q[0], Q.at(-1)].some((q) => see(q[0], q[1], q[2]) > 1 && !F.some((P, j) => j !== i && P.some((v) => Math.hypot(v[0] - q[0], v[1] - q[1]) < 1)))) bad.push(`${l.key} 短い ${Q[0][0] | 0},${Q[0][1] | 0}`);
      let c = 0; for (let k = 1; k < Q.length - 1; k++) for (let j = 0; j < F.length; j++) if (j !== i) for (let v = 1; v < F[j].length; v++) { const a = F[j][v - 1], b = F[j][v], X = b[0] - a[0], Z = b[1] - a[1], t = Math.max(0, Math.min(1, ((Q[k][0] - a[0]) * X + (Q[k][1] - a[1]) * Z) / (X * X + Z * Z || 1))); if (Math.abs(a[2] - Q[k][2]) < 1 && X * (Q[k + 1][0] - Q[k - 1][0]) + Z * (Q[k + 1][1] - Q[k - 1][1]) > 0 && Math.hypot(a[0] + X * t - Q[k][0], a[1] + Z * t - Q[k][1]) < 0.8) { c++; break; } } if (c > 1 && len >= 3) bad.push(`${l.key} 重なり ${Q[0][0] | 0},${Q[0][1] | 0}`); }); }
    if (bad.length) ng++; console.log(`${bad.length ? 'NG  ' : 'ok  '} コースの柵 ${m}枚：重なり・切れ端 ${bad.length} ${bad.slice(0, 8).join(' / ')}`);
    // コースの当たりの線と見える物のずれ（tools/lib/coursewall.mjs）：見えない壁・通り抜けられる柵が無い
    const { courseWall, spots } = await import('./lib/coursewall.mjs'); for (const l of LAYOUTS.filter((v) => /^yk_/.test(v.key))) { const r = courseWall(W.W, getCoursePath(l)), a = spots(r.wall), b = spots(r.pass), o = (A) => A.slice(0, 8).map((q) => `(${q[0].toFixed(0)},${q[1].toFixed(0)}) ${q[2].toFixed(1)}m`).join(' '); if (a.length + b.length) ng++; console.log(`${a.length + b.length ? 'NG  ' : 'ok  '} ${l.key}：見えない壁 ${a.length} ${o(a)} 通り抜ける柵 ${b.length} ${o(b)}（当たりの線 ${r.n}点、縁石を丸めた角 ${r.soft.toFixed(0)}m）`); } }
}
console.log(ng ? `NG ${ng}` : 'all ok'); process.exit(ng ? 1 : 0);
