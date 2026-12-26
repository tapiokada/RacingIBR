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
import { amagasakiMapLines, amaNearestRoad, AMA_PLACES } from '../render/amagasaki.js';
import { TitleMode } from './title.js';
import { MAX_HWY_RIVALS } from './rivalbattle.js';
import { applyCityBattle, cityTracks, CityLife } from './cityStory.js';
import { TownMode, keyName } from './town.js';
import { GarageMode } from './garage.js';
import { ShutoFreeMode, paPose } from './shutofree.js';
import { YokoFreeMode, YOKO_STORY_SPOT } from './yokofree.js';
import { nringAreaItem } from './nringfree.js';
import { freePauseItems } from './story.js';

// 主な出発地点（その地点に一番近い道路の上。向きは道路に沿って flip で反転）
export const AMA_SPOTS = [
  { label: 'JR尼崎駅 北口', sub: '駅前の通り', x: 237, z: 840 },
  { label: '潮江（病院前の通り）', sub: '潮江の大通り', x: 382, z: 669 },
  { label: '山手幹線', sub: '東西の幹線道路', x: 900, z: -330 },
  { label: '近松公園', sub: '上坂部の南', x: 156, z: -806 },
  { label: '塚口の跨線橋', sub: 'JR福知山線をまたぐ跨線橋のふもと', x: -560, z: -918 },
];

// エリア切り替えの「尼崎」（ストーリー。第四部から）。before：移動の直前に呼ぶ（街のポーズを閉じるなど）
export function amaAreaItem(game, before) {
  const open = kansaiOpen(game.story);
  return [{
    label: '尼崎', disabled: !open, sub: open ? 'JR尼崎駅 北口へ移動します。関西の走り屋・依頼・GS・ショップ（寄り道「関西遠征」）' : areaLockText('amagasaki'),
    action: () => { before && before(); game.transition(() => game.setMode(new AmaFreeMode(game, { story: true, spot: 0 })), 300); },
  }];
}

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
    const p = amaNearestRoad(sp.x, sp.z);
    if (o.pose) this.P.car.place(o.pose.x, o.pose.z, o.pose.h, o.speed || 0, o.pose.y ?? null);
    else this.P.car.place(p.x, p.z, p.h + (sp.flip ? Math.PI : 0), 0);
    g.mirrorModel = this.P.model;
    if (g.rig.mode === 'gallery') g.rig.mode = 'chase';
    g.rig.reset();
    this.hud = new Hud(g.ui);
    this.hud.setMapLines(amagasakiMapLines());
    this.session.onReset = () => this.hud.flash('RESET', 0.8);
    if (o.story) this.hud.setLegend([[MAP_COLORS.self, '自車'], [MAP_COLORS.fresh, '未対戦'], [MAP_COLORS.defeated, '倒した'], [MAP_COLORS.lost, '負けた'], ['#ff8c1a', '目標', 'ring']], keysOf('mapZoom', g.settings)); // マップの凡例（B4）
    this.hud.flash(o.message || (o.story ? '尼崎' : '尼崎タウン'), 2, o.story ? `バトルコースを流すライバルの後ろでパッシング（${keyName(g, 'flash')}）してバトル` : 'FREE RUN　JR尼崎駅北口〜潮江〜上坂部・塚口を自由に走行　Escでメニュー');
    // ストーリー：ライバル・バトル／どちらも：店・名所めぐり（cityStory.js）
    this.labels = el('div', { class: 'labels' });
    g.ui.appendChild(this.labels);
    this.bt = null; this.dialog = null; this.spawnT = 0; this.leaving = false;
    this.tracks = o.story ? cityTracks('amagasaki') : [];
    if (o.story) for (let i = 0; i < MAX_HWY_RIVALS; i++) this.spawnRival(true);
    this.city = new CityLife(this, 'amagasaki');
    this.city.enter();
  }

  get cityArea() { return 'amagasaki'; }
  carOpts() { const o = this.opts; return o.story ? { story: true } : { carId: o.carId, equipped: o.equipped, color: o.color, setup: o.setup, setupKey: o.setupKey }; }
  remake(o) { return new AmaFreeMode(this.game, { ...this.carOpts(), ...o }); }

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
    if (g.input.hitCode('Escape') && !this.dialog) { this.pause(); return; }
    const story = this.opts.story, st = g.story;
    if (story) { st.playtime += dt; const c = activeCar(st); c.km = (c.km || 0) + this.P.car.speed * dt / 1000; }
    this.session.update(dt);
    if (story && !this.leaving && !this.quest && (!this.dialog || this.bt)) this.updateRivalBattle(dt);
    this.city.update(dt);
    if (g.input.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (g.input.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, this.P.model, this.P.car);
    this.session.updateAudio(this.P);
    this.hud.update(dt);
    this.hud.drawTach(this.P.car);
    if (story) {
      this.goal = this.bt ? null : this.city.goal();
      this.hud.tl.innerHTML = `<div class="who">${PLAYER.name}　<span>${CARS[this.P.carId].name}</span></div>${st.titles ? `<div class="who-title">『${titleText(st)}』</div>` : ''}<div>尼崎　${this.nearPlace()}</div><div>所持金 <b>${fmtMoney(st.money)}</b></div><div>${recordHtml(st)}</div>${goalHtml(this.goal, this.P.car)}${this.bt ? '' : this.city.sideGoal()}`;
      this.city.drawHud();
    } else this.hud.tl.innerHTML = `<div class="who">尼崎タウン</div><div>${this.nearPlace()}</div><div class="hint">FREE RUN　R:リセット　Esc:メニュー</div>`;
    this.hud.mapZoom = 900; this.hud.mapCenter = { x: this.P.car.x, z: this.P.car.z };
    const dots = this.session.entries.filter((e) => e.rival).map((e) => ({ x: e.car.x, z: e.car.z, h: e.car.h, color: rivalMapColor(st, e.rival.id) }));
    this.hud.drawMap([...dots, { x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, self: true }], [...this.city.mapPois(), ...(story ? goalPoi(this.goal) : [])]);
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
        { id: 'run', sub: '尼崎の中で移動', items: AMA_SPOTS.map((sp, k) => ({ label: `${sp.label}へ`, sub: sp.sub, action: () => g.transition(() => g.setMode(new AmaFreeMode(g, { ...this.opts, spot: k }))) })) },
        { id: 'team', sub: 'セッティング', items: [{ label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECUの調整とパワー/トルク曲線', action: () => this.openSetting() }] },
        { id: 'story', label: '名所', sub: '名所めぐり', items: [this.city.sightItem((label) => this.pause(label))] },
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
        { id: 'run', sub: '招待レース・尼崎の中で移動・エリア切り替え', items: [
          ...this.city.questItem(), ...(quest ? [] : this.city.raceItem()),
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
        { id: 'story', sub: '本編・回想・依頼・名所めぐり', items: [...FP.story, this.city.sightItem(reopen)] },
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
    this.city.exit();
    this.session.dispose();
    this.hud.destroy();
    this.game.mirrorModel = null;
  }
}
