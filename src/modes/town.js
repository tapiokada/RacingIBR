// Story：街を流す（エンカウントバトル）
import { padLabel } from '../input.js';
import { rivalInfo, rematchReward, rivalStars } from '../data/rivalmeta.js';
import { rivalHint, hintBox } from '../data/hints.js';
import { nringAreaItem } from './nringfree.js';
import { keysOf, openKeyList } from '../ui/guide.js';
import * as THREE from 'three';
import { DriveSession } from '../session.js';
import { Hud, MAP_COLORS, rivalMapColor } from '../ui/hud.js';
import { el, Menu, panel } from '../ui/ui.js';
import { NODES, AREAS, LAYOUTS, COURSES, TOUGE_LAYOUTS, HARUNA_UNLOCK_WINS, SHUTO_UNLOCK_WINS, CIRCUIT_LAYOUTS, STORY_CIRCUIT_LAYOUTS, STORY_RACE_LAYOUTS, raceShortName, trackdayFee, townRoadBetween, laneOffset, areaStart, arriveSpot } from '../data/map.js';
import { TrackDayMode, SESSION_TIME } from './trackday.js';
import { raceEntryItems } from './raceweekend.js';
import { pauseMenu, subMenuItem, groupedPause, goalInfo, goalHtml, goalPoi } from './common.js';
import { ALL_RIVALS } from '../data/rivals.js';
import { CARS, PLAYER } from '../data/cars.js';
import { CruiseAI } from '../ai.js';
import { townGraph, getCoursePath } from '../physics/track.js';
import { buildSpec } from '../physics/spec.js';
import { PART_BY_ID, partFits } from '../data/parts.js';
import { saveGame, autoSave, loadSlot, SAVE_SLOTS, activeCar, fmtMoney, fmtTime, recordHtml, recordText, winsText } from '../save.js';
import { fuelState } from '../save.js';
import { tireChangeItems } from './tires.js';
import { FUEL_PRICE } from '../data/cars.js';
import { openShop } from '../ui/shop.js';
import { openSetup } from '../ui/setup.js';
import { GarageMode } from './garage.js';
import { openLicenseCenter } from './license.js';
import { openRanking } from '../ui/ranking.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { BattleMode, snapGapOf, followGapOf } from './battle.js';
import { TitleMode } from './title.js';
import { ShutoFreeMode, lanePose, LINK_SPEED, c1StartPose, c1Visited, paPose } from './shutofree.js';
import { YokoFreeMode, YOKO_STORY_SPOT } from './yokofree.js';
import { amaAreaItem } from './amafree.js';
import { SHUTO5 } from '../physics/circuit.js';
import { QUEST_RIVALS } from '../data/quests.js';
import { EQ_COLOR, EQ_START_R, currentEQ, eqSpot, eqObj, openEQ, eqMenuItems, storyNotices } from './story.js';
import { teamMenuItem } from './teamui.js';
import { titleMenuItem } from './titleui.js';
import { titleText, checkTitles, newTitleText } from '../data/titles.js';
import { scheduleMenuItem } from './scheduleui.js';
import { seasonOn } from '../data/schedule.js';
import { raceCarOpen, RACE_CAR_NAME } from '../data/racecar.js';
import { areaOpen, areaLockText, shutoOpen, rivalOpen, rivalWins, zeroAppears, storyPart, partLabel, clueCount, CLUE_NEED, rumorRival, CLUES, zeroDefeated, PARTS as STORY_PARTS } from '../data/storyparts.js';
// 手がかりの依頼（第一部。まだ達成していないもの）：マップの★に黄色の輪（B7）
const clueQuestOf = (st, q) => !zeroDefeated(st) && CLUES.some((c) => c.quest === q.id) && !st.quests?.done?.[q.id];
import { QUEST_TYPES, QUEST_START_R, STAR_COLOR, questTick, postedQuests, townRoute, questLimit, questStartSpot, questGoalSpot, questMarker, disposeMarker, pulseMarker, questTalk, QuestRunner, showQuestResult, questListItems } from './quest.js';

export function coursePath(layout) {
  return getCoursePath(layout);
}

const MAX_RIVALS = 4;
const v3 = new THREE.Vector3();

// 初回チュートリアル（NEW GAME から。以前のセーブには無い）：[やること, キーの説明]
const TUT = [
  ['アクセルで走り出す（40km/h まで）', () => `アクセル <b>${keysOf('throttle')}</b>　ハンドル <b>${keysOf('left')}</b>・<b>${keysOf('right')}</b>`],
  ['ブレーキで止まる', () => `ブレーキ <b>${keysOf('brake')}</b>（止まってから押し続けるとバック。バックのキーは <b>${keysOf('reverse')}</b>）`],
  ['交差点を曲がる', () => `減速してからハンドル <b>${keysOf('left')}</b>・<b>${keysOf('right')}</b>。左下のマップで道を確かめよう`],
  ['パッシングをしてみる', () => `パッシング <b>${keysOf('flash')}</b>：走り屋（マップの青い印）の後ろで押すとバトルを申し込める`],
  ['GS に入ってセーブする', () => `マップの GS の印へ。前で止まって <b>${keysOf('interact')}</b>`],
];
// チュートリアルの続き（M2）：案内付きの最初のバトル → 戦利品のパーツを付ける → ガレージで戦闘力の変化を見る。
// NEW GAME と、操作の練習の途中のセーブだけ（st.tut.ext）。操作の練習を終えた以前のセーブ（step 5・ext なし）には出さない
const TUT_EXT = [
  ['★1 の走り屋にバトルを挑んで勝つ', (t) => `${t.target ? `<b>${t.target}</b>（${t.dist}m 先）` : '★1 の走り屋（マップの赤い印）'}の後ろで パッシング <b>${keysOf('flash')}</b> →「バトル開始」。先にゴールするか、引き離せば勝ち。勝つと相手の車からパーツを1つもらえる${t.lost ? `<br>負けても何度でも挑める（ブレーキは早めに、立ち上がりで全開）` : ''}`],
  ['戦利品のパーツを付ける', (t) => `マップの <b>SHOP</b>（紫の印）で止まって <b>${keysOf('interact')}</b> →「パーツ交換」で <b>${t.part || '戦利品'}</b> を選ぶ${t.gain != null ? `（戦闘力 ${t.gain >= 0 ? '+' : ''}${t.gain} の見込み）` : ''}`],
  ['ガレージで戦闘力の変化を見る', (t) => `Esc（ポーズ）→「車・チーム」→「ガレージ」。車の欄の <b>戦闘力</b> が <b>${t.r0 ?? '?'} → ${t.r1 ?? '?'}</b> になっている`],
];
const TUT_ALL = [...TUT, ...TUT_EXT];
const tutLen = (st) => (st?.tut?.ext ? TUT_ALL.length : TUT.length);
const tutActive = (st) => !!st?.tut && st.tut.step < tutLen(st);
const tutWins = (st) => (st.wins || 0) + (st.rematchWins || 0);
const ratingOfCar = (c) => buildSpec(c.carId, c.equipped, c.setup || null).rating;
// ガレージを開いた（チュートリアルの最後の段階。ポーズの「ガレージ」から呼ぶ）
const tutSawGarage = (st) => { if (tutActive(st) && st.tut.step === TUT.length + 2) st.tut.garage = true; };

export class TownMode {
  constructor(game, opts = {}) { this.game = game; this.opts = opts; }

  enter() {
    const g = this.game;
    const st = g.story;
    g.audio.playBgm('town');
    // エリア：引数 → 戻り位置 → セーブデータの順に決める
    const area = (this.area = this.opts.area || this.opts.returnPos?.area || st.area || 'west');
    st.area = area;
    autoSave(st); // 街に戻るたび（決着のあと・エリアの移動のあと）オートセーブ
    g.setArea(area);
    g.world.setCourse(null);
    for (const gm of g.world.gateMarkers || []) if (gm.gate.freeOnly) gm.group.visible = shutoOpen(st); // 首都高入口の看板（ストーリーでは解放後だけ）
    this.graph = townGraph(area);
    this.session = new DriveSession(g, { corridor: g.world.corridor });
    const mine = activeCar(st);
    const p = this.session.addCar({ carId: mine.carId, equipped: mine.equipped, setup: mine.setup || null, color: mine.color, isPlayer: true, name: PLAYER.name, fuel: fuelState(mine) });
    const saved = st.pos && (st.pos.area || 'west') === area ? st.pos : null;
    const pos = this.opts.returnPos || saved || areaStart(area);
    p.car.place(pos.x, pos.z, pos.h, this.opts.speed || 0);
    p.color = '#33e1ff';
    g.mirrorModel = p.model;
    g.rig.mode = this.opts.view || 'chase';
    g.rig.reset();
    this.hud = new Hud(g.ui);
    this.hud.setMapCourse(null, area);
    // マップの凡例（B4）
    this.hud.setLegend([[MAP_COLORS.self, '自車'], [MAP_COLORS.fresh, '未対戦'], [MAP_COLORS.defeated, '倒した'], [MAP_COLORS.lost, '負けた'], ['#ffd54a', '手がかり（噂の相手・依頼）', 'ring'], ['#2ee6a8', 'GS', 'sq'], ['#b388ff', 'SHOP', 'sq'], [STAR_COLOR, '依頼', 'sq'], [EQ_COLOR, '本編', 'sq'], ['#ff8c1a', '目標', 'ring']], keysOf('mapZoom', g.settings));
    if (st.tut && st.tut.step < TUT.length) st.tut.ext = true; // 操作の練習の途中なら続き（M2）も出す
    if (tutActive(st)) { this.tutBox = el('div', { class: 'tut-box' }); this.hud.left.appendChild(this.tutBox); this.tutT = 0; this.tutDrawn = -1; }
    this.labels = el('div', { class: 'labels' });
    g.ui.appendChild(this.labels);
    this.dialog = null;
    this.paused = false;
    this.spawnT = 0;
    this.encounter = null;
    this.poiCool = 0;
    for (let i = 0; i < MAX_RIVALS; i++) this.spawnRival(true);
    this.quest = null; this.qMarkers = []; this.qGoalMarker = null; this.eqMarker = null;
    this.buildQuestMarkers();
    this.hud.flash(this.opts.message || AREAS[area].name, 2.2, this.opts.message ? '' : 'ライバルの後ろでパッシング（' + keyName(g, 'flash') + '）してバトルを挑め！');
    // 本編の走行のあと：続きの本文を再生
    if (this.opts.eqScene && eqObj(st, currentEQ(st))) openEQ(g, this);
    else if (this.opts.license) this.openLicense(this.opts.license);
    else storyNotices(g, this); // 手がかり・新しい部（以前のセーブは、ここで達成済みの関門・手がかりを数え直す）
    this.eqNoticeT = 3; // 本編の次の話が別のエリアで待っているときの知らせ（依頼と違い、別エリアでも気づける）
  }

  availableRivals() {
    const st = this.game.story;
    // 不知火ゼロは勝利数ではなく手がかり（第一部）で現れる。ほかはエリアごとの撃破数で（rivalOpen。第5段階 #35）
    return ALL_RIVALS.filter((r) => r.area === this.area && (r.id === 'zero' ? zeroAppears(st) : rivalOpen(st, r)));
  }

  spawnRival(initial = false) {
    const s = this.session;
    const present = new Set(s.entries.filter((e) => e.rival).map((e) => e.rival.id));
    const pool = this.availableRivals().filter((r) => !present.has(r.id));
    if (!pool.length) return;
    // 噂の相手（手がかりを持つ。B7）→ 未撃破の順に優先
    const st0 = this.game.story, def = st0.defeated;
    const tutBattle = tutActive(st0) && st0.tut.step === TUT.length; // チュートリアルのバトル（M2）：★1 の相手を先に出す
    const key = (r) => (rumorRival(st0, r.id) ? -3 : 0) + (def[r.id] || 0) + (tutBattle && rivalStars(r) <= 1 ? -5 : 0);
    pool.sort((a, b) => key(a) - key(b) + (Math.random() - 0.5) * 0.8);
    if (!def.zero) { const z = pool.findIndex((x) => x.id === 'zero'); if (z > 0) pool.unshift(...pool.splice(z, 1)); } // 手がかりがそろったら、ゼロを真っ先に出す
    const r = pool[0];
    const pc = s.player.car;
    // 出現位置：プレイヤーから離れた道路上
    const edges = [];
    for (const [a, list] of Object.entries(this.graph)) for (const e of list) if ((this.graph[e.to] || []).length > 1) edges.push([a, e.to]); // 行き止まりへ向かう辺には出さない
    for (let tries = 0; tries < 40; tries++) {
      const [a, b] = edges[Math.floor(Math.random() * edges.length)];
      const A = NODES[a], B = NODES[b];
      const t = 0.3 + Math.random() * 0.4;
      const x = A.x + (B.x - A.x) * t, z = A.z + (B.z - A.z) * t;
      const d = Math.hypot(x - pc.x, z - pc.z);
      if (d < (initial ? 110 : 170) || d > 650) continue;
      if (s.entries.some((e) => Math.hypot(e.car.x - x, e.car.z - z) < 30)) continue;
      const len = Math.hypot(B.x - A.x, B.z - A.z);
      const fx = (B.x - A.x) / len, fz = (B.z - A.z) / len;
      const e = s.addCar({ carId: r.car, equipped: r.parts, setup: r.setup || null, color: r.color, name: r.name });
      const lo = laneOffset(townRoadBetween(a, b));
      e.car.place(x + fz * lo, z - fx * lo, Math.atan2(fx, fz), 9);
      e.ai = new CruiseAI(e.car, this.graph, a, b, 11 + Math.random() * 5, this.game.world.corridor);
      e.rival = r;
      e.rating = buildSpec(r.car, r.parts, r.setup || null).rating;
      // 峠の端まで来たら（プレイヤーから見えない所で）入れ替える
      e.ai.onDeadEnd = () => { if (Math.hypot(e.car.x - pc.x, e.car.z - pc.z) > 90 && !this.encounter) { this.removeRival(e); return true; } return false; };
      e.mapColor = '#ff4d6d';
      const rumor = rumorRival(this.game.story, r.id);
      e.label = el('div', { class: 'rival-tag' + (rumor ? ' rumor' : '') }, el('b', {}, rumor ? el('span', { class: 'rumor-badge' }, '噂') : null, r.name), el('span', {}, `${CARS[r.car].name}　戦闘力 ${e.rating}`));
      this.labels.appendChild(e.label);
      return;
    }
  }

  // 手がかりがそろった：西池袋なら、いちばん遠いライバルを入れ替えてゼロを出す
  zeroAppear() {
    if (this.area !== 'west' || this.session.entries.some((e) => e.rival?.id === 'zero')) return;
    const P = this.session.player.car;
    const far = this.session.entries.filter((e) => e.rival && e !== this.encounter?.e).sort((a, b) => Math.hypot(b.car.x - P.x, b.car.z - P.z) - Math.hypot(a.car.x - P.x, a.car.z - P.z))[0];
    if (far) this.removeRival(far);
    this.spawnRival();
  }

  removeRival(e) {
    e.label?.remove();
    this.session.removeCar(e);
  }

  update(dt) {
    const g = this.game;
    const s = this.session;
    const st = g.story;
    const inp = g.input;
    if (this.paused) return;
    st.playtime += dt;
    { const c = activeCar(st); c.km = (c.km || 0) + (s.player ? s.player.car.speed * dt / 1000 : 0); } // 走行距離計
    // 称号（第6段階）：所持金・プレイ時間・走行距離・依頼などで取れる称号を 2秒ごとに確かめる（バトル・レースの分は logTeamEvent で）
    if ((this.titleT = (this.titleT || 0) - dt) <= 0) { this.titleT = 2; const got = checkTitles(st); if (got.length) { this.hud.flash('', 3, newTitleText(got.map((d) => d.name))); g.audio.beep(1568, 0.12, 0.12); } }
    if (inp.hitCode('Escape') && !this.dialog) { this.pause(); return; }
    s.update(dt);
    const P = s.player;
    if (inp.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (inp.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, P.model, P.car);
    s.updateAudio(P);

    // ライバル管理（遠すぎたら入替）
    this.spawnT -= dt;
    for (const e of s.entries.filter((x) => x.rival)) {
      const d = Math.hypot(e.car.x - P.car.x, e.car.z - P.car.z);
      if (d > 750 && !this.encounter) this.removeRival(e);
    }
    if (this.spawnT <= 0 && s.entries.filter((x) => x.rival).length < MAX_RIVALS) { this.spawnRival(); this.spawnT = 4; }

    // パッシング
    if (inp.hit('flash') && !this.encounter && !this.dialog && !this.quest) {
      P.flash = 0.35;
      const tgt = this.findFlashTarget();
      if (tgt) {
        this.encounter = { e: tgt, t: 0.7 };
      }
    }
    if (this.encounter && !this.dialog) {
      this.encounter.t -= dt;
      if (this.encounter.t <= 0) this.openEncounter(this.encounter.e);
    }

    // エリア出口（境界の看板の先まで走ると暗転して移動）
    if (!this.dialog && !this.leaving) {
      for (const gm of g.world.gateMarkers) {
        if (Math.hypot(gm.x - P.car.x, gm.z - P.car.z) >= 9) continue;
        if (this.quest) { this.abortQuest('エリアを出た'); break; } // 依頼中はエリアの外へ出られない（依頼失敗）
        if (gm.gate.to === 'shuto5') {
          // 首都高 北池袋入口：解放後は自動で5号上りへ（40km/hで走っている状態から）
          if (shutoOpen(st)) this.enterShuto();
          else if (!this.shutoMsgT || this.shutoMsgT < this.game.story.playtime) { this.hud.flash('', 2, `首都高は${areaLockText('shinkan')}`); this.shutoMsgT = st.playtime + 4; }
          break;
        }
        this.changeArea(gm.gate.to, arriveSpot(gm.gate)); break;
      }
    }

    // 施設
    this.poiCool -= dt;
    let near = null;
    for (const m of g.world.poiMarkers) {
      if (Math.hypot(m.x - P.car.x, m.z - P.car.z) < 8) near = m;
    }
    if (this.quest) near = null; // 依頼中は施設に入らない
    // 依頼主（★）：止まって Enter で話を聞く
    let qNear = null;
    if (!this.quest && !this.dialog && !this.leaving) for (const m of this.qMarkers) if (Math.hypot(m.x - P.car.x, m.z - P.car.z) < QUEST_START_R) qNear = m;
    // 本編（オレンジのマーカー）：止まって Enter
    const eqNear = !this.quest && !this.dialog && !this.leaving && this.eqMarker && Math.hypot(this.eqMarker.x - P.car.x, this.eqMarker.z - P.car.z) < EQ_START_R ? this.eqMarker : null;
    if (eqNear) { qNear = null; near = null; }
    if (qNear) near = null;
    if (eqNear) {
      const slow = Math.abs(P.car.vu) < 4;
      this.hud.prompt.textContent = slow ? `${keyName(g, 'interact')}：本編を始める（${eqNear.eq.id}「${eqNear.eq.title}」）` : `本編 ${eqNear.eq.id}「${eqNear.eq.title}」　— 停車してください`;
      this.hud.prompt.style.display = 'block';
      if (slow && inp.hit('interact')) openEQ(g, this);
    } else if (qNear) {
      const slow = Math.abs(P.car.vu) < 4;
      this.hud.prompt.textContent = slow ? `${keyName(g, 'interact')}：依頼を聞く（${qNear.q.client.name}「${qNear.q.title}」）` : `依頼主 ${qNear.q.client.name}　— 停車してください`;
      this.hud.prompt.style.display = 'block';
      if (slow && inp.hit('interact')) this.openQuest(qNear.q);
    } else if (near && !this.dialog) {
      const slow = Math.abs(P.car.vu) < 4;
      this.hud.prompt.textContent = slow ? `${keyName(g, 'interact')}：${near.poi.type === 'shop' ? 'チューニングショップに入る' : 'GSに入る（給油・セーブ）'}` : `${near.poi.name}　— 停車してください`;
      this.hud.prompt.style.display = 'block';
      if (slow && inp.hit('interact') && this.poiCool <= 0) {
        if (near.poi.type === 'shop') this.openShop();
        else this.openSave(near);
      }
    } else if (!this.dialog) this.hud.prompt.style.display = 'none';

    // 依頼：新しい依頼の到着・走行中の判定
    if (!this.dialog) {
      const nq = questTick(st, dt, this.area);
      if (nq) {
        this.hud.flash('新しい依頼！', 2.6, `${AREAS[nq.area].name}${nq.area === 'shinkan' ? '（大黒PA）' : ''}：${nq.title}　— 依頼主 ${nq.client.name}`);
        g.audio.beep(1180, 0.12, 0.12);
        if (nq.area === this.area) this.buildQuestMarkers();
      }
    }
    if (this.quest && !this.dialog) {
      const res = this.quest.runner.update(dt);
      if (res) this.endQuest(res);
    }
    for (const m of this.qMarkers) pulseMarker(m.group, st.playtime);
    pulseMarker(this.eqMarker?.group, st.playtime);
    if (this.eqNoticeT > 0 && (this.eqNoticeT -= dt) <= 0 && !this.dialog) {
      const eq = currentEQ(st);
      if (eq && eq.spot.area !== this.area && !eq.spot.anywhere) this.hud.flash(`本編 ${eq.id}「${eq.title}」`, 3.5, `${AREAS[eq.spot.area].name}「${eq.spot.name}」へ（ポーズメニューのエリア切り替え）`);
    }
    pulseMarker(this.qGoalMarker, st.playtime);

    // HUD
    this.hud.update(dt);
    this.hud.drawTach(P.car);
    if (this.tutBox) this.tutTick(dt, P.car);
    this.goal = goalInfo(st, this.goalCtx());
    this.hud.tl.innerHTML = `<div class="who">${PLAYER.name}　<span>${CARS[P.carId].name}</span></div><div class="who-title">『${titleText(st)}』</div><div>エリア <b>${AREAS[this.area].name}</b></div><div>所持金 <b>${fmtMoney(st.money)}</b></div><div>${recordHtml(st)}</div>${goalHtml(this.goal, P.car)}`;
    // マップ：自車＝赤、ライバル＝まだ戦っていない青・倒した濃い緑・倒しておらず負けたことがあるオレンジ（hud.js の rivalMapColor）
    const cars = s.entries.map((e) => ({ x: e.car.x, z: e.car.z, h: e.car.h, self: e.isPlayer, color: e.rival ? rivalMapColor(st, e.rival.id) : MAP_COLORS.fresh, rumor: !!e.rival && rumorRival(st, e.rival.id) })); // rumor：手がかりを持つ相手（B7。マップに黄色の輪）
    const pois = g.world.poiMarkers.map((m) => ({ x: m.x, z: m.z, color: m.poi.type === 'shop' ? '#b388ff' : '#2ee6a8', label: m.poi.type === 'shop' ? 'SHOP' : 'GS' }));
    // 依頼：★＝依頼主の場所、依頼中は目的地
    if (this.quest) pois.push({ x: this.quest.goal.x, z: this.quest.goal.z, color: QUEST_TYPES[this.quest.q.type].color, label: 'GOAL' });
    else for (const m of this.qMarkers) { const clue = clueQuestOf(st, m.q); pois.push({ x: m.x, z: m.z, color: STAR_COLOR, label: clue ? '★手がかり' : '★依頼', ring: clue }); } // 手がかりの依頼は黄色の輪（B7）
    if (this.eqMarker && !this.quest) pois.push({ x: this.eqMarker.x, z: this.eqMarker.z, color: EQ_COLOR, label: '本編' });
    if (this.quest) this.quest.runner.drawHud();
    this.hud.drawMap(cars, [...pois, ...goalPoi(this.goal, P.car)]);
    this.updateLabels();
  }

  // 今の目標（B4）：依頼の目的地 → 本編のマーカー → 本編の場所（別エリア）→ 部の目標。方向（自車から見た矢印）と距離（common.js の goalInfo）
  goalCtx() { return { area: this.area, quest: this.quest, eqMarker: this.eqMarker, entries: this.session.entries }; }

  findFlashTarget() {
    const P = this.session.player.car;
    const [f0, f1] = P.fwd();
    let best = null, bd = 1e9;
    for (const e of this.session.entries) {
      if (!e.rival) continue;
      const dx = e.car.x - P.x, dz = e.car.z - P.z;
      const d = Math.hypot(dx, dz);
      if (d > 75) continue;
      const cos = (dx * f0 + dz * f1) / (d || 1);
      if (cos < 0.8) continue;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  updateLabels() {
    const g = this.game;
    const cam = g.rig.camera;
    const P = this.session.player.car;
    for (const e of this.session.entries) {
      if (!e.label) continue;
      const d = Math.hypot(e.car.x - P.x, e.car.z - P.z);
      v3.set(e.car.x, 2.4, e.car.z).project(cam);
      const vis = d < 140 && v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1;
      e.label.style.display = vis ? 'block' : 'none';
      if (vis) {
        e.label.style.left = `${((v3.x + 1) / 2) * window.innerWidth}px`;
        e.label.style.top = `${((1 - v3.y) / 2) * window.innerHeight}px`;
        e.label.style.opacity = String(Math.max(0.3, 1 - d / 140));
        e.label.classList.toggle('near', d < 75);
      }
    }
  }

  // 峠：いる区間と向き（下り/上り）でセクターを決める
  pickTougeLayout(car, full = false) {
    const L0 = TOUGE_LAYOUTS[0];
    const path = coursePath(L0); // 下り向き
    const pr = path.project(car.x, car.z, -1);
    const [f0, f1] = car.fwd();
    const down = f0 * path.tx[pr.i] + f1 * path.tz[pr.i] >= 0;
    const dir = down ? 'd' : 'u';
    if (full) return TOUGE_LAYOUTS.find((l) => l.key === `haruna_full_${dir}`);
    // 進行方向の先にある区間（区間の終わり近くなら次の区間）
    const split = [coursePath(TOUGE_LAYOUTS.find((l) => l.key === 'haruna_s1_d')).finishS, coursePath(TOUGE_LAYOUTS.find((l) => l.key === 'haruna_s2_d')).finishS];
    const ahead = pr.s + (down ? 150 : -150);
    let sec = ahead < split[0] ? 1 : ahead < split[1] ? 2 : 3;
    return TOUGE_LAYOUTS.find((l) => l.key === `haruna_s${sec}_${dir}`);
  }

  // パッシング位置に最も近いコース（向きで順走/逆走）
  pickLayout(car) {
    if (AREAS[this.area].touge) return this.pickTougeLayout(car);
    let best = null;
    for (const c of COURSES) {
      if (c.area !== this.area) continue;
      const L = LAYOUTS.find((l) => l.key === `${c.id}_f`);
      const path = coursePath(L);
      const pr = path.project(car.x, car.z, -1);
      const d = pr.dist;
      if (!best || d < best.d) {
        const [f0, f1] = car.fwd();
        const dot = f0 * path.tx[pr.i] + f1 * path.tz[pr.i];
        best = { d, course: c, reverse: dot < 0 };
      }
    }
    return LAYOUTS.find((l) => l.key === `${best.course.id}_${best.reverse ? 'r' : 'f'}`);
  }

  openEncounter(e) {
    const g = this.game;
    const s = this.session;
    e.flash = 1.0;
    e.ai.paused = true;
    s.controlsEnabled = false;
    const r = e.rival;
    const layout = this.pickLayout(s.player.car);
    const mySpec = s.player.car.spec;
    const box = panel(null,
      el('div', { class: 'enc-head' }, el('span', { class: 'enc-team' }, r.team), el('span', { class: 'enc-name' }, r.name)),
      el('div', { class: 'enc-car' }, `${CARS[r.car].name}　（${CARS[r.car].ref}）`),
      el('div', { class: 'hint' }, rivalInfo(this.game.story, r)), // 強さの★と賞金（B6）
      hintBox(el, rivalHint(this.game.story, r, activeCar(this.game.story), { layoutKey: layout.key }), true), // 3連敗中の相手の手がかり（M7。参考タイムはこのバトルのコース）
      rumorRival(this.game.story, r.id) ? el('div', { class: 'enc-rumor' }, el('span', { class: 'rumor-badge' }, '噂'), '不知火ゼロの手がかりを知っているらしい。勝てば話を聞ける') : null,
      el('div', { class: 'enc-line' }, `「${r.lines.meet}」`),
      el('div', { class: 'enc-vs' },
        el('div', {}, el('small', {}, 'YOU'), el('b', {}, String(mySpec.rating)), el('small', { class: 'enc-title' }, `『${titleText(this.game.story)}』`)),
        el('div', { class: 'vs' }, 'VS'),
        el('div', {}, el('small', {}, 'RIVAL'), el('b', {}, String(e.rating)))),
      el('div', { class: 'enc-course' }, layout.course.touge ? `COURSE：${layout.name}　${(coursePath(layout).raceLen / 1000).toFixed(2)}km` : `COURSE：${layout.name}　${layout.course.laps}周`, el('br'), el('small', {}, layout.course.desc)),
      el('div', { class: 'hint' }, `先にゴールするか、${snapGapOf(coursePath(layout))}m以上引き離せば勝利`));
    const full = layout.course.touge ? this.pickTougeLayout(s.player.car, true) : null;
    const dlg = el('div', { class: 'screen dialog encounter' }, box);
    const close = () => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); this.dialog = null; this.encounter = null; s.controlsEnabled = true; e.ai.paused = false; this.poiCool = 0.5; };
    const menu = new Menu(g, [
      { label: 'バトル開始', sub: layout.course.touge ? `${layout.name}（スタート地点へ移動）` : '', action: () => { close(); this.startBattle(e, layout); } },
      // 2本勝負は峠・街のコースの両方で（第5段階 #18）。判定は本当の先行・後追い（#37。battle.js の judgeRun）
      { label: '2本勝負（先行・後追い）', sub: `1本目は自分が先行、2本目は後追い。先行は ${followGapOf(coursePath(layout))}m 以上離せば勝ち、後追いは抜けば勝ち・離されなければ引き分け。2本で決まらなければ3本目（サドンデス）`, action: () => { close(); this.startBattle(e, layout, true); } },
      ...(full ? [{ label: 'フルコースで勝負', sub: `${full.name}　約${(coursePath(full).raceLen / 1000).toFixed(1)}km`, action: () => { close(); this.startBattle(e, full); } }] : []),
      { label: 'やめておく', action: () => close() },
    ], { onBack: () => close() });
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
    this.dialog = dlg;
  }

  startBattle(e, layout, twoRun = false) {
    const g = this.game;
    const P = this.session.player.car;
    const ret = { x: P.x, z: P.z, h: P.h, area: this.area };
    g.transition(() => g.setMode(new BattleMode(g, { rival: e.rival, layout, returnPos: ret, twoRun })));
  }

  // 首都高へ（ストーリー）：5号上り 北池袋入口から
  enterShuto() {
    const g = this.game;
    this.leaving = true;
    g.transition(() => g.setMode(new ShutoFreeMode(g, { story: true, area: 'shuto5', pose: lanePose(SHUTO5.U, 12), speed: LINK_SPEED })), 300);
  }

  // エリア移動（暗転→向こうのエリアの対応する道路に速度0で出る）
  changeArea(to, pos) {
    const g = this.game;
    this.leaving = true;
    this.session.controlsEnabled = false;
    g.story.area = to;
    g.transition(() => g.setMode(new TownMode(g, { area: to, returnPos: pos, message: `${AREAS[to].name}エリア`, view: g.rig.mode })), 450);
  }

  openShop() {
    const g = this.game;
    this.session.controlsEnabled = false;
    this.session.frozen = true;
    this.dialog = true;
    this.hud.prompt.style.display = 'none';
    openShop(g, g.story, this.area, () => {
      // 装着変更を反映して再構築
      const P = this.session.player;
      const pos = { x: P.car.x, z: P.car.z, h: P.car.h, area: this.area };
      g.setMode(new TownMode(g, { area: this.area, returnPos: pos, message: 'セッティング完了', view: g.rig.mode }));
    });
  }

  openSave(m) {
    const g = this.game;
    const s = this.session;
    s.controlsEnabled = false; s.frozen = true;
    const box = panel('GS — 給油・セーブ', el('div', { class: 'hint' }, `${m.poi.name}`), el('div', {}, '現在の進行状況をセーブしますか？'));
    const dlg = el('div', { class: 'screen dialog' }, box);
    const close = (msg) => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); this.dialog = null; s.controlsEnabled = true; s.frozen = false; this.poiCool = 1; if (msg) this.hud.flash(msg, 1.6); if (msg && /セーブしました/.test(msg) && tutActive(g.story) && g.story.tut.step === TUT.length - 1) this.tutNext(); };
    const menu = new Menu(g, [
      {
        label: `セーブする（スロット ${g.story.slot || 1}）`, sub: '今の進行を、いま遊んでいる枠に保存', action: () => {
          const P = s.player.car;
          g.story.pos = { x: P.x, z: P.z, h: P.h, area: this.area };
          g.story.area = this.area;
          close(saveGame(g.story) ? `スロット ${g.story.slot} にセーブしました` : 'セーブに失敗しました');
        },
      },
      ...SAVE_SLOTS.filter((n) => n !== (g.story.slot || 1)).map((n) => {
        const old = loadSlot(n);
        return {
          label: `スロット ${n} にセーブ`, sub: old ? `上書き：${fmtMoney(old.money)}　${winsText(old)}　${new Date(old.savedAt).toLocaleString('ja-JP')}　（以後この枠で遊ぶ）` : '空き（以後この枠で遊ぶ）',
          action: () => {
            const P = s.player.car;
            g.story.pos = { x: P.x, z: P.z, h: P.h, area: this.area };
            g.story.area = this.area;
            close(saveGame(g.story, n) ? `スロット ${n} にセーブしました` : 'セーブに失敗しました');
          },
        };
      }),
      ...this.refuelItems(close),
      {
        label: 'タイムランキング', sub: 'この街の各コースで、誰が速いか・あなたが何位か',
        action: () => { menu.destroy(); dlg.remove(); openRanking(g, this.area, () => { this.dialog = null; s.controlsEnabled = true; s.frozen = false; this.poiCool = 1; }); this.dialog = true; },
      },
      { label: 'やめる', action: () => close() },
    ], { onBack: () => close() });
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
    this.dialog = dlg;
  }

  // GSでの給油（ハイオク FUEL_PRICE 円/L）。所持金が足りない分は入れられるだけ入れる
  refuelItems(close, car = null) {
    const g = this.game, st = g.story, rec = car || activeCar(st), f = fuelState(rec);
    if (!Number.isFinite(st.money)) st.money = 0; // 以前の不具合で NaN になった所持金
    const need = Math.max(0, f.tank - f.liters);
    const fill = (liters) => {
      let L = Math.min(liters, f.tank - f.liters);
      const afford = Math.floor(st.money / FUEL_PRICE);
      let free = 0;
      // 救済：所持金が5L分もないときは5Lまで無料
      if (afford < 5) { free = Math.min(5, L); L = Math.max(free, Math.min(L, afford)); }
      else L = Math.min(L, afford);
      if (!(L > 0)) { close('給油できません'); return; } // NaN も弾く
      const cost = Math.round(Math.max(0, L - free) * FUEL_PRICE);
      st.money -= cost; f.liters = f.liters + L;
      g.audio.beep(900, 0.08, 0.1);
      close(`${L.toFixed(1)}L 給油しました（${cost ? fmtMoney(cost) : '救済給油・無料'}）`);
    };
    const tires = tireChangeItems(g, rec, close); // レーシングタイヤの交換
    if (need < 0.05) return [{ label: '給油', disabled: true, sub: `満タンです（${f.tank}L）` }, ...tires];
    return [
      { label: `給油：満タン（${need.toFixed(1)}L）`, sub: `ハイオク ${FUEL_PRICE}円/L　${fmtMoney(Math.round(need * FUEL_PRICE))}　残量 ${f.liters.toFixed(1)} / ${f.tank}L`, action: () => fill(need) },
      { label: '給油：10L', sub: fmtMoney(10 * FUEL_PRICE), action: () => fill(10) },
      ...tires,
    ];
  }

  // 初回チュートリアル（A1）：走る → 止まる → 曲がる → パッシング → GS でセーブ。各段階を満たすと次へ
  // 続き（M2）：★1 の相手とバトルして勝つ → 戦利品のパーツを付ける → ガレージで戦闘力の変化を見る
  tutTick(dt, car) {
    const st = this.game.story, T = st.tut, inp = this.game.input;
    if (!tutActive(st)) { this.tutBox?.remove(); this.tutBox = null; return; }
    const v = Math.abs(car.vu) * 3.6;
    const E = T.step - TUT.length; // 続きの段階（0〜2。操作の練習の間は負）
    if (T.step === 0 && v >= 40) this.tutNext();
    else if (T.step === 1) { if (v > 25) this.tutFast = true; if (this.tutFast && v < 3) this.tutNext(); }
    else if (T.step === 2) {
      if (v > 12 && this.tutH != null) { let d = car.h - this.tutH; d = Math.atan2(Math.sin(d), Math.cos(d)); this.tutTurn = (this.tutTurn || 0) + Math.abs(d); }
      this.tutH = car.h;
      if ((this.tutTurn || 0) > 1.2) this.tutNext(); // 70°くらい
    } else if (T.step === 3 && inp.hit('flash')) this.tutNext();
    else if (E === 0) {
      if (T.w0 == null) { T.w0 = tutWins(st); T.l0 = st.losses || 0; T.own0 = { ...(st.owned || {}) }; } // 念のため（記録の無いまま続きに入ったとき）
      if (tutWins(st) > T.w0) {
        // 勝った：増えたパーツ（戦利品）を探す
        const got = Object.keys(st.owned || {}).find((id) => (st.owned[id] || 0) > (T.own0?.[id] || 0));
        T.part = got || null;
        this.tutNext();
        if (!got || !this.tutEquipable(got)) { this.hud.flash('OK!', 1.2, 'この車に付けられないパーツなので、ガレージの段階へ'); T.r0 = T.r1 = ratingOfCar(activeCar(st)); this.tutNext(); }
      }
    } else if (E === 1) {
      const mine = activeCar(st);
      if (T.part && Object.values(mine.equipped || {}).includes(T.part)) { T.r1 = ratingOfCar(mine); this.tutNext(); }
    } else if (E === 2 && T.garage) this.tutNext();
    if (!this.tutBox) return;
    // 案内の文（バトルの段階は、いちばん近い ★1 の相手と距離を書く。0.5秒ごと）
    this.tutT = (this.tutT || 0) - dt;
    if (this.tutDrawn !== T.step || (E === 0 && this.tutT <= 0)) {
      this.tutDrawn = T.step; this.tutT = 0.5;
      const ext = T.step >= TUT.length, e = T.step - TUT.length;
      const [title, how] = TUT_ALL[T.step];
      const info = ext ? this.tutInfo(car) : null;
      const n = ext ? `はじめてのバトル ${e + 1}/${TUT_EXT.length}` : `はじめての操作 ${T.step + 1}/${TUT.length}`;
      this.tutBox.innerHTML = `<div class="tut-h">${n}</div><div class="tut-t">${title}</div><div class="tut-k">${how(info)}</div><div class="tut-s">Esc：ポーズ →「システム」→「チュートリアルを飛ばす」</div>`;
    }
  }
  // 続きの段階の案内に使う値
  tutInfo(car) {
    const st = this.game.story, T = st.tut, o = { lost: st.losses > (T.l0 ?? st.losses), part: T.part ? PART_BY_ID[T.part]?.name : null, r0: T.r0, r1: T.r1 };
    if (T.step === TUT.length) {
      const near = this.session.entries.filter((e) => e.rival && rivalStars(e.rival) <= 1).map((e) => ({ e, d: Math.hypot(e.car.x - car.x, e.car.z - car.z) })).sort((a, b) => a.d - b.d)[0];
      if (near) { o.target = `${near.e.rival.name}（★1・${CARS[near.e.rival.car].name}）`; o.dist = Math.round(near.d / 10) * 10; }
    }
    if (T.step === TUT.length + 1 && T.part) { const mine = activeCar(st), p = PART_BY_ID[T.part]; try { o.gain = buildSpec(mine.carId, { ...mine.equipped, [p.cat]: p.id }, mine.setup || null).rating - ratingOfCar(mine); } catch (e) { /* */ } }
    return o;
  }
  tutEquipable(id) { const p = PART_BY_ID[id], mine = activeCar(this.game.story); return !!p && partFits(p, mine.equipped?.engine || CARS[mine.carId].stock.engine); }
  tutNext() {
    const st = this.game.story, T = st.tut;
    T.step++;
    this.game.audio.beep(1180, 0.1, 0.12);
    // 続きの段階に入るときの記録（勝ち数・負け数・持っているパーツ・今の戦闘力）
    if (T.step === TUT.length && T.ext) { T.w0 = tutWins(st); T.l0 = st.losses || 0; T.own0 = { ...(st.owned || {}) }; }
    if (T.step === TUT.length + 1) T.r0 = ratingOfCar(activeCar(st));
    if (T.step >= tutLen(st)) { this.hud.flash(T.ext ? 'チュートリアル 完了' : '操作の練習 完了', 2.5, T.ext ? '街の走り屋に勝って、パーツで車を強くしていこう（ポーズメニューの「操作一覧」でいつでも確認できます）' : 'パッシングで走り屋にバトルを申し込もう（ポーズメニューの「操作一覧」でいつでも確認できます）'); this.tutBox?.remove(); this.tutBox = null; }
    else if (T.step === TUT.length) this.hud.flash('操作の練習 完了', 2.2, `次は最初のバトル：${TUT_ALL[T.step][0]}`);
    else this.hud.flash('OK!', 0.8, TUT_ALL[T.step][0]);
  }

  pause(select) {
    const g = this.game;
    this.paused = true;
    const st = g.story;
    let closeUi = null;
    const closeMain = () => closeUi?.(); // 項目を選ぶとメニューは先に閉じている（groupedPause）。ここでは何もしないことが多い
    const reopen = (label) => this.pause(label);
    const resume = () => { closeMain(); this.paused = false; };
    // ポーズメニュー（B4）：「走る／車・チーム／物語／システム」の4つに分け、同じ画面の中で切り替える（common.js の groupedPause）。
    // reopen(label) で開き直すときは、その項目のあるグループを開く
    const groups = [
      { id: 'run', label: '走る', sub: 'エリア切り替え・サーキットレース・走行会・ライセンスセンター', items: [
      subMenuItem(g, {
        label: 'エリア切り替え', sub: '東池袋・榛名山・首都高（C1・新環状 大黒PA）・南横浜・尼崎・ニュルブルクリンクなどへ移動', reopen, beforeOpen: closeMain,
        items: [
          ...Object.values(AREAS).filter((a) => a.id !== this.area && !a.hidden).flatMap((a) => {
            const locked = !areaOpen(st, a.id);
            // 榛名山は峠の両端のどちらから始めるか選べる
            return (a.starts || [null]).map((sp) => ({
              label: `${a.name}${sp ? `（${sp.name.replace(/（.*$/, '')}）` : ''}`, disabled: locked,
              sub: locked ? areaLockText(a.id) : sp ? `${sp.name}から始めます` : `${a.name}エリアの開始地点（GS前）へ移動します`,
              action: () => { this.paused = false; this.changeArea(a.id, areaStart(a.id, sp?.id)); },
            }));
          }),
          // 首都高 C1：一度行ったあとはここから移動できる
          ...['c1_outer', 'c1_inner'].map((lane) => ({
            label: `首都高 C1 ${lane === 'c1_outer' ? '外回り' : '内回り'}`, disabled: !c1Visited(st),
            sub: c1Visited(st) ? 'C1 のスタート地点（江戸橋JCT付近）へ移動します。ライバルの後ろでパッシングしてバトル' : `一度 C1 に行くと選べます（西池袋の北池袋入口から5号上り → 竹橋JCT${shutoOpen(st) ? '' : `。首都高は${areaLockText('c1')}`}）`,
            action: () => {
              this.paused = false; this.leaving = true; this.session.controlsEnabled = false;
              g.transition(() => g.setMode(new ShutoFreeMode(g, { story: true, area: 'c1', lane, pose: c1StartPose(lane), speed: 0 })), 300);
            },
          })),
          // 首都高 新環状：C1 と同じく一度 C1 に行ったあと
          {
            label: '首都高 新環状（大黒PA）', disabled: !c1Visited(st),
            sub: c1Visited(st) ? 'B湾岸線の大黒PA（GS・パーツショップ・中古車店・依頼）へ移動します' : '一度 C1 に行くと選べます（C1 の浜崎橋JCT・江戸橋JCT から新環状へ）',
            action: () => {
              this.paused = false; this.leaving = true; this.session.controlsEnabled = false;
              g.transition(() => g.setMode(new ShutoFreeMode(g, { story: true, area: 'shinkan', pose: paPose(), speed: 0 })), 300);
            },
          },
          // 南横浜：首都高の解放後（新環状の新山下出口から入る）
          {
            label: '南横浜', disabled: !shutoOpen(st),
            sub: !shutoOpen(st) ? `首都高と同じく${areaLockText('yokohama')}` : '新山下（首都高 新環状の出入口）へ移動します。本牧・みなとみらいなどのコースをライバルが流している（GS・ショップ・依頼あり）',
            action: () => {
              this.paused = false; this.leaving = true; this.session.controlsEnabled = false;
              g.transition(() => g.setMode(new YokoFreeMode(g, { story: true, spot: YOKO_STORY_SPOT })), 300);
            },
          },
          // 尼崎：第四部の寄り道「関西遠征」
          ...amaAreaItem(g, () => { this.paused = false; this.leaving = true; this.session.controlsEnabled = false; }),
          // ニュルブルクリンク 北コース（いつでも行ける。ライバルは勝利数に応じて現れる）
          // 第五部のシーズン中は、ドイツへはスケジュールのドイツ行きの週だけ
          ...(seasonOn(st) ? [] : [nringAreaItem(g, () => { this.paused = false; this.leaving = true; this.session.controlsEnabled = false; })]),
        ],
      }),
      {
        label: 'サーキットレース（8台出走）', sub: '国内6サーキット・ニュル・横浜GP・SAKABEでクラス別のレース（プラクティス・予選・決勝）と、24分・1時間の耐久レース（国内6サーキット・ニュル）。順位に応じて賞金',
        action: () => { closeMain(); this.openRaces(); },
      },
      subMenuItem(g, {
        label: 'サーキット走行会', sub: `今のマシンでサーキットを${SESSION_TIME / 60}分間走ってタイム計測。一緒に走るライバルにパッシングで SP バトル（参加費が必要）`, reopen, beforeOpen: closeMain,
        items: STORY_RACE_LAYOUTS.map((L) => {
        const best = st.trackday?.[L.key]?.best;
        const fee = trackdayFee(L), poor = st.money < fee;
        return {
          label: raceShortName(L), disabled: poor,
          sub: `参加費 ${fmtMoney(fee)}／1枠${SESSION_TIME / 60}分。今のマシン（チューニング・燃料そのまま）で周回タイムを計測${best ? `　自己ベスト ${fmtTime(best)}` : ''}${poor ? '　（所持金が足りません）' : ''}`,
          action: () => {
            const go = (race) => {
              this.paused = false;
              st.money -= fee;
              const P = this.session.player.car;
              const pos = { x: P.x, z: P.z, h: P.h, area: this.area };
              this.leaving = true; this.session.controlsEnabled = false;
              g.transition(() => g.setMode(new TrackDayMode(g, { layout: L, returnPos: pos, townMode: TownMode, raceCar: race })), 450);
            };
            // 第五部から：公道仕様（今乗っている車）とレーシング仕様の GR86 を選ぶ
            if (!raceCarOpen(st)) { go(false); return; }
            const back = () => reopen('サーキット走行会　▶');
            pauseMenu(g, `${raceShortName(L)}　走る車`, [
              { label: `公道仕様：${CARS[activeCar(st).carId].name}`, sub: '今乗っている車（チューニング・燃料そのまま）', action: () => go(false) },
              { label: `レース仕様：${RACE_CAR_NAME}`, sub: 'カルマが仕上げたレーシングマシン（セッティングはガレージの「レーシングマシン」で）', action: () => go(true) },
              { label: '戻る', action: back },
            ], back);
          },
        };
      }),
      }),
      ...(this.quest ? [] : [{ label: 'ライセンスセンター', sub: 'ライセンス試験（国内B・国内A …）：筆記・実技（ノーマル GR86・つくば）、取得状況・メダル・ドライバー評価', action: () => { closeMain(); this.openLicense({}); } }]),
      ] },
      { id: 'team', label: '車・チーム', sub: 'ガレージ・セッティング・チーム運営・スケジュール', items: [
      ...(this.quest ? [] : [{
        label: 'ガレージ', sub: `所有車${st.garage.length}台：全方位から確認・乗り換え・セッティング（車は各ショップの「中古車」タブで購入）`,
        action: () => {
          closeMain();
          tutSawGarage(st);
          const P = this.session.player.car;
          const pos = { x: P.x, z: P.z, h: P.h, area: this.area };
          g.transition(() => g.setMode(new GarageMode(g, { area: this.area, returnPos: pos, view: g.rig.mode, townMode: TownMode })));
        },
      }]),
      { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECUの調整（★5フルカスタマイズパーツ）とパワー/トルク曲線', action: () => { closeMain(); this.openSetting(); } },
      ...scheduleMenuItem(g, this, () => { closeMain(); }),
      ...teamMenuItem(g, this, () => { closeMain(); this.paused = false; }),
      ...titleMenuItem(g, this, () => { closeMain(); }),
      ] },
      { id: 'story', label: '物語', sub: '本編・回想・依頼', items: [
      ...eqMenuItems(g, this, () => { closeMain(); this.paused = false; }),
      ...(this.quest ? [{ label: `依頼をあきらめる：${this.quest.q.title}`, sub: '依頼は失敗になります（マップには残ります）', action: () => { resume(); this.abortQuest('あきらめた'); } }] : []),
      {
        label: `依頼一覧（${postedQuests(st).length}件）`, sub: '届いている依頼と依頼主のいるエリア。マップの★の場所で止まって Enter',
        action: () => {
          closeMain();
          const back = () => { g.input.pressed.clear(); this.paused = false; };
          const items = questListItems(st).map((it) => ({ ...it, action: back }));
          pauseMenu(g, '依頼一覧', [...(items.length ? items : [{ label: '（いまは依頼がありません）', disabled: true }]), { label: '戻る', action: back }], back);
        },
      },
      ] },
      { id: 'sys', label: 'システム', sub: '操作一覧・チュートリアル・タイトルへ（共通設定はいちばん上）', items: [
      ...(tutActive(st) ? [{ label: 'チュートリアルを飛ばす', sub: st.tut.step < TUT.length ? '操作の練習（走る・止まる・曲がる・パッシング・セーブ）と、最初のバトルの案内を終わりにする' : '最初のバトル・パーツの装着・ガレージの案内を終わりにする', action: () => { st.tut.step = TUT_ALL.length; this.tutBox?.remove(); this.tutBox = null; resume(); } }] : []),
      { label: 'タイトルへ戻る', sub: '未セーブの進行は失われます', action: () => { closeMain(); g.transition(() => g.setMode(new TitleMode(g))); } },
      ] },
    ];
    closeUi = groupedPause(g, {
      title: 'PAUSE', groups, reopen, select, onResume: () => { this.paused = false; },
      info: [`所持金 ${fmtMoney(st.money)}　/　${recordText(st)}　称号『${titleText(st)}』　/　プレイ時間 ${Math.floor(st.playtime / 60)}分`,
        `${partLabel(storyPart(st))}${storyPart(st) === 1 ? `　手がかり ${Math.min(clueCount(st), CLUE_NEED)}/${CLUE_NEED}` : ''}`,
        `現在地：${AREAS[this.area].name}エリア　／　セーブは各エリアのGSで行えます`],
    });
  }

  // サーキットレースの一覧（ポーズメニュー・スケジュールの「公式レース」から）
  openRaces() {
    const g = this.game, P = this.session.player.car;
    this.paused = true;
    const returnPos = { x: P.x, z: P.z, h: P.h, area: this.area };
    const cancel = () => { g.input.pressed.clear(); this.paused = false; };
    pauseMenu(g, 'サーキットレース', [...raceEntryItems(g, { returnPos, townMode: TownMode, close: () => {}, onCancel: cancel }), { label: '戻る', action: cancel }], cancel);
  }

  // ライセンスセンター（試験を始めると街を離れ、終わるとこの位置へ戻る）。sel：{ stage, test }
  openLicense(sel = {}) {
    const g = this.game, P = this.session.player.car;
    this.paused = true;
    const returnPos = { x: P.x, z: P.z, h: P.h, area: this.area };
    openLicenseCenter(g, {
      ...sel, returnPos, townMode: TownMode,
      onClose: () => { this.paused = false; },
      beforeLaunch: () => { this.leaving = true; this.session.controlsEnabled = false; },
    });
  }

  // セッティング画面（変更はその場で車両に反映し、ガレージの車に保存）
  openSetting() {
    const g = this.game;
    const car = activeCar(g.story);
    const P = this.session.player;
    this.paused = true;
    openSetup(g, {
      carId: car.carId, equipped: car.equipped, setup: car.setup,
      onChange: (S) => { car.setup = S; this.session.applySetup(P, S); },
      onClose: () => { g.input.pressed.clear(); this.paused = false; this.hud.flash('セッティング完了', 1.2); },
    });
  }

  // ---- 依頼 ----
  buildQuestMarkers() {
    const g = this.game, st = g.story;
    for (const m of this.qMarkers) disposeMarker(m.group);
    this.qMarkers = [];
    disposeMarker(this.eqMarker?.group); this.eqMarker = null;
    if (this.quest) return;
    const eq = currentEQ(st);
    if (eq && eq.spot.area === this.area) {
      const p = eqSpot(eq);
      const y = g.world.ground?.h ? g.world.ground.h(p.x, p.z) : 0;
      const group = questMarker(`本編 ${eq.id}　${eq.spot.name}`, EQ_COLOR, y, 4);
      group.position.set(p.x, 0, p.z);
      g.world.scene.add(group);
      this.eqMarker = { eq, group, x: p.x, z: p.z };
    }
    for (const q of postedQuests(st, this.area)) {
      const p = questStartSpot(q);
      const y = g.world.ground?.h ? g.world.ground.h(p.x, p.z) : 0;
      const group = questMarker(`★ ${q.client.name}`, STAR_COLOR, y, 4);
      group.position.set(p.x, 0, p.z);
      g.world.scene.add(group);
      this.qMarkers.push({ q, group, x: p.x, z: p.z });
    }
  }

  openQuest(q) {
    const g = this.game, s = this.session;
    s.controlsEnabled = false; s.frozen = true;
    this.hud.prompt.style.display = 'none';
    const T = QUEST_TYPES[q.type];
    let info, route = null, limit = 0;
    if (q.type === 'battle') {
      const r = QUEST_RIVALS[q.rival], L = [...LAYOUTS, ...TOUGE_LAYOUTS].find((l) => l.key === q.layout);
      info = [`対戦相手：${r.name}（${CARS[r.car].name}）`, `コース：${L.name}`, `報酬：勝利で ${fmtMoney(q.reward)}`];
    } else {
      route = townRoute(this.area, q.start.node, q.goal.node);
      limit = questLimit(route.dist, q);
      info = [`目的地：${q.goal.label}（約${(route.dist / 1000).toFixed(1)}km）`, `制限時間：${fmtTime(limit)}`, `報酬：${fmtMoney(q.reward)}〜`];
      if (q.type === 'daiko') info.push(`依頼主の ${CARS[q.car.carId].name} を運転します（60km/h以下・急ハンドル急ブレーキ禁止）`);
      if (q.type === 'uver') info.push('横G・急ブレーキ・接触で料理が崩れます。評価★3を目指そう');
      if (q.type === 'delivery') info.push('壁に当たると荷物が傷みます');
      if (q.type === 'taxi') info.push('早く着くほどチップが増えます（接触で減額）');
      if (T.stop) info.push('目的地の光の輪の中で停車すると完了');
    }
    const close = () => { this.dialog = null; s.controlsEnabled = true; s.frozen = false; this.poiCool = 0.5; };
    this.dialog = questTalk(g, q, info, () => { close(); this.startQuest(q, route, limit); }, () => close());
  }

  startQuest(q, route, limit) {
    const g = this.game, s = this.session;
    if (q.type === 'battle') {
      const r = { ...QUEST_RIVALS[q.rival], reward: q.reward };
      const layout = [...LAYOUTS, ...TOUGE_LAYOUTS].find((l) => l.key === q.layout);
      const P = s.player.car;
      const ret = { x: P.x, z: P.z, h: P.h, area: this.area };
      g.transition(() => g.setMode(new BattleMode(g, { rival: r, layout, returnPos: ret, quest: q })));
      return;
    }
    // 運転代行：依頼主の車に乗り換える（自分の車は後で目的地に）
    if (q.car) this.swapPlayerCar({ carId: q.car.carId, equipped: q.car.parts, color: q.car.color, setup: null, fuel: null });
    const goal = questGoalSpot(q, route);
    const y = g.world.ground?.h ? g.world.ground.h(goal.x, goal.z) : 0;
    this.qGoalMarker = questMarker(q.goal.label, QUEST_TYPES[q.type].color, y, 5);
    this.qGoalMarker.position.set(goal.x, 0, goal.z);
    g.world.scene.add(this.qGoalMarker);
    const runner = new QuestRunner(g, q, { entry: s.player, hud: this.hud, goal, limit });
    this.quest = { q, runner, goal };
    this.buildQuestMarkers();
    this.hud.flash(QUEST_TYPES[q.type].name, 1.8, q.title);
  }

  // 自車を入れ替える（位置・向きはそのまま）
  swapPlayerCar(o) {
    const g = this.game, s = this.session, old = s.player, c = old.car;
    const pose = { x: c.x, z: c.z, h: c.h };
    s.removeCar(old);
    const e = s.addCar({ ...o, isPlayer: true, name: PLAYER.name });
    e.car.place(pose.x, pose.z, pose.h, 0);
    e.color = '#33e1ff';
    g.mirrorModel = e.model;
    return e;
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
    if (Q.q.car) { const mine = activeCar(g.story); this.swapPlayerCar({ carId: mine.carId, equipped: mine.equipped, setup: mine.setup || null, color: mine.color, fuel: fuelState(mine) }); }
    if (Q.q.onEnd) { Q.q.onEnd(res); return; } // 本編の街の中の走行（story.js の startStreet。依頼の結果・報酬は通さない）
    if (this.leaving) { showQuestResult(g, Q.q, res, () => {}); return; } // エリア移動中（結果だけ反映）
    s.controlsEnabled = false; s.frozen = true;
    this.hud.prompt.style.display = 'none';
    this.dialog = showQuestResult(g, Q.q, res, () => { this.dialog = null; s.controlsEnabled = true; s.frozen = false; this.poiCool = 0.5; this.buildQuestMarkers(); storyNotices(g, this); });
  }

  exit() {
    if (this.quest) this.quest.runner.dispose();
    for (const m of this.qMarkers || []) disposeMarker(m.group);
    disposeMarker(this.eqMarker?.group);
    disposeMarker(this.qGoalMarker);
    this.session.dispose();
    this.hud.destroy();
    this.game.mirrorModel = null;
  }
}

export function keyName(game, action) {
  if (game.input?.padActive?.()) { const b = padLabel(action, game.settings); if (b) return b; } // パッドを使っているとき：ボタンの名前
  const code = game.settings.keys[action] || '';
  return code.replace(/^Key/, '').replace(/^Digit/, '');
}
