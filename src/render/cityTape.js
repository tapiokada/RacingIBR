// 街の組み立ての「はい・いいえ」と番号の記録（南横浜）。道・交差点・縁石のどこを描くか、どう分けるかは、道のデータが同じなら毎回同じ答えになるので、
// 前もって計算した答え（src/data/city_shape.js、作る：node tools/yokohama/shape.mjs）を順に読むだけにする。点の位置・高さは記録せず、いつもの式で計算する（描く形は記録なしの時と同じ）
// 記録と合わない時は例外を投げ、呼ぶ側が記録なしで計算し直す
// 大きさを減らすため、前のビットから次のビットの出やすさを学ぶ符号（LZMA と同じ範囲符号）で詰める
export class Tape {
  constructor(text = null) {
    this.w = text === null; this.r = 0xffffffff; this.h = 0; this.P = new Uint16Array(1 << 17).fill(1024); this.n = 0; // P：1 が出にくさ（11 ビット）。h：1 ビットの答えの、直前の並び
    if (this.w) { this.b = []; this.lo = 0; this.c = 0; this.m = 1; return; }
    const s = atob(text), b = (this.b = new Uint8Array(s.length)); for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i); this.v = 0; for (let i = 0; i < 5; i++) this.v = ((this.v << 8) | b[this.n++]) >>> 0;
  }
  bitW(k, o) { const P = this.P, p = P[k], q = (this.r >>> 11) * p; if (o) { this.lo += q; this.r = (this.r - q) >>> 0; P[k] = p - (p >> 5); } else { this.r = q; P[k] = p + ((2048 - p) >> 5); } while (this.r < 16777216) { this.r = (this.r << 8) >>> 0; this.out(); } }
  bitR(k) { const P = this.P, p = P[k], q = (this.r >>> 11) * p; let o = 0; if (this.v >= q) { this.v = (this.v - q) >>> 0; this.r = (this.r - q) >>> 0; P[k] = p - (p >> 5); o = 1; } else { this.r = q; P[k] = p + ((2048 - p) >> 5); } while (this.r < 16777216) { this.r = (this.r << 8) >>> 0; this.v = ((this.v << 8) | (this.b[this.n++] ?? 0)) >>> 0; } return o; }
  out() { if (this.lo < 0xff000000 || this.lo >= 4294967296) { const c = this.lo >= 4294967296 ? 1 : 0; let x = this.c; do { this.b.push((x + c) & 255); x = 255; } while (--this.m); this.c = Math.floor(this.lo / 16777216) & 255; } this.m++; this.lo = (this.lo % 16777216) * 256; }
  // n ビット（16 まで）の値を 1 つ。上の 8 桁は上からの並びで、下の桁は位置だけで学ぶ
  put(v, n) { v = +v; if (!(v >= 0 && v < 2 ** n && Number.isInteger(v))) throw new Error(`Tape：${v} は ${n} ビットに入らない`); if (n === 1) { this.bitW(this.h, v); this.h = ((this.h << 1) | v) & 4095; return v; } let c = 1; for (let i = n - 1; i >= 0; i--) { const o = (v >> i) & 1; this.bitW(4096 + n * 512 + c, o); c = c < 128 ? c * 2 + o : 256 + i; } return v; }
  get(n) { if (n === 1) { const o = this.bitR(this.h); this.h = ((this.h << 1) | o) & 4095; return o; } if (this.n > this.b.length + 8) throw new Error('Tape：足りない'); let c = 1, v = 0; for (let i = n - 1; i >= 0; i--) { const o = this.bitR(4096 + n * 512 + c); v = v * 2 + o; c = c < 128 ? c * 2 + o : 256 + i; } return v; }
  mark(v) { if (this.bad) throw new Error('Tape：使えない'); if (this.w) this.put(v, 12); else if (this.get(12) !== v) throw new Error(`Tape：${v} の所で記録と合わない`); }
  f32(v) { F[0] = v; if (this.w) { this.put(U[0] >>> 16, 16); this.put(U[0] & 0xffff, 16); return F[0]; } const a = this.get(16); U[0] = ((a << 16) | this.get(16)) >>> 0; return F[0]; }
  text() { for (let i = 0; i < 5; i++) this.out(); let t = ''; for (const c of this.b) t += String.fromCharCode(c); return btoa(t); }
}
// 答えの並び：先に全部読んで確かめてから使う（途中で合わないと分かっても、描きかけにならない）。ask(f)：記録があれば次の答え、無ければ f() を計算
export function answers(tp, bits) {
  if (!tp || tp.bad) return { ask: (f) => f(), end() {} };
  const A = []; if (tp.w) return { ask: (f) => { const v = +f(); A.push(v); return v; }, end() { tp.put(A.length >> 12, 12); tp.put(A.length & 4095, 12); for (const v of A) tp.put(v, bits); tp.mark(0x3c3); } };
  try { const n = tp.get(12) * 4096 + tp.get(12); for (let i = 0; i < n; i++) A.push(tp.get(bits)); tp.mark(0x3c3); } catch (e) { console.warn('線の形の記録が使えないので計算し直す', e.message); tp.bad = true; return { ask: (f) => f(), end() {} }; }
  let i = 0; return { ask: (f) => (i < A.length ? A[i++] : f()), end() { if (i !== A.length) console.warn('線の形の記録の数が合わない', i, A.length); } };
}
const F = new Float32Array(1), U = new Uint32Array(F.buffer);
