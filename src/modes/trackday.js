// ストーリー：サーキット走行会
// 参加費を払って、ストーリーのマシン（チューニング・セッティング・燃料そのまま）で1枠15分を自由に周回する。
// コントロールラインを通過した周からタイム計測（フライングラップ）。ベストラップは走行会の記録として残る。
// ライバルが3台一緒に走っていて、後ろからパッシングすると SP バトル（rivalbattle.js。首都高・ニュル北コースと同じ。賞金・戦利品・撃破の記録も同じ）。
//   ・パッシングのあと・結果の画面の自動走行の間は、残り時間を止める。自動走行の入った周は記録にしない
//   ・ポーズメニューで「ライバルなし（1人で走る）」に切り替えられる（st.trackdaySolo。次の走行会も同じ）
import { DriveSession } from '../session.js';
import { Hud } from '../ui/hud.js';
import { el, Menu, panel } from '../ui/ui.js';
import { CARS, PLAYER } from '../data/cars.js';
import { tuneSpecFn } from '../data/tune86.js';
import { raceCar, raceLivery, RACE_CAR_NAME, RIVAL_RACE_KIT } from '../data/racecar.js';
import { activeCar, fuelState, fmtMoney, fmtTime, recordCircuitLap, recordCircuitAvg } from '../save.js';
import { openSetup } from '../ui/setup.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { LapTracker, pauseMenu } from './common.js';
import { coursePath } from './town.js';
import { areaOfLayout, raceShortName } from '../data/map.js';
import { trackdayRivals } from '../data/trackday.js';
import { RIVAL_METHODS, MAX_HWY_RIVALS } from './rivalbattle.js';
import { rivalMapColor, MAP_COLORS } from '../ui/hud.js';
import { keysOf } from '../ui/guide.js';

export const SESSION_TIME = 15 * 60; // 1枠の走行時間[秒]
const KEEP_LEN = 7000; // これより短いコース[m]：ライバルは離れても消えず、周回を続ける（見通しがよく、消えたり現れたりするのが見えるので）

export class TrackDayMode {
  // opts: { layout, returnPos, townMode }
  constructor(game, opts) { this.game = game; this.opts = opts; }

  enter() {
    const g = this.game;
    const { layout } = this.opts;
    const path = coursePath(layout);
    this.path = path;
    this.area = areaOfLayout(layout);
    g.setArea(this.area);
    g.audio.playBgm('town');
    g.world.setCourse(path);
    g.rig.setGallerySpots(path);
    this.session = new DriveSession(g, { corridor: path.corridor, path });
    // opts.raceCar：レーシング仕様の GR86（第五部から。街のメニューで公道仕様と選ぶ）
    const rc = this.opts.raceCar ? raceCar(g.story) : null;
    const mine = rc || activeCar(g.story);
    this.mine = mine;
    this.carName = rc ? RACE_CAR_NAME : CARS[mine.carId].name;
    const P = this.session.addCar({ carId: mine.carId, equipped: mine.equipped, setup: mine.setup || null, color: mine.color, isPlayer: true, name: PLAYER.name, fuel: fuelState(mine), livery: rc ? raceLivery(g.story) : null, specFn: rc ? tuneSpecFn(g.story) : null });
    // ホームストレートのグリッド後方からスタート（1周目はアウトラップ）
    const sp = path.posAt(-110, -2.5);
    P.car.place(sp.x, sp.z, sp.h, 0);
    // 走行会は1枠15分を走り切れるように、燃料は実燃費どおりに減る（街・バトルは実燃費の2倍）
    P.car.fuelRate = 1;
    this.P = P;
    this.tracker = new LapTracker(path, -110);
    g.mirrorModel = P.model;
    if (g.rig.mode === 'gallery') g.rig.mode = 'chase';
    g.rig.reset();
    this.hud = new Hud(g.ui);
    this.hud.setMapCourse(path, this.area);
    this.hud.setLegend([[MAP_COLORS.self, '自車'], [MAP_COLORS.fresh, '未対戦'], [MAP_COLORS.defeated, '倒した'], [MAP_COLORS.lost, '負けた']], keysOf('mapZoom', g.settings));
    this.labels = el('div', { class: 'labels' });
    g.ui.appendChild(this.labels);
    this.session.onReset = () => this.hud.flash('RESET', 0.8);
    this.session.onResetDenied = () => this.hud.flash('', 1.2, 'バトル中のリセットは10km/h以下で使用できます');
    this.bt = null; this.dialog = null; this.spawnT = 0; this.score = { win: 0, lose: 0 }; this.fought = new Set(); this.autoLap = false;
    this.pool = new Set(trackdayRivals(g.story, layout.key, P.car.spec.rating, rc ? RIVAL_RACE_KIT : null).map((r) => r.id));
    if (!this.solo) for (let i = 0; i < MAX_HWY_RIVALS; i++) this.spawnRival(true);
    this.t = 0;
    this.remain = SESSION_TIME;
    this.state = 'run';
    this.sectorFlash = '';
    const rec = (g.story.trackday ||= {})[layout.key];
    this.prevBest = rec ? rec.best : null;
    this.hud.flash('サーキット走行会', 2.4, `${layout.name}　1枠${SESSION_TIME / 60}分（コントロールライン通過から計測）${this.solo ? '' : `　前のライバルにパッシング（${keysOf('flash', g.settings)}）で SP バトル`}`);
  }

  // ===== ライバル・バトル（rivalbattle.js）=====
  get solo() { return !!this.game.story.trackdaySolo; }
  get guideCtx() { return this.solo ? 'free' : 'trackday'; }
  get autoV() { return 75 / 3.6; }
  get cruiseRange() { return this.opts.raceCar ? [110, 150] : [85, 125]; }
  get keepRivals() { return this.path.length < KEEP_LEN; }
  rivalTrack() { return this.path; }
  rivalFilter(r) { return this.pool.has(r.id) && (!this.fought.has(r.id) || [...this.pool].every((id) => this.fought.has(id))); } // この枠でもう戦った相手は、全員と戦うまで出さない
  rivalParts(r) { return this.opts.raceCar ? { ...r.parts, ...RIVAL_RACE_KIT } : r.parts; } // レース仕様の車で走るときは、ライバルもレース用の装備
  spawnOk(pos) { return !this.keepRivals || this.hidden(pos, 150); }
  // 見えない所か：d m 以上離れていて、自分より後ろ
  hidden(pos, d) {
    const P = this.P.car, [f0, f1] = P.fwd(), dx = pos.x - P.x, dz = pos.z - P.z;
    return Math.hypot(dx, dz) > d && dx * f0 + dz * f1 < 0;
  }
  battleCourse() { return [raceShortName(this.opts.layout), 'リタイアは負け。この周のタイムは記録されない']; }
  battleGap(bt) { return this.trackGap(bt); }
  battleCheck() { }
  endBattle(res, msg) {
    const e = this.bt.e;
    if (res !== 'draw') { this.score[res === 'win' ? 'win' : 'lose']++; this.fought.add(e.rival.id); e.goHome = true; }
    return RIVAL_METHODS.endBattle.call(this, res, msg);
  }
  updateRivals(dt) {
    // 戦い終わった相手は、見えない所まで離れたらピットへ戻ったことにして、別の相手と入れ替わる
    for (const e of this.session.entries.filter((x) => x.rival && x.goHome)) if (this.bt?.e !== e && this.hidden(e.car, 200)) this.removeRival(e);
    RIVAL_METHODS.updateRivals.call(this, dt);
    // 申し込んでから始まるまでの間、離れている相手はペースを落として待つ（コーナーの多いサーキットでは、自動走行では詰めきれず 20m 近く後ろから始まっていた）
    const bt = this.bt;
    if (bt && ['auto', 'dialog', 'count'].includes(bt.phase)) bt.e.ai.vmax = this.autoV - Math.max(0, Math.min(9, (this.dsOf(this.P.car, bt.e.car) - 8) * 0.5));
  }
  setSolo(on) {
    const st = this.game.story;
    if (on) { st.trackdaySolo = true; for (const e of this.session.entries.filter((x) => x.rival)) this.removeRival(e); } else { delete st.trackdaySolo; this.spawnT = 0; }
  }

  update(dt) {
    const g = this.game;
    if (this.paused) return;
    if (g.input.hitCode('Escape') && !this.dialog && (this.state === 'run' || this.bt)) { this.pause(); return; }
    this.t += dt;
    if (this.state === 'run') {
      if (!this.P.ai) this.remain -= dt; // 自動走行（パッシングのあと・結果の画面）の間は止める
      g.story.playtime = (g.story.playtime || 0) + dt;
    }
    this.session.update(dt);
    if (!this.solo && (this.state === 'run' || this.bt)) this.updateRivalBattle(dt);
    // 自分の自動走行は、相手の後ろ 8m より前へ出ない（相手がコーナーで止まりかけていると追い越して、26〜83m 前から始まっていた）
    if (this.P.ai && this.bt && ['auto', 'dialog', 'count'].includes(this.bt.phase)) { const o = this.bt.e.car, ds = this.dsOf(this.P.car, o); if (ds < 25) this.P.ai.vmax = Math.max(0, Math.min(this.autoV + 5, o.speed + (ds - 8) * 0.6)); }
    if (this.P.ai) this.autoLap = true;
    const tr = this.tracker;
    const ev = tr.update(this.P.car, this.t);
    if (!tr.started && tr.dist >= 0) { this.autoLap = !!this.P.ai; tr.start(this.t); tr.dist = 0; tr.prevS = null; }
    if (ev) this.onEvent(ev);
    if (this.state === 'run' && this.remain <= 0) { this.remain = 0; this.state = 'checker'; this.hud.flash('CHECKER', 2.2, 'この周で走行終了です'); }
    if (g.input.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (g.input.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, this.P.model, this.P.car);
    this.session.updateAudio(this.P);
    // HUD
    this.hud.update(dt);
    this.hud.drawTach(this.P.car);
    const cur = tr.started ? this.t - tr.lapStart : 0;
    const mm = Math.floor(this.remain / 60), ss = Math.floor(this.remain % 60);
    this.hud.tc.innerHTML = `<div class="lap">${tr.started ? `LAP <b>${tr.lap + 1}</b>` : 'OUT LAP'}</div><div class="time">${tr.started ? fmtTime(cur) : '--:--.---'}</div><div class="sectors">${tr.started && this.autoLap ? '参考（記録されない周）' : this.sectorFlash}</div>`;
    const inRace = this.bt?.phase === 'race';
    if (inRace) this.hud.tc.innerHTML = `<div class="lap">BATTLE</div><div class="time">${fmtTime(this.bt.t)}</div>`;
    const rows = tr.laps.map((l, i) => `<div class="${l === tr.best ? 'best' : ''}">L${i + 1} ${fmtTime(l)}</div>`).slice(-5).join('');
    this.hud.tr.innerHTML = inRace ? this.gaugeHtml() : `<div class="lbl">BEST</div><div class="big">${fmtTime(tr.best)}</div><div class="lbl">自己ベスト ${fmtTime(this.prevBest)}</div><div class="laps">${rows}</div>`;
    this.hud.tl.innerHTML = `<div class="who">サーキット走行会　<span>${this.carName}</span></div><div>残り時間 <b>${this.state === 'run' ? `${mm}:${String(ss).padStart(2, '0')}` : 'CHECKER'}</b></div>${this.solo ? '' : `<div>SPバトル <b>${this.score.win}</b>勝 ${this.score.lose}敗</div>`}<div class="hint">Escでメニュー（セッティング・${this.solo ? '' : '1人で走る・'}走行終了）</div>`;
    this.hud.drawMap([...this.session.entries.filter((e) => e.rival).map((e) => ({ x: e.car.x, z: e.car.z, h: e.car.h, color: rivalMapColor(g.story, e.rival.id) })), { x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, self: true }]);
    this.updateLabels();
  }

  onEvent(ev) {
    const tr = this.tracker;
    if (ev.type === 'sector') {
      const i = ev.idx - 1;
      const bs = tr.sectors.map((s) => s[i]).filter((x) => x != null);
      const b = bs.length ? Math.min(...bs) : null;
      const diff = b != null ? ev.time - b : null;
      this.sectorFlash = `S${ev.idx} ${fmtTime(ev.time)} ${diff != null ? `<span class="${diff <= 0 ? 'neg' : 'pos'}">${diff <= 0 ? '−' : '+'}${Math.abs(diff).toFixed(3)}</span>` : ''}`;
    } else if (ev.type === 'lap') {
      const auto = this.autoLap; this.autoLap = !!this.P.ai;
      if (auto) { // 自動走行の入った周：記録・平均・ベストに数えない
        tr.laps.pop(); tr.sectors.pop();
        if (!this.bt) this.hud.flash('', 1.6, `参考タイム ${fmtTime(ev.time)}（自動走行の入った周は記録されません）`);
        if (this.state === 'checker' && !this.bt) this.finish();
        return;
      }
      const isBest = ev.time === tr.best;
      const pb = this.prevBest == null || ev.time < this.prevBest;
      this.hud.flash(fmtTime(ev.time), 2, pb ? '自己ベスト更新！' : isBest ? 'BEST LAP' : `LAP ${ev.lap}`);
      if (pb) {
        this.prevBest = ev.time;
        this.game.story.trackday[this.opts.layout.key] = { best: ev.time, carId: this.mine.carId, date: new Date().toISOString() };
      }
      recordCircuitLap(this.game.story, this.opts.layout.key, ev.time, this.mine, 'trackday', this.P.car.spec.pwr);
      recordCircuitAvg(this.game.story, this.opts.layout.key, tr.laps, this.mine);
      if (this.state === 'checker' && !this.bt) this.finish(); // バトル中なら、終わったあとの周で
    }
  }

  finish() {
    const g = this.game;
    if (this.state === 'done') return;
    this.state = 'done';
    this.session.controlsEnabled = false;
    this.session.coastBrake = 0.6;
    const tr = this.tracker;
    setTimeout(() => {
      if (g.mode !== this) return;
      const box = panel('走行会 — 結果',
        el('div', { class: 'reward' }, `ベストラップ ${fmtTime(tr.best)}　（${tr.laps.length}周）`),
        el('div', { class: 'hint' }, `自己ベスト ${fmtTime(this.prevBest)}　／　${this.carName}`),
        this.score.win + this.score.lose ? el('div', { class: 'hint' }, `SP バトル ${this.score.win}勝 ${this.score.lose}敗`) : null);
      const dlg = el('div', { class: 'screen dialog result' }, box);
      const menu = new Menu(g, [{ label: '街へ戻る', action: () => { menu.destroy(); dlg.remove(); this.leave(); } }]);
      box.appendChild(menu.root);
      g.ui.appendChild(dlg);
    }, 1200);
  }

  leave() {
    const g = this.game;
    const Town = this.opts.townMode;
    const pos = this.opts.returnPos;
    const best = this.tracker.best;
    g.transition(() => g.setMode(new Town(g, { area: pos.area, returnPos: pos, message: best ? `走行会ベスト ${fmtTime(best)}` : 'サーキットから戻りました' })));
  }

  pause() {
    const g = this.game;
    this.paused = true;
    const resume = () => { this.paused = false; };
    if (this.bt) { // バトル中（パッシングのあと〜決着）は、再開とリタイアだけ
      pauseMenu(g, 'サーキット走行会', [
        { label: '再開', action: resume },
        ...(this.bt.phase === 'race' ? [{ label: 'リタイア', sub: '敗北扱い', action: () => { resume(); this.endBattle('lose'); } }] : []),
      ], resume);
      return;
    }
    pauseMenu(g, 'サーキット走行会', [
      { label: '再開', action: () => { this.paused = false; } },
      { label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECU（走行会では自由に変更できます）', action: () => this.openSetting() },
      { label: `ライバル：${this.solo ? 'なし（1人で走る）' : 'あり'}`, sub: this.solo ? '選ぶと、ライバルが一緒に走ります（パッシングで SP バトル）' : '選ぶと、1人で走ります（タイムを狙うとき）', action: () => { this.setSolo(!this.solo); this.paused = false; } },
      { label: 'ピットからやり直す', sub: 'ホームストレートのグリッド後方へ（残り時間はそのまま）', action: () => { this.paused = false; this.toPit(); } },
      { label: '走行を終えて街へ戻る', sub: `ここまでのベスト ${fmtTime(this.tracker.best)}`, action: () => this.leave() },
    ], () => { this.paused = false; });
  }

  toPit() {
    const sp = this.path.posAt(-110, -2.5);
    this.P.car.place(sp.x, sp.z, sp.h, 0);
    if (!this.solo) this.P.car.ghostT = 3; // ストレートを走ってくるライバルと、少しの間ぶつからない
    const tr = this.tracker;
    tr.dist = -110; tr.prevS = null; tr.hint = -1; tr.started = false; tr.sector = 0; tr.curSectors = [];
    tr.lap = 0; // 記録（laps）は残す
    this.game.rig.reset();
  }

  openSetting() {
    const g = this.game;
    const car = this.mine;
    this.paused = true;
    openSetup(g, {
      carId: car.carId, equipped: car.equipped, setup: car.setup,
      onChange: (S) => { car.setup = S; this.session.applySetup(this.P, S); },
      onClose: () => { g.input.pressed.clear(); this.paused = false; },
    });
  }

  exit() {
    this.dialog?.remove?.();
    this.labels?.remove();
    this.session.dispose();
    this.hud.destroy();
    this.game.world.setCourse(null);
    this.game.mirrorModel = null;
  }
}
for (const [k, f] of Object.entries(RIVAL_METHODS)) if (!Object.prototype.hasOwnProperty.call(TrackDayMode.prototype, k)) TrackDayMode.prototype[k] = f;
