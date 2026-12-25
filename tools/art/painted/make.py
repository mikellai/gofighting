"""由 Breakwater_Fighters_demo 與 Breakwater_Fighters_Expansion 每人 18 張手繪動作圖產生角色圖集。
  python3 tools/art/painted/make.py                           六位角色全部影格，寫入 public/assets/fighters
  python3 tools/art/painted/make.py --sheet out.png rex 5HP …  只輸出預覽（P2 用 --sheet2）；紅線為判定距離
每張圖只做一次取樣；缺的姿勢以腰帶為界組合上下半身，或轉動手臂與踢腿。"""
import json, os, subprocess, sys
for k in ('OPENBLAS_NUM_THREADS', 'OMP_NUM_THREADS', 'VECLIB_MAXIMUM_THREADS'): os.environ[k] = '1'
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw
from parts import Char, alt, ROOT
from poses import build
from roster import BELT, CHARS
U = 2.86; K = float(os.environ.get('PAINTED_K', 3.5)); Z = K / U; CW, CH, OX, OY = 1000, 960, 440, 800      # 原圖每單位像素、輸出每單位像素、畫布與腳底原點
OUTD = os.path.join(ROOT, 'public', 'assets', 'fighters')
T = lambda x, y: np.array([[1, 0, x], [0, 1, y], [0, 0, 1.]]); S = lambda x, y: np.diag([x, y, 1.])
def R(d): c, s = np.cos(np.radians(d)), np.sin(np.radians(d)); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1.]])
def about(p, m): return T(*p) @ m @ T(-p[0], -p[1])
ap = lambda m, p: (m @ (p[0], p[1], 1.))[:2]

def layers(C, q):
    """姿勢描述 → [(圖, 原圖到姿勢座標的矩陣)]，由後往前"""
    d = C.d; n = q['low']; ph = q.get('ph'); L = []; I = np.eye(3); up = q.get('up'); kick = q.get('leg'); b = d['belt'].get(n, (*C.pivot[n], 0))
    def limb(src, poly, joint, end, m0, rot, k):
        """沿肢體方向縮短，手腳本身不變形"""
        e = np.degrees(np.arctan2(end[1] - joint[1], end[0] - joint[0])); base = m0 @ about(joint, R(rot)); sq = about(joint, R(e) @ S(k, 1) @ R(-e)); ends = np.subtract(end, joint) * (k - 1); far = [(end[0] - 3, 0), (999, 0), (999, 999), (end[0] - 3, 999)]; near = [(0, 0), (end[0] + 3, 0), (end[0] + 3, 999), (0, 999)]
        im = C.part(src, ph, poly); a = np.asarray(im).copy(); mk = C.mask(im.size, near); a[..., 3] = (a[..., 3] * mk).round(); f = np.asarray(im).copy(); f[..., 3] = (f[..., 3] * C.mask(im.size, far)).round()
        return [(Image.fromarray(a, 'RGBA'), base @ sq), (Image.fromarray(f, 'RGBA'), base @ T(*ends))]
    legs = []
    if n == 'kick-extend' and (kick or q.get('fold')):
        r, k = kick or (0, 1); kn = d['knee']; legs = limb(n, d['leg'], d['hip'], d['ankle'], I, r, k)
        if q.get('fold'):
            H = C.im[n].height; W = C.im[n].width; shin = [(0, kn[1] - 16), (W, kn[1] - 16), (W, H), (0, H)]; sh = C.part(n, ph, shin, d['legcut'])
            if 'round' in d: sm = np.asarray(sh).copy(); sy, sx = np.mgrid[:H, :W]; sm[..., 3] = (sm[..., 3] * np.clip(np.where(sy > kn[1], 1, d['round'] - np.hypot(sx - kn[0], sy - kn[1])), 0, 1)).round(); sh = Image.fromarray(sm, 'RGBA')
            L.append((sh, about(kn, R(q['fold'])))); a = C.part(n, ph, None, d['legcut']).copy(); m = np.asarray(a).copy(); y = np.arange(H)[:, None]; m[..., 3] = (m[..., 3] * (np.clip((kn[1] + 14 - y) / 3, 0, 1) if 'round' not in d else np.clip(np.where(y < kn[1], 1, d['round'] - np.hypot(np.arange(W)[None] - kn[0], y - kn[1])), 0, 1))).round(); L.append((Image.fromarray(m, 'RGBA'), I))
        else: L.append((C.part(n, ph, None, d['legcut']), I))
    elif kick:      # 蹲姿：前腿換成踢腿
        L.append((C.part(n, ph, d['low'][n] if up else None, d['crouchcut']), I)); t = d['crouchhip']; legs = limb('kick-extend', d['leg'], d['hip'], d['ankle'], T(t[0] - d['hip'][0], t[1] - d['hip'][1]), *kick)
    elif up: L.append((C.part(n, ph, d['low'][n]), I))
    elif 'arm' in q: L.append((C.part(n, ph, None, d['armcut']), I))
    else: L.append((C.im[n] if ph is None else C.sway(n, ph), I))
    if legs: L[-1:] = [L[-1], *legs]
    m = I
    if up:
        u = d['belt'][up]; m = T(b[0], b[1]) @ R(q.get('ur', 0) + b[2] * q.get('follow', 0) - u[2] * q.get('follow', 0)) @ T(-u[0], -u[1]); L.append((C.part(up, ph, d['up'][up], d['armcut'] if 'arm' in q else None), m))
    if 'arm' in q: r, k = q['arm']; L += limb('punch-extend', d['arm'], d['shoulder'], d['wrist'], m, r, k)
    return L, b

def draw(C, q):
    """→ 影像與水平位移；攻擊有效格會把拳腳前緣移到 tip"""
    L, b = layers(C, q); px, py = C.pivot[q['low']]; g = about(b[:2], R(q.get('rot', 0)) @ S(q.get('sx', 1), q.get('sy', 1))); base = T(OX, OY) @ S(Z, Z) @ T(-px, -py)
    def paint(M, ims, z=1):
        """z<1：低解析度試算，只用來量邊界"""
        o = Image.new('RGBA', (int(CW * z), int(CH * z)))
        for im, m in ims: i = np.linalg.inv(S(z, z) @ M @ m); o.alpha_composite(im.transform(o.size, Image.AFFINE, i[:2].ravel(), Image.BICUBIC))
        return o
    M = base @ g; a = np.asarray(paint(M, L, .5))[..., 3] > 100; ys = np.where(a.any(1))[0] * 2 + 1; dy = 0 if q.get('lift') is None else -q['lift'] * K
    dy += OY + 2 * Z - ys[-1] if q.get('lift') is None else 0
    dx = q.get('dx', 0) * K
    if 'tip' in q: xs = np.where(a.any(0))[0] * 2 + 1; dx = (q['tip'] - (xs[-1] - OX) / K) * K
    M = T(dx, dy) @ M; out = [paint(M, L)]
    if q.get('smear'):      # 出手瞬間的殘影
        for j, o in enumerate(out):
            acc = np.zeros((CH, CW, 4)); w = 0
            t = np.asarray(o, float).copy(); t[..., :3] *= t[..., 3:] / 255
            for k in range(1, 13): acc += np.roll(t, -int(k * 3.6 * q['smear']), 1) * (13 - k); w += 13 - k
            acc /= w; al = np.maximum(acc[..., 3:], 1); s = np.dstack([acc[..., :3] * 255 / al, acc[..., 3] * .5]).clip(0, 255).astype(np.uint8); r = Image.fromarray(s, 'RGBA'); r.alpha_composite(o); out[j] = r
    return out, dx / K
class Alt(Char):
    def __init__(s, c): super().__init__(c); s.im = {n: alt(c, n, i) for n, i in s.im.items()}
_C = {}
def work(a):
    c, q = a
    if c not in _C: _C[c] = (Char(c), Alt(c))
    P, A = _C[c]; o, dx = draw(P, q); q2 = {k: v for k, v in q.items() if k != 'tip'}
    if 'tip' in q: q2['dx'] = dx
    p, _ = draw(A, q2); a = np.asarray(o[0]); b = np.asarray(p[0]); al = a[..., 3] > 6; ys = np.where(al.any(1))[0]; xs = np.where(al.any(0))[0]; x0, y0, x1, y1 = xs[0], ys[0], xs[-1] + 1, ys[-1] + 1
    solid = np.where((a[..., 3] > 200).any(0))[0][-1]; return (int(x0), int(y0), int(x1), int(y1)), a[y0:y1, x0:x1].copy(), b[y0:y1, x0:x1].copy(), round(dx, 1), round((solid - OX) / K, 1)
def render(jobs):
    key = {}; uniq = []; idx = []
    for j in jobs:
        k = json.dumps(j, sort_keys=True)
        if k not in key: key[k] = len(uniq); uniq.append(j)
        idx.append(key[k])
    with ProcessPoolExecutor(5) as ex: return list(ex.map(work, uniq, chunksize=6)), idx
def sheet(path, c, names, second, per=9):
    """每種動作只列不重複的影格"""
    An, TIP = build(c); names = names or list(An); G = []
    for n in names:
        seen = []
        for ph, q, _ in An[n]['f']:
            if q not in seen: seen.append(q); G.append((n, ph, q))
    Rr, idx = render([(c, q) for _, _, q in G]); k = .33; cw, ch = int(165 * K * k), int(168 * K * k); W = Image.new('RGBA', (per * cw, -(-len(G) // per) * ch), '#56708a'); d = ImageDraw.Draw(W)
    for j, (n, ph, q) in enumerate(G):
        bx, a, b, dx, tip = Rr[idx[j]]; im = Image.fromarray(b if second else a); im = im.resize((max(1, int(im.width * k)), max(1, int(im.height * k))), 1); X = (j % per) * cw; Y = j // per * ch; gx = X + 78 * K * k; gy = Y + 162 * K * k
        W.paste(im, (int(gx + (bx[0] - OX) * k), int(gy + (bx[1] - OY) * k)), im); d.line([(X, gy), (X + cw, gy)], fill='#8fa6bb'); d.line([(gx, gy), (gx, gy + 6)], fill='white', width=2); d.text((X + 4, Y + 2), f'{n} {ph} {dx:+}', fill='white')
        if ph == 'a' and n in TIP: t = gx + TIP[n] * K * k; d.line([(t, gy - 30), (t, gy)], fill='red')
    W.convert('RGB').save(path)
def full(c):
    for f in os.listdir(OUTD):      # 只清掉同角色的舊分頁
        if f.startswith(c + '_p') and f.endswith('.webp'): os.remove(os.path.join(OUTD, f))
    An, TIP = build(c); J = [(c, q) for n in An for _, q, _ in An[n]['f']]; ims, idx = render(J); S_ = 4096; pos = [None] * len(ims); g = 0; x = y = 2; rh = 0
    for i in sorted(range(len(ims)), key=lambda i: -ims[i][1].shape[0]):
        h, w = ims[i][1].shape[:2]
        if x + w + 2 > S_: x, y, rh = 2, y + rh + 2, 0
        if y + h + 2 > S_: g, x, y, rh = g + 1, 2, 2, 0
        pos[i] = (g, x, y); x += w + 2; rh = max(rh, h)
    tex = {}
    for q, pal in enumerate(('p1', 'p2')):
        pg = [np.zeros((S_, S_, 4), np.uint8) for _ in range(g + 1)]; tex[pal] = []
        for (k, x, y), im in zip(pos, ims): a = im[1 + q]; pg[k][y:y + a.shape[0], x:x + a.shape[1]] = a
        for k, a in enumerate(pg): f = f'{c}_{pal}_{k}.webp'; Image.fromarray(a[:min(S_, int(np.where(a[..., 3].any(1))[0].max()) + 3)]).save(os.path.join(OUTD, f), quality=86, method=5, alpha_quality=90); tex[pal].append(f)
    man = {}; i = 0
    for n, d in An.items():
        fr = []
        for ph, q, t in d['f']: fr.append(dict(f=idx[i], phase=ph, ticks=t)); i += 1
        A = [j for j, f in enumerate(fr) if f['phase'] == 'a']; man[n] = dict(loop=d['loop'], frames=fr, events=[dict(frame=A[0], type='active')] if A else [])
    json.dump(dict(name=c, status='painted', source='tools/art/painted/make.py', scale=K, filter='linear', cell=256, pivot=[128, 220], textures=tex, rects=[[x, y, im[1].shape[1], im[1].shape[0], k] for (k, x, y), im in zip(pos, ims)], pivots=[[OX - im[0][0], OY - im[0][1]] for im in ims], anims=man), open(os.path.join(OUTD, c + '.json'), 'w'), separators=(',', ':'))
    print(c, len(ims), '影格', g + 1, '頁')
if __name__ == '__main__':
    a = sys.argv[1:]
    if a and a[0] in ('--sheet', '--sheet2'): sheet(a[1], a[2], a[3:], a[0] == '--sheet2')
    else:
        for c in a or CHARS:
            if c in BELT and 'PAINTED_K' not in os.environ: subprocess.run([sys.executable, __file__, c], env={**os.environ, 'PAINTED_K': str(U)}, check=True)      # 追加角色以原圖解析度輸出，不放大，節省下載量
            else: full(c)
