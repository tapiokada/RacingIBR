// ライセンス試験の判定（描画を含まない。ゲームの LicenseTestMode と校正ツール tools/license_cal.mjs の両方で使う）
// ・LicenseRun：試験 1 回分。コースの距離（s。スタートからつなげた値＝sAbs）と横位置（lat）で、通過・停止・違反を判定する
// ・お手本の運転：route（パイロン・停止枠・ピットなど、決めた経路を速度の上限つきでなぞる RouteDriver）か ai（上級の RaceAI）
import { steerToward, RaceAI, proPath } from '../ai.js';
import { BRAKE_SYSTEM, Vehicle, collideCars, carsOverlap } from '../physics/vehicle.js';
import { resolveWalls } from '../physics/track.js';
import { buildSpec } from '../physics/spec.js';
import { CARS } from '../data/cars.js';
import { testCar, carDef, licenseChassis, medalOf, higherBetter, fmtMedalValue } from '../data/licenses.js';
import { AIPit } from '../modes/aipit.js';
import { DRIVER_CHANGE_T, PIT_LIMIT_KMH } from '../data/pits.js';
import { RaceTires } from '../physics/racetire.js';

// 天候とタイヤによる路面のグリップの倍率（ライセンス試験の耐久・NLS）：雨の日のスリックはよく滑り、ウェットは乾いた路面で遅い
// 夜の暗さ（0＝昼・1＝夜）：20:30〜22:00 に暗くなり、04:30〜06:00 に明ける
export function nightOf(hour) {
  const h = ((hour % 24) + 24) % 24;
  if (h >= 22 || h < 4.5) return 1;
  if (h >= 20.5) return (h - 20.5) / 1.5;
  if (h >= 4.5 && h < 6) return 1 - (h - 4.5) / 1.5;
  return 0;
}
export const NIGHT_AI_K = 0.03; // 夜の AI のペースの低下（3%）
export function weatherK(compound, wet) { return wet ? (compound === 'wet' ? 0.9 : 0.62) : compound === 'wet' ? 0.85 : 1; }
// チームメイト（ドライバー交代のあとを簡易計算で走る）：目標速度の profile × この値（ゼロの初めの評価のとき）
const TEAMMATE_K = 0.97;
// チームメイトの評価（licenses.js の teamRatings。スケジュールの行動で伸びる）から走りを決める。R：{ speed, battle, stable, manage, safety }
// ・スピード：ペース（ゼロの初め 97 で TEAMMATE_K。1 あたり 0.1%）
// ・安定性：周ごとのペースのばらつき（標準偏差 (100-安定性)×0.03%。ゼロの初め 74 で約 0.8%）
// ・安定性と安全性：ミス（コースアウト・スピン。1km あたり (100-平均)×0.04%。ゼロの初めで約 1.2%/km。3〜8秒のロス）
// ・管理能力：燃料・タイヤの使い方（ゼロの初め 50 で自分と同じ。1 あたり 0.2%）
// 評価どおりに走るのは実戦（NLS・ニュル24時間）だけ。ライセンス試験の交代は以前と同じ TEAMMATE_FIXED
export const RATED_STAGES = new Set(['NLS', '24H']);
export const TEAMMATE_FIXED = { k: 0.97, sd: 0, misPerKm: 0, use: 1 };
export const TEAMMATE_BASE = { speed: 97, battle: 82, stable: 74, manage: 50, safety: 66 }; // ゼロの初めの評価
// サーキットレースで交代したチームメイトの AI（RaceAI）の設定：スピード → 目標速度の倍率（1 あたり 0.16%。直線は車の速さで決まるので、ラップでは早送りと同じ約 0.1%。ゼロの初め 97 で 1）、
// バトル → 他車との横の余裕、安定性と安全性 → コーナーでのミス（はみ出して数秒のロス）
export function teammateAIOpts(R = TEAMMATE_BASE) {
  return { level: 'pro', paceK: 1 + (R.speed - 97) * 0.0016, margin: Math.max(0.6, 1.3 - R.battle * 0.005), mistakeLoss: true };
}
export const teammateMistakeRate = (R = TEAMMATE_BASE) => (100 - (R.stable + R.safety) / 2) * 0.0006; // コーナー1つあたり（ゼロの初めで約 1.8%）
export function teammateDrive(R = TEAMMATE_BASE) {
  return {
    k: TEAMMATE_K + (R.speed - 97) * 0.001,
    sd: (100 - R.stable) * 0.0003,
    misPerKm: (100 - (R.stable + R.safety) / 2) * 0.0004,
    use: 1 + (50 - R.manage) * 0.002,
  };
}

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const CL0 = (car) => car.spec.car.length;
const fmtLap = (v) => { const m = Math.floor(v / 60); return `${m}:${(v - m * 60).toFixed(1).padStart(4, '0')}`; };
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
    const caps = [[laneA, laneB, lim]];
    if (test.puncture) caps.push([test.puncture.at + 45, laneA, test.puncture.limit - 6]); // パンクのあとはピットまで制限速度
    return { pts: routePts(path, sl, caps, 12), stop: false, holdAt, hold: test.stopT + 0.3 };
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
  // お手本は超級の計算した走り（車の限界から曲がれる速度とブレーキポイント）。test.demoPlan === false の試験（燃料・タイヤ・ペースの管理など）は以前の超級の走り
  const ai = new RaceAI(car, path, skill, { level: 'super', ultraAny: true, mistakes: false, plan: test.demoPlan !== false, fullBrake: false });
  ai.wearSlow = false; // お手本はタイヤの減りで遅くしない（メダルの基準タイムはこの走りで決めてある） // ゴールドの基準：ニュル24h の超級と同じ運転（ライン・目標速度を抑えない・追い抜き）
  if (test.demoBoost) ai.boost = test.demoBoost; // 燃費の試験：お手本も目標速度を少し抑えて燃料を残す
  if (test.demoVmax) ai.vmax = test.demoVmax / KMH; // 燃費の試験：直線の最高速度を抑える（早めにアクセルを戻す）
  if (test.demoOvt === false) ai.ovtOn = false; // セーフティカー：お手本は追い抜きにいかない
  if (test.demoClose) ai.closeBrake = true; // ニュルの混走：ずっと遅い車へ速く近づいたら遠くから減速する（レース用パーツでブレーキが遅くなり、前の車に追突した）
  if (test.demoBold) ai.bold = true; // 相手が並ばれたら譲る試験：並びにいく途中で追い抜きをやめない
  if (test.demoMargin) ai.margin = test.demoMargin; // 並走の試験：横の間隔を広めに取る
  if (test.rainZones) applyGripZones(ai, test.rainZones); // 部分的な雨：濡れた区間は目標速度を下げ、手前から減速する
  if (test.demoZones) applyGripZones(ai, test.demoZones); // お手本が姿勢を乱しやすい所（ニュル 24h の 16km 付近）：手前から少し抑える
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

// 部分的な雨（zones：[{ from, to, k }]。コースの s とグリップの倍率 k）：お手本の目標速度を濡れた区間で下げ、手前から減速しておく
const inSpan = (s, a, b, L) => { s = ((s % L) + L) % L; return a <= b ? s >= a && s <= b : s >= a || s <= b; };
export function rainK(zones, sAbs, L) { let k = 1; for (const z of zones) if (inSpan(sAbs, z.from, z.to, L)) k = Math.min(k, z.k); return k; }
export function applyGripZones(ai, zones) {
  const P = ai.path, n = P.n, v = ai.profile, kAt = new Float32Array(n);
  for (let i = 0; i < n; i++) kAt[i] = rainK(zones, P.s[i], P.length);
  for (let i = 0; i < n; i++) if (kAt[i] < 1) v[i] *= Math.sqrt(kAt[i]) * 0.96;
  const mu = ai.car.spec.mu;
  for (let pass = 0; pass < 2; pass++) for (let k = n - 1; k >= 0; k--) { const j = (k + 1) % n, a = 9.81 * mu * 0.72 * kAt[k]; v[k] = Math.min(v[k], Math.sqrt(v[j] * v[j] + 2 * a * (P.lseg[k] || 2))); }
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
    this.pos = null; this.green = !(test.kind === 'start' || test.kind === 'rolling' || test.formation); // スタート前（追い越し禁止・シグナル）
    this.lights = 0; this.blueT = 0; this.moves = 0;
    // 区間の規制（Code 60・黄旗）：zones の from/to はコースの s。lap（0〜）を付けるとその周回だけ
    this.zones = (test.zones || []).map((z) => ({ ...z, a: z.from + (z.lap || 0) * this.L, b: z.to + (z.lap || 0) * this.L }));
    this.zflag = null; this.zIn = null;
    // 耐久・NLS：ピット作業の記録・周ごとの情報・警告（走路外・軽い接触）・車両の損傷
    this.pitStops = []; this.lapInfo = []; this.warnN = 0; this.dmg = test.damage?.start ?? 0;
    this.prog = (this.sAbs - this.L) / this.L; this.wet = false;
  }

  // 黄旗区間の速度の上限 [km/h]：上級 AI の目標速度 × k（＋3）
  yellowLimit(i, k = this.test.yellow.k) {
    if (!this.yProf) { const P = proPath(this.path, false); this.yProf = P.speedProfile(this.spec, 0.97); }
    return this.yProf[i] * KMH * k + 3;
  }
  // 区間の規制の速度の上限 [km/h]
  zoneLimit(z, i) { return z.type === 'code60' ? z.v ?? 60 : this.yellowLimit(i, z.k ?? 0.8); }
  // AI の速度の上限（規制区間の中と、その手前の減速）[m/s]。i：その車のコース上の点
  zoneCap(sAbs, i) {
    let cap = Infinity;
    for (const z of this.zones) {
      const d = z.a - sAbs;
      if (sAbs > z.b || d > 450) continue;
      let vz;
      if (z.type === 'code60') vz = (z.v ?? 60) / KMH - 1.5;
      else { let m = 1e9; for (let k = 0; k < 60; k++) m = Math.min(m, this.yellowLimit((i + k) % this.path.n, z.k ?? 0.8)); vz = (m - 8) / KMH; }
      cap = Math.min(cap, d > 0 ? Math.sqrt(vz * vz + 2 * 4.5 * Math.max(0, d - 15)) : vz);
    }
    return cap;
  }
  // 規制区間の判定（速度・追い越し）。失格なら true
  checkZones(sAbs, i, kmh, ctx) {
    const z = this.zones.find((q) => sAbs >= q.a && sAbs <= q.b), near = this.zones.find((q) => sAbs < q.a && q.a - sAbs < 300);
    const name = (q) => (q.type === 'code60' ? 'Code 60 区間' : '黄旗区間');
    this.zoneNow = z || near || null;
    this.zflag = z || near ? (z || near).type : this.zEnd != null && sAbs - this.zEnd < 100 ? 'green' : null;
    if (!z) { if (this.zIn) this.zEnd = sAbs; this.zIn = null; this.zLim = near ? this.zoneLimit(near, i) : null; return false; }
    const lim = this.zoneLimit(z, i);
    this.zLim = lim;
    if (kmh > lim + (z.type === 'code60' ? 2 : 0)) { this.fail(`${name(z)}で速度超過（${kmh.toFixed(0)}km/h・上限 ${lim.toFixed(0)}km/h）`); return true; }
    // 追い越し：自分より前にいる車の数が区間の中で減ったら（止まっている車は数えない）
    const ahead = (ctx.others || []).filter((o) => o.o?.type !== 'parked' && o.role !== 'sc' && !o.parkedNow && o.sAbs > sAbs).length;
    if (z !== this.zIn) { this.zIn = z; this.zAhead = ahead; if (!this.zSeen?.has(z)) { (this.zSeen ||= new Set()).add(z); this.msgs.push(z.type === 'code60' ? 'CODE 60' : 'YELLOW'); } }
    else if (ahead < this.zAhead) { this.fail(`${name(z)}で追い越した`); return true; }
    else this.zAhead = ahead;
    return false;
  }
  // パンク：指定の地点でタイヤが1本パンク。within 秒以内に limit km/h 以下に落とし、その速度のままピットへ
  checkPuncture(car, sAbs, kmh) {
    const P = this.test.puncture;
    if (this.punctT == null) {
      if (sAbs < P.at) return false;
      this.punctT = this.t; car.wheelGrip = [1, 1, 1, 1]; car.wheelGrip[P.wheel ?? 3] = P.grip ?? 0.45;
      this.msgs.push('PUNCTURE');
      return false;
    }
    const inLane = this.phase === 'lane' || this.phase === 'served';
    if (!inLane && this.t - this.punctT > P.within && kmh > P.limit + 3) { this.fail(`パンクしたまま速度を出した（${kmh.toFixed(0)}km/h。${P.within}秒以内に ${P.limit}km/h 以下）`); return true; }
    return false;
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
    const lat = st.lat === 'line' ? proPath(this.path, false).lineOff[this.path.posAt(st.s).i] : T.grid && st.grid ? (T.grid.me % 2 ? -T.grid.lat : T.grid.lat) : st.lat;
    let s0 = st.s;
    if (T.grid && st.grid) { const G = T.grid, row = Math.floor((G.me - 1) / 2); s0 = G.s0 - row * G.row - (G.me % 2 ? 0 : G.row / 2); this.sAbs = s0; }
    const p = this.path.posAt(s0, lat);
    const others = [];
    if (T.cars) for (const c of T.cars) others.push({ type: 'ai', s: c.s, lat: c.lat, v: c.v ?? 85, level: c.level || 'mid', skill: c.skill ?? 0.8, vmax: c.vmax ?? 95, car: c.car, boost: c.boost, margin: c.margin, bold: c.bold, role: c.role || 'race' });
    // グリッド（スタンディング・ローリングスタート、セーフティカーの隊列）：2列の千鳥。自分は me 番目
    if (T.grid) {
      const G = T.grid;
      for (let k = 1; k <= G.n; k++) {
        if (k === G.me) continue;
        const row = Math.floor((k - 1) / 2), lat = k % 2 ? -G.lat : G.lat;
        // NLS：自分のクラスの車も遠くなったら簡易計算（lod）。ピット作業（ドライバー交代）は pitLap 周目のあと pitT 秒
        const sk = G.skills ? G.skills[(k * 7) % G.skills.length] : G.skill ?? 0.95;
        others.push({ type: 'ai', s: G.s0 - row * G.row - (k % 2 ? 0 : G.row / 2), lat, v: G.v ?? 0, level: G.level || 'pro', skill: sk, vmax: G.vmax ?? 400, car: G.car, role: 'race', grid: k, boost: G.boost, margin: G.margin, lod: !!G.lod, pitT: G.pitT, pitLap: G.pitT ? 1 + (k % (G.pitLaps || 3)) : null, pitEvery: G.pitEvery || 0, cls: G.cls, lodK: T.kind === 'nls' ? LOD_K[G.car] ?? 1 : 1 });
      }
    }
    if (T.sc) others.push({ type: 'ai', s: 0, lat: 0, v: 0, level: 'mid', skill: 0.9, vmax: T.sc.v, role: 'sc', parked: true });
    // 混走（ニュル）：クラスごとの台数を1周に均等に散らす（クラスは決まった並びで混ぜる）。遠い車は lod（簡易計算）
    if (T.field) {
      const list = []; for (const c of T.field) for (let k = 0; k < c.n; k++) list.push(c);
      const N = list.length, order = list.map((c, k) => [((k * 7919) % 104729) / 104729, c]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      order.forEach((c, k) => {
        let d = ((k + 1) * this.L) / (N + 1) - this.L / 2;
        if (T.fieldGap) { const F = T.fieldGap, span = this.L - F.back - F.front; d = F.front + ((k + 0.5) * span) / N; if (d > this.L / 2) d -= this.L; } // NLS：グリッドの前後をあける（前 front m・後ろ back m）
        else if (Math.abs(d) < 150) d += d < 0 ? -150 : 150;
        others.push({ type: 'ai', s: s0 + d, lat: 0, v: 100, level: c.level || 'super', skill: c.skill ?? 0.92, vmax: c.vmax ?? 400, car: c.car, boost: c.boost, margin: c.margin, bold: c.bold, role: c.role, lod: true, cls: c.name, lodK: T.kind === 'nls' ? LOD_K[c.car] ?? 1 : 1 });
      });
    }
    if (T.slowCar) { const S = T.slowCar; others.push({ type: 'ai', s: S.s, lat: 0, v: S.v ?? S.vmax, level: S.level || 'mid', skill: 0.9, vmax: S.vmax, car: S.car, role: 'slow' }); }
    if (T.wreck) { const W = T.wreck, hw = this.path.hw[this.path.posAt(W.s).i]; others.push({ type: 'parked', s: W.s, lat: W.lat === 'edge' ? hw + 0.6 : W.lat === '-edge' ? -(hw + 0.6) : W.lat, h: W.h ?? 1.1, role: 'wreck', car: W.car }); }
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
    // 最後まで走っても、ブロンズに届かなければ失格（タイム未達）
    const T = this.test;
    if (T.medal && !medalOf(T, this.result.value)) {
      const what = T.medal.type === 'time' || !T.medal.type ? 'タイム未達' : '基準未達';
      Object.assign(this.result, { pass: false, short: what, reasons: [`${what}：${fmtMedalValue(T, this.result.value)}（ブロンズ ${fmtMedalValue(T, T.medal.bronze)} ${higherBetter(T) ? '以上' : '以内'}が必要）`, ...this.result.reasons] });
    }
  }
  detail() {
    return { t: +this.t.toFixed(3), maxV: Math.round(this.maxV), laps: this.laps.map((x) => +x.toFixed(3)), hits: this.hits };
  }

  // 他車の進み（sAbs）
  trackOther(o) {
    if (o.active === false) return o.sAbs; // 簡易計算中の遠い車（LodTraffic が進める）
    const pr = this.path.project(o.car.x, o.car.z, o.hint ?? -1); o.hint = pr.i;
    if (o.prevS != null) { let d = pr.s - o.prevS; if (d < -this.L / 2) d += this.L; if (d > this.L / 2) d -= this.L; if (Math.abs(d) < 30) o.sAbs += d; }
    o.prevS = pr.s;
    o.latV = o.lat != null ? (pr.lat - o.lat) * 60 : 0; o.lat = pr.lat; // 横の動き（接触の責任の判定）。1/60 秒ごとに呼ぶ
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
    // 分かれる所の少し手前・合流する所の少し先（白線をまたぐ所）もピットロード扱い
    const inPitArea = (T.kind === 'pit' || T.pits) && lat > 0 && path.C.pit && (path.C.pit.dIn[i] >= 0 || path.C.pit.dIn[path.posAt(pr.s + 12, 0).i] >= 0 || path.C.pit.dIn[path.posAt(pr.s - 30, 0).i] >= 0);
    this.inPitArea = inPitArea;
    this.prog = (sAbs - this.L) / this.L;
    const off = !inPitArea && Math.abs(lat) > path.hw[i] + W / 2 - 0.1;
    this.offNow = off;
    this.latV = this.latPrev != null ? (lat - this.latPrev) / Math.max(dt, 1e-3) : 0; this.latPrev = lat;
    if (T.raceRules) { if (this.raceRules(dt, car, ctx, { sAbs, lat, off })) return; }
    else {
      // 後ろから速い車に当てられたかの判定用（atFault）。当たった後の速さではなく直前 0.2 秒の最小
      if (T.faultContact) { this.vHist = (this.vHist || []).concat(car.speed).slice(-12); this.vNow = Math.min(...this.vHist); }
      if (ctx.contact) {
        // faultContact（ニュルの混走）：自分に責任のある接触だけ失格（前の車に追突・並走中に自分から寄った）。後ろから当てられたのは続行
        const o = ctx.contactO;
        // 責任は当たり始めの瞬間で決める（B15 #25）：同じ相手とのひと続きの接触（0.5 秒以内）は最初の判定のまま。当たった反動で自分が相手の方へ
        // 動いた（横の速さが出た）のを「自分から寄った」と数えて、相手から当てられた接触の途中で失格になっていた
        const same = o && this.hitO === o && this.t - (this.hitT ?? -9) < 0.5;
        const fault = !T.faultContact || !o || (same ? this.hitFault : this.atFault(o, sAbs, lat, CL0(car), car.spec.car.width));
        if (o) { if (!same) this.hitFault = fault; this.hitO = o; this.hitT = this.t; }
        if (fault) return this.fail('他車と接触');
        if (!this.hitMsgT || this.t - this.hitMsgT > 3) { this.hitMsgT = this.t; this.msgs.push('接触（相手の責任）'); }
      }
      if (ctx.wall) {
        // 耐久の試験（endu）：軽い壁の接触（3.5m/s 以下）は NLS と同じく警告（コースアウトと合わせて数える。A11）
        if (T.kind !== 'endu' || (ctx.wallDv || 0) > 3.5) return this.fail('壁に接触');
        if (car.speed > 8 && (!this.wallCool || this.t - this.wallCool > 2)) {
          this.wallCool = this.t; const max = T.offWarn ?? 3;
          this.offN = (this.offN || 0) + 1; if (this.offN > max) return this.fail(`警告が ${max} 回を超えた（壁に触れた）`);
          this.msgs.push(`警告 ${this.offN}/${max}：壁に触れた`);
        }
      }
      if (off && T.offWarn != null) { // 耐久の模擬訓練：offWarn 回までは警告（コースに戻れば続行）
        // 白線の上で出入りをくり返しても1回：コースに戻って1秒たつまでは同じコースアウトとして数える
        if (!this.offWas && this.t - (this.offEnd ?? -9) > 1) { this.offN = (this.offN || 0) + 1; if (this.offN > T.offWarn) return this.fail(`コースアウトが ${T.offWarn} 回を超えた`); this.msgs.push(`警告 ${this.offN}/${T.offWarn}：コースアウト（4輪とも白線の外）`); }
      } else if (off) return this.fail('コースアウト（4輪とも白線の外）');
      if (off) this.offEnd = this.t;
      this.offWas = off;
    }
    if (T.damage && this.checkDamage(dt, car)) return;
    if (T.laps && !inPitArea) this.trackUse(car);
    if (this.zones.length && this.checkZones(sAbs, i, kmh, ctx)) return;
    if (T.puncture && this.checkPuncture(car, sAbs, kmh)) return;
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

  // 接触の責任：相手が前（半車身以上）なら自分（追突）、後ろなら相手。並走中は、相手へ寄る横の速さが大きい方
  atFault(o, sAbs, lat, CL, W = 1.8) {
    // sAbs は周回数ぶん積み上がった距離。周回差（周遅れ・周回の境目）があっても近い方の向きで比べる
    let ds = o.sAbs - sAbs; const L = this.L;
    if (L > 0) { ds -= L * Math.round(ds / L); }
    const side = Math.abs((o.lat ?? 0) - lat) > W * 0.75; // 横にずれている（追突ではなく横どうし・角どうしの接触）
    if (ds > CL * 0.5 && !side) return true;
    if (ds < -CL * 0.5) return false;
    // 後ろから大きな速度差（15km/h 超）で並びかけてきた車・追い越していく途中の車との接触は、追い越す側の責任
    // （B15 #25：15km/h → 約 11km/h。GT3 が横に並びかけてくるときは速度差が小さくなってからも当たっていた）
    if (ds < (side ? CL : 0) && this.vNow != null && o.car && Number.isFinite(o.car.speed) && o.car.speed - this.vNow > 3) return false; // NLS・24h（raceRules）とニュルの混走（faultContact）
    // 並走中：自分が相手の方へ 0.3m/s より速く寄っていて、しかも相手がこちらへ寄る速さより大きいときだけ自分の責任（B15 #25 DPN-04。
    // 以前は「相手より 0.3m/s 速く寄った」で、相手が離れていく向きに動いていると、自分がほとんど動いていなくても責任になっていた）
    const toward = Math.sign((o.lat ?? 0) - lat) || 1, mine = this.latV * toward, theirs = -(o.latV || 0) * toward;
    return mine > 0.3 && mine > theirs;
  }

  // NLS のレースの規則：重大事故（強く当てた・壁に強く当たった）は失格。軽い接触（自分の責任）・壁に触れた・走路外走行は警告で、
  // 合わせて warnMax 回を超えると失格。後ろから当てられた接触は数えない
  raceRules(dt, car, ctx, { sAbs, lat, off }) {
    const T = this.test, max = T.warnMax ?? 4;
    const warn = (why) => { this.warnN++; this.msgs.push(`警告 ${this.warnN}/${max}：${why}`); if (this.warnN > max) { this.fail(`警告が ${max} 回を超えた（${why}）`); return true; } return false; };
    this.hitCool = Math.max(0, (this.hitCool || 0) - dt);
    // 当たる前の自分の速さ（当たった反動の速さで判定しない）：直前の 0.2 秒でいちばん遅い値
    const vNow = car.speed; this.vNow = vNow; this.vHist = (this.vHist || []).concat(vNow).slice(-12); const vMe = Math.min(...this.vHist);
    if (ctx.contact && ctx.contactO && this.hitCool === 0) {
      const o = ctx.contactO, [ax, az] = car.worldVel(), [bx, bz] = o.car.worldVel(), dv = Math.hypot(ax - bx, az - bz);
      this.hitCool = 2;
      if (this.atFault(o, sAbs, lat, CL0(car), car.spec.car.width)) {
        // 重大な接触：強く当てた（相対速度 16km/h 超）。渋滞・事故の現場で止まりかけ（自分が 20km/h 未満）の接触は警告だけ
        if (dv > 4.5 && vMe > 5.5) { this.fail(`重大な接触（自分の責任・相対速度 ${(dv * KMH).toFixed(0)}km/h）`); return true; }
        if (vMe > 5.5 && warn('軽い接触（自分の責任）')) return true;
      } else this.msgs.push('接触（相手の責任）');
    }
    if (ctx.wall) {
      if ((ctx.wallDv || 0) > 3.5) { this.fail('壁に強く当たった（重大事故）'); return true; }
      // 止まりかけで壁に寄りかかっているのは数えない（同じ接触が続いているだけ）
      if (car.speed > 8 && (!this.wallCool || this.t - this.wallCool > 2)) { this.wallCool = this.t; if (warn('壁に触れた')) return true; }
    }
    if (off && !this.offWas && warn('走路外走行（4輪とも白線の外）')) return true;
    this.offWas = off;
    return false;
  }
  // 車両の損傷（E-06）：横G が g を超えるほど・縁石に乗るほど損傷が進む。max を超えたら失格
  checkDamage(dt, car) {
    const D = this.test.damage, i = this.i, path = this.path;
    const aLat = Math.abs(car.speed * car.w);
    let add = Math.max(0, aLat - D.g * 9.81) * D.gRate * dt;
    if (Math.abs(this.lat) + car.spec.car.width / 2 > path.hw[i] + 0.15 && car.speed > 8) add += D.kerbRate * dt;
    add *= car.spec.dmgK || 1; // 安定性重視のチューン（data/tune86.js）で壊れにくい
    this.dmg += add; this.dmgNow = add > 0;
    if (this.dmg >= D.max) { this.fail(`車両の損傷が悪化した（${Math.round(this.dmg * 100)}%・${Math.round(D.max * 100)}% 未満が必要）`, false); return true; }
    return false;
  }
  // 燃料・タイヤの使い方（1m あたり）：ドライバー交代のあと、チームメイトの周回の簡易計算に使う
  trackUse(car) {
    const d = this.sAbs - (this.useS ?? this.sAbs);
    if (this.useS != null && d > 0 && d < 30) {
      const u = (this.use ||= { d: 0, f: 0, l: 0 });
      u.d += d;
      if (car.fuel && this.useF0 != null) u.f += Math.max(0, this.useF0 - car.fuel.liters);
      if (car.rt && this.useL0 != null) u.l += Math.max(0, this.useL0 - Math.min(...car.rt.life));
    }
    this.useS = this.sAbs; this.useF0 = car.fuel ? car.fuel.liters : null; this.useL0 = car.rt ? Math.min(...car.rt.life) : null;
  }

  // ---------- 耐久・NLS：周回・ピット作業・ドライバー交代 ----------
  // ピット作業が終わった（PitStop・AIPit から）。job：{ compound, liters, change：チームメイトが走る周回数 }
  service(job, car) {
    const T = this.test, lap = this.lapN + (this.lapStart != null ? 1 : 0);
    this.pitStops.push({ lap, compound: job.compound || null, liters: job.liters || 0, change: job.change || 0, prog: +this.prog.toFixed(3) });
    this.lapPit = true; this.pitNext = true;
    if (T.noPit) return this.fail('この試験ではピットインできない（タイヤ・燃料はそのまま）', false);
    if (T.order && lap === T.order.lap) {
      const O = T.order, bad = [];
      if ((job.compound || null) !== (O.compound || null)) bad.push(O.compound ? 'タイヤ交換' : 'タイヤを替えない');
      if (Math.abs((job.liters || 0) - (O.liters || 0)) > 0.6) bad.push(`給油 ${O.liters}L`);
      if ((job.change || 0) !== (O.change || 0)) bad.push(O.change ? `ドライバー交代（チームメイトが ${O.change}周）` : 'ドライバー交代なし');
      if (bad.length) return this.fail(`ピット作業の指示と違う（指示：${bad.join('・')}）`, false);
      this.orderDone = true;
    }
    if (job.change) this.startStint(job.change, car, !!(T.order && lap === T.order.lap && T.order.change));
  }
  // チームメイトの周回（簡易計算）：いまのピットボックスから laps 周走って、同じピットボックスに戻って交代する
  startStint(laps, car, ordered = false) {
    if (!this.tmProf) { const mu = car.mu0 ?? car.spec.mu; this.tmProf = this.path.speedProfile({ ...car.spec, mu }, 0.95); }
    // NLS・ニュル24時間：評価どおり（ミス・ばらつきあり）。ライセンス試験（耐久レース模擬訓練など）：以前と同じ（ミスなし・ばらつきなし・ペース一定）
    const D = RATED_STAGES.has(this.test.stage) ? teammateDrive(this.stintR || TEAMMATE_BASE) : TEAMMATE_FIXED;
    this.stint = { laps, target: this.sAbs + laps * this.L, v: 0, wait: null, lapN0: this.lapN, trouble: this.rollTrouble(laps, car), ordered, D, lapK: this.tmLapK(D), mis: this.rollMistake(D) };
    this.msgs.push(`ドライバー交代：${this.stintWho || 'ゼロ'}が ${laps}周`);
  }
  // ピットイン指示：チームメイトを予定より早く、次にピットへ戻す（ピットロードの手前 700m を過ぎていれば次の周）。
  // ピット作業の指示（T.order）でチームメイトの周回数が決まっている周は変えられない。戻り値：受け付けたか
  callIn() {
    const S = this.stint, L = this.L;
    if (!S || S.wait != null || S.called || S.ordered) return false;
    let t = S.target;
    while (t - L - this.sAbs > 700) t -= L;
    if (t === S.target) return false;
    S.target = t; S.called = true;
    if (S.trouble && S.trouble.at > t) S.trouble = null;
    this.msgs.push(`ピットイン指示：${this.stintWho || 'ゼロ'}が次にピットへ戻る`);
    return true;
  }
  // チームメイトの周ごとのペース（ばらつき）
  tmLapK(D) { const rnd = this.rnd || Math.random; const g = (rnd() + rnd() + rnd() - 1.5) * 2; return 1 + g * D.sd; }
  // 次のミスの位置（1km あたり D.misPerKm の確率。指数分布）
  rollMistake(D) { const rnd = this.rnd || Math.random; return D.misPerKm > 0 ? { at: this.sAbs + (-Math.log(1 - rnd() * 0.999) / D.misPerKm) * 1000, loss: 3 + 5 * rnd(), hold: 0 } : null; }
  // 24時間：チームメイトの周回中の車両トラブル（1周あたり TROUBLE.p。安定性重視のチューンで減る：spec.troubleK）。戻り値：{ at, loss, name } か null
  rollTrouble(laps, car) {
    if (this.test.stage !== '24H') return null;
    const rnd = this.rnd || Math.random, k = car.spec.troubleK || 1;
    for (let n = 0; n < laps; n++) if (rnd() < TROUBLE.p * k) {
      const T = TROUBLE.list[Math.floor(rnd() * TROUBLE.list.length)];
      return { at: this.sAbs + (n + 0.2 + 0.6 * rnd()) * this.L, loss: Math.round(T.loss[0] + (T.loss[1] - T.loss[0]) * rnd()), name: T.name, hold: 0 };
    }
    return null;
  }
  // 1/60 秒ごと（step の代わり）。others：LodTraffic が進める（全部簡易計算）
  stintAdvance(dt, car, ctx = {}) {
    const S = this.stint, L = this.L, P = this.path.C.pit;
    this.t += dt;
    if (S.wait != null) { S.wait -= dt; if (S.wait <= 0) { this.stint = null; this.stintDone = true; this.msgs.push('交代：あなたの番（ピットアウト）'); } return; }
    // 車両トラブル：コース脇に止めて応急処置（そのぶん時間を失う）
    const Tr = S.trouble;
    if (Tr && !Tr.done && this.sAbs >= Tr.at) {
      if (!Tr.hold) { this.msgs.push(`トラブル：${Tr.name}（約${Tr.loss}秒のロス）`); (this.troubles ||= []).push({ name: Tr.name, loss: Tr.loss, lap: this.lapN + 1 }); }
      Tr.hold += dt; S.v = 0;
      if (Tr.hold >= Tr.loss) Tr.done = true;
      return;
    }
    // ミス（コースアウト・スピン）：そのぶん時間を失う
    const M = S.mis;
    if (M && this.sAbs >= M.at && this.sAbs < S.target - 300) {
      if (!M.hold) { this.msgs.push(`${this.stintWho || 'ゼロ'}：ミス（コースアウト。約${M.loss.toFixed(0)}秒のロス）`); (this.tmMis ||= []).push({ who: this.stintWho || 'ゼロ', loss: +M.loss.toFixed(1), lap: this.lapN + 1 }); }
      M.hold += dt; S.v = Math.min(S.v, 12);
      if (M.hold >= M.loss) S.mis = this.rollMistake(S.D);
      return;
    }
    const i = this.path.posAt(this.sAbs).i, rel = this.sAbs - L * Math.round(this.sAbs / L);
    let vt = this.tmProf[i] * (S.D ? S.D.k * S.lapK : TEAMMATE_K) * Math.sqrt(weatherK(car.rt?.compound, this.wet)) * (1 - NIGHT_AI_K * (this.nightK || 0));
    if (this.zones.length) vt = Math.min(vt, this.zoneCap(this.sAbs, i));
    const toGo = S.target - this.sAbs;
    if (P && toGo < 600 && rel >= P.pts[1][0] - 5) vt = Math.min(vt, (PIT_LIMIT_KMH - 3) / KMH); // ピットロード
    vt = Math.min(vt, Math.sqrt(2 * 5 * Math.max(0, toGo)));
    S.v += clamp(vt - S.v, -10 * dt, 4 * dt);
    const ds = Math.max(0, Math.min(S.v * dt, toGo));
    this.sAbs += ds; this.prog = (this.sAbs - L) / L;
    S.lapsDone = this.lapN - S.lapN0;
    // 燃料・タイヤ：自分の走りの 1m あたりの消費（測れていなければ目安）
    const u = this.use && this.use.d > 500 ? this.use : null;
    const uk = S.D ? S.D.use : 1; // 管理能力：燃料・タイヤの使い方
    if (car.fuel) car.fuel.liters -= ds * (u ? u.f / u.d : 0.00025) * uk;
    if (car.rt) { const w = ds * (u ? u.l / u.d : 0.00001) * uk * (car.rt.c.wearDry && !this.wet ? car.rt.c.wearDry : 1); car.rt.life = car.rt.life.map((x) => Math.max(0, x - w)); car.rt.update(); }
    if (car.fuel && car.fuel.liters <= 0) { car.fuel.liters = 0; return this.fail('チームメイトの周回中にガス欠（燃料が足りなかった）', false); }
    this.lapPit = true; this.lapTm = true;
    this.lapTick(car, ctx);
    if (!this.done && toGo <= 0.3) { S.wait = DRIVER_CHANGE_T; if (car.rt) car.rt.warm(); } // チームメイトが走ってきたので温まっている
  }
  // 周回（コントロールラインを通過）。耐久・NLS の周の終わりの判定
  lapTick(car, ctx = {}) {
    const T = this.test, L = this.L, sAbs = this.sAbs;
    if (this.lapStart == null) { if (sAbs >= L) { this.lapStart = this.t; this.lapN = 0; this.lapF0 = car.fuel?.liters ?? null; } return; }
    if (sAbs < L * (this.lapN + 2)) return;
    const raw = this.t - this.lapStart;
    this.laps.push(raw);
    this.lapInfo.push({ pit: !!this.lapPit, tm: !!this.lapTm, fuel: this.lapF0 != null && car.fuel ? +(this.lapF0 - car.fuel.liters).toFixed(3) : null, wet: this.wet });
    this.lapPit = !!this.pitNext; this.pitNext = false; this.lapTm = !!this.stint;
    this.lapStart = this.t; this.lapN++; this.lapF0 = car.fuel?.liters ?? null;
    if (this.stint?.D) this.stint.lapK = this.tmLapK(this.stint.D); // チームメイト：周ごとのペース
    this.msgs.push(`LAP ${this.lapN}`);
    if (T.radio && this.checkRadio(car)) return;
    if (T.wetBy != null && this.rainProg != null && this.prog >= this.rainProg + T.wetBy && car.rt?.compound !== 'wet' && this.wet) return this.fail(`雨が降り始めてから ${T.wetBy}周以内にウェットタイヤに替えなかった`, false);
    if (this.lapN >= T.laps) this.finishEndu(car, ctx);
  }
  // 無線の指示（E-09）：周の終わりに、その周の指示を守れたか
  checkRadio(car) {
    const T = this.test, k = this.lapN, R = T.radio.find((r) => r.lap === k), lap = this.laps[k - 1], info = this.lapInfo[k - 1];
    if (!R) return false;
    let bad = null;
    if (R.type === 'push' && lap > R.time) bad = `プッシュ（${fmtLap(R.time)} 以内）→ ${fmtLap(lap)}`;
    if (R.type === 'save' && info.fuel != null && info.fuel > R.liters) bad = `燃料セーブ（${R.liters}L 以下）→ ${info.fuel.toFixed(2)}L`;
    if (R.type === 'box' && !this.pitStops.some((p) => p.lap === k)) bad = 'この周でピットイン';
    if (R.type === 'steady' && k >= 2 && Math.abs(lap - this.laps[k - 2]) > R.tol) bad = `ペース一定（前の周との差 ${R.tol}秒以内）→ ${Math.abs(lap - this.laps[k - 2]).toFixed(2)}秒`;
    if (bad) { this.fail(`無線の指示に従わなかった：${bad}`, false); return true; }
    (this.radioOk ||= []).push(k); this.msgs.push('無線：了解（指示どおり）');
    return false;
  }
  // 今の周の無線の指示（HUD・お手本）
  radioNow() { const T = this.test; return T.radio && this.lapStart != null ? T.radio.find((r) => r.lap === this.lapN + 1) || null : null; }
  finishEndu(car, ctx) {
    const T = this.test, laps = this.laps, clean = laps.filter((_, k) => !this.lapInfo[k].pit && !this.lapInfo[k].tm && (T.sdWet || !this.lapInfo[k].wet));
    const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const cAvg = clean.length ? avg(clean) : avg(laps), sd = clean.length > 1 ? Math.sqrt(clean.reduce((a, b) => a + (b - cAvg) ** 2, 0) / clean.length) : 0;
    const stats = { sd: +sd.toFixed(3), best: Math.min(...laps), clean: clean.length, stops: this.pitStops.length };
    if (car.rt) stats.tire = +Math.min(...car.rt.life).toFixed(3);
    if (car.fuel) stats.fuel = +car.fuel.liters.toFixed(2);
    if (T.dmgShow || T.damage) stats.dmg = +this.dmg.toFixed(3);
    if (T.change && !this.pitStops.some((p) => p.change)) return this.fail('ドライバー交代をしなかった（必須）', false);
    if (T.changeMin && this.pitStops.filter((p) => p.change).length < T.changeMin) return this.fail(`ドライバー交代 ${T.changeMin}回以上が必要（${this.pitStops.filter((p) => p.change).length}回）`, false);
    if (T.minStops && this.pitStops.length < T.minStops) return this.fail(`ピットストップ ${T.minStops}回以上が必要`, false);
    if (T.order && !this.orderDone) return this.fail('指示されたピット作業をしなかった', false);
    if (T.sdMax != null && sd > T.sdMax) return this.fail(`ラップのばらつき（標準偏差）${sd.toFixed(2)}秒（${T.sdMax}秒以内が必要）`, false);
    if (T.tireMin != null && stats.tire < T.tireMin) return this.fail(`タイヤの摩耗が限度を超えた（残り ${(stats.tire * 100).toFixed(0)}%・${(T.tireMin * 100).toFixed(0)}% 以上が必要）`, false);
    let value = T.score === 'total' ? this.t - (this.t0Total ?? 0) : cAvg;
    if (T.kind === 'nls') {
      // クラスの順位：同じクラスの車の走った距離（ピットの作業をまだしていない車は、その時間ぶん後ろとみなす）
      const cls = (ctx.others || []).filter((o) => o.role === 'race');
      const eff = (o) => o.sAbs - (o.o?.pitT ? pitsLeft(o, T.laps) * o.o.pitT * 40 : 0) - (o.wetDue ? WET_PIT_T * 40 : 0) - (o.pitHold > 0 ? o.pitHold * 40 : 0);
      value = 1 + cls.filter((o) => eff(o) > this.sAbs).length; stats.classN = cls.length + 1;
    }
    if (T.medal.type !== 'pos' && value > T.medal.bronze) return this.fail(`${T.score === 'total' ? '合計タイム' : '平均ラップ'} ${fmtLap(value)}（${fmtLap(T.medal.bronze)} 以内が必要）`, false);
    if (T.medal.type === 'pos' && value > T.medal.bronze) return this.fail(`クラス ${value}位（${T.medal.bronze}位以内が必要）`, false);
    this.finish(value, { stats });
  }
  step_endu(dt, car, ctx, { sAbs }) {
    const T = this.test;
    if (T.formation && !this.green) { if (this.pos0 == null) this.pos0 = this.pos; if (this.pos < this.pos0) return this.fail('ローリングスタート：コントロールラインの前で追い越した'); }
    else if (T.formation && this.tGreen != null && this.green0 == null) this.green0 = this.t;
    if (T.kind === 'nls' && this.blueCheck(dt, car, ctx, sAbs)) return;
    if (this.t0Total == null && this.test.score === 'total' && sAbs >= this.L) this.t0Total = this.t;
    this.lapTick(car, ctx);
  }
  step_nls(dt, car, ctx, a) { this.step_endu(dt, car, ctx, a); }
  // 青旗（混走）：上位クラスの車にふさいだ時間
  blueCheck(dt, car, ctx, sAbs) {
    const T = this.test, os = (ctx.others || []).filter((o) => o.active !== false), fast = os.filter((o) => o.role === 'fast');
    const behind = fast.some((o) => sAbs - o.sAbs > 0 && sAbs - o.sAbs < 70);
    let stuck = curvAt(this.path, this.hint) < 0.004 && fast.some((o) => sAbs - o.sAbs > 0 && sAbs - o.sAbs < 15);
    if (stuck) { if (!this.lineP) this.lineP = proPath(this.path, false); if (car.input.throttle < 0.6 || Math.abs(this.lat - this.lineP.lineOff[this.hint]) > 1.4) stuck = false; }
    this.flag = behind ? 'blue' : null;
    this.blueT = stuck ? this.blueT + dt : Math.max(0, this.blueT - dt * 2);
    if (T.blueMax && this.blueT > T.blueMax) { this.fail(`青旗に従わなかった（${T.blueMax}秒以上ふさいだ）`); return true; }
    return false;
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
    if (this.t0 == null && sAbs >= L) { this.t0 = this.t; this.lineP = proPath(this.path, false); }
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
    if (sAbs > T.start.s + (T.within ?? T.laps * this.L)) this.fail(T.within ? `${(T.within / 1000).toFixed(1)}km 以内に抜ききれなかった（${passed}台）` : `${T.laps}周以内に抜ききれなかった（${passed}台）`, false);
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
        if (T.medal.type === 'tire') { // IC-09：タイヤの残りでメダル（平均タイムは medal.time 以内が合格の条件）
          stats.avg = +avg.toFixed(3);
          if (avg > T.medal.time) return this.fail(`平均ラップ ${fmtLap(avg)}（${fmtLap(T.medal.time)} 以内が必要）`, false);
          return this.finish(stats.tire ?? 1, { stats });
        }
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
    this.spec = me.spec;
    for (const o of others) { o.hold = !!o.parkedNow; if (o.ai) o.ai.vmax = o.vmax0 ?? (o.vmax0 = o.ai.vmax); }
    if (meAi) { meAi.vmax = meAi.vmax0 ?? (meAi.vmax0 = meAi.vmax); meAi.ovtOn = meAi.ovt0 ?? (meAi.ovt0 = meAi.ovtOn); }
    // 天候（耐久・NLS）：雨が降ると路面のグリップが下がる（タイヤによる。weatherK）。AI は目標速度を √k 倍（ほかの車はウェットに替えたとみなす）
    this.meWK = 1;
    if (T.weather) {
      let wet = false; for (const w of T.weather) if (this.prog >= w.at) wet = w.wet;
      if (wet !== this.wet) { this.wet = wet; this.msgs.push(wet ? '雨が降ってきた' : '雨が上がった（路面が乾いてきた）'); if (wet && this.rainProg == null) this.rainProg = this.prog; if (wet && T.kind === 'nls') for (const o of others) if (o.role === 'race' && o.o?.pitT) o.wetDue = true; } // NLS：同じクラスの車もウェットに替えにピットへ入る（簡易計算の間に WET_PIT_T 秒）
      const setK = (c, k) => { c.mu0 ??= c.spec.mu; c.spec.mu = c.mu0 * k; if (c.rt) c.rt.dry = !wet; };
      const km = weatherK(me.rt?.compound, wet); setK(me, km); this.meWK = Math.sqrt(km);
      if (meAi) { meAi.boost0 ??= meAi.boost; meAi.boost = meAi.boost0 * this.meWK; }
      for (const o of others) { const k = wet ? 0.8 : 1; setK(o.car, k); if (o.ai) { o.ai.boostW ??= o.ai.boost; o.ai.boost = o.ai.boostW * Math.sqrt(k); } }
      this.wetNow = wet;
    }
    // 時刻（ニュル24h）：clock { start 時, perLap 時間 }。夜（nightK 0〜1）は AI（お手本・チームメイトも）が少しペースを落とす
    this.nightK = 0;
    if (T.clock) {
      this.hour = T.clock.start + Math.max(0, this.prog) * T.clock.perLap; this.nightK = nightOf(this.hour);
      const nk = 1 - NIGHT_AI_K * this.nightK;
      if (meAi) { meAi.boost0 ??= meAi.boost; meAi.boost = meAi.boost0 * this.meWK * nk; }
      for (const o of others) if (o.ai) { o.ai.boostW ??= o.ai.boost; o.ai.boost = o.ai.boostW * Math.sqrt(this.wet ? 0.8 : 1) * nk; }
    }
    // 簡易計算の車（LodTraffic）の速さの倍率：雨・夜
    this.aiEnvK = T.clock ? Math.sqrt(T.weather && this.wet ? 0.8 : 1) * (1 - NIGHT_AI_K * this.nightK) : null; // ニュル24h だけ（NLS は校正したときのまま）
    // 無線の燃料セーブ（お手本）：その周は直線の最高速度を抑える
    if (meAi && T.radio && T.demoSaveV) { const R = this.radioNow(); if (R && R.type === 'save') meAi.vmax = Math.min(meAi.vmax, T.demoSaveV / KMH); }
    // NLS：スタートから最初の 4km は、同じクラスの車（お手本も）は追い越さず、すぐ前の車との間隔を保つ（1コーナーの多重事故を避ける）
    if (T.kind === 'nls' && this.green) {
      const list = [...others.filter((o) => o.role === 'race' && o.active !== false), { me: true, sAbs: this.sAbs, car: me }].sort((a, b) => b.sAbs - a.sAbs);
      for (let k = 0; k < list.length; k++) {
        const q = list[k], ai = q.me ? meAi : q.ai;
        if (!ai) continue;
        if (!q.me) { ai.ovt0 ??= ai.ovtOn; ai.ovtOn = ai.ovt0; }
        if (q.sAbs >= L + 4000) continue;
        ai.ovtOn = false;
        const prev = list[k - 1];
        if (!prev) continue;
        const gap = prev.sAbs - q.sAbs - me.spec.car.length;
        if (gap < 70 && Number.isFinite(prev.car.speed)) ai.vmax = Math.min(ai.vmax, Math.max(0, prev.car.speed + (gap - 12) * 0.35));
      }
    }
    // NLS（お手本）：同じ車線のずっと遅い車（事故から立て直している車など）には、追い抜きを始めていなければ間隔を取って後ろにつく
    // ニュルの混走（faultContact）も同じ。さらに真後ろについたすぐ前（6m 以内）の車には、速さの差が小さくても 2.5m より詰めない（渋滞の中で追突しないように）
    if (meAi && (T.kind === 'nls' || T.faultContact) && this.green && !meAi.plan) {
      for (const o of others) {
        if (o.active === false || !o.car || !Number.isFinite(o.car.speed) || !Number.isFinite(o.sAbs)) continue;
        const gap = o.sAbs - this.sAbs - me.spec.car.length;
        if (gap < 0 || gap > 90 || Math.abs((o.lat ?? 0) - (this.lat ?? 0)) > 2.2) continue;
        if (o.car.speed <= me.speed - 6) meAi.vmax = Math.min(meAi.vmax, Math.max(0, o.car.speed + (gap - 10) * 0.4));
        else if (T.faultContact && gap < 6 && o.car.speed < me.speed + 1 && Math.abs((o.lat ?? 0) - (this.lat ?? 0)) < 1.6) meAi.vmax = Math.min(meAi.vmax, Math.max(0, o.car.speed + (gap - 2.5) * 0.5));
      }
    }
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
    if ((T.kind === 'rolling' || T.formation) && !this.green) {
      queue(T.formation.v / KMH, 10);
      const lead = Math.max(...others.filter((o) => o.role === 'race').map((o) => o.sAbs), this.sAbs);
      if (lead >= T.formation.green) { this.green = true; this.tGreen = this.t; this.msgs.push('GREEN'); }
    }
    // 青旗（お手本）：上位クラスの車が 30m 以内に来たら、アクセルを少し戻して先に行かせる
    // 青旗で端に寄って譲っている車（プレイヤーも）：抜く側の AI は、その車がラインへ戻ってこないとみて反対側から抜く
    if (T.blueHold) {
      const near = others.some((o) => o.role === 'fast' && this.sAbs - o.sAbs > -(me.spec.car.length + 2) && this.sAbs - o.sAbs < 50);
      me.yieldLat = near && Math.abs(this.lat ?? 0) > 1.4 ? this.lat : null;
    }
    // 混走：遅いクラスの車も、後ろ 40m 以内に速いクラスの車が来たら（ゆるいコーナーで）そのときの速さの 9割で一定に走って先に行かせる
    if (T.field) {
      const rank = { slow: 0, same: 1, fast: 2 };
      for (const o of others) {
        if (!o.ai || !(o.role in rank) || o.role === 'fast') continue;
        const gentle = curvAt(this.path, Math.max(0, o.hint ?? 0)) < 0.007;
        const near = gentle && others.some((q) => q !== o && rank[q.role] > rank[o.role] && o.sAbs - q.sAbs > 0 && o.sAbs - q.sAbs < 40);
        if (near) o.ai.vmax = Math.min(o.ai.vmax, (o.yieldV2 ??= Math.max(15, o.car.speed * 0.9))); else o.yieldV2 = null;
      }
    }
    if (meAi) meAi.sideCheck = T.kind === 'blue';
    if ((T.kind === 'blue' || T.kind === 'mixed' || T.kind === 'nls') && meAi) {
      // ラインは変えずに（後ろの車が抜く側を読めるように）、直線でだけ少しアクセルを戻す。コーナーやブレーキングで急に遅くならない
      const straight = curvAt(this.path, this.hint) < 0.004;
      for (const o of others) {
        const d = this.sAbs - o.sAbs;
        if (o.role === 'fast' && d > -2 && d < 30) { meAi.ovtOn = false; if (straight && (!T.blueHold || (T.kind === 'nls' && (this.blueT || 0) > 2))) meAi.vmax = Math.min(meAi.vmax, me.speed * 0.95); }
      }
      if (T.blueHold) {
        // 北コース（直線が少ない）：後ろ 40m 以内に来たら、ゆるいコーナーでも、そのときの速さの 9割で一定に走って先に行かせる
        const gentle = curvAt(this.path, this.hint) < 0.007, near = others.some((o) => o.role === 'fast' && this.sAbs - o.sAbs > -2 && this.sAbs - o.sAbs < 40);
        meAi.boost0 ??= meAi.boost;
        meAi.boost = (near ? meAi.boost0 * 0.85 : meAi.boost0) * this.meWK; // 譲っている間はコーナーの目標速度も 85%
        if (near && gentle) meAi.vmax = Math.min(meAi.vmax, (this.blueV ??= Math.max(15, me.speed * 0.85))); else this.blueV = null;
        // 5 秒たっても抜いていかない（ラインの後ろで待っている）ときは、相手と反対側の端へ寄って横を空ける。寄る側は抜くまで変えない
        const fo = near ? others.find((o) => o.role === 'fast' && this.sAbs - o.sAbs > -2 && this.sAbs - o.sAbs < 40) : null;
        this.blueNearT = fo ? (this.blueNearT || 0) + dt : 0;
        // 端に寄っている間に GT3 が横に並んでいる（前後の差が車の長さ＋3m 以内）うちは、内側へ戻らない（B15 #25。以前は相手が 2m 前に出た
        // ところで「近くにいない」になってラインへ戻り始め、並んでいる GT3 に寄って接触していた）
        const along = this.holdSide != null && others.some((o) => o.role === 'fast' && Math.abs(this.sAbs - o.sAbs) < me.spec.car.length + 3);
        if (this.blueNearT > 5 || along) {
          const myLat = this.lat ?? 0, dl = fo ? myLat - (fo.lat ?? 0) : 0;
          this.holdSide ??= Math.abs(dl) > 0.3 ? Math.sign(dl) : Math.sign(myLat) || 1;
          const edge = this.path.hw[Math.max(0, this.hint)] - me.spec.car.width / 2 - 0.6;
          meAi.holdLat = this.holdSide * edge;
        } else { meAi.holdLat = null; this.holdSide = null; }
      }
    }
    // 周回遅れの車（lapped）：青旗を受けて、後ろ 40m 以内に速い車が来たらラインを変えずに少しアクセルを戻す
    if (T.lapped) {
      const straight = curvAt(this.path, this.hint) < 0.004;
      if (T.lapped === 'hold') {
        // 北コース（直線が少ない）：後ろ 50m 以内に来たら、ゆるいコーナーでも、そのときの速さの 9割で一定に走る（急に遅くならない）
        const gentle = curvAt(this.path, this.hint) < 0.007;
        for (const o of others) { const d = o.sAbs - this.sAbs; if (o.ai && (o.role === 'race' || o.role === 'slow' || o.role === 'same') && d > 0 && d < 50 && gentle) o.ai.vmax = Math.min(o.ai.vmax, (o.yieldV ??= Math.max(15, o.car.speed * 0.9))); else o.yieldV = null; }
      } else for (const o of others) { const d = o.sAbs - this.sAbs; if (o.ai && o.role === 'race' && d > 0 && d < 40 && straight) o.ai.vmax = Math.min(o.ai.vmax, Math.max(15, o.car.speed * 0.95)); }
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
    // 規制区間（Code 60・黄旗）：AI は手前から減速して区間の上限を守る
    if (this.zones.length) {
      if (meAi) meAi.vmax = Math.min(meAi.vmax, this.zoneCap(this.sAbs, Math.max(0, this.hint)));
      // お手本：区間の中と手前 300m では追い越さない（前の車・横に並んだ車の後ろについて走る。止まっている車は除く）
      if (meAi && this.zoneNow) {
        meAi.ovtOn = false; meAi.plan = null;
        const CLm = me.spec.car.length;
        for (const o of others) {
          if (o.active === false || o.parkedNow || o.role === 'sc' || o.o?.type === 'parked' || o.car.speed < 5) continue;
          const gap = o.sAbs - this.sAbs - CLm;
          if (gap > -CLm * 1.5 && gap < 40) meAi.vmax = Math.min(meAi.vmax, Math.max(0, o.car.speed + clamp((gap - 6) * 0.5, -4, 3)));
        }
      }
      for (const o of others) if (o.ai && o.role !== 'sc') o.ai.vmax = Math.min(o.ai.vmax, this.zoneCap(o.sAbs, Math.max(0, o.hint ?? 0)));
    }
    // 部分的な雨：車ごとに、いる場所の路面のグリップ（濡れた区間は k 倍）
    if (T.rainZones) {
      const set = (c, s) => { c.mu0 ??= c.spec.mu; c.spec.mu = c.mu0 * rainK(T.rainZones, s, L); };
      set(me, this.sAbs); for (const o of others) set(o.car, o.sAbs);
      this.wetNow = rainK(T.rainZones, this.sAbs, L) < 1;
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
    // 直線：半径 830m 以上（0.004 だと 200R 手前のゆるい曲がりも直線になり、レーシングライン自体が左右を 2回移っていた）
    const straight = curvAt(this.path, i) < 0.0012;
    // 進路変更：コースを中央で左右に分け、すぐ後ろに車がいる間に同じ直線で左右を移ったら 1回（2回目で失格）。
    // 中央 ±0.75m はどちらでもない（中央をまたいでふらついただけでは数えない）。コーナーに入ったら数え直し
    const side = lat > 0.75 ? 1 : lat < -0.75 ? -1 : 0;
    if (!straight) { this.moves = 0; if (side) this.side = side; }
    else if (side && side !== this.side) {
      if (this.side && close) { this.moves++; this.msgs.push(`進路変更 ${this.moves}/1`); if (this.moves >= 2) return this.fail('同じ直線で2回以上進路を変えた（ブロック）'); }
      this.side = side;
    }
    if (sAbs >= T.finishS) this.finish(this.t, { stats: { pos: this.pos } });
  }

  // 上位クラスの車：青旗が出たら進路を譲る（10秒以上ふさいだら失格）。全車を先に行かせてゴール
  step_blue(dt, car, ctx, { sAbs }) {
    const T = this.test, fast = (ctx.others || []).filter((o) => o.role === 'fast');
    // 青旗：上位クラスの車が 70m 以内に来たら。ふさいだ時間は、直線（抜かせられる所）ですぐ後ろ（15m 以内）に付かれている間だけ数える
    const behind = fast.some((o) => sAbs - o.sAbs > 0 && sAbs - o.sAbs < 70);
    let stuck = curvAt(this.path, this.hint) < 0.004 && fast.some((o) => sAbs - o.sAbs > 0 && sAbs - o.sAbs < 15);
    // blueYield（北コース）：アクセルを戻している（6割未満）か、ラインから 1.4m 以上外して走っていれば、譲っているとみなす
    if (stuck && T.blueYield) { if (!this.lineP) this.lineP = proPath(this.path, false); this.yielding = car.input.throttle < 0.6 || Math.abs(this.lat - this.lineP.lineOff[this.hint]) > 1.4; if (this.yielding) stuck = false; }
    this.flag = behind ? 'blue' : null;
    this.blueT = stuck ? this.blueT + dt : Math.max(0, this.blueT - dt * 2);
    if (this.blueT > T.blueMax) return this.fail(`青旗に従わなかった（${T.blueMax}秒以上ふさいだ）`);
    this.passedN = fast.filter((o) => o.sAbs > sAbs + 5).length;
    if (sAbs >= T.finishS) {
      if (this.passedN < fast.length) return this.fail(`上位クラスの車を ${fast.length - this.passedN}台 先に行かせなかった`, false);
      this.finish(this.t, { stats: { passed: this.passedN } });
    }
  }

  // 混走（ニュル）：laps 周の平均ラップ。青旗に従う・規制区間を守る・自分に責任のある接触なし。
  // 補正ラップ：コースを 1km ごとの区間に分け、規制区間・青旗（後ろに上位クラス）・前の車に詰まった時間が 2秒以上あった区間は、
  // 全周のうちいちばん速いその区間のタイムに置き換えたラップ。その差（最大−最小）が spreadMax 秒以内
  step_mixed(dt, car, ctx, { sAbs }) {
    const T = this.test, L = this.L, os = (ctx.others || []).filter((o) => o.active !== false);
    const fast = os.filter((o) => o.role === 'fast');
    const behind = fast.some((o) => sAbs - o.sAbs > 0 && sAbs - o.sAbs < 70);
    let stuck = curvAt(this.path, this.hint) < 0.004 && fast.some((o) => sAbs - o.sAbs > 0 && sAbs - o.sAbs < 15);
    if (stuck) { if (!this.lineP) this.lineP = proPath(this.path, false); if (car.input.throttle < 0.6 || Math.abs(this.lat - this.lineP.lineOff[this.hint]) > 1.4) stuck = false; }
    this.flag = behind ? 'blue' : null;
    this.blueT = stuck ? this.blueT + dt : Math.max(0, this.blueT - dt * 2);
    if (this.blueT > T.blueMax) return this.fail(`青旗に従わなかった（${T.blueMax}秒以上ふさいだ）`);
    if (this.lapStart == null) { if (sAbs >= L) { this.lapStart = this.t; this.lapN = 0; this.corr = []; this.segs = []; this.segT = []; this.segL = []; } return; }
    const zone = this.zoneNow && sAbs >= this.zoneNow.a, blocked = os.some((o) => o.sAbs - sAbs > 0 && o.sAbs - sAbs < 35);
    this.lossNow = !!(zone || behind || blocked);
    const b = Math.max(0, Math.floor((sAbs - L * (this.lapN + 1)) / 1000));
    this.segT[b] = (this.segT[b] || 0) + dt; if (this.lossNow) this.segL[b] = (this.segL[b] || 0) + dt;
    this.lossLap = this.segL.reduce((a, x) => a + (x || 0), 0);
    if (sAbs >= L * (this.lapN + 2)) {
      const raw = this.t - this.lapStart;
      this.laps.push(raw); this.segs.push({ t: [...this.segT], l: [...this.segL] });
      this.corr = corrLaps(this.segs);
      this.lapStart = this.t; this.lapN++; this.segT = []; this.segL = []; this.lossLap = 0;
      this.msgs.push(`LAP ${this.lapN}`);
      if (this.lapN >= T.laps) {
        const avg = this.laps.reduce((a, b) => a + b, 0) / this.laps.length, spread = Math.max(...this.corr) - Math.min(...this.corr);
        const stats = { corr: this.corr.map((x) => +x.toFixed(2)), spread: +spread.toFixed(2), best: Math.min(...this.laps) };
        if (avg > T.medal.bronze) return this.fail(`平均ラップ ${fmtLap(avg)}（${fmtLap(T.medal.bronze)} 以内が必要）`, false);
        if (spread > T.spreadMax) return this.fail(`補正ラップの差 ${spread.toFixed(1)}秒（${T.spreadMax}秒以内が必要）`, false);
        this.finish(avg, { stats });
      }
    }
  }

  // セーフティカー：SC 中は追い越し禁止・隊列に追いつく。グリーンのあと規定の地点まで
  step_sc(dt, car, ctx, { sAbs }) {
    const T = this.test, C = T.sc;
    this.flag = this.scPhase === 'sc' || this.scPhase === 'in' ? 'sc' : null;
    if (this.scPhase === 'sc' || this.scPhase === 'in' || (this.scPhase === 'green' && sAbs < C.green)) {
      if (this.pos < this.posSC) return this.fail('セーフティカー中（リスタート前）に追い越した');
      // 追いついた判定：SC が出てから catchT 秒たった後は、すぐ前の車との差（コースに沿った距離）が SC_GAP m 以内でなければならない（リスタートのコントロールラインまでずっと）
      this.gapNow = this.gapAhead(ctx, sAbs); this.catchLeft = C.catchT - (this.t - this.scT);
      if (this.catchLeft < 0 && this.gapNow > SC_GAP) return this.fail(`隊列に追いつかなかった（SC から ${C.catchT}秒後に前の車まで ${this.gapNow.toFixed(0)}m。${SC_GAP}m 以内が必要）`);
    } else this.gapNow = null;
    if (this.scPhase === 'green' && sAbs >= T.finishS) this.finish(this.t - this.tGreen, { stats: { pos: this.pos } });
  }
}

// 補正ラップ（step_mixed）。segs：周ごとの { t: 区間タイム[], l: 区間内の規制・青旗・詰まりの時間[] }
export function corrLaps(segs) {
  const n = Math.max(...segs.map((x) => x.t.length)), best = [];
  for (let b = 0; b < n; b++) {
    const clean = segs.filter((x) => x.t[b] != null && (x.l[b] || 0) < 2).map((x) => x.t[b]);
    best[b] = clean.length ? Math.min(...clean) : Math.min(...segs.filter((x) => x.t[b] != null).map((x) => x.t[b]));
  }
  return segs.map((x) => x.t.reduce((a, t, b) => a + (t == null ? 0 : (x.l[b] || 0) >= 2 ? Math.min(t, best[b]) : t), 0));
}

// ---------------- 混走の遠い車（簡易計算） ----------------
// 自分から ON m 以内の車だけ AI と物理で走らせ、OFF m より遠い車は、その車の AI の目標速度でコース上の位置（sAbs）だけ進める。
// 近づいたらレーシングライン上に置き直して物理に戻す（ほかの車と重なる位置なら少し待つ）
const LOD_ON = 450, LOD_OFF = 560;
const WET_PIT_T = 40; // NLS：雨でウェットに替えるピットの時間（ピットロード＋作業）[秒]
// 同じクラスの AI の次のピットの周（pitLap 周目、そのあと pitEvery 周ごと。レースの最後の周より前だけ）。null＝もう入らない
function nextPitLap(o, laps) {
  if (!o.o?.pitT) return null;
  const n = o.pitN ?? (o.pitted ? 1 : 0), E = o.o.pitEvery || 0;
  if (n && !E) return null;
  const l = o.o.pitLap + n * E;
  return l < laps ? l : null;
}
// まだ入っていないピットの回数（クラスの順位の見積もり）
function pitsLeft(o, laps) { let n = 0; const o2 = { o: o.o, pitN: o.pitN ?? (o.pitted ? 1 : 0) }; while (nextPitLap(o2, laps) != null) { n++; o2.pitN++; } return n; }
// 簡易計算の速さの補正（NLS：クラスの順位を数えるので、物理で走った1周と同じになるように。24h コースで測った比）
const LOD_K = { race: 0.9, fast: 0.96, normal: 0.97 }; // 物理の1周との比（0.924・0.98・0.986）に、混走で詰まる分（約 2〜3%）を足した値
export class LodTraffic {
  constructor(run, path) { this.run = run; this.path = path; this.L = path.length; }
  wrap(d) { const L = this.L; d = ((d % L) + L) % L; return d > L / 2 ? d - L : d; }
  // 1/60 秒ごと（run.control の前）。others：[{ car, ai, sAbs, o: { lod }, active }]
  // meCar：自分の車（戻す位置が近すぎないか）。run.stint（チームメイトの周回の早送り）の間は全部簡易計算。
  // o.o.pitT：その車のピット作業（ドライバー交代を含む）の時間。pitLap 周目を過ぎたら、簡易計算の間にその時間だけ止まる
  update(dt, others, meCar = null) {
    const run = this.run, path = this.path, me = run.sAbs, all = !!run.stint, nls = run.test.kind === 'nls';
    for (const o of others) {
      if (!o.o || !o.o.lod) continue;
      const d = this.wrap(o.sAbs - me);
      if (o.active !== false && (all || Math.abs(d) > LOD_OFF)) { o.active = false; o.vSim = o.car.speed; }
      // 計算が壊れた車（速さ・位置が数でない）：簡易計算に戻す
      if (o.active !== false && !(Number.isFinite(o.car.speed) && Number.isFinite(o.car.x) && Number.isFinite(o.car.z))) { o.active = false; o.vSim = 20; o.noRevive = 6; if (!Number.isFinite(o.sAbs)) o.sAbs = me; }
      // 事故などで止まったままの車（4秒）：コースから外して簡易計算に戻す（マーシャルが助け出した扱い。しばらくは戻さない）
      if (nls && o.active !== false && !o.o.parked) {
        o.stuckT = o.car.speed < 2 ? (o.stuckT || 0) + dt : 0;
        if (o.stuckT > 4) { o.active = false; o.vSim = 8; o.stuckT = 0; o.noRevive = 6; }
      }
      o.noRevive = Math.max(0, (o.noRevive || 0) - dt);
      if (o.active === false) {
        const pl = nextPitLap(o, run.test.laps);
        if (pl != null && o.sAbs > this.L * (pl + 1) - 200) { o.pitN = (o.pitN || 0) + 1; o.pitted = true; o.pitHold = o.o.pitT; }
        if (o.wetDue) { o.wetDue = false; o.pitHold = (o.pitHold || 0) + WET_PIT_T; }
        if (o.pitHold > 0) { o.pitHold -= dt; o.vSim = 0; continue; }
        if (!all && !o.noRevive && Math.abs(d) < LOD_ON) {
          const i = path.posAt(o.sAbs).i, lat = o.ai ? o.ai.path.lineOff[i] : 0, p = path.posAt(o.sAbs, lat);
          const clear = (!meCar || Math.hypot(meCar.x - p.x, meCar.z - p.z) > 14) && others.every((q) => q === o || q.active === false || Math.abs(q.car.x - p.x) > 12 || Math.abs(q.car.z - p.z) > 12);
          if (clear) { if (!Number.isFinite(o.vSim)) o.vSim = 20; o.car.place(p.x, p.z, p.h, o.vSim); o.active = true; o.prevS = null; o.hint = i; o.lat = null; continue; }
        }
        // 目標速度（その車の AI の速さの見積もり・規制区間の上限）に向けて加減速しながら進む
        const i = path.posAt(o.sAbs).i, ai = o.ai;
        let vt = ai ? Math.min(ai.profile[i] * (run.aiEnvK != null ? (ai.boostW ?? ai.boost) * run.aiEnvK : ai.boost), ai.vmax0 ?? ai.vmax) * (o.o.lodK ?? 1) : 30;
        if (run.zones.length) vt = Math.min(vt, run.zoneCap(o.sAbs, i));
        o.vSim += clamp(vt - o.vSim, -9 * dt, 3.5 * dt);
        o.sAbs += o.vSim * dt;
      }
    }
  }
}

// ---------------- お手本の走り（試験と同じ条件。ほかの車も含めて丸ごとシミュレーション） ----------------
// 校正ツールでは最後まで一気に、ゲームではゴーストとして実時間で進める（advance(dt)）。
// ゲームのゴーストは car だけを半透明で描き、お手本用のほかの車（cars）は描かない（プレイヤーの試験の車とは別）
export const PHYS_DT = 1 / 500;
const CTRL_N = 8; // 運転・判定は 1/60 秒ごと（物理 8 ステップ）
// 試験の車（def：carDef の値）。wet：雨（タイヤのグリップの倍率）、fuel：積む燃料 [L]（燃費の試験。実燃費どおりに減る）
export function licenseSpec(def, test) {
  const spec = licenseChassis(buildSpec(def.carId, def.equipped, null), def.chassis);
  if (test.wet) spec.mu *= test.wet;
  return spec;
}
// 作った車を試験の条件にする（ゲームの DriveSession で作った車にも使う。雨のグリップは AI を作る前に）
// me：自分の車（摩耗したタイヤ tireLife0・損傷 damage.grip は自分の車だけ）
export function prepLicenseCar(car, test, { wet = true, me = false } = {}) {
  if (wet && test.wet) car.spec.mu *= test.wet;
  car.fuelRate = 1;
  if (car.rt) { const c = car.rt.c; car.rt.T = car.rt.T.map(() => (c.lo + c.hi) / 2); car.rt.update(); } // タイヤは温まった状態から（ウォームアップ走行のあと）
  if (me && car.rt && test.tireLife0 != null) { car.rt.life = car.rt.life.map(() => test.tireLife0); car.rt.update(); }
  if (me && test.damage?.grip) car.wheelGrip = [...test.damage.grip];
  return car;
}
export const fuelOf = (def, test) => (test.fuel != null ? { liters: test.fuel, tank: CARS[def.carId].tank || 50 } : null);
export function mkLicenseCar(ground, def, test, { fuel = null, me = false } = {}) {
  const car = new Vehicle(licenseSpec(def, test), { auto: true, ground, fuel: fuel != null ? { liters: fuel, tank: CARS[def.carId].tank || 50 } : null });
  return prepLicenseCar(car, test, { wet: false, me });
}
// ほかの車の AI（layout の others の 1台）。試験の他車（混走・追い越し・NLS・24h の車）は試験を作ったときの走り（計算した目標速度を使わない：plan: false）。お手本と青旗の試験の上位クラス役（role: 'fast'・lod なし。お手本より速くないと試験にならない）は超級の計算した走り。大人数のレース（NLS・24h など）の他車は以前の走り
export function otherAI(o, car, path) { return o.type === 'ai' ? Object.assign(new RaceAI(car, path, o.skill, { level: o.level, mistakes: false, vmax: o.vmax / KMH, margin: o.margin, plan: o.role === 'fast' && !o.lod, fullBrake: false }), o.boost ? { boost: o.boost } : {}, o.bold ? { bold: true } : {}) : null; }
export class DemoSim {
  constructor(test, path, ground, { skill = 0.97 } = {}) {
    this.test = test;
    this.run = new LicenseRun(test, path);
    const lay = this.run.layout();
    this.car = mkLicenseCar(ground, testCar(test), test, { fuel: test.fuel, me: true }); this.car.place(lay.x, lay.z, lay.h, lay.v);
    this.drv = makeDemoDriver(test, path, this.car, test.demoSkill ?? skill); // demoSkill：大人数の試験は展開が少しの差で変わるので、お手本が合格する腕前を試験ごとに選んである（tools/license_cal.mjs の SKILL で探す）
    this.path = path;
    this.others = lay.others.map((o) => {
      const c = mkLicenseCar(ground, carDef(o.car), test); const p = path.posAt(o.s, o.lat);
      c.place(p.x, p.z, o.h != null ? p.h + o.h : p.h, o.type === 'ai' ? o.v / KMH : 0);
      return { car: c, ai: otherAI(o, c, path), sAbs: o.s, role: o.role, o };
    });
    this.k = 0; this.acc = 0; this.wall = false; this.wallDv = 0; this.contact = false; this.t = 0;
    if (test.field) this.lod = new LodTraffic(this.run, path);
    // お手本のピットイン（耐久・NLS）：demoPit [{ lap, liters, compound, change }] の周の終わりに入る（AIPit が運転）
    if (test.demoPit && path.C.pit && this.drv instanceof RaceAI) {
      this.pit = new AIPit(path, { car: this.car, ai: this.drv }, boxSOf(path.C));
      this.pit.onService = (job) => this.run.service(job, this.car);
      this.pitPlan = test.demoPit.map((x) => ({ ...x }));
    }
  }
  get done() { return this.run.done; }
  stepPhys() {
    const { car, others, run, path } = this;
    if (this.k % CTRL_N === 0) {
      const dtc = CTRL_N * PHYS_DT;
      for (const o of others) run.trackOther(o);
      if (this.lod) this.lod.update(dtc, others, car);
      const act = this.lod ? others.filter((o) => o.active !== false) : others;
      // チームメイトの周回（ドライバー交代のあと）：自分の車はピットボックスに止めたまま、試験の時間と位置だけ簡易計算で進める
      if (run.stint) {
        run.control(dtc, car, act, null);
        run.stintAdvance(dtc, car, { others });
        car.input = { throttle: 0, brake: 1, steer: 0 };
        this.k++; this.t += PHYS_DT; car.step(PHYS_DT);
        return;
      }
      if (run.stintDone) { run.stintDone = false; run.prevS = null; }
      const { holdMe } = run.control(dtc, car, act, this.drv instanceof RaceAI ? this.drv : null);
      for (const o of act) { if (o.ai && !o.hold) o.ai.update(dtc, [car, ...act.filter((x) => x !== o).map((x) => x.car)]); else o.car.input = { throttle: 0, brake: 1, steer: 0 }; }
      if (this.pitPlan && run.lapStart != null) { const P = this.pitPlan.find((x) => !x.done && x.lap === run.lapN + 1); if (P && this.pit.state === 'none') { P.done = true; this.pit.request(P.liters || 0, { compound: P.compound || null, change: P.change || 0 }); } }
      if (holdMe) car.input = { throttle: 0, brake: 1, steer: 0 };
      else if (!(this.pit && this.pit.update(dtc, act.map((o) => o.car)))) this.drv.update(dtc, act.map((o) => o.car));
      if (this.k > 0) run.step(dtc, car, { others, contact: this.contact, contactO: this.contactO, wall: this.wall, wallDv: this.wallDv });
      this.wall = false; this.wallDv = 0; this.contact = false; this.contactO = null;
    }
    this.k++; this.t += PHYS_DT;
    car.step(PHYS_DT); { const h = resolveWalls(car, path.corridor); if (h > 0) { this.wall = true; this.wallDv = Math.max(this.wallDv, h / car.m); } }
    for (const o of others) { if (o.active === false) continue; o.car.step(PHYS_DT); resolveWalls(o.car, path.corridor); if (Math.abs(o.car.x - car.x) < 8 && Math.abs(o.car.z - car.z) < 8 && collideCars(car, o.car) > 0) { this.contact = true; this.contactO = o; } }
    for (let a = 0; a < others.length; a++) for (let b = a + 1; b < others.length; b++) { if (others[a].active === false || others[b].active === false) continue; const A = others[a].car, B = others[b].car; if (Math.abs(A.x - B.x) < 8 && Math.abs(A.z - B.z) < 8) collideCars(A, B); }
  }
  // 実時間で進める（終わったら止まったまま）
  // ゴーストのお手本は自分の車とは別にもう一回り物理を計算するので、1フレームに使う時間を DEMO_BUDGET_MS までにする
  // （大人数の試験で重いフレームが続くと、自分の車の操作が固まったように感じる）。間に合わない分は次のフレームへ（最大 DEMO_LAG 秒遅れ）。
  // 走りの結果は変わらない（同じ順で同じ刻みを計算するだけ）
  advance(dt) {
    this.acc = Math.min(this.acc + Math.min(dt, 0.05), DEMO_LAG);
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    let n = 0;
    while (this.acc >= PHYS_DT) {
      this.acc -= PHYS_DT;
      if (!this.run.done) this.stepPhys(); else { this.car.input = { throttle: 0, brake: 1, steer: 0 }; this.car.step(PHYS_DT); }
      if ((++n & 7) === 0 && t0 && performance.now() - t0 > DEMO_BUDGET_MS) break;
    }
  }
  runToEnd() { while (!this.run.done) this.stepPhys(); return this.run; }
}
export { carsOverlap };
export const SC_GAP = 60; // IC-11：隊列に追いついたとみなす前の車との差[m]
const DEMO_BUDGET_MS = 5, DEMO_LAG = 1.5;

// ---------------- 中断セーブ（DPN-10 の混走） ----------------
// 試験の進み（数・文字・数の配列だけ）と、自分・ほかの車の位置と速さ。遠い車（簡易計算中）は sAbs と速さだけ
// 24時間：チームメイトの周回中の車両トラブル（1周あたりの確率と、失う時間 秒）
export const TROUBLE = { p: 0.05, list: [
  { name: 'ブレーキのフェード', loss: [25, 45] }, { name: '電装のトラブル', loss: [40, 90] }, { name: 'パンク', loss: [30, 60] }, { name: '冷却水の漏れ', loss: [60, 120] },
] };
const RUN_SKIP = new Set(['test', 'path', 'L', 'msgs', 'pylons', 'zones', 'lineP', 'refProf', 'yProf', 'spec', 'result', 'zoneNow', 'zIn', 'done']);
// 中断セーブに入れる、数値の配列でない値（JSON にできる記録）
const RUN_KEEP = new Set(['segs', 'pitStops', 'lapInfo', 'use', 'radioOk', 'laps', 'cond', 'troubles', 'tmMis']); // cond：ドライバーの体力・損傷（physics/driver.js）
const isPlain = (v) => v == null || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean' || (Array.isArray(v) && v.every((x) => typeof x === 'number'));
const poseOf = (c) => ({ x: c.x, z: c.z, h: c.h, vu: c.vu, vv: c.vv, w: c.w, gear: c.gear, fuel: c.fuel ? c.fuel.liters : null, rt: c.rt ? { compound: c.rt.compound, life: [...c.rt.life], T: [...c.rt.T] } : null });
function setPose(c, s) {
  c.place(s.x, s.z, s.h, 0);
  c.vu = s.vu; c.vv = s.vv; c.w = s.w; if (s.gear != null) c.gear = s.gear; c.om.fill(c.vu / c.spec.tireRadius);
  if (c.fuel && s.fuel != null) c.fuel.liters = s.fuel;
  if (c.rt && s.rt) {
    if (s.rt.compound && s.rt.compound !== c.rt.compound) { const dry = c.rt.dry; c.rt = new RaceTires(s.rt.compound); c.rt.dry = dry; } // ピットで替えたタイヤ（ウェットなど）
    c.rt.life = [...s.rt.life]; c.rt.T = [...s.rt.T]; c.rt.update();
  }
}
export function suspendState(run, car, others) {
  const r = {}; for (const [k, v] of Object.entries(run)) if (!RUN_SKIP.has(k) && (isPlain(v) || RUN_KEEP.has(k))) r[k] = v;
  return {
    testId: run.test.id, run: r, me: poseOf(car),
    others: others.map((o) => ({ sAbs: o.sAbs, active: o.active !== false, vSim: o.vSim ?? null, hint: o.hint ?? -1, prevS: o.prevS ?? null, pitted: !!o.pitted, pitN: o.pitN || 0, pitHold: o.pitHold || 0, wetDue: !!o.wetDue, pose: o.active === false ? null : poseOf(o.car) })),
  };
}
export function restoreState(S, run, car, others) {
  Object.assign(run, S.run);
  setPose(car, S.me);
  S.others.forEach((s, k) => {
    const o = others[k]; if (!o) return;
    o.sAbs = s.sAbs; o.hint = s.hint; o.prevS = s.prevS; o.lat = null; o.pitted = !!s.pitted; o.pitN = s.pitN ?? (s.pitted ? 1 : 0); o.pitHold = s.pitHold || 0; o.wetDue = !!s.wetDue;
    if (s.active && s.pose) { setPose(o.car, s.pose); o.active = true; } else { o.active = false; o.vSim = s.vSim ?? 30; }
  });
}
