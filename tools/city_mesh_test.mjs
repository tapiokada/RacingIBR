// 街（南横浜・尼崎）の見える物が、車の走れる範囲の上に出ていないか：ブラウザなしで 3D を組み立て、すべての面（結合メッシュ・InstancedMesh）を corridor と照合する
// （高さ 0.35〜1.9m・車道の端から 0.45m より内側。空・地面・区画線・当たりのある中央分離帯は除く）。両方で 1 分以内
// usage: node tools/city_mesh_test.mjs [yokohama|amagasaki]
import { buildWorld, meshOnRoad, group } from './lib/citymesh.mjs';
let ng = 0;
for (const n of ['amagasaki', 'yokohama'].filter((k) => !process.argv[2] || k === process.argv[2])) {
  const t0 = Date.now(), W = await buildWorld(n), t1 = Date.now(), g = group(meshOnRoad(W)), t2 = Date.now(); if (g.length) ng++;
  console.log(`${g.length ? 'NG  ' : 'ok  '} ${n}：車道の上に出ている物 ${g.length}（組み立て ${((t1 - t0) / 1000).toFixed(1)}秒・照合 ${((t2 - t1) / 1000).toFixed(1)}秒） ${g.slice(0, 12).map((h) => `${h.name}(${h.x.toFixed(0)},${h.z.toFixed(0)}) 高さ${(h.y - W.base(h.x, h.z)).toFixed(1)}m 奥${h.d.toFixed(1)}m`).join(' / ')}`);
}
console.log(ng ? `NG ${ng}` : 'all ok'); process.exit(ng ? 1 : 0);
