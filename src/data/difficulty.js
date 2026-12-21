// 難易度プリセット（A9）：NEW GAME の前に選ぶ。
//   set：設定（アシスト・AI・本編のレース規則・タイヤ）にまとめて入れる値。あとから設定画面で1つずつ変えられる
//   fail：第五部で資格・レースに失敗したとき（week：その週から費用を払ってやり直す / stage：翌年、その段階から / season：翌年、資金を集め直して12月から）
//   tries：第五部の1週で、同じ試験に挑戦できる回数（long は NLS・24時間。Infinity＝何度でも）
export const DIFFS = {
  beginner: {
    name: 'ビギナー', sub: 'アシスト強め・AI 初級・走路外のペナルティなし。第五部で失敗しても、その週から（費用を払って）やり直せる',
    set: { transmission: 'AT', absLevel: 10, tcsLevel: 10, spinAccel: 10, spinNeutral: 10, spinBrake: 10, lineAssist: true, aiLevel: 'easy', raceRules: 'off', tireMgmt: 'easy' },
    fail: 'week', tries: { short: Infinity, long: Infinity },
  },
  standard: {
    name: 'スタンダード', sub: 'AT・ABS・トラコン・スピン防止 5・AI 中級・レース規則は標準。第五部で失敗すると、翌年にその段階から（再エントリー費）',
    set: { transmission: 'AT', absLevel: 10, tcsLevel: 10, spinAccel: 5, spinNeutral: 5, spinBrake: 5, lineAssist: false, aiLevel: 'mid', raceRules: 'std', tireMgmt: 'normal' },
    fail: 'stage', tries: { short: 6, long: 3 },
  },
  real: {
    name: 'リアル', sub: 'MT・トラコンとスピン防止なし・AI 上級・レース規則は厳格・タイヤはリアル。第五部で失敗すると、参戦資金 3000万円を集め直して翌年の12月から',
    set: { transmission: 'MT', absLevel: 10, tcsLevel: 0, spinAccel: 0, spinNeutral: 0, spinBrake: 0, lineAssist: false, aiLevel: 'pro', raceRules: 'strict', tireMgmt: 'hard' },
    fail: 'season', tries: { short: 3, long: 2 },
  },
};
export const DIFF_IDS = Object.keys(DIFFS);
// セーブの難易度（以前のセーブには無い → スタンダード）
export const diffOf = (st) => DIFFS[st?.diff] || DIFFS.standard;
export const diffId = (st) => (DIFFS[st?.diff] ? st.diff : 'standard');
// 設定にプリセットを入れる
export function applyDiff(settings, id) { Object.assign(settings, DIFFS[id].set); }
