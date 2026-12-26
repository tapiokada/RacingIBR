// 実在の街のエリアの絵（すべて canvas で描く）：路面・歩道・地面・光だまり・建物の外壁（種類ごとの層）・店先と看板のアトラス。店・会社の名前は架空
import * as THREE from 'three';
import { canvasTex, rng } from './world.js';

const FONT = '"Hiragino Sans","Noto Sans JP","Noto Sans CJK JP",sans-serif';
const G = (v, d = 0) => `rgb(${v | 0},${(v + d) | 0},${(v + d * 2) | 0})`;

// アスファルト：中性の灰色。ざらつき・薄いひび・補修の跡
export function roadTex() {
  const t = canvasTex(1024, 1024, (g, w, h) => {
    const r = rng(701); g.fillStyle = '#77787a'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 70; k++) { const x = r() * w, y = r() * h, q = 60 + r() * 170, v = r() < 0.5 ? 0 : 255, gr = g.createRadialGradient(x, y, 0, x, y, q); gr.addColorStop(0, `rgba(${v},${v},${v},0.05)`); gr.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = gr; g.fillRect(x - q, y - q, 2 * q, 2 * q); }
    for (let k = 0; k < 4; k++) { const x = r() * w, y = r() * h, a = 60 + r() * 120, b = 40 + r() * 70; g.fillStyle = `rgba(30,31,33,${0.07 + r() * 0.07})`; g.fillRect(x, y, a, b); g.strokeStyle = 'rgba(20,20,22,0.13)'; g.lineWidth = 2; g.strokeRect(x, y, a, b); }
    g.strokeStyle = 'rgba(24,24,26,0.2)';
    for (let k = 0; k < 13; k++) { let x = r() * w, y = r() * h, a = r() * 6.28; g.lineWidth = 0.8 + r() * 1.4; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 14; j++) { a += (r() - 0.5) * 0.9; x += Math.cos(a) * 16; y += Math.sin(a) * 16; g.lineTo(x, y); } g.stroke(); }
    const im = g.getImageData(0, 0, w, h), d = im.data;
    for (let k = 0; k < d.length; k += 4) { const n = (r() - 0.5) * 46 + (r() < 0.02 ? 34 : 0); d[k] += n; d[k + 1] += n; d[k + 2] += n; }
    g.putImageData(im, 0, 0);
  });
  t.anisotropy = 8; return t;
}
export function walkTex() {
  const t = canvasTex(256, 256, (g, w, h) => {
    const r = rng(31); g.fillStyle = '#5a5854'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) { const v = 118 + r() * 26; g.fillStyle = `rgb(${v},${v - 3},${v - 9})`; g.fillRect(x * 64 + (y % 2) * 32 + 1, y * 32 + 1, 62, 30); g.fillRect(x * 64 + (y % 2) * 32 - 255, y * 32 + 1, 62, 30); }
  }); t.anisotropy = 8; return t;
}
// 空き地・敷地：締まった土と砂利・コンクリートのむら
export function groundTex() {
  return canvasTex(512, 512, (g, w, h) => {
    const r = rng(77); g.fillStyle = '#7c7a74'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 90; k++) { const x = r() * w, y = r() * h, q = 30 + r() * 90, c = r() < 0.5 ? '60,60,56' : r() < 0.5 ? '150,146,136' : '92,98,80'; for (const ox of [0, w, -w]) for (const oy of [0, h, -h]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, q); gr.addColorStop(0, `rgba(${c},0.22)`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(x + ox - q, y + oy - q, 2 * q, 2 * q); } }
    const im = g.getImageData(0, 0, w, h), d = im.data; for (let k = 0; k < d.length; k += 4) { const n = (r() - 0.5) * 40; d[k] += n; d[k + 1] += n; d[k + 2] += n; } g.putImageData(im, 0, 0);
  });
}
// 光だまり・光のにじみ（中心から端へなめらかに消える）
export function glowTex(pow = 1.6) {
  const t = canvasTex(128, 128, (g, w) => { const im = g.createImageData(w, w), d = im.data; for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const q = Math.hypot(x - 63.5, y - 63.5) / 63.5, v = 255 * Math.pow(Math.max(0, 1 - q), pow) * (1 - Math.max(0, q - 0.8) * 5 > 0 ? 1 : 0), k = (y * w + x) * 4; d[k] = d[k + 1] = d[k + 2] = v; d[k + 3] = 255; } g.putImageData(im, 0, 0); }, false);
  t.colorSpace = THREE.NoColorSpace; return t;
}

// ===== 建物の外壁：1 層 = 512×512・4×4 マス（1 マス＝1 間 × 1 階）。アルファ＝窓（明かりのつく所）の濃さ =====
export const LAYER = { plain: 0, roof: 1, houseA: 2, houseB: 3, balcony: 4, corridor: 5, side: 6, office: 7, curtain: 8, tile: 9, stone: 10, metal: 11, factory: 12, brick: 13 };
// 1 マスの大きさ [横 m, 高さ m]
export const CELL = { plain: [4, 4], roof: [3.6, 3.6], houseA: [3.1, 2.8], houseB: [3.3, 2.8], balcony: [3.5, 2.95], corridor: [3.3, 2.95], side: [3.4, 2.95], office: [3.4, 3.7], curtain: [3, 3.9], tile: [3.1, 3.3], stone: [3.5, 4.1], metal: [4.2, 4.2], factory: [4.4, 3.6], brick: [4.2, 5.2] };
export function facadeTex() {
  const S = 512, C = S / 4, NL = 14, data = new Uint8Array(S * S * 4 * NL);
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c.getContext('2d', { willReadFrequently: true }); };
  const g = mk(), m = mk();
  const box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
  // ガラス：消えているときの色（暗い青灰。光らない）と、明かりの濃さ（カーテン・家具の影で濃淡をつける）
  const glass = (r, x, y, w, h, o = {}) => {
    box(x - 3, y - 3, w + 6, h + 6, o.frame || '#8d9094'); const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#3a424c'); gr.addColorStop(1, '#22272e'); g.fillStyle = gr; g.fillRect(x, y, w, h);
    const gm = m.createLinearGradient(0, y, 0, y + h); gm.addColorStop(0, '#fff'); gm.addColorStop(1, '#a8a8a8'); m.fillStyle = gm; m.fillRect(x, y, w, h);
    if (o.curtain !== false) { const cw = w * (0.12 + r() * 0.2); m.fillStyle = 'rgba(0,0,0,0.42)'; m.fillRect(x, y, cw, h); m.fillRect(x + w - cw, y, cw, h); for (let q = x; q < x + w; q += 5) { m.fillStyle = 'rgba(0,0,0,0.08)'; m.fillRect(q, y, 2, h); } }
    if (r() < 0.45) { m.fillStyle = 'rgba(0,0,0,0.5)'; const q = w * (0.2 + r() * 0.3); m.fillRect(x + r() * (w - q), y + h * (0.55 + r() * 0.2), q, h); }
    const n = o.mull ?? 1; for (let k = 1; k <= n; k++) { const q = x + (w * k) / (n + 1) - 1.5; box(q, y, 3, h, o.frame || '#8d9094'); m.fillStyle = '#000'; m.fillRect(q, y, 3, h); }
    if (o.bar) { box(x, y + h * o.bar, w, 3, o.frame || '#8d9094'); m.fillStyle = '#000'; m.fillRect(x, y + h * o.bar, w, 3); }
  };
  const ac = (x, y) => { box(x, y, 22, 16, '#b8bab8'); g.fillStyle = '#4a4c4c'; g.beginPath(); g.arc(x + 9, y + 8, 6, 0, 7); g.fill(); };
  const noise = (r, base, amt, n = 900) => { g.fillStyle = G(base); g.fillRect(0, 0, S, S); for (let k = 0; k < n; k++) { const v = r() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${amt})`; g.fillRect(r() * S, r() * S, 4 + r() * 30, 3 + r() * 24); } };
  const each = (f) => { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) f(i * C, j * C, i, j); };
  const P = {
    plain: (r) => noise(r, 176, 0.035),
    roof: (r) => { noise(r, 150, 0.05); for (let y = 0; y < S; y += 32) { box(0, y, S, 4, 'rgba(0,0,0,0.42)'); box(0, y + 4, S, 4, 'rgba(255,255,255,0.10)'); for (let x = (y / 32) % 2 ? 0 : 16; x < S; x += 32) box(x, y, 2, 32, 'rgba(0,0,0,0.22)'); } },
    houseA: (r) => { noise(r, 188, 0.025); for (let y = 0; y < S; y += 10) box(0, y, S, 1.5, 'rgba(0,0,0,0.16)'); each((x, y, i, j) => { if ((i * 7 + j * 3) % 4 === 1) { glass(r, x + 46, y + 34, 34, 30, { mull: 0, curtain: false }); } else { glass(r, x + 26, y + 34, 74, 56, { frame: r() < 0.5 ? '#d8d8d4' : '#5a4a3c' }); if (r() < 0.5) box(x + 20, y + 26, 86, 5, 'rgba(255,255,255,0.35)'); } if (r() < 0.3) ac(x + 98, y + 92); }); },
    houseB: (r) => { noise(r, 196, 0.03, 1500); each((x, y, i, j) => { if ((i + j * 2) % 5 === 2) { box(x + 24, y + 30, 80, 60, '#6d665c'); for (let q = y + 32; q < y + 88; q += 6) box(x + 26, q, 76, 2, 'rgba(0,0,0,0.3)'); } else { const w = r() < 0.4 ? 50 : 80; glass(r, x + 64 - w / 2, y + 32, w, 54, { frame: '#e2ded6' }); if (r() < 0.35) { for (let q = x + 64 - w / 2; q <= x + 64 + w / 2; q += 9) box(q, y + 60, 2, 32, '#dcdad2'); box(x + 60 - w / 2, y + 58, w + 8, 3, '#dcdad2'); } } box(x, y + C - 3, C, 3, 'rgba(0,0,0,0.14)'); }); },
    balcony: (r) => { noise(r, 168, 0.02); each((x, y) => { box(x, y, C, 86, '#5c5d60'); glass(r, x + 12, y + 14, 58, 72, { mull: 1, frame: '#a0a4a8' }); if (r() < 0.5) glass(r, x + 78, y + 22, 34, 34, { mull: 0, frame: '#a0a4a8' }); else ac(x + 86, y + 66); if (r() < 0.3) { for (let q = 0; q < 4; q++) box(x + 18 + q * 15, y + 22, 11, 22 + r() * 10, ['#b8b4b0', '#7a8494', '#a08478', '#c8c4b8'][q]); }
      box(x, y + 80, C, 44, '#bcbcb8'); if (r() < 0.8) { for (let q = 0; q < C; q += 7) { box(x + q, y + 84, 2.5, 34, '#8a8c8e'); } } box(x, y + 78, C, 4, '#d8d8d4'); box(x, y + 120, C, 8, '#9a9a98'); box(x + C - 5, y, 5, C, '#a8a8a6'); m.fillStyle = '#000'; m.fillRect(x, y + 78, C, 50); }); },
    corridor: (r) => { noise(r, 160, 0.02); each((x, y, i) => { box(x, y + 6, C, 78, '#74736e'); box(x + 18, y + 18, 30, 66, ['#4a5a68', '#6a4e40', '#56665a', '#5a5a62'][(i + (r() * 2 | 0)) % 4]); box(x + 42, y + 50, 3, 5, '#d0d0c0'); glass(r, x + 66, y + 28, 40, 30, { mull: 0, curtain: false }); for (let q = 0; q < 40; q += 8) box(x + 66 + q, y + 26, 2, 34, '#a8aaa8'); m.fillStyle = '#5a5a5a'; m.fillRect(x, y + 6, C, 78); m.fillStyle = 'rgba(0,0,0,0.6)'; m.fillRect(x + 18, y + 18, 30, 66); m.fillStyle = '#fff'; m.fillRect(x + 50, y + 8, 26, 5); box(x + 50, y + 8, 26, 5, '#fff');
      box(x, y + 82, C, 46, '#b8b8b4'); box(x, y + 80, C, 4, '#d4d4d0'); box(x, y + 122, C, 6, '#8c8c8a'); m.fillStyle = '#000'; m.fillRect(x, y + 80, C, 48); }); },
    side: (r) => { noise(r, 178, 0.03); each((x, y, i, j) => { box(x, y + C - 3, C, 3, 'rgba(0,0,0,0.16)'); if (i === 1) glass(r, x + 40, y + 40, 26, 34, { mull: 0, curtain: false, frame: '#c8c8c4' }); if (i === 3) { box(x + 20, y, 5, C, '#8a8a86'); if (j % 2) ac(x + 60, y + 70); } }); },
    office: (r) => { noise(r, 150, 0.02); each((x, y) => { glass(r, x + 1, y + 26, C - 2, 66, { mull: 2, curtain: false, frame: '#5a5e64' }); if (r() < 0.4) { m.fillStyle = 'rgba(0,0,0,0.45)'; m.fillRect(x, y + 26, C, 22 + r() * 30); } m.fillStyle = 'rgba(255,255,255,0.8)'; for (let q = 0; q < 3; q++) m.fillRect(x + 8 + q * 42, y + 30, 26, 3); box(x, y + 98, C, 3, 'rgba(0,0,0,0.25)'); box(x, y + 16, C, 4, 'rgba(255,255,255,0.18)'); }); },
    curtain: (r) => { noise(r, 96, 0.02); each((x, y) => { glass(r, x + 2, y + 4, C - 4, 100, { mull: 1, curtain: false, frame: '#3c434c' }); box(x, y + 106, C, 22, '#4a545e'); m.fillStyle = 'rgba(0,0,0,0.35)'; m.fillRect(x, y + 62, C, 46); m.fillStyle = '#fff'; m.fillRect(x + 14, y + 10, 40, 4); m.fillRect(x + 74, y + 10, 40, 4); }); },
    tile: (r) => { noise(r, 176, 0.02); for (let y = 0; y < S; y += 8) box(0, y, S, 1, 'rgba(0,0,0,0.14)'); for (let x = 0; x < S; x += 16) box(x, 0, 1, S, 'rgba(0,0,0,0.10)'); each((x, y) => { const k = r(); glass(r, x + 20, y + 28, 88, 62, { mull: k < 0.5 ? 1 : 2, bar: k < 0.3 ? 0.7 : 0, frame: '#6a6c70' }); if (r() < 0.2) { m.fillStyle = 'rgba(0,0,0,0.3)'; m.fillRect(x + 20, y + 28, 88, 62); } }); },
    stone: (r) => { noise(r, 184, 0.045, 1600); for (let y = 0; y < S; y += 21.33) { box(0, y, S, 1.6, 'rgba(0,0,0,0.22)'); } each((x, y, i, j) => { box(x + 4, y, 14, C, 'rgba(255,255,255,0.12)'); box(x + 110, y, 14, C, 'rgba(255,255,255,0.12)'); g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x + 30, y + 20, 68, 92); glass(r, x + 40, y + 30, 48, 76, { mull: 1, bar: 0.3, frame: '#6e6250' }); if (j % 2) { g.fillStyle = '#c4c0b6'; g.beginPath(); g.moveTo(x + 28, y + 24); g.lineTo(x + 64, y + 8); g.lineTo(x + 100, y + 24); g.fill(); } box(x + 28, y + 110, 72, 6, 'rgba(255,255,255,0.35)'); box(x, y + 122, C, 6, 'rgba(255,255,255,0.22)'); }); },
    metal: (r) => { noise(r, 150, 0.03); for (let x = 0; x < S; x += 10) { box(x, 0, 4, S, 'rgba(0,0,0,0.20)'); box(x + 5, 0, 2, S, 'rgba(255,255,255,0.10)'); } for (let k = 0; k < 9; k++) { const x = r() * S, l = 60 + r() * 160; const gr = g.createLinearGradient(0, 0, 0, l); gr.addColorStop(0, 'rgba(96,58,34,0.4)'); gr.addColorStop(1, 'rgba(96,58,34,0)'); g.fillStyle = gr; g.fillRect(x, 0, 8 + r() * 16, l); } },
    factory: (r) => { noise(r, 146, 0.04); for (let x = 0; x < S; x += 8) box(x, 0, 2, S, 'rgba(0,0,0,0.18)'); each((x, y, i, j) => { if (j % 2 === 0) { glass(r, x + 8, y + 34, 112, 44, { mull: 4, bar: 0.5, curtain: false, frame: '#7a7c78' }); } else if (i === 2) { box(x + 14, y + 10, 100, 110, '#7e8488'); for (let q = y + 12; q < y + 118; q += 7) box(x + 14, q, 100, 2, 'rgba(0,0,0,0.3)'); } box(x, y + C - 4, C, 4, 'rgba(0,0,0,0.25)'); }); },
    brick: (r) => { g.fillStyle = '#6a4436'; g.fillRect(0, 0, S, S); for (let y = 0; y < S; y += 8) for (let x = ((y / 8) % 2) * 9 - 9; x < S; x += 18) { const v = r(); box(x + 1, y + 1, 16, 6, `rgb(${168 + v * 46},${92 + v * 30},${70 + v * 22})`); } each((x, y) => { g.fillStyle = '#d8cdb8'; g.beginPath(); g.arc(x + 64, y + 46, 27, Math.PI, 0); g.fill(); g.fillRect(x + 37, y + 46, 54, 62); g.fillStyle = '#1c1c20'; g.beginPath(); g.arc(x + 64, y + 46, 21, Math.PI, 0); g.fill(); g.fillRect(x + 43, y + 46, 42, 58); m.fillStyle = '#e8e8e8'; m.beginPath(); m.arc(x + 64, y + 46, 21, Math.PI, 0); m.fill(); m.fillRect(x + 43, y + 46, 42, 58); for (const q of [62, 0]) { box(x + 43 + (q ? 19 : 0), y + 26, q ? 3 : 0, 80, '#3a4a44'); } box(x + 43, y + 62, 42, 3, '#3a4a44'); box(x + 43, y + 84, 42, 3, '#3a4a44'); m.fillStyle = '#000'; m.fillRect(x + 62, y + 24, 3, 82); m.fillRect(x + 43, y + 62, 42, 3); m.fillRect(x + 43, y + 84, 42, 3); box(x + 33, y + 106, 62, 6, '#d8cdb8'); box(x, y + 118, C, 7, '#c8a890'); }); },
  };
  for (const [name, L] of Object.entries(LAYER)) {
    m.fillStyle = '#000'; m.fillRect(0, 0, S, S); P[name](rng(100 + L * 17));
    const a = g.getImageData(0, 0, S, S).data, b = m.getImageData(0, 0, S, S).data, o = L * S * S * 4;
    data.set(a, o); for (let k = 3; k < a.length; k += 4) data[o + k] = b[k - 3];
  }
  const t = new THREE.DataArrayTexture(data, S, S, NL);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

// ===== 店先と看板のアトラス（2048×2048・1 枚）=====
// 店先：256×256 のマス 8 列 × 5 行（上 56px が看板）。その下に縦の袖看板 128×384 × 16、広告板 512×192 × 8、自販機など
const SH = 256, SIGN = 56;
export const SHOPS = [ // [種類, 店の名前（架空）, 看板の地, 文字, 店の中の明かり, 出す地区]
  ['rest', '龍燈楼', '#a8141c', '#ffe08a', '#ffc070', 'china'], ['rest', '金蓮飯店', '#7a0c14', '#ffd24a', '#ffb868', 'china'], ['steam', '包子 来々亭', '#c8281c', '#fff4d0', '#ffd890', 'china'], ['goods', '翠月茶荘', '#0c4a34', '#ffe08a', '#ffe0a0', 'china'], ['goods', '天香甘栗', '#b83a10', '#fff', '#ffcf80', 'china'], ['rest', '福々酒家', '#8a1020', '#ffe9b0', '#ffb060', 'china'],
  ['boutique', 'Maree', '#f0ece4', '#2a2a30', '#fff0d8', 'shopping historic'], ['bakery', 'こむぎ丘ベーカリー', '#6a4424', '#fff0d0', '#ffdca0', 'shopping residential hill'], ['cafe', '喫茶 かもめ', '#2c4a5a', '#fff', '#ffc888', 'shopping historic waterfront'], ['goods', '靴のハマヤ', '#e8e0d0', '#5a2a1c', '#fff0d8', 'shopping'], ['boutique', '時計・宝石 湊堂', '#1a2238', '#f0d890', '#fff4e0', 'shopping historic'], ['flower', '花 フルリ', '#f4f0e8', '#3a6a44', '#fff4dc', 'shopping residential hill'], ['bakery', '洋菓子 ル・ポワン', '#f0d8dc', '#7a2a3c', '#fff0e0', 'shopping hill'],
  ['conv', 'ヨルマート', '#fff', '#0a7a4a', '#f4fbff', 'residential station office port waterfront factory'], ['laundry', 'コインランドリー しゃぼん', '#dff0fa', '#1a5a9a', '#eef8ff', 'residential station'], ['goods', '理容 すずかけ', '#f0f0ec', '#1c3a7a', '#fff4e0', 'residential shopping'], ['izakaya', '居酒屋 灯り', '#2a1810', '#ffcf70', '#ffb050', 'station shopping residential'], ['rest', '中華そば 三日月', '#c81c1c', '#ffe45a', '#ffd9a0', 'residential station factory'], ['drug', 'さくら坂薬局', '#1c8a5a', '#fff', '#f4fff8', 'residential hill station'], ['izakaya', 'お好み焼き 千鳥', '#b8241c', '#fff', '#ffc070', 'station shopping factory'], ['goods', '酒のたけうち', '#3a2a1c', '#f4e0b0', '#ffe0b0', 'residential shopping'], ['office', '不動産 まちの窓口', '#f4c818', '#1a1a1a', '#f8fcff', 'residential station'], ['izakaya', '串かつ 尼新', '#18181c', '#ff6a4a', '#ffb860', 'station'], ['office', '学習塾 ひらめき', '#1a4aa0', '#fff', '#f4f9ff', 'residential station'],
  ['cafe', '洋食 ガス灯亭', '#3a2418', '#f0d8a0', '#ffc27a', 'historic waterfront'], ['izakaya', 'BAR 黒船', '#101014', '#7fd0ff', '#ff9a5a', 'historic waterfront'], ['bank', 'うみかぜ銀行', '#0c3a6a', '#fff', '#eef6ff', 'office historic station'], ['cafe', 'CAFE しおさい', '#0e5a62', '#fff', '#ffdca8', 'office waterfront'],
  ['shutter', '㈱大槻製作所', '#d8dad8', '#28323c', '', 'factory'], ['shutter', '丸福自動車整備', '#e0e4e8', '#b81c1c', '', 'factory port'], ['shutter', '汐見工機', '#24466a', '#fff', '', 'factory port'], ['shutter', '海鳴倉庫 3号', '#c8ccd0', '#20262e', '', 'port'],
  ['closed', '', '', '', '', 'closed'], ['closed2', '', '', '', '', 'closed'], ['entrance', '', '', '', '#fff0d0', 'entrance'], ['lobby', '', '', '', '#f0f6ff', 'lobby'], ['garage', '', '', '', '', 'garage'], ['door', '', '', '', '#ffd8a0', 'door'], ['pilotis', '', '', '', '#e8f0ff', 'pilotis'], ['stonedoor', '', '', '', '#ffdca0', 'stonedoor'],
];
const VSIGN = [['中国料理', '#b01018', '#ffe45a'], ['飲茶', '#0c5a3a', '#ffe08a'], ['点心', '#d83a1c', '#fff'], ['占い', '#5a1a7a', '#ffd8ff'], ['居酒屋', '#1c1410', '#ffc860'], ['焼鳥', '#c01c14', '#fff'], ['歯科', '#f4fbff', '#1a6ab0'], ['珈琲', '#4a2a18', '#ffe8c0'], ['カラオケ', '#1a2ac0', '#fff04a'], ['薬', '#128a4a', '#fff'], ['ホテル', '#101a3a', '#ffd870'], ['串カツ', '#d8a010', '#1a1a1a'], ['美容室', '#f4ece8', '#5a3a4a'], ['お好み焼', '#a01818', '#fff'], ['P', '#1450c0', '#fff'], ['BAR', '#101014', '#ff5a9a']];
export const VSIGN_FOR = { china: [0, 1, 2, 0, 3, 5], shopping: [7, 12, 6, 9, 5], station: [4, 8, 11, 5, 10, 13, 6], residential: [6, 9, 12, 4], factory: [14, 13, 4], office: [10, 7, 14], historic: [7, 15, 10], waterfront: [10, 7, 15], port: [14], hill: [9, 7] };
const BOARDS = [['うみかぜ銀行', '#0c3a6a', '#fff'], ['黒船ビール', '#7a1010', '#ffe08a'], ['ホテル 汐風', '#0e1a34', '#ffd890'], ['汐見工機', '#e8ecf0', '#1a3a6a'], ['サウナ 湯けむり', '#c83a10', '#fff'], ['走輪タイヤ', '#f4c81c', '#1a1a1a'], ['進学塾 ひらめき', '#f4f8ff', '#1a4aa0'], ['灯台ヒルズ 分譲中', '#e8f4ec', '#1a5a3a']];
const A = 2048, R = (x, y, w, h, e = 1.5) => [(x + e) / A, 1 - (y + h - e) / A, (x + w - e) / A, 1 - (y + e) / A];
export const shopUV = (k) => { const x = (k % 8) * SH, y = Math.floor(k / 8) * SH; return { sign: R(x, y, SH, SIGN), body: R(x, y + SIGN, SH, SH - SIGN), all: R(x, y, SH, SH) }; };
export const vsignUV = (k) => R(k * 128, 1280, 128, 384);
export const boardUV = (k) => R((k % 4) * 512, 1664 + Math.floor(k / 4) * 192, 512, 192);
export function shopAtlas() {
  const t = canvasTex(A, A, (g) => {
    const r = rng(909), bx = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const fit = (s, x, y, w, size, col, weight = 900) => { g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${weight} ${size}px ${FONT}`; const q = g.measureText(s).width; if (q > w) g.font = `${weight} ${Math.floor((size * w) / q)}px ${FONT}`; g.fillText(s, x, y); };
    bx(0, 0, A, A, '#101114');
    const inside = (x, y, w, h, c) => { const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, c); gr.addColorStop(1, '#4a3a2c'); g.fillStyle = gr; g.fillRect(x, y, w, h); };
    const people = (x, y, w, h, n) => { for (let k = 0; k < n; k++) { const px = x + 12 + r() * (w - 24), hh = h * (0.5 + r() * 0.12); g.fillStyle = 'rgba(28,22,24,0.72)'; g.beginPath(); g.arc(px, y + h - hh, 7, 0, 7); g.fill(); g.fillRect(px - 8, y + h - hh + 7, 16, hh); } };
    const shutter = (x, y, w, h, c) => { bx(x, y, w, h, c); for (let q = 0; q < h; q += 7) bx(x, y + q, w, 2, 'rgba(0,0,0,0.3)'); };
    SHOPS.forEach(([kind, name, bg, fg, li], k) => {
      const x = (k % 8) * SH, y = Math.floor(k / 8) * SH, by = y + SIGN, bh = SH - SIGN, r1 = r();
      g.save(); g.beginPath(); g.rect(x, y, SH, SH); g.clip();
      bx(x, y, SH, SH, '#2a2a2c');
      if (name) { const gr = g.createLinearGradient(0, y, 0, y + SIGN); gr.addColorStop(0, bg); gr.addColorStop(1, bg); g.fillStyle = gr; g.fillRect(x, y, SH, SIGN); g.fillStyle = 'rgba(255,255,255,0.10)'; g.fillRect(x, y, SH, 5); bx(x, y + SIGN - 3, SH, 3, 'rgba(0,0,0,0.4)'); fit(name, x + SH / 2, y + SIGN / 2 + 1, SH - 26, 36, fg); }
      const glassFront = (n, h0 = 6) => { inside(x + 8, by + h0, SH - 16, bh - h0 - 8, li); return n; };
      const mull = (n, c = '#3c4046') => { for (let q = 0; q <= n; q++) bx(x + 6 + (q * (SH - 16)) / n, by + 4, 5, bh - 8, c); bx(x + 6, by + 4, SH - 12, 5, c); };
      const shelf = (x0, w, rows, cols) => { for (let j = 0; j < rows; j++) { const sy = by + 40 + j * ((bh - 60) / rows); bx(x0, sy + 22, w, 3, 'rgba(60,40,28,0.8)'); for (let q = x0; q < x0 + w - 8; q += 10) { g.fillStyle = cols[(r() * cols.length) | 0]; const hh = 8 + r() * 12; g.fillRect(q, sy + 22 - hh, 8, hh); } } };
      if (kind === 'rest' || kind === 'steam') { glassFront(); people(x + 10, by, 110, bh, 3); shelf(x + 14, 100, 2, ['#c83a2a', '#e8c060', '#7a2a1c']); mull(3, '#5a1a14'); bx(x + 150, by + 30, 60, bh - 36, '#6a1c16'); bx(x + 156, by + 38, 48, bh - 60, li); bx(x + 146, by + 20, 70, 26, '#b81c1c'); fit('営業中', x + 181, by + 33, 60, 17, '#fff'); if (kind === 'steam') { for (let q = 0; q < 3; q++) bx(x + 18, by + 120 + q * 18, 84, 14, q % 2 ? '#c89858' : '#a87840'); const gr = g.createRadialGradient(x + 60, by + 96, 0, x + 60, by + 96, 54); gr.addColorStop(0, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x, by + 40, 124, 110); } for (let q = 0; q < 4; q++) { g.fillStyle = '#ff4a30'; g.beginPath(); g.ellipse(x + 22 + q * 70, by + 14, 11, 13, 0, 0, 7); g.fill(); bx(x + 17 + q * 70, by + 26, 10, 3, '#ffd24a'); } }
      else if (kind === 'boutique') { glassFront(); for (const q of [40, 90, 176]) { g.fillStyle = '#4a3c44'; g.beginPath(); g.arc(x + q, by + 62, 9, 0, 7); g.fill(); g.fillStyle = ['#8a2a3a', '#2a4a6a', '#c8b088'][(q / 40 | 0) % 3]; g.beginPath(); g.moveTo(x + q - 18, by + 74); g.lineTo(x + q + 18, by + 74); g.lineTo(x + q + 24, by + 148); g.lineTo(x + q - 24, by + 148); g.fill(); bx(x + q - 2, by + 148, 4, 40, '#5a5048'); } mull(3, '#d8d0c0'); }
      else if (kind === 'bakery' || kind === 'goods' || kind === 'conv' || kind === 'drug' || kind === 'flower') { glassFront(); const cs = { bakery: ['#c88840', '#a86428', '#e8b870'], goods: ['#6a4430', '#b8a080', '#3a4a5a', '#a83a2a'], conv: ['#e84a3a', '#3a7ad0', '#f4d84a', '#4ab060', '#f8f8f8'], drug: ['#4ab080', '#f8f8f8', '#e87a9a', '#4a8ad0'], flower: ['#e84a6a', '#f4d84a', '#d87ae0', '#f8f8f8', '#4a9a4a'] }[kind]; shelf(x + 14, 100, 4, cs); shelf(x + 190, 52, 4, cs); people(x + 60, by, 180, bh, kind === 'conv' ? 3 : 1); mull(4, kind === 'conv' ? '#c8ccd0' : '#6a5644'); if (kind === 'conv') { bx(x, y + SIGN - 14, SH, 6, '#0a7a4a'); bx(x, y + SIGN - 8, SH, 6, '#f08a1c'); } if (kind === 'flower') for (let q = 0; q < 30; q++) { g.fillStyle = cs[(r() * 4) | 0]; g.beginPath(); g.arc(x + 14 + r() * 226, by + 158 + r() * 30, 7, 0, 7); g.fill(); } if (kind === 'bakery') { for (let q = 0; q < 8; q++) bx(x + q * 32, by, 32, 22, q % 2 ? '#f4ece0' : '#b83a30'); } }
      else if (kind === 'cafe') { glassFront(); people(x + 10, by, 236, bh, 4); for (const q of [50, 128, 206]) { bx(x + q - 1, by + 6, 2, 30, '#2a2018'); g.fillStyle = '#fff4d0'; g.beginPath(); g.arc(x + q, by + 40, 9, 0, 7); g.fill(); } mull(4, '#4a3424'); bx(x + 6, by + bh - 46, SH - 12, 40, '#4a3424'); }
      else if (kind === 'laundry') { glassFront(); for (let j = 0; j < 2; j++) for (let q = 0; q < 5; q++) { bx(x + 18 + q * 45, by + 36 + j * 68, 40, 60, '#e8ecf0'); g.fillStyle = '#3a4a5a'; g.beginPath(); g.arc(x + 38 + q * 45, by + 68 + j * 68, 14, 0, 7); g.fill(); } mull(3, '#a8b0b8'); }
      else if (kind === 'izakaya') { bx(x, by, SH, bh, '#2e2018'); for (let q = 0; q < SH; q += 12) bx(x + q, by, 2, bh, 'rgba(0,0,0,0.3)'); inside(x + 26, by + 34, 100, 110, li); for (let q = 0; q < 100; q += 10) bx(x + 26 + q, by + 34, 3, 110, '#3a2414'); inside(x + 150, by + 30, 84, bh - 34, li); bx(x + 190, by + 30, 4, bh - 34, '#3a2414'); for (let q = 0; q < 4; q++) bx(x + 150 + q * 21, by + 28, 20, 44, bg === '#18181c' ? '#8a1c18' : '#243a6a'); for (const q of [14, 138, 242]) { g.fillStyle = '#ff5a34'; g.beginPath(); g.ellipse(x + q, by + 50, 12, 18, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,220,150,0.6)'; g.fillRect(x + q - 5, by + 40, 10, 20); } }
      else if (kind === 'office') { glassFront(); for (let q = 0; q < 14; q++) bx(x + 18 + (q % 7) * 32, by + 30 + (q / 7 | 0) * 44, 26, 36, r() < 0.5 ? '#fff' : '#ffe9a8'); people(x + 20, by, 200, bh, 2); mull(3, '#8a9098'); }
      else if (kind === 'bank') { bx(x, by, SH, bh, '#9a968c'); inside(x + 70, by + 24, 116, bh - 28, li); bx(x + 126, by + 24, 4, bh, '#5a6068'); for (const q of [20, 212]) bx(x + q, by, 24, bh, '#c4c0b4'); bx(x + 74, by + 30, 108, 24, '#0c5aa8'); fit('ATM', x + 128, by + 43, 100, 20, '#fff'); }
      else if (kind === 'shutter') { bx(x, by, SH, bh, '#6a6e70'); shutter(x + 16, by + 14, 160, bh - 14, r1 < 0.5 ? '#8a9298' : '#7a8a84'); bx(x + 192, by + 50, 46, bh - 50, '#4a5258'); bx(x + 200, by + 62, 30, 34, '#ffe0a0'); }
      else if (kind === 'closed' || kind === 'closed2') { bx(x, y, SH, SH, kind === 'closed' ? '#8a8276' : '#76787c'); bx(x + 4, y + 8, SH - 8, SIGN - 12, kind === 'closed' ? '#5a4a3a' : '#3c4a58'); shutter(x + 10, by, SH - 20, bh, kind === 'closed' ? '#93918a' : '#7c8890'); bx(x + 100, by + 80, 50, 34, 'rgba(255,255,255,0.35)'); }
      else if (kind === 'entrance') { bx(x, y, SH, SH, '#7a7268'); for (let q = 0; q < SH; q += 16) bx(x, y + q, SH, 1, 'rgba(0,0,0,0.2)'); inside(x + 62, y + 50, 132, SH - 52, li); bx(x + 126, y + 50, 4, SH, '#c0b8a8'); bx(x + 50, y + 34, 156, 14, '#4a443c'); bx(x + 76, y + 90, 40, 70, 'rgba(255,255,255,0.25)'); bx(x + 214, y + 110, 30, 50, '#b0b4b8'); for (let q = 0; q < 5; q++) bx(x + 216, y + 114 + q * 9, 26, 7, '#8a8e92'); g.fillStyle = '#2f5a34'; for (const q of [30, 46]) { g.beginPath(); g.arc(x + q, y + 212, 20, 0, 7); g.fill(); } }
      else if (kind === 'lobby') { bx(x, y, SH, SH, '#3a3e44'); inside(x + 6, y + 26, SH - 12, SH - 32, li); for (let q = 0; q < 6; q++) bx(x + 20 + q * 38, y + 34, 24, 5, '#fff'); bx(x + 150, y + 150, 70, 50, '#8a7a66'); people(x + 20, y, 200, SH, 1); for (let q = 0; q <= 4; q++) bx(x + 4 + q * 61, y + 26, 5, SH, '#5a6068'); bx(x, y, SH, 26, '#4a5058'); }
      else if (kind === 'garage') { bx(x, y, SH, SH, '#8c8880'); shutter(x + 14, y + 66, 228, SH - 66, '#a4a6a4'); bx(x + 8, y + 56, 240, 10, '#5c5a56'); }
      else if (kind === 'door') { bx(x, y, SH, SH, '#9a9488'); for (let q = 0; q < SH; q += 20) bx(x, y + q, SH, 1.5, 'rgba(0,0,0,0.14)'); bx(x + 96, y + 84, 66, SH - 84, '#4a3426'); bx(x + 146, y + 160, 5, 18, '#d0c8a0'); bx(x + 108, y + 100, 8, 130, '#ffd8a0'); bx(x + 78, y + 66, 102, 12, '#5a5650'); const gr = g.createRadialGradient(x + 182, y + 110, 0, x + 182, y + 110, 60); gr.addColorStop(0, 'rgba(255,220,160,0.85)'); gr.addColorStop(1, 'rgba(255,220,160,0)'); g.fillStyle = gr; g.fillRect(x + 120, y + 50, 130, 130); bx(x + 178, y + 100, 8, 16, '#fff4d8'); bx(x + 30, y + 110, 40, 44, '#2a2e34'); }
      else if (kind === 'pilotis') { bx(x, y, SH, SH, '#1e2024'); const gr = g.createLinearGradient(0, y, 0, y + SH); gr.addColorStop(0, '#5a6068'); gr.addColorStop(0.7, '#2c3036'); gr.addColorStop(1, '#3a3c40'); g.fillStyle = gr; g.fillRect(x + 20, y + 30, SH - 40, SH - 30); bx(x + 60, y + 36, 60, 5, '#f4faff'); bx(x + 150, y + 36, 60, 5, '#f4faff'); for (const [q, c] of [[44, '#a8acb0'], [142, '#5a2a2c']]) { bx(x + q, y + 170, 76, 46, c); bx(x + q + 8, y + 148, 60, 26, '#22262c'); bx(x + q + 4, y + 184, 12, 8, '#ff5a4a'); bx(x + q + 60, y + 184, 12, 8, '#ff5a4a'); bx(x + q + 6, y + 214, 12, 14, '#101012'); bx(x + q + 58, y + 214, 12, 14, '#101012'); } bx(x, y, 22, SH, '#8a8a86'); bx(x + SH - 22, y, 22, SH, '#8a8a86'); bx(x, y, SH, 30, '#96968f'); }
      else if (kind === 'stonedoor') { bx(x, y, SH, SH, '#a49c8c'); for (let q = 0; q < SH; q += 32) bx(x, y + q, SH, 2, 'rgba(0,0,0,0.25)'); g.fillStyle = li; g.beginPath(); g.arc(x + 128, y + 96, 46, Math.PI, 0); g.fill(); bx(x + 82, y + 96, 92, SH, '#4a3626'); bx(x + 126, y + 96, 4, SH, '#2a1c14'); for (const q of [36, 196]) { bx(x + q, y + 20, 26, SH, '#c4bcaa'); bx(x + q - 5, y + 16, 36, 12, '#d4ccba'); } bx(x + 20, y, 216, 18, '#d0c8b6'); for (const q of [72, 184]) { const gr = g.createRadialGradient(x + q, y + 130, 0, x + q, y + 130, 44); gr.addColorStop(0, 'rgba(255,214,140,0.9)'); gr.addColorStop(1, 'rgba(255,214,140,0)'); g.fillStyle = gr; g.fillRect(x + q - 44, y + 86, 88, 88); } }
      bx(x, y + SH - 7, SH, 7, 'rgba(20,20,22,0.85)');
      g.restore();
    });
    VSIGN.forEach(([s, bg, fg], k) => {
      const x = k * 128, y = 1280; bx(x, y, 128, 384, '#c8ccd0'); bx(x + 5, y + 5, 118, 374, bg);
      const cs = s === 'BAR' ? [...s] : [...s], n = cs.length, st = Math.min(118, 356 / n);
      cs.forEach((c, j) => { g.save(); g.translate(x + 64, y + 192 + (j - (n - 1) / 2) * st); if (c === 'ー') g.rotate(Math.PI / 2); fit(c, 0, 0, 110, Math.min(104, st * 0.92), fg); g.restore(); });
    });
    BOARDS.forEach(([s, bg, fg], k) => { const x = (k % 4) * 512, y = 1664 + (k / 4 | 0) * 192; bx(x, y, 512, 192, bg); bx(x + 8, y + 8, 496, 3, fg); bx(x + 8, y + 181, 496, 3, fg); fit(s, x + 256, y + 98, 460, 96, fg); });
  }, false);
  t.anisotropy = 8; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}

// 路面の文字と矢印（白い塗料。1 枚に 8 つ）：0 直進 1 左折 2 右折 3 直進＋左折 4 直進＋右折 5 止まれ 6 40 7 文字なし
export function markTex() {
  const t = canvasTex(1024, 512, (g) => {
    g.clearRect(0, 0, 1024, 512); g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 15; g.lineJoin = 'round';
    const head = (x, y, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, -46); g.lineTo(-26, 28); g.lineTo(26, 28); g.closePath(); g.fill(); g.restore(); };
    const st = (x) => { g.beginPath(); g.moveTo(x, 500); g.lineTo(x, 100); g.stroke(); head(x, 66, 0); };
    const tn = (x, s, y0) => { g.beginPath(); g.moveTo(x, 500); g.lineTo(x, y0 + 120); g.quadraticCurveTo(x, y0 + 40, x + s * 24, y0 + 30); g.stroke(); g.beginPath(); g.moveTo(x + s * 54, y0 + 30); g.lineTo(x + s * 18, y0 - 30); g.lineTo(x + s * 18, y0 + 90); g.fill(); };
    st(64); tn(128 + 84, -1, 130); tn(256 + 44, 1, 130); st(384 + 76); tn(384 + 76, -1, 260); st(512 + 52); tn(512 + 52, 1, 260);
    [...'止まれ'].forEach((c, j) => { g.save(); g.translate(704, 90 + j * 166); g.scale(1, 1.35); g.font = `900 118px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(c, 0, 0); g.restore(); });
    g.save(); g.translate(832, 256); g.scale(1, 3.6); g.font = `900 100px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('40', 0, 6); g.restore();
  }, false);
  t.anisotropy = 8; return t;
}
