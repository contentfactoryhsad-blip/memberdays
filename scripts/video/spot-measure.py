"""Countdown 처럼 제품이 자리(spot)에 놓이는 영상 — 자리마다 위치·시간을 재서 data.json 의 slots 에 넣는다.

사용: python3 scripts/video/spot-measure.py <key> [thumbs]   (key = countdown-a | countdown-b · thumbs: 썸네일만)

plate(문구 없는 영상)와 empty(제품만 끈 영상, AE builder-empty-ae27.aep)의 차이 = 제품.
  · 시간 내내 차이가 난 곳을 이어 붙여 자리(덩어리)를 찾는다 → 12시부터 시계 방향으로 1~8
  · box   : 제품이 다 보일 때의 상자 (새 제품은 이 상자에 맞춰 바닥 가운데)
  · rect  : 덮는 칸 — box 를 넓히되 다른 자리 box 와 겹치지 않게 (덮는 건 empty 영상이라 넓어도 화면은 같다)
  · white : (countdown-a) 하얀 실루엣이 사라지는 때 — 그 전엔 새 제품도 하얀 실루엣으로
  · show  : (countdown-b) 제품이 보이는 구간 [[시작, 끝], …] — 그 밖에는 카드가 덮고 있다
  · tOut  : 엔딩이 덮는 때 (그 뒤로는 차이가 없다)
이름은 1080×1920 에서 AE 위치(아래 NAMES)에 가장 가까운 것, 다른 사이즈는 같은 순번.
"""
import json, math, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SIZES = ['1080x1920', '1080x1350', '1080x1080', '1920x1080']
K = 4  # 1/4 로 줄여 잰다
TH = int(os.environ.get("SPOT_TH", 30))  # 차이 문턱 (RGB 합) — 베이지 벽 위 하얀 공기청정기 윗부분이 60 아래라 30

# AE pre-comp 안 위치 (1080×1920 과 같은 좌표) → (이름, src)
NAMES = {
    'countdown-a': [((540, 244), 'Refrigerator', 'ref'), ((542, 1497), 'Air conditioner', 'air-conditioning'),
                    ((891, 1286), 'StanbyME 2', 'sbm'), ((231, 422), 'CineBeam', 'cinebeam'),
                    ((863, 427), 'Gaming monitor', 'gaming-monitor'), ((222, 1245), 'Air purifier', 'puri'),
                    ((920, 861), 'xboom', 'xboom'), ((148, 817), 'Washing machine', 'washing')],
    'countdown-b': [((542, 345), 'Air conditioner', 'air-conditioning'), ((866, 522), 'xboom', 'xboom'),
                    ((909, 797), 'CineBeam', 'cinebeam'), ((856, 1052), 'Washing machine', 'washing'),
                    ((542, 1232), 'Refrigerator', 'ref'), ((228, 1052), 'Air purifier', 'puri'),
                    ((170, 797), 'Gaming monitor', 'gaming-monitor'), ((225, 523), 'StanbyME 2', 'sbm')],
}


def frames(path, w, h):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-vf', f'scale={w}:{h}:flags=area', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                         capture_output=True, check=True).stdout
    n = w * h * 3
    return [raw[i * n:(i + 1) * n] for i in range(len(raw) // n)]


def components(mask, w, h, min_px):
    seen = bytearray(w * h)
    out = []
    for s in range(w * h):
        if not mask[s] or seen[s]:
            continue
        stack, px = [s], []
        seen[s] = 1
        while stack:
            p = stack.pop(); px.append(p)
            x, y = p % w, p // w
            for dx in (-2, -1, 0, 1, 2):  # 조금 떨어진 조각(받침대·선)도 한 덩어리로
                for dy in (-2, -1, 0, 1, 2):
                    nx, ny = x + dx, y + dy
                    if 0 <= nx < w and 0 <= ny < h:
                        q = ny * w + nx
                        if mask[q] and not seen[q]:
                            seen[q] = 1; stack.append(q)
        if len(px) >= min_px:
            out.append(px)
    return out


def measure(key, size, names_1920=None):
    W, H = map(int, size.split('x'))
    w, h = W // K, H // K
    web = os.path.join(ROOT, 'public/assets/memberdays/video', key)
    P = frames(os.path.join(web, f'plate-{size}.mp4'), w, h)
    E = frames(os.path.join(web, f'empty-{size}.mp4'), w, h)
    n = min(len(P), len(E))
    data = json.load(open(os.path.join(web, 'data.json')))
    fps = data['sizes'][size]['fps']
    # 프레임마다 차이 마스크
    D = []
    for f in range(n):
        a, b = P[f], E[f]
        D.append(bytearray(1 if abs(a[i] - b[i]) + abs(a[i + 1] - b[i + 1]) + abs(a[i + 2] - b[i + 2]) > TH else 0 for i in range(0, len(a), 3)))
    hits = [0] * (w * h)
    for m in D:
        for i, v in enumerate(m):
            if v: hits[i] += 1
    union = bytearray(1 if c >= 3 else 0 for c in hits)
    comps = sorted(components(union, w, h, 40), key=len, reverse=True)[:8]
    cx = sum(sum(p % w for p in c) / len(c) for c in comps) / len(comps)
    cy = sum(sum(p // w for p in c) / len(c) for c in comps) / len(comps)
    spots = []
    for c in comps:
        mx, my = sum(p % w for p in c) / len(c), sum(p // w for p in c) / len(c)
        ang = (math.degrees(math.atan2(mx - cx, -(my - cy))) + 360) % 360  # 12시 = 0, 시계 방향
        spots.append({'px': set(c), 'ang': ang, 'c': (mx * K, my * K)})
    spots.sort(key=lambda s: s['ang'])
    for s in spots:
        px = s['px']
        cnt = [sum(D[f][p] for p in px) for f in range(n)]
        top = max(cnt) or 1
        s['vis'] = [c / top for c in cnt]
        # box — 제품이 다 보이는 프레임들의 차이 상자
        xs, ys = [], []
        for f in range(n):
            if s['vis'][f] > 0.9:
                for p in px:
                    if D[f][p]: xs.append(p % w); ys.append(p // w)
        x0, x1, y0, y1 = min(xs), max(xs) + 1, min(ys), max(ys) + 1
        s['box'] = [x0 * K, y0 * K, (x1 - x0) * K, (y1 - y0) * K]
        # 하얀 실루엣 비율 (countdown-a)
        wf = []
        for f in range(n):
            tot = wh = 0
            a = P[f]
            for p in px:
                if D[f][p]:
                    tot += 1
                    if a[p * 3] > 230 and a[p * 3 + 1] > 230 and a[p * 3 + 2] > 230: wh += 1
            wf.append(wh / tot if tot else 0)
        s['wf'] = wf
    # 엔딩 — 모든 자리의 차이가 사라지는 첫 프레임
    end = n
    for f in range(n - 1, -1, -1):
        if any(s['vis'][f] > 0.2 for s in spots): end = f + 1; break
    t_end = round(end / fps, 3)
    # rect — box 를 넓히되 다른 box 와 겹치지 않게
    def inter(a, b):
        return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]
    for s in spots:
        bx, by, bw, bh = s['box']
        for pad in [x / 100 for x in range(40, -1, -5)]:
            m = round(max(bw, bh) * pad)
            r = [max(0, bx - m), max(0, by - m)]
            r += [min(W, bx + bw + m) - r[0], min(H, by + bh + m) - r[1]]
            if not any(inter(r, o['box']) for o in spots if o is not s):
                break
        s['rect'] = r
    # 이름
    if names_1920 is None:
        table = NAMES[key]
        for s in spots:
            s['name'], s['src'] = min(table, key=lambda e: (e[0][0] - s['c'][0]) ** 2 + (e[0][1] - s['c'][1]) ** 2)[1:]
    else:
        for s, (nm, src) in zip(spots, names_1920):
            s['name'], s['src'] = nm, src
    slots = []
    for k, s in enumerate(spots):
        g = {'tIn': 0, 'tOut': t_end, 'kind': 'product', 'name': s['name'], 'src': s['src'], 'box': s['box']}
        if key == 'countdown-a':
            # 실루엣이 걷히는 프레임 = 하얀 비율이 절반 아래로 처음 떨어지는 때
            rv = next((f for f in range(n) if s['wf'][f] < 0.5 and s['vis'][f] > 0.5), None)
            if rv is not None: g['white'] = round(rv / fps, 3)
        else:
            # 보이는 구간 — 카드가 한 프레임에 덮고 걷으므로 0/1 로 끊어 [시작, 끝] 목록
            show, a = [], None
            for f in range(end + 1):
                on = f < end and s['vis'][f] > 0.5
                if on and a is None: a = f
                if not on and a is not None: show.append([round(a / fps, 3), round(f / fps, 3)]); a = None
            g['show'] = show
        slots.append({'n': k + 1, 'rect': s['rect'], 'segs': [g]})
    data['sizes'][size]['slots'] = slots
    data['sizes'][size]['empty'] = f'empty-{size}.mp4'
    json.dump(data, open(os.path.join(web, 'data.json'), 'w'), ensure_ascii=False, indent=1)
    for sl in slots:
        g = sl['segs'][0]
        print(size, sl['n'], g['name'], 'box', g['box'], 'rect', sl['rect'], 'white', g.get('white'), 'show', g.get('show'), 'end', g['tOut'])
    return [(s['name'], s['src']) for s in spots]


def thumbs(key):
    """패널 썸네일 seg-<n>-0.jpg — 1080×1920 바탕 영상에서 제품이 다 보일 때 상자 둘레를 잘라 (128px)"""
    web = os.path.join(ROOT, 'public/assets/memberdays/video', key)
    for sl in json.load(open(os.path.join(web, 'data.json')))['sizes']['1080x1920']['slots']:
        g = sl['segs'][0]
        t = (g['show'][0][0] + g['show'][0][1]) / 2 if g.get('show') else (g.get('white', 0) + g['tOut']) / 2
        x, y, w, h = g['box']
        m = round(max(w, h) * 0.12)
        s = max(w, h) + m * 2
        cx, cy = x + w / 2, y + h / 2
        x0, y0 = max(0, round(cx - s / 2)), max(0, round(cy - s / 2))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{t:.3f}', '-i', os.path.join(web, 'plate-1080x1920.mp4'), '-frames:v', '1',
                        '-vf', f'format=rgb24,crop={min(s, 1080 - x0)}:{min(s, 1920 - y0)}:{x0}:{y0},scale=128:128:force_original_aspect_ratio=decrease',
                        '-q:v', '3', os.path.join(web, f"seg-{sl['n']}-0.jpg")], check=True)


if __name__ == '__main__':
    key = sys.argv[1]
    if sys.argv[2:] == ['thumbs']:
        thumbs(key); sys.exit()
    names = measure(key, '1080x1920')
    for size in SIZES[1:]:
        measure(key, size, names)
    thumbs(key)
