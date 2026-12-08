// ドイツ車（メガーヌ R.S.・ゴルフ GTI／R）の公表トルクから過給前トルクカーブを逆算する（na_curve_new.mjs と同じ方式）
import { PART_BY_ID } from '../src/data/parts.js';
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const boost = (tb, rpm) => { let b = tb.boost * smooth(tb.spool[0], tb.spool[1], rpm); if (rpm > tb.fade[0]) b *= Math.max(0.3, 1 - (tb.fade[1] * (rpm - tb.fade[0])) / 2000); return b; };
const lerp = (tbl, x) => { if (x <= tbl[0][0]) return tbl[0][1]; for (let i = 1; i < tbl.length; i++) if (x <= tbl[i][0]) { const [a, b] = [tbl[i - 1], tbl[i]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); } return tbl[tbl.length - 1][1]; };
const targets = {
  // 275PS/5500rpm・360N·m/3000-5000rpm
  'MEGANE-RS (tb_mid)': ['tb_mid', [[800, 150], [1500, 200], [2000, 250], [2500, 310], [3000, 360], [5000, 360], [5500, 351], [6000, 318], [6500, 280], [6800, 255]]],
  // 220PS/4500-6200rpm・350N·m/1500-4400rpm
  'GOLF-GTI (tb_small)': ['tb_small', [[800, 200], [1500, 350], [4400, 350], [4500, 343], [5000, 309], [5500, 281], [6200, 249], [6500, 232], [6800, 210]]],
  // 280PS/5100-6500rpm・380N·m/1800-5100rpm
  'GOLF-R (tb_small)': ['tb_small', [[800, 200], [1500, 330], [1800, 380], [5100, 380], [5800, 340], [6500, 303], [6800, 280]]],
};
for (const [k, [tid, tbl]] of Object.entries(targets)) {
  const tb = PART_BY_ID[tid]; const out = [];
  const end = tbl[tbl.length - 1][0];
  for (let r = tbl[0][0]; r <= end; r += (r < 3000 ? 250 : 500)) out.push([r, Math.round(lerp(tbl, r) / (1 + boost(tb, r) * 0.85))]);
  if (out[out.length - 1][0] !== end) out.push([end, Math.round(lerp(tbl, end) / (1 + boost(tb, end) * 0.85))]);
  console.log(k, JSON.stringify(out));
}
