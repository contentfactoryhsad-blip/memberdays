import json, sys
KEEP = {'10:30', 'Message', 'Remind me'}
def flat(d, comp_name, size=None):
    C = {}
    for c in d['comps']: C.setdefault(c['name'], []).append(c)
    def walk(c, off, lo, hi, path):
        out = []
        for l in c['layers']:
            if not l['enabled']: continue
            a, z = max(l['in'] + off, lo), min(l['out'] + off, hi)
            if z <= a: continue
            if 'text' in l:
                t = l['text'].strip()
                if t in KEEP or 'guide layer' in t: continue
                out.append(dict(text=t, font=l['font'], size=l['fontSize'], scale=l['scale'][0], fill=l.get('fill'), tIn=round(a, 3), tOut=round(z, 3), just=l.get('just'), comp=c['name'], layer=l['name'], path=path))
            elif l.get('sourceIsComp') and not l['source'].startswith('ui'):
                sub = C[l['source']][0]
                out += walk(sub, l['start'] + off, a, z, path + '>' + l['source'])
        return out
    c = next(x for x in d['comps'] if x['name'] == comp_name)
    return walk(c, 0, 0, c['dur'], '')
if __name__ == '__main__':
    key = sys.argv[1]
    d = json.load(open(f'insp-{key}.json'))
    for c in d['comps']:
        if '(modify)' in c['name'] and c['w'] == 1080 and c['h'] == 1920:
            print('==', key, c['name'], round(c['dur'], 2))
            for t in sorted(flat(d, c['name']), key=lambda x: x['tIn']):
                print(f"   {t['tIn']:6.2f}-{t['tOut']:6.2f} {t['text'][:55]!r:58} {t['font']} {t['size']:.0f}x{t['scale']:.0f}% {t['path']}")
