"""由 Breakwater_Specials_PNG 產生六人的必殺、超必殺、勝利動畫與專屬打擊特效，寫入 public/assets/specials。
  python3 tools/art/painted/specials.py              全部角色
  python3 tools/art/painted/specials.py --sheet 目錄  只輸出 P1／P2 對照圖
人物維持原圖解析度（每單位 2.86 像素），腳底原點取自 specials.json；RIN 原生朝左，先鏡像成面向右。"""
import base64, io, json, os, re, sys
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import numpy as np
from PIL import Image
import parts
from parts import ROOT, tint
PACK = os.path.join(ROOT, 'provide_data', 'Breakwater_Specials_PNG'); OUT = os.path.join(ROOT, 'public', 'assets', 'specials'); IDS = ('rex', 'rin', 'kenji', 'victor', 'luna', 'diego'); U = 2.86

# 騰空招式落地後的最後幾步改用基本圖集的落地姿勢
LAND = {('rex', 'special2'): 6, ('luna', 'special3'): 4}
# 揮擊弧光沿用 fx.webp 的形狀，依角色識別色重新上色（暗、中、亮）；REX 原色即相符
ARC = dict(rin=((4, 58, 120), (40, 184, 232), (240, 255, 255)), kenji=((92, 0, 14), (232, 26, 40), (255, 226, 214)), victor=((40, 70, 4), (142, 214, 34), (250, 255, 206)), luna=((120, 0, 62), (255, 62, 128), (255, 238, 170)), diego=((70, 8, 116), (240, 104, 40), (255, 240, 190)))
ARCS = dict(rex=('rise', 'sweep'), rin=('kick', 'moon', 'sweep'), kenji=('rise', 'sweep'), victor=('kick',), luna=('kick', 'moon', 'rise'), diego=('kick', 'rise'))
# P2 換色：高過腰帶的大腿範圍，以及拳頭高過頭頂時的頭髮中心
THIGH = dict(rex={'special3-0': [(150, 108), (283, 90), (283, 248), (150, 248)], 'special3-2': [(95, 118), (198, 100), (198, 255), (95, 255)]},
             rin={'special1-0': [(200, 95), (270, 85), (270, 278), (200, 278)], 'special1-2': [(190, 95), (265, 85), (265, 278), (190, 278)], 'special3-0': [(150, 125), (240, 110), (240, 270), (150, 270)], 'special3-1': [(165, 180), (200, 130), (250, 20), (305, 20), (305, 110), (230, 250), (165, 250)],
                  'special3-2': [(170, 125), (265, 110), (265, 270), (170, 270)], 'super-3': [(150, 145), (260, 130), (260, 300), (150, 300)], 'super-4': [(200, 130), (390, 110), (390, 200), (200, 220)]})
parts.HEAD.update({('rex', 'special2-0'): (115, 40), ('rex', 'special2-1'): (110, 56), ('rex', 'victory-1'): (90, 60), ('rex', 'victory-2'): (86, 64), ('kenji', 'special2-1'): (160, 34)})
parts.HUE.update({('rin', f'mid-{i}'): 9 for i in (21, 22, 23)})
# 摔技的倒地與起身補間格：褲子高過預設的腰線
THIGH['rex'].update({'mid-05': [(122, 160), (142, 128), (195, 85), (235, 100), (295, 195), (295, 235), (70, 235), (78, 172)], 'mid-08': [(140, 122), (150, 92), (240, 78), (345, 100), (345, 225), (200, 225), (90, 165), (98, 138)]})
THIGH['rin'].update({'mid-05': [(152, 128), (190, 92), (245, 130), (245, 180), (190, 228), (100, 228), (100, 172), (136, 168)], 'mid-08': [(214, 88), (300, 110), (300, 150), (285, 200), (240, 190), (146, 142), (148, 110), (205, 104)]})
for _c in THIGH: parts.THIGH[_c].update(THIGH[_c])

# KENJI 兩招氣功波：雙掌姿勢與補間格（super-0～5 取自素材包，mid-27～32 取自 Kenji_Super 的展示檔）。(格, 階段, 步數)
NOVA = os.path.join(ROOT, 'provide_data', 'Kenji_Super', 'preview.html'); MID = [f'mid-{i}' for i in range(27, 33)]
WAVE = dict(special1=[('super-0', 's', 2), ('mid-27', 's', 1), ('super-1', 's', 3), ('super-2', 's', 1), ('mid-29', 's', 1), ('super-3', 'a', 3), ('mid-30', 'a', 2), ('super-4', 'r', 4), ('mid-31', 'r', 4), ('super-5', 'r', 4), ('mid-32', 'r', 4)],
            super=[('super-0', 's', 3), ('mid-27', 's', 3), ('super-1', 's', 3), ('mid-28', 's', 3), ('super-2', 's', 2), ('mid-29', 's', 2), ('super-3', 'a', 2), ('mid-30', 'a', 1), ('super-4', 'r', 6), ('mid-31', 'r', 6), ('super-5', 'r', 7), ('mid-32', 'r', 6)])
# 其餘五人：姿勢時間表與補間格取自 Breakwater_Supers；階段界線為 (起效步, 有效步數)，與 src/data/moves.ts 相同
SUPERS = os.path.join(ROOT, 'provide_data', 'Breakwater_Supers'); AREA = dict(rex=(11, 18), rin=(9, 21), victor=(19, 22), luna=(10, 27), diego=(11, 11))
def timeline(c, ix):
    """依界線切開跨階段的格，讓每一步都對應到正確階段"""
    a, n = AREA[c]; out = []
    for f in json.load(open(os.path.join(SUPERS, 'timing.json')))[c]['frames']:
        t, end = f['at'], f['at'] + f['ticks']
        while t < end: p, stop = ('s', a) if t < a else ('a', a + n) if t < a + n else ('r', end); e = min(end, stop); out.append(dict(f=ix(f['frame']), phase=p, ticks=e - t)); t = e
    return out
# REX 蒼雷穿波、RIN 碧潮輪：發射姿勢與補間格取自 Breakwater_Duo，步數以其 poses.json 為準；(招式, 起手, 有效)
DUO = os.path.join(ROOT, 'provide_data', 'Breakwater_Duo'); SHOOT = dict(rex=('special1', 9, 5), rin=('special2', 3, 10))
def duo(c):
    d = json.load(open(os.path.join(DUO, 'poses.json')))[c]
    for f in d['frames']:
        if not f['frame'].startswith('mid-'): continue      # 關鍵姿勢與 Breakwater_Specials_PNG 相同
        im = Image.open(os.path.join(DUO, f['file'])).convert('RGBA'); x = f['pivotX']
        if d['nativeFacing'] == 'left': im = im.transpose(Image.FLIP_LEFT_RIGHT); x = im.width - x
        yield f['frame'], im, (x, f['pivotY'])
def shoot(c, ix):
    k, s, a = SHOOT[c]; L = json.load(open(os.path.join(DUO, 'poses.json')))[c]['frames']
    return k, [dict(f=ix(f['frame']), phase='s' if f['at'] < s else 'a' if f['at'] < s + a else 'r', ticks=f['ticks']) for f in L]
# 摔技的起手、受身、倒地與起身：13 個姿勢取自摔技素材的展示檔（素材包沒有另附圖檔），各成一個單格動作 throw-<姿勢>，由 core/grapple.mjs 逐步指定
GRAPPLE = os.path.join(ROOT, 'provide_data', '1228', 'Breakwater_Throw', 'preview.html')
GRIPS = ('punch-load', 'punch-return', 'crouch', 'block', 'recoil', 'fall', 'down', 'mid-04', 'mid-05', 'mid-07', 'mid-08', 'mid-09', 'mid-11')
def grips(c):
    t = open(GRAPPLE, encoding='utf-8').read()
    for n in GRIPS:
        x, y, d, b = re.search(r'"' + c + n + r'":\[([\d.]+),([\d.]+),(-?1),"([^"]+)"', t).groups(); im = Image.open(io.BytesIO(base64.b64decode(b.split(',')[-1]))).convert('RGBA'); x = float(x)
        if d == '-1': im = im.transpose(Image.FLIP_LEFT_RIGHT); x = im.width - x
        yield n, im, (x, float(y))
# 角色專屬摔技：每人六張 throw-0～5，維持原圖解析度另成一頁。倍率以素材包的基準圖（0.33）換算，與其餘動作等高
SIGN = os.path.join(ROOT, 'provide_data', '1229', 'Breakwater_Signature_Throws'); SIGN_BASE = .33
parts.CLOTH.update({('rex', f'throw-{i}'): p for i, p in enumerate([
    [(0, 0), (480, 0), (480, 215), (235, 218), (228, 200), (150, 200), (142, 212), (95, 170), (0, 170)], [(0, 0), (300, 0), (300, 222), (213, 222), (205, 205), (150, 205), (128, 231), (75, 190), (0, 190)],
    [(0, 0), (320, 0), (320, 215), (205, 222), (197, 243), (165, 215), (90, 207), (45, 215), (0, 215)], [(0, 0), (300, 0), (300, 205), (270, 208), (190, 212), (180, 234), (120, 234), (0, 234)],
    [(0, 0), (410, 0), (410, 185), (300, 170), (262, 195), (240, 196), (160, 188), (140, 200), (105, 165), (0, 165)], [(0, 0), (460, 0), (460, 185), (345, 180), (320, 196), (283, 215), (255, 200), (245, 192), (205, 198), (185, 190), (140, 180), (0, 180)]])})
parts.CLOTH.update({('rin', f'throw-{i}'): p for i, p in enumerate([
    [(175, 85), (280, 85), (285, 180), (290, 250), (262, 253), (243, 212), (210, 268), (145, 245), (165, 205), (180, 180)], [(160, 95), (250, 95), (260, 180), (275, 245), (250, 255), (240, 215), (192, 266), (130, 245), (150, 205), (165, 180)],
    [(195, 105), (290, 105), (285, 180), (262, 215), (295, 235), (278, 262), (210, 290), (170, 283), (195, 235), (200, 200)], [(225, 145), (305, 145), (305, 245), (340, 285), (315, 300), (285, 262), (250, 315), (195, 300), (225, 262), (240, 200)],
    [(205, 85), (295, 85), (275, 205), (290, 232), (262, 238), (225, 282), (155, 260), (175, 225), (210, 195)], [(215, 85), (312, 85), (290, 200), (300, 222), (270, 232), (245, 225), (208, 262), (160, 250), (190, 215), (225, 190)]])})
parts.HAIR_Y.update({f'throw-{i}': y for i, y in enumerate((145, 135, 145, 235, 145, 155))})
parts.CLOTH.update({('kenji', 'throw-2'): [(180, 0), (300, 0), (300, 75), (255, 95), (225, 65), (180, 70)], ('kenji', 'throw-3'): [(180, 0), (300, 0), (300, 85), (240, 100), (225, 65), (180, 65)], ('kenji', 'throw-4'): [(318, 30), (430, 30), (430, 160), (370, 150), (345, 95), (318, 90)], ('kenji', 'throw-5'): [(240, 0), (360, 0), (360, 100), (290, 90), (265, 60), (240, 65)]})
parts.CLOTH.update({('victor', f'throw-{i}'): [(0, 0), (460, 0), (460, y), (0, y)] for i, y in enumerate((200, 200, 195, 275, 190, 170))})
def signature(c):
    d = json.load(open(os.path.join(SIGN, 'frames.json')))[c]
    for i in range(6):
        f = d[f'throw-{i}']; im = Image.open(os.path.join(SIGN, f['file'])).convert('RGBA'); x = f['pivotX']
        if f['nativeFacing'] == 'left': im = im.transpose(Image.FLIP_LEFT_RIGHT); x = im.width - x
        yield f'throw-{i}', im, (x, f['pivotY']), U * SIGN_BASE / f['scale']
def poses(c, left):
    piv = json.load(open(os.path.join(SUPERS, 'pivots.json')))[c]
    for n in MID:
        im = Image.open(os.path.join(SUPERS, 'poses', c, n + '.webp')).convert('RGBA'); x, y = piv[n]['x'], piv[n]['y']
        if left: im = im.transpose(Image.FLIP_LEFT_RIGHT); x = im.width - x
        yield n, im, (x, y)
def mids():
    t = open(NOVA, encoding='utf-8').read()
    for n in MID:
        x, y, b = re.search(r'"kenji' + n + r'":\[([\d.]+),([\d.]+),"([^"]+)"', t).groups(); yield n, Image.open(io.BytesIO(base64.b64decode(b.split(',')[-1]))).convert('RGBA'), (float(x), float(y))

def frames(c):
    man = json.load(open(os.path.join(PACK, c, 'specials.json'))); out = []
    for n, f in sorted(man['frames'].items(), key=lambda q: q[1]['index']):
        im = Image.open(os.path.join(PACK, c, f['file'])).convert('RGBA'); px = f['pivotX']
        if man['nativeFacing'] == 'left': im = im.transpose(Image.FLIP_LEFT_RIGHT); px = f['w'] - px
        out.append((n, im, (px, f['pivotY'])))
    for n, im, p in (mids() if c == 'kenji' else poses(c, man['nativeFacing'] == 'left')): man['frames'][n] = dict(index=len(out)); out.append((n, im, p))
    if c in SHOOT:
        for n, im, p in duo(c): man['frames'][n] = dict(index=len(out)); out.append((n, im, p))
    for n, im, p in grips(c): man['frames']['throw-' + n] = dict(index=len(out)); out.append((n, im, p))
    return man, out
def anims(c, man):
    ix = lambda n: man['frames'][n]['index']; A = {}
    for k in ('special1', 'special2', 'special3'):
        fr = [dict(f=ix(a['frame']), phase=p, ticks=a['ticks']) for a, p in zip(man['animations'][k], 'sar')]; e = LAND.get((c, k))
        if e: fr[-1]['ticks'] -= e; fr.append(dict(f=0, base='land', phase='r', ticks=e))
        A[f'{c}_{k}'] = dict(loop=False, exact=True, frames=fr, events=[dict(frame=1, type='active')])
    if c in AREA: fr = timeline(c, ix); A[f'{c}_super'] = dict(loop=False, exact=True, frames=fr, events=[dict(frame=[f['phase'] for f in fr].index('a'), type='active')])
    if c == 'kenji':
        for k, L in WAVE.items(): A[f'{c}_{k}'] = dict(loop=False, exact=True, frames=[dict(f=ix(n), phase=p, ticks=t) for n, p, t in L], events=[dict(frame=[p for _, p, _ in L].index('a'), type='active')])
    if c in SHOOT: k, fr = shoot(c, ix); A[f'{c}_{k}'] = dict(loop=False, exact=True, frames=fr, events=[dict(frame=[f['phase'] for f in fr].index('a'), type='active')])
    for n in GRIPS: A['throw-' + n] = dict(loop=False, frames=[dict(f=ix('throw-' + n), phase='-', ticks=1)], events=[])
    for i in range(6): A[f'throw-{i}'] = dict(loop=False, frames=[dict(f=len(man['frames']) + i, phase='-', ticks=1)], events=[])      # 接在必殺圖集之後的一頁
    A['win'] = dict(loop=False, frames=[dict(f=ix(a['frame']), phase='-', ticks=a['ticks']) for a in man['animations']['victory']], events=[])
    return A
def pack(sizes, S=2048):
    pos = [None] * len(sizes); x = y = 2; rh = 0
    for i in sorted(range(len(sizes)), key=lambda i: -sizes[i][1]):
        w, h = sizes[i]
        if x + w + 2 > S: x, y, rh = 2, y + rh + 2, 0
        pos[i] = (x, y); x += w + 2; rh = max(rh, h)
    return pos, (S, y + rh + 2)
def effects(c, man):
    """素材包特效維持原尺寸；弧光接在下方"""
    e = Image.open(os.path.join(PACK, c, 'effects.png')).convert('RGBA'); a = np.asarray(e).copy(); q = np.minimum(np.arange(512), 511 - np.arange(512)) / 28.; edge = np.clip(np.minimum(q[:, None], q[None]), 0, 1); a[..., 3] = (a[..., 3] * np.tile(edge, (2, 3))).round()      # 光暈碰到格邊會切齊，淡出 28 像素
    fx = json.load(open(os.path.join(ROOT, 'public', 'assets', 'fx', 'fx.json'))); src = Image.open(os.path.join(ROOT, 'public', 'assets', 'fx', 'fx.webp')).convert('RGBA'); F = {}
    for k, ix in man['fx']['animations'].items():
        s = 512 / dict(hit=84, superHit=122)[k]; F[k] = [dict(rect=[i % 3 * 512, i // 3 * 512, 512, 512], pivot=[256, 256], scale=s, ticks=t) for i, t in zip(ix, man['fx']['ticks'][k])]
    L = [(n, i, q) for n in ARCS[c] for i, q in enumerate(fx['frames'][n])]; pos, (W, H) = pack([q['rect'][2:] for *_, q in L], 1536); o = Image.new('RGBA', (1536, 1024 + H)); o.paste(Image.fromarray(a, 'RGBA'), (0, 0))
    for (n, i, q), (x, y) in zip(L, pos):
        rx, ry, w, h = q['rect']; im = src.crop((rx, ry, rx + w, ry + h))
        if c in ARC: b = np.asarray(im, float) / 255; b = np.dstack([tint(b[..., :3], np.ones(b.shape[:2]), *ARC[c], .12, .98), b[..., 3]]); im = Image.fromarray((b * 255).clip(0, 255).round().astype(np.uint8), 'RGBA')
        o.paste(im, (x, 1024 + y)); F.setdefault(n, []).append(dict(rect=[x, 1024 + y, w, h], pivot=q['pivot'], scale=fx['scale'], ticks=3))
    return o, F
def build(c):
    man, fr = frames(c); pos, size = pack([im.size for _, im, _ in fr]); tex = {}
    for pal in ('p1', 'p2'):
        o = Image.new('RGBA', size)
        for (n, im, _), p in zip(fr, pos): o.paste(im if pal == 'p1' else parts.alt(c, n, im), p)
        tex[pal] = f'{c}_{pal}.webp'; o.save(os.path.join(OUT, tex[pal]), quality=90, method=5, alpha_quality=95)
    sig = list(signature(c)); tpos, tsize = pack([im.size for _, im, *_ in sig], 1536); ttex = {}
    for pal in ('p1', 'p2'):
        o = Image.new('RGBA', tsize)
        for (n, im, *_), p in zip(sig, tpos): o.paste(im if pal == 'p1' else parts.alt(c, n, im), p)
        ttex[pal] = f'{c}_throw_{pal}.webp'; o.save(os.path.join(OUT, ttex[pal]), quality=92, method=5, alpha_quality=96)
    throws = dict(scale=round(sig[0][3], 4), textures=ttex, rects=[[*p, *im.size] for (_, im, *_), p in zip(sig, tpos)], pivots=[p for _, _, p, _ in sig])
    o, F = effects(c, man); o.save(os.path.join(OUT, f'{c}_fx.webp'), quality=88, method=5, alpha_quality=92)
    json.dump(dict(name=c, source='tools/art/painted/specials.py', scale=U, textures=tex, rects=[[*p, *im.size] for (_, im, _), p in zip(fr, pos)], pivots=[p for *_, p in fr], anims=anims(c, man), throws=throws, fxTexture=f'{c}_fx.webp', fx=F), open(os.path.join(OUT, c + '.json'), 'w'), ensure_ascii=False, separators=(',', ':')); print(c, size, o.size)
def sheet(d):
    for c in IDS:
        _, fr = frames(c); W = Image.new('RGB', (9 * 210, -(-len(fr) // 9) * 430), '#56708a')
        for j, (n, im, p) in enumerate(fr):
            for k, q in enumerate((im, parts.alt(c, n, im))): t = q.resize((int(q.width / 2), int(q.height / 2)), 1); W.paste(t, (j % 9 * 210 + 5, (j // 9 * 2 + k) * 215 + 210 - t.height), t)
        W.save(os.path.join(d, f'alt_{c}.png'))
if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    if sys.argv[1:2] == ['--sheet']: sheet(sys.argv[2])
    else:
        for c in sys.argv[1:] or IDS: build(c)
