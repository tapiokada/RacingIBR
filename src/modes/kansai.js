// 第四部の寄り道「関西遠征」の画面：会話の場面（data/kansai.js）と SAKABE の招待レース。街（town.js の知らせ＝story.js の storyNotices）と尼崎（cityStory.js）から呼ぶ
import { seasonScene } from './story.js';
import { autoSave, fmtMoney, activeCar } from '../save.js';
import { el, panel } from '../ui/ui.js';
import { RIVAL_BY_ID } from '../data/rivals.js';
import { PART_BY_ID } from '../data/parts.js';
import { LAYOUTS } from '../data/map.js';
import { FUND_GOAL, teamState } from '../data/team.js';
import { raceCar } from '../data/racecar.js';
import { tuneSpecFn } from '../data/tune86.js';
import { buildSpec } from '../physics/spec.js';
import { getCoursePath } from '../physics/track.js';
import { districtOf } from '../data/cityDistricts.js';
import { sectorGaps, worstSector } from '../ui/racereview.js';
import { KANSAI_FUND, KANSAI_SCENES, KANSAI_STEP, KANSAI_RACE, KANSAI_BOSS, KANSAI_AID, KANSAI_SPONSOR, KANSAI_PART, kansaiScene, kansaiState, kansaiContract, kansaiGoal } from '../data/kansai.js';
import { kansaiField, kansaiMatch, MATCH_SKILL, raceAdvice, sectorKind } from '../data/kansaiRace.js';
import { matchSpec, soloLap } from './kansaiLap.js';

export const KANSAI_COLOR = '#ffb35c';

const END = {
  K401: ['尼崎へ行けるようになった（ポーズメニューのエリア切り替え）', '寄り道です。行かなくても本編は進められます。先の部に進んだあとでも行けます'],
  K402: ['寄り道の目標：尼崎の走り屋に3人勝つ'],
  K403: ['SAKABE 招待レースに出られるようになった（JR尼崎駅 北口の受付か、ポーズメニューの「走る」から）', '相手の車は、あなたの車に合わせて絞られます。コテツより前でゴールすれば契約。何度でも出られます'],
  K404: [`契約金 ${fmtMoney(KANSAI_FUND)} が参戦資金に入る`, `限定パーツ「${PART_BY_ID[KANSAI_PART].name}」を受け取る（ガレージで装着）`, `${KANSAI_SPONSOR}：これからバトル・レースに勝つたびに、参戦資金へ ${fmtMoney(KANSAI_AID.pay)}（${KANSAI_AID.max}回まで）`],
};
// 出すべき場面があれば出す。host：dialog・session・hud を持つ街のモード。next：閉じたあと。出したら true
export function kansaiNotice(g, host, area, next = null) {
  const st = g.story, id = host.dialog ? null : kansaiScene(st, area);
  if (!id) return false;
  playScene(g, host, KANSAI_SCENES[id], END[id], () => {
    if (id === 'K404') {
      const n = kansaiContract(st);
      host.hud.flash('関西遠征 完', 4, `${KANSAI_SPONSOR}と契約　参戦資金 +${fmtMoney(n)}（${fmtMoney(teamState(st).fund)} / ${fmtMoney(FUND_GOAL)}）`);
    } else {
      kansaiState(st).step = Math.max(kansaiState(st).step, KANSAI_STEP[id]);
      const t = kansaiGoal(st, area); if (t) host.hud.flash('関西遠征', 3.5, `寄り道：${t}`);
    }
    autoSave(st); // 進みを残す：オートセーブの枠へ（手動の枠は GS で）
    next?.();
  });
  return true;
}
// 会話の場面を、車を止めて出す
export function playScene(g, host, scene, info, done) {
  const s = host.session;
  s.controlsEnabled = false; s.frozen = true;
  host.hud.prompt.style.display = 'none';
  const close = () => { g.input.pressed.clear(); host.dialog = null; s.controlsEnabled = true; s.frozen = false; host.poiCool = 0.5; done(); };
  host.dialog = seasonScene(g, scene, { info, items: [{ label: '閉じる', action: close }] });
}

// ---- 招待レース ----
const laps = new Map(); // 測ったラップ（車の仕様ごと。この起動の間だけ）
// 自分の車で1周走らせて測る（約1秒。画面が固まらないように少しずつ）
function measureLap(st) {
  const rc = raceCar(st), c = rc || activeCar(st), fn = rc ? tuneSpecFn(st) : null, key = JSON.stringify([c.carId, c.equipped, c.setup || null, !!rc && (st.sched?.tune86 || 1)]);
  if (laps.has(key)) return Promise.resolve(laps.get(key));
  const sp = buildSpec(c.carId, c.equipped, c.setup || null), J = soloLap(getCoursePath(LAYOUTS.find((l) => l.key === KANSAI_RACE)), fn ? fn(sp) : sp, MATCH_SKILL);
  return new Promise((res) => {
    const work = () => { const t0 = Date.now(); for (;;) { const r = J.next(); if (r.done) { laps.set(key, r.value); res(r.value); return; } if (Date.now() - t0 > 80) break; } setTimeout(work, 0); };
    work();
  });
}
// 顔ぶれと、相手の絞り（openRaceEntry の invite）
export function kansaiInvite(st, lap) {
  const K = kansaiState(st); K.lap ||= Math.round(lap * 100) / 100;
  const ids = kansaiField((st.raceCount || 0) + 1), M = kansaiMatch(ids, lap, K.lap);
  return { ids, ref: lap, match: M, spec: (id, sp) => matchSpec(sp, M[id].q), lap: (id) => M[id].lap, rule: `町内の決まり：相手の車は、あなたの車（目安 1周 ${fmtLap(lap)}）に合わせて吸気とタイヤを絞ります。${RIVAL_BY_ID[KANSAI_BOSS].name}より前でゴールすれば契約です` };
}
const fmtLap = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

// 受付（車の速さを測る）→ エントリー → 週末 → 尼崎へ戻る。コテツより前でゴールなら契約の場面。back({ pose, message })：尼崎のモードを作る
export async function openKansaiRace(g, { pos, back, onCancel }) {
  const st = g.story, wait = el('div', { class: 'screen dialog' }, panel('SAKABE CIRCUIT 招待レース — 受付', el('div', { class: 'hint' }, 'あなたの車の速さを測っています…（相手の車を合わせるため）')));
  g.ui.appendChild(wait);
  const [{ openRaceEntry }, lap] = await Promise.all([import('./raceweekend.js'), measureLap(st)]).finally(() => wait.remove()); // raceweekend は story.js から読まれるので、ここで読み込む（互いの import を避ける）
  class Return { constructor(game, o = {}) { return back({ pose: o.returnPos || pos, message: o.message }); } }
  const invite = kansaiInvite(st, lap);
  openRaceEntry(g, KANSAI_RACE, 0, {
    returnPos: pos, townMode: Return, onCancel, title: 'SAKABE CIRCUIT 招待レース — エントリー', free: true, invite,
    extra: { onResult: (r) => kansaiResult(st, r, lap, pos) },
  });
}
// 決勝の結果：コテツより前でゴールしたら、その場で記録してオートセーブ（つづきは尼崎から。契約の場面は街に戻ったとき）。戻り値：結果の画面に足す箱
export function kansaiResult(st, r, lap, pos) {
  const K = kansaiState(st), bi = r.rows.findIndex((x) => x.e.id === KANSAI_BOSS), boss = r.rows[bi], me = r.rows[r.pos - 1], name = RIVAL_BY_ID[KANSAI_BOSS].name;
  const ahead = !!r.pos && (boss?.o.finish == null || r.pos <= bi);
  if (ahead) { K.won ||= 1; keepIn(st, 'amagasaki', pos); return el('div', { class: 'reward kansai-win' }, `${name}より前でゴール！　街に戻ると契約です`); }
  if (K.won) return null;
  const G = r.pos && boss ? sectorGaps(me.o.tr.sectors, boss.o.tr.sectors) : [], W = worstSector(G), kinds = [0, 1, 2].map((k) => sectorKind(r.path, k));
  const T = raceAdvice({ sum: W?.sum || null, best: me?.o.laps.length ? Math.min(...me.o.laps) : null, ref: lap, equipped: r.equipped, parts: PART_BY_ID, kinds, names: kinds.map((x) => districtOf('amagasaki', x.mid.x, x.mid.z)?.name) });
  return el('div', { class: 'rival-hint kansai-advice' }, el('div', { class: 'rh-title' }, r.pos ? `${name}に ${(me.o.finish - boss.o.finish).toFixed(1)}秒 届かず — 次に向けて` : `リタイア — ${name}より前でゴールすれば契約です`), ...T.map((t) => el('div', { class: 'rh-line' }, t)));
}
// レースの間は、街の記録（st.area）が外れている：その街にいることにしてオートセーブ
function keepIn(st, area, pos) { const a = st.area, p = st.pos; st.area = area; if (pos) st.pos = { ...pos, area }; autoSave(st); st.area = a; st.pos = p; }
