// 真上からの比較：ゲームの街を真上から撮る（手元用）。航空写真との合成は tools/real/top_pair.py。写真はゲームに入れない
//   SCRIPT=tools/real/top_shot.cjs AREA=amagasaki OUT=<先> [ONLY=名前,…] [EXTRA="名前,x,z,半径;…"] node tools/smoke.cjs
//   名所と、決まった乱数で選んだ 300m 四方 10 か所
const fs = require('fs'), path = require('path');
const SPOTS = {
  amagasaki: { market: [-450, 200, 200], shioe: [75, 175, 180], shimosakabe: [203, -240, 140], station: [180, 860, 190], chikamatsu: [165, -815, 100], kamisakabe: [-575, -975, 140], yamate: [330, 60, 150], kinen: [-690, 990, 160] },
  yokohama: { chinatown: [-9700, 25330, 150], yamashita: [-9590, 24930, 170], motomachi: [-9560, 25600, 150], hill: [-9330, 25800, 160], redbrick: [-10120, 24290, 170], minatomirai: [-11000, 23950, 200], nihonodori: [-10200, 24750, 170], pier: [-7300, 26100, 250] },
};
const BOX = { amagasaki: [-850, -1290, 1150, 950], yokohama: [-11200, 23600, -7600, 27800] };
module.exports = async (pg, OUT) => {
  const area = process.env.AREA || 'amagasaki', only = process.env.ONLY && process.env.ONLY.split(','), S = Object.entries(SPOTS[area]).map(([n, v]) => [n, ...v]), B = BOX[area];
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 10; i++) S.push([`r${i}`, Math.round(B[0] + 150 + rnd() * (B[2] - B[0] - 300)), Math.round(B[1] + 150 + rnd() * (B[3] - B[1] - 300)), 150]);
  if (process.env.EXTRA) for (const e of process.env.EXTRA.split(';')) { const [n, x, z, r] = e.split(','); S.push([n, +x, +z, +r]); }
  await pg.setViewportSize({ width: 900, height: 900 }); await pg.evaluate((a) => { const { game } = window.__dbg; game.loop = () => {}; game.setArea(a); }, area);
  const out = []; for (const [n, x, z, r] of S) {
    if (only && !only.includes(n)) continue;
    await pg.evaluate(([x, z, r]) => {
      const { game } = window.__dbg, w = game.world, c = game.rig.camera, C = w.kit.C; w.scene.fog = null; const H = 1500; if (!w.__day) { w.__day = 1; w.scene.traverse((o) => { if (o.isHemisphereLight) o.intensity *= 1.5; if (o.isDirectionalLight) o.intensity *= 3; }); }
      c.near = 100; c.far = 3000; c.aspect = 1; c.fov = (2 * Math.atan(r / H) * 180) / Math.PI; c.updateProjectionMatrix(); c.up.set(0, 0, -1); c.position.set(x, H, z); c.lookAt(x, 0, z); c.updateMatrixWorld();
      for (const e of C.list) e.o.visible = Math.hypot(e.x - x, e.z - z) - e.r < r * 1.5 && e.kind !== 'pool' && e.kind !== 'far' && !e.o.isPoints && !e.o.isSprite; if (w.kit.dome) w.kit.dome.visible = false; game.ui.style.visibility = 'hidden'; game.renderer.setScissorTest(false); game.renderer.render(w.scene, c);
    }, [x, z, r]);
    await pg.screenshot({ path: path.join(OUT, `top_${n}.jpg`), type: 'jpeg', quality: 88 }); out.push([n, x, z, r]);
  }
  fs.writeFileSync(path.join(OUT, 'top.json'), JSON.stringify(out)); console.log('ok', out.length);
};
