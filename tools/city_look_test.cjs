// 街の見た目の試験：店の名前が街ごとに分かれている・同じ名前が 120m 以内に並ばない・実在しない家を足していない・足した物が車道の中に出ない
//   npx esbuild src/main.js --bundle --format=iife --target=es2020 --outfile=dist/game.js && SCRIPT=$PWD/tools/city_look_test.cjs OUT=/tmp PORT=8396 node tools/smoke.cjs
module.exports = async (pg) => {
  let bad = 0; const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'NG  '} ${m}`); if (!c) bad++; }, names = {};
  for (const a of ['yokohama', 'amagasaki']) {
    const r = await pg.evaluate((a) => {
      const { game } = window.__dbg; game.loop = () => {}; game.setArea(a); game.world.kit.flush(); const w = game.world, K = w.kit, S = K.shops, c = w.corridor; let near = 1e9, n = 0;
      for (const [, L] of K.shopLog) for (let i = 0; i < L.length; i++) { n++; for (let j = 0; j < i; j++) near = Math.min(near, Math.hypot(L[i][0] - L[j][0], L[i][1] - L[j][1])); }
      const inRoad = {}, kind = new Map(Object.entries(K.mat).map(([k, v]) => [v, k])); w.scene.traverse((m) => { const k = m.isMesh && kind.get(m.material); if (!k || !['net', 'hedge', 'car', 'bld', 'leaf'].includes(k)) return; const p = m.geometry.attributes.position; inRoad[k] = inRoad[k] || [0, 0]; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), g = K.gnd(x, z), h = p.getY(i) - g; if (h < 0.4 || h > 2) continue; c.levelY = g; inRoad[k][0]++; if (c.query(x, z).d < 0) inRoad[k][1]++; } });
      return { names: S.shops.map((s) => s[1]).filter(Boolean), near, n, infill: K.infillN, inRoad, posts: K.posts.filter((p) => p[3] !== 'arcade').map((p) => { c.levelY = p[2]; return c.query(p[0], p[1]).d; }).filter((q) => q < 0.5).length, fill: K.posts.filter((p) => p[3] !== 'arcade' && K.inFill(p[0], p[1])).length, vs: Math.min(999, ...[...(K.vsLog || new Map()).values()].flatMap((P) => P.flatMap((p, i) => P.slice(0, i).map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))))), show: w.show };
    }, a);
    { // 実在の根拠：木・車・店は、写真と地図のデータにある所だけ。公園・校庭・グラウンド・駐車場の中に、根拠のない物を置かない
      const g = await pg.evaluate(() => {
        const K = window.__dbg.game.world.kit, R = K.real, i16 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Int16Array(u.buffer, 0, u.length >> 1); };
        const T = R.D.trees.pos ? [] : i16(R.D.trees), C = R.objects('cars'), near = (L, x, z, d) => L.some((q) => Math.abs(q[0] - x) < d && Math.abs(q[1] - z) < d), [ox, oz] = R.D.treeOrigin || [0, 0], tr = [], ca = []; if (R.D.trees.pos) for (const t of R.treeList()) tr.push([t[0], t[1]]); else for (let i = 0; i + 3 < T.length; i += 4) tr.push([ox + T[i] / 10, oz + T[i + 1] / 10]); for (let i = 0; i + 2 < C.length; i += 3) ca.push([R.O.origin[0] + C[i] / 10, R.O.origin[1] + C[i + 1] / 10]);
        const grid = new Set(tr.map((p) => Math.floor(p[0]) + ',' + Math.floor(p[1]))), n = { tree: 0, car: 0, point: 0 }, bad = { tree: 0, car: 0 }, open = ['park', 'playground', 'parking', 'school', 'pitch']; for (const [k, x, z] of K.putLog) { n[k]++; if (k === 'point' ? false : k === 'tree' ? !grid.has(Math.floor(x) + ',' + Math.floor(z)) && R.kindAt(x, z) !== 3 : !near(ca, x, z, 0.2) || !R.inArea(x, z, ['parking'])) bad[k]++; }
        const posts = K.posts.filter((p) => { if (p[3] === 'viaduct') return false; // 高架の橋脚は道のデータから
           const a = R.inArea(p[0], p[1], open); if (!a) return false; K.corridor.levelY = p[2]; return K.corridor.query(p[0], p[1]).d > (p[3] === 'quay' ? 12.1 : 5); }), shop = (K.realShops || []).filter((s) => !R.D.poi.some((p) => p.x === s[0] && p.z === s[1])).length;
        return { n, bad, posts: posts.length, kinds: [...new Set(posts.map((p) => p[3]))], shop, shops: K.shopLog ? [...K.shopLog.values()].flat().length : 0, real: (K.realShops || []).filter((s) => s[4]).length };
      });
      ok(!g.bad.tree, `木 ${g.n.tree} 本はすべて実在の木の所（根拠なし ${g.bad.tree}）`); ok(!g.bad.car, `車 ${g.n.car} 台はすべて写真で車の見える駐車場の中（根拠なし ${g.bad.car}）`); ok(!g.posts, `公園・駐車場・校庭・グラウンドの中に根拠のない柱がない（${g.posts} ${g.kinds}）`); ok(!g.shop && g.shops === g.real, `店 ${g.shops} 軒はすべて実在の店の所`);
    }
    ok(r.posts === 0, `柱は走れる範囲の端から 0.5m 以上（近い柱 ${r.posts}）`); ok(r.fill === 0, `柱が縁石の内側に立たない（${r.fill}）`); ok(r.vs >= 70, `同じ袖看板は ${r.vs.toFixed(0)}m 以上離れている`);
    if (a === 'yokohama') { const kp = await pg.evaluate(() => { const w = window.__dbg.game.world, K = w.kit; return { b: w.promenadeCount?.bridges, l: w.promenadeCount?.lamps, m: (K.medR || []).length }; }); ok(kp.b === 3 && kp.l > 10, `汽車道の石畳・トラス橋 ${kp.b}・街灯 ${kp.l} が出ている`); ok(kp.m > 0, `分離帯の植え込み ${kp.m} 面`); }
    names[a] = new Set(r.names); console.log(`== ${a} 店の名前 ${r.names.length} 出ている店 ${r.n} 足した家 ${r.infill}`); ok(r.near >= 120, `同じ名前の店は ${r.near.toFixed(0)}m 以上離れている`); ok(!r.infill && !r.show, '実在しない家・見せ場を足していない'); for (const [k, v] of Object.entries(r.inRoad)) ok(v[1] <= v[0] * 0.001, `${k}：車道の中の点 ${v[1]} / ${v[0]}`);
  }
  ok(!['うみかぜ銀行', '汐見工機', '海鳴倉庫 3号'].some((s) => names.amagasaki.has(s)), '尼崎に横浜の店の名前が出ない'); ok(!['お好み焼き 千鳥', '銭湯 塚の湯'].some((s) => names.yokohama.has(s)), '横浜に尼崎の店の名前が出ない');
  console.log(bad ? `NG ${bad}` : 'すべて OK'); if (bad) process.exitCode = 1;
};
