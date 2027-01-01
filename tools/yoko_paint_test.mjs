// 南横浜の路面の標示：縁石のかけら・重なる横断歩道・重なる（すぐ並ぶ）停止線・交差点の中に残る中央線の切れ端が無いか、街全体で数える
// （向きがほぼ同じで 2.2m も離れずに並ぶ 2 本も、重なりに数える）
// usage: node tools/yoko_paint_test.mjs [list]
import { buildWorld } from './lib/citymesh.mjs';
import { kerbBits } from './lib/kerbbits.mjs';
const list = process.argv.includes('list'), { W } = await buildWorld('yokohama'), K = W.kit, N = K.net, M = K.marks, at = (x, z, s = '') => `(${x.toFixed(0)},${z.toFixed(0)})${s}`, ang = (a, b) => Math.abs(a.ux * b.ux + a.uz * b.uz);
const Z = M.filter((m) => m[0] === 'z').map(([, J, l]) => { const a = l.at(l.dz - 1.6), b = l.at(l.dz + 1.6), c = l.at(l.dz), hw = Math.min(a.hw, b.hw, c.hw), S = []; for (let w = -hw + 0.35; w <= hw - 0.6; w += 0.9) if (!(l.skip && [...l.skip].some((q) => Math.abs(q - w * 100) < 45))) S.push([c.x + c.nx * (w + 0.22), c.z + c.nz * (w + 0.22)]); return { l, c, S }; });
const S = M.filter((m) => m[0] === 's').map(([, J, l, a, b]) => { const p = l.at(l.stop + 0.2), q = (o) => [p.x + p.nx * o, p.z + p.nz * o]; return { l, a: q(a), b: q(b), c: q((a + b) / 2) }; });
const inZ = (z, x, y, m = 0) => { const dx = x - z.c.x, dz = y - z.c.z, u = dx * z.c.nx + dz * z.c.nz, v = -dx * z.c.nz + dz * z.c.nx; return Math.abs(v) < 1.6 + m && Math.abs(u) < z.c.hw - 0.3 && Z.length && z.S.some((s) => Math.hypot(s[0] - x, s[1] - y) < 1.75 + m); };
const out = { 重なる横断歩道: [], 重なる停止線: [], 横断歩道の上の停止線: [], 中央線の切れ端: [] };
for (let i = 0; i < Z.length; i++) for (let j = i + 1; j < Z.length; j++) { const a = Z[i], b = Z[j]; if (Math.hypot(a.c.x - b.c.x, a.c.z - b.c.z) > a.c.hw + b.c.hw + 4) continue; const m = Math.abs(a.c.nx * b.c.nx + a.c.nz * b.c.nz) > 0.9 ? 2.2 : 0; if (a.S.filter((s) => inZ(b, ...s, m)).length + b.S.filter((s) => inZ(a, ...s, m)).length > 1) out.重なる横断歩道.push(at(a.c.x, a.c.z)); }
const segd = (p, a, b) => { const x = b[0] - a[0], z = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * z) / (x * x + z * z || 1))); return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - z * t); }, mixp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
for (let i = 0; i < S.length; i++) { const a = S[i]; for (let j = i + 1; j < S.length; j++) { const b = S[j]; if (Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) > 30) continue; let d = 99; for (let t = 0; t <= 1; t += 0.05) d = Math.min(d, segd(mixp(a.a, a.b, t), b.a, b.b)); if (d < 0.4 || (d < 5 && a.l.ux * b.l.ux + a.l.uz * b.l.uz > 0.8 && segd(a.c, b.a, b.b) < 6 && (Math.abs((a.c[0] - b.c[0]) * a.l.uz - (a.c[1] - b.c[1]) * a.l.ux) < (Math.hypot(a.a[0] - a.b[0], a.a[1] - a.b[1]) + Math.hypot(b.a[0] - b.b[0], b.a[1] - b.b[1])) / 2 - 1))) out.重なる停止線.push(at(...a.c, ' L' + a.l.L.id + '/L' + b.l.L.id)); }
  for (const z of Z) if (Math.hypot(z.c.x - a.c[0], z.c.z - a.c[1]) < 30) { let n = 0; for (let t = 0; t <= 1; t += 0.05) if (inZ(z, ...mixp(a.a, a.b, t), -0.3)) n++; if (n > 2) out.横断歩道の上の停止線.push(at(...a.c)); } }
// 中央線：4m 未満で、どちらの端も次の中央線（1.2m 以内）へ続かない物。並んだ 2 本線は 1 か所と数える
const C = M.filter((m) => m[0] === 'c').map(([, L, s0, s1, o]) => { const e = (s) => { const p = N.at(L, s); return [p.x + p.nx * o, p.z + p.nz * o]; }; return { L, n: s1 - s0, o, e: [e(s0), e(s1)] }; }), seen = new Set();
for (const c of C) { if (c.n >= 4) continue; const on = C.some((d) => d !== c && (d.L !== c.L) && d.e.some((q) => c.e.some((r) => Math.hypot(q[0] - r[0], q[1] - r[1]) < 1.2))); if (!on && !(seen.has(c.L.id) && c.o > 0)) { seen.add(c.L.id); out.中央線の切れ端.push(at(...c.e[0], ` ${c.n.toFixed(1)}m L${c.L.id}`)); } }
out.縁石のかけら = kerbBits(K).map((s) => at(s.e[0][0], s.e[0][1], ` ${s.l.toFixed(2)}m`)); // 壁で切った後に残る物も数える
let bad = 0; for (const [k, A] of Object.entries(out)) { bad += A.length; console.log(A.length ? 'NG' : 'ok', k, A.length, list ? A.join(' ') : A.slice(0, 6).join(' ')); }
console.log('横断歩道', Z.length, '停止線', S.length); if (bad) process.exitCode = 1; else console.log('すべて OK');
