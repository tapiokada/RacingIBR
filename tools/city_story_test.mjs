// 南横浜・尼崎のストーリー（店・ライバル・依頼・名所・関西遠征・セーブ）：node tools/city_story_test.mjs（約70秒）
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
const { CityLife } = await import('../src/modes/cityStory.js');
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
    // 名所案内は「急がない」依頼なので、45km/h でも余るように上限を広く取る
    // 制限時間はゲームと同じ計算（ナビの道のり）。走る時間も、ナビの道のりが最短より長い分だけ伸ばして比べる
    const r = driveQuest(q, STYLE.normal), D = Object.assign(Object.create(CityLife.prototype), { area: a }).route(q).dist, lim = r && Q.questLimit(D, q), nt = r && r.t * Math.max(1, D / r.dist);
    ok(r?.done && r.hits < 2.5, `${q.id}：ふつうの運転（65km/h まで）で着く（${(r.dist / 1000).toFixed(1)}km・${r.t.toFixed(0)}秒・壁 ${r.hits.toFixed(1)}秒）`);
    ok(lim > nt * 1.12 && lim < nt * (q.type === 'tour' ? 1.85 : 1.65), `${q.id}：制限時間 ${lim}秒は、ふつうの運転（${(D / 1000).toFixed(2)}km・${nt.toFixed(0)}秒）の ${(lim / nt).toFixed(2)}倍`);
    ok([q.start, ...(q.stops || [q.goal])].every((p) => citySpot(a, p).clear >= 1.4), `${q.id}：依頼主・目的地の場所が道の中`);
    ok(q.goal.label && q.success && q.fail && q.intro.length >= 3 && q.reward >= 200000 && q.reward <= 550000, `${q.id}：台詞・報酬`);
  }
  // 報酬：失敗は 0、成功は基本の 0.6 倍以上
  for (const q of L.filter((x) => x.type !== 'battle')) { const w = Q.questReward(q, { ok: true, remain: 15, gauge: 80, hits: 0 }).money, f = Q.questReward(q, { ok: false, reason: '時間切れ' }).money; ok(f === 0 && w >= q.reward * 0.6 && w <= q.reward * 1.4, `${q.id}：報酬 ¥${w.toLocaleString()}`); }
}

// ---- 依頼の始めの位置：向きで道のりが大きく変わる依頼は、決まった場所・向きから始める ----
{
  const { cityGraph } = await import('../src/ui/cityNav.js');
  const len = (q, flip) => { const p = citySpot(q.area, { ...q.start, flip }); return cityGraph(q.area).route({ x: p.x, z: p.z, y: p.y, h: p.h }, citySpot(q.area, (q.stops || [q.goal])[0])).len; };
  for (const q of QUESTS.filter((x) => AREAS2.includes(x.area) && x.type !== 'battle')) {
    const a = len(q, !!q.start.flip), b = len(q, !q.start.flip);
    if (q.start.fixed) ok(a < b, `${q.id}：決まった向きのほうが近い（${a.toFixed(0)}m。逆向きは ${b.toFixed(0)}m）`);
    else ok(q.type === 'tour' || Math.max(a, b) < Math.min(a, b) * 1.25, `${q.id}：どちらを向いていても道のりはあまり変わらない（${a.toFixed(0)}m・${b.toFixed(0)}m）`);
  }
  const q = QUESTS.find((x) => x.id === 'a_deliv_tako'), car = { x: 190, z: -230, h: 3, vu: 9 }, on = () => { throw new Error('RESET の表示は出さない'); };
  const s = { resetPose: null, onReset: on, resetPlayer() { const p = this.resetPose(); this.onReset && this.onReset(); Object.assign(car, { x: p.x, z: p.z, h: p.h, vu: 0 }); } };
  CityLife.prototype.placeAtStart.call({ h: { session: s }, area: 'amagasaki' }, q); const p = citySpot('amagasaki', q.start);
  ok(car.x === p.x && car.z === p.z && car.h === p.h && car.vu === 0 && s.onReset === on && s.resetPose === null, `${q.id}：引き受けると決まった場所に置く（${car.x.toFixed(0)}, ${car.z.toFixed(0)}）。リセットの動きは元のまま`);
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
  ok(K.kansaiGoal(st, 'amagasaki').includes('コテツより前') && K.KANSAI_SCENES.K403.objective.includes('コテツより前') && !JSON.stringify([K.KANSAI_SCENES.K403, K.KANSAI_SCENES.K404]).includes('優勝'), `目標・場面の条件が同じ：${K.kansaiGoal(st, 'amagasaki')}`);
  const part = SP.storyPart(st), f0 = T.fund;
  ok(K.kansaiAid(st, { win: true }) === 0, '契約の前は援助なし');
  ok(K.kansaiContract(st) === K.KANSAI_FUND && T.fund === f0 + K.KANSAI_FUND && K.kansaiContract(st) === 0, `契約：契約金 ¥${K.KANSAI_FUND.toLocaleString()}（1回だけ）`);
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

// ---- 招待レース（相手の速さ・顔ぶれ・記録） ----
{
  const { kansaiField, kansaiMatch, raceAdvice } = await import('../src/data/kansaiRace.js'), { kansaiResult, kansaiInvite } = await import('../src/modes/kansai.js'), { race, BUILDS } = await import('./kansai_race.mjs'), { PART_BY_ID } = await import('../src/data/parts.js');
  for (const n of [1, 2, 9]) { const F = kansaiField(n); ok(F.length === 7 && new Set(F).size === 7 && F.includes(K.KANSAI_BOSS) && F.every((id) => RIVAL_BY_ID[id].area === 'amagasaki'), `招待レースの相手（${n}回目）：全員 尼崎の走り屋（${F.map((id) => RIVAL_BY_ID[id].name).join('・')}）`); }
  // 目安の範囲：道を実測の幅にして SAKABE のラップが約1割遅くなったので、前の 160〜215 秒と同じ速さの車の範囲（1.11倍）にした
  for (const lap of [178, 198, 222, 238]) { const M = kansaiMatch(kansaiField(1), lap), v = Object.values(M).map((x) => x.lap); ok(Math.abs(M.am_kotetsu.lap / lap - 1) < 0.005 && Math.min(...v) === M.am_kotetsu.lap && Math.max(...v) < lap * 1.27, `自分の目安 ${lap}秒 → コテツ ${M.am_kotetsu.lap.toFixed(1)}秒（いちばん速い）・最後尾 ${Math.max(...v).toFixed(1)}秒`); }
  { const a = kansaiMatch(kansaiField(1), 180, 200).am_kotetsu.lap; ok(a > 181 && a < 200, `初めての受付から 20秒速くしても、コテツは ${(200 - a).toFixed(1)}秒しか速くならない`); }
  const lo = race(BUILDS[0], 0.9, 1), hi = race(BUILDS[0], 0.95, 1);
  ok(lo.pos > lo.boss && hi.pos < hi.boss, `${BUILDS[0][0]}：腕前 0.90 は ${lo.pos}位（コテツ ${lo.boss}位・${lo.gap.toFixed(1)}秒）、0.95 は ${hi.pos}位（${hi.gap.toFixed(1)}秒）`);
  const T = raceAdvice({ sum: [0.2, 3.4, 0.5], best: 210, ref: 201, kinds: [{ bend: 0.2, straight: 600 }, { bend: 0.6, straight: 200 }, { bend: 0.2, straight: 500 }], names: ['潮江', '塚口', '若王寺'], equipped: { tire: 'tire_street', suspension: 'sus_stock' }, parts: PART_BY_ID });
  ok(T.length === 3 && /S2（塚口/.test(T[0]) && T[0].includes('3.4秒') && T[1].includes('+9.0秒') && T[2].includes('ハイグリップ'), `負けたときの助言：${T.join(' ／ ')}`);
  // 勝った時点で記録・オートセーブ（つづきは尼崎。街に戻ると契約の場面）
  globalThis.document ||= { createElement: () => ({ style: {}, classList: { add() {} }, append() {}, appendChild() {}, setAttribute() {}, addEventListener() {} }), createTextNode: (t) => t };
  const st = mk(4, { area: 'west' }); K.kansaiState(st).step = 3; mem.clear();
  const rows = ['player', K.KANSAI_BOSS].map((id, i) => ({ e: { id }, o: { finish: 400 + i, laps: [], tr: { sectors: [] } } }));
  kansaiInvite(st, 201); kansaiResult(st, { pos: 1, rows, equipped: {} }, 201, { x: 237, z: 840, h: 0, y: 0 });
  const A = S.loadSlot('auto');
  ok(st.kansai.won && A?.kansai.won && A.area === 'amagasaki' && st.area === 'west' && K.kansaiScene(A, 'amagasaki') === 'K404', 'ゴールした時点で記録とオートセーブ → 続きは尼崎で契約の場面');
  ok(K.kansaiContract(A) && A.owned[K.KANSAI_PART] === 1, '契約：限定パーツを受け取る');
}

// ---- 依頼の接触（実際の速度変化・0.5秒に1回） ----
{
  const { QUEST_RULES } = await import('../src/data/quests.js');
  const run = (type, hits, sec = 1.2) => { // hits：[時刻, 当たる前の速さ, 速度の変化]。フレームごとの接触
    const q = QUESTS.find((x) => x.type === type), car = { vu: 0, w: 0, x: 0, z: 0, speed: 0 }, e = { car }, R = Object.create(Q.QuestRunner.prototype);
    Object.assign(R, { g: {}, q, o: { entry: e, goal: { x: 9999, z: 0 } }, T: Q.QUEST_TYPES[type], rule: QUEST_RULES[type], t: 0, limit: 999, gauge: 100, hits: 0, prevV: 0, brake: 0, chatCool: { hit: 9, lat: 9, brake: 9, over: 9 }, idleT: 99, hitT: 0, hitDv: 0, bubbleT: 0, chat() {} });
    for (let t = 0; t < sec; t += 1 / 60) { for (const h of hits) if (Math.abs(t - h[0]) < 1 / 120) { e.impact = h[1]; e.impactDv = h[2]; } R.update(1 / 60); }
    return R;
  };
  const graze = run('tour', [[0.1, 10.6, 0.28]]), rub = run('tour', Array.from({ length: 60 }, (_, i) => [0.1 + i / 60, 10.6, 0.2])), head = run('tour', [[0.1, 10.6, 10]]), late = run('delivery', [[0.1, 10, 0.2], [0.2, 10, 8]]);
  ok(graze.gauge > 95 && graze.gauge < 100 && graze.hits === 1, `38km/h で壁にかする（1km/h 落ちる）：ごきげん 100 → ${graze.gauge.toFixed(0)}（前は 58）`);
  ok(rub.hits <= 3 && rub.gauge > 90, `1秒こすり続ける：${rub.hits}回に数えて ${rub.gauge.toFixed(0)}`);
  ok(head.gauge < 60, `正面から 38km/h で当たる：${head.gauge.toFixed(0)}（今までと同じくらい重い）`);
  ok(late.gauge < 65 && late.hits === 1, `かすった直後に強く当たる：強い方で数える（荷物 ${late.gauge.toFixed(0)}）`);
}

// ---- 依頼の道案内：止まるまで消えない ----
{
  const { CityNav } = await import('../src/ui/cityNav.js');
  const drive = (hold) => { const a = 'amagasaki', p = citySpot(a, CITY_POIS[a][0]), r = cityRoute(a, START[a], p), N = new CityNav(a); N.setTarget({ x: p.x, z: p.z, label: 'x', hold }); let ev = null, lost = null; const S0 = r.pts[0]; N.update({ x: S0.x, z: S0.z, h: 0, y: S0.y ?? 0 }, 1 / 60); for (const q of N.route.pts.map(([x, z]) => ({ x, z }))) { /* ナビの道順どおりに走る */ const d = Math.hypot(q.x - p.x, q.z - p.z); ev = N.update({ x: q.x, z: q.z, h: 0, y: q.y ?? 0 }, 1 / 60) || ev; if (!N.active && lost == null) lost = d; } N.update({ x: p.x, z: p.z, h: 0, y: 0 }, 1 / 60); return { N, ev, lost }; };
  const a = drive(12), b = drive(0);
  ok(a.N.active && a.N.here && a.lost == null && a.ev !== 'arrive', '依頼の間：目的地の枠の中（12m）でも案内が出たまま「ここで停車」');
  ok(!b.N.active && b.ev === 'arrive', '行き先ナビ：着いたら終わる（今まで通り）');
}

// ---- 3連敗の手がかり・締めの目標・行き先の一覧 ----
{
  const { rivalHint } = await import('../src/data/hints.js'), src = CITY_BATTLE.openEncounter.toString(), st = mk(4), CG = await import('../src/data/cityGoals.js'), { CityLife } = await import('../src/modes/cityStory.js');
  const { noteBattle } = await import('../src/data/hints.js'), r = RIVAL_BY_ID.am_hachi;
  for (let i = 0; i < 3; i++) noteBattle(st, r.id, 'lose');
  ok(/hintBox/.test(src) && rivalHint(st, r, S.activeCar(st), { layoutKey: 'ama_shioe_short_f' })?.n === 3, '3連敗すると、街の遭遇の画面にも手がかりが出る');
  for (const G of CG.CITY_GOALS) ok(!G.done(st), `${G.id}：まだ達成していない`);
  for (const x of ALL_RIVALS) if (['yokohama', 'amagasaki'].includes(x.area)) st.defeated[x.id] = 1;
  st.quests ||= { posted: [], done: {}, t: 9 }; for (const q of QUESTS) st.quests.done[q.id] = 1;
  const m0 = st.money, got = []; for (const a of AREAS2) for (let G; (G = CG.nextCityGoal(st, a));) { CG.takeCityGoal(st, G); got.push(G.id); }
  ok(got.length === 4 && st.money - m0 === CG.CITY_GOALS.reduce((x, G) => x + G.money, 0) && st.owned.brk_bayside === 1, `締めの目標 4つ：合計 ¥${(st.money - m0).toLocaleString()}・限定パーツ（1回ずつ）`);
  TT.checkTitles(st); ok(['s_yokohama', 's_amagasaki', 's_errand'].every((id) => TT.hasTitle(st, id)), '称号「横浜最速」「アマの看板」「港町の何でも屋」');
  for (const X of Object.values(CG.CITY_SCENES)) { const miss = SPEAKERS[X.id].filter(([t]) => !X.paras.some((p) => p.includes(t))); ok(!miss.length && X.paras.length >= 12, `${X.id}「${X.title}」：話者の指定が本文と合う${miss.map((x) => x[0])}`); }
  mem.clear(); CS.resetSights();
  const L = Object.create(CityLife.prototype); Object.assign(L, { h: { quest: null, game: { story: st } }, story: true, area: 'amagasaki', kMarker: { x: 1, z: 2 }, qMarkers: [{ q: QUESTS.find((q) => q.area === 'amagasaki'), x: 3, z: 4 }], sights: SIGHTS.amagasaki.map((s) => ({ ...s, name: sightName('amagasaki', s) })) });
  ok(L.jobs().length === 2 && /受付/.test(L.jobs()[0].label), `行き先の一覧：${L.jobs().map((j) => j.label).join('・')}`);
  const nm = L.sights[1].name; ok(L.maskPlace({ label: nm, x: 0, z: 0 }).label === '？？？', '行き先の「名所」：まだの所は名前を伏せてヒントだけ'); CS.markSight('amagasaki', L.sights[1].id); ok(L.maskPlace({ label: nm }).label === nm, '見つけた所は名前が出る');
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
