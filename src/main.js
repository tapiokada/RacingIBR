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

const game = new Game(document.getElementById('app'));
// 実車の3Dモデル（86-GR・Z-32）を読み込んでから開始（失敗時は簡易モデル）
loadGlbCars().then(() => {
  game.setMode(new TitleMode(game));
  // ?bench=fx：走りの演出の重さの A/B（render/fxbench.js。#23）
  if (location.search.includes('bench=fx')) import('./render/fxbench.js').then((m) => setTimeout(() => m.runFxBench(game), 1500));
});
if (location.search.includes('debug')) { window.__dbg = { game, RaceAI, setAiLevel, buildCarModel, CARS, CAR_IDS, LAMP_POINTS }; window.__dbgMap = MAP; window.__dbgModes = { RaceWeekendMode, PracticeMode, TownMode, TownFreeMode, ShutoFreeMode, AmaFreeMode, YokoFreeMode, BattleMode, ReplayMode, TrackDayMode, GarageMode, NringFreeMode, TitleMode, newGameState, RIVAL_BY_ID, LicenseTestMode }; window.__dbgStory = STORY; window.__dbgTHREE = { Box3, Matrix4, Vector3, Raycaster }; window.__dbgClear = courseClearance; window.__dbgStock = stockEquip; window.__dbgCircuit = CIRC; window.__dbgLanePose = lanePose; window.__dbgPaPose = paPose; window.__dbgEnding = showEnding; }
