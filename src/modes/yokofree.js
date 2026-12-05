// Practice FREE RUN：南横浜タウン。山下・元町・山手・新山下・本牧ふ頭・本牧の幅員5.5m以上の道路（山手の丘の高低差あり）を自由に走行。
// 新山下の入口（SYI）から首都高 新環状（CCW：K1横羽線・東京方面）へ、新環状の新山下出口（SYO）からこの街へ
import { DriveSession } from '../session.js';
import { Hud } from '../ui/hud.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { pauseMenu } from './common.js';
import { openSetup } from '../ui/setup.js';
import { savePracticeSetup, activeCar, fuelState } from '../save.js';
import { yokohamaMapLines, yokoNearestRoad, YOKO_PLACES, YOKO_ENTRY } from '../render/yokohama.js';
import { SHINKAN, lanePose } from '../physics/circuit.js';
import { TitleMode } from './title.js';
import { ShutoFreeMode } from './shutofree.js';

// 主な出発地点（その地点に一番近い道路の上。向きは道路に沿って flip で反転）
export const YOKO_SPOTS = [
  { label: '山下公園通り', sub: '海沿いの並木道（係留船・展望塔の前）', x: -9560, z: 25010 },
  { label: '山下ふ頭（ラグーンタワー）', sub: '架空の超高層ビル群の足元', x: -9050, z: 25040 },
  { label: '元町', sub: '商店街のアーチの前', x: -9416, z: 25672 },
  { label: '山手の丘', sub: '港を見下ろす丘の上の道', x: -9450, z: 25900 },
  { label: '新山下（首都高の出入口）', sub: '新環状の新山下入口の前の街路', x: -8300, z: 25880, flip: true },
  { label: '本牧ふ頭', sub: 'コンテナターミナル', x: -7300, z: 26300 },
  { label: '本牧通り', sub: '本牧の住宅街を南北に通る道', x: -8000, z: 27000 },
  { label: '本牧十二天（本牧ホームコース）', sub: 'ホームコースのスタートの近く', x: -7677, z: 27218 },
  { label: 'みなとみらい', sub: '超高層ビル・大観覧車の大通り', x: -10950, z: 23930 },
  { label: '新港（港レンガ館）', sub: 'レンガ倉庫の前', x: -10240, z: 24300 },
  { label: '馬車通り（横浜GPコース）', sub: 'GPコースのスタートの近く', x: -10612, z: 24524 },
];

export class YokoFreeMode {
  // opts: { carId, equipped, color, setup, setupKey, spot, pose: {x,z,h,y}, speed }
  constructor(game, opts) { this.game = game; this.opts = opts; }

  enter() {
    const g = this.game, o = this.opts;
    g.audio.playBgm('town');
    g.setArea('yokohama');
    g.world.setCourse(null);
    this.session = new DriveSession(g, { corridor: g.world.corridor });
    // ストーリー（新環状の新山下出口から来たとき）：今のマシンで。街ではセーブしない（新環状へ戻る）
    if (o.story) { const mine = activeCar(g.story); this.P = this.session.addCar({ carId: mine.carId, equipped: mine.equipped, setup: mine.setup || null, color: mine.color, isPlayer: true, fuel: fuelState(mine) }); }
    else this.P = this.session.addCar({ carId: o.carId, equipped: o.equipped, setup: o.setup || null, color: o.color, isPlayer: true });
    if (o.pose) this.P.car.place(o.pose.x, o.pose.z, o.pose.h, o.speed || 0, o.pose.y ?? null);
    else {
      const sp = YOKO_SPOTS[o.spot || 0];
      const p = yokoNearestRoad(sp.x, sp.z);
      this.P.car.place(p.x, p.z, p.h + (sp.flip ? Math.PI : 0), 0, p.y);
    }
    g.mirrorModel = this.P.model;
    if (g.rig.mode === 'gallery') g.rig.mode = 'chase';
    g.rig.reset();
    this.hud = new Hud(g.ui);
    this.hud.setMapLines(yokohamaMapLines());
    this.session.onReset = () => this.hud.flash('RESET', 0.8);
    this.hud.flash('南横浜', 2, o.pose ? '首都高 新山下出口' : 'FREE RUN　山下・元町・山手・本牧を自由に走行（新山下入口から首都高 新環状へ）　Escでメニュー');
    this.leaving = false;
  }

  // 近くのランドマーク（HUD 表示用）
  nearPlace() {
    const c = this.P.car;
    let best = null;
    for (const P of Object.values(YOKO_PLACES)) { const d = Math.hypot(P.x - c.x, P.z - c.z); if (d < 220 && (!best || d < best.d)) best = { d, name: P.name }; }
    return best ? best.name : '';
  }

  // 新山下入口の連絡路を上って、走れる範囲の途中（switchAt）を過ぎたら新環状へ
  checkEntry() {
    const C = YOKO_ENTRY.C, car = this.P.car;
    let bi = -1, bd = 1e9;
    for (let i = 0; i < C.n; i += 2) { const d = Math.hypot(C.x[i] - car.x, C.z[i] - car.z); if (d < bd) { bd = d; bi = i; } }
    if (bi < 0 || bd > C.hw[bi] + 1 || Math.abs(C.y[bi] - car.y) > 2) return;
    if (C.s[bi] > YOKO_ENTRY.switchAt * C.length && car.speed > 1) {
      this.leaving = true;
      const g = this.game, pose = { ...lanePose(C, C.s[bi]), y: car.y }, speed = car.speed;
      this.hud.flash('首都高 新環状', 1);
      g.transition(() => g.setMode(new ShutoFreeMode(g, { ...this.carOpts(), area: 'shinkan', pose, speed })), 300);
    }
  }

  // 安全策：何かの拍子に道路の外（橋・連絡路の下の地面など、走れる範囲の外）へ出てしまったら、0.5秒で一番近い道路へ戻す
  checkOffRoad(dt) {
    const c = this.P.car, corr = this.game.world.corridor;
    corr.levelY = c.y;
    const q = corr.query(c.x, c.z);
    this.offT = q.far || q.d > 4 ? (this.offT || 0) + dt : 0;
    if (this.offT > 0.5) { this.offT = 0; this.session.resetPlayer(); }
  }

  carOpts() { const o = this.opts; return o.story ? { story: true } : { carId: o.carId, equipped: o.equipped, color: o.color, setup: o.setup, setupKey: o.setupKey }; }

  update(dt) {
    const g = this.game;
    if (this.paused) return;
    if (g.input.hitCode('Escape')) { this.pause(); return; }
    this.session.update(dt);
    if (!this.leaving) this.checkEntry();
    this.checkOffRoad(dt);
    if (g.input.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (g.input.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, this.P.model, this.P.car);
    this.session.updateAudio(this.P);
    this.hud.update(dt);
    this.hud.drawTach(this.P.car);
    this.hud.tl.innerHTML = `<div class="who">南横浜</div><div>${this.nearPlace()}</div><div class="hint">FREE RUN　R:リセット　Esc:メニュー</div>`;
    this.hud.mapZoom = 1100; this.hud.mapCenter = { x: this.P.car.x, z: this.P.car.z };
    const C = SHINKAN.SYI;
    this.hud.drawMap([{ x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, color: '#33e1ff' }], [{ x: C.x[0], z: C.z[0], color: '#6bff9a', label: '首都高入口' }]);
  }

  pause() {
    const g = this.game;
    this.paused = true;
    const base = this.carOpts(), story = !!this.opts.story;
    pauseMenu(g, 'PAUSE', [
      { label: '再開', action: () => { this.paused = false; } },
      ...(story ? [] : [{ label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォースの調整とパワー/トルク曲線', action: () => this.openSetting() }]),
      ...YOKO_SPOTS.map((sp, k) => ({ label: `${sp.label}へ`, sub: sp.sub, action: () => g.transition(() => g.setMode(new YokoFreeMode(g, { ...base, spot: k }))) })),
      { label: '首都高 新環状へ（新山下入口から）', sub: 'K1横羽線 東京方面（CCW）に合流', action: () => g.transition(() => g.setMode(new ShutoFreeMode(g, { ...base, area: 'shinkan', pose: lanePose(SHINKAN.SYI, SHINKAN.SYI.length * 0.62), speed: 16 }))) },
      ...(story ? [] : [{ label: 'PRACTICEメニューへ', action: () => g.transition(() => g.setMode(new TitleMode(g, 'practice'))) }]),
    ], () => { this.paused = false; });
  }

  openSetting() {
    const g = this.game;
    this.paused = true;
    openSetup(g, {
      carId: this.opts.carId, equipped: this.opts.equipped, setup: this.opts.setup,
      onChange: (S) => { this.opts.setup = S; this.session.applySetup(this.P, S); if (this.opts.setupKey) savePracticeSetup(this.opts.setupKey, S); },
      onClose: () => { g.input.pressed.clear(); this.paused = false; },
    });
  }

  exit() {
    this.session.dispose();
    this.hud.destroy();
    this.game.mirrorModel = null;
  }
}
