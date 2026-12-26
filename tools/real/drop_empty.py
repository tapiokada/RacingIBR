# 道の切り取りで残らなかった建物（点数 0）を、建物と付録の両方から除く（南横浜だけ。尼崎は印のまま残して描画の側で飛ばす）
import sys, json, base64, struct
def load(f): s = open(f).read(); k = s.index('export default') + 15; return s[:k], json.loads(s[k:].rstrip().rstrip(';'))
h0, D = load(sys.argv[1]); h1, R = load(sys.argv[2]); b = base64.b64decode(D['buildings']['data']); A = struct.unpack('<%di' % (len(b) // 4), b); o = []; keep = []; i = n = 0
while i < len(A):
    m = A[i + 3]
    if m >= 3: o += A[i:i + 4 + 2 * m]; keep.append(n)
    i += 4 + 2 * m; n += 1
assert n == R['count']; new = {k: j for j, k in enumerate(keep)}
for k, w in dict(roofs=3, shape=1, dir=1, eave=2, ridge=2, flat=1, lot=1, use=1, est=1, group=2).items(): u = base64.b64decode(R[k]); R[k] = base64.b64encode(b''.join(u[j * w:j * w + w] for j in keep)).decode()
for p in R.get('poi', []): p['b'] = new.get(p.get('b'), -1)
for a in R.get('areas', []):
    if 'b' in a: a['b'] = new.get(a['b'], -1)
R['count'] = len(keep); D['buildings'] = dict(count=len(keep), data=base64.b64encode(struct.pack('<%di' % len(o), *o)).decode())
for f, h, d in ((sys.argv[1], h0, D), (sys.argv[2], h1, R)): open(f, 'w').write(h + json.dumps(d, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('点数 0 を除いた', n, '→', len(keep))
