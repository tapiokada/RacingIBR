// 街の外の遠い明かり：地平線をぐるりと囲む帯の絵 1 枚（空といっしょにカメラについてくる。描画 1 回）。
// 尼崎＝中層の団地と工場の煙突、東（大阪側）に高いビルのかたまり。南横浜＝湾の向こう岸の低い明かりと工場、北に高いビル
import * as THREE from 'three';
import { canvasTex, rng } from './world.js';

export function farCity(area) {
  const ama = area === 'amagasaki', W = 4096, H = 192, R = 2250, TOP = 250; // 1 周 14.1km を 4096 に：横 3.45m・縦 1.3m（遠くなので少し大きめに描く）
  const map = canvasTex(W, H, (g) => {
    const r = rng(ama ? 71 : 93), bx = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); }, hot = ama ? [0, 0.075] : [0.6, 0.07]; g.clearRect(0, 0, W, H);
    const lamp = ['#ffd9a0', '#ffe8c4', '#e8f0ff', '#ffc070'];
    for (let pass = 0; pass < 2; pass++) for (let x = 0; x < W;) {
      const u = x / W, du = Math.min(Math.abs(u - hot[0]), 1 - Math.abs(u - hot[0])), c = Math.max(0, 1 - du / hot[1]), q = r(), slab = ama && q < 0.55, w = c > 0 && q < 0.6 ? 7 + r() * 9 : slab ? 18 + r() * 24 : 6 + r() * 20, h = c > 0 && q < 0.6 ? 26 + r() * 78 * c : slab ? 17 + r() * 13 : 7 + r() * (ama ? 19 : 14), y = H - 20 - h * (pass ? 0.8 : 1);
      if (r() < (pass ? 0.72 : 0.6)) { bx(x, y, w, H - y, pass ? '#15131c' : '#1c1826'); const p = slab ? 0.6 : 0.4, st = slab ? 3 : 2.5; for (let a = 1; a < w - 1.5; a += st) for (let b = 2; b < h; b += 3.5) if (r() < p) { g.globalAlpha = 0.5 + r() * 0.5; bx(x + a, y + b, 1.5, 2, lamp[(r() * 4) | 0]); } g.globalAlpha = 1; if (h > 40) { bx(x + w / 2, y - 2, 2, 2, '#ff3a30'); } }
      x += w * (0.7 + r() * 0.8);
    }
    for (let k = 0; k < (ama ? 9 : 14); k++) { const x = r() * W, h = 26 + r() * 22; bx(x, H - 20 - h, 1.6, h, '#2a2430'); bx(x, H - 21 - h, 2, 2, '#ff4a38'); bx(x, H - 20 - h * 0.5, 2, 1, '#ff4a38'); } // 煙突・鉄塔の赤い灯
    for (let k = 0; k < 900; k++) { g.globalAlpha = 0.4 + r() * 0.6; bx(r() * W, H - 25 + r() * 7, 1.5 + r(), 1.5, r() < 0.3 ? '#ffa850' : lamp[(r() * 4) | 0]); } g.globalAlpha = 1;
  }, false);
  map.wrapS = THREE.RepeatWrapping; map.anisotropy = 4;
  const geo = new THREE.CylinderGeometry(R, R, TOP, 96, 1, true), m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false }));
  // 円柱の内側から見ると絵は左右が逆になるだけ（文字はない）。絵の下 20/192 は地平線より下
  m.position.y = TOP / 2 - (TOP * 20) / H - 2; m.frustumCulled = false; m.renderOrder = -8; return m;
}
