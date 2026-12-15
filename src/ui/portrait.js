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
  endu: ['長かったね。おつかれさま。……優勝、おめでとう', 'タイヤ、最後までもたせたね。あれはカケルにしかできない'],
  nls: ['北コースで、クラス優勝。……ちゃんと見てたよ', 'おめでとう。ドイツの人たち、カケルの名前を覚えたね'],
  h24: ['24時間、ずっとピットで見てた。……おかえり、カケル。優勝だよ'],
};
export function zeroCheer(st, kind = 'race') {
  if (!st || !zeroDefeated(st)) return null;
  const L = ZERO_CHEERS[kind] || ZERO_CHEERS.race;
  return el('div', { class: 'noa-line zero-line', 'data-speaker': 'zero', 'data-face': 'b' }, `ゼロ「${L[Math.floor(Math.random() * L.length)]}」`);
}
export const zeroCheerText = (kind) => ZERO_CHEERS[kind][0];
