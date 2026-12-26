# 写真だけで木を見分ける（南横浜には表面の高さが無い。写真は夏の緑）：緑で、芝より暗いか葉の凹凸があり、建物・水・運動場でない所を樹冠とし、明るい頭ごとに 1 本へ分ける
# 尼崎の木を手本に学ばせる方法は、季節が違って当たりが 2〜4 割だったのでやめた。木の高さは、尼崎の実測の「樹冠の半径と高さ」の関係からの推定。確かめ：python3 ytrees.py 出力.jpg 種
import sys, cv2; from common import *; from scipy import ndimage as nd
def feats(im2):  # 2px/m の写真 → 1m ごとの L a b と、2m・6m のまわりの明るさの散らばり、6m の平均
    lab = cv2.cvtColor(im2, cv2.COLOR_BGR2LAB).astype(np.float32); h, w = lab.shape[0] // 2, lab.shape[1] // 2; sm = lambda X: cv2.resize(X[:h * 2, :w * 2], (w, h), interpolation=cv2.INTER_AREA); L, a, b = lab[..., 0], lab[..., 1], lab[..., 2]; bl = lambda X, k: cv2.blur(X, (k, k)); O = [sm(X) for X in (L, a, b)]
    for k in (5, 13): m = bl(L, k); O.append(sm(np.sqrt(np.maximum(0, bl(L * L, k) - m * m))))
    return np.stack(O + [sm(bl(L, 9)), sm(bl(a, 5)), sm(bl(b, 5))], -1)
def canopy(F):  # はっきり緑で葉の凹凸がある所（芝は s13 が 1〜4、葉は 7 以上）と、それにつながる、少し緑の弱い影の側。建物の影・線路は緑が弱いので入らない
    L, a, b, s5, s13, Lm, am, bm = np.moveaxis(F, -1, 0); tx = cv2.blur((s5 > 3.6).astype(np.float32), (5, 5)); core = (am < 122.2) & (bm > 127.5) & (s13 > 6) & (tx > .45) & (L < 158); Lw = cv2.blur(L, (21, 21)); dark = (am < 123.8) & (bm > 127) & (L < Lw - 14) & (L > 42) & (s13 > 6); core = nd.binary_opening(core & (am > 109) | dark, iterations=1); weak = core | (am < 124.2) & (bm > 126.8) & (L < 95) & (s13 > 4.5)
    n = cv2.dilate(core.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0; return core | weak & n
def heights():
    T = np.load(REAL + '/ama_trees.npy').astype(float)
    if np.abs(T[:, 0]).max() > 2000: T[:, :4] /= 10
    return {k: float(np.median(v)) for k in range(1, 9) for v in [T[(T[:, 2] >= k - .5) & (T[:, 2] < k + .5), 3]] if len(v) > 20}
def trees_from_photo(C, ph, B, J, G, g):
    hr = heights(); print('樹冠の半径 → 高さ（尼崎の中央値）', hr); F = feats(ph.im); h, w = F.shape[:2]; P = canopy(F).astype(np.float32); mk = np.zeros((h, w), np.uint8); d = lambda q, v: [cv2.fillPoly(mk, [np.round(np.array(s.exterior.coords) - (ph.x0, ph.z0)).astype(np.int32)], v) for s in polys(q)]
    for b in B: d(b['q'].buffer(.3), 1)
    sea = pickle.load(open(REAL + '/yoko_sea.pkl', 'rb'))[0]; wt = np.zeros((h, w), np.uint8)
    for s in polys(sea):
        cv2.fillPoly(wt, [np.round(np.array(s.exterior.coords) - (ph.x0, ph.z0)).astype(np.int32)], 1)
        for r in s.interiors: cv2.fillPoly(wt, [np.round(np.array(r.coords) - (ph.x0, ph.z0)).astype(np.int32)], 0)
    v = (cv2.GaussianBlur(P, (0, 0), 1.) > .55) & (mk == 0) & (wt == 0) & (ph.im[::2, ::2].max(2)[:h, :w] > 4); v = nd.binary_opening(v, iterations=1); lb, n = nd.label(v); sz = np.bincount(lb.ravel()); v &= sz[lb] >= 5
    D = cv2.distanceTransform(v.astype(np.uint8), cv2.DIST_L2, 5); wide = cv2.blur(v.astype(np.float32), (25, 25)) > .75; L = F[..., 0]; S = cv2.GaussianBlur(L, (0, 0), 1.6); S = (S - cv2.blur(S, (15, 15))) / 16 + np.minimum(cv2.GaussianBlur(D, (0, 0), 1.2), 6) * .6; S[~v] = -9; S = cv2.GaussianBlur(S, (0, 0), .7)
    small = (S == nd.maximum_filter(S, size=7)) & v & ~wide; big = (S == nd.maximum_filter(S, size=9)) & v & wide; k = small | big; lab, n = nd.label(k)
    from scipy.ndimage import watershed_ift
    mk2 = lab.astype(np.int32); mk2[~v] = -1; inv = np.clip((3.5 - S) * 6000, 0, 60000).astype(np.uint16); ws = watershed_ift(inv, mk2); idx = np.arange(1, n + 1); one = np.ones_like(S); ar = nd.sum(one, ws, idx); com = nd.center_of_mass(one, ws, idx); a_ = nd.mean(F[..., 1], ws, idx); b_ = nd.mean(F[..., 2], ws, idx); l_ = nd.mean(L, ws, idx); fr = nd.mean(wide.astype(float), ws, idx); out = []
    big_ = np.flatnonzero(ar > 150); sl = nd.find_objects(np.maximum(ws, 0)); add = []; rs = np.random.RandomState(0)
    for j in big_:  # 頭が見分けられない大きな林のかたまりは、樹冠 1 本ぶん（約95㎡）ずつに分ける
        q = np.argwhere(ws[sl[j]] == j + 1).astype(np.float32); c = int(round(ar[j] / 95)); cv2.setRNGSeed(1); _, lb_, ce = cv2.kmeans(q, c, None, (3, 12, .3), 1, cv2.KMEANS_PP_CENTERS); m_ = np.bincount(lb_.ravel(), minlength=c)
        for i in range(c): add.append((ce[i][0] + sl[j][0].start, ce[i][1] + sl[j][1].start, m_[i], j))
    k0 = [j for j in range(n) if ar[j] <= 150]; I_ = np.array(k0 + [e[3] for e in add]); com = [com[j] for j in k0] + [e[:2] for e in add]; ar = np.r_[ar[k0], [e[2] for e in add]]; a_, b_, l_, fr = (np.asarray(v)[I_] for v in (a_, b_, l_, fr)); n = len(com)
    for j in range(n):
        x, z = com[j][1] + ph.x0 + .5, com[j][0] + ph.z0 + .5; r = min(8, math.sqrt(ar[j] / math.pi))
        if ar[j] < 6 or a_[j] < 112 or not inbox(C, x, z): continue
        t = hr.get(int(min(max(hr), max(1, round(r)))), 6); hh = min(24, t + (3.5 if fr[j] > .5 else 0)); out.append((x, z, r, hh, 1 if a_[j] > 131 and b_[j] < 131 else 3 if a_[j] > 129 and b_[j] > 131 else 2 if l_[j] < 62 else 0))
    print('木（写真）', len(out), '樹冠の面積㎡', int(v.sum())); return out
if __name__ == '__main__':
    C = CITY['yoko']; ph = Photo(C, 'yoko'); B = pickle.load(open(REAL + '/yoko_bld.pkl', 'rb')); T = trees_from_photo(C, ph, B, None, None, None); pickle.dump(T, open(REAL + '/yoko_treelist.pkl', 'wb')); rs = np.random.RandomState(int(sys.argv[2])); A = np.array(T); t = []
    P = [(-9590, 24930), (-9450, 25790), (-10250, 24750)] + [tuple(A[i, :2]) for i in rs.choice(len(A), 5)] + [(x, z) for x, z in zip(rs.uniform(-10250, -6300, 60), rs.uniform(24350, 28350, 60)) if B[0]][:4]
    for x, z in P:
        s = 5.; im = cv2.warpAffine(ph.im, np.float32([[s / 2, 0, 250 - (x - ph.x0) * s], [0, s / 2, 250 - (z - ph.z0) * s]]), (500, 500), flags=1); i2 = im.copy()
        for u, v, r, hh, k in A[(np.abs(A[:, 0] - x) < 55) & (np.abs(A[:, 1] - z) < 55)]: cv2.circle(i2, (int((u - x) * s + 250), int((v - z) * s + 250)), int(r * s), [(0, 255, 255), (255, 0, 255), (0, 128, 255), (255, 255, 0)][int(k)], 1)
        cv2.putText(i2, f'{x:.0f},{z:.0f}', (3, 14), 0, .5, (255, 255, 255), 1); t.append(np.vstack([im, i2]))
    cv2.imwrite(sys.argv[1], np.vstack([np.hstack(t[i:i + 6]) for i in (0, 6)]))
