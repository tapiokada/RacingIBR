# 国土地理院の航空写真（z18）と基盤地図情報（z18 geojson）を取る。使い方: python3 fetch.py yoko
import sys, urllib.request, concurrent.futures as cf, time
from common import *
name = sys.argv[1]; C = CITY[name]; K = kx(C); N = 2 ** 18
def tile(x, z):
    lo, la = C['lo0'] + x / K, math.radians(C['la0'] - z / KZ); return (lo + 180) / 360 * N, (1 - math.asinh(math.tan(la)) / math.pi) / 2 * N
def corner(tx, ty): return ((tx / N * 360 - 180 - C['lo0']) * K, (C['la0'] - math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * ty / N))))) * KZ)
T = set()
for a, b, c, d in C['boxes']:
    x0, y0 = tile(a - 20, b - 20); x1, y1 = tile(c + 20, d + 20); T |= {(x, y) for x in range(int(x0), int(x1) + 1) for y in range(int(y0), int(y1) + 1)}
pd_ = f'{REAL}/{name}_ph'; fd = f"{REAL}/{C['fgd']}"; os.makedirs(pd_, exist_ok=True); os.makedirs(fd, exist_ok=True)
def get(a):
    url, out = a
    if os.path.exists(out): return 0
    for k in range(4):
        try: b = urllib.request.urlopen(url, timeout=40).read(); open(out, 'wb').write(b); return 1
        except urllib.error.HTTPError as e:
            if e.code == 404: open(out, 'wb').write(b''); return 404
        except Exception: pass
        time.sleep(1 + k)
    return -1
J = [(f'https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/18/{x}/{y}.jpg', f'{pd_}/{x}_{y}.jpg') for x, y in T] + [(f'https://cyberjapandata.gsi.go.jp/xyz/experimental_fgd/18/{x}/{y}.geojson', f'{fd}/{x}_{y}.json') for x, y in T]
with cf.ThreadPoolExecutor(6) as ex: R = collections.Counter(ex.map(get, J))
print(name, len(T), R)
import cv2
P = C['photo']; W, H = (P[2] - P[0]) * 2, (P[3] - P[1]) * 2; I = np.zeros((H, W, 3), np.uint8)
for x, y in T:
    f = f'{pd_}/{x}_{y}.jpg'
    if os.path.getsize(f) < 100: continue
    t = cv2.imread(f); a = corner(x, y); b = corner(x + 1, y + 1); x0, y0, x1, y1 = [int(round(v * 2)) for v in (a[0] - P[0], a[1] - P[1], b[0] - P[0], b[1] - P[1])]
    t = cv2.resize(t, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA); u0, v0, u1, v1 = max(x0, 0), max(y0, 0), min(x1, W), min(y1, H)
    if u1 > u0 and v1 > v0: I[v0:v1, u0:u1] = t[v0 - y0:v1 - y0, u0 - x0:u1 - x0]
cv2.imwrite(f'{REAL}/{name}_photo.jpg', I, [1, 88]); print(I.shape)
