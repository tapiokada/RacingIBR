// 走行ラインのアシスト（共通設定）：自分の車の前のコース上に、理想のライン（サーキットは上級 AI と同じ最小曲率ライン、
// ほかのコースはそのコースのレーシングライン）を帯で描く。色は理想の走りでのペダル：青＝加速・黄＝アクセルを戻す／一定・赤＝ブレーキ。
// いまの速さから止まりきれない所（その点の目標速度まで落とすのに強いブレーキが要る）は、早めに赤・黄で知らせる。
import * as THREE from 'three';
import { proCapable, proPath } from '../ai.js';

const BACK = 8, AHEAD = 230, STEP = 2; // 描く範囲（車の後ろ BACK m 〜 前 AHEAD m）と間隔 [m]
const N = Math.floor((BACK + AHEAD) / STEP) + 1;
const HALF_W = 0.5; // 帯の半分の幅 [m]
const LIFT = 0.06; // 路面からの高さ [m]
const C_GO = new THREE.Color(0x2f8cff), C_HOLD = new THREE.Color(0xffd23a), C_BRAKE = new THREE.Color(0xff2e2e);

// コースごとの線（proPath は上級 AI と共有）
function linePath(path) { return proCapable(path) ? proPath(path) : path; }

export class LineAssist {
  constructor(scene, path) {
    this.scene = scene; this.path = path; this.lp = linePath(path);
    this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(N * 2 * 3); this.col = new Float32Array(N * 2 * 4);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let k = 0; k < N - 1; k++) { const a = k * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    this.geo.setIndex(idx);
    this.mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2;
    scene.add(this.mesh);
    this.spec = null; this.hint = -1;
  }

  // 車の性能に合わせた目標速度（ブレーキはコースの速度プロファイル、加速は馬力とグリップで前から積む）
  profile(spec) {
    const lp = this.lp, n = lp.n, vB = lp.speedProfile(spec, 1), v = Float32Array.from(vB);
    const mu = spec.mu * 0.94, P = (spec.maxPowerKW || 100) * 1000 * 0.85, m = spec.mass;
    const ds = (i) => lp.lseg ? lp.lseg[i] : Math.hypot(lp.lx[(i + 1) % n] - lp.lx[i], lp.lz[(i + 1) % n] - lp.lz[i]);
    for (let pass = 0; pass < (lp.open ? 1 : 2); pass++) {
      for (let i = 0; i < n - (lp.open ? 1 : 0); i++) {
        const j = (i + 1) % n, a = Math.min(mu * 9.81 * 0.85, P / (m * Math.max(v[i], 6)));
        v[j] = Math.min(v[j], Math.sqrt(v[i] * v[i] + 2 * a * ds(i)));
      }
    }
    // 理想の走りでの加速度 → ペダルの色（0＝加速・1＝一定/戻す・2＝ブレーキ）
    const st = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, acc = (v[j] * v[j] - v[i] * v[i]) / (2 * Math.max(0.5, ds(i)));
      st[i] = acc < -2 ? 2 : acc > 0.4 ? 0 : 1;
    }
    // 短い切れ目をならす（色がちらつかないように）
    for (let r = 0; r < 2; r++) for (let i = 1; i < n - 1; i++) if (st[i - 1] === st[i + 1] && st[i] !== st[i - 1]) st[i] = st[i - 1];
    this.vB = vB; this.st = st; // vB：コーナーの限界とブレーキだけの目標速度（いまの速さとの比べに使う。直線では上限なし） this.brakeA = mu * 9.81 * 0.85;
  }

  // ライン上の点（中心線の距離 s → 線の x・z と、その点の index）
  at(s) {
    const lp = this.lp, L = lp.length, S = lp.s, n = lp.n;
    s = lp.open ? Math.max(0, Math.min(L - 0.01, s)) : ((s % L) + L) % L;
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (S[mid] <= s) lo = mid; else hi = mid - 1; }
    const i = lo, j = (i + 1) % n, seg = (j === 0 ? L : S[j]) - S[i], t = seg > 0 ? (s - S[i]) / seg : 0;
    return { x: lp.lx[i] + (lp.lx[j] - lp.lx[i]) * t, z: lp.lz[i] + (lp.lz[j] - lp.lz[i]) * t, i };
  }

  update(car, ground) {
    const lp = this.lp;
    if (!lp.lx) { this.mesh.visible = false; return; }
    if (this.spec !== car.spec) { this.spec = car.spec; this.profile(car.spec); }
    const pr = this.path.project(car.x, car.z, this.hint); this.hint = pr.i;
    if (pr.dist > (this.path.hw[pr.i] || 6) + 25) { this.mesh.visible = false; return; } // コースから離れている（ピット・駐車場など）
    this.mesh.visible = true;
    const v0 = car.speed, pos = this.pos, col = this.col;
    const refOk = ground && 'refY' in ground, ref0 = refOk ? ground.refY : 0;
    if (refOk) ground.refY = car.y;
    for (let k = 0; k < N; k++) {
      const d = k * STEP - BACK, p = this.at(pr.s + d), nx = this.at(pr.s + d + 1.5);
      let tx = nx.x - p.x, tz = nx.z - p.z; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
      const rx = -tz, rz = tx;
      const y = (ground ? ground.h(p.x, p.z) : 0) + LIFT;
      const o = k * 6;
      pos[o] = p.x - rx * HALF_W; pos[o + 1] = y; pos[o + 2] = p.z - rz * HALF_W;
      pos[o + 3] = p.x + rx * HALF_W; pos[o + 4] = y; pos[o + 5] = p.z + rz * HALF_W;
      // 色：理想のペダル。いまの速さでは止まりきれない所は早めに赤（強いブレーキ）・黄（アクセルを戻す）
      let st = this.st[p.i];
      if (d > 4) { const vt = this.vB[p.i] + 2, need = (v0 * v0 - vt * vt) / (2 * d); if (need > this.brakeA * 0.8) st = 2; else if (need > this.brakeA * 0.45 && st === 0) st = 1; }
      const c = st === 2 ? C_BRAKE : st === 1 ? C_HOLD : C_GO;
      // 両端は薄く（車の下・遠く）
      const a = 0.78 * Math.min(1, (d + BACK) / 10, (AHEAD - d) / 60);
      for (const q of [k * 8, k * 8 + 4]) { col[q] = c.r; col[q + 1] = c.g; col[q + 2] = c.b; col[q + 3] = Math.max(0, a); }
    }
    if (refOk) ground.refY = ref0;
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
    this.geo.computeBoundingSphere();
  }

  dispose() { this.scene.remove(this.mesh); this.geo.dispose(); this.mat.dispose(); }
}
