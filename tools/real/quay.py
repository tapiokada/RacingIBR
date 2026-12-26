# 南横浜の陸と水の境：基盤地図情報の海岸線・水涯線で面を作り、OSM の海・川の面で「水」を見分ける → yoko_land.json（land: 陸の輪と穴、pier: 桟橋）
import sys; from common import *; import pyarrow.parquet as pq
C = CITY['yoko']; L = load_fgd(C)[1]; B = unary_union([box(*b) for b in C['boxes']]); BB = B.buffer(40, join_style=2)
O = [geom(C, r['geometry']) for r in pq.read_table(REAL + '/yoko_water.parquet').to_pylist() if r['class'] in ('ocean', 'river', 'canal', 'bay', 'sea') and r['class'] != 'waterfall']
osm = unary_union([g.buffer(0) for g in O if 'Polygon' in g.geom_type]).intersection(BB)
def lines(k):
    for l in L.get(k, []):
        g = l if hasattr(l, 'geom_type') else LineString(np.asarray(l)[:, :2])
        if g.intersects(BB): yield g.intersection(BB)
E = [g for k in [('Cstline', '海岸線'), ('Cstline', 'その他'), ('WL', '水涯線（河川）')] for g in lines(k)]
F = list(polygonize(unary_union(E + [BB.boundary, B.boundary]))); wet = []; mix = []
for f in F:
    r = f.intersection(osm).area / f.area
    if .12 < r < .88 and f.area > 400: mix.append((round(f.area), round(r, 2), *[round(v) for v in f.representative_point().coords[0]]))
    if r > .5: wet.append(f)
print('面', len(F), '水', len(wet), 'どちらとも言いにくい面', sorted(mix, reverse=True)[:20])
sea = unary_union(wet).buffer(.05).buffer(-.05)
print('水の面積 基盤', round(sea.area), 'OSM', round(osm.area), '重なり', round(sea.intersection(osm).area))
# 基盤と OSM がちがう所は写真で決めた（26か所を全部見た）：岸壁・防波堤は陸、下の点を含む所は写真でも水（造船所の水の入った入渠所・運河の奥・船の着く所）
PIER = Polygon([(-10119.6, 23593.5), (-10103.6, 23604.5), (-10194.6, 23743.7), (-10204, 23757), (-10224, 23752)])  # 写真で新しくのびた桟橋
WATER = [Point(*p) for p in [(-7004, 28041), (-8177, 26462), (-9828, 24651), (-10318, 23882), (-6917, 26665), (-10179, 23720)]]
for q in polys(sea.difference(osm).buffer(-3)):
    if q.area > 90 and q.area / q.length > .8: sea = sea.difference(q.buffer(3.2, join_style=2))
for q in polys(osm.difference(sea).buffer(-3)):
    if any(q.buffer(1).contains(p) for p in WATER): sea = sea.union(q.buffer(3, join_style=2))
sea = sea.difference(PIER)
d = [(round(q.area), *[round(v) for v in q.representative_point().coords[0]]) for g in (sea.difference(osm), osm.difference(sea)) for q in polys(g.buffer(-3))]
print('3m 以上ちがう所', sorted(d, reverse=True)[:30])
pickle.dump((sea, osm, B), open(REAL + '/yoko_sea.pkl', 'wb'))
land = [q for q in polys(B.difference(sea)) if q.area > 15]; R = lambda r: [[round(x, 1), round(z, 1)] for x, z in list(r.coords)[:-1]]
out = []
for q in land:
    s = clean(q.simplify(.25)); o = dict(p=R(s.exterior)); h = [R(i) for i in s.interiors if Polygon(i).area > 15]
    if h: o['holes'] = h
    out.append(o)
json.dump(out, open(REAL + '/yoko_land.json', 'w'), separators=(',', ':')); print('陸', len(out), '点', sum(len(o['p']) + sum(map(len, o.get('holes', []))) for o in out), os.path.getsize(REAL + '/yoko_land.json') // 1024, 'KB', [round(q.area) for q in land][:20])
