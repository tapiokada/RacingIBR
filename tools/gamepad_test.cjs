// ゲームパッド（A2b）の確認：navigator.getGamepads を偽のパッドに差し替えて、
//  1) つながったときのひとこと、2) メニューを十字キー・A・B で動かせる、3) 走行でスティック・トリガーが車に届く、
//  4) Start でポーズ・B で戻る、5) 振動（壁に当たる）、6) 国内B の実技（B-03〜B-06）を、お手本の運転をパッドの入力に置き換えて合格できるか
//  3b) 標準配置でないパッド（トリガーが軸：離すと −1）・ボタンの入れ替え（シフト・X/Y）・設定の入力メーター
// 入力の確認は車の入力（アシスト・チュートリアルで変わる）ではなく、Input が読んだ値（game.input.pad・held・hit）を直接見る
// usage: npm run build && node tools/gamepad_test.cjs   （TESTS=B-04,B-05 で試験を選ぶ。OUT=dir でスクリーンショット）
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mp3': 'audio/mpeg', '.map': 'application/json', '.webp': 'image/webp', '.png': 'image/png' };
const srv = http.createServer((q, r) => { let p = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (p.endsWith('/')) p += 'index.html';
  fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' }); r.end(d); }); });
const OUT = process.env.OUT;
const TESTS = (process.env.TESTS || 'B-03,B-04,B-05,B-06').split(',').filter(Boolean);
let fails = 0;
const check = (ok, msg) => { console.log((ok ? 'OK   ' : 'FAIL ') + msg); if (!ok) fails++; };

// 偽のパッド（標準配置）。window.__pad.on が false の間はつながっていない
const fakePad = () => {
  const btns = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
  window.__pad = { on: false, axes: [0, 0, 0, 0], buttons: btns, rumbles: [], mapping: 'standard' };
  window.__padSet = (b, v) => { btns[b].value = v; btns[b].pressed = v > 0.5; btns[b].touched = v > 0; };
  const pad = {
    id: 'Fake Pad (STANDARD GAMEPAD Vendor: 0000 Product: 0000)', index: 0, connected: true, get mapping() { return window.__pad.mapping; },
    get axes() { return window.__pad.axes; }, get buttons() { return btns; }, get timestamp() { return performance.now(); },
    vibrationActuator: { type: 'dual-rumble', playEffect: (t, o) => { window.__pad.rumbles.push({ t, ...o }); return Promise.resolve('complete'); } },
  };
  navigator.getGamepads = () => [window.__pad.on ? pad : null, null, null, null];
};

srv.listen(+(process.env.PORT || 0), async () => {
  const port = srv.address().port; // 空いているポート（ほかのテストと重ならないように）
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  pg.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  await pg.addInitScript(fakePad);
  await pg.goto(`http://localhost:${port}/index.html?debug`);
  await pg.waitForTimeout(2500);
  const press = async (btn, ms = 120) => { await pg.evaluate((k) => window.__padSet(k, 1), btn); await pg.waitForTimeout(ms); await pg.evaluate((k) => window.__padSet(k, 0), btn); await pg.waitForTimeout(150); };
  const selIdx = () => pg.evaluate(() => [...document.querySelectorAll('.menu-item')].findIndex((x) => x.classList.contains('sel')));

  // 1) 接続のひとこと
  await pg.evaluate(() => { window.__pad.on = true; });
  await pg.waitForTimeout(300);
  const toast = await pg.evaluate(() => document.querySelector('.pad-toast')?.textContent || '');
  check(/ゲームパッドを接続しました/.test(toast), `接続のひとこと「${toast.slice(0, 40)}」`);
  if (OUT) await pg.screenshot({ path: OUT + '/pad_title.png' });

  // 2) タイトルのメニュー：十字キー↓で選択が動く・↑で戻る
  const i0 = await selIdx();
  await press(13);
  const i1 = await selIdx();
  await press(12);
  const i2 = await selIdx();
  check(i0 >= 0 && i1 !== i0 && i2 === i0, `メニュー：十字キー↓↑で選択 ${i0}→${i1}→${i2}`);

  // 3) 走行：町（フリー走行）でトリガー・スティックが車に届く
  await pg.evaluate(() => { const { game } = window.__dbg; const { TownMode, newGameState } = window.__dbgModes; game.story = newGameState(); game.setMode(new TownMode(game)); });
  await pg.waitForTimeout(2500);
  // 操作ガイド・チュートリアルの会話が出ていたら閉じる（A で進める）
  for (let k = 0; k < 6; k++) { const d = await pg.evaluate(() => !window.__dbg.game.mode.session?.controlsEnabled); if (!d) break; await press(0); await pg.waitForTimeout(300); }
  // Input が読んだ値（設定を通したあと）。車の入力はアシストなどで変わるので、車には「動いたか」だけを見る
  const inp = () => pg.evaluate(() => { const P = window.__dbg.game.input.pad, c = window.__dbg.game.mode.session.player.car; return { t: +P.throttle.toFixed(3), b: +P.brake.toFixed(3), s: +P.steer.toFixed(3), v: +(c.speed * 3.6).toFixed(1), gear: c.gear }; });
  const until = async (fn, ms = 1500) => { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { v = await fn(); if (v.ok) return v; await pg.waitForTimeout(50); } return v; };
  await pg.evaluate(() => window.__padSet(7, 0.6));
  const a = await until(async () => { const x = await inp(); return { ...x, ok: Math.abs(x.t - padPedal(0.6)) < 0.005 && x.v > 1 }; }, 6000); // 描画が遅い環境でも待つ（固定の待ち時間にしない）
  check(a.ok, `RT 60% → アクセル ${a.t}（期待 ${padPedal(0.6).toFixed(3)}・${a.v}km/h）`);
  await pg.evaluate(() => { window.__padSet(7, 0); window.__pad.axes[0] = 0.5; });
  const want = steerOf(0.5, 4, 1.5);
  const st = await until(async () => { const x = await inp(); return { ...x, ok: Math.abs(x.s - want) < 0.002 }; });
  check(st.ok, `左スティック 0.5 → ハンドル ${st.s}（期待 ${want.toFixed(3)}）`);
  await pg.evaluate(() => { window.__pad.axes[0] = 0.05; });
  check((await until(async () => { const x = await inp(); return { ...x, ok: x.s === 0 }; })).ok, 'デッドゾーン内（0.05）→ ハンドル 0');
  await pg.evaluate(() => { window.__pad.axes[0] = 0; window.__padSet(6, 1); });
  const br = await until(async () => { const x = await inp(); return { ...x, ok: x.b === 1 }; });
  check(br.ok, `LT 100% → ブレーキ ${br.b}`);
  await pg.evaluate(() => window.__padSet(6, 0));

  // 3b) 標準配置でないパッド：トリガーが軸（軸2＝LT・軸5＝RT。離すと −1）
  const raw = (fn) => pg.evaluate(fn);
  await raw(() => { const P = window.__pad; P.mapping = ''; P.axes = [0, 0, 0, 0, 0, 0]; }); // 離した位置をまだ見ていない：軸の 0 を半分踏んだことにしない
  await pg.waitForTimeout(200);
  check((await inp()).t === 0, `軸のトリガー：離した位置（−1）を見る前の 0 → アクセル ${(await inp()).t}`);
  await raw(() => { const P = window.__pad; P.axes[2] = -1; P.axes[5] = -1; });
  await pg.waitForTimeout(150);
  const r0 = await inp();
  check(r0.t === 0 && r0.b === 0, `軸 −1（離している）→ アクセル ${r0.t}・ブレーキ ${r0.b}`);
  await raw(() => { window.__pad.axes[5] = 0.2; });
  const ax = await until(async () => { const x = await inp(); return { ...x, ok: Math.abs(x.t - padPedal(0.6)) < 0.005 }; });
  check(ax.ok, `軸5 = +0.2（60%）→ アクセル ${ax.t}（期待 ${padPedal(0.6).toFixed(3)}）`);
  await raw(() => { window.__pad.axes[5] = -1; window.__pad.axes[2] = 1; window.__padSet(7, 1); });
  const ab = await until(async () => { const x = await inp(); return { ...x, ok: x.b === 1 && x.t === 0 }; });
  check(ab.ok, `軸2 = +1 → ブレーキ ${ab.b}。軸で読むときはボタン7 を読まない（アクセル ${ab.t}）`);
  await raw(() => { window.__padSet(7, 0); window.__pad.axes[2] = -1; });
  // 設定「ボタン」：軸を読まない
  await raw(() => { const g = window.__dbg.game; g.settings.padTrig = 'button'; window.__pad.axes[5] = 1; });
  await pg.waitForTimeout(200);
  check((await inp()).t === 0, `トリガーの読み方「ボタン」：軸5 = +1 でもアクセル ${(await inp()).t}`);
  // 右スティック：軸のパッドでは軸3（左右）→ ゴースト表示
  await raw(() => { const g = window.__dbg.game; g.settings.padTrig = 'auto'; window.__pad.axes[5] = -1; window.__pad.axes[3] = -0.9; });
  await pg.waitForTimeout(200);
  check(await raw(() => window.__dbg.game.input.held('ghost')), '軸のパッド：右スティックは軸3 ← → ゴースト表示');
  await raw(() => { const P = window.__pad; P.axes = [0, 0, 0, 0]; P.mapping = 'standard'; });
  await pg.waitForTimeout(150);
  // ボタンの入れ替え：シフト（LB アップ・RB ダウン）、X・Y（X バック・Y ハンドブレーキ）
  const remap = await raw(async () => {
    const g = window.__dbg.game, I = g.input, w = (ms) => new Promise((r) => setTimeout(r, ms));
    g.settings.padShift = 'rblb'; g.settings.padSwapXY = true;
    const got = [];
    for (const [b, act] of [[4, 'shiftUp'], [5, 'shiftDown'], [2, 'reverse'], [3, 'handbrake']]) { window.__padSet(b, 1); await w(120); got.push(I.held(act) && !I.held({ shiftUp: 'shiftDown', shiftDown: 'shiftUp', reverse: 'handbrake', handbrake: 'reverse' }[act])); window.__padSet(b, 0); await w(100); }
    g.settings.padShift = 'lbrb'; g.settings.padSwapXY = false;
    window.__padSet(4, 1); await w(120); got.push(I.held('shiftDown')); window.__padSet(4, 0); await w(100);
    return got;
  });
  check(remap.every(Boolean), `ボタンの入れ替え（LB アップ・RB ダウン・X バック・Y ハンドブレーキ → 戻す）${JSON.stringify(remap)}`);
  // 4) Start でポーズ → 十字キー↓ → B で戻る
  await press(9);
  const paused = await pg.evaluate(() => !!window.__dbg.game.mode.paused && document.querySelectorAll('.menu-item').length > 0);
  check(paused, 'Start でポーズメニュー');
  if (OUT) await pg.screenshot({ path: OUT + '/pad_pause.png' });
  const p0 = await selIdx(); await press(13); const p1 = await selIdx();
  check(p1 !== p0, `ポーズメニュー：十字キー↓ ${p0}→${p1}`);
  // 共通設定を開いて、パッドの節があるか。街のポーズメニューはグループ分け（B4：再開・共通設定／走る／車・チーム／物語／システム）なので、
  // 十字キーで「システム ▶」→ A → B で戻る → 「共通設定」→ A とパッドだけでたどる
  const label = () => pg.evaluate(() => document.querySelector('.menu-item.sel .label')?.textContent || '');
  const goTo = async (re) => { for (let k = 0; k < 12; k++) { if (re.test(await label())) { await press(0); await pg.waitForTimeout(250); return true; } await press(13); } return false; };
  const inSys = await goTo(/^システム/);
  const sysItems = inSys ? await pg.evaluate(() => [...document.querySelectorAll('.menu-item .label')].map((x) => x.textContent).join(',')) : '';
  check(inSys && /操作一覧/.test(sysItems), `ポーズメニュー：十字キーと A で「システム ▶」を開く（${sysItems.slice(0, 60)}）`);
  if (inSys) { await press(1); await pg.waitForTimeout(250); }
  const hasSet = await goTo(/^共通設定/);
  await pg.waitForTimeout(400);
  if (hasSet) {
    const txt = await pg.evaluate(() => document.querySelector('.settings')?.innerText || '');
    check(/ゲームパッド/.test(txt) && /RT/.test(txt) && /デッドゾーン/.test(txt) && /右スティック←→/.test(txt), '共通設定にゲームパッドの節（割り当て・デッドゾーン・ゴースト表示）');
    check(/ゴースト表示/.test(txt), '共通設定のキー配置に「ゴースト表示」');
    check(/トリガーの読み方/.test(txt) && /入力メーター/.test(txt), '共通設定にトリガーの読み方・入力メーター');
    await pg.evaluate(() => window.__padSet(7, 1));
    const meter = (await until(async () => { const m = await pg.evaluate(() => [...document.querySelectorAll('.im-row b')].map((x) => x.textContent)); return { m, ok: m[1] === '100%' }; }, 4000)).m;
    await pg.evaluate(() => window.__padSet(7, 0));
    check(meter[1] === '100%', `入力メーター：RT 100% → ${meter.join(' / ')}`);
    if (OUT) { await pg.evaluate(() => [...document.querySelectorAll('.key-sep')].find((x) => /ゲームパッド/.test(x.textContent))?.scrollIntoView()); await pg.screenshot({ path: OUT + '/pad_settings.png' }); }
    await press(1); // B で閉じる
    check(await pg.evaluate(() => !document.querySelector('.settings')), 'B で共通設定を閉じる');
  } else check(false, '共通設定の項目が見つからない');
  // ポーズメニューを B（Escape）で閉じる → 再開
  for (let k = 0; k < 4 && (await pg.evaluate(() => !!window.__dbg.game.mode.paused)); k++) await press(1);
  check(await pg.evaluate(() => !window.__dbg.game.mode.paused), 'B でポーズを閉じて再開');
  // シフト（RB）・ハンドブレーキ（X）
  const hb = await pg.evaluate(async () => { const g = window.__dbg.game; window.__padSet(2, 1); await new Promise((r) => setTimeout(r, 300)); const h = [g.input.held('handbrake'), g.input.held('reverse')]; window.__padSet(2, 0); await new Promise((r) => setTimeout(r, 150)); h.push(g.input.held('handbrake')); return h; });
  check(hb[0] && !hb[1] && !hb[2], `X → ハンドブレーキ（押している間だけ）${JSON.stringify(hb)}`);

  // 補助ボタン（LB・RB・X・Y）はメニュー用の仮想コード（PadLB など）も流す。右スティック←→はゴースト表示
  const codes = await pg.evaluate(async () => { const got = []; const off = window.__dbg.game.input.onKey((e) => got.push(e.code)); for (const k of [4, 5, 2, 3]) { window.__padSet(k, 1); await new Promise((r) => setTimeout(r, 120)); window.__padSet(k, 0); await new Promise((r) => setTimeout(r, 120)); } off(); return got; });
  check(['PadLB', 'PadRB', 'PadX', 'PadY'].every((c) => codes.includes(c)), `LB・RB・X・Y → ${codes.join(',')}`);
  const gh = await pg.evaluate(async () => { const inp = window.__dbg.game.input; window.__pad.axes[2] = -0.9; await new Promise((r) => setTimeout(r, 150)); const h = inp.held('ghost'); window.__pad.axes[2] = 0; await new Promise((r) => setTimeout(r, 100)); return h && !inp.held('ghost'); });
  check(gh, '右スティック← → ゴースト表示の操作');

  // 5) 振動：壁に当たったことにする
  const nR = await pg.evaluate(async () => { const s = window.__dbg.game.mode.session; window.__pad.rumbles.length = 0; window.__padSet(7, 0.2); await new Promise((r) => setTimeout(r, 100)); window.__padSet(7, 0); s.player.sfxDv = 0; s.rumble(0); s.player.sfxDv = 5; s.rumble(0); return window.__pad.rumbles.map((x) => x.strongMagnitude.toFixed(2)); });
  check(nR.length >= 1, `衝突で振動 ${JSON.stringify(nR)}`);

  // 6) 国内B の実技：お手本の運転（RouteDriver）の出力をパッドのスティック・トリガー・ボタンに置き換えて走る（車へは readPlayerInput から）
  for (const id of TESTS) {
    await pg.evaluate((id) => { const { game } = window.__dbg; const { LicenseTestMode, newGameState } = window.__dbgModes; game.story = newGameState(); game.story.licenses = { tests: {}, granted: {}, stats: { attempts: 0, incidents: 0 } }; game.setMode(new LicenseTestMode(game, { testId: id })); }, id);
    await pg.waitForTimeout(2500);
    await pg.evaluate(() => {
      const g = window.__dbg.game, m = g.mode;
      if (!g.__loop) { g.__loop = g.loop; g.loop = () => {}; } // 描画のループを止めて、debugStep だけで進める（パッドの値と物理のステップを1対1に）
      m.debugAuto();
      const drv = m.P.ai; m.P.ai = null; delete m.session.readPlayerInput; // お手本はパッドを動かすだけ（車はプレイヤーの入力で走る）
      const s = g.settings, dz = (s.padDeadzone ?? 4) * 0.025, cv = s.padSteerCurve ?? 1.5;
      const inv = (v) => (Math.abs(v) < 1e-4 ? 0 : Math.sign(v) * Math.min(1, dz + (1 - dz - 0.02) * Math.min(1, Math.abs(v)) ** (1 / cv)));
      window.__drive = (dt) => {
        const car = m.P.car, keep = car.input;
        drv.update(dt, []);
        const w = car.input; car.input = keep;
        window.__pad.axes[0] = inv(w.steer || 0);
        window.__padSet(7, w.throttle > 0.001 ? 0.04 + 0.93 * w.throttle : 0);
        window.__padSet(6, w.brake > 0.001 ? 0.04 + 0.93 * w.brake : 0);
        window.__padSet(2, (w.handbrake || 0) > 0.5 ? 1 : 0);
        window.__padSet(3, (w.reverse || 0) > 0.5 ? 1 : 0);
        g.debugStep(dt, dt);
      };
    });
    let r = null;
    for (let k = 0; k < 400 && !r; k++) {
      r = await pg.evaluate(() => { const m = window.__dbg.game.mode; for (let i = 0; i < 60; i++) { window.__drive(1 / 60); if (m.run?.done) break; } return m.run?.done ? { ...m.run.result, t: m.run.t, tire: m.P.car.rt ? m.P.car.rt.life.map((x) => +(x * 100).toFixed(1)) : null } : null; });
    }
    for (const k of [2, 3, 6, 7]) await pg.evaluate((k) => window.__padSet(k, 0), k);
    await pg.evaluate(() => { window.__pad.axes[0] = 0; });
    check(!!r && r.pass, `${id} パッドで実技：${r ? (r.pass ? '合格' : '不合格') + ' 値 ' + (r.value != null ? (+r.value).toFixed(2) : '-') + ' ' + (r.reasons || []).join(' / ') + (r.tire ? ' タイヤ残り ' + r.tire.join(' ') : '') : '終わらない'}`);
    if (OUT) await pg.screenshot({ path: OUT + `/pad_${id}.png` });
  }

  console.log(errs.slice(0, 20).join('\n') || 'no page errors');
  if (errs.length) fails++;
  await b.close(); srv.close();
  console.log(fails ? `${fails} 件 失敗` : 'すべて OK');
  process.exit(fails ? 1 : 0);
});

function padPedal(v) { return Math.max(0, Math.min(1, (v - 0.04) / 0.93)); }
function steerOf(x, dzl, c) { const dz = dzl * 0.025, a = Math.abs(x); if (a <= dz) return 0; return Math.sign(x) * Math.min(1, (a - dz) / (1 - dz - 0.02)) ** c; }
