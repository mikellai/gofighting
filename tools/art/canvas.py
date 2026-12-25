"""像素畫布：所有零件都直接以 1x（或指定倍率）取樣，輸出硬邊索引色，不使用平滑縮放。
每個材質 6 階：0 輪廓暗色、1 暗部、2 中間、3 亮部、4 高光、5 夕陽輪廓光。"""
import numpy as np

LIGHT = np.array([-0.60, 0.62, 0.50]); LIGHT = LIGHT / np.linalg.norm(LIGHT)
CLOTH = (-0.42, 0.02, 0.50, 0.90)
LEATHER = (-0.30, 0.34, 0.66, 0.84)
SKIN = (-0.55, -0.05, 0.42, 0.86)
INK = 255


def shade_of(v, th):
    return (v > th[0]).astype(np.uint8) + (v > th[1]) + (v > th[2]) + (v > th[3])


def bez(a, b, c, n=22):
    t = np.linspace(0, 1, n)[:, None]
    a, b, c = map(np.asarray, (a, b, c))
    return (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c


def line(a, b, n=14):
    t = np.linspace(0, 1, n)[:, None]
    return np.asarray(a) * (1 - t) + np.asarray(b) * t


class Canvas:
    def __init__(self, w=256, h=256, ax=128, ay=220, scale=1.0):
        self.w, self.h, self.ax, self.ay, self.s = w, h, ax, ay, scale
        self.mat = np.full((h, w), -1, np.int16)
        self.shd = np.zeros((h, w), np.uint8)
        self.grp = np.zeros((h, w), np.int16)

    def to_px(self, p):
        p = np.asarray(p, float)
        return np.stack([self.ax + p[..., 0] * self.s, self.ay - p[..., 1] * self.s], -1)

    def _bbox(self, pts, pad):
        q = self.to_px(pts)
        x0 = max(0, int(q[:, 0].min() - pad)); x1 = min(self.w, int(q[:, 0].max() + pad) + 2)
        y0 = max(0, int(q[:, 1].min() - pad)); y1 = min(self.h, int(q[:, 1].max() + pad) + 2)
        return x0, x1, y0, y1

    def _grid(self, x0, x1, y0, y1):
        X, Y = np.meshgrid(np.arange(x0, x1) + 0.5, np.arange(y0, y1) + 0.5)
        return (X - self.ax) / self.s, (self.ay - Y) / self.s

    def tube(self, pts, back, front, uv, grp, dark=0, caps=(1, 1), contour=True, ts=None):
        """沿曲線的管狀零件。back/front 為 (t, 半寬) 剖面；uv(t,u,v)->(mat, v, th 或 None, mask 或 None)。"""
        pts = np.asarray(pts, float)
        seg = np.linalg.norm(np.diff(pts, axis=0), axis=1)
        cum = np.concatenate([[0], np.cumsum(seg)]); L = max(cum[-1], 1e-3); T = cum / L
        wmax = max(max(w for _, w in back), max(w for _, w in front))
        x0, x1, y0, y1 = self._bbox(pts, (wmax + 2) * self.s)
        if x1 <= x0 or y1 <= y0:
            return
        X, Y = self._grid(x0, x1, y0, y1)
        a, b = pts[:-1], pts[1:]; d = b - a; dl = np.maximum((d ** 2).sum(1), 1e-6)
        px = X[..., None] - a[:, 0]; py = Y[..., None] - a[:, 1]
        k = np.clip((px * d[:, 0] + py * d[:, 1]) / dl, 0, 1)
        dx = px - k * d[:, 0]; dy = py - k * d[:, 1]
        dist2 = dx * dx + dy * dy
        i = dist2.argmin(-1); I = np.arange(i.size).reshape(i.shape)
        pick = lambda m: m.reshape(-1, m.shape[-1])[I, i]
        kk, ddx, ddy = pick(k), pick(dx), pick(dy)
        tl = np.sqrt(dl)
        tan = d / tl[:, None]
        # 平滑切線
        vt = np.vstack([tan[:1], (tan[:-1] + tan[1:]) / 2, tan[-1:]])
        tx = vt[i, 0] * (1 - kk) + vt[i + 1, 0] * kk; ty = vt[i, 1] * (1 - kk) + vt[i + 1, 1] * kk
        nl = np.maximum(np.hypot(tx, ty), 1e-6); tx, ty = tx / nl, ty / nl
        nx, ny = -ty, tx
        t = T[i] + kk * (T[i + 1] - T[i])
        side = ddx * nx + ddy * ny
        along = ddx * tx + ddy * ty
        dist = np.hypot(ddx, ddy)
        sgn = np.where(side >= 0, 1.0, -1.0)
        wf = np.interp(t, [p for p, _ in front], [w for _, w in front])
        wb = np.interp(t, [p for p, _ in back], [w for _, w in back])
        w = np.where(side >= 0, wf, wb)
        at0 = (t <= 1e-4) & (along < -0.01); at1 = (t >= 1 - 1e-4) & (along > 0.01)
        mask = dist <= w
        if not caps[0]: mask &= ~(at0 & (dist > 0.6))
        if not caps[1]: mask &= ~(at1 & (dist > 0.6))
        u = np.clip(np.where(at0 | at1, side, dist * sgn) / np.maximum(w, .1), -1, 1)
        e = np.clip(np.where(at0 | at1, along, 0) / np.maximum(w, .1), -1, 1)
        nz = np.sqrt(np.clip(1 - u * u - e * e, 0, 1))
        v = (nx * u + tx * e) * LIGHT[0] + (ny * u + ty * e) * LIGHT[1] + nz * LIGHT[2]
        mat, v, th, m2 = uv(t, u, v)
        if m2 is not None: mask &= m2
        self._stamp(mask, mat, v, th, grp, dark, x0, y0, contour)

    def poly(self, pts, mat, sh, grp, contour=True, smooth=0):
        """多邊形（世界座標），固定明暗階。smooth>0 以 Catmull-Rom 平滑。"""
        p = np.asarray(pts, float)
        if smooth: p = catmull(p, smooth)
        x0, x1, y0, y1 = self._bbox(p, 2)
        if x1 <= x0 or y1 <= y0: return
        X, Y = self._grid(x0, x1, y0, y1)
        ins = np.zeros(X.shape, bool)
        xj, yj = p[-1]
        for xi, yi in p:
            c = (yi > Y) != (yj > Y)
            with np.errstate(divide='ignore', invalid='ignore'):
                ins ^= c & (X < (xj - xi) * (Y - yi) / (yj - yi + 1e-12) + xi)
            xj, yj = xi, yi
        if callable(sh):
            s = sh(X, Y)
        else:
            s = np.full(X.shape, sh, np.uint8)
        self._write(ins, np.full(X.shape, mat, np.int16), s, grp, x0, y0, contour)

    def stroke(self, pts, width, mat, sh, grp, smooth=0, taper=False):
        """線條；寬度以世界單位。"""
        p = np.asarray(pts, float)
        if smooth: p = catmull(p, smooth, closed=False)
        n = len(p); prof = [(0, width * (0.25 if taper else 1)), (.5, width), (1, width * (0.25 if taper else 1))]
        self.tube(p if n > 1 else np.vstack([p, p + .01]), prof, prof,
                  lambda t, u, v: (mat, None, sh, None), grp, contour=False)

    def _stamp(self, mask, mat, v, th, grp, dark, x0, y0, contour):
        if v is None:
            s = np.full(mask.shape, th, np.uint8)
        else:
            s = shade_of(v, th or CLOTH)
            s = np.clip(s.astype(int) - dark, 1, 4).astype(np.uint8)
        m = np.broadcast_to(np.asarray(mat, np.int16), mask.shape)
        self._write(mask, m, s, grp, x0, y0, contour)

    def _write(self, mask, m, s, grp, x0, y0, contour):
        h, w = mask.shape
        sl = (slice(y0, y0 + h), slice(x0, x0 + w))
        s = s.copy()
        if contour:
            pm = np.pad(mask, 1)
            under = np.pad((self.mat[sl] >= 0) & (self.grp[sl] != grp), 1)
            edge = np.zeros(mask.shape, bool)
            for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
                nb = np.s_[1 + dy:1 + dy + h, 1 + dx:1 + dx + w]
                edge |= ~pm[nb] & under[nb]
            s[mask & edge] = 0
        self.mat[sl][mask] = m[mask]; self.shd[sl][mask] = s[mask]; self.grp[sl][mask] = grp

    def sprite(self, rows, keymap, pos, ang, grp, pivot, scale2=8):
        """點陣小圖以 RotSprite 方式旋轉後貼上。keymap: 字元->(mat, shade)。"""
        w = max(len(r) for r in rows)
        g = np.zeros((len(rows), w), np.int16)
        for y, r in enumerate(rows):
            for x, ch in enumerate(r):
                if ch in keymap: m, s = keymap[ch]; g[y, x] = 1 + m * 8 + s
        g = np.pad(g, 2)
        big = g
        for _ in range(3): big = scale2x(big)
        c = self.to_px(pos); c = np.round(c)
        R = int(max(g.shape) * 1.1)
        x0, y0 = int(c[0] - R), int(c[1] - R)
        ys, xs = np.mgrid[0:2 * R, 0:2 * R]
        rx, ry = xs + 0.5 - R, ys + 0.5 - R
        ca, sa = np.cos(np.radians(ang)), np.sin(np.radians(ang))
        sx = (rx * ca - ry * sa + pivot[0] + 2) * 8; sy = (rx * sa + ry * ca + pivot[1] + 2) * 8
        ix, iy = np.floor(sx).astype(int), np.floor(sy).astype(int)
        ok = (ix >= 0) & (iy >= 0) & (ix < big.shape[1]) & (iy < big.shape[0])
        val = np.where(ok, big[np.clip(iy, 0, big.shape[0] - 1), np.clip(ix, 0, big.shape[1] - 1)], 0)
        X0, Y0 = max(0, x0), max(0, y0); X1, Y1 = min(self.w, x0 + 2 * R), min(self.h, y0 + 2 * R)
        if X1 <= X0 or Y1 <= Y0: return
        val = val[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0]
        self._write(val > 0, ((val - 1) // 8).astype(np.int16), ((val - 1) % 8).astype(np.uint8), grp, X0, Y0, True)

    def finish(self, rim=True, outline=True, norim=()):
        """清除孤立像素、加輪廓光與外輪廓，回傳索引圖（0 透明、255 墨線、其餘 1+mat*6+shade）。"""
        solid = self.mat >= 0
        p = np.pad(solid, 1)
        n = p[:-2, 1:-1].astype(int) + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]
        solid &= n >= 1
        p = np.pad(solid, 1)
        sh = self.shd.copy()
        if rim:
            left = ~p[1:-1, :-2]; ul = ~p[:-2, :-2] & ~p[:-2, 1:-1]
            below = p[2:, 1:-1]
            r = solid & (left | ul) & below & (sh >= 1)
            for m in norim: r &= self.mat != m
            sh[r] = 5
        out = np.where(solid, 1 + self.mat * 6 + sh, 0).astype(np.uint8)
        if outline:
            o = ~solid & (p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:])
            out[o] = INK
        return out


def scale2x(g):
    p = np.pad(g, 1, mode='edge')
    B, D, F, H = p[:-2, 1:-1], p[1:-1, :-2], p[1:-1, 2:], p[2:, 1:-1]
    c = (B != H) & (D != F)
    o = np.repeat(np.repeat(g, 2, 0), 2, 1)
    o[0::2, 0::2] = np.where(c & (D == B), D, g); o[0::2, 1::2] = np.where(c & (B == F), F, g)
    o[1::2, 0::2] = np.where(c & (D == H), D, g); o[1::2, 1::2] = np.where(c & (H == F), F, g)
    return o


def catmull(p, k, closed=True):
    n = len(p); out = []
    rng = range(n) if closed else range(n - 1)
    for i in rng:
        if closed: a, b, c, d = p[(i - 1) % n], p[i], p[(i + 1) % n], p[(i + 2) % n]
        else: a, b, c, d = p[max(i - 1, 0)], p[i], p[i + 1], p[min(i + 2, n - 1)]
        for j in range(k):
            t = j / k
            out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    if not closed: out.append(p[-1])
    return np.array(out)


def hexrgb(h): h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def to_rgba(idx, ramps, ink='#101628'):
    lut = np.zeros((256, 4), np.uint8)
    for m, r in enumerate(ramps):
        for s, c in enumerate(r): lut[1 + m * 6 + s] = (*hexrgb(c), 255)
    lut[INK] = (*hexrgb(ink), 255)
    return lut[idx]
