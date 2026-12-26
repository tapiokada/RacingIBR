# 実在データの下ごしらえ（共通）：町ごとの範囲・座標・材料の読み込み
# 材料の置き場は環境変数 REAL（既定 = このマシンの作業場所）。座標は x 東・z 南 [m]
import os, json, math, glob, pickle, collections, base64, struct
import numpy as np
from shapely import wkb
from shapely.affinity import affine_transform
from shapely.geometry import LineString, Polygon, Point, MultiPolygon, box
from shapely.ops import polygonize, unary_union
from shapely.strtree import STRtree

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
REAL = os.environ.get('REAL', '/tmp/claude-0/s/887171923394/scratchpad/real')
KZ = 110574
CITY = {
    'ama': dict(js='amagasaki', la0=34.74, lo0=135.43, photo=(-1000, -1440, 1320, 1110), boxes=[(-977, -1416.5, 1298.4, 1087.1)], fgd='fgd'),
    'yoko': dict(js='yokohama', la0=35.672, lo0=139.755, photo=(-11640, 23160, -6260, 28390), boxes=[(-10250, 24350, -6300, 28350), (-11600, 23200, -10250, 25300), (-10250, 23200, -8800, 24350)], fgd='yfgd'),
}
def kx(C): return math.cos(math.radians(C['la0'])) * 111320
def geom(C, b):
    K = kx(C); return affine_transform(wkb.loads(b), [K, 0, 0, -KZ, -C['lo0'] * K, C['la0'] * KZ])
def inbox(C, x, z): return any(a <= x <= c and b <= z <= d for a, b, c, d in C['boxes'])
def polys(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [q for p in getattr(g, 'geoms', []) for q in polys(p)]
def clean(g):
    g = g if g.is_valid else g.buffer(0); return max(polys(g), key=lambda q: q.area, default=None)

def load_fgd(C):
    """基盤地図情報の線：建物は fid ごと、ほかは (種類, 種別) ごと"""
    K = kx(C); B = collections.defaultdict(set); R = collections.defaultdict(list)
    for f in sorted(glob.glob(f"{REAL}/{C['fgd']}/*.json")):
        try: j = json.load(open(f))
        except Exception: continue  # 海などタイルの無い所
        for ft in j['features']:
            p, g = ft['properties'], ft['geometry']
            L = [g['coordinates']] if g['type'] == 'LineString' else g['coordinates'] if g['type'] == 'MultiLineString' else []
            for l in L:
                q = tuple((round((c[0] - C['lo0']) * K, 2), round(-(c[1] - C['la0']) * KZ, 2)) for c in l)
                if len(q) < 2: continue
                if p['class'] == 'BldL': B[(p.get('fid'), p['type'])].add(q)
                else: R[(p['class'], p['type'])].append(q)
    return B, R

def fgd_buildings(C):
    """建物の輪。図の区画（国土基本図の図郭）の境で切れて閉じない物は、境の線に沿って閉じてから両側をつなぐ"""
    E, _ = load_fgd(C); out = []; half = []; lost = []
    cut = collections.Counter(); opens = []
    for k, L in E.items():
        u = unary_union([LineString(l) for l in L]); gs = [g for g in (list(u.geoms) if hasattr(u, 'geoms') else [u]) if not g.is_empty]
        if not gs: continue
        n = collections.Counter(c for g in gs for c in (g.coords[0], g.coords[-1])); d = [c for c, m in n.items() if m == 1]
        if d: opens.append((k, gs, d)); [cut.update([('x', round(c[0])), ('z', round(c[1]))]) for c in d]
        for q in polygonize(gs):
            if not d: out.append((k[1], q))
    lines = [k for k, n in cut.items() if n >= 40]
    for (fid, t), gs, d in opens:
        add = []; used = set()
        for ax, v in lines:
            i = 0 if ax == 'x' else 1; on = sorted((c for c in d if abs(c[i] - v) < 1.3), key=lambda c: c[1 - i])
            if len(on) % 2 == 0:
                for a, b in zip(on[::2], on[1::2]): add.append(LineString([a, b])); used |= {a, b}
        rest = [c for c in d if c not in used]
        if len(rest) == 2: add.append(LineString(rest))  # 1 か所だけ途切れた物は、まっすぐ閉じる
        P = list(polygonize(unary_union(gs + add)))
        if not P: lost.append((fid, t, d)); continue
        (half if used else out).extend((t, q) for q in P)
    # 境の両側をつなぐ：境の上で長く接している物どうし
    par = list(range(len(half))); f = lambda i: i if par[i] == i else f(par[i])
    tr = STRtree([q for _, q in half])
    for i, (t, q) in enumerate(half):
        for j in tr.query(q.buffer(0.2)):
            if j <= i: continue
            for ax, v in lines:
                a = 0 if ax == 'x' else 1; b1, b2 = q.bounds, half[j][1].bounds
                if (abs(b1[a + 2] - v) < 1.3 and abs(b2[a] - v) < 1.3) or (abs(b2[a + 2] - v) < 1.3 and abs(b1[a] - v) < 1.3):
                    s = box(v - 1.3, -1e6, v + 1.3, 1e6) if ax == 'x' else box(-1e6, v - 1.3, 1e6, v + 1.3)
                    l1 = q.buffer(.15).intersection(half[j][1].buffer(.15)).intersection(s); L = max(l1.bounds[3 - a] - l1.bounds[1 - a], 0) if not l1.is_empty else 0
                    w = [g.intersection(s).bounds for g in (q, half[j][1])]; m = min(b[3 - a] - b[1 - a] for b in w)
                    if L > 1 and L > .7 * m: par[f(i)] = f(int(j))
    G = collections.defaultdict(list)
    for i in range(len(half)): G[f(i)].append(half[i])
    for g in G.values():
        q = unary_union([p.buffer(.12, join_style=2) for _, p in g]).buffer(-.12, join_style=2); t = max(g, key=lambda a: a[1].area)[0]
        out.extend((t, p) for p in polys(q))
    # 中庭：polygonize は穴の内側も面として返すので、別の面の穴と同じ物を除く
    out = [(t, Polygon(q.exterior, [h for h in q.interiors if Polygon(h).area > 4])) for t, q in out if q.area > 2]
    holes = [Polygon(h) for _, q in out for h in q.interiors]
    if holes:
        th = STRtree(holes); out = [(t, q) for t, q in out if not any(holes[i].symmetric_difference(q).area < .05 * q.area for i in th.query(q))]
    return out, lost, lines

class Photo:
    """航空写真（2px/m）。読むだけ。ゲームには読み取った結果しか入れない"""
    def __init__(s, C, name):
        import cv2; s.cv = cv2; s.x0, s.z0 = C['photo'][:2]; s.k = 2
        s.im = cv2.imread(f'{REAL}/{name}_photo.jpg'); s.h, s.w = s.im.shape[:2]
        g = cv2.GaussianBlur(s.im, (0, 0), 1).astype(np.float32); gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, scale=.125); gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, scale=.125)
        m = np.abs(gx).sum(2) + np.abs(gy).sum(2); s.gx, s.gy = [np.take_along_axis(a, np.argmax(np.abs(a), 2)[..., None], 2)[..., 0] for a in (gx, gy)]
        s.loc = cv2.GaussianBlur(np.hypot(s.gx, s.gy), (0, 0), 25) + 2
    def edge(s, q, r=2.0):
        """輪の縁が写真の縁とどれくらい重なるか（少しのずれを許して、いちばん合う所の値）と、そのずれ"""
        c = np.array(q.exterior.coords); P = []; N = []
        for a, b in zip(c[:-1], c[1:]):
            l = np.hypot(*(b - a)); n = max(1, int(l * 2))
            if l < .3: continue
            t = (np.arange(n) + .5) / n; P.append(a + (b - a) * t[:, None]); N.append(np.repeat([[(b - a)[1] / l, -(b - a)[0] / l]], n, 0))
        P = np.concatenate(P); N = np.concatenate(N); best = (-1, 0, 0)
        for dx in np.arange(-r, r + .1, 1):
            for dz in np.arange(-r, r + .1, 1):
                x = np.clip(((P[:, 0] + dx - s.x0) * 2).astype(int), 0, s.w - 1); y = np.clip(((P[:, 1] + dz - s.z0) * 2).astype(int), 0, s.h - 1)
                v = np.minimum(np.abs(s.gx[y, x] * N[:, 0] + s.gy[y, x] * N[:, 1]) / s.loc[y, x], 3).mean() - .02 * math.hypot(dx, dz)
                if v > best[0]: best = (float(v), dx, dz)
        return best
    def mask(s, q, pad=0):
        b = q.bounds; x0, y0 = int((b[0] - s.x0) * 2) - pad, int((b[1] - s.z0) * 2) - pad; x1, y1 = int((b[2] - s.x0) * 2) + 2 + pad, int((b[3] - s.z0) * 2) + 2 + pad
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, s.w), min(y1, s.h); 
        if x1 <= x0 or y1 <= y0: return None
        m = np.zeros((y1 - y0, x1 - x0), np.uint8)
        for p in polys(q): s.cv.fillPoly(m, [np.round((np.array(p.exterior.coords) - (s.x0, s.z0)) * 2 - (x0, y0)).astype(np.int32)], 1)
        for p in polys(q):
            for h in p.interiors: s.cv.fillPoly(m, [np.round((np.array(h.coords) - (s.x0, s.z0)) * 2 - (x0, y0)).astype(np.int32)], 0)
        return s.im[y0:y1, x0:x1], m
    def sheet(s, L, out, n=10, px=170, mpp=None):
        """目で見るための一覧（番号つき）"""
        rows = (len(L) + n - 1) // n; O = np.zeros((rows * px, n * px, 3), np.uint8)
        for i, (lab, q) in enumerate(L):
            c = ((q.bounds[0] + q.bounds[2]) / 2, (q.bounds[1] + q.bounds[3]) / 2); R = mpp or max(q.bounds[2] - q.bounds[0], q.bounds[3] - q.bounds[1]) * .8 + 6; k = px / (2 * R)
            M = np.float32([[k / 2, 0, px / 2 - (c[0] - s.x0) * k], [0, k / 2, px / 2 - (c[1] - s.z0) * k]]); t = s.cv.warpAffine(s.im, M, (px, px), flags=1)
            for p in polys(q): s.cv.polylines(t, [np.round(((np.array(p.exterior.coords) - c) * k + px / 2)).astype(np.int32)], True, (0, 0, 255), 1)
            s.cv.putText(t, str(lab), (3, 13), 0, .45, (0, 0, 0), 3); s.cv.putText(t, str(lab), (3, 13), 0, .45, (0, 255, 255), 1); O[i // n * px:(i // n + 1) * px, i % n * px:(i % n + 1) * px] = t
        s.cv.imwrite(out, O, [1, 88])

class Dsm:
    """1m の地表の高さ（DSM）。地面は広い窓の低い方の百分位をならして作る"""
    def __init__(s, C, name):
        from scipy import ndimage as nd
        s.x0, s.z0 = C['photo'][:2]; a = np.load(f'{REAL}/{name}_dsm.npy').astype(np.float32); bad = ~np.isfinite(a) | (a < -50)
        if bad.any(): i = nd.distance_transform_edt(bad, return_distances=False, return_indices=True); a = a[tuple(i)]
        s.a = a; s.bad = bad; s.h, s.w = a.shape
        t = a[:s.h // 5 * 5, :s.w // 5 * 5].reshape(s.h // 5, 5, s.w // 5, 5).transpose(0, 2, 1, 3).reshape(s.h // 5, s.w // 5, 25); t = np.percentile(t, 15, axis=2)
        g = nd.gaussian_filter(nd.percentile_filter(t, 12, size=17), 5); yy, xx = np.mgrid[0:s.h, 0:s.w]; s.g = nd.map_coordinates(g, [(yy - 2) / 5, (xx - 2) / 5], order=1, mode='nearest').astype(np.float32); s.n = a - s.g
    def px(s, q, shrink=1.0):
        """輪の内側の点（縁から shrink m 離す）の (x, z, 地面からの高さ)"""
        import cv2
        r = q.buffer(-shrink); r = q if r.is_empty or r.area < 3 else r
        b = r.bounds; x0, y0 = int(b[0] - s.x0), int(b[1] - s.z0); x1, y1 = int(b[2] - s.x0) + 2, int(b[3] - s.z0) + 2; x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, s.w), min(y1, s.h)
        if x1 <= x0 or y1 <= y0: return np.zeros((0, 3))
        m = np.zeros((y1 - y0, x1 - x0), np.uint8)
        for p in polys(r):
            cv2.fillPoly(m, [np.floor(np.array(p.exterior.coords) - (s.x0 + x0, s.z0 + y0)).astype(np.int32)], 1)
            for h in p.interiors: cv2.fillPoly(m, [np.floor(np.array(h.coords) - (s.x0 + x0, s.z0 + y0)).astype(np.int32)], 0)
        y, x = np.nonzero(m); return np.stack([x + x0 + s.x0 + .5, y + y0 + s.z0 + .5, s.n[y + y0, x + x0]], 1)

def feats(ph, q):
    """写真から「屋根か、地面か」を見分けるための特徴（縁の強さ・中の色とむら・外との差・北側の影）"""
    cv = ph.cv; e = ph.edge(q); from shapely.affinity import translate; q = translate(q, e[1], e[2]); f = [e[0], math.hypot(e[1], e[2]), math.log(q.area), q.area / max(1, q.length)]
    pad = 14; r = ph.mask(q, pad)
    if r is None: return None
    im, m = r
    if m.sum() < 8: return None
    hsv = cv.cvtColor(im, cv.COLOR_BGR2HSV); lab = cv.cvtColor(im, cv.COLOR_BGR2LAB).astype(np.float32); inn = cv.erode(m, np.ones((3, 3), np.uint8)); inn = inn if inn.sum() > 8 else m
    L = lab[inn > 0]; f += [*L.mean(0), *L.std(0), *np.percentile(L[:, 0], [5, 25, 50, 75, 95]), hsv[inn > 0][:, 1].mean()]
    g = np.hypot(*np.gradient(cv.GaussianBlur(lab[..., 0], (0, 0), .7))); f += [g[inn > 0].mean(), np.percentile(g[inn > 0], 90), (g[inn > 0] > 6).mean()]
    ring = cv.dilate(m, np.ones((9, 9), np.uint8)) - cv.dilate(m, np.ones((3, 3), np.uint8)); f += [*(L.mean(0) - lab[ring > 0].mean(0)), lab[ring > 0][:, 0].std()]
    for dx, dy in ((0, -1), (0, 1), (1, 0), (-1, 0)):
        M = np.float32([[1, 0, dx * 7], [0, 1, dy * 7]]); s = cv.warpAffine(m, M, m.shape[::-1]) & (1 - m); v = lab[s > 0]; f += [v[:, 0].mean() - L[:, 0].mean(), v[:, 0].mean()] if len(v) else [0, 0]
    exg = 2. * im[..., 1] - im[..., 0] - im[..., 2]; f += [exg[inn > 0].mean(), exg[inn > 0].std()]
    c = im[inn > 0].astype(np.float32); f += [((c.min(1) > 170)).mean(), (c.max(1) < 60).mean()]
    return f

_ph = None
def _f(q): return feats(_ph, q)
def feats_all(ph, L):
    """まとめて（3つの作業に分けて）"""
    global _ph; import multiprocessing as mp; _ph = ph
    with mp.get_context('fork').Pool(3) as p: return p.map(_f, L, chunksize=100)

def train_roof(ph, pos, neg):
    from sklearn.ensemble import HistGradientBoostingClassifier as H
    from sklearn.model_selection import cross_val_predict
    A = [(f, 1) for f in feats_all(ph, pos) if f] + [(f, 0) for f in feats_all(ph, neg) if f]; X = np.array([a for a, _ in A]); y = np.array([b for _, b in A])
    w = np.where(y == 1, 1, (y == 1).sum() / max(1, (y == 0).sum())); m = H(max_iter=250, learning_rate=.06, l2_regularization=1)
    p = cross_val_predict(m, X, y, cv=5, method='predict_proba')[:, 1]; print('屋根の見分け：学習', len(pos), len(neg), '正しい', round(float(((p > .5) == y)[y == 1].mean()), 3), round(float(((p > .5) == y)[y == 0].mean()), 3), flush=True)
    return m.fit(X, y, sample_weight=w)
def prob(ph, M, L):
    F = feats_all(ph, L); ok = [i for i, f in enumerate(F) if f]; P = np.zeros(len(L)); P[ok] = M.predict_proba(np.array([F[i] for i in ok]))[:, 1]; return P
