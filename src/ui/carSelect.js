// 車種選択（PRACTICE・ARCADE の「ノーマル車」「フルチューン」。B14）
// 全28車種を1画面のグリッド（7列×4行）に並べ、各カードに出力・車重・戦闘力の小さなバー。右に選択中の車の3Dプレビュー（回転）と数値のバー。
// 数値は純正状態（spec.js の buildSpec。戦闘力は ratingOf）。バーの長さは28車種の最大を基準に、細い線は28車種の平均。
// 操作：↑↓←→ 選択　Enter・Space 決定　Esc・Backspace 戻る　Tab・S 並べ替え（登録順・戦闘力・出力・車重・パワーウェイトレシオ）。クリック・ホバーも可
import { el, hoverAllowed } from './ui.js';
import { CARS, CAR_IDS, CAR_COLORS } from '../data/cars.js';
import { buildSpec } from '../physics/spec.js';
import { CarPreview } from './carPreview.js';

const COLS = 7;
let statCache = null;
// 純正状態の数値（28車種ぶん、1回だけ計算）
export function carStats() {
  if (statCache) return statCache;
  statCache = {};
  for (const id of CAR_IDS) {
    const s = buildSpec(id, { ...CARS[id].stock }, null), c = CARS[id];
    statCache[id] = { ps: Math.round(s.maxPowerPS), psRpm: s.maxPowerRpm, nm: Math.round(s.maxTorque), nmRpm: s.maxTorqueRpm, kg: Math.round(s.mass), pwr: s.pwr, rating: s.rating, drive: c.driveName || c.drive, gears: c.gears.length };
  }
  return statCache;
}

const SORTS = [
  { id: 'list', name: '登録順', key: null },
  { id: 'rating', name: '戦闘力', key: (s) => -s.rating },
  { id: 'ps', name: '出力', key: (s) => -s.ps },
  { id: 'kg', name: '車重（軽い順）', key: (s) => s.kg },
  { id: 'pwr', name: 'パワーウェイトレシオ', key: (s) => s.pwr },
];
let sortIdx = 0; // 並べ替えは次に開いたときも残す

// 詳細のバー：v（値）・max（28車種の最大）・avg（平均）。low：小さいほど良い（車重・PWR）
const ROWS = [
  { name: '最高出力', v: (s) => s.ps, text: (s) => `${s.ps}PS / ${s.psRpm}rpm`, color: 'var(--pink)' },
  { name: '最大トルク', v: (s) => s.nm, text: (s) => `${s.nm}N·m / ${s.nmRpm}rpm`, color: '#ff8a3d' },
  { name: '車重', v: (s) => s.kg, text: (s) => `${s.kg}kg`, color: 'var(--cyan)' },
  { name: 'パワーウェイトレシオ', v: (s) => 1 / s.pwr, text: (s) => `${s.pwr.toFixed(2)}kg/PS`, color: '#7cf29a' },
  { name: '戦闘力', v: (s) => s.rating, text: (s) => String(s.rating), color: 'var(--yellow)' },
];

// opts：{ title, onPick(carId), onBack, index（最初に選ぶ車の id） }
export function openCarSelect(game, { title, onPick, onBack, index = null }) {
  const st = carStats();
  const ids0 = [...CAR_IDS];
  const max = {}, avg = {};
  for (const R of ROWS) { const vs = ids0.map((id) => R.v(st[id])); max[R.name] = Math.max(...vs); avg[R.name] = vs.reduce((a, b) => a + b, 0) / vs.length; }
  const cardMax = { ps: Math.max(...ids0.map((id) => st[id].ps)), kg: Math.max(...ids0.map((id) => st[id].kg)), rating: Math.max(...ids0.map((id) => st[id].rating)) };

  let ids = ids0, sel = Math.max(0, index ? ids0.indexOf(index) : 0);
  const preview = new CarPreview(372, 236);
  const grid = el('div', { class: 'cs-grid' });
  const sortBox = el('div', { class: 'cs-sort' });
  const detail = el('div', { class: 'cs-info' });
  const root = el('div', { class: 'screen carsel' },
    el('div', { class: 'cs-left' },
      el('div', { class: 'cs-head' }, el('div', { class: 'menu-title' }, `${title}　—　全${CAR_IDS.length}車種（純正状態の数値）`), sortBox),
      grid,
      el('div', { class: 'cs-foot' }, '↑↓←→ 選択　Enter 決定　Esc 戻る　Tab／S 並べ替え　｜　バー：', el('i', { class: 'b-ps' }), '出力 ', el('i', { class: 'b-kg' }), '車重 ', el('i', { class: 'b-rt' }), '戦闘力（28車種の最大が全長）')),
    el('div', { class: 'cs-right' }, preview.canvas, detail));

  // カードの小さなバー（値つき）
  const bar = (cls, v, m, text) => el('div', { class: `cs-mrow ${cls}` }, el('div', { class: 'cs-mbar' }, el('span', { style: { width: `${Math.max(3, (v / m) * 100).toFixed(1)}%` } })), el('b', {}, text));
  const sortRank = (id) => { const S = SORTS[sortIdx]; if (!S.key) return null; return ids.indexOf(id) + 1; };

  function renderGrid() {
    const S = SORTS[sortIdx];
    ids = S.key ? [...ids0].sort((a, b) => S.key(st[a]) - S.key(st[b])) : ids0;
    sortBox.innerHTML = '';
    SORTS.forEach((x, i) => sortBox.appendChild(el('button', { class: 'cs-sortbtn' + (i === sortIdx ? ' sel' : ''), onclick: () => { setSort(i); } }, x.name)));
    grid.innerHTML = '';
    ids.forEach((id, i) => {
      const s = st[id], r = sortRank(id);
      grid.appendChild(el('div', {
        class: 'cs-card' + (i === sel ? ' sel' : ''),
        onclick: () => { sel = i; highlight(); pick(); },
        onmouseenter: () => { if (hoverAllowed() && sel !== i) { sel = i; highlight(); } },
      },
      el('div', { class: 'cs-name' }, r ? el('small', {}, `${r}. `) : null, CARS[id].name),
      el('div', { class: 'cs-sub' }, `${s.drive}・${s.gears}速・${s.pwr.toFixed(2)}kg/PS`),
      bar('b-ps', s.ps, cardMax.ps, `${s.ps}PS`), bar('b-kg', s.kg, cardMax.kg, `${s.kg}kg`), bar('b-rt', s.rating, cardMax.rating, String(s.rating))));
    });
    highlight();
  }

  function highlight() {
    [...grid.children].forEach((c, i) => c.classList.toggle('sel', i === sel));
    const id = ids[sel], s = st[id], c = CARS[id];
    preview.show(id, CAR_COLORS[id], c.stock);
    detail.innerHTML = '';
    detail.append(
      el('div', { class: 'cs-dname' }, c.name),
      el('div', { class: 'cs-dref' }, c.ref),
      el('div', { class: 'cs-dsub' }, `${s.drive}・${s.gears}速　公表値 ${c.published || '—'}`),
      ...ROWS.map((R) => {
        const v = R.v(s), m = max[R.name];
        return el('div', { class: 'cs-row' },
          el('div', { class: 'cs-rl' }, R.name),
          el('div', { class: 'cs-rbar' },
            el('span', { style: { width: `${((v / m) * 100).toFixed(1)}%`, background: R.color } }),
            el('i', { class: 'cs-avg', style: { left: `${((avg[R.name] / m) * 100).toFixed(1)}%` }, title: '28車種の平均' })),
          el('div', { class: 'cs-rv' }, R.text(s)));
      }),
      el('div', { class: 'hint' }, '細い線は28車種の平均。パワーウェイトレシオは短いほど重い（長いほど1PSあたりの重さが軽い）'));
  }

  function setSort(i) {
    const id = ids[sel];
    sortIdx = (i + SORTS.length) % SORTS.length;
    renderGrid();
    sel = ids.indexOf(id); // 並べ替えても同じ車を選んだまま
    highlight();
    game.audio.beep(720, 0.04, 0.08);
  }

  let closed = false;
  const close = () => { if (closed) return; closed = true; off(); preview.dispose(); root.remove(); game.input.pressed?.clear?.(); };
  const pick = () => { const id = ids[sel]; game.audio.beep(990, 0.06, 0.1); close(); onPick(id); };
  const move = (d) => { const n = ids.length; sel = (sel + d + n) % n; highlight(); game.audio.beep(660, 0.04, 0.08); };
  const off = game.input.onKey((e) => {
    if (!root.isConnected) return;
    if (e.code === 'ArrowLeft') move(-1);
    else if (e.code === 'ArrowRight') move(1);
    else if (e.code === 'ArrowUp') move(sel - COLS >= 0 ? -COLS : 0);
    else if (e.code === 'ArrowDown') move(sel + COLS < ids.length ? COLS : 0);
    else if (e.code === 'Enter' || e.code === 'Space') pick();
    else if (e.code === 'Tab' || e.code === 'KeyS') { e.preventDefault?.(); setSort(sortIdx + (e.shiftKey ? -1 : 1)); }
    else if (e.code === 'Escape' || e.code === 'Backspace') { game.audio.beep(440, 0.05, 0.08); close(); onBack(); }
  });
  renderGrid();
  sel = Math.max(0, index ? ids.indexOf(index) : sel);
  highlight();
  game.ui.appendChild(root);
  return { close };
}
