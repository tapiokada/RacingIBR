// 道に合わせて斜めに切れた小さな家の屋根：切妻・寄棟は外接の四角に掛かるので、切った分だけ車道へ張り出す。四角から外れた物だけ陸屋根にする
// usage: node tools/real/yoko_roof.mjs <切る前の yokohama.js> <切った後の yokohama.js> <付録 yokohama_real.js（書き直す）>
import fs from 'node:fs';
const rd = (f) => { const t = fs.readFileSync(f, 'utf8'), i = t.indexOf('export default') + 15; return [t.slice(0, i), JSON.parse(t.slice(i).trim().replace(/;$/, ''))]; }, [f0, f1, f2] = process.argv.slice(2);
const dec = (D) => { const b = Buffer.from(D.buildings.data, 'base64'), I = new Int32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), o = []; for (let i = 0; i < I.length;) { const n = I[i + 3], P = []; for (let k = 0; k < n; k++) P.push([I[i + 4 + 2 * k] / 10, I[i + 5 + 2 * k] / 10]); i += 4 + 2 * n; o.push(P); } return o; };
const area = (P) => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const box = (P) => Math.min(...P.map((p, i) => { const q = P[(i + 1) % P.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l], a = P.map((r) => r[0] * u[0] + r[1] * u[1]), b = P.map((r) => r[1] * u[0] - r[0] * u[1]); return (Math.max(...a) - Math.min(...a)) * (Math.max(...b) - Math.min(...b)); }));
const A = dec(rd(f0)[1]), B = dec(rd(f1)[1]), [h, R] = rd(f2), S = Buffer.from(R.shape, 'base64'), F = Buffer.from(R.flat, 'base64'); let n = 0;
A.forEach((P, i) => { const Q = B[i]; if (!Q?.length || !S[i] || area(P) - area(Q) < 0.8) return; if (area(Q) / box(Q) < Math.min(0.88, area(P) / box(P) - 0.03)) { S[i] = 0; F[i] = 1; n++; } });
R.shape = S.toString('base64'); R.flat = F.toString('base64'); fs.writeFileSync(f2, h + JSON.stringify(R) + ';\n'); console.log('斜めに切れて陸屋根にした家', n);
