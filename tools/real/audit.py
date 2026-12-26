# 採用の規則とは別の確かめ：でたらめに選んだ 60m 四方の写真に、採った建物の輪を重ねて人の目で数える。使い方: python3 audit.py ama 出力.jpg 種 [枚数]
import sys, random, cv2; from common import *
name, out, seed = sys.argv[1], sys.argv[2], int(sys.argv[3]); N = int(sys.argv[4]) if len(sys.argv) > 4 else 16
C = CITY[name]; ph = Photo(C, name); B = pickle.load(open(f'{REAL}/{name}_bld.pkl', 'rb')); T = STRtree([b['q'] for b in B]); rg = random.Random(seed); t = []; R = 30; px = 480; k = px / 60
while len(t) < N:
    a, b, c, d = rg.choice(C['boxes']); x, z = rg.uniform(a + R, c - R), rg.uniform(b + R, d - R); I = T.query(box(x - R, z - R, x + R, z + R))
    if len(I) < 4: continue
    im = cv2.warpAffine(ph.im, np.float32([[k / 2, 0, -(x - R - ph.x0) * k], [0, k / 2, -(z - R - ph.z0) * k]]), (px, px), flags=cv2.INTER_CUBIC)
    for i in I: cv2.polylines(im, [np.round((np.array(B[i]['q'].exterior.coords) - (x - R, z - R)) * k).astype(np.int32)], True, (255, 0, 255) if '無壁' in B[i]['t'] else (0, 230, 230), 2)
    cv2.putText(im, f'{len(t)} ({x:.0f},{z:.0f}) n={len(I)}', (4, 16), 0, .5, (255, 255, 255), 2); cv2.rectangle(im, (0, 0), (px - 1, px - 1), (255, 255, 255), 1); t.append(im)
W = 4; cv2.imwrite(out, np.vstack([np.hstack(t[i:i + W]) for i in range(0, N, W)]))
