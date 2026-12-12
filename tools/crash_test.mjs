// 衝突の挙動の確認：よくある接触（追突・ずれた追突・横からの接触・壁をこする）で、当てられた車がスピンするか
// 当てられた車はハンドルを切らずアクセル一定（立て直しの操作なし）。結果：衝突直後のヨーレート・3秒後の向きの変化・最大の横すべり角
// usage: node tools/crash_test.mjs
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle, collideCars } from '../src/physics/vehicle.js';
import { resolveWalls, Corridor } from '../src/physics/track.js';
const dt = 1 / 500, KMH = 3.6;
const mk = (x, z, h, kmh) => { const v = new Vehicle(buildSpec('86-GR', stockEquip('86-GR')), { auto: true, tcs: 10 }); v.place(x, z, h, kmh / KMH); return v; };
// 速さを保つアクセル（車ごとの簡単な P 制御。ハンドルはまっすぐ）
const drive = (c, kmh) => { c.input = { throttle: Math.max(0, Math.min(1, (kmh / KMH - c.vu) * 0.5 + 0.3)), brake: 0, steer: 0 }; };
function run(name, A, B, vA, vB, { wall = null, T = 3 } = {}) {
  const h0 = B.h; let t = 0, hitT = null, w0 = null, maxB = 0, maxW = 0, J = 0;
  while (t < T + 0.5) {
    drive(A, vA); if (B) drive(B, vB);
    A.step(dt); if (B) B.step(dt);
    let j = 0;
    if (wall) j = resolveWalls(B, wall); else j = collideCars(A, B);
    if (j > 0 && hitT == null) hitT = t;
    J += j;
    if (hitT != null && w0 == null && t > hitT + 0.05) w0 = B.w;
    if (hitT != null) { maxB = Math.max(maxB, Math.abs(Math.atan2(B.vv, B.vu))); maxW = Math.max(maxW, Math.abs(B.w)); }
    t += dt;
    if (hitT != null && t > hitT + T) break;
  }
  let dh = (B.h - h0) * 57.3;
  console.log(`${name.padEnd(26)} 接触 ${hitT == null ? 'なし' : hitT.toFixed(2) + 's'}  力積 ${(J / B.m * KMH).toFixed(1)}km/h相当  直後のヨー ${((w0 ?? 0) * 57.3).toFixed(0)}°/s  最大ヨー ${(maxW * 57.3).toFixed(0)}°/s  最大すべり角 ${(maxB * 57.3).toFixed(0)}°  向きの変化 ${dh.toFixed(0)}°  ${maxB > 0.6 ? 'スピン' : ''}`);
}
// 車の進行方向は +z（h=0）
const S = 100;
run('追突（真後ろ・差15km/h）', mk(0, -6, 0, S + 15), mk(0, 0, 0, S), S + 15, S);
run('追突（0.6m ずれ・差15km/h）', mk(0.6, -6, 0, S + 15), mk(0, 0, 0, S), S + 15, S);
run('追突（1.2m ずれ・差15km/h）', mk(1.2, -6, 0, S + 15), mk(0, 0, 0, S), S + 15, S);
run('追突（0.6m ずれ・差40km/h）', mk(0.6, -6, 0, S + 40), mk(0, 0, 0, S), S + 40, S);
// 横からの接触：並走していて A がこちらへ寄る（2°の角度）
run('横から寄せる（並走・2°）', mk(-2.2, 0.5, 0.035, S), mk(0, 0, 0, S), S, S);
run('横から寄せる（後ろ半分・3°）', mk(-2.2, -2.2, 0.052, S + 5), mk(0, 0, 0, S), S + 5, S);
// 壁をこする：右側の壁に 5°・10°で当たる（z 方向に伸びる直線の道、幅 ±5m）
const wall = new Corridor([{ ax: 0, az: -50, bx: 0, bz: 2000, hw: 5 }], 20);
const A0 = mk(0, -1000, 0, 0);
for (const deg of [3, 5, 10]) run(`壁（右・${deg}°・${S}km/h）`, mk(0, -2000, 0, 0), mk(2.5, 0, -deg / 57.3, S), 0, S, { wall });
