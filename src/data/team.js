// チーム運営（第四部 マシン製作編）：チーム評価・スポンサー・クラウドファンディング・参戦資金
//   参戦資金（st.team.fund）は所持金とは別。ニュル参戦に必要な FUND_GOAL を貯めると第四部の関門の一つを越える
//   戦績（バトル・レース・依頼）は第四部より前から記録する（評価・人気に数える）。支援金・支援者が入るのは第四部から
//   会社名・人物名はすべて架空
import { totalWins, defeatedCount } from './record.js';
import { licState, TESTS } from './licenses.js';

export const FUND_GOAL = 30000000;
export const MAX_SPONSORS = 3;
export const CONTRACT_EVENTS = 10; // 契約期間：バトル・レース 10 回
export const RECENT = 15; // 評価に使う直近の戦績の数

// ---------------- 記録 ----------------
// st.team = { fund, popularity, log: [戦績], sponsors: [契約], offers: [id], history: {id: {n, ended, reason}}, cf: キャンペーン, cfDone: 回数, inbox: [知らせ] }
export function teamState(st) {
  const T = (st.team ||= {});
  T.fund ||= 0; T.popularity ||= 0; T.log ||= []; T.sponsors ||= []; T.offers ||= []; T.history ||= {}; T.inbox ||= []; T.cfDone ||= 0;
  return T;
}

// ---------------- 再生数（配信）：走りの見せ場から自動で ----------------
// ev = { kind: 'battle'|'race', win, how, gap（バトル決着時の差 m）, skill（相手の腕前）, pos, n（台数）, grid（スタート順位）, pen（ペナルティの数）, boss }
export function playsOf(ev) {
  let p, tags = [];
  if (ev.kind === 'battle') {
    p = 600 + Math.max(0, (ev.skill || 0.8) - 0.75) * 9000; // 強い相手ほど注目される
    if (ev.boss) { p *= 1.6; tags.push('ボス戦'); }
    if (ev.win) p *= 1.5;
    // SP バトル（how 'sp'）：gap は SP の差（15 未満で接戦）、spLeft は勝った側の残り SP（50 以上でちぎり勝ち）
    if ((ev.how === 'finish' || ev.how === 'sp') && Math.abs(ev.gap ?? 99) < 15) { p *= 1.8; tags.push('接戦の決着'); }
    else if (ev.win && (ev.how === 'snap' || (ev.how === 'sp' && (ev.spLeft ?? 0) >= 50))) { p *= 1.25; tags.push('ちぎり勝ち'); }
    if (ev.how === 'retire') p *= 0.3;
  } else {
    p = 1200 * Math.max(1, (ev.n || 8) / 8);
    const gained = ev.pos && ev.grid ? ev.grid - ev.pos : 0;
    if (gained > 0) { p *= 1 + 0.25 * gained; tags.push(`${gained}台抜き`); }
    if (ev.pos === 1) { p *= 2; tags.push('優勝'); } else if (ev.pos && ev.pos <= 3) { p *= 1.4; tags.push('表彰台'); }
    if (!ev.pos) p *= 0.5;
  }
  if (!ev.pen) { p *= 1.15; tags.push('ノーミス'); } else p *= Math.max(0.5, 1 - 0.15 * ev.pen);
  return { plays: Math.round(p / 10) * 10, tags };
}

// ---------------- チーム評価 ----------------
const RANKS = [['S', 85], ['A', 70], ['B', 55], ['C', 40], ['D', 25], ['E', 0]];
export const RANK_ORDER = RANKS.map((r) => r[0]);
export const rankAtLeast = (r, need) => RANK_ORDER.indexOf(r) <= RANK_ORDER.indexOf(need);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export function raceScore(pos, n) { return !pos ? 0 : pos === 1 ? 1 : pos <= 3 ? 0.75 : pos <= Math.ceil((n || 8) / 2) ? 0.5 : 0.25; }
export function licenseMedals(st) {
  const L = licState(st), m = { gold: 0, silver: 0, bronze: 0 };
  for (const t of TESTS) { const r = L.tests[t.id]; if (r?.medal) m[r.medal]++; }
  return m;
}
// 各項目 0〜20 点、合計 100 点
export function teamEval(st) {
  // 「撃破」の点は倒したライバルの人数（defeatedCount。再戦では増えない）。勝率は再戦も含む勝ち負け（totalWins・losses）
  const T = teamState(st), beat = defeatedCount(st), won = totalWins(st), losses = st.losses || 0, n = won + losses;
  const recent = T.log.slice(-RECENT), races = T.log.filter((e) => e.kind === 'race').slice(-10);
  const rate = n ? won / n : 0;
  const k = Math.max(0, 5 - recent.length); // 戦数が少ないうちは 1戦0.3回に寄せる（1戦だけで満点・零点にならない）
  const pen = recent.length ? (recent.reduce((a, e) => a + (e.pen || 0), 0) + 0.3 * k) / (recent.length + k) : null;
  const med = licenseMedals(st), medPts = med.gold * 3 + med.silver * 2 + med.bronze;
  const raceAvg = races.length ? races.reduce((a, e) => a + raceScore(e.pos, e.n), 0) / races.length : 0;
  const items = [
    { id: 'wins', name: 'ライバルの撃破', pt: clamp(beat / 40 * 20, 0, 20), text: `撃破 ${beat}人（再戦を含む勝ち ${won}）` },
    { id: 'rate', name: '勝率', pt: n >= 5 ? clamp((rate - 0.3) / 0.6 * 20, 0, 20) : 0, text: n ? `${(rate * 100).toFixed(0)}%（${won}勝${losses}敗）${n < 5 ? '　5戦から評価' : ''}` : '—' },
    { id: 'race', name: 'レースの順位', pt: raceAvg * 20, text: races.length ? `直近${races.length}戦：優勝${races.filter((e) => e.pos === 1).length}・表彰台${races.filter((e) => e.pos && e.pos <= 3).length}・リタイア${races.filter((e) => !e.pos).length}` : 'まだレースに出ていない' },
    { id: 'clean', name: 'クリーンさ（ペナルティ）', pt: pen == null ? 10 : clamp((1.5 - pen) / 1.5 * 20, 0, 20), text: pen == null ? '—' : `直近${recent.length}戦で ${recent.reduce((a, e) => a + (e.pen || 0), 0)} 回（1戦あたり ${pen.toFixed(2)}）` },
    { id: 'lic', name: 'ライセンスのトロフィー', pt: clamp(medPts / 90 * 20, 0, 20), text: `GOLD ${med.gold}・SILVER ${med.silver}・BRONZE ${med.bronze}` },
  ];
  const score = Math.round(items.reduce((a, x) => a + x.pt, 0));
  const rank = RANKS.find((r) => score >= r[1])[0];
  return { score, rank, items, rate, pen, races, med };
}

// ---------------- スポンサー（架空の会社） ----------------
// rank：オファーの条件（チーム評価）。per：1戦の支援金（レース。バトルは半額）
// bonus：その戦績で上乗せ（focus）。cond：契約期間の終わりに見る条件（満たせば更新、満たさなければ終了）
// penLimit：契約期間中のペナルティがこれを超えると途中で打ち切り
export const SPONSORS = [
  { id: 'ramen', name: '麺屋 立派', biz: '西口のラーメン屋', rank: 'E', per: 50000, focus: 'clean', bonus: 50000, cond: { type: 'pen', max: 5 }, line: '常連さんが走ってるなら、応援しないわけにいかないでしょ。ぶつけないでね' },
  { id: 'otsuka', name: '大塚モータース', biz: '東池袋の整備工場', rank: 'D', per: 100000, focus: 'battleWin', bonus: 100000, cond: { type: 'rate', min: 0.5 }, line: '勝てば工場の宣伝になる。負けが込んだら手を引くぞ' },
  { id: 'nextgear', name: 'ネクストギア・ソフト', biz: '東池袋のゲーム会社', rank: 'C', per: 150000, focus: 'plays', bonus: 10000, cond: { type: 'plays', min: 30000 }, line: '再生数がすべてです。見せ場のある走りをお願いします（1万再生ごとに上乗せ）' },
  { id: 'sokki', name: 'サンライズ測器', biz: '池袋の計測機器メーカー', rank: 'C', per: 200000, focus: 'podium', bonus: 200000, cond: { type: 'race', min: 0.5 }, line: 'うちのロガーを積んで、レースで結果を出してください' },
  { id: 'mejiro_print', name: '目白坂印刷', biz: '目白の印刷会社', rank: 'C', per: 200000, focus: 'clean', bonus: 100000, cond: { type: 'pen', max: 4 }, line: 'チラシもステッカーも、うちで刷りましょう。そのかわり、ぶつけない走りで頼みますよ' },
  { id: 'hinode', name: '日之出損保', biz: '自動車保険', rank: 'B', per: 300000, focus: 'clean', bonus: 300000, cond: { type: 'pen', max: 2 }, penLimit: 4, line: '安全に速い、を見せてください。事故の多いチームとは契約を続けられません' },
  { id: 'kanto_oil', name: '関東オイル工業', biz: 'エンジンオイル', rank: 'B', per: 400000, focus: 'win', bonus: 300000, cond: { type: 'rate', min: 0.6 }, line: '勝つチームのオイル、と言わせてほしい' },
  { id: 'wangan', name: '湾岸タイヤ', biz: 'タイヤメーカー', rank: 'A', per: 800000, focus: 'podium', bonus: 600000, cond: { type: 'race', min: 0.6 }, need: 'A', line: '表彰台に上がる車のタイヤを作っています。国内Aを持つドライバーに' },
  { id: 'grantz', name: 'グランツ自動車', biz: '自動車メーカー（モータースポーツ部門）', rank: 'S', per: 1500000, focus: 'win', bonus: 1000000, cond: { type: 'rank', min: 'A' }, need: 'A', line: 'ニュルへ行くなら、日本一のプライベーターであってほしい' },
];
export const SPONSOR_BY_ID = Object.fromEntries(SPONSORS.map((s) => [s.id, s]));
export const FOCUS_TEXT = { clean: 'ペナルティなしの戦', battleWin: 'バトルの勝利', plays: '再生数1万ごと', podium: 'レースの表彰台', win: '優勝・バトルの勝利' };
export function condText(c) {
  if (c.type === 'pen') return `契約期間のペナルティ ${c.max} 回以下`;
  if (c.type === 'rate') return `契約期間の勝率 ${Math.round(c.min * 100)}% 以上（バトル・レース優勝）`;
  if (c.type === 'plays') return `契約期間の再生数 ${(c.min / 10000).toFixed(0)}万 以上`;
  if (c.type === 'race') return `契約期間のレースで平均「上位半分」以上（レースに出ること）`;
  if (c.type === 'rank') return `契約の終わりにチーム評価 ${c.min} 以上`;
  return '';
}
// 契約期間の戦績から条件の達成状況（{ok, text}）
export function condStatus(st, c, evs) {
  if (c.type === 'pen') { const p = evs.reduce((a, e) => a + (e.pen || 0), 0); return { ok: p <= c.max, text: `ペナルティ ${p}/${c.max} 回` }; }
  if (c.type === 'rate') { const w = evs.filter((e) => e.win).length; const r = evs.length ? w / evs.length : 0; return { ok: evs.length > 0 && r >= c.min, text: `勝率 ${(r * 100).toFixed(0)}%（${w}/${evs.length}）` }; }
  if (c.type === 'plays') { const p = evs.reduce((a, e) => a + (e.plays || 0), 0); return { ok: p >= c.min, text: `再生数 ${p.toLocaleString()}` }; }
  if (c.type === 'race') { const r = evs.filter((e) => e.kind === 'race'); const a = r.length ? r.reduce((s, e) => s + raceScore(e.pos, e.n), 0) / r.length : 0; return { ok: r.length > 0 && a >= 0.5, text: r.length ? `レース${r.length}戦　平均 ${a >= 0.75 ? '表彰台' : a >= 0.5 ? '上位半分' : '下位'}` : 'レース未出場' }; }
  if (c.type === 'rank') { const R = teamEval(st).rank; return { ok: rankAtLeast(R, c.min), text: `チーム評価 ${R}` }; }
  return { ok: true, text: '' };
}
const sponsorOn = (st) => !!st.team?.open; // 第四部から（storyparts が設定）

// 新しいオファー（評価・ライセンスの条件を満たし、契約中・提示中でなく、打ち切られていない会社）
export function refreshOffers(st, hasLic) {
  const T = teamState(st);
  if (!sponsorOn(st)) return [];
  const { rank } = teamEval(st), out = [];
  for (const S of SPONSORS) {
    if (T.offers.includes(S.id) || T.sponsors.some((c) => c.id === S.id)) continue;
    const H = T.history[S.id];
    if (H?.reason === 'cut' && T.log.length - H.at < 20) continue; // 打ち切りの後しばらくは声がかからない
    if (H?.reason === 'declined' && T.log.length - H.at < 8) continue;
    if (!rankAtLeast(rank, S.rank) || (S.need && !hasLic(S.need))) continue;
    T.offers.push(S.id); out.push(S);
  }
  return out;
}
export function acceptOffer(st, id, extra = {}) {
  const T = teamState(st);
  T.offers = T.offers.filter((x) => x !== id);
  const H = T.history[id] || {};
  T.sponsors.push({ id, start: T.log.length, renew: H.renew || 0, earned: 0, ...extra });
}
export function declineOffer(st, id) {
  const T = teamState(st);
  T.offers = T.offers.filter((x) => x !== id);
  T.history[id] = { ...(T.history[id] || {}), reason: 'declined', at: T.log.length };
}
// この調子だと参戦資金の目標まであと何戦か（直近10戦の平均。3戦未満なら null。A13）
export function fundPace(T) {
  const g = T.gains || [];
  if (g.length < 3) return null;
  const avg = g.reduce((a, x) => a + x, 0) / g.length, left = Math.max(0, FUND_GOAL - T.fund);
  return { avg, n: g.length, left: avg > 0 ? Math.ceil(left / avg) : null };
}
export const contractEvents = (st, c) => teamState(st).log.slice(c.start);
// 契約満了の判定（バトル・レースの回数＋スポンサー営業で使った回数 c.used）。満了なら知らせの行
function contractEnd(st, c) {
  const T = teamState(st), S = SPONSOR_BY_ID[c.id], evs = contractEvents(st, c);
  if (!S || evs.length + (c.used || 0) < CONTRACT_EVENTS) return null;
  const cs = condStatus(st, S.cond, evs);
  if (cs.ok) { endContract(T, c, 'renew'); T.offers.push(S.id); return `${S.name}：契約満了。条件達成（${cs.text}）— 増額で更新のオファー`; }
  endContract(T, c, 'cut'); return `⚠ ${S.name}：契約満了。条件未達（${cs.text}）のため更新されなかった`;
}
// スポンサー営業（第五部）：契約の残りを1戦ぶん使う（A7）
export function useContract(st, c) { c.used = (c.used || 0) + 1; return contractEnd(st, c); }
// 1戦の支援金（契約1件ぶん）
function sponsorPay(S, c, ev) {
  const mult = (ev.kind === 'battle' ? 0.5 : 1) * (1 + 0.2 * (c.renew || 0));
  let base = S.per * mult, bonus = 0;
  if (S.focus === 'clean' && !ev.pen) bonus = S.bonus;
  if (S.focus === 'battleWin' && ev.kind === 'battle' && ev.win) bonus = S.bonus;
  if (S.focus === 'win' && ev.win) bonus = S.bonus;
  if (S.focus === 'podium' && ev.kind === 'race' && ev.pos && ev.pos <= 3) bonus = S.bonus;
  if (S.focus === 'plays') bonus = Math.floor((ev.plays || 0) / 10000) * S.bonus;
  if (ev.kind === 'battle' && ev.how === 'retire') base *= 0.5;
  return { base: Math.round(base / 1000) * 1000, bonus: Math.round(bonus * mult / 1000) * 1000 };
}

// ---------------- クラウドファンディング ----------------
// 第N弾：目標額・期間（バトル・レースの回数）。支援者は戦績の注目（再生数）・街の人気・依頼の評価で増える
// 集まった額は期間の終わりに参戦資金へ（目標に届かなくても受け取れる。達成すると支援者からの追加の応援 +10%）
export const CF_ROUNDS = [
  { target: 4000000, events: 12, title: '第1弾「池袋からニュルへ」' },
  { target: 5500000, events: 12, title: '第2弾「TEAM OVERTAKE のマシンを作る」' },
  { target: 8000000, events: 14, title: '第3弾「ニュル24時間 参戦費」' },
];
export const cfRound = (st) => CF_ROUNDS[Math.min(teamState(st).cfDone, CF_ROUNDS.length - 1)];
export function startCF(st) {
  const T = teamState(st), R = cfRound(st);
  T.cf = { round: Math.min(T.cfDone, CF_ROUNDS.length - 1), target: R.target, events: R.events, start: T.log.length, backers: 0, raised: 0 };
}
const PLEDGES = [[3000, 0.5], [10000, 0.3], [30000, 0.15], [100000, 0.05]];
function pledgeSum(n, rand) {
  let s = 0;
  for (let i = 0; i < n; i++) { let r = rand(); for (const [v, p] of PLEDGES) { if ((r -= p) <= 0) { s += v; break; } } }
  return s;
}
export function cfBackers(T, plays, extra = 0) { return Math.floor(plays / 120 + T.popularity / 15 + extra); }

// ---------------- 戦績の記録（バトル・レースの直後に呼ぶ） ----------------
// 戻り値：その戦の知らせ（街に戻ったときに出す）。第四部の前は支援金なし（評価・人気だけ）
export function recordEvent(st, ev, { hasLic = () => false, rand = Math.random } = {}) {
  const T = teamState(st);
  const { plays, tags } = playsOf(ev);
  const e = { ...ev, plays, t: Date.now() };
  T.log.push(e); T.logSeq = (T.logSeq || T.log.length - 1) + 1; // 通し番号（ログは200件で切り詰めるので件数は区切りに使えない）
  if (T.log.length > 200) { const k = T.log.length - 200; T.log.splice(0, k); for (const c of T.sponsors) c.start = Math.max(0, c.start - k); if (T.cf) T.cf.start = Math.max(0, T.cf.start - k); for (const h of Object.values(T.history)) if (h.at != null) h.at -= k; }
  T.popularity += plays / 1000 + (ev.win ? 1 : 0);
  const note = { title: ev.kind === 'race' ? `レース ${ev.pos ? `${ev.pos}位` : 'リタイア'}` : `バトル ${ev.win ? '勝利' : '敗北'}${ev.rival ? `（${ev.rival}）` : ''}`, lines: [`再生数 ${plays.toLocaleString()}${tags.length ? `（${tags.join('・')}）` : ''}${ev.pen ? `　ペナルティ ${ev.pen}` : ''}`], fund: 0 };
  if (!sponsorOn(st)) { T.inbox.push(note); trimInbox(T); return note; }
  // スポンサーの支援金
  for (const c of [...T.sponsors]) {
    const S = SPONSOR_BY_ID[c.id]; if (!S) continue;
    const pay = sponsorPay(S, c, e);
    c.earned += pay.base + pay.bonus; T.fund += pay.base + pay.bonus; note.fund += pay.base + pay.bonus;
    note.lines.push(`${S.name}：支援金 ¥${pay.base.toLocaleString()}${pay.bonus ? `＋${FOCUS_TEXT[S.focus]} ¥${pay.bonus.toLocaleString()}` : ''}`);
    const evs = contractEvents(st, c);
    const pen = evs.reduce((a, x) => a + (x.pen || 0), 0);
    if (S.penLimit && pen > S.penLimit) { endContract(T, c, 'cut'); note.lines.push(`⚠ ${S.name}：ペナルティが多すぎるため契約を打ち切られた`); continue; }
    const end = contractEnd(st, c); if (end) note.lines.push(end);
  }
  // クラウドファンディング
  if (T.cf) {
    const nb = cfBackers(T, plays);
    T.cf.backers += nb; const add = pledgeSum(nb, rand); T.cf.raised += add; note.cfAdd = add;
    note.lines.push(`クラウドファンディング：支援者 +${nb}人（¥${add.toLocaleString()}）　計 ¥${T.cf.raised.toLocaleString()} / ¥${T.cf.target.toLocaleString()}`);
    if (T.log.length - T.cf.start >= T.cf.events) note.lines.push(finishCF(st));
  }
  for (const S of refreshOffers(st, hasLic)) note.lines.push(`★ 新しいスポンサーのオファー：${S.name}（${S.biz}）`);
  (T.gains ||= []).push(note.fund + (note.cfAdd || 0)); if (T.gains.length > 10) T.gains.shift(); // 1戦ごとに入った額（クラウドファンディングの支援を含む。「あと約N戦」の見積もり）
  T.inbox.push(note); trimInbox(T);
  return note;
}
function endContract(T, c, reason) {
  T.sponsors = T.sponsors.filter((x) => x !== c);
  const H = T.history[c.id] || {};
  T.history[c.id] = { renew: reason === 'renew' ? (H.renew || 0) + 1 : 0, reason, at: T.log.length, earned: (H.earned || 0) + c.earned };
}
export function finishCF(st) {
  const T = teamState(st), C = T.cf;
  const ok = C.raised >= C.target, total = Math.round(C.raised * (ok ? 1.1 : 1));
  T.fund += total; T.cfDone++; T.cf = null;
  (T.cfLog ||= []).push({ round: C.round, raised: C.raised, backers: C.backers, ok });
  return `クラウドファンディング ${(CF_ROUNDS[C.round] || CF_ROUNDS[CF_ROUNDS.length - 1]).title} 終了：${C.backers}人から ¥${C.raised.toLocaleString()}${ok ? '　目標達成！（追加の応援 +10%）' : '（目標には届かず）'} → 参戦資金に ¥${total.toLocaleString()}`;
}
// 依頼の評価：街の人気と、キャンペーン中なら支援者
export function recordQuest(st, score, rand = Math.random) {
  const T = teamState(st);
  T.popularity += score;
  if (T.cf && sponsorOn(st)) { const nb = Math.floor(score * 2); T.cf.backers += nb; T.cf.raised += pledgeSum(nb, rand); }
}
function trimInbox(T) { if (T.inbox.length > 8) T.inbox.splice(0, T.inbox.length - 8); }

// 所持金から参戦資金への寄付（B10）：1区切りあたり DONATE_CAP まで（第五部のシーズン中は1週、それまでは1戦＝バトル・レース1回）
export const DONATE_CAP = 300000;
export const donateKey = (st) => (st.sched?.state === 'season' ? `w${st.sched.year}-${st.sched.week}` : `e${teamState(st).logSeq || 0}`);
export function donateRoom(st) {
  const T = teamState(st), k = donateKey(st), used = T.donated?.k === k ? T.donated.n : 0;
  return Math.max(0, DONATE_CAP - used);
}
export function donate(st, amount) {
  const T = teamState(st), k = donateKey(st);
  const a = Math.max(0, Math.min(amount, donateRoom(st), st.money));
  if (!a) return 0;
  if (T.donated?.k !== k) T.donated = { k, n: 0 };
  T.donated.n += a; T.donatedAll = (T.donatedAll || 0) + a;
  st.money -= a; T.fund += a;
  return a;
}

// 所持金の使い道（第5段階 #38）：チーム運営の画面に出す一覧
export function moneyUses(st) {
  const L = [
    'パーツの購入（GS・ポーズメニューのショップ）と中古車（中古車店。下取りもできる）',
    `参戦資金への寄付（1区切り ${(DONATE_CAP / 10000).toFixed(0)}万円まで。この画面の下）`,
  ];
  if (st.sched) L.push('第五部のスケジュール：テスト走行日 200万円・エボの予備エンジン 300万円は、所持金が足りれば所持金から払う（参戦資金を減らさない）');
  else L.push('第五部から：テスト走行日・エボの予備エンジンを所持金で払える');
  return L;
}

// バトルの集計（第5段階 #14・#17）：記録（T.log）のバトルから
//   SP バトル（how 'sp'）：数・時間の中央値・45〜90秒の割合・前後の入れ替わり（1回以上あった割合と平均）
//   街・峠のバトル：勝ち・「抜いて勝った」（passed）の割合・2本勝負の数と引き分け
export function battleStats(T) {
  const B = (T.log || []).filter((e) => e.kind === 'battle');
  const sp = B.filter((e) => e.how === 'sp' && Number.isFinite(e.dur));
  const durs = sp.map((e) => e.dur).sort((a, b) => a - b);
  const med = durs.length ? durs[Math.floor(durs.length / 2)] : null;
  const inBand = sp.length ? sp.filter((e) => e.dur >= 45 && e.dur <= 90).length / sp.length : null;
  const swapped = sp.length ? sp.filter((e) => (e.swaps || 0) > 0).length / sp.length : null;
  const swapAvg = sp.length ? sp.reduce((a, e) => a + (e.swaps || 0), 0) / sp.length : null;
  const road = B.filter((e) => e.how !== 'sp' && e.how !== 'retire');
  const wins = road.filter((e) => e.win), passWins = wins.filter((e) => e.passed);
  const two = road.filter((e) => e.two), draws = B.filter((e) => e.draw);
  return { sp: sp.length, med, inBand, swapped, swapAvg, road: road.length, wins: wins.length, passWins: passWins.length, passRate: wins.length ? passWins.length / wins.length : null, two: two.length, draws: draws.length };
}
