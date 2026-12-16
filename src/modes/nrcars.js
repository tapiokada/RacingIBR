// 第五部：ドイツ（北コースのフリー走行）で乗る車
//   2回目のドイツ行き：ルーカス（ハルトマン家）から借りる E30 の24時間レース仕様（1回目の下見で意気投合した縁）
//   3回目のドイツ行き：日本から送った TEAM OVERTAKE の 86（レース仕様）と、ノアのエボ
//   どの週も自分の車（ガレージで選んでいる車）にも乗れる。選んだ車は S.nrPick、借り物・エボの燃料やセッティングは S.nrCars に残す
import { CARS } from '../data/cars.js';
import { RACE_KIT } from '../data/racekit.js';
import { raceCar, raceLivery } from '../data/racecar.js';
import { RIVAL_BY_ID } from '../data/rivals.js';
import { activeCar } from '../save.js';
import { seasonOn, whereNow, tripNo, noaJoined, EVO_WEEKS } from '../data/schedule.js';

export const BMW_NAME = 'E30 24h（ハルトマン家）';
const BMW_LIVERY = { num: '24', team: 'EIFEL CLASSIC', main: 'HARTMANN', sponsors: ['EIFEL CLASSIC', 'HARTMANN'] };

// 今の週にドイツで選べる車（id の配列）
export function nrChoices(st) {
  if (!seasonOn(st) || whereNow(st) !== 'de') return ['own'];
  const S = st.sched, n = tripNo(S.week);
  if (n === 2) return ['bmw', 'own'];
  if (n === 3) return [...(raceCar(st) ? ['86'] : []), ...(noaJoined(S) ? ['evo'] : []), 'own'];
  return ['own'];
}
const NAME = { bmw: BMW_NAME, '86': 'TEAM OVERTAKE 86（レース仕様）', evo: 'ノアのエボ', own: '自分の車' };
export const nrCarName = (id) => NAME[id];

// 車の記録（ガレージの車と同じ形：carId・equipped・setup・color・fuel）。name・livery は表示用
export function nrCarRec(st, id) {
  const S = st.sched;
  if (id === 'own' || !S) return { rec: activeCar(st), name: null, livery: null };
  if (id === '86') { const rc = raceCar(st); return rc ? { rec: rc, name: NAME['86'], livery: raceLivery(st) } : nrCarRec(st, 'own'); }
  const C = (S.nrCars ||= {});
  if (id === 'bmw') {
    C.bmw ||= { carId: 'E30-325', equipped: { ...CARS['E30-325'].stock, engine: 'eng_s14_24h', ...RACE_KIT, tire: 'tire_race_m', transmission: 'tm_close' }, setup: null, color: 0xeaeaea, colorName: 'アルピンホワイト（ハルトマン家）', km: 0, rental: true };
    return { rec: C.bmw, name: BMW_NAME, livery: BMW_LIVERY };
  }
  if (id === 'evo') {
    const N = RIVAL_BY_ID.noa, done = S.evo.build >= EVO_WEEKS;
    C.evo ||= { carId: N.car, equipped: { ...N.parts }, setup: null, color: N.color, colorName: 'パステルピンク', km: 0 };
    C.evo.equipped = done ? { ...N.parts, ...RACE_KIT, tire: 'tire_race_m' } : { ...N.parts }; // SP3T 仕様が完成していればレース仕様
    return { rec: C.evo, name: done ? 'ノアのエボ（SP3T）' : 'ノアのエボ', livery: null };
  }
  return nrCarRec(st, 'own');
}

// 今乗る車（選んでいなければ：2回目は借りた E30、3回目は 86）
export function nrPick(st) {
  const ch = nrChoices(st), S = st.sched;
  const id = S && ch.includes(S.nrPick) ? S.nrPick : ch[0];
  return { id, ...nrCarRec(st, id) };
}
