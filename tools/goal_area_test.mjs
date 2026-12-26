// 今の目標：本編の続きが別のエリアにあるとき、行き先のエリアと行き方が必ず出るか。node tools/goal_area_test.mjs
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const S = await import('../src/save.js');
const { EQ_SEQ, nextEQ, eqState } = await import('../src/modes/story.js');
const { goalInfo, goalHtml, goalPoi } = await import('../src/modes/common.js');
const { AREAS } = await import('../src/data/map.js');
const { CLUES, clueCount } = await import('../src/data/storyparts.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const TOWNS = ['west', 'east', 'haruna'], ALL = [...TOWNS, 'yokohama', 'amagasaki', 'c1', 'shinkan', 'shuto5', 'nring_ns'];
const car = { x: 0, z: 0, fwd: () => [0, -1], right: () => [1, 0] };
let n = 0, bad = [];
const st = S.newGameState(); st.defeated = { zero: 1 }; st.wins = 20;
st.license = { ...(st.license || {}) };
for (const eq of EQ_SEQ) {
  const x = nextEQ(st);
  if (!x || x.eq.id !== eq.id) { bad.push(`${eq.id} が次の話にならない（${x?.eq.id}）`); break; }
  for (const a of ALL) {
    const g = goalInfo(st, { area: a, entries: [] }), h = goalHtml(g, car); n++;
    const here = x.block ? TOWNS.includes(a) : eq.spot.area === a || (eq.spot.anywhere && TOWNS.includes(a));
    if (!g?.t) bad.push(`${eq.id}@${a} 目標なし`);
    else if (here && g.area) bad.push(`${eq.id}@${a} ここで始められるのに別エリア`);
    else if (!here && !g.area && !(a.startsWith('nring') && x.block)) bad.push(`${eq.id}@${a} 行き先のエリアが出ない：${g.t}`);
    if (g?.area && (!h.includes(`<b>${g.area.name}</b>`) || !/出口|行き方/.test(h))) bad.push(`${eq.id}@${a} 表示に名前か行き方がない`);
    if (!x.block && !here && g?.area?.id !== eq.spot.area) bad.push(`${eq.id}@${a} 行き先が違う`);
  }
  eqState(st).log[eq.id] = 1;
}
ok(!bad.length, `本編 ${EQ_SEQ.length}話 × ${ALL.length}エリア（${n}通り）：続きのエリアと行き方が出る${bad.length ? '\n     ' + bad.slice(0, 12).join('\n     ') : ''}`);
{ // 道でつながる街は矢印と距離、ミニマップの点
  const g = goalInfo(Object.assign(S.newGameState(), { defeated: { zero: 1 } }), { area: 'east', entries: [] }), h = goalHtml(g, car), p = goalPoi(g, car);
  ok(g.area?.id === 'west' && /出口　<b>[↑↗→↘↓↙←↖] /.test(h), `東池袋 → 西池袋：出口への矢印（${h.replace(/<[^>]+>/g, ' ').trim()}）`);
  ok(p.length === 1 && p[0].goal && p[0].label === '西池袋へ', 'ミニマップに出口の点');
}
{ // 第一部：手がかりがそろったら西池袋のゼロへ
  const s = S.newGameState(); const cl = (s.prog ||= {}); cl.clues = Object.fromEntries(CLUES.map((c) => [c.id, 1]));
  if (clueCount(s) >= 3) { const g = goalInfo(s, { area: 'east', entries: [] }); ok(g.area?.id === 'west', `第一部 手がかり${clueCount(s)}つ：西池袋へ（${g.t}）`); ok(!goalInfo(s, { area: 'west', entries: [] }).area, '西池袋では別エリアの表示なし'); }
  else ok(false, `手がかりの状態を作れない（${clueCount(s)}）`);
}
{ const g = goalInfo(S.newGameState(), { area: 'yokohama', quest: { q: { title: 'x', goal: { label: 'y' } }, goal: { x: 1, z: 1 } }, entries: [] }); ok(!g.area && g.x === 1, '依頼中は依頼の目的地が優先'); }
ok(AREAS.west.gates.length > 0, 'エリアの出口がある');
console.log(fails ? `${fails} 件 FAIL` : 'すべて合格'); process.exit(fails ? 1 : 0);
