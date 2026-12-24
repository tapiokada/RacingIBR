// 第五部からのスケジュールの画面（週の行動・週の結果・ドイツ行き・失敗と翌年）。仕組みは src/data/schedule.js
// host：TownMode か NringFreeMode（kind = 'town' | 'nring'）。どちらも paused・dialog・session・hud を持つ
import { defeatedCount } from '../data/record.js';
import { el, Menu, panel } from '../ui/ui.js';
import { portraitStage } from '../ui/portrait.js';
import { fmtMoney, fmtTime, saveGame } from '../save.js';
import { hasLicense, testPassed, licState } from '../data/licenses.js';
import { storyPart, zeroDefeated } from '../data/storyparts.js';
import { teamState, FUND_GOAL } from '../data/team.js';
import {
  startSchedule, seasonOn, cfInfo, whereNow, deadlineWarn, weekLabel, weeksLeft, fixedAt, tripAt, weekActions, chooseAction, finishDrive, advanceWeek, checkRefund,
  ACTION_BY_ID, FIXED, TRIPS, PAY_WEEK, NLS2_WEEK, H24_WEEK, EVO_WEEKS, EVO_TUNE_MAX, NOA_MAX, PARTNER, twoClassNeed, evoRace, debtOf, cost86Left, EVO_DECIDE_WEEK, EVO_FULL, EVO_24H, FIN,
  weekYear, SUZUKA_WEEK, SUZUKA_RACE, SUZUKA_BONUS, NOA_CF, noaJoined,
  GOALS, goalStatus, IC_WEEK, DPN_WEEK, PACE_GOAL, paceStatus,
  NOA_ACTION_BY_ID, noaWeekActions, setNoaAction, evoOptions, evoDelayWarn, evoForecast, EVO_TRIP, noaActOf, noaPts, tunePts, EVO_REL_MAX, evoDnf, noaActs, noaDefault, NOA_ENG, startNoaEng, hasEngineer, noaPop, NOA_DRIVE, noaDriveDue, noaWatchDue, noaRaceTrack, noaSkill, noaPrize, NOA_RACE_LAYOUT, tripNo,
} from '../data/schedule.js';
import { EVO_NAME, evoBonus } from '../data/schedule.js';
import { BMW_NAME } from './nrcars.js';
import { buildSpec } from '../physics/spec.js';
import { raceCar, RACE_CAR_ID, PARTS as RACE_PARTS, RACE_KIT } from '../data/racecar.js';
import { CARS } from '../data/cars.js';
import { tuneCompare, POWER_STEPS, TUNE_DIRS, TUNE_COST, tuneDue, chooseTune, tuneOf, tuneText, tuneDiscount } from '../data/tune86.js';
import { SUZUKA_PRE, suzukaAfter, NOA_ENTRY, NOA_ENGINEER, NOA_DRIVE_SCENE } from '../data/season_scenes.js';
// 街・北コースのモードは nringfree.js が登録する（import すると循環して、読み込みの順が崩れる）
let M = null;
export function registerScheduleModes(modes) { M = modes; }

const hasLic = (st) => (id) => hasLicense(st, id);
// シーズンの初めに払った分（12月の車両・諸経費）を一度だけ知らせる
const S0start = (st) => { const S = st.sched, l = S?.startPay; if (!l?.length) return ''; delete S.startPay; return l.join('　'); };
const kindOf = (host) => (host instanceof M.NringFreeMode ? 'nring' : 'town');
const dateText = (S, w = S.week) => `${weekYear(S.year, w)}年${weekLabel(w)}`;
const fixedName = (S, F) => `${F.name}${F.date && S.year === 1 ? `（${F.date}）` : ''}`;

// 主な目的は2つ（スケジュールの画面・シーズンの始まり）
// ① ライセンス：達成 ✓、いちばん近い未達成 ▶（期日まであと何週と説明）、その先は名前と期日だけ
function goalsBlock(st) {
  const S = st.sched;
  const rows = goalStatus(st).map(({ g, done, left, next }) => el('div', { class: 'goal' + (done ? ' done' : next ? ' next' : '') },
    `${done ? '✓' : next ? '▶' : '・'} ${g.name}`,
    done ? null : el('span', { class: 'goal-due' }, next ? `　${dateText(S, g.by)}の終わりまで${left <= 0 ? '（今週まで）' : `（あと ${left} 週）`}` : `　${weekLabel(g.by)}`),
    next ? el('div', { class: 'goal-note' }, g.note + (g.by <= DPN_WEEK ? '。取れなければシーズン終了' : '')) : null));
  return el('div', { class: 'team-note goals' }, el('b', {}, '目的① ニュル24時間に出るためのライセンス'), ...rows);
}
// ② タイム：クラス優勝車の平均ラップ（ニュル 10分30秒）と、そこへ届く目安（筑波・富士・鈴鹿の平均ラップ）
const lapS = (t) => (t >= 60 ? fmtTime(t).replace(/\.000$/, '') : t.toFixed(3));
function paceBlock(st) {
  const rows = paceStatus(st).map(({ t, avg, best, done, gap }) => el('div', { class: 'goal pace' + (done ? ' done' : '') },
    `${done ? '✓' : '・'} ${t.name} ${lapS(t.target)}`,
    el('span', { class: 'goal-due' }, avg == null ? `　平均 —${best != null ? `（ベスト ${fmtTime(best)}）` : '（走行会・サーキットレースで3周以上）'}`
      : `　平均 ${fmtTime(avg)}（${gap <= 0 ? '達成' : `あと ${gap.toFixed(3)} 秒`}）${best != null ? `　ベスト ${fmtTime(best)}` : ''}`)));
  return el('div', { class: 'team-note goals' }, el('b', {}, `目的② タイム：${PACE_GOAL.name} 1周 ${lapS(PACE_GOAL.target)}（クラス優勝車の平均）`),
    el('div', { class: 'hint' }, 'ドライバーの腕とチューニングで。目安の平均ラップ：'), ...rows);
}
// 12月からの目的（シーズンの初めに一度。前のセーブは次にスケジュールを開いたとき）
const GOALS_TEXT = [
  '主な目的は2つだ。',
  '① ニュル24時間に出るためのライセンス。2回目のドイツまでに国際C。2月末までに DMSB を取得しないと、NLS には出場できない。その時点で、今年の挑戦は終わりだ。特に DMSB は、ほとんど一発で取得しなければいけない。',
  '② ドライバーの腕とチューニングで、タイムを上げること。クラス優勝車の平均ラップは、ニュル24時間コース1周10分30秒。そこへ届く目安として、平均で筑波1分7秒、富士2分8秒、鈴鹿2分33秒のペースを目指す。',
  '資金はめどがついたとはいえ、車両の熟成、ドライバーの習熟も並行して進めていかなければいけない。',
];
function goalsScene(g, host, next) {
  const st = g.story; st.sched.goalsSeen = true; saveGame(st);
  return notice(g, host, '12月からの目的', [
    ...GOALS_TEXT.map((t) => el('div', { class: 'enc-line' }, t)),
    goalsBlock(st), paceBlock(st),
    el('div', { class: 'hint' }, 'ポーズメニューの「スケジュール」に、いつでも出ています'),
  ], ['kakeru', 'b'], next);
}

// 立ち絵つきの知らせ（OK で閉じる）。who：[id, face]
function notice(g, host, title, children, who, onClose, items = null) {
  const s = host.session;
  host.paused = true; s.controlsEnabled = false; s.frozen = true;
  const box = panel(title, ...children);
  const dlg = el('div', { class: 'screen dialog result' + (who ? ' eq-scene' : '') }, who ? portraitStage(who[0], who[1]) : null, box);
  g.ui.appendChild(dlg);
  host.dialog = dlg;
  const close = () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); host.dialog = null; host.paused = false; s.controlsEnabled = true; s.frozen = false; host.poiCool = 0.5; onClose && onClose(); };
  const menu = new Menu(g, (items || [{ label: 'OK' }]).map((it) => ({ ...it, action: () => { close(); it.action && it.action(); } })), { onBack: close });
  box.appendChild(menu.root);
  g.audio.beep(880, 0.15, 0.12);
  return true;
}
const line = (who, text) => el('div', { class: 'noa-line' + (who === 'ノア' ? '' : who === 'ゼロ' ? ' zero-line' : ' karma-line') }, `${who}「${text}」`); // ノアはピンク、ゼロは紫、ほかは青

// 場所が違えば移動（日本の週に北コースにいる・ドイツの週に街にいる）
function moveIfNeeded(g, host, message, home = false) {
  const st = g.story, where = whereNow(st), kind = kindOf(host);
  if (home && kind === 'nring') { host.leaving = true; host.session.controlsEnabled = false; g.transition(() => g.setMode(new M.TownMode(g, { area: 'west', message: message || '帰国しました' })), 450); return true; }
  if (where === 'de' && kind === 'town') { host.leaving = true; host.session.controlsEnabled = false; g.transition(() => g.setMode(new M.NringFreeMode(g, { pose: M.nringStartPose(), message: message || 'ニュルブルクリンク' })), 450); return true; }
  if (where === 'jp' && kind === 'nring' && seasonOn(st)) { host.leaving = true; host.session.controlsEnabled = false; g.transition(() => g.setMode(new M.TownMode(g, { area: 'west', message: message || '帰国しました' })), 450); return true; }
  return false;
}

// 街・北コースに入ったときの知らせ（出したら true）。next：閉じたあとに続ける知らせ
export function scheduleNotices(g, host, next = () => {}) {
  const st = g.story;
  if (host.dialog) return false;
  // 第五部の始まり：スケジュールの解放
  if (storyPart(st) >= 5 && startSchedule(st)) {
    saveGame(st);
    return notice(g, host, 'スケジュール — ニュル24時間まで', [
      el('div', { class: 'reward' }, `${weekLabel(0)}　本戦（${weekLabel(H24_WEEK)}）まで あと ${H24_WEEK} 週`),
      line('カルマ', '残りは半年を切りました。ここからは一週ずつ、何をするか決めて動きます。全部はできません。順番を間違えたら、5月に間に合わない'),
      el('div', { class: 'hint' }, '1週ごとに行動を1つ選ぶ（ポーズメニューの「スケジュール」）：公式レース・ライセンス試験・スポンサー営業・クラウドファンディング・エボの製作。鈴鹿のあとは、ノアの行動も毎週1つ'),
      el('div', { class: 'hint' }, `${weekLabel(SUZUKA_WEEK)}：${FIXED[SUZUKA_WEEK].name}（国内の最後の大きな試金石）`),
      el('div', { class: 'hint' }, `ドイツ行き：${TRIPS.map((t) => `${weekLabel(t.from)}${t.to > t.from ? `〜${weekLabel(t.to)}` : ''}（${t.what}）`).join('／')}`),
      el('div', { class: 'hint' }, `参戦資金の使い道（使うごとに減る）：12月の初めにベースのレース車両 ${fmtMoney(FIN.car)}、月末のチューン 1回 ${fmtMoney(1000000)}、毎月の諸経費（12〜2月 ${fmtMoney(FIN.miscJp)}・3〜5月 ${fmtMoney(FIN.miscDe)}）、${weekLabel(FIN.lucasWeek)}の出発にルーカスとの契約・渡航・滞在費 ${fmtMoney(FIN.lucas)}。払えないと、払い終わるまで週の行動は資金集めだけ`),
      ...((x) => (x ? [el('div', { class: 'reward' }, x)] : []))(S0start(st)),
      el('div', { class: 'hint' }, `ノアのランエボも出す2クラス出場（鈴鹿のあとに話が出る）：${weekLabel(EVO_DECIDE_WEEK)}の終わりに「2台で出る／24時間だけ／出ない」を選ぶ。86 の残りの費用とは別に、エボの契約・渡航 ${fmtMoney(EVO_TRIP)}と残りの製作費が要る。NLS 第2戦（${weekLabel(NLS2_WEEK)}）までにエボの製作（${EVO_WEEKS}週。カケルとノアのどちらでも進められる）`),
    ], ['karma', 'b'], () => goalsScene(g, host, next));
  }
  const S = st.sched;
  if (!S) return false;
  // 翌年：参戦資金を集め直した
  if (checkRefund(st)) {
    saveGame(st);
    return notice(g, host, `${S.year}年目のシーズン`, [
      el('div', { class: 'reward' }, `参戦資金 ${fmtMoney(teamState(st).fund)}　— ${weekLabel(0)}から、もう一度`),
      line('カルマ', '集まりました。今度は、去年の失敗を繰り返しません。12月から、もう一回です'),
      ...((x) => (x ? [el('div', { class: 'hint' }, x)] : []))(S0start(st)),
    ], ['karma', 'a'], () => { if (!moveIfNeeded(g, host)) next(); });
  }
  if (!seasonOn(st)) return false;
  if (!S.goalsSeen && S.week < H24_WEEK) return goalsScene(g, host, () => { if (!scheduleNotices(g, host, next)) next(); });
  if (hasLicense(st, '24H') && S.week >= H24_WEEK) { S.state = 'done'; saveGame(st); return false; }
  if (S.cur?.done) return endWeek(g, host, next);
  // ノアの参戦（鈴鹿の週の結果のあとに出す。そこで閉じたときの保険）
  if (S.noaCF && !S.noaCF.seen) { noaEntryScene(g, host, () => { if (!scheduleNotices(g, host, next)) next(); }); return true; }
  // エンジニア探し（S504。ノアの参戦の話のすぐあと。前のセーブで参戦の話を見ていたときも一度だけ）
  if (noaDriveDue(S)) { noaDriveScene(g, host, () => { if (!scheduleNotices(g, host, next)) next(); }); return true; }
  if (noaJoined(S) && !S.noaEng && (!S.noaCF || S.noaCF.seen)) { noaEngineerScene(g, host, () => { if (!scheduleNotices(g, host, next)) next(); }); return true; }
  // 月末：レース仕様の 86 をどの方向に煮詰めるか（翌月、カルマが仕上げる）
  if (tuneDue(S)) return tunePrompt(g, host, () => { if (!scheduleNotices(g, host, next)) next(); });
  if (moveIfNeeded(g, host)) return true;
  // 2回目のドイツ行き：ルーカスから24時間仕様の E30 を借りる／3回目：日本から送った 86 とエボが届く（北コースで乗れる）
  if (whereNow(st) === 'de' && kindOf(host) === 'nring' && tripNo(S.week) === 2 && !S.bmwSeen) {
    S.bmwSeen = true; saveGame(st);
    return notice(g, host, `${weekLabel(S.week)}　${BMW_NAME}`, [
      el('div', { class: 'enc-line' }, 'ガレージの奥に、白い E30 が待っていた。ゼッケン24。ロールケージ、レース用の足回りとブレーキ、2.5L に広げた4気筒。ルーカスの父が、ニュル24時間で走らせた車だ。'),
      line('ルーカス', '前に来たとき、約束しただろう。父の車だ。……北コースは、走れば走るほど教えてくれる。この車なら、なおさらだ'),
      el('div', { class: 'hint' }, `2回目のドイツの週は、北コースのフリー走行でこの E30 に乗れる（借り物。T13 の駐車場の「乗る車」で自分の車と切り替え）。ニュル走行適性試験（N-01〜11）も、この E30 で受ける（DMSB Permit からは GR86 レース仕様）`),
    ], ['lucas', 'a'], () => { if (!scheduleNotices(g, host, next)) next(); });
  }
  if (whereNow(st) === 'de' && kindOf(host) === 'nring' && tripNo(S.week) === 3 && !S.shipSeen) {
    S.shipSeen = true; saveGame(st);
    return notice(g, host, `${weekLabel(S.week)}　長期遠征`, [
      el('div', { class: 'enc-line' }, '3月から5月まで、ニュルブルクに腰を据える。日本から送ったコンテナが、パートナーのガレージに届いた。白い 86 と、薄いピンクのエボ。'),
      line('カルマ', '2台とも、無事に着きました。……ここからは、この子たちと一緒です'),
      el('div', { class: 'hint' }, '3回目のドイツの週は、北コースのフリー走行で 86（レース仕様）とノアのエボに乗れる（T13 の駐車場の「乗る車」で切り替え）'),
    ], ['karma', 'a'], () => { if (!scheduleNotices(g, host, next)) next(); });
  }
  const F = fixedAt(S.week);
  // 12月第2週：鈴鹿の1時間耐久（本文を一度だけ自動で。あとにしても、スケジュールから始められる）
  if (F?.id === 'suzuka' && !S.cur && !S.results.suzukaRead) { S.results.suzukaRead = true; saveGame(st); suzukaIntro(g, host, next); return true; }
  // ドイツの固定の週：着いたら知らせる
  if (F && !S.cur && whereNow(st) === 'de') {
    chooseAction(st, F.id);
    saveGame(st);
    if (F.id === 'scout') return notice(g, host, `${weekLabel(S.week)}　${F.name}`, [
      el('div', { class: 'enc-line' }, `ニュルブルクの村はずれ、${PARTNER}のガレージ。オーナーのマティアス・ケルナーは、カルマの見せたノートを最後までめくってから、黙って右手を出した。`),
      line('カルマ', 'ピットの段取りも、パーツの手配も、ここでお願いできます。……カケルさん、せっかく来たんです。北コースを一周、見てきてください'),
      el('div', { class: 'hint' }, '今週は北コースを自由に走れる。ポーズメニューの「スケジュール」で週を終えると帰国'),
      el('div', { class: 'enc-line' }, 'ガレージには、メッセージだけでやり取りしてきたルーカス・ハルトマンも来ていた。E30 の話、北コースの話、父の話。気づけば、夜までしゃべっていた。'),
    ], ['karma', 'a'], next);
    return notice(g, host, `${weekLabel(S.week)}　${F.name}`, [
      el('div', { class: 'hint' }, F.sub),
      line('カルマ', F.id === 'h24' ? 'ここまで来ました。あとは、24時間、無事に帰ってきてください' : '今週はレースです。ポーズメニューのライセンスセンターから、決勝へ'),
    ], ['karma', F.id === 'h24' ? 'b' : 'a'], next);
  }
  return false;
}

// 週を終える：結果を見せて次の週へ（場所が変われば移動）
function endWeek(g, host, next = () => {}) {
  const st = g.story, S = st.sched, w = S.week, id = S.cur?.action;
  if (id === 'suzuka' && S.results.suzuka && !S.results.suzuka.seen) return suzukaAfterScene(g, host, next);
  // ノアがレースに出る週：観戦するか、結果だけ見るか（街にいるときだけ。ほかは結果だけ）
  if (noaWatchDue(st) && kindOf(host) === 'town' && host.session?.player) return noaWatchPrompt(g, host, next);
  // 2月第4週の終わり：エボの参戦を選ぶ（A6）
  if (w === EVO_DECIDE_WEEK && S.twoClass == null && noaJoined(S) && S.evoPick == null) return evoChoiceScene(g, host, next);
  const name = ACTION_BY_ID[id]?.name || FIXED[w]?.name || '—';
  const lines = [...(S.cur?.lines || []), ...finishDrive(st)];
  const fund = S.cur?.lines?.fund || 0, money = S.cur?.lines?.money || 0; // money：所持金から払った分（テスト走行日・予備エンジン。第5段階 #38）
  const r = advanceWeek(st);
  saveGame(st);
  const T = teamState(st), noaLines = r.noa?.lines || [], rest = r.lines.filter((l) => !noaLines.includes(l) && !(w === NLS2_WEEK && S.results?.nls2Evo && l.startsWith(`${EVO_NAME}・NLS 第2戦`))); // NLS 第2戦のエボの結果はカードに（#21）
  if (r.fail && r.stage) {
    return notice(g, host, `${weekLabel(w)}　シーズン終了 → 翌年へ`, [
      el('div', { class: 'lic-result ng' }, `${r.stage.name}で止まった`),
      el('div', { class: 'hint warn' }, r.fail),
      line('カルマ', `悔しいですね。……でも、全部やり直しじゃありません。来年、${weekLabel(r.stage.from)}から、${r.stage.name}にもう一度行きましょう`),
      ...r.lines.map((l) => el('div', { class: 'hint' + (l.startsWith('⚠') ? ' warn' : '') }, l)),
      el('div', { class: 'hint' }, `難易度 スタンダード：ライセンス・エボ・ノアの練習・前の段階の記録は残る（再エントリー費 ${fmtMoney(r.stage.entry)}）`),
      el('div', { class: 'reward' }, `参戦資金 ${fmtMoney(T.fund)}`),
    ], ['karma', 'b'], () => { if (!moveIfNeeded(g, host, `${S.year}年目　${weekLabel(S.week)}`)) { if (!scheduleNotices(g, host, next)) next(); } });
  }
  if (r.fail) {
    return notice(g, host, `${weekLabel(w)}　シーズン終了`, [
      el('div', { class: 'lic-result ng' }, 'ニュル24時間に届かなかった'),
      el('div', { class: 'hint warn' }, r.fail),
      line('カルマ', 'お金は、ほとんど残っていません。……でも、ライセンスも、車も、ちゃんと残ってます。もう一年、集めるところからやり直しましょう'),
      el('div', { class: 'hint' }, `翌年に持ち越し：参戦資金を ${fmtMoney(FUND_GOAL)} まで集め直すと（スポンサー・クラウドファンディング）、${weekLabel(0)}からもう一度。国際C-C・走行適性・DMSB Permit は残り、NLS・24時間は走り直し`),
      el('div', { class: 'reward' }, `参戦資金 ${fmtMoney(T.fund)} / ${fmtMoney(FUND_GOAL)}`),
    ], ['karma', 'b'], () => { if (!moveIfNeeded(g, host, '帰国しました', true)) next(); });
  }
  const box = [
    el('div', { class: 'team-note' }, el('b', {}, `${weekLabel(w)}：${name}`), ...(lines.length ? lines : ['（記録なし）']).map((l) => el('div', { class: 'hint' + (l.startsWith('⚠') ? ' warn' : '') }, l))),
    noaLines.length ? el('div', { class: 'team-note' }, el('b', {}, noaLines[0]), ...noaLines.slice(1).map((l) => el('div', { class: 'hint' }, l))) : null,
    rest.length ? el('div', { class: 'team-note' }, ...rest.map((l) => el('div', { class: 'hint' + (l.startsWith('⚠') ? ' warn' : '') }, l))) : null,
    el('div', { class: 'reward' }, `参戦資金 ${fund ? `${fund > 0 ? '+' : '−'}${fmtMoney(Math.abs(fund))} → ` : ''}${fmtMoney(T.fund)}${money ? `　所持金 −${fmtMoney(-money)} → ${fmtMoney(st.money)}` : ''}`),
  ];
  // NLS 第2戦の結果カード（第5段階 #21）：2台の結果を並べる（以前は週の結果の1行だけ）
  if (w === NLS2_WEEK && S.results?.nls2Evo) box.splice(1, 0, nls2Card(st, S.results.nls2Evo));
  if (r.done) box.push(el('div', { class: 'hint' }, 'シーズン終了。お疲れさまでした'));
  else box.push(el('div', { class: 'hint' }, `次は ${dateText(S)}${tripAt(S.week) ? `（${tripAt(S.week).name}）` : ''}　本戦まで あと ${weeksLeft(st)} 週${fixedAt(S.week) ? `　— ${fixedAt(S.week).name}` : ''}`));
  const warn = lines.some((l) => l.startsWith('⚠')) || r.lines.some((l) => l.startsWith('⚠'));
  const sp = weekSpeaker(st, id, r, warn, lines);
  const cont = () => { if (!moveIfNeeded(g, host, r.to === 'de' ? `${tripAt(S.week)?.name || 'ドイツ'}` : '帰国しました')) { if (!scheduleNotices(g, host, next)) next(); } };
  const noaSay = r.noa?.say && sp.id !== 'noa' ? line('ノア', r.noa.say) : null; // ノアの行動で良いこと・悪いことがあった週は、ノアもひとこと
  return notice(g, host, '週の結果', [...box, noaSay, sp.pre ? line(...sp.pre) : null, line(sp.name, sp.text)], [sp.id, sp.face], () => {
    if (S.noaCF && !S.noaCF.seen) noaEntryScene(g, host, cont); // 鈴鹿の週を終えたとき：ノアの参戦（ドイツへ発つ前に）
    else if (noaDriveDue(S)) noaDriveScene(g, host, cont); // 1月第3週を終えたとき：鬼気迫るノア
    else cont();
  });
}
// NLS 第2戦の結果カード（#21）：86（SP3・ライセンスの NLS-02 の記録）とエボ（SP3T・自動計算）
function nls2Card(st, E) {
  const L = licState(st).tests?.['NLS-02'], me = L?.best ?? null, bn = evoBonus(E);
  const pos = (p, n) => (p ? `P${p}<small>/${n}</small>` : 'リタイア');
  const card = el('div', { class: 'team-note nls2-card' },
    el('b', {}, 'NLS 第2戦 — TEAM OVERTAKE の結果'),
    el('div', { class: 'lic-result ' + (E.pos && E.pos <= 3 ? 'ok' : ''), html: `エボ ${pos(E.pos, E.classN)}` }),
    el('div', { class: 'hint' }, `SP3　#86 GR86（カケル／ゼロ）：${me != null ? `クラス ${me}位` : '—'}${me != null && me <= 3 ? '　表彰台' : ''}`),
    el('div', { class: 'hint' }, `SP3T　${EVO_NAME}（白鷺ノア／天城カナタ）：${E.pos ? `クラス ${E.classN}台中 ${E.pos}位${E.pos <= 3 ? '　表彰台！' : ''}` : 'リタイア'}`),
    el('div', { class: 'hint' }, bn ? `エボの賞金・支援者のボーナス +${fmtMoney(bn)}（参戦資金）` : 'ボーナスなし'));
  return card;
}

// 週の結果で話す人：その週の行動をした人（レース・試験・営業はカケル、練習はノア、製作・広報はカルマ）
// 警告・ドイツ行き・帰国・出発前の念押しはカルマ（weekRemark）
const SPEAKER_NAME = { kakeru: 'カケル', karma: 'カルマ', noa: 'ノア', zero: 'ゼロ' };
function weekSpeaker(st, id, r, warn, lines) {
  const S = st.sched, karma = { id: 'karma', face: warn ? 'b' : 'a', text: weekRemark(st, r, warn) };
  let who = null;
  if (!warn && r.from === r.to && !(S.week === EVO_DECIDE_WEEK && S.twoClass == null)) {
    if (r.noa?.say && !['race', 'suzuka'].includes(id)) return { id: 'noa', face: 'b', text: r.noa.say, name: 'ノア' };
    const pos = +((lines.join(' ').match(/レース (\d+)位/) || [])[1] || 0);
    // 優勝：相棒のゼロが一緒に喜ぶ（カケルのひとことのあとに、ゼロの立ち絵とひとこと）
    const R = S.results.suzuka;
    if (id === 'suzuka' && R) who = R.pos === 1 ? { id: 'zero', face: 'b', pre: ['カケル', '勝ったぞ。……春に、ニュルで会おう、だってさ'], text: '約束、また増えちゃったね。……おめでとう、カケル' } : { id: 'kakeru', face: 'a', text: R.pos ? '足りなかったものは、データに残ってる。三ヶ月で埋める' : '止まった理由は、ニュルで役に立つ。……そう思うしかない' };
    else if (id === 'race' && pos === 1 && zeroDefeated(st)) who = { id: 'zero', face: 'b', pre: ['カケル', '勝ってきた。……スポンサーの人たち、喜んでくれるといいけどな'], text: 'おめでとう。……最後の二周、あたしも息止めてた。スポンサーの人より、あたしのほうが喜んでるよ' };
    else if (id === 'race') who = pos && pos <= 3 ? { id: 'kakeru', face: 'b', text: pos === 1 ? '勝ってきた。……スポンサーの人たち、喜んでくれるといいけどな' : '表彰台は取った。次は真ん中だ' } : { id: 'kakeru', face: 'a', text: pos ? `${pos}位。……足りないところは、もう分かってる` : 'リタイアだ。悪い。次で取り返す' };
    else if (id === 'license' || id === 'license_de') who = { id: 'kakeru', face: 'a', text: id === 'license_de' ? '北コースは、一周ごとに違う顔をしてる。……でも、だいぶ読めてきた' : '今週の試験は終わりだ。教官、相変わらず容赦ないな' };
    else if (id === 'sales') who = { id: 'kakeru', face: 'b', text: '営業回り、終わった。頭下げるのも、走るのと同じくらい大事な仕事だな' };
    else if (id === 'practice') who = { id: 'noa', face: 'b', text: '北コース、だいぶ覚えた。次はもっと奥まで突っ込める' };
    else if (id === 'evo') who = { id: 'karma', face: 'a', text: S.evo.build >= EVO_WEEKS && S.evo.tune === 0 ? 'エボ、完成です！ ノアさん、きっと喜びますよ' : S.evo.build < EVO_WEEKS ? `エボ、${S.evo.build}/${EVO_WEEKS}まで来ました。あと少しです` : '熟成、進めました。これで24時間、もっと安心して走れます' };
    else if (id === 'cf' && S.noaCF && !S.noaCF.closed && S.week <= PAY_WEEK) who = { id: 'noa', face: 'b', text: '手伝ってくれて、ありがと。……コメント、全部読んでる。一人ずつ、ちゃんと' };
    else if (id === 'cf') who = { id: 'karma', face: 'a', text: '支援してくれる人、また増えました。コメントも全部読んでます' };
  }
  const W = who || karma;
  return { ...W, name: SPEAKER_NAME[W.id] };
}
function weekRemark(st, r, warn) {
  const S = st.sched;
  if (warn) return '……仕方ありません。次の週に切り替えましょう';
  if (r.to === 'de' && r.from === 'jp') return 'パスポート、持ちました？ ニュルへ行きます';
  if (r.to === 'jp' && r.from === 'de') return 'ただいま、池袋。時差ボケしてる暇はありませんよ';
  if (S.week === EVO_DECIDE_WEEK && S.twoClass == null) return `今週の終わりに、エボで出るか決めます。契約・渡航 ${fmtMoney(EVO_TRIP)}と、残りの製作費が要ります`;
  if (evoDelayWarn(st)) return `エボ、まだ ${EVO_WEEKS - S.evo.build} 週ぶん残ってます。${S.evoOnly24 ? '24時間' : 'NLS 第2戦'}までに仕上げないと`;
  return `次の週です。本戦まで、あと ${weeksLeft(st)} 週`;
}

// ポーズメニューの項目（第五部から）
export function scheduleMenuItem(g, host, closeMenu) {
  const st = g.story, S = st.sched;
  if (!S || S.state === 'done') return [];
  if (S.state === 'funding') return [{
    label: `スケジュール：${S.year}年目に向けて資金集め`, sub: `参戦資金 ${fmtMoney(teamState(st).fund)} / ${fmtMoney(FUND_GOAL)}（集まると ${weekLabel(0)} から。スポンサー・クラウドファンディングは第四部と同じ）`,
    action: () => { closeMenu(); host.paused = false; },
  }];
  const A = ACTION_BY_ID[S.cur?.action] || (S.cur && FIXED[S.week]);
  return [{
    label: `スケジュール：${dateText(S)}${A ? `　${A.name}` : '　行動を選ぶ'}`,
    sub: `本戦まで あと ${weeksLeft(st)} 週（${whereNow(st) === 'de' ? 'ドイツ・ニュルブルク' : '日本'}）　${A ? '週を終える・今週の予定' : '今週の行動を1つ選ぶ'}`,
    action: () => { closeMenu(); openWeek(g, host); },
  }];
}

// エボの仕上がり（1本のゲージ）と24時間の予想（A8）
function evoGauge(S) {
  if (!noaJoined(S)) return null;
  const F = evoForecast(S), max = 4 + tunePts(EVO_TUNE_MAX) + noaPts(NOA_MAX) + NOA_ENG.score, pct = Math.round(Math.max(0, Math.min(1, F.score / max)) * 100);
  return el('div', { class: 'team-note wk-evo' },
    el('b', {}, `エボの仕上がり ${pct}%`),
    el('div', { class: 'wk-bar' }, el('i', { style: `width:${pct}%` })),
    el('div', { class: 'hint' }, `製作 ${Math.min(S.evo.build, EVO_WEEKS)}/${EVO_WEEKS}・熟成（速さ）${S.evo.tune}/${EVO_TUNE_MAX}・耐久テスト（信頼性）${S.evo.rel || 0}/${EVO_REL_MAX}・ノアの練習 ${S.noa}/${NOA_MAX}${hasEngineer(S) ? `・${NOA_ENG.short}さん` : ''}${S.spare ? '・予備エンジン' : ''}`),
    el('div', { class: 'hint' }, S.twoClass === false ? 'エボは出ない（1クラス）' : `24時間の予想（いまの仕上がりのまま${S.evoOnly24 ? '・24時間だけ' : ''}）：${F.pos ? `${F.pos}位前後` : '—'}・リタイア ${Math.round(F.dnf * 100)}%・クラス優勝 ${Math.round(F.win * 100)}%`));
}
// 今週の画面（A8）：左に行動（カケル・ノア → 「この週を実行」）、右に目的・残り週・資金・エボ
export function openWeek(g, host) {
  const st = g.story, S = st.sched, T = teamState(st), kind = kindOf(host);
  host.paused = true;
  const back = () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); host.paused = false; };
  const reopen = () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); openWeek(g, host); };
  const upcoming = [];
  for (let w = S.week + 1; w <= H24_WEEK && upcoming.length < 6; w++) {
    const F = fixedAt(w), t = tripAt(w), t0 = tripAt(w - 1);
    if (F) upcoming.push(`${weekLabel(w)}：${fixedName(S, F)}`);
    else if (t && t !== t0) upcoming.push(`${weekLabel(w)}：${t.name}の出発${w === FIN.lucasWeek ? `（ルーカスとの契約・渡航・滞在費 ${fmtMoney(FIN.lucas)}）` : ''}`);
    else if (!t && t0) upcoming.push(`${weekLabel(w)}：帰国`);
  }
  const need = twoClassNeed(S);
  const two = S.twoClass == null ? `2クラス出場：${weekLabel(EVO_DECIDE_WEEK)}の終わりに選ぶ。2台・24時間だけ どちらも ${fmtMoney(need)}（86 の残り＋エボの契約・渡航＋残りの製作。あと ${fmtMoney(Math.max(0, need - T.fund))}）`
    : S.twoClass ? `2クラス出場（86・エボ${S.evoOnly24 ? '・エボは24時間だけ' : ''}）　エボ：${S.evo.build >= EVO_WEEKS ? `完成・熟成 ${S.evo.tune}/${EVO_TUNE_MAX}` : `製作 ${S.evo.build}/${EVO_WEEKS}（期限 ${weekLabel(S.evoOnly24 ? H24_WEEK : NLS2_WEEK)}）`}` : '1クラス出場（86）';
  // チームの細かい状況は「チームの状況と予定」へ
  const team = [
    el('div', { class: 'hint' }, `参戦資金 ${fmtMoney(T.fund)}（86 のこれからの費用 ${fmtMoney(cost86Left(S, S.week + 1))}）`),
    el('div', { class: 'hint' }, two),
    S.noaCF ? el('div', { class: 'hint' }, `ノアの${cfInfo(S).title}：${S.noaCF.backers}人 ${fmtMoney(S.noaCF.raised)} / ${fmtMoney(cfInfo(S).target)}${S.noaCF.closed ? '（終了）' : `（${weekLabel(PAY_WEEK)}の出発前に締める。広報の週は手伝える）`}`) : null,
    el('div', { class: 'hint' }, `86 のチューン：${tuneText(tuneOf(st))}（月末に方向を選ぶ）`),
    upcoming.length ? el('div', { class: 'team-note' }, el('b', {}, 'これからの予定'), ...upcoming.map((u) => el('div', { class: 'hint' }, u))) : null,
    paceBlock(st),
  ];
  const left = weeksLeft(st), pctW = Math.round((S.week / H24_WEEK) * 100);
  const delay = evoDelayWarn(st);
  const info = [
    el('div', { class: 'reward' }, `${dateText(S)}　${whereNow(st) === 'de' ? 'ドイツ' : '日本'}`),
    el('div', { class: 'team-note' }, el('b', {}, `本戦（${weekLabel(H24_WEEK)}）まで あと ${left} 週`), el('div', { class: 'wk-bar' }, el('i', { style: `width:${pctW}%` })), upcoming.length ? el('div', { class: 'hint' }, `次の予定：${upcoming[0]}`) : null),
    goalsBlock(st),
    el('div', { class: 'team-note' }, el('b', {}, `参戦資金 ${fmtMoney(T.fund)}`), el('div', { class: 'hint' }, `86 のこれからの費用 ${fmtMoney(cost86Left(S, S.week + 1))}　${S.twoClass == null ? `エボ：${weekLabel(EVO_DECIDE_WEEK)}の終わりに選ぶ` : S.twoClass ? `エボ出場${S.evoOnly24 ? '（24時間だけ）' : ''}` : 'エボは出ない'}`)),
    evoGauge(S),
    debtOf(S) ? el('div', { class: 'hint warn' }, `⚠ 未払い ${fmtMoney(debtOf(S))}（${S.debt.map((d) => d.name).join('・')}）：払い終わるまで、週の行動は資金集めだけ`) : null,
    deadlineWarn(st) ? el('div', { class: 'hint warn' }, `⚠ ${deadlineWarn(st)}`) : null,
    delay ? el('div', { class: 'hint warn' }, `⚠ ${delay}`) : null,
  ];
  const items = [];
  const F = fixedAt(S.week), cur = S.cur;
  const noaItem = () => {
    if (!noaActs(S) || cur?.done) return;
    const N = NOA_ACTION_BY_ID[S.noaAct], auto = NOA_ACTION_BY_ID[noaActOf(st)];
    items.push({ label: `ノア：${N ? N.name : `${auto.name}（おまかせ）`}`, sub: N ? '変える（週を終えたときに結果）' : '選ばなければ、ノアが自分で決める（出場が決まっていてエボの製作が遅れていれば、製作を優先）', action: () => { menu.destroy(); dlg.remove(); openNoaWeek(g, host); } });
  };
  const startDrive = (id) => {
    back();
    const A = ACTION_BY_ID[id] || F;
    if (['license', 'license_de'].includes(id) || A?.tests) { host.openLicense({}); return; }
    if (id === 'race') { host.openRaces(); return; }
    if (id === 'suzuka') { suzukaEntry(g, host); return; }
    host.hud?.flash(A.name, 2, 'ポーズメニューの「スケジュール」で週を終える');
  };
  if (cur) {
    const A = ACTION_BY_ID[cur.action] || F;
    noaItem();
    if (A?.stages || A?.tests) items.push({ label: 'ライセンスセンターへ', sub: A.tests ? `${A.tests.join('・')}` : `この週は ${A.stages.join('・')} の試験を受けられる`, action: () => startDrive(cur.action) });
    if (cur.action === 'suzuka' && !S.results.suzuka && kind === 'town') items.push({ label: `${F.name}へ（エントリー）`, sub: '決勝が終わると週が終わる', action: () => startDrive('suzuka') });
    if (cur.action === 'race' && kind === 'town') items.push({ label: 'サーキットレースを選ぶ', sub: 'レースが終わると週が終わる', action: () => startDrive('race') });
    const must = F?.tests && !F.tests.every((id) => testPassed(st, id));
    items.push({
      label: '週を終える', sub: cur.action === 'suzuka' && !S.results.suzuka ? `⚠ ${F.name}にまだ出ていません。このまま週を終えると、出走しないまま次の週へ` : must ? `⚠ ${F.name}をまだ終えていません。このまま週を終えるとシーズン終了（翌年に持ち越し）` : `${A?.name || ''}を終えて次の週（${weekLabel(Math.min(S.week + 1, H24_WEEK))}）へ`,
      action: () => { back(); S.cur.done = true; endWeek(g, host); },
    });
  } else if (F?.id === 'suzuka') {
    items.push({ label: F.name, sub: F.sub, action: () => { back(); suzukaIntro(g, host); } });
  } else if (F) {
    noaItem();
    items.push({ label: F.name, sub: F.sub, action: () => { chooseAction(st, F.id); saveGame(st); startDrive(F.id); } });
  } else {
    // カケルの行動を選ぶ（まだ実行しない）→ ノアの行動 →「この週を実行」
    const acts = weekActions(st);
    if (S.pick && !acts.find((x) => x.a.id === S.pick && x.ok)) delete S.pick;
    for (const { a, ok, why } of acts) items.push({ label: `${S.pick === a.id ? '● ' : ''}${a.name}`, disabled: !ok, sub: ok ? a.sub : why, action: () => { S.pick = a.id; reopen(); } });
    noaItem();
    const P = ACTION_BY_ID[S.pick];
    items.push({
      label: 'この週を実行', disabled: !P,
      sub: P ? `カケル：${P.name}${noaActs(S) ? `／ノア：${NOA_ACTION_BY_ID[noaActOf(st)].name}` : ''}${P.drive ? '（走る行動：終わったら「週を終える」）' : '（すぐに週の結果へ）'}` : 'まずカケルの行動を1つ選ぶ',
      action: () => {
        const id = S.pick; delete S.pick;
        const r = chooseAction(st, id, Math.random, hasLic(st));
        if (r.drive) { saveGame(st); startDrive(id); } else { back(); endWeek(g, host); }
      },
    });
  }
  items.push({ label: 'チームの状況と予定', sub: '資金・2クラス出場・ノアのクラウドファンディング・86 のチューン・これからの予定・タイムの目安', action: () => { menu.destroy(); dlg.remove(); notice(g, host, `チームの状況と予定（${dateText(S)}）`, team, ['karma', 'a'], () => openWeek(g, host)); } });
  items.push({ label: '戻る', action: back });
  const adv = weekAdvice(st);
  info.push(line('カルマ', adv.text));
  const leftBox = panel('スケジュール — 今週の行動');
  const rightBox = el('div', { class: 'panel wk-info' }, ...info);
  const dlg = el('div', { class: 'screen dialog result wk2' }, leftBox, rightBox);
  const menu = new Menu(g, items, { onBack: back });
  leftBox.appendChild(menu.root);
  g.ui.appendChild(dlg);
}

// エボの参戦を選ぶ（2月第4週の終わり。A6）
function evoChoiceScene(g, host, next) {
  const st = g.story, S = st.sched, opts = evoOptions(st);
  const fc = (only) => { const X = { ...S, evo: { ...S.evo, build: EVO_WEEKS }, evoOnly24: only }; const F = evoForecast(X); return `製作を終えて、熟成・練習がいまのままなら：24時間 ${F.pos ? `${F.pos}位前後` : '—'}・クラス優勝 ${Math.round(F.win * 100)}%・リタイア ${Math.round(F.dnf * 100)}%`; };
  const desc = { full: `NLS 第2戦（${weekLabel(NLS2_WEEK)}）から2台。${fc(false)}`, '24h': `NLS 第2戦は見送り、24時間だけ。準備の期間が短いぶん不利。${fc(true)}`, none: '86 の1クラスに集中する（お金はかからない）' };
  return notice(g, host, `${weekLabel(EVO_DECIDE_WEEK)}の終わり — エボの参戦`, [
    line('カルマ', 'ここで決めます。エボを出すなら、契約と渡航のお金を今週払います。……出せないものは、出せないと言ってください'),
    el('div', { class: 'hint' }, `参戦資金 ${fmtMoney(teamState(st).fund)}（86 の残りの費用 ${fmtMoney(cost86Left(S, EVO_DECIDE_WEEK + 1))}は別に残す）　エボ：製作 ${Math.min(S.evo.build, EVO_WEEKS)}/${EVO_WEEKS}・熟成 ${S.evo.tune}/${EVO_TUNE_MAX}・ノアの練習 ${S.noa}/${NOA_MAX}`),
    el('div', { class: 'hint' }, `出るなら：契約・渡航 ${fmtMoney(EVO_TRIP)}＋残りの製作 ${fmtMoney(opts[0].need - EVO_TRIP)}。NLS 第2戦までに製作が終わらなければ、24時間だけに切り替え`),
  ], ['karma', 'b'], null, opts.map((o) => ({ label: o.name, disabled: !o.ok, sub: o.ok ? desc[o.id] : `選べない：${o.why}`, action: () => { S.evoPick = o.id; saveGame(st); endWeek(g, host, next); } })));
}

// 今週の画面のカルマのひとこと（いちばん急ぐこと）。face：'a' 笑顔 / 'b' 真剣
function weekAdvice(st) {
  const S = st.sched, T = teamState(st), F = fixedAt(S.week), warn = deadlineWarn(st);
  if (S.cur) return { face: warn ? 'b' : 'a', text: warn ? 'この週で決まります。……落とせません' : '終わったら、週を締めてくださいね' };
  if (F?.id === 'suzuka') return { face: 'a', text: '今週は鈴鹿の1時間耐久です。国内の最後のレース。……今日は、自信ありますよ。私' };
  if (F) return { face: 'b', text: F.id === 'scout' ? '今週はドイツです。パートナーさんに会いに行きましょう' : `${F.name}の週です。準備はできてます` };
  if (warn) return { face: 'b', text: 'この週で決まります。……落とせません' };
  if (debtOf(S)) return { face: 'b', text: `未払いが ${fmtMoney(debtOf(S))}あります。……今週は、お金を集めましょう` };
  if (whereNow(st) === 'jp' && !hasLicense(st, 'IC') && S.week < PAY_WEEK) return { face: 'b', text: `まずは国際C-Cです。${weekLabel(IC_WEEK)}の終わりまでに取れないと、2回目のドイツで何も受けられません（あと ${IC_WEEK - S.week} 週）` };
  if (whereNow(st) === 'de' && !hasLicense(st, 'DPN')) return { face: 'b', text: 'ドイツにいるうちに、走行適性と Permit を。帰るまでに取れないと、NLS に出られません' };
  if (S.noaCF && !S.noaCF.closed && S.twoClass == null && T.fund < twoClassNeed(S)) return { face: 'a', text: `ノアさんのクラウドファンディング、${fmtMoney(S.noaCF.raised)}まで来ました。「広報」の週は、私たちも手伝えます` };
  if (S.twoClass == null && T.fund < twoClassNeed(S)) return { face: 'a', text: `2台で出るなら、${weekLabel(EVO_DECIDE_WEEK)}の終わりまでに あと ${fmtMoney(twoClassNeed(S) - T.fund)}。稼ぐ週を作りましょう` };
  if (S.twoClass && S.evo.build < EVO_WEEKS) return { face: 'a', text: `エボはあと ${EVO_WEEKS - S.evo.build} 週。${S.evoOnly24 ? `24時間（${weekLabel(H24_WEEK)}）` : `NLS 第2戦（${weekLabel(NLS2_WEEK)}）`}までに仕上げます` };
  if (S.twoClass && S.noa < NOA_MAX) return { face: 'a', text: 'ノアさん、もっと走りたいって言ってますよ' };
  return { face: 'a', text: `どうしますか、カケルさん。本戦まで、あと ${weeksLeft(st)} 週です` };
}

// レースの記録（logTeamEvent から）：シーズン中は「公式レース」の週のレースだけ支援金の対象。戻り値：{pay}
export function seasonEvent(st, ev) {
  if (!seasonOn(st)) return { pay: true };
  const S = st.sched;
  // 鈴鹿の1時間耐久（12月第2週）
  if (ev.kind === 'race' && S.cur?.action === 'suzuka' && !S.cur.done && ev.layout === SUZUKA_RACE.layout && ev.endu === SUZUKA_RACE.min) {
    S.cur.done = true; S.results.suzuka = { pos: ev.pos || null, n: ev.n, zero: !!ev.zero };
    S.cur.lines = [`${FIXED[SUZUKA_WEEK].name}：${ev.pos ? `クラス ${ev.n}台中 ${ev.pos}位${ev.pos === 1 ? '　クラス優勝！' : ''}` : 'リタイア'}（支援金はチームの知らせに）`];
    return { pay: true };
  }
  if (ev.kind === 'race' && S.cur?.action === 'race' && !S.cur.done) { S.cur.done = true; S.cur.lines = [`レース ${ev.pos ? `${ev.pos}位` : 'リタイア'}（支援金はチームの知らせに）`]; return { pay: true }; }
  return { pay: false };
}

// ニュル24時間のエボの結果（エンディングで一度だけ決める）
export function h24EvoResult(st) {
  const S = st.sched;
  if (!S?.twoClass) return null;
  S.results.h24Evo ||= evoRace(S, Math.random, 12, 24);
  return S.results.h24Evo;
}

// ---------------- 12月第2週：鈴鹿の1時間耐久 ----------------
// 本文の画面のあいだは街を止める（notice と同じ）
function holdHost(g, host) {
  const s = host.session;
  host.paused = true; s.controlsEnabled = false; s.frozen = true;
  return () => { g.input.pressed.clear(); host.dialog = null; host.paused = false; s.controlsEnabled = true; s.frozen = false; host.poiCool = 0.5; };
}
// レースの前の本文 → エントリー
async function suzukaIntro(g, host, next = () => {}) {
  const st = g.story, S = st.sched, F = FIXED[SUZUKA_WEEK];
  const { seasonScene } = await import('./story.js');
  const release = holdHost(g, host);
  host.dialog = seasonScene(g, SUZUKA_PRE, {
    info: [`${dateText(S, SUZUKA_WEEK)}　${F.name}`, `目的：${SUZUKA_PRE.objective}`, '何位でも先へ進む。クラス優勝なら、スポンサーから優勝ボーナス（参戦資金）', zeroDefeated(st) ? 'ピットの交代メニューで、ゼロと交代できる（ゼロの周回は早送り）' : ''].filter(Boolean),
    items: [
      { label: 'エントリーへ', sub: '参加費はスポンサー持ち。プラクティス・予選（省略可）→ 決勝1時間', action: () => { release(); if (!S.cur) chooseAction(st, 'suzuka'); saveGame(st); suzukaEntry(g, host); } },
      { label: 'あとにする', sub: 'ポーズメニューの「スケジュール」から始められる', action: () => { release(); next(); } },
    ],
    onBack: () => { release(); next(); },
  });
}
async function suzukaEntry(g, host) {
  const { openRaceEntry } = await import('./raceweekend.js');
  const P = host.session.player.car;
  host.paused = true;
  openRaceEntry(g, SUZUKA_RACE.layout, SUZUKA_RACE.min, {
    returnPos: { x: P.x, z: P.z, h: P.h, area: host.area }, townMode: M.TownMode,
    onCancel: () => { g.input.pressed.clear(); host.paused = false; },
    extra: { season: 'suzuka' }, title: `${FIXED[SUZUKA_WEEK].name} — エントリー（${weekLabel(SUZUKA_WEEK)}）`,
  });
}
// レースのあとの本文（クラス優勝／完走／リタイア）→ 週の結果
async function suzukaAfterScene(g, host, next) {
  const st = g.story, S = st.sched, R = S.results.suzuka, T = teamState(st);
  R.seen = true;
  if (R.pos === 1) {
    T.fund += SUZUKA_BONUS; T.popularity += 10;
    S.cur.lines = [...(S.cur.lines || []), `★ クラス優勝ボーナス（スポンサー各社から）+${fmtMoney(SUZUKA_BONUS)}　人気 +10`];
    S.cur.lines.fund = SUZUKA_BONUS;
  }
  saveGame(st);
  const { seasonScene } = await import('./story.js');
  const eq = suzukaAfter(R), release = holdHost(g, host);
  host.dialog = seasonScene(g, eq, {
    info: [eq.objective, R.pos === 1 ? `クラス優勝ボーナス ${fmtMoney(SUZUKA_BONUS)}（参戦資金）` : ''].filter(Boolean),
    items: [{ label: '週の結果へ', action: () => { release(); endWeek(g, host, next); } }],
  });
  return true;
}

// ---------------- 鈴鹿の週を終えたとき：ノアの参戦（第二次クラウドファンディング） ----------------
async function noaEntryScene(g, host, next) {
  const st = g.story, S = st.sched;
  S.noaCF.seen = true; saveGame(st);
  const { seasonScene } = await import('./story.js');
  const release = holdHost(g, host);
  host.dialog = seasonScene(g, NOA_ENTRY, {
    info: [`${dateText(S, SUZUKA_WEEK)}の終わり`, `${cfInfo(S).title}　目標 ${fmtMoney(cfInfo(S).target)}`,
      `支援は毎週、参戦資金へ（ノアが活動した週に多い。${weekLabel(PAY_WEEK)}の出発前に締める）`, 'カケルが「クラウドファンディングの広報」を選んだ週は、手伝って上乗せ', 'これから毎週、ノアの行動も1つ選べる（レース・スポンサー探し・クラウドファンディング・エボのチューニング・練習。選ばなければノアが自分で決める）'],
    items: [{ label: '次へ', action: () => { release(); noaEngineerScene(g, host, next); } }],
    onBack: () => { release(); noaEngineerScene(g, host, next); },
  });
}
// ノアの参戦の話のすぐあと：エンジニアがいない（ここからノアの行動「エンジニアを探す」）
async function noaEngineerScene(g, host, next) {
  const st = g.story, S = st.sched;
  startNoaEng(S); saveGame(st);
  const { seasonScene } = await import('./story.js');
  const release = holdHost(g, host);
  host.dialog = seasonScene(g, NOA_ENGINEER, {
    info: ['ノアの行動に「エンジニアを探す」が加わった（国内の週。続けて探すほど見つかりやすい）',
      `見つかると、エボの製作・熟成の費用 −${NOA_ENG.cut * 100}%、エボのレース（国内・NLS 第2戦・24時間）の結果が上がる`],
    items: [{ label: '次へ', action: () => { release(); next(); } }],
    onBack: () => { release(); next(); },
  });
}

// 1月第3週を終えたとき（第二次クラウドファンディングの途中）：ノアの人気と、鬼気迫る雰囲気
async function noaDriveScene(g, host, next) {
  const st = g.story, S = st.sched, C = S.noaCF;
  S.noaDrive = true; saveGame(st);
  const { seasonScene } = await import('./story.js');
  const release = holdHost(g, host);
  host.dialog = seasonScene(g, NOA_DRIVE_SCENE, {
    info: [`${cfInfo(S).title}：${C.backers}人 ${fmtMoney(C.raised)} / ${fmtMoney(cfInfo(S).target)}`, `ノアの人気 ${Math.round(noaPop(S))}（宣伝部長・ランサーズのリーダー。支援者とスポンサー探しに効く）`,
      `鬼気迫るノア：これからクラウドファンディングの活動 ×${NOA_DRIVE.cf}、スポンサー探し +${NOA_DRIVE.sponsor * 100}%、エボのレースも少し強く`],
    items: [{ label: '次へ', action: () => { release(); next(); } }],
    onBack: () => { release(); next(); },
  });
}

// ---------------- 月末：レース仕様の 86 のチューンの方向性（data/tune86.js） ----------------
function tunePrompt(g, host, next, useParts = false, release0 = null) {
  const st = g.story, S = st.sched, T = teamState(st), t = tuneOf(st), month = weekLabel(S.week - 1).replace(/第.*$/, '');
  const release = release0 || holdHost(g, host);
  const close = () => { menu.destroy(); dlg.remove(); release(); };
  const D = tuneDiscount(st), cost = TUNE_COST - (useParts ? D.off : 0);
  const pick = (id) => { close(); const msg = chooseTune(S, T, id, st, useParts); saveGame(st); host.hud?.flash(id ? 'カルマのチューン' : 'チューンは見送り', 2.5, msg); next(); };
  const box = panel(`${month}の終わり — 86 のチューン`,
    el('div', { class: 'team-note' },
      el('div', { class: 'hint' }, `今までのチューン：${tuneText(t)}　参戦資金 ${fmtMoney(T.fund)}`),
      el('div', { class: 'hint' }, `1回 ${fmtMoney(cost)}${cost < TUNE_COST ? `（パーツで −${fmtMoney(TUNE_COST - cost)}）` : ''}（参戦資金）。重ねがけできる。効くのはレース仕様の 86（公式レース・鈴鹿・北コース）と、NLS・24時間`)),
    tuneTable(st, t),
    line('カルマ', tuneOf(st).power + tuneOf(st).corner + tuneOf(st).stable ? '今月のデータ、まとめました。……次は、どこを詰めますか？' : '86 のセッティング、ここから毎月詰めていきます。方向を決めてください。来月までに、私が仕上げます'));
  const items = TUNE_DIRS.map((d) => ({ label: `${d.name}${t[d.id] ? `（${t[d.id]}回目→${t[d.id] + 1}回目）` : ''}`, sub: debtOf(S) ? '未払いがある（払い終わるまでチューンはできない）' : T.fund < cost ? `参戦資金が足りない（${fmtMoney(cost)}）` : d.id === 'power' ? `${d.desc}。今回は出力 +${(POWER_STEPS[Math.min(t.power, POWER_STEPS.length - 1)] * 100).toFixed(1)}%` : d.desc, disabled: T.fund < cost || !!debtOf(S), action: () => pick(d.id) }));
  // ★4・★5 の余ったパーツで割引（B10）：切り替えると開き直す
  if (D.parts.length) items.push({ label: `パーツを渡して割引：${useParts ? 'する' : 'しない'}`, sub: `余っている ★4・★5 パーツ ${D.parts.length}個（${[...new Set(D.parts.map((p) => p.name))].join('・')}）をカルマに渡すと −${fmtMoney(D.off)}（今回 ${fmtMoney(TUNE_COST - D.off)}）。渡したパーツは無くなる`, action: () => { menu.destroy(); dlg.remove(); tunePrompt(g, host, next, !useParts, release); } });
  items.push({ label: '今月は見送る', sub: 'お金を残す（来月の終わりにまた聞く）', action: () => pick(null) });
  const menu = new Menu(g, items, { onBack: () => pick(null) });
  box.appendChild(menu.root);
  const dlg = el('div', { class: 'screen dialog result eq-scene' }, portraitStage('karma', 'a'), box);
  g.ui.appendChild(dlg);
  host.dialog = dlg;
  g.audio.beep(880, 0.15, 0.12);
  return true;
}

// 比較表：今と、それぞれを選んだあとのスペック（変わるところを色で）
function tuneTable(st, t) {
  const rc = raceCar(st) || { carId: RACE_CAR_ID, equipped: { ...CARS[RACE_CAR_ID].stock, ...RACE_PARTS, ...RACE_KIT }, setup: null }; // まだ渡されていない前のセーブでも表は出す
  const C = tuneCompare(() => buildSpec(rc.carId, rc.equipped, rc.setup || null), t), N = C.now;
  const pct = (k) => `${Math.round(k * 100)}%`;
  const rows = [
    ['最大出力', (s) => `${s.ps.toFixed(0)}PS`, 'ps', 1],
    ['パワーウェイトレシオ', (s) => `${s.pwr.toFixed(2)}kg/PS`, 'pwr', -1],
    ['グリップ', (s) => s.muI.toFixed(0), 'muI', 1],
    ['ブレーキ', (s) => s.brakeI.toFixed(0), 'brakeI', 1],
    ['挙動の落ち着き', (s) => (s.stable ? `+${s.stable}` : '—'), 'stable', 1],
    ['タイヤの減り', (s) => pct(s.wear), 'wear', -1], // コーナリング重視で増える（B15）
    ['燃料の消費', (s) => pct(s.fuel), 'fuel', -1],
    ['ぶつけたときの損傷', (s) => pct(s.dmg), 'dmg', -1],
    ['体力の減り', (s) => pct(s.fatigue), 'fatigue', -1],
    ['24時間のトラブル', (s) => pct(s.trouble), 'trouble', -1],
  ];
  const cell = (s, k, f, dir) => { const d = (s[k] - N[k]) * dir; return el('td', { class: Math.abs(s[k] - N[k]) < 1e-6 ? '' : d > 0 ? 'tune-up' : 'tune-down' }, f(s)); };
  return el('table', { class: 'rec-table tune-table' },
    el('tr', {}, el('th', {}, ''), el('th', {}, '今'), ...TUNE_DIRS.map((d) => el('th', {}, `${d.name}${t[d.id] ? `（${t[d.id] + 1}回目）` : ''}`))),
    ...rows.map(([name, f, k, dir]) => el('tr', {}, el('td', {}, name), el('td', {}, f(N)), ...TUNE_DIRS.map((d) => cell(C[d.id], k, f, dir)))));
}

// ---------------- ノアのレースの観戦（ノアの行動「レースに出る」の週を終えるとき） ----------------
function noaWatchPrompt(g, host, next) {
  const st = g.story, S = st.sched, w = S.week, track = noaRaceTrack(S);
  saveGame(st);
  host.paused = true;
  const close = () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); };
  const skip = () => { close(); host.paused = false; S.noaWatch = { w, ran: false }; saveGame(st); endWeek(g, host, next); };
  const box = panel(`ノアのレース — ${weekLabel(w)}`,
    el('div', { class: 'team-note' },
      el('div', { class: 'hint' }, `${track}のサーキットレース（エボ${S.evo.build >= EVO_WEEKS ? '・SP3T 仕様' : ''}）　練習 ${S.noa}/${NOA_MAX}${hasEngineer(S) ? `　エンジニア ${NOA_ENG.name}` : ''}${S.noaDrive ? '　鬼気迫る' : ''}`),
      el('div', { class: 'hint' }, '観戦すると、ノア（AI）が実際に走った順位が結果になる。F で早送り、ポーズメニューから結果までスキップできる')),
    line('ノア', '見に来るなら、ちゃんと最後まで見てなさいよ。……途中で寝たら承知しないから'));
  const menu = new Menu(g, [
    { label: '観戦する', sub: `${track}の決勝（予選は見積もりでグリッドだけ）。終わると週の結果へ`, action: () => { close(); noaWatchStart(g, host, track); } },
    { label: '結果だけ見る', sub: '観戦しない（順位はエボの仕上がりとノアの練習から計算）', action: skip },
  ], { onBack: skip });
  box.appendChild(menu.root);
  const dlg = el('div', { class: 'screen dialog result eq-scene' }, portraitStage('noa', 'b'), box);
  g.ui.appendChild(dlg);
  return true;
}
async function noaWatchStart(g, host, track) {
  const st = g.story, S = st.sched, w = S.week;
  const [{ RaceWeekendMode }, { STORY_RACE_LAYOUTS }, { RIVAL_BY_ID }, { RIVAL_RACE_KIT, RIVAL_RACE_K }, R] = await Promise.all([
    import('./raceweekend.js'), import('../data/map.js'), import('../data/rivals.js'), import('../data/racecar.js'), import('../data/races.js')]);
  const L = STORY_RACE_LAYOUTS.find((x) => x.key === NOA_RACE_LAYOUT[track]), N = RIVAL_BY_ID.noa;
  const kit = S.evo.build >= EVO_WEEKS; // SP3T 仕様が完成したら、レース用の4点とレーシングタイヤ（相手もレース仕様）
  const equipped = kit ? { ...N.parts, ...RIVAL_RACE_KIT } : N.parts;
  const cls = R.classOfPwr(R.pwrOf(N.car, equipped, N.setup || null)).id;
  const entrants = R.pickEntrants(cls, defeatedCount(st), (st.raceCount || 0) + w * 13 + 7, { key: L.key, n: 8, withId: 'noa' }).filter((id) => id !== 'noa');
  const skill = noaSkill(S);
  const ref = (R.refLap(L.key, 'noa') || coursePathLen(L) / 40) * (kit ? RIVAL_RACE_K : 1) * (1 + (N.skill - skill) * 0.6); // 腕前が上がるほど速い
  const P = host.session.player.car;
  const wk = {
    layout: L, cls, entrants, money: { fee: 0, prize: [1, 2, 3, 4, 5, 6, 7, 8].map(noaPrize) },
    returnPos: { x: P.x, z: P.z, h: P.h, area: host.area }, townMode: M.TownMode,
    practice: null, qualify: null, done: { practice: true, qualify: true }, endurance: null, raceCar: false, rivalKit: kit,
    spectate: {
      name: N.name, short: 'ノア', carName: kit ? 'EVO-IX SP3T' : 'EVO-IX', car: { carId: N.car, equipped, setup: N.setup || null, color: N.color }, skill, ref,
      done: (res) => { S.noaWatch = { w, ran: true, pos: res.pos, classN: res.classN, track }; saveGame(st); },
    },
  };
  host.leaving = true; host.session.controlsEnabled = false;
  g.transition(() => g.setMode(new RaceWeekendMode(g, { wk, phase: 'race' })), 450);
}
const coursePathLen = (L) => L.course.length || 4000;

// ノアの今週の行動を選ぶ（選んだら今週の画面へ戻る）
function openNoaWeek(g, host) {
  const st = g.story, S = st.sched;
  host.paused = true;
  const close = () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); };
  const reopen = () => { close(); openWeek(g, host); };
  const items = noaWeekActions(st).map(({ a, ok, why }) => ({
    label: `${S.noaAct === a.id ? '✓ ' : ''}${a.name}`, disabled: !ok, sub: ok ? a.sub : why,
    action: () => { setNoaAction(st, a.id); saveGame(st); reopen(); },
  }));
  items.push({ label: '戻る', action: reopen });
  const C = S.noaCF;
  const box = panel(`ノアの行動 — ${dateText(S)}`,
    el('div', { class: 'team-note' },
      el('div', { class: 'hint' }, `エボ：製作 ${Math.min(S.evo.build, EVO_WEEKS)}/${EVO_WEEKS}・熟成 ${S.evo.tune}/${EVO_TUNE_MAX}・耐久テスト ${S.evo.rel || 0}/${EVO_REL_MAX}　練習 ${S.noa}/${NOA_MAX}　人気 ${Math.round(noaPop(S))}${S.noaDrive ? '（鬼気迫る）' : ''}　スポンサー ${(S.noaSp || []).length}社　エンジニア ${hasEngineer(S) ? NOA_ENG.name : S.noaEng ? `探し中（${S.noaEng.tries}回）` : '—'}`),
      C ? el('div', { class: 'hint' }, `${cfInfo(S).title}：${C.backers}人 ${fmtMoney(C.raised)} / ${fmtMoney(cfInfo(S).target)}${C.closed ? '（終了）' : ''}`) : null),
    line('ノア', S.noaAct ? '決めたわ。……あとは結果を待ってて' : C && !C.closed ? '今週、私は何をすればいい？ ……決めないなら、勝手に支援を集めてくるけど' : '今週、私は何をすればいい？'));
  const dlg = el('div', { class: 'screen dialog result eq-scene' }, portraitStage('noa', 'a'), box);
  const menu = new Menu(g, items, { onBack: reopen });
  box.appendChild(menu.root);
  g.ui.appendChild(dlg);
}
