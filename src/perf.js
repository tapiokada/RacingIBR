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
  constructor() { this.list = []; this.frames = 0; this.sum = 0; this.worst = 0; this.prev = null; this.fps = 0; this.fpsN = 0; this.fpsT = 0; this.long = []; this.mid = 0; this.keys = []; this.ticks = []; this.gpu = null; this.q = []; this.gpuSum = 0; this.gpuN = 0; this.gpuMax = 0; this.watchLong(); }
  // ゲームの外で止まったとき、どこで止まったかを分ける手がかり（15ms ごと）
  // ・時計（タイマー）も止まっていた → ブラウザか PC ごと。時計は動いていた → 描画の装置の処理待ちか、画面への表示待ち
  // ・gpu：描画の命令を出してから装置が描き終えるまで（合図を置いて見るだけで、待たない）
  startTick(gl) {
    if (this.timer || typeof setInterval === 'undefined') return;
    this.gl = gl?.fenceSync ? gl : null; this.tq = this.gl?.getExtension('EXT_disjoint_timer_query_webgl2') || null;
    this.timer = setInterval(() => { this.ticks.push(performance.now()); if (this.ticks.length > 400) this.ticks.splice(0, 200); this.pollGpu(); }, 15);
  }
  pollGpu() {
    const g = this.gpu; if (!g || g.done || !this.gl) return;
    if (this.gl.getSyncParameter(g.sync, this.gl.SYNC_STATUS) === this.gl.SIGNALED) { g.done = performance.now(); this.gl.deleteSync(g.sync); }
  }
  // 装置がゲームの絵を描くのに実際に使った時間（止まった時間より短ければ、ゲームの絵ではなく外＝ほかのソフトやドライバーが装置を止めていた）
  // 結果は何フレームか遅れて届く。待たずに、届いた分だけ読む
  beginGpu() {
    if (!this.tq || this.qOn || this.q.length >= 6) return;
    const q = this.gl.createQuery(); if (!q) return;
    this.gl.beginQuery(this.tq.TIME_ELAPSED_EXT, q); this.qOn = { q, at: performance.now() };
  }
  endGpu() { if (!this.qOn) return; this.gl.endQuery(this.tq.TIME_ELAPSED_EXT); this.q.push(this.qOn); this.qOn = null; }
  readGpu() {
    if (!this.q.length) return;
    const gl = this.gl, dis = gl.getParameter(this.tq.GPU_DISJOINT_EXT); // 途中で装置の速さが変わった・作り直された：その間の値は使えない
    if (dis) { for (const x of this.q) gl.deleteQuery(x.q); this.q = []; const l = this.list[this.list.length - 1]; if (l && performance.now() - l.at < 3000) l.reset = true; return; }
    while (this.q.length && gl.getQueryParameter(this.q[0].q, gl.QUERY_RESULT_AVAILABLE)) {
      const x = this.q.shift(), ms = gl.getQueryParameter(x.q, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(x.q);
      this.gpuSum += ms; this.gpuN++; this.gpuMax = Math.max(this.gpuMax, ms);
      for (const r of this.list.slice(-8)) if (x.at > r.at - r.gap - 100 && x.at < r.at) r.gms = Math.max(r.gms || 0, ms); // 止まる直前〜その間に出した絵
    }
  }
  // 描画の命令を出し終えたとき。前の合図がまだなら、それを待つ（1つだけ見張る）
  drawn() {
    if (!this.gl || (this.gpu && !this.gpu.done)) return;
    const sync = this.gl.fenceSync(this.gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    this.gpu = sync ? { sync, at: performance.now(), done: 0 } : null;
  }
  // キーが効かなくなる原因の記録：届くまでに 80ms より長くかかった・走行中にほかの窓へ移った・日本語入力に取られた
  key(kind, ms = 0) {
    if (!this.running) return;
    const now = performance.now(), l = this.keys[this.keys.length - 1];
    if (l && l.kind === kind && now - l.at < 1000) { l.n++; l.at = now; l.ms = Math.max(l.ms, ms); return; }
    this.keys.push({ kind, at: now, ms, n: 1 }); if (this.keys.length > 40) this.keys.shift();
  }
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
    this.pollGpu(); this.readGpu(); if (active && !this.running) this.runAt = now; this.running = active;
    const p = this.prev; this.prev = info;
    if (!active || gap > 5000) return false;
    this.frames++; this.sum += gap;
    // いつもの間隔の3倍より長いときだけ（ずっと遅い PC で、毎フレームを「固まった」と数えない）
    const usual = this.usual ?? gap; this.usual = usual + (Math.min(gap, 250) - usual) * 0.05;
    if (gap >= Math.max(50, usual * 2.5) && gap < Math.max(STALL_MS, usual * 3)) this.mid++;
    if (gap < Math.max(STALL_MS, usual * 3) || !p) return false;
    this.worst = Math.max(this.worst, gap);
    const task = this.long.reduce((a, [t, d]) => (t + d > now - gap - 20 && t < now ? a + d : a), 0);
    const r = { at: now, gap, js: p.js, draw: p.draw, tex: info.tex - p.tex, geo: info.geo - p.geo, prog: info.prog - p.prog, heap: info.heap != null && p.heap != null ? (info.heap - p.heap) / 1e6 : null, bgm: info.bgm, task, where: info.where, pos: info.pos, run: now - this.runAt, ui: info.ui?.() };
    if (this.timer) { let a = now - gap, q = 0; for (const t of this.ticks) if (t > now - gap && t < now) { q = Math.max(q, t - a); a = t; } r.quiet = Math.max(q, now - a); }
    if (this.gpu) r.gpu = (this.gpu.done || now) - this.gpu.at;
    r.why = whyStall(r);
    this.list.push(r); if (this.list.length > 200) this.list.shift();
    return true;
  }
  report() {
    const n = this.list.length, min = this.sum / 60000;
    const head = `走行 ${min.toFixed(1)}分・平均 ${this.frames ? (1000 * this.frames / this.sum).toFixed(0) : '--'}fps・固まった回数 ${n}回${n ? `（最長 ${Math.round(this.worst)}ms）` : ''}・小さな引っかかり（0.05〜0.12秒）${this.mid}回${this.gpuN ? `・装置が1枚を描く時間 平均${(this.gpuSum / this.gpuN).toFixed(1)}ms 最長${Math.round(this.gpuMax)}ms` : ''}`;
    const KN = { late: 'キーが遅れて届いた', blur: '走行中にほかの窓へ移った（押していたキーは離した扱い）', ime: '日本語入力がキーを受け取った' };
    const row = (r) => `${(r.at / 60000).toFixed(1)}分 ${Math.round(r.gap)}ms ${whyStall(r)}｜計算${r.js.toFixed(0)} 描画${r.draw.toFixed(0)} 絵+${r.tex} 形+${r.geo} 描き方+${r.prog}${r.heap != null ? ` メモリ${r.heap.toFixed(0)}MB` : ''}${r.bgm != null ? ` 曲${r.bgm.toFixed(0)}s` : ''} 長い処理${r.task.toFixed(0)}${r.quiet != null ? ` 時計の止まり${r.quiet.toFixed(0)}` : ''}${r.gpu != null ? ` 装置${r.gpu.toFixed(0)}` : ''}${r.gms != null ? ` 絵を描いた時間${r.gms.toFixed(0)}` : ''}${r.reset ? ' 装置の状態が変わった' : ''} ${r.where}${r.pos ? ` ${r.pos}` : ''} 走り出して${(r.run / 1000).toFixed(0)}秒${r.ui ? ` ${r.ui}` : ''}`;
    const last = this.list.slice(-12), top = this.list.filter((r) => !last.includes(r)).sort((a, b) => b.gap - a.gap).slice(0, 8).sort((a, b) => a.at - b.at);
    return [head, ...(this.env ? [this.env()] : []), ...(top.length ? ['― 長く止まったもの', ...top.map(row), '― 最近のもの'] : []), ...last.map(row),
      ...this.keys.slice(-8).map((k) => `${(k.at / 60000).toFixed(1)}分 ${KN[k.kind]}${k.ms ? ` 最大${Math.round(k.ms)}ms` : ''}${k.n > 1 ? `（${k.n}回）` : ''}`)];
  }
}
// 固まった理由の見立て（1行）
export function whyStall(r) {
  if (r.prog > 0) return '新しい描き方の準備';
  if (r.js > r.gap * 0.5) return '走行の計算';
  if (r.draw > r.gap * 0.5) return r.tex > 0 || r.geo > 3 ? '絵や形の読み込み' : '描画の命令';
  if (r.heap != null && r.heap < -15) return 'メモリの片付け';
  if (r.bgm > 0 && r.bgm < 1.5) return '曲のくり返し';
  if (r.task > r.gap * 0.5) return 'ブラウザの処理';
  if (r.quiet != null && r.quiet > r.gap * 0.6) return 'ブラウザか PC ごと止まった（ほかのソフトなど）';
  if (r.gpu != null && r.gpu > r.gap * 0.6) return r.gms == null ? '描画の装置（GPU）の処理待ち' : r.gms > r.gap * 0.5 ? '描画の装置（GPU）：ゲームの絵が重い' : '描画の装置（GPU）：ゲームの外で止まった（ほかのソフト・ドライバー）';
  if (r.quiet != null && r.gpu != null) return '画面への表示待ち（ブラウザ・OS）';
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
    this.scene.updateMatrixWorld(true); // 最初の描画の前は、物の位置がまだ (0,0) のまま（近くの目印や海まで消えていた）
    this.scene.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || o.frustumCulled === false || !o.geometry) return;
      const k = old.get(o);
      if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); _s.copy(o.boundingSphere); }
      else { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); _s.copy(o.geometry.boundingSphere); }
      let q = o; while (q) { if (q.userData.wheels || q.userData.tailMat) return; q = q.parent; } // 車は動くので数えない
      _s.applyMatrix4(o.matrixWorld);
      if (!Number.isFinite(_s.radius)) return;
      const it = k || { o, off: false, mask: o.layers.mask }; // 位置は毎回読み直す（動く物・あとから形が変わる物）
      it.x = _s.center.x; it.z = _s.center.z; it.r = _s.radius;
      if (k) old.delete(o);
      this.items.push(it);
    });
    for (const k of old.values()) k.o.layers.mask = k.mask;
  }
  clear() { for (const k of this.items) k.o.layers.mask = k.mask; this.items = []; this.on = false; this.t = 0; }
}

// 走り出す前（暗転の間）に、エリアの全部の描き方・絵・形を描画の装置へ送っておく。走行中に初めて見えたときの引っかかりを無くす
// ・車・ゴースト・煙は走行ごとに新しくなるので、同じエリアでも毎回行う
// ・命令を出しただけでは装置の準備は終わっていない。装置が描き終えるまで待ってから暗転を明ける（明けた直後に固まっていた）
export async function warmUp(renderer, world, camera, limitMs = 6000) {
  const scene = world?.scene; if (!scene) return;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // 描き方（シェーダー）：できあがるまで待つ（長くても limitMs）
  await Promise.race([renderer.compileAsync(scene, camera).catch(() => {}), sleep(limitMs)]);
  const undo = [];
  const lit = (o) => { let n = false; o.traverse((c) => { if (c.isLight) n = true; }); return n; };
  scene.traverse((o) => {
    if (o.geometry && o.frustumCulled) { undo.push(() => { o.frustumCulled = true; }); o.frustumCulled = false; }
    if (o.layers.mask === 0) { undo.push(() => { o.layers.mask = 0; }); o.layers.mask = 1; }
    if (!o.visible && !lit(o)) { undo.push(() => { o.visible = false; }); o.visible = true; } // まだ出ていない物（ゴースト・煙など）も。光は数が変わると描き方が作り直しになるので除く
    if (o.geometry?.isInstancedBufferGeometry && o.geometry.instanceCount === 0) { const g = o.geometry; undo.push(() => { g.instanceCount = 0; }); g.instanceCount = 1; }
  });
  const W = renderer.domElement.clientWidth || 1, H = renderer.domElement.clientHeight || 1;
  try { renderer.setViewport(0, 0, 32, 18); renderer.render(scene, camera); } finally { for (const f of undo) f(); renderer.setViewport(0, 0, W, H); }
  await gpuDone(renderer.getContext(), limitMs);
}
// 描画の装置が、ここまでの命令を終えるのを待つ（長くても limitMs）
export async function gpuDone(gl, limitMs = 6000) {
  const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (!sync) return;
  gl.flush();
  const end = performance.now() + limitMs;
  while (performance.now() < end && !gl.isContextLost() && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) await new Promise((r) => setTimeout(r, 8));
  gl.deleteSync(sync);
}
