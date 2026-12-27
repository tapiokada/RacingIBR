// バトルの間だけ、急な角の外側（柵・壁の内側の面）に矢印の板を置く。位置はコースの線と角の曲がり（data/courseTurns.js）から決めるので、柵の形を変えてもそのまま使える
//   const A = courseArrows(scene, path); … A.dispose()　／　arrowBoards(path) は three を使わない計算だけ（試験 tools/course_turns_test.mjs）
// 描画 1 回（板を全部 1 つの形にまとめ、絵も 1 枚。1 枚 4 三角形）
import * as THREE from 'three';
import { courseTurns } from '../data/courseTurns.js';

const W = 1.5, H = 0.75, LOW = 0.75, GAP = 1.75, REACH = 16; // 板の大きさ・下の高さ・並べる間隔・壁を探す距離 [m]
// 板：{ x, y, z（中心の下の縁）, nx, nz（板の表の向き）, right（右向きの矢印か）, turn }
export function arrowBoards(path, { minAng = 55, maxR = 34, area = '' } = {}) {
  const pts = Array.from({ length: path.n }, (_, i) => [path.x[i], path.z[i]]), C = path.corridor, keep = C.levelY, out = [];
  const T = courseTurns(pts, { minAng, maxR }), scale = path.length / T.len;
  for (const t of T) {
    const len = (((t.e - t.s) % T.len) + T.len) % T.len, right = t.ang > 0, sg = right ? -1 : 1; // 外側は、曲がる向きの反対
    const row = [];
    // 角の入口の向きのまま進むと当たる壁：入口の線を正面に見て、突き当たりに並べる
    const q0 = path.posAt((t.s - 2 + path.length) % path.length), a0 = q0.i, fx = path.tx[a0], fz = path.tz[a0];
    for (let d = 0.35 * len; d <= len + 6; d += 0.5) {
      const q = path.posAt(((t.s + d) * scale) % path.length), i = q.i, [rx, rz] = path.normal(i), nx = rx * sg, nz = rz * sg; // 外へ
      if (nx * fx + nz * fz < 0.35) continue; // 手前から見て横向きの壁には置かない
      C.levelY = path.y?.[i] ?? 0; let k = 0; for (; k < REACH; k += 0.1) { const r = C.query(path.x[i] + nx * k, path.z[i] + nz * k); if (r.far || r.d > 0) break; }
      if (k >= REACH) continue;
      const x = path.x[i] + nx * (k - 0.08), z = path.z[i] + nz * (k - 0.08);
      if (row.length && Math.hypot(x - row.at(-1).x, z - row.at(-1).z) < GAP) continue;
      // 表は、壁の面の向きと手前の車の向きの中間へ
      let ux = -nx - fx * 0.6, uz = -nz - fz * 0.6; const l = Math.hypot(ux, uz) || 1;
      const low = area === 'yokohama' && (path.blocks || []).some((B) => { const X = B.bx - B.ax, Z = B.bz - B.az, u = Math.max(0, Math.min(1, ((x - B.ax) * X + (z - B.az) * Z) / (X * X + Z * Z || 1))); return Math.hypot(B.ax + X * u - x, B.az + Z * u - z) < 2; }) ? 1.05 : LOW; // 赤白の箱の所は、箱に隠れない高さに
      row.push({ x, low, y: (path.y?.[i] ?? 0) + low, z, nx: ux / l, nz: uz / l, right, turn: t });
    }
    // 多くても 5 枚（まん中から）
    const m = row.length >> 1; out.push(...row.slice(Math.max(0, m - 2), Math.max(0, m - 2) + 5));
  }
  C.levelY = keep; return out;
}

function arrowTex() {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d');
  g.fillStyle = '#101010'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#ffd400'; g.fillRect(6, 6, 244, 116);
  g.fillStyle = '#111'; for (const x of [40, 126]) { g.beginPath(); g.moveTo(x, 18); g.lineTo(x + 42, 18); g.lineTo(x + 88, 64); g.lineTo(x + 42, 110); g.lineTo(x, 110); g.lineTo(x + 46, 64); g.closePath(); g.fill(); } // 右向きの山形 2 つ
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
export function courseArrows(scene, path, area) {
  const B = arrowBoards(path, { area }); if (!B.length) return null;
  const pos = [], uv = [], idx = [];
  for (const b of B) {
    const ax = b.nz * W / 2, az = -b.nx * W / 2, v = pos.length / 3, u0 = b.right ? 0 : 1, u1 = 1 - u0; // (ax, az)：表から見て右
    pos.push(b.x - ax, b.y, b.z - az, b.x + ax, b.y, b.z + az, b.x + ax, b.y + H, b.z + az, b.x - ax, b.y + H, b.z - az);
    uv.push(u0, 0, u1, 0, u1, 1, u0, 1); idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
    // 足（柵の無い所で浮いて見えないように。絵の黒い縁を使う）
    const k = 0.05 / W * 2, p = v + 4; pos.push(b.x - ax * k, b.y - b.low, b.z - az * k, b.x + ax * k, b.y - b.low, b.z + az * k, b.x + ax * k, b.y, b.z + az * k, b.x - ax * k, b.y, b.z - az * k);
    uv.push(0.01, 0.01, 0.015, 0.01, 0.015, 0.02, 0.01, 0.02); idx.push(p, p + 1, p + 2, p, p + 2, p + 3);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
  const tex = arrowTex(), mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xd8d8d8 }), mesh = new THREE.Mesh(geo, mat); // 夜でも読めるように光の計算をしない
  mesh.name = 'courseArrows'; scene.add(mesh);
  // いま向かう角の板だけを見せる（S 字の先・折り返した先の、反対向きの矢印が重なって見えないように）。その先 60m 以上あいた次の角の板は、いっしょに見せる。角の終わり近く に来たら次の角も見せる
  const R = []; B.forEach((b, i) => { const r = R.at(-1); if (r && r.t === b.turn) r.n++; else R.push({ t: b.turn, i, n: 1 }); }); const T = path.length; let hint = -1;
  const update = (car) => { const p = path.project(car.x, car.z, hint); hint = p.i; if (R.length < 2) return; const go = (s) => (((s - p.s) % T) + T) % T; let a = 0, bd = 1e9; R.forEach((r, k) => { const d = go(r.t.e + 6); if (d < bd) { bd = d; a = k; } }); const b = R[a + 1], t = R[a].t, two = b && (go(t.e) > T / 2 || go(t.e) < (((t.e - t.s) % T + T) % T) * 0.2 || go(b.t.s) - go(t.e) > 60); geo.setDrawRange(R[a].i * 12, (R[a].n + (two ? b.n : 0)) * 12); };
  return { mesh, boards: B, update, dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); tex.dispose(); } };
}
