// ストーリー：ライセンスセンター（一覧・ブリーフィング・筆記試験・実技試験・結果）
// 国内Bは取得済みにして始める。usage: OUT=dir SCRIPT=tools/s_license.cjs node tools/smoke.cjs   （TEST=B-03 など：実技試験。自分の車をお手本の運転で走らせる）
module.exports = async (pg, OUT) => {
  const TEST = process.env.TEST || 'B-03';
  const items = () => pg.evaluate(() => [...document.querySelectorAll('.menu-item')].map((b) => b.textContent.slice(0, 60)).join('\n'));
  const clickLabel = async (re) => {
    const i = await pg.evaluate((src) => { const r = new RegExp(src); return [...document.querySelectorAll('.menu-item')].findIndex((b) => r.test(b.textContent) && !b.classList.contains('disabled')); }, re);
    if (i < 0) throw new Error('menu not found: ' + re + ' / ' + (await items()));
    await pg.evaluate((k) => document.querySelectorAll('.menu-item')[k].click(), i);
    await pg.waitForTimeout(300);
  };
  await pg.evaluate(() => { const { game } = window.__dbg; const { TownMode, newGameState } = window.__dbgModes; game.story = newGameState(); game.story.licenses = { tests: {}, granted: { B: '2026-01-01' }, stats: { attempts: 0, incidents: 0 } }; game.setMode(new TownMode(game)); });
  await pg.waitForTimeout(1500);
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(400);
  await clickLabel('^ライセンスセンター');
  await pg.screenshot({ path: OUT + '/lic_center.png' });
  console.log('center\n' + (await items()));
  await clickLabel('国内Bライセンス');
  console.log('stageB\n' + (await items()));
  // 筆記（フラッグ）：最初の選択肢を選び続ける
  await clickLabel('B-02');
  await pg.screenshot({ path: OUT + '/lic_brief_quiz.png' });
  await clickLabel('筆記試験を始める');
  await pg.screenshot({ path: OUT + '/lic_quiz_flag.png' });
  for (let k = 0; k < 10; k++) await clickLabel('^A\\. ');
  await pg.screenshot({ path: OUT + '/lic_quiz_result.png' });
  console.log('quiz result', await pg.evaluate(() => document.querySelector('.license .panel').innerText.slice(0, 300)));
  await clickLabel('試験の一覧へ');
  if (/^A/.test(TEST)) { await clickLabel('戻る'); await clickLabel('国内Aライセンス'); }
  await clickLabel(TEST);
  await pg.screenshot({ path: OUT + '/lic_brief.png' });
  await clickLabel('試験を始める');
  await pg.waitForTimeout(2500);
  await pg.evaluate(() => window.__dbg.game.mode.debugAuto());
  let shot = 0;
  for (let k = 0; k < 900; k++) {
    await pg.evaluate(() => window.__dbg.game.debugStep(1));
    const s = await pg.evaluate(() => { const m = window.__dbg.game.mode; return m.run ? { state: m.state, t: +m.run.t.toFixed(1), s: +m.run.sAbs.toFixed(0), done: m.run.done } : { state: 'other' }; });
    if (k % 10 === 0) console.log(JSON.stringify(s));
    if (s.t > 4 && shot === 0) { shot = 1; await pg.screenshot({ path: OUT + '/lic_run.png' }); }
    if (s.t > (+process.env.SHOT2 || 1e9) && shot === 1) { shot = 2; await pg.screenshot({ path: OUT + '/lic_run2.png' }); }
    if (s.state === 'done') break;
  }
  await pg.waitForTimeout(2000);
  await pg.screenshot({ path: OUT + '/lic_result.png' });
  console.log('result', await pg.evaluate(() => (document.querySelector('.license .panel') || {}).innerText));
  console.log('rec', await pg.evaluate(() => JSON.stringify(window.__dbg.game.story.licenses)));
  await clickLabel('ライセンスセンターへ'); await pg.waitForTimeout(3000);
  await pg.screenshot({ path: OUT + '/lic_back.png' });
  console.log('back\n' + (await items()));
};
