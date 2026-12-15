// 第五部からのスケジュール：12月第1週 → 翌年5月第4週のニュル24時間（24週）。1週ごとに行動を1つ選ぶ
//
//   ドイツ行きは3回（日程は固定）
//     1回目 12月第3週           ：現地パートナー（アイフェル・レーシングサービス）の下見と、北コースの試走
//     2回目 2月第2週〜第4週      ：走行適性試験・DMSB Permit。出発のときにエントリー費を払う（ここで2クラス出場が決まる）
//     3回目 3月第3週〜5月第4週   ：NLS 第1戦（3月第3週＝2027年3月20日・土）・第2戦（4月第2週）→ 現地に残って 24時間（5月第4週）
//   12月第2週：鈴鹿の1時間耐久（国内の最後の大きな試金石。何位でも先へ進む。クラス優勝なら特別な話と優勝ボーナス）
//   2クラス出場（GR86 = SP3 ＋ ノアのランエボ = SP3T）の条件
//     ・2回目のドイツ行きの出発（2月第2週）までに、参戦資金が ENTRY_86 + ENTRY_EVO あること
//     ・NLS 第2戦の週までに、エボの製作（EVO_WEEKS 週）が終わっていること（第2戦で走れないとエントリーを取り下げる）
//   失敗（試験・レースの週に資格が取れなかった）→ 翌年に持ち越し：参戦資金を FUND_GOAL まで集め直すと、また12月第1週から
//   エボのレース結果は自動計算（エボの製作・熟成とノアの練習の量）。86 はプレイヤーが走る（ライセンスの NLS・24H の試験）
//   ノアの参戦（鈴鹿の週を終えたとき。話は data/season_scenes.js の S503）：ノアが第二次クラウドファンディング「もう一台のニュル挑戦」
//     （目標 2,000万円＝エボのエントリー・遠征費＋製作費）を始め、自分でスポンサーを探す。12月第3週〜2月第1週の毎週、支援が参戦資金に入る
//     （その週に「クラウドファンディングの広報」を選ぶと、カケルたちも手伝って多め）。2月第2週の出発の前に締める（目標達成なら +10%）。
//     エボの製作・ノアの練習は、この話のあとから選べる
import { teamState, FUND_GOAL, SPONSOR_BY_ID, refreshOffers, startCF, finishCF, CF_ROUNDS } from './team.js';
import { licState, hasLicense, testPassed } from './licenses.js';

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
export const PAY_WEEK = 9; // エントリー費を払う（2回目のドイツ行きの出発）
export const NLS1_WEEK = 14, NLS2_WEEK = 17, H24_WEEK = 23;
export const ENTRY_86 = FUND_GOAL; // 86（SP3）のエントリー・遠征費
export const ENTRY_EVO = 15000000; // 2台目（エボ・SP3T）のエントリー・遠征費
export const EVO_WEEKS = 5, EVO_COST = 1000000; // エボの製作：5週（1週ごとに 100万円）
export const EVO_TUNE_MAX = 3, EVO_TUNE_COST = 500000; // 製作の後の熟成（3週まで）
export const NOA_MAX = 5;
export const PARTNER = 'アイフェル・レーシングサービス'; // 架空の現地パートナー（ニュルブルクのガレージ）
export const EVO_NAME = 'ノアのランエボ（SP3T）';
// ノアの第二次クラウドファンディング。first：最初の支援者（ダイチ）
export const NOA_CF = { target: 20000000, title: '第二次クラウドファンディング「もう一台のニュル挑戦」', first: 100000 };
// ノアが自分で見つけてくるスポンサー（架空）。week：その週を終えたときに決まる
export const NOA_SPONSORS = [
  { week: 4, name: 'ローズベリー化粧品', biz: '化粧品', amount: 3000000, note: 'エボのリアウイングにロゴ' },
  { week: 7, name: '三ツ森オートパーツ', biz: '四駆用パーツの専門店', amount: 2000000, note: '駆動系の部品を現物でも' },
];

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
  { id: 'race', where: ['jp'], drive: true, name: '公式レースに出る', sub: 'サーキットレース・耐久レースに1戦（レース仕様の 86）。スポンサーの支援金・クラウドファンディングの支援者・賞金。レースが終わると週が終わる' },
  { id: 'license', where: ['jp'], drive: true, name: 'ライセンス試験（国内）', sub: '国際C-C・国内耐久適性の試験をこの週のあいだ何度でも。ポーズメニューの「スケジュール」で週を終える', stages: ['B', 'A', 'IC', 'E'] },
  { id: 'license_de', where: ['de'], drive: true, name: 'ライセンス試験（ニュル）', sub: 'ニュル走行適性試験・DMSB Permit の試験をこの週のあいだ何度でも', stages: ['N', 'DPN'] },
  { id: 'practice', where: ['de'], drive: true, name: '北コースで練習走行', sub: 'ツーリステンファーテンで北コースを流す（ドイツ人ドライバーと SP バトル）。ノアも一緒に走る（ノアの練習 +0.5）' },
  { id: 'sales', where: ['jp'], name: 'スポンサー営業', sub: '契約中のスポンサーを回ってイベント出演（1社ごとに1戦ぶんの支援金）。新しいオファーが来ることも' },
  { id: 'cf', where: ['jp', 'de'], name: 'クラウドファンディングの広報', sub: '動画・SNS・イベントで支援を募る（ドイツからの現地レポートは反響が大きい）。4週ぶん広報すると、その弾を締めて参戦資金へ' },
  { id: 'evo', where: ['jp', 'de'], name: 'エボの製作（カルマ）', sub: `ノアのランエボを SP3T 仕様に（${EVO_WEEKS}週・1週 ${EVO_COST / 10000}万円）。終わった後は熟成（${EVO_TUNE_MAX}週まで・1週 ${EVO_TUNE_COST / 10000}万円）` },
  { id: 'noa', where: ['jp', 'de'], name: 'ノアの練習', sub: `ノアがエボでサーキットを走り込む（練習 +1、${NOA_MAX}まで）。エボのレース結果に効く` },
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
  return true;
}
export const fixedAt = (w) => FIXED[w] || null;
export const weeksLeft = (st) => H24_WEEK - st.sched.week;
export const twoClassNeed = () => ENTRY_86 + ENTRY_EVO;
// ノアの参戦の話が出たか（第二次クラウドファンディングを始めた。この仕組みの前のセーブは鈴鹿の週を過ぎていれば出たことにする）
export const noaJoined = (S) => !!S.noaCF || S.year > 1 || S.week > SUZUKA_WEEK;
export function startNoaCF(S) { S.noaCF = { raised: NOA_CF.first, backers: 1, weeks: 0, seen: false, closed: false, found: [] }; }
// その週のノアの活動（週を終えたとき）。helped：カケルたちもクラウドファンディングの広報をした週
export function noaCFWeek(st, w, rand = Math.random, helped = false) {
  const S = st.sched, T = teamState(st), C = S.noaCF, out = [];
  const nb = Math.floor((90 + T.popularity / 3) * (0.8 + rand() * 0.4) * (helped ? 1.6 : 1));
  const add = pledges(nb, rand);
  C.backers += nb; C.raised += add; C.weeks++; T.fund += add;
  out.push(`ノアの${NOA_CF.title}：+${nb}人 ¥${add.toLocaleString()}${helped ? '（広報を手伝った）' : ''}　累計 ${C.backers}人 ¥${C.raised.toLocaleString()} / ¥${NOA_CF.target.toLocaleString()}`);
  for (const SP of NOA_SPONSORS) {
    if (SP.week !== w || C.found.includes(SP.name)) continue;
    C.found.push(SP.name); C.raised += SP.amount; T.fund += SP.amount;
    out.push(`★ ノアが自分でスポンサーを見つけてきた：${SP.name}（${SP.biz}）¥${SP.amount.toLocaleString()}（${SP.note}）`);
  }
  return out;
}
// 締め（2月第2週の出発の前）。目標達成なら +10%
export function closeNoaCF(st) {
  const C = st.sched.noaCF, T = teamState(st);
  C.closed = true;
  const ok = C.raised >= NOA_CF.target, bonus = ok ? Math.round(C.raised * 0.1 / 1000) * 1000 : 0;
  T.fund += bonus;
  return `ノアの${NOA_CF.title} 終了：${C.backers}人・スポンサー${C.found.length}社から ¥${C.raised.toLocaleString()}${ok ? `　目標達成！（追加の応援 +¥${bonus.toLocaleString()}）` : '（目標には届かず）'}`;
}

// その週に選べる行動（{a, ok, why}）
export function weekActions(st) {
  const S = st.sched, T = teamState(st), w = S.week, where = whereAt(w);
  return ACTIONS.filter((a) => a.where.includes(where)).map((a) => {
    let why = '';
    if (a.id === 'evo') {
      const building = S.evo.build < EVO_WEEKS, cost = building ? EVO_COST : EVO_TUNE_COST;
      const reserve = !S.paid ? ENTRY_86 : 0; // 出発前は 86 のエントリー費を残す
      if (S.twoClass === false) why = '2台目のエントリーはできない（エントリー費が足りなかった・取り下げた）';
      else if (!building && S.evo.tune >= EVO_TUNE_MAX) why = 'エボは仕上がっている（熟成も終わった）';
      else if (T.fund - reserve < cost) why = `参戦資金が足りない（${cost / 10000}万円${reserve ? '。86 のエントリー費は残しておく' : ''}）`;
    }
    if (a.id === 'noa' && S.noa >= NOA_MAX) why = 'ノアの練習は十分';
    if ((a.id === 'evo' || a.id === 'noa') && !noaJoined(S)) why = `ノアの2台目の話は、まだ出ていない（${weekLabel(SUZUKA_WEEK)}の鈴鹿のあと）`;
    if (a.id === 'sales' && !T.sponsors.length) { /* 契約がなくてもオファーは取りに行ける */ }
    return { a, ok: !why, why };
  });
}

// その週の試験の制限（ライセンスセンター）：受けられないなら理由、受けられるなら false
export function scheduleTestLock(st, test) {
  const S = st.sched;
  if (!S || S.state === 'done') return false;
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
  if (A.drive || FIXED[S.week]) { S.cur = { action: id, done: false }; return { drive: true }; }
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
      const pay = Math.round(SP.per * (1 + 0.2 * (c.renew || 0)) / 1000) * 1000;
      sum += pay; c.earned += pay; out.push(`${SP.name}：イベント出演 ¥${pay.toLocaleString()}`);
    }
    if (!T.sponsors.length) out.push('契約中のスポンサーはまだない。会社を回って名前を売った');
    T.fund += sum; T.popularity += 3;
    for (const SP of refreshOffers(st, hasLic)) out.push(`★ 新しいスポンサーのオファー：${SP.name}（${SP.biz}）`);
    out.fund = sum;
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
    if (S.evo.build < EVO_WEEKS) {
      S.evo.build++; T.fund -= EVO_COST;
      out.push(`エボの製作 ${S.evo.build}/${EVO_WEEKS}（¥${EVO_COST.toLocaleString()}）${S.evo.build >= EVO_WEEKS ? '　— SP3T 仕様が完成！' : ''}`);
      out.fund = -EVO_COST;
    } else {
      S.evo.tune++; T.fund -= EVO_TUNE_COST;
      out.push(`エボの熟成 ${S.evo.tune}/${EVO_TUNE_MAX}（¥${EVO_TUNE_COST.toLocaleString()}）：壊れにくく、速く`);
      out.fund = -EVO_TUNE_COST;
    }
  } else if (id === 'noa') {
    S.noa = Math.min(NOA_MAX, S.noa + 1);
    out.push(`ノアの練習 ${S.noa}/${NOA_MAX}${S.evo.build >= EVO_WEEKS ? '（SP3T のエボで）' : '（自分のエボで）'}`);
  }
  return out;
}
// 走る行動の終わり（週を終える）。練習走行はノアも一緒に
export function finishDrive(st) {
  const S = st.sched, id = S.cur?.action, out = [];
  if (id === 'practice') { S.noa = Math.min(NOA_MAX, S.noa + 0.5); out.push(`ノアも一緒に北コースを走った（練習 ${S.noa}/${NOA_MAX}）`); }
  if (id === 'scout') out.push(`${PARTNER}と契約した。ここが TEAM OVERTAKE のニュルの拠点になる`);
  if (id === 'suzuka' && !S.results.suzuka) out.push('鈴鹿の1時間耐久には出なかった');
  return out;
}

// エボのレース結果（自動）：製作・熟成とノアの練習から。classN 台中の順位（null はリタイア）
export function evoScore(S) { return Math.min(S.evo.build, EVO_WEEKS) / EVO_WEEKS * 4 + Math.min(S.evo.tune, EVO_TUNE_MAX) * 0.8 + S.noa * 0.9; }
export function evoRace(S, rand = Math.random, classN = 12, hours = 4) {
  const dnf = Math.max(0.02, (hours > 8 ? 0.2 : 0.1) - S.evo.tune * 0.05);
  if (rand() < dnf) return { pos: null, classN };
  const pos = Math.round(classN - evoScore(S) * 1.05 + (rand() - 0.5) * 3);
  return { pos: Math.max(1, Math.min(classN, pos)), classN };
}

// この週の終わりに資格が足りないとシーズン終了になるとき、その理由（週の画面で警告する）
export function deadlineWarn(st) {
  const w = st.sched.week;
  if (w === 11 && !hasLicense(st, 'DPN')) return 'この週の終わりまでに DMSB Permit（Permit A）が要る（取れなければシーズン終了）';
  if (w === NLS1_WEEK && !testPassed(st, 'NLS-01')) return 'この週のうちに NLS 第1戦を完走しないと、シーズン終了';
  if (w === NLS2_WEEK && !testPassed(st, 'NLS-02')) return 'この週のうちに NLS 第2戦でクラス上位50%に入らないと、シーズン終了';
  if (w === H24_WEEK && !hasLicense(st, '24H')) return 'ニュル24時間の予選・決勝';
  return null;
}
// 週を進める。戻り値：{ lines, fail, done, from, to }（to/from：'jp'|'de'。場所が変わったら移動する）
export function advanceWeek(st, rand = Math.random) {
  const S = st.sched, T = teamState(st), w = S.week, lines = [];
  const from = whereAt(w);
  let fail = null;
  if (w === 11 && !hasLicense(st, 'DPN')) fail = 'DMSB Permit（Permit A）が取れず、NLS にエントリーできなかった';
  if (w === NLS1_WEEK && !testPassed(st, 'NLS-01')) fail = 'NLS 第1戦を完走できなかった（24時間の出場資格の走行実績が足りない）';
  if (w === NLS2_WEEK && !testPassed(st, 'NLS-02')) fail = 'NLS 第2戦でクラス上位50%に入れなかった（24時間の出場資格が取れない）';
  if (w === NLS2_WEEK && !fail && S.twoClass) {
    if (S.evo.build < EVO_WEEKS) { S.twoClass = false; lines.push(`⚠ エボの製作が間に合わず、NLS 第2戦に出られなかった。2台目のエントリーは取り下げ（エントリー費は戻らない）`); }
    else { const r = evoRace(S, rand); S.results.nls2Evo = r; lines.push(`${EVO_NAME}・NLS 第2戦：${r.pos ? `クラス ${r.classN}台中 ${r.pos}位` : 'リタイア'}（ドライバー 白鷺ノア／天城カナタ）`); }
  }
  if (w === H24_WEEK && !hasLicense(st, '24H')) fail = 'ニュル24時間の決勝を走りきれなかった';
  if (w === SUZUKA_WEEK && !S.noaCF) { startNoaCF(S); lines.push(`ノアが動画を公開した：${NOA_CF.title}（目標 ¥${NOA_CF.target.toLocaleString()}）。最初の支援者は霧島ダイチ`); }
  else if (S.noaCF && !S.noaCF.closed && w > SUZUKA_WEEK && w < PAY_WEEK) lines.push(...noaCFWeek(st, w, rand, S.cur?.action === 'cf'));
  S.log.push({ year: S.year, week: w, action: S.cur?.action || null });
  S.cur = null;
  if (fail) { failSeason(st, fail); return { lines, fail, done: false, from, to: 'jp' }; }
  if (w >= H24_WEEK) { S.state = 'done'; return { lines, fail: null, done: true, from, to: from }; }
  S.week = w + 1;
  if (S.week === PAY_WEEK && S.noaCF && !S.noaCF.closed) lines.push(closeNoaCF(st));
  if (S.week === PAY_WEEK && !S.paid) {
    S.paid = true;
    S.twoClass = T.fund >= twoClassNeed();
    const pay = S.twoClass ? twoClassNeed() : Math.min(T.fund, ENTRY_86);
    T.fund -= pay;
    lines.push(S.twoClass ? `エントリー費・遠征費を払った（¥${pay.toLocaleString()}）。86（SP3）とエボ（SP3T）の2台でニュル24時間にエントリー！`
      : `エントリー費・遠征費を払った（¥${pay.toLocaleString()}）。資金が ¥${twoClassNeed().toLocaleString()} に届かず、エントリーは 86（SP3）の1台`);
  }
  const t = tripAt(S.week), t0 = tripAt(w);
  if (t && t !== t0) lines.push(`${t.name}：${t.what}`);
  if (!t && t0) lines.push('帰国した');
  return { lines, fail: null, done: false, from, to: whereAt(S.week) };
}
// 失敗：翌年に持ち越し。参戦資金を集め直してから、また12月第1週
// ライセンスは国際C-C・走行適性・DMSB Permit まで残る。NLS・24時間の記録は消える（翌年に走り直す）。エボ・ノアの練習は残る
export function failSeason(st, why) {
  const S = st.sched, L = licState(st);
  S.state = 'funding'; S.year++; S.week = 0; S.paid = false; S.twoClass = null; S.cur = null; S.lastFail = why; S.results = {};
  for (const id of ['NLS-01', 'NLS-02', '24H-01', '24H-02']) delete L.tests[id];
  for (const k of ['NLS', '24H']) delete L.granted[k];
  if (L.suspendRun && /^(NLS|24H)/.test(L.suspendRun.testId || '')) delete L.suspendRun;
}
// 集め直しが終わったら、翌年のシーズンを始める
export function checkRefund(st) {
  const S = st.sched;
  if (S?.state !== 'funding' || teamState(st).fund < FUND_GOAL) return false;
  S.state = 'season'; S.week = 0;
  return true;
}
