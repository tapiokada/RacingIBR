// ブレーキランプの光：テールランプの位置に赤い光（加算合成のスプライト）を置き、ブレーキを踏んでいる間だけ表示する。
// モデルのテールランプの素材が分からない車種（テクスチャ1枚にまとめられたモデルなど）でも、ブレーキが後ろから見て分かるように
import * as THREE from 'three';

let tex = null;
function glowTexture() {
  if (tex) return tex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,90,70,1)'); r.addColorStop(0.25, 'rgba(255,20,10,0.95)'); r.addColorStop(0.55, 'rgba(230,0,0,0.35)'); r.addColorStop(1, 'rgba(255,0,0,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  tex = new THREE.CanvasTexture(c);
  return tex;
}
let mat = null;

// body：車体のグループ、points：[[x, y, z], ...]（車体の座標。後ろが −z）。返り値のグループの visible で点灯
export function addBrakeGlow(body, points, size = 0.45) {
  if (typeof document === 'undefined') return null;
  mat ||= new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffffff, depthWrite: false, transparent: true, toneMapped: false, fog: false }); // 白い車体の上でも赤く見えるよう、加算合成にしない
  const grp = new THREE.Group();
  for (const [x, y, z] of points) { const s = new THREE.Sprite(mat); s.position.set(x, y, z); s.scale.set(size, size * 0.62, 1); grp.add(s); }
  grp.visible = false;
  body.add(grp);
  return grp;
}

// GLB のモデルの後ろ側の形から、テールランプの位置を推定：後ろから前へ光線を当て、
// 車体の後ろの面（一番後ろから 0.3m 以内）の一番高い所（トランクの縁）の少し下、左右は車幅の端から 0.3m 内側
// テールランプの素材が分かる車種は、その素材の頂点の範囲（左右それぞれ）の中心。isTail：素材の判定
function lampsFromMaterial(node, isTail) {
  const box = { '-1': new THREE.Box3(), '1': new THREE.Box3() }, v = new THREE.Vector3();
  node.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry, pos = g.attributes.position, idx = g.index, mats = Array.isArray(o.material) ? o.material : [o.material];
    const groups = g.groups.length ? g.groups : [{ start: 0, count: idx ? idx.count : pos.count, materialIndex: 0 }];
    for (const gr of groups) {
      if (!isTail(mats[gr.materialIndex || 0])) continue;
      for (let k = gr.start; k < gr.start + gr.count; k++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(o.matrixWorld);
        if (v.z > 0 || Math.abs(v.x) < 0.15) continue; // 後ろ半分・中央（ナンバー灯・ハイマウント）以外
        box[v.x < 0 ? '-1' : '1'].expandByPoint(v);
      }
    }
  });
  if (box['-1'].isEmpty() || box['1'].isEmpty()) return null;
  return [-1, 1].map((sx) => { const b = box[sx], c = b.getCenter(new THREE.Vector3()); return [c.x, c.y, b.min.z - 0.03]; });
}

// テクスチャ（またはマテリアルの色）が赤い所＝テールランプのレンズ。車体の後ろの外側寄りの頂点だけ見る。左右それぞれの中央値
const pixCache = new WeakMap();
function pixels(img) {
  if (!img || !img.width) return null;
  if (!pixCache.has(img)) {
    try { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); pixCache.set(img, { d: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height }); } catch (e) { pixCache.set(img, null); }
  }
  return pixCache.get(img);
}
const isRed = (r, g, b) => r > 0.45 && g < r * 0.45 && b < r * 0.45;
function lampsFromRed(node, W, skip) {
  node.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(node), zr = bb.min.z;
  const pts = { '-1': [], '1': [] }, v = new THREE.Vector3();
  node.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry, pos = g.attributes.position, uv = g.attributes.uv, mats = Array.isArray(o.material) ? o.material : [o.material];
    const idx = g.index, groups = g.groups.length ? g.groups : [{ start: 0, count: idx ? idx.count : pos.count, materialIndex: 0 }];
    for (const gr of groups) {
      const m = mats[gr.materialIndex || 0];
      if (!m || skip(m)) continue;
      const P = m.map && uv ? pixels(m.map.image) : null, col = m.color || new THREE.Color(1, 1, 1);
      if (!P && !isRed(col.r, col.g, col.b)) continue;
      for (let k = gr.start; k < gr.start + gr.count; k++) {
        const i = idx ? idx.getX(k) : k;
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (v.z > zr + 0.45 || Math.abs(v.x) < 0.2 || v.y < 0.3) continue;
        if (P) {
          let u = uv.getX(i) % 1, w = uv.getY(i) % 1; if (u < 0) u += 1; if (w < 0) w += 1;
          const px = Math.min(P.w - 1, (u * P.w) | 0), py = Math.min(P.h - 1, (w * P.h) | 0), q = (py * P.w + px) * 4;
          if (!isRed((P.d[q] / 255) * col.r, (P.d[q + 1] / 255) * col.g, (P.d[q + 2] / 255) * col.b)) continue;
        }
        pts[v.x < 0 ? '-1' : '1'].push([v.x, v.y, v.z]);
      }
    }
  });
  if (pts['-1'].length < 4 || pts['1'].length < 4) return null;
  const med = (a) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
  return [-1, 1].map((sx) => { const a = pts[sx]; return [med(a.map((p) => p[0])), med(a.map((p) => p[1])), Math.min(...a.map((p) => p[2])) - 0.03]; });
}

// 左右対称に（片側だけ別の赤い部品を拾ってずれることがあるので、左右の平均）
const mirror = (p) => { if (!p) return p; const x = (Math.abs(p[0][0]) + Math.abs(p[1][0])) / 2, y = (p[0][1] + p[1][1]) / 2, z = Math.min(p[0][2], p[1][2]); return [[-x, y, z], [x, y, z]]; };
const cache = {};
export const LAMP_POINTS = cache;
export function rearLampPoints(id, node, W, override = {}, isTail = null) {
  if (cache[id]) return cache[id];
  node.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(), dir = new THREE.Vector3(0, 0, 1);
  const hitZ = (xx, y) => { rc.set(new THREE.Vector3(xx, y, -10), dir); const h = rc.intersectObject(node, true)[0]; return h ? h.point.z : null; };
  // 手で指定（x・y とも）：その高さの車体の後ろの面
  if (override.x != null && override.y != null) return (cache[id] = [-1, 1].map((sx) => [sx * override.x, override.y, (hitZ(sx * override.x, override.y) ?? -W) - 0.04]));
  let p = null;
  if (isTail && !override.noMat) p = mirror(lampsFromMaterial(node, isTail));
  if (!p && !override.profile) p = mirror(lampsFromRed(node, W, override.skip || (() => false)));
  if (p) {
    if (override.x != null) p = p.map(([x, y, z]) => [Math.sign(x) * override.x, y, z]); // 左右の位置だけ直す
    return (cache[id] = p);
  }
  const x = override.x ?? W / 2 - 0.3; // 見つからないとき：後ろの面の一番高い所（トランクの縁）の少し下
  let zMin = 1e9;
  const prof = [];
  for (let y = 0.25; y <= 1.4; y += 0.02) { const z = hitZ(x, y); prof.push([y, z]); if (z != null) zMin = Math.min(zMin, z); }
  let top = 0.75;
  for (const [y, z] of prof) if (z != null && z < zMin + 0.3) top = y;
  const y = override.y ?? top - 0.1;
  const pts = [-1, 1].map((sx) => { const z = hitZ(sx * x, y); return [sx * x, y, (z ?? zMin) - 0.04]; });
  return (cache[id] = pts);
}
