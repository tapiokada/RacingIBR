// SP バトル（首都高）の長さと前後の入れ替わりを AI 同士で測る（第5段階 #13・#14・#36）
//   node tools/sp_battle_test.mjs            … 今の設定（SP の減り方・壁・相手の抜き返し）
//   node tools/sp_battle_test.mjs --old      … 以前の設定（base 0.8・perM 0.07・壁 1倍・抜き返しなし）で比べる
//   node tools/sp_battle_test.mjs --quick    … C1 外回りだけ（短い確認用）
//   node tools/sp_battle_test.mjs --pass     … 抜き返しの確認：プレイヤーの代わりの AI がライバルを抜いた直後（3m 前・入れ替わり 1回）から始める。
//                                              ライバルが抜き返した（入れ替わり 2回以上）割合を見る。--nocraft で抜き返しなしと比べる
//   CIRCUIT=tsukuba_2000,fuji_gp node tools/sp_battle_test.mjs … サーキット走行会のバトル（ライバルは trackdayRivals と同じ選び方）
//   （AI 同士では、後ろの車が同じ車の前の車を抜けない：RaceAI の中級に追い抜きの判断が無いため。人が抜いた場面は --pass で作る）
//   --pass の成功：抜き返しの割合が全体で 15〜40%（目安 20〜35%）で 0% のコースが無い、時間の中央値 45〜90秒・45〜90秒が 55% 以上
// プレイヤーの代わりの AI（同じ車・腕前 ±0.02）が、ライバルの斜め後ろ 8m（パッシングのあとの並走）からバトルを始める。
// 判定は rivalbattle.js の spStep・spCraft（ゲームと同じ）。新環状は本線の終わり（C1 への JCT の 300m 手前）で引き分け。
// 成功の目安：決着したバトルの時間の中央値が 45〜90秒、45〜90秒に入る割合 50% 以上
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';
import { updateDraft } from '../src/physics/draft.js';
import { RaceAI } from '../src/ai.js';
import { HUNT } from '../src/ai_race.js';
import { lanePose, LanePath, SHINKAN, shinkanNet, CircuitGround, circuitCorridor } from '../src/physics/circuit.js';
import { C1_OUTER_RIVALS, C1_INNER_RIVALS, SHINKAN_RIVALS, ALL_RIVALS, isBoss } from '../src/data/rivals.js';
import { spBattleAI, applyCraft, spStep, spCraft, SP_GAP, SP_WALL, SP_CRAFT } from '../src/modes/rivalbattle.js';

if (process.env.HUNT) { const h = JSON.parse(process.env.HUNT); Object.assign(HUNT, h); Object.assign(SP_CRAFT.plan, h.sp || {}); } // 試験用：HUNT='{"margin":0.3,"sp":{"attackT":5}}'
const A = process.argv, OLD = A.includes('--old'), QUICK = A.includes('--quick'), PASS = A.includes('--pass'), CRAFT = !OLD && !A.includes('--nocraft'), OLDAI = OLD || A.includes('--oldai'), PP = +(process.env.PP || 1), FAST = A.includes('--fast'); // --oldai：ライバルを前の AI（RaceAI）に。PP：プレイヤー役の速さの倍率。--fast：プレイヤー役が直線で最高速まで踏む（RaceAI は約 236km/h で止まる）
const TRK = process.env.TRK?.split(',').map(Number); // TRK=0,1：コースを絞る（4 つに分けて同時に走らせる）
if (OLD) { SP_GAP.base = 0.8; SP_GAP.perM = 0.07; SP_WALL.k = 1; }
const PHYS = 1 / 500, FR = 1 / 60, CAP = 240;
const net = shinkanNet(), skCorr = circuitCorridor(net), skGround = new CircuitGround(net);
const c1 = (key) => { const path = getCoursePath(LAYOUTS.find((l) => l.key === key)); return { path, corr: path.corridor, ground: null }; };
const TRACKS = [
  { name: 'C1外回り', ...c1('c1_outer'), rivals: C1_OUTER_RIVALS, s0: [300, 2200] },
  { name: 'C1内回り', ...c1('c1_inner'), rivals: C1_INNER_RIVALS, s0: [300, 2200] },
  ...['CW', 'CCW'].map((m) => ({ name: `新環状${m}`, path: new LanePath(SHINKAN[m], skCorr), corr: skCorr, ground: skGround, rivals: SHINKAN_RIVALS, s0: [400, 6000] })),
];
if (process.env.CIRCUIT) { // 走行会（modes/trackday.js）
  const { trackdayRivals } = await import('../src/data/trackday.js'), { YokoGround } = await import('../src/render/yokohama.js');
  TRACKS.length = 0;
  const st = { defeated: Object.fromEntries(['west', 'east'].flatMap((a) => ALL_RIVALS.filter((r) => r.area === a && !isBoss(r.id)).map((r) => [r.id, 1]))), wins: 20 };
  for (const key of process.env.CIRCUIT.split(',')) { const l = LAYOUTS.find((x) => x.key === key), path = getCoursePath(l), C = path.C; TRACKS.push({ name: key, path, corr: path.corridor, ground: /^yk_/.test(key) ? new YokoGround() : C?.py ? new CircuitGround(C) : null, rivals: trackdayRivals(st, key, 900).slice(0, +(process.env.NR || 4)), s0: [path.length * 0.1, path.length * 0.55] }); }
}
const wrap = (path, d) => { if (path.open) return d; const L = path.length; if (d > L / 2) d -= L; if (d < -L / 2) d += L; return d; };

function battle(T, r, dSkill, s0, side = 1) {
  const { path, corr, ground } = T;
  const mk = () => new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ...(ground ? { ground } : {}) });
  const P = mk(), R = mk();
  const pr = lanePose(path.C, PASS ? s0 - 3 : s0), pp = lanePose(path.C, PASS ? s0 : s0 - 8);
  const latR = (PASS ? 1.9 : 1.6) * side, latP = -latR; // side 1：ライバルは左の車線・プレイヤーは右の車線（横の位置は + が右）。-1：反対
  R.place(pr.x + Math.cos(pr.h) * -latR, pr.z - Math.sin(pr.h) * -latR, pr.h, 80 / 3.6, pr.y);
  P.place(pp.x + Math.cos(pp.h) * -latP, pp.z - Math.sin(pp.h) * -latP, pp.h, 80 / 3.6, pp.y);
  const aO = new RaceAI(R, path, r.skill, { margin: r.margin, level: 'mid' }), aN = OLDAI ? null : spBattleAI(R, path, r, { level: 'mid', heat: process.env.HEAT !== '0' });
  let aR = aN || aO; R.sportShift = !!aR.planned;
  const aP = new RaceAI(P, path, Math.min(0.99, r.skill + dSkill), { margin: 0.8, level: 'mid', craft: false, ...(FAST ? { hwPlan: true, paceK: PP * 0.94 } : { paceK: PP }) });
  const bt = { gap: -8, spP: 100, spR: 100, t: 0 }, C = {};
  if (PASS) { bt.lead = 1; bt.swaps = 1; C.attackT = (aR.spPlan ? SP_CRAFT.plan : SP_CRAFT).attackT; } // 抜いた直後（ゲームと同じく、入れ替わった所から attackT 秒）
  let sP = path.project(P.x, P.z, -1).s, sR = path.project(R.x, R.z, -1).s, hP = -1, hR = -1;
  bt.gap = wrap(path, sP - sR);
  // 抜いた直後：2台とも今の横の位置を走っている（ラインへ戻る途中から始めない。プレイヤーの代わりが始まった瞬間にラインへ横切ってきて、
  // 並んでいるライバルがブレーキで避け、その1秒の遅れだけで同じ車には二度と追いつけなかった＝人の抜き方では起きにくい）
  if (PASS) for (const [a, c] of [[aR, R], [aP, P]]) { const q = path.project(c.x, c.z, -1); a.offTarget = q.lat - path.lineOff[q.i]; if (a.bOff != null) a.bOff = a.offTarget; }
  let acc = 0;
  for (let f = 0; f < CAP / FR; f++) {
    aP.update(FR, [R]); P.aiProf = null; aR.update(FR, [P]); // プレイヤーの計画は相手に見せない
    updateDraft([P, R], FR);
    let impP = 0, impR = 0;
    for (acc += FR; acc >= PHYS; acc -= PHYS) {
      const vP = P.speed, vR = R.speed;
      P.step(PHYS); R.step(PHYS);
      if (resolveWalls(P, corr) > 0) impP = Math.max(impP, vP);
      if (resolveWalls(R, corr) > 0) impR = Math.max(impR, vR);
      if (Math.abs(P.x - R.x) < 8 && Math.abs(P.z - R.z) < 8) { if (collideCars(P, R) > 0.05 && bt.t - (bt.ct ?? -9) > 1) { bt.ct = bt.t; bt.cn = (bt.cn || 0) + 1; } }
    }
    bt.t += FR;
    const qP = path.project(P.x, P.z, hP), qR = path.project(R.x, R.z, hR); hP = qP.i; hR = qR.i;
    bt.gap += wrap(path, qP.s - sP) - wrap(path, qR.s - sR); sP = qP.s; sR = qR.s;
    const st = spStep(bt, FR, impP, impR);
    if (st.swap && bt.swaps === 2) bt.t2 = bt.t; // 抜き返した時刻
    if (CRAFT) { const c = spCraft(C, FR, { gap: bt.gap, latMe: qR.lat, latOpp: qP.lat, hw: path.hw[qR.i], v: R.speed, swap: st.swap > 0 ? -1 : 0, W: R.spec.car.width, path, i: qR.i, plan: !!aR.spPlan }); applyCraft(aR, R, C, c); }
    if (st.end) return { cn: bt.cn || 0, res: st.end, t: bt.t, swaps: bt.swaps || 0, t2: bt.t2 };
    if (path.open && (qP.s > path.length - 300 || qR.s > path.length - 300)) return { res: 'draw', t: bt.t, swaps: bt.swaps || 0 };
  }
  return { res: 'cap', t: CAP, swaps: bt.swaps || 0 };
}

const out = [];
const t0 = Date.now();
for (const T of QUICK ? TRACKS.slice(0, 1) : TRACKS.filter((_, i) => !TRK || TRK.includes(i))) {
  // --pass：抜き返しは、抜かれた所のすぐ先のコーナーの向き（ライバルがイン側の車線にいるか）で大きく変わる。決まった2か所・左の車線だけから始めると、
  // その2か所の先のコーナーでコースごとの割合が決まってしまった（C1 内回り・新環状 CCW が 0%）。
  // そこで1人4戦を、コースの上に散らした位置（黄金比で順にずらす）から、左右の車線を2戦ずつで始める（腕前差も ±0.02 を2戦ずつ）
  const span = T.path.open ? [400, T.path.length - 5000] : [0, T.path.length];
  const runs = PASS ? [[-0.02, 1], [0.02, 1], [0.02, -1], [-0.02, -1]] : [[-0.02, 1], [0.02, 1]];
  T.rivals.forEach((r, j) => runs.forEach(([d, side], m) => {
    const s0 = PASS ? span[0] + (span[1] - span[0]) * ((((j * runs.length + m + 1) * 0.6180339887) % 1)) : T.s0[m];
    const b = battle(T, r, d, s0, side);
    out.push({ ...b, who: r.id, track: T.name });
    console.log(T.name.padEnd(8), r.id.padEnd(13), `腕前差 ${d > 0 ? '+' : ''}${d}`, side > 0 ? '左' : '右', `${s0.toFixed(0).padStart(5)}m`, b.res.padEnd(4), `${b.t.toFixed(1)}s`, `入れ替わり ${b.swaps}`);
  }));
}
const dec = out.filter((b) => b.res === 'win' || b.res === 'lose'), ts = dec.map((b) => b.t).sort((a, b) => a - b);
const med = ts.length ? ts[Math.floor(ts.length / 2)] : NaN, band = dec.filter((b) => b.t >= 45 && b.t <= 90).length / Math.max(1, dec.length);
const sw = out.filter((b) => b.swaps > 0).length / out.length;
console.log(`--- ${OLD ? '以前の設定' : '今の設定'}${PASS ? '（一度抜かせる）' : ''}${CRAFT ? '' : '（抜き返しなし）'}：${out.length}戦（決着 ${dec.length}・引き分け ${out.filter((b) => b.res === 'draw').length}・${CAP}秒で打ち切り ${out.filter((b) => b.res === 'cap').length}）　${((Date.now() - t0) / 1000).toFixed(0)}秒`);
console.log(`時間の中央値 ${med.toFixed(1)}秒　45〜90秒 ${(band * 100).toFixed(0)}%　入れ替わりがあった ${(sw * 100).toFixed(0)}%（平均 ${(out.reduce((a, b) => a + b.swaps, 0) / out.length).toFixed(2)}回）　接触 1戦 ${(out.reduce((a, b) => a + (b.cn || 0), 0) / out.length).toFixed(2)}回　ライバルの勝ち ${(dec.filter((b) => b.res === 'lose').length / Math.max(1, dec.length) * 100).toFixed(0)}%`);
const passed = out.filter((b) => b.swaps >= 1 && PASS), re = passed.filter((b) => b.swaps >= 2).length / Math.max(1, passed.length);
if (PASS) {
  console.log(`一度抜かれた ${passed.length}戦のうち、ライバルが抜き返した ${(re * 100).toFixed(0)}%（目安 20〜35%。15% 未満・40% 超・0% のコースがあれば失敗）`);
  const by = {}; for (const b of passed) { const k = (by[b.track] ||= [0, 0]); k[0]++; if (b.swaps >= 2) k[1]++; }
  console.log('  コースごと：' + Object.entries(by).map(([k, [n, r]]) => `${k} ${r}/${n}`).join('　'));
  const t2 = passed.filter((b) => b.t2 != null).map((b) => b.t2).sort((a, b) => a - b);
  if (t2.length) console.log(`  抜き返した時刻（始めてから）：中央値 ${t2[t2.length >> 1].toFixed(1)}秒・15秒以内 ${t2.filter((x) => x <= 15).length}/${t2.length}`);
  var courseZero = Object.values(by).some(([n, r]) => r === 0);
}
// 判定：ふだんは時間（中央値 45〜90秒・45〜90秒が 50% 以上。最新の AI を入れる前は 60%：同じ車の相手を引き離すのが少し速くなり、71 → 58%）。--pass は抜き返しの割合（全体で 15〜40%、0% のコースがあれば失敗）と時間（中央値 45〜90秒・45〜90秒が 55% 以上）。
// --pass は 152戦（1人4戦）：45〜90秒の割合のばらつき（標準誤差）は約 4 ポイントなので、55% は測った値（63〜66%）から 2 標準誤差ほど下
const pass = OLD || !CRAFT || (PASS ? re >= 0.15 && re <= 0.4 && !courseZero && med >= 45 && med <= 90 && band >= 0.55 : med >= 45 && med <= 90 && band >= 0.5);
console.log(pass ? 'OK' : 'NG');
process.exit(pass ? 0 : 1);
