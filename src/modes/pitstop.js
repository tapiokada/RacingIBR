// サーキットレースのピットイン（RaceWeekendMode のプラクティス・予選・決勝）
// ・コースの右側のピットロード（src/data/pits.js）に入ると PIT LANE（制限速度 60km/h。超えるとアクセルを自動で戻す）
// ・自分のピットボックスに着くと自動で止まり、作業を選ぶ：タイヤ（交換しない／レーシングタイヤの種類）・給油量
//   選んでいる間はゲームを止める。作業時間 = 停止・発進 + タイヤ交換 + 給油量 ÷ 給油の速さ。その間もレースは進む
// ・作業が終わるとピットロードを出口まで走ってコースへ合流
import * as THREE from 'three';
import { el, Menu, panel } from '../ui/ui.js';
import { PIT_LIMIT_KMH, PIT_WALL_MIN, pitWorkTime, PIT_TIME, DRIVER_CHANGE_T } from '../data/pits.js';
import { PARTS, PART_BY_ID } from '../data/parts.js';
import { FUEL_PRICE } from '../data/cars.js';
import { COMPOUNDS, RaceTires, AMBIENT, StreetWear } from '../physics/racetire.js';
import { tireLife, freeCount, fmtMoney } from '../save.js';
import { tireLifeText } from './tires.js';

export { PIT_TIME, pitWorkTime } from '../data/pits.js';
const RACE_TIRES = PARTS.filter((p) => p.cat === 'tire' && p.race);

export class PitStop {
  constructor(mode) {
    this.m = mode;
    this.C = mode.path.C;
    this.pit = this.C.pit || null;
    this.state = 'none';
    this.hint = -1;
    if (!this.pit) return;
    const L = this.C.length, P = this.pit;
    this.entryEnd = P.pts[1][0]; this.exitStart = P.pts[P.pts.length - 2][0]; this.exitEnd = P.pts[P.pts.length - 1][0]; // exitStart〜exitEnd：出口の合流（制限速度なし。まだピットロードの上）
    this.boxS = P.boxes[0] + (P.boxes[1] - P.boxes[0]) * 0.55; // 自分のピットボックス（ガレージの列の中ほど）
    // ピットボックスの印（黄色い枠）
    const i = this.idx(this.boxS), out = this.C.hw[i] + this.C.runR[i];
    const lat = out - 2.2, tx = this.C.tx[i], tz = this.C.tz[i];
    const x = this.C.x[i] - tz * lat, z = this.C.z[i] + tx * lat, y = this.C.y[i];
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xffd400 });
    for (const [w, d, ox, oz] of [[0.25, 6, -2, 0], [0.25, 6, 2, 0], [4.2, 0.25, 0, -3], [4.2, 0.25, 0, 3]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(ox, 0, oz); g.add(m);
    }
    g.position.set(x, y + 0.06, z); g.rotation.y = Math.atan2(tx, tz);
    mode.game.world.scene.add(g);
    this.marker = g;
    this.L = L;
    // 制限速度：PIT LANE の間はアクセルを戻し、超えたら軽くブレーキ
    mode.session.inputFilter = (car) => {
      if (this.state !== 'lane' && this.state !== 'exit') return;
      const v = car.speed * 3.6;
      if (v > PIT_LIMIT_KMH - 1) car.input.throttle = Math.min(car.input.throttle, Math.max(0, (PIT_LIMIT_KMH - v) / 3));
      if (v > PIT_LIMIT_KMH + 3) car.input.brake = Math.max(car.input.brake, Math.min(1, (v - PIT_LIMIT_KMH) / 15));
    };
  }

  idx(s) { const L = this.C.length; let best = 0, bd = 1e9; for (let i = 0; i < this.C.n; i += 1) { const d = Math.abs((((this.C.s[i] - s) % L) + L + L / 2) % L - L / 2); if (d < bd) { bd = d; best = i; } } return best; }

  get active() { return this.state !== 'none'; }

  update(dt) {
    if (!this.pit || this.off) return;
    this.step(dt);
    // 案内（ピットロード・作業）は文字があるときだけ出す（.hud-prompt は既定で非表示）
    const pr = this.m.hud.prompt;
    pr.style.display = pr.textContent ? 'block' : 'none';
    pr.classList.toggle('pit-work', this.state === 'service');
  }

  step(dt) { // off：ゼロ（AI）が走っている間（ピットは AIPit が受け持つ）
    const m = this.m, s = m.session, car = m.P.car, C = this.C, P = this.pit;
    const q = m.path.project(car.x, car.z, this.hint); this.hint = q.i;
    const rel = q.s > this.L / 2 ? q.s - this.L : q.s;
    const d = P.dIn[q.i];
    const inLane = d >= 0 && q.lat > C.hw[q.i] + Math.max(0.5, Math.min(d, PIT_WALL_MIN) * 0.6);
    const prompt = m.hud.prompt;
    switch (this.state) {
      case 'none':
        if (inLane && rel < this.boxS - 8) { this.state = 'lane'; m.hud.flash('PIT IN', 1.2, `ピットロード 制限速度 ${PIT_LIMIT_KMH}km/h`); }
        else if (m.pitPrompt && rel > P.pts[0][0] - 300 && rel < P.pts[0][0] + 10) prompt.textContent = 'ピットイン：この先、右側のピットロードへ';
        else if (prompt.textContent.startsWith('ピットイン')) prompt.textContent = '';
        break;
      case 'lane':
        prompt.textContent = `PIT LANE　${PIT_LIMIT_KMH}km/h　ピットボックスまで ${Math.max(0, this.boxS - rel).toFixed(0)}m`;
        if (!inLane && rel < this.entryEnd + 5) { this.state = 'none'; prompt.textContent = ''; break; } // 入らずにコースへ戻った
        if (rel >= this.boxS - 1.5) { this.state = 'stopping'; s.controlsEnabled = false; this.coast = s.coastBrake; s.coastBrake = 1; }
        break;
      case 'stopping':
        prompt.textContent = 'ピットボックスで停止';
        if (car.speed < 0.4) { this.state = 'menu'; this.openMenu(); }
        break;
      case 'service':
        this.work -= dt;
        this.renderWork(prompt);
        if (this.work <= 0) this.finishService();
        break;
      case 'exit':
        prompt.textContent = `PIT LANE　${PIT_LIMIT_KMH}km/h　出口まで ${Math.max(0, this.exitStart - rel).toFixed(0)}m`;
        if (rel > this.exitStart) { this.state = 'merge'; m.hud.flash('PIT OUT', 1.0, '制限速度 解除'); }
        else if (!inLane && rel > this.boxS + 10) { this.state = 'none'; prompt.textContent = ''; m.hud.flash('PIT OUT', 1.0); }
        break;
      case 'merge': // 出口の合流：黄色の破線（ピットロードとコースの境）の右側はまだピットロード。コースに入るか、合流の所の先で終わり
        prompt.textContent = `PIT EXIT　合流まで ${Math.max(0, this.exitEnd - rel).toFixed(0)}m（黄色の破線の右はピットロード。走路外にならない）`;
        if (rel > this.exitEnd || q.lat < C.hw[q.i] - 0.5 || rel < this.exitStart - 5) { this.state = 'none'; prompt.textContent = ''; }
        break;
    }
  }

  // タイヤ：交換しない／レーシングタイヤ（ストーリーは持っている種類だけ。ARCADE はすべて）
  tireOptions() {
    const m = this.m, mine = m.mine, st = m.game.story, arcade = !!(m.wk.arcade || m.wk.license); // ライセンス試験も無料・全種類
    const cur = PART_BY_ID[mine.equipped.tire], rt = m.P.car.rt, sw = !rt && m.P.car.sw;
    const opts = [{ id: null, label: '交換しない', sub: rt && rt.compound === 'wet' ? `${COMPOUNDS.wet.name}　残り ${tireLifeText(rt.life)}` : cur.race ? `${cur.name}　残り ${tireLifeText(tireLife(mine, cur.id))}` : sw ? `${cur.name}　残り ${tireLifeText(sw.life)}` : cur.name }];
    // ストリートタイヤの摩耗（耐久・ARCADE の摩耗 ON）：同じ銘柄の新品に（ストーリーはパーツショップの値段の半額＝サーキットのタイヤ屋のレース特価）
    if (sw) { const cost = arcade ? 0 : Math.round((cur.price || 0) / 2 / 1000) * 1000; opts.push({ id: 'street', street: true, name: cur.name, label: `${cur.name}（新品）に交換`, sub: `いまと同じ銘柄　${cost ? fmtMoney(cost) : '無料'}`, cost }); }
    for (const p of RACE_TIRES) {
      // レーシング仕様の 86（wk.raceCar）：どのコンパウンドもカルマのチームが用意している
      const have = arcade || m.wk.raceCar || mine.equipped.tire === p.id || (st && freeCount(st, p.id) > 0);
      const cost = arcade ? 0 : p.setPrice;
      opts.push({ id: p.id, label: `${COMPOUNDS[p.race].name}（新品）に交換`, sub: have ? `${p.desc}　${cost ? fmtMoney(cost) : '無料'}` : '持っていません（パーツショップで購入）', disabled: !have, cost });
    }
    // ライセンス試験の雨のレース：ウェットタイヤ（パーツではなくコンパウンドだけ）
    if (m.pitWet) opts.push({ id: 'wet', compound: 'wet', label: `${COMPOUNDS.wet.name}（新品）に交換`, sub: '雨用。濡れた路面でグリップが高い。乾いた路面では遅く、減りが速い', cost: 0 });
    return opts;
  }

  openMenu() {
    const m = this.m, g = m.game;
    m.paused = true; // 選んでいる間は止める
    const close = () => { g.input.pressed.clear(); menu && menu.destroy(); dlg.remove(); };
    let menu = null;
    const box = panel('ピットイン — タイヤ', el('div', { class: 'hint' }, '交換するタイヤを選んでください（選んでいる間はレースが止まります）'));
    const dlg = el('div', { class: 'screen dialog' }, box);
    const pickTire = (opt) => { close(); this.fuelMenu(opt); };
    menu = new Menu(g, this.tireOptions().map((o) => ({ label: o.label, sub: o.sub, disabled: o.disabled, action: () => pickTire(o) })));
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
  }

  fuelMenu(tire) {
    const m = this.m, g = m.game, f = m.P.car.fuel, st = m.game.story, arcade = !!(m.wk.arcade || m.wk.license); // ライセンス試験も無料・全種類
    const room = f ? Math.max(0, f.tank - f.liters) : 0;
    const amounts = [0];
    for (const a of [5, 10, 15, 20, 30, 40, 50, 60, 80]) if (a < room - 0.5) amounts.push(a);
    if (room >= 0.5) amounts.push(Math.round(room * 10) / 10);
    const tCost = tire ? tire.cost || 0 : 0;
    const fuelCost = (l) => (arcade ? 0 : Math.round(l * FUEL_PRICE));
    const money = st && !arcade ? st.money : Infinity;
    const box = panel('ピットイン — 給油', el('div', { class: 'hint' }, `燃料 ${f ? f.liters.toFixed(1) : '—'} / ${f ? f.tank : '—'}L　タイヤ：${tire && tire.id ? tire.label : '交換しない'}`));
    const dlg = el('div', { class: 'screen dialog' }, box);
    const close = () => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); };
    const items = amounts.map((l) => {
      const cost = tCost + fuelCost(l), t = pitWorkTime(!!(tire && tire.id), l);
      return {
        label: l === 0 ? '給油しない' : l >= room - 0.05 ? `満タン（${l.toFixed(1)}L）` : `${l}L`,
        sub: `作業 約${t.toFixed(1)}秒${cost ? `　${fmtMoney(cost)}` : ''}${cost > money ? '　所持金が足りません' : ''}`,
        disabled: cost > money,
        action: () => { close(); if (m.pitChangeOptions) this.changeMenu(tire && tire.id ? tire : null, l, cost); else this.startService(tire && tire.id ? tire : null, l, cost); },
      };
    });
    items.push({ label: 'タイヤを選び直す', action: () => { close(); this.openMenu(); } });
    const menu = new Menu(g, items);
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
  }

  // ドライバー交代（ライセンス試験の耐久・NLS。m.pitChangeOptions()：[{ laps, label, sub }]）
  changeMenu(tire, liters, cost) {
    const m = this.m, g = m.game;
    const box = panel('ピットイン — ドライバー交代', el('div', { class: 'hint' }, `タイヤ：${tire ? tire.label : '交換しない'}　給油：${liters > 0 ? `${liters}L` : 'しない'}`));
    const dlg = el('div', { class: 'screen dialog' }, box);
    const close = () => { g.input.pressed.clear(); menu.destroy(); dlg.remove(); };
    const items = [{ label: '交代しない', sub: `作業 約${pitWorkTime(!!tire, liters).toFixed(1)}秒`, action: () => { close(); this.startService(tire, liters, cost, 0); } }];
    for (const o of m.pitChangeOptions()) items.push({ label: o.label, sub: `${o.sub || ''}　作業 約${pitWorkTime(!!tire, liters, true).toFixed(1)}秒`, disabled: o.disabled, action: () => { close(); m.stintWho = o.who || null; this.startService(tire, liters, cost, o.laps); } });
    items.push({ label: '給油を選び直す', action: () => { close(); this.fuelMenu(tire); } });
    const menu = new Menu(g, items);
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
  }

  startService(tire, liters, cost, change = 0) {
    const m = this.m;
    m.paused = false;
    if (cost && m.game.story && !m.wk.arcade && !m.wk.license) m.game.story.money -= cost;
    this.job = { tire, liters, change };
    const swap = change > 0 || !!this.zeroIn; // zeroIn：ゼロが戻ってきてカケルに交代したところ
    this.zeroIn = false;
    this.work = pitWorkTime(!!tire, liters, swap);
    // 作業の順（pitWorkTime の内訳）：停止・ジャッキアップ → タイヤ交換 → 給油 → ドライバー交代
    const tname = (t) => (t.street ? t.name : COMPOUNDS[t.compound || PART_BY_ID[t.id].race].name);
    const cn = tire ? tname(tire) : '';
    this.tasks = !tire && !(liters > 0) && !swap ? [{ name: '停止・確認', t: this.work }]
      : [{ name: '停止・ジャッキアップ', t: PIT_TIME.base }, tire ? { name: `タイヤ交換（${cn}）`, t: PIT_TIME.tires } : null,
        liters > 0 ? { name: `給油 ${liters.toFixed(liters % 1 ? 1 : 0)}L`, t: liters / PIT_TIME.fuelLps, fuel: liters } : null, swap ? { name: 'ドライバー交代', t: DRIVER_CHANGE_T } : null].filter(Boolean);
    this.workTotal = this.work;
    const cname = cn;
    this.workText = [tire ? `${cname}に交換` : '', liters > 0 ? `給油 ${liters.toFixed(liters % 1 ? 1 : 0)}L` : '', swap ? 'ドライバー交代' : ''].filter(Boolean).join('・') || '作業なし';
    this.state = 'service';
    m.game.audio.beep(700, 0.1, 0.12);
  }

  // 作業中の表示：残り秒・進み具合のバー・作業ごとの状態（済 ✓／作業中 ▶ と残り秒／これから）
  renderWork(el0) {
    const T = this.workTotal || 1, done = Math.min(T, T - this.work);
    let acc = 0;
    const rows = this.tasks.map((k) => {
      const a = acc; acc += k.t;
      const st = done >= acc ? 'done' : done >= a ? 'now' : 'todo';
      const left = Math.max(0, acc - done);
      const extra = st === 'now' && k.fuel ? `　${((done - a) * PIT_TIME.fuelLps).toFixed(1)} / ${k.fuel.toFixed(k.fuel % 1 ? 1 : 0)}L` : '';
      return `<div class="pw-row ${st}">${st === 'done' ? '✓' : st === 'now' ? '▶' : '・'} ${k.name}<span>${st === 'done' ? '済' : st === 'now' ? `あと ${left.toFixed(1)}秒${extra}` : `${k.t.toFixed(1)}秒`}</span></div>`;
    }).join('');
    el0.innerHTML = `<div class="pw-head">PIT WORK<b>${Math.max(0, this.work).toFixed(1)}</b><small>秒</small></div>`
      + `<div class="pw-bar"><i style="width:${((done / T) * 100).toFixed(1)}%"></i></div>${rows}`;
  }

  finishService() {
    const m = this.m, s = m.session, e = m.P, car = e.car, { tire, liters, change } = this.job;
    if (liters > 0 && car.fuel) car.fuel.liters = Math.min(car.fuel.tank, car.fuel.liters + liters);
    if (tire && tire.street) { // ストリートタイヤの新品（耐久・ARCADE の摩耗 ON）。ストーリーの耐久はガレージの車の配列を新品に（替えた新品の減りがガレージに残る）
      const life = m.streetKeep ? tireLife(m.mine, m.mine.equipped.tire) : null;
      if (life) life.fill(1);
      car.sw = new StreetWear(life);
    }
    else if (tire && tire.compound) { car.rt = new RaceTires(tire.compound).warm(); } // ウェット（ライセンス試験。タイヤウォーマーで温めてある）
    else if (tire) {
      const p = PART_BY_ID[tire.id];
      if (m.mine.equipped.tire !== p.id) {
        m.mine.equipped = { ...m.mine.equipped, tire: p.id }; // ARCADE の車のパーツ構成は書き換えない（コピー）
        e.equipped = m.mine.equipped;
        s.applySetup(e, e.setup); // タイヤの銘柄（グリップ）を反映
      }
      const life = tireLife(m.mine, p.id);
      life.fill(1);
      car.rt = new RaceTires(p.race, life);
      if (m.pitWarm) car.rt.warm(); // ライセンス試験の耐久：タイヤウォーマーで温めてある
      else car.rt.T.fill(AMBIENT); // 新品は冷えている
    }
    s.controlsEnabled = true; s.coastBrake = this.coast;
    this.state = 'exit';
    // 作業の表示を消す（ドライバー交代のあとはチームメイトの周回の早送りで update が呼ばれないので、ここで）
    const pr = m.hud.prompt; pr.textContent = ''; pr.style.display = 'none'; pr.classList.remove('pit-work');
    if (m.onPitRepair) m.onPitRepair(); // ぶつけた損傷を直す（physics/driver.js）
    if (m.onPitService) m.onPitService({ compound: tire ? (tire.street ? 'street' : tire.compound || PART_BY_ID[tire.id].race) : null, liters, change: change || 0 });
    m.hud.flash(change ? 'DRIVER CHANGE' : 'GO!', 0.8, this.workText);
    m.game.audio.beep(1100, 0.2, 0.2);
  }

  // リセット・ホームストレートへ戻ったときなど
  cancel() {
    if (!this.pit) return;
    if (this.state === 'stopping' || this.state === 'service') { this.m.session.controlsEnabled = true; this.m.session.coastBrake = this.coast; }
    this.state = 'none';
    this.m.hud.prompt.textContent = '';
  }

  dispose() {
    if (this.marker) this.m.game.world.scene.remove(this.marker);
    if (this.m.session) this.m.session.inputFilter = null;
  }
}
