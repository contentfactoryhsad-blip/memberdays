# Main KV 굴러가는 숫자(1000$ → 700$) 측정 — 원본 vs 숫자 끈 plate 의 차이로
#   크기·자리(끝난 뒤 "700$"), 굴리기 시작 시점, 방이 미끄러져 들어올 때 따라 움직인 경로(track)
# 사용: python3 measure-counter.py <원본.mp4> <plate.mp4> <w> <h> <data.json> <size> <제외할 블록 id,…>
import json, subprocess, sys
import numpy as np
from PIL import ImageFont
orig, plate, W, H, dj, size, skip = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5], sys.argv[6], sys.argv[7].split(',')
FONTS = dj.split('/public/')[0] + '/public/fonts'
def frames(p, t0, t1):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(t0), '-t', str(t1 - t0), '-i', p, '-vf', f'scale={W}:{H}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(b, np.uint8).reshape(-1, H, W, 3).astype(int)
data = json.load(open(dj)); S = data['sizes'][size]; fps = S['fps']
T0, T1 = 8.9, 11.5
A, B = frames(orig, T0, T1), frames(plate, T0, T1)
n = min(len(A), len(B))
# 다른 문구(More Saving 등) 자리는 뺀다
mask = np.ones((H, W), bool)
for bl in S['blocks']:
    if bl['id'] in skip:
        px = bl['px']; n_l = bl['text'].count('\n') + 1
        y0 = int(bl['baseline'] - px * 1.0); y1 = int(bl['baseline'] + px * (bl.get('lh') or 1.2) * (n_l - 1) + px * 0.4)
        x0 = int((bl.get('ax') if bl.get('align') == 'left' else bl.get('ax', bl['cx']) - px * 6) - px); x1 = int((bl.get('ax', bl['cx']) if bl.get('align') == 'right' else bl['cx'] + px * 6) + px)
        if bl.get('align') == 'left': x1 = int(bl['ax'] + px * 6)
        mask[max(0, y0):y1, max(0, x0):x1] = False
boxes = []
for i in range(n):
    d = (np.abs(A[i] - B[i]).sum(2) > 120) & mask
    ys, xs = np.where(d)
    t = T0 + i / fps
    boxes.append((t, (xs.min(), ys.min(), xs.max(), ys.max(), len(xs)) if len(xs) > 200 else None))
fin = [b for t, b in boxes if t > 11.25 and b]
x0, y0, x1, y1 = [int(np.median([b[k] for b in fin])) for k in range(4)]
# 글자 크기: '7' 잉크 높이(숫자 높이)로. 바닥선 = '7' 바닥
f = ImageFont.truetype(f'{FONTS}/LGEIHeadlineTTF-Semibold.ttf', 1000)
l7, t7, r7, b7 = f.getbbox('7', anchor='ls')
dsl, dst, dsr, dsb = f.getbbox('$', anchor='ls')
last = fin[-1]
fo = frames(orig, 11.4, 11.45)[0]; fp = frames(plate, 11.4, 11.45)[0]
d = (np.abs(fo - fp).sum(2) > 120) & mask
cols = np.where(d.any(0))[0]
# 숫자만 (맨 오른쪽 '$' 앞) — 열 묶음
groups = []
for c in cols:
    if groups and c - groups[-1][1] <= 3: groups[-1][1] = c
    else: groups.append([c, c])
dol = groups[-1]; digit = groups[0]
rows = np.where(d[:, digit[0]:digit[1] + 1].any(1))[0]
dh = rows.max() - rows.min() + 1
px = dh / (b7 - t7) * 1000
base = rows.max() + 1 - b7 * px / 1000
ax = dol[1] + 1 + (f.getlength('$') - dsr) * px / 1000
# 굴리기 시작: 끝 상태 직전까지 숫자 칸 모양이 안 바뀌다가 바뀌기 시작한 첫 프레임
sig = [(t, (np.abs(A[i] - B[i]).sum(2) > 120)[int(base - px):int(base + px * 0.2), int(digit[0] - px):int(dol[0])].sum()) for i, (t, _) in enumerate(boxes[:n])]
# 따라 움직임: 오른쪽 끝(x1)·바닥(y1) 이 끝 상태와 다른 동안
track = []
for t, b in boxes:
    if not b: continue
    track.append([round(t, 3), int(b[2] - x1), int(b[3] - y1)])
settle = next((tr[0] for tr in reversed(track) if abs(tr[1]) > 2 or abs(tr[2]) > 2), None)
print(json.dumps({'px': round(px, 1), 'baseline': round(float(base), 1), 'ax': round(float(ax), 1), 'final_box': [x0, y0, x1, y1], 'settle': settle,
                  'first': next((t for t, b in boxes if b), None)}))
print('TRACK', json.dumps([tr for tr in track if settle and tr[0] <= settle + 0.05]))
print('SIG', ' '.join(f'{t:.2f}:{v}' for t, v in sig))
