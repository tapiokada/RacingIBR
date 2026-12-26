// ストーリー：ニュルブルクリンク 北コース（ノルトシュライフェ）
// 一般の走行枠（ツーリステンファーテン）という設定で、ドイツ人ドライバー（rivals.js の NRING_RIVALS）が北コースを流している。
// 後ろからパッシングすると、首都高と同じ SP ゲージ式のバトル（rivalbattle.js。ゴールなし・周回をまたいでも続く）。
// T13（スタートラインの手前の入口）の駐車場で止まると、GS（給油・セーブ）・パーツショップ・中古車店（ドイツ車・欧州車）・ガレージ。
// ほかのエリアからは、ポーズメニューのエリア切り替え（nringAreaItem）で来る。
import { tuneSpecFn } from '../data/tune86.js';
import { DriveSession } from '../session.js';
import { el, panel, Menu } from '../ui/ui.js';
import { Hud, rivalMapColor, MAP_COLORS } from '../ui/hud.js';
import { keysOf } from '../ui/guide.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { pauseMenu, subMenuItem, groupedPause, goalInfo, goalHtml, goalPoi } from './common.js';
import { openSetup } from '../ui/setup.js';
import { openShop } from '../ui/shop.js';
import { activeCar, fuelState, fmtMoney, fmtTime, saveGame, autoSave, recordHtml, recordText } from '../save.js';
import { LAYOUTS, AREAS, areaStart } from '../data/map.js';
import { areaOpen, shutoOpen } from '../data/storyparts.js';
import { getCoursePath } from '../physics/track.js';
import { lanePose } from '../physics/circuit.js';
import { CARS, PLAYER } from '../data/cars.js';
import { RIVAL_METHODS, MAX_HWY_RIVALS } from './rivalbattle.js';
import { TitleMode } from './title.js';
import { TownMode, keyName } from './town.js';
import { GarageMode } from './garage.js';
import { freePauseItems } from './story.js';
import { ShutoFreeMode, paPose, c1StartPose, c1Visited } from './shutofree.js';
import { YokoFreeMode, YOKO_STORY_SPOT } from './yokofree.js';
import { amaAreaItem } from './amafree.js';
import { scheduleNotices, registerScheduleModes } from './scheduleui.js';
import { openLicenseCenter } from './license.js';
import { seasonOn, whereNow } from '../data/schedule.js';
import { nrChoices, nrPick, nrCarName } from './nrcars.js';

export const NRING_AREA = 'nring_ns';
const STOP_SPEED = 1.5; // [m/s] これより遅いと T13 の駐車場のメニューを開ける
const T13_BEFORE = 320, T13_AFTER = 40; // T13 の駐車場とみなす範囲（スタートラインの手前 320m 〜 先 40m）

const nsPath = () => getCoursePath(LAYOUTS.find((l) => l.key === NRING_AREA));
// T13 の駐車場（スタートラインの 60m 手前・コースの右寄り）
export function nringStartPose() { const P = nsPath(), p = lanePose(P.C, P.length - 60); return p; }

// ほかのエリアのポーズメニュー（エリア切り替え）から北コースへ
export function nringAreaItem(game, before) {
  return {
    label: 'ニュルブルクリンク 北コース', sub: 'T13 の駐車場（GS・ショップ・ドイツ車の中古車店）へ移動。北コースを流すドイツ人ドライバーにパッシングで SP バトル',
    action: () => { before && before(); game.transition(() => game.setMode(new NringFreeMode(game, { pose: nringStartPose() })), 300); },
  };
}

// ガレージから戻るとき（GarageMode は townMode を new して戻る）
// ライセンスの試験のあと（LicenseTestMode も townMode を new して戻る。license があればライセンスセンターを開き直す）
class NringReturn { constructor(g, o) { return new NringFreeMode(g, { pose: o.returnPos, message: o.message, license: o.license }); } }

export class NringFreeMode {
  // opts: { pose: {x,z,h,y}, message }
  constructor(game, opts = {}) { this.game = game; this.opts = opts; }

  enter() {
    const g = this.game, o = this.opts, st = g.story;
    g.audio.playBgm('town');
    g.setArea(NRING_AREA);
    this.layout = LAYOUTS.find((l) => l.key === NRING_AREA);
    this.path = getCoursePath(this.layout);
    g.world.setCourse(this.path);
    this.session = new DriveSession(g, { corridor: this.path.corridor, path: this.path });
    // 第五部のドイツ：2回目は借りた E30 の24時間仕様、3回目は 86・エボ（nrcars.js）。それ以外は自分の車
    const pick = (this.pick = nrPick(st)), mine = (this.mine = pick.rec);
    this.P = this.session.addCar({ carId: mine.carId, equipped: mine.equipped, setup: mine.setup || null, color: mine.color, isPlayer: true, name: PLAYER.name, fuel: fuelState(mine), livery: pick.livery, specFn: pick.id === '86' ? tuneSpecFn(st) : null });
    st.area = 'west'; // ニュルの上ではセーブしない（T13 の GS でセーブしたときだけ、つづきはここから）
    autoSave(st);
    const p = o.pose || nringStartPose();
    this.P.car.place(p.x, p.z, p.h, o.speed || 0, p.y ?? null);
    g.mirrorModel = this.P.model;
    if (g.rig.mode === 'gallery') g.rig.mode = 'chase';
    g.rig.reset();
    this.hud = new Hud(g.ui);
    this.hud.setMapCourse(this.path, NRING_AREA);
    this.hud.setLegend([[MAP_COLORS.self, '自車'], [MAP_COLORS.fresh, '未対戦'], [MAP_COLORS.defeated, '倒した'], [MAP_COLORS.lost, '負けた'], ['#6bff9a', 'T13（GS・ショップ）'], ['#ff8c1a', '目標', 'ring']], keysOf('mapZoom', g.settings)); // マップの凡例（B4）
    this.session.onReset = () => this.hud.flash('RESET', 0.8);
    this.session.onResetDenied = () => this.hud.flash('', 1.2, 'バトル中のリセットは10km/h以下で使用できます');
    this.hud.flash(o.message || 'ニュルブルクリンク 北コース', 2.2, `北コースを流すドイツ人ドライバーの後ろでパッシング（${keyName(g, 'flash')}）して SP バトル　T13 の駐車場で止まると GS・ショップ`);
    this.labels = el('div', { class: 'labels' });
    g.ui.appendChild(this.labels);
    this.bt = null; this.dialog = null; this.spawnT = 0; this.t = 0; this.leaving = false; this.atT13 = false;
    for (let i = 0; i < MAX_HWY_RIVALS; i++) this.spawnRival(true);
    this.paused = false;
    // 第五部のスケジュール：ドイツの週の知らせ（固定の週・週の結果・帰国）。試験のあとはライセンスセンターへ
    if (o.license) this.openLicense(o.license);
    else scheduleNotices(g, this);
  }

  // ライセンスセンター（ドイツにいる週。試験が終わると T13 ではなく、出発した位置へ戻る）
  openLicense(sel = {}) {
    const g = this.game, c = this.P.car;
    this.paused = true;
    openLicenseCenter(g, {
      ...sel, returnPos: { x: c.x, z: c.z, h: c.h, y: c.y, area: NRING_AREA }, townMode: NringReturn,
      onClose: () => { this.paused = false; },
      beforeLaunch: () => { this.leaving = true; this.session.controlsEnabled = false; },
    });
  }

  // ===== ライバル・バトル（rivalbattle.js）=====
  get cruiseRange() { return [85, 125]; } // 一般の走行枠なので、ライバルはレースより控えめのペースで流している
  get autoV() { return 70 / 3.6; }
  rivalTrack() { return this.path; }
  rivalFilter(r) { return r.area === 'nring'; }
  battleCourse() { return ['ニュルブルクリンク 北コース（周回をまたいでも続く）', 'ポーズメニューのリタイアは負け']; }
  battleGap(bt) { return this.trackGap(bt); }
  battleCheck() { }

  // 今いる区間の名前（コーナーの看板の位置で区切る）
  sectionName() {
    const s = this.path.project(this.P.car.x, this.P.car.z, -1).s, signs = this.path.C.signs || [];
    let name = 'T13・デッティンガー・ヘーエ';
    for (const sg of signs) if (sg.s <= s) name = sg.name;
    if (s > this.path.length - 120) return 'T13（駐車場の前）';
    return s < (signs[0]?.s ?? 0) ? 'T13〜ハッツェンバッハ' : name;
  }

  inT13() {
    const s = this.path.project(this.P.car.x, this.P.car.z, -1).s, L = this.path.length;
    return s > L - T13_BEFORE || s < T13_AFTER;
  }

  // T13 の駐車場：GS（給油・セーブ）・パーツショップ・中古車店・ガレージ・セッティング
  openT13() {
    const g = this.game, s = this.session, st = g.story;
    s.controlsEnabled = false; s.frozen = true;
    this.hud.prompt.style.display = 'none';
    const box = panel('T13 駐車場', el('div', { class: 'hint' }, 'ニュルブルクリンク 北コースの入口。GS・パーツショップ・ドイツ車と欧州車の中古車店'));
    const dlg = el('div', { class: 'screen dialog' }, box);
    const close = (msg) => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); this.dialog = null; s.controlsEnabled = true; s.frozen = false; if (msg) this.hud.flash(msg, 1.6); };
    const car = this.P.car;
    const pose = () => ({ x: car.x, z: car.z, h: car.h, y: car.y });
    const shop = (tab) => { const p0 = pose(); menu.destroy(); dlg.remove(); openShop(g, st, 'nring', () => g.setMode(new NringFreeMode(g, { pose: p0 })), { tab }); };
    const menu = new Menu(g, [
      {
        label: 'セーブする', sub: 'つづきは T13 の駐車場から始まります', action: () => {
          st.pos = { ...pose(), area: NRING_AREA };
          st.area = NRING_AREA;
          const ok = saveGame(st);
          st.area = 'west';
          close(ok ? 'セーブしました' : 'セーブに失敗しました');
        },
      },
      ...TownMode.prototype.refuelItems.call(this, close, this.mine),
      ...(nrChoices(st).length > 1 ? [{
        label: `乗る車：${this.pick.name || CARS[this.mine.carId].name}`, sub: `${nrChoices(st).map(nrCarName).join('・')}から選ぶ`, action: () => {
          const ch = nrChoices(st), p0 = pose();
          st.sched.nrPick = ch[(ch.indexOf(this.pick.id) + 1) % ch.length];
          menu.destroy(); dlg.remove(); this.leaving = true;
          g.transition(() => g.setMode(new NringFreeMode(g, { pose: p0, message: `乗り換え：${nrPick(st).name || CARS[nrPick(st).rec.carId].name}` })), 300);
        },
      }] : []),
      { label: 'パーツショップ', sub: 'パーツの購入・売却・交換', action: () => shop('buy') },
      { label: '中古車店', sub: 'ドイツ車・欧州車の専門店（BMW・ポルシェ・ルノー・VW）', action: () => shop('car') },
      {
        label: 'ガレージ', sub: `所有車${st.garage.length}台：確認・乗り換え・セッティング`, action: () => {
          const returnPos = pose(); menu.destroy(); dlg.remove();
          g.transition(() => g.setMode(new GarageMode(g, { area: NRING_AREA, returnPos, view: g.rig.mode, townMode: NringReturn })));
        },
      },
      { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECUの調整とパワー/トルク曲線', action: () => { close(); this.openSetting(); } },
      { label: 'やめる', action: () => close() },
    ], { onBack: () => close() });
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
    this.dialog = dlg;
  }

  update(dt) {
    const g = this.game, st = g.story;
    if (this.paused) return;
    if (g.input.hitCode('Escape') && !this.dialog) { this.pause(); return; }
    this.t += dt;
    st.playtime += dt; const rec = this.mine; rec.km = (rec.km || 0) + this.P.car.speed * dt / 1000; const cu = st.sched?.cur; if (cu && !cu.done && cu.action === 'practice') cu.km = (cu.km || 0) + this.P.car.speed * dt / 1000; // 練習走行の距離（A7：15km 以上で伸びる）
    this.session.update(dt);
    if (!this.leaving) {
      // T13 の駐車場：止まっている間は案内、決定キーでメニュー（バトル中は開けない。T13 の直線を通ってもバトルは続く）
      this.atT13 = this.inT13() && !this.bt && !this.dialog && Math.abs(this.P.car.speed) < STOP_SPEED;
      if (this.atT13 && g.input.hit('interact')) this.openT13();
      this.hud.prompt.style.display = this.atT13 ? 'block' : 'none';
      if (this.atT13) this.hud.prompt.textContent = `T13 駐車場　${keyName(g, 'interact')}：GS（給油・セーブ）・ショップ・中古車店・ガレージ`;
      this.updateRivalBattle(dt);
    }
    if (g.input.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (g.input.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, this.P.model, this.P.car);
    this.session.updateAudio(this.P);
    this.hud.update(dt);
    this.hud.drawTach(this.P.car);
    this.goal = this.bt ? null : goalInfo(st, { area: NRING_AREA, entries: this.session.entries }); // 今の目標（B4。バトル中は出さない）
    this.hud.tl.innerHTML = `<div class="who">${PLAYER.name}　<span>${this.pick.name || CARS[this.P.carId].name}</span></div><div>北コース　${this.sectionName()}</div><div>所持金 <b>${fmtMoney(st.money)}</b></div><div>${recordHtml(st)}</div>${goalHtml(this.goal, this.P.car)}`;
    const inRace = this.bt && this.bt.phase === 'race';
    this.hud.tc.innerHTML = inRace ? `<div class="lap">BATTLE</div><div class="time">${fmtTime(this.bt.t)}</div>` : '';
    const tr = inRace ? this.gaugeHtml() : '';
    if (this.hud.tr.innerHTML !== tr) this.hud.tr.innerHTML = tr;
    this.hud.mapZoom = this.bt ? 600 : 2600; this.hud.mapCenter = { x: this.P.car.x, z: this.P.car.z };
    const dots = this.session.entries.filter((e) => e.rival).map((e) => ({ x: e.car.x, z: e.car.z, h: e.car.h, color: rivalMapColor(this.game.story, e.rival.id) }));
    const t13 = lanePose(this.path.C, this.path.length - 60);
    this.hud.drawMap([...dots, { x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, self: true }], [{ x: t13.x, z: t13.z, color: '#6bff9a', label: 'T13' }, ...goalPoi(this.goal)]);
    this.updateLabels();
  }

  pause(select) {
    const g = this.game, st = g.story;
    this.paused = true;
    const resume = () => { this.paused = false; };
    const reopen = (label) => this.pause(label);
    // ポーズ（B4・#30）：街と同じ「走る／車・チーム／物語／システム」（common.js の groupedPause）
    if (this.bt && this.bt.phase === 'race') {
      groupedPause(g, { reopen, select, onResume: resume, info: ['バトル中'], groups: [{ id: 'run', sub: 'リタイア', items: [{ label: 'リタイア', sub: '敗北扱い', action: () => { this.paused = false; this.endBattle('lose'); } }] }, { id: 'sys', sub: '操作一覧', items: [] }] });
      return;
    }
    const go = (make) => { this.leaving = true; g.transition(() => g.setMode(make()), 300); };
    const abroad = seasonOn(st) && whereNow(st) === 'de'; // スケジュールのドイツ行きの週（日本へは週を終えて帰国）
    // 物語・ガレージ・チーム（街と同じ項目）。ガレージは T13 のもの（出ると T13 の駐車場から）
    const garage = { label: 'ガレージ', sub: `所有車${st.garage.length}台：確認・乗り換え・セッティング（T13 のガレージ。出ると T13 の駐車場から）`, action: () => go(() => new GarageMode(g, { area: NRING_AREA, returnPos: nringStartPose(), view: g.rig.mode, townMode: NringReturn })) };
    const FP = freePauseItems(g, this, { go, TownMode, GarageMode, abroad, scheduleHere: true, garage });
    groupedPause(g, {
      reopen, select, onResume: resume,
      info: [`所持金 ${fmtMoney(st.money)}　/　${recordText(st)}　/　現在地：北コース ${this.sectionName()}　／　セーブは T13 の GS`],
      groups: [
        { id: 'run', sub: 'T13 の駐車場・ライセンスセンター・エリア切り替え', items: [
          { label: 'T13 の駐車場へ戻る', sub: 'GS（給油・セーブ）・ショップ・中古車店', action: () => go(() => new NringFreeMode(g, { pose: nringStartPose() })) },
          ...(abroad ? [{ label: 'ライセンスセンター', sub: 'ニュル走行適性・DMSB Permit・NLS・24時間（スケジュールで選んだ週に受けられる）', action: () => this.openLicense({}) }] : []),
          ...(abroad ? [] : [subMenuItem(g, {
            label: 'エリア切り替え', sub: '首都高 大黒PA・C1・南横浜・西池袋・東池袋・榛名山などへ移動', reopen,
            items: [
              { label: '首都高 新環状 大黒PA', sub: 'GS（給油・セーブ）・パーツショップ・中古車店', action: () => go(() => new ShutoFreeMode(g, { story: true, area: 'shinkan', pose: paPose(), speed: 0 })) },
              ...(c1Visited(st) ? ['c1_outer', 'c1_inner'].map((lane) => ({ label: `首都高 C1 ${lane === 'c1_outer' ? '外回り' : '内回り'}`, sub: 'スタート地点（江戸橋JCT付近）へ移動', action: () => go(() => new ShutoFreeMode(g, { story: true, area: 'c1', lane, pose: c1StartPose(lane), speed: 0 })) })) : []),
              ...(shutoOpen(st) ? [{ label: '南横浜', sub: '新山下（首都高 新環状の出入口）へ移動', action: () => go(() => new YokoFreeMode(g, { story: true, spot: YOKO_STORY_SPOT })) }] : []),
              ...amaAreaItem(g),
              ...Object.values(AREAS).filter((a) => !a.hidden && (a.id !== 'haruna' || areaOpen(st, a.id))).flatMap((a) => (a.starts || [null]).map((sp) => ({
                label: `${a.name}${sp ? `（${sp.name.replace(/（.*$/, '')}）` : ''}`, sub: sp ? `${sp.name}から始めます` : `${a.name}エリアの開始地点（GS前）へ移動します`, action: () => go(() => new TownMode(g, { area: a.id, returnPos: areaStart(a.id, sp?.id) })),
              }))),
            ],
          })]),
        ] },
        { id: 'team', sub: 'ガレージ・セッティング・スケジュール・チーム運営', items: [
          FP.team[0],
          { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECUの調整とパワー/トルク曲線', action: () => this.openSetting() },
          ...FP.team.slice(1),
        ] },
        { id: 'story', sub: '本編・回想・依頼', items: FP.story },
        { id: 'sys', sub: '操作一覧・タイトルへ（共通設定はいちばん上）', items: [
          { label: 'タイトルへ戻る', sub: `未セーブの進行は失われます　（所持金 ${fmtMoney(st.money)}　${recordText(st)}）`, action: () => go(() => new TitleMode(g)) },
        ] },
      ],
    });
  }

  openSetting() {
    const g = this.game, car = this.mine;
    this.paused = true;
    openSetup(g, { carId: car.carId, equipped: car.equipped, setup: car.setup, onChange: (S) => { car.setup = S; this.session.applySetup(this.P, S); }, onClose: () => { g.input.pressed.clear(); this.paused = false; } });
  }

  exit() {
    this.dialog?.remove?.();
    this.labels?.remove();
    this.session.dispose();
    this.hud.destroy();
    this.game.mirrorModel = null;
  }
}
for (const [k, f] of Object.entries(RIVAL_METHODS)) if (!Object.prototype.hasOwnProperty.call(NringFreeMode.prototype, k)) NringFreeMode.prototype[k] = f;
registerScheduleModes({ TownMode, NringFreeMode, nringStartPose });
