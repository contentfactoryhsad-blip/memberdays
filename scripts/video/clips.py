#!/usr/bin/env python3
"""
Promotion 영상 칸 바꾸기용 클립 — source/03-Shorts/06-promotion/add/<NN-카테고리>/*.mp4 (4K 원본, git 밖) 를
빌더에서 쓸 크기로 줄여 public/assets/memberdays/video/promotion/clips/ 에 둔다.

  clips/<cat>/<name>.mp4        1280×720 (세로 원본은 720×1280), 30fps, 소리 없음, 0.5초마다 키프레임 (빨리 찾아가게)
  clips/<cat>/<name>.jpg        썸네일 (1초 지점)
  clips/<cat>/<name>-strip.jpg  필름스트립 12칸 — 오른쪽 패널에서 보여 줄 구간 고르기
  clips/clips.json              { cats: { cat: { label, items: [{ id, name, src, thumb, strip, dur, w, h }] } }, slots: { 칸 n: cat } }

또 data.json 사이즈마다 grid: { x: [[px, a]…], y: [[py, a]…] } — 칸 사이 흰 줄 (a = 흰색 섞인 정도).
새 영상을 칸에 깔면 줄이 덮이므로 미리보기·내보내기가 이 값으로 줄을 다시 긋는다.

  python3 scripts/video/clips.py            (있는 파일은 건너뛴다 — 다시 만들려면 FORCE=1)
"""
import json, os, re, statistics, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / 'source/03-Shorts/06-promotion/add'
OUT = ROOT / 'public/assets/memberdays/video/promotion'
CLIPS = OUT / 'clips'
FORCE = os.environ.get('FORCE') == '1'

# 폴더 → (키, 이름). 칸 번호는 data.json slots 의 n (가운데 로고 칸을 빼고 1~8) — 화면 3×3 으로는 6번 = n5, 9번 = n8
CATS = {
    'Gaming monitor': ('gamingmonitor', 'Gaming monitor'),
    'Xboom': ('xboom', 'xboom'),
    'SBM': ('sbm', 'StanbyME'),
    'Ref': ('ref', 'Refrigerator'),
    'Cinebeam': ('cinebeam', 'CineBeam'),
}
SLOTS = {'2': 'gamingmonitor', '3': 'xboom', '4': 'sbm', '5': 'ref', '8': 'cinebeam'}


def probe(f):
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height:format=duration',
                        '-of', 'json', str(f)], capture_output=True, text=True, check=True)
    j = json.loads(r.stdout)
    return j['streams'][0]['width'], j['streams'][0]['height'], float(j['format']['duration'])


def ff(*a):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *map(str, a)], check=True)


def clips():
    cats = {}
    for d in sorted(p for p in SRC.iterdir() if p.is_dir()):
        label = re.sub(r'^\d+-', '', d.name)
        key, name = CATS[label]
        items = []
        for f in sorted(d.glob('*.mp4')):
            stem = f.stem.replace('product-usage-', '')
            w, h, dur = probe(f)
            ow, oh = (1280, 720) if w >= h else (720, 1280)
            if abs(w / h - 1) < 0.05: ow = oh = 960  # 정사각 원본
            dst = CLIPS / key / f'{stem}.mp4'
            dst.parent.mkdir(parents=True, exist_ok=True)
            if FORCE or not dst.exists():
                print('encode', dst.relative_to(OUT), flush=True)
                ff('-i', f, '-an', '-vf', f'scale={ow}:{oh}:force_original_aspect_ratio=increase,crop={ow}:{oh},fps=30,format=yuv420p',
                   '-c:v', 'libx264', '-preset', 'slow', '-crf', '25', '-g', '15', '-keyint_min', '15',
                   # 원본엔 색 표시가 없다 — 바탕 영상처럼 BT.709 로 적어 둔다 (없으면 ffmpeg 내보내기가 601 로 읽어 붉은 바탕이 어두워진다)
                   '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', dst)
            _, _, dur = probe(dst)
            thumb, strip = dst.with_suffix('.jpg'), dst.with_name(f'{stem}-strip.jpg')
            if FORCE or not thumb.exists():
                ff('-ss', min(1, dur / 2), '-i', dst, '-frames:v', 1, '-vf', 'scale=320:-2', '-q:v', 4, thumb)
            if FORCE or not strip.exists():
                n = 12
                ff('-i', dst, '-vf', f'fps={n / dur:.5f},scale=-2:72,tile={n}x1', '-frames:v', 1, '-q:v', 5, strip)
            tail = stem.split('-')[-1]
            items.append({
                'id': f'{key}/{stem}',
                'name': f'{name} · all' if tail == 'all' else f'{name} {tail}',
                'src': f'clips/{key}/{stem}.mp4', 'thumb': f'clips/{key}/{stem}.jpg', 'strip': f'clips/{key}/{stem}-strip.jpg',
                'dur': round(dur, 3), 'w': ow, 'h': oh,
            })
        items.sort(key=lambda it: (it['name'].endswith('all'), it['name']))  # 모음본(all)은 맨 뒤
        cats[key] = {'label': name, 'items': items}
    (CLIPS / 'clips.json').write_text(json.dumps({'cats': cats, 'slots': SLOTS}, ensure_ascii=False, indent=1))
    print('clips.json', sum(len(c['items']) for c in cats.values()), 'clips')


def grid():
    data = json.loads((OUT / 'data.json').read_text())
    for size, s in data['sizes'].items():
        W, H = s['w'], s['h']
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-ss', '2', '-i', OUT / s['plate'], '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
                             capture_output=True, check=True).stdout
        bg = statistics.median(raw[(H // 2) * W + x] for x in range(0, W, 3))
        def lines(n, at):
            out = []
            for i in range(n):
                v = statistics.median(at(i, j) for j in range(0, (H if n == W else W), 7))
                if v > bg + 25:
                    out.append([i, round(min(1, (v - bg) / (255 - bg)), 2)])
            return out
        def thin(ls):  # 붙어 있는 줄 덩어리 중 4px 이하만 — 넓은 덩어리는 가운데 로고 글자
            out, run = [], []
            for p in ls + [[None, 0]]:
                if run and (p[0] is None or p[0] != run[-1][0] + 1):
                    if len(run) <= 4 and max(q[1] for q in run) >= 0.5: out += run  # 흐린 외톨이 줄도 뺀다
                    run = []
                if p[0] is not None: run.append(p)
            return out
        s['grid'] = {'x': thin(lines(W, lambda x, y: raw[y * W + x])), 'y': thin(lines(H, lambda y, x: raw[y * W + x]))}
        print(size, 'grid', s['grid'])
    (OUT / 'data.json').write_text(json.dumps(data, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    clips()
    grid()
