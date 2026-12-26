// 称号（第6段階 第3章）：「接頭語（経験）＋本体（走り方）」の組み合わせ（選べるのは 12 × 17 ＝ 204通り。最初から持っている「走り屋」・おふざけの「暴れ馬」も入れて）と、
// 組み合わせ全体を置き換える特別称号 12。DOM を使わない（node のテストから読み込む）。
//
// 記録（st.stats：生涯の累計）
//   T.log（チームの記録）は直近200件で切れ、第五部のシーズン中は一部の戦が入らないので、別に数える。
//   logTeamEvent（src/modes/teamui.js）のいちばん最初に bumpStats を呼ぶ → シーズンの支援金の対象外の戦も、再戦の勝ち・負けも数える。
//   本編の課題（battle.js の storyResult・本編のレース）は logTeamEvent を呼ばない（チームの記録・シーズンの支援金に入れない）が、
//   countTitleEvent（teamui.js）で累計には数える（勝ち負けのある課題だけ。先導について走るだけの lead・tour は数えない）。
//   { n 戦数（バトル＋レース）, b バトル, bw 勝ち, bl 負け, bd 引き分け, snapW ちぎり勝ち, passW 抜いて勝った, twoN/twoW 2本勝負,
//     spN/spW SP バトル, oneW 1本勝負の街・峠のバトル（ちぎり決着のあるもの）の勝ち（先駆者の分母）, roadW SP 以外のバトルの勝ち（差し屋の分母）, closeW 接戦の勝ち, bossW ボスに勝った, r レース, rw 優勝, podium 表彰台, gained 上げた順位の合計, enduFin 耐久の完走,
//     pen ペナルティの合計, penN ペナルティを数えた戦数（以前のセーブでは記録の残っている戦だけ）, clean/cleanMax ペナルティなしの連続, unb/unbMax 負けなしの連続（バトル。引き分けは続く）, revenge {id:1} 負けたあとに倒した相手,
//     km 走行距離の累計（ガレージの車の距離計の増えた分）, mig 以前の記録から推定した }
//
// 称号（st.titles）
//   got：{ id: { d: 取った日, mig: 以前の記録から推定 } }。一度取った称号は消えない（勝率が下がっても）
//   sel：{ p: 接頭語, n: 本体, sp: 特別 }。'auto'（自動）か id。特別は 'none' で使わない
//   fresh：まだ一覧で見ていない称号の id（一覧の「NEW」）。odo：距離計の前回の値（走行距離の累計用）
import { ALL_RIVALS, isBoss } from './rivals.js';
import { defeatedCount, totalWins } from './record.js';
import { licenseMedals } from './team.js';
import { storyPart } from './storyparts.js';
import { SIGHTS, SIGHT_N } from './sights.js';
import { QUESTS } from './quests.js';

const CITY_QUESTS = QUESTS.filter((q) => ['yokohama', 'amagasaki'].includes(q.area)).map((q) => q.id);
const MAX_ODO_STEP = 300; // 1回の確かめで数える距離の上限（km）。車の入れ替わりで距離計がとんでも数えない

export function statsOf(st) {
  const S = (st.stats ||= {});
  for (const k of ['n', 'b', 'bw', 'bl', 'bd', 'snapW', 'passW', 'twoN', 'twoW', 'spN', 'spW', 'closeW', 'bossW', 'r', 'rw', 'podium', 'gained', 'enduFin', 'pen', 'penN', 'clean', 'cleanMax', 'unb', 'unbMax', 'km']) if (!Number.isFinite(S[k])) S[k] = 0;
  // 先駆者・差し屋の分母（あとから足した数）：無い記録は今の数から推定（1本勝負＝勝ち − 2本勝負 − SP、SP 以外＝勝ち − SP）
  if (!Number.isFinite(S.oneW)) S.oneW = Math.max(S.snapW, S.bw - S.twoW - S.spW);
  if (!Number.isFinite(S.roadW)) S.roadW = Math.max(S.passW, S.bw - S.spW);
  S.revenge ||= {};
  return S;
}
export function titlesOf(st) {
  const T = (st.titles ||= {});
  T.got ||= {}; T.sel ||= {}; T.fresh ||= []; T.odo ||= [];
  for (const k of ['p', 'n', 'sp']) T.sel[k] ||= 'auto';
  return T;
}

// ---------------- 条件の部品 ----------------
// 項目：{ lab, cur, need, f: 書き方, le: 以下で達成 }
const it = (lab, cur, need, f = 'n', le = false) => ({ lab, cur, need, f, le });
const rate = (a, b) => (b > 0 ? a / b : 0);
const beatIn = (st, area) => ALL_RIVALS.filter((r) => r.area === area && (st.defeated?.[r.id] || 0) > 0).length;
const areaN = (area) => ALL_RIVALS.filter((r) => r.area === area).length;
const SHUTO = ['c1', 'shinkan', 'yokohama'];
const shutoBeat = (st) => SHUTO.reduce((a, x) => a + beatIn(st, x), 0);
const bossBeat = (st) => ALL_RIVALS.filter((r) => isBoss(r.id) && (st.defeated?.[r.id] || 0) > 0).length;
const questsDone = (st) => Object.values(st.quests?.done || {}).reduce((a, n) => a + (n > 0 ? n : 0), 0);
const decided = (S) => S.b - S.bd + S.r; // 勝ち負けの決まった戦（引き分けを除く）
const winsAll = (S) => S.bw + S.rw;

// 接頭語（経験・量）。rank：自動で選ぶときの格（高いほど優先）
export const PREFIXES = [
  { id: 'p_rookie', name: '駆け出しの', rank: 0, cond: '戦数 10 以下（最初の称号）', items: (S) => [it('戦数', S.n, 10, 'n', true)] },
  { id: 'p_rumor', name: '噂の', rank: 1, cond: '戦数 11 以上', items: (S) => [it('戦数', S.n, 11)] },
  { id: 'p_known', name: '街で知られた', rank: 2, cond: '戦数 31 以上・撃破 10 人以上', items: (S, st) => [it('戦数', S.n, 31), it('撃破', defeatedCount(st), 10, '人')] },
  { id: 'p_named', name: '名の通った', rank: 3, cond: '戦数 61 以上・撃破 25 人以上', items: (S, st) => [it('戦数', S.n, 61), it('撃破', defeatedCount(st), 25, '人')] },
  { id: 'p_veteran', name: '百戦錬磨の', rank: 4, cond: '戦数 121 以上', items: (S) => [it('戦数', S.n, 121)] },
  { id: 'p_legend', name: '伝説の', rank: 6, cond: '戦数 200 以上・撃破 60 人以上', items: (S, st) => [it('戦数', S.n, 200), it('撃破', defeatedCount(st), 60, '人')] },
  { id: 'p_clean', name: '無傷の', rank: 3, cond: 'ペナルティなしで 20 戦続けた', items: (S) => [it('ペナルティなしの連続', S.cleanMax, 20, '戦')] },
  { id: 'p_revenge', name: '雪辱の', rank: 3, cond: '負けたあとに倒した相手が 8 人以上', items: (S) => [it('雪辱した相手', Object.keys(S.revenge).length, 8, '人')] },
  { id: 'p_dawn', name: '夜明けまで走る', rank: 2, cond: 'プレイ時間 30 時間以上', items: (S, st) => [it('プレイ時間', (st.playtime || 0) / 3600, 30, 'h')] },
  { id: 'p_far', name: '千里を駆けた', rank: 3, cond: '走行距離の合計 3,000km 以上（ガレージの全車）', items: (S) => [it('走行距離', S.km, 3000, 'km')] },
  { id: 'p_collector', name: '車道楽の', rank: 2, cond: 'ガレージに 8 台以上', items: (S, st) => [it('所有車', (st.garage || []).length, 8, '台')] },
  { id: 'p_rich', name: '懐の深い', rank: 3, cond: '所持金 ¥10,000,000 以上', items: (S, st) => [it('所持金', st.money || 0, 10000000, 'yen')] },
];

// 本体（走り方）。勝率の条件には最低の数を付ける（偶然取れないように）。joke：おふざけ枠（自動では選ばない）
export const NOUNS = [
  { id: 'n_base', name: '走り屋', rank: 0, cond: '最初から持っている', items: () => [] },
  // 先駆者：ちぎり決着のある「1本勝負の街・峠のバトル」（2本勝負・SP バトル・本編の決勝の再現などを除く）の勝ちのうち、ちぎり勝ちの率
  { id: 'n_snap', name: '先駆者', rank: 3, cond: 'ちぎり勝ち率 70% 以上（1本勝負のバトル 10 勝以上。2本勝負・SP は数えない）', items: (S) => [it('1本勝負の勝ち', S.oneW, 10), it('ちぎり勝ち率', rate(S.snapW, S.oneW), 0.7, 'pct')] },
  // 差し屋：SP バトル（抜く・抜かれるを数えない）以外のバトルの勝ちのうち、抜いて勝った率
  { id: 'n_pass', name: '差し屋', rank: 3, cond: '抜いて勝った率 60% 以上（SP 以外のバトル 10 勝以上）', items: (S) => [it('SP 以外の勝ち', S.roadW, 10), it('抜いて勝った率', rate(S.passW, S.roadW), 0.6, 'pct')] },
  { id: 'n_two', name: '影法師', rank: 3, cond: '2本勝負で 10 勝以上・勝率 60% 以上', items: (S) => [it('2本勝負の勝ち', S.twoW, 10), it('2本勝負の勝率', rate(S.twoW, S.twoN), 0.6, 'pct')] },
  { id: 'n_sp', name: '削り屋', rank: 3, cond: 'SP バトルで 15 勝以上・勝率 60% 以上', items: (S) => [it('SP バトルの勝ち', S.spW, 15), it('SP バトルの勝率', rate(S.spW, S.spN), 0.6, 'pct')] },
  { id: 'n_close', name: '勝負師', rank: 2, cond: '接戦（差 15m 未満）の勝ちが 10 以上', items: (S) => [it('接戦の勝ち', S.closeW, 10)] },
  { id: 'n_gentle', name: '紳士', rank: 2, cond: '1戦あたりのペナルティ 0.1 以下（30 戦以上）', items: (S) => [it('戦数', S.penN, 30), it('ペナルティ／戦', rate(S.pen, S.penN), 0.1, 'f2', true)] },
  { id: 'n_wild', name: '暴れ馬', rank: -1, joke: true, cond: '1戦あたりのペナルティ 1.0 以上（15 戦以上）。自分で選んだときだけ表示', items: (S) => [it('戦数', S.penN, 15), it('ペナルティ／戦', rate(S.pen, S.penN), 1, 'f2')] },
  { id: 'n_champ', name: '覇者', rank: 5, cond: '勝率 80% 以上（30 戦以上。バトルとレースの優勝）', items: (S) => [it('勝敗の決まった戦', decided(S), 30), it('勝率', rate(winsAll(S), decided(S)), 0.8, 'pct')] },
  { id: 'n_boss', name: '主殺し', rank: 4, cond: 'ボス（各エリアの頂点）を 8 人以上撃破', items: (S, st) => [it('撃破したボス', bossBeat(st), 8, '人')] },
  { id: 'n_touge', name: '峠の主', rank: 4, cond: `榛名の ${areaN('haruna')} 人を全員撃破`, items: (S, st) => [it('榛名の撃破', beatIn(st, 'haruna'), areaN('haruna'), '人')] },
  { id: 'n_ghost', name: '環状の亡霊', rank: 4, cond: '首都高（C1・新環状・横浜）で 30 人以上撃破', items: (S, st) => [it('首都高の撃破', shutoBeat(st), 30, '人')] },
  { id: 'n_honor', name: '優等生', rank: 3, cond: 'ライセンスのゴールド 30 以上', items: (S, st) => [it('ゴールド', licenseMedals(st).gold, 30, '個')] },
  { id: 'n_podium', name: '表彰台の常連', rank: 3, cond: 'レースの表彰台 15 回以上', items: (S) => [it('表彰台', S.podium, 15, '回')] },
  { id: 'n_charge', name: '追い上げ屋', rank: 2, cond: 'レースで上げた順位の合計 40 以上（スタートの順位から）', items: (S) => [it('上げた順位', S.gained, 40)] },
  { id: 'n_iron', name: '鉄人', rank: 3, cond: '耐久レースを 3 回以上完走', items: (S) => [it('耐久の完走', S.enduFin, 3, '回')] },
  { id: 'n_handy', name: '便利屋', rank: 1, cond: '依頼を 12 件以上達成', items: (S, st) => [it('依頼の達成', questsDone(st), 12, '件')] },
];

// 特別称号（組み合わせ全体を置き換える）。取るまでは「？？？」と hint だけ見せる。並びは自動で選ぶときの優先の順
export const SPECIALS = [
  { id: 's_all78', name: `全員撃破（${ALL_RIVALS.length}人）`, hint: 'すべての走り屋を倒せ', items: (S, st) => [it('撃破', defeatedCount(st), ALL_RIVALS.length, '人')] },
  { id: 's_all8', name: '全八部 完', hint: '物語の最後まで', items: (S, st) => [it('物語', st.licenses?.granted?.['24H'] && storyPart(st) > 8 ? 1 : 0, 1, 'yn')] },
  { id: 's_perfect', name: 'パーフェクト・ライセンス', hint: 'ライセンスの試験で、ひとつも妥協するな', items: (S, st) => [it('達成', st.licenses?.title ? 1 : 0, 1, 'yn')] },
  { id: 's_24h', name: '24時間の証人', hint: '24時間の最後に、いちばん高い場所へ', items: (S, st) => [it('達成', st.licenses?.tests?.['24H-02']?.medal === 'gold' ? 1 : 0, 1, 'yn')] },
  { id: 's_unbeaten', name: '無敗伝説', hint: '負けを知らないまま、20戦', items: (S) => [it('負けなしの連続', S.unbMax, 20, '戦')] },
  { id: 's_green', name: '緑の地獄の住人', hint: '緑の地獄の走り屋を、すべて倒せ', items: (S, st) => [it('撃破', beatIn(st, 'nring'), areaN('nring'), '人')] },
  { id: 's_shiranui', name: '不知火を越えた者', hint: '池袋の亡霊に、一度ではなく何度でも', items: (S, st) => [it('勝った回数', st.defeated?.zero || 0, 3, '回')] },
  { id: 's_west', name: '西池袋の頂点', hint: '西池袋の走り屋を、ひとり残らず', items: (S, st) => [it('撃破', beatIn(st, 'west'), areaN('west'), '人')] },
  { id: 's_sights', name: '街を知る者', hint: '二つの港町の名所を、ひとつ残らず', items: (S, st) => [it('めぐった名所', Object.values(SIGHTS).flat().filter((x) => st.sights?.[x.id]).length, SIGHT_N, 'か所')] },
  { id: 's_yokohama', name: '横浜最速', hint: '港の街に、いちばん速い男が二人いる', items: (S, st) => [it('撃破', ['yk_fujisawa', 'yk_akasaki'].filter((id) => (st.defeated?.[id] || 0) > 0).length, 2, '人')] },
  { id: 's_amagasaki', name: 'アマの看板', hint: '西の街の走り屋を、ひとり残らず', items: (S, st) => [it('撃破', beatIn(st, 'amagasaki'), areaN('amagasaki'), '人')] },
  { id: 's_errand', name: '港町の何でも屋', hint: '二つの港町の頼みごとを、全部', items: (S, st) => [it('かなえた依頼', CITY_QUESTS.filter((id) => st.quests?.done?.[id] > 0).length, CITY_QUESTS.length, '件')] },
];
for (const d of PREFIXES) d.kind = 'p';
for (const d of NOUNS) d.kind = 'n';
for (const d of SPECIALS) d.kind = 'sp';
export const ALL_TITLES = [...PREFIXES, ...NOUNS, ...SPECIALS];
export const TITLE_BY_ID = Object.fromEntries(ALL_TITLES.map((d) => [d.id, d]));
export const KIND_NAME = { p: '接頭語', n: '本体', sp: '特別' };
// 組み合わせの数（選べる接頭語 × 選べる本体。最初から持っている「走り屋」・おふざけの「暴れ馬」も選べるので入れて 12 × 17 ＝ 204）
export const COMBOS = PREFIXES.length * NOUNS.length;

// ---------------- 進み具合 ----------------
const fmt = (x, f) => (f === 'pct' ? `${Math.round(x * 100)}%` : f === 'f2' ? x.toFixed(2) : f === 'h' ? `${x.toFixed(1)}時間` : f === 'km' ? `${Math.round(x).toLocaleString()}km` : f === 'yen' ? `¥${Math.round(x).toLocaleString()}` : f === 'yn' ? (x ? '済' : '未') : `${Math.round(x)}${f === 'n' ? '' : f}`);
const itemFrac = (x) => (x.le ? (x.cur <= x.need ? 1 : x.cur > 0 ? x.need / x.cur : 1) : x.need > 0 ? Math.min(1, x.cur / x.need) : 1);
const itemOk = (x) => (x.le ? x.cur <= x.need : x.cur >= x.need - 1e-9);
// { ok, frac 0〜1, text「抜いて勝った率 42%/60%」 }
export function titleProgress(st, d) {
  const S = statsOf(st), xs = d.items(S, st);
  return {
    ok: xs.every(itemOk),
    frac: xs.length ? Math.min(...xs.map(itemFrac)) : 1,
    text: xs.map((x) => `${x.lab} ${fmt(x.cur, x.f)}/${fmt(x.need, x.f)}${x.le ? ' 以下' : ''}`).join('・'),
  };
}

// ---------------- 取る・選ぶ ----------------
const today = () => { const d = new Date(); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };
// 走行距離の累計：各車の距離計の増えた分を足す（売った車の分も残る。買った車は最初に見たときの値から）
function trackOdo(st) {
  const S = statsOf(st), T = titlesOf(st), G = st.garage || [];
  for (let i = 0; i < G.length; i++) {
    const c = G[i], km = Number.isFinite(c?.km) ? c.km : null, o = T.odo[i];
    if (km == null) continue;
    if (o && o.id === c.carId && km > o.km && km - o.km <= MAX_ODO_STEP) S.km += km - o.km;
    T.odo[i] = { id: c.carId, km };
  }
  T.odo.length = G.length;
}
// まだ取っていない称号のうち、条件を満たしたものを取る。戻り値：新しく取った称号（定義）の配列。mig：以前の記録から推定
export function checkTitles(st, { mig = false } = {}) {
  if (!st) return [];
  const T = titlesOf(st);
  trackOdo(st);
  const out = [];
  for (const d of ALL_TITLES) {
    if (T.got[d.id]) continue;
    // 走り屋・駆け出しの：最初から持っている（誰でも一度は駆け出しだった。以前のセーブで 10戦を超えていても取れる → 一覧を埋められる）
    const base = d.id === 'n_base' || d.id === 'p_rookie';
    if (base || titleProgress(st, d).ok) {
      T.got[d.id] = { d: today(), ...(mig && !base ? { mig: 1 } : {}) };
      if (!base && !mig) { out.push(d); T.fresh.push(d.id); }
    }
  }
  if (T.fresh.length > 40) T.fresh.splice(0, T.fresh.length - 40);
  return out;
}
export const hasTitle = (st, id) => !!titlesOf(st).got[id];

// 1戦の記録（logTeamEvent から。ev は logTeamEvent と同じ形）。戻り値：新しく取った称号
let LAST = { st: null, list: [] };
export function bumpStats(st, ev) {
  if (!st || !ev || (ev.kind !== 'battle' && ev.kind !== 'race')) return [];
  const S = statsOf(st);
  countEvent(S, ev);
  if (ev.kind === 'battle' && ev.win && !ev.draw) {
    const r = ev.rid ? { id: ev.rid } : ALL_RIVALS.find((x) => x.name === ev.rival);
    if (r && (st.lostTo?.[r.id] || 0) > 0) S.revenge[r.id] = 1; // 負けたことのある相手に勝った（雪辱）
  }
  const got = checkTitles(st);
  LAST = { st, list: got };
  return got;
}
// 直前の1戦で取った称号の名前（決着画面の「★ 新しい称号」用）
export const lastNewTitles = (st) => (LAST.st === st ? LAST.list.map((d) => d.name) : []);
export const newTitleText = (names) => names.map((n) => `★ 新しい称号『${n}』`).join('　');

// 選ぶ：kind 'p' | 'n' | 'sp'、id は 'auto'・（特別は 'none' も）か、取った称号の id。取っていない称号は選べない（false）
export function selectTitle(st, kind, id) {
  const T = titlesOf(st);
  if (!['p', 'n', 'sp'].includes(kind)) return false;
  if (id !== 'auto' && !(kind === 'sp' && id === 'none')) {
    const d = TITLE_BY_ID[id];
    if (!d || d.kind !== kind || !T.got[id]) return false;
  }
  T.sel[kind] = id;
  return true;
}
const best = (st, list) => list.filter((d) => hasTitle(st, d.id) && !d.joke).reduce((a, d) => (!a || d.rank >= a.rank ? d : a), null);
// 今の称号：{ text, special, p, n }（p・n・special は定義）
export function currentTitle(st) {
  if (!st) return { text: '', special: null, p: null, n: null };
  const T = titlesOf(st);
  const pick = (kind, list) => (T.sel[kind] !== 'auto' && hasTitle(st, T.sel[kind]) ? TITLE_BY_ID[T.sel[kind]] : best(st, list));
  let special = null;
  if (T.sel.sp !== 'auto' && T.sel.sp !== 'none' && hasTitle(st, T.sel.sp)) special = TITLE_BY_ID[T.sel.sp];
  else if (T.sel.sp === 'auto' && T.sel.p === 'auto' && T.sel.n === 'auto') special = SPECIALS.find((d) => hasTitle(st, d.id)) || null; // 接頭語・本体を自分で選んだときは組み合わせを出す
  const p = pick('p', PREFIXES) || PREFIXES[0], n = pick('n', NOUNS) || NOUNS[0];
  return { text: special ? special.name : `${p.name}${n.name}`, special, p, n };
}
export const titleText = (st) => currentTitle(st).text;

// あと少しで取れる称号（チーム運営の画面）：取っていない接頭語・本体（おふざけ枠を除く）の進み具合の高い順
export function nearestTitles(st, k = 3) {
  return [...PREFIXES, ...NOUNS].filter((d) => !d.joke && !hasTitle(st, d.id) && d.id !== 'p_rookie')
    .map((d) => ({ d, P: titleProgress(st, d) })).sort((a, b) => b.P.frac - a.P.frac).slice(0, k);
}
export const titleCounts = (st) => ({ got: ALL_TITLES.filter((d) => hasTitle(st, d.id)).length, all: ALL_TITLES.length });

// ---------------- 新しいゲーム・以前のセーブ ----------------
export function initTitles(st) {
  statsOf(st); titlesOf(st);
  checkTitles(st); // 駆け出しの・走り屋
  st.titles.fresh = [];
  return st;
}
// 以前のセーブ：今ある戦績（st.wins・rematchWins・losses・defeated・lostTo・raceRecords と T.log の直近200件）から累計を推定する。
// st.stats があれば何もしない（何度読み込んでも同じ）。推定で取った称号は「以前の記録から推定」
export function migrateTitles(st) {
  if (!st || st.stats) { if (st) { statsOf(st); titlesOf(st); } return st; }
  const S = statsOf(st);
  S.mig = 1;
  const log = st.team?.log || [];
  for (const e of log) if (e.kind === 'battle' || e.kind === 'race') countEvent(S, e);
  // 記録が切れている分は、合計の数から補う（勝ち・負け・戦数・レースの出走・優勝）
  const recs = Object.values(st.raceRecords || {});
  const starts = recs.reduce((a, r) => a + (r.starts || 0), 0), rwins = recs.reduce((a, r) => a + (r.wins || 0), 0);
  S.bw = Math.max(S.bw, totalWins(st));
  S.bl = Math.max(S.bl, st.losses || 0);
  S.b = Math.max(S.b, S.bw + S.bl + S.bd);
  S.r = Math.max(S.r, starts); S.rw = Math.max(S.rw, rwins);
  S.n = Math.max(S.n, S.b + S.r);
  S.oneW = Math.max(S.oneW, S.bw - S.twoW - S.spW); S.roadW = Math.max(S.roadW, S.bw - S.spW); // 記録の切れた勝ちは 1本勝負・SP 以外とみなす
  for (const id of Object.keys(st.lostTo || {})) if ((st.lostTo[id] || 0) > 0 && (st.defeated?.[id] || 0) > 0) S.revenge[id] = 1;
  const g0 = st.garage?.[0];
  if (g0 && g0.carId === '86-GR' && g0.km > 12400) S.km = Math.round(g0.km - 12400); // 最初の車の走った分（それ以外の車は分からない）
  titlesOf(st);
  checkTitles(st, { mig: true });
  st.titles.fresh = [];
  return st;
}
// 記録の1件を数える（bumpStats と以前のセーブの推定で共通。称号は確かめない）
function countEvent(S, ev) {
  const pen = Math.max(0, ev.pen || 0);
  if (ev.kind === 'battle') {
    S.n++; S.b++;
    if (ev.draw) S.bd++;
    else if (ev.win) {
      S.bw++; S.unb++; S.unbMax = Math.max(S.unbMax, S.unb);
      // 1本勝負（ちぎり決着のあるバトル）：ev.one（無い以前の記録は 2本勝負・SP 以外を 1本勝負とみなす）
      const one = ev.one != null ? !!ev.one : !ev.two && ev.how !== 'sp';
      if (one) S.oneW++;
      if (ev.how !== 'sp') S.roadW++;
      if (ev.how === 'snap' && one) S.snapW++; // 先駆者の率（分母 oneW）。2本勝負のちぎり決着は数えない
      if (ev.passed > 0) S.passW++;
      if (ev.how !== 'snap' && ev.how !== 'retire' && Number.isFinite(ev.gap) && Math.abs(ev.gap) < 15) S.closeW++;
      if (ev.boss) S.bossW++;
    } else { S.bl++; S.unb = 0; }
    if (ev.two) { S.twoN++; if (ev.win && !ev.draw) S.twoW++; }
    if (ev.how === 'sp') { S.spN++; if (ev.win) S.spW++; }
  } else {
    S.n++; S.r++;
    if (ev.pos === 1) S.rw++;
    if (ev.pos && ev.pos <= 3) S.podium++;
    if (ev.pos && ev.grid > 0) S.gained += Math.max(0, ev.grid - ev.pos);
    if (ev.pos && ev.endu) S.enduFin++;
  }
  S.pen += pen; S.penN++;
  if (pen > 0) S.clean = 0; else { S.clean++; S.cleanMax = Math.max(S.cleanMax, S.clean); }
}
