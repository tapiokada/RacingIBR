# 真上からの比べ図（左＝写真、右＝データ）。使い方: python3 compare.py ama 出力.jpg x,z,半径 ...
import sys, cv2; from common import *
name = sys.argv[1]; C = CITY[name]; ph = Photo(C, name); B = pickle.load(open(f'{REAL}/{name}_bld.pkl', 'rb')); tb = STRtree([b['q'] for b in B]); px = 800; T = []
J = lambda k: json.load(open(f'{REAL}/{name}_{k}.json')); g = J('ground'); G = np.load(f'{REAL}/{name}_ground.npy'); TR = np.load(f'{REAL}/{name}_trees.npy') / 10.; A = J('areas'); P = J('poi'); N = J('points')
COL = np.array([(92, 90, 88), (120, 170, 205), (88, 150, 110), (60, 110, 70), (165, 175, 180), (190, 140, 70), (0, 0, 0), (70, 120, 140), (110, 150, 90)], np.uint8); OUT = dict(parking=(255, 255, 0), park=(0, 255, 0), playground=(0, 255, 0), school=(0, 200, 255), pitch=(255, 0, 255), farm=(0, 120, 255), cemetery=(255, 255, 255), water=(255, 80, 0), rooftop_parking=(255, 255, 120))
for s in sys.argv[3:]:
    x, z, R = map(float, s.split(',')); k = px / 2 / R; M = lambda s_, ox, oz: np.float32([[k * s_, 0, px / 2 - (x - ox) * k], [0, k * s_, px / 2 - (z - oz) * k]]); a = cv2.warpAffine(ph.im, M(.5, ph.x0, ph.z0), (px, px)); t = cv2.warpAffine(COL[G], M(g['cell'], g['x0'], g['z0']), (px, px), flags=0); S = lambda p: np.round((np.array(p) - (x, z)) * k + px / 2).astype(np.int32); bx = box(x - R, z - R, x + R, z + R)
    for r in A: cv2.polylines(t, [S(np.array(r['p']).reshape(-1, 2))], True, OUT.get(r['k'], (200, 200, 200)), 1)
    for j in tb.query(bx): b = B[j]; q = S(b['q'].exterior.coords); cv2.fillPoly(t, [q], b['rgb'][::-1]); cv2.polylines(t, [q], True, (0, 0, 200) if b['type'] < 2 else (200, 0, 200), 1)
    for w in TR:
        if abs(w[0] - x) < R and abs(w[1] - z) < R: cv2.circle(t, tuple(int(v) for v in S(w[:2])), max(1, int(w[2] * k)), [(70, 200, 70), (200, 150, 255), (30, 120, 30), (60, 110, 160)][int(w[4] * 10)], 1)
    for p in P:
        if abs(p['x'] - x) < R and abs(p['z'] - z) < R: c = S((p['x'], p['z'])); cv2.circle(t, tuple(int(v) for v in c), 3, (0, 220, 255), -1); cv2.putText(t, p['c'], (int(c[0]) + 4, int(c[1]) + 3), 0, .33, (0, 255, 255), 1)
    for n, c in (('signal', (0, 0, 255)), ('crossing', (255, 255, 255)), ('bus_stop', (255, 120, 0)), ('vending', (180, 0, 255)), ('post_box', (60, 60, 255))):
        for p in N.get(n, []):
            if abs(p[0] - x) < R and abs(p[1] - z) < R: c = S(p[:2]); cv2.rectangle(t, tuple(int(v - 3) for v in c), tuple(int(v + 3) for v in c), (0, 0, 0), -1); cv2.circle(t, tuple(int(v) for v in c), 2, dict(signal=(0, 0, 255), crossing=(255, 255, 255), bus_stop=(255, 160, 0), vending=(255, 0, 200), post_box=(80, 80, 255))[n], -1)
    T.append(np.hstack([a, t]))
cv2.imwrite(sys.argv[2], np.vstack(T), [1, 85])
