// 実車の3Dモデル（GLB）を使う車両：tools/car_model.mjs で座標変換・車輪分離・圧縮したもの
//  86-GR："Toyota GR86 (ZN8)" by Mona x Supercars（Sketchfab, CC BY 4.0）
//  Z-32 ："Nissan Fairlady 300ZX (Z32) 1989" by Lexyc16（Sketchfab, CC BY-NC 4.0 — 非営利のみ）
//  RS-RS ："2016 Mazda MX-5 Miata" by Galaxy Car Showroom（Sketchfab, CC BY 4.0）
//  80-Supra："Toyota Supra MK4 | supra 1997" by Pooya_dh（Sketchfab, CC BY-NC 4.0 — 非営利のみ）
//  SWIFT-S："2020 Suzuki Swift Sport (ZC33S)" by DisneyCars（Sketchfab, CC BY 4.0）
//  S2K-AP："Honda S2000 Ultimate Edition (AP2)" by Mona x Supercars（Sketchfab, CC BY 4.0）
//  BRZ-ZD："2023 Subaru BRZ" by Nazh Design（Sketchfab, CC BY 4.0）
//  EVO-IX："2006 Mitsubishi Lancer Evolution IX MR" by OUTPISTON（Sketchfab, CC BY-NC-SA 4.0 — 非営利・継承）
//  R34-GTR："2002_nissan_skyline_r34_gt-r" by 007（Sketchfab, CC BY 4.0）
//  WRX-IMP："2012 Varis Subaru Impreza WRX STI GRB Ver." by Ddiaz Design（Sketchfab, CC BY-NC-SA 4.0 — 非営利・継承）
//  NSX-NA1："1990 Honda NSX" by lilModels（Sketchfab, CC BY 4.0）
//  NSX-NA2："2002 Honda NSX-R NA2" by SIU Car Garage（Sketchfab, CC BY-NC 4.0 — 非営利のみ）
//  RX7-FC："1990 Mazda RX-7 Savanna Infini III FC3S" by Galaxy Car Showroom（Sketchfab, CC BY 4.0）
//  RX7-FD："1999 Mazda RX-7 FD" by OUTPISTON（Sketchfab, CC BY-NC-SA 4.0 — 非営利・継承）
//  R33-GTR："Nissan Skyline GTR r33" by Black Snow（Sketchfab, CC BY 4.0）
//  R32-GTR："1989 Nissan Skyline GT-R (R32)" by Ddiaz Design（Sketchfab, CC BY-NC-SA 4.0 — 非営利・継承）
//  180-SX："Nissan 180SX 1989 [Updated]" by Lexyc16（Sketchfab, CC BY-NC 4.0 — 非営利のみ）
//  R35-GTR："Nissan GT-R Spec V (R35)" by Mona x Supercars（Sketchfab, CC BY 4.0）
//  R30-RS ："81' Nissan Skyline DR30 (Police Interceptor)" by ashminggu（Sketchfab, CC BY 4.0）— パトカー装備を外して使用
//  EK9-CTR："2000 Honda Civic Type-R EK9" by OUTPISTON（Sketchfab, CC BY-NC-SA 4.0 — 非営利・継承）
//  AE86-LV："AE86 Levin Hatchback (White - Doors/Hood open)" by ashminggu（Sketchfab, CC BY 4.0）— ドア・ボンネットを閉じて使用
//  M3-E46："BMW 3-Series E46 1998-2006" by Mercedesiarz_2025（Sketchfab, CC BY 4.0）— 4ドアのセダン。付け替え用の候補部品を除き、色付け・ホイールの配置・タイヤの追加をして使用
//  GT3-997："Porsche 911 GT3" by Outlaw Games（Sketchfab, CC BY-NC 4.0 — 非営利のみ）— 992型（2022）を 997 型の代わりに使用
//  CAYMAN-S："Porsche 718 Cayman" by Mona x Supercars（Sketchfab, CC BY 4.0）— 982型を 987 型の代わりに使用
//  E30-325："(Low-poly) BMW E30 (free download)" by KrStolorz（Sketchfab, CC BY 4.0）— 前期型の2ドア。バンパー・灯火・ホイール・レース用の室内を作り直して使用（tools/e30_model.mjs）
// 新しい車種を追加するとき： tools/car_model.mjs で変換 → tools/car_slim.mjs・tools/glb_slim.mjs で軽くして assets/models/ に置き、GLB_CARS に追加する（data はファイル名）
// モデルは dist/game.js に埋め込まず、npm run build（tools/pack_models.mjs）で dist/models/<名前>.js（GLB を base64 にした小さなスクリプト）にして、
// 起動時に <script> タグで読み込む（index.html を file:// で開くと fetch() が使えないため、スクリプトとして読む）
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { addBrakeGlow, rearLampPoints } from './brakeGlow.js';
import { makeCarShadow } from './effects.js';
import { PART_BY_ID } from '../data/parts.js';

// paint: 塗装色を置き換えるマテリアル名、head/tail: ヘッドライト・テールランプのマテリアル名
// glass: 不透明で作られている窓ガラスのマテリアル名（半透明にする）
// kit: true＝車体に「street」（ふだんの車）と「race」（ロールケージなど）の2組の部品があり、カラーリング付き・レース用ウイング付きのときだけ race を出す
// lip: [高さ, 前後]・skirtY: 後付けのリップ・サイドスカートの位置（省略時は全長と床の高さから。鼻先が短い車・床の高い車で離れて見えるとき）
// driverX: 運転席の左右位置（+が左）、belt/wsBase: カメラ位置の基準（cameras.js）
export const GLB_CARS = {
  '86-GR': {
    data: 'gr86', paint: /^Paint1/, head: /^FariFront/, tail: /^Fari005|^Ln4/, driverX: 0.36, belt: 0.74, wsBase: 0.72, wingY: 0.8,
    credit: '86-GRの3Dモデル："Toyota GR86 (ZN8)" by Mona x Supercars (Sketchfab) — CC BY 4.0',
  },
  'Z-32': {
    data: 'z32', paint: /^Material\.001$/, head: /^Material\.010$/, tail: /^Material\.016$/, lamp: { x: 0.6 }, driverX: -0.36, belt: 0.62, wsBase: 0.62, wingY: 0.82,
    credit: 'Z-32の3Dモデル："Nissan Fairlady 300ZX (Z32) 1989" by Lexyc16 (Sketchfab) — CC BY-NC 4.0（非営利）',
  },
  'RS-RS': {
    data: 'nd', paint: /^M_CarPaintNormal_Max$/, head: /^M_LightGlassNormal_Clear_Low$/, tail: /^M_LightGlassNormal_Red_Low$/, driverX: 0.35, belt: 0.62, wsBase: 0.62, wingY: 0.78,
    credit: 'RS-RSの3Dモデル："2016 Mazda MX-5 Miata" by Galaxy Car Showroom (Sketchfab) — CC BY 4.0',
  },
  '80-Supra': {
    data: 'supra', paint: /^Paint$/, head: /^Bright_White_Light$/, tail: /^Bright_Red_Light$|^Trunk_Stoplight$/, driverX: 0.36, belt: 0.66, wsBase: 0.7, wingY: 0.85,
    credit: '80-Supraの3Dモデル："Toyota Supra MK4 | supra 1997" by Pooya_dh (Sketchfab) — CC BY-NC 4.0（非営利）',
  },
  'SWIFT-S': {
    data: 'swift', paint: /^New_Material$/, head: /^Puncheffnuminnernalphaalphaita/, tail: /(?!)/, driverX: 0.36, belt: 0.78, wsBase: 0.98, wingY: 1.0,
    credit: 'SWIFT-Sの3Dモデル："2020 Suzuki Swift Sport (ZC33S)" by DisneyCars (Sketchfab) — CC BY 4.0',
  },
  'S2K-AP': {
    data: 's2k', paint: /ext_chicane_silver/, head: /(?!)/, tail: /(?!)/, driverX: 0.37, belt: 0.6, wsBase: 0.62, wingY: 0.82,
    credit: 'S2K-APの3Dモデル："Honda S2000 Ultimate Edition (AP2)" by Mona x Supercars (Sketchfab) — CC BY 4.0',
  },
  'BRZ-ZD': {
    data: 'brz', paint: /^Paint$/, head: /(?!)/, tail: /(?!)/, driverX: 0.36, belt: 0.74, wsBase: 0.72, wingY: 0.8,
    credit: 'BRZ-ZDの3Dモデル："2023 Subaru BRZ" by Nazh Design (Sketchfab) — CC BY 4.0',
  },
  'EVO-IX': {
    data: 'evo', paint: /^mM_CarPaint(Normal)?_Max/, head: /^mM_LightGlassNormal_Clear_Low1$/, tail: /^mM_LightGlass(Normal)?_Red_Low1$/, driverX: 0.37, belt: 0.72, wsBase: 0.78, wingY: 1.0,
    credit: 'EVO-IXの3Dモデル："2006 Mitsubishi Lancer Evolution IX MR" by OUTPISTON (Sketchfab) — CC BY-NC-SA 4.0（非営利・継承）',
  },
  'R34-GTR': {
    data: 'r34', paint: /PaintTNR_Material1$/, head: /(?!)/, tail: /^red_glass$/, driverX: -0.37, belt: 0.68, wsBase: 0.78, wingY: 0.95,
    credit: 'R34-GTRの3Dモデル："2002_nissan_skyline_r34_gt-r" by 007 (Sketchfab) — CC BY 4.0',
  },
  'WRX-IMP': {
    data: 'wrx', paint: /^wrxM_CarPaint(Normal)?_Max1$/, head: /^wrxM_LightGlassNormal_Clear_Low1$/, tail: /^wrxM_LightGlass_Red_Low1$|^varisM_Light_Taillight/, driverX: 0.37, lamp: { x: 0.66, y: 0.98 }, belt: 0.72, wsBase: 0.78, wingY: 0.95, // lamp：ブレーキランプの光の位置（素材・テクスチャの赤だとバンパーの反射板を拾う）
    credit: 'WRX-IMPの3Dモデル："2012 Varis Subaru Impreza WRX STI GRB Ver." by Ddiaz Design (Sketchfab) — CC BY-NC-SA 4.0（非営利・継承）',
  },
  'NSX-NA1': {
    data: 'na1', paint: /^Material\.005$/, glass: /^Material\.033$/, head: /(?!)/, tail: /(?!)/, driverX: -0.37, belt: 0.62, wsBase: 0.95, wingY: 0.82,
    credit: 'NSX-NA1の3Dモデル："1990 Honda NSX" by lilModels (Sketchfab) — CC BY 4.0',
  },
  'NSX-NA2': {
    data: 'na2', paint: /^Vehicle_Exterior_mm_ext$/, head: /(?!)/, tail: /(?!)/, driverX: -0.37, belt: 0.62, wsBase: 0.95, wingY: 0.82,
    credit: 'NSX-NA2の3Dモデル："2002 Honda NSX-R NA2" by SIU Car Garage (Sketchfab) — CC BY-NC 4.0（非営利）',
  },
  'RX7-FC': {
    data: 'fc', paint: /^RX-7_FC_Paint$/, head: /(?!)/, tail: /^Red_Glass$/, driverX: -0.37, belt: 0.64, wsBase: 0.62, wingY: 0.85,
    credit: 'RX7-FCの3Dモデル："1990 Mazda RX-7 Savanna Infini III FC3S" by Galaxy Car Showroom (Sketchfab) — CC BY 4.0',
  },
  'RX7-FD': {
    data: 'fd', paint: /^Material$/, head: /(?!)/, tail: /^redglass$/, driverX: -0.37, belt: 0.62, wsBase: 0.66, wingY: 0.85,
    credit: 'RX7-FDの3Dモデル："1999 Mazda RX-7 FD" by OUTPISTON (Sketchfab) — CC BY-NC-SA 4.0（非営利・継承）',
  },
  'R33-GTR': {
    data: 'r33', paint: /^body$/, head: /(?!)/, tail: /^rl33$|^rr33$/, driverX: -0.37, belt: 0.7, wsBase: 0.8, wingY: 0.95,
    credit: 'R33-GTRの3Dモデル："Nissan Skyline GTR r33" by Black Snow (Sketchfab) — CC BY 4.0',
  },
  'R32-GTR': {
    data: 'r32', paint: /^R32MI_1221010001_004$/, finish: { metalness: 0.45, roughness: 0.32 }, // 元は鏡のような金属（metalness 1）
    head: /(?!)/, tail: /(?!)/, driverX: -0.37, belt: 0.72, wsBase: 0.82, wingY: 0.95,
    credit: 'R32-GTRの3Dモデル："1989 Nissan Skyline GT-R (R32)" by Ddiaz Design (Sketchfab) — CC BY-NC-SA 4.0（非営利・継承）',
  },
  // リトラクタブルライトは閉じた状態のモデル（ヘッドライトのマテリアルなし）
  '180-SX': {
    data: 's180', paint: /^body_paint$/, head: /(?!)/, tail: /^headlight_brake(\.002)?$/, driverX: -0.36, belt: 0.64, wsBase: 0.64, wingY: 0.85,
    credit: '180-SXの3Dモデル："Nissan 180SX 1989 [Updated]" by Lexyc16 (Sketchfab) — CC BY-NC 4.0（非営利）',
  },
  // ライトは1つのマテリアル（R350081Mtl）に前後とも入っていて元から発光している
  'R35-GTR': {
    data: 'r35', paint: /^R350511Mtl$/, finish: { metalness: 0.45, roughness: 0.32 }, glass: /^R351Mtl$/, head: /(?!)/, tail: /(?!)/, driverX: -0.37, belt: 0.66, wsBase: 0.35, wingY: 0.95,
    credit: 'R35-GTRの3Dモデル："Nissan GT-R Spec V (R35)" by Mona x Supercars (Sketchfab) — CC BY 4.0',
  },
  // 1枚のテクスチャのモデル。白い部分を「Paint」（テクスチャ×塗装色）に分けてあるので、下半分の黒はそのまま（鉄仮面のツートン風）。窓ガラスなし
  'R30-RS': {
    data: 'r30', paint: /^Paint$/, head: /(?!)/, tail: /(?!)/, driverX: -0.37, belt: 0.72, wsBase: 0.78, wingY: 0.98,
    credit: 'R30-RSの3Dモデル："81\' Nissan Skyline DR30 (Police Interceptor)" by ashminggu (Sketchfab) — CC BY 4.0（パトカー装備を除いて改変）',
  },
  'EK9-CTR': {
    data: 'ek9', paint: /^hM_CarPaint_Max1$/, head: /^hM_LightGlassNormal_Clear_Low1$/, tail: /^hM_LightGlassNormal_Red_Low1$/, driverX: -0.37, belt: 0.72, wsBase: 0.78, wingY: 1.0,
    credit: 'EK9-CTRの3Dモデル："2000 Honda Civic Type-R EK9" by OUTPISTON (Sketchfab) — CC BY-NC-SA 4.0（非営利・継承）',
  },
  // R30-RS と同じ作り方（白い部分を「Paint」に分離）。窓ガラスなし
  'AE86-LV': {
    data: 'ae86', paint: /^Paint$/, head: /(?!)/, tail: /(?!)/, driverX: -0.37, belt: 0.7, wsBase: 0.72, wingY: 0.95,
    credit: 'AE86-LVの3Dモデル："AE86 Levin Hatchback (White - Doors/Hood open)" by ashminggu (Sketchfab) — CC BY 4.0（ドア・ボンネットを閉じて改変）',
  },
  // テクスチャのないモデル（色は tools/car_model.mjs e46 でマテリアル名ごとに付けてある）。左ハンドル。4ドアのセダン
  'M3-E46': {
    data: 'e46', paint: /^e46racing_body$/, head: /head$|lowbeam|highbeam|runninglight|peredfari/, tail: /tail|stopb|fonar/, driverX: 0.37, belt: 0.74, wsBase: 0.8, wingY: 1.0,
    credit: 'M3-E46の3Dモデル："BMW 3-Series E46 1998-2006" by Mercedesiarz_2025 (Sketchfab) — CC BY 4.0（候補部品の削除・色付け・ホイール配置・タイヤ追加で改変）',
  },
  // 992型（2022）のモデル。リアウイングはモデルに付いている
  'GT3-997': {
    data: 'gt3', paint: /^Porsche_911GT3_2022Paint_Material$/, head: /(?!)/, tail: /^RED_GLASS$/, driverX: 0.37, belt: 0.66, wsBase: 0.7, wingY: 0.95,
    credit: 'GT3-997の3Dモデル："Porsche 911 GT3" by Outlaw Games (Sketchfab) — CC BY-NC 4.0（非営利）',
  },
  // 982型（718）のモデル。低ポリゴン（約1.8万）
  'CAYMAN-S': {
    data: 'cayman', paint: /^Bonnetrefblend/, head: /^Puncheffnuminnernalphaalphaita/, tail: /(?!)/, driverX: 0.37, belt: 0.66, wsBase: 0.68, wingY: 0.9,
    credit: 'CAYMAN-Sの3Dモデル："Porsche 718 Cayman" by Mona x Supercars (Sketchfab) — CC BY 4.0',
  },
  // 前期型の2ドアのモデルを後期型の外装に改変。左ハンドル（tools/e30_model.mjs）
  'E30-325': {
    data: 'e30', paint: /^E30_paint$/, head: /^E30_(head|fog)$/, tail: /^E30_tail$/, kit: true, driverX: 0.355, belt: 0.79, wsBase: 0.79, wingY: 0.9, lip: [0.215, 1.86], skirtY: 0.2,
    credit: 'E30-325の3Dモデル："(Low-poly) BMW E30 (free download)" by KrStolorz (Sketchfab) — CC BY 4.0（バンパー・灯火・ホイール・レース用の室内などを作り直して改変）',
  },
};
export const GLB_CREDITS = Object.values(GLB_CARS).map((c) => c.credit);
const templates = {};
let loading = null;

// dist/models/ の場所（game.js と同じフォルダの models/）。読み込み中に決める
const MODEL_DIR = (() => {
  const src = typeof document !== 'undefined' && document.currentScript && document.currentScript.src;
  return src ? src.replace(/[^/]*$/, 'models/') : 'dist/models/';
})();
// dist/models/<name>.js を読み込み、GLB のデータ（ArrayBuffer）を返す（失敗したら null）
function loadModelData(name) {
  return new Promise((resolve) => {
    const store = (window.__glbData = window.__glbData || {});
    const take = () => {
      const b64 = store[name];
      delete store[name];
      if (!b64) return null;
      const bin = atob(b64), buf = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
      return buf.buffer;
    };
    const s = document.createElement('script');
    s.src = MODEL_DIR + name + '.js';
    s.onload = () => { s.remove(); resolve(take()); };
    s.onerror = () => { s.remove(); console.error(`モデル ${s.src} が見つからない`); resolve(null); };
    document.head.appendChild(s);
  });
}

// 全モデルを読み込む（失敗した車種は簡易モデルのまま）
export function loadGlbCars() {
  if (!loading) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    loading = Promise.all(Object.entries(GLB_CARS).map(([id, c]) => loadModelData(c.data).then((buf) => new Promise((resolve) => {
      if (!buf) { resolve(); return; }
      loader.parse(buf, '', (gltf) => { templates[id] = gltf.scene; resolve(); }, (e) => { console.error(`${id}のモデルの読み込みに失敗`, e); resolve(); });
    }))));
  }
  return loading;
}
export const hasGlbModel = (id) => !!templates[id];

const blackMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.6 });

// carDef: 車種データ, color: ボディ色, opts: { aero, wing }
export function buildGlbCarModel(carDef, color, opts = {}) {
  const cfg = GLB_CARS[carDef.id];
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const src = templates[carDef.id].clone(true);
  const L = carDef.length, W = carDef.width, H = carDef.height;
  const wheels = [];
  const lightsFront = [];
  const tailMats = [];
  const paint = new THREE.Color(color);
  // マテリアルは個体ごとに複製（塗装色・ライトの発光を個別に変える）
  const matCache = new Map();
  const own = (m) => {
    if (!matCache.has(m)) {
      const c = m.clone();
      const n = m.name || '';
      if (cfg.paint.test(n)) { c.color.copy(paint); c.userData.paint = true; if (cfg.finish) Object.assign(c, cfg.finish); } // ボディ塗装（finish：金属感・つやの上書き）
      if (cfg.glass && cfg.glass.test(n)) { c.color.set(0x0c1016); c.transparent = true; c.opacity = 0.35; c.depthWrite = false; c.metalness = 0.2; c.roughness = 0.05; } // 不透明で作られた窓ガラス
      if (cfg.head.test(n)) { c.emissive = new THREE.Color(0xfff2cc); c.emissiveIntensity = 1.4; c.emissiveMap = c.map; lightsFront.push({ material: c }); }
      // テールランプ（レンズ）：ブレーキで明るく
      if (cfg.tail.test(n)) { c.emissive = new THREE.Color(0xff1a10); if (c.map) c.emissiveMap = c.map; c.emissiveIntensity = 0.7; tailMats.push(c); }
      matCache.set(m, c);
    }
    return matCache.get(m);
  };
  src.traverse((o) => { if (o.isMesh) { o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material); o.castShadow = false; } });
  const bodyNode = src.getObjectByName('body');
  if (cfg.kit) bodyNode.getObjectByName(opts.livery || opts.wing === 'race' ? 'street' : 'race')?.removeFromParent(); // 使わない方の部品を外す
  body.add(bodyNode);
  for (const name of ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR']) {
    const n = src.getObjectByName(name);
    const pivot = new THREE.Group();
    pivot.position.copy(n.position);
    const spin = new THREE.Group();
    n.position.set(0, 0, 0);
    spin.add(n);
    pivot.add(spin);
    root.add(pivot);
    wheels.push({ pivot, spin, front: name[6] === 'F' });
  }
  // ブレーキランプの光（テールランプの位置はモデルの後ろの形から推定。合わない車種は cfg.lamp { x, y } で指定）
  const brakeGlow = addBrakeGlow(body, rearLampPoints(carDef.id, bodyNode, W, { skip: (m) => cfg.paint.test(m.name || '') || !!(cfg.glass && cfg.glass.test(m.name || '')), ...(cfg.lamp || {}) }, tailMats.length ? (m) => tailMats.includes(m) : null));
  // syncCarModel は tailMat.emissiveIntensity を書き換えるので、複数マテリアルへ配る
  const tailMat = { set emissiveIntensity(v) { for (const m of tailMats) m.emissiveIntensity = v; } };
  // エアロパーツ（装着時のみ）
  const belt = cfg.wingY, hl = L / 2;
  const wingType = opts.wing;
  if (wingType === 'gt' || wingType === 'race') {
    const big = wingType === 'race' ? 1 : 0, hy = 0.36 + big * 0.1; // レース用エアロ：高く大きいウイング
    const wing = new THREE.Group();
    const plane = new THREE.Mesh(new THREE.BoxGeometry(W * (0.92 + big * 0.06), 0.04, 0.3 + big * 0.08), blackMat);
    plane.position.y = belt + hy; wing.add(plane);
    if (big) for (const sx of [-1, 1]) { const ep = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.16, 0.42), blackMat); ep.position.set(sx * W * 0.49, belt + hy - 0.04, 0); wing.add(ep); }
    for (const sx of [-1, 1]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, hy, 0.12), blackMat); st.position.set(sx * W * 0.3, belt + hy / 2, 0); wing.add(st); }
    wing.position.z = -hl + 0.3;
    body.add(wing);
  }
  const AP = opts.aero ? PART_BY_ID[opts.aero] : null;
  if (AP?.lip) {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(W * (AP.race ? 0.98 : 0.9), 0.035, AP.race ? 0.28 : 0.16), blackMat);
    lip.position.set(0, cfg.lip?.[0] ?? 0.13, cfg.lip?.[1] ?? hl - 0.08); body.add(lip);
  }
  if (AP?.skirt) {
    for (const sx of [-1, 1]) { const sk = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, L * 0.45), blackMat); sk.position.set(sx * (W / 2 - 0.06), cfg.skirtY ?? 0.14, 0); body.add(sk); }
  }
  // 影
  root.add(makeCarShadow(W, L)); // ぼかした楕円（共有。render/effects.js）
  // 運転席視点：実車の室内がモデルにあるので、車体は隠さない（ハンドル回転用のダミーのみ）
  const cockpit = new THREE.Group(); cockpit.visible = false; body.add(cockpit);
  const steeringWheel = new THREE.Object3D(); cockpit.add(steeringWheel);
  // カメラ位置の基準（cameras.js：運転席 = (−0.37, belt+0.34, wsBase−1.05)）
  root.userData = { exterior: [], body, wheels, lightsFront, tailMat, brakeGlow, cockpit, steeringWheel, paint: null, belt: cfg.belt, wsBase: cfg.wsBase, H, L, W, glb: true, driverX: cfg.driverX };
  return root;
}
