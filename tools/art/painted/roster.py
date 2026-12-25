"""KENJI、VICTOR、LUNA、DIEGO 的接點。四人的構圖與 REX 相同，只需逐格標出腰帶：
(中心 x, 中心 y, 傾角)，另以 half 給腰帶半高；切割範圍由腰帶推得，手臂與踢腿範圍由 REX 依圖幅換算。"""
import json, os
import numpy as np
NAMES = ('idle-a', 'idle-b', 'crouch', 'punch-extend', 'punch-return', 'punch-load', 'kick-extend', 'kick-load', 'airborne', 'recoil', 'block', 'jump-start')
BELT = dict(
    kenji=(7, 38, [(125, 170, 2), (129, 172, 3), (129, 168, 8), (143, 170, 3), (144, 171, 3), (146, 169, 2), (114, 151, -28), (93, 160, -20), (54, 145, 6), (133, 153, -5), (132, 164, 2), (117, 147, 11)]),
    victor=(7, 37, [(124, 166, 1), (125, 166, 1), (122, 165, 8), (143, 162, 0), (132, 162, 0), (136, 163, 0), (110, 146, -28), (100, 150, -20), (67, 152, 2), (137, 157, -5), (129, 153, 1), (117, 149, 8)]),
    luna=(5, 30, [(101, 156, 1), (101, 160, 3), (100, 148, 9), (127, 152, 3), (134, 155, 2), (127, 154, 3), (93, 139, -28), (75, 148, -20), (71, 143, 8), (133, 138, -5), (119, 152, 3), (117, 141, 12)]),
    diego=(9, 33, [(117, 170, 2), (117, 173, 3), (113, 163, 9), (138, 163, 0), (130, 162, 1), (135, 163, 0), (104, 156, -30), (89, 160, -22), (71, 146, 3), (139, 153, -3), (115, 160, 2), (107, 142, 12)]))
FIST = dict(kenji=(98, 186), victor=(105, 191), luna=(87, 178), diego=(97, 186))      # recoil 垂在腰帶下方的拳頭範圍（右緣、下緣）
HANG = dict(kenji=(84, 162), victor=(82, 166), luna=(76, 157), diego=(82, 156))       # jump-start 同上

# 蹲姿大腿與膝蓋的上緣，避開原圖的手肘
LAP = dict(kenji=[(165, 172), (179, 168), (196, 161), (221, 156), (278, 153)], victor=[(163, 172), (175, 166), (196, 161), (229, 155), (296, 152)], luna=[(140, 154), (162, 150), (196, 146), (215, 142), (254, 141)], diego=[(150, 167), (175, 163), (196, 156), (218, 151), (269, 147)])

def data(c, src, REX, rex_man):
    man = json.load(open(os.path.join(src, c, 'moves.json')))['frames']; half, hw, bs = BELT[c]; belt = dict(zip(NAMES, bs)); up = {}; low = {}
    sc = lambda n, ps: [(p[0] * man[n]['w'] / rex_man[n]['w'], p[1] * man[n]['h'] / rex_man[n]['h']) for p in ps]
    def edge(n, off):
        """腰帶線往下偏 off 後的左右端點"""
        x, y, a = belt[n]; a = np.radians(a); d, v = np.array([np.cos(a), np.sin(a)]), np.array([-np.sin(a), np.cos(a)]); m = np.array([x, y]) + v * off; return tuple(m - d * hw), tuple(m + d * hw)
    for n in ('punch-extend', 'block', 'recoil', 'jump-start', 'punch-return'):
        W = man[n]['w']; l, r = edge(n, half); ex = {'recoil': FIST[c], 'jump-start': HANG[c]}.get(n); a = np.tan(np.radians(belt[n][2]))
        right = [(W, 0), (W, r[1] - (12 if n == 'jump-start' else 0)), r] if n != 'jump-start' else [(W, 0), (W, 70), (r[0] + 12, r[1] - 12), r]
        up[n] = [(0, 0), *right, l] + ([(ex[0], l[1] - 6), ex, (0, ex[1])] if ex else [(0, l[1] - l[0] * a)])
    knee = {'airborne': [(125, 133), (203, 110)], 'kick-load': [(130, 125), (212, 90)]}
    for n in ('crouch', 'airborne', 'kick-load', 'idle-a', 'idle-b'):
        W, H = man[n]['w'], man[n]['h']; l, r = edge(n, -half); lb, rb = edge(n, half); side = LAP[c] if n == 'crouch' else sc(n, knee[n]) if n in knee else [rb, (W, rb[1])]
        side = [p for p in side if p[0] > r[0]] or side[-1:]; low[n] = [(0, lb[1]), lb, l, r, *side, (W, H), (0, H)]
    pt = lambda n, p: sc(n, [p])[0]; k = 'kick-extend'; q = 'punch-extend'
    leg = [(134, 132), (156, 124), (196, 107), (290, 74), (376, 52), (376, 134), (290, 134), (152, 192), (140, 185), (128, 158)]; legcut = [(158, 122), (196, 105), (290, 70), (376, 44), (376, 142), (290, 142), (156, 196)]      # 上緣放寬，避免轉腿時留下輪廓細線
    d = dict(belt=belt, up=up, low=low, leg=sc(k, leg), legcut=sc(k, legcut), hip=pt(k, REX['hip']), ankle=pt(k, REX['ankle']), knee=pt(k, REX['knee']), crouchcut=sc('crouch', REX['crouchcut']), crouchhip=pt('crouch', REX['crouchhip']),
             arm=sc(q, REX['arm']), armcut=sc(q, REX['armcut']), shoulder=pt(q, REX['shoulder']), wrist=pt(q, REX['wrist'])); d['round'] = 25; d.update(FIX.get(c, {})); return d
# DIEGO 手臂上的紅繩垂得較低，要跟著手臂一起轉
FIX = dict(diego=dict(arm=[(207, 49), (357, 49), (357, 113), (232, 113), (232, 138), (202, 138), (202, 108)], armcut=[(212, 41), (357, 41), (357, 140), (202, 140), (202, 108), (212, 108)]))
CHARS = ('rex', 'rin', *BELT)
