// BGM（mp3）とエンジン音（WebAudio合成）
const BGM = {
  town: 'assets/audio/town_midnight_bliss.mp3',
  battle: 'assets/audio/battle.mp3',
  license: 'assets/audio/license_stand_up.mp3', // ライセンスセンター・ライセンス試験
};

// ---- タイヤスキール（第6段階 H7） ----
// すべり s（vehicle.js の wheelSlip＝縦・横のすべりをピークで割った合成。1 でグリップのピーク）から音量・高さ・荒さ。
//   0.8 未満：鳴らない／0.8〜1.0：限界の手前の小さな音（最大の 25% まで）／1.0〜1.7：大きくなり、荒く・低く・太くなる
//   前輪（アンダー）は高めで細い、後輪（オーバー）は低めで太い（左右に広げる）。両方が鳴っても合計の音量は以前（最大 0.18）と同じくらい
export const SQUEAL = {
  on: 0.8, peak: 1.0, full: 1.7, pre: 0.25, max: 0.13, total: 0.18,
  front: { f0: 1250, q: 7 },
  rear: { f0: 820, q: 4.5 },
};
export function squealParams(s, speed, axle = 'front') {
  const A = SQUEAL[axle] || SQUEAL.front;
  const sp = Math.min(1, Math.max(0, speed) / 5); // 止まりかけでは鳴らさない
  let k = 0;
  if (s > SQUEAL.peak) k = SQUEAL.pre + (1 - SQUEAL.pre) * Math.min(1, (s - SQUEAL.peak) / (SQUEAL.full - SQUEAL.peak));
  else if (s > SQUEAL.on) k = SQUEAL.pre * (s - SQUEAL.on) / (SQUEAL.peak - SQUEAL.on);
  const over = Math.max(0, Math.min(1, (s - SQUEAL.peak) / (SQUEAL.full - SQUEAL.peak))); // 限界をどれだけ超えたか
  return {
    gain: SQUEAL.max * k * sp,
    freq: A.f0 + Math.min(Math.max(0, speed), 40) * 6 - over * A.f0 * 0.22, // 速いほど少し高く、超えるほど低く
    q: A.q * (1 - 0.45 * over), // 超えるほど帯域が広い（ざらついた音）
    rough: over * sp,
  };
}
// 前輪・後輪それぞれのいちばん大きいすべり（浮いている輪＝wheelLoads が 0 の輪は数えない。car.slip と同じ。wheelSlip が無い車は car.slip を両方に）
export function axleSlip(car) {
  const ws = car.wheelSlip, wh = car.wheels, ld = car.wheelLoads;
  if (!ws || !wh) return [car.slip || 0, car.slip || 0];
  let f = 0, r = 0;
  for (let i = 0; i < 4; i++) { if (ld && !(ld[i] > 0)) continue; const v = ws[i] || 0; if (wh[i]?.front) f = Math.max(f, v); else r = Math.max(r, v); }
  return [f, r];
}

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
      a = this.newTrack(name);
      this.tracks[name] = a;
    }
    if (a.readyState) a.currentTime = 0;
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

  // 曲は2つ用意し、終わる少し前にもう1つ（頭で待たせてある）へつなぐ。1つを頭へ巻き戻してくり返す（loop）と、
  // その瞬間に読み込みと解読のやり直しが起きる（ライセンス試験の曲は 1分55秒ごと）
  newTrack(name) { const a = new Audio(BGM[name]); a.preload = 'auto'; a.volume = 0; return a; }
  update() {
    const n = this.current, a = n && this.tracks[n];
    if (!a || a.paused && !a.ended || !(a.duration > 0)) return;
    const left = a.duration - a.currentTime, S = (this.spare ||= {});
    if (left < 20 && !S[n]) S[n] = this.newTrack(n);
    if (left > 0.08 && !a.ended) return;
    const b = S[n]; if (!b) return;
    b.volume = a.volume; this.tracks[n] = b; S[n] = a;
    b.play()?.catch?.(() => {});
    setTimeout(() => { if (this.tracks[n] !== a) { a.pause(); a.currentTime = 0; } }, 400); // 次の出番のために頭へ戻しておく
  }

  // 曲の今の位置[s]（固まったときの記録用）
  bgmTime() { const a = this.current && this.tracks[this.current]; return a && !a.paused ? a.currentTime : null; }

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
    // タイヤスキール（H7）：前輪と後輪で別の音。前輪＝高めで細い音（真ん中）、後輪＝低めで太い音（左右に広げる）。
    // 限界を超えると（squealParams の rough）低い周期で音量を揺らして荒くする
    const sq = c.createBufferSource(); sq.buffer = this.noise; sq.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = SQUEAL.front.f0; bp.Q.value = SQUEAL.front.q;
    const sqg = c.createGain(); sqg.gain.value = 0;
    const sqr = c.createGain(); sqr.gain.value = 1; // 荒さ（揺らす）
    sq.connect(bp).connect(sqr).connect(sqg).connect(this.master);
    const bpR = c.createBiquadFilter(); bpR.type = 'bandpass'; bpR.frequency.value = SQUEAL.rear.f0; bpR.Q.value = SQUEAL.rear.q;
    const bpR2 = c.createBiquadFilter(); bpR2.type = 'bandpass'; bpR2.frequency.value = SQUEAL.rear.f0 * 1.07; bpR2.Q.value = SQUEAL.rear.q;
    const sqgR = c.createGain(); sqgR.gain.value = 0;
    const sqrR = c.createGain(); sqrR.gain.value = 1;
    const wide = (node, p) => { if (c.createStereoPanner) { const pn = c.createStereoPanner(); pn.pan.value = p; node.connect(pn).connect(sqgR); } else node.connect(sqgR); };
    sq.connect(bpR); sq.connect(bpR2); // 少しずらした2本を左右に（広がりのある後ろの音）
    wide(bpR, -0.45); wide(bpR2, 0.45);
    sqgR.connect(sqrR).connect(this.master);
    const rlfo = c.createOscillator(); rlfo.type = 'triangle'; rlfo.frequency.value = 22;
    const rdep = c.createGain(); rdep.gain.value = 0; rlfo.connect(rdep); rdep.connect(sqr.gain); rdep.connect(sqrR.gain);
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
    for (const n of [o1, o2, o3, sq, tb, wind, rd, kosc, rlfo]) n.start();
    const e = { spec, out, lp, o1, o2, o3, sqg, bp, sqgR, bpR, bpR2, rdep, rlfo, tbg, tb, wg, pan, kg, kosc, gg, grg, nodes: [o1, o2, o3, sq, tb, wind, rd, kosc, rlfo] };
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
    // スキール（H7）：前輪・後輪それぞれのいちばん大きいすべり（vehicle.js の wheelSlip。1＝グリップのピーク）から
    const [sf, sr] = axleSlip(car);
    const F = squealParams(sf, car.speed, 'front'), Rr = squealParams(sr, car.speed, 'rear');
    const cap = Math.min(1, SQUEAL.total / Math.max(1e-6, F.gain + Rr.gain)); // 前後が両方鳴っても合計は以前の最大（0.18）まで
    e.sqg.gain.setTargetAtTime(vol * F.gain * cap, t, 0.05);
    e.bp.frequency.setTargetAtTime(F.freq, t, 0.08); e.bp.Q.setTargetAtTime(F.q, t, 0.08);
    e.sqgR.gain.setTargetAtTime(vol * Rr.gain * cap * 0.7, t, 0.05); // 後輪は2本の帯域を足すので 0.7 倍で前輪と同じ大きさ
    e.bpR.frequency.setTargetAtTime(Rr.freq, t, 0.08); e.bpR2.frequency.setTargetAtTime(Rr.freq * 1.07, t, 0.08);
    e.bpR.Q.setTargetAtTime(Rr.q, t, 0.08); e.bpR2.Q.setTargetAtTime(Rr.q, t, 0.08);
    const rough = Math.max(F.rough, Rr.rough);
    e.rdep.gain.setTargetAtTime(rough * 0.45, t, 0.08); // 揺れの深さ（0＝なめらか）
    e.rlfo.frequency.setTargetAtTime(18 + rough * 16 + Math.random() * 4, t, 0.1);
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
    for (const e of this.engines) for (const g of [e.out, e.sqg, e.sqgR, e.tbg, e.wg, e.kg, e.gg, e.grg]) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, 0.03); }
  }

  destroyEngine(e) {
    if (!e) return;
    for (const n of e.nodes) { try { n.stop(); } catch (er) { /* */ } }
    try { e.out.disconnect(); e.sqg.disconnect(); e.sqgR.disconnect(); e.tbg.disconnect(); e.wg.disconnect(); e.kg.disconnect(); e.gg.disconnect(); e.grg.disconnect(); } catch (er) { /* */ }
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
