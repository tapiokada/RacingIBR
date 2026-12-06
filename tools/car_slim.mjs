// 変換済みの車の GLB を軽くする（ポリゴンの間引き・テクスチャの縮小）。dist/game.js に埋め込むので大きさを抑える。
// 使い方：node tools/car_slim.mjs <入力フォルダ> <出力フォルダ> [目標の三角形数=45000] [誤差の上限=0.001] [名前...]
// 三角形が目標より多いモデルだけ、meshopt の simplifyWithAttributes で目標まで（形の誤差の上限つき）減らす。
// 形だけで間引くと法線・UV がくずれて塗装の映り込みが白くまだらになるので、法線と UV も保つ（属性の重みつき）。テクスチャは 512px までに。
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize, weld, prune, dedup, textureCompress, meshopt, compactPrimitive } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const [src, dst, tgt = '45000', err = '0.001', ...names] = process.argv.slice(2);
const TARGET = +tgt;
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const tris = (doc) => { let t = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const i = p.getIndices(); t += (i ? i.getCount() : p.getAttribute('POSITION').getCount()) / 3; } return Math.round(t); };
// 1つのプリミティブを間引く（法線の重み 0.5、UV の重み 1）
function simplifyPrim(p, ratio, err) {
  const I = p.getIndices(), P = p.getAttribute('POSITION');
  if (!I || p.getMode() !== 4 || I.getCount() < 300) return;
  const n = P.getCount(), pos = new Float32Array(n * 3), N = p.getAttribute('NORMAL'), T = p.getAttribute('TEXCOORD_0');
  const stride = (N ? 3 : 0) + (T ? 2 : 0), attr = new Float32Array(n * Math.max(stride, 1)), w = [], e = [];
  if (N) w.push(0.5, 0.5, 0.5); if (T) w.push(1, 1);
  for (let i = 0; i < n; i++) {
    P.getElement(i, e); pos.set(e, i * 3);
    let o = i * stride; if (N) { N.getElement(i, e); attr[o++] = e[0]; attr[o++] = e[1]; attr[o++] = e[2]; } if (T) { T.getElement(i, e); attr[o++] = e[0]; attr[o++] = e[1]; }
  }
  const idx = new Uint32Array(I.getArray());
  const target = Math.max(3, Math.floor((idx.length * ratio) / 3) * 3);
  const [out] = stride ? MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attr, stride, w, null, target, err, []) : MeshoptSimplifier.simplify(idx, pos, 3, target, err, []);
  if (out.length < 3) return;
  const arr = n > 65535 ? out : new Uint16Array(out);
  p.setIndices(I.clone().setArray(arr));
  compactPrimitive(p);
}
fs.mkdirSync(dst, { recursive: true });
for (const f of fs.readdirSync(src).filter((f) => f.endsWith('.glb') && (!names.length || names.includes(path.basename(f, '.glb'))))) {
  const doc = await io.read(path.join(src, f));
  const t0 = tris(doc);
  await doc.transform(dequantize(), weld());
  if (t0 > TARGET) for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) simplifyPrim(p, TARGET / t0, +err);
  await doc.transform(prune(), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 80 }), meshopt({ encoder: MeshoptEncoder, level: process.env.LEVEL || 'high' }));
  await io.write(path.join(dst, f), doc);
  const a = fs.statSync(path.join(src, f)).size;
  if (fs.statSync(path.join(dst, f)).size >= a) fs.copyFileSync(path.join(src, f), path.join(dst, f)); // 小さくならなければ元のまま
  const b = fs.statSync(path.join(dst, f)).size;
  console.log(f.padEnd(10), `${t0} → ${tris(doc)} tri`, `${(a / 1e6).toFixed(2)} → ${(b / 1e6).toFixed(2)} MB`);
}
