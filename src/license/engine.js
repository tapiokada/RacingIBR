// ライセンス試験の判定（描画を含まない。ゲームの LicenseTestMode と校正ツール tools/license_cal.mjs の両方で使う）
// ・LicenseRun：試験 1 回分。コースの距離（s。スタートからつなげた値＝sAbs）と横位置（lat）で、通過・停止・違反を判定する
// ・お手本の運転：route（パイロン・停止枠・ピットなど、決めた経路を速度の上限つきでなぞる RouteDriver）か ai（上級の RaceAI）
import { steerToward, RaceAI, proPath } from '../ai.js';
import { BRAKE_SYSTEM, Vehicle, collideCars, carsOverlap } from '../physics/vehicle.js';
import { resolveWalls } from '../physics/track.js';
import { buildSpec } from '../physics/spec.js';
import { CARS } from '../data/cars.js';
import { LICENSE_CAR } from '../data/licenses.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const KMH = 3.6;

// ---------------- 決めた経路をなぞる運転（パイロン・停止・ピットのお手本） ----------------
// pts：[{x,z,v}]（約 0.5m おき。v は速度の上限 m/s）。stop=true なら最後の点で止まる。hold：止まったあと待つ秒数（ピット）
const A_BRAKE = +(globalThis.process?.env?.A_BRAKE || 10.5); // ブレーキ全開の減速度の目安 [m/s²]（ノーマル GR86）
const STOP_GAP = +(globalThis.process?.env?.STOP_GAP || 0.1); // 止まる点のこの距離手前で踏み切る（1.2m/s からの制動距離ぶん）
export class RouteDriver {
  constructor(car, pts, { stop = false, aLat = 7.2, aDec = 6.5, aStop = 6.5, holdAt = null, hold = 0 } = {}) {
    this.car = car; this.stop = stop; this.aStop = aStop; this.hint = 0; this.holdAt = holdAt; this.hold = hold; this.held = 0;
    // 曲率から速度の上限、後ろから減速の制限
    const n = pts.length, v = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 12)], b = pts[i], c = pts[Math.min(n - 1, i + 12)]; // 前後 6m（点の細かい揺れで曲率を過大にしない）
      const abx = b.x - a.x, abz = b.z - a.z, bcx = c.x - b.x, bcz = c.z - b.z, acx = c.x - a.x, acz = c.z - a.z;
      const cross = abx * bcz - abz * bcx, la = Math.hypot(abx, abz), lb = Math.hypot(bcx, bcz), lc = Math.hypot(acx, acz);
      const k = la * lb * lc > 1e-6 ? (2 * Math.abs(cross)) / (la * lb * lc) : 0;
      v[i] = Math.min(b.v ?? 1e9, k > 1e-4 ? Math.sqrt(aLat / k) : 1e9);
    }
    const d = (i) => Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
    // 止まる点の減速は先読みに入れない（入れると止まる点の手前 2m ほどで速度 0 を拾って早く止まる）。止まる点までは update で距離から決める
    for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * aDec * d(i)));
    this.pts = pts; this.v = v;
    this.cum = new Float64Array(n); for (let i = 1; i < n; i++) this.cum[i] = this.cum[i - 1] + d(i - 1);
  }
  update(dt) {
    const car = this.car, P = this.pts, n = P.length, sp = car.speed;
    let bi = this.hint, bd = 1e18;
    for (let i = Math.max(0, this.hint - 10); i < Math.min(n, this.hint + 60); i++) { const dd = (P[i].x - car.x) ** 2 + (P[i].z - car.z) ** 2; if (dd < bd) { bd = dd; bi = i; } }
    this.hint = bi;
    // 止まる点（ピットボックス）：着いたら hold 秒止まる
    let stopIdx = this.stop ? n - 1 : -1;
    if (this.holdAt != null && this.held < this.hold) stopIdx = this.holdAt;
    if (stopIdx >= 0 && bi >= stopIdx - 1 && sp < 0.5) { if (stopIdx === this.holdAt) this.held += dt; car.input = { throttle: 0, brake: 1, steer: 0 }; return; }
    const Ld = 2.5 + sp * 0.28;
    let ti = bi; while (ti < n - 1 && this.cum[ti] - this.cum[bi] < Ld) ti++;
    let steer = steerToward(car, P[ti].x, P[ti].z);
    if (ti === n - 1 && this.cum[n - 1] - this.cum[bi] < 1) steer = 0;
    let vt = 1e9;
    for (let i = bi; i < n && this.cum[i] - this.cum[bi] < 2 + sp * 0.35; i++) vt = Math.min(vt, this.v[i]);
    let aReq = 0;
    if (stopIdx >= 0) {
      // 止まる点の手前：その距離で止まれる速さ。最後はゆっくり進み、STOP_GAP 手前で踏み切る。
      // ブレーキは「残りの距離で止まるのに要る減速度」をそのまま踏む（フィードフォワード）＋速さのずれで補正
      const dist = this.cum[stopIdx] - this.cum[bi] - ((car.x - P[bi].x) * Math.sin(car.h) + (car.z - P[bi].z) * Math.cos(car.h));
      vt = Math.min(vt, dist > STOP_GAP ? Math.max(1.2, Math.sqrt(2 * this.aStop * Math.max(0, dist - STOP_GAP))) : 0);
      if (sp > 1.5 && vt < sp) aReq = (sp * sp - 1.2 * 1.2) / (2 * Math.max(0.3, dist - STOP_GAP));
    }
    const e = vt - sp;
    const throttle = aReq > 0 ? 0 : clamp(e * 0.9, 0, 1);
    const brake = vt === 0 ? 1 : clamp(aReq / A_BRAKE + Math.max(0, -e) * 0.6, 0, 1);
    car.input = { throttle, brake: brake / BRAKE_SYSTEM, steer };
  }
}

// (s, lat) の列（コース座標）から RouteDriver の点を作る。caps：[[s0, s1, vmax(km/h)]]
function routePts(path, sl, caps = [], smooth = 0) {
  if (smooth > 0) { // 横位置をなめらかに（前後 smooth 点の平均）
    const lat = sl.map((x) => x[1]);
    sl = sl.map(([s], i) => { let a = 0, n = 0; for (let k = Math.max(0, i - smooth); k <= Math.min(sl.length - 1, i + smooth); k++) { a += lat[k]; n++; } return [s, a / n]; });
  }
  return sl.map(([s, lat]) => {
    const p = path.posAt(s, lat);
    let v = 1e9; for (const [a, b, c] of caps) if (s >= a && s <= b) v = Math.min(v, c / KMH);
    return { x: p.x, z: p.z, v, s, lat };
  });
}
const range = (a, b, step) => { const o = []; for (let s = a; s <= b + 1e-9; s += step) o.push(s); return o; };

// スラロームの経路：パイロン k（s1 + k*d、lat 0）を side0*(-1)^k の側で、振れ幅 A で抜ける
function slalomLat(P, s, A = 2.3) {
  const sEnd = P.s1 + (P.n - 1) * P.d;
  if (s < P.s1 - P.d / 2 || s > sEnd + P.d / 2) return 0;
  return P.side0 * A * Math.cos(Math.PI * (s - P.s1) / P.d);
}

// 試験ごとのお手本の経路
export function demoRoute(test, path) {
  const st = test.start;
  if (test.kind === 'stop') {
    const B = test.box;
    return { pts: routePts(path, range(st.s, B.s, 0.5).map((s) => [s, st.lat + (B.lat - st.lat) * clamp((s - st.s) / 40, 0, 1)])), stop: true };
  }
  if (test.kind === 'slalom') {
    const P = test.pylons;
    return { pts: routePts(path, range(st.s, test.finish.s + 30, 0.5).map((s) => [s, slalomLat(P, s)])), stop: false };
  }
  if (test.kind === 'gymkhana') {
    const P = test.pylons, Tn = test.turn, B = test.box, R = Tn.r;
    const sl = [];
    const sAppr = Tn.s - 22; // スラロームのあと、右へ寄ってパイロンの横（lat +R）へ
    for (const s of range(st.s, sAppr, 0.5)) sl.push([s, slalomLat(P, s)]);
    for (const s of range(sAppr, Tn.s, 0.5)) { const u = (s - sAppr) / (Tn.s - sAppr); sl.push([s, Tn.lat + R * (u * u * (3 - 2 * u))]); }
    for (let th = 0; th <= Math.PI * 2 + 1e-9; th += 0.5 / R) sl.push([Tn.s + R * Math.sin(th), Tn.lat + R * Math.cos(th)]); // 左回り一周
    const sOut = Tn.s + 28;
    for (const s of range(Tn.s + 0.5, sOut, 0.5)) { const u = (s - Tn.s) / (sOut - Tn.s); sl.push([s, B.lat + (Tn.lat + R - B.lat) * (1 - u * u * (3 - 2 * u))]); }
    for (const s of range(sOut, B.s, 0.5)) sl.push([s, B.lat]);
    return { pts: routePts(path, sl), stop: true };
  }
  if (test.kind === 'pit') {
    const C = path.C, L = path.length, lim = test.limit - 3;
    const sl = [], P = C.pit, s0 = P.pts[0][0], s1 = P.pts[P.pts.length - 1][0];
    const boxS = L + boxSOf(C);
    let holdAt = -1;
    for (const s of range(test.start.s, test.finish.s, 0.5)) {
      const rel = s - L; // コントロールラインからの距離（負＝手前）
      let lat = 0;
      if (rel > s0 && rel < s1) {
        const i = path.posAt(s).i;
        const d = P.dIn[i], w = P.w[i];
        lat = d >= 0 ? C.hw[i] + d + w * (Math.abs(rel - (boxS - L)) < 12 ? 0.62 : 0.5) : 0;
        const ramp = clamp((rel - s0) / 40, 0, 1) * clamp((s1 - rel) / 40, 0, 1);
        lat *= Math.min(1, ramp * 2.5);
      }
      if (holdAt < 0 && s >= boxS) holdAt = sl.length;
      sl.push([s, lat]);
    }
    const laneA = L + P.pts[1][0] - 25, laneB = L + P.pts[P.pts.length - 2][0];
    return { pts: routePts(path, sl, [[laneA, laneB, lim]], 12), stop: false, holdAt, hold: test.stopT + 0.3 };
  }
  return null;
}
// ピットボックスの位置（コントロールラインからの s。PitStop と同じ：ガレージの列の中ほど）
export function boxSOf(C) { const b = C.pit.boxes; return b[0] + (b[1] - b[0]) * 0.55; }
// ピットボックスの枠（描画用）：{ s, lat }
export function pitBoxPose(path) { const C = path.C, s = boxSOf(C), i = path.posAt(s).i; return { s, lat: C.hw[i] + C.pit.dIn[i] + C.pit.w[i] * 0.62, w: C.pit.w[i] }; }

// お手本の運転を作る（car：お手本の車。ゲームではすり抜けるゴースト、校正ツールでは自分の車）
export function makeDemoDriver(test, path, car, skill = 0.97) {
  if (test.ghost === 'route') {
    const r = demoRoute(test, path);
    // 経路のお手本の攻め具合：横G aLat・減速 aDec・停止の減速 aStop（試験ごとに、合格できる限界まで上げた値 test.demo。tools/license_route_opt.mjs）
    const E = globalThis.process?.env || {}, D = test.demo || {};
    return new RouteDriver(car, r.pts, { stop: r.stop, holdAt: r.holdAt >= 0 ? r.holdAt : null, hold: r.hold || 0, aStop: +(E.RD_STOP || D.aStop || 6.5), aLat: +(E.RD_LAT || D.aLat || 7.2), aDec: +(E.RD_DEC || D.aDec || 6.5) });
  }
  const ai = new RaceAI(car, path, skill, { level: 'super', ultraAny: true, mistakes: false }); // ゴールドの基準：ニュル24h の超級と同じ運転（ライン・目標速度を抑えない・追い抜き）
  if (test.kind === 'flags') {
    // 黄旗区間は上限、赤旗のあとは 75km/h（違反しない走り）。遅い車は黄旗区間で抜かない
    const run = new LicenseRun(test, path); run.spec = car.spec;
    const base = ai.update.bind(ai);
    let sAbs = test.start.s, prev = null, hint = -1;
    ai.update = (dt, others) => {
      const pr = path.project(car.x, car.z, hint); hint = pr.i;
      if (prev != null) { let d = pr.s - prev; if (d < -path.length / 2) d += path.length; if (d > path.length / 2) d -= path.length; sAbs += d; }
      prev = pr.s;
      const Y = test.yellow;
      ai.vmax = Infinity;
      if (sAbs > Y.from - 120 && sAbs < Y.to) { let m = 1e9; for (let k = 0; k < 60; k++) m = Math.min(m, run.yellowLimit((pr.i + k) % path.n)); ai.vmax = (m - 8) / KMH; }
      if (sAbs > test.red.at - 5) ai.vmax = (test.red.limit - 6) / KMH;
      base(dt, others);
    };
  }
  return ai;
}

// ---------------- 試験 1 回分の判定 ----------------
// 使い方：run = new LicenseRun(test, path); run.layout() で配置を得る → 車を置く → 毎フレーム run.step(dt, car, { others, contact, wall })
// run.done が立ったら run.result：{ pass, value, reasons[], detail, incident, stats }
export class LicenseRun {
  constructor(test, path) {
    this.test = test; this.path = path; this.L = path.length;
    this.t = 0; this.sAbs = test.start.s; this.prevS = null; this.hint = -1;
    this.done = false; this.result = null;
    this.maxV = 0; this.hits = 0; this.msgs = [];
    this.pylons = this.makePylons();
    this.passedPylon = 0;
    this.laps = []; this.lapStart = null; this.lapN = 0;
    this.dev2 = 0; this.devN = 0;
    this.turnAcc = 0; this.turnPrevA = null;
    this.flag = null; // 'yellow'|'red'|null（HUD）
    this.phase = 'run';
    this.stopT = 0;
  }

  // 黄旗区間の速度の上限 [km/h]：上級 AI の目標速度 × k（＋3）
  yellowLimit(i) {
    if (!this.yProf) { const P = proPath(this.path); this.yProf = P.speedProfile(this.spec, 0.97); }
    return this.yProf[i] * KMH * this.test.yellow.k + 3;
  }

  makePylons() {
    const T = this.test, out = [];
    const add = (s, lat, role, side = 0) => { const p = this.path.posAt(s, lat); out.push({ s, lat, x: p.x, z: p.z, role, side, hit: false }); };
    if (T.pylons) { const P = T.pylons; for (let k = 0; k < P.n; k++) add(P.s1 + k * P.d, 0, 'slalom', P.side0 * (k % 2 ? -1 : 1)); }
    if (T.turn) add(T.turn.s, T.turn.lat, 'turn');
    if (T.finish && T.kind === 'slalom') { add(T.finish.s, -6.5, 'gate'); add(T.finish.s, 6.5, 'gate'); }
    // 停止枠の四隅
    if (T.box) { const B = T.box; for (const [ds, dl] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) add(B.s + ds * (B.len / 2 + 0.4), B.lat + dl * (B.wid / 2 + 0.4), 'box'); }
    return out;
  }

  // 配置（スタート・パイロン・ほかの車）
  layout() {
    const T = this.test, st = T.start;
    const lat = st.lat === 'line' ? proPath(this.path).lineOff[this.path.posAt(st.s).i] : st.lat;
    const p = this.path.posAt(st.s, lat);
    const others = [];
    if (T.kind === 'overtake') for (const c of T.cars) others.push({ type: 'ai', s: c.s, lat: c.lat, v: 85, level: 'mid', skill: 0.8, vmax: 95 });
    if (T.kind === 'flags') { others.push({ type: 'ai', s: T.slowCar.s, lat: 0, v: T.slowCar.vmax, level: 'mid', skill: 0.9, vmax: T.slowCar.vmax, role: 'slow' }); others.push({ type: 'parked', s: T.wreck.s, lat: T.wreck.lat, h: 1.1, role: 'wreck' }); }
    return { x: p.x, z: p.z, h: p.h, v: st.v / KMH, pylons: this.pylons, others };
  }

  fail(reason, incident = true) {
    if (this.done) return;
    this.done = true;
    this.result = { pass: false, value: null, reasons: [reason], detail: this.detail(), incident };
  }
  finish(value, extra = {}) {
    if (this.done) return;
    this.done = true;
    const pen = this.test.penalty ? this.hits * this.test.penalty : 0;
    this.result = { pass: true, value: value + pen, reasons: [], detail: this.detail(), incident: false, ...extra };
    if (pen) this.result.reasons.push(`パイロンタッチ ${this.hits}本（+${pen}秒）`);
  }
  detail() {
    return { t: +this.t.toFixed(3), maxV: Math.round(this.maxV), laps: this.laps.map((x) => +x.toFixed(3)), hits: this.hits };
  }

  // 他車の進み（sAbs）
  trackOther(o) {
    const pr = this.path.project(o.car.x, o.car.z, o.hint ?? -1); o.hint = pr.i;
    if (o.prevS != null) { let d = pr.s - o.prevS; if (d < -this.L / 2) d += this.L; if (d > this.L / 2) d -= this.L; if (Math.abs(d) < 30) o.sAbs += d; }
    o.prevS = pr.s;
    return o.sAbs;
  }

  // ctx：{ others: [{ car, sAbs, role }], contact: bool, wall: bool }
  step(dt, car, ctx = {}) {
    if (this.done) return;
    const T = this.test, path = this.path;
    this.spec = car.spec;
    this.t += dt;
    const pr = path.project(car.x, car.z, this.hint); this.hint = pr.i;
    if (this.prevS != null) { let d = pr.s - this.prevS; if (d < -this.L / 2) d += this.L; if (d > this.L / 2) d -= this.L; if (Math.abs(d) < 30) this.sAbs += d; }
    this.prevS = pr.s;
    const sAbs = this.sAbs, lat = pr.lat, i = pr.i, v = car.speed, kmh = v * KMH;
    this.lat = lat; this.i = i; this.kmh = kmh;
    this.maxV = Math.max(this.maxV, kmh);
    const W = car.spec.car.width, CL = car.spec.car.length;
    // コースアウト（4輪とも白線の外）。ピットロードは除く
    const inPitArea = T.kind === 'pit' && lat > 0 && path.C.pit && path.C.pit.dIn[i] >= 0;
    const off = !inPitArea && Math.abs(lat) > path.hw[i] + W / 2 - 0.1;
    this.offNow = off;
    if (ctx.contact) return this.fail('他車と接触');
    if (ctx.wall) return this.fail('壁に接触');
    if (off) return this.fail('コースアウト（4輪とも白線の外）');
    // パイロン
    for (const p of this.pylons) {
      if (p.hit) continue;
      const dx = p.x - car.x, dz = p.z - car.z;
      const u = dx * Math.sin(car.h) + dz * Math.cos(car.h), w = -dx * Math.cos(car.h) + dz * Math.sin(car.h);
      if (Math.abs(u) < CL / 2 + 0.18 && Math.abs(w) < W / 2 + 0.18) {
        p.hit = true; p.hitT = this.t;
        if (T.kind === 'gymkhana') { this.hits++; this.msgs.push('パイロンタッチ +' + T.penalty + '秒'); }
        else return this.fail(p.role === 'box' ? '停止枠のパイロンに接触' : 'パイロンに接触');
      }
    }
    if (this.t > (T.timeLimit || (T.laps || 1) * 110 + 100)) return this.fail('制限時間を超えた', false);
    this['step_' + T.kind](dt, car, ctx, { sAbs, lat, i, v, kmh, CL, W });
  }

  // スラロームの通過の向き（gymkhana と共通）
  checkSlalom(sAbs, lat) {
    for (const p of this.pylons) {
      if (p.role !== 'slalom' || p.passed) continue;
      if (sAbs >= p.s) {
        p.passed = true;
        if (Math.sign(lat - p.lat) !== p.side) { this.fail(`パイロン${this.pylons.indexOf(p) + 1}本目を逆側から通過（ミスコース）`); return false; }
        this.passedPylon++;
      }
    }
    return true;
  }

  step_stop(dt, car, ctx, { sAbs, lat, v, kmh }) {
    const T = this.test, B = T.box;
    if (T.board && this.vBoard == null && sAbs >= T.board.s) { this.vBoard = kmh; if (kmh < T.board.minV) return this.fail(`100m 看板の通過速度 ${kmh.toFixed(0)}km/h（${T.board.minV}km/h 以上が必要）`, false); }
    if (sAbs > B.s + 30) return this.fail('停止枠を大きく越えた', false);
    if (this.maxV > 10 && v < 0.25) {
      const ds = sAbs - B.s, dl = lat - B.lat;
      const inBox = Math.abs(ds) <= B.len / 2 && Math.abs(dl) <= B.wid / 2;
      if (T.minV && this.maxV < T.minV) return this.fail(`最高速度 ${this.maxV.toFixed(0)}km/h（${T.minV}km/h 以上まで加速が必要）`, false);
      if (T.board && this.vBoard == null) return this.fail('100m 看板の手前で止まった', false);
      if (!inBox) return this.fail(`停止位置が枠の外（${ds >= 0 ? '+' : '−'}${Math.abs(ds).toFixed(2)}m${Math.abs(dl) > B.wid / 2 ? '・横にずれた' : ''}）`, false);
      this.stopErr = Math.abs(ds);
      return this.finish(T.medal.type === 'err' ? this.stopErr : this.t, { stats: { err: +this.stopErr.toFixed(2), ds: +ds.toFixed(2) } });
    }
  }

  step_slalom(dt, car, ctx, { sAbs, lat }) {
    if (!this.checkSlalom(sAbs, lat)) return;
    if (sAbs >= this.test.finish.s) {
      if (this.passedPylon < this.test.pylons.n) return this.fail('パイロンを抜かした（ミスコース）');
      this.finish(this.t);
    }
  }

  step_section(dt, car, ctx, { sAbs }) {
    const T = this.test;
    if (this.t0 == null && sAbs >= T.from) this.t0 = this.t;
    if (sAbs >= T.to) this.finish(this.t - (this.t0 ?? 0));
  }

  step_gymkhana(dt, car, ctx, { sAbs, lat, v }) {
    const T = this.test, Tn = T.turn, B = T.box;
    if (!this.checkSlalom(sAbs, lat)) return;
    const ds = sAbs - Tn.s, dl = lat - Tn.lat;
    if (Math.hypot(ds, dl) < 14 && this.passedPylon >= T.pylons.n) {
      const a = Math.atan2(dl, ds);
      if (this.turnPrevA != null) { let d = a - this.turnPrevA; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; this.turnAcc += d; }
      this.turnPrevA = a;
    } else this.turnPrevA = null;
    const turned = -this.turnAcc * Tn.dir >= Math.PI * 2 * 0.9;
    if (Tn.dir * this.turnAcc >= Math.PI * 2 * 0.9) return this.fail('パイロンを逆回り（右回り）に回った（ミスコース）');
    this.turnDone = turned;
    if (sAbs > B.s + 25) return this.fail(turned ? '停止枠を大きく越えた' : 'パイロン周りをしていない（ミスコース）', false);
    if (this.t > 2 && v < 0.25 && Math.abs(sAbs - B.s) <= B.len / 2 && Math.abs(lat - B.lat) <= B.wid / 2) {
      if (!turned) return this.fail('パイロン周りをしていない（ミスコース）', false);
      this.finish(this.t);
    }
  }

  step_line(dt, car, ctx, { sAbs, lat, i }) {
    const T = this.test, L = this.L;
    if (this.t0 == null && sAbs >= L) { this.t0 = this.t; this.lineP = proPath(this.path); }
    if (this.t0 != null) {
      const P = this.lineP, q = P.project(car.x, car.z, this.lineHint ?? -1); this.lineHint = q.i;
      const dev = q.lat - P.lineOff[q.i];
      this.dev2 += dev * dev * dt; this.devN += dt; this.devNow = dev;
      if (sAbs >= 2 * L) {
        const lap = this.t - this.t0, rms = Math.sqrt(this.dev2 / Math.max(1e-6, this.devN));
        const lineScore = clamp(100 - 12 * Math.max(0, rms - 0.3), 0, 100), pace = clamp(100 - 400 * Math.max(0, lap / T.refLap - 1), 0, 100);
        const score = +(0.6 * lineScore + 0.4 * pace).toFixed(1);
        this.laps.push(lap);
        this.finish(score, { stats: { rms: +rms.toFixed(2), lap: +lap.toFixed(3), lineScore: +lineScore.toFixed(1), pace: +pace.toFixed(1) } });
        if (score < T.medal.bronze) { this.result.pass = false; this.result.reasons.push(`走行評価 ${score}点（80点以上が必要）`); }
      }
    }
  }

  step_pit(dt, car, ctx, { sAbs, lat, i, v, kmh }) {
    const T = this.test, L = this.L, C = this.path.C, P = C.pit, rel = sAbs - L;
    const d = P.dIn[i];
    const inLane = d >= 0 && lat > C.hw[i] + Math.max(0.5, Math.min(d, 1.2) * 0.6);
    const laneA = P.pts[1][0], laneB = P.pts[P.pts.length - 2][0], boxS = boxSOf(C);
    this.pitInfo = { inLane, toBox: boxS - rel, limitZone: rel >= laneA && rel <= laneB };
    if (this.phase === 'run') {
      if (inLane && rel > P.pts[0][0] - 5) { this.phase = 'lane'; this.msgs.push('PIT IN'); }
      else if (rel > laneA + 15) return this.fail('ピットロードに入らなかった', false);
    }
    if (this.phase !== 'run' && rel >= laneA && rel <= laneB && kmh > T.limit + 0.5) return this.fail(`ピットロードで速度超過（${kmh.toFixed(0)}km/h）`);
    if ((this.phase === 'lane' || this.phase === 'served') && rel < P.pts[P.pts.length - 1][0] - 25 && !inLane && rel > laneA) return this.fail('ピットロードの白線を越えてコースへ出た');
    if (this.phase === 'lane') {
      if (Math.abs(rel - boxS) <= 3.5 && inLane && v < 0.25) { this.stopT += dt; if (this.stopT >= T.stopT) { this.phase = 'served'; this.msgs.push('作業完了'); } }
      else if (rel > boxS + 6) return this.fail('ピットボックスに止まらなかった', false);
    }
    if (sAbs >= T.finish.s) { if (this.phase !== 'served') return this.fail('ピットボックスに止まらなかった', false); this.finish(this.t); }
  }

  step_flags(dt, car, ctx, { sAbs, i, kmh }) {
    const T = this.test, Y = T.yellow, R = T.red;
    const slow = (ctx.others || []).find((o) => o.role === 'slow');
    const inY = sAbs >= Y.from && sAbs <= Y.to;
    this.flag = sAbs >= Y.from - 150 && sAbs <= Y.to ? 'yellow' : sAbs > Y.to && sAbs < Y.to + 80 ? 'green' : null;
    if (inY) {
      const lim = this.yellowLimit(i);
      this.yLim = lim;
      if (kmh > lim) return this.fail(`黄旗区間で減速していない（${kmh.toFixed(0)}km/h・上限 ${lim.toFixed(0)}km/h）`);
      if (slow) { const gap = sAbs - slow.sAbs; if (this.yGap != null && this.yGap < 0 && gap > 0) return this.fail('黄旗区間で追い越した'); this.yGap = gap; }
    } else this.yGap = slow ? sAbs - slow.sAbs : null;
    if (sAbs >= R.at) {
      if (this.tRed == null) { this.tRed = this.t; this.msgs.push('RED FLAG'); }
      this.flag = 'red';
      if (this.t - this.tRed > R.within && kmh > R.limit + 1) return this.fail(`赤旗のあと減速していない（${kmh.toFixed(0)}km/h。${R.within}秒以内に ${R.limit}km/h 以下）`);
      if (sAbs >= R.end) this.finish(this.tRed);
    }
  }

  step_overtake(dt, car, ctx, { sAbs, CL }) {
    const T = this.test, os = ctx.others || [];
    const passed = os.filter((o) => sAbs - o.sAbs > CL + 3).length;
    this.passedN = passed;
    if (os.length && passed === os.length) return this.finish(this.t);
    if (sAbs > T.start.s + T.laps * this.L) this.fail(`${T.laps}周以内に抜ききれなかった（${passed}台）`, false);
  }

  step_laps(dt, car, ctx, { sAbs }) {
    const T = this.test, L = this.L;
    if (this.lapStart == null) { if (sAbs >= L) { this.lapStart = this.t; this.lapN = 0; } return; }
    if (sAbs >= L * (this.lapN + 2)) {
      this.laps.push(this.t - this.lapStart); this.lapStart = this.t; this.lapN++;
      this.msgs.push(`LAP ${this.lapN}`);
      if (this.lapN >= T.laps) {
        const avg = this.laps.reduce((a, b) => a + b, 0) / this.laps.length;
        const sd = Math.sqrt(this.laps.reduce((a, b) => a + (b - avg) ** 2, 0) / this.laps.length);
        this.finish(avg, { stats: { sd: +sd.toFixed(3), best: Math.min(...this.laps) } });
      }
    }
  }
}

// ---------------- お手本の走り（試験と同じ条件。ほかの車も含めて丸ごとシミュレーション） ----------------
// 校正ツールでは最後まで一気に、ゲームではゴーストとして実時間で進める（advance(dt)）。
// ゲームのゴーストは car だけを半透明で描き、お手本用のほかの車（cars）は描かない（プレイヤーの試験の車とは別）
export const PHYS_DT = 1 / 500;
const CTRL_N = 8; // 運転・判定は 1/60 秒ごと（物理 8 ステップ）
export const mkLicenseCar = (ground) => new Vehicle(buildSpec(LICENSE_CAR, { ...CARS[LICENSE_CAR].stock }, null), { auto: true, ground });
export class DemoSim {
  constructor(test, path, ground, { skill = 0.97 } = {}) {
    this.run = new LicenseRun(test, path);
    const lay = this.run.layout();
    this.car = mkLicenseCar(ground); this.car.place(lay.x, lay.z, lay.h, lay.v);
    this.drv = makeDemoDriver(test, path, this.car, skill);
    this.path = path;
    this.others = lay.others.map((o) => {
      const c = mkLicenseCar(ground); const p = path.posAt(o.s, o.lat);
      c.place(p.x, p.z, o.h != null ? p.h + o.h : p.h, o.type === 'ai' ? o.v / KMH : 0);
      const ai = o.type === 'ai' ? new RaceAI(c, path, o.skill, { level: o.level, mistakes: false, vmax: o.vmax / KMH }) : null;
      return { car: c, ai, sAbs: o.s, role: o.role };
    });
    this.k = 0; this.acc = 0; this.wall = false; this.contact = false; this.t = 0;
  }
  get done() { return this.run.done; }
  stepPhys() {
    const { car, others, run, path } = this;
    if (this.k % CTRL_N === 0) {
      for (const o of others) { run.trackOther(o); if (o.ai) o.ai.update(CTRL_N * PHYS_DT, [car, ...others.filter((x) => x !== o).map((x) => x.car)]); else o.car.input = { throttle: 0, brake: 1, steer: 0 }; }
      this.drv.update(CTRL_N * PHYS_DT, others.map((o) => o.car));
      if (this.k > 0) run.step(CTRL_N * PHYS_DT, car, { others, contact: this.contact, wall: this.wall });
      this.wall = false; this.contact = false;
    }
    this.k++; this.t += PHYS_DT;
    car.step(PHYS_DT); if (resolveWalls(car, path.corridor) > 0) this.wall = true;
    for (const o of others) { o.car.step(PHYS_DT); resolveWalls(o.car, path.corridor); if (Math.abs(o.car.x - car.x) < 8 && Math.abs(o.car.z - car.z) < 8 && collideCars(car, o.car) > 0) this.contact = true; }
    for (let a = 0; a < others.length; a++) for (let b = a + 1; b < others.length; b++) { const A = others[a].car, B = others[b].car; if (Math.abs(A.x - B.x) < 8 && Math.abs(A.z - B.z) < 8) collideCars(A, B); }
  }
  // 実時間で進める（終わったら止まったまま）
  advance(dt) {
    this.acc += Math.min(dt, 0.05);
    while (this.acc >= PHYS_DT) { this.acc -= PHYS_DT; if (!this.run.done) this.stepPhys(); else { this.car.input = { throttle: 0, brake: 1, steer: 0 }; this.car.step(PHYS_DT); } }
  }
  runToEnd() { while (!this.run.done) this.stepPhys(); return this.run; }
}
export { carsOverlap };
