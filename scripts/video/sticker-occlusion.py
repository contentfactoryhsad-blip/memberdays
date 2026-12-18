#!/usr/bin/env python3
"""
스티커 가림 — 스티커는 하나씩 따로 렌더해서, 원래 영상에선 위 레이어(사진 카드 등)에 가려진 프레임도 온전히 보인다.
plate(원래 영상)와 empty(스티커 뺀 영상)를 비교해 프레임마다 실제로 보이는 부분을 찾는다.

data.json sizes[size].stickers[].frames[i] 뒤에 붙는다:
  [..., -1]          그 프레임엔 가려져 안 보임
  [..., osx, osy]    일부만 보임 — 가린 모습은 stickers/<sheet>-occ.webp 의 (osx, osy) (크기는 같다)
  (없으면 다 보임)
st.occ = 'stickers/<size>-<k>-occ.webp' (일부만 보이는 프레임이 있을 때)

  python3 scripts/video/sticker-occlusion.py [benefits benefits-b]   (stickers.py 다음에)
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[2]
VID = ROOT / 'public/assets/memberdays/video'
SHEET_W = 2048


def reader(path, w, h):
    p = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE)
    n = w * h * 3
    while True:
        b = p.stdout.read(n)
        if len(b) < n: break
        yield np.frombuffer(b, np.uint8).reshape(h, w, 3)


def pack(crops):
    x = y = row = 0
    at = []
    for im in crops:
        w, h = im.size
        if x + w > SHEET_W: x, y, row = 0, y + row + 1, 0
        at.append((x, y)); x += w + 1; row = max(row, h)
    sheet = Image.new('RGBA', (max(1, min(SHEET_W, max((a[0] + c.size[0] for a, c in zip(at, crops)), default=1))), y + row + 1), (0, 0, 0, 0))
    for im, (sx, sy) in zip(crops, at): sheet.paste(im, (sx, sy))
    return sheet, at


def visibility(C, B, a, P):
    """C: 이 스티커까지 얹은 그림 · B: 이 스티커만 뺀 그림 · a: 이 스티커 알파 (h,w) · P: 원래 영상 → 보이는 정도 (h,w) 0..1"""
    exp = np.abs(C - B).sum(2)
    obs = np.abs(P - B).sum(2)
    rel = (exp > 45) & (a > 0.5)
    v = np.clip(obs / np.maximum(exp, 1), 0, 1)
    m0 = gaussian_filter(np.where(rel, v, 0.0), 5)
    wt = gaussian_filter(rel.astype(float), 5)
    m = np.where(wt > 0.02, np.clip((m0 / np.maximum(wt, 1e-6) - 0.3) / 0.4, 0, 1), np.nan)
    # 판단할 수 없는 자리(다른 스티커 밑·같은 색 바탕 위)는 이 스티커가 보이는 정도로 채운다 — 1 로 두면 가려진 스티커가 흐릿하게 비쳤다
    known = ~np.isnan(m)
    fill = float(m[known & rel].mean()) if (known & rel).any() else 1.0
    return np.where(known, m, fill), rel


def scene(E, live, box, skip, masks):
    """box 안을 빈 영상 + 스티커들(아래부터)로 — skip 은 빼고, masks[id] 가 있으면 가린 모습으로"""
    X0, Y0, X1, Y1 = box
    R = E[Y0:Y1, X0:X1].astype(float).copy()
    for st, fr, S in live:  # 아래(z 큰 것)부터
        if st['id'] == skip: continue
        sx, sy, w, h, x, y = fr[:6]
        x0, y0, x1, y1 = max(X0, x), max(Y0, y), min(X1, x + w), min(Y1, y + h)
        if x1 <= x0 or y1 <= y0: continue
        Sc = S[y0 - y:y1 - y, x0 - x:x1 - x]
        a = Sc[..., 3:4] / 255.0
        m = masks.get(st['id'])
        if m is not None: a = a * m[y0 - y:y1 - y, x0 - x:x1 - x, None]
        R[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0] = a * Sc[..., :3] + (1 - a) * R[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0]
    return R


def run(key):
    out = VID / key
    data = json.loads((out / 'data.json').read_text())
    for size, s in data['sizes'].items():
        W, H = map(int, size.split('x'))
        sts = s.get('stickers') or []
        sheets = {st['id']: np.asarray(Image.open(out / st['sheet']).convert('RGBA')).astype(float) for st in sts}
        occ = {st['id']: [] for st in sts}  # (i, crop)
        for st in sts:  # 지난번 결과 지우기
            st['frames'] = [f[:6] if f else 0 for f in st['frames']]; st.pop('occ', None)
        hid = part = tot = 0
        for f, (P, E) in enumerate(zip(reader(out / s['plate'] if 'plate' in s else out / f'plate-{size}.mp4', W, H), reader(out / s['empty'], W, H))):
            live = []
            for st in sts:
                i = f - st['f0']
                if 0 <= i < len(st['frames']) and st['frames'][i]:
                    fr = st['frames'][i]; sx, sy, w, h = fr[:4]
                    live.append((st, fr, sheets[st['id']][sy:sy + h, sx:sx + w]))
            live.sort(key=lambda q: -q[0]['z'])
            masks = {}
            # 두 번 — 처음엔 다른 스티커를 온전히, 다음엔 처음에 찾은 가린 모습으로 (가려진 스티커가 다른 스티커를 보이는 것처럼 만들지 않게)
            rels = {}
            for rnd in range(2):
                nm = {}
                for st, fr, S in live:
                    sx, sy, w, h, x, y = fr[:6]
                    x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
                    if x1 <= x0 or y1 <= y0: continue
                    box = (x0, y0, x1, y1)
                    B = scene(E, live, box, st['id'], masks)
                    C = scene(E, live, box, None, {**masks, st['id']: None} if st['id'] in masks else masks)
                    m = np.ones((h, w)); r = np.zeros((h, w), bool)
                    m[y0 - y:y1 - y, x0 - x:x1 - x], r[y0 - y:y1 - y, x0 - x:x1 - x] = visibility(C, B, S[y0 - y:y1 - y, x0 - x:x1 - x, 3] / 255.0, P[y0:y1, x0:x1].astype(float))
                    nm[st['id']] = m; rels[st['id']] = r
                masks = nm
            for st, fr, S in live:
                if st['id'] not in masks: continue
                m, a, r = masks[st['id']], S[..., 3], rels[st['id']]
                # 보이는 정도는 판단할 수 있는 픽셀로만 — 다른 스티커 밑·같은 색 바탕 위는 알 수 없다
                v = (m * a * r).sum() / (a * r).sum() if (a * r).sum() > 0.05 * max(a.sum(), 1) else (m * a).sum() / max(a.sum(), 1)
                i = f - st['f0']
                tot += 1
                if v < 0.15: st['frames'][i].append(-1); hid += 1
                elif v < 0.97:
                    o = S.copy(); o[..., 3] = a * m
                    occ[st['id']].append((i, Image.fromarray(o.astype(np.uint8)))); part += 1
        for st in sts:
            lst = occ[st['id']]
            if not lst: continue
            sheet, at = pack([c for _, c in lst])
            name = st['sheet'].replace('.webp', '-occ.webp')
            sheet.save(out / name, 'WEBP', quality=80, alpha_quality=80, method=6)
            st['occ'] = name
            for (i, _), (ox, oy) in zip(lst, at): st['frames'][i] += [ox, oy]
        print(f'{key} {size}: frames {tot}, hidden {hid}, partly {part}')
    (out / 'data.json').write_text(json.dumps(data, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    for key in (sys.argv[1:] or ['benefits', 'benefits-b']): run(key)
