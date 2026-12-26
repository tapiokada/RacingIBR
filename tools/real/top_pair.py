# top_shot.cjs の画像の右に、同じ枠の航空写真を並べる。使い方：python3 top_pair.py <OUT> <写真 2px/m> <x0,z0>
import json, sys, os
from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS = None
out, photo, p0 = sys.argv[1], Image.open(sys.argv[2]), [float(v) for v in sys.argv[3].split(',')]
for n, x, z, r in json.load(open(os.path.join(out, 'top.json'))):
    a = Image.open(os.path.join(out, f'top_{n}.jpg')); W = a.width
    b = photo.crop(tuple(int(v) for v in ((x - r - p0[0]) * 2, (z - r - p0[1]) * 2, (x + r - p0[0]) * 2, (z + r - p0[1]) * 2))).resize((W, W))
    o = Image.new('RGB', (W * 2 + 6, W), 'white'); o.paste(a, (0, 0)); o.paste(b, (W + 6, 0)); ImageDraw.Draw(o).text((8, 8), f'{n} ({x},{z}) {2 * r}m', fill='yellow'); o.save(os.path.join(out, f'pair_{n}.jpg'), quality=86)
