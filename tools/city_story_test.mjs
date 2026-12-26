// 南横浜・尼崎のストーリー（店・ライバル・依頼・名所・関西遠征・セーブ）：node tools/city_story_test.mjs（約20秒）
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const S = await import('../src/save.js');
const { TitleMode } = await import('../src/modes/title.js');
const { YokoFreeMode, YOKO_SPOTS, YOKO_STORY_SPOT } = await import('../src/modes/yokofree.js');
const { AmaFreeMode, AMA_SPOTS, amaAreaItem } = await import('../src/modes/amafree.js');
const SP = await import('../src/data/storyparts.js');
const { AMAGASAKI_RIVALS, RIVAL_BY_ID, ALL_RIVALS } = await import('../src/data/rivals.js');
const { pickEntrants } = await import('../src/data/races.js');
const { REF_TIMES } = await import('../src/data/reftimes.js');
const { QUESTS, QUEST_RIVALS } = await import('../src/data/quests.js');
const Q = await import('../src/modes/quest.js');
const { LAYOUTS } = await import('../src/data/map.js');
const { CITY_POIS, SIGHTS, SIGHT_R, SIGHT_PRIZE, SIGHT_N, sightName, sightPlace, sightAnchor } = await import('../src/data/cityPoi.js');
const CS = await import('../src/modes/citySights.js');
const { citySpot, cityRoute, cityCorridor } = await import('../src/modes/cityRoute.js');
const K = await import('../src/data/kansai.js');
const { SPEAKERS } = await import('../src/data/speakers.js');
const { logTeamEvent } = await import('../src/modes/teamui.js');
const { teamState, FUND_GOAL } = await import('../src/data/team.js');
const TT = await import('../src/data/titles.js');
const { goalInfo } = await import('../src/modes/common.js');
const { cityTracks, CITY_BATTLE } = await import('../src/modes/cityStory.js');
const { driveQuest, driveRoute, STYLE } = await import('./city_drive.mjs');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const AREAS2 = ['yokohama', 'amagasaki'], START = { yokohama: YOKO_SPOTS[YOKO_STORY_SPOT], amagasaki: AMA_SPOTS[0] };

// 第 n 部のセーブを作る
function mk(part, o = {}) {
  const st = S.newGameState(), log = {};
  st.defeated = { zero: 1, kanata: 1, minato: 1, gou: 1 }; st.wins = 20;
  for (const p of [2, 3, 4]) if (part > p) for (const id of SP.PART_EQ[p]) log[id] = 'x';
  st.eq = { log }; st.prog = { v: 2, clues: {}, legacy: {}, seenPart: part };
  st.licenses = { granted: part > 3 ? { B: 'x', A: 'x' } : part > 2 ? { B: 'x' } : {}, tests: {} };
  if (part > 4) { const T = teamState(st); T.fund = FUND_GOAL; T.fundReached = true; }
  return Object.assign(st, o);
}
const g0 = (st) => { const g = { story: st, mode: null, audio: { beep() {} }, settings: {}, transition: (f) => f(), setMode: (m) => { g.mode = m; } }; return g; };

// ---- 解放（第四部の始まり） ----
ok(SP.storyPart(mk(3)) === 3 && !SP.areaOpen(mk(3), 'amagasaki') && amaAreaItem(g0(mk(3)))[0].disabled, '第三部まで：尼崎は閉じている（エリア切り替えでは選べない）');
for (const p of [4, 5]) ok(SP.storyPart(mk(p)) === p && SP.areaOpen(mk(p), 'amagasaki') && !amaAreaItem(g0(mk(p)))[0].disabled, `第${p}部：尼崎へ行ける`);

// ---- ライバル（D2） ----
{
  const st = mk(4), open = () => AMAGASAKI_RIVALS.filter((r) => SP.rivalOpen(st, r));
  const steps = [open().length];
  ok(open().length >= 2, `尼崎に着いたとき ${open().length}人が流している（${open().map((r) => r.name).join('・')}）`);
  for (let k = 0; k < 20 && AMAGASAKI_RIVALS.some((r) => !st.defeated[r.id]); k++) { const n = open().find((r) => !st.defeated[r.id]); if (!n) break; st.defeated[n.id] = 1; steps.push(open().length); }
  ok(AMAGASAKI_RIVALS.length === 8 && AMAGASAKI_RIVALS.every((r) => st.defeated[r.id]), `1人ずつ勝っていくと 8人全員と戦える（開いた数 ${steps.join('→')}）`);
  ok(steps.every((n, i) => !i || n - steps[i - 1] <= 3), '一度に出てくるのは 3人まで');
  ok(!AMAGASAKI_RIVALS.some((r) => SP.rivalOpen(mk(3), r)), '第三部までは出てこない');
  ok(cityTracks('amagasaki').length === 6 && cityTracks('yokohama').length === 12, 'バトルのコース：尼崎 6（3コースの順走・逆走）・南横浜 12');
  ok(AMAGASAKI_RIVALS.every((r) => r.lines.meet && r.lines.win && r.lines.lose && r.reward > 0 && Number.isFinite(r.calm) && REF_TIMES.ama_sakabe_f[r.id]), '台詞・賞金・安定性・SAKABE の参考ラップがそろっている');
  ok(!pickEntrants('A', 20, 3, { key: 'tsukuba_2000' }).some((id) => RIVAL_BY_ID[id].area === 'amagasaki'), '東京のサーキットのレースには尼崎のライバルは出ない');
}

// コースの外から入ったとき：流す線を計算しながら走り、数秒で最初のライバルが出る（計算が 3 秒に1回しか進まず、2分以上出なかったことがある）
for (const a of ['yokohama', 'amagasaki']) {
  const T = cityTracks(a)[0].path, q = T.posAt(300, 0), { RIVAL_METHODS } = await import('../src/modes/rivalbattle.js');
  let made = 0; const orig = RIVAL_METHODS.spawnRival; RIVAL_METHODS.spawnRival = () => { made++; };
  const h = Object.create(CITY_BATTLE, { rivalTrack: { value: () => T } }); Object.assign(h, { game: { world: { corridor: cityCorridor(a) } }, spawnT: 0, x: q.x });
  let t = 0; for (; t < 60 && !made; t += 1 / 60) { if ((h.spawnT -= 1 / 60) <= 0) { h.spawnT = 3; h.spawnRival(); } h.cruiseWork(); }
  RIVAL_METHODS.spawnRival = orig;
  ok(made && t < 5, `${a}：コースに入って ${t.toFixed(1)}秒でライバルが出る`);
}

// ---- 店（D1） ----
for (const a of AREAS2) {
  const P = CITY_POIS[a], near = P.filter((p) => { const s = citySpot(a, p), r = cityRoute(a, START[a], s); p.R = r; p.S = s; return r && r.dist < 600; });
  ok(near.some((p) => p.type === 'gs') && near.some((p) => p.type === 'shop'), `${a}：出発地点から道のり 600m 以内に GS・ショップ（${P.map((p) => `${p.name} ${p.R ? Math.round(p.R.dist) : '--'}m`).join('・')}）`);
  ok(P.every((p) => p.R && p.S.clear >= 1.4 && p.S.hw >= 3.5), `${a}：止まる場所が道の中（縁まで ${P.map((p) => p.S.clear.toFixed(1)).join('・')}m）・道の半幅 3.5m 以上`);
}

// ---- 依頼（D3） ----
for (const a of AREAS2) {
  const L = QUESTS.filter((q) => q.area === a), st = mk(4);
  ok(L.length === 4 && new Set(L.map((q) => q.type)).size === 4, `${a}：依頼 4件・種類がすべて違う（${L.map((q) => Q.QUEST_TYPES[q.type].name).join('・')}）`);
  for (const r of ALL_RIVALS) if (['yokohama', 'amagasaki'].includes(r.area)) st.defeated[r.id] = 1;
  ok(L.every((q) => Q.questAvailable(st, q)) && !L.some((q) => Q.questAvailable(mk(2), q)), `${a}：行けるようになってから届き、ライバルに勝つと全部届く`);
  const s4 = mk(4); ok(L.some((q) => Q.questAvailable(s4, q)), `${a}：第四部の始めに届く依頼がある（${L.filter((q) => Q.questAvailable(s4, q)).length}件）`);
  for (const q of L) {
    if (q.type === 'battle') { ok(QUEST_RIVALS[q.rival] && LAYOUTS.some((l) => l.key === q.layout && l.area === a), `${q.id}：相手とコースがある`); continue; }
    const r = driveQuest(q, STYLE.normal), lim = r && Q.questLimit(r.dist, q);
    ok(r?.done && r.hits < 2.5, `${q.id}：ふつうの運転（65km/h まで）で着く（${(r.dist / 1000).toFixed(1)}km・${r.t.toFixed(0)}秒・壁 ${r.hits.toFixed(1)}秒）`);
    ok(lim > r.t * 1.12 && lim < r.t * 1.65, `${q.id}：制限時間 ${lim}秒は、ふつうの運転の ${(lim / r.t).toFixed(2)}倍`);
    ok([q.start, ...(q.stops || [q.goal])].every((p) => citySpot(a, p).clear >= 1.4), `${q.id}：依頼主・目的地の場所が道の中`);
    ok(q.goal.label && q.success && q.fail && q.intro.length >= 3 && q.reward >= 100000 && q.reward <= 300000, `${q.id}：台詞・報酬`);
  }
  // 報酬：失敗は 0、成功は基本の 0.6 倍以上
  for (const q of L.filter((x) => x.type !== 'battle')) { const w = Q.questReward(q, { ok: true, remain: 15, gauge: 80, hits: 0 }).money, f = Q.questReward(q, { ok: false, reason: '時間切れ' }).money; ok(f === 0 && w >= q.reward * 0.6 && w <= q.reward * 1.4, `${q.id}：報酬 ¥${w.toLocaleString()}`); }
}

// ---- 名所めぐり（D4） ----
{
  mem.clear(); CS.resetSights();
  const st = mk(4), memorial = { x: -294, z: -116 }; // 追悼の場所：対象にしない・近くに名所を置かない
  for (const a of AREAS2) {
    const L = SIGHTS[a].map((s) => ({ ...s, ...citySpot(a, sightAnchor(a, s)), pl: sightPlace(a, s) }));
    ok(L.every((s) => s.pl && sightName(a, s) && cityRoute(a, START[a], s) && s.clear >= 1.2), `${a}：名所 ${L.length}か所に名前があり、道でたどり着ける`);
    ok(new Set(L.map((s) => s.place)).size === L.length && L.every((s, i) => L.every((t, j) => i === j || Math.hypot(s.x - t.x, s.z - t.z) > SIGHT_R)), `${a}：名所どうしが重ならない`);
    if (a === 'amagasaki') ok(L.every((s) => s.place !== 'inori' && Math.hypot(s.x - memorial.x, s.z - memorial.z) > 300), '尼崎：追悼の場所は対象にしない（300m 以上離れている）');
    ok(CS.sightPrize(st, a) === 0, `${a}：見つける前は賞金なし`);
    ok(!CS.sightAt(L, { x: L[0].x, z: L[0].z, speed: 80 / 3.6 }, CS.seenSights()), `${a}：時速80kmで通り過ぎると記録しない`);
    L.forEach((s, k) => { const h = CS.sightAt(L, { x: s.x + 8, z: s.z, speed: 40 / 3.6 }, CS.seenSights()); if (h?.id !== s.id) ok(false, `${s.id}：通っても見つからない（${h?.id}）`); else { const r = CS.markSight(a, s.id, k % 2 ? st : null); if (r.n !== k + 1) ok(false, `${s.id}：数が合わない`); } }); // 半分は PRACTICE で見つけたことにする
    ok(CS.sightPrize(st, a) === SIGHT_PRIZE[a] && CS.sightPrize(st, a) === 0, `${a}：全部まわると賞金 ¥${SIGHT_PRIZE[a].toLocaleString()}（1回だけ）`);
  }
  CS.syncSights(st);
  ok(Object.keys(st.sights).length === SIGHT_N && CS.sightsDone(st) === SIGHT_N, `PRACTICE で見つけた分もストーリーに入る（${SIGHT_N}か所）`);
  TT.checkTitles(st); ok(TT.hasTitle(st, 's_sights'), '全部まわると特別称号「街を知る者」');
  mem.clear(); CS.resetSights(); CS.syncSights(st); ok(Object.keys(CS.seenSights()).length === SIGHT_N, '別の端末：セーブの記録から戻る');
  ok(!JSON.stringify([SIGHTS, QUESTS.filter((q) => q.area === 'amagasaki'), K.KANSAI_SCENES]).includes('福知山線'), '福知山線に触れた文が無い');
}

// ---- 第四部「関西遠征」（D5） ----
{
  const st = mk(4), T = teamState(st); T.fund = 1000000; T.open = true;
  const read = (id) => { st.kansai.step = Math.max(st.kansai.step, K.KANSAI_STEP[id]); };
  ok(K.kansaiScene(mk(3), 'west') === null, '第三部までは招待が来ない');
  ok(K.kansaiScene(st, 'west') === 'K401', '第四部に入ると、街で招待の場面'); read('K401');
  ok(K.kansaiScene(st, 'west') === null && /尼崎へ/.test(K.kansaiGoal(st, 'west')), `目標：${K.kansaiGoal(st, 'west')}`);
  ok(K.kansaiScene(st, 'amagasaki') === 'K402', '尼崎に着くと到着の場面'); read('K402');
  ok(goalInfo(st, { area: 'amagasaki', entries: [] }).t.startsWith('本編'), '本編の目標はそのまま出る');
  for (const [i, id] of ['am_hachi', 'am_nagi', 'am_genzo'].entries()) { ok(K.kansaiScene(st, 'amagasaki') === null && K.kansaiGoal(st, 'amagasaki').includes(`${i}/3`), `${i}勝：${K.kansaiGoal(st, 'amagasaki')}`); st.defeated[id] = 1; }
  ok(K.kansaiScene(st, 'amagasaki') === 'K403', '3勝で招待レースの場面'); read('K403');
  const E = pickEntrants('B', 20, 1, { key: K.KANSAI_RACE, withId: K.KANSAI_BOSS });
  ok(E.length === 7 && E.includes(K.KANSAI_BOSS), '招待レース：コテツを入れて 7台（自分と 8台）');
  const part = SP.storyPart(st), f0 = T.fund;
  ok(K.kansaiAid(st, { win: true }) === 0, '契約の前は援助なし');
  ok(K.kansaiContract(st) === K.KANSAI_FUND && T.fund === f0 + K.KANSAI_FUND && K.kansaiContract(st) === 0, `優勝：契約金 ¥${K.KANSAI_FUND.toLocaleString()}（1回だけ）`);
  ok(SP.storyPart(st) === part && K.kansaiGoal(st, 'west') === null, '本編の部は変わらない・寄り道の目標は消える');
  const G = g0(st); let f = T.fund; const line = () => T.inbox.at(-1)?.lines.some((l) => l.includes(K.KANSAI_SPONSOR));
  logTeamEvent(G, { kind: 'battle', win: false, how: 'finish', gap: 10, pen: 0, rival: 'x', rid: 'gou' }); const lost = T.fund - f;
  logTeamEvent(G, { kind: 'battle', win: true, how: 'finish', gap: 10, pen: 0, rival: 'x', rid: 'gou' });
  ok(lost === 0 && line() && T.fund - f >= K.KANSAI_AID.pay, `勝つと援助 ¥${K.KANSAI_AID.pay.toLocaleString()}（知らせに出る）、負けは無し`);
  let sum = K.KANSAI_AID.pay; for (let i = 0; i < 100; i++) sum += K.kansaiAid(st, { win: true });
  ok(sum === K.KANSAI_AID.pay * K.KANSAI_AID.max, `援助は合計 ¥${sum.toLocaleString()} まで`);
  ok((sum + K.KANSAI_FUND) / FUND_GOAL < 0.1, `契約金と援助を合わせて参戦資金の ${(100 * (sum + K.KANSAI_FUND) / FUND_GOAL).toFixed(0)}%（関門を崩さない）`);
  for (const [id, X] of Object.entries(K.KANSAI_SCENES)) {
    const miss = (SPEAKERS[id] || []).filter(([t]) => !X.paras.some((p) => p.includes(t)));
    ok(X.paras.length >= 15 && X.tag && SPEAKERS[id] && !miss.length, `${id}「${X.title}」：話者の指定が本文と合う${miss.length ? `（${miss.map((x) => x[0])}）` : ''}`);
  }
  const s6 = mk(5); ok(K.kansaiScene(s6, 'west') === 'K401', '第四部を過ぎたセーブでも、あとから始められる');
}

// ---- セーブと再開・古いセーブ ----
{
  const resume = (st) => { mem.clear(); S.saveGame(st, 1); const g = g0(null); TitleMode.prototype.startStory.call({ game: g }, S.loadSlot(1)); return g.mode; };
  for (const [a, M] of [['yokohama', YokoFreeMode], ['amagasaki', AmaFreeMode]]) {
    const p = citySpot(a, CITY_POIS[a][0]), st = mk(4, { area: a, pos: { x: p.x, z: p.z, h: p.h, y: p.y, area: a } });
    const m = resume(st);
    ok(m instanceof M && m.opts.story && Math.hypot(m.opts.pose.x - p.x, m.opts.pose.z - p.z) < 0.01, `${a}：GS のセーブから、同じ街の同じ場所で再開`);
    mem.clear(); st.pos = { x: 1, z: 1, h: 0, area: 'west' }; S.autoSave(st);
    const g = g0(null); TitleMode.prototype.startStory.call({ game: g }, S.loadSlot('auto'));
    ok(g.mode instanceof M && !g.mode.opts.pose && g.mode.opts.spot != null, `${a}：オートセーブ（場所なし）は街の入口から`);
  }
  // 以前のセーブ：足した項目が無い
  const old = mk(5); delete old.kansai; delete old.sights; delete old.sightPrize; delete old.quests; old.pos = null; old.area = 'west';
  const L = S.repairState(JSON.parse(JSON.stringify(old)));
  ok(K.kansaiState(L).step === 0 && CS.sightsDone(L) === 0 && Q.postedQuests(L, 'amagasaki').length === 0 && L.money === old.money, '以前のセーブ（項目なし）でも読める・始められる');
  ok(resume(mk(4, { pos: null, area: 'west' })).constructor.name === 'TownMode', '街（西池袋）の再開は今まで通り');
}
// 街のいちばん外の出発地点から店まで、実際の車で着く
{ const a = 'amagasaki', r = driveRoute(a, START[a], CITY_POIS[a][0], STYLE.normal); ok(r.done, `尼崎：駅前から GS まで走って着く（${r.t.toFixed(0)}秒）`); }
console.log(fails ? `${fails} FAIL` : 'all ok');
process.exit(fails ? 1 : 0);
