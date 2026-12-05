// 横浜GPコース：経路（道路網の上でたどった閉じた線）を 2m 間隔にし、新港の交差点（万国橋通り）で一度行き過ぎて 180° U ターンして戻る区間を入れる
// usage: node gp_uturn.mjs <route.json> <courses.json>
import fs from 'fs';
const [routeF, coursesF] = process.argv.slice(2);
const J2 = [-10363, 24141], D = 34, O = 6.5; // 交差点の中心・行き過ぎる長さ・U ターンの半径（道路の中心から片側の車線の中心まで）
function rs(P, off) { P = P.slice(0, -1); const C = [...P, P[0]], L = [0]; for (let i = 1; i < C.length; i++) L.push(L[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1])); const T = L.at(-1), n = Math.round(T / 2), out = []; let j = 0;
  for (let k = 0; k < n; k++) { const s = (off + (k * T) / n) % T; while (!(L[j] <= s && s <= L[j + 1])) j = (j + 1) % (C.length - 1); const t = (s - L[j]) / (L[j + 1] - L[j] || 1); out.push([C[j][0] + (C[j + 1][0] - C[j][0]) * t, C[j][1] + (C[j + 1][1] - C[j][1]) * t]); } return out; }
const P = rs(JSON.parse(fs.readFileSync(routeF)), 90);
let k = 0, bd = 1e9; P.forEach(([x, z], i) => { const d = Math.hypot(x - J2[0], z - J2[1]); if (d < bd) { bd = d; k = i; } });
const [jx, jz] = P[k], a = P[k - 15], l = Math.hypot(jx - a[0], jz - a[1]), ux = (jx - a[0]) / l, uz = (jz - a[1]) / l;
const Lx = uz, Lz = -ux; // 進行方向の左（x 東・z 南）
const ss = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
const spur = [];
for (let d = 0; d <= D; d += 2) { const o = O * ss(d / 14); spur.push([jx + ux * d + Lx * o, jz + uz * d + Lz * o]); } // 行き：左の車線へ寄せて行き過ぎる
const cx = jx + ux * D, cz = jz + uz * D, nA = Math.ceil((Math.PI * O) / 2);
for (let s = 1; s < nA; s++) { const th = (s / nA) * Math.PI; const c = Math.cos(th), sn = Math.sin(th); spur.push([cx + Lx * O * c + ux * O * sn, cz + Lz * O * c + uz * O * sn]); } // 右へ 180° 回る
for (let d = D; d >= 0; d -= 2) { const o = -O * ss(d / 14); spur.push([jx + ux * d + Lx * o, jz + uz * d + Lz * o]); } // 帰り：反対側の車線を交差点へ戻る
const Q = [...P.slice(0, k), ...spur, ...P.slice(k + 1)];
const o = JSON.parse(fs.readFileSync(coursesF));
o.courses.gp = Q.map(([x, z]) => [Math.round(x * 100) / 100, Math.round(z * 100) / 100]);
o.keep = { gp: [[k + 5, k + spur.length - 6]] }; // ならさない区間（U ターンの形を保つ）
o.uturn = { gp: { at: J2, over: D, radius: O } };
fs.writeFileSync(coursesF, JSON.stringify(o));
console.log('U-turn at index', k, 'dist', bd.toFixed(1), 'spur pts', spur.length, 'total', Q.length);
