// ストーリーのニュルブルクリンク 北コース：西池袋のポーズメニューのエリア切り替えから北コースへ → T13 の駐車場のメニュー（中古車店）
// → ライバルにパッシング → 自動走行 → ウィンドウ → SP バトル（負け・勝ち）→ T13 でセーブ → タイトルから再開
module.exports = async (pg, OUT) => {
  const st = () => pg.evaluate(() => { const g = window.__dbg.game, m = g.mode, c = m.P?.car || m.session?.player?.car; const bt = m.bt; return { mode: m.constructor.name, sec: m.sectionName?.(), v: c ? +(c.speed * 3.6).toFixed(0) : null, rivals: m.session?.entries.filter((e) => e.rival).map((e) => e.rival.id + ':' + (e.car.speed * 3.6).toFixed(0)), bt: bt && { phase: bt.phase, gap: bt.gap && +bt.gap.toFixed(1), spP: bt.spP && +bt.spP.toFixed(1), spR: bt.spR && +bt.spR.toFixed(1), rv: +(bt.e.car.speed * 3.6).toFixed(0) }, dialog: !!m.dialog, wins: g.story.wins, money: g.story.money, atT13: m.atT13 }; });
  await pg.evaluate(() => { const { game } = window.__dbg; const { TownMode, newGameState } = window.__dbgModes; game.story = newGameState(); game.story.wins = +(window.__wins || 0); game.story.money = 30000000; game.setMode(new TownMode(game, { area: 'west' })); });
  await pg.waitForTimeout(1500);
  // ポーズ → エリア切り替え → ニュルブルクリンク 北コース（メニューを文字で探して選ぶ）
  const pick = async (text) => {
    const ok = await pg.evaluate((text) => { const items = [...document.querySelectorAll('.screen.dialog .menu .item, .screen.dialog .menu > *')]; const it = items.find((x) => x.textContent.includes(text)); if (!it) return items.map((x) => x.textContent.slice(0, 20)).join(' | '); it.click(); return true; }, text);
    if (ok !== true) console.log('NOT FOUND', text, ok);
    await pg.waitForTimeout(300);
  };
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300);
  await pick('エリア切り替え');
  await pg.screenshot({ path: OUT + '/nr_menu.png' });
  await pick('ニュルブルクリンク 北コース');
  await pg.waitForTimeout(2500);
  console.log('enter', JSON.stringify(await st()));
  await pg.evaluate(() => window.__dbg.game.debugStep(1));
  await pg.screenshot({ path: OUT + '/nr_t13.png' });
  // T13 の駐車場のメニュー → 中古車店
  await pg.evaluate(() => { const m = window.__dbg.game.mode; m.update(0.016); });
  console.log('t13 prompt', await pg.evaluate(() => window.__dbg.game.mode.hud.prompt.textContent));
  await pg.evaluate(() => window.__dbg.game.mode.openT13());
  await pg.waitForTimeout(300);
  await pg.screenshot({ path: OUT + '/nr_t13_menu.png' });
  await pick('中古車店');
  await pg.waitForTimeout(600);
  await pg.screenshot({ path: OUT + '/nr_dealer.png' });
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(1500);
  console.log('after shop', JSON.stringify(await st()));
  // ライバルの後ろへ置いてパッシング
  const pass = () => pg.evaluate(() => { const m = window.__dbg.game.mode; const e = m.session.entries.find((x) => x.rival && !(x.cool > 0)) || m.session.entries.find((x) => x.rival); if (!e) return 'no rival'; e.cool = 0; const pr = m.path.project(e.car.x, e.car.z, -1); const p = window.__dbgLanePose(m.path.C, pr.s - 25); m.P.car.place(p.x, p.z, p.h, e.car.speed, p.y); window.__dbg.game.debugStep(0.1); const t = m.findFlashTarget(); if (!t) return 'no target'; m.challenge(t); return t.rival.id; });
  console.log('challenge', await pass());
  await pg.evaluate(() => window.__dbg.game.debugStep(2));
  console.log('encounter', JSON.stringify(await st()));
  await pg.screenshot({ path: OUT + '/nr_encounter.png' });
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
  await pg.evaluate(() => window.__dbg.game.debugStep(4));
  console.log('start', JSON.stringify(await st()));
  // 負け：プレイヤーはアクセルを踏まない
  await pg.evaluate(() => { const m = window.__dbg.game.mode; m.session.readPlayerInput = () => { if (!m.P.ai) m.P.car.input = { throttle: 0.2, brake: 0, steer: 0 }; }; });
  for (let k = 0; k < 20; k++) { await pg.evaluate(() => window.__dbg.game.debugStep(3)); const s = await st(); console.log(' t', JSON.stringify(s.bt), s.v, s.sec); if (!s.bt || s.bt.phase !== 'race') break; if (k === 2) await pg.screenshot({ path: OUT + '/nr_battle.png' }); }
  await pg.screenshot({ path: OUT + '/nr_result.png' });
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
  console.log('after lose', JSON.stringify(await st()));
  // 勝ち：プレイヤーを AI で走らせ、ライバルを遅くする
  console.log('challenge2', await pass());
  await pg.evaluate(() => window.__dbg.game.debugStep(2));
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(200);
  await pg.evaluate(() => window.__dbg.game.debugStep(4));
  await pg.evaluate(() => { const { RaceAI } = window.__dbg; const m = window.__dbg.game.mode; const ai = new RaceAI(m.P.car, m.path, 1.0); m.session.readPlayerInput = (dt) => { if (!m.P.ai) ai.update(dt, []); }; if (m.bt) m.bt.e.ai.vmax = 60 / 3.6; });
  for (let k = 0; k < 30; k++) { await pg.evaluate(() => window.__dbg.game.debugStep(3)); const s = await st(); if (k % 3 === 0) console.log(' t', JSON.stringify(s.bt), s.v, s.sec); if (!s.bt || s.bt.phase !== 'race') break; }
  console.log('end2', JSON.stringify(await st()));
  await pg.screenshot({ path: OUT + '/nr_win.png' });
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(400);
  // T13 でセーブ → タイトルから再開
  await pg.evaluate(() => { const g = window.__dbg.game; g.setMode(new window.__dbgModes.NringFreeMode(g, {})); });
  await pg.waitForTimeout(1500);
  await pg.evaluate(() => window.__dbg.game.mode.openT13()); await pg.waitForTimeout(200);
  await pick('セーブする');
  const saved = await pg.evaluate(() => { const s = JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /save|story/i.test(k)) || '{}')); return { area: s.area, pos: s.pos }; });
  console.log('saved', JSON.stringify(saved));
  // タイトルの「つづきから」と同じ処理：T13 から始まる
  await pg.evaluate(() => { const g = window.__dbg.game; const { TitleMode } = window.__dbgModes; const t = new TitleMode(g); t.game = g; const s = JSON.parse(JSON.stringify(g.story)); s.area = 'nring_ns'; t.startStory(s); });
  await pg.waitForTimeout(2500);
  console.log('resume', JSON.stringify(await st()));
};
