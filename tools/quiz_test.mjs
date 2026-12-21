// 筆記試験（B-01・B-02・DPN-01）の問題のチェック：問題の数（各30問以上）・全問に正解と1行の解説があること・出題（makeQuiz）が壊れていないこと
// node tools/quiz_test.mjs
import { TESTS, QUIZ_RULES, QUIZ_FLAGS, QUIZ_NRING, FLAGS, makeQuiz, quizSize } from '../src/data/licenses.js';

let fail = 0;
const ng = (msg) => { fail++; console.log('NG', msg); };
const MIN = 30;

const quizzes = TESTS.filter((t) => t.kind === 'quiz');
if (quizzes.length !== 3) ng(`筆記試験の数 ${quizzes.length}（3のはず）`);
for (const t of quizzes) {
  const n = quizSize(t.bank);
  console.log(`${t.id} ${t.name}：${n}問（出題 ${t.count}問）`);
  if (n < MIN) ng(`${t.id} の問題が ${n}問（${MIN}問以上必要）`);
  if (n < t.count) ng(`${t.id} の問題が出題数 ${t.count} より少ない`);
}

// 文章の問題：[問題, 正解, 解説, 不正解×3]
const seen = new Set();
for (const [name, bank] of [['QUIZ_RULES', QUIZ_RULES], ['QUIZ_FLAGS', QUIZ_FLAGS], ['QUIZ_NRING', QUIZ_NRING]]) {
  bank.forEach((row, i) => {
    const [q, ok, why, ...wrong] = row;
    const where = `${name}[${i}] ${q}`;
    if (!q || !ok) ng(`${where}：問題か正解がない`);
    if (typeof why !== 'string' || why.length < 10) ng(`${where}：解説がない`);
    else if (/\n/.test(why)) ng(`${where}：解説が1行でない`);
    if (wrong.length !== 3) ng(`${where}：不正解の選択肢が ${wrong.length}（3のはず）`);
    if (new Set([ok, ...wrong]).size !== 4) ng(`${where}：選択肢が重複`);
    if (seen.has(q)) ng(`${where}：同じ問題が2回ある`);
    seen.add(q);
  });
}
// 旗の絵の問題：[名前, 描き方, 意味, 解説]
FLAGS.forEach(([name, kind, mean, why], i) => {
  if (!name || !kind || !mean) ng(`FLAGS[${i}]：名前・描き方・意味がない`);
  if (typeof why !== 'string' || why.length < 10) ng(`FLAGS[${i}] ${name}：解説がない`);
});

// 出題：何回作っても、正解の番号が正しく・解説があり・重複がない
let seed = 1;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pos = [0, 0, 0, 0];
for (const t of quizzes) {
  for (let r = 0; r < 200; r++) {
    const qs = makeQuiz(t, rand);
    if (qs.length !== t.count) { ng(`${t.id}：出題数 ${qs.length}`); break; }
    if (new Set(qs.map((q) => q.flag || q.q)).size !== qs.length) ng(`${t.id}：同じ問題が重複して出た`);
    for (const q of qs) {
      if (q.choices.length !== 4 || q.answer < 0 || q.answer > 3) ng(`${t.id}：${q.q} の正解の番号 ${q.answer}`);
      if (!q.why) ng(`${t.id}：${q.q} に解説がない`);
      pos[q.answer]++;
    }
  }
}
// 正解の位置（A〜D）が偏っていないこと（1〜4・A〜D キーで、どの位置でも同じ手間で答えられる）
const tot = pos.reduce((a, b) => a + b, 0);
console.log(`正解の位置 A〜D：${pos.map((p) => (p / tot * 100).toFixed(1) + '%').join(' ')}`);
if (pos.some((p) => Math.abs(p / tot - 0.25) > 0.03)) ng('正解の位置が偏っている');

console.log(fail ? `NG ${fail}件` : 'OK');
process.exit(fail ? 1 : 0);
