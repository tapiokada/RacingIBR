// 第四部の寄り道「関西遠征」：国内Aのあと、資金集めの途中で関西のスポンサーに招かれる → 尼崎の走り屋に3勝 → SAKABE の招待レースでコテツより前でゴール → 契約金・限定パーツと、以降の小さな援助。
// 本編の関門（参戦資金 3000万円・EQ034 まで）には入れない。やらなくても先へ進め、先の部に進んだあとでも遊べる。
// 進み：st.kansai = { step, aidN, aid, best }
//   won：招待レースでコテツに先着した（ゴールしたときに記録）・lap：初めての受付で測った自分の車のラップ（data/kansaiRace.js）
//   0 まだ招待を受けていない → 1 招待を受けた（尼崎へ） → 2 尼崎に着いた（3勝する） → 3 招待レースに出られる → 4 契約済み
import { AMAGASAKI_RIVALS } from './rivals.js';
import { teamState } from './team.js';
import { kansaiOpen } from './storyparts.js';

export const KANSAI_NEED = 3; // 招待レースまでに倒す地元の走り屋の数
export const KANSAI_RACE = 'ama_sakabe_f';
export const KANSAI_BOSS = 'am_kotetsu'; // 招待レースに必ず出てくる相手
export const KANSAI_SPONSOR = '蛸島ベアリング';
export const KANSAI_PART = 'wh_takoshima'; // 契約のときにもらう限定パーツ
export const KANSAI_FUND = 1500000; // 契約金（参戦資金）
export const KANSAI_AID = { pay: 30000, max: 30 }; // 契約のあと、バトル・レースに勝つたびに参戦資金へ（回数の上限つき。合わせて 90万円まで）

export function kansaiState(st) { const K = (st.kansai ||= { step: 0 }); if (!Number.isFinite(K.step)) K.step = 0; return K; }
export const kansaiWins = (st) => AMAGASAKI_RIVALS.filter((r) => (st.defeated?.[r.id] || 0) > 0).length;
// 今の寄り道の目標（1行）。関西遠征が始まっていない・終わったら null
export function kansaiGoal(st, area = null) {
  if (!kansaiOpen(st)) return null;
  const K = kansaiState(st);
  if (K.step >= 4 || K.step < 1) return null;
  if (K.step === 1) return area === 'amagasaki' ? '尼崎を走る' : '尼崎へ（エリア切り替えで移動）';
  if (K.step === 2) return `尼崎の走り屋に勝つ（${Math.min(KANSAI_NEED, kansaiWins(st))}/${KANSAI_NEED}）`;
  if (K.won) return area === 'amagasaki' ? '蛸島ベアリングと契約する' : '尼崎に戻って、蛸島ベアリングと契約する';
  return area === 'amagasaki' ? 'SAKABE の招待レースで、コテツより前でゴールする' : '尼崎で SAKABE の招待レースに出る';
}
// 今出すべき場面（id）。area：いまいるエリア
export function kansaiScene(st, area) {
  if (!kansaiOpen(st)) return null;
  const K = kansaiState(st);
  if (K.step === 0) return 'K401';
  if (area !== 'amagasaki') return null;
  if (K.step === 1) return 'K402';
  if (K.step === 2 && kansaiWins(st) >= KANSAI_NEED) return 'K403';
  if (K.step === 3 && K.won) return 'K404';
  return null;
}
export const KANSAI_STEP = { K401: 1, K402: 2, K403: 3, K404: 4 }; // 場面を読み終えたときの進み
// 契約：契約金と限定パーツ（1回だけ）
export function kansaiContract(st) {
  const K = kansaiState(st);
  if (K.step >= 4) return 0;
  K.step = 4; K.at = new Date().toISOString();
  teamState(st).fund += KANSAI_FUND;
  (st.owned ||= {})[KANSAI_PART] = (st.owned[KANSAI_PART] || 0) + 1;
  return KANSAI_FUND;
}
// 契約のあとの援助：勝ったバトル・レースごと。戻り値：入れた額
export function kansaiAid(st, ev) {
  const K = st.kansai;
  if (!K || K.step < 4 || !ev.win || (K.aidN || 0) >= KANSAI_AID.max) return 0;
  K.aidN = (K.aidN || 0) + 1; K.aid = (K.aid || 0) + KANSAI_AID.pay;
  teamState(st).fund += KANSAI_AID.pay;
  return KANSAI_AID.pay;
}

// ---------------- 会話の場面（story.js の seasonScene で出す） ----------------
export const KANSAI_SCENES = {
  K401: {
    id: 'K401', title: '西からの電話', place: 'TEAM OVERTAKE ガレージ', type: '会話',
    objective: '関西のベアリング屋の社長から、尼崎に招かれた。寄り道なので、いつ行ってもいい。',
    paras: [
      'ガレージの固定電話が鳴ったのは、カルマが三枚目の見積書を机に並べたときだった。',
      '知らない市外局番。',
      '「はい、TEAM OVERTAKE です」',
      '「あんたらか、軽い車でドイツ行こういうアホは！」',
      '受話器を耳から離しても、まだ聞こえる声だった。',
      '「……どちらさまでしょうか」',
      '「尼崎の蛸島ベアリングや。社長の蛸島ハルエ。軸受けを四十年つくっとる。あんたらの資金集めのページ、うちの若いのが見せてくれてな」',
      'オレは背筋を伸ばした。スポンサーの話だ。',
      '「ありがとうございます。それで、ご支援の——」',
      '「せやけど、うちは走りを見んと金は出さん。いっぺん尼崎に来て、地元の子らと走ってみ。話はそれからや」',
      '電話は一方的に切れた。',
      '――',
      '「行くんだろ」',
      'カナタが、工具箱を閉めながら言った。',
      '「遠いわよ。五百キロはあるわ」',
      'ノアはそう言いながら、もう地図を開いている。',
      '「交通費は、私がなんとか計上します。……なんとか」',
      'カルマの声が小さくなった。',
      '最後に、ゼロがオレのほうを見た。',
      '「たこ焼き」',
      '「……それ、行く理由か？」',
      '「十分でしょ」',
    ],
  },
  K402: {
    id: 'K402', title: '尼崎の流儀', place: '尼崎　潮江', type: '会話',
    objective: '尼崎の走り屋に3人勝つ。後ろからパッシングすると、その場でスタンディングスタートのバトルになる。',
    paras: [
      '高速を降りると、街の匂いが変わった。鉄と、ソースと、少しだけ川の匂い。',
      '駅前の工場の前で、作業着の小柄な女の人が仁王立ちしていた。',
      '「遅い！」',
      '「す、すみません。渋滞で……」',
      '「冗談や。よう来たな。社長の蛸島や」',
      '社長はオレの手を取って、手のひらをじっと見た。',
      '「ふん。ハンドルのタコやな。口だけの手やない」',
      'それから、通りの向こうを顎で指した。',
      '「うちの軸受けはな、回ってるときは誰にも気づかれへん。止まったとき、初めて「ああ、あったんか」言われる。そういう仕事や」',
      '「走るんも同じや。偉そうなこと言わんでええ。ここの子ら三人に勝ってみ。それで、うちにもわかる」',
      '「三人ですね」',
      '「……簡単に言うわね、あんた」',
      'ノアがため息をついた。',
      '「この街、道が細いわよ。首都高みたいに走ったら、すぐ壁。工場の塀は、避けてくれないんだから」',
      '「それに、みんな地元の道だ。ブレーキの場所を体で知ってる」',
      'カナタが路面を靴の先でなぞる。',
      '「……見て、覚えろ」',
    ],
  },
  K403: {
    id: 'K403', title: '三人抜き', place: '尼崎　蛸島ベアリング', type: '会話',
    objective: 'SAKABE CIRCUIT の招待レースで、コテツより前でゴールする。8台・決勝2周。相手は全員、尼崎の走り屋。',
    paras: [
      '工場の応接間には、額に入ったベアリングが飾ってあった。賞状の代わりらしい。',
      '「三人抜き。……聞いとるで。商店街でも、もう噂や」',
      '蛸島社長は湯呑みを置いて、一枚のチラシを滑らせた。',
      '「SAKABE CIRCUIT 招待レース……？」',
      '「町内の道をぐるっと閉めて走る、年にいっぺんのお祭りや。うちが冠スポンサー。招待枠が、ひとつ空いとる」',
      '「参加費は、いくらでしょうか」',
      'カルマが電卓を構えた。',
      '「招待や言うてるやろ。タダや」',
      'カルマの電卓が、静かに下ろされた。',
      '「速い車は、招待車に合わせて吸気とタイヤを絞る。町内の決まりや。車の差では、逃げられへんで」',
      '「……腕の勝負ってことね」',
      'ノアが、少しだけ笑った。',
      '「ただし、コテツも出る。尼崎で十年、誰にも前を走らせてへん男や。あの子の前でゴールしたら、契約書に判を押したる」',
      '「一周六キロ、二周。長いわ」',
      'ノアがコース図を指でたどる。',
      '「タイヤ、最後まで残して。……カケル、すぐ使い切るから」',
      'ゼロの言葉に、オレは頷いた。',
      '「わかってる。今度は、最後に使う」',
    ],
  },
  K404: {
    id: 'K404', title: '回り続けるもの', place: 'SAKABE CIRCUIT　表彰台', type: '会話',
    objective: '蛸島ベアリングがスポンサーになった。これから勝つたびに、参戦資金に少しずつ援助が入る。',
    paras: [
      '表彰台は、ビールケースを積んだだけのものだった。',
      'それでも、上に立つと街がよく見えた。',
      '「負けた、負けた！ ワシの前を走ったやつは、十年ぶりや」',
      'コテツが、オレの背中を平手で叩いた。息が止まるかと思った。',
      '「次はドイツやて？ 向こうのやつらに、尼崎で鍛えた言うとけ」',
      '蛸島社長は、契約書を二つ折りのまま差し出した。もう判が押してある。',
      '「先に押してたんですか？」',
      '「アホ。三人抜いた日に押したわ」',
      '「車には、うちのハブを組んだホイールを四本持っていき。よそには売っとらんやつや」',
      '社長は笑って、小さな箱をオレの手に乗せた。中には、銀色のベアリングがひとつ。',
      '「こっちは、うちでいちばん精度のええやつや。付けんでええ。……止まりそうになったら、指で回してみ」',
      '「……ありがとうございます」',
      '――',
      '帰り道の助手席で、ゼロがそれを指先で回していた。',
      '音は、しなかった。',
      '「止まらないね、これ」',
      '「ああ。オレたちも、だろ」',
      '「……今の、ちょっと寒い」',
    ],
  },
};
for (const S of Object.values(KANSAI_SCENES)) S.tag = '寄り道　関西遠征'; // 見出しの札（本編の番号の代わり）
