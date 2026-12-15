# 영상 타입 data.json 만들기 v2 — 사이즈마다 AE 문구 시간(하위 컴프 포함)을 따로 계산하고,
# 원본·문구없는 영상 diff 로 줄 자리를 잰다. 여러 줄 문구(\r)는 줄 간격(lh)까지 잰다.
# 사용: python3 build-video3.py <config.json>
# v3: KV 용 — compFolder(final) 컴프, 영상 크기는 사이즈 이름에서(Pre KV 1920 은 컴프가 4K), **굵게** 굵기(bold)
import json, re, subprocess, sys
import numpy as np
from PIL import ImageFont
sys.path.insert(0, '/private/tmp/claude-501/s/953090049543/scratchpad/ae')
from flatten import flat

cfg = json.load(open(sys.argv[1]))
ROOT = cfg['root']
FONTS = f'{ROOT}/public/fonts'
FN = {300: 'Light', 400: 'Regular', 600: 'Semibold', 700: 'Bold'}
def weight(f):
    return 300 if 'Light' in f else 600 if re.search('Semi[bB]old', f) else 700 if 'Bold' in f else 400
d = json.load(open(cfg['inspect']))

def frame(path, t, w, h):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t:.3f}', '-i', path, '-frames:v', '1', '-vf', f'scale={w}:{h}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(b, np.uint8).reshape(h, w, 3).astype(int)

BOLD = 600
def runs(text, w):
    parts = re.split(r'(\*\*[^*]+\*\*)', text)
    return [(p[2:-2], BOLD) if p.startswith('**') else (p, w) for p in parts if p]

FAM = 'headline'
def ink(text, w, px):  # 한 줄: 폭, 위로 솟은 높이
    x = 0; top = 0
    for s, ww in runs(text, w):
        f = ImageFont.truetype(f'{FONTS}/LGEITextTTF-{FN[ww]}.ttf' if FAM == 'text' else f'{FONTS}/LGEIHeadlineTTF-{FN[ww]}.ttf', 1000)
        l, t, r, b = f.getbbox(s, anchor='ls'); top = min(top, t)
        x += f.getlength(s)
    return x * px / 1000, -top * px / 1000

def bands_at(orig, plate, t, w, h, y0=0, y1=None, xw=None):
    fo = frame(orig, t, w, h)
    mag = np.abs(fo - frame(plate, t, w, h)).sum(2)
    diff = mag > cfg.get('thr', 90)
    bands_at.last = (fo, mag)
    if y1 is not None: diff[:y0] = False; diff[y1:] = False
    if xw: diff[:, :xw[0]] = False; diff[:, xw[1]:] = False
    rows = np.where(diff.sum(1) > 2)[0]
    bands = []
    for r in rows:
        if bands and r - bands[-1][1] <= cfg.get('gap', 10): bands[-1][1] = r
        else: bands.append([r, r])
    return diff, [bd for bd in bands if bd[1] - bd[0] > 10]

out = {'id': cfg['key'], 'label': cfg['label'], 'fade': 0.25, 'scenes': cfg['scenes'], 'sizes': {}}
if cfg.get('thin') is not None: out['thin'] = cfg['thin']  # 글자 가장자리 깎기 (videoMode.js fillTextThin)
warn = []
for size in cfg['sizes']:
    if cfg.get('compFolder'):
        comp = next(c for c in d['comps'] if c['folder'] == cfg['compFolder'] and c['name'].endswith(size))
    else:
        comp = next(c for c in d['comps'] if '(modify)' in c['name'] and f"{c['w']}x{c['h']}" == size)
    w, h = map(int, size.split('x'))
    texts = flat(d, comp['name'])
    import os
    orig = cfg['orig'].format(size=size)
    if not os.path.exists(orig): orig = cfg['orig'].format(size=size.replace('x', '×'))
    plate = cfg['plate'].format(size=size)
    blocks = []
    for g in cfg['groups']:
        lines = []
        for ln in g['lines']:
            cands = [t for t in texts if t['text'].replace('\r', '\n').startswith(ln['match'])]
            cands = [t for t in cands if t['tIn'] >= ln.get('after', -1)] or cands
            if not cands: warn.append(f'{size} no layer for {ln["match"]!r}'); continue
            t = sorted(cands, key=lambda x: x['tIn'])[ln.get('nth', 0)]
            lines.append((ln, t))
        if not lines: continue
        tIn = max(t['tIn'] for _, t in lines); tOut = min(t['tOut'] for _, t in lines)
        at = g.get('at', {}).get(size) if isinstance(g.get('at'), dict) else g.get('at')
        if at is None: at = tIn + (tOut - tIn) * g.get('frac', 0.65)
        if g.get('skip') and size in g['skip']: continue
        diff, bands = bands_at(orig, plate, at, w, h, *(g.get('band', {}).get(size, [0, None])), xw=g.get('xband', {}).get(size))
        need = sum(len([x for x in (ln.get('textBySize', {}).get(size) or ln.get('text') or t['text'].replace('\r', '\n')).strip('\n ').split('\n') if x.strip()]) for ln, t in lines)
        if len(bands) != need: warn.append(f'{size} {g["scene"]} at {at:.2f}: bands {len(bands)} != lines {need} {bands}')
        bi = 0
        for ln, t in lines:
            text = (ln.get('textBySize', {}).get(size) or ln.get('text') or t['text'].replace('\r', '\n')).strip('\n ').replace(' \n', '\n')
            wt = ln.get('weight') or weight(t['font'])  # weight: AE 글꼴 정보가 화면과 다를 때 (Pre KV 엔딩은 화면상 Headline Regular)
            FAM = 'headline'; BOLD = ln.get('bold', 600)
            globals().update(FAM=FAM, BOLD=BOLD)
            rows = text.split('\n')
            nonempty = [i for i, r in enumerate(rows) if r.strip()]
            my = bands[bi:bi + len(nonempty)]; bi += len(nonempty)
            if len(my) < len(nonempty): continue
            # 가장 넓은 줄로 글자 크기
            boxes = []
            for bd in my:
                cols = np.where(diff[bd[0]:bd[1] + 1].sum(0) > 0)[0]
                boxes.append([int(cols.min()), int(bd[0]), int(cols.max() - cols.min() + 1), int(bd[1] - bd[0] + 1)])
            k = max(range(len(nonempty)), key=lambda i: boxes[i][2])
            wid, _ = ink(rows[nonempty[k]], wt, 1000)
            px = boxes[k][2] / wid * 1000
            exp = t['size'] * t['scale'] / 100 * 0.985 * cfg.get('aeScale', {}).get(size, 1)
            if abs(px - exp) / exp > 0.08: warn.append(f'{size} {ln["id"]}: px {px:.1f} vs AE {exp:.1f}')
            _, asc = ink(rows[nonempty[0]], wt, px)
            cx = boxes[k][0] + boxes[k][2] / 2
            lh = None
            if len(nonempty) > 1:
                lh = round((boxes[-1][1] + ink(rows[nonempty[-1]], wt, px)[1] - boxes[0][1] - asc) / (nonempty[-1] - nonempty[0]) / px, 3)
            b = dict(id=ln['id'], scene=g['scene'], text=text, weight=wt, px=round(px, 1), cx=round(cx, 1), baseline=round(boxes[0][1] + asc, 1),
                     tIn=round(t['tIn'] + ln.get('tInAdd', 0), 3), tOut=round(t['tOut'], 3))
            win = g.get('win', {}).get(size)  # 실제로 보이는 구간 (원본·문구없는 영상 diff 로 잰 값) — 레이어 시간보다 우선
            if win: b['tIn'], b['tOut'] = win
            until = ln.get('until') or g.get('until')
            if until:
                u = [x for x in texts if x['text'].startswith(until)]
                if u: b['tOut'] = round(min(x['tIn'] for x in u), 3)
            if lh: b['lh'] = lh
            an = ln.get('anim') or g.get('anim')  # 문구 효과 (videoMode.js paintBlock) — 원본 프레임을 보고 고른 값
            if an: b['anim'] = an
            # 여러 줄 정렬 — AE 단락 정렬 (7413 왼쪽 · 7414 오른쪽 · 7415 가운데). ax = 정렬 기준 x (왼쪽 끝 또는 오른쪽 끝)
            al = ln.get('alignBySize', {}).get(size) or {7413: 'left', 7414: 'right'}.get(t.get('just'))
            if al and len(nonempty) > 1:
                b['align'] = al
                b['ax'] = round(min(bx[0] for bx in boxes), 1) if al == 'left' else round(max(bx[0] + bx[2] for bx in boxes), 1)
            if BOLD != 600: b['bold'] = BOLD
            # 글자색 — AE 값이 아니라 원본 영상의 글자 픽셀에서 (효과로 색이 바뀌는 경우가 있다)
            fo, mag = bands_at.last
            y0, y1 = my[0][0], my[-1][1] + 1
            m = mag[y0:y1]; px_ = fo[y0:y1][m >= np.percentile(m[m > cfg.get('thr', 90)], 70)] if (m > cfg.get('thr', 90)).any() else None
            if px_ is not None and len(px_):
                col = np.median(px_, 0)
                if col.min() < 225: b['color'] = '#%02X%02X%02X' % tuple(int(v) for v in col)
            blocks.append(b)
            print(f"{size} {ln['id']:10} px={px:5.1f}(AE {exp:5.1f}) cx={cx:6.1f} base={b['baseline']:6.1f} lh={lh} {b['tIn']}-{b['tOut']} {text!r}")
    blocks += cfg.get('extra', {}).get(size, [])  # 측정으로 못 만드는 블록 (Main KV 숫자 굴리기 — measure-counter.py 로 잰 값)
    out['sizes'][size] = dict(w=w, h=h, dur=round(comp['dur'], 3), fps=round(comp['fps'], 3), plate=f'plate-{size}.mp4', poster=f'poster-{size}.jpg', blocks=blocks)
json.dump(out, open(cfg['out'], 'w'), indent=1, ensure_ascii=False)
print('WARN' if warn else 'clean'); [print('  !', x) for x in warn]
