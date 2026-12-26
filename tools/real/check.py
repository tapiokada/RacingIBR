# 物差し（手元用。元データが要る）：実在の建物がどれだけ入っているか、入れた建物に根拠があるか。使い方: python3 check.py ama
import sys; from common import *
name = sys.argv[1]; C = CITY[name]; W = pickle.load(open(f'{REAL}/{name}_cand.pkl', 'rb')); B = [b['q'] for b in pickle.load(open(f'{REAL}/{name}_bld.pkl', 'rb'))]; T = STRtree(B)
# 実在とみなす物：高さがあり、写真でも屋根らしく（0.5 以上）、基盤地図情報と OSM の両方にある 15㎡ 以上の建物
real = [b['q'] for b in W['fg'] if b['q'].area >= 15 and b['h'] > 1.9 and b['p'] >= .5 and b['c'] > .6 and inbox(C, *b['q'].representative_point().coords[0])]
cov = [sum(q.intersection(B[i]).area for i in T.query(q)) / q.area for q in real]; a = sum(c > .5 for c in cov) / len(real); print('実在の建物', len(real), 'ある', round(100 * a, 2), '%'); print('無い物', [(round(q.area), round(q.centroid.x), round(q.centroid.y)) for q, c in sorted(zip(real, cov), key=lambda t: -t[0].area) if c <= .5][:12])
S = [b['q'] for b in W['fg']] + [o['q'] for o in W['ov']]; Ts = STRtree(S); u = [q for q in B if unary_union([S[i].intersection(q) for i in Ts.query(q)]).area < .5 * q.area]; print('建物', len(B), '根拠のある', round(100 * (1 - len(u) / len(B)), 2), '%', [(round(q.area), round(q.centroid.x), round(q.centroid.y)) for q in u][:12])
import itertools; ov = 0
for i, q in enumerate(B):
    for j in T.query(q):
        if j > i and q.intersection(B[j]).area > .1 * min(q.area, B[j].area): ov += 1
print('重なり合う組', ov); assert a >= .98 and len(u) / len(B) <= .01
