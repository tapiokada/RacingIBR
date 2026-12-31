// 南横浜の計算済みの形の答え（src/data/city_shape.js）が、今の道・描き方と合っているか。合わなければ node tools/yokohama/shape.mjs で作り直す
import SHAPE from '../src/data/city_shape.js';
import { buildWorld } from './lib/citymesh.mjs';
globalThis.__YK_TAPE = 1; await buildWorld('yokohama'); const T = globalThis.__YK_TAPE; globalThis.__YK_TAPE = null;
const w = await buildWorld('yokohama'), ok = T.key === SHAPE.key && T.d === SHAPE.d && w.W.shapeFrom === 'data' && SHAPE.d.length < 300 * 1024;
console.log(ok ? 'OK' : 'NG', '計算済みの形', `${(SHAPE.d.length / 1024).toFixed(0)}KB`, '番号', T.key === SHAPE.key, '答え', T.d === SHAPE.d, '使った', w.W.shapeFrom); if (!ok) { console.log('→ node tools/yokohama/shape.mjs で作り直す'); process.exit(1); }
