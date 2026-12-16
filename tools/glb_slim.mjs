// 車の3Dモデル（tools/car_model.mjs で作った GLB）を、見た目を損なわない程度に軽くする
// - ポリゴンの間引き：部品（マテリアル）ごとに強さを変える
//   ・ホイール・タイヤ・室内・エンジンなど（細かいが目立たない部品）：誤差 ERR_IN（既定 0.004）まで、最大 RATIO_IN（既定 0.3）倍まで減らす
//   ・ボディなどそれ以外：減らさない（わずかな間引きでも映り込みが波打つため。ERR_BODY>0 で有効）
//   ・部品の境目は動かさない（lockBorder：パネルの間に隙間が出ないように）
// - 同じ部品・同じマテリアルの細かいメッシュはまとめる（join：数千個に分かれたモデルは JSON だけで数MBになるため）
// - テクスチャ：長辺 512px までに縮小（WebP）
// - メッシュ圧縮：meshopt（high：法線・UV もフィルタで圧縮）
// usage: node tools/glb_slim.mjs <in.glb> <out.glb>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, join, simplifyPrimitive, textureCompress, meshopt, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import fs from 'fs';

const [inp, out] = process.argv.slice(2);
const ERR_IN = +(process.env.ERR_IN || 0.004), RATIO_IN = +(process.env.RATIO_IN || 0.3), ERR_BODY = +(process.env.ERR_BODY || 0);
const INNER = /wheel|rim|tire|tyre|rubber|interior|cabin|engine|gauge|brake|call?iper|exhaust|seat|leather|suede|dash|aluminium|metal/i;
await MeshoptDecoder.ready; await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(inp);
const tris = (p) => (p.getIndices()?.getCount() || p.getAttribute('POSITION').getCount()) / 3;
const triCount = () => doc.getRoot().listMeshes().reduce((a, m) => a + m.listPrimitives().reduce((b, p) => b + tris(p), 0), 0);
const t0 = triCount();
// ゲームが名前で探すのは body と wheel_FL/FR/RL/RR だけ。それ以外の名前を消してから join（名前付きは別々に残る）
const KEEP = /^(body|wheel_(FL|FR|RL|RR))$/;
for (const n of doc.getRoot().listNodes()) if (!KEEP.test(n.getName())) n.setName('');
for (const m of doc.getRoot().listMeshes()) m.setName('');
await doc.transform(dedup(), join({ keepNamed: true }), weld());
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
  if (p.getMode() !== 4 || !p.getIndices() || tris(p) < 500) continue;
  const inner = INNER.test(p.getMaterial()?.getName() || '');
  if (!inner && !ERR_BODY) continue;
  simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: inner ? RATIO_IN : 0.5, error: inner ? ERR_IN : ERR_BODY, lockBorder: true });
}
await doc.transform(
  prune(), reorder({ encoder: MeshoptEncoder }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 80 }),
  meshopt({ encoder: MeshoptEncoder, level: process.env.LEVEL || 'high' }),
);
await io.write(out, doc);
console.log(`${inp}: ${t0} → ${triCount()} tris, ${(fs.statSync(inp).size / 1024).toFixed(0)}K → ${(fs.statSync(out).size / 1024).toFixed(0)}K`);
