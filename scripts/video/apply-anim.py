# anims.json 의 문구 효과를 data.json 블록에 넣는다 (다시 측정하지 않는 Shorts 용). "*" = 모든 블록, "_tOut" = 보이는 끝 시간 바꿈, "_bySize" = 사이즈별 tIn·track
# 사용: python3 apply-anim.py [key …]   (없으면 anims.json 의 전부)
import json, os, sys
here = os.path.dirname(os.path.abspath(__file__))
A = json.load(open(os.path.join(here, 'anims.json')))
V = os.path.join(here, '..', '..', 'public', 'assets', 'memberdays', 'video')
for key in sys.argv[1:] or [k for k in A if k != '_']:
    p = os.path.join(V, key, 'data.json'); d = json.load(open(p)); n = 0
    for size, s in d['sizes'].items():
        if os.path.exists(os.path.join(V, key, f'matte-{size}.mp4')): s['matte'] = f'matte-{size}.mp4'  # 앞 레이어 (webmatte.sh)
        for b in s['blocks']:
            a = A[key].get(b['id']) or A[key].get('*')
            if not a: continue
            a = dict(a); t = a.pop('_tOut', None); bs = a.pop('_bySize', {}).get(size, {}); behind = a.pop('_behind', False)
            b['anim'] = a; n += 1
            if t is not None: b['tOut'] = min(t, s['dur'])
            sh = a.pop('_tInAdd', 0)
            if sh and not b.get('_shifted'): b['tIn'] = round(b['tIn'] + sh, 3); b['_shifted'] = True  # 보이기 시작을 앞당김/늦춤 (한 번만)
            if 'tIn' in bs: b['tIn'] = bs['tIn']  # _bySize: 사이즈마다 다른 값 (track 경로·보이기 시작)
            if 'track' in bs: b['track'] = bs['track']
            if 'tOut' in bs: b['tOut'] = bs['tOut']
            if 'anim' in bs: b['anim'] = bs['anim']  # 사이즈만 효과가 다를 때 (Pre KV 1920 와이프)
            if behind and s.get('matte'): b['behind'] = True  # 앞 레이어(matte) 뒤로 — videoMode.js paintBehind
    json.dump(d, open(p, 'w'), indent=1, ensure_ascii=False)
    print(key, n)
