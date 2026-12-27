// 街（南横浜・尼崎）の分かりやすさ（提案 C1〜C4）：地図・地区名と通り名・行き先ナビ・バトルコースの案内。FREE RUN とストーリーの両方のモードから使う
//   const G = new CityGuide(mode, { area, courses: cityCourses(area, battle), spots, places, extra })   mode：hud・P.car・game を持つ（bt・dialog・leaving があれば、その間は案内を隠す）
//   G.update(dt)  hud.update のあとに毎フレーム　／　G.placeHtml()・G.courseHtml()  左上の枠の行　／　G.mapPois()  地図に足す印　／　G.destroy()
//   G.nav  行き先ナビ（ui/cityNav.js の CityNav：setTarget({x,z,label})・clear()・active）　／　G.destItem(reopen)  ポーズの「行き先を選ぶ」
//   G.pois = () => [{ label, sub, x, z }]  「GS・ショップ」に並べる所（店などを足す側が入れる）
// 出す物の優先順位：大きい文字（hud.flash）＞ 次の曲がり角（ナビ）＞ 地区・コースのお知らせ（大きい文字が消えてから 2.2 秒）。左上は「地区／通り」とコースの1行だけ
import * as THREE from 'three';
import { el } from './ui.js';
import { CityNav, CITY_DATA, cityGraph } from './cityNav.js';
import { CityMap, ROUTE_COL } from './cityMap.js';
import { DISTRICTS, districtStay } from '../data/cityDistricts.js';
import { streetAt } from '../data/cityStreets.js';
import { LAYOUTS } from '../data/map.js';
import { pauseMenu, goalDir } from '../modes/common.js';
import { courseTurns, nextTurn, turnWord } from '../data/courseTurns.js';
import { cityHas } from '../data/cityFeatures.js';

export const fmtDist = (d) => (d >= 1000 ? `${(d / 1000).toFixed(1)}km` : `${Math.max(0, Math.round(d / 10) * 10)}m`);

// コースの一覧：エリアの TIME ATTACK／バトルのコース（順走・逆走を 1 つに）。battle(layout)：公道バトルに使うコースか
export function cityCourses(area, battle = () => false) {
  const out = new Map();
  for (const L of LAYOUTS) if (L.area === area && !out.has(L.base)) {
    const pts = CITY_DATA[area].courses[L.base.replace(/^[a-z]+_/, '')]; if (!pts) continue;
    out.set(L.base, { base: L.base, name: L.baseName, pts, battle: !!battle(L) });
  }
  return [...out.values()];
}

// コースの上にいるか：{ d（中心線からの距離）, dir（1 順走 / -1 逆走） } ／ null。k：点の番号
function onCourse(C, car) {
  const P = C.pts, n = P.length; let k = -1, bd = 1e9;
  for (let i = 0; i < n; i++) { const d = Math.abs(P[i][0] - car.x) + Math.abs(P[i][1] - car.z); if (d < bd) { bd = d; k = i; } }
  if (bd > 40) return null;
  const a = P[(k - 2 + n) % n], b = P[(k + 2) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l;
  const lat = Math.abs((car.x - P[k][0]) * tz - (car.z - P[k][1]) * tx), c = Math.sin(car.h) * tx + Math.cos(car.h) * tz;
  if (lat > P[k][2] + 1.5 || (P[k][3] != null && Math.abs(P[k][3] - car.y) > 4) || Math.abs(c) < 0.5) return null;
  return { d: lat, dir: c > 0 ? 1 : -1 };
}

// ===== 光の柱（コースの入口・行き先）：当たり判定なし。道から 8m 上に立て、45m まで近づくと消える =====
const beamTex = () => { const cv = document.createElement('canvas'); cv.width = 4; cv.height = 128; const g = cv.getContext('2d'), G = g.createLinearGradient(0, 0, 0, 128); G.addColorStop(0, 'rgba(255,255,255,0)'); G.addColorStop(0.35, 'rgba(255,255,255,0.35)'); G.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = G; g.fillRect(0, 0, 4, 128); return new THREE.CanvasTexture(cv); };
function labelTex(text, color) {
  const cv = document.createElement('canvas'); cv.width = 768; cv.height = 128; const g = cv.getContext('2d');
  g.font = 'bold 60px "Hiragino Sans","Noto Sans JP",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.min(740, g.measureText(text).width + 60); g.fillStyle = 'rgba(8,6,20,0.86)'; g.strokeStyle = color; g.lineWidth = 6; g.beginPath(); g.roundRect(384 - w / 2, 12, w, 104, 22); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.fillText(text, 384, 66, 700);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
class Beacons {
  constructor(scene, n) {
    this.scene = scene; this.tex = beamTex(); this.labels = new Map();
    this.geo = new THREE.CylinderGeometry(1.3, 1.3, 170, 14, 1, true); this.geo.translate(0, 93, 0);
    this.items = Array.from({ length: n }, () => {
      const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ map: this.tex, color: 0xb06bff, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, toneMapped: false }));
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, toneMapped: false })); const g = new THREE.Group(); m.renderOrder = 20; s.renderOrder = 21; g.add(m, s); g.visible = false; g.traverse((o) => { o.frustumCulled = o === m; }); scene.add(g);
      return { g, m, s };
    });
  }
  // 建物に隠れても薄く見える（遠くから分かるように）。名前は、いちばん近い入口と行き先だけ
  set(i, B, car, label = true) { // B：{ x, y, z, text, color } ／ null
    const o = this.items[i]; const d = B ? Math.hypot(B.x - car.x, B.z - car.z) : 0, k = Math.max(0, Math.min(1, (d - 45) / 40));
    o.g.visible = !!B && k > 0; if (!o.g.visible) return;
    const id = `${B.text}|${B.color}`; let t = this.labels.get(id); if (!t) this.labels.set(id, (t = labelTex(B.text, B.color)));
    o.g.position.set(B.x, B.y || 0, B.z); o.m.material.color.set(B.color); o.m.material.opacity = 0.5 * k; o.s.visible = label; const r = Math.max(1, d / 320); o.m.scale.set(r, 1, r);
    if (o.s.material.map !== t) { o.s.material.map = t; o.s.material.needsUpdate = true; }
    const w = Math.max(16, Math.min(150, d * 0.2)); o.s.material.opacity = k * Math.max(0, Math.min(1, (900 - d) / 200)); o.s.scale.set(w, w / 6, 1); o.s.position.y = 9 + w / 6 + d * 0.012;
  }
  dispose() { for (const o of this.items) { this.scene.remove(o.g); o.m.material.dispose(); o.s.material.dispose(); } this.geo.dispose(); this.tex.dispose(); for (const t of this.labels.values()) t.dispose(); }
}

const ARROW = { hair: 'M18 22 V9 A5.5 5.5 0 0 0 7 9 V12 H3 L9.5 20 L16 12 H12 V9 A1 1 0 0 1 13 9 V22 Z', straight: 'M12 2 L20 11 H15 V22 H9 V11 H4 Z', right: 'M22 9 L13 2 V6.5 H8 Q4 6.5 4 11 V22 H9 V13 Q9 11.5 10.5 11.5 H13 V16 Z', slight: 'M20 3 L20 14 L16.4 10.4 L11 16 V22 H6 V14 L12.7 6.7 L9 3 Z', goal: 'M5 2 H8 V3 H20 L16.5 7.5 L20 12 H8 V22 H5 Z', uturn: 'M6 22 V9 A5.5 5.5 0 0 1 17 9 V12 H21 L14.5 20 L8 12 H12 V9 A1 1 0 0 0 11 9 V22 Z' };

export class CityGuide {
  constructor(mode, { area, courses = [], spots = [], places = [], extra = [], rivals = false }) {
    this.mode = mode; this.hud = mode.hud; this.area = area; this.courses = courses; this.spots = spots; this.places = places; this.rivals = rivals; // rivals：ライバルが出る（ストーリー）
    this.nav = new CityNav(area); this.pois = () => []; this.jobs = () => []; this.maskPlace = (p) => p; // jobs：依頼主・受付、maskPlace：まだ見つけていない名所の名前を伏せる（どちらも cityStory.js が入れる）
    this.hud.setMapCity(new CityMap({ area, courses, extra }));
    this.box = el('div', { class: 'city-nav' }); this.card = el('div', { class: 'city-card' });
    this.hud.root.append(this.box, this.card); this.hud.root.classList.add('has-city');
    this.shown = new Map(); this.t = 0; this.slow = 0; this.cards = []; this.cardT = 0;
    // コースの入口（光の柱）：スタート地点と、1周を3つに分けた残りの2か所
    this.gates = courses.filter((C) => C.battle).flatMap((C) => [0, 1, 2].map((k) => { const q = C.pts[Math.floor((C.pts.length * k) / 3)]; return { x: q[0], z: q[1], y: q[3] || 0, text: C.name, color: '#b06bff' }; }));
    this.beacons = new Beacons(mode.game.world.scene, 4);
    this.scan();
  }
  destroy() { this.beacons.dispose(); }
  get car() { return this.mode.P.car; }
  get busy() { return !!(this.mode.bt || this.mode.dialog || this.mode.leaving); }

  // 0.2秒ごと：地区・通り・コース・近いコース
  scan() {
    const c = this.car;
    this.dist = districtStay(this.area, c.x, c.z, this.dist);
    const st = streetAt(this.area, c.x, c.z, Math.sin(c.h), Math.cos(c.h));
    if (st) { this.street = st; this.stT = 0; } else if (this.street && (this.stT = (this.stT || 0) + 0.2) > 1.2) this.street = ''; // 交差点の中で消えないように少し残す
    let on = null; for (const C of this.courses) { const q = onCourse(C, c); if (q && (!on || C.base === this.cur?.C.base || (C.battle && !on.C.battle && on.C.base !== this.cur?.C.base))) { on = { C, dir: q.dir }; if (C.base === this.cur?.C.base) break; } }
    if (on) { this.cur = on; this.offT = 0; } else if (this.cur && (this.offT = (this.offT || 0) + 0.2) > 1.5) this.cur = null;
    if (this.rivals && !this.cur) {
      let best = null; for (const C of this.courses) if (C.battle) for (let i = 0; i < C.pts.length; i += 5) { const q = C.pts[i], d = Math.hypot(q[0] - c.x, q[1] - c.z) - (this.near?.C === C ? 30 : 0); if (!best || d < best.d) best = { C, d, x: q[0], z: q[1] }; }
      this.near = best;
    }
  }

  get showRivals() { return this.rivals && !this.mode.quest; } // 依頼の間はライバルが出ない
  courseName() { return this.cur ? `${this.cur.C.name}（${this.cur.dir > 0 ? '順走' : '逆走'}）` : ''; }
  placeText() { return [this.dist?.name, this.street].filter((v, i, a) => v && a.indexOf(v) === i).join('／'); }
  placeHtml() { return `<div class="place"><b>${this.dist?.name || ''}</b>${this.street && this.street !== this.dist?.name ? `<span>${this.street}</span>` : ''}</div>`; }
  // コースの上ではコース名と向き。外れていて、ライバルが出るなら近いバトルコースの方向（ナビの案内中は出さない）
  courseHtml() {
    if (this.mode.bt) return '';
    if (this.cur) return `<div class="city-course on">${this.courseName()}${this.showRivals && this.cur.C.battle ? '<small>ライバルが現れます</small>' : ''}</div>`;
    if (this.showRivals && this.near && !this.nav.active) return `<div class="city-course"><small>近いバトルコース</small>${this.near.C.name} <b>${goalDir(this.car, this.near.x, this.near.z)}</b></div>`;
    return '';
  }
  mapPois() { const t = this.nav.target; return t ? [{ x: t.x, z: t.z, color: ROUTE_COL, label: t.label.replace(/（.*/, '').slice(0, 12), goal: true }] : []; }

  // 地区・コースのお知らせ：大きく短く。同じ地区は 90 秒たつまで出さない（行き来しても続けて出ない）
  notify() {
    const D = this.dist, now = this.t;
    if (D && D !== this.lastD) {
      this.stay = (this.stay && this.stayD === D ? this.stay : 0) + 0.2; this.stayD = D;
      if (this.stay > 1) { this.lastD = D; this.stay = 0; if (now - (this.shown.get(D.id) ?? -1e9) > 90) this.cards.push({ k: 'd', a: D.name, b: this.street !== D.name ? this.street : '' }); this.shown.set(D.id, now); }
    } else this.stay = 0;
    const id = this.cur ? `${this.cur.C.base}${this.cur.dir}` : null;
    if (id && this.cur.C.battle && this.rivals && id !== this.lastC) { this.lastC = id; if (now - (this.shown.get(id) ?? -1e9) > 90) this.cards.push({ k: 'c', a: this.courseName(), b: this.showRivals ? 'ライバルが現れます' : '' }); this.shown.set(id, now); }
    if (!id && !this.cur) this.lastC = null;
    if (this.cards.length > 2) this.cards = this.cards.slice(-2);
  }

  update(dt) {
    this.t += dt; this.slow += dt; const c = this.car, hud = this.hud, busy = this.busy;
    if (this.slow >= 0.2) { this.slow = 0; this.scan(); if (!busy) this.notify(); }
    if (!busy) {
      const label = this.nav.target?.label, ev = this.nav.update(c, dt);
      if (ev === 'arrive') { hud.flash('到着', 1.8, label); this.game.audio.beep(1320, 0.25, 0.12); this.cards.length = 0; }
      if (ev === 'reroute') this.reT = 2.5;
    }
    this.reT = Math.max(0, (this.reT || 0) - dt);
    hud.mapRoute = !busy && this.nav.route ? this.nav.route.pts : null; hud.mapCur = this.cur?.C.base || null;
    this.drawNav(busy); this.drawCard(dt, busy);
    // 光の柱：コースの外にいるときの近い入口3つ（行き先の案内中は出さない）と、行き先
    const g = !busy && this.showRivals && !this.cur && !this.nav.active ? this.gates.map((q) => ({ q, d: Math.hypot(q.x - c.x, q.z - c.z) })).filter((v) => v.d < 1500).sort((a, b) => a.d - b.d) : [];
    for (let i = 0; i < 3; i++) this.beacons.set(i, g[i]?.q || null, c, i === 0);
    const t = !busy && this.nav.target; let end = t && this.nav.route?.pts.at(-1);
    this.beacons.set(3, t ? { x: end ? end[0] : t.x, z: end ? end[1] : t.z, y: end ? end[3] : c.y, text: t.label.replace(/（.*/, ''), color: '#ffd21f' } : null, c);
  }
  get game() { return this.mode.game; }

  // コースを流している間（行き先の案内が無いとき）の次の角。250m 先まで。ナビと同じ枠
  courseTurn() {
    if (!this.cur || !cityHas(this.area, 'turns')) return null;
    const { C, dir } = this.cur, P = C.pts, c = this.car, T = (C.turns ||= courseTurns(P)), S = (C.cum ||= P.reduce((s, q, i) => { if (i) s.push(s[i - 1] + Math.hypot(q[0] - P[i - 1][0], q[1] - P[i - 1][1])); return s; }, [0]));
    let k = 0, bd = 1e9; for (let i = 0; i < P.length; i++) { const d = Math.hypot(P[i][0] - c.x, P[i][1] - c.z) + (P[i][3] != null ? Math.abs(P[i][3] - c.y) * 3 : 0); if (d < bd) { bd = d; k = i; } }
    const a = P[(k - 1 + P.length) % P.length], b = P[(k + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, s = S[k] + ((c.x - P[k][0]) * (b[0] - a[0]) + (c.z - P[k][1]) * (b[1] - a[1])) / l;
    const n = nextTurn(T, s, dir); return n && n.dist < 250 ? n : null;
  }

  drawNav(busy) {
    const N = this.nav, n = N.next; let h = '';
    const q = !N.active && !busy ? this.courseTurn() : null;
    if (q) h = `<svg viewBox="0 0 24 24"${q.ang < 0 ? ' class="flip"' : ''}><path d="${ARROW[Math.abs(q.ang) > 140 ? 'hair' : Math.abs(q.ang) < 55 ? 'slight' : 'right']}"/></svg><div class="t"><b>${q.dist < 15 ? 'ここ' : `${fmtDist(q.dist)}先`}　${turnWord(q.ang)}</b></div>`;
    if (N.active && !busy) {
      if (!N.route) h = `<div class="t"><b>${N.target.label}</b><small>道順が見つかりません　直線で ${fmtDist(N.remain)}</small></div>`;
      else {
        const far = !n.goal && n.dist > 450, kind = n.goal ? 'goal' : far ? 'straight' : Math.abs(n.ang) < 55 ? 'slight' : 'right';
        const svg = `<svg viewBox="0 0 24 24"${n.ang < 0 && !far ? ' class="flip"' : ''}><path d="${N.route.uturn && N.at < 15 ? ARROW.uturn : ARROW[kind]}"/></svg>`;
        const big = N.here ? 'ここで停車' : n.goal ? `あと ${fmtDist(n.dist)}` : n.dist < 25 ? 'ここ' : fmtDist(n.dist), what = N.route.uturn && N.at < 15 ? '向きを変えて進む' : n.goal ? '目的地' : `${far ? '道なり → ' : ''}${n.kind}${n.name ? `　${n.name}` : ''}`;
        h = `${svg}<div class="t"><b>${big}</b><span>${what}</span></div><div class="to"><small>${this.reT > 0 ? '道順を引き直しました' : N.target.label}</small>残り ${fmtDist(N.remain)}</div>`;
      }
    }
    if (h !== this.navH) { this.navH = h; this.box.innerHTML = h; this.box.style.display = h ? 'flex' : 'none'; }
    const m = !!this.game.mirrorOn; if (m !== this.mir) { this.mir = m; hudClass(this.hud.root, 'with-mirror', m); }
  }
  drawCard(dt, busy) {
    if (this.cardT > 0) { this.cardT -= dt; if (this.cardT <= 0 || busy || this.hud.msgT > 0) { this.cardT = 0; this.card.classList.remove('on'); this.gap = 0.4; } return; }
    this.gap = Math.max(0, (this.gap || 0) - dt);
    if (busy) { this.cards.length = 0; return; }
    if (!this.cards.length || this.hud.msgT > 0 || this.gap > 0) return;
    const q = this.cards.shift(); this.cardT = 2.2;
    this.card.innerHTML = `<b>${q.a}</b>${q.b ? `<span>${q.b}</span>` : ''}`; this.card.classList.toggle('course', q.k === 'c'); this.card.classList.add('on');
  }

  // ===== ポーズの「行き先を選ぶ」=====
  destItem(reopen) {
    const N = this.nav;
    return { label: '行き先を選ぶ　▶', sub: N.active ? `案内中：${N.target.label}（残り ${fmtDist(N.remain)}）。変更・解除もここから` : '地区・名所・コースのスタートなどを選ぶと、地図に道順、画面の上に次の曲がり角を出します', action: () => this.openDest(() => reopen('行き先を選ぶ　▶')) };
  }
  openDest(back, select) {
    const g = this.game, c = this.car, N = this.nav, resume = () => { g.input.pressed.clear(); this.mode.paused = false; };
    const go = (t) => { N.setTarget(t); resume(); };
    const list = (title, items) => () => {
      const L = items.map((t) => ({ ...t, d: Math.hypot(t.x - c.x, t.z - c.z) })).filter((t) => t.d > 40).sort((a, b) => a.d - b.d), up = () => this.openDest(back, title);
      pauseMenu(g, title, [...L.map((t) => ({ label: t.label, sub: `${goalDir(c, t.x, t.z)}${t.sub ? `　${t.sub}` : ''}`, action: () => go({ x: t.x, z: t.z, label: t.label }) })), { label: '戻る', action: up }], up);
    };
    const onRoad = (t) => { const q = cityGraph(this.area).project(t.x, t.z); return q ? { ...t, x: q.x, z: q.z } : t; };
    const pois = this.pois() || [], cs = this.courses.map((C) => ({ label: C.name, sub: `スタート地点${C.battle ? '（バトルコース）' : ''}`, x: C.pts[0][0], z: C.pts[0][1] }));
    const jobs = this.jobs(), places = this.places.map((p) => this.maskPlace(p)), found = places.filter((p) => !p.hidden);
    pauseMenu(g, '行き先を選ぶ', [
      ...(N.active ? [{ label: '案内をやめる', sub: `今の行き先：${N.target.label}`, action: () => { N.clear(); resume(); } }] : []),
      ...(jobs.length ? [{ label: '依頼主・受付（★）', sub: jobs.slice(0, 3).map((p) => p.label).join('・'), action: list('依頼主・受付（★）', jobs) }] : []),
      ...(pois.length ? [{ label: 'GS・ショップ', sub: pois.slice(0, 3).map((p) => p.label).join('・'), action: list('GS・ショップ', pois) }] : []),
      { label: 'コースのスタート', sub: cs.slice(0, 3).map((p) => p.label).join('・'), action: list('コースのスタート', cs) },
      { label: '地区', sub: DISTRICTS[this.area].slice(0, 5).map((p) => p.name).join('・') + 'など', action: list('地区', DISTRICTS[this.area].map((D) => onRoad({ label: D.name, x: D.x, z: D.z }))) },
      { label: '名所', sub: found.length ? found.slice(0, 3).map((p) => p.label).join('・') + 'など' : 'まだ見つけていない所は ？？？ とヒントで出ます', action: list('名所', places) },
      { label: '出発地点', sub: '「街の中で移動」と同じ場所へ、走って行きます', action: list('出発地点', this.spots.map((s) => ({ label: s.label, sub: s.sub, x: s.x, z: s.z }))) },
      { label: '戻る', action: back },
    ], back, { select });
  }
}
const hudClass = (e, k, on) => e.classList.toggle(k, on);
