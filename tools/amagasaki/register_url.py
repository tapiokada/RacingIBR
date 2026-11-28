# スクリーンショットの赤いコース線を GSI の道路中心線に合わせる（中心位置と縮尺の探索）
import json, glob, math, sys
import numpy as np
from PIL import Image
img, lat0, lon0, s0, out = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), sys.argv[5]
D = '/tmp/claude-0/-home-user-RacingIBR/3116fa82-6bad-5b3e-8535-bbf5fb37f5b5/scratchpad/ama'
KX = math.cos(math.radians(lat0)) * 111320; KZ = 110574
pts = []
for f in glob.glob(D + '/rdcl16/*.geojson'):
  for ft in json.load(open(f))['features']:
    if ft['properties'].get('rnkWidth') in ('3m未満',): continue
    g = ft['geometry']; ls = [g['coordinates']] if g['type'] == 'LineString' else g['coordinates']
    for l in ls:
      for a, b in zip(l, l[1:]):
        ax, az = (a[0]-lon0)*KX, -(a[1]-lat0)*KZ; bx, bz = (b[0]-lon0)*KX, -(b[1]-lat0)*KZ
        n = max(1, int(math.hypot(bx-ax, bz-az)/1.5))
        for k in range(n+1): pts.append((ax+(bx-ax)*k/n, az+(bz-az)*k/n))
pts = np.array(pts)
from scipy.spatial import cKDTree
tree = cKDTree(pts)
im = np.array(Image.open(img).convert('RGB')).astype(int)
H, W, _ = im.shape
ys, xs = np.where((im[:,:,0] > 170) & (im[:,:,1] < 70) & (im[:,:,2] < 70) & (np.arange(W)[None,:] > 110) & (np.arange(H)[:,None] > 215))
print('red px', len(xs))
sel = np.random.RandomState(0).choice(len(xs), min(4000, len(xs)), replace=False); xs, ys = xs[sel], ys[sel]
best = None
for s in np.arange(s0*0.94, s0*1.06, s0*0.005):
  for cx in range(900, 1151, 5):
    for cy in range(550, 751, 5):
      X = (xs - cx) * s; Z = (ys - cy) * s
      d, _ = tree.query(np.c_[X, Z])
      c = np.mean(np.minimum(d, 8))
      if best is None or c < best[0]: best = (c, s, cx, cy)
c, s, cx, cy = best
# 細かく
for s2 in np.arange(s*0.99, s*1.01, s*0.001):
  for cx2 in np.arange(cx-5, cx+5.1, 1):
    for cy2 in np.arange(cy-5, cy+5.1, 1):
      d, _ = tree.query(np.c_[(xs-cx2)*s2, (ys-cy2)*s2]); c2 = np.mean(np.minimum(d, 8))
      if c2 < best[0]: best = (c2, s2, cx2, cy2)
print('best mean dist %.2fm  s=%.4f cx=%.1f cy=%.1f' % best)
json.dump({'s': best[1], 'cx': best[2], 'cy': best[3], 'lat0': lat0, 'lon0': lon0}, open(out, 'w'))
