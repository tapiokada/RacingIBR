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

// 車種ごとの貼り方の調整：
//  side: [下端の高さ, 高さの幅]（ボンネットの低い車で、横のステッカーが上の面へ回り込まないように）
//  jump: 1つの三角形の中の奥行きの差[m]の上限（グリルをまたいでバンパーまで伸びる・ボンネットの上へ流れるのを防ぐ）。あわせて、パネルの継ぎ目・ドアハンドルで抜けた所を隣の点から埋める
//  grid: 横の格子の細かさ
const FIT = { 'E30-325': { side: [0.27, 0.54], jump: 0.09, grid: [96, 24] } };

// P(u,v) から dir へ光線を当てて格子を作る。当たらない・塗装以外の頂点を含む三角形は捨てる
function conform(target, nu, nv, P, dir, eps = 0.008, jump = 0) {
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
  const depth = (a) => pos[a * 3] * d.x + pos[a * 3 + 1] * d.y + pos[a * 3 + 2] * d.z;
  if (jump) {
    // 継ぎ目のすき間から奥の面に当たった点（左右 2 点先より 1.2cm 以上奥）は貼れなかったことにする
    for (let j = 0; j <= nv; j++) { const deep = []; for (let i = 2; i + 2 <= nu; i++) { const a = at(i, j); if (ok[a] && ok[a - 2] && ok[a + 2] && depth(a) > Math.max(depth(a - 2), depth(a + 2)) + 0.012) deep.push(a); } for (const a of deep) ok[a] = 0; }
    // 左右（だめなら上下）へ 3 点以内にある、貼れた点どうしの間を直線で埋める
    const ok0 = ok.slice(), find = (a, step, n) => { for (let k = 1; k <= Math.min(3, n); k++) if (ok0[a + step * k]) return [a + step * k, k]; return null; };
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = at(i, j); if (ok0[a]) continue;
      for (const [p, q] of [[find(a, -1, i), find(a, 1, nu - i)], [find(a, -nu - 1, j), find(a, nu + 1, nv - j)]]) {
        if (!p || !q || Math.abs(depth(p[0]) - depth(q[0])) > 0.03) continue;
        const t = p[1] / (p[1] + q[1]);
        for (let k = 0; k < 3; k++) pos[a * 3 + k] = pos[p[0] * 3 + k] * (1 - t) + pos[q[0] * 3 + k] * t;
        ok[a] = 1; break;
      }
    }
  }
  const flat = (...v) => { if (!jump) return true; const q = v.map(depth); return Math.max(...q) - Math.min(...q) < jump; };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), e = at(i, j + 1);
    if (ok[a] && ok[b] && ok[c] && flat(a, b, c)) idx.push(a, b, c);
    if (ok[a] && ok[c] && ok[e] && flat(a, c, e)) idx.push(a, c, e);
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
    const fit = FIT[carDef.id] || {}, [sy, sh] = fit.side || [0.3, H * 0.42];
    // 上面：x は車幅の 0.6、z は全長の 0.98（前 → 後ろ）
    const top = conform(meshes, 10, 70, (u, v, o) => o.set((0.5 - u) * W * 0.6, H + 2, (0.49 - v * 0.98) * Ln), new THREE.Vector3(0, -1, 0), 0.008, fit.jump);
    // 横：ドアから前後フェンダー（全長の 0.86）、高さはタイヤの上から窓の下まで
    const side = (s) => conform(meshes, ...(fit.grid || [48, 12]), (u, v, o) => o.set(s * (W + 1), sy + v * sh, s > 0 ? (0.43 - u * 0.86) * Ln : (u * 0.86 - 0.43) * Ln), new THREE.Vector3(-s, 0, 0), 0.008, fit.jump);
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
