// 新車種（R35・180SX・DR30）の公表トルクから過給前トルクカーブを逆算する（na_curve.mjs と同じ方式）
import { PART_BY_ID } from '../src/data/parts.js';
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const boost = (tb, rpm) => { let b = tb.boost * smooth(tb.spool[0], tb.spool[1], rpm); if (rpm > tb.fade[0]) b *= Math.max(0.3, 1 - (tb.fade[1] * (rpm - tb.fade[0])) / 2000); return b; };
const lerp = (tbl, x) => { if (x <= tbl[0][0]) return tbl[0][1]; for (let i = 1; i < tbl.length; i++) if (x <= tbl[i][0]) { const [a, b] = [tbl[i - 1], tbl[i]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); } return tbl[tbl.length - 1][1]; };
const targets = {
  'R35 (tb_twin_lo)': ['tb_twin_lo', [[800, 260], [1500, 340], [2000, 410], [2500, 490], [3200, 588], [5200, 588], [6000, 556], [6400, 527], [7000, 460], [7100, 448]]],
  '180SX (tb_mid)': ['tb_mid', [[800, 110], [1500, 140], [2000, 165], [2500, 190], [3000, 225], [4000, 275], [5000, 268], [6000, 240], [6500, 220], [7000, 196], [7600, 165]]],
  'DR30 (tb_mid)': ['tb_mid', [[800, 100], [1500, 125], [2000, 145], [2500, 158], [3000, 182], [3500, 205], [4400, 225], [5000, 222], [5500, 214], [6400, 192], [7000, 168], [7100, 163]]],
};
for (const [k, [tid, tbl]] of Object.entries(targets)) {
  const tb = PART_BY_ID[tid]; const out = [];
  const end = tbl[tbl.length - 1][0];
  for (let r = tbl[0][0]; r <= end; r += (r < 3000 ? 250 : 500)) out.push([r, Math.round(lerp(tbl, r) / (1 + boost(tb, r) * 0.85))]);
  if (out[out.length - 1][0] !== end) out.push([end, Math.round(lerp(tbl, end) / (1 + boost(tb, end) * 0.85))]);
  console.log(k, JSON.stringify(out));
}
