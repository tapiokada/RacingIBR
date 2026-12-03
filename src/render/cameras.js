// 視点：後方(chase) / 運転席(cockpit) / ボンネット(hood) / ギャラリー(gallery) / バックミラー
import * as THREE from 'three';

export const VIEW_NAMES = { chase: '後方視点', near: '後方視点（近）', cockpit: '運転席視点', hood: 'ボンネット視点', gallery: 'ギャラリー視点' };

const tmp = new THREE.Vector3();
// 後方視点：車の中心から後ろへの距離[m]・高さ[m]・画角[°]・向きの追従の速さ[1/s]
// 速さは画角で表す：fov = fov + min(fovMax, 速度[m/s] × fovPerMs)。画角が広がった分だけカメラを車へ寄せて、車の見える大きさは変えない
export const CHASE = { back: 6.7, height: 2.5, nearBack: 3.0, nearHeight: 1.55, fov: 60, fovPerMs: 0.2, fovMax: 16, yawRate: 7, maxPitch: 45, accBack: 0.08, accMax: 0.5, brkMax: 0.7, accRate: 3 };
export function chaseFov(speed) { return CHASE.fov + Math.min(CHASE.fovMax, Math.max(0, speed) * CHASE.fovPerMs); }
// 画角 fov のときの距離・高さの倍率（車の見える大きさを画角 CHASE.fov のときと同じにする）
export function chaseScale(fov) { return Math.tan((CHASE.fov * Math.PI) / 360) / Math.tan((fov * Math.PI) / 360); }

export class CameraRig {
  constructor(aspect) {
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.08, 2600);
    this.mirrorCam = new THREE.PerspectiveCamera(50, 3.2, 0.3, 600);
    this.mode = 'chase';
    this.pos = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.init = false;
    this.galleryIdx = -1;
    this.gallerySpots = [];
  }

  setGallerySpots(path) {
    this.gallerySpots = [];
    if (!path) return;
    let side = 1;
    for (let s = 20; s < path.length; s += 110) {
      const p = path.posAt(s, 0);
      const hw = path.hw[p.i];
      const q = path.posAt(s, side * (hw + 4));
      this.gallerySpots.push({ x: q.x, z: q.z, y: (p.y || 0) + 3.5 + Math.random() * 3, s });
      side = -side;
    }
  }

  reset() { this.init = false; }

  anchor(model, kind) {
    const u = model.userData;
    if (!u.anchors) {
      u.anchors = {};
      const mk = (x, y, z, ry) => { const o = new THREE.Object3D(); o.position.set(x, y, z); o.rotation.y = ry; u.body.add(o); return o; };
      u.anchors.cockpit = mk(u.driverX ?? -0.37, u.belt + 0.34, u.wsBase - 1.05, Math.PI);
      u.anchors.hood = mk(0, u.belt + 0.32, u.wsBase + 0.25, Math.PI);
      u.anchors.mirror = mk(0, u.H + 0.25, u.wsBase - 0.9, 0);
    }
    return u.anchors[kind];
  }

  update(dt, model, car) {
    const cam = this.camera;
    const u = model.userData;
    u.cockpit.visible = this.mode === 'cockpit';
    for (const o of u.exterior) o.visible = this.mode !== 'cockpit';
    const f0 = Math.sin(car.h), f1 = Math.cos(car.h);
    if (this.mode === 'cockpit' || this.mode === 'hood') {
      model.updateMatrixWorld(true);
      const a = this.anchor(model, this.mode);
      a.getWorldPosition(cam.position);
      a.getWorldQuaternion(cam.quaternion);
      cam.fov = this.mode === 'cockpit' ? 70 : 64;
      cam.updateProjectionMatrix();
      this.init = false;
      return;
    }
    if (this.mode === 'gallery' && this.gallerySpots.length) {
      // 最寄りの定点カメラ
      let best = this.galleryIdx, bd = 1e9;
      for (let i = 0; i < this.gallerySpots.length; i++) {
        const sp = this.gallerySpots[i];
        const d = Math.hypot(sp.x - car.x, sp.z - car.z);
        if (d < bd) { bd = d; best = i; }
      }
      if (this.galleryIdx < 0) this.galleryIdx = best;
      const cur = this.gallerySpots[this.galleryIdx];
      const cd = Math.hypot(cur.x - car.x, cur.z - car.z);
      if (best !== this.galleryIdx && bd < cd * 0.75) this.galleryIdx = best;
      const sp = this.gallerySpots[this.galleryIdx];
      cam.position.set(sp.x, sp.y, sp.z);
      tmp.set(car.x, (car.gy || 0) + 0.8, car.z);
      cam.lookAt(tmp);
      const dist = Math.hypot(sp.x - car.x, sp.z - car.z);
      cam.fov = Math.max(8, Math.min(60, (2 * Math.atan(7 / Math.max(dist, 1)) * 180) / Math.PI));
      cam.updateProjectionMatrix();
      return;
    }
    // chase（near：車の約3m後方の近いカメラ）
    // 車からの距離は速度によらず一定（加減速で少しだけ前後する）。向き（ヨー）と高さだけを遅れて追う（位置を遅れて追うと、加速で遠く・減速で近くなるため）
    const near = this.mode === 'near';
    // 画角（速さ）：急な変化は少しならす
    const fovT = chaseFov(car.speed);
    this.fov = this.init && this.fov ? this.fov + (fovT - this.fov) * (1 - Math.exp(-dt * 4)) : fovT;
    const sc = chaseScale(this.fov);
    // 加減速：加速で少し離れ、ブレーキで少し寄る（前後加速度 1m/s² あたり accBack[m]、ゆっくり追う）
    const accT = Math.max(-CHASE.brkMax, Math.min(CHASE.accMax, (car.axF || 0) * CHASE.accBack));
    this.accOff = this.init ? this.accOff + (accT - this.accOff) * (1 - Math.exp(-dt * CHASE.accRate)) : 0;
    const base = near ? CHASE.nearBack : CHASE.back;
    const back = (base + this.accOff * base / CHASE.back) * sc;
    const gy = car.gy || 0;
    if (!this.init) { this.yaw = car.h; this.camY = null; }
    else {
      let d = car.h - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      this.yaw += d * (1 - Math.exp(-dt * CHASE.yawRate));
    }
    const g0 = Math.sin(this.yaw), g1 = Math.cos(this.yaw);
    const h0 = (near ? CHASE.nearHeight : CHASE.height) * sc, clear = near ? 1.3 : 1.6;
    // 坂道で後方の路面に潜らないように上げる。ただし後ろの地面（壁の外の土手など）が高すぎるときは、上げずにカメラを車へ寄せる
    // 立体交差：路面はこの車の高さのものを選ぶ（レースでは路面のデータを全車で共有しているので、ほかの車の高さが残っていることがある）
    if (car.ground && 'refY' in car.ground) car.ground.refY = car.y;
    let f = 1, tx, tz, ty;
    for (const ff of [1, 0.8, 0.6, 0.45, 0.3]) {
      f = ff; tx = car.x - g0 * back * f; tz = car.z - g1 * back * f;
      ty = gy + h0;
      if (!car.groundAt) break;
      const need = car.groundAt(tx, tz) + clear;
      if (need <= gy + h0 + back * f * 0.5) { ty = Math.max(ty, need); break; } // 車から見て約27°までなら上げる
    }
    this.camY = this.camY == null ? ty : this.camY + (ty - this.camY) * (1 - Math.exp(-dt * 10));
    const la = (near ? 4 : 3) * sc, lx = car.x + g0 * la, lz = car.z + g1 * la, ly = gy + (near ? 1.05 : 1.0) + Math.sin(car.gp || 0) * la;
    // 見下ろす角度は最大 45°（カメラから注視点へ）
    const hd = back * f + la;
    this.camY = Math.min(this.camY, ly + hd * Math.tan(CHASE.maxPitch * Math.PI / 180));
    this.pos.set(tx, this.camY, tz); this.look.set(lx, ly, lz); this.init = true;
    cam.position.copy(this.pos);
    cam.lookAt(this.look);
    cam.fov = this.fov;
    cam.updateProjectionMatrix();
  }

  updateMirror(model) {
    model.updateMatrixWorld(true);
    const a = this.anchor(model, 'mirror');
    a.getWorldPosition(this.mirrorCam.position);
    a.getWorldQuaternion(this.mirrorCam.quaternion);
  }

  cycle(modes) {
    const i = modes.indexOf(this.mode);
    this.mode = modes[(i + 1) % modes.length];
    this.galleryIdx = -1;
    this.init = false;
    return this.mode;
  }
}
