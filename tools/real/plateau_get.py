# PLATEAU（横浜市 中区・西区 2024年）の建物の 3D Tiles を取る（LOD2・画像なし）
import json, urllib.request, concurrent.futures as cf
from common import *
D = json.load(open(f'{REAL}/pl/cat.json'))['datasets']; out = f'{REAL}/pl/yoko'; os.makedirs(out, exist_ok=True)
get = lambda u: urllib.request.urlopen(u, timeout=120).read()
C = CITY['yoko']; K = kx(C); P = C['photo']
R = [math.radians(v) for v in (C['lo0'] + P[0] / K, C['la0'] - P[3] / KZ, C['lo0'] + P[2] / K, C['la0'] - P[1] / KZ)]
J = []
def walk(t, base):
    v = t['boundingVolume']
    if 'region' in v and (v['region'][0] > R[2] or v['region'][2] < R[0] or v['region'][1] > R[3] or v['region'][3] < R[1]): return
    for c in ([t['content']] if 'content' in t else []) + t.get('contents', []):
        u = c.get('uri') or c.get('url')
        J.append((base + u, bool(t.get('children')), t.get('refine'), t.get('geometricError')))
    for c in t.get('children', []): walk(c, base)
for i in '14103_bldg_lod2_no_texture', '14104_bldg_lod2_no_texture', '14103_bldg_lod1', '14104_bldg_lod1':
    u = next(d['url'] for d in D if d['id'] == i); base = u.rsplit('/', 1)[0] + '/'; J.clear(); ts = json.loads(get(u)); walk(ts['root'], base); print(i, len(J), ts['asset'], J[:2], flush=True)
    os.makedirs(f'{out}/{i}', exist_ok=True)
    def one(a):
        f = f"{out}/{i}/{a[0][len(base):].replace('/', '_')}"
        if not os.path.exists(f): open(f, 'wb').write(get(a[0]))
        return os.path.getsize(f)
    json.dump([(a[0][len(base):].replace('/', '_'), *a[1:]) for a in J], open(f'{out}/{i}/index.json', 'w'))
    with cf.ThreadPoolExecutor(6) as ex: print(sum(ex.map(one, J)), flush=True)
