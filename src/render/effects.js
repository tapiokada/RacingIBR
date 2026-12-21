// 走りの演出（B13）：タイヤスモーク・土ぼこり・火花・ぼかした楕円の影
// ・パーティクルはワールド（シーン）ごとに1組だけ作り、決まった数（上限）を使い回す。形・素材を毎フレーム作らない
//   （板1枚のインスタンス描画。1種類につき描画1回）。ワールドを捨てるとき（game.js の disposeWorld）にシーンごと返す
// ・遠くの車（カメラから SMOKE_FAR m 以上）はスモークを出さない（ニュルの60台など）。火花は SPARK_FAR m まで
// ・影：ぼかした楕円のテクスチャを1枚だけ作り、全部の車で形・素材を共有する
import * as THREE from 'three';

const SMOKE_MAX = 360, SPARK_MAX = 192;
const SMOKE_FAR = 110, SMOKE_NEAR = 45, SPARK_FAR = 150;

// ---- 影（共有） ----
let shadowGeo = null, shadowMat = null;
function shadowTexture() {
  const S = 64, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(0,0,0,0.62)');
  gr.addColorStop(0.45, 'rgba(0,0,0,0.52)');
  gr.addColorStop(0.75, 'rgba(0,0,0,0.2)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
// 車の下の影（W：車幅、L：全長[m]）。root の子にして使う（路面の傾きに合わせて車と一緒に傾く）
export function makeCarShadow(W, L) {
  if (!shadowGeo) {
    shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowMat = new THREE.MeshBasicMaterial({ map: typeof document !== 'undefined' ? shadowTexture() : null, color: 0x000000, transparent: true, depthWrite: false });
    shadowMat.userData.shared = true;
  }
  const m = new THREE.Mesh(shadowGeo, shadowMat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.035;
  m.scale.set(W * 1.35, L * 1.18, 1);
  m.renderOrder = 1;
  return m;
}

// ---- パーティクル（板のインスタンス描画） ----
const VERT = /* glsl */`
attribute vec3 iPos; attribute vec4 iCol; attribute vec3 iVel; attribute float iSize;
uniform float uStretch;
varying vec4 vCol; varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vCol = iCol; vUv = position.xy;
  vec4 mvPosition = modelViewMatrix * vec4(iPos, 1.0);
  vec2 q = position.xy * iSize;
  if (uStretch > 0.0) { // 火花：速度の向きに伸ばす
    vec2 v = (modelViewMatrix * vec4(iVel, 0.0)).xy;
    float l = length(v);
    // (n, d) は回転にする（鏡映にすると板が裏向きになって消える）
    if (l > 1e-3) { vec2 d = v / l; vec2 n = vec2(d.y, -d.x); q = n * position.x * iSize + d * position.y * (iSize + l * uStretch); }
  }
  mvPosition.xy += q;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
uniform float uLight; uniform float uHard;
varying vec4 vCol; varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  float r = length(vUv) * 2.0;
  if (r > 1.0) discard;
  float a = uHard > 0.0 ? (1.0 - r * r) : pow(1.0 - r, 1.6);
  gl_FragColor = vec4(vCol.rgb * uLight, vCol.a * a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

class Pool {
  constructor(max, { additive = false, stretch = 0, fog = true }) {
    this.max = max; this.n = 0;
    const f = () => new Float32Array(max);
    this.px = f(); this.py = f(); this.pz = f(); this.vx = f(); this.vy = f(); this.vz = f();
    this.age = f(); this.life = f(); this.s0 = f(); this.s1 = f(); this.a0 = f(); this.cr = f(); this.cg = f(); this.cb = f();
    const g = new THREE.InstancedBufferGeometry();
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    const ia = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.aPos = ia(3); this.aCol = ia(4); this.aVel = ia(3); this.aSize = ia(1);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iCol', this.aCol); g.setAttribute('iVel', this.aVel); g.setAttribute('iSize', this.aSize);
    g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uLight: { value: 1 }, uStretch: { value: stretch }, uHard: { value: additive ? 1 : 0 } }]),
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: !additive, // 火花はトーンマップで白っぽくしない
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 6 : 5;
    this.geo = g;
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, a0, r, g, b) {
    if (this.n >= this.max) return false;
    const i = this.n++;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.age[i] = 0; this.life[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = a0; this.cr[i] = r; this.cg[i] = g; this.cb[i] = b;
    return true;
  }
  kill(i) {
    const j = --this.n;
    if (i === j) return;
    for (const k of ['px', 'py', 'pz', 'vx', 'vy', 'vz', 'age', 'life', 's0', 's1', 'a0', 'cr', 'cg', 'cb']) this[k][i] = this[k][j];
  }
  // drag：空気の抵抗[1/s]、grav：重力[m/s²]（下向き正）、rise：浮き上がり[m/s²]、fadeIn：出始めに濃くなるまでの割合
  step(dt, drag, grav, rise, fadeIn) {
    const k = Math.exp(-drag * dt);
    const P = this.aPos.array, C = this.aCol.array, V = this.aVel.array, S = this.aSize.array;
    for (let i = 0; i < this.n;) {
      const age = (this.age[i] += dt);
      if (age >= this.life[i]) { this.kill(i); continue; }
      this.vx[i] *= k; this.vz[i] *= k; this.vy[i] = this.vy[i] * k + (rise - grav) * dt;
      this.px[i] += this.vx[i] * dt; this.py[i] += this.vy[i] * dt; this.pz[i] += this.vz[i] * dt;
      const t = age / this.life[i];
      const a = this.a0[i] * (fadeIn > 0 ? Math.min(1, t / fadeIn) : 1) * (1 - t) * (1 - t * 0.3);
      P[i * 3] = this.px[i]; P[i * 3 + 1] = this.py[i]; P[i * 3 + 2] = this.pz[i];
      V[i * 3] = this.vx[i]; V[i * 3 + 1] = this.vy[i]; V[i * 3 + 2] = this.vz[i];
      C[i * 4] = this.cr[i]; C[i * 4 + 1] = this.cg[i]; C[i * 4 + 2] = this.cb[i]; C[i * 4 + 3] = a;
      S[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * Math.sqrt(t);
      i++;
    }
    this.geo.instanceCount = this.n;
    if (this.n > 0) for (const [a, w] of [[this.aPos, 3], [this.aCol, 4], [this.aVel, 3], [this.aSize, 1]]) {
      a.clearUpdateRanges(); a.addUpdateRange(0, this.n * w); a.needsUpdate = true;
    }
  }
  clear() { this.n = 0; this.geo.instanceCount = 0; }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

const rnd = (a, b) => a + Math.random() * (b - a);

export class CarFx {
  constructor(scene) {
    this.scene = scene;
    this.smoke = new Pool(SMOKE_MAX, {});
    this.sparks = new Pool(SPARK_MAX, { additive: true, stretch: 0.06 });
    scene.add(this.smoke.mesh, this.sparks.mesh);
    this.baseEnv = scene.environmentIntensity ?? 1;
  }

  // entries：DriveSession の車。cam：カメラ（遠い車を間引く）
  update(dt, entries, cam) {
    if (dt <= 0) return;
    const cx = cam ? cam.position.x : 0, cz = cam ? cam.position.z : 0;
    for (const e of entries) {
      if (e.sleep) { e.fxDv = 0; continue; }
      const c = e.car;
      const d2 = cam ? (c.x - cx) ** 2 + (c.z - cz) ** 2 : 0;
      if (e.fxDv) { if (d2 < SPARK_FAR * SPARK_FAR) this.emitSparks(c, e.fxDv); e.fxDv = 0; }
      if (d2 < SMOKE_FAR * SMOKE_FAR && e.model.visible !== false) this.emitSmoke(e, dt, d2 < SMOKE_NEAR * SMOKE_NEAR ? 1 : 0.45);
    }
    // 夜（night.js が環境光を落とす）はスモークも暗く
    const env = this.scene.environmentIntensity ?? 1;
    this.smoke.mat.uniforms.uLight.value = Math.max(0.12, Math.min(1, env / (this.baseEnv || 1)));
    this.smoke.step(dt, 1.1, 0, 0.5, 0.12);
    this.sparks.step(dt, 1.2, 9.8, 0, 0);
  }

  emitSmoke(e, dt, lod) {
    const c = e.car;
    if (c.air > 0 || !c.wheelSlip) return;
    const f0 = Math.sin(c.h), f1 = Math.cos(c.h), r0 = -f1, r1 = f0;
    const wx = f0 * c.vu + r0 * c.vv, wz = f1 * c.vu + r1 * c.vv; // 車の速度（世界座標）
    const y = (c.gy || 0) + 0.18;
    const acc = (e.fxAcc ||= [0, 0, 0, 0]);
    for (let i = 0; i < 4; i++) {
      const rr = c.surfRr[i] || 0, s = c.wheelSlip[i] || 0;
      let k = 0, cr = 0.86, cg = 0.86, cb = 0.88, size = 1, life = 2.2;
      if (rr >= 0.03) { // 芝・グラベル：土ぼこり（速いほど多い）
        k = Math.min(1, Math.max(0, (c.speed - 4) / 22)) * (rr >= 0.1 ? 0.9 : 0.55);
        if (rr >= 0.1) { cr = 0.62; cg = 0.56; cb = 0.46; } else { cr = 0.42; cg = 0.4; cb = 0.3; }
        life = 1.4; size = 0.8;
      } else k = Math.min(1, Math.max(0, (s - 1.2) / 1.6)); // 舗装・縁石：タイヤのすべり（1＝グリップの限界）を超えた分
      if (k <= 0) { acc[i] = 0; continue; }
      acc[i] += k * 34 * lod * dt;
      const wh = c.wheels[i];
      const x = c.x + f0 * wh.pu + r0 * wh.pv, z = c.z + f1 * wh.pu + r1 * wh.pv;
      while (acc[i] >= 1) {
        acc[i] -= 1;
        if (!this.smoke.spawn(x + rnd(-0.15, 0.15), y, z + rnd(-0.15, 0.15), wx * 0.25 + rnd(-0.8, 0.8), rnd(0.3, 0.9), wz * 0.25 + rnd(-0.8, 0.8),
          life * rnd(0.75, 1.2), 0.5 * size, rnd(2.4, 3.6) * size, 0.22 + 0.2 * k, cr, cg, cb)) { acc[i] = 0; break; }
      }
    }
  }

  // 壁・車に当たった：当たった点（physics の hitX/hitZ）から、強さ dv[m/s] に応じた数の火花
  emitSparks(c, dv) {
    if (dv < 1 || c.hitX == null) return;
    const n = Math.min(36, Math.round(dv * 4));
    const f0 = Math.sin(c.h), f1 = Math.cos(c.h), r0 = -f1, r1 = f0;
    const wx = f0 * c.vu + r0 * c.vv, wz = f1 * c.vu + r1 * c.vv;
    const nx = c.hitNx || 0, nz = c.hitNz || 0, y = (c.gy || 0) + 0.3;
    for (let k = 0; k < n; k++) {
      const sp = rnd(1, 3 + dv * 0.4), kv = rnd(0.6, 0.95); // 車の速さをほぼ受け継いで、当たった面から少し飛び出す
      const hot = rnd(0.5, 0.9);
      this.sparks.spawn(c.hitX, y + rnd(0, 0.25), c.hitZ, wx * kv + nx * sp + rnd(-1.5, 1.5), rnd(0.8, 3.5), wz * kv + nz * sp + rnd(-1.5, 1.5),
        rnd(0.25, 0.6), 0.1, 0.06, 1, 1.0, 0.85 * hot, 0.35 * hot * hot);
    }
  }

  clear() { this.smoke.clear(); this.sparks.clear(); }
  dispose() { this.scene.remove(this.smoke.mesh, this.sparks.mesh); this.smoke.dispose(); this.sparks.dispose(); }
}

// ワールド（シーン）ごとに1組。ワールドを捨てると一緒に消える（disposeWorld がシーンの形・素材を返す）
export function carFxOf(world) {
  if (!world?.scene) return null;
  if (!world.carFx || world.carFx.scene !== world.scene) world.carFx = new CarFx(world.scene);
  return world.carFx;
}
