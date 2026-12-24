// ストーリー：耐久レース（エントリー → 決勝。時間を短くして、ライバルのピットイン（給油）・チェッカー・結果を確かめる）
// usage: OUT=dir SCRIPT=tools/s_endurance.cjs node tools/smoke.cjs   （KEY=tsukuba_2000 など、DUR=秒）
module.exports = async (pg, OUT) => {
  const KEY = process.env.KEY || 'tsukuba_2000', DUR = Number(process.env.DUR || 300);
  const clickLabel = async (re) => {
    const i = await pg.evaluate((src) => { const r = new RegExp(src); return [...document.querySelectorAll('.menu-item')].findIndex((b) => r.test(b.textContent) && !b.disabled); }, re);
    if (i < 0) throw new Error('menu not found: ' + re + ' / ' + (await pg.evaluate(() => [...document.querySelectorAll('.menu-item')].map((b) => b.textContent).join(' | '))));
    await pg.evaluate((k) => document.querySelectorAll('.menu-item')[k].click(), i);
    await pg.waitForTimeout(300);
  };
  // AILEVEL=ultra など：ライバルの AI レベル
  if (process.env.AILEVEL) await pg.evaluate((l) => { window.__dbg.game.settings.aiLevel = l; window.__dbg.setAiLevel(l); }, process.env.AILEVEL);
  await pg.evaluate(() => { const { game } = window.__dbg; const { TownMode, newGameState } = window.__dbgModes; const st = game.story = newGameState(); st.money = 3000000; game.setMode(new TownMode(game)); });
  await pg.waitForTimeout(1500);
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
  await clickLabel('^走る');
  await clickLabel('サーキットレース（8台出走）');
  console.log('menu', await pg.evaluate(() => [...document.querySelectorAll('.menu-item')].map((b) => b.textContent.slice(0, 40)).join('\n')));
  const circ = { tsukuba_2000: 'つくば', suzuka_gp: '鈴鹿', fuji_gp: '富士', sodegaura_gp: '袖ヶ浦', motegi_gp: '茂木', sugo_gp: '菅生', nring_gp: 'ニュル GP', nring_24h: 'ニュル 24時間' }[KEY];
  await clickLabel('耐久レース：' + circ + '.*24分');
  await pg.screenshot({ path: OUT + '/endu_entry.png' });
  await clickLabel('参加する'); await pg.waitForTimeout(2500);
  await clickLabel('プラクティスを省略');
  await clickLabel('予選を省略'); await pg.waitForTimeout(500);
  await pg.screenshot({ path: OUT + '/endu_hub.png' });
  await clickLabel('決勝（24分プチ耐久）'); await pg.waitForTimeout(2500);
  // 時間を短くし、ライバルの燃料を少なくしてピットインさせる。プレイヤーの車も AI で走らせる
  await pg.evaluate((DUR) => {
    const m = window.__dbg.game.mode;
    m.dur = DUR;
    m.cars.forEach((e, k) => { if (e !== m.P) e.car.fuel.liters = 1.2 + k * 0.4; });
    const AI = m.cars[1].ai.constructor;
    m.session.controlsEnabled = false; m.P.ai = new AI(m.P.car, m.path, 0.9, {});
    m.session.readPlayerInput = function () {};
  }, DUR);
  console.log('levels', await pg.evaluate(() => window.__dbg.game.mode.cars.map((e) => e.ai && e.ai.level).join(',')));
  const st = () => pg.evaluate(() => { const m = window.__dbg.game.mode; return { t: +m.raceT.toFixed(0), state: m.state, flag: m.flag, cars: m.raceOrder().map((x) => `${x.e.id.slice(0, 6)}:L${x.o.finish != null ? x.o.finLaps + '🏁' : x.o.tr.lap}${x.e.pit ? `/${x.e.pit.state[0]}${x.e.pit.stops}` : ''}/${x.e.car.fuel ? x.e.car.fuel.liters.toFixed(1) : '-'}L`).join(' ') }; });
  let shot = false;
  for (let k = 0; k < 200; k++) {
    await pg.evaluate(() => window.__dbg.game.debugStep(5));
    const x = await st();
    if (k % 6 === 0) console.log(JSON.stringify(x));
    if (!shot && /\/l|\/s/.test(x.cars)) { shot = true; await pg.screenshot({ path: OUT + '/endu_pit.png' }); console.log('pit', JSON.stringify(x)); }
    if (x.state === 'result') break;
  }
  await pg.waitForTimeout(1500);
  console.log(JSON.stringify(await st()));
  await pg.screenshot({ path: OUT + '/endu_result.png' });
  console.log(await pg.evaluate(() => [...document.querySelectorAll('.rec-table tr')].map((r) => r.textContent).join('\n')));
};
