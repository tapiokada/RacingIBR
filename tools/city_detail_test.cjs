// 実在の街のエリア（南横浜・尼崎）の街並みの確認（ブラウザで描く）：
//   npx esbuild src/main.js --bundle --format=iife --target=es2020 --outfile=dist/game.js && SCRIPT=$PWD/tools/city_detail_test.cjs OUT=/tmp PORT=8395 node tools/smoke.cjs
// 1 柱・街灯・信号・門が車道の中に立っていない 2 区画線が交差点の中に入っていない 3 負荷（三角形・描画回数）4 駐車車両はコースを選ぶと消える 5 点光源を置いていない 6 門・店・街灯の数
module.exports = async (pg) => {
  let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'NG   ') + m); if (!c) bad++; };
  for (const [area, tri, lim] of [['yokohama', 1.5e6, 550], ['amagasaki', 1.2e6, 550]]) {
    const r = await pg.evaluate((area) => {
      const { game } = window.__dbg, M = window.__dbgModes; game.loop = () => {}; game.setArea(area); const w = game.world, K = w.kit, c = w.corridor, o = { in: [], kinds: {} };
      for (const [x, z, y, k] of K.posts) { o.kinds[k] = (o.kinds[k] || 0) + 1; c.levelY = y; if (c.query(x, z).d < 0.05) o.in.push([k, Math.round(x), Math.round(z)]); }
      // 塗料の三角形の重心が、横断歩道のある交差点の真ん中にある数（曲がるだけの円・細い脇道の口は、通りの線が続くのが正しい）
      const D = K.big.filter((J) => K.jc.some((q) => q[2] && q[0] === J.cx && q[1] === J.cz)).map((J) => [J.cx, J.cz, Math.max(3, J.cross / 2)]), G = new Map(); for (const d of D) { const k = Math.floor(d[0] / 60) + ',' + Math.floor(d[1] / 60); (G.get(k) || G.set(k, []).get(k)).push(d); } let n = 0, inside = 0;
      for (const e of K.C.list) if (e.kind === 'paint') { const p = e.o.geometry.attributes.position.array, I = e.o.geometry.index.array; for (let i = 0; i < I.length; i += 3) { const x = (p[I[i] * 3] + p[I[i + 1] * 3] + p[I[i + 2] * 3]) / 3, z = (p[I[i] * 3 + 2] + p[I[i + 1] * 3 + 2] + p[I[i + 2] * 3 + 2]) / 3; n++; const a = Math.floor(x / 60), b = Math.floor(z / 60); let hit = false; for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (const d of G.get(a + u + ',' + (b + v)) || []) if (Math.hypot(d[0] - x, d[1] - z) < d[2] * 0.6) hit = true; if (hit) inside++; } }
      o.paint = [n, inside]; o.lights = 0; w.scene.traverse((q) => { if (q.isPointLight || q.isSpotLight) o.lights++; }); o.shop = K.shopN; o.lamp = K.lampN; o.car = K.carN;
      const C = area === 'yokohama' ? M.YokoFreeMode : M.AmaFreeMode; o.load = [0, 0];
      for (let s = 0; s < (area === 'yokohama' ? 11 : 5); s++) { game.setMode(new C(game, { carId: '86-GR', equipped: window.__dbgStock('86-GR'), color: 0xeeeeee, spot: s })); game.debugStep(0.3); game.render(); const i = game.renderer.info.render; o.load = [Math.max(o.load[0], i.triangles), Math.max(o.load[1], i.calls)]; }
      o.parked0 = w.parkedVisible; w.setCourse({}); o.parked1 = w.parkedVisible; w.scene.onBeforeRender(null, w.scene, game.rig.camera); o.vis = K.C.list.filter((e) => e.kind === 'car' && e.o.visible).length; w.setCourse(null); o.parked2 = w.parkedVisible; return o;
    }, area);
    console.log(`== ${area} ` + JSON.stringify({ kinds: r.kinds, shop: r.shop, lamp: r.lamp, car: r.car }));
    ok(r.in.length === 0, `柱が車道の中にない（${r.in.length} 本 ${JSON.stringify(r.in.slice(0, 5))}）`);
    ok(r.paint[1] < r.paint[0] * 0.002, `交差点の中の線 ${r.paint[1]} / ${r.paint[0]}`);
    ok(r.load[0] <= tri && r.load[1] <= lim, `負荷 三角形 ${(r.load[0] / 1e6).toFixed(2)}M・描画 ${r.load[1]} 回`);
    ok(r.lights <= 2, `点光源 ${r.lights}（自車のライトだけ）`);
    ok(r.parked0 && !r.parked1 && r.vis === 0 && r.parked2, '駐車車両：コースを選ぶと消え、戻すと出る');
    if (area === 'yokohama') ok(r.kinds.gate === 16 && r.kinds.arch >= 12 && r.kinds.moto > 20 && r.kinds.china > 20, `中華街の門 ${r.kinds.gate / 4} 基・元町のアーチ ${r.kinds.arch / 4}・街灯 元町 ${r.kinds.moto} 中華街 ${r.kinds.china}`);
    else ok(r.kinds.arcade > 40, `アーケードの柱 ${r.kinds.arcade}`);
  }
  console.log(bad ? `NG ${bad} 件` : 'すべて OK'); if (bad) process.exitCode = 1;
};
