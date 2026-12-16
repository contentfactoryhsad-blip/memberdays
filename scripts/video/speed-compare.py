import json, subprocess, sys, numpy as np
from PIL import Image
S = sys.argv[1]; C = json.load(open(sys.argv[2]))
js = lambda t: (repr(t)[:-2] if repr(t).endswith('.0') else repr(t))
def fr(p, t, W, H):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t:.3f}', '-i', p, '-frames:v', '1', '-vf', f'scale={W}:{H}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(b, np.uint8).reshape(H, W, 3).astype(int)
for c in C:
    W, H = map(int, c['size'].split('x'))
    D = json.load(open(f"public/assets/memberdays/video/{c['key']}/data.json"))
    b = [x for x in D['sizes'][c['size']]['blocks'] if x['id'] == c['block']][0]
    n = b['text'].count('\n') + 1; px = b['px']
    y0 = int(b['baseline'] - px * 1.2); y1 = int(b['baseline'] + px * ((b.get('lh') or 1.2) * (n - 1) + 0.5))
    if 'xr' in c: x0, x1 = c['xr']
    else: x0, x1 = 0, W
    fps = 30000 / 1001; ts = []; t = c['t0']
    while t <= c['t1'] + 1e-6: ts.append(round(t, 3)); t += 1 / fps
    O = []; B = []
    for t in ts:
        p = fr(c['plate'], t, W, H)[y0:y1, x0:x1]; o = fr(c['src'], t, W, H)[y0:y1, x0:x1]
        bi = np.array(Image.open(f"{S}/vchk/sp-{c['key']}-{c['size']}-{js(t)}.jpg").convert('RGB').resize((W, H)), int)[y0:y1, x0:x1]
        O.append(((np.abs(o - p).sum(2)) > 90).sum()); B.append(((np.abs(bi - p).sum(2)) > 90).sum())
    fo, fb = max(O[-3:]) or 1, max(B[-3:]) or 1
    O = [min(1, v / fo) for v in O]; B = [min(1, v / fb) for v in B]
    cross = lambda a, th: next((t for t, v in zip(ts, a) if v >= th), None)
    print(c['name'])
    print('   원본', ' '.join(f'{v*100:3.0f}' for v in O))
    print('   빌더', ' '.join(f'{v*100:3.0f}' for v in B))
    print('   ' + '  '.join(f"{int(th*100)}%: {('%+.2f' % (cross(B, th) - cross(O, th))) if cross(B, th) and cross(O, th) else '-'}s" for th in (0.1, 0.5, 0.9)))
