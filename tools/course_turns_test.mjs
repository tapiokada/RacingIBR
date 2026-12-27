// コースの角の見つけ方・左右の向き・柵の矢印の置き方（data/courseTurns.js・render/courseArrows.js）と、狭いコースの決まり
import YK from '../src/data/yokohama.js';
import { courseTurns, nextTurn, turnWord } from '../src/data/courseTurns.js';
import { arrowBoards } from '../src/render/courseArrows.js';
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath } from '../src/physics/track.js';
import { courseWidth, wideNames } from '../src/data/courseWidth.js';
import { CITY_FEATURES } from '../src/data/cityFeatures.js';
import { chaseWin } from '../src/data/rivalmeta.js';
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
  const sharp = courseTurns(Array.from({ length: p.n }, (_, i) => [p.x[i], p.z[i]]), { minAng: 55, maxR: 26 }).length;
  ok(!side && !face && !off && !gap && B.length < 110 && T.size >= sharp * 0.7, `${L.key.padEnd(16)} 角 ${T.size}/${sharp}・矢印 ${B.length}枚（${B.length * 4}三角形）　向き違い ${side}・裏 ${face}・壁から外れ ${off}・道の中 ${gap}`);
}
const M = getCoursePath(LAYOUTS.find((l) => l.key === 'yk_motomachi_f')), W = courseWidth(M), n = wideNames('yokohama', M);
ok(W.tight && n.length > 0, `元町：狭いコース（中央値 ${W.mid.toFixed(1)}m）・広い所 ${n.map((x) => `${x.name} ${x.len}m`).join('・')}`);
ok(LAYOUTS.filter((l) => /^yk_/.test(l.key) && courseWidth(getCoursePath(l)).tight).every((l) => /motomachi/.test(l.key)), 'ほかの南横浜のコースは狭いコースではない');
ok(chaseWin(-39) && chaseWin(5) && !chaseWin(-41), '追走勝負：40m 以内・抜いたら勝ち');
ok(!Object.values(CITY_FEATURES.amagasaki).some(Boolean) && Object.values(YK.courses).length > 0, '尼崎は変えない');
console.log(bad ? `${bad} FAIL` : 'all ok'); process.exit(bad ? 1 : 0);
