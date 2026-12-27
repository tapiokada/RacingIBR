// 平滑化スプライン（tools/real/fit.mjs・tools/real の道の当てはめで使う）
// 3 次の平滑化スプライン：Σ w (q-y)² + λ ∫ q''²（λ = L⁴。L は点ごとの列でもよい）。s：道に沿った距離
export function spline(s, Y, w, L) {
  const n = s.length, lam = typeof L === 'number' ? () => L ** 4 : (i) => L[i] ** 4, h = []; for (let i = 0; i < n - 1; i++) h.push(Math.max(0.3, s[i + 1] - s[i]));
  const a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), Q = Y.map((y) => Float64Array.from(y));
  for (let i = 0; i < n; i++) { const W = w[i] * ((h[i - 1] || h[i] || 1) + (h[i] || h[i - 1] || 1)) / 2; a[i] = W + 1e-9; for (const q of Q) q[i] *= W + 1e-9; }
  for (let i = 1; i < n - 1; i++) {
    const m = (h[i - 1] + h[i]) / 2, d = [1 / h[i - 1] / m, -(1 / h[i - 1] + 1 / h[i]) / m, 1 / h[i] / m], k = lam(i) * m;
    a[i - 1] += k * d[0] * d[0]; a[i] += k * d[1] * d[1]; a[i + 1] += k * d[2] * d[2]; b[i - 1] += k * d[0] * d[1]; b[i] += k * d[1] * d[2]; c[i - 1] += k * d[0] * d[2];
  }
  const D = new Float64Array(n), l1 = new Float64Array(n), l2 = new Float64Array(n); // LDLᵀ（帯幅 2）
  for (let i = 0; i < n; i++) { D[i] = a[i] - (i > 0 ? l1[i - 1] ** 2 * D[i - 1] : 0) - (i > 1 ? l2[i - 2] ** 2 * D[i - 2] : 0); l1[i] = (b[i] - (i > 0 ? l1[i - 1] * l2[i - 1] * D[i - 1] : 0)) / D[i]; l2[i] = c[i] / D[i]; }
  for (const q of Q) { for (let i = 0; i < n; i++) q[i] -= (i > 0 ? l1[i - 1] * q[i - 1] : 0) + (i > 1 ? l2[i - 2] * q[i - 2] : 0); for (let i = 0; i < n; i++) q[i] /= D[i]; for (let i = n - 1; i >= 0; i--) q[i] -= (i < n - 1 ? l1[i] * q[i + 1] : 0) + (i < n - 2 ? l2[i] * q[i + 2] : 0); }
  return Q;
}
