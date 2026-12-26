# 目で見る一覧：除いた物・足した物。使い方: python3 sheets.py ama 出力先
import sys; from common import *
name, out = sys.argv[1:3]; C = CITY[name]; ph = Photo(C, name); D = pickle.load(open(f'{REAL}/{name}_drops.pkl', 'rb'))
for k, w in enumerate(sorted({d[0] for d in D})):
    L = sorted([d for d in D if d[0] == w], key=lambda d: -d[1].area * (d[3] if '高さが無い' in w else 1)); print(k, w, len(L)); L = L[:100]
    ph.sheet([(f'{i}:{h:.0f},{p*100:.0f}', q) for i, (_, q, h, p) in enumerate(L)], f'{out}/{name}_d{k}.jpg'); json.dump([[round(v) for v in q.representative_point().coords[0]] for _, q, *_ in L], open(f'{out}/{name}_d{k}.json', 'w'))
