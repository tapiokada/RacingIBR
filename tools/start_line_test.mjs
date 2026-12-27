// スタート位置：線の前後がまっすぐ（向きの変化 8°以内）で、2台が並べる幅がある所か（順走・逆走は同じ線）
// usage: node tools/start_line_test.mjs
import { getCoursePath } from '../src/physics/track.js';
import { LAYOUTS } from '../src/data/map.js';
const SHORT = { wgp: 30, yk_motomachi: 60 }; // 池袋WGP：コースでいちばん長い直線が 84m なので、そのまん中。元町：道が狭く、並べる広さがある直線は 150m の1か所だけ
let bad = 0;
for (const L of LAYOUTS.filter((l) => /_f$/.test(l.key) && (/^(ama|yk)_/.test(l.key) || (!l.course.circuit && !l.course.touge)))) {
  const p = getCoursePath(L), h0 = p.posAt(0, 0).h, N = p.length;
  const run = (d) => { let s = 0; for (; s < 400; s += 2) { const h = p.posAt((d * (s + 2) + N) % N, 0).h; if (Math.abs(Math.atan2(Math.sin(h - h0), Math.cos(h - h0))) > 0.14) break; } return s; };
  let hw = 99; for (let s = -30; s <= 30; s += 2) hw = Math.min(hw, p.hw[p.posAt((s + N) % N, 0).i]);
  const need = SHORT[L.key.replace(/_f$/, '')] || 100, a = run(1), b = run(-1), ok = a >= need && b >= need && hw >= 2.7; if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${L.key.padEnd(18)} 前 ${a}m 後 ${b}m 半幅 ${hw.toFixed(1)}m`);
}
console.log(bad ? `${bad} FAIL` : 'all ok'); process.exit(bad ? 1 : 0);
