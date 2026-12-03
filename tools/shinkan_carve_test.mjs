// 新環状の地形メッシュ（5号・C1 の 20m 格子／新環状の 50m 格子）が、トンネルの中（路面〜天井）を通っていないか・路面の上にかぶっていないか
// 描画（src/render/c1.js の buildGround）と同じ削り方で確認する
import { CIRCUITS, SHUTO5, SHINKAN, SHINKAN_LANES } from '../src/physics/circuit.js';
import { carveTerrain, meshHeight, SK_CARVE_MARGIN } from '../src/render/carve.js';
const lanes = [CIRCUITS.c1_outer, CIRCUITS.c1_inner, SHUTO5.U, SHUTO5.D, SHUTO5.UO, SHUTO5.UI, SHUTO5.DO, SHUTO5.DI, ...SHINKAN_LANES];
const T = SHUTO5.terrain, K = SHINKAN.terrain;
const HT = carveTerrain(T, lanes), HK = carveTerrain(K, lanes, 50, SK_CARVE_MARGIN);
const inS5 = (x, z) => x > T.x0 + T.cell && x < T.x0 + (T.nx - 2) * T.cell && z > T.z0 + T.cell && z < T.z0 + (T.nz - 2) * T.cell;
const inT = (x, z) => x >= T.x0 && x <= T.x0 + (T.nx - 1) * T.cell && z >= T.z0 && z <= T.z0 + (T.nz - 1) * T.cell;
// その点の上下にある地形メッシュの高さ（描かれているものすべて）
function heights(x, z) {
  const out = [];
  if (inT(x, z)) out.push(meshHeight(T, HT, x, z));
  const i = Math.floor((x - K.x0) / K.cell), j = Math.floor((z - K.z0) / K.cell), x0 = K.x0 + i * K.cell, z0 = K.z0 + j * K.cell;
  if (!(inS5(x0, z0) && inS5(x0 + K.cell, z0 + K.cell))) out.push(meshHeight(K, HK, x, z));
  return out;
}
let bad = 0;
for (const C of SHINKAN_LANES) {
  const hits = [], tun = [];
  for (let i = 0; i < C.n; i++) {
    const nx = C.tz[i], nz = -C.tx[i], T2 = C.kind[i] === 2;
    for (const lat of [0, -(C.hw[i] + 0.75), C.hw[i] + 0.75]) {
      const hs = heights(C.x[i] + nx * lat, C.z[i] + nz * lat);
      if (T2 ? hs.some((h) => h > C.y[i] - 0.1 && h < C.y[i] + 5.8) : hs.some((h) => h > C.y[i] - 0.1)) { (T2 ? tun : hits).push(Math.round(C.s[i])); break; }
    }
  }
  bad += hits.length + tun.length;
  console.log(`${hits.length + tun.length ? 'NG' : 'ok'} ${C.id}: 地面がかぶる点 ${hits.length}${hits.length ? `（s=${hits.slice(0, 8).join(',')}…）` : ''}　トンネルの中を地面が通る点 ${tun.length}${tun.length ? `（s=${tun.slice(0, 8).join(',')}…）` : ''}`);
}
process.exitCode = bad ? 1 : 0;
