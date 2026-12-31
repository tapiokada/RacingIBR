import { aeroWing } from './data/parts.js';
import { updateDraft } from './physics/draft.js';
// 走行セッション：車両・物理・カメラ・音の管理
import { Vehicle, collideCars, carsOverlap } from './physics/vehicle.js';
import { resolveWalls } from './physics/track.js';
import { citySpot } from './physics/cityspot.js';
import { buildSpec } from './physics/spec.js';
import { buildCarModel, syncCarModel, addHeadlights } from './render/carModel.js';
import { CARS } from './data/cars.js';
import { tireLife } from './save.js';
import { LineAssist } from './render/lineassist.js';
import { carFxOf } from './render/effects.js';

// 共通設定のスピン防止アシスト（アクセル時・ニュートラル時・ブレーキ時、0〜10）
const spinLevels = (s) => ({ accel: s.spinAccel ?? 0, neutral: s.spinNeutral ?? 0, brake: s.spinBrake ?? 0 });

const PHYS_DT = 1 / 500;
export const KEY_STEER_UP = 5; // キーのハンドル（なめらか）：切っていく速さ[1/s]（0.2 秒で上限）。戻すのはこの2倍
// リセット直後の車：GHOST_T 秒は点滅して、ほかの車とぶつからない（すり抜ける）。その時点でまだ重なっていれば、離れるまで続ける
export const GHOST_T = 3;

export class DriveSession {
  constructor(game, { corridor, path = null }) {
    this.game = game;
    this.corridor = corridor;
    this.path = path;
    this.entries = [];
    this.player = null;
    this.acc = 0;
    this.time = 0;
    this.controlsEnabled = true;
    this.frozen = false;
    this.flash = 0;
  }

  // 共通設定の変更（ポーズ中に変えたトランスミッション・スピン防止アシスト）を自分の車にすぐ反映する
  applySettings() {
    const s = this.game.settings, P = this.player?.car;
    if (!P) return;
    P.auto = s.transmission === 'AT' || !!this.player.ai; // AI が運転している間（観戦・ゼロの周回）は AT（AI はシフトを操作しない。ポーズで設定を変えても MT に戻さない）
    P.setSpinAssist(spinLevels(s));
    P.tireMode = s.tireMgmt || 'normal';
  }

  addCar({ carId, equipped, setup = null, color, isPlayer = false, name = '', ai = null, fuel = null, specFn = null, livery = null }) {
    const spec = specFn ? specFn(buildSpec(carId, equipped, setup)) : buildSpec(carId, equipped, setup); // specFn：作った諸元を書き換える（ライセンス試験の車のセッティング）
    const s = this.game.settings;
    // ABS・TCSはセッティング（車ごと）。未設定なら共通設定の値
    const lv = (k) => (setup && setup[k] != null ? setup[k] : s[k]);
    const car = new Vehicle(spec, { auto: isPlayer ? s.transmission === 'AT' : true, abs: isPlayer ? lv('absLevel') : 10, tcs: isPlayer ? lv('tcsLevel') : 0, spin: isPlayer ? spinLevels(s) : 0, absCorner: isPlayer, fuel, ground: this.game.world.ground || null, tireLife: fuel && fuel.rec && spec.tire.race ? tireLife(fuel.rec, spec.tire.id) : null });
    const model = buildCarModel(CARS[carId], color, { aero: equipped.aero, tirewidth: equipped.tirewidth, wheel: equipped.wheel, wing: aeroWing(equipped.aero), livery });
    this.game.world.scene.add(model);
    if (isPlayer) { addHeadlights(model); car.tireMode = s.tireMgmt || 'normal'; } // タイヤの減り方（AI は hard）
    const engine = this.game.audio.createEngine(spec);
    const e = { car, model, engine, isPlayer, name, ai, color, carId, equipped, setup, specFn, flash: 0 };
    this.entries.push(e);
    if (isPlayer) this.player = e;
    return e;
  }

  // セッティング変更をその場で反映（位置・速度は維持）
  applySetup(e, setup) {
    e.setup = setup;
    const spec = e.specFn ? e.specFn(buildSpec(e.carId, e.equipped, setup)) : buildSpec(e.carId, e.equipped, setup); // チューン・試験車のセッティングは保つ
    const c = e.car;
    const keep = { x: c.x, z: c.z, h: c.h, vu: c.vu, vv: c.vv, w: c.w, gear: c.gear };
    const fuel = c.fuel;
    c.setSpec(spec);
    c.fuel = fuel;
    const gs = this.game.settings;
    if (e.isPlayer) { c.absLevel = setup?.absLevel ?? gs.absLevel; c.tcsLevel = setup?.tcsLevel ?? gs.tcsLevel; }
    c.place(keep.x, keep.z, keep.h, 0);
    c.vu = keep.vu; c.vv = keep.vv; c.w = keep.w;
    c.gear = Math.min(keep.gear, spec.gears.length);
    c.om.fill(c.vu / spec.tireRadius);
    this.game.audio.destroyEngine(e.engine);
    e.engine = this.game.audio.createEngine(spec);
  }

  removeCar(e) {
    this.game.world.scene.remove(e.model);
    this.game.audio.destroyEngine(e.engine);
    this.entries = this.entries.filter((x) => x !== e);
  }

  readPlayerInput(dt) {
    const inp = this.game.input;
    const p = this.player;
    if (!p) return;
    const car = p.car;
    const prev = car.input;
    // 操作できない間（パッシングの会話など）：止まりかけたらブレーキを踏んで保持（坂で転がらないように）
    if (!this.controlsEnabled) { car.input = { throttle: 0, brake: this.frozen || Math.abs(car.vu) < 1.5 ? 1 : this.coastBrake || 0, steer: 0 }; return; }
    // パーシャル（一定開度）：開度はセッティングで設定
    const pT = (p.setup?.partialThrottle ?? 50) / 100, pB = (p.setup?.partialBrake ?? 40) / 100;
    const kT = inp.held('throttle') ? 1 : inp.held('partialThrottle') ? pT : 0;
    const kB = inp.held('brake') ? 1 : inp.held('partialBrake') ? pB : 0;
    // ゲームパッド（A2b）：トリガーはアナログなので、キー向けのなめらか（ramp）はほぼ使わない（速い変化だけ少し丸める）
    const pad = inp.pad || { steer: 0, throttle: 0, brake: 0 };
    const tT = Math.max(kT, pad.throttle || 0), tB = Math.max(kB, pad.brake || 0);
    const padOn = !!inp.padActive?.(); // 最後に触ったのがパッド
    const padT = (pad.throttle || 0) > kT || (padOn && !kT), padB = (pad.brake || 0) > kB || (padOn && !kB);
    const ramp = (a, b, r) => a + Math.max(-r * dt, Math.min(r * dt, b - a));
    // ハンドル：キーはオン・オフなので、そのままだと押すたびに上限まで切れて離すと戻る（切る・戻すをくり返すと前輪が強く滑り、
    // タイヤが早く減る）。なめらか（標準）：押している間に 0.2 秒で上限まで切れていき（KEY_STEER_UP）、離すと 0.1 秒で戻る。
    // 軽く短く押せば小さく切れ、押す長さで切れ角を調整できる
    const kSteer = (inp.held('right') ? 1 : 0) - (inp.held('left') ? 1 : 0);
    let steer = kSteer;
    if (!kSteer && (pad.steer || padOn)) steer = pad.steer || 0; // スティック：倒した量そのまま（デッドゾーン・感度は input.js の padSteerValue）
    else if ((this.game?.settings?.keySteer ?? 'smooth') === 'smooth') {
      const ps = prev.steer || 0, up = kSteer !== 0 && Math.abs(kSteer) >= Math.abs(ps) && Math.sign(kSteer) !== -Math.sign(ps);
      steer = ramp(ps, kSteer, up ? KEY_STEER_UP : KEY_STEER_UP * 2);
    }
    car.input = { throttle: ramp(prev.throttle, tT, padT ? 40 : tT > prev.throttle ? 7 : 12), brake: ramp(prev.brake, tB, padB ? 40 : 10), steer, handbrake: ramp(prev.handbrake || 0, inp.held('handbrake') ? 1 : 0, 12), reverse: ramp(prev.reverse || 0, inp.held('reverse') ? 1 : 0, 7) };
    if (this.fatigueFilter) this.fatigueFilter(car, dt); // 耐久のドライバーの体力（physics/driver.js）
    if (this.inputFilter) this.inputFilter(car); // ピットロードの速度制限など
    if (inp.hit('reset')) {
      // resetRule: 'battle' = 10km/h以下のときだけ、10m後方へ
      if (this.resetRule === 'battle') {
        if (Math.abs(car.vu) * 3.6 > 10) { this.onResetDenied && this.onResetDenied(); }
        else { this.resetPlayer(-10); return; }
      } else { this.resetPlayer(); return; }
    }
    if (inp.hit('shiftUp')) car.manualShift(1);
    if (inp.hit('shiftDown')) car.manualShift(-1);
  }

  // 車両リセット：進行方向前向き・道路中央・0km/h
  resetPlayer(back = 0) {
    const car = this.player.car;
    let x, z, h;
    const rp = this.resetPose && this.resetPose(back); // モードが決める向き（首都高：車線の進行方向。逆走にしない）
    let y = null;
    if (rp) { x = rp.x; z = rp.z; h = rp.h; y = rp.y ?? null; }
    else if (this.path) {
      const pr = this.path.project(car.x, car.z, -1);
      const p = this.path.posAt(pr.s + back, 0);
      x = p.x; z = p.z; h = p.h; y = p.y ?? null; // 路面の高さ（尼崎の跨線橋など）
    } else if (this.corridor.city) { // 街：左車線の中央・今の向きに近い車線・分離帯や壁から離れた所（交差する道・反対向きを選ばない）
      const p = citySpot(this.corridor, { x: car.x, z: car.z, h: car.h, y: car.y });
      x = p.x; z = p.z; h = p.h; y = p.y;
    } else {
      // 一番近い道路の区間へ。立体交差のある街（leveled）では、車の高さに近い路面を優先し（高さの差を距離に加える）、
      // その路面の高さで置く（橋・連絡路の上でリセットしても、下の地面に落とさない）。交差点の丸い路面（長さ0）は向きに使わない
      const lev = this.corridor.leveled;
      let best = null, bd = 1e18;
      for (const sg of this.corridor.segs) {
        const dx = sg.bx - sg.ax, dz = sg.bz - sg.az, l2 = dx * dx + dz * dz;
        if (l2 < 1e-6) continue;
        const t = Math.max(0, Math.min(1, ((car.x - sg.ax) * dx + (car.z - sg.az) * dz) / l2));
        const px = sg.ax + dx * t, pz = sg.az + dz * t;
        const dy = lev && sg.y != null && Number.isFinite(car.y) ? Math.max(0, Math.abs(sg.y - car.y) - 1) * 10 : 0;
        const d = (px - car.x) ** 2 + (pz - car.z) ** 2 + dy * dy;
        if (d < bd) { bd = d; best = { px, pz, dx, dz, y: sg.y }; }
      }
      const [f0, f1] = car.fwd();
      const sgn = best.dx * f0 + best.dz * f1 >= 0 ? 1 : -1;
      x = best.px; z = best.pz; h = Math.atan2(best.dx * sgn, best.dz * sgn);
      if (lev && best.y != null) y = best.y;
    }
    car.place(x, z, h, 0, y);
    car.ghostT = GHOST_T;
    car.input = { throttle: 0, brake: 0, steer: 0 };
    car.steer = 0;
    car.gear = 1;
    this.game.rig.reset();
    this.onReset && this.onReset();
  }

  update(dt) {
    this.readPlayerInput(dt);
    for (const e of this.entries) e.car.held = this.frozen; // 停止保持中（店・GS・カウントダウン等）
    if (this.frozen) {
      for (const e of this.entries) { e.car.vu = 0; e.car.vv = 0; e.car.w = 0; }
    }
    // sleep：遠くの車（ライセンス試験のニュル混走。コース上の位置だけ簡易に進める）は運転・物理・当たり・描画をしない
    const act = this.entries.some((e) => e.sleep) ? this.entries.filter((e) => !e.sleep) : this.entries;
    const others = (e) => act.filter((x) => x !== e).map((x) => x.car);
    for (const e of act) if (e.ai && !this.frozen && !(e.aiOverride && e.aiOverride(dt, others(e)))) e.ai.update(dt, others(e)); // aiOverride：AI のピットインなど（true の間は RaceAI の代わりに運転）
    updateDraft(act.map((e) => e.car), dt);
    this.acc += Math.min(dt, 0.05);
    const dv0 = this.player?.sfxDv || 0; // 振動：このフレームの当たり（A2b）
    let n = 0;
    while (this.acc >= PHYS_DT && n < 40) {
      this.acc -= PHYS_DT; n++;
      for (const e of act) {
        const before = e.car.speed;
        e.car.step(PHYS_DT);
        const hit = resolveWalls(e.car, this.corridor);
        if (hit > 0) { e.impact = Math.max(e.impact || 0, before); e.impactDv = Math.max(e.impactDv || 0, hit / e.car.m); e.sfxDv = Math.max(e.sfxDv || 0, hit / e.car.m); e.fxDv = Math.max(e.fxDv || 0, hit / e.car.m); } // impactDv：壁に当たった強さ（速度の変化 m/s）。fxDv：火花・カメラの揺れ（B13。sfxDv は音で消すので別に持つ）
      }
      for (let i = 0; i < act.length; i++)
        for (let j = i + 1; j < act.length; j++) {
          const a = act[i].car, b = act[j].car;
          if (a.ghostT > 0 || b.ghostT > 0) continue; // リセット直後はすり抜け
          if (Math.abs(a.x - b.x) < 8 && Math.abs(a.z - b.z) < 8) {
            const imp = collideCars(a, b); // 当たりの強さを効果音へ（A12）
            if (imp > 0) { act[i].sfxDv = Math.max(act[i].sfxDv || 0, imp / a.m); act[j].sfxDv = Math.max(act[j].sfxDv || 0, imp / b.m); act[i].fxDv = Math.max(act[i].fxDv || 0, imp / a.m); act[j].fxDv = Math.max(act[j].fxDv || 0, imp / b.m); }
          }
        }
    }
    this.updateGhost(dt);
    this.rumble(dv0);
    this.time += dt;
    this.watchdog(dt);
    this.syncModels(dt);
    this.updateFx(dt);
    this.updateLineAssist();
  }

  // 車の絵を今の位置に合わせる
  syncModels(dt = 0) {
    for (const e of this.entries) {
      if (e.sleep) { e.model.visible = false; continue; }
      if (e.flash > 0) e.flash -= dt;
      const fl = e.flash > 0 ? (Math.sin(e.flash * 40) > 0 ? 1 : 0) : 0;
      syncCarModel(e.model, e.car, { flash: fl });
      // リセット直後の点滅（約 7 回/秒。運転席・ボンネット視点の自分の車は消さない）
      const inside = e === this.player && (this.game.rig?.mode === 'cockpit' || this.game.rig?.mode === 'hood');
      e.model.visible = !(e.car.ghostT > 0) || inside || Math.sin(e.car.ghostT * 44) > -0.3;
    }
  }

  // ゲームパッドの振動（A2b）：壁・車に当たった（速度の変化に応じて強く・長く）／縁石（強め）・芝・グラベル（弱く）。
  // 4輪のうち乗っている数と速さで。input.rumble が設定の強さを掛け、パッドを使っていないときは何もしない
  rumble(dv0) {
    const inp = this.game.input, P = this.player;
    if (!inp?.rumble || !P || P.sleep || this.frozen) return;
    const dv = P.sfxDv || 0;
    if (dv > dv0 && dv > 0.6) { const k = Math.min(1, dv / 8); inp.rumble(0.35 + 0.65 * k, 0.5 + 0.5 * k, 110 + 220 * k); return; }
    const car = P.car;
    if (car.speed < 2) return;
    let nK = 0, nG = 0;
    for (const rr of car.surfRr || []) { if (rr >= 0.03) nG++; else if (rr > 0.002) nK++; }
    if (!nK && !nG) return;
    const sp = Math.min(1, car.speed / 25);
    if (nK) inp.rumble(0.12 + 0.25 * sp * (nK / 4), 0.25 + 0.45 * sp * (nK / 4), 90);
    else inp.rumble(0.08 * (nG / 4), 0.15 + 0.2 * sp * (nG / 4), 90);
  }

  // 走りの演出（B13）：タイヤスモーク・火花（render/effects.js）。自分の車が当たったらカメラを揺らす
  updateFx(dt) {
    const p = this.player;
    if (p?.fxDv && !p.sleep) this.game.rig?.bump?.(p.fxDv);
    const fx = carFxOf(this.game.world);
    const lv = this.game.settings.fxLevel; // 処理の軽減：煙・火花（low：自分の車だけ、off：出さない）
    if (fx && fx.enabled !== (lv !== 'off')) fx.setEnabled(lv !== 'off');
    if (fx) fx.update(dt, lv === 'low' ? this.entries.filter((e) => e.isPlayer) : this.entries, this.game.rig?.camera);
  }

  // 走行ラインのアシスト（共通設定 lineAssist）：コースのある走行（path）だけ。設定を切り替えたらその場で出し入れ
  updateLineAssist() {
    const on = !!this.game.settings.lineAssist && !!this.path && !!this.player && !this.player.sleep && !this.noLineAssist;
    if (!on) { if (this.lineAssist) { this.lineAssist.dispose(); this.lineAssist = null; } return; }
    if (!this.lineAssist) this.lineAssist = new LineAssist(this.game.world.scene, this.path);
    this.lineAssist.update(this.player.car, this.game.world.ground || null);
  }

  // すり抜けの残り時間：0 になる時点でほかの車と重なっていれば、重なりが解けるまで延ばす
  updateGhost(dt) {
    for (const e of this.entries) {
      const c = e.car;
      if (!(c.ghostT > 0)) continue;
      c.ghostT -= dt;
      if (c.ghostT <= 0 && this.entries.some((o) => o !== e && Math.abs(o.car.x - c.x) < 8 && Math.abs(o.car.z - c.z) < 8 && carsOverlap(c, o.car))) c.ghostT = 0.1;
    }
  }

  // 変な状態の自動リセット：物理の値が壊れた（NaN・無限大・ありえない速さ）、長く宙に浮いている、ひっくり返ったまま。
  // 直前の正常な位置（全輪接地・姿勢が普通）に戻してから、いつものリセット（道路中央・進行方向・0km/h）をする
  watchdog(dt) {
    for (const e of this.entries) {
      if (e.sleep) continue;
      const c = e.car;
      const broken = ![c.x, c.z, c.y, c.h, c.vu, c.vv, c.vy].every(Number.isFinite) || c.speed * 3.6 > 500;
      const flipped = Math.abs(c.ph) > 1.1 || Math.abs(c.th) > 1.1;
      if (!broken && c.air === 0 && !flipped) { e.lastGood = { x: c.x, z: c.z, y: c.y, h: c.h }; e.weirdT = 0; continue; }
      e.weirdT = (e.weirdT || 0) + dt;
      const fly = c.air > 2.5, stuckFlip = flipped && e.weirdT > 1.5;
      if (!(broken || fly || stuckFlip) || this.frozen) continue;
      const g = e.lastGood;
      if (g) { c.x = g.x; c.z = g.z; c.y = g.y; c.h = g.h; }
      c.vu = 0; c.vv = 0; c.vy = 0; c.w = 0; c.th = 0; c.dth = 0; c.ph = 0; c.dph = 0; c.air = 0;
      e.weirdT = 0;
      if (e === this.player) {
        this.resetPlayer();
        const hud = this.game.mode && this.game.mode.hud;
        if (hud && hud.flash) hud.flash('自動リセット', 1.5, broken ? '車の挙動が壊れたため' : fly ? '長く宙に浮いたため' : 'ひっくり返ったため');
      } else if (g) { c.place(g.x, g.z, g.h, 0, g.y); c.ghostT = GHOST_T; }
    }
  }

  updateAudio(listener) {
    const audio = this.game.audio;
    for (const e of this.entries) {
      let vol = 1, pan = 0;
      if (e === this.player) audio.updateEngine(e.engine, e.car, 1, 0);
      else {
        const d = Math.hypot(e.car.x - listener.car.x, e.car.z - listener.car.z);
        vol = Math.max(0, 1 - d / 120) * 0.6;
        const [rx, rz] = listener.car.right();
        pan = Math.max(-1, Math.min(1, ((e.car.x - listener.car.x) * rx + (e.car.z - listener.car.z) * rz) / 30));
        audio.updateEngine(e.engine, e.car, vol, pan);
      }
      if (e.sfxDv) { if (vol > 0.05) audio.impact(e.sfxDv, vol, pan, e); e.sfxDv = 0; } // 壁・車に当たった音（A12）
    }
  }

  dispose() {
    for (const e of [...this.entries]) this.removeCar(e);
    if (this.lineAssist) { this.lineAssist.dispose(); this.lineAssist = null; }
    this.game.world?.carFx?.clear(); // 残ったスモーク・火花を消す（次の走行に持ち越さない）
  }
}

// リプレイ記録
// 0:x 1:z 2:h 3:pitch 4:roll 5:steer 6:spinF 7:spinR 8:rpm 9:vu 10:gear 11:brake 12:throttle 13:boost 14:slip 15:路面高さ 16:路面ピッチ 17:路面ロール 18:車体の浮き沈み
export const REPLAY_STRIDE = 19;
export class Recorder {
  constructor(rate = 30) { this.rate = rate; this.t = 0; this.buf = []; this.frames = 0; }
  sample(dt, car) {
    this.t += dt;
    while (this.t >= 1 / this.rate) {
      this.t -= 1 / this.rate;
      this.buf.push(car.x, car.z, car.h, car.pitch, car.roll, car.steer, car.spinF, car.spinR, car.rpm, car.vu,
        car.gear, car.input.brake, car.input.throttle, car.boost, car.slip, car.gy, car.gp, car.gr, car.heave);
      this.frames++;
    }
  }
  finish(meta) {
    return { ...meta, rate: this.rate, stride: REPLAY_STRIDE, frames: this.frames, data: new Float32Array(this.buf) };
  }
}

