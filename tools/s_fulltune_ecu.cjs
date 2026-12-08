// フルチューン（アーケード等）：80-Supra でECUをフルコンにして、セッティング画面に ECU の項目が（上の方に）出るか
module.exports = async (pg, OUT) => {
  await pg.evaluate(() => { localStorage.clear(); window.__dbg.game.mode.fullTune('80-Supra', (o) => { window.__picked = o; }); });
  await pg.waitForTimeout(500);
  const rowsTxt = () => pg.evaluate(() => [...document.querySelectorAll('.part-row')].map((r) => r.querySelector('.cat')?.textContent + '=' + r.querySelector('.pname')?.firstChild?.textContent));
  console.log((await rowsTxt()).join(' | '));
  for (let i = 0; i < 6; i++) {
    const name = await pg.evaluate(() => { const r = [...document.querySelectorAll('.part-row')].find((x) => x.querySelector('.cat')?.textContent.startsWith('ECU')); return r.querySelector('.pname').firstChild.textContent; });
    if (/フルコン/.test(name)) break;
    await pg.evaluate(() => { const r = [...document.querySelectorAll('.part-row')].find((x) => x.querySelector('.cat')?.textContent.startsWith('ECU')); r.querySelectorAll('.arrow')[1].click(); });
  }
  console.log('ECU row:', (await rowsTxt()).filter((x) => x.startsWith('ECU')));
  await pg.keyboard.press('Escape');
  await pg.waitForTimeout(500);
  const setup = await pg.evaluate(() => [...document.querySelectorAll('.setup-list .key-sep, .setup-list .hint')].map((e) => e.textContent));
  console.log('setup groups:', JSON.stringify(setup));
  await pg.screenshot({ path: OUT + '/supra.png' });
};
