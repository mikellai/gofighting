import numpy as np, sys, time
from PIL import Image
from sdf import *
SK, HA, JK, TK, GL, ST, PT, BL, BT, SO, ME, EY, LG = range(13)
RAMP = {SK: '4a1f2b 7d3a3c a85a48 cf8560 eab084 fbd8ab ffe9c4', HA: '2b2c48 50557a 7f8aae a9b6d0 d0dbe8 f3f7fa fff3d6', JK: '090b16 131627 1f2439 30374f 4d5776 8f9cc2 ff9a5c',
 TK: '3b3a55 6b6b8c 9294b0 b6b9cc d6d7e0 f5f1e8 fff0ca', GL: '3a0b1a 681526 93232c bf3a33 dd5a40 f59465 ffc58a', ST: '4d3a44 86696b b3977f d2ba94 ead8b2 fff3d2 fff0ca',
 PT: '151a30 26304c 384766 4e6382 6a85a0 93b0c2 f0b083', BL: '23131c 42242a 663a38 8f5943 b87c52 dca56c ffb878', BT: '070912 111422 1c2033 2c324a 4a516c 8089a8 ef8c56',
 SO: '161625 2b2c40 43445a 5f6076 8486 9a'.replace('8486 9a', '84869a adaebb ffb878'), ME: '4a3a3a 8a7050 b8934f dcb868 f3d88c fff6d0 fff6d0', EY: '101628 101628 3f6fb0 7fb4e0 f6f2ea ffffff ffffff', LG: '171a2c 2e2f45 484a62 676a82 8f92a6 b9bccb ffc58a'}
ALT = {JK: '1c0810 34101b 551b26 7a2b31 a04a45 e08a72 ffc58a', GL: '0b1c34 14324f 1f5075 2f7899 4fa3bb 8fdce4 d8f4e8', PT: '1c1b18 32322d 4b4b42 67665a 87846f b3ae92 ffc58a', HA: '2a1a18 4a2b24 754630 a56a3c cf994f f0cc80 fff0ca', TK: '1a1a2a 2c2d42 40425a 575a73 747891 a2a7ba ffc58a'}
TH = {SK: (-.2, .1, .4, .66, .86), HA: (.02, .26, .48, .67, .82), JK: (-.1, .22, .5, .74, .93), TK: (-.45, -.18, .1, .42, .78), GL: (-.18, .12, .4, .66, .9), PT: (-.1, .2, .48, .72, .93), BT: (-.1, .25, .52, .76, .94)}
def hexs(s): return np.array([[int(c[i:i + 2], 16) for i in (0, 2, 4)] for c in s.split()], np.uint8)
def fr2(yaw, up, z=0.):
    """以平面內的上方向與偏航角建立座標系。列：前、上、右（近側）"""
    u = nrm((up[0], up[1], z)); e = nrm((u[1], -u[0], 0)); a = np.radians(yaw); f = e * np.cos(a) + A(0, 0, 1) * np.sin(a); f = nrm(f - u * (f @ u)); return np.stack([f, u, np.cross(f, u)]).astype(F)
def r2(v, deg): c, s = np.cos(np.radians(deg)), np.sin(np.radians(deg)); return np.array([v[0] * c - v[1] * s, v[0] * s + v[1] * c])
def lift(J, L, rin=False):
    """把二維骨架轉成立體姿勢：平面位置（含觸及距離）不變，只補上深度與轉身角度"""
    q = J['p']; o = {}; P, N, mid = J['P'], J['N'], J['mid']; sw3 = 11.5 if rin else 15.
    asn = lambda v: float(np.degrees(np.arcsin(np.clip(v, -.97, .97))))
    o.update(P=(*P, 0), N=(*N, 1), mid=(*mid, .5), cy=asn(q['tw'] * L.get('sw', 10) / sw3), py=asn(q['htw'] * .85), yell={'n': 0, 'y': 1, 'h': 2}[q['face']])
    ha = J['ha']; o['H'] = (*(J['head'] + r2((3.2, 10.) if rin else (3.6, 12.6), ha)), 2.); o['hup'] = tuple(r2((0, 1), ha)); o['hy'] = 34 if q['tw'] > -.3 else 28
    cz = np.cos(np.radians(o['cy'])) * sw3
    for k, s, sc in (('n', 1, 'nl'), ('f', -1, 'al')):
        el, w = J[k + 'el'], J[k + 'w']; l = q[sc]; full = L['ua'] + L['fa']; ext = min(1, float(np.hypot(*(w - J[k + 's']))) / (full * l)); zs = s * cz; z = zs * (.5 + .45 * ext ** 4) + (full * (1 - l * l) ** .5 * .8 if l < .99 else 0)
        ax = N - P; tb = float(np.clip((w - P) @ ax / (ax @ ax), -.1, 1)); ds = float(np.hypot(*(w - P - ax * tb)))              # 手腕貼近軀幹時推到體表外
        if ds < 15 and k == 'n': z = max(z, (11.5 if rin else 15.) * (1 - (ds / 15) ** 2) ** .5 + 3)
        if k == 'f' and q['front'] in ('farm',): z = 13.
        if k == 'n' and q['front'] == 'narmback': z = -13.
        o[k + 'h'] = (*w, z); o[k + 'ep'] = (*(el - (J[k + 's'] + w) / 2) / 8 + np.array(q[k + 'e']) * .25, .45 if k == 'n' else -.12); o[k + 'gs'] = q[k + 'gs']; o[k + 'ga'] = q[k + 'g']; o[k + 'open'] = q[k + 'hd'] == 'o'
        a = J[k + 'fa']; fz = 8. if k == 'n' else -7.; fz = 9. if (k == 'f' and q['front'] == 'fleg') else fz; o[k + 'f'] = (*J[k + 'an'], fz); o[k + 'fup'] = tuple(r2((0, 1), a)); o[k + 'fy'] = (42 if k == 'n' else 14) * max(0., 1 - abs(a) / 40) + 6
        kn = J[k + 'kn']; hp = J[k + 'hip']; o[k + 'kp'] = (*(kn - (hp + J[k + 'an']) / 2) / 8 + np.array(q[k + 'k']) * .25, .35 if k == 'n' else .05)
    return o
IDLE = dict(ua=24, fa=23, th=36, sh=34)
def build(p):
    p = {**IDLE, **p}; parts = []; rin = p.get('rin', False); SX = 11.5 if rin else 15.; V = lambda k: A(*p[k])
    P, N, H = V('P'), V('N'), V('H'); mid = V('mid'); Mp, Hd = fr2(p['py'], nrm(mid - P)[:2]), fr2(p['hy'], p['hup']); pu = Mp[1]
    up = nrm(N - P); Mc = fr2(p['cy'], up[:2]); up = Mc[1]
    C = lambda x, y, z: N + x * Mc[0] + y * Mc[1] + z * Mc[2]              # 胸廓座標，原點頸根
    B = lambda x, y, z: P + x * Mp[0] + y * pu + z * Mp[2]
    def add(fn, pts, pad, mat, grp, step=.8): q = np.array(pts, F); parts.append(Part(fn, q.min(0) - pad, q.max(0) + pad, mat, grp, step))
    const = lambda m, o=0.: (lambda q, n: (np.full(len(q), m), np.full(len(q), o, F)))
    # ── 背心軀幹
    def torso(q, g=0.):
        d = ell(q, C(.5, -14, 0), (9.8 + g, 14.5 + g, 14 + g), Mc)
        d = smin(d, cone(q, C(-1, -22, 0), mid - pu * 4, 10 + g, 8.8 + g), 6); d = smin(d, ell(q, P + pu * 7, (9.4 + g, 11 + g, 11.6 + g), Mp), 6); return d
    def tank(q):
        d = torso(q)
        for s in (-1, 1): d = smin(d, ell(q, C(6.2, -12, s * 6), (4.6, 5.6, 6.4), Mc), 2.2)
        d = d + crease(q, C(10.8, -6, 0), C(11, -19, 0), 1.3, .8)
        for s in (-1, 1):
            for y in (-24, -29.5, -35): d = smin(d, ell(q, C(8.6 - (y + 24) * -.02, y, s * 3), (2.6, 2.7, 3), Mc), 1.6)
            d = d + crease(q, B(9, 8, s * 9), B(10.5, 15, s * 2), .9, .55) + crease(q, B(8, 13, s * 10), C(9, -31, s * 7), .9, .5)
        return d
    def tankm(q, n):
        l = (q - N) @ Mc.T; neck = (l[:, 1] > -7.5 + .16 * l[:, 2] ** 2); return np.where(neck, SK, TK), np.where(np.abs(l[:, 1] + 7.6 - .16 * l[:, 2] ** 2) < .55, -.5, 0.)
    add(tank, [P, N, C(0, 0, 15), C(0, 0, -15)], 15, tankm, 1)
    # ── 頸
    nk0, nk1 = C(-1, -3, 0), H + Hd[0] * -2.5 + Hd[1] * -6
    def neck(q):
        d = cone(q, nk0, nk1, 5.9, 5.3)
        for s in (-1, 1): d = smin(d, cone(q, C(4.4, -4.2, s * 1.2), H + Hd[0] * -3 + Hd[1] * -4 + Hd[2] * s * 5.4, 1.2, 1.5), 1.4); d = smin(d, cone(q, C(-2, -2.5, s * 9), nk1, 2.2, 3), 4)
        return d
    add(neck, [nk0, nk1, C(-2, -2, 9), C(-2, -2, -9)], 7, const(SK, -.12), 2)
    # ── 皮帶、褲襠
    add(lambda q: smax(ell(q, P + pu * 7, (10.7, 18, 12.6), Mp), np.abs((q - P) @ pu - 6.6 - .06 * ((q - P) @ Mp[0])) - 1.9, .6), [P + pu * 6], 14, const(BL), 3)
    add(lambda q: np.maximum(box(q, B(10.7, 6.9, 0), (1.3, 2.3, 2.9), .6, Mp), -box(q, B(12, 6.9, 0), (1.2, 1.1, 1.5), .3, Mp)), [B(10.7, 7, 0)], 4, const(ME, .1), 4)
    hips = {}
    # ── 腿
    for s, k in ((1, 'n'), (-1, 'f')):
        hp = B(-.5, -1, s * 6); kn, an = ik3(hp, V(k + 'f'), p['th'], p['sh'], V(k + 'kp')); hips[k] = hp; fy = fr2(p[k + 'fy'], p[k + 'fup']); sh = nrm(an - kn); th = nrm(kn - hp); kf = nrm(nrm(kn - (hp + an) / 2)); sd = nrm(np.cross(th, kf)); sd = sd * (1 if sd[2] > 0 else -1)
        T = lambda t, a, b, hp=hp, kn=kn, kf=kf, sd=sd: hp + (kn - hp) * t + kf * a + sd * b
        S = lambda t, a, b, kn=kn, an=an, kf=kf, sd=sd: kn + (an - kn) * t + kf * a + sd * b
        wt, ws = Wrap(hp, kn, kf, 9.5), Wrap(kn, an, kf, 7.5); sg = 1 if wt.uv(hp + sd + th)[1] > 0 else -1; D = lambda h, a, sg=sg: (h, np.radians(a) * sg)
        ct = [(D(1, 20), D(12, 95), 1.1, .95), (D(4, -10), D(17, 62), 1.1, 1.), (D(9, -30), D(22, 25), 1., .75), (D(27, 175), D(34, 70), 1., 1.05), (D(22, 170), D(29, 95), 1., .8), (D(33, 150), D(37, 40), .9, .9), (D(12, 110), D(25, 80), 1.2, .55), (D(15, 150), D(20, 100), 1., .6), (D(24, 10), D(32, 50), .9, .5)]
        cs = [(D(1, 165), D(4, 60), .95, 1.), (D(5, 170), D(8, 75), .95, .85), (D(3, -20), D(8, 45), .9, .6), (D(9, 30), D(13, 130), 1., .9), (D(12, -40), D(15, 40), .9, .9), (D(15.4, 20), D(16.6, 140), .85, .7), (D(13, 150), D(16, 80), .8, .7), (D(17.6, -60), D(18, 60), .8, .5)]
        def leg(q, hp=hp, kn=kn, an=an, T=T, S=S, wt=wt, ws=ws, ct=ct, cs=cs, s=s):
            d = cone(q, hp, T(.45, 0, 0), 10.2, 9.8); d = smin(d, cone(q, T(.4, 0, 0), kn, 9.8, 7.4), 3); d = smin(d, cone(q, kn, S(.3, -1.6, 0), 7.3, 8.1), 3); d = smin(d, cone(q, S(.3, -1.6, 0), S(.6, -.3, 0), 8.1, 6.6), 3)
            d = smin(d, ell(q, S(.57, .2, 0), (7.4, 3.2, 7.4)), 2); d = smin(d, ell(q, B(-4, 1, s * 5.4), (8.6, 9, 7.2), Mp), 4); d = smin(d, ell(q, P + pu * 3.5, (9.9, 7, 11.4), Mp), 5)
            a, b = wt.uv(q), ws.uv(q); m = a[0] < 37
            for c in ct: d = d + wt.crease(a, *c) * m
            for c in cs: d = d + ws.crease(b, *c) * (b[0] > -1)
            return d
        def pant(q, n, T=T, s=s, hp=hp, th=th, sd=sd): a = np.abs((q - T(.5, 2, 0)) @ nrm(np.cross(th, sd))) < .32; side = (q - hp) @ sd > 5; return np.full(len(q), PT), np.where(a & side, -.4, 0.) - (.0 if s > 0 else .16)
        add(leg, [hp, kn, S(.6, 0, 0), P], 14, pant, 10 + s, .62)
        # 側袋
        Mk = np.stack([np.cross(th, sd), th, sd]).astype(F); pc = T(.56, .5, 8.9)
        if s > 0:
            add(lambda q, pc=pc, Mk=Mk: smin(box(q, pc, (5.2, 6.4, 2.), 1.3, Mk), box(q, pc - Mk[1] * 5.4 + Mk[2] * .7, (5.7, 1.9, 1.9), .9, Mk), .3) + crease(q, pc + Mk[0] * -4 + Mk[1] * 5 + Mk[2] * 2, pc + Mk[0] * 3 + Mk[1] * -1 + Mk[2] * 2, 1, .5), [pc], 9, const(PT, .04), 14)
            add(lambda q, c=pc - Mk[1] * 5 + Mk[2] * 2.9: ell(q, c, (.95, .95, .95)), [pc - Mk[1] * 5 + Mk[2] * 2.6], 2, const(ME), 15)
        # 靴
        an = an - fy[1] * .65; Fo = lambda x, y, z, an=an, fy=fy: an + x * fy[0] + y * fy[1] + z * fy[2]
        def boot(q, Fo=Fo, S=S, an=an, fy=fy):
            d = cone(q, S(.56, 0, 0), an + fy[1], 6.1, 4.9); d = smin(d, ell(q, Fo(-2.6, -2.6, 0), (4.8, 4.4, 4.5), fy), 2); d = smin(d, cone(q, Fo(1, -1.2, 0), Fo(9, -3.4, 0), 4.6, 3.6), 3.2); d = smin(d, ell(q, Fo(10.6, -3.3, 0), (5, 3.3, 4.5), fy), 1.6)
            d = smin(d, smax(cone(q, S(.54, 0, 0), S(.62, 0, 0), 7, 6.8), 0 * d - 9, .1), .5); d = d + crease(q, Fo(4.5, 2, -4), Fo(4.5, 1.4, 4.5), .8, .6) + crease(q, Fo(6.6, .4, -4), Fo(6, -.6, 4.5), .7, .5)
            return smax(d, -((q - an) @ fy[1] + 5.2), .5)
        def bootm(q, n, S=S, an=an, fy=fy):
            l = (q - an) @ fy.T; h = l[:, 1]; tongue = (np.abs(l[:, 2]) < 1.9) & (l[:, 0] > 1.5) & (l[:, 0] < 8.6) & (h > -2.2); lace = tongue & (((h * .62 + np.abs(l[:, 2]) * .35 - l[:, 0] * .35) % 1) < .42)
            toe = np.abs(l[:, 0] - 8.6 + .1 * l[:, 2] ** 2) < .3; return np.where(lace, LG, BT), np.where(lace, .25, 0) + np.where(tongue & ~lace, -.3, 0) + np.where(toe & (h < 0), -.4, 0)
        add(boot, [S(.5, 0, 0), an, Fo(14, -7, 0), Fo(-6, -7, 0)], 7.5, bootm, 20 + s)
        sole = lambda q, Fo=Fo, an=an, fy=fy: smax(smin(smin(ell(q, Fo(-2.4, -5.6, 0), (5.7, 7, 5.2), fy), cone(q, Fo(-1, -5.6, 0), Fo(8, -5.6, 0), 4.7, 4.7), 1), ell(q, Fo(10.4, -5.6, 0), (6, 7, 5.3), fy), 1), np.abs((q - an) @ fy[1] + 6.1) - 1.25, .3)
        add(sole, [Fo(0, -6, 0), Fo(14, -6, 0), Fo(-6, -6, 0)], 6.5, const(SO), 24 + s)
    # ── 手臂
    for s, k in ((1, 'n'), (-1, 'f')):
        sh = C(-1, -7.5, s * SX); w = V(k + 'h'); el, w = ik3(sh, w, p['ua'], p['fa'], V(k + 'ep')); e1 = nrm(w - el); u1 = nrm(el - sh); bi = nrm(nrm(w - sh) - u1 * (nrm(w - sh) @ u1)); si = nrm(np.cross(u1, bi))
        U = lambda t, a, b, sh=sh, el=el, bi=bi, si=si: sh + (el - sh) * t + bi * a + si * b
        fb = nrm(u1 * -1 - e1 * (-u1 @ e1)); fs = nrm(np.cross(e1, fb)); W = lambda t, a, b, el=el, w=w, fb=fb, fs=fs: el + (w - el) * t + fb * a + fs * b; sg = 1 if si[2] > 0 else -1; s2 = 1 if fs[2] > 0 else -1
        wu = Wrap(sh, el, bi, 7.2); g2 = 1 if wu.uv(sh + u1 + si * sg)[1] > 0 else -1; D = lambda h, a, g2=g2: (h, np.radians(a) * g2)
        cr = [(D(9, -20), D(16, 85), 1., .9), (D(14, -10), D(21, 95), 1., 1.05), (D(19, 5), D(24, 100), .95, 1.), (D(3, 60), D(12, 130), 1.1, .7), (D(8, 150), D(18, 110), 1.1, .7), (D(5, 10), D(10, 60), .9, .6)]
        def sleeve(q, U=U, W=W, el=el, sh=sh, cr=cr, wu=wu):
            d = ell(q, U(.12, .3, 0), (8.4, 9.2, 8.4)); d = smin(d, cone(q, U(.2, 0, 0), U(.55, .9, 0), 7.2, 6.7), 3); d = smin(d, cone(q, U(.5, .9, 0), el, 6.7, 5.9), 2.5); d = smin(d, cone(q, el, W(.1, 0, 0), 5.9, 5.9), 2)
            d = smin(d, cone(q, W(.1, 0, 0), W(.17, 0, 0), 6.3, 6.2), .5)
            a = wu.uv(q)
            for c in cr: d = d + wu.crease(a, *c)
            return d
        add(sleeve, [sh, el, W(.3, 0, 0)], 11, const(JK, -.0 if s > 0 else -.1), 30 + s, .66)
        def fore(q, W=W, el=el, w=w, s2=s2):
            d = cone(q, W(.1, 0, 0), W(.95, 0, 0), 4.6, 3.5); d = smin(d, ell(q, W(.36, 1.2, 1.6 * s2), (4.6, 4.6, 4.6)), 3.5); d = smin(d, cone(q, W(.2, -1, 1.2 * s2), W(.75, -.4, .4), 4., 3), 2.4)
            return d + crease(q, W(.22, 1, 4.6 * s2), W(.78, 1.2, 3 * s2), .7, .5) + crease(q, W(.3, -2.6, 4 * s2), W(.7, -1.6, 3 * s2), .6, .4)
        add(fore, [el, w], 7, const(SK, 0 if s > 0 else -.1), 32 + s)
        add(lambda q, W=W: cone(q, W(.8, 0, 0), W(.98, 0, 0), 4.7, 4.9) + .28 * (np.abs(((q - W(0, 0, 0)) @ nrm(W(1, 0, 0) - W(0, 0, 0)) * .55) % 1 - .5) < .14), [W(.8, 0, 0), w], 6, const(ST, 0 if s > 0 else -.12), 34 + s)
        # 拳套：手背、指節捲曲、拇指
        gr = r2(e1[:2], p.get(k + 'ga', 0)); g1 = nrm((gr[0], gr[1], e1[2])); gu = nrm(fb - g1 * (fb @ g1)); gs = nrm(np.cross(g1, gu)) * s2; Mg = np.stack([g1, gu, gs]).astype(F); X = lambda x, y, z, w=w, Mg=Mg: w + x * Mg[0] + y * Mg[1] + z * Mg[2]; ps = p.get(k + 'gs', 1)
        def glove(q, X=X, Mg=Mg, w=w):
            d = ell(q, X(4.8, .2, 0), (6., 5.5, 5.4), Mg); d = smin(d, box(q, X(8.2, 1., 0), (3.6, 4.7, 5.3), 2.6, Mg), 1.6); d = smin(d, cone(q, X(-.6, 0, 0), X(2.6, 0, 0), 4.4, 4.9), 1.6)
            l = (q - w) @ Mg.T; f = np.abs((l[:, 2] / 2.65 + 100) % 1 - .5); return d + .5 * np.exp(-((f - .0) / .13) ** 2) * (l[:, 0] > 7.4) + .55 * np.exp(-((l[:, 0] - 7.2 + .1 * l[:, 1]) / .55) ** 2)
        def glm(q, n, w=w, Mg=Mg, s=s): l = (q - w) @ Mg.T; return np.full(len(q), GL), np.where(np.abs(l[:, 0] - 2.6) < .3, -.4, 0.) - (0 if s > 0 else .06)
        add(glove, [X(-1, 0, 0), X(14, 0, 0)], 8.5, glm, 36 + s, .72)
        add(lambda q, X=X: smin(cone(q, X(2., -2.2, 3.6), X(6.2, -3.8, 5.), 2.1, 2.3), cone(q, X(6.2, -3.8, 5.), X(9.6, -3.6, 3.4), 2.3, 1.9), .8), [X(7, -4, 6)], 8, const(GL, .05), 38 + s)
    # ── 皮外套：由軀幹外擴，前襟敞開
    def jshape(q, g):
        d = ell(q, C(-.6, -13.6, 0), (11.2 + g, 15 + g, 16.4 + g), Mc); d = smin(d, cone(q, C(-1.6, -20, 0), mid - pu * 7 - Mp[0], 12 + g, 11.4 + g), 6)
        for s in (-1, 1): d = smin(d, cone(q, C(-2, -4.2, s * 5), C(-1, -6.6, s * 14), 5 + g, 6.4 + g), 4)
        return d
    hem = (mid[1] - N[1]) - 12.5
    wj = Wrap(C(-1, 0, 0), C(-1, -30, 0), Mc[0], 14); g3 = 1 if wj.uv(C(-1, -5, 9))[1] > 0 else -1; D = lambda h, a: (h, np.radians(a) * g3)
    jc = [(D(9, 70), D(24, 48), 1.3, .9), (D(14, 105), D(29, 66), 1.3, 1.), (D(20, 130), D(33, 92), 1.2, .9), (D(12, 160), D(27, 135), 1.2, .8), (D(28, 60), D(33, 100), 1., .8), (D(9, -70), D(24, -48), 1.3, .8), (D(24, 40), D(31, 58), .9, .6)]
    def jacket(q):
        l = (q - N) @ Mc.T; d = jshape(q, .4)
        a = wj.uv(q)
        for c in jc: d = d + wj.crease(a, *c)
        d = np.maximum(d, -(jshape(q, -1.3)))                               # 有厚度的殼
        yy = l[:, 1]; open_ = np.maximum(np.abs(l[:, 2]) - (5.6 + np.clip(-yy - 6, 0, 40) * .135), -l[:, 0] + 1.5)
        d = smax(d, -open_, .8); d = smax(d, -(yy - hem - .05 * l[:, 0]), .8); return smax(d, yy - 1.2 + .2 * np.maximum(l[:, 0], 0), .8)
    def jm(q, n):
        l = (q - N) @ Mc.T; e = np.abs(l[:, 2]) - (5.6 + np.clip(-l[:, 1] - 6, 0, 40) * .135); band = l[:, 1] < hem + 4.2 + .05 * l[:, 0]; zip_ = (e < 1.5) & (e > .35) & (l[:, 0] > 2) & ~band
        rib = band & (((np.arctan2(l[:, 2], l[:, 0]) * 9) % 1) < .3); seam = (np.abs(l[:, 1] - hem - 4.6 - .05 * l[:, 0]) < .4) | (np.abs(l[:, 1] + 10.5 + .02 * l[:, 2]) < .28) & (l[:, 0] < 4)
        return np.where(zip_ & ((l[:, 1] * 1.1 % 1) < .55), ME, JK), np.where(seam | rib, -.35, 0) + np.where(zip_, -.2, 0)
    add(jacket, [C(0, 2, 0), C(0, hem, 0), C(0, -12, 17), C(0, -12, -17), C(12, -12, 0), C(-13, -12, 0)], 5, jm, 5, .62)
    # 立領與翻領
    for s in (-1, 1):
        a, b, c, dd = C(-7.6, -.5, s * 1), C(-4.5, .6, s * 8), C(4.6, -4, s * 8.4), C(10.6, -15, s * 7.6)
        def collar(q, a=a, b=b, c=c, dd=dd, s=s):
            u = nrm(Mc[1] * 1 + Mc[2] * s * .35 - Mc[0] * .1); r = 1e9
            for x, y, h0, h1 in ((a, b, 4.8, 4.8), (b, c, 4.8, 4.2), (c, dd, 4.2, .6)):
                e, t = segd(q, x, y); h = h0 + (h1 - h0) * t; q2 = q - (np.clip((q - (x + (y - x) * t[:, None])) @ u, 0, h))[:, None] * u; e2 = segd(q2, x, y)[0] - 1.15; r = smin(r, e2, .8) if not np.isscalar(r) else e2
            return r
        add(collar, [a, b, c, dd], 8, const(JK, .06), 40 + s, .7)
    # ── 頭
    L = lambda x, y, z: H + x * Hd[0] + y * Hd[1] + z * Hd[2]
    def head(q0):
        q = (q0 - H) @ Hd.T; m = q * A(1, 1, 0) + np.abs(q[:, 2:3]) * A(0, 0, 1)     # 左右對稱
        d = ell(m, (-1.2, 3.4, 0), (9, 8.6, 7.3)); d = smin(d, box(m, (2.4, -2.6, 0), (5.6, 6.6, 5.4), 3), 3); d = smin(d, cone(m, (-2.2, -5.4, 4.9), (6, -9.9, 1.6), 1.9, 2.), 2.4); d = smin(d, ell(m, (6.6, -9.8, 0), (2.4, 2.1, 2.5)), 1.4)
        d = smin(d, ell(m, (5.5, -2.3, 4), (2.6, 1.7, 2.3)), 1.6); d = smin(d, cone(m, (7.7, 1.6, 0), (6.5, 1.7, 4.4), 1.5, 1.4), 1.3); d = smax(d, -ell(m, (8.8, -.5, 3.1), (1.8, 1.25, 1.9)), 1.2)
        d = smin(d, cone(m, (8, .9, 0), (10.4, -3.1, 0), .85, 1.15), 1.); d = smin(d, ell(m, (8.9, -3.4, 1.1), (1., .8, .8)), .7); d = smin(d, ell(m, (7.8, -6.5, 0), (1.4, 1.5, 2.6)), 1.); d = d + crease(m, (9.1, -6.5, -.1), (7.8, -6.7, 2.6), .42, .55)
        d = smin(d, smax(ell(m, (-1.4, -1.2, 7), (2.3, 3.2, 1.3)), -ell(m, (-.9, -1., 8.4), (1.2, 1.9, .9)), .5), .5); d = smin(d, ell(m, (7.3, -.5, 3.1), (1.4, 1.3, 1.6)), .3)
        return d
    def headm(q0, n):
        q = (q0 - H) @ Hd.T; z = np.abs(q[:, 2]); x, y = q[:, 0], q[:, 1]; fr = x > 4; o = np.zeros(len(q), F); m = np.full(len(q), SK)
        ey = fr & (((z - 3.1) / 1.95) ** 2 + ((y + .45 - .12 * (z - 3)) / (.92 if p['yell'] < 2 else .4)) ** 2 < 1); m = np.where(ey, EY, m); o = np.where(ey, 3., o)
        ir = ey & (np.abs(q[:, 2] - np.where(q[:, 2] > 0, 2.55, -3.2)) < .85); o = np.where(ir, 1.4, o); o = np.where(ir & (np.abs(q[:, 2] - np.where(q[:, 2] > 0, 2.45, -3.2)) < .42), -3, o)
        lid = fr & (np.abs(y - .45 - .16 * (z - 3)) < .33) & (np.abs(z - 3.2) < 2.3); m = np.where(lid, EY, m); o = np.where(lid, -3, o)
        br = fr & (np.abs(y - 1.75 - .34 * (z - 1.4) + .13 * np.maximum(z - 4, 0) ** 2) < .62 - .06 * z) & (z > .9) & (z < 5.9); m = np.where(br, HA, m); o = np.where(br, -.9, o)
        ye = p['yell']
        mo = fr & (np.abs(y + 6.55 - .05 * z) < .28) & (z < 2.4); o = np.where(mo & (ye == 0), -1.6, o)
        if ye: w_ = ((z / 2.7) ** 2 + ((y + 7.) / 1.75) ** 2 < 1) & fr; m = np.where(w_, EY, m); o = np.where(w_, np.where(y > -6.15, 3., -3), o); o = np.where(fr & (y < -8.1) & (y > -8.6) & (z < 1.5), o - .3, o)
        st = (y > -7.6) & (y < 5) & (x < 2.6 - np.maximum(0, -y) * .5) & (x > -9) & (z > 3) & ~((((x + 1.4) / 2.6) ** 2 + ((y + 1.2) / 3.5) ** 2 < 1)) & (y > -4.5 + .35 * np.abs(x)); m = np.where(st, HA, m); o = np.where(st, -.55, o)
        return m, o
    add(head, [H], 13.5, headm, 50, .72)
    # 頭髮：刻意安排方向的髮束
    rng = np.random.RandomState(9); tufts = []
    for t, l, n_, o_ in ((8, 4.4, 1, 0), (32, 5., 6, 25), (56, 5.2, 9, 0), (78, 4.6, 11, 14)):
        for f_ in np.arange(n_) * 360 / n_ + o_:
            a, b = np.radians(t + rng.uniform(-6, 6)), np.radians((f_ + rng.uniform(-8, 8) + 180) % 360 - 180); dr = A(np.sin(a) * np.cos(b), np.cos(a), np.sin(a) * np.sin(b))
            if dr[1] < .1 or (dr[0] > .5 and dr[1] < .3): continue
            r0 = A(-1.4, 3.8, 0) + dr * A(7.4, 7., 6.); g = nrm(dr * A(.75, .55, .9) + (A(.55, .5, 0) if dr[0] > .3 else A(-.75, .2, 0))); ln = l * rng.uniform(.85, 1.25); tufts.append((r0, r0 + g * ln * .6, r0 + g * ln * 1.12 + A(-.5, .9, 0)))
    def hair(q0):
        q = (q0 - H) @ Hd.T; z = np.abs(q[:, 2]); d = smax(ell(q, (-1.5, 3.9, 0), (9.2, 8.5, 7.5)), -(q[:, 1] - 3.6 - .30 * q[:, 0] - .5 * np.maximum(q[:, 0] - 4, 0) + .16 * z), .5)
        for a, b, c in tufts: d = smin(d, smin(cone(q, a, b, 3.3, 2.1), cone(q, b, c, 2.1, .12), .2), .22)
        return d
    add(hair, [H + A(0, 6, 0)], 18, const(HA, .05), 51, .7)
    return parts
SPEC = {JK: (.72, 26, .62), BT: (.72, 26, .62), GL: (.9, 22, .3)}
def lut(alt): r = {**RAMP, **(ALT if alt else {})}; return np.stack([hexs(r[m]) for m in range(13)]).astype(F)
