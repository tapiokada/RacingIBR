// ストーリーの新環状・南横浜のバトル：ライバルが流している → パッシング → ウィンドウ → バトル（負け・勝ち）→ 分岐で引き分け
module.exports = async (pg, OUT) => {
  const st = () => pg.evaluate(() => { const g = window.__dbg.game, m = g.mode, c = m.P?.car; const bt = m.bt; return { mode: m.constructor.name, area: m.area, lane: m.cur?.lane, v: c ? +(c.speed * 3.6).toFixed(0) : null, rivals: m.session?.entries.filter((e) => e.rival).map((e) => e.rival.id + ':' + (e.car.speed * 3.6).toFixed(0) + (e.track?.C?.id ? '@' + e.track.C.id : '')), bt: bt && { phase: bt.phase, gap: bt.gap && +bt.gap.toFixed(1), spP: bt.spP && +bt.spP.toFixed(1), spR: bt.spR && +bt.spR.toFixed(1), rv: +(bt.e.car.speed * 3.6).toFixed(0) }, dialog: !!m.dialog, wins: g.story.wins, money: g.story.money }; });
  const step = (t) => pg.evaluate((t) => window.__dbg.game.debugStep(t), t);
  // ライバルの後ろに置いてパッシング → バトル開始
  const challenge = async (back) => {
    await pg.evaluate((back) => { const m = window.__dbg.game.mode; const e = m.session.entries.find((x) => x.rival && !(x.cool > 0)) || m.session.entries.find((x) => x.rival); e.cool = 0; const T = e.track; const pr = T.project(e.car.x, e.car.z, -1); const p = T.posAt(pr.s - back, pr.lat); m.P.car.place(p.x, p.z, p.h, e.car.speed, p.y); }, back);
    await step(0.1);
    const ok = await pg.evaluate(() => { const m = window.__dbg.game.mode; const t = m.findFlashTarget(); if (t) m.challenge(t); return !!t; });
    await step(2);
    console.log(' flash target', ok, JSON.stringify(await st()));
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
    await step(4.5);
  };
  const lose = async (tag) => {
    await pg.evaluate(() => { const m = window.__dbg.game.mode; m.session.readPlayerInput = () => { if (!m.P.ai) m.P.car.input = { throttle: 0.2, brake: 0, steer: 0 }; }; });
    for (let k = 0; k < 14; k++) { await step(3); const s = await st(); console.log(' t', JSON.stringify(s.bt), s.v, s.lane || ''); if (!s.bt || s.bt.phase !== 'race') break; if (k === 2) await pg.screenshot({ path: `${OUT}/${tag}_battle.png` }); }
    await pg.screenshot({ path: `${OUT}/${tag}_result.png` });
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
  };
  const win = async (tag) => {
    await pg.evaluate(() => { const m = window.__dbg.game.mode; m.bt.e.ai.vmax = 12; window.__ai2 = new window.__dbg.RaceAI(m.P.car, m.bt.e.track, 0.9, { mistakes: false }); m.session.readPlayerInput = (dt) => { if (!m.P.ai && m.session.controlsEnabled) window.__ai2.update(dt, []); }; });
    for (let k = 0; k < 14; k++) { await step(3); const s = await st(); console.log(' t', JSON.stringify(s.bt), s.v); if (!s.bt || s.bt.phase !== 'race') break; }
    await pg.screenshot({ path: `${OUT}/${tag}_win.png` });
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
  };

  // ===== 新環状 =====
  await pg.evaluate(() => { const { game } = window.__dbg; const { ShutoFreeMode, newGameState } = window.__dbgModes; game.story = newGameState(); game.story.wins = 16; game.story.money = 100000; const C = window.__dbgCircuit.SHINKAN.CW; game.setMode(new ShutoFreeMode(game, { story: true, area: 'shinkan', pose: window.__dbgLanePose(C, 18000), speed: 22 })); });
  await pg.waitForTimeout(1500);
  await step(1);
  console.log('shinkan', JSON.stringify(await st()));
  await pg.screenshot({ path: OUT + '/sk_rivals.png' });
  await challenge(30);
  console.log('sk start', JSON.stringify(await st()));
  await lose('sk');
  console.log('sk after lose', JSON.stringify(await st()));
  await challenge(25);
  await win('sk');
  console.log('sk after win', JSON.stringify(await st()));
  // 分岐で引き分け：大黒PA の手前でバトル → プレイヤーを PA の入口の車線へ
  await pg.evaluate(() => { const m = window.__dbg.game.mode; for (const e of m.session.entries.filter((x) => x.rival)) m.removeRival(e); const C = window.__dbgCircuit.SHINKAN.CW; const p = window.__dbgLanePose(C, 30000); m.P.car.place(p.x, p.z, p.h, 22, p.y); m.session.readPlayerInput = () => {}; });
  await step(4);
  console.log('sk respawn', JSON.stringify(await st()));
  await challenge(25);
  const draw = await pg.evaluate(() => { const m = window.__dbg.game.mode; const S = window.__dbgCircuit.SHINKAN; const C = S.PI1 || S.RING; const p = window.__dbgLanePose(C, 40); m.P.car.place(p.x, p.z, p.h, 20, p.y); window.__dbg.game.debugStep(1); return { lane: m.cur?.lane, bt: !!m.bt }; });
  console.log('sk draw (bt should be false)', JSON.stringify(draw));

  // ===== 南横浜 =====
  await pg.evaluate(() => { const { game } = window.__dbg; const { YokoFreeMode, newGameState } = window.__dbgModes; game.story = newGameState(); game.story.wins = 16; game.story.money = 100000; game.setMode(new YokoFreeMode(game, { story: true, spot: 4 })); });
  await pg.waitForTimeout(2500);
  console.log('yokohama', JSON.stringify(await st()));
  await pg.evaluate(() => { const m = window.__dbg.game.mode; const T = m.tracks[0].path; const p = T.posAt(400, 0); m.P.car.place(p.x, p.z, p.h, 12, T.y ? T.y[T.project(p.x, p.z, -1).i] : null); });
  for (let k = 0; k < 4; k++) { await step(1.5); }
  console.log('yk spawn', JSON.stringify(await st()));
  await pg.screenshot({ path: OUT + '/yk_rivals.png' });
  await challenge(25);
  console.log('yk start', JSON.stringify(await st()));
  await lose('yk');
  console.log('yk after lose', JSON.stringify(await st()));
  await challenge(20);
  await win('yk');
  console.log('yk after win', JSON.stringify(await st()));
  // コースを外れたら引き分け
  await challenge(20);
  await pg.evaluate(() => { const m = window.__dbg.game.mode; const T = m.bt.e.track; let i = 0; for (let k = 0; k < T.n; k += 5) { const d = Math.hypot(T.x[k] - m.P.car.x, T.z[k] - m.P.car.z); } const c = m.P.car; c.place(c.x + Math.cos(c.h) * 60, c.z - Math.sin(c.h) * 60, c.h, 0); m.session.readPlayerInput = () => { m.P.car.input = { throttle: 0, brake: 1, steer: 0 }; }; });
  for (let k = 0; k < 4; k++) await step(1);
  console.log('yk off course (bt should be null)', JSON.stringify(await st()));
  // ポーズメニュー
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pg.screenshot({ path: OUT + '/yk_pause.png' });
  console.log('pause items', await pg.evaluate(() => [...document.querySelectorAll('.menu .item, .menu button, .menu li')].map((x) => x.textContent.slice(0, 30)).join(' | ')));
};
