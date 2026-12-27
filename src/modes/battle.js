// エンカウントバトル
import { partDelta, deltaText } from '../ui/shop.js';
import { rematchReward, recordRivalWin, judgeRun, twoRunOutcome, runLeader, followGapFor, CHASE_START, gridLat, chaseGapOf, chaseWin, bonusPrize } from '../data/rivalmeta.js';
import { DriveSession } from '../session.js';
import { Hud, rivalMapColor } from '../ui/hud.js';
import { el, Menu, panel } from '../ui/ui.js';
import { raceBattleAI } from './rivalbattle.js';
import { rivalFuel } from '../physics/vehicle.js';
import { CARS, PLAYER } from '../data/cars.js';
import { PART_BY_ID, CATEGORY_NAME, RANK_STARS } from '../data/parts.js';
import { activeCar, addPart, fmtMoney, fmtTime } from '../save.js';
import { fuelState } from '../save.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { LapTracker, Countdown, pauseMenu } from './common.js';
import { coursePath, TownMode } from './town.js';
import { areaOfLayout, AREAS } from '../data/map.js';
import { markQuestDone } from './quest.js';
import { eqDriveDone, eqFailDialog } from './story.js';
import { carsOverlap } from '../physics/vehicle.js';
import { isBoss } from '../data/rivals.js';
import { logTeamEvent, countTitleEvent } from './teamui.js';
import { lastNewTitles, newTitleText } from '../data/titles.js';
import { noteBattle, rivalHint, hintBox } from '../data/hints.js';
import { DistLog, battleGapReport, battleGapText } from './battlegap.js';
import { cityHas } from '../data/cityFeatures.js';
import { courseWidth } from '../data/courseWidth.js';
import { courseArrows } from '../render/courseArrows.js';

// ちぎり判定距離[m]：コースの長さの7%（120〜300m）。短い峠道で200mは遠すぎ、長い外周では近すぎるため（B16）
export function snapGapOf(path) {
  const len = path.open ? path.raceLen : path.length;
  return Math.round(Math.max(120, Math.min(300, len * 0.07)) / 10) * 10;
}
export const RUN_GAP = 12; // 2本勝負の先行車のリード[m]
// 2本勝負の判定（#37・#17）は data/rivalmeta.js（judgeRun・twoRunOutcome）。後追いが「ついていった」とみなす差
export const followGapOf = (path) => followGapFor(snapGapOf(path));
// 前後の入れ替わり（ヒステリシス付き）。抜いた=+1、抜かれた=-1、変化なし=0（SPバトルと共通の判定、B5・B16）
export function leadFlip(o, gap, hyst = 1.5) {
  const lead = gap > hyst ? 1 : gap < -hyst ? -1 : 0;
  if (!lead) return 0;
  const prev = o.lead; o.lead = lead;
  return prev && prev !== lead ? lead : 0;
}

export class BattleMode {
  constructor(game, opts) { this.game = game; this.opts = opts; }
  get guideCtx() { return 'battle'; } // 画面の下の操作ガイド（第6段階 H4）：バトル中はパッシング・入店を出さない

  enter() {
    const g = this.game;
    const { rival, layout } = this.opts;
    const path = coursePath(layout);
    this.path = path;
    this.area = areaOfLayout(layout);
    g.setArea(this.area);
    g.audio.playBgm('battle');
    g.world.setCourse(path);
    if (cityHas(this.area, 'arrows')) this.arrows = courseArrows(g.world.scene, path, this.area); // 急な角の柵の矢印
    g.rig.setGallerySpots(path);
    this.session = new DriveSession(g, { corridor: path.corridor, path });
    const mine = activeCar(g.story);
    const P = this.session.addCar({ carId: mine.carId, equipped: mine.equipped, setup: mine.setup || null, color: mine.color, isPlayer: true, name: PLAYER.name, fuel: fuelState(mine) });
    const R = this.session.addCar({ carId: rival.car, equipped: rival.parts, setup: rival.setup || null, color: rival.color, name: rival.name, fuel: { liters: rivalFuel(CARS[rival.car].tank || 50, [...String(rival.id)].reduce((a, c) => a + c.charCodeAt(0), 0)), tank: CARS[rival.car].tank || 50 } });
    R.car.fuelRate = 0; // ライバルの燃料は重さだけ（減らない）
    // 本編（opts.story）：mode = lead（相手が先着する専用バトル）/ win（先着で成功）/ final（後方からの最終周チャレンジ）
    const SD = this.opts.story?.eq.drive || null;
    this.sd = SD;
    // 2本勝負（B16）：1本目は自分が先行、2本目は後追い。先行車が RUN_GAP 前から縦に並んで出る
    this.run = this.opts.twoRun ? (this.opts.run || 1) : 0;
    this.chase = !!this.opts.chase; // 追走勝負（狭いコース。data/rivalmeta.js）：相手が前から出て、ゴールまで離されなければ勝ち
    const gapP = SD?.gap || (this.chase ? CHASE_START : 0) || (this.run && runLeader(this.run) === 'rival' ? RUN_GAP : 0), gapR = this.run && runLeader(this.run) === 'player' ? RUN_GAP : 0;
    const inLine = !!(gapP || gapR);
    const hw = path.hw[0];
    // 南横浜（元町のほか）：左右どちらに並ぶかで有利・不利が出るコースがあるので、1戦ごとに入れ替える（再戦は必ず逆）
    this.side = !/^yk_/.test(layout.key) || /motomachi/.test(layout.key) || SD ? 1 : this.opts.side ? -this.opts.side : Math.random() < 0.5 ? 1 : -1;
    const lat = gridLat(hw, layout.key) * this.side;
    const s0 = path.open ? path.startS : 0;
    const pp = path.posAt(s0 - 9 - gapP, inLine ? 0 : lat), rp = path.posAt(s0 - 9 - gapR, inLine ? 0 : -lat);
    P.car.place(pp.x, pp.z, pp.h, 0);
    R.car.place(rp.x, rp.z, rp.h, 0);
    R.ai = raceBattleAI(R.car, path, rival, { heat: !SD }); // 本編の台本のあるバトル（先導・最終周）は、相手の速さを rubber で決めるので白熱しない
    this.P = P; this.R = R;
    this.tp = new LapTracker(path, -9 - gapP);
    this.tr = new LapTracker(path, -9 - gapR);
    this.snapGap = snapGapOf(path);
    this.followGap = followGapOf(path);
    this.flip = {}; this.passes = 0; this.passed = 0;
    this.logP = new DistLog(); this.logR = new DistLog(); // 負けたときの振り返り（H3）：走った距離 → 時刻
    this.laps = SD?.laps || layout.course.laps;
    this.total = SD?.dist || this.laps * (path.open ? path.raceLen : path.length); // dist：ツーリングの距離
    this.session.frozen = true;
    this.session.controlsEnabled = false;
    g.mirrorModel = P.model;
    g.rig.mode = g.rig.mode === 'gallery' ? 'chase' : g.rig.mode;
    g.rig.reset();
    this.hud = new Hud(g.ui);
    this.hud.setMapCourse(path, this.area);
    { const w = cityHas(this.area, 'tight') && courseWidth(path); this.hud.mapWide = w && w.tight ? w.wide : null; } // 狭いコース：追い抜ける広い所を地図に
    // バトル中のリセットは10km/h以下のときだけ、10m後方へ
    this.session.resetRule = 'battle';
    this.session.onResetDenied = () => this.hud.flash('', 1.2, 'リセットは10km/h以下で使用できます');
    this.session.onReset = () => this.hud.flash('RESET', 0.8, '10m後方から再スタート');
    this.t = 0;
    this.raceT = 0;
    this.state = 'intro';
    this.result = null;
    this.introT = 2.2;
    this.hud.flash(SD ? `本編 ${this.opts.story.eq.id}` : this.chase ? '離されるな！' : this.run ? `${this.run}本目${this.run === 3 ? '（サドンデス）' : ''}　${runLeader(this.run) === 'player' ? '先行' : '後追い'}` : `VS ${rival.name}`, 2.2, SD ? `${SD.label}　VS ${rival.name}` : this.run ? `VS ${rival.name}　${runLeader(this.run) === 'player' ? `${this.followGap}m 以上引き離せ！（抜かれたら負け）` : `抜けば勝ち・${this.followGap}m 以内についていけば引き分け`}` : this.chase ? `追走勝負　VS ${rival.name}　${chaseGapOf(this.opts.layout)}m 以内でゴールすれば勝ち` : path.open ? `${layout.name}　${(path.raceLen / 1000).toFixed(2)}km` : `${layout.name}　${this.laps}LAP`);
    if (this.chase) this.hud.root.classList.add('chase'); // 始めの説明を、前の車に重ならない高さに（style.css）
    this.countdown = new Countdown(g, this.hud, () => {
      this.state = 'race';
      this.session.frozen = false;
      this.session.controlsEnabled = true;
      this.tp.start(this.raceT); this.tr.start(this.raceT);
    });
  }

  update(dt) {
    const g = this.game;
    const s = this.session;
    if (this.paused) return;
    if (g.input.hitCode('Escape') && this.state !== 'result') { this.pause(); return; }
    if (this.state === 'intro') { this.introT -= dt; if (this.introT <= 0) this.state = 'count'; }
    if (this.state === 'count') this.countdown.update(dt);
    if (this.state === 'race' || this.state === 'finish') this.raceT += dt;
    // ラバーバンド（控えめ）
    const gap = this.tp.dist - this.tr.dist;
    if (this.R.ai) this.R.ai.boost = this.rubber(gap);
    s.update(dt); this.arrows?.update(this.P.car);
    { const c = activeCar(g.story); c.km = (c.km || 0) + this.P.car.speed * dt / 1000; }
    this.tp.update(this.P.car, this.raceT);
    this.tr.update(this.R.car, this.raceT);
    if (this.state === 'race') { this.logP.push(this.raceT, this.tp.dist); this.logR.push(this.raceT, this.tr.dist); }
    if (this.state === 'race') { this.checkPenalty(dt, gap); if (this.raceT > 6) this.checkPass(gap); } // 発進直後の前後の入れ替わりは数えない（低-3）
    if (g.input.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (g.input.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, this.P.model, this.P.car);
    s.updateAudio(this.P);

    if (this.state === 'race') {
      let res = null;
      if (this.sd?.mode === 'tour') res = this.tourCheck(gap);
      else if (this.tp.dist >= this.total) {
        res = { win: true, how: 'finish' };
        // 完走タイムを記録（GSのタイムランキング用）
        const st = g.story, k = this.opts.layout.key, mine = activeCar(st);
        st.bestTimes ||= {};
        const prev = st.bestTimes[k];
        if (!prev || this.raceT < prev.time) st.bestTimes[k] = { time: +this.raceT.toFixed(2), carId: mine.carId, date: new Date().toISOString() };
      }
      else if (this.tr.dist >= this.total) res = this.chase ? { win: chaseWin(gap, this.opts.layout), how: 'finish', chase: 1, gap } : { win: false, how: 'finish' };
      else if (this.snap && gap >= this.snapGap) res = { win: true, how: 'snap' };
      else if (this.snap && gap <= -this.snapGap) res = { win: false, how: 'snap' };
      if (res && this.run) { const gEnd = res.how === 'snap' ? (res.win ? this.snapGap : -this.snapGap) : gap; res.judge = judgeRun(this.run, gEnd, this.followGap); res.gap = gEnd; res.win = res.judge.score > 0; }
      if (res) {
        this.state = 'finish';
        this.result = res;
        const L = this.path.open ? this.path.raceLen : this.path.length;
        this.gapRep = battleGapReport(this.logP, this.logR, this.raceT, L, this.path.sectorBounds); // 決着した時点の差と、いちばん離された区間
        this.finishT = 2.5;
        this.session.controlsEnabled = false;
        // ゴール後はAIに任せて減速
        this.session.coastBrake = this.path.open ? 0.75 : 0.3;
        if (this.sd?.mode === 'tour') this.hud.flash(res.win ? 'FINISH' : 'FAILED', 2.5, res.win ? 'ツーリング完走' : res.how === 'tour_pen' ? 'ぶつけすぎた…' : 'ノアを見失った…');
        else if (this.sd?.mode === 'lead') this.hud.flash('FINISH', 2.5, res.win ? '' : '最後まで前には出られなかった');
        else if (this.run) this.hud.flash(`${this.run}本目 ${res.judge.score > 0 ? '勝ち' : res.judge.score < 0 ? '負け' : '引き分け'}`, 2.5, `${res.judge.why}（差 ${res.gap >= 0 ? '+' : '−'}${Math.abs(Math.round(res.gap))}m）`);
        else this.hud.flash(res.win ? 'YOU WIN!' : 'YOU LOSE…', 2.5, res.how === 'snap' ? (res.win ? 'ライバルを引き離した！' : '引き離された…') : res.chase ? (res.win ? 'ゴールまで離されなかった！' : `${chaseGapOf(this.opts.layout)}m より離された…`) : 'FINISH');
        g.audio.beep(res.win ? 1320 : 330, 0.5, 0.3);
      }
    }
    if (this.state === 'finish') {
      this.finishT -= dt;
      if (this.finishT <= 0) { this.state = 'result'; this.showResult(); }
    }

    // HUD
    this.hud.update(dt);
    this.hud.drawTach(this.P.car);
    const lap = Math.min(this.laps, Math.max(1, Math.floor(this.tp.dist / this.path.length) + 1));
    const ahead = gap >= 0;
    const head = this.path.open ? `残り <b>${(Math.max(0, this.total - this.tp.dist) / 1000).toFixed(2)}</b> km` : `LAP <b>${lap}</b>/${this.laps}`;
    this.hud.tc.innerHTML = `<div class="lap">${head}</div><div class="time">${fmtTime(this.raceT)}</div>`;
    const pct = Math.max(-1, Math.min(1, gap / this.snapGap));
    this.hud.tr.innerHTML = `<div class="pos ${ahead ? 'p1' : 'p2'}">${ahead ? '1st' : '2nd'}</div>
      <div class="gap${this.chase ? (chaseWin(gap, this.opts.layout) ? ' chase-ok' : ' chase-ng') : ''}">${ahead ? '+' : '−'}${Math.abs(gap).toFixed(0)} m</div>
      <div class="gapbar"><div class="mid"></div><div class="fill" style="left:${50 + Math.min(0, pct) * 50}%;width:${Math.abs(pct) * 50}%;background:${ahead ? '#33e1ff' : '#ff4d6d'}"></div></div>
      <div class="rival">${this.opts.rival.name}（${CARS[this.opts.rival.car].name}）</div>`;
    this.hud.tl.innerHTML = `<div class="who">${this.opts.layout.name}</div><div class="hint">${this.sd ? `本編：${this.sd.label}` : this.run ? `${this.run}本目／${this.run === 3 ? '3（サドンデス）' : 2}　${runLeader(this.run) === 'player' ? `先行：${this.followGap}m 以上引き離す` : `後追い：抜く／${this.followGap}m 以内についていく`}` : this.chase ? `追走勝負：ゴールで ${chaseGapOf(this.opts.layout)}m 以内なら勝ち${this.hud.mapWide?.length ? '<br>地図の黄：追い抜ける広い所' : ''}` : `${this.snapGap}m引き離しで勝利${this.hud.mapWide?.length ? '<br>地図の黄：追い抜ける広い所' : ''}`}</div>`;
    // バトル中はマップを自車中心に約300m四方へ拡大
    this.hud.mapCenter = { x: this.P.car.x, z: this.P.car.z };
    this.hud.drawMap([
      { x: this.R.car.x, z: this.R.car.z, h: this.R.car.h, color: rivalMapColor(this.game.story, this.opts.rival.id) },
      { x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, self: true },
    ]);
  }

  pause() {
    const g = this.game;
    this.paused = true;
    pauseMenu(g, 'PAUSE', [
      { label: '再開', action: () => { this.paused = false; } },
      { label: 'リタイア', sub: this.sd ? '本編の目的は未達成になります（再挑戦できます）' : '敗北扱いで街に戻ります', action: () => { this.paused = false; this.result = { win: false, how: 'retire' }; this.state = 'result'; this.showResult(); } },
    ], () => { this.paused = false; });
  }

  // ツーリング（本編 S302）：相手の先導で dist を走る。離されすぎ・ペナルティの数で失敗
  tourCheck(gap) {
    const d = this.sd;
    if (this.penN >= (d.penMax || 3)) return { win: false, how: 'tour_pen' };
    if (gap < -150) return { win: false, how: 'tour_lost' };
    if (this.tr.dist >= this.total || this.tp.dist >= this.total) return { win: true, how: 'finish' };
    if (gap < -110 && !this.tourWarn) { this.tourWarn = true; this.hud.flash('', 1.6, 'ノアが離れていく！ 150m 以上離されると失敗'); }
    if (gap > -90) this.tourWarn = false;
    return null;
  }

  // 相手の速さの調整（gap = 自車 − 相手 [m]）
  rubber(gap) {
    const m = this.sd?.mode;
    if (m === 'tour') return gap < -80 ? 0.72 : gap < -40 ? 0.8 : gap > 5 ? 0.95 : 0.86; // 先導：ついてこられる速さ
    if (m === 'lead') return gap > -15 ? 1.1 : gap < -170 ? 0.96 : 1.02; // 原作どおりカナタが前を走り続ける
    if (m === 'final') return gap < -70 ? 0.9 : gap < -25 ? 0.96 : gap > 15 ? 1.03 : 0.985; // 最後まで競り合う
    return gap > 80 ? 1.03 : gap < -100 ? 0.985 : 1.0;
  }

  // バトルのペナルティ（チーム評価・スポンサー）：壁に強く当たる／前を走る相手に後ろから当てる
  checkPenalty(dt, gap) {
    this.penN ||= 0;
    this.penT = Math.max(0, (this.penT || 0) - dt);
    const P = this.P;
    if (this.penT === 0) {
      let why = null;
      if ((P.impact || 0) > 6) why = '壁に強く接触';
      else if (gap < -1 && Math.abs(P.car.x - this.R.car.x) < 8 && Math.abs(P.car.z - this.R.car.z) < 8 && carsOverlap(P.car, this.R.car, 0.02)) why = '相手に後ろから接触';
      if (why) { this.penN++; this.penT = 2; this.hud.flash('', 1.2, `ペナルティ：${why}`); }
    }
    P.impact = 0;
  }

  // 抜いた・抜かれた（OVERTAKE! の演出は SP バトルと共通）
  checkPass(gap) {
    const f = leadFlip(this.flip, gap);
    if (!f || this.sd) return;
    if (f > 0) { this.passes++; this.passed = 1; this.hud.flash('OVERTAKE!', 1.2, `${this.opts.rival.name}を抜いた！`); this.game.audio.beep(1500, 0.12, 0.15); }
    else this.hud.flash('', 0.9, `${this.opts.rival.name}に抜かれた`);
  }

  get snap() { return !this.sd || this.sd.mode === 'win'; }

  // バトル後のフリーラン開始位置：街・峠のコースならバトルが終わった場所（止まった状態）から。サーキットなどは元の場所
  endPos() {
    const ret = this.opts.returnPos, c = this.P.car;
    if (!ret || this.area !== ret.area || AREAS[this.area]?.circuit) return ret;
    return { x: c.x, z: c.z, h: c.h, y: c.y, area: this.area };
  }

  // 本編の結果：lead はゴールまで走れば成功、win / final は先着で成功。リタイア・負けは再挑戦
  storyResult() {
    const g = this.game, st = g.story, story = this.opts.story;
    this.session.controlsEnabled = false;
    this.session.frozen = true;
    const res = this.result;
    const ok = res.how !== 'retire' && (this.sd.mode === 'lead' || res.win);
    const tourMsg = res.how === 'tour_pen' ? `ペナルティ（壁に強く接触・追突）が ${this.penN} 回。ぶつけないのが条件です。` : res.how === 'tour_lost' ? `${this.opts.rival.name}から 150m 以上離された。` : null;
    story.ret = this.endPos();
    // 称号の累計（第6段階）：勝ち負けのある本編のバトル（win・final）は、再挑戦の1回ずつを数える（先導について走るだけの lead・tour は数えない）
    if (this.sd.mode === 'win' || this.sd.mode === 'final') {
      const r = this.opts.rival;
      countTitleEvent(g, { kind: 'battle', story: 1, win: !!ok, how: res.how, gap: this.tp.dist - this.tr.dist, skill: r.skill, boss: isBoss(r.id), pen: this.penN || 0, rival: r.name, rid: r.id, passed: this.passed || 0, two: 0, one: this.snap ? 1 : 0 });
    }
    if (ok) { eqDriveDone(g, story, this.sd.mode === 'tour' ? `${this.opts.rival.name}について首都高を走りきった` : this.sd.mode === 'lead' ? '最後まで走りきった' : `${this.opts.rival.name}に先着した！`); return; }
    eqFailDialog(g, story, res.how === 'retire' ? 'リタイアしました。' : tourMsg || `${this.opts.rival.name}に先着できなかった…（タイム ${fmtTime(this.raceT)}）`, () => g.transition(() => g.setMode(new BattleMode(g, this.opts))));
  }

  showResult() {
    if (this.opts.story) { this.storyResult(); return; }
    if (this.run && this.result.how !== 'retire' && !this.result.final && !this.twoRunDone()) return;
    const g = this.game;
    const st = g.story;
    const r = this.opts.rival;
    const win = this.result.win, draw = !!this.result.draw;
    this.session.controlsEnabled = false;
    this.session.frozen = true;
    let unlockMsg = '';
    if (draw) { /* 引き分け（2本勝負の3本目も決まらなかった。#17）：勝ち・負けに数えない */ }
    else if (win) {
      this.prize = bonusPrize(st, r, this.opts.bonus); st.money += this.prize; this.rematch = recordRivalWin(st, r); // 再戦の勝ちは st.rematchWins（第5段階 #1）
      if (r.id === 'zero' && st.defeated.zero === 1) unlockMsg = '第一部 了 — 本編 TEAM OVERTAKE が始まった！　榛名山エリアも解放（ポーズメニューから移動）';
      if (this.opts.quest) { markQuestDone(st, this.opts.quest); unlockMsg ||= `依頼達成：${this.opts.quest.title}`; }
    }
    else { st.losses++; st.lostTo = st.lostTo || {}; st.lostTo[r.id] = (st.lostTo[r.id] || 0) + 1; } // 負けた相手（マップの色分け）
    logTeamEvent(g, { kind: 'battle', win, how: this.result.how, gap: this.tp.dist - this.tr.dist, skill: r.skill, boss: isBoss(r.id), pen: this.penN || 0, rival: r.name, rid: r.id, passed: this.passed || 0, two: this.run ? 1 : 0, one: this.snap && !this.run && !this.chase ? 1 : 0, ...(draw ? { draw: 1 } : {}) });
    const newTitles = lastNewTitles(st); // この1戦で取った称号（第6段階）
    const box = panel(draw ? 'BATTLE DRAW' : win ? 'BATTLE WIN' : 'BATTLE LOSE',
      el('div', { class: 'enc-head' }, el('span', { class: 'enc-team' }, r.team), el('span', { class: 'enc-name' }, r.name)),
      el('div', { class: 'enc-line' }, draw ? '「……決着は、次に持ち越しだな」' : `「${win ? r.lines.win : r.lines.lose}」`),
      this.opts.quest ? el('div', { class: 'hint' }, `依頼「${this.opts.quest.title}」${win ? `達成！ ${this.opts.quest.client.name}「${this.opts.quest.success}」` : `失敗… ${this.opts.quest.client.name}「${this.opts.quest.fail}」（依頼はマップに残ります）`}`) : null,
      el('div', { class: 'hint' }, this.result.how === 'two' ? `${this.result.runs.length >= 3 ? '3本勝負（サドンデスまで）' : '2本勝負'}：${this.result.runs.map((x, i) => `${i + 1}本目 ${x.score > 0 ? '○' : x.score < 0 ? '×' : '△'}${x.why}（${x.gap >= 0 ? '+' : '−'}${Math.abs(x.gap)}m）`).join('　')}${draw ? '　→ 引き分け（賞金・勝敗なし）' : win && this.passed ? '　（抜いて勝った）' : ''}`
        : `タイム ${fmtTime(this.raceT)}　${this.result.how === 'snap' ? '（ちぎり決着）' : this.result.how === 'retire' ? '（リタイア）' : ''}${this.result.chase && !draw ? `（追走勝負：差 ${Math.round(-this.result.gap)}m／${chaseGapOf(this.opts.layout)}m 以内で勝ち）` : ''}${win && this.passed ? '（抜いて勝った）' : ''}`),
      newTitles.length ? el('div', { class: 'reward title-new' }, newTitleText(newTitles)) : null);
    this.appendLossHint(box, r, win, draw); // 同じ相手に3連敗したら相手の傾向とヒント（M7）
    const dlg = el('div', { class: 'screen dialog result' }, box);
    g.ui.appendChild(dlg);
    const back = (msg) => {
      // 南横浜などタウン以外の街から来たときは、その街のモードへ戻す（opts.backMode(戻る位置, メッセージ)）
      g.transition(() => g.setMode(this.opts.backMode ? this.opts.backMode(this.endPos(), msg) : new TownMode(g, { returnPos: this.endPos(), message: msg })));
    };
    if (win) {
      box.appendChild(el('div', { class: 'reward' }, `賞金 ${fmtMoney(this.prize)} 獲得！${this.opts.bonus > 1 ? '（狭いコースの先着：上乗せ込み）' : ''}${this.rematch ? '（再戦：撃破数は増えない）' : ''}`));
      box.appendChild(el('div', { class: 'hint' }, '戦利品：ライバルのマシンからパーツを1つ選んで持ち帰れます'));
      const parts = Object.entries(r.parts).filter(([, id]) => id).map(([cat, id]) => ({ cat, p: PART_BY_ID[id] }));
      const menu = new Menu(g, parts.map(({ cat, p }) => ({
        label: `${CATEGORY_NAME[cat]}：${p.name}`,
        sub: `${RANK_STARS(p.rank)}　${p.desc}　（所持 ${st.owned[p.id] || 0}）　${deltaText(partDelta(activeCar(st), p))}`,
        action: () => {
          addPart(st, p.id);
          menu.destroy();
          back(unlockMsg || `${p.name} を手に入れた！`);
        },
      })), { className: 'scroll' });
      box.appendChild(menu.root);
    } else {
      // 負け・引き分け（H3）：ゴール時（ちぎりなら決着時）の差と、いちばん離された区間を1行で。2本勝負・リタイアは出さない
      if (!draw && this.gapRep && !this.run && this.result.how !== 'retire') box.appendChild(el('div', { class: 'hint gap-line' }, battleGapText(this.gapRep, { laps: this.path.open ? 1 : this.laps, finish: this.result.how === 'finish' })));
      // もう一度挑む：同じ相手・同じコースで、すぐにスタートから（2本勝負は1本目から）。本編の課題は eqFailDialog の再挑戦
      const menu = new Menu(g, [
        { label: 'もう一度挑む', sub: `${r.name}と同じコースで、すぐに再戦${this.run ? '（1本目から）' : ''}`, action: () => { menu.destroy(); g.transition(() => g.setMode(new BattleMode(g, { ...this.opts, side: this.side, run: undefined, runLog: undefined }))); } },
        { label: '街に戻る', action: () => { menu.destroy(); back(draw ? '引き分け。次こそ決着を' : '次は負けない…'); } },
      ]);
      box.appendChild(menu.root);
    }
  }

  // 同じ相手への連敗を数え、3連敗以上なら結果の画面に相手の傾向・効くパーツ・セッティング・参考タイムとの差を出す（M7。data/hints.js）
  appendLossHint(box, r, win, draw) {
    const st = this.game.story;
    noteBattle(st, r.id, draw ? 'draw' : win ? 'win' : 'lose', { gap: this.result.gap ?? (this.tp.dist - this.tr.dist), layout: this.opts.layout?.key });
    if (!win && !draw) { const b = hintBox(el, rivalHint(st, r, activeCar(st), { layoutKey: this.opts.layout?.key })); if (b) box.appendChild(b); }
  }

  // 2本勝負（#37・#17）：1本目の後は結果を持って2本目へ。2本で決まらなければ3本目（サドンデス）。最後の本の後は this.result をまとめて true
  twoRunDone() {
    const g = this.game, res = this.result;
    const J = res.judge || judgeRun(this.run, res.gap ?? (this.tp.dist - this.tr.dist), this.followGap);
    const gap = Math.round(res.gap ?? (this.tp.dist - this.tr.dist));
    const log = [...(this.opts.runLog || []), { score: J.score, why: J.why, gap, how: res.how, passed: this.passed }];
    const O = twoRunOutcome(log);
    if (O.more) {
      const next = this.run + 1;
      this.session.controlsEnabled = false; this.session.frozen = true;
      const box = panel(`${this.run}本目 終了`,
        el('div', { class: 'enc-line' }, `${J.score > 0 ? '○' : J.score < 0 ? '×' : '△'} ${J.why}`),
        el('div', { class: 'hint' }, `差 ${gap >= 0 ? '+' : '−'}${Math.abs(gap)} m　タイム ${fmtTime(this.raceT)}　${log.map((x, i) => `${i + 1}本目 ${x.score > 0 ? '○' : x.score < 0 ? '×' : '△'}`).join('・')}`),
        el('div', { class: 'hint' }, next === 3 ? `2本で決着がつかない。3本目はサドンデス（自分が先行）。3本目も引き分けなら勝負は引き分け` : `${next}本目は後追い。抜けば勝ち、${this.followGap}m 以内についていけば引き分け、離されたら負け`));
      const dlg = el('div', { class: 'screen dialog result' }, box);
      g.ui.appendChild(dlg);
      const menu = new Menu(g, [
        { label: `${next}本目へ${next === 3 ? '（サドンデス）' : ''}`, action: () => { menu.destroy(); g.transition(() => g.setMode(new BattleMode(g, { ...this.opts, run: next, runLog: log }))); } },
        { label: next === 3 ? '3本目を走らずに降りる（この勝負は引き分け）' : '2本目を走らずに降りる（この勝負は負け）', action: () => { menu.destroy(); dlg.remove(); this.result = next === 3 ? { how: 'two', win: false, draw: true, runs: log, final: true } : { how: 'retire', win: false }; this.showResult(); } },
      ]);
      box.appendChild(menu.root);
      return false;
    }
    this.result = { win: !!O.win, draw: !!O.draw, how: 'two', runs: log, total: O.total, final: true };
    this.passed = log.some((r) => r.passed) ? 1 : 0;
    return true;
  }

  exit() {
    this.arrows?.dispose();
    this.session.dispose();
    this.hud.destroy();
    this.game.world.setCourse(null);
    this.game.mirrorModel = null;
  }
}
