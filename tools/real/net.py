# 実在の道の網を作る（尼崎・南横浜で共通の手順）。OpenStreetMap（Overture Maps）の道路の線をつなぎ方の元に、道幅と中心は基盤地図情報の道路縁から測る
# usage: python3 tools/real/net.py <設定.json> <seg.json> <edges.json> <bld.pkl> <出力.json>
#   seg.json：道路の線 [{id,c:種別,sc,n:名前,w,lv,fl,ow:一方通行,p:[[x,z]…],cn:[[接続点の番号,位置 0〜1]…]}] / edges.json：線分 [ax,az,bx,bz,種類 0 道路縁 1 歩道 2 分離帯 3 庭園路等]
#   bld.pkl：実測の建物の外形 [(種別, Polygon)…]。どれも元データなのでリポジトリには入れない
# 手順：1 車の通れる線を接続点で切ってグラフに → 2 上下線が分かれた道を 1 本の中心線に → 3 短すぎる区間をつぶす → 4 3m おきに両側の道路縁までを測る → 5 狭すぎる道・短い行き止まりを外す
import json, math, pickle, sys, collections
from shapely.geometry import LineString, Point, box
from shapely.strtree import STRtree
cfg, segf, edgef, bldf, outf = sys.argv[1:6]
C = json.load(open(cfg)); SEG = json.load(open(segf)); EDG = json.load(open(edgef)); BLD = [p.buffer(0) for t, p in pickle.load(open(bldf, 'rb')) if '無壁' not in t]
BX = C.get('boxes') or [C['box']]; X0, Z0, X1, Z1 = min(b[0] for b in BX), min(b[1] for b in BX), max(b[2] for b in BX), max(b[3] for b in BX); H = math.hypot; inbox = lambda x, z, m: any(a - m < x < c + m and b - m < z < d + m for a, b, c, d in BX)
MAIN = {'primary': 3, 'secondary': 3, 'tertiary': 2, 'trunk': 3}; ROAD = {**MAIN, 'unclassified': 1, 'residential': 1, 'service': 0}
CAP = {3: 20, 2: 15, 1: 8, 0: 8}
KP = {}
for v in C.get('keep', []): i, _, q = v.partition('@'); KP.setdefault(i, []); KP[i] += [tuple(map(float, q.split(',')))] if q else []
drop = set(C.get('drop', [])); keep = set(KP)  # 線の番号（先頭 8 文字）。keep は種別・幅・行き止まりに関係なく残す（"番号@x,z" は、その点に接する区間だけ）
def arc(P):
    s = [0]
    for a, b in zip(P, P[1:]): s.append(s[-1] + H(b[0] - a[0], b[1] - a[1]))
    return s
def at(P, s, d):
    d = max(0, min(s[-1], d))
    for i in range(len(P) - 1):
        if d <= s[i + 1] or i == len(P) - 2:
            t = (d - s[i]) / ((s[i + 1] - s[i]) or 1); return [P[i][0] + (P[i + 1][0] - P[i][0]) * t, P[i][1] + (P[i + 1][1] - P[i][1]) * t]
def sub(P, s, a, b): return [at(P, s, a)] + [P[i] for i in range(len(P)) if a + .05 < s[i] < b - .05] + [at(P, s, b)]
def ls(e):  # 線の形（点を差し替えたら作り直す）
    if e.get('_p') is not e['p']: e['_p'], e['_l'] = e['p'], LineString(e['p'])
    return e['_l']
# ---- 1 グラフ ----
nodes, edges = {}, []  # 番号 → [x,z] / {a,b,p,c:階級,id,ow,up}
for g in SEG:
    i8 = g['id'][:8]; k = ROAD.get(g['c'])
    if i8 in drop or (k is None and i8 not in keep) or len(g['p']) < 2: continue
    fl = [v for e in (g['fl'] or []) for v in e['values']]
    if i8 not in keep and (g['sc'] in ('parking_aisle', 'driveway') or 'is_tunnel' in fl or any(e['value'] < 0 for e in (g['lv'] or []))): continue
    if g['sc'] == 'link' and i8 not in keep: continue
    if not any(inbox(x, z, 60) for x, z in g['p']): continue
    s = arc(g['p']); L = s[-1]; cn = sorted((c[1], c[0]) for c in g['cn']); up = [(e.get('between') or [0, 1]) for e in (g['lv'] or []) if e['value'] > 0]
    for (u, a), (v, b) in zip(cn, cn[1:]):
        if (v - u) * L < .05: continue
        P = sub(g['p'], s, u * L, v * L)
        if KP.get(i8) and not any(LineString(P).distance(Point(q)) < 3 for q in KP[i8]): continue
        nodes.setdefault(a, P[0]); nodes.setdefault(b, P[-1]); P[0], P[-1] = nodes[a][:], nodes[b][:]
        edges.append(dict(a=a, b=b, p=P, k=k or 0, id=i8, ow=bool(g['ow']) and g['ow'][0][1] == 'backward', n=g['n'], up=any(x[0] < v and x[1] > u for x in up), sv=g['c'] == 'service', keep=i8 in keep))
print('線', len(edges), '接続点', len(nodes))
# ---- 2 上下線をまとめる ----
def head(P): return math.atan2(P[-1][0] - P[0][0], P[-1][1] - P[0][1])
ow = [e for e in edges if e['ow'] and e['k'] >= 2]; DU = C.get('dual', 28)
for e in ow: e['A'] = -math.pi / 4 <= head(e['p']) < 3 * math.pi / 4; e['line'] = LineString(e['p'])
LA = [e for e in ow if e['A']]; LB = [e for e in ow if not e['A']]
def pair(P, others, tree):  # 点ごとに、逆向きに並ぶ線の上の最も近い点
    o = []
    for i, q in enumerate(P):
        a, b = P[max(0, i - 1)], P[min(len(P) - 1, i + 1)]; l = H(b[0] - a[0], b[1] - a[1]) or 1; tx, tz = (b[0] - a[0]) / l, (b[1] - a[1]) / l; best = None
        for j in tree.query(Point(q).buffer(DU)):
            ln = others[j]['line']; s = ln.project(Point(q)); m = ln.interpolate(s); u = ln.interpolate(max(0, s - 2)); v = ln.interpolate(min(ln.length, s + 2)); w = H(v.x - u.x, v.y - u.y) or 1
            d = H(m.x - q[0], m.y - q[1])
            if (v.x - u.x) / w * tx + (v.y - u.y) / w * tz > -.85 or d > DU: continue
            if d > 1 and abs((m.x - q[0]) * tx + (m.y - q[1]) * tz) > .5 * d + 1: continue  # 真横にある所だけ
            if best is None or d < best[0]: best = (d, m.x, m.y)
        o.append(best)
    return o
def dens(P, d=4):
    s = arc(P); n = max(1, round(s[-1] / d)); return [at(P, s, s[-1] * i / n) for i in range(n + 1)]
def setends(e):
    for k, j in (('a', 0), ('b', -1)):
        q = nodes[e[k]]
        if H(e['p'][j][0] - q[0], e['p'][j][1] - q[1]) > .3: e['p'].insert(0, q[:]) if j == 0 else e['p'].append(q[:])
        else: e['p'][j] = q[:]
if LA and LB:
    TB, TA = STRtree([e['line'] for e in LB]), STRtree([e['line'] for e in LA]); move = collections.defaultdict(list)
    for e in LB: q = pair(dens(e['p']), LA, TA); e['dead'] = sum(x is not None for x in q) / len(q) > .6
    for e in LA:
        P = dens(e['p']); q = pair(P, LB, TB); idx = [i for i, x in enumerate(q) if x]
        if len(idx) < .4 * len(P): continue
        D = []
        for i in range(len(P)):
            if q[i]: D.append((q[i][1] - P[i][0], q[i][2] - P[i][1])); continue
            a = max([j for j in idx if j < i], default=None); b = min([j for j in idx if j > i], default=None); a, b = (b if a is None else a), (a if b is None else b)
            t = (i - a) / (b - a) if b != a else 0; D.append(tuple((q[a][1 + k] - P[a][k]) * (1 - t) + (q[b][1 + k] - P[b][k]) * t for k in (0, 1)))
        e['p'] = [[p[0] + d[0] / 2, p[1] + d[1] / 2] for p, d in zip(P, D)]; e['sep'] = [H(*d) for d in D]; e['dual'] = True
        for n, j in ((e['a'], 0), (e['b'], -1)): move[n].append(e['p'][j])
    for n, v in move.items(): nodes[n] = [sum(p[0] for p in v) / len(v), sum(p[1] for p in v) / len(v)]
    for e in LA:
        if e.get('dual'): e['p'][0], e['p'][-1] = nodes[e['a']][:], nodes[e['b']][:]
    live = [e for e in edges if not e.get('dead')]; ndead = len(edges) - len(live)
    onB = {n for e in LB if e['dead'] for n in (e['a'], e['b'])}; onA = {n for e in LA if e.get('dual') for n in (e['a'], e['b'])}
    # 片方の線の上の接続点を、まとめた線の上へ移す（近くに点があればそれと同じに。なければ線をそこで切る）
    ren = {}; SN = C.get('snap', 9)
    for n in sorted(onB - onA):
        q = Point(nodes[n]); best = min(((LineString(e['p']).distance(q), i) for i, e in enumerate(live) if e.get('dual')), default=None)
        if best is None or best[0] > 22: continue
        e = live[best[1]]; s = arc(e['p']); d = LineString(e['p']).project(q)
        if d < SN or s[-1] - d < SN: ren[n] = e['a'] if d < s[-1] - d else e['b']; continue
        nodes[n] = at(e['p'], s, d); f = dict(e); f['p'] = sub(e['p'], s, d, s[-1]); f['a'] = n; e['p'] = sub(e['p'], s, 0, d); e['b'] = n; live.append(f); onA.add(n)
    out = []
    for e in live:
        a, b = ren.get(e['a'], e['a']), ren.get(e['b'], e['b'])
        if not e.get('dual') and a in onA and b in onA and arc(e['p'])[-1] < 34 and e['k'] >= 2 and not e['up']: continue  # 上下線をつなぐ短い渡り
        e['a'], e['b'] = a, b; setends(e); out.append(e)
    print('まとめた上下線', ndead, '本'); edges = out
# ---- 実在の線の無い所に足す道（公園の中のコースなど）。端は近くの道の点か線へつなぐ ----
def tie(p, name):
    q = Point(p); us = {n for e in edges for n in (e['a'], e['b'])}; n = min(((H(nodes[k][0] - p[0], nodes[k][1] - p[1]), k) for k in us), default=(9e9, 0))
    if n[0] < 3: return n[1]
    d, i = min(((LineString(e['p']).distance(q), i) for i, e in enumerate(edges) if min(v[0] for v in e['p']) - 16 < p[0] < max(v[0] for v in e['p']) + 16 and min(v[1] for v in e['p']) - 16 < p[1] < max(v[1] for v in e['p']) + 16), default=(9e9, 0))
    if d > C.get('tie', 6): nodes[name] = list(p); return name
    e = edges[i]; s = arc(e['p']); t = LineString(e['p']).project(q); nodes[name] = at(e['p'], s, t); f = dict(e); f['p'] = sub(e['p'], s, t, s[-1]); f['a'] = name; e['p'] = sub(e['p'], s, 0, t); e['b'] = name; edges.append(f); return name
for i, g in enumerate(C.get('add', [])):
    a, b = tie(g['p'][0], f'add{i}a'), tie(g['p'][-1], f'add{i}b'); e = dict(a=a, b=b, p=[list(p) for p in g['p']], k=g.get('k', 1), id=g['id'], ow=False, n=g.get('n'), up=False, sv=False, keep=True, soil=g.get('soil', 0), hwd=g.get('hw')); e['p'][0], e['p'][-1] = nodes[a][:], nodes[b][:]; edges.append(e)
# ---- 3 短い区間をつぶす・同じ区間の重複を外す ----
par = {}; SH = C.get('short', 4.5)
def root(n):
    while par.get(n, n) != n: n = par[n]
    return n
rank = collections.Counter()
for e in edges:
    for n in (e['a'], e['b']): rank[n] = max(rank[n], e['k'] * 10 + (5 if e.get('dual') else 0))
for e in sorted(edges, key=lambda e: arc(e['p'])[-1]):
    if arc(e['p'])[-1] > SH: break
    a, b = root(e['a']), root(e['b'])
    if a != b:
        if rank[a] < rank[b]: a, b = b, a
        par[b] = a
seen, out = [], []
for e in sorted(edges, key=lambda e: not e.get('dual')):
    for k, j in (('a', 0), ('b', -1)):
        n = root(e[k]); e[k] = n; q = nodes[n]
        if H(e['p'][j][0] - q[0], e['p'][j][1] - q[1]) > .01:
            s = arc(e['p']); r = SH + 2
            if s[-1] > 2 * r + 2:
                P = e['p'] = sub(e['p'], s, r, s[-1]) if j == 0 else sub(e['p'], s, 0, s[-1] - r); P.insert(0, q[:]) if j == 0 else P.append(q[:])
            else: e['p'][j] = q[:]
    L = arc(e['p'])[-1]
    if e['a'] == e['b'] and L < 30: continue
    m = at(e['p'], arc(e['p']), L / 2); key = (min(e['a'], e['b']), max(e['a'], e['b']))
    if any(k == key and H(m[0] - x, m[1] - z) < 14 for k, x, z in seen): continue
    seen.append((key, *m)); out.append(e)
edges = out
# ---- 3.5 上下線をまとめた後などに、交差点の中で切れたままの端を、進む向きの先の道へつなぐ ----
def stitch():
    new = []
    BT0 = STRtree(BLD); ns = 0; deg = collections.Counter(n for e in edges for n in (e['a'], e['b'])); T0 = STRtree([ls(e) for e in edges]); E0 = edges[:]; cutat = collections.defaultdict(list)
    for e in E0:
        for k in ('a', 'b'):
            n = e[k]
            if deg[n] != 1 or not inbox(nodes[n][0], nodes[n][1], 0): continue
            P = e['p'] if k == 'b' else e['p'][::-1]; q = P[-1]; b = at(P, arc(P), max(0, arc(P)[-1] - 8)); l = H(q[0] - b[0], q[1] - b[1]) or 1; ux, uz = (q[0] - b[0]) / l, (q[1] - b[1]) / l; best = None; S = C['stitch'] if e['k'] >= 2 else 12
            for j in T0.query(Point(q).buffer(S)):
                f = E0[j]
                if f is e or e['up'] != f['up'] and e['k'] < 2: continue
                t = ls(f).project(Point(q)); m = ls(f).interpolate(t); d = H(m.x - q[0], m.y - q[1])
                if d > S: continue
                c = ((m.x - q[0]) * ux + (m.y - q[1]) * uz) / (d or 1)
                if d > 9 and c < 0: continue
                w = d * (2 - c)
                if best is None or w < best[0]: best = (w, f, t, m, d)
            if not best: continue
            _, f, t, m, d = best; ln = LineString([q, (m.x, m.y)]) if d > .05 else None
            if ln and sum(ln.intersection(BLD[j]).length for j in BT0.query(ln)) > 1: continue
            L = ls(f).length
            if min(t, L - t) < 5: v = f['a'] if t < L - t else f['b']
            else: v = f"st{len(nodes)}_{ns}"; nodes[v] = [m.x, m.y]; cutat[id(f)].append((t, v))
            ns += 1
            if v != n: edges.append(dict(e, a=n, b=v, p=[q[:], nodes[v][:]], keep=True, dual=False, sep=None)); new.append(edges[-1])
    for f in E0:
        if id(f) not in cutat: continue
        s = arc(f['p']); P0 = f['p']; edges.remove(f); a, na = 0, f['a']
        for t, v in sorted(cutat[id(f)]) + [(s[-1], f['b'])]: edges.append(dict(f, a=na, b=v, p=sub(P0, s, a, t))); edges[-1]['p'][0] = nodes[na][:]; edges[-1]['p'][-1] = nodes[v][:]; new.append(edges[-1]); a, na = t, v; new.append(edges[-1])
    print('つないだ端', ns); return new
if C.get('stitch'): stitch()
# ---- 4 測る ----
EG = 5; grid = collections.defaultdict(list)
for i, (ax, az, bx, bz, k) in enumerate(EDG):
    for gx in range(math.floor(min(ax, bx) / EG), math.floor(max(ax, bx) / EG) + 1):
        for gz in range(math.floor(min(az, bz) / EG), math.floor(max(az, bz) / EG) + 1): grid[gx, gz].append(i)
def ray(x, z, dx, dz, D, kinds):
    best, bk, seen, t = 1e9, -1, set(), 0.
    while t <= D + EG:
        for i in grid.get((math.floor((x + dx * t) / EG), math.floor((z + dz * t) / EG)), ()):
            if i in seen: continue
            seen.add(i); ax, az, bx, bz, k = EDG[i]
            if k not in kinds: continue
            ex, ez = bx - ax, bz - az; d = dx * ez - dz * ex
            if abs(d) < .5 * H(ex, ez) or abs(d) < 1e-9: continue
            u = ((ax - x) * ez - (az - z) * ex) / d; v = ((ax - x) * dz - (az - z) * dx) / d
            if .3 < u < best and -1e-6 <= v <= 1 + 1e-6: best, bk = u, k
        if best < t: break
        t += EG / 2
    return (best, bk) if best <= D else None
BT = STRtree(BLD); ov = C.get('width', {}); zones = [(box(*z['box']), z) for z in C.get('changed', [])]
def measure(e):
    P = e['p']; s = arc(P); n = max(1, round(s[-1] / 3)); Q = [at(P, s, s[-1] * i / n) for i in range(n + 1)]; cap = CAP[e['k']] * (1.25 if e.get('dual') else 1); kinds = (0, 1, 3) if e['k'] == 0 or e['keep'] else (0, 1); M = []
    ln = LineString(P); e['inb'] = sum(ln.intersection(BLD[j]).length for j in BT.query(ln)); o = ov.get(e['id']); mid = Point(at(P, s, s[-1] / 2)); zn = next((z for b, z in zones if b.contains(mid)), None)
    for i, q in enumerate(Q):
        a, b = Q[max(0, i - 1)], Q[min(n, i + 1)]; l = H(b[0] - a[0], b[1] - a[1]) or 1; nx, nz = -(b[1] - a[1]) / l, (b[0] - a[0]) / l; m = None
        if not o and not zn:
            R = ray(q[0], q[1], nx, nz, cap + 3, kinds); L = ray(q[0], q[1], -nx, -nz, cap + 3, kinds)
            if R and L and R[0] + L[0] < 2 * cap:
                wr = wl = 0
                if R[1] == 1: r2 = ray(q[0] + nx * R[0], q[1] + nz * R[0], nx, nz, 8, (0,)); wr = r2[0] if r2 else 0
                if L[1] == 1: r2 = ray(q[0] - nx * L[0], q[1] - nz * L[0], -nx, -nz, 8, (0,)); wl = r2[0] if r2 else 0
                m = (R[0], L[0], wr, wl)
        M.append((q, nx, nz, m))
    return M, o or (zn and {'hw': zn['hw'].get(str(e['k']), 3), 'walk': zn.get('walk', {}).get(str(e['k']), 0)})
med = lambda a: sorted(a)[len(a) // 2]
HWA = {}
for i, x, z, h in C.get('hwAt', []): HWA.setdefault(i, []).append((x, z, h))
CLS = {3: 7.5, 2: 5, 1: 2.6, 0: 2.6}
def build(e):
    M, o = measure(e); e['raw'] = [q for q, *_ in M]; ok = [m for *_, m in M if m]; e['frac'] = len(ok) / len(M); W = [(m[0] + m[1]) / 2 for m in ok]; e['nomeas'] = False
    if o and isinstance(o['hw'], str): o = {**o, 'hw': round(med(e['sep']) / 2 + float(o['hw']), 1) if e.get('sep') else float(o['hw']) + 4.5}  # "4.5"：上下線の間隔の半分 ＋ 4.5m
    if o: e['hw'] = o['hw']; w0 = o.get('walk', 0); e['pts'] = [[q[0], q[1], o['hw'], w0, 3 if w0 else 0, .3] for q, *_ in M]; e['frac'] = 1; e['ph'] = True; return
    if HWA.get(e['id'][:8]) and (e['frac'] < .5 or med(W) < 2) and not e.get('hwd'):  # 測れない道の半幅を設定から（hwAt: [番号, x, z, 半幅]）
        L = LineString(e['p']); e['hwd'] = next((h for x, z, h in HWA[e['id'][:8]] if L.distance(Point(x, z)) < 4), None); e['frac'] = min(e['frac'], .4) if e['hwd'] else e['frac']
    if e.get('hwd') and e['frac'] < .5: e['hw'] = e['hwd']; e['pts'] = [[q[0], q[1], e['hwd'], 0, 0, .3] for q, *_ in M]; return  # 道路縁の無い所（ふ頭の構内）：設定の半幅
    mw = med(W) if W else CLS[e['k']] + (med(e['sep']) / 2 if e.get('sep') else 0); e['hw'] = mw; e['nomeas'] = not W; bits = [0, 0]; ws = []; o = []
    for j in (2, 3):
        v = [m[j] for m in ok if m[j] > 0]
        if ok and len(v) > .5 * len(ok) and med(v) >= .8: bits[j - 2] = 1; ws.append(med(v))
    wk = sum(ws) / len(ws) if ws else 0; b = bits[1] | bits[0] << 1
    for q, nx, nz, m in M:
        if m and abs((m[0] + m[1]) / 2 - mw) < max(1.2, .35 * mw): cl = max(2.5, C.get('shift', 0) * mw); c = max(-cl, min(cl, (m[0] - m[1]) / 2)); o.append([q[0] + nx * c, q[1] + nz * c, (m[0] + m[1]) / 2, wk, b, 1])
        else: o.append([q[0], q[1], mw, wk, b, .05 if ok else .3])
    e['pts'] = o
for e in edges: build(e)
# ---- 5 外す道 ----
W1, W0 = C.get('minRes', 1.9), C.get('minSrv', 2.2)
FN = C.get('fine'); fw = lambda e: (W0 if e['sv'] else W1) if not FN or not any(a < e['p'][0][0] < c and b < e['p'][0][1] < d for a, b, c, d in FN['boxes']) else W0 if e['sv'] else FN['min']  # fine：細い道まで入れる範囲
bad = lambda e: not e['keep'] and ((e['k'] <= 1 and e['hw'] < fw(e)) or (e['k'] <= 1 and e['nomeas'] and (arc(e['p'])[-1] > 45 or e['inb'] > 3 or e['sv'])) or (e['sv'] and e['frac'] < .4))
n0 = len(edges); edges = [e for e in edges if not bad(e)]; n1 = len(edges)
if C.get('stitch'):  # 細い道を外して切れた端も
    for e in stitch(): build(e)
    n1 = len(edges)
inb = lambda q: inbox(q[0], q[1], 5)
while True:
    deg = collections.Counter(n for e in edges for n in (e['a'], e['b'])); rm = set()
    for e in edges:
        if any(deg[n] == 1 and inb(nodes[n]) for n in (e['a'], e['b'])) and not e['keep'] and arc(e['p'])[-1] < (C.get('leafMain', 40) if e['k'] >= 2 else 1e9 if e['sv'] else C.get('leaf', 70)): rm.add(id(e))
    if not rm: break
    edges = [e for e in edges if id(e) not in rm]
# 本体とつながっていない島は外す
adj = collections.defaultdict(list)
for e in edges: adj[e['a']].append(e['b']); adj[e['b']].append(e['a'])
comp, best = set(), []
for n in adj:
    if n in comp: continue
    st, c = [n], []; comp.add(n)
    while st:
        u = st.pop(); c.append(u)
        for v in adj[u]:
            if v not in comp: comp.add(v); st.append(v)
    if len(c) > len(best): best = c
S = set(best); lost = [e for e in edges if e['a'] not in S]; edges = [e for e in edges if e['a'] in S]; n2 = n1 - len(edges) - len(lost); rp = lambda q: [round(v) for v in q]
print('幅・測れない道を外した', n0 - n1, '行き止まりなど', n2, '離れた島', len(lost), [(e['id'], rp(e['p'][0])) for e in lost][:12])
print('残った道', len(edges), '長さ km', {k: round(sum(arc(e['p'])[-1] for e in edges if e['k'] == k) / 1000, 1) for k in range(4)})
print('建物の中を通る（土地が変わった所。幅は写真で決める）'); [print(' ', e['id'], e['k'], e['n'], round(arc(e['p'])[-1]), 'm 建物', round(e['inb']), rp(e['p'][0]), rp(e['p'][-1])) for e in edges if e['inb'] > 3 and not e.get('ph') and not e['up']]
print('測れない広い道'); [print(' ', e['id'], e['k'], e['n'], round(arc(e['p'])[-1]), 'm', rp(e['p'][0]), rp(e['p'][-1])) for e in edges if e['nomeas']]
print('橋'); [print(' ', e['id'], e['k'], e['n'], round(arc(e['p'])[-1]), 'm', rp(e['p'][0]), rp(e['p'][-1])) for e in edges if e['up']]
# ---- 6 跨線橋の縦断：地表の高さ（DSM）を道に沿って読み、街灯・標識・車を除いて（12m の谷つなぎ）、両端の地面を結ぶ線からの高さに ----
if C.get('over'):
    import numpy as np
    G = np.load(sys.argv[6]); gx0, gz0 = C['dsm']
    for ids in C['over']:
        E = [e for e in edges if e['id'] in ids]; order = []; cur = None  # 端から順につなぐ
        cnt = collections.Counter(n for e in E for n in (e['a'], e['b'])); st = [n for n in cnt if cnt[n] == 1]; cur = min(st, key=lambda n: nodes[n][0] + nodes[n][1]); rest = E[:]
        while rest:
            e = next((e for e in rest if cur in (e['a'], e['b'])), None)
            if not e: break
            rest.remove(e); f = e['a'] == cur; order.append((e, f)); cur = e['b'] if f else e['a']
        Q = [(e, i) for e, f in order for i in (range(len(e['pts'])) if f else range(len(e['pts']) - 1, -1, -1))]; s = [0]
        for (a, i), (b, j) in zip(Q, Q[1:]): s.append(s[-1] + H(a['pts'][i][0] - b['pts'][j][0], a['pts'][i][1] - b['pts'][j][1]))
        s = np.array(s); z = np.array([float(np.median(G[int(e['pts'][i][1] - gz0) - 1:int(e['pts'][i][1] - gz0) + 2, int(e['pts'][i][0] - gx0) - 1:int(e['pts'][i][0] - gx0) + 2])) for e, i in Q])
        er = np.array([z[np.abs(s - v) <= 9].min() for v in s]); op = np.array([er[np.abs(s - v) <= 9].max() for v in s])
        g0, g1 = np.percentile(op[s < 25], 30), np.percentile(op[s > s[-1] - 25], 30); y = op - (g0 + (g1 - g0) * s / s[-1])
        for _ in range(2): y = np.array([(y * (w := np.exp(-((s - v) / 11) ** 2))).sum() / w.sum() for v in s])
        y = np.where(y < .35, 0, y); m = y > 0; i0 = np.argmax(y); a = i0; b = i0
        while a > 0 and y[a - 1] > 0: a -= 1
        while b < len(y) - 1 and y[b + 1] > 0: b += 1
        for i in range(len(y)):  # 上り口は 0 からなめらかに
            y[i] = 0 if i < a or i > b else y[i] - .35 * max(0, 1 - y[i] / 1.5); y[i] = max(0, y[i])
        for (e, i), v in zip(Q, y):
            p = e['pts'][i]
            if len(p) < 7: p.append(float(v))
        # 橋の幅と中心も DSM から：路面と 0.9m 以内の高さが続く所
        for (e, i), v in zip(Q, y):  # 橋の下の道路縁で動いた中心を、元の線へ戻してから測る
            if v >= .3 and len(e['raw']) == len(e['pts']): k = min(1, v / 1.5); p = e['pts'][i]; p[0] += (e['raw'][i][0] - p[0]) * k; p[1] += (e['raw'][i][1] - p[1]) * k
        rd = lambda x, z: float(G[int(z - gz0), int(x - gx0)]); wd = []
        for n, (e, i) in enumerate(Q):
            if y[n] < .3 or n in (0, len(Q) - 1): wd.append(None); continue
            a, b = Q[max(0, n - 2)], Q[min(len(Q) - 1, n + 2)]; a, b = a[0]['pts'][a[1]], b[0]['pts'][b[1]]; l = H(b[0] - a[0], b[1] - a[1]) or 1; nx, nz = -(b[1] - a[1]) / l, (b[0] - a[0]) / l; q = e['pts'][i]; r = []
            for sd in (1, -1):
                d = 0
                while d < 14 and abs(rd(q[0] + nx * sd * (d + .5), q[1] + nz * sd * (d + .5)) - op[n]) < .9: d += .5
                r.append(d)
            wd.append((r[0], r[1], nx, nz))
        ok = [w for w, v in zip(wd, y) if w and v > 2 and 5 < w[0] + w[1] < 26]
        if ok:
            hb = med([(w[0] + w[1]) / 2 for w in ok]) - .5; print('  橋の半幅', round(hb, 1), 'ずれ', round(med([(w[0] - w[1]) / 2 for w in ok]), 1), len(ok), '/', sum(w is not None for w in wd))
            gd = [(v, (w[0] - w[1]) / 2, w) for v, w, u in zip(s, wd, y) if w and u > 2 and 5 < w[0] + w[1] < 26 and abs((w[0] + w[1]) / 2 - .5 - hb) < 1.2]; gs, gc = np.array([g[0] for g in gd]), np.clip([g[1] for g in gd], -4, 4)
            for k, ((e, i), w, v) in enumerate(zip(Q, wd, y)):  # ずれは 0.5m 刻みで車や欄干の影響も受けるので、前後 20m でならす
                p = e['pts'][i]
                if v < .3: continue
                g = np.exp(-((gs - s[k]) / 20) ** 2) if len(gs) else np.zeros(1)
                if w and g.sum() > .5: c = float((g * gc).sum() / g.sum()) * min(1, v / 2); p[0] += w[2] * c; p[1] += w[3] * c; p[5] = 1
                else: p[5] = .05
                p[2] = hb if v > 1 else min(p[2], hb + 1); p[3] = 0; p[4] = 0
        print('跨線橋', ids, '長さ', round(float((np.diff(s) * (y[1:] > 0)).sum())), 'm 高さ', round(y.max(), 1), '最大の勾配 %', round(max(abs(np.diff(y) / np.maximum(1, np.diff(s)))) * 100, 1), [round(float(v), 1) for v in y[::12]])
json.dump([dict(id=e['id'], k=e['k'], n=e['n'], a=e['a'], b=e['b'], dual=bool(e.get('dual')), sep=round(med(e['sep']), 1) if e.get('sep') else 0, up=e['up'], ph=bool(e.get('ph')), soil=e.get('soil', 0), pts=[[round(v, 2) for v in p] for p in e['pts']]) for e in edges], open(outf, 'w'), ensure_ascii=False)
