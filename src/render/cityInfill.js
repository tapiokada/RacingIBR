// 道に面した空き地を、地区に合った小さな家・店・町工場で埋める（南横浜・尼崎）。外形のデータが無い所だけ。建物を描く前に呼び、一覧に足す
// 走りには影響しない（当たり判定は道の縁だけ）。駐車場・畑・庭木の分の空きは残す（cityDetail.js の lots・fill）
import { hash } from './cityGeo.js';

// [種類, 出る割合, 道沿いの幅 m（最小・幅）, 奥行き, 高さ（最小・幅）, 道の縁からの下がり]
const PLAN = {
  residential: [['house', 0.6, 7.5, 3, 8, 5.6, 0.7, 1.8], ['apart', 0.12, 13, 5, 8.5, 6.2, 3, 2.2]], hill: [['house', 0.55, 8.5, 3, 9, 5.8, 0.6, 2.4]],
  shopping: [['shophouse', 0.6, 5.6, 2.4, 9, 6.6, 3.4, 0.5], ['tile', 0.16, 7, 3, 10, 9.5, 4, 0.5]], china: [['tile', 0.7, 6.5, 3, 10, 9.4, 5, 0.5]], station: [['tile', 0.36, 7.5, 4, 10, 9.6, 8, 0.6], ['shophouse', 0.24, 6, 2.5, 9, 6.6, 3, 0.6]],
  factory: [['factory', 0.34, 14, 8, 12, 6, 2, 2.4], ['house', 0.16, 7.5, 3, 8, 5.6, 0.7, 1.8], ['shed', 0.12, 6, 3, 6, 3.2, 1, 2.2]], historic: [['tile', 0.4, 9, 5, 11, 10, 7, 0.6]], office: [['office', 0.26, 14, 6, 12, 13, 12, 1]], port: [['ware', 0.2, 22, 10, 14, 7.5, 2, 3]],
};
export function infill(K, list, quiet = () => false) {
  K.tick('infill'); let n = 0; const N = K.net, BLOCK = 1 | 2 | 4 | 8 | 32 | 64;
  for (const L of N.links) {
    const plan = PLAN[L.style]; if (!plan || L.inner || L.anyUp || L.len < 18) continue;
    for (const sd of [-1, 1]) for (let s = 5; s < L.len - 9;) {
      const p = N.at(L, s), k = hash(p.x * 0.71 + sd, p.z * 0.37); let q = hash(p.z * 0.53, p.x * 0.29 + sd), pl = null; for (const c of plan) { if (q < c[1]) { pl = c; break; } q -= c[1]; } if (!pl) { s += 9; continue; }
      const [kind, , w0, w1, D, h0, h1, off] = pl, W = w0 + w1 * k, m = N.at(L, s + W / 2), wk = m.bits & (sd < 0 ? 1 : 2) ? Math.max(1.2, Math.min(5, m.wk)) : 0, o = m.hw + 0.6 + Math.max(wk, 1.6) + off, X = m.nx * sd, Z = m.nz * sd, tx = m.nz, tz = -m.nx, f = (a, d) => [m.x + tx * a + X * (o + d), m.z + tz * a + Z * (o + d)];
      if (s + W > L.len - 4) break; K.corridor.levelY = K.gnd(m.x, m.z); let ok = !quiet(m.x, m.z), y0 = 1e9, y1 = -1e9; for (let a = -W / 2; ok && a <= W / 2 + 0.01; a += W / Math.ceil(W / 1.9)) for (let d = 0; d <= D + 0.01; d += D / Math.ceil(D / 1.9)) { const [x, z] = f(a, d); if (K.look(x, z) & BLOCK || K.corridor.query(x, z).d < 1 || (K.wet && K.wet(x, z))) { ok = false; break; } }
      if (ok) for (const [a, d] of [[-W / 2, 0], [W / 2, 0], [W / 2, D], [-W / 2, D]]) { const y = K.gnd(...f(a, d)); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      if (!ok || y1 - y0 > 1.6) { s += 3; continue; }
      const e = 0.3, pts = [f(-W / 2 + e, 0), f(W / 2 - e, 0), f(W / 2 - e, D), f(-W / 2 + e, D)], c = f(0, D / 2); list.push({ t: 0, h: h0 + h1 * hash(p.x, p.z), base: (y0 + y1) / 2, pts, cx: c[0], cz: c[1], style: L.style, kind, noOcc: true }); K.rasterPoly(pts, 1); n++; s += W + 0.6 + (kind === 'house' ? 1.2 : 0.2);
    }
  }
  K.infillN = n; return n;
}
