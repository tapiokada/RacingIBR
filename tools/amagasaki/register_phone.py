# スマホのスクリーンショット（URL座標なし）：青いルート線を道路中心線に合わせる（中心位置・縮尺の広域探索）
import json, glob, math, sys
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
img, X0, Z0, rng, s_lo, s_hi, y_lo, y_hi, out = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6]), int(sys.argv[7]), int(sys.argv[8]), sys.argv[9]
D = '/tmp/claude-0/-home-user-RacingIBR/3116fa82-6bad-5b3e-8535-bbf5fb37f5b5/scratchpad/ama'
LAT0, LON0 = 34.7400, 135.4300
KX = math.cos(math.radians(LAT0)) * 111320; KZ = 110574
pts = []
for f in glob.glob(D + '/rdcl16/*.geojson'):
  for ft in json.load(open(f))['features']:
    g = ft['geometry']; ls = [g['coordinates']] if g['type'] == 'LineString' else g['coordinates']
    for l in ls:
      Q = [((c[0]-LON0)*KX, -(c[1]-LAT0)*KZ) for c in l]
      for a, b in zip(Q, Q[1:]):
        n = max(1, int(math.hypot(b[0]-a[0], b[1]-a[1]) / 1.5))
        for k in range(n + 1): pts.append((a[0]+(b[0]-a[0])*k/n, a[1]+(b[1]-a[1])*k/n))
tree = cKDTree(np.array(pts))
im = np.array(Image.open(img).convert('RGB')).astype(int); H, W, _ = im.shape
m = (im[:, :, 2] > 170) & (im[:, :, 2] - im[:, :, 0] > 110) & (im[:, :, 1] < 150)
m[:y_lo] = False; m[y_hi:] = False
ys, xs = np.where(m); print('blue px', len(xs))
sel = np.random.RandomState(1).choice(len(xs), min(1500, len(xs)), replace=False); xs, ys = xs[sel] - W / 2, ys[sel] - H / 2
def c(s, x0, z0):
  d, _ = tree.query(np.c_[x0 + xs * s, z0 + ys * s]); return np.mean(np.minimum(d, 10))
best = (1e9,)
for s in np.geomspace(s_lo, s_hi, 18):
  for x0 in np.arange(X0 - rng, X0 + rng + 1, 20):
    for z0 in np.arange(Z0 - rng, Z0 + rng + 1, 20):
      v = c(s, x0, z0)
      if v < best[0]: best = (v, s, x0, z0)
print('coarse', best)
for step, sf in ((5, 1.03), (1.5, 1.01), (0.5, 1.003)):
  v0, s0, a0, b0 = best
  for s in np.linspace(s0 / sf, s0 * sf, 9):
    for x0 in np.arange(a0 - 4 * step, a0 + 4 * step + 0.01, step):
      for z0 in np.arange(b0 - 4 * step, b0 + 4 * step + 0.01, step):
        v = c(s, x0, z0)
        if v < best[0]: best = (v, s, x0, z0)
print('best mean %.2fm s=%.4f x0=%.1f z0=%.1f' % best)
v, s, x0, z0 = best
lon = LON0 + x0 / KX; lat = LAT0 - z0 / KZ
json.dump({'s': s, 'cx': W / 2, 'cy': H / 2, 'lat0': lat, 'lon0': lon}, open(out, 'w'))
