#!/usr/bin/env python3
"""
로고 바꾸기 — AE 렌더(logo-work-ae27.aep → aerender) 결과를 빌더용으로. 로고는 스티커 하나처럼 다룬다 (id 'logo', logo: true).

  source/<폴더>/logo/<size>-<k>.mov      로고 하나만 켠 투명 영상 (보이는 시간만, k = 나오는 순서 — 첫 로고 0, 끝 로고 1 …)
  source/<폴더>/logo/manifest.json       [{ size, k, a, b, fps }] — a = 첫 프레임 시각
  source/<폴더>/plate/nologo-<size>.mp4  로고를 끈 바탕 (원 전환·소리 그대로)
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
JOBS = [('01-Pre KV/01-Video', 'pre-kv')]
FORCE = os.environ.get('FORCE') == '1'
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
        if (FORCE or not empty.exists()) and size not in s_logos:
            vf = ['-vf', 'scale=1920:1080:flags=lanczos'] if half else []
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src / f'plate/nologo-{m["size"]}.mp4'), *vf, '-an', '-c:v', 'libx264', '-crf', '20',
                            '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(empty)], check=True)
        s['empty'] = empty.name
        fps = s['fps']
        f0 = round(m['a'] * fps)
        uniq, idx, frames = {}, [], []
        s_logos.setdefault(size, [])
        for im in frames_of(src / f'logo/{m["size"]}-{m["k"]}.mov'):
            if half: im = im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
            a = im.getchannel('A').point(lambda v: 255 if v >= ALPHA_MIN else 0)
            box = a.getbbox()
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
        if not frames: print(f'  {size} logo never on screen'); continue
        sheet, at = pack(idx)
        sheet.save(out / 'logo' / f'{size}-{m["k"]}.webp', 'WEBP', quality=85, alpha_quality=90, method=6)
        st = {'id': f'logo#{m["k"]}', 'n': m['k'] + 1, 'z': -1, 'name': 'Logo', 'logo': True, 'f0': f0 + lead, 'sheet': f'logo/{size}-{m["k"]}.webp',
              'frames': [0 if f == 0 else [at[f[0]][0], at[f[0]][1], idx[f[0]].size[0], idx[f[0]].size[1], f[1], f[2]] for f in frames]}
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
