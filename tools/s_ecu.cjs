// ECU（フルコン）・エンジンチューン：セッティング画面の項目と、値を変えると最高出力・レブが変わるか
module.exports = async (pg, OUT) => {
  await pg.evaluate(() => {
    const { game } = window.__dbg; const { TownFreeMode } = window.__dbgModes;
    const eq = { ...window.__dbgStock('R34-GTR'), ecu: 'ecu_full', engtune: 'et_3' };
    game.setMode(new TownFreeMode(game, { carId: 'R34-GTR', equipped: eq, color: 0xeeeeee, area: 'west', setup: null, setupKey: null }));
  });
  await pg.waitForTimeout(800);
  await pg.evaluate(() => window.__dbg.game.mode.openSetting());
  await pg.waitForTimeout(400);
  const read = () => pg.evaluate(() => {
    const st = [...document.querySelectorAll('.setup-info .stat')].map((s) => s.textContent);
    const ecu = [...document.querySelectorAll('.setup-list .key-row')].filter((r) => /ブースト|レブ|空燃比/.test(r.textContent)).map((r) => r.querySelector('.key-name').firstChild.textContent + '=' + r.querySelector('.lv-val').textContent);
    return { ecu, power: st[0], rpm: window.__dbg.game.mode.P?.car?.spec?.limiter ?? null };
  });
  console.log('before', JSON.stringify(await read()));
  await pg.evaluate(() => document.querySelector('.setup-list').scrollTop = 1e5);
  await pg.screenshot({ path: OUT + '/ecu_setup.png' });
  // ブースト▶×10、レブ▶×4、空燃比◀×5
  await pg.evaluate(() => {
    const row = (re) => [...document.querySelectorAll('.setup-list .key-row')].find((r) => re.test(r.textContent));
    for (let i = 0; i < 10; i++) row(/ブースト圧/).querySelectorAll('.arrow')[1].click();
    for (let i = 0; i < 4; i++) row(/レブリミット上昇/).querySelectorAll('.arrow')[1].click();
    for (let i = 0; i < 5; i++) row(/空燃比/).querySelectorAll('.arrow')[0].click();
  });
  console.log('after', JSON.stringify(await read()));
  await pg.screenshot({ path: OUT + '/ecu_setup2.png' });
};
