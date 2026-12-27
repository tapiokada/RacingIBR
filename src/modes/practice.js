// Practice：タイムアタック / フリーラン
import { DriveSession, Recorder } from '../session.js';
import { Hud } from '../ui/hud.js';
import { el, Menu, panel } from '../ui/ui.js';
import { fmtTime, addRecord, putReplay, getReplay, loadRecords, savePracticeSetup, ruleRecords, courseRecords, tuneKey, sameTune, validBest, theoBest, bestLapIndex } from '../save.js';
import { offTrack } from '../license/race.js';
import { refLaps, nextRefTarget } from '../ui/ranking.js';
import { saveSettings } from '../input.js';
import { keysOf } from '../ui/guide.js';
import { buildCarModel, syncCarModel } from '../render/carModel.js';
import { CARS } from '../data/cars.js';
import { replayCar, replayPose } from './license.js';
import { openSetup } from '../ui/setup.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { LapTracker, Countdown, pauseMenu, subMenuItem } from './common.js';
import { coursePath } from './town.js';
import { areaOfLayout, AREAS } from '../data/map.js';
import { TitleMode } from './title.js';
import { cityHas } from '../data/cityFeatures.js';
import { courseArrows } from '../render/courseArrows.js';
import { ReplayMode } from './replay.js';
import { eqDriveDone, eqFailDialog } from './story.js';
import { goalText, goalCheck, GOAL_HIT_DV } from '../data/eventquest_setup.js';

const TA_LAPS = 3;

// ゴーストの「距離 → 時刻」の表（B2：距離で合わせた差を出す）。off から dur 秒のあいだのゴーストの位置をコースに投影し、
// その周の走った距離（LapTracker と同じ数え方：スタートラインが 0、峠は計測区間のスタートが 0）と、周の始めからの時刻を並べる
export function ghostDistCurve(path, rep, off, dur, G) {
  const L = path.open ? path.raceLen : path.length, dt = 1 / (rep.rate || 30);
  const d = [], t = [];
  let hint = -1, prev = null, acc = 0;
  for (let tt = 0; tt <= dur + 1e-6; tt += dt) {
    replayPose(rep, off + tt, G);
    const pr = path.project(G.x, G.z, hint); hint = pr.i;
    if (prev == null) acc = path.open ? pr.s - path.startS : pr.s > L / 2 ? pr.s - L : pr.s;
    else {
      let ds = pr.s - prev;
      if (!path.open) { if (ds < -L / 2) ds += L; if (ds > L / 2) ds -= L; }
      if (Math.abs(ds) > 30) ds = 0;
      acc += ds;
    }
    prev = pr.s;
    if (!d.length || acc > d[d.length - 1] + 0.01) { d.push(acc); t.push(tt); } // 距離が増えた所だけ（止まった・戻った所は飛ばして単調に）
  }
  return { d: Float64Array.from(d), t: Float64Array.from(t), n: d.length };
}
// 走路外の判定（第6段階 H1）をする TIME ATTACK のコース：白線のあるサーキット（つくば・鈴鹿・富士・袖ヶ浦・茂木・菅生・ニュル）。
// 街・峠・首都高・尼崎・横浜のコースは道の外が壁や建物なので判定しない（道幅いっぱいを使っても INVALID にしない）
export function trackLimitsOn(area) {
  const A = AREAS[area];
  return !!A?.circuit && !A.highway && !A.amagasaki && !A.yokohama && !A.touge;
}
const GHOST_SRC_NAME = { self: '自己ベスト', record: 'コースレコード', import: '読み込んだゴースト' };

export class PracticeMode {
  constructor(game, opts) { this.game = game; this.opts = opts; }
  // 画面の下の操作ガイド（H4）：TIME ATTACK はリスタート・ゴースト、FREE RUN・本編の走行は車両リセット
  get guideCtx() { return this.ta && !this.sd ? 'ta' : 'free'; }

  enter() {
    const g = this.game;
    const { layout, carId, equipped, color, kind } = this.opts;
    this.ta = kind === 'ta';
    const path = coursePath(layout);
    this.path = path;
    this.area = areaOfLayout(layout);
    g.setArea(this.area);
    g.audio.playBgm(this.ta ? 'battle' : 'town');
    g.world.setCourse(path);
    if (this.ta && cityHas(this.area, 'arrows')) this.arrows = courseArrows(g.world.scene, path, this.area); // 急な角の矢印（バトルと同じ。見た目だけで、当たり判定は無い）
    g.rig.setGallerySpots(path);
    this.session = new DriveSession(g, { corridor: path.corridor, path });
    const P = this.session.addCar({ carId, equipped, setup: this.opts.setup || null, color, isPlayer: true });
    this.laps = path.open ? 1 : layout.course.circuit ? layout.course.laps : TA_LAPS; // サーキットはコースごとの周回数（鈴鹿・富士は2周）
    // 本編の走行（opts.story）：決まった周回を走る。ta は目標タイム（ベストラップ）を上回れば成功
    this.sd = this.opts.story?.eq.drive || null;
    if (this.sd) this.laps = this.sd.laps;
    this.goalHits = []; this.hitT = -9; // 短い走行の課題（sd.goal）：周ごとの壁への強い接触の回数
    const sp = path.posAt((path.open ? path.startS : 0) - 8, 0);
    P.car.place(sp.x, sp.z, sp.h, 0);
    this.P = P;
    this.tracker = new LapTracker(path, -8);
    // 走路外の周（H1）：TIME ATTACK（本編の走行は除く）のサーキットだけ。invalid：INVALID の周の番号（0 から）
    this.limits = this.ta && !this.sd && trackLimitsOn(this.area);
    this.invalid = []; this.lapOff = false;
    this.offCtx = { path, P, trk: new Map([[P, { tr: this.tracker }]]) }; // offTrack（license/race.js。レースと同じ判定）に渡す形
    this.recorder = this.ta && !this.sd ? new Recorder(30) : null;
    g.mirrorModel = P.model;
    if (g.rig.mode === 'gallery') g.rig.mode = 'chase';
    g.rig.reset();
    this.hud = new Hud(g.ui);
    this.hud.setMapCourse(path, this.area);
    this.t = 0;
    this.state = 'count';
    this.session.frozen = true;
    this.session.controlsEnabled = false;
    const all = (loadRecords()[layout.key] || []).filter((r) => Array.isArray(r?.laps) && Number.isFinite(r.best)), list = courseRecords(all); // コースレコード・自己ベストは今のルールの、自分で走った記録だけ（旧ルールは B15 の物理の変更より前。読み込んだゴーストは数えない）
    this.allRecs = all;
    this.tk = tuneKey(carId, equipped);
    const prev = list[0], mine = list.find((r) => sameTune(r, carId, this.tk)); // 同じ車種・同じ仕様（ノーマル／チューン）の記録
    this.recordBest = prev ? prev.best : null;
    this.carBest = mine ? mine.best : null; // 同じ車種の記録（B2）
    this.refs = this.ta && !this.sd ? refLaps(layout.key) : []; // 街・峠のコース：ライバルの参考タイム（1周あたり。HUD の「次の目標」）
    // ゴースト（B2）：TIME ATTACK で、選んだ記録（自己ベスト／コースレコード／読み込んだゴースト。ポーズで選ぶ）のベストラップを毎周なぞる。
    // ゴースト表示の操作（既定 P キー／パッドは右スティック←→）・ポーズで ON/OFF。差（HUD の Δ）は同じ距離の地点のゴーストの時刻との差
    if (this.ta && !this.sd) this.setupGhost(this.ghostCandidate(g.settings.taGhostSrc || 'self'));
    this.lastLap = null;
    this.sectorFlash = '';
    this.hud.flash(this.sd ? `本編 ${this.opts.story.eq.id}` : this.ta ? 'TIME ATTACK' : 'FREE RUN', 1.4, this.sd ? `${this.sd.label}　${layout.name}` : layout.name);
    this.countdown = new Countdown(g, this.hud, () => {
      this.state = 'run';
      this.session.frozen = false;
      this.session.controlsEnabled = true;
      this.tracker.start(this.t);
    });
  }

  // 有効な周の中のベスト（H1。走路外の周を除く。判定の無いコース・本編はすべての周）
  get vBest() { return validBest(this.tracker.laps, this.invalid); }
  // 今の走りの理論ベスト（M6。有効な周の区間ベストの合計）
  get vTheo() { return theoBest([{ sectors: this.tracker.sectors, invalid: this.invalid }]); }

  // ゴーストの候補（src：'self' 自己ベスト／'record' コースレコード／'import' 読み込んだゴースト）。無ければ次の候補
  ghostCandidate(src) {
    const all = this.allRecs, own = courseRecords(all), carId = this.opts.carId, tk = this.tk;
    const imps = all.filter((r) => r.imported);
    const pick = {
      self: () => own.find((r) => sameTune(r, carId, tk)) || ruleRecords(all, false).find((r) => !r.imported && sameTune(r, carId, tk)), // 今のルールに無ければ旧ルールの自分の走り
      record: () => own[0] || all.find((r) => !r.imported),
      import: () => imps.find((r) => r.id === this.game.settings.taGhostImp) || imps[0],
    };
    for (const k of [src, 'self', 'record', 'import']) { const r = pick[k]?.(); if (r) { this.ghostSrc = k; return r; } }
    return null;
  }

  setupGhost(rec) {
    const g = this.game;
    this.ghostOn = g.settings.taGhost !== false;
    this.disposeGhost();
    this.ghostRec = rec || null;
    if (!rec) return;
    const tok = (this.ghostTok = (this.ghostTok || 0) + 1);
    getReplay(rec.id).then((rep) => {
      if (g.mode !== this || !rep || tok !== this.ghostTok) return;
      this.ghostRep = rep; this.ghostCar = replayCar(rep);
      const bi = bestLapIndex(rec);
      this.ghostOff = rec.laps.slice(0, bi).reduce((a, b) => a + b, 0) + (rep.lead || 0); // ベストラップが始まる時刻（記録の中の）
      this.ghostCurve = ghostDistCurve(this.path, rep, this.ghostOff, rec.best, this.ghostCar);
      const model = buildCarModel(CARS[rep.carId], 0xff66cc, {});
      model.traverse((o) => { if (!o.isMesh || !o.material) return; const mk = (m) => { m = m.clone(); m.transparent = true; m.opacity = 0.32; m.depthWrite = false; return m; }; o.material = Array.isArray(o.material) ? o.material.map(mk) : mk(o.material); o.castShadow = false; });
      model.visible = false; g.world.scene.add(model); this.ghostModel = model;
    });
  }

  disposeGhost() {
    if (this.ghostModel) { // 複製した素材を返す（低-1：やり直すたびにたまらないように）
      this.game.world.scene.remove(this.ghostModel);
      this.ghostModel.traverse((o) => { if (o.isMesh && o.material) for (const m of [].concat(o.material)) m.dispose(); }); // 複製した素材だけ（形とテクスチャは他の車と共有なので返さない）
    }
    this.ghostModel = null; this.ghostRep = null; this.ghostCurve = null;
  }

  // ゴーストとの差（B2）：今の周の、自分が走った距離と同じ地点をゴーストが通った時刻との差（＋は遅れ）
  ghostDelta() {
    const C = this.ghostCurve, tr = this.tracker;
    if (!C || !this.ghostOn || this.state !== 'run' || !tr.started) return null;
    const L = this.path.open ? this.path.raceLen : this.path.length;
    const d = tr.dist - tr.lap * L;
    if (d < C.d[0] || d > C.d[C.n - 1]) return null;
    let lo = 0, hi = C.n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (C.d[m] <= d) lo = m; else hi = m; }
    const k = C.d[hi] > C.d[lo] ? (d - C.d[lo]) / (C.d[hi] - C.d[lo]) : 0;
    return this.t - tr.lapStart - (C.t[lo] + (C.t[hi] - C.t[lo]) * k);
  }

  updateGhost() {
    const m = this.ghostModel;
    if (!m) return;
    const tr = this.tracker, t = this.t - tr.lapStart;
    const show = this.ghostOn && this.state === 'run' && tr.started && t >= 0 && t <= this.ghostRec.best + 0.5;
    m.visible = show;
    if (show) { replayPose(this.ghostRep, this.ghostOff + t, this.ghostCar); syncCarModel(m, this.ghostCar); }
  }

  update(dt) {
    const g = this.game;
    if (this.paused) return;
    if (this.ghostRec && g.input.hit('ghost')) { this.ghostOn = !this.ghostOn; g.settings.taGhost = this.ghostOn; saveSettings(g.settings); this.hud.flash('', 1, `ゴースト ${this.ghostOn ? 'ON' : 'OFF'}`); }
    if (g.input.hitCode('Escape') && this.state !== 'done') { this.pause(); return; }
    // 1キーでリスタート（H6。既定 Backspace。共通設定のキー配置で変えられる）：TIME ATTACK の走行中・カウントダウン中
    if (this.ta && !this.sd && this.state !== 'done' && g.input.hit('restart')) { this.restart(); return; }
    if (this.state === 'count') this.countdown.update(dt);
    if (this.state === 'run') this.t += dt;
    this.session.update(dt); this.arrows?.update(this.P.car);
    if (this.recorder && this.state === 'run') this.recorder.sample(dt, this.P.car);
    if (this.sd?.goal) { // 壁への強い接触を周ごとに数える（1秒以内の続けての接触は1回）
      const dv = this.P.impactDv || 0; this.P.impactDv = 0;
      if (this.state === 'run' && dv > GOAL_HIT_DV && this.t - this.hitT > 1) { const k = this.tracker.lap; this.goalHits[k] = (this.goalHits[k] || 0) + 1; this.hud.flash('', 1, '壁に接触！'); }
      if (dv > GOAL_HIT_DV) this.hitT = this.t;
    }
    const ev = this.tracker.update(this.P.car, this.t);
    if (ev && this.state === 'run') this.onEvent(ev);
    // 走路外（H1）：4輪とも白線の外に出たら、その周は INVALID（周の終わりで invalid に入れる）
    if (this.limits && this.state === 'run' && this.tracker.started && !this.lapOff && offTrack(this.offCtx, this.P)) {
      this.lapOff = true;
      this.hud.flash('', 1.6, 'TRACK LIMITS — この周は INVALID（ベスト・ゴースト・記録に入りません）');
    }
    this.updateGhost();
    if (g.input.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (g.input.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, this.P.model, this.P.car);
    this.session.updateAudio(this.P);
    // HUD
    const tr = this.tracker;
    this.hud.update(dt);
    this.hud.drawTach(this.P.car);
    const cur = this.state === 'run' ? this.t - tr.lapStart : 0;
    const lapNo = this.sd ? `LAP <b>${Math.min(this.laps, tr.lap + 1)}</b>/${this.laps}` : this.path.open ? `残り <b>${(Math.max(0, this.path.raceLen - (tr.dist - tr.lap * this.path.raceLen)) / 1000).toFixed(2)}</b> km` : this.ta ? `LAP <b>${Math.min(this.laps, tr.lap + 1)}</b>/${this.laps}` : `LAP <b>${tr.lap + 1}</b>`;
    const dl = this.ghostDelta();
    const dlHtml = dl == null ? '' : `<div class="ghost-delta ${dl <= 0 ? 'neg' : 'pos'}">GHOST ${dl <= 0 ? '−' : '+'}${Math.abs(dl).toFixed(2)}</div>`;
    this.hud.tc.innerHTML = `<div class="lap">${lapNo}</div><div class="time">${fmtTime(cur)}</div>${dlHtml}<div class="sectors">${this.sectorFlash}</div>`;
    const vb = this.vBest, th = this.ta && !this.sd ? this.vTheo : null;
    const rows = tr.laps.map((l, i) => this.invalid.includes(i) ? `<div class="invalid">L${i + 1} ${fmtTime(l)} INVALID</div>` : `<div class="${l === vb ? 'best' : ''}">L${i + 1} ${fmtTime(l)}</div>`).slice(-5).join('');
    const gh = this.ghostRec ? `<div class="lbl">GHOST ${this.ghostOn ? `${GHOST_SRC_NAME[this.ghostSrc] || ''} ${fmtTime(this.ghostRec.best)}` : 'OFF'}（${g.input.hintFor(keysOf('ghost', g.settings), 'R←→')}）</div>` : '';
    // 次の目標（街・峠のコース）：自分のベスト（今回の走り・同じ仕様の記録の速いほう）より速い中で、いちばん遅いライバル
    let nx = '';
    if (this.refs.length) {
      const mb = [vb, this.carBest].filter((x) => x != null);
      const T = nextRefTarget(this.refs, mb.length ? Math.min(...mb) : null);
      nx = T ? `<div class="lbl next-target">次の目標 ${T.name} ${fmtTime(T.lap)}</div>` : `<div class="lbl next-target">参考タイムの全員より速い！</div>`;
    }
    const rec = this.sd ? (this.sd.target ? `<div class="lbl">${this.sd.targetName} ${fmtTime(this.sd.target)}</div>` : '') : this.ta ? `<div class="lbl">RECORD ${fmtTime(this.recordBest)}</div><div class="lbl">${CARS[this.opts.carId].name}${this.tk === 'stock' ? '（ノーマル）' : '（チューン）'} ${fmtTime(this.carBest)}</div>${gh}${nx}` : '';
    const cur0 = this.lapOff ? '<div class="lbl invalid">この周 INVALID（走路外）</div>' : '';
    const thH = th != null && th < vb - 0.0005 ? `<div class="lbl theo">理論ベスト ${fmtTime(th)}</div>` : ''; // 区間ベストの合計（ベストと同じなら出さない）
    this.hud.tr.innerHTML = `<div class="lbl">BEST</div><div class="big">${fmtTime(vb)}</div>${thH}${cur0}${rec}<div class="laps">${rows}</div>`;
    const gl = this.sd?.goal ? `<div class="hint eq-goal">課題：${goalText(this.sd.goal)}${this.sd.goal.type === 'clean' && this.goalHits.some((x) => x) ? `　接触 ${this.goalHits.reduce((a, x) => a + (x || 0), 0)}回` : ''}</div>` : '';
    this.hud.tl.innerHTML = `<div class="who">${this.opts.layout.name}</div><div class="hint">${this.sd ? `本編：${this.sd.label}` : this.ta ? (this.path.open ? 'TIME ATTACK' : 'TIME ATTACK ' + this.laps + '周') : 'FREE RUN　Escでメニュー'}</div>${gl}`;
    const gc = this.ghostModel?.visible ? this.ghostCar : null;
    this.hud.drawMap([...(gc ? [{ x: gc.x, z: gc.z, h: gc.h, color: 'rgba(255,102,204,0.7)', ghost: true }] : []), { x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, self: true }]);
  }

  onEvent(ev) {
    const tr = this.tracker;
    if (ev.type === 'sector') {
      const i = ev.idx - 1;
      const bestSecs = tr.sectors.filter((_, k) => !this.invalid.includes(k)).map((s) => s[i]).filter((x) => x != null); // INVALID の周の区間とは比べない
      const b = bestSecs.length ? Math.min(...bestSecs) : null;
      const diff = b != null ? ev.time - b : null;
      this.sectorFlash = `S${ev.idx} ${fmtTime(ev.time)} ${diff != null ? `<span class="${diff <= 0 ? 'neg' : 'pos'}">${diff <= 0 ? '−' : '+'}${Math.abs(diff).toFixed(3)}</span>` : ''}`;
    } else if (ev.type === 'lap') {
      const bad = this.lapOff;
      if (bad) this.invalid.push(ev.lap - 1);
      this.lapOff = false;
      const isBest = !bad && ev.time === this.vBest;
      this.sectorFlash = `S3 ${fmtTime(tr.sectors[tr.sectors.length - 1][2])}`;
      this.hud.flash(fmtTime(ev.time), 2, bad ? `LAP ${ev.lap}　INVALID（走路外を走った周）` : isBest ? 'BEST LAP!' : `LAP ${ev.lap}`);
      if (this.sd && tr.lap >= this.laps) this.finishStory();
      else if (this.ta && tr.lap >= this.laps) this.finishTA();
      else if (this.path.open) this.restartRun();
    }
  }

  // 峠のフリーラン：ゴール後しばらくしてスタート地点へ戻す
  restartRun() {
    clearTimeout(this.restartTimer);
    this.restartTimer = setTimeout(() => {
      if (this.game.mode !== this) return;
      const path = this.path;
      const sp = path.posAt(path.startS - 8, 0);
      this.P.car.place(sp.x, sp.z, sp.h, 0);
      const tr = this.tracker; // 記録（laps/sectors）は残して距離だけ戻す
      tr.dist = -8; tr.prevS = null; tr.hint = -1; tr.lap = 0; tr.sector = 0; tr.curSectors = []; tr.started = false; this.lapOff = false;
      this.state = 'count';
      this.session.frozen = true; this.session.controlsEnabled = false;
      this.game.rig.reset();
      this.countdown = new Countdown(this.game, this.hud, () => {
        this.state = 'run'; this.session.frozen = false; this.session.controlsEnabled = true; this.tracker.start(this.t);
      });
    }, 3500);
  }

  // 本編の走行の終わり：周回の記録を見せて、成功なら次へ（走行後の本文）、未達成なら再挑戦
  finishStory() {
    const g = this.game, sd = this.sd, tr = this.tracker, story = this.opts.story;
    this.state = 'done';
    this.session.controlsEnabled = false;
    this.session.coastBrake = 0.6;
    const laps = tr.laps.slice(0, this.laps);
    const gc = goalCheck(sd.goal, { laps, hits: laps.map((_, i) => this.goalHits[i] || 0) }); // 短い走行の課題（B17）
    const ok = (!sd.target || tr.best <= sd.target) && gc.ok;
    const spread = laps.length > 1 ? Math.max(...laps) - Math.min(...laps) : 0;
    const table = el('table', { class: 'rec-table' }, el('tr', {}, el('th', {}, 'LAP'), el('th', {}, 'TIME'), el('th', {}, 'ベストとの差')),
      ...laps.map((l, i) => el('tr', { class: l === tr.best ? 'best' : '' }, el('td', {}, String(i + 1)), el('td', { class: 'hl' }, fmtTime(l)), el('td', {}, l === tr.best ? '—' : `+${(l - tr.best).toFixed(3)}`))));
    setTimeout(() => {
      if (g.mode !== this) return;
      if (!ok) {
        const why = sd.target && tr.best > sd.target ? `ベストラップ ${fmtTime(tr.best)}　${sd.targetName} ${fmtTime(sd.target)} に届かなかった…（あと ${(tr.best - sd.target).toFixed(3)} 秒）` : `課題「${goalText(sd.goal)}」：${gc.msg}`;
        eqFailDialog(g, story, why, () => g.transition(() => g.setMode(new PracticeMode(g, this.opts))));
        return;
      }
      const box = panel(`本編 ${story.eq.id} — 走行記録`,
        el('div', { class: 'reward' }, sd.target ? `ベストラップ ${fmtTime(tr.best)}　${sd.targetName} ${fmtTime(sd.target)} を上回った！` : `${this.laps}周を走りきった　ベスト ${fmtTime(tr.best)}`),
        sd.goal ? el('div', { class: 'hint' }, `課題クリア：${gc.msg}`) : null,
        table,
        sd.consistency ? el('div', { class: 'hint' }, `周回のばらつき（最速と最遅の差）${spread.toFixed(3)} 秒`) : null);
      const dlg = el('div', { class: 'screen dialog result' }, box);
      const menu = new Menu(g, [{ label: '次へ', sub: 'ピットへ戻る', action: () => { menu.destroy(); dlg.remove(); eqDriveDone(g, story, sd.target ? '基準タイムを上回った！' : sd.goal ? '課題をクリアした！' : `${this.laps}周を走りきった`); } }]);
      box.appendChild(menu.root);
      g.ui.appendChild(dlg);
    }, 1500);
  }

  async finishTA() {
    const g = this.game;
    this.state = 'done';
    this.session.controlsEnabled = false;
    this.session.coastBrake = 0.6;
    const tr = this.tracker;
    const id = `${this.opts.layout.key}_${Date.now()}`;
    const rec = {
      id, date: new Date().toISOString(), laps: tr.laps, sectors: tr.sectors, best: this.vBest,
      total: tr.laps.reduce((a, b) => a + b, 0), carId: this.opts.carId, tune: this.tk,
      ...(this.invalid.length ? { invalid: [...this.invalid] } : {}), // 走路外の周（H1）。best はそれを除いたベスト
    };
    const replay = this.recorder.finish({ carId: this.opts.carId, equipped: this.opts.equipped, setup: this.opts.setup || null, color: this.opts.color, layoutKey: this.opts.layout.key });
    // 有効な周が1つも無い走り（全部の周が走路外）は記録に残さない（コースレコード・ゴーストに使えないため）
    const rank = rec.best == null ? -2 : addRecord(this.opts.layout.key, rec);
    if (rec.best != null) await putReplay(id, replay);
    setTimeout(() => this.showResult(rec, rank, replay), 1500);
  }

  showResult(rec, rank, replay) {
    const g = this.game;
    const table = el('table', { class: 'rec-table' }, el('tr', {}, el('th', {}, 'LAP'), el('th', {}, 'S1'), el('th', {}, 'S2'), el('th', {}, 'S3'), el('th', {}, 'TIME')));
    const inv = rec.invalid || [], bi = bestLapIndex(rec);
    rec.laps.forEach((l, i) => {
      const s = rec.sectors[i], bad = inv.includes(i);
      table.appendChild(el('tr', { class: bad ? 'invalid' : i === bi ? 'best' : '' }, el('td', {}, String(i + 1)), el('td', {}, fmtTime(s[0])), el('td', {}, fmtTime(s[1])), el('td', {}, fmtTime(s[2])), el('td', { class: 'hl' }, fmtTime(l) + (bad ? '　INVALID' : ''))));
    });
    const th = theoBest([rec]);
    const box = panel('TIME ATTACK RESULT',
      el('div', { class: 'reward' }, rec.best == null ? '有効な周がありません（どの周も走路外を走った）。記録には残りません' : `BEST LAP ${fmtTime(rec.best)}　${rank === 0 ? '★ コースレコード更新！' : rank >= 0 ? `（${rank + 1}位）` : ''}`),
      table,
      inv.length ? el('div', { class: 'hint' }, `INVALID の周（${inv.map((i) => i + 1).join('・')}周目）：4輪とも白線の外に出た周。ベスト・ゴースト・コースレコード・理論ベストには使いません`) : null,
      th != null ? el('div', { class: 'hint' }, `理論ベスト ${fmtTime(th)}（有効な周の区間ベスト S1＋S2＋S3 の合計${rec.best != null && rec.best - th > 0.0005 ? `。ベストラップまで あと ${(rec.best - th).toFixed(3)} 秒縮められる` : '。ベストラップと同じ'}）`) : null,
      this.refs.length && rec.best != null ? el('div', { class: 'hint' }, (() => { const T = nextRefTarget(this.refs, rec.best), beat = this.refs.filter((r) => r.lap >= rec.best).length; return `ライバルの参考タイム（1周あたり）：${this.refs.length}人中 ${beat}人より速い　${T ? `次の目標 ${T.name}（${T.car}）${fmtTime(T.lap)}　あと ${(rec.best - T.lap).toFixed(3)} 秒` : '全員より速い！'}`; })()) : null,
      el('div', { class: 'hint' }, `TOTAL ${fmtTime(rec.total)}　/　${new Date(rec.date).toLocaleString('ja-JP')}`));
    const dlg = el('div', { class: 'screen dialog result' }, box);
    const menu = new Menu(g, [
      { label: 'リプレイを見る', disabled: rec.best == null, sub: rec.best == null ? '有効な周が無い走りはリプレイを残しません' : undefined, action: () => { menu.destroy(); g.transition(() => g.setMode(new ReplayMode(g, { layout: this.opts.layout, replay, record: rec, back: () => new PracticeMode(g, this.opts) }))); } },
      { label: 'もう一度走る', action: () => { menu.destroy(); g.transition(() => g.setMode(new PracticeMode(g, this.opts))); } },
      { label: 'PRACTICEメニューへ', action: () => { menu.destroy(); g.transition(() => g.setMode(new TitleMode(g, 'practice'))); } },
    ]);
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
  }

  pause(select) {
    const g = this.game;
    this.paused = true;
    if (this.sd) {
      const story = this.opts.story;
      pauseMenu(g, `本編 ${story.eq.id}`, [
        { label: '再開', action: () => { this.paused = false; } },
        { label: 'はじめから走り直す', action: () => g.transition(() => g.setMode(new PracticeMode(g, this.opts))) },
        { label: '本編をやめて街に戻る', sub: '目的は未達成のまま（いつでも再挑戦できます）', action: () => { this.paused = false; this.state = 'done'; eqFailDialog(g, story, '走行を中断しました。', () => g.transition(() => g.setMode(new PracticeMode(g, this.opts)))); } },
      ], () => { this.paused = false; });
      return;
    }
    pauseMenu(g, 'PAUSE', [
      { label: '再開', action: () => { this.paused = false; } },
      { label: 'リスタート', sub: this.ta && !this.sd && !g.input.padActive() ? `走行中は ${keysOf('restart', g.settings)} キーでもすぐにリスタート` : undefined, action: () => g.transition(() => g.setMode(new PracticeMode(g, this.opts))) },
      ...(this.ghostRec ? [{ label: `ゴースト：${this.ghostOn ? 'ON' : 'OFF'}`, sub: `${GHOST_SRC_NAME[this.ghostSrc] || ''}　${CARS[this.ghostRec.carId]?.name || ''} ${fmtTime(this.ghostRec.best)} のベストラップ（${g.input.hintFor(`${keysOf('ghost', g.settings)} キー`, '右スティック←→')}でも切り替え）`, action: () => { this.ghostOn = !this.ghostOn; g.settings.taGhost = this.ghostOn; saveSettings(g.settings); this.paused = false; } }] : []),
      ...(this.ta && !this.sd ? [this.ghostPickItem()] : []),
      ...(this.ta ? [] : [{ label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECU（タイムアタック中は変更できません）', action: () => this.openSetting() }]),
      { label: 'PRACTICEメニューへ', action: () => g.transition(() => g.setMode(new TitleMode(g, 'practice'))) },
    ], () => { this.paused = false; }, { select });
  }

  // 1キーのリスタート（H6）：暗転して最初から（カウントダウンから）。何度押しても1回だけ
  restart() {
    if (this.restarting) return;
    this.restarting = true; this.state = 'done'; this.session.controlsEnabled = false;
    this.game.transition(() => this.game.setMode(new PracticeMode(this.game, this.opts)), 200);
  }

  // ゴーストを選ぶ（B2）：自己ベスト／コースレコード／読み込んだゴースト（1件ずつ）。選ぶと走りはそのまま、ゴーストだけ入れ替える
  ghostPickItem() {
    const g = this.game, all = this.allRecs, own = courseRecords(all), imps = all.filter((r) => r.imported);
    const self = own.find((r) => sameTune(r, this.opts.carId, this.tk)), top = own[0];
    const use = (src, rec) => () => {
      g.settings.taGhostSrc = src; if (src === 'import') g.settings.taGhostImp = rec.id;
      this.ghostOn = true; g.settings.taGhost = true; saveSettings(g.settings);
      this.setupGhost(rec); this.ghostSrc = src; this.paused = false;
      this.hud.flash('', 1.4, `ゴースト：${GHOST_SRC_NAME[src]} ${fmtTime(rec.best)}`);
    };
    const desc = (r) => `${CARS[r.carId]?.name || r.carId}${r.tune === 'stock' ? '（ノーマル）' : r.tune ? '（チューン）' : ''}　${fmtTime(r.best)}`;
    const cur = (r) => (this.ghostRec === r ? '　＜選択中＞' : '');
    return subMenuItem(g, {
      label: 'ゴーストを選ぶ', sub: `いま：${this.ghostRec ? `${GHOST_SRC_NAME[this.ghostSrc]}（${desc(this.ghostRec)}）` : 'なし'}`,
      reopen: (label) => this.pause(label),
      items: [
        { label: `自己ベスト${self ? cur(self) : ''}`, disabled: !self, sub: self ? `同じ車種・同じ仕様の1位　${desc(self)}` : 'この車種・この仕様の記録がまだありません', action: self ? use('self', self) : null },
        { label: `コースレコード${top ? cur(top) : ''}`, disabled: !top, sub: top ? `このコースの1位　${desc(top)}` : 'まだ記録がありません', action: top ? use('record', top) : null },
        ...imps.map((r) => ({ label: `読込：${desc(r)}${cur(r)}`, sub: `読み込んだゴースト（${r.srcPv ? `書き出したときの物理の版 ${r.srcPv}` : '版の記録なし'}。順位には入りません）`, action: use('import', r) })),
      ],
    });
  }

  openSetting() {
    const g = this.game;
    this.paused = true;
    openSetup(g, {
      carId: this.opts.carId, equipped: this.opts.equipped, setup: this.opts.setup,
      onChange: (S) => { this.opts.setup = S; this.session.applySetup(this.P, S); if (this.opts.setupKey) savePracticeSetup(this.opts.setupKey, S); },
      onClose: () => { g.input.pressed.clear(); this.paused = false; },
    });
  }

  exit() {
    this.ghostTok = (this.ghostTok || 0) + 1; // 読み込み中のゴーストを捨てる
    this.disposeGhost();
    this.arrows?.dispose(); this.arrows = null;
    this.session.dispose();
    this.hud.destroy();
    this.game.world.setCourse(null);
    this.game.mirrorModel = null;
  }
}
