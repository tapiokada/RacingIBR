# 南横浜の大きな建物の種類（事務所・ホテル・共同住宅・商業・倉庫など）を、実在の資料から決めて src/data/yoko_kinds.js に書く。
# 根拠の順：1 OSM の種別 2 建物・入っている施設の名前にある言葉（マンション・ホテル・ビル・倉庫…。名前そのものは出力しない） 3 入っている店や事務所の業種 4 写真で見て決めた一覧（yoko_kinds_photo.json）
# usage: python3 tools/real/yoko_kinds.py <REAL の置き場>   （yoko_building.parquet・yoko_place.parquet）
import sys, json, re, math, base64, collections
import numpy as np, pandas as pd, shapely
from shapely.geometry import Polygon
from shapely.strtree import STRtree
REAL = sys.argv[1]; HERE = __file__.rsplit('/', 1)[0]; SRC = HERE + '/../../src/data/'
t = open(SRC + 'yokohama.js').read(); A = json.loads(t[t.index('export default') + 14:].strip().rstrip(';')); I = np.frombuffer(base64.b64decode(A['buildings']['data']), '<i4'); B = []; k = 0; i = 0
while k < len(I):
    m = I[k + 3]
    if m > 2: B.append(dict(id=i, t=int(I[k]), h=I[k + 1] / 10, q=Polygon(I[k + 4:k + 4 + 2 * m].reshape(-1, 2) / 10).buffer(0)))
    k += 4 + 2 * m; i += 1
KX = math.cos(math.radians(35.672)) * 111320
geom = lambda w: shapely.transform(shapely.from_wkb(w), lambda c: np.c_[(c[:, 0] - 139.755) * KX, -(c[:, 1] - 35.672) * 110574])
nm = lambda n: (n or {}).get('primary') or '' if isinstance(n, dict) else ''
OS = [(geom(r['geometry']), r['class'] if isinstance(r['class'], str) else None, r['subtype'] if isinstance(r['subtype'], str) else None, nm(r['names'])) for _, r in pd.read_parquet(REAL + '/yoko_building.parquet').iterrows() if not (r['class'] in ('roof', 'carport'))]
OS = [o for o in OS if o[1] or o[2] or o[3]]; TO = STRtree([o[0] for o in OS])
PL = [(geom(r['geometry']), str(r['basic_category']), nm(r['names'])) for _, r in pd.read_parquet(REAL + '/yoko_place.parquet').iterrows() if r['confidence'] >= .55]; TP = STRtree([p[0] for p in PL])
CLS = dict(apartments='mansion', dormitory='mansion', hotel='hotel', office='office', bank='office', government='office', public='office', civic='office', retail='shop', supermarket='shop', commercial='office', warehouse='ware', industrial='factory', factory='factory', parking='parking', garages='parking', school='hall', university='hall', college='hall', hospital='hall', sports_hall='hall', train_station='hall', transportation='hall')
WORD = [('hotel', r'ホテル|hotel|\binn\b|イン$|旅館'), ('mansion', r'マンション|ハイツ|ハイム|レジデンス|residence|コーポ|ホームズ|ライオンズ|プラウド|ブリリア|シティハウス|タワーズ|メゾン|団地|住宅|アパート|ヴィラ|パレス|グランド?メゾン|ルネ|クレスト|コート$|ダイアパレス|社宅|寮$|オーベル|ザ・タワー|ガーデンズ?$|ドエル|ハウス$'), ('ware', r'倉庫|上屋|ロジスティクス|物流'), ('hall', r'体育館|ホール$|美術館|博物館|アリーナ|病院|学校'), ('office', r'ビル|ビルヂング|ビルディング|building|オフィス|センター$|会館|銀行')]
WORD = [(k, re.compile(p, re.I)) for k, p in WORD]
SHOP = re.compile('store|shop|restaurant|eatery|cafe|bar$|mall|bakery|market'); OFF = re.compile('office|professional|financial|corporate|attorney|b2b|media_service|technical|travel_service|real_estate')
PHOTO = json.load(open(HERE + '/yoko_kinds_photo.json')) if len(sys.argv) < 3 else []
out = []; why = collections.Counter(); left = []
for b in B:
    q = b['q']; a = q.area; h = b['h']
    if not (a >= 260 and h >= 6 or h >= 14 and a >= 90): continue
    kd = src = None; m = max(((q.intersection(OS[j][0]).area, int(j)) for j in TO.query(q)), default=(0, 0)); o = OS[m[1]] if m[0] > .5 * a else None; inn = [PL[j] for j in TP.query(q) if q.buffer(1).contains(PL[j][0])]; c = collections.Counter()
    for p in inn: c['shop'] += bool(SHOP.search(p[1])); c['office'] += bool(OFF.search(p[1])); c['hotel'] += p[1] in ('hotel', 'hostel', 'lodging'); c['mansion'] += bool(re.search('condominium|apartment', p[1]))
    if o and o[1] in CLS: kd, src = CLS[o[1]], 'osm'
    if not kd or (o and o[1] == 'commercial'):
        if o and o[3]:
            w = next((k for k, p in WORD if p.search(o[3])), None)
            if w: kd, src = w, 'name'
    if not kd and a > 1500 and c['shop'] >= 6: kd, src = 'shop', 'poi' # 店が多く入る大きな建物（中の不動産会社などの名前より先に決める）
    if not kd:
        v = collections.Counter(next((k for k, p in WORD if p.search(n[2])), None) for n in inn); v.pop(None, None)
        if c['shop'] >= 4: v.pop('mansion', None) # 店ばかりの建物に入る会社の名前（○○メゾン 等）で共同住宅にしない
        if v and v.most_common(1)[0][1] >= (1 if a < 1500 else 2): kd, src = v.most_common(1)[0][0], 'place'
    if not kd:
        if c['hotel'] and h > 9: kd, src = 'hotel', 'poi'
        elif c['mansion'] and c['shop'] < 4 and a < 1500: kd, src = 'mansion', 'poi'
        elif c['shop'] >= max(4, a / 350): kd, src = 'shop', 'poi'
        elif c['office'] >= max(2, a / 1200): kd, src = 'office', 'poi'
        elif c['shop'] >= 2 and a < 700: kd, src = 'shop', 'poi'
    p = q.representative_point(); hit = next((e for e in PHOTO if q.contains(shapely.Point(e[0], e[1]))), None)
    if hit and not kd: kd, src = hit[2], 'photo'
    if not kd: left.append((a * min(h, 40), round(p.x), round(p.y), round(a), h, dict(c))); why['なし'] += 1; continue
    if kd == 'shop': kd = 'mall' if a > 1500 and h < 50 else 'tile' if a < 700 else 'store'
    if kd == 'office' and h > 60: kd = 'curtain'
    if kd == 'ware' and h > 45: kd = 'office'
    out.append((kd, round(p.x, 1), round(p.y, 1), src)); why[src] += 1
G = collections.defaultdict(list)
for kd, x, z, s in sorted(out): G[kd] += [round(x), round(z)]
C = {k: collections.Counter(e[3] for e in out if e[0] == k) for k in G}
open(SRC + 'yoko_kinds.js', 'w').write('// 南横浜の大きな建物の種類：建物の中の点 [x,z,x,z,…]（m）。OSM の種別・名前の言葉・入っている店の業種・写真から（tools/real/yoko_kinds.py で作る。手で直さない）\n// ' + '／'.join(f'{k} {sum(c.values())}（{"・".join(f"{s}{n}" for s, n in c.items())}）' for k, c in C.items()) + '\nexport const YOKO_KINDS = ' + json.dumps(G, separators=(',', ':')) + ';\n')
print(why, {k: dict(c) for k, c in C.items()}); left.sort(reverse=True); json.dump(left, open(REAL + '/yoko_kinds_left.json', 'w')); print(len(left), left[:5])
