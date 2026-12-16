"""Promotion 9칸 — 둘레 8칸(슬롯)의 자리·구간을 AE 구조에서 뽑아 data.json 에 넣는다.

사용: python3 scripts/video/promo-slots.py <inspect.json> <inspect2.json> [--measure]
  inspect.json  : ae 구조 (변형값) — 컴프·레이어 pos/scale/anchor
  inspect2.json : ae 구조 (트랙 매트 연결 tml)
  --measure     : 제품 자리(box)를 잰다 — 문구 없는 영상(plate)과 제품을 뺀 영상(empty)의 차이

칸 번호: AE 매트 이름 1~9 (왼쪽 위부터 읽는 순서, 5 = 가운데 문구 칸) → 슬롯 1~8 (가운데 빼고).
칸 내용은 효과 없이 뚝 바뀐다 — 레이어 in/out 이 곧 구간. 위 레이어가 칸을 다 덮는다고 보고 겹치는 앞부분은 위 레이어 몫.
8.73s 부터는 엔딩(로고 화면)이 9칸을 덮으므로 구간은 거기서 끝.
"""
import json, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WEB = os.path.join(ROOT, 'public/assets/memberdays/video/promotion')
SRC = os.path.join(ROOT, 'source/03-Shorts/06-promotion')
ENDING = 8.733
EDGE = 8  # box 잴 때 칸 가장자리에서 뺄 폭(px)

# 제품 프리컴프 → 이름 (바꿀 수 있는 구간). 나머지는 영상(사람 나오는 장면)이라 그대로 둔다
PRODUCTS = {
    'air-conditioning': 'Air conditioner', 'puri': 'Air purifier', 'xboom': 'xboom', 'sbm2': 'StanbyME 2',
    'ref': 'Refrigerator', 'gaming-monitor': 'Gaming monitor', 'monitor': 'Monitor',
    'cinebeam': 'CineBeam', 'cinebeam-large': 'CineBeam', 'tv': 'TV',
}
FIXED = {'cinebeam2': 'CineBeam scene', 'cinebeam-back': 'CineBeam scene'}
MATTE_TO_SLOT = {1: 1, 2: 2, 3: 3, 4: 4, 6: 5, 7: 6, 8: 7, 9: 8}
SIZES = {  # size → (main comp, 칸이 들어 있는 컴프)
    '1080x1920': ('2603-md-social-shorts-promotion-1080×1920(modify)', '2603-md-social-shorts-promotion-1080×1920(modify)'),
    '1080x1080': ('2603-md-social-shorts-promotion-1080×1080(modify)', 'pre-comp1'),
    '1080x1350': ('2603-md-social-shorts-promotion-1080×1350(modify)', 'pre-comp2'),
    '1920x1080': ('2603-md-social-shorts-promotion-1920×1080(modify)', 'pre-comp3'),
}


def main():
    ins = json.load(open(sys.argv[1]))
    ins2 = json.load(open(sys.argv[2]))
    measure = '--measure' in sys.argv
    comps = {c['compName']: c for c in ins if 'compName' in c}
    comps2 = {c['comp']: c for c in ins2}
    foot = {}
    for c in ins:
        if 'footage' in c:
            foot.setdefault(c['footage'], (c['w'], c['h']))
    data = json.load(open(os.path.join(WEB, 'data.json')))

    for size, (main_name, grid_name) in SIZES.items():
        W, H = map(int, size.split('x'))
        # 칸 컴프 → 영상 좌표 (pre-comp 를 쓰는 사이즈는 한 번 더 옮긴다)
        if grid_name == main_name:
            to_out = lambda x, y: (x, y)
        else:
            pcl = next(L for L in comps[main_name]['layers'] if L.get('src') == grid_name)
            px, py = pcl['pos']['v'][:2]; sx, sy = (v / 100 for v in pcl['scale']['v'][:2]); ax, ay = pcl['anc']['v'][:2]
            to_out = (lambda px, py, sx, sy, ax, ay: lambda x, y: (px + (x - ax) * sx, py + (y - ay) * sy))(px, py, sx, sy, ax, ay)
        g = comps[grid_name]
        g2 = comps2[grid_name]
        slots = []
        for m, n in MATTE_TO_SLOT.items():
            ml = next(L for L in g['layers'] if L['name'] == str(m) and not L['en'])
            fw, fh = foot[ml['src']]
            px, py = ml['pos']['v'][:2]; sx, sy = (v / 100 for v in ml['scale']['v'][:2]); ax, ay = ml['anc']['v'][:2]
            x0, y0 = to_out(px - ax * sx, py - ay * sy)
            x1, y1 = to_out(px + (fw - ax) * sx, py + (fh - ay) * sy)
            x0, y0, x1, y1 = max(0, round(x0)), max(0, round(y0)), min(W, round(x1)), min(H, round(y1))
            # 이 칸을 매트로 쓰는 레이어들 (위에서 아래 순서)
            ls = [L for L in g2['layers'] if L.get('tml') == f"{ml['i']}:{m}" and L['en']]
            covered = []  # 위 레이어가 이미 차지한 구간
            segs = []
            for L in ls:
                a, z = max(0, L['in']), min(ENDING, L['out'])
                for ca, cz in covered:  # 위 레이어와 겹치는 앞·뒤는 뺀다 (칸 내용은 하나씩 이어진다)
                    if ca <= a < cz: a = cz
                    if ca < z <= cz: z = ca
                covered.append((max(0, L['in']), min(ENDING, L['out'])))
                if z - a < 0.05:
                    continue
                src = L['src']
                kind = 'product' if src in PRODUCTS else 'fixed'
                segs.append({'tIn': round(a, 3), 'tOut': round(z, 3), 'kind': kind,
                             'name': PRODUCTS.get(src) or FIXED.get(src) or 'Video', 'src': src})
            segs.sort(key=lambda s: s['tIn'])
            merged = []  # 붙어 있는 영상 구간은 하나로 (1080 의 5번 칸: 영상 두 겹)
            for sg in segs:
                if merged and sg['kind'] == 'fixed' and merged[-1]['kind'] == 'fixed' and merged[-1]['name'] == sg['name'] and sg['tIn'] - merged[-1]['tOut'] < 0.05:
                    merged[-1]['tOut'] = sg['tOut']
                else:
                    merged.append(sg)
            segs = merged
            slots.append({'n': n, 'rect': [x0, y0, x1 - x0, y1 - y0], 'segs': segs})
        data['sizes'][size]['slots'] = slots
        data['sizes'][size]['empty'] = f'empty-{size}.mp4'
        if measure:
            measure_boxes(size, data['sizes'][size])
    json.dump(data, open(os.path.join(WEB, 'data.json'), 'w'), ensure_ascii=False, indent=1)
    for size in SIZES:
        for s in data['sizes'][size]['slots']:
            print(size, s['n'], s['rect'], [(g['tIn'], g['tOut'], g['name'], g.get('box')) for g in s['segs']])


def frame(path, t, rect):
    """영상 t 초 프레임에서 rect 만 RGB 바이트로"""
    x, y, w, h = rect
    # rgb24 로 바꾼 뒤 자른다 — yuv420 에서 자르면 홀수 폭이 짝수로 깎여 줄 길이가 어긋난다
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', f'{t:.3f}', '-i', path, '-frames:v', '1',
                          '-vf', f'format=rgb24,crop={w}:{h}:{x}:{y}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                         capture_output=True, check=True).stdout
    return raw


def measure_boxes(size, sd):
    """제품 구간마다: 바탕 영상 − 빈 칸 영상 차이가 큰 곳 = 제품이 있던 자리 (그림자 옅은 부분은 빼고)"""
    plate = os.path.join(WEB, sd['plate'])
    empty = os.path.join(SRC, 'empty', sd['empty'])
    for s in sd['slots']:
        x, y, w, h = s['rect']
        for g in s['segs']:
            if g['kind'] != 'product':
                continue
            t = (g['tIn'] + g['tOut']) / 2
            a, b = frame(plate, t, s['rect']), frame(empty, t, s['rect'])
            xs, ys = [], []
            for i in range(0, len(a), 3):
                d = abs(a[i] - b[i]) + abs(a[i + 1] - b[i + 1]) + abs(a[i + 2] - b[i + 2])
                if d > 60:
                    p = i // 3
                    px, py = p % w, p // w
                    if px < EDGE or py < EDGE or px >= w - EDGE or py >= h - EDGE:
                        continue  # 칸 경계 흰 선은 두 영상에서 1~2px 어긋나 있다 — 제품으로 치지 않는다
                    xs.append(px); ys.append(py)
            if not xs:
                continue
            xs.sort(); ys.sort()
            k = max(1, len(xs) // 200)  # 튀는 점 몇 개는 무시 (0.5% 씩)
            bx0, bx1, by0, by1 = xs[k], xs[-k - 1], ys[k], ys[-k - 1]
            g['box'] = [x + bx0, y + by0, bx1 - bx0 + 1, by1 - by0 + 1]


if __name__ == '__main__':
    main()
