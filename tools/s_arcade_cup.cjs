// ARCADE のカップ戦（B12）と車種選択（B14）の確認：タイトル → ARCADE → カップ戦 → ノーマル車（28車種のグリッド）→ カップ → 条件 → 全レース → 最終結果
// usage: SCRIPT=tools/s_arcade_cup.cjs OUT=<dir> node tools/smoke.cjs（CUP=カップの名前の一部・既定は関東。NIGHT=1 で夜、WEAR=1 で摩耗、FUEL=1 で燃料、
//   FUELLAPS=n：燃料の積み込みを ◀▶ で n 回右へ（1＝1.5周分）。燃料 ON のときは自分の車（AI が運転）だけ燃料を減らさない＝ピットに入らないので）
// 各レースで：積み込んだ量・ライバルのピットの回数（タイヤ）・順位表に出た PIT の表示・ガス欠した車。カップの後：解放（次のカップ・カラーリング）・遊んだ回数
module.exports = async (pg, OUT) => {
  const key = async (k, n = 1, wait = 120) => { for (let i = 0; i < n; i++) { await pg.keyboard.press(k); await pg.waitForTimeout(wait); } };
  const sel = () => pg.evaluate(() => { const s = [...document.querySelectorAll('.menu-item.sel .label')].pop(); const t = document.querySelector('.menu-title, .panel-title'); return `${t ? t.textContent : ''} | ${s ? s.textContent : '-'}`; });
  const pick = async (text) => {
    for (let i = 0; i < 60; i++) { const s = await sel(); if (s.split(' | ')[1].includes(text)) { await key('Enter', 1, 500); return s; } await key('ArrowDown', 1, 40); }
    throw new Error('not found: ' + text + ' / ' + (await sel()));
  };
  const fits = () => pg.evaluate(() => { const d = document.documentElement; const over = [...document.querySelectorAll('.carsel, .cup-panel, .cs-grid')].map((e) => `${e.className}:${e.scrollHeight > e.clientHeight + 1 ? 'SCROLL' : 'ok'}:${Math.round(e.getBoundingClientRect().bottom)}`); return { page: d.scrollHeight <= 720 && d.scrollWidth <= 1280, over }; });
  await pg.evaluate(() => { try { localStorage.removeItem('ibr.arcade.v1'); localStorage.removeItem('ibr.arcade.stats.v1'); } catch (e) { /* */ } });
  console.log(await pick('ARCADE'));
  console.log(await pick('カップ戦'));
  console.log(await pick('ノーマル車'));
  await pg.waitForTimeout(1500);
  const cards = await pg.evaluate(() => document.querySelectorAll('.cs-card').length);
  console.log('car select cards', cards, JSON.stringify(await fits()));
  await pg.screenshot({ path: `${OUT}/carsel_list.png` });
  await key('Tab', 1, 400); // 戦闘力の順
  await key('ArrowRight', 2); await key('ArrowDown', 1, 600);
  console.log('sorted', await pg.evaluate(() => `${document.querySelector('.cs-sortbtn.sel')?.textContent} | ${document.querySelector('.cs-card.sel .cs-name')?.textContent} | ${document.querySelector('.cs-dname')?.textContent}`));
  await pg.waitForTimeout(800);
  await pg.screenshot({ path: `${OUT}/carsel_rating.png` });
  await key('Tab', 4, 200); // 登録順に戻す
  await key('ArrowUp', 1); await key('ArrowLeft', 2);
  console.log('pick', await pg.evaluate(() => document.querySelector('.cs-card.sel .cs-name')?.textContent));
  await key('Enter', 1, 600);
  console.log(await pick(process.env.CUP || '関東'));
  if (process.env.NIGHT) { await key('ArrowDown', 1); await key('ArrowRight', 1); await key('ArrowUp', 1); }
  if (process.env.WEAR) { await key('ArrowDown', 2); await key('ArrowRight', 1); await key('ArrowUp', 2); }
  if (process.env.FUEL) { await key('ArrowDown', 3); await key('ArrowRight', 1); await key('ArrowUp', 3); }
  if (process.env.FUELLAPS) { await key('ArrowDown', 4); await key('ArrowRight', +process.env.FUELLAPS); await key('ArrowUp', 4); }
  console.log('setup', await pg.evaluate(() => [...document.querySelectorAll('.menu-item .label')].map((x) => x.textContent).join(' / ')));
  await pg.screenshot({ path: `${OUT}/cup_setup.png` });
  console.log(await pick('カップ開始'));
  for (let race = 1; race <= 6; race++) {
    await pg.waitForTimeout(600);
    console.log('hub', JSON.stringify(await fits()), await sel());
    await pg.screenshot({ path: `${OUT}/cup_hub${race}.png` });
    if (await pg.evaluate(() => !!document.querySelector('.cup-final'))) { console.log('final', await pg.evaluate(() => document.querySelector('.cup-final').textContent), '|', await pg.evaluate(() => document.querySelector('.cup-panel .reward')?.textContent || '-')); break; }
    await pick('スタート');
    await pg.waitForTimeout(2500);
    console.log(' race', JSON.stringify(await pg.evaluate(() => { const m = window.__dbg.game.mode; return { mode: m.constructor.name, laps: m.laps, grid: m.grid?.indexOf('player'), night: !!m.night, sw: !!m.P.car.sw, wearK: m.P.car.tireWearK, fuelRate: m.P.car.fuelRate, label: m.wk.arcade?.label }; })));
    await pg.evaluate(() => { const { game, RaceAI } = window.__dbg; const m = game.mode; const ai = new RaceAI(m.P.car, m.path, 1.0); m.P.car.auto = true; m.P.ai = ai; if (m.arcFuel) m.P.car.fuelRate = 0; });
    console.log(' fuel', JSON.stringify(await pg.evaluate(() => { const m = window.__dbg.game.mode; return { note: m.fuelNote || null, cars: m.cars.map((e) => `${e.id}:${e.car.fuel ? e.car.fuel.liters.toFixed(1) : '-'}/${e.fuelEst ? e.fuelEst.toFixed(2) : '-'}`) }; })));
    const pitTags = new Set(); let shot = false;
    await pg.evaluate(() => window.__dbg.game.debugStep(40));
    if (race === 1) await pg.screenshot({ path: `${OUT}/cup_race.png` });
    for (let k = 0; k < 60; k++) {
      await pg.evaluate(() => window.__dbg.game.debugStep(30));
      for (const t of await pg.evaluate(() => [...document.querySelectorAll('.hud .standings .behind')].map((x) => x.textContent).filter((x) => /PIT|燃費/.test(x)))) pitTags.add(t);
      if (pitTags.size && !shot) { shot = true; await pg.screenshot({ path: `${OUT}/cup_pit${race}.png` }); }
      if (await pg.evaluate(() => !!document.querySelector('.dialog.result') || window.__dbg.game.mode.state === 'result')) break;
    }
    await pg.waitForTimeout(1800);
    console.log(' result', await pg.evaluate(() => document.querySelector('.dialog.result .reward')?.textContent), await pg.evaluate(() => { const P = window.__dbg.game.mode.P; return P.car.sw ? Math.round(P.car.sw.avgLife() * 100) + '%' : '-'; }));
    console.log(' pits', JSON.stringify(await pg.evaluate(() => { const m = window.__dbg.game.mode; return m.cars.filter((e) => e.pit).map((e) => `${e.id}:${e.pit.stops}(${e.pit.tireStops})${e.car.fuel && e.car.fuel.liters <= 0 ? ' DRY' : ''}${e.car.fuel ? ` ${e.car.fuel.liters.toFixed(1)}L` : ''}`); })), 'tags', [...pitTags].join(','));
    await pg.screenshot({ path: `${OUT}/cup_result${race}.png` });
    await pick('カップの');
    await pg.waitForTimeout(2500);
  }
  console.log('records', await pg.evaluate(() => localStorage.getItem('ibr.arcade.v1')));
  await pick('カップ選択に戻る');
  await pg.waitForTimeout(400);
  await pg.screenshot({ path: `${OUT}/cup_list.png` });
  console.log('cups', await pg.evaluate(() => [...document.querySelectorAll('.menu-item')].map((x) => `${x.querySelector('.label')?.textContent}${x.classList.contains('disabled') ? '[x]' : ''}: ${x.querySelector('.sub')?.textContent}`).join('\n  ')));
  console.log('stats', await pg.evaluate(() => localStorage.getItem('ibr.arcade.stats.v1')));
};
