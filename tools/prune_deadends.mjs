// 街（南横浜・尼崎）の道路データから、不要な行き止まりの道を消して容量を減らす（生成済みの src/data/*.js を書き換える）
// - 道路（roads の1本＝交差点から交差点までの区間）の端が、ほかの道路・交差点・連絡路のどれにもつながっていなければ「行き止まり」
// - 行き止まりの道を消すと、その先が新しい行き止まりになることがあるので、なくなるまでくり返す（枝ごと消える）
// - 残す道：コース（TIME ATTACK・公道バトル）の上の道、出発地点・名所・首都高の出入口の近くの道
// - 消した道の上にあった中央分離帯・交差点の円も消す
// usage: node tools/prune_deadends.mjs <yokohama|amagasaki> [--write] [--png 出力.png]
import fs from 'fs';
import zlib from 'zlib';

const [area, ...args] = process.argv.slice(2);
const WRITE = args.includes('--write');
const PNG = args.includes('--png') ? args[args.indexOf('--png') + 1] : null;
const file = `src/data/${area === 'yokohama' ? 'yokohama' : 'amagasaki'}.js`;
const src = fs.readFileSync(file, 'utf8');
const head = src.slice(0, src.indexOf('export default '));
const D = JSON.parse(src.slice(src.indexOf('export default ') + 15).replace(/;\s*$/, ''));

// 残す場所（出発地点・名所・首都高の出入口）：[x, z, 半径]
const places = (path, re) => [...fs.readFileSync(path, 'utf8').matchAll(re)].map((m) => [+m[1], +m[2]]);
const PROTECT = area === 'yokohama'
  ? [...places('src/render/yokohama.js', /x: (-?[\d.]+), z: (-?[\d.]+) \}/g).map(([x, z]) => [x, z, 30]), [-8380, 25725, 80]] // 新山下の出入口（首都高の連絡路の地上側）
  : [...places('src/render/amagasaki.js', /x: (-?[\d.]+), z: (-?[\d.]+)/g), ...places('src/modes/amafree.js', /x: (-?[\d.]+), z: (-?[\d.]+) \}/g)].map(([x, z]) => [x, z, 30]);

const R = D.roads;
// 空間の格子（12m）で、道路の点を引く
const G = 12, grid = new Map();
const key = (x, z) => Math.floor(x / G) * 100003 + Math.floor(z / G);
R.forEach((r, k) => r.p.forEach((q, i) => { const kk = key(q[0], q[1]); (grid.get(kk) || grid.set(kk, []).get(kk)).push([k, i]); }));
const near = (x, z, rad, fn) => { for (let gx = Math.floor((x - rad) / G); gx <= Math.floor((x + rad) / G); gx++) for (let gz = Math.floor((z - rad) / G); gz <= Math.floor((z + rad) / G); gz++) for (const e of grid.get(gx * 100003 + gz) || []) fn(e); };

// コースの上の道は残す
const keep = new Set();
for (const P of Object.values(D.courses || {})) for (let i = 0; i < P.length; i += 3) near(P[i][0], P[i][1], 8, ([k, j]) => { const q = R[k].p[j]; if (Math.hypot(q[0] - P[i][0], q[1] - P[i][1]) < Math.max(4, P[i][2])) keep.add(k); });
for (const [x, z, rad] of PROTECT) near(x, z, rad, ([k, j]) => { const q = R[k].p[j]; if (Math.hypot(q[0] - x, q[1] - z) < rad) keep.add(k); });

// 端がほかの（残っている）道路につながっているか：ほかの道路の点が、どちらかの半幅＋2m 以内（路面の高さの差 2.5m 以内）
const alive = new Set(R.map((_, k) => k));
const JN = D.junctions || [];
const connected = (k, e) => {
  const q = e ? R[k].p.at(-1) : R[k].p[0];
  let ok = false;
  near(q[0], q[1], 30, ([k2, j]) => {
    if (ok || k2 === k || !alive.has(k2)) return;
    const o = R[k2].p[j], d = Math.hypot(o[0] - q[0], o[1] - q[1]);
    if (Math.abs(o[4] - q[4]) > 2.5) return; // 高さの違う面（橋の上と下の道）はつながっていない
    if (d < Math.max(q[2], o[2]) + 2) ok = true;
  });
  return ok;
};
let removed = 0, pass = 0;
for (;;) {
  const dead = [...alive].filter((k) => !keep.has(k) && (!connected(k, 0) || !connected(k, 1)));
  if (!dead.length) break;
  for (const k of dead) alive.delete(k);
  removed += dead.length; pass++;
}
// 街の道路網（コース・残す場所の道からたどれる道）から離れた島（行けない道のまとまり）も消す
// 2本の道路がつながっている：どちらかの端が、もう一方の道路の点から半幅＋2m 以内（路面の高さの差 2.5m 以内）
const nbr = new Map([...alive].map((k) => [k, new Set()]));
for (const k of alive) for (const e of [0, 1]) {
  const q = e ? R[k].p.at(-1) : R[k].p[0];
  near(q[0], q[1], 30, ([k2, j]) => { if (k2 === k || !alive.has(k2)) return; const o = R[k2].p[j]; if (Math.abs(o[4] - q[4]) <= 2.5 && Math.hypot(o[0] - q[0], o[1] - q[1]) < Math.max(q[2], o[2]) + 2) { nbr.get(k).add(k2); nbr.get(k2).add(k); } });
}
const reach = new Set([...keep].filter((k) => alive.has(k))), queue = [...reach];
while (queue.length) for (const k2 of nbr.get(queue.pop())) if (!reach.has(k2)) { reach.add(k2); queue.push(k2); }
const islands = [...alive].filter((k) => !reach.has(k));
for (const k of islands) alive.delete(k);
console.log(`行き止まり ${removed}本（${pass}回）・離れた島 ${islands.length}本`);
removed += islands.length;
const out = R.filter((_, k) => alive.has(k));
const pts0 = R.reduce((a, r) => a + r.p.length, 0), pts1 = out.reduce((a, r) => a + r.p.length, 0);
// 消した道の上の分離帯・交差点の円：残った道路から離れているものを消す
const grid2 = new Map();
out.forEach((r) => r.p.forEach((q) => { const kk = key(q[0], q[1]); (grid2.get(kk) || grid2.set(kk, []).get(kk)).push(q); }));
const onRoad = (x, z, pad) => { for (let gx = Math.floor((x - 30) / G); gx <= Math.floor((x + 30) / G); gx++) for (let gz = Math.floor((z - 30) / G); gz <= Math.floor((z + 30) / G); gz++) for (const q of grid2.get(gx * 100003 + gz) || []) if (Math.hypot(q[0] - x, q[1] - z) < q[2] + pad) return true; return false; };
const J1 = JN.filter(([x, z]) => onRoad(x, z, 3));
const M1 = (D.medians || []).filter((P) => P.some((q) => onRoad(q[0], q[1], 1)));
const before = JSON.stringify(D).length;
console.log(`${area}: 道路 ${R.length} → ${out.length}（${removed}本を消去、${pass}回）点 ${pts0} → ${pts1}、交差点 ${JN.length} → ${J1.length}、分離帯 ${(D.medians || []).length} → ${M1.length}`);
D.roads = out; D.junctions = J1; if (D.medians) D.medians = M1;
const after = JSON.stringify(D).length;
console.log(`容量 ${(before / 1024).toFixed(0)}KB → ${(after / 1024).toFixed(0)}KB（${((before - after) / 1024).toFixed(0)}KB 減）`);
if (WRITE) { fs.writeFileSync(file, head + 'export default ' + JSON.stringify(D) + ';\n'); console.log('wrote', file); }

// 確認用の図：残す道（灰）・消す道（赤）・コース（青）
if (PNG) {
  const all = R.flatMap((r) => r.p);
  const x0 = Math.min(...all.map((q) => q[0])), x1 = Math.max(...all.map((q) => q[0])), z0 = Math.min(...all.map((q) => q[1])), z1 = Math.max(...all.map((q) => q[1]));
  const W = 1400, s = W / (x1 - x0), H = Math.ceil((z1 - z0) * s), img = Buffer.alloc(W * H * 3, 255);
  const dot = (x, z, c, r = 1) => { const px = Math.round((x - x0) * s), pz = Math.round((z - z0) * s); for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const u = px + a, v = pz + b; if (u >= 0 && v >= 0 && u < W && v < H) img.set(c, (v * W + u) * 3); } };
  const line = (P, c, r) => { for (let i = 0; i < P.length - 1; i++) { const n = Math.ceil(Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) * s) + 1; for (let t = 0; t <= n; t++) dot(P[i][0] + (P[i + 1][0] - P[i][0]) * t / n, P[i][1] + (P[i + 1][1] - P[i][1]) * t / n, c, r); } };
  R.forEach((r, k) => line(r.p, !alive.has(k) ? [230, 30, 30] : r.link ? [0, 160, 0] : [150, 150, 150], alive.has(k) ? 0 : 1));
  for (const P of Object.values(D.courses || {})) line(P.filter((_, i) => i % 3 === 0), [40, 90, 230], 0);
  for (const [x, z, rad] of PROTECT) dot(x, z, [0, 170, 0], 3);
  const raw = Buffer.alloc((W * 3 + 1) * H); for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; img.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3); }
  const crc = (b) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
  fs.writeFileSync(PNG, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  console.log('png', PNG);
}
