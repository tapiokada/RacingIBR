// ライセンス試験の判定（描画を含まない。ゲームの LicenseTestMode と校正ツール tools/license_cal.mjs の両方で使う）
// ・LicenseRun：試験 1 回分。コースの距離（s。スタートからつなげた値＝sAbs）と横位置（lat）で、通過・停止・違反を判定する
// ・お手本の運転：route（パイロン・停止枠・ピットなど、決めた経路を速度の上限つきでなぞる RouteDriver）か ai（上級の RaceAI）
import { steerToward, RaceAI, proPath } from '../ai.js';
import { BRAKE_SYSTEM, Vehicle, collideCars, carsOverlap } from '../physics/vehicle.js';
import { resolveWalls } from '../physics/track.js';
import { buildSpec } from '../physics/spec.js';
import { CARS } from '../data/cars.js';
import { testCar, carDef } from '../data/licenses.js';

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
  if (test.demoBoost) ai.boost = test.demoBoost; // 燃費の試験：お手本も目標速度を少し抑えて燃料を残す
  if (test.demoVmax) ai.vmax = test.demoVmax / KMH; // 燃費の試験：直線の最高速度を抑える（早めにアクセルを戻す）
  if (test.demoOvt === false) ai.ovtOn = false; // セーフティカー：お手本は追い抜きにいかない
  if (test.demoBold) ai.bold = true; // 相手が並ばれたら譲る試験：並びにいく途中で追い抜きをやめない
  if (test.demoMargin) ai.margin = test.demoMargin; // 並走の試験：横の間隔を広めに取る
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

// 経路の曲率（前後 20m の向きの変化から）
function curvAt(path, i) { const a = path.posAt(path.s[i] - 20), b = path.posAt(path.s[i] + 20); let d = b.h - a.h; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d) / 40; }
// セーフティカーをピットボックスに止めておく
function parkSC(path, o) { const B = pitBoxPose(path), p = path.posAt(B.s, B.lat); o.car.place(p.x, p.z, p.h, 0); o.parkedNow = true; o.prevS = null; o.sAbs = -1e6; }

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
    this.pos = null; this.green = !(test.kind === 'start' || test.kind === 'rolling'); // スタート前（追い越し禁止・シグナル）
    this.lights = 0; this.blueT = 0; this.moves = 0;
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
    const lat = st.lat === 'line' ? proPath(this.path).lineOff[this.path.posAt(st.s).i] : T.grid && st.grid ? (T.grid.me % 2 ? -T.grid.lat : T.grid.lat) : st.lat;
    let s0 = st.s;
    if (T.grid && st.grid) { const G = T.grid, row = Math.floor((G.me - 1) / 2); s0 = G.s0 - row * G.row - (G.me % 2 ? 0 : G.row / 2); this.sAbs = s0; }
    const p = this.path.posAt(s0, lat);
    const others = [];
    if (T.cars) for (const c of T.cars) others.push({ type: 'ai', s: c.s, lat: c.lat, v: c.v ?? 85, level: c.level || 'mid', skill: c.skill ?? 0.8, vmax: c.vmax ?? 95, car: c.car, boost: c.boost, margin: c.margin, role: c.role || 'race' });
    // グリッド（スタンディング・ローリングスタート、セーフティカーの隊列）：2列の千鳥。自分は me 番目
    if (T.grid) {
      const G = T.grid;
      for (let k = 1; k <= G.n; k++) {
        if (k === G.me) continue;
        const row = Math.floor((k - 1) / 2), lat = k % 2 ? -G.lat : G.lat;
        others.push({ type: 'ai', s: G.s0 - row * G.row - (k % 2 ? 0 : G.row / 2), lat, v: G.v ?? 0, level: G.level || 'pro', skill: G.skill ?? 0.95, vmax: G.vmax ?? 400, car: G.car, role: 'race', grid: k });
      }
    }
    if (T.sc) others.push({ type: 'ai', s: 0, lat: 0, v: 0, level: 'mid', skill: 0.9, vmax: T.sc.v, role: 'sc', parked: true });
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
    // 順位（レースの相手 role='race' の中で。セーフティカー・上位クラスの車は数えない）
    const racers = (ctx.others || []).filter((o) => o.role === 'race');
    if (racers.length) this.pos = 1 + racers.filter((o) => o.sAbs > sAbs).length;
    if (car.fuel && car.fuel.liters <= 0.01) return this.fail('ガス欠（燃料が無くなった）', false);
    if (this.t > (T.timeLimit || (T.laps || 1) * (this.L / 19) + 100)) return this.fail('制限時間を超えた', false);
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
        const stats = { sd: +sd.toFixed(3), best: Math.min(...this.laps) };
        if (car.rt) { stats.tire = +Math.min(...car.rt.life).toFixed(3); if (T.tireMin != null && stats.tire < T.tireMin) return this.fail(`タイヤの摩耗が限度を超えた（残り ${(stats.tire * 100).toFixed(0)}%・${(T.tireMin * 100).toFixed(0)}% 以上が必要）`, false); }
        if (car.fuel) stats.fuel = +car.fuel.liters.toFixed(2);
        this.finish(avg, { stats });
      }
    }
  }

  // ---------- シナリオ（試験の進行：スタートのシグナル・隊列・セーフティカー・青旗） ----------
  // 1/60 秒ごと、AI の運転より前に呼ぶ。me：自分の車、others：[{ car, ai, sAbs, role, hold }]、meAi：自分の車を AI が運転しているとき（お手本）その RaceAI。
  // 戻り値 { holdMe }：自分の車を止めておく（お手本だけ。プレイヤーはフライングの判定）
  control(dt, me, others, meAi = null) {
    const T = this.test, L = this.L;
    this.ctrlT = (this.ctrlT || 0) + dt;
    const t = this.ctrlT;
    let holdMe = false;
    for (const o of others) { o.hold = !!o.parkedNow; if (o.ai) o.ai.vmax = o.vmax0 ?? (o.vmax0 = o.ai.vmax); }
    if (meAi) { meAi.vmax = meAi.vmax0 ?? (meAi.vmax0 = meAi.vmax); meAi.ovtOn = meAi.ovt0 ?? (meAi.ovt0 = meAi.ovtOn); }
    // スタンディングスタート：1秒ごとに赤ランプが点き（5個）、消えたらスタート
    if (T.kind === 'start' && !this.green) {
      const S = T.lights;
      this.lights = Math.min(5, Math.floor(t / 1) + (t >= 0.3 ? 1 : 0));
      if (t >= 5 + S.wait) { this.green = true; this.lights = 0; this.tGreen = this.t; this.msgs.push('GO!'); this.grid0 = this.pos; }
      else { for (const o of others) o.hold = true; holdMe = true; }
    }
    // 隊列（ローリングスタート・セーフティカー）：前の車との間隔を G m に保ち、速さの上限 vLim
    const queue = (vLim, G, lead = null) => {
      const list = [...others.filter((o) => o.role === 'race'), { me: true, sAbs: this.sAbs, car: me }].sort((a, b) => b.sAbs - a.sAbs);
      let prev = lead;
      for (const q of list) {
        let v = vLim;
        if (prev) { const gap = prev.sAbs - q.sAbs - me.spec.car.length; v = clamp(prev.car.speed + clamp((gap - G) * 0.5, -6, 8), 0, Math.max(vLim, prev.car.speed + 8)); }
        if (q.me) { if (meAi) { meAi.vmax = v; meAi.ovtOn = false; meAi.plan = null; } } else if (q.ai) q.ai.vmax = v;
        prev = q;
      }
    };
    if (T.kind === 'rolling' && !this.green) {
      queue(T.formation.v / KMH, 10);
      const lead = Math.max(...others.filter((o) => o.role === 'race').map((o) => o.sAbs), this.sAbs);
      if (lead >= T.formation.green) { this.green = true; this.tGreen = this.t; this.msgs.push('GREEN'); }
    }
    // 青旗（お手本）：上位クラスの車が 30m 以内に来たら、アクセルを少し戻して先に行かせる
    if (T.kind === 'blue' && meAi) {
      // ラインは変えずに（後ろの車が抜く側を読めるように）、直線でだけ少しアクセルを戻す。コーナーやブレーキングで急に遅くならない
      const straight = curvAt(this.path, this.hint) < 0.004;
      for (const o of others) {
        const d = this.sAbs - o.sAbs;
        if (o.role === 'fast' && d > -2 && d < 30) { meAi.ovtOn = false; if (straight) meAi.vmax = Math.min(meAi.vmax, me.speed * 0.95); }
      }
    }
    // 周回遅れの車（lapped）：青旗を受けて、後ろ 40m 以内に速い車が来たらラインを変えずに少しアクセルを戻す
    if (T.lapped) {
      const straight = curvAt(this.path, this.hint) < 0.004;
      for (const o of others) { const d = o.sAbs - this.sAbs; if (o.ai && o.role === 'race' && d > 0 && d < 40 && straight) o.ai.vmax = Math.min(o.ai.vmax, Math.max(15, o.car.speed * 0.95)); }
    }
    // 追い越しの試験の相手（clean：きれいなレースをする上級）：並ばれて半車身以上前に出られたら、アクセルを戻して前を譲る（幅寄せしない）
    if (T.clean) {
      const CL = me.spec.car.length, W = me.spec.car.width, pm = this.path.project(me.x, me.z, this.hint);
      for (const o of others) {
        if (!o.ai || o.role !== 'race') continue;
        const ds = this.sAbs - o.sAbs, po = this.path.project(o.car.x, o.car.z, o.hint ?? -1);
        if (ds > -CL * 0.5 && ds < CL + 4 && Math.abs(po.lat - pm.lat) > W * 0.8) o.ai.vmax = Math.min(o.ai.vmax, me.speed * 0.96);
      }
    }
    // セーフティカー
    if (T.sc) {
      const C = T.sc, sc = others.find((o) => o.role === 'sc');
      if (!this.scPhase && this.sAbs >= C.at) {
        // 先頭の車の 150m 前にセーフティカーが入る
        this.scPhase = 'sc'; this.scT = this.t; this.msgs.push('SAFETY CAR'); this.posSC = this.pos;
        const lead = Math.max(...others.filter((o) => o.role === 'race').map((o) => o.sAbs), this.sAbs);
        const p = this.path.posAt(lead + 150, 0);
        sc.car.place(p.x, p.z, p.h, C.v / KMH * 0.9); sc.sAbs = lead + 150; sc.prevS = null; sc.parkedNow = false;
      }
      if (this.scPhase === 'sc') {
        queue(140 / KMH, 14, sc);
        if (sc.sAbs >= C.pitIn) { this.scPhase = 'in'; this.msgs.push('SC IN THIS LAP'); parkSC(this.path, sc); }
      }
      if (this.scPhase === 'in') {
        queue(C.v / KMH, 14);
        const lead = Math.max(...others.filter((o) => o.role === 'race').map((o) => o.sAbs), this.sAbs);
        if (lead >= C.green) { this.scPhase = 'green'; this.tGreen = this.t; this.msgs.push('GREEN'); }
      }
      if (!this.scPhase && sc && !sc.parkedNow) parkSC(this.path, sc);
      for (const o of others) if (o.parkedNow) o.hold = true;
    }
    return { holdMe };
  }

  // スタンディングスタート：フライング（ランプが消える前に 1m 以上動いた）・1コーナーを抜けて順位を守る
  step_start(dt, car, ctx, { sAbs }) {
    const T = this.test;
    if (!this.green) {
      if (this.start0 == null) this.start0 = sAbs;
      if (Math.abs(sAbs - this.start0) > 1.0) return this.fail('フライング（シグナルが消える前に動いた）');
      return;
    }
    if (sAbs >= T.check.s) {
      if (this.pos > this.grid0) return this.fail(`順位を落とした（${this.grid0}番グリッド → ${this.pos}位）`, false);
      this.finish(this.t - this.tGreen, { stats: { pos: this.pos, grid: this.grid0 } });
    }
  }

  // ローリングスタート：グリーンまでは隊列（速度上限・追い越し禁止）、コントロールラインを越えてから
  step_rolling(dt, car, ctx, { sAbs, kmh }) {
    const T = this.test, F = T.formation;
    if (this.pos0 == null && this.pos != null) this.pos0 = this.pos;
    if (sAbs < F.line) {
      if (this.pos < this.pos0) return this.fail('スタート前（コントロールライン手前）に追い越した');
      if (!this.green && kmh > F.v + 15) return this.fail(`隊列で速度を出しすぎた（${kmh.toFixed(0)}km/h。${F.v}km/h 前後で走る）`);
      if (!this.green && this.gapAhead(ctx, sAbs) > 60) return this.fail('隊列から離れすぎた（前の車と 60m 以上）');
    }
    if (sAbs >= T.check.s) this.finish(this.t - (this.tGreen ?? this.t), { stats: { pos: this.pos } });
  }
  gapAhead(ctx, sAbs) { let g = 1e9; for (const o of ctx.others || []) if (o.role === 'race' && o.sAbs > sAbs) g = Math.min(g, o.sAbs - sAbs); return g; }

  // ディフェンス：後ろの車に抜かれずに走りきる。同じ直線での進路変更（ブロック）は 1回まで
  step_defend(dt, car, ctx, { sAbs, lat, i }) {
    const T = this.test;
    if (this.pos != null && this.pos > 1) return this.fail('抜かれた（順位を守れなかった）', false);
    const close = (ctx.others || []).some((o) => o.role === 'race' && sAbs - o.sAbs > 0 && sAbs - o.sAbs < 25);
    const straight = curvAt(this.path, i) < 0.004;
    // 横の動きはレーシングラインからのずれで見る（ラインに沿って左右へ寄るのは進路変更ではない）
    if (!this.lineP) this.lineP = proPath(this.path);
    lat -= this.lineP.lineOff[i];
    // 進路変更：ラインからのずれが、前に向きを変えた位置（anchor）から 1.2m 以上同じ向きへ動いたら 1回
    if (!straight || this.anchor == null) { this.anchor = lat; if (!straight) { this.moves = 0; this.moveDir = 0; } }
    else {
      const d = lat - this.anchor, dir = d > 1.2 ? 1 : d < -1.2 ? -1 : 0;
      if (dir) {
        if (close && dir !== this.moveDir) { this.moves++; if (this.moves >= 2) return this.fail('同じ直線で2回以上進路を変えた（ブロック）'); }
        this.moveDir = dir; this.anchor = lat;
      } else if ((lat - this.anchor) * (this.moveDir || 0) > 0) this.anchor = lat; // 同じ向きに動き続けている間は anchor も一緒に
    }
    if (sAbs >= T.finishS) this.finish(this.t, { stats: { pos: this.pos } });
  }

  // 上位クラスの車：青旗が出たら進路を譲る（10秒以上ふさいだら失格）。全車を先に行かせてゴール
  step_blue(dt, car, ctx, { sAbs }) {
    const T = this.test, fast = (ctx.others || []).filter((o) => o.role === 'fast');
    // 青旗：上位クラスの車が 70m 以内に来たら。ふさいだ時間は、直線（抜かせられる所）ですぐ後ろ（15m 以内）に付かれている間だけ数える
    const behind = fast.some((o) => sAbs - o.sAbs > 0 && sAbs - o.sAbs < 70);
    const stuck = curvAt(this.path, this.hint) < 0.004 && fast.some((o) => sAbs - o.sAbs > 0 && sAbs - o.sAbs < 15);
    this.flag = behind ? 'blue' : null;
    this.blueT = stuck ? this.blueT + dt : Math.max(0, this.blueT - dt * 2);
    if (this.blueT > T.blueMax) return this.fail(`青旗に従わなかった（${T.blueMax}秒以上ふさいだ）`);
    this.passedN = fast.filter((o) => o.sAbs > sAbs + 5).length;
    if (sAbs >= T.finishS) {
      if (this.passedN < fast.length) return this.fail(`上位クラスの車を ${fast.length - this.passedN}台 先に行かせなかった`, false);
      this.finish(this.t, { stats: { passed: this.passedN } });
    }
  }

  // セーフティカー：SC 中は追い越し禁止・隊列に追いつく。グリーンのあと規定の地点まで
  step_sc(dt, car, ctx, { sAbs }) {
    const T = this.test, C = T.sc;
    this.flag = this.scPhase === 'sc' || this.scPhase === 'in' ? 'sc' : null;
    if (this.scPhase === 'sc' || this.scPhase === 'in' || (this.scPhase === 'green' && sAbs < C.green)) {
      if (this.pos < this.posSC) return this.fail('セーフティカー中（リスタート前）に追い越した');
      if (this.t - this.scT > C.catchT && this.gapAhead(ctx, sAbs) > 60) return this.fail(`${C.catchT}秒以内に隊列に追いつかなかった`);
    }
    if (this.scPhase === 'green' && sAbs >= T.finishS) this.finish(this.t - this.tGreen, { stats: { pos: this.pos } });
  }
}

// ---------------- お手本の走り（試験と同じ条件。ほかの車も含めて丸ごとシミュレーション） ----------------
// 校正ツールでは最後まで一気に、ゲームではゴーストとして実時間で進める（advance(dt)）。
// ゲームのゴーストは car だけを半透明で描き、お手本用のほかの車（cars）は描かない（プレイヤーの試験の車とは別）
export const PHYS_DT = 1 / 500;
const CTRL_N = 8; // 運転・判定は 1/60 秒ごと（物理 8 ステップ）
// 試験の車（def：carDef の値）。wet：雨（タイヤのグリップの倍率）、fuel：積む燃料 [L]（燃費の試験。実燃費どおりに減る）
export function licenseSpec(def, test) {
  const spec = buildSpec(def.carId, def.equipped, null);
  if (test.wet) spec.mu *= test.wet;
  return spec;
}
// 作った車を試験の条件にする（ゲームの DriveSession で作った車にも使う。雨のグリップは AI を作る前に）
export function prepLicenseCar(car, test, { wet = true } = {}) {
  if (wet && test.wet) car.spec.mu *= test.wet;
  car.fuelRate = 1;
  if (car.rt) { const c = car.rt.c; car.rt.T = car.rt.T.map(() => (c.lo + c.hi) / 2); car.rt.update(); } // タイヤは温まった状態から（ウォームアップ走行のあと）
  return car;
}
export const fuelOf = (def, test) => (test.fuel != null ? { liters: test.fuel, tank: CARS[def.carId].tank || 50 } : null);
export function mkLicenseCar(ground, def, test, { fuel = null } = {}) {
  const car = new Vehicle(licenseSpec(def, test), { auto: true, ground, fuel: fuel != null ? { liters: fuel, tank: CARS[def.carId].tank || 50 } : null });
  return prepLicenseCar(car, test, { wet: false });
}
// ほかの車の AI（layout の others の 1台）
export function otherAI(o, car, path) { return o.type === 'ai' ? Object.assign(new RaceAI(car, path, o.skill, { level: o.level, mistakes: false, vmax: o.vmax / KMH, margin: o.margin }), o.boost ? { boost: o.boost } : {}) : null; }
export class DemoSim {
  constructor(test, path, ground, { skill = 0.97 } = {}) {
    this.test = test;
    this.run = new LicenseRun(test, path);
    const lay = this.run.layout();
    this.car = mkLicenseCar(ground, testCar(test), test, { fuel: test.fuel }); this.car.place(lay.x, lay.z, lay.h, lay.v);
    this.drv = makeDemoDriver(test, path, this.car, skill);
    this.path = path;
    this.others = lay.others.map((o) => {
      const c = mkLicenseCar(ground, carDef(o.car), test); const p = path.posAt(o.s, o.lat);
      c.place(p.x, p.z, o.h != null ? p.h + o.h : p.h, o.type === 'ai' ? o.v / KMH : 0);
      return { car: c, ai: otherAI(o, c, path), sAbs: o.s, role: o.role, o };
    });
    this.k = 0; this.acc = 0; this.wall = false; this.contact = false; this.t = 0;
  }
  get done() { return this.run.done; }
  stepPhys() {
    const { car, others, run, path } = this;
    if (this.k % CTRL_N === 0) {
      const dtc = CTRL_N * PHYS_DT;
      for (const o of others) run.trackOther(o);
      const { holdMe } = run.control(dtc, car, others, this.drv instanceof RaceAI ? this.drv : null);
      for (const o of others) { if (o.ai && !o.hold) o.ai.update(dtc, [car, ...others.filter((x) => x !== o).map((x) => x.car)]); else o.car.input = { throttle: 0, brake: 1, steer: 0 }; }
      if (holdMe) car.input = { throttle: 0, brake: 1, steer: 0 }; else this.drv.update(dtc, others.map((o) => o.car));
      if (this.k > 0) run.step(dtc, car, { others, contact: this.contact, wall: this.wall });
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
