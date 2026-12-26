// 付録を小さく書き直す：店と面を、差分の数（1〜3 バイト）にして、読み込んだ時に元の形（poi: [{x,z,c,b}]・areas: [{k,n,p,holes…}]）へ戻す。中身は同じ（0.1m）。usage: node tools/real/pack_small.mjs <付録.js>
import fs from 'fs';
const f = process.argv[2], t = fs.readFileSync(f, 'utf8'), i = t.indexOf('export default'), D = JSON.parse(t.slice(i + 14).trim().replace(/;$/, '')), r = (v) => Math.round(v * 10);
const enc = (A) => { const o = []; for (const v of A) { let u = v < 0 ? -2 * v - 1 : 2 * v; while (u > 127) { o.push((u & 127) | 128); u = Math.floor(u / 128); } o.push(u); } return Buffer.from(o).toString('base64'); };
const cats = [...new Set(D.poi.map((p) => p.c))], P = [...D.poi].sort((a, b) => a.b - b.b || a.x - b.x), a = []; let q = [0, 0, 0]; for (const p of P) { const v = [r(p.x), r(p.z), p.b]; a.push(cats.indexOf(p.c), v[0] - q[0], v[1] - q[1], v[2] - q[2]); q = v; }
const n = []; let x = 0, z = 0; const ring = (R) => { n.push(R.length / 2); for (let k = 0; k < R.length; k += 2) { const u = r(R[k]), w = r(R[k + 1]); n.push(u - x, w - z); x = u; z = w; } };
const meta = D.areas.map((e) => { ring(e.p); (e.holes || []).forEach(ring); const { p, holes, ...m } = e; return holes ? { ...m, holes: holes.length } : m; }), kinds = [...new Set(meta.map((m) => m.k))], M = meta.map((m) => (Object.keys(m).length === 1 ? kinds.indexOf(m.k) : m));
D.poi = { cats, data: enc(a) }; D.areas = { kinds, m: M, data: enc(n) };
const code = `const D = ${JSON.stringify(D)};
// 店と面を元の形へ戻す（tools/real/pack_small.mjs）
const ints = (s) => { const b = atob(s), o = []; for (let i = 0; i < b.length; ) { let v = 0, m = 1, c; do { c = b.charCodeAt(i++); v += (c & 127) * m; m *= 128; } while (c & 128); o.push(v % 2 ? -(v + 1) / 2 : v / 2); } return o; };
{ const { cats, data } = D.poi, I = ints(data), P = []; let x = 0, z = 0, b = 0; for (let i = 0; i < I.length; i += 4) P.push({ x: (x += I[i + 1]) / 10, z: (z += I[i + 2]) / 10, c: cats[I[i]], b: (b += I[i + 3]) }); D.poi = P; }
{ const { kinds, m, data } = D.areas, I = ints(data); let i = 0, x = 0, z = 0; const ring = () => { const p = []; for (let n = I[i++]; n--; ) p.push((x += I[i++]) / 10, (z += I[i++]) / 10); return p; }; D.areas = m.map((e) => { const a = typeof e === 'number' ? { k: kinds[e] } : { ...e }; a.p = ring(); if (a.holes) a.holes = Array.from({ length: a.holes }, ring); return a; }); }
export default D;
`; fs.writeFileSync(f, t.slice(0, i) + code); console.log('付録', (fs.statSync(f).size / 1024).toFixed(0), 'KB');
