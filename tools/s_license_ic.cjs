// 国際C-C（鈴鹿）の実技試験・模擬レースの確認。国内B・A・STEP3 は取得済みにして始める。
// usage: OUT=dir SCRIPT=tools/s_license_ic.cjs TEST=IC-01 node tools/smoke.cjs
//   ニュル：STAGE='^ニュルブルクリンク走行' GRANT=B,A,R,IC TEST=N-07（STAGE は段階の行の正規表現、GRANT は取得済みにする段階）
//   ニュル24h：STAGE='^ニュル24h出場' GRANT=B,A,R,IC,N,DPN,E,NLS PRE=24H-01:650 TEST=24H-02 [ENDING=1]
//   （PRE：合格済みにする試験と自己ベスト。ENDING：数秒走ったあと、クラス2位で完走したことにしてエンディングを確認）
//   IC-01〜11：自分の車をお手本の運転で走らせる。IC-12：AI で数十秒走り、中断セーブ → 再開 → リタイアで結果
module.exports = async (pg, OUT) => {
  const TEST = process.env.TEST || 'IC-01';
  const items = () => pg.evaluate(() => [...document.querySelectorAll('.menu-item')].map((b) => b.textContent.slice(0, 60)).join('\n'));
  const clickLabel = async (re) => {
    const i = await pg.evaluate((src) => { const r = new RegExp(src); return [...document.querySelectorAll('.menu-item')].findIndex((b) => r.test(b.textContent) && !b.classList.contains('disabled')); }, re);
    if (i < 0) throw new Error('menu not found: ' + re + ' / ' + (await items()));
    await pg.evaluate((k) => document.querySelectorAll('.menu-item')[k].click(), i);
    await pg.waitForTimeout(300);
  };
  const openCenter = async () => {
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
    await clickLabel('^ライセンスセンター');
    await clickLabel(process.env.STAGE || '^国際C-Cライセンス');
  };
  if (process.env.LINE) await pg.evaluate(() => { window.__dbg.game.settings.lineAssist = true; }); // 走行ラインのアシストを ON
  await pg.evaluate((P) => { window.__pre = P; }, process.env.PRE ? process.env.PRE.split(',') : []);
  await pg.evaluate((G) => { const { game } = window.__dbg; const { TownMode, newGameState } = window.__dbgModes; game.story = newGameState(); game.story.licenses = { tests: {}, granted: Object.fromEntries(G.map((k) => [k, '2026-01-01'])), raceFinishes: 5, stats: { attempts: 0, incidents: 0 } }; for (const p of (window.__pre || [])) { const [id, v] = p.split(':'); game.story.licenses.tests[id] = { tries: 1, passes: 1, medal: 'silver', best: +v }; } game.setMode(new TownMode(game)); }, (process.env.GRANT || 'B,A,R').split(','));
  await pg.waitForTimeout(1500);
  await openCenter();
  await pg.screenshot({ path: OUT + '/ic_stage.png' });
  console.log('stage\n' + (await items()));
  await clickLabel(TEST);
  await pg.screenshot({ path: OUT + '/ic_brief.png' });
  console.log('brief', await pg.evaluate(() => document.querySelector('.panel').innerText.slice(0, 500)));
  if (TEST === 'IC-12' || TEST === 'E-10') {
    await clickLabel('模擬レースを始める|決勝を始める|試験を始める');
    await pg.waitForTimeout(2500);
    // 自分の車も AI で（シグナル消灯まではブレーキ）
    await pg.evaluate(() => { const m = window.__dbg.game.mode, { RaceAI } = window.__dbg; m.P.ai = new RaceAI(m.P.car, m.path, 0.95, { level: 'pro' }); m.P.aiOverride = () => { if (m.state !== 'grid') return false; m.P.car.input = { throttle: 0, brake: 1, steer: 0 }; return true; }; m.session.readPlayerInput = () => {}; });
    for (let k = 0; k < 9; k++) {
      await pg.evaluate(() => window.__dbg.game.debugStep(5));
      console.log(await pg.evaluate(() => { const m = window.__dbg.game.mode; const o = m.trk.get(m.P); return JSON.stringify({ state: m.state, t: +m.raceT.toFixed(1), dist: +o.tr.dist.toFixed(0), pos: m.raceOrder().findIndex((x) => x.e === m.P) + 1, pen: m.pen.list, warn: m.pen.warn }); }));
      if (k === 1) await pg.screenshot({ path: OUT + '/ic12_start.png' });
    }
    await pg.screenshot({ path: OUT + '/ic12_run.png' });
    // 中断セーブ
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
    console.log('pause\n' + (await items()));
    await clickLabel('中断セーブ');
    await pg.waitForTimeout(3500);
    console.log('suspend', await pg.evaluate(() => { const S = window.__dbg.game.story.licenses.suspend; return S ? `${S.testId} t=${S.raceT.toFixed(1)} cars=${S.cars.length} lap=${S.cars[0].tr.lap} dist=${S.cars[0].tr.dist.toFixed(0)}` : 'none'; }));
    await openCenter();
    await clickLabel(TEST);
    console.log('brief2\n' + (await items()));
    await clickLabel('中断したレースを再開');
    await pg.waitForTimeout(2500);
    console.log('resumed', await pg.evaluate(() => { const m = window.__dbg.game.mode; const o = m.trk.get(m.P); return JSON.stringify({ state: m.state, t: +m.raceT.toFixed(1), dist: +o.tr.dist.toFixed(0), pos: m.raceOrder().findIndex((x) => x.e === m.P) + 1 }); }));
    await pg.evaluate(() => window.__dbg.game.debugStep(3));
    await pg.screenshot({ path: OUT + '/ic12_resumed.png' });
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
    await clickLabel('リタイア');
    await pg.waitForTimeout(1500);
    await pg.screenshot({ path: OUT + '/ic12_result.png' });
    console.log('result', await pg.evaluate(() => (document.querySelector('.license .panel') || {}).innerText));
    console.log('rec', await pg.evaluate((T) => JSON.stringify(window.__dbg.game.story.licenses.tests[T] || null), TEST), await pg.evaluate(() => !!window.__dbg.game.story.licenses.suspend));
    return;
  }
  if (TEST === 'DPN-10' || /^NLS|^24H-02/.test(TEST)) {
    // 混走：お手本の運転で 60秒走り、中断セーブ → 再開 → 数秒走る
    const st = () => pg.evaluate(() => { const m = window.__dbg.game.mode; return m.run ? JSON.stringify({ state: m.state, t: +m.run.t.toFixed(1), s: +m.run.sAbs.toFixed(0), lapN: m.run.lapN, act: m.others.filter((o) => o.active !== false).length, sleep: m.others.filter((o) => o.e.sleep).length, flag: m.run.flag }) : 'other'; });
    await clickLabel('試験を始める|決勝を始める');
    await pg.waitForTimeout(2500);
    await pg.evaluate(() => window.__dbg.game.mode.debugAuto());
    for (let k = 0; k < (+process.env.STEPS || 12); k++) { await pg.evaluate(() => window.__dbg.game.debugStep(5)); console.log(await st()); if (k === 4) await pg.screenshot({ path: OUT + '/dpn10_run.png' }); }
    await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
    console.log('pause\n' + (await items()));
    await clickLabel('中断セーブ');
    await pg.waitForTimeout(3500);
    console.log('suspend', await pg.evaluate(() => { const S = window.__dbg.game.story.licenses.suspendRun; return S ? `${S.testId} t=${S.run.t.toFixed(1)} s=${S.run.sAbs.toFixed(0)} others=${S.others.length} active=${S.others.filter((o) => o.active).length}` : 'none'; }));
    await openCenter();
    await clickLabel(TEST);
    console.log('brief2\n' + (await items()));
    await clickLabel('中断した試験を再開');
    await pg.waitForTimeout(2500);
    console.log('resumed', await st());
    await pg.evaluate(() => window.__dbg.game.mode.debugAuto());
    for (let k = 0; k < 3; k++) { await pg.evaluate(() => window.__dbg.game.debugStep(3)); console.log(await st()); }
    await pg.screenshot({ path: OUT + '/dpn10_resumed.png' });
    console.log('hud', await pg.evaluate(() => document.querySelector('.hud')?.innerText.replace(/\n+/g, ' | ').slice(0, 600)));
    if (process.env.NIGHT) { // 夜の見た目：時刻を進めたことにする
      await pg.evaluate((p) => { const m = window.__dbg.game.mode; m.run.prog = +p; m.run.sAbs = m.run.L * (1 + +p); }, process.env.NIGHT);
      await pg.evaluate(() => window.__dbg.game.debugStep(2));
      await pg.screenshot({ path: OUT + '/h24_night.png' });
      console.log('night', await pg.evaluate(() => { const m = window.__dbg.game.mode; return `hour=${m.run.hour?.toFixed(2)} nightK=${m.run.nightK?.toFixed(2)} wet=${m.run.wetNow}`; }));
    }
    if (process.env.ENDING) {
      await pg.evaluate(() => { const m = window.__dbg.game.mode; m.run.done = true; m.run.result = { pass: true, value: 2, reasons: [], detail: { t: 5000, maxV: 220, laps: [] }, stats: { classN: 16, stops: 3 }, incident: false }; m.finish(); });
      await pg.waitForTimeout(3000);
      await pg.screenshot({ path: OUT + '/h24_ending.png' });
      console.log('ending', await pg.evaluate(() => document.querySelector('.lic-ending')?.innerText.slice(0, 300)));
      await pg.waitForTimeout(2000);
      await pg.keyboard.press('Space'); await pg.waitForTimeout(800);
      await pg.screenshot({ path: OUT + '/h24_result.png' });
      console.log('result', await pg.evaluate(() => (document.querySelector('.license .panel') || {}).innerText));
      console.log('granted', await pg.evaluate(() => JSON.stringify(window.__dbg.game.story.licenses.granted)));
    }
    return;
  }
  await clickLabel('試験を始める');
  await pg.waitForTimeout(2500);
  await pg.evaluate(() => window.__dbg.game.mode.debugAuto());
  let shot = 0;
  for (let k = 0; k < 2400; k++) {
    await pg.evaluate(() => window.__dbg.game.debugStep(1));
    const s = await pg.evaluate(() => { const m = window.__dbg.game.mode; return m.run ? { state: m.state, t: +m.run.t.toFixed(1), s: +m.run.sAbs.toFixed(0), pos: m.run.pos, flag: m.run.flag, sc: m.run.scPhase, lights: m.run.lights, done: m.run.done } : { state: 'other' }; });
    if (k % 10 === 0) console.log(JSON.stringify(s));
    if (s.t > (+process.env.SHOT1 || 4) && shot === 0) { shot = 1; await pg.screenshot({ path: OUT + '/ic_run.png' }); }
    if (s.t > (+process.env.SHOT2 || 1e9) && shot === 1) { shot = 2; await pg.screenshot({ path: OUT + '/ic_run2.png' }); }
    if (s.state === 'done') break;
  }
  await pg.waitForTimeout(2000);
  await pg.screenshot({ path: OUT + '/ic_result.png' });
  console.log('result', await pg.evaluate(() => (document.querySelector('.license .panel') || {}).innerText));
};
