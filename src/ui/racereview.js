// レースの振り返り（第6段階 H8）：決勝の結果画面のタブ（結果・ラップ・順位の推移・区間の差）
//   RaceLog：決勝の間に、周ごとの順位（コントロールラインを通過した瞬間の順位）と、ペナルティ・走路外の警告が付いた周を記録する
//   sectorGaps：区間ごとの「勝った人との差」（その区間の終わりを通過した時刻の差。レースの経過時間で比べる）
//   positionChartSvg：周ごとの順位の折れ線（自分は赤く太く、優勝者は黄色）
//   reviewTabs：タブの切り替え（Tab・Q／E・パッドの LB／RB、クリック）
// 記録の元：modes/raceweekend.js の trk（車ごとの LapTracker。laps・sectors）と RaceLog
import { el } from './ui.js';

export class RaceLog {
  // grid：スタートの並び（id の配列。先頭がポール）
  constructor(grid = []) {
    this.pos = {};
    grid.forEach((id, i) => { this.pos[id] = [i + 1]; }); // [0] はグリッドの位置。[n] は n 周目を終えたときの順位
    this.events = []; // { lap, kind: 'pen'|'warn', text }（lap：その周の番号。1 から）
    this.penN = 0; this.warnN = 0;
  }
  // 車 id が1周を終えた（pos：その瞬間の順位）
  lap(id, pos) { (this.pos[id] ||= []).push(pos); }
  // ペナルティの記録（license/race.js の RacePenalty）を毎フレーム見て、増えた分をいまの周に付ける
  watchPen(pen, lap) {
    if (!pen) return;
    while (this.penN < pen.list.length) this.events.push({ lap, kind: 'pen', text: pen.list[this.penN++] });
    const wm = pen.warnMax ?? 3;
    while (this.warnN < Math.min(pen.warn, wm)) { this.warnN++; this.events.push({ lap, kind: 'warn', text: `走路外 警告 ${this.warnN}/${wm}` }); }
    if (pen.warn > this.warnN) this.warnN = pen.warn; // 警告の上限を超えた分はペナルティ（list）の方に出る
  }
  eventsOn(lap) { return this.events.filter((e) => e.lap === lap); }
}

// 区間の終わりを通過した時刻（レースの経過時間）の一覧：[[周1の S1 末, S2 末, S3 末], [周2 …], …]
export function sectorClock(sectors) {
  const out = []; let t = 0;
  for (const lap of sectors || []) { const row = []; for (const x of lap) { t += x; row.push(t); } out.push(row); }
  return out;
}

// 区間ごとの差：mine と ref（どちらも LapTracker.sectors）。両方が走った周だけ。
// 戻り値 [{ lap, gap: [s1, s2, s3]（+ は自分が遅れている秒）, d: [s1, s2, s3]（その区間で広がった差。+ は失った）}]
export function sectorGaps(mine, ref) {
  const a = sectorClock(mine), b = sectorClock(ref), out = [];
  let prev = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const n = Math.min(a[i].length, b[i].length), gap = [], d = [];
    for (let k = 0; k < n; k++) { const g = a[i][k] - b[i][k]; gap.push(g); d.push(g - prev); prev = g; }
    out.push({ lap: i + 1, gap, d });
  }
  return out;
}

// いちばん差を失った区間（全周の合計）。gaps：sectorGaps の戻り値。戻り値 { k: 0〜2, lost } か null
export function worstSector(gaps) {
  const sum = [0, 0, 0];
  for (const r of gaps) r.d.forEach((x, k) => { sum[k] += x; });
  if (!gaps.length) return null;
  let k = 0; for (let j = 1; j < 3; j++) if (sum[j] > sum[k]) k = j;
  return { k, lost: sum[k], sum };
}

// 順位の折れ線（SVG の文字列）。series：[{ name, pos: [グリッド, 周1, …], fin?: 最終結果の順位, me?, win? }]、n：台数、marks：自分の線に付ける印の周（ペナルティ）
// fin があれば右端に「結果」の列（タイムのペナルティを足したあとの順位）を足す。最後の周の通過順と違うことがある
export function positionChartSvg(series, n, marks = [], W = 640, H = 260) {
  const lapsRun = Math.max(1, ...series.map((s) => s.pos.length - 1));
  const hasFin = series.some((s) => s.fin != null);
  const laps = lapsRun + (hasFin ? 1 : 0);
  const L = 34, R = 120, T = 22, B = 26, w = W - L - R, h = H - T - B;
  const X = (i) => L + (w * i) / laps, Y = (p) => T + (h * (p - 1)) / Math.max(1, n - 1);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const parts = [];
  for (let p = 1; p <= n; p++) parts.push(`<line x1="${L}" y1="${Y(p)}" x2="${L + w}" y2="${Y(p)}" stroke="#ffffff18"/><text x="${L - 8}" y="${Y(p) + 4}" fill="#9ab" font-size="11" text-anchor="end">${p}</text>`);
  const step = Math.max(1, Math.ceil(laps / 12));
  for (let i = 0; i <= lapsRun; i += step) parts.push(`<text x="${X(i)}" y="${H - 8}" fill="#9ab" font-size="11" text-anchor="middle">${i === 0 ? 'GRID' : i}</text>`);
  if (hasFin) parts.push(`<line x1="${X(lapsRun)}" y1="${T - 6}" x2="${X(lapsRun)}" y2="${T + h + 4}" stroke="#ffffff30" stroke-dasharray="3 3"/><text x="${X(laps)}" y="${H - 8}" fill="#ffd23f" font-size="11" text-anchor="middle">結果</text>`);
  const order = [...series].sort((a, b) => (a.me ? 1 : 0) - (b.me ? 1 : 0) || (a.win ? 1 : 0) - (b.win ? 1 : 0)); // 自分を最後（いちばん上）に
  for (const s of order) {
    if (!s.pos.length) continue;
    const col = s.me ? '#ff3b3b' : s.win ? '#ffd23f' : '#8fa6c0';
    const pts = s.pos.map((p, i) => `${X(i).toFixed(1)},${Y(p).toFixed(1)}`).join(' ');
    const sw = s.me ? 3.2 : s.win ? 2.2 : 1.3, so = s.me || s.win ? 1 : 0.7;
    parts.push(`<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-opacity="${so}"/>`);
    let lx = X(s.pos.length - 1), ly = Y(s.pos[s.pos.length - 1]);
    if (hasFin && s.fin != null) { // 最後の通過 → 結果（点線）
      parts.push(`<line x1="${lx}" y1="${ly}" x2="${X(laps)}" y2="${Y(s.fin)}" stroke="${col}" stroke-width="${sw}" stroke-opacity="${so}" stroke-dasharray="4 3"/>`);
      lx = X(laps); ly = Y(s.fin);
      parts.push(`<circle cx="${lx}" cy="${ly}" r="${s.me ? 4 : 2.5}" fill="${col}"/>`);
    }
    parts.push(`<text x="${lx + 7}" y="${ly + 4}" fill="${col}" font-size="11"${s.me ? ' font-weight="bold"' : ''}>${esc(s.name)}</text>`);
    if (s.me) for (const m of marks) if (m >= 1 && m < s.pos.length) parts.push(`<path d="M${X(m)} ${Y(s.pos[m]) - 13} l5 8 h-10 z" fill="#ff8c1a"/>`);
  }
  return `<svg class="rv-chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">${parts.join('')}</svg>`;
}

// タブ（[{ id, name, body: () => Element }]）。onKey は game.input.onKey。戻り値 { root, destroy }
export function reviewTabs(game, tabs, start = 0) {
  let cur = start;
  const bar = el('div', { class: 'tabs rv-tabs' });
  const body = el('div', { class: 'rv-body' });
  const cache = new Map();
  const show = (i) => {
    cur = (i + tabs.length) % tabs.length;
    [...bar.children].forEach((b, j) => b.classList.toggle('on', j === cur));
    body.innerHTML = '';
    if (!cache.has(cur)) cache.set(cur, tabs[cur].body());
    body.appendChild(cache.get(cur));
  };
  tabs.forEach((t, i) => bar.appendChild(el('button', { class: 'tab', onclick: () => { show(i); game.audio?.beep(720, 0.04, 0.08); } }, t.name)));
  bar.appendChild(el('span', { class: 'rv-keys' }, game.input?.hintFor ? game.input.hintFor('Tab・Q／E：タブ', 'LB／RB：タブ') : 'Tab・Q／E：タブ'));
  const root = el('div', { class: 'rv' }, bar, body);
  show(cur);
  const off = game.input?.onKey ? game.input.onKey((e) => {
    if (!root.isConnected) return;
    const d = e.code === 'Tab' ? (e.shiftKey ? -1 : 1) : e.code === 'KeyE' || e.code === 'PadRB' ? 1 : e.code === 'KeyQ' || e.code === 'PadLB' ? -1 : 0;
    if (d) { e.preventDefault?.(); show(cur + d); game.audio?.beep(720, 0.04, 0.08); }
  }) : null;
  return { root, destroy: () => off && off(), show, get index() { return cur; } };
}
