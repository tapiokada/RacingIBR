// 称号一覧の画面（第6段階 第3章）：ポーズメニュー「戦績・称号」から。仕組みは src/data/titles.js
//   タブ：接頭語／本体／特別（いちばん上の項目で ←→・Enter で切り替え）
//   取った称号：取った日（以前のセーブから推定したものはその旨）。選ぶとその称号を使う（接頭語と本体は別々に。「自動」は特別称号 ＞ 格の高い順）
//   まだの称号：条件と進み具合。特別称号は取るまで「？？？」とヒントだけ
import { el, Menu, panel } from '../ui/ui.js';
import { recordText } from '../save.js';
import { PREFIXES, NOUNS, SPECIALS, KIND_NAME, titlesOf, statsOf, checkTitles, titleProgress, selectTitle, currentTitle, titleCounts, COMBOS } from '../data/titles.js';

const TABS = ['p', 'n', 'sp'];
const LIST = { p: PREFIXES, n: NOUNS, sp: SPECIALS };

// ポーズメニューの項目（host：街・首都高などのモード。paused を立てて開き、閉じたら戻す）
export function titleMenuItem(g, host, closeMenu = () => {}) {
  const st = g.story;
  if (!st) return [];
  const C = titleCounts(st), nNew = titlesOf(st).fresh.length;
  return [{
    label: `戦績・称号：『${currentTitle(st).text}』${nNew ? `　NEW ${nNew}` : ''}`,
    sub: `${recordText(st)}　称号 ${C.got}/${C.all}（接頭語と本体を選べる。組み合わせ ${COMBOS}通り＋特別 ${SPECIALS.length}）`,
    action: () => { closeMenu(); host.paused = true; titleDialog(g, () => { g.input.pressed.clear(); host.paused = false; }); },
  }];
}

// 戦績の行（生涯の累計）
function statLines(st) {
  const S = statsOf(st), pct = (a, b) => (b ? `${Math.round(a / b * 100)}%` : '—');
  return [
    `戦数 ${S.n}（バトル ${S.b}・レース ${S.r}）　バトル ${S.bw}勝 ${S.bl}敗${S.bd ? ` ${S.bd}分` : ''}　ちぎり勝ち ${pct(S.snapW, S.oneW)}（1本勝負）・抜いて勝った ${pct(S.passW, S.roadW)}（SP 以外）　接戦の勝ち ${S.closeW}`,
    `2本勝負 ${S.twoW}/${S.twoN}勝　SP バトル ${S.spW}/${S.spN}勝　レース 優勝 ${S.rw}・表彰台 ${S.podium}・上げた順位 ${S.gained}・耐久の完走 ${S.enduFin}　ペナルティ ${S.pen}（なしの連続 最長 ${S.cleanMax}戦）`,
  ];
}

export function titleDialog(g, onClose, tab = 'p', sel = 0) {
  const st = g.story, T = titlesOf(st);
  checkTitles(st); // 所持金・プレイ時間などで条件を満たしたものはここでも取る
  const fresh = new Set(T.fresh);
  const reopen = (t, i) => { close(); titleDialog(g, onClose, t, i); };
  const cur = currentTitle(st);
  const items = [];
  // タブの切り替え
  const tabLabel = () => TABS.map((k) => (k === tab ? `〔${KIND_NAME[k]}〕` : `　${KIND_NAME[k]}　`)).join('');
  items.push({ label: `${tabLabel()}`, sub: '←→ / Enter で切り替え', adjust: (d) => reopen(TABS[(TABS.indexOf(tab) + d + 3) % 3], 0) });
  const selId = T.sel[tab];
  // 自動（と、特別は「使わない」）
  items.push({
    label: `自動${selId === 'auto' ? '　◀ 使用中' : ''}`,
    sub: tab === 'sp' ? '取った特別称号があり、接頭語・本体も自動のときは、特別称号を出す（優先の高い順）' : `取った${KIND_NAME[tab]}のうち格の高いもの（おふざけの称号は選ばない）。今：${tab === 'p' ? cur.p.name : cur.n.name}`,
    action: () => { selectTitle(st, tab, 'auto'); g.audio.beep(1100, 0.06, 0.1); reopen(tab, 1); },
  });
  if (tab === 'sp') items.push({ label: `使わない${selId === 'none' ? '　◀ 使用中' : ''}`, sub: '特別称号を取っていても、接頭語＋本体の組み合わせを出す', action: () => { selectTitle(st, 'sp', 'none'); g.audio.beep(1100, 0.06, 0.1); reopen(tab, 2); } });
  for (const d of LIST[tab]) {
    const got = T.got[d.id], P = titleProgress(st, d), hide = tab === 'sp' && !got;
    const i = items.length;
    items.push({
      label: `${hide ? '？？？' : d.name}${got ? '　✓' : ''}${fresh.has(d.id) ? '　NEW' : ''}${selId === d.id ? '　◀ 使用中' : ''}${d.joke ? '　（おふざけ）' : ''}`,
      disabled: !got,
      sub: hide ? `ヒント：${d.hint}　進み具合 ${Math.round(P.frac * 100)}%`
        : got ? `取得 ${got.d}${got.mig ? '（以前の記録から推定）' : ''}　条件：${d.cond || d.hint}`
          : `条件：${d.cond}　今：${P.text}`,
      action: () => { selectTitle(st, tab, d.id); g.audio.beep(1100, 0.06, 0.1); reopen(tab, i); },
    });
  }
  items.push({ label: '戻る', action: () => { close(); onClose(); } });
  // 見たものは NEW を消す（このタブの分）
  T.fresh = T.fresh.filter((id) => !LIST[tab].some((d) => d.id === id));
  const C = titleCounts(st);
  const box = panel('戦績・称号',
    el('div', { class: 'title-now' }, el('small', {}, '今の称号'), el('b', {}, `『${cur.text}』`)),
    el('div', { class: 'hint' }, `取得 ${C.got} / ${C.all}　接頭語 ${PREFIXES.filter((d) => T.got[d.id]).length}/${PREFIXES.length}・本体 ${NOUNS.filter((d) => T.got[d.id]).length}/${NOUNS.length}・特別 ${SPECIALS.filter((d) => T.got[d.id]).length}/${SPECIALS.length}　組み合わせ ${COMBOS}通り`),
    ...statLines(st).map((l) => el('div', { class: 'hint' }, l)),
    statsOf(st).mig ? el('div', { class: 'hint' }, '※ 称号の記録を始める前の戦績は、以前の記録から推定しています') : null);
  const dlg = el('div', { class: 'screen dialog team titles' }, box);
  const close = () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); };
  const menu = new Menu(g, items, { className: 'scroll', onBack: () => { close(); onClose(); }, index: Math.min(sel, items.length - 1) });
  box.appendChild(menu.root);
  g.ui.appendChild(dlg);
}
