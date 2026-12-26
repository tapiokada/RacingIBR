// 街（南横浜・尼崎）の「置く場所」：出発・Rリセット・道の外からの自動復帰で同じ決め方をする
// 左側通行の左車線の中央・今の進行方向に近い向き・分離帯や擁壁から車の横に 0.5m 以上・前が空いている所
const HALF = 0.9, SIDE = 0.5, LEN = 2.2; // 車の半幅・横の余裕・車の半長 [m]
const FR = [0.5, 0.6, 0.4, 0.7, 0.3, 0.8, 0.15, 0]; // 中心線から左の端まで何割の所か（近い順に試す）
const BENDS = [0, 0.02, -0.02, 0.05, -0.05, 0.1, -0.1];

// 車を置いたときの横・前後の余裕 [m]（0 以上なら、車の横に SIDE 以上あいている）
export function spotClear(corr, x, z, h) {
  const s = Math.sin(h), c = Math.cos(h); let m = 1e9;
  for (const a of [LEN, 0, -LEN]) for (const b of [HALF + SIDE, 0, -HALF - SIDE]) { const q = corr.query(x + s * a + c * b, z + c * a - s * b); m = Math.min(m, -q.d); }
  return m;
}

// 前方の空き [m]：まっすぐ〜半径10m の曲がりで、壁に当たらずに進める距離の最大
export function spotAhead(corr, x, z, h, max) {
  let best = 0;
  for (const k of BENDS) {
    let X = x, Z = z, H = h, d = 0;
    for (; d < max; d += 1.5) { X += Math.sin(H) * 1.5; Z += Math.cos(H) * 1.5; H += k * 1.5; if (corr.query(X, Z).d > -HALF) break; }
    if (d > best) best = d; if (best >= max) break;
  }
  return best;
}

// p: { x, z, h, y } の近くで置く場所を選ぶ。ahead: 前にほしい距離。返り値 { x, z, h, y, clear, ahead }
export function citySpot(corr, p, { ahead = 20, R = 45, turn = 25 } = {}) {
  const keep = corr.levelY, y0 = Number.isFinite(p.y) ? p.y : null, C = [];
  for (let r = R; !C.length && r < 5000; r *= 4) for (const g of corr.segs) {
    const dx = g.bx - g.ax, dz = g.bz - g.az, l2 = dx * dx + dz * dz; if (l2 < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((p.x - g.ax) * dx + (p.z - g.az) * dz) / l2)), px = g.ax + dx * t, pz = g.az + dz * t, d = Math.hypot(px - p.x, pz - p.z);
    if (d > r + g.hw) continue;
    const lift = y0 != null && g.y != null ? Math.max(0, Math.abs(g.y - y0) - 1) * 10 : 0; // 立体交差：今の高さに近い路面
    const city = g.road === 'yoko' || g.road === 'ama', half = g.hw - 0.6, h0 = Math.atan2(dx, dz);
    for (const h of city ? [h0, h0 + Math.PI] : [h0]) for (const [k, f] of (city ? FR : [0]).entries()) {
      const o = half * f, x = px + Math.cos(h) * o, z = pz - Math.sin(h) * o;
      C.push({ x, z, h: Math.atan2(Math.sin(h), Math.cos(h)), y: g.y ?? null, cost: Math.hypot(x - p.x, z - p.z) + lift + turn * (1 - Math.cos(h - p.h)) + k * 1.5 });
    }
  }
  C.sort((a, b) => a.cost - b.cost);
  let best = null;
  for (const q of C) {
    if (best && q.cost >= best.total) break;
    corr.levelY = q.y ?? y0 ?? keep;
    q.clear = spotClear(corr, q.x, q.z, q.h); q.total = q.cost + (q.clear < 0 ? 40 - q.clear * 40 : 0);
    if (best && q.total >= best.total) continue;
    q.ahead = spotAhead(corr, q.x, q.z, q.h, ahead); q.total += (ahead - q.ahead) * 2;
    if (!best || q.total < best.total) best = q;
  }
  corr.levelY = keep;
  return best;
}

// 道の外へ出たまま（0.5 秒以上・端から 4m 以上）なら、近くの車線へ戻す。M: モード（offT を持たせる）
export function cityRecover(M, session, corr, dt) {
  const c = session.player.car; corr.levelY = c.y;
  const q = corr.query(c.x, c.z);
  M.offT = q.far || q.d > 4 ? (M.offT || 0) + dt : 0;
  if (M.offT > 0.5) { M.offT = 0; session.resetPlayer(); }
}
