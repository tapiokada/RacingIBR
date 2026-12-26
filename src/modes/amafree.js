// 尼崎タウン（PRACTICE の FREE RUN と、第四部の寄り道「関西遠征」のストーリー）。JR尼崎駅北口〜潮江〜上坂部・塚口の幅員5.5m以上の道路（基盤地図情報の道路縁から実測した道幅・跨線橋）を自由に走行
import { DriveSession } from '../session.js';
import { Hud, rivalMapColor, MAP_COLORS } from '../ui/hud.js';
import { keysOf } from '../ui/guide.js';
import { el } from '../ui/ui.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { groupedPause, subMenuItem, goalHtml, goalPoi } from './common.js';
import { openSetup } from '../ui/setup.js';
import { savePracticeSetup, activeCar, fuelState, fmtMoney, recordHtml, recordText } from '../save.js';
import { CARS, PLAYER } from '../data/cars.js';
import { titleText } from '../data/titles.js';
import { AREAS, areaStart } from '../data/map.js';
import { areaOpen, areaLockText, kansaiOpen, shutoOpen } from '../data/storyparts.js';
import { amaSpawn, AMA_PLACES } from '../render/amagasaki.js';
import { TitleMode } from './title.js';
import { MAX_HWY_RIVALS } from './rivalbattle.js';
import { applyCityBattle, cityTracks, CityLife, CITY_LEGEND } from './cityStory.js';
import { TownMode, keyName } from './town.js';
import { GarageMode } from './garage.js';
import { ShutoFreeMode, paPose } from './shutofree.js';
import { YokoFreeMode, YOKO_STORY_SPOT } from './yokofree.js';
import { nringAreaItem } from './nringfree.js';
import { freePauseItems } from './story.js';
import { cityRecover } from '../physics/cityspot.js';
import { CityGuide, cityCourses } from '../ui/cityGuide.js';
import { COURSE_COL, ROUTE_COL } from '../ui/cityMap.js';

// 主な出発地点（その地点に一番近い道路の上。向きは道路に沿って flip で反転）。名前は、着いた所の表示（地区名・通り名）で始める（試験：tools/city_nav_test.mjs）
export const AMA_SPOTS = [
  { label: 'JR尼崎駅 北口', sub: '駅前のロータリー', x: 226, z: 838 },
  { label: '潮江（病院前の通り）', sub: '潮江の大通り', x: 420, z: 620 },
  { label: '山手幹線', sub: '東西の幹線道路', x: 880, z: -364 },
  { label: '上坂部（近松公園）', sub: '近松公園の前', x: 156, z: -806 },
  { label: '塚口（跨線橋）', sub: 'JR福知山線をまたぐ跨線橋のふもと', x: -605, z: -918 },
];

// エリア切り替えの「尼崎」（ストーリー。第四部から）。before：移動の直前に呼ぶ（街のポーズを閉じるなど）
export function amaAreaItem(game, before) {
  const open = kansaiOpen(game.story);
  return [{
    label: '尼崎', disabled: !open, sub: open ? 'JR尼崎駅 北口へ移動します。関西の走り屋・依頼・GS・ショップ（寄り道「関西遠征」）' : areaLockText('amagasaki'),
    action: () => { before && before(); game.transition(() => game.setMode(new AmaFreeMode(game, { story: true, spot: 0 })), 300); },
  }];
}
// 行き先ナビの「名所」（名前の無い所・通りと同じ名前のものは除く）
const AMA_SIGHTS = ['market', 'hospital', 'shioePark', 'chikamatsu', 'piccolo', 'tsukaguchi', 'coco', 'kura', 'stella', 'shalom', 'ryokuyu', 'aming', 'shimosakabe'].map((k) => ({ label: AMA_PLACES[k].name, x: AMA_PLACES[k].x, z: AMA_PLACES[k].z }));

export class AmaFreeMode {
  // opts: { carId, equipped, color, setup, setupKey, spot }　ストーリー：{ story: true, spot か pose: {x,z,h,y}, speed, message }
  constructor(game, opts) { this.game = game; this.opts = opts; }

  enter() {
    applyCityBattle(AmaFreeMode); // 街のバトル（cityStory.js）・公道バトルの共通処理（rivalbattle.js）。互いに import し合うので、読み込みのときではなくここで混ぜる
    const g = this.game, o = this.opts;
    g.audio.playBgm('town');
    g.setArea('amagasaki');
    g.world.setCourse(null);
    this.session = new DriveSession(g, { corridor: g.world.corridor });
    if (o.story) { const mine = activeCar(g.story); this.P = this.session.addCar({ carId: mine.carId, equipped: mine.equipped, setup: mine.setup || null, color: mine.color, isPlayer: true, fuel: fuelState(mine) }); }
    else this.P = this.session.addCar({ carId: o.carId, equipped: o.equipped, setup: o.setup || null, color: o.color, isPlayer: true });
    const sp = AMA_SPOTS[o.spot || 0];
    const p = amaSpawn(sp.x, sp.z, sp.flip);
    if (o.pose) this.P.car.place(o.pose.x, o.pose.z, o.pose.h, o.speed || 0, o.pose.y ?? null);
    else this.P.car.place(p.x, p.z, p.h, 0, p.y);
    g.mirrorModel = this.P.model;
    if (g.rig.mode === 'gallery') g.rig.mode = 'chase';
    g.rig.reset();
    this.hud = new Hud(g.ui);
    this.city = new CityGuide(this, { area: 'amagasaki', courses: cityCourses('amagasaki', (L) => L.course.amaBattle), spots: AMA_SPOTS, places: AMA_SIGHTS, rivals: !!o.story }); // 地図・地区名と通り名・行き先ナビ・コースの案内
    this.hud.setLegend([[MAP_COLORS.self, '自車'], [COURSE_COL, 'コース', 'line'], [ROUTE_COL, '道順', 'line']], keysOf('mapZoom', g.settings));
    this.session.onReset = () => this.hud.flash('RESET', 0.8);
    if (o.story) this.hud.setLegend([[MAP_COLORS.self, '自車'], [MAP_COLORS.fresh, '未対戦'], [MAP_COLORS.defeated, '倒した'], [MAP_COLORS.lost, '負けた'], ['#ff8c1a', '目標', 'ring'], [COURSE_COL, 'バトルコース', 'line'], [ROUTE_COL, '道順', 'line'], ...CITY_LEGEND], keysOf('mapZoom', g.settings)); // マップの凡例（B4）
    this.hud.flash(o.message || (o.story ? '尼崎' : '尼崎タウン'), 2, o.story ? `バトルコース（地図の紫の線）に現れるライバルの後ろでパッシング（${keyName(g, 'flash')}）してバトル` : 'FREE RUN　JR尼崎駅北口〜潮江〜上坂部・塚口を自由に走行　Escでメニュー');
    // ストーリー：ライバル・バトル／どちらも：店・名所めぐり（cityStory.js）
    this.labels = el('div', { class: 'labels' });
    g.ui.appendChild(this.labels);
    this.bt = null; this.dialog = null; this.spawnT = 0; this.leaving = false;
    this.tracks = o.story ? cityTracks('amagasaki') : [];
    if (o.story) for (let i = 0; i < MAX_HWY_RIVALS; i++) this.spawnRival(true);
    this.life = new CityLife(this, 'amagasaki');
    this.life.enter();
  }

  get cityArea() { return 'amagasaki'; }
  get guideCtx() { return this.opts.story ? 'town' : 'free'; } // 操作ガイド：ストーリーではパッシング・決定も
  carOpts() { const o = this.opts; return o.story ? { story: true } : { carId: o.carId, equipped: o.equipped, color: o.color, setup: o.setup, setupKey: o.setupKey }; }
  remake(o) { return new AmaFreeMode(this.game, { ...this.carOpts(), ...o }); }

  // 今いる所（地区名／通り名。空にはならない）
  nearPlace() { return this.city.placeText(); }

  update(dt) {
    const g = this.game;
    if (this.paused) return;
    if (g.input.hitCode('Escape') && !this.dialog) { this.pause(); return; }
    const story = this.opts.story, st = g.story;
    if (story) { st.playtime += dt; const c = activeCar(st); c.km = (c.km || 0) + this.P.car.speed * dt / 1000; }
    this.session.update(dt);
    if (story && !this.leaving && !this.quest && (!this.dialog || this.bt)) this.updateRivalBattle(dt);
    this.life.update(dt);
    cityRecover(this, this.session, g.world.corridor, dt); // 道の外へ出たら戻す
    if (g.input.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (g.input.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, this.P.model, this.P.car);
    this.session.updateAudio(this.P);
    this.hud.update(dt);
    this.city.update(dt);
    this.hud.drawTach(this.P.car);
    if (story) {
      this.goal = this.bt ? null : this.life.goal();
      this.hud.tl.innerHTML = `<div class="who">${PLAYER.name}　<span>${CARS[this.P.carId].name}</span></div>${st.titles ? `<div class="who-title">『${titleText(st)}』</div>` : ''}${this.city.placeHtml()}<div>所持金 <b>${fmtMoney(st.money)}</b></div><div>${recordHtml(st)}</div>${goalHtml(this.goal, this.P.car)}${this.bt ? '' : this.life.sideGoal()}${this.city.courseHtml()}`;
      this.life.drawHud();
    } else this.hud.tl.innerHTML = `<div class="who">尼崎タウン</div>${this.city.placeHtml()}${this.city.courseHtml()}<div class="hint">FREE RUN　R:リセット　Esc:メニュー</div>`;
    this.hud.mapCenter = { x: this.P.car.x, z: this.P.car.z };
    const dots = this.session.entries.filter((e) => e.rival).map((e) => ({ x: e.car.x, z: e.car.z, h: e.car.h, color: rivalMapColor(st, e.rival.id) }));
    this.hud.drawMap([...dots, { x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, self: true }], [...this.city.mapPois(), ...this.life.mapPois(), ...(story && !this.quest ? goalPoi(this.goal) : [])]);
    this.updateLabels();
  }

  pause(select) {
    const g = this.game;
    this.paused = true;
    if (this.opts.story) { this.pauseStory(select); return; }
    // ポーズ（B4・#30）：街と同じグループ分け（common.js の groupedPause）
    groupedPause(g, {
      select, onResume: () => { this.paused = false; }, reopen: (label) => this.pause(label), info: [`FREE RUN（尼崎）　${this.nearPlace()}`],
      groups: [
        { id: 'run', sub: '行き先を選ぶ・尼崎の中で移動', items: [this.city.destItem((label) => this.pause(label)), ...AMA_SPOTS.map((sp, k) => ({ label: `${sp.label}へ`, sub: sp.sub, action: () => g.transition(() => g.setMode(new AmaFreeMode(g, { ...this.opts, spot: k }))) }))] },
        { id: 'team', sub: 'セッティング', items: [{ label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECUの調整とパワー/トルク曲線', action: () => this.openSetting() }] },
        { id: 'story', label: '名所', sub: '名所めぐり', items: [this.life.sightItem((label) => this.pause(label))] },
        { id: 'sys', sub: '操作一覧・PRACTICE メニューへ（共通設定はいちばん上）', items: [{ label: 'PRACTICEメニューへ', action: () => g.transition(() => g.setMode(new TitleMode(g, 'practice'))) }] },
      ],
    });
  }

  // ストーリーのポーズ（南横浜と同じ項目）
  pauseStory(select) {
    const g = this.game, st = g.story, quest = !!this.quest;
    const reopen = (label) => this.pause(label), go = (make) => { this.leaving = true; g.transition(() => g.setMode(make())); };
    const FP = freePauseItems(g, this, { go, TownMode, GarageMode });
    groupedPause(g, {
      reopen, select, onResume: () => { this.paused = false; },
      info: [`所持金 ${fmtMoney(st.money)}　/　${recordText(st)}　称号『${titleText(st)}』　/　現在地：尼崎 ${this.nearPlace()}　／　セーブは GS（緑の印）`],
      groups: [
        { id: 'run', sub: '行き先を選ぶ・尼崎の中で移動・エリア切り替え', items: [
          ...this.life.questItem(), ...(quest ? [] : this.life.raceItem()), this.city.destItem(reopen),
          subMenuItem(g, { label: '尼崎の中で移動', sub: '駅前・潮江・山手幹線・近松公園・塚口', reopen, disabled: quest, items: AMA_SPOTS.map((sp, k) => ({ label: sp.label, sub: sp.sub, action: () => go(() => new AmaFreeMode(g, { story: true, spot: k })) })) }),
          subMenuItem(g, { label: 'エリア切り替え', sub: '東京へ戻る（西池袋・東池袋・首都高・南横浜など）', reopen, disabled: quest, items: [
            ...Object.values(AREAS).filter((a) => !a.hidden && areaOpen(st, a.id)).flatMap((a) => (a.starts || [null]).map((sp) => ({
              label: `${a.name}${sp ? `（${sp.name.replace(/（.*$/, '')}）` : ''}`, sub: sp ? `${sp.name}から始めます` : `${a.name}エリアの開始地点（GS前）へ移動します`, action: () => go(() => new TownMode(g, { area: a.id, returnPos: areaStart(a.id, sp?.id) })),
            }))),
            ...(shutoOpen(st) ? [
              { label: '首都高 新環状 大黒PA', sub: 'GS（給油・セーブ）・パーツショップ・中古車店・依頼', action: () => go(() => new ShutoFreeMode(g, { story: true, area: 'shinkan', pose: paPose(), speed: 0 })) },
              { label: '南横浜', sub: '新山下（首都高 新環状の出入口）へ移動', action: () => go(() => new YokoFreeMode(g, { story: true, spot: YOKO_STORY_SPOT })) },
            ] : []),
            nringAreaItem(g),
          ] }),
        ] },
        { id: 'team', sub: 'ガレージ・セッティング・チーム運営', items: [FP.team[0], { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECUの調整とパワー/トルク曲線', action: () => this.openSetting() }, ...FP.team.slice(1)] },
        { id: 'story', sub: '本編・回想・依頼・名所めぐり', items: [...FP.story, this.life.sightItem(reopen)] },
        { id: 'sys', sub: '操作一覧・タイトルへ（共通設定はいちばん上）', items: [{ label: 'タイトルへ戻る', sub: `未セーブの進行は失われます　（所持金 ${fmtMoney(st.money)}　${recordText(st)}）`, action: () => go(() => new TitleMode(g)) }] },
      ],
    });
  }

  openSetting() {
    const g = this.game;
    this.paused = true;
    if (this.opts.story) {
      const car = activeCar(g.story);
      openSetup(g, { carId: car.carId, equipped: car.equipped, setup: car.setup, onChange: (S) => { car.setup = S; this.session.applySetup(this.P, S); }, onClose: () => { g.input.pressed.clear(); this.paused = false; } });
      return;
    }
    openSetup(g, {
      carId: this.opts.carId, equipped: this.opts.equipped, setup: this.opts.setup,
      onChange: (S) => { this.opts.setup = S; this.session.applySetup(this.P, S); if (this.opts.setupKey) savePracticeSetup(this.opts.setupKey, S); },
      onClose: () => { g.input.pressed.clear(); this.paused = false; },
    });
  }

  exit() {
    this.dialog?.remove?.();
    this.labels.remove();
    this.life.exit();
    this.city.destroy();
    this.session.dispose();
    this.hud.destroy();
    this.game.mirrorModel = null;
  }
}
