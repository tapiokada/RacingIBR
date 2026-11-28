// 首都高の地形メッシュが路面（中心・両端）の上にかぶっていないか。トンネル区間は、地面が路面と天井の間（トンネルの中）を通っていないか
import { CIRCUITS, SHUTO5 } from '../src/physics/circuit.js';
import { carveTerrain, meshHeight } from '../src/render/carve.js';
const lanes = [CIRCUITS.c1_outer, CIRCUITS.c1_inner, SHUTO5.U, SHUTO5.D, SHUTO5.UO, SHUTO5.UI, SHUTO5.DO, SHUTO5.DI];
const T = SHUTO5.terrain, H = carveTerrain(T, lanes);
let bad = 0;
for (const C of lanes) {
  const hits = [], tun = [];
  for (let i = 0; i < C.n; i++) {
    const nx = C.tz[i], nz = -C.tx[i];
    if (C.kind[i] === 2) {
      for (const lat of [0, -(C.hw[i] + 0.75), C.hw[i] + 0.75]) {
        const h = meshHeight(T, H, C.x[i] + nx * lat, C.z[i] + nz * lat);
        if (h > C.y[i] - 0.1 && h < C.y[i] + 5.8) { tun.push(Math.round(C.s[i])); break; }
      }
      continue;
    }
    for (const lat of [0, -(C.hw[i] + 0.75), C.hw[i] + 0.75]) {
      const h = meshHeight(T, H, C.x[i] + nx * lat, C.z[i] + nz * lat);
      if (h > C.y[i] - 0.1) { hits.push(Math.round(C.s[i])); break; }
    }
  }
  bad += hits.length + tun.length;
  console.log(`${hits.length + tun.length ? 'NG' : 'ok'} ${C.id}: 地面がかぶる点 ${hits.length}${hits.length ? `（s=${hits.slice(0, 8).join(',')}…）` : ''}　トンネルの中を地面が通る点 ${tun.length}${tun.length ? `（s=${tun.slice(0, 8).join(',')}…）` : ''}`);
}
process.exitCode = bad ? 1 : 0;
