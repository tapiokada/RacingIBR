// ポーズメニューから共通設定（キー配置）を開く：街・レース決勝中。キーを変えて戻ると元のポーズメニュー（共通設定にカーソル）に戻る
// usage: OUT=dir SCRIPT=tools/s_pause_settings.cjs node tools/smoke.cjs
module.exports = async (pg, OUT) => {
  const items = () => pg.evaluate(() => [...document.querySelectorAll('.menu-item')].map((b) => (b.classList.contains('sel') ? '>' : ' ') + b.textContent.slice(0, 24)).join(' | '));
  const clickLabel = async (re) => {
    const i = await pg.evaluate((src) => { const r = new RegExp(src); return [...document.querySelectorAll('.menu-item')].findIndex((b) => r.test(b.textContent) && !b.disabled); }, re);
    if (i < 0) throw new Error('menu not found: ' + re + ' / ' + (await items()));
    await pg.evaluate((k) => document.querySelectorAll('.menu-item')[k].click(), i);
    await pg.waitForTimeout(300);
  };
  const check = async (tag) => {
    await clickLabel('共通設定');
    console.log(tag, 'settings open:', await pg.evaluate(() => !!document.querySelector('.screen.settings')), 'paused:', await pg.evaluate(() => window.__dbg.game.mode.paused));
    await pg.screenshot({ path: OUT + `/${tag}_settings.png` });
    // 最初のキー項目（アクセル）を選んで KeyQ を割り当てる
    await pg.waitForTimeout(300);
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
    console.log(tag, 'capture:', await pg.evaluate(() => !!window.__dbg.game.input.capture));
    await pg.keyboard.press('KeyQ'); await pg.waitForTimeout(300);
    console.log(tag, 'keys:', await pg.evaluate(() => JSON.stringify(window.__dbg.game.settings.keys).slice(0, 80)));
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
    console.log(tag, 'after close:', await pg.evaluate(() => !!document.querySelector('.screen.settings')), 'paused:', await pg.evaluate(() => window.__dbg.game.mode.paused));
    console.log(tag, 'menu:', await items());
    await pg.screenshot({ path: OUT + `/${tag}_back.png` });
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
    console.log(tag, 'resumed paused:', await pg.evaluate(() => window.__dbg.game.mode.paused), 'dialogs:', await pg.evaluate(() => document.querySelectorAll('.screen.dialog').length));
  };
  await pg.evaluate(() => { const { game } = window.__dbg; const { TownMode, newGameState } = window.__dbgModes; const st = game.story = newGameState(); st.money = 3000000; game.setMode(new TownMode(game)); });
  await pg.waitForTimeout(1500);
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
  console.log('town menu:', await items());
  await check('town');
  // レース決勝中
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
  await clickLabel('^走る');
  await clickLabel('サーキットレース（8台出走）');
  await clickLabel('つくば'); await clickLabel('参加する'); await pg.waitForTimeout(2500);
  await clickLabel('プラクティスを省略'); await clickLabel('予選を省略'); await pg.waitForTimeout(500);
  await clickLabel('^決勝'); await pg.waitForTimeout(3000);
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
  console.log('race menu:', await items());
  await check('race');
};
