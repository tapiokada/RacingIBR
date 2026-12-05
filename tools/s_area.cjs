// 依頼の矢印（➜）・依頼はいまいるエリアだけ・榛名山の両端スタート・バトル後は終わった場所から・本編の別エリア通知
module.exports = async (pg, OUT) => { try { await run(pg, OUT); } catch (e) { console.log('SCRIPT ERROR', e.message.split('\n')[0]); } };
const run = async (pg, OUT) => {
  const step = (n) => pg.evaluate((n) => window.__dbg.game.debugStep(n), n);
  const waitMode = async (name, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await pg.evaluate((n) => window.__dbg.game.mode.constructor === window.__dbgModes[n], name)) { await pg.waitForTimeout(500); return true; } await pg.waitForTimeout(250); } console.log('TIMEOUT', name); return false; };
  // 依頼：東池袋にいると東の依頼だけ
  const posted = await pg.evaluate(() => {
    const { game } = window.__dbg; const { TownMode, newGameState } = window.__dbgModes;
    const s = newGameState(); s.wins = 12; s.quests = { posted: ['w_daiko'], done: {}, t: 0 }; game.story = s;
    game.setMode(new TownMode(game, { area: 'east' }));
    const out = [];
    for (let i = 0; i < 10; i++) { s.quests.t = 0; game.debugStep(0.05); }
    return s.quests.posted;
  });
  console.log('posted in east', JSON.stringify(posted));
  // 矢印
  await pg.evaluate(() => { const g = window.__dbg.game, m = g.mode; const q = m.qMarkers.find((x) => x.q.area === 'east'); m.session.player.car.place(q.x, q.z, m.session.player.car.h, 0); });
  await step(0.3); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
  for (let i = 0; i < 12 && !(await pg.evaluate(() => !!window.__dbg.game.mode.quest)); i++) { await pg.keyboard.press('Enter'); await pg.waitForTimeout(200); }
  await step(1);
  console.log('arrow', await pg.evaluate(() => document.querySelector('.q-arrow')?.outerHTML));
  await pg.screenshot({ path: OUT + '/a1_arrow.png' });
  // 榛名山の両端
  for (const id of ['top', 'bottom']) {
    await pg.evaluate((id) => { const { game } = window.__dbg; const { TownMode } = window.__dbgModes; const M = window.__dbgMap; game.story.quests = { posted: [], done: {}, t: 999 }; game.setMode(new TownMode(game, { area: 'haruna', returnPos: M.areaStart('haruna', id) })); }, id);
    await pg.waitForTimeout(1500); await step(2);
    console.log('haruna', id, await pg.evaluate(() => { const c = window.__dbg.game.mode.session.player.car; return [c.x.toFixed(0), c.z.toFixed(0), c.speed.toFixed(1), c.offTrack ?? '']; }));
    await pg.screenshot({ path: OUT + `/a2_haruna_${id}.png` });
  }
  // 本編の別エリア通知（EQ012 は榛名山。西池袋にいる）
  await pg.evaluate(() => { const { game } = window.__dbg; const { TownMode } = window.__dbgModes; const s = game.story; s.defeated = { zero: 1 }; s.eq = { n: 11, obj: false, log: {} }; game.setMode(new TownMode(game, { area: 'west' })); });
  await pg.waitForTimeout(800); await step(3.2); await pg.waitForTimeout(200);
  console.log('notice', await pg.evaluate(() => document.querySelector('.flash')?.textContent));
  await pg.screenshot({ path: OUT + '/a3_notice.png' });
  // バトル後：終わった場所から
  await pg.evaluate(() => {
    const { game, } = window.__dbg; const { BattleMode, RIVAL_BY_ID } = window.__dbgModes; const M = window.__dbgMap;
    const L = M.LAYOUTS.find((l) => l.key === 'speedway_f');
    game.setMode(new BattleMode(game, { rival: RIVAL_BY_ID.minato, layout: L, returnPos: { ...M.areaStart('west'), area: 'west' } }));
  });
  await waitMode('BattleMode'); await step(5);
  await pg.keyboard.down('ArrowUp'); await step(10); await pg.keyboard.up('ArrowUp');
  const endp = await pg.evaluate(() => { const m = window.__dbg.game.mode; m.result = { win: true, how: 'snap' }; m.state = 'result'; m.showResult(); const c = m.P.car; return [c.x.toFixed(1), c.z.toFixed(1)]; });
  await pg.waitForTimeout(300); await pg.keyboard.press('Enter');
  await waitMode('TownMode'); await step(0.2);
  console.log('battle end', JSON.stringify(endp), 'town at', await pg.evaluate(() => { const c = window.__dbg.game.mode.session.player.car; return [c.x.toFixed(1), c.z.toFixed(1)]; }), 'start', await pg.evaluate(() => { const p = window.__dbgMap.areaStart('west'); return [p.x.toFixed(1), p.z.toFixed(1)]; }));
  await pg.screenshot({ path: OUT + '/a4_after_battle.png' });
};
