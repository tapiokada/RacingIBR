// 国際C-C の最終試験（IC-12：20周模擬レース）。決勝はサーキットレース（RaceWeekendMode）の決勝をそのまま使い、
// wk.license でライセンス試験の条件にする：
// ・全車 GR86 レース仕様（レーシングタイヤ ミディアム・燃料満タン。タイヤの摩耗・燃料の消費あり。ピット戦略は自由）
// ・相手は上級 AI（11台。名前は架空）。自分は 10番グリッド
// ・ペナルティ：フライング（シグナル消灯前に 1m 以上動いた）・走路外走行（4輪とも白線の外。3回までは警告、4回目から）・
//   自分から当てた接触（自分が後ろから当たった）。ペナルティが1つでもあれば不合格
// ・中断セーブ：ポーズメニューから。レースの状態（全車の位置・速さ・燃料・タイヤ・周回）を story.licenses.suspend に保存してセーブする
import { LAYOUTS } from '../data/map.js';
import { TEST_BY_ID, carDef, testLayoutKey, licState } from '../data/licenses.js';
import { carsOverlap } from '../physics/vehicle.js';
import { RaceTires } from '../physics/racetire.js';
import { ENDURANCE } from '../data/races.js';
import { PIT_WALL_MIN } from '../data/pits.js';

// 相手（架空の名前。skill：上級 AI の腕。前のグリッドほど速い）
export const LICENSE_FIELD = [
  { id: 'lic_01', name: '久遠 迅', skill: 0.965, color: 0xd8262c },
  { id: 'lic_02', name: '早瀬 理央', skill: 0.96, color: 0x2457c5 },
  { id: 'lic_03', name: 'M. ホフマン', skill: 0.955, color: 0xf2f2f2 },
  { id: 'lic_04', name: '鳴海 創', skill: 0.95, color: 0x1f9e5a },
  { id: 'lic_05', name: '宮代 葵', skill: 0.945, color: 0xf2a91f },
  { id: 'lic_06', name: 'L. ベルナール', skill: 0.94, color: 0x6a3fd0 },
  { id: 'lic_07', name: '真柴 恭平', skill: 0.935, color: 0x20a0a8 },
  { id: 'lic_08', name: '桐谷 夏帆', skill: 0.93, color: 0xc8304a },
  { id: 'lic_09', name: '芹沢 大河', skill: 0.925, color: 0x8c8c8c },
  { id: 'lic_10', name: '日向 蓮', skill: 0.92, color: 0x3d3d3d },
  { id: 'lic_11', name: 'P. コヴァチ', skill: 0.915, color: 0x9bd12a },
];
export const FIELD_BY_ID = Object.fromEntries(LICENSE_FIELD.map((f) => [f.id, f]));
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
export const fieldColor = (id) => hex(FIELD_BY_ID[id]?.color ?? 0x4aa3ff);

// 試験の週末（決勝だけ）
export function makeLicenseWk(test, { returnPos, townMode }) {
  const layout = LAYOUTS.find((l) => l.key === testLayoutKey(test));
  const ids = LICENSE_FIELD.map((f) => f.id).slice(0, test.field - 1);
  const grid = [...ids]; grid.splice(test.grid - 1, 0, 'player');
  const def = carDef(test.car);
  // E-10：時間制の耐久（RaceWeekendMode の耐久レースをそのまま使う。ピットストップの義務は test.minStops）
  const endurance = test.endurance ? ENDURANCE.find((x) => x.min === test.endurance) : null;
  return {
    layout, cls: 'license', entrants: ids, grid, laps: endurance ? null : test.laps, endurance, money: null, returnPos, townMode, done: { practice: true, qualify: true },
    license: { testId: test.id, mine: { carId: def.carId, equipped: { ...def.equipped }, setup: null, color: 0xff3030, fuel: test.raceFuel ?? 50, tireLife: {} }, name: def.name },
  };
}

// ピットロードの上か（右側・ピットロードの外側の端まで）
export function inPitLane(path, i, lat) {
  const P = path.C.pit;
  if (!P || lat <= 0 || P.dIn[i] < 0) return false;
  const d = P.dIn[i], hw = path.hw[i];
  // ピットウォールのある所は、壁の向こう（ピットロード）だけ。コースと壁の間の帯は走路外のまま
  return lat <= hw + d + P.w[i] + 1 && (d < PIT_WALL_MIN || lat >= hw + d - 1);
}

// 4輪とも白線の外か（ピットロードは除く）
export function offTrack(m, e) {
  const car = e.car, path = m.path, tr = m.trk.get(e).tr;
  const i = tr.hint, lat = tr.lat ?? 0, W = car.spec.car.width;
  const inPit = (e === m.P && m.pitStop && m.pitStop.state !== 'none') || (i >= 0 && inPitLane(path, i, lat));
  return !inPit && i >= 0 && Math.abs(lat) > path.hw[i] + W / 2 - 0.1;
}

// 本編のレースの規則（A5。設定の「レース規則」）：警告の回数・ペナルティの秒数
export const RACE_RULES = {
  std: { name: '標準', warnMax: 3, off: 5, hit: 5, heavy: 10, yellow: 5 },
  strict: { name: '厳格', warnMax: 1, off: 5, hit: 10, heavy: 15, yellow: 10 },
};

// ペナルティの判定（自分の車だけ）
// mode 'dq'（ライセンス試験）：1つでもあれば失格。mode 'time'（本編のレース）：タイムに加算（失格にはしない）
export class RacePenalty {
  constructor(m, opts = {}) {
    this.m = m; this.list = []; this.warn = 0; this.offNow = false; this.hitT = 0; this.start0 = null;
    this.mode = opts.mode || 'dq'; this.rules = opts.rules || null; this.time = 0;
    this.warnMax = this.rules ? this.rules.warnMax : 3;
    this.gaps = new Map(); this.yellowNow = false;
  }
  add(reason, sec = 0) {
    this.list.push(reason);
    if (this.mode === 'time') { this.time += sec; this.m.hud.flash(`+${sec}s PENALTY`, 2.2, reason); }
    else this.m.hud.flash('PENALTY', 2.2, reason);
    this.m.game.audio.beep(260, 0.5, 0.3);
  }
  // grid：スタート前（シグナル点灯中）
  update(dt, grid) {
    const m = this.m, car = m.P.car, R = this.rules;
    const tr = m.trk.get(m.P).tr;
    if (this.mode === 'time' && (grid || m.stint || m.state !== 'race')) return; // 本編：スタート前・ゼロの走行中・ゴール後は見ない
    if (grid) {
      if (this.start0 == null) this.start0 = { x: car.x, z: car.z };
      if (!this.jumped && Math.hypot(car.x - this.start0.x, car.z - this.start0.z) > 1) { this.jumped = true; this.add('フライング（シグナル消灯前にスタート）'); }
      return;
    }
    // 走路外走行：4輪とも白線の外。ピットロード（入口の分かれる所から出口の合流する所まで。右側）は除く
    // 以前はピット作業の状態（PitStop.state）で見ていたので、出口の白線の手前（富士の 470〜520m など）で PIT LANE の表示が消えた所が走路外になった
    const off = offTrack(m, m.P);
    if (off && !this.offNow) {
      this.warn++;
      if (this.warn > this.warnMax) this.add(`走路外走行（${this.warn}回目）`, R?.off || 0);
      else m.hud.flash('TRACK LIMITS', 1.6, `警告 ${this.warn}/${this.warnMax}（${this.warnMax + 1}回目からペナルティ${R ? ` +${R.off}秒` : ''}）`);
    }
    this.offNow = off;
    // 自分から当てた接触：相手が前（走行距離が 1m 以上先）のときに重なった。本編では速さの差が大きい（4m/s 超）と重い接触
    this.hitT = Math.max(0, this.hitT - dt);
    if (this.hitT === 0) {
      for (const e of m.cars) {
        if (e === m.P || Math.abs(e.car.x - car.x) > 8 || Math.abs(e.car.z - car.z) > 8 || !carsOverlap(car, e.car, 0.02)) continue;
        const d = m.trk.get(e).tr.dist - tr.dist;
        this.hitT = 2;
        if (d > 1) {
          const wv = (c) => { const f0 = Math.sin(c.h), f1 = Math.cos(c.h); return [c.vu * f0 - c.vv * f1, c.vu * f1 + c.vv * f0]; };
          const a = wv(car), b = wv(e.car), dv = Math.hypot(a[0] - b[0], a[1] - b[1]);
          const heavy = R && dv > 4;
          this.add(`${heavy ? '重い接触' : '接触'}（${m.nameOf(e.id)}に後ろから当てた）`, R ? (heavy ? R.heavy : R.hit) : 0);
          break;
        }
      }
    }
    if (this.mode === 'time') this.yellow(dt);
  }
  // 黄旗（本編）：止まった車（コース上で 2.5m/s 未満）の手前 200m〜先 20m は追い越し禁止。止まった車そのものを抜くのは構わない
  yellow() {
    const m = this.m, L = m.path.length, me = m.trk.get(m.P).tr.dist;
    if (m.raceT < 8) return;
    const stopped = m.cars.filter((e) => e !== m.P && e.car.speed < 2.5 && !e.pit?.active && !m.trk.get(e).finish);
    const inZone = stopped.some((e) => { const d = (((m.trk.get(e).tr.dist - me) % L) + L) % L; return d < 200 || d > L - 20; });
    if (inZone && !this.yellowNow) m.hud.flash('', 1.4, '黄旗：この先に止まっている車（追い越し禁止）');
    this.yellowNow = inZone;
    for (const e of m.cars) {
      if (e === m.P) continue;
      const g = m.trk.get(e).tr.dist - me, was = this.gaps.get(e);
      this.gaps.set(e, g);
      if (inZone && was != null && was > 0 && g <= 0 && !stopped.includes(e)) this.add(`黄旗区間での追い越し（${m.nameOf(e.id)}）`, this.rules.yellow);
    }
  }
}

// ---------- 中断セーブ ----------
const carState = (c) => ({ x: c.x, z: c.z, h: c.h, vu: c.vu, vv: c.vv, w: c.w, gear: c.gear, fuel: c.fuel ? c.fuel.liters : null, rt: c.rt ? { compound: c.rt.compound, life: [...c.rt.life], T: [...c.rt.T] } : null });
const TR_KEYS = ['dist', 'prevS', 'lapStart', 'lap', 'sector', 'sectorStart', 'laps', 'sectors', 'curSectors', 'started'];
export function suspendRace(m) {
  const st = m.game.story, L = licState(st);
  L.suspend = {
    testId: m.wk.license.testId, raceT: m.raceT, grid: m.wk.grid, equipped: m.mine.equipped, tireLife: m.mine.tireLife,
    pen: { list: m.pen.list, warn: m.pen.warn, jumped: !!m.pen.jumped }, myStops: m.myStops || 0, flag: !!m.flag,
    cars: m.cars.map((e) => { const o = m.trk.get(e); return { id: e.id, car: carState(e.car), tr: Object.fromEntries(TR_KEYS.map((k) => [k, o.tr[k]])), laps: o.laps, finish: o.finish, stops: e.pit ? e.pit.stops : 0, fuel0: o.fuel0 ?? null, stops0: o.stops0 ?? null, perLap: o.perLap ?? null }; }),
  };
}
export function hasSuspend(st, testId) { return licState(st).suspend?.testId === testId; }
export function clearSuspend(st) { delete licState(st).suspend; }
// 再開：enterRace のあとに呼ぶ（車を置き直し、周回・燃料・タイヤを戻す）
export function restoreRace(m, S) {
  m.raceT = S.raceT;
  m.pen.list = [...S.pen.list]; m.pen.warn = S.pen.warn; m.pen.jumped = S.pen.jumped;
  m.myStops = S.myStops || 0; m.flag = !!S.flag;
  for (const c of S.cars) {
    const e = m.cars.find((x) => x.id === c.id);
    if (!e) continue;
    const car = e.car, s = c.car;
    car.place(s.x, s.z, s.h, 0);
    car.vu = s.vu; car.vv = s.vv; car.w = s.w; car.gear = s.gear; car.om.fill(car.vu / car.spec.tireRadius);
    if (car.fuel && s.fuel != null) car.fuel.liters = s.fuel;
    if (s.rt) { car.rt = new RaceTires(s.rt.compound, e === m.P ? (m.mine.tireLife[`tire_race_${s.rt.compound[0]}`] = [...s.rt.life]) : [...s.rt.life]); car.rt.T = [...s.rt.T]; car.rt.update(); }
    const o = m.trk.get(e);
    Object.assign(o.tr, c.tr, { hint: -1 }); o.tr.prevS = null;
    o.laps = c.laps; o.finish = c.finish;
    if (e.pit) e.pit.stops = c.stops || 0;
    if (c.perLap != null) { o.fuel0 = c.fuel0; o.stops0 = c.stops0; o.perLap = c.perLap; }
  }
}
export const licenseTest = (wk) => TEST_BY_ID[wk.license.testId];
