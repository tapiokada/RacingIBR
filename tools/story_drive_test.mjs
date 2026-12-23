// 本編の「走る話」の割合と、読むだけの話の連続を測る（B17・#44）：node tools/story_drive_test.mjs
//   基準（第6段階 C2・C3 から）：始められる話（統合・削除した話 EQ_SKIP を除く）のうち、走る話 50%以上・読むだけの話が3話以上続かない。
//   走行回の設定（preUntil・コース・街の経路）も確かめる。統合した話は統合先の話と同じ場所で読む
//   短い走行の課題（drive.goal。第5段階 B17）：足した6話（EQ005・EQ008・EQ011・S301・EQ019・EQ032）に課題があり、説明の一文があり、
//   ゆるい条件（ふつうに走れば通る例）で成功・失敗の例で失敗になる
import { EVENT_QUESTS } from '../src/data/eventquests.js';
import { EXTRA_QUESTS } from '../src/data/story_extra.js';
import { EQ_SETUP, EQ_SPOTS, EQ_SKIP, eqParas, goalText, goalCheck } from '../src/data/eventquest_setup.js';
import { EQ_ORDER, EQ_PART } from '../src/data/storyparts.js';
import { LAYOUTS, TOUGE_LAYOUTS } from '../src/data/map.js';
import { CARS } from '../src/data/cars.js';
import { townRoute, questLimit } from '../src/modes/quest.js';

const BY = Object.fromEntries([...EVENT_QUESTS, ...EXTRA_QUESTS].map((e) => [e.id, e]));
const L = new Set([...LAYOUTS, ...TOUGE_LAYOUTS].map((l) => l.key));
let fail = 0;
const ng = (m) => { console.log('NG', m); fail++; };
const drive = (id) => !!EQ_SETUP[id]?.drive;
const PLAY = EQ_ORDER.filter((id) => !EQ_SKIP[id]); // 始められる話
const n = PLAY.filter(drive).length;
let run = 0, maxRun = 0, runAt = '';
for (const id of PLAY) { if (drive(id)) run = 0; else if (++run > maxRun) { maxRun = run; runAt = id; } }
console.log(`走る話 ${n}/${PLAY.length}（${(100 * n / PLAY.length).toFixed(1)}%）　読むだけの話の最長の連続 ${maxRun}話（${runAt} まで）　（統合・削除 ${EQ_ORDER.length - PLAY.length}話）`);
console.log('並び：' + EQ_ORDER.map((id) => `${id}${EQ_SKIP[id] ? (EQ_SETUP[id].cut ? '×' : '→') : drive(id) ? '●' : '・'}`).join(' '));
for (const p of [2, 3, 4]) { const ids = PLAY.filter((id) => EQ_PART[id] === p); console.log(`  第${p}部 ${ids.filter(drive).length}/${ids.length}`); }
if (n / PLAY.length < 0.5) ng('走る話が 50% 未満');
if (maxRun >= 3) ng('読むだけの話が3話以上続く');
for (const [id, host] of Object.entries(EQ_SKIP)) {
  if (!EQ_ORDER.includes(id) || !PLAY.includes(host)) { ng(`${id}: 一緒に完了する話 ${host} が始められる話でない`); continue; }
  if (EQ_SETUP[id].drive) ng(`${id}: 走行のある話は統合・削除できない`);
  if (EQ_PART[id] !== EQ_PART[host]) ng(`${id}: ${host} と部が違う`);
  // 統合：隣の話（間に始められる話が無い）。削除：前の始められる話
  const a = EQ_ORDER.indexOf(id), b = EQ_ORDER.indexOf(host), between = EQ_ORDER.slice(Math.min(a, b) + 1, Math.max(a, b)).filter((x) => PLAY.includes(x));
  if (between.length) ng(`${id}: ${host} との間に始められる話がある（${between.join('・')}）`);
  if (EQ_SETUP[id].cut && b > a) ng(`${id}: 削除した話は前の話と一緒に完了する`);
  if (EQ_SETUP[id].merge && EQ_SETUP[id].at !== EQ_SETUP[host].at && EQ_SPOTS[EQ_SETUP[id].at].area !== EQ_SPOTS[EQ_SETUP[host].at].area) ng(`${id}: 統合先 ${host} と場所のエリアが違う`);
  if (EQ_SETUP[id].milestone) ng(`${id}: チームの記録は統合先へ`);
}
for (const id of EQ_ORDER) {
  const S = EQ_SETUP[id], e = BY[id];
  if (!e) { ng(`${id}: 本文が無い`); continue; }
  if (!S || !EQ_SPOTS[S.at]) ng(`${id}: 開始の場所が無い`);
  let r;
  try { r = eqParas(e, S); } catch (err) { ng(err.message); continue; }
  if (r.paras.length !== e.paras.length + (S.bridge?.pre?.length || 0) + (S.bridge?.post?.length || 0)) ng(`${id}: 段落の数が合わない`);
  if (!S.drive) { if (S.bridge) ng(`${id}: 走行の無い話に bridge`); continue; }
  const d = S.drive;
  if (S.bridge && r.pre < 1) ng(`${id}: 走行前の本文が無い`);
  if (d.kind === 'street') {
    const rt = townRoute(d.area, d.from, d.to);
    if (!rt) { ng(`${id}: 街の経路が無い`); continue; }
    const lim = questLimit(rt.dist, d);
    const v = rt.dist / lim * 3.6;
    console.log(`  ${id} 街の走行 ${d.from}→${d.to} ${(rt.dist / 1000).toFixed(2)}km 制限 ${lim}秒（平均 ${v.toFixed(0)}km/h で間に合う）`);
    if (v > 30) ng(`${id}: 制限時間がきつい（平均 ${v.toFixed(0)}km/h）`);
  } else if (!L.has(d.layout)) ng(`${id}: コース ${d.layout} が無い`);
  if (d.car && !CARS[d.car]) ng(`${id}: 車 ${d.car} が無い`);
  if (!(S.reward > 0)) ng(`${id}: 報酬が無い`);
}
// 短い走行の課題（B17）
const SHORT = ['EQ005', 'EQ008', 'EQ011', 'S301', 'EQ019', 'EQ032'];
const kinds = new Set();
for (const id of SHORT) {
  const g = EQ_SETUP[id]?.drive?.goal;
  if (!g) { ng(`${id}: 課題（drive.goal）が無い`); continue; }
  kinds.add(g.type);
  const txt = goalText(g);
  if (!txt) ng(`${id}: 課題の一文が無い`);
  if (/完走で成功/.test(EQ_SETUP[id].objective)) ng(`${id}: 目的が「完走で成功」のまま`);
  // 成功の例（ふつうのペース）と失敗の例
  const good = { consist: { laps: [78.9, 74.3], hits: [0, 0] }, lap: { laps: [86.5, 84.0, 85.2], hits: [0, 0, 0] }, clean: { laps: [74, 73], hits: [2, 0] }, hits: { hitsTotal: 1 } }[g.type];
  const bad = { consist: { laps: [84.5, 73.1], hits: [0, 0] }, lap: { laps: [99, 98.5, 97], hits: [0, 0, 0] }, clean: { laps: [74, 73], hits: [1, 1] }, hits: { hitsTotal: 3 } }[g.type];
  if (g.type === 'clean' && !g.laps) good.hits = [0, 0];
  const a = goalCheck(g, good), b = goalCheck(g, bad);
  console.log(`  ${id} 課題「${txt}」　成功の例：${a.ok ? '○' : '×'} ${a.msg}　失敗の例：${b.ok ? '○' : '×'} ${b.msg}`);
  if (!a.ok) ng(`${id}: ふつうに走った例で失敗になる（${a.msg}）`);
  if (b.ok) ng(`${id}: 失敗の例で成功になる（${b.msg}）`);
}
if (kinds.size < 3) ng(`課題の種類が少ない（${[...kinds].join('・')}）`);
if (fail) { console.log(`${fail} 件 NG`); process.exit(1); }
console.log('OK');
