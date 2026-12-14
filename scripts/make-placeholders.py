"""
임시 에셋 — 디자인이 확정되기 전에 빌더 흐름을 끝까지 돌려 보려고 source/ 에 자리만 잡는 그림을 만든다.

  python3 scripts/make-placeholders.py && sh scripts/build-assets.sh

- 이미 있는 파일은 건드리지 않는다 → 진짜 원본을 넣으면 그게 이기고, 이 스크립트를 다시 돌려도 안전하다.
- 모든 그림에 'PLACEHOLDER' 가 찍힌다 — 그대로 내보내면 바로 보이게.
- 에디션·톤 색은 아래 PALETTE. Lunar 는 레드·골드로 컬러만 바꾼 같은 구도다 (실제 빌더 규칙과 같다).
- 오브젝트: ny-* 는 두 에디션 공통, lny-* 는 Lunar 전용 (builder-app.js 의 OBJECTS 와 이름을 맞춘다).
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'source'
N = 3000  # 원본 한 변

# (위 색, 아래 색, 장식 색, 글자 색)
PALETTE = {
    ('', ''):           ('#E9EEF8', '#B9C8E6', '#C9A45C', '#1C2A4A'),  # New Year Light — 실버 블루
    ('', '-dark'):      ('#0B1633', '#1D3772', '#E3C27A', '#F4EBD6'),  # New Year Dark — 네이비 + 골드
    ('-lunar', ''):     ('#FBEDE4', '#F0B9A8', '#C8932E', '#7A1410'),  # Lunar Light — 아이보리 + 레드
    ('-lunar', '-dark'): ('#5E070B', '#B81A17', '#F2C760', '#FFF1D6'), # Lunar Dark — 딥 레드 + 골드
}
LABEL = {'': 'New Year', '-lunar': 'Lunar New Year'}
TONE = {'': 'Light', '-dark': 'Dark'}


def font(px, bold=True):
    for path in ['/System/Library/Fonts/Supplemental/Arial Bold.ttf' if bold else '/System/Library/Fonts/Supplemental/Arial.ttf',
                 '/System/Library/Fonts/Helvetica.ttc', '/Library/Fonts/Arial.ttf']:
        try:
            return ImageFont.truetype(path, px)
        except OSError:
            continue
    return ImageFont.load_default()


def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def gradient(top, bottom):
    a, b = hex_rgb(top), hex_rgb(bottom)
    col = Image.new('RGB', (1, N))
    for y in range(N):
        t = y / (N - 1)
        col.putpixel((0, y), tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3)))
    return col.resize((N, N))


def sparkles(d, color, seed):
    # 고정된 자리의 반짝이 — 같은 컷의 Light / Dark 가 같은 구도가 되게 seed 만 에디션별로
    import random
    r = random.Random(seed)
    for _ in range(140):
        x, y, s = r.randint(0, N), r.randint(0, N), r.choice([6, 9, 14, 22])
        d.ellipse([x - s, y - s, x + s, y + s], fill=color)


def stamp(d, ed, tone, kind, fg):
    # 미리보기 창(view: x .25 y .375 w .5 h .25) 안쪽 위에 이름표, 그림 아래에 PLACEHOLDER
    d.text((N * 0.27, N * 0.39), f'{LABEL[ed]} · {TONE[tone]} · {kind}', font=font(42, False), fill=fg)
    d.text((N * 0.5, N * 0.6), 'PLACEHOLDER', font=font(64), fill=fg, anchor='mm')


def save(img, path):
    if path.exists():
        print('  = keep', path.relative_to(ROOT))
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    img.save(path)
    print('  + made', path.relative_to(ROOT))


def kv(ed, tone, with_text):
    top, bottom, accent, fg = PALETTE[(ed, tone)]
    img = gradient(top, bottom)
    d = ImageDraw.Draw(img)
    sparkles(d, accent, 7 if ed else 3)
    # 가운데 장식 원 — KV 주인공 자리
    c = N // 2
    d.ellipse([c - 520, c - 520, c + 520, c + 520], outline=accent, width=18)
    stamp(d, ed, tone, 'Main Theme', fg)
    if with_text:
        d.text((c, c), 'Happy Lunar New Year' if ed else 'Happy New Year', font=font(150), fill=accent, anchor='mm')
    return img


def stage(ed, tone, with_product):
    top, bottom, accent, fg = PALETTE[(ed, tone)]
    img = gradient(top, bottom)
    d = ImageDraw.Draw(img)
    sparkles(d, accent, 7 if ed else 3)
    # 단상 — stage { cx .5, bottom .56 } 에 윗면이 오게
    floor = int(N * 0.56)
    d.ellipse([N * 0.36, floor - 60, N * 0.64, floor + 60], fill=accent)
    d.rectangle([N * 0.36, floor, N * 0.64, floor + 120], fill=accent)
    d.ellipse([N * 0.36, floor + 60, N * 0.64, floor + 180], fill=accent)
    stamp(d, ed, tone, 'Product Type', fg)
    if with_product:
        # stage.h .1 → 300px 높이 TV 실루엣
        h = int(N * 0.1); w = int(h * 1.7)
        d.rectangle([N // 2 - w // 2, floor - h, N // 2 + w // 2, floor - 30], fill='#1A1A1A')
        d.rectangle([N // 2 - 60, floor - 30, N // 2 + 60, floor], fill='#333333')
    return img


def obj(draw_fn, color, label):
    img = Image.new('RGBA', (800, 800), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    draw_fn(d, color)
    d.text((400, 760), label, font=font(48), fill=color, anchor='mm')
    return img


def star(d, c):
    import math
    pts = [(400 + (300 if i % 2 == 0 else 120) * math.cos(math.pi / 2 + i * math.pi / 5) * -1,
            380 - (300 if i % 2 == 0 else 120) * math.sin(math.pi / 2 + i * math.pi / 5)) for i in range(10)]
    d.polygon(pts, fill=c)


def clock(d, c):
    d.ellipse([110, 90, 690, 670], outline=c, width=40)
    d.line([400, 380, 400, 180], fill=c, width=34)
    d.line([400, 380, 540, 460], fill=c, width=34)


def burst(d, c):
    import math
    for i in range(16):
        a = i * math.pi / 8
        d.line([400 + 80 * math.cos(a), 380 + 80 * math.sin(a), 400 + 310 * math.cos(a), 380 + 310 * math.sin(a)], fill=c, width=26)


def gift(d, c):
    d.rectangle([160, 260, 640, 680], fill=c)
    d.rectangle([370, 260, 430, 680], fill='#FFFFFF')
    d.ellipse([260, 140, 400, 270], outline=c, width=30)
    d.ellipse([400, 140, 540, 270], outline=c, width=30)


def lantern(d, c):
    d.rectangle([340, 60, 460, 120], fill='#D9A93A')
    d.ellipse([140, 110, 660, 600], fill=c)
    d.rectangle([340, 590, 460, 650], fill='#D9A93A')
    for x in (370, 400, 430):
        d.line([x, 650, x, 720], fill='#D9A93A', width=10)


def pouch(d, c):
    d.polygon([(250, 260), (550, 260), (660, 640), (140, 640)], fill=c)
    d.ellipse([140, 520, 660, 720], fill=c)
    d.rectangle([300, 230, 500, 290], fill='#D9A93A')


def coin(d, c):
    d.ellipse([110, 90, 690, 670], fill=c)
    d.rectangle([330, 310, 470, 450], fill=(0, 0, 0, 0))


OBJECTS = {
    'ny-01': (star, '#D4A43A', 'NY 1 · PLACEHOLDER'),
    'ny-02': (clock, '#B8BCC6', 'NY 2 · PLACEHOLDER'),
    'ny-03': (burst, '#E0B54E', 'NY 3 · PLACEHOLDER'),
    'ny-04': (gift, '#3A5FB0', 'NY 4 · PLACEHOLDER'),
    'lny-01': (lantern, '#D3231C', 'LNY 1 · PLACEHOLDER'),
    'lny-02': (pouch, '#C21E3A', 'LNY 2 · PLACEHOLDER'),
    'lny-03': (coin, '#D9A93A', 'LNY 3 · PLACEHOLDER'),
}

if __name__ == '__main__':
    for ed in ('', '-lunar'):
        for tone in ('', '-dark'):
            i = f'{ed}{tone}'
            save(kv(ed, tone, True), SRC / 'main theme' / 'text' / f'kv-01{i}.png')
            save(kv(ed, tone, False), SRC / 'main theme' / 'notext' / f'kv-01{i}.png')
            save(stage(ed, tone, True), SRC / 'product type' / 'product' / f'pt-01{i}.png')
            save(stage(ed, tone, False), SRC / 'product type' / 'noproduct' / f'pt-01{i}.png')
    for name, (fn, color, label) in OBJECTS.items():
        save(obj(fn, color, label), SRC / 'object' / f'{name}.png')
