// 操作ガイド（A1）：走り出してしばらくの間と、止まっている間に出す半透明のキーの一覧。
// ポーズメニューの「操作一覧」も同じ表（全部の操作）
import { el, panel } from './ui.js';
import { ACTIONS, keyLabel, padLabel } from '../input.js';

let S = null; // 設定（game.settings。キー配置の変更はそのまま反映される）
export function setGuideSettings(s) { S = s; }

// 操作のキー（主／副）
export function keysOf(id, s = S) {
  if (!s) return '';
  const k = [s.keys?.[id], s.keys2?.[id]].filter(Boolean).map(keyLabel);
  return k.length ? k.join(' / ') : '未割り当て';
}

// 走行中に出すもの（よく使う操作だけ）。第6段階 H4：モードごとに中身を変える
// （以前は TIME ATTACK やレースでも「パッシング（バトルを申し込む）」「入店」が出ていた）
const DRIVE = [['アクセル', ['throttle']], ['ブレーキ', ['brake']], ['ハンドル', ['left', 'right']], ['バック', ['reverse']], ['シフト（MT）', ['shiftUp', 'shiftDown']]];
export const GUIDE_ROWS = {
  town: [...DRIVE, ['パッシング（バトルを申し込む）', ['flash']], ['決定・入店（止まって）', ['interact']], ['視点', ['view']]], // 街（バトルの相手がいる所）
  ta: [...DRIVE.filter(([, ids]) => ids[0] !== 'reverse'), ['リスタート', ['restart']], ['ゴースト表示', ['ghost']], ['車両リセット', ['reset']], ['視点', ['view']]], // TIME ATTACK
  free: [...DRIVE, ['車両リセット', ['reset']], ['視点', ['view']], ['バックミラー', ['mirror']]], // FREE RUN・走行会・本編の走行
  trackday: [...DRIVE, ['パッシング（SP バトルを申し込む）', ['flash']], ['車両リセット', ['reset']], ['視点', ['view']], ['バックミラー', ['mirror']]], // 走行会（ライバルと走るとき）
  race: [...DRIVE, ['視点', ['view']], ['バックミラー', ['mirror']], ['車両リセット', ['reset']]], // レース・ライセンス試験・ARCADE
  battle: [...DRIVE, ['視点', ['view']], ['バックミラー', ['mirror']], ['車両リセット（10km/h 以下）', ['reset']]], // 街のバトル
};
let G = null; // ゲーム（今のモードの guideCtx を読む。main.js から）
export function setGuideGame(g) { G = g; }
// 今のモードのガイドの種類：モードの guideCtx（無ければ 'town'）。'none' は出さない（リプレイなど）
export const guideCtxOf = (mode) => (mode && typeof mode.guideCtx === 'string' ? mode.guideCtx : 'town');
let firstShown = false; // 起動して最初の走行のときだけ、走り出しても少しの間出す

export class KeyGuide {
  constructor(parent) {
    this.root = el('div', { class: 'hud-guide' });
    parent.appendChild(this.root);
    this.stopT = 0; this.age = 0; this.last = performance.now();
    this.first = !firstShown; firstShown = true;
    this.html = '';
  }
  // ダイアログ（ポーズ・結果・会話など）が開いている間は出さない（H4：結果画面に重なっていた）。
  // 首都高の案内のように走りながら出す小さい枠（.hwy）は除く
  dialogOpen() {
    const ui = this.root.closest?.('.ui-root') || this.root.parentElement?.parentElement;
    return !!ui?.querySelector?.('.screen.dialog:not(.hwy), .screen.settings, .screen.shop, .screen.garage');
  }
  update(car) {
    const now = performance.now(), dt = Math.min(0.2, (now - this.last) / 1000); this.last = now;
    this.age += dt;
    const v = Math.abs(car?.vu || 0);
    this.stopT = v < 0.6 ? this.stopT + dt : 0;
    const ctx = guideCtxOf(G?.mode);
    const on = S && S.keyGuide !== false && ctx !== 'none' && ((this.first && this.age < 25) || this.stopT > 2.5) && !this.dialogOpen();
    if (on) {
      const rows = GUIDE_ROWS[ctx] || GUIDE_ROWS.town;
      const pad = !!G?.input?.padActive?.(), key = (id) => (pad && padLabel(id, S)) || keysOf(id); // パッドを使っているときはボタンの名前
      const html = rows.map(([name, ids]) => `<div><b>${ids.map(key).join('　')}</b><span>${name}</span></div>`).join('') + `<div class="g-foot">${pad ? 'Start' : 'Esc'}：ポーズ（操作一覧・キー配置）</div>`;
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
