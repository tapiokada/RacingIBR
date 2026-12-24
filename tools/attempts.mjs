// 追い抜きの試みの統計（AI の中の状態は使わず、位置だけで数える＝どの AI にも同じ基準）
// 仕掛け：後ろの車 i が、前の車 j とのラインからのずれの差 1.2m 以上で、バンパーの間 5m 以内に 0.3 秒以上いた
//   成功：車長1つ分より前へ出た／失敗：バンパーの間 8m より離れた・または真後ろ（ずれの差 0.8m 未満で重なりなし）へ 0.5 秒戻った
//   並んだ：前後が重なった（中心の間 < 車長）。接触：仕掛けの間〜終わって 1 秒以内の接触。仕掛けの外の接触は「追従」
export class Attempts {
  constructor(label = '') { this.m = new Map(); this.label = label; this.ev = []; this.fol = 0; this.near = 0; }
  step(t, dt, i, j, g, dDev, CL, s = 0) { // i が後ろから j を狙う組。g：中心の間（+ は j が前）
    const k = i + '>' + j; let a = this.m.get(k); if (!a) this.m.set(k, a = { on: false, w: 0, b: 0, hist: null });
    const D = Math.abs(dDev); if (g > 0.5 && g < CL + 5) this.near += dt; // バンパーの間 5m 以内で後ろにいた時間（仕掛けられる機会）
    if (!a.on) {
      if (g > 0.5 && g < CL + 5 && D >= 1.2 && (a.was || g > 0.5)) { a.w += dt; if (a.w >= 0.3) { a.on = true; a.b = 0; a.cur = { t, s, k, ov: false, hit: 0, res: null }; } } else a.w = 0;
      return;
    }
    const c = a.cur; if (g < CL) c.ov = true;
    if (g < -CL) this.end(a, 'ok', t);
    else if (g > CL + 8) this.end(a, 'ng', t);
    else if (g > CL && D < 0.8) { a.b += dt; if (a.b > 0.5) this.end(a, 'ng', t); } else a.b = 0;
  }
  end(a, r, t) { a.cur.res = r; a.cur.te = t; this.ev.push(a.cur); a.on = false; a.w = 0; a.last = a.cur; }
  hit(t, i, j) { // 組のどちらの向きでも。開いている仕掛け → 1 秒以内に終わった仕掛け → 追従
    const A = [this.m.get(i + '>' + j), this.m.get(j + '>' + i)].filter(Boolean);
    const o = A.find((a) => a.on) || null; if (o) { o.cur.hit++; return; }
    const r = A.map((a) => a.last).find((c) => c && t - c.te < 1); if (r) { r.hit++; return; }
    this.fol++;
  }
  done(t) { for (const a of this.m.values()) if (a.on) this.end(a, 'open', t); }
  // 集計：start は始まって T0 秒までの仕掛け（スタート直後の混み合い）
  static sum(evs) { const n = evs.length, ok = evs.filter((e) => e.res === 'ok').length, ov = evs.filter((e) => e.ov).length, h = evs.filter((e) => e.hit).length; return `${n} 並び ${ov} 成功 ${ok}（${Attempts.ci(ok, n)}） 接触 ${h}（${Attempts.ci(h, n)}）`; }
  static ci(k, n) { if (!n) return '-'; const z = 1.96, p = k / n, d = 1 + z * z / n, c = (p + z * z / 2 / n) / d, w = z * Math.sqrt(p * (1 - p) / n + z * z / 4 / n / n) / d; return `${(100 * p).toFixed(1)}%・95% の幅 ${(100 * Math.max(0, c - w)).toFixed(1)}〜${(100 * (c + w)).toFixed(1)}`; }
  static parse(txt) { return [...txt.matchAll(/ATT (\S+) (\S+) t (\S+)-\S+ s \d+ ov (\d) hit (\d+) (\w+)/g)].map((m) => ({ k: m[2], t: +m[3], ov: m[4] === '1', hit: +m[5], res: m[6] })); }
  print() { for (const e of this.ev) console.log(`ATT ${this.label} ${e.k} t ${e.t.toFixed(1)}-${e.te.toFixed(1)} s ${e.s.toFixed(0)} ov ${+e.ov} hit ${e.hit} ${e.res}`); console.log(`ATTFOL ${this.label} ${this.fol}`); console.log(`ATTNEAR ${this.label} ${this.near.toFixed(1)}`); }
}
