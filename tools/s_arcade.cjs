// ARCADE と PRACTICE のフルチューンの確認：タイトル → ARCADE → シングルレース → フルチューン（車種を選ぶ）→ パーツ → セッティング → コース → レース設定 → レース
// usage: SCRIPT=tools/s_arcade.cjs OUT=<dir> node tools/smoke.cjs（COURSE=コースの名前の一部・既定は横浜GP）
module.exports = async (pg, OUT) => {
  const key = async (k, n = 1, wait = 120) => { for (let i = 0; i < n; i++) { await pg.keyboard.press(k); await pg.waitForTimeout(wait); } };
  const sel = () => pg.evaluate(() => { const s = document.querySelector('.menu-item.sel .label'); const t = document.querySelector('.menu-title'); return `${t ? t.textContent : ''} | ${s ? s.textContent : '-'}`; });
  // 項目のラベルが text を含む所まで ↓ で進めて Enter
  const pick = async (text) => {
    for (let i = 0; i < 60; i++) { const s = await sel(); if (s.split(' | ')[1].includes(text)) { await key('Enter', 1, 400); return s; } await key('ArrowDown', 1, 40); }
    throw new Error('not found: ' + text + ' / ' + (await sel()));
  };
  await pg.evaluate(() => { try { localStorage.removeItem('ibr.fullTune.v1'); } catch (e) { /* */ } });
  console.log(await pick('ARCADE'));
  console.log(await pick('シングルレース'));
  console.log(await pick('フルチューン'));
  // 車種選択（28車種のグリッド）：→ で R34-GTR まで進めて Enter
  await pg.waitForTimeout(800);
  const ci = await pg.evaluate(() => [...document.querySelectorAll('.cs-card .cs-name')].findIndex((e) => e.textContent.includes('R34-GTR')));
  await key('ArrowRight', ci, 60); await key('Enter', 1, 400);
  await pg.waitForTimeout(500);
  // パーツ画面：最初の項目を ▶ で 2 つ送る、ターボ・軽量化も変える
  const shopTitle = await pg.evaluate(() => document.querySelector('.panel-title')?.textContent);
  console.log('shop', shopTitle, await pg.evaluate(() => [...document.querySelectorAll('.tabs .tab')].map((b) => b.textContent).join(',')));
  await key('ArrowRight', 2);
  const rows = await pg.evaluate(() => [...document.querySelectorAll('.part-row')].map((r) => r.querySelector('.cat')?.textContent));
  for (const cat of ['ターボ', '軽量化']) { const i = rows.findIndex((c) => c && c.includes(cat)); if (i < 0) continue; await pg.evaluate((i) => { document.querySelectorAll('.part-row')[i].querySelectorAll('.arrow')[1].click(); document.querySelectorAll('.part-row')[i].querySelectorAll('.arrow')[1].click(); }, i); }
  await pg.screenshot({ path: `${OUT}/arcade_shop.png` });
  const eq = await pg.evaluate(() => [...document.querySelectorAll('.part-row .pname')].slice(0, 6).map((x) => x.firstChild.textContent).join(' / '));
  console.log('equipped', eq);
  await key('Escape', 1, 600);
  await pg.screenshot({ path: `${OUT}/arcade_setup.png` });
  console.log('setup', await pg.evaluate(() => document.querySelector('.panel-title')?.textContent));
  await key('Escape', 1, 600);
  console.log(await sel());
  console.log(await pick(process.env.COURSE || '横浜GP'));
  if (/向き|コース$/.test((await sel()).split(' | ')[0])) console.log(await pick(process.env.SUB || '順走'));
  // 設定画面：周回数を 1 に、台数を 3 に
  await pg.waitForTimeout(300);
  console.log(await sel());
  await key('ArrowLeft', 5);
  await key('ArrowDown', 2); await key('ArrowLeft', 4, 200);
  await pg.screenshot({ path: `${OUT}/arcade_menu.png` });
  console.log('menu', await pg.evaluate(() => [...document.querySelectorAll('.menu-item .label')].map((x) => x.textContent).join(' / ')));
  console.log(await pick('レース開始'));
  await pg.waitForTimeout(2500);
  const st = () => pg.evaluate(() => { const m = window.__dbg.game.mode; return { mode: m.constructor.name, state: m.state, laps: m.laps, cars: m.cars?.length, grid: m.grid, ids: m.cars?.map((e) => e.id + ':' + e.carId), x: m.P?.car.x | 0, fuel: m.P?.car.fuelRate }; });
  console.log('race', JSON.stringify(await st()));
  await pg.screenshot({ path: `${OUT}/arcade_grid.png` });
  console.log('startS', await pg.evaluate(() => window.__dbg.game.mode.startS));
  if (process.env.SHORT) { // スタートから 25 秒だけ（長いコース用）：順位と走った距離
    await pg.evaluate(() => { const { game, RaceAI } = window.__dbg; const m = game.mode; const ai = new RaceAI(m.P.car, m.path, 1.0); m.P.car.auto = true; m.P.ai = ai; });
    await pg.evaluate(() => { window.__dbg.game.mirrorOn = true; window.__dbg.game.debugStep(13); });
    await pg.screenshot({ path: `${OUT}/arcade_start.png` });
    await pg.evaluate(() => window.__dbg.game.debugStep(12));
    console.log('after', JSON.stringify(await pg.evaluate(() => { const m = window.__dbg.game.mode; return [...m.trk].map(([e, o]) => `${e.id}:${o.tr.dist | 0}m/${(e.car.speed * 3.6) | 0}`); })));
    return;
  }
  // プレイヤーも AI で走らせて 1 周
  await pg.evaluate(() => { const { game, RaceAI } = window.__dbg; const m = game.mode; const ai = new RaceAI(m.P.car, m.path, 1.0); m.P.car.auto = true; m.P.ai = ai; });
  for (let k = 0; k < 12; k++) {
    await pg.evaluate(() => window.__dbg.game.debugStep(20));
    const s = await pg.evaluate(() => { const m = window.__dbg.game.mode; return { state: m.state, t: m.raceT | 0, res: !!document.querySelector('.dialog.result') }; });
    if (k % 3 === 0 || s.res) console.log(' t', JSON.stringify(s));
    if (s.res) break;
  }
  await pg.waitForTimeout(1500);
  await pg.screenshot({ path: `${OUT}/arcade_result.png` });
  console.log('result', await pg.evaluate(() => document.querySelector('.dialog.result .reward')?.textContent), await sel());
  console.log(await pick('レース設定に戻る'));
  await pg.waitForTimeout(2500);
  console.log('back', await sel());
};
