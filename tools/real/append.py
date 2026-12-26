# 並びを固定した後の直し：建物の輪を同じ番号のまま直す（replace）・末尾へ足す（append）。付録の配列も同時に直す。使い方: python3 append.py ama 直し.json
# 直し.json = {"replace":{"番号":{...}},"append":[{"p":[x,z,...],"t":0,"h":6.1,"rgb":[r,g,b],"eave":6.1,"ridge":6.1,"shape":0,"dir":0,"flat":1,"lot":0,"use":0,"est":0,"group":番号}]}（replace は書いた項目だけ直す）
import sys, re; from common import *
name = sys.argv[1]; C = CITY[name]; yk = name == 'yoko'; F = json.load(open(sys.argv[2])); fb, fx = f"{ROOT}/src/data/{C['js']}.js", f"{ROOT}/src/data/{C['js']}_real.js"
hd = lambda f: open(f).read().split('export default', 1); (ha, a), (hx, x) = hd(fb), hd(fx); D, X = (json.loads(v.strip().rstrip(';')) for v in (a, x)); I = np.frombuffer(base64.b64decode(D['buildings']['data']), '<i4').tolist(); B = []; k = 0; m = 3 if yk else 2
while k < len(I): n = I[k + m]; B.append([I[k:k + m], I[k + m + 1:k + m + 1 + 2 * n]]); k += m + 1 + 2 * n
FM = dict(roofs='u1', shape='u1', dir='u1', flat='u1', lot='u1', use='u1', est='u1', eave='<u2', ridge='<u2', group='<u2'); A = {k: np.frombuffer(base64.b64decode(X[k]), t).reshape(len(B), -1).tolist() for k, t in FM.items()}; n0 = len(B)
P = pickle.load(open(f'{REAL}/{name}_bld.pkl', 'rb')); assert len(P) == n0 == X['count'], '手元の表と数が合わない'
G = json.loads(json.dumps(D['terrain'])) if yk else None
if yk: from plateau import terrain
def put(i, r):
    if i == len(B): B.append([[0] * m, []]); [A[k].append([0] * (3 if k == 'roofs' else 1)) for k in A]; P.append(dict(P[0], ring=[], src='目'))
    b = B[i]; p = P[i]
    if 'p' in r: b[1] = [round(v * 10) for v in r['p']]; q = Polygon(np.array(r['p']).reshape(-1, 2)); assert q.is_valid, i; p.update(q=q, ring=list(zip(b[1][::2], b[1][1::2]))); yk and b[0].__setitem__(2, round(terrain(G, p) * 10))
    if r.get('empty'): c = p['q'].centroid; b[1] = []; p.update(q=box(c.x, c.y, c.x + .1, c.y + .1), ring=[]); return  # 置くのをやめた物：番号は残し、点数 0 の印にする（切り取りの後で除かれる）
    if 't' in r: b[0][0] = p['type'] = r['t']; p['t'] = ['普通建物', '堅ろう建物', '普通無壁舎'][r['t']]
    if 'h' in r: b[0][1] = round(r['h'] * 10); p['H'] = r['h']
    for k, s in dict(rgb='roofs').items():
        if k in r: A[s][i] = list(r[k]); p['rgb'] = tuple(r[k])
    for k in ('eave', 'ridge'):
        if k in r: A[k][i] = [round(r[k] * 10)]
    for k in ('shape', 'dir', 'flat', 'lot', 'use', 'est', 'group'):
        if k in r: A[k][i] = [int(r[k])]
    for k, s, v in (('eave', 'ev', 1), ('ridge', 'tp', 1), ('shape', 'kd', 1), ('dir', 'an', 2), ('lot', 'fl', 1), ('use', 'use', 1), ('est', 'est', 1), ('group', 'g', 1)):  # 手元の表も（pack.py が読む）
        if k in r: p[s] = r[k] * v
for i, r in F.get('replace', {}).items(): put(int(i), r)
for r in F.get('append', []): put(len(B), r)
D['buildings']['data'] = base64.b64encode(np.array([v for h, r in B for v in [*h, len(r) // 2, *r]], '<i4').tobytes()).decode(); D['buildings']['count'] = X['count'] = len(B)
for k, t in FM.items(): X[k] = base64.b64encode(np.array(A[k], t).tobytes()).decode()
w = lambda f, h, o: open(f, 'w').write(h + 'export default ' + json.dumps(o, ensure_ascii=False, separators=(',', ':')) + ';\n'); w(fb, ha, D); w(fx, hx, X); pickle.dump(P, open(f'{REAL}/{name}_bld.pkl', 'wb')); print('建物', n0, '→', len(B))
