"""Country-logo letter-rise animation -> builder.

1) source/_logo-anim/<code>.mov (AE render, scripts/video/ae/logo-anim-build.jsx)
   -> public/.../video/_logos/anim/<code>.webp (frame sheet) + anim.json
2) For every logo sticker whose original logo plays the LG Member Days letter
   rise, find the video frame where that animation starts (match its per-frame
   opacity to the master's) and store it as st['anim'] in data.json.

python3 scripts/video/logo_anim.py [video keys...]   (default: pre-kv joinmember main-kv)
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
VID = ROOT / 'public/assets/memberdays/video'
SRC = ROOT / 'source/_logo-anim'
OPENING = ROOT / 'source/03-Shorts/05-joinmember/AE/2603-md-social-shorts-joinmember/footage/src/mp4/opening.mp4'
CODES = ['hu-1', 'hu-2', 'th-1', 'th-2']
MAXW = 1100       # logo width in the sheet (px)
PAD_X = 24        # same as logo-anim-build.jsx
MATCH = 0.07      # max mean opacity error to accept a logo as the letter-rise one


def frames_of(path, w, h, scale=None):
    vf = ['format=rgba'] + ([f'scale={scale[0]}:{scale[1]}:flags=area'] if scale else [])
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-vf', ','.join(vf), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'],
                         capture_output=True, check=True).stdout
    W, H = scale or (w, h)
    return np.frombuffer(raw, np.uint8).reshape(-1, H, W, 4)


def probe(path):
    o = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', str(path)],
                       capture_output=True, text=True, check=True).stdout.strip().split(',')
    return int(o[0]), int(o[1])


def build_sheets():
    man = json.load(open(SRC / 'manifest.json'))
    out = VID / '_logos/anim'; out.mkdir(parents=True, exist_ok=True)
    meta = {}
    for code in CODES:
        m = man[code]
        W, H = probe(SRC / f'{code}.mov')
        s = min(1.0, MAXW / m['w'])
        sw, sh = round(W * s / 2) * 2, round(H * s / 2) * 2
        F = frames_of(SRC / f'{code}.mov', W, H, (sw, sh))
        last = F[-1].astype(np.int16)
        n = len(F)
        while n > 1 and np.abs(F[n - 2].astype(np.int16) - last).max() <= 2:
            n -= 1                      # trailing frames = the logo at rest (builder draws the still)
        crops = []
        for i in range(n):
            a = F[i][..., 3]
            ys, xs = np.where(a > 0)
            if len(ys) == 0:
                crops.append(None); continue
            x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
            crops.append((F[i][y0:y1, x0:x1], int(x0), int(y0)))
        # pack in rows, sheet width <= 4096
        SW = 4096; x = y = rowh = 0; place = []
        for c in crops:
            if c is None: place.append(None); continue
            h, w = c[0].shape[:2]
            if x + w > SW: x = 0; y += rowh + 2; rowh = 0
            place.append((x, y)); x += w + 2; rowh = max(rowh, h)
        sheet = Image.new('RGBA', (SW, y + rowh), (0, 0, 0, 0))
        frames = []
        for c, p in zip(crops, place):
            if c is None: frames.append(None); continue
            sheet.paste(Image.fromarray(c[0]), p)
            h, w = c[0].shape[:2]
            frames.append([p[0], p[1], w, h, c[1], c[2]])
        bb = sheet.getbbox(); sheet = sheet.crop((0, 0, bb[2], bb[3]))
        sheet.save(out / f'{code}.webp', 'WEBP', quality=88, alpha_quality=92, method=6)
        meta[code] = dict(fps=30, w=sw, h=sh, k=sw / W, padX=PAD_X, padTop=m['pad'], lw=m['w'], lh=m['h'], frames=frames)
        print(f'{code}: {n} frames, sheet {sheet.size}, {(out / f"{code}.webp").stat().st_size // 1024} KB')
    json.dump(meta, open(out / 'anim.json', 'w'), separators=(',', ':'))


def ref_curve():
    W, H = probe(OPENING)
    F = frames_of(OPENING, W, H)
    A = np.clip((F[..., 1].astype(np.float32) - 37) / 218, 0, 1)   # white logo on red (G=37)
    tot = A.reshape(len(A), -1).sum(1)
    return tot / tot[-1]


def sticker_curve(key, st):
    im = np.asarray(Image.open(VID / key / st['sheet']).convert('RGBA'))[..., 3].astype(np.float32)
    c = []
    for fr in st['frames']:
        if not fr or (len(fr) > 6 and fr[6] == -1): c.append(0.0); continue
        sx, sy, w, h = fr[:4]
        c.append(float(im[sy:sy + h, sx:sx + w].sum()))
    c = np.array(c)
    return c / max(c.max(), 1)


def align(keys):
    ref = ref_curve()
    K = int(np.argmax(ref >= 0.995)) + 4          # rising part of the master
    for key in keys:
        p = VID / key / 'data.json'
        d = json.load(open(p))
        for size, sd in d['sizes'].items():
            for st in sd.get('stickers', []):
                if not st.get('logo'): continue
                c = np.array(st['op']) if st.get('op') else sticker_curve(key, st)  # op 가 있으면 (Main KV — 카메라로 커지는 만큼 뺀 값) 그것으로
                best = (9, 0)
                for dd in range(-K, len(c)):
                    i = np.arange(K) + dd
                    v = np.where((i >= 0) & (i < len(c)), c[np.clip(i, 0, len(c) - 1)], 0.0)
                    e = float(np.abs(v - ref[:K]).mean())
                    if e < best[0]: best = (e, dd)
                e, dd = best
                if e < MATCH:
                    st['anim'] = st['f0'] + dd
                else:
                    st.pop('anim', None)
                print(f'  {key} {size} {st["id"]}: err {e:.3f} -> ' + (f'anim at frame {st["f0"] + dd} ({(st["f0"] + dd) / sd["fps"]:.2f}s)' if e < MATCH else 'no letter rise'))
        json.dump(d, open(p, 'w'), indent=1, ensure_ascii=False)


def visibility(keys):
    """Logo layers can be covered by a later scene (Main KV first logo: the layer runs to 3s, the shot cuts away at 1.1s).
    The logo-only render cannot show that, so measure it: how much plate differs from the logo-free empty inside the logo box,
    relative to when the logo is fully shown. op becomes min(op, that)."""
    for key in keys:
        p = VID / key / 'data.json'
        d = json.load(open(p))
        for size, sd in d['sizes'].items():
            W, H = sd['w'], sd['h']
            for st in sd.get('stickers', []):
                if not st.get('logo') or 'op' not in st or not sd.get('empty'): continue
                a, n = st['f0'], len(st['frames'])
                def rd(f):
                    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(VID / key / f), '-vf', f'select=between(n\\,{a}\\,{a + n - 1})', '-vsync', '0',
                                          '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], capture_output=True, check=True).stdout
                    return np.frombuffer(raw, np.uint8).reshape(-1, H, W).astype(np.float32)
                P, E = rd(sd['plate']), rd(sd['empty'])
                diff = []
                for i, fr in enumerate(st['frames']):
                    if not fr or i >= len(P) or i >= len(E): diff.append(0.0); continue
                    w, h, x, y = fr[2:6]
                    diff.append(float(np.abs(P[i, y:y + h, x:x + w] - E[i, y:y + h, x:x + w]).mean()))
                diff = np.array(diff); op = np.array(st['op'])
                full = np.median(diff[op > 0.95]) if (op > 0.95).any() else diff.max()
                vis = np.clip((diff - 1.5) / max(full - 1.5, 1e-3) * 1.15, 0, 1)
                new = np.minimum(op, np.where(op > 0.95, vis, 1))   # only cut where the layer itself is fully on
                cut = int((new < op - 0.2).sum())
                st['op'] = [round(float(v), 3) for v in new]
                print(f'  {key} {size} {st["id"]}: {cut} frames hidden by the scene above')
        json.dump(d, open(p, 'w'), indent=1, ensure_ascii=False)


if __name__ == '__main__':
    keys = sys.argv[1:] or ['pre-kv', 'joinmember', 'main-kv']
    build_sheets()
    align(keys)
    visibility(keys)
