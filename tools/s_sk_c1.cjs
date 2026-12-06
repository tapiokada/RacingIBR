// 新環状 → C1：1号羽田線 上り（浜崎橋JCT）・6号向島線 上り（江戸橋JCT）を 80km/h の自動走行で走り、連絡路から C1 外回り・内回りへ入る。
// 切り替えの前後で位置・高さ・速度が飛ばないこと、切り替えた後も C1 の本線へ合流して 80km/h で走り続けることを確認する
// usage: OUT=<dir> SCRIPT=tools/s_sk_c1.cjs node tools/smoke.cjs
module.exports = async (pg, OUT) => {
  for (const [main, ramp] of [['CCW', 'UO'], ['CCW', 'UI'], ['CW', 'EO'], ['CW', 'EI']]) {
    await pg.evaluate(([main]) => {
      const { game } = window.__dbg, { ShutoFreeMode } = window.__dbgModes, P = window.__dbgCircuit, M = P.SHINKAN[main];
      game.setMode(new ShutoFreeMode(game, { carId: 'R34-GTR', equipped: window.__dbgStock('R34-GTR'), color: 0x3355aa, area: 'shinkan', pose: window.__dbgLanePose(M, M.length - 500), speed: 80 / 3.6 }));
    }, [main]);
    await pg.waitForTimeout(1500);
    // 自動走行：本線 → 連絡路 → （C1 エリアへ切り替わったら）連絡路の残り → C1 本線。どのモードでも同じ関数で運転する
    await pg.evaluate(([main, ramp]) => {
      const P = window.__dbgCircuit, V = 80 / 3.6, R = P.SHINKAN[ramp];
      const st = (window.__auto = { stage: 'main', ai: null, mode: null, log: [] });
      const mk = (C, m) => new window.__dbg.RaceAI(m.P.car, new P.LanePath(C, m.session.corridor), 0.9, { mistakes: false, vmax: V, margin: 1.2 });
      const hook = () => {
        const m = window.__dbg.game.mode;
        if (st.mode === m) return;
        st.mode = m;
        if (m.area === 'shinkan') { st.stage = 'main'; st.ai = mk(P.SHINKAN[main], m); }
        else if (m.area === 'c1') { const tail = m.net.lanes.find((C) => C.lane === `sk${ramp}`); st.stage = 'tail'; st.ai = mk(tail, m); st.tail = tail; st.c1 = P.CIRCUITS[R.to]; }
        m.session.readPlayerInput = (dt) => {
          const car = m.P.car, pr = st.ai.path.project(car.x, car.z, -1);
          if (st.stage === 'main' && pr.s > P.SHINKAN[main].length - 15) { st.stage = 'ramp'; st.ai = mk(R, m); }
          if (st.stage === 'tail' && pr.s > st.tail.length - 15) { st.stage = 'c1'; st.ai = mk(st.c1, m); }
          if (st.stage === 'c1' && pr.s > st.c1.length - 40) st.stage = 'lapend'; // 周回の終わり（スタートライン）まで来た：確認はここまで
          st.ai.update(dt, []);
        };
      };
      window.__hook = hook; hook();
    }, [main, ramp]);
    const snap = () => pg.evaluate(() => { const m = window.__dbg.game.mode, c = m.P.car; return { area: m.area, lane: m.cur && m.cur.lane, x: +c.x.toFixed(1), z: +c.z.toFixed(1), y: +c.y.toFixed(2), gy: +c.gy.toFixed(2), v: +(c.speed * 3.6).toFixed(1), stage: window.__auto.stage }; });
    let prev = await snap(), sw = null, k = 0;
    for (; k < 600; k++) {
      await pg.evaluate(() => { window.__hook(); window.__dbg.game.debugStep(0.1); window.__hook(); });
      const s = await snap();
      if (s.area !== prev.area) { sw = { before: prev, after: s }; break; }
      prev = s;
      if (k % 50 === 0) await pg.waitForTimeout(10);
    }
    if (!sw) {
      // 暗転（実時間 0.3 秒）を待つ
      for (let i = 0; i < 40 && !sw; i++) { await pg.waitForTimeout(50); await pg.evaluate(() => window.__hook()); const s = await snap(); if (s.area !== prev.area) sw = { before: prev, after: s }; else prev = s; }
    }
    if (!sw) { console.log('NG', ramp, 'C1 へ切り替わらない', JSON.stringify(prev)); continue; }
    // before は数フレーム前の値なので、その間に進んだ分（80km/h で 0.3 秒弱）は許す。後ろへ戻っていないことは高さ・車線で見る
    const d = Math.hypot(sw.after.x - sw.before.x, sw.after.z - sw.before.z);
    console.log(Math.abs(sw.after.v - sw.before.v) < 3 && d < 8 && Math.abs(sw.after.gy - sw.before.gy) < 0.1 * d + 0.1 ? 'ok' : 'NG', `${main}→${ramp} 切り替え 前`, JSON.stringify(sw.before), '後', JSON.stringify(sw.after), `移動 ${d.toFixed(2)}m`);
    await pg.waitForTimeout(500);
    await pg.screenshot({ path: `${OUT}/sk_c1_${ramp}_switch.png` });
    let vmin = 1e9, vmax = 0, last = null;
    for (let i = 0; i < 25; i++) { await pg.evaluate(() => { window.__hook(); window.__dbg.game.debugStep(1); }); const s = await snap(); if (s.stage === 'lapend') break; last = s; vmin = Math.min(vmin, last.v); vmax = Math.max(vmax, last.v); }
    const flash = await pg.evaluate(() => { const h = window.__dbg.game.mode.hud; return h && h.sub ? h.sub.textContent : ''; });
    const want = ramp.endsWith('O') ? 'c1_outer' : 'c1_inner';
    console.log(last.area === 'c1' && last.lane === want && last.stage === 'c1' && vmin > 30 ? 'ok' : 'NG', `${ramp}: 走行後`, JSON.stringify(last), `速度 ${vmin}〜${vmax} km/h`, flash.includes('自動リセット') ? '（自動リセットあり）' : '');
    await pg.screenshot({ path: `${OUT}/sk_c1_${ramp}_c1.png` });
  }
};
