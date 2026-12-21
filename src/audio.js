// BGM（mp3）とエンジン音（WebAudio合成）
const BGM = {
  town: 'assets/audio/town_midnight_bliss.mp3',
  battle: 'assets/audio/battle.mp3',
  license: 'assets/audio/license_stand_up.mp3', // ライセンスセンター・ライセンス試験
};

export class AudioSys {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.tracks = {};
    this.current = null;
    this.engines = [];
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.applyVolume();
      // ノイズバッファ
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.pending) { const p = this.pending; this.pending = null; this.playBgm(p); }
  }

  applyVolume() {
    if (this.master) this.master.gain.value = this.settings.se;
    for (const t of Object.values(this.tracks)) t.volume = this.current && this.tracks[this.current] === t ? this.settings.bgm : t.volume;
  }

  playBgm(name) {
    if (this.current === name) return;
    const prev = this.current ? this.tracks[this.current] : null;
    this.current = name;
    if (prev) this.fade(prev, 0, 900, true);
    if (!name) return;
    let a = this.tracks[name];
    if (!a) {
      a = new Audio(BGM[name]);
      a.loop = true; a.volume = 0;
      this.tracks[name] = a;
    }
    a.currentTime = 0;
    const p = a.play();
    if (p && p.catch) p.catch(() => { this.pending = name; this.current = null; });
    this.fade(a, this.settings.bgm, 900, false);
  }

  fade(a, to, ms, stop) {
    const from = a.volume, t0 = performance.now();
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      a.volume = Math.max(0, Math.min(1, from + (to - from) * k));
      if (k < 1) requestAnimationFrame(tick);
      else if (stop) a.pause();
    };
    tick();
  }

  setBgmVolume(v) {
    this.settings.bgm = v;
    if (this.current && this.tracks[this.current]) this.tracks[this.current].volume = v;
  }

  // エンジン音
  createEngine(spec) {
    if (!this.ctx) return null;
    const c = this.ctx;
    const out = c.createGain(); out.gain.value = 0;
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 800; lp.Q.value = 2;
    const o1 = c.createOscillator(); o1.type = 'sawtooth';
    const o2 = c.createOscillator(); o2.type = 'square';
    const o3 = c.createOscillator(); o3.type = 'triangle';
    const g1 = c.createGain(); g1.gain.value = 0.5;
    const g2 = c.createGain(); g2.gain.value = 0.22;
    const g3 = c.createGain(); g3.gain.value = 0.35;
    o1.connect(g1).connect(lp); o2.connect(g2).connect(lp); o3.connect(g3).connect(lp);
    lp.connect(out);
    if (pan) { out.connect(pan); pan.connect(this.master); } else out.connect(this.master);
    // タイヤスキール
    const sq = c.createBufferSource(); sq.buffer = this.noise; sq.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 6;
    const sqg = c.createGain(); sqg.gain.value = 0;
    sq.connect(bp).connect(sqg).connect(this.master);
    // ターボ
    const tb = c.createOscillator(); tb.type = 'sine'; tb.frequency.value = 3000;
    const tbg = c.createGain(); tbg.gain.value = 0;
    tb.connect(tbg).connect(this.master);
    // 風切り
    const wind = c.createBufferSource(); wind.buffer = this.noise; wind.loop = true;
    const wlp = c.createBiquadFilter(); wlp.type = 'lowpass'; wlp.frequency.value = 500;
    const wg = c.createGain(); wg.gain.value = 0;
    wind.connect(wlp).connect(wg).connect(this.master);
    // 路面（A12）：縁石のガタガタ（低いノイズを縞の間隔で断続）・芝のこすれ・グラベルのザラザラ
    const rd = c.createBufferSource(); rd.buffer = this.noise; rd.loop = true;
    const klp = c.createBiquadFilter(); klp.type = 'lowpass'; klp.frequency.value = 160;
    const kam = c.createGain(); kam.gain.value = 0.5;
    const kosc = c.createOscillator(); kosc.type = 'square'; kosc.frequency.value = 10;
    const kdep = c.createGain(); kdep.gain.value = 0.5; kosc.connect(kdep).connect(kam.gain);
    const kg = c.createGain(); kg.gain.value = 0;
    const gbp = c.createBiquadFilter(); gbp.type = 'bandpass'; gbp.frequency.value = 380; gbp.Q.value = 0.8;
    const gg = c.createGain(); gg.gain.value = 0;
    const ghp = c.createBiquadFilter(); ghp.type = 'highpass'; ghp.frequency.value = 1800;
    const grg = c.createGain(); grg.gain.value = 0;
    rd.connect(klp).connect(kam).connect(kg); rd.connect(gbp).connect(gg); rd.connect(ghp).connect(grg);
    for (const g of [kg, gg, grg]) { if (pan) g.connect(pan); else g.connect(this.master); }
    for (const n of [o1, o2, o3, sq, tb, wind, rd, kosc]) n.start();
    const e = { spec, out, lp, o1, o2, o3, sqg, bp, tbg, tb, wg, pan, kg, kosc, gg, grg, nodes: [o1, o2, o3, sq, tb, wind, rd, kosc] };
    this.engines.push(e);
    return e;
  }

  updateEngine(e, car, vol = 1, panV = 0) {
    if (!e || !this.ctx || this.enginesPaused) return;
    const t = this.ctx.currentTime;
    const s = e.spec;
    const fire = (car.rpm / 60) * (s.cylinders / 2);
    const thr = car.input.throttle;
    e.o1.frequency.setTargetAtTime(fire, t, 0.02);
    e.o2.frequency.setTargetAtTime(fire * 0.5, t, 0.02);
    e.o3.frequency.setTargetAtTime(fire * 2, t, 0.02);
    e.lp.frequency.setTargetAtTime(500 + thr * 2200 + s.loud * 1500 + car.rpm * 0.15, t, 0.05);
    e.out.gain.setTargetAtTime(vol * (0.1 + thr * 0.16 + s.loud * 0.08), t, 0.05);
    const sl = Math.max(0, Math.min(1, (car.slip - 1.05) * 1.5)) * Math.min(1, car.speed / 5);
    e.sqg.gain.setTargetAtTime(vol * sl * 0.18, t, 0.05);
    e.bp.frequency.setTargetAtTime(900 + Math.min(car.speed, 40) * 8, t, 0.1);
    e.tb.frequency.setTargetAtTime(2500 + car.boost * 4000, t, 0.05);
    e.tbg.gain.setTargetAtTime(vol * Math.min(0.025, car.boost * 0.02), t, 0.05);
    e.wg.gain.setTargetAtTime(vol * Math.min(0.12, car.speed * car.speed * 0.00006), t, 0.1);
    if (e.pan) e.pan.pan.setTargetAtTime(panV, t, 0.05);
    // 路面の音（A12）：4輪のうち縁石・芝・グラベルに乗っている数（vehicle.js の surfRr。kerb 0.004・concrete 0.006・grass 0.05・gravel 0.15）
    let nK = 0, nG = 0, nR = 0;
    for (const rr of car.surfRr || []) { if (rr >= 0.1) nR++; else if (rr >= 0.03) nG++; else if (rr > 0.002) nK++; }
    const sp = Math.min(1, car.speed / 18), mv = car.speed > 1 ? 1 : 0;
    e.kg.gain.setTargetAtTime(vol * mv * (nK / 4) * (0.15 + 0.45 * sp), t, 0.03);
    e.kosc.frequency.setTargetAtTime(Math.max(4, Math.min(60, car.speed / 0.9)), t, 0.05); // 縞（約 0.9m）を踏む間隔
    e.gg.gain.setTargetAtTime(vol * mv * (nG / 4) * (0.1 + 0.3 * sp), t, 0.05);
    e.grg.gain.setTargetAtTime(vol * mv * (nR / 4) * (0.12 + 0.35 * sp), t, 0.05);
    // シフト（A12）：つながる瞬間のカチッという音。上げたときは回転が落ちる（エンジン音の周波数は rpm に付いてくる）
    if (e.gear != null && car.gear !== e.gear && car.gear > 0 && e.gear > 0) this.click(vol * 0.5, panV, car.gear > e.gear ? 2600 : 1800);
    // アクセルを戻した瞬間（A12）：高回転ならバックファイア（パンパン）、ターボならブローオフ（プシュー）
    const now = t;
    if (e.thr != null && e.thr > 0.6 && thr < 0.15 && car.rpm > s.redline * 0.55 && now - (e.popAt || 0) > 0.8) {
      e.popAt = now;
      if ((e.boostMax || 0) > 0.25 || car.boost > 0.25) this.blowoff(vol, panV);
      const n = 1 + Math.floor(Math.random() * (2 + s.loud * 3));
      for (let i = 0; i < n; i++) this.pop(vol * (0.45 + s.loud * 0.4), panV, now + 0.04 + i * (0.05 + Math.random() * 0.09));
    }
    e.boostMax = Math.max((e.boostMax || 0) * 0.98, car.boost || 0);
    e.gear = car.gear; e.thr = thr;
  }

  // 一度だけの音の出口（パンつき）
  sfxOut(vol, panV = 0) {
    const c = this.ctx, g = c.createGain(); g.gain.value = vol;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = panV; g.connect(p).connect(this.master); } else g.connect(this.master);
    return g;
  }
  burst(dur, at = this.ctx.currentTime) { const n = this.ctx.createBufferSource(); n.buffer = this.noise; n.start(at, Math.random() * 1.5, dur + 0.05); return n; }
  // 衝突（A12）：速度の変化 dv [m/s] に応じて。低い「ドン」と、強いときは金属・樹脂の「ガシャ」
  impact(dv, vol = 1, panV = 0, src = this) {
    if (!this.ctx || dv < 0.5) return;
    const c = this.ctx, t = c.currentTime;
    if (t - (src.hitAt || 0) < 0.12 && dv < (src.hitDv || 0) * 1.5) return; // こすり続けで鳴りっぱなしにしない（車ごと：遠くの車の当たりで自分の音が消えないように）
    src.hitAt = t; src.hitDv = dv;
    const k = Math.min(1, dv / 8);
    const out = this.sfxOut(vol * (0.25 + 0.75 * k), panV);
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.25);
    const og = c.createGain(); og.gain.setValueAtTime(0.9, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(og).connect(out); o.start(t); o.stop(t + 0.35);
    const n = this.burst(0.3, t), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700 + 1800 * k;
    const ng = c.createGain(); ng.gain.setValueAtTime(0.7, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12 + 0.2 * k);
    n.connect(lp).connect(ng).connect(out);
    if (dv > 3) { // 強い当たり：ボディがつぶれる音
      const m = this.burst(0.5, t + 0.01), bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200; bp.Q.value = 3;
      const mg = c.createGain(); mg.gain.setValueAtTime(0.6 * k, t); mg.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
      m.connect(bp).connect(mg).connect(out);
    }
  }
  click(vol, panV, f = 2400) {
    if (!this.ctx || vol < 0.02) return;
    const c = this.ctx, t = c.currentTime, out = this.sfxOut(vol, panV);
    const n = this.burst(0.05, t), bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = 4;
    const g = c.createGain(); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    n.connect(bp).connect(g).connect(out);
  }
  pop(vol, panV, at) {
    if (!this.ctx || vol < 0.02) return;
    const c = this.ctx, out = this.sfxOut(vol, panV);
    const n = this.burst(0.08, at), bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 180 + Math.random() * 220; bp.Q.value = 1.2;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.setValueAtTime(2.2, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.06);
    n.connect(bp).connect(g).connect(out);
  }
  blowoff(vol, panV) {
    if (!this.ctx || vol < 0.02) return;
    const c = this.ctx, t = c.currentTime, out = this.sfxOut(vol * 0.35, panV);
    const n = this.burst(0.45, t), bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2;
    bp.frequency.setValueAtTime(3200, t); bp.frequency.exponentialRampToValueAtTime(1100, t + 0.4);
    const g = c.createGain(); g.gain.setValueAtTime(0.8, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    n.connect(bp).connect(g).connect(out);
  }

  // ポーズ中はエンジン音（スキール・ターボ・風切りも）を消す。再開すると次の updateEngine で戻る
  setEnginesPaused(on) {
    if (!this.ctx || this.enginesPaused === on) return;
    this.enginesPaused = on;
    if (!on) return;
    const t = this.ctx.currentTime;
    for (const e of this.engines) for (const g of [e.out, e.sqg, e.tbg, e.wg, e.kg, e.gg, e.grg]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.03); }
  }

  destroyEngine(e) {
    if (!e) return;
    for (const n of e.nodes) { try { n.stop(); } catch (er) { /* */ } }
    try { e.out.disconnect(); e.sqg.disconnect(); e.tbg.disconnect(); e.wg.disconnect(); e.kg.disconnect(); e.gg.disconnect(); e.grg.disconnect(); } catch (er) { /* */ }
    this.engines = this.engines.filter((x) => x !== e);
  }

  destroyAllEngines() { for (const e of [...this.engines]) this.destroyEngine(e); }

  beep(freq = 880, dur = 0.15, vol = 0.3) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = freq; o.type = 'square';
    g.gain.value = vol;
    g.gain.setTargetAtTime(0, this.ctx.currentTime + dur * 0.7, 0.03);
    o.connect(g).connect(this.master);
    o.start(); o.stop(this.ctx.currentTime + dur + 0.1);
  }
}
