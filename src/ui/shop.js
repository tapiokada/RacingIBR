// チューニングショップ（パーツ交換・購入・売却）
import { el, panel, hoverAllowed } from './ui.js';
import { CATEGORIES, PARTS, PART_BY_ID, CATEGORY_NAME, RANK_STARS, partFits } from '../data/parts.js';
import { buildSpec, tireSize, limitText, suspText } from '../physics/spec.js';
import { freeCount, addPart, activeCar, fmtMoney } from '../save.js';
import { CARS } from '../data/cars.js';
import { dealerStock, dealerBuy, tradeInQuote, tradeInPrice, tradeBlock, tradeIn, TRADE_RATE, MARKET } from '../data/dealer.js';
import { powerGraph } from './graph.js';
import { CarPreview } from './carPreview.js';

export function sellPrice(p) {
  return p.price ? Math.round(p.price * 0.5) : p.rank * 90000;
}

// 今の車にパーツ p を付けたときの差分（B3）。fits=false は付かない（エンジンの型が違う）
export function partDelta(car, p) {
  const engId = car.equipped.engine || CARS[car.carId].stock.engine;
  if (!partFits(p, p.cat === 'engine' ? p.id : engId)) return { fits: false };
  const a = buildSpec(car.carId, car.equipped, car.setup || null);
  const eq = { ...car.equipped, [p.cat]: p.id };
  if (p.cat === 'engine' && eq.piston && !partFits(PART_BY_ID[eq.piston], p.id)) eq.piston = null;
  const b = buildSpec(car.carId, eq, car.setup || null);
  // 数値に出ないパーツは理由を添える（低-8）：NA にインタークーラー、ギア比（加速と最高速の配分）。
  // 足回り・ブレーキは一言（B3）：ブレーキは 100→0km/h の停止距離の目安、サスペンションは応答とロール
  const noEffect = p.cat === 'intercooler' && !(b.boostMax > 0); // 付けても何も変わらない（B3：暗くして、買う前に確認）
  const note = noEffect ? 'ターボが無いので効かない（先にタービンを）'
    : p.cat === 'transmission' ? `ギア比が変わる（${b.trans?.close < 1 ? 'クロス：加速寄り・最高速は下がる' : '純正の配分'}${p.custom ? '。LSD のイニシャル・加速・減速も調整できる' : ''}）`
    : p.cat === 'brake' ? `100→0km/h 停止距離 ${stopDist(a).toFixed(1)}→${stopDist(b).toFixed(1)}m（目安）・熱に${b.brakeHeat.pad.fade > a.brakeHeat.pad.fade ? '強くなる' : b.brakeHeat.pad.fade < a.brakeHeat.pad.fade ? '弱くなる' : '同じ'}`
    : p.cat === 'suspension' ? susNote(a, b) : null;
  return { fits: true, same: car.equipped[p.cat] === p.id, ps: b.maxPowerPS - a.maxPowerPS, kg: b.mass - a.mass, mu: b.mu - a.mu, rating: b.rating - a.rating, note, noEffect, a, b };
}
// 100→0km/h の停止距離の目安[m]（B3）：減速度＝グリップ（μ）とブレーキの効き（制動トルク÷車重）の小さいほう、ABS の効率 92%
export function stopDist(spec) {
  const v = 100 / 3.6, dec = 9.81 * Math.min(spec.mu, spec.brakeTorque / (spec.mass * 3.4)) * 0.92;
  return (v * v) / (2 * dec);
}
// サスペンションの一言（B3）：応答（荷重移動の時定数）と、車高（重心）・ロール
function susNote(a, b) {
  const t = `応答 ${a.loadTau.toFixed(3)}→${b.loadTau.toFixed(3)}秒`;
  const lat = b.sus.latG - a.sus.latG, roll = (b.sus.rollFront || 0) - (a.sus.rollFront || 0);
  return `${t}（${b.loadTau < a.loadTau ? '切り返しが速い' : b.loadTau > a.loadTau ? 'おだやか' : '同じ'}）・コーナーの限界 ${lat >= 0 ? '+' : '−'}${Math.abs(lat * 100).toFixed(1)}%${roll < 0 ? '・前のロールが減る（曲がりやすい）' : ''}`;
}
const sgn = (v, d = 0) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(d);
export function deltaText(d) {
  if (!d.fits) return '今の車には付きません（エンジンの型が違う）';
  if (d.same) return '装着中';
  const out = [];
  if (Math.abs(d.ps) >= 0.5) out.push(`${sgn(d.ps)}PS`);
  if (Math.abs(d.kg) >= 0.5) out.push(`${sgn(d.kg)}kg`);
  if (Math.abs(d.mu) >= 0.005) out.push(`グリップ${sgn(d.mu, 2)}`);
  out.push(`戦闘力${sgn(d.rating)}`);
  if (d.note) out.push(d.note);
  return `今の車に付けると：${out.join('・')}`;
}
// 中古車の相場（B18）：全車種（MARKET）の「純正の戦闘力 → 相場の中央（下限と上限の幾何平均）」を対数で回帰する。
// コレクター印の車（人気・希少さの値段）が回帰を引っぱらないよう、相場の 1.6倍を超える車種を外して3回かけ直す（ロバスト回帰）。
// 店に並んだ顔ぶれに左右されないよう、印は車種ごとに決める（相場の中央が回帰の COLLECTOR_K 倍以上）
export const COLLECTOR_K = 2.0;
let _fit = null;
export function marketFit() {
  if (_fit) return _fit;
  const pts = Object.entries(MARKET).filter(([id]) => CARS[id]).map(([id, m]) => ({ id, r: buildSpec(id, { ...CARS[id].stock }).rating, p: Math.sqrt(m.low * m.high) }));
  let use = pts, A = 0, B = 0;
  for (let it = 0; it < 3; it++) {
    const n = use.length, mx = use.reduce((a, q) => a + q.r, 0) / n, my = use.reduce((a, q) => a + Math.log(q.p), 0) / n;
    B = use.reduce((a, q) => a + (q.r - mx) * (Math.log(q.p) - my), 0) / use.reduce((a, q) => a + (q.r - mx) ** 2, 0); A = my - B * mx;
    use = pts.filter((q) => q.p / Math.exp(A + B * q.r) < 1.6);
  }
  const expect = (rating) => Math.exp(A + B * rating);
  const ratio = Object.fromEntries(pts.map((q) => [q.id, q.p / expect(q.r)]));
  return (_fit = { A, B, expect, ratio });
}
// その車種がコレクター価格か（相場の中央が、戦闘力から見た相場の COLLECTOR_K 倍以上）
export const isCollector = (carId) => (marketFit().ratio[carId] || 0) >= COLLECTOR_K;
// 予算内で最強（B18）：買える（所持金以内・在庫あり）車のうち、戦闘力がいちばん高い1台
export function bestInBudget(listings, money) {
  let best = null;
  for (const L of listings) if (L.left > 0 && L.price <= money && (!best || L.rating > best.rating || (L.rating === best.rating && L.price < best.price))) best = L;
  return best;
}
export const BUY_CONFIRM = 500000; // これ以上のパーツは確認してから買う

export function specSummary(spec) {
  return [
    ['最高出力', `${spec.maxPowerPS.toFixed(0)} PS / ${spec.maxPowerRpm} rpm`],
    ['最大トルク', `${spec.maxTorque.toFixed(0)} N·m / ${spec.maxTorqueRpm} rpm`],
    ['車両重量', `${spec.mass.toFixed(0)} kg`],
    ['パワーウェイトレシオ', `${spec.pwr.toFixed(2)} kg/PS`],
    ['グリップ', spec.mu.toFixed(2)],
    ['タイヤサイズ', tireSize(spec)],
    ['限界特性（純正）', limitText(spec.carId)],
    ['足回り（前／後）', suspText(spec.carId)],
    ['ダウンフォース係数', (spec.clF + spec.clR).toFixed(2)],
    ['レブリミット', `${spec.redline} rpm`],
    ['100→0km/h 停止距離（目安）', `${stopDist(spec).toFixed(1)} m`],
    ['戦闘力', String(spec.rating)],
  ];
}

// opts.tab：最初に開くタブ（equip・buy・sell・car）
// opts.free：PRACTICE・ARCADE のフルチューン（全パーツから無料で選べる。パーツ交換のタブだけ）。opts.title：見出し
export function openShop(game, state, area, onClose, opts = {}) {
  if (typeof area === 'function') { onClose = area; area = null; }
  const shopId = area || 'west';
  const wrap = el('div', { class: 'screen shop' });
  let tab = opts.tab || 'equip';
  let affordOnly = false; // 中古車：買える車だけ（B18。A キー／パッド Y）
  let carSort = 'none'; // 中古車の並べ替え（B18。S キー）：none 入荷順 / rating 戦闘力 / value 戦闘力あたりの価格
  let index = 0;
  let buyCat = null; // パーツ購入で見ている種類（CATEGORIES の id。'all'：すべて）
  let shown = null; // 前に組み立てた一覧（同じ一覧を組み直したときは、スクロールの位置を戻す）
  let rows = [];
  let confirmId = null; // 高額パーツの購入確認中の id
  const car = activeCar(state);
  const free = !!opts.free;

  const options = (cat) => {
    const c = CATEGORIES.find((x) => x.id === cat);
    const engId = car.equipped.engine || CARS[car.carId].stock.engine;
    const ids = PARTS.filter((p) => p.cat === cat && partFits(p, engId) && (opts.free || p.free || freeCount(state, p.id) > 0 || car.equipped[cat] === p.id)).map((p) => p.id); // 純正ホイール・純正幅はいつでも戻せる
    if (!c.required) ids.unshift(null);
    return ids;
  };

  const statsBox = (spec, base) => {
    const box = el('div', { class: 'stats' });
    const a = specSummary(spec), b = base ? specSummary(base) : null;
    a.forEach(([k, v], i) => {
      const diff = b && b[i][1] !== v;
      box.appendChild(el('div', { class: 'stat' + (diff ? ' diff' : '') }, el('span', {}, k), el('b', {}, v)));
    });
    return box;
  };

  // パーツ購入：★5フルカスタマイズパーツは榛名山のショップだけで扱う。種類ごとに 1 画面（以前は 46 種を縦に並べ、長いスクロールが要った）
  const buyable = PARTS.filter((x) => x.price && (!x.custom || area === 'haruna'));
  const buyCats = [...CATEGORIES.filter((c) => buyable.some((p) => p.cat === c.id)).map((c) => c.id), 'all'];
  buyCat = buyCats[0];
  const setCat = (id, last = false) => { buyCat = id; confirmId = null; index = last ? buyable.filter((p) => p.cat === id).length - 1 : 0; game.audio.beep(660, 0.04, 0.08); build(); };
  const stepCat = (d, last) => setCat(buyCats[(buyCats.indexOf(buyCat) + d + buyCats.length) % buyCats.length], last);

  const build = () => {
    const view = `${tab}:${tab === 'buy' ? buyCat : tab === 'car' ? `${carSort}${affordOnly}` : ''}`;
    const keep = view === shown ? ['.part-list', '.panel'].map((q) => wrap.querySelector(q)?.scrollTop || 0) : [0, 0];
    shown = view;
    wrap.innerHTML = '';
    rows = []; sideKey = null;
    const spec = buildSpec(car.carId, car.equipped, car.setup || null);
    const tabs = el('div', { class: 'tabs' },
      ...[['equip', 'パーツ交換'], ['buy', 'パーツ購入'], ['sell', 'パーツ売却'], ['car', '中古車']].filter(([id]) => !free || id === 'equip').map(([id, name]) =>
        el('button', { class: 'tab' + (tab === id ? ' on' : ''), onclick: () => { tab = id; index = 0; build(); } }, name)));
    const list = el('div', { class: 'part-list' });
    if (tab === 'equip') {
      for (const c of CATEGORIES) {
        const opts = options(c.id);
        const cur = car.equipped[c.id] ?? (c.id === 'wheel' ? 'wh_stock' : c.id === 'tirewidth' ? 'tw_stock' : null);
        const p = cur ? PART_BY_ID[cur] : null;
        const shift = (d) => {
          const i = opts.indexOf(cur);
          const next = opts[(i + d + opts.length) % opts.length];
          car.equipped[c.id] = next;
          // エンジンを載せ替えて、ピストン・ローターが合わなくなったら外す（パーツは手元に残る）
          if (c.id === 'engine' && car.equipped.piston && !partFits(PART_BY_ID[car.equipped.piston], next)) car.equipped.piston = null;
          game.audio.beep(720, 0.04, 0.08);
          build();
        };
        // 装着中のパーツの、純正（このカテゴリだけ純正に戻した仕様）との差（B3）
        const st0 = CARS[car.carId].stock[c.id] ?? null, isStock = (cur || null) === st0 || (!st0 && !cur) || /_stock$/.test(cur || '');
        let dTxt = '';
        if (!isStock) {
          const b0 = buildSpec(car.carId, { ...car.equipped, [c.id]: st0 }, car.setup || null);
          const o = [];
          if (Math.abs(spec.maxPowerPS - b0.maxPowerPS) >= 0.5) o.push(`${sgn(spec.maxPowerPS - b0.maxPowerPS)}PS`);
          if (Math.abs(spec.mass - b0.mass) >= 0.5) o.push(`${sgn(spec.mass - b0.mass)}kg`);
          if (Math.abs(spec.mu - b0.mu) >= 0.005) o.push(`グリップ${sgn(spec.mu - b0.mu, 2)}`);
          if (c.id === 'brake') o.push(`停止距離 ${sgn(stopDist(spec) - stopDist(b0), 1)}m`);
          if (c.id === 'suspension') o.push(`応答 ${b0.loadTau.toFixed(3)}→${spec.loadTau.toFixed(3)}秒`);
          if (c.id === 'intercooler' && !(spec.boostMax > 0)) o.push('ターボが無いので効かない');
          o.push(`戦闘力${sgn(spec.rating - b0.rating)}`);
          dTxt = `純正比：${o.join('・')}`;
        }
        const row = el('div', { class: 'part-row' },
          el('span', { class: 'cat' }, c.name),
          el('button', { class: 'arrow', onclick: () => shift(-1) }, '◀'),
          el('span', { class: 'pname' }, p ? p.name : '（なし）', el('small', {}, p ? `　${RANK_STARS(p.rank)}　${p.desc}` : ''), dTxt ? el('small', { class: 'delta' + (/効かない/.test(dTxt) ? ' nofit' : '') }, `　${dTxt}`) : null),
          el('button', { class: 'arrow', onclick: () => shift(1) }, '▶'),
          el('span', { class: 'cnt' }, `${opts.length - (c.required ? 0 : 1)}種${free ? '' : '所持'}`));
        rows.push({ row, left: () => shift(-1), right: () => shift(1), act: () => shift(1) });
        list.appendChild(row);
      }
    } else if (tab === 'buy') {
      for (const p of buyable.filter((x) => buyCat === 'all' || x.cat === buyCat)) {
        const d = partDelta(car, p);
        const can = state.money >= p.price;
        const buy = () => {
          if (state.money < p.price) { game.audio.beep(220, 0.12, 0.1); return; }
          // 50万円以上と、今の車には効かないパーツ（B3：NA のインタークーラーなど）は確認（もう一度 Enter／クリック）
          if ((p.price >= BUY_CONFIRM || d.noEffect || !d.fits) && confirmId !== p.id) { confirmId = p.id; game.audio.beep(520, 0.06, 0.1); build(); return; }
          confirmId = null;
          state.money -= p.price; addPart(state, p.id); game.audio.beep(1200, 0.08, 0.12); build();
        };
        const ask = confirmId === p.id;
        const row = el('div', { class: 'part-row' + (can && d.fits && !d.noEffect ? '' : ' dim') + (d.noEffect ? ' noeffect' : '') },
          buyCat === 'all' ? el('span', { class: 'cat' }, CATEGORY_NAME[p.cat]) : null,
          el('span', { class: 'pname' }, p.name, el('small', {}, `${RANK_STARS(p.rank)}　${p.desc}`), el('small', { class: 'delta' + (d.fits ? '' : ' nofit') }, deltaText(d))),
          el('span', { class: 'cnt' }, `所持 ${state.owned[p.id] || 0}`),
          el('button', { class: 'buy' + (ask ? ' ask' : ''), onclick: buy }, ask ? (d.noEffect || !d.fits ? `今の車には効きません。買う？（もう一度）` : `${fmtMoney(p.price)} 買う？（もう一度）`) : fmtMoney(p.price)));
        rows.push({ row, act: buy, part: p, d });
        row.addEventListener('mouseenter', () => { if (!hoverAllowed()) return; index = rows.findIndex((x) => x.row === row); hl(); });
        list.appendChild(row);
      }
    } else if (tab === 'car') {
      // 中古車店：入店時期（バトル2回ごと）で在庫・色・走行距離が入れ替わる。スペシャルカーは別枠
      const stock = dealerStock(shopId, state);
      const swatch = (c) => { const i = el('i', { class: 'swatch' }); i.style.background = `#${c.toString(16).padStart(6, '0')}`; return i; };
      // 戦闘力と、戦闘力あたりの価格（B18）。コレクター印は全車種の相場の回帰で車種ごとに決める（marketFit）
      const all = [stock.special, ...stock.cars].filter(Boolean);
      const fit = marketFit();
      for (const L of all) { L.rating = buildSpec(L.carId, L.equipped).rating; L.per = L.price / Math.max(1, L.rating); L.vsMarket = L.price / fit.expect(L.rating); }
      const best = bestInBudget(all, state.money); // 予算内で最強（B18）
      const row = (L) => {
        const c = CARS[L.carId];
        const collector = isCollector(L.carId);
        const can = state.money >= L.price && L.left > 0;
        const buy = () => {
          if (L.left <= 0 || state.money < L.price) { game.audio.beep(220, 0.12, 0.1); return; }
          state.money -= L.price;
          for (const pid of Object.values(L.equipped)) if (pid) addPart(state, pid);
          state.garage.push({ carId: L.carId, color: L.color, colorName: L.colorName, year: L.year, km: L.km, equipped: { ...L.equipped }, setup: null });
          dealerBuy(state, L);
          game.audio.beep(1200, 0.08, 0.12);
          build();
        };
        const sp = buildSpec(L.carId, L.equipped);
        const extra = L.special ? `　★${L.special}：${L.extras.map((pid) => PART_BY_ID[pid].name).join('・')}（パーツ定価 ${fmtMoney(L.partsValue)}相当）` : '';
        const r = el('div', { class: 'part-row car-row' + (can ? '' : ' dim') + (L.special ? ' special' : '') },
          el('span', { class: 'cat' }, swatch(L.color), ` ${L.colorName}`),
          el('span', { class: 'pname' }, `${c.name}　${L.year}年式　${L.km.toLocaleString('ja-JP')}km`, L === best ? el('b', { class: 'best-budget' }, '　予算内で最強') : null, collector ? el('b', { class: 'collector' }, '　コレクター価格') : null, el('small', {}, `　${c.ref}　${sp.maxPowerPS.toFixed(0)}PS・${c.driveName || c.drive}・${sp.mass.toFixed(0)}kg　戦闘力 ${L.rating}（戦闘力1あたり ${(L.per / 10000).toFixed(1)}万円・同じ戦闘力の相場の ${L.vsMarket.toFixed(1)}倍）${collector ? '　※性能に比べて値段が高い（人気・希少さの値段）' : ''}${extra}`)),
          el('span', { class: 'cnt' }, L.left > 0 ? `在庫 ${L.left}台` : 'SOLD OUT'),
          el('button', { class: 'buy', onclick: buy }, fmtMoney(L.price)));
        rows.push({ row: r, act: buy, preview: L });
        r.addEventListener('mouseenter', () => { if (!hoverAllowed()) return; index = rows.findIndex((x) => x.row === r); hl(); });
        return r;
      };
      list.appendChild(el('div', { class: 'key-sep' }, `入荷 第${stock.period + 1}期（バトル2回ごとに入れ替え）`));
      if (stock.special) {
        list.appendChild(el('div', { class: 'key-sep special-sep' }, 'SPECIAL CAR — チューニングパーツ付きの特選車'));
        list.appendChild(row(stock.special));
      }
      const SORT_NAME = { none: '入荷順', rating: '戦闘力の高い順', value: '戦闘力あたりの安い順' };
      list.appendChild(el('div', { class: 'key-sep' }, '在庫車（純正）　',
        el('button', { class: 'mini-btn', onclick: () => { const L2 = ['none', 'rating', 'value']; carSort = L2[(L2.indexOf(carSort) + 1) % 3]; index = 0; build(); } }, `並べ替え：${SORT_NAME[carSort]}（${game.input.hintFor('S', 'X')}）`), '　',
        el('button', { class: 'mini-btn' + (affordOnly ? ' on' : ''), onclick: () => { affordOnly = !affordOnly; index = 0; build(); } }, `${affordOnly ? '買える車だけ' : 'すべての車'}（${game.input.hintFor('A', 'Y')}）`)));
      const cars = stock.cars.filter((L) => !affordOnly || (L.price <= state.money && L.left > 0));
      if (!cars.length) list.appendChild(el('div', { class: 'hint' }, affordOnly ? '所持金で買える在庫車はありません' : '在庫がありません'));
      if (carSort === 'rating') cars.sort((a, b) => b.rating - a.rating); else if (carSort === 'value') cars.sort((a, b) => a.per - b.per);
      for (const L of cars) list.appendChild(row(L));
      list.appendChild(el('div', { class: 'hint' }, '価格は実際の中古車相場（年式・走行距離で変動）を参考にしています。購入した車はパーツ付きでガレージに入り、乗り換えはポーズメニューの「ガレージ」から。'));
      // 手持ちの車の下取り（B10）：相場の60%。付けているチューニングパーツは外して手元に残す
      list.appendChild(el('div', { class: 'key-sep' }, `手持ちの車を売る（下取り：相場の${Math.round(TRADE_RATE * 100)}%。チューニングパーツは外して手元に残す。純正パーツは予備も含めて車といっしょに引き取り）`));
      state.garage.forEach((G, i) => {
        const why = tradeBlock(state, i), q = tradeInQuote(state, i), price = q.price, ask = confirmId === `car${i}`; // 手元に無い純正パーツの売値は引く（第5段階 #3）
        const sell = () => {
          if (why) { game.audio.beep(220, 0.12, 0.1); return; }
          if (!ask) { confirmId = `car${i}`; game.audio.beep(520, 0.06, 0.1); build(); return; }
          confirmId = null; tradeIn(state, i); game.audio.beep(900, 0.08, 0.12); build();
        };
        const r = el('div', { class: 'part-row' + (why ? ' dim' : '') },
          el('span', { class: 'cat' }, G.colorName || ''),
          el('span', { class: 'pname' }, `${CARS[G.carId].name}${G.year ? `　${G.year}年式` : ''}　${Math.round(G.km || 0).toLocaleString('ja-JP')}km`, el('small', {}, why ? `　売れない：${why}` : q.deduct ? `　純正パーツ ${q.missing.length}点が手元に無い分 −${fmtMoney(q.deduct)}` : '')),
          el('span', { class: 'cnt' }, i === state.active ? '乗車中' : ''),
          el('button', { class: 'buy' + (ask ? ' ask' : ''), onclick: sell }, ask ? `${fmtMoney(price)} で売る？（もう一度）` : `売却 ${fmtMoney(price)}`));
        rows.push({ row: r, act: sell });
        list.appendChild(r);
      });
    } else {
      const sellable = PARTS.filter((p) => !p.free && freeCount(state, p.id) > 0);
      if (!sellable.length) list.appendChild(el('div', { class: 'hint' }, '売却できる（未装着の）パーツはありません'));
      for (const p of sellable) {
        const sell = () => {
          if (freeCount(state, p.id) <= 0) return;
          state.owned[p.id] -= 1; state.money += sellPrice(p); game.audio.beep(900, 0.08, 0.12); build();
        };
        const row = el('div', { class: 'part-row' },
          el('span', { class: 'cat' }, CATEGORY_NAME[p.cat]),
          el('span', { class: 'pname' }, p.name, el('small', {}, `　${RANK_STARS(p.rank)}`)),
          el('span', { class: 'cnt' }, `未装着 ${freeCount(state, p.id)}`),
          el('button', { class: 'buy', onclick: sell }, '売却 ' + fmtMoney(sellPrice(p))));
        rows.push({ row, act: sell });
        list.appendChild(row);
      }
    }
    const close = el('button', { class: 'menu-item small' }, free ? '決定（セッティングへ）' : 'ショップを出る');
    close.onclick = () => done();
    index = Math.min(index, rows.length - 1);
    wrap.appendChild(panel(opts.title || `TUNE SHOP — ${CARS[car.carId].name}`,
      el('div', { class: 'shop-head' }, el('span', {}, free ? '全パーツから自由に装着（無料）' : `所持金 ${fmtMoney(state.money)}`), el('span', { class: 'hint' }, game.input.hintFor(free ? '↑↓:選択　←→:パーツ変更　Esc/決定:セッティングへ' : 'Tab:タブ切替　↑↓:選択　←→:種類・パーツの切替　Enter:購入/売却　Esc:出る',
        free ? '十字↑↓:選択　十字←→:パーツ変更　B:セッティングへ' : 'LB/RB:タブ切替　十字↑↓:選択　十字←→:種類・パーツの切替　A:購入/売却　B:出る'))),
      tabs,
      el('div', { class: 'shop-body' + (tab === 'buy' ? ' buy-body' : '') }, tab === 'buy' ? catNav() : null, list, (side = tab === 'car' ? el('div', { class: 'shop-side' }, previewBox()) : el('div', { class: 'shop-side' }))),
      close));
    // 値段・売却のボタンや行を押したら、その行を選んだ状態にする（組み直した後もカーソルがそこに残る）
    rows.forEach((r, i) => r.row.addEventListener('click', () => { index = i; }, true));
    hl();
    if (wrap.isConnected) ['.part-list', '.panel'].forEach((q, i) => { const e = wrap.querySelector(q); if (e) e.scrollTop = keep[i]; });
  };
  // パーツ購入の左の欄：種類の一覧（いま付けているパーツの ★ も出す）
  const catNav = () => el('div', { class: 'cat-nav' }, ...buyCats.map((id) => {
    const cur = id !== 'all' && PART_BY_ID[car.equipped[id]];
    return el('button', { class: 'cat-btn' + (id === buyCat ? ' on' : ''), onclick: () => setCat(id) }, el('span', {}, id === 'all' ? 'すべて' : CATEGORY_NAME[id].replace(/（.*/, '')), cur && !cur.free ? el('small', {}, `★${cur.rank}`) : null);
  }));
  // 右の欄（数値・出力グラフ）：パーツ購入では選んだパーツを今の車に付けた仕様を重ねる（B3：変わった値を色付き、点線は今の車）。
  // パーツ交換・売却では今の仕様（点線は純正）
  let side = null, sideKey = null;
  const sideFill = () => {
    if (!side || tab === 'car') return;
    const r = rows[index], cur = buildSpec(car.carId, car.equipped, car.setup || null);
    const pick = tab === 'buy' && r?.d?.fits && !r.d.same ? r : null;
    const key = `${tab}:${pick ? pick.part.id : ''}:${JSON.stringify(car.equipped)}`;
    if (key === sideKey) return;
    sideKey = key;
    side.innerHTML = '';
    if (pick) {
      side.appendChild(el('div', { class: 'key-sep side-pick' }, `${pick.part.name} を付けると（色付き：変わる値）`));
      side.appendChild(statsBox(pick.d.b, cur));
      side.appendChild(el('div', { class: 'key-sep' }, 'パワー・トルク曲線（実線：付けたあと／点線：今の車）'));
      side.appendChild(powerGraph(pick.d.b, cur, { w: 330, h: 170, baseLabel: '今の車' }));
    } else {
      const stock = buildSpec(car.carId, CARS[car.carId].stock);
      side.appendChild(el('div', { class: 'key-sep' }, tab === 'buy' ? '今の車（パーツを選ぶと、付けたあとの仕様を表示）' : '今の車（色付き：純正と違う値）'));
      side.appendChild(statsBox(cur, stock));
      side.appendChild(el('div', { class: 'key-sep' }, 'パワー・トルク曲線（点線：純正）'));
      side.appendChild(powerGraph(cur, stock, { w: 330, h: 170 }));
    }
  };

  // 中古車：選択中の車を3Dで表示
  let preview = null, previewInfo = null;
  const previewBox = () => {
    if (!preview) preview = new CarPreview(330, 200);
    previewInfo = el('div', { class: 'stats preview-info' });
    return el('div', {}, el('div', { class: 'key-sep' }, '選択中の車'), preview.canvas, previewInfo);
  };
  const showPreview = () => {
    const L = rows[index]?.preview;
    if (!preview || !L) return;
    preview.show(L.carId, L.color, L.equipped);
    const c = CARS[L.carId], sp = buildSpec(L.carId, L.equipped);
    previewInfo.innerHTML = '';
    for (const [k, v] of [['車種', `${c.name}（${c.ref}）`], ['年式・走行', `${L.year}年式　${L.km.toLocaleString('ja-JP')}km`], ['色', L.colorName], ['性能', `${sp.maxPowerPS.toFixed(0)}PS・${sp.mass.toFixed(0)}kg・${c.driveName || c.drive}　戦闘力 ${sp.rating}`], ['価格', fmtMoney(L.price)]])
      previewInfo.appendChild(el('div', { class: 'stat' }, el('span', {}, k), el('b', {}, v)));
  };
  const hl = () => { rows.forEach((r, i) => r.row.classList.toggle('sel', i === index)); showPreview(); sideFill(); };

  const off = game.input.onKey((e) => {
    if (!wrap.isConnected) return;
    // タブ：Tab（Shift+Tab で前）／パッドの RB・LB
    if ((e.code === 'Tab' || e.code === 'PadRB' || e.code === 'PadLB') && !free) { const order = ['equip', 'buy', 'sell', 'car'], d = e.code === 'PadLB' || (e.code === 'Tab' && e.shiftKey) ? -1 : 1; tab = order[(order.indexOf(tab) + d + 4) % 4]; index = 0; build(); }
    // 種類の最後のパーツで ↓・最初のパーツで ↑：隣の種類へ続く
    else if (tab === 'buy' && buyCat !== 'all' && e.code === 'ArrowDown' && index === rows.length - 1) stepCat(1);
    else if (tab === 'buy' && buyCat !== 'all' && e.code === 'ArrowUp' && index === 0) stepCat(-1, buyCats[(buyCats.indexOf(buyCat) - 1 + buyCats.length) % buyCats.length] !== 'all');
    else if (e.code === 'ArrowDown' && rows.length) { if (confirmId) { confirmId = null; build(); } index = (index + 1) % rows.length; hl(); rows[index].row.scrollIntoView({ block: 'nearest' }); }
    else if (e.code === 'ArrowUp' && rows.length) { if (confirmId) { confirmId = null; build(); } index = (index - 1 + rows.length) % rows.length; hl(); rows[index].row.scrollIntoView({ block: 'nearest' }); }
    else if (tab === 'buy' && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) stepCat(e.code === 'ArrowLeft' ? -1 : 1);
    else if (e.code === 'ArrowLeft') rows[index]?.left?.();
    else if (e.code === 'ArrowRight') rows[index]?.right?.();
    else if (e.code === 'Enter') rows[index]?.act?.();
    else if ((e.code === 'KeyA' || e.code === 'PadY') && tab === 'car') { affordOnly = !affordOnly; index = 0; build(); }
    else if ((e.code === 'KeyS' || e.code === 'PadX') && tab === 'car') { const L = ['none', 'rating', 'value']; carSort = L[(L.indexOf(carSort) + 1) % 3]; index = 0; build(); }
    else if (e.code === 'Escape') done();
  });

  const done = () => { off(); preview?.dispose(); wrap.remove(); onClose && onClose(); };
  build();
  game.ui.appendChild(wrap);
}
