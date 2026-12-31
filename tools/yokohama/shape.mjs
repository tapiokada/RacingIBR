// 南横浜の「どこを描くか」の答え（render/cityTape.js）を計算して、src/data/city_shape.js に入れる。道のデータ・路面・縁石・地面の描き方を変えたら動かす（grades.mjs の後）
// usage: node tools/yokohama/shape.mjs
import fs from 'fs';
import { buildWorld } from '../lib/citymesh.mjs';
globalThis.__YK_TAPE = 1; await buildWorld('yokohama'); const { key, d } = globalThis.__YK_TAPE;
fs.writeFileSync('src/data/city_shape.js', `// 南横浜の路面・縁石・地面の形の計算済みの答え（作る：node tools/yokohama/shape.mjs。手で直さない）\nexport default { key: ${key}, d: '${d}' };\n`);
console.log('大きさ', (d.length / 1024).toFixed(0) + 'KB', '番号', key);
