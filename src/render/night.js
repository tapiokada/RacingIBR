// 夜（ライセンス試験の夜間走行）：空・山並みを暗くし、環境光と太陽光を落として、霧を黒に近づける。
// 照らすのはプレイヤーの車のヘッドライト（session の addHeadlights）だけ。dispose で元に戻す
import * as THREE from 'three';

export class Night {
  constructor(scene) {
    this.scene = scene;
    this.saved = { fog: scene.fog, bg: scene.background, env: scene.environmentIntensity, items: [] };
    scene.traverse((o) => {
      if (o.isHemisphereLight || o.isDirectionalLight || o.isAmbientLight) { this.saved.items.push([o, 'intensity', o.intensity]); o.intensity *= o.isHemisphereLight ? 0.09 : 0.04; }
      // 空のドーム・山並みの帯（霧の影響を受けない背面の材質）：暗い色を掛ける
      else if (o.isMesh && o.material && o.material.side === THREE.BackSide && o.material.fog === false && o.material.color) {
        this.saved.items.push([o.material, 'color', o.material.color.clone()]);
        o.material.color.setRGB(0.05, 0.06, 0.1);
      }
    });
    scene.fog = new THREE.Fog(0x020308, 30, 420);
    scene.background = new THREE.Color(0x020308);
    scene.environmentIntensity = (scene.environmentIntensity ?? 1) * 0.15;
  }

  dispose() {
    for (const [o, k, v] of this.saved.items) { if (k === 'color') o.color.copy(v); else o[k] = v; }
    this.scene.fog = this.saved.fog;
    this.scene.background = this.saved.bg;
    this.scene.environmentIntensity = this.saved.env;
  }
}
