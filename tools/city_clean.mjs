// 街のデータの後処理（南横浜・尼崎）：車線をふさぐ分離帯を切り（道に重なる建物の切り取りは tools/real/clip.py）
// 道の形・幅を変えたときは毎回動かす（何度動かしても同じ結果になる）。尼崎は tools/real/fit.mjs のあとに。
// usage: node tools/city_clean.mjs [yokohama|amagasaki]
import fs from 'fs';
const H = Math.hypot, r1 = (v) => Math.round(v * 10) / 10;
const NEED = 1.35; // 左車線の中心から、分離帯の端までの余裕 [m]（車の半幅 0.95 ＋ 0.4）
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
  const head = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n');
  fs.writeFileSync(file, `${head}\nexport default ${JSON.stringify(raw)};\n`);
  console.log(name, '分離帯でふさがれた車線の点', nb, '分離帯', D.medians.length, '→', raw.medians.length, '道が渡る所を開けた', ng);
}
