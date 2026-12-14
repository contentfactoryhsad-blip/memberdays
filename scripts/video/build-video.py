# 영상 타입 하나의 data.json 만들기: AE 텍스트 정보(inspect json) + 원본·문구없는 영상 비교로 글자 자리 재기
# 사용: python3 build-video.py <config.json>
import json, re, subprocess, sys
import numpy as np
from PIL import ImageFont

cfg = json.load(open(sys.argv[1]))
ROOT = cfg['root']
FONTS = f'{ROOT}/public/fonts'
FN = {300: 'Light', 400: 'Regular', 600: 'Semibold'}
WEIGHT = lambda f: 300 if 'Light' in f else 600 if 'Semibold' in f or 'SemiBold' in f else 700 if 'Bold' in f else 400
d = json.load(open(cfg['inspect']))
C = {c['name'].strip(): c for c in d['comps']}

def frame(path, t, w, h):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t:.3f}', '-i', path, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(b, np.uint8).reshape(h, w, 3).astype(int)

def runs(text, w):
    parts = re.split(r'(\*\*[^*]+\*\*)', text)
    return [(p[2:-2], 600) if p.startswith('**') else (p, w) for p in parts if p]

def ink(text, w, px):
    x = 0; top = 0
    for s, ww in runs(text, w):
        f = ImageFont.truetype(f'{FONTS}/LGEIHeadlineTTF-{FN[ww]}.ttf', 1000)
        l, t, r, b = f.getbbox(s, anchor='ls'); top = min(top, t)
        x += f.getlength(s)
    return x * px / 1000, -top * px / 1000

out = {'id': cfg['key'], 'label': cfg['label'], 'fade': 0.25, 'scenes': cfg['scenes'], 'sizes': {}}
for size in cfg['sizes']:
    comp = C[cfg['comp'].format(size=size)]
    w, h = comp['w'], comp['h']
    orig = cfg['orig'].format(size=size.replace('x', '×'))
    plate = cfg['plate'].format(size=size)
    blocks = []
    for g in cfg['groups']:  # 같은 때 보이는 줄 묶음 — 그 때(at) 한 번에 diff 를 재서 위에서부터 줄을 짝짓는다
        diff = np.abs(frame(orig, g['at'], w, h) - frame(plate, g['at'], w, h)).sum(2) > 90
        rows = np.where(diff.sum(1) > 2)[0]
        bands = []
        for r in rows:
            if bands and r - bands[-1][1] <= 12: bands[-1][1] = r
            else: bands.append([r, r])
        bands = [bd for bd in bands if bd[1] - bd[0] > 12]
        if len(bands) != len(g['lines']):
            print('!! band mismatch', size, g['at'], bands, [l['id'] for l in g['lines']])
        for line, bd in zip(g['lines'], bands):
            cols = np.where(diff[bd[0]:bd[1] + 1].sum(0) > 0)[0]
            box = [int(cols.min()), int(bd[0]), int(cols.max() - cols.min() + 1), int(bd[1] - bd[0] + 1)]
            L = next(l for l in comp['layers'] if 'text' in l and l['name'].strip().startswith(line['layer']))
            wt = WEIGHT(L['font'])
            text = line.get('text', L['text'].strip())
            wid, _ = ink(text, wt, 1000)
            px = box[2] / wid * 1000
            _, asc = ink(text, wt, px)
            blocks.append(dict(id=line['id'], scene=g['scene'], text=text, weight=min(wt, 600), px=round(px, 1),
                               cx=round(box[0] + box[2] / 2, 1), baseline=round(box[1] + asc, 1),
                               tIn=round(line.get('tIn', L['in']), 3), tOut=round(line.get('tOut', L['out']), 3)))
            print(f"{size} {line['id']:8} box={box} px={px:.1f} {blocks[-1]['tIn']}-{blocks[-1]['tOut']} {text!r}")
    out['sizes'][size] = dict(w=w, h=h, dur=round(comp['dur'], 3), fps=round(comp['fps'], 3), plate=f'plate-{size}.mp4', poster=f'poster-{size}.jpg', blocks=blocks)
json.dump(out, open(cfg['out'], 'w'), indent=1, ensure_ascii=False)
print('wrote', cfg['out'])
