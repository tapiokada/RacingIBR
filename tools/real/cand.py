# 建物の候補を集めて、写真（屋根らしさ p）と高さ（h）を付ける → REAL/<町>_cand.pkl。使い方: python3 cand.py ama
import sys, random, pandas as pd
from shapely.affinity import translate, rotate
from common import *
name = sys.argv[1]; C = CITY[name]; ph = Photo(C, name)
if name == 'ama': D = Dsm(C, name)
else: from plateau import Height; D = Height(C)
fg, lost, lines = fgd_buildings(C); print('基盤地図情報の輪', len(fg), '閉じない', len(lost), '図郭の境', lines)
mid = lambda q: q.representative_point().coords[0]
fg = [(t, q) for t, q in fg if inbox(C, *mid(q)) and q.area >= 6]
if name == 'yoko':  # 横浜は PLATEAU（1/1000 の測量、2020年）の底の輪が主。基盤地図情報は、PLATEAU に無い物だけ（まっすぐ閉じた大きい輪は形が当てにならないので使わない）
    t0 = STRtree([q for _, q in fg]); F0 = pickle.load(open(f'{REAL}/yoko_foot.pkl', 'rb')); pl = []
    for k, q in F0.items():
        q = clean(q.simplify(.15))
        if q is None or q.area < 6 or not inbox(C, *mid(q)): continue
        m = max(((fg[i][1].intersection(q).area, i) for i in t0.query(q)), default=(0, 0)); pl.append((fg[m[1]][0] if m[0] > .6 * q.area else '普通建物', q))
    t1 = STRtree([q for _, q in pl]); rest = [(t, q) for t, q in fg if unary_union([pl[i][1] for i in t1.query(q)]).intersection(q).area < .3 * q.area and (q.area < 1200 or '無壁' in t)]
    print('PLATEAU の輪', len(pl), '基盤地図情報で足す', len(rest)); fg = pl + rest
ov = []
for r in pd.read_parquet(f'{REAL}/{name}_building.parquet').itertuples():
    if r.is_underground is True or r.is_underground == 1: continue
    for q in polys(geom(C, r.geometry)):
        q = clean(q)
        if q is None or q.area < 6 or not inbox(C, *mid(q)): continue
        n = r.names['primary'] if isinstance(r.names, dict) else None; num = lambda v: float(v) if v == v and v is not None else 0
        ov.append(dict(src=r.sources[0]['dataset'][:3], q=q, name=n, fl=num(r.num_floors), hh=num(r.height), id=r.id, up=r.sources[0]['update_time'], lv=num(r.level)))
        ov[-1]['cls'] = r[12] if isinstance(r[12], str) else None; ov[-1]['sub'] = r.subtype if isinstance(r.subtype, str) else None
print('範囲内', len(fg), collections.Counter(o['src'] for o in ov))
md = lambda q: (lambda p: float(np.median(p[:, 2])) if len(p) else 0.)(D.px(q))
ALL = [q for _, q in fg] + [o['q'] for o in ov]; T = STRtree(ALL); To = STRtree([o['q'] for o in ov if o['src'] == 'Ope']); OO = [o['q'] for o in ov if o['src'] == 'Ope']
H = [md(q) for q in ALL]; cov = [sum(q.intersection(OO[i]).area for i in To.query(q)) / q.area for _, q in fg]
rg = random.Random(3); pos = [q for (t, q), c, h in zip(fg, cov, H) if c > .7 and h > 2.8 and q.area >= 15]; pos = rg.sample(pos, min(4500, len(pos))); neg = []; X0, Z0, X1, Z1 = C['photo']
while len(neg) < 3500:
    q = rg.choice(pos); c = q.centroid
    if q.area > 900: continue
    x, z = rg.uniform(X0, X1), rg.uniform(Z0, Z1)
    if not inbox(C, x, z) or ph.im[int((z - Z0) * 2), int((x - X0) * 2)].max() < 3: continue
    q = rotate(translate(q, x - c.x, z - c.y), rg.uniform(0, 360) if rg.random() < .5 else 0)
    if any(ALL[i].intersection(q).area > .03 * q.area for i in T.query(q)): continue
    p = D.px(q)
    if len(p) < 4 or np.percentile(p[:, 2], 90) > 2.2: continue
    neg.append(q)
M = train_roof(ph, pos, neg); P = prob(ph, M, ALL)
pickle.dump(dict(fg=[dict(t=t, q=q, c=c, h=h, p=float(p)) for (t, q), c, h, p in zip(fg, cov, H, P)], ov=[dict(o, h=h, p=float(p)) for o, h, p in zip(ov, H[len(fg):], P[len(fg):])]), open(f'{REAL}/{name}_cand.pkl', 'wb'))
b = [0, .1, .25, .5, .75, .9, 1.01]; h = lambda n, v: print(n, len(v), np.histogram(v, b)[0]); n = len(fg)
for lo, hi, s in ((-99, 1.8, '低い'), (1.8, 999, '高い')):
    h('FGD だけ ' + s, [P[i] for i in range(n) if lo <= H[i] < hi and cov[i] < .3]); h('FGD+OSM ' + s, [P[i] for i in range(n) if lo <= H[i] < hi and cov[i] >= .5])
    for k in 'Ope', 'Mic', 'doi': h(k + ' ' + s, [P[n + i] for i, o in enumerate(ov) if o['src'] == k and lo <= H[n + i] < hi])
