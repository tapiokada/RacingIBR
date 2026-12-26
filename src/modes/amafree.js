// Practice FREE RUN：尼崎タウン。JR尼崎駅北口〜潮江〜上坂部・塚口の幅員5.5m以上の道路（基盤地図情報の道路縁から実測した道幅・跨線橋）を自由に走行
import { DriveSession } from '../session.js';
import { Hud, MAP_COLORS } from '../ui/hud.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { groupedPause } from './common.js';
import { openSetup } from '../ui/setup.js';
import { savePracticeSetup } from '../save.js';
import { amaSpawn, AMA_PLACES } from '../render/amagasaki.js';
import { cityRecover } from '../physics/cityspot.js';
import { TitleMode } from './title.js';
import { keysOf } from '../ui/guide.js';
import { CityGuide, cityCourses } from '../ui/cityGuide.js';
import { COURSE_COL, ROUTE_COL } from '../ui/cityMap.js';

// 主な出発地点（その地点に一番近い道路の上。向きは道路に沿って flip で反転）。名前は、着いた所の表示（地区名・通り名）で始める（試験：tools/city_nav_test.mjs）
export const AMA_SPOTS = [
  { label: 'JR尼崎駅 北口', sub: '駅前の通り', x: 237, z: 840 },
  { label: '潮江（病院前の通り）', sub: '潮江の大通り', x: 420, z: 620 },
  { label: '山手幹線', sub: '東西の幹線道路', x: 900, z: -330 },
  { label: '上坂部（近松公園）', sub: '近松公園の前', x: 156, z: -806 },
  { label: '塚口（跨線橋）', sub: 'JR福知山線をまたぐ跨線橋のふもと', x: -605, z: -918 },
];

// 行き先ナビの「名所」（名前の無い所・通りと同じ名前のものは除く）
const AMA_SIGHTS = ['market', 'hospital', 'shioePark', 'chikamatsu', 'piccolo', 'tsukaguchi', 'coco', 'kura', 'stella', 'shalom', 'ryokuyu', 'aming', 'shimosakabe'].map((k) => ({ label: AMA_PLACES[k].name, x: AMA_PLACES[k].x, z: AMA_PLACES[k].z }));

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
    const p = amaSpawn(sp.x, sp.z, sp.flip);
    this.P.car.place(p.x, p.z, p.h, 0, p.y);
    g.mirrorModel = this.P.model;
    if (g.rig.mode === 'gallery') g.rig.mode = 'chase';
    g.rig.reset();
    this.hud = new Hud(g.ui);
    this.city = new CityGuide(this, { area: 'amagasaki', courses: cityCourses('amagasaki', (L) => L.course.amaBattle), spots: AMA_SPOTS, places: AMA_SIGHTS, rivals: !!o.story }); // 地図・地区名と通り名・行き先ナビ・コースの案内
    this.hud.setLegend([[MAP_COLORS.self, '自車'], [COURSE_COL, 'コース', 'line'], [ROUTE_COL, '道順', 'line']], keysOf('mapZoom', g.settings));
    this.session.onReset = () => this.hud.flash('RESET', 0.8);
    this.hud.flash('尼崎タウン', 2, 'FREE RUN　JR尼崎駅北口〜潮江〜上坂部・塚口を自由に走行　Escでメニュー');
  }

  // 今いる所（地区名／通り名。空にはならない）
  nearPlace() { return this.city.placeText(); }

  update(dt) {
    const g = this.game;
    if (this.paused) return;
    if (g.input.hitCode('Escape')) { this.pause(); return; }
    this.session.update(dt);
    cityRecover(this, this.session, g.world.corridor, dt); // 道の外へ出たら戻す
    if (g.input.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (g.input.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, this.P.model, this.P.car);
    this.session.updateAudio(this.P);
    this.hud.update(dt);
    this.city.update(dt);
    this.hud.drawTach(this.P.car);
    this.hud.tl.innerHTML = `<div class="who">尼崎タウン</div>${this.city.placeHtml()}${this.city.courseHtml()}<div class="hint">FREE RUN　R:リセット　Esc:メニュー</div>`;
    this.hud.mapCenter = { x: this.P.car.x, z: this.P.car.z };
    this.hud.drawMap([{ x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, self: true }], this.city.mapPois());
  }

  pause(select) {
    const g = this.game;
    this.paused = true;
    // ポーズ（B4・#30）：街と同じグループ分け（common.js の groupedPause）
    groupedPause(g, {
      select, onResume: () => { this.paused = false; }, reopen: (label) => this.pause(label), info: [`FREE RUN（尼崎）　${this.nearPlace()}`],
      groups: [
        { id: 'run', sub: '行き先を選ぶ・尼崎の中で移動', items: [this.city.destItem((label) => this.pause(label)), ...AMA_SPOTS.map((sp, k) => ({ label: `${sp.label}へ`, sub: sp.sub, action: () => g.transition(() => g.setMode(new AmaFreeMode(g, { ...this.opts, spot: k }))) }))] },
        { id: 'team', sub: 'セッティング', items: [{ label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECUの調整とパワー/トルク曲線', action: () => this.openSetting() }] },
        { id: 'sys', sub: '操作一覧・PRACTICE メニューへ（共通設定はいちばん上）', items: [{ label: 'PRACTICEメニューへ', action: () => g.transition(() => g.setMode(new TitleMode(g, 'practice'))) }] },
      ],
    });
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
    this.city.destroy();
    this.session.dispose();
    this.hud.destroy();
    this.game.mirrorModel = null;
  }
}
