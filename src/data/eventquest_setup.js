// TEAM OVERTAKE 本編（EQ001〜EQ034）のゲーム側の設定
// 本文・タイトル・目的表示は src/data/eventquests.js（原稿から自動生成）。ここは「どこで始まるか」「何を走るか」「報酬」だけ。
//   at：開始マーカーの場所（EQ_SPOTS）。anywhere の場所（ガレージ・企業・サーキット）はポーズメニューの「本編」からも始められる
//   drive：走行回の内容（無いものは会話・読み物の回）。preUntil：この一文までを走行前に読む（以降は走行後）
//   reward：走行回の少額報酬（会話回は無し）。スポンサーの支援金は参戦資金へ（src/data/team.js。EQ020 で最初の契約）
//   milestone：チームの記録に残る到達点

// 開始マーカーを置く場所（街のエリア・道路ノード）。名前は架空
export const EQ_SPOTS = {
  livehouse: { area: 'west', node: 'Q2', toward: 'Q1', name: '西池袋のライブハウス 裏口', anywhere: false },
  garage: { area: 'west', node: 'Y2', toward: 'Y3', name: 'ガレージ（山手通り沿い）', anywhere: true },
  street: { area: 'west', node: 'G1', toward: 'G2', name: '池袋 劇場通り', anywhere: false },
  office: { area: 'east', node: 'MJ_1', toward: 'GR0', name: '東池袋のオフィスビル（企業の会議室）', anywhere: true },
  haruna: { area: 'haruna', node: 'HR60', toward: 'HR61', name: '榛名山 中腹の駐車帯', anywhere: false },
  circuit: { area: 'west', node: 'Y2', toward: 'Y3', name: 'ガレージ（サーキットへ出発）', anywhere: true },
};

export const EQ_SETUP = {
  EQ001: { at: 'livehouse' },
  EQ002: { at: 'circuit', drive: { kind: 'laps', layout: 'tsukuba_2000', laps: 3, label: '練習走行（3周）' }, reward: 50000 },
  EQ003: { at: 'circuit' },
  EQ004: { at: 'garage' },
  EQ005: { at: 'garage' },
  EQ006: { at: 'circuit' },
  EQ007: { at: 'garage' },
  EQ008: { at: 'garage' },
  EQ009: { at: 'garage', milestone: '天城カルマに整備を正式に依頼した' },
  EQ010: { at: 'garage' },
  EQ011: { at: 'garage' },
  EQ012: { at: 'haruna' },
  // 原作どおりカナタが先着する専用バトル。最後まで走れば（負けても）成功。リタイアは再挑戦
  EQ013: { at: 'haruna', drive: { kind: 'battle', mode: 'lead', rival: 'kanata', layout: 'haruna_s2_d', label: 'カナタとの専用バトル' }, reward: 100000 },
  EQ014: { at: 'haruna', milestone: '天城カナタがチームに参加した' },
  EQ015: { at: 'garage' },
  EQ016: { at: 'garage' },
  // GR86（86-GR）でノアの基準タイムを上回る
  EQ017: { at: 'circuit', drive: { kind: 'ta', layout: 'tsukuba_2000', laps: 3, car: '86-GR', target: 81.5, targetName: 'ノアの基準タイム', label: '比較テスト（GR86・3周）' }, reward: 100000, milestone: '当面の主力車両を GR86 に決めた' },
  EQ018: { at: 'garage', milestone: 'TEAM OVERTAKE を結成した' },
  EQ019: { at: 'office' },
  EQ020: { at: 'office', milestone: '最初のスポンサー（サンライズ測器）を獲得した' },
  EQ021: { at: 'circuit', drive: { kind: 'laps', layout: 'sodegaura_gp', laps: 3, label: 'テスト走行（3周でピットへ戻る）' }, preUntil: '確認者欄に、二人の名前が並んだ。', reward: 80000 },
  EQ022: { at: 'garage' },
  EQ023: { at: 'circuit' },
  // 初参戦の専用レース（8台・完走が条件。順位は問わない）
  EQ024: { at: 'circuit', drive: { kind: 'race', layout: 'sodegaura_gp', laps: 3, label: '初参戦レース（8台・3周）' }, reward: 150000, milestone: 'チームとして初参戦し、完走した' },
  EQ025: { at: 'office' },
  // 第三部：ノアも出走するレースで、ノアより前でゴールする（負け・リタイアは再挑戦）。国内A取得後
  EQ026: { at: 'circuit', drive: { kind: 'race', layout: 'tsukuba_2000', laps: 3, with: 'noa', beat: 'noa', label: 'ノアと走るレース（8台・3周）' }, reward: 200000 },
  // 第三部の追加の話（src/data/story_extra.js）
  S301: { at: 'circuit' },
  // 首都高ツーリング：ノアの先導で C1 外回りを 7km。離されない・ぶつけない
  S302: { at: 'garage', drive: { kind: 'battle', mode: 'tour', rival: 'noa', layout: 'c1_outer', dist: 7000, penMax: 3, gap: 25, label: '首都高ツーリング（ノアの先導・7km）' }, preUntil: '勝ったのはこっちだ、とは言わなかった。', reward: 100000 },
  S303: { at: 'garage', milestone: '白鷺ノアがチームに参加した' },
  // 最終周チャレンジ：相手の後ろからスタートし、最終ラップで逆転して優勝する
  EQ027: { at: 'circuit', drive: { kind: 'battle', mode: 'final', rival: 'eq_final', layout: 'tsukuba_2000', laps: 1, gap: 28, label: '決勝 最終ラップ（後方から逆転）' }, preUntil: '白いGR86は、まだ後ろだった。', reward: 300000, milestone: 'チームの公式戦初優勝' },
  EQ028: { at: 'garage', milestone: '五人で記念撮影をした' },
  EQ029: { at: 'garage' },
  EQ030: { at: 'circuit', drive: { kind: 'laps', layout: 'tsukuba_2000', laps: 4, consistency: true, label: '専用テスト（4周・ペースを揃える）' }, reward: 100000 },
  EQ031: { at: 'office' },
  EQ032: { at: 'street' },
  EQ033: { at: 'garage' },
  EQ034: { at: 'office', milestone: '再面談で決意を伝えた（第一部 了）' },
};
