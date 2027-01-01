// 南横浜・尼崎の「街」の共通処理（ストーリーと PRACTICE）。yokofree.js・amafree.js から使う。
//   CITY_BATTLE … バトルコースを流すライバル・パッシングしてスタンディングスタートのバトル（クラスに混ぜる。applyCityBattle）
//   CityLife    … 店（GS・パーツショップ）・依頼・名所めぐり・関西遠征の場面。モードの enter / update / pause / exit から呼ぶ
// モード（host）に要るもの：game・opts・session・P・hud・paused・leaving・dialog・bt・remake(opts)（同じ街を作り直す）
import * as THREE from 'three';
import { el, Menu, panel } from '../ui/ui.js';
import { rivalInfo } from '../data/rivalmeta.js';
import { CARS } from '../data/cars.js';
import { titleText } from '../data/titles.js';
import { LAYOUTS } from '../data/map.js';
import { getCoursePath } from '../physics/track.js';
import { RaceAI } from '../ai.js';
import { activeCar, saveGame, autoSave, loadSlot, SAVE_SLOTS, winsText, fmtMoney, fmtTime } from '../save.js';
import { openShop } from '../ui/shop.js';
import { BattleMode, snapGapOf } from './battle.js';
import { RIVAL_METHODS } from './rivalbattle.js';
import { TownMode, keyName } from './town.js';
import { cruiseReady, cruisePath, toCruise } from './cityCruise.js';
import { citySpot, cityRoute } from './cityRoute.js';
import { CITY_POIS, SIGHTS, SIGHT_COLOR, SIGHT_PRIZE, sightName, sightAnchor } from '../data/cityPoi.js';
import { seenSights, sightAt, markSight, sightPrize, syncSights } from './citySights.js';
import { QUEST_TYPES, QUEST_START_R, QUEST_GOAL_R, STAR_COLOR, questTick, postedQuests, questLimit, questMarker, disposeMarker, pulseMarker, questTalk, QuestRunner, showQuestResult } from './quest.js';
import { QUEST_RIVALS } from '../data/quests.js';
import { storyNotices } from './story.js';
import { goalInfo, pauseMenu } from './common.js';
import { kansaiGoal, kansaiState } from '../data/kansai.js';
import { kansaiNotice, openKansaiRace, playScene, KANSAI_COLOR } from './kansai.js';
import { rivalHint, hintBox } from '../data/hints.js';
import { PART_BY_ID } from '../data/parts.js';
import { cityHas } from '../data/cityFeatures.js';
import { cityGraph as navGraph } from '../ui/cityNav.js';
import { courseWidth, wideNames } from '../data/courseWidth.js';
import { chaseGapOf, bonusPrize, TIGHT_BONUS } from '../data/rivalmeta.js';
import { CITY_SCENES, nextCityGoal, takeCityGoal, cityProgress } from '../data/cityGoals.js';

// 止まる枠：判定（QUEST_GOAL_R）と同じ大きさの面。中に入ると緑になる（CityLife.drawHud）
function stopPad(group, y) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(QUEST_GOAL_R, 40), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = y + 0.06; group.add(m); return m;
}

export const CITY_NAME = { yokohama: '南横浜', amagasaki: '尼崎' };
const POI_R = 8; // 店・依頼主の目印の判定[m]（ほかの街と同じ）
const POI_COLOR = { gs: '#2ee6a8', shop: '#b388ff' };
export const CITY_LEGEND = [[POI_COLOR.gs, 'GS'], [POI_COLOR.shop, 'SHOP'], [STAR_COLOR, '★ 依頼主'], [SIGHT_COLOR, '？ まだの名所']]; // 地図の凡例に足す分（ストーリー）
const LAYOUT_PRE = { yokohama: 'yk', amagasaki: 'ama' };

// 公道バトルに使うコース（順走・逆走）
export const cityTracks = (area) => LAYOUTS.filter((l) => l.area === area && (area === 'amagasaki' || l.course.ykBattle)).map((L) => ({ L, path: getCoursePath(L) }));

// ===== ライバル（ストーリー）=====
export const CITY_BATTLE = {
  get cruiseRange() { return [45, 65]; }, // 街なので首都高より遅く流している
  get autoV() { return 50 / 3.6; },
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
  },
  rivalFilter(r) { return r.area === this.cityArea; },
  // r.course のあるライバル（本牧の辻本アキラなど）は、そのコースを流しているときだけ
  rivalOnTrack(r, track) { if (!r.course) return true; const T = this.tracks.find((x) => x.path === track); return !!T && T.L.base === `${LAYOUT_PRE[this.cityArea]}_${r.course}`; },
  // 出す所は共通（rivalbattle.js）。流す線は、街の縁石・中央分離帯に当たらない左車線の線（cityCruise.js）。線の計算は毎フレーム少しずつ進め、できてから出す
  spawnRival(initial = false) {
    const track = this.rivalTrack(), corr = this.game.world.corridor;
    if (!track) return;
    if (!initial && !cruiseReady(track, corr, 0)) { this.cruiseJob = track; return; } // 続きは cruiseWork が毎フレーム進める（ここは 3 秒に1回しか呼ばれない）
    RIVAL_METHODS.spawnRival.call(this, initial);
  },
  // 流す線の計算の続き（1フレーム 4ms まで）。できたら、すぐに出す
  cruiseWork() { if (this.cruiseJob && cruiseReady(this.cruiseJob, this.game.world.corridor, 4)) { this.cruiseJob = null; this.spawnT = 0; } },
  cruiseAI(e, track, r, cruise) {
    const p = cruisePath(track, this.game.world.corridor), i = track.project(e.car.x, e.car.z, -1).i, ai = toCruise(new RaceAI(e.car, p, r.skill, { margin: r.margin, vmax: cruise }), p);
    e.car.place(p.lx[i], p.lz[i], Math.atan2(p.tx[i], p.tz[i]), Math.min(cruise, ai.profile[i]), p.y?.[i] ?? null); // 流す線の上から
    return ai;
  },

  // パッシング：池袋と同じく、その場で止まって会話 → スタンディングスタートのレース（首都高の SP バトルの代わり）
  challenge(e) {
    e.flash = 1.0;
    e.ai.paused = true;
    this.session.controlsEnabled = false;
    this.bt = { e, phase: 'auto', t: 0.7 }; // 0.7秒後に openEncounter（rivalbattle.js の updateRivalBattle）
  },

  openEncounter() {
    const g = this.game, e = this.bt.e, r = e.rival;
    this.bt.phase = 'dialog';
    const T = this.tracks.find((x) => x.path === e.track), layout = T.L;
    const tight = cityHas(this.cityArea, 'tight') && courseWidth(T.path).tight, wide = tight ? wideNames(this.cityArea, T.path) : [];
    const box = panel(null,
      el('div', { class: 'enc-head' }, el('span', { class: 'enc-team' }, r.team), el('span', { class: 'enc-name' }, r.name)),
      el('div', { class: 'enc-car' }, `${CARS[r.car].name}　（${CARS[r.car].ref}）`),
      el('div', { class: 'hint' }, rivalInfo(this.game.story, r)), // 強さの★と賞金（B6）
      hintBox(el, rivalHint(this.game.story, r, activeCar(this.game.story), { layoutKey: layout.key }), true), // 3連敗中の相手の手がかり（M7）
      el('div', { class: 'enc-line' }, `「${r.lines.meet}」`),
      el('div', { class: 'enc-vs' },
        el('div', {}, el('small', {}, 'YOU'), el('b', {}, String(this.P.car.spec.rating)), this.game.story?.titles ? el('small', { class: 'enc-title' }, `『${titleText(this.game.story)}』`) : null),
        el('div', { class: 'vs' }, 'VS'),
        el('div', {}, el('small', {}, 'RIVAL'), el('b', {}, String(e.rating)))),
      el('div', { class: 'enc-course' }, `COURSE：${layout.name}　${layout.course.laps}周`, el('br'), el('small', {}, layout.course.desc)),
      el('div', { class: 'hint' }, `先にゴールするか、${snapGapOf(T.path)}m以上引き離せば勝利（スタンディングスタート）`),
      tight ? el('div', { class: 'hint tight-note' }, `道が狭く、抜きにくいコースです。${wide.length ? `追い抜ける広い所：${wide.map((w) => `${w.name}（約${Math.round(w.len / 10) * 10}m）`).join('・')}` : ''}`) : null);
    const dlg = el('div', { class: 'screen dialog encounter' }, box);
    const close = () => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); this.dialog = null; };
    const menu = new Menu(g, [
      ...(tight ? [{ label: '追走勝負（おすすめ）', sub: `相手が先に出る。ゴールまで離されず、${chaseGapOf(layout)}m 以内にいれば勝ち（抜いても勝ち）。賞金 ${fmtMoney(bonusPrize(this.game.story, r, TIGHT_BONUS))}（+${Math.round((TIGHT_BONUS - 1) * 100)}%）`, action: () => { close(); this.startRace(e, layout, null, { chase: true, bonus: TIGHT_BONUS }); } }] : []),
      { label: tight ? '先着勝負' : 'バトル開始', sub: tight ? `先にゴールで勝ち。自分は最初の角の内側から出るので、出だしで前に出れば守りやすい。賞金 ${fmtMoney(bonusPrize(this.game.story, r))}` : `${layout.name}のスタート地点へ移動`, action: () => { close(); this.startRace(e, layout); } },
      { label: 'やめておく', action: () => { close(); this.cancelBattle(); } },
    ], { onBack: () => { close(); this.cancelBattle(); } });
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
    this.dialog = dlg;
  },

  cancelBattle() {
    const e = this.bt.e;
    e.ai.paused = false; e.cool = 20;
    this.bt = null;
    this.session.controlsEnabled = true;
  },

  // レース（BattleMode）へ。終わったら同じ街のストーリーへ、レースが終わった場所から
  startRace(e, layout, quest = null, extra = {}) {
    const g = this.game, c = this.P.car;
    this.leaving = true;
    const back = (pos, message) => this.remake({ story: true, pose: pos, speed: 0, message });
    g.transition(() => g.setMode(new BattleMode(g, { rival: e.rival, layout, ...extra, ...(quest ? { quest } : {}), returnPos: { x: c.x, z: c.z, h: c.h, y: c.y, area: this.cityArea }, backMode: back })));
  },
};
// クラスに混ぜる：街のバトル → 公道バトルの共通処理。クラスで定義したものは上書きしない（getter もそのまま写す）
export function applyCityBattle(Mode) {
  if (Mode.cityReady) return;
  Mode.cityReady = true;
  for (const src of [CITY_BATTLE, RIVAL_METHODS]) for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(src)))
    if (!Object.prototype.hasOwnProperty.call(Mode.prototype, k)) Object.defineProperty(Mode.prototype, k, d);
}

// ===== 街の暮らし（店・依頼・名所・関西遠征）=====
export class CityLife {
  constructor(host, area) { this.h = host; this.area = area; this.name = CITY_NAME[area]; this.story = !!host.opts.story; }
  get st() { return this.h.game.story; }

  enter() {
    const g = this.h.game, st = this.st;
    this.pois = CITY_POIS[this.area].map((p) => ({ ...p, ...citySpot(this.area, p), name: p.name }));
    if (this.h.city) { this.h.city.jobs = () => this.jobs(); this.h.city.maskPlace = (p) => this.maskPlace(p); }
    if (this.h.city) this.h.city.pois = () => this.pois.map((p) => ({ label: p.name, sub: p.type === 'shop' ? 'パーツ・中古車' : '給油・セーブ', x: p.x, z: p.z })); // 行き先ナビ（ui/cityGuide.js）の「GS・ショップ」
    this.markers = this.pois.map((p) => this.addMarker(p.short, POI_COLOR[p.type], p, 4));
    this.sights = SIGHTS[this.area].map((s) => ({ ...s, name: sightName(this.area, s), ...citySpot(this.area, sightAnchor(this.area, s)) }));
    this.qMarkers = []; this.cool = 0.5; this.h.quest = null; this.h.poiCool = 0;
    this.h.buildQuestMarkers = () => this.buildQuests(); // storyNotices・本編の会話のあとに呼ばれる
    if (!this.story) return;
    // 街にいる間のセーブ・オートセーブはこの街（つづきはこの街から）。街を出るとき west に戻す（exit）
    st.area = this.area;
    autoSave(st);
    syncSights(st);
    this.buildQuests();
    this.notices();
  }

  // 知らせ：名所の賞金 → 街の締めの目標 → 関西遠征の場面 → 初めての案内 → 手がかり・部の切り替わり・スポンサーなど（街と同じ）
  notices() {
    if (!this.story || this.h.dialog || this.h.quest || this.h.bt || this.h.leaving) return;
    if (this.prizeDialog()) return;
    const next = () => { this.buildQuests(); this.notices(); };
    if (this.goalNotice(next) || (this.area === 'amagasaki' && kansaiNotice(this.h.game, this.h, this.area, next)) || this.firstHelp(next)) return;
    storyNotices(this.h.game, this.h);
  }

  // 締めの目標（横浜最速の2人・尼崎の8人・街の依頼の全達成）：短い場面と褒美
  goalNotice(next) {
    const st = this.st, h = this.h, g = h.game, G = nextCityGoal(st, this.area);
    if (!G) return false;
    const prize = [`賞金 ${fmtMoney(G.money)}`, ...(G.part ? [`限定パーツ「${PART_BY_ID[G.part].name}」（ガレージで装着）`] : [])];
    const take = () => { if (takeCityGoal(st, G)) autoSave(st); g.audio.beep(1320, 0.4, 0.2); };
    if (G.scene) playScene(g, h, CITY_SCENES[G.scene], prize, () => { take(); h.hud.flash(CITY_SCENES[G.scene].title, 3, prize.join('　')); next(); });
    else {
      take();
      this.dialogMenu(G.title, [G.text], (close) => [{ label: 'OK', action: () => { close(); next(); } }]);
      h.dialog.querySelector('.menu')?.before(el('div', { class: 'reward' }, prize.join('　')));
    }
    return true;
  }
  // 初めてこの街に来たとき：できること3つ（1回だけ）
  firstHelp(next) {
    const st = this.st, g = this.h.game;
    if (st.cityHelp?.[this.area]) return false;
    (st.cityHelp ||= {})[this.area] = 1;
    this.dialogMenu(`${this.name}でできること`, [
      `1．地図の紫の線（バトルコース）を走ると、ライバルが現れます。後ろにつけて ${keyName(g, 'flash')}（パッシング）で、バトルを申し込めます`,
      `2．★は依頼主です。光の輪の中で止まって ${keyName(g, 'interact')} で話を聞けます`,
      `3．行き先は、ポーズ（${g.input?.padActive?.() ? 'Start' : 'Esc'}）の「行き先を選ぶ」から。給油とセーブは GS（緑の印）で`,
    ], (close) => [{ label: 'わかった', action: () => { close(); next(); } }]);
    return true;
  }

  addMarker(text, color, p, r) {
    const m = questMarker(text, color, p.y || 0, r);
    m.position.set(p.x, 0, p.z);
    this.h.game.world.scene.add(m);
    return m;
  }

  buildQuests() {
    for (const m of this.qMarkers) disposeMarker(m.group);
    this.qMarkers = [];
    disposeMarker(this.kMarker?.group); this.kMarker = null;
    if (!this.story || this.h.quest) return;
    for (const q of postedQuests(this.st, this.area)) { const p = citySpot(this.area, q.start); this.qMarkers.push({ q, x: p.x, z: p.z, group: this.addMarker(`★ ${q.client.name}`, STAR_COLOR, p, 4) }); }
    if (this.area === 'amagasaki' && kansaiState(this.st).step === 3) { const p = citySpot(this.area, { x: 237, z: 840 }); this.kMarker = { x: p.x, z: p.z, group: this.addMarker('SAKABE 招待レース 受付', KANSAI_COLOR, p, 4) }; }
  }

  // 車を止めて画面を出す・戻す
  hold() { const s = this.h.session; s.controlsEnabled = false; s.frozen = true; this.h.hud.prompt.style.display = 'none'; }
  release(msg) { const h = this.h; h.game.input.pressed.clear(); h.dialog = null; h.session.controlsEnabled = true; h.session.frozen = false; this.cool = 1; if (msg) h.hud.flash(msg, 1.6); }
  pose() { const c = this.h.P.car; return { x: c.x, z: c.z, h: c.h, y: c.y }; }

  // 毎フレーム。モードの session.update のあとに呼ぶ
  update(dt) {
    const h = this.h, g = h.game, car = h.P.car, inp = g.input;
    this.t = (this.t || 0) + dt; this.cool -= dt;
    if (this.prizeT > 0 && (this.prizeT -= dt) <= 0) this.notices();
    for (const m of [...this.markers, ...this.qMarkers.map((x) => x.group), this.kMarker?.group, this.goalMarker]) pulseMarker(m, this.t);
    if (this.story) h.cruiseWork();
    if (h.leaving || h.dialog) return;
    this.checkSight();
    if (h.quest) {
      const warn = h.entryNear ? '首都高に入ると、この依頼は中止になります' : ''; // 南横浜の新山下入口（yokofree.js の checkEntry）
      h.hud.prompt.textContent = warn; h.hud.prompt.style.display = warn ? 'block' : 'none';
      const res = h.quest.runner.update(dt);
      if (res) this.endQuest(res);
      return;
    }
    if (this.story && !h.bt) {
      const nq = questTick(this.st, dt, this.area);
      if (nq) { h.hud.flash('新しい依頼！', 2.6, `${this.name}：${nq.title}　— 依頼主 ${nq.client.name}`); g.audio.beep(1180, 0.12, 0.12); this.buildQuests(); }
    }
    const near = (list, r) => list.find((m) => Math.hypot(m.x - car.x, m.z - car.z) < r) || null;
    const slow = Math.abs(car.vu) < 4, key = keyName(g, 'interact');
    let text = '', act = null;
    if (!h.bt) {
      const K = this.kMarker && near([this.kMarker], QUEST_START_R), Q = near(this.qMarkers, QUEST_START_R), p = near(this.pois, POI_R);
      if (K) { text = slow ? `${key}：招待レースの受付をする` : 'SAKABE 招待レース 受付　— 停車してください'; act = () => this.openRace(); }
      else if (Q) { text = slow ? `${key}：依頼を聞く（${Q.q.client.name}「${Q.q.title}」）` : `依頼主 ${Q.q.client.name}　— 停車してください`; act = () => this.openQuest(Q.q); }
      else if (p && !this.story) { text = p.type === 'shop' ? (slow ? `${key}：${p.name}（セッティング）` : `${p.name}　— 停車してください`) : `${p.name}　— 給油・セーブはストーリーで使えます`; act = p.type === 'shop' ? () => h.openSetting() : null; }
      else if (p) { text = slow ? `${key}：${p.name}に入る（${p.type === 'shop' ? 'パーツ・中古車' : '給油・セーブ'}）` : `${p.name}　— 停車してください`; act = () => (p.type === 'shop' ? this.openShopMenu(p) : this.openGS(p)); }
    }
    if (!text && this.story && !h.bt) { // パッシングが届く相手（申し込みは rivalbattle.js の updateRivalBattle）
      const e = h.findFlashTarget();
      if (e) text = `${keyName(g, 'flash')}：${e.rival.name}にバトルを申し込む`;
    }
    h.hud.prompt.textContent = text;
    h.hud.prompt.style.display = text ? 'block' : 'none';
    if (act && slow && this.cool <= 0 && inp.hit('interact')) act();
  }

  // ---- 店 ----
  dialogMenu(title, hint, items) {
    const h = this.h, g = h.game;
    this.hold();
    const box = panel(title, ...hint.map((x) => el('div', { class: 'hint' }, x))), dlg = el('div', { class: 'screen dialog' }, box);
    const shut = () => { menu.destroy(); dlg.remove(); };
    const close = (msg) => { shut(); this.release(msg); };
    const menu = new Menu(g, items(close, shut), { onBack: () => close() });
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
    h.dialog = dlg;
  }

  openGS(p) {
    const st = this.st, save = (n) => { st.pos = { ...this.pose(), area: this.area }; st.area = this.area; return saveGame(st, n); }, cur = st.slot || 1;
    this.dialogMenu('GS — 給油・セーブ', [p.name, `つづきは、${this.name}のこの GS から始まります`], (close) => [
      { label: `セーブする（スロット ${cur}）`, sub: '今の進行を、いま遊んでいる枠に保存', action: () => close(save(cur) ? `スロット ${cur} にセーブしました` : 'セーブに失敗しました') },
      ...SAVE_SLOTS.filter((n) => n !== cur).map((n) => { const old = loadSlot(n); return {
        label: `スロット ${n} にセーブ`, sub: old ? `上書き：${fmtMoney(old.money)}　${winsText(old)}　${new Date(old.savedAt).toLocaleString('ja-JP')}　（以後この枠で遊ぶ）` : '空き（以後この枠で遊ぶ）',
        action: () => close(save(n) ? `スロット ${n} にセーブしました` : 'セーブに失敗しました') }; }),
      ...TownMode.prototype.refuelItems.call(this.h, close),
      { label: 'やめる', action: () => close() },
    ]);
  }

  openShopMenu(p) {
    const h = this.h, g = h.game;
    this.dialogMenu(p.name, [`${this.name}のパーツショップ・中古車店`], (close, shut) => {
      const go = (tab) => { const p0 = this.pose(); shut(); openShop(g, this.st, this.area, () => g.setMode(h.remake({ story: true, pose: p0, speed: 0, message: p.name })), { tab }); }; // 閉じたら（装着・乗り換えを反映して）この場所で作り直す
      return [
        { label: 'パーツショップ', sub: 'パーツの購入・売却・交換', action: () => go('buy') },
        { label: '中古車コーナー', sub: `${this.name}の中古車（在庫は各ショップと別）`, action: () => go('car') },
        { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECUの調整', action: () => { close(); h.openSetting(); } },
        { label: 'やめる', action: () => close() },
      ];
    });
  }

  // ---- 依頼 ----
  // 走る道のり：始点 → （名所案内は途中の場所）→ 目的地
  route(q) {
    let from = q.start, dist = 0, last = null;
    for (const s of q.stops || [q.goal]) { const r = cityRoute(this.area, from, s); if (!r) return null; dist += Math.max(r.dist, this.navDist(from, s)); last = r; from = s; }
    return { dist, last };
  }
  // ナビが案内する道のり（いま向いている方向は問わない）。一方の道が細い・中央分離帯があるなどで、最短の道より長いことがある
  navDist(a, b) { if (!cityHas(this.area, 'navLimit')) return 0; const p = citySpot(this.area, a), g = citySpot(this.area, b), R = navGraph(this.area).route({ x: p.x, z: p.z, y: p.y }, g); return R ? R.len : 0; }
  openQuest(q) {
    const h = this.h, g = h.game;
    this.hold();
    let info, limit = 0;
    if (q.type === 'battle') {
      const r = QUEST_RIVALS[q.rival], L = LAYOUTS.find((l) => l.key === q.layout);
      info = [`対戦相手：${r.name}（${CARS[r.car].name}）`, `コース：${L.name}`, `報酬：勝利で ${fmtMoney(q.reward)}`];
    } else {
      const R = this.route(q);
      limit = questLimit(R.dist, q);
      info = [q.stops ? `まわる場所：${q.stops.map((s) => s.label).join(' → ')}（約${(R.dist / 1000).toFixed(1)}km）` : `目的地：${q.goal.label}（約${(R.dist / 1000).toFixed(1)}km）`, `制限時間：${fmtTime(limit)}`, `報酬：${fmtMoney(q.reward)}〜`];
      if (q.start.fixed) info.push('引き受けると、店の前に、目的地のほうを向いて車を置いて始まります');
      if (q.type === 'delivery') info.push('壁に当たると荷物が傷みます');
      if (q.type === 'taxi') info.push('早く着くほどチップが増えます（接触で減額）');
      if (q.type === 'tour') info.push('急ハンドル・急ブレーキ・接触で、お客様のごきげんが下がります');
      info.push(QUEST_TYPES[q.type].stop ? `${q.stops ? 'それぞれの場所' : '目的地'}の光の輪の中で停車` : '目的地の光の輪を通り過ぎれば完了');
    }
    h.dialog = questTalk(g, q, info, () => { this.release(); this.startQuest(q, limit); }, () => this.release());
  }

  startQuest(q, limit) {
    const h = this.h, g = h.game;
    if (q.type === 'battle') { h.startRace({ rival: { ...QUEST_RIVALS[q.rival], reward: q.reward } }, LAYOUTS.find((l) => l.key === q.layout), q); return; }
    if (q.start.fixed) this.placeAtStart(q);
    const stops = q.stops || [q.goal], rq = { ...q, goal: { ...stops[0] } }; // rq：画面に出す今の目的地
    let k = 0, from = q.start;
    const setGoal = () => {
      const s = stops[k], p = citySpot(this.area, s), r = cityRoute(this.area, from, s), n = r?.pts.length || 0;
      // 着く向きの左車線に置く
      if (n > 1) { const a = r.pts[Math.max(0, n - 4)], b = r.pts[n - 1]; if ((b.x - a.x) * Math.sin(p.h) + (b.z - a.z) * Math.cos(p.h) < 0) Object.assign(p, citySpot(this.area, { ...s, flip: !s.flip })); }
      disposeMarker(this.goalMarker); this.goalPad = null;
      this.goalMarker = this.addMarker(s.label, QUEST_TYPES[q.type].color, p, QUEST_GOAL_R - 1); // 輪の大きさ＝止まる枠（quest.js の判定と同じ）
      if (QUEST_TYPES[q.type].stop) this.goalPad = stopPad(this.goalMarker, p.y || 0);
      rq.goal = { ...s, x: p.x, z: p.z, label: stops.length > 1 ? `${s.label}（${k + 1}/${stops.length}）` : s.label };
      from = s;
      h.city?.nav.setTarget({ x: p.x, z: p.z, label: s.label, hold: QUEST_TYPES[q.type].stop ? QUEST_GOAL_R : 1 }); // 行き先ナビ：道順と次の曲がり角（hold：依頼が終わるまで案内を消さない）
      return rq.goal;
    };
    setGoal();
    const opts = { entry: h.P, hud: h.hud, goal: rq.goal, limit };
    const runner = new QuestRunner(g, rq, opts);
    if (q.stops) opts.passGoal = () => {
      if (!(runner.goalDist() < QUEST_GOAL_R && h.P.car.speed < 1.5)) return false;
      runner.chat(null, stops[k].line); g.audio.beep(1180, 0.12, 0.12);
      if (++k >= stops.length) return true;
      runner.o.goal = h.quest.goal = setGoal(); runner.saidNear = false;
      h.hud.flash('', 2, `次は「${stops[k].label}」`);
      return false;
    };
    h.quest = { q: rq, src: q, runner, goal: rq.goal };
    this.buildQuests();
    h.hud.flash(QUEST_TYPES[q.type].name, 1.8, q.title);
  }

  // 引き受けたら、決まった場所・向きに車を置いて始める（受けた時の向きで道のりが変わり、制限時間が厳しくなる依頼。data/quests.js の start.fixed）
  placeAtStart(q) {
    const s = this.h.session, keep = s.resetPose, on = s.onReset;
    s.resetPose = () => citySpot(this.area, q.start); s.onReset = null; // リセットと同じ置き方（止まった状態・1速・ほかの車とは少しの間ぶつからない）
    s.resetPlayer();
    s.resetPose = keep; s.onReset = on;
  }

  // 途中でやめる。戻り値：やめた依頼の名前（無ければ ''）
  abortQuest(reason) { const r = this.h.quest?.runner, t = this.h.quest?.src.title || ''; if (r) this.endQuest({ ok: false, reason, time: r.t, remain: 0, gauge: r.gauge, hits: r.hits }); return t; }

  endQuest(res) {
    const h = this.h, Q = h.quest;
    h.quest = null;
    Q.runner.dispose(); h.city?.nav.clear();
    disposeMarker(this.goalMarker); this.goalMarker = this.goalPad = null;
    h.hud.tc.innerHTML = ''; h.hud.tr.innerHTML = '';
    if (h.leaving) return; // 街を出るとき：移った先で「依頼を中止しました」と出す（yokofree.js の checkEntry）
    this.hold();
    h.dialog = showQuestResult(h.game, Q.src, res, () => { this.release(); this.buildQuests(); this.notices(); });
  }

  // ---- 名所めぐり ----
  checkSight() {
    const h = this.h, c = h.P.car;
    if (h.bt) return;
    const s = sightAt(this.sights, c, seenSights());
    if (!s) return;
    const r = markSight(this.area, s.id, this.story ? this.st : null);
    h.hud.flash(`名所 ${r.n}/${r.total}`, 4, `${s.name}　— ${s.text}`);
    h.game.audio.beep(1320, 0.1, 0.12);
    if (this.story && r.n === r.total && !h.quest) this.prizeT = 4.5;
  }
  // 全部見つけた：賞金（街ごとに1回）。PRACTICE で見つけた分も数える
  prizeDialog() {
    const st = this.st, n = sightPrize(st, this.area);
    if (!n) return false;
    const h = this.h, g = h.game;
    st.money += n; autoSave(st); // 受け取った直後に閉じても、失わない・2回もらえないように
    this.dialogMenu(`${this.name}の名所を全部めぐった！`, [this.sights.map((s) => s.name).join('・'), '街の観光マップに載せたいと、地元の商店会から謝礼が届いた。'], (close) => [{ label: 'OK', action: () => { close(); this.notices(); } }]);
    h.dialog.querySelector('.menu')?.before(el('div', { class: 'reward' }, `賞金 ${fmtMoney(n)}`));
    g.audio.beep(1320, 0.4, 0.2);
    return true;
  }

  // ポーズの「名所めぐり」：まだの所は？と、いまいる所からの方角・距離・ヒント
  sightItem(reopen) {
    const h = this.h, g = h.game, seen = seenSights(), n = this.sights.filter((s) => seen[s.id]).length, N = this.sights.length;
    const dirOf = (s) => { const c = h.P.car, dx = s.x - c.x, dz = s.z - c.z, d = Math.hypot(dx, dz); return `${['北', '北東', '東', '南東', '南', '南西', '西', '北西'][((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8]}へ約${d >= 1000 ? `${(d / 1000).toFixed(1)}km` : `${Math.max(50, Math.round(d / 50) * 50)}m`}`; };
    return {
      label: `名所めぐり（${n}/${N}）`, sub: n < N ? `名所の前を時速60km以下で通ると記録。全部まわると賞金${fmtMoney(SIGHT_PRIZE[this.area])}` : '全部めぐりました',
      action: () => {
        h.paused = true;
        const back = () => reopen(`名所めぐり（${n}/${N}）`);
        pauseMenu(g, `名所めぐり — ${this.name}（${n}/${N}）`, [
          ...this.sights.map((s) => (seen[s.id] ? { label: `✔ ${s.name}`, sub: s.text, action: back } : { label: '？？？', sub: `${s.hint}　（ここから${dirOf(s)}）`, action: back })),
          { label: '戻る', action: back },
        ], back);
      },
    };
  }

  // ---- 関西遠征の招待レース ----
  openRace() {
    this.hold();
    this.h.dialog = true;
    openKansaiRace(this.h.game, { pos: { ...this.pose(), area: this.area }, back: (o) => this.h.remake({ story: true, speed: 0, ...o }), onCancel: () => this.release() });
  }
  // 行き先ナビ：依頼主と招待レースの受付
  jobs() {
    if (!this.story || this.h.quest) return [];
    return [...(this.kMarker ? [{ label: 'SAKABE 招待レースの受付', sub: '関西遠征', x: this.kMarker.x, z: this.kMarker.z }] : []), ...this.qMarkers.map((m) => ({ label: `★ ${m.q.client.name}`, sub: `依頼「${m.q.title}」　報酬 ${fmtMoney(m.q.reward)}〜`, x: m.x, z: m.z }))];
  }
  // 名所めぐりでまだ見つけていない所は、行き先の一覧でも名前を伏せる
  maskPlace(p) { const s = this.sights.find((x) => x.name === p.label); return s && !seenSights()[s.id] ? { ...p, label: '？？？', sub: s.hint, hidden: true } : p; }
  raceItem() { return this.area === 'amagasaki' && this.story && kansaiState(this.st).step === 3 ? [{ label: 'SAKABE CIRCUIT 招待レース', sub: '関西遠征：8台・決勝2周・参加費なし。相手はあなたの車に合わせて絞られる。コテツより前でゴールすれば契約', action: () => { this.h.paused = false; this.openRace(); } }] : []; }
  questItem() { return this.h.quest ? [{ label: '依頼をあきらめる', sub: '失敗扱い（依頼は残ります）', action: () => { this.h.paused = false; this.abortQuest('途中であきらめた'); } }] : []; }

  // ---- 画面 ----
  // 今の目標：依頼 → 本編 → 部の目標。関西遠征の途中は、その下に寄り道の1行
  goal() { return goalInfo(this.st, { area: this.area, quest: this.h.quest, entries: this.h.session.entries }); }
  sideGoal() {
    if (this.h.quest) return '';
    const t = kansaiGoal(this.st, this.area), P = cityProgress(this.st, this.area), seen = seenSights(), S = [this.sights.filter((s) => seen[s.id]).length, this.sights.length];
    const cell = (n, [a, b]) => `${n} <b>${a}/${b}</b>`;
    return `${t ? `<div class="hud-goal">寄り道：${t}</div>` : ''}<div class="city-prog">${cell(`${this.area === 'yokohama' ? '横浜' : '尼崎'}のライバル`, P.rival)}　${cell('依頼', P.quest)}　${cell('名所', S)}</div>`;
  }
  // ミニマップの点
  mapPois() {
    const h = this.h, seen = seenSights(), c = h.P.car;
    const out = this.pois.map((p) => ({ x: p.x, z: p.z, color: POI_COLOR[p.type], label: p.type === 'shop' ? 'SHOP' : 'GS', city: 1 }));
    for (const s of this.sights) if (!seen[s.id] && Math.hypot(s.x - c.x, s.z - c.z) < 400) out.push({ x: s.x, z: s.z, color: SIGHT_COLOR, label: '？', city: 1 });
    if (h.quest) { if (!h.city?.nav.active) out.push({ x: h.quest.goal.x, z: h.quest.goal.z, color: QUEST_TYPES[h.quest.src.type].color, label: 'GOAL' }); } // ナビの案内中は、ナビが目的地の印を出す
    else for (const m of this.qMarkers) out.push({ x: m.x, z: m.z, color: STAR_COLOR, label: '★依頼', city: 2 });
    if (this.kMarker && !h.quest) out.push({ x: this.kMarker.x, z: this.kMarker.z, color: KANSAI_COLOR, label: '招待レース', city: 3 });
    return out;
  }
  drawHud() { const Q = this.h.quest; if (!Q) return; Q.runner.drawHud(); if (this.goalMarker && this.goalPad) { const on = Q.runner.goalDist() < QUEST_GOAL_R; this.goalPad.material.color.set(on ? '#3ddc6a' : QUEST_TYPES[Q.src.type].color); this.goalPad.material.opacity = on ? 0.42 : 0.2; } }

  exit() {
    const h = this.h;
    h.quest?.runner.dispose(); h.quest = null;
    for (const m of [...this.markers, ...this.qMarkers.map((x) => x.group), this.kMarker?.group, this.goalMarker]) disposeMarker(m);
    this.markers = []; this.qMarkers = []; this.kMarker = null; this.goalMarker = null;
    if (this.story && this.st?.area === this.area) this.st.area = 'west'; // 街の外（首都高・レースなど）の扱いは今まで通り
  }
}
