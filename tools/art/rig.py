"""二維骨架：以髖部、雙手、雙腳目標做反向運動學，再交給 Canvas 逐零件上色。y 向上，原點為腳底錨點。"""
import math
import numpy as np
from canvas import Canvas, bez, line, CLOTH, LEATHER, SKIN
import heads

V = lambda x, y: np.array([x, y], float)


def rot(v, deg):
    r = math.radians(deg); c, s = math.cos(r), math.sin(r)
    return V(v[0] * c - v[1] * s, v[0] * s + v[1] * c)


def ik(a, b, l1, l2, prefer):
    """回傳中間關節與修正後末端。prefer 為希望關節偏向的方向向量。"""
    d = b - a; dist = float(np.hypot(*d)); mx = (l1 + l2) * 0.999
    if dist > mx: b = a + d / dist * mx; d = b - a; dist = mx
    mn = abs(l1 - l2) + 2.0
    if dist < mn: d = d / max(dist, 1e-3) * mn if dist > 1e-3 else V(mn, 0); b = a + d; dist = mn
    k = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    h = math.sqrt(max(0, l1 * l1 - k * k)); e = d / dist; n = V(-e[1], e[0])
    p, q = a + e * k + n * h, a + e * k - n * h
    return (p if np.dot(p - q, prefer) >= 0 else q), b


class Chain:
    """馬尾、腰帶、衣襬的延遲擺動。"""
    def __init__(self, n, seg, stiff, grav, rest):
        self.n, self.seg, self.stiff, self.grav, self.rest = n, seg, stiff, grav, rest; self.p = None

    def step(self, root, wind=0.0, sub=3, restdir=None):
        rest = restdir if restdir is not None else self.rest
        if self.p is None:
            self.p = np.array([root + V(*rest) * self.seg * i for i in range(self.n)]); self.q = self.p.copy()
        for _ in range(sub):
            v = (self.p - self.q) * 0.78; self.q = self.p.copy()
            self.p = self.p + v + V(wind, -self.grav)
            for i in range(1, self.n):
                k = self.stiff * (1 - i / self.n)
                self.p[i] = self.p[i] * (1 - k) + (root + V(*rest) * self.seg * i) * k
            self.p[0] = root
            for _ in range(4):
                for i in range(1, self.n):
                    d = self.p[i] - self.p[i - 1]; l = max(np.hypot(*d), 1e-3)
                    self.p[i] = self.p[i - 1] + d / l * self.seg
                self.p[:, 1] = np.maximum(self.p[:, 1], 2)
        return self.p.copy()


def smooth(pts, n=20):
    from canvas import catmull
    return catmull(np.asarray(pts), 5, closed=False)


DEFAULT = dict(hip=(-2, 71), lean=6, curve=3, tw=0.7, htw=0.6, head=0, face='n',
               nh=(9, -9), fh=(24, -8), nf=(-17, 0, 0), ff=(17, 0, 0), ne=(-.5, -1), fe=(-.3, -1),
               nk=(1, .2), fk=(1, .2), ng=0, fg=0, al=1.0, nl=1.0, ll=1.0, front='',
               hr=.35, ngs=1.0, fgs=1.0, nhd='', fhd='', sm='')
# al/nl/ll：遠手、近手、近腳的前縮比例
# hr：頭部跟隨軀幹旋轉的比例；ngs/fgs：拳頭縮放（衝擊格放大）；nhd/fhd='o'：張開手掌
# sm：拖影。nw/fw/nf/ff 指定肢端，從上一格的位置掃到本格；尾端 '-' 走直線、'>' 強制順時針（由上往前劈下），否則繞肩或髖走較短弧線


def mix(a, b, t):
    out = {}
    for k in {**a, **b}:
        x, y = a.get(k, DEFAULT[k]), b.get(k, DEFAULT[k])
        if k == 'sm': out[k] = ''                 # 拖影只屬於單一影格，不參與內插
        elif isinstance(x, str): out[k] = x if t < 0.5 else y
        elif isinstance(x, tuple): out[k] = tuple(p * (1 - t) + q * t for p, q in zip(x, y))
        else: out[k] = x * (1 - t) + y * t
    return out


def spin(f, pose, deg, c=(0, 72)):
    """整個姿勢繞 c 逆時針旋轉（正值為後空翻方向），四肢與偏好方向一併旋轉。"""
    p = {**DEFAULT, **pose}; ta = f.solve(p)['ta']; c = V(*c); o = dict(p)
    o['hip'] = tuple(c + rot(V(*p['hip']) - c, deg)); o['lean'] = p['lean'] - deg
    for k in ('nh', 'fh', 'ne', 'fe', 'nk', 'fk'): o[k] = tuple(rot(V(*p[k]), deg))
    for k in ('nf', 'ff'):
        x, y, a = p[k]; b = c + rot(V(x + 8, y) - c, deg); o[k] = (b[0] - 8, b[1], a + deg)
    o['hr'] = 1.0; o['head'] = p['head'] + (1 - p['hr']) * ta
    return o


def bend(a, b, c):
    """關節彎曲量 0..1，以及內側在零件切線的哪一邊（±1）。"""
    p, q = b - a, c - b; k = np.dot(p, q) / max(np.hypot(*p) * np.hypot(*q), 1e-3)
    return float(np.clip((1 - k) / 1.3, 0, 1)), (1 if p[0] * q[1] - p[1] * q[0] > 0 else -1)


def fold(t, u, v, B, end, reach=.38):
    """彎曲處：內側放射狀擠壓皺褶，外側布料繃緊受光。"""
    b, si = B; near = np.clip(1 - np.abs(t - end) / reach, 0, 1); q = u * si
    v = v - b * near * (q > -.25) * (tri(t * 6.5 + q * 1.1 * (1 if end else -1)) < .34) * .62
    v = v - b * np.clip(near * 1.6 - .6, 0, 1) * (q > .35) * .35
    return v + b * near * (q < -.35) * .26


def tri(x): return np.abs((x % 1.0) - 0.5) * 2


class Fighter:
    """共用骨架；子類別提供比例、材質與各零件的 uv 上色。"""
    L = dict(torso=46, ua=25, fa=23, th=36, sh=34)

    def solve(self, pose):
        p = {**DEFAULT, **pose}; L = self.L; J = {'p': p}
        P = V(*p['hip'])
        up = rot(V(0, 1), -p['lean'])
        N = P + up * L['torso']
        mid = P + up * L['torso'] * .52 + rot(up, 90) * p['curve']
        J['P'], J['N'], J['mid'] = P, N, mid
        td = N - mid; ta = math.degrees(math.atan2(-td[0], td[1]))
        fwd = rot(V(1, 0), ta); upn = rot(V(0, 1), ta)
        sw = L.get('sw', 10)
        J['ns'] = N - fwd * sw * p['tw'] - upn * 8
        J['fs'] = N + fwd * sw * .85 * p['tw'] - upn * 7
        J['nw'] = N + V(*p['nh']); J['fw'] = N + V(*p['fh'])
        J['nel'], J['nw'] = ik(J['ns'], J['nw'], L['ua'] * p['nl'], L['fa'] * p['nl'], V(*p['ne']))
        J['fel'], J['fw'] = ik(J['fs'], J['fw'], L['ua'] * p['al'], L['fa'] * p['al'], V(*p['fe']))
        hw = L.get('hw', 5)
        J['nhip'] = P + V(-hw * p['htw'], -2); J['fhip'] = P + V(hw * p['htw'], -1)
        for s in 'nf':
            x, y, a = p[s + 'f']
            ball = V(x + 8, y); an = ball + rot(V(-8, 8), a)
            an = an + V(0, max(0, -min((an + rot(V(q, -8), a))[1] for q in (-7.5, 13))))      # 鞋底不陷入地面
            J[s + 'kn'], J[s + 'an'] = ik(J[s + 'hip'], an, L['th'] * (p['ll'] if s == 'n' else 1), L['sh'] * (p['ll'] if s == 'n' else 1), V(*p[s + 'k'])); J[s + 'fa'] = a
        J['ta'] = ta; J['head'] = N + upn * 2 + fwd * 2; J['ha'] = (-p['head'] + ta * p['hr'] + 180) % 360 - 180
        return J

    def draw(self, J, chains, cv=None, headless=False):
        c = cv or Canvas(); p = J['p']
        order = ['farm', 'fleg', 'nleg', 'torso', 'head', 'narm']
        if p['front'] == 'farm': order = ['fleg', 'nleg', 'torso', 'head', 'farm', 'narm']
        if p['front'] == 'fleg': order = ['farm', 'nleg', 'torso', 'fleg', 'head', 'narm']
        if p['front'] == 'nleg': order = ['farm', 'fleg', 'torso', 'nleg', 'head', 'narm']
        if p['front'] == 'narmback': order = ['narm', 'farm', 'fleg', 'nleg', 'torso', 'head']
        self.back(c, J, chains)
        sm = p['sm'].rstrip('->'); at = {'nw': 'narm', 'fw': 'farm', 'nf': 'nleg', 'ff': 'fleg'}.get(sm)
        for o in order:
            if o == at and 'smear' in J: self.smear(c, J, sm)
            if o == 'farm': self.arm(c, J, 'f', 2)
            elif o == 'narm': self.arm(c, J, 'n', 7)
            elif o == 'fleg': self.leg(c, J, 'f', 3)
            elif o == 'nleg': self.leg(c, J, 'n', 4)
            elif o == 'torso': self.torso(c, J, chains)
            elif o == 'head' and not headless: self.head(c, J)
        return c

    def tip(self, J, k):
        if k[1] == 'w':
            d = J[k[0] + 'w'] - J[k[0] + 'el']; return J[k] + d / max(np.hypot(*d), 1e-3) * 5
        return J[k[0] + 'an'] + rot(V(4, -4.5), J[k[0] + 'fa'])

    def trail(self, prev, J):
        """由上一格到本格的掃掠路徑：主帶為拳／腳，副帶為前臂／小腿。"""
        k = J['p']['sm']; straight = k.endswith('-'); cw = k.endswith('>'); k = k.rstrip('->'); s = k[0]
        piv = J[s + 's'] if k[1] == 'w' else J[s + 'hip']
        def path(a, b):
            t = np.linspace(0, 1, 18)[:, None]
            if straight: return a * (1 - t) + b * t
            pa, pb = a - piv, b - piv; ra, rb = np.hypot(*pa), np.hypot(*pb); A = math.atan2(pa[1], pa[0]); D = (math.atan2(pb[1], pb[0]) - A + math.pi) % (2 * math.pi) - math.pi
            if cw and D > 0: D -= 2 * math.pi
            t = t[:, 0]; g = A + D * t; q = (ra + (rb - ra) * np.sqrt(t)) * (1 - .12 * np.sin(np.pi * t))
            lim = max(b[0], a[0]) - piv[0] - 1; x = np.cos(g) * q            # 拖影不得超出招式實際觸及距離
            return np.stack([piv[0] + np.minimum(x, max(lim, 1)), piv[1] + np.sin(g) * q], 1)
        mid = lambda Q: Q[s + 'el'] * .45 + Q[s + 'w'] * .55 if k[1] == 'w' else Q[s + 'kn'] * .45 + Q[s + 'an'] * .55
        J['smear'] = (path(self.tip(prev, k), self.tip(J, k)), None if straight or k[1] == 'f' else path(mid(prev), mid(J)))

    def smear(self, c, J, k):
        """硬邊拖影：前緣完整、尾端裂成數條，沿用肢體本身的色階。"""
        main, side = J['smear']; hand = k[1] == 'w'; m1, m2 = self.SMEAR[0 if hand else 1]
        def band(mat, lo, dim):
            def f(t, u, v):
                keep = t > lo + .42 * np.abs(((u * 1.25 + .2) % 1.0) - .5) * 2
                lv = .25 + .75 * t - dim - .5 * np.abs(u) - .45 * ((np.abs(u - .3) < .09) & (t < .8))
                return np.full(t.shape, mat, np.int16), lv, CLOTH, keep
            return f
        w = self.SMW[0 if hand else 1] * (J['p'][k[0] + 'gs'] if hand else 1)
        if side is not None: c.tube(side, [(0, 1), (.5, w * .7), (1, w * .9)], [(0, 1), (.5, w * .7), (1, w * .9)], band(m2, .45, .45), 40, contour=False, caps=(0, 0))
        c.tube(main, [(0, .8), (.5, w * .75), (1, w)], [(0, .8), (.5, w * .75), (1, w)], band(m1, .22, 0), 41, contour=False, caps=(0, 0))


class Rex(Fighter):
    L = dict(torso=45, ua=24, fa=23, th=36, sh=34, sw=11, hw=5)
    SKINM, HAIR, JACK, TANK, GLOVE, STRAP, PANT, BELT, BOOT, SOLE, METAL, EYE = range(12)
    SMEAR = ((GLOVE, JACK), (BOOT, PANT)); SMW = (7.6, 6.4)
    CH = {'flap': lambda: Chain(4, 5, .55, .25, (-.45, -.9))}
    PAL = [
        ['#4a1f2b', '#8e4a45', '#c97f5e', '#e8ab7e', '#fbd6a8', '#ffe4b4'],
        ['#2e2f4c', '#5f6589', '#93a0c0', '#c6d2e2', '#f0f6fa', '#fff0ca'],
        ['#0a0c18', '#171a2d', '#282d48', '#434b6e', '#8e9ac2', '#ff9a5c'],
        ['#3b3a55', '#777997', '#a8abc1', '#d2d3dc', '#f4f0e8', '#fff0ca'],
        ['#3d0d1c', '#73182a', '#ab2f2f', '#d5503b', '#f48d5e', '#ffc58a'],
        ['#4d3a44', '#8a6f69', '#c0a58c', '#e6d2ac', '#fff0ca', '#fff0ca'],
        ['#1a2036', '#303b5a', '#4a5d7e', '#6b86a4', '#9ab6c8', '#f0b083'],
        ['#23131c', '#46262b', '#70403a', '#9c6348', '#cf9763', '#ffb878'],
        ['#080a14', '#131626', '#22263c', '#3a405c', '#767f9f', '#ef8c56'],
        ['#1c1c2c', '#33344a', '#55566c', '#7f8094', '#aeafbb', '#ffb878'],
        ['#4a3a3a', '#8a7050', '#c8a05a', '#f0cf80', '#fff6d0', '#fff6d0'],
        ['#101628', '#101628', '#f6f2ea', '#4a78b8', '#7a2630', '#ffffff'],
    ]
    ALT = {2: ['#1c0a10', '#3a121c', '#64202a', '#96383a', '#e08a72', '#ffc58a'], 4: ['#0d2038', '#173a5e', '#26648e', '#3f93b8', '#7fd0dc', '#d8f4e8'],
           6: ['#20201c', '#3a3a34', '#5a5a4e', '#83816c', '#b3ae92', '#ffc58a'], 1: ['#2a1a18', '#553328', '#8a5636', '#c08648', '#f0c878', '#fff0ca'],
           3: ['#1c1c2c', '#33344a', '#4b4d66', '#6d7089', '#9ea2b4', '#ffc58a']}

    def limb_shade(self, freq, amp, ph=0):
        def f(t, u, v): return v + amp * (tri(t * freq + u * .35 + ph) - .5)
        return f

    def leg(self, c, J, s, g):
        dk = 1 if s == 'f' else 0
        hip, kn, an = J[s + 'hip'], J[s + 'kn'], J[s + 'an']; B = bend(hip, kn, an)
        M = self

        def thigh(t, u, v):
            v = v - .08 + .45 * (tri(t * 1.5 + u * .55 + .3) - .5) * np.clip(t * 1.4, .25, 1)
            v = fold(t, u, v, B, 1); mat = np.full(t.shape, M.PANT, np.int16)
            v = np.where((np.abs(u - .12) < .09) & (t < .9), v - .45, v)          # 側縫線
            pk = (t > .42) & (t < .80) & (u > -.62) & (u < .02)
            v = np.where(pk & ((t < .47) | (t > .76) | (u < -.52)), v - .8, np.where(pk & (t < .56), v + .35, v))
            return mat, v, CLOTH, None

        def shin(t, u, v):
            boot = t > .50
            v2 = np.where(t < .5, fold(t, u, v - .06 + .5 * (tri(t * 3.2 + u * .7) - .5), B, 0, .3), v - .06)
            v2 = np.where(~boot & (t < .16) & (u > -.2), v2 + .28, v2)            # 膝蓋受光
            v2 = np.where((t > .43) & ~boot, v2 - .5, v2)                          # 束口陰影
            lace = boot & (u > .35) & (u < .8) & (tri(t * 9) > .55)
            cuff = boot & (t < .565)
            mat = np.where(boot, np.where(lace, M.SOLE, np.where(cuff, M.BOOT, M.BOOT)), M.PANT)
            v2 = np.where(boot, np.where(v > .93, 1, np.minimum(v - .22, .6)) + np.where(cuff, .35, 0) + np.where(lace, .3, 0), v2)
            return mat, v2, CLOTH, None
        c.tube(line(kn, an), [(0, 7.4), (.2, 8.6), (.45, 7.2), (.52, 6.0), (.75, 6.2), (1, 5.4)],
               [(0, 7.6), (.12, 7.4), (.45, 6.0), (.52, 5.2), (1, 4.8)], shin, g, dk)
        c.tube(line(hip, kn), [(0, 10.6), (.35, 10.4), (.8, 7.8), (1, 7.4)], [(0, 9.4), (.4, 10.2), (.85, 8.0), (1, 7.6)], thigh, g, dk)
        self.foot(c, an, J[s + 'fa'], g, dk)

    def foot(self, c, an, a, g, dk):
        M = self
        h, m, t = an + rot(V(-4.4, -4.6), a), an + rot(V(3, -4.6), a), an + rot(V(12, -5), a)

        def f(t_, u, v):
            v = np.where(v > .9, 1, np.minimum(v - .2, .55))
            v = np.where(np.abs(t_ - .72) < .05, v - .5, v)
            return np.full(t_.shape, M.BOOT, np.int16), v, CLOTH, None
        c.tube(np.vstack([line(h, m, 6), line(m, t, 6)[1:]]), [(0, 2.6), (1, 2.4)], [(0, 6.4), (.3, 7.0), (.62, 5.2), (.86, 4.3), (1, 3.4)], f, g, dk)
        self.sole(c, an, a, g, dk, -8.6, 14.4, 2.4)

    def sole(self, c, an, a, g, dk, x0, x1, th):
        """平底鞋底，確保腳底貼齊地面線。"""
        q = [an + rot(V(x, y), a) for x, y in ((x0, -8 + th), (x0 + .3, -8), (x1 - .8, -8), (x1, -8 + th))]
        c.poly(q, self.SOLE, 2 - dk, g, contour=False)

    def arm(self, c, J, s, g):
        dk = 1 if s == 'f' else 0; M = self
        sh, el, w = J[s + 's'], J[s + 'el'], J[s + 'w']; B = bend(sh, el, w)

        def up(t, u, v):
            v = v + .55 * (tri(t * 2.3 + u * .5 + .2) - .5) * np.clip(t * 1.6, .1, 1)
            v = np.where(v > .98, v, np.minimum(v - .14, .8)); seam = np.abs(t - .16) < .035
            v = np.where(seam, v - .6, v); v = fold(t, u, v, B, 1, .42)
            return np.full(t.shape, M.JACK, np.int16), v, LEATHER, None

        def fore(t, u, v):
            cuff = t < .24
            v2 = np.where((np.abs(u + .1) < .1) & (t > .3) & (t < .6), v - .3, v)
            v2 = np.where(cuff, v + .35 * (tri(t * 9) - .5), v2)
            return np.where(cuff, M.JACK, M.SKINM), v2, SKIN, None
        c.tube(line(el, w), [(0, 5.8), (.24, 6.4), (.3, 5.4), (.5, 5.4), (1, 3.8)], [(0, 5.8), (.24, 6.4), (.3, 5.4), (.5, 5.0), (1, 3.8)], fore, g, dk)
        c.tube(line(sh, el), [(0, 7.8), (.25, 8.2), (.7, 6.8), (1, 6.4)], [(0, 7.6), (.4, 7.6), (.75, 6.8), (1, 6.2)], up, g, dk)
        self.fist(c, el, w, J['p'][s + 'g'], g, dk, J, s)

    def fist(self, c, el, w, ga, g, dk, J, s):
        M = self
        d = (w - el) / max(np.hypot(*(w - el)), 1e-3); d = rot(d, ga)

        def f(t, u, v):
            strap = t < .24
            v2 = np.where(strap, v + .1, v + .1)
            v2 = np.where(~strap & (np.abs(t - .30) < .04), v - .8, v2)
            v2 = np.where((t > .70) & (tri((u + 1) * 2.0) < .22), v2 - .6, v2)      # 指節分線
            v2 = np.where((np.abs(t - .66) < .035) & (np.abs(u) < .8), v2 - .35, v2)
            return np.where(strap, M.STRAP, M.GLOVE), v2, CLOTH, None
        z = J['p'][s + 'gs']; a = w - d * 3; b = w + d * (11 - (z - 1) * 8); Z = lambda pr: [(t, r_ * (1 if t < .3 else z)) for t, r_ in pr]
        c.tube(line(a, b), Z([(0, 4.6), (.24, 4.8), (.34, 6.2), (.7, 7.4), (1, 6.4)]), Z([(0, 4.6), (.24, 4.8), (.34, 6.0), (.7, 7.0), (1, 6.0)]), f, g + 1 if dk == 0 else g, dk, caps=(0, 1))
        n = rot(d, 90)
        th = lambda t, u, v: (np.full(t.shape, M.GLOVE, np.int16), v + .15, CLOTH, None)
        c.tube(line(w + d * 3 + n * 4.5 * z, w + d * 9 + n * 5.6 * z, 5), [(0, 2.4), (1, 2.6)], [(0, 2.4), (1, 2.6)], th, (g + 1 if dk == 0 else g) + 20, dk)

    def back(self, c, J, ch): pass

    def torso(self, c, J, ch):
        M = self; p = J['p']; ctr = .12 + .34 * p['tw'] if p['tw'] > 0 else .12 - 1.5 * p['tw']
        neck = lambda t, u, v: (np.full(t.shape, M.SKINM, np.int16), v - .25 - .3 * (u > .3), SKIN, None)
        c.tube(line(J['N'] - V(0, 3), J['head'] + V(.5, 4)), [(0, 7), (1, 5.5)], [(0, 6), (1, 5)], neck, 5)

        def f(t, u, v):
            d = u - ctr; ad = np.abs(d)
            op = .20 + .34 * np.clip(t - .05, 0, 1)
            open_ = (ad < op) & (ctr < 1.3)
            hem = .60 + .035 * np.sin(u * 5 + 1)
            belt = (t > .845) & (t <= .93); pant = t > .93
            tank = (open_ & (t <= hem)) | (t > hem)
            skin = open_ & (t < .20 - ad * .35)
            mat = np.where(tank, M.TANK, M.JACK); mat = np.where(skin, M.SKINM, mat)
            mat = np.where(belt, M.BELT, mat); mat = np.where(pant, M.PANT, mat)
            v2 = v + .5 * (tri(t * 3.1 + u * .8 + .15) - .5) * (mat == M.JACK)
            # 背心：胸肌下緣、腹直肌
            tk = mat == M.TANK
            v2 = np.where(tk, v - .02, v2)
            v2 = np.where(tk & (np.abs(t - .36 + ad * .12) < .02) & (ad < .5), v2 - .5, v2)
            v2 = np.where(tk & (ad < .05) & (t > .22), v2 - .42, v2)
            v2 = np.where(tk & (t > .45) & (tri(t * 9) < .25) & (ad < .32), v2 - .35, v2)
            v2 = np.where(tk & (t > hem) & (t < hem + .05), v2 - .9, v2)          # 衣襬投影
            j = mat == M.JACK
            edge = j & (ad < op + .10) & (ctr < 1.3)
            v2 = np.where(edge, .7, v2)                                            # 翻領亮邊
            v2 = np.where(j & (ad >= op + .10) & (ad < op + .17) & (ctr < 1.3), -.6, v2)
            v2 = np.where(j & (t > hem - .035), .5, v2)
            v2 = np.where(j & (np.abs(t - .13) < .018) & (u < ctr - op - .2), v2 - .5, v2)
            if ctr >= 1.3: v2 = np.where(j & (np.abs(u - (ctr - 1.9)) < .05), v2 - .6, v2)  # 背中縫
            mt = np.where(skin & (np.abs(t - .11) < .02), v - .3, v2)
            bk = belt & (ad < .16)
            mat = np.where(bk, M.METAL, mat); mt = np.where(bk, np.where(ad < .07, -.9, .7), mt)
            th = CLOTH
            return mat, np.where(mat == M.JACK, np.where(mt > .97, 1, np.where(mt == .7, .7, np.minimum(mt - .24, .8))), mt), th, None
        pts = bez(J['N'], 2 * J['mid'] - (J['N'] + J['P']) / 2, J['P'])
        pts = np.vstack([pts, pts[-1] + (pts[-1] - pts[-2]) / max(np.hypot(*(pts[-1] - pts[-2])), .1) * 5])
        wd = .86 + .14 * abs(p['tw'])
        c.tube(pts, [(0, 7), (.07, 12.5 * wd), (.16, 15 * wd), (.34, 15 * wd), (.58, 12.4), (.61, 11), (.85, 10.6), (1, 11)],
               [(0, 7), (.07, 12 * wd), (.18, 14.6 * wd), (.34, 14.6 * wd), (.58, 12.4), (.61, 11), (.85, 10.4), (1, 10.4)], f, 5, caps=(1, 0))
        # 立領
        N, up = J['N'], (J['N'] - J['mid']) / np.hypot(*(J['N'] - J['mid']))
        fw = rot(up, -90)
        col = lambda t, u, v: (np.full(t.shape, M.JACK, np.int16), v + .3, LEATHER, None)
        c.tube(line(N - fw * 7.5 - up * 3, N - fw * 5.4 + up * 4, 6), [(0, 3.4), (1, 2.6)], [(0, 3.4), (1, 2.4)], col, 5)
        if ch.get('flap') is not None:
            q = ch['flap']
            fl = lambda t, u, v: (np.full(t.shape, M.JACK, np.int16), v + .1, LEATHER, None)
            c.tube(smooth(q), [(0, 4.5), (.6, 4), (1, 1)], [(0, 4.5), (.6, 4), (1, 1)], fl, 5)

    KEY = None
    HEADS = dict(n=heads.REX, h=heads.REX_HURT, y=heads.REX_YELL)
    HP = (9.5, 21)

    def head(self, c, J):
        km = {str(i + 1): (0, i) for i in range(5)}
        km.update({ch: (1, i) for i, ch in enumerate('abcde')})
        km.update(k=(11, 0), w=(11, 2), g=(11, 3), m=(11, 4))
        c.sprite(self.HEADS[J['p']['face']], km, J['head'], J['ha'], 6, self.HP)

    def chain_roots(self, J):
        t = J['P'] + (J['N'] - J['P']) * .42
        ax = (J['N'] - J['P']) / np.hypot(*(J['N'] - J['P']))
        return {'flap': (t + rot(ax, 90) * 10, rot(V(-.35, -.94), J['ta']))}


class Rin(Rex):
    L = dict(torso=42, ua=22, fa=21.5, th=36.5, sh=35, sw=7.5, hw=5)
    SKINM, HAIR, TOP, TRIM, SASH, PANT, WRAP, BOOT, SOLE, METAL, LIN, EYE = range(12)
    SMEAR = ((WRAP, SKINM), (BOOT, PANT)); SMW = (5.2, 5.6)
    CH = {'tail': lambda: Chain(10, 6.2, .34, .30, (-.80, -.35)), 'sash': lambda: Chain(6, 6, .30, .35, (-.35, -.95)),
          'sash2': lambda: Chain(5, 6, .30, .35, (-.1, -1))}
    PAL = [
        ['#4e2030', '#96504f', '#d08a6c', '#eeb590', '#ffdcb8', '#ffe9c4'],
        ['#1e1238', '#3d2766', '#62408f', '#8f62b8', '#c698dd', '#ffb08a'],
        ['#0b1028', '#15204a', '#223572', '#35549c', '#6a8fcc', '#ff9a5c'],
        ['#33405c', '#6f86a0', '#a8c2cc', '#dcebe6', '#fffaf0', '#fff0ca'],
        ['#06343c', '#0d5a60', '#179088', '#42dfcf', '#a5fae8', '#fff0ca'],
        ['#12101f', '#221f38', '#363255', '#524d78', '#837da6', '#f08c5c'],
        ['#0b1028', '#1a2548', '#2f4270', '#4d6a98', '#86a6c6', '#ffb078'],
        ['#2a1c24', '#54383c', '#86604f', '#b98d68', '#e6c394', '#ffdca8'],
        ['#1c1c2c', '#33344a', '#55566c', '#7f8094', '#aeafbb', '#ffb878'],
        ['#4a3a3a', '#8a7050', '#c8a05a', '#f0cf80', '#fff6d0', '#fff6d0'],
        ['#33405c', '#6f86a0', '#a8c2cc', '#dcebe6', '#fffaf0', '#fff0ca'],
        ['#101628', '#101628', '#fbf6f2', '#1fa79c', '#9a3040', '#ffffff'],
    ]
    ALT = {2: ['#280a18', '#4e1226', '#862238', '#b84450', '#e88a80', '#ffc58a'], 4: ['#4a2408', '#7e4410', '#c07a20', '#f2b840', '#ffe690', '#fff0ca'],
           5: ['#1c1a18', '#36322e', '#544e48', '#787064', '#a89e8a', '#ffc58a'], 1: ['#10202c', '#1c3c4c', '#2e6272', '#4c94a0', '#96d2d0', '#ffd0a0'],
           6: ['#280a18', '#4a1626', '#74283a', '#a04a54', '#d08a88', '#ffc58a']}

    def leg(self, c, J, s, g):
        dk = 1 if s == 'f' else 0; M = self
        hip, kn, an = J[s + 'hip'], J[s + 'kn'], J[s + 'an']; B = bend(hip, kn, an)

        def thigh(t, u, v):
            v = v - .05 + .55 * (tri(t * 1.7 + u * .6 + .15) - .5) * np.clip(t * 1.5, .2, 1)
            v = fold(t, u, v, B, 1); stripe = np.abs(u + .10) < .10
            return np.where(stripe, M.SASH, M.PANT), np.where(stripe, v - .35, v), CLOTH, None

        def shin(t, u, v):
            cuff = (t > .60) & (t < .71); boot = t >= .71
            v2 = np.where(t < .6, fold(t, u, v - .04 + .6 * (tri(t * 2.6 + u * .8 + .4) - .5), B, 0, .34), v - .04)
            v2 = np.where((t < .15) & (u > -.1), v2 + .25, v2)
            stripe = (np.abs(u + .10) < .10) & (t < .6)
            mat = np.where(boot, M.BOOT, np.where(cuff, M.WRAP, np.where(stripe, M.SASH, M.PANT)))
            v2 = np.where(cuff, v + .5 * (tri(t * 26) - .5), v2); v2 = np.where(boot, v, np.where(stripe, v2 - .35, v2))
            return mat, v2, CLOTH, None
        c.tube(line(kn, an), [(0, 6.2), (.22, 7.8), (.5, 7.0), (.60, 4.6), (.71, 4.4), (.73, 5), (1, 4.4)],
               [(0, 6.4), (.3, 6.4), (.52, 5.6), (.60, 3.9), (.71, 3.8), (.73, 4.4), (1, 4)], shin, g, dk)
        c.tube(line(hip, kn), [(0, 9.8), (.3, 9.4), (.8, 6.8), (1, 6.2)], [(0, 8.4), (.4, 9.0), (.85, 6.9), (1, 6.4)], thigh, g, dk)
        self.foot(c, an, J[s + 'fa'], g, dk)

    def foot(self, c, an, a, g, dk):
        M = self
        h, m, t = an + rot(V(-3.4, -5), a), an + rot(V(3, -5), a), an + rot(V(11, -5.4), a)

        def f(t_, u, v):
            v = np.where(np.abs(t_ - .45) < .05, v - .7, v)
            return np.full(t_.shape, M.BOOT, np.int16), v, CLOTH, None
        c.tube(np.vstack([line(h, m, 6), line(m, t, 6)[1:]]), [(0, 2.6), (1, 2.2)], [(0, 5.6), (.3, 6.2), (.62, 4.2), (.86, 3.2), (1, 2.6)], f, g, dk)
        self.sole(c, an, a, g, dk, -6.4, 13, 1.7)

    def arm(self, c, J, s, g):
        dk = 1 if s == 'f' else 0; M = self
        sh, el, w = J[s + 's'], J[s + 'el'], J[s + 'w']; B = bend(sh, el, w)

        def up(t, u, v):
            v = np.where((t > .28) & (t < .7) & (np.abs(u - .25) < .12), v - .22, v); v = np.where((t > .9) & (u * B[1] > .2), v - .5 * B[0], v)
            return np.full(t.shape, M.SKINM, np.int16), v, SKIN, None

        def fore(t, u, v):
            wr = t > .30; band = wr & ((t < .37) | (t > .93))
            v2 = np.where(wr, v + .45 * (tri(t * 8 + u * .5) - .5), v)
            return np.where(band, M.SASH, np.where(wr, M.WRAP, M.SKINM)), np.where(band, v + .1, v2), SKIN, None
        c.tube(line(el, w), [(0, 4.2), (.29, 4.6), (.31, 5.4), (.6, 5.0), (1, 3.8)], [(0, 4.2), (.29, 4.4), (.31, 5.2), (.6, 4.8), (1, 3.8)], fore, g, dk)
        c.tube(line(sh, el), [(0, 5.4), (.3, 5.2), (.8, 4.2), (1, 4.2)], [(0, 5.4), (.35, 5.0), (.8, 4.2), (1, 4.1)], up, g, dk)
        self.fist(c, el, w, J['p'][s + 'g'], g, dk, J, s)

    def fist(self, c, el, w, ga, g, dk, J, s):
        M = self
        d = (w - el) / max(np.hypot(*(w - el)), 1e-3); d = rot(d, ga); n = rot(d, 90)

        def f(t, u, v):
            v = np.where((t > .55) & (tri((u + 1) * 2.0) < .24), v - .6, v)
            v = np.where((np.abs(t - .5) < .05) & (u > -.6), v - .3, v)
            return np.where(t < .42, M.WRAP, M.SKINM), v + .05, SKIN, None
        if J['p'][s + 'hd'] == 'o':                                                # 張開的手掌：掌、四指、拇指
            G = g + 1 if dk == 0 else g; sk = lambda t, u, v: (np.where(t < .2, M.WRAP, M.SKINM), v + .1, SKIN, None); fi = lambda t, u, v: (np.full(t.shape, M.SKINM, np.int16), v + .15, SKIN, None)
            c.tube(line(w - d, w + d * 5), [(0, 3.4), (1, 4.2)], [(0, 3.4), (1, 4.2)], sk, G, dk)
            for i, (o, l) in enumerate(((-3.2, 9.5), (-1.1, 11.5), (1.1, 11.2), (3.1, 9.8))): c.tube(line(w + d * 4 + n * o, w + d * l + n * o * 1.35, 5), [(0, 1.3), (1, 1.0)], [(0, 1.3), (1, 1.0)], fi, G + 20 + i, dk, contour=i % 2 == 1)
            c.tube(line(w + d * 1.5 + n * 3.4, w + d * 5.5 + n * 6.6, 5), [(0, 1.7), (1, 1.2)], [(0, 1.7), (1, 1.2)], fi, G + 26, dk); return
        c.tube(line(w - d * 1, w + d * 8), [(0, 3.8), (.5, 4.8), (1, 4.2)], [(0, 3.8), (.5, 4.6), (1, 4.0)], f, g + 1 if dk == 0 else g, dk, caps=(0, 1))
        th = lambda t, u, v: (np.full(t.shape, M.SKINM, np.int16), v + .1, SKIN, None)
        c.tube(line(w + d * 2 + n * 3.4, w + d * 7 + n * 3.8, 5), [(0, 1.7), (1, 1.6)], [(0, 1.7), (1, 1.6)], th, (g + 1 if dk == 0 else g) + 20, dk)

    def back(self, c, J, ch):
        M = self
        if ch.get('tail') is not None:
            q = smooth(ch['tail'])

            def f(t, u, v):
                v = v * .75 + .12 + .75 * (tri(u * 1.6 + t * 1.1) - .5)
                return np.full(t.shape, M.HAIR, np.int16), np.where(t > .85, v - .2, v), CLOTH, None
            c.tube(q, [(0, 3.4), (.2, 7.2), (.55, 7.4), (.85, 4.2), (1, .6)], [(0, 3.4), (.2, 6.2), (.55, 6.6), (.85, 3.6), (1, .6)], f, 1)
            tip = q[len(q) // 3:]; off = np.linspace(0, 1, len(tip))[:, None]
            c.tube(tip + off * V(2, -9), [(0, 2), (.4, 3.4), (1, .5)], [(0, 2), (.4, 3), (1, .5)], f, 1)
        if ch.get('sash') is not None: self.ribbon(c, ch['sash'], 1)

    def ribbon(self, c, q, dk):
        M = self
        f = lambda t, u, v: (np.where(np.abs(np.abs(u) - .7) < .12, M.LIN, M.SASH), v + .5 * (tri(t * 1.8 + u * .3) - .5), CLOTH, None)
        c.tube(smooth(q), [(0, 2.6), (1, 4.2)], [(0, 2.6), (1, 4.2)], f, 9, dk, caps=(1, 0))

    def torso(self, c, J, ch):
        M = self; p = J['p']; ctr = .10 + .32 * p['tw'] if p['tw'] > 0 else .10 - 1.5 * p['tw']
        neck = lambda t, u, v: (np.full(t.shape, M.SKINM, np.int16), v - .2 - .3 * (u > .2), SKIN, None)
        c.tube(line(J['N'] - V(0, 3), J['head'] + V(1, 4)), [(0, 4.6), (1, 3.8)], [(0, 4.4), (1, 3.8)], neck, 5)

        def f(t, u, v):
            d = u - ctr; ad = np.abs(d); front = ctr < 1.3
            vneck = front & (ad < .30 - t * 1.5)
            lap = front & (np.abs(d - (t - .20) * 1.1) < .075) & (t < .64)                # 交領斜線
            lap2 = front & (np.abs(d + (t - .20) * 1.5) < .07) & (t < .20)
            sash = (t > .64) & (t < .80); skirt = t >= .80
            mat = np.full(t.shape, M.TOP, np.int16)
            mat = np.where(lap | lap2, M.TRIM, mat); mat = np.where(vneck, M.SKINM, mat)
            v2 = v + .5 * (tri(t * 2.6 + u * .9 + .25) - .5) * np.clip((t - .25) * 4, .1, 1)
            v2 = np.where((np.abs(t - .42 + ad * .10) < .03) & (ad < .9) & (mat == M.TOP), v2 - .38, v2)
            v2 = np.where(vneck, v - .1, v2); v2 = np.where(mat == M.TRIM, v + .15, v2)
            mat = np.where(sash, M.SASH, mat); v2 = np.where(sash, v + .6 * (tri(t * 13 + u * .8) - .5), v2)
            mat = np.where(skirt, M.TOP, mat); v2 = np.where(skirt, v - .1 + .5 * (tri(u * 1.4 + t) - .5), v2)
            v2 = np.where(skirt & (t < .83), -.9, v2)
            mat = np.where((t > .97), M.TRIM, mat)
            arm = (t < .09) & (u < ctr - .55)
            mat = np.where(arm, M.TRIM, mat)
            return mat, v2, CLOTH, None
        pts = bez(J['N'], 2 * J['mid'] - (J['N'] + J['P']) / 2, J['P'])
        pts = np.vstack([pts, pts[-1] + (pts[-1] - pts[-2]) / max(np.hypot(*(pts[-1] - pts[-2])), .1) * 7])
        c.tube(pts, [(0, 4.6), (.06, 8.4), (.18, 10.4), (.36, 10.2), (.62, 7.6), (.72, 8), (.84, 10), (1, 11.6)],
               [(0, 4.6), (.06, 8), (.2, 10.4), (.34, 12.2), (.44, 10.8), (.62, 7.8), (.72, 8.2), (.84, 9.6), (1, 11)], f, 5, caps=(1, 0))
        k = J['P'] + (J['N'] - J['P']) * .22 + V(-6, 0)
        if ch.get('sash2') is not None: self.ribbon(c, ch['sash2'], 0)
        knot = lambda t, u, v: (np.full(t.shape, M.SASH, np.int16), v + .2, CLOTH, None)
        c.tube(line(k - V(2, 0), k + V(2, 0), 4), [(0, 3.4), (1, 3)], [(0, 3.4), (1, 3)], knot, 10)

    HEADS = dict(n=heads.RIN, h=heads.RIN_HURT, y=heads.RIN_YELL)
    HP = (9.5, 19)

    def head(self, c, J):
        super().head(c, J)
        r = J['head'] + rot(V(-6.5, 16), J['ha']); q = J['head'] + rot(V(-3.5, 13.5), J['ha'])
        tie = lambda t, u, v: (np.full(t.shape, self.SASH, np.int16), v + .1, CLOTH, None)
        c.tube(line(q, r, 4), [(0, 2.8), (1, 2.6)], [(0, 2.8), (1, 2.6)], tie, 11)

    def chain_roots(self, J):
        k = J['P'] + (J['N'] - J['P']) * .22 + V(-7, 0)
        return {'tail': (J['head'] + rot(V(-7, 17), J['ha']), rot(V(-.86, -.2), J['ha'] * .5)),
                'sash': (k, V(-.4, -.92)), 'sash2': (k + V(1, -1), V(-.12, -1))}


def simulate(fighter, poses, loop, wind=-.05, pre=6, sub=3):
    """逐幀推進次要動態；循環動作先空跑兩輪以接回首格。"""
    Js = [fighter.solve(p) for p in poses]
    for a, b in zip(Js, Js[1:]):
        if b['p']['sm']: fighter.trail(a, b)
    ch = {k: mk() for k, mk in fighter.CH.items()}
    def adv(J):
        out = {}
        for k, (root, rest) in fighter.chain_roots(J).items(): out[k] = ch[k].step(root, wind, sub, rest)
        return out
    if loop:
        for _ in range(2):
            for J in Js: adv(J)
    else:
        for _ in range(pre): adv(Js[0])
    return [(J, adv(J)) for J in Js]
