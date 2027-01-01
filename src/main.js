// エントリーポイント
import { Game } from './game.js';
import { TitleMode } from './modes/title.js';
import { PracticeMode } from './modes/practice.js';
import { TownMode } from './modes/town.js';
import { TrackDayMode } from './modes/trackday.js';
import { GarageMode } from './modes/garage.js';
import { ShutoFreeMode } from './modes/shutofree.js';
import { AmaFreeMode } from './modes/amafree.js';
import { YokoFreeMode } from './modes/yokofree.js';
import { NringFreeMode } from './modes/nringfree.js';
import * as CIRC from './physics/circuit.js';
import { lanePose, paPose } from './modes/shutofree.js';
import { TownFreeMode } from './modes/townfree.js';
import { newGameState } from './save.js';
import { BattleMode } from './modes/battle.js';
import { ReplayMode } from './modes/replay.js';
import { RIVAL_BY_ID } from './data/rivals.js';
import { RaceAI, setAiLevel } from './ai.js';
import * as STORY from './modes/story.js';
import { showEnding, LicenseTestMode } from './modes/license.js';
import { RaceWeekendMode } from './modes/raceweekend.js';
import * as MAP from './data/map.js';
import { Box3, Matrix4, Vector3, Raycaster } from 'three';
import { courseClearance } from './physics/track.js';
import { stockEquip } from './physics/spec.js';
import { loadGlbCars } from './render/glbCars.js';
import { buildCarModel } from './render/carModel.js';
import { LAMP_POINTS } from './render/brakeGlow.js';
import { CARS, CAR_IDS } from './data/cars.js';
import { setGuideGame, guideCtxOf } from './ui/guide.js';

const game = new Game(document.getElementById('app'));
// 画面の下の操作ガイドの種類（第6段階 H4。ui/guide.js の GUIDE_ROWS）。街のモード（バトル・入店がある）は既定の 'town'
setGuideGame(game);
for (const [M, ctx] of [[RaceWeekendMode, 'race'], [LicenseTestMode, 'race'], [TrackDayMode, 'free'], [TownFreeMode, 'free'], [AmaFreeMode, 'free'], [YokoFreeMode, 'free'], [ReplayMode, 'none']]) {
  if (!Object.getOwnPropertyDescriptor(M.prototype, 'guideCtx')) Object.defineProperty(M.prototype, 'guideCtx', { value: ctx, configurable: true });
}
// 固まりの記録に出す画面の名前（クラス名は圧縮で消えるので、ここで決める）
const MODE_NAMES = new Map([[RaceWeekendMode, 'レース'], [PracticeMode, '練習'], [TownMode, '街（ストーリー）'], [TownFreeMode, '街（フリー）'], [ShutoFreeMode, '首都高'], [AmaFreeMode, '尼崎'], [YokoFreeMode, '南横浜'], [BattleMode, 'バトル'], [ReplayMode, 'リプレイ'], [TrackDayMode, '走行会'], [NringFreeMode, 'ニュル（ストーリー）']]);
game.modeName = (m) => MODE_NAMES.get(m.constructor);
// ウィンドウから離れたら自動でポーズ（第6段階 H2）：走行画面（HUD がある）で、ポーズ中・ダイアログ・暗転中でなければ、
// 次のフレームで Esc を押したことにする（ポーズの開き方・開けない状態（ゴール後など）はモードごとの Esc の扱いのまま）
function autoPause() {
  const m = game.mode;
  if (!m?.hud || m.paused || guideCtxOf(m) === 'none') return;
  if (game.overlay?.classList.contains('on')) { setTimeout(() => { if (!document.hasFocus()) autoPause(); }, 500); return; } // 暗転中（モードの切り替え中）は、終わってからもう一度
  if (game.ui.querySelector('.screen.dialog:not(.hwy), .screen.settings, .screen.shop, .screen.garage')) return;
  game.input.pressed.add('Escape');
}
window.addEventListener('blur', autoPause);
document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
// 実車の3Dモデル（86-GR・Z-32）を読み込んでから開始（失敗時は簡易モデル）
loadGlbCars().then(() => {
  game.setMode(new TitleMode(game));
  // ?bench=fx：走りの演出の重さの A/B（render/fxbench.js。#23）
  if (location.search.includes('bench=fx')) import('./render/fxbench.js').then((m) => setTimeout(() => m.runFxBench(game), 1500));
});
if (location.search.includes('debug')) { window.__dbg = { game, RaceAI, setAiLevel, buildCarModel, CARS, CAR_IDS, LAMP_POINTS }; window.__dbgMap = MAP; window.__dbgModes = { RaceWeekendMode, PracticeMode, TownMode, TownFreeMode, ShutoFreeMode, AmaFreeMode, YokoFreeMode, BattleMode, ReplayMode, TrackDayMode, GarageMode, NringFreeMode, TitleMode, newGameState, RIVAL_BY_ID, LicenseTestMode }; window.__dbgStory = STORY; window.__dbgTHREE = { Box3, Matrix4, Vector3, Raycaster }; window.__dbgClear = courseClearance; window.__dbgStock = stockEquip; window.__dbgCircuit = CIRC; window.__dbgLanePose = lanePose; window.__dbgPaPose = paPose; window.__dbgEnding = showEnding; }
