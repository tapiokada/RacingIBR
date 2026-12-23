// 第6段階 H5・H7・H8 のロジックの確認（node だけで動く）
//  H5：真横の車の判定（左右・前後の重なり・ゴーストは数えない）／H7：スキールの音量・荒さ（0.8 から小さく、ピークを超えると荒く）
//  H8：周ごとの順位・ペナルティの周の記録（RaceLog）、勝った人との区間の差（sectorGaps）、順位の折れ線
// usage: node tools/review_test.mjs
import assert from 'node:assert/strict';
import { sideProximity, relPos, SIDE } from '../src/ui/radar.js';
import { squealParams, axleSlip, SQUEAL } from '../src/audio.js';
import { RaceLog, sectorGaps, sectorClock, worstSector, positionChartSvg } from '../src/ui/racereview.js';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// ---- H5 ----
// 自車：原点・h = 0（前方 = +z、右 = vehicle.js の right() = (-cos h, sin h) = (-1, 0)）
const me = { x: 0, z: 0, h: 0, self: true };
const at = (u, w, h = 0) => ({ x: -w, z: u, h }); // 自車の向きで見た前 u・右 w の位置
for (const h of [0, 1.1, -2.4, 3.0]) { // 向きを変えても同じ判定
  const self = { x: 5, z: -3, h, self: true };
  const f0 = Math.sin(h), f1 = Math.cos(h), r0 = -Math.cos(h), r1 = Math.sin(h);
  const o = { x: 5 + f0 * 2 + r0 * 3, z: -3 + f1 * 2 + r1 * 3, h };
  const p = relPos(self, o);
  ok(near(p.u, 2) && near(p.w, 3), `向き ${h}：前 2m・右 3m（${p.u.toFixed(2)}, ${p.w.toFixed(2)}）`);
}
let p = sideProximity(me, [me, at(0.5, 2.0)]);
ok(p.right === 1 && p.left === 0 && p.rightClose, `真横 2.0m（右）は右だけ・当たりそう：${JSON.stringify(p)}`);
p = sideProximity(me, [me, at(-1.5, -3.2)]);
ok(p.left > 0.3 && p.left < 1 && !p.leftClose && p.right === 0, `左 3.2m・少し後ろは左が中くらい：${p.left.toFixed(2)}`);
ok(sideProximity(me, [me, at(10, 2)]).right === 0, '前 10m は横ではない');
ok(sideProximity(me, [me, at(-7, -2)]).left === 0, '後ろ 7m は横ではない');
ok(sideProximity(me, [me, at(3, 0.3)]).right === 0 && sideProximity(me, [me, at(3, 0.3)]).left === 0, '真後ろ・真ん前（横に 0.3m）は横ではない');
ok(sideProximity(me, [me, at(0, 6)]).right === 0, '横 6m（隣の隣の車線）は光らない');
const fade = sideProximity(me, [me, at(SIDE.len + SIDE.fade * 0.5, 2)]).right;
ok(fade > 0.3 && fade < 0.7, `重なりが外れかけ（前 ${SIDE.len + SIDE.fade * 0.5}m）は薄く：${fade.toFixed(2)}`);
ok(sideProximity(me, [me, { ...at(0, 2), ghost: true }]).right === 0, 'ゴーストは数えない');
p = sideProximity(me, [me, at(0, 2.2), at(1, -3.8)]);
ok(p.right > 0.9 && p.left > 0 && p.left < p.right, `両側：右 ${p.right.toFixed(2)}・左 ${p.left.toFixed(2)}`);
ok(sideProximity(null, [at(0, 2)]).right === 0, '自車がいない（リプレイなど）ときは何もしない');

// ---- H7 ----
ok(squealParams(0.79, 20).gain === 0, '0.79 では鳴らない');
const g85 = squealParams(0.85, 20).gain, g95 = squealParams(0.95, 20).gain, g10 = squealParams(1.0, 20).gain;
ok(g85 > 0 && g95 > g85 && near(g10, SQUEAL.max * SQUEAL.pre), `0.8〜1.0 は小さく大きくなる（${g85.toFixed(3)} → ${g95.toFixed(3)} → ${g10.toFixed(3)}）`);
ok(squealParams(0.95, 20).rough === 0 && squealParams(1.3, 20).rough > 0.3, '限界の手前は荒くない、超えると荒い');
ok(squealParams(1.5, 20).freq < squealParams(1.0, 20).freq && squealParams(1.5, 20).q < squealParams(1.0, 20).q, '超えるほど低く、帯域が広い');
ok(near(squealParams(2.0, 20).gain, SQUEAL.max), 'すべりきっても上限は同じ');
ok(squealParams(1.5, 0.5).gain < 0.02, '止まりかけでは鳴らさない');
ok(squealParams(1.0, 20, 'rear').freq < squealParams(1.0, 20, 'front').freq - 300, '後輪は前輪より低い音');
ok(SQUEAL.total <= 0.18 + 1e-9, '合計の上限は以前の最大（0.18）と同じ');
const car = { wheelSlip: [1.2, 0.9, 0.4, 0.6], wheels: [{ front: true }, { front: true }, { front: false }, { front: false }], wheelLoads: [3000, 3000, 2800, 2800] };
ok(axleSlip(car)[0] === 1.2 && axleSlip(car)[1] === 0.6, '前後それぞれの最大のすべり（アンダー）');
ok(axleSlip({ ...car, wheelLoads: [0, 3000, 2800, 2800] })[0] === 0.9, '浮いている輪は数えない');
ok(axleSlip({ slip: 1.1 })[1] === 1.1, 'wheelSlip が無い車は car.slip');

// ---- H8 ----
const log = new RaceLog(['a', 'player', 'b']);
ok(log.pos.player[0] === 2 && log.pos.a[0] === 1, 'グリッドの位置が [0]');
log.lap('a', 1); log.lap('player', 2); log.lap('b', 3);
log.lap('player', 1); log.lap('a', 2);
ok(JSON.stringify(log.pos.player) === '[2,2,1]', `周ごとの順位：${JSON.stringify(log.pos.player)}`);
const pen = { list: [], warn: 0, warnMax: 3 };
log.watchPen(pen, 1); ok(log.events.length === 0, '何もなければ記録しない');
pen.warn = 1; log.watchPen(pen, 1); log.watchPen(pen, 1);
ok(log.events.length === 1 && log.events[0].kind === 'warn' && log.events[0].lap === 1, '警告は1回だけ、その周に');
pen.warn = 4; pen.list.push('走路外走行（4回目）'); log.watchPen(pen, 3);
ok(log.eventsOn(3).length === 3 && log.eventsOn(3).filter((x) => x.kind === 'pen').length === 1, `3周目：警告2・3と、4回目のペナルティ：${JSON.stringify(log.eventsOn(3))}`);
pen.list.push('接触'); log.watchPen(pen, 4);
ok(log.eventsOn(4).length === 1 && log.eventsOn(4)[0].text === '接触', '接触のペナルティは4周目に');
ok(JSON.stringify(sectorClock([[10, 20, 30], [9, 19, 29]])) === '[[10,30,60],[69,88,117]]', '区間の終わりの時刻（累積）');
const G = sectorGaps([[10.5, 20, 30.2], [9, 19.6, 29]], [[10, 20, 30], [9, 19, 29.1]]);
ok(G.length === 2 && near(G[0].gap[0], 0.5) && near(G[0].gap[2], 0.7) && near(G[1].gap[1], 1.3) && near(G[1].gap[2], 1.2), `差：${JSON.stringify(G.map((r) => r.gap.map((x) => +x.toFixed(2))))}`);
ok(near(G[0].d[2], 0.2) && near(G[1].d[1], 0.6) && near(G[1].d[2], -0.1), '区間で広がった差');
const W = worstSector(G);
ok(W.k === 1 && near(W.lost, 0.6), `いちばん失った区間 S${W.k + 1}（${W.lost.toFixed(2)}）`);
ok(sectorGaps([[10, 20, 30]], []).length === 0 && worstSector([]) === null, '相手が周を終えていなければ空');
const svg = positionChartSvg([{ name: 'A<1>', pos: [1, 1, 2], win: true }, { name: 'ME', pos: [2, 2, 1], me: true }], 2, [2]);
ok(svg.startsWith('<svg') && (svg.match(/<polyline/g) || []).length === 2 && svg.includes('A&lt;1&gt;') && svg.includes('<path'), '折れ線：2本・名前のエスケープ・ペナルティの印');

const svg2 = positionChartSvg([{ name: 'A', pos: [1, 1, 2], fin: 1, win: true }, { name: 'ME', pos: [2, 2, 1], fin: 2, me: true }], 2);
ok(svg2.includes('結果') && (svg2.match(/stroke-dasharray="4 3"/g) || []).length === 2, '結果の列（ペナルティ込みの順位）と点線');

console.log(`review_test: ${n} OK`);
