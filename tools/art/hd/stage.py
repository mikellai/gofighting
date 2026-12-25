"""戰鬥場景的海鷗動畫，每個邏輯單位 4 px。港灣圖層由 ../harbor.py 產生。
用法：python3 tools/art/hd/stage.py"""
import os, sys, numpy as np
sys.dont_write_bytecode = True
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, map_coordinates
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'public', 'assets', 'stage'); K = 4; HZ = 152; T = 192
hx = lambda s: np.array([int(s[i:i + 2], 16) for i in (0, 2, 4)], float)
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def ramp(v, stops):
    p = [s[0] for s in stops]; c = np.array([hx(s[1]) for s in stops]); return np.stack([np.interp(v, p, c[:, i]) for i in range(3)], -1)
def noise(seed, w, h, sx, sy, oct=5, y0=0):
    """w×h 為像素；sx、sy 為特徵尺寸（邏輯單位）"""
    r = np.random.RandomState(seed); o = np.zeros((h, w), np.float32); a = 1.; yy, xx = np.mgrid[0:h, 0:w].astype(np.float32) / K
    for k in range(oct):
        g = r.rand(int(h / K / sy * 2 ** k) + 6, int(w / K / sx * 2 ** k) + 6).astype(np.float32); o += a * map_coordinates(g, [yy / sy * 2 ** k + 1, xx / sx * 2 ** k + 1], order=2, mode='wrap'); a *= .5
    return (o - o.mean()) / o.std()
def grid(w, h): return np.mgrid[0:h * K, 0:w * K].astype(np.float32)[::-1] / K
def save(a, n, **k):
    im = a if isinstance(a, Image.Image) else Image.fromarray(np.clip(a, 0, 255).round().astype(np.uint8)); im.save(os.path.join(OUT, n + '.webp'), quality=92, method=5, alpha_quality=96, **k); print(n, im.size, im.mode, os.path.getsize(os.path.join(OUT, n + '.webp')) // 1024, 'KB')
class Pen:
    """以邏輯單位作畫，內部 2 倍超取樣"""
    def __init__(s, w, h): s.w, s.h = w, h; s.im = Image.new('RGBA', (w * K * 2, h * K * 2)); s.d = ImageDraw.Draw(s.im)
    def c(s, c): return tuple(int(v) for v in hx(c)) + (255,) if isinstance(c, str) else tuple(int(v) for v in c)
    def p(s, q): return [(x * K * 2, y * K * 2) for x, y in q]
    def poly(s, q, c): s.d.polygon(s.p(q), fill=s.c(c))
    def rect(s, x0, y0, x1, y1, c): s.poly([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], c)
    def line(s, q, c, w): s.d.line(s.p(q), fill=s.c(c), width=max(1, int(w * K * 2)), joint='curve')
    def ell(s, x0, y0, x1, y1, c): s.d.ellipse(s.p([(x0, y0), (x1, y1)]), fill=s.c(c))
    def out(s):
        a = np.asarray(s.im, np.float32); a = a.reshape(s.h * K, 2, s.w * K, 2, 4); al = a[..., 3:]; pm = (a[..., :3] * al).mean((1, 3)); m = al.mean((1, 3)); return np.dstack([pm / np.maximum(m, 1e-3), m])
def gull():
    """四格振翅，每格 20×12 單位"""
    p = Pen(80, 12)
    for i, (m, t_) in enumerate(((2.2, 3.4), (4.2, 6.), (6.4, 8.8), (4.4, 6.6))):
        c = i * 20 + 10
        for s in (-1, 1):
            q = [(c, 6.6)] + [(c + s * 9 * k, 6.6 + (m - 6.6) * np.sin(k * 1.9) * 1.05 + (t_ - m) * k ** 2) for k in np.linspace(0, 1, 14)]; up = [(x, y - .1) for x, y in q]; dn = [(c + (x - c) * .97, y + 1.5 * (1 - abs(x - c) / 9.4) + .1) for x, y in q[::-1]]; p.poly(up + dn, 'cfc0d4'); p.line(up, 'ffd6a0', .3)
        p.ell(c - 1.6, 5.8, c + 1.9, 8, 'e8dcdc')
    save(p.out(), 'gull')
if __name__ == '__main__':
    for n in sys.argv[1:] or ('gull',): globals()[n]()
