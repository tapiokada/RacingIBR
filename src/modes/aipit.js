// AI のピットイン（耐久レースの給油・タイヤ交換）と、耐久の AI のピット戦略（EnduStrategy・pitPlan。B9）
// request(liters) されると、ピットロードの入口の手前から RaceAI の代わりに運転する：
//   コースの右端へ寄せて減速 → ピットロード（制限速度 60km/h）→ 自分のピットボックスで停止 → 給油 → 出口からコースへ合流
// 他のピットロードのある所（src/data/pits.js）と同じ、コースの右側のピットロードを使う
import { PIT_LIMIT_KMH, pitWorkTime } from '../data/pits.js';
import { steerToward } from '../ai.js';
import { RaceTires, StreetWear } from '../physics/racetire.js';

const V_LANE = (PIT_LIMIT_KMH - 3) / 3.6;
const V_IN = 45 / 3.6; // 入口を通る速度（分かれる所は曲がっているので低め）
const DECEL = 6; // 入口・ボックスへの減速 [m/s²]
const APPROACH = 220; // 入口の何 m 手前から走る線に沿って右へ寄せるか
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class AIPit {
  // e：DriveSession の車（e.car, e.ai）。boxS：ピットボックスの位置（スタートラインからの距離。負＝手前）
  constructor(path, e, boxS) {
    this.path = path; this.C = path.C; this.P = this.C.pit || null; this.e = e; this.boxS = boxS;
    this.state = 'none'; this.hint = -1; this.want = 0; this.stops = 0; this.tireStops = 0; this.work = 0;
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
  get tires() { return !!(this.job?.compound || this.job?.street); }
  // 順位表の表示：「PIT 給油+タイヤ」など（ピットに向かっている間・ピットロードの中）
  get label() { const w = [this.want > 0 ? '給油' : '', this.tires ? 'タイヤ' : ''].filter(Boolean).join('+'); return w ? `PIT ${w}` : 'PIT'; }
  // ピットロードの中（制限速度の区間。位置は走る線に沿って動かしている）
  get inLane() { return this.state === 'lane' || this.state === 'service' || this.state === 'exit'; }
  rel(s) { const L = this.C.length; return s > L / 2 ? s - L : s; }

  // 給油を頼む（次にピットロードの入口を通るときに入る）
  // job：{ compound：交換するレーシングタイヤ, street：ストリートタイヤを新品に（耐久・ARCADE）, change：ドライバー交代（チームメイトの周回数） }。作業が終わると onService(job)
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
        this.u = this.uBox; this.vr = 0; this.state = 'service'; this.work = pitWorkTime(this.tires, this.want, !!this.job?.change);
        if (this.onArrive && this.onArrive()) { car.input = { throttle: 0, brake: 1, steer: 0 }; return true; } // 止まったところで運転を人に渡す（ゼロ → カケル）
      }
    } else if (this.state === 'service') {
      vt = 0; this.vr = 0;
      this.work -= dt;
      if (this.work <= 0) {
        if (car.fuel) car.fuel.liters = Math.min(car.fuel.tank, car.fuel.liters + this.want);
        if (this.job?.compound) { car.rt = new RaceTires(this.job.compound).warm(); } // ライセンス試験：タイヤウォーマーで温めてある
        else if (this.job?.street) car.sw = new StreetWear(); // ストリートタイヤの新品（温度の計算はしない）
        this.stops++; if (this.tires) this.tireStops++; this.state = 'exit';
        if (this.onService) this.onService({ compound: this.job?.compound || (this.job?.street ? 'street' : null), liters: this.want, change: this.job?.change || 0 });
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

// ---------------- 耐久の AI のピット戦略（B9：#27・#45） ----------------
// コントロールラインを通るたびに決める（ピットロードの入口はコントロールラインの手前なので、ここで頼むと次の周の終わりに入る）。
// ・燃料：残りを走りきれず、次の次の入口までもたない（残り 2周分＋α を切った）なら、次の周に給油（ゴールまでの分＋半周分）
// ・燃費走行：足りない分が少しだけなら、給油せずにアクセルを抑えて走る（saveDrive）。それでも足りなければ上の給油で入る（ガス欠はしない）
// ・タイヤ：減りの見込み（wearAhead。残り 30% を切ると減りが速くなる分も見る）でゴールの残りが限度を切るなら、次の2周で nowAt を切る手前で替える。
//   給油と同時に替えて、新品がゴールまでもつなら一緒に替える（ピットが1回で済む）。残りが少ない（3周以下）なら替えない（その前の周で、ゴールで 18% を割る見込みなら替えておく）
// ・順位で少し変える（控えめ）：上位は安全側（限度が高く、早めに替え、燃費走行で引っ張らない）。下位は賭ける（限度が低い・燃費走行で給油を省く）
// ・作戦（type。車ごとに決まる：stratType）：
//     'std'      … 上のとおり
//     'stretch'  … 引っ張る：見込みでゴールまで 18%（STRETCH_FLOOR）以上残るなら、タイヤを替えずに走りきる（上位の車。グリップが落ちて終盤は遅い）。
//                  もたない見込みなら、普通より遅め（次の2周の見込みが 25% を切る手前）に替える（限度の 18% は切らない）
//     'undercut' … 早めのピット：替えればゴールまでもつようになったら、まだ残っていても早めに新品へ（前の車がピットに入る前に、新品のペースで前へ出る）
//     'save'     … 温存：燃料・タイヤを労わる走り（saveDrive。アクセルとコーナーの速さを抑える）で、ピットを1回省くのを狙う（下位の車）。
//                  労わればピットを省ける（タイヤの見込みが減り SAVE_WEAR 倍で限度の 20% 以上・燃料の不足が SAVE_FUEL 以内）ときだけ労わる。
//                  労わっても省けない（ピットがどうしても要る）と分かったら、普通の作戦に切り替える（giveUp。ガス欠・タイヤの限度割れはしない）
// 戻り値：{ pit, liters, tires, save, giveUp }
export const STRATS = { std: '', stretch: '引っ張り', undercut: '早めのピット', save: '温存' };
export const STRETCH_FLOOR = 0.18, SAVE_FLOOR = 0.2;
// 減りの見込み：いまの残り life から、1周あたり wearLap で laps 周（端数も）走ったあとの残り。残り 30% を切ると、すべりが増えて減りが速くなる
// （30% で 1倍 → 0% で 3倍。鈴鹿で 21% から最後の1周で 1% まで減った車があった：1周あたりの減りだけで見ると、引っ張った車が限度を割っていた）
export function wearAhead(life, wearLap, laps) {
  let l = life;
  for (let r = laps; r > 0 && l > 0; r -= 1) l -= wearLap * Math.min(1, r) * (l > 0.3 ? 1 : 1 + 2 * (0.3 - l) / 0.3);
  return Math.max(0, l);
}
export function pitPlan({ liters, tank, perLap, lapsLeft, life = 1, wearLap = 0, wear = false, pos = 1, n = 8, k = 0, type = 'std' }) {
  const rank = n > 1 ? clamp((pos - 1) / (n - 1), 0, 1) : 0.5; // 0＝トップ、1＝最後尾
  let th = 0.34 - 0.08 * rank + (((k * 3) % 5) - 2) * 0.005; // ゴールの時点で残したいタイヤ（0.26〜0.35）
  let nowAt = 0.3 + 0.06 * (1 - rank); // 次の2周の見込みがこれを切るなら入る
  const tyreOn = wear && wearLap > 0 && lapsLeft > 3;
  if (type === 'stretch' && tyreOn) {
    if (wearAhead(life, wearLap, lapsLeft) >= STRETCH_FLOOR) th = STRETCH_FLOOR; // ゴールまでもつ：替えずに走りきる
    else nowAt = 0.25; // もたない：遅めに替える（見込みで限度の手前）
  }
  const saveMax = type === 'save' ? SAVE_FUEL : 0.03 + 0.07 * rank; // 燃費走行で補う不足の割合の上限（上位 3%・最後尾 10%・温存 SAVE_FUEL）
  const need = lapsLeft * perLap * 1.04, short = need - liters;
  let tyreNeed = false, tyreNow = false, freshOk = false;
  if (tyreOn) {
    tyreNeed = wearAhead(life, wearLap, lapsLeft) < th;
    freshOk = wearAhead(1, wearLap, lapsLeft) >= th; // いま替えればゴールまでもつ
    // 次の2周の見込みが nowAt を切る、または次の周の終わりでは残りが 3周以下（もう替えない）になるのに、ゴールで 18%（STRETCH_FLOOR）を割る見込み（どの作戦でも 18% は割らない）
    tyreNow = tyreNeed && (wearAhead(life, wearLap, 2) < nowAt || (lapsLeft - 1 <= 3 && wearAhead(life, wearLap, lapsLeft) < STRETCH_FLOOR));
    if (type === 'undercut' && tyreNeed && freshOk && life < 0.62) tyreNow = true; // 早めに替える
  }
  const fuelNow = short > 0 && liters < perLap * 2 + 0.8;
  if (type === 'save' && (tyreNeed || short > 0)) {
    // 温存：労わればピットを省けるか（タイヤ：減り SAVE_WEAR 倍の見込みでゴールに 20% 以上・次の2周で 25% 以上。燃料：不足が SAVE_FUEL 以内で、まだ次の次の入口までもつ）
    const tyreOk = !tyreNeed || (wearAhead(life, wearLap * SAVE_WEAR, lapsLeft) >= SAVE_FLOOR && wearAhead(life, wearLap * SAVE_WEAR, 2) >= 0.25);
    const fuelOk = short <= 0 || (!fuelNow && short <= need * SAVE_FUEL);
    if (tyreOk && fuelOk) return { pit: false, liters: 0, tires: false, save: true, giveUp: false };
    // 省けない：普通の作戦で決め直す（ここから先は温存しない）
    return { ...pitPlan({ liters, tank, perLap, lapsLeft, life, wearLap, wear, pos, n, k, type: 'std' }), giveUp: true };
  }
  const save = short > 0 && !fuelNow && short <= need * saveMax && !tyreNeed;
  // 早めのピット：ゴールまでタイヤがもつ（替える必要が無い）と分かったら、普通の作戦に切り替える（表示も。ピット0回のまま「早めのピット」と出さない）
  const ucDone = type === 'undercut' && tyreOn && !tyreNeed;
  if (!fuelNow && !tyreNow) return { pit: false, liters: 0, tires: false, save, giveUp: ucDone };
  const tires = tyreNow || (tyreNeed && freshOk && life < 0.85);
  const add = short > 0 ? clamp(short + perLap * 0.5, 2, Math.max(0, tank - liters)) : 0;
  return { pit: true, liters: Math.round(add * 10) / 10, tires, save: false, giveUp: false };
}
// 作戦を車ごとに決める（ライバルの id から決まった値＝毎回同じ。スタートの順位で向き不向きを変える）
//   前の 3分の1：引っ張り 55%・普通。中団：早めのピット 50%・引っ張り 15%・普通。後ろの 3分の1：温存 60%・早めのピット 25%・普通
export function stratType(id, pos = 1, n = 8) {
  let h = 2166136261;
  for (const ch of String(id)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  const u = (h % 1000) / 1000, rank = n > 1 ? (pos - 1) / (n - 1) : 0.5;
  if (rank < 0.34) return u < 0.55 ? 'stretch' : 'std';
  if (rank < 0.67) return u < 0.5 ? 'undercut' : u < 0.65 ? 'stretch' : 'std';
  return u < 0.6 ? 'save' : u < 0.85 ? 'undercut' : 'std';
}

// 1台ぶんの戦略（1周あたりの燃料・タイヤの減りを測り、pitPlan で決める）。
// e：{ car, pit: AIPit, ai }。onLap({ lapsLeft, pos, n }) をコントロールラインの通過ごと（とスタート前に1回）呼ぶ。
// perLapEst：測る前の1周あたりの燃料の見込み（ARCADE の「X周分」の積み込みでは1周目の前に決める必要がある）
export class EnduStrategy {
  // type：作戦（STRATS。省略時は e.id とスタートの順位 grid（{ pos, n }）から stratType で決める。id の無い車は 'std'）
  constructor(e, k = 0, { perLapEst = null, wear = null, type = null, grid = null } = {}) {
    this.e = e; this.k = k; this.perLap = perLapEst; this.measured = false; this.wearLap = 0; this.save = false;
    this.type = type || (e.id ? stratType(e.id, grid?.pos ?? k + 1, grid?.n ?? 8) : 'std');
    this.wear = wear ?? !!(e.car.rt || e.car.sw);
    this.fuel0 = e.car.fuel?.liters ?? null; this.life0 = this.life(); this.stops0 = e.pit?.stops ?? 0;
  }
  get label() { return STRATS[this.type] || ''; } // 順位表に出す作戦の名前（普通は空）
  life() { const t = this.e.car.rt || this.e.car.sw; return t ? Math.min(...t.life) : 1; }
  // 中断セーブからの再開：測る基準をいまの燃料・タイヤに（1周あたりの燃料は保存した値）
  rebase(perLap = null) { this.fuel0 = this.e.car.fuel?.liters ?? null; this.life0 = this.life(); this.stops0 = this.e.pit?.stops ?? 0; if (perLap) { this.perLap = perLap; this.measured = true; } }
  onLap({ lapsLeft, pos = 1, n = 8, start = false }) {
    const e = this.e, pit = e.pit, f = e.car.fuel || { liters: 1e9, tank: 1e9 }; // 燃料を計算しない車（ARCADE の燃料 OFF）はタイヤだけ
    if (!pit || (!e.car.fuel && !this.wear)) return null;
    const life = this.life();
    if (!start) this.lapsDone = (this.lapsDone || 0) + 1;
    if (!start && this.stops0 === pit.stops) { // ピットに入った周は数えない
      // 燃費走行で走った周は、普通に走ったときの分に直して覚える（燃料 ÷SAVE_FUEL_K・タイヤ ÷SAVE_WEAR。直さないと、温存の見込みが労わる分を2回数えていた）
      const sv = this.save, used = (e.car.fuel ? this.fuel0 - f.liters : 0) / (sv ? SAVE_FUEL_K : 1);
      if (used > 0) { this.perLap = this.measured ? this.perLap * 0.6 + used * 0.4 : used; this.measured = true; }
      const dl = (this.life0 - life) / (sv ? SAVE_WEAR : 1);
      if (dl > 0) this.wearN = (this.wearN || 0) + 1;
      if (dl > 0) this.wearLap = this.wearLap ? this.wearLap * 0.6 + dl * 0.4 : dl;
    }
    this.fuel0 = f.liters; this.life0 = life; this.stops0 = pit.stops;
    if ((e.car.fuel && !this.perLap) || pit.state !== 'none') return null;
    const plan = pitPlan({ liters: f.liters, tank: f.tank, perLap: this.perLap || 0, lapsLeft, life, wearLap: this.wearLap, wear: this.wear && !!(e.car.rt || e.car.sw), pos, n, k: this.k, type: this.type });
    this.save = plan.save;
    if (plan.giveUp && this.type === 'save' && (this.wearN || 0) < 2 && !plan.pit) plan.giveUp = false; // 減りを2周測るまでは決めない（1周目はスタートの分で多めに出る）
    if (plan.giveUp && this.type === 'undercut' && ((this.wearN || 0) < 2 || (this.e.pit?.tireStops || 0) > 0)) plan.giveUp = false; // 減りを2周測ってから。早めに替えたあとは作戦どおり（表示も残す）
    if (plan.giveUp && this.type === 'undercut') { this.gaveUp = { from: this.type, lap: this.lapsDone ?? null }; this.type = 'std'; }
    if (plan.giveUp && this.type === 'save') { this.gaveUp = { from: this.type, lap: this.lapsDone ?? null }; this.type = 'std'; } // 温存でもピットを省けない：普通の作戦へ（表示も普通に）
    if (plan.pit) {
      const rt = e.car.rt;
      pit.request(plan.liters, plan.tires ? (rt ? { compound: rt.compound } : { street: true }) : null);
    }
    return plan;
  }
}

// 燃費走行（温存）：アクセルを抑え（直線の終わりの手前で早めに戻すのに近い）、コーナーの速さも少し落とす（SAVE_PACE。タイヤのすべりが減る）。
// 1台で走らせて測ると（つくば・鈴鹿の5台）：1周 3〜6% 遅く、燃料 ×0.77〜0.84（SAVE_FUEL_K）、タイヤの減り ×0.65〜0.75（SAVE_WEAR は控えめに 0.75。以前は 0.85 と見ていた）。
// SAVE_FUEL：温存の作戦が燃費走行で補えるとみる燃料の不足の割合（燃費走行で減る 16% ほどのうちの 7 割。賭けすぎてもガス欠はしない：fuelNow で入る）
export const SAVE_THROTTLE = 0.8, SAVE_PACE = 0.97, SAVE_WEAR = 0.75, SAVE_FUEL = 0.12, SAVE_FUEL_K = 0.82;
export function saveDrive(e, dt, others) {
  const b = e.ai.boost;
  e.ai.boost = b * SAVE_PACE;
  e.ai.update(dt, others);
  e.ai.boost = b;
  const i = e.car.input;
  if (i.throttle > SAVE_THROTTLE) e.car.input = { ...i, throttle: SAVE_THROTTLE };
  return true;
}
