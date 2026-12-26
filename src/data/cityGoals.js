// 南横浜・尼崎の「締めの目標」：横浜最速の2人・尼崎の8人・街の依頼の全達成。1つにつき1回、褒美（賞金・限定パーツ・称号）。DOM なし。
//   画面は modes/cityStory.js（CityLife.goalNotice）。受け取った印は st.cityGoals[id]
import { ALL_RIVALS } from './rivals.js';
import { QUESTS } from './quests.js';

const beat = (st, ids) => ids.filter((id) => (st.defeated?.[id] || 0) > 0).length;
const inArea = (a) => ALL_RIVALS.filter((r) => r.area === a).map((r) => r.id);
const questIds = (a) => QUESTS.filter((q) => q.area === a).map((q) => q.id);
const didQ = (st, a) => questIds(a).filter((id) => st.quests?.done?.[id] > 0).length;

export const YOKO_BOSSES = ['yk_fujisawa', 'yk_akasaki'];
export const CITY_GOALS = [
  { id: 'yk_top', area: 'yokohama', scene: 'C401', done: (st) => beat(st, YOKO_BOSSES) === 2, money: 1500000, part: 'brk_bayside' },
  { id: 'am_top', area: 'amagasaki', scene: 'C402', done: (st) => beat(st, inArea('amagasaki')) === inArea('amagasaki').length, money: 1000000 },
  { id: 'yk_quest', area: 'yokohama', title: '南横浜の依頼を全部かなえた！', text: '港の人たちから、連名の礼状と謝礼が届いた。', done: (st) => didQ(st, 'yokohama') === questIds('yokohama').length, money: 600000 },
  { id: 'am_quest', area: 'amagasaki', title: '尼崎の依頼を全部かなえた！', text: '商店街のみんなから、寄せ書きと謝礼が届いた。', done: (st) => didQ(st, 'amagasaki') === questIds('amagasaki').length, money: 600000 },
];
// まだ受け取っていない、達成した目標
export const nextCityGoal = (st, area) => CITY_GOALS.find((G) => G.area === area && !st.cityGoals?.[G.id] && G.done(st)) || null;
// 受け取る（1回だけ）。戻り値：受け取ったか
export function takeCityGoal(st, G) {
  if (st.cityGoals?.[G.id]) return false;
  (st.cityGoals ||= {})[G.id] = 1;
  st.money += G.money;
  if (G.part) (st.owned ||= {})[G.part] = (st.owned[G.part] || 0) + 1;
  return true;
}
// 進み具合：{ rival: [倒した, 全部], quest: [...] }
export const cityProgress = (st, area) => ({ rival: [beat(st, inArea(area)), inArea(area).length], quest: [didQ(st, area), questIds(area).length] });

export const CITY_SCENES = {
  C401: {
    id: 'C401', title: '横浜最速', place: '山下ふ頭', type: '会話', tag: '南横浜',
    objective: '横浜最速の二人に勝った。看板は、オレたちが預かる。',
    paras: [
      'ふ頭の端に、赤と黒の鉄仮面と、グレイのZが並んでいた。どちらもエンジンは切ってある。',
      '「二人そろって、負けた」',
      '藤沢一輝が、キャップを脱いで頭をかいた。',
      '「長いこと守った看板だ。最後に持っていくのが、池袋の車とはな」',
      '「……速かったです。二人とも」',
      '「敬語はやめろ。横浜最速にそんな顔をされると、負けた気がしねえ」',
      '赤崎翔は笑わなかった。海を見たまま、Zのトランクを開けた。',
      '出てきたのは、新聞紙にくるまれたブレーキの一式だった。',
      '「俺のZに組むはずだったやつだ。……持っていけ」',
      '「いいんですか、こんなの」',
      '「止まれるやつだけが、いちばん奥まで踏める。この街のコーナーで覚えたことだ」',
      '――',
      '帰り道、ゼロは窓の外の、ベイブリッジの灯りを数えていた。',
      '「横浜最速」',
      '「……やめろって」',
      '「じゃあ、次は？」',
      '「もっと遠く」',
      '「うん」',
    ],
  },
  C402: {
    id: 'C402', title: '八人抜き', place: '尼崎　潮江の商店街', type: '会話', tag: '尼崎',
    objective: '尼崎の走り屋を、全員倒した。アマの看板は、オレたちが預かる。',
    paras: [
      'たこ焼き屋の前に、走り屋が八人、勝手に椅子を並べて座っていた。',
      '「まいど！ 今日はお代いらんで。負けた分や」',
      '八田ハチロウが、舟を両手に持って走ってくる。',
      '「八人抜きて。計算、合わへんのですけど」',
      'ケイはまだ、ストップウォッチを見ていた。',
      '「飴ちゃんもあるよ。ほら、手ぇ出しなさい」',
      '「いや、たこ焼きに飴ちゃんて！ 口ん中どうなんねん！」',
      '大物コテツは、いちばん端で腕を組んでいた。',
      '「東京もんには、狭い街やろ」',
      '「狭いです。……でも、楽しかった」',
      '「ほな、また来い。看板は預けとくだけや。ワシが取りに行くまで、落とすなよ」',
      '――',
      'ゼロは、六個目のたこ焼きを口に入れたところだった。',
      '「……あつい」',
      '「だから言ったろ」',
      '「でも、来る理由になる」',
    ],
  },
};
