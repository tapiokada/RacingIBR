# npm test 用の小さな照合表：実在の建物の点と、実在の建物がある所の 4m 升 → tools/real/ref_<町>.json。使い方: python3 ref.py ama
import sys, cv2; from common import *
name = sys.argv[1]; C = CITY[name]; W = pickle.load(open(f'{REAL}/{name}_cand.pkl', 'rb')); B = pickle.load(open(f'{REAL}/{name}_bld.pkl', 'rb')); TB = STRtree([b['q'] for b in B])
real = [b['q'] for b in W['fg'] if b['q'].area >= 15 and b['h'] > 1.9 and b['p'] >= .5 and b['c'] > .6]
x0, z0, x1, z1 = min(b[0] for b in C['boxes']), min(b[1] for b in C['boxes']), max(b[2] for b in C['boxes']), max(b[3] for b in C['boxes'])
# 古い輪（建て替え済み）は、いま建っている建物に置き換わっているので、いちばん重なる今の建物の中の点にする
pts = []
for q in real:
    p = q.representative_point(); pts += [round((p.x - x0) * 10), round((p.y - z0) * 10)]
nf = f'{REAL}/{name}_none.json'; none = json.load(open(nf)) if os.path.exists(nf) else []  # 地図の輪はあるが、写真で空き地・駐車中の車と確かめた点（建物があってはいけない）
g = 4; w, h = int((x1 - x0) / g) + 2, int((z1 - z0) / g) + 2; m = np.zeros((h * 4, w * 4), np.uint8)
drawn = [b['q'] for b in W['fg']] + [o['q'] for o in W['ov']] + [b['q'] for b in B if b.get('src') == '目']
for q in drawn: cv2.fillPoly(m, [np.round((np.array(q.exterior.coords) - (x0, z0)) - .5).astype(np.int32)], 1)
G = m.reshape(h, 4, w, 4).sum((1, 3)) >= 3; json.dump(dict(**(dict(none=none) if none else {}), x0=x0, z0=z0, cell=g, w=w, h=h, points=base64.b64encode(np.array(pts, '<u2').tobytes()).decode(), mask=base64.b64encode(np.packbits(G.ravel(), bitorder='little').tobytes()).decode()), open(f'{ROOT}/tools/real/ref_{name}.json', 'w'))
print('照合表', len(real), os.path.getsize(f'{ROOT}/tools/real/ref_{name}.json') // 1024, 'KB')
