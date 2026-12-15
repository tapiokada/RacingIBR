// 本編（TEAM OVERTAKE）：解放 → 会話回 → 走行回（練習・専用バトル・TA未達・レース・最終周）→ 走行後の本文 → 次の解放、回想
module.exports = async (pg, OUT) => { try { await run(pg, OUT); } catch (e) { console.log('SCRIPT ERROR', e.message.split('\n')[0]); } };
const run = async (pg, OUT) => {
  const step = (n) => pg.evaluate((n) => window.__dbg.game.debugStep(n), n);
  const key = async (k, n = 1, w = 150) => { for (let i = 0; i < n; i++) { await pg.keyboard.press(k); await pg.waitForTimeout(w); } };
  const st = () => pg.evaluate(() => { const g = window.__dbg.game, m = g.mode; return { mode: Object.entries(window.__dbgModes).find(([, v]) => v === m.constructor)?.[0] || m.constructor.name, dlgs: document.querySelectorAll('.eq-scene').length, L: g.input.listeners.length, menus: document.querySelectorAll('.menu').length, money: g.story.money, eq: JSON.stringify({ done: Object.keys(g.story.eq?.log || {}).length, objId: g.story.eq?.objId, part: window.__dbgStory.storyPart(g.story) }), dialog: !!m.dialog, marker: m.eqMarker ? m.eqMarker.eq.id : null, prompt: m.hud?.prompt?.textContent, paras: document.querySelectorAll('.eq-p').length, info: document.querySelector('.q-info')?.textContent || '', flash: document.querySelector('.flash')?.textContent || '' }; });
  const waitMode = async (name, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await pg.evaluate((n) => window.__dbg.game.mode.constructor === window.__dbgModes[n], name)) { await pg.waitForTimeout(500); return true; } await pg.waitForTimeout(250); } console.log('TIMEOUT waiting', name); return false; };
  // 次の話が id になるセーブ（それより前の話は既読。第三部の話のため国内B・Aも取得済み）
  const town = (id, area) => pg.evaluate(([id, area]) => {
    const { game } = window.__dbg; const { TownMode, newGameState } = window.__dbgModes; const SEQ = window.__dbgStory.EQ_SEQ;
    const s = newGameState(); s.wins = 12; s.defeated = { zero: 1 }; s.eq = { log: {} }; s.money = 1000000; s.licenses = { tests: {}, granted: { B: 'x', A: 'x' } };
    for (const e of SEQ.slice(0, SEQ.findIndex((e) => e.id === id))) s.eq.log[e.id] = 'x';
    game.story = s; game.setMode(new TownMode(game, { area }));
  }, [id, area]);
  const warp = () => pg.evaluate(() => { const m = window.__dbg.game.mode, k = m.eqMarker; m.session.player.car.place(k.x, k.z, m.session.player.car.h, 0); });
  // 未解放
  await pg.evaluate(() => { const { game } = window.__dbg; const { TownMode, newGameState } = window.__dbgModes; game.story = newGameState(); game.setMode(new TownMode(game, { area: 'west' })); });
  await pg.waitForTimeout(800); await step(0.5);
  console.log('locked', JSON.stringify(await st()), JSON.stringify(await pg.evaluate(() => window.__dbgStory.eqMenuItems(window.__dbg.game, window.__dbg.game.mode, () => {}).map((i) => i.label))));
  // EQ001（会話）：マーカー → 本文 → 閉じる
  await town('EQ001', 'west'); await pg.waitForTimeout(800); await step(0.5);
  await warp(); await step(0.5);
  await pg.screenshot({ path: OUT + '/s0_marker.png' });
  console.log('eq001 marker', JSON.stringify(await st()));
  await key('Enter'); await key('Enter', 6);
  await pg.screenshot({ path: OUT + '/s1_scene.png' });
  console.log('reading', JSON.stringify(await st()));
  await key('Escape', 1, 800); // スキップ＝既読
  await pg.screenshot({ path: OUT + '/s2_end.png' });
  await key('Enter', 1, 300); await step(0.3);
  console.log('eq001 done', JSON.stringify(await st()));
  await pg.screenshot({ path: OUT + '/s3_next.png' });
  // EQ002（練習3周）：ポーズメニューから → 走行 → 記録 → 街で本文
  console.log('menu', JSON.stringify(await pg.evaluate(() => window.__dbgStory.eqMenuItems(window.__dbg.game, window.__dbg.game.mode, () => {}).map((i) => [i.label, i.disabled, i.sub]))));
  await pg.evaluate(() => window.__dbgStory.openEQ(window.__dbg.game, window.__dbg.game.mode)); await pg.waitForTimeout(300);
  await pg.screenshot({ path: OUT + '/s4_brief.png' });
  console.log('brief', JSON.stringify(await st()));
  await key('Enter', 1, 2500); await step(4);
  console.log('practice', JSON.stringify(await st()), await pg.evaluate(() => document.querySelector('.hud .tl, .tl')?.textContent));
  await pg.keyboard.down('ArrowUp'); await step(4); await pg.keyboard.up('ArrowUp');
  await pg.screenshot({ path: OUT + '/s5_run.png' });
  await pg.evaluate(() => { const m = window.__dbg.game.mode; const tr = m.tracker; tr.laps = [82.1, 80.4, 81.0]; tr.best = 80.4; tr.lap = 3; m.finishStory(); });
  await step(2); await pg.waitForTimeout(300);
  await pg.screenshot({ path: OUT + '/s6_rec.png' });
  await key('Enter', 1, 300); await waitMode('TownMode'); await step(0.5); await pg.waitForTimeout(300);
  console.log('after run', JSON.stringify(await st()));
  await pg.screenshot({ path: OUT + '/s7_after.png' });
  await key('Escape', 1, 800); await key('Enter', 1, 300);
  console.log('eq002 done', JSON.stringify(await st()));
  // EQ013（カナタ戦）
  await town('EQ013', 'haruna'); await pg.waitForTimeout(1500); await step(0.5);
  console.log('haruna', JSON.stringify(await st()));
  await warp(); await step(0.3); console.log('h1', JSON.stringify(await st())); await key('Enter', 1, 800);
  console.log('h2', JSON.stringify(await st()));
  await key('Enter', 1, 300); await waitMode('BattleMode'); await step(1);
  console.log('h3', JSON.stringify(await st()));
  await pg.keyboard.down('ArrowUp'); await step(12); await pg.keyboard.up('ArrowUp');
  console.log('battle', JSON.stringify(await st()), await pg.evaluate(() => { const m = window.__dbg.game.mode; return [m.state, (m.tp.dist - m.tr.dist).toFixed(0), m.R.ai.boost]; }));
  await pg.screenshot({ path: OUT + '/s8_kanata.png' });
  await pg.evaluate(() => { const m = window.__dbg.game.mode; m.result = { win: false, how: 'finish' }; m.state = 'result'; m.showResult(); });
  await waitMode('TownMode'); await step(0.3);
  console.log('after kanata', JSON.stringify(await st()));
  await key('Escape', 1, 800); await pg.screenshot({ path: OUT + '/s9_kanata_text.png' }); await key('Enter', 1, 300);
  console.log('eq013 done', JSON.stringify(await st()));
  // EQ017（TA：目標未達 → 再挑戦ダイアログ）
  await town('EQ017', 'west'); await pg.waitForTimeout(1000); await step(0.3);
  await pg.evaluate(() => window.__dbgStory.openEQ(window.__dbg.game, window.__dbg.game.mode)); await pg.waitForTimeout(300);
  console.log('ta0', JSON.stringify(await st())); await pg.screenshot({ path: OUT + '/s9b_tabrief.png' });
  await key('Enter', 1, 300); await waitMode('PracticeMode'); await step(1);
  console.log('ta', await pg.evaluate(() => { const m = window.__dbg.game.mode; return [m.constructor.name, m.P.carId, m.laps]; }));
  await pg.evaluate(() => { const m = window.__dbg.game.mode; const tr = m.tracker; tr.laps = [85, 84, 83.2]; tr.best = 83.2; tr.lap = 3; m.finishStory(); });
  await step(2); await pg.waitForTimeout(300);
  await pg.screenshot({ path: OUT + '/s10_fail.png' });
  await key('ArrowDown'); await key('Enter', 1, 300); await waitMode('TownMode'); await step(0.3);
  console.log('ta fail → town', JSON.stringify(await st()));
  // EQ024（レース）
  await town('EQ024', 'west'); await pg.waitForTimeout(1000); await step(0.3);
  await pg.evaluate(() => window.__dbgStory.openEQ(window.__dbg.game, window.__dbg.game.mode)); await pg.waitForTimeout(300);
  await key('Enter', 1, 300); await waitMode('RaceWeekendMode'); await step(8);
  await pg.screenshot({ path: OUT + '/s11_race.png' });
  console.log('race0', JSON.stringify(await st()));
  console.log('race', await pg.evaluate(() => { const m = window.__dbg.game.mode; return [m.constructor.name, m.phase, m.state, m.laps, m.grid.indexOf('player')]; }));
  await pg.evaluate(() => { const m = window.__dbg.game.mode; for (const [e, o] of m.trk) o.tr.dist = 100 + Math.random() * 50; m.trk.get(m.P).finish = 300; m.showRaceResult(); });
  await pg.waitForTimeout(1500);
  await pg.screenshot({ path: OUT + '/s12_raceres.png' });
  await key('Enter', 1, 300); await waitMode('TownMode'); await step(0.3);
  console.log('after race', JSON.stringify(await st()));
  await key('Escape', 1, 800); await key('Enter', 1, 300);
  // EQ027（最終周：走行前の本文 → 後方スタート）
  await town('EQ027', 'west'); await pg.waitForTimeout(1000); await step(0.3);
  await pg.evaluate(() => window.__dbgStory.openEQ(window.__dbg.game, window.__dbg.game.mode)); await pg.waitForTimeout(300);
  await key('Escape', 1, 800);
  console.log('pre', JSON.stringify(await st()));
  await pg.screenshot({ path: OUT + '/s13_pre.png' });
  await key('Enter', 1, 2500); await step(5);
  console.log('final', await pg.evaluate(() => { const m = window.__dbg.game.mode; return [m.laps, m.tp.dist.toFixed(1), m.tr.dist.toFixed(1), m.total.toFixed(0)]; }));
  await pg.screenshot({ path: OUT + '/s14_final.png' });
  await pg.evaluate(() => { const m = window.__dbg.game.mode; m.result = { win: true, how: 'finish' }; m.state = 'result'; m.showResult(); });
  await waitMode('TownMode'); await step(0.3);
  console.log('after final', JSON.stringify(await st()));
  await key('Escape', 1, 800); await key('Enter', 1, 300);
  console.log('eq027 done', JSON.stringify(await st()));
  // 回想
  await pg.evaluate(() => { const g = window.__dbg.game; for (const e of window.__dbgStory.EQ_SEQ) g.story.eq.log[e.id] = 'x'; g.mode.buildQuestMarkers(); });
  console.log('end menu', JSON.stringify(await pg.evaluate(() => window.__dbgStory.eqMenuItems(window.__dbg.game, window.__dbg.game.mode, () => {}).map((i) => [i.label, i.disabled]))));
  await pg.evaluate(() => { const items = window.__dbgStory.eqMenuItems(window.__dbg.game, window.__dbg.game.mode, () => {}); items.find((i) => i.label.startsWith('本編の回想')).action(); }); await pg.waitForTimeout(300);
  await pg.screenshot({ path: OUT + '/s15_recall.png' });
  await key('Enter', 1, 300); await key('Enter', 3);
  await pg.screenshot({ path: OUT + '/s16_recall_read.png' });
  console.log('recall', JSON.stringify(await st()));
};
