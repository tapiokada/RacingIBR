// 横浜GPコース：経路（道路網の上でたどった閉じた線）を 2m 間隔にし、万国橋の交差点（J1）〜新港の交差点（J2）の万国橋通りを
// 中央の仕切り（バリケード）で上下に分け、左（北西側）の車線を北東へ J2 を行き過ぎて 180° U ターン、右（南東側）の車線で J2 へ戻って南東へ曲がる区間を入れる。
// J1 は1周で2度通る（1度目：南から来て西の汽車道へ / 2度目：新港の外周の通りから来て北東へ）ので、2つの流れの間にもバリケードを置く。
// usage: node gp_uturn.mjs <route.json> <courses.json>
import fs from 'fs';
const [routeF, coursesF] = process.argv.slice(2);
const J1 = [-10425, 24228], J2 = [-10363, 24141], D = 34, O = 6.5; // 交差点・J2 から行き過ぎる長さ・U ターンの半径（中央から車線の中心まで）
const BAR_J1 = [-10456, 24212, -10404, 24239]; // J1 のバリケード（ユーザー指定のオレンジの線）
function rs(P, off) { P = P.slice(0, -1); const C = [...P, P[0]], L = [0]; for (let i = 1; i < C.length; i++) L.push(L[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1])); const T = L.at(-1), n = Math.round(T / 2), out = []; let j = 0;
  for (let k = 0; k < n; k++) { const s = (off + (k * T) / n) % T; while (!(L[j] <= s && s <= L[j + 1])) j = (j + 1) % (C.length - 1); const t = (s - L[j]) / (L[j + 1] - L[j] || 1); out.push([C[j][0] + (C[j + 1][0] - C[j][0]) * t, C[j][1] + (C[j + 1][1] - C[j][1]) * t]); } return out; }
const line = (a, b) => { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)), out = []; for (let k = 1; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); return out; };
const P = rs(JSON.parse(fs.readFileSync(routeF)), 90);
const nearIdx = (p, from = 0, to = P.length) => { let k = -1, bd = 1e9; for (let i = from; i < to; i++) { const d = Math.hypot(P[i][0] - p[0], P[i][1] - p[1]); if (d < bd) { bd = d; k = i; } } return k; };
const k0 = nearIdx(J1, 0, P.length / 2), k1 = nearIdx(J1, P.length / 2), k2 = nearIdx(J2, k1);
const L12 = Math.hypot(J2[0] - J1[0], J2[1] - J1[1]), ux = (J2[0] - J1[0]) / L12, uz = (J2[1] - J1[1]) / L12, Lx = uz, Lz = -ux; // 北東向き・その左（北西）
const at = (d, o) => [J1[0] + ux * d + Lx * o, J1[1] + uz * d + Lz * o];
// 2度目：外周の通りの J1 の 16m 手前から、左の車線（J1 から 8m 先）へ
const spur = [P[k1 - 8], ...line(P[k1 - 8], at(8, O))];
for (let d = 8; d <= L12 + D; d += 2) spur.push(at(d, O));
const cx = L12 + D, nA = Math.ceil((Math.PI * O) / 2);
for (let s = 1; s < nA; s++) { const th = (s / nA) * Math.PI; spur.push(at(cx + O * Math.sin(th), O * Math.cos(th))); } // 右へ 180°
for (let d = L12 + D; d >= L12; d -= 2) spur.push(at(d, -O));
spur.push(...line(at(L12, -O), P[k2 + 4]));
// 1度目：J1 の角を南西側へ切って（バリケードから離す）
const cut = [P[k0 - 6], ...line(P[k0 - 6], P[k0 + 6])];
const Q = [...P.slice(0, k0 - 6), ...cut, ...P.slice(k0 + 6, k1 - 8), ...spur, ...P.slice(k2 + 4)];
const kS = k0 - 6 + cut.length + (k1 - 8 - (k0 + 6)); // spur の始まり
const o = JSON.parse(fs.readFileSync(coursesF));
o.courses.gp = Q.map(([x, z]) => [Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
const lane0 = kS + 1 + line(P[k1 - 8], at(8, O)).length; // 左の車線の始まり
o.keep = { gp: [[lane0 + 3, kS + spur.length - line(at(L12, -O), P[k2 + 4]).length - 3]] }; // ならさない区間（車線と U ターン）
o.uturn = { gp: { at: J2, over: D, radius: O } };
const dv0 = at(4, 0), dv1 = at(L12 + D - 0.5, 0);
o.blocks = { gp: [[...BAR_J1, 0.4, 'J1'], [dv0[0], dv0[1], dv1[0], dv1[1], 0.4, 'divider']].map(([a, b, c, d, hw, n]) => [Math.round(a * 10) / 10, Math.round(b * 10) / 10, Math.round(c * 10) / 10, Math.round(d * 10) / 10, hw, n]) };
fs.writeFileSync(coursesF, JSON.stringify(o));
console.log('k0', k0, 'k1', k1, 'k2', k2, 'L12', L12.toFixed(1), 'total', Q.length, 'keep', o.keep.gp[0]);
