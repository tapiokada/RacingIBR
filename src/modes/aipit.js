// AI のピットイン（耐久レースの給油）
// request(liters) されると、ピットロードの入口の手前から RaceAI の代わりに運転する：
//   コースの右端へ寄せて減速 → ピットロード（制限速度 60km/h）→ 自分のピットボックスで停止 → 給油 → 出口からコースへ合流
// 他のピットロードのある所（src/data/pits.js）と同じ、コースの右側のピットロードを使う
import { PIT_LIMIT_KMH, pitWorkTime } from '../data/pits.js';
import { steerToward } from '../ai.js';
import { RaceTires } from '../physics/racetire.js';

const V_LANE = (PIT_LIMIT_KMH - 3) / 3.6;
const V_IN = 45 / 3.6; // 入口を通る速度（分かれる所は曲がっているので低め）
const DECEL = 6; // 入口・ボックスへの減速 [m/s²]
const APPROACH = 220; // 入口の何 m 手前から走る線に沿って右へ寄せるか
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class AIPit {
  // e：DriveSession の車（e.car, e.ai）。boxS：ピットボックスの位置（スタートラインからの距離。負＝手前）
  constructor(path, e, boxS) {
    this.path = path; this.C = path.C; this.P = this.C.pit || null; this.e = e; this.boxS = boxS;
    this.state = 'none'; this.hint = -1; this.want = 0; this.stops = 0; this.work = 0;
    if (!this.P) return;
    const pts = this.P.pts;
    this.a = pts[0][0]; this.b = pts[pts.length - 1][0]; this.exitS = pts[pts.length - 2][0];
    this.buildLine();
  }

  // ピットロードを走る線（入口の 200m 手前〜出口の先）。入口の手前はレーシングライン（RaceAI の線）からコースの右端へなめらかに寄せる。
  // コースの中心線から横にずらした点は、曲がりの内側で乱れるのでならしておく
  buildLine() {
    const path = this.path, s0 = this.a - APPROACH, s1 = this.b + 70, st = 2, CL = this.C.length;
    const lineOff = this.e.ai?.path?.lineOff || null;
    const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
    const raw = [];
    for (let s = s0; s <= s1; s += st) {
      const i = path.posAt(s, 0).i;
      let lat;
      if (s < this.a) {
        const rl = lineOff ? clamp(lineOff[path.posAt(((s % CL) + CL) % CL, 0).i] ?? 0, -(this.C.hw[i] - 1), this.C.hw[i] - 1) : this.C.hw[i] - 1.4;
        lat = rl + (this.laneLat(i) - rl) * smooth((s - s0) / (this.a - 30 - s0));
      } else if (s > this.b) {
        // 合流：ピットロードの中心からコースの右端寄りへなめらかに戻す
        const w0 = this.C.hw[i] + this.P.w[path.posAt(this.b, 0).i] / 2, w1 = this.C.hw[i] - 1.4;
        lat = w0 + (w1 - w0) * smooth((s - this.b) / 60);
      } else lat = this.laneLat(i);
      const p = path.posAt(s, lat);
      raw.push({ x: p.x, z: p.z, s });
    }
    let L = raw;
    for (let pass = 0; pass < 6; pass++) {
      L = L.map((p, k) => {
        if (k < 2 || k > L.length - 3) return p;
        let x = 0, z = 0;
        for (let j = -2; j <= 2; j++) { x += L[k + j].x; z += L[k + j].z; }
        return { x: x / 5, z: z / 5, s: p.s };
      });
    }
    this.line = L; this.lk = -1;
    this.cum = [0];
    for (let k = 1; k < L.length; k++) this.cum.push(this.cum[k - 1] + Math.hypot(L[k].x - L[k - 1].x, L[k].z - L[k - 1].z));
    this.uBox = this.uOfS(this.boxS); this.uExit = this.uOfS(this.exitS); this.uEnd = this.cum[this.cum.length - 1];
  }

  // 走る線の上の位置（k：点の番号 + 端数）
  lineProject(x, z) {
    const L = this.line;
    let best = 1e18, bk = Math.max(0, this.lk);
    const all = this.lk < 0;
    const k0 = all ? 0 : Math.max(0, this.lk - 10), k1 = all ? L.length - 2 : Math.min(L.length - 2, this.lk + 30);
    for (let k = k0; k <= k1; k++) {
      const a = L[k], b = L[k + 1];
      const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
      const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1);
      const d = (a.x + dx * t - x) ** 2 + (a.z + dz * t - z) ** 2;
      if (d < best) { best = d; bk = k + t; }
    }
    this.lk = Math.floor(bk);
    return bk;
  }
  linePos(k) {
    const L = this.line, n = L.length - 1;
    k = clamp(k, 0, n); const i = Math.min(n - 1, Math.floor(k)), t = k - i;
    return { x: L[i].x + (L[i + 1].x - L[i].x) * t, z: L[i].z + (L[i + 1].z - L[i].z) * t };
  }

  get active() { return this.state !== 'none' && this.state !== 'wait'; }
  // ピットロードの中（制限速度の区間。位置は走る線に沿って動かしている）
  get inLane() { return this.state === 'lane' || this.state === 'service' || this.state === 'exit'; }
  rel(s) { const L = this.C.length; return s > L / 2 ? s - L : s; }

  // 給油を頼む（次にピットロードの入口を通るときに入る）
  // job（ライセンス試験のお手本）：{ compound：交換するタイヤ, change：ドライバー交代（チームメイトの周回数） }。作業が終わると onService(job)
  request(liters, job = null) { if (this.P && this.state === 'none') { this.want = liters; this.job = job; this.state = 'wait'; } }

  // ピットロードの中心（コースの中心からの横位置。右が＋）。ピットロードの外はコースの右端寄り
  laneLat(i) {
    const d = this.P.dIn[i];
    return d >= 0 ? this.C.hw[i] + d + this.P.w[i] / 2 : this.C.hw[i] - 1.4;
  }

  lineDir(k) {
    const L = this.line, i = clamp(Math.floor(k), 0, L.length - 2);
    const dx = L[i + 1].x - L[i].x, dz = L[i + 1].z - L[i].z, l = Math.hypot(dx, dz) || 1;
    return [dx / l, dz / l];
  }
  // 線に沿った距離 u ⇔ 点の番号 k
  uAt(k) { const c = this.cum, n = c.length - 1; k = clamp(k, 0, n); const i = Math.min(n - 1, Math.floor(k)); return c[i] + (c[i + 1] - c[i]) * (k - i); }
  kAt(u) {
    const c = this.cum; let lo = 0, hi = c.length - 1;
    if (u <= 0) return 0; if (u >= c[hi]) return hi;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= u) lo = m; else hi = m; }
    return lo + (u - c[lo]) / (c[hi] - c[lo] || 1);
  }
  // コース上の位置 s（スタートラインからの距離）に当たる u
  uOfS(s) { const L = this.line; for (let k = 0; k < L.length - 1; k++) if (L[k + 1].s >= s) return this.uAt(k + (s - L[k].s) / (L[k + 1].s - L[k].s)); return this.cum[this.cum.length - 1]; }

  // 走る線に沿って舵を切る（点は 2m おき）
  steerLine(car, v) {
    const k = this.lineProject(car.x, car.z);
    const look = Math.max(5, 3 + v * 0.35);
    const p = this.linePos(k + look / 2);
    return steerToward(car, p.x, p.z);
  }

  // RaceAI の代わりに運転しているとき true
  update(dt, others = []) {
    if (!this.P || this.state === 'none') return false;
    const car = this.e.car, path = this.path;
    const q = path.project(car.x, car.z, this.hint); this.hint = q.i;
    const rel = this.rel(q.s);
    const v = car.speed;
    if (this.state === 'wait') {
      if (rel > this.a - APPROACH - 80 && rel < this.a - 20) this.state = 'approach'; // 入口の手前 300m から
      else return false;
    }
    if (this.state === 'approach') {
      // 入口の手前 250m からは RaceAI に走らせたまま（コーナーの速度・ライン）、入口に向けて速度だけ落とす。150m 手前からは舵だけ受け持って右へ寄せる
      if (rel < this.a - 400 || rel > this.b) { this.state = 'none'; this.lk = -1; return false; } // 何かで外れた
      if (rel < this.a - 5) {
        const vt = Math.sqrt(V_IN * V_IN + 2 * DECEL * Math.max(0, this.a - 5 - rel));
        this.e.ai.update(dt, others);
        const i = car.input;
        const steer = rel > this.a - APPROACH ? this.steerLine(car, v) : i.steer;
        if (v > vt) car.input = { throttle: 0, brake: Math.max(i.brake, clamp((v - vt) * 0.3, 0, 1)), steer };
        else car.input = { throttle: i.throttle, brake: i.brake, steer };
        return true;
      }
      // ピットロードに入った：ここから合流するまでは走る線の上を動かす（低速で狭い所を確実に通すため）
      const k = this.lineProject(car.x, car.z);
      this.u = this.uAt(k); this.u0 = this.u; this.vr = Math.min(v, V_IN + 2);
      const p = this.linePos(k), t = this.lineDir(k);
      this.off0 = (car.x - p.x) * -t[1] + (car.z - p.z) * t[0]; // 線からの横のずれ（右が＋）。25m かけて線に寄せる
      this.state = 'lane';
    }
    let vt = V_LANE;
    if (this.state === 'lane') {
      vt = Math.min(V_LANE, Math.sqrt(Math.max(0, 2 * 3.0 * (this.uBox - this.u))));
      if (this.u >= this.uBox - 0.05 && this.vr < 1) {
        this.u = this.uBox; this.vr = 0; this.state = 'service'; this.work = pitWorkTime(!!this.job?.compound, this.want, !!this.job?.change);
        if (this.onArrive && this.onArrive()) { car.input = { throttle: 0, brake: 1, steer: 0 }; return false; } // 止まったところで運転を人に渡す（ゼロ → カケル）
      }
    } else if (this.state === 'service') {
      vt = 0; this.vr = 0;
      this.work -= dt;
      if (this.work <= 0) {
        if (car.fuel) car.fuel.liters = Math.min(car.fuel.tank, car.fuel.liters + this.want);
        if (this.job?.compound) { car.rt = new RaceTires(this.job.compound).warm(); } // ライセンス試験：タイヤウォーマーで温めてある
        this.stops++; this.state = 'exit';
        if (this.onService) this.onService({ compound: this.job?.compound || null, liters: this.want, change: this.job?.change || 0 });
      }
    } else if (this.state === 'exit' && this.u >= this.uExit) {
      // 制限速度の区間を出たら、アクセル・ブレーキは RaceAI（この先のコーナーに合わせる）、舵は走る線に沿って合流する
      this.state = 'merge';
    }
    if (this.state === 'merge') {
      const k = this.lineProject(car.x, car.z);
      if (k >= this.line.length - 3 || rel > this.b + 62 || rel < this.a - 50) { this.state = 'none'; this.want = 0; this.lk = -1; return false; } // 合流したら RaceAI に戻す
      this.e.ai.update(dt, others);
      car.input = { throttle: car.input.throttle, brake: car.input.brake, steer: this.steerLine(car, v) };
      return true;
    }
    // 速度：加速 3m/s²、減速 3m/s²（ボックスへは上の止まる速度に沿う）
    const acc = 3;
    if (this.vr < vt) this.vr = Math.min(vt, this.vr + acc * dt);
    else this.vr = this.state === 'lane' ? Math.max(0, Math.min(this.vr, vt)) : Math.max(vt, this.vr - 6 * dt);
    if (this.state === 'lane' && this.uBox - this.u < 0.6) this.vr = Math.max(this.vr, 0.3); // 最後の数十cmで止まりきらないように
    this.u = Math.min(this.uEnd, this.u + this.vr * dt);
    const k = this.kAt(this.u);
    const p = this.linePos(k), t = this.lineDir(k);
    const off = this.off0 * Math.max(0, 1 - (this.u - this.u0) / 25);
    car.place(p.x - t[1] * off, p.z + t[0] * off, Math.atan2(t[0], t[1]), this.vr);
    car.input = { throttle: 0, brake: this.vr < 0.1 ? 1 : 0, steer: 0 };
    this.lk = Math.floor(k);
    return true;
  }
}
