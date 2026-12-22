// 第五部：レース仕様の 86 のセッティングを月ごとに煮詰める（カルマのチューン）
// 毎月末（12月〜4月の第4週の結果のあと）に方向性を選ぶ → カルマが仕上げる。重ねがけできる（最大5回）。1回 TUNE_COST（参戦資金。車両 500万円と合わせて累計 1,000万円）
//   パワー重視：エンジン（ECU・吸排気）。1回で約1.5〜2%速く（ストレート）
//   コーナリング重視：足回り・ブレーキ。1回で約1〜2%速く（コーナー）。回を重ねるほど上がり幅は小さく、タイヤの減りが速くなる（B15）
//   安定性重視：タイムは縮まない代わりに、挙動が落ち着き（後ろのダウンフォース・トーイン・ブレーキ前寄り）、
//     壊れにくく（ぶつけたときの損傷・24時間のトラブル）、燃費が良く、ドライバーの体力の減りが遅い
// 効くのは、レース仕様の 86（公式レース・鈴鹿・ニュルのフリー走行）と、NLS・24時間（ライセンスセンターの決勝）
import { refreshSpecStats } from '../physics/spec.js';
import { PARTS } from './parts.js';
import { freeCount } from '../save.js';
export const TUNE_DIRS = [
  { id: 'power', name: 'パワー重視', desc: 'エンジン（ECU・吸排気）を詰める。ストレートが速くなる（回を重ねるほど上がり幅は小さい）' },
  { id: 'corner', name: 'コーナリング重視', desc: '足回り・ブレーキを詰める。コーナーとブレーキングが速くなる（回を重ねるほど上がり幅は小さく、タイヤの減りが速くなる）' },
  { id: 'stable', name: '安定性重視', desc: 'タイムは縮まないが、挙動・燃費・壊れにくさ・体力の減り・24時間のトラブルが良くなる' },
];
export const TUNE_BY_ID = Object.fromEntries(TUNE_DIRS.map((d) => [d.id, d]));
export const TUNE_COST = 1000000;
export const TUNE_WEEKS = [3, 7, 11, 15, 19]; // 12月〜4月の第4週（月末）
// 効き（tools/tune86_cal.mjs）。コーナリング：グリップ・ブレーキを1回目 +7%（定常円旋回の横G 1.43G → 1回 約1.50G）。
// 以前は毎回 +7% のまま減らず、5回で +35%（約 2.0〜2.2G）まで上がっていた（B15）。今はパワーと同じく回を重ねるほど小さく、5回で +19.5%。
// 代わりに、詰めるほど足回りがタイヤを使い切る方向になり、レーシングタイヤの減りが 1回ごとに +8%（wearK。racetire.js）
export const CORNER_STEPS = [0.07, 0.05, 0.035, 0.025, 0.015];
export const cornerGain = (n) => 1 + CORNER_STEPS.slice(0, n).reduce((a, b) => a + b, 0) + Math.max(0, n - CORNER_STEPS.length) * CORNER_STEPS[CORNER_STEPS.length - 1];
export const CORNER_WEAR = 0.08;
export const TUNE_K = { corner: 0.07, cornerDf: 0 }; // corner：以前の1回あたりの上がり幅（古いセーブの補償の計算に使う。save.js）。cornerDf：ダウンフォースを足すと空気抵抗で富士のような長いストレートで遅くなるので 0
// パワー重視：1回ごとの上がり幅（元のエンジンの出力に対して）。回を重ねるほど少なくなる（詰められるところが減っていく）
// レース仕様の 86（262.8PS）：1回 289PS → 2回 306PS → 3回 318PS → 4回 325PS → 5回 330PS
export const POWER_STEPS = [0.1, 0.066, 0.043, 0.028, 0.018];
export const powerGain = (n) => 1 + POWER_STEPS.slice(0, n).reduce((a, b) => a + b, 0) + Math.max(0, n - POWER_STEPS.length) * POWER_STEPS[POWER_STEPS.length - 1];
export const STABLE_K = { fuel: 0.05, dmg: 0.13, fatigue: 0.12, trouble: 0.15 };

export const tuneOf = (st) => ({ power: 0, corner: 0, stable: 0, ...(st?.sched?.tune86 || {}) });
export const tuneSteps = (t) => (t.power || 0) + (t.corner || 0) + (t.stable || 0);
// 方向性を選ぶ週か（月末の週の結果のあと＝翌月の第1週。まだ選んでいない）
export const tuneDue = (S) => !!S && TUNE_WEEKS.includes(S.week - 1) && !(S.tune86?.asked || {})[S.week - 1];
// 選んだ（id：power / corner / stable / null＝見送る）。戻り値：知らせの行
// ★4・★5 の余っているパーツをカルマに渡すと、チューンの費用を割り引く（B10）。1個あたり ★4 20万円・★5 35万円、最大で費用の半分
export const PART_DISCOUNT = { 4: 200000, 5: 350000 }, DISCOUNT_MAX = TUNE_COST / 2;
export function tuneDiscount(st) {
  const pool = [];
  for (const p of PARTS) if (PART_DISCOUNT[p.rank] && !p.free) for (let k = freeCount(st, p.id); k > 0; k--) pool.push(p);
  pool.sort((a, b) => PART_DISCOUNT[a.rank] - PART_DISCOUNT[b.rank]); // 安い（★4）から使う
  const use = []; let off = 0;
  for (const p of pool) { if (off >= DISCOUNT_MAX) break; use.push(p); off += PART_DISCOUNT[p.rank]; }
  return { off: Math.min(off, DISCOUNT_MAX), parts: use };
}
// 選んだ（id：power / corner / stable / null＝見送る）。st を渡し useParts のときは割引（パーツを使う）。戻り値：知らせの行
export function chooseTune(S, T, id, st = null, useParts = false) {
  const t = (S.tune86 ||= { power: 0, corner: 0, stable: 0, asked: {}, log: [] });
  t.asked ||= {}; t.log ||= [];
  t.asked[S.week - 1] = id || 'skip';
  if (!id) return '今月のチューンは見送った';
  const D = useParts && st ? tuneDiscount(st) : { off: 0, parts: [] };
  for (const p of D.parts) st.owned[p.id] -= 1;
  const cost = TUNE_COST - D.off;
  T.fund -= cost; t[id] = (t[id] || 0) + 1; t.log.push({ w: S.week, id, off: D.off || undefined });
  return `カルマが 86 を${TUNE_BY_ID[id].name}に仕上げた（${TUNE_BY_ID[id].name} ${t[id]}回目・¥${cost.toLocaleString()}${D.off ? `。パーツ ${D.parts.length}個を使って −¥${D.off.toLocaleString()}` : ''}）`;
}
export const tuneText = (t) => (tuneSteps(t) ? TUNE_DIRS.filter((d) => t[d.id]).map((d) => `${d.name.replace('重視', '')} ${t[d.id]}`).join('・') : 'まだ');

// 諸元に効かせる（buildSpec のあと。session.addCar の specFn）
export function applyTune86(spec, t) {
  if (!t || !tuneSteps(t)) return spec;
  const p = t.power || 0, c = t.corner || 0, s = t.stable || 0;
  if (p) spec._bore *= powerGain(p);
  if (c) { spec.mu *= cornerGain(c); spec.brakeTorque *= cornerGain(c); // ブレーキも詰める（グリップに合わせて止まれる）
    spec.wearK = 1 + CORNER_WEAR * c; // タイヤの減り（vehicle.js → racetire.js）
    if (TUNE_K.cornerDf) { spec.clF += TUNE_K.cornerDf * c; spec.clR += TUNE_K.cornerDf * c; } }
  if (s) {
    spec.clR += 0.03 * s; // 後ろのダウンフォースを少し（前とのバランスは安定側）
    if (spec.susp) spec.susp = { ...spec.susp, toeR: (spec.susp.toeR || 0) + 0.06 * s };
    spec.brakeBias = Math.min(0.74, spec.brakeBias + 0.005 * s);
  }
  spec.fuelK = Math.max(0.6, 1 - STABLE_K.fuel * s); // 燃費（vehicle.js）
  spec.dmgK = Math.max(0.3, 1 - STABLE_K.dmg * s); // ぶつけたときの損傷（car86.js）
  spec.fatigueK = Math.max(0.3, 1 - STABLE_K.fatigue * s); // 体力の減り（car86.js）
  spec.troubleK = Math.max(0.2, 1 - STABLE_K.trouble * s); // 24時間のトラブル（license/engine.js）
  spec.tune86 = { ...t };
  return refreshSpecStats(spec); // 表示の出力（PS）・戦闘力もチューン後の値に
}
// レース仕様の 86 の諸元に効かせる specFn（チューンがなければ null）
export const tuneSpecFn = (st) => { const t = tuneOf(st); return tuneSteps(t) ? (sp) => applyTune86(sp, t) : null; };
// ライセンスセンターの試験で効くのは NLS・24時間（レース仕様の 86 で出るチームの車。シーズン中＝チューンを始めてから）
export const tuneTest = (T) => T && (T.stage === 'NLS' || T.stage === '24H');

// 選ぶ画面の比較表：チューンしたあとの諸元（spec：applyTune86 のあと）
export function tuneStats(spec) {
  let ps = 0;
  for (let rpm = 1000; rpm <= spec.redline; rpm += 50) ps = Math.max(ps, (spec.fullTorque(rpm, spec.boostTarget(rpm)) * rpm * 2 * Math.PI) / 60000 * 1.3596);
  return { ps, pwr: spec.mass / ps, mu: spec.mu, brake: spec.brakeTorque, fuel: spec.fuelK || 1, wear: spec.wearK || 1, dmg: spec.dmgK || 1, fatigue: spec.fatigueK || 1, trouble: spec.troubleK || 1, stable: spec.tune86?.stable || 0 };
}
// 今と、それぞれを選んだあと（buildBase：チューン前の諸元を作る関数）。戻り値：{ now, power, corner, stable }
export function tuneCompare(buildBase, t) {
  const at = (x) => tuneStats(applyTune86(buildBase(), x));
  const base = buildBase(), b = tuneStats(base);
  const rel = (s) => ({ ...s, muI: (s.mu / b.mu) * 100, brakeI: (s.brake / b.brake) * 100 });
  const out = { now: rel(at(t)) };
  for (const d of TUNE_DIRS) out[d.id] = rel(at({ ...t, [d.id]: (t[d.id] || 0) + 1 }));
  return out;
}
