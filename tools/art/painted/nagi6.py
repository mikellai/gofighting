"""NAGI 六鍵版：依 NAGI_Claude_Kit.zip 的 nagi_manifest.json 取圖，26 組動作 234 格與 11 組特效 99 格，共 333 格全部收進圖集。
輸出 public/assets/specials/nagi.json（普通技與方向技一頁、特殊技與超必殺一頁，每格各記倍率）、nagi_tide.webp（特效，每列一組、每格以定位點置中），
以及 src/data/nagiblades.ts：每個動作各階段的刀根與刀尖，單位與核心相同（腳底為原點、正 x 朝前），供武器判定使用。
各階段的格數依 src/data/nagi.ts 的步數排列；改了出招步數要同步調整 SEQ，tests/unit/nagiart.test.ts 會逐格核對。
用法：python3 tools/art/painted/nagi6.py"""
import io, json, os, sys, zipfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import label
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'art'))
import tide
ZIP, OUT = os.path.join(ROOT, 'provide_data', '0101', 'NAGI_Claude_Kit.zip'), os.path.join(ROOT, 'public', 'assets', 'specials')
BASE, OUT_PX = 2.847, 2.4      # 清單倍率為 1 時每邏輯單位的像素數（站姿對齊既有待機圖的 138.6）；圖集縮到每單位這麼多像素
# 刀根、刀尖的校正（該格取圖框內的像素）：清單初值偏離刀身的格，逐格放大核對後改寫；沒列出的沿用清單
BLADE = {('S1', 2): ((152, 133), (276, 84)), ('jump_hp', 2): ((193, 105), (294, 56)), ('CMD2', 7): ((207, 165), (321, 124)), ('CMD3', 7): ((216, 148), (336, 78)), ('S4', 7): ((192, 136), (326, 50)),
         ('CH', 7): ((217, 148), (312, 26)), ('S5', 2): ((191, 139), (323, 96)), ('S5', 6): ((194, 133), (326, 60)), ('S5', 8): ((171, 148), (284, 92))}
# 素材包人物的頭與身體畫得比待機圖大，且各組不一：HEAD 為各組頭部相對站中拳第一格的大小（以頭部影像比對量得，取可信格的中位數），
# FIX 為組內明顯偏離的格再乘的倍率；統一縮到 BODY（待機圖的頭部大小）。刀刃座標一併縮放
BODY = .96
HEAD = dict(CLASH=1.07, CMD1=1.06, CMD2=1.04, CMD3=1.02, CMD4=1.01, PARRY=1.02, RECOIL=1.04, crouch_hp=1, crouch_mk=1.03, crouch_mp=1.1, jump_hp=1.03, jump_mk=0.96, jump_mp=1.05, stand_hp=0.97, stand_mk=1.01, stand_mp=1, CH=1.12, S1=1.1, S2=1, S3=1.05, S4=1.03, S5=1.1, S6=1.05, SP1=1.03, SP2_A=1.02, SP2_B=0.95)
FIX = {('CLASH', 6): 1.04, ('CMD2', 0): 0.96, ('CMD2', 1): 0.95, ('CMD2', 6): 1.05, ('CMD3', 0): 0.96, ('CMD3', 3): 0.95, ('CMD4', 2): 1.04, ('CMD4', 8): 1.03, ('PARRY', 8): 1.03, ('RECOIL', 1): 0.96, ('crouch_hp', 6): 0.97, ('crouch_hp', 8): 0.96, ('crouch_mk', 0): 0.96, ('crouch_mk', 4): 1.03, ('crouch_mk', 5): 1.05, ('crouch_mp', 0): 0.96, ('jump_hp', 6): 1.05, ('jump_hp', 7): 1.05, ('jump_hp', 8): 1.09, ('jump_mk', 8): 1.03, ('stand_hp', 3): 0.93, ('stand_hp', 7): 1.03, ('CH', 6): 0.97, ('S1', 0): 0.97, ('S1', 8): 1.09, ('S2', 3): 0.95, ('S2', 4): 0.96, ('S3', 0): 0.97, ('S4', 0): 0.96, ('S5', 5): 1.03, ('SP1', 6): 1.06, ('SP1', 7): 1.04, ('SP2_A', 1): 1.04, ('SP2_B', 1): 0.97, ('SP2_B', 7): 1.04, ('SP2_B', 8): 1.06}
SIZE = lambda k, i: BODY / HEAD[k] / FIX.get((k, i), 1)
# 待機：原圖兩格頭身大小不同，輪播時會忽大忽小；改用同一張 breathe，只把腰以上壓低這麼多像素（原圖每單位約 2.8 像素），裙襬隨之收短
IDLE, IDLE_DIP, IDLE_TICKS = 'breathe', (0, 2, 4), ((0, 13), (1, 7), (2, 15), (1, 7))
# 空中格的定位點在身體中心：換算到腳底根節點時，身體中心離地的高度（邏輯單位）
LIFT = dict(jump_mp=56, jump_mk=63, jump_hp=62, S2=65, S3=67, S4=64, SP2_A=68, SP2_B=55)
seq = lambda *k: [f for f, n in k for _ in range(n)]
SEQ = {
    '5MP': ('stand_mp', [0, 1], [2, 3], [4, 5, 6, 7, 8]), '5MK': ('stand_mk', [0, 1, 2, 3], [4, 5], [6, 7, 8]), '5HP': ('stand_hp', [0, 1, 2, 3], [4, 5], [5, 5, 6, 7, 8]),
    '5LK': ('stand_mk', [2, 3], [4], [6, 7, 8]), '5HK': ('stand_mk', [0, 1, 2, 3, 3], [4, 5], [5, 6, 7, 8]),
    # 蹲姿橫斬與掃踢的前兩格仍是站姿，按下時已經蹲著，略過
    '2MP': ('crouch_mp', [2, 3, 4], [5, 6, 7], [8]), '2MK': ('crouch_mk', [2, 3], [4, 5], [6, 7, 8]), '2HP': ('crouch_hp', [0, 1, 2], [3, 4, 5, 6], [6, 7, 8]),
    '2LK': ('crouch_mk', [3], [4], [6, 7]), '2HK': ('crouch_mk', [2, 3, 3], [4, 5], [5, 6, 7, 8]),
    # 空中普通技略過起跳的第一格；落地前保留空中收勢
    'jMP': ('jump_mp', [1, 2], [3, 4], [5, 6]), 'jMK': ('jump_mk', [1, 2, 3, 4], [5, 6], [6]), 'jHP': ('jump_hp', [1, 2, 3, 4, 5], [6, 7], [7]),
    'jLK': ('jump_mk', [3, 4], [5], [6]), 'jHK': ('jump_mk', [1, 2, 3, 4, 4], [5, 6], [6]),
    'nagi_thrust': ('CMD1', [0, 1, 2], [3, 4], [5, 6, 7, 8]), 'nagi_crash': ('CMD2', [0, 1, 2, 3], [4, 5, 6], [6, 6, 7, 8]), 'nagi_ebb': ('CMD3', [0, 1, 2, 3], [4, 5], [6, 7, 8]), 'nagi_hilt': ('CMD4', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    'nagi_s1': ('S1', [0, 1, 2, 3, 4, 5], [6], [7, 8]),
    # 虛招：前三格與 S1 相同，第 4～6 格含揮刀姿勢，實戰不用
    'nagi_s5': ('S5', [('S1', 0), ('S1', 1), ('S1', 2)], [], [6, 7, 8]),
    # 收招逐步對應：下降、接地才播第 9 格
    **{f'nagi_s2_{v}': ('S2', [0, 1], a, seq((7, f), (8, l))) for v, (a, f, l) in dict(l=([2, 3, 4, 5], 14, 15), m=([2, 3, 4, 5, 6], 15, 17), h=([2, 3, 4, 5, 6], 17, 19), ex=([2, 3, 4, 5, 6], 17, 18)).items()},
    'nagi_s3': ('S3', [0, 1, 2, 3], [4, 5, 6], [7, 8]), 'nagi_s4': ('S4', [0, 1, 2, 3], [4, 5], [5, 6, 7, 8]), 'nagi_s6': ('S6', [0, 1, 2], [3, 4, 5], [6, 7, 8]),
    'nagi_ch': ('CH', seq((0, 5), (1, 5), (2, 7), (3, 7), (4, 7), (5, 8), (4, 7), (5, 7), (6, 7)), [], [6, 7, 8]),
    'nagi_parry': ('PARRY', [0, 1, 2], [3, 4, 5], [6, 7, 8]), 'nagi_parry_ok': ('PARRY', [], [], [5, 6, 7]), 'nagi_recoil': ('RECOIL', [], [], list(range(9))), 'nagi_clash': ('CLASH', [], [], list(range(9))),
    'nagi_sp1': ('SP1', [0, 1, 1], seq((2, 6), (3, 9), (4, 13), (5, 10), (6, 5), (7, 9)), [7, 7, 8]),
    'nagi_sp2': ('SP2_A', [0, 0, 0, 1], [2, 3], [3, 3, 0]),
}
WIND = ('nagi_sp1', 'nagi_sp2')      # 開場停頓也算進起手
RUSH = dict(nagi_sp2_rush=[('SP2_A', i) for i in range(9)] + [('SP2_B', i) for i in range(9)])
# 收進圖集但沒有排進動作的格：規格指定的美術備選（S5 第 4～6 格）、已在蹲姿或空中時略過的站姿與落地姿勢
SPARE = {('S5', i) for i in range(6)} | {('crouch_mp', 0), ('crouch_mp', 1), ('crouch_mk', 0), ('crouch_mk', 1), ('jump_mp', 0), ('jump_mp', 7), ('jump_mp', 8), ('jump_mk', 0), ('jump_mk', 7), ('jump_mk', 8), ('jump_hp', 0), ('jump_hp', 8)}
PAGE1 = ('idle', 'stand_', 'crouch_', 'jump_', 'CMD', 'PARRY', 'RECOIL', 'CLASH')
FX, FX_CELL = [f'FX{i:02}' for i in range(1, 12)], 300
def pack(sizes, S=4096):
    pos = [None] * len(sizes); x = y = 2; rh = 0; W = 0
    for i in sorted(range(len(sizes)), key=lambda i: -sizes[i][1]):
        w, h = sizes[i]
        if x + w + 2 > S: x, y, rh = 2, y + rh + 2, 0
        pos[i] = (x, y); x += w + 2; rh = max(rh, h); W = max(W, x)
    return pos, (W, y + rh + 2)
def load():
    out, fx, box = {}, {}, {}
    with zipfile.ZipFile(ZIP) as z:
        names = {os.path.basename(n): n for n in z.namelist()}
        for q in json.loads(z.read(names['nagi_manifest.json'])):
            im = Image.open(io.BytesIO(z.read(names[os.path.basename(q['file'])]))).convert('RGBA'); k = q['id']; u = q['scale'] / BASE; assert q['sourceFacing'] == 'right' and len(q['frames']) == 9
            cut = lambda f: im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
            if q['type'] == 'effect':
                g = FX.index(k); B = 2 * int(np.ceil(max(max(f['pivotX'], f['w'] - f['pivotX'], f['pivotY'], f['h'] - f['pivotY']) for f in q['frames']))) + 4; box[k] = round(B * u, 1)
                for i, f in enumerate(q['frames']):
                    o = Image.new('RGBA', (B, B)); o.paste(cut(f), (round(B / 2 - f['pivotX']), round(B / 2 - f['pivotY']))); fx[g, i] = o.resize((FX_CELL, FX_CELL), Image.LANCZOS)
                continue
            for i, f in enumerate(q['frames']):
                u = q['scale'] / BASE * SIZE(k, i); a = np.asarray(cut(f)).copy(); a[a[..., 3] < 6] = 0
                L, n = label(a[..., 3] > 0); cnt = np.bincount(L.ravel(), minlength=n + 1)      # 相鄰格掉進來、貼著邊緣的小碎片
                for j in (set(L[0]) | set(L[-1]) | set(L[:, 0]) | set(L[:, -1])) - {0}:
                    if cnt[j] < 260: a[L == j] = 0
                ys, xs = np.where(a[..., 3] > 0); x0, y0 = int(xs.min()), int(ys.min()); up = LIFT[k] * SIZE(k, i) if f['anchor'] == 'air' else 0; s = u * OUT_PX
                p = None
                if f['bladeVisible']: b, t = BLADE.get((k, i), [(f[n]['x'], f[n]['y']) for n in ('bladeStart', 'bladeTip')]); p = [round(v, 1) for x, y in (b, t) for v in ((x - f['pivotX']) * u, (y - f['pivotY']) * u - up)]
                c = Image.fromarray(a[y0:ys.max() + 1, x0:xs.max() + 1], 'RGBA'); c = c.resize([max(1, round(n * s)) for n in c.size], Image.LANCZOS)
                out[k, i] = c, (round((f['pivotX'] - x0) * s, 1), round((f['pivotY'] - y0) * s + up * OUT_PX, 1)), p
    return out, fx, box
def idle():
    """待機三格：(圖, 定位點) 依配色分開，保留原圖解析度"""
    d = os.path.join(ROOT, 'public', 'assets', 'tide', 'nagi'); f = json.load(open(os.path.join(d, 'motion.json')))['frames'][IDLE]; out = {}
    for p, sfx in (('p1', ''), ('p2', '_p2')):
        a = np.asarray(Image.open(os.path.join(d, f"atlas{f['page']}{sfx}.webp")).convert('RGBA'))[f['y']:f['y'] + f['h'], f['x']:f['x'] + f['w']].astype(float); H = f['h']; a[..., :3] *= a[..., 3:] / 255
        for n, dip in enumerate(IDLE_DIP):
            y = np.arange(H, dtype=float); t = np.clip((H * .86 - y) / (H * .4), 0, 1); src = np.clip(y - dip * t * t * (3 - 2 * t), 0, H - 1)      # 靴子不動、腰以上整段下移
            j = np.floor(src).astype(int); w = (src - j)[:, None, None]; b = a[j] * (1 - w) + a[np.minimum(j + 1, H - 1)] * w; b[y < dip * .999] = 0
            b[..., :3] = np.where(b[..., 3:] > 0, b[..., :3] * 255 / np.maximum(b[..., 3:], 1), 0); out[p, n] = Image.fromarray(np.clip(b + .5, 0, 255).astype(np.uint8), 'RGBA')
    return out, (f['pivotX'], f['pivotY']), f['scale'] * 1.05      # 1.05 = src/services/tide.ts 的 TIDE_SIZE
def _alt(im): return tide.recolor(im, tide.CLOTH['nagi'])
def _save(q): im, path = q; im.save(path, quality=90, method=5, alpha_quality=95)
def _page(src, use, pos, size): o = Image.new('RGBA', size); [o.paste(src[u], p) for u, p in zip(use, pos)]; return o
def build():
    src, fx, box = load(); assert len(src) == 234 and len(fx) == 99
    cel = lambda k, i: i if isinstance(i, tuple) else (k, i)
    used = {cel(k, i) for k, *p in SEQ.values() for l in p for i in l} | {u for l in RUSH.values() for u in l}; assert used | SPARE == set(src) and not used & SPARE, (set(src) - used - SPARE, used & SPARE)
    rest, foot, big = idle(); src.update({('idle', n): (rest['p1', n], foot, None) for n in range(len(IDLE_DIP))})
    first = lambda u: u[0].startswith(PAGE1); use = sorted((u for u in src if first(u))) + sorted(u for u in src if not first(u)); cut = sum(map(first, use)); ix = {u: j for j, u in enumerate(use)}
    sheet = Image.new('RGBA', (FX_CELL * 9, FX_CELL * len(FX))); [sheet.paste(im, (i * FX_CELL, g * FX_CELL)) for (g, i), im in fx.items()]
    jobs, pages = [(sheet, os.path.join(OUT, 'nagi_tide.webp'))], []
    with ProcessPoolExecutor(6) as ex:
        p2 = dict(zip(use, ex.map(_alt, [src[u][0] for u in use], chunksize=6))); p2.update({('idle', n): rest['p2', n] for n in range(len(IDLE_DIP))})
        for n, part in (('', use[:cut]), ('_arts', use[cut:])):
            pos, size = pack([src[u][0].size for u in part]); assert max(size) <= 4096, size; tex = {p: f'nagi{n}_{p}.webp' for p in ('p1', 'p2')}; print(tex['p1'], size, len(part))
            jobs += [(_page({u: src[u][0] for u in part}, part, pos, size), os.path.join(OUT, tex['p1'])), (_page(p2, part, pos, size), os.path.join(OUT, tex['p2']))]
            pages.append(dict(scale=OUT_PX, scales=[round(big if u[0] == 'idle' else 1 / OUT_PX, 6) for u in part], ids=[f'{k}-{i}' for k, i in part], textures=tex, rects=[[*p, *src[u][0].size] for u, p in zip(part, pos)], pivots=[src[u][1] for u in part]))
        list(ex.map(_save, jobs))
    A = {n: dict(loop=False, **(dict(wind=True) if n in WIND else {}), frames=[dict(f=ix[cel(k, i)], phase=ph, ticks=3) for ph, l in zip('sar', p) for i in l], events=[]) for n, (k, *p) in SEQ.items()}
    for n, l in RUSH.items(): A[n] = dict(loop=False, frames=[dict(f=ix[u], phase='r', ticks=1) for u in l], events=[])
    A['idle'] = dict(loop=True, exact=True, frames=[dict(f=ix['idle', n], phase='-', ticks=t) for n, t in IDLE_TICKS], events=[])
    main, arts = pages
    json.dump(dict(name='nagi', source='tools/art/painted/nagi6.py', **main, anims=A, arts=arts, fxTexture='', fx={}, fxBox=box, spare=sorted(f'{k}-{i}' for k, i in SPARE)), open(os.path.join(OUT, 'nagi.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    js = lambda l: '[' + ', '.join('null' if p is None else '[' + ', '.join(f'{v:g}' for v in p) + ']' for p in l) + ']'
    T = {n: [[src[cel(k, i)][2] for i in l] for l in p] for n, (k, *p) in SEQ.items()}; T.update({n: [[], [], [src[u][2] for u in l]] for n, l in RUSH.items()})
    with open(os.path.join(ROOT, 'src', 'data', 'nagiblades.ts'), 'w') as f:
        f.write("import type { BladeTrack } from '../core/types';\n\n/** 由 tools/art/painted/nagi6.py 產生，請勿手改。每個動作依起手、有效、收招列出各格的 [刀根x, 刀根y, 刀尖x, 刀尖y]：腳底為原點、正 x 朝前、正 y 朝下；null 為看不到刀身 */\nexport const NAGI_BLADES: Readonly<Record<string, BladeTrack>> = {\n")
        for n, (s, a, r) in T.items(): f.write(f"  {n if n.isidentifier() else repr(n)}: {{ s: {js(s)}, a: {js(a)}, r: {js(r)} }},\n")
        f.write('};\n')
    print('fx', box)
if __name__ == '__main__': build()
