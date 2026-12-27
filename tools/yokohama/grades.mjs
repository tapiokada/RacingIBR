// 南横浜の路面の高さ（render/yokohama.js の solveGrades）を計算して、src/data/yokohama_grades.js に入れる。道・地形・高さの計算を変えたら動かす
// usage: node tools/yokohama/grades.mjs
import fs from 'fs';
globalThis.__YK_SOLVE = true;
const { YOKO_GRADES: G, packMM } = await import('../../src/render/yokohama.js'), d = packMM(G.mm);
fs.writeFileSync('src/data/yokohama_grades.js', `// 南横浜の路面の高さの計算済みの値（作る：node tools/yokohama/grades.mjs。手で直さない）。1 点 2 バイト：道のデータの高さとの差 [mm]\nexport default { key: ${G.key}, n: ${G.mm.length}, d: '${d}' };\n`);
console.log('点', G.mm.length, '大きさ', (d.length / 1024).toFixed(0) + 'KB');
