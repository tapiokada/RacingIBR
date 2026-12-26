// 街（南横浜・尼崎）の左下の地図の下絵（提案 C1）：海・川、線路、道（主要な道は太く明るく・細い道は細く）、首都高、バトル／TIME ATTACK のコース
// 自車のまわりだけを 1 枚の画像に描いておき、毎フレームはそれを動かして回すだけ。端に近づいたら・拡大率が変わったら描き直す
import { CITY_DATA } from './cityNav.js';
import { DISTRICTS } from '../data/cityDistricts.js';

// M キーで切り替わる表示の範囲（一辺 [m]。0＝街の全体）。最初は自車のまわり約1.2km。設定（mapZoomCity）に段階を保存する（ほかのマップの拡大率 mapZoomLv とは別）
export const CITY_SPANS = [1200, 600, 300, 0];
export const COURSE_COL = '#c88bff', COURSE_COL2 = '#8d78b8', ROUTE_COL = '#ffe14a'; // バトルコース／TIME ATTACK だけのコース／道順
const W = 240, DPR = 2, PAD = 110;

const bboxOf = (p) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, z] of p) { if (x < a) a = x; if (x > c) c = x; if (z < b) b = z; if (z > d) d = z; } return [a, b, c, d]; };
const line = (pts, o = {}) => ({ p: pts, bb: bboxOf(pts), ...o });

export class CityMap {
  // opts：{ area, courses: [{ base, pts, battle }], extra: [[[x,z],...]]（首都高など） }
  constructor({ area, courses = [], extra = [] }) {
    const D = CITY_DATA[area];
    this.area = area;
    // 道：3段階（車道の幅 14m 以上／9m 以上／それより細い）
    this.roads = D.roads.map((R) => { const w = R.p.reduce((m, q) => m + q[2], 0) / R.p.length * 2; return line(R.p, { w, k: w >= 14 ? 2 : w >= 9 ? 1 : 0 }); });
    this.rails = (D.rails || []).map((p) => line(p));
    this.extra = extra.map((p) => line(p));
    this.setCourses(courses);
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const { bb } of this.roads) { x0 = Math.min(x0, bb[0]); z0 = Math.min(z0, bb[1]); x1 = Math.max(x1, bb[2]); z1 = Math.max(z1, bb[3]); }
    this.bounds = [x0, z0, x1, z1];
    this.span = Math.max(x1 - x0, z1 - z0) * 1.08;
    // 海・川：標高データの水面（10m 格子）を 1 点 1 画素の小さな画像に
    const T = D.terrain;
    if (T?.wet) {
      const b = atob(T.wet), cv = document.createElement('canvas'); cv.width = T.nx; cv.height = T.nz;
      const g = cv.getContext('2d'), im = g.createImageData(T.nx, T.nz);
      for (let k = 0; k < T.nx * T.nz; k++) if ((b.charCodeAt(k >> 3) >> (k & 7)) & 1) { im.data[k * 4] = 40; im.data[k * 4 + 1] = 98; im.data[k * 4 + 2] = 150; im.data[k * 4 + 3] = 165; }
      g.putImageData(im, 0, 0); this.sea = { cv, T };
    }
    this.cv = document.createElement('canvas'); this.at = null;
    this.names = DISTRICTS[area] || [];
  }
  setCourses(courses) { this.courses = courses.map((C) => line(C.pts.filter((_, i) => i % 3 === 0).concat([C.pts[0]]), { base: C.base, battle: C.battle })); this.at = null; }

  // 下絵を描き直す（sc：画面の 1px（240px の枠）あたりの倍率 [px/m]。cur：今走っているコース）
  paint(px, pz, sc, cur) {
    const N = Math.ceil((W * Math.SQRT2 + PAD * 2) * DPR), c = this.cv.getContext('2d'), k = sc * DPR;
    if (this.cv.width !== N) { this.cv.width = this.cv.height = N; }
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, N, N);
    const ox = px - N / 2 / k, oz = pz - N / 2 / k, x1 = ox + N / k, z1 = oz + N / k;
    const vis = (L, m = 20) => L.bb[0] < x1 + m && L.bb[2] > ox - m && L.bb[1] < z1 + m && L.bb[3] > oz - m;
    if (this.sea) { const { cv, T } = this.sea; c.imageSmoothingEnabled = true; c.drawImage(cv, (T.x0 - T.cell / 2 - ox) * k, (T.z0 - T.cell / 2 - oz) * k, T.nx * T.cell * k, T.nz * T.cell * k); }
    c.lineCap = 'round'; c.lineJoin = 'round';
    const draw = (list, style, wd) => { c.strokeStyle = style; c.lineWidth = wd * DPR; c.beginPath(); for (const L of list) { if (!vis(L)) continue; const p = L.p; c.moveTo((p[0][0] - ox) * k, (p[0][1] - oz) * k); for (let i = 1; i < p.length; i++) c.lineTo((p[i][0] - ox) * k, (p[i][1] - oz) * k); } c.stroke(); };
    const far = sc < 0.1; // 街の全体：細い道は薄い線だけ
    draw(this.rails, 'rgba(150,120,120,0.45)', far ? 0.5 : 0.9);
    const cls = [0, 1, 2].map((n) => this.roads.filter((R) => R.k === n));
    const wd = [Math.max(far ? 0.45 : 1, 5.5 * sc), Math.max(far ? 0.9 : 1.9, 10 * sc), Math.max(far ? 1.8 : 3.6, 16 * sc)];
    if (!far) for (const n of [1, 2]) draw(cls[n], 'rgba(4,8,16,0.75)', wd[n] + 1.4); // 縁取り
    draw(cls[0], far ? 'rgba(130,150,185,0.55)' : 'rgba(128,148,184,0.8)', wd[0]);
    draw(cls[1], 'rgba(178,196,226,0.9)', wd[1]);
    draw(cls[2], '#f2f6ff', wd[2]);
    draw(this.extra, 'rgba(110,205,150,0.6)', far ? 1 : 1.6); // 首都高
    const cw = far ? 1.1 : 2;
    draw(this.courses.filter((C) => !C.battle && C.base !== cur), COURSE_COL2, cw * 0.8);
    draw(this.courses.filter((C) => C.battle && C.base !== cur), COURSE_COL, cw);
    if (cur) { const L = this.courses.filter((C) => C.base === cur); draw(L, 'rgba(20,4,34,0.85)', cw + 3); draw(L, '#e3b8ff', cw + 1.2); } // 今のコースは太く
    this.at = { px, pz, sc, cur };
  }

  // c：240px の枠（左上が原点）。(px, pz) が枠の中心に来るように、rot だけ回して置く
  draw(c, px, pz, sc, rot, cur = null) {
    const A = this.at;
    if (!A || A.sc !== sc || A.cur !== cur || Math.hypot(px - A.px, pz - A.pz) * sc > PAD) this.paint(px, pz, sc, cur);
    const n = this.cv.width / DPR, B = this.at;
    c.save(); c.translate(W / 2, W / 2); c.rotate(rot); c.translate((B.px - px) * sc, (B.pz - pz) * sc);
    c.drawImage(this.cv, -n / 2, -n / 2, n, n);
    c.restore();
  }
}
