// 段階2：ニュル24h の特級・超級のラインを「1周の時間が最短」になるように引き直す（オフライン）
// 最小曲率ライン（MC）と最短距離ライン（SP）を 150m ごとの重み ε でなめらかに混ぜ、準定常のラップ計算（QSS：コーナー・ブレーキの目標速度と、
// エンジンの加速力×摩擦円で立ち上がる速度）で 1 周の時間が最小になる ε を座標降下法で探す。WRITE=1 で結果を src/data/nring_lines.js に書き出す（検証の結果、最小曲率ラインより 0.1% しか縮まなかったので、ゲームでは使っていない）
// usage: node tools/nring_line_opt.mjs   （KEYS=nring_24h,nring_24ha  RIVAL=nr_dieter  EDGE=1.45  SEG=150）
import fs from 'fs';
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath } from '../src/physics/track.js';
import { CIRCUITS, CIRCUIT_V_K } from '../src/physics/circuit.js';
import { buildSpec } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
import { minCurvatureOffsets } from '../src/ai.js';
import { ALL_RIVALS } from '../src/data/rivals.js';
const EDGE = +(process.env.EDGE || 1.45), SEG = +(process.env.SEG || 150);
const r = ALL_RIVALS.find((x) => x.id === (process.env.RIVAL || 'nr_dieter'));
const spec = buildSpec(r.car, r.parts, r.setup || null);
// エンジンの加速力 a(v)：平らな路面で全開加速（2km/h ごと）
const acc = (() => {
  const car = new Vehicle(spec, { auto: true, ground: null }); car.place(0, 0, 0, 3);
  const tab = new Float64Array(200).fill(0); let t = 0;
  while (t < 120 && car.speed < 110) {
    const v0 = car.speed; car.input = { throttle: 1, brake: 0, steer: 0 }; car.step(1 / 500); t += 1 / 500;
    const a = (car.speed - v0) * 500, b = Math.floor(car.speed * 3.6 / 2);
    if (b < 200 && a > 0) tab[b] = Math.max(tab[b], a); // シフト中の落ち込みは除く（最大値）
  }
  for (let b = 1; b < 200; b++) if (!tab[b]) tab[b] = tab[b - 1] * 0.9; // 届かない速度：減っていく
  return (v) => tab[Math.min(199, Math.floor(v * 3.6 / 2))] * 0.92; // シフトの分を少し引く
})();
function shortestOffsets(path, lim) {
  const n = path.n, off = Float64Array.from(path.lineOff), nx = new Float64Array(n), nz = new Float64Array(n);
  for (let i = 0; i < n; i++) { const [a, b] = path.normal(i); nx[i] = a; nz[i] = b; }
  for (const k of [16, 8, 4, 2, 1]) for (let it = 0; it < 800; it++) for (let i = 0; i < n; i++) {
    const a = (i - k + n) % n, b = (i + k) % n;
    const mx = (path.x[a] + nx[a] * off[a] + path.x[b] + nx[b] * off[b]) / 2, mz = (path.z[a] + nz[a] * off[a] + path.z[b] + nz[b] * off[b]) / 2;
    const d = (mx - path.x[i]) * nx[i] + (mz - path.z[i]) * nz[i];
    off[i] = Math.max(-lim(i), Math.min(lim(i), off[i] + (d - off[i]) * 0.5));
  }
  return off;
}
function lineOf(base, off) { const p = Object.create(base); p.forceOff = Float32Array.from(off); p.frictionCircle = true; p.buildRacingLine(); return p; }
function qss(p) {
  const vp = p.speedProfile(spec, r.skill), n = p.n, mu = spec.mu * (0.74 + 0.2 * r.skill) * CIRCUIT_V_K * CIRCUIT_V_K;
  let v = vp[0], T = 0;
  for (let lap = 0; lap < 2; lap++) {
    T = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ds = p.lseg[i] || 2, u = Math.min(0.95, (v * v * Math.abs(p.curv[i])) / (mu * 9.81));
      const vn = Math.min(vp[j], Math.sqrt(v * v + 2 * acc(v) * Math.sqrt(1 - u * u) * ds));
      T += (2 * ds) / (v + vn || 1); v = vn;
    }
  }
  return T;
}
const out = {};
for (const key of (process.env.KEYS || 'nring_24h,nring_24ha').split(',')) {
  const L = LAYOUTS.find((l) => l.key === key), base = getCoursePath(L), n = base.n;
  const lim = (i) => Math.max(0, base.hw[i] - EDGE);
  const t0 = Date.now();
  const MC = minCurvatureOffsets(base, EDGE), SP = shortestOffsets(base, lim);
  const S = base.s, len = base.length, nSeg = Math.ceil(len / SEG), eps = new Float64Array(nSeg);
  // 区間の中心を節点に、ε をコサインでなめらかに補間
  const blend = () => { const off = new Float64Array(n); for (let i = 0; i < n; i++) { const x = S[i] / SEG - 0.5, a = ((Math.floor(x) % nSeg) + nSeg) % nSeg, b = (a + 1) % nSeg, f = x - Math.floor(x), w = (1 - Math.cos(Math.PI * f)) / 2; const e = eps[a] * (1 - w) + eps[b] * w; off[i] = MC[i] + e * (SP[i] - MC[i]); } return off; };
  const tMC = qss(lineOf(base, MC)), tSP = qss(lineOf(base, SP));
  let best = tMC;
  console.log(key, 'QSS  MC', tMC.toFixed(2), ' SP', tSP.toFixed(2), ((Date.now() - t0) / 1000).toFixed(0) + 's');
  for (const step of [0.5, 0.25, 0.125]) {
    let improved = 0;
    for (let k = 0; k < nSeg; k++) {
      for (const d of [step, -step]) {
        const old = eps[k], e = Math.max(0, Math.min(1, old + d));
        if (e === old) continue;
        eps[k] = e;
        const t = qss(lineOf(base, blend()));
        if (t < best - 1e-3) { best = t; improved++; break; } else eps[k] = old;
      }
    }
    console.log(key, 'step', step, 'QSS', best.toFixed(2), 'improved', improved, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
  const off = blend();
  // 1cm 単位の int16 を base64 に
  const q = new Int16Array(n); for (let i = 0; i < n; i++) q[i] = Math.round(off[i] * 100);
  out[key] = { n, edge: EDGE, car: r.id, qssMC: +tMC.toFixed(2), qss: +best.toFixed(2), eps: Array.from(eps, (x) => +x.toFixed(3)), off: Buffer.from(q.buffer).toString('base64') };
}
if (process.env.WRITE) fs.writeFileSync('src/data/nring_lines.js', `// 自動生成（tools/nring_line_opt.mjs）：ニュル24h の特級・超級のライン（中心線からの横のずれ[cm]、int16 を base64）。\n// 最小曲率ラインと最短距離ラインを 150m ごとに混ぜ、準定常のラップ計算で1周が最短になる混ぜ方\nexport const NRING_LINES = ${JSON.stringify(out)};\n`);
