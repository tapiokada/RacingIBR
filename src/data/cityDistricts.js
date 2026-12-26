// 実在の街を参考にしたエリア（南横浜・尼崎）の地区：名前は実際の地名（国土地理院の町字・駅の注記から。店・会社・施設の名前は架空）。中心は地区の道の真ん中あたり。
// style は街並みの描き分け（render/cityDetail.js）に使う：waterfront 海沿いの公園通り／china 中華街／shopping 商店街／hill 丘の住宅街／
// port ふ頭・倉庫／residential 住宅街／office 高層ビル街／historic 古い石造りのビル街／station 駅前／factory 町工場
// 点 (x, z) に一番近い中心（r で割った距離）の地区を選ぶ
export const DISTRICTS = {
  yokohama: [
    { id: 'yamashita', name: '山下公園', style: 'waterfront', x: -9600, z: 24960, r: 1 },
    { id: 'pier', name: '山下ふ頭', style: 'port', x: -9000, z: 24880, r: 1.1 },
    { id: 'yamashitacho', name: '山下町', style: 'office', x: -9830, z: 25110, r: 0.7 },
    { id: 'china', name: '中華街', style: 'china', x: -9780, z: 25350, r: 1 },
    { id: 'motomachi', name: '元町', style: 'shopping', x: -9610, z: 25640, r: 0.8 },
    { id: 'ishikawacho', name: '石川町', style: 'residential', x: -10120, z: 25720, r: 0.9 },
    { id: 'yamate', name: '山手', style: 'hill', x: -9450, z: 26000, r: 1.2 },
    { id: 'shinyamashita', name: '新山下', style: 'port', x: -8650, z: 25700, r: 1.2 },
    { id: 'mugita', name: '麦田町', style: 'residential', x: -9620, z: 26500, r: 0.8 },
    { id: 'kitagata', name: '北方町', style: 'residential', x: -8850, z: 26480, r: 0.9 },
    { id: 'kominato', name: '小港', style: 'residential', x: -8250, z: 26380, r: 0.8 },
    { id: 'honmokuPier', name: '本牧ふ頭', style: 'port', x: -7100, z: 26100, r: 1.5 },
    { id: 'nishiki', name: '錦町', style: 'port', x: -7350, z: 28000, r: 1.2 },
    { id: 'honmoku', name: '本牧', style: 'residential', x: -8000, z: 27100, r: 1.3 },
    { id: 'sannotani', name: '三之谷', style: 'residential', x: -8600, z: 27850, r: 1 },
    { id: 'makado', name: '間門', style: 'residential', x: -9300, z: 27920, r: 1 },
    { id: 'chidori', name: '千鳥町', style: 'factory', x: -9750, z: 28250, r: 0.9 },
    { id: 'mm', name: 'みなとみらい', style: 'office', x: -11050, z: 23780, r: 1.3 },
    { id: 'shinko', name: '新港', style: 'waterfront', x: -10350, z: 24170, r: 1 },
    { id: 'sakuragicho', name: '桜木町', style: 'station', x: -11250, z: 24420, r: 0.9 },
    { id: 'noge', name: '野毛', style: 'shopping', x: -11400, z: 24780, r: 0.8 },
    { id: 'kannai', name: '関内', style: 'office', x: -10790, z: 25020, r: 0.9 },
    { id: 'bashamichi', name: '馬車道', style: 'historic', x: -10680, z: 24600, r: 0.9 },
    { id: 'kaigan', name: '海岸通', style: 'historic', x: -10400, z: 24560, r: 0.6 },
    { id: 'nihonodori', name: '日本大通り', style: 'historic', x: -10230, z: 24930, r: 1 },
  ],
  amagasaki: [
    { id: 'station', name: 'JR尼崎駅 北口', style: 'station', x: 200, z: 800, r: 0.9 },
    { id: 'shioe', name: '潮江', style: 'residential', x: 200, z: 420, r: 1.1 },
    { id: 'hama', name: '浜', style: 'residential', x: 740, z: 690, r: 0.8 },
    { id: 'nagasu', name: '長洲', style: 'residential', x: 250, z: 1230, r: 1 },
    { id: 'kinrakuji', name: '金楽寺町', style: 'residential', x: -500, z: 980, r: 0.9 },
    { id: 'jokoji', name: '常光寺', style: 'factory', x: 800, z: 1130, r: 0.8 },
    { id: 'nishikawa', name: '西川', style: 'factory', x: 1050, z: 780, r: 0.9 },
    { id: 'shimosakabe', name: '下坂部', style: 'shopping', x: 330, z: -200, r: 1 },
    { id: 'kamisakabe', name: '上坂部', style: 'residential', x: 50, z: -900, r: 1.1 },
    { id: 'nakoji', name: '若王寺', style: 'residential', x: 600, z: -900, r: 1 },
    { id: 'konakajima', name: '小中島', style: 'residential', x: 1080, z: -700, r: 0.9 },
    { id: 'misono', name: '御園', style: 'residential', x: -80, z: -1400, r: 0.7 },
    { id: 'tsukaguchi', name: '塚口', style: 'station', x: -600, z: -1080, r: 1.1 },
    { id: 'kukuchi', name: '久々知', style: 'factory', x: -350, z: -200, r: 1.1 },
    { id: 'ohama', name: '尾浜町', style: 'residential', x: -930, z: 180, r: 0.8 },
    { id: 'tsugiya', name: '次屋', style: 'factory', x: 950, z: 50, r: 1.1 },
  ],
};
export function districtOf(area, x, z) {
  let best = null, bd = Infinity;
  for (const D of DISTRICTS[area] || []) { const d = Math.hypot(D.x - x, D.z - z) / D.r; if (d < bd) { bd = d; best = D; } }
  return best;
}
// 地区に着いたと言える出発地点・移動先のための、行き来でばたつかない判定：今の地区 cur より 40m 以上近い地区があるときだけ替える
export function districtStay(area, x, z, cur) {
  const D = districtOf(area, x, z); if (!cur || !D || D.id === cur.id) return D;
  const d = (q) => Math.hypot(q.x - x, q.z - z) / q.r; return d(D) < d(cur) - 40 ? D : cur;
}
