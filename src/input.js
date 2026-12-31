// キー入力とキー配置設定
export const ACTIONS = [
  { id: 'throttle', name: 'アクセル', def: 'KeyF' },
  { id: 'brake', name: 'ブレーキ', def: 'KeyS' },
  { id: 'reverse', name: 'バック', def: 'KeyW' },
  { id: 'partialThrottle', name: 'パーシャルアクセル', def: 'KeyG' },
  { id: 'partialBrake', name: 'パーシャルブレーキ', def: 'KeyB' },
  { id: 'handbrake', name: 'ハンドブレーキ', def: 'KeyN' },
  { id: 'shiftUp', name: 'シフトアップ', def: 'KeyE' },
  { id: 'shiftDown', name: 'シフトダウン', def: 'KeyD' },
  { id: 'left', name: '左ハンドル', def: 'KeyJ' },
  { id: 'right', name: '右ハンドル', def: 'KeyL' },
  { id: 'mirror', name: 'バックミラー', def: 'KeyK' },
  { id: 'view', name: '視点切り替え', def: 'KeyI' },
  { id: 'mapZoom', name: 'マップの拡大率', def: 'KeyM' },
  { id: 'mapUp', name: 'マップの向き（北が上／進行方向が上）', def: 'KeyO' },
  { id: 'flash', name: 'パッシング', def: 'KeyH' },
  { id: 'interact', name: '決定／入店', def: 'Enter' },
  { id: 'reset', name: '車両リセット', def: 'KeyR' },
  { id: 'ghost', name: 'ゴースト表示（TIME ATTACK）', def: 'KeyP' },
  { id: 'restart', name: 'リスタート（TIME ATTACK）', def: 'Backspace' }, // 第6段階 H6：1キーで最初から走り直す
];

const SETTINGS_KEY = 'ibr.settings.v1';
// 副キー（1つの操作に2つ目のキー）。既定で矢印キーでも走れる
export const DEFAULT_KEYS2 = { throttle: 'ArrowUp', brake: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' };

export const DEFAULT_SETTINGS = {
  keys: Object.fromEntries(ACTIONS.map((a) => [a.id, a.def])),
  keys2: Object.fromEntries(ACTIONS.map((a) => [a.id, DEFAULT_KEYS2[a.id] || ''])),
  bgm: 0.6, se: 0.7, transmission: 'AT', absLevel: 10, tcsLevel: 10, spinAccel: 0, spinNeutral: 0, spinBrake: 0, lineAssist: false, mirror: true,
  tireMgmt: 'normal', // タイヤマネジメント（プレイヤーの車のタイヤの減り方。easy 簡易 / normal 前輪の減り15%減 / hard リアル）。AI は常に hard
  keySteer: 'smooth', // キーのハンドル（smooth なめらか：押している間に少しずつ切れる / quick すばやい：押すとすぐ上限まで）
  defaultsRev: 2,
  keysRev: 1,
  // 処理の軽減（perf.js の PERF_KEYS。標準はすべて「軽くしない」）
  fpsCap: 0, resScale: 1, viewDist: 0, fxLevel: 'full', antialias: true, showFps: false,
  brightness: 1.0,
  hudScale: 1.3, // HUD の大きさ（1.0 / 1.15 / 1.3 / 1.5 / 1.7）
  raceRules: 'std', // 本編のレース規則（off オフ / std 標準 / strict 厳格。A5）
  aiLevel: 'mid', // AI レベル（easy 初級 / mid 中級 / pro 上級 / special 特級 / super 超級）
  mapUp: 'north', // 左下のマップの向き（north 北が上 / heading 進行方向が上）
  camShake: true, // カメラの揺れ（速さ・縁石・衝突。B13）
  mapZoomLv: 0, // 左下のマップの拡大率の段階（倍率 2^段階。0＝全体。走行中にキーで切り替え）
  mapZoomCity: 0, // 街（南横浜・尼崎）の左下のマップの範囲の段階（0＝自車のまわり約1.2km、600m、300m、3＝全体。cityMap.js の CITY_SPANS）
  // ゲームパッド（A2b）
  padDeadzone: 4, // 左スティックのデッドゾーン（0〜10。×2.5%：4＝10%）
  padSteerCurve: 1.5, // ハンドルの感度（非線形。切れ角＝スティックの倒し量^この値。1＝直線、大きいほど中央付近が穏やか）
  padRumble: 7, // 振動の強さ（0＝OFF〜10。衝突・縁石）
  padTrig: 'auto', // トリガーの読み方（auto 自動 / button ボタン6・7 / axis 軸。標準配置でないパッドは軸で、離すと −1・押し切ると +1）
  padShift: 'lbrb', // シフト（lbrb：LB ダウン・RB アップ / rblb：入れ替え）
  padSwapXY: false, // X と Y の操作を入れ替える（X バック・Y ハンドブレーキ）
};

// ゲームパッド（標準配置 Gamepad.mapping === 'standard'）のボタンの割り当て。
// action：その操作を押したことにする（held / hit）。code：そのキーを押したことにする（メニュー・Esc。hitCode と onKey へ流す）
// repeat：押し続けるとくり返す（メニューのカーソル）
// LB・RB・X・Y は走行中の操作のほかに、画面ごとの補助ボタンとして仮想のコード（PadLB / PadRB / PadX / PadY）も流す。
// キーボードには無いコードなので、走行中の操作やキー配置とは重ならない（ショップのタブ・並べ替え、本編の自動送り・ページ送りなど）
export const PAD_STEER_AXIS = 0; // 左スティックの左右
export const PAD_THROTTLE_BTN = 7, PAD_BRAKE_BTN = 6; // RT / LT（アナログ）
export const PAD_BUTTONS = [
  { b: 0, label: 'A', action: 'interact', code: 'Enter', what: '決定／入店' },
  { b: 1, label: 'B', code: 'Escape', what: '戻る／ポーズ' },
  { b: 2, label: 'X', action: 'handbrake', code: 'PadX', what: 'ハンドブレーキ（メニュー：ショップの並べ替え）' },
  { b: 3, label: 'Y', action: 'reverse', code: 'PadY', what: 'バック（メニュー：車種選択の並べ替え・本編の自動送り）' },
  { b: 4, label: 'LB', action: 'shiftDown', code: 'PadLB', what: 'シフトダウン（メニュー：前のタブ・並べ替え／本編のログを前のページへ）' },
  { b: 5, label: 'RB', action: 'shiftUp', code: 'PadRB', what: 'シフトアップ（メニュー：次のタブ・並べ替え／本編のログを次のページへ）' },
  { b: 8, label: 'Back（View）', action: 'reset', what: '車両リセット（ライセンス試験は長押しでやり直し）' },
  { b: 9, label: 'Start（Menu）', code: 'Escape', what: 'ポーズ' },
  { b: 10, label: '左スティック押し込み', action: 'flash', what: 'パッシング' },
  { b: 11, label: '右スティック押し込み', action: 'view', what: '視点切り替え' },
  { b: 12, label: '十字キー↑', code: 'ArrowUp', repeat: true, what: 'メニューの選択' },
  { b: 13, label: '十字キー↓', code: 'ArrowDown', repeat: true, what: 'メニューの選択' },
  { b: 14, label: '十字キー←', code: 'ArrowLeft', repeat: true, what: 'メニューの選択・値を変える' },
  { b: 15, label: '十字キー→', code: 'ArrowRight', repeat: true, what: 'メニューの選択・値を変える' },
];
// 右スティック：上下はバックミラー（上）・マップの拡大率（下）、左右（どちらでも）は TIME ATTACK のゴースト表示。メニューと重ならない
// axis：2＝左右・3＝上下。dir：倒す向き（0＝どちらでも）
export const PAD_RSTICK = [
  { axis: 3, dir: -1, action: 'mirror', label: '右スティック↑', what: 'バックミラー' },
  { axis: 3, dir: 1, action: 'mapZoom', label: '右スティック↓', what: 'マップの拡大率' },
  { axis: 2, dir: 0, action: 'ghost', label: '右スティック←→', what: 'ゴースト表示（TIME ATTACK）' },
];
// 標準配置でないパッド（A2b）：トリガーが軸のパッドは多くが LT＝軸2・RT＝軸5（離すと −1、押し切ると +1）、右スティックは軸3・4
export const PAD_TRIG_AXES = { brake: 2, throttle: 5 }, PAD_RSTICK_ALT = { 2: 3, 3: 4 };
// 軸のトリガーの値（−1〜+1）→ 0〜1
export const trigAxisValue = (v) => Math.max(0, Math.min(1, ((+v || 0) + 1) / 2));
// ボタンの割り当て（A2b の最小限の変更）：シフトの左右、X と Y の操作の入れ替え。メニューの仮想コード（PadX など）はボタンの位置のまま
export function padButtonMap(s = {}) {
  const swap = { shiftDown: 'shiftUp', shiftUp: 'shiftDown', handbrake: 'reverse', reverse: 'handbrake' };
  const NAME = { shiftDown: 'シフトダウン', shiftUp: 'シフトアップ', handbrake: 'ハンドブレーキ', reverse: 'バック' };
  return PAD_BUTTONS.map((m) => {
    const sw = (s.padShift === 'rblb' && (m.b === 4 || m.b === 5)) || (s.padSwapXY && (m.b === 2 || m.b === 3));
    if (!sw) return m;
    const action = swap[m.action];
    return { ...m, action, what: m.what.replace(/^[^（]+/, NAME[action]) };
  });
}
// 操作のパッドのボタン名（例：決定 → Aボタン）。割り当てが無ければ ''
export function padLabel(action, s = {}) {
  const B = { throttle: 'RT', brake: 'LT', left: '左スティック←', right: '左スティック→' };
  if (B[action]) return B[action];
  const m = padButtonMap(s).find((x) => x.action === action) || PAD_RSTICK.find((x) => x.action === action);
  return m ? m.label.replace(/^([ABXY])$/, '$1ボタン') : '';
}
// トリガーを軸で読むか（auto：標準配置でなく、軸2・5 が −1（離した位置）にあるのを一度見たら）
export function padUsesAxes(p, mode, seen) {
  if (mode === 'axis') return true;
  if (mode === 'button') return false;
  return p.mapping !== 'standard' && !!seen?.[p.index];
}
// パッドで流す仮想のコード（キー割当の待ち受けでは無視する）
export const isPadCode = (code) => typeof code === 'string' && /^Pad(LB|RB|X|Y)$/.test(code);

// スティックの倒し量 → ハンドル（デッドゾーンを除いて 0〜1 に伸ばし、感度の累乗）
export function padSteerValue(x, dzLevel = 4, curve = 1.5) {
  const dz = Math.max(0, Math.min(10, dzLevel)) * 0.025, a = Math.abs(x);
  if (a <= dz) return 0;
  const m = Math.min(1, (a - dz) / Math.max(0.01, 1 - dz - 0.02)); // 端の 2% は上限（スティックが 1 まで届かないパッド）
  return Math.sign(x) * m ** Math.max(1, curve);
}
// トリガー：遊び 4%、97% で全開
export const padPedalValue = (v) => Math.max(0, Math.min(1, (v - 0.04) / 0.93));

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      // v0.1.1でデフォルトをAT・トラコンONに変更（旧設定にも反映）
      if (!s.defaultsRev || s.defaultsRev < 2) { s.transmission = 'AT'; s.tcs = true; s.defaultsRev = 2; }
      // ABS/トラコンのON/OFF（旧）を0〜10のレベルへ
      if (s.absLevel == null) s.absLevel = s.abs === false ? 0 : 10;
      if (s.tcsLevel == null) s.tcsLevel = s.tcs === false ? 0 : 10;
      delete s.abs; delete s.tcs;
      // スピン防止アシストの ON/OFF（旧）をアクセル時・ニュートラル時・ブレーキ時の 0〜10 へ
      if ('spinAssist' in s) { const v = s.spinAssist ? 10 : 0; for (const k of ['spinAccel', 'spinNeutral', 'spinBrake']) if (s[k] == null) s[k] = v; delete s.spinAssist; }
      // バックのデフォルトを X → W に変更（旧デフォルトの X のままなら W へ。W を別の操作に割り当てていればそのまま）
      if (!s.keysRev && s.keys?.reverse === 'KeyX' && !Object.values(s.keys).includes('KeyW')) s.keys.reverse = 'KeyW';
      s.keysRev = 1;
      const keys = { ...DEFAULT_SETTINGS.keys, ...(s.keys || {}) };
      // 追加アクションのデフォルトキーが既存の割当と重複したら未割当にする
      for (const a of ACTIONS) if (!(s.keys || {})[a.id] && Object.entries(keys).some(([id, c]) => id !== a.id && c === keys[a.id])) keys[a.id] = '';
      // 副キー：以前の設定には無い → 既定の矢印キー（主キーにすでに使っている矢印キーは外す）
      const keys2 = { ...DEFAULT_SETTINGS.keys2, ...(s.keys2 || {}) };
      for (const a of ACTIONS) if (keys2[a.id] && Object.values(keys).includes(keys2[a.id])) keys2[a.id] = '';
      return { ...DEFAULT_SETTINGS, ...s, keys, keys2 };
    }
  } catch (e) { /* ignore */ }
  return structuredClone(DEFAULT_SETTINGS);
}

// ---------------- 操作の配置のプリセット（M1） ----------------
// 初めて起動したときに選ぶ（設定のキー配置からも変えられる）。設定は端末ごと（セーブ枠とは別）。
// keys：主キー、keys2：副キー（ACTIONS のすべての操作。重ならない）。メニューは配置にかかわらず矢印キー・Enter・Esc で動く
const PRESET_COMMON = { mapZoom: 'KeyM', mapUp: 'KeyO', interact: 'Enter', reset: 'KeyR', ghost: 'KeyP', restart: 'Backspace' };
export const LAYOUT_PRESETS = [
  { id: 'arrows', name: '矢印＋Z/X', desc: '矢印キーだけで走れる。片手で遊べる昔ながらの配置',
    keys: { ...PRESET_COMMON, throttle: 'ArrowUp', brake: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', shiftDown: 'KeyZ', shiftUp: 'KeyX', reverse: 'KeyC', handbrake: 'Space', partialThrottle: 'KeyA', partialBrake: 'KeyS', mirror: 'KeyB', view: 'KeyV', flash: 'KeyQ' },
    keys2: {} },
  { id: 'wasd', name: 'WASD', desc: 'PC ゲームで一般的な配置。矢印キーでも走れる',
    keys: { ...PRESET_COMMON, throttle: 'KeyW', brake: 'KeyS', left: 'KeyA', right: 'KeyD', shiftDown: 'KeyQ', shiftUp: 'KeyE', reverse: 'KeyX', handbrake: 'Space', partialThrottle: 'KeyF', partialBrake: 'KeyC', mirror: 'KeyB', view: 'KeyV', flash: 'KeyG' },
    keys2: { ...DEFAULT_KEYS2 } },
  { id: 'esdf', name: 'ESDF（標準）', desc: '左手でペダル、右手でハンドル（これまでの標準）。矢印キーでも走れる',
    keys: { ...DEFAULT_SETTINGS.keys }, keys2: { ...DEFAULT_KEYS2 } },
  { id: 'pad', name: 'ゲームパッド', desc: 'キーボードは ESDF のまま',
    keys: { ...DEFAULT_SETTINGS.keys }, keys2: { ...DEFAULT_KEYS2 } },
];
export const LAYOUT_PRESET_BY_ID = Object.fromEntries(LAYOUT_PRESETS.map((p) => [p.id, p]));
// プリセットのキー（全操作の主キー・副キー）。足りない操作は未割当（''）
export function presetKeys(id) {
  const P = LAYOUT_PRESET_BY_ID[id] || LAYOUT_PRESET_BY_ID.esdf;
  return {
    keys: Object.fromEntries(ACTIONS.map((a) => [a.id, P.keys[a.id] || ''])),
    keys2: Object.fromEntries(ACTIONS.map((a) => [a.id, P.keys2[a.id] || ''])),
  };
}
// 設定へプリセットを入れる（キーの割り当てを置き換える。ほかの設定はそのまま）
export function applyLayoutPreset(s, id) {
  const k = presetKeys(id);
  s.keys = k.keys; s.keys2 = k.keys2;
  s.layoutPreset = LAYOUT_PRESET_BY_ID[id] ? id : 'esdf';
  return s;
}
// 今のキーの割り当てがどのプリセットと同じか（手で変えていれば null）。パッドは ESDF と同じキーなので、選んだ印（layoutPreset）で見分ける
export function currentPreset(s) {
  const same = (P) => { const k = presetKeys(P.id); return ACTIONS.every((a) => (s.keys?.[a.id] || '') === k.keys[a.id] && (s.keys2?.[a.id] || '') === k.keys2[a.id]); };
  if (s.layoutPreset && LAYOUT_PRESET_BY_ID[s.layoutPreset] && same(LAYOUT_PRESET_BY_ID[s.layoutPreset])) return s.layoutPreset;
  return LAYOUT_PRESETS.find((P) => P.id !== 'pad' && same(P))?.id || null;
}
// 初めて起動したか（設定がまだ保存されていない＝配置を選ぶ画面を出す）。以前から遊んでいる人（設定あり）には出さない
export function needsLayoutChoice() {
  try { return typeof localStorage !== 'undefined' && !localStorage.getItem(SETTINGS_KEY); } catch (e) { return false; }
}

export function saveSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) { /* ignore */ }
}

export function keyLabel(code) {
  if (!code) return '-';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl', Enter: 'Enter', Semicolon: ';', Comma: ',', Period: '.', Slash: '/' };
  return map[code] || code;
}

export class Input {
  constructor(settings) {
    this.settings = settings;
    this.down = new Set();
    this.pressed = new Set(); // このフレームで押された
    this.listeners = [];
    this.capture = null; // キー割当待ち
    window.addEventListener('keydown', (e) => {
      if (this.capture && isPadCode(e.code)) return; // パッドの補助ボタンはキーに割り当てない
      if (this.capture) { e.preventDefault(); const cb = this.capture; this.capture = null; cb(e.code); return; }
      // パッドのボタンから流したキー（synth）：押したことにする（hitCode・onKey）だけで、押し続けた扱い（held）にはしない
      // （十字キーの↑が副キーの↑＝アクセルにならないように）
      if (this.synth) { this.pressed.add(e.code); for (const l of this.listeners) l(e); return; }
      this.device = 'key';
      this.watch(e);
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
      for (const l of this.listeners) l(e);
      // 走行に使うキーで、ブラウザの機能（ページ内検索・スクロールなど）へ移って操作が効かなくなるのを防ぐ
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code) || (!e.ctrlKey && !e.altKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '') && this.isMapped(e.code))) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.watch(e); this.down.delete(e.code); });
    window.addEventListener('blur', () => { this.onTrouble?.('blur'); this.down.clear(); });
    // 別のタブ・ウィンドウへ移ったときも押したままにしない（離したキーの keyup が届かないことがある）
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.down.clear(); });
    // ゲームパッド
    this.pad = { connected: false, steer: 0, throttle: 0, brake: 0 }; // 今のフレームのアナログ値（session.readPlayerInput が読む）
    this.padHeld = new Set(); // 押しているボタンの操作（action）
    this.padPressed = new Set(); // このフレームで押されたボタンの操作
    this.padPrev = {}; // ボタン番号 → 前のフレームで押していたか
    this.padRep = {}; // ボタン番号 → 次にくり返す時刻
    this.padIds = new Set();
    this.device = 'key'; // 最後に使った入力（'key' / 'pad'）
    this.rumbleUntil = 0; this.rumbleLv = 0;
    this.trigSeen = {}; // パッドの番号 → 軸のトリガーが離した位置（−1）にあるのを見た（A2b）
    this.padRaw = { buttons: [], axes: [], axisTrig: false }; // 設定画面の入力メーター用（最後に読んだ生の値）
  }

  // ゲームパッドを読む（毎フレーム、モードの update の前に）。標準配置でなくても同じ番号で読む
  poll(now = performance.now()) {
    let list = [];
    try { list = (navigator.getGamepads?.() || []).filter((p) => p && p.connected !== false); } catch (e) { list = []; }
    // つながった・外れたことを知らせる
    const ids = new Set(list.map((p) => p.index + ':' + p.id));
    for (const p of list) if (!this.padIds.has(p.index + ':' + p.id)) this.notify(`ゲームパッドを接続しました${p.mapping === 'standard' ? '' : '（標準配置ではないため、ボタンの位置が違うことがあります）'}`, p.id);
    if (this.padIds.size && !list.length) this.notify('ゲームパッドが外れました', '');
    this.padIds = ids;
    this.pads = list;
    const P = this.pad;
    P.connected = list.length > 0;
    P.steer = 0; P.throttle = 0; P.brake = 0;
    this.padHeld.clear();
    if (!list.length) { this.padPrev = {}; return; }
    const s = this.settings;
    const btn = (p, i) => { const b = p.buttons?.[i]; return !b ? 0 : typeof b === 'object' ? (b.value != null && (b.value > 0 || !b.pressed) ? b.value : b.pressed ? 1 : 0) : +b; };
    let used = false;
    const rax = { 2: 0, 3: 0 };
    const down = {};
    const BTNS = padButtonMap(s), mode = s.padTrig || 'auto';
    let axisTrig = false;
    for (const p of list) {
      const st = padSteerValue(p.axes?.[PAD_STEER_AXIS] || 0, s.padDeadzone ?? 4, s.padSteerCurve ?? 1.5);
      if (Math.abs(st) > Math.abs(P.steer)) P.steer = st;
      // 軸のトリガー（A2b）：離した位置（−1）を一度見てから使う（見る前の 0 を半分踏んだことにしない）
      const ax = p.axes || [];
      if (ax.length > PAD_TRIG_AXES.throttle && ax[PAD_TRIG_AXES.throttle] <= -0.9 && ax[PAD_TRIG_AXES.brake] <= -0.9) this.trigSeen[p.index] = true;
      const useAx = padUsesAxes(p, mode, this.trigSeen) && ax.length > PAD_TRIG_AXES.throttle;
      if (useAx) {
        axisTrig = true;
        P.throttle = Math.max(P.throttle, padPedalValue(trigAxisValue(ax[PAD_TRIG_AXES.throttle])));
        P.brake = Math.max(P.brake, padPedalValue(trigAxisValue(ax[PAD_TRIG_AXES.brake])));
      }
      if (!useAx) { // 軸で読むときは、ボタン6・7 は読まない（標準配置でないパッドでは別のボタンのことがある）
        P.throttle = Math.max(P.throttle, padPedalValue(btn(p, PAD_THROTTLE_BTN)));
        P.brake = Math.max(P.brake, padPedalValue(btn(p, PAD_BRAKE_BTN)));
      }
      // 右スティック：軸のトリガーのパッドは軸3・4
      for (const a of [2, 3]) { const v = ax[useAx ? PAD_RSTICK_ALT[a] : a] || 0; if (Math.abs(v) > Math.abs(rax[a])) rax[a] = v; }
      for (const m of BTNS) if (btn(p, m.b) > 0.5) down[m.b] = true;
    }
    const p0 = list[0];
    this.padRaw = { buttons: (p0.buttons || []).map((_, i) => btn(p0, i)), axes: [...(p0.axes || [])], axisTrig, mapping: p0.mapping };
    if (P.steer || P.throttle || P.brake) used = true;
    // 右スティック（倒したときに1回）
    for (const m of PAD_RSTICK) {
      const v = rax[m.axis], on = m.dir ? v * m.dir > 0.7 : Math.abs(v) > 0.7, key = 'rs' + m.axis + ':' + m.dir;
      if (on) { this.padHeld.add(m.action); used = true; }
      if (on && !this.padPrev[key]) this.padPressed.add(m.action);
      down[key] = on;
    }
    const codes = [];
    for (const m of BTNS) {
      const on = !!down[m.b], was = !!this.padPrev[m.b];
      if (!on) continue;
      used = true;
      if (m.action) { this.padHeld.add(m.action); if (!was) this.padPressed.add(m.action); }
      if (m.code) {
        if (!was) { codes.push(m.code); this.padRep[m.b] = now + 380; }
        else if (m.repeat && now >= (this.padRep[m.b] || 0)) { codes.push(m.code); this.padRep[m.b] = now + 110; }
      }
    }
    this.padPrev = down;
    if (used) this.device = 'pad';
    // メニュー・Esc：キーを押したのと同じイベントを流す（Menu・設定画面・各モードの hitCode('Escape') がそのまま動く）
    for (const code of codes) {
      this.synth = true;
      try { window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code === 'Escape' ? 'Escape' : code === 'Enter' ? 'Enter' : isPadCode(code) ? 'Unidentified' : code, bubbles: true, cancelable: true })); }
      finally { this.synth = false; }
    }
  }

  // パッドを使っているか（最後に触った入力がパッド）
  padActive() { return this.pad.connected && this.device === 'pad'; }
  // 画面の操作の説明：パッドを使っていればパッドのボタン、そうでなければキー
  hintFor(keyText, padText) { return this.padActive() ? padText : keyText; }

  // 振動（衝突・縁石）。strong / weak：0〜1、ms：長さ。設定の強さを掛ける。続けて呼ばれても、弱いものは前の振動を上書きしない
  rumble(strong, weak, ms = 120) {
    const lv = (this.settings.padRumble ?? 7) / 10;
    if (!lv || !this.padActive()) return;
    const now = performance.now(), mag = Math.max(strong, weak);
    if (now < this.rumbleUntil - 30 && mag <= this.rumbleLv) return;
    this.rumbleUntil = now + ms; this.rumbleLv = mag;
    for (const p of this.pads || []) {
      const va = p.vibrationActuator;
      if (!va) continue;
      try {
        const r = va.playEffect ? va.playEffect(va.type || 'dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: Math.min(1, strong * lv), weakMagnitude: Math.min(1, weak * lv) }) : va.pulse?.(Math.min(1, mag * lv), ms);
        r?.catch?.(() => {});
      } catch (e) { /* 振動できないパッド */ }
    }
  }

  // 画面の右上にひとこと（パッドの接続など）
  notify(text, sub = '') {
    if (typeof document === 'undefined' || !document.body) return;
    const d = document.createElement('div');
    d.className = 'pad-toast';
    Object.assign(d.style, { position: 'fixed', top: '16px', right: '16px', zIndex: 9999, padding: '10px 16px', background: 'rgba(10,14,24,0.88)', color: '#fff', border: '1px solid rgba(255,255,255,0.3)', borderRadius: '6px', font: '15px sans-serif', maxWidth: '46vw', pointerEvents: 'none', transition: 'opacity 0.5s' });
    d.textContent = text;
    if (sub) { const s2 = document.createElement('div'); s2.textContent = sub; Object.assign(s2.style, { fontSize: '11px', opacity: '0.7', marginTop: '3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }); d.appendChild(s2); }
    document.body.appendChild(d);
    setTimeout(() => { d.style.opacity = '0'; }, 3500);
    setTimeout(() => d.remove(), 4200);
  }
  onKey(fn) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter((x) => x !== fn); }; }
  // キーが効かなくなる原因の手がかり（perf.js の「固まりの記録」へ）
  watch(e) {
    if (!this.onTrouble || !e.isTrusted) return;
    const ms = performance.now() - e.timeStamp;
    if (e.isComposing || e.key === 'Process' || e.keyCode === 229) this.onTrouble('ime');
    if (ms > 80 && ms < 5000) this.onTrouble('late', ms);
  }
  isMapped(code) { const s = this.settings; return Object.values(s.keys || {}).includes(code) || Object.values(s.keys2 || {}).includes(code); }
  key(action) { return this.settings.keys[action]; }
  key2(action) { return this.settings.keys2?.[action] || ''; }
  held(action) { const k2 = this.key2(action); return this.down.has(this.key(action)) || (!!k2 && this.down.has(k2)) || this.padHeld.has(action); }
  hit(action) { const k2 = this.key2(action); return this.pressed.has(this.key(action)) || (!!k2 && this.pressed.has(k2)) || this.padPressed.has(action); }
  hitCode(code) { return this.pressed.has(code); }
  endFrame() { this.pressed.clear(); this.padPressed.clear(); }
}
