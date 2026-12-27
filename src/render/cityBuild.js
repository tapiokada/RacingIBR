// 建物の描き分けと 1 階の店・看板（南横浜・尼崎）。外形（基盤地図情報）から、地区・高さ・広さで種類を選ぶ：
//   戸建て（傾いた屋根）・アパート／マンション（ベランダ側と廊下側）・オフィス・ガラスの高層・雑居ビル・古い石造り・倉庫・町工場（のこぎり屋根）・赤レンガ
import * as THREE from 'three';
import { LAYER, CELL, shopUV, vsignUV, boardUV } from './cityTex.js';
import { hash } from './cityGeo.js';
import { shopsFor } from './cityReal.js';

const TINT = {
  house: [0xe8dcc4, 0xd8d4cc, 0xc8b090, 0xe0e0dc, 0xb8a48c, 0xa8a49c, 0xd0c0a0, 0xc4ccd0, 0xb89880], roof: [0x5c5e64, 0x4a4240, 0x6a4a3a, 0x3e464e, 0x7a4a34, 0x50564c, 0x44484c],
  mansion: [0xd8cebc, 0xe4e0d8, 0xb89c80, 0xc8c8c8, 0xa88468, 0xd4c4a8, 0xb4bcc0], office: [0xc4ccd4, 0xd4d4d0, 0xa8b4c0, 0xb8b0a4, 0xd8dce0], tile: [0xd0c0a8, 0xb89478, 0xc8c8c4, 0xe0d8c8, 0x9a8878, 0xb0b8bc, 0xc09880], stone: [0xd8ccb0, 0xccc4b4, 0xe0d8c4, 0xc0b49c], ware: [0xc8ccca, 0xb8c0c4, 0xc4bcae, 0xa8b4ae, 0xb0bcc8, 0xd0ccc0], metal: [0xa4b0b4, 0xc0c4c0, 0x8ea4a0, 0xb4a890, 0x9098a0, 0xc8ccc8], factory: [0xa8aca4, 0xb8b0a0, 0x98a4a0, 0xc0c4c0], mall: [0xd8ccb8, 0xc4b4a0, 0xe0dcd4, 0xb4a494, 0xd0ccc4], school: [0xe8e4d8, 0xdcd6c8, 0xe2e2de, 0xd8ccb8], hospital: [0xe8e8e4, 0xe0dcd2, 0xd4d8d8], parking: [0xc8ccca, 0xb8bcba, 0xd4d2cc], brick: [0xffffff], curtain: [0xb8ccdc, 0xa8c4d0, 0xc8d0d8],
};
const CALM = [0xd2cec4, 0xc9c0ae, 0xc2bdb4, 0xb3a690, 0xd4cfc2, 0xa8a296, 0x9b9892, 0xc4b8a2, 0xb4b8b8, 0x8f877b, 0xcac6be, 0x74706a, 0x7e6c5a]; // 実在データの家の壁：落ち着いた色
const pick = (a, r) => a[Math.min(a.length - 1, Math.floor(r * a.length))];
export function area(P) { let a = 0; for (let i = 0, n = P.length; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
// 一番長い辺に沿った外接の長方形
export function obb(P) {
  let bl = 0, ux = 1, uz = 0; for (let i = 0, n = P.length; i < n; i++) { const p = P[i], q = P[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > bl) { bl = l; ux = (q[0] - p[0]) / l; uz = (q[1] - p[1]) / l; } }
  let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const p of P) { const a = p[0] * ux + p[1] * uz, b = -p[0] * uz + p[1] * ux; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  if (b1 - b0 > a1 - a0) { const A = [a0, a1]; [ux, uz] = [-uz, ux]; [a0, a1, b0, b1] = [b0, b1, -A[1], -A[0]]; }
  const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2; return { x: ca * ux - cb * uz, z: ca * uz + cb * ux, ux, uz, L: a1 - a0, W: b1 - b0 }; // ux,uz：長い向き
}
// 4 角形が凸か
const fill4 = (P) => { for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) & 3], c = P[(i + 2) & 3]; if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) <= 0) return false; } return true; };
function classify(B, st, A, r, front) {
  if (B.kind) return B.kind; const { t, h } = B; if (t === 9) return 'brick';
  if (t === 2 && (st === 'china' || st === 'shopping' || st === 'waterfront' || st === 'historic' || st === 'office')) return A < 40 ? 'shed' : A < 200 ? 'tile' : 'plainOffice'; if (t === 2) return A < 45 ? 'shed' : h < 5 && A < 120 ? 'shed' : st === 'factory' || st === 'residential' ? 'factory' : 'ware';
  if (t === 1) {
    if (h > 75) return r < 0.75 ? 'curtain' : 'mansion'; if (st === 'office') return h > 38 ? (r < 0.55 ? 'curtain' : r < 0.8 ? 'mansion' : 'office') : r < 0.65 ? 'office' : r < 0.85 ? 'curtain' : 'tile';
    if (st === 'historic') return A > 350 && r < 0.62 && h < 32 ? 'stone' : r < 0.8 ? 'office' : 'tile'; if (st === 'china' || st === 'shopping') return r < 0.7 ? 'tile' : r < 0.86 ? 'mansion' : 'office'; if (st === 'station') return r < 0.42 ? 'tile' : r < 0.72 ? 'office' : 'mansion';
    if (st === 'port') return h < 22 && A > 500 ? 'ware' : r < 0.6 ? 'office' : 'tile'; if (st === 'factory') return A > 450 && h < 16 ? 'factory' : r < 0.6 ? 'mansion' : 'office'; if (st === 'waterfront') return r < 0.45 ? 'office' : r < 0.75 ? 'mansion' : r < 0.88 ? 'stone' : 'tile'; return r < 0.8 ? 'mansion' : 'tile';
  }
  if (st === 'china') return front || A > 110 ? 'tile' : r < 0.5 ? 'tile' : 'house'; if (st === 'shopping' && front) return r < 0.72 ? 'shophouse' : 'house'; if (st === 'port') return A > 130 ? 'ware' : r < 0.5 ? 'tile' : 'shed'; if (st === 'office' || st === 'historic' || st === 'waterfront') return A > 260 ? 'office' : 'tile';
  if (A < 170) return front && r < (st === 'station' ? 0.45 : 0.16) ? 'shophouse' : 'house'; if (A < 420) return st === 'factory' ? (r < 0.7 ? 'factory' : 'apart') : r < 0.62 ? 'apart' : r < 0.85 ? 'house' : 'factory'; return st === 'factory' ? 'factory' : r < 0.45 ? 'ware' : r < 0.75 ? 'plainOffice' : 'factory';
}

// 実在データの建物：屋根（平ら／瓦）・実測の高さ・広さ・堅ろうかどうかから種類を決める（用途は推定）
// 横浜：用途のデータがまだ無い建物の種類を、街の性格（業務・港・中華街・商店街）と大きさから決める。決められない物は null（下の共通の決め方へ）
function classifyYoko(B, st, A, r, box) {
  const { t, h, R } = B; if (R.use === 11 && !B.kind && t !== 9 && t !== 2 && A > 60) return 'parking';
  if ((B.kind === 'hall' || B.kind === 'mall' || B.kind === 'store' || B.kind === 'parking') && !B.fix) { // 「施設」「店の入る建物」とだけ分かっている物：PLATEAU の用途と高さで、学校・病院・駐車場・高層の事務所を見分ける
    const u = R.use; if (u === 7) return 'school'; if (u === 8) return 'hospital'; if (u === 11) return 'parking'; if (u === 1 || u === 2) return 'mansion'; if (h > 40) return h > 70 || A > 1500 ? 'curtain' : 'office'; }
  if (R.use || B.kind || t === 9 || t === 2) return null; const flat = R.flat || t === 1, biz = st === 'office' || st === 'waterfront' || st === 'historic' || st === 'station';
  if (st === 'port' && A > 40) return h < 34 && A > 260 ? (A > 800 || r < 0.6 || !flat ? 'ware' : 'factory') : h > 8 ? 'office' : A < 120 && !flat ? 'house' : 'plainOffice';
  // 資料で種類が決まらなかった建物（data/yoko_kinds.js に無い物）：高さ・広さ・細長さで決める。同じ所に並ぶ小さなビルだけ、壁の絵を 2 通りに
  const slab = box.W < 15 && box.L > box.W * 1.9 && A > 170, biz2 = biz || st === 'china' || st === 'shopping';
  if (biz && h > 60) return 'curtain'; if (biz2 && flat && h > 7) return slab && h > 14 && st !== 'waterfront' ? 'mansion' : A > 340 ? 'office' : r < 0.68 ? 'tile' : 'office'; if (st === 'china' && A > 40) return 'tile'; return null;
}
function classifyReal(B, st, A, r, box) {
  const { t, h, R } = B; if (B.kind) return B.kind; if (t === 9) return 'brick'; if (t === 2) return 'canopy'; if (A > 2500 && h < 45 && R.poi && R.poi.some((p) => /mall|department|super|discount/.test(p.c || ''))) return 'mall'; const thin = box.L / Math.max(1, box.W), home = st === 'residential' || st === 'hill' || st === 'shopping';
  const u = R.use; if (u === 5 || u === 6 || u === 11) return A < 60 ? 'shed' : u === 6 && !R.flat ? 'ware' : 'factory'; if (u === 2 && A > 60) return h > 8.5 || R.flat ? 'mansion' : 'apart'; if (u === 1 && h < 13) return A < 14 ? 'shed' : 'house'; if ((u === 7 || u === 8 || u === 13 || u === 4) && A > 90) return h > 8 && u === 4 && r < 0.4 ? 'office' : 'plainOffice';
  if (R.flat || t === 1) { if (h > 60) return r < 0.6 ? 'mansion' : 'curtain'; if (A > 1400 && h < 16 && (st === 'factory' || st === 'port')) return 'factory'; if (h > 8.5 && box.W < 19 && (home || r < 0.5)) return 'mansion'; if (A < 90) return h < 7 ? 'house' : 'tile'; return h > 8 ? (r < 0.65 ? 'office' : 'mansion') : A < 220 ? 'house' : 'plainOffice'; }
  if (A < 14) return 'shed'; if (A > 420) return home && box.W < 13 ? 'apart' : 'factory'; if (A > 150) return st === 'factory' && r < 0.6 ? 'factory' : thin > 1.9 && h > 6.4 ? 'apart' : 'house'; return 'house';
}
// 棟の向き（実測）に合わせて、外接の長方形の長い向きを取り直す
function alongRidge(o, a) { const c = Math.abs(o.ux * Math.cos(a) + o.uz * Math.sin(a)); const q = c > 0.7 ? o : { x: o.x, z: o.z, ux: -o.uz, uz: o.ux, L: o.W, W: o.L }; return q.ux * Math.cos(a) + q.uz * Math.sin(a) < 0 ? { ...q, ux: -q.ux, uz: -q.uz } : q; } // 向きの正負もそろえる（片流れの高い側）
// 商業・ホールの大きな壁（窓を増やす根拠は無いので、質感と光だけ）：足元の石張りの帯、柱形、上の笠木の帯。道に面した壁は 1 階の庇の下を明るく、下から壁を照らす
function bigWall(kit, B, E, base, h, tint, piers) { // piers：板張りの壁だけ柱形を出す（窓のある壁では窓をふさぐ）
  for (const e of E) { if (e.l < 6 || !e.road && e.l < 14) continue; const { a, b, l, nx, nz } = e, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l, C = kit.C, G = C.at('two', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2), P = (s, y, o) => [a[0] + tx * s + nx * o, y, a[1] + tz * s + nz * o], y0 = Math.max(base, kit.gnd((a[0] + b[0]) / 2 + nx, (a[1] + b[1]) / 2 + nz)), band = (g, s0, s1, lo, hi, o) => { g.quad(...P(s0, lo, o), ...P(s1, lo, o), ...P(s1, hi, o), ...P(s0, hi, o), nx, 0, nz); g.quad(...P(s0, hi, 0), ...P(s0, hi, o), ...P(s1, hi, o), ...P(s1, hi, 0), 0, 1, 0); };
    const top = base + h, lo = e.road && h >= 8 ? y0 + 5.4 : y0 + 0.9; /* 道側は庇から上だけ（看板・入口・店にかからない） */ G.rgb(tint, 0.42); band(G, 0, l, base - 0.6, y0 + 0.9, 0.05); G.rgb(tint, 0.62); band(G, 0, l, top - 0.7, top, 0.12);
    const n = Math.max(2, Math.round(l / 12)), d = l / n; if (piers) for (let k = 0; k <= n; k++) { const s = Math.min(l - 0.45, Math.max(0.45, k * d)); G.rgb(tint, 0.8); band(G, s - 0.4, s + 0.4, lo, top - 0.7, 0.16); G.rgb(0x1a1c1e, 0.7); for (const q of [-1, 1]) G.quad(...P(s + q * 0.4, lo, 0), ...P(s + q * 0.4, lo, 0.16), ...P(s + q * 0.4, top - 0.7, 0.16), ...P(s + q * 0.4, top - 0.7, 0), tx * q, 0, tz * q); }
    if (!e.road || h < 8) continue; const W = C.at('glow', a[0], a[1]), y = y0 + 5.15; G.rgb(0x54585c); band(G, 0.6, l - 0.6, y, y + 0.28, 0.42); G.quad(...P(0.6, y, 0), ...P(0.6, y, 0.42), ...P(l - 0.6, y, 0.42), ...P(l - 0.6, y, 0), 0, -1, 0); W.rgb(0xffdca8, 0.9); W.quad(...P(0.8, y - 0.1, 0.06), ...P(l - 0.8, y - 0.1, 0.06), ...P(l - 0.8, y, 0.06), ...P(0.8, y, 0.06), nx, 0, nz);
  }
}
// 南横浜の倉庫：1 階の帯（シャッター・通用口・外灯）と、上の波板。道側には鉄骨の細い庇（高さ 4.9m）
function dockWall(kit, g, e, base, h, u0, tint) {
  const { a, b, l, nx, nz } = e, D = CELL.dock, W = CELL.metal, n = Math.max(1, Math.round(l / D[0])), v = Math.floor(hash(a[1], a[0]) * 4), y1 = base + 4.8, q = (lo, hi, u, w, v0, v1) => g.quad(a[0], lo, a[1], b[0], lo, b[1], b[0], hi, b[1], a[0], hi, a[1], nx, 0, nz, u, v0, u + w, v1, Math.max(0, lo - base), hi - base);
  g.e0 = LAYER.dock; g.e2 = 190; q(base - 0.8, y1, u0, n, v, v + 1); g.e0 = LAYER.metal; g.e2 = 0; q(y1, base + h, u0, Math.max(1, Math.round(l / W[0])), 0, (h - 4.8) / W[1]);
  if (!e.road || h < 6.5) return; const G = kit.C.at('two', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2), P = (p, o, y) => [p[0] + nx * o, y, p[1] + nz * o], y = Math.max(y1, kit.gnd((a[0] + b[0]) / 2 + nx, (a[1] + b[1]) / 2 + nz) + 4.6) + 0.1; G.rgb(tint, 0.55); G.quad(...P(a, 0, y + 0.12), ...P(a, 0.9, y), ...P(b, 0.9, y), ...P(b, 0, y + 0.12), 0, 1, 0); G.rgb(tint, 0.8); G.quad(...P(a, 0.9, y - 0.16), ...P(b, 0.9, y - 0.16), ...P(b, 0.9, y), ...P(a, 0.9, y), nx, 0, nz);
}
// 南横浜の壁の絵：道に面した長い壁に、妻側（小窓だけ）の絵を使わない
function layerYoko(e, kind, h, m, r, r2, bx2, by, wall) {
  if (wall) return e.l < 2.5 ? 'plain' : wall; // 実物に合わせて壁を決めた館
  switch (kind) {
    case 'house': return r < 0.5 ? 'houseA' : r < 0.86 || !e.road ? 'houseB' : 'tile';
    case 'apart': case 'mansion': { const d = e.nx * bx2 + e.nz * by; if (d > 0.7) return e.l < 3.4 && m < 8 ? 'sideY' : 'balcony'; if (d < -0.7) return e.l < 3.4 && m < 8 ? 'sideY' : e.road ? 'balcony' : r2 < 0.75 ? 'corridor' : 'balcony'; return e.l > 11 ? (e.road || d > 0 ? 'balcony' : 'corridor') : 'sideY'; }
    case 'office': case 'plainOffice': return h < 5.5 && !e.road ? 'sideY' : r2 < 0.8 || e.road || e.l > 14 ? (r < 0.36 ? 'office' : r < 0.7 ? 'officeB' : 'officeC') : 'sideY'; case 'school': return e.l > 5 ? 'school' : 'plain'; case 'hospital': return e.l > 4 ? 'hotel' : 'plain';
    case 'curtain': return h < 5.5 && !e.road ? 'sideY' : 'curtain'; case 'hotel': return e.l > 5 || e.road ? 'hotel' : 'sideY'; case 'parking': return h > 5 ? 'deck' : 'plain'; case 'hall': case 'mall': return h > 11 ? (r < 0.34 ? 'clad' : r < 0.67 ? 'cladB' : 'cladC') : h > 6 ? 'panel' : 'plain';
    case 'store': return e.road || e.l > 12 ? (r < 0.5 ? 'tile' : 'officeB') : 'sideY'; case 'tile': case 'shophouse': return e.road || e.l < 3 ? 'tile' : r2 < 0.5 ? 'sideY' : 'tile'; case 'stone': return h > 7 && e.l > 3 ? 'stoneB' : 'stone'; case 'ware': case 'shed': return 'metal'; case 'factory': return 'factory'; case 'brick': return 'brick'; default: return 'plain';
  }
}
export function buildCity(kit, list) {
  kit.tick('bldPrep');
  const C = kit.C; for (const B of list) { if (!B.noOcc) kit.rasterPoly(B.pts, 1); }
  kit.tick('bld'); let n = 0, shops = 0; const kinds = {};
  for (const B of list) {
    let P = B.pts; const S = area(P), A = Math.abs(S); if (A < 4) continue; if (S < 0) P = [...P].reverse(); // 反時計回り（x,z の面積が正）→ 外向きの法線は (dz, -dx)
    const m = P.length, st = B.style || kit.style(B.cx, B.cz), [gx, gz] = B.R ? [B.R.group * 1.37, B.R.group * 0.61] : [B.cx, B.cz], r = hash(gx * 0.37, gz * 0.73), r2 = hash(gz * 0.91, gx * 0.19), base = B.base || 0;
    // 道に面した壁
    const E = []; let front = null, bf = 0;
    for (let j = 0; j < m; j++) { const a = P[j], b = P[(j + 1) % m], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue; const nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l, e = { a, b, l, nx, nz, road: 0 }; E.push(e);
      if (l < 2.4) continue; const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2; for (const d of [2, 4, 6, 8.5]) { const v = kit.look(mx + nx * d, mz + nz * d); if (v & 2) { e.road = d; break; } if ((v & 1) && d > 2) break; } if (e.road && l > bf) { bf = l; front = e; } }
    const RL = B.R; let bx0 = RL ? obb(P) : null; const yk = kit.area === 'yokohama', kind = RL ? (kit.area === 'yokohama' && classifyYoko(B, st, A, r, bx0)) || classifyReal(B, st, A, r, bx0) : classify(B, st, A, r, front); kinds[kind] = (kinds[kind] || 0) + 1; n++;
    if (kind === 'deck') { kit.real.deck(B, P, base, B.h, RL.roof); continue; }
    if (kind === 'canopy') { kit.real.canopy(B, P, base, B.h, RL.roof); continue; }
    if (RL && RL.ridge != null) bx0 = alongRidge(bx0, RL.ridge); let h = B.h; const g = C.at(B.h > 17 ? 'bldT' : 'bld', B.cx, B.cz); g.e1 = Math.floor(r * 251);
    const box = RL ? bx0 : kind === 'house' || kind === 'apart' || kind === 'shophouse' || kind === 'factory' || kind === 'ware' || kind === 'shed' || kind === 'mansion' ? obb(P) : null, fill = box ? A / (box.L * box.W) : 0;
    let roof = 'flat'; if ((kind === 'house' || kind === 'apart') && fill > 0.8 && box.W < 14) roof = r2 < 0.42 ? 'gable' : r2 < 0.82 ? 'hip' : 'shed'; else if (kind === 'shed' && fill > 0.85) roof = 'shed'; else if (kind === 'factory' && fill > 0.82 && box.L > 14) roof = r2 < 0.55 || st === 'factory' ? 'saw' : 'gable'; else if (kind === 'ware' && fill > 0.82) roof = 'gable';
    if (RL) roof = kind === 'brick' && (!yk || fill > 0.75) ? 'gable' : RL.flat ? 'flat' : fill < 0.86 ? 'inset' : RL.shape || (kind === 'factory' || kind === 'ware' || kind === 'apart' || box.L / box.W > 1.9 ? 'gable' : r2 < 0.5 ? 'gable' : 'hip'); // 屋根の形は実測
    if (RL) { if (roof !== 'flat') h = Math.max(2.4, h - (RL.rise || 1.2)); } else { if (kind === 'house' && h < 6) h = 5.6; if (roof !== 'flat' && kind === 'house') h -= 1.1; }
    const tint0 = RL && (kind === 'house' || kind === 'shophouse' || kind === 'apart') ? pick(CALM, r2) : pick(TINT[{ house: 'house', shophouse: 'tile', apart: 'house', shed: 'metal', ware: yk ? 'ware' : 'metal', factory: 'factory', plainOffice: 'office', hall: 'mall', store: 'tile', mall: yk ? 'mall' : 'office' }[kind] || kind] || TINT.office, r2 * 0.6 + r * 0.4), tint = B.tint || tint0; g.rgb(tint, 0.82 + r * 0.25);
    // 面ごとの層。マンション・アパートはベランダ側（南寄りの長い面）と廊下側（反対）
    const lit = B.lit ?? (yk ? { hotel: 118, hall: 90, mall: 128, store: 92, parking: 200, school: 16, hospital: 84 }[kind] : null) ?? { house: 95, apart: 105, mansion: 112, office: 88, plainOffice: 70, curtain: 96, tile: 92, shophouse: 90, stone: 105, ware: 0, factory: 40, shed: 0, brick: 238 }[kind] * (0.8 + r2 * 0.45);
    let by = 0, bx2 = 0; if (box && (kind === 'mansion' || kind === 'apart')) { by = box.ux; bx2 = -box.uz; if (by < 0) { by = -by; bx2 = -bx2; } } // 南＝+z
    const layerOf = yk ? (e) => layerYoko(e, kind, h, m, r, r2, bx2, by, B.wall) : (e) => { if (h < 5.5 && !e.road && (kind === 'office' || kind === 'plainOffice' || kind === 'curtain')) return 'side'; switch (kind) {
      case 'house': return r < 0.5 ? 'houseA' : r < 0.86 || (RL && !e.road) ? 'houseB' : RL ? 'tile' : 'houseB'; // 日本の戸建て：サイディング 5・モルタル 3.5・道側だけタイル 1.5
      case 'apart': case 'mansion': { const d = e.nx * bx2 + e.nz * by; return e.l < 3.4 && m < 8 ? 'side' : d > 0.7 ? 'balcony' : d < -0.7 ? (r2 < 0.75 ? 'corridor' : 'balcony') : 'side'; }
      case 'office': case 'plainOffice': return r2 < 0.8 || e.road ? 'office' : 'side'; case 'curtain': return 'curtain'; case 'tile': case 'shophouse': return e.road || e.l < 3 ? 'tile' : r2 < 0.5 ? 'side' : 'tile'; case 'stone': return 'stone'; case 'ware': return 'metal'; case 'mall': return h > 13 ? 'office' : 'plain'; case 'shed': return 'metal'; case 'factory': return 'factory'; case 'brick': return 'brick'; default: return 'plain'; } };
    for (const e of E) {
      const { a, b, l, nx, nz } = e, ln = l < 1.5 ? 'plain' : layerOf(e), c = CELL[ln], bays = Math.max(1, Math.round(l / c[0])), fl = ln === 'stoneB' ? Math.max(2, Math.round(h / c[1])) : Math.max(1, RL ? Math.ceil(h / c[1] - 0.32) : Math.round(h / c[1])), u0 = Math.floor(hash(a[0], a[1]) * 60) * 4 + (ln === 'side' ? 1 : 0); g.e0 = LAYER[ln]; g.e2 = Math.min(255, ln === 'corridor' ? 235 : (ln === 'side' || ln === 'sideY') && kind !== 'house' ? lit * 0.6 : lit); e.ln = ln;
      if (yk && kind === 'ware' && h > 5.2 && (e.road ? l > 7 : l > 14)) { dockWall(kit, g, e, base, h, u0, tint); continue; }
      if (ln === 'stoneB' && fl > 4) { const y0 = base - 0.8, d = (h + 0.8) / fl; for (let k = 0; k < fl; ) { const v = k === 0 ? 0 : k === fl - 1 ? 3 : 1, t = v === 1 ? Math.min(2, fl - 1 - k) : 1, lo = y0 + d * k, hi = lo + d * t; g.quad(a[0], lo, a[1], b[0], lo, b[1], b[0], hi, b[1], a[0], hi, a[1], nx, 0, nz, u0, v, u0 + bays, v + t, Math.max(0, lo - base), hi - base); k += t; } continue; } // 5 階から上：まん中の階だけくり返す（1 階と軒は 1 回）
      g.quad(a[0], base - (kind === 'house' ? 0.5 : 0.8), a[1], b[0], base - (kind === 'house' ? 0.5 : 0.8), b[1], b[0], base + h, b[1], a[0], base + h, a[1], nx, 0, nz, u0, 0, u0 + bays, fl, 0, h);
    }
    if (yk && (kind === 'hall' || kind === 'mall' || kind === 'store') && h > 6) bigWall(kit, B, E, base, h, tint, B.wall === 'panel' || (h <= 11 && !B.wall && kind !== 'store'));
    if (front && !RL) { const W = kind === 'ware' || kind === 'factory' || kind === 'shed'; for (const e of E) if (W ? e.road : e.ln === 'side') wallFit(kit, B, e, kind, base, h, tint, r); }
    // 屋根
    const top = base + h; g.e2 = 0; const flat = (y, dark) => { let T; if (m === 4 && fill4(P)) T = [[0, 1, 2], [0, 2, 3]]; else try { T = THREE.ShapeUtils.triangulateShape(P.map((p) => new THREE.Vector2(p[0], p[1])), []); } catch { T = []; } g.e0 = LAYER.plain; g.rgb(dark, RL ? 1.7 : 1); g.need(m, T.length * 3); const k = g.n; for (const p of P) g.v(p[0], y, p[1], 0, 1, 0, p[0] * 0.25, p[1] * 0.25, 255); for (const t of T) g.i3(k + t[0], k + t[2], k + t[1]); };
    if (roof === 'inset') inset(g, P, top, RL.roof, kind, RL.rise);
    else if (roof === 'flat') { const par = (yk && (kind === 'hotel' || kind === 'hall' || kind === 'mall' || kind === 'store' || kind === 'parking' || kind === 'school' || kind === 'hospital')) || kind === 'mansion' || kind === 'office' || kind === 'tile' || kind === 'stone' || kind === 'shophouse' || kind === 'curtain' || kind === 'brick'; flat(top, RL ? RL.roof : 0x6a6a6c); if (par) { g.e0 = LAYER.plain; g.rgb(tint, 0.95); for (const e of E) if (e.l > 1) { const { a, b, nx, nz } = e, o = kind === 'stone' || kind === 'brick' ? 0.4 : 0.06, p = kind === 'stone' ? 1.0 : 0.85; g.quad(a[0] + nx * o, top - (o > 0.1 ? 0.5 : 0), a[1] + nz * o, b[0] + nx * o, top - (o > 0.1 ? 0.5 : 0), b[1] + nz * o, b[0] + nx * o, top + p, b[1] + nz * o, a[0] + nx * o, top + p, a[1] + nz * o, nx, 0, nz, 0, 0, e.l / 4, 0.3, 255, 255); g.quad(a[0], top, a[1], b[0], top, b[1], b[0], top + p, b[1], a[0], top + p, a[1], -nx, 0, -nz, 0, 0, e.l / 4, 0.3, 255, 255); } } }
    else pitched(g, box, base, top, roof, kind, tint, r, r2, RL);
    // 屋上：階段室・水槽・室外機
    if (roof === 'flat' && kind !== 'shed' && h > 8.5 && A > 90) { const G = C.at(h > 26 ? 'big' : 'tree', B.cx, B.cz); G.rgb(tint, 0.8); const o = box || obb(P), rot = Math.atan2(-o.uz, o.ux), k = Math.min(1, Math.sqrt(A) / 26); if (o.W > 7 && A / (o.L * o.W) > 0.6) { G.box(o.x + o.ux * o.L * 0.2, top, o.z + o.uz * o.L * 0.2, 5.5 * k + 1, 2.9, 4 * k + 1, rot); G.rgb(0xb8bcbe); if (r2 < 0.6) G.box(o.x - o.ux * o.L * 0.22, top, o.z - o.uz * o.L * 0.22, 2.4, 2.1, 2, rot); if (kind !== 'mansion') for (let q = -1; q < 2; q++) G.box(o.x + q * 2.2 * o.ux, top, o.z + q * 2.2 * o.uz, 1.4, 1.2, 0.9, rot);
      if (h > 60) { const e = C.at('glow', o.x, o.z); e.rgb(0xff2a20); if (r < 0.7) kit.red?.(o.x, top + 4.2, o.z); }
      if (!RL && h > 9 && h < 40 && front && bf > 7 && r2 > 0.62 && ['station', 'shopping', 'china', 'office', 'factory', 'residential'].includes(st)) billboard(kit, front, top, r); } }
    // 1 階
    if (RL) shops += realFront(kit, B, E, kind, st, base, h, r); else if (front && !B.noShop) shops += street(kit, B, E, kind, st, base, h, r, r2);
  }
  kit.tick('bldEnd'); kit.bldKinds = kinds; kit.shopN = shops; return n;
}
// 傾いた屋根（切妻・寄棟・片流れ・のこぎり）
// 四角でない家：軒から内側へ寄せた寄棟ふうの屋根（外形のとおり）
function inset(g, P, y, col, kind, rise) {
  const n = P.length, metal = kind === 'factory' || kind === 'ware' || kind === 'shed', A = Math.abs(area(P)); let per = 0; for (let i = 0; i < n; i++) per += Math.hypot(P[(i + 1) % n][0] - P[i][0], P[(i + 1) % n][1] - P[i][1]); const N = P.map((p, i) => { const q = P[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; });
  let d = Math.min(3.6, (A / per) * 1.1), Q = null; for (let k = 0; k < 5; k++, d *= 0.6) { const T = P.map((p, i) => { const a = N[(i + n - 1) % n], b = N[i], c = 1 + a[0] * b[0] + a[1] * b[1], f = d / Math.max(0.35, c); return [p[0] - (a[0] + b[0]) * f, p[1] - (a[1] + b[1]) * f]; }); if (area(T) > A * 0.03 && T.every((p, i) => { const q = T[(i + 1) % n], a = P[i], b = P[(i + 1) % n]; return (q[0] - p[0]) * (b[0] - a[0]) + (q[1] - p[1]) * (b[1] - a[1]) >= -0.01; })) { Q = T; break; } }
  const lift = metal ? 1.9 : 2.1; /* 屋根の絵の暗さの分を持ち上げる */ g.e2 = 0; g.e0 = metal ? LAYER.metal : LAYER.roof; g.rgb(col, lift); if (!Q) { Q = P; d = 0; } const H = d ? Math.min(d * 0.7, rise || d * 0.5) : 0; if (d) for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], c = Q[(i + 1) % n], e = Q[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.05) continue; g.quad(a[0] + N[i][0] * 0.3, y - 0.1, a[1] + N[i][1] * 0.3, b[0] + N[i][0] * 0.3, y - 0.1, b[1] + N[i][1] * 0.3, c[0], y + H, c[1], e[0], y + H, e[1], N[i][0] * 0.45, 0.89, N[i][1] * 0.45, 0, 0, l / 3.6, d / 3.6, 255, 255); }
  let T = []; try { T = THREE.ShapeUtils.triangulateShape(Q.map((p) => new THREE.Vector2(p[0], p[1])), []); } catch { T = []; } g.rgb(col, lift * 0.94); for (const [a, b, c] of T) g.tri(Q[a][0], y + H, Q[a][1], Q[b][0], y + H, Q[b][1], Q[c][0], y + H, Q[c][1], 0, 1, 0, [Q[a][0] / 3.6, Q[a][1] / 3.6, Q[b][0] / 3.6, Q[b][1] / 3.6, Q[c][0] / 3.6, Q[c][1] / 3.6]);
}
function pitched(g, o, base, y, roof, kind, wall, r, r2, R = null) {
  const ov = R ? (kind === 'house' || kind === 'apart' ? 0.3 : 0.2) : kind === 'house' ? 0.5 : kind === 'apart' ? 0.45 : 0.25, L = o.L / 2 + ov, W = o.W / 2 + ov, metal = kind === 'ware' || kind === 'factory' || kind === 'shed', H = R && R.rise > 0.3 ? Math.min(R.rise, o.W * 0.42) : metal ? Math.min(2.6, o.W * 0.13) : Math.max(1.1, Math.min(2.7, o.W * 0.25)), col = R ? R.roof : metal ? pick([0x7a868a, 0x5e6e74, 0x86807a, 0x6a7a70], r2) : pick(TINT.roof, r), P = (a, h, b) => [o.x + o.ux * a - o.uz * b, y + h, o.z + o.uz * a + o.ux * b], N = (a, h, b) => { const l = Math.hypot(a, h, b) || 1; return [(o.ux * a - o.uz * b) / l, h / l, (o.uz * a + o.ux * b) / l]; };
  const q = (A, B, C, D, n, u, v) => g.quad(...A, ...B, ...C, ...D, ...n, 0, 0, u / 3.6, v / 3.6, 255, 255), t = (A, B, C, n) => { g.tri(...A, ...B, ...C, ...n); }, RL = metal ? LAYER.metal : LAYER.roof;
  const eave = () => { g.rgb(0x8a8680, 0.8); g.e0 = LAYER.plain; for (const s of [-1, 1]) q(P(-L, -0.16, s * W), P(L, -0.16, s * W), P(L, 0.02, s * W), P(-L, 0.02, s * W), N(0, 0, s), 2 * L, 0.2); for (const s of [-1, 1]) q(P(s * L, -0.16, -W), P(s * L, -0.16, W), P(s * L, 0.02, W), P(s * L, 0.02, -W), N(s, 0, 0), 2 * W, 0.2); g.quad(...P(-L, -0.16, -W), ...P(L, -0.16, -W), ...P(L, -0.16, W), ...P(-L, -0.16, W), 0, -1, 0, 0, 0, 1, 1, 255, 255); };
  g.e0 = RL; g.rgb(col, R ? (metal ? 1.9 : 2.1) : 1);
  if (roof === 'saw') { // のこぎり屋根：北向きの明かり取り
    const n = Math.max(2, Math.round(o.L / 7)), d = o.L / n, h = 2.6, G0 = o.L / 2, w = o.W / 2 + 0.2; for (let k = 0; k < n; k++) { const a = -G0 + k * d, b = a + d; g.e0 = LAYER.metal; g.e2 = 0; g.rgb(col); q(P(a, 0, -w), P(a, 0, w), P(b, h, w), P(b, h, -w), N(-h, d, 0), o.W, d); g.e0 = LAYER.factory; g.e2 = 130; g.rgb(0xb0b4b0); const bays = Math.max(1, Math.round(o.W / 4.4)), u0 = Math.floor(r * 40) * 4; g.quad(...P(b, 0, -w), ...P(b, 0, w), ...P(b, h, w), ...P(b, h, -w), ...N(1, 0, 0), u0, 1.32, u0 + bays, 1.76, 255, 255); g.e2 = 0; g.e0 = LAYER.metal; g.rgb(wall, 0.8); for (const s of [-1, 1]) t(P(a, 0, s * w), P(b, 0, s * w), P(b, h, s * w), N(0, 0, s)); } return;
  }
  if (roof === 'shed') { const h = R && R.rise ? Math.min(R.rise, o.W * 0.4) : Math.min(1.6, o.W * 0.16); q(P(-L, 0, -W), P(L, 0, -W), P(L, h, W), P(-L, h, W), N(0, 2 * W, -h), 2 * L, 2 * W); g.e0 = LAYER.plain; g.rgb(wall, 0.85); q(P(-L + ov, 0, W - ov), P(L - ov, 0, W - ov), P(L - ov, h, W - ov), P(-L + ov, h, W - ov), N(0, 0, 1), 2 * L, h); for (const s of [-1, 1]) t(P(s * (L - ov), 0, -W + ov), P(s * (L - ov), 0, W - ov), P(s * (L - ov), h, W - ov), N(s, 0, 0)); return; }
  const rl = roof === 'hip' ? Math.max(0, L - W) : L, sl = Math.hypot(W, H); for (const s of [-1, 1]) q(P(-L, 0, s * W), P(L, 0, s * W), P(rl, H, 0), P(-rl, H, 0), N(0, W, s * H), 2 * L, sl);
  if (roof === 'hip') for (const s of [-1, 1]) t(P(s * L, 0, -W), P(s * L, 0, W), P(s * rl, H, 0), N(s * H, W, 0)); else { g.e0 = metal ? LAYER.metal : LAYER.plain; g.rgb(wall, 0.9); for (const s of [-1, 1]) t(P(s * (L - ov), 0, -W + ov * 0.6), P(s * (L - ov), 0, W - ov * 0.6), P(s * (L - ov), H * 0.96, 0), N(s, 0, 0)); }
  if (!metal) eave();
}
function billboard(kit, e, top, r) {
  const w = Math.min(9, e.l * 0.8), h = w * 0.375, x = (e.a[0] + e.b[0]) / 2 - e.nx * 0.6, z = (e.a[1] + e.b[1]) / 2 - e.nz * 0.6, tx = e.nz, tz = -e.nx, s = kit.C.at('shop', x, z), g = kit.C.at('tree', x, z), y = top + 1.4, k = Math.floor(((r * 137) % 1) * 6.99); s.rgb(0xffffff, 0.8); // 文字の右＝外から見た右
  const [u0, v0, u1, v1] = boardUV(k); s.quad(x - tx * w / 2, y, z - tz * w / 2, x + tx * w / 2, y, z + tz * w / 2, x + tx * w / 2, y + h, z + tz * w / 2, x - tx * w / 2, y + h, z - tz * w / 2, e.nx, 0, e.nz, u0, v0, u1, v1);
  g.rgb(0x55585c); g.quad(x - e.nx * 0.2 - tx * w / 2, y, z - e.nz * 0.2 - tz * w / 2, x - e.nx * 0.2 + tx * w / 2, y, z - e.nz * 0.2 + tz * w / 2, x - e.nx * 0.2 + tx * w / 2, y + h, z - e.nz * 0.2 + tz * w / 2, x - e.nx * 0.2 - tx * w / 2, y + h, z - e.nz * 0.2 - tz * w / 2, -e.nx, 0, -e.nz); for (const q of [-0.4, 0, 0.4]) g.box(x + tx * w * q - e.nx * 0.1, top - 0.2, z + tz * w * q - e.nz * 0.1, 0.14, 1.7, 0.14);
}
// 店を選ぶ：同じ店は 130m 以内に置かない。並びの中で一番遠い店が 120m より近ければ −1（店にしない）
export function pickShop(kit, S, id, x, z, log = 'shopLog') { // log：店は shopLog、建物の館名（店ではない）は nameLog に記録
  const R = kit[log] || (kit[log] = new Map()), j = Math.max(0, S.indexOf(id)); let best = -1, bd = -1; for (let t = 0; t < S.length; t++) { const c = S[(j + t) % S.length]; let d = 1e9; for (const v of R.get(c) || []) { const e = Math.hypot(v[0] - x, v[1] - z); if (e < d) d = e; } if (d > bd) { bd = d; best = c; } if (d > 130) break; }
  if (bd < 120) return -1; (R.get(best) || R.set(best, []).get(best)).push([x, z]); return best;
}
// 袖看板：近く（70m 以内）にない文字だけを選ぶ。なければ −1（出さない）
function pickVs(kit, V, k, x, z) {
  const R = kit.vsLog || (kit.vsLog = new Map()); for (let t = 0; t < V.length; t++) { const v = V[(k + t) % V.length], w = kit.shops.vsigns[v][0], P = R.get(w) || R.set(w, []).get(w); if (P.some((p) => Math.hypot(p[0] - x, p[1] - z) < 70)) continue; P.push([x, z]); return v; }
  return -1;
}
// 薄い店の列（建物のデータがない通りの側に立てる。奥行き 2.4m）。x,z：間口のまんなか、nx,nz：通りの向き
export function stall(kit, x, z, nx, nz, w, id, y = 0) {
  const { shops } = kit.shops, s = shops[id], G = kit.C.at('shop', x, z), g = kit.C.at('tree', x, z), T = kit.C.at('two', x, z), sx = nz, sz = -nx, H = 3.3, rot = Math.atan2(nx, nz), sg = shopUV(id).sign, bd = shopUV(s[6] ?? id).body, e = w / 2 - 0.06, Q = (u, y0, y1, o) => G.quad(x - sx * e + nx * o, y + y0, z - sz * e + nz * o, x + sx * e + nx * o, y + y0, z + sz * e + nz * o, x + sx * e + nx * o, y + y1, z + sz * e + nz * o, x - sx * e + nx * o, y + y1, z - sz * e + nz * o, nx, 0, nz, ...u);
  g.rgb(pick([0xb8ac98, 0x9a9488, 0xc4bcae, 0xa89078], hash(x, z))); g.box(x - nx * 1.2, y - 0.2, z - nz * 1.2, w, H + 0.9, 2.4, rot); g.rgb(0x5a5a58); g.box(x - nx * 1.2, y + H + 0.7, z - nz * 1.2, w + 0.1, 0.14, 2.6, rot); G.rgb(0xffffff, 0.72); Q(bd, 0, H - 0.82, 0.04); G.rgb(0xffffff, 0.8); Q(sg, H - 0.82, H, 0.4); T.rgb(pick([0x8a2a24, 0x2a5a44, 0x24406a, 0xb89a5a], hash(z, x)));
  T.quad(x - sx * e + nx * 1.2, y + H - 1.3, z - sz * e + nz * 1.2, x + sx * e + nx * 1.2, y + H - 1.3, z + sz * e + nz * 1.2, x + sx * e + nx * 0.4, y + H - 0.82, z + sz * e + nz * 0.4, x - sx * e + nx * 0.4, y + H - 0.82, z - sz * e + nz * 0.4, nx * 0.5, 0.8, nz * 0.5); kit.pool(x + nx * 2.2, z + nz * 2.2, sx, sz, w * 1.5, 6, new THREE.Color(s[4] || '#ffe0b0').getHex(), 0.225);
}
// 窓の少ない大きな壁：避難階段・配管・貼り紙の看板。倉庫には棟の番号・帯・雨どい・高窓
function wallFit(kit, B, e, kind, base, h, tint, r) {
  const { a, b, l, nx, nz } = e, C = kit.C, tx = -(b[0] - a[0]) / l, tz = -(b[1] - a[1]) / l, at = (s, o) => [b[0] + tx * s + nx * o, b[1] + tz * s + nz * o], k = hash(a[0] * 0.7, b[1] * 0.3), rot = Math.atan2(nx, nz), g = C.at('tree', a[0], a[1]), m = at(l / 2, 0), clear = (o) => [0.2, 0.5, 0.8].every((f) => { const p = at(l * f, o); return !(kit.look(...p) & 19); });
  const pipe = (s) => { const p = at(s, 0.09); g.rgb(0x9a9a94); g.box(p[0], base, p[1], 0.11, h, 0.11, rot); };
  if (kind === 'ware' || kind === 'factory' || kind === 'shed') {
    if (l < 9 || h < 5) return; pipe(0.4); pipe(l - 0.4); const T = C.at('two', ...m), band = (y0, y1, c, o = 0.05) => { const p = at(0, o), q = at(l, o); T.rgb(c); T.quad(p[0], base + y0, p[1], q[0], base + y0, q[1], q[0], base + y1, q[1], p[0], base + y1, p[1], nx, 0, nz); }; band(-0.2, 0.75, 0x7c7c78); const c = pick([0x2a5a8a, 0xa84a2a, 0x3a7a5a, 0xc8a030], hash(B.cx, B.cz)); band(h - 1.5, h - 0.9, c);
    const G = C.at('glow', ...m), nw = Math.floor(l / 5.5); for (let i = 0; i < nw; i++) { const p = at((i + 0.5) * (l / nw), 0.06), w = 1.3, on = hash(i * 3.1 + a[0], a[1]) < 0.3; (on ? G : T).rgb(on ? 0xffe4b0 : 0x2a323a, on ? 0.7 : 1); (on ? G : T).quad(p[0] - tx * w, base + h - 3.1, p[1] - tz * w, p[0] + tx * w, base + h - 3.1, p[1] + tz * w, p[0] + tx * w, base + h - 2.3, p[1] + tz * w, p[0] - tx * w, base + h - 2.3, p[1] - tz * w, nx, 0, nz); }
    if (l > 12 && h > 6.6) { const N = kit.shops.nums, i = N[Math.floor(hash(B.cx, B.cz) * 9) % (kind === 'factory' ? 12 : 9)], u = shopUV(kind === 'factory' ? N[9 + (Math.floor(k * 9) % 3)] : i).sign, w = Math.min(5.2, l * 0.3), y = base + Math.max(h * 0.5, 5), p = at(l * (0.3 + 0.4 * k), 0.09), S = C.at('shop', ...m); S.rgb(0xffffff, 0.34); S.quad(p[0] - tx * w / 2, y, p[1] - tz * w / 2, p[0] + tx * w / 2, y, p[1] + tz * w / 2, p[0] + tx * w / 2, y + w * 0.219, p[1] + tz * w / 2, p[0] - tx * w / 2, y + w * 0.219, p[1] - tz * w / 2, nx, 0, nz, ...u); }
    return;
  }
  if (l < 5.5 || h < 8.5) return; pipe(l * 0.12); if (l > 12) pipe(l * 0.88);
  if (k < 0.42 && h < 48 && l > 7 && clear(1.6) && clear(0.8)) { // 避難階段
    const fl = Math.round(h / 3), s0 = l * 0.5 - 2.1; g.rgb(0x8a9294); for (const s of [s0, s0 + 4.2]) { const p = at(s, 1.3); g.box(p[0], base, p[1], 0.12, h + 0.6, 0.12, rot); } const T = C.at('two', ...m); for (let f = 1; f <= fl; f++) { const y = base + (f * h) / fl - 0.35, d = f & 1, p = at(d ? s0 + 0.45 : s0 + 3.75, 0.7), o = at(d ? s0 + 0.9 : s0 + 3.3, 0.7), q = at(d ? s0 + 3.3 : s0 + 0.9, 0.7), y0 = y - h / fl; g.rgb(0x7a8284); g.box(p[0], y, p[1], 0.95, 0.1, 1.3, rot); g.beam(q[0], Math.max(base, y0), q[1], o[0], y, o[1], 0.8, 0.14); T.rgb(0xa4acae); const u = at(s0, 1.32), v = at(s0 + 4.2, 1.32); T.quad(u[0], y + 0.15, u[1], v[0], y + 0.15, v[1], v[0], y + 1.0, v[1], u[0], y + 1.0, u[1], nx, 0, nz); if (f % 2) { const G = C.at('glow', ...m), w = at(l * 0.5, 0.12); G.rgb(0xe8f4e8, 0.8); G.box(w[0], y + 2.1, w[1], 0.5, 0.12, 0.1, rot); } }
  } else if (k > 0.72 && !kit.noAds?.(B.cx, B.cz) && h < 40 && l > 7) { const w = Math.min(7, l * 0.62), y = base + Math.min(h - w * 0.375 - 1, h * 0.62), u = boardUV(Math.floor(((k * 97) % 1) * 6.99)), p = at(l / 2, 0.1), S = C.at('shop', ...m); S.rgb(0xffffff, 0.42); S.quad(p[0] - tx * w / 2, y, p[1] - tz * w / 2, p[0] + tx * w / 2, y, p[1] + tz * w / 2, p[0] + tx * w / 2, y + w * 0.375, p[1] + tz * w / 2, p[0] - tx * w / 2, y + w * 0.375, p[1] - tz * w / 2, nx, 0, nz, ...u); for (const f of [-0.3, 0.3]) { const q = at(l / 2 + w * f, 0.5); g.rgb(0x44484c); g.box(q[0], y + w * 0.375 + 0.1, q[1], 0.24, 0.14, 0.7, rot); } } else if (h > 9) { const T = C.at('two', ...m); T.rgb(tint, 0.62); for (const y of [0.34, 0.67]) { const p = at(0, 0.05), q = at(l, 0.05); T.quad(p[0], base + h * y, p[1], q[0], base + h * y, q[1], q[0], base + h * y + 0.22, q[1], p[0], base + h * y + 0.22, p[1], nx, 0, nz); } }
}
// 1 階の店先・シャッター・玄関（道に面した壁だけ）。袖看板・自販機・店からもれる光も
function street(kit, B, E, kind, st, base, h, r, r2) {
  const C = kit.C, { shops: SHOPS, by: byStyle, vs: VS } = kit.shops, only = (k) => byStyle[k][0]; let cnt = 0; const S0 = st; if (st === 'shopping' && kit.shopStyle) st = kit.shopStyle(B.cx, B.cz) || st;
  const S = byStyle[st] || byStyle.residential, dens = { china: 1, shopping: 0.95, noge: 0.95, station: 0.85, historic: 0.75, office: 0.7, waterfront: 0.6, residential: 0.34, hill: 0.2, factory: 0.3, port: 0.25 }[st];
  for (const e of E) {
    if (!e.road || e.l < 2.9) continue; const cw = kind === 'house' ? 3.4 : kind === 'ware' || kind === 'factory' ? 6 : 4.3, n = Math.max(1, Math.round(e.l / cw)) , w = e.l / n, H = Math.min(kind === 'stone' || kind === 'curtain' ? 4 : 3.45, h - 0.4), near = e.road <= (S0 === 'china' || S0 === 'shopping' ? 9 : 6.5);
    // 道側から見て左端＝ b（反時計回りの外形なので a→b は外から見て右→左）
    const ox = e.b[0], oz = e.b[1], sx = -(e.b[0] - e.a[0]) / e.l, sz = -(e.b[1] - e.a[1]) / e.l; let shop = -1, left = 0, prev = null, sidx = Math.floor(hash(e.a[0], e.a[1]) * 97);
    for (let k = 0; k < n; k++) {
      const q = hash(e.a[0] + k * 3.1, e.a[1] - k), live = S0 === 'china' || S0 === 'shopping', x = ox + sx * (k + 0.5) * w, z = oz + sz * (k + 0.5) * w, yb = Math.max(base, kit.gnd(x + e.nx, z + e.nz) + 0.02); if (yb - base > 2.2) continue; let id = -1;
      if (kind === 'house') { if (k === (n > 1 && r < 0.5 ? 1 : 0)) id = only('door'); else if (q < 0.4) id = only('garage'); }
      else if (kind === 'ware' || kind === 'factory' || kind === 'shed') { if (q < 0.55) { const L = byStyle[st === 'port' ? 'port' : 'factory'].filter((i) => SHOPS[i][0] === 'shutter'); id = L[Math.floor(q * 977) % L.length]; } }
      else if (kind === 'brick') id = -1; else if (kind === 'stone') id = k === (n >> 1) ? only('stonedoor') : q < dens * 0.7 ? S[(sidx + k) % S.length] : -1;
      else if (kind === 'apart') id = k === 0 ? only('door') : q < 0.3 ? only('pilotis') : -1;
      else if (kind === 'curtain' || (kind === 'office' && st === 'office')) id = q < 0.22 ? S[(sidx + k) % S.length] : only('lobby');
      else if (kind === 'mansion' || kind === 'office' || (kind === 'plainOffice' && h > 5.5)) { if (k === (n >> 1)) id = only(kind === 'mansion' ? 'entrance' : 'lobby'); else if (q < (live ? 0.92 : dens * 0.75)) id = S[(sidx + k) % S.length]; else if (k === 0 && q < 0.85) id = only('pilotis'); else id = byStyle.closed[k % 2]; }
      else { if (q < dens) id = S[(sidx + k) % S.length]; else if (q < dens + (1 - dens) * 0.5) id = byStyle.closed[k & 1]; else id = only('entrance'); }
      if (id < 0) continue; let ext = false; const pv = prev; prev = null; if (SHOPS[id][1] && SHOPS[id][0] !== 'shutter') { let p = near ? pickShop(kit, S, id, x, z) : -1; if (p < 0 && near && live && !pv) { const A = kit.shopRest || (kit.shopRest = [...new Set(['residential', 'station', 'historic', 'waterfront', 'office'].flatMap((k) => byStyle[k] || []))].filter((i) => SHOPS[i][1] && SHOPS[i][0] !== 'shutter' && SHOPS[i][0] !== 'bank')); p = pickShop(kit, A, A[Math.floor(q * 9973) % A.length], x, z); } if (p >= 0) prev = { id: p }; else if (pv && live) ext = true; id = p >= 0 ? p : ext ? pv.id : // 名前が足りない所は、となりの店を 2 間ぶんの広い店にする
         q * 91 % 1 < (S0 === 'china' || S0 === 'shopping' ? 0.25 : 0.45) ? byStyle.closed[k & 1] : only(S0 === 'shopping' || S0 === 'historic' ? 'lobby' : 'entrance'); }
      const [type, name, , , li, , same] = SHOPS[id], uv = same === undefined ? shopUV(id) : { sign: shopUV(id).sign, body: shopUV(same).body }, G = C.at('shop', x, z), isShop = !!name, dark = type === 'closed' || type === 'closed2' || type === 'garage' || type === 'shutter'; const ww = w * (kind === 'ware' || kind === 'factory' ? 0.72 : kind === 'house' ? 0.86 : 0.97), o = 0.07;
      const quad = (u, y0, y1, o0, o1) => G.quad(x - sx * ww / 2 + e.nx * o0, y0, z - sz * ww / 2 + e.nz * o0, x + sx * ww / 2 + e.nx * o0, y0, z + sz * ww / 2 + e.nz * o0, x + sx * ww / 2 + e.nx * o1, y1, z + sz * ww / 2 + e.nz * o1, x - sx * ww / 2 + e.nx * o1, y1, z - sz * ww / 2 + e.nz * o1, e.nx, 0, e.nz, u[0], u[1], u[2], u[3]);
      G.rgb(0xffffff, dark ? 0.2 : type === 'door' || type === 'entrance' || type === 'pilotis' || type === 'stonedoor' ? 0.42 : 0.72); const hs = isShop ? H - 0.78 : H, hh = kind === 'house' ? Math.min(2.75, H) : H;
      if (isShop) {
        quad(uv.body, yb - 0.1, yb + hs, o, o); const d = [-0.48, 0, 0.48].some((f) => kit.onAny(x + sx * ww * f + e.nx * 0.42, z + sz * ww * f + e.nz * 0.42, 0.02, null)) ? 0.1 : 0.42; { const u = uv.sign, U = u[2] - u[0]; G.rgb(0xffffff, dark ? 0.34 : 0.8); quad(ext ? [u[0] + U * 0.03, u[1], u[0] + U * 0.035, u[3]] : u, yb + hs, yb + H, d, d); }
        const T = C.at('two', x, z); T.rgb(0x4a4642); for (const [y, s] of [[yb + hs, -1], [yb + H, 1]]) T.quad(x - sx * ww / 2 + e.nx * o, y, z - sz * ww / 2 + e.nz * o, x + sx * ww / 2 + e.nx * o, y, z + sz * ww / 2 + e.nz * o, x + sx * ww / 2 + e.nx * d, y, z + sz * ww / 2 + e.nz * d, x - sx * ww / 2 + e.nx * d, y, z - sz * ww / 2 + e.nz * d, 0, s, 0);
        if (!dark && near && type !== 'office' && type !== 'bank' && q * 7 % 1 < 0.6 && ![-0.47, 0, 0.47].some((f) => kit.onAny(x + sx * ww * f + e.nx * 1.25, z + sz * ww * f + e.nz * 1.25, 0.3, null))) { // ひさし
          const c = pick([0x8a2a24, 0x2a5a44, 0x24406a, 0xb89a5a, 0x5a3a2a], q * 13 % 1); T.rgb(c); const a = 1.25; T.quad(x - sx * ww * 0.47 + e.nx * a, yb + hs - 0.5, z - sz * ww * 0.47 + e.nz * a, x + sx * ww * 0.47 + e.nx * a, yb + hs - 0.5, z + sz * ww * 0.47 + e.nz * a, x + sx * ww * 0.47 + e.nx * d, yb + hs, z + sz * ww * 0.47 + e.nz * d, x - sx * ww * 0.47 + e.nx * d, yb + hs, z - sz * ww * 0.47 + e.nz * d, e.nx * 0.5, 0.8, e.nz * 0.5); }
        cnt++;
        if (S0 === 'china' && !dark) for (const f of [-0.33, 0.33]) if (!kit.onAny(x + sx * ww * f + e.nx * 0.95, z + sz * ww * f + e.nz * 0.95, 0.3, null)) kit.lantern(x + sx * ww * f + e.nx * 0.95, yb + hs - 0.18, z + sz * ww * f + e.nz * 0.95, 0.24);
      } else quad(uv.all, yb - 0.1, yb + hh, o, o);
      if (!dark && near) { const lk = type === 'door' ? 0.18 : isShop ? 0.42 : 0.28; kit.pool(x + e.nx * 2.6, z + e.nz * 2.6, sx, sz, ww * 1.5, 7.5, new THREE.Color(li || '#ffe0b0').getHex(), Math.min(lk, 0.225)); }
      // 袖看板（2 階の高さから）
      if (h > 6.8 && isShop && !ext && near && kind !== 'ware' && kind !== 'factory' && kind !== 'shed' && type !== 'shutter' && VS[st] && q * 31 % 1 < ({ china: 0.75, noge: 0.75, station: 0.7, shopping: kit.area === 'amagasaki' ? 0.55 : 0.3, historic: 0.25, residential: 0.25 }[st] ?? 0.15)) { const V = VS[st], X = x + sx * ww * 0.44, Z = z + sz * ww * 0.44, y = yb + Math.max(H + 0.35, 4.2), sh = Math.min(3.2, base + h - y - 0.3), sw = sh / 2.5, vk = sh > 1.6 ? pickVs(kit, V, Math.floor(q * 311) % V.length, X, Z) : -1; if (vk >= 0) { const v = vsignUV(vk); G.rgb(0xffffff, 0.8); for (const s of [-1, 1]) { const d = 0.09 * s, a = s > 0 ? 0.25 + sw : 0.25, b = s > 0 ? 0.25 : 0.25 + sw; G.quad(X + e.nx * a + sx * d, y, Z + e.nz * a + sz * d, X + e.nx * b + sx * d, y, Z + e.nz * b + sz * d, X + e.nx * b + sx * d, y + sh, Z + e.nz * b + sz * d, X + e.nx * a + sx * d, y + sh, Z + e.nz * a + sz * d, sx * s, 0, sz * s, v[0], v[1], v[2], v[3]); } } }
      // 自動販売機
      if ((dark || type === 'pilotis' || type === 'entrance') && near && q * 53 % 1 < 0.22) vending(kit, x + sx * ww * 0.3 + e.nx * 0.55, z + sz * ww * 0.3 + e.nz * 0.55, yb, e.nx, e.nz, q);
    }
  }
  return cnt;
}
export function vending(kit, x, z, y, nx, nz, q) {
  if (kit.onAny(x + nx * 0.4, z + nz * 0.4, 1, null)) return;
  const g = kit.C.at('tree', x, z), e = kit.C.at('glow', x, z), tx = nz, tz = -nx, rot = Math.atan2(nx, nz), col = pick([0xc01c1c, 0xe8ecf0, 0x1c4aa8], q * 17 % 1); g.rgb(col); g.box(x, y, z, 1.05, 1.85, 0.7, rot); const Q = (a0, a1, h0, h1, c, k = 1) => { e.rgb(c, k); e.quad(x + tx * a0 + nx * 0.36, y + h0, z + tz * a0 + nz * 0.36, x + tx * a1 + nx * 0.36, y + h0, z + tz * a1 + nz * 0.36, x + tx * a1 + nx * 0.36, y + h1, z + tz * a1 + nz * 0.36, x + tx * a0 + nx * 0.36, y + h1, z + tz * a0 + nz * 0.36, nx, 0, nz); };
  Q(-0.46, 0.46, 0.85, 1.75, 0xf4faff, 0.9); for (let j = 0; j < 3; j++) for (let k = 0; k < 6; k++) { e.rgb([0xd83a2a, 0x2a7ad8, 0x3aa85a, 0xe8b820, 0x5a3a2a][(j * 5 + k * 3) % 5]); const a = -0.4 + k * 0.14, h = 0.92 + j * 0.28; e.quad(x + tx * a + nx * 0.37, y + h, z + tz * a + nz * 0.37, x + tx * (a + 0.09) + nx * 0.37, y + h, z + tz * (a + 0.09) + nz * 0.37, x + tx * (a + 0.09) + nx * 0.37, y + h + 0.18, z + tz * (a + 0.09) + nz * 0.37, x + tx * a + nx * 0.37, y + h + 0.18, z + tz * a + nz * 0.37, nx, 0, nz); } kit.pool(x + nx * 1.3, z + nz * 1.3, tx, tz, 4.5, 4, 0xe8f4ff, 0.45);
}

// 実在データの 1 階：店は、実在の店のある建物だけに、同じ業種・架空の名前で。ほかは玄関だけ。商店街の並び（B.mall）は閉まったシャッターも
function realFront(kit, B, E, kind, st, base, h, r) {
  const { shops: S, by } = kit.shops, F = E.filter((e) => e.road && e.road <= 6 && e.l > 2.4).sort((a, b) => b.l - a.l); if (!F.length || kind === 'shed') return 0; let n = 0;
  const poi = (B.R.poi || []).map((p) => [p, shopsFor(kit, p.c, st)]).filter((q) => q[1].length);
  const unit = (e, s, w, id, sign) => {
    const sx = -(e.b[0] - e.a[0]) / e.l, sz = -(e.b[1] - e.a[1]) / e.l, x = e.b[0] + sx * s, z = e.b[1] + sz * s, yb = Math.max(base, kit.gnd(x + e.nx, z + e.nz) + 0.02), G = kit.C.at('shop', x, z), [type, , , , li, , same] = S[id], uv = same === undefined ? shopUV(id) : { sign: shopUV(id).sign, body: shopUV(same).body }, H = Math.min(3.3, h - 0.3), shop = !!S[id][1], dark = !shop && type !== 'door' && type !== 'entrance' && type !== 'lobby';
    const Q = (u, y0, y1, o) => G.quad(x - sx * w / 2 + e.nx * o, y0, z - sz * w / 2 + e.nz * o, x + sx * w / 2 + e.nx * o, y0, z + sz * w / 2 + e.nz * o, x + sx * w / 2 + e.nx * o, y1, z + sz * w / 2 + e.nz * o, x - sx * w / 2 + e.nx * o, y1, z - sz * w / 2 + e.nz * o, e.nx, 0, e.nz, ...u);
    G.rgb(0xffffff, dark ? 0.16 : shop ? 0.5 : 0.34); if (shop) { Q(uv.body, yb - 0.1, yb + H - 0.75, 0.06); if (sign) { G.rgb(0xffffff, 0.52); Q(uv.sign, yb + H - 0.75, yb + H, 0.12); } kit.pool(x + e.nx * 2.2, z + e.nz * 2.2, sx, sz, w * 1.4, 6, new THREE.Color(li || '#ffe0b0').getHex(), 0.16); } else Q(uv.all, yb - 0.1, yb + Math.min(2.7, H), 0.06);
  };
  const slots = []; for (const e of F) { const m = Math.max(1, Math.floor(e.l / 4.2)), w = Math.min(4.6, e.l / m), c0 = e.l / 2 - (w * (m - 1)) / 2; for (let k = 0; k < m; k++) { const s = c0 + w * k, x = e.b[0] - ((e.b[0] - e.a[0]) / e.l) * s, z = e.b[1] - ((e.b[1] - e.a[1]) / e.l) * s; kit.corridor.levelY = base; if (!kit.within(x + e.nx * 0.13, z + e.nz * 0.13, -0.3)) slots.push([e, s, w * 0.94, x, z]); } }
  // 南横浜の大きな建物：道側の壁のそば（10m 以内）にある店だけを 1 階に出す。奥や上の階の店は出さず、入口と館の名前（架空）にまとめる
  const big = kit.area === 'yokohama' && Math.abs(area(B.pts)) > 900; let left = 1e9;
  if (big) { const near = poi.filter(([p]) => slots.some(([, , , x, z]) => Math.hypot(x - p.x, z - p.z) < 10)); poi.length = 0; poi.push(...near); left = Math.max(1, Math.round(F.reduce((a, e) => a + e.l, 0) / 26));
    if (slots.length && kind !== 'ware' && kind !== 'factory' && kind !== 'mansion' && kind !== 'parking') { const L = by[kind === 'hotel' ? 'v_hotel' : kind === 'mall' || kind === 'hall' || kind === 'store' ? 'v_mall' : 'v_office'], i = slots.findIndex((q) => q[0] === F[0] && Math.abs(q[1] - F[0].l / 2) < q[2] * 0.6), [e, s, w, x, z] = slots.splice(Math.max(0, i), 1)[0]; unit(e, s, w, by.lobby[0]); const id = kind === 'hall' ? -1 : pickShop(kit, L, L[Math.floor(r * L.length)], x, z, 'nameLog'); if (id >= 0 && h > 6) { const sx = -(e.b[0] - e.a[0]) / e.l, sz = -(e.b[1] - e.a[1]) / e.l, W = Math.min(6.4, e.l * 0.7), y = Math.max(base, kit.gnd(x + e.nx, z + e.nz)) + 3.5, G = kit.C.at('shop', x, z), o = 0.14; G.rgb(0xffffff, 0.5); G.quad(x - sx * W / 2 + e.nx * o, y, z - sz * W / 2 + e.nz * o, x + sx * W / 2 + e.nx * o, y, z + sz * W / 2 + e.nz * o, x + sx * W / 2 + e.nx * o, y + W * 0.219, z + sz * W / 2 + e.nz * o, x - sx * W / 2 + e.nx * o, y + W * 0.219, z - sz * W / 2 + e.nz * o, e.nx, 0, e.nz, ...shopUV(id).sign); } } }
  for (const [p, ids] of poi) { if (!slots.length || left-- <= 0) break; let bi = 0, bd = 1e9; slots.forEach(([e, , , x, z], i) => { const d = Math.hypot(x - p.x, z - p.z) - Math.min(20, e.l) * 0.2; if (d < bd) { bd = d; bi = i; } }); const [e, s, w] = slots.splice(bi, 1)[0], j = pickShop(kit, ids, ids[Math.floor(hash(p.x, p.z) * ids.length) % ids.length], p.x, p.z), id = j >= 0 ? j : ids[Math.floor(hash(p.z, p.x) * ids.length) % ids.length]; unit(e, s, w, id, j >= 0); if (j >= 0) n++; (kit.realShops || (kit.realShops = [])).push([p.x, p.z, p.c, S[id][1], j >= 0]); }
  // 大きな店：道側の 1 階はガラス（推定）。南横浜は、壁ごとに 3 区画ずつ、服・飲食・雑貨・石張りの飾り窓・玄関ホールを変える
  if (kind === 'mall' && kit.area === 'yokohama') slots.forEach(([e, s, w], i) => {
    const q = Math.floor((s / w) / 3), t = Math.floor(((hash(e.a[0], e.a[1]) + q * 0.381) % 1) * 4.6); if (t > 3) return unit(e, s, w, by.lobby[0]);
    const X = -(e.b[0] - e.a[0]) / e.l, Z = -(e.b[1] - e.a[1]) / e.l, x = e.b[0] + X * s + e.nx * 0.06, z = e.b[1] + Z * s + e.nz * 0.06, y = Math.max(base, kit.gnd(x + e.nx, z + e.nz) + 0.02), g = kit.C.at(h > 17 ? 'bldT' : 'bld', B.cx, B.cz), c = i & 3; if ([-0.5, 0, 0.5].some((f) => kit.onAny(x + X * w * f, z + Z * w * f, 0.02, null))) return unit(e, s, w, by.lobby[0]); /* 壁が走れる範囲の端に接する所は、前に出る絵を貼らない */ g.rgb(0xffffff, 0.55); g.e0 = LAYER.front; g.e2 = 255; g.quad(x - X * w / 2, y - 0.1, z - Z * w / 2, x + X * w / 2, y - 0.1, z + Z * w / 2, x + X * w / 2, y + 3.2, z + Z * w / 2, x - X * w / 2, y + 3.2, z - Z * w / 2, e.nx, 0, e.nz, c, t, c + 1, t + 1, 0, 3.3);
  });
  else if (kind === 'mall') for (const [e, s, w] of slots) unit(e, s, w, by.lobby[0]);
  else if (B.mall) { for (const [e, s, w] of slots) if (e === F[0] || e.l > 3.5) unit(e, s, w, hash(s + e.a[0], e.a[1]) < 0.72 ? by.closed[Math.floor(hash(e.a[1], s) * 2) % 2] : by.entrance[0]); }
  else if (!poi.length && slots.length && !(big && kind !== 'mansion')) { const [e, s, w] = slots[Math.floor(r * Math.min(2, slots.length))]; if (kind === 'house' || kind === 'apart') unit(e, s, Math.min(w, 2.8), by.door[0]); else if (kind === 'mansion') unit(e, s, w, by.entrance[0]); else if (kind === 'office' || kind === 'curtain' || kind === 'plainOffice') unit(e, s, w, by.lobby[0]); }
  return n;
}
