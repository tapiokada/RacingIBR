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
import { activeCar, fuelState, addPart, fmtMoney } from '../save.js';
import { TownMode, keyName } from './town.js';
import { Hud } from '../ui/hud.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { pauseMenu, LapTracker, Countdown } from './common.js';
import { openSetup } from '../ui/setup.js';
import { savePracticeSetup, fmtTime, markPracticeC1Visited } from '../save.js';
import { AREAS, areaStart } from '../data/map.js';
import { LAYOUTS, shutoExitSpot } from '../data/map.js';
import { getCoursePath } from '../physics/track.js';
import { CIRCUITS, SHUTO5, SHINKAN, SHINKAN_LANES, shuto5Net, shinkanNet, c1Net, C1_LINK_LEN, lanePose, LanePath } from '../physics/circuit.js';
import { saveGame } from '../save.js';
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
import { YokoFreeMode } from './yokofree.js';

export const LINK_SPEED = 40 / 3.6; // 切り替え後の速度
// C1 のスタート地点（外回り・内回りのスタートラインの 8m 手前）
export function c1StartPose(lane) { return lanePose(getCoursePath(LAYOUTS.find((l) => l.key === lane)).C, -8); }
// 首都高 C1 に一度行ったか（ストーリーはセーブデータ、PRACTICE はブラウザに記録）。行ったあとは街のポーズメニューから C1 へ移動できる
export function c1Visited(st) { return !!st?.visited?.c1; }
// ---- 首都高バトル（ストーリー・C1） ----
export const AUTO_V = 80 / 3.6; // パッシング後の自動走行（並走）の速度
const MAX_HWY_RIVALS = 3; // 同時に流しているライバルの数
const CRUISE = [70, 95]; // ライバルの巡航速度[km/h]
// SP ゲージ（100で満タン）：後ろの車は差に応じて減る（差 GAP_FREE m までは減らない）。壁に当たると減る
export const SP_GAP = { free: 3, base: 0.8, perM: 0.07 }; // [%/s] = base + perM × 差[m]
export const SP_WALL = { base: 3, perV: 0.2, cool: 0.5 }; // 1回 [%] = base + perV × 速度[m/s]（cool 秒に1回まで）
export function spDrain(gap) { return gap > SP_GAP.free ? SP_GAP.base + SP_GAP.perM * gap : 0; }
export function spWall(v) { return SP_WALL.base + SP_WALL.perV * v; }
const v3 = new THREE.Vector3();
const LANE_NAME = {
  c1_outer: '都心環状線 C1 外回り', c1_inner: '都心環状線 C1 内回り',
  U: '5号池袋線 上り（都心方面）', D: '5号池袋線 下り（池袋方面）',
  UO: '竹橋JCT 連絡路（→ C1 外回り）', UI: '竹橋JCT 連絡路（→ C1 内回り）',
  DO: '竹橋JCT 連絡路（C1 外回り →）', DI: '竹橋JCT 連絡路（C1 内回り →）',
  skHO: '浜崎橋JCT 連絡路（C1 外回り → 1号羽田線）', skHI: '浜崎橋JCT 連絡路（C1 内回り → 1号羽田線）',
  skUO: '浜崎橋JCT 連絡路（1号羽田線 → C1 外回り）', skUI: '浜崎橋JCT 連絡路（1号羽田線 → C1 内回り）',
  skEO: '江戸橋JCT 連絡路（6号向島線 → C1 外回り）', skEI: '江戸橋JCT 連絡路（6号向島線 → C1 内回り）',
  skXO: '江戸橋JCT 連絡路（C1 外回り → 6号向島線）', skXI: '江戸橋JCT 連絡路（C1 内回り → 6号向島線）',
  skRING: '大黒PA', skPI1: '大黒PA 入口', skPI2: '大黒PA 入口', skPO1: '大黒PA 出口（湾岸線 東京方面）', skPO2: '大黒PA 出口（湾岸線 横浜方面）',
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
export function paPose() { return lanePose(SHINKAN.RING, SHINKAN.PO2.fromS - 120); }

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
    this.session.onReset = () => this.hud.flash('RESET', 0.8);
    // リセット：今いる車線の進行方向へ向ける（首都高は一方通行。スピンして後ろを向いていても逆走にしない）
    this.session.resetPose = (back = 0) => { const w = this.where(); return w ? lanePose(w.C, w.s + back) : null; };
    this.session.onResetDenied = () => this.hud.flash('', 1.2, 'バトル中のリセットは10km/h以下で使用できます');
    this.labels = el('div', { class: 'labels' });
    g.ui.appendChild(this.labels);
    this.bt = null; this.dialog = null; this.spawnT = 0;
    if (o.battle) this.continueBattle(o.battle); // 竹橋JCTで2台とも 5号へ：バトルの続き
    if (this.area === 'c1') { if (o.story) g.story.visited = { ...(g.story.visited || {}), c1: true }; else markPracticeC1Visited(); }
    if (o.story && this.area === 'c1') for (let i = 0; i < MAX_HWY_RIVALS; i++) this.spawnRival(true);
    this.t = 0;
    this.quest = null; this.qMarker = null; this.qGoalMarker = null;
    if (o.story) this.buildQuestMarkers();
    this.laneName = '';
    const title = this.area === 'c1' ? LANE_NAME[o.lane] : this.area === 'shinkan' ? '首都高 新環状' : '首都高速5号池袋線';
    if (!o.battle) this.hud.flash(title, 2, o.story ? (this.area === 'c1' ? `ライバルの後ろでパッシング（${keyName(g, 'flash')}）してバトルを挑め！` : '') : o.speed ? '' : 'FREE RUN　Escでメニュー');
  }

  mapLines() {
    const L = [CIRCUITS.c1_outer, CIRCUITS.c1_inner, SHUTO5.U, SHUTO5.D, SHUTO5.UO, SHUTO5.UI, SHUTO5.DO, SHUTO5.DI, ...SHINKAN_LANES];
    return L.map((C) => { const pts = [], st = C.n > 5000 ? 10 : 4; for (let i = 0; i < C.n; i += st) pts.push([C.x[i], C.z[i]]); pts.push([C.x[C.n - 1], C.z[C.n - 1]]); if (!C.open) pts.push([C.x[0], C.z[0]]); return pts; });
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

  // ===== ライバル（ストーリー・C1）=====
  // その車線（外回り／内回り）のライバルが、プレイヤーから見えない前後の位置に現れて巡航している
  spawnRival(initial = false) {
    const st = this.game.story, s = this.session, path = this.path, P = this.P.car;
    const present = new Set(s.entries.filter((e) => e.rival).map((e) => e.rival.id));
    const pool = ALL_RIVALS.filter((r) => r.lane === this.opts.lane && r.minWins <= st.wins && !present.has(r.id));
    if (!pool.length) return;
    pool.sort((a, b) => (st.defeated[a.id] || 0) - (st.defeated[b.id] || 0) + (Math.random() - 0.5) * 0.8); // 未撃破を優先
    const r = pool[0];
    const ps = path.project(P.x, P.z, -1).s;
    for (let tries = 0; tries < 20; tries++) {
      const ahead = Math.random() < 0.65;
      const ds = (ahead ? 1 : -1) * (initial ? 220 + Math.random() * 450 : 380 + Math.random() * 300);
      const lat = (Math.random() - 0.5) * 3;
      const lp = lanePose(path.C, ps + ds); // 路面の高さ（立体交差で別の高さの道に置かない）
      const pos = { x: lp.x + Math.cos(lp.h) * lat, z: lp.z - Math.sin(lp.h) * lat, h: lp.h, y: lp.y };
      if (s.entries.some((e) => Math.hypot(e.car.x - pos.x, e.car.z - pos.z) < 40)) continue;
      const cruise = (CRUISE[0] + Math.random() * (CRUISE[1] - CRUISE[0])) / 3.6;
      const e = s.addCar({ carId: r.car, equipped: r.parts, setup: r.setup || null, color: r.color, name: r.name });
      e.car.place(pos.x, pos.z, pos.h, cruise, pos.y);
      e.ai = new RaceAI(e.car, path, r.skill, { margin: r.margin, vmax: cruise });
      e.cruise = cruise; e.rival = r; e.cool = 0;
      e.rating = buildSpec(r.car, r.parts, r.setup || null).rating;
      e.label = el('div', { class: 'rival-tag' }, el('b', {}, r.name), el('span', {}, `${CARS[r.car].name}　戦闘力 ${e.rating}`));
      this.labels.appendChild(e.label);
      return;
    }
  }

  removeRival(e) { e.label?.remove(); this.session.removeCar(e); }

  // コース上の前後の差（+ = b が前）。周回コースなので半周で折り返す
  dsOf(a, b) {
    const L = this.path.length;
    let d = this.path.project(b.x, b.z, -1).s - this.path.project(a.x, a.z, -1).s;
    if (d > L / 2) d -= L; if (d < -L / 2) d += L;
    return d;
  }

  findFlashTarget() {
    const P = this.P.car;
    const [f0, f1] = P.fwd();
    let best = null, bd = 1e9;
    for (const e of this.session.entries) {
      if (!e.rival || e.cool > 0) continue;
      const dx = e.car.x - P.x, dz = e.car.z - P.z, d = Math.hypot(dx, dz);
      if (d > 75 || (dx * f0 + dz * f1) / (d || 1) < 0.8 || Math.abs(e.car.y - P.y) > 4) continue;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  // プレイヤーの車も AI が運転する（パッシング後の並走・バトル後）
  // 5号の連絡路・本線を走る AI（DO/DI の終わりで D へ乗り継ぐ：followLanes）
  laneAI(e, key, skill, opts) {
    e.laneKey = key;
    e.ai = new RaceAI(e.car, new LanePath(SHUTO5[key], this.session.corridor), skill, opts);
    return e.ai;
  }
  followLanes(e) {
    if (!e.ai || !(e.laneKey === 'DO' || e.laneKey === 'DI')) return;
    const s = e.ai.path.project(e.car.x, e.car.z, -1).s;
    if (s > SHUTO5[e.laneKey].length - 15) { const old = e.ai; this.laneAI(e, 'D', old.skill, { margin: old.margin, vmax: old.vmax, mistakes: false }); }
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

  autoOn() {
    if (!this.P.ai && !this.path) { const w = this.where(); this.laneAI(this.P, w && ['DO', 'DI', 'D'].includes(w.lane) ? w.lane : 'D', 0.9, { vmax: AUTO_V, mistakes: false, margin: 1.2, level: 'mid' }); }
    if (!this.P.ai) this.P.ai = new RaceAI(this.P.car, this.path, 0.9, { vmax: AUTO_V, mistakes: false, margin: 1.2, level: 'mid' });
    this.P.ai.vmax = AUTO_V;
    this.session.controlsEnabled = false;
  }
  autoOff() { this.P.ai = null; this.P.laneKey = null; this.session.controlsEnabled = true; this.game.input.pressed.clear(); }

  // パッシング → 双方 80km/h の自動走行 → ウィンドウ
  challenge(e) {
    e.flash = 1.0;
    e.ai.vmax = AUTO_V;
    this.autoOn();
    this.bt = { e, phase: 'auto', t: 1.4 };
    this.hud.flash('', 1.4, `${e.rival.name}にパッシング！`);
  }

  openEncounter() {
    const g = this.game, e = this.bt.e, r = e.rival;
    this.bt.phase = 'dialog';
    const box = panel(null,
      el('div', { class: 'enc-head' }, el('span', { class: 'enc-team' }, r.team), el('span', { class: 'enc-name' }, r.name)),
      el('div', { class: 'enc-car' }, `${CARS[r.car].name}　（${CARS[r.car].ref}）`),
      el('div', { class: 'enc-line' }, `「${r.lines.meet}」`),
      el('div', { class: 'enc-vs' },
        el('div', {}, el('small', {}, 'YOU'), el('b', {}, String(this.P.car.spec.rating))),
        el('div', { class: 'vs' }, 'VS'),
        el('div', {}, el('small', {}, 'RIVAL'), el('b', {}, String(e.rating)))),
      el('div', { class: 'enc-course' }, `${LANE_NAME[this.opts.lane]}　— ゴールなし`, el('br'), el('small', {}, '負けている方のSPゲージが減る（差が大きいほど速く・壁に当たっても減る）。ゼロになった方の負け')),
      el('div', { class: 'hint' }, '竹橋JCTでライバルと別の方向へ分かれたら引き分け'));
    const dlg = el('div', { class: 'screen dialog encounter hwy' }, box);
    const close = () => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); this.dialog = null; };
    const menu = new Menu(g, [
      { label: 'バトルする', sub: 'その場でスタート（カウントダウンのあと操作が戻る）', action: () => { close(); this.startBattle(); } },
      { label: 'やめておく', action: () => { close(); this.cancelBattle(); } },
    ], { onBack: () => { close(); this.cancelBattle(); } });
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
    this.dialog = dlg;
  }

  cancelBattle() {
    const e = this.bt.e;
    e.ai.vmax = e.cruise; e.cool = 20;
    this.bt = null;
    this.autoOff();
  }

  startBattle() {
    const g = this.game, bt = this.bt;
    bt.phase = 'count';
    g.audio.playBgm('battle');
    bt.countdown = new Countdown(g, this.hud, () => {
      bt.phase = 'race'; bt.t = 0;
      bt.spP = 100; bt.spR = 100; bt.wallP = 0; bt.wallR = 0;
      bt.gap = this.dsOf(bt.e.car, this.P.car); // + = プレイヤーが前
      bt.sP = this.path.project(this.P.car.x, this.P.car.z, -1).s; bt.sR = this.path.project(bt.e.car.x, bt.e.car.z, -1).s;
      this.P.impact = 0; bt.e.impact = 0;
      bt.e.ai.vmax = Infinity;
      this.session.resetRule = 'battle';
      this.autoOff();
    });
  }

  // バトル中：差・SP ゲージ・決着
  updateBattle(dt) {
    const bt = this.bt, P = this.P, R = bt.e, path = this.path, L = path ? path.length : 0;
    bt.t += dt;
    if (this.area === 'c1') {
      // 進んだ距離の差（周回の折り返しを考慮して積算）
      const adv = (car, key) => { const s = path.project(car.x, car.z, -1).s; let d = s - bt[key]; if (d > L / 2) d -= L; if (d < -L / 2) d += L; bt[key] = s; return d; };
      bt.gap += adv(P.car, 'sP') - adv(R.car, 'sR');
    } else {
      // 5号：下り方向の通し距離の差
      const a = this.routeS(P.car), b = this.routeS(R.car);
      if (a != null && b != null) bt.gap = a - b;
      // ライバルが先に高速を降りた
      if (b != null && b > SHUTO5.D.length - 30) { this.endBattle('draw', `${R.rival.name}が高速を降りた（引き分け）`); this.removeRival(R); return; }
    }
    const gap = Math.abs(bt.gap), drain = spDrain(gap) * dt;
    if (bt.gap > 0) bt.spR -= drain; else bt.spP -= drain;
    // 壁への接触
    bt.wallP -= dt; bt.wallR -= dt;
    if (P.impact > 2 && bt.wallP <= 0) { bt.spP -= spWall(P.impact); bt.wallP = SP_WALL.cool; this.hud.flash('', 0.6, '壁に接触！ SPダウン'); }
    if (R.impact > 2 && bt.wallR <= 0) { bt.spR -= spWall(R.impact); bt.wallR = SP_WALL.cool; }
    P.impact = 0; R.impact = 0;
    bt.spP = Math.max(0, bt.spP); bt.spR = Math.max(0, bt.spR);
    if (bt.spP <= 0) return this.endBattle('lose');
    if (bt.spR <= 0) return this.endBattle('win');
    // 竹橋JCT：ライバルも分岐するか。別の方向へ分かれたら引き分け（2台とも 5号へ入ったら checkLinks でバトルごと 5号エリアへ）
    if (this.area === 'c1') return this.jctBattle();
    if (bt.spP <= 0) return this.endBattle('lose');
    if (bt.spR <= 0) return this.endBattle('win');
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
      if (R.plan === 'branch' && rd < 25) { this.laneAI(R, fork.lane, R.rival.skill, { margin: R.rival.margin, mistakes: false }); R.branch = true; }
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
    this.laneAI(e, lane, r.skill, { margin: r.margin, mistakes: false });
    e.rival = r; e.cruise = AUTO_V; e.cool = 0; e.branch = true;
    e.rating = buildSpec(r.car, r.parts, r.setup || null).rating;
    e.label = el('div', { class: 'rival-tag' }, el('b', {}, r.name), el('span', {}, `${CARS[r.car].name}　戦闘力 ${e.rating}`));
    this.labels.appendChild(e.label);
    this.bt = { e, phase: 'race', t: b.t, spP: b.spP, spR: b.spR, gap: b.gap, wallP: 0, wallR: 0 };
    this.P.impact = 0; e.impact = 0;
    this.session.resetRule = 'battle';
    g.audio.playBgm('battle');
    this.hud.flash('BATTLE CONTINUE', 2.2, `${r.name}と 5号池袋線へ！　SP・差はそのまま（高速を降りたら引き分け）`);
  }

  endBattle(res, drawMsg = null) {
    const g = this.game, st = g.story, bt = this.bt, e = bt.e, r = e.rival;
    bt.phase = 'result';
    this.session.resetRule = null;
    g.audio.playBgm('town');
    e.cool = 60;
    e.ai.vmax = res === 'win' ? 60 / 3.6 : e.cruise; // 負けたライバルはペースを落として離れていく
    if (res === 'draw') {
      this.hud.flash('DRAW', 2.5, drawMsg || `${r.name}と別の方向へ分かれた（引き分け）`);
      g.audio.beep(800, 0.4, 0.25);
      this.bt = null;
      return;
    }
    const win = res === 'win';
    g.audio.beep(win ? 1320 : 330, 0.5, 0.3);
    this.hud.flash(win ? 'YOU WIN!' : 'YOU LOSE…', 2.2, win ? 'ライバルのSPがゼロになった！' : 'SPがゼロになった…');
    this.autoOn(); // 結果のウィンドウの間は 80km/h で自動走行
    if (win) { st.wins++; st.money += r.reward; st.defeated[r.id] = (st.defeated[r.id] || 0) + 1; } else st.losses++;
    const box = panel(win ? 'BATTLE WIN' : 'BATTLE LOSE',
      el('div', { class: 'enc-head' }, el('span', { class: 'enc-team' }, r.team), el('span', { class: 'enc-name' }, r.name)),
      el('div', { class: 'enc-line' }, `「${win ? r.lines.win : r.lines.lose}」`),
      el('div', { class: 'hint' }, `バトル時間 ${fmtTime(bt.t)}　SP 残り YOU ${bt.spP.toFixed(0)}% / RIVAL ${bt.spR.toFixed(0)}%`));
    const dlg = el('div', { class: 'screen dialog result hwy' }, box);
    const close = (msg) => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); this.dialog = null; this.bt = null; this.autoOff(); if (msg) this.hud.flash(msg, 1.6); };
    let menu;
    if (win) {
      box.appendChild(el('div', { class: 'reward' }, `賞金 ${fmtMoney(r.reward)} 獲得！`));
      box.appendChild(el('div', { class: 'hint' }, '戦利品：ライバルのマシンからパーツを1つ選んで持ち帰れます'));
      const parts = Object.entries(r.parts).filter(([, id]) => id).map(([cat, id]) => ({ cat, p: PART_BY_ID[id] }));
      menu = new Menu(g, parts.map(({ cat, p }) => ({
        label: `${CATEGORY_NAME[cat]}：${p.name}`, sub: `${RANK_STARS(p.rank)}　${p.desc}　（所持 ${st.owned[p.id] || 0}）`,
        action: () => { addPart(st, p.id); close(`${p.name} を手に入れた！`); },
      })), { className: 'scroll' });
    } else menu = new Menu(g, [{ label: '走り続ける', action: () => close('次は負けない…') }]);
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
    this.dialog = dlg;
  }

  updateRivals(dt) {
    const s = this.session, P = this.P.car;
    for (const e of s.entries.filter((x) => x.rival)) {
      e.cool -= dt;
      if (this.bt && this.bt.e === e) continue;
      if (Math.abs(this.dsOf(P, e.car)) > 950 || Math.hypot(e.car.x - P.x, e.car.z - P.z) > 1000) this.removeRival(e);
    }
    this.spawnT -= dt;
    if (this.spawnT <= 0 && s.entries.filter((x) => x.rival).length < MAX_HWY_RIVALS) { this.spawnRival(); this.spawnT = 3; }
  }

  updateLabels() {
    const cam = this.game.rig.camera, P = this.P.car;
    for (const e of this.session.entries) {
      if (!e.label) continue;
      const d = Math.hypot(e.car.x - P.x, e.car.z - P.z);
      v3.set(e.car.x, e.car.y + 2.4, e.car.z).project(cam);
      const vis = d < 140 && v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1 && !(this.bt && this.bt.phase === 'race');
      e.label.style.display = vis ? 'block' : 'none';
      if (vis) {
        e.label.style.left = `${((v3.x + 1) / 2) * window.innerWidth}px`;
        e.label.style.top = `${((1 - v3.y) / 2) * window.innerHeight}px`;
        e.label.style.opacity = String(Math.max(0.3, 1 - d / 140));
        e.label.classList.toggle('near', d < 75 && !(e.cool > 0));
      }
    }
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
      // 大黒PA：周回路で止まったら案内
      this.atPA = w.lane === 'skRING' && Math.abs(car.speed) < PA_STOP_SPEED;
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
      if (this.atPA && g.input.hit('interact')) this.openPA();
      this.hud.prompt.style.display = this.atPA ? 'block' : 'none';
      if (this.atPA) this.hud.prompt.textContent = `大黒PA　${keyName(g, 'interact')}：${story ? `${!this.quest && postedQuests(st, 'shinkan').length ? '★依頼・' : ''}GS（給油・セーブ）・パーツショップ・中古車店` : 'セッティング'}`;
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
    // ---- 首都高バトル（ストーリー・C1）----
    if (story && this.area === 'c1' && !this.leaving) {
      this.updateRivals(dt);
      if (g.input.hit('flash') && !this.bt && !this.dialog) {
        this.P.flash = 0.35;
        const tgt = this.findFlashTarget();
        if (tgt) this.challenge(tgt);
      }
      const bt = this.bt;
      // 自動走行の間はライバルの斜め後ろ（約8m）まで詰めて並走する
      if (bt && bt.phase !== 'race' && bt.phase !== 'result' && this.P.ai) {
        const d = this.dsOf(this.P.car, bt.e.car); // + = ライバルが前
        this.P.ai.vmax = AUTO_V + Math.max(-3, Math.min(5, (d - 8) * 0.25));
      }
      if (bt && bt.phase === 'auto') { bt.t -= dt; if (bt.t <= 0) this.openEncounter(); }
      else if (bt && bt.phase === 'count') bt.countdown.update(dt);
      else if (bt && bt.phase === 'race') this.updateBattle(dt);
    }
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
      this.hud.tl.innerHTML = `<div class="who">${PLAYER.name}　<span>${CARS[this.P.carId].name}</span></div><div>${name}</div><div>所持金 <b>${fmtMoney(st.money)}</b></div><div>戦績 <b>${st.wins}</b>勝 ${st.losses}敗</div>`;
      // バトル中だけ SP ゲージを表示（終わったら消す）
      const tr = this.bt && this.bt.phase === 'race' ? this.gaugeHtml() : '';
      if (this.hud.tr.innerHTML !== tr) this.hud.tr.innerHTML = tr;
    } else this.hud.tl.innerHTML = `<div class="who">${name}</div><div class="hint">FREE RUN（首都高）　R:リセット　Esc:メニュー</div>`;
    this.hud.mapZoom = this.bt ? 500 : 1200; this.hud.mapCenter = { x: this.P.car.x, z: this.P.car.z };
    const st2 = story ? st : null;
    const dots = this.session.entries.filter((e) => e.rival).map((e) => ({ x: e.car.x, z: e.car.z, h: e.car.h, color: st2 && st2.defeated[e.rival.id] ? '#3ddc6a' : '#ff4d6d' }));
    const pois = [];
    if (this.quest) { pois.push({ x: this.quest.goal.x, z: this.quest.goal.z, color: QUEST_TYPES[this.quest.q.type].color, label: 'GOAL' }); this.quest.runner.drawHud(); }
    else if (story && postedQuests(st, 'shinkan').length) { const p = paPose(); pois.push({ x: p.x, z: p.z, color: STAR_COLOR, label: '★依頼' }); }
    if (this.quest) this.hud.mapZoom = 3000;
    this.hud.drawMap([...dots, { x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, color: '#33e1ff' }], pois);
    this.updateLabels();
  }

  gaugeHtml() {
    const bt = this.bt, ahead = bt.gap >= 0;
    const bar = (v, col) => `<div class="spbar"><div class="fill" style="width:${v.toFixed(1)}%;background:${v < 25 ? '#ff3b3b' : col}"></div></div>`;
    return `<div class="pos ${ahead ? 'p1' : 'p2'}">${ahead ? 'LEAD' : 'CHASE'}</div>
      <div class="gap">${ahead ? '+' : '−'}${Math.abs(bt.gap).toFixed(0)} m</div>
      <div class="sp"><span>YOU</span>${bar(bt.spP, '#33e1ff')}<span>${bt.spP.toFixed(0)}</span></div>
      <div class="sp"><span>RIVAL</span>${bar(bt.spR, '#ff4d6d')}<span>${bt.spR.toFixed(0)}</span></div>
      <div class="rival">${bt.e.rival.name}（${CARS[bt.e.rival.car].name}）</div>`;
  }

  pause() {
    const g = this.game;
    this.paused = true;
    const go = (make) => g.transition(() => g.setMode(make()));
    if (this.opts.story) {
      const st = g.story;
      const inRace = this.bt && this.bt.phase === 'race';
      pauseMenu(g, 'PAUSE', [
        { label: '再開', action: () => { this.paused = false; } },
        ...(this.quest ? [{ label: `依頼をあきらめる：${this.quest.q.title}`, sub: '依頼は失敗になります（大黒PAに残ります）', action: () => { this.paused = false; this.abortQuest('あきらめた'); } }] : []),
        ...(inRace ? [{ label: 'リタイア', sub: '敗北扱い', action: () => { this.paused = false; this.endBattle('lose'); } }] : []),
        { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォースの調整とパワー/トルク曲線', action: () => this.openSetting() },
        ...(inRace ? [] : [
          ...(this.area === 'c1' ? [this.opts.lane === 'c1_outer' ? 'c1_inner' : 'c1_outer'] : ['c1_outer', 'c1_inner']).map((lane) => ({
            label: `${LANE_NAME[lane]}へ`, sub: 'スタート地点（江戸橋JCT付近）へ移動', action: () => go(() => new ShutoFreeMode(g, { story: true, area: 'c1', lane, pose: c1StartPose(lane), speed: 0 })),
          })),
          { label: '首都高 新環状 大黒PA へ', sub: 'B湾岸線の大黒PA（GS・パーツショップ・中古車店）へ移動', action: () => go(() => new ShutoFreeMode(g, { story: true, area: 'shinkan', pose: paPose(), speed: 0 })) },
          { label: '北池袋出口から西池袋へ', sub: '首都高を降りて川越街道へ（GSでセーブできます）', action: () => go(() => this.toWest(0)) },
          ...Object.values(AREAS).filter((a) => a.id !== 'west' && !a.hidden && (a.unlockWins || 0) <= st.wins).flatMap((a) => (a.starts || [null]).map((sp) => ({
            label: `エリア切り替え：${a.name}へ${sp ? `（${sp.name.replace(/（.*$/, '')}）` : ''}`, sub: sp ? `${sp.name}から始めます` : `${a.name}エリアの開始地点（GS前）へ移動します`, action: () => go(() => new TownMode(g, { area: a.id, returnPos: areaStart(a.id, sp?.id) })),
          }))),
        ]),
        { label: 'タイトルへ戻る', sub: `未セーブの進行は失われます　（所持金 ${fmtMoney(st.money)}　${st.wins}勝${st.losses}敗）`, action: () => go(() => new TitleMode(g)) },
      ], () => { this.paused = false; });
      return;
    }
    const c1Start = c1StartPose;
    pauseMenu(g, 'PAUSE', [
      { label: '再開', action: () => { this.paused = false; } },
      { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォースの調整とパワー/トルク曲線', action: () => this.openSetting() },
      { label: 'C1 外回りのスタート地点へ', sub: '江戸橋JCT付近', action: () => go(() => new ShutoFreeMode(g, { ...this.carOpts(), area: 'c1', lane: 'c1_outer', pose: c1Start('c1_outer'), speed: 0 })) },
      { label: 'C1 内回りのスタート地点へ', sub: '江戸橋JCT付近', action: () => go(() => new ShutoFreeMode(g, { ...this.carOpts(), area: 'c1', lane: 'c1_inner', pose: c1Start('c1_inner'), speed: 0 })) },
      { label: '5号池袋線 北池袋入口へ', sub: '上り（都心方面）の入口', action: () => go(() => new ShutoFreeMode(g, { ...this.carOpts(), area: 'shuto5', pose: lanePose(SHUTO5.U, 12), speed: LINK_SPEED })) },
      { label: '新環状 浜崎橋JCT から（1号羽田線 下り）', sub: '1号羽田線・K1横羽線を横浜方面へ', action: () => go(() => new ShutoFreeMode(g, { ...this.carOpts(), area: 'shinkan', pose: lanePose(SHINKAN.CW, 20), speed: LINK_SPEED })) },
      { label: '新環状 江戸橋JCT から（6号・9号 湾岸方面）', sub: '9号深川線・B湾岸線を横浜方面へ', action: () => go(() => new ShutoFreeMode(g, { ...this.carOpts(), area: 'shinkan', pose: lanePose(SHINKAN.CCW, 20), speed: LINK_SPEED })) },
      { label: '新環状 大黒PA へ', sub: 'B湾岸線の大黒PA', action: () => go(() => new ShutoFreeMode(g, { ...this.carOpts(), area: 'shinkan', pose: paPose(), speed: 0 })) },
      { label: '西池袋タウンへ', sub: '北池袋出口から川越街道へ', action: () => go(() => this.toWest(0)) },
      { label: 'PRACTICEメニューへ', action: () => go(() => new TitleMode(g, 'practice')) },
    ], () => { this.paused = false; });
  }

  // 大黒PA：ストーリーは GS（給油・セーブ）・パーツショップ・中古車店、PRACTICE はセッティング
  openPA() {
    const g = this.game, s = this.session, story = this.opts.story;
    s.controlsEnabled = false; s.frozen = true;
    this.hud.prompt.style.display = 'none';
    const box = panel('大黒PA', el('div', { class: 'hint' }, '首都高 B湾岸線　大黒パーキングエリア'));
    const dlg = el('div', { class: 'screen dialog' }, box);
    const close = (msg) => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); this.dialog = null; s.controlsEnabled = true; s.frozen = false; if (msg) this.hud.flash(msg, 1.6); };
    const car = this.P.car;
    // 首都高どうしの切り替え：暗転している間も車は走り続けるので、位置と速度は切り替える瞬間のものを使う（後ろへ戻ったり減速したりしない）
    const pose = () => ({ x: car.x, z: car.z, h: car.h, y: car.y }), keep = () => Math.max(LINK_SPEED, car.speed);
    // ショップを閉じたら（装着・乗り換えを反映して）PA で作り直す
    const shop = (tab) => { menu.destroy(); dlg.remove(); openShop(g, g.story, 'daikoku', () => g.setMode(new ShutoFreeMode(g, { story: true, area: 'shinkan', pose, speed: 0 })), { tab }); };
    const items = story ? [
      {
        label: 'GS：セーブする', sub: '大黒PA からつづきを始められます', action: () => {
          g.story.pos = { ...pose, area: 'shinkan' };
          g.story.area = 'shinkan';
          const ok = saveGame(g.story);
          g.story.area = 'west'; // 首都高の上（セーブ後）の扱いは今まで通り
          close(ok ? 'セーブしました' : 'セーブに失敗しました');
        },
      },
      ...TownMode.prototype.refuelItems.call(this, close),
      ...(this.quest ? [] : postedQuests(g.story, 'shinkan').map((q) => ({
        label: `★ 依頼：${q.title}`, sub: `依頼主 ${q.client.name}（${q.client.desc}）`,
        action: () => { menu.destroy(); dlg.remove(); this.openQuest(q); },
      }))),
      { label: 'パーツショップ', sub: 'パーツの購入・売却・交換', action: () => shop('buy') },
      { label: '中古車店', sub: '大黒PA の中古車コーナー（在庫は各ショップと別）', action: () => shop('car') },
      { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォースの調整とパワー/トルク曲線', action: () => { close(); this.openSetting(); } },
      { label: 'PA を出る', action: () => close() },
    ] : [
      { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォースの調整とパワー/トルク曲線', action: () => { close(); this.openSetting(); } },
      { label: 'PA を出る', action: () => close() },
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
    const p = paPose();
    this.qMarker = questMarker(`★ 依頼あり（PAで止まって ${keyName(g, 'interact')}）`, STAR_COLOR, p.y ?? 0, 6);
    this.qMarker.position.set(p.x, 0, p.z);
    g.world.scene.add(this.qMarker);
  }

  openQuest(q) {
    const g = this.game, s = this.session;
    s.controlsEnabled = false; s.frozen = true;
    const w = this.where();
    const dist = airportDist(w && w.lane === 'skRING' ? w.s : SHINKAN.PO2.fromS - 120);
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
