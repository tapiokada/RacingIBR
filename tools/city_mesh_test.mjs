// 街（南横浜・尼崎）の見える物が、車の走れる範囲の上に出ていないか：ブラウザなしで 3D を組み立て、すべての面（結合メッシュ・InstancedMesh）を corridor と照合する
// （高さ 0.35〜1.9m・車道の端から 0.45m より内側。空・地面・区画線・当たりのある中央分離帯は除く）。両方で 1 分以内
// usage: node tools/city_mesh_test.mjs [yokohama|amagasaki]
import { buildWorld, meshOnRoad, group } from './lib/citymesh.mjs';
// ほかに見る所：① 路面の上 0.035〜0.3m をふさぐ面（車輪が沈んで見える板・またぐ低い壁。路面は +0.03m に描くので、それより低い物は隠れて見えない） ② 橋の路面が地面より低い所（地面が路面の上に出る）
//   除く物：two＝踏切のレール、#cfd0c8・#6e7178＝首都高の出入口の路面とその縁（車輪はその上に乗る）、#e6e2dc・#ffe0b0・#9a9690・#5a5c60・#6e6a62＝山下の遊歩道の床の印と灯
//   MAX：まだ残っている物の数。増えたら不合格。直したら小さくする（big＝護岸の上の端が橋の車道に 0.05〜0.2m 出る、walk＝隅切りの歩道がとなりの道に重なる、prop＝縁石などの低い物）
const OKAY = new Set(['two', '#cfd0c8', '#6e7178', '#e6e2dc', '#ffe0b0', '#9a9690', '#5a5c60', '#6e6a62']), MAX = { amagasaki: { prop: 25, walk: 23 }, yokohama: { big: 89, walk: 185, prop: 22 } };
let ng = 0;
for (const n of ['amagasaki', 'yokohama'].filter((k) => !process.argv[2] || k === process.argv[2])) {
  const t0 = Date.now(), W = await buildWorld(n), t1 = Date.now(), g = group(meshOnRoad(W)), t2 = Date.now(); if (g.length) ng++;
  console.log(`${g.length ? 'NG  ' : 'ok  '} ${n}：車道の上に出ている物 ${g.length}（組み立て ${((t1 - t0) / 1000).toFixed(1)}秒・照合 ${((t2 - t1) / 1000).toFixed(1)}秒） ${g.slice(0, 12).map((h) => `${h.name}(${h.x.toFixed(0)},${h.z.toFixed(0)}) 高さ${(h.y - W.base(h.x, h.z)).toFixed(1)}m 奥${h.d.toFixed(1)}m`).join(' / ')}`);
  const n1 = {}, bad = []; for (const h of group(meshOnRoad(W, { lo: 0.035, hi: 0.3, margin: 0.6, thin: true }), 6)) if (!OKAY.has(h.name)) { n1[h.name] = (n1[h.name] || 0) + 1; if (!MAX[n][h.name]) bad.push(h); }
  const over = Object.keys(MAX[n]).filter((k) => (n1[k] || 0) > MAX[n][k]), t = bad.length + over.length; if (t) ng++;
  console.log(`${t ? 'NG  ' : 'ok  '} ${n}：路面すれすれ（0.035〜0.3m）をふさぐ面 ${bad.length} ${bad.slice(0, 12).map((h) => `${h.name}(${h.x.toFixed(0)},${h.z.toFixed(0)})`).join(' ')}　残り ${JSON.stringify(n1)}${over.length ? ` 増えた ${over}` : ''}`);
  if (n === 'yokohama') { const D = (await import('../src/data/yokohama.js')).default, L = []; for (const R of D.roads) for (const q of R.p) if (q[6] > 0.05) { const d = W.base(q[0], q[1]) - q[4]; if (d > 0.005) L.push([d, q[0], q[1]]); } L.sort((a, b) => b[0] - a[0]); if (L.length) ng++; console.log(`${L.length ? 'NG  ' : 'ok  '} ${n}：橋の路面が地面より低い点 ${L.length} ${L.slice(0, 8).map((e) => `(${e[1].toFixed(0)},${e[2].toFixed(0)}) ${e[0].toFixed(2)}m`).join(' ')}`); }
}
console.log(ng ? `NG ${ng}` : 'all ok'); process.exit(ng ? 1 : 0);
