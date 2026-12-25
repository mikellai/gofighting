"""角色塑形：以有號距離場描述身體與衣物，正投影步進求表面。單位沿用遊戲邏輯座標。"""
import numpy as np
F = np.float32
DETAIL = [True]                       # 粗略步進時關閉皺褶，加快速度
A = lambda *v: np.array(v, F)
def nrm(v): v = np.asarray(v, F); return v / max(float(np.linalg.norm(v)), 1e-6)
def smin(a, b, k):
    if k <= 0: return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * .25
def smax(a, b, k): return -smin(-a, -b, k)
def cone(p, a, b, ra, rb):
    """錐形膠囊"""
    a = np.asarray(a, F); d = np.asarray(b, F) - a; q = p - a; t = np.clip(q @ d / max(float(d @ d), 1e-6), 0, 1)
    q = q - t[..., None] * d; return np.sqrt((q * q).sum(-1)) - (ra + (rb - ra) * t)
def ell(p, c, r, M=None):
    q = p - np.asarray(c, F)
    if M is not None: q = q @ M.T
    r = np.asarray(r, F); k0 = np.sqrt(((q / r) ** 2).sum(-1)); k1 = np.sqrt(((q / (r * r)) ** 2).sum(-1))
    return np.where(k0 < 1e-3, -r.min(), k0 * (k0 - 1) / np.maximum(k1, 1e-6))
def box(p, c, h, r, M=None):
    q = p - np.asarray(c, F)
    if M is not None: q = q @ M.T
    q = np.abs(q) - (np.asarray(h, F) - r); return np.sqrt((np.maximum(q, 0) ** 2).sum(-1)) + np.minimum(q.max(-1), 0) - r
def segd(p, a, b):
    a = np.asarray(a, F); d = np.asarray(b, F) - a; q = p - a; t = np.clip(q @ d / max(float(d @ d), 1e-6), 0, 1)
    q = q - t[..., None] * d; return np.sqrt((q * q).sum(-1)), t
def crease(p, a, b, w, dep):
    """手工擺放的皺褶：凹線加上方隆起，兩端漸收"""
    if not DETAIL[0]: return 0.
    d, t = segd(p, a, b); e = np.sin(np.pi * np.clip(t * .86 + .07, 0, 1)) ** .7
    return e * dep * (np.exp(-(d / w) ** 2) - .55 * np.exp(-((d - 1.9 * w) / (w * .9)) ** 2))
def ik3(a, b, l1, l2, pref):
    a, b = np.asarray(a, F), np.asarray(b, F); d = b - a; D = float(np.linalg.norm(d)); m = (l1 + l2) * .998
    if D > m: b = a + d / D * m; d = b - a; D = m
    e = d / D; k = (l1 * l1 - l2 * l2 + D * D) / (2 * D); h = max(l1 * l1 - k * k, 0) ** .5
    n = np.asarray(pref, F); n = nrm(n - e * (n @ e)); return a + e * k + n * h, b
class Part:
    def __init__(s, f, lo, hi, mat, grp, step=.8): s.f, s.lo, s.hi, s.mat, s.grp, s.step = f, np.asarray(lo, F), np.asarray(hi, F), mat, grp, step
def _hit(pt, X, Y, z0, zmin, R, it, step):
    """回傳各射線的 z 與是否命中"""
    n = X.size; z = z0.astype(F).copy(); base = np.stack([X, Y, np.zeros(n)], -1).astype(F); act = np.arange(n); hit = np.zeros(n, bool)
    for _ in range(it):
        if not len(act): break
        q = base[act]; q[:, 2] = z[act]; d = pt.f(q @ R); z[act] -= d * step; h = np.abs(d) < .035; hit[act[h]] = True; act = act[~h & (z[act] > zmin)]
    if len(act): q = base[act]; q[:, 2] = z[act]; hit[act] = pt.f(q @ R) < .3
    return z, hit
def march(parts, res, view, R=np.eye(3, dtype=F), shade=True):
    """view=(x0,y0,x1,y1) 攝影機平面；R 的列為攝影機軸。先以三分之一解析度找到大致表面，再細修。"""
    x0, y0, x1, y1 = view; W, H = int(round((x1 - x0) * res)), int(round((y1 - y0) * res)); K = 3
    Z = np.full((H, W), -1e6, F); N = np.zeros((H, W, 3), F); P = np.zeros((H, W, 3), F); G = np.full((H, W), -1, np.int16)
    for i, pt in enumerate(parts):
        c = np.array([[x, y, z] for x in (pt.lo[0], pt.hi[0]) for y in (pt.lo[1], pt.hi[1]) for z in (pt.lo[2], pt.hi[2])], F) @ R.T; a, b = c.min(0), c.max(0)
        i0, i1 = max(0, int((a[0] - x0) * res) // K * K), min(W, int((b[0] - x0) * res) + 1); j0, j1 = max(0, int((y1 - b[1]) * res) // K * K), min(H, int((y1 - a[1]) * res) + 1)
        if i1 <= i0 or j1 <= j0: continue
        DETAIL[0] = False; xs = x0 + (np.arange(i0, i1 + K, K) + .5) / res; ys = y1 - (np.arange(j0, j1 + K, K) + .5) / res; cx, cy = np.meshgrid(xs, ys)
        z, hit = _hit(pt, cx.ravel(), cy.ravel(), np.full(cx.size, b[2]), a[2], R, 26, .9); zc = np.where(hit, z, -1e6).reshape(cx.shape)
        p = np.pad(zc, 1, constant_values=-1e6); near = np.max([p[1 + u:p.shape[0] - 1 + u, 1 + v:p.shape[1] - 1 + v] for u in (-1, 0, 1) for v in (-1, 0, 1)], 0)
        if not (near > -1e5).any(): DETAIL[0] = True; continue
        up = np.repeat(np.repeat(near, K, 0), K, 1)[:j1 - j0, :i1 - i0]; tj, ti = np.where((up > -1e5) & (up + 3 > Z[j0:j1, i0:i1])); X = x0 + (ti + i0 + .5) / res; Y = y1 - (tj + j0 + .5) / res
        DETAIL[0] = shade; z, hit = _hit(pt, X, Y, up[tj, ti] + 1.3, a[2], R, 13 if shade else 7, pt.step + .12); DETAIL[0] = True; tj += j0; ti += i0
        w = hit & (z > Z[tj, ti]); 
        if not w.any(): continue
        tj, ti = tj[w], ti[w]; w3 = np.stack([X[w], Y[w], z[w]], -1).astype(F) @ R; Z[tj, ti] = z[w]; P[tj, ti] = w3; G[tj, ti] = i
        if shade:
            e = .2; g = np.zeros_like(w3)
            for s in ((1, -1, -1), (-1, -1, 1), (-1, 1, -1), (1, 1, 1)): s = np.array(s, F); g += s * pt.f(w3 + s * e)[:, None]
            N[tj, ti] = g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-6)
    return Z, N, P, G
class Wrap:
    """把皺褶攤平到肢體表面（軸向距離、周向弧長），避免線條鑽進體內只剩小點"""
    def __init__(w, o, tip, ref, r): w.o = np.asarray(o, F); w.ax = nrm(np.asarray(tip, F) - w.o); w.u = nrm(np.asarray(ref, F) - w.ax * (np.asarray(ref, F) @ w.ax)); w.v = np.cross(w.ax, w.u); w.r = r
    def uv(w, q): q = np.asarray(q, F) - w.o; return q @ w.ax, np.arctan2(q @ w.v, q @ w.u)
    def crease(w, uv, a, b, wd, dep):
        if not DETAIL[0]: return 0.
        h, t = uv; (h0, t0), (h1, t1) = a, b; dt = (t1 - t0 + np.pi) % (2 * np.pi) - np.pi; X = h - h0; Y = ((t - t0 - dt / 2 + np.pi) % (2 * np.pi) - np.pi + dt / 2) * w.r; dx, dy = h1 - h0, dt * w.r
        L2 = dx * dx + dy * dy; k = np.clip((X * dx + Y * dy) / L2, 0, 1); bow = np.sin(np.pi * k) * .09 * L2 ** .5; nx, ny = -dy / L2 ** .5, dx / L2 ** .5
        sd = (X - dx * k) * nx + (Y - dy * k) * ny - bow; al = np.hypot(X - dx * k, Y - dy * k); d = np.where((k > 0) & (k < 1), np.abs(sd), np.hypot(al, bow)); e = np.sin(np.pi * np.clip(k * .84 + .08, 0, 1)) ** .8
        return e * dep * (np.exp(-(d / wd) ** 2) - .6 * np.exp(-((d - 2 * wd) / (wd * 1.0)) ** 2))
