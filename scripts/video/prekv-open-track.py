"""Pre KV opening — "Only at LG.com" (block lgcom-open) slides out to the left with the logo.
Measure the text's right edge per frame (original vs text-free plate, rows around the baseline)
and store it as the block's track [[t, dx, 0], ...]; tOut = when it has left the screen."""
import json, subprocess
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'source/01-Pre KV/01-Video'
VID = ROOT / 'public/assets/memberdays/video/pre-kv'
FPS = 30000 / 1001


def frames(f, W, H, dur=1.2):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-t', str(dur), '-i', str(f), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
                       capture_output=True, check=True).stdout
    return np.frombuffer(b, np.uint8).reshape(-1, H, W, 3).astype(np.int16)


d = json.loads((VID / 'data.json').read_text())
for size, s in d['sizes'].items():
    b = next((b for b in s['blocks'] if b['id'] == 'lgcom-open'), None)
    if not b: continue
    W, H = s['w'], s['h']
    A, B = frames(SRC / f'2603-md-social-shorts-{size}.mp4', W, H), frames(VID / s['plate'], W, H)
    y0, y1 = int(b['baseline'] - b['px'] * 0.85), int(b['baseline'] + b['px'] * 0.3)
    edges = []
    for i in range(min(len(A), len(B))):
        m = np.abs(A[i, y0:y1] - B[i, y0:y1]).sum(2) > 120
        xs = np.where(m.sum(0) >= 2)[0]
        edges.append(int(xs.max()) if len(xs) > 20 else None)
        # 가운데 자리도 첫 프레임(아직 안 움직일 때)에서 — 전엔 움직이기 시작한 프레임에서 재서 20px 쯤 왼쪽에 있었다
        if i == 0 and len(xs) > 20: b['cx'] = round((int(xs.min()) + int(xs.max())) / 2, 1)
    r0 = edges[0]
    track = []; t_out = None
    for i, e in enumerate(edges):
        if e is None:
            t_out = i / FPS; break
        track.append([round(i / FPS, 3), e - r0, 0])
    # carry on off-screen at the last speed for one more frame so the motion blur and exit match
    if len(track) >= 2 and t_out:
        v = track[-1][1] - track[-2][1]
        track.append([round(t_out, 3), track[-1][1] + v, 0])
    b['track'] = track
    b['tOut'] = round(t_out, 3) if t_out else b['tOut']
    print(size, 'tOut', b['tOut'], [k[1] for k in track])
(VID / 'data.json').write_text(json.dumps(d, ensure_ascii=False, indent=1))
