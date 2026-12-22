// 走りの演出の重さの A/B（#23）：index.html?bench=fx
// つくばの FREE RUN で、自車の前後 300m に 60台ぶんの「すべっている車」（演出のための形だけの車。描画はしない）を並べ、
//   A：演出すべて（乾いた路面：スモーク・スキッドマーク・赤熱／雨：スモーク・水しぶき・赤熱）
//   O：以前の演出（スモーク・火花）だけ（#42 で足したスキッドマーク・水しぶき・赤熱を外す）
//   B：演出なし（CarFx を止めて描画から外す）
// を同じ視点で1フレームずつ交互に FRAMES 回描き、1フレームの時間（gl.finish まで待つ）・描画呼び出し数・三角形数を比べる。
// 結果は画面の右上と console（'FXBENCH {...}'）、window.__fxBench。ヘッドレス（ソフトウェア描画）の値は実 GPU より大きく出るので、比を見る
import { PracticeMode } from '../modes/practice.js';
import { LAYOUTS } from '../data/map.js';
import { CARS } from '../data/cars.js';
import { carFxOf } from './effects.js';

const N = 60, FRAMES = +(new URLSearchParams(location.search).get('frames') || 60), DT = 1 / 60;

export async function runFxBench(game) {
  const L = LAYOUTS.find((l) => l.key === 'tsukuba_2000');
  game.setMode(new PracticeMode(game, { layout: L, carId: '86-GR', equipped: { ...CARS['86-GR'].stock }, color: 0xffffff, kind: 'free' }));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 100 && !game.mode?.session?.path; i++) await wait(100);
  await wait(2500);
  const mode = game.mode, s = mode.session, path = s.path, P = s.player.car;
  mode.paused = true; // 自車は止めたまま（カメラを固定）
  const fx = carFxOf(game.world), scene = game.world.scene, r = game.renderer, gl = r.getContext();
  // 形だけの車：自車の前後に並べ、コースに沿って 30m/s で走らせる（後輪がすべっている・ブレーキ 720°C）
  const s0 = path.project(P.x, P.z).s;
  const fake = Array.from({ length: N }, (_, i) => ({
    car: { x: 0, z: 0, h: 0, vu: 30, vv: 3, speed: 30, air: 0, gy: 0, yr: [0, 0, 0, 0], brakeT: 720, wheelSlip: [2.2, 2.2, 2.6, 2.6], surfRr: [0, 0, 0, 0], wheels: P.wheels, spec: P.spec, s: s0 - 60 + (i / N) * 300, lat: ((i % 4) - 1.5) * 2.4 },
    model: { visible: true }, sleep: false, fxDv: 0,
  }));
  const place = (t) => {
    for (const e of fake) {
      const c = e.car, q = path.posAt(c.s + 30 * t, c.lat);
      c.x = q.x; c.z = q.z; c.h = q.h; const y = game.world.ground?.h ? game.world.ground.h(q.x, q.z) : 0; c.gy = y; c.yr[0] = c.yr[1] = c.yr[2] = c.yr[3] = y;
    }
  };
  const px = new Uint8Array(4);
  const frame = (t, on) => {
    place(t);
    if (on) fx.update(DT, fake, game.rig.camera);
    r.info.reset();
    const t0 = performance.now();
    game.render();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // GPU を待つ
    return { ms: performance.now() - t0, calls: r.info.render.calls, tris: r.info.render.triangles };
  };
  // A と B を1フレームずつ交互に描く（ソフトウェア描画は時間の揺れが大きいので、交互にして揺れを両方に等しく入れる）
  const med = (a) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
  const sum = (label, out) => ({ label, ms: +med(out.map((o) => o.ms)).toFixed(2), calls: Math.round(med(out.map((o) => o.calls))), tris: Math.round(med(out.map((o) => o.tris))) });
  // 3通りを1フレームずつ順に描く：A すべて／O 以前の演出（スモーク・火花）だけ／B なし
  const set = (k) => { fx.setEnabled(k !== 'B'); fx.setExtras(k === 'A'); };
  const trio = (rain) => {
    scene.userData.rainOn = rain;
    fx.clear(); set('A');
    for (let i = 0; i < 30; i++) frame(i * DT, true); // 温める（スキッドマークを伸ばす・水しぶきを満たす）
    const R = { A: [], O: [], B: [] };
    for (let i = 0; i < FRAMES; i++) for (const k of ['A', 'O', 'B']) { set(k); R[k].push(frame((30 + i) * DT, k !== 'B')); }
    set('A'); frame((30 + FRAMES) * DT, true); // 数を読むため、最後に A を1フレーム
    const a = sum(rain ? 'A 雨・すべて' : 'A 乾・すべて', R.A), o = sum('O スモーク・火花だけ', R.O), b = sum('B 演出なし', R.B);
    Object.assign(a, { smoke: fx.smoke.n, spray: fx.spray.n, skid: fx.skid.count, glow: fx.glow.n });
    return { rows: [b, o, a], all: +(a.ms / b.ms).toFixed(3), extra: +(a.ms / o.ms).toFixed(3), addCalls: a.calls - o.calls, addTris: a.tris - o.tris };
  };
  r.info.autoReset = false;
  const dry = trio(false), wet = trio(true);
  r.info.autoReset = true;
  scene.userData.rainOn = false; fx.clear(); set('A'); mode.paused = false;
  const rows = [...dry.rows, ...wet.rows];
  const res = { cars: N, frames: FRAMES, rows, dry: { all: dry.all, extra: dry.extra, addCalls: dry.addCalls, addTris: dry.addTris }, wet: { all: wet.all, extra: wet.extra, addCalls: wet.addCalls, addTris: wet.addTris }, renderer: gl.getParameter(gl.RENDERER) };
  window.__fxBench = res;
  console.log('FXBENCH ' + JSON.stringify(res));
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;right:8px;top:8px;z-index:99;background:rgba(0,0,0,.8);color:#9f9;font:12px monospace;padding:8px;white-space:pre';
  box.textContent = `?bench=fx（${N}台・3通りを交互に各${FRAMES}フレーム・中央値）\n` + rows.map((x) => `${x.label.padEnd(12, '　')} ${x.ms}ms  calls ${x.calls}  tris ${x.tris}${x.smoke != null ? `  smoke ${x.smoke} spray ${x.spray} skid ${x.skid} glow ${x.glow}` : ''}`).join('\n')
    + `\n乾：すべて/なし ${dry.all}　追加分（スキッド・赤熱）/以前 ${dry.extra}（描画 +${dry.addCalls}・三角形 +${dry.addTris}）`
    + `\n雨：すべて/なし ${wet.all}　追加分（水しぶき・赤熱）/以前 ${wet.extra}（描画 +${wet.addCalls}・三角形 +${wet.addTris}）`;
  document.body.appendChild(box);
  return res;
}
