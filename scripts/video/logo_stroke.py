"""Write-on path for one letter piece: the glyph's centre line (skeleton) walked
as one continuous path from its top-left end, plus a stroke width that covers
the glyph. Used as a Trim Paths matte in AE, like the original letters."""
import numpy as np
from scipy import ndimage as ndi
from skimage.morphology import skeletonize

N8 = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def rdp(pts, eps):
    if len(pts) < 3:
        return pts
    a, b = np.array(pts[0], float), np.array(pts[-1], float)
    d = b - a; L = np.hypot(*d) or 1.0
    P = np.array(pts, float)
    dist = np.abs(np.cross(d, P - a)) / L
    i = int(np.argmax(dist))
    if dist[i] > eps:
        return rdp(pts[:i + 1], eps)[:-1] + rdp(pts[i:], eps)
    return [pts[0], pts[-1]]


def walk(pix):
    """One skeleton component -> pixel path from its top-left end, every pixel visited."""
    nb = {p: [(p[0] + dy, p[1] + dx) for dy, dx in N8 if (p[0] + dy, p[1] + dx) in pix] for p in pix}
    ends = [p for p in pix if len(nb[p]) == 1]
    start = min(ends or pix, key=lambda p: p[0] + 0.35 * p[1])   # top-left end, where writing starts
    seen = {start}; path = [start]; stack = [(start, iter(nb[start]))]; last = 0
    while stack:
        q = next((q for q in stack[-1][1] if q not in seen), None)
        if q is None:
            stack.pop()
            if stack: path.append(stack[-1][0])   # going back along a branch is part of the path
            continue
        seen.add(q); path.append(q); stack.append((q, iter(nb[q]))); last = len(path)
    return path[:last]


def stroke_path(mask):
    """mask: bool array of the piece (cropped). Returns (points [[x,y]...], width).
    Separate parts (accents, dots) follow the main stroke, biggest first."""
    m = ndi.binary_closing(mask, iterations=2) | mask
    dt = ndi.distance_transform_edt(m)
    lab, n = ndi.label(skeletonize(m), structure=np.ones((3, 3)))
    comps = []
    for i in range(1, n + 1):
        ys, xs = np.nonzero(lab == i)
        comps.append(set(zip(ys.tolist(), xs.tolist())))
    if not comps:
        h, w = mask.shape
        return [[w / 2, 0], [w / 2, h]], float(max(h, w))
    comps.sort(key=len, reverse=True)
    pts = []
    for c in comps:
        pts += rdp([[float(x), float(y)] for y, x in walk(c)], 1.5)
    return pts, 2 * float(dt.max()) + 6
