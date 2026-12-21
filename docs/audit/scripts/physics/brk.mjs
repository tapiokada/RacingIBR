const ROOT = new URL('../../../../', import.meta.url).href;
import { stop } from '../../../../tools/brake_test.mjs';
import { stockEquip } from '../../../../src/physics/spec.js';
for (const id of ['86-GR','R34-GTR']) for (const b of ['brk_stock','brk_pad','brk_big','brk_full']) for (const tire of ['tire_street','tire_s']) {
  const eq = { ...stockEquip(id), brake: b, tire };
  for (let k=0;k<1;k++){ const r = stop(id, 100, { equip: eq }); const r2=stop(id,200,{equip:eq}); console.log(id, b, tire, '100-0', r.d.toFixed(1)+'m', '200-0', r2.d.toFixed(1)+'m'); }
}
