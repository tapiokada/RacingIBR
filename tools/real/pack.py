# 建物の付録（屋根の色・形・棟の向き・軒の高さ・階数・用途・推定か）を src/data/<町>_real.js に。順番は src/data/<町>.js の buildings と同じ
import sys, datetime; from common import *
name = sys.argv[1]; C = CITY[name]; B = pickle.load(open(f'{REAL}/{name}_bld.pkl', 'rb')); b64 = lambda f, v: base64.b64encode(struct.pack(f'<{len(v)}{f}', *v)).decode(); u8 = lambda v: max(0, min(255, int(round(v))))
SRC = {'ama': '国土地理院「基盤地図情報」「全国最新写真（シームレス）」（読み取った色だけ）／© OpenStreetMap contributors（ODbL）／Overture Maps Foundation／兵庫県「兵庫県_全域DSM（2010年度〜2018年度）」（CC BY 4.0）を加工して作成',
       'yoko': '国土地理院「基盤地図情報」「全国最新写真（シームレス）」（読み取った色だけ）／© OpenStreetMap contributors（ODbL）／Overture Maps Foundation／国土交通省 Project PLATEAU「3D都市モデル（横浜市 2024年度）」（CC BY 4.0）を加工して作成'}[name]
out = dict(source=SRC, count=len(B), roofs=b64('B', [v for b in B for v in b['rgb']]), shape=b64('B', [b['kd'] for b in B]), dir=b64('B', [round(b['an'] / 2) % 180 for b in B]), eave=b64('H', [max(0, round(b['ev'] * 10)) for b in B]), ridge=b64('H', [max(0, round(b['tp'] * 10)) for b in B]),
           flat=b64('B', [int(b['kd'] == 0) for b in B]), lot=b64('B', [u8(b['fl']) for b in B]), use=b64('B', [b['use'] for b in B]), est=b64('B', [int(b['est']) for b in B]), group=b64('H', [b['g'] for b in B]))
for f in 'ground', 'areas', 'trees', 'poi', 'points':
    p = f'{REAL}/{name}_{f}.json'
    if os.path.exists(p): out[f] = json.load(open(p))
H = '''// 自動生成（tools/real/）。実在データから読み取った、建物の付録と地面・公園・木・店。
// 建物の配列は src/data/%s.js の buildings と同じ順番（base64）。roofs: Uint8 RGB / shape: 0 陸屋根 1 切妻 2 寄棟 3 片流れ / dir: 棟の向き（×2度。x 東から z 南へ。片流れは高い側へ直角の軸） / eave, ridge: Uint16 軒・棟の高さ [dm]
// flat: 陸屋根か / lot: 階数（0 は不明） / use: 0 不明 1 住宅 2 共同住宅 3 店 4 事務所 5 工場 6 倉庫 7 学校 8 病院 9 寺社 10 駅 11 車庫・駐車場 13 公共 14 温室 / est: 高さが推定（測量の後に建った）か / group: Uint16 同じ建物の番号（高さの違う部分に分けた物は同じ番号）
''' % C['js']
open(f"{ROOT}/src/data/{C['js']}_real.js", 'w').write(H + 'export default ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n'); print(os.path.getsize(f"{ROOT}/src/data/{C['js']}_real.js") // 1024, 'KB')
