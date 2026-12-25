"""著色：把塑形結果轉成平滑邊緣的賽璐璐色塊、投影、描線與夕陽輪廓光。"""
import numpy as np
from scipy.ndimage import gaussian_filter, median_filter
from PIL import Image, ImageDraw
from sdf import *
LIGHT = nrm((-.42, .62, .66)); VIEW = (-128, -36, 128, 220); OUT = 3      # OUT：每個遊戲單位的輸出像素
def surface(parts, view, th, spec, eye, ss=2, out=OUT):
    res = out * ss; Z, N, P, G = march(parts, res, view); H, W = Z.shape; ok = G >= 0
    lz = LIGHT; lx = nrm(np.cross(A(0, 1, 0), lz)); R = np.stack([lx, np.cross(lz, lx), lz]).astype(F); lr = 2.; q = P[ok] @ R.T; lv = (q[:, 0].min() - 6, q[:, 1].min() - 6, q[:, 0].max() + 6, q[:, 1].max() + 6); S = march(parts, lr, lv, R, False)[0]
    i = np.clip(((q[:, 0] - lv[0]) * lr).astype(int), 0, S.shape[1] - 1); j = np.clip(((lv[3] - q[:, 1]) * lr).astype(int), 0, S.shape[0] - 1); sf = np.zeros((H, W), F); sf[ok] = S[j, i] > q[:, 2] + 1.6
    sf = gaussian_filter(median_filter(sf, 7), ss * 1.1); shd = np.clip((sf - .5) * 5 + .5, 0, 1)
    lam = N @ LIGHT; sp = np.maximum(N @ nrm(LIGHT + A(0, 0, 1)), 0); z2 = np.where(ok, Z, -40); ao = np.clip((gaussian_filter(z2, 2.6 * res) - z2) * .035, 0, .3)
    M = np.zeros((H, W), np.int16); O = np.zeros((H, W), F)
    for k, pt in enumerate(parts):
        s = G == k
        if s.any(): m, o = pt.mat(P[s], N[s]); M[s] = m; O[s] = o
    v = lam * .84 - .10 + .10 * N[..., 1] - ao; v = v * (1 - shd) + (np.minimum(v, .34) * .5 - .14) * shd + O; T = np.zeros((H, W), F)
    for m in np.unique(M[ok]):
        s = (M == m) & ok; vv = v[s]
        if m in spec: a, b, c = spec[m]; vv = vv * a + (1 - shd[s]) * sp[s] ** b * c
        t = np.ones(len(vv), F)
        for e in th.get(m, (-.1, .18, .46, .7, .9)): t += np.clip((vv - e) / .035 + .5, 0, 1)
        T[s] = np.minimum(t, 5)
    e = (M == eye) & ok; T[e] = np.where(O[e] > 2, 4.4 - shd[e], np.where(O[e] > 0, 2 + (P[e][:, 1] % 1 < -1), 0))
    w = 3 * ss; far = np.pad(Z, ((0, 0), (w, 0)), constant_values=-1e6)[:, :-w]; rim = ok & (N[..., 0] < -.60) & (N[..., 2] < .58) & (N[..., 1] > -.4) & (M != eye) & (far < Z - 6); T[rim] = 6
    grp = np.array([q.grp for q in parts] + [-1])[G]; ln = np.zeros((H, W), bool)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
        for r in (1, 2): zn = np.roll(Z, (dy * r, dx * r), (0, 1)); gn = np.roll(grp, (dy * r, dx * r), (0, 1)); ln |= ok & (gn >= 0) & ((zn > Z + 2.6) | ((gn != grp) & (zn > Z + .25)))
    T[ln] = 0; return ok, M, T
def paint(ok, M, T, lut, smear=None, ss=2, ink=(14, 12, 30)):
    """lut: (材質, 階) → RGB；輸出含透明度、已縮小抗鋸齒的影像"""
    H, W = ok.shape; t0 = np.floor(T).astype(int); f = (T - t0)[..., None]; t1 = np.minimum(t0 + 1, 6); c = lut[M, t0] * (1 - f) + lut[M, t1] * f; a = ok.astype(F)
    d = np.pad(ok, 2); o = np.zeros_like(ok)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            if dy * dy + dx * dx <= 5: o |= d[2 + dy:2 + dy + H, 2 + dx:2 + dx + W]
    e = o & ~ok; c[e] = ink; a[e] = 1
    if smear is not None: k = smear[3] / 255. * (1 - a); c = (c * a[..., None] + np.moveaxis(smear[:3], 0, -1) * k[..., None]) / np.maximum(a + k, 1e-6)[..., None]; a = a + k
    pm = np.dstack([c * a[..., None], a]).reshape(H // ss, ss, W // ss, ss, 4).mean((1, 3)); al = pm[..., 3:]; return np.dstack([np.clip(pm[..., :3] / np.maximum(al, 1e-4), 0, 255), al * 255]).round().astype(np.uint8)
def ribbon(J, view, col, res, hand):
    """揮擊軌跡：由尾端透明到前緣明亮的帶狀光弧"""
    if 'smear' not in J: return None
    p = np.asarray(J['smear'][0], float); W, H = int((view[2] - view[0]) * res), int((view[3] - view[1]) * res); im = Image.new('RGBA', (W, H)); d = ImageDraw.Draw(im); n = 60; t = np.linspace(0, 1, n); tt_ = np.linspace(0, 1, len(p)); p = np.stack([np.interp(t, tt_, p[:, 0]), np.interp(t, tt_, p[:, 1])], 1)
    g = np.gradient(p, axis=0); nn = np.stack([-g[:, 1], g[:, 0]], 1) / np.maximum(np.hypot(*g.T), 1e-3)[:, None]; w = (6.4 if hand else 5.6) * t ** .8; X = lambda q: tuple(((q[0] - view[0]) * res, (view[3] - q[1]) * res))
    for lo, sc, c, al in ((0, 1, col[0], 120), (.2, .7, col[1], 165), (.45, .36, col[2], 215)):
        for i in range(n - 1):
            if t[i] < lo: continue
            k = (t[i] - lo) / (1 - lo); q = [p[i] + nn[i] * w[i] * sc * k ** .5, p[i + 1] + nn[i + 1] * w[i + 1] * sc * k ** .5, p[i + 1] - nn[i + 1] * w[i + 1] * sc * k ** .5, p[i] - nn[i] * w[i] * sc * k ** .5]; d.polygon([X(z) for z in q], fill=(*c, int(al * k)))
    return np.moveaxis(np.asarray(im, F), -1, 0)
