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
  brightness: 1.0,
  hudScale: 1.3, // HUD の大きさ（1.0 / 1.15 / 1.3 / 1.5 / 1.7）
  raceRules: 'std', // 本編のレース規則（off オフ / std 標準 / strict 厳格。A5）
  aiLevel: 'mid', // AI レベル（easy 初級 / mid 中級 / pro 上級 / special 特級 / super 超級）
  mapUp: 'north', // 左下のマップの向き（north 北が上 / heading 進行方向が上）
  camShake: true, // カメラの揺れ（速さ・縁石・衝突。B13）
  mapZoomLv: 0, // 左下のマップの拡大率の段階（倍率 2^段階。0＝全体。走行中にキーで切り替え）
};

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
      if (this.capture) { e.preventDefault(); const cb = this.capture; this.capture = null; cb(e.code); return; }
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
      for (const l of this.listeners) l(e);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.down.delete(e.code); });
    window.addEventListener('blur', () => this.down.clear());
    // 別のタブ・ウィンドウへ移ったときも押したままにしない（離したキーの keyup が届かないことがある）
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.down.clear(); });
  }
  onKey(fn) { this.listeners.push(fn); return () => { this.listeners = this.listeners.filter((x) => x !== fn); }; }
  key(action) { return this.settings.keys[action]; }
  key2(action) { return this.settings.keys2?.[action] || ''; }
  held(action) { const k2 = this.key2(action); return this.down.has(this.key(action)) || (!!k2 && this.down.has(k2)); }
  hit(action) { const k2 = this.key2(action); return this.pressed.has(this.key(action)) || (!!k2 && this.pressed.has(k2)); }
  hitCode(code) { return this.pressed.has(code); }
  endFrame() { this.pressed.clear(); }
}
