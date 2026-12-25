"""原創斜體標題字型：由 lettering 的筆畫座標加粗成向量字型，輸出 public/assets/ui/gofighting.woff"""
import os, sys, math
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..'))
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from lettering import L, WIDE
L = dict(L); W = dict(WIDE)
L.update({'J': [[(4, 0), (4, 5), (3, 6), (1, 6), (0, 5), (0, 4.2)]], 'Q': [[(1, 0), (3, 0), (4, 1), (4, 5), (3, 6), (1, 6), (0, 5), (0, 1), (1, 0)], [(2.4, 4.3), (4.3, 6.3)]], 'Z': [[(0, 0), (4, 0), (0, 6), (4, 6)]],
 '0': [[(1, 0), (3, 0), (4, 1), (4, 5), (3, 6), (1, 6), (0, 5), (0, 1), (1, 0)]], '4': [[(3, 6), (3, 0), (0, 4.2), (4.2, 4.2)]], '5': [[(4, 0), (0, 0), (0, 2.6), (3, 2.6), (4, 3.5), (4, 5), (3, 6), (1, 6), (0, 5.1)]], '6': [[(3.8, .8), (3, 0), (1, 0), (0, 1), (0, 5), (1, 6), (3, 6), (4, 5), (4, 3.7), (3, 2.8), (0, 2.8)]],
 '7': [[(0, 0), (4, 0), (1.6, 6)]], '8': [[(1, 0), (3, 0), (4, 1), (4, 2.1), (3, 3), (1, 3), (0, 2.1), (0, 1), (1, 0)], [(1, 3), (0, 3.9), (0, 5), (1, 6), (3, 6), (4, 5), (4, 3.9), (3, 3)]], '9': [[(.2, 5.2), (1, 6), (3, 6), (4, 5), (4, 1), (3, 0), (1, 0), (0, 1), (0, 2.3), (1, 3.2), (4, 3.2)]],
 '-': [[(.6, 3.2), (3.4, 3.2)]], '+': [[(.4, 3.2), (3.6, 3.2)], [(2, 1.6), (2, 4.8)]], '/': [[(3.4, 0), (.6, 6)]], ':': [[(2, 1.8), (2, 2)], [(2, 4.6), (2, 4.8)]], ',': [[(2, 5.6), (1.4, 7)]], '?': [[(0, .9), (.9, 0), (3.1, 0), (4, .9), (4, 2.1), (2, 3.3), (2, 4)], [(2, 5.8), (2, 6)]], '%': [[(4, 0), (0, 6)], [(.4, .4), (.4, 1)], [(3.6, 5), (3.6, 5.6)]],
 '<': [[(3.2, 1), (.8, 3.2), (3.2, 5.4)]], '>': [[(.8, 1), (3.2, 3.2), (.8, 5.4)]], '(': [[(3, 0), (1.8, 1.4), (1.8, 4.6), (3, 6)]], ')': [[(1, 0), (2.2, 1.4), (2.2, 4.6), (1, 6)]], "'": [[(2, 0), (2, 1.2)]]})
W.update({':': (1.4, 2.6), '-': (.6, 3.4), ',': (1.2, 2.6), "'": (1.5, 2.5), '(': (1.6, 3), ')': (1, 2.4), '1': (.4, 3.2), 'J': (0, 4)})
U = 100; TH = 118; SH = .17; UX = 88
def glyph(c):
    a, b = W.get(c, (0, 4)); pen = TTGlyphPen(None); ox = 30 - a * UX + TH / 2
    def P(q): y = (6 - q[1]) * U + TH / 2; return (ox + q[0] * UX + (y - 0) * SH, y)
    def emit(q):
        ar = sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(q, q[1:] + q[:1])); q = q if ar < 0 else q[::-1]; pen.moveTo(tuple(map(round, q[0]))); [pen.lineTo(tuple(map(round, z))) for z in q[1:]]; pen.closePath()
    r = TH / 2
    for pl in L[c]:
        q = [P(z) for z in pl]
        for (x0, y0), (x1, y1) in zip(q, q[1:]): d = math.hypot(x1 - x0, y1 - y0) or 1; nx, ny = -(y1 - y0) / d * r, (x1 - x0) / d * r; emit([(x0 + nx, y0 + ny), (x1 + nx, y1 + ny), (x1 - nx, y1 - ny), (x0 - nx, y0 - ny)])
        k = .5
        for x, y in q[1:-1] + ([q[0]] if pl[0] == pl[-1] else []): emit([(x + r * (math.cos(t * math.pi / 12) + SH * math.sin(t * math.pi / 12) * .3), y + r * math.sin(t * math.pi / 12)) for t in range(24)])
        for x, y in ([] if pl[0] == pl[-1] else [q[0], q[-1]]): emit([(x + sx * r * u + sy * r * v * SH, y + sy * r * v) for sx, sy, u, v in ((-1, -1, 1, k), (-1, -1, k, 1), (1, -1, k, 1), (1, -1, 1, k), (1, 1, 1, k), (1, 1, k, 1), (-1, 1, k, 1), (-1, 1, 1, k))])
    g = pen.glyph(); 
    if getattr(g, 'numberOfContours', 0) > 0: g.flags[0] |= 0x40
    return g, round((b - a) * UX + TH + 58)
nm = {c: 'space' if c == ' ' else f'uni{ord(c):04X}' for c in L}; G, M, cm = {}, {}, {}
for c, n in nm.items(): g, w = glyph(c); G[n] = g; M[n] = (w, 0); cm[ord(c)] = n; cm.update({ord(c.lower()): n} if c.isalpha() else {})
M['space'] = (260, 0); G['.notdef'] = TTGlyphPen(None).glyph(); M['.notdef'] = (300, 0)
fb = FontBuilder(1000, isTTF=True); fb.setupGlyphOrder(['.notdef'] + list(nm.values())); fb.setupCharacterMap(cm); fb.setupGlyf(G); fb.setupHorizontalMetrics({n: (M[n][0], getattr(G[n], 'xMin', 0) or 0) for n in M}); fb.setupHorizontalHeader(ascent=820, descent=-130); fb.setupNameTable(dict(familyName='GoFighting', styleName='Regular')); fb.setupOS2(sTypoAscender=820, sTypoDescender=-130, usWinAscent=860, usWinDescent=160); fb.setupPost()
fb.font.flavor = 'woff'; p = os.path.join(HERE, '..', '..', '..', 'public', 'assets', 'ui', 'gofighting.woff'); fb.save(p); print('font', os.path.getsize(p))
