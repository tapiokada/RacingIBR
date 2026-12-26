// 依頼クエスト：投稿・会話・走行中の判定・結果
import * as THREE from 'three';
import { el, Menu, panel } from '../ui/ui.js';
import { QUESTS, QUEST_BY_ID, QUEST_TYPES, QUEST_RULES, COMMON_CHAT } from '../data/quests.js';
import { areaOpen, rivalWins, CLUES, zeroDefeated } from '../data/storyparts.js';
import { recordQuest } from '../data/team.js';
import { NODES, AREAS, townRoadBetween, laneOffset, laneSpot, headingTo } from '../data/map.js';
import { townGraph } from '../physics/track.js';
import { textSprite } from '../render/world.js';
import { PLAYER } from '../data/cars.js';
import { fmtMoney, fmtTime } from '../save.js';

export const QUEST_MAX_POSTED = 3; // 同時に出ている依頼の数
export const QUEST_FIRST_T = 15; // 最初の依頼が入るまで[s]
export const QUEST_INTERVAL = [60, 120]; // 次の依頼が入るまで[s]
export const QUEST_START_R = 9; // 依頼主の★にこの距離[m]まで近づいて止まると話を聞ける
export const QUEST_GOAL_R = 12; // 目的地の判定半径[m]
const STAR_COLOR = '#ffc83d';

export function questState(st) {
  st.quests ||= { posted: [], done: {}, t: QUEST_FIRST_T };
  st.quests.posted = st.quests.posted.filter((id) => QUEST_BY_ID[id]);
  return st.quests;
}

// その依頼のエリアへ行けるか（榛名は解放後、新環状は C1 に一度行った後）
export function questAreaOpen(st, area) {
  if (area === 'shinkan') return areaOpen(st, area) && !!st.visited?.c1;
  return areaOpen(st, area);
}
export function questAvailable(st, q) { return q.minWins <= rivalWins(st, q.area) && questAreaOpen(st, q.area); }
// 第一部：手がかりの依頼（まだ達成していないもの）
const clueQuest = (st, q) => !zeroDefeated(st) && CLUES.some((c) => c.quest === q.id) && !st.quests?.done?.[q.id];

export function postedQuests(st, area = null) {
  const Q = questState(st);
  return Q.posted.map((id) => QUEST_BY_ID[id]).filter((q) => !area || q.area === area);
}

// 時間経過で依頼を出す。新しく出た依頼を返す
export function questTick(st, dt, area) {
  const Q = questState(st);
  Q.t -= dt;
  if (Q.t > 0) return null;
  Q.t = QUEST_INTERVAL[0] + Math.random() * (QUEST_INTERVAL[1] - QUEST_INTERVAL[0]);
  if (Q.posted.filter((id) => QUEST_BY_ID[id]?.area === area).length >= QUEST_MAX_POSTED) return null; // 上限はエリアごと
  return postQuest(st, area);
}

export function postQuest(st, area, id = null) {
  const Q = questState(st);
  let q = id ? QUEST_BY_ID[id] : null;
  if (!q) {
    // 依頼は今いるエリアの中だけで届く（遠いエリアの依頼は気づけない）
    const pool = QUESTS.filter((x) => x.area === area && questAvailable(st, x) && !Q.posted.includes(x.id));
    if (!pool.length) return null;
    // まだ達成していない依頼を出やすく
    const w = pool.map((x) => (clueQuest(st, x) ? 8 : Q.done[x.id] ? 1 : 3)); // 手がかりの依頼はとくに出やすく
    let r = Math.random() * w.reduce((a, b) => a + b, 0);
    q = pool[pool.length - 1];
    for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) { q = pool[i]; break; } }
  }
  if (!Q.posted.includes(q.id)) Q.posted.push(q.id);
  return q;
}

// 街の道の最短経路（ノード列と距離[m]）
export function townRoute(area, a, b) {
  const G = townGraph(area);
  const D = { [a]: 0 }, prev = {}, done = new Set();
  for (;;) {
    let u = null;
    for (const k in D) if (!done.has(k) && (u == null || D[k] < D[u])) u = k;
    if (u == null) return null;
    if (u === b) break;
    done.add(u);
    for (const e of G[u] || []) {
      const w = Math.hypot(NODES[e.to].x - NODES[u].x, NODES[e.to].z - NODES[u].z);
      if (!(e.to in D) || D[u] + w < D[e.to]) { D[e.to] = D[u] + w; prev[e.to] = u; }
    }
  }
  const nodes = [b];
  while (nodes[0] !== a) nodes.unshift(prev[nodes[0]]);
  return { nodes, dist: D[b] };
}

// 制限時間[s]
export function questLimit(dist, q) { return Math.round(dist / (q.pace / 3.6) + (q.extra ?? 12)); }

// 依頼主の待っている位置（左車線）
export function questStartSpot(q) { return laneSpot(q.start.node, q.start.toward, 0); }

// 目的地：最後の区間の左車線、交差点の手前
export function questGoalSpot(q, route) {
  const n = NODES[q.goal.node];
  const prev = route && route.nodes.length > 1 ? route.nodes[route.nodes.length - 2] : null;
  if (!prev) return { x: n.x, z: n.z };
  const h = headingTo(prev, q.goal.node), o = laneOffset(townRoadBetween(prev, q.goal.node));
  const len = Math.hypot(n.x - NODES[prev].x, n.z - NODES[prev].z);
  const back = Math.min(8, len * 0.4);
  return { x: n.x - Math.sin(h) * back + Math.cos(h) * o, z: n.z - Math.cos(h) * back - Math.sin(h) * o, h };
}

// 3Dの目印（光る輪・光の柱・看板）
export function questMarker(text, color, y = 0, r = 5) {
  const g = new THREE.Group();
  const col = new THREE.Color(color);
  const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 1, 40), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = y + 0.08;
  g.add(ring);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.5, r + 0.5, 40, 24, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }));
  beam.position.y = y + 20;
  g.add(beam);
  const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: textSprite(text, '#ffffff', 'rgba(10,10,20,0.85)', 80, color), depthWrite: false }));
  sign.scale.set(18, 2.8, 1); sign.position.y = y + 12;
  g.add(sign);
  g.userData.ring = ring;
  return g;
}
export function disposeMarker(m) {
  if (!m) return;
  m.parent?.remove(m);
  m.traverse((o) => { o.geometry?.dispose(); if (o.material) { o.material.map?.dispose(); o.material.dispose(); } });
}
export function pulseMarker(m, t) { if (m?.userData.ring) m.userData.ring.material.opacity = 0.55 + 0.35 * Math.sin(t * 5); }

// 依頼主との会話 → 引き受ける / やめておく
// info：会話のあとに出す条件（制限時間など）。戻り値の dlg を mode.dialog に入れる
export function questTalk(g, q, info, onAccept, onDecline) {
  const T = QUEST_TYPES[q.type];
  const log = el('div', { class: 'q-log' });
  const hint = el('div', { class: 'hint q-next' }, '▼ Enter / クリックで次へ');
  const box = panel(null,
    el('div', { class: 'q-head' }, el('span', { class: 'q-type', style: { background: T.color } }, T.name), el('span', { class: 'q-title' }, q.title)),
    el('div', { class: 'q-client' }, el('b', {}, q.client.name), el('small', {}, q.client.desc)),
    log, hint);
  const dlg = el('div', { class: 'screen dialog quest-talk' }, box);
  g.ui.appendChild(dlg);
  let i = 0, menu = null, off = null;
  const say = (who, text) => {
    const line = el('div', { class: 'q-line ' + (who ? 'me' : 'them') }, el('span', { class: 'q-who' }, who ? PLAYER.name : q.client.name), el('span', { class: 'q-text' }, text));
    log.appendChild(line);
    log.scrollTop = log.scrollHeight;
    g.audio.beep(who ? 760 : 620, 0.03, 0.06);
  };
  const close = () => { off?.(); menu?.destroy(); dlg.remove(); g.input.pressed.clear(); };
  const finish = () => {
    off?.(); off = null; hint.remove();
    box.appendChild(el('div', { class: 'q-info' }, ...info.map((s) => el('div', {}, s))));
    menu = new Menu(g, [
      { label: '引き受ける', sub: q.accept ? `「${q.accept}」` : '', action: () => { close(); onAccept(); } },
      { label: 'やめておく', sub: '依頼はマップに残ります', action: () => { close(); onDecline(); } },
    ], { onBack: () => { close(); onDecline(); } });
    box.appendChild(menu.root);
  };
  let finishing = false;
  const next = () => {
    if (menu || finishing) return;
    if (i < q.intro.length) { const [w, t] = q.intro[i++]; say(w, t); }
    else { finishing = true; setTimeout(finish, 0); } // 同じキー入力でメニューが決定されないよう次のイベントで
  };
  off = g.input.onKey((e) => {
    if (e.code === 'Enter' || e.code === 'Space' || e.code === g.settings.keys.interact) next();
    else if (e.code === 'Escape' || e.code === 'Backspace') { close(); onDecline(); }
  });
  dlg.addEventListener('click', (e) => { if (!menu && !e.target.closest('.menu')) next(); });
  next();
  return dlg;
}

// 壁の接触でゲージが減る量：実際の速度変化 dv[m/s] に比例（正面から当たると重い、こする程度なら軽い）
export const HIT_GAP = 0.5; // 続けて数えない間隔[s]（この間に、もっと強く当たったら差の分だけ足す）
export const questHitLoss = (rule, dv) => (rule.hit || 0) * (0.4 + 1.2 * dv);
// 依頼の走行中の判定（タイム・ゲージ・ひとこと・HUD）
// opts：{ entry（自車）, hud, goal:{x,z}, limit, passGoal?:()=>bool（首都高）, route? }
export class QuestRunner {
  constructor(g, q, opts) {
    this.g = g; this.q = q; this.o = opts;
    this.T = QUEST_TYPES[q.type];
    this.rule = QUEST_RULES[q.type] || {};
    this.t = 0; this.limit = opts.limit;
    this.gauge = 100; this.hits = 0;
    this.prevV = opts.entry.car.vu; this.brake = 0;
    this.chatCool = { hit: 0, lat: 0, brake: 0, over: 0 };
    this.idleT = 10 + Math.random() * 6;
    this.saidNear = false; this.saidLow = false;
    this.done = null;
    this.bubble = el('div', { class: 'q-bubble' });
    opts.hud.root.appendChild(this.bubble);
    this.bubbleT = 0;
    opts.entry.impact = 0; opts.entry.impactDv = 0;
    this.hitT = 0; this.hitDv = 0;
    this.chat(null, q.accept);
  }

  lines(kind) { return this.q.chat?.[kind] || COMMON_CHAT[kind] || []; }
  chat(kind, text = null) {
    const L = text ? [text] : this.lines(kind);
    if (!L.length) return;
    const s = L[Math.floor(Math.random() * L.length)];
    this.bubble.innerHTML = '';
    this.bubble.append(el('b', {}, this.q.client.name), el('span', {}, s));
    this.bubble.classList.add('on');
    this.bubbleT = 3.2;
  }

  goalDist() { const c = this.o.entry.car; return Math.hypot(this.o.goal.x - c.x, this.o.goal.z - c.z); }

  // 毎フレーム。終わったら結果 { ok, reason } を1回だけ返す
  update(dt) {
    if (this.done) return null;
    const car = this.o.entry.car, R = this.rule, e = this.o.entry;
    this.t += dt;
    for (const k in this.chatCool) this.chatCool[k] -= dt;
    if (this.bubbleT > 0) { this.bubbleT -= dt; if (this.bubbleT <= 0) this.bubble.classList.remove('on'); }
    // 壁への接触
    this.hitT -= dt;
    if (e.impact > 2) {
      const dv = e.impactDv || 0;
      if (this.hitT <= 0) { this.hits++; this.hitT = HIT_GAP; this.hitDv = dv; if (R.hit) this.gauge -= questHitLoss(R, dv); }
      else if (dv > this.hitDv) { if (R.hit) this.gauge -= questHitLoss(R, dv) - questHitLoss(R, this.hitDv); this.hitDv = dv; }
      if (this.chatCool.hit <= 0) { this.chat('hit'); this.chatCool.hit = 3; }
    }
    e.impact = 0; e.impactDv = 0;
    // 横G・急ブレーキ（ゆっくり平均）。横Gは約0.6秒でならす：キーボードのハンドルは押した瞬間にいっぱいまで切れて
    // 一瞬だけ横Gが跳ねるので、その瞬間の値で判定すると短い修正舵でも減ってしまう。長く強く曲がったときだけ減らす
    const v = car.vu;
    const latNow = Math.abs(v) > 3 ? Math.abs(v * car.w) / 9.81 : 0;
    this.lat = (this.lat || 0) + (latNow - (this.lat || 0)) * Math.min(1, dt / 0.6);
    const lat = this.lat;
    const dec = dt > 0 ? (this.prevV - v) / dt / 9.81 : 0;
    this.prevV = v;
    this.brake += (dec - this.brake) * Math.min(1, dt / 0.15);
    if (R.latG && lat > R.latG && Math.abs(v) > 3) {
      this.gauge -= R.latRate * (lat - R.latG) * dt;
      if (this.chatCool.lat <= 0) { this.chat('lat'); this.chatCool.lat = 4; }
    }
    if (R.brakeG && this.brake > R.brakeG && v > 2) {
      this.gauge -= R.brakeRate * (this.brake - R.brakeG) * dt;
      if (this.chatCool.brake <= 0) { this.chat('brake'); this.chatCool.brake = 4; }
    }
    if (R.overKmh && v * 3.6 > R.overKmh + 2) {
      this.gauge -= R.overRate * dt;
      if (this.chatCool.over <= 0) { this.chat('over'); this.chatCool.over = 5; }
    }
    this.gauge = Math.max(0, this.gauge);
    // ひとこと
    const d = this.goalDist();
    const remain = this.limit - this.t;
    if (!this.saidNear && d < 160) { this.saidNear = true; this.chat('near'); }
    else if (!this.saidLow && remain < 15) { this.saidLow = true; this.chat('low'); }
    else { this.idleT -= dt; if (this.idleT <= 0) { this.idleT = 14 + Math.random() * 8; if (this.bubbleT <= 0) this.chat('idle'); } }
    // 判定
    let res = null;
    if (this.T.gauge && this.gauge <= 0) res = { ok: false, reason: `${this.T.gauge}が 0 になった` };
    else if (this.o.passGoal ? this.o.passGoal() : this.T.stop ? d < QUEST_GOAL_R && car.speed < 1.5 : d < QUEST_GOAL_R + 3) res = { ok: true };
    else if (remain <= 0) res = { ok: false, reason: '時間切れ' };
    if (res) { res.time = this.t; res.remain = Math.max(0, remain); res.gauge = this.gauge; res.hits = this.hits; this.done = res; }
    return res;
  }

  // HUD（上中央：依頼名と残り時間、右上：ゲージ・距離・方向）
  drawHud() {
    const hud = this.o.hud, car = this.o.entry.car;
    const remain = Math.max(0, this.limit - this.t);
    const d = this.goalDist();
    const stopHint = !this.T.stop || d >= 60 ? '' : d < QUEST_GOAL_R ? '<div class="q-stop in">枠の中です　停車！</div>' : '<div class="q-stop">光の枠の中で停車！</div>';
    hud.tc.innerHTML = `<div class="lap">${this.T.name}</div><div class="time ${remain < 15 ? 'q-low' : ''}">${fmtTime(remain)}</div>${stopHint}`;
    // 目的地の方向（車の向きに対して）
    const [f0, f1] = car.fwd();
    const gx = this.o.goal.x - car.x, gz = this.o.goal.z - car.z;
    const ang = Math.atan2(f0 * gz - f1 * gx, f0 * gx + f1 * gz) * 180 / Math.PI; // 右が+
    const gauge = this.T.gauge ? `<div class="q-glabel">${this.T.gauge}</div><div class="spbar"><div class="fill" style="width:${this.gauge.toFixed(1)}%;background:${this.gauge < 30 ? '#ff3b3b' : this.T.color}"></div></div>` : '';
    hud.tr.innerHTML = `<div class="q-goal">${this.q.goal?.label || '目的地'}</div>
      <div class="q-dist"><span class="q-arrow" style="transform:rotate(${(ang - 90).toFixed(0)}deg)">➜</span>${d >= 1000 ? (d / 1000).toFixed(2) + ' km' : d.toFixed(0) + ' m'}</div>${gauge}
      <div class="q-cl">依頼主：${this.q.client.name}</div>`;
  }

  dispose() { this.bubble.remove(); }
}

// 報酬（条件の結果で増減）
export function questReward(q, res) {
  const base = q.reward;
  let r = base, note = '';
  if (!res.ok) return { money: 0, note: res.reason };
  switch (q.type) {
    case 'tt': case 'airport': r = base + res.remain * 500; note = `残り ${res.remain.toFixed(1)} 秒のボーナス`; break;
    case 'taxi': { const tip = res.remain * QUEST_RULES.taxi.tipPerSec * Math.max(0, 1 - res.hits * QUEST_RULES.taxi.hitTip); r = base + tip; note = `チップ ${fmtMoney(Math.round(tip / 100) * 100)}${res.hits ? `（接触 ${res.hits} 回で減額）` : ''}`; break; }
    case 'tour': r = base * (0.6 + 0.4 * res.gauge / 100) + res.remain * 200; note = `${QUEST_TYPES.tour.gauge} ${res.gauge.toFixed(0)}%・残り ${res.remain.toFixed(0)} 秒`; break;
    case 'delivery': case 'daiko': r = base * (0.5 + 0.5 * res.gauge / 100); note = `${QUEST_TYPES[q.type].gauge} ${res.gauge.toFixed(0)}%`; break;
    case 'uver': { const stars = res.gauge >= 80 ? 3 : res.gauge >= 50 ? 2 : 1; res.stars = stars; r = base * (0.4 + 0.2 * stars) + (stars === 3 ? 5000 : 0); note = `お客様の評価 ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}${stars === 3 ? '（チップ ¥5,000）' : ''}`; break; }
    default: break;
  }
  return { money: Math.round(r / 100) * 100, note };
}

// 結果を反映（所持金・達成記録・掲示から外す）
export function applyQuestResult(st, q, res) {
  const rw = questReward(q, res);
  if (res.ok) { st.money += rw.money; markQuestDone(st, q); recordQuest(st, questScore(q, res)); }
  return rw;
}
// 依頼の評価（街の人気に足す点）：UVER は★、配達・代行はゲージ、タクシーは残り時間
export function questScore(q, res) {
  if (q.type === 'uver') return res.stars || 1;
  if (q.type === 'delivery' || q.type === 'daiko' || q.type === 'tour') return 3 * (res.gauge ?? 50) / 100;
  if (q.type === 'taxi') return 1 + Math.min(2, (res.remain || 0) / 20);
  return 2;
}
export function markQuestDone(st, q) {
  const Q = questState(st);
  Q.done[q.id] = (Q.done[q.id] || 0) + 1;
  Q.posted = Q.posted.filter((id) => id !== q.id);
}

// 結果の画面
export function showQuestResult(g, q, res, onClose) {
  const st = g.story;
  const rw = applyQuestResult(st, q, res);
  const T = QUEST_TYPES[q.type];
  const box = panel(res.ok ? '依頼達成！' : '依頼失敗…',
    el('div', { class: 'q-head' }, el('span', { class: 'q-type', style: { background: T.color } }, T.name), el('span', { class: 'q-title' }, q.title)),
    el('div', { class: 'q-client' }, el('b', {}, q.client.name)),
    el('div', { class: 'enc-line' }, `「${res.ok ? q.success : q.fail}」`),
    el('div', { class: 'hint' }, `タイム ${fmtTime(res.time)}　${rw.note}`),
    res.ok ? el('div', { class: 'reward' }, `報酬 ${fmtMoney(rw.money)} 獲得！`) : el('div', { class: 'hint' }, '依頼はマップに残っています。もう一度挑戦できます'));
  const dlg = el('div', { class: 'screen dialog result quest-result' }, box);
  g.ui.appendChild(dlg);
  const menu = new Menu(g, [{ label: 'OK', action: () => { menu.destroy(); dlg.remove(); g.input.pressed.clear(); onClose(); } }]);
  box.appendChild(menu.root);
  g.audio.beep(res.ok ? 1320 : 330, 0.4, 0.25);
  return dlg;
}

// 依頼一覧（ポーズメニュー用の説明）
export function questListItems(st) {
  return postedQuests(st).map((q) => ({
    label: `★ ${q.title}`,
    sub: `${AREAS[q.area].name}${q.area === 'shinkan' ? '（大黒PA）' : ''}　${QUEST_TYPES[q.type].name}　依頼主：${q.client.name}　報酬 ${fmtMoney(q.reward)}〜${(st.quests.done[q.id] ? '　（達成済み）' : '')}`,
  }));
}

export { STAR_COLOR, QUEST_TYPES };
