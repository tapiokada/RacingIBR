// DOM UIヘルパー
export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return e;
}

// マウスのホバーで選択を変えるのは、実際にマウスを動かしたときだけ（キーやクリックの後、止まっているマウスの下に
// 新しい項目が描かれただけで選択が移り、Enter で意図しない項目が実行されないように）
let hoverOK = true, lastPos = null, refPos = null;
if (typeof document !== 'undefined') {
  document.addEventListener('mousemove', (e) => {
    if (!hoverOK && (!refPos || Math.abs(e.clientX - refPos.x) + Math.abs(e.clientY - refPos.y) > 2)) hoverOK = true;
    lastPos = { x: e.clientX, y: e.clientY };
  }, true);
  const freeze = () => { hoverOK = false; refPos = lastPos; };
  document.addEventListener('keydown', freeze, true);
  document.addEventListener('mousedown', freeze, true);
}
export const hoverAllowed = () => hoverOK;

// キーボード操作可能なメニュー
// items: [{label, sub?, disabled?, action}]
export class Menu {
  constructor(game, items, opts = {}) {
    this.game = game;
    this.items = items;
    // opts.index：最初にカーソルを置く項目（番号、またはラベルの文字列）
    const want = typeof opts.index === 'string' ? items.findIndex((i) => i.label === opts.index) : opts.index;
    this.index = want != null && items[want] && !items[want].disabled ? want : Math.max(0, items.findIndex((i) => !i.disabled));
    this.onBack = opts.onBack;
    this.hotkeys = opts.hotkeys; // { e.code: 項目の番号 }（筆記試験の 1〜4・A〜D など。押すとその項目をすぐ選ぶ）
    this.root = el('div', { class: 'menu ' + (opts.className || '') });
    this.render();
    this.off = game.input.onKey((e) => this.key(e));
  }

  render() {
    // 項目だけを作り直す（呼び出し側が root に足した見出しなどは残す）。項目のボタンは this.btns に持つ：
    // root の子の番号で数えると、先頭に見出しがある画面（ポーズの「車・チーム」など）で、光る項目が実際の選択より 1 つ上にずれていた
    for (const b of this.btns || []) b.remove();
    this.btns = this.items.map((it, i) => {
      const b = el('button', {
        class: 'menu-item' + (i === this.index ? ' sel' : '') + (it.disabled ? ' disabled' : ''),
        onmousedown: (e) => e.preventDefault(), // クリックした項目にブラウザーのフォーカスを残さない（あとの Enter で、選択中の項目とは別に押されてしまう）
        onclick: () => { if (!it.disabled) { this.index = i; this.activate(); } },
        onmouseenter: () => { if (!it.disabled && hoverOK) { this.index = i; this.highlight(); } },
      }, el('span', { class: 'label' }, it.label), it.sub ? el('span', { class: 'sub' }, it.sub) : null);
      this.root.appendChild(b);
      return b;
    });
  }

  highlight() {
    this.btns.forEach((c, i) => c.classList.toggle('sel', i === this.index));
    this.btns[this.index]?.scrollIntoView?.({ block: 'nearest' }); // スクロールする一覧でも選択中の項目が見えるように
  }

  move(d) {
    const n = this.items.length;
    for (let k = 1; k <= n; k++) {
      const j = (this.index + d * k + n * 10) % n;
      if (!this.items[j].disabled) { this.index = j; break; }
    }
    this.highlight();
    this.game.audio.beep(660, 0.04, 0.08);
  }

  activate() {
    const it = this.items[this.index];
    if (!it || it.disabled) return;
    this.game.audio.beep(990, 0.06, 0.1);
    if (it.adjust && !it.action) { it.adjust(1); this.render(); return; } // クリックでも値を送る（キーの Enter・Space は次の行へ。L3）
    it.action && it.action();
  }

  key(e) {
    if (!this.root.isConnected) return;
    const hk = this.hotkeys?.[e.code];
    if (hk != null) { if (!e.repeat && this.items[hk] && !this.items[hk].disabled) { this.index = hk; this.activate(); } return; } // 押しっぱなしの連打では選ばない
    const it = this.items[this.index];
    // adjust のある項目（周回数など）は ←→ で値を変える
    if (it?.adjust && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { it.adjust(e.code === 'ArrowLeft' ? -1 : 1); this.game.audio.beep(720, 0.04, 0.08); this.render(); return; }
    if (e.code === 'ArrowUp' || e.code === 'ArrowLeft') this.move(-1);
    else if (e.code === 'ArrowDown' || e.code === 'ArrowRight') this.move(1);
    // 値を変える行（adjust だけの行）では Enter・Space は次の行へ移るだけ（第6段階 L3：Enter で周回数が 5→7 と進んでしまっていた）。
    // 値は ←→ で変える。クリックは今までどおり値を送る
    else if ((e.code === 'Enter' || e.code === 'Space') && it?.adjust && !it.action) this.move(1);
    else if (e.code === 'Enter' || e.code === 'Space') this.activate();
    else if ((e.code === 'Escape' || e.code === 'Backspace') && this.onBack) { this.game.audio.beep(440, 0.05, 0.08); this.onBack(); }
  }

  destroy() { this.off(); this.root.remove(); }
}

// 前後の配分を、合計がちょうど 100 になる整数の組に（第6段階 L1：前後を別々に丸めると 54 : 47 のように 101 になっていた）
export function splitPct(f) {
  const a = Math.round(Math.max(0, Math.min(1, +f || 0)) * 100);
  return [a, 100 - a];
}

export function panel(title, ...children) {
  return el('div', { class: 'panel' }, title ? el('div', { class: 'panel-title' }, title) : null, ...children);
}
