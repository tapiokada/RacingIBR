// PRACTICE のコース選択（エリア → レイアウト → 向き）、ニュルブルクリンク GP・アリーナ経由、ストーリーのポーズメニューの C1 移動の確認
module.exports = async (pg, OUT) => {
  const key = async (k, n = 1) => { for (let i = 0; i < n; i++) { await pg.keyboard.press(k); await pg.waitForTimeout(120); } };
  const items = () => pg.evaluate(() => [...document.querySelectorAll('.menu-title, .menu-item .label')].map((e) => e.textContent).join(' | '));
  await key('ArrowDown'); await key('Enter'); // PRACTICE
  await key('Enter'); // TIME ATTACK
  console.log('areas:', await items());
  await pg.screenshot({ path: `${OUT}/menu_areas.png` });
  await key('ArrowDown', 8); await key('Enter'); // ニュルブルクリンク
  console.log('nring:', await items());
  await pg.screenshot({ path: `${OUT}/menu_nring.png` });
  await key('Escape'); await key('ArrowUp', 8); await key('ArrowDown', 3); await key('Enter'); // 尼崎
  console.log('ama:', await items());
  await key('Enter');
  console.log('dir:', await items());
  await pg.screenshot({ path: `${OUT}/menu_dir.png` });
  await key('Enter');
  console.log('setup:', await items());
  await key('Escape'); console.log('back:', await items());
  // FREE RUN
  await key('Escape'); await key('Escape'); await key('Escape');
  await key('ArrowDown'); await key('Enter');
  await key('Enter'); console.log('free west:', await items());
  await pg.screenshot({ path: `${OUT}/menu_free_west.png` });
  // GP・アリーナ経由
  for (const k of ['nring_gp', 'nring_24ha']) {
    await pg.evaluate((k) => { const { game } = window.__dbg; const { PracticeMode } = window.__dbgModes; const L = window.__dbgMap.LAYOUTS.find((l) => l.key === k); game.setMode(new PracticeMode(game, { layout: L, kind: 'ta', carId: '86-GR', equipped: window.__dbgStock('86-GR'), color: 0xeeeeee })); }, k);
    await pg.waitForTimeout(3000);
    await pg.evaluate(() => window.__dbg.game.debugStep(4.5));
    await pg.waitForTimeout(500);
    await pg.screenshot({ path: `${OUT}/ring_${k}.png` });
  }
  // ストーリー：C1 に行く前と後のポーズメニュー
  await pg.evaluate(() => { const { game } = window.__dbg; const { TownMode, newGameState } = window.__dbgModes; const st = newGameState(); st.wins = 12; game.story = st; game.setMode(new TownMode(game)); });
  await pg.waitForTimeout(2500);
  await key('Escape');
  console.log('story pause:', await pg.evaluate(() => [...document.querySelectorAll('.menu-item')].filter((e) => /C1/.test(e.textContent)).map((e) => e.textContent + (e.classList.contains('disabled') ? ' [disabled]' : '')).join(' | ')));
  await key('Escape');
  await pg.evaluate(() => { const { game } = window.__dbg; game.story.visited = { c1: true }; });
  await key('Escape');
  await pg.screenshot({ path: `${OUT}/story_pause_c1.png` });
  const idx = await pg.evaluate(() => [...document.querySelectorAll('.menu-item')].findIndex((e) => /C1 内回り/.test(e.textContent)));
  await pg.evaluate((i) => document.querySelectorAll('.menu-item')[i].click(), idx);
  await pg.waitForTimeout(4000);
  console.log('mode:', await pg.evaluate(() => { const m = window.__dbg.game.mode; return m.constructor.name + ' ' + m.area + ' ' + m.opts.lane; }));
  await key('Escape');
  console.log('shuto pause:', await items());
  await pg.screenshot({ path: `${OUT}/shuto_story_pause.png` });
};
