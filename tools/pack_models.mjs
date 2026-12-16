// 車の3Dモデル（assets/models/*.glb）を dist/models/<名前>.js にする（npm run build で実行）
// 中身は GLB を base64 にした文字列を window.__glbData に入れるだけのスクリプト。
// index.html を file:// で開くと fetch() / XHR でローカルのファイルを読めないため、<script> タグで読み込める形にしている（src/render/glbCars.js の loadGlbCars）
import fs from 'fs';
import path from 'path';

const src = 'assets/models', dst = 'dist/models';
fs.mkdirSync(dst, { recursive: true });
const names = fs.readdirSync(src).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));
for (const f of fs.readdirSync(dst)) if (f.endsWith('.js') && !names.includes(f.slice(0, -3))) fs.unlinkSync(path.join(dst, f)); // 消したモデルの残りを掃除
let total = 0;
for (const n of names) {
  const out = path.join(dst, n + '.js');
  const glb = path.join(src, n + '.glb');
  const body = `(window.__glbData=window.__glbData||{})[${JSON.stringify(n)}]="${fs.readFileSync(glb).toString('base64')}";\n`;
  if (!fs.existsSync(out) || fs.readFileSync(out, 'utf8') !== body) fs.writeFileSync(out, body);
  total += body.length;
}
console.log(`dist/models: ${names.length} models, ${(total / 1048576).toFixed(1)}MB`);
