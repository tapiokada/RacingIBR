# ニュルブルクリンクの北コース（Nordschleife）、24時間耐久コース（Nordschleife ＋ GP コース。アリーナ区間を通らない形／通る形）、GP コース単体のデータを作る
# コーナー名は地名のものだけ（スポンサー名・人名のコーナーは一般的な呼び名に）
# usage: python3 tools/nring_data.py <dataDir> src/data/nring.js
#   dataDir/de-20832.geojson : Nordschleife の中心線（OpenStreetMap relation 38566 の raceway 53本を時計回りにつないだもの。
#                              区間ごとの OSM width タグ付き。GitHub prozac0401/WebSim の data/osm から）
#   dataDir/tum_gp.geojson   : GP コース周辺の raceway（OpenStreetMap、overpass で 2020-01 に書き出したもの。GitHub TUMFTM/laptime-simulation）
#   dataDir/terr/14_{x}_{y}.png : 標高タイル（AWS Terrain Tiles、terrarium 形式 z14。欧州は EU-DEM／SRTM 由来）
# 座標：x 東・z 南 [m]、原点は ORIGIN。地図データ © OpenStreetMap contributors（ODbL）
import sys, json, math, base64, struct
import numpy as np
from PIL import Image
from scipy import sparse
from scipy.sparse.linalg import spsolve

data_dir, out_file = sys.argv[1], sys.argv[2]
ORIGIN = (50.3460, 6.9600)
LAT0, LON0 = ORIGIN
KX = math.cos(math.radians(LAT0)) * 111320
KZ = 110574
xz = lambda p: (((p[0] - LON0) * KX), (-(p[1] - LAT0) * KZ))
ll = lambda x, z: (LON0 + x / KX, LAT0 - z / KZ)

# ---- 標高タイル ----
tiles = {}
def tile(x, y):
    k = (x, y)
    if k not in tiles:
        a = np.array(Image.open(f'{data_dir}/terr/14_{x}_{y}.png').convert('RGB')).astype(np.float64)
        tiles[k] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    return tiles[k]
def dem(lon, lat):
    n = 2 ** 14
    gx = (lon + 180) / 360 * n * 256 - 0.5
    lr = math.radians(lat)
    gy = (1 - math.log(math.tan(lr) + 1 / math.cos(lr)) / math.pi) / 2 * n * 256 - 0.5
    x0, y0 = math.floor(gx), math.floor(gy); fx, fy = gx - x0, gy - y0
    def px(a, b):
        tx, ty = a // 256, b // 256
        return tile(tx, ty)[b - ty * 256, a - tx * 256]
    return px(x0, y0) * (1 - fx) * (1 - fy) + px(x0 + 1, y0) * fx * (1 - fy) + px(x0, y0 + 1) * (1 - fx) * fy + px(x0 + 1, y0 + 1) * fx * fy

# ---- 入力 ----
NSJ = json.load(open(f'{data_dir}/de-20832.geojson'))
NS_RAW = [xz(p) for p in NSJ['geometry']['coordinates']]
if math.hypot(NS_RAW[0][0] - NS_RAW[-1][0], NS_RAW[0][1] - NS_RAW[-1][1]) < 0.5: NS_RAW = NS_RAW[:-1]
# 区間ごとの幅員（OSM width タグ）：頂点ごと
segw = NSJ['properties']['sourceSegments']
NS_W = []
for i in range(len(NS_RAW)):
    w = 9.0
    for s in segw:
        if s['fromSegment'] <= i and s.get('widthM'): w = s['widthM']
    NS_W.append(w)
GPJ = json.load(open(f'{data_dir}/tum_gp.geojson'))
WAY = {f['properties']['@id']: [xz(p) for p in f['geometry']['coordinates']] for f in GPJ['features']}
GP = WAY['way/27852990']  # GP コース（一周）
A_OUT = WAY['way/26543901']  # Anbindung zur Nordschleife（GP → 北コース）
A_IN = WAY['way/27852583']  # Anbindung zum GP Kurs（北コース → GP）
VAR24 = WAY['way/31010602']  # Variante 24h-Rennen（メルセデスアリーナを通らない）
F1S = WAY['way/32894598']  # Formel-1-Schikane（NGK シケイン）

def near(P, q): return min(range(len(P)), key=lambda i: math.hypot(P[i][0] - q[0], P[i][1] - q[1]))
def seg(P, a, b): return P[a:b + 1] if a <= b else P[a:] + P[:b + 1]

# ---- 24時間耐久コース：GP（ピットストレート）→ … → 24h バリアント → … → NGK（F1）シケイン → 北コースへ → 北コース → GP へ ----
i_out, i_in = near(GP, A_OUT[0]), near(GP, A_IN[-1])
v0, v1 = near(GP, VAR24[0]), near(GP, VAR24[-1])
f0, f1 = near(GP, F1S[0]), near(GP, F1S[-1])
j_out, j_in = near(NS_RAW, A_OUT[-1]), near(NS_RAW, A_IN[0])
gp_part = []
i = i_in
while True:
    if i == v0: gp_part += VAR24; i = v1 + 1; continue
    if i == f0: gp_part += F1S; i = f1 + 1; continue
    gp_part.append(GP[i])
    if i == i_out: break
    i = (i + 1) % len(GP)
def gp_lap(i0, i1, var24):  # GP コースを i0 から i1 まで（var24：アリーナ区間を通らない 24h バリアント、F1 シケインは常に通る）
    out, i = [], i0
    while True:
        if var24 and i == v0: out += VAR24; i = v1 + 1; continue
        if i == f0:
            out += F1S
            if i1 == f1: break
            i = f1 + 1; continue
        out.append(GP[i])
        if i == i1: break
        i = (i + 1) % len(GP)
    return out
gp_arena = gp_lap(i_in, i_out, False)
gp_full = gp_lap(f1 + 1, f1, False)  # GP コース単体（一周。F1 シケインの出口から始めて F1 シケインを通って閉じる）
GPC = [(p, 13.5, 0) for p in gp_full]
H24A = [(p, 13.5, 0) for p in gp_arena] + [(p, 10.0, 0) for p in A_OUT[1:]] + [(NS_RAW[k], NS_W[k], 1) for k in range(j_out, j_in + 1)] + [(p, 10.0, 0) for p in A_IN[1:-1]]
H24 = [(p, 13.5, 0) for p in gp_part] + [(p, 10.0, 0) for p in A_OUT[1:]] + [(NS_RAW[k], NS_W[k], 1) for k in range(j_out, j_in + 1)] + [(p, 10.0, 0) for p in A_IN[1:-1]]
NS = [(NS_RAW[k], NS_W[k], 1) for k in range(len(NS_RAW))]

# ---- 2m 間隔の中心線（コーナーは前後の移動平均で丸める）----
def build(pts):
    P = np.array([p for p, _, _ in pts]); W = np.array([w for _, w, _ in pts]); Zn = np.array([z for _, _, z in pts])
    # 1m 間隔
    seglen = np.hypot(*(np.roll(P, -1, 0) - P).T); cum = np.r_[0, np.cumsum(seglen)]; L = cum[-1]
    s = np.arange(0, L, 1.0)
    idx = np.searchsorted(cum, s, side='right') - 1; t = (s - cum[idx]) / np.maximum(seglen[idx], 1e-9)
    nxt = (idx + 1) % len(P)
    Q = P[idx] + (P[nxt] - P[idx]) * t[:, None]
    Wq = W[idx]; Zq = Zn[idx]
    n = len(Q)
    for r in (4, 4, 3):  # ±4m・±4m・±3m の移動平均（閉じた輪）
        Q = sum(np.roll(Q, k, 0) for k in range(-r, r + 1)) / (2 * r + 1)
    # 2m 間隔に
    seglen = np.hypot(*(np.roll(Q, -1, 0) - Q).T); cum = np.r_[0, np.cumsum(seglen)]; L = cum[-1]
    m = int(round(L / 2)); s = np.arange(m) * (L / m)
    idx = np.searchsorted(cum, s, side='right') - 1; t = (s - cum[idx]) / np.maximum(seglen[idx], 1e-9); nxt = (idx + 1) % len(Q)
    R = Q[idx] + (Q[nxt] - Q[idx]) * t[:, None]
    Wr = Wq[idx % n]; Zr = Zq[idx % n]
    # 幅のつなぎ目をなめらかに（±20m）
    Wr = sum(np.roll(Wr, k) for k in range(-10, 11)) / 21
    return R, Wr, Zr, L

def normals(P):
    d = np.roll(P, -2, 0) - np.roll(P, 2, 0); d /= np.maximum(np.linalg.norm(d, axis=1), 1e-9)[:, None]
    return np.c_[-d[:, 1], d[:, 0]]

# 頑健な平滑化（Whittaker：2階差分の罰則、閉じた輪。外れ値は重みを下げて繰り返す）
def whittaker(y, lam, iters=6):
    n = len(y)
    D = sparse.lil_matrix((n, n))
    for i in range(n): D[i, (i - 1) % n] = 1; D[i, i] = -2; D[i, (i + 1) % n] = 1
    D = D.tocsr(); DTD = lam * (D.T @ D)
    w = np.ones(n); z = y.copy()
    for _ in range(iters):
        Wm = sparse.diags(w); z = spsolve((Wm + DTD).tocsc(), w * y)
        r = y - z; s = 1.4826 * np.median(np.abs(r)) + 1e-6; u = r / (4.685 * s)
        w = np.where(np.abs(u) < 1, (1 - u ** 2) ** 2, 0.05)
    return z

def course(pts, control, names):
    P, Wd, Zn, L = build(pts)
    N = len(P)
    # 始点をコントロールラインへ
    c = xz(control) if control else None
    if c: k = int(np.argmin(np.hypot(P[:, 0] - c[0], P[:, 1] - c[1]))); P = np.roll(P, -k, 0); Wd = np.roll(Wd, -k); Zn = np.roll(Zn, -k)
    hw = Wd / 2
    nr = normals(P)
    yraw = np.array([np.mean([dem(*ll(P[i, 0] + nr[i, 0] * hw[i] * f, P[i, 1] + nr[i, 1] * hw[i] * f)) for f in (0, -0.6, 0.6)]) for i in range(N)])
    y = whittaker(yraw, 6e4)  # 最大勾配が実際（約18%）に近くなる強さ
    grade = np.abs(np.diff(np.r_[y, y[0]])) / 2
    step = L / N
    # コーナー名：おおよその距離（km）→ その付近の曲率のピーク（直線の名前はそのまま）
    d = np.roll(P, -5, 0) - P; e = P - np.roll(P, 5, 0)
    curv = np.abs(np.arctan2(e[:, 0] * d[:, 1] - e[:, 1] * d[:, 0], (e * d).sum(1))) / 10
    corners, used = [], []
    for nm, s_km, snap in names:
        if isinstance(s_km, tuple):  # 位置（x, z）で指定
            i0 = int(np.argmin(np.hypot(P[:, 0] - s_km[0], P[:, 1] - s_km[1])))
        else:
            i0 = int(round(s_km * 1000 / step)) % N
            if snap:  # 前後 300m の曲率のピーク（ほかの名前に使った所から 120m 以上離す）
                rng_ = [(i0 + k) % N for k in range(-150, 151) if all(min(abs((i0 + k) % N - u), N - abs((i0 + k) % N - u)) * step > 120 for u in used)]
                if rng_: i0 = max(rng_, key=lambda i: curv[i])
        used.append(i0)
        corners.append([nm, round(i0 * step)])
    corners.sort(key=lambda c: c[1])
    road = [[round(float(P[i, 0]), 2), round(float(P[i, 1]), 2), round(float(y[i]), 2), round(float(hw[i]), 2), int(Zn[i])] for i in range(N)]
    print(f'  points {N} length {L:.0f}m  y {y.min():.0f}〜{y.max():.0f}m  max grade {grade.max() * 100:.1f}%  hw {hw.min():.1f}〜{hw.max():.1f}  raw-smooth rms {np.sqrt(np.mean((yraw - y) ** 2)):.1f}m')
    return {'step': round(L / N, 4), 'length': round(float(L), 1), 'road': road, 'corners': corners}, P

# 北コースの主なコーナー（スタート＝T13 からのおおよその距離 km、曲率のピークに合わせるか）
NS_NAMES = [('ハッツェンバッハ', 1.3, True), ('ホッホアイヒェン', 2.1, True), ('クヴィデルバッハー・ヘーエ', 2.6, False), ('フルークプラッツ', 3.3, True), ('シュヴェーデンクロイツ', 4.5, True), ('アーレムベルク', 5.0, True),
            ('フックスレーレ', 5.5, False), ('アデナウアー・フォルスト', 6.0, True), ('メッツゲスフェルト', 6.9, True), ('カレンハルト', 7.6, True), ('ヴェーアザイフェン', 8.2, True),
            ('ブライトシャイト', 8.8, True), ('エクス・ミューレ', 9.2, True), ('ベルクヴェルク', 9.8, True), ('ケッセルヒェン', 10.6, False), ('クロスタータール', 11.5, True),
            ('カルッセル', 12.4, True), ('ホーエ・アハト', 13.1, True), ('ヴィッパーマン', 13.6, True), ('エシュバッハ', 14.0, True), ('ブリュンヒェン', 14.6, True),
            ('プランツガルテン', 15.6, True), ('S字（プランツガルテンの先）', 16.1, True), ('シュヴァルベンシュヴァンツ', 17.0, True), ('ガルゲンコップフ', 17.7, True), ('デッティンガー・ヘーエ', 18.6, False),
            ('アントニウスブーヘ', 19.9, False), ('ティーアガルテン', 20.3, True), ('ホーエンライン', 20.6, True)]

print('nordschleife')
ns, NSP = course(NS, None, NS_NAMES)
# 24h：コントロールラインは GP のピットストレート（ピットレーンの中央の横）
print('24h')
pit_mid = ((6.94498, 50.33490))
off_ns = None
f1mid = F1S[len(F1S) // 2]
h24, H24P = course(H24, pit_mid, [('1コーナー（S字）', 0.35, True), ('ヘアピン', 1.9, True), ('シケイン', (f1mid[0] - 0, f1mid[1]), False), ('最終コーナー', (GP[i_out][0], GP[i_out][1]), False)])
# 24h の北コース部分のコーナー名：北コースの位置から 24h の距離へ
for nm, s_ns in ns['corners']:
    i = int(round(s_ns / ns['step'])) % len(NSP)
    k = int(np.argmin(np.hypot(H24P[:, 0] - NSP[i, 0], H24P[:, 1] - NSP[i, 1])))
    if math.hypot(H24P[k, 0] - NSP[i, 0], H24P[k, 1] - NSP[i, 1]) < 5: h24['corners'].append([nm, round(k * h24['step'])])
h24['corners'].sort(key=lambda c: c[1])
GP_NAMES = [('1コーナー（S字）', 0.35, True), ('アリーナ', 0.9, True), ('ヘアピン', 2.5, True), ('シケイン', (F1S[len(F1S) // 2][0], F1S[len(F1S) // 2][1]), False), ('最終コーナー', (GP[i_out][0], GP[i_out][1]), False)]
print('gp')
gp, GPP = course(GPC, pit_mid, GP_NAMES[:4] + [('最終コーナー', 4.95, True)])
print('24h arena')
h24a, H24AP = course(H24A, pit_mid, GP_NAMES)
for nm, s_ns in ns['corners']:
    i = int(round(s_ns / ns['step'])) % len(NSP)
    k = int(np.argmin(np.hypot(H24AP[:, 0] - NSP[i, 0], H24AP[:, 1] - NSP[i, 1])))
    if math.hypot(H24AP[k, 0] - NSP[i, 0], H24AP[k, 1] - NSP[i, 1]) < 5: h24a['corners'].append([nm, round(k * h24a['step'])])
h24a['corners'].sort(key=lambda c: c[1])
gp['official'], h24a['official'] = 5148, None
gp['pit'], gp['stand'] = [-250, 260], [-200, 200]
h24a['pit'], h24a['stand'] = [-250, 260], [-200, 200]
gp['crossings'] = h24a['crossings'] = []
ns['official'], h24['official'] = 20832, 25378
ns['pit'], ns['stand'] = None, None
h24['pit'], h24['stand'] = [-250, 260], [-200, 200]
ns['crossings'] = h24['crossings'] = []

# ---- 周辺の地形（20m 格子）----
allp = np.r_[NSP, H24P]
x0, z0 = math.floor((allp[:, 0].min() - 600) / 20) * 20, math.floor((allp[:, 1].min() - 600) / 20) * 20
nx, nz = int((allp[:, 0].max() + 600 - x0) / 20) + 1, int((allp[:, 1].max() + 600 - z0) / 20) + 1
TH = np.array([[dem(*ll(x0 + i * 20, z0 + j * 20)) for i in range(nx)] for j in range(nz)])
hmin, hmax = float(TH.min()), float(TH.max()); scale = (hmax - hmin) / 65535
buf = b''.join(struct.pack('<H', int(round((v - hmin) / scale))) for v in TH.ravel())
terrain = {'x0': x0, 'z0': z0, 'cell': 20, 'nx': nx, 'nz': nz, 'hmin': round(hmin, 3), 'scale': scale, 'data': base64.b64encode(buf).decode()}
print(f'terrain {nx}x{nz}  {hmin:.0f}〜{hmax:.0f}m')

src = '地図データ © OpenStreetMap contributors（ODbL）：Nordschleife relation 38566・GP コース周辺の raceway。標高：AWS Terrain Tiles（terrarium）を加工して作成'
out = {'source': src, 'origin': list(ORIGIN), 'terrain': terrain, 'ns': ns, 'h24': h24, 'gp': gp, 'h24a': h24a}
open(out_file, 'w').write(f'// 自動生成（tools/nring_data.py）。{src}\n// road: [x, z, 路面の標高, 半幅, 区間（1＝北コース 0＝GP・連絡路）]\nexport default {json.dumps(out, ensure_ascii=False, separators=(",", ":"))};\n')
print('written', out_file)
