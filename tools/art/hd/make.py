"""產生戰鬥角色圖集。用法：
  python3 tools/art/hd/make.py rex rin            全部影格（約 10 分鐘，六個程序）
  python3 tools/art/hd/make.py --sheet rex out.png idle 5LP ...   只輸出預覽"""
import json, os, sys
for k in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'MKL_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS'): os.environ[k] = '1'
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE]; sys.path.append(os.path.join(HERE, '..'))
import numpy as np
from multiprocessing import Pool
from PIL import Image
from rig import Rex, Rin, simulate
from poses import build as poses, LOOPS, TICKS
from shade import *
import rex as R3
OUTD = os.path.join(HERE, '..', '..', '..', 'public', 'assets', 'fighters')
CLS = {'rex': Rex, 'rin': Rin}; SMC = {'rex': ((178, 44, 34), (255, 122, 66), (255, 232, 176)), 'rin': ((24, 96, 128), (66, 210, 206), (226, 255, 248))}
def body(name):
    if name == 'rex': return R3
    import rin; return rin
def one(a):
    name, J, ch = a; B = body(name); L = CLS[name].L; p = lift3(J, L, name); p['chains'] = ch; parts = B.build(p); res = OUT * 2; s = surface(parts, VIEW, B.TH, B.SPEC, B.EY); k = J['p']['sm']; sm = ribbon(J, VIEW, SMC[name], res, 'w' in k) if k else None
    out = []
    for alt in (False, True):
        im = paint(*s, B.lut(alt), sm); im[int((VIEW[3] + 1.2) * OUT):] = 0; out.append(im)
    ys, xs = np.where(out[0][..., 3] > 6); b = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1); return b, [i[b[1]:b[3], b[0]:b[2]].copy() for i in out]
def lift3(J, L, name): q = R3.lift(J, L, name == 'rin'); q.update(ua=L['ua'], fa=L['fa'], th=L['th'], sh=L['sh'], rin=name == 'rin'); return q
def anims(name):
    F_ = CLS[name]; f = F_(); return {n: list(zip([x for x, _ in s], simulate(f, [p for _, p in s], n in LOOPS))) for n, s in poses(F_).items()}
def sheet(name, path, names):
    An = anims(name); C = [(n, i, x) for n in names for i, x in enumerate(An[n])]
    with Pool(6) as pool: ims = pool.map(one, [(name, *x[1]) for _, _, x in C], 1)
    cw, chh = 170 * OUT, 178 * OUT; W = max(len(An[n]) for n in names) * cw; im = Image.new('RGBA', (W, chh * len(names)), '#7a5a80')
    for (n, i, _), (b, (a, _)) in zip(C, ims): im.alpha_composite(Image.fromarray(a), (max(0, i * cw + (b[0] - (128 - 80) * OUT)), max(0, names.index(n) * chh + b[1] - (220 - 170) * OUT)))
    im.save(path)
def full(name):
    An = anims(name); jobs, keys, man = [], {}, {}
    for n, s in An.items():
        fr = []
        for i, (ph, (J, ch)) in enumerate(s):
            k = repr([(q, np.round(np.asarray(v, float), 2).tolist()) for q, v in sorted(J.items()) if q not in ('p', 'smear')]) + repr(sorted(J['p'].items())) + repr([(q, np.round(v, 1).tolist()) for q, v in sorted(ch.items())])
            if k not in keys: keys[k] = len(jobs); jobs.append((name, J, ch))
            fr.append(dict(f=keys[k], phase=ph, ticks=LOOPS.get(n) or (TICKS[n][i] if n in TICKS else 3)))
        man[n] = dict(loop=n in LOOPS, frames=fr, events=[dict(frame=next(i for i, q in enumerate(fr) if q['phase'] == 'a'), type='active')] if any(q['phase'] == 'a' for q in fr) else [])
    ims = []
    with Pool(6) as pool:
        for i, x in enumerate(pool.imap(one, jobs, 2)):
            ims.append(x)
            if i % 25 == 0: print(name, i, '/', len(jobs), flush=True)
    S = 4096; pos = [None] * len(ims); pg = 0; x = y = 2; rh = 0                                   # 裝箱，單頁不超過 4096
    for i in sorted(range(len(ims)), key=lambda i: -ims[i][1][0].shape[0]):
        h, w = ims[i][1][0].shape[:2]
        if x + w + 2 > S: x, y, rh = 2, y + rh + 2, 0
        if y + h + 2 > S: pg, x, y, rh = pg + 1, 2, 2, 0
        pos[i] = (pg, x, y); x += w + 2; rh = max(rh, h)
    tex = {}
    for q, pal in enumerate(('p1', 'p2')):
        P_ = [np.zeros((S, S, 4), np.uint8) for _ in range(pg + 1)]
        for (g, x, y), (b, im) in zip(pos, ims): P_[g][y:y + im[q].shape[0], x:x + im[q].shape[1]] = im[q]
        tex[pal] = []
        for g, a in enumerate(P_): hh = int(np.where(a[..., 3].any(1))[0].max()) + 3; fn = f'{name}_{pal}_{g}.webp'; Image.fromarray(a[:min(S, hh)]).save(os.path.join(OUTD, fn), quality=90, method=5, alpha_quality=95); tex[pal].append(fn)
    js = dict(name=name, status='generated', source='tools/art/hd/make.py', scale=OUT, filter='linear', cell=256, pivot=[128, 220], textures=tex, rects=[[int(x), int(y), im[0].shape[1], im[0].shape[0], g] for (g, x, y), (b, im) in zip(pos, ims)], pivots=[[int(128 * OUT - b[0]), int(220 * OUT - b[1])] for b, _ in ims], anims=man)
    json.dump(js, open(os.path.join(OUTD, name + '.json'), 'w'), separators=(',', ':')); print(name, len(ims), '影格', pg + 1, '頁')
    for n, a in man.items():
        r = [(ims[q['f']][0][2]) / OUT - 128 for q in a['frames'] if q['phase'] == 'a']
        if r: print('  ', n, 'reach', round(max(r), 1))
if __name__ == '__main__':
    if sys.argv[1] == '--sheet': sheet(sys.argv[2], sys.argv[3], sys.argv[4:])
    else:
        for n in sys.argv[1:]: full(n)
