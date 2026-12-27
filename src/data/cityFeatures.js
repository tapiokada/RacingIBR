// 街ごとの機能の入り切り。南横浜で始めた物を、尼崎にも入れるときは amagasaki を true の並びに変えるだけ（1か所）
//   turns  … コースを流す間の「○m先 左／右」（ui/cityGuide.js）
//   arrows … バトルと TIME ATTACK の間だけ、急な角の柵に矢印（render/courseArrows.js）
//   tight  … 抜きにくい狭いコース：追走勝負と、追い抜ける広い所の案内（data/courseWidth.js・modes/battle.js）
//   lines  … 左上の「本編の続き」を1行にして、街の目標の下に置く（modes/common.js の goalHtml）
//   lanes  … 行き先ナビ・道順が、車1台ぶんの路地（幅4m 未満）を強く避ける（ui/cityNav.js）
//   navLimit … 依頼の制限時間を、画面のナビが案内する道のりで決める（最短の道より長いとき。modes/cityStory.js の route）
const ON = { turns: true, arrows: true, tight: true, lines: true, lanes: true, navLimit: true };
export const CITY_FEATURES = { yokohama: ON, amagasaki: {} };
export const cityHas = (area, k) => !!CITY_FEATURES[area]?.[k];
