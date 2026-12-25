// ショップのパーツ購入：種類ごとの表示、続けて買ってもカーソル・スクロールが動かないこと
//   OUT=… SCRIPT=$PWD/tools/s_shop.cjs PORT=8992 node tools/smoke.cjs
module.exports = async (pg, OUT) => {
  await pg.setViewportSize({ width: 1920, height: 953 });
  await pg.evaluate(() => { const { game } = window.__dbg, M = window.__dbgModes; game.story = M.newGameState(); game.story.money = 9e6; game.setMode(new M.TownMode(game, { area: 'haruna' })); });
  await pg.waitForTimeout(1000); await pg.evaluate(() => { window.__dbg.game.mode.openShop(); window.__dbg.game.loop = () => {}; }); pg.setDefaultTimeout(8000);
  let bad = 0; const ck = (w, ok, x = '') => { if (!ok) bad++; console.log(ok ? 'OK' : 'NG', w, x); };
  const S = () => pg.evaluate(() => { const l = document.querySelector('.part-list'), p = document.querySelector('.shop .panel'); return { cat: document.querySelector('.cat-btn.on span')?.textContent, sel: document.querySelector('.part-row.sel .pname')?.firstChild.textContent, cnt: document.querySelector('.part-row.sel .cnt')?.textContent, top: Math.round(l.scrollTop), over: l.scrollHeight - l.clientHeight, pover: p.scrollHeight - p.clientHeight }; });
  await pg.locator('.shop .tab', { hasText: 'パーツ購入' }).click();
  const cats = await pg.locator('.cat-btn').count(); let maxOver = 0;
  for (let i = 0; i < cats - 1; i++) { await pg.locator('.cat-btn').nth(i).click(); const s = await S(); maxOver = Math.max(maxOver, s.over, s.pover); }
  ck('どの種類もスクロールなしで収まる', maxOver <= 0, `はみ出し ${maxOver}px`);
  await pg.locator('.cat-btn', { hasText: 'エンジンチューン' }).click(); await pg.screenshot({ path: OUT + '/shop_cat.png' });
  const buy = (n) => pg.locator('.part-row').nth(n).locator('.buy').click();
  await buy(2); const a = await S(); await buy(2); const b = await S();
  ck('90 万円のパーツ：確認 → 同じ場所でもう一度押して買える', a.sel === b.sel && /フルチューン/.test(b.sel) && b.cnt === '所持 1', JSON.stringify(b));
  await pg.locator('.cat-btn', { hasText: 'すべて' }).click(); await pg.evaluate(() => { document.querySelector('.part-list').scrollTop = 1200; });
  const t0 = (await S()).top; const vis = await pg.evaluate(() => { const l = document.querySelector('.part-list').getBoundingClientRect(); return [...document.querySelectorAll('.part-row')].findIndex((r) => r.getBoundingClientRect().top > l.top + 120); });
  await buy(vis); await buy(vis); const c = await S(); ck('すべて：押してもスクロールの位置が変わらない', c.top === t0 && t0 > 500, `${t0} → ${c.top}`);
  await pg.screenshot({ path: OUT + '/shop_all.png' });
  await pg.locator('.cat-btn').first().click(); const names = new Set(); for (let k = 0; k < 60; k++) { const s = await S(); if (s.cat === 'すべて') break; names.add(s.sel); await pg.keyboard.press('ArrowDown'); }
  ck('↓ だけで全部の種類を順に見られる', names.size === 46, names.size + '種'); await pg.keyboard.press('ArrowLeft'); ck('← で前の種類', (await S()).cat === 'タイヤ幅', (await S()).cat);
  for (const t of ['パーツ交換', 'パーツ売却', '中古車']) await pg.locator('.shop .tab', { hasText: t }).click();
  console.log(bad ? `NG ${bad}` : 'OK ショップ');
};
