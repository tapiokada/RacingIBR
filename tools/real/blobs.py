# 高さ（DSM）が建物らしいのに建物の輪が無い所を大きい順に並べる（取りこぼしの検査）。使い方: python3 blobs.py ama 出力.jpg
import sys, cv2; from scipy import ndimage as nd; from common import *
name, out = sys.argv[1:3]; C = CITY[name]; ph = Photo(C, name)
if name == 'yoko': from plateau import Height as H; D = H(C)
else: D = Dsm(C, name)
B = pickle.load(open(f'{REAL}/{name}_bld.pkl', 'rb')); m = np.zeros((D.h, D.w), np.uint8)
for b in B: cv2.fillPoly(m, [np.floor(np.array(b['q'].buffer(1.5).exterior.coords) - (D.x0, D.z0)).astype(np.int32)], 1)
g = np.hypot(*np.gradient(D.n)); flat = nd.uniform_filter((g < .5).astype(float), 5) > .6; v = nd.binary_opening((D.n > 2.5) & (m == 0) & flat, iterations=2); L, n = nd.label(v); o = []
small = cv2.resize(ph.im, (D.w, D.h), interpolation=cv2.INTER_AREA).astype(float); exg = 2 * small[..., 1] - small[..., 0] - small[..., 2]
for i, s in enumerate(nd.find_objects(L), 1):
    k = L[s] == i; a = k.sum()
    if a < 50 or not inbox(C, (s[1].start + s[1].stop) / 2 + D.x0, (s[0].start + s[0].stop) / 2 + D.z0) or exg[s][k].mean() > 14: continue
    c, _ = cv2.findContours(np.pad(k.astype(np.uint8), 1), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE); c = max(c, key=cv2.contourArea)[:, 0] + (D.x0 + s[1].start - .5, D.z0 + s[0].start - .5)
    if len(c) > 3: o.append((int(a), float(np.median(D.n[s][k])), Polygon(c).buffer(0)))
o = [x for x in o if x[2].area > 20]; o.sort(key=lambda a: -a[0]); print(len(o), [(a, round(h, 1), round(q.centroid.x), round(q.centroid.y)) for a, h, q in o[:80]])
ph.sheet([(f'{i}:{h:.0f}', q) for i, (a, h, q) in enumerate(o[:80])], out)
pickle.dump(o, open(f'{REAL}/{name}_blobs.pkl', 'wb'))
