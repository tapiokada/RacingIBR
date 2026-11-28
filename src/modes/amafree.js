// Practice FREE RUN：尼崎タウン（全道路）。JR尼崎駅北口〜潮江〜上坂部・塚口・次屋の幅員5.5m以上の道路と4コースを自由に走行
import { DriveSession } from '../session.js';
import { Hud } from '../ui/hud.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { pauseMenu } from './common.js';
import { openSetup } from '../ui/setup.js';
import { savePracticeSetup } from '../save.js';
import { CIRCUITS, lanePose } from '../physics/circuit.js';
import { amagasakiMapLines, AMA_PLACES } from '../render/amagasaki.js';
import { TitleMode } from './title.js';

// 主な出発地点（コースの決まった位置）
export const AMA_SPOTS = [
  { label: 'JR尼崎駅 北口', sub: '駅前の通り（SHIOE ショートのスタート）', lane: 'ama_shioe_short_f', s: 2 },
  { label: '潮江の大通り', sub: 'SHIOE ハイスピードのスタート', lane: 'ama_shioe_hs_f', s: 2 },
  { label: '駅前の大通り（JR神戸線沿い）', sub: 'SHIOE CIRCUIT のスタート', lane: 'ama_shioe_circuit_f', s: 2 },
  { label: '上坂部の北の通り', sub: 'SAKABE CIRCUIT のスタート（塚口駅の高架の先）', lane: 'ama_sakabe_f', s: 2 },
];

export class AmaFreeMode {
  // opts: { carId, equipped, color, setup, setupKey, spot }
  constructor(game, opts) { this.game = game; this.opts = opts; }

  enter() {
    const g = this.game, o = this.opts;
    g.audio.playBgm('town');
    g.setArea('amagasaki');
    g.world.setCourse(null);
    this.session = new DriveSession(g, { corridor: g.world.corridor });
    this.P = this.session.addCar({ carId: o.carId, equipped: o.equipped, setup: o.setup || null, color: o.color, isPlayer: true });
    const sp = AMA_SPOTS[o.spot || 0];
    const p = lanePose(CIRCUITS[sp.lane], sp.s);
    this.P.car.place(p.x, p.z, p.h, 0);
    g.mirrorModel = this.P.model;
    if (g.rig.mode === 'gallery') g.rig.mode = 'chase';
    g.rig.reset();
    this.hud = new Hud(g.ui);
    this.hud.setMapLines(amagasakiMapLines());
    this.session.onReset = () => this.hud.flash('RESET', 0.8);
    this.hud.flash('尼崎タウン', 2, 'FREE RUN　JR尼崎駅北口〜潮江〜上坂部・塚口を自由に走行　Escでメニュー');
  }

  // 近くのランドマーク（HUD 表示用）
  nearPlace() {
    const c = this.P.car;
    let best = null;
    for (const P of Object.values(AMA_PLACES)) { const d = Math.hypot(P.x - c.x, P.z - c.z); if (d < 160 && (!best || d < best.d)) best = { d, name: P.name }; }
    return best ? best.name : '';
  }

  update(dt) {
    const g = this.game;
    if (this.paused) return;
    if (g.input.hitCode('Escape')) { this.pause(); return; }
    this.session.update(dt);
    if (g.input.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (g.input.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, this.P.model, this.P.car);
    this.session.updateAudio(this.P);
    this.hud.update(dt);
    this.hud.drawTach(this.P.car);
    this.hud.tl.innerHTML = `<div class="who">尼崎タウン</div><div>${this.nearPlace()}</div><div class="hint">FREE RUN　R:リセット　Esc:メニュー</div>`;
    this.hud.mapZoom = 900; this.hud.mapCenter = { x: this.P.car.x, z: this.P.car.z };
    this.hud.drawMap([{ x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, color: '#33e1ff' }]);
  }

  pause() {
    const g = this.game;
    this.paused = true;
    pauseMenu(g, 'PAUSE', [
      { label: '再開', action: () => { this.paused = false; } },
      { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォースの調整とパワー/トルク曲線', action: () => this.openSetting() },
      ...AMA_SPOTS.map((sp, k) => ({ label: `${sp.label}へ`, sub: sp.sub, action: () => g.transition(() => g.setMode(new AmaFreeMode(g, { ...this.opts, spot: k }))) })),
      { label: 'PRACTICEメニューへ', action: () => g.transition(() => g.setMode(new TitleMode(g, 'practice'))) },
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
