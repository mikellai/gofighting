"""基本動作的影格清單；必殺、超必殺與勝利動畫由 specials.py 產生。每格為 (階段, 姿勢, 步數)；姿勢欄位見 make.py 的 layers／draw。
low 底圖；up 換上半身；ur 上半身角度；arm／leg (角度, 長度比)；fold 收起支撐腿；rot 整體角度；lift 離地；tip 拳腳前緣的目標距離；dx 位移。"""
F = lambda low, **k: dict(low=low, **k)
def tile(ps, t=3, ph='-', loop=False): return dict(loop=loop, f=[(ph, p, t if isinstance(t, int) else t[i]) for i, p in enumerate(ps)])
def move(s, a, r): return dict(loop=False, f=[('s', p, 3) for p in s] + [('a', p, 3) for p in a] + [('r', p, 3) for p in r])

def build(c):
    rin = c == 'rin'; A = {}; TIP = {}; ph = lambda i, n: dict(ph=i / n) if rin else {}
    AIR = 31 if not rin else 34; PX, KX = 'punch-extend', 'kick-extend'; SF = 78 if not rin else 70
    # 待機與移動
    b8 = [0, .004, .010, .015, .017, .013, .007, .002]
    A['idle'] = tile([F('idle-a', sy=1 - b8[i], **ph(i, 8)) for i in range(8)], 6, loop=True)
    W = ['stride', 'stride', 'idle-a', 'pass', 'pass', 'pass', 'idle-a', 'stride']; wr = [2, 1, 1, 1, 0, 1, 1, 2]
    A['walkF'] = tile([F(n, rot=wr[i], **ph(i, 8)) for i, n in enumerate(W)], 5, loop=True)
    A['walkB'] = tile([F(n, rot=-wr[i], **ph(i, 8)) for i, n in enumerate(W[::-1])], 6, loop=True)
    A['crouchIn'] = tile([F('idle-b', sy=.88)], 3)
    A['crouch'] = tile([F('crouch', sy=1 - .012 * i, **ph(j, 4)) for j, i in enumerate((0, 1, 1.4, .6))], 9, loop=True)
    A['guard'] = tile([F('block', rot=2), F('block')], [2, 4])
    A['guardHit'] = tile([F('block', rot=-5, dx=-3), F('block', rot=-4, dx=-2), F('block', rot=-2, dx=-1), F('block')], 3)
    cg = lambda **k: F('crouch', up='block', **k)
    A['crouchGuard'] = tile([cg(ur=6), cg(ur=3)], [2, 4]); A['crouchGuardHit'] = tile([cg(ur=-6, dx=-3), cg(ur=-4, dx=-2), cg(ur=0, dx=-1), cg(ur=3)], 3)
    # 跳躍與衝刺
    air = lambda r=0, **k: F('airborne', rot=r, lift=AIR, **k)
    A['prejump'] = tile([F('jump-start')], 4); A['jump'] = tile([air(-10, **ph(0, 6)), air(-6, **ph(1, 6)), air(0, **ph(2, 6)), air(4, **ph(3, 6)), air(7, **ph(4, 6)), air(3, **ph(5, 6))], [7, 6, 8, 8, 8, 8])
    A['land'] = tile([F('crouch', sy=1.04), F('landing')], 2)
    A['dash'] = tile([F('jump-start', rot=6), F('stride', rot=9), F('stride', rot=10), F('stride', rot=8), F('stride', rot=4), F('idle-b')], 2)
    A['backdash'] = tile([F('idle-b', rot=-4), F('landing', rot=-9), F('landing', rot=-10), F('landing', rot=-6), F('idle-b', rot=-3), F('idle-b')], 2)
    # 站姿拳腳
    PL, PR, IB, IA = F('punch-load'), F('punch-return'), F('idle-b'), F('idle-a')
    def atk(n, tip, s, a, r, back=0):
        """有效格對齊 tip；起手與收招跟著同樣的重心"""
        TIP[n] = tip; m = lambda p, d: {**p, 'dx': p.get('dx', 0) + d}
        A[n] = move([m(p, -back) for p in s], [{**p, 'tip': tip} for p in a], [m(p, -back * max(0, 1 - i / 2.5)) for i, p in enumerate(r)])
    px = lambda k=1, r=0, **q: F(PX, arm=(r, k), **q)
    atk('5LP', 57, [{**PL, 'rot': 1}, {**PR, 'rot': 1}], [px(.62, smear=.5), px(.66)], [PR, PR, IB, IA], 8)
    atk('5HP', 72, [{**PL, 'rot': r} for r in (0, -2, -4, -3)], [px(.80, rot=3, smear=1), px(.84, rot=3), px(.84, rot=3)], [px(.8, rot=1, dx=0), PR, PR, IB, IA], 14)
    KL, KR = F('kick-load'), F('kick-return'); kx = lambda r=0, k=1, **q: F(KX, leg=(r, k), **q)
    lk = .62 if not rin else .72
    atk('5LK', 64, [KL, {**KL, 'rot': 2}], [kx(42, lk, smear=.5), kx(42, lk + .04)], [KR, KR, IB, IA], 6 if rin else 14)
    atk('5HK', 82, [IB, KL, KL, {**KL, 'rot': -3}, {**KL, 'rot': -4}], [kx(0, .84, smear=1), kx(-3, .88), kx(-3, .88)], [kx(4, .8), KR, KR, {**KR, 'rot': 3}, IB, IA], 14)
    # 蹲姿拳腳
    CR = F('crouch'); cp = lambda k, r=0, u=0, **q: F('crouch', up=PX, ur=u, arm=(r, k), **q); cr = lambda u=0, **q: F('crouch', up='punch-return', ur=u, **q)
    atk('2LP', 57, [cr(2), cr(4)], [cp(.68, 6, smear=.5), cp(.72, 6)], [cr(3), cr(1), CR, CR], 4)
    atk('2HP', 72, [cr(-4), cr(-7), cr(-8), cr(-4)], [cp(.86, 0, 5, smear=1), cp(.9, 0, 5)], [cr(5), cr(3), CR, CR], 8)
    ck = lambda r, k, u=0, **q: F('crouch', leg=(r, k), up='punch-return', ur=u, **q); lr = 42 if not rin else 40
    atk('2LK', 61, [CR, cr(-3)], [ck(lr + 6, .66, -4, smear=.5), ck(lr + 6, .7, -4)], [ck(lr + 9, .6, -2), CR, CR, CR], 4)
    atk('2HK', 81, [CR, cr(-6), cr(-10)], [ck(lr, .86, -12, smear=1), ck(lr, .92, -12), ck(lr, .92, -12)], [ck(lr + 4, .84, -9), ck(lr + 8, .7, -5), CR, CR, CR], 6)
    # 空中拳腳
    ap_ = lambda k, r, u=0, **q: F('airborne', up=PX, ur=u, arm=(r, k), lift=AIR, **q); ar = lambda u=0: F('airborne', up='punch-return', ur=u, lift=AIR)
    atk('jLP', 54, [ar(4), ar(8)], [ap_(.7, 16, 6, smear=.5), ap_(.74, 16, 6)], [ar(6), air(2), air(3)])
    ja = 1.06 if rin else .92
    atk('jHP', 68 if rin else 71, [ar(-4), ar(-8), ar(-4)], [ap_(ja - .04, 22, 12, smear=1), ap_(ja, 24, 12)], [ar(8), air(3), air(3)])
    ak = lambda r, k, t=0, **q: F(KX, leg=(r, k), fold=SF, rot=t, lift=6, **q)
    atk('jLK', 63, [air(0), air(-3)], [ak(34, .7, 6, smear=.5), ak(34, .74, 6)], [air(-2), air(2), air(3)], 2 if rin else 14)
    atk('jHK', 83, [air(-2), air(-6), air(-8)], [ak(24, .92, 4, smear=1), ak(26, .96, 4)], [ak(34, .8, 4), air(0), air(3)], 0 if rin else 14)
    # 受擊、倒地、起身
    RC = lambda r, **k: F('recoil', rot=r, **k)
    A['hitHigh'] = tile([RC(3), RC(-3, dx=-2), RC(-4, dx=-2), RC(-1), F('idle-b', rot=-3), IB], 4)
    fb = lambda u, **k: F('idle-b', up='jump-start', ur=u, **k)
    A['hitLow'] = tile([fb(-4), fb(8, dx=-2), fb(11, dx=-3), fb(6, dx=-2), fb(-4), IB], 4)
    ch = lambda u, **k: F('crouch', up='recoil', ur=u, **k)
    A['hitCrouch'] = tile([ch(4), ch(-4, dx=-2), ch(-2, dx=-2), cr(-4), CR], 5)
    A['airhit'] = tile([RC(-14, lift=14), F('fall', rot=4, lift=34), F('fall', rot=-6, lift=36), F('fall', rot=-18, lift=36), F('fall', rot=-30, lift=30)], [5, 6, 6, 6, 6])
    DN = F('down'); A['down'] = tile([F('fall', rot=-34), {**DN, 'rot': -5}, {**DN, 'lift': 5}, DN, DN], [3, 5, 5, 6, 18])
    A['wakeup'] = tile([DN, F('crouch', rot=-24, sy=.9), F('crouch', rot=-8), CR, F('idle-b', sy=.93), IB], 3)
    if rin:      # 其餘動作用固定相位，避免圖集過大
        for n in ('guard', 'crouchGuard'):
            A[n]['f'] = [(p, {**q, 'ph': round(i / len(A[n]['f']), 3)}, t) for i, (p, q, t) in enumerate(A[n]['f'])]
    return A, TIP
