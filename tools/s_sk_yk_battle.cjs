// ストーリーの新環状・南横浜のバトル。新環状：ライバルが流している → パッシング → ウィンドウ → SP バトル（負け・勝ち）→ 分岐で引き分け
// 南横浜：6つのバトルコースでライバルの出現 → パッシング → 会話 → スタンディングスタートのレース → 勝って南横浜へ戻る → やめておく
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

  // ===== 南横浜：池袋と同じスタンディングスタートのレース。バトルコース（6コース）のどれかを流すライバル → パッシング → 会話 → BattleMode → 南横浜へ戻る =====
  const bst = () => pg.evaluate(() => { const g = window.__dbg.game, m = g.mode; return { mode: m.constructor.name, layout: m.opts?.layout?.key, state: m.state, laps: m.laps, pd: m.tp && +m.tp.dist.toFixed(0), rd: m.tr && +m.tr.dist.toFixed(0), wins: g.story.wins, x: m.P?.car && +m.P.car.x.toFixed(0), z: m.P?.car && +m.P.car.z.toFixed(0) }; });
  for (const [ci, course] of ['yk_honmoku', 'yk_yamashita', 'yk_motomachi', 'yk_shinyama', 'yk_futo', 'yk_mm'].entries()) {
    await pg.evaluate(() => { const { game } = window.__dbg; const { YokoFreeMode, newGameState } = window.__dbgModes; game.story = newGameState(); game.story.wins = 16; game.story.money = 100000; game.setMode(new YokoFreeMode(game, { story: true, spot: 4 })); });
    await pg.waitForTimeout(1500);
    const rev = ci % 2 === 1;
    const on = await pg.evaluate(([course, rev]) => { const m = window.__dbg.game.mode; for (const e of m.session.entries.filter((x) => x.rival)) m.removeRival(e); const T = m.tracks.find((t) => t.L.key === `${course}_${rev ? 'r' : 'f'}`); const P = T.path; const p = P.posAt(300, 0); m.P.car.place(p.x, p.z, p.h, 12, P.y ? P.y[P.project(p.x, p.z, -1).i] : null); return T.L.key; }, [course, rev]);
    for (let k = 0; k < 4; k++) await step(1.5);
    console.log('yk', on, JSON.stringify(await st()));
    if (ci === 0) await pg.screenshot({ path: OUT + '/yk_rivals.png' });
    // ライバルの 15m 後ろ（同じ路面の高さ）に置いてパッシング
    const ok = await pg.evaluate(() => { const m = window.__dbg.game.mode; const e = m.session.entries.find((x) => x.rival); const T = e.track; const pr = T.project(e.car.x, e.car.z, -1); const p = T.posAt(pr.s - 15, pr.lat); m.P.car.place(p.x, p.z, p.h, e.car.speed, e.car.y); window.__dbg.game.debugStep(0.05); const t = m.findFlashTarget(); if (t) m.challenge(t); return !!t; });
    await step(1.2);
    console.log(' flash target', ok, JSON.stringify(await st()));
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(1200);
    console.log(' after Enter', JSON.stringify(await bst()));
    if (ci === 0 || ci === 2) await pg.screenshot({ path: `${OUT}/yk_start_${course}.png` });
    await step(8);
    console.log(' race', JSON.stringify(await bst()));
    if (ci === 2) await pg.screenshot({ path: `${OUT}/yk_race_${course}.png` });
    // 勝ち（ちぎり）→ 戦利品 → 南横浜へ戻る
    await pg.evaluate(() => { const m = window.__dbg.game.mode; m.result = { win: true, how: 'snap' }; m.state = 'result'; m.showResult(); });
    await pg.waitForTimeout(300);
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(1200);
    await step(0.5);
    console.log(' back', JSON.stringify(await st()));
  }
  // やめておく → そのまま走り続ける
  await step(6);
  console.log('yk rivals after 6s (speed km/h)', JSON.stringify((await st()).rivals));
  await pg.evaluate(() => { const m = window.__dbg.game.mode; const e = m.session.entries.find((x) => x.rival); const T = e.track; const pr = T.project(e.car.x, e.car.z, -1); const p = T.posAt(pr.s - 15, pr.lat); m.P.car.place(p.x, p.z, p.h, e.car.speed, e.car.y); window.__dbg.game.debugStep(0.05); m.challenge(m.findFlashTarget()); });
  await step(1.2);
  await pg.keyboard.press('ArrowDown'); await pg.waitForTimeout(100); await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
  await step(1);
  console.log('yk cancel (mode YokoFreeMode, bt null)', JSON.stringify(await st()));
  // ポーズメニュー
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pg.screenshot({ path: OUT + '/yk_pause.png' });
  console.log('pause items', await pg.evaluate(() => [...document.querySelectorAll('.menu .item, .menu button, .menu li')].map((x) => x.textContent.slice(0, 30)).join(' | ')));
};
