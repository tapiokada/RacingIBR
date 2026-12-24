// ストーリー：サーキットレースの決勝でピットイン（ピットロードへ → ボックスで停止 → タイヤ・給油を選ぶ → 作業 → 出口）
// usage: OUT=dir SCRIPT=tools/s_pitstop.cjs node tools/smoke.cjs   （KEY=suzuka_gp など）
module.exports = async (pg, OUT) => {
  const KEY = process.env.KEY || 'suzuka_gp';
  const clickLabel = async (re) => {
    const i = await pg.evaluate((src) => { const r = new RegExp(src); return [...document.querySelectorAll('.menu-item')].findIndex((b) => r.test(b.textContent) && !b.disabled); }, re);
    if (i < 0) throw new Error('menu not found: ' + re + ' / ' + (await pg.evaluate(() => [...document.querySelectorAll('.menu-item')].map((b) => b.textContent).join(' | '))));
    await pg.evaluate((k) => document.querySelectorAll('.menu-item')[k].click(), i);
    await pg.waitForTimeout(300);
  };
  await pg.evaluate(() => { const { game } = window.__dbg; const { TownMode, newGameState } = window.__dbgModes; const st = game.story = newGameState(); st.money = 3000000; st.owned.tire_race_m = 1; st.owned.tire_race_s = 1; st.garage[0].equipped.tire = 'tire_race_m'; game.setMode(new TownMode(game)); });
  await pg.waitForTimeout(1500);
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
  await clickLabel('^走る');
  await clickLabel('サーキットレース（8台出走）');
  const circ = { tsukuba_2000: 'つくば', suzuka_gp: '鈴鹿', fuji_gp: '富士', sodegaura_gp: '袖ヶ浦', motegi_gp: '茂木', sugo_gp: '菅生', nring_gp: 'ニュル GP', nring_24h: 'ニュル 24時間' }[KEY];
  await clickLabel('サーキットレース：' + circ);
  await clickLabel('参加する'); await pg.waitForTimeout(2500);
  await clickLabel('プラクティスを省略');
  await clickLabel('予選を省略'); await pg.waitForTimeout(500);
  await clickLabel('決勝'); await pg.waitForTimeout(2500);
  await pg.evaluate(() => window.__dbg.game.debugStep(8)); // スタート
  // ピットロードの入口の先へ置き、アクセル一定で走らせる（ハンドルは車線に沿うよう少しだけ）
  const info = await pg.evaluate(() => {
    const m = window.__dbg.game.mode, C = m.path.C, P = C.pit, L = C.length, car = m.P.car;
    const s = P.pts[1][0] + 5, i = Math.round(((s + L) % L) / L * C.n) % C.n, lat = C.hw[i] + P.dIn[i] + P.w[i] / 2;
    car.place(C.x[i] - C.tz[i] * lat, C.z[i] + C.tx[i] * lat, Math.atan2(C.tx[i], C.tz[i]), 15);
    const tr = m.trk.get(m.P).tr; tr.prevS = null; tr.hint = -1; car.fuel.liters = 30;
    const ses = m.session;
    ses.readPlayerInput = function () { if (!this.controlsEnabled) { car.input = { throttle: 0, brake: Math.abs(car.vu) < 1.5 ? 1 : this.coastBrake || 0, steer: 0 }; return; } const q = m.path.project(car.x, car.z, -1), j = q.i, want = C.hw[j] + Math.max(0, P.dIn[j]) + (P.w[j] > 0 ? P.w[j] / 2 : 0); car.input = { throttle: 0.7, brake: 0, steer: Math.max(-1, Math.min(1, (want - q.lat) * 0.15 - (car.vv || 0) * 0.1)) }; this.inputFilter && this.inputFilter(car); };
    return { s, lat: +lat.toFixed(1), box: m.pitStop.boxS.toFixed(0), fuel: car.fuel.liters.toFixed(1) };
  });
  console.log('placed', JSON.stringify(info));
  const st = () => pg.evaluate(() => { const m = window.__dbg.game.mode, c = m.P.car; return { state: m.pitStop.state, kmh: +(c.speed * 3.6).toFixed(1), prompt: m.hud.prompt.textContent, raceT: +m.raceT.toFixed(1) }; });
  let maxKmh = 0;
  for (let k = 0; k < 60; k++) { await pg.evaluate(() => window.__dbg.game.debugStep(0.5)); const x = await st(); if (x.state === 'lane') maxKmh = Math.max(maxKmh, x.kmh); if (x.state === 'menu') break; if (k % 6 === 0) console.log(JSON.stringify(x)); }
  console.log('lane max km/h', maxKmh, JSON.stringify(await st()));
  await pg.screenshot({ path: OUT + '/pit_menu_tire.png' });
  await clickLabel('ソフト（新品）に交換');
  await pg.screenshot({ path: OUT + '/pit_menu_fuel.png' });
  console.log('fuel menu', await pg.evaluate(() => [...document.querySelectorAll('.menu-item')].map((b) => b.textContent).join(' | ')));
  await clickLabel('^10L');
  const t0 = await st();
  console.log('service start', JSON.stringify(t0));
  await pg.evaluate(() => window.__dbg.game.debugStep(3));
  await pg.screenshot({ path: OUT + '/pit_service.png' });
  for (let k = 0; k < 40; k++) { const x = await st(); if (x.state !== 'service') break; await pg.evaluate(() => window.__dbg.game.debugStep(0.5)); }
  const t1 = await st();
  console.log('service end', JSON.stringify(t1), 'work', (t1.raceT - t0.raceT).toFixed(1), 's');
  console.log('after', JSON.stringify(await pg.evaluate(() => { const m = window.__dbg.game.mode, c = m.P.car; return { tire: m.mine.equipped.tire, rt: c.rt && c.rt.compound, mu: c.spec.mu.toFixed(2), fuel: c.fuel.liters.toFixed(1), money: window.__dbg.game.story.money, life: c.rt.life }; })));
  for (let k = 0; k < 40; k++) { await pg.evaluate(() => window.__dbg.game.debugStep(0.5)); const x = await st(); if (x.state === 'none') { console.log('out', JSON.stringify(x)); break; } }
  await pg.screenshot({ path: OUT + '/pit_out.png' });
};
