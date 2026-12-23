// 本編の短縮版（第6段階 C1〜C6）のテスト：node tools/story_short_test.mjs
//   - 始められる話・第五部の S501・S503 に短縮版があり、統合・削除した話にはあらすじ（1行）だけ
//   - 短縮版の台詞は全文の段落そのまま（話者は全文から写す。全文に無い台詞・順番の入れ替わりは NG）
//   - 走行の回：preUntil の一文が走行前の本文に残る。走行前の本文の有無が全文と同じ
//   - 残す伏線（C6）
//   - 字数（部ごと）と読む時間（自動送り「ふつう」）。全体で 8,000〜10,500字
//   - 古いセーブ：統合・削除した話の記録（fillSkippedEQ・save.js の repairState）、次の話、部の関門
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { EVENT_QUESTS } = await import('../src/data/eventquests.js');
const { EXTRA_QUESTS } = await import('../src/data/story_extra.js');
const { EQ_SETUP, EQ_SKIP, eqParas, fillSkippedEQ } = await import('../src/data/eventquest_setup.js');
const { EQ_ORDER, EQ_PART, PART_EQ, partGates } = await import('../src/data/storyparts.js');
const { speakersOf } = await import('../src/data/portraits.js');
const { STORY_SHORT, storyView, shortSpeakers, isSaid, readSec } = await import('../src/data/story_short.js');
const SEASON = await import('../src/data/season_scenes.js');
const { repairState, newGameState } = await import('../src/save.js');

let fail = 0;
const ng = (m) => { console.log('NG', m); fail++; };
const ok = (c, m) => { if (!c) ng(m); };

// story.js の EQS と同じ形（bridge を差し込んだ全文・走行前の段落の数・目的の上書き）
const EQ = {};
for (const e of [...EVENT_QUESTS, ...EXTRA_QUESTS]) { const S = EQ_SETUP[e.id] || {}; const { paras, pre } = eqParas(e, S); EQ[e.id] = { ...e, ...S, paras, pre }; }
for (const e of Object.values(EQ)) { e.before = []; e.after = []; }
for (const [id, host] of Object.entries(EQ_SKIP)) if (EQ_SETUP[id].merge) (EQ_ORDER.indexOf(id) < EQ_ORDER.indexOf(host) ? EQ[host].before : EQ[host].after).push(EQ[id]);
EQ.S501 = SEASON.SUZUKA_PRE; EQ.S503 = SEASON.NOA_ENTRY;
const PLAY = [...EQ_ORDER.filter((id) => !EQ_SKIP[id]), 'S501', 'S503'];
const view = (id, full) => storyView(EQ[id], speakersOf, { before: EQ[id].before || [], after: EQ[id].after || [], full });

// 1. 短縮版・あらすじの有無
for (const id of PLAY) {
  const T = STORY_SHORT[id];
  if (!T?.paras?.length) { ng(`${id}: 短縮版が無い`); continue; }
  if (EQ[id].drive && !Array.isArray(T.pre)) ng(`${id}: 走行の回なのに pre（走行前の本文）が無い`);
  if (!EQ[id].drive && T.pre) ng(`${id}: 走行の無い話に pre`);
}
for (const id of Object.keys(EQ_SKIP)) {
  const T = STORY_SHORT[id];
  ok(T && !T.paras && !T.pre, `${id}: 統合・削除した話に本文がある`);
  ok(T?.summary && T.summary.length >= 20 && T.summary.length <= 50, `${id}: あらすじが1行（20〜50字）でない（${T?.summary?.length}字）`);
}
for (const id of Object.keys(STORY_SHORT)) ok(PLAY.includes(id) || EQ_SKIP[id], `${id}: 本編に無い話の短縮版`);

// 2. 台詞は全文のまま・話者は全文と同じ・順番も同じ
let lines = 0, linesFull = 0;
for (const id of PLAY) {
  if (!STORY_SHORT[id]?.paras) continue;
  const F = view(id, true), V = view(id, false);
  const miss = [];
  const srcs = [...(EQ[id].before || []), EQ[id], ...(EQ[id].after || [])].map((x) => ({ paras: x.paras, spk: speakersOf(x) }));
  shortSpeakers(V.paras, srcs, miss);
  for (const p of miss) ng(`${id}: 全文に無い台詞「${p.slice(0, 30)}」`);
  // 順番：短縮版の台詞が、全文の中で前から順に見つかる
  let at = -1;
  for (const p of V.paras.filter(isSaid)) { const k = F.paras.indexOf(p, at + 1); if (k < 0 && !miss.includes(p)) ng(`${id}: 台詞の順番が全文と違う「${p.slice(0, 24)}」`); else at = k; }
  // 話者：短縮版の台詞の話者 = 全文の同じ段落の話者
  const usedF = new Set();
  V.paras.forEach((p, i) => {
    if (!isSaid(p)) return;
    const k = F.paras.findIndex((q, j) => !usedF.has(j) && q === p);
    if (k < 0) return;
    usedF.add(k);
    if (V.spk[i].id !== F.spk[k].id || V.spk[i].face !== F.spk[k].face) ng(`${id}: 話者が全文と違う「${p.slice(0, 24)}」 ${V.spk[i].id} ≠ ${F.spk[k].id}`);
  });
  ok(V.spk.length === V.paras.length && F.spk.length === F.paras.length, `${id}: 話者の数が段落と合わない`);
  lines += V.paras.filter(isSaid).length; linesFull += F.paras.filter(isSaid).length;
  // 3. 走行の区切り
  if (EQ[id].drive) {
    const S = EQ_SETUP[id];
    if (S.preUntil && !V.paras.slice(0, V.pre).some((p) => p.includes(S.preUntil))) ng(`${id}: preUntil「${S.preUntil}」が短縮版の走行前に無い`);
    if (!!V.pre !== !!F.pre) ng(`${id}: 走行前の本文の有無が全文（${F.pre}段落）と短縮版（${V.pre}段落）で違う`);
    if (V.pre >= V.paras.length) ng(`${id}: 走行のあとの本文が無い`);
  }
  // 全文：統合した話の段落をすべてつなぐ
  const nFull = srcs.reduce((a, s) => a + s.paras.length, 0);
  ok(F.paras.length === nFull, `${id}: 全文の段落の数が合わない`);
}

// 4. 残す伏線（C6）
const has = (id, s) => view(id, false).paras.some((p) => p.includes(s));
const FORESHADOW = [
  ['EQ002', '「お前、じゃない。あたしはゼロ」', '「お前、じゃない」（EQ003 → EQ027）'], ['EQ027', '「お前、じゃない。あたしはゼロ」', '「お前、じゃない」の回収'],
  ['EQ013', '絵空事', '「絵空事」（カナタ）'], ['EQ034', '絵空事', '「絵空事」（再面談）'], ['S503', '絵空事', '「絵空事」の回収（ノア）'],
  ['EQ017', '二台目の費用と担当者', 'ノートの空欄・二台目'], ['EQ017', '空白', 'ノートの空欄'], ['S503', 'あの空欄', 'ノートの空欄の回収'], ['S503', '二台目', '二台目の車の回収'],
  ['EQ016', '両方参戦', '二台目の車（ゼロの冗談）'], ['S503', '両方優勝', '二台目の車（ゼロ）'],
  ['EQ002', '片っ端からブチ抜いて', 'チーム名の由来'], ['EQ018', '片っ端から抜いて', 'チーム名の由来の回収'],
  ['EQ028', 'タイマー', '五人の写真'], ['EQ034', 'タイマーに間に合わなかったカナタ', '五人の写真の回収'],
];
for (const [id, s, what] of FORESHADOW) ok(has(id, s), `${id}: 伏線「${what}」（${s}）が短縮版に無い`);

// 5. 字数・読む時間
const partOf = (id) => EQ_PART[id] || 5;
const tot = {}, totF = {}, secS = {}, secF = {};
for (const id of PLAY) {
  const V = view(id, false), F = view(id, true), p = partOf(id);
  tot[p] = (tot[p] || 0) + V.paras.join('').length; totF[p] = (totF[p] || 0) + F.paras.join('').length;
  secS[p] = (secS[p] || 0) + readSec(V.paras); secF[p] = (secF[p] || 0) + readSec(F.paras);
}
// 全文には、回想でしか読まない削除した話も足す（元の量）
for (const id of Object.keys(EQ_SKIP)) if (EQ_SETUP[id].cut) { const p = partOf(id); totF[p] += EQ[id].paras.join('').length; secF[p] += readSec(EQ[id].paras); }
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const mm = (s) => `${(s / 60).toFixed(1)}分`;
for (const p of Object.keys(tot)) console.log(`第${'一二三四五'[p - 1]}部：${totF[p]}字 → ${tot[p]}字（${Math.round(100 * (tot[p] / totF[p] - 1))}%）　読む時間（ふつう）${mm(secF[p])} → ${mm(secS[p])}`);
const T = sum(tot), TF = sum(totF);
console.log(`合計：${TF}字 → ${T}字（${Math.round(100 * (T / TF - 1))}%）　読む時間 ${mm(sum(secF))} → ${mm(sum(secS))}　話数 ${EQ_ORDER.length + 2} → ${PLAY.length}　台詞の段落 ${linesFull} → ${lines}`);
if (process.argv.includes('-v')) for (const id of PLAY) console.log(`  ${id} ${view(id, true).paras.join('').length} → ${view(id, false).paras.join('').length}字`);
ok(T >= 8000 && T <= 10500, `短縮版の合計 ${T}字（8,000〜10,500字に）`);

// 6. 古いセーブ
const firstPlay = (L) => EQ_ORDER.find((id) => !EQ_SKIP[id] && !L[id]);
const upTo = (last) => Object.fromEntries(EQ_ORDER.slice(0, EQ_ORDER.indexOf(last) + 1).map((id) => [id, '2026-01-01T00:00:00Z']));
{ // EQ002 まで（EQ003 の手前で止まっていた）→ EQ003・EQ004 が完了になり、次は EQ005
  const st = { eq: { log: upTo('EQ002') } };
  const f = fillSkippedEQ(st);
  ok(f.join() === 'EQ003,EQ004' && firstPlay(st.eq.log) === 'EQ005', `EQ003 の手前のセーブ：${f.join()}／次 ${firstPlay(st.eq.log)}`);
}
{ // EQ003 まで読んで EQ004 の手前 → EQ004 が完了、次は EQ005
  const st = { eq: { log: upTo('EQ003') } };
  ok(fillSkippedEQ(st).join() === 'EQ004' && firstPlay(st.eq.log) === 'EQ005', 'EQ004 の手前のセーブ → 次は EQ005');
}
{ // EQ011 まで（EQ012 の手前）→ 次は EQ013（EQ012 は EQ013 の走行の前に読む）。EQ013 を完了すると EQ012 も完了
  const st = { eq: { log: upTo('EQ011') } };
  ok(!fillSkippedEQ(st).length && firstPlay(st.eq.log) === 'EQ013', 'EQ012 の手前のセーブ → 次は EQ013');
  st.eq.log.EQ013 = 'x'; ok(fillSkippedEQ(st).join() === 'EQ012', 'EQ013 の完了で EQ012 も完了');
}
{ // 第二部の始められる話を全部完了 → 関門（全部の話が完了）を越える
  const st = { ...newGameState(), defeated: { zero: 1 }, eq: { log: Object.fromEntries(PART_EQ[2].filter((id) => !EQ_SKIP[id]).map((id) => [id, 'x'])) } };
  ok(!partGates(st)[1], '（確認）統合・削除した話の記録が無いと第二部の関門は越えない');
  fillSkippedEQ(st);
  ok(partGates(st)[1], '始められる話を全部完了すると第二部の関門を越える');
}
{ // 最後まで進んだセーブは変わらない。走行の途中（objId）も残る
  const L = upTo('EQ034'), st = { eq: { log: { ...L }, objId: 'EQ030' } };
  ok(!fillSkippedEQ(st).length && JSON.stringify(st.eq.log) === JSON.stringify(L) && st.eq.objId === 'EQ030', '最後まで進んだセーブは変わらない');
}
{ // 読み込み（save.js の repairState）：EQ028 まで（EQ029 の手前）→ EQ029 が完了
  const st = { ...newGameState(), eq: { log: upTo('EQ028') } };
  repairState(st);
  ok(st.eq.log.EQ029 === st.eq.log.EQ028 && firstPlay(st.eq.log) === 'EQ030', 'セーブの読み込みで EQ029 が完了になり、次は EQ030');
  const s0 = newGameState(); repairState(s0); ok(!s0.eq?.log || !Object.keys(s0.eq.log).length, '新しいゲームには記録を足さない');
}

if (fail) { console.log(`${fail} 件 NG`); process.exit(1); }
console.log('OK');
