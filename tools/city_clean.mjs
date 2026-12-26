// 街のデータの後処理（南横浜・尼崎）：車線をふさぐ分離帯を切り、車道に重なる建物を道路の外まで縮める（形が残らない小さい物は置かない）
// 道の形・幅を変えたときは毎回動かす（何度動かしても同じ結果になる）。尼崎は tools/amagasaki_smooth.mjs のあとに。
// usage: node tools/city_clean.mjs [yokohama|amagasaki]
import fs from 'fs';
const H = Math.hypot, r1 = (v) => Math.round(v * 10) / 10;
const NEED = 1.35; // 左車線の中心から、分離帯の端までの余裕 [m]（車の半幅 0.95 ＋ 0.4）
const OUT = 0.25; // 建物を車道の端からさらに離す距離
for (const name of ['yokohama', 'amagasaki'].filter((n) => !process.argv[2] || n === process.argv[2])) {
  const file = `src/data/${name}.js`, yk = name === 'yokohama', D = (await import(`../src/data/${name}.js`)).default, raw = JSON.parse(JSON.stringify(D)); // 南横浜は読み込み時に線をならすので、書き出すのは元の点のまま
  const M = await import(`../src/render/${name}.js`), c = yk ? M.yokohamaCorridor() : M.amagasakiCorridor();
  const lift = (q) => (yk ? q[6] : q[4]);
  // ---- 分離帯 ----
  const cut = new Map(); let nb = 0; // 分離帯の番号 → 消す区間
  for (const R of D.roads) R.p.forEach((q, i, P) => {
    if (q[2] < 2.7) return; // 1 車線の細い道
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = H(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l;
    for (const sd of [1, -1]) {
      const o = (sd * q[2]) / 2, x = q[0] - tz * o, z = q[1] + tx * o; let hit = false;
      D.medians.forEach((G, m) => { for (let k = 0; k < G.length - 1; k++) {
        const [ax, az] = G[k], [bx, bz] = G[k + 1]; if (Math.min(ax, bx) - x > 6 || x - Math.max(ax, bx) > 6 || Math.min(az, bz) - z > 6 || z - Math.max(az, bz) > 6) continue;
        const near = (px, pz) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1))); return [H(px - ax - dx * t, pz - az - dz * t) - 0.35, t]; };
        const [d, t] = near(x, z); if (d > NEED) continue;
        hit = true; const L = H(bx - ax, bz - az) || 1, w = 3.5 / L; let S = cut.get(m); if (!S) cut.set(m, (S = [])); S.push([k + Math.max(0, t - w), k + Math.min(1, t + w)]);
      } });
      if (hit) nb++;
    }
  });
  const block = new Set(cut.keys());
  // 道が（30°以上の角度で）分離帯を渡っている所：道幅のぶんだけ開ける（閉じていると、道順の案内が分離帯を横切るか、その道へ行けない）
  let ng = 0; const cr = (ux, uz, vx, vz) => ux * vz - uz * vx;
  D.medians.forEach((G, m) => { for (let k = 0; k < G.length - 1; k++) { const [ax, az, ay] = G[k], [bx, bz] = G[k + 1], L = H(bx - ax, bz - az) || 1;
    for (const R of D.roads) for (let i = 1; i < R.p.length; i++) { const p = R.p[i - 1], q = R.p[i], l = H(q[0] - p[0], q[1] - p[1]) || 1; if (Math.abs(p[0] - ax) > 90 || Math.abs(p[1] - az) > 90) continue;
      const x = cr(q[0] - p[0], q[1] - p[1], bx - ax, bz - az), sn = Math.abs(x) / l / L; if (sn < 0.5 || (yk && Math.abs((ay || 0) - p[4]) > 2) || (!yk && p[4] > 1.5)) continue;
      const u = cr(ax - p[0], az - p[1], bx - ax, bz - az) / x, t = cr(ax - p[0], az - p[1], q[0] - p[0], q[1] - p[1]) / x; if (u < 0 || u > 1 || t < 0 || t > 1) continue;
      const w = (Math.max(2.5, q[2]) + 1.2) / sn, go = (d) => { let j = k, f = t * L + d; const l = (i) => H(G[i + 1][0] - G[i][0], G[i + 1][1] - G[i][1]); while (f < 0 && j > 0) f += l(--j); while (j < G.length - 2 && f > l(j)) f -= l(j++); return j + Math.max(0, Math.min(1, f / (l(j) || 1))); }; /* 道のりで ±w */ let S = cut.get(m); if (!S) cut.set(m, (S = [])); S.push([go(-w), go(w)]); ng++; } } });
  let kept = [];
  D.medians.forEach((G, m) => {
    const S = (cut.get(m) || []).sort((a, b) => a[0] - b[0]), g = raw.medians[m]; let gl = 0; for (let k = 1; k < g.length; k++) gl += H(g[k][0] - g[k - 1][0], g[k][1] - g[k - 1][1]);
    if (block.has(m) && gl < 80) return; // 小さな島（導流帯など）は半分だけ残すと不自然なので、まるごと外す
    if (!S.length) { kept.push(g); return; }
    const at = (u) => { const k = Math.min(g.length - 2, Math.floor(u)), f = u - k; return g[k].map((v, j) => (j < 2 ? r1(v + (g[k + 1][j] - v) * f) : v + (g[k + 1][j] - v) * f)); };
    let u = 0; const piece = (a, b) => { if (b - a < 1e-6) return; const P = [at(a)]; for (let k = Math.floor(a) + 1; k < b - 1e-9; k++) P.push(g[k]); P.push(at(b)); let len = 0; for (let k = 1; k < P.length; k++) len += H(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); if (len > (block.has(m) ? 4 : 10)) kept.push(P); }; // 4m 未満の切れ端は残さない
    for (const [a, b] of S) { if (a > u) piece(u, a); u = Math.max(u, b); } piece(u, g.length - 1);
  });
  raw.medians = kept.filter((P) => P.some((q) => { c.levelY = 0; const g = c.leveled; c.leveled = false; const d = c.query(q[0], q[1]); c.leveled = g; return !d.far && d.d < 3; })); // 道の無い所（街の外）に浮いている線も外す
  // ---- 建物 ----
  c.obs = []; c.ogrid = new Map(); c.leveled = false; // 平面で見る（橋の下・上も空ける）
  const bin = Buffer.from(D.buildings.data, 'base64'), I = new Int32Array(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length)), out = []; let k = 0, count = 0, shrunk = 0, dropped = 0;
  const area = (P) => { let s = 0; P.forEach((a, i) => { const b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; }); return Math.abs(s / 2); };
  const inside = (P, x, z) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > z !== P[j][1] > z && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) r = !r; return r; };
  const RG = 30, rg = new Map(); for (const R of D.roads) for (const q of R.p) { const kk = Math.floor(q[0] / RG) + ',' + Math.floor(q[1] / RG); (rg.get(kk) || rg.set(kk, []).get(kk)).push(q); }
  const deepest = (P) => { // 車道へいちばん深く入っている点
    let w = null; const see = (x, z) => { const q = c.query(x, z); if (!q.far && q.d < OUT && (!w || q.d < w.d)) w = { x, z, d: q.d, nx: q.nx, nz: q.nz }; };
    P.forEach((a, i) => { const b = P[(i + 1) % P.length], n = Math.max(1, Math.ceil(H(b[0] - a[0], b[1] - a[1]) / 0.5)); for (let t = 0; t < n; t++) see(a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n); });
    return w;
  };
  while (k < I.length) {
    const h0 = yk ? 4 : 3, hd = [...I.slice(k, k + h0 - 1)], m = I[k + h0 - 1]; k += h0; let P = []; for (let j = 0; j < m; j++, k += 2) P.push([I[k] / 10, I[k + 1] / 10]);
    const A0 = area(P); let w = deepest(P), it = 0;
    if (w && w.d < -0.05) {
      while (w && w.d < 0.1 && it++ < 14 && P.length > 2) {
        // 半平面で切る：車道の端から OUT だけ外の線より外側だけを残す
        const e = OUT + 0.1 - w.d, px = w.x + w.nx * e, pz = w.z + w.nz * e, sd = (q) => (q[0] - px) * w.nx + (q[1] - pz) * w.nz, Q = [];
        P.forEach((a, i) => { const b = P[(i + 1) % P.length], u = sd(a), v = sd(b); if (u >= 0) Q.push(a); if (u >= 0 !== v >= 0) { const t = u / (u - v); Q.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } });
        P = Q.filter((a, i) => { const b = Q[(i + 1) % Q.length]; return H(a[0] - b[0], a[1] - b[1]) > 0.15; }); w = P.length > 2 ? deepest(P) : null;
      }
      const A1 = P.length > 2 ? area(P) : 0; if (A1 < Math.max(10, A0 * 0.3) || (w && w.d < -0.2)) { dropped++; continue; } shrunk++;
      P = P.map((q) => [r1(q[0]), r1(q[1])]);
    }
    // 建物の中を道が通り抜ける（輪郭の点だけでは分からない）
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of P) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); }
    let thru = false; for (let gx = Math.floor(x0 / RG); gx <= Math.floor(x1 / RG) && !thru; gx++) for (let gz = Math.floor(z0 / RG); gz <= Math.floor(z1 / RG) && !thru; gz++) for (const q of rg.get(gx + ',' + gz) || []) if (inside(P, q[0], q[1])) { thru = true; break; }
    if (thru) { dropped++; continue; }
    out.push(...hd, P.length, ...P.flatMap((q) => [Math.round(q[0] * 10), Math.round(q[1] * 10)])); count++;
  }
  raw.buildings = { ...raw.buildings, count, data: Buffer.from(Int32Array.from(out).buffer).toString('base64') };
  const head = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n');
  fs.writeFileSync(file, `${head}\nexport default ${JSON.stringify(raw)};\n`);
  console.log(name, '分離帯でふさがれた車線の点', nb, '分離帯', D.medians.length, '→', raw.medians.length, '道が渡る所を開けた', ng, '/ 建物', D.buildings.count, '→', count, '縮めた', shrunk, '置かない', dropped);
}
