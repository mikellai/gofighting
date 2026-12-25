"""首頁字標 GO FIGHTING：九個字母皆為自行設計的斜切粗體輪廓，輸出 public/assets/title/logo.svg"""
import os
# 每個字母高 100；第一個多邊形為外框，其餘為鏤空
G = (80, [[(15, 0), (82, 0), (73, 24), (32, 24), (27, 29), (27, 71), (32, 76), (53, 76), (53, 63), (39, 63), (47, 42), (80, 42), (80, 84), (64, 100), (15, 100), (0, 85), (0, 15)]])
O = (80, [[(15, 0), (65, 0), (80, 15), (80, 85), (65, 100), (15, 100), (0, 85), (0, 15)], [(32, 24), (27, 29), (27, 71), (32, 76), (48, 76), (53, 71), (53, 29), (48, 24)]])
F = (78, [[(0, 0), (79, 0), (70, 24), (27, 24), (27, 41), (63, 41), (54, 64), (27, 64), (27, 91), (18, 100), (0, 100)]])
I = (27, [[(0, 0), (27, 0), (27, 91), (18, 100), (0, 100)]])
H = (80, [[(0, 0), (27, 0), (27, 38), (53, 38), (53, 0), (80, 0), (80, 91), (71, 100), (53, 100), (53, 62), (27, 62), (27, 91), (18, 100), (0, 100)]])
T = (84, [[(9, 0), (86, 0), (77, 24), (57, 24), (57, 91), (48, 100), (30, 100), (30, 24), (0, 24)]])
N = (82, [[(0, 0), (27, 0), (55, 48), (55, 0), (82, 0), (82, 91), (73, 100), (55, 100), (27, 52), (27, 91), (18, 100), (0, 100)]])
SK, GAP, WORD = .21, 9, 40  # 傾斜、字距、兩個單字的間隔
OX, OY = 22, 20
def word(s, x):
    d = []
    for w, ps in s:
        for p in ps: d.append('M' + 'L'.join(f'{OX + x + a + (100 - b) * SK:.1f} {OY + b}' for a, b in p) + 'Z')
        x += w + GAP
    return ''.join(d), x - GAP
go, x = word([G, O], 0); fi, x = word([F, I, G, H, T, I, N, G], x + WORD)
W, HH = round(OX * 2 + x + 100 * SK), 160
allp = go + fi
def grad(i, *st): return f'<linearGradient id="{i}" gradientUnits="userSpaceOnUse" x1="0" y1="{OY}" x2="0" y2="{OY + 100}">' + ''.join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in st) + '</linearGradient>'
face = lambda d, g: f'<path d="{d}" fill="url(#{g})" fill-rule="evenodd"/>'
# 上半亮、下半沉的金屬切面；GO 為烈焰紅橘，FIGHTING 為白金
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {HH}"><defs>
{grad('g', (0, '#ffe27a'), (.46, '#ff9a2e'), (.5, '#f4511e'), (1, '#c4161c'))}
{grad('f', (0, '#ffffff'), (.46, '#fff0c8'), (.5, '#ffc46a'), (1, '#ff8a2c'))}
<linearGradient id="s" x1="0" x2="1"><stop offset="0" stop-color="#ff3d1f"/><stop offset=".55" stop-color="#ff9a2e"/><stop offset="1" stop-color="#ffe9b0"/></linearGradient>
<clipPath id="c"><path d="{allp}" clip-rule="evenodd"/></clipPath></defs>
<g stroke-linejoin="miter" stroke-miterlimit="3">
<path d="{allp}" fill="#0b0a26" stroke="#0b0a26" stroke-width="15" transform="translate(-2 6)"/>
''' + ''.join(f'<path d="{allp}" fill="#7d1220" stroke="#7d1220" stroke-width="6" fill-rule="evenodd" transform="translate({-k * .35:.2f} {k})"/>' for k in (7, 5, 3)) + f'''
<path d="{allp}" fill="none" stroke="#23103a" stroke-width="6"/>
{face(go, 'g')}{face(fi, 'f')}
<g clip-path="url(#c)"><path d="{allp}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="3.4" transform="translate(.6 1.2)"/><path d="{allp}" fill="none" stroke="#a3231a" stroke-opacity=".55" stroke-width="3.4" transform="translate(-.8 -1.6)"/></g>
</g>
<path d="M4 {OY + 122}L{W * .62:.0f} {OY + 115}L{W - 4} {OY + 113}L{W * .62:.0f} {OY + 122}L20 {OY + 131}Z" fill="#0b0a26" transform="translate(-1 3)"/>
<path d="M4 {OY + 122}L{W * .62:.0f} {OY + 115}L{W - 4} {OY + 113}L{W * .62:.0f} {OY + 121}L20 {OY + 130}Z" fill="url(#s)"/>
</svg>'''
p = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'public', 'assets', 'title', 'logo.svg')
open(p, 'w').write(svg); print('logo', W, HH, len(svg))
