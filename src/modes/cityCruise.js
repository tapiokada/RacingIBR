// 街（南横浜・尼崎）を流すライバルの線：バトルのコースの左側の車線を、街の走れる範囲（道の縁・中央分離帯）の中に収めた線。
// コースの走行ライン（アウト・イン・アウト）はコース専用の広い範囲で作ってあり、街の道では縁石・分離帯に当たる所があるので、流しているときは使わない。
// DOM・three を使わない（tools/city_cruise_test.mjs からも読む）
const KEEP = 0.38; // 中心から左へ、道の半幅の何割
const CLEAR = 1.6; // 車の中心から道の縁まで空ける距離[m]（車幅の半分＋0.7m。曲がるときの前後の張り出しの分も）
const STEP = 0.25;
const cache = new Map();
const jobs = new Map(); // 計算の途中
// できていれば true。まだなら ms だけ計算を進める（毎フレーム呼ぶ。SAKABE で全部で約 0.4 秒かかるので、一度に計算すると画面が止まる）
export function cruiseReady(path, corr, ms = 4) {
  if (cache.has(path)) return true;
  if (!jobs.has(path)) jobs.set(path, build(path, corr));
  const t0 = performance.now(), J = jobs.get(path);
  while (performance.now() - t0 < ms) if (J.next().done) return true;
  return false;
}
export function cruisePath(path, corr) { while (!cruiseReady(path, corr, 1e9)); return cache.get(path); }
function* build(path, corr) {
  const n = path.n, K = [], tgt = new Float64Array(n), off = new Float64Array(n);
  const nm = Array.from({ length: n }, (_, i) => path.normal(i));
  for (let i = 0; i < n; i++) {
    const hw = path.hw[i], m = Math.floor(hw / STEP), row = [];
    if (i % 24 === 0) yield;
    const lv0 = corr.levelY; corr.levelY = path.y?.[i] ?? 0;
    for (let k = -m; k <= m; k++) { const o = k * STEP; row.push([o, corr.query(path.x[i] + nm[i][0] * o, path.z[i] + nm[i][1] * o).d]); }
    corr.levelY = lv0;
    K.push(row); tgt[i] = -Math.min(hw * KEEP, Math.max(0, hw - 1.6));
  }
  yield;
  // きつい曲がり角（半径 25m 未満）の前後 20m：左折は道の中央寄りから入る・縁との間を広めに取る（内側の縁石に後輪が乗らないように）
  // コースの走行ライン（path.lineOff）は計算に1秒ほどかかるので見ない（流すライバルが出る瞬間に画面が止まる）
  const W = new Float64Array(n), ds = path.length / n, far = Math.ceil(22 / ds), a7 = Math.max(1, Math.round(7 / ds));
  for (let i = 0; i < n; i++) {
    const a = (i - a7 + n) % n, b = (i + a7) % n, ax = path.x[i] - path.x[a], az = path.z[i] - path.z[a], bx = path.x[b] - path.x[i], bz = path.z[b] - path.z[i];
    const k = Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / 7;
    if (Math.abs(k) < 0.04) continue;
    for (let q = -far; q <= far; q++) { const w = Math.min(1, (far - Math.abs(q)) / (far * 0.5)) * Math.sign(k), j = (i + q + n) % n; if (Math.abs(w) > Math.abs(W[j])) W[j] = w; }
  }
  for (let i = 0; i < n; i++) if (W[i] < 0) tgt[i] += (0.4 - tgt[i]) * -W[i];
  // 動的計画法：望みの位置からのずれ・縁との余裕の不足・横への動き（急な車線変更）の合計がいちばん小さい線（周回なので2周ぶん計算して後の1周を使う）
  const JMP = 3, back = []; let cost = null;
  for (let r = 0; r < 2 * n; r++) {
    if (r % 100 === 0) yield;
    const q = r % n, row = K[q], m = row.length >> 1, c = new Float64Array(row.length), bk = new Int16Array(row.length), pm = cost ? cost.length >> 1 : 0;
    for (let k = 0; k < row.length; k++) {
      const [o, d] = row[k], need = CLEAR + 1.2 * Math.abs(W[q]), low = Math.max(0, d + need);
      const own = 0.06 * Math.abs(o - tgt[q]) + 40 * low * low + (d > -1.05 ? 20 * (d + 1.05) + 5 : 0);
      if (!cost) { c[k] = own; continue; }
      let b = 1e18, bi = 0;
      for (let e = -JMP; e <= JMP; e++) { const u = k - m + pm + e; if (u < 0 || u >= cost.length) continue; const w = cost[u] + 0.35 * e * e; if (w < b) { b = w; bi = u; } }
      if (b >= 1e18) { bi = Math.max(0, Math.min(cost.length - 1, k - m + pm)); b = cost[bi] + 50; }
      c[k] = own + b; bk[k] = bi;
    }
    back.push(bk); cost = c;
  }
  let k = 0; for (let u = 1; u < cost.length; u++) if (cost[u] < cost[k]) k = u;
  for (let r = 2 * n - 1; r >= 0; r--) { if (r < n) off[r] = K[r][k][0]; else if (r >= n) off[r - n] = K[r - n][k][0]; if (r === n) break; k = back[r][k]; }
  // 0.25m 刻みの段を、前後 3 点（約 14m）でならす
  const tmp = Float64Array.from(off), w = 3;
  for (let i = 0; i < n; i++) { let a = 0; for (let e = -w; e <= w; e++) a += tmp[(i + e + n) % n]; off[i] = a / (2 * w + 1); }
  yield;
  const p = Object.create(path);
  p.forceOff = Float32Array.from(off);
  for (const k of ['lineOff', 'lx', 'lz', 'lseg', 'curv']) Object.defineProperty(p, k, { value: null, writable: true, configurable: true, enumerable: true });
  p.buildRacingLine();
  p.base = path;
  cache.set(path, p); jobs.delete(path);
}
// 流しているときの目標速度：曲がり角は横 1.8m/s² まで落として、2m/s² のゆるいブレーキで手前から減速する（攻めて曲がらない）
export const CRUISE_LAT = 1.8, CRUISE_DEC = 2;
export function cruiseProfile(p) {
  if (p.cruiseV) return p.cruiseV;
  const n = p.n, v = new Float32Array(n);
  for (let i = 0; i < n; i++) v[i] = Math.max(3.2, Math.sqrt(CRUISE_LAT / Math.max(1e-4, Math.abs(p.curv[i]))));
  for (let r = 0; r < 2; r++) for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[(i + 1) % n] ** 2 + 2 * CRUISE_DEC * p.lseg[i]));
  return (p.cruiseV = v);
}
// 流しているライバルの AI（RaceAI）に合わせる：ミスなし・上の目標速度
export function toCruise(ai, p) { const v = cruiseProfile(p); ai.profile = Float32Array.from(ai.profile, (x, i) => Math.min(x, v[i])); ai.car.aiProf = ai.profile; ai.mistakeRate = 0; return ai; }
