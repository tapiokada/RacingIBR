// CommonSetting（キー配置変更ほか）
import { TIRE_MODES, TIRE_MODE_NAME } from '../physics/racetire.js';
import { el, panel } from './ui.js';
import { ACTIONS, DEFAULT_SETTINGS, keyLabel, saveSettings, PAD_RSTICK, padButtonMap, LAYOUT_PRESETS, LAYOUT_PRESET_BY_ID, applyLayoutPreset, currentPreset } from '../input.js';
import { AI_LEVELS, AI_LEVEL_NAME, setAiLevel } from '../ai.js';
import { setMapUp, setLegendMode } from './hud.js';
import { setRadarOn, radarSetting } from './radar.js';
import { FPS_CAPS, RES_SCALES, VIEW_DISTS, VIEW_NAMES_D, FX_LEVELS, FX_NAMES, PERF_KEYS, PERF_PRESETS, perfPreset } from '../perf.js';
import { DIFFS, DIFF_IDS, applyDiff, diffOf } from '../data/difficulty.js';

export function openSettings(game, onClose) {
  const s = game.settings;
  const wrap = el('div', { class: 'screen settings' });
  let index = 0;
  const rows = [];

  s.keys2 ||= {};
  const slotMap = (slot) => (slot ? s.keys2 : s.keys);
  // そのキーをすでに使っている（操作・主/副）
  const conflict = (code, except, slot) => {
    for (const sl of [0, 1]) for (const a of ACTIONS) if (!(a.id === except && sl === slot) && slotMap(sl)[a.id] === code) return { id: a.id, slot: sl };
    return null;
  };

  const build = () => {
    wrap.innerHTML = '';
    rows.length = 0;
    const list = el('div', { class: 'key-list' });
    // 操作の配置のプリセット（M1）：←→ で選び、Enter で入れる（キーの割り当てをまとめて置き換える）
    {
      const cur = currentPreset(s);
      let pick = cur || 'esdf';
      const lab = el('span', { class: 'lv-val' });
      const show = () => { const P = LAYOUT_PRESET_BY_ID[pick]; lab.textContent = `◀ ${P.name} ▶${pick === cur ? '（今の配置）' : '　Enter で入れる'}`; desc.textContent = P.desc + (cur ? '' : '　※今のキーは手で変えた配置です'); };
      const desc = el('div', { class: 'hint' });
      const step = (d) => { const i = LAYOUT_PRESETS.findIndex((P) => P.id === pick); pick = LAYOUT_PRESETS[(i + d + LAYOUT_PRESETS.length) % LAYOUT_PRESETS.length].id; show(); };
      const apply = () => { if (pick === cur) return; applyLayoutPreset(s, pick); saveSettings(s); game.audio.beep(990, 0.06, 0.1); setTimeout(build, 0); };
      lab.onclick = () => step(1);
      const row = el('div', { class: 'key-row' }, el('span', { class: 'key-name' }, '操作の配置（プリセット）'), lab);
      rows.push({ row, act: apply, left: () => step(-1), right: () => step(1) });
      list.appendChild(row);
      list.appendChild(desc);
      show();
    }
    list.appendChild(el('div', { class: 'hint' }, '操作ごとにキーを2つ割り当てられます（右の欄は副キー）。←→で欄を選び Enter で変更、キー待ちの間に Backspace で副キーを外す'));
    ACTIONS.forEach((a) => {
      const btn = el('button', { class: 'key-btn' }, keyLabel(s.keys[a.id]));
      const btn2 = el('button', { class: 'key-btn key2' }, s.keys2[a.id] ? keyLabel(s.keys2[a.id]) : '—');
      const row = el('div', { class: 'key-row' }, el('span', { class: 'key-name' }, a.name), el('span', { class: 'key-pair' }, btn, btn2));
      btn.onclick = () => capture(a, btn, 0);
      btn2.onclick = () => capture(a, btn2, 1);
      const R = { row, col: 0 };
      const mark = () => { btn.classList.toggle('col', R.col === 0); btn2.classList.toggle('col', R.col === 1); };
      R.act = () => capture(a, R.col ? btn2 : btn, R.col);
      R.left = () => { R.col = 0; mark(); };
      R.right = () => { R.col = 1; mark(); };
      mark();
      rows.push(R);
      list.appendChild(row);
    });
    const opt = (label, getter, setter, values) => {
      const btn = el('button', { class: 'key-btn' }, getter());
      const row = el('div', { class: 'key-row' }, el('span', { class: 'key-name' }, label), btn);
      const act = () => { setter(values); btn.textContent = getter(); saveSettings(s); };
      btn.onclick = act;
      rows.push({ row, act });
      list.appendChild(row);
    };
    const vol = (label, key) => {
      const range = el('input', { type: 'range', min: 0, max: 1, step: 0.05, value: s[key] });
      range.oninput = () => { s[key] = parseFloat(range.value); if (key === 'bgm') game.audio.setBgmVolume(s.bgm); else game.audio.applyVolume(); saveSettings(s); };
      const row = el('div', { class: 'key-row' }, el('span', { class: 'key-name' }, label), range);
      rows.push({ row, act: () => {}, left: () => { range.value = Math.max(0, s[key] - 0.05); range.oninput(); }, right: () => { range.value = Math.min(1, s[key] + 0.05); range.oninput(); } });
      list.appendChild(row);
    };
    list.appendChild(el('div', { class: 'key-sep' }, 'ドライビング'));
    opt('トランスミッション', () => (s.transmission === 'MT' ? 'MT（マニュアル）' : 'AT（オートマ）'), () => { s.transmission = s.transmission === 'MT' ? 'AT' : 'MT'; });
    // 0（OFF）〜10 の段階設定。←→（または◀▶）で変更
    const level = (label, key, note) => {
      const val = el('span', { class: 'lv-val' });
      const bar = el('span', { class: 'lv-bar' });
      const show = () => {
        val.textContent = s[key] === 0 ? 'OFF' : `${s[key]} / 10`;
        bar.innerHTML = '';
        for (let i = 1; i <= 10; i++) bar.appendChild(el('i', { class: i <= s[key] ? 'on' : '' }));
      };
      const set = (v) => { s[key] = Math.max(0, Math.min(10, v)); show(); saveSettings(s); };
      const minus = el('button', { class: 'arrow', onclick: () => set(s[key] - 1) }, '◀');
      const plus = el('button', { class: 'arrow', onclick: () => set(s[key] + 1) }, '▶');
      const row = el('div', { class: 'key-row' }, el('span', { class: 'key-name' }, label, el('small', { class: 'lv-note' }, note)), el('span', { class: 'lv' }, minus, bar, val, plus));
      rows.push({ row, act: () => set(s[key] >= 10 ? 0 : s[key] + 1), left: () => set(s[key] - 1), right: () => set(s[key] + 1) });
      list.appendChild(row);
      show();
    };
    list.appendChild(el('div', { class: 'key-sep' }, 'スピン防止アシスト（初心者用）'));
    level('アクセル時', 'spinAccel', 'アクセル＋ハンドル操作中、開度を自動で絞る');
    level('ニュートラル時', 'spinNeutral', 'アクセルもブレーキも踏まないとき');
    level('ブレーキ時', 'spinBrake', 'ブレーキを踏んでいるとき');
    list.appendChild(el('div', { class: 'hint' }, '0＝OFF、1〜10（10が最も強い）。アクセル時：タイヤの限界を超えない・オーバーステアに入らないアクセル開度に自動で調整し、スピンせずに曲がりながら加速します（レベルが低いほど滑り・車体の向きの変化を大きく許し、絞る量も小さい）。ニュートラル時・ブレーキ時：車体がオーバーステアに入ると（車体スリップ角 10＝2°〜、1＝4°〜）、後輪のブレーキを緩め外側の前輪にブレーキをかけて戻します（横滑り防止装置 ESC 相当。レベルが低いほど効き始めが遅く弱い）。※ABS・トラクションコントロール・パーシャルアクセル/ブレーキの開度は、ポーズメニューの「セッティング」で車ごとに設定します。'));
    opt('操作ガイド（止まっている間・最初の走行）', () => (s.keyGuide === false ? 'OFF' : 'ON'), () => { s.keyGuide = s.keyGuide === false; });
    opt('走行ラインのアシスト', () => (s.lineAssist ? 'ON' : 'OFF'), () => { s.lineAssist = !s.lineAssist; });
    list.appendChild(el('div', { class: 'hint' }, 'ON：コース上に理想の走行ラインを表示します（サーキットは上級 AI と同じ最小曲率ライン）。色はペダルの目安：青＝加速・黄＝アクセルを戻す／一定・赤＝ブレーキ。いまの速さで曲がりきれないときは早めに赤くなります。サーキット・峠・ニュル・レース・ライセンス試験で表示（街・首都高のフリー走行は表示しません）。'));
    opt('タイヤマネジメント', () => TIRE_MODE_NAME[s.tireMgmt || 'normal'], () => { s.tireMgmt = TIRE_MODES[(TIRE_MODES.indexOf(s.tireMgmt || 'normal') + 1) % TIRE_MODES.length]; game.mode?.session?.applySettings?.(); });
    list.appendChild(el('div', { class: 'hint' }, 'レーシングタイヤの減り方（自分の車だけ。ライバルの AI は常に Hard）。Hard（リアル）：タイヤが滑った分だけ減る（ハンドルの切りすぎ・ホイールスピン・ロックで大きく減る）。Normal（標準）：Hard の前輪の減りを 15% 減らす（キー操作ではハンドルを切りすぎやすいため）。Easy（簡易）：曲がる・加速する・止まる力の大きさだけで減り、切りすぎ・空転・ロックでは余計に減らない。ライセンス試験の判定にもこの設定が使われます。'));
    opt('キーのハンドル', () => ((s.keySteer ?? 'smooth') === 'smooth' ? 'なめらか' : 'すばやい'), () => { s.keySteer = (s.keySteer ?? 'smooth') === 'smooth' ? 'quick' : 'smooth'; });
    list.appendChild(el('div', { class: 'hint' }, 'なめらか（標準）：キーを押している間に少しずつ切れていき（0.2秒で上限）、離すと戻ります。短く押す・押す長さで切れ角を調整でき、前輪が滑りにくくタイヤが長持ちします。すばやい：押すとすぐ上限まで切れます（切る・戻すをくり返すと前輪が滑ってタイヤが減りやすい）。'));
    // ゲームパッド（A2b）
    list.appendChild(el('div', { class: 'key-sep' }, 'ゲームパッド'));
    {
      const pads = game.input.pads || [];
      list.appendChild(el('div', { class: 'hint' }, pads.length ? `接続中：${pads.map((p) => `${p.id}${p.mapping === 'standard' ? '' : '（標準配置ではない）'}`).join(' ／ ')}` : '接続していません（パッドのボタンを押すと認識します）'));
    }
    level('スティックのデッドゾーン', 'padDeadzone', '中央の遊び。1目盛り 2.5%（4＝10%）');
    {
      const CURVES = [[1, '直線'], [1.25, '弱い'], [1.5, '標準'], [2, '強い'], [2.5, 'とても強い']];
      const name = () => { const c = CURVES.reduce((b, x) => (Math.abs(x[0] - (s.padSteerCurve ?? 1.5)) < Math.abs(b[0] - (s.padSteerCurve ?? 1.5)) ? x : b)); return `${c[1]}（×${c[0]}乗）`; };
      opt('ハンドルの感度（中央付近のおだやかさ）', name, () => { const i = CURVES.findIndex((x) => x[0] === (s.padSteerCurve ?? 1.5)); s.padSteerCurve = CURVES[(i + 1) % CURVES.length][0]; });
    }
    level('振動の強さ', 'padRumble', '衝突・縁石。0＝OFF');
    // 標準配置でないパッド・ボタンの入れ替え（A2b）
    opt('トリガーの読み方', () => ({ auto: '自動', button: 'ボタン（標準配置）', axis: '軸（−1〜+1）' })[s.padTrig || 'auto'], () => { const L = ['auto', 'button', 'axis']; s.padTrig = L[(L.indexOf(s.padTrig || 'auto') + 1) % 3]; });
    list.appendChild(el('div', { class: 'hint' }, '自動：標準配置のパッドはボタン（RT・LT）、標準配置でないパッドで LT・RT が軸（離すと −1）のときは軸で読みます（軸2＝LT・軸5＝RT。右スティックは軸3・4）。アクセルが半分踏んだままになる・効かないときは「軸」「ボタン」を試してください。下の入力メーターで確かめられます。'));
    opt('シフト（LB・RB）', () => ((s.padShift || 'lbrb') === 'lbrb' ? 'LB ダウン・RB アップ' : 'LB アップ・RB ダウン'), () => { s.padShift = (s.padShift || 'lbrb') === 'lbrb' ? 'rblb' : 'lbrb'; setTimeout(build, 0); });
    opt('X・Y の操作', () => (s.padSwapXY ? 'X バック・Y ハンドブレーキ' : 'X ハンドブレーキ・Y バック'), () => { s.padSwapXY = !s.padSwapXY; setTimeout(build, 0); });
    {
      // 入力メーター（A2b）：ハンドル・アクセル・ブレーキ（設定を通したあとの値）と、押しているボタン・生の軸の値
      const mk = (cls) => { const f = el('span', { class: 'im-fill ' + cls }); return [el('span', { class: 'im-bar' }, f), f]; };
      const [sb, sf] = mk('im-steer'), [tb, tf] = mk('im-thr'), [bb, bf] = mk('im-brk');
      const sv = el('b'), tv = el('b'), bv = el('b'), raw = el('div', { class: 'im-raw' });
      const box = el('div', { class: 'in-meter' },
        el('div', { class: 'im-row' }, el('span', {}, 'ハンドル'), sb, sv),
        el('div', { class: 'im-row' }, el('span', {}, 'アクセル'), tb, tv),
        el('div', { class: 'im-row' }, el('span', {}, 'ブレーキ'), bb, bv), raw);
      list.appendChild(el('div', { class: 'key-sep' }, '入力メーター（パッドを動かして確かめる）'));
      list.appendChild(box);
      const BN = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'L押', 'R押', '↑', '↓', '←', '→', 'Home'];
      const tick = () => {
        if (!box.isConnected) return;
        const P = game.input.pad, R = game.input.padRaw || {};
        const st = P.steer || 0;
        sf.style.left = `${50 + Math.min(0, st) * 50}%`; sf.style.width = `${Math.abs(st) * 50}%`;
        tf.style.width = `${(P.throttle || 0) * 100}%`; bf.style.width = `${(P.brake || 0) * 100}%`;
        sv.textContent = `${st >= 0 ? '+' : ''}${st.toFixed(2)}`; tv.textContent = `${Math.round((P.throttle || 0) * 100)}%`; bv.textContent = `${Math.round((P.brake || 0) * 100)}%`;
        raw.textContent = !P.connected ? 'パッドが接続されていません' : `押しているボタン：${(R.buttons || []).map((v, i) => (v > 0.5 ? BN[i] || `#${i}` : null)).filter(Boolean).join(' ') || 'なし'}　｜　軸：${(R.axes || []).map((v, i) => `${i}:${(+v).toFixed(2)}`).join(' ')}　｜　トリガー：${R.axisTrig ? '軸で読んでいる' : 'ボタンで読んでいる'}${R.mapping === 'standard' ? '' : '（標準配置ではない）'}`;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
    list.appendChild(el('div', { class: 'hint' }, '左スティックの左右でハンドル（倒した量に比例。感度が強いほど、少し倒したときの切れ角が小さく、端で一気に切れる）、RT でアクセル・LT でブレーキ（踏んだ量に比例）。パッドのときは、キー向けの「なめらか」（少しずつ切れる）は使いません。振動は Gamepad の振動に対応したブラウザ・パッドだけ。'));
    {
      // ボタンの割り当て（標準配置。シフトの左右と X・Y の入れ替えだけ変えられる）
      const map = [['左スティック ←→', 'ハンドル'], ['RT（右トリガー）', 'アクセル'], ['LT（左トリガー）', 'ブレーキ'], ...padButtonMap(s).filter((m) => !m.repeat).map((m) => [m.label, m.what]), ['十字キー', 'メニューの選択（←→で値を変える）'], ...PAD_RSTICK.map((m) => [m.label, m.what])];
      const box = el('div', { class: 'hint pad-map' });
      for (const [k, v] of map) box.appendChild(el('div', {}, el('b', {}, k), '：', v));
      list.appendChild(box);
    }
    {
      // 難易度のプリセット（A9）：アシスト・AI・レース規則・タイヤをまとめて入れる（第五部の失敗の重さ・週の挑戦回数はセーブごと。NEW GAME で選ぶ）
      const same = (id) => Object.entries(DIFFS[id].set).every(([k, v]) => s[k] === v);
      opt('難易度のプリセット（まとめて入れる）', () => { const id = DIFF_IDS.find(same); return id ? DIFFS[id].name : 'カスタム'; }, () => { const cur = DIFF_IDS.findIndex(same); applyDiff(s, DIFF_IDS[(cur + 1) % DIFF_IDS.length]); setAiLevel(s.aiLevel); saveSettings(s); setTimeout(build, 0); });
      list.appendChild(el('div', { class: 'hint' }, `ビギナー：${DIFFS.beginner.sub}。スタンダード：${DIFFS.standard.sub}。リアル：${DIFFS.real.sub}。※第五部の失敗の重さと週の挑戦回数は、NEW GAME で選んだ難易度（セーブごと）。${game.story ? `いまのセーブ：${diffOf(game.story).name}` : ''}`));
    }
    list.appendChild(el('div', { class: 'key-sep' }, 'AI（ライバル）'));
    opt('レース規則（本編のレース）', () => ({ off: 'オフ', std: '標準（走路外4回目・接触 +5秒）', strict: '厳格（走路外2回目から・接触 +10秒）' })[s.raceRules ?? 'std'], () => { const L = ['off', 'std', 'strict']; s.raceRules = L[(L.indexOf(s.raceRules ?? 'std') + 1) % 3]; });
    opt('AIレベル', () => AI_LEVEL_NAME[s.aiLevel || 'mid'], () => { s.aiLevel = AI_LEVELS[(AI_LEVELS.indexOf(s.aiLevel || 'mid') + 1) % AI_LEVELS.length]; setAiLevel(s.aiLevel); });
    list.appendChild(el('div', { class: 'hint' }, '初級：アクセル・ブレーキを控えめに踏み、走行ラインも揺らぐ。中級：標準。上級：サーキットで道幅をいっぱいに使うアウト・イン・アウトのライン（最小曲率ライン）で、コーナーを速く抜ける（首都高・街・峠・ニュル北コースは中級と同じ）。※次のレース・走行の開始から反映。'));
    // 処理の軽減（perf.js）：性能の低い PC 向け
    list.appendChild(el('div', { class: 'key-sep' }, '処理の軽減（動きが重いとき）'));
    {
      const cyc = (label, key, L, name) => opt(label, () => name(s[key] ?? PERF_KEYS[key]), () => { s[key] = L[(L.indexOf(s[key] ?? PERF_KEYS[key]) + 1) % L.length]; game.applyPerf(); setTimeout(build, 0); });
      opt('まとめて選ぶ', () => perfPreset(s)?.name || 'カスタム', () => { const i = PERF_PRESETS.indexOf(perfPreset(s)); Object.assign(s, PERF_PRESETS[(i + 1) % PERF_PRESETS.length].set); game.applyPerf(); setTimeout(build, 0); });
      list.appendChild(el('div', { class: 'hint' }, '標準：きれいさ優先。軽い：60fps・解像度 70%・遠くは 1.2km まで。とても軽い：30fps・解像度 55%・遠くは 600m まで・煙なし。下の項目は1つずつ変えられます。車の走り（物理）とタイムは、どれを選んでも変わりません'));
      cyc('FPS の上限', 'fpsCap', FPS_CAPS, (v) => (v ? `${v} fps` : 'なし（画面に合わせる）'));
      list.appendChild(el('div', { class: 'hint' }, '下げると、描く回数が減って発熱と負荷が下がります。速さがばらつくときは、余裕をもって保てる値に固定すると操作しやすくなります'));
      cyc('解像度', 'resScale', RES_SCALES, (v) => `${Math.round(v * 100)}%`);
      cyc('遠くの景色', 'viewDist', VIEW_DISTS, (v) => VIEW_NAMES_D[v]);
      cyc('煙・火花・タイヤの跡', 'fxLevel', FX_LEVELS, (v) => FX_NAMES[v]);
      cyc('輪郭のなめらかさ', 'antialias', [true, false], (v) => `${v ? 'ON' : 'OFF'}（次に起動したときから）`);
      list.appendChild(el('div', { class: 'hint' }, 'いちばん効くのは「解像度」です（文字や計器の細かさは変わりません）。バックミラーを消すのも効きます'));
      opt('FPS の表示', () => (s.showFps ? 'ON' : 'OFF'), () => { s.showFps = !s.showFps; game.applyPerf(); });
      const log = el('div', { class: 'hint perf-log' }, '');
      opt('固まりの記録', () => `${game.perf?.list.length || 0}回（Enter で内容を表示してコピー）`, () => { const t = (game.perf?.report() || []).join('\n'); log.textContent = t; navigator.clipboard?.writeText(t).catch(() => {}); });
      list.appendChild(log);
      list.appendChild(el('div', { class: 'hint' }, '走行中に画面が 0.12秒より長く止まったときを、理由の手がかりと一緒に残しています（ゲームを閉じると消えます。外へは送りません）。止まることが続くときは、この内容を伝えてもらえると原因を絞れます'));
    }
    list.appendChild(el('div', { class: 'key-sep' }, '画面'));
    {
      const lbl = el('span', { class: 'key-val' }, `${Math.round(s.brightness * 100)}%`);
      const range = el('input', { type: 'range', min: 0.5, max: 2, step: 0.05, value: s.brightness });
      range.oninput = () => { s.brightness = parseFloat(range.value); lbl.textContent = `${Math.round(s.brightness * 100)}%`; game.applyBrightness(); saveSettings(s); };
      const row = el('div', { class: 'key-row' }, el('span', { class: 'key-name' }, '明るさ'), el('span', {}, lbl, ' ', range));
      rows.push({ row, act: () => {}, left: () => { range.value = Math.max(0.5, s.brightness - 0.05); range.oninput(); }, right: () => { range.value = Math.min(2, s.brightness + 0.05); range.oninput(); } });
      list.appendChild(row);
    }
    {
      const STEPS = [1.0, 1.15, 1.3, 1.5, 1.7];
      const idx = () => { const v = s.hudScale || 1.3; let b = 0; STEPS.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(STEPS[b] - v)) b = i; }); return b; };
      const val = el('span', { class: 'lv-val' });
      const show = () => { val.textContent = `${['小', 'やや小', '標準', '大', '特大'][idx()]}（×${STEPS[idx()].toFixed(2).replace(/0$/, '')}）`; };
      const set = (i) => { s.hudScale = STEPS[Math.max(0, Math.min(STEPS.length - 1, i))]; show(); game.applyHudScale(); saveSettings(s); };
      const minus = el('button', { class: 'arrow', onclick: () => set(idx() - 1) }, '◀');
      const plus = el('button', { class: 'arrow', onclick: () => set(idx() + 1) }, '▶');
      const row = el('div', { class: 'key-row' }, el('span', { class: 'key-name' }, 'HUDの大きさ', el('small', { class: 'lv-note' }, 'マップ・速度・順位表示')), el('span', { class: 'lv' }, minus, val, plus));
      rows.push({ row, act: () => set((idx() + 1) % STEPS.length), left: () => set(idx() - 1), right: () => set(idx() + 1) });
      list.appendChild(row);
      show();
    }
    opt('カメラの揺れ', () => (s.camShake === false ? 'OFF' : 'ON'), () => { s.camShake = s.camShake === false; });
    list.appendChild(el('div', { class: 'hint' }, 'ON：速いとき・縁石や芝の上・壁や車に当たったときに、カメラが少し揺れます（ギャラリー視点は揺れません）。酔いやすい人は OFF に。'));
    opt('マップの向き', () => (s.mapUp === 'heading' ? '進行方向が上' : '北が上'), () => { s.mapUp = setMapUp(s.mapUp === 'heading' ? 'north' : 'heading'); });
    list.appendChild(el('div', { class: 'hint' }, '左下のマップ。走行中も「マップの向き」キー（初期値 O）で切り替えられます。拡大率は「マップの拡大率」キー（初期値 M）。'));
    const LEG = { auto: '自動（最初の20秒と拡大中だけ）', always: 'いつも出す', off: '出さない' };
    opt('マップの凡例', () => LEG[s.mapLegend || 'auto'], () => { s.mapLegend = setLegendMode({ auto: 'always', always: 'off', off: 'auto' }[s.mapLegend || 'auto']); });
    list.appendChild(el('div', { class: 'hint' }, '自動：エリアに入って最初の20秒と、マップを拡大している間だけ色の意味を出します（ほかは「凡例：M」の1行）。'));
    opt('円形のレーダー', () => (radarSetting() ? 'ON' : 'OFF'), () => { s.radar = setRadarOn(!radarSetting()); });
    list.appendChild(el('div', { class: 'hint' }, '自車のまわり約20mの車を、マップの右隣に円で出します（進行方向が上）。OFF でも、真横に車が並んでいる間は画面の左右の端が光ります（当たりそうなほど濃く、赤く）。'));
    // 本編の本文（第6段階 C5）：短縮版（初期値。台詞を残して地の文を削った本文）／全文（原作どおり）
    list.appendChild(el('div', { class: 'key-sep' }, '物語'));
    opt('本文（本編・第五部の話）', () => (s.storyText === 'full' ? '全文' : '短縮版'), () => { s.storyText = s.storyText === 'full' ? 'short' : 'full'; });
    list.appendChild(el('div', { class: 'hint' }, '短縮版（初期値）：台詞はそのまま、地の文を削った本文（約半分の長さ）。幕間の4話はあらすじ1行に、同じ場所の続きの5話は隣の話にまとめて読みます。全文：原作どおりの本文（まとめた話もつなげて読む）。本編の回想では、どちらの設定でも削った話を全文で読めます。'));
    list.appendChild(el('div', { class: 'key-sep' }, 'サウンド'));
    vol('BGM音量', 'bgm');
    vol('効果音・エンジン音量', 'se');
    const reset = el('button', { class: 'menu-item small' }, 'キー配置を初期化');
    reset.onclick = () => { s.keys = { ...DEFAULT_SETTINGS.keys }; s.keys2 = { ...DEFAULT_SETTINGS.keys2 }; s.layoutPreset = 'esdf'; saveSettings(s); build(); };
    rows.push({ row: reset, act: () => reset.onclick() });
    const back = el('button', { class: 'menu-item small' }, '戻る');
    back.onclick = () => close();
    rows.push({ row: back, act: () => close() });
    wrap.appendChild(panel('COMMON SETTING', el('div', { class: 'hint' }, '項目を選んで Enter（またはクリック）→ 割り当てたいキーを押してください。Escで戻る（パッド：十字キーで選び A で決定・B で戻る）'), list, el('div', { class: 'row-btns' }, reset, back)));
    hl();
  };

  const hl = () => { rows.forEach((r, i) => r.row.classList.toggle('sel', i === index)); rows[index]?.row.scrollIntoView?.({ block: 'nearest' }); }; // ↑↓で選んだ行が画面の外に出ないように

  const capture = (a, btn, slot = 0) => {
    btn.textContent = 'キーを押してください…';
    btn.classList.add('wait');
    game.input.capture = (code) => {
      if (code === 'Escape') { build(); return; }
      if (code === 'Backspace' && slot === 1) { s.keys2[a.id] = ''; saveSettings(s); build(); return; }
      const c = conflict(code, a.id, slot);
      if (c) slotMap(c.slot)[c.id] = slotMap(slot)[a.id] || ''; // 入れ替え
      slotMap(slot)[a.id] = code;
      saveSettings(s);
      build();
    };
  };

  const off = game.input.onKey((e) => {
    if (!wrap.isConnected || game.input.capture) return;
    if (e.code === 'ArrowDown') { index = (index + 1) % rows.length; hl(); }
    else if (e.code === 'ArrowUp') { index = (index - 1 + rows.length) % rows.length; hl(); }
    else if (e.code === 'ArrowLeft') rows[index].left?.();
    else if (e.code === 'ArrowRight') rows[index].right?.();
    else if (e.code === 'Enter') { setTimeout(() => rows[index].act(), 0); }
    else if (e.code === 'Escape') close();
  });

  const close = () => { off(); game.input.capture = null; wrap.remove(); game.mode?.session?.applySettings?.(); onClose && onClose(); };
  build();
  game.ui.appendChild(wrap);
  return close;
}
