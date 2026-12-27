# 南横浜の海ぞいの公園・広場（赤レンガパーク・象の鼻パーク・山下公園）の地面の区画と、山下臨港線プロムナードの中心線を src/data/yoko_parks.js に書く。
# 形は OSM（garden＝芝・植え込み、pedestrian＝舗装）、色は区画の中の航空写真の色の中央値（写真そのものは入れない）。バラ園の花壇の並びは写真から 0.5m の升で読む。
# usage: python3 tools/real/yoko_parks.py <REAL の置き場>
import sys, json, math, base64
import numpy as np, pandas as pd, shapely
from PIL import Image
REAL = sys.argv[1]; HERE = __file__.rsplit('/', 1)[0]; Image.MAX_IMAGE_PIXELS = None
KX = math.cos(math.radians(35.672)) * 111320
geom = lambda w: shapely.transform(shapely.from_wkb(w), lambda c: np.c_[(c[:, 0] - 139.755) * KX, -(c[:, 1] - 35.672) * 110574])
nm = lambda n: (n or {}).get('primary') or '' if isinstance(n, dict) else ''
IM = Image.open(REAL + '/yoko_photo.jpg'); X0, Z0 = -11640, 23160
RECT = [[-10232, 24180, 292, 264], [-10240, 24444, 300, 356], [-9862, 24756, 500, 440]]  # x, z, 幅, 奥行き
d = pd.read_parquet(REAL + '/yoko_land_use.parquet'); d = d[d['class'].isin(['garden', 'pedestrian', 'grass', 'flowerbed'])]
P = [(geom(r['geometry']), r['class'], nm(r['names'])) for _, r in d.iterrows()]; out = []
def med(g):  # 区画の中の写真の色（木の緑・影・人やテントを除くため中央値。緑の区画と舗装で使い分ける）
    a, b, c, e = g.bounds; a = max(a, X0 + 1); w = np.asarray(IM.crop((int((a - X0) * 2), int((b - Z0) * 2), int((c - X0) * 2) + 1, int((e - Z0) * 2) + 1)), float); h, W, _ = w.shape
    X, Z = np.meshgrid(a + (np.arange(W) + .5) / 2, b + (np.arange(h) + .5) / 2); m = shapely.contains_xy(g, X, Z)
    return w[m] if m.sum() > 8 else None
for x, z, w, h in RECT:
    R = shapely.box(x, z, x + w, z + h); L = []
    for g, k, n in P:
        q = g.intersection(R)
        for s in getattr(q, 'geoms', [q]):
            if s.geom_type != 'Polygon' or s.area < 6 or g.area > 60000: continue
            px = med(s)
            if px is None: continue
            gr = px[:, 1] - np.maximum(px[:, 0], px[:, 2]) > 4
            if k == 'pedestrian': c = np.median(px[~gr] if (~gr).sum() > 8 else px, 0); t = 0
            else: c = np.median(px, 0); t = 1 if gr.mean() > .35 else 0
            s = s.simplify(.15); ring = lambda r: [round((v - o) * 10) for p in list(r.coords)[:-1] for v, o in zip(p, (x, z))]
            L.append((s.area, [t, '%02x%02x%02x' % tuple(int(v) for v in c)] + [ring(s.exterior)] + [ring(i) for i in s.interiors]))
    L.sort(key=lambda e: -e[0]); out.append(dict(r=[x, z, w, h], p=[e[1] for e in L]))
# バラ園（未来のバラ園・沈んだ庭）：0.5m の升で 1＝植え込み 0＝園路
g = next(p[0] for p in P if p[2] == '未来のバラ園'); a, b, c, e = [math.floor(v) for v in g.bounds]; c += 1; e += 1
A = np.asarray(IM.crop(((a - X0) * 2, (b - Z0) * 2, (c - X0) * 2, (e - Z0) * 2)), float); bed = (A[..., 1] - A[..., 0] > 3); X, Z = np.meshgrid(a + (np.arange(A.shape[1]) + .5) / 2, b + (np.arange(A.shape[0]) + .5) / 2); ins = shapely.contains_xy(g, X, Z)
rose = dict(x=a, z=b, w=A.shape[1], h=A.shape[0], d=base64.b64encode(np.packbits((bed & ins).ravel()).tobytes()).decode(), m=base64.b64encode(np.packbits(ins.ravel()).tobytes()).decode()); print('バラ園', A.shape, bed[ins].mean())
f = pd.read_parquet(REAL + '/yoko_infra.parquet'); q = [(geom(r['geometry']), r['class']) for _, r in f.iterrows() if nm(r['names']) == '山下臨港線プロムナード']; ln = next(v[0] for v in q if v[0].geom_type == 'LineString'); pg = next(v[0] for v in q if v[0].geom_type == 'Polygon')
prom = dict(line=[[round(x, 1), round(z, 1)] for x, z in ln.coords], w=round(2 * float(np.median([pg.exterior.distance(shapely.Point(p)) for p in list(ln.coords)[3:-3]])), 2)); print('遊歩道 幅', prom['w'], '延長', round(ln.length))
t = json.dumps(dict(parks=out, rose=rose, prom=prom), separators=(',', ':')); open(HERE + '/../../src/data/yoko_parks.js', 'w').write('// 海ぞいの公園の地面の区画（OSM の形・写真の色）、バラ園の並び、山下臨港線プロムナードの中心線（OSM）。tools/real/yoko_parks.py で作る。手で直さない\n// parks[].r：範囲 [x,z,幅,奥行き]／p：[芝なら1, 色, 外周 dm, 穴…]（大きい順）\nexport const YOKO_PARKS = ' + t + ';\n')
print(len(t), [len(o['p']) for o in out]); [print(e[:2], len(e[2]) // 2) for o in out for e in o['p'][:7]]
