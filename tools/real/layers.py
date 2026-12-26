# 地面の種類・公園などの形・水路・木・店・点（信号・横断歩道・バス停など）→ REAL/<町>_<名前>.json。使い方: python3 layers.py ama
import sys, cv2, pandas as pd
from scipy import ndimage as nd
from common import *
name = sys.argv[1]; C = CITY[name]; yk = name == 'yoko'; ph = Photo(C, name)
if yk: from plateau import Height; D = Height(C)
else: D = Dsm(C, name)
B = pickle.load(open(f'{REAL}/{name}_bld.pkl', 'rb')); TB = STRtree([b['q'] for b in B]); FIX = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), f'fix_{name}.json')))
rd = lambda t: [(r, g) for r, g in ((r, geom(C, r['geometry'])) for _, r in pd.read_parquet(f'{REAL}/{name}_{t}.parquet').iterrows()) if inbox(C, *g.centroid.coords[0]) or g.area > 1 and any(g.intersects(box(*b)) for b in C['boxes'])]
LU, IN, WA = rd('land_use'), rd('infra'), rd('water'); tag = lambda r: dict(r['source_tags']) if r['source_tags'] is not None else {}; nm = lambda r: r['names']['primary'] if isinstance(r['names'], dict) else None
save = lambda k, o: json.dump(o, open(f'{REAL}/{name}_{k}.json', 'w'), ensure_ascii=False, separators=(',', ':')); b64 = lambda f, v: base64.b64encode(np.asarray(v).astype(f).tobytes()).decode()
BX = unary_union([box(*b) for b in C['boxes']])
# --- 1) 面：公園・校庭・駐車場・畑・墓地・水面
K = dict(park='park', playground='playground', recreation_ground='park', garden='park', plaza='plaza', pedestrian='plaza', school='school', kindergarten='school', college='school', university='school', pitch='pitch', track='pitch', stadium='pitch', farmland='farm', allotments='farm', plant_nursery='farm', orchard='farm', cemetery='cemetery', grave_yard='cemetery', grass='grass', flowerbed='grass', greenfield='grass', meadow='grass', brownfield='vacant', construction='vacant', marina='marina', pier='pier')
PUB = {'park', 'playground', 'plaza', 'cemetery'}; areas = []; bad = re_ = None
import re
CO = re.compile('株式会社|マンション|ハイツ|幼稚園|保育|学院|専用')
def addA(k, g, n=None, **x):
    for q in polys(g.intersection(BX) if not BX.contains(g) else g):
        q = clean(q.simplify(.5))
        if q is None or q.area < 20: continue
        areas.append(dict(k=k, **({'n': n} if n and k in PUB and not CO.search(n) else {}), **x, q=q))
for r, g in LU:
    k = K.get(r['class'])
    if k and g.area: addA(k, g, nm(r), **({'sport': tag(r)['sport']} if 'sport' in tag(r) and k == 'pitch' else {}))
ub = lambda q: sum(q.intersection(B[i]['q']).area for i in TB.query(q)) / q.area
for r, g in IN:
    if r['class'] == 'parking' and g.area > 20:
        t = tag(r); p = t.get('parking'); k = 'rooftop_parking' if p == 'rooftop' or (p != 'surface' and ub(g) > .6) else 'parking'
        if p in ('multi-storey', 'underground') and k == 'parking': continue
        addA(k, g)
for x, z, n in FIX.get('rooftop', []):  # 屋上が駐車場の建物（写真で確認）
    for i in TB.query(Point(x, z)):
        if B[i]['q'].contains(Point(x, z)): addA('rooftop_parking', B[i]['q'], b=int(i))
streams = []; nowl = road_ = 0; LG = cv2.cvtColor(cv2.GaussianBlur(ph.im, (0, 0), .8), cv2.COLOR_BGR2LAB)[..., 0]; R = load_fgd(C)[1]; WL = [LineString(l) for (c, t), L in R.items() if c == 'WL' for l in L]; TW = STRtree(WL) if WL else None
for x, z, h, n, k in FIX.get('raised', []):  # 高くなった広場（駐車場の上の庭など）。h は PLATEAU の実測の高さ
    q = pickle.load(open(f'{REAL}/{name}_foot.pkl', 'rb')); q = min((v for v in q.values() if v.contains(Point(x, z))), key=lambda v: v.area); addA(k, q, n, h=h)
for r, g in WA:
    if yk and r['class'] in ('ocean', 'bay', 'sea', 'river', 'canal') and g.area > 10: continue  # 海と川は land（岸の線）で
    if g.area > 10: addA('pool' if r['class'] == 'swimming_pool' else 'water', g)
    elif 'Line' in g.geom_type and r['class'] in ('stream', 'river', 'canal', 'drain', 'ditch'):
        t = tag(r)
        if t.get('tunnel', 'no') != 'no' or t.get('covered', 'no') != 'no' or t.get('location') == 'underground': continue
        for l in ([g] if g.geom_type == 'LineString' else g.geoms):
            l = l.intersection(BX); 
            for s in ([l] if l.geom_type == 'LineString' else getattr(l, 'geoms', [])):
                if s.geom_type != 'LineString' or s.length < 8 or any(a['k'] == 'water' and a['q'].contains(s.interpolate(.5, True)) for a in areas): continue
                w = []
                for f in (.1, .3, .5, .7, .9):  # 左右の水涯線までの距離の和が幅
                    p, p2 = s.interpolate(f, True), s.interpolate(min(1, f + .02), True); d = math.hypot(p2.x - p.x, p2.y - p.y) or 1; nx_, ny_ = -(p2.y - p.y) / d, (p2.x - p.x) / d; sd = []
                    for g_ in (1, -1): y_ = LineString([p, (p.x + g_ * nx_ * 14, p.y + g_ * ny_ * 14)]); sd.append(min([y_.intersection(WL[i]).distance(p) for i in (TW.query(y_) if TW else []) if y_.intersects(WL[i])] or [99]))
                    if sum(sd) < 28: w.append(sum(sd) / 2)
                if len(w) < 3 or np.median(w) > 14: nowl += s.length; continue  # 水涯線（基盤地図情報）の裏づけが無い水路は、暗渠かもしれないので置かない
                cap = max(.8, 2 * float(np.median(w))); run = []; ws = []; lost = 0
                if any(a['k'] == 'water' and a['q'].distance(s.interpolate(.5, True)) < 8 for a in areas) and cap > 3: continue  # 池の縁の輪の読み違い
                def flush():
                    if len(run) > 1: streams.append(dict(w=round(min(cap, max(.8, float(np.median(ws)))), 1), p=[round(v, 1) for c in LineString(run).simplify(.4).coords for v in c]))
                n_ = max(1, round(s.length / 10))
                for t0 in range(n_):  # 10m ごとに、写真で暗い帯に見える所だけ残す（水涯線が古く、今は道になっている所を除く）
                    P0, P1 = s.interpolate(t0 / n_, True), s.interpolate((t0 + 1) / n_, True); d = math.hypot(P1.x - P0.x, P1.y - P0.y) or 1; nx_, ny_ = -(P1.y - P0.y) / d, (P1.x - P0.x) / d; pf = []
                    for o in np.arange(-6, 6.1, .5): v = [LG[min(max(int((c_.y + o * ny_ - ph.z0) * 2), 0), LG.shape[0] - 1), min(max(int((c_.x + o * nx_ - ph.x0) * 2), 0), LG.shape[1] - 1)] for c_ in (s.interpolate((t0 + e) / n_, True) for e in np.arange(.05, 1, .1))]; pf.append(float(np.median(v)))
                    pf = np.array(pf); k_ = 10 + int(pf[10:15].argmin())
                    if pf[k_] < 74:
                        a_ = b_ = k_
                        while a_ > 0 and pf[a_ - 1] < 78: a_ -= 1
                        while b_ < 24 and pf[b_ + 1] < 78: b_ += 1
                        if not run: run.append((P0.x, P0.y))
                        run.append((P1.x, P1.y)); ws.append((b_ - a_ + 1) * .5)
                    else: flush(); run, ws = [], []; road_ += d
                flush()
# --- 2) 地面：写真の色（0.5m）を 2m の升に。影は近くの明るい所の種類で埋める
CL = ['asphalt', 'soil', 'grass', 'trees', 'gravel', 'water', 'roof', 'field', 'court']; cell = 2; bx = [min(b[0] for b in C['boxes']), min(b[1] for b in C['boxes']), max(b[2] for b in C['boxes']), max(b[3] for b in C['boxes'])]
gx, gz = math.floor(bx[0]), math.floor(bx[1]); gw, gh = int((bx[2] - gx) / cell) + 1, int((bx[3] - gz) / cell) + 1
if yk: gx, gz, gw, gh = -11640, 23160, 2690, 2615  # 岸の格子（yokohama_coast.js）と同じ升にそろえる
lab = cv2.cvtColor(cv2.GaussianBlur(ph.im, (0, 0), 1), cv2.COLOR_BGR2LAB).astype(np.int16); L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]
c = np.full(L.shape, 0, np.uint8); sh = L < 64; c[(b >= 133) & (a >= 126) & (L > 92)] = 1; c[(a <= 125) & (b >= 130) & (L < 175)] = 2; c[(L > 150) & (b >= 128) & (b < 135) & (a > 124)] = 4; c[(np.abs(a - 128) > 9) & (L > 70) & (c != 2)] = 8; c[(b < 118) & (L > 90)] = 8
pink = (a >= 133) & (b < 132) & (L > 105)
def raster(gs, S=1.0, ox=gx, oz=gz, w=None, h=None):
    m = np.zeros((h or gh, w or gw), np.uint8)
    for g in gs:
        for q in polys(g):
            cv2.fillPoly(m, [np.round((np.array(q.exterior.coords) - (ox, oz)) / S - .5).astype(np.int32)], 1)
            for i in q.interiors: cv2.fillPoly(m, [np.round((np.array(i.coords) - (ox, oz)) / S - .5).astype(np.int32)], 0)
    return m > 0
rb = lambda gs: raster(gs, 2.0)
ox, oy = int((gx - ph.x0) * 2), int((gz - ph.z0) * 2); H, Wd = gh * 4, gw * 4; pad = lambda A, v: np.pad(A, ((max(0, -oy), max(0, oy + H - A.shape[0])), (max(0, -ox), max(0, ox + Wd - A.shape[1]))), constant_values=v)[max(0, oy):max(0, oy) + H, max(0, ox):max(0, ox) + Wd]
c, sh, pk = pad(c, 0), pad(sh | (ph.im.max(2) < 4), True), pad(pink, False); V = np.stack([((c == k) & ~sh).reshape(gh, 4, gw, 4).sum((1, 3)) for k in range(9)]).astype(np.float32)
roofm = rb([x['q'].buffer(.6) for x in B if x['type'] < 2]); V[:, roofm] = 0; V[8] *= .8
S = np.stack([nd.gaussian_filter(v, .8) for v in V]); tot = S.sum(0); G = S.argmax(0); known = tot > 1.2
i = nd.distance_transform_edt(~known, return_distances=False, return_indices=True); G = G[tuple(i)].astype(np.uint8)
# 木の影の草地などより、はっきり分かっている物で上書き
J = json.loads(open(f"{ROOT}/src/data/{C['js']}.js").read().split('export default', 1)[1].strip().rstrip(';')); rail = []
for l in R.get(('RailCL', '普通鉄道'), []): rail.append(LineString(l).buffer(2.6))
road = [LineString([(p[0], p[1]) for p in r['p']]).buffer(max(1.2, float(np.median([p[2] for p in r['p']])) * .8)) for r in J['roads'] if len(r['p']) > 1]
Am = lambda *k: [x['q'] for x in areas if x['k'] in k]
farm = rb(Am('farm')); G[farm & (G != 2)] = 7; soilpk = rb(Am('park', 'playground', 'school')); ball = [x['q'] for x in areas if x['k'] == 'pitch' and not re.search('tennis|basket|futsal', x.get('sport', ''))]; G[rb(Am('pitch')) & (G == 0) & ~roofm] = 8; G[rb(ball) & np.isin(G, (0, 8)) & ~roofm] = 1
Ls = cv2.resize(pad(L.astype(np.float32), 0), (gw, gh), interpolation=cv2.INTER_AREA); k_ = soilpk & (G == 0) & (Ls < 100) & ~roofm; j = nd.distance_transform_edt(~np.isin(G, (1, 2)), return_distances=False, return_indices=True); G[k_] = G[tuple(j)][k_]  # 公園の木かげは、まわりの土・草
for q in Am('parking', 'plaza'):  # 舗装の明るい所・車を土や砂利と読み違えないよう、駐車場は多い方にそろえ、広場は舗装にする（草・木は残す）
    m = rb([q]) & ~roofm; m0 = m & (G != 2)
    if m0.sum() >= 3: n_ = np.bincount(G[m0], minlength=9); k = int(n_.argmax()) if n_.max() > .6 * n_.sum() and n_.argmax() in (1, 4) else 0; G[m0] = k
for q in Am('plaza'): m = rb([q]) & np.isin(G, (1, 4)); G[m] = 0
if yk:  # 港の明るい・桃色がかったコンクリートを、土・砂利と読み違えない：公園・学校・空き地・農地などの中だけ土と砂利を認める
    m = ~rb([q.buffer(1) for q in Am('park', 'playground', 'school', 'farm', 'pitch', 'cemetery', 'vacant', 'grass')]); G[m & np.isin(G, (1, 4, 8)) & ~roofm] = 0
    coast_ = nd.distance_transform_edt(~rb([pickle.load(open(REAL + '/yoko_sea.pkl', 'rb'))[0]])) * cell < 90; G[rb(Am('park')) & ((G == 4) | (G == 1) & coast_ & (Ls > 112)) & ~roofm] = 0  # 海ぎわの公園の、れんが・石の明るい舗装
G[rb(road)] = 0; G[rb(rail)] = 4; G[rb(Am('water', 'pool') + [LineString(list(zip(s['p'][::2], s['p'][1::2]))).buffer(s['w'] / 2) for s in streams if s['w'] > 2])] = 5
# 細かい斑点をならす（3×3 の多数決を2回）
for _ in range(2):
    X = np.stack([nd.uniform_filter((G == k).astype(np.float32), 3) for k in range(9)]); m = X.argmax(0); G = np.where(X.max(0) > .56, m, G).astype(np.uint8)
if yk:  # 小さい斑点（12升＝48㎡未満。水は除く）は、まわりの種類に
    lb_ = np.zeros(G.shape, np.int32); n_ = 0
    for k in range(9): l_, m_ = nd.label(G == k); lb_[l_ > 0] = l_[l_ > 0] + n_; n_ += m_
    bad_ = (np.bincount(lb_.ravel())[lb_] < 12) & (G != 5); G = G[tuple(nd.distance_transform_edt(bad_, return_distances=False, return_indices=True))]
prev = nd.distance_transform_edt(roofm, return_distances=False, return_indices=True); G = G[tuple(prev)]  # 建物の下は周りの地面と同じにしておく（圧縮のため。建物は buildings を見る）
# --- 3) 木：地面から 2.5m 以上で、建物でなく、写真で緑（桜は桃色・冬枯れは茶）
trees = []
import multiprocessing
def add_trees():
    n = D.n.copy(); m = raster([x['q'].buffer(1.2) for x in B], 1.0, D.x0, D.z0, D.w, D.h); n[m] = 0
    small = lambda X: cv2.resize(X.astype(np.float32), (D.w, D.h), interpolation=cv2.INTER_AREA)
    gr = small((a <= 125) & (b >= 129)); pi = small(pink); LL, aa, bb = small(L), small(a), small(b); tx = np.sqrt(np.maximum(0, small(L.astype(np.float32) ** 2) - LL ** 2)); loc = nd.uniform_filter
    veg = loc(gr, 5) + 1.3 * loc(pi, 5); br = (loc(bb, 5) > 130) & (loc(LL, 5) < 105) & (loc(aa, 5) < 131)
    eg = raster([LineString([(p[0], p[1]) for p in r['p']]).buffer(max(1., p_hw(r) - .5)) for r in J['roads'] if len(r['p']) > 1], 1.0, D.x0, D.z0, D.w, D.h); rl = raster([q.buffer(2) for q in rail], 1.0, D.x0, D.z0, D.w, D.h)
    big = nd.binary_opening(n > 2.2, iterations=1); chm = nd.gaussian_filter(np.where(big, n, 0), .9); ok = (veg > .22) | (br & soil_near)
    ok &= ~rl & ~(eg & (veg < .45)); chm[~ok] = 0; chm[chm > 28] = 0
    pkm = (chm == nd.maximum_filter(chm, size=5)) & (chm > 2.6); L_, k = nd.label(pkm); mk = L_.astype(np.int32)
    from scipy.ndimage import watershed_ift
    inv = np.clip((30 - chm) * 200, 0, 60000).astype(np.uint16); mk[chm < 2.0] = -1; ws = watershed_ift(inv, mk); 
    idx = np.arange(1, k + 1); ar = nd.sum(np.ones_like(chm), ws, idx); hh = nd.maximum(n, ws, idx); com = nd.center_of_mass(np.ones_like(chm), ws, idx); gm, pm, lm = nd.mean(loc(gr, 3), ws, idx), nd.mean(loc(pi, 3), ws, idx), nd.mean(LL, ws, idx)
    out = []
    for j in range(k):
        if not ar[j] >= 4: continue
        x, z = com[j][1] + D.x0 + .5, com[j][0] + D.z0 + .5
        if not inbox(C, x, z): continue
        r = min(8, math.sqrt(ar[j] / math.pi)); kd = 1 if pm[j] > .22 and pm[j] > .6 * gm[j] else 3 if gm[j] < .25 else 2 if lm[j] < 62 else 0
        out.append((x, z, r, min(hh[j], 28), kd))
    return out
p_hw = lambda r: float(np.median([p[2] for p in r['p']]))
if not yk:
    gs = cv2.resize(((G == 1) | (G == 2)).astype(np.uint8), None, fx=2, fy=2, interpolation=0); soil_near = np.zeros((D.h, D.w), bool); y0, x0 = gz - D.z0, gx - D.x0; h_, w_ = min(gs.shape[0], D.h - y0), min(gs.shape[1], D.w - x0); soil_near[y0:y0 + h_, x0:x0 + w_] = gs[:h_, :w_] > 0; soil_near = nd.binary_dilation(soil_near, iterations=2); trees = add_trees()
else:
    from ytrees import trees_from_photo; trees = trees_from_photo(C, ph, B, J, G, (gx, gz, cell))
if yk:  # 緑色のプール・ハスや藻におおわれた池を、木と読み違えない：幹がまわりまで水の所は除く（岸の木は残す）
    w_ = nd.binary_erosion(G == 5, np.ones((3, 3))); trees = [t for t in trees if not w_[int((t[1] - gz) / cell), int((t[0] - gx) / cell)]]
# 木の樹冠の下（草・土でない所）は trees に
if trees:
    tm = np.zeros((gh, gw), np.uint8)
    for x, z, r, h, k in trees: cv2.circle(tm, (int((x - gx) / 2), int((z - gz) / 2)), max(0, int(r / 2 - .3)), 1, -1)
    G[(tm > 0) & np.isin(G, (2,)) & ~roofm] = 3
if yk: G[rb([pickle.load(open(REAL + '/yoko_sea.pkl', 'rb'))[0]])] = 5
G[~raster([BX.buffer(1)], 2.0)] = 0
f = G.ravel(); e = np.flatnonzero(np.diff(f)) + 1; st = np.r_[0, e]; ln = np.diff(np.r_[st, len(f)]); by = bytearray()
for s, n in zip(st, ln):  # 1バイト＝種類(下位4bit)+長さ1〜15(上位4bit)。上位が 0 なら、続く varint（7bit ずつ）が長さ
    v = int(f[s])
    if n <= 15: by.append(v | int(n) << 4)
    else:
        by.append(v); n = int(n)
        while n > 127: by.append(n & 127 | 128); n >>= 7
        by.append(n)
save('ground', dict(cell=cell, x0=gx, z0=gz, w=gw, h=gh, classes=CL, enc='rle', data=base64.b64encode(bytes(by)).decode()))
np.save(f'{REAL}/{name}_ground.npy', G); print('地面', gw, gh, len(by) // 1024, 'KB', {CL[k]: round(float((G == k).mean()), 3) for k in range(9)})
T = np.array([[round(x * 10), round(z * 10), round(r * 10), round(h * 10), k] for x, z, r, h, k in trees], int).reshape(-1, 5); T = T[np.lexsort((T[:, 0], T[:, 1] // 1000))]
if yk: O = [round(C['photo'][0] * 10), round(C['photo'][1] * 10)]
else: O = [0, 0]
save('trees', dict(count=len(T), ox=O[0], oz=O[1], pos=b64('<u2' if yk else '<i2', (T[:, :2] - O).ravel()), r=b64('u1', T[:, 2]), h=b64('<u2', T[:, 3]), kind=b64('u1', T[:, 4]), kinds=['green', 'cherry', 'dark', 'bare'])); np.save(f'{REAL}/{name}_trees.npy', T)
print('木', len(T), np.bincount(T[:, 4]) if len(T) else '')
save('areas', [dict({k: v for k, v in x.items() if k != 'q'}, p=[round(v, 1) for c_ in x['q'].exterior.coords[:-1] for v in c_], **({'holes': [[round(v, 1) for c_ in h.coords[:-1] for v in c_] for h in x['q'].interiors if Polygon(h).area > 20]} if any(Polygon(h).area > 20 for h in x['q'].interiors) else {})) for x in areas]); save('streams', streams)
print('面', collections.Counter(x['k'] for x in areas), '水路', len(streams), '裏づけなしで除いた', round(nowl), 'm 写真で水に見えず除いた', round(road_), 'm', round(sum(LineString(list(zip(s['p'][::2], s['p'][1::2]))).length for s in streams)), 'm')
# --- 4) 店：位置と業種だけ（名前は持たない）
RULE = [('conv', 'convenience'), ('super', 'grocery|supermarket|warehouse_club|asian_grocery'), ('drug', 'pharmacy|drugstore|cosmetics'), ('ramen', 'ramen|noodle|udon|soba'), ('sushi', 'sushi'), ('yakiniku', 'barbecue|steak|korean'), ('izakaya', 'sake_bar|izakaya|gastropub|japanese_pub'), ('karaoke', 'karaoke'), ('bar', r'\bbar\b|_bar$|pub$|lounge|night|cocktail|dance_club|jazz'), ('chinese', 'chinese|dim_sum|taiwan'), ('curry', 'curry|indian|thai|asian|vietnam'), ('pizza', 'italian|pizza|french|spanish|european'), ('fastfood', 'fast_food|burger|chicken|sandwich|food_court'), ('cafe', 'cafe|coffee|tea_room|bubble_tea|juice'), ('sweets', 'dessert|candy|ice_cream|donut|chocolat|patisserie|cake'), ('bakery', 'bakery'), ('food', 'butcher|delicatessen|produce|seafood_market|liquor|food_and_beverage|fish'), ('restaurant', 'restaurant|eatery|diner|food'), ('hair', 'hair_salon|barber|hairdress'), ('beauty', 'beauty|nail|spa$|skin|massage|hair_removal|personal_or'), ('dental', 'dent'), ('hospital', '^hospital$'), ('clinic', 'doctor|clinic|medic|health|ortho|derma|pediat|nose|acupunct|chiropr|naturo|care_facility|eye_care'), ('vet', 'veterin'), ('pet', 'pet_|animal'), ('optic', 'eyewear|optic'), ('clothes', 'cloth|fashion|shoe|boutique|jewel|bridal|luggage'), ('book', 'book|stationery|music_and_dvd'), ('phone', 'mobile_phone'), ('electronics', 'electronics|computer|camera|appliance'), ('home', 'home_improve|hardware|furniture|home_goods|building_supply'), ('bike', 'bike|bicycle'), ('moto', 'motorcycle'), ('gas', 'gas_station|fueling'), ('car', 'auto|car_|tire'), ('toy', 'toy|hobby|craft'), ('recycle', 'second_hand|thrift'), ('flower', 'florist|flower'), ('discount', 'discount|department|shopping_mall'), ('arcade', 'arcade|casino|amuse|pachinko'), ('gym', 'gym|fitness|yoga|dance_studio|martial|swim|climbing|sport'), ('juku', 'tutor|language_school|music_school|specialty_school|education|vocational|place_of_learning'), ('hotel', 'hotel|hostel|lodging|inn$'), ('bank', '^bank|credit_union'), ('post', 'post_office'), ('laundry', 'laundr|dry_clean'), ('estate', 'real_estate|property'), ('koban', 'police'), ('temple', 'buddhist'), ('shrine', '^shrine|shinto'), ('church', 'christian'), ('nursery', 'preschool|child_care|day_care'), ('elder', 'senior|retirement|assisted|nursing'), ('office', 'office|insur|attorney|account|legal|professional|b2b|financial|travel|agency|consult|architect|it_service|software|advert'), ('factory', 'manufactur|industrial|metal|supplier|printing|freight|storage|contractor|construction|electric|plumb|home_service'), ('shop', 'store|shop|shopping|market')]
RULE = [(k, re.compile(p)) for k, p in RULE]; SKIP = re.compile('^(atm|parking|park|bridge|historic|river|street_art|monument|package_locker|photo_booth|geographic|public_plaza|playground|sculpt|rental_kiosk|train_station|bus_station|condominium|lottery_vendor|event|party|.*_school|college)'); TK = re.compile('language_school|music_school|specialty_school|tutor')
poi = []; n0 = 0
for _, r in pd.read_parquet(f'{REAL}/{name}_place.parquet').iterrows():
    g = geom(C, r['geometry']); t = (r['taxonomy'] or {}).get('primary') if isinstance(r['taxonomy'], dict) else None; t = t or r['basic_category']
    if not isinstance(t, str) or not inbox(C, g.x, g.y) or r['confidence'] < .55 or r['operating_status'] in ('permanently_closed', 'temporarily_closed', 'closed'): continue
    if SKIP.match(t) and not TK.search(t): continue
    k = next((k for k, p in RULE if p.search(t)), None)
    if not k: continue
    n0 += 1; m = sorted((B[i]['q'].distance(g), int(i)) for i in TB.query(g.buffer(14)) if B[i]['type'] < 2)
    if not m or m[0][0] > 14: continue  # 建物の無い所の店は、位置が信用できないので使わない
    poi.append((k, g.x, g.y, m[0][1], float(r['confidence'])))
seen = collections.Counter(); out = []
for k, x, z, bi, cf in sorted(poi, key=lambda p: -p[4]):
    if any(o['c'] == k and o['b'] == bi and math.hypot(o['x'] - x, o['z'] - z) < 25 for o in out[-400:]) or seen[bi] >= max(3, B[bi]['q'].area / 60): continue
    seen[bi] += 1; out.append(dict(x=round(x, 1), z=round(z, 1), c=k, b=bi))
save('poi', out); print('店', n0, '→', len(out), collections.Counter(o['c'] for o in out).most_common(60))
# --- 5) 点：OSM にある物（実在の位置）
PK = dict(traffic_signals='signal', crossing='crossing', bus_stop='bus_stop', vending_machine='vending', post_box='post_box', bench='bench', toilets='toilets', drinking_water='water_tap', fire_hydrant='hydrant', bicycle_parking='bicycle_parking', bicycle_rental='bicycle_rental', power_tower='power_tower', information='information', fountain='fountain', artwork='artwork', communication_tower='tower', water_tower='water_tower', charging_station='charging', storage_tank='tank', picnic_table='picnic_table', waste_basket='waste_basket', street_lamp='lamp', power_pole='power_pole', lighthouse='lighthouse', crane='crane', bollard='bollard', gate='gate')
pts = collections.defaultdict(list); line = collections.defaultdict(list)
for r, g in IN:
    k = PK.get(r['class']); t = tag(r)
    if k and g.geom_type == 'Point' and inbox(C, g.x, g.y): pts[k].append([round(g.x, 1), round(g.y, 1)] + ([nm(r)] if k == 'bus_stop' and nm(r) else []) + ([t['crossing']] if k == 'crossing' and t.get('crossing') in ('unmarked', 'traffic_signals') else []))
    elif r['class'] in ('fence', 'wall', 'hedge', 'retaining_wall', 'guard_rail') and 'Line' in g.geom_type or r['class'] == 'crossing' and 'Line' in g.geom_type:
        for l in ([g] if g.geom_type == 'LineString' else g.geoms):
            if inbox(C, *l.centroid.coords[0]): line[r['class']].append([round(v, 1) for c_ in l.simplify(.3).coords for v in c_])
    elif k and g.area > 0 and inbox(C, *g.centroid.coords[0]): c_ = g.centroid; pts[k].append([round(c_.x, 1), round(c_.y, 1)])
if yk:  # 本物の橋の上の信号などでも、その橋の道がゲームに無ければ水に浮いてしまうので出さない
    w_ = nd.binary_erosion(G == 5, np.ones((3, 3))); RD = unary_union([LineString([(p[0], p[1]) for p in r['p']]).buffer(p_hw(r) + 6) for r in J['roads'] if len(r['p']) > 1])
    for k in ('signal', 'crossing', 'bus_stop', 'vending', 'post_box'): pts[k] = [e for e in pts.get(k, []) if not w_[int((e[1] - gz) / cell), int((e[0] - gx) / cell)] or RD.contains(Point(e[0], e[1]))]
save('points', dict(pts)); save('lines', dict(line)); print('点', {k: len(v) for k, v in pts.items()}, '線', {k: len(v) for k, v in line.items()})
