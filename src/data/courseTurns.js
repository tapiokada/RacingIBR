// コースの線から角を見つける（コースを流す間の案内・柵の矢印で共通）。DOM・three を使わない（試験 tools/course_turns_test.mjs）
//   pts：一周の点 [[x, z, ...], ...]（順走の順。閉じている）。戻り値：[{ s 角の入口, e 出口 [m], ang 曲がる角度（+ 右・− 左） [度], r 一番きつい所の半径 }]（s の順）
// 向きは (sin h, cos h)、右は (−cos h, sin h)（physics の car.right() と同じ）
const STEP = 2, HALF = 5; // 2m おき。前後 5m の向きの差から曲がりを出す
export function courseTurns(pts, { minAng = 35, maxR = 32 } = {}) {
  const P = pts.map((q) => [q[0], q[1]]), S = [0];
  for (let i = 1; i <= P.length; i++) { const a = P[i - 1], b = P[i % P.length]; S.push(S[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const len = S.at(-1), n = Math.max(8, Math.round(len / STEP)), ds = len / n, Q = [];
  for (let k = 0, i = 0; k < n; k++) { const s = k * ds; while (i < P.length - 1 && S[i + 1] < s) i++; const a = P[i], b = P[(i + 1) % P.length], t = (s - S[i]) / (S[i + 1] - S[i] || 1); Q.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  const at = (k) => Q[((k % n) + n) % n], w = Math.round(HALF / ds);
  const turn = (k) => { const a = at(k - w), b = at(k), c = at(k + w), ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1]; return Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz) / (w * ds); }; // 曲率（+ 右）
  const K = Array.from({ length: n }, (_, k) => turn(k)), lim = 1 / 60, out = [];
  let k0 = K.findIndex((v) => Math.abs(v) < lim); if (k0 < 0) k0 = 0;
  for (let i = 0; i < n;) {
    const v = K[(k0 + i) % n]; if (Math.abs(v) < lim) { i++; continue; }
    const sg = Math.sign(v); let j = i, gap = 0, sum = 0, top = 0, end = i;
    for (; j < n; j++) { const c = K[(k0 + j) % n]; if (c * sg >= lim) { gap = 0; end = j; top = Math.max(top, Math.abs(c)); } else if (c * sg < -lim || ++gap * ds > 6) break; sum += c * ds; }
    const ang = sum * 180 / Math.PI;
    if (Math.abs(ang) >= minAng && 1 / top <= maxR) out.push({ s: ((k0 + i) % n) * ds, e: ((k0 + end) % n) * ds, ang, r: 1 / top });
    i = Math.max(end + 1, i + 1);
  }
  out.sort((a, b) => a.s - b.s); out.len = len; return out;
}
// 走る向き dir（+1 順走・−1 逆走）で、いまの距離 s（順走の向きで測る）から次の角。戻り値 { dist, ang（走る向きでの左右）, r } ／ null
export function nextTurn(T, s, dir) {
  let best = null;
  for (const t of T) { const d = (((dir > 0 ? t.s - s : s - t.e) % T.len) + T.len) % T.len; if (!best || d < best.dist) best = { dist: d, ang: dir > 0 ? t.ang : -t.ang, r: t.r }; }
  return best;
}
export const turnWord = (ang) => `${Math.abs(ang) > 140 ? 'ヘアピン ' : Math.abs(ang) < 55 ? 'ゆるく' : ''}${ang > 0 ? '右' : '左'}`;
