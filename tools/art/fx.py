"""格反光圈與塵土特效（火花、砲焰、弧光在 hd/effects.py）。硬邊三至四階色塊，不使用模糊。"""
import numpy as np
K = 1                                 # 每單位取樣數；高解析版由 hd/effects.py 設定
from PIL import Image
from canvas import hexrgb

TEAL = ['#14506a', '#1fa79c', '#5af0dc', '#f2fffa']
DUST = ['#4b4567', '#7a6a88', '#a89098', '#d8b8a4']


def mg(w, h): Y, X = np.mgrid[0:h * K, 0:w * K]; return (X + .5) / K, (Y + .5) / K
def blank(w, h): return np.zeros((h * K, w * K, 4), np.uint8)
def grid(w, h): X, Y = mg(w, h); return X - w / 2, Y - h / 2
def paint(a, m, c): a[m] = (*hexrgb(c), 255)


def ring(frames=6, pal=TEAL):
    out = []
    for f in range(frames):
        k = (f + 1) / frames; n = 96; X, Y = grid(n, n); r = np.hypot(X, Y * 1.0); R = 10 + 36 * (1 - (1 - k) ** 2); th = 9 * (1.1 - k); a = blank(n, n)
        for i, s in enumerate((1, .7, .42, .18)): paint(a, np.abs(r - R) < th * s / 2, pal[i])
        an = np.arctan2(Y, X); a[((an * 6 + f) % 2.1 < .5) & (k > .4)] = 0; out.append(a)
    return out


def dust(frames=5):
    out = []; rng = np.random.RandomState(9); P = [(rng.rand() * 2 - 1, rng.rand(), 3 + rng.rand() * 4) for _ in range(9)]
    for f in range(frames):
        k = (f + 1) / frames; w, h = 56, 24; X, Y = mg(w, h); a = blank(w, h)
        for i, s in enumerate((1, .7, .4)):
            for px, py, r in P:
                x, y, rr = 28 + px * (8 + 18 * k), 21 - py * 12 * k, r * (1.15 - k) * s; paint(a, (X - x + i * .6) ** 2 + (Y - y + i * .6) ** 2 < rr * rr, DUST[i + 1])
        a[22 * K:] = 0; out.append(a)
    return out


def build():
    """名稱 -> (影格清單, 錨點)。錨點為特效對齊位置。"""
    F = {}
    F['parry'] = (ring(), (48, 48)); F['dust'] = (dust(), (28, 21))
    return F
