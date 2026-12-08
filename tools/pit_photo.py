# ホームストレート付近の航空写真（国土地理院 シームレス空中写真 z18）を、コースの中心線に沿ってまっすぐに並べ直した画像を作る
# usage: node tools/pit_track.mjs <circuit> > track.json; python3 tools/pit_photo.py track.json out.png [s0 s1 latmax]
# 横軸＝コース上の距離 s（1px=0.5m）、縦軸＝中心線からの横位置（上が右＝正）。ピットロードの横位置・分岐と合流の s を読む
import json, sys, math, os, io, urllib.request
from PIL import Image, ImageDraw
T = json.load(open(sys.argv[1])); out = sys.argv[2]
s0 = float(sys.argv[3]) if len(sys.argv) > 3 else T['s0']; s1 = float(sys.argv[4]) if len(sys.argv) > 4 else T['s1']; LM = float(sys.argv[5]) if len(sys.argv) > 5 else 70
lat0, lon0 = T['origin']; KX = math.cos(math.radians(lat0)) * 111320; KZ = 110574
Z = 18; N = 2 ** Z
cache = {}
def tile(x, y):
    k = (x, y)
    if k not in cache:
        fn = f"tools/pit/photo/{x}_{y}.jpg"
        if not os.path.exists(fn):
            os.makedirs('tools/pit/photo', exist_ok=True)
            d = urllib.request.urlopen(f"https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{Z}/{x}/{y}.jpg").read()
            open(fn, 'wb').write(d)
        cache[k] = Image.open(fn).convert('RGB').load()
    return cache[k]
def px(xm, zm):
    lon = lon0 + xm / KX; lat = lat0 - zm / KZ
    fx = (lon + 180) / 360 * N; r = math.radians(lat); fy = (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * N
    tx, ty = int(fx), int(fy)
    return tile(tx, ty)[min(255, int((fx - tx) * 256)), min(255, int((fy - ty) * 256))]
P = T['pts']  # [s, x, z, tx, tz, hw]
RES = 0.5
W = int((s1 - s0) / RES); H = int(2 * LM / RES)
img = Image.new('RGB', (W, H)); pix = img.load()
k = 0
for u in range(W):
    s = s0 + u * RES
    while k < len(P) - 2 and P[k + 1][0] < s: k += 1
    a, b = P[k], P[k + 1]; t = (s - a[0]) / max(1e-6, b[0] - a[0])
    x = a[1] + (b[1] - a[1]) * t; z = a[2] + (b[2] - a[2]) * t; tx = a[3]; tz = a[4]
    rx, rz = -tz, tx  # 右
    for v in range(H):
        lat = LM - v * RES
        try: pix[u, v] = px(x + rx * lat, z + rz * lat)
        except Exception: pass
d = ImageDraw.Draw(img)
for s in range(int(math.ceil(s0 / 50) * 50), int(s1), 50):
    u = (s - s0) / RES; d.line([(u, 0), (u, 12)], fill=(255, 255, 0)); d.text((u + 2, 0), str(s), fill=(255, 255, 0))
for l in range(-int(LM) // 10 * 10, int(LM), 10):
    v = (LM - l) / RES; d.line([(0, v), (8, v)], fill=(0, 255, 255)); d.text((10, v - 6), str(l), fill=(0, 255, 255))
img.save(out)
print('saved', out, W, H)
