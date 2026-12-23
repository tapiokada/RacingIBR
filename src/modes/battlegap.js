// バトルの振り返り（第6段階 H3）：負けたときに「ゴール時の差（m・秒）」と「いちばん離された区間」を1行で出す。
// DOM も three.js も使わない（node のテスト tools/ui_s6_test.mjs から読む）

// 走った距離 → 時刻の記録（距離が増えた所だけ。止まった・戻った所は飛ばして単調に）
export class DistLog {
  constructor() { this.t = []; this.d = []; }
  push(t, d) {
    const n = this.d.length;
    if (!n || d > this.d[n - 1] + 0.05) { this.t.push(t); this.d.push(d); }
  }
  get last() { return this.d.length ? this.d[this.d.length - 1] : -Infinity; }
  // 距離 d を通った時刻（前後の記録の間を直線で）。まだ通っていない距離は null
  at(d) {
    const D = this.d, T = this.t, n = D.length;
    if (!n || d > D[n - 1]) return null;
    if (d <= D[0]) return T[0]; // 記録の始め（スタート）より手前：スタートの時刻（スタートからほとんど動けなかったとき）
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (D[m] <= d) lo = m; else hi = m; }
    if (D[hi] === D[lo]) return T[lo];
    return T[lo] + ((T[hi] - T[lo]) * (d - D[lo])) / (D[hi] - D[lo]);
  }
}

// P：自分の DistLog、R：相手の DistLog、endT：終わった時刻、L：1周（峠は計測区間）の長さ、bounds：区間の境目（S1/S2・S2/S3。LapTracker と同じ）
// 戻り値：{ gapM（＋は自分が前）, gapS（＋は自分が前。相手が今の自分の位置を通ってからの秒）, worst: { lap, sec, from, to, loss }（いちばん離された区間。無ければ null） }
export function battleGapReport(P, R, endT, L, bounds = null) {
  const pd = P.last, rd = R.last;
  if (!Number.isFinite(pd) || !Number.isFinite(rd) || !(L > 0)) return null;
  const gapM = pd - rd;
  let gapS = 0;
  if (gapM < 0) { const t = R.at(pd); gapS = t == null ? 0 : -(endT - t); } // 相手が前：相手が今の自分の位置を通ってからの時間
  else if (gapM > 0) { const t = P.at(rd); gapS = t == null ? 0 : endT - t; }
  const b = bounds || [L / 3, (2 * L) / 3];
  const edges = [0, b[0], b[1], L];
  const dmax = Math.min(pd, rd);
  let worst = null;
  for (let k = 0; k * L < dmax; k++) {
    for (let j = 0; j < 3; j++) {
      const from = k * L + edges[j], to = Math.min(dmax, k * L + edges[j + 1]);
      if (to - from < 30) continue; // 短すぎる区間（最後の切れ端）は比べない
      const p0 = P.at(from), p1 = P.at(to), r0 = R.at(from), r1 = R.at(to);
      if ([p0, p1, r0, r1].some((x) => x == null)) continue;
      const loss = p1 - p0 - (r1 - r0); // ＋：この区間で自分のほうが時間がかかった
      if (loss > 0.05 && (!worst || loss > worst.loss)) worst = { lap: k + 1, sec: j + 1, from, to, loss };
    }
  }
  return { gapM, gapS, worst, L };
}

// 1行の文：「ゴール時の差 −35m（1.24秒）　いちばん離された区間：2周目の S2（0.8〜1.6km）で −0.82秒」
export function battleGapText(rep, { laps = 1, finish = true } = {}) {
  if (!rep) return '';
  const m = Math.round(rep.gapM), s = Math.abs(rep.gapS);
  const head = `${finish ? 'ゴール時' : '決着時'}の差 ${m >= 0 ? '+' : '−'}${Math.abs(m)}m（${s.toFixed(2)}秒）`;
  const w = rep.worst;
  if (!w) return head;
  const km = (x) => (x / 1000).toFixed(1), base = (w.lap - 1) * rep.L; // 区間の位置は、その周のスタートからの距離
  return `${head}　いちばん離された区間：${laps > 1 ? `${w.lap}周目の ` : ''}S${w.sec}（${km(w.from - base)}〜${km(w.to - base)}km）で −${w.loss.toFixed(2)}秒`;
}
