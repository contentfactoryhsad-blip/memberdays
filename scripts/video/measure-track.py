# 문구가 화면 움직임(판·방)을 따라 움직이는 경로 — 원본 vs 문구없는 plate 차이의 상자 가운데가 끝 자리에서 얼마나 떨어졌나
# 사용: python3 measure-track.py <원본.mp4> <plate.mp4> <w> <h> <시작초> <끝초> <자리 잡는 초> [y0 y1]
import json, subprocess, sys
import numpy as np
o, p, W, H, a, z, ref = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6]), float(sys.argv[7])
y0, y1 = (int(sys.argv[8]), int(sys.argv[9])) if len(sys.argv) > 9 else (0, H)
def frames(f, t0, t1):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(t0), '-t', str(t1 - t0), '-i', f, '-vf', f'scale={W}:{H}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(b, np.uint8).reshape(-1, H, W, 3).astype(int)
A, B = frames(o, a, z), frames(p, a, z)
fps = 30000 / 1001
def box(i):
    d = (np.abs(A[i] - B[i]).sum(2) > 120); d[:y0] = False; d[y1:] = False
    ys, xs = np.where(d)
    return None if len(xs) < 300 else ((xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2)
ri = min(int(round((ref - a) * fps)), min(len(A), len(B)) - 1); R = box(ri)
out = []
for i in range(min(len(A), len(B))):
    bx = box(i)
    if bx: out.append([round(a + i / fps, 3), int(round(bx[0] - R[0])), int(round(bx[1] - R[1]))])
print(json.dumps(out))
