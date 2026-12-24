import { Attempts } from './attempts.mjs';
// AI の追い抜きと障害物の回避の測定・合格判定（第6段階 A0〜A4・B1〜B6）
// usage: node tools/overtake_test.mjs            （全部：約 3〜5 分）
//        FAST=1 node tools/overtake_test.mjs     （npm test 用の速い組：止まった車・遅い車・10% 遅い車・10% 遅いプレイヤー役・パワーで勝つ車が実際に抜く）
//        ONLY=a|b|c|d|e|p（p：プレイヤー役＝計画の見えない車が相手の場面。PSC=場面 PSEEDS= PLAPS= で絞る、a：止まった車、d：遅い車、b：10% 遅い車、c：同じ車・腕前の差、e：諸元の差（パワー・軽さ・グリップ）と仕掛け方） LVLS=mid,pro  HAZ=0（hazard を切る：レース以外のモード）
//        KEY=tsukuba_2000 CAR=86-GR AIDT=60（AI の更新：1/60 秒＝ゲームと同じ。物理は 1/500 秒） SEEDS=4 VERBOSE=1
import { RacePlanAI } from '../src/ai_race.js';
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec, stockEquip, refreshSpecStats } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';
import { updateDraft } from '../src/physics/draft.js';
import { RaceAI as RaceAI0, setAiLevel, carAdvantage } from '../src/ai.js';
// 既定はゲームのサーキットレースと同じ AI（RacePlanAI）。AI=old：元の AI（RaceAI。街・峠・ニュル・ライセンス試験で使う）
const RaceAI = process.env.AI === 'old' ? RaceAI0 : RacePlanAI;

const E = process.env;
let seed = 7;
Math.random = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const dt = 1 / 500, AIN = Math.max(1, Math.round(500 / +(E.AIDT || 60))); // AI は AIN 回の物理に1回（ゲームは 1/60 秒ごと）
const FAST = !!E.FAST, VERBOSE = !!E.VERBOSE;
const KEY = E.KEY || 'tsukuba_2000', CAR = E.CAR || '86-GR';
const L = LAYOUTS.find((l) => l.key === KEY), path = getCoursePath(L), ground = new CircuitGround(CIRCUITS[L.course.circuit]);
// mod：諸元を変えた車（e：何で勝っているかの試験）。power：エンジンのトルク 1.25 倍、light：車重 0.85 倍、grip：タイヤの摩擦 1.06 倍
const MODS = {
  power: (s) => { const f = s.fullTorque; s.fullTorque = (r, b) => f(r, b) * 1.25; refreshSpecStats(s); },
  light: (s) => { s.mass *= 0.85; refreshSpecStats(s); },
  grip: (s) => { s.mu *= 1.06; refreshSpecStats(s); },
};
const mk = (mod) => { const sp = buildSpec(CAR, stockEquip(CAR)); if (mod) MODS[mod](sp); return new Vehicle(sp, { auto: true, ground }); };
const wrap = (d) => { const Lg = path.length; if (d > Lg / 2) d -= Lg; if (d < -Lg / 2) d += Lg; return d; };
// 直線（曲率の小さい区間の最長）の真ん中と、ヘアピン（曲率が最大の点）
let best = [0, 0], cur = 0, st = 0;
for (let k = 0; k < path.n * 2; k++) { const i = k % path.n; if (Math.abs(path.curv[i]) < 0.003) { if (!cur) st = k; cur += path.lseg[i]; if (cur > best[0]) best = [cur, st]; } else cur = 0; }
const sStr = path.s[(best[1] + Math.floor(best[0] / 2 / 2)) % path.n];
let iC = 0; for (let i = 0; i < path.n; i++) if (Math.abs(path.curv[i]) > Math.abs(path.curv[iC])) iC = i;
const sCor = path.s[iC];
const HAZ = E.HAZ !== '0';
const mkAI = (car, o) => { const ai = new RaceAI(car, path, o.skill ?? 0.92, { margin: 0.8, hazard: HAZ, mistakes: false, ...o }); ai.dbg = E.TRB === '2'; return ai; }; // TRB=2：候補ごとの損も出す
const place = (car, s, lat = 0, v = 0, LP = path) => { const i0 = path.project(path.posAt(s).x, path.posAt(s).z).i; const p = path.posAt(s, LP.lineOff[i0] + lat); car.place(p.x, p.z, p.h, v); };

// 単独走：走った距離（1m ごと）→ 速さ
function solo(s0, v0, T, lvl) {
  const car = mk(); place(car, s0, 0, v0);
  const ai = mkAI(car, { level: lvl }); const prof = new Map(); let d = 0, prev = s0, t = 0, k = 0;
  while (t < T) { if (k++ % AIN === 0) ai.update(dt * AIN, []); car.step(dt); resolveWalls(car, path.corridor); t += dt; const pr = path.project(car.x, car.z, ai.hint); d += wrap(pr.s - prev); prev = pr.s; prof.set(Math.round(d), car.speed); }
  return prof;
}

// プレイヤー役（p・q）：RaceAI で走らせ、ほかの AI から見える計画（aiProf・aiPace・aiMrg・aiOffK）を隠した車。ゲームのプレイヤーと同じに見える
// paceK：目標速度の倍率、vary：コーナーごとの速さのばらつき（150m ごとに 1〜1−vary 倍、なめらかにつなぐ）、craft：追い抜きの駆け引き（後ろから来る役だけ）
function mkPlayer(car, lvl, { paceK = 1, skill = 0.92, vary = 0, craft = false, sd = 1, mist = null } = {}) {
  const this_ = { on: 0, v0: 0 };
  const ai = new RaceAI0(car, path, skill, { margin: 0.8, mistakes: false, level: lvl, paceK, craft });
  if (vary) { const m = Math.round(path.length / 150), r = Array.from({ length: m }, (_, i) => { const x = Math.sin((i + 1) * 12.9898 + sd * 78.233) * 43758.5453; return 1 - vary * (x - Math.floor(x)); }); const P = ai.profile; for (let i = 0; i < path.n; i++) { const u = path.s[i] / path.length * m, a = Math.floor(u) % m, f = u - Math.floor(u); P[i] *= r[a] * (1 - f) + r[(a + 1) % m] * f; } }
  const hide = () => { delete car.aiProf; delete car.aiPace; delete car.aiMrg; delete car.aiOffK; };
  hide();
  return { ai, update: (d, o) => { ai.update(d, o); hide();
    if (mist && this_.on > 0) { this_.on -= d; const vT = this_.v0 * mist.k; car.input.throttle = car.speed < vT ? 0.4 : 0; car.input.brake = car.speed > vT + 1 ? Math.min(0.7, (car.speed - vT) * 0.15) : 0; } },
    fire() { this_.on = mist.T; this_.v0 = car.speed; }, get hint() { return ai.hint; } };
}
// (p) 前のプレイヤー役を AI が追う。(q) プレイヤー役が後ろ・横にいる（behind：速いプレイヤーが後ろから、side：横に並んだまま holdLat の位置を保つ）
// 返り値：初めて前に出た周・入れ替わり・接触・AI が壁に当たった回数・behind は AI がプレイヤーの前にいて並ばれていない間に横へ 0.7m 以上ずれていた割合（yield）
function player(kind, lvl, laps, sd, po = {}) {
  seed = 21 + sd * 97;
  const A = mk(po.mod), P = mk(), off = sd * 37, s0 = sStr - 200 + off, g0 = kind === 'lead' ? 14 + (sd % 3) * 5 : kind === 'behind' ? -14 - (sd % 3) * 4 : 0;
  // 置く位置は、それぞれの AI の線（上級は線が違う）の上。side は AI の線から道の内側へ 3m
  const aiA = mkAI(A, { level: lvl, skill: 0.92, racecraft: true, mistakes: false }), aiP = mkPlayer(P, lvl, { ...po, sd: sd + 1 });
  if (aiA.rc) { aiA.rc.react = 0; aiA.rc.rate = 0; aiA.rc.sigma = 0; aiA.rc.pace = aiA.rc.form = 1; }
  place(A, s0, 0, 30, aiA.path);
  const lo = aiA.path.lineOff[path.project(path.posAt(s0, 0).x, path.posAt(s0, 0).z).i], hold = lo + (lo > 0 ? -3 : 3);
  if (kind === 'side') { const p = path.posAt(s0, hold); P.place(p.x, p.z, p.h, 30); aiP.ai.holdLat = hold; } else place(P, s0 + g0, 0, 30, aiP.ai.path);
  let t = 0, k = 0, dA = 0, dP = g0, pA = s0, pP = s0 + g0, hits = 0, cT = -9, first = null, passes = 0, last = Math.sign(g0) || 0, wall = 0, wT = -9, yN = 0, yD = 0, near = 0, mF = null; const AT = new Attempts(`p${sd}`);
  while (dA < laps * path.length && t < laps * 130) {
    if (k++ % AIN === 0) { aiA.update(dt * AIN, [P]); aiP.update(dt * AIN, [A]); updateDraft([A, P], dt * AIN); }
    A.step(dt); P.step(dt); if (resolveWalls(A, path.corridor) > 0 && t - wT > 2) { wall++; wT = t; } resolveWalls(P, path.corridor);
    if (collideCars(A, P) > 0.05 && t - cT > 1) { hits++; cT = t; AT.hit(t, 'A', 'P'); if (E.TRB) console.log(`   HIT t ${t.toFixed(2)}`); }
    t += dt;
    const ra = path.project(A.x, A.z, aiA.hint), rp = path.project(P.x, P.z, aiP.hint);
    dA += wrap(ra.s - pA); pA = ra.s; dP += wrap(rp.s - pP); pP = rp.s;
    const g = dP - dA, sg = Math.sign(g), ddev = (ra.lat - path.lineOff[ra.i]) - (rp.lat - path.lineOff[rp.i]);
    AT.step(t, dt, 'A', 'P', g, ddev, A.spec.car.length, ra.s); AT.step(t, dt, 'P', 'A', -g, ddev, A.spec.car.length, rp.s);
    if (po.mist && !mF && dP > path.length * (0.6 + ((sd * 0.0837) % 1))) { mF = { t, g, s: rp.s, v: P.speed * 3.6, h0: hits }; aiP.fire(); }
    if (mF && mF.tp == null && sg < 0 && g < -5) mF.tp = t - mF.t;
    if (mF && t - mF.t > 25) { if (E.ATT) console.log(`   MIST sd ${sd} s ${mF.s.toFixed(0)} v ${mF.v.toFixed(0)} g ${mF.g.toFixed(1)} pass ${mF.tp?.toFixed(1) ?? '-'} hit ${hits - mF.h0} gend ${g.toFixed(1)}`); break; }
    if (E.TRB && k % 125 === 0) console.log(`   t ${t.toFixed(1)} s ${ra.s.toFixed(0)} g ${g.toFixed(1)} vA ${(A.speed * 3.6).toFixed(0)} vP ${(P.speed * 3.6).toFixed(0)} latA ${ra.lat.toFixed(1)} latP ${rp.lat.toFixed(1)} why ${aiA.abortWhy || '-'} off ${aiA.offTarget.toFixed(1)}`);
    if (Math.abs(g) > 1 && sg !== last) { if (last !== 0) passes++; last = sg; if (first == null && sg < 0) first = dA / path.length; }
    if (Math.abs(g) < 25) near += dt;
    if (g < -(A.spec.car.length + 1) && g > -40) { yD++; if (Math.abs(aiA.offTarget) > 0.7) yN++; }
    if (kind === 'side' && t > 20) break;
  }
  AT.done(t); if (E.ATT) AT.print();
  return { first, passes, hits, wall, gap: dP - dA, t, near, yield: yD ? yN / yD : 0 };
}
const PSCS = E.PSC || (E.FAST ? '10%遅い' : '10%遅い,4%遅い,ばらつき0〜15%,ばらつき0〜8%,同じ速さ,後ろから速い,後ろから同じ,横に並ぶ');
const PSC = { '10%遅い': ['lead', { paceK: 0.9 }], '4%遅い': ['lead', { paceK: 0.96 }], 'ばらつき0〜15%': ['lead', { vary: 0.15 }], 'ばらつき0〜8%': ['lead', { vary: 0.08 }], '同じ速さ': ['lead', {}], 'ミス小': ['lead', { mist: { k: 0.8, T: 1.5 } }], 'ミス中': ['lead', { mist: { k: 0.6, T: 2 } }], 'ミス大': ['lead', { mist: { k: 0.25, T: 3 } }], '後ろから速い': ['behind', { paceK: 1.03, skill: 0.95, craft: true }], '後ろから同じ': ['behind', { craft: true }], '横に並ぶ': ['side', {}] };

const results = [], fails = [];
// 既知の不合格（README「まだできないこと」）：合格ではなく、直っていないものとして件数を出す。終了コードは、これ以外の不合格があるときだけ 1
const KNOWN = [/^プレイヤー役 後ろから速い・pro/, /^腕前 \+0\.04・(mid|pro)/, /^同じ腕前・(mid|pro)/, ...(KEY === 'tsukuba_2000' ? [/^(power|light|grip)・pro：3周で抜く/, /^諸元の差・pro：接触/] : [])];
const isKnown = (f) => KNOWN.some((r) => r.test(f));
function report() {
  const bad = fails.filter((f) => !isKnown(f)), kn = fails.filter(isKnown);
  if (kn.length > 8) bad.push(`既知の不合格が 8 件を越えた（${kn.length} 件）`); // 増えたら見逃さない
  console.log(`\n合格 ${results.length - fails.length}/${results.length}　不合格 ${bad.length}　既知の不合格 ${kn.length}`);
  for (const f of bad) console.log(`不合格：${f}`);
  for (const f of kn) console.log(`既知：${f}`);
}
const check = (name, ok, msg) => { results.push({ name, ok, msg }); if (!ok) fails.push(`${name}: ${msg}`); console.log(`${ok ? 'OK ' : 'NG '} ${name}  ${msg}`); };

// (a) 止まった車・(d) 遅い車（vSlow：その速さで走る AI）
function obstacle(sObs, label, lvl, vSlow = 0) {
  const v0 = 30, s0 = sObs - (vSlow ? 260 : 700);
  const base = solo(s0, v0, 40, lvl);
  const F = mk(), O = mk(); place(F, s0, 0, v0);
  const ai = mkAI(F, { level: lvl }); place(O, sObs, +(E.OBSLAT || 0), vSlow, ai.path);
  const aiO = vSlow ? mkAI(O, { level: lvl, vmax: vSlow, hazard: false }) : null;
  let t = 0, d = 0, prev = s0, k = 0, react = null, latStart = null, vmin = 1e9, vminB = 1e9, hits = 0, lastHit = -9, passed = false, vAt = null, vAtB = null, passT = null;
  while (t < 45) {
    if (k++ % AIN === 0) { if (aiO) aiO.update(dt * AIN, [F]); else O.input = { throttle: 0, brake: 1, steer: 0 }; ai.update(dt * AIN, [O]); }
    F.step(dt); O.step(dt); resolveWalls(F, path.corridor); resolveWalls(O, path.corridor);
    if (collideCars(F, O) > 0.05 && t - lastHit > 1) { hits++; lastHit = t; }
    t += dt; const pr = path.project(F.x, F.z, ai.hint); d += wrap(pr.s - prev); prev = pr.s;
    const gap = wrap(path.project(O.x, O.z).s - pr.s) - F.spec.car.length, clos = Math.max(0.1, F.speed - O.speed);
    const vb = base.get(Math.round(d)) ?? F.speed;
    if (gap > -2 && gap < 2 && vAt == null) { vAt = F.speed; vAtB = vb; }
    if (gap > -10 && gap < 150) { vmin = Math.min(vmin, F.speed); vminB = Math.min(vminB, vb); }
    if (latStart == null && gap > 0 && gap < 400 && Math.abs(ai.offTarget) > 0.25) latStart = { gap, ttc: gap / clos };
    if (react == null && gap > 0 && gap < 400 && (Math.abs(ai.offTarget) > 0.25 || F.speed < vb - 1.0)) react = { gap, ttc: gap / clos, why: Math.abs(ai.offTarget) > 0.25 ? 'steer' : 'speed' };
    if (VERBOSE && k % 50 === 0 && gap > -16 && gap < 200) console.log(`   t ${t.toFixed(1)} gap ${gap.toFixed(1)} v ${(F.speed * 3.6).toFixed(0)}/${(vb * 3.6).toFixed(0)} off ${ai.offTarget.toFixed(2)} lat ${pr.lat.toFixed(1)} oLat ${path.project(O.x, O.z).lat.toFixed(1)} O ${(O.speed * 3.6).toFixed(0)} thr ${F.input.throttle.toFixed(2)} brk ${F.input.brake.toFixed(2)}`);
    if (gap < -15) { passed = true; passT = t; break; }
  }
  const tag = `${vSlow ? 'slow' + Math.round(vSlow * 3.6) : 'stopped'} ${label} ${lvl}${HAZ ? '' : ' noHaz'}`;
  const r = { tag, react, latStart, vmin, vminB, vAt, vAtB, hits, passed, passT };
  console.log(`[${tag}] react ${react ? `${react.gap.toFixed(0)}m TTC ${react.ttc.toFixed(2)}s (${react.why})` : '-'}  lateral ${latStart ? `${latStart.gap.toFixed(0)}m TTC ${latStart.ttc.toFixed(2)}s` : '-'}  vmin ${(vmin * 3.6).toFixed(0)} (solo ${(vminB * 3.6).toFixed(0)})  v@obs ${vAt ? (vAt * 3.6).toFixed(0) : '-'} (solo ${vAtB ? (vAtB * 3.6).toFixed(0) : '-'})  hits ${hits}  passed ${passed}${passT ? ' ' + passT.toFixed(1) + 's' : ''}`);
  return r;
}

// (b)(c) 前の車を追う（laps 周）。passes：前後が入れ替わった回数（追う側が前に出た・抜き返された）
function chase(kLead, gap0, laps, lvl, skillF = 0.92, skillL = 0.92, sOff = 0, rc = false, mod = null) {
  const A = mk(mod), B = mk(); const s0 = sStr - 200 + sOff; place(B, s0 + gap0, 0, 30); place(A, s0, 0, 30);
  const aiA = mkAI(A, { level: lvl, skill: skillF, racecraft: rc }), aiB = mkAI(B, { level: lvl, skill: skillL, paceK: kLead, racecraft: rc });
  let t = 0, k = 0, dA = 0, dB = gap0, pA = s0, pB = s0 + gap0, hits = 0, passes = 0, lastSign = 1, contactT = -9, firstPass = null, wallA = 0, wallB = 0, zones = [], type = null, wheres = new Map();
  const lapLen = path.length;
  while (dA < laps * lapLen && t < laps * 120) {
    if (k++ % AIN === 0) { aiA.update(dt * AIN, [B]); aiB.update(dt * AIN, [A]); updateDraft([A, B], dt * AIN); }
    A.step(dt); B.step(dt); if (resolveWalls(A, path.corridor) > 0) wallA++; if (resolveWalls(B, path.corridor) > 0) wallB++;
    if (collideCars(A, B) > 0.05 && t - contactT > 1) { hits++; contactT = t; if (E.TRB) console.log(`   HIT t ${t.toFixed(2)}`); }
    t += dt;
    const ra = path.project(A.x, A.z, aiA.hint), rb = path.project(B.x, B.z, aiB.hint);
    dA += wrap(ra.s - pA); pA = ra.s; dB += wrap(rb.s - pB); pB = rb.s;
    const g = dB - dA, sg = Math.sign(g);
    if (E.TRB && k % 125 === 0) console.log(`   t ${t.toFixed(1)} s ${ra.s.toFixed(0)} g ${g.toFixed(1)} vA ${(A.speed * 3.6).toFixed(0)} vB ${(B.speed * 3.6).toFixed(0)} latA ${ra.lat.toFixed(1)} latB ${rb.lat.toFixed(1)} atk ${aiA.atk ? aiA.atk.st + aiA.atk.side + (aiA.atk.st !== 'follow' ? ':' + aiA.atk.where : '') : '-'} why ${aiA.abortWhy || '-'} off ${aiA.offTarget.toFixed(1)} st ${A.input.steer.toFixed(2)} sl ${A.slip.toFixed(2)}`); // TRB=1：追う様子（0.25 秒ごと）
    if (aiA.atk && aiA.atk.o === B) { type = aiA.atk.type; if (aiA.atk.where) wheres.set(aiA.atk.where, (wheres.get(aiA.atk.where) || 0) + (aiA.atk.st === 'pull' && aiA.atk.t === 0 && k % AIN === 1 ? 1 : 0)); }
    if (sg !== lastSign && Math.abs(g) > 1) {
      passes++; lastSign = sg; if (firstPass == null && sg < 0) firstPass = dA / lapLen;
      // 前に出た所：ブレーキを踏んでいる（braking）・曲がっている（corner：半径 250m 未満。踏んでいて相手より速いときは立ち上がり exit）・直線（straight）。抜いた側（前に出た車）で見る
      const W = sg < 0 ? A : B, wi = path.project(W.x, W.z).i;
      if (sg < 0) zones.push(W.input.brake > 0.05 ? 'braking' : Math.abs(path.curv[wi]) > 0.004 ? (W.input.throttle > 0.6 && W.speed > B.speed ? 'exit' : 'corner') : 'straight');
    }
  }
  return { passes, hits, firstPass, gap: dB - dA, laps: dA / lapLen, wallA, wallB, zones, type: type ?? aiA.advOf(B).type, sc: aiA.advOf(B).sc, wheres: [...wheres].filter(([, n]) => n).map(([w, n]) => `${w}×${n}`).join(' ') };
}

// (c)・(e) の集計（並列の親と、1つのプロセスで走らせるときの両方で使う）
function cSummary(lvl, a) {
  console.log(`[腕前 0.96 対 0.90 ${lvl}] 抜けた種 ${a.sk}/${SEEDS} 抜き ${a.skP} 接触 ${a.skH}   [同じ腕前] 抜き ${a.eqP}（${(a.eqP / a.eqL).toFixed(2)}/周） 接触 ${a.eqH}`);
  check(`腕前 +0.04・${lvl}：4周で1回以上抜く（種の50%以上）`, a.sk >= SEEDS / 2, `${a.sk}/${SEEDS}`);
  check(`同じ腕前・${lvl}：1周に0.2〜1回抜く`, a.eqP / a.eqL >= 0.2 && a.eqP / a.eqL <= 1, `${(a.eqP / a.eqL).toFixed(2)}/周`);
  check(`接触は抜き1回あたり0.1回以下・${lvl}`, (a.eqH + a.skH) <= 0.1 * Math.max(1, a.eqP + a.skP), `接触 ${a.eqH + a.skH} 抜き ${a.eqP + a.skP}`);
}
function eSummary(lvl, eP, eH) { check(`諸元の差・${lvl}：接触は抜き1回あたり0.1回以下`, eH <= 0.1 * Math.max(1, eP), `接触 ${eH} 抜き ${eP}`); }
const which = E.ONLY || (FAST ? 'abdep' : 'abcdep');
const SEEDS = +(E.SEEDS || 4);
const LVLS = (E.LVLS || (FAST ? 'mid' : 'mid,pro')).split(',');
// 並列（PAR=0 で今までどおり 1 つのプロセス）：場面ごと（a・d・b、c は種ごと、e は諸元ごと）に子プロセス（JOB=1）へ分け、os.cpus() の数（PARN= で上限）まで同時に走らせる。
// 出力は今までと同じ順に並べ、(c)(e) の集計と合否はここで出す
if (!E.JOB && E.PAR !== '0') {
  const { spawn } = await import('node:child_process');
  const os = await import('node:os');
  const N = Math.max(1, Math.min(+(E.PARN || 99), os.cpus().length));
  const jobs = [];
  for (const lvl of LVLS) for (const w of 'adbpce') {
    if (!which.includes(w)) continue;
    if (w === 'p') { for (const sc of PSCS.split(',')) jobs.push({ lvl, w, env: { PSC: sc } }); } // プレイヤー役は場面ごと
    else if (w === 'c') for (let s = 0; s < SEEDS; s++) jobs.push({ lvl, w, env: { CSEED: String(s) } });
    else if (w === 'e') { if (FAST || lvl === (E.ELVL || 'pro')) for (const m of (E.MODS || 'power,light,grip').split(',')) jobs.push({ lvl, w, env: { MODS: m } }); }
    else jobs.push({ lvl, w, env: {} });
  }
  const run = (j) => new Promise((res) => {
    const ch = spawn(process.execPath, [process.argv[1]], { env: { ...process.env, JOB: '1', PART: '1', NOFAIL: '1', LVLS: j.lvl, ONLY: j.w, ...j.env }, stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; ch.stdout.on('data', (d) => (out += d)); ch.on('close', () => { j.out = out.split('\n').slice(1); res(); });
  });
  const q = jobs.slice(); await Promise.all(Array.from({ length: Math.min(N, jobs.length) }, async () => { while (q.length) await run(q.shift()); }));
  console.log(`${KEY} ${CAR} 長さ ${path.length.toFixed(0)}m  並列 ${Math.min(N, jobs.length)}（${jobs.length} の子）`);
  for (const lvl of LVLS) for (const w of 'adbpce') {
    const js = jobs.filter((j) => j.lvl === lvl && j.w === w); if (!js.length) continue;
    const agg = {}; let eP = 0, eH = 0;
    for (const j of js) for (const L of j.out) {
      if (L.startsWith('@@C ')) { for (const [k, v] of Object.entries(JSON.parse(L.slice(4)))) agg[k] = (agg[k] || 0) + v; continue; }
      if (L.startsWith('@@E ')) { const o = JSON.parse(L.slice(4)); eP += o.eP; eH += o.eH; continue; }
      if (/^(OK |NG )/.test(L)) { const ok = L.startsWith('OK '), m = L.slice(4).split('  '); results.push({ name: m[0], ok }); if (!ok) fails.push(`${m[0]}: ${m.slice(1).join('  ')}`); }
      if (!L) continue;
      console.log(L);
    }
    if (w === 'c') cSummary(lvl, agg);
    if (w === 'e' && !FAST) eSummary(lvl, eP, eH);
  }
  report();
  process.exit((fails.some((f) => !isKnown(f)) || fails.length > 8) && !E.NOFAIL ? 1 : 0);
}
console.log(`${KEY} ${CAR} 長さ ${path.length.toFixed(0)}m 直線 s=${sStr.toFixed(0)} ヘアピン s=${sCor.toFixed(0)} R=${(1 / Math.abs(path.curv[iC])).toFixed(0)}m  AI 1/${Math.round(500 / AIN)}s  hazard ${HAZ}`);
for (const lvl of LVLS) {
  setAiLevel(lvl);
  if (which.includes('a')) {
    const a1 = obstacle(sStr, 'straight', lvl);
    check(`止まった車・直線・${lvl}：横へ動き始めは TTC 3 秒以上前`, !!a1.latStart && a1.latStart.ttc >= 3.0, a1.latStart ? `TTC ${a1.latStart.ttc.toFixed(2)}s（${a1.latStart.gap.toFixed(0)}m）` : '動かない');
    check(`止まった車・直線・${lvl}：抜く速さ ≥ 単独の85%・接触0`, a1.passed && a1.vAt >= 0.85 * a1.vAtB && a1.hits === 0, `${(a1.vAt * 3.6).toFixed(0)}/${(a1.vAtB * 3.6).toFixed(0)}km/h hits ${a1.hits}`);
    const a2 = obstacle(sCor, 'hairpin', lvl);
    // 全部の場面で、横へ動き始めは TTC 3 秒以上前（第6段階 第4章：直線だけ見ていて、コーナーの入口の中級が 2.91 秒だった）
    const ttcChk = (a, nm) => check(`止まった車・${nm}・${lvl}：横へ動き始めは TTC 3 秒以上前`, !!a.latStart && a.latStart.ttc >= 3.0, a.latStart ? `TTC ${a.latStart.ttc.toFixed(2)}s（${a.latStart.gap.toFixed(0)}m）` : '動かない');
    ttcChk(a2, 'ヘアピンの頂点');
    check(`止まった車・ヘアピンの頂点・${lvl}：抜く速さ ≥ 単独の70%・接触0`, a2.passed && a2.vAt >= 0.7 * a2.vAtB && a2.hits === 0, a2.vAt ? `${(a2.vAt * 3.6).toFixed(0)}/${(a2.vAtB * 3.6).toFixed(0)}km/h 最低 ${(a2.vmin * 3.6).toFixed(0)} hits ${a2.hits}` : '抜けない');
    if (!FAST) { const a3 = obstacle(sCor - 40, 'corner-entry', lvl); check(`止まった車・コーナーの入口・${lvl}：抜ける・接触0`, a3.passed && a3.hits === 0, `${a3.vAt ? (a3.vAt * 3.6).toFixed(0) : '-'}/${a3.vAtB ? (a3.vAtB * 3.6).toFixed(0) : '-'}km/h hits ${a3.hits}`); ttcChk(a3, 'コーナーの入口'); }
  }
  if (which.includes('d')) {
    const d1 = obstacle(sStr - 150, 'straight', lvl, 50 / 3.6);
    check(`50km/h の車・直線・${lvl}：最低速度 ≥ 単独の90%・接触0`, d1.passed && d1.vmin >= 0.9 * d1.vminB && d1.hits === 0, `${(d1.vmin * 3.6).toFixed(0)}/${(d1.vminB * 3.6).toFixed(0)}km/h hits ${d1.hits}`);
    if (!FAST) { const d2 = obstacle(sCor - 60, 'hairpin', lvl, 30 / 3.6); check(`30km/h の車・ヘアピン・${lvl}：抜ける・接触0`, d2.passed && d2.hits === 0, `hits ${d2.hits} ${d2.passT ? d2.passT.toFixed(1) + 's' : ''}`); }
  }
  if (which.includes('b')) {
    const b = chase(0.9, 40, FAST ? 1.3 : 2, lvl);
    console.log(`[10%遅い車 ${lvl}] passes ${b.passes} 初めて前に出た ${b.firstPass?.toFixed(2) ?? '-'}周 hits ${b.hits} wall ${b.wallA}/${b.wallB}`);
    check(`10% 遅い車・${lvl}：1周以内に抜く・接触0`, b.firstPass != null && b.firstPass <= 1.0 && b.hits === 0, `${b.firstPass?.toFixed(2) ?? '抜けない'}周 hits ${b.hits}`);
  }
  if (which.includes('p')) for (const sc of PSCS.split(',')) {
    const [kind, po] = PSC[sc], N = +(E.PSEEDS || (FAST ? 1 : ['ばらつき0〜15%', '後ろから速い'].includes(sc) ? 12 : 4)), laps = +(E.PLAPS || (FAST ? 1 : 3)), R = [];
    for (let s = 0; s < N; s++) { const r = player(kind, lvl, laps, s, { ...po }); R.push(r); if (VERBOSE) console.log(`  seed ${s} ${JSON.stringify(r)}`); }
    const sum = (f) => R.reduce((a, r) => a + f(r), 0), F = R.filter((r) => r.first != null);
    console.log(`[プレイヤー役 ${sc} ${lvl}] 前に出た ${F.length}/${N}（${F.length ? (F.reduce((a, r) => a + r.first, 0) / F.length).toFixed(2) : '-'}周） 入れ替わり ${sum((r) => r.passes)} 接触 ${sum((r) => r.hits)} 壁 ${sum((r) => r.wall)} 終わりの差 ${(sum((r) => r.gap) / N).toFixed(0)}m 近くにいた ${(sum((r) => r.near) / N).toFixed(0)}s ${kind === 'behind' ? `横へ寄った割合 ${(sum((r) => r.yield) / N * 100).toFixed(0)}% AIの${laps}周 ${(sum((r) => r.t) / N).toFixed(1)}s` : ''}`);
    // 合否：10% 遅いプレイヤーは 2 周以内に必ず抜き、当てない。ほかの場面は接触が種の数の半分まで（後ろから当てに来る役の分もある）・壁 0
    if (sc === '10%遅い') check(`プレイヤー役 ${sc}・${lvl}：2周以内に抜く・接触0`, F.length === N && F.every((r) => r.first <= 2) && !sum((r) => r.hits), `${F.length}/${N} 接触 ${sum((r) => r.hits)}`);
    else check(`プレイヤー役 ${sc}・${lvl}：接触は1回の走行に0.5回以下・壁0`, sum((r) => r.hits) <= N / 2 && !sum((r) => r.wall), `接触 ${sum((r) => r.hits)} 壁 ${sum((r) => r.wall)}`);
  }
  if (which.includes('c')) {
    const agg = { sk: 0, eqP: 0, eqL: 0, eqH: 0, skH: 0, skP: 0, n: 0 };
    for (let s = 0; s < SEEDS; s++) {
      if (E.CSEED != null && +E.CSEED !== s) continue; // 並列の子：この種だけ
      seed = 11 + s * 101;
      const off = s * 37, g0 = 12 + (s % 3) * 4;
      const x = chase(1, g0, 4, lvl, 0.96, 0.90, off);
      const y = chase(1, g0, 4, lvl, 0.92, 0.92, off);
      if (VERBOSE) console.log(`  seed ${s} skill+ passes ${x.passes} hits ${x.hits} gap ${x.gap.toFixed(0)} wall ${x.wallA}/${x.wallB} | equal passes ${y.passes} hits ${y.hits} gap ${y.gap.toFixed(0)} wall ${y.wallA}/${y.wallB}`);
      if (x.passes >= 1) agg.sk++; agg.skH += x.hits; agg.skP += x.passes; agg.eqP += y.passes; agg.eqL += y.laps; agg.eqH += y.hits; agg.n++;
    }
    if (E.PART) console.log('@@C ' + JSON.stringify(agg)); else cSummary(lvl, agg);
  }
  // (e) 何で勝っているか（第6段階 第2章）：同じ腕前で、追う側だけ諸元を変えた車。選んだ仕掛け方（carAdvantage）・前に出た所・抜き・接触
  if (which.includes('e') && (FAST || lvl === (E.ELVL || 'pro'))) { // FAST（中級の組の中）は仕掛け方の選び方と、power が 1 周で抜くことだけ
    const want = { power: 'straight', light: 'brake', grip: 'corner' }, zoneOK = { straight: ['straight', 'exit', 'braking'], brake: ['straight', 'exit', 'braking', 'corner'], corner: ['corner', 'braking'] };
    let eP = 0, eH = 0;
    for (const mod of (E.MODS || 'power,light,grip').split(',')) {
      // 仕掛け方の選び方（carAdvantage）だけを先に確かめる（走らせないので速い。FAST はここまで）
      const sA = buildSpec(CAR, stockEquip(CAR)); MODS[mod](sA);
      const ad = carAdvantage(sA, null, buildSpec(CAR, stockEquip(CAR)), null);
      check(`${mod}：仕掛け方は ${want[mod]}`, ad.type === want[mod], `${ad.type}（${Object.entries(ad.sc).map(([k, v]) => `${k} ${(v * 100).toFixed(1)}%`).join(' ')}）`);
      if (FAST) {
        // FAST（npm test）：パワーで勝つ車（トルク 1.25 倍）が 1 周のうちに実際に前へ出る（第6段階 第3章。直線で横へ出て、加速の差で抜く）。
        // 中級で見る（つくばの上級は 3 周でも抜けていない：README の AI の節。元の AI（AI=old）は逆に上級だけ抜ける）
        if (mod === 'power') { seed = 5; const pl = E.AI === 'old' ? 'pro' : 'mid', r = chase(1, 12, 1, pl, 0.92, 0.92, 0, false, mod); check(`power・${pl}：1周で抜く・接触1回以下`, r.firstPass != null && r.hits <= 1, `${r.firstPass?.toFixed(2) ?? '抜けない'}周（${r.zones.join(',') || '-'}・出た所 ${r.wheres || '-'}） 接触 ${r.hits}`); }
        continue;
      }
      seed = 5;
      const r = chase(1, 12, 3, lvl, 0.92, 0.92, 0, false, mod);
      eP += r.passes; eH += r.hits;
      const sc = Object.entries(r.sc || {}).map(([k, v]) => `${k} ${(v * 100).toFixed(1)}%`).join(' ');
      console.log(`[${mod} ${lvl}] 仕掛け方 ${r.type}（${sc}） 出た所 ${r.wheres || '-'}  抜き ${r.passes}（前に出た所 ${r.zones.join(',') || '-'}） 初めて ${r.firstPass?.toFixed(2) ?? '-'}周 接触 ${r.hits} wall ${r.wallA}/${r.wallB}`);
      check(`${mod}・${lvl}：走っている間の仕掛け方も ${want[mod]}`, r.type === want[mod], r.type);
      // 合否は抜いた回数だけ（第6段階 第4章：前に出た所の分類は直線の終わりとブレーキの始めの境目で揺れるので、参考に出すだけ。狙いどおりの所か（zoneOK）は表示）
      check(`${mod}・${lvl}：3周で抜く`, r.passes >= 1, `抜き ${r.passes} ${r.zones.join(',') || '-'}（狙いの所 ${zoneOK[want[mod]].join('・')}：${r.zones.length && zoneOK[want[mod]].includes(r.zones[0]) ? '合う' : '合わない'}）`);
    }
    if (E.PART) console.log('@@E ' + JSON.stringify({ eP, eH })); else if (!FAST) eSummary(lvl, eP, eH);
  }
}
if (!E.PART) report();
if (!E.NOFAIL && (fails.some((f) => E.PART || !isKnown(f)) || fails.length > 8)) process.exit(1);
