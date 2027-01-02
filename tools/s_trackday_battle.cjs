// 走行会の SP バトル：OUT=<dir> SCRIPT=tools/s_trackday_battle.cjs node tools/smoke.cjs
// 走り出し → パッシング → 自動走行（残り時間が止まる）→ ウィンドウ → 負け → 勝ち（戦利品）→ 記録されない周 → 1人で走る → 終了
module.exports = async (pg, OUT) => {
  let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
  const ev = (f, a) => pg.evaluate(f, a), step = (t) => ev((t) => window.__dbg.game.debugStep(t), t), shot = (n) => pg.screenshot({ path: `${OUT}/${n}.png` });
  const st = () => ev(() => { const m = window.__dbg.game.mode, b = m.bt; return { mode: m.constructor.name, phase: b?.phase || null, spP: b?.spP, spR: b?.spR, remain: m.remain, rivals: m.session.entries.filter((e) => e.rival).length, score: { ...m.score }, laps: m.tracker.laps.length, auto: !!m.P.ai, dlg: !!m.dialog, state: m.state }; });
  const begin = (key, o = {}) => ev(async ({ key, o }) => {
    const g = window.__dbg.game, M = window.__dbgModes, s = (g.story = M.newGameState()); s.wins = o.wins ?? 9; s.money = 1e7; if (o.solo) s.trackdaySolo = true;
    for (const id of ['minato', 'yuuri', 'riku', 'souma', 'jin', 'reina', 'gou', 'kyou']) s.defeated[id] = 0;
    g.setMode(new M.TrackDayMode(g, { layout: window.__dbgMap.LAYOUTS.find((l) => l.key === key), returnPos: { x: 0, z: 0, h: 0, area: 'west' }, townMode: M.TownMode }));
    await new Promise((r) => setTimeout(r, 300));
    return g.mode.session.entries.filter((e) => e.rival).map((e) => `${e.rival.name}(${e.rating})`).join('・') + `　自分 ${g.mode.P.car.spec.rating}`;
  }, { key, o });
  const pass = () => ev(() => { const g = window.__dbg.game, m = g.mode, e = m.session.entries.find((x) => x.rival && !(x.cool > 0)); if (!e) return 'いない'; const q = m.path.project(e.car.x, e.car.z, -1), p = m.path.posAt(q.s - 22, 0); m.P.car.place(p.x, p.z, p.h, e.car.speed, m.path.y?.[p.i] ?? null); m.tracker.prevS = null; g.input.pressed.add?.('x'); const h = g.input.hit.bind(g.input); let once = 1; g.input.hit = (a) => (a === 'flash' && once ? (once = 0, true) : h(a)); return e.rival.name; });
  const pick = (t) => ev((t) => { const i = [...document.querySelectorAll('.screen.dialog .menu .item, .screen.dialog .menu > *')].find((x) => x.textContent.includes(t)); i?.click(); return !!i; }, t);

  // カウントダウンが終わってバトルが始まる瞬間まで進める（始まったあとの時間で結果が変わらないように）
  const toRace = async () => { for (let k = 0; k < 100 && (await st()).phase !== 'race'; k++) await step(0.1); };
  console.log(await begin('tsukuba_2000')); await step(1);
  let s = await st(); ok(s.rivals === 3, `ライバルが3台いる（${s.rivals}）`); await shot('td_run');
  console.log('相手', await pass()); await step(0.5); s = await st(); ok(s.phase === 'auto' && s.auto, 'パッシングで自動走行になる');
  await step(3.5); s = await st(); const r0 = s.remain; ok(s.phase === 'dialog' && s.dlg, '申し込みのウィンドウが出る'); await shot('td_encounter');
  await pick('バトルする'); await step(3); s = await st(); ok(Math.abs(s.remain - r0) < 0.05, '自動走行の間は残り時間が止まる');
  await toRace(); s = await st(); ok(s.phase === 'race' && !s.auto, 'バトルが始まり、操作が戻る'); { const g = await ev(() => window.__dbg.game.mode.bt.gap); ok(g < 0 && g > -20, `始まりの差は 20m 以内（ふだん 7〜9m。ヘアピンの途中では 16m ほど）（${g.toFixed(1)}m）`); } await shot('td_battle');
  await ev(() => { const m = window.__dbg.game.mode; m.session.readPlayerInput = () => { if (!m.P.ai) m.P.car.input = { throttle: 0.25, brake: 0, steer: 0 }; }; });
  for (let k = 0; k < 40 && (await st()).phase === 'race'; k++) await step(3);
  s = await st(); ok(s.score.lose === 1 && s.phase === 'result', `離されると負ける（${JSON.stringify(s.score)}）`); await shot('td_lose');
  await pick('走り続ける'); await step(0.5); s = await st(); ok(!s.phase && !s.auto, '負けたあと、走行に戻る');
  // 勝ち：自分を AI で走らせ、相手を遅くする
  for (let k = 0; k < 6 && !(await st()).phase; k++) { console.log('相手', await pass()); await step(0.5); if (!(await st()).phase) await step(4); } // 間にほかの車がいると申し込みが届かない
  await step(3); await pick('バトルする'); await toRace();
  await ev(() => { const m = window.__dbg.game.mode, ai = new window.__dbg.RaceAI(m.P.car, m.path, 1); m.session.readPlayerInput = (dt) => { if (!m.P.ai) ai.update(dt, m.session.entries.filter((e) => e !== m.P).map((e) => e.car)); }; if (m.bt) m.bt.e.ai.vmax = 14; window.__money = window.__dbg.game.story.money; });
  for (let k = 0; k < 60 && (await st()).phase === 'race'; k++) await step(3);
  s = await st(); ok(s.score.win === 1, `引き離すと勝つ（${JSON.stringify(s.score)}）`); await shot('td_win');
  ok(await ev(() => window.__dbg.game.story.money > window.__money), '賞金が入る');
  await ev(() => document.querySelector('.screen.dialog.result .menu .item, .screen.dialog.result .menu > *')?.click()); await step(0.5);
  ok(await ev(() => Object.keys(window.__dbg.game.story.owned || {}).length > 0), '戦利品のパーツが手に入る');
  // 自動走行の入った周は記録しない → 次のきれいな周は記録する
  await ev(() => { const m = window.__dbg.game.mode; m.setSolo(true); }); s = await st(); ok(s.rivals === 0, '「1人で走る」でライバルがいなくなる');
  await ev(() => { const m = window.__dbg.game.mode; m.autoLap = true; if (!m.tracker.started) { m.tracker.dist = 0; m.tracker.start(m.t); } });
  const n0 = (await st()).laps; let seen = false;
  for (let k = 0; k < 90; k++) { const a = await ev(() => window.__dbg.game.mode.autoLap); await step(2); const b = await ev(() => window.__dbg.game.mode.autoLap); if (a && !b) { seen = true; break; } }
  s = await st(); ok(seen && s.laps === n0, '自動走行の入った周は記録に入らない');
  for (let k = 0; k < 70 && (await st()).laps === n0; k++) await step(2);
  s = await st(); ok(s.laps === n0 + 1 && await ev(() => !!window.__dbg.game.story.trackday?.tsukuba_2000?.best), '次の周は記録される');
  await ev(() => window.__dbg.game.mode.setSolo(false)); for (let k = 0; k < 20 && !(await st()).rivals; k++) await step(3); s = await st(); ok(s.rivals > 0, `ライバルありに戻すと、また現れる（${s.rivals}台）`);
  await ev(() => window.__dbg.game.mode.pause()); await shot('td_pause'); await ev(() => { window.__dbg.game.mode.paused = false; document.querySelectorAll('.screen.dialog').forEach((d) => d.remove()); });
  await ev(() => { window.__dbg.game.mode.remain = 0.1; }); for (let k = 0; k < 70 && (await st()).state !== 'done'; k++) await step(2);
  await pg.waitForTimeout(1600); ok((await st()).state === 'done', '時間が来ると、その周で終わる'); await shot('td_end');
  for (const k of ['nring_24h', 'yk_gp_f', 'ama_sakabe_f', 'suzuka_gp']) { const t = await begin(k, { wins: 30 }); await step(3); s = await st(); ok(s.rivals === 3 || (k === 'nring_24h' && s.rivals >= 1), `${k}：${t}`); }
  console.log(bad ? `失敗 ${bad}` : 'すべて OK');
};
