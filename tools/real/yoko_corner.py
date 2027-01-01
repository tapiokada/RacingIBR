# 南横浜の交差点の隅切り：丸を並べた膨らみの代わりに、道の縁どうしを 1 つの弧でつなぐ。弧の半径は、道路縁（基盤地図情報）・建物・分離帯に当たらないいちばん大きい物を、角ごとに選ぶ
# usage: python3 yoko_corner.py <街のデータ.js（書き換える）> <edges.json>
#   データの形は変えない（隅切り pads は円の列）。弧の内側に接する円を並べて、縁のでこぼこを 8cm（バトルコースから離れた街路は 13cm）以内にする
import sys, json, math, base64, struct, collections
from shapely.geometry import Point, Polygon, LineString, MultiPoint
from shapely.ops import unary_union
from shapely.strtree import STRtree
from shapely.prepared import prep
F, EF = sys.argv[1:3]; t = open(F, encoding='utf8').read(); k0 = t.index('export default') + 15; N = json.loads(t[k0:].rstrip().rstrip(';')); H = math.hypot; Q = 24
A = struct.unpack('<%di' % (len(base64.b64decode(N['buildings']['data'])) // 4), base64.b64decode(N['buildings']['data'])); i = 0; BL = []
while i < len(A): n = A[i + 3]; BL.append(Polygon([(A[i + 4 + 2 * j] / 10, A[i + 5 + 2 * j] / 10) for j in range(n)]) if n > 2 else Point(0, 0)); i += 4 + 2 * n
BL = [b if b.is_valid else b.buffer(0) for b in BL]; TB = STRtree(BL)
ED = [LineString([e[:2], e[2:4]]) for e in json.load(open(EF)) if e[4] <= 2 and H(e[0] - e[2], e[1] - e[3]) > .05]; TE = STRtree(ED)
IS = [Polygon(q) for q in json.load(open(__file__.rsplit('/', 1)[0] + '/yoko_net.json')).get('islands', [])]  # 交差点の中の実物の島（道路縁の実測と航空写真で確かめた形）：埋めない
MD = [LineString([q[:2] for q in M]) for M in N['medians'] if len(M) > 1]; TM = STRtree(MD)
SG, up = [], []
for R in N['roads']:
    for a, b in zip(R['p'], R['p'][1:]):
        (up if a[6] > .05 or b[6] > .05 else SG).append((a[0], a[1], a[2] + .6, b[0], b[1], b[2] + .6))
SL = [LineString([(s[0], s[1]), (s[3], s[4])]) if H(s[0] - s[3], s[1] - s[4]) > .01 else Point(s[0], s[1]) for s in SG]; TS = STRtree(SL); UL = [LineString([(s[0], s[1]), (s[3], s[4] + .001)]).buffer(max(s[2], s[5])) for s in up]; TU = STRtree(UL) if UL else None
cap = lambda s: unary_union([Point(s[0], s[1]).buffer(s[2], quad_segs=Q), Point(s[3], s[4]).buffer(s[5], quad_segs=Q)]).convex_hull
CP = [LineString([q[:2] for q in c + c[:1]]) for c in N['courses'].values()]  # バトルコース：近くの隅切りは細かく（でこぼこ 8cm 以内）、ほかの街路は 13cm 以内
for j in N['junctions']:  # 桟橋の遊歩道（汽車道）どうしの継ぎ目：円は床の幅まで（床の外は海で、描いた路面が無い）
    E = [(R.get('pm'), q[2]) for R in N['roads'] for q in (R['p'][0], R['p'][-1]) if H(q[0] - j[0], q[1] - j[1]) < 1.5]
    near = any(LineString([q[:2] for q in R['p']]).distance(Point(j[0], j[1])) < j[2] + max(q[2] for q in R['p']) for R in N['roads'] if not R.get('pm') and len(R['p']) > 1)  # 街路につながる端の円はそのまま
    if E and not near and all(e[0] for e in E): j[2] = min(j[2], round(max(e[1] for e in E) + .6, 2))
J = [j for j in N['junctions']]; EL = [p for p in N['pads']]; C = {}
# 近い交差点をまとめる
P = [(j[0], j[1]) for j in J] + [(p[0], p[1]) for p in EL]; par = list(range(len(P))); tr = STRtree([Point(p) for p in P])
def fd(a):
    while par[a] != a: par[a] = par[par[a]]; a = par[a]
    return a
for a, p in enumerate(P):
    for b in tr.query(Point(p).buffer(9)):
        if a < b: par[fd(int(b))] = fd(a)
for a in range(len(P)): C.setdefault(fd(a), []).append(a)
out, seen, cnt, area, left = [], [], collections.Counter(), 0, 0
for ids in C.values():
    pt = MultiPoint([P[a] for a in ids]); win = pt.buffer(26); loc = [int(k) for k in TS.query(win) if SL[int(k)].distance(pt) < 40]
    U = unary_union([cap(SG[k]) for k in loc] + [Point(J[a][0], J[a][1]).buffer(J[a][2], quad_segs=Q) for a in ids if a < len(J)] + [Point(EL[a - len(J)][:2]).buffer(EL[a - len(J)][2], quad_segs=Q) for a in ids if a >= len(J)])
    edge = [ED[int(k)] for k in TE.query(win)]; blk = [BL[int(k)] for k in TB.query(win)]; md = [MD[int(k)] for k in TM.query(win)]; ov = unary_union([UL[int(k)] for k in TU.query(win)]) if TU is not None else None; V = U; got = []
    for r in (10, 8, 6.5, 5, 3.8, 2.8, 2, 1.3):
        D = V.buffer(r, quad_segs=Q).buffer(-r, quad_segs=Q).difference(V.buffer(.004))
        for c in getattr(D, 'geoms', [D]):
            if c.is_empty or c.area < .25 or c.area > 160 or pt.distance(c) > 24 or c.distance(win.boundary) < .5: continue
            z = c.buffer(-.4)
            if not z.is_empty and sum(e.intersection(z).length for e in edge if e.intersects(z)) > .8: continue
            if any(q.intersection(c).area > .3 for q in IS): continue
            if any(b.intersection(c).area > .6 for b in blk if b.intersects(c)) or any(m.intersects(c.buffer(.3)) for m in md) or (ov is not None and ov.intersects(c)): continue
            got.append((r, c)); V = V.union(c.buffer(.006))
    for r, c in got:
        if any(s.distance(c.centroid) < .5 for s in seen): continue
        seen.append(c.centroid); cnt[r] += 1; area += c.area; ins = prep(V.buffer(.05)); B = c.boundary; L = B.length; bd = V.boundary; arc = []; ds = []
        m = max(8, int(L / .25))
        for k in range(m):
            q = B.interpolate(k / m, normalized=True); a, b = B.interpolate((k - .4) / m % 1, normalized=True), B.interpolate((k + .4) / m, normalized=True)
            if bd.distance(q) < .03 and U.distance(q) > .02: arc.append((k * L / m, q, a, b))
        last = -9; fine = any(v.distance(c) < 14 for v in CP); sag, gap = (.08, .05) if fine else (.13, .075)
        for s, q, a, b in arc:
            l = H(b.x - a.x, b.y - a.y) or 1; nx, nz = -(b.y - a.y) / l, (b.x - a.x) / l
            if c.exterior.is_ccw is False: nx, nz = -nx, -nz
            rho = 6.
            while rho > .5 and not ins.contains(Point(q.x + nx * rho, q.y + nz * rho).buffer(rho, quad_segs=8)): rho *= .85
            dl = math.sqrt(8 * sag / (1 / rho + 1 / r))
            if s - last < dl: continue
            last = s; ds.append((q.x + nx * rho, q.y + nz * rho, rho))
        # 円の列で埋まらない所（幅 10cm を超える物だけ）を足し、無くても縁が変わらない円を除く（円の数が、街の読み込みの時間になる）
        need = c.difference(U); dk = lambda q: Point(q[0], q[1]).buffer(q[2], quad_segs=16); hole = lambda L: need.difference(unary_union([dk(q) for q in L])) if L else need
        for _ in range(4):
            h = hole(ds).buffer(-gap); g = max(getattr(h, 'geoms', [h]), key=lambda v: v.area, default=None) if not h.is_empty else None
            if g is None or g.area < .06: break
            q = g.representative_point(); rho = max(.3, V.boundary.distance(q)); ds.append((q.x, q.y, rho))
        h0 = hole(ds).buffer(-gap).area
        for q in sorted(ds, key=lambda q: q[2]):
            o = [v for v in ds if v is not q]; h = hole(o)
            if h.buffer(-gap).area <= h0 + .004: ds = o
        rest = hole(ds)
        left += rest.area; out += ds
N['pads'] = EL + [[round(x, 2), round(z, 2), round(r, 2)] for x, z, r in out]
PL = [(LineString([q[:2] for q in R['p']]), R['p'][0][2] + .6) for R in N['roads'] if R.get('pm')]; OT = [(LineString([q[:2] for q in R['p']]), max(q[2] for q in R['p']) + .6) for R in N['roads'] if not R.get('pm') and len(R['p']) > 1]
for p in N['pads']:  # 遊歩道の床の上だけの円は、床の幅からはみ出さない大きさに
    c = Point(p[:2]); w = max((w - g.distance(c) for g, w in PL), default=-9)
    if w > 0 and w < p[2] and not any(g.distance(c) < w1 + p[2] for g, w1 in OT): p[2] = round(w, 2)
N['pads'] = [p for p in N['pads'] if p[2] > .3]
open(F, 'w', encoding='utf8').write(t[:k0] + json.dumps(N, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('隅切り', sum(cnt.values()), 'か所', dict(sorted(cnt.items())), '面積', round(area), '円', len(out), '埋め残し㎡', round(left, 1), 'まとまり', len(C))
