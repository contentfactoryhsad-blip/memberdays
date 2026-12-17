#!/usr/bin/env python3
"""
Benefits A/B 스티커 — AE 렌더(ae/sticker-prep.jsx → aerender) 결과를 빌더용으로.

  source/03-Shorts/<폴더>/stickers/<size>-<k>.mov   스티커 하나만 켠 투명 영상 (보이는 시간만)
  source/03-Shorts/<폴더>/stickers/manifest.json    { size, k, src, name, a, b, fps } — a = 첫 프레임 시각
  source/03-Shorts/<폴더>/plate/empty-<size>.mp4     스티커를 모두 끈 바탕

→ public/assets/memberdays/video/<key>/
  empty-<size>.mp4             스티커 없는 바탕 (plate 와 같은 인코딩, 소리 없음)
  stickers/<size>-<k>.webp     프레임마다 스티커만 잘라 한 장에 모은 판 (같은 그림은 한 번만)
  data.json sizes[size].stickers = [{ id, n, z, name, f0, frames: [[sx, sy, w, h, x, y] | 0 …], sheet }]
    프레임 i 의 시각 = (f0 + i) / fps. x, y = 영상 안 자리, sx, sy = 판 안 자리. 0 = 그 프레임엔 안 보임
    z = AE 레이어 순서 (작을수록 위) · id = 사이즈가 달라도 같은 스티커 (소스 이름 + 같은 소스 중 나온 순서) — 지우기·크기는 모든 사이즈 공통

  python3 scripts/video/stickers.py [benefits benefits-b]   (empty 인코딩은 있으면 건너뛴다 — 다시 하려면 FORCE=1)
"""
import hashlib, json, os, subprocess
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
JOBS = [('07-benefits-a', 'benefits'), ('08-benefits-b', 'benefits-b')]
FORCE = os.environ.get('FORCE') == '1'
ALPHA_MIN = 3        # 이보다 옅은 픽셀은 없는 것으로 (가장자리 잡음)
MIN_PIXELS = 40      # 보이는 픽셀이 이보다 적은 프레임은 빈 프레임 (화면 밖으로 거의 다 나간 순간)
SHEET_W = 2048


def frames_of(mov):
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', str(mov)],
                       capture_output=True, text=True, check=True)
    w, h = map(int, r.stdout.strip().split(','))
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(mov), '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], capture_output=True, check=True).stdout
    n = len(raw) // (w * h * 4)
    for i in range(n):
        yield Image.frombuffer('RGBA', (w, h), raw[i * w * h * 4:(i + 1) * w * h * 4], 'raw', 'RGBA', 0, 1)


def pack(crops):
    """선반 쌓기 — [(img)] → (판, [(sx, sy)])"""
    x = y = row = 0
    at = []
    for im in crops:
        w, h = im.size
        if x + w > SHEET_W: x, y, row = 0, y + row + 1, 0
        at.append((x, y)); x += w + 1; row = max(row, h)
    sheet = Image.new('RGBA', (max(1, min(SHEET_W, max((a[0] + c.size[0] for a, c in zip(at, crops)), default=1))), y + row + 1), (0, 0, 0, 0))
    for im, (sx, sy) in zip(crops, at): sheet.paste(im, (sx, sy))
    return sheet, at


def run(folder, key):
    src = ROOT / 'source/03-Shorts' / folder
    out = ROOT / 'public/assets/memberdays/video' / key
    data = json.loads((out / 'data.json').read_text())
    man = json.loads((src / 'stickers/manifest.json').read_text())
    (out / 'stickers').mkdir(exist_ok=True)
    for size, s in data['sizes'].items():
        empty = out / f'empty-{size}.mp4'
        if FORCE or not empty.exists():
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(src / f'plate/empty-{size}.mp4'), '-an', '-c:v', 'libx264', '-crf', '20', '-preset', 'slow',
                            '-pix_fmt', 'yuv420p', '-movflags', '+faststart', str(empty)], check=True)
        s['empty'] = empty.name
        fps = s['fps']
        items = sorted((m for m in man if m['size'] == size), key=lambda m: (m['a'], m['k']))
        seen, stickers = {}, []
        for m in items:
            f0 = round(m['a'] * fps)
            uniq, idx, frames = {}, [], []
            for im in frames_of(Path(m['file'])):
                a = im.getchannel('A').point(lambda v: 255 if v >= ALPHA_MIN else 0)
                box = a.getbbox()
                if not box or sum(1 for v in a.crop(box).getdata() if v) < MIN_PIXELS:
                    frames.append(0); continue
                crop = im.crop(box)
                hsh = hashlib.md5(crop.tobytes()).hexdigest()
                if hsh not in uniq: uniq[hsh] = len(idx); idx.append(crop)
                frames.append([uniq[hsh], box[0], box[1]])
            while frames and frames[-1] == 0: frames.pop()  # 앞뒤 빈 프레임은 뺀다
            lead = 0
            while lead < len(frames) and frames[lead] == 0: lead += 1
            frames = frames[lead:]
            if not frames:
                print(f'  {size} #{m["k"]} {m["src"]} — never on screen, skipped'); continue
            sheet, at = pack(idx)
            name = f'{size}-{m["k"]}.webp'
            sheet.save(out / 'stickers' / name, 'WEBP', quality=80, alpha_quality=80, method=6)
            occ = seen.get(m['src'], 0); seen[m['src']] = occ + 1
            stickers.append({
                'id': f'{m["src"].rsplit(".", 1)[0]}#{occ}', 'z': m['k'], 'name': m['name'] if not m['name'].lower().startswith('sticker') else '',
                'f0': f0 + lead, 'sheet': f'stickers/{name}',
                'frames': [0 if f == 0 else [at[f[0]][0], at[f[0]][1], idx[f[0]].size[0], idx[f[0]].size[1], f[1], f[2]] for f in frames],
            })
            print(f'  {size} #{m["k"]} {m["src"]:16} {len(frames):4} frames {len(idx):3} unique  sheet {sheet.size}')
        for i, st in enumerate(sorted(stickers, key=lambda q: q['f0'])): st['n'] = i + 1
        s['stickers'] = sorted(stickers, key=lambda q: q['f0'])
    (out / 'data.json').write_text(json.dumps(data, ensure_ascii=False, indent=1))
    print(key, 'done')


if __name__ == '__main__':
    import sys
    for folder, key in JOBS:
        if len(sys.argv) < 2 or key in sys.argv[1:]: run(folder, key)  # 인자로 key 를 주면 그것만
