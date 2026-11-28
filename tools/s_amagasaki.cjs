// 尼崎タウン：FREE RUN（AmaFreeMode）の起動・地点移動と、主なランドマークの見え方の確認
module.exports = async (pg, OUT) => {
  await pg.evaluate(() => { const { game } = window.__dbg; const { AmaFreeMode } = window.__dbgModes; game.setMode(new AmaFreeMode(game, { carId: '86-GR', equipped: window.__dbgStock('86-GR'), color: 0xeeeeee, spot: 0 })); });
  await pg.waitForTimeout(2500);
  await pg.evaluate(() => window.__dbg.game.debugStep(1.0));
  await pg.screenshot({ path: `${OUT}/ama_free_start.png` });
  console.log('free', await pg.evaluate(() => { const m = window.__dbg.game.mode, c = m.P.car; return JSON.stringify({ x: c.x | 0, z: c.z | 0, kmh: c.kmh | 0, place: m.nearPlace(), b: window.__dbg.game.world.buildingCount }); }));
  // 俯瞰でランドマークを確認（[名前, x, z, 視点のずらし dx, dz, 高さ]）
  // [名前, 注視点 x, z, 高さ, カメラ x, z, 高さ]（道路上の目線または俯瞰）
  const views = [['shalom', 226, -557, 6, 245, -600, 5], ['ryokuyu', -432, 612, 0, -372, 672, 45], ['inori', -294, -116, 0, -244, -66, 40], ['aming', 300, 560, 3, 196, 556, 4], ['shimosakabe', 204, -330, 3, 205, -385, 4], ['octopus', 60, 160, 0, 95, 195, 22]];
  await pg.evaluate(() => { const m = window.__dbg.game.mode; m.hud.msgT = 0.01; m.hud.update(0.1); m.update = () => {}; });
  for (const [n, x, z, ty, cx, cz, y] of views) {
    await pg.evaluate(([x, z, ty, cx, cz, y]) => { const cam = window.__dbg.game.rig.camera; cam.position.set(cx, y, cz); cam.lookAt(x, ty, z); cam.fov = 60; cam.updateProjectionMatrix(); }, [x, z, ty, cx, cz, y]);
    await pg.waitForTimeout(700);
    await pg.screenshot({ path: `${OUT}/ama_lm_${n}.png` });
  }
};
