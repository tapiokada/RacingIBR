// レース共通：周回・セクター計測、カウントダウン、ポーズ
import { el, Menu, panel } from '../ui/ui.js';
import { openKeyList } from '../ui/guide.js';
import { openSettings } from '../ui/settings.js';
import { AREAS, NODES } from '../data/map.js';
import { currentEQ, nextEQ } from './story.js';
import { storyPart, clueCount, CLUE_NEED, rumorRival, rumorRivals, CLUES, prog, areaOpen, areaLockText, PARTS as STORY_PARTS } from '../data/storyparts.js';
import { QUEST_BY_ID } from '../data/quests.js';

// 走り出しの前に、タイヤ（レーシングタイヤ）とブレーキを、走って温まった状態にする
export function warmCar(car) {
  if (car.rt?.hot) car.rt.hot();
  if (car.spec.brakeHeat) car.brakeT = Math.max(car.brakeT, car.spec.brakeHeat.pad.warm);
}

// 予選のアタックを始める所：最終コーナー（シケインを含む）の入口と、そこを曲がれる速さ。
// スタートラインから手前へたどって最初の、はっきり減速するコーナーの一番遅い点を見つけ、そこから目標の速さが 1.25 倍になる所（120m まで）戻る。
// そこから走れば、ラインを 2 周目以降とほぼ同じ速さで越える（1 周目からふつうの 1 周になる）
export function lastCornerStart(path, spec, skill = 0.88) {
  const v = Array.from(path.speedProfile(spec, skill)), n = path.n, at = (k) => ((k % n) + n) % n;
  // 目標の速さは曲がれる上限なので、加速が届く速さまで下げる（半分手前から、出力÷車重で加速。駆動の損失と空気抵抗を引く）
  const P = spec.maxPowerPS * 735.5 * 0.8, kd = 0.5 * 1.2 * (spec.cd || 0.35) * (spec.area || 2);
  for (let c = 0, i = (n / 2) | 0, u = Math.min(v[i], 25); c < n * 1.5; c++, i = at(i + 1)) {
    u = Math.min(v[i], Math.sqrt(Math.max(1, u * u + 2 * path.lseg[i] * Math.min(6, P / (spec.mass * Math.max(5, u)) - kd * u * u / spec.mass))));
    v[i] = u;
  }
  let vmax = 0; for (let i = 0; i < n; i++) vmax = Math.max(vmax, Math.min(v[i], 70));
  let k = path.project(path.posAt(0, 0).x, path.posAt(0, 0).z).i, m = -1;
  for (let c = 0, back = 0; c < n && back < path.length * 0.6; c++, k--) {
    const a = v[at(k)]; back += path.lseg[at(k - 1)];
    if (a < vmax * 0.72 && a <= v[at(k - 1)] && a <= v[at(k + 1)]) { m = at(k); break; }
  }
  if (m < 0) m = path.project(path.posAt(-300, 0).x, path.posAt(-300, 0).z).i;
  let i = m, d = 0;
  // 曲がり始めの直前ではなく、35m は手前から
  while (d < 120 && (v[i] < v[m] * 1.25 || d < 35)) { i = at(i - 1); d += path.lseg[i]; }
  let turn = 0; for (let j = i, c = 0; c < 200 && j !== at(m + 3); c++, j = at(j + 1)) turn += path.curv[j] * path.lseg[j];
  return { i, s: path.s[i], v: Math.min(v[i], v[m] * 1.25), lat: path.lineOff?.[i] || 0, right: turn > 0, vAt: (k) => Math.min(v[at(k)], v[m] * 1.25) }; // right：右コーナーか、vAt：点 k での走り出しの速さ
}

export class LapTracker {
  constructor(path, startDist = 0) {
    this.path = path;
    this.hint = -1;
    this.dist = startDist;
    this.prevS = null;
    this.lapStart = 0; // 時刻
    this.lap = 0;
    this.sector = 0;
    this.sectorStart = 0;
    this.laps = []; // ラップタイム
    this.sectors = []; // [[s1,s2,s3],...]
    this.curSectors = [];
    this.started = false;
  }

  // car位置から進行距離を更新。時刻tを渡すとラップ/セクター計測
  update(car, t) {
    const p = this.path;
    const pr = p.project(car.x, car.z, this.hint);
    this.hint = pr.i;
    this.lat = pr.lat;
    if (this.prevS == null) { this.prevS = pr.s; return null; }
    let ds = pr.s - this.prevS;
    if (!p.open) {
      if (ds < -p.length / 2) ds += p.length;
      if (ds > p.length / 2) ds -= p.length;
    }
    this.prevS = pr.s;
    if (Math.abs(ds) > 30) ds = 0; // 異常ジャンプ無視
    this.dist += ds;
    if (!this.started) return null;
    let ev = null;
    const L = p.open ? p.raceLen : p.length;
    const lapDist = this.dist - this.lap * L;
    const bounds = p.sectorBounds || [L / 3, (L * 2) / 3];
    if (this.sector < 2 && lapDist >= bounds[this.sector]) {
      this.curSectors.push(t - this.sectorStart);
      this.sectorStart = t;
      this.sector++;
      ev = { type: 'sector', idx: this.sector, time: this.curSectors[this.curSectors.length - 1] };
    }
    if (lapDist >= L) {
      const lt = t - this.lapStart;
      this.curSectors.push(t - this.sectorStart);
      this.laps.push(lt);
      this.sectors.push(this.curSectors);
      this.curSectors = [];
      this.lap++;
      this.sector = 0;
      this.lapStart = t; this.sectorStart = t;
      ev = { type: 'lap', lap: this.lap, time: lt };
    }
    return ev;
  }

  start(t) { this.started = true; this.lapStart = t; this.sectorStart = t; }
  get best() { return this.laps.length ? Math.min(...this.laps) : null; }
}

// グリッド配置（sは負でスタートライン手前）
export function gridPos(path, s, lat) {
  return path.posAt(s, lat);
}

export class Countdown {
  constructor(game, hud, onGo) {
    this.game = game; this.hud = hud; this.onGo = onGo; this.t = 3.6; this.last = 4; this.done = false;
  }
  update(dt) {
    if (this.done) return;
    this.t -= dt;
    const n = Math.ceil(this.t);
    if (n !== this.last && n <= 3 && n >= 1) { this.hud.flash(String(n), 0.9); this.game.audio.beep(600, 0.18, 0.25); }
    if (this.t <= 0) { this.done = true; this.hud.flash('GO!', 1.0); this.game.audio.beep(1200, 0.4, 0.3); this.onGo(); }
    this.last = n;
  }
}

// opts.select：最初にカーソルを置く項目のラベル（サブメニューから戻ったとき元の項目に）
// 「再開」で始まるポーズメニュー（各モードのメイン）には、共通設定（キー配置・画面・サウンド）を自動で加える（opts.noSettings で外す）
export const SETTINGS_LABEL = '共通設定（キー配置・画面・サウンド）';
export function settingsItem(game, reopen) {
  return {
    label: SETTINGS_LABEL, sub: 'キーの割り当て・マップの向き・明るさ・HUDの大きさなど（タイトルの共通設定と同じ）',
    action: () => openSettings(game, () => { game.input.pressed.clear(); reopen(SETTINGS_LABEL); }),
  };
}
export function pauseMenu(game, title, items, onResume, opts = {}) {
  if (!opts.noSettings && items[0]?.label === '再開' && !items.some((it) => it.label === SETTINGS_LABEL)) {
    const reopen = (label) => pauseMenu(game, title, items, onResume, { ...opts, select: label });
    items = [...items];
    const at = items.findLastIndex((it) => /タイトルへ|リタイア|やめる|終了|戻る/.test(it.label));
    items.splice(at > 0 ? at : items.length, 0, settingsItem(game, reopen), { label: '操作一覧', sub: '全部の操作と、割り当てたキー', action: () => openKeyList(game, () => reopen('操作一覧')) });
  }
  const box = panel(title);
  const dlg = el('div', { class: 'screen dialog' }, box);
  const close = () => { game.input.pressed.clear(); menu.destroy(); dlg.remove(); };
  const menu = new Menu(game, items.map((it) => ({ ...it, action: () => { close(); it.action(); } })), { onBack: () => { close(); onResume(); }, index: opts.select });
  box.appendChild(menu.root);
  game.ui.appendChild(dlg);
  return close;
}

// ポーズメニューの中のまとまり（エリア切り替え・サーキット走行会など）：選ぶと一覧のサブメニューを開く。
// 「戻る」・Esc で reopen(label)（元のポーズメニューを、この項目にカーソルを置いて開き直す）。
// 親のメニューは項目を選んだ時点で閉じている（pauseMenu は action の前に閉じる。独自の Menu は beforeOpen で閉じる）。
export function subMenuItem(game, { label, sub, title, items, reopen, beforeOpen, disabled }) {
  return {
    label: `${label}　▶`, sub, disabled,
    action: () => {
      beforeOpen && beforeOpen();
      const back = () => reopen(`${label}　▶`);
      pauseMenu(game, title || label, [...(items.length ? items : [{ label: '（選べる行き先がありません）', disabled: true }]), { label: '戻る', action: back }], back);
    },
  };
}

// レースのスタート位置（グリッドの先頭の基準。コース上の距離 s）：いきなりコーナーにならないよう、
// グリッド（8台・約60m）がまっすぐな所に並び、先頭から最初のコーナー（40m で 25°以上曲がる所）まで十分な距離がある所。
// 元のスタートライン（s=0）が条件を満たせばそのまま。満たさなければ、MIN_RUN 以上の直線が取れる s=0 に一番近い所（後ろ寄りを優先）、
// それも無ければ一番長く取れる所。周回・順位はこの位置から数える（ARCADE 用）
const startCache = new WeakMap();
export function raceStartS(path, { KEEP = 120, MIN_RUN = 250, GRID = 70 } = {}) {
  if (path.open) return 0;
  if (startCache.has(path)) return startCache.get(path);
  const L = path.length, D = 2, N = Math.floor(L / D);
  const hd = new Float64Array(N);
  for (let i = 0; i < N; i++) { const a = path.posAt(i * D - 2), b = path.posAt(i * D + 2); hd[i] = Math.atan2(b.x - a.x, b.z - a.z); }
  const C = new Float64Array(N * 3 + 1); // 曲がった角度の累計（3周分。ラップをまたぐ窓のため）
  for (let k = 1; k <= N * 3; k++) { let d = hd[k % N] - hd[(k - 1) % N]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; C[k] = C[k - 1] + d; }
  const turn = (i, n) => Math.abs(C[i + n] - C[i]) * 180 / Math.PI; // i（0..N）から n 点
  const W = 40 / D, corner = new Uint8Array(N);
  for (let i = 0; i < N; i++) corner[i] = turn(i + N, W) > 25 ? 1 : 0;
  const next = new Int32Array(N); let nxt = -1; // 次のコーナーまでの点数（2周回して埋める）
  for (let r = 2 * N - 1; r >= 0; r--) { const i = r % N; if (corner[i]) nxt = r; if (r < N) next[i] = nxt < 0 ? N : nxt - r; }
  const gridOk = (i) => turn(((i - GRID / D) % N + N) % N + N, GRID / D - 5) < 10; // グリッド（先頭の 10m 手前から GRID m 後ろまで）がほぼまっすぐ
  const run = (S) => { const i = ((Math.round((S - 10) / D) % N) + N) % N; return gridOk(i) ? next[i] * D : -1; }; // 先頭（S-10）からコーナーまで
  let best = 0;
  if (run(0) < KEEP) {
    let far = -1, near = null;
    for (let k = 0; k < N; k++) { const S = k * D, r = run(S); if (r > far) { far = r; best = S; } const dd = Math.min(S, L - S) + (S < L / 2 ? 1 : 0); if (r >= MIN_RUN && (near == null || dd < near.dd)) near = { S, dd }; }
    if (near) best = near.S;
  }
  startCache.set(path, best);
  return best;
}

// ===== ポーズメニューのグループ分け（B4・#30）=====
// 「走る／車・チーム／物語／システム」の4つに分け、同じ画面の中で切り替える（街のポーズから一般化して、首都高・横浜・ニュル・尼崎・FREE RUN にも）。
// 最上段は「再開」と「共通設定」（よく使う設定はすぐ届く所に）。システムには「操作一覧」を自動で加える。
// opts：{ title, info: [説明の行], groups: [{ id, label, sub, items }], onResume, select（開き直すときにカーソルを置く項目のラベル）, reopen }
// 各項目の action の前にこのメニューは閉じる（項目の中から別のメニューを開いてよい。「戻る」は reopen(label) で開き直す）
export const PAUSE_GROUPS = { run: '走る', team: '車・チーム', story: '物語', sys: 'システム' };
export function groupedPause(game, opts) {
  const { title = 'PAUSE', info = [], onResume = () => {} } = opts;
  const reopen = opts.reopen || ((label) => groupedPause(game, { ...opts, select: label }));
  const groups = opts.groups.filter((G) => G.items.length).map((G) => ({ ...G, label: G.label || PAUSE_GROUPS[G.id] }));
  const sys = groups.find((G) => G.id === 'sys');
  const keyItem = { label: '操作一覧', sub: '全部の操作と、割り当てたキー', action: () => openKeyList(game, () => reopen('操作一覧')) };
  if (sys && !sys.items.some((it) => it.label === '操作一覧')) sys.items = [keyItem, ...sys.items];
  const box = panel(title, ...info.filter(Boolean).map((t) => (typeof t === 'string' ? el('div', { class: 'hint' }, t) : t)));
  const dlg = el('div', { class: 'screen dialog pause-grouped' }, box);
  let menu = null, closed = false;
  const close = () => { if (closed) return; closed = true; game.input.pressed.clear(); menu?.destroy(); dlg.remove(); };
  const resume = () => { close(); onResume(); };
  const wrap = (it) => ({ ...it, action: it.action ? () => { close(); it.action(); } : it.action });
  const top = () => [
    { label: '再開', action: resume },
    wrap(settingsItem(game, reopen)),
    ...groups.map((G) => ({ label: `${G.label}　▶`, sub: G.sub, action: () => render(G) })),
  ];
  const render = (G, sel) => {
    menu?.destroy();
    const items = G ? [...G.items.map(wrap), { label: '戻る', action: () => render(null, `${G.label}　▶`) }] : top();
    menu = new Menu(game, items, { onBack: G ? () => render(null, `${G.label}　▶`) : resume, index: sel });
    menu.root.classList.toggle('pause-group', !!G);
    if (G) menu.root.prepend(el('div', { class: 'pause-group-title' }, `${G.label}`));
    box.appendChild(menu.root);
  };
  const home = opts.select != null && groups.find((G) => G.items.some((it) => it.label === opts.select));
  render(home || null, opts.select);
  game.ui.appendChild(dlg);
  return close;
}

// ===== 今の目標（B4・#30）：街・首都高・横浜・ニュルの HUD 左上と、ミニマップの目標の点 =====
// ctx：{ area, quest: { q, goal }, eqMarker: { eq, x, z }, entries（ライバル。噂の相手を探す）}
// 戻り値：{ t: 文, x, z, area }（x・z があれば方向と距離を出し、ミニマップに目標の点）／ null
//   area：続きが別のエリアのとき { id, name, gates（道でつながる出口の位置）, way（出口が無いときの行き方）}
const TOWNS = ['west', 'east', 'haruna']; // 本編・ライセンスセンター・スケジュールを開ける街
export function elsewhere(st, from, to) {
  if (from === to || !AREAS[to]) return {};
  const gate = (AREAS[from]?.gates || []).filter((G) => G.to === to && !G.freeOnly).map((G) => NODES[G.node]).filter(Boolean);
  const name = AREAS[to].name, locked = !areaOpen(st, to);
  return { area: { id: to, name, gates: gate, way: locked ? areaLockText(to) : 'ポーズ →「走る」→ エリア切り替え' } };
}
export function goalInfo(st, ctx) {
  if (!st) return null;
  if (ctx.quest) return { t: ctx.quest.q.eq ? `${ctx.quest.q.title}：${ctx.quest.q.goal.label}` : `依頼「${ctx.quest.q.title}」の目的地`, x: ctx.quest.goal.x, z: ctx.quest.goal.z };
  const eq = currentEQ(st);
  if (eq && ctx.eqMarker) return { t: `本編「${eq.title}」`, x: ctx.eqMarker.x, z: ctx.eqMarker.z };
  const town = TOWNS.includes(ctx.area);
  // 続きが別のエリア（「どこでも始められる」話も、街の外＝首都高・南横浜・尼崎・ニュルでは始められない）
  if (eq && eq.spot.area !== ctx.area && !(eq.spot.anywhere && town)) return { t: `本編「${eq.title}」：${eq.spot.name}`, ...elsewhere(st, ctx.area, eq.spot.area) };
  if (eq) return { t: `本編「${eq.title}」${eq.spot.anywhere && town ? '（ポーズメニュー →「物語」から始められます）' : ''}` };
  // 次の話がライセンス待ち：試験は街のライセンスセンター
  const nx = nextEQ(st);
  if (nx?.block && nx.eq.part <= storyPart(st)) return { t: `本編「${nx.eq.title}」は${nx.block.replace(/（ライセンスセンター）$/, '')}（ライセンスセンター：街のポーズメニュー →「走る」）`, ...(town ? {} : elsewhere(st, ctx.area, 'west')) };
  const n = storyPart(st), P = STORY_PARTS[n - 1];
  let t = P ? P.gate : '';
  if (n === 1) {
    t += `（手がかり ${Math.min(clueCount(st), CLUE_NEED)}/${CLUE_NEED}）`;
    // いちばん近い「手がかりを持つ相手」（マップの黄色の輪）の方向（低-6）
    let best = null, bd = 1e9;
    const me = (ctx.entries || []).find((e) => e.isPlayer)?.car;
    for (const e of ctx.entries || []) if (me && e.rival && !e.sleep && rumorRival(st, e.rival.id)) { const d = Math.hypot(e.car.x - me.x, e.car.z - me.z); if (d < bd) { bd = d; best = e; } }
    if (best) return { t: `${t}　噂の相手 ${best.rival.name}`, x: best.car.x, z: best.car.z, rival: true };
    // 続きが別のエリア：出ている噂の相手がここにいない／手がかりがそろってゼロを探す（西池袋）
    const open = rumorRivals(st).filter((x) => x.open), enough = clueCount(st) >= CLUE_NEED;
    const to = enough ? 'west' : open.length && !open.some((x) => x.r.area === ctx.area) ? open[0].r.area : null;
    t += enough ? '' : rumorGoalText(st, ctx.area);
    if (to && to !== ctx.area) return { t, ...elsewhere(st, ctx.area, to) };
  } else if (t && !town && !String(ctx.area).startsWith('nring')) return { t, ...elsewhere(st, ctx.area, 'west') }; // 部の目標（レース・ライセンス・資金）は街のポーズメニューから
  return t ? { t } : null;
}
// 近くに噂の相手がいないときの案内（第5段階 #3 の続き）：まだ出てこない相手（rivalOpen でない）は「黄色い輪を探す」ではなく、どこで何勝すれば現れるか
//   以前は開いていない相手しか残っていなくても「マップの黄色い輪を探す」と出ていた
export function rumorGoalText(st, area) {
  const R = rumorRivals(st), aName = (a) => AREAS[a]?.name || a;
  const open = R.filter((x) => x.open);
  const here = open.filter((x) => x.r.area === area);
  if (here.length) return `　マップの黄色い輪（噂の相手 ${here.map((x) => x.r.name).join('・')}）を探す`;
  if (open.length) return `　${aName(open[0].r.area)}に噂の相手 ${open[0].r.name}（エリア切り替えで移動）`;
  const Q = CLUES.filter((c) => c.quest && !prog(st).clues[c.id]).map((c) => QUEST_BY_ID[c.quest]).filter((q) => q && (st.quests?.posted || []).includes(q.id)); // 届いている手がかりの依頼
  const qt = Q.length ? `　／　依頼「${Q[0].title}」（${aName(Q[0].area)}）でも聞ける` : '';
  const near = R.find((x) => x.need != null);
  if (near) return `　噂の相手 ${near.r.name}は${aName(near.r.area)}で、まだ倒していない相手をあと${near.need}人倒すと現れる${qt}`;
  return Q.length ? `　手がかりの依頼「${Q[0].title}」（${aName(Q[0].area)}）` : '';
}
// 方向（自車から見た矢印）と距離
export function goalDir(car, x, z) {
  const dx = x - car.x, dz = z - car.z, [f0, f1] = car.fwd(), [r0, r1] = car.right();
  const a = Math.atan2(dx * r0 + dz * r1, dx * f0 + dz * f1);
  const d = Math.hypot(dx, dz);
  return `${'↑↗→↘↓↙←↖'[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8]} ${d >= 1000 ? `${(d / 1000).toFixed(1)}km` : `${Math.round(d / 10) * 10}m`}`;
}
const nearGate = (info, car) => (info.area.gates || []).reduce((a, g) => (!a || Math.hypot(g.x - car.x, g.z - car.z) < Math.hypot(a.x - car.x, a.z - car.z) ? g : a), null);
export function goalHtml(info, car, { line = false } = {}) { // line：続きが別のエリアのとき、行き先の名前だけの1行に（街の中。くわしくは「物語」）
  if (!info?.t) return '';
  if (info.area && line) return `<div class="hud-goal one">本編の続き：<b>${info.area.name}</b> エリア</div>`;
  if (info.area) {
    // 続きが別のエリア：エリアの名前を大きく。道でつながる街（西池袋⇔東池袋）は、いちばん近い出口への矢印
    const A = info.area, G = nearGate(info, car);
    return `<div class="hud-goal far"><div class="hg-area">本編の続きは <b>${A.name}</b> エリア</div><div>${info.t}</div><div class="hg-way">${G ? `${A.name}への出口　<b>${goalDir(car, G.x, G.z)}</b>` : `行き方：${A.way}`}</div></div>`;
  }
  const w = info.x != null ? goalDir(car, info.x, info.z) : '';
  return `<div class="hud-goal">目標：${info.t}${w ? `　<b>${w}</b>` : ''}</div>`;
}
// ミニマップの目標の点（ライバル自身が目標のときは車の印に輪が付くので出さない）
export const goalPoi = (info, car) => {
  if (info?.area) { const G = car && nearGate(info, car); return G ? [{ x: G.x, z: G.z, color: '#ff8c1a', label: `${info.area.name}へ`, goal: true }] : []; }
  return info && info.x != null && !info.rival ? [{ x: info.x, z: info.z, color: '#ff8c1a', label: '目標', goal: true }] : [];
};
