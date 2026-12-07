// ブレーキランプとリセット直後のすり抜けの確認。全車種を後ろから（ブレーキ中）撮って 1 枚に並べる → OUT/brake_all.png
// usage: SCRIPT=tools/s_brake.cjs OUT=<dir> node tools/smoke.cjs
module.exports = async (pg, OUT) => {
  // ARCADE のつくばの決勝（グリッドで停止中＝ブレーキ）
  await pg.evaluate(() => {
    const { game } = window.__dbg, { RaceWeekendMode } = window.__dbgModes, L = window.__dbgMap.LAYOUTS.find((l) => l.key === 'tsukuba_2000');
    const car = { carId: '86-GR', equipped: window.__dbgStock('86-GR'), color: '#c0c4c8', setup: null };
    game.setMode(new RaceWeekendMode(game, { wk: { layout: L, entrants: ['minato'], laps: 1, grid: ['minato', 'player'], done: {}, money: null, arcade: { car, back: () => null } }, phase: 'race' }));
  });
  await pg.waitForTimeout(3000);
  const ids = await pg.evaluate(() => window.__dbg.CAR_IDS);
  for (const id of ids) {
    await pg.evaluate((id) => {
      const { game, buildCarModel, CARS } = window.__dbg, e = game.mode.session.player;
      game.world.scene.remove(e.model);
      e.model = buildCarModel(CARS[id], '#c0c4c8', {});
      game.world.scene.add(e.model);
      game.rig.mode = 'chase';
      const m = game.mode; m.goAt = 1e9; m.session.controlsEnabled = false; m.session.frozen = false; m.session.coastBrake = 1; // ブレーキを踏んだまま
    }, id);
    await pg.waitForTimeout(400);
    await pg.screenshot({ path: `${OUT}/brake_${id}.png`, clip: { x: 390, y: 250, width: 500, height: 330 } });
  }
  console.log('shots', ids.length, JSON.stringify(await pg.evaluate(() => Object.fromEntries(Object.entries(window.__dbg.LAMP_POINTS).map(([k, v]) => [k, v[1].map((x) => +x.toFixed(2))])))));
  // すり抜け：ライバル（止めておく）と 1m ずらして重ねる → 押し出されない・点滅する。重なったままなら続き、離すと 3 秒で終わる
  const r = await pg.evaluate(() => {
    const { game } = window.__dbg, m = game.mode, s = m.session, P = s.player.car, re = s.entries.find((e) => e !== s.player), R = re.car;
    re.ai.paused = true; R.vu = 0; R.vv = 0;
    P.place(R.x + 1.0, R.z, R.h, 0, R.y); P.ghostT = 3;
    const y0 = [R.y.toFixed(2), P.y.toFixed(2), game.world.ground ? game.world.ground.h(R.x + 1, R.z).toFixed(2) : 'nog', game.world.ground ? game.world.ground.h(R.x, R.z).toFixed(2) : ''];
    const vis = [], d = [y0.join(' ')];
    for (let k = 0; k < 25; k++) { game.debugStep(0.2); vis.push(s.player.model.visible ? 1 : 0); d.push(Math.hypot(P.x - R.x, P.z - R.z).toFixed(2)); }
    const stillGhost = P.ghostT > 0;
    P.place(R.x + 6, R.z, R.h, 0, R.y); P.ghostT = 3; let t = 0; while (P.ghostT > 0 && t < 10) { game.debugStep(0.1); t += 0.1; }
    // すり抜けなしなら押し出される（比較）
    P.place(R.x + 1.0, R.z, R.h, 0, R.y); P.ghostT = 0; game.debugStep(0.5);
    return { dist: d.join(','), vis: vis.join(''), stillGhostWhileOverlap: stillGhost, clearT: t.toFixed(1), noGhostDist: Math.hypot(P.x - R.x, P.z - R.z).toFixed(2) };
  });
  console.log('ghost', JSON.stringify(r));
};
