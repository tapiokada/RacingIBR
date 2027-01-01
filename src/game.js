// ゲーム本体：レンダラ・ループ・モード切替
import { setAiLevel } from './ai.js';
import { setGuideSettings } from './ui/guide.js';
import * as THREE from 'three';
import { World } from './render/world.js';
import { HarunaWorld } from './render/haruna.js';
import { CircuitWorld } from './render/circuit.js';
import { C1World } from './render/c1.js';
import { AmagasakiWorld } from './render/amagasaki.js';
import { YokohamaWorld } from './render/yokohama.js';
import { AREAS } from './data/map.js';
import { CameraRig } from './render/cameras.js';
import { Input, loadSettings, saveSettings } from './input.js';
import { setMapZoomLevel, stepMapZoom, setCityZoomLevel, setMapUp, setLegendMode } from './ui/hud.js';
import { AudioSys } from './audio.js';
import { el } from './ui/ui.js';
import { carFxOf } from './render/effects.js';
import { FrameCap, PerfMon, ViewCull, warmUp, gpuDone, recoverK, RECOVER_S } from './perf.js';

const KEEP_WORLDS = 2;
// ワールドの GPU の資源（形・素材・テクスチャ）を返す。共有の素材でも、次に使うときに作り直されるだけ
function disposeWorld(w) {
  if (!w?.scene) return;
  const seen = new Set();
  const free = (o) => { if (o && !seen.has(o)) { seen.add(o); o.dispose?.(); } };
  w.scene.traverse((o) => {
    free(o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!m) continue;
      for (const v of Object.values(m)) if (v?.isTexture) free(v);
      free(m);
    }
  });
  w.dispose?.();
}
// 読み込み中のヒント
const LOAD_TIPS = [
  'ヒント：ポーズメニューの「操作一覧」で、全部の操作のキーを確かめられます',
  'ヒント：1つの操作にキーを2つ割り当てられます（共通設定 → キー配置）',
  'ヒント：街に戻るたびにオートセーブ。GS では3つの枠を使い分けられます',
  'ヒント：走り屋の後ろでパッシングすると、バトルを申し込めます',
  'ヒント：左下のマップの拡大率（M）と向き（O）は走りながら変えられます',
  'ヒント：レースの順位表はトップと前後2台。差はいつも秒で出ます',
];

export class Game {
  constructor(container) {
    this.container = container;
    this.settings = loadSettings();
    setGuideSettings(this.settings);
    if (this.settings.aiLevel === 'ultra') this.settings.aiLevel = 'special'; // 以前の「超上級」＝特級
    setAiLevel(this.settings.aiLevel);
    setMapZoomLevel(this.settings.mapZoomLv || 0); setCityZoomLevel(this.settings.mapZoomCity || 0);
    setMapUp(this.settings.mapUp);
    setLegendMode(this.settings.mapLegend); // マップの凡例の出し方（B4）
    this.renderer = new THREE.WebGLRenderer({ antialias: this.settings.antialias !== false, powerPreference: 'high-performance' });
    this.cap = new FrameCap(); this.perf = new PerfMon(); this.cull = new ViewCull(); this.recover = 0; // 処理の軽減・固まったときの記録（perf.js）
    this.renderer.setPixelRatio(this.pixelRatio());
    this.perf.startTick(this.renderer.getContext()); this.perf.env = () => this.perfEnv();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.applyBrightness();
    this.applyHudScale();
    container.appendChild(this.renderer.domElement);
    this.applyPerf();
    this.ui = el('div', { class: 'ui-root' });
    container.appendChild(this.ui);
    this.overlayTip = el('div', { class: 'load-tip' });
    this.overlay = el('div', { class: 'fade-overlay' }, el('div', { class: 'load-text' }, '読み込み中…'), this.overlayTip);
    container.appendChild(this.overlay);
    this.input = new Input(this.settings);
    this.input.onTrouble = (kind, ms) => this.perf.key(kind, ms);
    this.audio = new AudioSys(this.settings);
    this.worlds = {};
    this.setArea('west');
    this.rig = new CameraRig(window.innerWidth / window.innerHeight);
    this.rig.settings = this.settings; // カメラの揺れの ON/OFF（camShake）
    this.mode = null;
    this.mirrorOn = false;
    this.story = null; // 進行中のストーリー状態
    this.clock = performance.now();
    this.t = 0;
    window.addEventListener('resize', () => { this.resize(); this.applyHudScale(); });
    const unlock = () => this.audio.unlock();
    window.addEventListener('keydown', unlock);
    window.addEventListener('pointerdown', unlock);
    requestAnimationFrame(() => this.loop());
  }

  // 明るさ（設定の倍率 × 基準露出）
  // HUD（マップ・タコメーター/速度・順位などの表示）の大きさ（CommonSetting）
  // 画面の短辺が 1000px 未満なら比例して縮める（800×600 でも HUD が画面を覆わないように）。設定値はその倍率
  applyHudScale() {
    const short = Math.min(window.innerWidth || 1000, window.innerHeight || 1000);
    const fit = Math.max(0.55, Math.min(1, short / 1000));
    document.documentElement.style.setProperty('--hud', ((this.settings.hudScale || 1.3) * fit).toFixed(3));
  }

  applyBrightness() {
    this.renderer.toneMappingExposure = 1.4 * (this.settings.brightness || 1);
  }

  // 解像度（共通設定の「処理の軽減」）：画面の細かさ（上限 1.75）× 設定の倍率
  pixelRatio() { return Math.min(window.devicePixelRatio || 1, 1.75) * (this.settings.resScale || 1); }
  // 「処理の軽減」の変更をその場で反映（輪郭のなめらかさだけは次に起動したときから）
  applyPerf() {
    const r = this.pixelRatio();
    if (Math.abs(this.renderer.getPixelRatio() - r) > 1e-3) this.renderer.setPixelRatio(r);
    this.fpsBox?.remove(); this.fpsBox = null;
    if (this.settings.showFps) { this.fpsBox = el('div', { class: 'fps-box' }); this.container.appendChild(this.fpsBox); }
  }

  resize() {
    this.renderer.setPixelRatio(this.pixelRatio());
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.rig.camera.aspect = window.innerWidth / window.innerHeight;
    this.rig.camera.updateProjectionMatrix();
  }

  // エリア（西池袋／東池袋）の3Dワールドを切り替える。初回は生成する
  setArea(area) {
    const wkey = AREAS[area].worldKey || area; // 同じシーンを使うエリア（首都高 C1・5号）
    if (!this.worlds[wkey]) this.worlds[wkey] = AREAS[area].amagasaki ? new AmagasakiWorld(this.renderer, area) : AREAS[area].yokohama ? new YokohamaWorld(this.renderer, area) : AREAS[area].touge ? new HarunaWorld(this.renderer, area) : AREAS[area].highway ? new C1World(this.renderer, area) : AREAS[area].circuit ? new CircuitWorld(this.renderer, area) : new World(this.renderer, area);
    this.world = this.worlds[wkey];
    this.area = area;
    // 直近2つのワールドだけ残し、それより前のものは GPU のメモリを返す（A3a。戻ったときは作り直す）
    this.worldOrder = (this.worldOrder || []).filter((k) => k !== wkey);
    this.worldOrder.push(wkey);
    while (this.worldOrder.length > (this.settings.viewDist ? 1 : KEEP_WORLDS)) { const k = this.worldOrder.shift(); disposeWorld(this.worlds[k]); delete this.worlds[k]; }
    return this.world;
  }

  setMode(m) {
    if (this.mode && this.mode.exit) this.mode.exit();
    this.audio.setEnginesPaused(false);
    this.ui.innerHTML = '';
    this.input.pressed.clear();
    this.mirrorOn = false;
    this.mode = m;
    if (m.enter) m.enter();
  }

  // 暗転しながら切替。暗転の間は「読み込み中」とヒント
  async transition(fn, ms = 350) {
    this.overlayTip.textContent = LOAD_TIPS[Math.floor(Math.random() * LOAD_TIPS.length)];
    this.overlay.classList.add('on');
    await new Promise((r) => setTimeout(r, ms));
    // まだ作っていないエリアへ移るときは時間がかかる：「読み込み中」とヒントを描いてから作る（作っている間は画面が止まるため）
    this.overlay.classList.add('loading');
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 40))));
    await fn();
    carFxOf(this.world); // 煙・火花・タイヤ跡の入れ物も先に作る（走り出してから作ると、その描き方の準備で引っかかる）
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); // 近くの街並みなど、最初のコマで作られる物ができてから準備する
    try { this.rig.camera.updateMatrixWorld(); await warmUp(this.renderer, this.world, this.rig.camera); } catch (e) { console.error(e); } // 走り出してから初めて見える物で引っかからないように
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))); // 最初の 1 コマ（絵の転送・近くの仕上げで重い）を、暗転の間に描き終える
    await gpuDone(this.renderer.getContext());
    this.overlay.classList.remove('on', 'loading');
  }

  loop() {
    const now = performance.now();
    if (!this.cap.due(now, this.settings.fpsCap)) { requestAnimationFrame(() => this.loop()); return; } // FPS の上限
    const gap = now - this.clock;
    this.clock = now;
    // 固まったときの記録。固まったあとは少しの間ゆっくり動かす（止まっている間に押した・離したキーに、車が追いつく前に立て直せるように）
    const run = !!this.mode?.hud && !this.mode.paused && !document.hidden && !this.overlay.classList.contains('on') && !this.mode.resultShown;
    if (this.perf.frame(now, gap, run && this.wasRun, this.perfInfo(run))) this.recover = RECOVER_S;
    this.wasRun = run;
    let dt = Math.min(0.05, gap / 1000);
    if (this.recover > 0) { const left = this.recover; this.recover -= dt; if (run) dt *= recoverK(left); }
    this.t += dt;
    let t1 = now, t2 = now;
    try {
      this.input.poll(now); // ゲームパッド（A2b）
      // 左下のマップの拡大率（走行画面でキーを押すたびに ×1（全体）→ ×2 → ×4 → ×8（広いマップはさらに）→ ×1。設定に保存）
      if (this.mode?.hud && !this.mode.paused && this.input.hit('mapZoom')) { stepMapZoom(this.mode.hud, this.settings); saveSettings(this.settings); }
      if (this.mode?.hud && !this.mode.paused && this.input.hit('mapUp')) { this.settings.mapUp = setMapUp(this.settings.mapUp === 'heading' ? 'north' : 'heading'); saveSettings(this.settings); this.mode.hud.flash?.('', 1.0, this.settings.mapUp === 'heading' ? 'マップ：進行方向が上' : 'マップ：北が上'); }
      if (this.mode && this.mode.update) this.mode.update(dt);
      this.audio.setEnginesPaused(!!this.mode?.paused); // ポーズ中・セッティング画面ではエンジン音を止める
      this.audio.update?.();
      this.world.update(this.t);
      this.cull.update(this.world.scene, this.rig.camera, this.settings.viewDist, now);
      t1 = performance.now();
      if (run) this.perf.beginGpu();
      this.render();
      this.perf.endGpu();
      t2 = performance.now();
    } catch (e) {
      console.error(e); this.perf.endGpu();
    }
    this.input.endFrame();
    if (run) this.perf.drawn();
    if (this.perf.prev) { this.perf.prev.js = t1 - now; this.perf.prev.draw = t2 - t1; }
    if (this.fpsBox && now > (this.fpsAt || 0)) { this.fpsAt = now + 500; this.fpsBox.textContent = `${this.perf.fps.toFixed(0)} fps　計算 ${(t1 - now).toFixed(1)}ms　描画 ${(t2 - t1).toFixed(1)}ms　固まり ${this.perf.list.length}回`; }
    requestAnimationFrame(() => this.loop());
  }

  // 記録に添える、この PC の画面と設定
  perfEnv() {
    const gl = this.renderer.getContext(), c = this.renderer.domElement, s = this.settings, x = gl.getExtension('WEBGL_debug_renderer_info');
    return `画面 ${c.width}×${c.height}・解像度${Math.round((s.resScale || 1) * 100)}%・FPS上限${s.fpsCap || 'なし'}・景色${s.viewDist || '全部'}・煙${s.fxLevel}・縁${s.antialias !== false ? 'なめらか' : 'OFF'}・鏡${s.mirror ? 'ON' : 'OFF'}・描画の装置 ${x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : '不明'}`;
  }

  // 固まった理由の手がかり（このフレームの始めの値）
  perfInfo(run) {
    const i = this.renderer.info, m = performance.memory;
    return { js: 0, draw: 0, tex: i.memory.textures, geo: i.memory.geometries, prog: i.programs?.length || 0, heap: m ? m.usedJSHeapSize : null, bgm: this.audio.bgmTime?.() ?? null, pos: run ? `(${Math.round(this.rig.camera.position.x)},${Math.round(this.rig.camera.position.z)})` : '', where: run ? this.mode.test?.id || this.modeName?.(this.mode) || '走行' : '', ui: () => `${this.ui.querySelector('.screen') ? '画面を開いている' : ''}${document.hasFocus() ? '' : ' ほかの窓が前にある'}`.trim() };
  }

  // テスト用：描画せずにシミュレーションを進める
  debugStep(sec, dt = 1 / 60) {
    for (let t = 0; t < sec; t += dt) {
      this.input.poll();
      if (this.mode && this.mode.update) this.mode.update(dt);
      this.input.endFrame();
    }
  }

  render() {
    const r = this.renderer;
    const W = window.innerWidth, H = window.innerHeight;
    r.setScissorTest(false);
    r.setViewport(0, 0, W, H);
    r.render(this.world.scene, this.rig.camera);
    if (this.mirrorOn && this.mirrorModel) {
      const mw = Math.round(W * 0.3), mh = Math.round(mw / 3.2);
      const x = Math.round((W - mw) / 2), y = H - mh - 14;
      this.rig.updateMirror(this.mirrorModel);
      const cam = this.rig.mirrorCam;
      cam.aspect = mw / mh;
      cam.updateProjectionMatrix();
      // 鏡像（左右反転）：投影行列の x を反転。三角形の表裏の向きも逆になるので、描く間だけ gl.frontFace を入れ替える
      cam.projectionMatrix.elements[0] *= -1;
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      const gl = r.getContext(), ff = gl.frontFace;
      gl.frontFace = (m) => ff.call(gl, m === gl.CW ? gl.CCW : gl.CW);
      r.state.reset(); // 表裏のキャッシュを消して、入れ替えた frontFace で必ず設定し直させる
      const cv = this.mirrorModel.userData.cockpit.visible;
      this.mirrorModel.userData.cockpit.visible = false;
      r.setScissorTest(true);
      r.setScissor(x, y, mw, mh);
      r.setViewport(x, y, mw, mh);
      r.render(this.world.scene, cam);
      r.setScissorTest(false);
      gl.frontFace = ff;
      r.state.reset();
      this.mirrorModel.userData.cockpit.visible = cv;
    }
  }
}
