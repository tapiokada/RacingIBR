// ARCADE の強さ Lv の差（B12）：上位の Lv（ライバルの顔ぶれが同じになり、上乗せ arcadeBoost で差をつける所）で、
// 1段ごとにライバルのラップが何% 縮むか。自動で選ぶライバル7台を、上乗せ（boostSpec・boostSkill）を入れて1台ずつ単独で走らせ、
// 2・3周目（フライングラップ）の平均を Lv ごとに比べる。目安：上乗せのある Lv の 1段で 1.5% 以上（グリップを上げていたとき。出力・軽量化だけでは約 0.5〜1%）
// usage: node tools/arcade_level_test.mjs   （KEY=tsukuba_2000 PR=1450 LVS=6,7,8,9,10）
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath, resolveWalls } from '../src/physics/track.js';
import { CircuitGround, CIRCUITS } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { RaceAI } from '../src/ai.js';
import { RIVAL_BY_ID } from '../src/data/rivals.js';
import { LapTracker } from '../src/modes/common.js';
import { autoRivals, arcadeBoost, boostSpec, boostSkill, levelTarget, rivalRating, MAX_RIVALS, BOOST, boostMass, boostPower, boostPlanS } from '../src/data/arcade.js';
if (process.env.BMASS) BOOST.mass = +process.env.BMASS; // 上乗せの係数を試す（BMASS=0.02 BPWR=0.06）
if (process.env.BPWR) BOOST.pwr = +process.env.BPWR;
if (process.env.BSKILL) BOOST.skill = +process.env.BSKILL;
if (process.env.BMAX) BOOST.massMax = +process.env.BMAX;
const KEY = process.env.KEY || 'tsukuba_2000', PR = +(process.env.PR || 1450);
const LVS = (process.env.LVS || '6,7,8,9,10').split(',').map(Number);
const L = LAYOUTS.find((l) => l.key === KEY), path = getCoursePath(L), ground = new CircuitGround(CIRCUITS[L.course.circuit]);
Math.random = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })(); // 選び方のばらつきを固定
function flyLap(id, b) {
  const r = RIVAL_BY_ID[id];
  const car = new Vehicle(boostSpec(buildSpec(r.car, r.parts, r.setup || null), b), { auto: true, ground });
  const p = path.posAt(-30, 0); car.place(p.x, p.z, p.h, 0);
  const ai = new RaceAI(car, path, boostSkill(r.skill, b), { mistakes: false, planS: process.env.NOPLANS ? undefined : boostPlanS(b) });
  const tr = new LapTracker(path, -30); tr.start(0);
  let t = 0, k = 0; const dt = 1 / 480;
  while (tr.lap < 3 && t < 1200) { if (k++ % 8 === 0) ai.update(dt * 8); car.step(dt); resolveWalls(car, path.corridor); t += dt; tr.update(car, t); }
  return tr.laps[2] ? (tr.laps[1] + tr.laps[2]) / 2 : tr.laps[1]; // 2周目と3周目の平均（1周だけでは 1台ごとのばらつきが 0.3% ほどあり、1段の差 0.5〜1% を読み違えた）
}
// 1段の差：前の Lv と同じライバルの、1台ごとのラップの縮み（%）の中央値（コースアウトした周に引っぱられないように）
let prev = null;
const out = [];
const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? (b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2) : null; };
for (const lv of LVS) {
  const rivals = autoRivals(MAX_RIVALS, lv, PR);
  const b = arcadeBoost(lv, PR, rivals);
  const laps = Object.fromEntries(rivals.map((id) => [id, flyLap(id, b)]));
  if (process.env.VERBOSE) console.log('   ', rivals.map((id) => `${id}:${laps[id]?.toFixed(2)}`).join(' '));
  const avgR = rivals.reduce((a, id) => a + rivalRating(id), 0) / rivals.length;
  const d = prev ? med(rivals.filter((id) => prev[id]).map((id) => ((prev[id] - laps[id]) / prev[id]) * 100)) : null;
  out.push({ lv, b, d });
  console.log(`Lv${String(lv).padStart(2)} 目安 ${Math.round(levelTarget(PR, lv))} ライバル平均 ${Math.round(avgR)} 上乗せ +${b.toFixed(2)}段（トルク ×${boostPower(b).toFixed(2)}・車重 ×${boostMass(b).toFixed(2)}）  ラップの中央値 ${med(Object.values(laps)).toFixed(2)}s${d != null ? `  前の Lv より ${d.toFixed(2)}% 速い（1台ごとの中央値）` : ''}`);
  prev = laps;
}
const boosted = out.filter((x, i) => i > 0 && x.b > 0 && out[i - 1].b > 0);
const minD = boosted.length ? Math.min(...boosted.map((x) => x.d)) : null;
console.log(`STAT 上乗せのある Lv の1段の差 最小 ${minD != null ? minD.toFixed(2) : '--'}%（グリップを上げていたときの目安は 1.5% 以上。出力・軽量化だけの今は 0.4% 以上を CHECK=1 で確かめる）`);
if (process.env.CHECK && !(minD >= 0.4 && out.every((x) => boostMass(x.b) >= 1 - BOOST.massMax - 1e-9))) process.exit(1);
