// メニューの「光っている項目」と「Enter で決まる項目」が同じか：街のポーズの全部のグループを、キーとマウスで 1 つずつ確かめる
//   SCRIPT=$PWD/tools/s_menu_sel.cjs PORT=8990 node tools/smoke.cjs
module.exports = async (pg, OUT) => {
  await pg.evaluate(() => { const { game } = window.__dbg, M = window.__dbgModes; game.story = M.newGameState(); game.story.wins = 15; game.story.money = 2861043; game.setMode(new M.TownMode(game, { area: 'west' })); });
  await pg.waitForTimeout(1200);
  const lit = () => pg.evaluate(() => { const v = [...document.querySelectorAll('.pause-grouped .menu > *')].filter((x) => x.classList.contains('sel')); return v.map((x) => x.querySelector('.label')?.textContent ?? `（項目ではない：${x.textContent}）`).join('+'); });
  const labels = () => pg.evaluate(() => [...document.querySelectorAll('.pause-grouped .menu .menu-item')].map((x) => [x.querySelector('.label').textContent, x.classList.contains('disabled')]));
  let bad = 0, n = 0;
  const ck = (what, got, want) => { n++; if (got !== want) { bad++; console.log('NG', what, '光っている：', got, ' 選択中：', want); } };
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
  const top = (await labels()).filter(([, d]) => !d).map(([t]) => t);
  for (const [gi, g] of top.entries()) {
    if (!g.includes('▶')) continue;
    for (let k = 0; k < 12 && (await lit()) !== g; k++) await pg.keyboard.press('ArrowDown');
    ck(`最上段 ${gi}`, await lit(), g);
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(80);
    const items = (await labels()).filter(([, d]) => !d).map(([t]) => t);
    ck(`${g} を開いた所`, await lit(), items[0]);
    for (let k = 1; k <= items.length; k++) { await pg.keyboard.press('ArrowDown'); ck(`${g} ↓${k}`, await lit(), items[k % items.length]); }
    await pg.mouse.move(5, 5); const b = await pg.locator('.pause-grouped .menu .menu-item', { hasText: items[items.length - 1] }).last().boundingBox();
    await pg.mouse.move(b.x + 40, b.y + 10); await pg.mouse.move(b.x + 50, b.y + 14); ck(`${g} マウス`, await lit(), items[items.length - 1]);
    if (g.includes('車・チーム')) { await pg.keyboard.press('ArrowDown'); await pg.screenshot({ path: OUT + '/menu_sel.png' }); await pg.keyboard.press('ArrowUp'); }
    await pg.keyboard.press('Enter'); await pg.waitForTimeout(80); // 「戻る」
    ck(`${g} から戻った所`, await lit(), g);
  }
  // 光っている「ガレージ」で Enter → ガレージが開く
  for (let k = 0; k < 12 && !(await lit()).includes('車・チーム'); k++) await pg.keyboard.press('ArrowDown');
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(80); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowUp');
  ck('ガレージ', await lit(), 'ガレージ');
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(1500);
  ck('ガレージで Enter', await pg.evaluate(() => String(!!window.__dbg.game.mode.isGarage || window.__dbg.game.mode instanceof window.__dbgModes.GarageMode)), 'true');
  console.log(bad ? `NG ${bad}/${n}` : `OK メニューの選択と表示 ${n} 件`);
};
