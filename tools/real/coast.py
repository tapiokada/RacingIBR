# 南横浜の海岸線・運河・川の線（国土地理院 基盤地図情報の地図タイル）から、水面の 2m 格子と岸の線を作る → src/data/yokohama_coast.js
#   使い方：python3 tools/real/coast.py <基盤地図情報の地図タイル（z18 の json）のフォルダ>
import json, os, sys, glob, base64, math, subprocess
import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import LineString, Polygon, box
from shapely.ops import polygonize, unary_union
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
Y = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', "import Y from './src/data/yokohama.js'; const {coast,rivers,piers,terrain}=Y; console.log(JSON.stringify({coast,rivers,piers,terrain}))"], cwd=ROOT))
X0, Z0, W, H, C = -11640, 23160, 2690, 2615, 2; OX, OZ = -8950, 25800
T = Y['terrain']; wet = np.unpackbits(np.frombuffer(base64.b64decode(T['wet']), np.uint8), bitorder='little')[:T['nx'] * T['nz']].reshape(T['nz'], T['nx'])
B = box(X0 - 60, Z0 - 60, X0 + W * C + 60, Z0 + H * C + 60)
# 線：基盤地図情報の海岸線と水涯線。橋や暗きょで途切れる所があるので、タイルの境目の線も足して面に分け、面ごとに水か陸かを決める
KX = math.cos(math.radians(35.672)) * 111320; L = []; E = set()
for f in glob.glob(sys.argv[1] + '/*.json'):
    try: D = json.load(open(f))
    except Exception: continue
    tx, ty = map(int, os.path.basename(f)[:-5].split('_')); n = 2 ** 18; lat = lambda y: math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))
    x0, x1 = [((tx + k) / n * 360 - 180 - 139.755) * KX for k in (0, 1)]; z0, z1 = [-(lat(ty + k) - 35.672) * 110574 for k in (0, 1)]; hit = False
    for q in D['features']:
        pr = q['properties']
        if q['geometry']['type'] != 'LineString' or (pr.get('class'), pr.get('type')) not in (('Cstline', '海岸線'), ('WL', '水涯線（河川）')): continue
        c = [((x - 139.755) * KX, -(z - 35.672) * 110574) for x, z in q['geometry']['coordinates']]; hit = True
        if len(c) > 1: L.append(LineString(c))
    E |= {(round(x0), round(z0), round(x1), round(z0)), (round(x0), round(z1), round(x1), round(z1)), (round(x0), round(z0), round(x0), round(z1)), (round(x1), round(z0), round(x1), round(z1))}
EL = [LineString([(a - 1, b - 1 if a == c else b), (c + 1 if a != c else c, d + 1 if a == c else d)]) if a != c else LineString([(a, b - 1), (a, d + 1)]) for a, b, c, d in E]
cells = [q for q in polygonize(unary_union(L + EL + [B.exterior])) if q.area > 3]
def share(p):
    x0, z0, x1, z1 = p.bounds; s = n = 0; st = max(10, math.sqrt(p.area) / 30)
    from shapely.prepared import prep
    q = prep(p); from shapely.geometry import Point
    for x in np.arange(x0 + st / 2, x1, st):
        for z in np.arange(z0 + st / 2, z1, st):
            if not q.contains(Point(x, z)): continue
            i, j = round((x - T['x0']) / T['cell']), round((z - T['z0']) / T['cell'])
            if 0 <= i < T['nx'] and 0 <= j < T['nz']: s += int(wet[j, i]); n += 1
    if not n: c = p.representative_point(); i, j = round((c.x - T['x0']) / T['cell']), round((c.y - T['z0']) / T['cell']); return float(wet[min(max(j, 0), T['nz'] - 1), min(max(i, 0), T['nx'] - 1)])
    return s / n
S = [(p, share(p)) for p in cells]; print([(round(p.area), round(s, 2)) for p, s in sorted(S, key=lambda a: -a[0].area)[:16]])
water = unary_union([p for p, s in S if s > .5 and p.area < 1e6]).buffer(1, join_style=2).buffer(-1, join_style=2).intersection(B)
G = [g for g in getattr(water, 'geoms', [water]) if g.geom_type == 'Polygon' and g.area > 100]
m = Image.new('L', (W, H)); d = ImageDraw.Draw(m); f = lambda c: [((x - X0) / C - .5, (z - Z0) / C - .5) for x, z in c.coords]
for g in G: d.polygon(f(g.exterior), fill=1); [d.polygon(f(h), fill=0) for h in g.interiors]
a = np.asarray(m).copy(); out = Image.new('L', (W, H)); do = ImageDraw.Draw(out); [do.polygon(f(p.exterior), fill=1) or [do.polygon(f(h), fill=0) for h in p.interiors] for p, _ in S if p.area > 1e6]  # タイルの無い所は、地形の格子（10m）の水面
jj, ii = np.mgrid[0:H, 0:W]; big = wet[np.clip(np.rint((Z0 + (jj + .5) * C - T['z0']) / T['cell']).astype(int), 0, T['nz'] - 1), np.clip(np.rint((X0 + (ii + .5) * C - T['x0']) / T['cell']).astype(int), 0, T['nx'] - 1)]
o = np.asarray(out) > 0; a[o] = big[o]; M = a; isw = lambda x, z: M[min(max(int((z - Z0) / C), 0), H - 1), min(max(int((x - X0) / C), 0), W - 1)]
a = a.ravel(); run = []; cur = 0; i = 0; ch = np.concatenate([[0], np.flatnonzero(np.diff(a)) + 1, [len(a)]]); start = int(a[0])
for u, v in zip(ch, ch[1:]):  # 陸・水・陸…の長さ（u16、長い所は 0 をはさんで分ける）
    n = int(v - u)
    while n > 65535: run += [65535, 0]; n -= 65535
    run.append(n)
shore = []
for g in G:
    for r in [g.exterior, *g.interiors]:
        r = r.simplify(.5); c = [(round((x - OX) * 10), round((z - OZ) * 10)) for x, z in r.coords]; part = []
        for k in range(len(c)):
            edge = False
            if k:  # 両側とも水、両側とも陸の線（タイルの境目・範囲の縁）は岸ではない
                (ax, az), (bx, bz) = [(q[0] / 10 + OX, q[1] / 10 + OZ) for q in (c[k - 1], c[k])]; l = math.hypot(bx - ax, bz - az) or 1; nx, nz = -(bz - az) / l * 3.2, (bx - ax) / l * 3.2; mx, mz = (ax + bx) / 2, (az + bz) / 2; edge = isw(mx + nx, mz + nz) == isw(mx - nx, mz - nz)
            if edge:
                if len(part) > 1: shore.append(part)
                part = []
            part.append(c[k])
        if len(part) > 1: shore.append(part)
flat = []
for s in shore: flat += [len(s)] + [min(32767, max(-32768, v)) for p in s for v in p]
b = lambda t, v: base64.b64encode(np.asarray(v, t).tobytes()).decode()
open(os.path.join(ROOT, 'src/data/yokohama_coast.js'), 'w').write('// 自動生成（tools/real/coast.py）。水面の格子（陸・水…の長さ u16）と岸の線（点の数, x, z [dm]…）。国土地理院「基盤地図情報」を加工\nexport default ' + json.dumps(dict(start=start, x0=X0, z0=Z0, w=W, h=H, cell=C, origin=[OX, OZ], run=b('<u2', run), shore=b('<i2', flat))) + ';\n')
print('water', round(a.mean(), 3), 'wet', round(wet.mean(), 3), 'shore', len(shore), len(flat), 'run', len(run))
