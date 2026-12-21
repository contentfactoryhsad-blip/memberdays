"""Export country-logo letter pieces + timing for the AE letter-rise build.

Writes source/_logo-anim/<code>/p<i>.png (cropped piece, white + alpha) and
source/_logo-anim/manifest.json. Timing follows the LG Member Days master:
upper rows rise left->right, the last row right->left (like "Days"),
each piece taking the delay of the original letter at the same x.
"""
import json, os, sys
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from logo_pieces import split
from logo_stroke import stroke_path

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
LOGOS = os.path.join(ROOT, 'public/assets/memberdays/video/_logos')
OUT = os.path.join(ROOT, 'source/_logo-anim')
TOP = [0.033, 0.133, 0.233, 0.333, 0.433, 0.567, 0.633, 0.667]   # L G M e m b e r
BOT = [0.033, 0.133, 0.233, 0.333]                                # S y a D (right -> left)
BOUNCE = 87 / 215.0     # rise height / "LG" height in the master precomp


def curve(c, u):
    return float(np.interp(u * (len(c) - 1), range(len(c)), c))


def main():
    man = {}
    for code in ['hu-1', 'hu-2', 'th-1', 'th-2']:
        im, rows = split(os.path.join(LOGOS, code + '.png'))
        rgba = np.asarray(im).copy()
        d = os.path.join(OUT, code); os.makedirs(d, exist_ok=True)
        for f in os.listdir(d):
            if f.endswith('.png'): os.remove(os.path.join(d, f))
        upper = [p for r in rows[:-1] for p in r['pieces']] if len(rows) > 1 else rows[0]['pieces']
        lower = rows[-1]['pieces'][::-1] if len(rows) > 1 else []
        rowh = {}
        for r in rows:
            for p in r['pieces']: rowh[id(p)] = max(q['y1'] - q['y0'] for q in r['pieces'])
        # delay = that of the original letter at the same horizontal place in the logo
        allp = [p for r in rows for p in r['pieces']]
        X0 = min(p['x0'] for p in allp); X1 = max(p['x1'] for p in allp)
        items = []
        for seq, c, rev in ((upper, TOP, False), (lower, BOT, True)):
            for p in seq:
                u = ((p['x0'] + p['x1']) / 2 - X0) / max(1, X1 - X0)
                items.append((p, curve(c, 1 - u if rev else u)))
        pieces = []; maxb = 0
        for k, (p, delay) in enumerate(items):
            x0, x1, y0, y1 = p['x0'], p['x1'], p['y0'], p['y1']
            a = np.where(p['mask'][y0:y1, x0:x1], rgba[y0:y1, x0:x1, 3], 0).astype(np.uint8)
            px = np.zeros((y1 - y0, x1 - x0, 4), np.uint8); px[..., :3] = 255; px[..., 3] = a
            Image.fromarray(px).save(os.path.join(d, f'p{k:02d}.png'))
            b = round(BOUNCE * rowh[id(p)], 1); maxb = max(maxb, b)
            path, sw = stroke_path(p['mask'][y0:y1, x0:x1])
            pieces.append(dict(file=f'p{k:02d}.png', x=x0, y=y0, w=x1 - x0, h=y1 - y0, delay=round(delay, 3), bounce=b,
                               path=[[round(px, 1), round(py, 1)] for px, py in path], stroke=round(sw, 1)))
        W, H = im.size
        pad = int(maxb * 1.15) + 8
        man[code] = dict(w=W, h=H, pad=pad, pieces=pieces)
        print(code, len(pieces), 'pad', pad)
    json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)


if __name__ == '__main__':
    main()
