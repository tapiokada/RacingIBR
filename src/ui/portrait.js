// 立ち絵だけの表示（お知らせ・ノアのひとことなど、話者が決まっているとき）。face：'a' / 'b'（表情のカットイン）
import { el } from './ui.js';
import { CHARS, portraitSrc } from '../data/portraits.js';
import { zeroDefeated } from '../data/storyparts.js';

export function portraitStage(id, face = null) {
  const C = CHARS[id];
  const full = el('img', { class: 'full', alt: '', src: portraitSrc(id) });
  full.style.objectPosition = `${C.pos} 50%`;
  return el('div', { class: 'eq-stage enter' }, full, face ? el('img', { class: 'face on', alt: '', src: portraitSrc(id, face) }) : '', el('div', { class: 'who' }, C.name));
}

// ダイアログ（.screen）の中に .speaker-line[data-speaker] があれば、その人の立ち絵を左に出す
export function attachSpeaker(dlg) {
  const line = dlg.querySelector('[data-speaker]');
  if (!line) return dlg;
  dlg.classList.add('eq-scene');
  dlg.insertBefore(portraitStage(line.dataset.speaker, line.dataset.face || null), dlg.firstChild);
  return dlg;
}

// 優勝したとき、相棒の不知火ゼロが一緒に喜ぶ（第一部でゼロに勝ってから。ダイアログに入れると attachSpeaker が立ち絵を出す）
// kind：'race'（サーキットレース）・'endu'（耐久）・'nls'（NLS のクラス優勝）・'h24'（ニュル24時間）
const ZERO_CHEERS = {
  race: ['おめでとう。……最後の二周、あたしも息止めてた', '勝ったね。一コーナーの飛び込み、あれで決まってた', '……うん。今日のカケル、あたしより速かった', 'おめでとう。表彰台の真ん中、似合ってたよ'],
  // 国内の耐久レース：ゼロも交代して走る。最後のスティントはカケルで、ゼロはピットで見守っている
  endu: ['あたしのスティント、少しは貯金になった？ ……最後のカケル、ピットから見てて鳥肌が立った。優勝だよ', '交代してから、ずっとピットウォールで見てた。……チェッカー、カケルが受けてくれてよかった', 'あたしが繋いで、カケルが締めた。……おつかれさま。優勝、おめでとう'],
  // ゼロがチェッカーを受けた（最後のスティントがゼロ）
  endu_zero: ['チェッカー、あたしが受けちゃった。……カケルが作ってくれた差、最後まで守ったよ', '最後はあたし。……でも、この優勝はふたりのだから'],
  // NLS・24時間：ゼロは 86 のセカンドドライバー（交代して一緒に走る）
  nls: ['あたしのスティント、ちゃんと繋がったね。……クラス優勝。あたしたちの', '交代のとき、カケルが前に出しておいてくれたから楽だった。おめでとう'],
  nls_zero: ['チェッカーはあたし。カケルが繋いでくれた分、落とさずに持って帰った', 'ゴールまで任せてくれて、ありがとう。……北コースで、クラス優勝'],
  // 24時間は3人で走る（3人目：1台のときはノア、2台のときは辻本アキラ）
  h24: ['交代するたびに、少しずつ前に出てた。……3人で24時間、走りきったね。優勝だよ、カケル'],
  h24_zero: ['最後のスティント、あたしに任せてくれてありがとう。……チェッカー、カケルにも見せたかった。優勝だよ'],
  h24_noa: ['最後はノアが締めてくれた。……3人で繋いだ24時間。優勝だよ、カケル'],
  h24_tsuji: ['最後は辻本さんが締めてくれた。……3人で繋いだ24時間。優勝だよ、カケル'],
};
export function zeroCheer(st, kind = 'race') {
  if (!st || !zeroDefeated(st)) return null;
  const L = ZERO_CHEERS[kind] || ZERO_CHEERS.race;
  return el('div', { class: 'noa-line zero-line', 'data-speaker': 'zero', 'data-face': 'b' }, `ゼロ「${L[Math.floor(Math.random() * L.length)]}」`);
}
export const zeroCheerText = (kind) => ZERO_CHEERS[kind][0];
