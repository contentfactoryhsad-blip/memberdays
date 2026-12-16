# 블록마다 글자 두께(thin) 맞추기 — 원본에서 글자가 덮은 양 = 빌더 문구 캔버스 알파 합 이 되는 thin 을 찾아 data.json 에 넣는다.
# 1) 모든 data.json 의 thin 을 0 → rows-builder.mjs  2) 0.02 → rows-builder.mjs  3) 원본 알파(아래) 와 비교, 직선으로 풀기
# 사용: python3 measure-weight.py <jobs.json> <작업 폴더>
import json, subprocess, glob, sys, os, numpy as np
J = json.load(open(sys.argv[1])); W = sys.argv[2]
SIZE = os.environ.get('SIZE', '1080x1920'); SW, SH = map(int, SIZE.split('x'))  # 이 사이즈만 재고, 이 사이즈 블록에만 넣는다
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..')); V = f'{ROOT}/public/assets/memberdays/video'
def src(key):
    if key == 'pre-kv': d = f'{ROOT}/source/01-Pre KV/01-Video'; return f'{d}/2603-md-social-shorts-{SIZE}.mp4', f'{d}/plate/plate-{SIZE}.mp4'
    if key == 'main-kv': d = f'{ROOT}/source/02-Main KV/01-Video'; return f'{d}/2603-md-main-social-shorts-{SIZE}.mp4', f'{d}/plate/plate-{SIZE}.mp4'
    for d in glob.glob(f'{ROOT}/source/03-Shorts/*/'):
        name = os.path.basename(d.rstrip('/'))
        if name.split('-', 1)[1] in (key, {'benefits': 'benefits-a'}.get(key, key)):
            return glob.glob(f"{d}*-{SIZE.replace('x', '×')}.mp4")[0], f'{d}plate/plate-{SIZE}.mp4'
def setthin(k):
    for j in J:
        p = f'{V}/{j["key"]}/data.json'; d = json.load(open(p)); d.pop('thin', None)
        if k is not None: d['thin'] = k
        bk = d.setdefault('_thinBackup', {})
        for b in d['sizes'][SIZE]['blocks']:
            if 'thin' in b: bk[b['id']] = b.pop('thin')
        if k is None:
            for b in d['sizes'][SIZE]['blocks']:
                if b['id'] in bk: b['thin'] = bk[b['id']]
            d.pop('_thinBackup', None)
        json.dump(d, open(p, 'w'), indent=1, ensure_ascii=False)
def fr(p, t):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(t), '-i', p, '-frames:v', '1', '-vf', f'scale={SW}:{SH}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(b, np.uint8).reshape(SH, SW, 3).astype(float)
def orig_rows(key, t, color):
    o, p = (fr(f, t) for f in src(key))
    den = color - p; ok = np.abs(den) > 25
    with np.errstate(all='ignore'):
        a = np.where(ok, (o - p) / np.where(ok, den, 1), np.nan)
        a = np.nan_to_num(np.nanmin(np.clip(a, 0, 1), axis=2))
    a[a < 0.06] = 0
    return a.sum(1)
here = os.path.dirname(os.path.abspath(__file__))
runs = {}
for k in (0, 0.02):
    out = f'{W}/rows-{SIZE}-{k}.json'
    if not os.environ.get('REUSE'):  # REUSE=1: 이미 잰 빌더 값으로 계산만
        setthin(k); subprocess.run(['pkill', '-9', '-f', 'chrome-prof'])
        subprocess.run(['node', f'{here}/rows-builder.mjs', sys.argv[1], out, SIZE], check=True)
    runs[k] = json.load(open(out))
setthin(None)
js = lambda t: repr(t)[:-2] if repr(t).endswith('.0') else repr(t)  # 브라우저 쪽 키 (2.0 → "2")
res = {}
for j in J:
    D = json.load(open(f'{V}/{j["key"]}/data.json'))['sizes'][SIZE]['blocks']
    for it in j['items']:
        b = next(x for x in D if x['id'] == it['block']); px = b['px']; n = b['text'].count('\n') + 1
        y0 = int(b['baseline'] - px * 1.0); y1 = int(b['baseline'] + ((n - 1) * (b.get('lh') or 1.2) + 0.35) * px)
        if b.get('track'): y0 += int(b['track'][-1][2]); y1 += int(b['track'][-1][2])
        col = np.array([int(b.get('color', '#FFFFFF')[i:i + 2], 16) for i in (1, 3, 5)], float)
        key = f'{j["key"]}@{js(it["t"])}'
        o = orig_rows(j['key'], it['t'], col)[y0:y1].sum(); a = sum(runs[0][key][y0:y1]); c = sum(runs[0.02][key][y0:y1])
        if a < 300 or o < 300 or a == c: continue
        k = (a - o) / ((a - c) / 0.02)
        res[(j['key'], b['id'])] = max(-0.03, min(0.04, round(k, 4)))
        print(f'{key:24} {b["id"]:12} 원본 {o:8.0f} 빌더 {a:8.0f} ({a / o:5.3f}) → thin {k:+.4f}')
# 사이즈 모두에 같은 블록 값
for key in {k for k, _ in res}:
    p = f'{V}/{key}/data.json'; d = json.load(open(p)); d.pop('thin', None)
    for b in d['sizes'][SIZE]['blocks']:
        if (key, b['id']) in res: b['thin'] = res[(key, b['id'])]
    json.dump(d, open(p, 'w'), indent=1, ensure_ascii=False)
json.dump({f'{a}/{b}': v for (a, b), v in res.items()}, open(f'{W}/thin-result-{SIZE}.json', 'w'), indent=1)
