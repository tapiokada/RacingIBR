// 雨（ライセンス試験のウェット）：カメラのまわりに降る雨の筋と、暗く白っぽい霧。dispose で元の霧・背景に戻す
import * as THREE from 'three';

const N = 2600; // 雨の筋の数
const BOX = { w: 70, h: 34, d: 70 }; // カメラのまわりの範囲 [m]
const FALL = 13; // 落ちる速さ [m/s]
const LEN = 0.7; // 筋の長さ [m]

export class Rain {
  // fog：false なら霧・背景を変えない（ニュル24h：昼夜と雨の霧は Night.set がまとめて決める）
  constructor(scene, { fog = true } = {}) {
    this.scene = scene; this.fogOn = fog;
    this.saved = { fog: scene.fog, bg: scene.background };
    this.wetFog = new THREE.Fog(0x3b3f48, 40, 620); this.wetBg = new THREE.Color(0x30333b);
    if (fog) { scene.fog = this.wetFog; scene.background = this.wetBg; }
    this.on = true;
    scene.userData.rainOn = true; // 走りの演出（render/effects.js）：雨の間は水しぶき、スキッドマークは付けない
    const pos = new Float32Array(N * 6);
    this.p = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { this.p[i * 3] = (Math.random() - 0.5) * BOX.w; this.p[i * 3 + 1] = Math.random() * BOX.h; this.p[i * 3 + 2] = (Math.random() - 0.5) * BOX.d; }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.mesh = new THREE.LineSegments(this.geo, new THREE.LineBasicMaterial({ color: 0xaab4c8, transparent: true, opacity: 0.45, fog: false }));
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  // cam：カメラ（雨はカメラのまわりに置き直す）、vx・vz：車の速さ（走ると雨が斜めに流れる）
  update(dt, cam, vx = 0, vz = 0) {
    const a = this.geo.attributes.position.array, p = this.p;
    const cx = cam.position.x, cy = cam.position.y - BOX.h * 0.4, cz = cam.position.z;
    const sx = -vx * 0.03, sz = -vz * 0.03; // 筋の傾き
    for (let i = 0; i < N; i++) {
      let y = p[i * 3 + 1] - FALL * dt;
      if (y < 0) y += BOX.h;
      p[i * 3 + 1] = y;
      // カメラから見て箱の中に収める（カメラが動いても雨が途切れない）
      let x = p[i * 3], z = p[i * 3 + 2];
      x = ((((x - cx) % BOX.w) + BOX.w * 1.5) % BOX.w) - BOX.w / 2 + cx;
      z = ((((z - cz) % BOX.d) + BOX.d * 1.5) % BOX.d) - BOX.d / 2 + cz;
      p[i * 3] = x; p[i * 3 + 2] = z;
      const k = i * 6;
      a[k] = x; a[k + 1] = cy + y; a[k + 2] = z;
      a[k + 3] = x + sx * LEN; a[k + 4] = cy + y - LEN; a[k + 5] = z + sz * LEN;
    }
    this.geo.attributes.position.needsUpdate = true;
  }

  // 部分的な雨：降っている区間だけ雨と霧（off で元の空に戻す）
  setActive(on) {
    if (on === this.on) return;
    this.on = on; this.mesh.visible = on;
    this.scene.userData.rainOn = on;
    if (!this.fogOn) return;
    this.scene.fog = on ? this.wetFog : this.saved.fog;
    this.scene.background = on ? this.wetBg : this.saved.bg;
  }

  dispose() {
    this.scene.userData.rainOn = false;
    this.scene.remove(this.mesh);
    this.geo.dispose();
    this.mesh.material.dispose();
    this.scene.fog = this.saved.fog;
    this.scene.background = this.saved.bg;
  }
}
