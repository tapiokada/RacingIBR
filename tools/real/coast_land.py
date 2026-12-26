# 南横浜の陸の輪（src/data/yokohama_real.js の land。tools/real/quay.py）から、水面の 2m 格子と岸の線を作る → src/data/yokohama_coast.js
#   使い方：python3 -I tools/real/coast_land.py（形式は coast.py と同じ。land が変わったら作り直す）
import base64, json, os
import numpy as np
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
t = open(f'{ROOT}/src/data/yokohama_real.js').read(); land = json.loads(t[t.index('export default') + 14:].strip().rstrip(';'))['land']
f = f'{ROOT}/src/data/yokohama_coast.js'; t = open(f).read(); O = json.loads(t[t.index('export default') + 14:].strip().rstrip(';'))
x0, z0, w, h, c = O['x0'], O['z0'], O['w'], O['h'], O['cell']; u = np.frombuffer(base64.b64decode(O['run']), '<u2'); old = np.repeat(np.arange(len(u)) % 2, u).reshape(h, w).astype(bool) ^ bool(O['start'])
BOX = [(-10250, 24350, -6300, 28350), (-11600, 23200, -10250, 25300), (-10250, 23200, -8800, 24350)]  # 実測した範囲。外は前のまま
K = 4; im = Image.new('1', (w * K, h * K), 0); d = ImageDraw.Draw(im); P = lambda r: [((x - x0) / c * K, (z - z0) / c * K) for x, z in r]
for q in land:
    d.polygon(P(q['p']), fill=1)
    for r in q.get('holes', []): d.polygon(P(r), fill=0)
a = np.asarray(im).reshape(h, K, w, K).mean((1, 3)) < .5; new = old.copy()
for b in BOX:
    s = np.s_[int((b[1] - z0) / c):min(h, int((b[3] - z0) / c)), int((b[0] - x0) / c):min(w, int((b[2] - x0) / c))]; new[s] = a[s]
g = new.ravel(); e = np.flatnonzero(np.diff(g)) + 1; runs = np.diff(np.r_[0, e, g.size]); start = int(g[0]); o = []
for n in runs:
    n = int(n)
    while n > 65535: o += [65535, 0]; n -= 65535
    o.append(n)
# 岸の線：輪の辺のうち、箱の縁（切り口）でない所
def edge(p, q):
    m = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
    return any((abs(p[0] - v) < .3 and abs(q[0] - v) < .3 and b[1] - 1 < m[1] < b[3] + 1) for b in BOX for v in (b[0], b[2])) or any((abs(p[1] - v) < .3 and abs(q[1] - v) < .3 and b[0] - 1 < m[0] < b[2] + 1) for b in BOX for v in (b[1], b[3]))
ox, oz = O['origin']; S = []; total = 0
for q in land:
    for r in [q['p'], *q.get('holes', [])]:
        line = []
        def flush():
            if len(line) > 1: S.append(len(line)); [S.extend((round((x - ox) * 10), round((z - oz) * 10))) for x, z in line]
            line.clear()
        for i in range(len(r)):
            p, n = r[i], r[(i + 1) % len(r)]
            if edge(p, n): flush(); continue
            if not line: line.append(p)
            line.append(n); total += np.hypot(n[0] - p[0], n[1] - p[1])
            if len(line) > 400: flush()
        flush()
# 前の線のうち、実測した範囲の外にある物は残す
u = np.frombuffer(base64.b64decode(O['shore']), '<i2'); i = 0; kept = 0; inb = lambda x, z: any(b[0] - 1 < x < b[2] + 1 and b[1] - 1 < z < b[3] + 1 for b in BOX)
while i < len(u):
    m = u[i]; p = u[i + 1:i + 1 + 2 * m].reshape(-1, 2); i += 1 + 2 * m; seg = []
    for x, z in p.tolist() + [[None, None]]:
        if x is not None and not inb(ox + x / 10, oz + z / 10): seg.append((x, z)); continue
        if len(seg) > 1: S.append(len(seg)); [S.extend(v) for v in seg]; kept += 1
        seg = []
assert max(map(abs, S)) < 32768
O.update(start=start, run=base64.b64encode(np.array(o, '<u2').tobytes()).decode(), shore=base64.b64encode(np.array(S, '<i2').tobytes()).decode())
open(f, 'w').write('// 自動生成（tools/real/coast_land.py）。水面の格子（陸・水…の長さ u16）と岸の線（点の数, x, z [dm]…）。国土地理院「基盤地図情報」を加工\nexport default ' + json.dumps(O) + ';\n')
print('水のます', int(old.sum()), '→', int(new.sum()), '変わった', int((old ^ new).sum()), '岸の線 m', round(total), '範囲の外で残した線', kept)
