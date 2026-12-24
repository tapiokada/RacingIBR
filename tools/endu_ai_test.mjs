// 耐久レース（第五部より前・ストリートタイヤ）の AI のピット戦略を、時間を縮めた1時間耐久で確かめる（B9：#27・#45）
// ・ライバル8台（本編と同じ pickEntrants の顔ぶれ・グリッドは基準ラップ順）を本編と同じ RaceAI・AIPit・EnduStrategy で走らせる
// ・COMPRESS=K：燃料の減り（fuelRate）とタイヤの減り（tireWearK）を K 倍にして、レースの時間を 60/K 分にする
//   （1周あたりの減りが K 倍なので、タンク・タイヤ1セットで走れる周回は 1時間耐久の 1/K。ピットの判断は周回で数えるので同じ形になる。
//    ピットの作業時間・ピットロードの時間は縮めないので、ピットで失う時間の割合は本物より大きい）
// ・合格：タイヤを替えた車が 70% 以上（作戦どおり替えずに走りきった引っ張り・温存の車は除く）、引っ張りの車がゴール・ピットで 18% を切らない、温存のままピットに入った車が無い、ガス欠 0台、全車がチェッカーを受ける、作戦の違いが出る（ピット・タイヤ交換の回数が 2通り以上か、最初のピットの周が 2周以上ばらつく）
// usage: node tools/endu_ai_test.mjs   （KEY=suzuka_gp CLS=C COMPRESS=4 MIN=60 SEED=1 VERBOSE=1。COMPRESS の既定は縮めたレースが約11周になる倍率）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';
import { updateDraft } from '../src/physics/draft.js';
import { StreetWear } from '../src/physics/racetire.js';
import { RaceAI as RaceAI0 } from '../src/ai.js';
import { RacePlanAI } from '../src/ai_race.js';
const RaceAI = process.env.AI === 'old' ? RaceAI0 : RacePlanAI; // 本編のレースと同じ AI（AI=old：元の AI）
import { CARS } from '../src/data/cars.js';
import { RIVAL_BY_ID } from '../src/data/rivals.js';
import { pickEntrants, refLap } from '../src/data/races.js';
import { LapTracker } from '../src/modes/common.js';
import { AIPit, EnduStrategy, saveDrive, STRATS, STRETCH_FLOOR, SAVE_FLOOR } from '../src/modes/aipit.js';

const KEY = process.env.KEY || 'tsukuba_2000', CLS = process.env.CLS || 'C', MIN = +(process.env.MIN || 60);
const SEED = +(process.env.SEED || 1), VERBOSE = !!process.env.VERBOSE;
const L = LAYOUTS.find((l) => l.key === KEY), path = getCoursePath(L), ground = new CircuitGround(CIRCUITS[L.course.circuit]);
const AI_BOX = [0.12, 0.24, 0.36, 0.46, 0.66, 0.78, 0.9, 0.55]; // raceweekend.js と同じ（8台目はプレイヤーの位置）
const ids = [...new Set([...pickEntrants(CLS, 5, SEED), ...pickEntrants(CLS, 5, SEED + 1)])].slice(0, 8);
ids.sort((a, b) => (refLap(KEY, a) ?? 999) - (refLap(KEY, b) ?? 999));
// 縮める倍率の既定：縮めたレースが 11周くらいになるように（1〜4倍。つくば 4倍・鈴鹿 2倍。1周の減りが大きすぎると判断が粗くなる）
const refMed = ids.map((id) => refLap(KEY, id) ?? path.length / 40).sort((a, b) => a - b)[ids.length >> 1];
const K = +(process.env.COMPRESS || Math.max(1, Math.min(4, Math.round((MIN * 60) / refMed / 11))));
const dur = (MIN * 60) / K;
const lat = Math.min(2.8, path.hw[0] - 1.6), P = path.C.pit;
const cars = ids.map((id, k) => {
  const r = RIVAL_BY_ID[id], tank = CARS[r.car].tank || 50;
  const car = new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ground, fuel: { liters: tank, tank } });
  car.fuelRate = K; car.tireWearK = K; car.sw = new StreetWear();
  const s = -10 - k * 8, p = path.posAt(s, (k % 2 ? 1 : -1) * lat);
  car.place(p.x, p.z, p.h, 0);
  const e = { id, k, car, ai: new RaceAI(car, path, r.skill, { margin: r.margin, rid: r.id, hazard: true, racecraft: true }), tr: new LapTracker(path, s), laps: [], fin: null, dry: 0, saveT: 0, log: [] };
  e.pit = new AIPit(path, e, P.boxes[0] + (P.boxes[1] - P.boxes[0]) * AI_BOX[k]);
  e.strat = new EnduStrategy(e, k, { grid: { pos: k + 1, n: ids.length } }); // 作戦（引っ張り・早めのピット・温存・普通）は id とグリッドで決まる
  e.pit.onService = (job) => (e.firstPit ??= e.tr.lap, e.log.push(`L${e.tr.lap}:${job.liters > 0 ? `給油${job.liters.toFixed(1)}L` : ''}${job.compound ? '+タイヤ' : ''}(残${(Math.min(...e.lifeAtPit) * 100).toFixed(0)}%)`));
  return e;
});
cars.forEach((c) => c.tr.start(0));
const order = () => [...cars].sort((a, b) => (b.fin != null ? b.finLaps : b.tr.lap) - (a.fin != null ? a.finLaps : a.tr.lap) || (a.fin != null && b.fin != null ? a.fin - b.fin : b.tr.dist - a.tr.dist));
const FRAME = 1 / 60, PHYS = 1 / 500;
let t = 0, acc = 0, flag = false;
const t0 = Date.now();
while (t < dur + 600 && cars.some((c) => c.fin == null)) {
  for (const c of cars) {
    const others = cars.filter((x) => x !== c).map((x) => x.car);
    if (c.pit.state === 'service' && !c.lifeAtPit) c.lifeAtPit = [...c.car.sw.life];
    if (c.pit.state === 'none') c.lifeAtPit = null;
    if (!c.pit.update(FRAME, others)) { if (c.strat.save && c.fin == null) { saveDrive(c, FRAME, others); c.saveT += FRAME; } else c.ai.update(FRAME, others); }
  }
  updateDraft(cars.map((c) => c.car), FRAME);
  acc += FRAME;
  while (acc >= PHYS) {
    acc -= PHYS;
    for (const c of cars) { c.car.step(PHYS); resolveWalls(c.car, path.corridor); }
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) { const a = cars[i].car, b = cars[j].car; if (Math.abs(a.x - b.x) < 8 && Math.abs(a.z - b.z) < 8) collideCars(a, b); }
  }
  t += FRAME;
  for (const c of cars) {
    if (c.fin == null && c.car.fuel.liters <= 0) c.dry += FRAME;
    const ev = c.tr.update(c.car, t);
    if (!ev || ev.type !== 'lap' || c.fin != null) continue;
    c.laps.push(ev.time);
    if (!flag && t >= dur && order()[0] === c) flag = true;
    if (flag) { c.fin = t; c.finLaps = c.tr.lap; c.ai.boost = 0.75; c.endLife = Math.min(...c.car.sw.life); continue; }
    const lt = Math.min(...c.laps.slice(-3));
    c.strat.onLap({ lapsLeft: Math.max(0, dur - t) / Math.max(20, lt) + 1, pos: order().indexOf(c) + 1, n: cars.length });
  }
}
const wall = (Date.now() - t0) / 1000;
const res = order();
const changed = cars.filter((c) => c.pit.tireStops > 0).length, dry = cars.filter((c) => c.dry > 0.5).length, unfinished = cars.filter((c) => c.fin == null).length;
console.log(`${KEY} クラス${CLS} ${MIN}分耐久（${K}倍に縮めて ${(dur / 60).toFixed(1)}分）  計算 ${wall.toFixed(0)}秒`);
res.forEach((c, i) => {
  const r = RIVAL_BY_ID[c.id];
  const sl = c.strat.gaveUp ? `${STRATS[c.strat.gaveUp.from]}→普通L${c.strat.gaveUp.lap}` : STRATS[c.strat.type] || '普通';
  console.log(`${i + 1}. ${r.name.padEnd(8)} ${r.car.padEnd(9)} [${sl.padEnd(6, '　')}] ${String(c.finLaps ?? c.tr.lap).padStart(3)}周  ピット${c.pit.stops}回（タイヤ${c.pit.tireStops}）  ゴールのタイヤ ${c.endLife != null ? (c.endLife * 100).toFixed(0) : '--'}%  燃料 ${c.car.fuel.liters.toFixed(1)}L  燃費走行 ${(c.saveT / Math.max(1, c.fin ?? t) * 100).toFixed(0)}%  ${c.dry > 0.5 ? `ガス欠 ${c.dry.toFixed(1)}s ` : ''}${c.log.join(' ')}`);
  if (VERBOSE) console.log('   ', c.laps.map((x) => x.toFixed(1)).join(' '));
});
// 作戦の違いが実際に出ているか：ピットの回数・タイヤ交換の回数・燃費走行の割合の分布
const hist = (f) => { const m = {}; for (const c of cars) { const v = f(c); m[v] = (m[v] || 0) + 1; } return Object.entries(m).sort().map(([k, v]) => `${k}:${v}台`).join(' '); };
const saveP = (c) => c.saveT / Math.max(1, c.fin ?? t);
console.log(`作戦 ${hist((c) => STRATS[c.strat.type] || '普通')}`);
console.log(`ピットの回数 ${hist((c) => c.pit.stops)}　タイヤ交換 ${hist((c) => c.pit.tireStops)}　燃費走行 ${cars.map((c) => `${(saveP(c) * 100).toFixed(0)}%`).join(' ')}　最初のピットの周 ${cars.map((c) => c.firstPit ?? '-').join(' ')}`);
// 作戦の違い：ピット・タイヤ交換の回数が 2通り以上か、最初のピットの周が 2周以上ばらつく（全車1回ずつでも、引っ張り・早めのピットで時期が分かれる）。
// 燃費走行は、温存で省けるときだけするので、必ず出るとは限らない（省けない温存の車は普通に切り替える。以前は「燃費走行が 5% を超える車がいる」も条件にしていた）
const fp = cars.map((c) => c.firstPit).filter((x) => x != null);
const variety = new Set(cars.map((c) => `${c.pit.stops}/${c.pit.tireStops}`)).size >= 2 || (fp.length > 1 && Math.max(...fp) - Math.min(...fp) >= 2);
// タイヤ交換の割合：作戦どおりに替えずに走りきった車（引っ張り：ゴールで 18% 以上・温存：20% 以上）は数えない（以前の合格は全体の 40% 以上。最初の目標は 80%）
const type0 = (c) => c.strat.gaveUp?.from || c.strat.type;
const planned0 = (c) => c.pit.tireStops === 0 && ((type0(c) === 'stretch' && c.endLife >= STRETCH_FLOOR) || (c.strat.type === 'save' && c.endLife >= SAVE_FLOOR));
const elig = cars.filter((c) => !planned0(c)), chg = elig.filter((c) => c.pit.tireStops > 0).length;
// 作戦どおりか：引っ張りの車はゴールでもピットでも 18% を切らない。最後まで温存の車はピットに入っていない（入るなら普通へ切り替えている）
const lifePit = (c) => Math.min(...c.log.map((x) => +(/残(\d+)%/.exec(x)?.[1] ?? 100)));
const stretchBad = cars.filter((c) => type0(c) === 'stretch' && (c.endLife < STRETCH_FLOOR || lifePit(c) < STRETCH_FLOOR * 100));
const saveBad = cars.filter((c) => c.strat.type === 'save' && c.pit.stops > 0);
const ok = chg / Math.max(1, elig.length) >= 0.7 && dry === 0 && unfinished === 0 && variety && !stretchBad.length && !saveBad.length;
console.log(`STAT tireChanged=${changed}/${cars.length}（作戦どおり替えずに走りきった ${cars.length - elig.length}台を除くと ${chg}/${elig.length}＝${Math.round((chg / Math.max(1, elig.length)) * 100)}%。合格 70% 以上） dry=${dry} unfinished=${unfinished} variety=${variety} 引っ張りの限度割れ=${stretchBad.length} 温存のままピット=${saveBad.length} → ${ok ? 'OK' : 'NG'}`);
process.exit(ok ? 0 : 1);
