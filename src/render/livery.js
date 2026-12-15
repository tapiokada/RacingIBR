// レーシングカーのカラーリング（ステッカー）：車体の形に沿わせたデカールを貼る
// - レーシングストライプ（ボンネット→ルーフ→トランク。窓ガラスの上は切れる）
// - 左右のドア：ゼッケン（丸）・チーム名・斜めのライン・スポンサーのステッカー列
// - ボンネット：メインスポンサー
// 車体へ真上・真横から光線を当てて当たった点で格子を作る（塗装のマテリアル userData.paint に当たった所だけ貼る）。
// 形は車種ごとに同じなので、格子（ジオメトリ）は車種ごとに使い回す。
import * as THREE from 'three';
import { canvasTex } from './world.js';

const geoCache = new Map();
const ray = new THREE.Raycaster();
const isPaint = (hit) => {
  const m = Array.isArray(hit.object.material) ? hit.object.material[hit.face?.materialIndex ?? 0] : hit.object.material;
  return !!(m && m.userData && m.userData.paint);
};

// P(u,v) から dir へ光線を当てて格子を作る。当たらない・塗装以外の頂点を含む三角形は捨てる
function conform(target, nu, nv, P, dir, eps = 0.008) {
  const pos = [], uv = [], ok = [];
  const o = new THREE.Vector3(), n = new THREE.Vector3(), d = dir.clone().normalize();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv;
    P(u, v, o);
    ray.set(o, d); ray.far = 20;
    // 一番手前の面。塗装の上に重なった薄い層（クリア層など）なら、3cm 以内の塗装の面を採る
    const hits = ray.intersectObjects(target, false);
    const hit = hits.length ? hits.find((h) => h.distance - hits[0].distance < 0.03 && isPaint(h)) : null;
    if (hit) {
      n.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
      if (n.dot(d) > 0) n.negate();
      pos.push(hit.point.x + n.x * eps, hit.point.y + n.y * eps, hit.point.z + n.z * eps);
      ok.push(1);
    } else { pos.push(o.x, o.y, o.z); ok.push(0); }
    uv.push(u, v);
  }
  const idx = [];
  const at = (i, j) => j * (nu + 1) + i;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), e = at(i, j + 1);
    if (ok[a] && ok[b] && ok[c]) idx.push(a, b, c);
    if (ok[a] && ok[c] && ok[e]) idx.push(a, c, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function decalMat(tex) {
  return new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.05, roughness: 0.4, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false, side: THREE.DoubleSide });
}

// 文字の幅に合わせて縮める
function fitText(c, s, x, y, maxW, font) {
  c.font = font;
  const w = c.measureText(s).width;
  c.save(); c.translate(x, y); if (w > maxW) c.scale(maxW / w, 1); c.fillText(s, 0, 0); c.restore();
}

const STICKER_COLORS = [['#ffd23f', '#111'], ['#111', '#fff'], ['#e8202a', '#fff'], ['#1f6fe0', '#fff'], ['#fff', '#e8202a'], ['#2ee6a8', '#111']];

// 横（ドア）のテクスチャ：u = 0 が車の前
function sideTexture(L) {
  return canvasTex(1024, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    // 斜めのライン（下側・後ろへ太くなる）
    c.fillStyle = L.accent;
    c.beginPath(); c.moveTo(0, h * 0.86); c.lineTo(w, h * 0.5); c.lineTo(w, h); c.lineTo(0, h); c.fill();
    c.fillStyle = L.stripe;
    c.beginPath(); c.moveTo(0, h * 0.78); c.lineTo(w, h * 0.38); c.lineTo(w, h * 0.46); c.lineTo(0, h * 0.84); c.fill();
    // ゼッケン（ドアの前寄り）
    const nx = w * 0.42, ny = h * 0.42, r = h * 0.3;
    c.fillStyle = '#fff'; c.beginPath(); c.arc(nx, ny, r, 0, Math.PI * 2); c.fill();
    c.lineWidth = 10; c.strokeStyle = '#111'; c.stroke();
    c.fillStyle = '#111'; c.textAlign = 'center'; c.textBaseline = 'middle';
    fitText(c, L.num, nx, ny + 4, r * 1.6, `900 ${Math.round(r * 1.25)}px sans-serif`);
    // チーム名（ドアの後ろ寄り）
    c.textAlign = 'left'; c.fillStyle = L.stripe;
    fitText(c, L.team, w * 0.58, h * 0.2, w * 0.4, `italic 900 ${Math.round(h * 0.17)}px sans-serif`);
    // スポンサーのステッカー（前フェンダー・後ろフェンダー）
    const sp = L.sponsors.length ? L.sponsors : ['IBR'];
    sp.forEach((s, i) => {
      const [bg, fg] = STICKER_COLORS[i % STICKER_COLORS.length];
      const x = i % 2 ? w * 0.04 : w * 0.78, y = h * (0.04 + Math.floor(i / 2) * 0.17) + (i % 2 ? 0 : h * 0.17);
      const sw = w * (i % 2 ? 0.2 : 0.19), sh = h * 0.14;
      c.fillStyle = bg; c.fillRect(x, y, sw, sh);
      c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
      fitText(c, s, x + sw / 2, y + sh / 2 + 2, sw * 0.9, `900 ${Math.round(sh * 0.62)}px sans-serif`);
    });
  }, false);
}

// ボンネット・ストライプのテクスチャ：canvas の上 = 車の前（後ろから見て読める向き）、左 = 車の左（+x）
function topTexture(L) {
  return canvasTex(256, 1024, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    // 2本のストライプ（細い縁取り）
    for (const cx of [w * 0.3, w * 0.7]) {
      c.fillStyle = '#111'; c.fillRect(cx - w * 0.13, 0, w * 0.26, h);
      c.fillStyle = L.stripe; c.fillRect(cx - w * 0.11, 0, w * 0.22, h);
    }
    // ボンネットのメインスポンサー（前寄り）
    c.save(); c.translate(w / 2, h * 0.17);
    c.fillStyle = '#fff'; c.fillRect(-w * 0.46, -h * 0.045, w * 0.92, h * 0.09);
    c.fillStyle = '#111'; c.textAlign = 'center'; c.textBaseline = 'middle';
    fitText(c, L.main, 0, 3, w * 0.86, `900 ${Math.round(h * 0.06)}px sans-serif`);
    c.restore();
    // ルーフのゼッケン
    c.save(); c.translate(w / 2, h * 0.52);
    c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, w * 0.2, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#111'; c.textAlign = 'center'; c.textBaseline = 'middle';
    fitText(c, L.num, 0, 4, w * 0.3, `900 ${Math.round(w * 0.24)}px sans-serif`);
    c.restore();
  }, false);
}

// root：buildCarModel の車。livery：{ num, team, main, sponsors[], stripe, accent }
export function applyLivery(root, carDef, livery) {
  const L = { num: '86', team: 'TEAM OVERTAKE', main: 'TEAM OVERTAKE', sponsors: [], stripe: '#d8101e', accent: '#111111', ...livery };
  const body = root.userData.body;
  root.updateMatrixWorld(true);
  const W = carDef.width, Ln = carDef.length, H = carDef.height;
  let g = geoCache.get(carDef.id);
  if (!g) {
    // 光線を当てるのは車体のメッシュだけ（ブレーキランプの光などのスプライトは除く）
    const meshes = [];
    body.traverse((o) => { if (o.isMesh && o.visible && o.geometry?.attributes?.position) meshes.push(o); });
    // 上面：x は車幅の 0.6、z は全長の 0.98（前 → 後ろ）
    const top = conform(meshes, 10, 70, (u, v, o) => o.set((0.5 - u) * W * 0.6, H + 2, (0.49 - v * 0.98) * Ln), new THREE.Vector3(0, -1, 0));
    // 横：ドアから前後フェンダー（全長の 0.86）、高さはタイヤの上から窓の下まで
    const side = (s) => conform(meshes, 48, 12, (u, v, o) => o.set(s * (W + 1), 0.3 + v * (H * 0.42), s > 0 ? (0.43 - u * 0.86) * Ln : (u * 0.86 - 0.43) * Ln), new THREE.Vector3(-s, 0, 0));
    g = { top, left: side(1), right: side(-1) };
    geoCache.set(carDef.id, g);
  }
  const sideMat = decalMat(sideTexture(L)); // 横の格子は v=0 が下（flipY で canvas の上 = v=1）
  const topTex = topTexture(L);
  topTex.flipY = false; // 上面の格子は v=0 が前 = canvas の上
  const grp = new THREE.Group();
  grp.name = 'livery';
  // +x 側は u を前→後ろ、−x 側は後ろ→前に張る：どちらも外から見て文字が左→右に読める
  grp.add(new THREE.Mesh(g.left, sideMat), new THREE.Mesh(g.right, sideMat), new THREE.Mesh(g.top, decalMat(topTex)));
  grp.traverse((o) => { o.renderOrder = 2; });
  body.add(grp);
  return root;
}
