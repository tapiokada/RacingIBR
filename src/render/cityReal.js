// 実在のデータ（航空写真・基盤地図情報・OpenStreetMap・航空レーザ測量から作った src/data/*_real.js）で街を描くための部品。
//   地面の種類（2m 格子）・敷地（公園・駐車場・校庭・畑…）・木の位置・店の位置と業種・屋根の色と形
// 決まり：根拠（データか写真）のない物は置かない。壁と窓だけは推定
import * as THREE from 'three';
import { hash } from './cityGeo.js';
import OBJ from '../data/real_objects.js';

const EDGE = 0.6; // 縁石までのすき間（cityDetail.js と同じ）
const b64 = (s) => { if (!s) return new Uint8Array(0); const b = atob(s), o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; };
const CLS = ['asphalt', 'soil', 'grass', 'trees', 'gravel', 'water', 'roof', 'field', 'court', 'track', 'tiles', 'pool', 'pale']; // シェーダーの色の並び
// 夜の地面の色：アスファルト・土・芝・木の下・砂利・水・屋根の下・グラウンド・コート・陸上のトラック
const COL = [0x6e6d69, 0x9c8765, 0x726e44, 0x47532f, 0x8a857a, 0x16262a, 0x6e6d69, 0x957f5e, 0x5a8068, 0x9a4a42];
const SHAPE = ['flat', 'gable', 'hip', 'shed', 'inset'];

export const inPoly = (p, x, z) => { let c = false; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) { const az = p[i + 1], bz = p[j + 1]; if (az > z !== bz > z && x < p[i] + ((z - az) / (bz - az)) * (p[j] - p[i])) c = !c; } return c; };
const bbox = (p) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); } return [a, b, c, d]; };

// 屋根の色：昼の写真の色を、夜の街になじむ明るさ・鮮やかさにする
export const roofHex = (r, g, b) => { const m = (r + g + b) / 3, t = 30 + Math.min(225, m) * 0.8, f = (v) => Math.max(34, Math.min(225, Math.round(t + (v - m) * 0.9))); return (f(r) << 16) | (f(g) << 8) | f(b); };

export class RealCity {
  constructor(K, D) {
    this.K = K; this.D = D; K.real = this; const G = D.ground;
    const raw = b64(G.data), cls = (this.cls = new Uint8Array(G.w * G.h)), map = G.classes.map((c) => Math.max(0, CLS.indexOf(c))); if (G.enc === 'rle') for (let i = 0, o = 0; i < raw.length; ) { const v = raw[i++]; let n = v >> 4; if (!n) { let s = 0, c; do { c = raw[i++]; n |= (c & 127) << s; s += 7; } while (c & 128); } cls.fill(map[v & 15] || 0, o, o + n); o += n; } // 1 バイト＝種類（下位 4bit）と長さ（上位）
    else for (let i = 0, o = 0; i + 1 < raw.length; i += 2) { cls.fill(map[raw[i]] || 0, o, o + raw[i + 1]); o += raw[i + 1]; }
    this.roofs = b64(D.roofs); this.flat = b64(D.flat); this.lot = b64(D.lot); this.shape = b64(D.shape); this.dir = b64(D.dir); this.use = b64(D.use); const u16 = (v) => { const b = b64(v); return new Uint16Array(b.buffer, 0, b.length >> 1); }; this.eave = u16(D.eave); this.ridgeH = u16(D.ridge); this.group = u16(D.group); this.poiOf = new Map(); for (const p of D.poi || []) if (p.b >= 0) (this.poiOf.get(p.b) || this.poiOf.set(p.b, []).get(p.b)).push(p);
    for (const a of D.areas) a.bb = bbox(a.p); const O = OBJ[K.area]; this.O = O; this.areas = [...D.areas, ...O.lots.map((p) => ({ k: 'parking', p, bb: bbox(p) }))]; this.stats = {};
  }
  kindAt(x, z) { const G = this.D.ground, i = Math.floor((x - G.x0) / G.cell), j = Math.floor((z - G.z0) / G.cell); return i < 0 || j < 0 || i >= G.w || j >= G.h ? 0 : this.cls[j * G.w + i]; }
  // 敷地 k の中か（公園・駐車場・校庭など）
  inArea(x, z, ks) { for (const a of this.areas) if ((!ks || ks.includes(a.k)) && x >= a.bb[0] && x <= a.bb[2] && z >= a.bb[1] && z <= a.bb[3] && inPoly(a.p, x, z) && !a.holes?.some((h) => inPoly(h, x, z))) return a; return null; }
  // 多角形の中を地面の種類 k で塗る（写真で確かめた形。2m 格子なので境目はシェーダーでならす）
  paint(p, k, from) { const f = from ? CLS.indexOf(from) : -1; const G = this.D.ground, [a, b, c, d] = bbox(p), n = CLS.indexOf(k); for (let j = Math.max(0, Math.floor((b - G.z0) / G.cell)); j <= Math.min(G.h - 1, (d - G.z0) / G.cell); j++) for (let i = Math.max(0, Math.floor((a - G.x0) / G.cell)); i <= Math.min(G.w - 1, (c - G.x0) / G.cell); i++) if (inPoly(p, G.x0 + (i + 0.5) * G.cell, G.z0 + (j + 0.5) * G.cell) && (f < 0 || this.cls[j * G.w + i] === f)) this.cls[j * G.w + i] = n; }
  // 水面の外形（data/yokohama_coast.js）を地面の種類に写す。水の所の地面は描かない（下の水面が見える）
  water(W) { const G = this.D.ground, u = b64(W.run), run = new Uint16Array(u.buffer, 0, u.length >> 1), same = G.w === W.w && G.h === W.h && G.x0 === W.x0 && G.z0 === W.z0; if (!same) return; this.sea = true; let o = 0, v = W.start; for (const n of run) { if (v) this.cls.fill(5, o, o + n); else for (let i = o; i < o + n; i++) if (this.cls[i] === 5) this.cls[i] = 0; o += n; v ^= 1; } }
  // 南横浜だけ：道（橋・岸の上の道）の下をくぐる護岸。1m ごとに見て、道の下では上端を路面より 0.12m 下げ、笠石を切る。道にかからなければ false
  quayUnder(g, x0, z0, x1, z1, nx, nz, y0, y1, low) {
    const K = this.K, l = Math.hypot(x1 - x0, z1 - z0), m = Math.max(1, Math.ceil(l)); if (!K.onAny((x0 + x1) / 2, (z0 + z1) / 2, l / 2 + 2, null)) return false;
    const cut = (x, z, y) => { let h = y; const c = K.corridor; for (const i of c.grid.get((Math.floor(x / c.cell) * 73856093) ^ (Math.floor(z / c.cell) * 19349663)) || []) { const s = c.segs[i], dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2)) : 0; if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) > s.hw + 0.3) continue; const r = s.y != null ? K.surf(x, z, s.y) : K.gnd(x, z); if (r < y + 0.4 && r > y - 1.3) h = Math.min(h, r - 0.12); } return h; };
    const L = []; let any = false; for (let i = 0; i <= m; i++) { const f = i / m, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f, y = y0 + (y1 - y0) * f, h = Math.min(cut(x, z, y), cut(x - nx * 0.8, z - nz * 0.8, y), cut(x - nx * 1.6, z - nz * 1.6, y), cut(x + nx * 0.8, z + nz * 0.8, y)); // 水の側も見る：高さの違う道が並ぶ所で、低い方の路面から出ない
      if (h < y) any = true; L.push([x, z, y, h]); } if (!any) return false; const cap = ![[(x0 + x1) / 2, (z0 + z1) / 2], [x0, z0], [x1, z1]].some((p) => K.onAny(p[0], p[1], 0.8, null)); // 笠石を省く所は元の決まりのまま
    for (let i = 0; i < m; ) { const a = L[i], on = a[3] < a[2] || L[i + 1][3] < L[i + 1][2]; let j = i + 1; if (!on) while (j < m && L[j + 1][3] === L[j + 1][2]) j++; const b = L[j], ha = on ? Math.min(a[3], b[3]) : a[2], hb = on ? ha : b[2]; g.rgb(0x6c6a64); g.quad(a[0], low, a[1], b[0], low, b[1], b[0], hb, b[1], a[0], ha, a[1], nx, 0, nz); if (!on && cap) { g.rgb(0xa09e96); g.quad(a[0], ha, a[1], b[0], hb, b[1], b[0] - nx * 1.6, hb, b[1] - nz * 1.6, a[0] - nx * 1.6, ha, a[1] - nz * 1.6, 0, 1, 0); } i = j; }
    return true;
  }
  // 岸壁：岸の線に沿ったコンクリートの壁と、上の笠石
  quay(W, yOf, low) {
    const K = this.K, u = b64(W.shore), S = new Int16Array(u.buffer, 0, u.length >> 1), [ox, oz] = W.origin; let n = 0;
    for (let i = 0; i < S.length; ) { const m = S[i++]; for (let k = 0; k < m - 1; k++) { const ax = ox + S[i + 2 * k] / 10, az = oz + S[i + 2 * k + 1] / 10, bx = ox + S[i + 2 * k + 2] / 10, bz = oz + S[i + 2 * k + 3] / 10, l = Math.hypot(bx - ax, bz - az); if (l < 0.3) continue; let nx = -(bz - az) / l, nz = (bx - ax) / l; const t = Math.max(1, Math.ceil(l / 12)); { const mx = (ax + bx) / 2, mz = (az + bz) / 2; if (this.kindAt(mx + nx * 3.2, mz + nz * 3.2) !== 5) { nx = -nx; nz = -nz; } } // n：水の側へ
      for (let q = 0; q < t; q++) { const f0 = q / t, f1 = (q + 1) / t, x0 = ax + (bx - ax) * f0, z0 = az + (bz - az) * f0, x1 = ax + (bx - ax) * f1, z1 = az + (bz - az) * f1, Y = (x, z) => Math.max(0.2, yOf(x - nx * 3, z - nz * 3)) - 0.1, y0 = Y(x0, z0), y1 = Y(x1, z1), g = K.C.at('big', x0, z0);
        if (K.surf && this.quayUnder(g, x0, z0, x1, z1, nx, nz, y0 + 0.2, y1 + 0.2, low)) { n++; continue; } g.rgb(0x6c6a64); g.quad(x0, low, z0, x1, low, z1, x1, y1 + 0.2, z1, x0, y0 + 0.2, z0, nx, 0, nz); n++;
        if (K.onAny((x0 + x1) / 2, (z0 + z1) / 2, 0.8, null) || K.onAny(x0, z0, 0.8, null) || K.onAny(x1, z1, 0.8, null)) continue; g.rgb(0xa09e96); g.quad(x0, y0 + 0.2, z0, x1, y1 + 0.2, z1, x1 - nx * 1.6, y1 + 0.2, z1 - nz * 1.6, x0 - nx * 1.6, y0 + 0.2, z0 - nz * 1.6, 0, 1, 0); } } i += 2 * m; }
    return n;
  }
  // 地面の材質（K.mat.ground）に、種類の格子を読ませる。格子の角ばりは、まわり 4 マスの重みで曲線にならす
  // 明るい舗装を土・砂利と読んだ所を舗装に戻す：公園・農地・空き地などの面と線路のまわりの外で、小さい塊か、道のすぐ近くの塊（写真で本当に茶色いのは 1〜2 割だけ）
  pave(rails) {
    const G = this.D.ground, { w, h, cell } = G, c = this.cls, keep = new Uint8Array(w * h), ix = (x) => Math.floor((x - G.x0) / cell), iz = (z) => Math.floor((z - G.z0) / cell);
    for (const a of this.areas) if (a.k !== 'parking' && a.k !== 'rooftop_parking' && a.k !== 'pool' && a.k !== 'water') { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < a.p.length; i += 2) { x0 = Math.min(x0, a.p[i]); x1 = Math.max(x1, a.p[i]); z0 = Math.min(z0, a.p[i + 1]); z1 = Math.max(z1, a.p[i + 1]); } for (let j = Math.max(0, iz(z0)); j <= Math.min(h - 1, iz(z1)); j++) for (let i = Math.max(0, ix(x0)); i <= Math.min(w - 1, ix(x1)); i++) if (!keep[j * w + i] && inPoly(a.p, G.x0 + (i + 0.5) * cell, G.z0 + (j + 0.5) * cell)) keep[j * w + i] = 1; }
    for (const r of rails || []) for (let q = 0; q < r.length - 1; q++) { const [ax, az] = r[q], [bx, bz] = r[q + 1], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2) || 1; for (let k = 0; k <= n; k++) { const i = ix(ax + ((bx - ax) * k) / n), j = iz(az + ((bz - az) * k) / n); for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) if (i + u >= 0 && i + u < w && j + v >= 0 && j + v < h) keep[(j + v) * w + i + u] = 1; } }
    const seen = new Uint8Array(w * h); let N = 0; for (let s = 0; s < c.length; s++) { const k = c[s]; if ((k !== 1 && k !== 4) || keep[s] || seen[s]) continue; const Q = [s]; seen[s] = 1; for (let q = 0; q < Q.length; q++) { const o = Q[q], i = o % w; for (const t of [i ? o - 1 : -1, i < w - 1 ? o + 1 : -1, o - w, o + w]) if (t >= 0 && t < c.length && c[t] === k && !keep[t] && !seen[t]) { seen[t] = 1; Q.push(t); } }
      let go = Q.length < (k === 4 ? 100 : 30); if (!go) { let n = 0, m = 0; for (let q = 0; q < Q.length; q += 7) { m++; if (this.K.corridor.query(G.x0 + ((Q[q] % w) + 0.5) * cell, G.z0 + (Math.floor(Q[q] / w) + 0.5) * cell).d < 9) n++; } go = n > m * 0.5; } if (go) { for (const o of Q) c[o] = 0; N += Q.length; } }
    this.stats.paved = N * cell * cell;
  }
  // 南横浜だけ：道に沿った芝の帯の外側の縁をならす。写真から読んだ 2m 格子の幅は木の影などで 5〜10m ごとに出入りするので、道に沿って前後 16m のまん中の値にそろえる（動かすのは 4m まで。16m より広い芝・公園の区画は触らない）
  roadsideGrass(links, edge) {
    const G = this.D.ground, { w, h, cell } = G, c = this.cls, id = (x, z) => { const i = Math.floor((x - G.x0) / cell), j = Math.floor((z - G.z0) / cell); return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i; }, gr = (k) => k === 2 || k === 3, MAX = 16; let N = 0;
    for (const L of links) if (!L.anyUp && L.len > 24) for (const sd of [-1, 1]) {
      const T = []; let i = 0; for (let s = 1; s < L.len; s += 2) {
        while (i < L.n - 2 && L.s[i + 1] < s) i++; const t = Math.min(1, (s - L.s[i]) / (L.s[i + 1] - L.s[i] || 1)), p = L.P[i], q = L.P[i + 1], X = L.nx[i] * sd, Z = L.nz[i] * sd, d0 = p[2] + (q[2] - p[2]) * t + edge + (p[5] & (sd < 0 ? 1 : 2) ? Math.max(1.2, Math.min(5, p[3])) : 0) + 0.5, x = p[0] + (q[0] - p[0]) * t + X * d0, z = p[1] + (q[1] - p[1]) * t + Z * d0;
        let a = -1, b = -1, out = 0; for (let d = 0; d <= MAX; d++) { const o = id(x + X * d, z + Z * d), k = o < 0 ? 6 : c[o]; if (gr(k)) { if (a < 0) { if (d > 3) break; a = d; } } else if (a >= 0) { b = d; out = k; break; } } T.push([x, z, X, Z, a < 0 ? 0 : b < 0 || out === 6 ? null : b, out === 5 || out === 6 ? 0 : out]);
      }
      for (let a = 0; a < T.length; a++) { if (!T[a][4]) continue; let b = a; while (b + 1 < T.length && T[b + 1][4]) b++; const n = b - a + 1; // 芝の続いている区間ごと（芝の無い所に足さない・短い芝を消さない）
        if (n > 5) { const W = [], M = []; for (let k = a; k <= b; k++) W.push(T[k][4]); for (let k = 0; k < n; k++) { const A = W.slice(Math.max(0, k - 8), k + 9).sort((u, v) => u - v); M.push(A[A.length >> 1]); }
          for (let k = 0; k < n; k++) { let s = 0, m = 0; for (let v = Math.max(0, k - 4); v <= Math.min(n - 1, k + 4); v++) { s += M[v]; m++; } const q = T[a + k], t = s / m; if (Math.abs(t - q[4]) > 4 || Math.abs(t - q[4]) < 0.7) continue;
            for (let e = -1; e <= 1; e++) for (let d = Math.min(t, q[4]); d < Math.max(t, q[4]); d++) { const o = id(q[0] + q[2] * d - q[3] * e, q[1] + q[3] * d + q[2] * e); if (o < 0 || c[o] >= 5) continue; if (t > q[4] !== gr(c[o])) { c[o] = t > q[4] ? 2 : q[5]; N++; } } } }
        a = b; }
    }
    this.stats.grassMoved = N * cell * cell;
  }
  // 樹冠の下の草は、木の下の色に
  shade() { if (!this.D.trees.pos) return; const G = this.D.ground; for (const [x, z, r] of this.treeList()) { const q = r + 1.2; for (let j = Math.floor((z - q - G.z0) / G.cell); j <= (z + q - G.z0) / G.cell; j++) for (let i = Math.floor((x - q - G.x0) / G.cell); i <= (x + q - G.x0) / G.cell; i++) if (i >= 0 && j >= 0 && i < G.w && j < G.h && this.cls[j * G.w + i] === 2 && Math.hypot(G.x0 + (i + 0.5) * G.cell - x, G.z0 + (j + 0.5) * G.cell - z) < q) this.cls[j * G.w + i] = 3; } }
  // 公園の細かい塗り分け（0.5m 相当）：区画の形（data/yoko_parks.js）を 1 枚の絵に描き、2m 格子の上に重ねる。芝の縁には細い縁石の線
  parkMap(D) {
    const c = document.createElement('canvas'), k = 2, at = [[0, 880], [1000, 0], [0, 0]]; c.width = 1600; c.height = 1408; const g = c.getContext('2d'), hx = (h, f) => { const v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)), m = (v[0] + v[1] + v[2]) / 3; return `rgb(${v.map((q) => Math.min(235, Math.round((m + (q - m) * 2.2) * f))).join()})`; }; // 夜の明かりでも色味が分かるよう、写真の色味を少し強める
   
    D.parks.forEach(({ r, p }, i) => { g.save(); g.beginPath(); g.rect(...at[i], r[2] * k, r[3] * k); g.clip(); g.translate(...at[i]); g.scale(k / 10, k / 10); for (const [green, col, ...R] of p) { g.beginPath(); for (const q of R) { for (let j = 0; j < q.length; j += 2) g[j ? 'lineTo' : 'moveTo'](q[j], q[j + 1]); g.closePath(); } g.fillStyle = green ? '#5f7446' : hx(col, 0.84); g.fill('evenodd'); if (green) { g.strokeStyle = '#9a968c'; g.lineWidth = 4; g.stroke(); } } g.restore(); });
    const Q = D.rose, bit = (s) => { const b = b64(s); return (i) => (b[i >> 3] >> (7 - (i & 7))) & 1; }, bed = bit(Q.d), ins = bit(Q.m), i = D.parks.findIndex(({ r }) => Q.x >= r[0] && Q.x < r[0] + r[2] && Q.z >= r[1] && Q.z < r[1] + r[3]), [ox, oz] = [at[i][0] + (Q.x - D.parks[i].r[0]) * k, at[i][1] + (Q.z - D.parks[i].r[1]) * k];
    for (let y = 0; y < Q.h; y++) for (let x = 0; x < Q.w; x++) if (ins(y * Q.w + x)) { g.fillStyle = bed(y * Q.w + x) ? '#4a6236' : '#8c7c6e'; g.fillRect(ox + x, oz + y, 1, 1); }
    const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return { t, glsl: `vec4 pk = vec4(0.0); ${D.parks.map(({ r }, j) => `if (vGw.x > ${r[0]}.0 && vGw.x < ${r[0] + r[2]}.0 && vGw.y > ${r[1]}.0 && vGw.y < ${r[1] + r[3]}.0) pk = texture2D(uPk, ((vGw - vec2(${r[0]}.0, ${r[1]}.0)) * ${k}.0 + vec2(${at[j].map((v) => v + '.0')})) / vec2(${c.width}.0, ${c.height}.0));`).join(' ')} if (gc == 10.0 || gc == 6.0 || gc == 11.0) pk.a = 0.0;` };
  }
  // 南横浜だけ：地面の境目をなめらかに切るための 2 つの場（格子ごとに 1 バイトずつ、間は線形に補う）。
  //   赤＝岸の線（data/yokohama_coast.js の shore）までの距離（128 が岸、大きいほど陸）／緑＝まわり 9×9 マスの芝の割合（半分の所が芝の縁）
  edgeField(W) {
    const G = this.D.ground, { w, h, cell, x0: X0, z0: Z0 } = G, c = this.cls, F = new Uint8Array(w * h * 2);
    const H = new Uint8Array(w * h), sum = new Uint8Array(w), V = new Uint16Array(F.buffer), has = new Uint8Array(h), gr = new Uint8Array(256); gr[2] = gr[3] = 1; // 横に 9 マス足してから、縦に 9 行足す（芝の無い行・マスは飛ばす）
    for (let j = 0; j < h; j++) { const o = j * w; let n = 0, any = 0; for (let i = 0; i < w; i++) { const t = c[o + i]; any |= gr[t]; if (t !== 5) V[o + i] = 255; } if (!any) continue; has[j] = 1; for (let i = 0; i < 4; i++) n += gr[c[o + i]]; for (let i = 0; i < w; i++) { if (i + 4 < w) n += gr[c[o + i + 4]]; if (i > 4) n -= gr[c[o + i - 5]]; H[o + i] = n; } }
    let rows = 0; for (let j = -4; j < h; j++) { const a = (j + 4) * w, b = (j - 5) * w, o = j * w; if (j + 4 < h && has[j + 4]) { rows++; for (let i = 0; i < w; i++) sum[i] += H[a + i]; } if (j >= 5 && has[j - 5]) { rows--; for (let i = 0; i < w; i++) sum[i] -= H[b + i]; } if (j < 0 || !rows) continue;
      for (let i = 0; i < w; i++) { const n = sum[i]; if (!n) continue; const k = o + i; let v = n * 3; if (n < 81) { const g = gr[c[k]] === 1; if (g === n < 41 && j > 3 && j < h - 4 && i > 3 && i < w - 4) { if ((gr[c[k + 4]] === 1) !== g && (gr[c[k - 4]] === 1) !== g || (gr[c[k + 4 * w]] === 1) !== g && (gr[c[k - 4 * w]] === 1) !== g) { let q = 0; for (let y = -w; y <= w; y += w) q += gr[c[k + y - 1]] + gr[c[k + y]] * 2 + gr[c[k + y + 1]]; q = q * 20.5; v = g ? Math.max(134, q) : Math.min(116, q); } } } F[2 * k + 1] = v; } } // 細い芝・細い小道は消さない
    const u = b64(W.shore), S = new Int16Array(u.buffer, 0, u.length >> 1), [ox, oz] = W.origin, D = new Float32Array(w * h).fill(6);
    for (let q = 0; q < S.length; ) { const m = S[q++]; for (let k = 0; k < m - 1; k++) { const ax = ox + S[q + 2 * k] / 10, az = oz + S[q + 2 * k + 1] / 10, bx = ox + S[q + 2 * k + 2] / 10, bz = oz + S[q + 2 * k + 3] / 10, dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz); if (l < 0.05) continue; let nx = -dz / l, nz = dx / l; if (this.kindAt((ax + bx) / 2 + nx * 3.2, (az + bz) / 2 + nz * 3.2) !== 5) { nx = -nx; nz = -nz; } // n：水の側へ
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - 6 - X0) / cell)), i1 = Math.min(w - 1, (Math.max(ax, bx) + 6 - X0) / cell), j1 = Math.min(h - 1, (Math.max(az, bz) + 6 - Z0) / cell);
      for (let j = Math.max(0, Math.floor((Math.min(az, bz) - 6 - Z0) / cell)); j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = X0 + (i + 0.5) * cell - ax, z = Z0 + (j + 0.5) * cell - az, t0 = (x * dx + z * dz) / (l * l), t = t0 < 0 ? 0 : t0 > 1 ? 1 : t0, ex = x - dx * t, ez = z - dz * t, d = Math.sqrt(ex * ex + ez * ez), o = j * w + i; if (d >= D[o]) continue; D[o] = d; const land = t0 === t ? x * nx + z * nz < 0 : c[o] !== 5; F[2 * o] = Math.round(128 + (land ? d : -d) * 20); } } q += 2 * m; }
    const t = new THREE.DataTexture(F, w, h, THREE.RGFormat); t.unpackAlignment = 1; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  }
  groundMaterial(parks, coast) {
    const PK = parks && this.parkMap(parks), EF = coast && this.edgeField(coast);
    const G = this.D.ground, t = new THREE.DataTexture(this.cls, G.w, G.h, THREE.RedFormat); t.unpackAlignment = 1; t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; const m = this.K.mat.ground; m.classMap = t; if (PK) m.parkMap = PK.t; if (EF) m.edgeMap = EF; // 材質にも持たせる（disposeWorld が捨てる）
    const col = (this.K.area === 'yokohama' ? [...COL.map((h, i) => (i === 2 ? 0x5f7446 : i === 3 ? 0x3e5230 : h)), 0xb08a74, 0x3a90a8, 0xa5928a] : COL).map((h) => { const c = new THREE.Color(h); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uCls = { value: t }; if (PK) sh.uniforms.uPk = { value: PK.t }; if (EF) sh.uniforms.uEf = { value: EF };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGw;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGw = position.xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform highp sampler2D uCls; varying vec2 vGw;${PK ? ' uniform sampler2D uPk;' : ''}${EF ? ' uniform sampler2D uEf;' : ''}
        float gC(vec2 i){ if (i.x < 0.0 || i.y < 0.0 || i.x >= ${G.w}.0 || i.y >= ${G.h}.0) return 0.0; return floor(texture2D(uCls, (i + 0.5) / vec2(${G.w}.0, ${G.h}.0)).r * 255.0 + 0.5); }
        vec3 gK(float c){ ${col.map((c, i) => `if (c < ${i}.5) return ${c};`).join(' ')} return ${col[0]}; }`)
        .replace('#include <map_fragment>', `
        vec3 tA = texture2D(map, vGw * 0.077).rgb, tB = texture2D(map, vGw.yx * 0.0131 + 0.37).rgb, tC = texture2D(map, vGw * 0.43 + 0.11).rgb;
        vec2 gp = (vGw - vec2(${G.x0.toFixed(1)}, ${G.z0.toFixed(1)})) / ${G.cell.toFixed(1)} - 0.5 + (tA.rg - 0.5) * 0.5; vec2 gi = floor(gp), gf = gp - gi;
        float c0 = gC(gi), c1 = gC(gi + vec2(1.0, 0.0)), c2 = gC(gi + vec2(0.0, 1.0)), c3 = gC(gi + vec2(1.0, 1.0));
        float w0 = (1.0 - gf.x) * (1.0 - gf.y), w1 = gf.x * (1.0 - gf.y), w2 = (1.0 - gf.x) * gf.y, w3 = gf.x * gf.y;
        if (c0 == 6.0) w0 *= 0.2; if (c1 == 6.0) w1 *= 0.2; if (c2 == 6.0) w2 *= 0.2; if (c3 == 6.0) w3 *= 0.2; // 建物の下は隣の種類をのばす
        float s0 = w0 + (c1 == c0 ? w1 : 0.0) + (c2 == c0 ? w2 : 0.0) + (c3 == c0 ? w3 : 0.0), s1 = w1 + (c0 == c1 ? w0 : 0.0) + (c2 == c1 ? w2 : 0.0) + (c3 == c1 ? w3 : 0.0), s2 = w2 + (c0 == c2 ? w0 : 0.0) + (c1 == c2 ? w1 : 0.0) + (c3 == c2 ? w3 : 0.0), s3 = w3 + (c0 == c3 ? w0 : 0.0) + (c1 == c3 ? w1 : 0.0) + (c2 == c3 ? w2 : 0.0);
        float gc = c0, gs = s0${EF ? ', gSh = 0.0' : ''}; if (s1 > gs) { gs = s1; gc = c1; } if (s2 > gs) { gs = s2; gc = c2; } if (s3 > gs) { gs = s3; gc = c3; }
        ${EF ? `vec2 ef = texture2D(uEf, (vGw - vec2(${G.x0.toFixed(1)}, ${G.z0.toFixed(1)})) / vec2(${(G.w * G.cell).toFixed(1)}, ${(G.h * G.cell).toFixed(1)})).rg; if (ef.r < 0.502) discard;
        if (gc != 6.0 && gc < 9.5) { // 芝の縁：芝の割合が半分の線で切る。芝でない側は、いちばん近い芝でない種類
          bool gg = gc == 2.0 || gc == 3.0; if (ef.g > 0.49) { if (!gg) gc = 2.0; } else if (gg || gc == 5.0) { gc = 0.0; float gm = 0.0; if (c0 != 2.0 && c0 != 3.0 && c0 != 5.0 && c0 != 6.0 && w0 > gm) { gm = w0; gc = c0; } if (c1 != 2.0 && c1 != 3.0 && c1 != 5.0 && c1 != 6.0 && w1 > gm) { gm = w1; gc = c1; } if (c2 != 2.0 && c2 != 3.0 && c2 != 5.0 && c2 != 6.0 && w2 > gm) { gm = w2; gc = c2; } if (c3 != 2.0 && c3 != 3.0 && c3 != 5.0 && c3 != 6.0 && w3 > gm) gc = c3; } }` : this.sea ? 'if (gc == 5.0) discard;' : ''}
        ${PK ? PK.glsl + ' if (pk.a > 0.5) gc = pk.g > pk.r * 1.12 ? 2.0 : 0.0;' : ''}
        ${EF ? 'if (gc == 2.0 || gc == 3.0) { float g2 = (c0 == 2.0 ? w0 : 0.0) + (c1 == 2.0 ? w1 : 0.0) + (c2 == 2.0 ? w2 : 0.0) + (c3 == 2.0 ? w3 : 0.0), g3 = (c0 == 3.0 ? w0 : 0.0) + (c1 == 3.0 ? w1 : 0.0) + (c2 == 3.0 ? w2 : 0.0) + (c3 == 3.0 ? w3 : 0.0); if (g2 + g3 > 0.0) gSh = g3 / (g2 + g3); gc = 2.0; } // 木の下の暗い草は、にじませてつなぐ' : ''}
        float green = (gc > 1.5 && gc < 3.5) ? 1.0 : 0.0, soil = (gc == 1.0 || gc == 7.0 || gc == 4.0) ? 1.0 : 0.0;
        diffuseColor.rgb = ${PK ? '(pk.a > 0.5 ? pk.rgb : gK(gc))' : 'gK(gc)'} * ${EF ? 'mix(vec3(1.0), gK(3.0) / gK(2.0), pk.a > 0.5 ? 0.0 : gSh)' : '1.0'} * (0.62 + 0.76 * tB.g) * mix(0.78 + 0.44 * tA.g, 0.5 + 1.0 * tC.g, max(green, soil * 0.6));
        ${this.K.area === 'yokohama' ? `if (gc == 10.0) { vec2 q = vGw - vec2(-10047.0, 24139.4), a = vec2(dot(q, vec2(0.861, 0.509)), dot(q, vec2(-0.509, 0.861))) / 24.0, f = abs(fract(a + 0.5) - 0.5); float ln = 1.0 - smoothstep(0.045, 0.06, min(f.x, f.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.40, 0.37, 0.33) * (0.7 + 0.5 * tC.g), ln * 0.7); } // 赤れんがの広場：桃色の地に薄茶の格子
        if (gc == 11.0) diffuseColor.rgb = vec3(0.022, 0.15, 0.20) * (0.85 + 0.5 * tC.g);` : ''}
        if (green + soil > 0.5) { // 土・砂利・芝：踏み固めた所と湿った所の大きな濃淡、粒（近くだけ。遠くはちらつくので消す）
          float tD = texture2D(map, vGw * 1.9 + 0.23).g, tE = texture2D(map, vGw.yx * 0.031 + 0.61).g, fd = clamp(1.0 - length(fwidth(vGw)) * 9.0, 0.0, 1.0);
          diffuseColor.rgb *= mix(0.8, 1.26, smoothstep(0.24, 0.44, tE)) * mix(0.8, 1.15, smoothstep(0.25, 0.45, tB.g)) * (1.0 + (tD - 0.34) * 1.6 * fd);
        }`);
    };
    m.customProgramCacheKey = () => 'realGround' + this.K.area; m.needsUpdate = true;
  }
  // 公園の中を通るコース（道のデータの soil:1）。舗装せずに土と芝のまま、轍だけを付ける
  soilRoad(L) {
    const C = this.K.C, P = L.P, y = 0.03, at = (i, o) => [P[i][0] + L.nx[i] * o, P[i][1] + L.nz[i] * o];
    const band = (i, kind, a0, a1, h0, h1, k) => { const g = C.at(kind, P[i][0], P[i][1]), A = at(i, a0(i)), B = at(i, a1(i)), D = at(i + 1, a1(i + 1)), E = at(i + 1, a0(i + 1)); g.rgb(0xffffff, k); g.quad(A[0], h0, A[1], B[0], h1, B[1], D[0], h1, D[1], E[0], h0, E[1], 0, 1, 0); };
    for (let i = 0; i < L.n - 1; i++) { const w = (j) => P[j][2] + EDGE; band(i, 'terr', (j) => -w(j) - 1.2, (j) => -w(j), -0.13, y, 1); band(i, 'terr', (j) => w(j), (j) => w(j) + 1.2, y, -0.13, 1); // 縁はなだらかに地面へ
      const E = [-1, -0.68, -0.6, -0.4, -0.3, 0.3, 0.4, 0.6, 0.68, 1], K = [1, 0.93, 0.85, 0.93, 0.98, 0.93, 0.85, 0.93, 1]; for (let e = 0; e < 9; e++) band(i, 'terr', (j) => (e ? 1.6 * E[e] : -w(j)), (j) => (e < 8 ? 1.6 * E[e + 1] : w(j)), y, y, K[e]); }
  }
  // 建物の番号 i の見た目：屋根の色・形・棟の向き・軒から棟までの高さは実測。use は用途（地図にある物だけ）
  building(i) {
    const [r, g, b] = [this.roofs[i * 3], this.roofs[i * 3 + 1], this.roofs[i * 3 + 2]], sh = this.shape, one = sh.length && this.dir.length, s = !sh.length ? null : one ? sh[i] : sh[i * 3];
    return { roof: roofHex(r, g, b), lum: (r + g + b) / 3, flat: s != null ? s === 0 : !!this.flat[i], shape: s != null ? SHAPE[s] : null, ridge: s == null ? null : one ? (this.dir[i] * Math.PI) / 90 : (sh[i * 3 + 1] / 256) * Math.PI, rise: s == null ? 0 : one ? Math.max(0, this.ridgeH[i] - this.eave[i]) / 10 : sh[i * 3 + 2] / 10, lot: this.lot[i] || 0, use: this.use[i] || 0, group: this.group[i] ?? i, poi: this.poiOf.get(i) || null };
  }
  treeList() { const T = this.D.trees, u = b64(T.pos), un = this.K.area === 'yokohama', P = un ? new Uint16Array(u.buffer, 0, u.length >> 1) : new Int16Array(u.buffer, 0, u.length >> 1), r = b64(T.r), hb = b64(T.h), h = new Uint16Array(hb.buffer, 0, hb.length >> 1), k = b64(T.kind), o = []; for (let i = 0; i < T.count; i++) o.push([(T.ox + P[2 * i]) / 10, (T.oz + P[2 * i + 1]) / 10, r[i] / 10, h[i] / 10, k[i]]); return o; }
  // 実在の木（道にかかる枝は K.tree が小さくする）。4 つ目：0 広葉 1 針葉、または 10 以上なら実測の高さ dm
  trees(yOf) {
    const K = this.K, TD = this.D.trees; K.tick('trees');
    if (TD.pos) { // 本物のデータ：位置・樹冠の半径・高さ・種類（0 緑 1 桜 2 濃い緑 3 冬枯れ）
      const L = this.treeList(); let n = 0; for (const [x, z, r, h, k] of L) { if (this.noTree?.(x, z)) continue; if (K.look(x, z) & 67 || K.onAny(x, z, 0.8, null)) continue; const y = yOf(x, z), gk = this.ginkgo?.(x, z), put = () => { if (gk && h >= 4) return K.tree(x, z, Math.max(5, Math.min(16, h * 1.15)), y, 'ginkgoG'); if (h < 2.6 && k !== 1) K.bush(x, z, y); else K.tree(x, z, Math.max(3, Math.min(18, h * 1.3, Math.max(h * 0.85, r * 3.2))), y, k === 1 ? 'sakura' : k === 3 ? 'bare' : r < 1.7 ? 'grove' : 'leaf'); }; if (K.stream) K.later(x, z, put); else put(); K.mark(x, z, 8); n++; } this.stats.trees = n; return;
    }
    const b = b64(TD), I = new Int16Array(b.buffer, 0, b.length >> 1); let n = 0;
    for (let k = 0; k + 3 < I.length; k += 4) { const [ox, oz] = this.D.treeOrigin || [0, 0], x = ox + I[k] / 10, z = oz + I[k + 1] / 10, r = I[k + 2] / 10, q = I[k + 3], h = q >= 10 ? Math.min(16, q / 10) : Math.min(11, 2.6 + r * 1.9); if (K.look(x, z) & 67 || K.onAny(x, z, 0.8, null)) continue; if (h < 2) K.bush(x, z, yOf(x, z)); else K.tree(x, z, h, yOf(x, z), this.cherry?.some((p) => inPoly(p, x, z)) ? 'sakura' : 'leaf'); K.mark(x, z, 8); n++; }
    // 林：写真と測量で「木が茂っている」と分かる所（地面の種類 trees）は、木のデータのすき間も林でうめる
    const G = this.D.ground, near = (i, j) => { for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) if (this.cls[(j + b) * G.w + i + a] !== 3) return false; return true; };
    for (let j = 2; j < G.h - 2; j += 3) for (let i = 2; i < G.w - 2; i += 3) { const x = G.x0 + (i + 0.5 + hash(i, j) - 0.5) * G.cell, z = G.z0 + (j + 0.5 + hash(j, i) - 0.5) * G.cell; if (!near(i, j) || !K.free(x, z, 1.5, 75) || K.onAny(x, z, 1.5, null)) continue; K.tree(x, z, 5.5 + 3.5 * hash(x, z), yOf(x, z), this.cherry?.some((p) => inPoly(p, x, z)) ? 'sakura' : 'grove'); K.mark(x, z, 8); n++; }
    this.stats.trees = n;
  }
  // 地図の点（signal 信号・cross 横断歩道・bus バス停・vend 自販機・post ポスト）
  pts(k) { const M = this.pc || (this.pc = {}); if (M[k]) return M[k]; const DP = this.D.points; if (DP) return (M[k] = (DP[{ signal: 'signal', cross: 'crossing', bus: 'bus_stop', vend: 'vending', post: 'post_box' }[k]] || []).filter((p) => p[2] !== 'unmarked')); const b = b64(this.O.points[k]), I = new Int16Array(b.buffer, 0, b.length >> 1), out = []; for (let i = 0; i + 1 < I.length; i += 2) out.push([this.O.origin[0] + I[i] / 10, this.O.origin[1] + I[i + 1] / 10]); return (M[k] = out); }
  hasPt(k, x, z, d) { return this.pts(k).some((p) => Math.abs(p[0] - x) < d && Math.abs(p[1] - z) < d && Math.hypot(p[0] - x, p[1] - z) < d); }
  // バス停・自販機・郵便ポスト：地図の位置に。車の走れる所にかかる時は、道の外へ少しだけずらす（2.5m を超えるなら置かない）
  street(yOf, vending) {
    const K = this.K, c = K.corridor, N = (this.stats.points = {}); for (const k of ['bus', 'vend', 'post']) { N[k] = 0; for (const [x0, z0] of this.pts(k)) {
      let best = null; for (let r = 0; r <= 2.5 && !best; r += 0.5) for (let a = 0; a < 12; a++) { const x = x0 + Math.cos(a * 0.524) * r, z = z0 + Math.sin(a * 0.524) * r; c.levelY = yOf(x, z); if (K.look(x, z) & 5 || c.query(x, z).d < 0.7 || K.inFill(x, z)) continue; best = [x, z]; break; } if (!best) continue;
      const [x, z] = best, y = yOf(x, z), g = K.C.at('two', x, z); let nx = 0, nz = 1, bd = 1e9; for (let a = 0; a < 16; a++) { const X = Math.sin(a * 0.3927), Z = Math.cos(a * 0.3927); const d = c.query(x + X * 2, z + Z * 2).d; if (d < bd) { bd = d; nx = X; nz = Z; } } N[k]++; (K.putLog || (K.putLog = [])).push(['point', x, z]); const rot = Math.atan2(nx, nz);
      if (k === 'vend') vending(K, x, z, y, nx, nz, hash(x, z)); else if (k === 'post') { g.rgb(0xb8261c); g.box(x, y, z, 0.45, 1.25, 0.4, rot); g.rgb(0x2a2422); g.box(x + nx * 0.21, y + 0.95, z + nz * 0.21, 0.3, 0.05, 0.02, rot); }
      else { g.rgb(0x7a8084); g.cyl(x, y, z, 0.05, 0.05, 2.5, 6); g.cyl(x, y, z, 0.28, 0.24, 0.12, 8, true); g.rgb(0xd8d6cc); g.box(x, y + 1.0, z, 0.42, 0.75, 0.05, rot + Math.PI / 2); g.rgb(0x2f6f9c); g.box(x, y + 2.1, z, 0.5, 0.5, 0.06, rot + Math.PI / 2); } } }
  }
  // 水路・柵・生け垣・塀（地図の線）
  lines(y) {
    const K = this.K, C = K.C, D = this.D, N = (this.stats.lines = { stream: 0, fence: 0 }), walk = (p, st, f) => { for (let i = 0; i + 3 < p.length; i += 2) { const l = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]), n = Math.max(1, Math.round(l / st)); if (l < 0.3) continue; for (let k = 0; k < n; k++) { const at = (q) => [p[i] + ((p[i + 2] - p[i]) * q) / n, p[i + 1] + ((p[i + 3] - p[i + 1]) * q) / n]; f(...at(k), ...at(k + 1), (p[i + 3] - p[i + 1]) / l, -(p[i + 2] - p[i]) / l); } } };
    for (const S of D.streams || []) walk(S.p, 4, (x0, z0, x1, z1, nx, nz) => { const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, w = S.w / 2; if ([[x0, z0], [mx, mz], [x1, z1]].some(([x, z]) => K.onAny(x, z, w + 0.6, null) || K.look(x, z) & 1)) return; N.stream++; const g = C.at('big', mx, mz), q = (a, b, h, c) => { g.rgb(c); g.quad(x0 + nx * a, h, z0 + nz * a, x1 + nx * a, h, z1 + nz * a, x1 + nx * b, h, z1 + nz * b, x0 + nx * b, h, z0 + nz * b, 0, 1, 0); }; q(-w, w, y + 0.03, 0x141e20); for (const s of [-1, 1]) { q(s * w, s * (w + 0.25), y + 0.2, 0x8e8c84); g.rgb(0x7a7872); g.quad(x0 + nx * s * w, y, z0 + nz * s * w, x1 + nx * s * w, y, z1 + nz * s * w, x1 + nx * s * w, y + 0.2, z1 + nz * s * w, x0 + nx * s * w, y + 0.2, z0 + nz * s * w, -nx * s, 0, -nz * s); } }); // コンクリートの水路
    for (const [k, L] of Object.entries(D.lines || {})) for (const p of L) walk(p, 3, (x0, z0, x1, z1, nx, nz) => { const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; if ([[x0, z0], [mx, mz], [x1, z1]].some(([x, z]) => K.onAny(x, z, 0.7, null))) return; N.fence++; const rot = Math.atan2(x1 - x0, z1 - z0), l = Math.hypot(x1 - x0, z1 - z0); if (k === 'fence' || k === 'guard_rail') { const g = C.at('net', mx, mz), t = C.at('tree', mx, mz), h = 1.6; g.rgb(0x7a8a80); g.quad(x0, y, z0, x1, y, z1, x1, y + h, z1, x0, y + h, z0, nx, 0.1, nz, 0, 0, l * 0.55, h * 0.55); t.rgb(0x6c7a72); t.box(x0, y, z0, 0.07, h, 0.07); } else if (k === 'hedge') { const g = C.at('hedge', mx, mz); g.rgb(0x6a8a50); g.box(mx, y, mz, 0.8, 1.1, l, rot); } else { const g = C.at('big', mx, mz); g.rgb(0x8c8a82); g.box(mx, y, mz, 0.2, 1.3, l, rot); } });
  }
  objects(k) { const b = b64(this.O[k]); return new Int16Array(b.buffer, 0, b.length >> 1); }
  // 駐車場：白線だけ。車は写真に写っている所（data/real_objects.js）だけ
  parking(yOf) {
    const K = this.K; K.tick('parking'); let n = 0, cars = 0; K.realParking = true;
    for (const a of this.areas) if (a.k === 'parking') { n += this.stalls(a, yOf, (x, z) => K.look(x, z) & 3 || K.onAny(x, z, 0.4, null)); }
    const I = this.objects('cars'); for (let i = 0; i + 2 < I.length; i += 3) { const x = this.O.origin[0] + I[i] / 10, z = this.O.origin[1] + I[i + 1] / 10; if (K.look(x, z) & 75 || K.onAny(x, z, 2.4, null) || !this.inArea(x, z, ['parking'])) continue; K.car(x, z, I[i + 2] / 1000, yOf(x, z), hash(x, z)); cars++; }
    this.stats.stalls = n; this.stats.cars = cars;
  }
  // 敷地 a の中に、外形の長い辺に沿った枠（2.5×5m）を並べる。bad：線を引けない所
  stalls(a, yOf, bad) {
    const p = a.p, C = this.K.C; let bl = 0, ux = 1, uz = 0; for (let i = 0, n = p.length; i < n; i += 2) { const j = (i + 2) % n, dx = p[j] - p[i], dz = p[j + 1] - p[i + 1], l = Math.hypot(dx, dz); if (l > bl) { bl = l; ux = dx / l; uz = dz / l; } } if (bl < 6) return 0;
    let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (let i = 0; i < p.length; i += 2) { const s = p[i] * ux + p[i + 1] * uz, t = -p[i] * uz + p[i + 1] * ux; a0 = Math.min(a0, s); a1 = Math.max(a1, s); b0 = Math.min(b0, t); b1 = Math.max(b1, t); }
    const at = (s, t) => [s * ux - t * uz, s * uz + t * ux], W = b1 - b0, rows = []; if (W < 5.2) return 0; if (W < 9.5) rows.push(b0 + 0.4); else if (W < 15) rows.push(b0 + 0.4, ...(W > 14.4 ? [b1 - 5.4] : [])); else { rows.push(b0 + 0.4); let t = b0 + 11; while (t + 10 + 5.6 < b1) { rows.push(t, t + 5); t += 15.6; } rows.push(b1 - 5.4); }
    const seg = (s0, t0, s1, t1) => { const w = 0.06, A = at(s0, t0), B = at(s1, t1), l = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, nx = (-(B[1] - A[1]) / l) * w, nz = ((B[0] - A[0]) / l) * w, y = (q) => yOf(q[0], q[1]) + 0.03, g = C.at('paint', A[0], A[1]); g.rgb(0xc8c6bc); g.quad(A[0] - nx, y(A), A[1] - nz, B[0] - nx, y(B), B[1] - nz, B[0] + nx, y(B), B[1] + nz, A[0] + nx, y(A), A[1] + nz, 0, 1, 0); };
    let n = 0; for (const t of rows) { let run = null; for (let s = a0 + 0.5; s <= a1 - 0.4; s += 2.5) { const ok = [0.3, 2.5, 4.7].every((d) => { const q = at(s, t + d); return inPoly(p, q[0], q[1]) && !bad(q[0], q[1]); }); if (ok) { seg(s, t, s, t + 5); if (run != null) n++; run = s; } else run = null; } } return n;
  }
  // 道の上を通る物（駅前デッキ・歩道橋・庇。データの buildings.over）：床板・手すり・屋根。脚は車道を外して立てる
  deck(B, P, base, h, col) {
    const C = this.K.C, g = C.at('two', B.cx, B.cz), t = C.at('tree', B.cx, B.cz), n = P.length, roof = h > 3; let T = []; try { T = THREE.ShapeUtils.triangulateShape(P.map((p) => new THREE.Vector2(p[0], p[1])), []); } catch { T = []; }
    const slab = (y0, y1, c, k) => { g.rgb(c, k); for (const [y, u] of [[y1, 1], [y0, -1]]) for (const [a, b, c] of T) g.tri(P[a][0], y, P[a][1], P[b][0], y, P[b][1], P[c][0], y, P[c][1], 0, u, 0); g.rgb(c, k * 0.85); for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 0.05) g.quad(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1], (b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l); } };
    slab(base, base + Math.min(1, h - 0.2), 0xb4b2aa, 1); if (roof) slab(base + h - 0.3, base + h, col, 1); let acc = 5;
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue; const nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l, m = Math.max(1, Math.round(l / 5)); if (roof) { g.rgb(0xc6ccd0); g.quad(a[0], base + 1, a[1], b[0], base + 1, b[1], b[0], base + 2.1, b[1], a[0], base + 2.1, a[1], nx, 0, nz); }
      for (let k = 0; k < m; k++) { const f = (k + 0.5) / m, x = a[0] + (b[0] - a[0]) * f - nx * 0.4, z = a[1] + (b[1] - a[1]) * f - nz * 0.4; if (roof) { t.rgb(0x9aa0a2); t.box(x, base + 1, z, 0.16, h - 1.3, 0.16); } acc += l / m; if (acc >= 9 && !this.K.onAny(x, z, 1, null)) { acc = 0; t.rgb(0xa2a09a); t.cyl(x, 0, z, 0.38, 0.38, base, 10); } } }
  }
  // 壁のない屋根（無壁舎）：屋根板と柱
  canopy(B, P, base, h, col) {
    const C = this.K.C, g = C.at('two', B.cx, B.cz), t = C.at('tree', B.cx, B.cz); let T = []; try { T = THREE.ShapeUtils.triangulateShape(P.map((p) => new THREE.Vector2(p[0], p[1])), []); } catch { T = []; }
    g.rgb(col); for (const [d, y] of [[0.32, 1], [0, -1]]) for (const [a, b, c] of T) g.tri(P[a][0], base + h + d, P[a][1], P[b][0], base + h + d, P[b][1], P[c][0], base + h + d, P[c][1], 0, y, 0);
    g.rgb(col, 0.8); let acc = 0; for (let i = 0, n = P.length; i < n; i++) { const a = P[i], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue; g.quad(a[0], base + h, a[1], b[0], base + h, b[1], b[0], base + h + 0.32, b[1], a[0], base + h + 0.32, a[1], (b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l);
      const m = Math.max(1, Math.round(l / 6)); for (let k = 0; k < m; k++) { acc += l / m; if (l < 2 && acc < 3) continue; acc = 0; const f = (k + 0.04) / m, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l, x = a[0] + (b[0] - a[0]) * f + nx * 0.3, z = a[1] + (b[1] - a[1]) * f + nz * 0.3; if (this.K.onAny(x, z, 0.5, null)) continue; t.rgb(0x8c9294); t.box(x, base - 0.1, z, 0.18, h + 0.1, 0.18); } }
  }
}

// 業種（Overture・OpenStreetMap の種類）→ 店の絵の種類と、名前の見出し。該当がなければ看板を出さない
const TRADE = [
  [/convenience|^conv$/, /^conv$/], [/pharmacy|drug/, /^drug$/], [/bank|credit_union/, /^bank$/], [/beauty|barber|hair/, /^barber$/], [/bakery/, /^bakery$/], [/flower/, /^flower$/], [/laundry/, /^laundry$/], [/arcade/, /^game$/], [/public_bath|sento/, /^sento$/],
  [/^bar$|pub|izakaya/, /^izakaya$/], [/coffee|cafe|casual_eatery/, /^cafe$/], [/restaurant|food_service|fast_?food|diner|ramen|sushi|yakiniku|chinese|curry|pizza/, /^(rest|rest2|okonomi|izakaya)$/], [/fashion|apparel|cloth/, /^boutique$/], [/shoe/, /^shoes$/],
  [/dental/, /^office$/, /歯科/], [/estate/, /^office$/, /不動産/], [/tutoring|specialty_school|juku/, /^office$/, /塾|そろばん/], [/bicycle|bike|sporting_goods/, /^goods$/, /自転車/], [/electronics|phone/, /^goods$/, /電器/], [/book|toy|stationery/, /^goods$/, /文具|書店/], [/hardware|home/, /^goods$/, /金物|荒物/], [/^food$|^super$|sweets|food_and_beverage|grocery|supermarket|butcher|greengrocer/, /^(goods|sweets)$/, /酒|青果|鮮魚|精肉|米穀|和菓子|豆腐|漬物|乾物|コロッケ/],
];
// 南横浜：業種を細かく分ける。中華の屋号は中華料理の店だけ（中華街の中の食品・菓子・雑貨・服の店は、中華の物販の屋号）
const TRADE_Y = { chinese: /^(rest|steam)$/, pizza: /^trat$/, sushi: /^sushi$/, yakiniku: /^yaki$/, bar: /^bar$/, izakaya: /^izakaya$/, cafe: /^cafe$/, restaurant: /^rest2$/ }, TRADE_N = { ramen: /中華そば|つけ麺|餃子|そば処/, curry: /^(カレー|スパイス|アジア)/, fastfood: /^サンド/, sushi: /^海鮮食堂/, restaurant: /^洋食/ };
function shopsYoko(kit, c, china) {
  const S = kit.shops.shops, out = [], goods = china && { food: /^goods$/, super: /^goods$/, sweets: /^sweets$/, clothes: /^boutique$/, shop: /^(goods|sweets)$/ }[c], A = goods || TRADE_Y[c], N = TRADE_N[c];
  S.forEach((s, i) => { if (!s[1] || s[5].startsWith('v_') || s[0] === 'shutter') return; const ch = s[5] === 'china', side = /^(洋食|カレー|スパイス|アジア)/.test(s[1]); if (c === 'chinese' || goods ? ch && A.test(s[0]) : A || N ? !ch && ((A && A.test(s[0]) && !side && !(c === 'restaurant' && /そば|^海鮮食堂/.test(s[1]))) || (N && N.test(s[1]))) : false) out.push(i); });
  if (!A && !N) for (const [re, ty, nm] of TRADE) if (re.test(c)) { S.forEach((s, i) => { if (s[1] && s[5] !== 'china' && !s[5].startsWith('v_') && ty.test(s[0]) && (!nm || nm.test(s[1]))) out.push(i); }); break; }
  return out;
}
export function shopsFor(kit, c, st) {
  if (kit.area === 'yokohama') { const M = kit.tradeMap || (kit.tradeMap = new Map()), k = c + (st === 'china' ? '@' : ''); if (!M.has(k)) M.set(k, shopsYoko(kit, c || '', st === 'china')); return M.get(k); }
  const M = kit.tradeMap || (kit.tradeMap = new Map()); if (M.has(c)) return M.get(c); const S = kit.shops.shops, out = []; for (const [re, ty, nm] of TRADE) if (re.test(c || '')) { S.forEach((s, i) => { if (s[1] && ty.test(s[0]) && (!nm || nm.test(s[1]))) out.push(i); }); break; }
  M.set(c, out); return out;
}
