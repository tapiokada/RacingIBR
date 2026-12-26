// 南横浜：走れる所（読み込み時に線をならした道＋高速の出入口の連絡路）を clip.py の道に足した写しを作る。usage: node clip_segs.mjs <yokohama.js> <書き出す写し>／戻し：node clip_segs.mjs --back <写し> <yokohama.js>
import fs from 'fs';
const A = process.argv.slice(2), read = (f) => { const t = fs.readFileSync(f, 'utf8'), k = t.indexOf('export default') + 14; return [t.slice(0, k), JSON.parse(t.slice(k).trim().replace(/;$/, ''))]; };
if (A[0] === '--back') { const [, C] = read(A[1]), [h, D] = read(A[2]); D.buildings = C.buildings; fs.writeFileSync(A[2], `${h} ${JSON.stringify(D)};\n`); } else {
  const { yokohamaCorridor } = await import('../../src/render/yokohama.js'), [h, D] = read(A[0]); const S = yokohamaCorridor().segs; D.junctions.push(...S.filter((s) => s.ax === s.bx && s.az === s.bz).map((s) => [s.ax, s.az, s.hw + 0.2])); D.roads.push(...S.map((s) => ({ p: [[s.ax, s.az, s.hw - 0.4], [s.bx, s.bz, s.hw - 0.4]] }))); fs.writeFileSync(A[1], `${h} ${JSON.stringify(D)};\n`);
}
