// 実在の街を参考にしたエリア（南横浜・尼崎）の地区：名前は実際の地名（店・会社・施設の名前は架空）。
// style は街並みの描き分け（render/cityDetail.js）に使う：waterfront 海沿いの公園通り／china 中華街／shopping 商店街／hill 丘の住宅街／
// port ふ頭・倉庫／residential 住宅街／office 高層ビル街／historic 古い石造りのビル街／station 駅前／factory 町工場
// 点 (x, z) に一番近い中心（r で割った距離）の地区を選ぶ
export const DISTRICTS = {
  yokohama: [
    { id: 'yamashita', name: '山下公園通り', style: 'waterfront', x: -9560, z: 25010, r: 1 },
    { id: 'pier', name: '山下ふ頭', style: 'port', x: -9050, z: 24900, r: 1 },
    { id: 'china', name: '中華街', style: 'china', x: -9700, z: 25330, r: 1 },
    { id: 'motomachi', name: '元町', style: 'shopping', x: -9620, z: 25680, r: 0.8 },
    { id: 'yamate', name: '山手', style: 'hill', x: -9450, z: 26000, r: 1.2 },
    { id: 'shinyamashita', name: '新山下', style: 'port', x: -8500, z: 25700, r: 1.2 },
    { id: 'honmokuPier', name: '本牧ふ頭', style: 'port', x: -7100, z: 26100, r: 1.4 },
    { id: 'honmoku', name: '本牧', style: 'residential', x: -8000, z: 27000, r: 1.4 },
    { id: 'mm', name: 'みなとみらい', style: 'office', x: -11000, z: 23900, r: 1.2 },
    { id: 'shinko', name: '新港', style: 'waterfront', x: -10200, z: 24250, r: 1 },
    { id: 'bashamichi', name: '馬車道', style: 'historic', x: -10640, z: 24600, r: 1 },
    { id: 'nihonodori', name: '日本大通り', style: 'historic', x: -10200, z: 24800, r: 1 },
  ],
  amagasaki: [
    { id: 'station', name: 'JR尼崎駅 北口', style: 'station', x: 151, z: 921, r: 1 },
    { id: 'shioe', name: '潮江', style: 'residential', x: 300, z: 520, r: 1 },
    { id: 'shimosakabe', name: '下坂部', style: 'shopping', x: 200, z: -250, r: 1 },
    { id: 'kamisakabe', name: '上坂部', style: 'residential', x: 150, z: -850, r: 1 },
    { id: 'tsukaguchi', name: '塚口', style: 'station', x: -500, z: -1100, r: 1 },
    { id: 'kukuchi', name: '久々知', style: 'factory', x: -500, z: 0, r: 1.2 },
    { id: 'tsugiya', name: '次屋', style: 'factory', x: 900, z: 100, r: 1.2 },
  ],
};
export function districtOf(area, x, z) {
  let best = null, bd = Infinity;
  for (const D of DISTRICTS[area] || []) { const d = Math.hypot(D.x - x, D.z - z) / D.r; if (d < bd) { bd = d; best = D; } }
  return best;
}
