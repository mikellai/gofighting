"""連打受擊圖：天雷極限拳、鳳凰亂舞的地面連打中，守方輪流播放的頭部、腹部、側面三張。取自 provide_data/0101/Combo_Hit_Batch01.zip。
另成一頁 specials/{角色}_hit_{p1,p2}.webp，接在 {角色}.json 的 arts 之後；沒有素材的角色沿用原本的後仰圖。
  python3 tools/art/painted/hits.py [角色…]   只重做受擊圖，不動其他圖集"""
import io, json, os, sys, zipfile
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from PIL import Image
from scipy.ndimage import label
import parts, rin6
ZIPS = ('Combo_Hit_Batch01.zip',); DIR = os.path.join(parts.ROOT, 'provide_data', '0101'); OUT = os.path.join(parts.ROOT, 'public', 'assets', 'specials')
# 清單以站高 390 像素換算；再以臉部大小對齊待機圖（1 為不調整），同一角色三張共用
HEAD = dict(kenji=1.0, rin=1.0)
def load():
    """角色 → (三張圖與定位點, 站高像素)"""
    out = {}
    for name in ZIPS:
        with zipfile.ZipFile(os.path.join(DIR, name)) as z:
            man = json.loads(z.read('manifest.json')); assert man['sourceFacing'] == 'right' and man['sequence'] == [0, 1, 2]
            for c, q in man['characters'].items():
                fr = []
                for f in q['frames']:
                    a = np.asarray(Image.open(io.BytesIO(z.read(f['file']))).convert('RGBA').crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))).copy(); a[a[..., 3] < 6] = 0
                    L, n = label(a[..., 3] > 0); size = np.bincount(L.ravel(), minlength=n + 1); drop = size < 60; drop[0] = False; a[drop[L]] = 0      # 去背殘留的零星雜點
                    ys, xs = np.where(a[..., 3] > 0); x0, y0 = int(xs.min()), int(ys.min()); fr.append((Image.fromarray(a[y0:ys.max() + 1, x0:xs.max() + 1], 'RGBA'), (f['pivotX'] - x0, f['pivotY'] - y0)))
                out[c.lower()] = fr, man['referenceHeight']
    return out
def alt(c, i, im): return rin6.alt(('HIT', i), im) if c == 'rin' else parts.alt(c, f'art-hit-{i}', im)
def build(c, d, src):
    """把受擊頁寫進角色清單 d"""
    fr, high = src[c]; m = json.load(open(os.path.join(parts.ROOT, 'public', 'assets', 'fighters', c + '.json'))); idle = m['pivots'][m['anims']['idle']['frames'][0]['f']][1] / m['scale']; px = high / idle * HEAD.get(c, 1)
    base = sum(len(q['rects']) for q in (d, d.get('throws'), d.get('arts')) if q); x, pos = 2, []
    for im, _ in fr: pos.append((x, 2)); x += im.width + 2
    size = (x, max(im.height for im, _ in fr) + 4); tex = {p: f'{c}_hit_{p}.webp' for p in ('p1', 'p2')}
    for pal in tex:
        o = Image.new('RGBA', size)
        for i, ((im, _), p) in enumerate(zip(fr, pos)): o.paste(im if pal == 'p1' else alt(c, i, im), p)
        o.save(os.path.join(OUT, tex[pal]), quality=92, method=5, alpha_quality=96)
    d['hits'] = dict(scale=round(px, 4), scales=[round(1 / px, 6)] * 3, ids=[f'HIT-{i}' for i in range(3)], textures=tex, rects=[[*p, *im.size] for (im, _), p in zip(fr, pos)], pivots=[p for _, p in fr])
    d['anims']['combo-hit'] = dict(loop=False, frames=[dict(f=base + i, phase='-', ticks=1) for i in range(3)], events=[]); return d
if __name__ == '__main__':
    src = load()
    for c in sys.argv[1:] or src:
        p = os.path.join(OUT, c + '.json'); d = build(c, json.load(open(p)), src); json.dump(d, open(p, 'w'), ensure_ascii=False, separators=(',', ':')); print(c, d['hits']['scale'], d['hits']['rects'], d['hits']['pivots'])
