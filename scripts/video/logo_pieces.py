"""Split a country logo (white PNG with alpha) into letter-sized pieces.

Pieces come from connected components; accents/dots join the letter under them,
wide ligatures are cut at column-occupancy minima. Returns rows of pieces, each
with its bbox and a boolean pixel mask (full image size).
"""
import numpy as np
from PIL import Image
from scipy import ndimage as ndi


def split(path, thr=40):
    im = Image.open(path).convert('RGBA')
    a = np.asarray(im)[..., 3]
    m = a > thr
    lab, n = ndi.label(m, structure=np.ones((3, 3)))
    objs = ndi.find_objects(lab)
    areas = ndi.sum(m, lab, range(1, n + 1))
    comps = [dict(y0=s[0].start, y1=s[0].stop, x0=s[1].start, x1=s[1].stop,
                  area=float(ar), ids=[i + 1]) for i, (s, ar) in enumerate(zip(objs, areas))]
    big = max(c['area'] for c in comps)

    def xover(p, q):
        return max(0, min(p['x1'], q['x1']) - max(p['x0'], q['x0']))

    def gap(p, q):
        dx = max(0, max(p['x0'], q['x0']) - min(p['x1'], q['x1']))
        dy = max(0, max(p['y0'], q['y0']) - min(p['y1'], q['y1']))
        return dx * 3 + dy

    changed = True
    while changed:
        changed = False
        comps.sort(key=lambda c: c['area'])
        for s in comps:
            h = s['y1'] - s['y0']; w = s['x1'] - s['x0']
            cands = [c for c in comps if c is not s and c['area'] > s['area']]
            if not cands:
                continue
            t = min(cands, key=lambda c: gap(s, c))
            stacked = xover(s, t) >= 0.6 * w and h < 0.6 * (t['y1'] - t['y0']) and gap(s, t) < h * 1.5
            if s['area'] < big * 0.012 or stacked:
                for k in ('x0', 'y0'): t[k] = min(t[k], s[k])
                for k in ('x1', 'y1'): t[k] = max(t[k], s[k])
                t['ids'] += s['ids']; t['area'] += s['area']
                comps.remove(s); changed = True
                break

    cs = sorted(comps, key=lambda c: (c['y0'] + c['y1']) / 2)
    rows = []
    for c in cs:
        cy = (c['y0'] + c['y1']) / 2
        if rows and abs(cy - rows[-1]['cy']) < (c['y1'] - c['y0']) * 0.45:
            rows[-1]['items'].append(c)
            rows[-1]['cy'] = float(np.mean([(d['y0'] + d['y1']) / 2 for d in rows[-1]['items']]))
        else:
            rows.append(dict(cy=cy, items=[c]))

    out = []
    for r in rows:
        r['items'].sort(key=lambda c: c['x0'])
        rh = float(np.median([c['y1'] - c['y0'] for c in r['items']]))
        pieces = []
        for c in r['items']:
            mask = np.isin(lab, c['ids'])
            w = c['x1'] - c['x0']
            k = max(1, int(round(w / (0.8 * (c['y1'] - c['y0'])))))
            cuts = [c['x0']]
            if k > 1:
                occ = mask[:, c['x0']:c['x1']].sum(0).astype(float)
                for j in range(1, k):
                    mid = int(w * j / k); lo = max(1, mid - int(w / k * 0.35)); hi = min(w - 1, mid + int(w / k * 0.35))
                    cuts.append(c['x0'] + lo + int(np.argmin(occ[lo:hi])))
            cuts.append(c['x1'])
            for x0, x1 in zip(cuts, cuts[1:]):
                pm = np.zeros_like(mask); pm[:, x0:x1] = mask[:, x0:x1]
                ys, xs = np.where(pm)
                if len(ys) == 0:
                    continue
                pieces.append(dict(mask=pm, x0=int(xs.min()), x1=int(xs.max()) + 1, y0=int(ys.min()), y1=int(ys.max()) + 1))
        out.append(dict(h=rh, pieces=pieces))
    return im, out
