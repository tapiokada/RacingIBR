// レーシング仕様の GR86（第四部クリア＝第五部から）
// ストーリー上はカケルの 86 を、カルマがレースごとにレース仕様へ仕上げている。
// - 正式なレース（街のメニューのサーキットレース・耐久レース）はこの車で出る
// - ガレージでは別枠：セッティングとタイヤのコンパウンドだけ変えられる（パーツはカルマが決める）
// - サーキット走行会は公道仕様（乗っている車）とレース仕様を選べる
import { CARS } from './cars.js';
import { RACE_KIT } from './racekit.js';
export { RACE_KIT };
import { storyPart } from './storyparts.js';
import { teamState, SPONSOR_BY_ID } from './team.js';

export const RACE_CAR_PART = 5;
export const RACE_CAR_ID = '86-GR';
export const RACE_CAR_NAME = 'GR86 レーシング（カルマ仕上げ）';
export const RACE_TIRES = ['tire_race_s', 'tire_race_m', 'tire_race_h'];
export const PARTS = {
  tire: 'tire_race_m', transmission: 'tm_full', lightweight: 'lw_3', wheel: 'wh_forged', tirewidth: 'tw_20', engtune: 'et_1', ...RACE_KIT,
};
// 第五部のレース（レース仕様の 86 で出る）のライバル：同じくレース用の4点とレーシングタイヤ
export const RIVAL_RACE_KIT = { ...RACE_KIT, tire: 'tire_race_m' };
// そのときのライバルの基準ラップの倍率（tools/racekit_k.mjs で測った、レース用の4点＋レーシングタイヤを付けたときのタイムの比）
export const RIVAL_RACE_K = 0.9;
export const RACE_COLOR = 0xf4f4f6; // ベースは白。カラーリング（赤のストライプ・黒のライン）を貼る

export const raceCarOpen = (st) => !!st && storyPart(st) >= RACE_CAR_PART;

// 解放済みなら st.raceCar（なければ作る）。未解放は null
export function raceCar(st) {
  if (!raceCarOpen(st)) return null;
  if (!st.raceCar) st.raceCar = { carId: RACE_CAR_ID, equipped: { ...CARS[RACE_CAR_ID].stock, ...PARTS }, setup: null, color: RACE_COLOR, colorName: 'TEAM OVERTAKE カラー', year: 2022, km: 0, race: true };
  Object.assign(st.raceCar.equipped, RACE_KIT); // 前のセーブ（フルカスタマイズ車高調・フルエアロなど）もレース用に
  return st.raceCar;
}

// カラーリング：契約中のスポンサーのステッカー（なければチームの名前だけ）
export function raceLivery(st) {
  const T = st ? teamState(st) : null;
  const sp = (T?.sponsors || []).map((c) => SPONSOR_BY_ID[c.id]?.name).filter(Boolean);
  return { num: '86', team: 'TEAM OVERTAKE', main: sp[0] || 'TEAM OVERTAKE', sponsors: sp.length ? sp : ['TEAM OVERTAKE', 'KARMA WORKS'] };
}

// 走るときの車の情報（session.addCar に渡す形）
export function raceCarEntry(st) {
  const rc = raceCar(st);
  return rc && { car: rc, livery: raceLivery(st) };
}
