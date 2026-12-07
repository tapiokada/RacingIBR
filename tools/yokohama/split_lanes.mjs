// 行きと帰りで同じ道を通るコース（山下ふ頭・山下公園コースの山下ふ頭へ渡る道）を、中央の仕切り（バリケード）で左右の車線に分ける。
// 重なる区間（行きの [a0, a1] と帰りの [b0, b1]）の両端の交差点で、どちらへ行けばよいか迷わないよう、仕切りを交差点の中まで延ばして
// 行きの車線は行きの道へ、帰りの車線は帰りの道へしかつながらないようにする。
// 左側通行で仕切ると、奥の交差点（重なる区間の先）で行きと帰りの車線が交差してしまう場合は、奥の周回（a1〜b0）を逆向きに回る（flipLoop）。
// 入力・出力は生成済みのコースの点列 [[x, z, 路面の半幅, 高さ], ...]（2m 間隔・順走の向き）。返り値は { P, blocks }
// usage（生成済みのデータを直接直す）：node tools/yokohama/split_lanes.mjs src/data/yokohama.js yamashita
import fs from 'fs';

const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// 自分自身と 3m 以内で重なる区間（前後 60 点＝120m 以上離れた点どうし）。行き [a0, a1]・帰り [b0, b1]
function overlap(P) {
  const N = P.length, hit = [];
  for (let i = 0; i < N; i++) {
    let ok = false;
    for (let j = 0; j < N && !ok; j++) { const d = Math.abs(i - j); if (Math.min(d, N - d) < 60) continue; if (dist(P[i], P[j]) < 3) ok = true; }
    hit.push(ok);
  }
  const runs = []; let s = -1;
  for (let i = 0; i <= N; i++) { if (i < N && hit[i]) { if (s < 0) s = i; } else if (s >= 0) { runs.push([s, i - 1]); s = -1; } }
  const big = runs.filter(([a, b]) => b - a >= 20);
  if (big.length !== 2) throw new Error('overlap runs ' + JSON.stringify(runs));
  return big;
}

// 端点 A（向き ta）から B（向き tb）へ 3 次エルミート曲線で 2m 間隔に（両端は含まない）
function hermite(A, ta, B, tb) {
  const L = dist(A, B), k = L * 1.1, out = [], n = Math.max(2, Math.round((L * 1.15) / 2));
  for (let s = 1; s < n; s++) {
    const t = s / n, h00 = 2 * t ** 3 - 3 * t ** 2 + 1, h10 = t ** 3 - 2 * t ** 2 + t, h01 = -2 * t ** 3 + 3 * t ** 2, h11 = t ** 3 - t ** 2;
    out.push([h00 * A[0] + h10 * k * ta[0] + h01 * B[0] + h11 * k * tb[0], h00 * A[1] + h10 * k * ta[1] + h01 * B[1] + h11 * k * tb[1], A[2] + (B[2] - A[2]) * t, A[3] + (B[3] - A[3]) * t]);
  }
  return out;
}
const dirOf = (P, i, j) => { const l = dist(P[i], P[j]) || 1; return [(P[j][0] - P[i][0]) / l, (P[j][1] - P[i][1]) / l]; };

// 2m 間隔に並べ直す（閉じた線。高さ・半幅も線形補間）
function resample(P) {
  const C = [...P, P[0]], L = [0];
  for (let i = 1; i < C.length; i++) L.push(L[i - 1] + dist(C[i], C[i - 1]));
  const T = L.at(-1), n = Math.round(T / 2), out = []; let j = 0;
  for (let k = 0; k < n; k++) {
    const s = (k * T) / n; while (L[j + 1] < s) j++;
    const t = (s - L[j]) / (L[j + 1] - L[j] || 1), a = C[j], b = C[j + 1];
    out.push(a.map((v, m) => v + (b[m] - v) * t));
  }
  return out;
}

export function splitCourse(P0, { O = 3.2, laneHw = 2.2, divHw = 0.2, cut = 7, flipLoop = true, BIAS = 0.2 } = {}) {
  let P = P0.map((q) => q.slice());
  let [[a0, a1], [b0, b1]] = overlap(P);
  if (flipLoop) {
    // 奥の周回（a1〜b0）を逆向きに：行きの重なりの終わりから周回の終わり（帰りの重なりの始まりの手前）へ、周回を逆にたどり、周回の始まりから帰りの重なりへ
    const i1 = a1 - cut, j1 = b0 - cut, i2 = a1 + cut, j2 = b0 + cut;
    const H1 = hermite(P[i1], dirOf(P, i1 - 1, i1), P[j1], dirOf(P, j1, j1 - 1));
    const H2 = hermite(P[i2], dirOf(P, i2, i2 - 1), P[j2], dirOf(P, j2, j2 + 1));
    const loop = P.slice(i2, j1 + 1).reverse();
    P = resample([...P.slice(0, i1 + 1), ...H1, ...loop, ...H2, ...P.slice(j2)]);
    [[a0, a1], [b0, b1]] = overlap(P);
  }
  const N = P.length;
  // 車線の中心へ：進む向きの左へ O。仕切りは両端の交差点の側だけ（重なる区間の端から KEEP 点）。重なる区間の中ほど（山下ふ頭へ渡る道の曲がり角）は
  // 道幅いっぱい使えるよう仕切らない（約 10m の道を 2 車線に分けると、曲がり角でふくらんで仕切りに擦る）。端の外 RAMP 点・中ほどへ RAMP_IN 点で 0 へ
  // 路面の半幅（wh）は、交差点を曲がり終えた所（端から 4〜10 点）で車線の幅へ絞る（交差点の中で絞ると曲がり角の外側の壁に擦る）
  const RAMP = 14, KEEP = 20, RAMP_IN = 15, w = new Float64Array(N), wh = new Float64Array(N), ss = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  for (const [s, e] of [[a0, a1], [b0, b1]]) for (let i = s - RAMP; i <= e + RAMP; i++) {
    const k = ((i % N) + N) % N, din = Math.min(i - s, e - i), inner = ss(1 - (din - KEEP) / RAMP_IN);
    w[k] = Math.max(w[k], din < 0 ? ss(1 + din / RAMP) : inner);
    wh[k] = Math.max(wh[k], Math.min(inner, ss((din - 4) / 6)));
  }
  const Q = P.map((q, i) => { const [tx, tz] = dirOf(P, (i - 2 + N) % N, (i + 2) % N), o = O * w[i]; return [q[0] + tz * o, q[1] - tx * o, q[2] + (Math.min(laneHw, q[2]) - q[2]) * wh[i], q[3]]; }); // 路面の半幅：仕切りのある所は車線の幅、その前後は元の幅へなめらかに（急に変わると段差の角にぶつかる）
  // 仕切り：行きの車線の点と、帰りの車線の一番近い点の間。重なる区間の中は両方の車線が寄せきった所（w ≥ 0.97）だけ、
  // 交差点の側は両方の走れる幅（半幅＋路肩 0.6m）が重なる間（重なる区間の前後 40 点まで探す）。入口側・奥側の 2 本。
  // 交差点を曲がって車線に入る側は外へふくらむので、仕切りは中点より BIAS だけまっすぐ進む側の車線へ寄せる
  // （入口側：行きが左折・帰りが直進 → 帰りの車線へ / 奥側：帰りが左折・行きが直進 → 行きの車線へ）
  const near = (i) => { let bj = -1, bd = 1e9; for (let j = b0 - 40; j <= b1 + 40; j++) { const k = ((j % N) + N) % N, d = dist(Q[i], Q[k]); if (d < bd) { bd = d; bj = k; } } return [bj, bd]; };
  const runs = [[], []];
  for (let i = a0 - 40; i <= a1 + 40; i++) {
    const k = ((i % N) + N) % N, [j, d] = near(k), inside = i >= a0 && i <= a1;
    const end = i < (a0 + a1) / 2 ? 0 : 1, t = end === 0 ? 0.5 + BIAS : 0.5 - BIAS;
    if (inside ? w[k] >= 0.97 : d < Q[k][2] + Q[j][2] + 2.2) runs[end].push([Q[k][0] + (Q[j][0] - Q[k][0]) * t, Q[k][1] + (Q[j][1] - Q[k][1]) * t]);
  }
  // 4m ごとの線分に
  const blocks = [];
  for (const mids of runs) for (let k = 0; k + 2 < mids.length; k += 2) blocks.push([r1(mids[k][0]), r1(mids[k][1]), r1(mids[k + 2][0]), r1(mids[k + 2][1]), divHw, 'divider']);
  // 仕切りの近くは、路面の半幅を仕切りの面から 0.9m 手前まで（横浜GPの仕切りと同じ。レーシングラインが仕切りの端へ寄らない）。車線の幅より狭くはしない
  for (const q of Q) {
    let dm = 1e9;
    for (const [ax, az, bx, bz, hw] of blocks) { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((q[0] - ax) * dx + (q[1] - az) * dz) / (dx * dx + dz * dz))); dm = Math.min(dm, Math.hypot(q[0] - ax - dx * t, q[1] - az - dz * t) - hw); }
    q[2] = Math.min(q[2], Math.max(laneHw, dm - 0.9));
  }
  return { P: Q.map(([x, z, h, y]) => [r1(x), r1(z), r1(h), r2(y)]), blocks, a: [a0, a1], b: [b0, b1] };
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const [file, id] = process.argv.slice(2);
  const src = fs.readFileSync(file, 'utf8'), at = src.indexOf('export default ');
  const head = src.slice(0, at), Y = JSON.parse(src.slice(at + 15).replace(/;\s*$/, ''));
  const { P, blocks, a, b } = splitCourse(Y.courses[id], JSON.parse(process.env.OPT || '{}'));
  Y.courses[id] = P;
  Y.courseBlocks = { ...(Y.courseBlocks || {}), [id]: blocks };
  fs.writeFileSync(file, head + 'export default ' + JSON.stringify(Y) + ';\n');
  console.log(id, 'points', P.length, 'lanes', a, b, 'divider segments', blocks.length);
}
