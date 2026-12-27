// コースの角の見つけ方・左右の向き・柵の矢印の置き方（data/courseTurns.js・render/courseArrows.js）と、狭いコースの決まり
import YK from '../src/data/yokohama.js';
import { courseTurns, nextTurn, turnWord } from '../src/data/courseTurns.js';
import { arrowBoards } from '../src/render/courseArrows.js';
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath } from '../src/physics/track.js';
import { courseWidth, wideNames } from '../src/data/courseWidth.js';
import { CITY_FEATURES } from '../src/data/cityFeatures.js';
import { chaseWin, gridLat } from '../src/data/rivalmeta.js';
let bad = 0; const ok = (c, t) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${t}`); if (!c) bad++; };
{ // 北（−z）へ走って東（+x）へ：右。画面と同じ向き
  const sq = [[0, 0], [0, -100], [100, -100], [100, 0]], T = courseTurns(sq);
  ok(T.length === 4 && T.every((t) => t.ang > 60), `四角を時計回り：右が4つ（${T.map((t) => t.ang.toFixed(0)).join('・')}）`);
  const a = nextTurn(T, 50, 1), b = nextTurn(T, 50, -1); ok(a.ang > 0 && a.dist < 55 && turnWord(a.ang) === '右' && b.ang < 0 && turnWord(b.ang) === '左', '逆走では左');
}
for (const L of LAYOUTS.filter((l) => /^yk_/.test(l.key))) {
  const p = getCoursePath(L), B = arrowBoards(p), T = new Set(B.map((b) => b.turn)); let side = 0, face = 0, off = 0, gap = 0;
  for (const b of B) {
    const t = b.turn, i0 = p.posAt((t.s - 14 + p.length) % p.length).i, i1 = p.posAt((t.e + 14) % p.length).i;
    const r = p.tx[i1] * -p.tz[i0] + p.tz[i1] * p.tx[i0]; if (Math.abs(t.ang) < 150 && (r > 0) !== b.right) side++; // 出口の向きは、入口から見て右か左か（コースの線だけで確かめる）
    if (b.nx * (p.x[i0] - b.x) + b.nz * (p.z[i0] - b.z) <= 0) face++; // 手前から表が見える
    p.corridor.levelY = b.y - 0.75; const q = p.corridor.query(b.x, b.z); if (q.d > 0.1 || q.d < -0.6) off++; // 壁の内側の面
    const e = p.project(b.x, b.z, -1); if (Math.abs(e.lat) < 1.3) gap++;
  }
  const sharp = courseTurns(Array.from({ length: p.n }, (_, i) => [p.x[i], p.z[i]]), { minAng: 55, maxR: 34 }).length;
  ok(!side && !face && !off && !gap && B.length < 110 && T.size >= sharp * 0.7, `${L.key.padEnd(16)} 角 ${T.size}/${sharp}・矢印 ${B.length}枚（${B.length * 4}三角形）　向き違い ${side}・裏 ${face}・壁から外れ ${off}・道の中 ${gap}`);
}
// スタートの線（順走・逆走とも同じ）：前後 100m がまっすぐ（向きの変化 8°以内）・列の 30m 手前から先 60m まで半幅 4m 以上（元町は道が狭いので、前後 60m がまっすぐ・2台の並ぶ所の半幅 4m 以上。広い所は高架下の交差点だけ）・交差点の中でない
for (const L of LAYOUTS.filter((l) => /^yk_/.test(l.key))) {
  const p = getCoursePath(L), N = p.length, h0 = p.posAt(0, 0).h, dev = (s) => { const h = p.posAt((s + N) % N, 0).h; return Math.abs(Math.atan2(Math.sin(h - h0), Math.cos(h - h0))) * 57.3; };
  const f = /motomachi/.test(L.key), Z = f ? 60 : 100, [z0, z1] = f ? [-14, 6] : [-30, 60];
  let turn = 0, hw = 99, up = 0; for (let s = -Z; s <= Z; s += 2) turn = Math.max(turn, dev(s)); for (let s = z0; s <= z1; s += 2) { const i = p.posAt((s + N) % N, 0).i; hw = Math.min(hw, p.hw[i]); up = Math.max(up, Math.abs(p.y[i] - p.y[p.posAt((s + 4 + N) % N, 0).i]) / 4); }
  const c = p.posAt(0, 0); let cross = 0; // 線を横切る道（向きが 30°以上ちがい、8m 以内）
  for (const R of YK.roads) for (let i = 1; i < R.p.length; i++) { const a = R.p[i - 1], b = R.p[i], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, t = Math.max(0, Math.min(1, ((c.x - a[0]) * dx + (c.z - a[1]) * dz) / l / l)), s = Math.abs((dx * Math.sin(h0) + dz * Math.cos(h0)) / l); if (s < 0.86 && l > 0.5 && Math.hypot(a[0] + dx * t - c.x, a[1] + dz * t - c.z) < 8 && Math.abs((a[4] || 0) - p.y[0]) < 3) cross++; }
  ok(turn <= 8 && hw >= 4 && (f || !cross) && up < (f ? 0.055 : 0.05), `${L.key.padEnd(16)} スタート (${c.x.toFixed(0)},${c.z.toFixed(0)}) 前後${Z}mの曲がり ${turn.toFixed(1)}°・半幅 ${hw.toFixed(1)}m・交差する道 ${cross}・勾配 ${(up * 100).toFixed(1)}%`);
}
// コースの半幅の中に、壁（コースの仕切り・分離帯・建物側の縁）が 0.6m を超えて食い込まない（食い込むと、線の上を走る AI が毎周あたる）
for (const L of LAYOUTS.filter((l) => /^yk_/.test(l.key))) {
  const p = getCoursePath(L); let w = 0, at = null;
  for (let s = 0; s < p.length; s += 1.5) { const q = p.posAt(s, 0), h = p.hw[q.i]; for (const sd of [-1, 1]) { let f = 0; for (let t = 0; t <= h; t += 0.1) { const e = p.posAt(s, t * sd); p.corridor.levelY = p.y[q.i]; if (p.corridor.query(e.x, e.z).d > 0) break; f = t; } if (h - f > w) { w = h - f; at = [Math.round(q.x), Math.round(q.z), f.toFixed(1), h.toFixed(1)]; } } }
  ok(w <= 0.6, `${L.key.padEnd(16)} 半幅の中への壁の食い込み 最大 ${w.toFixed(2)}m（${at?.slice(0, 2)}：中心から ${at?.[2]}m・半幅 ${at?.[3]}m）`);
}
// 走れる幅は 1m につき 0.07m までしか変わらない
for (const [id, P] of Object.entries(YK.courses)) { let m = 0; P.forEach((q, i) => { const r = P[(i + 1) % P.length]; m = Math.max(m, Math.abs(r[2] - q[2]) / (Math.hypot(r[0] - q[0], r[1] - q[1]) || 1)); }); ok(m <= 0.07, `${id.padEnd(10)} 幅の変わり方 最大 ${m.toFixed(3)} m/m`); }
const M = getCoursePath(LAYOUTS.find((l) => l.key === 'yk_motomachi_f')), W = courseWidth(M), n = wideNames('yokohama', M);
ok(W.tight && n.length > 0, `元町：狭いコース（中央値 ${W.mid.toFixed(1)}m）・広い所 ${n.map((x) => `${x.name} ${x.len}m`).join('・')}`);
ok(LAYOUTS.filter((l) => /^yk_/.test(l.key) && courseWidth(getCoursePath(l)).tight).every((l) => /motomachi/.test(l.key)), 'ほかの南横浜のコースは狭いコースではない');
for (const L of LAYOUTS.filter((l) => /^yk_/.test(l.key))) { // 並んで出る 2 台（幅 1.9m まで）が、互いに・道の縁と重ならない
  const p = getCoursePath(L), a = gridLat(p.hw[0]); let d = -9; for (const s of [-11, -9, -7]) for (const e of [-1, 1]) { const q = p.posAt((s + p.length) % p.length, e * (a + 0.95)); p.corridor.levelY = p.y[q.i]; d = Math.max(d, p.corridor.query(q.x, q.z).d); }
  ok(a * 2 >= 1.95 && d < 0, `${L.key.padEnd(16)} 並んで出る：横の間隔 ${(a * 2).toFixed(2)}m・縁まで ${(-d).toFixed(2)}m`);
}
ok(chaseWin(-39) && chaseWin(5) && !chaseWin(-41), '追走勝負：40m 以内・抜いたら勝ち');
ok(!Object.values(CITY_FEATURES.amagasaki).some(Boolean) && Object.values(YK.courses).length > 0, '尼崎は変えない');
console.log(bad ? `${bad} FAIL` : 'all ok'); process.exit(bad ? 1 : 0);
