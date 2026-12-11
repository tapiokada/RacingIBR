// 夜（ライセンス試験の夜間走行・ニュル24h の昼夜）：空・山並みを暗くし、環境光と太陽光を落として、霧を黒に近づける。
// 照らすのはプレイヤーの車のヘッドライト（session の addHeadlights）だけ。dispose で元に戻す
// set(k, wet)：暗さ k（0＝昼・1＝夜）。wet：雨の霧（Rain の霧の代わりにここで混ぜる。ニュル24h の夜の雨）
import * as THREE from 'three';

const NIGHT = new THREE.Color(0x020308), SKY = new THREE.Color(0.05, 0.06, 0.1);
const WET = { color: new THREE.Color(0x3b3f48), near: 40, far: 620, bg: new THREE.Color(0x30333b) };

export class Night {
  constructor(scene, k = 1) {
    this.scene = scene;
    this.saved = { fog: scene.fog, bg: scene.background, env: scene.environmentIntensity, items: [] };
    scene.traverse((o) => {
      if (o.isHemisphereLight || o.isDirectionalLight || o.isAmbientLight) this.saved.items.push([o, 'intensity', o.intensity, o.isHemisphereLight ? 0.09 : 0.04]);
      // 空のドーム・山並みの帯（霧の影響を受けない背面の材質）：暗い色を掛ける
      else if (o.isMesh && o.material && o.material.side === THREE.BackSide && o.material.fog === false && o.material.color) this.saved.items.push([o.material, 'color', o.material.color.clone()]);
    });
    const f = this.saved.fog;
    this.day = { color: f?.color ? f.color.clone() : NIGHT.clone(), near: f?.near ?? 200, far: f?.far ?? 1900, bg: this.saved.bg?.isColor ? this.saved.bg.clone() : null };
    this.fog = new THREE.Fog(0x000000, 1, 2);
    this.bg = new THREE.Color();
    this.k = -1; this.wet = false;
    this.set(k);
  }

  set(k, wet = false) {
    k = Math.min(1, Math.max(0, k));
    if (Math.abs(k - this.k) < 0.003 && wet === this.wet) return;
    this.k = k; this.wet = wet;
    const S = this.scene, lerp = (a, b) => a + (b - a) * k;
    for (const [o, key, v, f] of this.saved.items) { if (key === 'color') o.color.copy(v).lerp(SKY, k); else o[key] = v * lerp(1, f); }
    const base = wet ? WET : this.day;
    this.fog.color.copy(base.color).lerp(NIGHT, k); this.fog.near = lerp(base.near, 30); this.fog.far = lerp(base.far, 420);
    S.fog = this.fog;
    if (base.bg || k > 0) { this.bg.copy(base.bg || NIGHT).lerp(NIGHT, base.bg ? k : 1); S.background = this.bg; }
    else S.background = this.saved.bg;
    S.environmentIntensity = (this.saved.env ?? 1) * lerp(1, 0.15);
  }

  dispose() {
    for (const [o, k, v] of this.saved.items) { if (k === 'color') o.color.copy(v); else o[k] = v; }
    this.scene.fog = this.saved.fog;
    this.scene.background = this.saved.bg;
    this.scene.environmentIntensity = this.saved.env;
  }
}
