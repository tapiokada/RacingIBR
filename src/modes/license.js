// ストーリー：ライセンス試験（TEAM OVERTAKE のライセンスセンター）
// ・openLicenseCenter：段階（国内B・国内A …）と試験の一覧、ブリーフィング、筆記試験、ドライバー評価（5項目）
// ・LicenseTestMode：実技試験（つくば山麓サーキット TC2000・ノーマル GR86 固定）。ゴースト（お手本 AI／自己ベスト）、リプレイ、
//   判定（src/license/engine.js の LicenseRun）と結果の分析（不合格の理由）
// 記録は story.licenses（セーブは各エリアの GS。ほかの記録と同じ）
import { tuneSpecFn, tuneTest } from '../data/tune86.js';
import { newCond, drainStamina, restStamina, fatigueFilter, hitDamage, repairDamage, applyDamage, condText } from '../physics/driver.js';
import { scheduleTestLock, triesInfo } from '../data/schedule.js';
import { triesText, triesBox } from '../ui/tries.js';
import { h24EvoResult } from './scheduleui.js';
import { evoTimeline, evoAwards, evoResume } from '../data/schedule.js';
import { noaRemark } from '../data/storyparts.js';
import { attachSpeaker, portraitStage, zeroCheer, zeroCheerText } from '../ui/portrait.js';
import { teamPhotos, photoCard, savePhoto } from '../ui/photo.js';
import * as THREE from 'three';
import { DriveSession, Recorder } from '../session.js';
import { Hud } from '../ui/hud.js';
import { el, Menu, panel } from '../ui/ui.js';
import { CARS, PLAYER } from '../data/cars.js';
import { LAYOUTS, areaOfLayout } from '../data/map.js';
import { fmtTime, putReplay, getReplay } from '../save.js';
import { buildCarModel, syncCarModel } from '../render/carModel.js';
import { VIEW_NAMES } from '../render/cameras.js';
import { pauseMenu, Countdown } from './common.js';
import { coursePath } from './town.js';
import { ReplayMode } from './replay.js';
import { RaceAI } from '../ai.js';
import { buildSpec } from '../physics/spec.js';
import {
  STAGES, STAGE_TEST_COUNT, TOTAL_TESTS, HIDDEN_TITLE, INSTRUCTOR, LICENSE_CAR, LICENSE_LAYOUT, TEST_BY_ID, stageTests, testLocked, grantInfo,
  MEDALS, MEDAL_NAME, MEDAL_COLOR, medalOf, higherBetter, fmtMedalValue, fmtBest, bestOld, licState, testRec, hasLicense, stageOpen, testPassed,
  recordResult, checkExempt, SKILLS, driverRatings, teamRatings, makeQuiz, quizReview, quizKey, FLAGS, testCar, carDef, licenseChassis, testLayoutKey, h24Grid,
} from '../data/licenses.js';
import { LicenseRun, DemoSim, carsOverlap, pitBoxPose, makeDemoDriver, prepLicenseCar, fuelOf, otherAI, LodTraffic, suspendState, restoreState, SC_GAP } from '../license/engine.js';
import { saveGame as saveGame0, autoSave } from '../save.js';
// タイトルの LICENSE CHALLENGE でオートセーブから読んだときは、オートセーブへ書き戻す（手動の枠を上書きしない）
export const saveGame = (st) => (st._chAuto ? autoSave(st) : saveGame0(st));
import { PitStop } from './pitstop.js';
import { AIPit } from './aipit.js';
import { boxSOf } from '../license/engine.js';
import { COMPOUNDS } from '../physics/racetire.js';
import { Rain } from '../render/rain.js';
import { Night } from '../render/night.js';
import { RaceWeekendMode } from './raceweekend.js';
import { makeLicenseWk, hasSuspend, clearSuspend } from '../license/race.js';

const KMH = 3.6;
const layoutOf = (t = null) => LAYOUTS.find((l) => l.key === (t ? testLayoutKey(t) : LICENSE_LAYOUT));
const GHOST_NAMES = { ai: 'お手本（AI）', best: '自己ベスト', none: 'なし' };
// 無線の指示の文（{time}・{liters}・{tol} を値に）
// IC-11：隊列に追いついたか（SC から catchT 秒後からは、前の車まで SC_GAP m 以内を保つ）
const scGapTxt = (run, T) => {
  if (run.gapNow == null) return '';
  const g = run.gapNow, ok = g <= SC_GAP, gt = g > 5000 ? '--' : `${g.toFixed(0)}m`;
  return `<div class="lbl">前の車まで <b class="${ok ? '' : 'neg'}">${gt}</b>（${SC_GAP}m 以内で追いついた）</div>`
    + `<div class="lbl">${run.catchLeft > 0 ? `追いつくまで 残り <b>${run.catchLeft.toFixed(0)}秒</b>${ok ? '（追いついた）' : ''}` : ok ? '追いついた：このまま 60m 以内を保つ' : '<b class="neg">離れすぎ</b>'}</div>`;
};
const radioText = (R) => R.text.replace('{time}', fmtTime(R.time ?? 0)).replace('{liters}', String(R.liters)).replace('{tol}', String(R.tol));
const SUSPENDABLE = { mixed: true, endu: true, nls: true };
const CP_PENALTY = 60; // チェックポイントから再開したときに失う秒数（A11）
// 試験の知らせ。「警告 1/3：理由」は大きい文字を「警告 1/3」だけにして、理由は下の小さい文字に（長いと画面からはみ出す）
// チームメイトの評価（スケジュールの行動で伸びた分を足した値）。名前は交代のメニューの表記（白鷺ノア → ノア）
function mateRating(st, who) {
  const name = who === '白鷺ノア' ? 'ノア' : who;
  return teamRatings(st).find((m) => m.name === name)?.v || null;
}
function flashMsg(hud, m) {
  const k = m.indexOf('：');
  if (/^警告/.test(m) && k > 0) hud.flash(m.slice(0, k), 1.8, m.slice(k + 1)); else hud.flash(m, 1.2);
}
const CODE60_COLOR = '#7b3fc4'; // Code 60 の旗の色（紫）
const KIND_NAME = { quiz: '筆記', stop: '制動・停止', slalom: 'スラローム', section: '区間タイム', gymkhana: 'ジムカーナ', line: 'ライン評価', pit: 'ピット', flags: 'フラッグ', overtake: '追い越し', laps: '周回', start: 'スタート', rolling: 'ローリングスタート', defend: 'ディフェンス', blue: '青旗', sc: 'セーフティカー', race: '模擬レース', mixed: '混走・連続周回', endu: '耐久', nls: 'NLS 決勝' };

// ニュル24h の決勝：予選（gridFrom）の自己ベストからクラスのグリッド（予選の記録がなければ test.grid.me）
function gridOf(st, t) {
  if (!t.gridFrom) return t.grid?.me;
  const Q = TEST_BY_ID[t.gridFrom], r = testRec(st, t.gridFrom);
  return (r?.medal && h24Grid(r.best, Q.medal.gold)) || t.grid.me;
}
const withGrid = (st, t) => (t.gridFrom ? { ...t, grid: { ...t.grid, me: gridOf(st, t) } } : t);
// レースの時刻（ニュル24h）：hour → 「1日目 15:30」
function clockText(hour) {
  const d = Math.floor(hour / 24), h = hour - d * 24, hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
  return `${d ? '2日目' : '1日目'} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
// 試験の車両・会場の説明
function carText(t) {
  const d = testCar(t), parts = t.car === 'nring' ? `${d.name}（借り物。2.5L 4気筒 約350PS・レース用の足回りとブレーキ・レーシングタイヤ・クロスミッション）` : d.chassis ? `${d.name}（${d.chassisDesc}）` : t.car && t.car !== 'normal' ? `${d.name}（レーシングタイヤ・サーキット車高調・ビッグキャリパー）` : `ノーマル ${CARS[LICENSE_CAR].name}（セッティング・チューニングなし）`;
  const fuel = t.fuel != null ? `燃料 ${t.fuel}L` : t.kind === 'race' ? '燃料・タイヤは自分で管理' : '満タン';
  return `${parts}・${fuel}／${layoutOf(t).name}${t.wet ? '（雨・ウェット）' : ''}`;
}
const ROLE_COLOR = { wreck: 0x8a1a1a, slow: 0xe8c020, fast: 0xff7a00, sc: 0xf4f4f4 };
const ROLE_MAP = { wreck: '#ff3030', slow: '#ffd400', fast: '#ff8a00', sc: '#ffffff' };
// 車の上から見た図（右上）：4輪のタイヤの残り[%]（色：緑 → 黄 → 赤）と、傷んだ箇所（test.damage.grip が 1 未満の輪）の損傷[%]
// 並び：0 左前・1 右前・2 左後・3 右後（vehicle.js の輪の順）
const WHEEL_NAME = ['左前', '右前', '左後', '右後'];
const lifeCol = (l) => (l >= 0.6 ? '#3ddc6a' : l >= 0.35 ? '#ffd23f' : '#ff4d5e');
function carDiagram(car, T, run) {
  const rt = car.rt, D = T.damage, bad = D ? D.grip.map((g, i) => (g < 1 ? i : -1)).filter((i) => i >= 0) : [];
  const W = 190, H = 150, cx = W / 2, bodyW = 54, bodyH = 104, by = 22;
  const wx = [cx - bodyW / 2 - 4, cx + bodyW / 2 + 4], wy = [by + 18, by + bodyH - 18]; // 輪の中心
  let g = `<rect x="${cx - bodyW / 2}" y="${by}" width="${bodyW}" height="${bodyH}" rx="16" fill="#26313f" stroke="#c9d4e2" stroke-width="2"/>`
    + `<path d="M${cx - 18} ${by + 30} L${cx + 18} ${by + 30} L${cx + 14} ${by + 46} L${cx - 14} ${by + 46} Z" fill="#5b6b80"/>` // 前の窓
    + `<text x="${cx}" y="${by - 6}" fill="#e8eef6" font-size="11" text-anchor="middle">▲ 前</text>`;
  for (let i = 0; i < 4; i++) {
    const x = wx[i % 2], y = wy[i >> 1], l = rt ? rt.life[i] : null, isBad = bad.includes(i), left = i % 2 === 0;
    const tw = 12, th = 26, col = l == null ? '#8a96a8' : lifeCol(l);
    g += `<rect x="${x - tw / 2}" y="${y - th / 2}" width="${tw}" height="${th}" rx="3" fill="#111" stroke="${isBad ? '#ff4d5e' : col}" stroke-width="${isBad ? 3 : 2}"${isBad ? ` stroke-opacity="${(0.55 + 0.45 * Math.sin(performance.now() / 120)).toFixed(2)}"` : ''}/>`; // 右上は毎フレーム書き直すので、点滅は時刻から
    if (l != null) g += `<rect x="${x - tw / 2 + 2}" y="${y - th / 2 + 2 + (th - 4) * (1 - l)}" width="${tw - 4}" height="${(th - 4) * l}" rx="1" fill="${col}"/>`;
    if (l != null) g += `<text x="${left ? x - 11 : x + 11}" y="${y + 5}" fill="${col}" font-size="14" font-weight="800" text-anchor="${left ? 'end' : 'start'}">${Math.round(l * 100)}%</text>`;
    if (isBad) g += `<circle cx="${x + (left ? 14 : -14)}" cy="${y}" r="7" fill="#ff4d5e"/><text x="${x + (left ? 14 : -14)}" y="${y + 4}" fill="#fff" font-size="11" font-weight="900" text-anchor="middle">!</text>`;
  }
  if (D && bad.length) { // 車体の中に、傷んだ箇所と損傷[%]（赤）
    const k = Math.min(1, run.dmg / D.max), c = k >= 0.85 ? '#ff4d5e' : k >= 0.7 ? '#ffb15a' : '#ffd23f';
    g += `<text x="${cx}" y="${by + 66}" fill="${c}" font-size="10" font-weight="700" text-anchor="middle">${bad.map((i) => WHEEL_NAME[i]).join('・')}サス</text>`
      + `<text x="${cx}" y="${by + 84}" fill="${c}" font-size="17" font-weight="900" text-anchor="middle">${Math.round(run.dmg * 100)}%</text>`;
  }
  let html = `<div class="lic-car"><div class="lic-car-t">タイヤの残り${T.tireMin != null ? `<small>（${Math.round(T.tireMin * 100)}% 以上）</small>` : ''}</div><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${g}</svg>`;
  if (D) {
    const k = Math.min(1, run.dmg / D.max), c = k >= 0.85 ? '#ff4d5e' : k >= 0.7 ? '#ffb15a' : '#ffd23f';
    html += `<div class="lic-dmg${run.dmgNow ? ' now' : ''}"><div class="lic-dmg-t">損傷：${bad.map((i) => `${WHEEL_NAME[i]}のサスペンション`).join('・') || '車体'}　<b style="color:${c}">${Math.round(run.dmg * 100)}%</b><small> / 限界 ${Math.round(D.max * 100)}%</small></div>`
      + `<div class="lic-dmg-bar"><i style="width:${(k * 100).toFixed(1)}%;background:${c}"></i></div>`
      + `<div class="lic-dmg-h">${run.dmgNow ? '悪化中！ 横Gを抑えて・縁石に乗らない' : '横Gのかけすぎ・縁石で悪化する'}</div></div>`;
  }
  return html + '</div>';
}

function medalBadge(m, exempt) {
  if (exempt) return el('span', { class: 'lic-medal exempt' }, '免除');
  if (!m) return el('span', { class: 'lic-medal none' }, '—');
  return el('span', { class: 'lic-medal', style: { background: MEDAL_COLOR[m] } }, MEDAL_NAME[m]);
}
const medalText = (m, exempt) => (exempt ? '［免除］' : m ? `［${MEDAL_NAME[m]}］` : '');
function medalLine(test) {
  return MEDALS.map((k) => `${MEDAL_NAME[k]} ${fmtMedalValue(test, test.medal[k])}`).join('　');
}

// 筆記試験の解答キー：1〜4・テンキーの 1〜4・A〜D（選択肢の位置で解答時間が変わらないように）
const QUIZ_KEYS = Object.fromEntries([0, 1, 2, 3].flatMap((i) => [[`Digit${i + 1}`, i], [`Numpad${i + 1}`, i], [`Key${'ABCD'[i]}`, i]]));

// 旗の絵（CSS）
function flagEl(kind) {
  const f = el('div', { class: `lic-flag f-${kind}` });
  if (kind === 'checker') for (let i = 0; i < 24; i++) f.appendChild(el('i'));
  if (kind === 'black') f.appendChild(el('b', {}, '86'));
  if (kind === 'meatball') f.appendChild(el('b'));
  if (kind === 'yellow2') { f.appendChild(el('span')); }
  return f;
}

// ---------------- ライセンスセンター ----------------
// ctx：{ returnPos, townMode, onClose, beforeLaunch, stage?, test? }（stage・test：開いたときに表示する画面）
export function openLicenseCenter(g, ctx) {
  const st = g.story;
  licState(st);
  // 通常のサーキット走行（ノーマル GR86 の走行会・レース）で基準を満たしていれば免除
  const stockPwr = buildSpec(LICENSE_CAR, { ...CARS[LICENSE_CAR].stock }, null).pwr;
  const ex = checkExempt(st, stockPwr);
  let cur = null;
  const prevBgm = g.audio.current; // 閉じたら元の BGM へ戻す
  g.audio.playBgm('license');
  const show = (title, body, items, onBack, opts = {}) => {
    if (cur) cur();
    const box = panel(title, ...body);
    const dlg = attachSpeaker(el('div', { class: 'screen dialog license' + (opts.wide ? ' wide' : '') }, box));
    const menu = new Menu(g, items, { onBack, index: opts.index, hotkeys: opts.hotkeys });
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
    cur = () => { menu.destroy(); dlg.remove(); cur = null; };
  };
  const close = () => { if (cur) cur(); g.input.pressed.clear(); g.audio.playBgm(prevBgm); ctx.onClose && ctx.onClose(); };

  const main = (sel) => {
    const L = licState(st);
    const passed = Object.values(L.tests).filter((r) => r.medal || r.exempt).length;
    const golds = Object.values(L.tests).filter((r) => r.medal === 'gold').length;
    const granted = STAGES.filter((S) => L.granted[S.id]);
    const body = [
      el('div', { class: 'lic-head' },
        el('div', {}, `${INSTRUCTOR}「${granted.length ? '次の段階だ。速さだけで取れるのは最初のうちだけだぞ。' : 'まずは国内Bから。規則を知らない者を、コースに出すわけにはいかない。'}」`),
        el('div', { class: 'hint' }, `合格 ${passed} / ${TOTAL_TESTS}　ゴールド ${golds} / ${TOTAL_TESTS}　挑戦 ${L.stats.attempts}回　試験車両：国内B・A はノーマル ${CARS[LICENSE_CAR].name}、国際C-C は GR86 レース仕様（固定）`),
        el('div', { class: 'lic-chips' }, ...(granted.length ? granted.map((S) => el('span', { class: 'lic-chip' }, S.name)) : [el('span', { class: 'hint' }, '取得済みのライセンスはまだありません')])),
        L.title ? el('div', { class: 'lic-title' }, `称号「${HIDDEN_TITLE}」`) : null,
        st.awards?.length ? el('div', { class: 'lic-title' }, `チームの記録：${st.awards.join('　')}`) : null,
        ex.length ? el('div', { class: 'lic-note' }, `走行会・レースの記録で免除：${ex.map((id) => `${id} ${TEST_BY_ID[id].name}`).join('、')}`) : null,
        el('div', { class: 'hint' }, ctx.challenge ? `LICENSE CHALLENGE：取得済みの段階の試験に再挑戦。記録（メダル・自己ベスト）は選んだセーブ枠（${st._chAuto ? 'オートセーブ' : `スロット ${st.slot || 1}`}）に保存され、ストーリーと共通です` : '記録はストーリーのセーブ（各エリアのGS）で保存されます')),
    ];
    const items = STAGES.map((S) => {
      const n = STAGE_TEST_COUNT[S.id], tests = stageTests(S.id), ok = tests.filter((t) => testPassed(st, t.id)).length;
      // タイトルの LICENSE CHALLENGE（B1）：取得済みの段階だけ。未取得は鍵付きで予告
      const open = ctx.challenge ? !!L.granted[S.id] && !S.races : stageOpen(st, S.id), need = S.need && STAGES.find((x) => x.id === S.need);
      if (ctx.challenge && !open) return { label: `🔒 ${S.name}`, disabled: true, sub: `${S.theme}　${S.races ? 'サーキットレースの完走で取得（ストーリーで）' : 'ストーリーで取得すると、ここから挑戦できます'}`, action: () => {} };
      const status = !S.ready ? '準備中' : L.granted[S.id] ? '取得済み' : open ? (S.races ? `完走 ${L.raceFinishes || 0}/${S.races}戦` : `挑戦中 ${ok}/${n}`) : `未解放`;
      const perm = S.tiers && !L.granted[S.id] ? [...S.tiers].reverse().find((x) => L.granted[`${S.id}-${x.id}`]) : null; // 段階の途中の資格（Permit C・B）
      return {
        label: `${S.name}　${status}${perm ? `（${perm.name} 取得済み）` : ''}`, disabled: !S.ready || !open,
        sub: `${S.theme}${n ? `（試験 ${n}）` : ''}${S.ready ? (open ? `${S.unlock ? `　取得で：${S.unlock}` : ''}` : `　${need ? `${need.name}の取得が必要` : ''}`) : '　この段階の試験は準備中です'}`,
        action: () => stage(S.id),
      };
    });
    const photos = teamPhotos(st); // 記念写真（B11・#40）
    if (photos.length) items.push({ label: `記念写真（${photos.length}枚）`, sub: photos.map((p) => `「${p.title}」`).join(''), action: () => album() });
    items.push({ label: 'ドライバー評価（5項目）', sub: 'スピード・バトル・安定性・管理能力・安全性。TEAM OVERTAKE のメンバーとの比較', action: () => ratings() });
    items.push({ label: '戻る', action: close });
    show('ライセンスセンター', body, items, close, { index: sel });
  };

  const stage = (sid, sel) => {
    const S = STAGES.find((x) => x.id === sid);
    if (S.races) { // 段階R：試験はなく、サーキットレースの完走数
      const L = licState(st), back = () => main();
      const log = (L.raceLog || []).slice(-10).reverse();
      show(S.name, [
        el('div', { class: 'lic-brief' }, `${INSTRUCTOR}「ライセンスを持っただけでは一人前じゃない。実際のレースで、最後まで車を運んでこい。」`),
        el('table', { class: 'lic-table' },
          el('tr', {}, el('th', {}, '条件'), el('td', {}, `国内Aライセンス取得後に、サーキットレース（街のポーズ →「サーキットレース」）を ${S.races}戦完走（車・コース・順位は自由。ARCADE は除く）`)),
          el('tr', {}, el('th', {}, '完走'), el('td', {}, `${L.raceFinishes || 0} / ${S.races}戦${L.granted[sid] ? '　達成' : ''}`)),
          el('tr', {}, el('th', {}, '達成で'), el('td', {}, S.unlock))),
        log.length ? el('div', { class: 'lic-wrong' }, el('div', { class: 'hint' }, '最近の完走'), ...log.map((r) => el('div', {}, `・${r.layout}　${r.pos}位　${r.date.slice(0, 10)}`))) : null,
      ], [{ label: '戻る', action: back }], back);
      return;
    }
    const back = () => main(`${S.name}　${licState(st).granted[sid] ? '取得済み' : `挑戦中 ${stageTests(sid).filter((t) => testPassed(st, t.id)).length}/${STAGE_TEST_COUNT[sid]}`}`);
    const items = stageTests(sid).map((t) => {
      const r = testRec(st, t.id);
      return {
        label: `${t.id}　${t.name}　${medalText(r?.medal, r?.exempt)}`,
        sub: `${KIND_NAME[t.kind]}：${t.pass}${r?.best != null ? `　自己ベスト ${fmtBest(t, r)}` : ''}${r?.tries ? `　挑戦 通算${r.tries}回` : ''}${ctx.challenge || !triesText(st, t) ? '' : `　【${triesText(st, t)}】`}`,
        action: () => brief(t.id),
      };
    });
    items.push({ label: '戻る', action: back });
    show(S.name, [el('div', { class: 'hint' }, `${S.theme}　会場：${S.venue}　全試験をブロンズ以上で合格すると取得（ゴールドはやり込みの目標）`)], items, back, { index: sel });
  };

  let ghostPick = 'ai';
  const brief = (id, sel) => {
    const t = TEST_BY_ID[id], r = testRec(st, id);
    const back = () => stage(t.stage, `${t.id}　${t.name}　${medalText(r?.medal, r?.exempt)}`);
    const body = [
      el('div', { class: 'lic-brief' }, `${INSTRUCTOR}「${t.brief}」`),
      el('table', { class: 'lic-table' },
        el('tr', {}, el('th', {}, '合格条件'), el('td', {}, t.pass)),
        el('tr', {}, el('th', {}, 'メダル'), el('td', {}, medalLine(t))),
        t.kind !== 'quiz' ? el('tr', {}, el('th', {}, '車両・会場'), el('td', {}, carText(t))) : null,
        t.gridFrom ? el('tr', {}, el('th', {}, 'グリッド'), el('td', {}, testRec(st, t.gridFrom)?.medal ? `クラス ${gridOf(st, t)}番手（${t.gridFrom} 予選の自己ベスト ${fmtBest(TEST_BY_ID[t.gridFrom], testRec(st, t.gridFrom))}）` : `クラス ${t.grid.me}番手（${t.gridFrom} 予選に合格すると、そのタイムで決まります）`)) : null,
        el('tr', {}, el('th', {}, '記録'), el('td', {}, r?.exempt && !r.medal ? '免除（走行会・レースの記録）　' : '', r?.best != null ? `自己ベスト ${fmtBest(t, r)}${r.oldBest != null && !bestOld(t, r) ? `（旧ルールの記録 ${fmtMedalValue(t, r.oldBest)}）` : ''}　` : '', r?.medal ? medalBadge(r.medal) : '', r?.tries ? `　挑戦 ${r.tries}回・合格 ${r.passes}回` : r?.exempt ? '' : '未挑戦')),
        t.exemptBy ? el('tr', {}, el('th', {}, '免除'), el('td', {}, `走行会・サーキットレースでノーマル ${CARS[LICENSE_CAR].name} の筑波のベストが ${fmtMedalValue(t, t.medal.bronze)} 以内なら免除`)) : null),
      ctx.challenge ? null : triesBox(st, t),
      t.kind === 'race' ? el('div', { class: 'hint' }, 'ペナルティ：フライング・走路外走行（4輪とも白線の外。3回までは警告）・自分から当てた接触。ペナルティが1つでもあれば、その時点で失格（不合格）') : t.raceRules ? el('div', { class: 'hint' }, `失格：重大な接触（自分の責任で強く当てた）・壁に強く当たった・規則違反（Code 60・黄旗・青旗）・リセット。軽い接触・壁に触れた・走路外走行は警告（${t.warnMax ?? 4}回まで）。ピットロードの入口はコース右側（給油・タイヤ・ドライバー交代）`) : t.pits ? el('div', { class: 'hint' }, '失格になる行為：コースアウト（4輪とも白線の外）・壁や他車との接触・リセット。ピットロードの入口はコース右側（最終コーナーの先）。ボックスで止まると作業を選べます') : t.kind !== 'quiz' ? el('div', { class: 'hint' }, '失格になる行為：コースアウト（4輪とも白線の外）・壁や他車との接触・リセット。いつでもポーズメニューからやり直せます') : null,
    ];
    const items = [];
    const sLock = ctx.challenge ? null : scheduleTestLock(st, t); // 第五部からのスケジュール：試験を受けられる週（取得済みの段階の再挑戦は対象外）
    if (sLock) items.push({ label: '受験できません', sub: sLock, action: () => {} });
    else if (t.kind === 'quiz') {
      items.push({ label: '筆記試験を始める', sub: `${t.count}問。${t.needAll ? '全問正解が必要（解答時間でメダル）' : '正解数でメダル'}`, action: () => quiz(t) });
      const nm = licState(st).quizMiss?.[t.id]?.length || 0;
      if (nm) items.push({ label: `間違えた問題の復習（${nm}問）`, sub: '前に間違えた問題だけを解き直す（記録・メダルには数えません）', action: () => quiz(t, true) });
    }
    else if (t.kind === 'race') {
      // 模擬レース（決勝だけ）。中断セーブがあれば続きから
      if (hasSuspend(st, t.id)) {
        const S = licState(st).suspend, lap = (S.cars.find((c) => c.id === 'player')?.tr.lap ?? 0) + 1;
        items.push({ label: '中断したレースを再開', sub: `LAP ${lap}/${t.laps} から`, action: () => launchRace(t, S) });
        items.push({ label: '最初からやり直す', sub: '中断したレースは消えます（記録には残りません）', action: () => { clearSuspend(st); launchRace(t, null); } });
      } else items.push({ label: '模擬レースを始める', sub: `${t.laps}周・${t.field}台・${t.grid}番グリッド。メダルは順位（GOLD 1位・SILVER 3位以内・BRONZE 6位以内）。ポーズメニューから中断セーブできます`, action: () => launchRace(t, null) });
    } else if (testLocked(st, t)) {
      items.push({ label: '受験できません', sub: testLocked(st, t), action: () => {} });
    } else if (licState(st).suspendRun?.testId === t.id || t.kind === 'mixed' || t.kind === 'nls') {
      // 混走（60台）・NLS：ゴーストなし。耐久・混走・NLS はポーズメニューから中断セーブ、ここから再開
      const S = licState(st).suspendRun;
      if (S && S.testId === t.id) {
        const lap = (S.run.lapN ?? 0) + (S.run.lapStart != null ? 1 : 0);
        items.push({ label: '中断した試験を再開', sub: lap ? `LAP ${lap}/${t.laps} の途中から` : 'アウトラップの途中から', action: () => launch(t, 'none', S) });
        items.push({ label: '最初からやり直す', sub: '中断した試験は消えます（記録には残りません）', action: () => { delete licState(st).suspendRun; saveGame(st); launch(t, 'none'); } });
      } else items.push({ label: t.kind === 'nls' ? '決勝を始める' : '試験を始める', sub: `${KIND_NAME[t.kind]}　${t.laps}周・${t.grid ? `クラス ${gridOf(st, t)}番グリッド・` : ''}ほかに ${t.field.reduce((a, c) => a + c.n, 0) + (t.grid ? t.grid.n - 1 : 0)}台。ポーズメニューから中断セーブできます`, action: () => launch(t, 'none') });
      if (r?.replay) items.push({ label: '自己ベストのリプレイを見る', action: () => watchBest(t) });
    } else {
      const hasBest = !!r?.replay;
      if (ghostPick === 'best' && !hasBest) ghostPick = 'ai';
      const opts = hasBest ? ['ai', 'best', 'none'] : ['ai', 'none'];
      const gItem = {
        label: `ゴースト：${GHOST_NAMES[ghostPick]}　◀▶`, sub: hasBest ? 'お手本（超級AIの走り）／自己ベストの走り／なし' : 'お手本（上級AIの走り）／なし（合格すると自己ベストのゴーストを選べます）',
        adjust: (d) => { const i = opts.indexOf(ghostPick); ghostPick = opts[(i + d + opts.length) % opts.length]; gItem.label = `ゴースト：${GHOST_NAMES[ghostPick]}　◀▶`; },
      };
      items.push({ label: '試験を始める', sub: `${KIND_NAME[t.kind]}　${t.medal.type === 'tire' ? `GOLD ${fmtMedalValue(t, t.medal.gold)} 以上（平均 ${fmtTime(t.medal.time)} 以内）` : `お手本のタイム ${fmtMedalValue(t, t.medal.gold)}（ゴールド）`}${SUSPENDABLE[t.kind] ? '。ポーズメニューから中断セーブできます' : ''}`, action: () => launch(t, ghostPick) });
      items.push(gItem);
      if (hasBest) items.push({ label: '自己ベストのリプレイを見る', action: () => watchBest(t) });
    }
    items.push({ label: '戻る', action: back });
    show(`${t.id}　${t.name}`, body, items, back, { index: sel });
  };

  const launch = (t, ghost, resume = null) => {
    if (cur) cur();
    ctx.beforeLaunch && ctx.beforeLaunch();
    g.transition(() => g.setMode(new LicenseTestMode(g, { testId: t.id, ghost, resume, cpUsed: !!resume?.cpUsed, returnPos: ctx.returnPos, townMode: ctx.townMode })), 450);
  };
  const launchRace = (t, resume) => {
    if (cur) cur();
    ctx.beforeLaunch && ctx.beforeLaunch();
    const wk = makeLicenseWk(t, { returnPos: ctx.returnPos, townMode: ctx.townMode });
    if (resume) { wk.license.mine.equipped = { ...resume.equipped }; wk.license.mine.tireLife = resume.tireLife || {}; wk.license.resume = resume; }
    g.transition(() => g.setMode(new RaceWeekendMode(g, { wk, phase: 'race' })), 450);
  };
  const watchBest = async (t) => {
    const rep = await getReplay('lic_' + t.id);
    if (!rep) { brief(t.id); return; }
    if (cur) cur();
    ctx.beforeLaunch && ctx.beforeLaunch();
    const Town = ctx.townMode, pos = ctx.returnPos;
    g.transition(() => g.setMode(new ReplayMode(g, { layout: layoutOf(t), replay: rep, record: null, back: () => new Town(g, { area: pos.area, returnPos: pos, message: 'ライセンスセンター', license: { test: t.id } }) })));
  };

  // 筆記試験（その場で。走らない）
  // 間違えた問題は licState(st).quizMiss[試験ID] に残し（次の本番で正解すると消える）、「間違えた問題の復習」でそれだけを解き直せる（B8・#41。記録・メダルには数えない）
  const missOf = (t) => ((licState(st).quizMiss ||= {})[t.id] ||= []);
  const quiz = (t, review = false) => {
    const qs = review ? quizReview(t, missOf(t)) : makeQuiz(t);
    if (!qs.length) { brief(t.id); return; }
    let k = 0, correct = 0, t0 = performance.now();
    const wrong = [];
    let last = null; // 直前の問題の正誤と解説（次の問題の画面に1行で出す。止まらないので解答時間は変わらない）
    const srcEl = (q) => (q.src ? el('div', { class: 'lic-src hint' }, `出典：${q.src}`) : null);
    const feedback = () => last && el('div', { class: 'lic-why', style: { color: last.ok ? '#7fdc8a' : '#ff8a80' } },
      last.ok ? `○ 正解　${last.q.why}` : `× 不正解（正解は ${'ABCD'[last.q.answer]}. ${last.q.choices[last.q.answer]}）　${last.q.why}`, srcEl(last.q));
    const ask = () => {
      const q = qs[k];
      const body = [el('div', { class: 'hint' }, `${review ? '復習　' : ''}問 ${k + 1} / ${qs.length}　正解 ${correct}　（1〜4 または A〜D キーですぐ解答）`)];
      if (last) body.push(feedback());
      if (q.flag) body.push(el('div', { class: 'lic-flagbox' }, flagEl(q.flag)));
      body.push(el('div', { class: 'lic-q' }, q.q));
      const abort = () => brief(t.id);
      show(review ? `${t.name}　— 間違えた問題の復習` : t.name, body, q.choices.map((c, i) => ({
        label: `${'ABCD'[i]}. ${c}`,
        action: () => {
          const ok = i === q.answer;
          if (ok) { correct++; g.audio.beep(1200, 0.08, 0.12); } else { wrong.push(q); g.audio.beep(300, 0.2, 0.15); }
          last = { q, ok };
          k++;
          if (k < qs.length) ask(); else done();
        },
      })), abort, { wide: true, hotkeys: QUIZ_KEYS });
    };
    // 間違えた問題の記録：今回間違えた問題を足し、正解した問題を消す
    const keepMiss = () => {
      const M = missOf(t), right = new Set(qs.filter((q) => !wrong.includes(q)).map(quizKey));
      const next = [...new Set([...M.filter((x) => !right.has(x)), ...wrong.map(quizKey)])];
      M.length = 0; M.push(...next);
    };
    const wrongList = () => wrong.length ? el('div', { class: 'lic-wrong' }, el('div', { class: 'hint' }, '間違えた問題'), ...wrong.map((q) => el('div', {}, `・${q.flag ? `${q.flagName}：` : `${q.q}　→ `}${q.choices[q.answer]}`, q.why ? el('div', { class: 'hint' }, `　${q.why}`) : null, q.src ? el('div', { class: 'hint lic-src' }, `　出典：${q.src}`) : null))) : null;
    const reviewItem = () => missOf(t).length ? [{ label: `間違えた問題の復習（${missOf(t).length}問）`, sub: '記録・メダルには数えません。正解した問題は復習の一覧から消えます', action: () => quiz(t, true) }] : [];
    const done = () => {
      const sec = (performance.now() - t0) / 1000;
      keepMiss();
      if (review) {
        show(`${t.id}　復習の結果`, [
          el('div', { class: 'lic-result ' + (wrong.length ? 'ng' : 'ok') }, wrong.length ? `復習 ${correct} / ${qs.length}` : '全問正解'),
          feedback(),
          wrongList(),
          el('div', { class: 'hint' }, missOf(t).length ? `まだ ${missOf(t).length}問 残っています` : '間違えた問題はもうありません。本番の試験で確かめよう'),
        ], [
          ...reviewItem(),
          { label: '本番の試験を受ける', action: () => quiz(t) },
          { label: '試験の一覧へ', action: () => stage(t.stage) },
        ], () => stage(t.stage));
        return;
      }
      const pass = t.needAll ? correct === qs.length : correct >= t.medal.bronze;
      const value = t.medal.type === 'time' ? +sec.toFixed(2) : correct;
      const res = { pass, value: pass ? value : null, incident: false, detail: { correct, n: qs.length, t: +sec.toFixed(1) } };
      const out = recordResult(st, t, res);
      const body = [
        el('div', { class: 'lic-result ' + (pass ? 'ok' : 'ng') }, pass ? '合格' : '不合格', out.medal ? medalBadge(out.medal) : null),
        el('div', {}, `正解 ${correct} / ${qs.length}　解答時間 ${sec.toFixed(1)}秒`),
        feedback(),
        !pass ? el('div', { class: 'lic-reason' }, t.needAll ? '全問正解が必要です' : `${t.medal.bronze}問以上の正解が必要です`) : null,
        wrongList(),
        ...grantEls(out, st, pass),
      ];
      show(`${t.id}　結果`, body, [
        ...reviewItem(),
        { label: 'もう一度', action: () => quiz(t) },
        { label: '試験の一覧へ', action: () => stage(t.stage) },
      ], () => stage(t.stage));
    };
    ask();
  };

  // 記念写真のアルバム（B11・#40）：一覧（小さく）→ 1枚を大きく・PNG で保存
  const album = (sel = 0) => {
    const photos = teamPhotos(st);
    show('記念写真', [
      el('div', { class: 'hint' }, 'チームの記録に残った写真。選ぶと大きく見られ、画像（PNG）として保存できます'),
      el('div', { class: 'photo-grid' }, ...photos.map((p) => photoCard(p))),
    ], [
      ...photos.map((p, i) => ({ label: `「${p.title}」`, action: () => photoBig(p, i) })),
      { label: '戻る', action: () => main() },
    ], () => main(), { wide: true, index: sel });
  };
  const photoBig = (p, i) => {
    const card = photoCard(p, { big: true });
    show(`記念写真「${p.title}」`, [card], [
      { label: '画像として保存（PNG）', action: async () => { await card.ready; savePhoto(card.firstChild, `TEAM_OVERTAKE_${p.title}`); } },
      { label: '戻る', action: () => album(i) },
    ], () => album(i), { wide: true });
  };

  const ratings = () => {
    const R = driverRatings(st);
    const bar = (v) => el('div', { class: 'lic-bar' }, el('i', { style: { width: `${v ?? 0}%` } }), el('span', {}, v == null ? '—' : String(Math.round(v))));
    const rows = [el('tr', {}, el('th', {}, ''), ...SKILLS.map(([, n]) => el('th', {}, n)))];
    rows.push(el('tr', { class: 'me' }, el('td', {}, PLAYER.name), ...SKILLS.map(([k]) => el('td', {}, bar(R[k])))));
    const TR = teamRatings(st);
    for (const m of TR) rows.push(el('tr', {}, el('td', { title: m.note }, m.name), ...SKILLS.map(([k]) => el('td', {}, bar(m.v[k])))));
    const back = () => main('ドライバー評価（5項目）');
    show('ドライバー評価', [
      el('div', { class: 'hint' }, 'ライセンス試験の記録から計算（未挑戦の項目は —）。スピード：区間・周回タイム／バトル：追い越し／安定性：ラップのばらつき・ライン／管理能力：停止精度・ピット／安全性：接触・コースアウト・違反の少なさ'),
      el('table', { class: 'lic-ratings' }, ...rows),
      el('div', { class: 'hint' }, TR.map((m) => `${m.name}：${m.note}`).join('　／　')),
      st.teamGrow ? el('div', { class: 'hint' }, `チームメイトの伸び（第五部のスケジュール）：${SKILLS.filter(([k]) => st.teamGrow[k]).map(([k, n]) => `${n} +${st.teamGrow[k]}`).join('・')}（ライセンス：安定性・管理能力／公式レース：バトル・安定性／練習走行：スピード）`) : null,
      el('div', { class: 'hint' }, 'チームメイトの走り（NLS・ニュル24時間・耐久レースでドライバー交代したあと。ライセンス試験の交代ではミスなし・ペース一定）：スピード → ペース／安定性 → 周ごとのばらつき／安定性・安全性 → ミス（コースアウトで数秒のロス）／管理能力 → 燃料・タイヤの使い方／バトル → 混走での他車との間隔'),
    ], [{ label: '戻る', action: back }], back, { wide: true });
  };

  if (ctx.test && TEST_BY_ID[ctx.test]) brief(ctx.test);
  else if (ctx.stage) stage(ctx.stage);
  else main();
}

// 合格で取得したライセンス・称号の表示
function grantEls(out, st = null, pass = false) {
  const res = [];
  const noa = st ? noaRemark(st, pass) : null; // 第三部：サーキットについてくるノア
  // 立ち絵（合格：笑顔、不合格：叫ぶ顔。台詞でない最初のひとことは全身だけ）
  if (noa) res.push(el('div', { class: 'hint noa-line', 'data-speaker': 'noa', 'data-face': /^ノア「/.test(noa) ? (pass ? 'b' : 'a') : false }, noa));
  for (const sid of out.granted || []) { const S = grantInfo(sid); res.push(el('div', { class: 'lic-grant' }, `${S.name} 取得！`, S.unlock ? el('div', { class: 'hint' }, `解放：${S.unlock}`) : null)); }
  if (out.title) res.push(el('div', { class: 'lic-grant' }, `隠し称号「${HIDDEN_TITLE}」を獲得！`));
  return res;
}

// ---------------- 実技試験 ----------------
// opts：{ testId, ghost: 'ai'|'best'|'none', returnPos, townMode }
export class LicenseTestMode {
  constructor(game, opts) { this.game = game; this.opts = opts; }

  enter() {
    const g = this.game, T = (this.test = withGrid(g.story, TEST_BY_ID[this.opts.testId]));
    const layout = (this.layout = layoutOf(T));
    const path = (this.path = coursePath(layout));
    this.area = areaOfLayout(layout);
    g.setArea(this.area);
    g.audio.playBgm('license');
    g.world.setCourse(path);
    g.rig.setGallerySpots(path);
    this.session = new DriveSession(g, { corridor: path.corridor, path });
    const def = (this.def = testCar(T));
    const P = (this.P = this.session.addCar({ carId: def.carId, equipped: def.equipped, setup: null, color: def.color ?? PLAYER.color, livery: def.livery, isPlayer: true, name: PLAYER.name, fuel: fuelOf(def, T), specFn: (sp) => { const tf = tuneTest(T) && tuneSpecFn(g.story); return licenseChassis(tf ? tf(sp) : sp, def.chassis); } }));
    prepLicenseCar(P.car, T, { me: true });
    P.aiOverride = () => { if (!this.holdMe) return false; P.car.input = { throttle: 0, brake: 1, steer: 0 }; return true; }; // お手本で自動運転（確認用）のときのスタート待ち
    this.run = new LicenseRun(T, path);
    this.lay = this.run.layout();
    P.car.place(this.lay.x, this.lay.z, this.lay.h, 0);
    // ほかの車（追い越し・黄旗の遅い車・止まっている事故車）
    // ほかの車（追い越し・黄旗の遅い車・止まっている事故車・グリッドの車・上位クラス・セーフティカー）
    this.others = this.lay.others.map((o, k) => {
      const od = carDef(o.car);
      const e = this.session.addCar({ carId: od.carId, equipped: od.equipped, specFn: (sp) => licenseChassis(sp, od.chassis), color: ROLE_COLOR[o.role] ?? [0x2a6fd6, 0x1f9e5a, 0xd65a2a, 0x8a3fd0, 0x20a0a8, 0xc8304a][k % 6], name: o.role || 'car' });
      prepLicenseCar(e.car, T);
      const p = path.posAt(o.s, o.lat);
      e.car.place(p.x, p.z, o.h != null ? p.h + o.h : p.h, 0);
      e.ai = otherAI(o, e.car, path);
      const r = { e, car: e.car, ai: e.ai, o, sAbs: o.s, role: o.role, hold: false };
      // スタート前・ピットに止めたセーフティカーなどは止めておく（LicenseRun.control が決める）
      if (e.ai) e.aiOverride = () => { if (!r.hold && this.state === 'run') return false; e.car.input = { throttle: 0, brake: 1, steer: 0 }; return true; };
      return r;
    });
    if (T.field) this.lod = new LodTraffic(this.run, path); // 混走：遠い車は簡易計算（運転・物理・描画なし）
    if (T.wet || T.rainZones || T.weather) this.rain = new Rain(g.world.scene, { fog: !T.clock });
    if (T.rainZones || T.weather) this.rain.setActive(false); // 部分的な雨・天候の変化：濡れている間だけ降らせる
    if (T.night || T.clock) this.night = new Night(g.world.scene, T.clock ? 0 : 1); // ニュル24h：昼 → 夜 → 朝（run.nightK）
    if (this.opts.resume) { restoreState(this.opts.resume, this.run, P.car, this.others); this.syncSleep(); } // 中断した試験の続き
    this.session.onReset = () => this.run.fail('リセットした', false);
    this.session.frozen = true;
    g.mirrorModel = P.model;
    if (g.rig.mode === 'gallery') g.rig.mode = 'chase';
    g.rig.reset();
    this.hud = new Hud(g.ui);
    this.hud.setMapCourse(path, this.area);
    this.objs = new THREE.Group();
    g.world.scene.add(this.objs);
    this.buildObjects();
    this.setupGhost();
    if (T.pits) this.setupPit();
    this.rec = new Recorder(30);
    this.t = 0; this.state = 'count';
    // スタンディングスタート：3・2・1 の代わりにスタートシグナル（試験の中で 5つの赤ランプ）
    this.countdown = T.kind === 'start' ? { t: 0, update: (dt) => { if ((this.countdown.t += dt) > 1.2 && this.state === 'count') this.go(); } } : new Countdown(g, this.hud, () => this.go());
    { const I = triesInfo(g.story, T); this.triesTxt = I ? `　今週 ${Math.min(I.max, I.used + 1)}/${I.max}回目の挑戦` : ''; }
    this.hud.flash(`${T.id} ${T.name}`, 2.6, `${T.pass}${this.triesTxt}`);
  }

  // パイロン・停止枠・看板・ピットボックス・旗の位置
  buildObjects() {
    const T = this.test, path = this.path, G = this.game.world.ground;
    const gy = (x, z) => (G ? G.h(x, z) : 0);
    const cone = new THREE.ConeGeometry(0.22, 0.7, 12), coneM = new THREE.MeshLambertMaterial({ color: 0xff6a10 }), hitM = new THREE.MeshLambertMaterial({ color: 0x555555 });
    const band = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.pylonMeshes = [];
    for (const p of this.run.pylons) {
      const m = new THREE.Group();
      const c = new THREE.Mesh(cone, coneM); c.position.y = 0.35; m.add(c);
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.1, 12), band); b.position.y = 0.42; m.add(b);
      m.position.set(p.x, gy(p.x, p.z), p.z);
      this.objs.add(m);
      this.pylonMeshes.push({ p, m, c, hitM });
    }
    const line = (s0, s1, l0, l1, color) => { // 地面に引く枠線（s・lat の長方形）
      const mat = new THREE.MeshBasicMaterial({ color });
      const seg = (a, b) => {
        const A = path.posAt(a[0], a[1]), B = path.posAt(b[0], b[1]);
        const len = Math.hypot(B.x - A.x, B.z - A.z);
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, len + 0.2), mat);
        m.rotation.y = Math.atan2(B.x - A.x, B.z - A.z);
        const x = (A.x + B.x) / 2, z = (A.z + B.z) / 2; m.position.set(x, gy(x, z) + 0.03, z);
        this.objs.add(m);
      };
      seg([s0, l0], [s1, l0]); seg([s0, l1], [s1, l1]); seg([s0, l0], [s0, l1]); seg([s1, l0], [s1, l1]);
    };
    if (T.box) { const B = T.box; line(B.s - B.len / 2, B.s + B.len / 2, B.lat - B.wid / 2, B.lat + B.wid / 2, 0xffd400); }
    if (T.kind === 'pit') { const B = pitBoxPose(path); line(path.length + B.s - 3.5, path.length + B.s + 3.5, B.lat - B.w * 0.35, B.lat + B.w * 0.35, 0xffd400); }
    const post = (s, lat, color, text) => { // 看板・旗のポスト
      const p = path.posAt(s, lat), y = gy(p.x, p.z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), new THREE.MeshLambertMaterial({ color: 0x999999 }));
      pole.position.set(p.x, y + 1.1, p.z); this.objs.add(pole);
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96;
      const c = cv.getContext('2d'); c.fillStyle = color; c.fillRect(0, 0, 128, 96);
      if (text) { c.fillStyle = color === CODE60_COLOR ? '#fff' : '#000'; c.font = 'bold 60px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, 64, 50); }
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.9), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), side: THREE.DoubleSide }));
      sign.position.set(p.x, y + 2.4, p.z); sign.rotation.y = p.h; this.objs.add(sign);
    };
    const hw = (s) => path.hw[path.posAt(s).i];
    if (T.board) post(T.board.s, -(hw(T.board.s) + 1.5), '#ffffff', '100');
    if (T.yellow) { post(T.yellow.from, -(hw(T.yellow.from) + 1.5), '#ffd400'); post(T.yellow.to, -(hw(T.yellow.to) + 1.5), '#1fae3a'); }
    // Code 60（紫の地に白い「60」。NLS・24時間の旗と同じ）・黄旗の看板：区間の 250m 手前と入口、出口に緑
    for (const z of T.zones || []) {
      const c = z.type === 'code60' ? CODE60_COLOR : '#ffd400', tx = z.type === 'code60' ? '60' : '';
      post(z.from - 250, -(hw(z.from - 250) + 1.5), c, tx); post(z.from, -(hw(z.from) + 1.5), c, tx); post(z.to, -(hw(z.to) + 1.5), '#1fae3a');
    }
    if (T.from != null && T.kind === 'section') { post(T.from, -(hw(T.from) + 1.5), '#ffffff', 'S'); post(T.to, -(hw(T.to) + 1.5), '#ffffff', 'F'); }
  }

  // ゴースト：お手本＝同じ条件のシミュレーション（お手本用のほかの車は描かない）、自己ベスト＝保存した走りの再生
  setupGhost() {
    const g = this.game, kind = this.opts.ghost || 'none';
    this.ghostKind = kind;
    if (kind === 'none') return;
    const model = buildCarModel(CARS[this.def.carId], kind === 'ai' ? 0x66ccff : 0xff66cc, {});
    model.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const mk = (m) => { m = m.clone(); m.transparent = true; m.opacity = 0.32; m.depthWrite = false; return m; };
      o.material = Array.isArray(o.material) ? o.material.map(mk) : mk(o.material);
      o.castShadow = false;
    });
    model.visible = false;
    g.world.scene.add(model);
    this.ghostModel = model;
    if (kind === 'ai') this.demo = new DemoSim(this.test, this.path, g.world.ground);
    else getReplay('lic_' + this.test.id).then((rep) => { if (g.mode === this && rep) { this.ghostRep = rep; this.ghostCar = replayCar(rep); } });
  }

  // 耐久・NLS のピット（サーキットレースと同じ PitStop。給油・タイヤ・ドライバー交代）
  setupPit() {
    const T = this.test, run = this.run;
    this.mine = { equipped: { ...this.def.equipped }, tireLife: {} };
    this.wk = { license: { testId: T.id } };
    this.pitWet = !!T.weather; this.pitWarm = true;
    if (T.change || T.order || T.kind === 'nls') {
      this.pitChangeOptions = () => {
        const left = T.laps - run.lapN - (run.lapStart != null ? 1 : 0), u = run.use && run.use.d > 500 ? run.use.f / run.use.d : 0.00025, out = [];
        const sub = (n) => `燃料 約${(u * this.path.length * (n + 0.3)).toFixed(1)}L 使う`;
        for (let n = 1; n <= left; n++) out.push({ laps: n, who: 'ゼロ', label: `交代：セカンドドライバーのゼロが ${n}周${n === left ? '（ゴールまで）' : ''}`, sub: sub(n) });
        // ニュル24h：3人目のドライバー（1台参戦はノア、2台参戦は辻本アキラ）
        if (T.stage === '24H') {
          const who = this.game.story?.sched?.twoClass ? '辻本アキラ' : '白鷺ノア';
          for (let n = 1; n <= left; n++) out.push({ laps: n, who, label: `交代：サードドライバーの${who}が ${n}周${n === left ? '（ゴールまで）' : ''}`, sub: sub(n) });
        }
        return out;
      };
    }
    this.onPitService = (job) => { if (job.change) { run.stintWho = this.stintWho || 'ゼロ'; run.lastWho = run.stintWho; run.stintR = mateRating(this.game.story, run.stintWho); } run.service(job, this.P.car); };
    // NLS・24時間：カケルの体力とぶつけたときの損傷（physics/driver.js。run.cond は中断セーブに入る）
    if (tuneTest(T) && T.laps > 1) {
      run.cond = newCond();
      this.session.fatigueFilter = (car, dt) => fatigueFilter(run.cond, car, dt, run.t);
      this.onPitRepair = () => { if (run.cond.dmg > 0.005) { repairDamage(run.cond, this.P.car); this.hud.flash('修理', 1.2, '損傷を直した'); } };
    }
    this.pitStop = new PitStop(this);
    this.pitStop.m.pitPrompt = true;
  }

  go() {
    this.state = 'run';
    this.session.frozen = false;
    const v = this.lay.v;
    this.P.car.place(this.lay.x, this.lay.z, this.lay.h, v);
    for (const o of this.others) if (o.o.type === 'ai') { const p = this.path.posAt(o.o.s, o.o.lat); o.car.place(p.x, p.z, p.h, o.o.v / KMH); }
    if (this.opts.resume) { restoreState(this.opts.resume, this.run, this.P.car, this.others); this.t = this.run.t; this.syncSleep(); if (this.run.cond) applyDamage(this.run.cond, this.P.car); }
    this.holdMe = this.run.control(0, this.P.car, this.others, this.P.ai instanceof RaceAI ? this.P.ai : null).holdMe;
    this.ghostT = 0;
  }

  update(dt) {
    const g = this.game, run = this.run;
    if (this.paused) return;
    if (g.input.hitCode('Escape') && this.state !== 'done') { this.pause(); return; }
    // R（車両リセット）を長押し（0.6秒）ですぐやり直す（短い試験だけ。耐久・NLS は中断セーブがあるので除く。A11）
    if (!SUSPENDABLE[this.test.kind] && !this.leaving && !this.resultShown) {
      const now = performance.now();
      this.rHold = g.input.held('reset') ? this.rHold || now : 0; // 押し始めた時刻（実時間）
      if (this.rHold && now - this.rHold > 600) { this.leaving = true; this.retry(); return; }
    }
    if (this.state === 'count') this.countdown.update(dt);
    this.P.impact = 0;
    // 試験の進行（シグナル・隊列・セーフティカー）は AI の運転より前に
    // チームメイトの周回（ドライバー交代のあと）：自分の車はピットボックスに止めたまま、試験の時間・位置・ほかの車を早送り（60倍）
    if (this.state === 'run' && !run.done && run.stint) { this.stintFF(dt); this.drawHud(dt); g.rig.update(dt, this.P.model, this.P.car); return; }
    if (run.stintDone) { run.stintDone = false; run.prevS = null; this.session.controlsEnabled = true; this.syncSleep(); }
    if (this.state === 'run' && !run.done) {
      for (const o of this.others) run.trackOther(o);
      if (this.lod) { this.lod.update(dt, this.others, this.P.car); this.syncSleep(); }
      this.holdMe = run.control(dt, this.P.car, this.lod ? this.others.filter((o) => o.active !== false) : this.others, this.P.ai instanceof RaceAI ? this.P.ai : null).holdMe;
      if (this.pitStop && !this.pitStop.off) this.pitStop.update(dt);
      const R = run.radioNow(); if (R !== this.radioCur) { this.radioCur = R; if (R) { this.hud.flash('RADIO', 3.5, radioText(R)); g.audio.beep(900, 0.08, 0.12); } }
    }
    this.session.update(dt);
    for (const o of this.others) if (!o.e.ai) o.car.input = { throttle: 0, brake: 1, steer: 0 };
    if (this.rain && (this.test.rainZones || this.test.weather)) this.rain.setActive(!!run.wetNow);
    if (this.night && this.test.clock) this.night.set(run.nightK || 0, !!run.wetNow);
    if (this.rain) this.rain.update(dt, g.rig.camera, Math.sin(this.P.car.h) * this.P.car.speed, Math.cos(this.P.car.h) * this.P.car.speed);
    if (this.state === 'run') {
      this.t += dt;
      g.story.playtime = (g.story.playtime || 0) + dt;
      const contactO = this.others.find((o) => o.active !== false && Math.abs(o.car.x - this.P.car.x) < 8 && Math.abs(o.car.z - this.P.car.z) < 8 && carsOverlap(this.P.car, o.car, 0.02));
      run.step(dt, this.P.car, { others: this.others, contact: !!contactO, contactO, wall: this.P.impact > 0, wallDv: this.P.impactDv || 0 });
      if (run.cond && !run.done) this.condStep(dt);
      this.P.impactDv = 0;
      // NLS・24時間：周の頭ごとにチェックポイント（失格したらこの周の頭から再開できる。A11）
      if (this.test.kind === 'nls' && !run.done) {
        if (!this.cpRef) this.cpRef = { t: run.t, s: this.others.map((o) => o.sAbs) };
        if (!run.stint && !this.pitStop?.active && run.lapN >= 1 && run.lapN !== this.cpLap) {
          // ほかの車のこの周の平均の速さ（前のチェックポイントから）。再開するときに 60 秒ぶん進める
          const R = this.cpRef, dT = Math.max(1, run.t - R.t);
          this.cpLap = run.lapN; this.cp = suspendState(run, this.P.car, this.others);
          this.cp.vAvg = this.others.map((o, k) => Math.min(80, Math.max(10, (o.sAbs - R.s[k]) / dT)));
          this.cpRef = { t: run.t, s: this.others.map((o) => o.sAbs) };
        }
      }
      this.rec.sample(dt, this.P.car);
      while (run.msgs.length) flashMsg(this.hud, run.msgs.shift());
      if (run.done) this.finish();
    }
    // ゴースト
    if (this.ghostModel && this.state !== 'count') {
      if (this.demo) { this.demo.advance(dt); syncCarModel(this.ghostModel, this.demo.car); this.ghostModel.visible = true; }
      else if (this.ghostRep) { this.ghostT += dt; replayPose(this.ghostRep, this.ghostT, this.ghostCar); syncCarModel(this.ghostModel, this.ghostCar); this.ghostModel.visible = this.ghostT < this.ghostRep.frames / this.ghostRep.rate + 1; }
    }
    for (const pm of this.pylonMeshes) if (pm.p.hit && !pm.done) { pm.done = true; pm.c.material = pm.hitM; pm.m.rotation.z = 1.2; }
    if (g.input.hit('view')) this.hud.setView(VIEW_NAMES[g.rig.cycle(['chase', 'near', 'cockpit', 'hood'])]);
    if (g.input.hit('mirror')) g.mirrorOn = !g.mirrorOn;
    this.hud.mirrorFrame.style.display = g.mirrorOn ? 'block' : 'none';
    g.rig.update(dt, this.P.model, this.P.car);
    this.session.updateAudio(this.P);
    this.drawHud(dt);
  }

  // NLS・24時間：体力（運転中に減る）と、壁に当たったときの損傷
  condStep(dt) {
    const c = this.run.cond, P = this.P;
    if (!this.pitStop?.active && !this.holdMe && this.session.controlsEnabled) {
      const before = c.sta;
      drainStamina(c, dt, P.car);
      if (before >= 60 && c.sta < 60) this.hud.flash('疲れてきた', 2, '体力 60% 未満：操作が遅れる。交代すると戻る');
      if (before >= 25 && c.sta < 25) this.hud.flash('体力の限界', 2, '手元が震える。早く交代を');
    }
    if (hitDamage(c, P.car, P.impactDv || 0) > 0.01) this.hud.flash('DAMAGE', 1.2, `損傷 ${Math.round(c.dmg * 100)}%（グリップ低下。ピットで直る）`);
  }

  stintFF(dt) {
    const run = this.run, P = this.P, sub = 1 / 30, n = Math.min(40, Math.round((dt * 60) / sub));
    this.session.controlsEnabled = false; P.car.input = { throttle: 0, brake: 1, steer: 0 };
    for (let k = 0; k < n && run.stint && !run.done; k++) {
      if (this.lod) this.lod.update(sub, this.others, P.car);
      run.control(sub, P.car, [], null);
      run.stintAdvance(sub, P.car, { others: this.others });
      if (run.cond) restStamina(run.cond, sub); // 交代したドライバーが走っている間に休む
    }
    this.syncSleep();
    this.t = run.t;
    if (this.night && this.test.clock) this.night.set(run.nightK || 0, !!run.wetNow);
    if (this.rain && this.test.weather) this.rain.setActive(!!run.wetNow);
    while (run.msgs.length) flashMsg(this.hud, run.msgs.shift());
    if (run.done) this.finish();
  }

  // 簡易計算中の車は DriveSession で眠らせる（運転・物理・当たり・描画をしない）
  syncSleep() { for (const o of this.others) o.e.sleep = o.active === false; }

  // 24時間の決勝：エボ（SP3T）の順位を周の終わりに無線で（B11。結果は h24EvoResult で先に決まっている）
  evoRadio() {
    if (this.test.id !== '24H-02' || !this.game.story?.sched?.twoClass) return;
    const lap = this.run.lapN || 0;
    if (!this.evoTL) {
      // 第5段階 #21：途中から再開したとき（周がもう進んでいる）は、過ぎた無線をまとめて流さない。いちばん新しい1件だけを今の状況として出す
      const R = evoResume(evoTimeline(h24EvoResult(this.game.story), (this.game.story.sched.year || 1) * 7 + 3), lap);
      this.evoTL = R.rest;
      if (R.now) { this.evoNow = R.now; this.hud.flash('RADIO', 3.5, `カルマ：${this.evoNow.text}`); }
    }
    while (this.evoTL.length && this.evoTL[0].lap <= lap) {
      this.evoNow = this.evoTL.shift();
      this.hud.flash('RADIO', 3.5, `カルマ：${this.evoNow.text}`); this.game.audio.beep(760, 0.08, 0.12);
    }
  }

  // 24時間の決勝：TEAM OVERTAKE の2台の順位表（第5段階 #21）。86 はクラスの今の順位、エボは最後の無線の順位（最初の無線までは「—」）
  teamStandings(run) {
    const N = this.others.filter((o) => o.role === 'race').length + 1, E = this.evoNow, evoN = h24EvoResult(this.game.story)?.classN || 12;
    const row = (cls, who, pos, n) => `<div><b>${cls}</b> ${who}　${pos}<small>/${n}</small></div>`;
    return `<div class="lbl">TEAM OVERTAKE の順位</div><div class="laps standings">${row('SP3', '#86 GR86', run.pos != null ? `P${run.pos}` : '—', N)}${row('SP3T', 'ランエボ（ノア・カナタ）', E ? (E.pos ? `P${E.pos}` : 'リタイア') : '—', evoN)}</div>`;
  }

  drawHud(dt) {
    const T = this.test, run = this.run, hud = this.hud, car = this.P.car;
    this.evoRadio();
    hud.update(dt);
    hud.drawTach(car);
    const kmh = car.speed * KMH;
    let main = fmtTime(run.t), sub = `目標（GOLD） ${fmtMedalValue(T, T.medal.gold)}`;
    if (T.kind === 'section') main = run.t0 != null ? fmtTime(run.t - run.t0) : '区間の手前';
    if (T.kind === 'laps' || T.kind === 'line') main = run.lapStart != null ? `LAP ${run.lapN + 1}/${T.laps || 1}　${fmtTime(run.t - run.lapStart)}` : run.t0 != null ? `計測中 ${fmtTime(run.t - run.t0)}` : 'アウトラップ';
    if (T.kind === 'line' && run.t0 == null) main = 'アウトラップ（コントロールラインから計測）';
    if (T.kind === 'flags' && run.tRed != null) main = `赤旗から ${fmtTime(run.t - run.tRed)}`;
    if ((T.kind === 'start' || T.kind === 'rolling' || T.kind === 'sc') && run.tGreen == null) main = T.kind === 'sc' ? fmtTime(run.t) : 'スタート前';
    if ((T.kind === 'start' || T.kind === 'rolling' || T.kind === 'sc') && run.tGreen != null) main = `${T.kind === 'sc' ? 'リスタートから' : 'スタートから'} ${fmtTime(run.t - run.tGreen)}`;
    if (T.kind === 'endu' || T.kind === 'nls') {
      main = run.stint ? `${this.stintWho || 'ゼロ'}走行中　LAP ${run.lapN + 1}/${T.laps}` : run.lapStart != null ? `LAP ${run.lapN + 1}/${T.laps}　${fmtTime(run.t - run.lapStart)}` : T.formation && !run.green ? 'ローリングスタート（隊列 ' + T.formation.v + 'km/h）' : 'アウトラップ（コントロールラインから計測）';
      sub = T.medal.type === 'pos' ? `クラス ${T.medal.bronze}位以内（GOLD ${T.medal.gold}位）` : `${T.score === 'total' ? '合計' : '平均'} ${fmtTime(T.medal.bronze)} 以内（GOLD ${fmtTime(T.medal.gold)}）`;
    }
    if (T.medal.type === 'tire') sub = `平均 ${fmtTime(T.medal.time)} 以内・タイヤ残り GOLD ${Math.round(T.medal.gold * 100)}% / SILVER ${Math.round(T.medal.silver * 100)}% / BRONZE ${Math.round(T.medal.bronze * 100)}%`;
    if (T.kind === 'mixed') { main = run.lapStart != null ? `LAP ${run.lapN + 1}/${T.laps}　${fmtTime(run.t - run.lapStart)}` : 'アウトラップ（コントロールラインから計測）'; sub = `平均 ${fmtTime(T.medal.bronze)} 以内（GOLD ${fmtTime(T.medal.gold)}）`; }
    hud.tc.innerHTML = `<div class="lap">${T.id} ${T.name}</div><div class="time">${main}</div><div class="sectors">${sub}</div>`;
    // 右上：試験ごとの情報
    let info = '';
    const B = T.box;
    if (T.kind === 'stop') {
      const d = B.s - run.sAbs;
      info = `<div class="lbl">停止枠まで</div><div class="big">${d > -30 ? `${d.toFixed(1)}m` : '--'}</div>`;
      if (T.board) info += `<div class="lbl">看板通過 ${run.vBoard != null ? `${run.vBoard.toFixed(0)}km/h` : `（${T.board.minV}km/h 以上）`}</div>`;
      if (T.minV) info += `<div class="lbl">最高速度 ${run.maxV.toFixed(0)}km/h（${T.minV}以上）</div>`;
    } else if (T.kind === 'slalom' || T.kind === 'gymkhana') {
      info = `<div class="lbl">パイロン</div><div class="big">${run.passedPylon}/${T.pylons.n}</div>`;
      if (T.kind === 'gymkhana') info += `<div class="lbl">パイロン周り ${run.turnDone ? '完了' : `${Math.round(Math.abs(run.turnAcc) * 180 / Math.PI)}°/360°`}　タッチ ${run.hits}本</div>`;
    } else if (T.kind === 'pit' && run.pitInfo) {
      const pi = run.pitInfo;
      info = `<div class="lbl">${run.phase === 'run' ? 'ピットロードへ（コース右側）' : run.phase === 'lane' ? `ピットボックスまで ${pi.toBox.toFixed(0)}m` : '作業完了・ピットアウト'}</div><div class="big ${pi.limitZone && kmh > T.limit ? 'neg' : ''}">${pi.limitZone ? `LIMIT ${T.limit}` : '—'}</div>`;
      if (run.phase === 'lane' && run.stopT > 0) info += `<div class="lbl">停止 ${run.stopT.toFixed(1)} / ${T.stopT}秒</div>`;
    } else if (T.kind === 'flags') {
      const f = run.flag;
      info = f ? `<div class="lic-hudflag f-${f}">${f === 'yellow' ? 'YELLOW' : f === 'red' ? 'RED' : 'GREEN'}</div>` : '';
      if (f === 'yellow' && run.yLim) info += `<div class="lbl">上限 ${run.yLim.toFixed(0)}km/h・追い越し禁止</div>`;
      if (f === 'red') info += `<div class="lbl">${T.red.within}秒以内に ${T.red.limit}km/h 以下・ピット入口へ</div>`;
    } else if (T.kind === 'overtake') {
      info = `<div class="lbl">抜いた台数</div><div class="big">${run.passedN || 0}/${T.cars.length}</div><div class="lbl">${T.within ? `${(T.within / 1000).toFixed(1)}km` : `${T.laps}周`}以内・接触で失格</div>`;
    } else if (T.kind === 'line') {
      info = `<div class="lbl">ラインからのずれ</div><div class="big">${run.devNow != null ? `${run.devNow >= 0 ? '右' : '左'} ${Math.abs(run.devNow).toFixed(1)}m` : '--'}</div>`;
    } else if (T.kind === 'laps') {
      info = `<div class="lbl">ラップ</div><div class="laps">${run.laps.map((l, i) => `<div>L${i + 1} ${fmtTime(l)}</div>`).join('')}</div>`;
    }
    else if (T.kind === 'laps' && (car.fuel || car.rt)) info = '';
    // 国際C-C：順位・シグナル・隊列・青旗・セーフティカー・燃料・タイヤ
    const posTxt = run.pos != null ? `<div class="lbl">順位</div><div class="big">P${run.pos}<small>/${this.others.filter((o) => o.role === 'race').length + 1}</small></div>` : '';
    if (T.kind === 'start') {
      const lamps = Array.from({ length: 5 }, (_, k) => `<i class="${!run.green && k < run.lights ? 'on' : ''}"></i>`).join('');
      info = `<div class="lic-lights ${run.green ? 'go' : ''}">${lamps}</div><div class="lbl">${run.green ? `GO　1コーナーの先（${T.check.s}m）まで順位を守る` : 'ランプが全部消えたらスタート'}</div>` + posTxt;
    } else if (T.kind === 'rolling') {
      info = `<div class="lic-hudflag f-${run.green ? 'green' : 'yellow'}">${run.green ? 'GREEN' : `隊列 ${T.formation.v}km/h`}</div><div class="lbl">${run.sAbs < T.formation.line ? 'コントロールラインまで追い越し禁止' : '追い越し可'}</div>` + posTxt;
    } else if (T.kind === 'defend') {
      info = posTxt + `<div class="lbl">この直線の進路変更 ${run.moves || 0}/1回</div>`;
    } else if (T.kind === 'blue') {
      const fast = this.others.filter((o) => o.role === 'fast').length;
      info = (run.flag === 'blue' ? `<div class="lic-hudflag f-blue">BLUE ${run.blueT.toFixed(1)}s</div>` : '') + `<div class="lbl">先に行かせた上位クラス</div><div class="big">${run.passedN || 0}/${fast}</div>`;
    } else if (T.kind === 'endu' || T.kind === 'nls') {
      const R = run.radioNow();
      info = (run.flag === 'blue' ? `<div class="lic-hudflag f-blue">BLUE ${run.blueT.toFixed(1)}s</div>` : '')
        + (T.kind === 'nls' && run.pos != null ? `<div class="lbl">クラス順位</div><div class="big">P${run.pos}<small>/${this.others.filter((o) => o.role === 'race').length + 1}</small></div>` : '')
        + (T.clock && run.hour != null ? `<div class="lbl">レース時刻 <b>${clockText(run.hour)}</b>${run.nightK > 0.5 ? '（夜）' : ''}　残り ${Math.max(0, T.laps - run.lapN)}周</div>` : '')
        + (T.changeMin ? `<div class="lbl">ドライバー交代 ${run.pitStops.filter((p) => p.change).length}/${T.changeMin}回以上</div>` : '')
        + (R ? `<div class="lic-radio">📻 ${radioText(R)}</div>` : '')
        + (this.evoNow ? `<div class="lic-radio evo">📻 カルマ：${this.evoNow.text}</div>` : '')
        + (this.evoTL ? this.teamStandings(run) : '')
        + (T.weather ? `<div class="lbl">路面 <b class="${run.wetNow ? 'neg' : ''}">${run.wetNow ? 'WET' : 'DRY'}</b>　タイヤ ${car.rt ? COMPOUNDS[car.rt.compound].name : '--'}</div>` : '')
        + (car.fuel ? `<div class="lbl">燃料 ${car.fuel.liters.toFixed(1)}L${run.use && run.use.d > 500 ? `（1周 約${(run.use.f / run.use.d * this.path.length).toFixed(2)}L）` : ''}</div>` : '')
        + (car.rt || T.damage ? carDiagram(car, T, run) : '')
        + (T.raceRules ? `<div class="lbl">警告 ${run.warnN}/${T.warnMax ?? 4}</div>` : '')
        + (T.offWarn != null ? `<div class="lbl">コースアウト警告 <b class="${run.offN ? 'neg' : ''}">${run.offN || 0}/${T.offWarn}</b></div>` : '')
        + `<div class="laps">${run.laps.slice(-6).map((l, i, a) => { const k = run.laps.length - a.length + i, f = run.lapInfo[k] || {}; return `<div>L${k + 1} ${fmtTime(l)}${f.tm ? '（交代）' : f.pit ? '（PIT）' : ''}</div>`; }).join('')}</div>`;
      if (run.stint) info = `<div class="lic-hudflag f-blue">${this.stintWho || 'ゼロ'}走行中</div><div class="lbl">早送り中。交代まで ${run.stint.wait != null ? `${Math.max(0, run.stint.wait).toFixed(0)}秒` : `${Math.max(0, (run.stint.target - run.sAbs) / 1000).toFixed(1)}km`}</div>` + info;
    } else if (T.kind === 'mixed') {
      info = (run.flag === 'blue' ? `<div class="lic-hudflag f-blue">BLUE ${run.blueT.toFixed(1)}s</div>` : '')
        + `<div class="lbl">ラップ（補正）</div><div class="laps">${run.laps.map((l, i) => `<div>L${i + 1} ${fmtTime(l)}（${fmtTime(run.corr[i])}）</div>`).join('') || '<div>--</div>'}</div>`
        + (run.lapStart != null ? `<div class="lbl">この周の規制・青旗・詰まり ${(run.lossLap || 0).toFixed(1)}秒${run.lossNow ? '（計上中）' : ''}</div>` : '')
        + (run.corr?.length > 1 ? `<div class="lbl">補正ラップの差 ${(Math.max(...run.corr) - Math.min(...run.corr)).toFixed(1)}秒（${T.spreadMax}秒以内）</div>` : '');
    } else if (T.kind === 'sc') {
      const ph = run.scPhase;
      info = (ph === 'sc' || ph === 'in' ? `<div class="lic-hudflag f-sc">${ph === 'in' ? 'SC IN THIS LAP' : 'SAFETY CAR'}</div><div class="lbl">追い越し禁止・隊列に追いつく</div>${scGapTxt(run, T)}` : ph === 'green' && run.sAbs < T.sc.green ? '<div class="lic-hudflag f-green">GREEN（コントロールラインから）</div>' : '') + posTxt;
    } else if ((T.kind === 'overtake' || T.kind === 'section') && T.cars && T.kind === 'section') info = posTxt;
    // ニュル：Code 60・黄旗の区間、部分的な雨、パンク
    if (run.zflag) { const z = run.zoneNow, inZ = z && run.sAbs >= z.a; info = (run.zflag === 'code60' ? `<div class="lic-hudflag f-code60">CODE 60</div>` : run.zflag === 'yellow' ? '<div class="lic-hudflag f-yellow">YELLOW</div>' : '<div class="lic-hudflag f-green">GREEN</div>') + (z ? `<div class="lbl">${inZ ? `上限 ${run.zLim?.toFixed(0)}km/h・追い越し禁止（残り ${Math.max(0, z.b - run.sAbs).toFixed(0)}m）` : `${(z.a - run.sAbs).toFixed(0)}m 先から 上限 ${run.zLim?.toFixed(0) ?? '--'}km/h`}</div>` : '') + info; }
    if (T.rainZones) info = `<div class="lbl">路面</div><div class="big ${run.wetNow ? 'neg' : ''}">${run.wetNow ? 'WET' : 'DRY'}</div>` + info;
    if (T.puncture && run.punctT != null) info = `<div class="lic-hudflag f-red">PUNCTURE</div><div class="lbl">${T.puncture.limit}km/h 以下でピットへ</div>` + info;
    if (car.fuel && T.fuel != null && T.kind !== 'endu' && T.kind !== 'nls') info += `<div class="lbl">燃料 ${car.fuel.liters.toFixed(1)}L</div>`;
    if (car.rt && T.tireMin != null && T.kind !== 'endu' && T.kind !== 'nls') info += carDiagram(car, T, run);
    if (T.kind === 'laps' && (car.fuel || car.rt)) info += `<div class="laps">${run.laps.map((l, i) => `<div>L${i + 1} ${fmtTime(l)}</div>`).join('')}</div>`;
    if (run.cond) info += `<div class="lbl">${condText(run.cond)}</div>`;
    if (T.kind === 'section' && T.offWarn != null) info = `<div class="lbl">コースアウトの警告</div><div class="big ${run.offN ? 'neg' : ''}">${Math.min(run.offN || 0, T.offWarn)}/${T.offWarn}</div><div class="lbl">${(run.offN || 0) >= T.offWarn ? '<b class="neg">次は失格</b>' : '4回目で失格・壁は1回で失格'}</div>` + info;
    hud.tr.innerHTML = info ? `<div class="lic-tr">${info}</div>` : ''; // 暗い下地の上に（空・建物の明るい背景でも読める）
    const gh = this.ghostKind !== 'none' ? `　ゴースト：${GHOST_NAMES[this.ghostKind]}` : '';
    hud.tl.innerHTML = `<div class="who">ライセンス試験　<span>${this.def.name}${T.wet ? '・雨' : T.rainZones ? '・ところにより雨' : ''}${T.night || run.nightK > 0.5 ? '・夜' : ''}</span>${this.triesTxt}</div><div>${T.short || T.pass}</div><div class="hint">${SUSPENDABLE[T.kind] ? 'Escでメニュー' : 'R長押しですぐやり直し・Escでメニュー'}　リセット・${T.kind === 'section' && T.offWarn != null ? '壁への' : ''}接触${T.offWarn != null ? `は失格・コースアウトは ${T.offWarn} 回まで警告` : '・コースアウトは失格'}${gh}</div>`;
    const cars = this.others.filter((o) => !o.parkedNow).map((o) => { if (o.active === false) { const p = this.path.posAt(o.sAbs); return { x: p.x, z: p.z, h: p.h, color: ROLE_MAP[o.role] || '#4aa3ff' }; } return { x: o.car.x, z: o.car.z, h: o.car.h, color: ROLE_MAP[o.role] || '#4aa3ff' }; });
    if (this.ghostModel && this.ghostModel.visible) { const gc = this.demo ? this.demo.car : this.ghostCar; if (gc) cars.push({ x: gc.x, z: gc.z, h: gc.h, color: 'rgba(255,255,255,0.6)', ghost: true }); }
    cars.push({ x: car.x, z: car.z, h: car.h, self: true });
    hud.drawMap(cars);
  }

  finish() {
    const g = this.game, st = g.story, T = this.test, res = this.run.result;
    if (this.state === 'done') return;
    this.state = 'done';
    this.dropSuspend();
    this.session.controlsEnabled = false;
    this.session.coastBrake = 0.6;
    const prev = testRec(st, T.id);
    const prevBest = prev?.best ?? null, prevOld = bestOld(T, prev); // prevOld：前の自己ベストが旧ルール（B15 の前の物理）の記録
    if (this.opts.cpUsed && res.pass) res.medalCap = 'silver'; // チェックポイントから再開した走り
    if (!res.pass && res.reasons?.[0] === 'リセットした' && (this.run.t || 0) < 10) { this.retryQuiet = true; } // 走り出して10秒以内のリセット（R長押しのやり直し）は挑戦に数えない
    const out = this.retryQuiet ? { medal: null, quiet: true } : recordResult(st, T, res);
    const replay = this.rec.finish({ carId: this.def.carId, equipped: this.def.equipped, setup: null, color: PLAYER.color, test: T.id, value: res.value });
    this.replay = replay;
    const isBest = out.medal && testRec(st, T.id).best === res.value && (prevBest == null || res.value !== prevBest);
    if (isBest) { putReplay('lic_' + T.id, replay).then((ok) => { if (ok) testRec(st, T.id).replay = true; }); }
    g.audio.beep(res.pass ? 1200 : 300, 0.3, 0.2);
    this.hud.flash(res.pass ? (out.medal ? MEDAL_NAME[out.medal] : '合格') : res.short ? '失格' : '不合格', 2, res.pass ? fmtMedalValue(T, res.value) : res.reasons[0]);
    setTimeout(() => { if (g.mode === this) this.showResult(res, out, prevBest, isBest, prevOld); }, 1400);
  }

  // 結果と分析
  showResult(res, out, prevBest, isBest, prevOld = false) {
    this.resultShown = true;
    const g = this.game, st = g.story, T = this.test;
    const d = res.detail || {}, s = res.stats || {};
    const rows = [];
    const row = (k, v) => rows.push(el('tr', {}, el('th', {}, k), el('td', {}, v)));
    if (res.pass) {
      row('記録', `${fmtMedalValue(T, res.value)}`);
      const nextM = MEDALS.slice().reverse().find((m) => !medalOf(T, res.value) || MEDALS.indexOf(m) < MEDALS.indexOf(medalOf(T, res.value)));
      if (medalOf(T, res.value) !== 'gold' && nextM) {
        const tgt = T.medal[nextM], diff = higherBetter(T) ? tgt - res.value : res.value - tgt;
        row(`${MEDAL_NAME[nextM]} まで`, T.medal.type === 'tire' ? `タイヤ残りあと ${(diff * 100).toFixed(1)}%` : T.medal.type === 'score' ? `あと ${diff.toFixed(1)}点` : T.medal.type === 'err' ? `あと ${diff.toFixed(2)}m` : T.medal.type === 'pos' ? `あと ${diff}位` : `あと ${diff.toFixed(3)}秒`);
      }
      if (prevBest != null) row('自己ベスト', `${fmtMedalValue(T, prevBest)}${prevOld ? '（旧ルール）' : ''}${isBest ? (prevOld ? '　→ 今のルールの記録に' : '　→ 更新！') : ''}`);
    } else {
      if (res.short && res.value != null) { row('記録', fmtMedalValue(T, res.value)); row('合格まで', T.medal.type === 'time' ? `あと ${(res.value - T.medal.bronze).toFixed(3)}秒` : `ブロンズ ${fmtMedalValue(T, T.medal.bronze)}`); }
      row(res.short ? '失格の理由' : '不合格の理由', res.reasons.join(' / '));
      row('アドバイス', advice(T, res.reasons[0] || ''));
    }
    row('走行時間', fmtTime(d.t));
    row('最高速度', `${d.maxV}km/h`);
    if (d.laps?.length) row('ラップ', d.laps.map((l) => fmtTime(l)).join('　'));
    if (s.avg != null) row('平均ラップ', `${fmtTime(s.avg)}（${fmtTime(T.medal.time)} 以内）`);
    if (s.sd != null) row('ばらつき（標準偏差）', `${s.sd.toFixed(3)}秒`);
    if (s.err != null) row('停止位置', `枠の中心から ${s.ds >= 0 ? '奥へ' : '手前に'} ${Math.abs(s.ds).toFixed(2)}m`);
    if (s.rms != null) row('ライン', `ずれ（RMS）${s.rms.toFixed(2)}m → ${s.lineScore}点　ペース ${s.pace}点（${fmtTime(s.lap)}）`);
    if (T.penalty && d.hits) row('パイロンタッチ', `${d.hits}本（+${d.hits * T.penalty}秒）`);
    if (this.run.vBoard != null) row('看板通過', `${this.run.vBoard.toFixed(0)}km/h`);
    if (T.id === '24H-01' && res.pass) row('決勝のグリッド', `クラス ${h24Grid(res.value, T.medal.gold)}番手（予選の自己ベストで決まります）`);
    if (T.kind === 'nls' && s.classN) row('クラス', `${s.classN}台中 ${res.pass ? res.value : '--'}位　ピット ${s.stops}回`);
    res.finisher = this.run.stint ? (this.run.stintWho || 'ゼロ') : null; // チェッカーを受けたのが交代したドライバー
    if (res.finisher && T.kind === 'nls') row('チェッカー', `${res.finisher}（ドライバー交代の周回中にゴール）`);
    const box = panel(`${T.id}　${T.name}`,
      el('div', { class: 'lic-result ' + (res.pass ? 'ok' : 'ng') }, res.pass ? '合格' : res.short ? `失格（${res.short}）` : '不合格', out.medal ? medalBadge(out.medal) : null),
      el('table', { class: 'lic-table' }, ...rows),
      triesBox(st, T),
      ...grantEls(out, st, res.pass),
      T.kind === 'nls' && res.pass && res.value === 1 ? zeroCheer(st, finishKind(T, res.finisher)) : null);
    const dlg = attachSpeaker(el('div', { class: 'screen dialog result license' }, box));
    const close = () => { menu.destroy(); dlg.remove(); };
    const menu = new Menu(g, [
      ...(!res.pass && this.cp && !this.opts.cpUsed ? [{ label: `${this.cp.run.lapN + 1}周目の頭から再開`, sub: '1レースに1回だけ。+60秒（ほかの車は60秒先へ）・メダルはシルバーまで', action: () => { close(); this.resumeCp(); } }] : []),
      triesInfo(st, T)?.left === 0 ? { label: 'もう一度（リトライ）', disabled: true, sub: `この週の挑戦は ${triesInfo(st, T).max}回まで。次の週にもう一度`, action: () => {} } : { label: 'もう一度（リトライ）', sub: `${SUSPENDABLE[T.kind] ? '最初から' : 'R 長押しでも走行中にすぐやり直せます'}　ゴースト：${GHOST_NAMES[this.ghostKind]}`, action: () => { close(); this.retry(); } },
      { label: 'この走りのリプレイを見る', action: () => { close(); this.watchReplay(); } },
      { label: 'ライセンスセンターへ', sub: '試験の一覧・ブリーフィング（ゴーストの選択）', action: () => { close(); this.leave({ test: T.id }); } },
      { label: '街へ戻る', action: () => { close(); this.leave(null); } },
    ], { onBack: () => { close(); this.leave({ test: T.id }); } });
    box.appendChild(menu.root);
    if ((out.granted || []).includes('24H')) { menu.root.style.display = 'none'; showEnding(g, res, () => { menu.root.style.display = ''; g.ui.appendChild(dlg); }); }
    else g.ui.appendChild(dlg);
  }

  // 確認用（tools/s_license.cjs）：自分の車をお手本の運転で走らせる
  debugAuto() {
    const T = this.test, P = this.P;
    P.ai = makeDemoDriver(T, this.path, P.car); this.session.readPlayerInput = () => {};
    // ピットの試験：お手本と同じ周にピットへ（作業はお手本の内容。PitStop のメニューは使わない）
    if (T.demoPit && this.pitStop) {
      this.pitStop.off = true; this.session.inputFilter = null;
      const pit = new AIPit(this.path, P, boxSOf(this.path.C)), plan = T.demoPit.map((x) => ({ ...x }));
      pit.onService = (job) => this.run.service(job, P.car);
      const base = P.aiOverride;
      P.aiOverride = (dt, others) => {
        if (base(dt, others)) return true;
        if (this.run.stint) { P.car.input = { throttle: 0, brake: 1, steer: 0 }; return true; }
        const Q = this.run.lapStart != null && plan.find((x) => !x.done && x.lap === this.run.lapN + 1);
        if (Q && pit.state === 'none') { Q.done = true; pit.request(Q.liters || 0, { compound: Q.compound || null, change: Q.change || 0 }); }
        return pit.update(dt, others);
      };
    }
  }

  suspend() {
    const st = this.game.story;
    licState(st).suspendRun = { ...suspendState(this.run, this.P.car, this.others), cpUsed: !!this.opts.cpUsed }; // チェックポイントから再開した走りは、中断しても印を残す（メダルはシルバーまで・再開は1回）
    saveGame(st);
    this.state = 'done'; this.paused = false;
    this.leave(null, '試験を中断しました（ライセンスセンターから再開できます）');
  }

  // チェックポイント（周の頭）から再開：自分は60秒失う＝ほかの車はそれぞれの平均の速さで60秒先へ（簡易計算の状態で置き直す）
  resumeCp() {
    const g = this.game, S = JSON.parse(JSON.stringify(this.cp));
    S.others.forEach((o, k) => {
      if (o.sAbs == null) return;
      const v = S.vAvg?.[k] ?? 40;
      o.sAbs += v * CP_PENALTY; o.active = false; o.vSim = v; o.pose = null; o.prevS = null; o.hint = -1;
    });
    S.run.t = (S.run.t || 0) + CP_PENALTY;
    g.transition(() => g.setMode(new LicenseTestMode(g, { ...this.opts, resume: S, cpUsed: true })));
  }
  retry() { const g = this.game; this.dropSuspend(); g.transition(() => g.setMode(new LicenseTestMode(g, { ...this.opts, resume: null }))); }
  // 中断セーブを消す（最後まで走った・やり直した）
  dropSuspend() { const L = licState(this.game.story); if (L.suspendRun?.testId === this.test.id) { delete L.suspendRun; saveGame(this.game.story); } }

  watchReplay() {
    const g = this.game, opts = this.opts, T = this.test;
    g.transition(() => g.setMode(new ReplayMode(g, { layout: this.layout, replay: this.replay, record: null, back: () => { const Town = opts.townMode, pos = opts.returnPos; return new Town(g, { area: pos.area, returnPos: pos, message: 'ライセンスセンター', license: { test: T.id } }); } })));
  }

  leave(license, message = null) {
    const g = this.game, Town = this.opts.townMode, pos = this.opts.returnPos;
    g.transition(() => g.setMode(new Town(g, { area: pos.area, returnPos: pos, message: message || (license ? 'ライセンスセンター' : 'サーキットから戻りました'), license })));
  }

  pause() {
    const g = this.game;
    this.paused = true;
    pauseMenu(g, `${this.test.id} ${this.test.name}`, [
      { label: '再開', action: () => { this.paused = false; } },
      ...(this.run.stint && this.run.stint.wait == null ? [{ label: 'ピットイン指示', sub: this.run.stint.called ? `${this.stintWho || 'ゼロ'}はピットへ戻る途中です` : `${this.stintWho || 'ゼロ'}を予定より早く、次にピットへ戻す（ピットロードの手前を過ぎていれば次の周）`, disabled: !!this.run.stint.called, action: () => { this.paused = false; if (!this.run.callIn()) this.hud.flash('', 1.2, 'この周は戻せない（ピット作業の指示どおりの周回）'); } }] : []),
      { label: 'やり直す', sub: '最初から（記録には残りません）', action: () => this.retry() },
      ...(SUSPENDABLE[this.test.kind] ? [{ label: '中断セーブして街へ戻る', sub: this.run.stint || this.pitStop?.active ? `ピット・${this.stintWho || 'ゼロ'}の周回の間は中断できません` : '試験の状態を保存します。ライセンスセンターから続きを走れます', disabled: this.state !== 'run' || !!this.run.stint || !!this.pitStop?.active, action: () => this.suspend() }] : []),
      { label: 'ライセンスセンターへ戻る', sub: '試験をやめます（記録には残りません）', action: () => this.leave({ test: this.test.id }) },
      { label: '試験をやめて街へ戻る', action: () => this.leave(null) },
    ], () => { this.paused = false; });
  }

  exit() {
    const g = this.game;
    this.session.dispose();
    this.hud.destroy();
    g.world.scene.remove(this.objs);
    if (this.rain) { this.rain.dispose(); this.rain = null; }
    if (this.night) { this.night.dispose(); this.night = null; }
    if (this.ghostModel) g.world.scene.remove(this.ghostModel);
    g.world.setCourse(null);
    g.mirrorModel = null;
  }
}

// 不合格の理由ごとのひとこと
function advice(T, why) {
  if (/未達/.test(why)) return '最後まで走れているので、あとは速さ。お手本のゴーストと比べて、離される所（立ち上がりのアクセル・ブレーキの始め）から直す';
  if (/コースアウト/.test(why)) return T.offWarn != null ? `進入速度を落とし、早めに向きを変えて立ち上がりで踏む。4輪とも白線の外に出るのは ${T.offWarn}回まで（警告）` : '進入速度を落とし、早めに向きを変えて立ち上がりで踏む。4輪とも白線の外に出たら失格';
  if (/接触/.test(why)) return T.kind === 'overtake' ? '並んだら相手の幅を残す。抜けない区間では無理に並ばず、次の直線を待つ' : 'ライン取りに余裕を持って、壁・車から離れて走る';
  if (/パイロン/.test(why)) return 'パイロンの手前で減速を終え、向きを変えてからアクセル。車の幅を意識する';
  if (/停止|枠/.test(why)) return 'ブレーキは早めに強く踏み、止まる直前に少し抜いて距離を合わせる';
  if (/看板|最高速度/.test(why)) return 'アクセルを全開にし、早めにシフトアップ（ATなら踏み続ける）';
  if (/速度超過/.test(why)) return 'ピットロードの入口までに 60km/h 以下へ。ピット中はメーターを見ながら一定の速さで';
  if (/白線/.test(why)) return 'ピット出口は白線の内側を走り、線が終わってからコースへ合流する';
  if (/黄旗/.test(why)) return '黄旗の区間はお手本より十分遅く。前の遅い車は区間が終わる（緑旗）まで抜かない';
  if (/赤旗/.test(why)) return '赤旗を見たらすぐに減速。80km/h 以下でピット入口まで';
  if (/リセット/.test(why)) return 'リセットは失格です。やり直しはポーズメニューから';
  if (/制限時間|抜ききれ/.test(why)) return 'お手本のゴーストのラインとペースを参考に';
  return 'お手本のゴーストと比べて、どこで差がついたか見てみよう';
}

// 保存した走り（Recorder）の再生用の車（ReplayMode と同じ並び）
export function replayCar(rep) {
  const spec = buildSpec(rep.carId, rep.equipped, rep.setup || null), L = spec.wheelbase, b = L * spec.frontWeight;
  return { spec, a: L - b, b, x: 0, z: 0, h: 0, pitch: 0, roll: 0, gy: 0, gp: 0, gr: 0, heave: 0, steer: 0, spinF: 0, spinR: 0, rpm: 0, vu: 0, vv: 0, gear: 1, boost: 0, slip: 0, input: { brake: 0, throttle: 0, steer: 0 }, get speed() { return Math.abs(this.vu); } };
}
export function replayPose(r, t, G) {
  const f = Math.min(r.frames - 1.001, Math.max(0, t * r.rate)), i = Math.floor(f), k = f - i, d = r.data, S = r.stride;
  const a = i * S, b = (i + 1) * S, lerp = (j) => d[a + j] + (d[b + j] - d[a + j]) * k;
  G.x = lerp(0); G.z = lerp(1);
  let dh = d[b + 2] - d[a + 2]; if (dh > Math.PI) dh -= Math.PI * 2; if (dh < -Math.PI) dh += Math.PI * 2;
  G.h = d[a + 2] + dh * k;
  G.pitch = lerp(3); G.roll = lerp(4); G.steer = lerp(5); G.spinF = lerp(6); G.spinR = lerp(7); G.rpm = lerp(8); G.vu = lerp(9); G.gear = d[a + 10];
  G.input.brake = d[a + 11]; G.input.throttle = d[a + 12];
  if (S >= 19) { G.gy = lerp(15); G.gp = lerp(16); G.gr = lerp(17); G.heave = lerp(18); }
}

// ---------------- エンディング（ニュル24h 出場・STEP8 達成） ----------------
// 流れる文（スタッフロール風）。クリック・キーで次へ（最後まで流れたら自動で閉じる）
const ENDING = [
  ['h', 'ニュルブルクリンク 24時間レース'],
  ['', '{classes}'],
  ['gap'],
  ['', 'つくばの小さな試験場から始まった。'],
  ['', '停止枠に止まれず、パイロンを倒し、'],
  ['', 'それでも、もう一度ヘルメットをかぶった。'],
  ['gap'],
  ['', '国内B、国内A、最初のレース。'],
  ['', '鈴鹿の雨、北コースの 170 のコーナー。'],
  ['', '夜の森、Code 60、背中に迫る GT3。'],
  ['gap'],
  ['', 'そしていま、24時間を走りきった。'],
  ['gap'],
  ['h', 'TEAM OVERTAKE'],
  ['', `ドライバー　${'{me}'}`],
  ['', 'セカンドドライバー　不知火ゼロ'],
  ['', '{third}'],
  ['', `チーフインストラクター　${INSTRUCTOR}`],
  ['', 'チームメイト・メカニック・ピットクルーのみんな'],
  ['gap'],
  ['', '{last1}'],
  ['', '{last2}'],
  ['gap'],
  ['h', 'THE END'],
  ['', '― ライセンスの記録はこれからも更新できます ―'],
];
// ゴールしたドライバーで、ゼロのひとことを変える（finisher：交代したドライバーの名前。null はカケル）
function finishKind(T, fin) {
  if (T.id !== '24H-02') return fin ? 'nls_zero' : 'nls';
  return fin === '白鷺ノア' ? 'h24_noa' : fin === '辻本アキラ' ? 'h24_tsuji' : fin ? 'h24_zero' : 'h24';
}
// 2クラス出場（第五部のスケジュールでエントリーした）なら、ノアのランエボ（SP3T・自動計算）の結果も
export function showEnding(g, res, onDone) {
  const evo = g.story ? h24EvoResult(g.story) : null, me = res.value;
  const cls = (p) => (p === 1 ? '優勝' : p && p <= 3 ? '表彰台' : p ? `${p}位` : 'リタイア');
  const both = me === 1 && evo?.pos === 1, fin = res.finisher || null;
  const third = g.story?.sched?.twoClass ? '辻本アキラ' : '白鷺ノア';
  const sub = {
    '{third}': `サードドライバー　${third}`,
    '{classes}': evo ? `SP3 クラス　${cls(me)}（GR86 #86）　／　SP3T クラス　${cls(evo.pos)}（ランエボ　白鷺ノア・天城カナタ）` : `SP3 クラス　${cls(me)}`,
    '{last1}': both ? '「……2クラス制覇、か。' : me === 1 || evo?.pos === 1 ? '「クラス優勝。よくやった。' : '「よくやった。だが、ここはゴールじゃない。',
    '{last2}': both ? '　次に来るときは、総合だな。」' : me === 1 || evo?.pos === 1 ? '　次は、2台そろって表彰台の真ん中だ。」' : '　次は、クラス優勝だ。」',
  };
  const lines = ENDING.map(([k, t]) => (k === 'gap' ? el('div', { class: 'gap' }) : el('div', { class: k === 'h' ? 'h' : '' }, (sub[t] || t).replace('{me}', PLAYER.name))));
  if (evo) { const aw = evoAwards(me, evo); if (aw.length) lines.splice(Math.max(0, lines.length - 4), 0, el('div', { class: 'gap' }), el('div', { class: 'h' }, 'TEAM OVERTAKE の記録'), ...aw.map((a) => el('div', {}, a))); }
  // ごほうび（B11）：称号・記念写真。セーブに残す（ライセンスセンターに表示）
  const awards = evo ? evoAwards(me, evo) : [];
  if (g.story && awards.length) { const A = (g.story.awards ||= []); for (const a of awards) if (!A.includes(a)) A.push(a); }
  const roll = el('div', { class: 'roll' }, el('div', { class: 'pos' }, both ? '2クラス優勝！' : `クラス ${me}位${evo ? `　／　エボ ${evo.pos ? `${evo.pos}位` : 'リタイア'}` : ''}`), ...lines);
  // 左右にカルマとノアの立ち絵（少し遅れて現れる）と、ひとこと
  const evoWon = evo?.pos === 1, evoPod = evo?.pos && evo.pos <= 3;
  const finShort = { 白鷺ノア: 'ノア', 辻本アキラ: '辻本' }[fin] || fin;
  const karmaSay = fin && me === 1 ? `おかえりなさい、みなさん。チェッカーは${finShort}さんでしたね。86、3人で表彰台の真ん中まで運んでくれました` : both ? '2台とも、ちゃんと帰ってきました。……それも、いちばん上に' : me === 1 ? 'おかえりなさい、カケルさん、ゼロさん。86、壊さずに表彰台の真ん中まで運んでくれましたね' : 'おかえりなさい、カケルさん、ゼロさん。86、最後までちゃんと走りましたね';
  const noaSay = !evo ? (fin === '白鷺ノア' ? 'チェッカー、わたしが受けちゃった。……次はエボで、自分のクラスのを受けるからね' : 'わたしのスティントも、悪くなかったでしょ。……次はエボも出すからね') : evoWon ? (both ? '2クラス、だね。……わたしの方が、ちょっとだけ速かったけど' : 'わたしは勝ったよ。次はそっちの番') : evoPod ? '表彰台。次は真ん中に立つから' : evo.pos ? `${evo.pos}位。……来年は、わたしが前` : 'リタイア。……悔しい。来年、絶対にもう一回';
  const side = (id, face, cls, name, say) => { const st0 = portraitStage(id, face); st0.classList.add('end-side', ...cls.split(' ')); st0.appendChild(el('div', { class: 'end-say' }, `${name}「${say}」`)); return st0; };
  const scr = el('div', { class: 'screen lic-ending with-cast' }, roll,
    side('karma', 'a', me === 1 && zeroCheer(g.story) ? 'left swap-out' : 'left', 'カルマ', karmaSay),
    me === 1 && zeroCheer(g.story) ? side('zero', 'b', 'left swap-in', 'ゼロ', zeroCheerText(finishKind({ id: '24H-02' }, fin))) : null,
    side('noa', evoWon || both ? 'b' : 'a', 'right', 'ノア', noaSay),
    el('div', { class: 'hint skip' }, 'クリック／キーで次へ'));
  g.ui.appendChild(scr);
  g.audio.beep(880, 0.25, 0.15);
  let done = false;
  // 閉じたキーが結果のメニューに届かないように（止めて、少し待ってから結果を出す）
  const close = (e) => { if (e && e.stopPropagation) { e.stopPropagation(); e.preventDefault(); } if (done) return; done = true; window.removeEventListener('keydown', close, true); scr.remove(); setTimeout(() => { g.input.pressed.clear(); onDone(); }, 250); };
  setTimeout(() => { scr.addEventListener('click', close); window.addEventListener('keydown', close, true); }, 1500);
  roll.addEventListener('animationend', close);
}
