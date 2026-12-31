// ストーリー：サーキットレース（8台出走）
// プラクティス（時間制・省略可）→ 予選（時間制・省略可）→ 決勝（規定周回・スタンディングスタート）
// 予選のベストラップ順に決勝のグリッドが決まる。時間制セッションはポーズメニューから途中で終えて次へ進める。
// 耐久レース（wk.endurance = { min }）：決勝が時間制。時間になってトップがコントロールラインを通過したらチェッカー（周回数の多い順）。
//   ピットロードのあるサーキットだけ。ライバルも燃料が減り、足りなくなる前にピットインして給油する（src/modes/aipit.js）
// 途中で終えたとき・省略したときは、残り時間にライバルが走る分を見積もってタイムに反映する（ライバルがタイムを上げて順位が入れ替わることがある）
// ノアのレースの観戦（wk.spectate。第五部のスケジュールで、ノアの行動「レースに出る」の週）：自分の車はノアのエボ（AI）。操作はなし。
//   予選は見積もり（グリッドだけ）→ 決勝を観戦。F で早送り（×1・×3・×6）、ポーズメニューから結果までスキップ（残りはペースから見積もる）
import { defeatedCount } from '../data/record.js';
import { attachSpeaker, zeroCheer } from '../ui/portrait.js';
import { zeroDefeated } from '../data/storyparts.js';
import { DriveSession } from '../session.js';
import { Hud, MAP_COLORS, rivalMapColor } from '../ui/hud.js';
import { el, Menu, panel } from '../ui/ui.js';
import { RaceAI } from '../ai.js';
import { RacePlanAI } from '../ai_race.js';
import { CARS, PLAYER } from '../data/cars.js';
import { RIVAL_BY_ID, calmLabel } from '../data/rivals.js';
import { activeCar, fuelState, fmtMoney, fmtTime, recordCircuitLap, recordCircuitAvg, saveGame, recordArcade } from '../save.js';
import { Night } from '../render/night.js';
import { StreetWear } from '../physics/racetire.js';
import { rivalFuel } from '../physics/vehicle.js';
import { addCupResult, cupDone, racePoints, medalOf, CUP_BY_ID, boostSkill, boostMargin, boostSpec, boostPlanS, fuelPerLapEst, fuelLoad, fuelLoadName, countArcade } from '../data/arcade.js';
import { openSetup } from '../ui/setup.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { LapTracker, Countdown, lastCornerStart, warmCar, pauseMenu, raceStartS } from './common.js';
import { RaceLog, sectorGaps, worstSector, positionChartSvg, reviewTabs } from '../ui/racereview.js';
import { buildSpec } from '../physics/spec.js';
import { rivalStars, starText } from '../data/rivalmeta.js';
import { tireChangeItems, tireLifeText } from './tires.js';
import { PitStop } from './pitstop.js';
import { tireLife } from '../save.js';
import { PART_BY_ID } from '../data/parts.js';
import { coursePath } from './town.js';
import { areaOfLayout, STORY_RACE_LAYOUTS, raceShortName } from '../data/map.js';
import { eqDriveDone, eqFailDialog } from './story.js';
import { CLASSES, classOfPwr, pwrOf, pickEntrants, raceMoney, RACE_FORMAT, SESSION_LEN, refLap, simSession, simLap, ENDURANCE, hasPitLane, enduranceMoney } from '../data/races.js';
import { AIPit, EnduStrategy, saveDrive } from './aipit.js';
import { logTeamEvent, countTitleEvent } from './teamui.js';
import { tuneSpecFn } from '../data/tune86.js';
import { newCond, drainStamina, restStamina, fatigueFilter, hitDamage, repairDamage, condText } from '../physics/driver.js';
import { raceCar, raceLivery, RACE_CAR_NAME, RIVAL_RACE_KIT, RIVAL_RACE_K } from '../data/racecar.js';
import { recordRaceFinish, grantInfo, recordResult, testRec, bestOld, MEDAL_NAME, HIDDEN_TITLE, teamRatings } from '../data/licenses.js';
import { prepLicenseCar, teammateAIOpts, teammateMistakeRate } from '../license/engine.js';
import { triesBox } from '../ui/tries.js';
import { FIELD_BY_ID, fieldColor, RacePenalty, RACE_RULES, offTrack, suspendRace, restoreRace, clearSuspend, licenseTest } from '../license/race.js';
// 安定性（白熱しやすさ。rivals.js の calm）の札：標準の人には付けない
const calmTag = (c = 0.5) => (calmLabel(c) ? el('span', { class: `calm ${c <= 0.3 ? 'hot' : 'cool'}` }, calmLabel(c)) : '');

const PHASE_NAME = { practice: 'プラクティス', qualify: '予選', race: '決勝' };
const PIT_S = -110; // 時間制セッションでコースに出る位置（ホームストレート後方）
const AI_BOX = [0.12, 0.24, 0.36, 0.46, 0.66, 0.78, 0.9]; // 耐久レースのライバルのピットボックス（ガレージの列の割合。プレイヤーは 0.55）
const fmtMS = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const enduName = (wk) => ENDURANCE.find((x) => x.min === wk.endurance?.min)?.name;

// ---------------- エントリー（街のポーズメニューから） ----------------
export function raceEntryItems(game, { returnPos, townMode, close, onCancel }) {
  const st = game.story;
  const mine = raceCar(st) || activeCar(st); // 第五部からはレーシング仕様の GR86 で出る
  const pwr = pwrOf(mine.carId, mine.equipped, mine.setup);
  const cls = classOfPwr(pwr);
  const item = (L, E) => {
    const cid = L.course.circuit;
    const m = E ? enduranceMoney(cls.id, cid, E.min) : raceMoney(cls.id, cid);
    const rec = st.raceRecords?.[`${L.key}_${cls.id}${E ? `_e${E.min}` : ''}`];
    const poor = st.money < m.fee;
    return {
      label: E ? `耐久レース：${raceShortName(L)} ${E.name}（${cls.id}）` : `サーキットレース：${raceShortName(L)}（${cls.id}）`, disabled: poor,
      sub: `${cls.name}・8台・${E ? `決勝${E.min}分（給油はピットイン）` : `決勝${RACE_FORMAT[cid].laps}周`}　参加費 ${fmtMoney(m.fee)}（給油込み）　優勝賞金 ${fmtMoney(m.prize[0])}${rec ? `　最高位 ${rec.best}位・優勝${rec.wins}回` : ''}${poor ? '　（所持金が足りません）' : ''}`,
      action: () => { close(); openEntry(game, L, cls, pwr, m, { returnPos, townMode, onCancel, endurance: E ? { min: E.min } : null }); },
    };
  };
  const items = STORY_RACE_LAYOUTS.map((L) => item(L));
  // 耐久レース：ピットロードのあるサーキットだけ
  for (const E of ENDURANCE) for (const L of STORY_RACE_LAYOUTS) if (hasPitLane(L.course.circuit)) items.push(item(L, E));
  return items;
}

// 決まったレース（第五部のスケジュールの鈴鹿の1時間耐久など）のエントリー画面。extra：wk に足す（season など）
export function openRaceEntry(game, layoutKey, min, { returnPos, townMode, onCancel, extra = null, title = null, free = false, invite = null }) { // free：参加費なし（招待）、invite：顔ぶれの決まったレース { ids, spec(id, 諸元), lap(id), rule }（関西遠征の招待レース）
  const st = game.story;
  const mine = raceCar(st) || activeCar(st);
  const pwr = pwrOf(mine.carId, mine.equipped, mine.setup), cls = classOfPwr(pwr);
  const L = STORY_RACE_LAYOUTS.find((x) => x.key === layoutKey);
  let m = min ? enduranceMoney(cls.id, L.course.circuit, min) : raceMoney(cls.id, L.course.circuit);
  if (extra?.season || free) m = { ...m, fee: 0 }; // スケジュールのレースの参加費はチームの予算（参戦資金とは別に、スポンサーが持つ）
  openEntry(game, L, cls, pwr, m, { returnPos, townMode, onCancel, endurance: min ? { min } : null, extra, title, invite });
}

function openEntry(game, L, cls, pwr, money, { returnPos, townMode, onCancel, endurance = null, extra = null, title = null, invite = null }) {
  const st = game.story;
  const rc = raceCar(st);
  const mine = rc || activeCar(st);
  const seed = (st.raceCount || 0) + 1;
  const entrants = invite ? invite.ids : pickEntrants(cls.id, defeatedCount(st), seed + L.key.length * 31, { key: L.key });
  const rows = entryRows(st, L, entrants, mine, pwr, !!rc, invite);
  const E = endurance && ENDURANCE.find((x) => x.min === endurance.min);
  const box = panel(title || `${L.course.name}${E ? `　${E.name}` : ''} — エントリー`,
    el('div', { class: 'hint' }, `${cls.name}（${cls.desc}）　あなたの車：${rc ? RACE_CAR_NAME : CARS[mine.carId].name} ${pwr.toFixed(2)}kg/PS`),
    rc ? el('div', { class: 'hint' }, 'カルマがこのレースに合わせて仕上げた、レーシング仕様の 86 で出ます（セッティングはガレージの「レーシングマシン」で）') : '',
    el('div', { class: 'hint' }, `プラクティス${SESSION_LEN.practice / 60}分・予選${SESSION_LEN.qualify / 60}分（どちらも省略可）→ ${E ? `決勝${E.min}分（時間になってトップがコントロールラインを通過したらチェッカー。周回数の多い順。給油はピットイン）` : `決勝${RACE_FORMAT[L.course.circuit].laps}周`}（スタンディングスタート）`),
    el('table', { class: 'rec-table entry-table' }, el('tr', {}, el('th', {}, '出走者'), el('th', {}, 'チーム'), el('th', {}, '車'), el('th', {}, 'PWR'), el('th', {}, 'クラス'), el('th', {}, '戦闘力'), el('th', {}, '強さ'), el('th', {}, '参考ラップ')), ...rows),
    invite?.rule ? el('div', { class: 'reward' }, invite.rule) : '',
    el('div', { class: 'hint' }, entryNote(st, L)),
    el('div', { class: 'hint' }, `賞金：${money.prize.map((v, i) => `${i + 1}位 ${fmtMoney(v)}`).join('　')}`));
  const dlg = el('div', { class: 'screen dialog' }, box);
  const done = () => { game.input.pressed.clear(); menu.destroy(); dlg.remove(); };
  const menu = new Menu(game, [
    {
      label: `参加する（${fmtMoney(money.fee)}）`, sub: '参加費には燃料の満タン給油が含まれます',
      action: () => {
        done();
        st.money -= money.fee;
        st.raceCount = seed;
        mine.fuel = CARS[mine.carId].tank || 50;
        if (rc) delete rc.tireLife; // レースごとに新品のタイヤ
        const wk = { layout: L, cls: cls.id, entrants, money, returnPos, townMode, practice: null, qualify: null, done: {}, endurance, raceCar: !!rc, invite, ...(extra || {}) };
        game.transition(() => game.setMode(new RaceWeekendMode(game, { wk, phase: 'hub' })), 450);
      },
    },
    { label: 'やめる', action: () => { done(); onCancel && onCancel(); } },
  ], { onBack: () => { done(); onCancel && onCancel(); } });
  box.appendChild(menu.root);
  game.ui.appendChild(dlg);
}

// 出走表（M5）：ライバルは参考ラップの速い順。戦闘力（spec.js の rating）・強さの★（data/rivalmeta.js）・このコースの参考ラップ。
// いちばん上に自分（戦闘力と、このコースの自己ベスト）。raceKit：第五部のレース（ライバルもレース用の4点・参考ラップは RIVAL_RACE_K 倍）
export function entryRows(st, L, entrants, mine, pwr, raceKit, invite = null) {
  const ref = (id) => { if (invite) return invite.lap(id); const t = refLap(L.key, id); return t != null && raceKit ? t * RIVAL_RACE_K : t; };
  const ids = [...entrants].sort((a, b) => (ref(a) ?? 1e9) - (ref(b) ?? 1e9));
  const myRating = (() => { const fn = raceKit ? tuneSpecFn(st) : null; const sp = buildSpec(mine.carId, mine.equipped, mine.setup || null); return (fn ? fn(sp) : sp).rating; })();
  const pb = st.circuitLaps?.[L.key];
  const meRow = el('tr', { class: 'best' }, el('td', {}, `${PLAYER.name}（あなた）`), el('td', {}, '—'), el('td', {}, raceKit ? RACE_CAR_NAME : CARS[mine.carId].name), el('td', {}, `${pwr.toFixed(2)}kg/PS`), el('td', {}, classOfPwr(pwr).id),
    el('td', {}, String(myRating ?? '--')), el('td', {}, '—'), el('td', { class: 'hl' }, pb ? `自己ベスト ${fmtTime(pb.time)}` : '自己ベスト なし'));
  return [meRow, ...ids.map((id) => {
    const r = RIVAL_BY_ID[id], isp = invite ? invite.spec(id, buildSpec(r.car, r.parts, r.setup || null)) : null, p = isp ? isp.pwr : pwrOf(r.car, r.parts, r.setup || null);
    const rating = isp ? isp.rating : buildSpec(r.car, raceKit ? { ...r.parts, ...RIVAL_RACE_KIT } : r.parts, r.setup || null).rating;
    const t = ref(id);
    return el('tr', {}, el('td', {}, r.name, calmTag(r.calm)), el('td', {}, r.team), el('td', {}, CARS[r.car].name), el('td', {}, `${p.toFixed(2)}kg/PS`), el('td', {}, classOfPwr(p).id),
      el('td', {}, String(rating)), el('td', { class: 'stars' }, starText(rivalStars(r))), el('td', {}, t != null ? fmtTime(t) : '--'));
  })];
}
// 出走表の下の一言：自己ベストと、いちばん速いライバルの参考ラップとの差
function entryNote(st, L) {
  const pb = st.circuitLaps?.[L.key];
  return `参考ラップ：そのライバルがこのコースを1人で走ったときの目安（AI のレベルで変わる）。${pb ? `あなたの自己ベスト ${fmtTime(pb.time)}（${CARS[pb.carId]?.name || pb.carId}${pb.src === 'race' ? '・レース中' : ''}）` : 'あなたはまだこのコースの記録がありません（走行会・プラクティスで記録されます）'}`;
}

// ---------------- 週末（ハブ・各セッション） ----------------
export class RaceWeekendMode {
  constructor(game, opts) { this.game = game; this.opts = opts; this.wk = opts.wk; this.phase = opts.phase; }

  enter() {
    const g = this.game, wk = this.wk;
    const path = coursePath(wk.layout);
    this.path = path;
    this.arcFuel = !!wk.arcade?.cond?.fuel;
    this.area = areaOfLayout(wk.layout);
    g.setArea(this.area);
    g.world.setCourse(path);
    g.rig.setGallerySpots(path);
    this.session = new DriveSession(g, { corridor: path.corridor, path });
    // ARCADE（wk.arcade）：タイトルで選んだ車（ストーリーのセーブは使わない）。走る条件 wk.arcade.cond（夜・タイヤの摩耗・燃料。B12）
    // ライセンス試験（wk.license）：試験の車（GR86 レース仕様。ストーリーのガレージの車は使わない）
    const mine = (this.mine = wk.spectate ? { ...wk.spectate.car, fuel: CARS[wk.spectate.car.carId].tank || 50 } : wk.license ? wk.license.mine : wk.arcade ? { ...wk.arcade.car, fuel: CARS[wk.arcade.car.carId].tank || 50 } : wk.raceCar && raceCar(g.story) || activeCar(g.story));
    // 正式なレース（第五部から）：レーシング仕様の GR86（カラーリング付き）
    const P = this.session.addCar({ carId: mine.carId, equipped: mine.equipped, setup: mine.setup || null, color: wk.arcade?.color || mine.color, isPlayer: true, name: wk.spectate ? wk.spectate.name : PLAYER.name, fuel: fuelState(mine), livery: wk.raceCar && !wk.spectate ? raceLivery(g.story) : wk.arcade?.livery || null, specFn: wk.raceCar && !wk.spectate && !wk.license && !wk.arcade ? tuneSpecFn(g.story) : null });
    P.car.fuelRate = wk.arcade ? (this.arcFuel ? 1 : 0) : wk.spectate ? 0 : 1; // サーキットでは燃料は実燃費どおりに減る（ARCADE は「燃料 ON」のときだけ）
    if (wk.license) prepLicenseCar(P.car, licenseTest(wk));
    P.id = 'player';
    this.P = P;
    this.cars = [P];
    g.mirrorModel = P.model;
    if (g.rig.mode === 'gallery') g.rig.mode = 'chase';
    this.hud = new Hud(g.ui);
    this.hud.setMapCourse(path, this.area);
    this.t = 0;
    // ピットイン（プラクティス・予選・決勝）
    if (this.phase !== 'hub') { this.pitStop = new PitStop(this); this.pitStop.m.pitPrompt = this.phase === 'race' && !wk.spectate; if (wk.spectate) this.pitStop.off = true; this.session.onReset = () => this.pitStop.cancel(); }
    if (this.phase === 'hub') this.enterHub();
    else if (this.phase === 'race') this.enterRace();
    else this.enterTimed();
    g.rig.reset();
  }

  // 第五部のレース（レース仕様の 86 で出る）：ライバルもレース用の4点とレーシングタイヤ。省略したセッションの見積もりも速く
  rivalParts(r) { return !this.wk.invite && (this.wk.raceCar || this.wk.rivalKit) ? { ...r.parts, ...RIVAL_RACE_KIT } : r.parts; }
  rivalRef(id) { if (this.wk.invite) return this.wk.invite.lap(id); const t = refLap(this.wk.layout.key, id); return t != null && (this.wk.raceCar || this.wk.rivalKit) ? t * RIVAL_RACE_K : t; }

  nameOf(id) { return id === 'player' ? (this.wk.spectate ? this.wk.spectate.name : PLAYER.name) : FIELD_BY_ID[id] ? FIELD_BY_ID[id].name : RIVAL_BY_ID[id].name; }
  carOf(id) { return this.wk.license ? this.wk.license.name : id === 'player' ? (this.wk.spectate ? this.wk.spectate.carName : this.wk.raceCar ? RACE_CAR_NAME : CARS[this.mine.carId].name) : CARS[RIVAL_BY_ID[id].car].name; }

  addRivals(placeFn) {
    if (this.wk.license) { this.addLicenseField(placeFn); return; }
    this.wk.entrants.forEach((id, k) => {
      const r = RIVAL_BY_ID[id];
      // 耐久レースの決勝：ライバルも燃料が減る（満タンでスタート）
      const endu = this.phase === 'race' && (this.wk.endurance || this.arcFuel); // ARCADE の「燃料 ON」も
      const tank = CARS[r.car].tank || 50;
      // 耐久でないとき：本編はライバルにも 45〜85% の燃料を積ませ、重さだけ効かせる（減らない＝ガス欠しない。B9）。
      // ARCADE の燃料 OFF は自分と同じ（満タンのまま減らない）
      const fuel = endu ? { liters: tank, tank } : this.wk.arcade ? null : { liters: rivalFuel(tank, k), tank };
      const bst = this.wk.arcade?.boost || 0; // ARCADE の上位の Lv：ライバルが目安に届かない分の上乗せ（data/arcade.js の arcadeBoost）
      const e = this.session.addCar({ carId: r.car, equipped: this.rivalParts(r), setup: r.setup || null, color: r.color, name: r.name, fuel, specFn: this.wk.invite ? (sp) => this.wk.invite.spec(id, sp) : bst > 0 ? (sp) => boostSpec(sp, bst) : null });
      if (fuel) e.car.fuelRate = endu ? 1 : 0;
      e.id = id;
      const p = placeFn(k);
      e.car.place(p.x, p.z, p.h, 0);
      e.ai = new RacePlanAI(e.car, this.path, boostSkill(r.skill, bst), { margin: boostMargin(r.margin, bst), planS: boostPlanS(bst), rid: r.id, calm: r.calm, hazard: true, racecraft: this.phase === 'race' }); // 決勝：ペースのばらつき・ミス・スタートの反応（A4）
      this.cars.push(e);
    });
  }

  // ライセンス試験の相手：全車 GR86 レース仕様・上級 AI・燃料満タン（燃料・タイヤは減る）。シグナル消灯まではブレーキで止めておく
  addLicenseField(placeFn) {
    const T = licenseTest(this.wk), def = this.mine;
    this.wk.entrants.forEach((id, k) => {
      const f = FIELD_BY_ID[id], tank = CARS[def.carId].tank || 50;
      const e = this.session.addCar({ carId: def.carId, equipped: { ...def.equipped, tire: 'tire_race_m' }, setup: null, color: f.color, name: f.name, fuel: { liters: T.raceFuel ?? tank, tank } });
      prepLicenseCar(e.car, T);
      e.id = id;
      const p = placeFn(k);
      e.car.place(p.x, p.z, p.h, 0);
      e.ai = new RaceAI(e.car, this.path, f.skill, { level: 'pro', margin: 0.8, plan: false });
      e.aiOverride = () => { if (this.state !== 'grid') return false; e.car.input = { throttle: 0, brake: 1, steer: 0 }; return true; };
      this.cars.push(e);
    });
  }

  // ---------- ハブ（セッションの合間） ----------
  enterHub() {
    const g = this.game, wk = this.wk;
    g.audio.playBgm('town');
    const sp = this.path.posAt(PIT_S, -2.5);
    this.P.car.place(sp.x, sp.z, sp.h, 0);
    this.session.frozen = true; this.session.controlsEnabled = false;
    if (g.rig.mode !== 'gallery') g.rig.mode = 'chase';
    this.showHub();
  }

  showHub() {
    const g = this.game, wk = this.wk;
    const items = [];
    const go = (phase) => g.transition(() => g.setMode(new RaceWeekendMode(g, { wk, phase })));
    if (!wk.done.practice && !wk.done.qualify) {
      items.push({ label: `プラクティス（${SESSION_LEN.practice / 60}分）を走る`, sub: 'コースとセッティングの確認。ライバル7台も同時に走行', action: () => go('practice') });
      items.push({ label: 'プラクティスを省略', action: () => { wk.done.practice = true; this.refreshHub(); } });
    } else if (!wk.done.qualify) {
      items.push({ label: `予選（${SESSION_LEN.qualify / 60}分）を走る`, sub: 'ベストラップの順に決勝のグリッドが決まる', action: () => go('qualify') });
      items.push({ label: wk.invite ? '予選を省略（2番手スタート）' : '予選を省略（最後尾スタート）', sub: wk.invite ? '招待選手の枠：いちばん速い相手の、すぐ後ろから。先頭から出たいときは、予選で上回る（1周で終えてもよい）' : 'ライバルは予選を走ります', action: () => { wk.guest = !!wk.invite; wk.qualify = this.simulateWhole('qualify'); wk.done.qualify = true; this.refreshHub(); } });
    } else {
      if (wk.endurance) items.push({ label: `決勝（${enduName(wk)}）スタート`, sub: `スタンディングスタート。${wk.endurance.min}分たってトップがコントロールラインを通過したらチェッカー。燃料が足りなければピットインして給油`, action: () => go('race') });
      else items.push({ label: `決勝（${RACE_FORMAT[wk.layout.course.circuit].laps}周）スタート`, sub: 'スタンディングスタート。シグナル消灯でスタート', action: () => go('race') });
    }
    items.push(...tireChangeItems(g, this.mine, () => this.refreshHub(), { free: !!wk.arcade })); // レーシングタイヤの交換（ピット）
    items.push({ label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECU', action: () => this.openSetting(() => this.refreshHub()) });
    items.push({ label: '棄権して街へ戻る', sub: '参加費は戻りません', action: () => this.leave('レースを棄権した') });
    const box = panel(`${wk.layout.course.name}　${wk.endurance ? `${enduName(wk)}　` : ''}${CLASSES.find((c) => c.id === wk.cls).name}`,
      el('div', { class: 'hint' }, `プラクティス：${wk.done.practice ? (wk.practice ? '走行済み' : '省略') : '—'}　／　予選：${wk.done.qualify ? (wk.qualify?.player != null ? '走行済み' : wk.guest ? '省略（2番手）' : '省略（最後尾）') : '—'}　／　燃料 ${this.mine.fuel.toFixed(1)}L${PART_BY_ID[this.mine.equipped.tire]?.race || this.mine.tireLife?.[this.mine.equipped.tire] ? `　／　タイヤ ${tireLifeText(tireLife(this.mine, this.mine.equipped.tire))}` : ''}`),
      this.standingsTable(wk.qualify || wk.practice, wk.qualify ? '予選結果（決勝グリッド）' : wk.practice ? 'プラクティス結果' : 'エントリー'));
    const dlg = el('div', { class: 'screen dialog' }, box);
    const menu = new Menu(g, items);
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
    this.hubDlg = { dlg, menu };
  }

  refreshHub() { if (this.hubDlg) { this.game.input.pressed.clear(); this.hubDlg.menu.destroy(); this.hubDlg.dlg.remove(); } this.showHub(); }

  // ベストラップの表（times: { id: best|null }）。null のときはエントリー一覧
  standingsTable(times, title) {
    const ids = ['player', ...this.wk.entrants];
    const order = times ? this.order(times) : ids;
    const best = times ? Math.min(...order.map((id) => times[id] ?? 1e9)) : null;
    return el('div', {}, el('div', { class: 'lbl' }, title),
      el('table', { class: 'rec-table' }, el('tr', {}, el('th', {}, '#'), el('th', {}, 'ドライバー'), el('th', {}, '車'), el('th', {}, 'ベスト'), el('th', {}, '差')),
        ...order.map((id, i) => el('tr', { class: id === 'player' ? 'best' : '' }, el('td', {}, String(i + 1)), el('td', {}, this.nameOf(id), times ? '' : calmTag(RIVAL_BY_ID[id]?.calm)), el('td', {}, this.carOf(id)),
          el('td', { class: 'hl' }, times ? fmtTime(times[id]) : ''), el('td', {}, times && times[id] != null && i > 0 ? `+${(times[id] - best).toFixed(3)}` : '')))));
  }

  // ベストラップ順（タイムなしは後ろ。プレイヤーがタイムなしなら最後尾）
  order(times) {
    const ids = ['player', ...this.wk.entrants];
    ids.sort((a, b) => (times[a] ?? 1e9 + (a === 'player' ? 1 : 0)) - (times[b] ?? 1e9 + (b === 'player' ? 1 : 0)));
    if (this.wk.guest && times.player == null) { ids.splice(ids.indexOf('player'), 1); ids.splice(1, 0, 'player'); } // 招待レースで予選を省略：2番手（街の道では最後尾から届かない）
    return ids;
  }

  // ライバルのセッション全体を見積もる（省略したとき）
  simulateWhole(kind) {
    const res = { player: null };
    for (const id of this.wk.entrants) {
      const ref = this.rivalRef(id) || this.path.length / 40;
      const laps = simSession(id, ref, SESSION_LEN[kind]);
      res[id] = laps.length ? Math.min(...laps) : null;
    }
    return res;
  }

  // ---------- 時間制セッション（プラクティス・予選） ----------
  enterTimed() {
    const g = this.game, path = this.path, L = path.length;
    g.audio.playBgm('battle');
    const Q = this.phase === 'qualify' ? (this.qStart = lastCornerStart(path, this.P.car.spec)) : null; // 予選：最終コーナーから走行中の速さで始める
    const sp = path.posAt(PIT_S, -2.5);
    this.P.car.place(sp.x, sp.z, sp.h, 0);
    // ライバルはコース上に間隔を空けて配置（それぞれコントロールラインを通過した周から計測）
    const s0 = (k) => ((Q ? Q.s : PIT_S) + (L * (k + 1)) / 8) % L; // 0〜L。予選は自分の位置から等間隔
    this.addRivals((k) => path.posAt(s0(k), 0));
    this.trk = new Map();
    for (const e of this.cars) this.trk.set(e, { tr: new LapTracker(path, e === this.P ? PIT_S : s0(this.cars.indexOf(e) - 1) - L), laps: [] });
    this.remain = SESSION_LEN[this.phase];
    this.endT = null;
    this.state = 'run';
    this.sectorFlash = '';
    this.session.resetRule = null;
    this.rulesOn = !this.wk.license && !this.wk.spectate && (this.game.settings.raceRules ?? 'std') !== 'off';
    this.hud.flash(PHASE_NAME[this.phase], 2.2, `${this.wk.layout.name}　${this.remain / 60}分`);
    if (Q) {
      for (const e of this.cars) warmCar(e.car);
      for (const e of this.cars) if (e !== this.P && e.ai?.profile) { const pr = path.project(e.car.x, e.car.z), q = path.posAt(pr.s, path.lineOff?.[pr.i] || 0); e.car.place(q.x, q.z, q.h, Math.min(e.ai.profile[pr.i], 30) * 0.9); } // ライバルも走っている状態から
      this.rollFromCorner();
    }
  }

  // 予選：最終コーナーの入口から、曲がれる速さで走り出す（1 周目の計測が、止まった所からの助走にならない）。3 秒のカウントの間は全車を止めておき、GO で動き出す
  rollFromCorner() {
    const g = this.game, path = this.path, L = path.length, P = this.P;
    let s = this.qStart.s;
    const gap = (e) => { let d = path.project(e.car.x, e.car.z).s - s; if (d < -L / 2) d += L; if (d > L / 2) d -= L; return d; };
    for (let k = 0; k < 6 && this.cars.some((e) => e !== P && gap(e) > -30 && gap(e) < 45); k++) s -= 25; // ほかの車が近くにいるときは、手前へずらす
    const i = path.project(path.posAt(s, 0).x, path.posAt(s, 0).z).i, q = path.posAt(s, path.lineOff?.[i] || 0);
    P.car.place(q.x, q.z, q.h, this.qStart.vAt(i)); warmCar(P.car);
    const tr = this.trk.get(P).tr;
    tr.dist = s - L; tr.prevS = null; tr.hint = -1; tr.started = false; tr.sector = 0; tr.curSectors = []; tr.lap = 0;
    this.trk.get(P).lapOff = false;
    this.session.syncModels(); g.rig.reset();
    this.roll = new Countdown(g, this.hud, () => { this.roll = null; });
  }

  updateTimed(dt) {
    const g = this.game;
    if (this.state === 'run') this.remain -= dt;
    if (this.state === 'run' && this.remain <= 0) {
      this.remain = 0; this.endT = this.t; this.state = 'checker';
      this.hud.flash('CHECKER', 2.2, '走行中の周を終えるとセッション終了');
    }
    if (this.state === 'checker' && !this.trk.get(this.P).tr.started) { this.endTimed(false); return; } // アウトラップ中（チェッカーのあとにやり直した場合も）ならそのまま終了
    for (const [e, o] of this.trk) {
      const tr = o.tr;
      const ev = tr.update(e.car, this.t);
      if (!tr.started && tr.dist >= 0) { if (this.endT == null) { tr.start(this.t); tr.dist = 0; tr.prevS = null; } }
      // 走路外を走った周は無効（A5。レース規則がオフ以外）
      if (e === this.P && this.rulesOn && tr.started && offTrack(this, e)) o.lapOff = true;
      if (ev && ev.type === 'lap' && e === this.P && o.lapOff) {
        o.lapOff = false;
        this.hud.flash(fmtTime(ev.time), 1.8, 'INVALID（走路外を走った周）');
        if (this.state === 'checker') this.endTimed(false);
        continue;
      }
      if (ev && ev.type === 'lap') {
        // チェッカー後に始めた周は数えない
        const startT = this.t - ev.time;
        if (this.endT == null || startT <= this.endT) { o.laps.push(ev.time); if (e === this.P) { recordCircuitLap(this.game.story, this.wk.layout.key, ev.time, this.mine, this.phase, this.P.car.spec.pwr); recordCircuitAvg(this.game.story, this.wk.layout.key, o.laps, this.mine); } }
        if (e === this.P) { this.hud.flash(fmtTime(ev.time), 1.8, ev.time === Math.min(...o.laps) ? 'BEST LAP' : `LAP ${o.laps.length}`); if (this.state === 'checker') this.endTimed(false); }
        else if (this.endT != null) tr.started = false; // ライバルもチェッカーで終了
      }
    }
    this.timedHud();
  }

  // 時間制セッションの HUD（時計・順位）
  timedHud() {
    const tr = this.trk.get(this.P).tr;
    const cur = tr.started ? this.t - tr.lapStart : 0, out = this.phase === 'qualify' ? `最終コーナー ${this.qStart.right ? '右 →' : '← 左'}` : 'OUT LAP';
    const mm = Math.floor(this.remain / 60), ss = Math.floor(this.remain % 60);
    this.hud.tc.innerHTML = `<div class="lap">${PHASE_NAME[this.phase]}　${this.state === 'run' ? `残り <b>${mm}:${String(ss).padStart(2, '0')}</b>` : '<b>CHECKER</b>'}</div><div class="time">${tr.started ? fmtTime(cur) : out}</div>`;
    const times = this.bestTimes();
    const order = this.order(times).slice(0, 8);
    const best = times[order[0]];
    this.hud.tr.innerHTML = `<div class="lbl tag">${PHASE_NAME[this.phase]} 順位</div><div class="laps standings">${order.map((id, i) => `<div class="${id === 'player' ? 'best' : ''}">${i + 1}. ${this.nameOf(id)} ${times[id] != null ? (i ? `+${(times[id] - best).toFixed(3)}` : fmtTime(times[id])) : '--'}</div>`).join('')}</div>`;
    this.hud.tl.innerHTML = `<div class="who">${this.wk.layout.name}</div><div class="hint">${PHASE_NAME[this.phase]}　Esc：順位・セッション終了</div>`;
  }

  bestTimes() {
    const res = {};
    for (const [e, o] of this.trk) res[e.id] = o.laps.length ? Math.min(...o.laps) : null;
    return res;
  }

  // セッション終了。early=true：時間を残して終えた（残り時間はライバルの走行を見積もる）
  endTimed(early) {
    if (this.state === 'done') return;
    const g = this.game, wk = this.wk;
    this.state = 'done';
    const before = this.bestTimes();
    const times = { ...before };
    const improved = [];
    if (early && this.remain > 0) {
      for (const [e, o] of this.trk) {
        if (e === this.P) continue;
        const ref = this.rivalRef(e.id) || (o.laps.length ? Math.min(...o.laps) : this.path.length / 40);
        const laps = simSession(e.id, ref, this.remain);
        if (laps.length) { const b = Math.min(...laps); if (times[e.id] == null || b < times[e.id]) { times[e.id] = b; improved.push(e.id); } }
      }
    }
    const beforeOrder = this.order(before), afterOrder = this.order(times);
    wk[this.phase] = times;
    wk.done[this.phase] = true;
    if (this.phase === 'qualify') wk.done.practice = true;
    this.session.controlsEnabled = false;
    this.session.coastBrake = 0.6;
    const pPos = afterOrder.indexOf('player') + 1;
    const note = improved.length ? `セッション終了後、${improved.map((id) => this.nameOf(id)).join('・')} がタイムを更新${beforeOrder.indexOf('player') !== afterOrder.indexOf('player') ? `（あなたは ${beforeOrder.indexOf('player') + 1}位 → ${pPos}位）` : ''}` : '';
    const box = panel(`${PHASE_NAME[this.phase]} 結果`,
      el('div', { class: 'reward' }, times.player != null ? `${pPos}位　ベスト ${fmtTime(times.player)}` : 'タイムなし'),
      note ? el('div', { class: 'hint' }, note) : el('span'),
      this.standingsTable(times, this.phase === 'qualify' ? '決勝グリッド' : '順位'));
    const dlg = el('div', { class: 'screen dialog result' }, box);
    const menu = new Menu(g, [{ label: '次へ', action: () => { menu.destroy(); dlg.remove(); g.transition(() => g.setMode(new RaceWeekendMode(g, { wk, phase: 'hub' }))); } }]);
    box.appendChild(menu.root);
    setTimeout(() => { if (g.mode === this) g.ui.appendChild(dlg); }, 900);
  }

  // ---------- 決勝 ----------
  enterRace() {
    const g = this.game, wk = this.wk, path = this.path;
    g.audio.playBgm('battle');
    this.endu = wk.endurance || null;
    this.streetKeep = !!(this.endu && g.story && !wk.spectate && !wk.arcade && !wk.license); // 耐久のストリートタイヤの減りをガレージの車に残す
    this.dur = this.endu ? this.endu.min * 60 : 0;
    // 燃料計：耐久・ピット作業のある試験だけ常に。スプリントでは残りが少ないときだけ（A14）
    { const T = wk.license ? licenseTest(wk) : null; this.fuelHud = !!(this.endu || this.arcFuel || T?.minStops || T?.aiPit || T?.raceFuel != null); this.hud.noFuel = !this.fuelHud; }
    // ARCADE の条件：夜（ライセンス試験の夜間走行と同じ描画）
    if (wk.arcade?.cond?.night) this.night = new Night(g.world.scene, 1);
    this.flag = false; // 耐久：チェッカーが出た
    this.laps = this.endu ? 9999 : wk.laps || RACE_FORMAT[wk.layout.course.circuit].laps;
    // 耐久：カケルの体力とぶつけたときの損傷（physics/driver.js）。観戦・ARCADE は無し
    if (this.endu && !wk.spectate && !wk.arcade) {
      const c = (this.cond = newCond());
      this.session.fatigueFilter = (car, dt) => fatigueFilter(c, car, dt, this.raceT);
      this.onPitRepair = () => { if (c.dmg > 0.005) { repairDamage(c, this.P.car); this.hud.flash('修理', 1.2, '損傷を直した'); } };
    }
    // 観戦：予選はライバルもノアも見積もり（ノアは基準ラップと腕前のばらつき）
    if (wk.spectate && !wk.qualify) { const q = this.simulateWhole('qualify'); q.player = Math.min(...simSession('noa', wk.spectate.ref, SESSION_LEN.qualify)); wk.qualify = q; }
    const grid = wk.grid ? [...wk.grid] : this.order(wk.qualify || {}); // ARCADE：グリッド順は設定画面で決めたもの
    this.grid = grid;
    // スタート位置：いきなりコーナーにならない所（実在サーキットは元のスタートライン。街のコースなどはずらすことがある）。周回・順位はここから数える
    const S0 = raceStartS(path);
    this.startS = S0;
    const hw = Math.min(...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => path.hw[path.posAt(S0 - 10 - k * 8).i]));
    const lat = Math.max(1.2, Math.min(2.8, hw - 1.6));
    const slot = (k) => ({ s: -10 - k * 8, lat: (k % 2 ? 1 : -1) * lat }); // 2列の千鳥グリッド（ポールはイン側）。s は S0 からの距離
    const pk = grid.indexOf('player');
    const ps = slot(pk), pp = path.posAt(S0 + ps.s, ps.lat);
    this.P.car.place(pp.x, pp.z, pp.h, 0);
    const rivalSlot = wk.entrants.map((id) => grid.indexOf(id));
    this.addRivals((k) => { const s = slot(rivalSlot[k]); return path.posAt(S0 + s.s, s.lat); });
    this.trk = new Map();
    for (const e of this.cars) { const k = grid.indexOf(e.id); this.trk.set(e, { tr: new LapTracker(path, slot(k).s), laps: [], finish: null }); }
    this.rlog = new RaceLog(grid); // 振り返り（H8）：周ごとの順位とペナルティの周
    // 耐久・ライセンス試験の模擬レース（aiPit）：ライバルのピットイン（給油・タイヤ）。ボックスはガレージの列に割り振る
    const LTp = wk.license ? licenseTest(wk) : null;
    // ARCADE の「タイヤの摩耗」：OFF は全車減らない。ON はストリートタイヤも減る（レーシングタイヤは温度・摩耗の計算どおり）
    if (wk.arcade) for (const e of this.cars) { e.car.tireWearK = wk.arcade.cond?.wear ? 1 : 0; if (wk.arcade.cond?.wear && !e.car.rt) e.car.sw = new StreetWear(); }
    // 耐久レース（第五部より前はストリートタイヤ）：全車のストリートタイヤも減る（B9。1時間で1回替えるくらい。レーシングタイヤは温度・摩耗の計算どおり）
    // プレイヤーの車（ストーリー）：ガレージの車のタイヤの残り（rec.tireLife。レーシングタイヤと同じ置き場所）をそのまま使う＝レースの減り・ピットで替えた新品がガレージに残る（第5段階 B9）
    else if (this.endu) for (const e of this.cars) if (!e.car.rt) e.car.sw = new StreetWear(e === this.P && this.streetKeep ? tireLife(this.mine, this.mine.equipped.tire) : null);
    // ARCADE の燃料 ON の積み込み「X周分」（B12 #15）：全車、車ごとの燃費の見積もり（data/arcade.js の fuelPerLapEst）で X周分＋0.3L。
    // 給油できない（ピットロードの無い）コースは満タン
    if (this.arcFuel && path.C.pit) {
      const X = wk.arcade.cond.fuelLaps || 0;
      for (const e of this.cars) {
        const f = e.car.fuel; if (!f) continue;
        e.fuelEst = fuelPerLapEst(e === this.P ? this.mine.carId : RIVAL_BY_ID[e.id].car, e.car.spec, path.length);
        f.liters = fuelLoad(X, e.fuelEst, f.tank);
      }
      if (X) this.fuelNote = `燃料 ${fuelLoadName(X)}（${this.P.car.fuel.liters.toFixed(1)}L・1周 約${this.P.fuelEst.toFixed(1)}L）`;
    }
    const arcPit = !!(wk.arcade && (this.arcFuel || wk.arcade.cond?.wear)); // ARCADE：燃料 ON・タイヤの摩耗 ON ならライバルもピットに入る
    if ((this.endu || LTp?.aiPit || arcPit) && path.C.pit) {
      const P = path.C.pit;
      this.cars.forEach((e) => {
        if (e === this.P) return;
        const k = wk.entrants.indexOf(e.id);
        const pit = new AIPit(path, e, P.boxes[0] + (P.boxes[1] - P.boxes[0]) * AI_BOX[k % AI_BOX.length]);
        e.pit = pit;
        // ピット戦略（給油・タイヤ交換・燃費走行。aipit.js の EnduStrategy）：耐久と ARCADE の燃料 ON
        if ((this.endu && !LTp?.aiPit) || arcPit) e.strat = new EnduStrategy(e, k, { perLapEst: e.fuelEst || null, wear: this.endu ? null : !!wk.arcade?.cond?.wear, grid: { pos: grid.indexOf(e.id) + 1, n: this.cars.length } }); // 作戦（引っ張り・早めのピット・温存）は id とグリッドで決まる
        const hold = e.aiOverride; // シグナル消灯までブレーキ（ライセンス試験）
        e.aiOverride = (dt, others) => (hold ? hold(dt, others) : false) || pit.update(dt, others) || (e.strat?.save && this.trk.get(e)?.finish == null ? saveDrive(e, dt, others) : false);
      });
      // ARCADE の「X周分」の積み込み：1周目の終わりに入らないと足りない車は、スタート前に決めておく
      if (arcPit) for (const e of this.cars) if (e.strat) e.strat.onLap({ lapsLeft: this.laps, pos: grid.indexOf(e.id) + 1, n: this.cars.length, start: true });
    }
    // 国内の耐久レース：ピットでセカンドドライバーのゼロと交代できる（第一部でゼロに勝ってから。ARCADE・ライセンス試験は除く）
    if (this.endu && !wk.license && !wk.arcade && g.story && zeroDefeated(g.story) && path.C.pit) this.setupZeroChange();
    // ノアのレースの観戦：ノア（AI）が走る
    if (wk.spectate) { this.P.ai = new RacePlanAI(this.P.car, path, wk.spectate.skill, { margin: 0.9, rid: 'noa', hazard: true }); this.P.car.auto = true; this.ff = 1; } // AI はシフトを操作しないので AT（共通設定が MT だと1速のままだった）
    this.session.frozen = true; this.session.controlsEnabled = false;
    if (wk.license) {
      this.session.frozen = false; this.session.controlsEnabled = true; this.pen = new RacePenalty(this);
      this.myStops = 0; this.onPitService = () => { this.myStops++; }; // E-10：ピットストップの義務（自分のピット作業の回数）
    } // ライセンス試験：シグナル消灯前に動けばフライング
    else if (!wk.spectate && RACE_RULES[g.settings.raceRules ?? 'std']) this.pen = new RacePenalty(this, { mode: 'time', rules: RACE_RULES[g.settings.raceRules ?? 'std'] }); // 本編のレース：走路外・接触・黄旗はタイム加算（A5）
    this.session.resetRule = 'battle';
    this.session.onResetDenied = () => this.hud.flash('', 1.2, 'リセットは10km/h以下で使用できます');
    this.state = 'grid';
    this.raceT = 0;
    this.lightT = 0;
    this.goAt = 5.6 + 0.3 + Math.random() * 0.9; // 5灯点灯後、0.3〜1.2秒で消灯
    this.hud.flash(wk.license ? `${wk.license.testId} 模擬レース` : wk.spectate ? `${wk.spectate.short}の決勝` : '決勝', 2, `${wk.layout.name}　${this.endu ? enduName(wk) : `${this.laps}LAP`}　グリッド ${pk + 1}番手${this.fuelNote ? `　${this.fuelNote}` : ''}`);
    g.world.setSignal?.(0);
    // 中断セーブからの再開
    if (wk.license && wk.license.resume) {
      restoreRace(this, wk.license.resume);
      wk.license.resume = null;
      for (const [e, o] of this.trk) if (e.strat) e.strat.rebase(o.perLap); // ピット戦略の測り直しの基準を、再開した時点の燃料・タイヤに
      this.state = 'race';
      this.hud.flash('再開', 2, `LAP ${this.trk.get(this.P).tr.lap + 1}/${this.laps}`);
    }
  }

  updateRace(dt) {
    const g = this.game, s = this.session, wk = this.wk;
    if (this.state === 'grid') {
      this.lightT += dt;
      const n = Math.max(0, Math.min(5, Math.floor(this.lightT - 0.6)));
      if (n !== this.lights) { this.lights = n; g.world.setSignal?.(n); if (n > 0) { g.audio.beep(520, 0.15, 0.2); this.hud.flash('●'.repeat(n) + '○'.repeat(5 - n), 1.1); } }
      if (this.lightT >= this.goAt) {
        this.state = 'race'; g.world.setSignal?.(0);
        s.frozen = false; s.controlsEnabled = this.dqT == null && !wk.spectate; // フライングで失格が決まっていれば操作させない
        for (const [, o] of this.trk) o.tr.start(0);
        this.hud.flash('GO!', 1.0); g.audio.beep(1200, 0.4, 0.3);
      }
    }
    if (this.state === 'race' || this.state === 'finish') this.raceT += dt;
    if (this.cond && this.state === 'race') this.condStep(dt);
    if (this.pen && this.state !== 'finish' && this.state !== 'result' && this.dqT == null) this.pen.update(dt, this.state === 'grid');
    if (this.pen && this.rlog) this.rlog.watchPen(this.pen, Math.max(1, (this.trk.get(this.P)?.tr.lap || 0) + 1)); // いま走っている周に付ける
    // ライセンス試験：ペナルティが1つでもあれば不合格なので、その時点で失格にして結果へ（最後まで走らせない）
    if (this.pen && this.wk.license && this.pen.list.length && this.dqT == null && this.state !== 'result') {
      this.dqT = 2.5;
      this.hud.flash('DISQUALIFIED', 2.5, `失格：${this.pen.list[0]}`);
      s.controlsEnabled = false; s.frozen = false;
    }
    if (this.dqT != null && this.state !== 'result') { this.dqT -= dt; if (this.dqT <= 0) { this.showRaceResult(true); return; } }
    for (const [e, o] of this.trk) {
      const ev = o.tr.update(e.car, this.raceT);
      // 通過記録（走行距離 → 時刻）。実際のタイム差を出すため、4m ごとに記録
      if ((this.state === 'race' || this.state === 'finish') && o.finish == null) {
        const h = o.hist || (o.hist = []);
        if (!h.length || o.tr.dist > h[h.length - 2] + 4) h.push(o.tr.dist, this.raceT);
      }
      if (ev && ev.type === 'lap' && this.state !== 'grid') {
        o.laps.push(ev.time);
        if (o.finish == null && this.rlog) this.rlog.lap(e.id, this.raceOrder().findIndex((x) => x.e === e) + 1); // ゴール後のクールダウンの周は数えない
        if (e === this.P && o.finish == null && !wk.arcade) { recordCircuitLap(this.game.story, this.wk.layout.key, ev.time, this.mine, 'race', this.P.car.spec.pwr); recordCircuitAvg(this.game.story, this.wk.layout.key, o.laps, this.mine); }
        if (this.endu && o.finish == null) { this.enduLap(e, o, ev.time); if (e === this.P) this.zeroStintLap(o); }
        else if (o.finish == null && e.pit) { if (wk.license) this.licPitLap(e, o); else if (wk.arcade) this.arcadeFuelLap(e, o); }
        if (o.finish == null && (this.endu ? this.flag : o.tr.lap >= this.laps)) {
          o.finish = this.raceT;
          o.finLaps = o.tr.lap;
          if (e === this.P) this.playerFinished();
          else if (e.ai) e.ai.boost = 0.75; // クールダウン
        } else if (e === this.P && o.finish == null) this.lapFlash(o, ev.time, this.endu ? (this.raceT >= this.dur ? 'FINAL LAP' : `LAP ${o.tr.lap + 1}　残り ${fmtMS(this.dur - this.raceT)}`) : o.tr.lap === this.laps - 1 ? 'FINAL LAP' : `LAP ${o.tr.lap + 1}/${this.laps}`);
      }
    }
    if (this.state === 'finish') {
      this.finishWait -= dt;
      const allDone = [...this.trk.values()].every((o) => o.finish != null);
      if (allDone || this.finishWait <= 0) this.showRaceResult();
    }
    // HUD
    const rank = this.raceOrder();
    const pi = rank.findIndex((x) => x.e === this.P);
    const po = this.trk.get(this.P);
    const lap = Math.min(this.laps, Math.max(1, po.tr.lap + 1));
    if (this.endu) {
      const left = this.dur - this.raceT;
      this.hud.tc.innerHTML = `<div class="lap">${this.flag ? '<b>CHECKER</b>' : left > 0 ? `残り <b>${fmtMS(left)}</b>` : '<b>FINAL LAP</b>'}　LAP ${Math.max(1, po.tr.lap + 1)}</div><div class="time">${fmtTime(this.raceT)}</div>${this.lapTimesHtml(po)}`;
    } else this.hud.tc.innerHTML = `<div class="lap">LAP <b>${this.state === 'grid' ? 1 : lap}</b>/${this.laps}</div><div class="time">${fmtTime(this.raceT)}</div>${this.lapTimesHtml(po)}`;
    const myD = po.tr.dist;
    // タイム差：前の車がいまの後ろの車の位置を通過してからの経過時間（自車の速さで変わらない実際の差）。
    // 記録がまだない（スタート直後でグリッドの前の位置をまだ誰も通っていない）ときは距離の差から見込んだ秒（表の単位は秒にそろえる）
    const gapOf = (x) => {
      if (x.o.finish != null && po.finish != null) return `${(x.o.finish - po.finish >= 0 ? '+' : '−')}${Math.abs(x.o.finish - po.finish).toFixed(1)}s`;
      const d = x.o.tr.dist - myD, ahead = d >= 0;
      if (this.endu && Math.abs(d) >= this.path.length) { const n = Math.floor(Math.abs(d) / this.path.length); return `${ahead ? '−' : '+'}${n}Lap`; }
      const t = ahead ? passTime(x.o.hist, myD) : passTime(po.hist, x.o.tr.dist);
      if (t == null) { // 記録がまだない（スタート直後）：距離÷速い方の車の速さの見込み。レースの経過時間を越えるうちは意味がないので '--'
        const est = Math.abs(d) / Math.max(8, Math.abs(this.P.car.vu), Math.abs(x.e.car?.vu || 0));
        return est >= this.raceT ? '--' : `${ahead ? '−' : '+'}${est.toFixed(1)}s`;
      }
      return `${ahead ? '−' : '+'}${Math.max(0, this.raceT - t).toFixed(1)}s`;
    };
    // 順位の変化（スタートから3秒以降）：光と音で知らせる
    if (this.state === 'race' && this.raceT > 3 && this.lastPi != null && pi !== this.lastPi) { this.posFx = { t: 1.2, up: pi < this.lastPi }; this.game.audio.beep(pi < this.lastPi ? 1180 : 330, 0.12, 0.12); }
    this.lastPi = pi;
    if (this.posFx) { this.posFx.t -= dt; if (this.posFx.t <= 0) this.posFx = null; }
    // すぐ後ろのライバルが白熱した（AI が前の車を追ってペースを上げている。ai_race.js の HEAT_*）：1 レースに 1 度だけ知らせる
    // 順位表の「白熱」も、この 1 台だけ（1.5 秒以内）：全員に付けると、ほとんどの車にずっと付いたままで意味が無かった
    const bk = rank[pi + 1]?.e, hotE = this.state === 'race' && this.raceT > 20 && bk?.ai?.bHeat > 0.9 && !bk.pit?.active && Math.abs(parseFloat(gapOf(rank[pi + 1]).slice(1))) <= 1.5 ? bk : null;
    if (!this.hotTold && hotE) { this.hotTold = true; this.hud.flash('白熱！', 2, `${this.nameOf(bk.id)}がペースを上げてきた（順位表の「白熱」）。ミスも増えている`); }
    // 順位表：トップと自分の前後2台だけ（台数が少なければ全部）。間は「…」
    const show = rank.map((x, i) => i === 0 || Math.abs(i - pi) <= 2 || rank.length <= 6);
    const rows = [];
    rank.forEach((x, i) => {
      if (!show[i]) { if (show[i - 1]) rows.push('<div class="skip">…</div>'); return; }
      rows.push(`<div class="${x.e === this.P ? 'best' : ''}">${i + 1}. ${this.nameOf(x.e.id)}${x.e.pit?.active ? ` <span class="behind">${x.e.pit.label}</span>` : x.e.strat?.save ? ' <span class="behind">燃費走行</span>' : x.e.strat?.label && this.endu ? ` <span class="hint">${x.e.strat.label}</span>` : ''}${x.e === hotE ? ' <span class="hot">白熱</span>' : ''}${x.e === this.P ? '' : ((g) => ` <span class="${g[0] === '+' ? 'behind' : 'ahead'}">${g}</span>`)(gapOf(x))}${x.o.finish != null ? ' 🏁' : ''}</div>`);
    });
    this.hud.tr.innerHTML = `<div class="pos ${pi === 0 ? 'p1' : 'p2'}${this.posFx ? (this.posFx.up ? ' gain' : ' lose') : ''}">P${pi + 1}<small>/${this.cars.length}</small></div><div class="laps standings">${rows.join('')}</div>`;
    if (wk.license) {
      const T = licenseTest(wk), rt = this.P.car.rt;
      this.hud.tl.innerHTML = `<div class="who">${T.id} ${T.name}　<span>${wk.license.name}</span></div><div>${T.short || T.pass}</div><div class="hint">${this.fuelHud ? `燃料 ${this.P.car.fuel ? this.P.car.fuel.liters.toFixed(1) : '--'}L　` : ''}タイヤ ${rt ? `${(Math.min(...rt.life) * 100).toFixed(0)}%` : '--'}　走路外 警告 ${Math.min(3, this.pen.warn)}/3　ペナルティ ${this.pen.list.length}${T.minStops ? `　ピット ${this.myStops || 0}/${T.minStops}` : ''}${this.endu ? `　残り ${fmtMS(Math.max(0, this.dur - this.raceT))}` : ''}</div>${this.cond ? `<div class="hint">${condText(this.cond)}</div>` : ''}<div class="hint">Esc：ポーズ（中断セーブ／リタイア）</div>`;
    } else if (wk.spectate) this.hud.tl.innerHTML = `<div class="who">${this.wk.layout.name}　決勝</div><div class="lic-hudflag f-blue">観戦中：${wk.spectate.name}（${wk.spectate.carName}）${this.ff > 1 ? `　早送り ×${this.ff}` : ''}</div><div class="hint">F：早送り（×1・×3・×6）　Esc：ポーズ／結果までスキップ</div>`;
    else this.hud.tl.innerHTML = `<div class="who">${wk.arcade?.label ? `<span>${wk.arcade.label}</span>　` : ''}${wk.arcade?.boost > 0 ? `<span>上乗せ +${wk.arcade.boost.toFixed(1)}段（出力・軽量化）</span>　` : ''}${this.wk.layout.name}　${this.endu ? enduName(wk) : '決勝'}</div>${this.pen?.yellowNow ? '<div class="lic-hudflag f-yellow">黄旗：追い越し禁止</div>' : ''}${this.pen?.mode === 'time' && (this.pen.warn || this.pen.time) ? `<div class="hint">走路外 警告 ${Math.min(this.pen.warn, this.pen.warnMax)}/${this.pen.warnMax}${this.pen.time ? `　ペナルティ <b>+${this.pen.time}秒</b>` : ''}</div>` : ''}${this.stint ? `<div class="lic-hudflag f-blue">ゼロ走行中${['none', 'wait'].includes(this.P.pit?.state) ? '（早送り）' : '（ピット）'}</div>` : ''}<div class="hint">Esc：ポーズ／${this.stint ? 'ピットイン指示' : 'リタイア'}${this.endu || this.arcFuel ? `　燃料 ${this.P.car.fuel ? this.P.car.fuel.liters.toFixed(1) : '--'}L` : ''}</div>${this.cond ? `<div class="hint">${condText(this.cond)}</div>` : ''}`;
  }

  // 周のタイムの表示。自己ベスト（このレースの中）を更新したら BEST LAP と音
  lapFlash(o, time, sub) {
    const best = o.laps.length > 1 && time <= Math.min(...o.laps.slice(0, -1));
    if (best) this.game.audio.beep(1320, 0.18, 0.12);
    this.hud.flash(fmtTime(time), 1.6, best ? `BEST LAP　${sub}` : sub);
    if (best) this.hud.msg.classList.add('best'); else this.hud.msg.classList.remove('best');
  }

  // 順位：ゴールした車はゴール順、走行中は走行距離順
  raceOrder() {
    if (this.endu) {
      // 耐久：周回数の多い順。同じ周回数ならチェッカーを受けた車が前（受けた順）、走行中は走行距離順
      const laps = (o) => (o.finish != null ? o.finLaps : o.tr.lap);
      const fin = (o) => (o.finish != null ? 1 : 0);
      return [...this.trk.entries()].map(([e, o]) => ({ e, o })).sort((a, b) => laps(b.o) - laps(a.o) || fin(b.o) - fin(a.o)
        || (fin(a.o) && fin(b.o) ? a.o.finish - b.o.finish : b.o.tr.dist - a.o.tr.dist));
    }
    return [...this.trk.entries()].map(([e, o]) => ({ e, o })).sort((a, b) => {
      if (a.o.finish != null || b.o.finish != null) return (a.o.finish ?? 1e9) - (b.o.finish ?? 1e9) || b.o.tr.dist - a.o.tr.dist;
      return b.o.tr.dist - a.o.tr.dist;
    });
  }

  // ライセンス試験の模擬レース（test.aiPit）：ライバルは 1 回ピットへ。入る周は車ごとにばらす（from〜from+span-1 周目を走り終えたら、次の周の終わりに入る）。
  // 給油はゴールまでの分（ここまでの 1 周あたりの量 ×1.08 ＋1L）。4台に1台はタイヤを替えない（給油だけ）
  licPitLap(e, o) {
    const T = licenseTest(this.wk), A = T?.aiPit, pit = e.pit, f = e.car.fuel;
    if (!A || !f || pit.stops > 0 || pit.state !== 'none') return;
    const k = Math.max(0, this.wk.entrants.indexOf(e.id));
    if (o.tr.lap < A.from + ((k * 2) % A.span)) return;
    const used = (T.raceFuel ?? f.tank) - f.liters, perLap = used / Math.max(1, o.tr.lap);
    const liters = Math.min(f.tank - f.liters, Math.max(2, (this.laps - o.tr.lap) * perLap * 1.08 + 1 - f.liters));
    pit.request(liters, k % 4 === 3 ? null : { compound: 'medium' });
  }

  // ARCADE の「燃料 ON」「タイヤの摩耗 ON」：ライバルのピット戦略（aipit.js の EnduStrategy。残りの周回で給油・タイヤ交換（摩耗 ON のとき）・燃費走行を決める）
  arcadeFuelLap(e, o) {
    if (!e.strat) return;
    const pos = this.raceOrder().findIndex((x) => x.e === e) + 1;
    e.strat.onLap({ lapsLeft: this.laps - o.tr.lap, pos, n: this.cars.length });
  }

  // 耐久：コントロールラインの通過ごと。チェッカー（時間後にトップが通過）と、ライバルの給油の判断
  enduLap(e, o, lapTime) {
    if (!this.flag && this.raceT >= this.dur && this.raceOrder()[0].e === e) {
      this.flag = true;
      this.hud.flash('CHECKERED FLAG', 2.2, `${this.nameOf(e.id)}がチェッカーを受けました`);
    }
    const pit = e.pit, f = e.car.fuel;
    if (!pit || !f || this.flag) return;
    // ライセンス試験の耐久（E-10）：ライバルもピットストップの義務を守る（入る周は車ごとにばらす）
    const LT = this.wk.license ? licenseTest(this.wk) : null;
    if (LT?.minStops && pit.stops < LT.minStops && pit.state === 'none') {
      const k = this.wk.entrants.indexOf(e.id);
      if (o.tr.lap >= 3 + (k * 5) % 6) { pit.request(Math.max(2, Math.min(f.tank - f.liters, 12))); return; }
    }
    // 給油・タイヤ交換・燃費走行（aipit.js の EnduStrategy。B9）。残りの周回は残り時間 ÷ 最近3周のいちばん速いラップ＋1（ピットに入った周で少なく見積もらない）
    if (!e.strat) return;
    const lt = o.laps.length ? Math.min(...o.laps.slice(-3)) : lapTime;
    const lapsLeft = Math.max(0, this.dur - this.raceT) / Math.max(20, lt) + 1;
    const pos = this.raceOrder().findIndex((x) => x.e === e) + 1;
    e.strat.onLap({ lapsLeft, pos, n: this.cars.length });
    o.perLap = e.strat.perLap; // 中断セーブ（license/race.js）が保存する
  }

  // 耐久：体力（カケルが運転中は減る・ゼロが走っている間は戻る）と、壁に当たったときの損傷
  condStep(dt) {
    const c = this.cond, P = this.P;
    if (this.stint) restStamina(c, dt);
    else if (!P.pit?.active && !this.pitStop?.active) {
      const before = c.sta;
      drainStamina(c, dt, P.car);
      if (before >= 60 && c.sta < 60) this.hud.flash('疲れてきた', 2, '体力 60% 未満：操作が遅れる。ゼロと交代すると戻る');
      if (before >= 25 && c.sta < 25) this.hud.flash('体力の限界', 2, '手元が震える。早く交代を');
    }
    const dv = P.impactDv || 0; P.impactDv = 0;
    const add = this.stint ? 0 : hitDamage(c, P.car, dv);
    if (add > 0.01) this.hud.flash('DAMAGE', 1.2, `損傷 ${Math.round(c.dmg * 100)}%（グリップ低下。ピットで直る）`);
  }

  // 左のタイム表示の下：いまの周のラップ・前の周・ベスト
  lapTimesHtml(po) {
    if (this.state === 'grid' || !po.tr.started) return '';
    const cur = po.finish != null ? null : this.raceT - po.tr.lapStart, last = po.laps.length ? po.laps[po.laps.length - 1] : null, best = po.laps.length ? Math.min(...po.laps) : null;
    return `<div class="laptimes">${cur != null ? `<div>ラップ <b>${fmtTime(cur)}</b></div>` : ''}${last != null ? `<div>前周 ${fmtTime(last)}${last === best ? ' <span class="best">BEST</span>' : ''}</div>` : ''}${best != null && last !== best ? `<div>ベスト ${fmtTime(best)}</div>` : ''}</div>`;
  }

  // ---------- ゼロとの交代（国内の耐久レース） ----------
  // ピットのメニューで「交代：ゼロが n周」→ ゼロ（AI）が走り、その周回は早送り。n周走ると自分のピットボックスに戻ってカケルに交代。
  // 「ゴールまで」ならチェッカーはゼロが受ける（結果のセリフが変わる）
  setupZeroChange() {
    this.pitChangeOptions = () => {
      const o = this.trk.get(this.P), lt = o.laps.length ? o.laps.reduce((a, b) => a + b, 0) / o.laps.length : 120;
      const left = Math.max(1, Math.ceil(Math.max(0, this.dur - this.raceT) / Math.max(20, lt)));
      const out = [];
      for (let n = 1; n < left && n <= 30; n++) out.push({ laps: n, label: `交代：ゼロが ${n}周`, sub: 'ゼロの周回は早送り。走り終えるとピットに戻ってカケルに交代' });
      out.push({ laps: 9999, label: '交代：ゼロがゴールまで', sub: `残り 約${left}周。チェッカーはゼロが受ける` });
      return out;
    };
    this.onPitService = (job) => { if (job.change) this.startZeroStint(job.change); };
  }
  startZeroStint(laps) {
    const P = this.P, o = this.trk.get(P), s = this.session;
    const pit = new AIPit(this.path, P, this.pitStop.boxS);
    // ピットボックスから出るところから AIPit が運転する（出口まで制限速度 → 合流したら RaceAI）
    pit.state = 'exit'; pit.u = pit.uBox; pit.u0 = pit.uBox; pit.off0 = 0; pit.vr = 0; pit.lk = -1;
    // ゼロが戻ってきてピットボックスに止まったら、そこでカケルに交代（作業はカケルのピットメニューで選ぶ）
    pit.onArrive = () => { if (!this.stint?.due) return false; this.endZeroStint(); return true; };
    this.stintAuto = P.car.auto; P.car.auto = true; // ゼロは自動で変速する（共通設定が MT でも）
    // ゼロの評価（スケジュールの行動で伸びる）：スピード → 目標速度、バトル → 他車との横の余裕、安定性・安全性 → コーナーでのミス
    const R = teamRatings(this.game.story).find((m) => m.name === 'ゼロ').v;
    P.ai = new RacePlanAI(P.car, this.path, 0.97, { ...teammateAIOpts(R), hazard: true });
    P.ai.mistakeRate = teammateMistakeRate(R);
    P.pit = pit; P.aiOverride = (dt, others) => pit.update(dt, others);
    this.stint = { target: o.tr.lap + laps, toEnd: laps >= 9999, due: false };
    this.pitStop.off = true; this.pitStop.state = 'none'; this.hud.prompt.textContent = '';
    s.controlsEnabled = false;
    this.hud.flash('ゼロ', 1.6, laps >= 9999 ? 'ゴールまでゼロが走る（早送り）' : `ゼロが ${laps}周（早送り）`);
  }
  // ゼロの周回の終わり：ピットボックスでカケルに交代。そのままピットメニュー（タイヤ・給油・もう一度ゼロに交代）を開く
  endZeroStint() {
    const P = this.P, ps = this.pitStop, s = this.session;
    this.stint = null;
    P.ai = null; P.pit = null; P.aiOverride = null;
    for (const k of ['aiProf', 'aiPace', 'aiMrg']) delete P.car[k]; // ほかの車の AI が、カケルの走りをゼロの計画の速さで見ないように
    this.session.applySettings(); // 変速（AT/MT）を共通設定に戻す
    ps.off = false; ps.zeroIn = true; // 作業時間にドライバー交代の分を足す
    ps.coast = s.coastBrake; s.coastBrake = 1; s.controlsEnabled = false;
    P.car.input = { throttle: 0, brake: 1, steer: 0 };
    ps.state = 'menu';
    this.hud.flash('DRIVER CHANGE', 1.6, 'カケルの番：タイヤ・給油を選ぶ');
    this.game.audio.beep(1100, 0.2, 0.2);
    ps.openMenu();
  }
  // ポーズメニューの「ピットイン指示」：ゼロを次にピットへ戻す（その周の終わりに入る）
  callZeroIn() {
    const S = this.stint;
    if (!S || S.due) return;
    S.due = true; S.toEnd = false;
    if (this.P.pit.state === 'none') this.P.pit.request(0, { change: 1 });
    this.hud.flash('PIT IN', 1.6, 'ゼロに無線：次の周でピットイン');
  }
  zeroStintLap(o) {
    const S = this.stint;
    if (!S || S.toEnd || S.due || o.tr.lap < S.target) return;
    S.due = true;
    if (this.P.pit.state === 'none') this.P.pit.request(0, { change: 1 });
  }

  // 本編のレースのペナルティ（秒）をゴールタイムに足す（1回だけ）
  applyPenTime() {
    const o = this.trk.get(this.P);
    if (this.pen?.mode !== 'time' || !this.pen.time || this.penApplied || o.finish == null) return;
    o.finish += this.pen.time; this.penApplied = true;
  }

  playerFinished() {
    const g = this.game;
    if (this.stint) { this.zeroFinished = true; this.stint = null; this.P.aiOverride = null; this.P.pit = null; this.pitStop.off = false; } // チェッカーはゼロ
    this.applyPenTime();
    this.P.car.auto = true; // クールダウン走行は AI が運転する（MT でも変速する）
    this.state = 'finish';
    this.finishWait = 30;
    const pos = this.raceOrder().findIndex((x) => x.e === this.P) + 1;
    this.hud.flash(pos === 1 ? 'WINNER!' : `P${pos}`, 2.5, this.wk.spectate ? `${this.wk.spectate.short} FINISH` : 'FINISH');
    g.audio.beep(pos === 1 ? 1320 : 880, 0.5, 0.3);
    // ゴール後はAIでクールダウン走行
    this.session.controlsEnabled = false;
    if (this.wk.spectate) this.ff = Math.max(this.ff, 3); // ノアのゴール後は、残りの車のゴールまで早送り
    this.P.ai = new (this.wk.license ? RaceAI : RacePlanAI)(this.P.car, this.path, 0.8, { level: 'mid', hazard: true }); // プレイヤーの車は AI レベルの設定に関係なく標準
    this.P.ai.boost = 0.75;
  }

  // ライセンス試験の結果：順位でメダル（GOLD 1位・SILVER 3位以内・BRONZE 6位以内）。ペナルティが1つでもあれば不合格
  showLicenseResult(retired) {
    const g = this.game, wk = this.wk, st = g.story, T = licenseTest(wk);
    clearSuspend(st);
    const rank = this.raceOrder(), pos = retired ? null : rank.findIndex((x) => x.e === this.P) + 1;
    const po = this.trk.get(this.P);
    const reasons = [];
    if (retired) reasons.push(this.dqT != null ? '失格（ペナルティ）' : 'リタイア');
    else if (pos > T.medal.bronze) reasons.push(`${pos}位（${T.medal.bronze}位以内が必要）`);
    const stopsNg = !retired && T.minStops && (this.myStops || 0) < T.minStops;
    if (stopsNg) reasons.push(`ピットストップ ${this.myStops || 0}回（${T.minStops}回以上が必要）`);
    reasons.push(...this.pen.list.map((x) => `ペナルティ：${x}`));
    const pass = !retired && pos <= T.medal.bronze && !this.pen.list.length && !stopsNg;
    const res = { pass, value: pass ? pos : null, reasons: pass ? [] : reasons, detail: { t: +this.raceT.toFixed(3), maxV: 0, laps: po.laps.map((x) => +x.toFixed(3)), hits: 0 }, incident: !pass && this.pen.list.length > 0, stats: { pos, pen: this.pen.list.length, warn: this.pen.warn } };
    const prev = testRec(st, T.id)?.best ?? null, prevOld = bestOld(T, testRec(st, T.id));
    const out = recordResult(st, T, res);
    const rows = [
      el('tr', {}, el('th', {}, '結果'), el('td', {}, pass ? `合格　${pos}位${out.medal ? `　${MEDAL_NAME[out.medal]}` : ''}` : `不合格　${reasons.join(' / ')}`)),
      el('tr', {}, el('th', {}, '走路外走行'), el('td', {}, `${this.pen.warn}回（3回までは警告）`)),
      T.minStops ? el('tr', {}, el('th', {}, 'ピットストップ'), el('td', {}, `${this.myStops || 0}回（${T.minStops}回以上が必要）`)) : null,
      po.laps.length ? el('tr', {}, el('th', {}, 'ベストラップ'), el('td', {}, fmtTime(Math.min(...po.laps)))) : null,
      prev != null ? el('tr', {}, el('th', {}, '自己ベスト'), el('td', {}, `${prev}位${prevOld ? '（旧ルール）' : ''}`)) : null,
    ];
    const grants = [];
    for (const sid of out.granted || []) { const S = grantInfo(sid); grants.push(el('div', { class: 'lic-grant' }, `${S.name} 取得！`, S.unlock ? el('div', { class: 'hint' }, `解放：${S.unlock}`) : null)); }
    if (out.title) grants.push(el('div', { class: 'lic-grant' }, `隠し称号「${HIDDEN_TITLE}」を獲得！`));
    const table = el('table', { class: 'rec-table' }, el('tr', {}, el('th', {}, '#'), el('th', {}, 'ドライバー'), el('th', {}, 'タイム'), el('th', {}, 'ベストラップ')),
      ...rank.map((x, i) => el('tr', { class: x.e === this.P ? 'me' : '' }, el('td', {}, String(i + 1)), el('td', {}, this.nameOf(x.e.id)), el('td', {}, this.dqT != null ? (x.e === this.P ? 'DSQ' : '--') : x.o.finish != null && !(retired && x.e === this.P) ? `${fmtTime(x.o.finish)}${x.o.estimated ? '*' : ''}` : 'DNF'), el('td', {}, x.o.laps.length ? fmtTime(Math.min(...x.o.laps)) : '--'))));
    const box = panel(`${T.id}　${T.name}`, el('div', { class: 'lic-result ' + (pass ? 'ok' : 'ng') }, pass ? '合格' : '不合格'), el('table', { class: 'lic-table' }, ...rows), triesBox(st, T), ...grants, table);
    const dlg = el('div', { class: 'screen dialog result license' }, box);
    const close = () => { menu.destroy(); dlg.remove(); };
    const menu = new Menu(g, [
      { label: 'ライセンスセンターへ', action: () => { close(); this.toCenter = true; this.leave('ライセンスセンター'); } },
      { label: '街へ戻る', action: () => { close(); this.leave('サーキットから戻りました'); } },
    ], { onBack: () => { close(); this.toCenter = true; this.leave('ライセンスセンター'); } });
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
  }

  showRaceResult(retired = false) {
    if (this.state === 'result') return;
    const g = this.game, wk = this.wk, st = g.story;
    this.state = 'result';
    // まだ走っている車は、ここまでの平均ペースでゴールまでの時間を見積もる
    // （耐久：時間が終わったあと最初にコントロールラインを通過する時刻と、そのときの周回数）
    const L = this.path.length, total = this.laps * L;
    for (const [e, o] of this.trk) {
      if (o.finish != null || (retired && e === this.P)) continue;
      const pace = Math.max(5, o.tr.dist / Math.max(1, this.raceT));
      if (this.endu) {
        const dEnd = o.tr.dist + pace * Math.max(0, this.dur - this.raceT);
        o.finLaps = Math.max(o.tr.lap + 1, Math.floor(dEnd / L) + 1);
        o.finish = this.raceT + Math.max(0, o.finLaps * L - o.tr.dist) / pace;
      } else o.finish = this.raceT + Math.max(0, total - o.tr.dist) / pace;
      o.estimated = true;
    }
    if (retired) this.trk.get(this.P).finish = null;
    if (wk.license) { this.showLicenseResult(retired); return; }
    if (!retired) this.applyPenTime();
    const fl = (o) => (o.finish == null ? -1 : o.finLaps ?? 0);
    const rows = [...this.trk.entries()].map(([e, o]) => ({ e, o })).sort((a, b) => (this.endu ? fl(b.o) - fl(a.o) : 0) || (a.o.finish ?? 1e9) - (b.o.finish ?? 1e9));
    const pos = retired ? null : rows.findIndex((x) => x.e === this.P) + 1;
    const prize = pos && wk.money ? wk.money.prize[pos - 1] : 0;
    if (!wk.story && !wk.arcade && !wk.spectate) { // 本編のレース・ノアのレースの観戦は賞金・戦績に数えない
      st.money += prize;
      const key = `${wk.layout.key}_${wk.cls}${wk.endurance ? `_e${wk.endurance.min}` : ''}`;
      st.raceRecords ||= {};
      const rec = (st.raceRecords[key] ||= { best: 99, wins: 0, starts: 0 });
      rec.starts++;
      if (pos) { rec.best = Math.min(rec.best, pos); if (pos === 1) rec.wins++; }
      logTeamEvent(g, { kind: 'race', win: pos === 1, pos, n: rows.length, grid: (this.grid?.indexOf('player') ?? -1) + 1 || null, pen: this.pen?.list.length || 0, layout: wk.layout.key, endu: wk.endurance?.min || null, zero: !!this.zeroFinished });
    }
    const inviteNote = wk.onResult?.({ pos, n: rows.length, rows, path: this.path, spec: this.P.car.spec, equipped: this.mine.equipped, nameOf: (id) => this.nameOf(id) }) || null; // 関西遠征の招待レース（kansai.js）：勝ちの記録と、結果の一言・助言
    // 本編のレース：賞金・チームの記録には入れず、称号の累計（戦数・優勝・表彰台・上げた順位・耐久の完走）にだけ数える（第6段階）
    if (wk.story && !wk.arcade && !wk.spectate && g.story) countTitleEvent(g, { kind: 'race', story: 1, win: pos === 1, pos, n: rows.length, grid: (this.grid?.indexOf('player') ?? -1) + 1 || null, pen: this.pen?.list.length || 0, layout: wk.layout.key, endu: wk.endurance?.min || null });
    // ライセンス：国内A取得後の完走を「国内公認レース参戦」に数える
    const licGranted = !wk.arcade && !wk.spectate && g.story ? recordRaceFinish(st, { layout: wk.layout.key, pos }) : [];
    // ARCADE（B12）：カップの1戦の結果（リタイアは0ポイント）と、コースのメダル（ライバル7台を自動で選んだレースとカップのレースだけ。Lv ごと）
    const cup = wk.arcade?.cup || null;
    if (cup && !wk.arcade.counted) { addCupResult(cup, rows.filter((x) => x.o.finish != null).map((x) => x.e.id), rows.filter((x) => x.o.finish == null).map((x) => x.e.id)); wk.arcade.counted = true; }
    if (wk.arcade && !cup && pos && !wk.arcade.finCounted) { countArcade('singleFinish', wk.layout.key); wk.arcade.finCounted = true; } // 遊んだ回数（B12 #16）
    const medal = wk.arcade?.medalLv && pos ? medalOf(pos) : null;
    const newBest = medal ? recordArcade('course', wk.layout.key, wk.arcade.medalLv, pos, { car: this.mine.carId }) : false;
    const arcNote = wk.arcade ? `${cup ? `　+${racePoints(pos)}ポイント` : ''}${medal ? `　${medal.name}メダル（Lv${wk.arcade.medalLv}）${newBest ? '　記録更新！' : ''}` : ''}` : '';
    this.session.controlsEnabled = false;
    const win = rows[0].o.finish, winLaps = rows[0].o.finLaps;
    // タイムの欄：耐久は周回数と差（周回遅れは +n Lap）
    const timeCell = (x, i) => {
      if (x.o.finish == null) return 'リタイア';
      const star = x.o.estimated ? '*' : '';
      if (!this.endu) return i === 0 ? fmtTime(x.o.finish) : `+${(x.o.finish - win).toFixed(3)}${star}`;
      if (i === 0) return `${x.o.finLaps}周 ${fmtTime(x.o.finish)}${star}`;
      const dl = winLaps - x.o.finLaps;
      return `${x.o.finLaps}周 ${dl > 0 ? `+${dl} Lap` : `+${(x.o.finish - win).toFixed(3)}`}${star}`;
    };
    const penNote = this.pen?.mode === 'time' && this.pen.list.length ? el('div', { class: 'hint' }, `ペナルティ +${this.pen.time}秒（ゴールタイムに加算）：${this.pen.list.join('／')}`) : null;
    const table = el('table', { class: 'rec-table' }, el('tr', {}, el('th', {}, '#'), el('th', {}, 'ドライバー'), el('th', {}, '車'), el('th', {}, 'タイム'), el('th', {}, 'ベストラップ'), el('th', {}, wk.money ? '賞金' : cup ? 'ポイント' : '')),
      ...rows.map((x, i) => el('tr', { class: x.e === this.P ? 'best' : '' },
        el('td', {}, x.o.finish == null ? 'DNF' : String(i + 1)), el('td', {}, this.nameOf(x.e.id)), el('td', {}, this.carOf(x.e.id)),
        el('td', { class: 'hl' }, timeCell(x, i)),
        el('td', {}, x.o.laps.length ? fmtTime(Math.min(...x.o.laps)) : '--'),
        el('td', {}, x.o.finish == null ? (cup ? '0' : '') : wk.money ? fmtMoney(wk.money.prize[i]) : cup ? `+${racePoints(i + 1)}` : ''))));
    // 本編：beat（話の相手）より前でゴールすれば成功。無ければ完走で成功
    const beat = wk.story?.eq.drive.beat || null;
    const beatPos = beat ? (() => { const i = rows.findIndex((x) => x.e.id === beat); return i >= 0 && rows[i].o.finish != null ? i + 1 : null; })() : null;
    const storyOk = !!pos && (!beat || !beatPos || pos < beatPos);
    const box = panel(wk.spectate ? `${wk.spectate.short}のレース — 決勝 結果` : wk.arcade?.label ? `${wk.arcade.label} — 決勝 結果` : wk.story ? `本編 ${wk.story.eq.id} — 決勝 結果` : this.endu ? `${enduName(wk)} — 決勝 結果` : '決勝 結果',
      el('div', { class: 'reward' }, pos ? `${wk.spectate ? `${wk.spectate.short} ` : ''}${pos}位${pos === 1 ? '　優勝！' : ''}${wk.spectate ? `　賞金 ${fmtMoney(prize)}（参戦資金）` : wk.story ? (beat ? (storyOk ? `　${this.nameOf(beat)}に先着！` : `　${this.nameOf(beat)}に届かず`) : '　完走！') : wk.arcade ? arcNote : `　賞金 ${fmtMoney(prize)}`}` : `リタイア${cup ? '　0ポイント' : ''}`),
      ...licGranted.map((id) => el('div', { class: 'reward' }, `${grantInfo(id).name} 達成！（ライセンスセンター）`)));
    // 振り返り（H8）：結果の表・周ごとのラップ・順位の推移・勝った人との区間の差のタブ
    const tabs = this.reviewTabs(rows, el('div', {}, table, ...(penNote ? [penNote] : []), el('div', { class: 'hint' }, this.endu ? '* はチェッカーを受ける前の車のペースから見積もった周回数・タイム' : '* はゴール前の車のペースから見積もったタイム')));
    box.appendChild(tabs.root);
    if (inviteNote) box.insertBefore(inviteNote, tabs.root);
    // 優勝したら相棒のゼロが一緒に喜ぶ（本編のレース・ARCADE は除く）
    const cheer = pos === 1 && !wk.story && !wk.arcade && !wk.spectate ? zeroCheer(st, this.endu ? (this.zeroFinished ? 'endu_zero' : 'endu') : 'race') : null;
    if (cheer) box.insertBefore(cheer, box.children[2] || null);
    const dlg = attachSpeaker(el('div', { class: 'screen dialog result' }, box));
    const menu = new Menu(g, wk.spectate
      ? [{ label: '週の結果へ', action: () => { menu.destroy(); dlg.remove(); wk.spectate.done({ pos, classN: rows.length }); this.leave(`${wk.spectate.short}のレース ${pos ? `${pos}位` : 'リタイア'}`); } }]
      : cup
      ? [{ label: cupDone(cup) ? 'カップの最終結果へ' : 'カップの順位表へ', sub: `${CUP_BY_ID[cup.id].name}　${cup.idx}/${CUP_BY_ID[cup.id].races.length}戦 終了`, action: () => { menu.destroy(); dlg.remove(); this.leave(); } }]
      : wk.arcade
      ? [
        { label: 'もう一度（同じ条件で）', action: () => { menu.destroy(); dlg.remove(); countArcade('singleStart', wk.layout.key); g.transition(() => g.setMode(new RaceWeekendMode(g, { wk: { ...wk, done: {}, arcade: { ...wk.arcade, finCounted: false } }, phase: 'race' }))); } },
        wk.arcade.backTop ? { label: 'ARCADE の入口に戻る', sub: 'シングルレース・カップ戦を選ぶ', action: () => { menu.destroy(); dlg.remove(); this.leave(); } } : { label: 'レース設定に戻る', sub: 'コース・周回数・ライバルを変える', action: () => { menu.destroy(); dlg.remove(); this.leave(); } },
      ]
      : wk.story
      ? [{ label: storyOk ? '次へ' : '結果を閉じる', action: () => { menu.destroy(); dlg.remove(); if (storyOk) eqDriveDone(g, wk.story, beat ? `${pos}位　${this.nameOf(beat)}（${beatPos ? `${beatPos}位` : 'リタイア'}）に先着！` : `初参戦　${pos}位で完走`); else eqFailDialog(g, wk.story, !pos ? `リタイアしました。${beat ? `${this.nameOf(beat)}より前でゴールする` : '完走'}が条件です。` : `${pos}位。${this.nameOf(beat)}（${beatPos}位）に先着できなかった…`, () => g.transition(() => g.setMode(new RaceWeekendMode(g, { wk, phase: 'race' })))); } }]
      : [{ label: '街へ戻る', action: () => { menu.destroy(); dlg.remove(); this.leave(pos ? `決勝 ${pos}位　賞金 ${fmtMoney(prize)}` : 'リタイア…'); } }]);
    { const md = menu.destroy.bind(menu); menu.destroy = () => { tabs.destroy(); md(); }; } // タブのキーの受け付けも一緒に外す
    box.appendChild(menu.root);
    setTimeout(() => { if (g.mode === this) g.ui.appendChild(dlg); }, retired ? 0 : 1200);
  }

  // ---------- 決勝の振り返り（第6段階 H8） ----------
  // rows：結果の順（{ e, o }）。first：「結果」タブの中身
  reviewTabs(rows, first) {
    const me = rows.find((x) => x.e === this.P), log = this.rlog;
    const myLaps = me?.o.laps || [], mySec = me?.o.tr.sectors || [];
    const best = myLaps.length ? Math.min(...myLaps) : null;
    const win = rows[0], ref = win && win.e !== this.P ? win : rows[1] || null; // 区間の差の相手：優勝者（自分が優勝なら2位）
    const sg = (v) => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(3)}`;
    const evText = (lap) => (log ? log.eventsOn(lap) : []).map((x) => el('span', { class: x.kind === 'pen' ? 'rv-pen' : 'rv-warn' }, x.kind === 'pen' ? `ペナルティ：${x.text}` : x.text));
    const penLaps = log ? [...new Set(log.events.filter((x) => x.kind === 'pen').map((x) => x.lap))] : [];
    const noData = (t) => el('div', { class: 'hint' }, t);
    const lapsTab = () => {
      if (!myLaps.length) return noData('記録された周がありません（1周目の途中でリタイア）');
      const winLaps = win?.o.laps || [];
      return el('div', { class: 'rv-scroll' },
        el('table', { class: 'rec-table rv-table' },
          el('tr', {}, el('th', {}, '周'), el('th', {}, 'ラップ'), el('th', {}, 'S1'), el('th', {}, 'S2'), el('th', {}, 'S3'), el('th', {}, '順位'), el('th', {}, win && win.e !== this.P ? `${this.nameOf(win.e.id)}（優勝）` : 'ベストとの差'), el('th', {}, '出来事')),
          ...myLaps.map((t, i) => {
            const pos = log?.pos.player?.[i + 1], prev = log?.pos.player?.[i];
            const mv = pos != null && prev != null && pos !== prev ? el('small', { class: pos < prev ? 'rv-up' : 'rv-down' }, pos < prev ? ` ▲${prev - pos}` : ` ▼${pos - prev}`) : null;
            return el('tr', { class: t === best ? 'best' : '' }, el('td', {}, String(i + 1)), el('td', { class: 'hl' }, fmtTime(t), t === best ? el('small', {}, ' BEST') : null),
              ...[0, 1, 2].map((k) => el('td', {}, mySec[i]?.[k] != null ? mySec[i][k].toFixed(2) : '--')),
              el('td', {}, pos != null ? `${pos}位` : '--', mv),
              el('td', {}, win && win.e !== this.P ? (winLaps[i] != null ? fmtTime(winLaps[i]) : '--') : sg(t - best)),
              el('td', {}, ...evText(i + 1)));
          })),
        i1note());
    };
    const i1note = () => el('div', { class: 'hint' }, `1周目はグリッドの位置からの時間。順位はコントロールラインを通過した瞬間の順位${penLaps.length ? `。ペナルティが付いた周：${penLaps.map((l) => `${l}周目`).join('・')}` : ''}`);
    const chartTab = () => {
      // 結果の列：タイムのペナルティを足したあとの順位（リタイアは無し）
      const series = rows.map((x, i) => ({ name: this.nameOf(x.e.id), pos: log?.pos[x.e.id] || [], fin: x.o.finish != null ? i + 1 : null, me: x.e === this.P, win: i === 0 }));
      const wrap = el('div', { class: 'rv-chart-wrap', html: positionChartSvg(series, rows.length, penLaps) });
      const g0 = log?.pos.player?.[0], fin = me && me.o.finish != null ? rows.indexOf(me) + 1 : null, gain = g0 != null && fin ? g0 - fin : 0;
      return el('div', {}, wrap, el('div', { class: 'hint' }, `赤：${this.wk.spectate ? this.wk.spectate.short : 'あなた'}　黄：優勝者　▲：ペナルティが付いた周　点線：最後の周の通過順 → 結果（タイムのペナルティ込み）${g0 != null ? `　グリッド ${g0}番手 → ${fin ? `${fin}位（${gain > 0 ? `${gain}つ上げた` : gain < 0 ? `${-gain}つ落とした` : '変わらず'}）` : 'リタイア'}` : ''}`));
    };
    const gapTab = () => {
      if (!ref) return noData('比べる相手がいません');
      const G = sectorGaps(mySec, ref.o.tr.sectors);
      if (!G.length) return noData('比べられる周がありません');
      const W = worstSector(G), who = this.nameOf(ref.e.id);
      const cell = (r, k) => el('td', {}, el('span', { class: r.gap[k] > 0 ? 'rv-behind' : 'rv-ahead' }, sg(r.gap[k])), el('small', { class: r.d[k] > 0.005 ? 'rv-down' : r.d[k] < -0.005 ? 'rv-up' : '' }, ` (${sg(r.d[k])})`));
      return el('div', {},
        el('div', { class: 'hint' }, `${who}（${ref === win ? '優勝' : '2位'}）との差：各区間の終わりを通過した時刻の差（+ は遅れ。タイムのペナルティは含まない）。かっこはその区間で広がった（+）／縮めた（−）差。1周目の S1 はグリッドの位置の差も含む`),
        el('div', { class: 'rv-scroll' }, el('table', { class: 'rec-table rv-table' },
          el('tr', {}, el('th', {}, '周'), el('th', {}, 'S1'), el('th', {}, 'S2'), el('th', {}, 'S3')),
          ...G.map((r) => el('tr', {}, el('td', {}, String(r.lap)), ...[0, 1, 2].map((k) => (r.gap[k] != null ? cell(r, k) : el('td', {}, '--'))))))),
        W ? el('div', { class: 'reward rv-sum' }, W.lost > 0 ? `いちばん差を広げられた区間：S${W.k + 1}（合計 ${sg(W.lost)}秒）　S1 ${sg(W.sum[0])}・S2 ${sg(W.sum[1])}・S3 ${sg(W.sum[2])}` : `どの区間でも ${who}より速かった（S1 ${sg(W.sum[0])}・S2 ${sg(W.sum[1])}・S3 ${sg(W.sum[2])}）`) : null);
    };
    return reviewTabs(this.game, [
      { id: 'result', name: '結果', body: () => first },
      { id: 'laps', name: 'ラップ', body: lapsTab },
      { id: 'pos', name: '順位の推移', body: chartTab },
      { id: 'gap', name: '区間の差', body: gapTab },
    ]);
  }

  // ---------- 共通 ----------
  drawMap() {
    this.hud.drawMap(this.cars.map((e) => ({ x: e.car.x, z: e.car.z, h: e.car.h, self: e === this.P, color: this.wk.license ? fieldColor(e.id) : this.wk.arcade ? MAP_COLORS.fresh : rivalMapColor(this.game.story, e.id) })).reverse());
  }

  update(dt) {
    const g = this.game;
    if (this.paused) return;
    if (g.input.hitCode('Escape') && this.dqT == null && (this.state === 'run' || this.state === 'checker' || this.state === 'race' || this.state === 'grid')) { this.pause(); return; }
    if (this.roll) { // 予選の走り出しのカウント：全車・時計を止めておく
      this.roll.update(dt); this.timedHud(); g.rig.update(dt, this.P.model, this.P.car); this.session.updateAudio(this.P); this.hud.update(dt); this.hud.drawTach(this.P.car);
      this.drawMap();
      return;
    }
    this.t += dt;
    if (this.phase !== 'hub' && g.story) g.story.playtime = (g.story.playtime || 0) + dt;
    this.session.update(dt);
    if (this.pitStop && this.state !== 'grid') this.pitStop.update(dt);
    if (this.phase === 'race') this.updateRace(dt);
    else if (this.phase !== 'hub') this.updateTimed(dt);
    // ゼロが走っている間は早送り（ピットロードを出てから、ピットに戻ってくるまで。全部の車を同じだけ進める）
    for (let k = 0; k < 5 && this.stint && ['none', 'wait'].includes(this.P.pit?.state) && this.state === 'race'; k++) { this.session.update(dt); this.updateRace(dt); }
    // ノアのレースの観戦：F で早送り
    if (this.wk.spectate && this.phase === 'race') {
      if (g.input.hitCode('KeyF')) { this.ff = this.ff === 1 ? 3 : this.ff === 3 ? 6 : 1; this.hud.flash('', 0.8, this.ff > 1 ? `早送り ×${this.ff}` : '等速'); }
      for (let k = 1; k < this.ff && ['grid', 'race', 'finish'].includes(this.state); k++) { this.session.update(dt); this.updateRace(dt); }
    }
    if (g.input.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (g.input.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, this.P.model, this.P.car);
    this.session.updateAudio(this.P);
    this.hud.update(dt);
    this.hud.drawTach(this.P.car);
    this.drawMap();
  }

  pause() {
    const g = this.game;
    this.paused = true;
    const resume = () => { this.paused = false; };
    if (this.phase === 'race' && this.wk.license) {
      const T = licenseTest(this.wk);
      pauseMenu(g, `${T.id} ${T.name}`, [
        { label: '再開', action: resume },
        { label: '中断セーブして街へ戻る', sub: `レースの状態を保存します。ライセンスセンターの ${T.id} から続きを走れます`, disabled: this.state !== 'race' || (this.pitStop && this.pitStop.state !== 'none'), action: () => { this.paused = false; suspendRace(this); saveGame(g.story); this.state = 'result'; this.leave('レースを中断しました（ライセンスセンターから再開できます）'); } },
        { label: 'リタイア', sub: '不合格になります', action: () => { this.paused = false; this.showRaceResult(true); } },
      ], resume);
      return;
    }
    if (this.phase === 'race' && this.wk.spectate) {
      pauseMenu(g, `${this.wk.spectate.short}の決勝（観戦）`, [
        { label: '再開', action: resume },
        { label: `早送り：${this.ff > 1 ? `×${this.ff}` : '等速'}`, sub: 'F キーでも切り替えられる（×1・×3・×6）', action: () => { this.ff = this.ff === 1 ? 3 : this.ff === 3 ? 6 : 1; resume(); } },
        { label: '結果までスキップ', sub: 'ここからゴールまでは、それぞれの車の基準ラップ（腕前のばらつき・ミス込み）から見積もる', action: () => { this.paused = false; this.skipToEnd(); } },
      ], resume);
      return;
    }
    if (this.phase === 'race') {
      const S = this.stint;
      pauseMenu(g, '決勝', [
        { label: '再開', action: resume },
        // ARCADE（第6段階 H6）：同じ条件（車・コース・周回数・ライバル・グリッド・走る条件）でスタートからやり直す。カップは同じ戦を走り直す
        ...(this.wk.arcade ? [{ label: 'リスタート（同じ条件）', sub: this.wk.arcade.cup ? 'このレースをスタートからやり直す（カップの順位はそのまま）' : 'スタートからやり直す', action: () => { const wk = this.wk; if (!wk.arcade.cup) countArcade('singleStart', wk.layout.key); g.transition(() => g.setMode(new RaceWeekendMode(g, { wk: { ...wk, done: {}, arcade: { ...wk.arcade, finCounted: false } }, phase: 'race' }))); } }] : []),
        ...(S ? [{ label: 'ピットイン指示', sub: S.due ? 'ゼロはピットへ戻る途中です' : 'ゼロを次にピットへ戻す（ピットロードの入口を過ぎていれば次の周）。止まったらカケルに交代して、タイヤ・給油を選べる', disabled: !!S.due, action: () => { resume(); this.callZeroIn(); } }] : []),
        { label: 'リタイア', sub: this.wk.arcade?.cup ? 'このレースは0ポイント。カップは続きます' : this.wk.arcade ? 'レース設定に戻ります' : '賞金なし。街へ戻ります', action: () => { this.paused = false; this.showRaceResult(true); } },
      ], resume);
      return;
    }
    pauseMenu(g, PHASE_NAME[this.phase], [
      { label: '再開', action: resume },
      { label: '現在の順位', sub: 'ベストラップの順位とタイム差', action: () => this.showStandings() },
      { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECU', action: () => this.openSetting(resume) },
      ...(this.state === 'checker' && this.phase === 'qualify' ? [] : [{ label: this.phase === 'qualify' ? '最終コーナーからやり直す' : 'ホームストレートに戻る', sub: this.phase === 'qualify' ? 'ラインの手前の最終コーナーから、次のアタックを始める。残り時間はそのまま' : '残り時間はそのまま', action: () => { resume(); this.toPit(); } }]), // チェッカーのあとは新しいアタックを始められない
      { label: `${PHASE_NAME[this.phase]}を終了して次へ進む`, sub: this.remain > 0 ? `残り${Math.ceil(this.remain / 60)}分。残り時間にライバルがタイムを上げ、順位が入れ替わることがあります` : '', action: () => { resume(); this.endTimed(true); } },
    ], resume);
  }

  // 観戦の結果までスキップ：まだゴールしていない車は、残りの距離をそれぞれの基準ラップ（腕前のばらつき・ミス込み）で走ったことにする
  skipToEnd() {
    if (this.state === 'result') return;
    const L = this.path.length, total = this.laps * L;
    for (const [e, o] of this.trk) {
      if (o.finish != null) continue;
      const id = e === this.P ? 'noa' : e.id;
      const ref = e === this.P ? this.wk.spectate.ref : this.rivalRef(e.id) || L / 40;
      let left = Math.max(0, total - o.tr.dist) / L, t = this.raceT;
      if (this.state === 'grid') t += 2.5; // スタートの加速の分
      while (left > 0) { const f = Math.min(1, left); t += simLap(id, ref) * f; left -= f; }
      o.finish = t; o.estimated = true;
    }
    this.showRaceResult(false);
  }

  showStandings() {
    const g = this.game;
    const box = panel(`${PHASE_NAME[this.phase]} — 現在の順位`, this.standingsTable(this.bestTimes(), `残り ${Math.floor(this.remain / 60)}:${String(Math.floor(this.remain % 60)).padStart(2, '0')}`));
    const dlg = el('div', { class: 'screen dialog' }, box);
    const close = () => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); this.pause(); };
    const menu = new Menu(g, [{ label: '戻る', action: close }], { onBack: close });
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
  }

  toPit() {
    this.pitStop?.cancel();
    if (this.phase === 'qualify') { this.rollFromCorner(); return; }
    const sp = this.path.posAt(PIT_S, -2.5);
    this.P.car.place(sp.x, sp.z, sp.h, 0);
    const tr = this.trk.get(this.P).tr;
    tr.dist = PIT_S; tr.prevS = null; tr.hint = -1; tr.started = false; tr.sector = 0; tr.curSectors = []; tr.lap = 0;
    this.game.rig.reset();
  }

  openSetting(onClose) {
    const g = this.game, car = this.mine;
    this.paused = true;
    openSetup(g, {
      carId: car.carId, equipped: car.equipped, setup: car.setup,
      onChange: (S) => { car.setup = S; this.session.applySetup(this.P, S); },
      onClose: () => { g.input.pressed.clear(); this.paused = false; onClose && onClose(); },
    });
  }

  leave(msg) {
    const g = this.game, wk = this.wk, Town = wk.townMode, pos = wk.returnPos;
    if (this.hubDlg) { this.hubDlg.menu.destroy(); this.hubDlg.dlg.remove(); this.hubDlg = null; }
    if (wk.arcade) { g.transition(() => g.setMode(wk.arcade.back())); return; }
    g.transition(() => g.setMode(new Town(g, { area: pos.area, returnPos: pos, message: msg, license: wk.license && this.toCenter ? { test: wk.license.testId } : undefined })));
  }

  exit() {
    this.pitStop?.dispose();
    if (this.night) { this.night.dispose(); this.night = null; }
    if (this.hubDlg) { this.hubDlg.menu.destroy(); this.hubDlg.dlg.remove(); }
    this.session.dispose();
    this.hud.destroy();
    this.game.world.setCourse(null);
    this.game.mirrorModel = null;
  }
}

// 通過記録 h = [dist0, t0, dist1, t1, ...]（dist は増加順）から、距離 d を通過した時刻（補間）。範囲外は null
function passTime(h, d) {
  if (!h || h.length < 4 || d < h[0] || d > h[h.length - 2]) return null;
  let lo = 0, hi = h.length / 2 - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (h[m * 2] <= d) lo = m; else hi = m; }
  const d0 = h[lo * 2], d1 = h[hi * 2], t0 = h[lo * 2 + 1], t1 = h[hi * 2 + 1];
  return d1 > d0 ? t0 + (t1 - t0) * (d - d0) / (d1 - d0) : t0;
}
