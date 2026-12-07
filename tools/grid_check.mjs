// サーキット（ARCADE のコース）のスタート位置からの最初のコーナーまでの距離
import { LAYOUTS } from '../src/data/map.js';
import { getCoursePath } from '../src/physics/track.js';
const keys = process.argv.slice(2);
const Ls = LAYOUTS.filter((L) => L.course.circuit && (keys.length ? keys.includes(L.key) : true));
const hd = (path, s) => { const a = path.posAt(s - 2, 0), b = path.posAt(s + 2, 0); return Math.atan2(b.x - a.x, b.z - a.z); };
const turn = (path, s0, s1) => { let t = 0, p = hd(path, s0); for (let s = s0 + 2; s <= s1; s += 2) { const h = hd(path, s); let d = h - p; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; t += d; p = h; } return (t * 180) / Math.PI; };
// コーナー：40m で 25°以上曲がる所
export function firstCorner(path, from) { for (let s = from; s < from + 3000; s += 2) if (Math.abs(turn(path, s, s + 40)) > 25) return s; return null; }
if (process.argv[1].endsWith('grid_check.mjs')) for (const L of Ls) {
  let path; try { path = getCoursePath(L); } catch (e) { continue; }
  if (path.open) continue;
  const c = firstCorner(path, -10);
  console.log(L.key.padEnd(22), 'len', path.length | 0, 'pole→corner', c == null ? '-' : (c + 10) | 0, 'grid turn', turn(path, -70, -10).toFixed(0) + '°');
}
