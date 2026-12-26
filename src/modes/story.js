// TEAM OVERTAKE 本編（イベントクエスト EQ001〜EQ034）
// 不知火ゼロに一度勝つと解放（第二部）。受けられるのは常に「次の一話」だけ。話の順と部は src/data/storyparts.js
//   第三部の話は国内B・Aライセンスを取ると進む（EQ_NEED）。第四部の話は第三部の関門のあと
//   会話の回：本文を読み終えると完了
//   走行の回：（走行前の本文 →）走行 → 目的達成で objective を記録（ここで報酬・オートセーブ）→ 街に戻って走行後の本文 → 完了
//   目的達成後に中断しても、次に始めると未読の本文から（走り直し・報酬の重複なし）。本文のスキップは既読扱い
//   回想（読み返し）は完了・報酬の処理をしない
//   第6段階 C1〜C5：本文は設定「本文：短縮版（初期値）／全文」（g.settings.storyText）で切り替える（短縮版は data/story_short.js）
//     統合した話（EQ_SETUP の merge）・削除した話（cut）は単独では始めない。統合先・前の話を完了すると一緒に完了（fillSkippedEQ）
//     削除した話のあらすじは、一緒に完了する話の終わりに出す。回想では、統合・削除した話も全文で読める
import { defeatedCount } from '../data/record.js';
import { el, Menu, panel } from '../ui/ui.js';
import { saveSettings } from '../input.js';
import { EVENT_QUESTS } from '../data/eventquests.js';
import { EXTRA_QUESTS } from '../data/story_extra.js';
import { EQ_SETUP, EQ_SPOTS, EQ_SKIP, eqParas, goalText, goalCheck, GOAL_HIT_DV, fillSkippedEQ } from '../data/eventquest_setup.js';
import { STORY_SHORT, storyView } from '../data/story_short.js';
import { AREAS, LAYOUTS, TOUGE_LAYOUTS, laneSpot, areaStart } from '../data/map.js';
import { CARS, PLAYER } from '../data/cars.js';
import { RIVAL_BY_ID } from '../data/rivals.js';
import { speakersOf, portraitSrc, CHARS } from '../data/portraits.js';
import { portraitStage } from '../ui/portrait.js';
import { raceCarOpen, raceCar, RACE_CAR_NAME } from '../data/racecar.js';
import { activeCar, fmtMoney, fmtTime, saveGame } from '../save.js';
import { EQ_ORDER, EQ_PART, EQ_NEED, EQ_VISITS, LIC_NAME, PARTS, CLUES, CLUE_NEED, prog, storyPart, partLabel, partOf, partGates, eqDone, syncClues, clueCount, zeroDefeated, clueGroup } from '../data/storyparts.js';
import { QUEST_BY_ID } from '../data/quests.js';
import { townRoute, questLimit, postedQuests, questListItems } from './quest.js';
import { pauseMenu } from './common.js';
import { hasLicense } from '../data/licenses.js';
import { teamNotices, teamMenuItem } from './teamui.js';
import { kansaiNotice } from './kansai.js';
import { titleMenuItem } from './titleui.js';
import { scheduleNotices, scheduleMenuItem } from './scheduleui.js';
import { teamState, acceptOffer, SPONSOR_BY_ID } from '../data/team.js';
import { pickEntrants, classOfPwr, pwrOf, refLap } from '../data/races.js';

export const EQ_COLOR = '#ff9f1a';
export const EQ_START_R = 9;

export const EQS = [...EVENT_QUESTS, ...EXTRA_QUESTS].map((e) => {
  const S = EQ_SETUP[e.id] || { at: 'garage' };
  const { paras, pre } = eqParas(e, S); // 走行への橋渡しの本文（bridge）を差し込む
  return { ...e, ...S, paras, spot: EQ_SPOTS[S.at], pre };
});
export const EQ_BY_ID = Object.fromEntries(EQS.map((e) => [e.id, e]));
for (const e of EQS) { e.part = EQ_PART[e.id]; e.need = EQ_NEED[e.id] || null; e.visits = EQ_VISITS[e.id] || 0; }
export const EQ_SEQ_ALL = EQ_ORDER.map((id) => EQ_BY_ID[id]); // 統合・削除した話も含む（回想）
export const EQ_SEQ = EQ_SEQ_ALL.filter((e) => !EQ_SKIP[e.id]); // 始められる話（第6段階 C2・C3：統合・削除した話を飛ばす）
// 統合した話（統合先の前・後ろに読む）と、一緒に完了する削除した話
for (const e of EQ_SEQ) { e.before = []; e.after = []; e.cuts = []; }
for (const [id, host] of Object.entries(EQ_SKIP)) {
  const t = EQ_BY_ID[host], e = EQ_BY_ID[id];
  if (EQ_SETUP[id].merge) (EQ_ORDER.indexOf(id) < EQ_ORDER.indexOf(host) ? t.before : t.after).push(e);
  else t.cuts.push(e);
}
// 表示する本文（短縮版／全文）。{ paras, pre, spk }。話ごと・設定ごとに作っておく
export const storyFull = (g) => g.settings?.storyText === 'full';
const VIEWS = new WeakMap();
export function eqView(eq, full) {
  let V = VIEWS.get(eq);
  if (!V) VIEWS.set(eq, (V = {}));
  return (V[full ? 'full' : 'short'] ||= storyView(eq, speakersOf, { before: eq.before || [], after: eq.after || [], full }));
}
// 削除した話のあらすじ（完了のときに出す）
const cutInfo = (eq) => (eq.cuts || []).map((c) => `あらすじ：${c.id}「${c.title}」— ${STORY_SHORT[c.id]?.summary || ''}（全文は回想で読めます）`);

// st.eq = { log: {id: 日時}, objId：走行の目的を達成済みの話 }（以前の通し番号 n は prog() が log に移す）
export function eqState(st) { prog(st); const S = (st.eq ||= { log: {} }); S.log ||= {}; fillSkippedEQ(st); return S; }
export function eqUnlocked(st) { return (st.defeated?.zero || 0) >= 1; }
export const eqDoneCount = (st) => EQ_SEQ.filter((e) => eqDone(st, e.id)).length;
// 次の一話（{eq, block}）。block：まだ始められない理由（前の部が残っている・ライセンスが要る）
export function nextEQ(st) {
  if (!eqUnlocked(st)) return null;
  eqState(st);
  const eq = EQ_SEQ.find((e) => !eqDone(st, e.id));
  if (!eq) return null;
  const part = storyPart(st);
  if (eq.part > part) return { eq, block: `${partLabel(part)}の目標を達成すると始まります` };
  if (eq.need && !hasLicense(st, eq.need)) return { eq, block: `${LIC_NAME[eq.need]}を取得すると始まります（ライセンスセンター）` };
  if (eq.visits && (prog(st).noaVisits || 0) < eq.visits) return { eq, block: 'ライセンスセンターで試験を受けると始まります（サーキットに通うと……）' };
  return { eq, block: null };
}
export function currentEQ(st) { const x = nextEQ(st); return x && !x.block ? x.eq : null; }
export const eqObj = (st, eq) => !!eq && eqState(st).objId === eq.id;
export function eqSpot(eq) { const s = eq.spot; return { ...laneSpot(s.node, s.toward, 0), area: s.area }; }
const layoutOf = (key) => [...LAYOUTS, ...TOUGE_LAYOUTS].find((l) => l.key === key);

// 最終周チャレンジ（EQ027）の相手：決勝で前を走る車（架空のチーム）
const FINAL_RIVAL = () => ({ ...RIVAL_BY_ID.shin, id: 'eq_final', name: '首位のBRZ', team: 'ライバルチーム', skill: 0.92 });
export function eqRival(id) { return id === 'eq_final' ? FINAL_RIVAL() : RIVAL_BY_ID[id]; }

// ---------------- 本文の画面 ----------------
// paras を一段落ずつ表示（Enter / クリックで次へ、Esc で最後まで＝既読）。読み終えたら end（{info, items}）のメニュー
// 自動送り（B17）：A キー（パッドは Y）で 切 → 遅い → ふつう → 速い。段落の長さで待ち時間を変える [秒 = base + 1文字あたり]
// 1字あたりの秒：遅い 0.15（400字/分）・ふつう 0.11（約550字/分）・速い 0.075（800字/分）。日本語の平均は 400〜600字/分（低-4）
export const AUTO_SPEEDS = [null, { name: '遅い', base: 2.0, perChar: 0.15 }, { name: 'ふつう', base: 1.5, perChar: 0.11 }, { name: '速い', base: 1.0, perChar: 0.075 }];
export const autoWait = (lv, text) => { const a = AUTO_SPEEDS[lv]; return a ? a.base + a.perChar * text.length : null; };
function sceneDialog(g, eq, paras, end, { replay = false, part = '', offset = 0, spk: spk0 = null } = {}) {
  const log = el('div', { class: 'eq-log' });
  const hint = el('div', { class: 'hint q-next' });
  const autoLv = () => g.settings.storyAuto || 0;
  const setHint = () => {
    const a = AUTO_SPEEDS[autoLv()]?.name || '切';
    hint.textContent = g.input.hintFor(`▼ Enter / クリックで次へ　Esc：スキップ　A：自動送り（${a}）　↑↓・ホイール：読み返す`, `▼ A で次へ　B：スキップ　Y：自動送り（${a}）　十字↑↓・LB／RB：読み返す`);
  };
  setHint();
  const box = panel(null,
    el('div', { class: 'q-head' }, el('span', { class: 'q-type', style: { background: EQ_COLOR } }, eq.tag || `本編 ${eq.id}`), el('span', { class: 'q-title' }, eq.title)),
    el('div', { class: 'eq-meta' }, `${eq.place}　／　${eq.type}${part ? `　／　${part}` : ''}${replay ? '　／　回想' : ''}`),
    log, hint);
  // 立ち絵：話している人（本文から推定。data/portraits.js）。地の文では直前の話者を暗く残す
  const spk = spk0 || speakersOf(eq); // spk0：短縮版・統合した話の話者（eqView）
  const full = el('img', { class: 'full', alt: '' }), face = el('img', { class: 'face', alt: '' }), who = el('div', { class: 'who' });
  const stage = el('div', { class: 'eq-stage off' }, full, face, who);
  const cast = new Set(spk.map((x) => x.id).filter(Boolean));
  for (const id of cast) for (const f of ['', 'a', 'b']) new Image().src = portraitSrc(id, f); // 先読み
  let curId = null;
  const setStage = (k) => {
    const x = spk[offset + k];
    if (!x || !x.id) { if (x?.line) stage.classList.add('off'); return; } // 名前の無い人の台詞：立ち絵を消す
    const C = CHARS[x.id];
    if (x.id !== curId) { curId = x.id; full.src = portraitSrc(x.id); full.style.objectPosition = `${C.pos} 50%`; who.textContent = C.name; stage.classList.remove('enter'); void stage.offsetWidth; stage.classList.add('enter'); }
    stage.classList.remove('off');
    stage.classList.toggle('dim', !x.line);
    if (x.line && x.face) { face.src = portraitSrc(x.id, x.face); face.classList.add('on'); } else face.classList.remove('on');
  };
  const dlg = el('div', { class: 'screen dialog quest-talk eq-scene' }, stage, box);
  g.ui.appendChild(dlg);
  let i = 0, menu = null, off = null, finishing = false;
  const show = (p, k = i - 1) => {
    setStage(k);
    const say = /^[「『〈（]/.test(p);
    log.appendChild(el('p', { class: 'eq-p' + (say ? ' say' : '') }, p));
    log.scrollTop = log.scrollHeight;
  };
  let timer = null;
  const stopAuto = () => { clearTimeout(timer); timer = null; };
  const arm = () => { stopAuto(); const w = i > 0 && i <= paras.length ? autoWait(autoLv(), paras[i - 1]) : null; if (w != null && !menu && !finishing) timer = setTimeout(() => { timer = null; next(); }, w * 1000); };
  const close = () => { stopAuto(); off?.(); menu?.destroy(); dlg.remove(); g.input.pressed.clear(); };
  const finish = () => {
    stopAuto(); off?.(); off = null; hint.remove();
    if (end.info?.length) box.appendChild(el('div', { class: 'q-info' }, ...end.info.map((s) => el('div', {}, s))));
    menu = new Menu(g, end.items.map((it) => ({ ...it, action: () => { close(); it.action(); } })), { onBack: end.onBack ? () => { close(); end.onBack(); } : undefined });
    box.appendChild(menu.root);
  };
  const next = () => {
    if (menu || finishing) return;
    if (i < paras.length) { i++; show(paras[i - 1]); g.audio.beep(640, 0.02, 0.04); arm(); }
    else { finishing = true; finish(); } // finish で先にキー入力の登録を外す（入れ替わった配列にメニューが入るので、同じキー入力ではメニューは決定されない）
  };
  const skip = () => { if (menu || finishing) return; while (i < paras.length) { i++; show(paras[i - 1]); } finishing = true; finish(); };
  off = g.input.onKey((e) => {
    if (e.code === 'Enter' || e.code === 'Space' || e.code === g.settings.keys.interact) next();
    else if (e.code === 'Escape' || e.code === 'Backspace') skip();
    else if (e.code === 'KeyA' || e.code === 'PadY') { g.settings.storyAuto = (autoLv() + 1) % AUTO_SPEEDS.length; saveSettings(g.settings); setHint(); arm(); }
    else if (e.code === 'ArrowUp' || e.code === 'PageUp' || e.code === 'PadLB') { log.scrollTop -= e.code === 'ArrowUp' ? 60 : log.clientHeight * 0.8; stopAuto(); } // パッド：LB／RB で1ページ
    else if (e.code === 'ArrowDown' || e.code === 'PageDown' || e.code === 'PadRB') { log.scrollTop += e.code === 'ArrowDown' ? 60 : log.clientHeight * 0.8; if (!timer && log.scrollTop + log.clientHeight >= log.scrollHeight - 4) arm(); } // いちばん下まで戻ったら自動送りを再開
  });
  // ホイール・スクロールバーで読み返す（B17・#11）：上へ動かすと自動送りを止め、いちばん下まで戻ると再開
  const atBottom = () => log.scrollTop + log.clientHeight >= log.scrollHeight - 4;
  log.addEventListener('wheel', (e) => { if (e.deltaY < 0) stopAuto(); }, { passive: true });
  log.addEventListener('scroll', () => { if (!atBottom()) stopAuto(); else if (!timer) arm(); }, { passive: true });
  // クリックで次へ。スクロールバーのクリック・ドラッグ（押した位置がバーの上・押してから動いた・その間にスクロールした）では送らない
  let down = null;
  dlg.addEventListener('pointerdown', (e) => {
    const onBar = e.target === log && (e.offsetX >= log.clientWidth || e.offsetY >= log.clientHeight);
    down = { x: e.clientX, y: e.clientY, onBar, top: log.scrollTop };
  });
  dlg.addEventListener('click', (e) => {
    const d = down; down = null;
    if (d && (d.onBar || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || Math.abs(log.scrollTop - d.top) > 1)) return;
    if (!menu && !e.target.closest('.menu')) next();
  });
  next();
  return dlg;
}

// 第五部のスケジュールの話（data/season_scenes.js）。end：{info, items, onBack}
export const seasonScene = (g, eq, end) => { const V = eqView(eq, storyFull(g)); return sceneDialog(g, eq, V.paras, end, { spk: V.spk }); };

// 走行の説明（目的・コース・車・報酬）
function driveInfo(eq) {
  const d = eq.drive;
  if (d.kind === 'street') {
    const r = townRoute(d.area, d.from, d.to);
    return [`目的：${eq.objective}`, `走行：${d.label}`, `目的地：${d.goalLabel}（約${(r.dist / 1000).toFixed(1)}km）　制限時間：${fmtTime(streetLimit(d))}（ゆっくりでも間に合います）`, ...(d.goal ? [`課題：${goalText(d.goal)}`] : []), `時間切れ${d.goal ? '・課題を満たせなかった' : ''}ときは再挑戦できます`, `報酬：${fmtMoney(eq.reward || 0)}`];
  }
  const L = layoutOf(d.layout);
  const out = [`目的：${eq.objective}`, `走行：${d.label}　コース：${L.name}`];
  if (d.kind === 'battle') { const r = eqRival(d.rival); out.push(`相手：${r.name}（${CARS[r.car].name}）`); }
  if (d.kind === 'ta') out.push(`車：${CARS[d.car].name}（ガレージに無ければチームの車を借ります）　${d.targetName}：${fmtTime(d.target)}`);
  if (d.mode === 'lead') out.push('勝敗は問いません。最後まで走りきれば成功（リタイアは再挑戦）');
  if (d.mode === 'tour') out.push(`${eqRival(d.rival).name}の後ろを ${(d.dist / 1000).toFixed(0)}km。150m 以上離される・ペナルティ（壁に強く接触・追突）${d.penMax}回で失敗。抜いても失敗にはしませんが、先導に従って`);
  if (d.beat) out.push(`${eqRival(d.beat).name}（${CARS[eqRival(d.beat).car].name}）も出走。${eqRival(d.beat).name}より前でゴールすれば成功`);
  if (d.mode === 'final') out.push(`${d.gap}m 後ろからスタート。ゴールで前に出れば優勝`);
  if (d.kind === 'race' && !d.beat) out.push('8台で決勝。完走すれば成功（順位は問いません）');
  if (d.goal) out.push(`課題：${goalText(d.goal)}（満たせなかったときは再挑戦できます）`); // 短い走行の課題（B17）
  out.push(`報酬：${fmtMoney(eq.reward || 0)}`);
  return out;
}

// ---------------- 街から始める ----------------
// town：TownMode（session / hud / dialog / area / leaving を使う）
export function openEQ(g, town) {
  const st = g.story, eq = currentEQ(st);
  if (!eq) return;
  const done = eqObj(st, eq);
  const s = town.session;
  s.controlsEnabled = false; s.frozen = true;
  town.hud.prompt.style.display = 'none';
  const P = s.player.car;
  const ret = { x: P.x, z: P.z, h: P.h, area: town.area };
  const release = () => { town.dialog = null; s.controlsEnabled = true; s.frozen = false; town.poiCool = 0.5; g.input.pressed.clear(); };
  const V = eqView(eq, storyFull(g)), E = V.head ? { ...eq, ...V.head } : eq; // E：見出しの上書き（短縮版で削った場面。STORY_SHORT の head）
  if (!eq.drive || done) {
    const paras = eq.drive ? V.paras.slice(V.pre) : V.paras;
    town.dialog = sceneDialog(g, E, paras, {
      info: [eq.drive ? '目的達成' : `目的：${E.objective}`, ...cutInfo(eq)],
      items: [{ label: '閉じる', sub: '本編を進める', action: () => { const msg = completeEQ(g); release(); town.buildQuestMarkers(); town.hud.flash('本編', 3, msg); } }],
    }, { part: eq.drive ? '走行のあと' : '', offset: eq.drive ? V.pre : 0, spk: V.spk });
    return;
  }
  const go = eq.drive.kind === 'street' ? () => { release(); startStreet(g, town, eq, ret); } // 街の中の走行：エリアを出ずにこの場で
    : () => { release(); town.leaving = true; s.controlsEnabled = false; launchDrive(g, eq, ret); };
  town.dialog = sceneDialog(g, E, V.paras.slice(0, V.pre), {
    info: driveInfo(eq),
    items: [
      { label: '走行を開始する', sub: V.pre ? '' : '本文は走行のあとに再生されます', action: go },
      { label: 'あとにする', sub: '本編はいつでも再開できます（読んだところから）', action: release },
    ],
    onBack: release,
  }, { part: V.pre ? '走行の前' : '', spk: V.spk });
}

// 走行を始める（各モードは opts.story を受け取り、結果を eqDriveDone / 再挑戦で返す）
export async function launchDrive(g, eq, ret) {
  const d = eq.drive, L = layoutOf(d.layout), st = g.story;
  const story = { eq, ret };
  if (d.kind === 'battle') {
    const { BattleMode } = await import('./battle.js');
    g.transition(() => g.setMode(new BattleMode(g, { rival: eqRival(d.rival), layout: L, returnPos: ret, story })), 450);
  } else if (d.kind === 'race') {
    const { RaceWeekendMode } = await import('./raceweekend.js');
    const { TownMode } = await import('./town.js');
    const mine = activeCar(st);
    const cls = classOfPwr(pwrOf(mine.carId, mine.equipped, mine.setup)).id;
    const entrants = pickEntrants(cls, defeatedCount(st), 24, { key: L.key, withId: d.with || null });
    if (d.with && !entrants.includes(d.with)) entrants[entrants.length - 1] = d.with; // 話の相手を必ず出走させる
    // 予選は省略：ライバルの参考タイム順に並べ、自分は真ん中のグリッド
    const qualify = Object.fromEntries(entrants.map((id) => [id, refLap(L.key, id) || 99]));
    const sorted = Object.values(qualify).sort((a, b) => a - b);
    qualify.player = (sorted[3] + sorted[4]) / 2;
    mine.fuel = CARS[mine.carId].tank || 50;
    const wk = { layout: L, cls, entrants, money: { fee: 0, prize: Array(8).fill(0) }, returnPos: ret, townMode: TownMode, practice: null, qualify, done: { practice: true, qualify: true }, laps: d.laps, story };
    g.transition(() => g.setMode(new RaceWeekendMode(g, { wk, phase: 'race' })), 450);
  } else {
    const { PracticeMode } = await import('./practice.js');
    let car = activeCar(st);
    if (d.car && car.carId !== d.car) car = st.garage.find((c) => c.carId === d.car) || { carId: d.car, equipped: { ...CARS[d.car].stock }, color: PLAYER.color, setup: null };
    g.transition(() => g.setMode(new PracticeMode(g, { layout: L, carId: car.carId, equipped: car.equipped, setup: car.setup || null, color: car.color, kind: d.kind === 'ta' ? 'ta' : 'free', story })), 450);
  }
}

// ---------------- 街の中の走行（kind 'street'。B17・#44） ----------------
// 依頼と同じ QuestRunner で目的地まで走る（目的地の光の輪・ミニマップの GOAL・残り時間・ひとこと）。ゲージ・減点はなし
// 終わりは town.endQuest → q.onEnd（依頼の結果画面・報酬・達成記録は通さない）。時間切れ・あきらめた → 再挑戦／街に戻る
export const streetLimit = (d) => questLimit(townRoute(d.area, d.from, d.to).dist, { pace: d.pace, extra: d.extra });
export function streetQuest(eq, onEnd) {
  const d = eq.drive;
  return {
    id: `eq_${eq.id}`, type: 'taxi', title: `本編 ${eq.id}「${eq.title}」`, area: d.area,
    start: { node: d.from }, goal: { node: d.to, label: d.goalLabel },
    client: { name: PLAYER.name, desc: '' }, chat: eq.chat || {}, eq: true, onEnd,
  };
}
function startStreet(g, town, eq, ret) {
  const d = eq.drive, s = town.session;
  if (town.area !== d.area) { town.hud.flash(`本編 ${eq.id}`, 2.5, `${AREAS[d.area].name}で始めます`); return; }
  const route = townRoute(d.area, d.from, d.to);
  let R = null; // 走行中の QuestRunner（終わったときには town.quest が片付いているので、ここに持っておく）
  const q = streetQuest(eq, (res) => {
    if (res.ok && d.goal) { const gc = goalCheck(d.goal, { hitsTotal: R?.eqHits || 0 }); if (!gc.ok) res = { ok: false, reason: `着いたが、課題「${goalText(d.goal)}」：${gc.msg}` }; } // 短い走行の課題（B17）
    if (res.ok) { const P = s.player.car; eqDriveDone(g, { eq, ret: { x: P.x, z: P.z, h: P.h, area: town.area } }, `${d.goalLabel}に着いた`); return; } // 走行後の本文は着いた場所から
    if (town.leaving || g.mode !== town) return; // エリアの移動（目的は未達成のまま）
    s.controlsEnabled = false; s.frozen = true;
    town.dialog = eqFailDialog(g, { eq, ret }, `${res.reason}。${d.goalLabel}まで、もう一度。`, () => {
      town.dialog = null; s.controlsEnabled = true; s.frozen = false;
      s.player.car.place(ret.x, ret.z, ret.h, 0); g.rig.reset?.(); // 開始の場所から走り直す
      startStreet(g, town, eq, ret);
    });
  });
  town.startQuest(q, route, streetLimit(d));
  // 依頼の種類の表示（HUD の見出し・色）と判定（ゲージなし・停車は不要）を本編用に
  town.quest.runner.T = { name: `本編 ${eq.id}`, color: EQ_COLOR, stop: false };
  town.quest.runner.rule = {};
  R = town.quest.runner; const draw = R.drawHud.bind(R);
  R.drawHud = () => { draw(); const c = town.hud.tr.querySelector('.q-cl'); if (c) c.textContent = `本編「${eq.title}」${d.goal ? `　課題：${goalText(d.goal)}（接触 ${R.eqHits || 0}回）` : ''}`; }; // 「依頼主：」の行を本編の題に
  // 課題（強い接触の回数）：QuestRunner は接触の続くフレームを毎回数えるので、1秒以内の続けての接触は1回にまとめる（速度の変化 GOAL_HIT_DV m/s 超）
  if (d.goal) {
    const up = R.update.bind(R), E = R.o.entry;
    R.eqHits = 0; R.eqHitT = -9; E.impactDv = 0; // 街で前にぶつけた分（session は最大値を残す）を数えない
    R.update = (dt) => { const dv = E.impactDv || 0; E.impactDv = 0; if (dv > GOAL_HIT_DV) { if (R.t - R.eqHitT > 1) R.eqHits++; R.eqHitT = R.t; } return up(dt); };
  }
  town.hud.flash(`本編 ${eq.id}`, 1.8, `${d.label}：${d.goalLabel}へ`);
}

// 走行の目的を達成した：記録・報酬・オートセーブ → 街に戻って走行後の本文
export async function eqDriveDone(g, story, message = '') {
  const st = g.story, S = eqState(st), eq = story.eq;
  if (currentEQ(st) === eq && S.objId !== eq.id) {
    S.objId = eq.id;
    st.money += eq.reward || 0;
    saveGame(st);
  }
  const { TownMode } = await import('./town.js');
  g.transition(() => g.setMode(new TownMode(g, { returnPos: story.ret, area: story.ret.area, message: message || '目的達成', eqScene: true })));
}

// 走行の目的を達成できなかった：再挑戦 / 街に戻る
export function eqFailDialog(g, story, reason, retry) {
  const box = panel('本編：目的未達成',
    el('div', { class: 'q-head' }, el('span', { class: 'q-type', style: { background: EQ_COLOR } }, `本編 ${story.eq.id}`), el('span', { class: 'q-title' }, story.eq.title)),
    el('div', { class: 'hint' }, reason),
    el('div', { class: 'hint' }, `目的：${story.eq.objective}`));
  const dlg = el('div', { class: 'screen dialog result' }, box);
  const close = () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); };
  const menu = new Menu(g, [
    { label: '再挑戦する', action: () => { close(); retry(); } },
    { label: '街に戻る', sub: '本編はいつでも再挑戦できます', action: async () => { close(); const { TownMode } = await import('./town.js'); g.transition(() => g.setMode(new TownMode(g, { returnPos: story.ret, area: story.ret.area, message: '本編：再挑戦できます' }))); } },
  ]);
  box.appendChild(menu.root);
  g.ui.appendChild(dlg);
  return dlg;
}

// 完了：次の一話だけを解放してオートセーブ。戻り値は街に出すメッセージ
export function completeEQ(g) {
  const st = g.story, S = eqState(st), eq = currentEQ(st);
  if (!eq) return '';
  const part0 = storyPart(st);
  S.log[eq.id] = new Date().toISOString();
  delete S.objId;
  const skipped = fillSkippedEQ(st); // 統合・削除した話も完了（第6段階 C4）
  // EQ020「最初のスポンサー」：本編の会社（サンライズ測器）と最初の契約。ここからスポンサー・クラウドファンディングが動く
  let spon = '';
  if (eq.id === 'EQ020') { const T = teamState(st); T.open = true; if (!T.sponsors.some((c) => c.id === 'sokki')) { T.offers = T.offers.filter((x) => x !== 'sokki'); acceptOffer(st, 'sokki'); spon = `　／　${SPONSOR_BY_ID.sokki.name}と契約（ポーズメニュー「チーム運営」）`; } }
  saveGame(st);
  const part = storyPart(st), x = nextEQ(st);
  const nxt = part > part0 ? `　／　${partLabel(part0)} 了 → ${partLabel(part)}` : '';
  const nx = !x ? '　／　本編の話はここまで' : x.block ? `　／　次の本編：${x.eq.id}「${x.eq.title}」は${x.block.replace('始まります', '始められます')}` : `　／　次の本編：${x.eq.id}「${x.eq.title}」（${x.eq.spot.name}）`;
  const cut = skipped.filter((id) => EQ_SETUP[id].cut);
  const cm = cut.length ? `　／　${cut.join('・')}はあらすじのみ（全文は回想で）` : '';
  return `${eq.id}「${eq.title}」完了${eq.milestone ? `　— ${eq.milestone}` : ''}${spon}${cm}${nxt}${nx}`;
}

// ---------------- ポーズメニュー ----------------
export function eqMenuItems(g, town, closeMenu) {
  const st = g.story;
  if (!eqUnlocked(st)) return [partItem(g, town, closeMenu), { label: '本編：TEAM OVERTAKE', disabled: true, sub: '不知火ゼロ（西池袋）に勝つと始まります（第一部の目標）' }];
  const x = nextEQ(st), eq = x?.eq;
  const items = [partItem(g, town, closeMenu)];
  if (x && !x.block) {
    const here = eq.spot.area === town.area;
    const ok = eq.spot.anywhere && !town.quest;
    items.push({
      label: `本編：${eq.id}「${eq.title}」${eqObj(st, eq) ? '（続きから）' : ''}`, disabled: !ok,
      sub: `${eq.objective}　／　${ok ? 'ここから始められます' : `${AREAS[eq.spot.area].name}「${eq.spot.name}」のマーカー（オレンジ）で始めます${here ? '' : '（エリア切り替えで移動）'}`}`,
      action: () => { closeMenu(); openEQ(g, town); },
    });
  } else if (x) items.push({ label: `本編：${eq.id}「${eq.title}」`, disabled: true, sub: x.block });
  else items.push({ label: '本編：TEAM OVERTAKE の話はここまで', disabled: true, sub: 'ニュル出場に向けた準備（資金・ドライバー・ライセンス）は今後の物語で' });
  const n = eqDoneCount(st);
  items.push({ label: `本編の回想・チームの記録（${n}話）`, disabled: !n, sub: '読み終えた話を読み返す（報酬はありません）', action: () => { closeMenu(); eqRecall(g, town); } });
  return items;
}

// 首都高・南横浜・ニュルのポーズの「物語」「車・チーム」（第5段階 #30 の続き）：街と同じ項目を出す
//   本編の開始・ガレージ・スケジュールは街（西池袋など）でしか開けないので、選ぶとその場所へ移動する（説明つき）
//   host：各モード（paused・dialog・quest・area を持つ）。go(make)：モードの切り替え。TownMode・GarageMode は呼び出し側から（循環 import を避ける）
//   abroad：スケジュールのドイツの週（日本の街へは戻れない）　scheduleHere：このモードでスケジュール（週の行動）を開ける（ニュル）　garage：このモードのガレージ（ニュルは T13）
//   戻り値：{ story: 物語の項目, team: 車・チームに足す項目 }
export function freePauseItems(g, host, { go, TownMode, GarageMode, abroad = false, scheduleHere = false, garage = null }) {
  const st = g.story;
  const busy = host.quest ? '依頼の途中は移動できません（依頼をあきらめるか、達成してから）' : abroad ? 'ドイツにいる週は日本の街へ戻れません（週を終えて帰国）' : '';
  const west = () => go(() => new TownMode(g, { area: 'west', returnPos: areaStart('west') }));
  const story = [partItem(g, host, () => {})];
  if (!eqUnlocked(st)) story.push({ label: '本編：TEAM OVERTAKE', disabled: true, sub: '不知火ゼロ（西池袋）に勝つと始まります（第一部の目標）' });
  else {
    const x = nextEQ(st), eq = x?.eq;
    if (x && !x.block) {
      const A = AREAS[eq.spot.area];
      story.push({
        label: `本編：${eq.id}「${eq.title}」${eqObj(st, eq) ? '（続きから）' : ''}`, disabled: !!busy,
        sub: `${eq.objective}　／　${busy || `${A.name}「${eq.spot.name}」のマーカー（オレンジ）で始めます。選ぶとそこへ移動します`}`,
        action: () => go(() => new TownMode(g, { area: eq.spot.area, returnPos: eqSpot(eq) })),
      });
    } else if (x) story.push({ label: `本編：${eq.id}「${eq.title}」`, disabled: true, sub: x.block });
    else story.push({ label: '本編：TEAM OVERTAKE の話はここまで', disabled: true, sub: 'ニュル出場に向けた準備（資金・ドライバー・ライセンス）は今後の物語で' });
    const n = eqDoneCount(st);
    story.push({ label: `本編の回想・チームの記録（${n}話）`, disabled: !n, sub: '読み終えた話を読み返す（報酬はありません）', action: () => eqRecall(g, host) });
  }
  story.push({
    label: `依頼一覧（${postedQuests(st).length}件）`, sub: '届いている依頼と依頼主のいるエリア。マップの★の場所で止まって Enter',
    action: () => {
      host.paused = true;
      const back = () => { g.input.pressed.clear(); host.paused = false; };
      const items = questListItems(st).map((it) => ({ ...it, action: back }));
      pauseMenu(g, '依頼一覧', [...(items.length ? items : [{ label: '（いまは依頼がありません）', disabled: true }]), { label: '戻る', action: back }], back);
    },
  });
  const team = [garage || {
    label: 'ガレージ', disabled: !!busy,
    sub: busy || `所有車${st.garage.length}台：乗り換え・セッティング。ガレージは西池袋にあります（選ぶとガレージを開き、出ると西池袋の GS 前から）`,
    action: () => go(() => new GarageMode(g, { area: 'west', returnPos: areaStart('west'), view: g.rig?.mode, townMode: TownMode })),
  }];
  // スケジュール：週の行動（ライセンス・レース）を開けるのは街とニュル
  const sch = scheduleMenuItem(g, host, () => {});
  if (scheduleHere) team.push(...sch);
  else if (sch.length) team.push({ ...sch[0], disabled: !!busy, sub: `${sch[0].sub}　／　${busy || '週の行動は街で選びます。選ぶと西池袋へ戻ります'}`, action: west });
  team.push(...teamMenuItem(g, host, () => {}));
  team.push(...titleMenuItem(g, host)); // 戦績・称号（第6段階）
  return { story, team };
}

function eqRecall(g, town, at = null) {
  const st = g.story;
  town.paused = true;
  const back = () => { g.input.pressed.clear(); town.paused = false; };
  const full = storyFull(g);
  // 統合・削除した話も並べる（第6段階 C5）。統合・削除した話は全文で読む（短縮版では統合先の本文に入っている／あらすじだけ）
  const done = EQ_SEQ_ALL.filter((e) => eqDone(st, e.id));
  const ms = done.filter((e) => e.milestone);
  const box = panel('TEAM OVERTAKE — 回想・チームの記録',
    el('div', { class: 'hint' }, ms.length ? `チームの記録：${ms.map((e) => e.milestone).join('　／　')}` : 'チームの記録：まだありません'));
  const dlg = el('div', { class: 'screen dialog' }, box);
  const close = () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); };
  const reopen = (k) => () => { town.dialog = null; eqRecall(g, town, k); };
  const read = (e, k) => {
    const skip = EQ_SKIP[e.id], V = skip ? { paras: e.paras, spk: null } : eqView(e, full);
    close();
    town.dialog = sceneDialog(g, V.head ? { ...e, ...V.head } : e, V.paras, { items: [{ label: '閉じる', action: reopen(k) }], onBack: reopen(k) }, { replay: true, spk: V.spk, part: skip ? '全文' : full ? '' : '短縮版' });
  };
  const items = done.map((e, k) => {
    const S = EQ_SETUP[e.id];
    const tag = S.cut ? '（あらすじ・全文で読む）' : S.merge ? `（${S.merge}と一緒に読んだ話・全文で読む）` : '';
    const sub = S.cut ? `${partLabel(e.part)}　${STORY_SHORT[e.id]?.summary || ''}` : `${partLabel(e.part)}　${e.place}　${e.type}`;
    return { label: `${e.id}「${e.title}」${tag}`, sub, action: () => read(e, k + 1) };
  });
  const menu = new Menu(g, [
    { label: `本文：${full ? '全文' : '短縮版'}（Enter で切り替え）`, sub: '短縮版は台詞を残して地の文を削った本文。全文は原作どおり（統合した話もつなげて読む）。本編・第五部の話に使います（共通設定でも変えられます）', action: () => { g.settings.storyText = full ? 'short' : 'full'; saveSettings(g.settings); close(); eqRecall(g, town, 0); } },
    ...items,
    { label: '戻る', action: () => { close(); back(); } },
  ], { className: 'scroll', onBack: () => { close(); back(); }, index: at ?? Math.max(0, done.length) });
  box.appendChild(menu.root);
  g.ui.appendChild(dlg);
}


// ---------------- 部の進み・手がかり ----------------
export function partItem(g, town, closeMenu) {
  const st = g.story, n = storyPart(st);
  const clue = n === 1 ? `　手がかり ${Math.min(clueCount(st), CLUE_NEED)}/${CLUE_NEED}${clueCount(st) >= CLUE_NEED ? '（ゼロが西池袋に現れた）' : ''}` : '';
  return { label: `ストーリー：${partLabel(n)}`, sub: n > 8 ? 'すべての部を越えました' : `目標：${partOf(n).goal}${clue}`, action: () => { closeMenu(); partsDialog(g, town); } };
}

function partsDialog(g, town) {
  const st = g.story, n = storyPart(st), G = partGates(st);
  town.paused = true;
  const rows = PARTS.map((P, i) => el('div', { class: 'sp-row' + (P.n === n ? ' now' : '') },
    el('b', {}, `${G[i] && P.n < n ? '✔' : P.n === n ? '▶' : '・'} ${partLabel(P.n)}`),
    el('div', { class: 'hint' }, `${P.goal}　／　関門：${P.gate}`)));
  const got = CLUES.filter((c) => prog(st).clues[c.id]);
  const clueBox = zeroDefeated(st) ? null : el('div', { class: 'part-clues' },
    el('b', {}, `不知火ゼロの手がかり ${Math.min(got.length, CLUE_NEED)}/${CLUE_NEED}${got.length >= CLUE_NEED ? '　— ゼロが西池袋に現れた' : ''}`),
    ...got.map((c) => el('div', { class: 'hint' }, `${c.who}：${c.text}`)),
    ...(got.length >= CLUE_NEED ? [] : CLUES.filter((c) => !prog(st).clues[c.id]).map((c) => { const Q = c.quest && QUEST_BY_ID[c.quest]; return el('div', { class: 'hint' }, `？？？（${clueGroup(c)}）の誰か — ${Q ? `依頼「${Q.title}」（${Q.area === 'east' ? '東池袋' : '西池袋'}）を達成する` : '街のバトルで勝つ（マップの黄色い輪が噂の相手）'}`); })),
    el('div', { class: 'hint' }, got.length >= CLUE_NEED ? '西池袋を流している黒い86（不知火ゼロ）の後ろでパッシングしてバトル' : `まだ ${CLUES.length - got.length} 人が何かを知っている。西池袋・東池袋の走り屋に勝つ／依頼を達成すると話が聞ける`));
  const box = panel('ストーリー — 全八部', ...rows, clueBox);
  const dlg = el('div', { class: 'screen dialog story-parts' }, box);
  const close = () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); town.paused = false; };
  const menu = new Menu(g, [{ label: '戻る', action: close }], { onBack: close });
  box.appendChild(menu.root);
  g.ui.appendChild(dlg);
}

// 街に戻ったときの知らせ：新しい手がかり（会話の画面）・部の切り替わり（大きな表示）。town.dialog が空いているときだけ
// 戻り値：何か出したら true
export function storyNotices(g, town) {
  const st = g.story;
  if (town.dialog) return false;
  const P = prog(st), news = syncClues(st), n = storyPart(st);
  if (news.length) {
    const s = town.session;
    s.controlsEnabled = false; s.frozen = true;
    const cnt = clueCount(st), appear = cnt >= CLUE_NEED && cnt - news.length < CLUE_NEED;
    const box = panel('手がかり',
      ...news.map((c) => el('div', { class: 'clue' }, el('div', { class: 'q-client' }, el('b', {}, c.who)), el('div', { class: 'enc-line' }, c.text))),
      el('div', { class: 'reward' }, `不知火ゼロの手がかり ${Math.min(cnt, CLUE_NEED)}/${CLUE_NEED}`),
      appear ? el('div', { class: 'hint' }, '噂が広まった。……黒い86が、西池袋に現れた。') : null);
    const dlg = el('div', { class: 'screen dialog result' }, box);
    g.ui.appendChild(dlg);
    const close = () => {
      menu.destroy(); dlg.remove(); g.input.pressed.clear(); town.dialog = null; s.controlsEnabled = true; s.frozen = false; town.poiCool = 0.5;
      if (appear) town.zeroAppear?.();
      storyNotices(g, town);
    };
    const menu = new Menu(g, [{ label: 'OK', action: close }], { onBack: close });
    box.appendChild(menu.root);
    town.dialog = dlg;
    g.audio.beep(880, 0.15, 0.12);
    saveGame(st);
    return true;
  }
  if (n > (P.seenPart || 0)) {
    const first = !P.seenPart;
    P.seenPart = n;
    if (n > 8) town.hud.flash('全八部 完', 4, 'TEAM OVERTAKE の物語はここまで');
    else town.hud.flash(partLabel(n), 4, `${first ? '' : '新しい部が始まった　— '}${partOf(n).goal}`);
    saveGame(st);
  }
  // 第五部から：レーシング仕様の GR86（カルマ仕上げ）
  if (raceCarOpen(st) && !st.raceCar) {
    raceCar(st);
    const s = town.session;
    s.controlsEnabled = false; s.frozen = true;
    const box = panel('レーシングマシン',
      el('div', { class: 'q-client' }, el('b', {}, 'カルマ')),
      el('div', { class: 'enc-line' }, '「公道の足は、そのまま残します。レースの週だけ、私が組み替えます。ロールケージ、フルバケ、車高調、ブレーキ、羽。終わったら全部外して、ちゃんと元に戻しますから」'),
      el('div', { class: 'enc-line' }, 'ガレージのシャッターが上がると、白い 86 が赤いストライプをまとって待っていた。ドアには丸いゼッケン、86。'),
      el('div', { class: 'reward' }, `${RACE_CAR_NAME} が使えるようになった`),
      el('div', { class: 'hint' }, '正式なレース（サーキットレース・耐久レース）はこの車で出る。ガレージの別枠でセッティングとタイヤのコンパウンドを変えられる。サーキット走行会では公道仕様と選べる。'));
    const dlg = el('div', { class: 'screen dialog result eq-scene' }, portraitStage('karma', 'a'), box); // カルマの立ち絵（笑顔）
    g.ui.appendChild(dlg);
    const close = () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); town.dialog = null; s.controlsEnabled = true; s.frozen = false; town.poiCool = 0.5; storyNotices(g, town); };
    const menu = new Menu(g, [{ label: 'OK', action: close }], { onBack: close });
    box.appendChild(menu.root);
    town.dialog = dlg;
    g.audio.beep(880, 0.15, 0.12);
    saveGame(st);
    return true;
  }
  if (town.area && !town.quest && ['west', 'east'].includes(town.area) && kansaiNotice(g, town, town.area, () => storyNotices(g, town))) return true; // 第四部の寄り道「関西遠征」（kansai.js）
  if (teamNotices(g, town, () => storyNotices(g, town))) return true; // スポンサーの支援金・クラウドファンディング・オファー（第四部から）
  return scheduleNotices(g, town, () => storyNotices(g, town)); // 第五部からのスケジュール（週の結果・ドイツ行き）
}
export { storyPart } from '../data/storyparts.js';
