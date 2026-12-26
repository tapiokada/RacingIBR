// 名所めぐりのデータ（import なし。称号 titles.js からも読む）
// 名所めぐり：名所の近くの道を、ゆっくり（SIGHT_KMH 以下）通ると記録。place は YOKO_PLACES・AMA_PLACES の鍵（名前と位置はそちらに合わせる）。at：近い道が街の道とつながっていないとき、代わりに使う位置
export const SIGHT_R = 38, SIGHT_KMH = 60;
export const SIGHT_PRIZE = { yokohama: 450000, amagasaki: 400000 };
export const SIGHT_COLOR = '#ff8ad8';
export const SIGHTS = {
  yokohama: [
    { id: 'y_ship', place: 'ship', hint: '海沿いの並木道。白い船が、ずっと岸につながれている', text: '白鴎丸は、もう海へは出ない。それでも毎晩、灯りはつく。' },
    { id: 'y_tower', place: 'tower', hint: '港のそばで、いちばん古い塔', text: '展望台の灯りが港を見下ろしている。船乗りの目印だった塔だ。' },
    { id: 'y_china', place: 'china', hint: '赤い門と、湯気の匂い', text: '門の下をくぐると、点心の湯気がフロントガラスを曇らせた。' },
    { id: 'y_motomachi', place: 'motomachi', hint: '川のそばの、アーチのある商店街', text: '石畳の商店街。ショーウインドウに、自分の車が映っている。' },
    { id: 'y_hill', place: 'hill', hint: '坂を上った先。港が全部見える', text: '丘の上の公園。昼なら海まで見える。夜は、灯りが海になる。' },
    { id: 'y_lagoon', place: 'lagoon', hint: 'ふ頭でいちばん高い、看板の光る倉庫の足元', text: 'ラグーンタワーの下。荷を待つトラックの道に、看板の光だけが落ちている。' },
    { id: 'y_juniten', place: 'juniten', hint: '本牧の、昔は海だった崖のそば', text: '崖の下は、昔は波打ち際だったという。今はその先まで道が続く。' },
    { id: 'y_wheel', place: 'wheel', hint: '夜空に大きな輪がまわる', text: '星見の大観覧車。一周およそ十五分。車なら、その間に何周できるだろう。' },
    { id: 'y_brick', place: 'brick', hint: '港に残る、赤いレンガの倉庫', text: '赤レンガの壁に、エンジンの音がやわらかく返ってくる。' },
    { id: 'y_kisha', place: 'kisha', hint: '昔、汽車が渡った運河の上', text: '線路の跡が、いまは道になっている。汽笛の代わりに、マフラーの音。' },
  ],
  amagasaki: [
    { id: 'a_station', place: 'station', at: { x: 237, z: 840 }, hint: '北口のロータリーのそば', text: '終電の案内が流れている。駅前の灯りは、まだ消えない。' },
    { id: 'a_shioe', place: 'shioePark', hint: '潮江のまんなかの、小さな公園', text: 'ブランコが風で揺れている。昼は子どもの声で、いっぱいの公園だ。' },
    { id: 'a_aming', place: 'aming', hint: '駅の北の、アーケードのある再開発の街', text: 'シャッターの下りた商店街。奥の喫茶店だけ、まだ灯りがついている。' },
    { id: 'a_shimosakabe', place: 'shimosakabe', hint: '下町の、細長い商店街', text: '「コロッケ一個から」の貼り紙。明日の朝また来よう、と思わせる。' },
    { id: 'a_shalom', place: 'shalom', hint: '夜でもボールを打つ音がする', text: 'カキン、と乾いた音。ネットの向こうで、誰かがまだ振っている。' },
    { id: 'a_chikamatsu', place: 'chikamatsu', hint: '芝居の作者の名前がついた公園', text: '近松門左衛門ゆかりの地。人の情けを書いた人が、このあたりにいた。' },
    { id: 'a_piccolo', place: 'piccolo', hint: '塚口の北。芝居小屋の灯り', text: '「本日千穐楽」の看板。拍手の余韻が、まだ通りに残っている。' },
    { id: 'a_stella', place: 'stella', hint: '山手幹線の東。大きな買い物の街', text: '閉店したあとの駐車場は、滑走路みたいに広い。' },
  ],
};
export const SIGHT_N = Object.values(SIGHTS).reduce((a, x) => a + x.length, 0);
