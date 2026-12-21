// レース共通：周回・セクター計測、カウントダウン、ポーズ
import { el, Menu, panel } from '../ui/ui.js';
import { openKeyList } from '../ui/guide.js';
import { openSettings } from '../ui/settings.js';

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
