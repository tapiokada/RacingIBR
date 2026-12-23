// 第6段階 遊びやすさ（M1・M3・M7）のロジックのテスト：node tools/onboard_test.mjs
import assert from 'node:assert/strict';
import { ACTIONS, DEFAULT_SETTINGS, LAYOUT_PRESETS, presetKeys, applyLayoutPreset, currentPreset, needsLayoutChoice } from '../src/input.js';
import { noteBattle, lossStreak, rivalTendency, rivalHint, sparePartGains, arcadeStrength, midGrid, HINT_STREAK, refGap } from '../src/data/hints.js';
import { newGameState, activeCar } from '../src/save.js';
import { RIVAL_BY_ID, ALL_RIVALS } from '../src/data/rivals.js';
import { rivalRating, autoRivals, ARCADE_LAYOUTS } from '../src/data/arcade.js';
import { dailyChallenge, dailyBest, dailyStreak, dayKey, DAILY_LAYOUTS } from '../src/data/daily.js';
import { CAR_IDS } from '../src/data/cars.js';

let n = 0;
const t = (name, fn) => { fn(); n++; console.log('ok', name); };

// ---- M1：操作の配置のプリセット ----
t('プリセット：全操作に主キーがあり、主・副のキーが重ならない', () => {
  for (const P of LAYOUT_PRESETS) {
    const k = presetKeys(P.id), used = [];
    for (const a of ACTIONS) { assert.ok(k.keys[a.id], `${P.id} ${a.id} 主キーなし`); used.push(k.keys[a.id]); if (k.keys2[a.id]) used.push(k.keys2[a.id]); }
    assert.equal(new Set(used).size, used.length, `${P.id} でキーが重なる`);
  }
});
t('プリセット：ESDF は今までの既定と同じ。矢印は矢印キーでアクセル', () => {
  assert.deepEqual(presetKeys('esdf').keys, DEFAULT_SETTINGS.keys);
  assert.deepEqual(presetKeys('esdf').keys2, DEFAULT_SETTINGS.keys2);
  assert.equal(presetKeys('arrows').keys.throttle, 'ArrowUp');
  assert.equal(presetKeys('arrows').keys.shiftDown, 'KeyZ');
  assert.equal(presetKeys('arrows').keys.shiftUp, 'KeyX');
  assert.equal(presetKeys('wasd').keys.left, 'KeyA');
  assert.equal(presetKeys('wasd').keys2.throttle, 'ArrowUp');
});
t('プリセット：入れると currentPreset がそれを返す。手で変えると null', () => {
  for (const P of LAYOUT_PRESETS) {
    const s = structuredClone(DEFAULT_SETTINGS);
    applyLayoutPreset(s, P.id);
    assert.equal(s.layoutPreset, P.id);
    assert.equal(currentPreset(s), P.id);
    assert.equal(s.bgm, DEFAULT_SETTINGS.bgm); // ほかの設定は変えない
  }
  const s = applyLayoutPreset(structuredClone(DEFAULT_SETTINGS), 'wasd');
  s.keys.flash = 'KeyT';
  assert.equal(currentPreset(s), null);
  assert.equal(currentPreset(structuredClone(DEFAULT_SETTINGS)), 'esdf'); // 以前の設定（印なし）は ESDF
  assert.equal(applyLayoutPreset({}, 'nope').layoutPreset, 'esdf');
});
t('初回起動の判定：localStorage が無い（node）なら出さない', () => { assert.equal(needsLayoutChoice(), false); });

// ---- M7：連敗と手がかり ----
t('連敗：負けで増え、勝ちで消え、引き分けは数えない', () => {
  const st = newGameState();
  assert.equal(noteBattle(st, 'minato', 'lose', { gap: -80.4, layout: 'speedway_f' }), 1);
  assert.equal(noteBattle(st, 'minato', 'draw'), 1);
  assert.equal(noteBattle(st, 'minato', 'lose'), 2);
  assert.equal(st.rivalStreak.minato.gap, -80); // 差が無い負けは前の差のまま
  assert.equal(st.rivalStreak.minato.layout, 'speedway_f');
  assert.equal(rivalHint(st, RIVAL_BY_ID.minato, activeCar(st)), null); // 2連敗では出さない
  assert.equal(noteBattle(st, 'minato', 'lose', { gap: -30 }), HINT_STREAK);
  const h = rivalHint(st, RIVAL_BY_ID.minato, activeCar(st));
  assert.ok(h && h.n === 3 && h.lines.length >= 4 && h.short.length >= 3);
  assert.ok(h.lines.some((l) => l.includes('参考タイム') && l.includes('最後の負けの差 30m')));
  noteBattle(st, 'minato', 'win');
  assert.equal(lossStreak(st, 'minato'), 0);
  assert.equal(rivalHint(st, RIVAL_BY_ID.minato, activeCar(st)), null);
});
t('傾向：パワーで勝る相手は直線型、車が全体に弱い相手は「走り」の助言', () => {
  const st = newGameState(), car = activeCar(st);
  assert.equal(rivalTendency(RIVAL_BY_ID.zero, car).type, 'straight');
  const h = rivalHint(st, RIVAL_BY_ID.minato, car, { force: true });
  assert.ok(h.weaker && h.lines[2].startsWith('走り'));
  // すべてのライバルで作れる（例外を出さない）
  for (const r of ALL_RIVALS) { const x = rivalHint(st, r, car, { force: true }); assert.ok(['straight', 'corner', 'balance'].includes(x.type)); }
});
t('効くパーツ：手持ちで付けていないもの。直線型にはパワー系を先に', () => {
  const st = newGameState(), car = activeCar(st);
  st.owned.muf_sport = 1; st.owned.tire_race_s = 1;
  const p = sparePartGains(st, car, 'power');
  assert.equal(p[0].part.id, 'muf_sport');
  const c = sparePartGains(st, car, 'corner');
  assert.equal(c[0].part.id, 'tire_race_s');
  car.equipped.muffler = 'muf_sport'; // 付けたら手持ちの空きは 0
  assert.ok(!sparePartGains(st, car, 'power').some((x) => x.part.id === 'muf_sport'));
  const h = rivalHint(st, RIVAL_BY_ID.zero, car, { force: true });
  assert.ok(h.lines[1].includes('手持ち'));
});
t('参考タイムとの差：自己ベストがあれば差を出す', () => {
  const st = newGameState();
  assert.equal(refGap(st, 'minato', 'nope'), null);
  st.bestTimes = { speedway_f: { time: 120 } };
  const g = refGap(st, 'minato', 'speedway_f');
  assert.ok(g.ref > 100 && Math.abs(g.diff - (120 - g.ref)) < 1e-9);
});

// ---- M3：ARCADE の強さの説明・おすすめのグリッド ----
t('強さの言葉：平均と自分の比で決まる', () => {
  assert.equal(arcadeStrength([700, 700], 700).word, '同じくらい');
  assert.equal(arcadeStrength([780, 790], 700).word, '少し強い');
  assert.equal(arcadeStrength([1000], 700).word, 'かなり強い');
  assert.equal(arcadeStrength([560], 700).word, 'かなり弱い');
  assert.equal(arcadeStrength([700], 700, 2).word, '強い'); // 上乗せ 2段 ×1.21
  const S = arcadeStrength([650, 750, 760], 700);
  assert.equal(S.over, 2); assert.equal(S.max, 760);
  assert.ok(S.text.includes('平均 戦闘力 720'));
  assert.equal(arcadeStrength([], 700).text, 'ライバルなし');
});
t('強さの言葉：実際の自動選択（Lv5）で「同じくらい」と出たときは本当に比 0.95〜1.05', () => {
  const pr = 706;
  for (let i = 0; i < 20; i++) {
    const rv = autoRivals(7, 5, pr), S = arcadeStrength(rv.map(rivalRating), pr);
    if (S.word === '同じくらい') assert.ok(S.ratio >= 0.95 && S.ratio < 1.05);
  }
});
t('おすすめのグリッド：自分が真ん中（8台なら4番手）、ライバルは戦闘力の高い順', () => {
  const rv = autoRivals(7, 5, 706), g = midGrid(rv, rivalRating);
  assert.equal(g.length, 8); assert.equal(g.indexOf('player'), 3);
  const r = g.filter((x) => x !== 'player').map(rivalRating);
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1] >= r[i]);
  assert.ok(ARCADE_LAYOUTS.length > 0);
});
// ---- M10：日替わりのチャレンジ ----
t('日替わり：同じ日は同じ組み合わせ、日によって変わる、長いコースは選ばない', () => {
  assert.deepEqual(dailyChallenge('2026-12-23'), dailyChallenge('2026-12-23'));
  const set = new Set(), cars = new Set();
  for (let d = 1; d <= 60; d++) { const c = dailyChallenge(dayKey(new Date(2027, 0, d))); set.add(c.layoutKey); cars.add(c.carId); assert.ok(DAILY_LAYOUTS.includes(c.layoutKey) && CAR_IDS.includes(c.carId)); }
  assert.ok(set.size >= 20 && cars.size >= 15, `${set.size} ${cars.size}`);
  assert.ok(!DAILY_LAYOUTS.some((k) => /haruna_full|nring_ns|nring_24h|c1_|shinkan/.test(k)));
  assert.equal(dayKey(new Date(2026, 0, 5)), '2026-01-05');
});
t('日替わり：今日のベスト（その車のノーマルだけ）と続けた日数', () => {
  const today = new Date(2026, 11, 23, 12), ch = dailyChallenge(dayKey(today));
  const at = (d, h = 12) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).toISOString();
  const recs = [
    { best: 80, carId: ch.carId, tune: 'stock', date: at(today) },
    { best: 70, carId: ch.carId, tune: 'abc', date: at(today) }, // チューンは数えない
    { best: 60, carId: 'nope', date: at(today) },
    { best: 75, carId: ch.carId, tune: 'stock', date: at(new Date(2026, 11, 1)) },
    { best: 50, carId: ch.carId, imported: true, date: at(today) },
  ];
  const B = dailyBest(recs, ch);
  assert.equal(B.today.best, 80); assert.equal(B.ever.best, 75);
  const all = {};
  for (let k = 0; k < 3; k++) { const d = new Date(2026, 11, 23 - k), c = dailyChallenge(dayKey(d)); (all[c.layoutKey] ||= []).push({ best: 90, carId: c.carId, tune: 'stock', date: at(d) }); }
  assert.equal(dailyStreak(all, today), 3);
  assert.equal(dailyStreak(all, new Date(2026, 11, 24, 9)), 3); // 今日はまだでも昨日まで続いていれば数える
  assert.equal(dailyStreak({}, today), 0);
});
console.log(`onboard_test: ${n} ok`);
