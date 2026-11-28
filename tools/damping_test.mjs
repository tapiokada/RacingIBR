// サスペンションの減衰の確認：設定上の減衰比（1輪のばね上質量に対する比）と、
// 車体の上下・ピッチ・ロールの各モードで実際に効いている減衰比（解析値とシミュレーションの減衰率）を比べる
import { buildSpec, stockEquip } from '../src/physics/spec.js';
import { Vehicle } from '../src/physics/vehicle.js';
const dt = 1 / 500;
const ids = (process.argv[2] || '86-GR').split(',');
const sus = ['sus_stock', 'sus_street', 'sus_circuit', 'sus_full'];
// 減衰振動の対数減衰率から減衰比を推定（ピーク列）
const zetaFrom = (xs) => {
  const pk = [];
  for (let i = 1; i < xs.length - 1; i++) if (Math.abs(xs[i]) > Math.abs(xs[i - 1]) && Math.abs(xs[i]) >= Math.abs(xs[i + 1]) && Math.abs(xs[i]) > 1e-7) pk.push([i, Math.abs(xs[i])]);
  if (pk.length < 2) return { zeta: '>~0.7 (過渡のみ)', f: '-' };
  const delta = 2 * Math.log(pk[0][1] / pk[1][1]);
  const z = delta / Math.sqrt(4 * Math.PI ** 2 + delta ** 2);
  const T = 2 * (pk[1][0] - pk[0][0]) * dt;
  return { zeta: z.toFixed(2), f: (1 / T).toFixed(2) + 'Hz' };
};
for (const id of ids) for (const su of sus) {
  const eq = { ...stockEquip(id), suspension: su };
  const spec = buildSpec(id, eq);
  const S = spec.susp, m = spec.mass;
  const car = new Vehicle(spec, { auto: true });
  // 解析値
  const tF = spec.trackF, tR = spec.trackR;
  const KrS = S.kF * tF * tF / 2 + S.kR * tR * tR / 2, KrA = S.arbLinF * tF * tF + S.arbLinR * tR * tR;
  const CrC = (S.cCF * tF * tF + S.cCR * tR * tR) / 2, CrE = (S.cEF * tF * tF + S.cER * tR * tR) / 2;
  const roll = (C) => (C / (2 * Math.sqrt((KrS + KrA) * car.Ir))).toFixed(2);
  const Kh = 2 * (S.kF + S.kR), Ch = (c1, c2) => 2 * (c1 + c2);
  const heave = (C) => (C / (2 * Math.sqrt(Kh * m))).toFixed(2);
  const a = car.a, b = car.b;
  const Kp = 2 * (S.kF * a * a + S.kR * b * b), Cp = (cF, cR) => 2 * (cF * a * a + cR * b * b);
  const pitch = (C) => (C / (2 * Math.sqrt(Kp * car.Ip))).toFixed(2);
  // シミュレーション：平坦路で停止 → 各モードに初速を与えて自由振動
  const sim = (mode) => {
    const c = new Vehicle(spec, { auto: true });
    c.sampleRoad = (yr) => yr.fill(0);
    c.place(0, 0, 0, 0);
    for (let t = 0; t < 2; t += dt) c.step(dt);
    const base = { y: c.y, th: c.th, ph: c.ph };
    if (mode === 'roll') c.dph = 0.4; else if (mode === 'pitch') c.dth = 0.3; else c.vy = 0.3;
    const xs = [];
    for (let t = 0; t < 3; t += dt) { c.step(dt); xs.push(mode === 'roll' ? c.ph - base.ph : mode === 'pitch' ? c.th - base.th : c.y - base.y); }
    return zetaFrom(xs);
  };
  const r = sim('roll'), p = sim('pitch'), h = sim('heave');
  console.log(`${id} ${su.padEnd(11)} 設定 縮み${S.dampCF}%/伸び${S.dampEF}%  ` +
    `上下 解析${heave(Ch(S.cCF, S.cCR))}〜${heave(Ch(S.cEF, S.cER))} sim ${h.zeta}(${h.f})  ` +
    `ピッチ 解析${pitch(Cp(S.cCF, S.cCR))}〜${pitch(Cp(S.cEF, S.cER))} sim ${p.zeta}(${p.f})  ` +
    `ロール 解析${roll(CrC)}〜${roll(CrE)} sim ${r.zeta}(${r.f})  ロール剛性のスタビ比 ${(KrA / (KrS + KrA) * 100).toFixed(0)}%  Ir ${car.Ir.toFixed(0)}`);
}
