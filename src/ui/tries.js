import { el } from './ui.js';
import { triesInfo } from '../data/schedule.js';

// この週の挑戦回数（第五部のシーズン中。限りが無ければ空）
export const triesText = (st, t) => { const I = triesInfo(st, t); return I ? `今週の挑戦 ${I.used}/${I.max}回` : ''; };
export function triesBox(st, t) {
  const I = triesInfo(st, t);
  if (!I) return null;
  return el('div', { class: 'lic-tries' + (I.left <= 1 ? ' last' : '') }, 'この週の挑戦 ', el('b', {}, `${I.used} / ${I.max}回`), I.left ? `　あと ${I.left}回` : '　この週はもう受けられません（次の週にまた受けられます）',
    el('div', { class: 'hint' }, `1つの試験に挑戦できるのは、同じ週に ${I.max}回まで。合格・失格のどちらも1回に数えます（走行中の「やり直す」・R 長押しは数えません）`));
}
