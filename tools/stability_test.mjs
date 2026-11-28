// 高速安定性の確認：平坦路を一定速度で走り、右キーを一定時間押して離したあと、手放しで直進に戻るか（o=戻る S=滑り続ける X=スピン）
// usage: node tools/stability_test.mjs  （SU=sus_full などで足回り、IDS=86-GR,RS-RS で車種、V=1 で車種ごとの内訳、ST='{"kHigh":0.3}' でステアリングの係数を試す）
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle, STEER } from '../src/physics/vehicle.js';
import { CARS } from '../src/data/cars.js';
const dt = 1 / 500;
if (process.env.ST) Object.assign(STEER, JSON.parse(process.env.ST));
const su = process.env.SU || 'sus_stock';
const res = (id, kmh, tap) => {
  const c = new Vehicle(buildSpec(id, { ...stockEquip(id), suspension: su }), { auto: true }); c.sampleRoad = (yr) => yr.fill(0); c.place(0, 0, 0, kmh / 3.6); c.input.throttle = 0.4; for (let t = 0; t < 2; t += dt) c.step(dt);
  let maxB = 0, b = 0; for (let t = 0; t < 4; t += dt) { c.input.steer = t < tap ? 1 : 0; c.step(dt); b = Math.atan2(c.vv, Math.abs(c.vu)); maxB = Math.max(maxB, Math.abs(b)); }
  return Math.abs(b) > 0.5 ? 'X' : Math.abs(b) > 0.03 ? 'S' : 'o'; };
const ids = process.env.IDS ? process.env.IDS.split(',') : Object.keys(CARS);
let tot = { o: 0, S: 0, X: 0 };
for (const id of ids) { const row = []; for (const kmh of [120, 150, 180, 210]) { let r = ''; for (const tap of [0.1, 0.2, 0.3, 0.5]) { const x = res(id, kmh, tap); tot[x]++; r += x; } row.push(kmh + ':' + r); } if (process.env.V) console.log(id.padEnd(9), row.join(' ')); }
console.log(su, JSON.stringify(tot), '(o=回復 S=滑り続く X=スピン)');
