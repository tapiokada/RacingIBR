// 依頼クエスト：投稿 → ★で会話 → 引き受け → 目的地で停車 → 結果。運転代行（車の乗り換え）・イベントバトル・羽田空港TT
module.exports = async (pg, OUT) => {
  const step = (n) => pg.evaluate((n) => window.__dbg.game.debugStep(n), n);
  const st = () => pg.evaluate(() => { const g = window.__dbg.game, m = g.mode; return { mode: m.constructor.name, money: g.story.money, quests: JSON.stringify(g.story.quests), active: m.quest ? m.quest.q.id : null, car: m.session?.player?.carId, prompt: m.hud?.prompt.textContent, markers: m.qMarkers?.length }; });
  await pg.evaluate(() => {
    const { game } = window.__dbg; const { TownMode, newGameState } = window.__dbgModes;
    const s = newGameState(); s.wins = 5; s.quests = { posted: [], done: {}, t: 0.5 };
    game.story = s;
    game.setMode(new TownMode(game, { area: 'west' }));
  });
  await pg.waitForTimeout(800); await step(1.5);
  console.log('auto post', JSON.stringify(await st()));
  // 運転代行を出して★へ移動
  await pg.evaluate(() => {
    const g = window.__dbg.game, m = g.mode; g.story.quests.posted = ['w_daiko', 'w_uver_ramen']; m.buildQuestMarkers();
    const mk = m.qMarkers.find((x) => x.q.id === 'w_daiko'); const P = m.session.player.car; P.place(mk.x, mk.z, P.h, 0);
  });
  await step(0.5);
  console.log('at marker', JSON.stringify(await st()));
  await pg.screenshot({ path: OUT + '/q0_marker.png' });
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
  for (let i = 0; i < 3; i++) { await pg.keyboard.press('Enter'); await pg.waitForTimeout(120); }
  await pg.screenshot({ path: OUT + '/q1_talk.png' });
  for (let i = 0; i < 3; i++) { await pg.keyboard.press('Enter'); await pg.waitForTimeout(150); }
  await pg.screenshot({ path: OUT + '/q2_accept.png' });
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(300); // 引き受ける
  await step(1);
  console.log('started', JSON.stringify(await st()));
  // 少し走る（ハンドルを切って横G）
  await pg.keyboard.down('ArrowUp'); await step(6); await pg.keyboard.down('ArrowLeft'); await step(2); await pg.keyboard.up('ArrowLeft'); await pg.keyboard.up('ArrowUp');
  await pg.screenshot({ path: OUT + '/q3_driving.png' });
  console.log('gauge', await pg.evaluate(() => { const r = window.__dbg.game.mode.quest?.runner; return r && { g: r.gauge.toFixed(1), t: r.t.toFixed(1), limit: r.limit }; }));
  // 目的地へワープして停車
  await pg.evaluate(() => { const m = window.__dbg.game.mode; const G = m.quest.goal; m.session.player.car.place(G.x, G.z, G.h ?? 0, 0); });
  await step(1.5);
  await pg.screenshot({ path: OUT + '/q4_result.png' });
  console.log('result', JSON.stringify(await st()));
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(300); await step(0.25);
  console.log('after', JSON.stringify(await st()));
  // UVER：横Gで失敗させる
  await pg.evaluate(() => {
    const m = window.__dbg.game.mode; const mk = m.qMarkers.find((x) => x.q.id === 'w_uver_ramen'); const P = m.session.player.car; P.place(mk.x, mk.z, P.h, 0);
  });
  await step(0.25);
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(150);
  for (let i = 0; i < 7; i++) { await pg.keyboard.press('Enter'); await pg.waitForTimeout(120); console.log(i, await pg.evaluate(() => { const m = window.__dbg.game.mode; return [!!m.dialog, m.dialog?.className, !!m.quest, document.querySelectorAll('.q-line').length]; })); }
  await step(0.5);
  console.log('uver', JSON.stringify(await st()));
  await pg.evaluate(() => { const m = window.__dbg.game.mode; m.quest.runner.gauge = 1; m.session.player.impact = 5; });
  await step(0.25);
  await pg.screenshot({ path: OUT + '/q5_fail.png' });
  console.log('uver fail', JSON.stringify(await st()));
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
  // イベントバトル
  await pg.evaluate(() => { const g = window.__dbg.game, m = g.mode; g.story.quests.posted.push('w_battle_ozaki'); m.buildQuestMarkers(); const mk = m.qMarkers.find((x) => x.q.id === 'w_battle_ozaki'); m.session.player.car.place(mk.x, mk.z, m.session.player.car.h, 0); });
  await step(0.25);
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(150);
  for (let i = 0; i < 6; i++) { await pg.keyboard.press('Enter'); await pg.waitForTimeout(120); console.log('b', i, await pg.evaluate(() => { const m = window.__dbg.game.mode; return [!!m.dialog, !!m.quest, document.querySelectorAll('.q-line').length, !!document.querySelector('.quest-talk .menu')]; })); }
  await pg.waitForTimeout(1500);
  console.log('battle', JSON.stringify(await st()));
  await pg.evaluate(() => { const m = window.__dbg.game.mode; m.result = { win: true, how: 'snap' }; m.state = 'result'; m.showResult(); });
  await pg.waitForTimeout(300);
  await pg.screenshot({ path: OUT + '/q6_battle.png' });
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(1200);
  console.log('battle done', JSON.stringify(await st()));
  // 羽田空港TT
  await pg.evaluate(() => {
    const { game } = window.__dbg; const { ShutoFreeMode } = window.__dbgModes; const s = game.story; s.wins = 13; s.visited = { c1: true }; s.quests.posted = ['s_airport'];
    const C = window.__dbgCircuit, q = C.paSpot('quest'); const pose = { x: q.x, z: q.z, h: C.PA_HEADING_U, y: C.SHINKAN.RING.y[0] }; // 大黒PA の駐車場の依頼人の待つ所
    game.setMode(new ShutoFreeMode(game, { story: true, area: 'shinkan', pose, speed: 0 }));
  });
  await pg.waitForTimeout(1500); await step(1);
  await pg.screenshot({ path: OUT + '/q7_pa.png' });
  console.log('pa prompt', await pg.evaluate(() => { const m = window.__dbg.game.mode; return m.atPA + ' ' + m.hud.prompt.textContent; }));
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(200); // 依頼人の所で止まって決定キー → ★依頼
  await pg.screenshot({ path: OUT + '/q8_pamenu.png' });
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
  for (let i = 0; i < 7 && !(await pg.evaluate(() => !!window.__dbg.game.mode.quest)); i++) { await pg.keyboard.press('Enter'); await pg.waitForTimeout(150); }
  await step(0.5);
  console.log('airport', JSON.stringify(await st()), await pg.evaluate(() => window.__dbg.game.mode.quest?.runner.limit));
  await pg.evaluate(() => { const m = window.__dbg.game.mode; const p = window.__dbgLanePose(window.__dbgCircuit.SHINKAN.CW, 51040); m.P.car.place(p.x, p.z, p.h, 40, p.y); });
  await step(0.4);
  await pg.screenshot({ path: OUT + '/q9_airport.png' });
  await step(3);
  await pg.screenshot({ path: OUT + '/q10_airport_result.png' });
  console.log('airport done', JSON.stringify(await st()));
  // 榛名：★の高さ（坂の途中）
  await pg.evaluate(() => {
    const { game } = window.__dbg; const { TownMode } = window.__dbgModes; game.story.quests.posted = ['h_manju', 'h_tt_down'];
    game.setMode(new TownMode(game, { area: 'haruna' }));
    const m = game.mode; const mk = m.qMarkers.find((x) => x.q.id === 'h_manju'); const P = m.session.player.car; P.place(mk.x, mk.z, P.h + Math.PI, 0);
  });
  await pg.waitForTimeout(1500); await step(0.5);
  await pg.screenshot({ path: OUT + '/q11_haruna.png' });
  console.log('haruna', JSON.stringify(await st()));
};
