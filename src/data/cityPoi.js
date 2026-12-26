// 南横浜・尼崎の店（GS・パーツショップ）と名所。位置は座標だけを持ち、いちばん近い道の左端に置く（src/modes/cityRoute.js の citySpot）。
// 地名・通り・駅は実名、店・会社・施設は架空名
import { AMA_PLACES } from '../render/amagasaki.js';
import { YOKO_PLACES } from '../render/yokohama.js';

// type：gs（給油・セーブ）／shop（パーツショップ・中古車）
export const CITY_POIS = {
  yokohama: [
    { id: 'yk_gs', type: 'gs', name: 'ミナトオイル 新山下SS', short: 'GS 新山下', x: -8189, z: 25952 },
    { id: 'yk_shop', type: 'shop', name: 'ハーバーチューン 新山下', short: 'TUNING 新山下', x: -8180, z: 25818 },
    { id: 'yk_gs2', type: 'gs', name: 'ミナトオイル みなとみらいSS', short: 'GS みなとみらい', x: -10956, z: 23922 },
  ],
  amagasaki: [
    { id: 'am_gs', type: 'gs', name: 'なにわ石油 潮江SS', short: 'GS 潮江', x: 184, z: 764 },
    { id: 'am_shop', type: 'shop', name: 'ガレージ・モンキチ', short: 'TUNING モンキチ', x: 131, z: 779 },
    { id: 'am_gs2', type: 'gs', name: 'なにわ石油 山手幹線SS', short: 'GS 山手幹線', x: 899, z: -355 },
  ],
};

export * from './sights.js';
export const sightPlace = (area, s) => (area === 'yokohama' ? YOKO_PLACES : AMA_PLACES)[s.place];
export const sightAnchor = (area, s) => s.at || sightPlace(area, s);
export const sightName = (area, s) => sightPlace(area, s)?.name || '名所';
