// ストーリーの「部」と「関門」（全八部）
// 部は「関門」を順に越えて進む。今いる部＝まだ越えていない最初の関門の部（セーブには持たず、記録から毎回求める）
// → 以前のセーブも、達成済みの関門から「その部の途中」として始まる
//
//   第一部 池袋の走り屋編   ：手がかりを5つ集めると不知火ゼロが西池袋に現れる → ゼロに勝つ
//   第二部 オーバーテイク編 ：本編 EQ001〜014（ノアの回を除く）→ カナタ加入
//   第三部 国内ライセンス編 ：国内B（首都高が解放）→ 国内A。ノア：EQ010 → 試験に通うと S301 → EQ015 → レースで対戦 EQ026 → 首都高ツーリング S302 → 加入 S303
//                            → 五人で EQ016〜018（GR86かランエボか・比較テスト・TEAM OVERTAKE 結成。ノアが仲間でいる話なので加入のあと）
//   第四部 マシン製作編     ：本編 EQ019〜034（ノアの再対決を除く）と、参戦資金 3000万円（スポンサー・クラウドファンディング。src/data/team.js）
//   第五部〜第八部          ：国際C-C → ニュル走行適性 → NLS → ニュル24h（ライセンスセンターの段階）
import { hasLicense } from './licenses.js';
import { ALL_RIVALS } from './rivals.js';
import { defeatedCount } from './record.js';
import { teamState, FUND_GOAL } from './team.js';
import { NOA_REMARKS } from './story_extra.js';

export const PARTS = [
  { n: 1, title: '池袋の走り屋編', goal: '走り屋とバトルしながら情報を集め、池袋の頂点に君臨する亡霊・不知火ゼロに勝つ', gate: '不知火ゼロに勝つ' },
  { n: 2, title: 'オーバーテイク編', goal: 'プロジェクトニュル始動。榛名山の主・天城カナタを仲間にする', gate: 'カナタ加入' },
  { n: 3, title: '国内ライセンス編', goal: '国内B・Aライセンスで腕を磨き、首都高へ。サーキットについてくる白鷺ノアとレースで戦い、首都高を走って、チームに迎える。五人で TEAM OVERTAKE を結成する', gate: '国内Aライセンス取得・ノア加入・TEAM OVERTAKE 結成' },
  { n: 4, title: 'マシン製作編', goal: 'スポンサーを獲得し、レースで実績を作る。スポンサーとクラウドファンディングでニュル参戦の資金を集める', gate: '参戦資金 3000万円・本編 EQ034 まで' },
  { n: 5, title: '国際ライセンス編', goal: '国際C-Cライセンスを取得する', gate: '国際C-Cライセンス取得' },
  { n: 6, title: '渡航準備編', goal: 'ニュルを初めて走り、走行適性試験に合格する', gate: 'ニュル走行適性 合格' },
  { n: 7, title: 'NLS参戦編', goal: 'DMSB Permit を取り、NLS で結果を残す', gate: 'NLS 参戦資格の達成' },
  { n: 8, title: 'ニュル本戦編', goal: 'ニュル24時間に出場する', gate: 'ニュル24h 出場' },
];

// 本編の各話がどの部か（この順に進む）
export const PART_EQ = {
  2: ['EQ001', 'EQ002', 'EQ003', 'EQ004', 'EQ005', 'EQ006', 'EQ007', 'EQ008', 'EQ009', 'EQ011', 'EQ012', 'EQ013', 'EQ014'],
  3: ['EQ010', 'S301', 'EQ015', 'EQ026', 'S302', 'S303', 'EQ016', 'EQ017', 'EQ018'], // S30x はゲーム用の追加の話（src/data/story_extra.js）
  4: ['EQ019', 'EQ020', 'EQ021', 'EQ022', 'EQ023', 'EQ024', 'EQ025', 'EQ027', 'EQ028', 'EQ029', 'EQ030', 'EQ031', 'EQ032', 'EQ033', 'EQ034'],
};
export const EQ_ORDER = [2, 3, 4].flatMap((p) => PART_EQ[p]);
export const EQ_PART = Object.fromEntries(Object.entries(PART_EQ).flatMap(([p, ids]) => ids.map((id) => [id, +p])));
// その話を始めるのに要るライセンス（第三部：ライセンスを取りながらノアの話が進む）
export const EQ_NEED = { EQ015: 'B', EQ026: 'A', S302: 'A' };
// その話を始めるのに要る、第三部でのライセンス試験の回数（サーキットに通うとノアがついてくる）
export const EQ_VISITS = { S301: 1 };
export const LIC_NAME = { B: '国内Bライセンス', A: '国内Aライセンス' };

// ---------------- 第一部：手がかり ----------------
// ライバルに勝つ（rival）／特定の依頼を達成する（quest）と手に入る。CLUE_NEED 個でゼロが西池袋に現れる
export const CLUE_NEED = 5;
export const CLUES = [
  { id: 'c_souma', rival: 'souma', who: '真壁ソウマ（西口ナイツ）', text: '「黒い86を知ってるか？ 西口じゃ“池袋の亡霊”って呼んでる。出る夜は誰も勝てない。…俺もだ」' },
  { id: 'c_ozaki', quest: 'w_battle_ozaki', who: '尾崎ヒロシ（立教通りOB会）', text: '「昔もいたよ、ああいう走りをするヤツは。音が小さいのに、気づくともう前にいる。名前は…シラヌイ、とか言ったか」' },
  { id: 'c_gou', rival: 'gou', who: '黒田ゴウ（要町連合）', text: '「ゼロは仲間を作らねえ。タイマン以外は受けねえし、二度同じ道で会うこともねえ。勝ち続けてるヤツの前にだけ出るって噂だ」' },
  { id: 'c_taxi', quest: 'w_taxi_shuden', who: '杉本ノブヒロ（終電の客）', text: '「残業の帰りにね、山手通りでずっと後ろにいた黒い車がいたんですよ。信号で横に並んだら、運転してたのは若い人でした」' },
  { id: 'c_misaki', rival: 'misaki', who: '椎名ミサキ（BLUE STORM）', text: '「あの86、見た目はほぼノーマル。中身は別物よ。過給機の音がした。…それと、いつも同じライブハウスの裏に停まってる」' },
  { id: 'c_shiori', quest: 'e_battle_shiori', who: '朝比奈シオリ（サンライズ外周会）', text: '「東口にも来たことがある。外周を一周だけ走って、すぐ西へ帰っていった。速さを見せに来たんじゃない、誰かを探してる走りだった」' },
  { id: 'c_hibiki', rival: 'hibiki', who: '神楽ヒビキ（無所属）', text: '「ゼロに会いたいなら、もっと名前を売ることね。あの人は、噂になった相手のところにしか現れない」' },
];
export const CLUE_BY_ID = Object.fromEntries(CLUES.map((c) => [c.id, c]));
// 噂（B7）：まだ手がかりを聞いていない相手（ゼロに勝つまで）。マップに印を付ける
export const rumorRival = (st, id) => !zeroDefeated(st) && CLUES.some((c) => c.rival === id && !prog(st).clues[c.id]);
// まだ聞いていない手がかりの影：「（西口ナイツ）の誰か」と、どうすれば聞けるか
export const clueGroup = (c) => (c.who.match(/（(.+)）/) || [])[1] || '無所属';

// ---------------- 記録 ----------------
// st.prog = { v, clues: {id: 日時}, legacy: {haruna, shuto}, seenPart }
// legacy：勝利数で解放していた頃のセーブで、すでに開いていたエリア（関門で閉じない）
export function prog(st) {
  if (!st.prog) {
    st.prog = { v: Number.isFinite(st.eq?.n) ? 1 : 2, clues: {}, legacy: { haruna: (st.wins || 0) >= 10, shuto: (st.wins || 0) >= 12 }, seenPart: 0 };
    // 以前の本編の進み（EQS の通し番号 n）→ 各話の完了記録と、目的達成済みの話
    const S = st.eq;
    if (S && Number.isFinite(S.n)) {
      for (let i = 0; i < S.n; i++) { const id = `EQ${String(i + 1).padStart(3, '0')}`; S.log[id] ||= st.savedAt || new Date().toISOString(); }
      if (S.obj && !S.objId) S.objId = `EQ${String(S.n + 1).padStart(3, '0')}`;
      delete S.n;
    }
  }
  st.prog.clues ||= {};
  // v2：第三部にノアの追加の話（S301〜303）。以前の決まりで第三部を越えていたセーブは、追加の話を読んだことにする
  if ((st.prog.v || 1) < 2) {
    st.prog.v = 2;
    const L = st.eq?.log;
    if (L?.EQ026 && hasLicense(st, 'A')) for (const id of ['S301', 'S302', 'S303']) L[id] ||= 'migrated';
  }
  return st.prog;
}
export const eqDone = (st, id) => !!st.eq?.log?.[id];
export const clueCount = (st) => Object.keys(prog(st).clues).length;
export const zeroDefeated = (st) => (st.defeated?.zero || 0) >= 1;
export const zeroAppears = (st) => zeroDefeated(st) || clueCount(st) >= CLUE_NEED;

// 手がかりの条件を満たしているか（過去のバトル・依頼の記録でも数える）
function clueMet(st, c) {
  if (c.rival) return (st.defeated?.[c.rival] || 0) >= 1;
  if (c.quest) return (st.quests?.done?.[c.quest] || 0) >= 1;
  return false;
}
// 新しく手に入った手がかりを記録して返す（ゼロに勝ったあとは集めない）
export function syncClues(st) {
  const P = prog(st), out = [];
  if (zeroDefeated(st)) return out;
  for (const c of CLUES) if (!P.clues[c.id] && clueMet(st, c)) { P.clues[c.id] = new Date().toISOString(); out.push(c); }
  return out;
}

// 関門（gates[i] が true なら第 i+1 部を越えた）
export function partGates(st) {
  prog(st); // 以前のセーブの本編の進みを先に移す
  const all = (p) => PART_EQ[p].every((id) => eqDone(st, id));
  return [
    zeroDefeated(st),
    all(2),
    hasLicense(st, 'A') && all(3),
    all(4) && fundReached(st), // 本編の第四部を読み終え、参戦資金 3000万円を集める（第五部からはエントリー費に使うので、一度集めたら越えたまま）
    hasLicense(st, 'IC'),
    hasLicense(st, 'N'),
    hasLicense(st, 'NLS'),
    hasLicense(st, '24H'),
  ];
}
function fundReached(st) {
  const T = teamState(st);
  if (T.fund >= FUND_GOAL) T.fundReached = true;
  return !!T.fundReached;
}
// 今いる部（1〜8。すべて越えたら 9）。関門は順番に越える（前の部が残っていれば、その部の途中）
export function storyPart(st) {
  const G = partGates(st);
  const i = G.findIndex((x) => !x);
  return i < 0 ? 9 : i + 1;
}
export const partOf = (n) => PARTS[Math.min(n, 8) - 1];
export const partLabel = (n) => (n > 8 ? '全八部 完' : `第${'一二三四五六七八'[n - 1]}部 ${partOf(n).title}`);

// ---------------- エリアの解放 ----------------
export const harunaOpen = (st) => zeroDefeated(st) || !!prog(st).legacy.haruna; // 第二部（榛名山の主）から
export const shutoOpen = (st) => hasLicense(st, 'B') || !!prog(st).legacy.shuto; // 国内Bライセンスで首都高へ
// 尼崎（第四部の寄り道「関西遠征」）：第四部に入ったら。先の部へ進んだあと・それより前に第四部を過ぎていたセーブでも開いている
export const kansaiOpen = (st) => storyPart(st) >= 4;
export function areaOpen(st, area) {
  if (area === 'amagasaki') return kansaiOpen(st);
  if (area === 'haruna') return harunaOpen(st);
  if (['c1', 'shinkan', 'yokohama'].includes(area)) return shutoOpen(st);
  return true;
}
export const areaLockText = (area) => (area === 'amagasaki' ? '第四部「マシン製作編」で解放（関西遠征）' : area === 'haruna' ? '不知火ゼロに勝つと解放（第二部）' : '国内Bライセンスで解放（第三部）');
// ライバルの出現に使う勝利数：関門で開いたエリアは、以前の解放勝利数まで足して数える（勝利数が少なくても峠・首都高に相手がいる）
// B6：関門で開いたエリア（榛名山・首都高と南横浜）は、全体の勝利数ではなく「そのエリアで倒した相手の数」で次の相手が出てくる
//   （以前は全体の勝利数を使ったので、勝ち進んでから開くと、一度に十数人〜41人全員が出ていた）
export const SHUTO_GROUP = ['c1', 'shinkan', 'yokohama'];
export function areaBeaten(st, areas) { return ALL_RIVALS.filter((r) => areas.includes(r.area) && (st.defeated?.[r.id] || 0) > 0).length; }
// 第5段階 #35：西池袋・東池袋も「そのエリアで倒した相手の数」（もう一方の街の撃破は半分）で次の相手が出てくる。
//   以前は全体の勝利数だったので、峠・首都高で勝ってから東へ行くと、一度に全員が出ていた。
//   以前のセーブ（st.winsB6：この決まりに変わったときの勝利数）は、そのとき開いていた相手をそのまま残す
export const TOWN_PAIR = { west: 'east', east: 'west' };
export function rivalWins(st, area) {
  const w = defeatedCount(st); // 撃破数（再戦では増えない）
  if (area === 'haruna' && harunaOpen(st)) return 10 + areaBeaten(st, ['haruna']);
  if (SHUTO_GROUP.includes(area) && shutoOpen(st)) return 12 + areaBeaten(st, SHUTO_GROUP);
  if (area === 'amagasaki') return kansaiOpen(st) ? 14 + areaBeaten(st, ['amagasaki']) : 0; // 尼崎：そのエリアで倒した相手の数で次が出てくる（minWins 14〜20）
  if (TOWN_PAIR[area]) return Math.max((st.winsB6 || 0), areaBeaten(st, [area]) + Math.floor(areaBeaten(st, [TOWN_PAIR[area]]) / 2));
  return w;
}
// 街のライバルの出現の段（第5段階 #35）：data の minWins と「そのエリアで minWins の小さい相手の人数」の小さい方。
// 東池袋の鳳ガイ（minWins 11）は東の相手が9人しかいないので、東だけでは開かなかった → 9人倒せば開く
const TOWN_STEP = new Map();
function townStep(r) {
  if (!TOWN_STEP.has(r.id)) TOWN_STEP.set(r.id, Math.min(r.minWins, ALL_RIVALS.filter((x) => x.area === r.area && x.minWins < r.minWins).length));
  return TOWN_STEP.get(r.id);
}
// 首都高・南横浜（第5段階 #35）：41人を minWins・腕前の順に並べ、最初の SHUTO_FIRST 人から、1人倒すごとに 1〜2人ずつ（1.5人）開く。
//   以前は「12 + 倒した数」と minWins を比べたので、1人目を倒すと出てくる相手が 5人 → 14人に跳ねていた
export const SHUTO_FIRST = 5, SHUTO_PER = 1.5;
let SHUTO_ORDER = null;
export function shutoOrder() {
  SHUTO_ORDER ||= ALL_RIVALS.filter((r) => SHUTO_GROUP.includes(r.area)).sort((a, b) => a.minWins - b.minWins || a.skill - b.skill || a.reward - b.reward).map((r) => r.id);
  return SHUTO_ORDER;
}
export const shutoOpenCount = (st) => SHUTO_FIRST + Math.round(SHUTO_PER * areaBeaten(st, SHUTO_GROUP));
// そのライバルが出てくるか（ゼロは手がかりで出るので town.js が別に見る）。一度倒した相手はいつでも出る
export function rivalOpen(st, r) {
  if ((st.defeated?.[r.id] || 0) > 0) return true;
  if (SHUTO_GROUP.includes(r.area)) return shutoOpen(st) && shutoOrder().indexOf(r.id) < shutoOpenCount(st);
  if (TOWN_PAIR[r.area]) return r.minWins <= (st.winsB6 || 0) || townStep(r) <= rivalWins(st, r.area);
  return r.minWins <= rivalWins(st, r.area);
}

// 噂の相手が出てくるまでの勝ち数（第5段階 #3 の続き：目標の案内）。開いていれば 0、数えられなければ null
//   街（西・東）：そのエリアで1勝ごとに +1、相方のエリアでは2勝で +1（rivalWins）。首都高：1人倒すごとに 1.5人ずつ開く
export function rivalNeed(st, r) {
  if (rivalOpen(st, r)) return 0;
  if (TOWN_PAIR[r.area]) return Math.max(1, townStep(r) - rivalWins(st, r.area));
  if (SHUTO_GROUP.includes(r.area)) return shutoOpen(st) ? Math.max(1, Math.ceil((shutoOrder().indexOf(r.id) + 1 - shutoOpenCount(st)) / SHUTO_PER)) : null;
  if (r.area === 'amagasaki' && !kansaiOpen(st)) return null;
  return Math.max(1, r.minWins - rivalWins(st, r.area));
}
// まだ手がかりを聞いていない噂の相手（ゼロに勝つまで）：{ r, open, need }。開いている相手が先、次に近い順
export function rumorRivals(st) {
  if (zeroDefeated(st)) return [];
  return CLUES.filter((c) => c.rival && !prog(st).clues[c.id]).map((c) => ALL_RIVALS.find((x) => x.id === c.rival)).filter(Boolean)
    .map((r) => ({ r, open: rivalOpen(st, r), need: rivalNeed(st, r) }))
    .sort((a, b) => (b.open - a.open) || ((a.need ?? 99) - (b.need ?? 99)));
}

// 第三部：ライセンス試験（国内B・A）のあと、ノアのひとこと（ノア加入まで）。試験の回数も数える。戻り値：表示する一文 or null
export function noaRemark(st, pass) {
  if (storyPart(st) !== 3 || eqDone(st, 'S303') || !eqDone(st, 'EQ010')) return null;
  const P = prog(st);
  P.noaVisits = (P.noaVisits || 0) + 1;
  if (!eqDone(st, 'S301')) return `${NOA_REMARKS.first}（本編 S301 が始められます）`;
  const L = pass ? NOA_REMARKS.pass : NOA_REMARKS.fail;
  return L[P.noaVisits % L.length];
}
