// 道の縦断（高さ）のならし：標高データの格子（10m）のくせで、勾配が数 m のうちに 15% も変わる所があり、80〜100km/h で車が長く浮いた。
// 道の点を（交差点でつながる道もまたいで）1 本の線として見て、勾配の変わり方が上に凸 CREST・下に凸 SAG [1/m] を超える所だけ、
// 高さを少しずつ動かす。長い坂の勾配（急坂の街らしさ）はそのまま残る。動かすのは MAX m まで
const CREST = 0.011, SAG = 0.03, MAX = 2;
const NET = new WeakMap(); // 1 本目の点の並び → つながりの表（節の番号 id・節の最初の点 F・端どうしの判定 D・3 点の組 T・節ごとの組 of）
function netOf(lines) {
  const F = [], D = [], id = lines.map((L) => new Int32Array(L.p.length)), cell = new Map(), key = (x, z) => Math.floor(x / 2) * 7919 + Math.floor(z / 2);
  // 節：道の端どうし（0.7m 以内・高さの差 1m 以内）は同じ 1 点
  lines.forEach((L, k) => L.p.forEach((q, i) => {
    let n = -1; const end = i === 0 || i === L.p.length - 1;
    if (end) for (let a = -1; a <= 1 && n < 0; a++) for (let b = -1; b <= 1 && n < 0; b++) for (const e of cell.get((Math.floor(q[0] / 2) + a) * 7919 + Math.floor(q[1] / 2) + b) || []) if (Math.hypot(e.q[0] - q[0], e.q[1] - q[1]) < 0.7) { const [k1, i1] = F[e.n], w = Math.abs(lines[k1].y[i1] - L.y[i]) < 1; D.push([k, i, k1, i1, w]); if (w) { n = e.n; break; } }
    if (n < 0) { n = F.length; F.push([k, i]); if (end) { const c = key(q[0], q[1]); (cell.get(c) || cell.set(c, []).get(c)).push({ q, n }); } }
    id[k][i] = n;
  }));
  // 3 点ずつの組：道の途中と、交差点をほぼまっすぐ（40°以内）抜ける道どうし
  const A = [], T = [], ends = new Map();
  const tri = (a, b, c, l1, l2) => { if (a !== c && l1 > 0.2 && l2 > 0.2) T.push([a, b, c, l1, l2]); };
  lines.forEach((L, k) => {
    const P = L.p, n = P.length, d = (i, j) => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]);
    for (let i = 1; i < n - 1; i++) tri(id[k][i - 1], id[k][i], id[k][i + 1], d(i - 1, i), d(i, i + 1));
    if (n > 1) for (const e of [0, 1]) { const o = e ? n - 1 : 0, u = e ? n - 2 : 1, w = e ? Math.max(0, n - 5) : Math.min(n - 1, 4); (ends.get(id[k][o]) || ends.set(id[k][o], []).get(id[k][o])).push({ u: id[k][u], l: d(o, u), h: Math.atan2(P[w][0] - P[o][0], P[w][1] - P[o][1]) }); }
  });
  for (const [b, L] of ends) for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) if (Math.cos(L[i].h - L[j].h) < -0.76) tri(L[i].u, b, L[j].u, L[i].l, L[j].l);
  const of = F.map(() => []); T.forEach((t, i) => { for (let k = 0; k < 3; k++) of[t[k]].push(i); });
  return { n: lines.length, P: lines.map((L) => L.p), id, F, D, T, of };
}
// lines：[{ p: 点の並び [[x, z]…], y: 高さの並び（書き換える）, lo: 点ごとに下げてよい量 [m]（省略：MAX） }]
export function easeGrades(lines, { crest = CREST, sag = SAG, max = MAX, iter = 1500 } = {}) {
  // 同じ道の点の並びで何度も呼ばれる（render/yokohama.js）ので、つながりの表は使い回す（端どうしを同じ点と見るかの判定が、前と全部同じ時だけ）
  let N0 = NET.get(lines[0]?.p); if (!N0 || N0.n !== lines.length || N0.P.some((p, k) => p !== lines[k].p) || N0.D.some(([k, i, a, b, w]) => Math.abs(lines[a].y[b] - lines[k].y[i]) < 1 !== w)) { N0 = netOf(lines); if (lines.length) NET.set(lines[0].p, N0); }
  const { id, F, T, of } = N0, Y0 = F.map(([k, i]) => lines[k].y[i]), Y = Y0.slice(), LO = Y.map(() => max); lines.forEach((L, k) => { if (L.lo) for (let i = 0; i < L.p.length; i++) { const n = id[k][i]; if (L.lo[i] < LO[n]) LO[n] = L.lo[i]; } });
  // 直す必要のある組とその周りだけを、くり返し少しずつ動かす
  let Q = T.map((_, i) => i), used = 0;
  const on = new Uint8Array(T.length);
  for (let it = 0; it < iter && Q.length; it++) {
    const N = []; on.fill(0);
    for (const i of Q) {
      const [a, b, c, l1, l2] = T[i], g = (Y[b] - Y[a]) / l1 - (Y[c] - Y[b]) / l2, m = (l1 + l2) / 2, e = g > crest * m ? g - crest * m : g < -sag * m ? g + sag * m : 0;
      if (Math.abs(e) < 0.002) continue;
      const ga = 1 / l1, gc = 1 / l2, gb = ga + gc, s = (1.2 * e) / (ga * ga + gb * gb + gc * gc); let mv = 0;
      for (const [n, v] of [[a, s * ga], [b, -s * gb], [c, s * gc]]) { const y = Math.max(Y0[n] - LO[n], Math.min(Y0[n] + max, Y[n] + v)); mv = Math.max(mv, Math.abs(y - Y[n])); Y[n] = y; }
      if (mv < 1e-5) continue;
      for (const n of [a, b, c]) for (const j of of[n]) if (!on[j]) { on[j] = 1; N.push(j); }
    }
    Q = N; used = it;
  }
  let dh = 0; lines.forEach((L, k) => { for (let i = 0; i < L.y.length; i++) { const v = Y[id[k][i]]; dh = Math.max(dh, Math.abs(v - L.y[i])); L.y[i] = v; } });
  return { used, left: Q.length, dh };
}
