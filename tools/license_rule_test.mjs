// ライセンス試験の決まり：N-11 はコースアウト3回まで警告・壁は1回で失格／ブロンズ未達は失格／週の挑戦回数／FPS の上限・固まりの記録
import { venue } from './license_cal.mjs';
import { LicenseRun } from '../src/license/engine.js';
import { TEST_BY_ID, TESTS, recordResult, licState, testLayoutKey } from '../src/data/licenses.js';
import * as SC from '../src/data/schedule.js';
import { FrameCap, PerfMon, recoverK, perfPreset, PERF_PRESETS, PERF_KEYS } from '../src/perf.js';
let ng = 0; const ok = (c, m) => { console.log(c ? 'OK ' : 'NG ', m); if (!c) ng++; };
const spec = { car: { width: 1.645, length: 4.3 }, mu: 1 };
// コースの上を、決めた横位置で動かす（offs：コースアウトさせる区間 [from, to]）
function drive(id, { offs = [], wallAt = null, v = 60, sEnd = 1e9 } = {}) {
  const T = TEST_BY_ID[id], { path } = venue(testLayoutKey(T)), run = new LicenseRun(T, path);
  run.layout();
  const car = { x: 0, z: 0, h: 0, speed: v, spec, vu: v }, dt = 1 / 60, msgs = [];
  for (let s = T.start.s; !run.done && s < Math.min(T.to + 50, sEnd); s += v * dt) {
    const off = offs.some(([a, b]) => s >= a && s < b), i = path.posAt(s).i, p = path.posAt(s, off ? path.hw[i] + 1.4 : 0);
    car.x = p.x; car.z = p.z; car.h = p.h;
    run.step(dt, car, { others: [], wall: wallAt != null && s >= wallAt, wallDv: 0.5 });
    msgs.push(...run.msgs.splice(0));
  }
  return { run, msgs, r: run.result };
}
const O = (n) => Array.from({ length: n }, (_, k) => [5000 + k * 900, 5120 + k * 900]);
{ const a = drive('N-11', { offs: O(3), v: 20800 / 480 }); ok(a.r?.pass, `N-11：コースアウト3回は警告だけで合格（${a.msgs.join(' ／ ')}）`); ok(a.msgs.filter((m) => /警告/.test(m)).length === 3 && /3\/3/.test(a.msgs.at(-1)), '警告は 1/3・2/3・3/3'); }
{ const a = drive('N-11', { offs: O(4) }); ok(a.r && !a.r.pass && /コースアウトが 3 回を超えた/.test(a.r.reasons[0]), `N-11：4回目で失格（${a.r?.reasons[0]}）`); }
{ const a = drive('N-11', { offs: [[5000, 5030], [5045, 5075], [5090, 5120]], sEnd: 5400 }); ok(a.run.offN === 1, `1秒たたないうちの出入りは1回と数える（${a.run.offN}回）`); }
{ const a = drive('N-11', { wallAt: 6000 }); ok(a.r && !a.r.pass && /壁/.test(a.r.reasons[0]), `N-11：壁は1回で失格（${a.r?.reasons[0]}）`); }
{ const a = drive('N-01', { offs: [[TEST_BY_ID['N-01'].from + 40, TEST_BY_ID['N-01'].from + 140]] }); ok(a.r && !a.r.pass && /コースアウト/.test(a.r.reasons[0]), 'N-01：区間の試験は今までどおりコースアウトで失格'); }
{
  const T = TEST_BY_ID['N-11'], a = drive('N-11', { v: 20697 / (T.medal.bronze + 5) }), st = { licenses: null };
  ok(a.r && !a.r.pass && a.r.short === 'タイム未達' && a.r.value > T.medal.bronze, `ブロンズ未達は失格（${a.r?.reasons[0]}）`);
  const out = recordResult(st, T, a.r); ok(!out.medal && licState(st).tests['N-11'].passes === 0 && licState(st).tests['N-11'].tries === 1, '未達は合格に数えない・挑戦には数える');
}
// どの試験でも：基準に届かない記録で終わったら合格にならない
for (const T of TESTS.filter((t) => !['quiz', 'race'].includes(t.kind))) {
  const run = new LicenseRun(T, venue(testLayoutKey(T)).path), hi = ['score', 'tire'].includes(T.medal.type), b = T.medal.bronze;
  run.finish(hi ? b * 0.9 : b * 1.1 + (T.medal.type === 'pos' ? 1 : 0)); const g = new LicenseRun(T, venue(testLayoutKey(T)).path); g.finish(b);
  if (run.result.pass || !g.result.pass) ok(false, `${T.id}：未達 ${run.result.pass ? '合格' : '失格'}・ちょうどブロンズ ${g.result.pass ? '合格' : '失格'}`);
}
ok(true, '全部の試験：ブロンズちょうどは合格・届かなければ失格');
{ // 挑戦回数
  const st = { diff: 'standard', sched: { state: 'season', week: 9, cur: { action: 'license_de', done: false } }, licenses: { tests: { 'N-11': { tries: 10, passes: 0 } }, granted: {} } }, T = TEST_BY_ID['N-11'];
  let I = SC.triesInfo(st, T); ok(I?.used === 0 && I.max === 6 && I.left === 6, `週の初め：0/6回（${JSON.stringify(I)}）`);
  st.licenses.tests['N-11'].tries += 2; I = SC.triesInfo(st, T); ok(I.used === 2 && I.left === 4, '2回受けたら 2/6回');
  st.licenses.tests['N-11'].tries += 4; I = SC.triesInfo(st, T); ok(I.left === 0 && /6回まで/.test(SC.scheduleTestLock(st, T)), '6回で受けられない');
  ok(SC.triesInfo({ ...st, diff: 'beginner' }, T) === null && SC.triesInfo({}, T) === null, '限りが無いときは出さない');
}
{ // FPS の上限
  for (const [hz, cap] of [[60, 30], [60, 45], [144, 60], [59.94, 60]]) { const c = new FrameCap(); let n = 0; for (let k = 0; k < hz * 10; k++) if (c.due(1000 + k * 1000 / hz, cap)) n++; ok(Math.abs(n / 10 - Math.min(cap, hz)) < 1.5, `画面 ${hz}Hz・上限 ${cap} → ${(n / 10).toFixed(1)}fps`); }
  const m = new PerfMon(), I = (o) => ({ js: 3, draw: 4, tex: 5, geo: 5, prog: 5, heap: 1e8, bgm: 50, where: 'N-11', ...o });
  m.frame(0, 16, true, I()); m.frame(16, 16, true, I()); ok(m.frame(416, 400, true, I({ prog: 6 })) && m.list[0].why === '新しい描き方の準備', `固まりを記録（${m.report()[1]}）`);
  { const q = new PerfMon(); let n = 0; for (let k = 0; k < 200; k++) if (q.frame(k * 150, 150, true, I())) n++; ok(n === 0, `ずっと遅い PC（7fps）では固まりと数えない（${n}回）`); }
  { // 装置（GPU）：ゲームの絵が重いのか、外で止まったのか。長く止まったものは、最近の12件から外れても残す
    const q = new PerfMon(); q.timer = 1; let t = 1000; const step = (gap, done, gms) => { q.frame(t += 16, 16, true, I()); q.gpu = { at: t, done }; for (let k = 1; k < gap / 16; k++) q.ticks.push(t + k * 16); q.frame(t += gap, gap, true, I()); q.list[q.list.length - 1].gms = gms; };
    step(3850, 0, 5); for (let k = 0; k < 20; k++) step(200, 0, 180); const R = q.report().join('\n');
    ok(/3850ms 描画の装置（GPU）：ゲームの外で止まった/.test(R) && /200ms 描画の装置（GPU）：ゲームの絵が重い/.test(R) && /走り出して\d+秒/.test(R), `装置の待ちを分け、長いものを残す（${R.split('\n').find((l) => l.includes('3850ms ')).slice(0, 60)}）`);
  }
  ok(!m.frame(900, 480, false, I()), 'ポーズ・暗転の間は数えない');
  ok(recoverK(0) === 1 && recoverK(0.5) < 0.4 && recoverK(0.25) > 0.6, '固まった直後はゆっくり → 元の速さ');
  ok(perfPreset({ ...PERF_KEYS })?.id === 'std' && perfPreset({})?.id === 'std' && perfPreset({ ...PERF_PRESETS[2].set })?.id === 'min' && !perfPreset({ fpsCap: 45 }), '軽減の段階の見分け');
}
{ // 曲のくり返し：終わる少し前に2つ目へつなぎ、巻き戻しを走行中の再生にかけない
  const all = [];
  globalThis.requestAnimationFrame ||= (f) => setTimeout(f, 1);
  globalThis.Audio = class { constructor() { this.duration = 30; this.currentTime = 0; this.paused = true; this.volume = 1; this.readyState = 4; all.push(this); } play() { this.paused = false; return Promise.resolve(); } pause() { this.paused = true; } get ended() { return this.currentTime >= this.duration; } };
  const { AudioSys } = await import('../src/audio.js'), A = new AudioSys({ bgm: 0.5, se: 0.5 });
  A.playBgm('license'); let gapT = 0, both = 0;
  for (let t = 0; t < 100; t += 1 / 60) { for (const a of all) if (!a.paused) a.currentTime = Math.min(a.duration, a.currentTime + 1 / 60); A.update(); const n = all.filter((a) => !a.paused && !a.ended).length; if (!n) gapT += 1 / 60; if (n > 1) both++; if (Math.round(t * 60) % 600 === 0) await new Promise((r) => setTimeout(r, 420)); }
  ok(all.length === 2 && gapT < 0.05, `曲は2つで回り、切れ目なし（${all.length}つ・無音 ${gapT.toFixed(2)}秒）`);
}
{ // 遠くの景色：最初の描画の前に調べても、近い物・大きな海は消さない。動いた物も読み直す
  const T = await import('three'), { ViewCull } = await import('../src/perf.js');
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(); cam.position.set(-9000, 5, 25000);
  const g = new T.Group(); g.position.set(-9000, 0, 25000); sc.add(g);
  const box = (x, z, r = 2) => { const m = new T.Mesh(new T.BoxGeometry(r, r, r), new T.MeshBasicMaterial()); m.position.set(x, 0, z); g.add(m); return m; };
  const near = box(28, 0), far = box(3000, 0), sea = box(2000, 2000, 14000), C = new ViewCull(), on = (o) => o.layers.mask !== 0;
  C.update(sc, cam, 600, 1000);
  ok(on(near) && on(sea) && !on(far), '遠くの景色：近い目印と海は残り、遠い物だけ消える');
  far.position.x = 100; near.position.x = 4000; C.update(sc, cam, 600, 9000);
  ok(on(far) && !on(near), '遠くの景色：動いた物の位置を読み直す');
  C.update(sc, cam, 0, 9300); ok(on(far) && on(near), '遠くの景色：標準に戻すと全部出る');
}
{ // 広いコースの形を升目に分ける（render/chunks.js）：三角形・木の数と位置が変わらず、小さい物・透ける物は分けない
  const T = await import('three'), { splitLarge } = await import('../src/render/chunks.js'), S = new T.Scene();
  const g = new T.PlaneGeometry(4000, 4000, 80, 80); g.rotateX(-Math.PI / 2); const mat = new T.MeshLambertMaterial(), P = g.attributes.position;
  const sum = (ms) => { let n = 0, k = 0; for (const m of ms) { const I = m.geometry.index.array, p = m.geometry.attributes.position; for (let t = 0; t < I.length; t += 3) { n++; k += Math.round(p.getX(I[t]) * 3 + p.getZ(I[t + 1]) * 7 + p.getX(I[t + 2]) * 11); } } return `${n}/${k}`; };
  const big = new T.Mesh(g, mat), glass = new T.Mesh(g, new T.MeshBasicMaterial({ transparent: true })), small = new T.Mesh(new T.PlaneGeometry(50, 50, 80, 80), mat), A = sum([big]);
  const trees = new T.InstancedMesh(new T.ConeGeometry(1, 1, 6), mat, 2000), m4 = new T.Matrix4(); let xs = 0; for (let i = 0; i < 2000; i++) { const x = (i * 37) % 4000 - 2000, z = (i * 91) % 4000 - 2000; xs += x * 3 + z; trees.setMatrixAt(i, m4.makeTranslation(x, 0, z)); }
  S.add(big, glass, small, trees); const r = splitLarge(S), M = S.children.filter((o) => !o.isInstancedMesh && o !== glass && o !== small), I = S.children.filter((o) => o.isInstancedMesh);
  let n = 0, xt = 0; for (const o of I) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m4); n++; xt += m4.elements[12] * 3 + m4.elements[14]; }
  ok(r.from === 2 && M.length >= 64 && sum(M) === A && n === 2000 && Math.round(xt) === xs && S.children.includes(glass) && S.children.includes(small), `大きな形を分けても中身は同じ（${r.from}つ → ${r.to}つ）`);
  ok(M.every((o) => o.geometry.boundingSphere.radius < 600 && o.geometry.attributes.position === P), '升目ごとの大きさ・頂点は共有');
}
{ // 装置が絵を描いた時間の計測：結果は遅れて届く。止まる直前に出した絵の時間を、その記録に付ける。装置の状態が変わった時の値は捨てる
  let id = 0, dis = false; const ready = new Map(), del = []; const gl = { SYNC_STATUS: 1, SIGNALED: 2, GPU: 0, fenceSync: () => ({}), getSyncParameter: () => 0, deleteSync() {}, getExtension: () => ({ TIME_ELAPSED_EXT: 9, GPU_DISJOINT_EXT: 8 }), createQuery: () => ++id, beginQuery() {}, endQuery() {}, deleteQuery: (q) => del.push(q), getParameter: () => dis, QUERY_RESULT_AVAILABLE: 3, QUERY_RESULT: 4, getQueryParameter: (q, k) => (k === 3 ? ready.has(q) : ready.get(q)) };
  const m = new PerfMon(); m.startTick(gl); clearInterval(m.timer); const I = { js: 1, draw: 1, tex: 0, geo: 0, prog: 0, heap: null, bgm: null, where: 'x' }; let t = performance.now();
  for (let k = 0; k < 5; k++) m.frame(t - 1100 + k * 16, 16, true, { ...I });
  m.beginGpu(); m.endGpu(); m.frame(t + 900, 1000, true, { ...I }); ok(m.list[0].gms == null, '結果が届くまでは付けない');
  ready.set(1, 7e6); m.frame(t + 916, 16, true, { ...I }); ok(m.list[0].gms === 7 && del.includes(1), `届いたら止まった記録に付く（${m.list[0].gms}ms）`);
  for (let k = 0; k < 20; k++) { m.beginGpu(); m.endGpu(); } ok(m.q.length === 6, '届いていない計測は6つまで');
  dis = true; m.frame(t + 932, 16, true, { ...I }); ok(m.q.length === 0 && m.gpuN === 1, '装置の状態が変わった時の値は捨てる');
}
console.log(ng ? `NG ${ng}件` : 'すべて OK'); process.exit(ng ? 1 : 0);
