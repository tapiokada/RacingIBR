// 走りの演出（render/effects.js）の CPU の重さ：60台がすべっている・雨・ブレーキが赤熱しているときの CarFx.update の時間[ms/フレーム]
// node --expose-gc tools/fx_bench.mjs [台数=60] [フレーム=6000]
//   ・乾いた路面：スモーク＋スキッドマーク＋赤熱、雨：スモーク＋水しぶき＋赤熱、比較：何も出さない（すべっていない）
//   ・毎フレームの新しい形・配列を作らない（プールの使い回し）ことを、ヒープの増え方でも確かめる
//   GPU の描画の重さは、ブラウザで index.html?bench=fx（描画呼び出し・三角形・フレーム時間の A/B）
import * as THREE from 'three';
import { CarFx, SKID_MAX } from '../src/render/effects.js';

const N = +(process.argv[2] || 60), FRAMES = +(process.argv[3] || 6000), DT = 1 / 60;

function makeCars(slide) {
  return Array.from({ length: N }, (_, i) => {
    const a0 = (i / N) * Math.PI * 2;
    const car = {
      x: 0, z: 0, h: 0, vu: 28, vv: slide ? 3 : 0, speed: 28, air: 0, gy: 0, yr: [0, 0, 0, 0], brakeT: slide ? 720 : 90,
      wheelSlip: slide ? [2.2, 2.2, 2.6, 2.6] : [0.3, 0.3, 0.3, 0.3], surfRr: [0, 0, 0, 0],
      wheels: [{ pu: 1.3, pv: -0.76 }, { pu: 1.3, pv: 0.76 }, { pu: -1.3, pv: -0.76 }, { pu: -1.3, pv: 0.76 }],
      spec: { tireRadius: 0.32 }, a0, R: 40 + (i % 6) * 6,
    };
    return { car, model: { visible: true }, sleep: false, fxDv: 0 };
  });
}
function move(es, t) {
  for (const e of es) {
    const c = e.car, a = c.a0 + t * (c.speed / c.R);
    c.x = Math.cos(a) * c.R; c.z = Math.sin(a) * c.R; c.h = -a; // 円を回る
  }
}
function run(label, { slide, rain }) {
  const scene = new THREE.Scene();
  scene.userData.rainOn = rain;
  const fx = new CarFx(scene);
  const cam = new THREE.PerspectiveCamera(); cam.position.set(0, 10, 0);
  const es = makeCars(slide);
  for (let f = 0; f < 120; f++) { move(es, f * DT); fx.update(DT, es, cam); } // 温める（JIT・プールを満たす）
  // 1フレームあたりに確保したメモリ：車を動かすだけのループとの差（--expose-gc を付けると GC を挟んで正確に）
  const heap = (fn) => { global.gc?.(); const h = process.memoryUsage().heapUsed; for (let f = 0; f < FRAMES; f++) fn(f); return process.memoryUsage().heapUsed - h; };
  const base = heap((f) => move(es, (120 + f) * DT));
  const used = heap((f) => { move(es, (120 + FRAMES + f) * DT); fx.update(DT, es, cam); });
  const t0 = process.hrtime.bigint();
  for (let f = 0; f < FRAMES; f++) { move(es, (120 + 2 * FRAMES + f) * DT); fx.update(DT, es, cam); }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / FRAMES;
  const out = { label, ms: +ms.toFixed(4), smoke: fx.smoke.n, spray: fx.spray.n, sparks: fx.sparks.n, skid: fx.skid.count, glow: fx.glow.n, bpf: Math.max(0, (used - base) / FRAMES) };
  fx.dispose();
  return out;
}
const rows = [
  run('すべっていない（基準）', { slide: false, rain: false }),
  run('乾いた路面・全車すべる', { slide: true, rain: false }),
  run('雨・全車すべる', { slide: true, rain: true }),
];
console.log(`${N}台・${FRAMES}フレーム（1/60秒）　スキッドマークの上限 ${SKID_MAX}本`);
for (const r of rows) console.log(`${r.label.padEnd(14, '　')} ${r.ms.toFixed(3)} ms/フレーム　スモーク ${r.smoke}　水しぶき ${r.spray}　スキッド ${r.skid}　赤熱 ${r.glow}　確保 ${r.bpf.toFixed(0)} B/フレーム`);
const worst = Math.max(...rows.map((r) => r.ms));
console.log(`いちばん重い場合 ${worst.toFixed(3)} ms ＝ 60fps の1フレーム（16.7ms）の ${(worst / 16.67 * 100).toFixed(1)}%`);
// 目安：60台でも 1 ms 未満（フレームの 6% 未満）
if (worst > 1.0) { console.log('NG：1フレーム 1ms を超えた'); process.exit(1); }
if (rows[1].skid < 100 || rows[2].spray < 50 || rows[1].glow < 2 * Math.min(N, 32)) { console.log('NG：演出が出ていない'); process.exit(1); }
console.log('OK');
