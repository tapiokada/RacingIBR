// 走行中HUD（速度・タコメーター・ギア・ラップ・ミニマップ）
import { el } from './ui.js';
import { KeyGuide } from './guide.js';
import { NODES, AREAS } from '../data/map.js';
import { sideProximity, drawRadar, radarSetting } from './radar.js';
import { CITY_SPANS, ROUTE_COL } from './cityMap.js';

// 左下のマップの拡大率（全モード共通）
// 段階 lv の倍率は 2^lv（×1 は常に全体）。段階の数はマップの広さで変わる（×8 まで、それでも一辺 250m より広ければさらに倍に）
let mapZoomLv = 0, mapLevels = 4;
let cityLv = 0; // 街（南横浜・尼崎。setMapCity）の段階：CITY_SPANS（0＝自車のまわり約1.2km → 600m → 300m → 全体）
export function setCityZoomLevel(lv) { cityLv = Math.max(0, Math.min(CITY_SPANS.length - 1, lv | 0)); return cityLv; }
// 「マップの拡大率」キー：今のマップに合う段階を1つ進めて、設定に入れる
export function stepMapZoom(hud, settings) {
  if (hud?.city) settings.mapZoomCity = setCityZoomLevel((cityLv + 1) % CITY_SPANS.length);
  else settings.mapZoomLv = nextMapZoomLevel();
}
export function setMapZoomLevel(lv) { mapZoomLv = Math.max(0, Math.min(7, lv | 0)); return mapZoomLv; }
// キーで次の段階へ（今のマップの最後の段階の次は ×1）
// マップの向き：'north'＝北が上、'heading'＝進行方向が上
let mapUp = 'north';
export function setMapUp(v) { mapUp = v === 'heading' ? 'heading' : 'north'; return mapUp; }
// マップの凡例の出し方（B4）：'auto'＝最初の20秒とマップを拡大している間だけ（ほかは「凡例：M」の1行）／'always'＝いつも／'off'＝出さない
let legendMode = 'auto';
export function setLegendMode(v) { legendMode = ['always', 'off'].includes(v) ? v : 'auto'; return legendMode; }
export const LEGEND_SECONDS = 20;
export function nextMapZoomLevel() { return setMapZoomLevel(Math.min(mapZoomLv, mapLevels - 1) + 1 >= mapLevels ? 0 : Math.min(mapZoomLv, mapLevels - 1) + 1); }

// マップの印の色：自車＝赤（大きめ・白い縁取り）。ライバル＝まだ戦っていない明るい青（倒した緑より大きく、手前に描く）・倒した濃い緑・倒しておらず負けたことがあるオレンジ
export const MAP_COLORS = { self: '#ff2a2a', fresh: '#1fb6ff', defeated: '#11843a', lost: '#ff9a1f' };
export function rivalMapColor(st, id) {
  if (st?.defeated?.[id]) return MAP_COLORS.defeated;
  if (st?.lostTo?.[id]) return MAP_COLORS.lost;
  return MAP_COLORS.fresh;
}

// 文字の枠（左上・右上）：同じ中身なら作り直さず、変わるときも 1/20 秒に1回まで。毎フレーム作り直すと、
// 文字の並べ直しとメモリのごみで、長い走行（N-11 など）で引っかかる元になる
const HTML_MS = 50;
export function cachedHtml(node) {
  const D = typeof Element !== 'undefined' && Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  if (!D) return () => {};
  let last = null, want = null, at = 0;
  const put = (now) => { last = want; at = now; D.set.call(node, want); };
  Object.defineProperty(node, 'innerHTML', { configurable: true, get: () => D.get.call(node), set: (v) => { v = String(v); if (v === want && v === last) return; want = v; const now = performance.now(); if (v === '' || last === null || last === '' || now - at >= HTML_MS) put(now); } });
  return () => { if (want !== last) { const now = performance.now(); if (now - at >= HTML_MS) put(now); } };
}

export class Hud {
  constructor(parent) {
    this.root = el('div', { class: 'hud' });
    this.tl = el('div', { class: 'hud-tl' });
    this.tc = el('div', { class: 'hud-tc' });
    this.tr = el('div', { class: 'hud-tr' });
    this.flushHtml = [this.tl, this.tc, this.tr].map(cachedHtml);
    this.msg = el('div', { class: 'hud-msg' });
    this.sub = el('div', { class: 'hud-submsg' });
    this.prompt = el('div', { class: 'hud-prompt' });
    this.tach = el('canvas', { class: 'hud-tach', width: 640, height: 400 }); // 拡大表示でもにじまないよう2倍の解像度で描く
    this.map = el('canvas', { class: 'hud-map', width: 480, height: 480 });
    this.mirrorFrame = el('div', { class: 'hud-mirror' });
    this.viewLabel = el('div', { class: 'hud-view' });
    // 左上：コース名などの枠の下に LAP・タイム（中央の上はバックミラーと重なるので左へ）
    this.left = el('div', { class: 'hud-left' }, this.tl, this.tc);
    // 真横の車（H5）：画面の左右の端の光と、円形のレーダー（共通設定。既定は OFF）
    this.sideL = el('div', { class: 'hud-side left' });
    this.sideR = el('div', { class: 'hud-side right' });
    this.radar = el('canvas', { class: 'hud-radar', width: 240, height: 240 });
    this.root.append(this.sideL, this.sideR, this.left, this.tr, this.msg, this.sub, this.prompt, this.tach, this.map, this.radar, this.mirrorFrame, this.viewLabel);
    parent.appendChild(this.root);
    this.guide = new KeyGuide(this.root);
    this.msgT = 0;
    this.mapBounds = null;
  }

  destroy() { this.root.remove(); }

  // マップの凡例（B4。街・首都高・横浜・ニュルで使う）：[[色, 文字, 形('dot'|'ring'|'sq')], ...]。key：マップの拡大率のキーの表示（畳んだときの1行）
  // 最初の20秒と、マップを拡大している間だけ全部を出す（ほかは「凡例：M」の1行。共通設定の「マップの凡例」で いつも／出さない）
  setLegend(items, key = 'M') {
    this.legend?.remove();
    this.legendFull = el('div', { class: 'legend-full' }, ...items.map(([c, t, k = 'dot']) => el('div', {}, el('i', { class: k, style: k === 'ring' ? { borderColor: c } : { background: c } }), t)));
    this.legendMini = el('div', { class: 'legend-mini' }, this.city ? `${key}：マップの範囲` : `凡例：${key}（マップを拡大）`);
    this.legend = el('div', { class: 'hud-legend' }, this.legendFull, this.legendMini);
    this.legendT = 0;
    this.root.appendChild(this.legend);
    this.updateLegend(0);
  }
  updateLegend(dt) {
    if (!this.legend) return;
    this.legendT += dt;
    const full = legendMode === 'always' || (legendMode === 'auto' && (this.legendT < LEGEND_SECONDS || (!this.city && mapZoomLv > 0)));
    this.legend.style.display = legendMode === 'off' ? 'none' : '';
    this.legend.classList.toggle('mini', !full);
  }

  flash(text, sec = 1.5, sub = '') {
    this.msg.textContent = text; this.sub.textContent = sub;
    this.msg.classList.remove('pop'); void this.msg.offsetWidth; this.msg.classList.add('pop');
    this.msgT = sec;
  }

  setView(name) {
    this.viewLabel.textContent = name;
    this.viewLabel.classList.remove('fade'); void this.viewLabel.offsetWidth; this.viewLabel.classList.add('fade');
  }

  update(dt) {
    for (const f of this.flushHtml) f();
    this.updateLegend(dt);
    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) { this.msg.textContent = ''; this.sub.textContent = ''; } }
  }

  drawTach(car) {
    this.guide.update(car);
    const c = this.tach.getContext('2d');
    const W = 320, H = 200;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, W, H);
    const s = car.spec;
    const max = Math.ceil((s.limiter + 500) / 1000) * 1000;
    const cx = W / 2 + 40, cy = H - 18, R = 150;
    const a0 = Math.PI * 1.0, a1 = Math.PI * 1.75;
    const ang = (r) => a0 + (a1 - a0) * Math.min(1, r / max);
    c.lineWidth = 14;
    c.strokeStyle = 'rgba(255,255,255,0.12)';
    c.beginPath(); c.arc(cx, cy, R, a0, a1); c.stroke();
    c.strokeStyle = 'rgba(255,40,70,0.55)';
    c.beginPath(); c.arc(cx, cy, R, ang(s.redline), a1); c.stroke();
    const shift = car.rpm > s.redline - 300;
    c.strokeStyle = shift ? '#ff2d55' : '#33e1ff';
    c.shadowColor = c.strokeStyle; c.shadowBlur = 12;
    c.beginPath(); c.arc(cx, cy, R, a0, ang(car.rpm)); c.stroke();
    c.shadowBlur = 0;
    c.fillStyle = 'rgba(255,255,255,0.7)';
    c.font = '12px sans-serif'; c.textAlign = 'center';
    for (let r = 0; r <= max; r += 1000) {
      const a = ang(r);
      c.fillText(String(r / 1000), cx + Math.cos(a) * (R - 22), cy + Math.sin(a) * (R - 22) + 4);
    }
    // 速度・ギア
    c.textAlign = 'right';
    c.font = 'bold 58px "Orbitron","Segoe UI",sans-serif';
    c.fillStyle = '#fff';
    c.fillText(String(Math.round(Math.abs(car.vu) * 3.6)), cx + 60, cy - 30);
    c.font = '14px sans-serif'; c.fillStyle = '#9ab';
    c.fillText('km/h', cx + 60, cy - 10);
    c.textAlign = 'center';
    c.font = 'bold 44px "Orbitron","Segoe UI",sans-serif';
    c.fillStyle = shift ? '#ff2d55' : '#ffd400';
    const g = car.gear === -1 ? 'R' : car.gear === 0 ? 'N' : String(car.gear);
    c.lineWidth = 6; c.lineJoin = 'round'; c.strokeStyle = 'rgba(0,0,0,0.75)'; c.strokeText(g, cx - 70, cy - 30); // 縁取り：黄色い路面の線の上でも読める
    c.fillText(g, cx - 70, cy - 30);
    if (car.auto && car.manualHold > 0 && car.gear >= 1) { c.font = 'bold 13px sans-serif'; c.fillStyle = '#9ab'; c.fillText('M', cx - 44, cy - 58); } // AT の手動変速中
    if (car.spec.boostMax > 0) {
      c.font = '12px sans-serif'; c.fillStyle = '#9ab'; c.textAlign = 'left';
      c.fillText(`BOOST ${car.boost.toFixed(2)}bar`, cx - 110, cy - 2);
    }
    // 燃料計（ストーリーのみ）
    if (car.fuel && (!this.noFuel || car.fuel.liters / car.fuel.tank < 0.25)) { // noFuel：スプリントのレース（少なくなったときだけ出す）
      const f = car.fuel, r = Math.max(0, Math.min(1, f.liters / f.tank));
      const x0 = 8, y0 = 18, bw = 70, bh = 8; // 回転計の弧より上（キャンバス左上）
      const low = r < 0.15;
      c.font = 'bold 11px sans-serif'; c.textAlign = 'left';
      c.fillStyle = f.liters <= 0 ? (Math.sin(performance.now() / 150) > 0 ? '#ff2d55' : '#661020') : low ? '#ff9f1a' : '#9ab';
      c.fillText(f.liters <= 0 ? 'GAS EMPTY 〜30km/h' : 'FUEL', x0, y0 - 3);
      c.fillStyle = 'rgba(255,255,255,0.15)'; c.fillRect(x0, y0, bw, bh);
      c.fillStyle = low ? '#ff9f1a' : '#3ddc6a'; c.fillRect(x0, y0, bw * r, bh);
      c.fillStyle = '#dde'; c.font = '11px sans-serif';
      const kmpl = car.fuelLph > 0.05 && Math.abs(car.vu) > 1 ? (Math.abs(car.vu) * 3.6) / car.fuelLph : null;
      c.fillText(`${f.liters.toFixed(1)}L ${kmpl ? `${Math.min(99, kmpl).toFixed(1)}km/L` : ''}`, x0 + bw + 6, y0 + 8);
    }
    // 作動中のアシスト
    const tags = [];
    if ((car.tcsCut || 0) > 0.05 && car.input.throttle > 0.05) tags.push(['TCS', '#ffb020']);
    if ((car.assistCut || 0) > 0.05) tags.push(['ASSIST', '#33e1ff']);
    if ((car.input?.handbrake || 0) > 0.3) tags.push(['HAND', '#ff4d6d']);
    // ブレーキの温度（B15・低-7）：パッドの効きが落ちている（フェード）・冷えて効かないときだけ出す
    if (car.padK != null && car.padK < 0.93) tags.push([car.brakeT > 300 ? `BRAKE FADE ${Math.round(car.padK * 100)}%` : `BRAKE COLD ${Math.round(car.padK * 100)}%`, car.brakeT > 300 ? '#ff7a1a' : '#7ab8ff']);
    // スリップストリーム（後流に入っている間）
    if ((car.draft || 0) > 0.06) {
      const k = Math.min(1, car.draft / 0.42);
      const x0 = 8, y0 = car.fuel ? 50 : 22; // 回転計の弧の外（燃料計の下）
      c.font = 'bold 13px "Orbitron","Segoe UI",sans-serif'; c.textAlign = 'left';
      c.fillStyle = `rgba(120,255,170,${0.55 + 0.45 * k})`;
      c.shadowColor = '#3ddc6a'; c.shadowBlur = 8 * k;
      c.fillText('SLIPSTREAM', x0, y0);
      c.shadowBlur = 0;
      c.fillStyle = 'rgba(255,255,255,0.15)'; c.fillRect(x0, y0 + 5, 80, 5);
      c.fillStyle = '#3ddc6a'; c.fillRect(x0, y0 + 5, 80 * k, 5);
    }
    if (car.rt || car.sw) this.drawTires(c, car.rt || car.sw);
    // 入力量（アクセル 緑・ブレーキ 赤）：速度の数字の右の縦のバー
    if (car.input) {
      const bx = W - 22, by = cy - 104, bh = 74;
      [[car.input.brake || 0, '#ff4d6d', 0], [car.input.throttle || 0, '#3ddc6a', 10]].forEach(([v, col, dx]) => {
        c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(bx + dx, by, 7, bh);
        c.fillStyle = col; c.fillRect(bx + dx, by + bh * (1 - Math.min(1, v)), 7, bh * Math.min(1, v));
      });
    }
    c.font = 'bold 11px sans-serif'; c.textAlign = 'left';
    let tx = cx - 110; for (const [t, col] of tags) { c.fillStyle = col; c.fillText(t, tx, cy - 64); tx += Math.max(46, c.measureText(t).width + 8); } // 長い表示（BRAKE FADE）でも重ならないように
  }

  // レーシングタイヤ（回転計の左）：4輪の温度（色）と残り（枠の中の高さ）、コンパウンド
  drawTires(c, rt) {
    const cp = rt.c, x0 = 6, y0 = 70, bw = 15, bh = 26, gx = 21, gy = 32;
    c.textAlign = 'left'; c.font = 'bold 11px sans-serif'; c.fillStyle = '#dde6f0';
    c.fillText('TIRE', x0, y0 - 4);
    c.fillStyle = cp.color; c.beginPath(); c.arc(x0 + 40, y0 - 8, 7, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#111'; c.textAlign = 'center'; c.font = 'bold 10px sans-serif'; c.fillText(cp.key, x0 + 40, y0 - 4);
    const col = (T) => (T < cp.lo - 25 ? '#3d8bff' : T < cp.lo ? '#33e1ff' : T <= cp.hi ? '#3ddc6a' : T <= cp.hi + 15 ? '#ff9f1a' : '#ff2d55');
    const blink = Math.sin(performance.now() / 160) > 0;
    for (let i = 0; i < 4; i++) {
      const x = x0 + (i % 2) * gx, y = y0 + (i >> 1) * gy, T = rt.T[i], l = rt.life[i], k = col(T);
      c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(x, y, bw, bh);
      c.fillStyle = k; c.globalAlpha = 0.85; c.fillRect(x, y + bh * (1 - l), bw, bh * l); c.globalAlpha = 1;
      c.lineWidth = 2; c.strokeStyle = l < 0.3 && blink ? '#ff2d55' : k; c.strokeRect(x, y, bw, bh);
      c.fillStyle = '#fff'; c.font = 'bold 9px sans-serif'; c.textAlign = 'center';
      if (!rt.street) c.fillText(String(Math.round(T)), x + bw / 2, y + bh / 2 + 3); // ストリートタイヤ（ARCADE の摩耗）は温度なし
    }
    const avg = rt.avgLife(), worst = Math.min(...rt.life);
    c.textAlign = 'left'; c.font = 'bold 11px sans-serif'; c.fillStyle = worst < 0.3 ? '#ff2d55' : '#dde';
    c.fillText(`残り ${Math.round(avg * 100)}%`, x0, y0 + gy + bh + 14); // 4輪の平均の残り（枠の中の高さが各輪の残り）
  }

  // ミニマップ
  // 拡大率（全モード共通。走行中に「マップの拡大率」キーで切り替え、設定に保存）：×1 は常にマップ全体。×2 以上は自車を中心に、全体の表示をその倍率で拡大
  // 向き（「マップの向き」キー・共通設定）：北が上／進行方向が上（自車の向きに合わせて回す。×1 は全体を回しても枠に収まる大きさ）
  // 街（南横浜・尼崎）の地図（ui/cityMap.js の CityMap）：最初は自車のまわり約1.2km。this.mapRoute：道順の [[x,z],...]、this.mapCur：今走っているコース
  setMapCity(city) { this.city = city; this.mapLines = null; this.course = null; this.roads = []; this.mapBounds = null; }
  setMapCourse(path, area = 'west') { this.course = path; this.roads = AREAS[area].roads; this.mapBounds = null; }
  // 任意の折れ線群（首都高のネットワークなど）。[[x,z],...] の配列
  setMapLines(lines) { this.mapLines = lines; this.course = null; this.roads = []; this.mapBounds = null; }

  // 真横の車（H5）：drawMap に渡された車の一覧から（self が自車。ghost は数えない）。左右の端を光らせ、設定が ON ならレーダーも描く
  updateSide(cars) {
    const self = cars.find((k) => k.self);
    const p = sideProximity(self, cars);
    this.side = p;
    const set = (e, k, close) => { e.style.opacity = k > 0.02 ? (0.35 + 0.65 * k).toFixed(2) : '0'; e.classList.toggle('close', close); };
    set(this.sideL, p.left, p.leftClose); set(this.sideR, p.right, p.rightClose);
    const on = radarSetting() && !!self && cars.length > 1;
    this.radar.style.display = on ? 'block' : 'none';
    if (on) drawRadar(this.radar.getContext('2d'), 120, self, cars);
  }

  drawMap(cars, pois = []) {
    this.updateSide(cars);
    const c = this.map.getContext('2d');
    const W = 240, H = 240;
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, W, H);
    const city = this.city;
    if (city && !this.mapBounds) { const [x0, z0, x1, z1] = city.bounds; this.mapBounds = { sc: (W - 20) / Math.max(x1 - x0, z1 - z0), scR: (W - 10) / Math.hypot(x1 - x0, z1 - z0), cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 }; }
    if (!this.mapBounds) {
      let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
      const pts = this.mapLines ? this.mapLines.flat().map(([x, z]) => ({ x, z })) : this.course ? Array.from({ length: this.course.n }, (_, i) => ({ x: this.course.x[i], z: this.course.z[i] })) : this.roads.flatMap((r) => r.nodes.map((id) => NODES[id]));
      for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
      const sc = Math.min((W - 30) / (maxX - minX), (H - 30) / (maxZ - minZ));
      const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
      let R = 1; for (const p of pts) R = Math.max(R, Math.hypot(p.x - cx, p.z - cz));
      this.mapBounds = { sc, scR: (Math.min(W, H) - 24) / (2 * R), cx, cz };
    }
    const heading = mapUp === 'heading';
    const self = cars.find((k) => k.self) || this.mapCenter;
    // 向き：進行方向が上のときは、自車の前（画面では (sin h, cos h)）が真上を向くように回す（少しなめらかに追従）
    let rot = 0;
    if (heading && self && self.h != null) {
      const want = -Math.PI / 2 - Math.atan2(Math.cos(self.h), Math.sin(self.h));
      if (this.mapRot == null) this.mapRot = want;
      let d = want - this.mapRot; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.mapRot += d * 0.2;
      rot = this.mapRot;
    } else this.mapRot = null;
    // ×1 は常にマップ全体（回すときは回しても収まる大きさ）。×2 以上は自車を中心に、全体の表示をその倍率で拡大
    let sc = heading ? this.mapBounds.scR : this.mapBounds.sc;
    const whole = Math.min(W, H) / sc;
    mapLevels = Math.max(4, Math.min(8, Math.ceil(Math.log2(Math.max(1, whole / 250))) + 1));
    const kz = 2 ** Math.min(mapZoomLv, mapLevels - 1), citySpan = city ? CITY_SPANS[cityLv] : 0;
    const centered = (city ? citySpan > 0 : kz > 1) && self;
    if (centered) sc = city ? W / citySpan : sc * kz;
    const px = centered ? self.x : this.mapBounds.cx, pz = centered ? self.z : this.mapBounds.cz; // 画面の中心に来る点
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const P = (x, z) => { const dx = (x - px) * sc, dy = (z - pz) * sc; return [W / 2 + dx * cr - dy * sr, H / 2 + dx * sr + dy * cr]; };
    // コースの線：画面で 1.5px 進むごとに1点、見えている所だけ。全部の点（ニュルは 25km で 1万点あまり）を毎フレーム描くと重い
    const line = (C, from = -1, to = 1e9) => {
      const st = Math.max(1, Math.round(1.5 / (sc * (C.length / C.n)))), M = 40;
      c.beginPath();
      let pen = false;
      for (let q = 0; ; q += st) {
        const end = q >= C.n, i = end ? (C.open ? C.n - 1 : 0) : q;
        if (C.open && (C.s[i] < from || C.s[i] > to)) { if (end) break; continue; }
        const dx = (C.x[i] - px) * sc, dy = (C.z[i] - pz) * sc, x = W / 2 + dx * cr - dy * sr, y = H / 2 + dx * sr + dy * cr;
        if (x < -M || x > W + M || y < -M || y > H + M) pen = false;
        else if (pen) c.lineTo(x, y);
        else { c.moveTo(x, y); pen = true; }
        if (end) break;
      }
      c.stroke();
    };
    c.save();
    c.beginPath(); c.roundRect(0, 0, W, H, 14); c.clip();
    const lw = centered ? Math.max(4, 9 * sc) : 4; // 拡大時は実際の道幅に近い太さ
    c.fillStyle = city ? 'rgba(12,20,34,0.88)' : 'rgba(5,10,20,0.6)'; // 街の地図は地形を塗るので、うしろの景色が透けないように
    c.beginPath(); c.roundRect(0, 0, W, H, 14); c.fill();
    c.lineCap = 'round'; c.lineJoin = 'round';
    // 街の地図の文字：重ならないように、大事な物（目的地 → 招待レース・依頼主 → 店 → 名所 → 地区名）から場所を取る。上に置けなければ下、どちらも無理なら印だけ
    const used = [[W / 2 - 9, H / 2 - 9, W / 2 + 9, H / 2 + 9]], at = new Map();
    const spot = (t, x, y) => { const w = c.measureText(t).width / 2 + 2, b = [x - w, y - 8, x + w, y + 8]; if (used.some((u) => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1])) return false; used.push(b); return true; };
    if (city) {
      c.font = 'bold 12px sans-serif';
      for (const p of pois) if (!p.goal) { const [x, y] = P(p.x, p.z); if (x > -4 && x < W + 4 && y > -4 && y < H + 4) used.push([x - 5, y - 5, x + 5, y + 5]); }
      for (const p of [...pois].sort((a, b) => (b.goal ? 9 : b.city ?? 2) - (a.goal ? 9 : a.city ?? 2))) {
        let [x, y] = P(p.x, p.z); if (p.goal) { x = Math.max(12, Math.min(W - 12, x)); y = Math.max(12, Math.min(H - 12, y)); } else if (x < 0 || x > W || y < 0 || y > H) continue;
        const w = c.measureText(p.label).width / 2 + 4, lx = Math.max(w, Math.min(W - w, x)), up = y - 14, dn = y + (p.goal ? 18 : 14);
        const ly = up > 8 && spot(p.label, lx, up) ? up : dn < H - 8 && spot(p.label, lx, dn) ? dn : p.goal ? (up > 8 ? up : dn) : null;
        if (ly != null) at.set(p, [lx, ly + 4]);
      }
    }
    if (city) {
      city.draw(c, px, pz, sc, rot, this.mapCur || null);
      if (this.mapRoute) { // 道順
        const path = () => { c.beginPath(); this.mapRoute.forEach(([x, z], i) => { const [qx, qy] = P(x, z); i ? c.lineTo(qx, qy) : c.moveTo(qx, qy); }); c.stroke(); };
        c.strokeStyle = 'rgba(30,20,0,0.9)'; c.lineWidth = centered ? 7.5 : 5; path();
        c.strokeStyle = ROUTE_COL; c.lineWidth = centered ? 4.5 : 3; path();
      }
      if (centered && citySpan >= 600) { // 地区名（薄く）。店・依頼などの文字と重なる所は出さない
        c.font = 'bold 12px sans-serif'; c.textAlign = 'center'; c.lineWidth = 2.5; c.strokeStyle = 'rgba(5,10,20,0.75)'; c.fillStyle = 'rgba(160,214,255,0.85)';
        for (const D of city.names) { const [x, y] = P(D.x, D.z); if (x < 18 || x > W - 18 || y < 12 || y > H - 18 || Math.hypot(x - W / 2, y - H / 2) < 22 || !spot(D.name, x, y - 4)) continue; c.strokeText(D.name, x, y); c.fillText(D.name, x, y); }
      }
    } else if (this.mapLines) {
      c.strokeStyle = 'rgba(200,220,255,0.8)'; c.lineWidth = Math.max(2, lw * 0.6);
      for (const L of this.mapLines) { c.beginPath(); L.forEach(([x, z], i) => { const [px, py] = P(x, z); i ? c.lineTo(px, py) : c.moveTo(px, py); }); c.stroke(); }
    } else if (this.course && this.course.open) {
      // 片道の峠コース：道全体を薄く、計測区間を明るく。■スタート ◆ゴール
      const C = this.course;
      const seg = (from, to, style, w) => { c.strokeStyle = style; c.lineWidth = w; line(C, from, to); };
      seg(0, C.length, 'rgba(140,160,200,0.45)', lw * 0.75);
      seg(C.startS, C.finishS, 'rgba(200,220,255,0.95)', lw);
      const a = C.posAt(C.startS), b = C.posAt(C.finishS);
      const [sx, sy] = P(a.x, a.z), [fx, fy] = P(b.x, b.z);
      c.fillStyle = '#fff'; c.fillRect(sx - 4, sy - 4, 8, 8);
      c.fillStyle = '#ffd23f'; c.beginPath(); c.moveTo(fx, fy - 6); c.lineTo(fx + 6, fy); c.lineTo(fx, fy + 6); c.lineTo(fx - 6, fy); c.closePath(); c.fill();
    } else if (this.course) {
      c.strokeStyle = 'rgba(200,220,255,0.85)'; c.lineWidth = lw;
      line(this.course);
      if (this.mapWide) { // 狭いコース：追い抜ける広い所を黄色で
        const C = this.course; c.strokeStyle = '#ffe14a'; c.lineWidth = lw * 1.5;
        for (const Z of this.mapWide) { c.beginPath(); let first = true; for (let d = 0; d <= Z.len; d += 6) { const q = C.posAt((Z.s + d) % C.length), [x, y] = P(q.x, q.z); first ? c.moveTo(x, y) : c.lineTo(x, y); first = false; } c.stroke(); }
      }
      const [sx, sy] = P(this.course.x[0], this.course.z[0]);
      c.fillStyle = '#fff'; c.fillRect(sx - 4, sy - 4, 8, 8);
    } else {
      for (const r of this.roads) {
        if (r.touge) { c.strokeStyle = 'rgba(170,190,230,0.75)'; c.lineWidth = 3; c.beginPath(); r.nodes.forEach((id, i) => { const [x, y] = P(NODES[id].x, NODES[id].z); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); continue; }
        c.strokeStyle = 'rgba(170,190,230,0.75)'; c.lineWidth = Math.max(2, r.width * sc * 0.9);
        c.beginPath();
        r.nodes.forEach((id, i) => { const [x, y] = P(NODES[id].x, NODES[id].z); i ? c.lineTo(x, y) : c.moveTo(x, y); });
        c.stroke();
      }
    }
    const cityText = (p) => { const q = at.get(p); if (!q) return; c.lineWidth = 3; c.strokeStyle = 'rgba(5,10,20,0.85)'; c.strokeText(p.label, q[0], q[1]); c.fillText(p.label, q[0], q[1]); };
    for (const p of pois) {
      let [x, y] = P(p.x, p.z);
      if (p.goal) {
        // 目標の点（B4）：脈打つオレンジの輪。マップの外なら縁に矢印
        const m = 12, out = x < m || x > W - m || y < m || y > H - m;
        if (out) {
          const a = Math.atan2(y - H / 2, x - W / 2), k = Math.min((W / 2 - m) / Math.abs(Math.cos(a) || 1e-6), (H / 2 - m) / Math.abs(Math.sin(a) || 1e-6));
          x = W / 2 + Math.cos(a) * k; y = H / 2 + Math.sin(a) * k;
          c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = p.color; c.beginPath(); c.moveTo(8, 0); c.lineTo(-5, 6); c.lineTo(-5, -6); c.closePath(); c.fill(); c.restore();
        } else {
          const r = 7 + 3 * (0.5 + 0.5 * Math.sin(performance.now() / 220));
          c.strokeStyle = p.color; c.lineWidth = 2.5; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke();
          c.fillStyle = p.color; c.beginPath(); c.arc(x, y, 3, 0, Math.PI * 2); c.fill();
        }
        c.fillStyle = '#ffd08a'; c.font = `bold ${city ? 12 : 10}px sans-serif`; c.textAlign = 'center'; if (city) { cityText(p); continue; } const lm = 16; c.fillText(p.label, Math.max(lm, Math.min(W - lm, x)), y > 20 ? y - 12 : y + 20);
        continue;
      }
      c.fillStyle = p.color; c.beginPath(); c.arc(x, y, 6, 0, Math.PI * 2); c.fill();
      if (p.ring) { c.strokeStyle = '#ffd54a'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 10, 0, Math.PI * 2); c.stroke(); } // 手がかりの依頼（B7。噂の相手と同じ黄色の輪）
      c.fillStyle = '#fff'; c.font = `bold ${city ? 12 : 10}px sans-serif`; c.textAlign = 'center'; if (city) { cityText(p); continue; } c.fillText(p.label, x, y - (p.ring ? 13 : 9));
    }
    // 重なったときは、倒した相手がいちばん奥・未対戦が手前。自車（self）は最後に、大きく白い縁取りで
    const ord = (k) => (k.self ? 3 : k.color === MAP_COLORS.fresh ? 2 : k.color === MAP_COLORS.defeated ? 0 : 1);
    for (const car of [...cars].sort((a, b) => ord(a) - ord(b))) {
      const [x, y] = P(car.x, car.z);
      if (car.rumor) { c.strokeStyle = '#ffd54a'; c.lineWidth = 2; c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.stroke(); } // 噂（手がかりを持つ相手。B7）
      c.save(); c.translate(x, y); c.rotate(-car.h + Math.PI + rot);
      const fresh = !car.self && car.color === MAP_COLORS.fresh, k = car.self ? 1.6 : fresh ? 1.35 : 1;
      c.fillStyle = car.self ? MAP_COLORS.self : car.color; c.beginPath(); c.moveTo(0, -7 * k); c.lineTo(5 * k, 5 * k); c.lineTo(0, 2.5 * k); c.lineTo(-5 * k, 5 * k); c.closePath(); c.fill();
      if (car.self) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); } else if (fresh) { c.strokeStyle = '#e8f8ff'; c.lineWidth = 1; c.stroke(); }
      c.restore();
    }
    if (heading) {
      // 北の向き（N の矢印）
      c.save(); c.translate(W - 18, 18); c.rotate(rot);
      c.fillStyle = 'rgba(5,10,20,0.55)'; c.beginPath(); c.arc(0, 0, 11, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#ff5a5a'; c.beginPath(); c.moveTo(0, -9); c.lineTo(4, -1); c.lineTo(-4, -1); c.closePath(); c.fill();
      c.fillStyle = '#dde'; c.font = 'bold 8px sans-serif'; c.textAlign = 'center'; c.fillText('N', 0, 8);
      c.restore();
    }
    if (city && !centered) { c.fillStyle = 'rgba(220,230,255,0.75)'; c.font = '10px sans-serif'; c.textAlign = 'left'; c.fillText('街の全体', 10, H - 8); }
    if (centered) {
      // 表示している範囲（一辺の長さ）と倍率
      const span = Math.min(W, H) / sc, m = span >= 1000 ? `${(span / 1000).toFixed(span >= 10000 ? 0 : 1)}km` : `${Math.round(span / 10) * 10}m`;
      c.fillStyle = 'rgba(220,230,255,0.75)'; c.font = '10px sans-serif'; c.textAlign = 'right';
      if (city) { c.textAlign = 'left'; c.fillText(`幅 ${m}`, 10, H - 8); } else c.fillText(`×${kz}　${m}`, W - 10, H - 8);
    }
    c.restore();
  }
}
