// 真横の車の知らせ（第6段階 H5）：並んでいる車があるあいだ、画面の左右の端を光らせる。円形のレーダーは共通設定で（既定は OFF）
//   sideProximity：自車の向きで見た相手の位置（u 前方 +・w 右 +。vehicle.js の fwd・right と同じ向き）から、左右それぞれの近さ 0〜1
//   drawRadar：自車を中心に、前後左右 RADAR_R m の範囲の車を、進行方向を上にして描く
// 走るモードの hud.drawMap に渡す車の一覧（self が自車）をそのまま使う。ゴースト（ghost: true）は数えない
export const SIDE = {
  len: 4.6, // 車の長さの目安 [m]。前後の重なり |u| がこれより小さいと「並んでいる」
  fade: 1.4, // 重なりが外れてから消えるまでの前後の距離 [m]（少し前・少し後ろでも薄く光る）
  wMin: 0.9, // これより内側（|w| が小さい）は真後ろ・真ん前の車（横ではない）
  wMax: 4.4, // 横の距離（中心どうし）。車幅 1.8m ＋ 約 2.6m のすき間まで
  close: 2.4, // これより近いと「当たりそう」（赤）
};
export const RADAR_R = 16; // レーダーの範囲 [m]

let radarOn = null; // null：まだ設定を読んでいない（Hud が最初に読む）
export function setRadarOn(v) { radarOn = !!v; return radarOn; }
// 最初に使うときに共通設定（localStorage の ibr.settings.v1 の radar）を読む。設定画面で切り替えると setRadarOn
export function radarSetting() {
  if (radarOn == null) { try { radarOn = !!JSON.parse(localStorage.getItem('ibr.settings.v1') || '{}').radar; } catch (e) { radarOn = false; } }
  return radarOn;
}

// 相手の位置を自車の向きで見る：u 前方 +、w 右 +
export function relPos(self, o) {
  const f0 = Math.sin(self.h), f1 = Math.cos(self.h), rx = o.x - self.x, rz = o.z - self.z;
  return { u: rx * f0 + rz * f1, w: -rx * f1 + rz * f0 };
}

// 左右の近さ（0〜1）と「当たりそう」か。cars：[{x, z, h, self?, ghost?}]
export function sideProximity(self, cars) {
  const out = { left: 0, right: 0, leftClose: false, rightClose: false };
  if (!self) return out;
  for (const o of cars) {
    if (o === self || o.self || o.ghost) continue;
    const { u, w } = relPos(self, o), aw = Math.abs(w), au = Math.abs(u);
    if (aw < SIDE.wMin || aw > SIDE.wMax || au > SIDE.len + SIDE.fade) continue;
    const kw = Math.min(1, (SIDE.wMax - aw) / (SIDE.wMax - SIDE.close)); // 近いほど強く（close より内側は 1）
    const ku = au <= SIDE.len ? 1 : 1 - (au - SIDE.len) / SIDE.fade; // 重なっていれば 1、外れると薄く
    const k = Math.max(0, Math.min(1, kw * ku)), close = aw < SIDE.close && au < SIDE.len;
    if (w > 0) { out.right = Math.max(out.right, k); out.rightClose ||= close; } else { out.left = Math.max(out.left, k); out.leftClose ||= close; }
  }
  return out;
}

// レーダーの絵（canvas 2D）。S：一辺の大きさ [px]（canvas は2倍の解像度）
export function drawRadar(c, S, self, cars) {
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.clearRect(0, 0, S, S);
  const R = S / 2, k = (R - 4) / RADAR_R;
  c.save();
  c.beginPath(); c.arc(R, R, R - 1, 0, Math.PI * 2); c.fillStyle = 'rgba(5,10,20,0.55)'; c.fill();
  c.strokeStyle = 'rgba(200,220,255,0.35)'; c.lineWidth = 1; c.stroke();
  c.clip();
  // 目盛り：横の車の範囲（並んでいる帯）と、10m ごとの輪
  c.fillStyle = 'rgba(255,200,80,0.10)';
  c.fillRect(R - SIDE.wMax * k, R - SIDE.len * k, SIDE.wMax * 2 * k, SIDE.len * 2 * k);
  c.strokeStyle = 'rgba(200,220,255,0.18)';
  for (const d of [8, 16]) { c.beginPath(); c.arc(R, R, d * k, 0, Math.PI * 2); c.stroke(); }
  const box = (u, w, dh, col, line) => {
    c.save(); c.translate(R + w * k, R - u * k); c.rotate(dh);
    c.fillStyle = col; c.fillRect(-0.9 * k, -2.25 * k, 1.8 * k, 4.5 * k);
    if (line) { c.strokeStyle = line; c.lineWidth = 1.2; c.strokeRect(-0.9 * k, -2.25 * k, 1.8 * k, 4.5 * k); }
    c.restore();
  };
  for (const o of cars) {
    if (o === self || o.self || o.ghost) continue;
    const { u, w } = relPos(self, o);
    if (Math.hypot(u, w) > RADAR_R + 3) continue;
    const side = Math.abs(w) >= SIDE.wMin && Math.abs(w) <= SIDE.wMax && Math.abs(u) <= SIDE.len;
    const close = side && Math.abs(w) < SIDE.close;
    box(u, w, self.h - (o.h ?? self.h), // 向き h が増えると左へ回る（w = −sin Δh）ので、画面では逆に回す
       close ? '#ff4a3a' : side ? '#ffb43a' : 'rgba(220,230,255,0.85)');
  }
  box(0, 0, 0, '#ff2a2a', '#fff');
  c.restore();
}
