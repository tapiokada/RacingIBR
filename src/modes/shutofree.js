// Practice FREE RUN：首都高（都心環状線 C1 と 5号池袋線・竹橋JCT連絡路）
// 西池袋タウンの北池袋入口（池袋本町）→ 5号上り → 竹橋JCT で分岐を選んで C1 外回り／内回りへ。
// C1 からは竹橋JCTで 5号下り → 北池袋出口 → 西池袋タウン（川越街道）へ戻れる。
// エリアの切り替えはボタンなしで自動。切り替わった先では 40km/h で走っている状態から始まる。
// C1 の浜崎橋JCT・江戸橋JCTで新環状（1号羽田線・K1横羽線・B湾岸線・9号深川線）への分岐に入ると新環状エリアへ、新環状から C1 へ合流すると C1 エリアへ。
// 新環状の大黒PA（周回路で止まる）：GS（給油・セーブ）・パーツショップ・中古車店（ストーリー）／セッティング（PRACTICE）
// opts.story = true のときはストーリーの首都高（ガレージの車・燃料・所持金。C1 にライバルが流していて、パッシングでバトル）
import * as THREE from 'three';
import { DriveSession } from '../session.js';
import { el, Menu, panel } from '../ui/ui.js';
import { RaceAI } from '../ai.js';
import { ALL_RIVALS, RIVAL_BY_ID } from '../data/rivals.js';
import { CARS, PLAYER } from '../data/cars.js';
import { PART_BY_ID, CATEGORY_NAME, RANK_STARS } from '../data/parts.js';
import { buildSpec } from '../physics/spec.js';
import { activeCar, fuelState, addPart, fmtMoney, recordHtml, recordText } from '../save.js';
import { titleText } from '../data/titles.js';
import { TownMode, keyName } from './town.js';
import { GarageMode } from './garage.js';
import { freePauseItems } from './story.js';
import { Hud, rivalMapColor, MAP_COLORS } from '../ui/hud.js';
import { keysOf } from '../ui/guide.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { pauseMenu, subMenuItem, groupedPause, goalInfo, goalHtml, goalPoi, LapTracker, Countdown } from './common.js';
import { openSetup } from '../ui/setup.js';
import { savePracticeSetup, fmtTime, markPracticeC1Visited } from '../save.js';
import { AREAS, areaStart } from '../data/map.js';
import { areaOpen } from '../data/storyparts.js';
import { LAYOUTS, shutoExitSpot } from '../data/map.js';
import { getCoursePath } from '../physics/track.js';
import { CIRCUITS, SHUTO5, SHINKAN, SHINKAN_LANES, paSpot, paXZ, PA_HEADING_U, shuto5Net, shinkanNet, c1Net, C1_LINK_LEN, lanePose, LanePath } from '../physics/circuit.js';
import { saveGame, autoSave } from '../save.js';
import { openShop } from '../ui/shop.js';
export { lanePose };
import { TownFreeMode } from './townfree.js';
import { QUEST_TYPES, STAR_COLOR, questTick, postedQuests, questLimit, questMarker, disposeMarker, pulseMarker, questTalk, QuestRunner, showQuestResult } from './quest.js';

export const AIRPORT_GOAL_S = 51120; // 羽田空港（B湾岸線 東京方面・空港中央付近）の CW 上の距離[m]
// 大黒PA から羽田空港までの距離[m]（周回路の残り＋PA出口＋湾岸線）
export function airportDist(ringS) {
  const R = SHINKAN.RING, O = SHINKAN.PO1;
  const ring = (((O.fromS - ringS) % R.length) + R.length) % R.length;
  return ring + O.length + (AIRPORT_GOAL_S - O.toS);
}
import { TitleMode } from './title.js';
import { nringAreaItem } from './nringfree.js';
import { YokoFreeMode, YOKO_STORY_SPOT } from './yokofree.js';
import { amaAreaItem } from './amafree.js';
import { RIVAL_METHODS, AUTO_V, MAX_HWY_RIVALS, SP_GAP, SP_WALL, spDrain, spWall, rivalTag, spBattleAI } from './rivalbattle.js';

export const LINK_SPEED = 40 / 3.6; // 切り替え後の速度
// C1 のスタート地点（外回り・内回りのスタートラインの 8m 手前）
export function c1StartPose(lane) { return lanePose(getCoursePath(LAYOUTS.find((l) => l.key === lane)).C, -8); }
// 首都高 C1 に一度行ったか（ストーリーはセーブデータ、PRACTICE はブラウザに記録）。行ったあとは街のポーズメニューから C1 へ移動できる
export function c1Visited(st) { return !!st?.visited?.c1; }
// ---- 首都高バトル（ストーリー・C1・新環状）：rivalbattle.js ----
export { AUTO_V, SP_GAP, SP_WALL, spDrain, spWall };
const LANE_NAME = {
  c1_outer: '都心環状線 C1 外回り', c1_inner: '都心環状線 C1 内回り',
  U: '5号池袋線 上り（都心方面）', D: '5号池袋線 下り（池袋方面）',
  UO: '竹橋JCT 連絡路（→ C1 外回り）', UI: '竹橋JCT 連絡路（→ C1 内回り）',
  DO: '竹橋JCT 連絡路（C1 外回り →）', DI: '竹橋JCT 連絡路（C1 内回り →）',
  skHO: '浜崎橋JCT 連絡路（C1 外回り → 1号羽田線）', skHI: '浜崎橋JCT 連絡路（C1 内回り → 1号羽田線）',
  skUO: '浜崎橋JCT 連絡路（1号羽田線 → C1 外回り）', skUI: '浜崎橋JCT 連絡路（1号羽田線 → C1 内回り）',
  skEO: '江戸橋JCT 連絡路（6号向島線 → C1 外回り）', skEI: '江戸橋JCT 連絡路（6号向島線 → C1 内回り）',
  skXO: '江戸橋JCT 連絡路（C1 外回り → 6号向島線）', skXI: '江戸橋JCT 連絡路（C1 内回り → 6号向島線）',
  skRING: '大黒PA', skLOT: '大黒PA 駐車場', skPI1: '大黒PA 入口', skPI2: '大黒PA 入口', skPO1: '大黒PA 出口（湾岸線 東京方面）', skPO2: '大黒PA 出口（湾岸線 横浜方面）',
};
// 新環状の本線：今いる区間の路線名（JCT の位置で区切る）
const SK_SECTIONS = {
  skCW: [['大師JCT', '1号羽田線 下り（横浜方面）'], ['本牧JCT', 'K1横羽線 下り（横浜方面）'], ['辰巳JCT', 'B湾岸線（東京方面）'], ['箱崎JCT', '9号深川線 上り'], [null, '6号向島線 上り（江戸橋JCT）']],
  skCCW: [['箱崎JCT', '6号向島線 下り'], ['辰巳JCT', '9号深川線 下り（湾岸方面）'], ['本牧JCT', 'B湾岸線（横浜方面）'], ['大師JCT', 'K1横羽線 上り（東京方面）'], [null, '1号羽田線 上り（浜崎橋JCT）']],
};
function laneName(w) {
  const sec = SK_SECTIONS[w.lane];
  if (!sec) return LANE_NAME[w.lane] || '';
  const M = w.lane === 'skCW' ? SHINKAN.CW : SHINKAN.CCW;
  for (const [at, name] of sec) { const g = at && M.signs.find((x) => x.name === at); if (!at || (g && w.s < g.s)) return `首都高 ${name}`; }
  return '';
}
// 大黒PA（周回路）の止まる位置：休憩施設の前
export const PA_STOP_SPEED = 1.5; // [m/s] これより遅いと PA のメニューを開ける
// 大黒PA へ移動したときの位置：駐車場の中、休憩施設の前の通路（+u 向き。少し進むとショップの前）
export function paPose() { const [x, z] = paXZ(-36, 7); return { x, z, h: PA_HEADING_U, y: SHINKAN.RING.y[0] }; }
// 大黒PA の駐車場で止まると案内が出る場所（ストーリー：GS・ショップ・依頼人）
const PA_SPOT_NAMES = ['gs', 'shop', 'quest'];

// 新環状の本線（ライバルが流している車線）。AI 用のコースは重いので作ったものを使い回す
const SK_MAIN = { skCW: 'CW', skCCW: 'CCW' };
const skPaths = {};
function skLanePath(lane, corridor) {
  const c = skPaths[lane];
  if (c && c.corridor === corridor) return c;
  return (skPaths[lane] = new LanePath(SHINKAN[SK_MAIN[lane]], corridor));
}

export class ShutoFreeMode {
  // opts: { carId, equipped, color, setup, setupKey, area: 'c1'|'shuto5', lane: 'c1_outer'|'c1_inner'（C1 のとき）, pose: {x,z,h}, speed }
  constructor(game, opts) { this.game = game; this.opts = opts; }

  enter() {
    const g = this.game, o = this.opts;
    g.audio.playBgm('town');
    this.area = o.area;
    g.setArea(this.area);
    const W = g.world;
    // C1：その車線のコース（スタートライン・周回計測）＋連絡路の端。5号：全車線
    if (this.area === 'c1') {
      this.layout = LAYOUTS.find((l) => l.key === o.lane);
      this.path = getCoursePath(this.layout);
      W.setCourse(this.path);
      W.setNet(c1Net(o.lane));
    } else {
      W.setCourse(null);
      W.setNet(this.area === 'shinkan' ? shinkanNet() : shuto5Net());
    }
    this.net = W.net;
    this.session = new DriveSession(g, { corridor: W.corridor });
    if (o.story) {
      const mine = activeCar(g.story);
      this.P = this.session.addCar({ carId: mine.carId, equipped: mine.equipped, setup: mine.setup || null, color: mine.color, isPlayer: true, name: PLAYER.name, fuel: fuelState(mine) });
      g.story.area = 'west'; // 首都高の上ではセーブしない（タイトルから続けると西池袋から）
      autoSave(g.story);
    } else this.P = this.session.addCar({ carId: o.carId, equipped: o.equipped, setup: o.setup || null, color: o.color, isPlayer: true });
    const p = o.pose;
    this.P.car.place(p.x, p.z, p.h, o.speed || 0, p.y ?? null);
    if (this.path) {
      const pr = this.path.project(p.x, p.z, -1);
      // スタートラインの手前から始まる＝すぐ計測。途中から入ったときは次にラインを通過してから
      this.tracker = new LapTracker(this.path, pr.s - this.path.length);
    }
    g.mirrorModel = this.P.model;
    if (g.rig.mode === 'gallery') g.rig.mode = 'chase';
    g.rig.reset();
    this.hud = new Hud(g.ui);
    this.hud.setMapLines(this.mapLines());
    if (this.opts.story) this.hud.setLegend([[MAP_COLORS.self, '自車'], [MAP_COLORS.fresh, '未対戦'], [MAP_COLORS.defeated, '倒した'], [MAP_COLORS.lost, '負けた'], ...(this.area === 'shinkan' ? [['#2fd3c8', 'GS', 'sq'], ['#ff4d6d', 'SHOP', 'sq']] : []), [STAR_COLOR, '依頼', 'sq'], ['#ff8c1a', '目標', 'ring']], keysOf('mapZoom', g.settings)); // マップの凡例（B4）
    this.session.onReset = () => this.hud.flash('RESET', 0.8);
    // リセット：今いる車線の進行方向へ向ける（首都高は一方通行。スピンして後ろを向いていても逆走にしない）
    // 大黒PA の駐車場では、その場で起こす（中心線へ動かすと建物に重なることがある）
    this.session.resetPose = (back = 0) => { const w = this.where(); if (w && w.C.lot) { const c = this.P.car; return { x: c.x, z: c.z, h: c.h, y: w.C.y[0] }; } return w ? lanePose(w.C, w.s + back) : null; };
    this.session.onResetDenied = () => this.hud.flash('', 1.2, 'バトル中のリセットは10km/h以下で使用できます');
    this.labels = el('div', { class: 'labels' });
    g.ui.appendChild(this.labels);
    this.bt = null; this.dialog = null; this.spawnT = 0;
    if (o.battle) this.continueBattle(o.battle); // 竹橋JCTで2台とも 5号へ：バトルの続き
    if (this.area === 'c1') { if (o.story) g.story.visited = { ...(g.story.visited || {}), c1: true }; else markPracticeC1Visited(); }
    if (o.story && this.area === 'c1') for (let i = 0; i < MAX_HWY_RIVALS; i++) this.spawnRival(true);
    if (o.story && this.area === 'shinkan') { this.cur = this.where(); for (let i = 0; i < MAX_HWY_RIVALS; i++) this.spawnRival(true); }
    this.t = 0;
    this.quest = null; this.qMarker = null; this.qGoalMarker = null;
    if (o.story) this.buildQuestMarkers();
    this.laneName = '';
    const title = this.area === 'c1' ? LANE_NAME[o.lane] : this.area === 'shinkan' ? '首都高 新環状' : '首都高速5号池袋線';
    if (!o.battle) this.hud.flash(title, 2, o.story ? (this.area === 'c1' ? `ライバルの後ろでパッシング（${keyName(g, 'flash')}）してバトルを挑め！` : '') : o.speed ? '' : 'FREE RUN　Escでメニュー');
  }

  mapLines() {
    const L = [CIRCUITS.c1_outer, CIRCUITS.c1_inner, SHUTO5.U, SHUTO5.D, SHUTO5.UO, SHUTO5.UI, SHUTO5.DO, SHUTO5.DI, ...SHINKAN_LANES];
    return L.filter((C) => !C.lot).map((C) => { const pts = [], st = C.n > 5000 ? 10 : 4; for (let i = 0; i < C.n; i += st) pts.push([C.x[i], C.z[i]]); pts.push([C.x[C.n - 1], C.z[C.n - 1]]); if (!C.open) pts.push([C.x[0], C.z[0]]); return pts; });
  }

  // 今いる車線と距離
  where() {
    const car = this.P.car, W = this.game.world;
    const q = W.ground.nearest(car.x, car.z, car.y);
    if (!q) return null;
    const C = this.net.lanes ? this.net.lanes[this.net.laneOf[q.i]] : this.net;
    return { C, s: q.s, lane: C.lane || C.id };
  }

  switchTo(make, msg) {
    if (this.leaving) return;
    this.leaving = true;
    const g = this.game;
    g.transition(() => g.setMode(make()), 300);
    if (msg) this.hud.flash(msg, 1);
  }

  carOpts() { const o = this.opts; return o.story ? { story: true } : { carId: o.carId, equipped: o.equipped, color: o.color, setup: o.setup, setupKey: o.setupKey }; }

  // 北池袋出口 → 西池袋（ストーリーは街のモードへ）
  toWest(speed, message = '西池袋エリア') {
    const g = this.game;
    if (this.opts.story) return new TownMode(g, { area: 'west', returnPos: { ...shutoExitSpot(), area: 'west' }, speed, message });
    return new TownFreeMode(g, { ...this.carOpts(), area: 'west', pos: shutoExitSpot(), speed });
  }

  // 5号の連絡路・本線を走る AI（DO/DI の終わりで D へ乗り継ぐ：followLanes）
  laneAI(e, key, skill, opts) {
    e.laneKey = key;
    const path = new LanePath(SHUTO5[key], this.session.corridor);
    e.ai = (opts.battle && spBattleAI(e.car, path, e.rival, opts)) || new RaceAI(e.car, path, skill, opts); // battle：バトルの相手（C1 から 5号へ分かれた後も最新の AI）
    e.car.sportShift = !!e.ai.planned;
    return e.ai;
  }
  followLanes(e) {
    if (!e.ai || !(e.laneKey === 'DO' || e.laneKey === 'DI')) return;
    const s = e.ai.path.project(e.car.x, e.car.z, -1).s;
    if (s > SHUTO5[e.laneKey].length - 15) { const old = e.ai; this.laneAI(e, 'D', old.skill, { margin: old.margin, vmax: old.vmax, mistakes: false, battle: !!old.spPlan }); }
  }
  // 5号下り方向の通し距離（D の s。DO/DI は D の始点の手前なので負）
  routeS(car) {
    const q = this.game.world.ground.nearest(car.x, car.z, car.y);
    if (!q) return null;
    const C = this.net.lanes ? this.net.lanes[this.net.laneOf[q.i]] : this.net;
    const k = C.lane || C.id;
    if (k === 'D') return q.s;
    if (k === 'DO' || k === 'DI') return q.s - C.length;
    return null;
  }

  // 5号で自動走行に切り替えるとき（ライバルのコースが無い）：5号下りの車線を走る
  autoLaneAI() { const w = this.where(); this.laneAI(this.P, w && ['DO', 'DI', 'D'].includes(w.lane) ? w.lane : 'D', 0.9, { vmax: AUTO_V, mistakes: false, margin: 1.2, level: 'mid' }); }

  // ===== ライバル（ストーリー・C1・新環状）=====
  // C1：その車線（外回り／内回り）のコース。新環状：今走っている本線（CW／CCW）
  get laneCruise() { return true; } // ライバルは車線の中央を流す（rivalbattle.js）
  rivalTrack() {
    if (this.area === 'c1') return this.path;
    if (this.area !== 'shinkan' || !this.cur || !SK_MAIN[this.cur.lane]) return null;
    return skLanePath(this.cur.lane, this.session.corridor);
  }
  rivalFilter(r) { return this.area === 'c1' ? r.lane === this.opts.lane : r.area === 'shinkan'; }
  battleCourse(e) {
    if (this.area === 'c1') return [LANE_NAME[this.opts.lane], '竹橋JCTでライバルと別の方向へ分かれたら引き分け'];
    return [e.track.C === SHINKAN.CW ? '首都高 新環状（1号羽田・K1横羽 → B湾岸 → 9号深川）' : '首都高 新環状（9号深川 → B湾岸 → K1横羽・1号羽田）', 'JCT・出口でライバルと別の方向へ分かれたら引き分け（大黒PA に入っても引き分け）'];
  }
  battleGap(bt) {
    if (this.area !== 'shuto5') return this.trackGap(bt);
    // 5号：下り方向の通し距離の差
    const R = bt.e, a = this.routeS(this.P.car), b = this.routeS(R.car);
    if (a != null && b != null) bt.gap = a - b;
    // ライバルが先に高速を降りた
    if (b != null && b > SHUTO5.D.length - 30) { this.endBattle('draw', `${R.rival.name}が高速を降りた（引き分け）`); this.removeRival(R); return true; }
    return false;
  }
  battleCheck(bt) {
    // 竹橋JCT：ライバルも分岐するか。別の方向へ分かれたら引き分け（2台とも 5号へ入ったら checkLinks でバトルごと 5号エリアへ）
    if (this.area === 'c1') return this.jctBattle();
    if (this.area === 'shinkan') {
      const R = bt.e, T = R.track;
      // プレイヤーが本線から JCT の連絡路・PA へ分かれた
      if (this.cur && this.cur.lane !== (T.C.lane || T.C.id)) return this.endBattle('draw', `${R.rival.name}と別の方向へ分かれた（引き分け）`);
      // ライバルが本線の終わり（C1 への JCT）に着いた
      if (T.project(R.car.x, R.car.z, -1).s > T.length - 300) return this.endBattle('draw', `${R.rival.name}は C1 へ合流していった（引き分け）`);
    }
  }

  // 竹橋JCT（C1 → 5号下り）での分岐の判断（バトル中）
  //  ライバルが大きく（60m以上）リードしているとき：JCTの手前約350mで 30% の確率で 5号へ行くと決める
  //  それ以外（後ろ・接戦）：プレイヤーが連絡路に入るのを見て 80% の確率でついて行く（先に分岐点に着いたら 30% で 5号へ）
  jctBattle() {
    const bt = this.bt, R = bt.e, path = this.path, L = path.length;
    const fork = (this.fork ||= (() => {
      // 分岐点：連絡路が C1 の線から実際に離れ始める所（連絡路の始まりの約60mは C1 の線に重なっている）
      const lane = this.opts.lane === 'c1_outer' ? 'DO' : 'DI', C = SHUTO5[lane];
      let k = 0;
      for (let i = 0; i < C.n; i++) { const pr = path.project(C.x[i], C.z[i], -1); if (Math.abs(pr.lat) > 3) { k = i; break; } }
      return { lane, s: path.project(C.x[k], C.z[k], -1).s };
    })());
    const toFork = (car) => (((fork.s - path.project(car.x, car.z, -1).s) % L) + L) % L; // 分岐点までの距離（過ぎると L 近く）
    const rd = toFork(R.car), pd = toFork(this.P.car);
    const pOn = this.cur && this.cur.lane === fork.lane;
    if (!R.branch) {
      if (R.plan == null && rd < 350) R.plan = bt.gap < -60 ? (Math.random() < 0.3 ? 'branch' : 'stay') : 'react';
      if (R.plan === 'react' && pOn) R.plan = Math.random() < 0.8 ? 'branch' : 'stay';
      if (R.plan === 'react' && rd < 30) R.plan = Math.random() < 0.3 ? 'branch' : 'stay';
      if (R.plan === 'react' && pd > L - 300 && pd < L - 40) R.plan = 'stay'; // プレイヤーは C1 をそのまま進んだ
      if (R.plan === 'branch' && rd < 25) { this.laneAI(R, fork.lane, R.rival.skill, { margin: R.rival.margin, mistakes: false, battle: true }); R.branch = true; }
      if (R.plan != null && rd > 600 && rd < L - 600) R.plan = null; // 分岐点を十分に過ぎたら次の周に備える
    }
    const passed = (d) => d > L - 300 && d < L - 40;
    if (pOn && !R.branch && R.plan === 'stay' && passed(rd)) return this.endBattle('draw', `${R.rival.name}は C1 をそのまま進んだ（引き分け）`);
    if (R.branch && !pOn && passed(pd)) return this.endBattle('draw', `${R.rival.name}は 5号へ分かれた（引き分け）`);
  }

  // 5号エリアに入ったところでバトルを続ける：SP・おおよその間隔を保って、2台とも 80km/h から
  continueBattle(b) {
    const g = this.game, r = RIVAL_BY_ID[b.rivalId];
    const w = this.where();
    const pR = w ? this.routeS(this.P.car) : -100;
    let rs = pR - b.gap; // ライバルの通し距離
    if (Math.abs(b.gap) < 9) rs = pR - (b.gap >= 0 ? 9 : -9); // 重ならないように
    const lane = rs < 0 ? b.lane : 'D';
    const C = SHUTO5[lane];
    const sOn = lane === 'D' ? Math.min(rs, C.length - 40) : Math.max(0, rs + C.length);
    const lp = lanePose(C, sOn);
    const e = this.session.addCar({ carId: r.car, equipped: r.parts, setup: r.setup || null, color: r.color, name: r.name });
    e.car.place(lp.x, lp.z, lp.h, AUTO_V, lp.y);
    e.rival = r; this.laneAI(e, lane, r.skill, { margin: r.margin, mistakes: false, battle: true });
    e.cruise = AUTO_V; e.cool = 0; e.branch = true;
    this.labels.appendChild(rivalTag(e));
    this.bt = { e, phase: 'race', t: b.t, spP: b.spP, spR: b.spR, gap: b.gap, wallP: 0, wallR: 0 };
    this.P.impact = 0; e.impact = 0;
    this.session.resetRule = 'battle';
    g.audio.playBgm('battle');
    this.hud.flash('BATTLE CONTINUE', 2.2, `${r.name}と 5号池袋線へ！　SP・差はそのまま（高速を降りたら引き分け）`);
  }

  checkLinks() {
    const w = this.where();
    if (!w) return;
    this.cur = w;
    const car = this.P.car;
    // 首都高どうしの切り替え：暗転している間も車は走り続けるので、位置と速度は切り替える瞬間のものを使う（後ろへ戻ったり減速したりしない）
    const pose = () => ({ x: car.x, z: car.z, h: car.h, y: car.y }), keep = () => Math.max(LINK_SPEED, car.speed);
    if (this.area === 'shuto5') {
      // 竹橋JCT：連絡路の終わりの区間（C1 エリアで走れる部分）に入ったら C1 へ
      if ((w.lane === 'UO' || w.lane === 'UI') && w.s > w.C.length - C1_LINK_LEN + 30) {
        const lane = w.lane === 'UO' ? 'c1_outer' : 'c1_inner';
        this.switchTo(() => new ShutoFreeMode(this.game, { ...this.carOpts(), area: 'c1', lane, pose: pose(), speed: keep() }));
      }
      // 北池袋出口：下りの終わりで西池袋タウンへ
      if (w.lane === 'D' && w.s > w.C.length - 20) {
        // バトル中に高速を降りたら引き分け
        const draw = this.bt && this.bt.phase === 'race';
        if (draw) { this.bt = null; this.session.resetRule = null; }
        this.switchTo(() => this.toWest(LINK_SPEED, draw ? 'バトル終了：高速を降りた（引き分け）' : '西池袋エリア'));
      }
    } else if (this.area === 'shinkan') {
      // 浜崎橋JCT・江戸橋JCT：C1 への連絡路の終わりの区間に入ったら C1 へ
      if (['skUO', 'skUI', 'skEO', 'skEI'].includes(w.lane) && w.s > w.C.length - C1_LINK_LEN + 30) {
        this.switchTo(() => new ShutoFreeMode(this.game, { ...this.carOpts(), area: 'c1', lane: w.C.to, pose: pose(), speed: keep() }));
      }
      // 新山下出口：連絡路を半分以上下りたら南横浜タウンへ（バトル中なら引き分け）
      if (w.lane === 'skSYO' && w.s > w.C.length * 0.55) {
        if (this.bt) this.endBattle('draw', 'バトル終了：高速を降りた（引き分け）');
        this.switchTo(() => new YokoFreeMode(this.game, { ...this.carOpts(), pose: pose(), speed: Math.max(8, Math.min(25, car.speed)) }), '南横浜');
        return;
      }
      // 大黒PA：駐車場の GS・ショップ・依頼人の所で止まったら案内（PRACTICE は駐車場のどこでもセッティング）
      this.atPA = null;
      if ((w.lane === 'skLOT' || w.lane === 'skRING') && Math.abs(car.speed) < PA_STOP_SPEED) {
        if (!this.opts.story) { if (w.lane === 'skLOT') this.atPA = 'setting'; }
        else this.atPA = PA_SPOT_NAMES.find((k) => { const p = paSpot(k); return Math.hypot(car.x - p.x, car.z - p.z) < p.r && (k !== 'quest' || (!this.quest && postedQuests(this.game.story, 'shinkan').length)); }) || null;
      }
    } else {
      // C1 から新環状への分岐（浜崎橋JCT・江戸橋JCT）に入ったら新環状エリアへ（バトル中なら引き分け）
      if (['skHO', 'skHI', 'skXO', 'skXI'].includes(w.lane) && w.s > 120) {
        if (this.bt) this.endBattle('draw', 'バトル終了：別の路線へ分かれた（引き分け）');
        this.switchTo(() => new ShutoFreeMode(this.game, { ...this.carOpts(), area: 'shinkan', pose: pose(), speed: keep() }));
        return;
      }
      // C1 から 5号への分岐に入ったら 5号エリアへ（バトル中でライバルも分岐に入っていれば、バトルごと）
      const bt = this.bt && this.bt.phase === 'race' ? this.bt : null;
      const R = bt && bt.e;
      const rS = R && R.branch ? R.ai.path.project(R.car.x, R.car.z, -1).s : null;
      const onBranch = w.lane === 'DO' || w.lane === 'DI';
      if (onBranch && (w.s > 120 || (rS != null && rS > 150))) {
        let battle = null;
        if (rS != null) {
          // 連絡路の上での間隔（ライバルがまだ分岐点の手前ならC1での差）
          const gap = rS > 1 ? w.s - rS : Math.max(w.s, bt.gap);
          battle = { rivalId: R.rival.id, lane: w.lane, spP: bt.spP, spR: bt.spR, gap, t: bt.t };
        } else if (bt) this.endBattle('draw', `${R.rival.name}は C1 をそのまま進んだ（引き分け）`);
        this.switchTo(() => new ShutoFreeMode(this.game, { ...this.carOpts(), area: 'shuto5', pose: pose(), speed: battle ? AUTO_V : keep(), battle }));
      }
      // 分岐に入ったライバルが C1 エリアの端まで行った（バトル以外）→ 消す
      for (const e of this.session.entries) if (e.rival && e.branch && (!bt || bt.e !== e) && e.ai.path.project(e.car.x, e.car.z, -1).s > 180) this.removeRival(e);
    }
  }

  update(dt) {
    const g = this.game;
    if (this.paused) return;
    if (g.input.hitCode('Escape') && !this.dialog) { this.pause(); return; }
    this.t += dt;
    const story = this.opts.story, st = g.story;
    if (story) { st.playtime += dt; const c = activeCar(st); c.km = (c.km || 0) + this.P.car.speed * dt / 1000; }
    this.session.update(dt);
    if (!this.leaving && !this.dialog) this.checkLinks();
    // 大黒PA：止まっている間は案内を出し、決定キーでメニュー
    if (this.area === 'shinkan' && !this.dialog && !this.leaving) {
      if (this.atPA && g.input.hit('interact')) this.openPA(this.atPA);
      this.hud.prompt.style.display = this.atPA ? 'block' : 'none';
      if (this.atPA) this.hud.prompt.textContent = `大黒PA　${keyName(g, 'interact')}：${{ gs: 'GS（給油・セーブ）', shop: 'パーツショップ・中古車店・セッティング', quest: '★依頼を聞く', setting: 'セッティング' }[this.atPA]}`;
    }
    // ---- 依頼（新しい依頼の到着・羽田空港タイムトライアル）----
    if (story && !this.dialog && !this.leaving) {
      const nq = questTick(st, dt, this.area);
      if (nq) {
        this.hud.flash('新しい依頼！', 2.6, `${AREAS[nq.area].name}${nq.area === 'shinkan' ? '（大黒PA）' : ''}：${nq.title}　— 依頼主 ${nq.client.name}`);
        g.audio.beep(1180, 0.12, 0.12);
        this.buildQuestMarkers();
      }
      if (this.quest) { const res = this.quest.runner.update(dt); if (res) this.endQuest(res); }
    }
    pulseMarker(this.qMarker, this.t); pulseMarker(this.qGoalMarker, this.t);
    // ---- 首都高バトル（ストーリー・C1・新環状）----
    if (story && (this.area === 'c1' || this.area === 'shinkan') && !this.leaving) this.updateRivalBattle(dt);
    if (story && this.area === 'shuto5' && !this.leaving) {
      // 5号に入ってからのバトルの続き
      for (const e of this.session.entries) { this.followLanes(e); if (e.rival) e.cool -= dt; }
      if (this.bt && this.bt.phase === 'race') this.updateBattle(dt);
      // バトルが終わったライバルは離れたら消す
      for (const e of this.session.entries.filter((x) => x.rival && (!this.bt || this.bt.e !== x))) {
        const rs = this.routeS(e.car);
        if (Math.hypot(e.car.x - this.P.car.x, e.car.z - this.P.car.z) > 600 || (rs != null && rs > SHUTO5.D.length - 30)) this.removeRival(e);
      }
    }
    // C1 の周回計測（コース上にいるときだけ）
    let lapHtml = '';
    if (this.tracker && this.cur && !this.cur.C.open && !this.opts.story) { // 周回タイムは FREE RUN だけ
      const tr = this.tracker;
      const ev = tr.update(this.P.car, this.t);
      if (!tr.started && tr.dist >= 0) { tr.start(this.t); tr.dist = 0; tr.prevS = null; }
      if (ev && ev.type === 'lap') this.hud.flash(fmtTime(ev.time), 2, ev.time === tr.best ? 'BEST LAP' : `LAP ${ev.lap}`);
      lapHtml = `<div class="lap">${tr.started ? `LAP <b>${tr.lap + 1}</b>` : 'OUT LAP'}</div><div class="time">${tr.started ? fmtTime(this.t - tr.lapStart) : '--:--.---'}</div>`;
      this.hud.tr.innerHTML = `<div class="lbl">BEST</div><div class="big">${fmtTime(tr.best)}</div>`;
    }
    if (this.bt && this.bt.phase === 'race') lapHtml = `<div class="lap">BATTLE</div><div class="time">${fmtTime(this.bt.t)}</div>`;
    this.hud.tc.innerHTML = lapHtml;
    if (g.input.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (g.input.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, this.P.model, this.P.car);
    this.session.updateAudio(this.P);
    this.hud.update(dt);
    this.hud.drawTach(this.P.car);
    const name = this.cur ? laneName(this.cur) : '';
    if (story) {
      this.goal = this.bt ? null : goalInfo(st, { area: this.area, quest: this.quest, entries: this.session.entries }); // 今の目標（B4。バトル中は出さない）
      this.hud.tl.innerHTML = `<div class="who">${PLAYER.name}　<span>${CARS[this.P.carId].name}</span></div>${st.titles ? `<div class="who-title">『${titleText(st)}』</div>` : ''}<div>${name}</div><div>所持金 <b>${fmtMoney(st.money)}</b></div><div>${recordHtml(st)}</div>${goalHtml(this.goal, this.P.car)}`;
      // バトル中だけ SP ゲージを表示（終わったら消す）
      const tr = this.bt && this.bt.phase === 'race' ? this.gaugeHtml() : '';
      if (this.hud.tr.innerHTML !== tr) this.hud.tr.innerHTML = tr;
    } else this.hud.tl.innerHTML = `<div class="who">${name}</div><div class="hint">FREE RUN（首都高）　R:リセット　Esc:メニュー</div>`;
    this.hud.mapZoom = this.bt ? 500 : 1200; this.hud.mapCenter = { x: this.P.car.x, z: this.P.car.z };
    const st2 = story ? st : null;
    const dots = this.session.entries.filter((e) => e.rival).map((e) => ({ x: e.car.x, z: e.car.z, h: e.car.h, color: rivalMapColor(this.game.story, e.rival.id) }));
    const pois = [];
    if (this.quest) { pois.push({ x: this.quest.goal.x, z: this.quest.goal.z, color: QUEST_TYPES[this.quest.q.type].color, label: 'GOAL' }); this.quest.runner.drawHud(); }
    else if (story && postedQuests(st, 'shinkan').length) { const p = paSpot('quest'); pois.push({ x: p.x, z: p.z, color: STAR_COLOR, label: '★依頼' }); }
    if (story && this.area === 'shinkan') for (const [k, label, color] of [['gs', 'GS', '#2fd3c8'], ['shop', 'SHOP', '#ff4d6d']]) { const p = paSpot(k); pois.push({ x: p.x, z: p.z, color, label }); }
    if (this.quest) this.hud.mapZoom = 3000;
    this.hud.drawMap([...dots, { x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, self: true }], story ? [...pois, ...goalPoi(this.goal)] : pois);
    this.updateLabels();
  }

  pause(select) {
    const g = this.game;
    this.paused = true;
    const go = (make) => g.transition(() => g.setMode(make()));
    const reopen = (label) => this.pause(label);
    const onResume = () => { this.paused = false; };
    const setting = { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECUの調整とパワー/トルク曲線', action: () => this.openSetting() };
    // ポーズ（B4・#30）：街と同じ「走る／車・チーム／物語／システム」（common.js の groupedPause）
    if (this.opts.story) {
      const st = g.story;
      const inRace = this.bt && this.bt.phase === 'race';
      const FP = freePauseItems(g, this, { go, TownMode, GarageMode }); // 物語・ガレージ・チーム（街と同じ項目。街でしか開けないものは移動つき）
      groupedPause(g, {
        reopen, select, onResume,
        info: [`所持金 ${fmtMoney(st.money)}　/　${recordText(st)}　称号『${titleText(st)}』　/　現在地：${this.cur ? laneName(this.cur) : '首都高'}　／　セーブは大黒PA の GS`],
        groups: [
          { id: 'run', sub: inRace ? 'リタイア' : 'エリア切り替え（C1・大黒PA・西池袋・南横浜・東池袋・榛名山・ニュル）', items: [
            ...(inRace ? [{ label: 'リタイア', sub: '敗北扱い', action: () => { this.paused = false; this.endBattle('lose'); } }] : []),
            ...(inRace ? [] : [subMenuItem(g, {
              label: 'エリア切り替え', sub: '首都高 C1・新環状 大黒PA・西池袋・南横浜・東池袋・榛名山・ニュルブルクリンクなどへ移動', reopen,
              items: [
                ...(this.area === 'c1' ? [this.opts.lane === 'c1_outer' ? 'c1_inner' : 'c1_outer'] : ['c1_outer', 'c1_inner']).map((lane) => ({
                  label: `${LANE_NAME[lane]}`, sub: 'スタート地点（江戸橋JCT付近）へ移動', action: () => go(() => new ShutoFreeMode(g, { story: true, area: 'c1', lane, pose: c1StartPose(lane), speed: 0 })),
                })),
                { label: '首都高 新環状 大黒PA', sub: 'B湾岸線の大黒PA（GS・パーツショップ・中古車店）へ移動', action: () => go(() => new ShutoFreeMode(g, { story: true, area: 'shinkan', pose: paPose(), speed: 0 })) },
                { label: '西池袋（北池袋出口から）', sub: '首都高を降りて川越街道へ（GSでセーブできます）', action: () => go(() => this.toWest(0)) },
                { label: '南横浜（新山下出口から）', sub: '山下・元町・本牧の街。本牧・みなとみらいなどのコースをライバルが流している（GS・ショップ・依頼あり）', action: () => go(() => new YokoFreeMode(g, { story: true, spot: YOKO_STORY_SPOT })) },
                ...amaAreaItem(g),
                ...Object.values(AREAS).filter((a) => a.id !== 'west' && !a.hidden && (a.id !== 'haruna' || areaOpen(st, a.id))).flatMap((a) => (a.starts || [null]).map((sp) => ({
                  label: `${a.name}${sp ? `（${sp.name.replace(/（.*$/, '')}）` : ''}`, sub: sp ? `${sp.name}から始めます` : `${a.name}エリアの開始地点（GS前）へ移動します`, action: () => go(() => new TownMode(g, { area: a.id, returnPos: areaStart(a.id, sp?.id) })),
                }))),
                nringAreaItem(g),
              ],
            })]),
          ] },
          { id: 'team', sub: 'ガレージ・セッティング・チーム運営', items: [...(inRace ? [] : FP.team.slice(0, 1)), setting, ...(inRace ? [] : FP.team.slice(1))] },
          { id: 'story', sub: '本編・回想・依頼', items: inRace ? [] : [
            ...FP.story.slice(0, -1),
            ...(this.quest ? [{ label: `依頼をあきらめる：${this.quest.q.title}`, sub: '依頼は失敗になります（大黒PAに残ります）', action: () => { this.paused = false; this.abortQuest('あきらめた'); } }] : []),
            ...FP.story.slice(-1),
          ] },
          { id: 'sys', sub: '操作一覧・タイトルへ（共通設定はいちばん上）', items: [
            { label: 'タイトルへ戻る', sub: `未セーブの進行は失われます　（所持金 ${fmtMoney(st.money)}　${recordText(st)}）`, action: () => go(() => new TitleMode(g)) },
          ] },
        ],
      });
      return;
    }
    const c1Start = c1StartPose;
    groupedPause(g, {
      reopen, select, onResume, info: ['FREE RUN（首都高）'],
      groups: [
        { id: 'run', sub: 'エリア切り替え（C1・5号・新環状・西池袋）', items: [subMenuItem(g, {
          label: 'エリア切り替え', sub: '首都高 C1・5号池袋線・新環状・西池袋タウンへ移動', reopen,
          items: [
            { label: 'C1 外回りのスタート地点', sub: '江戸橋JCT付近', action: () => go(() => new ShutoFreeMode(g, { ...this.carOpts(), area: 'c1', lane: 'c1_outer', pose: c1Start('c1_outer'), speed: 0 })) },
            { label: 'C1 内回りのスタート地点', sub: '江戸橋JCT付近', action: () => go(() => new ShutoFreeMode(g, { ...this.carOpts(), area: 'c1', lane: 'c1_inner', pose: c1Start('c1_inner'), speed: 0 })) },
            { label: '5号池袋線 北池袋入口', sub: '上り（都心方面）の入口', action: () => go(() => new ShutoFreeMode(g, { ...this.carOpts(), area: 'shuto5', pose: lanePose(SHUTO5.U, 12), speed: LINK_SPEED })) },
            { label: '新環状 浜崎橋JCT から（1号羽田線 下り）', sub: '1号羽田線・K1横羽線を横浜方面へ', action: () => go(() => new ShutoFreeMode(g, { ...this.carOpts(), area: 'shinkan', pose: lanePose(SHINKAN.CW, 20), speed: LINK_SPEED })) },
            { label: '新環状 江戸橋JCT から（6号・9号 湾岸方面）', sub: '9号深川線・B湾岸線を横浜方面へ', action: () => go(() => new ShutoFreeMode(g, { ...this.carOpts(), area: 'shinkan', pose: lanePose(SHINKAN.CCW, 20), speed: LINK_SPEED })) },
            { label: '新環状 大黒PA', sub: 'B湾岸線の大黒PA', action: () => go(() => new ShutoFreeMode(g, { ...this.carOpts(), area: 'shinkan', pose: paPose(), speed: 0 })) },
            { label: '西池袋タウン', sub: '北池袋出口から川越街道へ', action: () => go(() => this.toWest(0)) },
          ],
        })] },
        { id: 'team', sub: 'セッティング', items: [setting] },
        { id: 'sys', sub: '操作一覧・PRACTICE メニューへ（共通設定はいちばん上）', items: [{ label: 'PRACTICEメニューへ', action: () => go(() => new TitleMode(g, 'practice')) }] },
      ],
    });
  }

  // 大黒PA：ストーリーは GS（給油・セーブ）・パーツショップ・中古車店、PRACTICE はセッティング
  // 大黒PA の駐車場で止まった所のメニュー。kind：gs（給油・セーブ）／shop（パーツショップ・中古車店・セッティング）／quest（依頼）／setting（PRACTICE）
  openPA(kind = 'shop') {
    const g = this.game, s = this.session, story = this.opts.story;
    s.controlsEnabled = false; s.frozen = true;
    this.hud.prompt.style.display = 'none';
    const head = { gs: ['大黒PA　GS', 'ガソリンスタンド（給油・セーブ）'], shop: ['大黒PA　ショップ', '休憩施設のパーツショップ・中古車店'], quest: ['大黒PA　依頼', '依頼人の待ち合わせ場所'], setting: ['大黒PA', '首都高 B湾岸線　大黒パーキングエリア'] }[kind];
    const box = panel(head[0], el('div', { class: 'hint' }, head[1]));
    const dlg = el('div', { class: 'screen dialog' }, box);
    const close = (msg) => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); this.dialog = null; s.controlsEnabled = true; s.frozen = false; if (msg) this.hud.flash(msg, 1.6); };
    const car = this.P.car;
    const pose = () => ({ x: car.x, z: car.z, h: car.h, y: car.y });
    // ショップを閉じたら（装着・乗り換えを反映して）PA で作り直す
    // （pose は関数。PA で止まっている今の位置を取ってから渡す。関数のまま渡すと位置が NaN になり、燃料も NaN になっていた）
    const shop = (tab) => { const p0 = pose(); menu.destroy(); dlg.remove(); openShop(g, g.story, 'daikoku', () => g.setMode(new ShutoFreeMode(g, { story: true, area: 'shinkan', pose: p0, speed: 0 })), { tab }); };
    const setting = { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECUの調整とパワー/トルク曲線', action: () => { close(); this.openSetting(); } };
    const leave = { label: 'やめる', action: () => close() };
    let items;
    if (!story) items = [setting, leave];
    else if (kind === 'gs') items = [
      {
        label: 'セーブする', sub: '大黒PA の GS からつづきを始められます', action: () => {
          g.story.pos = { ...pose(), area: 'shinkan' };
          g.story.area = 'shinkan';
          const ok = saveGame(g.story);
          g.story.area = 'west'; // 首都高の上（セーブ後）の扱いは今まで通り
          close(ok ? 'セーブしました' : 'セーブに失敗しました');
        },
      },
      ...TownMode.prototype.refuelItems.call(this, close),
      leave,
    ];
    else if (kind === 'quest') items = [
      ...(this.quest ? [] : postedQuests(g.story, 'shinkan').map((q) => ({
        label: `★ 依頼：${q.title}`, sub: `依頼主 ${q.client.name}（${q.client.desc}）`,
        action: () => { menu.destroy(); dlg.remove(); this.openQuest(q); },
      }))),
      leave,
    ];
    else items = [
      { label: 'パーツショップ', sub: 'パーツの購入・売却・交換', action: () => shop('buy') },
      { label: '中古車店', sub: '大黒PA の中古車コーナー（在庫は各ショップと別）', action: () => shop('car') },
      setting,
      leave,
    ];
    const menu = new Menu(g, items, { onBack: () => close() });
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
    this.dialog = dlg;
  }

  // ---- 依頼（大黒PA）----
  buildQuestMarkers() {
    const g = this.game;
    disposeMarker(this.qMarker); this.qMarker = null;
    if (this.area !== 'shinkan' || this.quest || !postedQuests(g.story, 'shinkan').length) return;
    const p = paSpot('quest');
    this.qMarker = questMarker(`★ 依頼あり（ここで止まって ${keyName(g, 'interact')}）`, STAR_COLOR, SHINKAN.RING.y[0], 6);
    this.qMarker.position.set(p.x, 0, p.z);
    g.world.scene.add(this.qMarker);
  }

  openQuest(q) {
    const g = this.game, s = this.session;
    s.controlsEnabled = false; s.frozen = true;
    const w = this.where();
    const dist = airportDist(w && w.lane === 'skRING' ? w.s : SHINKAN.PO1.fromS - 150); // 駐車場から：周回路を約150m走って出口へ
    const limit = questLimit(dist, q);
    const info = [`目的地：羽田空港（B湾岸線 東京方面・約${(dist / 1000).toFixed(1)}km）`, `制限時間：${fmtTime(limit)}`, `報酬：${fmtMoney(q.reward)}〜（早いほどボーナス）`, 'PA を出て B湾岸線を東京方面へ。空港中央付近の光の輪を通過でゴール'];
    const close = () => { this.dialog = null; s.controlsEnabled = true; s.frozen = false; };
    this.dialog = questTalk(g, q, info, () => { close(); this.startQuest(q, limit); }, () => close());
  }

  startQuest(q, limit) {
    const g = this.game;
    const gp = lanePose(SHINKAN.CW, AIRPORT_GOAL_S);
    const goal = { x: gp.x, z: gp.z };
    this.qGoalMarker = questMarker('羽田空港 GOAL', QUEST_TYPES[q.type].color, gp.y ?? 0, 13);
    this.qGoalMarker.position.set(gp.x, 0, gp.z);
    g.world.scene.add(this.qGoalMarker);
    const passGoal = () => { const w = this.cur; return !!w && w.lane === 'skCW' && w.s >= AIRPORT_GOAL_S && w.s < AIRPORT_GOAL_S + 400; };
    this.quest = { q, goal, runner: new QuestRunner(g, q, { entry: this.P, hud: this.hud, goal, limit, passGoal }) };
    this.buildQuestMarkers();
    this.hud.flash(QUEST_TYPES[q.type].name, 1.8, q.title);
  }

  abortQuest(reason) {
    if (!this.quest) return;
    const r = this.quest.runner;
    this.endQuest({ ok: false, reason, time: r.t, remain: 0, gauge: r.gauge, hits: r.hits });
  }

  endQuest(res) {
    const g = this.game, s = this.session, Q = this.quest;
    this.quest = null;
    Q.runner.dispose();
    disposeMarker(this.qGoalMarker); this.qGoalMarker = null;
    this.hud.tc.innerHTML = ''; this.hud.tr.innerHTML = '';
    s.controlsEnabled = false; s.frozen = true;
    this.hud.prompt.style.display = 'none';
    this.dialog = showQuestResult(g, Q.q, res, () => { this.dialog = null; s.controlsEnabled = true; s.frozen = false; this.buildQuestMarkers(); });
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
    this.quest?.runner.dispose();
    disposeMarker(this.qMarker); disposeMarker(this.qGoalMarker);
    this.dialog?.remove?.();
    this.labels?.remove();
    this.session.dispose();
    this.hud.destroy();
    this.game.world.setCourse(null);
    this.game.mirrorModel = null;
  }
}
// ライバル・バトルの共通処理（rivalbattle.js）。クラスで定義したもの（battleGap など）は上書きしない
for (const [k, f] of Object.entries(RIVAL_METHODS)) if (!Object.prototype.hasOwnProperty.call(ShutoFreeMode.prototype, k)) ShutoFreeMode.prototype[k] = f;
