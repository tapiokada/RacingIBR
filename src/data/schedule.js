// 第五部からのスケジュール：12月第1週 → 翌年5月第4週のニュル24時間（24週）。1週ごとに行動を1つ選ぶ
//
//   ドイツ行きは3回（日程は固定）
//     1回目 12月第3週           ：現地パートナー（アイフェル・レーシングサービス）の下見と、北コースの試走
//     2回目 2月第2週〜第4週      ：走行適性試験・DMSB Permit
//     3回目 3月第3週〜5月第4週   ：NLS 第1戦（3月第3週＝2027年3月20日・土）・第2戦（4月第2週）→ 現地に残って 24時間（5月第4週）
//   12月第2週：鈴鹿の1時間耐久（国内の最後の大きな試金石。何位でも先へ進む。クラス優勝なら特別な話と優勝ボーナス）
//   参戦資金の使い道（86。合計 約3,000万円。使うごとに減る。FIN）
//     12月の初め：ベースのレース車両 500万円（1年目だけ）／月末のカルマのチューン 1回 100万円（data/tune86.js）
//     毎月の初め：予備パーツ・レース参戦費などの諸経費（国内の12〜2月 100万円・ドイツの3〜5月 200万円）
//     3回目のドイツ行きの出発（3月第3週）：ルーカスとの契約・渡航・滞在費 1,000万円
//     払えないとき：未払いになり、払い終わるまで週の行動は資金集め（公式レース・スポンサー営業・クラウドファンディング）だけ
//   2クラス出場（GR86 = SP3 ＋ ノアのランエボ = SP3T）：2月第4週の終わりに決める（86 の分とは別に計上）
//     86 の残りの費用（未払い・ルーカス・3〜5月の諸経費）を除いて 2,000万円あれば、NLS 第2戦から2台（エボの契約・渡航 1,000万円を払う）
//     1,000万円以上なら、NLS 第2戦は見送って 24時間だけ（同じく 1,000万円。準備が足りず上位は難しい）。足りなければエボは出ない
//     エボの製作（EVO_WEEKS 週）は NLS 第2戦（24時間だけなら 24時間）までに終わっていること。間に合わなければ取り下げ
//   失敗（試験・レースの週に資格が取れなかった）→ 翌年に持ち越し：参戦資金を FUND_GOAL まで集め直すと、また12月第1週から
//   エボのレース結果は自動計算（エボの製作・熟成とノアの練習の量）。86 はプレイヤーが走る（ライセンスの NLS・24H の試験）
//   ノアの参戦（鈴鹿の週を終えたとき。話は data/season_scenes.js の S503）：ノアが第二次クラウドファンディング「もう一台のニュル挑戦」
//     （目標 2,000万円＝エボのエントリー・遠征費＋製作費）を始める。2月第2週の出発の前に締める（目標達成なら +10%）
//   ノアの行動（NOA_ACTIONS）：参戦の話のあと、毎週カケルの行動とは別にノアの行動を1つ選ぶ（選ばなければノアが自分で決める）。
//     レース出場（エボ・自動計算）／スポンサー探し／クラウドファンディングの活動／エボのチューニング（製作・熟成）／練習。
//     クラウドファンディングは、ノアが活動した週に多く集まる（カケルの「広報」の週は上乗せ）。エボの製作（カケルの行動）も、この話のあとから
import { diffOf } from './difficulty.js';
import { teamState, FUND_GOAL, SPONSOR_BY_ID, refreshOffers, startCF, finishCF, CF_ROUNDS, useContract } from './team.js';
import { licState, hasLicense, testPassed, SKILLS } from './licenses.js';

export const SEASON_WEEKS = 24;
export const MONTHS = ['12月', '1月', '2月', '3月', '4月', '5月'];
export const weekLabel = (w) => `${MONTHS[Math.floor(w / 4)]}第${(w % 4) + 1}週`;
// 年（1年目のシーズン＝2026年12月〜2027年5月。持ち越すと1年ずつ後ろへ）
export const SEASON_YEAR0 = 2026;
export const weekYear = (year, w) => SEASON_YEAR0 + (year - 1) + (w >= 4 ? 1 : 0);
export const TRIPS = [
  { n: 1, from: 2, to: 2, name: '1回目のドイツ行き', what: '現地パートナーの下見・北コースの試走' },
  { n: 2, from: 9, to: 11, name: '2回目のドイツ行き', what: 'ニュル走行適性試験・DMSB Permit' },
  { n: 3, from: 14, to: 23, name: '3回目のドイツ行き', what: 'NLS 第1戦・第2戦、ニュル24時間' },
];
export const tripAt = (w) => TRIPS.find((t) => w >= t.from && w <= t.to) || null;
export const PAY_WEEK = 9; // ノアの第二次クラウドファンディングを締める（2回目のドイツ行きの出発）
export const NLS1_WEEK = 14, NLS2_WEEK = 17, H24_WEEK = 23;
// 資格の期日（この週の終わりまで。取れなければシーズン終了＝翌年に持ち越し）
//   国際C-C：2回目のドイツ行きの出発（2月第2週）の前＝2月第1週の終わり。DMSB Permit：2月末（2月第4週の終わり。取れなければ NLS に出られない）
export const IC_WEEK = 8, DPN_WEEK = 11;
// 参戦資金の使い道（86）
export const FIN = { car: 5000000, miscJp: 1000000, miscDe: 2000000, lucas: 10000000, lucasWeek: 14 };
export const EVO_DECIDE_WEEK = 11; // この週の終わりに、エボの参戦を決める（2月第4週）
export const EVO_FULL = 20000000, EVO_24H = 10000000, EVO_TRIP = 10000000; // 2台（NLS 第2戦から）・24時間だけ に要る余裕、払うのはエボの契約・渡航
const miscOf = (w) => (w >= 12 ? FIN.miscDe : FIN.miscJp); // 月の初めの諸経費（3月からはドイツ）
export const EVO_WEEKS = 5, EVO_COST = 1000000; // エボの製作：5週（1週ごとに 100万円）
export const EVO_TUNE_MAX = 5, EVO_TUNE_COST = 500000; // 製作の後の熟成＝速さ（5週まで。4週目からは伸びが半分、限界に近づくぶん壊れやすく。A7）
export const EVO_REL_MAX = 3, EVO_REL_COST = 300000; // 耐久テスト＝信頼性（ノアの行動。3週まで。リタイア率が下がる）
export const NOA_MAX = 8; // ノアの練習（6からは伸びが半分。A7）
export const NOA_SOFT = 5, TUNE_SOFT = 3;
export const SPARE_COST = 3000000, TESTDAY_COST = 2000000; // 余った資金の使い道（A7）：エボの予備エンジン（1回）・テスト走行日（コース貸切）
// 所持金の使い道（第5段階 #38）：テスト走行日・予備エンジンは、所持金が足りれば所持金から払う（参戦資金を減らさない）。足りなければ参戦資金から
export const payFromMoney = (st, cost) => (st.money || 0) >= cost;
// 払う（所持金か参戦資金か）。戻り値：知らせの行の「（所持金から）」など
function payExtra(st, T, cost, out) {
  if (payFromMoney(st, cost)) { st.money -= cost; out.money = -cost; return '（所持金から）'; }
  T.fund -= cost; out.fund = -cost; return '（参戦資金から）';
}
export const SALES_K = 0.6; // スポンサー営業の支援金（1戦ぶんの 60%。契約の残りも1戦減る。A7）
// 練習・熟成の点（上限の手前から伸びが半分）
export const noaPts = (n) => 0.9 * Math.min(n, NOA_SOFT) + 0.45 * Math.max(0, n - NOA_SOFT);
export const tunePts = (t) => 0.8 * Math.min(t, TUNE_SOFT) + 0.4 * Math.max(0, Math.min(t, EVO_TUNE_MAX) - TUNE_SOFT);
export const PARTNER = 'アイフェル・レーシングサービス'; // 架空の現地パートナー（ニュルブルクのガレージ）
export const EVO_NAME = 'ノアのランエボ（SP3T）';
// ノアの第二次クラウドファンディング。first：最初の支援者（ダイチ）
export const NOA_CF = { target: 20000000, title: '第二次クラウドファンディング「もう一台のニュル挑戦」', first: 100000 };
// ノアが「スポンサーを探す」で見つけてくるスポンサー（架空）。de：ドイツにいる週だけ。上から順に決まる
export const NOA_SPONSORS = [
  { name: 'ローズベリー化粧品', biz: '化粧品', amount: 3000000, note: 'エボのリアウイングにロゴ' },
  { name: '三ツ森オートパーツ', biz: '四駆用パーツの専門店', amount: 2000000, note: '駆動系の部品を現物でも' },
  { name: 'サンライズ池袋不動産', biz: '不動産', amount: 1500000, note: 'ドアにロゴ' },
  { name: 'アイフェル・ブラウエライ', biz: 'ニュルブルクの地ビール醸造所', amount: 1200000, note: 'ボンネットにロゴ', de: true },
  { name: 'ベッカライ・ヴァイス', biz: 'アーデナウのパン屋', amount: 600000, note: 'ピットに毎朝パンの差し入れ', de: true },
];
// ノアの行動（ノアの参戦の話のあと、毎週1つ。固定の週は下見の週だけ）。選ばなければノアが自分で決める（noaDefault）
export const NOA_ACTIONS = [
  { id: 'noa_race', where: ['jp'], name: 'レースに出る（エボ）', sub: '国内のサーキットレースにエボで1戦（結果は自動）。賞金・人気、練習 +0.5' },
  { id: 'noa_sponsor', where: ['jp', 'de'], name: 'スポンサーを探す', sub: '会社を回って、エボのスポンサーを探す（決まれば支援金。続けて回るほど決まりやすい。ドイツでは現地の会社）' },
  { id: 'noa_cf', where: ['jp', 'de'], name: 'クラウドファンディングの活動', sub: '動画・配信・イベントで支援を集める（第二次クラウドファンディングが多く集まる。ドイツからの現地レポートは反響が大きい）' },
  { id: 'noa_tune', where: ['jp', 'de'], name: 'エボのチューニング', sub: `カルマと一緒にエボを仕上げる（製作・熟成＝速さが1週ぶん進む。費用は同じ：製作 ${EVO_COST / 10000}万円・熟成 ${EVO_TUNE_COST / 10000}万円）` },
  { id: 'noa_shake', where: ['jp', 'de'], name: 'エボの耐久テスト', sub: `製作を終えたエボで長い距離を走り、壊れる所を先に潰す（信頼性 +1、${EVO_REL_MAX}まで。1週 ${EVO_REL_COST / 10000}万円）。24時間のリタイア率が下がる` },
  { id: 'noa_engineer', where: ['jp'], name: 'エンジニアを探す', sub: 'ダイチのつてで、整備工場をやっている知り合いに会いに行く（見つかれば、エボの製作・熟成の費用 −20%、エボのレース結果が上がる。続けて探すほど見つかりやすい）' },
  { id: 'noa_practice', where: ['jp', 'de'], name: '練習', sub: `エボでサーキットを走り込む（練習 +1、${NOA_MAX}まで。${NOA_SOFT + 1}からは伸びが半分。ドイツでは北コース）。エボのレース結果に効く` },
];
export const NOA_ACTION_BY_ID = Object.fromEntries(NOA_ACTIONS.map((a) => [a.id, a]));
const NOA_RACES = ['筑波', '富士', '鈴鹿', 'もてぎ', '袖ヶ浦', '菅生'];
export const NOA_PRIZE = [800000, 500000, 300000];
export const noaPrize = (pos) => (pos ? NOA_PRIZE[pos - 1] || 100000 : 0);
// 観戦するときのコース（data/map.js の STORY_RACE_LAYOUTS）
export const NOA_RACE_LAYOUT = { 筑波: 'tsukuba_2000', 富士: 'fuji_gp', 鈴鹿: 'suzuka_gp', もてぎ: 'motegi_gp', 袖ヶ浦: 'sodegaura_gp', 菅生: 'sugo_gp' };

// 固定の週（行動は選べない）
export const SUZUKA_WEEK = 1;
export const SUZUKA_RACE = { layout: 'suzuka_gp', min: 60 };
export const SUZUKA_BONUS = 2000000; // クラス優勝のボーナス（スポンサーから・参戦資金へ）
export const FIXED = {
  [SUZUKA_WEEK]: { id: 'suzuka', name: '鈴鹿 1時間耐久', sub: '国内の最後の大きな試金石。鈴鹿の1時間耐久（レーシング仕様の 86・ゼロと交代できる）。何位でも先へ進む。クラス優勝を狙う', race: SUZUKA_RACE },
  2: { id: 'scout', name: '下見と試走', sub: `${PARTNER}のガレージを下見して、北コースを試走する（ポーズメニューの「スケジュール」から週を終えて帰国）` },
  [NLS1_WEEK]: { id: 'nls1', name: 'NLS 第1戦', date: '3月20日（土）', sub: 'ライセンスセンターの NLS-01（決勝）。この週のうちに完走しないと、24時間の資格が取れない', tests: ['NLS-01'] },
  [NLS2_WEEK]: { id: 'nls2', name: 'NLS 第2戦', sub: 'ライセンスセンターの NLS-02（決勝・クラス上位50%）。エボもこのレースに出る', tests: ['NLS-02'] },
  [H24_WEEK]: { id: 'h24', name: 'ニュル24時間', sub: 'ライセンスセンターの 24H-01（予選）・24H-02（決勝）', tests: ['24H-01', '24H-02'] },
};
// 選べる行動。where：jp（日本）/ de（ドイツ）。drive：実際に走る（週を終えるのは自分で。race は1戦で終わる）
export const ACTIONS = [
  { id: 'race', where: ['jp'], drive: true, name: '公式レースに出る', sub: 'サーキットレース・耐久レースに1戦（レース仕様の 86）。スポンサーの支援金・クラウドファンディングの支援者・賞金。レースが終わると週が終わる（チームのドライバー：バトル +1・安定性 +1）' },
  { id: 'license', where: ['jp'], drive: true, name: 'ライセンス試験（国内）', sub: '国際C-C・耐久レース模擬訓練（国内）の試験を受ける。1つの試験に挑戦できるのは週に6回まで（難易度スタンダード。リアルは3回、ビギナーは何度でも。筆記は限りなし）。ポーズメニューの「スケジュール」で週を終える（チームのドライバー：安定性 +1・管理能力 +1）', stages: ['B', 'A', 'IC', 'E'] },
  { id: 'license_de', where: ['de'], drive: true, name: 'ライセンス試験（ニュル）', sub: 'ニュル走行適性試験・DMSB Permit の試験を受ける。1つの試験に挑戦できるのは週に6回まで（難易度スタンダード。リアルは3回、ビギナーは何度でも。筆記は限りなし）（チームのドライバー：安定性 +1・管理能力 +1）', stages: ['N', 'DPN'] },
  { id: 'practice', where: ['de'], drive: true, name: '北コースで練習走行', sub: 'ツーリステンファーテンで北コースを流す（ドイツ人ドライバーと SP バトル）。ノアも一緒に走る（ノアの練習 +0.5）（チームのドライバー：スピード +2）' },
  { id: 'sales', where: ['jp'], name: 'スポンサー営業', sub: `契約中のスポンサーを回ってイベント出演（1社ごとに1戦ぶんの支援金の ${SALES_K * 100}%。契約の残りも1戦ぶん減る）。新しいオファーが来ることも` },
  { id: 'cf', where: ['jp', 'de'], name: 'クラウドファンディングの広報', sub: '動画・SNS・イベントで支援を募る（ドイツからの現地レポートは反響が大きい）。4週ぶん広報すると、その弾を締めて参戦資金へ（3弾とも終えた後は、グッズ・ファンイベントの収入）' },
  { id: 'evo', where: ['jp', 'de'], name: 'エボの製作（カルマ）', sub: `ノアのランエボを SP3T 仕様に（${EVO_WEEKS}週・1週 ${EVO_COST / 10000}万円）。終わった後は熟成＝速さ（${EVO_TUNE_MAX}週まで・1週 ${EVO_TUNE_COST / 10000}万円。${TUNE_SOFT + 1}週目からは伸びが半分で、少し壊れやすくなる）` },
  { id: 'testday', where: ['jp', 'de'], name: 'テスト走行日（コース貸切）', sub: `${TESTDAY_COST / 10000}万円でコースを1日借りて、86 とエボで走り込む（ノアの練習 +1。チームのドライバー：スピード +1・安定性 +1）。所持金が足りれば所持金から` },
  { id: 'spare', where: ['jp', 'de'], name: 'エボの予備エンジンを用意', sub: `${SPARE_COST / 10000}万円。24時間で壊れても積み替えられる（リタイア率 −4%。1回だけ）。所持金が足りれば所持金から` },
];
export const ACTION_BY_ID = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));

// ---------------- 記録 ----------------
// st.sched = { year, week, state: 'season'|'funding'|'done', twoClass: null|true|false, paid, evo: {build, tune}, noa, cur: {action, done}, log: [], results: {} }
export function schedState(st) { return st.sched || null; }
export const seasonOn = (st) => st.sched?.state === 'season';
export const whereAt = (w) => (tripAt(w) ? 'de' : 'jp');
export const whereNow = (st) => (seasonOn(st) ? whereAt(st.sched.week) : 'jp');
// 第五部に入ったら始める（すでにニュル24時間を終えたセーブは始めない）
export function startSchedule(st) {
  if (st.sched || hasLicense(st, '24H')) return false;
  st.sched = { year: 1, week: 0, state: 'season', twoClass: null, paid: false, evo: { build: 0, tune: 0 }, noa: 0, cur: null, log: [], results: {} };
  st.sched.startPay = weekPayments(st); // 12月の初め：ベースのレース車両・諸経費
  return true;
}
export const fixedAt = (w) => FIXED[w] || null;
export const weeksLeft = (st) => H24_WEEK - st.sched.week;
// ---------------- 参戦資金の支払い ----------------
export const debtOf = (S) => (S.debt || []).reduce((a, d) => a + d.amount, 0);
// 払う（足りなければ未払いに積む）。戻り値：知らせの行
export function payFund(st, name, amount) {
  const S = st.sched, T = teamState(st);
  if (!debtOf(S) && T.fund >= amount) { T.fund -= amount; return `${name}：−¥${amount.toLocaleString()}`; }
  (S.debt ||= []).push({ name, amount });
  return `⚠ 参戦資金が足りない：${name} ¥${amount.toLocaleString()} が未払い。払い終わるまで、週の行動は資金集めだけ`;
}
// 未払いを払えるだけ払う（古い順）
export function payDebt(st) {
  const S = st.sched, T = teamState(st), out = [];
  while (S.debt?.length && T.fund >= S.debt[0].amount) { const d = S.debt.shift(); T.fund -= d.amount; out.push(`未払いの${d.name}を払った（−¥${d.amount.toLocaleString()}）`); }
  if (S.debt && !S.debt.length) delete S.debt;
  return out;
}
// その週の初めの支払い（12月の車両・毎月の諸経費・3月のルーカス）
export function weekPayments(st) {
  const S = st.sched, w = S.week, out = [];
  if (S.paid) { S.paid = false; S.carPaid = S.lucasPaid = true; S.miscPaid = Object.fromEntries([0, 4, 8, 12, 16, 20].map((x) => [x, true])); } // 前のセーブ：2月にエントリー費をまとめて払った（そこに全部入っている）
  if (w === 0 && !S.carPaid) { S.carPaid = true; out.push(payFund(st, 'ベースのレース車両（86）', FIN.car)); }
  if (w % 4 === 0 && !(S.miscPaid ||= {})[w]) { S.miscPaid[w] = true; out.push(payFund(st, `${MONTHS[w / 4]}の諸経費（予備パーツ・レース参戦費など${w >= 12 ? '・ドイツ' : ''}）`, miscOf(w))); }
  if (w === FIN.lucasWeek && !S.lucasPaid) { S.lucasPaid = true; out.push(payFund(st, 'ルーカスとの契約・渡航・滞在費', FIN.lucas)); }
  return out;
}
// 86 のこれから払う分（未払い・ルーカス・これからの月の諸経費。チューンは選んだときなので入れない）。from：この週から（この週の初めの分を含む）
export function cost86Left(S, from = S.week + 1) {
  let c = debtOf(S);
  if (!S.lucasPaid && from <= FIN.lucasWeek) c += FIN.lucas;
  for (let w = from; w <= H24_WEEK; w++) if (w % 4 === 0 && !(S.miscPaid || {})[w]) c += miscOf(w);
  return c;
}
// 2クラス出場の判定に要る参戦資金（2月第4週の終わり）：86 の残り＋エボ。mode：'full' | '24h'
// A6：2台でも24時間だけでも、エボの契約・渡航と残りの製作費（期限までに製作が間に合うかは evoOptions）
export const twoClassNeed = (S = null) => (S ? cost86Left(S, EVO_DECIDE_WEEK + 1) + Math.max(0, EVO_WEEKS - S.evo.build) * evoCost(S, EVO_COST) : FIN.lucas + 3 * FIN.miscDe + EVO_WEEKS * EVO_COST) + EVO_TRIP;
// エボの製作・熟成に使える週（from〜to の週で、カケル・ノアそれぞれが行動できる数。固定の週はどちらも動けない）
export function evoSlots(S, from, to) {
  let n = 0;
  for (let w = from; w <= to; w++) { if (!FIXED[w]) n++; if (noaActs(S, w)) n++; }
  return n;
}
// エボの参戦の選択肢（2月第4週の終わり。A6）。判定は「契約・渡航費＋残りの製作費」と、期限までに製作が間に合うか
export function evoOptions(st) {
  const S = st.sched, T = teamState(st), left86 = cost86Left(S, EVO_DECIDE_WEEK + 1), spare = T.fund - left86;
  const weeksLeft = Math.max(0, EVO_WEEKS - S.evo.build), buildCost = weeksLeft * evoCost(S, EVO_COST), need = EVO_TRIP + buildCost;
  const slotsN2 = evoSlots(S, EVO_DECIDE_WEEK + 1, NLS2_WEEK - 1), slots24 = evoSlots(S, EVO_DECIDE_WEEK + 1, H24_WEEK - 2);
  const mk = (id, name, slots, deadline) => {
    let why = '';
    if (spare < need) why = `資金の余裕 ${Math.round(Math.max(0, spare) / 10000)}万円（契約・渡航 ${EVO_TRIP / 10000}万円＋残りの製作 ${buildCost / 10000}万円 = ${need / 10000}万円が要る）`;
    else if (weeksLeft > slots) why = `製作があと ${weeksLeft} 週ぶん。${deadline}までに動ける週はカケルとノアで ${slots} 週`;
    return { id, name, ok: !why, why, need, weeksLeft, slots };
  };
  return [
    mk('full', 'NLS 第2戦から2台で出る', slotsN2, `NLS 第2戦（${weekLabel(NLS2_WEEK)}）`),
    mk('24h', '24時間だけ出る', slots24, `24時間（${weekLabel(H24_WEEK)}）`),
    { id: 'none', name: 'エボは出ない', ok: true, why: '', need: 0 },
  ];
}
// エボの参戦を決める（2月第4週の終わり）。pick：プレイヤーの選択（'full'|'24h'|'none'。なければ選べるうちで先のもの＝前のセーブ・シミュレーション）
function decideEvo(st, pick = null) {
  const S = st.sched, T = teamState(st), opts = evoOptions(st);
  const O = (pick && opts.find((o) => o.id === pick && o.ok)) || opts.find((o) => o.ok);
  delete S.evoPick;
  if (O.id === 'full') { S.twoClass = true; T.fund -= EVO_TRIP; return `エボの参戦が決まった：NLS 第2戦から 86（SP3）とエボ（SP3T）の2台（エボの契約・渡航 −¥${EVO_TRIP.toLocaleString()}）`; }
  if (O.id === '24h') { S.twoClass = true; S.evoOnly24 = true; T.fund -= EVO_TRIP; return `エボは NLS 第2戦を見送り、24時間だけに出る（準備の期間が短く、上位は難しい。エボの契約・渡航 −¥${EVO_TRIP.toLocaleString()}）`; }
  S.twoClass = false;
  return pick === 'none' ? 'エボの参戦は見送った（86 の1クラスに集中する）' : `⚠ エボの参戦は諦めた（${opts[1].why}）`;
}
// エボの製作が遅れているときの警告（出場が決まっていて、期限までに動ける週がぎりぎり・足りない）
export function evoDelayWarn(st) {
  const S = st.sched;
  if (!S.twoClass || S.evo.build >= EVO_WEEKS) return null;
  const to = S.evoOnly24 ? H24_WEEK - 2 : NLS2_WEEK - 1, left = EVO_WEEKS - S.evo.build, slots = evoSlots(S, S.week, to);
  if (left < slots - 1) return null;
  return `エボの製作があと ${left} 週。${S.evoOnly24 ? '24時間' : 'NLS 第2戦'}までに動ける週は（今週を入れて）カケルとノアで ${slots} 週${left > slots ? '：もう間に合わない' : '：毎週どちらかが製作を'}`;
}
// ノアの参戦の話が出たか（第二次クラウドファンディングを始めた。この仕組みの前のセーブは鈴鹿の週を過ぎていれば出たことにする）
// エボの製作・熟成を1週ぶん進められないなら理由（カケルの「エボの製作」・ノアの「エボのチューニング」）
// エボのエンジニア（S504 のあと、ノアの行動「エンジニアを探す」で見つける）。見つかると製作・熟成の費用 −20%、エボのレースが強くなる
// 久我テツオ（架空）：板橋の整備工場「久我オートサービス」の二代目。ダイチの先輩の知り合いで、ランエボを何台も組んできた
export const NOA_ENG = { name: '久我テツオ', shop: '久我オートサービス', who: '板橋の整備工場「久我オートサービス」の久我テツオ', short: '久我', cut: 0.2, score: 0.6, dnf: 0.03 };
export const hasEngineer = (S) => !!S.noaEng?.found;
const evoCost = (S, base) => Math.round(base * (hasEngineer(S) ? 1 - NOA_ENG.cut : 1));
export function evoWhy(st) {
  const S = st.sched, T = teamState(st);
  const building = S.evo.build < EVO_WEEKS, cost = evoCost(S, building ? EVO_COST : EVO_TUNE_COST);
  const reserve = cost86Left(S); // 86 のこれから払う分は残す
  if (S.twoClass === false) return '2台目のエントリーはできない（資金が足りなかった・取り下げた）';
  if (debtOf(S)) return '未払いがある（払い終わるまで資金集めだけ）';
  if (!building && S.evo.tune >= EVO_TUNE_MAX) return 'エボは仕上がっている（熟成も終わった）';
  if (T.fund - reserve < cost) return `参戦資金が足りない（${cost / 10000}万円。86 のこれからの費用 ${Math.round(reserve / 10000)}万円は残しておく）`;
  return null;
}
export function evoStep(st, who = '') {
  const S = st.sched, T = teamState(st);
  if (S.evo.build < EVO_WEEKS) {
    const c = evoCost(S, EVO_COST);
    S.evo.build++; T.fund -= c;
    return { cost: c, line: `エボの製作${who} ${S.evo.build}/${EVO_WEEKS}（¥${c.toLocaleString()}）${S.evo.build >= EVO_WEEKS ? '　— SP3T 仕様が完成！' : ''}` };
  }
  const c = evoCost(S, EVO_TUNE_COST);
  S.evo.tune++; T.fund -= c;
  return { cost: c, line: `エボの熟成${who} ${S.evo.tune}/${EVO_TUNE_MAX}（¥${c.toLocaleString()}）：壊れにくく、速く` };
}
// 何回目のドイツ行きの週か（0：日本）
export const tripNo = (w) => TRIPS.find((t) => w >= t.from && w <= t.to)?.n || 0;
export const noaJoined = (S) => !!S.noaCF || S.year > 1 || S.week > SUZUKA_WEEK;
export function startNoaEng(S) { S.noaEng ||= { tries: 0, found: false }; }
// ノア自身の人気（TEAM OVERTAKE のクラウドファンディング宣伝部長・護国寺ランサーズのリーダー）。第二次クラウドファンディングの支援者とスポンサー探しに効く
export const NOA_POP0 = 30, NOA_POP_MAX = 100;
export const noaPop = (S) => S.noaPop ?? NOA_POP0;
const addNoaPop = (S, n) => { S.noaPop = Math.min(NOA_POP_MAX, noaPop(S) + n); };
// 鬼気迫るノア（S505 のあと）：クラウドファンディングの活動 ×1.2、スポンサー探し +10%、エボのレース +0.4
export const NOA_DRIVE = { week: 7, cf: 1.2, sponsor: 0.1, race: 0.4 };
export const noaDriveDue = (S) => !!(S.noaCF?.seen && !S.noaCF.closed && !S.noaDrive && S.week >= NOA_DRIVE.week);
// 2年目からはノアの第三次クラウドファンディング（A9。目標は少なめ。S503 は1年目だけ）
export const NOA_CF3 = { target: 15000000, title: '第三次クラウドファンディング「もう一度、ニュルへ」', first: 300000 };
export const cfInfo = (S) => ((S.noaCF?.year || 1) > 1 ? NOA_CF3 : NOA_CF);
export function startNoaCF(S) { const y = S.year || 1, I = y > 1 ? NOA_CF3 : NOA_CF; S.noaCF = { raised: I.first, backers: 1, weeks: 0, seen: y > 1, closed: false, found: [], year: y }; }
// その週のノアの活動（週を終えたとき）。helped：カケルたちもクラウドファンディングの広報をした週
export function noaCFWeek(st, w, rand = Math.random, helped = false, noaCF = false) {
  const S = st.sched, T = teamState(st), C = S.noaCF, out = [];
  const k = (noaCF ? 1.5 * (whereAt(w) === 'de' ? 1.3 : 1) * (S.noaDrive ? NOA_DRIVE.cf : 1) : 0.6) + (helped ? 0.6 : 0); // ノアが活動した週は多く、ほかの週はページを見た人だけ。カケルたちの広報 +0.6
  const nb = Math.floor((90 + T.popularity / 3 + noaPop(S) / 2) * (0.8 + rand() * 0.4) * k); // ノア自身の人気 /2
  const add = pledges(nb, rand);
  C.backers += nb; C.raised += add; C.weeks++; T.fund += add;
  out.push(`ノアの${cfInfo(S).title}：+${nb}人 ¥${add.toLocaleString()}${helped ? '（カケルたちも広報を手伝った）' : ''}　累計 ${C.backers}人 ¥${C.raised.toLocaleString()} / ¥${cfInfo(S).target.toLocaleString()}`);
  return out;
}
const S0 = (st) => st.sched;
// その週にノアが行動するか（参戦の話のあと。固定の週は下見の週だけ）
export const noaActs = (S, w = S.week) => noaJoined(S) && w > SUZUKA_WEEK && (!FIXED[w] || FIXED[w].id === 'scout');
// ノアの行動の一覧（{a, ok, why}）
export function noaWeekActions(st) {
  const S = st.sched, where = whereAt(S.week);
  return NOA_ACTIONS.map((a) => {
    let why = '';
    if (!a.where.includes(where)) why = a.id === 'noa_race' ? 'ドイツにいる週は、国内のレースに出られない' : 'ドイツにいる週は、日本の整備工場を回れない';
    else if (a.id === 'noa_engineer') why = !S.noaEng ? 'まだエンジニアの当てがない' : S.noaEng.found ? 'エンジニアは見つかった' : '';
    else if (a.id === 'noa_tune') why = evoWhy(st) || '';
    else if (a.id === 'noa_practice' && S.noa >= NOA_MAX) why = 'ノアの練習は十分';
    else if (a.id === 'noa_shake') why = S.evo.build < EVO_WEEKS ? 'エボの製作が終わってから' : (S.evo.rel || 0) >= EVO_REL_MAX ? '耐久テストは終わった' : debtOf(S) ? '未払いがある' : teamState(st).fund - cost86Left(S) < evoCost(S, EVO_REL_COST) ? `参戦資金が足りない（${EVO_REL_COST / 10000}万円）` : '';
    else if (a.id === 'noa_sponsor' && !NOA_SPONSORS.some((x) => !(S.noaSp || []).includes(x.name) && !!x.de === (where === 'de'))) why = where === 'de' ? 'ドイツで当たれる会社は回りきった' : '国内で当たれる会社は回りきった';
    return { a, ok: !why, why };
  });
}
// 選ばなかった週にノアが自分で選ぶ行動
export function noaDefault(st) {
  const S = st.sched, ok = new Set(noaWeekActions(st).filter((x) => x.ok).map((x) => x.a.id));
  // エボの出場が決まっていて製作が終わっていないときは、まず製作（A6）
  for (const id of [S.twoClass && (S.evo.build < EVO_WEEKS || S.evo.tune < TUNE_SOFT) ? 'noa_tune' : null, S.noaCF && !S.noaCF.closed ? 'noa_cf' : null, 'noa_engineer', 'noa_practice', S.twoClass ? 'noa_shake' : null, S.twoClass ? 'noa_tune' : null, 'noa_sponsor', 'noa_cf']) if (id && ok.has(id)) return id;
  return 'noa_cf';
}
export function setNoaAction(st, id) { const S = st.sched; if (noaWeekActions(st).find((x) => x.a.id === id)?.ok) { S.noaAct = id; return true; } return false; }
// エボで出る国内レース（自動）：エボの仕上がりとノアの練習から。12台中の順位（null はリタイア）
export function noaRace(S, rand = Math.random) {
  if (rand() < 0.08) return { pos: null, classN: 12 };
  const score = 2.5 + Math.min(S.evo.build, EVO_WEEKS) / EVO_WEEKS * 2 + tunePts(S.evo.tune) + noaPts(S.noa) + (hasEngineer(S) ? NOA_ENG.score : 0) + (S.noaDrive ? NOA_DRIVE.race : 0);
  return { pos: Math.max(1, Math.min(12, Math.round(12 - score * 1.05 + (rand() - 0.5) * 3))), classN: 12 };
}
// 今週ノアが実際にする行動（選んだものが選べなくなっていれば、ノアが自分で決める）
export function noaActOf(st) { const S = st.sched, id = S.noaAct; return id && noaWeekActions(st).find((x) => x.a.id === id)?.ok ? id : noaDefault(st); }
// 今週のノアのレースのコース（観戦するときも、結果だけのときも同じ。一度決めたら変わらない）
export function noaRaceTrack(S, rand = Math.random) {
  if (S.noaTrack?.w !== S.week) S.noaTrack = { w: S.week, name: NOA_RACES[Math.floor(rand() * NOA_RACES.length)] };
  return S.noaTrack.name;
}
// 週を終えるとき、ノアのレースを観戦するか聞く（まだ観戦していない・選んでいない週）
export const noaWatchDue = (st) => { const S = st.sched; return noaActs(S) && noaActOf(st) === 'noa_race' && S.noaWatch?.w !== S.week; };
// 観戦するノア（AI）の腕前：練習・熟成・エンジニア・鬼気迫る
export function noaSkill(S) { return Math.min(0.97, 0.84 + noaPts(S.noa) / 0.9 * 0.014 + tunePts(S.evo.tune) / 0.8 * 0.01 + (hasEngineer(S) ? 0.01 : 0) + (S.noaDrive ? 0.01 : 0)); }
// 週を終えたときのノアの行動の結果（advanceWeek から）。戻り値：{ lines, say }（say：週の結果でノアが話すこと）
export function resolveNoa(st, w, rand = Math.random) {
  const S = st.sched, T = teamState(st), where = whereAt(w), lines = [];
  const id = noaActOf(st), auto = id !== S.noaAct;
  S.noaAct = null;
  const A = NOA_ACTION_BY_ID[id];
  lines.push(`ノア：${A.name}${auto ? '（ノアが自分で決めた）' : ''}`);
  let say = null;
  if (id === 'noa_race') {
    // 観戦した週は、実際に走った結果（S.noaWatch）。結果だけの週は計算
    const W = S.noaWatch?.w === w && S.noaWatch.ran ? S.noaWatch : null;
    const r = W ? { pos: W.pos, classN: W.classN } : noaRace(S, rand), track = W ? W.track : S.noaTrack?.w === w ? S.noaTrack.name : NOA_RACES[Math.floor(rand() * NOA_RACES.length)];
    const prize = noaPrize(r.pos);
    T.fund += prize; T.popularity += r.pos && r.pos <= 3 ? 4 : 2; addNoaPop(S, r.pos && r.pos <= 3 ? 5 : 3); S.noa = Math.min(NOA_MAX, S.noa + 0.5);
    (S.noaRaces ||= []).push({ w, pos: r.pos });
    lines.push(`${track}のサーキットレース（エボ${W ? '・観戦' : ''}）：${r.pos ? `${r.classN}台中 ${r.pos}位` : 'リタイア'}${prize ? `　賞金 ¥${prize.toLocaleString()}` : ''}　練習 ${S.noa}/${NOA_MAX}`);
    if (r.pos === 1) say = '勝ったわよ。……エボなら負けないって、言ったでしょ？';
    else if (!r.pos) say = '……止まっちゃった。原因はカルマと潰す。次は完走するから';
  } else if (id === 'noa_sponsor') {
    const got = S.noaSp ||= [];
    const SP = NOA_SPONSORS.find((x) => !got.includes(x.name) && !!x.de === (where === 'de'));
    const p = Math.min(0.95, 0.35 + (T.popularity + noaPop(S)) / 400 + 0.25 * (S.noaTries || 0) + (S.noaDrive ? NOA_DRIVE.sponsor : 0));
    if (SP && rand() < p) {
      got.push(SP.name); S.noaTries = 0; T.fund += SP.amount; addNoaPop(S, 2);
      if (S.noaCF && !S.noaCF.closed) S.noaCF.raised += SP.amount;
      lines.push(`★ スポンサーが決まった：${SP.name}（${SP.biz}）¥${SP.amount.toLocaleString()}（${SP.note}）`);
      say = 'スポンサー、決まったわよ！ ……頭下げるの、思ってたより悪くないわね';
    } else {
      S.noaTries = (S.noaTries || 0) + 1; T.popularity += 1; addNoaPop(S, 1);
      lines.push(`${where === 'de' ? '現地の会社' : '会社'}を回ったが、今週は決まらなかった（次は決まりやすい）`);
    }
  } else if (id === 'noa_cf') {
    if (!(S.noaCF && !S.noaCF.closed)) {
      // 締めたあと：チームのクラウドファンディング（キャンペーン中なら）か、ファンイベントのグッズの売り上げ
      if (T.cf) { const nb = Math.floor((30 + T.popularity / 6) * (where === 'de' ? 1.3 : 1)); const add = pledges(nb, rand); T.cf.backers += nb; T.cf.raised += add; lines.push(`チームのクラウドファンディングの支援 +${nb}人 ¥${add.toLocaleString()}`); }
      else { T.fund += 200000; lines.push('ファンイベントを開いた（グッズの売り上げ ¥200,000）'); }
    }
    T.popularity += 2; addNoaPop(S, 3);
  } else if (id === 'noa_engineer') {
    const E = S.noaEng, p = Math.min(1, 0.4 + 0.3 * E.tries);
    if (rand() < p) {
      E.found = true; E.week = w;
      lines.push(`★ エンジニアが見つかった：${NOA_ENG.who}（ダイチの知り合い）が、エボを見てくれる（製作・熟成の費用 −${NOA_ENG.cut * 100}%、エボのレース結果が上がる）`);
      say = `ダイチ、やるじゃない！ ${NOA_ENG.short}さん、エボのことなら私より詳しいかも。……これで、カルマ一人に背負わせなくて済むわ`;
    } else {
      E.tries++;
      lines.push(`ダイチと${NOA_ENG.shop}を訪ねた。今週は返事をもらえなかった（話は進んでいる。次は決まりやすい）`);
    }
  } else if (id === 'noa_tune') {
    lines.push(evoStep(st, hasEngineer(S) ? `（ノアとカルマ・${NOA_ENG.short}）` : '（ノアとカルマ）').line);
  } else if (id === 'noa_shake') {
    const c = evoCost(S, EVO_REL_COST); S.evo.rel = (S.evo.rel || 0) + 1; T.fund -= c;
    lines.push(`エボの耐久テスト ${S.evo.rel}/${EVO_REL_MAX}（¥${c.toLocaleString()}）：壊れやすい所を先に潰した`);
  } else if (id === 'noa_practice') {
    S.noa = Math.min(NOA_MAX, S.noa + 1);
    lines.push(`練習 ${S.noa}/${NOA_MAX}${where === 'de' ? '（北コース）' : S.evo.build >= EVO_WEEKS ? '（SP3T のエボで）' : '（自分のエボで）'}`);
  }
  return { lines, say, id };
}
// 締め（2月第2週の出発の前）。目標達成なら +10%
export function closeNoaCF(st) {
  const C = st.sched.noaCF, T = teamState(st);
  C.closed = true;
  const ok = C.raised >= cfInfo(st.sched).target, bonus = ok ? Math.round(C.raised * 0.1 / 1000) * 1000 : 0;
  T.fund += bonus;
  return `ノアの${cfInfo(st.sched).title} 終了：${C.backers}人・スポンサー${(S0(st).noaSp || []).length}社から ¥${C.raised.toLocaleString()}${ok ? `　目標達成！（追加の応援 +¥${bonus.toLocaleString()}）` : '（目標には届かず）'}`;
}

export const FUNDRAISE = ['race', 'sales', 'cf']; // 未払いがあるときに選べる行動
// その週に選べる行動（{a, ok, why}）
export function weekActions(st) {
  const S = st.sched, T = teamState(st), w = S.week, where = whereAt(w);
  return ACTIONS.filter((a) => a.where.includes(where)).map((a) => {
    let why = '';
    if (a.id === 'evo') why = S.evo.build >= EVO_WEEKS ? 'エボの熟成は、ノアとカルマで（ノアの行動「エボのチューニング」。A7：カケルは製作だけ手伝える）' : evoWhy(st) || '';
    if (a.id === 'evo' && !noaJoined(S)) why = `ノアの2台目の話は、まだ出ていない（${weekLabel(SUZUKA_WEEK)}の鈴鹿のあと）`;
    if (a.id === 'sales' && !T.sponsors.length) { /* 契約がなくてもオファーは取りに行ける */ }
    if (a.id === 'testday' && !payFromMoney(st, TESTDAY_COST) && T.fund - cost86Left(S) < TESTDAY_COST) why = `所持金も参戦資金も足りない（${TESTDAY_COST / 10000}万円。86 のこれからの費用は残しておく）`;
    if (a.id === 'spare') why = S.spare ? '予備エンジンは用意した' : !S.twoClass ? 'エボの出場が決まってから' : !payFromMoney(st, SPARE_COST) && T.fund - cost86Left(S) < SPARE_COST ? `所持金も参戦資金も足りない（${SPARE_COST / 10000}万円）` : '';
    if (S.cur?.retry && a.id !== S.cur.action) why = `やり直しの週：${ACTION_BY_ID[S.cur.action]?.name || FIXED[w]?.name}だけ`;
    if (debtOf(S) && !FUNDRAISE.includes(a.id)) why = `未払い ¥${debtOf(S).toLocaleString()}：払い終わるまで、資金集め（公式レース・スポンサー営業・クラウドファンディング）だけ`;
    return { a, ok: !why, why };
  });
}

// その週の試験の制限（ライセンスセンター）：受けられないなら理由、受けられるなら false
export function scheduleTestLock(st, test) {
  const S = st.sched;
  if (!S || S.state === 'done') return false;
  const lock = scheduleTestLock0(st, test);
  if (lock || S.state !== 'season' || test.kind === 'quiz') return lock;
  // 難易度の「同じ週に挑戦できる回数」（A9）。週の初めの挑戦回数を覚えておき、そこからの回数で数える
  const lim = weekTries(st, test);
  if (lim.max !== Infinity && lim.used >= lim.max) return `この週の挑戦は ${lim.max}回まで（難易度：${diffOf(st).name}）。次の週にもう一度`;
  return false;
}
// 画面に出す挑戦回数：{ used, max, left }。限りが無いとき（シーズンの外・筆記・ビギナー・タイトルからの再挑戦）は null
export function triesInfo(st, test) {
  const S = st?.sched;
  if (!S || S.state !== 'season' || st._ch || test.kind === 'quiz' || scheduleTestLock0(st, test)) return null;
  const { max, used } = weekTries(st, test);
  return max === Infinity ? null : { max, used, left: Math.max(0, max - used) };
}
export function weekTries(st, test) {
  const S = st.sched, D = diffOf(st), max = ['NLS', '24H'].includes(test.stage) ? D.tries.long : D.tries.short;
  if (!S.cur && FIXED[S.week]) S.cur = { action: FIXED[S.week].id, done: false, att0: licState(st).stats?.attempts || 0, km: 0 };
  if (!S.cur) return { max, used: 0 };
  const t0 = (S.cur.t0 ||= {}), now = licState(st).tests[test.id]?.tries || 0;
  if (!(test.id in t0)) t0[test.id] = now;
  return { max, used: now - t0[test.id] };
}
function scheduleTestLock0(st, test) {
  const S = st.sched;
  const late = ['NLS', '24H'].includes(test.stage);
  if (S.state === 'funding') return late ? `翌年のシーズン（参戦資金 ${FUND_GOAL / 10000}万円を集め直すと 12月から）` : false;
  const F = fixedAt(S.week);
  if (late) {
    if (F?.tests?.includes(test.id)) return false;
    const wk = test.id === 'NLS-01' ? NLS1_WEEK : test.id === 'NLS-02' ? NLS2_WEEK : H24_WEEK;
    return `${FIXED[wk].name}は ${weekLabel(wk)}（いまは ${weekLabel(S.week)}）`;
  }
  const A = ACTION_BY_ID[S.cur?.action];
  if (A?.stages?.includes(test.stage)) return false;
  const want = ['N', 'DPN'].includes(test.stage) ? ACTION_BY_ID.license_de : ACTION_BY_ID.license;
  return `シーズン中は、週の行動で「${want.name}」を選んだ週に受けられます${want.where[0] === 'de' ? '（ドイツにいる週）' : '（日本にいる週）'}`;
}

// 行動を選ぶ（drive は cur に入れて週を続ける。auto はその場で結果を返して週を進める）
export function chooseAction(st, id, rand = Math.random, hasLic = () => false) {
  const S = st.sched;
  const F = FIXED[S.week], A = F ? (F.id === id ? F : null) : ACTION_BY_ID[id]; // 固定の週は、その週の予定だけ
  if (!A) return null;
  if (A.drive || FIXED[S.week]) { S.cur = { action: id, done: false, att0: licState(st).stats?.attempts || 0, km: 0 }; return { drive: true }; }
  const lines = autoAction(st, id, rand, hasLic);
  S.cur = { action: id, done: true, lines };
  return { drive: false, lines };
}

const PLEDGE_AVG = 14000;
function pledges(n, rand) { let s = 0; for (let i = 0; i < n; i++) { const r = rand(); s += r < 0.5 ? 3000 : r < 0.8 ? 10000 : r < 0.95 ? 30000 : 100000; } return s; }
// 走らない行動の結果（知らせの行）
export function autoAction(st, id, rand = Math.random, hasLic = () => false) {
  const S = st.sched, T = teamState(st), out = [], de = whereAt(S.week) === 'de';
  if (id === 'sales') {
    let sum = 0;
    for (const c of T.sponsors) {
      const SP = SPONSOR_BY_ID[c.id]; if (!SP) continue;
      const pay = Math.round(SP.per * SALES_K * (1 + 0.2 * (c.renew || 0)) / 1000) * 1000;
      sum += pay; c.earned += pay; out.push(`${SP.name}：イベント出演 ¥${pay.toLocaleString()}`);
      const end = useContract(st, c); if (end) out.push(end); // 契約の残りが1戦ぶん減る
    }
    if (!T.sponsors.length) out.push('契約中のスポンサーはまだない。会社を回って名前を売った');
    T.fund += sum; T.popularity += 3;
    for (const SP of refreshOffers(st, hasLic)) out.push(`★ 新しいスポンサーのオファー：${SP.name}（${SP.biz}）`);
    out.fund = sum;
  } else if (id === 'cf' && !T.cf && T.cfDone >= CF_ROUNDS.length) {
    // クラウドファンディングを3弾すべて終えた後：グッズ販売・ファンイベントの収入（支援の半分ほど）
    const nb = Math.floor((40 + T.popularity / 4) * (de ? 1.5 : 1));
    const add = Math.round(pledges(nb, rand) * 0.5 / 1000) * 1000;
    T.fund += add; T.popularity += 2;
    out.push(`${de ? 'ニュルからの現地レポート' : '広報'}（クラウドファンディングは3弾とも終了）：グッズ・ファンイベントに ${nb}人 → 参戦資金に ¥${add.toLocaleString()}`);
    out.fund = add;
  } else if (id === 'cf') {
    if (!T.cf) { startCF(st); out.push(`クラウドファンディング ${CF_ROUNDS[T.cf.round].title} を始めた（目標 ¥${T.cf.target.toLocaleString()}）`); }
    const nb = Math.floor((40 + T.popularity / 4) * (de ? 1.5 : 1));
    const add = pledges(nb, rand);
    T.cf.backers += nb; T.cf.raised += add; T.cf.weeks = (T.cf.weeks || 0) + 1; T.popularity += 2;
    out.push(`${de ? 'ニュルからの現地レポート' : '広報'}：支援者 +${nb}人（¥${add.toLocaleString()}）　計 ¥${T.cf.raised.toLocaleString()} / ¥${T.cf.target.toLocaleString()}`);
    const before = T.fund;
    if (T.cf.weeks >= 4 || T.cf.raised >= T.cf.target) out.push(finishCF(st));
    out.fund = T.fund - before;
  } else if (id === 'evo') {
    const x = evoStep(st); out.push(x.line); out.fund = -x.cost;
  } else if (id === 'testday') {
    const from = payExtra(st, T, TESTDAY_COST, out);
    out.push(`テスト走行日（${de ? '北コースの近くのサーキット' : '筑波'}を貸切）：−¥${TESTDAY_COST.toLocaleString()}${from}`);
    if (noaJoined(S)) { S.noa = Math.min(NOA_MAX, S.noa + 1); out.push(`ノアもエボで走り込んだ（練習 ${S.noa}/${NOA_MAX}）`); }
    const l = growTeam(st, 'testday'); if (l) out.push(l);
  } else if (id === 'spare') {
    const from = payExtra(st, T, SPARE_COST, out); S.spare = true;
    out.push(`エボの予備エンジン・予備パーツを用意した：−¥${SPARE_COST.toLocaleString()}${from}（24時間のリタイア率 −4%）`);
  }
  return out;
}
// 走る行動の終わり（週を終える）。練習走行はノアも一緒に
// 週の行動で伸びるチームのドライバー（ゼロ・ノア・カナタ・辻本アキラ）の評価。カケルの評価はライセンス試験の記録から（licenses.js の driverRatings）
export const TEAM_GROW = {
  license: { stable: 1, manage: 1 }, license_de: { stable: 1, manage: 1 }, // ライセンス：試験と同じ走りを繰り返す
  race: { battle: 1, stable: 1 }, // 公式レース：実戦（レースを走った週だけ）
  practice: { speed: 2 }, // 北コースの練習走行
  testday: { speed: 1, stable: 1 }, // テスト走行日（A7）
};
export function growTeam(st, id) {
  const G = TEAM_GROW[id];
  if (!G) return null;
  const g = (st.teamGrow ||= {});
  for (const [k, v] of Object.entries(G)) g[k] = (g[k] || 0) + v;
  return `チームのドライバー（ゼロ・ノア・カナタ・辻本アキラ）：${Object.entries(G).map(([k, v]) => `${SKILLS.find((x) => x[0] === k)[1]} +${v}`).join('・')}`;
}
export const PRACTICE_KM = 15; // 北コースの練習走行で伸びる距離
export function finishDrive(st) {
  const S = st.sched, id = S.cur?.action, out = [];
  // 実際に走った週だけ伸びる（A7）：レースは1戦走った、試験は1回以上受けた、北コースの練習は 15km 以上
  const att = licState(st).stats?.attempts || 0, km = S.cur?.km || 0;
  const ran = id === 'race' ? !!S.cur.lines?.length : id === 'license' || id === 'license_de' ? att > (S.cur?.att0 ?? att) : id === 'practice' ? km >= PRACTICE_KM : true;
  if (ran) { const l = growTeam(st, id); if (l) out.push(l); }
  else if (TEAM_GROW[id]) out.push(id === 'practice' ? `北コースをあまり走らなかった（${km.toFixed(1)}km。${PRACTICE_KM}km 以上で伸びる）` : id === 'race' ? 'レースに出なかった' : '試験を受けなかった（チームのドライバーは伸びない）');
  if (id === 'practice' && ran) { S.noa = Math.min(NOA_MAX, S.noa + 0.5); out.push(`ノアも一緒に北コースを走った（練習 ${S.noa}/${NOA_MAX}）`); }
  if (id === 'scout') out.push(`${PARTNER}と契約した。ここが TEAM OVERTAKE のニュルの拠点になる`);
  if (id === 'suzuka' && !S.results.suzuka) out.push('鈴鹿の1時間耐久には出なかった');
  return out;
}

// エボのレース結果（自動）：製作・熟成とノアの練習から。classN 台中の順位（null はリタイア）
export const EVO_24H_PEN = 1.5; // 24時間だけの参戦：準備の期間が足りない（以前は 3 で、全部を最大にしても優勝できなかった）
export function evoScore(S) { return Math.min(S.evo.build, EVO_WEEKS) / EVO_WEEKS * 4 + tunePts(S.evo.tune) + noaPts(S.noa) + (hasEngineer(S) ? NOA_ENG.score : 0) - (S.evoOnly24 ? EVO_24H_PEN : 0); }
export function evoRace(S, rand = Math.random, classN = 12, hours = 4) {
  const dnf = evoDnf(S, hours);
  if (rand() < dnf) return { pos: null, classN };
  const pos = Math.round(classN - evoScore(S) * EVO_K + (rand() - 0.5) * 3);
  return { pos: Math.max(1, Math.min(classN, pos)), classN };
}

// 24時間の決勝中に伝えるエボの順位（B11）：結果（res）に向かって順位が動く。2・4・6・8周の終わりに無線。リタイアは5・7・9周のどこか
export const EVO_RADIO_LAPS = [2, 4, 6, 8];
export function evoTimeline(res, seed = 1) {
  if (!res) return [];
  let x = (seed * 9301 + 49297) % 233280; const r = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
  const N = res.classN || 12, fin = res.pos ?? Math.round(N * 0.6), start = Math.max(1, Math.min(N, fin + Math.round(-1 + r() * 5)));
  const dnfLap = res.pos ? null : [5, 7, 9][Math.floor(r() * 3)];
  const out = [];
  for (const lap of EVO_RADIO_LAPS) {
    if (dnfLap && lap >= dnfLap) break;
    const k = lap / 10, pos = Math.max(1, Math.min(N, Math.round(start + (fin - start) * k + (r() - 0.5) * 1.5)));
    const who = lap <= 4 ? '白鷺ノア' : lap <= 6 ? '天城カナタ' : '白鷺ノア';
    out.push({ lap, pos, text: `エボは SP3T で ${pos}位（${N}台中）。いま${who}が走ってる${pos <= 3 ? '。表彰台圏内です' : ''}` });
  }
  if (dnfLap) out.push({ lap: dnfLap, pos: null, text: 'エボがピットに入ったまま……トラブルでリタイアです。ノアさんは無事です' });
  else out.push({ lap: 9, pos: fin, text: `エボは最終スティント。SP3T ${fin}位${fin === 1 ? '、トップです！' : ''}` });
  return out.sort((a, b) => a.lap - b.lap);
}
// 途中から再開したとき（第5段階 #21）：lap までに過ぎた無線は流さず、いちばん新しい1件（now）だけを今の状況にする。rest：これからの無線
export function evoResume(tl, lap) {
  const past = tl.filter((x) => x.lap <= lap);
  return { rest: tl.filter((x) => x.lap > lap), now: past.length ? past[past.length - 1] : null };
}
// エボの結果のごほうび（B11）：NLS 第2戦は参戦資金のボーナス、24時間は称号・記念写真
export const evoBonus = (r) => (!r?.pos ? 0 : r.pos === 1 ? 1000000 : r.pos <= 3 ? 500000 : 200000);
export function evoAwards(me, evo) {
  const a = [];
  if (evo?.pos === 1 && me === 1) a.push('称号「2クラス制覇」');
  else if (evo?.pos === 1) a.push('称号「SP3T クラス優勝」');
  if (evo?.pos && evo.pos <= 3) a.push('記念写真「2台そろってのゴール」');
  else if (evo?.pos) a.push('記念写真「エボ完走」');
  return a;
}

// 24時間のエボの予想（週の画面のゲージ）：順位の目安・リタイア率・クラス優勝率（N 回の試し）
export function evoForecast(S, n = 400) {
  let win = 0, dnf = 0, sum = 0, fin = 0;
  let seed = 12345; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) { const x = evoRace(S, r, 12, 24); if (!x.pos) dnf++; else { fin++; sum += x.pos; if (x.pos === 1) win++; } }
  return { pos: fin ? Math.round(sum / fin) : null, dnf: dnf / n, win: win / n, score: evoScore(S) };
}
// リタイア率：信頼性（耐久テスト）・熟成の最初の3週・エンジニア・予備エンジンで下がる。熟成の4週目からは限界に近づいて少し上がる（速さと信頼性。A7）
export const EVO_K = 0.86; // 点→順位（全部を最大にして24時間の優勝 約9割）
export function evoDnf(S, hours = 24) {
  const t = S.evo.tune || 0, rel = S.evo.rel || 0;
  return Math.max(0.02, (hours > 8 ? 0.22 : 0.11) - Math.min(t, TUNE_SOFT) * 0.02 + Math.max(0, t - TUNE_SOFT) * 0.015 - rel * 0.04 - (hasEngineer(S) ? NOA_ENG.dnf : 0) - (S.spare && hours > 8 ? 0.04 : 0));
}
// この週の終わりに資格が足りないとシーズン終了になるとき、その理由（週の画面で警告する）
export function deadlineWarn(st) {
  const w = st.sched.week;
  if (w === IC_WEEK && !hasLicense(st, 'IC')) return 'この週の終わりまでに国際C-Cライセンスが要る（2回目のドイツ行きの前。取れなければシーズン終了）';
  if (w === DPN_WEEK && !hasLicense(st, 'DPN')) return 'この週の終わりまでに DMSB Permit（Permit A）が要る（取れなければ NLS に出られず、シーズン終了）';
  if (w === NLS1_WEEK && !testPassed(st, 'NLS-01')) return 'この週のうちに NLS 第1戦を完走しないと、シーズン終了';
  if (w === NLS2_WEEK && !testPassed(st, 'NLS-02')) return 'この週のうちに NLS 第2戦でクラス上位50%に入らないと、シーズン終了';
  if (w === H24_WEEK && !hasLicense(st, '24H')) return 'ニュル24時間の予選・決勝';
  return null;
}
// 12月からの目的と期日（スケジュールの画面に出す）。by：この週の終わりまで。done：達成したか
export const GOALS = [
  { id: 'ic', by: IC_WEEK, name: '国際C-Cライセンス', when: '2回目のドイツ行きまで', note: 'ニュルの試験（走行適性・DMSB Permit）を受ける条件', done: (st) => hasLicense(st, 'IC') },
  { id: 'dpn', by: DPN_WEEK, name: 'ニュル走行適性試験 → DMSB Permit', when: '2月末まで', note: '取れなければ NLS に出られない。2回目のドイツ行きの3週で、ほとんど一発で', done: (st) => hasLicense(st, 'DPN') },
  { id: 'nls1', by: NLS1_WEEK, name: 'NLS 第1戦を完走', when: '3月20日（土）', note: '24時間の出場資格の走行実績', done: (st) => testPassed(st, 'NLS-01') },
  { id: 'nls2', by: NLS2_WEEK, name: 'NLS 第2戦でクラス上位50%', when: '4月第2週', note: '24時間の出場資格', done: (st) => testPassed(st, 'NLS-02') },
  { id: 'h24', by: H24_WEEK, name: 'ニュル24時間を走りきる', when: '5月第4週', note: '目標はクラス優勝', done: (st) => hasLicense(st, '24H') },
];
// 目的ごとの今の状態：{ g, done, left（期日の週まであと何週。0＝今週）, next（いちばん近い未達成） }
export function goalStatus(st) {
  const w = st.sched.week;
  const rows = GOALS.map((g) => ({ g, done: g.done(st), left: g.by - w }));
  const nx = rows.find((r) => !r.done);
  if (nx) nx.next = true;
  return rows;
}
// 目的②：ドライバーの腕とチューニングでタイムを上げる。クラス優勝車の平均ラップ（ニュル24時間コース 10分30秒）に届く目安の平均ラップ
// 自分の記録は save.js の circuitAvg（走行の平均ラップ。ベストの107%以内の周）と circuitLaps（ベストラップ）
export const PACE_GOAL = { key: 'nring_24h', name: 'ニュル24時間コース', target: 630 };
export const PACE_TARGETS = [
  { key: 'tsukuba_2000', name: '筑波', target: 67 },
  { key: 'fuji_gp', name: '富士', target: 128 },
  { key: 'suzuka_gp', name: '鈴鹿', target: 153 },
];
// 戻り値：[{ t, avg, best, done, gap }]（avg・best は記録がなければ null。gap：平均と目安の差 [s]）
export function paceStatus(st) {
  return PACE_TARGETS.map((t) => {
    const avg = st.circuitAvg?.[t.key]?.avg ?? null, best = st.circuitLaps?.[t.key]?.time ?? null;
    return { t, avg, best, done: avg != null && avg <= t.target, gap: avg != null ? avg - t.target : null };
  });
}
// 週を進める。戻り値：{ lines, fail, done, from, to }（to/from：'jp'|'de'。場所が変わったら移動する）
export function advanceWeek(st, rand = Math.random) {
  const S = st.sched, T = teamState(st), w = S.week, lines = [];
  const from = whereAt(w);
  let fail = null;
  if (w === IC_WEEK && !hasLicense(st, 'IC')) fail = '2回目のドイツ行きまでに国際C-Cライセンスが取れず、ニュルの試験（走行適性・DMSB Permit）を受けられなかった';
  if (w === DPN_WEEK && !hasLicense(st, 'DPN')) fail = 'DMSB Permit（Permit A）が取れず、NLS にエントリーできなかった';
  if (w === NLS1_WEEK && !testPassed(st, 'NLS-01')) fail = 'NLS 第1戦を完走できなかった（24時間の出場資格の走行実績が足りない）';
  if (w === NLS2_WEEK && !testPassed(st, 'NLS-02')) fail = 'NLS 第2戦でクラス上位50%に入れなかった（24時間の出場資格が取れない）';
  if (w === NLS2_WEEK && !fail && S.twoClass && S.evoOnly24) lines.push('エボは NLS 第2戦を見送り（24時間に向けて準備）');
  else if (w === NLS2_WEEK && !fail && S.twoClass) {
    if (S.evo.build < EVO_WEEKS) { S.evoOnly24 = true; lines.push(`⚠ エボの製作が間に合わず、NLS 第2戦は見送り。24時間だけの出場に切り替えた（あと ${EVO_WEEKS - S.evo.build} 週ぶん）`); }
    else { const r = evoRace(S, rand), bn = evoBonus(r); S.results.nls2Evo = r; teamState(st).fund += bn; lines.push(`${EVO_NAME}・NLS 第2戦：${r.pos ? `クラス ${r.classN}台中 ${r.pos}位${r.pos <= 3 ? '　表彰台！' : ''}` : 'リタイア'}（ドライバー 白鷺ノア／天城カナタ）${bn ? `　賞金・支援者のボーナス +¥${bn.toLocaleString()}（参戦資金）` : ''}`); }
  }
  if (w === H24_WEEK - 1 && S.twoClass && S.evoOnly24 && S.evo.build < EVO_WEEKS) { S.twoClass = false; lines.push('⚠ エボの製作が24時間に間に合わず、2台目のエントリーは取り下げ（払った費用は戻らない）'); }
  if (w === H24_WEEK && !hasLicense(st, '24H')) fail = 'ニュル24時間の決勝を走りきれなかった';
  // ビギナーのやり直し（A9）：ノアの行動・クラウドファンディングの1週分は進めない（やり直しで週を増やせないように）
  if (fail && diffOf(st).fail === 'week') { lines.push(...retryWeek(st, w, fail)); return { lines, fail: null, retry: fail, done: false, from, to: from, noa: null }; }
  if (w === SUZUKA_WEEK && (!S.noaCF || ((S.year || 1) > 1 && (S.noaCF.year || 1) !== S.year))) { startNoaCF(S); const I = cfInfo(S); lines.push(S.noaCF.year > 1 ? `ノアがもう一度動画を公開した：${I.title}（目標 ¥${I.target.toLocaleString()}）。去年の支援者が、最初に戻ってきてくれた` : `ノアが動画を公開した：${I.title}（目標 ¥${I.target.toLocaleString()}）。最初の支援者は霧島ダイチ`); }
  let noaR = null;
  if (w !== SUZUKA_WEEK && noaActs(S, w)) { noaR = resolveNoa(st, w, rand); lines.push(...noaR.lines); }
  if (w !== SUZUKA_WEEK && S.noaCF && !S.noaCF.closed && w < PAY_WEEK) lines.push(...noaCFWeek(st, w, rand, S.cur?.action === 'cf', noaR?.id === 'noa_cf'));
  S.log.push({ year: S.year, week: w, action: S.cur?.action || null });
  S.cur = null;
  if (fail) {
    const D = diffOf(st);
    if (D.fail === 'stage') { const R = failStage(st, w, fail); lines.push(...R.lines); return { lines, fail, stage: R.stage, done: false, from, to: whereAt(S.week), noa: noaR }; }
    failSeason(st, fail); return { lines, fail, done: false, from, to: 'jp', noa: noaR };
  }
  if (w >= H24_WEEK) { S.state = 'done'; return { lines, fail: null, done: true, from, to: from, noa: noaR }; }
  if (w === EVO_DECIDE_WEEK && S.twoClass == null) lines.push(decideEvo(st, S.evoPick));
  S.week = w + 1;
  if (S.week === PAY_WEEK && S.noaCF && !S.noaCF.closed) lines.push(closeNoaCF(st));
  lines.push(...payDebt(st), ...weekPayments(st));
  const t = tripAt(S.week), t0 = tripAt(w);
  if (t && t !== t0) lines.push(`${t.name}：${t.what}`);
  if (!t && t0) lines.push('帰国した');
  return { lines, fail: null, done: false, from, to: whereAt(S.week), noa: noaR };
}
// 失敗したときの段階（A9）：期日の週 → { id, name, fee（ビギナーのやり直し）, entry（スタンダードの再エントリー）, from（スタンダードで翌年に始める週）, keep（残す試験の記録） }
export const FAIL_STAGES = {
  [IC_WEEK]: { id: 'ic', name: '国際C-C', fee: 1000000, entry: 3000000, from: 5, keep: [] },
  [DPN_WEEK]: { id: 'dpn', name: 'DMSB Permit', fee: 1000000, entry: 4000000, from: 9, keep: [] },
  [NLS1_WEEK]: { id: 'nls1', name: 'NLS 第1戦', fee: 2000000, entry: 6000000, from: 13, keep: [] },
  [NLS2_WEEK]: { id: 'nls2', name: 'NLS 第2戦', fee: 2000000, entry: 6000000, from: 15, keep: ['NLS-01'] },
  [H24_WEEK]: { id: 'h24', name: 'ニュル24時間', fee: 3000000, entry: 8000000, from: 22, keep: ['NLS-01', 'NLS-02', '24H-01'] }, // 予選（24H-01）の記録も残す：決勝だけ走り直し
};
// ビギナー：同じ週をもう一度（費用を払う。足りなければ未払い）。週もノアの行動も、もう一度
export function retryWeek(st, w, why) {
  const S = st.sched, F = FAIL_STAGES[w];
  S.retries = (S.retries || 0) + 1; S.lastFail = why;
  const act = w === IC_WEEK ? 'license' : w === DPN_WEEK ? 'license_de' : FIXED[w].id;
  S.cur = { action: act, done: false, att0: licState(st).stats?.attempts || 0, km: 0, retry: true }; // この週は試験・レースだけ
  return [`⚠ ${why}`, `やり直し（ビギナー）：${weekLabel(w)}をもう一度`, payFund(st, `${F.name}のやり直しの費用（再エントリー・滞在の延長）`, F.fee)];
}
// スタンダード：翌年、その段階の少し前の週から（ライセンス・前の段階の記録・エボ・ノアの練習は残る。再エントリー費を払う）
export function failStage(st, w, why) {
  const S = st.sched, L = licState(st), F = FAIL_STAGES[w];
  if (S.tune86) S.tune86.asked = {};
  S.year++; S.week = F.from; S.cur = null; S.lastFail = why; // 未払いは残す（失敗で消えない）
  for (const id of ['NLS-01', 'NLS-02', '24H-01', '24H-02']) if (!F.keep.includes(id)) delete L.tests[id];
  if (!F.keep.includes('NLS-02')) delete L.granted.NLS;
  delete L.granted['24H'];
  if (!F.keep.includes('24H-01')) delete L.tests['24H-01'];
  if (L.suspendRun && /^(NLS|24H)/.test(L.suspendRun.testId || '')) delete L.suspendRun;
  // 始める週より前の費用は払ったことに（車両・ルーカス・月の諸経費）。エボの参戦は、決める週より前からなら決め直し
  S.carPaid = true; S.miscPaid = {}; // ルーカスの契約（lucasPaid）はそのまま：払っていなければ未払いに残っている
  for (let x = 0; x < F.from; x += 4) S.miscPaid[x] = true;
  if (F.from <= EVO_DECIDE_WEEK) { S.twoClass = null; S.evoOnly24 = false; S.evoPick = null; S.results = {}; }
  else { const R = S.results || {}; S.results = Object.fromEntries(Object.entries(R).filter(([k]) => (k.startsWith('nls1') && F.keep.includes('NLS-01')) || (k.startsWith('nls2') && F.keep.includes('NLS-02')))); }
  const lines = [`翌年（${S.year}年目）は ${weekLabel(F.from)}から：${F.name}にもう一度挑む`, payFund(st, `${F.name}の再エントリー費（翌年）`, F.entry), ...weekPayments(st)];
  return { stage: F, lines };
}
// 失敗：翌年に持ち越し。参戦資金を集め直してから、また12月第1週
// ライセンスは国際C-C・走行適性・DMSB Permit まで残る。NLS・24時間の記録は消える（翌年に走り直す）。エボ・ノアの練習は残る
export function failSeason(st, why) {
  const S = st.sched, L = licState(st);
  if (S.tune86) S.tune86.asked = {}; // 2年目もカルマのチューンを聞かれるように（asked は週番号で記録している）
  S.state = 'funding'; S.year++; S.week = 0; S.paid = false; S.twoClass = null; S.evoOnly24 = false; S.lucasPaid = false; S.miscPaid = {}; delete S.debt; S.cur = null; S.lastFail = why; S.results = {};
  for (const id of ['NLS-01', 'NLS-02', '24H-01', '24H-02']) delete L.tests[id];
  for (const k of ['NLS', '24H']) delete L.granted[k];
  if (L.suspendRun && /^(NLS|24H)/.test(L.suspendRun.testId || '')) delete L.suspendRun;
}
// 集め直しが終わったら、翌年のシーズンを始める
export function checkRefund(st) {
  const S = st.sched;
  if (S?.state !== 'funding' || teamState(st).fund < FUND_GOAL) return false;
  S.state = 'season'; S.week = 0;
  S.startPay = weekPayments(st); // 12月の諸経費（車両は1年目に買ったものを使う）
  return true;
}
