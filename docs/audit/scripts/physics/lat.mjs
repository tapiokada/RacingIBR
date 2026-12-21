const ROOT = new URL('../../../../', import.meta.url).href;
import { carLimits } from '../../../../src/physics/limits.js';
import { buildSpec, stockEquip } from '../../../../src/physics/spec.js';
for (const id of ['SWIFT-S','AE86-LV','86-GR','S2K-AP','R34-GTR','R35-GTR','GT3-997','NSX-NA1','CAYMAN-S','M3-E46']) {
  const s = buildSpec(id, stockEquip(id)); const L = carLimits(s);
  console.log(id, s.mass.toFixed(0), 'mu', s.mu.toFixed(3), JSON.stringify(L).slice(0,200));
}
