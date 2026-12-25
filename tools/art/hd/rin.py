"""RIN 的立體模型；服裝依主視覺：無袖藍衣白滾邊、青色腰帶、紫色馬尾、束口褲、米色短靴。"""
from sdf import *
from rex import fr2, r2, hexs
SK, HA, TP, TR, SA, PT, WR, BT, SO, EY, LG = range(11)
RAMP = {SK: '4e2030 8a4648 b8685a de9670 f3bf95 ffe0bd ffe9c4', HA: '160c30 2f1c58 4b2f7e 6a45a4 8d64c6 c49be8 ffb08a', TP: '0a0e28 141c48 20306c 304690 4a68b4 86a6dc ff9a5c', TR: '2c3654 5d7092 8fa8bc bfd2da e2eeec ffffff fff0ca',
 SA: '052c36 0b4c54 127670 22a294 4fd2bc a8f4e2 fff0ca', PT: '0c0b20 191a38 262950 363c6a 4e5788 7a86b4 f08c5c', WR: '0a0f28 16204a 243468 365088 5674ac 90b0d8 ffb078', BT: '2a1c24 503a3a 7c5f4e a88660 cdae80 efd6a8 ffdca8',
 SO: '161220 2a2230 40343e 5a4a50 7c6a6a a69288 ffb878', EY: '101628 101628 6a3f9a a878d8 fbf6f2 ffffff ffffff', LG: '3a2a2c 5a4440 7c6256 9c8068 bca288 dcc8a8 ffdca8'}
ALT = {TP: '240814 48101f 74202e a03640 c85c56 f09a84 ffc58a', SA: '40200a 6e3c0e a06418 d09428 f0c452 ffec9c fff0ca', PT: '16150f 2a2823 403c35 5a554a 7a7464 a8a08a ffc58a', HA: '08202c 123c4a 1f5c68 34808a 5caeb0 a6e2da ffd0a0', WR: '240814 42121f 662434 8c3c46 b46260 e29c8c ffc58a'}
TH = {SK: (-.25, .04, .34, .62, .86), HA: (-.05, .2, .44, .66, .85), TP: (-.12, .18, .46, .7, .9), TR: (-.4, -.1, .15, .4, .7), SA: (-.15, .14, .42, .66, .88), PT: (-.1, .2, .48, .72, .93), WR: (-.1, .2, .46, .7, .9), BT: (-.15, .14, .42, .68, .9)}
SPEC = {HA: (.85, 20, .32), BT: (.92, 20, .14)}
def lut(alt): r = {**RAMP, **(ALT if alt else {})}; return np.stack([hexs(r[m]) for m in range(11)]).astype(F)
def build(p):
    parts = []; V = lambda k: A(*p[k]); P, N, H = V('P'), V('N'), V('H'); mid = V('mid'); Mp, Hd = fr2(p['py'], nrm(mid - P)[:2]), fr2(p['hy'], p['hup']); pu = Mp[1]; Mc = fr2(p['cy'], nrm(N - P)[:2]); ch = p.get('chains', {})
    C = lambda x, y, z: N + x * Mc[0] + y * Mc[1] + z * Mc[2]
    B = lambda x, y, z: P + x * Mp[0] + y * pu + z * Mp[2]
    def add(fn, pts, pad, mat, grp, step=.8): q = np.array(pts, F); parts.append(Part(fn, q.min(0) - pad, q.max(0) + pad, mat, grp, step))
    const = lambda m, o=0.: (lambda q, n: (np.full(len(q), m), np.full(len(q), o, F)))
    # ── 上衣
    wj = Wrap(C(0, 0, 0), mid - pu * 4, Mc[0], 9); D = lambda h, a: (h, np.radians(a)); jc = [(D(17, 40), D(27, 95), 1., .7), (D(20, 80), D(29, 130), 1., .7), (D(17, -40), D(27, -95), 1., .7), (D(24, 20), D(29, 70), .9, .6), (D(12, 110), D(20, 150), 1., .55), (D(25, 150), D(30, 80), .9, .6), (D(27, -20), D(30, 40), .9, .55)]
    def top(q):
        d = ell(q, C(-.4, -12, 0), (8., 12.5, 10.4), Mc)
        for s in (-1, 1): d = smin(d, ell(q, C(4.6, -13.6, s * 4.4), (4.9, 4.9, 4.7), Mc), 2.4); d = smin(d, cone(q, C(-1, -3.6, s * 3.5), C(-1, -5.4, s * 7.4), 3.8, 3.4), 4)
        d = smin(d, cone(q, C(-.6, -17, 0), mid - pu * 3, 8., 6.8), 6); d = smin(d, ell(q, P + pu * 6, (8.6, 8.5, 9.8), Mp), 6); a = wj.uv(q)
        for c in jc: d = d + wj.crease(a, *c)
        return d
    def topm(q, n):
        l = (q - N) @ Mc.T; x, y, z = l.T; arm = np.abs(z) - (8.6 - .035 * (y + 7) ** 2 * (y > -16)); trim = (np.abs(arm + .1) < .8) & (y > -15); lap = (x > 0) & (np.abs(z - (-(y + 5) * .42 - 1.5)) < .75) & (y < -4) & (y > -21); m = np.where(trim | lap, TR, TP)
        e = (np.abs(arm + 1.1) < .22) & (y > -15) | (x > 0) & (np.abs(np.abs(z - (-(y + 5) * .42 - 1.5)) - .95) < .2) & (y < -4) & (y > -21); back = (x < 0) & (np.abs(z) < .25); return m, np.where(e, -.4, 0) + np.where(back, -.3, 0)
    add(top, [N, P, C(0, -8, 11), C(0, -8, -11)], 13, topm, 1)
    nk0, nk1 = C(-.6, -3, 0), H + Hd[0] * -2.2 + Hd[1] * -5
    add(lambda q: smin(cone(q, nk0, nk1, 4., 3.7), smin(cone(q, C(-1, -3, 5), nk1, 1.6, 2.4), cone(q, C(-1, -3, -5), nk1, 1.6, 2.4), 2), 3), [nk0, nk1], 8, const(SK, -.12), 2)
    nu = nrm(nk1 - nk0)
    def coll(q): h = (q - nk0) @ nu; r = cone(q, nk0, nk0 + nu * 5, 5.5, 4.9); return smax(smax(r, -(r + 1.1), .3), np.abs(h - 2.9) - 2.1, .5)
    add(coll, [nk0, nk0 + nu * 5], 7, lambda q, n: (np.where((q - nk0) @ nu > 4.1, TR, TP), np.where(np.abs((q - nk0) @ nu - 4.) < .22, -.4, 0.)), 3)
    # ── 腰帶與結
    w0 = P + pu * 9.4
    def sash(q):
        h = (q - w0) @ pu; a = np.arctan2((q - w0) @ Mp[2], (q - w0) @ Mp[0]); d = smax(ell(q, w0, (8.6, 15, 9.6), Mp), np.abs(h) - 4.1, 1.2)
        return d + (.45 * np.exp(-((((h * .42 + .28 * np.sin(a * 2 + .6)) % 1) - .5) / .15) ** 2) if DETAIL[0] else 0)
    add(sash, [w0], 12, const(SA), 4, .7)
    # ── 腿
    legs = {}
    for s, k in ((1, 'n'), (-1, 'f')):
        hp = B(0, -1, s * 5.4); kn, an = ik3(hp, V(k + 'f'), p['th'], p['sh'], V(k + 'kp')); fy = fr2(p[k + 'fy'], p[k + 'fup']); th = nrm(kn - hp); kf = nrm(nrm(kn - (hp + an) / 2)); sd = nrm(np.cross(th, kf)); sd = sd * (1 if sd[2] > 0 else -1); legs[k] = (hp, th)
        T = lambda t, a, b, hp=hp, kn=kn, kf=kf, sd=sd: hp + (kn - hp) * t + kf * a + sd * b
        S = lambda t, a, b, kn=kn, an=an, kf=kf, sd=sd: kn + (an - kn) * t + kf * a + sd * b
        wt, ws = Wrap(hp, kn, kf, 8.6), Wrap(kn, an, kf, 7.2); sg = 1 if wt.uv(hp + sd + th)[1] > 0 else -1; E = lambda h, a, sg=sg: (h, np.radians(a) * sg)
        ct = [(E(2, 20), E(14, 90), 1.1, .8), (E(8, -20), E(22, 45), 1., .7), (E(27, 170), E(34, 80), 1., .95), (E(22, 165), E(30, 95), 1., .75), (E(33, 150), E(37, 40), .9, .8), (E(14, 110), E(26, 75), 1.1, .5)]
        cs = [(E(1, 165), E(5, 60), .95, .85), (E(4, -30), E(12, 40), .9, .55), (E(8, 30), E(15, 120), 1., .8), (E(12, -40), E(17, 30), .9, .8), (E(15, 60), E(19, 140), .9, .8), (E(17, -80), E(20, 0), .8, .6), (E(18.6, 20), E(20, 90), .8, .6)]
        def leg(q, hp=hp, kn=kn, T=T, S=S, wt=wt, ws=ws, ct=ct, cs=cs, s=s):
            d = cone(q, hp, T(.45, 0, 0), 9., 8.6); d = smin(d, cone(q, T(.4, 0, 0), kn, 8.6, 6.5), 3); d = smin(d, cone(q, kn, S(.32, -1.4, 0), 6.5, 7.9), 3); d = smin(d, cone(q, S(.32, -1.4, 0), S(.52, -.4, 0), 7.9, 6.7), 3); d = smin(d, ell(q, B(-3.4, 1, s * 4.6), (7.8, 8.4, 6.6), Mp), 4); d = smin(d, ell(q, P + pu * 3, (8.8, 6.6, 9.8), Mp), 5)
            a, b = wt.uv(q), ws.uv(q); m = a[0] < 37
            for c in ct: d = d + wt.crease(a, *c) * m
            for c in cs: d = d + ws.crease(b, *c) * (b[0] > -1)
            return d
        def pant(q, n, kn=kn, hp=hp, th=th, an=an, sd=sd, s=s):
            sh = nrm(an - kn); up_ = (q - kn) @ th < 0; ax = np.where(up_[:, None], np.cross(th, sd), np.cross(sh, sd)); o = np.where(up_[:, None], hp, kn); a = np.abs(((q - o) * ax).sum(1)); side = ((q - o) @ sd) > 3; return np.where((a < 1.) & side, SA, PT), np.where((np.abs(a - 1.15) < .22) & side, -.4, 0.) - (0 if s > 0 else .16)
        add(leg, [hp, kn, S(.6, 0, 0), P], 13, pant, 10 + s, .64)
        add(lambda q, S=S, kn=kn, an=an: smax(cone(q, S(.5, 0, 0), S(.68, 0, 0), 5.7, 5.2), np.abs((q - S(.6, 0, 0)) @ nrm(an - kn)) - 2.7, .6) + .28 * (np.abs(((q - kn) @ nrm(an - kn) * .5) % 1 - .5) < .14), [S(.6, 0, 0)], 8, const(WR, 0 if s > 0 else -.12), 16 + s)
        an = an - fy[1] * .65; Fo = lambda x, y, z, an=an, fy=fy: an + x * fy[0] + y * fy[1] + z * fy[2]
        def boot(q, Fo=Fo, S=S, an=an, fy=fy):
            d = cone(q, S(.72, 0, 0), an + fy[1], 5.3, 4.4); d = smin(d, ell(q, Fo(-2.4, -2.8, 0), (4.4, 4.2, 4.), fy), 2); d = smin(d, cone(q, Fo(1, -1.4, 0), Fo(9, -3.7, 0), 4.2, 3.1), 3.); d = smin(d, ell(q, Fo(10.4, -3.6, 0), (4.7, 2.9, 3.9), fy), 1.6); d = smin(d, cone(q, S(.7, 0, 0), S(.735, 0, 0), 5.7, 5.5), .4)
            for a, b, w in ((Fo(3.6, 3.4, -4), Fo(3.8, 2.2, 4.4), .8), (Fo(-4, 3, 3), Fo(3, 5.4, 3.8), .8), (Fo(5.6, .4, -4), Fo(4.8, -.6, 4.4), .8), (Fo(-3.5, 6, 3), Fo(3, 7.6, 3.4), .7)): d = d + crease(q, a, b, w, .6)
            return smax(d, -((q - an) @ fy[1] + 5.3), .5)
        def bootm(q, n, an=an, fy=fy): l = (q - an) @ fy.T; h = l[:, 1]; st = np.abs(h - 2.6 - .1 * l[:, 0]) < .85; toe = np.abs(l[:, 0] - 8.2 + .1 * l[:, 2] ** 2) < .28; return np.where(st, LG, BT), np.where(np.abs(np.abs(h - 2.6 - .1 * l[:, 0]) - 1.05) < .22, -.4, 0) + np.where(toe & (h < 0), -.35, 0)
        add(boot, [S(.68, 0, 0), an, Fo(14, -7, 0), Fo(-6, -7, 0)], 7, bootm, 20 + s)
        add(lambda q, Fo=Fo, an=an, fy=fy: smax(smin(smin(ell(q, Fo(-2.2, -5.8, 0), (5.2, 7, 4.6), fy), cone(q, Fo(-1, -5.8, 0), Fo(8, -5.8, 0), 4.2, 4.1), 1), ell(q, Fo(10.2, -5.8, 0), (5.6, 7, 4.6), fy), 1), np.abs((q - an) @ fy[1] + 6.15) - 1.15, .3), [Fo(0, -6, 0), Fo(14, -6, 0), Fo(-6, -6, 0)], 6, const(SO), 24 + s)
    # ── 衣襬：前後兩片貼著大腿垂下，側邊開衩
    for sg_, g in ((1, 40), (-1, 41)):
        hp, th = max(legs.values(), key=lambda v: sg_ * float(v[1] @ Mp[0])); a = np.arctan2(float(th @ Mp[0]), float(-th @ pu)); a = float(np.clip(a, -.25, 2.) if sg_ > 0 else np.clip(a, -1.6, .5)); dr = np.sin(a) * Mp[0] - np.cos(a) * pu; nf = (np.cos(a) * Mp[0] + np.sin(a) * pu) * sg_; o = B(sg_ * 3.2, 3.5, 0); e = o + dr * 19 + nf * 6.2; dr = nrm(e - o); nf = nrm(nf - dr * (nf @ dr)); sd = nrm(np.cross(dr, nf)); M_ = np.stack([nf, dr, sd]).astype(F); c0 = o
        def flap(q, M_=M_, c0=c0):
            l = (q - c0) @ M_.T; t = np.clip(l[:, 1] / 19, 0, 1); w = 9.4 + 2.2 * t; z = np.clip(np.abs(l[:, 2]) / w, 0, 1); cur = 6.2 * (1 - z ** 2.4) ** .6 * (1 - .15 * t) + (.22 * np.cos(l[:, 2] * .9 + 1) * t if DETAIL[0] else 0); return smax(smax(np.abs(l[:, 0] - cur) * .72 - .8, np.abs(l[:, 2]) - w, .8), np.abs(l[:, 1] - 9) - 9.6 + .5 * z, .8)
        def flapm(q, n, M_=M_, c0=c0): l = (q - c0) @ M_.T; w = 9.4 + 2.2 * np.clip(l[:, 1] / 19, 0, 1); b = np.maximum(l[:, 1] - 18.6, np.abs(l[:, 2]) - w) ; return np.where(b > -1.7, TR, TP), np.where(np.abs(b + 1.8) < .22, -.4, 0.)
        add(flap, [o, e, o + sd * 10, o - sd * 10, e + sd * 10, e - sd * 10, e + nf * 5], 4, flapm, g, .55)
    # ── 手臂
    for s, k in ((1, 'n'), (-1, 'f')):
        sh = C(-1, -6.2, s * 11); w = V(k + 'h'); el, w = ik3(sh, w, p['ua'], p['fa'], V(k + 'ep')); e1 = nrm(w - el); u1 = nrm(el - sh); bi = nrm(nrm(w - sh) - u1 * (nrm(w - sh) @ u1)); dk = 0 if s > 0 else .1
        U = lambda t, a, b, sh=sh, el=el, bi=bi, si=nrm(np.cross(u1, bi)): sh + (el - sh) * t + bi * a + si * b
        fb = nrm(u1 * -1 - e1 * (-u1 @ e1)); fs = nrm(np.cross(e1, fb)); s2 = 1 if fs[2] > 0 else -1; W = lambda t, a, b, el=el, w=w, fb=fb, fs=fs: el + (w - el) * t + fb * a + fs * b
        def arm(q, U=U, W=W, el=el, sh=sh):
            d = ell(q, U(.08, .2, 0), (5.2, 5.4, 5.1)); d = smin(d, cone(q, U(.1, 0, 0), el, 4.1, 3.3), 2.4); d = smin(d, ell(q, U(.5, 1.1, 0), (3.6, 3.6, 3.7)), 3); d = smin(d, ell(q, U(.5, -1.1, 0), (3.4, 3.4, 3.4)), 3); return smin(d, cone(q, el, W(.4, 0, 0), 3.4, 3.7), 2)
        add(arm, [sh, el, W(.4, 0, 0)], 7, const(SK, -dk), 30 + s)
        def wrap(q, W=W, el=el, e1=e1, w=w): h = (q - el) @ e1; d = cone(q, W(.36, 0, 0), W(1, 0, 0), 4.7, 3.6); return d + (.32 * np.exp(-(((((h + .22 * ((q - el) @ fb)) * .42) % 1) - .5) / .13) ** 2) if DETAIL[0] else 0)
        add(wrap, [W(.3, 0, 0), w], 6, lambda q, n, el=el, e1=e1, dk=dk: (np.where((((q - el) @ e1) < 9) | (((q - el) @ e1) > 20.6), SA, WR), np.full(len(q), -dk, F)), 32 + s, .7)
        gr = r2(e1[:2], p.get(k + 'ga', 0)); g1 = nrm((gr[0], gr[1], e1[2])); gu = nrm(fb - g1 * (fb @ g1)); gs = nrm(np.cross(g1, gu)) * s2; Mg = np.stack([g1, gu, gs]).astype(F); X = lambda x, y, z, w=w, Mg=Mg: w + x * Mg[0] + y * Mg[1] + z * Mg[2]
        if p.get(k + 'open'):
            Mo = np.stack([g1, gu, gs]).astype(F)
            def hand(q, X=X, Mo=Mo):
                d = ell(q, X(3.4, 0, 0), (4., 3.6, 1.9), Mo)
                for i, l in enumerate((9.6, 11.4, 11., 9.)): y = (1.5 - i) * 1.9; d = smin(d, cone(q, X(5, y, 0), X(l, y * 1.3, -.4), 1.05, .8), .5)
                return smin(d, cone(q, X(2, 2.6, .4), X(6, 5.6, .8), 1.25, .9), .8)
            add(hand, [X(0, 0, 0), X(12, 0, 0)], 7, const(SK, -dk), 36 + s)
        else:
            def fist(q, X=X, Mg=Mg, w=w):
                d = ell(q, X(3.6, .1, 0), (4.2, 3.7, 3.5), Mg); d = smin(d, box(q, X(7.2, .4, 0), (3.2, 3.6, 3.7), 1.7, Mg), 1.4); l = (q - w) @ Mg.T; f = np.abs((l[:, 2] / 1.85 + 100) % 1 - .5); return d + ((.42 * np.exp(-(f / .14) ** 2) * (l[:, 0] > 6) + .45 * np.exp(-((l[:, 0] - 6. + .1 * l[:, 1]) / .45) ** 2)) if DETAIL[0] else 0)
            add(fist, [X(-1, 0, 0), X(11, 0, 0)], 6, const(SK, -dk), 36 + s, .72)
            add(lambda q, X=X: smin(cone(q, X(2.4, -2, 2.4), X(5, -2.8, 3.6), 1.4, 1.4), cone(q, X(5, -2.8, 3.6), X(8., -2.4, 3.), 1.4, 1.2), .6), [X(5, -2, 3)], 6, const(SK, .04 - dk), 38 + s)
    # ── 頭
    sc = .93
    def head(q0):
        q = (q0 - H) @ Hd.T / sc; m = q * A(1, 1, 0) + np.abs(q[:, 2:3]) * A(0, 0, 1); d = ell(m, (-1., 3., 0), (8.7, 8.4, 7.2)); d = smin(d, box(m, (2.4, -1.9, 0), (4.7, 4.8, 4.5), 3), 3); d = smin(d, cone(m, (-1.6, -3.6, 4.1), (5.6, -7.8, .5), 1.5, 1.4), 3); d = smin(d, ell(m, (6.3, -7.6, 0), (1.5, 1.4, 1.5)), 2)
        d = smin(d, ell(m, (4.6, -2.6, 2.9), (2.7, 3., 2.7)), 3.2); d = smax(d, -ell(m, (9., -.2, 3.2), (1.4, 1.7, 2.1)), 1.8); d = smin(d, cone(m, (7.3, .4, 0), (9., -2.7, 0), .5, .6), 1.1); d = smin(d, ell(m, (7.2, -5.1, 0), (1.05, 1., 1.6)), .9); d = smin(d, smax(ell(m, (-1.2, -1.2, 6.6), (1.9, 2.8, 1.1)), -ell(m, (-.8, -1., 7.8), (1., 1.6, .8)), .5), .5); return smin(d, ell(m, (6.9, -.6, 3.1), (1.4, 1.5, 1.7)), .3) * sc
    def headm(q0, n):
        q = (q0 - H) @ Hd.T / sc; z = np.abs(q[:, 2]); x, y = q[:, 0], q[:, 1]; fr = x > 3.4; o = np.zeros(len(q), F); m = np.full(len(q), SK); ye = p['yell']
        ey = fr & (((z - 3.2) / 2.1) ** 2 + ((y + .55 - .14 * (z - 3)) / (1.6 if ye < 2 else .45)) ** 2 < 1); m = np.where(ey, EY, m); o = np.where(ey, 3., o); cx = np.where(q[:, 2] > 0, 2.9, -3.1); ir = ey & (np.abs(q[:, 2] - cx) < 1.05); o = np.where(ir, 1.4, o); o = np.where(ir & (np.abs(q[:, 2] - cx) < .5) & (y < .2), -3, o)
        lid = fr & (np.abs(y - 1.1 - .24 * (z - 3)) < .42) & (z > 1.1) & (z < 5.6); m = np.where(lid, EY, m); o = np.where(lid, -3, o)
        br = fr & (np.abs(y - 3.1 - .26 * (z - 1.4) + .1 * np.maximum(z - 4, 0) ** 2) < .38) & (z > .9) & (z < 5.4); m = np.where(br, HA, m); o = np.where(br, -.9, o); o = np.where((m == SK) & fr & (y < -.8), .1, o); o = np.where((m == SK) & (x > 4.5) & (y < -3.2) & (y > -7), .24, o); lip = fr & (np.abs(y + 5.1) < .8) & (z < 1.7); o = np.where(lip, .06, o); mo = fr & (np.abs(y + 5.05 - .04 * z) < .2) & (z < 1.9); o = np.where(mo & (ye == 0), -1.4, o)
        if ye: w_ = ((z / 2.) ** 2 + ((y + 5.3) / 1.3) ** 2 < 1) & fr; m = np.where(w_, EY, m); o = np.where(w_, np.where(y > -4.7, 3., -3), o)
        return m, o
    add(head, [H], 12, headm, 50, .72)
    h_ = lambda x, y, z: A(x, y, z)
    lock = [((1.5, 11., 1), (7.8, 8.4, 2.2), (9.6, 3.2, 1.2), 2.4), ((1.5, 11., 3), (6.6, 8, 5), (7.8, 2.2, 5.4), 2.4), ((0, 10.6, 4.4), (4., 6., 7.2), (5., -1.6, 7.4), 2.3), ((-.6, 9., 5.4), (2., 3., 7.9), (3., -9.5, 7.), 1.8), ((1.5, 11., -1), (7.8, 8.2, -1.), (9.8, 2.6, -.8), 2.3), ((1.5, 11., -3), (6.6, 7.6, -4.6), (8., .8, -4.6), 2.3), ((0, 10, -5), (3, 3, -7.4), (4.2, -8, -6.6), 1.8), ((-2, 11, 0), (3, 13., 1), (7.5, 10.2, .6), 1.5)]
    rt = h_(-8.6, 7.4, 0)
    def hair(q0):
        q = (q0 - H) @ Hd.T / sc; d = smax(ell(q, (-1.7, 3.6, 0), (9.3, 8.7, 7.9)), -(q[:, 1] - 4.4 - .62 * q[:, 0] + .1 * np.abs(q[:, 2])), .8); d = smin(d, cone(q, (-5, 5.5, 0), rt, 5, 2.6), 2.5)
        if DETAIL[0]: v = q - rt; a = np.arctan2(v[:, 2], v[:, 1] + 1e-4); d = d + .28 * np.exp(-((((a * 2.6) % 1) - .5) / .16) ** 2) * (q[:, 0] < 3)
        for a, b, c, r in lock: d = smin(d, smin(cone(q, a, b, r * .8, r), cone(q, b, c, r, .15), .5), .35)
        return d * sc
    add(hair, [H], 17, const(HA), 51, .66)
    Rt = H + (Hd.T @ rt) * sc; add(lambda q: smin(ell(q, Rt, (2.8, 3.4, 3.4), Hd), ell(q, Rt + Hd[1] * 1.6 - Hd[0] * .8, (1.8, 1.8, 3.8), Hd), .4), [Rt], 5, const(SA, .05), 52)
    # ── 馬尾：多束髮絲沿動態鏈展開
    if ch.get('tail') is not None:
        c = np.asarray(ch['tail'], F); c = c + (Rt[:2] - c[0]) * np.linspace(1, 0, len(c))[:, None]; 
        for _ in range(3): c = np.concatenate([c[:1], (c[:-2] + 2 * c[1:-1] + c[2:]) / 4, c[-1:]])
        t = np.linspace(0, 1, len(c)); g = np.gradient(c, axis=0); nn = np.stack([-g[:, 1], g[:, 0]], 1) / np.maximum(np.hypot(*g.T), 1e-3)[:, None]; tt = np.linspace(0, 1, 13); wdt = np.sin(np.pi * np.clip(tt * .82 + .06, 0, 1)) ** .8
        ip = lambda v: np.interp(tt, t, v)
        for i, (o, z, r, l) in enumerate(((0, 0, 3.2, 1.), (-.9, 1.6, 2.4, .95), (.9, 1.4, 2.4, .9), (-1.7, -.6, 1.9, 1.), (1.7, -.8, 1.9, .82), (-.2, 2.8, 1.9, .86), (2.3, .6, 1.1, .7), (-2.4, 1., 1.2, .9))):
            off = o * 2.5 * wdt * (1 + .25 * np.sin(tt * 7 + i * 1.7)); q3 = np.stack([ip(c[:, 0]) + ip(nn[:, 0]) * off, ip(c[:, 1]) + ip(nn[:, 1]) * off, z * wdt - 1.], 1).astype(F); m_ = max(4, int(round(13 * l))); q3 = q3[:m_]; rr = r * np.sin(np.pi * np.clip(np.linspace(.2, 1, m_), 0, 1)) ** .7; rr[-1] = .1
            def strand(q, q3=q3, rr=rr):
                d = 1e9
                for a, b, ra, rb in zip(q3, q3[1:], rr, rr[1:]): d = np.minimum(d, cone(q, a, b, ra, rb))
                return d
            add(strand, q3, 4, const(HA, (-.06, .05, .02, -.12, -.1, .1, 0, 0)[i]), 53 if i < 6 else 54)
    # ── 腰帶飄帶
    kn_ = w0 - Mp[0] * 6.6 + Mp[2] * 5.6; add(lambda q: smin(smin(ell(q, kn_, (2.6, 2.6, 2.6)), ell(q, kn_ + A(-3, 2.2, .5), (3.6, 1.9, 1.5), fr2(0, (.55, .84))), .3), ell(q, kn_ + A(-3.2, -1.6, .5), (3.4, 1.8, 1.5), fr2(0, (-.4, .9))), .3), [kn_], 7, const(SA, .06), 60)
    for i, nme in enumerate(('sash', 'sash2')):
        if ch.get(nme) is None: continue
        c = np.asarray(ch[nme], F); c = c + (kn_[:2] - c[0]) * np.linspace(1, 0, len(c))[:, None]; q3 = np.concatenate([c, np.linspace(kn_[2], 7 - i * 3, len(c))[:, None]], 1).astype(F); L_ = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(q3, axis=0), axis=1))]); tot = L_[-1]
        def rib(q, q3=q3, L_=L_, tot=tot, info=False):
            best = np.full(len(q), 1e9, F); bu = np.zeros(len(q), F); bt = np.zeros(len(q), F)
            for j in range(len(q3) - 1):
                a, b = q3[j], q3[j + 1]; e = nrm(b - a); n2 = nrm((-e[1], e[0], 0)); n3 = np.cross(e, n2); ln = L_[j + 1] - L_[j]; v = q - a; h = v @ e; hc = np.clip(h, 0, ln); u = v @ n2; tt_ = (L_[j] + hc) / tot; wd = 1.9 + 2.6 * tt_ ** .7; zf = .8 * np.sin(u * 1.1 + tt_ * 4) if DETAIL[0] else 0; d = np.sqrt(np.maximum(np.abs(u) - wd, 0) ** 2 + np.maximum(np.abs(v @ n3 - zf) - .35, 0) ** 2 + (h - hc) ** 2) - .45
                m = d < best; best = np.where(m, d, best); bu = np.where(m, np.abs(u) / wd, bu); bt = np.where(m, tt_, bt)
            return (bu, bt) if info else best
        add(rib, q3, 6, lambda q, n, rib=rib, i=i: (np.full(len(q), SA), np.where(np.abs(rib(q, info=True)[0] - .78) < .06, -.3, 0.) - .12 * i), 61 + i, .62)
    return parts
