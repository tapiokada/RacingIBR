// ニュルブルクリンク北コース：カルッセルのコンクリートのバンクの見え方
module.exports = async (pg, OUT) => {
  await pg.evaluate(() => { const { game } = window.__dbg; const { PracticeMode } = window.__dbgModes; const L = window.__dbgMap.LAYOUTS.find((l) => l.key === 'nring_ns'); game.setMode(new PracticeMode(game, { layout: L, kind: 'free', carId: '86-GR', equipped: window.__dbgStock('86-GR'), color: 0xeeeeee })); });
  await pg.waitForTimeout(3500);
  await pg.evaluate(() => { const m = window.__dbg.game.mode; const p = m.path.posAt(11990, -3.9); m.P.car.place(p.x, p.z, p.h, 0, p.y); m.state = 'run'; m.session.frozen = false; window.__dbg.game.debugStep(0.5); });
  await pg.waitForTimeout(600);
  await pg.screenshot({ path: `${OUT}/karussell_chase.png` });
  const views = [[11960, 0, 2.5, 11930, 2.0], [12040, -4, 4, 12000, 8], [12030, -5, 0, 12030, 20]];
  await pg.evaluate(() => { const m = window.__dbg.game.mode; m.update = () => {}; });
  let n = 0;
  for (const [s, lat, h, cs, clat] of views) {
    await pg.evaluate(([s, lat, h, cs, clat]) => { const m = window.__dbg.game.mode; const a = m.path.posAt(s, lat), c = m.path.posAt(cs, clat); const cam = window.__dbg.game.rig.camera; cam.position.set(c.x, c.y + h + 1.2, c.z); cam.lookAt(a.x, a.y, a.z); cam.fov = 65; cam.updateProjectionMatrix(); }, [s, lat, h, cs, clat]);
    await pg.waitForTimeout(700);
    await pg.screenshot({ path: `${OUT}/karussell_${n++}.png` });
  }
};
