// Practice：タイムアタック / フリーラン
import { DriveSession, Recorder } from '../session.js';
import { Hud } from '../ui/hud.js';
import { el, Menu, panel } from '../ui/ui.js';
import { fmtTime, addRecord, putReplay, getReplay, loadRecords, savePracticeSetup, ruleRecords, tuneKey, sameTune } from '../save.js';
import { saveSettings } from '../input.js';
import { keysOf } from '../ui/guide.js';
import { buildCarModel, syncCarModel } from '../render/carModel.js';
import { CARS } from '../data/cars.js';
import { replayCar, replayPose } from './license.js';
import { openSetup } from '../ui/setup.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { LapTracker, Countdown, pauseMenu } from './common.js';
import { coursePath } from './town.js';
import { areaOfLayout } from '../data/map.js';
import { TitleMode } from './title.js';
import { ReplayMode } from './replay.js';
import { eqDriveDone, eqFailDialog } from './story.js';

const TA_LAPS = 3;

export class PracticeMode {
  constructor(game, opts) { this.game = game; this.opts = opts; }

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
    g.rig.setGallerySpots(path);
    this.session = new DriveSession(g, { corridor: path.corridor, path });
    const P = this.session.addCar({ carId, equipped, setup: this.opts.setup || null, color, isPlayer: true });
    this.laps = path.open ? 1 : layout.course.circuit ? layout.course.laps : TA_LAPS; // サーキットはコースごとの周回数（鈴鹿・富士は2周）
    // 本編の走行（opts.story）：決まった周回を走る。ta は目標タイム（ベストラップ）を上回れば成功
    this.sd = this.opts.story?.eq.drive || null;
    if (this.sd) this.laps = this.sd.laps;
    const sp = path.posAt((path.open ? path.startS : 0) - 8, 0);
    P.car.place(sp.x, sp.z, sp.h, 0);
    this.P = P;
    this.tracker = new LapTracker(path, -8);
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
    const all = loadRecords()[layout.key] || [], list = ruleRecords(all); // コースレコード・自己ベストは今のルールの記録だけ（旧ルールは B15 の物理の変更より前）
    this.tk = tuneKey(carId, equipped);
    const prev = list[0], mine = list.find((r) => sameTune(r, carId, this.tk)); // 同じ車種・同じ仕様（ノーマル／チューン）の記録
    this.recordBest = prev ? prev.best : null;
    this.carBest = mine ? mine.best : null; // 同じ車種の記録（B2）
    // ゴースト（B2）：TIME ATTACK で、同じ車種の記録（無ければコースレコード）のベストラップを毎周なぞる。ゴースト表示の操作（既定 P キー／パッドは右スティック←→）・ポーズで ON/OFF
    if (this.ta && !this.sd) this.setupGhost(mine || prev || all.find((r) => sameTune(r, carId, this.tk)) || all[0]); // 今のルールの記録が無ければ旧ルールの走りをゴーストに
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

  setupGhost(rec) {
    const g = this.game;
    this.ghostOn = g.settings.taGhost !== false;
    if (!rec) return;
    this.ghostRec = rec;
    getReplay(rec.id).then((rep) => {
      if (g.mode !== this || !rep) return;
      this.ghostRep = rep; this.ghostCar = replayCar(rep);
      const bi = rec.laps.indexOf(rec.best);
      this.ghostOff = rec.laps.slice(0, bi).reduce((a, b) => a + b, 0) + (rep.lead || 0); // ベストラップが始まる時刻（記録の中の）
      const model = buildCarModel(CARS[rep.carId], 0xff66cc, {});
      model.traverse((o) => { if (!o.isMesh || !o.material) return; const mk = (m) => { m = m.clone(); m.transparent = true; m.opacity = 0.32; m.depthWrite = false; return m; }; o.material = Array.isArray(o.material) ? o.material.map(mk) : mk(o.material); o.castShadow = false; });
      model.visible = false; g.world.scene.add(model); this.ghostModel = model;
    });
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
    if (this.state === 'count') this.countdown.update(dt);
    if (this.state === 'run') this.t += dt;
    this.session.update(dt);
    if (this.recorder && this.state === 'run') this.recorder.sample(dt, this.P.car);
    const ev = this.tracker.update(this.P.car, this.t);
    if (ev && this.state === 'run') this.onEvent(ev);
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
    this.hud.tc.innerHTML = `<div class="lap">${lapNo}</div><div class="time">${fmtTime(cur)}</div><div class="sectors">${this.sectorFlash}</div>`;
    const rows = tr.laps.map((l, i) => `<div class="${l === tr.best ? 'best' : ''}">L${i + 1} ${fmtTime(l)}</div>`).slice(-5).join('');
    const gh = this.ghostRec ? `<div class="lbl">GHOST ${this.ghostOn ? fmtTime(this.ghostRec.best) : 'OFF'}（${g.input.hintFor(keysOf('ghost', g.settings), 'R←→')}）</div>` : '';
    const rec = this.sd ? (this.sd.target ? `<div class="lbl">${this.sd.targetName} ${fmtTime(this.sd.target)}</div>` : '') : this.ta ? `<div class="lbl">RECORD ${fmtTime(this.recordBest)}</div><div class="lbl">${CARS[this.opts.carId].name}${this.tk === 'stock' ? '（ノーマル）' : '（チューン）'} ${fmtTime(this.carBest)}</div>${gh}` : '';
    this.hud.tr.innerHTML = `<div class="lbl">BEST</div><div class="big">${fmtTime(tr.best)}</div>${rec}<div class="laps">${rows}</div>`;
    this.hud.tl.innerHTML = `<div class="who">${this.opts.layout.name}</div><div class="hint">${this.sd ? `本編：${this.sd.label}` : this.ta ? (this.path.open ? 'TIME ATTACK' : 'TIME ATTACK ' + this.laps + '周') : 'FREE RUN　Escでメニュー'}</div>`;
    const gc = this.ghostModel?.visible ? this.ghostCar : null;
    this.hud.drawMap([...(gc ? [{ x: gc.x, z: gc.z, h: gc.h, color: 'rgba(255,102,204,0.7)' }] : []), { x: this.P.car.x, z: this.P.car.z, h: this.P.car.h, self: true }]);
  }

  onEvent(ev) {
    const tr = this.tracker;
    if (ev.type === 'sector') {
      const i = ev.idx - 1;
      const bestSecs = tr.sectors.map((s) => s[i]).filter((x) => x != null);
      const b = bestSecs.length ? Math.min(...bestSecs) : null;
      const diff = b != null ? ev.time - b : null;
      this.sectorFlash = `S${ev.idx} ${fmtTime(ev.time)} ${diff != null ? `<span class="${diff <= 0 ? 'neg' : 'pos'}">${diff <= 0 ? '−' : '+'}${Math.abs(diff).toFixed(3)}</span>` : ''}`;
    } else if (ev.type === 'lap') {
      const isBest = ev.time === tr.best;
      this.sectorFlash = `S3 ${fmtTime(tr.sectors[tr.sectors.length - 1][2])}`;
      this.hud.flash(fmtTime(ev.time), 2, isBest ? 'BEST LAP!' : `LAP ${ev.lap}`);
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
      tr.dist = -8; tr.prevS = null; tr.hint = -1; tr.lap = 0; tr.sector = 0; tr.curSectors = []; tr.started = false;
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
    const ok = !sd.target || tr.best <= sd.target;
    const laps = tr.laps.slice(0, this.laps);
    const spread = laps.length > 1 ? Math.max(...laps) - Math.min(...laps) : 0;
    const table = el('table', { class: 'rec-table' }, el('tr', {}, el('th', {}, 'LAP'), el('th', {}, 'TIME'), el('th', {}, 'ベストとの差')),
      ...laps.map((l, i) => el('tr', { class: l === tr.best ? 'best' : '' }, el('td', {}, String(i + 1)), el('td', { class: 'hl' }, fmtTime(l)), el('td', {}, l === tr.best ? '—' : `+${(l - tr.best).toFixed(3)}`))));
    setTimeout(() => {
      if (g.mode !== this) return;
      if (!ok) {
        eqFailDialog(g, story, `ベストラップ ${fmtTime(tr.best)}　${sd.targetName} ${fmtTime(sd.target)} に届かなかった…（あと ${(tr.best - sd.target).toFixed(3)} 秒）`, () => g.transition(() => g.setMode(new PracticeMode(g, this.opts))));
        return;
      }
      const box = panel(`本編 ${story.eq.id} — 走行記録`,
        el('div', { class: 'reward' }, sd.target ? `ベストラップ ${fmtTime(tr.best)}　${sd.targetName} ${fmtTime(sd.target)} を上回った！` : `${this.laps}周を走りきった　ベスト ${fmtTime(tr.best)}`),
        table,
        sd.consistency ? el('div', { class: 'hint' }, `周回のばらつき（最速と最遅の差）${spread.toFixed(3)} 秒`) : null);
      const dlg = el('div', { class: 'screen dialog result' }, box);
      const menu = new Menu(g, [{ label: '次へ', sub: 'ピットへ戻る', action: () => { menu.destroy(); dlg.remove(); eqDriveDone(g, story, sd.target ? '基準タイムを上回った！' : `${this.laps}周を走りきった`); } }]);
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
      id, date: new Date().toISOString(), laps: tr.laps, sectors: tr.sectors, best: tr.best,
      total: tr.laps.reduce((a, b) => a + b, 0), carId: this.opts.carId, tune: this.tk,
    };
    const replay = this.recorder.finish({ carId: this.opts.carId, equipped: this.opts.equipped, setup: this.opts.setup || null, color: this.opts.color, layoutKey: this.opts.layout.key });
    const rank = addRecord(this.opts.layout.key, rec);
    await putReplay(id, replay);
    setTimeout(() => this.showResult(rec, rank, replay), 1500);
  }

  showResult(rec, rank, replay) {
    const g = this.game;
    const table = el('table', { class: 'rec-table' }, el('tr', {}, el('th', {}, 'LAP'), el('th', {}, 'S1'), el('th', {}, 'S2'), el('th', {}, 'S3'), el('th', {}, 'TIME')));
    rec.laps.forEach((l, i) => {
      const s = rec.sectors[i];
      table.appendChild(el('tr', { class: l === rec.best ? 'best' : '' }, el('td', {}, String(i + 1)), el('td', {}, fmtTime(s[0])), el('td', {}, fmtTime(s[1])), el('td', {}, fmtTime(s[2])), el('td', { class: 'hl' }, fmtTime(l))));
    });
    const box = panel('TIME ATTACK RESULT',
      el('div', { class: 'reward' }, `BEST LAP ${fmtTime(rec.best)}　${rank === 0 ? '★ コースレコード更新！' : rank >= 0 ? `（${rank + 1}位）` : ''}`),
      table,
      el('div', { class: 'hint' }, `TOTAL ${fmtTime(rec.total)}　/　${new Date(rec.date).toLocaleString('ja-JP')}`));
    const dlg = el('div', { class: 'screen dialog result' }, box);
    const menu = new Menu(g, [
      { label: 'リプレイを見る', action: () => { menu.destroy(); g.transition(() => g.setMode(new ReplayMode(g, { layout: this.opts.layout, replay, record: rec, back: () => new PracticeMode(g, this.opts) }))); } },
      { label: 'もう一度走る', action: () => { menu.destroy(); g.transition(() => g.setMode(new PracticeMode(g, this.opts))); } },
      { label: 'PRACTICEメニューへ', action: () => { menu.destroy(); g.transition(() => g.setMode(new TitleMode(g, 'practice'))); } },
    ]);
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
  }

  pause() {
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
      { label: 'リスタート', action: () => g.transition(() => g.setMode(new PracticeMode(g, this.opts))) },
      ...(this.ghostRec ? [{ label: `ゴースト：${this.ghostOn ? 'ON' : 'OFF'}`, sub: `${CARS[this.ghostRec.carId]?.name || ''} ${fmtTime(this.ghostRec.best)} のベストラップ（${g.input.hintFor(`${keysOf('ghost', g.settings)} キー`, '右スティック←→')}でも切り替え）`, action: () => { this.ghostOn = !this.ghostOn; g.settings.taGhost = this.ghostOn; saveSettings(g.settings); this.paused = false; } }] : []),
      ...(this.ta ? [] : [{ label: 'セッティング', sub: '足回り・ブレーキ・ギア比・LSD・ダウンフォース・ECU（タイムアタック中は変更できません）', action: () => this.openSetting() }]),
      { label: 'PRACTICEメニューへ', action: () => g.transition(() => g.setMode(new TitleMode(g, 'practice'))) },
    ], () => { this.paused = false; });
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
    if (this.ghostModel) { // 複製した素材を返す（低-1：やり直すたびにたまらないように）
      this.game.world.scene.remove(this.ghostModel);
      this.ghostModel.traverse((o) => { if (o.isMesh && o.material) for (const m of [].concat(o.material)) m.dispose(); }); // 複製した素材だけ（形とテクスチャは他の車と共有なので返さない）
      this.ghostModel = null;
    }
    this.session.dispose();
    this.hud.destroy();
    this.game.world.setCourse(null);
    this.game.mirrorModel = null;
  }
}
