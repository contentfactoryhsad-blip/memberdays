#!/usr/bin/env python3
"""
로고 바꾸기 — AE 렌더(logo-work-ae27.aep → aerender) 결과를 빌더용으로. 로고는 스티커 하나처럼 다룬다 (id 'logo', logo: true).

  source/<폴더>/logo/<size>-<k>.mov      로고 하나만 켠 투명 영상 (보이는 시간만, k = 나오는 순서 — 첫 로고 0, 끝 로고 1 …)
  source/<폴더>/logo/manifest.json       [{ size, k, a, b, fps }] — a = 첫 프레임 시각
  source/<폴더>/plate/nologo-<size>.mp4  로고를 끈 바탕 (원 전환·소리 그대로) — Pre KV
  source/<폴더>/plate/nologo-<size>-<k>.mov  로고를 끈 바탕, 로고가 나오는 구간만 (Shorts — ae/logo-prep.jsx) → plate-<size>.mp4 에 끼워 넣는다
  Join Member 는 로고가 opening.mp4 영상 안에 그려져 있어 로고 투명 영상이 없다 (ae/logo-prep-join.jsx — opening 을 같은 색 단색 영상
  logo/opening-red.mp4 로 바꿔 바탕만 렌더) → plate 와 바탕의 차이(하얗게 된 만큼)로 logo/<size>-<k>.mov 를 만든다 (diff_logo)
  (3840x2160 은 1920x1080 으로 줄여 쓴다 — plate 와 같다)

→ public/assets/memberdays/video/<key>/
  empty-<size>.mp4            로고 없는 바탕 (스티커 없는 바탕과 같은 자리 — 바꾸면 이걸 깔고 로고를 얹는다)
  logo/<size>-<k>.webp        프레임마다 로고만 잘라 모은 판
  data.json sizes[size].stickers 에 { id: 'logo#<k>', logo: true, … } (stickers.py 와 같은 꼴) — id 는 사이즈가 달라도 같은 로고
→ public/assets/memberdays/video/_logos/<stem>.png  나라별 로고 — 흰색으로, 여백 잘라서 (source/logo/<hu|th>/…)

  python3 scripts/video/logo.py [pre-kv]   (empty 인코딩은 있으면 건너뛴다 — 다시 하려면 FORCE=1)
"""
import hashlib, json, os, subprocess, sys
from pathlib import Path
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))
from stickers import frames_of, pack, ALPHA_MIN, MIN_PIXELS  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
VID = ROOT / 'public/assets/memberdays/video'
JOBS = [('01-Pre KV/01-Video', 'pre-kv'),
        ('03-Shorts/01-teaser-a', 'teaser-a'), ('03-Shorts/02-teaser-b', 'teaser-b'),
        ('03-Shorts/09-stanbyme2', 'stanbyme2'), ('03-Shorts/10-xboom', 'xboom'), ('03-Shorts/11-cinebeam', 'cinebeam'),
        ('03-Shorts/12-gamingmonitor', 'gamingmonitor'), ('03-Shorts/13-instaview', 'instaview'), ('03-Shorts/14-washingmachine', 'washingmachine')]
# 로고가 그림 한 장 + 투명도로만 나타나고 사라지는 영상 (scripts/video/ae/logo-prep.jsx) — 나라 로고도 프레임마다 원래 로고의 투명도(op)를 따라간다.
# Pre KV 는 글자 조각이 올라오는 움직임이라 op 없이 빌더의 서서히 나타나기를 쓴다
FOLLOW_OPACITY = {k for _, k in JOBS} - {'pre-kv'}
FORCE = os.environ.get('FORCE') == '1'
JOBS.append(('03-Shorts/05-joinmember', 'joinmember'))
FOLLOW_OPACITY.add('joinmember')
JOBS.append(('02-Main KV/01-Video', 'main-kv'))  # 로고 = 움직임 영상 logo-ending*.mov 레이어 (ae/logo-prep.jsx, LOGO_RE)
FOLLOW_OPACITY.add('main-kv')
DIFF_LOGO = {'joinmember'}  # 로고 투명 영상을 plate − 로고 없는 바탕 차이로 만든다
# Promotion — 제품을 바꾸는 칸이 있어 바탕(empty)이 이미 제품 없는 영상이다. 거기서도 로고를 뺀 구간(ae/logo-prep.jsx, builder-empty-ae27.aep)을 끼운다
JOBS.append(('03-Shorts/06-promotion', 'promotion'))
FOLLOW_OPACITY.add('promotion')
# Countdown A·B — Promotion 처럼 제품 칸이 있다. 로고가 시간을 늘이거나 바꾼 프리컴프 안에 있어 ae/logo-prep.jsx 를 LOGO_DEEP=1 로
JOBS += [('03-Shorts/03-countdown-a', 'countdown-a'), ('03-Shorts/04-countdown-b', 'countdown-b')]
FOLLOW_OPACITY |= {'countdown-a', 'countdown-b'}
SPLICE = {k: dict(base='empty/empty-{size}.mp4', seg='nologo-empty') for k in ('promotion', 'countdown-a', 'countdown-b')}
ZOOM_OP = {'main-kv'}  # 첫 로고 — 3D 카메라가 다가간다 (ae/logo-prep.jsx 가 카메라를 켠 채 렌더)
LOGOS = [('hu-1', 'hu/hu_logo_01.png'), ('hu-2', 'hu/hu_logo_02.png'), ('th-1', 'th/th_logo_01.png'), ('th-2', 'th/th_logo_02.png')]


def country_logos():
    out = VID / '_logos'
    out.mkdir(exist_ok=True)
    for stem, rel in LOGOS:
        im = Image.open(ROOT / 'source/logo' / rel).convert('RGBA')
        a = im.getchannel('A')
        im = Image.merge('RGBA', (*[Image.new('L', im.size, 255)] * 3, a)).crop(a.point(lambda v: 255 if v >= ALPHA_MIN else 0).getbbox())
        im.save(out / f'{stem}.png', optimize=True)
        print('  logo', stem, im.size)


def diff_logo(src, m):
    """흰 로고가 바탕에 얹힌 만큼 — plate 와 로고 없는 바탕(nologo-<size>-<k>.mov)의 차이로 흰색 + 알파 로고 영상 (logo/<size>-<k>.mov)"""
    import numpy as np
    RED = np.array([187, 53, 56], np.float32)  # opening.mp4 바탕색 (AE 를 거친 값 — 원본 파일은 174, 37, 55)
    size, k = m['size'], m['k']
    w, h = map(int, size.split('x'))
    nolo = [np.asarray(im.convert('RGB'), dtype=np.float32) for im in frames_of(src / f'plate/nologo-{size}-{k}.mov')]
    n0 = round(m['a'] * m['fps'])
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(src / f'plate/plate-{size}.mp4'), '-vf', f'select=between(n\\,{n0}\\,{n0 + len(nolo) - 1})',
                          '-vsync', '0', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
    plate = np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3).astype(np.float32)
    out = []
    for pf, nf in zip(plate, nolo):
        # 바탕에서 흰색으로 간 비율 — G·B 중 작은 쪽 (빨간 바탕이라 R 은 여유가 작다). 압축 잡음은 지운다
        a = np.minimum((pf[..., 1] - nf[..., 1]) / np.maximum(255 - nf[..., 1], 1), (pf[..., 2] - nf[..., 2]) / np.maximum(255 - nf[..., 2], 1))
        a = np.clip((a - 0.06) / 0.94, 0, 1)
        a[np.abs(nf - RED).max(axis=2) > 12] = 0  # 로고는 opening 의 빨간 바탕 위에만 — 다른 장면이 덮은 자리(압축 잡음)는 0
        rgba = np.dstack([np.full((h, w, 3), 255, np.uint8), (a * 255 + 0.5).astype(np.uint8)])
        out.append(rgba.tobytes())
    dst = src / f'logo/{size}-{k}.mov'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', size, '-r', '30000/1001', '-i', '-', '-c:v', 'qtrle', '-pix_fmt', 'argb', str(dst)],
                   input=b''.join(out), check=True)
    print(f'  diff logo {size}-{k} {len(out)} frames')


def splice_empty(src, size, segs, dst, base=None, seg='nologo'):
    """plate-<size>.mp4 에 로고 구간(nologo-<size>-<k>.mov, a 초부터)을 덮어 로고 없는 바탕 — 구간 밖은 plate 그대로
    (Promotion: 바탕이 제품 없는 empty/empty-<size>.mp4, 구간은 nologo-empty-<size>-<k>.mov — SPLICE)"""
    plate = src / (base.format(size=size) if base else f'plate/plate-{size}.mp4')
    rate = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', str(plate)],
                          capture_output=True, text=True, check=True).stdout.strip().split('/')
    rstr = '/'.join(rate)
    rate = int(rate[0]) / int(rate[1] if len(rate) > 1 else 1)
    dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', str(plate)],
                               capture_output=True, text=True, check=True).stdout.strip())
    args, chain, last = ['-i', str(plate)], [], '0:v'
    for i, m in enumerate(segs, 1):
        args += ['-itsoffset', f'{round(m["a"] * m["fps"]) / rate - 1e-4:.6f}', '-i', str(src / f'plate/{seg}-{size}-{m["k"]}.mov')]
        # 영상 끝까지 가는 구간은 마지막 프레임을 한 장 더 — 아니면 overlay 가 끝 프레임에서 놓쳐 원래 로고가 한 프레임 남았다
        pad = ',tpad=stop_mode=clone:stop=3' if m['b'] >= dur - 2 / rate else ''
        chain.append(f'[{i}:v]setpts=PTS{pad}[s{i}];[{last}][s{i}]overlay=eof_action=pass:repeatlast=0[v{i}]'); last = f'v{i}'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *args, '-filter_complex', ';'.join(chain), '-map', f'[{last}]', '-an', '-c:v', 'libx264', '-crf', '20',
                    '-preset', 'slow', '-pix_fmt', 'yuv420p', '-r', rstr, '-movflags', '+faststart', str(dst)], check=True)


def run(folder, key):
    src = ROOT / 'source' / folder
    out = VID / key
    data = json.loads((out / 'data.json').read_text())
    man = json.loads((src / 'logo/manifest.json').read_text())
    (out / 'logo').mkdir(exist_ok=True)
    s_logos = {}
    for m in man:
        size = '1920x1080' if m['size'] == '3840x2160' else m['size']
        s = data['sizes'].get(size)
        if not s: continue
        half = m['size'] == '3840x2160'
        empty = out / f'empty-{size}.mp4'
        if (FORCE or not empty.exists()) and size not in s_logos and not (src / f'plate/nologo-{m["size"]}.mp4').exists():
            splice_empty(src, m['size'], [q for q in man if q['size'] == m['size']], empty, **SPLICE.get(key, {}))
        elif (FORCE or not empty.exists()) and size not in s_logos:
            vf = ['-vf', 'scale=1920:1080:flags=lanczos'] if half else []
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src / f'plate/nologo-{m["size"]}.mp4'), *vf, '-an', '-c:v', 'libx264', '-crf', '20',
                            '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(empty)], check=True)
        s['empty'] = empty.name
        fps = s['fps']
        f0 = round(m['a'] * fps)
        uniq, idx, frames, alpha, peak = {}, [], [], [], []
        s_logos.setdefault(size, [])
        if key in DIFF_LOGO and (FORCE or not (src / f'logo/{m["size"]}-{m["k"]}.mov').exists()): diff_logo(src, m)
        for im in frames_of(src / f'logo/{m["size"]}-{m["k"]}.mov'):
            if half: im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
            a = im.getchannel('A').point(lambda v: 255 if v >= ALPHA_MIN else 0)
            box = a.getbbox()
            alpha.append(sum(im.getchannel('A').getdata()) if box else 0)
            peak.append(im.getchannel('A').getextrema()[1] / 255 if box else 0)
            if not box or sum(1 for v in a.crop(box).getdata() if v) < MIN_PIXELS:
                frames.append(0); continue
            crop = im.crop(box)
            h = hashlib.md5(crop.tobytes()).hexdigest()
            if h not in uniq: uniq[h] = len(idx); idx.append(crop)
            frames.append([uniq[h], box[0], box[1]])
        while frames and frames[-1] == 0: frames.pop()
        lead = 0
        while lead < len(frames) and frames[lead] == 0: lead += 1
        frames = frames[lead:]
        alpha = alpha[lead:lead + len(frames)]
        peak = peak[lead:lead + len(frames)]
        if not frames: print(f'  {size} logo never on screen'); continue
        sheet, at = pack(idx)
        sheet.save(out / 'logo' / f'{size}-{m["k"]}.webp', 'WEBP', quality=85, alpha_quality=90, method=6)
        st = {'id': f'logo#{m["k"]}', 'n': m['k'] + 1, 'z': -1, 'name': 'Logo', 'logo': True, 'f0': f0 + lead, 'sheet': f'logo/{size}-{m["k"]}.webp',
              'frames': [0 if f == 0 else [at[f[0]][0], at[f[0]][1], idx[f[0]].size[0], idx[f[0]].size[1], f[1], f[2]] for f in frames]}
        # 원래 로고 색 — 흰색이 아니면(Countdown 끝 로고·B 아래 로고는 빨강) 나라 로고(흰색)를 이 색으로 칠한다
        px = [p for c in idx for p in c.getdata() if p[3] > 200]
        if px:
            col = [round(sum(p[i] for p in px) / len(px)) for i in range(3)]
            if min(col) < 200: st['tint'] = '#%02x%02x%02x' % tuple(col)
        if key in FOLLOW_OPACITY and max(alpha) > 0: st['op'] = [round(min(1, v / max(alpha)), 3) for v in alpha]
        if key in ZOOM_OP and max(alpha) > 0:
            # 카메라가 다가가 로고가 커지고 화면 밖으로 잘리면 알파 합으로는 투명도를 못 잰다 —
            # 다 나타날 때까지(알파 합이 처음 가장 큰 무렵)는 알파 합, 그 뒤는 가장 진한 픽셀 (레이어 투명도)
            # 다 나타난 무렵 = 크기가 3프레임 넘게 그대로인 마지막 구간의 끝 (그 뒤로는 카메라가 다가가 프레임마다 커진다)
            sz = [f and idx[f[0]].size for f in frames]
            same = lambda a, b: a and b and abs(a[0] - b[0]) <= 3 and abs(a[1] - b[1]) <= 3
            k, run = alpha.index(max(alpha)), 0
            for i in range(1, len(sz)):
                run = run + 1 if same(sz[i], sz[i - 1]) else 0
                if run >= 2: k = i
            st['op'] = [round(min(1, v / alpha[k]), 3) if i <= k else round(peak[i], 3) for i, v in enumerate(alpha)]
        s_logos[size].append(st)
        print(f'  {size} logo {len(frames)} frames {len(idx)} unique  sheet {sheet.size}  {st["f0"] / fps:.2f}s')
    for size, lst in s_logos.items():
        s = data['sizes'][size]
        s['stickers'] = [q for q in s.get('stickers', []) if not q.get('logo')] + lst
    (out / 'data.json').write_text(json.dumps(data, ensure_ascii=False, indent=1))
    print(key, 'done')


if __name__ == '__main__':
    country_logos()
    for folder, key in JOBS:
        if len(sys.argv) < 2 or key in sys.argv[1:]: run(folder, key)
