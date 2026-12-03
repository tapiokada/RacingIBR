// 新環状のトンネルの中（路面〜天井、両側の壁まで）に物（地形以外のメッシュ）が入り込んでいないかをレイキャストで確認する
// 使い方：OUT=<出力先> SCRIPT=tools/s_sk_tunnel.cjs node tools/smoke.cjs（地形は node tools/shinkan_carve_test.mjs で確認）
module.exports = async (pg, OUT) => {
  await pg.evaluate(() => {
    const { game } = window.__dbg; const { ShutoFreeMode } = window.__dbgModes; const C = window.__dbgCircuit;
    const p = window.__dbgLanePose(C.SHINKAN.RING, 100);
    game.setMode(new ShutoFreeMode(game, { carId: '86-GR', equipped: window.__dbgStock('86-GR'), color: '#d8d8e0', area: 'shinkan', pose: p, speed: 0 }));
  });
  await pg.waitForTimeout(800);
  const res = await pg.evaluate(() => {
    const { Raycaster, Vector3 } = window.__dbgTHREE; const g = window.__dbg.game, C = window.__dbgCircuit;
    const scene = g.world.scene; scene.updateMatrixWorld(true);
    const car = g.mode.P.car; const carObj = car.mesh || car.obj || car.group;
    const rc = new Raycaster(); const out = []; let rays = 0;
    // 地形（大きな格子のメッシュ）は別のテスト（tools/shinkan_carve_test.mjs）で確認済みなので除く
    const objs = []; let skipped = 0;
    scene.traverse((o) => { if (!o.isMesh && !o.isInstancedMesh) return; const pa = o.geometry?.attributes?.position; if (o.material?.vertexColors && pa && pa.count > 50000) { skipped++; return; } if (o.geometry && !o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); objs.push(o); });
    const lanes = C.SHINKAN_LANES;
    const desc = (o) => { const m = Array.isArray(o.material) ? o.material[0] : o.material; return `${o.type}:${m?.type}:${m?.color ? m.color.getHexString() : ''}`; };
    for (const L of lanes) {
      let last = -1e9;
      for (let i = 0; i < L.n; i++) {
        if (L.kind[i] !== 2 || L.s[i] - last < 8) continue; last = L.s[i];
        const x = L.x[i], y = L.y[i], z = L.z[i], tx = L.tx[i], tz = L.tz[i], nx = tz, nz = -tx, hw = L.hw[i] + 0.75 + 0.15 - 0.2;
        const tests = [];
        for (const h of [0.6, 2.5, 4.6]) for (const sd of [-1, 1]) tests.push([[x, y + h, z], [nx * sd, 0, nz * sd], hw, `lat${sd > 0 ? '+' : '-'}h${h}`]);
        for (const lat of [-hw + 0.5, 0, hw - 0.5]) tests.push([[x + nx * lat, y + 0.3, z + nz * lat], [0, 1, 0], 5.0, `up${lat.toFixed(0)}`]);
        for (const h of [1.2, 4.0]) tests.push([[x, y + h, z], [tx, 0, tz], 12, `fwd h${h}`]);
        for (const [o, d, far, name] of tests) {
          rc.set(new Vector3(...o), new Vector3(...d).normalize()); rc.far = far; rc.near = 0; rays++;
          const hits = rc.intersectObjects(objs, false).filter((h) => h.object.visible && !(carObj && (h.object === carObj || carObj.getObjectById?.(h.object.id))));
          if (hits.length) { const h = hits[0]; out.push([L.id, Math.round(L.s[i]), name, h.distance.toFixed(2), desc(h.object), Math.round(h.point.x), Math.round(h.point.y * 10) / 10, Math.round(h.point.z)]); }
        }
      }
    }
    return { rays, out, n: objs.length, skipped };
  });
  console.log('objs', res.n, 'skipped', res.skipped, 'rays', res.rays, 'hits', res.out.length);
  const agg = {};
  for (const r of res.out) { const k = r[0] + ' ' + r[2] + ' ' + r[4]; (agg[k] ||= []).push(r[1]); }
  for (const [k, v] of Object.entries(agg)) console.log(k, v.length, v.slice(0, 12).join(','));
  require('fs').writeFileSync(OUT + '/hits.json', JSON.stringify(res.out));
};
