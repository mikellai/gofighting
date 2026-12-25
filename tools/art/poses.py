"""所有動作的關鍵姿勢。每個動作為 (phase, pose) 清單；phase：s 起手、a 有效、r 收招、- 一般。
數值座標：手相對頸部，腳為絕對座標 (x, y, 腳掌角度)。"""
from rig import mix, spin, DEFAULT, Rex, Rin, V
import numpy as np


def P(base, **k):
    d = dict(base); d.update(k); return d


class Kit:
    def __init__(self, F):
        self.f = F(); self.rex = F is Rex; self.ext = 17 if self.rex else 12

    def hit(self, pose, hand, x, y):
        """讓拳頭前端落在絕對座標 (x, y 離地高)。"""
        J = self.f.solve(pose); N, S = J['N'], J['ns' if hand == 'n' else 'fs']
        d = V(x, y) - S; d /= np.hypot(*d); w = V(x, y) - d * self.ext
        L = self.f.L['ua'] + self.f.L['fa']
        sc = float(np.clip(np.hypot(*(w - S)) / L * 1.012, .78 if hand == 'n' else .64, 1))        # 前縮，讓手臂打直
        return P(pose, **{hand + 'h': tuple(w - N), ('nl' if hand == 'n' else 'al'): sc})

    def at(self, pose, hand, x, y):
        """讓手腕落在絕對座標，用於撐地。"""
        y += 9 if self.rex else 0                                                  # 拳套比手掌厚
        return P(pose, **{hand + 'h': tuple(V(x, y) - self.f.solve(pose)['N'])})


def Sm(pose, k):
    """加上從前一格掃過來的拖影（見 rig.DEFAULT 的 sm）。"""
    return P(pose, sm=k)


def kick(x, y, a):
    """鞋底前端落在 (x, y)。"""
    return (x - 11.5, y - 2, a)


def seq(ph, *poses): return [(ph, p) for p in poses]


def build(F):
    K = Kit(F); rex = K.rex; A = {}
    I = dict(hip=(0, 73.5), lean=8, curve=4, tw=.75, htw=.7, nh=(8, -13), fh=(22, -10), nf=(-21, 0, -12), ff=(16, 0, 0), head=4) if rex else \
        dict(hip=(-2, 75), lean=5, curve=3, tw=.6, htw=.7, nh=(8, -17), fh=(21, -9), nf=(-19, 0, -14), ff=(14, 0, -3), head=2)

    # 待機八格：膝、髖、肩、拳各自錯開
    dy = [0, -1, -2, -3, -2, -1, 0, 0]; sh = [0, 0, -.5, -1, -1, 0, 1, .6]; fx = [0, .3, 1.2, 1.4, .4, -.4, -.6, -.2]
    A['idle'] = [('-', P(I, hip=(I['hip'][0] + [0, .3, .6, .8, .5, .2, 0, 0][i], I['hip'][1] + dy[i]), lean=I['lean'] + [0, .5, 1, 1.4, .6, -.6, -1, -.4][i],
                 nh=(I['nh'][0] + fx[i] * .5, I['nh'][1] + sh[i]), fh=(I['fh'][0] + fx[i], I['fh'][1] + sh[i] * .7), curve=I['curve'] + [0, 0, -.6, -1, -.5, .6, 1.2, .5][i],
                 head=I['head'] + [0, 0, 1, 1, 0, -1, -1, 0][i])) for i in range(8)]

    # 行走八格：著地腳的位移等於角色每格實際移動量，避免滑步
    def walk(v, ticks, back):
        A_ = v * ticks * 2; out = []                                   # 半週期 4 格，腳由 +A_ 線性移到 -A_
        for i in range(8):
            def foot(ph, cx):
                ph %= 1.0
                if ph < .5: return (cx + A_ * (1 - 4 * ph), 0, 10 if ph < .06 and not back else -16 if ph > .37 else 0)
                k = (ph - .5) * 2; return (cx - A_ * np.cos(np.pi * k), 9.5 * np.sin(np.pi * k) + 1, -34 + 48 * k)
            t = i / 8; sw = np.cos(2 * np.pi * t); bob = -1.8 * np.cos(4 * np.pi * t)
            out.append(('-', P(I, hip=(I['hip'][0] + (-3 if back else 2), I['hip'][1] - 2.4 + bob), lean=I['lean'] + (-7 if back else 4) - .8 * np.cos(4 * np.pi * t), curve=I['curve'] + .8 * bob,
                               tw=I['tw'] + .22 * sw, htw=I['htw'] - .35 * sw, nf=foot(t + .5, -6), ff=foot(t, 4),
                               nh=(I['nh'][0] + 3.2 * sw, I['nh'][1] - .6 * bob), fh=(I['fh'][0] - 3.0 * sw, I['fh'][1] - .9 * bob + (2 if back else 0)), head=I['head'] + (-3 if back else 2) + .8 * bob)))
        return out
    A['walkF'] = walk(1.55 if rex else 1.85, 5, False)
    A['walkB'] = list(reversed(walk(1.15 if rex else 1.35, 6, True)))

    C = P(I, hip=(-5, 33), lean=27 if rex else 25, curve=8, nh=(11, -10), fh=(22, -4), nf=(-19, 0, -30), ff=(14, 0, 0), head=-16, nk=(1, .4), fk=(1, .6))
    A['crouchIn'] = seq('-', mix(I, C, .5))
    A['crouch'] = [('-', P(C, hip=(-5, 33 + d), nh=(11, -10 + d * .5))) for d in (0, -.7, -1.2, -.6)]
    G = P(I, lean=-5, hip=(-6, 68), tw=.35, nh=(15, -2), fh=(17, -9), front='farm', head=10, nf=(-24, 0, 0), ne=(0, -1), fe=(.4, -1))
    A['guard'] = seq('-', mix(I, G, .7), G)
    # 擋下攻擊：手臂被壓向臉、身體後挫，再頂回原位
    g0 = P(G, lean=-15, curve=-3, hip=(-12, 65), nh=(9, 0), fh=(12, -5), head=-2, nf=(-32, 0, 0), ff=(12, 0, 12)); g1 = P(G, lean=-10, hip=(-10, 65), nh=(12, -1), fh=(14, -8), head=4, nf=(-30, 0, -8))
    A['guardHit'] = seq('-', g0, g1, mix(g1, G, .6), G)
    CG = P(C, lean=14, hip=(-8, 33), nh=(15, 0), fh=(17, -8), front='farm', head=0)
    A['crouchGuard'] = seq('-', mix(C, CG, .7), CG)
    c0 = P(CG, lean=0, curve=2, hip=(-14, 32), nh=(9, 2), fh=(12, -4), head=8, ff=(14, 0, 10)); c1 = P(CG, lean=6, hip=(-12, 32), nh=(12, 1), fh=(14, -6), head=4)
    A['crouchGuardHit'] = seq('-', c0, c1, mix(c1, CG, .6), CG)

    J1 = P(I, hip=(0, 50), lean=20, nh=(-4, -24), fh=(8, -26), nf=(-14, 0, -30), ff=(12, 0, 0), head=-8)
    A['prejump'] = seq('-', J1)
    U = P(I, hip=(0, 82), lean=8, nh=(4, -20), fh=(20, -14), nf=(-12, 20, -45), ff=(6, 26, -30), head=0)
    T = P(I, hip=(0, 86), lean=16, nh=(8, -14), fh=(22, -12), nf=(-10, 42, -40), ff=(12, 46, -20), head=-4)
    D = P(I, hip=(0, 80), lean=10, nh=(-2, -8), fh=(24, -4), nf=(-12, 14, -30), ff=(10, 22, -15), head=6)
    # 跳躍：腿蹬直離地 → 收腿 → 頂點 → 伸腿準備落地
    U0 = P(I, hip=(2, 84), lean=4, curve=-3, nh=(-2, -26), fh=(20, 4), nf=(-14, 12, -62), ff=(-2, 20, -52), head=8)
    U1 = P(I, hip=(1, 85), lean=12, nh=(4, -20), fh=(23, -4), nf=(-14, 28, -50), ff=(12, 38, -26), head=2)
    T1 = P(T, lean=21, curve=7, hip=(0, 85), nh=(11, -19), fh=(23, -15), nf=(-9, 47, -46), ff=(13, 51, -18))
    D1 = P(I, hip=(0, 82), lean=4, nh=(-5, -19), ne=(-1, -.4), fh=(26, 1), nf=(-14, 18, -26), ff=(13, 20, -4), head=6)
    A['jump'] = seq('-', U0, U1, mix(U1, T1, .7), T1, mix(T1, D1, .5), D1)
    A['land'] = seq('-', P(J1, hip=(-2, 47), lean=28, curve=9, nh=(-6, -20), ne=(-1, 0), fh=(22, -20), head=-12), P(J1, hip=(-1, 55), lean=20, nh=(3, -22), fh=(20, -18)))
    # 衝刺：蹬地 → 貼地跨步 → 前腳煞住。後撤：雙腳彈離地面 → 後腳先落
    h0 = P(I, hip=(2, 58), lean=30, curve=6, nf=(-32, 0, -44), ff=(17, 7, 4), nh=(-4, -20), ne=(-1, 0), fh=(24, -14), head=-12)
    h1 = P(I, hip=(5, 61), lean=36, curve=6, nf=(-40, 7, -64), ff=(30, 8, 12), nh=(-9, -18), ne=(-1, 0), fh=(25, -10), head=-16)
    h2 = P(I, hip=(5, 60), lean=28, nf=(-26, 9, -48), ff=(29, 0, 10), nh=(2, -18), head=-10); h3 = P(I, hip=(2, 62), lean=12, nf=(-14, 3, -20), ff=(24, 0, 0), nh=(8, -14), head=0)
    A['dash'] = seq('-', h0, h1, P(h1, nf=(-38, 10, -66), ff=(33, 4, 14)), h2, h3, mix(h3, I, .55))
    k0 = P(I, hip=(-4, 58), lean=16, nf=(-24, 0, -10), ff=(17, 0, -24), nh=(10, -10)); k1 = P(I, hip=(-9, 69), lean=-10, curve=-2, nf=(-26, 10, -30), ff=(14, 11, 18), nh=(14, -11), fh=(26, -6), head=8)
    k2 = P(k1, hip=(-10, 67), lean=-14, nf=(-31, 5, -20), ff=(10, 9, 14)); k3 = P(I, hip=(-10, 58), lean=4, nf=(-33, 0, 0), ff=(8, 3, 10), nh=(10, -13))
    A['backdash'] = seq('-', k0, k1, k2, k3, P(I, hip=(-6, 62), lean=10, nf=(-27, 0, -6), ff=(12, 0, 0)), mix(P(I, hip=(-4, 66)), I, .6))

    M = mix

    def atk(name, s, a, r):
        A[name] = seq('s', *s) + seq('a', *a) + seq('r', *r)
    # ── 站姿 ──
    # 輕拳：前手刺拳，轉肩送出、後腳跟離地
    q_ = 0 if rex else 6
    lp0 = P(I, lean=1, tw=.45, fh=(12, -14), fe=(-.4, -1), hip=(-7, 70), nf=(-25, 0, -8), ff=(11, 0, 0), nh=(7, -12))
    LQ = P(I, tw=1.2, htw=.9, nf=(-37 + q_, 0, -30), ff=(12, 0, 0), nh=(6, -9), head=0)
    lpA = K.hit(P(LQ, lean=9, hip=(-15 + q_, 69), fgs=1.1), 'f', 51, 112 if rex else 109); lpB = K.hit(P(LQ, lean=8, hip=(-15 + q_, 69.5)), 'f', 51, 111 if rex else 108)
    atk('5LP', [lp0, P(M(lp0, lpB, .45), fh=(20, -8))], [Sm(lpA, 'fw-'), lpB], [P(M(lpB, I, .25), fh=(27, -10)), P(M(lpB, I, .55), fh=(20, -15)), M(lpB, I, .8), I])
    # 重拳：重心後坐蓄力 → 蹬地 → 弓步打直，肩膀送到底，再彈回架勢
    hp0 = P(I, lean=-9, tw=1.4, hip=(-14, 64), ne=(-1, -.5), nh=(-20, -15), fh=(25, -4), head=6, nf=(-25, 0, 0), ff=(15, 0, 0))
    hp1 = P(hp0, lean=-11, hip=(-16, 62), nh=(-23, -18), fh=(27, -2), face='y' if rex else 'n')
    hp2 = P(I, lean=9, tw=.3, hip=(-8, 62), ne=(-1, -.3), nh=(-9, -9), fh=(17, -12), nf=(-34, 0, -34), ff=(17, 0, 0), head=-4)
    lx = 0 if rex else 7
    LG = P(I, hip=(-12 + lx, 60), tw=-.6, htw=-.5, nf=(-51, 0, -42), ff=(17, 0, 0), fh=(-4, -21), fe=(-1, -.4), head=-10, face='y', nhd='' if rex else 'o')
    hpA = K.hit(P(LG, lean=17, ngs=1.16), 'n', 67, 98); hpB = K.hit(P(LG, lean=19, hip=(-11 + lx, 59), head=-12), 'n', 67, 95)
    hpC = P(M(hpB, I, .12), nh=(hpB['nh'][0] - 3, hpB['nh'][1] - 5), face='n', nhd='')
    hpD = P(M(hpB, I, .5), nh=(20, -22), ne=(0, -1), hip=(-6, 64), face='n', nhd='')
    atk('5HP', [M(I, hp0, .6), hp0, hp1, hp2], [Sm(hpA, 'nw-'), hpB, hpB], [hpC, hpD, M(hpD, I, .5), P(I, hip=(I['hip'][0] + 1, I['hip'][1] - 1.5)), I])
    # 膝先抬起再彈踢
    ch = P(I, hip=(-5, 74), lean=0, nf=(8, 36, -30), ff=(-3, 0, 0), front='nleg', tw=.3, htw=-.4, nk=(1, 1), nh=(2, -16))
    # 輕腳：小腿由膝彈出，幾乎伸直，踢完立即收膝
    cq = P(ch, hip=(-9, 73), lean=2, nf=(0, 40, -34), ff=(-13, 0, 0), nh=(5, -14))
    lkA = P(I, ll=.9, hip=(-16, 73), lean=-12, curve=0, tw=.1, htw=-.7, nf=kick(57, 50 if rex else 58, 52), ff=(-23, 0, 0), front='nleg', nh=(4, -20), ne=(-.2, -1), fh=(17, -10), head=9, nk=(0, 1))
    lkB = P(lkA, lean=-11, nf=kick(57, 48 if rex else 56, 46))
    atk('5LK', [M(I, cq, .6), cq], [Sm(lkA, 'nf'), lkB], [P(M(lkB, cq, .65), nf=(12, 38, -8)), P(M(cq, I, .35), nf=(-2, 20, -26)), M(cq, I, .75), I])
    # 重腳：蓄力 → 提膝 → 沿弧線踢出 → 踢腿落到身前，再收步
    if rex:
        hk0 = P(I, hip=(-6, 65), lean=16, tw=1.35, nh=(-8, -20), ne=(-1, -.6), fh=(22, -6), nf=(-29, 0, -34), ff=(10, 0, 0))
        hk1 = P(ch, nf=(6, 46, -34), hip=(-6, 73), lean=-6, nh=(6, -20), tw=.6)
        hkA = P(I, hip=(-5, 74), lean=-30, curve=-2, tw=-.2, htw=-.9, nf=kick(77, 98, 66), ff=(-11, 0, 0), front='nleg', nh=(-24, -14), ne=(-.3, -1), fh=(13, -18), head=20, face='y', nk=(0, 1))
        hkB = P(hkA, nf=kick(77, 93, 58), lean=-27, nh=(-26, -8))
    else:
        hk0 = P(I, hip=(-5, 64), lean=18, tw=1.35, nh=(-10, -20), ne=(-1, -.5), nf=(-27, 0, -36), ff=(8, 0, 0))
        hk1 = P(ch, nf=(2, 52, -20), hip=(-5, 75), lean=-14, nh=(4, -22), tw=.6)
        hkA = P(I, hip=(0, 76), lean=-50, curve=-3, tw=-.2, htw=-.9, nf=kick(77, 112, 78), ff=(-6, 0, -16), front='nleg', nh=(-22, -12), ne=(0, -1), fh=(8, -24), head=30, face='y', nk=(0, 1))
        hkB = P(hkA, nf=kick(77, 107, 70), lean=-46, nh=(-22, -3))
    hk2 = P(I, hip=(-3, 70), lean=-6, nf=(38, 34, 30), ff=(-9, 0, 0), front='nleg', nh=(-8, -20), fh=(18, -14), nk=(0, 1), tw=.2, htw=-.6)
    hk3 = P(I, hip=(3, 66), lean=14, nf=(18, 0, 0), ff=(-9, 0, -14), front='nleg', nh=(12, -16), tw=.1, htw=-.5)
    hk4 = P(I, hip=(0, 70), lean=11, nf=(-3, 7, -14), ff=(6, 0, 0))
    atk('5HK', [M(I, hk0, .7), hk0, P(hk0, hip=(hk0['hip'][0] - 1, 63)), M(hk0, hk1, .7), hk1], [Sm(hkA, 'nf'), hkB, P(hkB, lean=hkB['lean'] + 1)],
        [P(M(hkB, hk2, .45), face='n'), hk2, hk3, hk4, M(hk4, I, .6), I])
    # ── 蹲姿 ──
    CQ = P(C, tw=1.15, nf=(-32 + q_, 0, -38), ff=(8, 0, 0), nh=(9, -8)); a = K.hit(P(CQ, hip=(-18 + q_, 35), lean=22, fgs=1.1), 'f', 51, 66); a1 = K.hit(P(CQ, hip=(-18 + q_, 35.5), lean=21), 'f', 51, 65)
    a0 = P(C, fh=(12, -9), fe=(-.4, -1), lean=17, hip=(-8, 32), tw=.45)
    atk('2LP', [a0, P(M(a0, a1, .45), fh=(20, -6))], [Sm(a, 'fw-'), a1], [P(M(a1, C, .3), fh=(26, -8)), M(a1, C, .6), M(a1, C, .85), C])
    b0 = P(C, nh=(-19, -16), ne=(-1, -.6), tw=1.4, lean=9, hip=(-13, 33), fh=(24, -4)); b1 = P(b0, nh=(-22, -18), lean=6, hip=(-15, 32))
    b = K.hit(P(C, hip=(-14 + lx, 36), lean=30, tw=-.6, ff=(12, 0, 0), nf=(-40, 0, -46), fh=(-2, -16), fe=(-1, -.3), face='y', head=-26, ngs=1.14, nhd='' if rex else 'o'), 'n', 67, 66)
    bb = P(b, lean=32, ngs=1.0)
    atk('2HP', [M(C, b0, .6), b0, b1, P(M(b1, b, .35), face='n', nhd='')], [Sm(b, 'nw-'), K.hit(bb, 'n', 67, 64)], [P(M(bb, C, .15), face='n', nhd='', nh=(bb['nh'][0] - 3, bb['nh'][1] - 5)), P(M(bb, C, .5), nh=(18, -18), ne=(0, -1), nhd='', face='n'), M(bb, C, .8), C])
    # 蹲輕腳：上身前壓，腳跟貼地短促踢出
    k0 = P(C, hip=(-12, 31), lean=20, nf=(-2, 6, -26), front='nleg', nk=(.4, 1), nh=(6, -10)); kk = P(C, hip=(-24, 28), ff=(-14, 0, -6), lean=33, curve=9, nf=(57 - 15, 0, 6), front='nleg', nk=(0, 1), head=-18, nh=(9, -12), fh=(22, -8))
    atk('2LK', [M(C, k0, .6), k0], [Sm(kk, 'nf'), P(kk, lean=31)], [P(M(kk, k0, .5), nf=(24, 0, 4)), P(M(kk, C, .5), nf=(4, 3, -10)), M(kk, C, .82), C])
    # 掃腿：身體往後倒，單手撐地，踢腿貼地劃出
    pal = '' if rex else 'o'
    h0 = P(C, hip=(-7, 34), lean=38, tw=1.35, nf=(-29, 0, -28), nh=(-10, -18), ne=(-1, -.3), front='nleg'); h1 = K.at(P(C, nf=(8, 7, -20), hip=(-13, 27), lean=-4, front='nleg', nk=(.3, 1), nhd=pal), 'n', -42, 9)
    hh = K.at(P(C, hip=(-8, 24), lean=-24, nf=(77 - 14.5, 0, 4), ff=(-2, 0, -10), front='nleg', fh=(16, -8), nk=(0, 1), head=14, face='y', ne=(-1, .4), nhd=pal), 'n', -50, 8)
    h2 = K.at(P(C, hip=(-9, 26), lean=-10, nf=(38, 0, 6), front='nleg', nk=(.2, 1), nhd=pal, fh=(18, -6)), 'n', -44, 9)
    atk('2HK', [M(C, h0, .6), h0, h1], [Sm(hh, 'nf'), hh, P(hh, nf=(60, 1, 10))], [P(M(hh, h2, .6), face='n'), h2, P(M(h2, C, .45), nh=(4, -28), nhd=''), P(M(h2, C, .8), nhd=''), C])
    # ── 空中 ──
    a0 = P(T, fh=(13, -3), fe=(-.2, -1), lean=8, tw=.4); a = K.hit(P(T, hip=(-13 + q_, 86), lean=26, curve=6, tw=1.15, nf=(-20, 48, -58), ff=(9, 50, -26), nh=(4, -14), fgs=1.1), 'f', 51, 80); a1 = P(a, fgs=1.0, lean=27)
    atk('jLP', [P(T, fh=(17, -8)), a0], [Sm(a, 'fw-'), a1], [P(M(a1, D, .3), fh=(28, -18)), M(a1, D, .7), D])
    # 空中重拳：拳從頭後繞過頭頂劈下
    b0 = P(T, nh=(-17, 13), ne=(-1, .6), tw=1.35, lean=-12, curve=-3, fh=(26, 2), nf=(-16, 38, -60), ff=(6, 44, -30)); b = K.hit(P(T, hip=(-6 if rex else 1, 88), lean=36, curve=7, tw=-.55, fh=(-4, -18), fe=(-1, 0), face='y', head=-14, nf=(-24, 50, -70), ff=(6, 50, -40), ngs=1.14), 'n', 67, 72)
    atk('jHP', [M(T, b0, .6), b0, P(b0, nh=(-19, 15), lean=-14)], [Sm(b, 'nw>'), P(b, lean=38, ngs=1.0)], [P(M(b, D, .3), face='n', nh=(18, -34)), M(b, D, .7), D])
    a = P(T, hip=(-13, 88), lean=-10, curve=0, nf=kick(57, 46, 24), ff=(-6, 56, -58), front='nleg', nk=(0, 1), nh=(-4, -20), ne=(-.4, -1), fh=(18, -10), head=8, tw=.2, htw=-.7); j1 = P(T, nf=(2, 52, -34), front='nleg', lean=10)
    atk('jLK', [P(T, nf=(-2, 48, -30), front='nleg'), j1], [Sm(a, 'nf'), P(a, lean=-8)], [P(M(a, D, .4), nf=(12, 42, -10)), M(a, D, .75), D])
    a = P(T, hip=(4 if rex else 6, 88), lean=-24 if rex else -36, curve=-2, nf=kick(77, 54, 34), ff=(0, 58, -60), front='nleg', nk=(0, 1), nh=(-23, -6), ne=(-1, .4), fh=(12, -16), face='y', head=16 if rex else 22, tw=0, htw=-.8)
    j0 = P(T, nf=(2, 60, -40), ff=(4, 50, -40), lean=12, front='nleg', nh=(6, -20))
    atk('jHK', [P(T, nf=(-2, 54, -30), front='nleg'), j0, P(j0, lean=0, nf=(8, 62, -20))], [Sm(a, 'nf'), a], [P(M(a, D, .4), face='n'), M(a, D, .75), D])
    # ── 受擊 ──
    pm = '' if rex else 'o'
    # 上段：頭先甩後、手臂留在原處 → 後仰最大 → 踉蹌退步 → 回架
    H0 = P(I, hip=(-6, 69), lean=-20, curve=-9, tw=.9, nh=(19, -23), ne=(0, -1), fh=(33, -10), fe=(0, -1), head=34, face='h', nf=(-25, 0, 0), ff=(16, 0, 14), nhd=pm, fhd=pm)
    H1 = P(H0, hip=(-10, 66), lean=-30, curve=-10, nh=(16, -14), fh=(32, 2), head=26, ff=(17, 4, 26), nf=(-28, 0, 4))
    H2 = P(I, hip=(-12, 63), lean=-14, curve=-3, nh=(9, -28), ne=(-.4, -1), fh=(25, -22), head=8, face='h', nf=(-34, 0, 0), ff=(10, 0, 6))
    H3 = P(I, hip=(-7, 64), lean=17, curve=8, nh=(7, -25), fh=(19, -20), head=-12, face='h', nf=(-28, 0, -10), ff=(13, 0, 0))
    A['hitHigh'] = seq('-', H0, H1, M(H1, H2, .6), H2, H3, P(M(H3, I, .6), face='n'))
    # 下段／腹部：身體對折、雙手護腹、腳跟離地
    L0 = P(I, hip=(-13, 65), lean=48, curve=17, nh=(5, -33), ne=(-1, 0), fh=(17, -34), head=-6, face='h', nf=(-22, 0, -30), ff=(9, 0, -16), nhd=pm, fhd=pm)
    L1 = P(L0, hip=(-15, 59), lean=54, curve=18, nh=(3, -34), fh=(13, -35), head=6, nf=(-26, 0, -14), ff=(8, 0, 0)); L2 = P(L0, hip=(-12, 58), lean=40, curve=14, nh=(6, -31), head=-12, nf=(-27, 0, -8), ff=(10, 0, 0))
    A['hitLow'] = seq('-', L0, L1, L1, L2, P(M(L2, I, .5), face='h', nhd='', fhd=''), P(M(L2, I, .8), face='n', nhd='', fhd=''))
    # 蹲姿：後座撐地再壓回
    B0 = P(C, hip=(-11, 33), lean=-8, curve=-4, nh=(20, -20), ne=(0, -1), fh=(31, -8), head=26, face='h', ff=(16, 0, 14), nhd=pm, fhd=pm)
    B1 = K.at(P(B0, hip=(-15, 29), lean=-18, fh=(29, -2), head=20, ff=(17, 2, 20), ne=(-1, .3)), 'n', -44, 8); B2 = P(C, hip=(-11, 31), lean=14, nh=(6, -24), fh=(20, -16), head=2, face='h')
    A['hitCrouch'] = seq('-', B0, B1, M(B1, B2, .55), B2, P(M(B2, C, .6), face='n'))
    # 擊飛：腹部受力折起 → 頭肩後甩 → 腳高過頭 → 肩先著地
    fly = dict(face='h', hr=1.0, nk=(.3, 1), fk=(.3, 1), ne=(-1, .3), fe=(0, 1), nhd=pal, fhd=pal)
    F0 = P(I, **fly, hip=(-9, 64), lean=16, curve=12, nh=(26, -13), fh=(35, -8), nf=(4, 9, 14), ff=(20, 14, 24), head=-22)
    F1 = P(I, **fly, hip=(-6, 60), lean=-34, curve=-7, nh=(20, 10), fh=(28, 16), nf=(20, 20, 26), ff=(33, 30, 40), head=-14)
    F2 = P(I, **fly, hip=(-5, 53), lean=-66, curve=-9, nh=(6, 25), fh=(17, 27), nf=(37, 41, 52), ff=(44, 54, 62), head=-16)
    F3 = P(I, **fly, hip=(-4, 42), lean=-88, curve=-7, nh=(-13, 24), fh=(2, 30), nf=(34, 60, 72), ff=(25, 70, 84), head=-10)
    F4 = P(I, **fly, hip=(-3, 32), lean=-104, curve=-4, nh=(-20, 18), fh=(-8, 26), nf=(30, 60, 84), ff=(16, 66, 96), head=10)
    A['airhit'] = seq('-', F0, F1, F2, F3, F4)
    # 倒地：背部重擊 → 反彈離地 → 腿甩下 → 攤平
    lie = dict(face='h', hr=1.0, curve=0, tw=.5, nk=(0, 1), fk=(.2, 1), nhd=pal, fhd=pal)
    G0 = P(I, **lie, hip=(-3, 22), lean=-101, nh=(-18, 12), fh=(-2, 26), ne=(-1, .4), fe=(0, 1), nf=(34, 48, 70), ff=(20, 58, 88), head=16)
    G1 = P(I, **lie, hip=(-3, 21), lean=-82, nh=(4, 25), fh=(17, 24), ne=(0, 1), fe=(0, 1), nf=(44, 33, 66), ff=(32, 44, 70), head=-20)
    G2 = P(I, **lie, hip=(-3, 14), lean=-86, nh=(-32, 6), fh=(20, 22), ne=(-1, 1), fe=(0, 1), nf=(60, 13, 80), ff=(40, 10, 30), head=-6, front='narmback')
    G3 = P(I, **lie, hip=(-3, 12), lean=-89, nh=(-37, -4), fh=(26, 12), ne=(-.5, 1), fe=(0, 1), nf=(62, 9, 74), ff=(32, 0, 0), head=6, front='narmback')
    G4 = P(G3, hip=(-3, 11.5), head=2, fh=(27, 11))
    A['down'] = seq('-', G0, G1, G2, G3, G4)
    # 起身：REX 撐地翻起、手扶膝站直；RIN 收腿後以鯉魚打挺躍起
    if rex:
        A['wakeup'] = seq('-', K.at(P(I, hip=(-6, 14), lean=-52, curve=5, nf=(38, 0, 12), ff=(24, 0, 0), nk=(0, 1), fk=(0, 1), fh=(20, 4), head=0, face='h', ne=(-1, .5)), 'n', -52, 8),
                          K.at(P(I, hip=(-10, 17), lean=-14, curve=7, nf=(10, 0, -10), ff=(20, 0, 0), nk=(.2, 1), fk=(.2, 1), fh=(26, -14), head=-8, ne=(-1, .3)), 'n', -36, 8),
                          K.at(P(I, hip=(-8, 27), lean=44, curve=12, nf=(-20, 0, -38), ff=(14, 0, 0), nk=(1, 0), fh=(16, -30), head=-14, ne=(.4, 1), front='narm'), 'n', 23, 8),
                          P(I, hip=(-6, 43), lean=44, curve=11, nf=(-20, 0, -20), ff=(14, 0, 0), nh=(8, -35), fh=(12, -33), head=-18),
                          P(I, hip=(-3, 60), lean=26, curve=7, nh=(6, -26), fh=(20, -20), head=-8), P(I, hip=(0, 71), lean=11))
    else:
        A['wakeup'] = seq('-', P(I, hip=(-24, 24), lean=-112, curve=8, hr=1.0, nf=(-26, 58, 120), ff=(-18, 62, 110), nk=(0, 1), fk=(0, 1), nh=(-14, -10), fh=(-10, -8), ne=(0, 1), fe=(0, 1), head=34, nhd='o', fhd='o'),
                          P(I, hip=(-14, 40), lean=-116, curve=-6, hr=1.0, nf=(28, 68, 62), ff=(38, 60, 54), nk=(0, 1), fk=(0, 1), nh=(-9, -14), fh=(-3, -14), ne=(-1, 0), fe=(-1, 0), head=20, nhd='o', fhd='o'),
                          P(I, hip=(0, 54), lean=-58, curve=-12, hr=.6, nf=(16, 11, -10), ff=(27, 14, 0), nk=(1, .3), fk=(1, .3), nh=(-22, 2), fh=(-10, 12), ne=(-1, 0), fe=(-1, .4), head=6, nhd='o', fhd='o'),
                          P(I, hip=(-3, 42), lean=4, curve=-3, nf=(-8, 0, -14), ff=(16, 0, 0), nh=(-17, -12), fh=(22, -6), ne=(-1, 0), head=4, nhd='o', fhd='o'),
                          P(I, hip=(-3, 58), lean=20, nh=(2, -24), fh=(18, -18), head=-6), P(I, hip=(-2, 72), lean=8))
    # ── 勝利 ──
    if rex:
        w0 = P(I, hip=(0, 74), lean=0, curve=2, tw=.6, nf=(-13, 0, 0), ff=(11, 0, 0), nh=(16, -24), fh=(24, -21), head=-16, ne=(-.6, -1), front='farm')
        w1 = P(w0, nh=(12, -22), fh=(25, -19), head=-20)
        w2 = P(I, hip=(0, 75), lean=-4, tw=.5, nf=(-13, 0, 0), ff=(11, 0, 0), nh=(-3, -39), fh=(13, 31), head=6, ne=(-1, 0), fe=(1, -.4), face='n')
        A['win'] = seq('-', M(I, w0, .6), w0, w1, w0, w1, M(w1, w2, .5), P(w2, fh=(13, 34)), w2)
    else:
        w0 = P(I, hip=(0, 76), lean=-3, curve=3, tw=.4, nf=(-9, 0, 0), ff=(9, 0, 0), nh=(-9, -33), fh=(16, -33), head=0, ne=(-1, 0), fe=(1, 0))
        w1 = P(w0, nh=(-14, 10), ne=(-1, .3), head=6)
        A['win'] = seq('-', M(I, w0, .6), M(w0, w1, .5), w1, P(w1, nh=(-17, 7), head=9), M(w1, w0, .5), w0, P(w0, hip=(0, 75.4)), w0)
    # ── 專屬技 ──
    if rex:
        # 破浪拳：沉身蓄力 → 踏步 → 低弓步直拳
        s0 = P(I, hip=(-14, 57), lean=4, tw=1.45, ne=(-1, -.5), nh=(-21, -18), fh=(23, -3), nf=(-28, 0, 0), ff=(14, 0, 0), head=-2)
        s1 = P(s0, hip=(-17, 53), nh=(-25, -20), lean=0, fh=(26, 0)); s2 = P(I, hip=(-3, 57), lean=26, tw=.7, nh=(-18, -12), ne=(-1, 0), nf=(-36, 0, -40), ff=(26, 8, 14), fh=(16, -12), head=-14, face='y')
        BR = P(I, hip=(-15, 51), tw=-.7, htw=-.6, nf=(-62, 0, -48), ff=(20, 0, 0), fh=(-8, -19), fe=(-1, 0), face='y', head=-18)
        a0 = K.hit(P(BR, lean=27, ngs=1.2), 'n', 66, 86); a1 = K.hit(P(BR, lean=29, hip=(-14, 50)), 'n', 66, 83)
        a2 = P(M(a1, I, .1), nh=(a1['nh'][0] - 4, a1['nh'][1] - 5), face='n'); a3 = P(M(a1, I, .4), nh=(20, -20), ne=(0, -1), face='n', nf=(-38, 0, -30))
        atk('rex_breaker', [M(I, s0, .6), s0, s1, P(s1, hip=(-18, 52)), s2], [Sm(a0, 'nw-'), a1, a1], [a2, a3, P(M(a1, I, .65), nf=(-26, 4, -26), nh=(12, -17)), M(a1, I, .88), I])
        # 升潮擊：拳貼地 → 全身拉直上勾 → 滯空收拳 → 落地
        r0 = P(C, hip=(-6, 36), lean=44, tw=1.35, nh=(-13, -30), ne=(-1, 0), fh=(20, -8), ff=(18, 0, 0), curve=12); r1 = P(r0, hip=(-7, 32), lean=50, nh=(-15, -27))
        r2 = P(C, hip=(3, 46), lean=24, tw=.3, nh=(10, -36), ne=(-.6, -1), fh=(12, -16), nf=(-22, 0, -44), ff=(12, 0, -10), face='y')
        u0 = P(I, hip=(5, 66), lean=-6, curve=-7, tw=-.6, nh=(25, 12), ne=(1, -.6), fh=(-4, -24), fe=(-1, -.2), nf=(-14, 1, -58), ff=(14, 26, -24), head=16, face='y', ngs=1.16)
        u1 = P(u0, hip=(4, 65), lean=-13, nh=(17, 38), ne=(1, 0), nf=(-13, 3, -68), ff=(14, 34, -34), head=22, ngs=1.08); u2 = P(u1, hip=(3, 66), nh=(14, 42), lean=-15, nf=(-16, 5, -72), ngs=1.0)
        u3 = P(u2, face='n', nh=(15, 24), ff=(12, 28, -34), hip=(2, 70), lean=-10); u4 = P(M(u2, D, .6), nh=(20, 2), ne=(1, -.4))
        atk('rex_rising', [r0, r1, r2], [Sm(u0, 'nw'), Sm(u1, 'nw'), u2, u2], [u2, u3, u4, D, P(J1, hip=(-3, 42), lean=34, nh=(2, -28), fh=(18, -24)), P(J1, hip=(-2, 50), lean=26), M(J1, I, .55), I])
        # 掃岸踢：轉身下沉，撐地長掃
        w = P(C, hip=(-9, 40), lean=34, tw=1.45, nf=(-32, 0, -26), nh=(-15, -16), ne=(-1, 0), front='nleg'); w0 = P(w, hip=(-11, 34), lean=40, nh=(-18, -14))
        w1 = K.at(P(C, hip=(-14, 26), lean=-8, nf=(4, 9, -24), front='nleg', nk=(.3, 1), ne=(-1, .4)), 'n', -46, 8)
        q = K.at(P(C, hip=(-11, 23), lean=-32, curve=2, nf=(74 - 14.5, 1, 6), ff=(-4, 0, -14), front='nleg', fh=(17, -3), nk=(0, 1), face='y', head=18, ne=(-1, .5)), 'n', -56, 8)
        q2 = K.at(P(q, face='n', nf=(40, 0, 4), hip=(-10, 25), lean=-14, head=6), 'n', -47, 8)
        atk('rex_sweep', [M(I, w, .6), w, w0, w1], [Sm(P(q, nf=(56, 2, 10)), 'nf'), q, q], [P(M(q, q2, .6), face='n'), q2, P(M(q2, C, .55), nh=(4, -28)), P(C, hip=(-4, 44)), M(C, I, .75)])
        # 裂港重砲：拳拖在身後俯衝 → 躍步 → 全身過肩重拳，收招帶餘勁
        z0 = P(I, hip=(-16, 48), lean=-8, tw=1.6, ne=(-1, .5), nh=(-30, -6), fh=(28, 3), nf=(-32, 0, 0), ff=(16, 0, 0), face='y', head=6); z1 = P(z0, hip=(-19, 45), lean=-12, nh=(-33, -3))
        z2 = P(I, hip=(2, 54), lean=50, curve=8, tw=1.2, ne=(-1, 1), nh=(-33, 4), fh=(22, -8), nf=(-46, 5, -60), ff=(30, 12, 16), head=-30, face='y')
        CN = P(I, hip=(-13, 47), tw=-.95, htw=-.8, curve=9, nf=(-66, 0, -50), ff=(26, 0, 0), fh=(-18, -10), fe=(-1, .5), face='y', head=-26)
        zA = K.hit(P(CN, lean=39, ngs=1.42), 'n', 72, 86); zB = K.hit(P(CN, lean=42, hip=(-12, 45), ngs=1.25), 'n', 72, 82); zC = K.hit(P(CN, lean=43, hip=(-12, 44.4)), 'n', 71, 80)
        zD = P(zC, nh=(zC['nh'][0] - 5, zC['nh'][1] - 10), hip=(-11, 44), face='n', lean=45); zE = P(M(zC, I, .3), nh=(14, -33), ne=(-.4, -1), face='n', lean=40, hip=(-8, 50), nf=(-46, 0, -36))
        atk('rex_cannon', [z0, z1, z2], [Sm(zA, 'nw'), zA, zB], [zB, zC, zD, zD, zE, P(zE, hip=(-6, 56), lean=30, nf=(-36, 0, -26)), P(M(zE, I, .7), nf=(-27, 4, -22)), M(zE, I, .9), I])
    else:
        # 潮影步：低身滑步 → 收膝側身 → 軀幹放平的側踢
        t0 = P(I, hip=(4, 55), lean=34, tw=1.1, nf=(-34, 0, -44), ff=(24, 3, 8), nh=(-12, -16), ne=(-1, 0), fh=(20, -10), head=-14); t1 = P(ch, hip=(2, 69), lean=-24, nf=(8, 62, 30), ff=(0, 0, -10), nh=(2, -22), head=10)
        tA = P(I, hip=(0, 72), lean=-56, curve=-2, tw=-.3, htw=-.9, nf=kick(74, 88, 82), ff=(-9, 0, -10), front='nleg', nh=(-23, -10), ne=(0, -1), fh=(12, -20), head=36, face='y', nk=(0, 1))
        tB = P(tA, lean=-53, nf=kick(74, 86, 78), nh=(-23, 0))
        atk('rin_tidestep', [M(I, t0, .6), t0, t1], [Sm(tA, 'nf'), tB, tB], [P(M(tB, t1, .5), face='n'), P(hk2, hip=(0, 70)), hk3, hk4, M(hk4, I, .7)])
        g0 = P(I, hip=(-4, 66), lean=0, nh=(4, -28), fh=(20, 2)); g1 = P(I, hip=(-6, 64), lean=-3, tw=1.0, nh=(8, -26), fh=(27, 0), fg=40, nf=(-26, 0, 0), ff=(18, 0, 0), head=4, fe=(0, -1))
        g2 = P(g1, nh=(14, -20), fh=(26, -8), hip=(-6, 63)); g3 = P(g1, nh=(18, -10), fh=(22, -18), front='')
        atk('rin_parry', [g0], [g1, g2, g3, g2], [M(g2, I, .2), M(g2, I, .5), M(g2, I, .8)])
        cP = P(I, hip=(-10, 58), tw=-.6, htw=-.5, nf=(-52, 0, -44), ff=(20, 0, 0), fh=(-12, -14), fe=(-1, .3), face='y', head=-14, nhd='o', fhd='o')
        cA = K.hit(P(cP, lean=24, ngs=1.1), 'n', 64, 98); cB = K.hit(P(cP, lean=26, hip=(-9, 57)), 'n', 64, 96)
        A['rin_counter'] = seq('a', cA) + seq('r', cA, cB, cB, P(M(cB, I, .3), face='n', nhd='', fhd='', nh=(24, -20)), M(cB, I, .65), M(cB, I, .88))
        # 月弧踢：蹲伏 → 腳沿弧線上撩過頂 → 順勢後空翻 → 落地
        S = lambda p, d, c=(0, 74): spin(K.f, p, d, c)
        m0 = P(C, hip=(-6, 38), lean=40, tw=1.35, nh=(-15, -20), ne=(-1, 0), fh=(20, -8), nf=(-26, 0, -34)); m1 = P(m0, hip=(-7, 34), lean=44); m2 = P(C, hip=(-1, 56), lean=2, nf=(10, 22, -10), front='nleg', nh=(-14, -22), ne=(-1, 0), nk=(.5, 1), ff=(4, 0, -24), fh=(16, -8), face='y')
        kk_ = P(I, hip=(-6, 74), lean=-4, curve=-5, nh=(-20, -12), ne=(-.2, -1), fh=(-6, -26), fe=(-1, 0), nf=(47, 72, 84), ff=(2, 8, -40), front='nleg', nk=(0, 1), fk=(1, 0), face='y', tw=-.2, htw=-.8, head=8, nhd='o', fhd='o')
        tk = P(I, hip=(0, 66), lean=22, curve=10, nh=(10, -32), fh=(18, -30), nf=(-2, 40, -30), ff=(10, 46, -20), nk=(1, .5), fk=(1, .5), head=-14)
        kx = P(kk_, hip=(-10, 74), nf=(60, 74, 78), ff=(-4, 16, -60), fk=(1, .2))
        atk('rin_moonarc', [m0, m1, m2], [Sm(S(kk_, 8), 'nf'), Sm(S(kx, 38), 'nf'), Sm(S(kx, 72), 'nf'), Sm(S(kx, 104), 'nf')],
            [P(S(mix(kk_, tk, .55), 148), face='n'), S(tk, 205), S(tk, 262), S(mix(tk, D, .35), 316), P(D, hip=(0, 76)), P(J1, hip=(-3, 42), lean=32, nh=(-10, -14), ne=(-1, 0), fh=(20, -16)), P(J1, hip=(-1, 58), lean=20), M(J1, I, .85)])
        # 斷潮連舞：中段蹬踢 → 換腳高踢 → 躍起弧踢
        v0 = P(I, hip=(-12, 53), lean=26, tw=1.45, nh=(-19, -15), ne=(-1, 0), fh=(25, 0), nf=(-31, 0, -26), ff=(16, 0, 0), head=-8); v1 = P(ch, hip=(2, 68), lean=-16, nf=(4, 48, 10), nh=(0, -22))
        e1 = P(tA, hip=(4, 71), lean=-34, nf=kick(74, 62, 60), ff=(-5, 0, 0), nh=(-22, -8), head=20)
        c1 = P(I, hip=(4, 72), lean=-20, tw=-.4, htw=-.6, front='nleg', nf=(16, 54, 30), ff=(0, 0, -20), nh=(-16, -12), fh=(12, -20), head=12, nk=(.2, 1), face='y')
        e2 = P(hkA, hip=(1, 76), lean=-54, nf=kick(74, 106, 80)); c2 = P(c1, hip=(6, 74), lean=-32, nf=(18, 70, 50), ff=(4, 3, -40))
        e3 = P(tA, hip=(6, 80), lean=-66, curve=-6, nf=(43, 122, 108), ff=(2, 14, -56), nh=(-24, -8), fh=(-14, 12), fe=(-1, .4), head=34, nhd='o', fhd='o'); e4 = P(e3, hip=(6, 82), lean=-72, nf=(32, 132, 120), ff=(0, 17, -62))
        atk('rin_severance', [v0, P(v0, hip=(-14, 50)), v1], [Sm(e1, 'nf'), P(e1, lean=-31), c1, Sm(e2, 'nf'), P(e2, lean=-51), c2, Sm(e3, 'nf'), Sm(e4, 'nf'), e4],
            [P(M(e4, D, .4), face='n', nhd='', fhd=''), P(M(e4, D, .8), nhd='', fhd=''), P(J1, hip=(-4, 40), lean=34, nh=(-12, -12), ne=(-1, 0), fh=(20, -14)), P(J1, hip=(-4, 41), lean=32, nh=(-10, -13), ne=(-1, 0), fh=(20, -14)), P(J1, hip=(-1, 54), lean=22), M(J1, I, .6), M(J1, I, .88), I])
    return A


LOOPS = {'idle': 6, 'walkF': 5, 'walkB': 6, 'crouch': 9}
TICKS = dict(crouchIn=[3], guard=[2, 4], crouchGuard=[2, 4], prejump=[4], jump=[7, 6, 8, 8, 8, 8], land=[2, 2], dash=[2] * 6, backdash=[2] * 6, guardHit=[3] * 4, crouchGuardHit=[3] * 4,
             hitHigh=[4] * 6, hitLow=[4] * 6, hitCrouch=[5] * 5, airhit=[5, 6, 6, 6, 6], down=[3, 5, 5, 6, 18], wakeup=[3, 3, 3, 3, 3, 3], win=[6, 10, 10, 10, 10, 6, 10, 10])
