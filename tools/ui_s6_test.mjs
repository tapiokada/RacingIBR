// 第6段階の UI と操作のロジックの確認（node だけで動く）
//  H1：TIME ATTACK の走路外の周（INVALID）を、ベスト・ゴースト・記録の検証から外す／走路外の判定（レースと同じ offTrack）
//  M6：理論ベスト（区間ベストの合計）／L1：重量配分の丸め（合計 100）／H3：バトルの差と離された区間／H4：操作ガイドの中身
// usage: node tools/ui_s6_test.mjs
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
globalThis.indexedDB = undefined;
const S = await import('../src/save.js');
const { splitPct } = await import('../src/ui/ui.js');
const { DistLog, battleGapReport, battleGapText } = await import('../src/modes/battlegap.js');
const { GUIDE_ROWS, guideCtxOf } = await import('../src/ui/guide.js');
const { ACTIONS, DEFAULT_SETTINGS } = await import('../src/input.js');

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// ---- H1：INVALID の周 ----
ok(S.validBest([40, 38, 39], [1]) === 39, '走路外の周（38秒）を除いたベストは 39秒');
ok(S.validBest([40, 38], [0, 1]) === null, '全部の周が INVALID ならベストは無い');
ok(S.validBest([40, 38, 39]) === 38, 'invalid が無ければ全部の周');
const rec = { id: 'a', carId: '86-GR', laps: [40, 38, 39], invalid: [1], sectors: [[13, 13, 14], [12, 12, 14], [13, 12.5, 13.5]], best: 39, total: 117 };
ok(S.bestLapIndex(rec) === 2, 'ベストの周の番号は有効な周から（3周目）');
ok(S.lapValid(rec, 0) && !S.lapValid(rec, 1), 'lapValid');
ok(S.validGhostRecord(rec), 'INVALID の周を持つ記録も正しい記録');
ok(!S.validGhostRecord({ ...rec, best: 38 }), 'INVALID の周をベストにした記録は壊れた記録として弾く');
ok(!S.validGhostRecord({ ...rec, invalid: [7] }), '周の数を超える invalid は弾く');
const rep = (total) => ({ rate: 30, frames: Math.round(total * 30), stride: 19, data: new Float32Array(Math.round(total * 30) * 19), lead: 0 });
ok(S.ghostImplausible(rec, rep(117), 1000) === '', '読み込みの検証：INVALID を除いたベストなら通る');
ok(/ベストラップ/.test(S.ghostImplausible({ ...rec, best: 38 }, rep(117), 1000)), '読み込みの検証：INVALID の周をベストにしたら弾く');
ok(S.ghostImplausible({ ...rec, invalid: undefined, best: 38 }, rep(117), 1000) === '', '以前の記録（invalid なし）は今までどおり');

// ---- M6：理論ベスト ----
ok(near(S.theoBest([rec]), 13 + 12.5 + 13.5), `理論ベストは有効な周の区間ベストの合計（INVALID の周の 12・12 は使わない）：${S.theoBest([rec])}`);
ok(near(S.theoBest([{ sectors: [[10, 11, 12]] }, { sectors: [[11, 10, 13]] }]), 10 + 10 + 12), '理論ベストは記録をまたいで区間ごとの最小');
ok(S.theoBest([{ sectors: [[10, 11]] }]) === null, '区間が3つそろわなければ null');
ok(S.theoBest([{ sectors: [[10, 11, 12]], invalid: [0] }]) === null, '有効な周が無ければ null');
ok(S.theoBest([]) === null, '記録なしは null');

// ---- 走路外の判定：practice.js と同じ形（{ path, P, trk }）で license/race.js の offTrack を呼ぶ ----
{
  const { LAYOUTS } = await import('../src/data/map.js');
  const { getCoursePath } = await import('../src/physics/track.js');
  const { offTrack } = await import('../src/license/race.js');
  const { LapTracker } = await import('../src/modes/common.js');
  const L = LAYOUTS.find((l) => l.key === 'tsukuba_2000'), path = getCoursePath(L);
  const tr = new LapTracker(path, 0);
  const car = { x: 0, z: 0, spec: { car: { width: 1.8 } } }, P = { car };
  const ctx = { path, P, trk: new Map([[P, { tr }]]) };
  const at = (s, lat) => { const p = path.posAt(s, lat); car.x = p.x; car.z = p.z; tr.update(car, 0); return offTrack(ctx, P); };
  at(400, 0);
  ok(!at(400, 0), 'コースの真ん中は走路内');
  const hw = path.hw[path.project(car.x, car.z, -1).i];
  ok(!at(400, hw - 0.5), '白線の内側（片輪が線の上）は走路内');
  ok(at(400, -(hw + 2)), `4輪とも白線の外（${(hw + 2).toFixed(1)}m 横）は走路外`);
}

// ---- L1：重量配分 ----
ok(splitPct(0.535).join(':') === '54:46' && splitPct(0.535).reduce((a, b) => a + b) === 100, '0.535 → 54 : 46（以前は 54 : 47 で合計 101）');
for (let f = 0; f <= 1.0001; f += 0.0005) { const [a, b] = splitPct(f); if (a + b !== 100) assert.fail(`合計が 100 にならない：${f}`); }
n++;
ok(splitPct(1.3).join(':') === '100:0' && splitPct(NaN).join(':') === '0:100', '範囲の外・NaN でも壊れない');

// ---- H3：バトルの差と、いちばん離された区間 ----
{
  // 1周 3000m、区間の境目 1000・2000m。相手は 50m/s で一定、自分は S2（1000〜2000m）だけ 40m/s
  const L = 3000, P = new DistLog(), R = new DistLog();
  const posP = (t) => (t <= 20 ? t * 50 : t <= 45 ? 1000 + (t - 20) * 40 : 2000 + (t - 45) * 50);
  let T = 0;
  for (let t = 0; t <= 60 + 1e-9; t += 0.1) { T = t; P.push(t, posP(t)); R.push(t, Math.min(t * 50, 3000)); }
  ok(near(R.at(1500), 30, 1e-6) && R.at(4000) === null && R.at(-50) === 0, 'DistLog.at：距離から時刻（まだ通っていない距離は null、スタートより手前はスタートの時刻）');
  const G = battleGapReport(P, R, 60, L, [1000, 2000]);
  // t=60：自分 2750m、相手 3000m → 250m 差。相手が 2750m を通ったのは 55秒 → 5秒差
  ok(near(G.gapM, posP(60) - 3000, 1e-6), `差 ${G.gapM.toFixed(1)}m`);
  ok(near(G.gapS, -5, 0.02), `秒の差 ${G.gapS.toFixed(2)}`);
  ok(G.worst && G.worst.lap === 1 && G.worst.sec === 2 && near(G.worst.loss, 5, 0.02), `いちばん離された区間は S2（${G.worst?.loss.toFixed(2)}秒）`);
  const txt = battleGapText(G, { laps: 2 });
  ok(/ゴール時の差 −250m（5\.00秒）/.test(txt) && /1周目の S2（1\.0〜2\.0km）で −5\.00秒/.test(txt), txt);
  ok(!/周目/.test(battleGapText(G, { laps: 1 })) && /決着時/.test(battleGapText(G, { finish: false })), '1周・ちぎりの文');
  void T;
  // 自分が前で終わった（2本勝負の判定負けなど）：＋の差
  const G2 = battleGapReport(R, P, 60, L, [1000, 2000]);
  ok(G2.gapM > 0 && G2.gapS > 0 && G2.worst == null, `自分が前なら＋の差で、離された区間は無い（${G2.gapM.toFixed(0)}m ${G2.gapS.toFixed(2)}秒）`);
  ok(battleGapReport(new DistLog(), R, 1, L) === null, '記録が無ければ null');
}

// ---- H4：操作ガイド ----
const ids = new Set(ACTIONS.map((a) => a.id));
for (const [ctx, rows] of Object.entries(GUIDE_ROWS)) for (const [, as] of rows) for (const a of as) ok(ids.has(a), `${ctx}：${a} は操作の一覧にある`);
for (const ctx of ['ta', 'free', 'race', 'battle']) ok(!GUIDE_ROWS[ctx].some(([, as]) => as.includes('flash') || as.includes('interact')), `${ctx} にはパッシング・入店を出さない`);
ok(GUIDE_ROWS.town.some(([, as]) => as.includes('flash')), '街ではパッシングを出す');
ok(GUIDE_ROWS.ta.some(([, as]) => as.includes('restart')), 'TIME ATTACK はリスタートのキーを出す');
ok(guideCtxOf(null) === 'town' && guideCtxOf({ guideCtx: 'ta' }) === 'ta', 'guideCtxOf');
// H6：リスタートのキー（既定 Backspace。ほかの操作と重ならない）
const keys = Object.values(DEFAULT_SETTINGS.keys);
ok(DEFAULT_SETTINGS.keys.restart === 'Backspace' && keys.filter((k) => k === 'Backspace').length === 1, 'リスタートの既定は Backspace（重なりなし）');

console.log(`ui_s6_test: ${n} ok`);
