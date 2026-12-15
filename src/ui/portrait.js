// 立ち絵だけの表示（お知らせ・ノアのひとことなど、話者が決まっているとき）。face：'a' / 'b'（表情のカットイン）
import { el } from './ui.js';
import { CHARS, portraitSrc } from '../data/portraits.js';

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
