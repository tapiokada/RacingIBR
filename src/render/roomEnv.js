// 映り込みの環境（部屋の明かり）：どのエリア・ガレージも同じ物なので、描画器ごとに 1 回だけ作って使い回す
// （エリアを作るたびに作っていたので、行き来のたびに形 36・画像 8 が GPU に残っていた。使い回しなので dispose しない）
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
const cache = new WeakMap();
export function roomEnv(renderer) {
  let t = cache.get(renderer); if (t) return t;
  const pm = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
  t = pm.fromScene(room, 0.04).texture; room.dispose?.(); pm.dispose?.();
  cache.set(renderer, t); return t;
}
