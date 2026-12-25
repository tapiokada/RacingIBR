// GSのタイムランキング用：街を走っている各ライバルが各コースを単独で完走したときの参考タイムを計算して
// src/data/reftimes.js に書き出す（バトルと同じスタート位置・周回数。AIの攻め具合はライバルのskill）
// usage: node tools/reftimes.mjs   （数分かかります）。RIVALS=id1,id2 でそのライバルだけ計算し直す
import fs from 'fs';
import { LAYOUTS, areaOfLayout, STORY_EXTRA_RACE } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { HarunaGround } from '../src/physics/touge.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { REF_TIMES } from '../src/data/reftimes.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { raceBattleAI } from '../src/modes/rivalbattle.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
const dt = 1 / 500;
// 街・街道コース（なめらかな走行ライン）はバトルの中級と同じ AI で測る（ミス・白熱なし。AI は 1/60 秒ごと）
const refAI = (car, path, r) => {
  if (!path.smooth) return new RaceAI(car, path, r.skill, { mistakes: false });
  const ai = raceBattleAI(car, path, r, { level: 'mid', heat: false }), up = ai.update.bind(ai); let a = 1;
  ai.mistakeRate = 0; ai.calm = 1; ai.update = (d) => { a += d; if (a >= 1 / 60) { up(Math.min(a, 1 / 50), []); a = 0; } };
  return ai;
};
const ground = new HarunaGround();
// ONLY=circuit（またはコースのキーをカンマ区切り）：サーキット（全ライバル・フライングラップ1周）だけ計算し直して、他は既存の値を残す
const ONLY = process.env.ONLY || '';
// RIVALS=id1,id2：そのライバルだけ計算し直して、他のライバルの値は残す
const ONLY_R = (process.env.RIVALS || '').split(',').filter(Boolean);
const pick = (list) => (ONLY_R.length ? list.filter((r) => ONLY_R.includes(r.id)) : list);
// MERGE=a.json,b.json：並列に計算した結果（OUT）を今の値に重ねて書き出すだけ
if (process.env.MERGE) {
  const m = structuredClone(REF_TIMES);
  for (const f of process.env.MERGE.split(',')) for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(f, 'utf8')))) m[k] = { ...(m[k] || {}), ...v };
  fs.writeFileSync('src/data/reftimes.js', `// 自動生成（tools/reftimes.mjs）：各ライバルが各コースを単独で完走したときの参考タイム[秒]\nexport const REF_TIMES = ${JSON.stringify(m)};\n`);
  process.exit(0);
}
const out = ONLY || ONLY_R.length ? structuredClone(REF_TIMES) : {};
const t0 = Date.now();
for (const L of LAYOUTS) {
  const area = areaOfLayout(L);
  if (ONLY === 'circuit' && !L.course.circuit) continue;
  if (ONLY && ONLY !== 'circuit' && !ONLY.split(',').includes(L.key)) continue; // ONLY=key1,key2：そのコースだけ
  const extra = !!STORY_EXTRA_RACE[L.key]; // ストーリーのサーキットレースで走るニュル・横浜GP・SAKABE（PRACTICE 用のコースだがフライングラップを計算）
  if (L.course.practiceOnly && !extra) continue; // C1 などの PRACTICE 専用コースはライバルが走らない
  if (ONLY_R.length && !L.course.circuit && !pick(ALL_RIVALS.filter((x) => x.area === area)).length) continue;
  if (L.course.circuit) { out[L.key] = { ...(ONLY_R.length ? out[L.key] : {}), ...circuitRef(L) }; console.log(L.key, JSON.stringify(out[L.key]), ((Date.now() - t0) / 1000).toFixed(0) + 's'); continue; }
  const path = getCoursePath(L);
  const total = path.open ? path.raceLen : path.length * L.course.laps;
  const s0 = path.open ? path.startS : 0;
  out[L.key] = ONLY_R.length ? { ...(out[L.key] || {}) } : {};
  for (const r of pick(ALL_RIVALS.filter((x) => x.area === area))) {
    const car = new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ground: area === 'haruna' ? ground : null });
    const p = path.posAt(s0 - 9, 0); car.place(p.x, p.z, p.h, 0);
    const ai = refAI(car, path, r); // 参考タイムはミスなし
    let t = 0, dist = -9, hint = -1, prevS = null, done = null;
    while (t < 900) {
      ai.update(dt); car.step(dt); resolveWalls(car, path.corridor); t += dt;
      const pr = path.project(car.x, car.z, hint); hint = pr.i;
      if (prevS != null) { let ds = pr.s - prevS; if (!path.open) { if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; } if (Math.abs(ds) < 30) dist += ds; }
      prevS = pr.s;
      if (dist >= total) { done = t; break; }
    }
    if (done) out[L.key][r.id] = +done.toFixed(2);
  }
  console.log(L.key, JSON.stringify(out[L.key]), ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
// サーキット：全ライバルが単独で走ったときのフライングラップ（グリッド後方からスタートし、コントロールライン通過から1周）。
// サーキットレース（プラクティス・予選）でライバルのタイムを見積もる基準に使う
function circuitRef(L) {
  const path = getCoursePath(L);
  const g = new CircuitGround(CIRCUITS[L.course.circuit]);
  const res = {};
  for (const r of pick(ALL_RIVALS)) {
    const car = new Vehicle(buildSpec(r.car, r.parts, r.setup || null), { auto: true, ground: g });
    const p = path.posAt(-150, 0); car.place(p.x, p.z, p.h, 0);
    const ai = refAI(car, path, r);
    let t = 0, dist = -150, hint = -1, prevS = null, t1 = null;
    while (t < Math.max(600, path.length / 12)) { // ニュル（約25km）は1周10分前後
      ai.update(dt); car.step(dt); resolveWalls(car, path.corridor); t += dt;
      const pr = path.project(car.x, car.z, hint); hint = pr.i;
      if (prevS != null) { let ds = pr.s - prevS; if (ds < -path.length / 2) ds += path.length; if (ds > path.length / 2) ds -= path.length; if (Math.abs(ds) < 30) dist += ds; }
      prevS = pr.s;
      if (t1 === null && dist >= 0) t1 = t;
      if (t1 !== null && dist >= path.length) { res[r.id] = +(t - t1).toFixed(2); break; }
    }
  }
  return res;
}
// OUT=ファイル：計算したコースだけを JSON で書き出す（コースを分けて並列に計算し、あとで MERGE=ファイル,ファイル… で src/data/reftimes.js にまとめる）
//   RIVALS と一緒に使うと、そのライバルの値だけを書き出す（MERGE はコースごとにライバルの値を重ねる）
if (process.env.OUT) {
  const keys = Object.keys(out).filter((k) => !ONLY || ONLY === 'circuit' ? !ONLY || LAYOUTS.find((L) => L.key === k)?.course.circuit : ONLY.split(',').includes(k));
  const only = (o) => (ONLY_R.length ? Object.fromEntries(Object.entries(o).filter(([id]) => ONLY_R.includes(id))) : o);
  fs.writeFileSync(process.env.OUT, JSON.stringify(Object.fromEntries(keys.map((k) => [k, only(out[k])]))));
  process.exit(0);
}
fs.writeFileSync('src/data/reftimes.js', `// 自動生成（tools/reftimes.mjs）：各ライバルが各コースを単独で完走したときの参考タイム[秒]\nexport const REF_TIMES = ${JSON.stringify(out)};\n`);
