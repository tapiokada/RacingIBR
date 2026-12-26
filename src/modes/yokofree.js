// Practice FREE RUN：南横浜タウン。山下・元町・山手・新山下・本牧ふ頭・本牧の幅員5.5m以上の道路（山手の丘の高低差あり）を自由に走行。
// 新山下の入口（SYI）から首都高 新環状（CCW：K1横羽線・東京方面）へ、新環状の新山下出口（SYO）からこの街へ
import { rivalInfo, rematchReward } from '../data/rivalmeta.js';
import { DriveSession } from '../session.js';
import { Hud, rivalMapColor, MAP_COLORS } from '../ui/hud.js';
import { keysOf } from '../ui/guide.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { pauseMenu, subMenuItem, groupedPause, goalInfo, goalHtml, goalPoi } from './common.js';
import { openSetup } from '../ui/setup.js';
import { savePracticeSetup, activeCar, fuelState, fmtTime } from '../save.js';
import { yokohamaMapLines, yokoSpawn, YOKO_PLACES, YOKO_ENTRY } from '../render/yokohama.js';
import { SHINKAN, lanePose } from '../physics/circuit.js';
import { TitleMode } from './title.js';
import { ShutoFreeMode, paPose, c1StartPose } from './shutofree.js';
import { RIVAL_METHODS, MAX_HWY_RIVALS } from './rivalbattle.js';
import { el, Menu, panel } from '../ui/ui.js';
import { BattleMode, snapGapOf } from './battle.js';
import { CARS, PLAYER } from '../data/cars.js';
import { fmtMoney, recordHtml, recordText } from '../save.js';
import { titleText } from '../data/titles.js';
import { LAYOUTS, AREAS, areaStart } from '../data/map.js';
import { areaOpen } from '../data/storyparts.js';
import { getCoursePath } from '../physics/track.js';
import { TownMode, keyName } from './town.js';
import { GarageMode } from './garage.js';
import { freePauseItems } from './story.js';
import { nringAreaItem } from './nringfree.js';
import { CityGuide, cityCourses } from '../ui/cityGuide.js';
import { COURSE_COL, ROUTE_COL } from '../ui/cityMap.js';
import { CITY_DATA } from '../ui/cityNav.js';

// ストーリー：ライバルは公道バトル用のコース（本牧ホーム・山下ふ頭・中華街〜山手・新山下・本牧ふ頭・みなとみらい。順走・逆走）を流している。
// プレイヤーがそのコースを同じ向きに走っているときに現れ、パッシングすると池袋と同じスタンディングスタートのレース（BattleMode）。コースはライバルが流していたコース
const YK_TRACKS = () => LAYOUTS.filter((l) => l.area === 'yokohama' && l.course.ykBattle).map((L) => ({ L, path: getCoursePath(L) }));

// 主な出発地点（その地点に一番近い道路の上。向きは道路に沿って flip で反転）。名前は、着いた所の表示（地区名・通り名）で始める（試験：tools/city_nav_test.mjs）
export const YOKO_SPOTS = [
  { label: '山下公園通り', sub: '海沿いの並木道（係留船・展望塔の前）', x: -9640, z: 24993 },
  { label: '山下ふ頭（ラグーンタワー）', sub: '架空の超高層ビル群の足元', x: -9050, z: 25040 },
  { label: '元町', sub: '川と丘の間の商店街', x: -9530, z: 25585 },
  { label: '山手本通り', sub: '港を見下ろす丘の上の道', x: -9450, z: 25945 },
  { label: '新山下（首都高の出入口）', sub: '新環状の新山下入口の前の街路', x: -8300, z: 25880, flip: true },
  { label: '本牧ふ頭', sub: 'コンテナターミナル', x: -7300, z: 26300 },
  { label: '本牧通り', sub: '本牧の住宅街を南北に通る道', x: -8048, z: 27400 },
  { label: '本牧（本牧ホームコース）', sub: 'ホームコースのスタートの近く', x: -7677, z: 27218 },
  { label: 'みなとみらい', sub: '超高層ビル・大観覧車の大通り', x: -10950, z: 23930 },
  { label: '新港（港レンガ館）', sub: 'レンガ倉庫の前', x: -10240, z: 24300 },
  { label: '馬車道（横浜GPコース）', sub: 'GPコースのスタートの近く（万国橋通り）', x: -10612, z: 24524 },
];
// 行き先ナビの「名所」（通りや地区と同じ名前のものは除く）
const YOKO_SIGHTS = ['park', 'ship', 'tower', 'hill', 'lagoon', 'honmokuPier', 'mmTower', 'wheel', 'brick', 'kisha', 'sail'].map((k) => ({ label: YOKO_PLACES[k].name, x: YOKO_PLACES[k].x, z: YOKO_PLACES[k].z }));

// ストーリーでほかのエリアから来たときの出発地点（新山下）
export const YOKO_STORY_SPOT = YOKO_SPOTS.findIndex((s) => s.label.startsWith('新山下'));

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
      const p = yokoSpawn(sp.x, sp.z, sp.flip);
      this.P.car.place(p.x, p.z, p.h, 0, p.y);
    }
    g.mirrorModel = this.P.model;
    if (g.rig.mode === 'gallery') g.rig.mode = 'chase';
    g.rig.reset();
    this.hud = new Hud(g.ui);
    this.city = new CityGuide(this, { area: 'yokohama', courses: cityCourses('yokohama', (L) => L.course.ykBattle), spots: YOKO_SPOTS, places: YOKO_SIGHTS, extra: yokohamaMapLines().slice(CITY_DATA.yokohama.roads.length), rivals: !!o.story }); // 地図・地区名と通り名・行き先ナビ・コースの案内
    if (o.story) this.hud.setLegend([[MAP_COLORS.self, '自車'], [MAP_COLORS.fresh, '未対戦'], [MAP_COLORS.defeated, '倒した'], [MAP_COLORS.lost, '負けた'], ['#6bff9a', '首都高入口'], ['#ff8c1a', '目標', 'ring'], [COURSE_COL, 'バトルコース', 'line'], [ROUTE_COL, '道順', 'line']], keysOf('mapZoom', g.settings)); // マップの凡例（B4）
    else this.hud.setLegend([[MAP_COLORS.self, '自車'], ['#6bff9a', '首都高入口'], [COURSE_COL, 'コース', 'line'], [ROUTE_COL, '道順', 'line']], keysOf('mapZoom', g.settings));
    this.session.onReset = () => this.hud.flash('RESET', 0.8);
    this.hud.flash(o.message || '南横浜', 2, o.story ? `バトルコース（地図の紫の線）に現れるライバルの後ろでパッシング（${keyName(g, 'flash')}）してバトル` : o.pose ? '首都高 新山下出口' : 'FREE RUN　山下・元町・山手・本牧を自由に走行（新山下入口から首都高 新環状へ）　Escでメニュー');
    this.leaving = false;
    this.t = 0;
    // ストーリー：ライバル・バトル（rivalbattle.js）
    this.labels = el('div', { class: 'labels' });
    g.ui.appendChild(this.labels);
    this.bt = null; this.dialog = null; this.spawnT = 0;
    this.tracks = o.story ? YK_TRACKS() : [];
    if (o.story) for (let i = 0; i < MAX_HWY_RIVALS; i++) this.spawnRival(true);
  }

  // ===== ライバル（ストーリー）=====
  get cruiseRange() { return [45, 65]; } // 街なので首都高より遅く流している
  get autoV() { return 50 / 3.6; }
  // プレイヤーが同じ向きに走っているコース
  rivalTrack() {
    const car = this.P.car, [f0, f1] = car.fwd();
    let best = null, bl = 1e9;
    for (const T of this.tracks) {
      const pr = T.path.project(car.x, car.z, -1);
      if (Math.abs(pr.lat) > T.path.hw[pr.i] + 1.5 || Math.abs((T.path.y?.[pr.i] ?? car.y) - car.y) > 4) continue;
      if (f0 * T.path.tx[pr.i] + f1 * T.path.tz[pr.i] < 0.5) continue;
      if (Math.abs(pr.lat) < bl) { bl = Math.abs(pr.lat); best = T.path; }
    }
    return best;
  }
  rivalFilter(r) { return r.area === 'yokohama'; }
  // r.course のあるライバル（本牧の辻本アキラなど）は、そのコースを流しているときだけ
  rivalOnTrack(r, track) { if (!r.course) return true; const T = this.tracks.find((x) => x.path === track); return !!T && T.L.base === `yk_${r.course}`; }

  // パッシング：池袋と同じく、その場で止まって会話 → スタンディングスタートのレース（首都高の SP バトルの代わり）
  challenge(e) {
    e.flash = 1.0;
    e.ai.paused = true;
    this.session.controlsEnabled = false;
    this.bt = { e, phase: 'auto', t: 0.7 }; // 0.7秒後に openEncounter（rivalbattle.js の updateRivalBattle）
  }

  openEncounter() {
    const g = this.game, e = this.bt.e, r = e.rival;
    this.bt.phase = 'dialog';
    const T = this.tracks.find((x) => x.path === e.track), layout = T.L;
    const box = panel(null,
      el('div', { class: 'enc-head' }, el('span', { class: 'enc-team' }, r.team), el('span', { class: 'enc-name' }, r.name)),
      el('div', { class: 'enc-car' }, `${CARS[r.car].name}　（${CARS[r.car].ref}）`),
      el('div', { class: 'hint' }, rivalInfo(this.game.story, r)), // 強さの★と賞金（B6）
      el('div', { class: 'enc-line' }, `「${r.lines.meet}」`),
      el('div', { class: 'enc-vs' },
        el('div', {}, el('small', {}, 'YOU'), el('b', {}, String(this.P.car.spec.rating)), this.game.story?.titles ? el('small', { class: 'enc-title' }, `『${titleText(this.game.story)}』`) : null),
        el('div', { class: 'vs' }, 'VS'),
        el('div', {}, el('small', {}, 'RIVAL'), el('b', {}, String(e.rating)))),
      el('div', { class: 'enc-course' }, `COURSE：${layout.name}　${layout.course.laps}周`, el('br'), el('small', {}, layout.course.desc)),
      el('div', { class: 'hint' }, `先にゴールするか、${snapGapOf(T.path)}m以上引き離せば勝利（スタンディングスタート）`));
    const dlg = el('div', { class: 'screen dialog encounter' }, box);
    const close = () => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); this.dialog = null; };
    const menu = new Menu(g, [
      { label: 'バトル開始', sub: `${layout.name}のスタート地点へ移動`, action: () => { close(); this.startRace(e, layout); } },
      { label: 'やめておく', action: () => { close(); this.cancelBattle(); } },
    ], { onBack: () => { close(); this.cancelBattle(); } });
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
    this.dialog = dlg;
  }

  cancelBattle() {
    const e = this.bt.e;
    e.ai.paused = false; e.cool = 20;
    this.bt = null;
    this.session.controlsEnabled = true;
  }

  // レース（BattleMode）へ。終わったら南横浜のストーリーへ、レースが終わった場所から
  startRace(e, layout) {
    const g = this.game;
    this.leaving = true;
    const back = (pos, message) => new YokoFreeMode(g, { story: true, pose: pos, speed: 0, message });
    g.transition(() => g.setMode(new BattleMode(g, { rival: e.rival, layout, returnPos: { x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, y: this.P.car.y, area: 'yokohama' }, backMode: back })));
  }

  // 今いる所（地区名／通り名。空にはならない）
  nearPlace() { return this.city.placeText(); }

  // 新山下入口の連絡路を上って、走れる範囲の途中（switchAt）を過ぎたら新環状へ
  checkEntry() {
    const C = YOKO_ENTRY.C, car = this.P.car;
    let bi = -1, bd = 1e9;
    for (let i = 0; i < C.n; i += 2) { const d = Math.hypot(C.x[i] - car.x, C.z[i] - car.z); if (d < bd) { bd = d; bi = i; } }
    if (bi < 0 || bd > C.hw[bi] + 1 || Math.abs(C.y[bi] - car.y) > 2) return;
    if (C.s[bi] > YOKO_ENTRY.switchAt * C.length && car.speed > 1) {
      if (this.bt) this.endBattle('draw', 'バトル終了：首都高に乗った（引き分け）');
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
    if (g.input.hitCode('Escape') && !this.dialog) { this.pause(); return; }
    const story = this.opts.story, st = g.story;
    this.t += dt;
    if (story) { st.playtime += dt; const c = activeCar(st); c.km = (c.km || 0) + this.P.car.speed * dt / 1000; }
    this.session.update(dt);
    if (!this.leaving && !this.dialog) this.checkEntry();
    if (story && !this.leaving) this.updateRivalBattle(dt);
    this.checkOffRoad(dt);
    if (g.input.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (g.input.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, this.P.model, this.P.car);
    this.session.updateAudio(this.P);
    this.hud.update(dt);
    this.city.update(dt);
    this.hud.drawTach(this.P.car);
    if (story) {
      this.goal = this.bt ? null : goalInfo(st, { area: 'yokohama', entries: this.session.entries }); // 今の目標（B4。バトル中は出さない）
      this.hud.tl.innerHTML = `<div class="who">${PLAYER.name}　<span>${CARS[this.P.carId].name}</span></div>${st.titles ? `<div class="who-title">『${titleText(st)}』</div>` : ''}${this.city.placeHtml()}<div>所持金 <b>${fmtMoney(st.money)}</b></div><div>${recordHtml(st)}</div>${goalHtml(this.goal, this.P.car)}${this.city.courseHtml()}`;
      const inRace = this.bt && this.bt.phase === 'race';
      this.hud.tc.innerHTML = inRace ? `<div class="lap">BATTLE</div><div class="time">${fmtTime(this.bt.t)}</div>` : '';
      const tr = inRace ? this.gaugeHtml() : '';
      if (this.hud.tr.innerHTML !== tr) this.hud.tr.innerHTML = tr;
    } else this.hud.tl.innerHTML = `<div class="who">南横浜</div>${this.city.placeHtml()}${this.city.courseHtml()}<div class="hint">FREE RUN　R:リセット　Esc:メニュー</div>`;
    this.hud.mapCenter = { x: this.P.car.x, z: this.P.car.z };
    const C = SHINKAN.SYI;
    const dots = this.session.entries.filter((e) => e.rival).map((e) => ({ x: e.car.x, z: e.car.z, h: e.car.h, color: rivalMapColor(this.game.story, e.rival.id) }));
    this.hud.drawMap([...dots, { x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, self: true }], [{ x: C.x[0], z: C.z[0], color: '#6bff9a', label: '首都高入口' }, ...this.city.mapPois(), ...(story ? goalPoi(this.goal) : [])]);
    this.updateLabels();
  }

  pause(select) {
    const g = this.game;
    this.paused = true;
    const base = this.carOpts(), story = !!this.opts.story;
    const reopen = (label) => this.pause(label);
    const onResume = () => { this.paused = false; };
    const inRace = this.bt && this.bt.phase === 'race';
    // ポーズ（B4・#30）：街と同じ「走る／車・チーム／物語／システム」（common.js の groupedPause）
    if (story && inRace) {
      groupedPause(g, { reopen, select, onResume, info: ['バトル中'], groups: [{ id: 'run', sub: 'リタイア', items: [{ label: 'リタイア', sub: '敗北扱い', action: () => { this.paused = false; this.endBattle('lose'); } }] }, { id: 'sys', sub: '操作一覧', items: [] }] });
      return;
    }
    const st = g.story, go = (make) => g.transition(() => g.setMode(make()));
    const FP = story ? freePauseItems(g, this, { go, TownMode, GarageMode }) : null; // 物語・ガレージ・チーム（街と同じ項目。街でしか開けないものは移動つき）
    groupedPause(g, {
      reopen, select, onResume,
      info: [story ? `所持金 ${fmtMoney(st.money)}　/　${recordText(st)}　称号『${titleText(st)}』　/　現在地：南横浜 ${this.nearPlace()}　／　セーブは大黒PA の GS` : `FREE RUN（南横浜）　${this.nearPlace()}`],
      groups: [
        { id: 'run', sub: '行き先を選ぶ・南横浜の中で移動・エリア切り替え', items: [
          this.city.destItem(reopen),
          subMenuItem(g, {
            label: '南横浜の中で移動', sub: '山下公園通り・元町・本牧・みなとみらい・GPコースなど', reopen,
            items: YOKO_SPOTS.map((sp, k) => ({ label: sp.label, sub: sp.sub, action: () => g.transition(() => g.setMode(new YokoFreeMode(g, { ...base, spot: k }))) })),
          }),
          subMenuItem(g, {
            label: 'エリア切り替え', sub: story ? '首都高 新環状・C1・西池袋・東池袋・榛名山・ニュルブルクリンクなどへ移動' : '首都高 新環状へ', reopen,
            items: [
              ...(story ? [
                { label: '首都高 新環状 大黒PA', sub: 'GS（給油・セーブ）・パーツショップ・中古車店。南横浜ではセーブできません', action: () => go(() => new ShutoFreeMode(g, { story: true, area: 'shinkan', pose: paPose(), speed: 0 })) },
              ] : []),
              { label: '首都高 新環状（新山下入口から）', sub: 'K1横羽線 東京方面（CCW）に合流', action: () => g.transition(() => g.setMode(new ShutoFreeMode(g, { ...base, area: 'shinkan', pose: lanePose(SHINKAN.SYI, SHINKAN.SYI.length * 0.62), speed: 16 }))) },
              ...(story ? [
                ...['c1_outer', 'c1_inner'].map((lane) => ({ label: `首都高 C1 ${lane === 'c1_outer' ? '外回り' : '内回り'}`, sub: 'スタート地点（江戸橋JCT付近）へ移動', action: () => go(() => new ShutoFreeMode(g, { story: true, area: 'c1', lane, pose: c1StartPose(lane), speed: 0 })) })),
                ...Object.values(AREAS).filter((a) => !a.hidden && (a.id !== 'haruna' || areaOpen(st, a.id))).flatMap((a) => (a.starts || [null]).map((sp) => ({
                  label: `${a.name}${sp ? `（${sp.name.replace(/（.*$/, '')}）` : ''}`, sub: sp ? `${sp.name}から始めます` : `${a.name}エリアの開始地点（GS前）へ移動します`, action: () => go(() => new TownMode(g, { area: a.id, returnPos: areaStart(a.id, sp?.id) })),
                }))),
                nringAreaItem(g),
              ] : []),
            ],
          }),
        ] },
        { id: 'team', sub: story ? 'ガレージ・セッティング・チーム運営' : 'セッティング', items: [...(FP ? FP.team.slice(0, 1) : []), { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECUの調整とパワー/トルク曲線', action: () => this.openSetting() }, ...(FP ? FP.team.slice(1) : [])] },
        { id: 'story', sub: '本編・回想・依頼', items: FP ? FP.story : [] },
        { id: 'sys', sub: story ? '操作一覧・タイトルへ（共通設定はいちばん上）' : '操作一覧・PRACTICE メニューへ（共通設定はいちばん上）', items: [
          story ? { label: 'タイトルへ戻る', sub: `未セーブの進行は失われます　（所持金 ${fmtMoney(st.money)}　${recordText(st)}）`, action: () => go(() => new TitleMode(g)) }
            : { label: 'PRACTICEメニューへ', action: () => g.transition(() => g.setMode(new TitleMode(g, 'practice'))) },
        ] },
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
    this.labels?.remove();
    this.city.destroy();
    this.session.dispose();
    this.hud.destroy();
    this.game.mirrorModel = null;
  }
}
// ライバル・バトルの共通処理（rivalbattle.js）。クラスで定義したもの（battleGap など）は上書きしない
for (const [k, f] of Object.entries(RIVAL_METHODS)) if (!Object.prototype.hasOwnProperty.call(YokoFreeMode.prototype, k)) YokoFreeMode.prototype[k] = f;
