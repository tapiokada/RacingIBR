// チーム運営の画面と知らせ（スポンサー・クラウドファンディング・チーム評価・参戦資金）。仕組みは src/data/team.js
import { el, Menu, panel } from '../ui/ui.js';
import { attachSpeaker } from '../ui/portrait.js';
import { seasonEvent } from './scheduleui.js';
import { fmtMoney } from '../save.js';
import { hasLicense } from '../data/licenses.js';
import { storyPart } from '../data/storyparts.js';
import { bumpStats, newTitleText, currentTitle, nearestTitles, titleCounts } from '../data/titles.js';
import {
  teamState, donate, donateRoom, DONATE_CAP, teamEval, recordEvent, refreshOffers, acceptOffer, declineOffer, contractEvents, condStatus, condText,
  SPONSOR_BY_ID, FOCUS_TEXT, MAX_SPONSORS, CONTRACT_EVENTS, FUND_GOAL, CF_ROUNDS, cfRound, startCF, fundPace, battleStats, moneyUses,
} from '../data/team.js';
import { kansaiAid, KANSAI_AID, KANSAI_SPONSOR } from '../data/kansai.js';

const teamOpen = (st) => storyPart(st) >= 4;
const hasLic = (st) => (id) => hasLicense(st, id);
function sync(st) {
  const T = teamState(st);
  if (teamOpen(st)) T.open = true;
  return T;
}

// バトル・レースの結果を記録（各モードの結果処理から）
export function logTeamEvent(g, ev) {
  const st = g.story;
  if (!st) return null;
  // 称号（第6段階 第3章）：生涯の累計はシーズンの支援金の対象かどうかに関係なく、いちばん最初に数える（再戦の勝ち・負けも）
  const got = bumpStats(st, ev);
  if (got.length) notifyTitles(g, got.map((d) => d.name));
  const T = sync(st);
  // 関西のスポンサーの援助（第四部の寄り道。data/kansai.js）：シーズン中も勝ちごとに
  const aid = kansaiAid(st, ev), aidLine = aid ? `${KANSAI_SPONSOR}：援助 ¥${aid.toLocaleString()}（${st.kansai.aidN}/${KANSAI_AID.max}回）` : '';
  // 第五部のシーズン中：支援金・クラウドファンディングは「公式レース」の週のレースだけ（ほかの走りは人気だけ）
  if (!seasonEvent(st, ev).pay) { T.popularity += (ev.win ? 1 : 0.3); if (aid) T.inbox.push({ title: '関西からの援助', lines: [aidLine], fund: aid }); return null; }
  const note = recordEvent(st, ev, { hasLic: hasLic(st) });
  if (aid && note) { note.lines.push(aidLine); note.fund += aid; }
  return note;
}

// 本編の課題（battle.js の storyResult・本編のレース）：称号の累計（st.stats）にだけ数える。
// チームの記録（T.log）・シーズンの支援金・人気には入れない（logTeamEvent は呼ばない → 2重に数えない）。戻り値：新しく取った称号
export function countTitleEvent(g, ev) {
  const st = g.story;
  if (!st) return [];
  const got = bumpStats(st, ev);
  if (got.length) notifyTitles(g, got.map((d) => d.name));
  return got;
}

// 新しい称号の知らせ：画面の上に数秒（決着画面の上にも出る）と、チームの知らせ（第四部から街で読む）
function notifyTitles(g, names) {
  const st = g.story, T = sync(st), text = newTitleText(names);
  T.inbox.push({ title: '新しい称号', lines: [text, 'ポーズメニュー「戦績・称号」で選べます'], fund: 0 });
  if (!g.ui || typeof document === 'undefined') return;
  const t = el('div', { class: 'title-toast' }, text);
  g.ui.appendChild(t);
  setTimeout(() => t.remove(), 6000);
  g.audio?.beep?.(1568, 0.12, 0.12);
}

// 街に戻ったときの知らせ（第四部から。支援金・契約・クラウドファンディング・オファー）。出したら true
export function teamNotices(g, town, next = null) {
  const st = g.story, T = sync(st);
  if (town.dialog) return false;
  if (!T.open) { T.inbox.length = 0; return false; }
  if (!T.inbox.length) {
    const offers = refreshOffers(st, hasLic(st));
    if (!offers.length) return false;
    T.inbox.push({ title: 'スポンサーのオファー', lines: offers.map((S) => `★ ${S.name}（${S.biz}）からオファー`), fund: 0 });
  }
  const notes = T.inbox.splice(0);
  const s = town.session;
  s.controlsEnabled = false; s.frozen = true;
  const gained = notes.reduce((a, n) => a + (n.fund || 0), 0);
  const box = panel('チーム運営',
    ...notes.map((n) => el('div', { class: 'team-note' }, el('b', {}, n.title), ...n.lines.map((l) => el('div', { class: 'hint' + (l.startsWith('⚠') ? ' warn' : '') }, l)))),
    el('div', { class: 'reward' }, `${gained ? `参戦資金 +${fmtMoney(gained)}　` : ''}参戦資金 ${fmtMoney(T.fund)} / ${fmtMoney(FUND_GOAL)}`),
    T.offers.length ? el('div', { class: 'hint' }, `スポンサーのオファー ${T.offers.length} 件：ポーズメニュー「チーム運営」で契約できます`) : null);
  const kl = karmaLine(notes, gained, T);
  box.appendChild(el('div', { class: 'noa-line karma-line', 'data-speaker': 'karma', 'data-face': kl.face || '' }, `カルマ「${kl.text}」`));
  const dlg = attachSpeaker(el('div', { class: 'screen dialog result' }, box));
  g.ui.appendChild(dlg);
  const close = () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); town.dialog = null; s.controlsEnabled = true; s.frozen = false; town.poiCool = 0.5; next && next(); };
  const menu = new Menu(g, [{ label: 'OK', action: close }], { onBack: close });
  box.appendChild(menu.root);
  town.dialog = dlg;
  return true;
}

// 知らせを読み上げるカルマのひとこと（チームのお金はカルマの担当）。face：'a' 笑顔 / 'b' 真剣
function karmaLine(notes, gained, T) {
  const lines = notes.flatMap((n) => n.lines);
  const left = Math.max(0, FUND_GOAL - T.fund);
  if (lines.some((l) => l.startsWith('⚠'))) return { face: 'b', text: 'スポンサーさんとの契約、ひとつ終わってしまいました……。次の走りで取り返しましょう' };
  const cf = lines.find((l) => l.startsWith('クラウドファンディング ') && l.includes('終了'));
  if (cf) return { face: 'a', text: cf.includes('目標達成') ? 'クラウドファンディング、目標達成です！ 支援してくださった皆さんに、走りでお返ししないとですね' : 'クラウドファンディング、締めました。目標には届かなかったけど、集まった分は全部参戦資金に入れておきます' };
  if (lines.some((l) => l.startsWith('★'))) return { face: 'a', text: '新しいスポンサーさんからお話が来てます！ 条件、一緒に確認しましょう' };
  if (left === 0) return { face: 'a', text: '参戦資金、目標に届きました！ これでニュルに行けます' };
  if (gained) return { face: 'a', text: `支援金、入りました。目標まであと ${fmtMoney(left)} です` };
  return { face: null, text: '今回の戦績、記録しておきました。再生数もちゃんと見てますからね' };
}

// ポーズメニューの項目
export function teamMenuItem(g, town, closeMenu) {
  const st = g.story, T = sync(st);
  if (!T.open) return [];
  const E = teamEval(st);
  return [{
    label: `チーム運営：参戦資金 ${fmtMoney(T.fund)} / ${fmtMoney(FUND_GOAL)}`,
    sub: `チーム評価 ${E.rank}（${E.score}点）　スポンサー ${T.sponsors.length}/${MAX_SPONSORS}社${T.offers.length ? `　オファー ${T.offers.length}件` : ''}　${T.cf ? `クラウドファンディング中（支援者 ${T.cf.backers}人）` : ''}`,
    action: () => { closeMenu(); town.paused = true; teamDialog(g, () => { g.input.pressed.clear(); town.paused = false; }); },
  }];
}

function bar(v, max) { return el('div', { class: 'team-bar' }, el('div', { style: { width: `${Math.min(100, v / max * 100)}%` } })); }

// チーム運営の画面（評価・スポンサー・クラウドファンディング）
export function teamDialog(g, onClose, sel = 0) {
  const st = g.story, T = sync(st), E = teamEval(st);
  refreshOffers(st, hasLic(st));
  const reopen = (i) => { close(); teamDialog(g, onClose, i); };
  const evalBox = el('div', { class: 'team-eval' },
    el('div', {}, el('b', {}, `チーム評価 ${E.rank}`), `　${E.score} / 100 点`),
    ...E.items.map((x) => el('div', { class: 'team-item' }, el('span', {}, x.name), bar(x.pt, 20), el('span', { class: 'hint' }, `${x.pt.toFixed(0)}/20　${x.text}`))));
  const fundBox = el('div', { class: 'team-fund' }, el('b', {}, `参戦資金 ${fmtMoney(T.fund)} / ${fmtMoney(FUND_GOAL)}`), bar(T.fund, FUND_GOAL),
    ((P) => (P && T.fund < FUND_GOAL ? el('div', { class: 'hint' }, `この調子だと あと約 ${P.left ?? '—'} 戦（直近${P.n}戦の平均 ${fmtMoney(Math.round(P.avg / 1000) * 1000)}／戦。クラウドファンディングの支援を含む）`) : null))(fundPace(T)),
    el('div', { class: 'hint' }, `所持金（パーツ・車の購入）とは別。3000万円と本編 EQ034 で第四部の関門を越えます　／　街の人気 ${Math.round(T.popularity)}`));
  // バトルの集計（第5段階 #14・#17）と所持金の使い道（#38）
  const B = battleStats(T), pct = (x) => (x == null ? '—' : `${Math.round(x * 100)}%`);
  const statBox = el('div', { class: 'team-eval' }, el('b', {}, 'バトルの記録（直近の戦績）'),
    el('div', { class: 'hint' }, B.sp ? `SP バトル ${B.sp}戦：時間の中央値 ${Math.round(B.med)}秒（45〜90秒 ${pct(B.inBand)}）・前後の入れ替わりがあった ${pct(B.swapped)}（平均 ${B.swapAvg.toFixed(1)}回）` : 'SP バトル：まだ記録がない（首都高・南横浜・ニュル）'),
    el('div', { class: 'hint' }, B.road ? `街・峠のバトル ${B.road}戦：勝ち ${B.wins}・うち抜いて勝った ${B.passWins}（${pct(B.passRate)}）　2本勝負 ${B.two}戦${B.draws ? `・引き分け ${B.draws}` : ''}` : '街・峠のバトル：まだ記録がない'));
  const moneyBox = el('div', { class: 'hint' }, el('b', {}, `所持金 ${fmtMoney(st.money)} の使い道：`), moneyUses(st).join('／'));
  // 称号（第6段階 第3章）：今の称号と、あと少しで取れる3つ
  const C = titleCounts(st);
  const titleBox = el('div', { class: 'team-eval' }, el('div', {}, el('b', {}, `称号『${currentTitle(st).text}』`), `　${C.got} / ${C.all} 取得（ポーズメニュー「戦績・称号」で選べる）`),
    ...nearestTitles(st, 3).map(({ d, P }) => el('div', { class: 'team-item' }, el('span', {}, d.name), bar(P.frac, 1), el('span', { class: 'hint' }, P.text))));
  const items = [];
  for (const c of T.sponsors) {
    const S = SPONSOR_BY_ID[c.id], evs = contractEvents(st, c), cs = condStatus(st, S.cond, evs);
    items.push({ label: `契約中：${S.name}（${evs.length + (c.used || 0)}/${CONTRACT_EVENTS}戦${c.used ? `・うち営業 ${c.used}` : ''}）`, disabled: true, sub: `1戦 ${fmtMoney(S.per * (1 + 0.2 * (c.renew || 0)))}（バトルは半額）＋${FOCUS_TEXT[S.focus]} ${fmtMoney(S.bonus)}　条件：${condText(S.cond)} → 今 ${cs.text}${cs.ok ? '（達成）' : '（未達）'}${S.penLimit ? `　ペナルティ ${S.penLimit} 回を超えると打ち切り` : ''}　これまで ${fmtMoney(c.earned)}` });
  }
  for (const id of T.offers) {
    const S = SPONSOR_BY_ID[id], H = T.history[id], full = T.sponsors.length >= MAX_SPONSORS;
    items.push({
      label: `オファー：${S.name}（${S.biz}）${H?.reason === 'renew' ? '　更新・増額' : ''}`, disabled: false,
      sub: `「${S.line}」　1戦 ${fmtMoney(S.per * (1 + 0.2 * (H?.reason === 'renew' ? H.renew : 0)))}（バトルは半額）＋${FOCUS_TEXT[S.focus]} ${fmtMoney(S.bonus)}　契約 ${CONTRACT_EVENTS} 戦　条件：${condText(S.cond)}${full ? `　※契約は${MAX_SPONSORS}社まで` : ''}`,
      action: () => offerDialog(g, S, full, (i) => reopen(i)),
    });
  }
  if (!T.sponsors.length && !T.offers.length) items.push({ label: 'スポンサー：まだオファーがありません', disabled: true, sub: 'チーム評価を上げると、架空の企業からオファーが届きます（評価 E から）' });
  // 所持金から寄付（B10）：1区切り（第五部は1週、それまでは1戦）に DONATE_CAP まで
  {
    const room = Math.min(donateRoom(st), st.money);
    for (const amt of [100000, DONATE_CAP]) {
      const a = Math.min(amt, room);
      items.push({ label: `所持金から参戦資金へ寄付：${fmtMoney(amt)}${amt === DONATE_CAP ? '（上限まで）' : ''}`, disabled: a <= 0,
        sub: room > 0 ? `所持金 ${fmtMoney(st.money)}。${st.sched?.state === 'season' ? '1週' : 'バトル・レース1回'}ごとに ${fmtMoney(DONATE_CAP)} まで（あと ${fmtMoney(donateRoom(st))}）。戻せません` : st.money <= 0 ? '所持金がない' : `今の区切りの上限（${fmtMoney(DONATE_CAP)}）に達した。${st.sched?.state === 'season' ? '次の週' : '次のバトル・レースのあと'}にまた寄付できる`,
        action: () => { const n = donate(st, a); g.audio.beep(1100, 0.08, 0.1); reopen(items.findIndex((x) => x.label.startsWith('所持金から')) + (amt === DONATE_CAP ? 1 : 0)); return n; } });
    }
  }
  // クラウドファンディング
  if (T.cf) {
    const R = CF_ROUNDS[T.cf.round], done = T.log.length - T.cf.start;
    items.push({ label: `クラウドファンディング ${R.title}`, disabled: true, sub: `支援者 ${T.cf.backers}人　${fmtMoney(T.cf.raised)} / ${fmtMoney(T.cf.target)}　残り ${T.cf.events - done} 戦（バトル・レース）　支援者は再生数・街の人気・依頼の評価で増えます` });
  } else if (T.cfDone < CF_ROUNDS.length) {
    const R = cfRound(st);
    items.push({ label: `クラウドファンディングを始める：${R.title}`, sub: `目標 ${fmtMoney(R.target)}　期間 ${R.events} 戦。集まった額は期間の終わりに参戦資金へ（目標に届かなくても受け取れる。達成で +10%）`, action: () => { startCF(st); reopen(0); } });
  } else items.push({ label: 'クラウドファンディング：全3回 終了', disabled: true, sub: (T.cfLog || []).map((x) => `${CF_ROUNDS[x.round].title} ${fmtMoney(x.raised)}（${x.backers}人）`).join('　') });
  items.push({ label: '戻る', action: () => { close(); onClose(); } });
  const box = panel('チーム運営 — TEAM OVERTAKE', fundBox, evalBox, statBox, titleBox, moneyBox);
  const dlg = el('div', { class: 'screen dialog team' }, box);
  const close = () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); };
  const menu = new Menu(g, items, { className: 'scroll', onBack: () => { close(); onClose(); }, index: Math.min(sel, items.length - 1) });
  box.appendChild(menu.root);
  g.ui.appendChild(dlg);
}

function offerDialog(g, S, full, back) {
  const st = g.story;
  const box = panel(`オファー：${S.name}`, el('div', { class: 'enc-line' }, `「${S.line}」`), el('div', { class: 'hint' }, `条件：${condText(S.cond)}　満たせば契約満了時に増額で更新。満たさなければ終了`));
  const dlg = el('div', { class: 'screen dialog' }, box);
  const close = () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); };
  const menu = new Menu(g, [
    { label: '契約する', disabled: full, sub: full ? `契約は${MAX_SPONSORS}社まで（今の契約が満了すると空きます）` : '', action: () => { close(); acceptOffer(st, S.id); back(0); } },
    { label: '断る', sub: 'しばらくはこの会社から声がかかりません', action: () => { close(); declineOffer(st, S.id); back(0); } },
    { label: '保留して戻る', action: () => { close(); back(0); } },
  ], { onBack: () => { close(); back(0); } });
  box.appendChild(menu.root);
  g.ui.appendChild(dlg);
}
