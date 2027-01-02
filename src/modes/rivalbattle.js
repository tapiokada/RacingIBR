// 公道バトル（SP ゲージ式）：首都高 C1・新環状、南横浜の街で共通
// ライバルはコース（e.track：周回路または一方通行の車線）を流していて、後ろからパッシングするとバトル。
// 使う側（ShutoFreeMode・YokoFreeMode）が用意するもの：
//   this.game / this.session / this.P / this.hud / this.labels / this.bt / this.dialog / this.spawnT
//   rivalTrack()      … 今ライバルを出すコース（プレイヤーが走っているコース。無ければ null）
//   rivalFilter(r)    … このエリアのライバルか
//   rivalOnTrack(r,t) … （省略可）そのコースに出してよいライバルか（特定のコースだけに現れるライバル）
//   battleCourse()    … バトル開始のウィンドウに出す [コース名, 引き分けの条件]
//   battleGap(bt)     … 差（+ = プレイヤーが前）を bt.gap に入れる。バトルが終わったら true
//   battleCheck(bt)   … SP の判定のあとのエリアごとの判定（分岐・コースアウトで引き分けなど）
//   autoV             … パッシング後の自動走行の速度（省略時 AUTO_V）
//   cruiseRange       … ライバルの巡航速度[km/h]（省略時 CRUISE）
//   rivalParts(r)     … （省略可）ライバルの車に付けるパーツ（走行会のレース仕様車の相手。戦利品は r.parts のまま）
//   keepRivals・spawnOk(pos) … （省略可）離れても消さない・途中から現れてよい場所か（見通しのよい短いサーキット）
//   laneCruise        … （省略可）true：ライバルは車線の中央を流す（首都高。バトル中の相手だけライン取りどおり）
import { partDelta, deltaText } from '../ui/shop.js';
import { rivalInfo, rematchReward, recordRivalWin } from '../data/rivalmeta.js';
import { rivalOpen } from '../data/storyparts.js';
import { isBoss } from '../data/rivals.js';
import { logTeamEvent } from './teamui.js';
import { titleText } from '../data/titles.js';
import { noteBattle, rivalHint, hintBox } from '../data/hints.js';
import * as THREE from 'three';
import { el, Menu, panel } from '../ui/ui.js';
import { RaceAI, laneLat, getAiLevel } from '../ai.js';
import { RacePlanAI } from '../ai_race.js';
import { ALL_RIVALS } from '../data/rivals.js';
import { rivalFuel } from '../physics/vehicle.js';
import { CARS } from '../data/cars.js';
import { PART_BY_ID, CATEGORY_NAME, RANK_STARS } from '../data/parts.js';
import { buildSpec } from '../physics/spec.js';
import { addPart, fmtMoney, fmtTime, activeCar } from '../save.js';
import { Countdown } from './common.js';
import { lanePose } from '../physics/circuit.js';

// 画面の文字の枠（0.2秒ごとに測る）
function hudBoxes(m) {
  const now = performance.now(), H = m.hud;
  if (m.boxT && now - m.boxT < 200) return m.boxes;
  m.boxT = now;
  const L = [H.tl, H.tc, H.tr, m.city.box, H.map, ...(H.msgT > 0 ? [H.msg, H.sub] : []), ...(m.city.cardT > 0 ? [m.city.card] : []), ...(H.prompt.style.display === 'block' ? [H.prompt] : [])];
  return (m.boxes = L.map((x) => x?.getBoundingClientRect()).filter((r) => r && r.width > 0 && r.height > 0));
}
export const AUTO_V = 80 / 3.6; // パッシング後の自動走行（並走）の速度
export const MAX_HWY_RIVALS = 3; // 同時に流しているライバルの数
export const CRUISE = [70, 95]; // ライバルの巡航速度[km/h]
// SP ゲージ（100で満タン）：後ろの車は差に応じて減る（差 GAP_FREE m までは減らない）。壁に当たると減る
// 第5段階 #13：1戦の長さを 45〜90秒に（以前の base 0.8・perM 0.07 では、AI 同士で中央値 35秒）。tools/sp_battle_test.mjs で測る
export const SP_GAP = { free: 3, base: 0.5, perM: 0.04, cap: 60 }; // [%/s] = base + perM × 差[m]（差 cap m で頭打ち。B5）
export const SP_WALL = { base: 2, perV2: 0.013, cool: 0.5, max: 25, k: 0.6 }; // 1回 [%] = (base + perV2 × 速度²) × k（cool 秒に1回まで。k 0.6：100km/h で約7%、50km/h で約2.7%）
export const SP_OVERTAKE = { back: 5, hyst: 1.5 }; // 抜いたら SP を戻す [%]。前後が入れ替わったとみなす差 [m]
export const SP_SIDE = { t: 20, rate: 1 }; // 並んだまま（差 3m 以内）t 秒続いたら、両方 rate %/s ずつ減る
export function spDrain(gap) { return gap > SP_GAP.free ? SP_GAP.base + SP_GAP.perM * Math.min(gap, SP_GAP.cap) : 0; }
export function spWall(v) { return SP_WALL.k * Math.min(SP_WALL.max, SP_WALL.base + SP_WALL.perV2 * v * v); } // 1回の上限 max（批評：200km/h で −42% は重すぎた）

// SP ゲージの1ステップ（ゲームと tools/sp_battle_test.mjs で共通）。bt：{ gap（+ = プレイヤーが前）, spP, spR, lead, swaps, side, wallP, wallR, penN }
// impP / impR：このフレームに壁へ当たったときの速さ [m/s]（0 = 当たっていない）。戻り値 { swap: +1 抜いた / -1 抜かれた / 0, wallP, end: 'win'|'lose'|null }
export function spStep(bt, dt, impP = 0, impR = 0) {
  const gap = Math.abs(bt.gap), drain = spDrain(gap) * dt, out = { swap: 0, wallP: false, end: null };
  if (bt.gap > 0) bt.spR -= drain; else bt.spP -= drain;
  // 抜いた（前後が入れ替わった）：SP +5%（B5）。入れ替わりの回数を数える（#14）
  const lead = bt.gap > SP_OVERTAKE.hyst ? 1 : bt.gap < -SP_OVERTAKE.hyst ? -1 : 0;
  if (lead && bt.lead && lead !== bt.lead) {
    bt.swaps = (bt.swaps || 0) + 1; out.swap = lead;
    if (lead > 0) bt.spP = Math.min(100, bt.spP + SP_OVERTAKE.back); else bt.spR = Math.min(100, bt.spR + SP_OVERTAKE.back);
  }
  if (lead) bt.lead = lead;
  // 並んだまま長く続いたら、両方を少しずつ減らす（決着がつかないまま走り続けないように）
  bt.side = gap < SP_GAP.free ? (bt.side || 0) + dt : 0;
  if (bt.side > SP_SIDE.t) { bt.spP -= SP_SIDE.rate * dt; bt.spR -= SP_SIDE.rate * dt; }
  // 壁への接触
  bt.wallP = (bt.wallP || 0) - dt; bt.wallR = (bt.wallR || 0) - dt;
  if (impP > 2 && bt.wallP <= 0) { if (impP > 6) bt.penN = (bt.penN || 0) + 1; bt.spP -= spWall(impP); bt.wallP = SP_WALL.cool; out.wallP = true; }
  if (impR > 2 && bt.wallR <= 0) { bt.spR -= spWall(impR); bt.wallR = SP_WALL.cool; }
  bt.spP = Math.max(0, bt.spP); bt.spR = Math.max(0, bt.spR);
  if (bt.spP <= 0) out.end = 'lose'; else if (bt.spR <= 0) out.end = 'win';
  return out;
}

// 首都高（laneCruise）のバトルの間だけの AI：サーキットのレースと同じ RacePlanAI（追い抜き・接触回避を数秒先の損得で選ぶ）を、壁に挟まれた 2 車線に合わせて使う。
//   pace：計算した目標速度への倍率（1 台で走った平均の速さが、流しているときの AI の全開とほぼ同じになる）。margin・edge：横の余裕と道の端の余裕を詰める（6.5m に 2 台並ぶ）
//   抜き返し（spCraft）は抜かれてから attackT 秒だけ使う（applyCraft。前で塞ぐ動きは、入れても入れなくても結果が同じだったので使わない）。比較は docs/AI_EXPERIMENTS.md。AI の設定が初級のときは今までの AI（null）
export const SP_PLAN = { pace: 0.94, margin: 0.35, edge: 1.15 };
export function spBattleAI(car, track, r, opts = {}) {
  if ((opts.level ?? getAiLevel()) === 'easy') return null;
  const ai = new RacePlanAI(car, track, r.skill, { level: 'mid', hwPlan: true, ...(track.C?.highway ? { margin: SP_PLAN.margin, edge: SP_PLAN.edge, paceK: SP_PLAN.pace } : { margin: r.margin }), mistakes: opts.mistakes, calm: r.calm, heat: opts.heat ?? true, ...(opts.rand ? { rand: opts.rand } : {}) });
  ai.spPlan = true;
  return ai;
}
// 首都高を流しているときの指定（on）：止まった車・ずっと遅い車（道の上で止まったプレイヤーなど）の横を、車線を変えて抜ける（RaceAI の scanOn）。
// 横の余裕は 0.25m まで（6.5m の道では、サーキットの 0.8〜1.4m だと通れるすき間が無いとみて、止まった車の後ろに溜まっていた。広い側があればそちらを通る）。
// バトルの間（off）は走りの性格どおりの余裕に戻す。試験：tools/hwy_cruise_test.mjs
export const CRUISE_AI = { scan: true, margin: 0.25 };
export function setCruise(ai, on, r) { ai.scanOn = on; ai.margin = on ? CRUISE_AI.margin : r.margin; if (!on) ai.passX = null; }
// コースを 1 本・何周か走るバトル（battle.js：街・峠・南横浜・尼崎・本編）の相手。初級は今までの RaceAI。heat：白熱（既定は使う）
export function raceBattleAI(car, path, r, opts = {}) {
  const level = opts.level ?? getAiLevel();
  if (path.C?.highway) { const ai = spBattleAI(car, path, r, opts); if (ai) return ai; }
  if (level === 'easy' || path.C?.highway) return new RaceAI(car, path, r.skill, { margin: r.margin, rid: r.id, level, ...(path.smooth ? { paceK: EASY_K } : {}) });
  return new RacePlanAI(car, path, r.skill, { level: RACE_LV[level] || level, hwPlan: true, margin: r.margin, ...(path.open ? TOUGE_PLAN : {}), calm: r.calm, heat: opts.heat ?? true, ...(opts.rand ? { rand: opts.rand } : {}) });
}
// 街・街道コースの初級：なめらかな走行ラインで初級の速さが中級に近づきすぎるので抑える（1 周の差：前 26% → そのまま 15% → これで 20%）
const EASY_K = 0.9;
// 峠（道幅 8m）：大きく横へ外れるのは、t 秒先までカーブが緩い（曲率 k 以下）所だけ。12% 遅い相手を 18 戦で抜いた数 6 → 10、壁 5.8 → 1.2 回（前の AI → これ）
export const TOUGE_PLAN = { wide: { t: 1, k: 0.006 } };
const RACE_LV = { ultra: 'pro', special: 'pro', super: 'pro' }; // RacePlanAI は中級・上級だけ
// 流しているときの AI とバトルの AI を取り替える：今の横の位置から続ける
export function swapAI(ai, cur, path, car) {
  const q = path.project(car.x, car.z, -1);
  ai.offTarget = q.lat - path.lineOff[q.i]; if (ai.bOff != null) ai.bOff = ai.offTarget;
  ai.hint = -1; ai.vmax = cur.vmax; ai.laneK = null; car.sportShift = !!ai.planned;
  return ai;
}
// 今の AI に抜き返し・塞ぐ動き（spCraft の戻り値 c）を渡す。RacePlanAI には、抜かれてから攻めている間だけ（RacePlanAI の選び方の中で使う：bHunt・bDive）。塞ぐ動きは使わない
export function applyCraft(ai, car, C, c) {
  if (ai.spPlan) { const on = C.attackT > 0; ai.boost = on ? c.boost : 1; ai.bHunt = on && !!c.spAttack; ai.bDive = on ? c.holdLat : null; car.draftMin = (on && c.tow) || 0; return; }
  ai.boost = c.boost; ai.holdLat = c.holdLat; ai.spAttack = !!c.spAttack; car.draftMin = c.tow || 0;
}

// 抜かれたライバルの抜き返し・ラインを塞ぐ動き（第5段階 #36。SP バトルの相手だけ。RaceAI の boost・holdLat・spAttack を使う）
//   攻め（相手が前。draft m 以内で RaceAI の spAttack：並びにいく側を前の車の今の位置で選び、横の余裕を詰める。ai.js の説明）：
//     ・ブレーキの区間（この先にコーナーがあり、いまはコーナーの中ではない）で、後ろ close m 以内 → 目標速度を少し上げる＝ブレーキを遅らせる
//       （抜かれてから attackT 秒は attack、そのあとは chase。直線の最高速・コーナーの中の速さは変えない。離れたら上げない＝ラバーバンドにしない）
//     ・side m まで詰めたら仕掛ける（c.dive）：コーナーの手前で相手がアウト側ならイン側へ、それ以外は空いている側の車線（中心から lane m）へ diveT 秒。
//       横にずれきって（車幅＋0.4m）、イン側のブレーキの区間なら dive まで上げる
//     ・食らいつく（tow）：抜かれてから attackT 秒、draft m 以内なら後流の空気抵抗の減りを tow より弱くしない（draft.js の draftMin。下の説明）
//   守り：前にいて、後ろ defend m 以内に迫られた → 相手の横の位置の 60% へ寄せる（一度決めたら hold 秒は変えない＝蛇行しない）。60km/h 未満では何もしない
//   c：状態（bt.craft）。ctx：{ gap（+ = 相手（プレイヤー）が前）, latMe, latOpp（コースの中心からの横の位置。+ が右）, hw（道の半幅）, v [m/s], swap（このフレームの入れ替わり：-1 = 自分が抜かれた）, W（車幅）,
//     path・i（自分のコースと点の番号。この先のコーナーを見る。省略可） }
//   tools/sp_battle_test.mjs --pass で抜き返しの割合（目安 20〜35%。全体で 15% 未満・40% 超、0% のコースがあれば失敗）を測る。
//   抜き返しはほとんど抜かれた直後の最初のコーナーで決まる（ライバルがそのコーナーのイン側の車線にいるか）。同じ車・同じ腕前の AI 同士では、バトルの途中ではまず抜き返せない
// plan：最新の AI（RacePlanAI）のときの違い。並んだまま粘るのが上手く、同じ値だと新環状で抜き返しが 4 割増えたので、攻める時間と後流を短く・弱くして、今までと同じくらいにする
export const SP_CRAFT = { plan: { attackT: 7, tow: 0.15 }, attackT: 16, tow: 0.3, attack: 1.02, chase: 1.01, dive: 1.06, diveT: 5, lane: 1.75, close: 25, side: 12, defend: 15, hold: 3, minV: 60 / 3.6, cornerAhead: 110, cornerK: 0.006, draft: 35 };
// この先 dist m 以内の最初のコーナー（|曲率| > k）のイン側（+1 = 右、-1 = 左、0 = 無し）
// d0：これより手前（m）のコーナーは数えない（いまコーナーの中にいるかは spCornerAhead(path, i, 15)）
export function spCornerAhead(path, i, dist = SP_CRAFT.cornerAhead, k = SP_CRAFT.cornerK, d0 = 0) {
  if (!path || i == null || i < 0 || !path.curv) return 0;
  const n = path.curv.length;
  for (let d = 0, j = i; d < dist; ) {
    const c = path.curv[j];
    if (Math.abs(c) > k && d >= d0) return Math.sign(c);
    d += path.lseg[j];
    if (path.open) { if (j >= n - 1) break; j++; } else j = (j + 1) % n;
  }
  return 0;
}
export function spCraft(c, dt, ctx) {
  c.attackT = Math.max(0, (c.attackT || 0) - dt); c.holdT = Math.max(0, (c.holdT || 0) - dt);
  const A = ctx.plan ? SP_CRAFT.plan : SP_CRAFT;
  if (ctx.swap === -1) c.attackT = A.attackT;
  const W = ctx.W || 1.8, lim = Math.max(0, ctx.hw - W / 2 - 0.3), cl = (x) => Math.max(-lim, Math.min(lim, x));
  if (ctx.v < SP_CRAFT.minV) { c.hold = null; return { boost: 1, holdLat: null }; }
  if (ctx.gap > 0) { // 相手が前：抜き返し
    const off = W + 1.4, ins = spCornerAhead(ctx.path, ctx.i), spAttack = ctx.gap < SP_CRAFT.draft;
    // 目標速度を上げるのはブレーキの区間（この先にコーナーがあって、いまはコーナーの中ではない）だけ＝ブレーキを遅らせる。
    // コーナーの中で上げると、曲がる速さが上がってはらみ、壁に当たった（直線は最高速で決まるので上げても変わらない）
    const cNow = spCornerAhead(ctx.path, ctx.i, 12), inCorner = cNow !== 0, brakeZone = !!ins && !inCorner;
    let holdLat = null, boost = ctx.gap > SP_CRAFT.close || !brakeZone ? 1 : c.attackT > 0 ? SP_CRAFT.attack : SP_CRAFT.chase;
    if (spAttack) {
      // 仕掛ける（c.dive：側と残りの秒）。それまではラインどおり（相手もラインを走るので、直線では真後ろ＝スリップストリームに入る。
      // ラインから外して横へ寄せ続けると、コーナーでラインを外れて壁に当たり、かえって遅かった）
      //   コーナーの手前：side m 以内で、相手がアウト側（ラインの入口）にいてイン側が空いている → イン側へ（ブレーキを遅らせて並びかける）
      //   直線：8m 以内に詰めたら、空いている側へ出る（スリップストリームから横へ）
      // 入る幅＝相手の中心から道の端の手前（0.3m）まで、車幅＋0.3m
      const fits = (sg) => lim - sg * ctx.latOpp >= W + 0.3;
      if (!c.dive && ctx.gap < SP_CRAFT.side) {
        if (ins && ins * ctx.latOpp < 0.2 && fits(ins)) c.dive = { sg: ins, t: SP_CRAFT.diveT };
        else { const sg = -Math.sign(ctx.latOpp) || Math.sign(ctx.latMe) || 1; if (fits(sg)) c.dive = { sg, t: SP_CRAFT.diveT }; }
      }
      // コーナーの中でアウト側の車線にいたらやめる（ラインより外をラインの速さで回ると、はらんで壁に当たり SP を失っていた）
      if (c.dive && ((c.dive.t -= dt) <= 0 || ctx.gap > SP_CRAFT.side + 6 || (inCorner && c.dive.sg !== cNow))) c.dive = null;
      if (c.dive) {
        // 決めた側の車線（道の中心から 1.75m・端の手前まで）を走る。相手がラインどおり反対側へ寄った所で横が空き、前へ出られる
        // （相手の横の位置に合わせて動くと、相手がラインで左右へ振れるたびに自分も振れて遅かった）
        holdLat = c.dive.sg * Math.min(lim, SP_CRAFT.lane);
        // 横にずれきってから（相手と車幅＋0.4m 以上）だけ目標速度を上げる（真後ろで上げると追突する）。コーナーのアウト側からは上げない
        if (brakeZone && c.dive.sg * (ctx.latMe - ctx.latOpp) >= W + 0.4 && c.dive.sg === ins) boost = Math.max(boost, SP_CRAFT.dive);
      }
      c.mode = 'atk';
    } else { c.mode = null; c.dive = null; }
    // 食らいつく（tow）：抜かれてから attackT 秒の間、相手の draft m 以内なら、後流の空気抵抗の減り（draft.js の draftMin）を tow より弱くしない。
    // 真後ろから横へ出ても少しの間は後流の勢いが残る、の誇張（後流の最大 0.42 の約7割）。同じ車・同じ腕前では、抜いた側が立ち上がりで離すと二度と追いつけなかった
    return { boost, holdLat, spAttack, tow: spAttack && c.attackT > 0 ? A.tow : 0 };
  }
  if (-ctx.gap < SP_CRAFT.defend) { // 自分が前：ラインを塞ぐ
    if (c.holdT <= 0 || c.mode !== 'def') { c.hold = ctx.latOpp * 0.6 + ctx.latMe * 0.4; c.holdT = SP_CRAFT.hold; c.mode = 'def'; }
    return { boost: 1, holdLat: cl(c.hold) };
  }
  c.mode = null;
  return { boost: 1, holdLat: null };
}
const v3 = new THREE.Vector3();

// 一方通行の車線の距離 s（範囲外は端に寄せる）。周回路は折り返す
const wrapD = (path, d) => { if (path.open) return d; const L = path.length; if (d > L / 2) d -= L; if (d < -L / 2) d += L; return d; };

export function rivalTag(e, parts = e.rival.parts) {
  const r = e.rival;
  e.rating = buildSpec(r.car, parts, r.setup || null).rating;
  e.label = el('div', { class: 'rival-tag' }, el('b', {}, r.name), el('span', {}, `${CARS[r.car].name}　戦闘力 ${e.rating}`));
  return e.label;
}

export const RIVAL_METHODS = {
  // ライバルが、プレイヤーから見えない前後の位置に現れて巡航している
  spawnRival(initial = false) {
    const st = this.game.story, s = this.session, P = this.P.car;
    const track = this.rivalTrack();
    if (!track) return;
    const present = new Set(s.entries.filter((e) => e.rival).map((e) => e.rival.id));
    const pool = ALL_RIVALS.filter((r) => this.rivalFilter(r) && rivalOpen(st, r) && !present.has(r.id) && (!this.rivalOnTrack || this.rivalOnTrack(r, track)));
    if (!pool.length) return;
    pool.sort((a, b) => (st.defeated[a.id] || 0) - (st.defeated[b.id] || 0) + (Math.random() - 0.5) * 0.8); // 未撃破を優先
    const r = pool[0];
    const ps = track.project(P.x, P.z, -1).s;
    const [c0, c1] = this.cruiseRange || CRUISE;
    for (let tries = 0; tries < 20; tries++) {
      const ahead = Math.random() < 0.65;
      const ds = (ahead ? 1 : -1) * (initial ? 220 + Math.random() * 450 : 380 + Math.random() * 300);
      const s1 = ps + ds;
      if (track.open && (s1 < 200 || s1 > track.length - 1200)) continue; // 車線の端の近く（JCT・出口）には出さない
      // 首都高（laneCruise）：どちらかの車線の中央を流す（左の走行車線が多め）。道の真ん中を走るとバトルで追い抜けない
      const laneK = this.laneCruise ? (Math.random() < 0.6 ? 0 : 1) : null;
      const lp = lanePose(track.C, s1);
      const lat = laneK != null ? -laneLat(track.hw[track.project(lp.x, lp.z, -1).i], laneK) : (Math.random() - 0.5) * 3; // pos の lat は + が左（laneLat は + が右） // 路面の高さ（立体交差で別の高さの道に置かない）
      const pos = { x: lp.x + Math.cos(lp.h) * lat, z: lp.z - Math.sin(lp.h) * lat, h: lp.h, y: lp.y };
      if (s.entries.some((e) => Math.hypot(e.car.x - pos.x, e.car.z - pos.z) < 40)) continue;
      if (!initial && this.spawnOk && !this.spawnOk(pos)) continue;
      const cruise = (c0 + Math.random() * (c1 - c0)) / 3.6;
      const e = s.addCar({ carId: r.car, equipped: this.rivalParts?.(r) || r.parts, setup: r.setup || null, color: r.color, name: r.name, fuel: { liters: rivalFuel(CARS[r.car].tank || 50, tries), tank: CARS[r.car].tank || 50 } });
      e.car.fuelRate = 0; // ライバルの燃料は重さだけ（減らない）
      e.car.place(pos.x, pos.z, pos.h, cruise, pos.y);
      e.ai = this.cruiseAI ? this.cruiseAI(e, track, r, cruise) : new RaceAI(e.car, track, r.skill, { margin: r.margin, vmax: cruise }); // cruiseAI：街（cityStory.js）は流す線が別
      // 現れた所がコーナーなら、曲がれる速さから（巡航の速さのまま現れて、サーキットのコーナーで外へ飛び出していた）
      if (e.ai.profile && laneK == null) { const q = (e.ai.path || track).project(pos.x, pos.z, -1), v0 = (e.ai.profile[q.i] ?? 99) * 0.9; if (v0 < cruise) e.car.place(pos.x, pos.z, pos.h, v0, pos.y); }
      if (this.laneCruise) setCruise(e.ai, true, r);
      e.track = track; e.cruise = cruise; e.rival = r; e.cool = 0; e.laneK = laneK; e.ai.laneK = laneK;
      this.labels.appendChild(rivalTag(e, this.rivalParts?.(r)));
      return;
    }
  },

  removeRival(e) { e.label?.remove(); this.session.removeCar(e); },

  // コース上の前後の差（+ = b が前）。周回コースは半周で折り返す
  dsOf(a, b, path = this.path) {
    return wrapD(path, path.project(b.x, b.z, -1).s - path.project(a.x, a.z, -1).s);
  },

  // プレイヤーがそのコースの上にいるか（街では交差する道からパッシングしても挑めない）
  onTrack(track, car = this.P.car, margin = 2) {
    const pr = track.project(car.x, car.z, -1);
    return Math.abs(pr.lat) < track.hw[pr.i] + margin;
  },

  findFlashTarget() {
    const P = this.P.car;
    const [f0, f1] = P.fwd();
    let best = null, bd = 1e9;
    for (const e of this.session.entries) {
      if (!e.rival || e.cool > 0) continue;
      const dx = e.car.x - P.x, dz = e.car.z - P.z, d = Math.hypot(dx, dz);
      if (d > 75 || (dx * f0 + dz * f1) / (d || 1) < 0.8 || Math.abs(e.car.y - P.y) > 4) continue;
      if (e.track && !this.onTrack(e.track)) continue;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  },

  // プレイヤーの車も AI が運転する（パッシング後の並走・バトル後）
  autoOn() {
    const track = this.bt?.e?.track || this.path;
    if (!this.P.ai && !track) this.autoLaneAI?.();
    if (!this.P.ai) this.P.ai = new RaceAI(this.P.car, track, 0.9, { vmax: this.autoV ?? AUTO_V, mistakes: false, margin: 1.2, level: 'mid' });
    this.P.ai.vmax = this.autoV ?? AUTO_V;
    this.P.car.auto = true; // AI はシフトを操作しない（共通設定が MT でも自動走行の間は AT）
    this.session.controlsEnabled = false;
  },
  autoOff() { this.P.ai = null; this.P.laneKey = null; this.session.applySettings(); this.session.controlsEnabled = true; this.game.input.pressed.clear(); },

  // パッシング → 双方 自動走行 → ウィンドウ
  challenge(e) {
    e.flash = 1.0;
    e.ai.vmax = this.autoV ?? AUTO_V;
    this.bt = { e, phase: 'auto', t: 1.4 };
    this.autoOn();
    this.hud.flash('', 1.4, `${e.rival.name}にパッシング！`);
  },

  openEncounter() {
    const g = this.game, e = this.bt.e, r = e.rival;
    this.bt.phase = 'dialog';
    const [course, drawHint] = this.battleCourse(e);
    const box = panel(null,
      el('div', { class: 'enc-head' }, el('span', { class: 'enc-team' }, r.team), el('span', { class: 'enc-name' }, r.name)),
      el('div', { class: 'enc-car' }, `${CARS[r.car].name}　（${CARS[r.car].ref}）`),
      el('div', { class: 'hint' }, rivalInfo(this.game.story, r)), // 強さの★と賞金（B6）
      hintBox(el, rivalHint(this.game.story, r, activeCar(this.game.story)), true), // 3連敗中の相手の手がかり（M7）
      el('div', { class: 'enc-line' }, `「${r.lines.meet}」`),
      el('div', { class: 'enc-vs' },
        el('div', {}, el('small', {}, 'YOU'), el('b', {}, String(this.P.car.spec.rating)), this.game.story?.titles ? el('small', { class: 'enc-title' }, `『${titleText(this.game.story)}』`) : null),
        el('div', { class: 'vs' }, 'VS'),
        el('div', {}, el('small', {}, 'RIVAL'), el('b', {}, String(e.rating)))),
      el('div', { class: 'enc-course' }, `${course}　— ゴールなし`, el('br'), el('small', {}, '負けている方のSPゲージが減る（差が大きいほど速く・壁に当たっても減る）。ゼロになった方の負け')),
      el('div', { class: 'hint' }, drawHint));
    const dlg = el('div', { class: 'screen dialog encounter hwy' }, box);
    const close = () => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); this.dialog = null; };
    const menu = new Menu(g, [
      { label: 'バトルする', sub: 'その場でスタート（カウントダウンのあと操作が戻る）', action: () => { close(); this.startBattle(); } },
      { label: 'やめておく', action: () => { close(); this.cancelBattle(); } },
    ], { onBack: () => { close(); this.cancelBattle(); } });
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
    this.dialog = dlg;
  },

  cancelBattle() {
    const e = this.bt.e;
    e.ai.vmax = e.cruise; e.cool = 20;
    this.bt = null;
    this.autoOff();
  },

  startBattle() {
    const g = this.game, bt = this.bt, E = bt.e;
    bt.phase = 'count';
    if (this.laneCruise) setCruise(E.ai, false, E.rival);
    if (E.track) { const ai = spBattleAI(E.car, E.track, E.rival); if (ai) { E.cruiseAI = E.ai; E.battleAI = ai; E.ai = swapAI(ai, E.ai, E.track, E.car); } } // バトルの間は RacePlanAI（初級は今までのまま）
    g.audio.playBgm('battle');
    bt.countdown = new Countdown(g, this.hud, () => {
      const T = bt.e.track;
      bt.phase = 'race'; bt.t = 0;
      bt.spP = 100; bt.spR = 100; bt.wallP = 0; bt.wallR = 0;
      bt.gap = this.dsOf(bt.e.car, this.P.car, T); // + = プレイヤーが前
      bt.sP = T.project(this.P.car.x, this.P.car.z, -1).s; bt.sR = T.project(bt.e.car.x, bt.e.car.z, -1).s;
      this.P.impact = 0; bt.e.impact = 0;
      bt.e.ai.vmax = Infinity;
      this.session.resetRule = 'battle';
      this.autoOff();
    });
  },

  // ライバルのコースに沿って進んだ距離の差（周回の折り返しを考慮して積算）
  trackGap(bt) {
    const T = bt.e.track;
    const adv = (car, key) => { const s = T.project(car.x, car.z, -1).s; const d = wrapD(T, s - bt[key]); bt[key] = s; return d; };
    bt.gap += adv(this.P.car, 'sP') - adv(bt.e.car, 'sR');
    return false;
  },

  // バトル中：差・SP ゲージ・決着
  updateBattle(dt) {
    const bt = this.bt, P = this.P, R = bt.e;
    bt.t += dt;
    if (this.battleGap(bt)) return;
    const r = spStep(bt, dt, P.impact || 0, R.impact || 0);
    if (r.swap > 0) { this.hud.flash('OVERTAKE!', 1.2, `${R.rival.name}を抜いた！ SP +${SP_OVERTAKE.back}%`); this.game.audio.beep(1500, 0.12, 0.15); }
    else if (r.swap < 0) this.hud.flash('', 0.9, `${R.rival.name}に抜かれた`);
    if (r.wallP) this.hud.flash('', 0.6, '壁に接触！ SPダウン');
    P.impact = 0; R.impact = 0;
    // 抜き返し・ラインを塞ぐ（#36）
    if (R.ai && R.track) {
      const T = R.track, C = (bt.craft ||= {}), pP = T.project(P.car.x, P.car.z, C.hP ?? -1), pR = T.project(R.car.x, R.car.z, C.hR ?? -1);
      C.hP = pP.i; C.hR = pR.i; // 前回の点から探す（毎フレームの全体の探索を避ける）
      // project の lat と RaceAI の横の位置（holdLat）は同じ向き（+ が右）
      const c = spCraft(C, dt, { gap: bt.gap, latMe: pR.lat, latOpp: pP.lat, hw: T.hw[pR.i], v: R.car.speed, swap: r.swap > 0 ? -1 : 0, W: R.car.spec.car.width, path: T, i: pR.i, plan: !!R.ai.spPlan });
      applyCraft(R.ai, R.car, C, c);
    }
    if (r.end) return this.endBattle(r.end);
    return this.battleCheck(bt);
  },

  endBattle(res, drawMsg = null) {
    const g = this.game, st = g.story, bt = this.bt, e = bt.e, r = e.rival;
    bt.phase = 'result';
    this.session.resetRule = null;
    g.audio.playBgm('town');
    e.cool = 60;
    if (e.battleAI) { if (e.ai === e.battleAI) { e.ai = e.cruiseAI; e.ai.hint = -1; } e.car.sportShift = !!e.ai.planned; e.battleAI = e.cruiseAI = null; }
    if (this.laneCruise && e.ai) setCruise(e.ai, true, r); // 流しているときの AI へ戻す（分岐で AI を作り直していればそのまま）
    e.ai.vmax = res === 'win' ? 60 / 3.6 : e.cruise; // 負けたライバルはペースを落として離れていく
    e.ai.boost = 1; e.ai.holdLat = null; e.ai.spAttack = false; e.car.draftMin = 0; // 抜き返し・塞ぐ動き（#36）はバトルの間だけ
    if (res === 'draw') {
      this.hud.flash('DRAW', 2.5, drawMsg || `${r.name}と別の方向へ分かれた（引き分け）`);
      g.audio.beep(800, 0.4, 0.25);
      this.bt = null;
      return;
    }
    const win = res === 'win';
    g.audio.beep(win ? 1320 : 330, 0.5, 0.3);
    this.hud.flash(win ? 'YOU WIN!' : 'YOU LOSE…', 2.2, win ? 'ライバルのSPがゼロになった！' : 'SPがゼロになった…');
    this.autoOn(); // 結果のウィンドウの間は自動走行
    if (win) { this.prize = rematchReward(st, r); st.money += this.prize; this.rematch = recordRivalWin(st, r); /* 再戦の勝ちは st.rematchWins（第5段階 #1） */ } else { st.losses++; st.lostTo = st.lostTo || {}; st.lostTo[r.id] = (st.lostTo[r.id] || 0) + 1; }
    logTeamEvent(g, { kind: 'battle', win, how: 'sp', gap: Math.abs(bt.spP - bt.spR) < 15 ? 0 : 99, spLeft: Math.round(win ? bt.spP : bt.spR), skill: r.skill, boss: isBoss(r.id), pen: bt.penN || 0, rival: r.name, rid: r.id, dur: Math.round(bt.t), swaps: bt.swaps || 0 }); // dur・swaps：バトルの時間と前後の入れ替わり（#14）
    const box = panel(win ? 'BATTLE WIN' : 'BATTLE LOSE',
      el('div', { class: 'enc-head' }, el('span', { class: 'enc-team' }, r.team), el('span', { class: 'enc-name' }, r.name)),
      el('div', { class: 'enc-line' }, `「${win ? r.lines.win : r.lines.lose}」`),
      el('div', { class: 'hint' }, `バトル時間 ${fmtTime(bt.t)}　入れ替わり ${bt.swaps || 0}回　SP 残り YOU ${bt.spP.toFixed(0)}% / RIVAL ${bt.spR.toFixed(0)}%`));
    noteBattle(st, r.id, win ? 'win' : 'lose'); // 同じ相手への連敗（M7）：3連敗以上で相手の手がかり
    if (!win) { const hb = hintBox(el, rivalHint(st, r, activeCar(st))); if (hb) box.appendChild(hb); }
    const dlg = el('div', { class: 'screen dialog result hwy' }, box);
    const close = (msg) => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); this.dialog = null; this.bt = null; this.autoOff(); if (msg) this.hud.flash(msg, 1.6); };
    let menu;
    if (win) {
      box.appendChild(el('div', { class: 'reward' }, `賞金 ${fmtMoney(this.prize)} 獲得！${this.rematch ? '（再戦：撃破数は増えない）' : ''}`));
      box.appendChild(el('div', { class: 'hint' }, '戦利品：ライバルのマシンからパーツを1つ選んで持ち帰れます'));
      const parts = Object.entries(r.parts).filter(([, id]) => id).map(([cat, id]) => ({ cat, p: PART_BY_ID[id] }));
      menu = new Menu(g, parts.map(({ cat, p }) => ({
        label: `${CATEGORY_NAME[cat]}：${p.name}`, sub: `${RANK_STARS(p.rank)}　${p.desc}　（所持 ${st.owned[p.id] || 0}）　${deltaText(partDelta(activeCar(st), p))}`,
        action: () => { addPart(st, p.id); close(`${p.name} を手に入れた！`); },
      })), { className: 'scroll' });
    } else menu = new Menu(g, [{ label: '走り続ける', action: () => close('次は負けない…') }]);
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
    this.dialog = dlg;
  },

  // 離れたライバルを消し、足りなければ出す
  updateRivals(dt) {
    const s = this.session, P = this.P.car;
    for (const e of s.entries.filter((x) => x.rival)) {
      e.cool -= dt;
      // 車線を流す（バトルのカウントダウン・バトルの間の相手はライン取りどおり。分岐で AI を作り直しても毎フレーム指定）
      if (e.ai) e.ai.laneK = this.bt && this.bt.e === e && (this.bt.phase === 'count' || this.bt.phase === 'race') ? null : e.laneK ?? null;
      if (this.bt && this.bt.e === e) continue;
      const far = !this.keepRivals && (Math.hypot(e.car.x - P.x, e.car.z - P.z) > 1000 || (e.track && Math.abs(this.dsOf(P, e.car, e.track)) > 950));
      const end = e.track && e.track.open && e.track.project(e.car.x, e.car.z, -1).s > e.track.length - 250; // 車線の終わり（JCT・出口）
      if (far || end) this.removeRival(e);
    }
    this.spawnT -= dt;
    if (this.spawnT <= 0 && s.entries.filter((x) => x.rival).length < MAX_HWY_RIVALS) { this.spawnRival(); this.spawnT = 3; }
  },

  // パッシング・自動走行・カウントダウン・バトル（毎フレーム）
  updateRivalBattle(dt) {
    const g = this.game;
    this.updateRivals(dt);
    if (g.input.hit('flash') && !this.bt && !this.dialog) {
      this.P.flash = 0.35;
      const tgt = this.findFlashTarget();
      if (tgt) this.challenge(tgt);
    }
    const bt = this.bt;
    // 自動走行の間はライバルの斜め後ろ（約8m）まで詰めて並走する
    if (bt && bt.phase !== 'race' && bt.phase !== 'result' && this.P.ai) {
      const d = this.dsOf(this.P.car, bt.e.car, bt.e.track); // + = ライバルが前
      this.P.ai.vmax = (this.autoV ?? AUTO_V) + Math.max(-3, Math.min(5, (d - 8) * 0.25));
    }
    if (bt && bt.phase === 'auto') { bt.t -= dt; if (bt.t <= 0) this.openEncounter(); }
    else if (bt && bt.phase === 'count') bt.countdown.update(dt);
    else if (bt && bt.phase === 'race') this.updateBattle(dt);
  },

  updateLabels() {
    const cam = this.game.rig.camera, P = this.P.car;
    const boxes = this.city && this.session.entries.some((e) => e.label) ? hudBoxes(this) : []; // 街：画面の文字（左上・右上・案内・お知らせ）に重なる名札は隠す
    for (const e of this.session.entries) {
      if (!e.label) continue;
      const d = Math.hypot(e.car.x - P.x, e.car.z - P.z);
      v3.set(e.car.x, e.car.y + 2.4, e.car.z).project(cam);
      const vis = d < 140 && v3.z < 1 && Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1 && !(this.bt && this.bt.phase === 'race') && !this.quest;
      e.label.style.display = vis ? 'block' : 'none';
      if (vis) {
        e.label.style.left = `${((v3.x + 1) / 2) * window.innerWidth}px`;
        e.label.style.top = `${((1 - v3.y) / 2) * window.innerHeight}px`;
        e.label.style.opacity = String(Math.max(0.3, 1 - d / 140));
        if (boxes.length) { const r = e.label.getBoundingClientRect(); e.label.style.visibility = boxes.some((b) => r.left < b.right + 6 && r.right > b.left - 6 && r.top < b.bottom + 4 && r.bottom > b.top - 4) ? 'hidden' : ''; }
        e.label.classList.toggle('near', d < 75 && !(e.cool > 0));
      }
    }
  },

  gaugeHtml() {
    const bt = this.bt, ahead = bt.gap >= 0;
    const bar = (v, col) => `<div class="spbar"><div class="fill" style="width:${v.toFixed(1)}%;background:${v < 25 ? '#ff3b3b' : col}"></div></div>`;
    return `<div class="pos ${ahead ? 'p1' : 'p2'}">${ahead ? 'LEAD' : 'CHASE'}</div>
      <div class="gap">${ahead ? '+' : '−'}${Math.abs(bt.gap).toFixed(0)} m</div>
      <div class="sp"><span>YOU</span>${bar(bt.spP, '#33e1ff')}<span>${bt.spP.toFixed(0)}</span></div>
      <div class="sp"><span>RIVAL</span>${bar(bt.spR, '#ff4d6d')}<span>${bt.spR.toFixed(0)}</span></div>
      <div class="rival">${bt.e.rival.name}（${CARS[bt.e.rival.car].name}）</div>`;
  },
};
