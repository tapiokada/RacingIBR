// 広いコースの大きな形（地形・路面・木の集まり）を升目ごとに分ける。
// 1つの塊のままだと、ニュル北コースでは 20km 分を毎フレーム全部描いていた（見えている所だけでなく。鏡でももう一度）。
// 分けるのは描く単位だけ：頂点・素材は同じ物を使うので、見た目は変わらない
import * as THREE from 'three';

export const CHUNK = 500; // 升目の大きさ[m]
const MIN_R = 900;        // これより小さい物は分けない（ふつうのサーキットはそのまま）
const MIN_TRI = 6000;

export function splitLarge(scene, cell = CHUNK) {
  const big = [];
  scene.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.material.transparent || o.children.length || !o.frustumCulled || !o.geometry.index) return;
    const g = o.geometry, n = (g.index.count / 3) * (o.isInstancedMesh ? o.count : 1);
    if (n < MIN_TRI || Object.keys(g.morphAttributes).length || g.drawRange.count !== Infinity) return;
    if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); } else if (!g.boundingSphere) g.computeBoundingSphere();
    if ((o.isInstancedMesh ? o.boundingSphere : g.boundingSphere).radius >= MIN_R) big.push(o);
  });
  let made = 0;
  for (const o of big) {
    const parts = o.isInstancedMesh ? splitInstanced(o, cell) : splitMesh(o, cell);
    for (const m of parts) {
      m.name = o.name; m.renderOrder = o.renderOrder; m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.visible = o.visible;
      m.layers.mask = o.layers.mask; m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale); m.userData = o.userData;
      o.parent.add(m); made++;
    }
    o.removeFromParent();
    if (o.isInstancedMesh) o.dispose();
  }
  return { from: big.length, to: made };
}

const keyOf = (x, z, c) => (Math.floor(x / c) + 4096) * 8192 + Math.floor(z / c) + 4096;

function splitInstanced(o, cell) {
  const M = o.instanceMatrix.array, by = new Map();
  for (let i = 0; i < o.count; i++) { const k = keyOf(M[i * 16 + 12], M[i * 16 + 14], cell); if (!by.has(k)) by.set(k, []); by.get(k).push(i); }
  return [...by.values()].map((list) => {
    const m = new THREE.InstancedMesh(o.geometry, o.material, list.length);
    list.forEach((i, k) => m.instanceMatrix.array.set(M.subarray(i * 16, i * 16 + 16), k * 16));
    if (o.instanceColor) { m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3); list.forEach((i, k) => m.instanceColor.array.set(o.instanceColor.array.subarray(i * 3, i * 3 + 3), k * 3)); }
    m.computeBoundingSphere();
    return m;
  });
}

function splitMesh(o, cell) {
  const g = o.geometry, I = g.index.array, P = g.attributes.position, by = new Map();
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    const k = keyOf((P.getX(a) + P.getX(b) + P.getX(c)) / 3, (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3, cell);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(a, b, c);
  }
  const v = new THREE.Vector3(), box = new THREE.Box3();
  return [...by.values()].map((idx) => {
    const q = new THREE.BufferGeometry();
    for (const [n, a] of Object.entries(g.attributes)) q.setAttribute(n, a); // 頂点は共有
    q.setIndex(new THREE.BufferAttribute(I.constructor.from(idx), 1));
    box.makeEmpty(); for (const i of idx) box.expandByPoint(v.fromBufferAttribute(P, i));
    q.boundingBox = box.clone(); q.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); // 共有の頂点全部ではなく、この升目の分だけ
    return new THREE.Mesh(q, o.material);
  });
}
