// 第四部の寄り道「関西遠征」の画面：会話の場面（data/kansai.js）と SAKABE の招待レース。街（town.js の知らせ＝story.js の storyNotices）と尼崎（cityStory.js）から呼ぶ
import { seasonScene } from './story.js';
import { autoSave, fmtMoney } from '../save.js';
import { FUND_GOAL, teamState } from '../data/team.js';
import { KANSAI_FUND, KANSAI_SCENES, KANSAI_STEP, KANSAI_RACE, KANSAI_BOSS, KANSAI_AID, KANSAI_SPONSOR, kansaiScene, kansaiState, kansaiContract, kansaiGoal } from '../data/kansai.js';

export const KANSAI_COLOR = '#ffb35c';

const END = {
  K401: ['尼崎へ行けるようになった（ポーズメニューのエリア切り替え）', '寄り道です。行かなくても本編は進められます。先の部に進んだあとでも行けます'],
  K402: ['寄り道の目標：尼崎の走り屋に3人勝つ'],
  K403: ['SAKABE 招待レースに出られるようになった（JR尼崎駅 北口の受付か、ポーズメニューの「走る」から）', '大物コテツは格上（参考ラップ 2分50秒台）。車を仕上げてから挑もう。何度でも出られます'],
};
// 出すべき場面があれば出す。host：dialog・session・hud を持つ街のモード。next：閉じたあと。出したら true
export function kansaiNotice(g, host, area, next = null) {
  const st = g.story, id = host.dialog ? null : kansaiScene(st, area);
  if (!id) return false;
  playScene(g, host, id, END[id], () => { kansaiState(st).step = Math.max(kansaiState(st).step, KANSAI_STEP[id]); keep(st); const t = kansaiGoal(st, area); if (t) host.hud.flash('関西遠征', 3.5, `寄り道：${t}`); next?.(); });
  return true;
}
// 進みを残す：オートセーブの枠へ（手動の枠は GS で）
const keep = (st) => autoSave(st);

function playScene(g, host, id, info, done) {
  const s = host.session;
  s.controlsEnabled = false; s.frozen = true;
  host.hud.prompt.style.display = 'none';
  const close = () => { g.input.pressed.clear(); host.dialog = null; s.controlsEnabled = true; s.frozen = false; host.poiCool = 0.5; done(); };
  host.dialog = seasonScene(g, KANSAI_SCENES[id], { info, items: [{ label: '閉じる', action: close }] });
}

// 招待レースのエントリー → 週末 → 尼崎へ戻る。優勝なら契約の場面。back({ pose, message })：尼崎のモードを作る
export async function openKansaiRace(g, { pos, back, onCancel }) {
  const { openRaceEntry } = await import('./raceweekend.js'); // story.js から読まれるので、ここで読み込む（互いの import を避ける）
  class Return { constructor(game, o = {}) { return back({ pose: o.returnPos || pos, message: o.message }); } }
  openRaceEntry(g, KANSAI_RACE, 0, {
    returnPos: pos, townMode: Return, onCancel, title: 'SAKABE CIRCUIT 招待レース — エントリー', withId: KANSAI_BOSS, free: true,
    extra: { onResult: (r) => { if (r.pos === 1) kansaiState(g.story).won = 1; } },
  });
}
// 優勝のあと（尼崎に戻ったとき）：契約の場面と契約金
export function kansaiContractNotice(g, host, next = null) {
  const st = g.story, K = kansaiState(st);
  if (host.dialog || !K.won || K.step >= 4) return false;
  playScene(g, host, 'K404', [`契約金 ${fmtMoney(KANSAI_FUND)} が参戦資金に入る`, `${KANSAI_SPONSOR}：これからバトル・レースに勝つたびに、参戦資金へ ${fmtMoney(KANSAI_AID.pay)}（${KANSAI_AID.max}回まで）`], () => {
    const n = kansaiContract(st);
    keep(st);
    host.hud.flash('関西遠征 完', 4, `${KANSAI_SPONSOR}と契約　参戦資金 +${fmtMoney(n)}（${fmtMoney(teamState(st).fund)} / ${fmtMoney(FUND_GOAL)}）`);
    next?.();
  });
  return true;
}
