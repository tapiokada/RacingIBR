# コースの中心線：スクリーンショットのコース線（赤線／青い点線）を経由点の順にたどり、近くの道路中心線（GSI）に寄せてなめらかにする
# usage: trace2.py <img> <reg.json> <waypoints px json> <out.json> <color: red|blue> [dilate px]
import json, glob, math, sys, heapq
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
from scipy import ndimage
img, regf, wpf, out, color = sys.argv[1:6]; dil = int(sys.argv[6]) if len(sys.argv) > 6 else 2
R = json.load(open(regf)); WP = json.load(open(wpf))
D = '/tmp/claude-0/-home-user-RacingIBR/3116fa82-6bad-5b3e-8535-bbf5fb37f5b5/scratchpad/ama'
LAT0, LON0 = 34.7400, 135.4300
KX = math.cos(math.radians(LAT0)) * 111320; KZ = 110574
g2m = lambda lo, la: ((lo - LON0) * KX, -(la - LAT0) * KZ)
kx_i = math.cos(math.radians(R['lat0'])) * 111320
rot = R.get('rot', 0.0)
def px2m(px, py):
  dx, dy = (px - R['cx']) * R['s'], (py - R['cy']) * R['s']
  if rot: dx, dy = dx * math.cos(rot) - dy * math.sin(rot), dx * math.sin(rot) + dy * math.cos(rot)
  return g2m(R['lon0'] + dx / kx_i, R['lat0'] - dy / 110574)
im = np.array(Image.open(img).convert('RGB')).astype(int)
H, W, _ = im.shape
if color == 'red': m = (im[:, :, 0] > 170) & (im[:, :, 1] < 70) & (im[:, :, 2] < 70)
else: m = (im[:, :, 2] > 170) & (im[:, :, 2] - im[:, :, 0] > 110) & (im[:, :, 1] < 150)
if dil: m = ndimage.binary_dilation(m, iterations=dil)
# 画素グラフでの最短経路（マスク外は大きなコスト）
cost = np.where(m, 1.0, 60.0)
def pathpx(a, b):
  (ax, ay), (bx, by) = a, b
  x0, x1 = max(0, min(ax, bx) - 120), min(W - 1, max(ax, bx) + 120); y0, y1 = max(0, min(ay, by) - 120), min(H - 1, max(ay, by) + 120)
  dist = {(ax, ay): 0}; prev = {}; h = [(0, ax, ay)]
  while h:
    c, x, y = heapq.heappop(h)
    if (x, y) == (bx, by): break
    if c > dist[(x, y)]: continue
    for dx, dy in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)):
      nx, ny = x + dx, y + dy
      if nx < x0 or ny < y0 or nx > x1 or ny > y1: continue
      nc = c + cost[ny, nx] * (1.414 if dx and dy else 1)
      if nc < dist.get((nx, ny), 1e18): dist[(nx, ny)] = nc; prev[(nx, ny)] = (x, y); heapq.heappush(h, (nc, nx, ny))
  p = [(bx, by)]
  while p[-1] != (ax, ay): p.append(prev[p[-1]])
  return p[::-1]
# 経由点をコース線の上に寄せる
ys, xs = np.where(m)
mt = cKDTree(np.c_[xs, ys])
wp = [tuple(int(v) for v in np.c_[xs, ys][mt.query(w)[1]]) for w in WP]
px = []
for a, b in zip(wp, wp[1:] + wp[:1]): px += pathpx(a, b)[:-1]
P = np.array([px2m(x, y) for x, y in px])
# 2m 間隔に
def resample(P, step):
  d = np.r_[0, np.cumsum(np.hypot(*np.diff(np.r_[P, P[:1]], axis=0).T))]
  L = d[-1]; n = int(L / step); t = np.linspace(0, L, n, endpoint=False)
  Q = np.r_[P, P[:1]]
  return np.c_[np.interp(t, d, Q[:, 0]), np.interp(t, d, Q[:, 1])]
def smooth(P, r):
  n = len(P); out = np.zeros_like(P)
  for k in range(-r, r + 1): out += np.roll(P, k, axis=0)
  return out / (2 * r + 1)
P = smooth(resample(P, 2.0), 6)
# 道路中心線（GSI）へ寄せる：8m 以内に中心線があればそこへ（重み付きで滑らかに）
rp = []
for f in glob.glob(D + '/rdcl16/*.geojson'):
  for ft in json.load(open(f))['features']:
    if ft['properties'].get('rdCtg') == '高速自動車国道等': continue
    g = ft['geometry']; ls = [g['coordinates']] if g['type'] == 'LineString' else g['coordinates']
    for l in ls:
      Q = [g2m(*c) for c in l]
      for a, b in zip(Q, Q[1:]):
        n = max(1, int(math.hypot(b[0]-a[0], b[1]-a[1]) / 1.0))
        for k in range(n + 1): rp.append((a[0]+(b[0]-a[0])*k/n, a[1]+(b[1]-a[1])*k/n))
rp = np.array(rp); rt = cKDTree(rp)
d, idx = rt.query(P)
snap = np.where((d < 8)[:, None], rp[idx], P)
wgt = np.clip((8 - d) / 4, 0, 1)[:, None]
P2 = P * (1 - wgt) + snap * wgt
P2 = smooth(smooth(P2, 4), 4)
L = float(np.sum(np.hypot(*np.diff(np.r_[P2, P2[:1]], axis=0).T)))
print('points', len(P2), 'length %.0fm' % L, 'snapped %.0f%%' % (100 * np.mean(d < 8)), 'mean offset to road %.1fm' % np.mean(np.minimum(d, 20)))
json.dump({'pts': P2.round(2).tolist(), 'wp': [list(px2m(*w)) for w in wp]}, open(out, 'w'))
