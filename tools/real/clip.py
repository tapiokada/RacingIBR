# 道に重なる建物を「重なる所だけ」切り取る（建物は消さない）。道の形・幅か建物を変えたあとに毎回。何度動かしても同じ結果になる
# usage: python3 tools/real/clip.py src/data/<街>.js [--add 足す建物.pkl …（[(面積, 種別, Polygon)…]）] [--list 切った一覧.json]
# 道：roads（橋・トンネルを含めて真上から見た形）＋交差点・隅切りの円。車道の端（半幅＋0.6m）から GAP だけ離す。建物の並びは変えない（amagasaki_real.js などが同じ順番で付録を持つ）：2 つ以上に分かれたら大きい方を元の番号に残し、15㎡以上の残りは末尾に足す
# （buildings.from：末尾に足した物の、元の番号。align.mjs が付録の配列も同じだけ伸ばす）。残らない物は点数 0 の印にする
# 道の上を通る物（歩道橋・駅のデッキ・庇）は切らず、buildings.over に [番号, 下の面の高さ dm] を書く。--over 一覧.json（[[x, z, 下の高さ m]…]。設定の over）
import json, sys, base64, struct, pickle
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree
from shapely.ops import unary_union
from shapely import set_precision
f = sys.argv[1]; add = []; lst = None; yk = 'yokohama' in f; GAP = .1; ov = []; H0 = 4 if yk else 3
for i, a in enumerate(sys.argv):
    if a == '--add': add.append(sys.argv[i + 1])
    if a == '--over': ov = json.load(open(sys.argv[i + 1])).get('overhead', [])
    if a == '--list': lst = sys.argv[i + 1]
s = open(f).read(); k = s.index('export default') + 15; head = s[:k]; D = json.loads(s[k:].rstrip().rstrip(';'))
raw = base64.b64decode(D['buildings']['data']); A = struct.unpack('<%di' % (len(raw) // 4), raw); B = []; i = 0
while i < len(A):
    n = A[i + H0 - 1]; B.append((list(A[i:i + H0 - 1]), [(A[i + H0 + 2 * j] / 10, A[i + H0 + 1 + 2 * j] / 10) for j in range(n)])); i += H0 + 2 * n
TY = {'普通建物': 0, '堅ろう建物': 1, '普通無壁舎': 2, '堅ろう無壁舎': 2}
if add:
    T0 = STRtree([Polygon(p).buffer(0) for _, p in B]); P0 = [Polygon(p).buffer(0) for _, p in B]; n = 0
    for a in add:
        for ar, t, p in pickle.load(open(a, 'rb')):
            p = p.buffer(0)
            if p.area < 8 or sum(p.intersection(P0[j]).area for j in T0.query(p)) > .3 * p.area: continue
            c = p.representative_point(); near = sorted((P0[j].distance(c), B[j][0][1 if not yk else 1]) for j in T0.query(c.buffer(40)))[:5]
            B.append(([TY.get(t, 0) if isinstance(t, str) else t, sorted(h for _, h in near)[len(near) // 2] if near else 70], list(p.exterior.coords)[:-1])); n += 1
    print('足した建物', n)
S = []
for r in D['roads']:
    p = r['p']
    for a, b in zip(p, p[1:]):
        if a[:2] != b[:2]: S.append(LineString([a[:2], b[:2]]).buffer(max(a[2], b[2]) + .6 + GAP, quad_segs=4))
for j in D['junctions'] + D.get('pads', []): S.append(Point(j[:2]).buffer(j[2] + GAP, quad_segs=6))
if '--strip' in sys.argv: S += [LineString([a[:2], b[:2]]).buffer(max(a[2], b[2]) + GAP, quad_segs=4) for l in json.load(open(sys.argv[sys.argv.index('--strip') + 1])) for a, b in zip(l, l[1:])]  # 道のほかに避ける帯 [[[x, z, 半幅]…]…]（南横浜の高速の出入口。tools/real/yoko_ramps.mjs）
if '--over' in sys.argv: S += [LineString([a[:2], b[:2]]).buffer(a[2], cap_style='flat') for l in json.load(open(sys.argv[sys.argv.index('--over') + 1])).get('strip', []) for a, b in zip(l, l[1:])]  # 設定の strip：坂で軒が車道の高さに来る所など、もう少し離す帯
T = STRtree(S); out = []; cut = []; nb = 0; gone = []; tail = []; frm = []; over = []
for h, p in B:
    if not p: out.append((h, p)); continue
    q = Polygon(p)
    if not q.is_valid: q = q.buffer(0)
    hit = [S[j] for j in T.query(q, predicate='intersects')]
    if not p or not hit: out.append((h, p)); continue
    o = next((o for o in ov if q.buffer(.5).contains(Point(o[:2]))), None)
    if o: over.append([len(out), round(o[2] * 10)]); out.append((h, p)); continue
    u = unary_union(hit); r = q.difference(u); lost = q.area - r.area
    if lost < .05: out.append((h, p)); continue
    parts = [g for g in (r.geoms if hasattr(r, 'geoms') else [r]) if g.geom_type == 'Polygon' and g.buffer(-.25).area > (1 if q.area < 12 else 3)]
    nb += 1; c = q.representative_point(); cut.append([round(c.x), round(c.y), round(q.area), round(q.area - sum(g.area for g in parts), 1)])
    if not parts: gone.append([round(c.x), round(c.y), round(q.area)]); out.append((h, [])); continue
    g = max(parts, key=lambda g: g.area); ex = [k for k in parts if k is not g and k.area >= 15]; cut[-1][3] = round(q.area - g.area - sum(k.area for k in ex), 1)
    for k in ex: frm.append(len(out)); tail.append((h, [(x, z) for x, z in k.simplify(.12).exterior.coords[:-1]]))
    out.append((h, [(x, z) for x, z in g.simplify(.12).exterior.coords[:-1]]))
out += tail; o = []
for h, p in out:
    if len(p) < 3: p = []
    o += [*h, len(p)] + [round(v * 10) for q in p for v in q]
D['buildings'] = {**{k: v for k, v in D['buildings'].items() if k not in ('from', 'over')}, **({'from': frm} if frm else {}), **({'over': over} if over else {}), 'count': len(out), 'data': base64.b64encode(struct.pack('<%di' % len(o), *o)).decode()}
open(f, 'w').write(head + json.dumps(D, ensure_ascii=False, separators=(',', ':')) + ';\n')
cut.sort(key=lambda c: -c[3])
if lst: json.dump(dict(cut=cut, gone=gone), open(lst, 'w'))
big = [c for c in cut if c[3] >= 5]; print('建物', len(B), '→', len(out), '切った', nb, '合計㎡', round(sum(c[3] for c in cut)), '5㎡以上', len(big), '末尾に足した', len(frm), '道の上を通る物', over, 'なくなった（点数0）', len(gone), gone)
print('大きく切った順 [x,z,もとの面積,切った面積]', cut[:40])
