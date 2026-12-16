// 第五部：レース仕様の 86 のセッティングを月ごとに煮詰める（カルマのチューン）
// 毎月末（12月〜4月の第4週の結果のあと）に方向性を選ぶ → カルマが仕上げる。重ねがけできる（最大5回）。1回 TUNE_COST（参戦資金）
//   パワー重視：エンジン（ECU・吸排気）。1回で約2%速く（ストレート）
//   コーナリング重視：足回り・空力。1回で約2%速く（コーナー）
//   安定性重視：タイムは縮まない代わりに、挙動が落ち着き（後ろのダウンフォース・トーイン・ブレーキ前寄り）、
//     壊れにくく（ぶつけたときの損傷・24時間のトラブル）、燃費が良く、ドライバーの体力の減りが遅い
// 効くのは、レース仕様の 86（公式レース・鈴鹿・ニュルのフリー走行）と、NLS・24時間（ライセンスセンターの決勝）
export const TUNE_DIRS = [
  { id: 'power', name: 'パワー重視', desc: 'エンジン（ECU・吸排気）を詰める。ストレートが速くなる（1回で約1〜2%。直線の長いコースほど効く）' },
  { id: 'corner', name: 'コーナリング重視', desc: '足回り・ブレーキを詰める。コーナーとブレーキングが速くなる（1回で約1〜2%。コースで差が出る）' },
  { id: 'stable', name: '安定性重視', desc: 'タイムは縮まないが、挙動が落ち着き、ぶつけても壊れにくく、24時間のトラブルが減り、燃費が良く、ドライバーの体力の減りが遅い' },
];
export const TUNE_BY_ID = Object.fromEntries(TUNE_DIRS.map((d) => [d.id, d]));
export const TUNE_COST = 500000;
export const TUNE_WEEKS = [3, 7, 11, 15, 19]; // 12月〜4月の第4週（月末）
// 効き（1回あたり。tools/tune86_cal.mjs で、レース仕様の 86 のラップが約2%縮むように合わせた）
export const TUNE_K = { power: 0.1, corner: 0.04, cornerDf: 0 }; // cornerDf：ダウンフォースを足すと空気抵抗で富士のような長いストレートで遅くなるので 0
export const STABLE_K = { fuel: 0.05, dmg: 0.13, fatigue: 0.12, trouble: 0.15 };

export const tuneOf = (st) => ({ power: 0, corner: 0, stable: 0, ...(st?.sched?.tune86 || {}) });
export const tuneSteps = (t) => (t.power || 0) + (t.corner || 0) + (t.stable || 0);
// 方向性を選ぶ週か（月末の週の結果のあと＝翌月の第1週。まだ選んでいない）
export const tuneDue = (S) => !!S && TUNE_WEEKS.includes(S.week - 1) && !(S.tune86?.asked || {})[S.week - 1];
// 選んだ（id：power / corner / stable / null＝見送る）。戻り値：知らせの行
export function chooseTune(S, T, id) {
  const t = (S.tune86 ||= { power: 0, corner: 0, stable: 0, asked: {}, log: [] });
  t.asked ||= {}; t.log ||= [];
  t.asked[S.week - 1] = id || 'skip';
  if (!id) return '今月のチューンは見送った';
  T.fund -= TUNE_COST; t[id] = (t[id] || 0) + 1; t.log.push({ w: S.week, id });
  return `カルマが 86 を${TUNE_BY_ID[id].name}に仕上げた（${TUNE_BY_ID[id].name} ${t[id]}回目・¥${TUNE_COST.toLocaleString()}）`;
}
export const tuneText = (t) => (tuneSteps(t) ? TUNE_DIRS.filter((d) => t[d.id]).map((d) => `${d.name.replace('重視', '')} ${t[d.id]}`).join('・') : 'まだ');

// 諸元に効かせる（buildSpec のあと。session.addCar の specFn）
export function applyTune86(spec, t) {
  if (!t || !tuneSteps(t)) return spec;
  const p = t.power || 0, c = t.corner || 0, s = t.stable || 0;
  if (p) spec._bore *= 1 + TUNE_K.power * p;
  if (c) { spec.mu *= 1 + TUNE_K.corner * c; spec.brakeTorque *= 1 + TUNE_K.corner * c; // ブレーキも詰める（グリップに合わせて止まれる）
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
  return spec;
}
// レース仕様の 86 の諸元に効かせる specFn（チューンがなければ null）
export const tuneSpecFn = (st) => { const t = tuneOf(st); return tuneSteps(t) ? (sp) => applyTune86(sp, t) : null; };
// ライセンスセンターの試験で効くのは NLS・24時間（レース仕様の 86 で出るチームの車。シーズン中＝チューンを始めてから）
export const tuneTest = (T) => T && (T.stage === 'NLS' || T.stage === '24H');
