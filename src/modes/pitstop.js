// サーキットレースのピットイン（RaceWeekendMode のプラクティス・予選・決勝）
// ・コースの右側のピットロード（src/data/pits.js）に入ると PIT LANE（制限速度 60km/h。超えるとアクセルを自動で戻す）
// ・自分のピットボックスに着くと自動で止まり、作業を選ぶ：タイヤ（交換しない／レーシングタイヤの種類）・給油量
//   選んでいる間はゲームを止める。作業時間 = 停止・発進 + タイヤ交換 + 給油量 ÷ 給油の速さ。その間もレースは進む
// ・作業が終わるとピットロードを出口まで走ってコースへ合流
import * as THREE from 'three';
import { el, Menu, panel } from '../ui/ui.js';
import { PIT_LIMIT_KMH, PIT_WALL_MIN } from '../data/pits.js';
import { PARTS, PART_BY_ID } from '../data/parts.js';
import { FUEL_PRICE } from '../data/cars.js';
import { COMPOUNDS, RaceTires, AMBIENT } from '../physics/racetire.js';
import { tireLife, freeCount, fmtMoney } from '../save.js';
import { tireLifeText } from './tires.js';

export const PIT_TIME = { base: 4, tires: 9, fuelLps: 2.5 }; // 停止・発進[s]、タイヤ4本[s]、給油[L/s]
export function pitWorkTime(tires, liters) {
  if (!tires && !(liters > 0)) return 2; // 止まってすぐ出る
  return PIT_TIME.base + (tires ? PIT_TIME.tires : 0) + (liters > 0 ? liters / PIT_TIME.fuelLps : 0);
}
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
    this.entryEnd = P.pts[1][0]; this.exitStart = P.pts[P.pts.length - 2][0];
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
    if (!this.pit) return;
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
        prompt.textContent = `ピット作業中　${Math.max(0, this.work).toFixed(1)}秒　${this.workText}`;
        if (this.work <= 0) this.finishService();
        break;
      case 'exit':
        prompt.textContent = `PIT LANE　${PIT_LIMIT_KMH}km/h　出口まで ${Math.max(0, this.exitStart - rel).toFixed(0)}m`;
        if (rel > this.exitStart || (!inLane && rel > this.boxS + 10)) { this.state = 'none'; prompt.textContent = ''; m.hud.flash('PIT OUT', 1.0); }
        break;
    }
  }

  // タイヤ：交換しない／レーシングタイヤ（ストーリーは持っている種類だけ。ARCADE はすべて）
  tireOptions() {
    const m = this.m, mine = m.mine, st = m.game.story, arcade = !!m.wk.arcade;
    const cur = PART_BY_ID[mine.equipped.tire];
    const opts = [{ id: null, label: '交換しない', sub: cur.race ? `${cur.name}　残り ${tireLifeText(tireLife(mine, cur.id))}` : cur.name }];
    for (const p of RACE_TIRES) {
      const have = arcade || mine.equipped.tire === p.id || (st && freeCount(st, p.id) > 0);
      const cost = arcade ? 0 : p.setPrice;
      opts.push({ id: p.id, label: `${COMPOUNDS[p.race].name}（新品）に交換`, sub: have ? `${p.desc}　${cost ? fmtMoney(cost) : '無料'}` : '持っていません（パーツショップで購入）', disabled: !have, cost });
    }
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
    const m = this.m, g = m.game, f = m.P.car.fuel, st = m.game.story, arcade = !!m.wk.arcade;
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
        action: () => { close(); this.startService(tire && tire.id ? tire : null, l, cost); },
      };
    });
    items.push({ label: 'タイヤを選び直す', action: () => { close(); this.openMenu(); } });
    const menu = new Menu(g, items);
    box.appendChild(menu.root);
    g.ui.appendChild(dlg);
  }

  startService(tire, liters, cost) {
    const m = this.m;
    m.paused = false;
    if (cost && m.game.story && !m.wk.arcade) m.game.story.money -= cost;
    this.job = { tire, liters };
    this.work = pitWorkTime(!!tire, liters);
    this.workText = [tire ? `${COMPOUNDS[PART_BY_ID[tire.id].race].name}に交換` : '', liters > 0 ? `給油 ${liters.toFixed(liters % 1 ? 1 : 0)}L` : ''].filter(Boolean).join('・') || '作業なし';
    this.state = 'service';
    m.game.audio.beep(700, 0.1, 0.12);
  }

  finishService() {
    const m = this.m, s = m.session, e = m.P, car = e.car, { tire, liters } = this.job;
    if (liters > 0 && car.fuel) car.fuel.liters = Math.min(car.fuel.tank, car.fuel.liters + liters);
    if (tire) {
      const p = PART_BY_ID[tire.id];
      if (m.mine.equipped.tire !== p.id) {
        m.mine.equipped = { ...m.mine.equipped, tire: p.id }; // ARCADE の車のパーツ構成は書き換えない（コピー）
        e.equipped = m.mine.equipped;
        s.applySetup(e, e.setup); // タイヤの銘柄（グリップ）を反映
      }
      const life = tireLife(m.mine, p.id);
      life.fill(1);
      car.rt = new RaceTires(p.race, life);
      car.rt.T.fill(AMBIENT); // 新品は冷えている
    }
    s.controlsEnabled = true; s.coastBrake = this.coast;
    this.state = 'exit';
    m.hud.flash('GO!', 0.8, this.workText);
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
