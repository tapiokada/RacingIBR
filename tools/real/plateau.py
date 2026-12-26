# 横浜（中区・西区）の PLATEAU 2024：実測の屋根（LOD2、無ければ LOD1）を 1m の高さの面にする。使い方: python3 plateau.py（REAL/yoko_hgt.npz を作る）
import struct, glob, sys
from common import *
A, E2 = 6378137.0, 6.69437999014e-3
def terrain(G, b):
    """建物の足元の地盤：ゲームの 10m の標高の面を、輪の角と真ん中で読んだ低い方の値"""
    if 'v' not in G: G['v'] = np.frombuffer(base64.b64decode(G['data']), '<u2').reshape(G['nz'], G['nx']) * G['scale'] + G['min']
    v = G['v']; r = []
    c = b['q'].representative_point()
    for x, z in list(b['q'].exterior.coords)[:-1] + [(c.x, c.y)]:
        u, w = (x - G['x0']) / G['cell'], (z - G['z0']) / G['cell']; i, j = min(max(int(u), 0), G['nx'] - 2), min(max(int(w), 0), G['nz'] - 2); u, w = u - i, w - j
        r.append((v[j, i] * (1 - u) + v[j, i + 1] * u) * (1 - w) + (v[j + 1, i] * (1 - u) + v[j + 1, i + 1] * u) * w)
    return float(np.percentile(r, 20))
def tile(f):
    """b3dm → 建物ごとの (三角形の頂点 [n,3,3]＝緯度・経度・楕円体高, 番号, 属性)"""
    import DracoPy
    d = open(f, 'rb').read(); _, _, _, fj, fb, bj, bb = struct.unpack('<4s6I', d[:28]); o = 28 + fj + fb; bt = json.loads(d[o:o + bj]) if bj else {}; ft = json.loads(d[28:28 + fj]); g = d[o + bj + bb:]
    n, = struct.unpack('<I', g[12:16]); J = json.loads(g[20:20 + n]); bn = g[20 + n + 8:]; ctr = np.array(J.get('extensions', {}).get('CESIUM_RTC', {}).get('center') or ft.get('RTC_CENTER') or [0, 0, 0], float); out = []
    def mats(i, M):
        nd_ = J['nodes'][i]; L = np.array(nd_['matrix'], float).reshape(4, 4).T if 'matrix' in nd_ else np.eye(4)
        if 'translation' in nd_: L[:3, 3] = nd_['translation']
        M = M @ L
        if 'mesh' in nd_: yield nd_['mesh'], M
        for k in nd_.get('children', []): yield from mats(k, M)
    for r in J['scenes'][J.get('scene', 0)]['nodes']:
        for m, M in mats(r, np.eye(4)):
            for p in J['meshes'][m]['primitives']:
                e = p['extensions']['KHR_draco_mesh_compression']; v = J['bufferViews'][e['bufferView']]; q = DracoPy.decode(bn[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])
                P = np.asarray(q.points, float) @ M[:3, :3].T + M[:3, 3]; P = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1) + ctr  # y が上 → z が上（ECEF）
                at = {a['unique_id']: a['data'] for a in q.attributes}; ids = np.asarray(at[e['attributes']['_BATCHID']]).ravel().astype(int); F = np.asarray(q.faces).reshape(-1, 3)
                x, y, z = P.T; lo = np.arctan2(y, x); s = np.hypot(x, y); la = np.arctan2(z, s * (1 - E2))
                for _ in range(4): N = A / np.sqrt(1 - E2 * np.sin(la) ** 2); h = s / np.cos(la) - N; la = np.arctan2(z, s * (1 - E2 * N / (N + h)))
                out.append((np.stack([np.degrees(lo), np.degrees(la), h], 1)[F], ids[F[:, 0]]))
    return out, bt
class Height:
    """Dsm と同じ使い方。n は地面からの高さ（建物の無い所は 0）"""
    def __init__(s, C):
        z = np.load(f'{REAL}/yoko_hgt.npz'); s.x0, s.z0 = C['photo'][:2]; s.n = z['n'].astype(np.float32); s.h, s.w = s.n.shape; s.a = s.n; s.g = np.zeros_like(s.n); s.bad = np.zeros(s.n.shape, bool); s.id = z['id']; m = pickle.load(open(f'{REAL}/yoko_meta.pkl', 'rb')); s.meta = m; s.nod = np.array([not x['mh'] or x['mh'] < 0 for x in m] + [False])
    px = Dsm.px
    def ids(s, q):
        """輪の中にある PLATEAU の建物の番号（升ごと、無い所は -1）"""
        p = s.px(q, .5); return s.id[(p[:, 1] - s.z0).astype(int), (p[:, 0] - s.x0).astype(int)] if len(p) else np.zeros(0, int)
    def unknown(s, q):
        """高さが「取得不可・一律 3m」の仮の値の所が半分以上か"""
        i = s.ids(q); return len(i) > 0 and bool((s.nod[i] & (i >= 0)).mean() > .5)
def build():
    import cv2
    C = CITY['yoko']; K = kx(C); x0, z0, x1, z1 = C['photo']; w, h = int(x1 - x0), int(z1 - z0); Z = np.full((h, w), -1e9, np.float32); I = np.full((h, w), -1, np.int32); bl = {}; meta = []; cnt = collections.Counter()
    for lod, d in ((2, 'lod2_no_texture'), (1, 'lod1')):
        for wd in '14103', '14104':
            P = f'{REAL}/pl/yoko/{wd}_bldg_{d}'; X = json.load(open(P + '/index.json')); X = X if isinstance(X, list) else list(X.values())
            for f, kids, _, _ in X:
                if kids: continue
                T, bt = tile(P + '/' + f); gid = bt.get('gml_id') or []
                for V, ids in T:
                    if not len(V): continue
                    x = (V[..., 0] - C['lo0']) * K; z = (C['la0'] - V[..., 1]) * KZ; y = V[..., 2]
                    o = np.argsort(ids, kind='stable'); u, st = np.unique(ids[o], return_index=True)
                    for b, sel in zip(u, np.split(o, st[1:])):
                        g = gid[b] if b < len(gid) else f'{f}/{b}'; X_, Z_, Y_ = x[sel], z[sel], y[sel]
                        if X_.max() < x0 or X_.min() > x1 or Z_.max() < z0 or Z_.min() > z1: continue
                        if lod == 1 and g in bl: continue
                        if g not in bl: bl[g] = len(meta); A_ = bt.get('attributes'); at = (A_[b] if isinstance(A_, list) and b < len(A_) else None) or {}; M_ = bt.get('bldg:measuredHeight'); mh = M_[b] if isinstance(M_, list) and b < len(M_) else None; meta.append(dict(g=g, lod=lod, y0=1e9, y1=-1e9, mh=mh or at.get('bldg:measuredHeight'))); cnt[lod] += 1
                        k = bl[g]; m = meta[k]; m['y0'] = min(m['y0'], float(Y_.min())); m['y1'] = max(m['y1'], float(Y_.max()))
                        for a, c, e in zip(X_ - x0, Z_ - z0, Y_):  # 三角形を 1m の升に塗る（上の面を残す）
                            ar = (a[1] - a[0]) * (c[2] - c[0]) - (a[2] - a[0]) * (c[1] - c[0])
                            if abs(ar) < 1e-3: continue
                            i0, i1, j0, j1 = max(0, math.ceil(a.min() - .5)), min(w - 1, math.floor(a.max() - .5)), max(0, math.ceil(c.min() - .5)), min(h - 1, math.floor(c.max() - .5))
                            if i1 < i0 or j1 < j0: continue
                            gx, gy = np.meshgrid(np.arange(i0, i1 + 1) + .5, np.arange(j0, j1 + 1) + .5); l1 = ((gx - a[0]) * (c[2] - c[0]) - (a[2] - a[0]) * (gy - c[0])) / ar; l2 = ((a[1] - a[0]) * (gy - c[0]) - (gx - a[0]) * (c[1] - c[0])) / ar
                            v = e[0] + l1 * (e[1] - e[0]) + l2 * (e[2] - e[0]); s_ = Z[j0:j1 + 1, i0:i1 + 1]; q = (l1 >= -1e-6) & (l2 >= -1e-6) & (l1 + l2 <= 1 + 1e-6) & (v > s_); s_[q] = v[q]; I[j0:j1 + 1, i0:i1 + 1][q] = k
    base = np.array([m['y0'] for m in meta]); n = np.where(I >= 0, Z - base[np.maximum(I, 0)], 0).astype(np.float32)
    np.savez_compressed(f'{REAL}/yoko_hgt.npz', n=n, id=I); pickle.dump(meta, open(f'{REAL}/yoko_meta.pkl', 'wb')); print('PLATEAU の建物', len(meta), dict(cnt), '面積', int((I >= 0).sum()), '高さ', np.percentile(n[I >= 0], [5, 25, 50, 75, 95, 99.9]).round(1))
    d = [(m['mh'], m['y1'] - m['y0']) for m in meta if m['mh']]; d = np.array(d, float); print('measuredHeight との差の中央', np.median(d[:, 1] - d[:, 0]).round(2), '5m 以上ちがう', int((abs(d[:, 1] - d[:, 0]) > 5).sum()), '/', len(d))
def footprints():
    """建物ごとの底の面（いちばん低い水平な三角形をつなぐ）→ REAL/yoko_foot.pkl {番号: Polygon}"""
    C = CITY['yoko']; K = kx(C); bl = {m['g']: i for i, m in enumerate(pickle.load(open(f'{REAL}/yoko_meta.pkl', 'rb')))}; F = {}
    for wd in '14103', '14104':
        P = f'{REAL}/pl/yoko/{wd}_bldg_lod2_no_texture'; X = json.load(open(P + '/index.json')); X = X if isinstance(X, list) else list(X.values())
        for f, kids, _, _ in X:
            if kids: continue
            T, bt = tile(P + '/' + f); gid = bt.get('gml_id') or []
            for V, ids in T:
                if not len(V): continue
                x = (V[..., 0] - C['lo0']) * K; z = (C['la0'] - V[..., 1]) * KZ; y = V[..., 2]; o = np.argsort(ids, kind='stable'); u, st = np.unique(ids[o], return_index=True)
                for b, sel in zip(u, np.split(o, st[1:])):
                    k = bl.get(gid[b]) if b < len(gid) else None
                    if k is None: continue
                    lo = y[sel].min(); s_ = sel[(y[sel].max(1) < lo + .15)]; t = [Polygon(list(zip(a, c))) for a, c in zip(x[s_], z[s_])]; q = clean(unary_union([p.buffer(.02) for p in t if p.area > .01]).buffer(-.02)) if t else None
                    if q is not None and q.area > 3 and (k not in F or F[k].area < q.area): F[k] = q
    pickle.dump(F, open(f'{REAL}/yoko_foot.pkl', 'wb')); print('底の輪', len(F), '/', len(bl))
if __name__ == '__main__': footprints() if 'foot' in sys.argv else build()
