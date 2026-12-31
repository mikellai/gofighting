"""手繪動作圖的接點與切割範圍。座標為原圖像素，RIN 先左右鏡像成面向右。
belt 腰帶中心與傾角；UP／LOW 以腰帶分開上下半身；其餘為手臂、踢腿與支撐腿的關節。"""
import json, os
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, label, map_coordinates
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..', '..'); SRC = os.path.join(ROOT, 'provide_data', 'Breakwater_Fighters_demo')
REX = dict(
    belt={'idle-a': (147, 168, 0), 'idle-b': (135, 168, 0), 'crouch': (133, 166, 0), 'punch-extend': (172, 163, 0), 'punch-return': (150, 167, 0), 'punch-load': (150, 165, 0), 'kick-extend': (110, 145, -30), 'kick-load': (100, 149, -25), 'airborne': (90, 148, -8), 'recoil': (146, 151, -4), 'block': (147, 160, 0), 'jump-start': (135, 148, -3)},
    up={'punch-extend': [(0, 0), (407, 0), (407, 130), (228, 175), (215, 175), (203, 156), (138, 156), (128, 175), (90, 165), (0, 150)],
        'block': [(0, 0), (290, 0), (290, 150), (185, 170), (178, 153), (118, 153), (112, 170), (60, 160), (0, 150)],
        'recoil': [(0, 0), (242, 0), (242, 150), (170, 155), (166, 142), (112, 146), (108, 185), (60, 185), (0, 150)],
        'jump-start': [(0, 0), (233, 0), (233, 60), (190, 110), (165, 140), (112, 146), (95, 157), (70, 160), (0, 160)],
        'punch-return': [(0, 0), (344, 0), (344, 150), (192, 180), (183, 160), (120, 160), (113, 183), (60, 170), (0, 150)]},
    low={'crouch': [(60, 175), (108, 172), (108, 157), (158, 155), (170, 150), (267, 140), (267, 308), (0, 308), (0, 215)],
         'airborne': [(40, 168), (58, 160), (58, 142), (105, 139), (125, 133), (203, 110), (203, 310), (0, 310), (0, 185)],
         'kick-load': [(70, 188), (72, 157), (118, 134), (130, 125), (212, 90), (212, 402), (50, 402), (50, 190)],
         'idle-a': [(70, 178), (118, 178), (121, 160), (172, 160), (178, 175), (270, 175), (270, 400), (0, 400), (0, 180)],
         'idle-b': [(60, 180), (110, 178), (112, 160), (160, 160), (166, 178), (281, 178), (281, 374), (0, 374), (0, 185)]},
    leg=[(138, 122), (290, 85), (376, 75), (376, 132), (290, 132), (152, 190), (140, 185), (128, 158)], legcut=[(158, 113), (376, 68), (376, 138), (290, 138), (156, 194)], hip=(135, 155), ankle=(288, 112), knee=(98, 255),
    crouchcut=[(152, 138), (268, 138), (268, 309), (170, 309), (170, 222), (150, 216)], crouchhip=(143, 186),
    arm=[(236, 48), (407, 48), (407, 112), (236, 108)], armcut=[(250, 40), (407, 40), (407, 120), (250, 120)], shoulder=(242, 80), wrist=(343, 80))
RIN = dict(
    belt={'idle-a': (168, 155, 0), 'idle-b': (163, 156, 0), 'crouch': (138, 151, 0), 'punch-extend': (183, 153, 0), 'punch-return': (163, 157, 0), 'punch-load': (163, 157, 0), 'kick-extend': (165, 138, -25), 'kick-load': (162, 140, -25), 'airborne': (130, 163, -8), 'recoil': (185, 139, -4), 'block': (160, 153, 0), 'jump-start': (110, 139, 3)},
    up={'punch-extend': [(0, 0), (368, 0), (368, 110), (212, 154), (158, 154), (135, 150), (0, 112)],
        'block': [(0, 0), (286, 0), (286, 110), (187, 154), (135, 154), (110, 132), (0, 118)],
        'recoil': [(0, 0), (337, 0), (337, 165), (215, 150), (208, 139), (165, 139), (178, 170), (174, 187), (135, 182), (115, 142), (0, 150)],
        'jump-start': [(0, 0), (240, 0), (240, 60), (185, 122), (130, 141), (88, 139), (75, 140), (20, 134), (0, 112)],
        'punch-return': [(0, 0), (317, 0), (317, 122), (188, 158), (140, 158), (120, 148), (0, 122)]},
    low={'crouch': [(0, 130), (105, 130), (116, 149), (162, 149), (175, 147), (285, 140), (285, 302), (0, 302)],
         'airborne': [(0, 155), (80, 158), (112, 161), (150, 157), (175, 147), (248, 125), (248, 291), (0, 291)],
         'kick-load': [(0, 168), (120, 163), (143, 147), (178, 131), (195, 120), (263, 95), (263, 395), (0, 395)],
         'idle-a': [(0, 150), (125, 150), (142, 153), (192, 153), (200, 163), (295, 163), (295, 392), (0, 392)],
         'idle-b': [(0, 150), (125, 150), (138, 154), (188, 154), (200, 163), (297, 163), (297, 365), (0, 365)]},
    leg=[(204, 122), (320, 95), (404, 92), (404, 138), (330, 158), (212, 196), (198, 188), (190, 150)], legcut=[(224, 108), (404, 82), (404, 165), (218, 202)], hip=(198, 158), ankle=(333, 118), knee=(178, 252),
    crouchcut=[(188, 138), (285, 138), (285, 303), (205, 303), (205, 228), (180, 220)], crouchhip=(172, 184),
    arm=[(212, 68), (368, 68), (368, 106), (212, 108)], armcut=[(232, 60), (368, 60), (368, 114), (232, 114)], shoulder=(222, 88), wrist=(306, 86),
    tie={'idle-a': (158, 26), 'idle-b': (160, 28), 'stride': (158, 26), 'pass': (155, 26), 'crouch': (166, 26), 'punch-load': (175, 26), 'punch-extend': (197, 26), 'punch-return': (168, 26), 'kick-load': (136, 24), 'kick-extend': (130, 24), 'kick-return': (150, 24), 'airborne': (148, 36), 'landing': (165, 26), 'block': (152, 26)})
DATA = {'rex': REX, 'rin': RIN}; PACK = os.path.join(ROOT, 'provide_data', 'Breakwater_Fighters_Expansion')
from roster import BELT, data
_rm = json.load(open(os.path.join(SRC, 'rex', 'moves.json')))['frames']
for _c in BELT: DATA[_c] = data(_c, PACK, REX, _rm)
src = lambda c: PACK if c in BELT else SRC

def hsv(rgb):
    m = rgb.max(-1); d = m - rgb.min(-1); r, g, b = np.moveaxis(rgb, -1, 0); e = np.maximum(d, 1e-6)
    h = np.where(m == r, (g - b) / e % 6, np.where(m == g, (b - r) / e + 2, (r - g) / e + 4)) * 60; return h, d / np.maximum(m, 1e-6), m
def near(h, c, w, s=8): return np.clip((w - np.abs((h - c + 180) % 360 - 180)) / s + .5, 0, 1)
def tint(rgb, w, dark, mid, light, lo=0., hi=1.):
    """以亮度重新上色，保留明暗與筆觸"""
    y = np.clip(((rgb @ (.3, .59, .11)) - lo) / (hi - lo), 0, 1)[..., None]; a, b, c = (np.array(q, float) / 255 for q in (dark, mid, light)); n = np.where(y < .5, a + (b - a) * y * 2, b + (c - b) * (y * 2 - 1))
    w = w[..., None]; return rgb * (1 - w) + n * w
# 高過腰帶的大腿範圍（換色時算褲子）
THIGH = dict(rex={'crouch': [(158, 142), (268, 142), (268, 309), (158, 309)], 'kick-load': [(130, 128), (213, 85), (213, 250), (130, 250)], 'kick-extend': [(134, 124), (376, 60), (376, 200), (134, 200)], 'kick-return': [(120, 138), (217, 128), (217, 270), (120, 270)], 'airborne': [(112, 137), (204, 110), (204, 250), (112, 250)], 'fall': [(172, 126), (367, 100), (367, 318), (172, 318)]},
             rin={'kick-load': [(186, 128), (264, 90), (264, 250), (186, 250)], 'kick-extend': [(214, 118), (405, 80), (405, 200), (214, 200)], 'kick-return': [(186, 132), (270, 120), (270, 270), (186, 270)], 'airborne': [(152, 146), (249, 126), (249, 250), (152, 250)]})
HUE = {}       # (角色, 圖名) → 色相修正；補間格的布料比關鍵姿勢偏紫，不修正會被當成頭髮
HEAD = {}      # (角色, 圖名) → 頭髮中心；拳頭高過頭頂的圖需要指定
# 專屬摔技圖（解析度與其他圖不同，直接指定衣物範圍）：REX 外套、RIN 上衣、KENJI 頭髮、VICTOR 背心
CLOTH = {}
HAIR_Y = {}    # RIN 頭髮下緣
def region(key, size):
    m = Image.new('L', size); ImageDraw.Draw(m).polygon(CLOTH[key], fill=255); return gaussian_filter(np.asarray(m, float) / 255, .6)
def split(h, w, cut, sig=3.):
    """相近布料依色相分區，取鄰域平均避免雜點"""
    f = gaussian_filter((h < cut) * w, sig) / np.maximum(gaussian_filter(w, sig), 1e-4); return np.clip((f - .5) / .12 + .5, 0, 1)
def alt4(char, name, im):
    """追加角色的 P2 配色：只換衣物，膚色、頭髮與夕陽輪廓光維持原色"""
    a = np.asarray(im, float) / 255; rgb = a[..., :3].copy(); h, s, v = hsv(rgb); H, W = v.shape; yy, xx = np.mgrid[:H, :W]; op = a[..., 3] > .5; soft = lambda m: gaussian_filter(m.astype(float), .6)
    ys, xs = np.where(op)      # 頭部中心：站姿在最上方，倒地在最左方
    if name == 'down': hx, hy = xs.min() + 38, H * .5
    else: t = ys < ys.min() + 14; hx, hy = xs[t].mean(), ys.min() + (32 if char == 'kenji' else 38)
    hx, hy = HEAD.get((char, name), (hx, hy))
    head = np.hypot(xx - hx, yy - hy) < (36 if char == 'kenji' else 50); red = near(h, 354, 13) * np.clip((s - .62) / .1, 0, 1); cloth = region((char, name), (W, H)) if (char, name) in CLOTH else None
    if char == 'kenji' and cloth is not None: head = cloth > .5
    if char == 'kenji' and name.startswith('art-'):      # 六鍵招式圖：電弧與光球維持原色，不當成道服
        seed = (h > 158) & (h < 232) & (s > .34) & (v > .5) & op; glow = np.clip((gaussian_filter(seed.astype(float), 4) - .22) / .2, 0, 1) * np.clip((v - .62) / .16, 0, 1); keep_rgb = rgb.copy()
        # 電光的白色核心：與光暈相連的近白像素
        L, n = label((v > .86) & ((s < .07) | ((h > 165) & (h < 238))) & op); hit = np.bincount(L.ravel(), (glow > .5).ravel(), n + 1); size = np.bincount(L.ravel(), minlength=n + 1); ok = (hit > size * .25) & (size > 6); ok[0] = False; glow = np.maximum(glow, soft(ok[L])) * (1 - red)
        # 舉手或俯身時最高點不是頭：改用最上方的一大塊深色頭髮定位
        L, n = label((v < .3) & op); size = np.bincount(L.ravel(), minlength=n + 1); top = [(ys_.mean(), xs_.mean(), ys_.min()) for i in range(1, n + 1) if size[i] > 320 for ys_, xs_ in [np.where(L == i)]]
        if top: cy, cx, ty = min(top); head = np.hypot(xx - cx, yy - (ty + 30)) < 36
    else: glow = None
    if char == 'kenji':        # 深藍道服、藍色綁帶、紅腰帶
        m = ((s < .34) & (v > .34) & op & ~head) | ((s < .22) & (v > .2) & op & ~head & near(h, 300, 70).astype(bool)); L, n = label(m); size = np.bincount(L.ravel()); keep = (size > 60); keep[0] = False; w = soft(keep[L])
        belt = (v < .36) & op & ~head & (s < .45); L, n = label(belt); size = np.bincount(L.ravel()); keep = size > 260; keep[0] = False
        out = tint(rgb, w, (8, 12, 34), (38, 54, 108), (116, 146, 206), .34, .98); out = tint(out, soft(keep[L]), (34, 4, 8), (150, 26, 32), (232, 96, 78), .02, .42); out = tint(out, red, (6, 16, 40), (24, 96, 178), (142, 214, 255), .03, .55)
    elif char == 'victor':     # 沙漠迷彩改為藍灰都市迷彩
        w = near(h, 72, 26, 10) * np.clip((s - .2) / .1, 0, 1) * np.clip((.62 - v) / .08, 0, 1)
        if cloth is not None: w = np.maximum(w, cloth * near(h, 66, 26, 10) * np.clip((s - .2) / .1, 0, 1) * np.clip((.62 - v) / .08, 0, 1))
        out = tint(rgb, w, (10, 14, 26), (72, 88, 116), (190, 204, 222), .02, .5)
    elif char == 'luna':       # 緋紅外套與條紋
        w = near(h, 42, 13, 6) * np.clip((s - .72) / .08, 0, 1) * np.clip((v - .3) / .1, 0, 1) * (1 - soft(head & ((yy < ys.min() + 58) | (name in ('recoil', 'fall', 'down'))) & ((s < .86) | (yy < ys.min() + 40)))); out = tint(rgb, w, (40, 2, 16), (176, 22, 50), (246, 116, 104), .26, .88)
    else:                      # 藍色拳褲、臂繩與護踝
        out = tint(rgb, red, (4, 10, 44), (22, 74, 190), (138, 204, 255), .02, .5)
    if glow is not None: out = out * (1 - glow[..., None]) + keep_rgb * glow[..., None]
    o = np.dstack([out, a[..., 3]]); return Image.fromarray((o * 255).clip(0, 255).round().astype(np.uint8), 'RGBA')
def alt(char, name, im):
    """P2 配色；膚色、綁帶與夕陽輪廓光維持原色"""
    if char in BELT: return alt4(char, name, im)
    a = np.asarray(im, float) / 255; rgb = a[..., :3].copy(); h, s, v = hsv(rgb); h = np.where((h > 240) & (h < 335), h - HUE.get((char, name), 0), h); H, W = v.shape; yy, xx = np.mgrid[:H, :W]; op = a[..., 3] > .5; q = THIGH[char].get(name); pants = np.zeros((H, W))
    if q: m = Image.new('L', (W, H)); ImageDraw.Draw(m).polygon(q, fill=255); pants = gaussian_filter(np.asarray(m, float) / 255, .6)
    soft = lambda m: gaussian_filter(m.astype(float), .6)
    if char == 'rex':
        cool = near(h, 258, 55) * np.clip((s - .1) / .06, 0, 1); hair = cool * (v > .3) * op
        L, n = label(hair > .4); ys, xs = np.where(op & (hair > .4)); k = np.argmin(ys + (xs * 3 if name in ('down',) else 0)) if (char, name) not in HEAD else np.argmin(np.hypot(xs - HEAD[char, name][0], ys - HEAD[char, name][1])); near_ = np.hypot(yy - ys[k], xx - xs[k]) < (95 if name in ('down', 'fall', 'recoil') else 75)
        ids = [i for i in range(1, n + 1) if ((L == i) & near_ & (np.hypot(yy - ys[k], xx - xs[k]) < 60)).sum() > 25]; hm = soft(np.isin(L, ids) & near_)
        glove = near(h, 357, 14) * np.clip((s - .72) / .08, 0, 1) * (v > .25); dark = cool * np.clip((.42 - v) / .06, 0, 1) * (1 - hm); b = DATA['rex']['belt'].get(name); line = b[1] if b else {'stride': 168, 'pass': 178, 'kick-return': 150, 'landing': 158}.get(name, 150)
        ang = np.radians(b[2] if b else {'fall': 25}.get(name, 0)); cx, cy = (b[0], b[1]) if b else {'fall': (145, 130), 'down': (190, 40)}.get(name, (W / 2, line)); t = (yy - cy) * np.cos(ang) - (xx - cx) * np.sin(ang); up = (t < 0) if name != 'down' else xx < cx; hem = (t < 26) & (np.abs(xx - cx) > 26) & (name != 'down')
        J = np.maximum(soft(up), soft(hem) * split(h, dark * (v > .1), 270, 4.)) * (1 - pants)
        if (char, name) in CLOTH: J = region((char, name), (W, H))
        out = tint(rgb, dark * J, (30, 8, 16), (112, 26, 38), (196, 84, 76), .02, .42); out = tint(out, dark * (1 - J), (18, 20, 12), (74, 78, 46), (142, 142, 92), .02, .42)
        out = tint(out, hm, (92, 48, 16), (222, 164, 62), (255, 240, 178), .25, .92); out = tint(out, glove, (8, 14, 48), (30, 66, 164), (150, 200, 255), .03, .55)
    else:
        hair = near(h, 292, 32, 8) * np.clip((s - .4) / .1, 0, 1); b = RIN['belt'].get(name); line = b[1] if b else {'landing': 150, 'kick-return': 142}.get(name, 158); reg = (yy < line - 8) if name not in ('down', 'fall', 'recoil') else (xx < 130 if name == 'down' else xx < 115 if name == 'fall' else yy < 125)
        hm = hair * soft(reg) * (1 - pants * (name.startswith('s') or name in ('mid-05', 'mid-08')) * (name != 'stride')); own = region((char, name), (W, H)) if (char, name) in CLOTH else None
        if own is not None: hm = hair * (1 - own) * (yy < HAIR_Y[name])
        teal = near(h, 174, 22) * np.clip((s - .35) / .1, 0, 1); blue = near(h, 246, 28, 10) * np.clip((s - .3) / .1, 0, 1) * (1 - hm); wrap = near(h, 224, 12) * np.clip((s - .6) / .1, 0, 1)
        top = soft((yy < line + 60) if name not in ('down',) else xx < 260); body = soft(yy < line if name not in ('down', 'fall') else xx < 292 if name == 'down' else (xx < 165) & (yy < 135)); navy = np.maximum(body, split(h, blue * (v > .12) * (1 - wrap), 253 if name in ('landing', 'fall', 'recoil', 'jump-start') else 249) * top) * (1 - pants) * (1 - wrap)
        if own is not None: navy = own * (1 - wrap)
        out = tint(rgb, blue * (1 - navy), (18, 14, 18), (66, 56, 60), (132, 116, 112), .02, .35); out = tint(out, blue * navy, (44, 8, 20), (136, 30, 48), (214, 92, 88), .04, .4); out = tint(out, wrap * (1 - hm), (40, 14, 10), (142, 52, 28), (236, 142, 84), .05, .5)
        out = tint(out, teal, (84, 44, 8), (214, 150, 40), (255, 232, 140), .15, .75); out = tint(out, hm, (6, 34, 44), (22, 124, 130), (142, 240, 214), .05, .5)
    o = np.dstack([out, a[..., 3]]); return Image.fromarray((o * 255).clip(0, 255).round().astype(np.uint8), 'RGBA')

class Char:
    def __init__(s, c):
        s.c = c; s.d = DATA[c]; s.man = json.load(open(os.path.join(src(c), c, 'moves.json')))['frames']; s.im = {}; s.pivot = {}; s._m = {}; s._c = {}
        for n, f in s.man.items():
            im = Image.open(os.path.join(src(c), c, f['file'])).convert('RGBA'); s.pivot[n] = (f['pivotX'], f['pivotY'])
            if c == 'rin': im = im.transpose(Image.FLIP_LEFT_RIGHT); s.pivot[n] = (f['w'] - f['pivotX'], f['pivotY'])
            s.im[n] = im
    def mask(s, size, poly):
        k = (size, tuple(poly))
        if k not in s._m: m = Image.new('L', (size[0] * 4, size[1] * 4)); ImageDraw.Draw(m).polygon([(x * 4, y * 4) for x, y in poly], fill=255); s._m[k] = np.asarray(m.resize(size, Image.BOX), float) / 255
        return s._m[k]
    def sway(s, n, ph):
        """馬尾與腰帶飄動：離綁點越遠擺幅越大"""
        if ph is None or 'tie' not in s.d or n not in s.d['tie']: return s.im[n]
        k = ('sway', n, round(ph, 3))
        if k in s._c: return s._c[k]
        a = np.asarray(s.im[n], float); H, W = a.shape[:2]; yy, xx = np.mgrid[:H, :W].astype(float); tx, _ = s.d['tie'][n]; b = s.d['belt'].get(n, (150, 158, 0)); w = lambda d, L: np.clip(d / L, 0, 1) ** 1.3
        dh = tx - 18 - xx; lim = 78 if n == 'airborne' else 104; f = np.clip((lim - yy) / 14, 0, 1); dy = 7 * w(dh, 120) * f * np.sin(ph * 2 * np.pi - np.maximum(dh, 0) * .028); ds = b[0] - 34 - xx; g = np.clip((yy - b[1] + 12) / 10, 0, 1) * np.clip((b[1] + 105 - yy) / 12, 0, 1); dy += 5 * w(ds, 80) * g * np.sin(ph * 2 * np.pi + 1.2 - np.maximum(ds, 0) * .04)
        a[..., :3] *= a[..., 3:] / 255; o = np.dstack([map_coordinates(a[..., i], [yy + dy, xx], order=3, mode='constant') for i in range(4)]).clip(0, 255); al = np.maximum(o[..., 3:], 1e-3); o[..., :3] = np.where(o[..., 3:] > 1, o[..., :3] * 255 / al, 0); r = Image.fromarray(o.clip(0, 255).round().astype(np.uint8), 'RGBA'); s._c[k] = r; return r
    def part(s, n, ph=None, keep=None, drop=None):
        k = (n, ph, tuple(keep or ()), tuple(drop or ()))
        if k not in s._c:
            im = s.sway(n, ph); a = np.asarray(im).copy(); m = np.ones(a.shape[:2])
            if keep: m = m * s.mask(im.size, keep)
            if drop: m = m * (1 - s.mask(im.size, drop))
            a[..., 3] = (a[..., 3] * m).round(); s._c[k] = Image.fromarray(a, 'RGBA')
        return s._c[k]
