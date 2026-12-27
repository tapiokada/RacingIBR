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
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.applyBrightness();
    this.applyHudScale();
    container.appendChild(this.renderer.domElement);
    this.ui = el('div', { class: 'ui-root' });
    container.appendChild(this.ui);
    this.overlayTip = el('div', { class: 'load-tip' });
    this.overlay = el('div', { class: 'fade-overlay' }, el('div', { class: 'load-text' }, '読み込み中…'), this.overlayTip);
    container.appendChild(this.overlay);
    this.input = new Input(this.settings);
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

  resize() {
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
    while (this.worldOrder.length > KEEP_WORLDS) { const k = this.worldOrder.shift(); disposeWorld(this.worlds[k]); delete this.worlds[k]; }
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
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60)))); // 最初の 1 コマ（絵の転送・近くの仕上げで重い）を、暗転の間に描き終える
    this.overlay.classList.remove('on', 'loading');
  }

  loop() {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.clock) / 1000);
    this.clock = now;
    this.t += dt;
    try {
      this.input.poll(now); // ゲームパッド（A2b）
      // 左下のマップの拡大率（走行画面でキーを押すたびに ×1（全体）→ ×2 → ×4 → ×8（広いマップはさらに）→ ×1。設定に保存）
      if (this.mode?.hud && !this.mode.paused && this.input.hit('mapZoom')) { stepMapZoom(this.mode.hud, this.settings); saveSettings(this.settings); }
      if (this.mode?.hud && !this.mode.paused && this.input.hit('mapUp')) { this.settings.mapUp = setMapUp(this.settings.mapUp === 'heading' ? 'north' : 'heading'); saveSettings(this.settings); this.mode.hud.flash?.('', 1.0, this.settings.mapUp === 'heading' ? 'マップ：進行方向が上' : 'マップ：北が上'); }
      if (this.mode && this.mode.update) this.mode.update(dt);
      this.audio.setEnginesPaused(!!this.mode?.paused); // ポーズ中・セッティング画面ではエンジン音を止める
      this.world.update(this.t);
      this.render();
    } catch (e) {
      console.error(e);
    }
    this.input.endFrame();
    requestAnimationFrame(() => this.loop());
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
