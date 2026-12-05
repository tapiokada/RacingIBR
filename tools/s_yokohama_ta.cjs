// 南横浜：本牧ホームコース・横浜GPコースのタイムアタック（AI で走らせ、途中を撮る）と、みなとみらい・新港の俯瞰
module.exports = async (pg, OUT) => {
  for (const key of (process.env.KEYS || 'yk_honmoku_f,yk_gp_f').split(',')) {
    await pg.evaluate((key) => {
      const { game } = window.__dbg; const { PracticeMode } = window.__dbgModes; const MAP = window.__dbgMap;
      const layout = MAP.LAYOUTS.find((l) => l.key === key);
      game.setMode(new PracticeMode(game, { layout, carId: '86-GR', equipped: window.__dbgStock('86-GR'), color: '#d8d8e0', kind: 'ta' }));
    }, key);
    await pg.waitForTimeout(1500);
    await pg.screenshot({ path: `${OUT}/${key}_grid.png` });
    for (let k = 0; k < 4; k++) {
      const info = await pg.evaluate((k) => { const { game, RaceAI } = window.__dbg; const m = game.mode;
        if (!m.__ai) { const ai = new RaceAI(m.P.car, m.path, 1.0); m.P.car.auto = true; m.__ai = ai; const orig = m.session.readPlayerInput.bind(m.session); m.session.readPlayerInput = (dt) => { if (m.state === 'run') ai.update(dt, []); else orig(dt); }; }
        game.debugStep(k === 0 ? 12 : 20); const c = m.P.car; return { state: m.state, x: c.x | 0, z: c.z | 0, y: +c.y.toFixed(1), kmh: c.kmh | 0 }; }, k);
      console.log(key, JSON.stringify(info));
      await pg.waitForTimeout(600);
      await pg.screenshot({ path: `${OUT}/${key}_${k}.png` });
    }
  }
  if (process.env.AERIAL) {
    await pg.evaluate(() => { const m = window.__dbg.game.mode; m.update = () => {}; });
    for (const [n, x, z, ty, cx, cz, y] of JSON.parse(process.env.AERIAL)) {
      await pg.evaluate(([x, z, ty, cx, cz, y]) => { const cam = window.__dbg.game.rig.camera; cam.position.set(cx, y, cz); cam.lookAt(x, ty, z); cam.fov = 60; cam.updateProjectionMatrix(); }, [x, z, ty, cx, cz, y]);
      await pg.waitForTimeout(900);
      await pg.screenshot({ path: `${OUT}/air_${n}.png` });
    }
  }
};
