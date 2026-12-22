// PRACTICE・ARCADE のフルチューン：全車種から選び、パーツショップと同じ画面で全パーツ（戦利品だけのパーツも含む）から無料で装着
// → セッティング画面 → 走行。組んだパーツとセッティングは車種ごとに保存（次回はその組み合わせから）
import { CARS, CAR_COLORS } from '../data/cars.js';
import { openShop } from './shop.js';
import { openSetup } from './setup.js';
import { loadPracticeSetup, savePracticeSetup } from '../save.js';
import { SPECIAL_SETS } from '../data/dealer.js';

const KEY = 'ibr.fullTune.v1';
const loadAll = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
// 初めて組むときの初期状態：中古車店のスペシャルカー「フルチューン」と同じ組み合わせ（ボアアップ・ストレートマフラー・ツインターボ・★5足回りなど）
export function fullTunePreset(carId) {
  const set = SPECIAL_SETS.find((s) => s.name === 'フルチューン');
  const eq = { ...CARS[carId].stock, ...set.cats };
  if (set.turbo) { eq.turbo = set.turbo; eq.intercooler ||= 'ic_large'; }
  return eq;
}
export function loadFullTune(carId) {
  const saved = loadAll()[carId];
  return { equipped: saved?.equipped ? { ...CARS[carId].stock, ...saved.equipped } : fullTunePreset(carId), color: saved?.color ?? CAR_COLORS[carId] };
}
export function saveFullTune(carId, equipped, color) {
  try { const all = loadAll(); all[carId] = { equipped, color }; localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* */ }
}
export const fullTuneSetupKey = (carId) => `full_${carId}`;

// パーツ → セッティング → onDone({ carId, equipped, color, setup, setupKey })。パーツ画面で Esc でも次へ進む（戻るときは onCancel）
export function openFullTune(game, carId, onDone, color = null) {
  const t = loadFullTune(carId);
  if (color != null) t.color = color; // 車種選択で色を選び直した（B14。C キー）：その色で組んで保存
  const car = { carId, equipped: t.equipped, color: t.color, setup: loadPracticeSetup(fullTuneSetupKey(carId)) };
  const state = { garage: [car], active: 0, owned: {}, money: 0 };
  openShop(game, state, null, () => {
    saveFullTune(carId, car.equipped, car.color);
    game.input.pressed.clear();
    openSetup(game, {
      carId, equipped: car.equipped, setup: car.setup,
      onChange: (S) => { car.setup = S; savePracticeSetup(fullTuneSetupKey(carId), S); },
      onClose: () => { game.input.pressed.clear(); onDone({ carId, equipped: car.equipped, color: car.color, setup: car.setup, setupKey: fullTuneSetupKey(carId) }); },
    });
  }, { free: true, title: `フルチューン — ${CARS[carId].name}` });
}
