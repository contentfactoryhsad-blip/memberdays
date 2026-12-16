import subprocess, glob, sys
from PIL import Image
S, key, src, cx, cy, cw, ch, out = sys.argv[1], sys.argv[2], sys.argv[3], *map(int, sys.argv[4:8]), sys.argv[8]
fs = sorted(glob.glob(f'{S}/vchk/{key}-1080x1920-*.jpg'), key=lambda f: float(f.rsplit('-', 1)[1][:-4]))
cols = []
for f in fs:
    t = float(f.rsplit('-', 1)[1][:-4])
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(t), '-i', src, '-frames:v', '1', f'{S}/vchk/o.png'])
    o = Image.open(f'{S}/vchk/o.png').convert('RGB').crop((cx, cy, cx + cw, cy + ch)); b = Image.open(f).convert('RGB').crop((cx, cy, cx + cw, cy + ch))
    sc = 320 / cw; o = o.resize((320, int(ch * sc))); b = b.resize((320, int(ch * sc)))
    c = Image.new('RGB', (320, o.height * 2 + 3), 'yellow'); c.paste(o, (0, 0)); c.paste(b, (0, o.height + 3)); cols.append(c)
g = Image.new('RGB', (len(cols) * 323, cols[0].height), 'black')
for i, c in enumerate(cols): g.paste(c, (i * 323, 0))
g.save(out, quality=88)
