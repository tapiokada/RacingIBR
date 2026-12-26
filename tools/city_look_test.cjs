// 街の見た目の試験：店の名前が街ごとに分かれている・同じ名前が 120m 以内に並ばない・空き地に家が入る・足した物が車道の中に出ない
//   npx esbuild src/main.js --bundle --format=iife --target=es2020 --outfile=dist/game.js && SCRIPT=$PWD/tools/city_look_test.cjs OUT=/tmp PORT=8396 node tools/smoke.cjs
module.exports = async (pg) => {
  let bad = 0; const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'NG  '} ${m}`); if (!c) bad++; }, names = {};
  for (const a of ['yokohama', 'amagasaki']) {
    const r = await pg.evaluate((a) => {
      const { game } = window.__dbg; game.loop = () => {}; game.setArea(a); const w = game.world, K = w.kit, S = K.shops, c = w.corridor; let near = 1e9, n = 0;
      for (const [, L] of K.shopLog) for (let i = 0; i < L.length; i++) { n++; for (let j = 0; j < i; j++) near = Math.min(near, Math.hypot(L[i][0] - L[j][0], L[i][1] - L[j][1])); }
      const inRoad = {}, kind = new Map(Object.entries(K.mat).map(([k, v]) => [v, k])); w.scene.traverse((m) => { const k = m.isMesh && kind.get(m.material); if (!k || !['net', 'hedge', 'car', 'bld', 'leaf'].includes(k)) return; const p = m.geometry.attributes.position; inRoad[k] = inRoad[k] || [0, 0]; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), g = K.gnd(x, z), h = p.getY(i) - g; if (h < 0.4 || h > 2) continue; c.levelY = g; inRoad[k][0]++; if (c.query(x, z).d < 0) inRoad[k][1]++; } });
      return { names: S.shops.map((s) => s[1]).filter(Boolean), near, n, infill: K.infillN, inRoad, posts: K.posts.filter((p) => p[3] !== 'arcade').map((p) => { c.levelY = p[2]; return c.query(p[0], p[1]).d; }).filter((q) => q < 0.5).length, fill: K.posts.filter((p) => p[3] !== 'arcade' && K.inFill(p[0], p[1])).length, vs: Math.min(...[...K.vsLog.values()].flatMap((P) => P.flatMap((p, i) => P.slice(0, i).map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))))), show: w.show };
    }, a);
    ok(r.posts === 0, `柱は走れる範囲の端から 0.5m 以上（近い柱 ${r.posts}）`); ok(r.fill === 0, `柱が縁石の内側に立たない（${r.fill}）`); ok(r.vs >= 70, `同じ袖看板は ${r.vs.toFixed(0)}m 以上離れている`); if (a === 'amagasaki') ok(r.show && r.show.market && r.show.sento && r.show.danchi, '荷さばき場・銭湯・団地がある');
    names[a] = new Set(r.names); console.log(`== ${a} 店の名前 ${r.names.length} 出ている店 ${r.n} 足した家 ${r.infill}`); ok(r.near >= 120, `同じ名前の店は ${r.near.toFixed(0)}m 以上離れている`); ok(r.infill > 100, `道沿いの空き地に家・店・工場 ${r.infill} 軒`); for (const [k, v] of Object.entries(r.inRoad)) ok(v[1] <= v[0] * 0.001, `${k}：車道の中の点 ${v[1]} / ${v[0]}`);
  }
  ok(!['うみかぜ銀行', '汐見工機', '海鳴倉庫 3号'].some((s) => names.amagasaki.has(s)), '尼崎に横浜の店の名前が出ない'); ok(!['お好み焼き 千鳥', '銭湯 塚の湯'].some((s) => names.yokohama.has(s)), '横浜に尼崎の店の名前が出ない');
  console.log(bad ? `NG ${bad}` : 'すべて OK'); if (bad) process.exitCode = 1;
};
