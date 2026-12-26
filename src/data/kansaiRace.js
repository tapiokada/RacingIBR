// 関西遠征の招待レース（SAKABE CIRCUIT）の顔ぶれと、相手の速さの合わせ方
//   町内の決まり：速い車は、招待車（自分の車）に合わせて吸気とタイヤを絞る（絞り q は modes/kansaiLap.js の matchSpec）。
//   受付で自分の車を1周走らせて測り（soloLap）、コテツがそのラップと同じになる絞りを LAPS の表から決める。
//   基準は初めて受付をしたときの車（st.kansai.lap）。あとから速くした分は、相手は KEEP の割合しか付いてこない（改造した分だけ有利になる）。遅い車に替えたときは、相手もその車に合わせる
import { AMAGASAKI_RIVALS } from './rivals.js';
import { KANSAI_BOSS } from './kansai.js';

export const MATCH_SKILL = 0.93; // コテツと互角になる自分の腕前（AI の腕前で。0.90 では負け、0.95 なら勝てるくらい：tools/kansai_race.mjs）
export const KEEP = 0.6;
const LEAD = +(globalThis.process?.env?.LEAD || 0.002); // コテツの狙いのラップを、自分の測ったラップより何割遅くするか
const GAPS = [0, 0.012, 0.018, 0.024, 0.03, 0.036, 0.045]; // コテツ・速い順に、狙いのラップを何割遅くするか
const QS = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75];
// 絞り QS ごとのラップ[s]（tools/kansai_laps.mjs で測る）
const LAPS = {
  am_hachi: [268.2, 242.4, 227.6, 215.1, 206.1, 198.8, 192.8, 188],
  am_nagi: [261.7, 238.1, 220.5, 208.8, 200.1, 192.7, 185.3, 179.9],
  am_genzo: [280.7, 249.6, 230.4, 217.9, 210.2, 202.7, 196.6, 191.7],
  am_shota: [253.9, 229.5, 216.5, 207.4, 198.3, 191.8, 185.1, 180.9],
  am_fumie: [240.4, 218.2, 203.2, 192.1, 183.5, 176.1, 169.8, 165.1],
  am_kei: [233.1, 215.5, 198.6, 185.9, 177, 171.1, 165, 160.5],
  am_ran: [227.1, 206.8, 194.6, 184.6, 177.2, 170.4, 163.8, 157.6],
  am_kotetsu: [220.6, 200.6, 188.3, 177.7, 170.6, 164.1, 158.4, 154.4],
};
// 顔ぶれ：コテツと、尼崎の走り屋から6人（毎回1人が休み）
export function kansaiField(seed = 1) {
  const L = AMAGASAKI_RIVALS.filter((r) => r.id !== KANSAI_BOSS), out = L[(seed * 3) % L.length];
  return [...L.filter((r) => r !== out).map((r) => r.id), KANSAI_BOSS];
}
// 相手の絞り { id: { q, lap } }。lap：自分の車の測ったラップ、base：初めての受付のときのラップ
export function kansaiMatch(ids, lap, base = lap) {
  const target = (lap > base ? lap : base + KEEP * (lap - base)) * (1 + LEAD), z = QS.length - 1, out = {};
  const L = [...ids].sort((a, b) => LAPS[a][4] - LAPS[b][4]);
  L.forEach((id, i) => {
    const T = LAPS[id], want = target * (1 + GAPS[i]);
    let q = want <= T[z] ? QS[z] : 0, t = want <= T[z] ? T[z] : T[0];
    for (let k = 0; k < z; k++) if (want <= T[k] && want > T[k + 1]) { q = QS[k] + 0.25 * (T[k] - want) / (T[k] - T[k + 1]); t = want; }
    out[id] = { q: Math.round(q * 1000) / 1000, lap: t };
  });
  return out;
}

// ===== コテツに負けたときの助言（結果の画面）=====
const TIPS = {
  corner: [['tire', ['tire_high', 'tire_race_m'], 'コーナーで踏ん張るタイヤ'], ['suspension', ['sus_street', 'sus_full'], '車高が下がり、曲がりやすくなる足回り'], ['lightweight', ['lw_2', 'lw_3', 'lw_4'], '曲がる・止まる・加速のすべてに効く軽量化'], ['brake', ['brk_pad', 'brk_full'], '2周もつブレーキ']],
  straight: [['turbo', ['tb_small'], '直線の伸びを足すターボ'], ['boreup', ['bore_1'], '全域のトルク'], ['lightweight', ['lw_2', 'lw_3', 'lw_4'], '曲がる・止まる・加速のすべてに効く軽量化'], ['ecu', ['ecu_rom', 'ecu_sub', 'ecu_full'], '出力を引き出す ECU']],
};
// 区間 k（0〜2）の性格：曲がっている割合・いちばん長い直線[m]・真ん中の点
export function sectorKind(path, k) {
  const a = path.sectors[k], b = path.sectors[k + 1] ?? path.length; let n = 0, c = 0, run = 0, best = 0, mid = null;
  for (let i = 0; i < path.n; i++) {
    if (path.s[i] < a || path.s[i] >= b) continue;
    const bend = Math.abs(path.curv[i]) > 1 / 90; n++; if (bend) { c++; run = 0; } else { run += path.lseg[i] || 2; best = Math.max(best, run); }
    if (!mid && path.s[i] >= (a + b) / 2) mid = { x: path.x[i], z: path.z[i] };
  }
  return { bend: c / Math.max(1, n), straight: best, mid };
}
// d：{ gap 総合の差[s], sum 区間ごとに広がった差[s×3]（無ければ null）, best 自分のベストラップ, ref 受付で測った車の目安, equipped, parts（PART_BY_ID）, kinds（sectorKind×3）, names（区間の場所の名前×3） }
// 戻り値：文の配列（どこで離されたか → 腕か車か → 効く改造）
export function raceAdvice(d) {
  const out = [], sg = (x) => x.toFixed(1), k = d.sum ? d.sum.indexOf(Math.max(...d.sum)) : -1, avg = d.kinds.reduce((a, x) => a + x.bend, 0) / 3, corner = k < 0 || d.kinds[k].bend >= avg;
  if (k >= 0 && d.sum[k] > 0) out.push(`いちばん離された所：S${k + 1}${d.names?.[k] ? `（${d.names[k]}のあたり）` : ''}で合計 ${sg(d.sum[k])}秒。${corner ? 'コーナーの多い区間です' : `直線の長い区間です（最長 約${Math.round(d.kinds[k].straight / 50) * 50}m）`}`);
  const spare = d.best != null && d.ref ? d.best - d.ref : null;
  if (spare != null && spare > d.ref * 0.012) out.push(`走り方：この車の目安は1周 ${fmtLap(d.ref)}。あなたのベストは ${fmtLap(d.best)}（+${sg(spare)}秒）。${corner ? 'ブレーキを少し早めに終えて、立ち上がりで早くアクセルを開けると縮みます' : '直線の手前のコーナーを、出口で早く踏めるように回ると縮みます'}`);
  const E = d.equipped || {}, best = (cat, L) => { const cur = d.parts[E[cat]]; return L.map((id) => d.parts[id]).find((p) => p && (!cur || p.rank > cur.rank) && p.id !== E[cat]); };
  const ups = TIPS[corner ? 'corner' : 'straight'].map(([cat, L, why]) => ({ p: best(cat, L), why })).filter((x) => x.p).slice(0, 2);
  if (ups.length) out.push(`効く改造：${ups.map((x) => `${x.p.name}（${x.p.price ? `¥${x.p.price.toLocaleString()}・` : ''}${x.why}）`).join('、')}。あとから速くした分は、相手は6割しか付いてきません`);
  else out.push('車はもう十分に仕上がっています。スタートで前に出て、ブレーキで抜かれないように内側を守るのが近道です');
  return out;
}
const fmtLap = (t) => `${Math.floor(t / 60)}分${(t % 60).toFixed(1).padStart(4, '0')}秒`;
