# vcheck.py <folder> <key> <id> — data.json 장면 시각마다 원본|빌더 이미지
import json, subprocess, sys, os
folder, key, vid = sys.argv[1:4]
R='/Users/jungjun.park/Desktop/Project/2026/04.AX/Claude Code/15 2027 Memberdays'
S='/private/tmp/claude-501/s/953090049543/scratchpad'
d=json.load(open(f'{R}/public/assets/memberdays/video/{key}/data.json'))
sizes=sys.argv[4].split(',') if len(sys.argv)>4 else ['1080x1920','1920x1080']
times={}
for sz in sizes:
    bl=d['sizes'][sz]['blocks']; ts=[]
    for sc in d['scenes']:
        b=[x for x in bl if x['scene']==sc['n']]
        if not b: continue
        a=max(x['tIn'] for x in b); z=min(x['tOut'] for x in b)
        ts.append(round(a+(z-a)*0.6,2))
    times[sz]=ts
subprocess.run(['node',f'{S}/vcheck.mjs',json.dumps([dict(id=vid,key=key,sizes=sizes,times=times)])],check=True,capture_output=True)
src=f'{R}/source/{folder}'
import glob
rows=[]
for sz in sizes:
    o=[f for f in glob.glob(f'{src}/*.mp4') if sz.replace('x','×') in f][0]
    pairs=[]
    for t in times[sz]:
        of=f'{S}/vchk/{key}-{sz}-{t}-o.jpg'
        subprocess.run(['ffmpeg','-v','error','-y','-ss',str(t),'-i',o,'-frames:v','1',of])
        pairs += [of, f'{S}/vchk/{key}-{sz}-{t}.jpg']
    h=360
    inputs=sum([['-i',p] for p in pairs],[])
    flt=''.join(f'[{i}]scale=-2:{h}[s{i}];' for i in range(len(pairs)))+''.join(f'[s{i}]' for i in range(len(pairs)))+f'hstack={len(pairs)}'
    out=f'{S}/vchk/{key}-{sz}-row.jpg'
    subprocess.run(['ffmpeg','-v','error','-y',*inputs,'-filter_complex',flt,out],check=True)
    rows.append(out)
print('\n'.join(rows))
