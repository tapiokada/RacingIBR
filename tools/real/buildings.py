# 候補（cand.py）から実在の建物を選び、1棟1輪に整えて、高さ・屋根の形・色を付け、src/data/<町>.js の buildings と REAL/<町>_bld.pkl に書く
# 使い方: python3 buildings.py ama [--dry]
import sys, re
from shapely.affinity import rotate, translate
from common import *
name = sys.argv[1]; dry = '--dry' in sys.argv; C = CITY[name]; yk = name == 'yoko'
if name == 'ama' and '--force' not in sys.argv: sys.exit('尼崎の建物の並びは固定しました（道・描画の側が番号で参照している）。直すときは append.py を使う')
ph = Photo(C, name)
if yk: from plateau import Height; D = Height(C)
else: D = Dsm(C, name)
W = pickle.load(open(f'{REAL}/{name}_cand.pkl', 'rb')); fg, ov = W['fg'], W['ov']
FIX = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), f'fix_{name}.json')))  # 目で見て決めた物 {drop:[[x,z,理由]], keep:[[x,z,理由]], h:[[x,z,高さ,理由]]}
def near(L, q): return next((f for f in L if q.contains(Point(f[0], f[1]))), None)
def cleared(q): c = q.representative_point(); return any(r[0] < c.x < r[2] and r[1] < c.y < r[3] for r in FIX.get('clear', []))  # 建て替わって、写真から描き直した所
log = collections.Counter(); drops = []; HI = 1.9
osm = [o for o in ov if o['src'] == 'Ope']; To = STRtree([o['q'] for o in osm])
def drop(why, b): log[why] += 1; drops.append((why, b['q'], b['h'], b['p'])); return False
# --- 1) 基盤地図情報の建物を残すか：高さ（DSM/PLATEAU）と写真（屋根らしさ）と OSM の3つで決める
NEW = [o for o in osm if near(FIX.get('new', []), o['q'])]  # 写真より新しい大きい建物（OSM）。その中にある、写真のころの建物は除く
def okF(b):
    if any(b['q'].intersection(o['q']).area > .4 * b['q'].area for o in NEW): return drop('新しい建物の下', b)
    q, h, p, c, sm = b['q'], b['h'], b['p'], b['c'], b['q'].area < 25
    if near(FIX['keep'], q): return True
    c0 = q.representative_point()
    if cleared(q) or near(FIX['drop'], q) or any(r[0] < c0.x < r[2] and r[1] < c0.y < r[3] for r in FIX.get('dropF', [])): return drop('目で見て除く', b)
    if '無壁' in b['t']: return True if (h > 1.5 and p > .15) or (c > .6 and p > .2) or p > .75 else drop('無壁舎：根拠なし', b)
    if yk and h >= HI and c > .6 and p < .06 and any(osm[i]['up'][:4] >= '2021' and osm[i]['q'].intersection(q).area > .5 * q.area for i in To.query(q)): log['測量と今の OSM にある（写真が古い）'] += 1; return True
    if yk and h < HI and len(q.exterior.coords) <= 6 and q.area / q.minimum_rotated_rectangle.area < .62: return drop('輪が閉じず、三角に切れた物', b)
    if yk and D.unknown(q) and p < .5: return drop('高さ不明で、写真にも見えない', b)
    if h >= HI: return True if p >= (.06 if c > .6 else .22) else drop('写真に無い（解体済み）', b)
    if c > .6: return True if p > .5 else drop('低く、写真も屋根でない', b)
    if yk and p > .7: return True  # PLATEAU の測量（2020年）の後に建った物。高さは推定
    return drop('高さが無い（解体済み）', b)
F = [b for b in fg if okF(b)]
# --- 1b) 建て替わった所：基盤地図情報の輪と OSM の輪が大きく食い違うとき、写真の縁・屋根らしさ・高さによく合う方の組を採る
Q0 = [b for b in F]; O0 = [o for o in osm if o['q'].area >= 12 and not cleared(o['q']) and not near(FIX['drop'] + FIX.get('dropO', []), o['q'])]; tq = STRtree([o['q'] for o in O0]); pa = list(range(len(Q0) + len(O0)))
def fd(i):
    while pa[i] != i: pa[i] = pa[pa[i]]; i = pa[i]
    return i
for i, b in enumerate(Q0):
    for j in tq.query(b['q']):
        if b['q'].intersection(O0[j]['q']).area > .3 * min(b['q'].area, O0[j]['q'].area): pa[fd(i)] = fd(len(Q0) + int(j))
comp = collections.defaultdict(lambda: ([], []))
for i in range(len(pa)): comp[fd(i)][i >= len(Q0)].append(i if i < len(Q0) else i - len(Q0))
swap = set()
def score(L):
    A = sum(b['q'].area for b in L); s = 0
    for b in L:
        p = D.px(b['q'], .5); v = p[:, 2]; fill = float((v > 1.9).mean()) if len(v) else 0; m = np.median(v) if len(v) else 0; same = float((np.abs(v - m) < max(1.5, .3 * m)).mean()) if len(v) else 0
        s += b['q'].area * (min(ph.edge(b['q'], 3)[0], 2) + .5 * b['p'] + .7 * fill + .4 * same)
    return s / A
for f, o in comp.values():
    if not f or not o: continue
    a = [Q0[i] for i in f]; b = [O0[i] for i in o]; ua, ub = unary_union([x['q'] for x in a]), unary_union([x['q'] for x in b])
    if ub.area < 60 or ua.intersection(ub).area > .62 * ua.union(ub).area or any(near(FIX['keep'], x['q']) for x in a): continue
    if ub.area < .25 * ua.area and ua.area < 400: continue
    if yk and sum(x['p'] * x['q'].area for x in a) > .45 * sum(x['q'].area for x in a): continue  # PLATEAU の輪は 1/1000 の測量。写真にも屋根があるなら替えない
    if score(b) > score(a) + .12: swap |= set(f); log['OSM の輪に替えた組'] += 1
F = [b for i, b in enumerate(F) if i not in swap or drop('OSM の輪に替えた', b)]
# --- 2) 入れ子：大きい輪の中の小さい輪は、中庭（OSM も穴・高さが低い）なら穴に、そうでなければ小さい方を除く
F.sort(key=lambda b: -b['q'].area); T = STRtree([b['q'] for b in F]); dead = set()
for i, b in enumerate(F):
    for j in sorted(T.query(b['q'])):
        if j <= i or j in dead or i in dead: continue
        s = F[j]; a = s['q'].intersection(b['q']).area
        if a < .5 * s['q'].area: continue
        dead.add(int(j)); inn = D.px(s['q']); out = b['h']
        if s['q'].area > 30 and len(inn) and np.median(inn[:, 2]) < .5 * out and a > .95 * s['q'].area: b['q'] = clean(b['q'].difference(s['q'])); log['中庭'] += 1
        else: log['二重'] += 1
F = [b for i, b in enumerate(F) if i not in dead]
# --- 3) OSM だけにある建物（新しい建物、輪の違う物）を足す
def okO(o, cov):
    q, h, p = o['q'], o['h'], o['p']
    if cleared(q): return drop('目で見て除く', o)
    if near(FIX['keep'] + FIX.get('keepO', []), q): return True
    if near(FIX['drop'], q) or near(FIX.get('dropO', []), q): return drop('目で見て除く', o)
    if o['src'] == 'Ope':
        if q.area < 12: return False
        if o['cls'] in ('roof', 'carport', 'bridge') : return p > .4
        return True if base(o) or o.get('row') else drop('OSM：写真に無い', o)
    if o['src'] == 'PLA':  # PLATEAU だけにある（2020年の測量）：写真にも屋根があれば残す
        return True if p > (.12 if q.area >= 40 else .3) else drop('PLATEAU：写真に無い（解体済み）', o)
    return q.area > 35 and p > .85 and h > 2.5 and cov < .12 and o['q'].area / q.convex_hull.area > .85
T = STRtree([b['q'] for b in F]); add = []
base = lambda o: (o['h'] >= HI and o['p'] > .2) or o['p'] > .55
# 長屋・連なった新しい家：写真の見分けが弱くても、同じ大きさの屋根が両隣に続いていれば残す
for _ in range(3):
    for i, o in enumerate(osm):
        if base(o) or o['q'].area > 250: continue
        n = sum(1 for j in To.query(o['q'].buffer(1.8)) if j != i and (base(osm[j]) or osm[j].get('row')) and .6 < osm[j]['q'].area / o['q'].area < 1.6 and osm[j]['q'].distance(o['q']) < 1.8)
        if n >= 2 or (n == 1 and o['p'] > .1): o['row'] = 1
for o in sorted(ov, key=lambda o: ({'Ope': 0, 'PLA': 1}.get(o['src'], 2), -o['q'].area)):
    q = o['q']; S = [F[i]['q'] for i in T.query(q)] + [a['q'] for a in add if a['q'].intersects(q)]; cov = sum(q.intersection(s).area for s in S) / q.area
    top = near(FIX.get('top', []), q)
    if top: add.append(dict(o, t='普通建物', q=q, c=1, top=1)); continue
    if cov > .45 and q.area * (1 - cov) < 150: continue
    if not okO(o, cov): continue
    if cov > .01: q = clean(q.difference(unary_union([s.buffer(.05) for s in S])).buffer(-.6, join_style=2).buffer(.6, join_style=2))
    if q is None or q.area < max(12, .35 * o['q'].area): log['OSM の切れ端'] += 1; continue
    w = o['cls'] in ('roof', 'carport'); add.append(dict(o, t='普通無壁舎' if w else '普通建物', q=q, c=1)); log['足した ' + o['src']] += 1
B = F + add + [dict(t=['普通建物', '堅ろう建物', '普通無壁舎'][a[1]], q=Polygon(list(zip(a[0][::2], a[0][1::2]))), c=0, p=1., h=float(np.median(D.px(Polygon(list(zip(a[0][::2], a[0][1::2]))))[:, 2])), src='目') for a in FIX.get('add', [])]
# --- 4) 残った重なりを切る（小さい重なりだけ。大きい方を残す）
B.sort(key=lambda b: (not b.get('top'), -b['q'].area)); T = STRtree([b['q'] for b in B]); Q = [b['q'] for b in B]; extra = []
for i in range(len(B)):
    if Q[i] is None: continue
    for j in T.query(B[i]['q']):
        if j <= i or Q[j] is None: continue
        a = Q[i].intersection(Q[j]).area
        if a < .05: continue
        if B[i].get('top'):  # 上に載る建物で切れたホームの屋根などは、切れ端も残す
            pc = sorted(polys(Q[j].difference(Q[i])), key=lambda g: -g.area); extra += [dict(B[j], q=g, part=1) for g in pc[1:] if g.area > 30]
        r = clean(Q[j].difference(Q[i])) if a < (.92 if B[i].get('top') else .5) * Q[j].area else None; Q[j] = r if r is not None and r.area > 8 else None; log['重なりを切った' if Q[j] is not None else '重なりで除いた'] += 1
B = [dict(b, q=q) for b, q in zip(B, Q) if q is not None] + extra
# --- 5) 用途：OSM の種別（重なりが半分以上）
USE = dict(house=1, detached=1, residential=1, terrace=1, semidetached_house=1, bungalow=1, apartments=2, dormitory=2, retail=3, supermarket=3, kiosk=3, commercial=4, office=4, hotel=4, bank=4, industrial=5, factory=5, manufacture=5, warehouse=6, storage_tank=5, school=7, kindergarten=7, university=7, college=7, sports_hall=7, library=13, public=13, civic=13, government=13, hospital=8, clinic=8, temple=9, shrine=9, church=9, chapel=9, religious=9, train_station=10, transportation=10, parking=11, garage=11, garages=11, carport=11, greenhouse=14, stadium=13, museum=13, fire_station=13)
SUB = dict(residential=1, commercial=4, industrial=5, education=7, medical=8, religious=9, transportation=10, civic=13, entertainment=4, agricultural=14)
for b in B:
    q = b['q']; m = [(q.intersection(osm[i]['q']).area, i) for i in To.query(q)]; b['use'] = 0; b['fl'] = 0; b['hh'] = 0; b['name'] = None
    if m and max(m)[0] > .5 * q.area:
        o = osm[max(m)[1]]; b['use'] = USE.get(o['cls'], SUB.get(o['sub'], 0)); b['fl'] = int(o['fl']); b['hh'] = o['hh']; b['name'] = o['name']
# --- 6) 高さの違う所で分ける（400㎡以上。棟の向きの格子で、縦横まっすぐに）
def axis(q):
    r = q.minimum_rotated_rectangle; c = list(r.exterior.coords) if r.geom_type == 'Polygon' else [(0, 0), (1, 0)]; e = max(zip(c, c[1:]), key=lambda s: math.dist(*s)); return math.atan2(e[1][1] - e[0][1], e[1][0] - e[0][0])
def split(q):
    from scipy import ndimage as nd
    from sklearn.cluster import KMeans
    p = D.px(q, 1.5)
    if len(p) < 200: return None
    v = p[:, 2]; best = None; tot = v.var()
    if np.percentile(v, 97) - np.percentile(v, 8) < 3.5: return None
    for k in (2, 3):
        s = np.sort(v); edges = None; km = KMeans(k, n_init=3, random_state=0).fit(v[:, None]); c = np.sort(km.cluster_centers_[:, 0])
        if np.diff(c).min() < 3.2: break
        w = km.inertia_ / len(v)
        if w < .35 * tot and (best is None or w < .45 * best[0]): best = (w, km)
    if best is None: return None
    a = axis(q); o = q.centroid; ca, sa = math.cos(a), math.sin(a); km = best[1]; u = (p[:, 0] - o.x) * ca + (p[:, 1] - o.y) * sa; w = -(p[:, 0] - o.x) * sa + (p[:, 1] - o.y) * ca; G = 2.0
    iu = np.floor(u / G).astype(int); iw = np.floor(w / G).astype(int); u0, w0 = iu.min(), iw.min(); S = (iw.max() - w0 + 1, iu.max() - u0 + 1); lab = km.predict(v[:, None]); K = km.n_clusters; V = np.zeros((K, *S))
    np.add.at(V, (lab, iw - w0, iu - u0), 1); V = np.stack([nd.gaussian_filter(x, .9) for x in V]); L = V.argmax(0); L[V.sum(0) < .02] = -1
    for _ in range(3):
        X = np.stack([nd.uniform_filter((L == k).astype(float), 3) for k in range(K)]); L = np.where(L < 0, -1, X.argmax(0))
    out = []; rest = q; order = np.argsort(-km.cluster_centers_[:, 0])
    for k in order[:-1]:
        m, n = nd.label(L == k)
        for i in range(1, n + 1):
            ys, xs = np.nonzero(m == i)
            if len(ys) * G * G < 80: continue
            c = unary_union([box((x + u0) * G, (y + w0) * G, (x + u0 + 1) * G, (y + w0 + 1) * G) for y, x in zip(ys, xs)]).buffer(1.6, join_style=2).buffer(-3.2, join_style=2).buffer(1.6, join_style=2).simplify(1.2)
            for g in polys(c):
                g = Polygon([(o.x + x * ca - y * sa, o.y + x * sa + y * ca) for x, y in g.exterior.coords]); g = clean(g.intersection(rest)) if g.is_valid else None
                if g is None or g.area < 80: continue
                r = [x for x in polys(rest.difference(g).buffer(-.8, join_style=2).buffer(.8, join_style=2)) if x.area > 25]
                if not r: continue
                out.append(g); rest = MultiPolygon(r) if len(r) > 1 else r[0]
    if not out: return None
    out += [x for x in polys(rest) if x.area > 25]; return None if any(np.median(D.px(x)[:, 2]) < HI for x in out if len(D.px(x))) else out
P = []
for gi, b in enumerate(B):
    p9 = D.px(b['q']); b['new'] = bool(b['fl'] * 3 > 1.8 * b['h'] + 6 and len(p9) and np.percentile(p9[:, 2], 99) < b['fl'] * 2.2)  # DSM の後に高く建て替わった
    if yk and b['h'] >= HI and not D.unknown(b['q']): b['new'] = False  # 横浜は測量が新しいので、実測を信じる
    s = None if b['new'] else split(b['q']) if b['q'].area > 300 and '無壁' not in b['t'] and b['h'] >= HI else None
    b['g'] = gi
    if s and len(s) > 1: log['高さで分けた'] += 1; P += [dict(b, q=x, part=1) for x in s]
    else: P.append(b)
B = P
# --- 7) 高さと屋根の形。種類 0 陸屋根 1 切妻 2 寄棟 3 片流れ
def roof(q, t):
    p = D.px(q, .8 if q.area > 60 else .4); v = p[:, 2]
    if len(v) < 6: return 0, 0, float(np.median(v)) if len(v) else 0, float(np.max(v)) if len(v) else 0
    med, hi = float(np.median(v)), float(np.percentile(v, 90))
    if q.area > 900 or med < HI: return 0, 0, med, hi
    lo, up = np.percentile(v, [3, 97]); k = (v > med * .4) & (v < up + .5); x, z, w = p[k, 0], p[k, 1], v[k]
    if len(w) < 12: return 0, 0, med, hi
    r = q.minimum_rotated_rectangle; c = np.array(r.exterior.coords)[:4]; a = axis(q); o = c.mean(0); ca, sa = math.cos(a), math.sin(a); u = (x - o[0]) * ca + (z - o[1]) * sa; y = -(x - o[0]) * sa + (z - o[1]) * ca
    U = ((c - o) @ (ca, sa)); Y = ((c - o) @ (-sa, ca)); hu, hy = U.max(), Y.max(); base = ((w - w.mean()) ** 2).sum(); best = (base * .62, 0, 0, med, hi)
    if q.area / max(1, r.area) < .55: return 0, 0, med, hi
    mdl = [(1, a, np.clip(1 - np.abs(y) / hy, 0, 1)), (1, a + math.pi / 2, np.clip(1 - np.abs(u) / hu, 0, 1)), (2, a, np.clip(np.minimum(1 - np.abs(y) / hy, (hu - np.abs(u)) / hy), 0, 1)), (3, a, (y / hy + 1) / 2), (3, a + math.pi, (1 - y / hy) / 2), (3, a + math.pi / 2, (1 - u / hu) / 2), (3, a - math.pi / 2, (u / hu + 1) / 2)]
    for kd, an, f in mdl:
        A = np.stack([np.ones_like(f), f], 1); s, *_ = np.linalg.lstsq(A, w, rcond=None); e = ((A @ s - w) ** 2).sum() * (1.06 if kd == 2 else 1.12 if kd == 3 else 1)
        if .6 < s[1] < 9 and s[0] > 1.6 and e < best[0]: best = (e, kd, an, float(s[0]), float(s[0] + s[1]))
    return best[1:]
for b in B:
    kd, an, ev, tp = roof(b['q'], b['t']); f = near(FIX['h'], b['q']); est = False
    if f: ev = tp = f[2]; kd = 0; est = True
    elif ('無壁' not in b['t']) and (ev < HI or b['new'] or yk and D.unknown(b['q'])):  # DSM の後に建った物：階数か、種類からの推定
        n = b['fl'] or (1 if yk and b['q'].area < 60 else 2 if b['q'].area < 200 else 3 if b['use'] in (2, 4) else 2 if b['use'] in (3, 5, 6) else 2); ev = tp = b['hh'] or n * (3.0 if b['q'].area < 400 else 4.2) + .8; kd = 0; est = True
        if b['q'].area < 160 and b['use'] in (0, 1): kd = 2; an = axis(b['q']); ev = n * 2.9; tp = ev + 1.6
    elif yk and '無壁' in b['t'] and ev < HI: ev = tp = 4.0 if b['q'].area > 150 else 3.0; kd = 0; est = True  # 屋根だけの物は PLATEAU に無い
    elif '無壁' in b['t']: ev = max(2.3, ev); tp = max(ev, tp); kd = 0
    b.update(kd=kd, an=round(math.degrees(an)) % 360, ev=ev, tp=tp, est=est, H=ev if kd == 0 else tp)
# --- 8) 屋根の色（影と明るすぎる所を外した平均）
def color(b):
    f = near(FIX.get('rgb', []), b['q'])
    if f: return tuple(f[2])
    if b['est'] and b['H'] > 40: return (152, 160, 166)  # 写真より新しい高い建物（写真の色は前の土地の物）
    q = b['q']; _, dx, dz = ph.edge(q) if b['h'] > 8 and q.area < 3000 else (0, 0, 0); r = q.buffer(-1); q = r if not r.is_empty else q; m = ph.mask(translate(q, dx, dz))
    if m is None or m[1].sum() < 3: return (128, 128, 128)
    c = m[0][m[1] > 0].astype(float); y = c.mean(1); lo, hi = np.percentile(y, [40, 88]); c = c[(y >= lo) & (y <= hi)].mean(0); return tuple(int(round(v)) for v in c[::-1])
for b in B: b['rgb'] = color(b)
# --- 9) 1つの輪に（中庭は切れ目を入れてつなぐ）
def ring(q):
    q = q.simplify(.25); q = clean(q); c = [tuple(p) for p in q.exterior.coords[:-1]]
    for h in sorted(q.interiors, key=lambda h: Polygon(h).bounds[0]):
        if Polygon(h).area < 25: continue
        d = [tuple(p) for p in h.coords[:-1]]; i, j = min(((i, j) for i in range(len(c)) for j in range(len(d))), key=lambda t: math.dist(c[t[0]], d[t[1]])); c = c[:i + 1] + d[j:] + d[:j + 1] + c[i:]
    s = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(c, c[1:] + c[:1])); return c if s > 0 else c[::-1]
G = None
if yk:
    J = json.loads(re.search(r'"terrain":(\{.*?\})', open(f"{ROOT}/src/data/{C['js']}.js").read()).group(1)); G = J
out = []; keep = []; from plateau import terrain
for x, z, d, h, _ in FIX.get('podium', []):  # 敷地いっぱいの輪しか無い高層：低い基壇と、内側へ d 引いた塔に分ける
    for b in [b for b in B if b['q'].contains(Point(x, z))]:
        w = clean(b['q'].buffer(-d, join_style=2)); B.append(dict(b, q=w)); b['q'] = b['q'].difference(w); b.update({k: h for k in ('H', 'ev', 'tp') if k in b}, est=True)
B.sort(key=lambda b: (b['g'], -b['q'].area))
for b in B:
    b['ring'] = [(round(x * 10), round(z * 10)) for x, z in ring(b['q'])]
    b['ring'] = [p for i, p in enumerate(b['ring']) if p != b['ring'][i - 1]]
    if len(b['ring']) < 3: continue
    t = 2 if '無壁' in b['t'] else 1 if '堅' in b['t'] or (b['H'] > 14) else 0; t = 9 if near(FIX.get('brick', []), b['q']) else t; b['type'] = t
    out += [t, round(b['H'] * 10)] + ([round(terrain(G, b) * 10)] if yk else []) + [len(b['ring'])] + [v for p in b['ring'] for v in p]; keep.append(b)
B = keep; data = base64.b64encode(struct.pack(f'<{len(out)}i', *out)).decode()
print(dict(log)); print('建物', len(B), '推定の高さ', sum(b['est'] for b in B), '屋根', collections.Counter(b['kd'] for b in B), '用途', collections.Counter(b['use'] for b in B), len(data) // 1024, 'KB')
pickle.dump(B, open(f'{REAL}/{name}_bld.pkl', 'wb')); pickle.dump(drops, open(f'{REAL}/{name}_drops.pkl', 'wb'))
if not dry:
    f = f"{ROOT}/src/data/{C['js']}.js"; s = open(f).read(); m = re.search(r'"buildings":\{[^{}]*\}', s); s = s[:m.start()] + f'"buildings":{{"count":{len(B)},"data":"{data}"}}' + s[m.end():]; open(f, 'w').write(s)
