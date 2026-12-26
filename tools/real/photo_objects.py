# 航空写真（2px/m・国土地理院）から、実際に写っている車とコンテナの位置だけを読み取って src/data/real_objects.js を作る（写真そのものは入れない）
#   車：駐車場（data/*_real.js の areas）の中で、舗装と色の違う、車の大きさ（長さ 3.4〜6m・幅 1.4〜2.6m）のかたまり。1 つの駐車場に多くて 14 台、写っている数の 6 割まで
#   コンテナ：本牧ふ頭のヤードで、色の付いた 12.2×2.6m のます目
#   点：信号・横断歩道・バス停・自販機・郵便ポストの位置（© OpenStreetMap contributors。Overture Maps の infrastructure）
#   使い方：python3 tools/real/photo_objects.py <尼崎の写真> <横浜の写真> <尼崎の infra.parquet> <横浜の infra.parquet>
import sys, json, math, base64, os
import numpy as np
import pyarrow.parquet as pq
from shapely import wkb
from PIL import Image, ImageDraw
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
CITY = {'amagasaki': (sys.argv[1], -1000, -1440, (0, 0)), 'yokohama': (sys.argv[2], -11640, 23160, (-8950, 25800))}
def data(name):
    s = open(os.path.join(ROOT, 'src/data', name + '_real.js'), encoding='utf8').read(); s = s[s.index('export default') + 14:].strip().rstrip(';'); return json.loads(s)
# 写真で白線の枠の見える、地図データにない駐車場（卸売市場の東側の 3 面）
LOTS = {'amagasaki': [[-417.3, 188.7, -403.3, 205.3, -435.3, 240.7, -450.7, 228.7], [-460, 232.7, -440, 252.7, -456, 271.3, -478, 253], [-397.3, 170, -374.7, 174, -397.3, 196.7, -406.7, 188.7]], 'yokohama': []}
b64 = lambda a: base64.b64encode(np.asarray(a, '<i2').tobytes()).decode()
PT = {'traffic_signals': 'signal', 'crossing': 'cross', 'bus_stop': 'bus', 'vending_machine': 'vend', 'post_box': 'post'}; GEO = {'amagasaki': (sys.argv[3], 34.74, 135.43), 'yokohama': (sys.argv[4], 35.672, 139.755)}
out = {}
for name, (photo, X0, Z0, (OX, OZ)) in CITY.items():
    im = np.asarray(Image.open(photo).convert('RGB')).astype(np.int16); D = data(name); cars = []; seen = set()
    for a in D['areas'] + [{'k': 'parking', 'p': p} for p in LOTS[name]]:
        if a['k'] != 'parking': continue
        P = np.array(a['p'], float).reshape(-1, 2); x0, z0 = P.min(0); x1, z1 = P.max(0); px, pz = int((x0 - X0) * 2), int((z0 - Z0) * 2); w, h = int((x1 - x0) * 2) + 2, int((z1 - z0) * 2) + 2
        if px < 0 or pz < 0 or pz + h > im.shape[0] or px + w > im.shape[1] or w * h > 4e6: continue
        m = Image.new('L', (w, h)); ImageDraw.Draw(m).polygon([((x - X0) * 2 - px, (z - Z0) * 2 - pz) for x, z in P], fill=1); m = np.asarray(m) > 0; s = im[pz:pz + h, px:px + w]
        if m.sum() < 200: continue
        med = np.median(s[m], 0); green = (s[..., 1] >= s[..., 0]) & (s[..., 1] - s[..., 2] > 10); d = np.abs(s - med).max(2); lab, n = nd.label(nd.binary_opening((d > 42) & m & ~green, np.ones((2, 2)))); got = []
        for i, sl in enumerate(nd.find_objects(lab)):
            v, u = np.nonzero(lab[sl] == i + 1)
            if not 14 <= len(u) <= 62: continue
            c = np.cov(np.stack([u, v]).astype(float)); e, V = np.linalg.eigh(c); L, W = math.sqrt(12 * max(e[1], 0.01)) / 2, math.sqrt(12 * max(e[0], 0.01)) / 2
            if not (3.2 < L < 6 and 1.2 < W < 2.7 and L / W > 1.55 and len(u) / 4 > 0.7 * L * W): continue
            x, z = (px + sl[1].start + u.mean() + 0.5) / 2 + X0, (pz + sl[0].start + v.mean() + 0.5) / 2 + Z0; got.append((x, z, math.atan2(V[0, 1], V[1, 1])))
        got.sort(key=lambda q: (q[0] * 7919 + q[1] * 104729) % 1.0); got = got[:min(14, math.ceil(len(got) * 0.6))]
        for x, z, r in got:
            k = (round(x / 2), round(z / 2))
            if k in seen: continue
            seen.add(k); cars += [round((x - OX) * 10), round((z - OZ) * 10), round(r * 1000)]
    o = out[name] = {'origin': [OX, OZ], 'lots': LOTS[name], 'cars': b64(cars)}; print(name, 'cars', len(cars) // 3)
    o['points'] = {v: [] for v in PT.values()}; f, la, lo = GEO[name]; kx = math.cos(math.radians(la)) * 111320; H, W = im.shape[:2]
    for r in pq.read_table(f, columns=['class', 'geometry']).to_pylist():
        g = wkb.loads(r['geometry']) if r['class'] in PT else None
        if g is None or g.geom_type != 'Point': continue
        x, z = (g.x - lo) * kx, -(g.y - la) * 110574
        if X0 < x < X0 + W / 2 and Z0 < z < Z0 + H / 2: o['points'][PT[r['class']]] += [round((x - OX) * 10), round((z - OZ) * 10)]
    print({k: len(v) // 2 for k, v in o['points'].items()}); o['points'] = {k: b64(v) for k, v in o['points'].items()}
    if name == 'yokohama': # 本牧ふ頭のコンテナ：並びの向きは岸壁と同じ。ます目が 7 割以上うまる所
        cont = []; T = 40; pal = np.array([[178, 112, 96], [112, 122, 146], [104, 142, 126], [186, 128, 92], [212, 208, 204], [146, 140, 138]]) # 写真の中での色（赤茶・青・緑・橙・白・灰）
        roof = np.zeros((D['ground']['h'], D['ground']['w']), np.uint8).ravel(); raw = base64.b64decode(D['ground']['data']); i = 0
        for q in range(0, len(raw), 2): roof[i:i + raw[q + 1]] = raw[q]; i += raw[q + 1]
        roof = roof.reshape(D['ground']['h'], D['ground']['w']) == D['ground']['classes'].index('roof'); roof = nd.binary_dilation(roof, iterations=2)
        YARD = [[-7140, 25290, -6700, 25480, -6900, 25950, -7290, 25800], [-7480, 25990, -7290, 25900, -6960, 26000, -7180, 26300, -7500, 26170], [-7170, 25620, -7230, 25900, -6940, 25990, -6830, 25760], [-6480, 25700, -6300, 25380, -6300, 26220, -6560, 26060], [-6850, 26600, -6590, 26690, -6640, 26800, -6830, 26770]]
        ym = Image.new('L', (im.shape[1], im.shape[0])); dr = ImageDraw.Draw(ym); [dr.polygon([((Y[j] - X0) * 2, (Y[j + 1] - Z0) * 2) for j in range(0, len(Y), 2)], fill=1) for Y in YARD]; ym = np.asarray(ym) > 0
        for tx in range(-7520, -6300, T):
            for tz in range(25200, 26820, T):
                px, pz = (tx - X0) * 2, (tz - Z0) * 2; s = im[pz:pz + 2 * T, px:px + 2 * T]
                if s.shape[1] < 2 * T or not ym[pz:pz + 2 * T, px:px + 2 * T].any(): continue
                hi, lo = s.max(2), s.min(2); mk = ((hi - lo > 21) | (lo > 165)) & ym[pz:pz + 2 * T, px:px + 2 * T]
                if mk.mean() < 0.04: continue
                best = None
                for th in (112.0, 114.5, 117.0): # 長い向き th で、ます目にちょうど入る数が最も多いもの
                    c, q = math.cos(math.radians(th)), math.sin(math.radians(th))
                    for oa in range(0, 12, 2):
                        for ob in (0, 0.65, 1.3, 1.95):
                            A, B = np.meshgrid(np.arange(-37.8, 38, 12.6) + oa, np.arange(-38.5, 39, 2.62) + ob, indexing='ij'); n = 0; hit = np.zeros(A.shape); 
                            for da in (-5, -2.5, 0, 2.5, 5):
                                for db in (-0.75, 0.75):
                                    u = np.round((T / 2 + (A + da) * c - (B + db) * q) * 2).astype(int); v = np.round((T / 2 + (A + da) * q + (B + db) * c) * 2).astype(int); ok = (u >= 0) & (v >= 0) & (u < 2 * T) & (v < 2 * T); hit += np.where(ok, mk[np.clip(v, 0, 2 * T - 1), np.clip(u, 0, 2 * T - 1)], 0)
                            H = hit >= 9; sc = H.sum()
                            if best is None or sc > best[0]: best = (sc, th, A[H], B[H])
                if best[0] < 2: continue
                c, q = math.cos(math.radians(best[1])), math.sin(math.radians(best[1]))
                for a, b in zip(best[2], best[3]):
                    x, z = tx + T / 2 + a * c - b * q, tz + T / 2 + a * q + b * c; gi, gj = int((x - D['ground']['x0']) / 2), int((z - D['ground']['z0']) / 2)
                    if roof[gj, gi] or not (tx <= x < tx + T and tz <= z < tz + T): continue
                    p = im[int((z - Z0) * 2) - 1:int((z - Z0) * 2) + 2, int((x - X0) * 2) - 1:int((x - X0) * 2) + 2].reshape(-1, 3).mean(0); cont += [round((x - OX) * 10), round((z - OZ) * 10), round(best[1]), int(((pal - p) ** 2).sum(1).argmin())]
        o['containers'] = b64(cont); print('containers', len(cont) // 4)
        E, N, Wq = 1.09, 2.70, 1.09 - math.pi # 岸壁のクレーン：写真で読んだ位置と、海の向き
        o['cranes'] = [[-6708, 25544, E], [-6767, 25648, E], [-6844, 25819, E], [-6892, 25888, E], [-6940, 25995, E], [-6980, 26088, E], [-7071, 26272, E], [-6889, 25384, N], [-6852, 25390, N], [-6825, 25419, N], [-6332, 25568, round(Wq, 2)], [-6356, 25627, round(Wq, 2)], [-6508, 25936, round(Wq, 2)], [-6532, 25968, round(Wq, 2)], [-6713, 26315, round(Wq, 2)], [-6735, 26368, round(Wq, 2)], [-6804, 26496, round(Wq, 2)]]
open(os.path.join(ROOT, 'src/data/real_objects.js'), 'w', encoding='utf8').write('// 自動生成（tools/real/photo_objects.py）。国土地理院の航空写真に写っている車・コンテナ・岸壁のクレーンの位置\n// cars：Int16 [x dm, z dm, 向き 1/1000 rad]、containers：[x dm, z dm, 長い向き 度, 色]。origin を足す\nexport default ' + json.dumps(out, separators=(',', ':')) + ';\n')
