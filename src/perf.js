// 処理の軽減（共通設定）と、画面が固まったときの記録
// ・PERF_PRESETS：まとめて選ぶ段階。個別の項目（FPS の上限・解像度・遠くの景色・煙と火花・輪郭のなめらかさ）はあとから変えられる
// ・PerfMon：1フレームに時間がかかった（固まった）ときを、原因の手がかり（計算・描画の時間、初めて使う絵や形の転送、メモリの片付け、曲のくり返し）と一緒に残す
// ・ViewCull：遠くの物を描かない（遠くの景色：近い・とても近い）
import * as THREE from 'three';

export const FPS_CAPS = [0, 60, 45, 30];
export const RES_SCALES = [1, 0.85, 0.7, 0.55, 0.4];
export const VIEW_DISTS = [0, 1200, 600]; // 0＝全部描く
export const VIEW_NAMES_D = { 0: '標準（全部）', 1200: '近め（1.2km まで）', 600: '近い（600m まで）' };
export const FX_LEVELS = ['full', 'low', 'off'];
export const FX_NAMES = { full: '標準', low: '少なめ（自分の車だけ）', off: '出さない' };
export const PERF_KEYS = { fpsCap: 0, resScale: 1, viewDist: 0, fxLevel: 'full', antialias: true };
export const PERF_PRESETS = [
  { id: 'std', name: '標準（きれい）', set: { ...PERF_KEYS } },
  { id: 'light', name: '軽い', set: { fpsCap: 60, resScale: 0.7, viewDist: 1200, fxLevel: 'low', antialias: false } },
  { id: 'min', name: 'とても軽い', set: { fpsCap: 30, resScale: 0.55, viewDist: 600, fxLevel: 'off', antialias: false } },
];
export const perfPreset = (s) => PERF_PRESETS.find((P) => Object.entries(P.set).every(([k, v]) => (s[k] ?? PERF_KEYS[k]) === v)) || null;

// FPS の上限：このフレームを描くか。画面の更新（60・144Hz など）の刻みに合わせて、平均が上限になるように間引く
export class FrameCap {
  constructor() { this.next = 0; }
  due(now, cap) {
    if (!cap) return true;
    const step = 1000 / cap;
    if (now < this.next - 2) return false; // 2ms：画面の更新の時刻の揺れ
    this.next = now - this.next > step ? now + step : this.next + step;
    return true;
  }
}

export const STALL_MS = 120; // これより長い間隔を「固まった」と数える
export const RECOVER_S = 0.5; // 固まったあと、この時間だけゆっくり動かして操作を立て直せるようにする
// 固まったあとの時間の進み方（left：残り[s]）：0.35 倍から元の速さへ
export const recoverK = (left) => (left <= 0 ? 1 : 1 - 0.65 * Math.min(1, left / RECOVER_S));

export class PerfMon {
  constructor() { this.list = []; this.frames = 0; this.sum = 0; this.worst = 0; this.prev = null; this.fps = 0; this.fpsN = 0; this.fpsT = 0; this.long = []; this.watchLong(); }
  // ブラウザが「長い処理」と報告したもの（プログラム側の処理か、外（描画の装置・ほかのソフト）かを分ける手がかり）
  watchLong() {
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) { this.long.push([e.startTime, e.duration]); if (this.long.length > 40) this.long.shift(); } }).observe({ entryTypes: ['longtask'] });
      this.canLong = true;
    } catch (e) { this.canLong = false; }
  }
  // 前のフレームからの間隔 gap[ms] を記録。固まっていれば true
  frame(now, gap, active, info) {
    this.fpsN++; if (now - this.fpsT >= 500) { this.fps = this.fpsN * 1000 / (now - this.fpsT); this.fpsN = 0; this.fpsT = now; }
    const p = this.prev; this.prev = info;
    if (!active || gap > 5000) return false;
    this.frames++; this.sum += gap;
    // いつもの間隔の3倍より長いときだけ（ずっと遅い PC で、毎フレームを「固まった」と数えない）
    const usual = this.usual ?? gap; this.usual = usual + (Math.min(gap, 250) - usual) * 0.05;
    if (gap < Math.max(STALL_MS, usual * 3) || !p) return false;
    this.worst = Math.max(this.worst, gap);
    const task = this.long.reduce((a, [t, d]) => (t + d > now - gap - 20 && t < now ? a + d : a), 0);
    const r = { at: now, gap, js: p.js, draw: p.draw, tex: info.tex - p.tex, geo: info.geo - p.geo, prog: info.prog - p.prog, heap: info.heap != null && p.heap != null ? (info.heap - p.heap) / 1e6 : null, bgm: info.bgm, task, where: info.where };
    r.why = whyStall(r);
    this.list.push(r); if (this.list.length > 60) this.list.shift();
    return true;
  }
  report() {
    const n = this.list.length, min = this.sum / 60000;
    const head = `走行 ${min.toFixed(1)}分・平均 ${this.frames ? (1000 * this.frames / this.sum).toFixed(0) : '--'}fps・固まった回数 ${n}回${n ? `（最長 ${Math.round(this.worst)}ms）` : ''}`;
    return [head, ...this.list.slice(-12).map((r) => `${(r.at / 60000).toFixed(1)}分 ${Math.round(r.gap)}ms ${r.why}｜計算${r.js.toFixed(0)} 描画${r.draw.toFixed(0)} 絵+${r.tex} 形+${r.geo} 描き方+${r.prog}${r.heap != null ? ` メモリ${r.heap.toFixed(0)}MB` : ''}${r.bgm != null ? ` 曲${r.bgm.toFixed(0)}s` : ''} 長い処理${r.task.toFixed(0)} ${r.where}`)];
  }
}
// 固まった理由の見立て（1行）
export function whyStall(r) {
  if (r.prog > 0) return '新しい描き方の準備';
  if (r.js > r.gap * 0.5) return '走行の計算';
  if (r.draw > r.gap * 0.5) return r.tex > 0 || r.geo > 3 ? '絵や形の読み込み' : '描画の命令';
  if (r.heap != null && r.heap < -15) return 'メモリの片付け';
  if (r.bgm != null && r.bgm < 1.5) return '曲のくり返し';
  if (r.task > r.gap * 0.5) return 'ブラウザの処理';
  return 'ゲームの外（描画の装置・ほかのソフト）';
}

const _s = new THREE.Sphere();
export class ViewCull {
  constructor() { this.scene = null; this.items = []; this.t = 0; this.scanT = 0; this.on = false; }
  // 物の layers を外して描かないようにする（visible は、ほかの所が使っているのでさわらない）
  update(scene, cam, dist, now) {
    if (scene !== this.scene) { this.clear(); this.scene = scene; }
    if (!dist) { if (this.on) this.clear(); return; }
    if (now < this.t) return;
    this.t = now + 250;
    if (!this.on || now > this.scanT) { this.scan(); this.scanT = now + 6000; this.on = true; }
    const p = cam.position;
    for (const it of this.items) { const far = Math.hypot(it.x - p.x, it.z - p.z) - it.r > dist; if (far !== it.off) { it.off = far; it.o.layers.mask = far ? 0 : it.mask; } }
  }
  scan() {
    const old = new Map(this.items.map((i) => [i.o, i]));
    this.items = [];
    this.scene.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || o.frustumCulled === false || !o.geometry) return;
      const k = old.get(o);
      if (k) { old.delete(o); this.items.push(k); return; }
      if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); _s.copy(o.boundingSphere); }
      else { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); _s.copy(o.geometry.boundingSphere); }
      let q = o; while (q) { if (q.userData.wheels || q.userData.tailMat) return; q = q.parent; } // 車は動くので数えない
      _s.applyMatrix4(o.matrixWorld);
      if (Number.isFinite(_s.radius)) this.items.push({ o, x: _s.center.x, z: _s.center.z, r: _s.radius, off: false, mask: o.layers.mask });
    });
    for (const k of old.values()) k.o.layers.mask = k.mask;
  }
  clear() { for (const k of this.items) k.o.layers.mask = k.mask; this.items = []; this.on = false; this.t = 0; }
}

// 走り出す前（暗転の間）に、エリアの全部の描き方・絵・形を描画の装置へ送っておく。走行中に初めて見えたときの引っかかりを無くす
const warmed = new WeakSet();
export async function warmUp(renderer, world, camera, limitMs = 6000) {
  const scene = world?.scene; if (!scene) return;
  // 描き方（シェーダー）：車・ゴースト・煙なども含めて全部。できあがるまで待つ（長くても limitMs）
  const ready = renderer.compileAsync(scene, camera).catch(() => {});
  await Promise.race([ready, new Promise((r) => setTimeout(r, limitMs))]);
  if (warmed.has(scene)) return;
  warmed.add(scene);
  const off = [], hid = [];
  scene.traverse((o) => { if (o.geometry && o.frustumCulled) { off.push(o); o.frustumCulled = false; } if (o.layers.mask === 0) { hid.push(o); o.layers.mask = 1; } });
  const W = renderer.domElement.clientWidth || 1, H = renderer.domElement.clientHeight || 1;
  try { renderer.setViewport(0, 0, 32, 18); renderer.render(scene, camera); } finally {
    for (const o of off) o.frustumCulled = true; for (const o of hid) o.layers.mask = 0;
    renderer.setViewport(0, 0, W, H);
  }
}
