// 操作ガイド（A1）：走り出してしばらくの間と、止まっている間に出す半透明のキーの一覧。
// ポーズメニューの「操作一覧」も同じ表（全部の操作）
import { el, panel } from './ui.js';
import { ACTIONS, keyLabel } from '../input.js';

let S = null; // 設定（game.settings。キー配置の変更はそのまま反映される）
export function setGuideSettings(s) { S = s; }

// 操作のキー（主／副）
export function keysOf(id, s = S) {
  if (!s) return '';
  const k = [s.keys?.[id], s.keys2?.[id]].filter(Boolean).map(keyLabel);
  return k.length ? k.join(' / ') : '未割り当て';
}

// 走行中に出すもの（よく使う操作だけ）
const SHORT = [
  ['アクセル', ['throttle']], ['ブレーキ', ['brake']], ['ハンドル', ['left', 'right']], ['バック', ['reverse']],
  ['シフト（MT）', ['shiftUp', 'shiftDown']], ['パッシング（バトルを申し込む）', ['flash']], ['決定・入店（止まって）', ['interact']], ['視点', ['view']],
];
let firstShown = false; // 起動して最初の走行のときだけ、走り出しても少しの間出す

export class KeyGuide {
  constructor(parent) {
    this.root = el('div', { class: 'hud-guide' });
    parent.appendChild(this.root);
    this.stopT = 0; this.age = 0; this.last = performance.now();
    this.first = !firstShown; firstShown = true;
    this.html = '';
  }
  update(car) {
    const now = performance.now(), dt = Math.min(0.2, (now - this.last) / 1000); this.last = now;
    this.age += dt;
    const v = Math.abs(car?.vu || 0);
    this.stopT = v < 0.6 ? this.stopT + dt : 0;
    const on = S && S.keyGuide !== false && ((this.first && this.age < 25) || this.stopT > 2.5);
    if (on) {
      const html = SHORT.map(([name, ids]) => `<div><b>${ids.map((id) => keysOf(id)).join('　')}</b><span>${name}</span></div>`).join('') + '<div class="g-foot">Esc：ポーズ（操作一覧・キー配置）</div>';
      if (html !== this.html) { this.root.innerHTML = html; this.html = html; }
    }
    this.root.classList.toggle('show', !!on);
  }
}

// ポーズメニューの「操作一覧」：全部の操作とキー
export function openKeyList(game, onClose) {
  const rows = ACTIONS.map((a) => el('div', { class: 'key-row' }, el('span', { class: 'key-name' }, a.name), el('span', {}, keysOf(a.id, game.settings))));
  const close = () => { game.input.pressed.clear(); off(); dlg.remove(); onClose(); };
  const box = panel('操作一覧', el('div', { class: 'hint' }, 'キー配置は「共通設定」で変えられます（1つの操作に2つまで）。メニューは ↑↓ と Enter、Esc で戻る'), el('div', { class: 'key-list' }, ...rows),
    el('div', { class: 'hint' }, '止まっている間は画面の下にもよく使う操作を出します（共通設定の「操作ガイド」で消せます）'),
    el('button', { class: 'key-btn', onclick: close }, '戻る'));
  const dlg = el('div', { class: 'screen dialog' }, box);
  const t0 = performance.now(); // 開いたときのキー（Enter）で閉じないように
  const off = game.input.onKey((e) => { if (performance.now() - t0 > 200 && ['Escape', 'Enter', 'Backspace'].includes(e.code)) close(); });
  game.ui.appendChild(dlg);
}
