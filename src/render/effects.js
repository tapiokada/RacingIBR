// 走りの演出（B13）：タイヤスモーク・土ぼこり・火花・ぼかした楕円の影
// ・パーティクルはワールド（シーン）ごとに1組だけ作り、決まった数（上限）を使い回す。形・素材を毎フレーム作らない
//   （板1枚のインスタンス描画。1種類につき描画1回）。ワールドを捨てるとき（game.js の disposeWorld）にシーンごと返す
// ・遠くの車（カメラから SMOKE_FAR m 以上）はスモークを出さない（ニュルの60台など）。火花は SPARK_FAR m まで
// ・影：ぼかした楕円のテクスチャを1枚だけ作り、全部の車で形・素材を共有する
// ・スキッドマーク（#42）：強くすべったタイヤの跡を路面に残す。決まった数の帯（リングバッファ）を使い回し、古いものから上書き。
//   帯の色は生まれた時刻からシェーダーで薄くする（毎フレーム全部を書き直さない。書くのは新しい帯の分だけ）。描画1回
// ・雨の水しぶき（#42）：雨（render/rain.js がシーンに印を付ける）の間、速い車の後輪から巻き上げる（ルースターテール）。描画1回
// ・ブレーキディスクの赤熱（#42）：ブレーキの温度 car.brakeT（physics/vehicle.js）が高い車の前輪に、赤〜橙の光（加算合成）。描画1回
// 計測：node tools/fx_bench.mjs（60台がすべっているときの update の時間）、?bench=fx（ブラウザで描画呼び出し・三角形・フレーム時間の A/B）
import * as THREE from 'three';

const SMOKE_MAX = 360, SPARK_MAX = 192;
const SMOKE_FAR = 110, SMOKE_NEAR = 45, SPARK_FAR = 150;
export const SKID_MAX = 2400; // スキッドマークの帯の数（1本 0.3〜1m。古いものから上書き）
const SKID_FAR = 90, SKID_LIFE = 40, SKID_W = 0.22, SKID_STEP = 0.35; // 帯を出す距離[m]・消えるまで[s]・幅[m]・1本の長さ[m]
const SPRAY_MAX = 300, SPRAY_FAR = 120;
const GLOW_MAX = 128, GLOW_FAR = 140, GLOW_T0 = 380, GLOW_T1 = 760; // 赤熱が見え始める温度・いちばん明るい温度[°C]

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

// 先頭から n 要素を GPU へ（毎フレームの配列を作らない）
const POOL_KEYS = ['px', 'py', 'pz', 'vx', 'vy', 'vz', 'age', 'life', 's0', 's1', 'a0', 'cr', 'cg', 'cb'];
const upd0 = (a, n) => { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; };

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
    for (let q = 0; q < POOL_KEYS.length; q++) { const a = this[POOL_KEYS[q]]; a[i] = a[j]; }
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
    if (this.n > 0) { upd0(this.aPos, this.n * 3); upd0(this.aCol, this.n * 4); upd0(this.aVel, this.n * 3); upd0(this.aSize, this.n); }
  }
  clear() { this.n = 0; this.geo.instanceCount = 0; }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

const rnd = (a, b) => a + Math.random() * (b - a);

// ---- スキッドマーク（帯のリングバッファ） ----
const SKID_VERT = /* glsl */`
attribute float aBirth; attribute float aA; attribute float aSide;
uniform float uTime; uniform float uLife;
varying float vA; varying float vSide;
#include <fog_pars_vertex>
void main() {
  float t = (uTime - aBirth) / uLife;
  vA = aA * clamp(1.0 - t, 0.0, 1.0) * clamp(1.0 - t * 0.4, 0.0, 1.0);
  vSide = aSide;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const SKID_FRAG = /* glsl */`
varying float vA; varying float vSide;
#include <fog_pars_fragment>
void main() {
  float e = 1.0 - smoothstep(0.55, 1.0, abs(vSide)); // 縁をぼかす
  gl_FragColor = vec4(0.02, 0.02, 0.025, vA * e);
  #include <fog_fragment>
}`;
export class SkidMarks {
  constructor(max = SKID_MAX) {
    this.max = max; this.w = 0; this.count = 0;
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.birth = new THREE.BufferAttribute(new Float32Array(max * 4).fill(-1e9), 1).setUsage(THREE.DynamicDrawUsage);
    this.alpha = new THREE.BufferAttribute(new Float32Array(max * 4), 1).setUsage(THREE.DynamicDrawUsage);
    const side = new Float32Array(max * 4), idx = new Uint32Array(max * 6);
    for (let i = 0; i < max; i++) {
      side.set([-1, 1, -1, 1], i * 4);
      const v = i * 4; idx.set([v, v + 2, v + 1, v + 1, v + 2, v + 3], i * 6);
    }
    g.setAttribute('position', this.pos); g.setAttribute('aBirth', this.birth); g.setAttribute('aA', this.alpha);
    g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uLife: { value: SKID_LIFE } }]),
      vertexShader: SKID_VERT, fragmentShader: SKID_FRAG, transparent: true, depthWrite: false, fog: true,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2; // 車の影（1）のあと、スモーク（5）の前
    // まだ GPU へ送っていない帯の範囲。描画（onBeforeRender は送ったあとに呼ばれる）で空にする
    // （描かずに何フレームも進めるとき＝デバッグの debugStep でも、書いた帯を取りこぼさない）
    this.lo = -1; this.hi = -1; this.wrapped = false;
    this.mesh.onBeforeRender = () => { this.lo = this.hi = -1; this.wrapped = false; };
  }
  // 1本の帯：(x0,y0,z0)→(x1,y1,z1)、濃さ a、時刻 t
  add(x0, y0, z0, x1, y1, z1, a, t) {
    const dx = x1 - x0, dz = z1 - z0, l = Math.hypot(dx, dz) || 1;
    const nx = (-dz / l) * SKID_W / 2, nz = (dx / l) * SKID_W / 2;
    const i = this.w, P = this.pos.array, k = i * 12;
    P[k] = x0 + nx; P[k + 1] = y0; P[k + 2] = z0 + nz;
    P[k + 3] = x0 - nx; P[k + 4] = y0; P[k + 5] = z0 - nz;
    P[k + 6] = x1 + nx; P[k + 7] = y1; P[k + 8] = z1 + nz;
    P[k + 9] = x1 - nx; P[k + 10] = y1; P[k + 11] = z1 - nz;
    const B = this.birth.array, A = this.alpha.array;
    for (let j = 0; j < 4; j++) { B[i * 4 + j] = t; A[i * 4 + j] = a; }
    if (this.lo < 0) this.lo = this.hi = i;
    else if (i < this.lo) this.wrapped = true;
    else this.hi = i;
    this.w = (i + 1) % this.max;
    if (this.count < this.max) { this.count++; this.geo.setDrawRange(0, this.count * 6); }
  }
  // 書いた帯だけを GPU へ（折り返したときは全体）
  flush(t) {
    this.mat.uniforms.uTime.value = t;
    if (this.lo < 0) return;
    this.upd(this.pos, 12); this.upd(this.birth, 4); this.upd(this.alpha, 4);
  }
  upd(a, w) {
    a.clearUpdateRanges();
    if (this.wrapped) a.addUpdateRange(0, this.max * w);
    else a.addUpdateRange(this.lo * w, (this.hi - this.lo + 1) * w);
    a.needsUpdate = true;
  }
  clear() { this.w = 0; this.count = 0; this.geo.setDrawRange(0, 0); this.lo = this.hi = -1; this.wrapped = false; }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}

// ---- 毎フレーム置き直す光（ブレーキディスクの赤熱）。Pool と同じシェーダー（加算合成）、寿命なし ----
class Glow {
  constructor(max) {
    this.pool = new Pool(max, { additive: true, fog: true });
    this.pool.mesh.renderOrder = 7;
    this.mesh = this.pool.mesh; this.mat = this.pool.mat; this.n = 0;
  }
  begin() { this.n = 0; }
  add(x, y, z, size, r, g, b, a) {
    if (this.n >= this.pool.max) return;
    const i = this.n++, P = this.pool.aPos.array, C = this.pool.aCol.array, S = this.pool.aSize.array;
    P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    C[i * 4] = r; C[i * 4 + 1] = g; C[i * 4 + 2] = b; C[i * 4 + 3] = a; S[i] = size;
  }
  end() {
    const p = this.pool;
    p.geo.instanceCount = this.n;
    if (this.n > 0) { upd0(p.aPos, this.n * 3); upd0(p.aCol, this.n * 4); upd0(p.aSize, this.n); }
  }
  dispose() { this.pool.dispose(); }
}
// ブレーキの温度 → 赤熱の色と強さ（380°C で見え始め、760°C で橙）。0 なら光らない
// out：結果を書き込む入れ物（毎フレームの車ごとに新しいオブジェクトを作らない）
const GLOW_OUT = { k: 0, r: 1, g: 0, b: 0 };
export function discGlow(T, out = GLOW_OUT) {
  const k = Math.max(0, Math.min(1, (T - GLOW_T0) / (GLOW_T1 - GLOW_T0)));
  out.k = k; out.r = 1; out.g = 0.18 + 0.42 * k; out.b = 0.04 + 0.1 * k * k;
  return out;
}

export class CarFx {
  constructor(scene) {
    this.scene = scene;
    this.smoke = new Pool(SMOKE_MAX, {});
    this.sparks = new Pool(SPARK_MAX, { additive: true, stretch: 0.06 });
    this.spray = new Pool(SPRAY_MAX, {});
    this.skid = new SkidMarks();
    this.glow = new Glow(GLOW_MAX);
    scene.add(this.smoke.mesh, this.sparks.mesh, this.spray.mesh, this.skid.mesh, this.glow.mesh);
    this.baseEnv = scene.environmentIntensity ?? 1;
    this.t = 0; // スキッドマークの時刻[s]
    this.enabled = true; // ?bench=fx の比較で切る
    this.extras = true; // スキッドマーク・水しぶき・赤熱（#42）だけを切る（?bench=fx で、以前の演出＝スモーク・火花だけとの比較）
  }
  setExtras(on) {
    this.extras = on;
    for (const m of [this.spray.mesh, this.skid.mesh, this.glow.mesh]) m.visible = on && this.enabled;
  }
  setEnabled(on) {
    this.enabled = on;
    for (const m of [this.smoke.mesh, this.sparks.mesh, this.spray.mesh, this.skid.mesh, this.glow.mesh]) m.visible = on;
  }

  // entries：DriveSession の車。cam：カメラ（遠い車を間引く）
  update(dt, entries, cam) {
    if (dt <= 0 || !this.enabled) return;
    this.t += dt;
    const cx = cam ? cam.position.x : 0, cz = cam ? cam.position.z : 0;
    const wet = !!this.scene.userData.rainOn; // 雨（render/rain.js）：水しぶき。スキッドマークは付けない
    this.glow.begin();
    for (const e of entries) {
      if (e.sleep) { e.fxDv = 0; if (e.fxSkid) e.fxSkid[12] = 0; continue; }
      const c = e.car;
      const d2 = cam ? (c.x - cx) ** 2 + (c.z - cz) ** 2 : 0;
      if (e.fxDv) { if (d2 < SPARK_FAR * SPARK_FAR) this.emitSparks(c, e.fxDv); e.fxDv = 0; }
      const vis = e.model?.visible !== false;
      if (d2 < SMOKE_FAR * SMOKE_FAR && vis) this.emitSmoke(e, dt, d2 < SMOKE_NEAR * SMOKE_NEAR ? 1 : 0.45);
      if (!this.extras) continue;
      if (!wet && d2 < SKID_FAR * SKID_FAR) this.emitSkid(e); else if (e.fxSkid) e.fxSkid[12] = 0;
      if (wet && d2 < SPRAY_FAR * SPRAY_FAR && vis) this.emitSpray(e, dt, d2 < SMOKE_NEAR * SMOKE_NEAR ? 1 : 0.3);
      if (c.brakeT > GLOW_T0 && d2 < GLOW_FAR * GLOW_FAR && vis) this.addDiscGlow(c);
    }
    // 夜（night.js が環境光を落とす）はスモークも暗く。赤熱は暗いほど目立つ
    const env = this.scene.environmentIntensity ?? 1, light = Math.max(0.12, Math.min(1, env / (this.baseEnv || 1)));
    this.smoke.mat.uniforms.uLight.value = light;
    this.spray.mat.uniforms.uLight.value = light;
    this.glow.mat.uniforms.uLight.value = 1.6 - 0.6 * light;
    this.smoke.step(dt, 1.1, 0, 0.5, 0.12);
    this.sparks.step(dt, 1.2, 9.8, 0, 0);
    this.spray.step(dt, 2.2, 3.5, 0, 0.08);
    this.skid.flush(this.t);
    this.glow.end();
  }

  // スキッドマーク：舗装の上で強くすべっている輪（すべり 1.3 超）の跡。輪ごとに前の点から SKID_STEP 進むたびに1本
  // e.fxSkid：[x, y, z]×4 輪と、つながっているかの印（[12]）。車ごとに一度だけ作る（毎フレームは作らない）
  emitSkid(e) {
    const c = e.car;
    if (!c.wheelSlip) return;
    const S = (e.fxSkid ||= new Float32Array(17)); // [0..11] 前の点、[12] 有効、[13..16] 輪ごとの有効
    if (c.air > 0 || c.speed < 2) { S[12] = 0; return; }
    const f0 = Math.sin(c.h), f1 = Math.cos(c.h), r0 = -f1, r1 = f0;
    for (let i = 0; i < 4; i++) {
      const s = c.wheelSlip[i] || 0, rr = c.surfRr?.[i] || 0;
      const k = rr < 0.03 ? Math.min(1, Math.max(0, (s - 1.3) / 1.2)) : 0;
      const wh = c.wheels[i];
      const x = c.x + f0 * wh.pu + r0 * wh.pv, z = c.z + f1 * wh.pu + r1 * wh.pv, y = (c.yr ? c.yr[i] : c.gy || 0) + 0.035; // 路面の絵は物理の路面より少し高い所があるので、少し浮かせる（重なりは polygonOffset）
      const o = i * 3;
      if (k <= 0 || !S[12] || !S[13 + i]) { S[o] = x; S[o + 1] = y; S[o + 2] = z; S[13 + i] = k > 0 ? 1 : 0; continue; }
      const d = Math.hypot(x - S[o], z - S[o + 2]);
      if (d > 4) { S[o] = x; S[o + 1] = y; S[o + 2] = z; continue; } // 瞬間移動（リセット）はつながない
      if (d < SKID_STEP) continue;
      this.skid.add(S[o], S[o + 1], S[o + 2], x, y, z, 0.4 + 0.5 * k, this.t);
      S[o] = x; S[o + 1] = y; S[o + 2] = z;
    }
    S[12] = 1;
  }

  // 雨の水しぶき：後輪（と少し前輪）から、速さに比例して巻き上げる。速いほど高く（ルースターテール）
  emitSpray(e, dt, lod) {
    const c = e.car;
    if (c.air > 0 || c.speed < 8) return;
    const f0 = Math.sin(c.h), f1 = Math.cos(c.h), r0 = -f1, r1 = f0;
    const wx = f0 * c.vu + r0 * c.vv, wz = f1 * c.vu + r1 * c.vv;
    const sp = Math.min(1, (c.speed - 8) / 45);
    const acc = (e.fxSpray ||= [0, 0]);
    for (let j = 0; j < 2; j++) {
      const i = 2 + j, wh = c.wheels[i];
      acc[j] += (14 + 60 * sp) * lod * dt;
      const x = c.x + f0 * (wh.pu - 0.35) + r0 * wh.pv, z = c.z + f1 * (wh.pu - 0.35) + r1 * wh.pv, y = (c.yr ? c.yr[i] : c.gy || 0) + 0.15;
      while (acc[j] >= 1) {
        acc[j] -= 1;
        const up = rnd(0.8, 2.2) + 4.5 * sp; // 後ろ上へ
        if (!this.spray.spawn(x + rnd(-0.2, 0.2), y, z + rnd(-0.2, 0.2), wx * 0.55 - f0 * rnd(1, 3) + rnd(-0.7, 0.7), up, wz * 0.55 - f1 * rnd(1, 3) + rnd(-0.7, 0.7),
          rnd(0.45, 0.85), 0.45, rnd(1.8, 2.8) + 1.4 * sp, 0.2 + 0.2 * sp, 0.82, 0.85, 0.9)) { acc[j] = 0; break; }
      }
    }
  }

  // ブレーキディスクの赤熱：前輪の外側（ホイールの面）に、温度に応じた赤〜橙の光
  addDiscGlow(c) {
    const G = discGlow(c.brakeT);
    if (G.k <= 0) return;
    const f0 = Math.sin(c.h), f1 = Math.cos(c.h), r0 = -f1, r1 = f0;
    const R = c.spec?.tireRadius || 0.32;
    for (let i = 0; i < 2; i++) {
      const wh = c.wheels[i], pv = wh.pv + Math.sign(wh.pv) * 0.17; // ホイールの面の少し外（タイヤに隠れないように）
      const x = c.x + f0 * wh.pu + r0 * pv, z = c.z + f1 * wh.pu + r1 * pv, y = (c.yr ? c.yr[i] : c.gy || 0) + R;
      this.glow.add(x, y, z, R * (1.0 + 0.5 * G.k), G.r, G.g, G.b, 0.35 + 0.65 * G.k);
    }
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

  clear() { this.smoke.clear(); this.sparks.clear(); this.spray.clear(); this.skid.clear(); this.glow.begin(); this.glow.end(); }
  dispose() {
    this.scene.remove(this.smoke.mesh, this.sparks.mesh, this.spray.mesh, this.skid.mesh, this.glow.mesh);
    this.smoke.dispose(); this.sparks.dispose(); this.spray.dispose(); this.skid.dispose(); this.glow.dispose();
  }
}

// ワールド（シーン）ごとに1組。ワールドを捨てると一緒に消える（disposeWorld がシーンの形・素材を返す）
export function carFxOf(world) {
  if (!world?.scene) return null;
  if (!world.carFx || world.carFx.scene !== world.scene) world.carFx = new CarFx(world.scene);
  return world.carFx;
}
