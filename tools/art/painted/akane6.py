"""AKANE 六鍵版：依 AKANE_Full.zip 的 akane_manifest.json、bird_manifest.json 取圖，30 組角色 270 格、14 組特效 126 格與 12 組飛鷹 108 格，共 504 格全部收進圖集。
輸出 public/assets/specials/akane.json（普通技與方向技一頁、特殊技與超必殺一頁，每格各記倍率）、akane_feather.webp（特效）、akane_hawk_{p1,p2}.webp（飛鷹）；
特效與飛鷹每列一組、每格以定位點置中。另外輸出 src/data/akaneblades.ts：刀根與刀尖、抓鳥的手腕、柄尾，以及飛鷹每格的爪與攻擊中心，單位與核心相同，供判定與抓取使用。
各階段的格數依 src/data/akane.ts 的步數排列；改了出招步數要同步調整 SEQ，tests/unit/akaneart.test.ts 會逐格核對。
用法：python3 tools/art/painted/akane6.py"""
import io, json, os, sys, zipfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import label
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'tools', 'art'))
import tide
ZIP, OUT = os.path.join(ROOT, 'provide_data', '0102', 'AKANE_Full.zip'), os.path.join(ROOT, 'public', 'assets', 'specials')
# 站中拳第一格對齊既有待機圖時，每像素的邏輯單位；圖集縮到每單位 OUT_PX 像素
UNIT, OUT_PX = .3946, 2.4
# 清單的 scale 依每張圖的框高估算，同一人會忽大忽小，因此改用頭部影像比對：HEAD 為各組頭部相對站中拳第一格的大小（取可信格的中位數），
# LEAD 為接在待機後面的第一格單獨量得的值。刀刃、手腕座標一併縮放
HEAD = dict(stand_mp=1.05, stand_mk=1.04, stand_hp=1.05, crouch_mp=1.13, crouch_mk=1.07, crouch_hp=1.07, jump_mp=1.02, jump_mk=1.05, jump_hp=.98, S1=1.06, S2=1.08, S3=1.06, S4=1.08, S5_START=1.06, S5_FLY=1.05, S5_A=.98, S5_B=1, S5_C=1.04,
            CH=1.04, SP1=1.07, SP2_A=1.05, SP2_B=1, CMD1=1.04, CMD2=1.05, CMD3=1.13, CMD4=1.07, PARRY=1.05, RECOIL=1.03, CLASH=1.1, VICTORY_BIRD=1.06)
LEAD = dict(stand_mp=1, stand_mk=1, stand_hp=1.02, crouch_mk=1.04, crouch_hp=1.02, jump_mp=.98, jump_hp=.96, S1=1.04, S3=1.04, S4=1.04, S5_START=1.04, S5_A=.96, S5_B=1.02, S5_C=1.03, CH=1, SP1=1.04, SP2_A=1.02, CMD1=1, CMD2=1, CMD4=1.02, PARRY=1.02, RECOIL=1.02, VICTORY_BIRD=1.02)
U = lambda k, i: UNIT / (LEAD[k] if i == 0 and k in LEAD else HEAD[k])
# 刀根、刀尖的校正（該格取圖框內的像素）：清單把背後那一端當成刀刃的格，改指向前方實際伸出的刀身；None 為這一格的刀在身後，不產生判定，改用招式的局部攻擊框
BLADE = {('S5_A', 7): ((316, 143), (383, 146)), ('stand_hp', 5): None, ('SP1', 5): None}
# 空中格的定位點在軀幹：換算到腳底根節點時，軀幹離地的高度（邏輯單位）
LIFT = dict(jump_mp=60, jump_mk=66, jump_hp=64, S2=66, S5_START=70, S5_FLY=70, S5_A=66, S5_B=72, S5_C=66, SP2_B=66, RECOIL=66)
LIFT_AT = {('S5_A', 5): 60, ('S5_A', 6): 56, ('S5_A', 7): 50}
seq = lambda *k: [f for f, n in k for _ in range(n)]
SP1_SLASH = ([2, 3, 4], [3, 5, 6], [2, 3, 4], [3, 5, 6], [2, 3, 4], [3, 5, 6])
SEQ = {
    '5MP': ('stand_mp', [0, 1], [2, 3, 4, 5], [6, 7, 8]), '5MK': ('stand_mk', [0, 1, 2, 3], [4, 5], [6, 7, 8]), '5HP': ('stand_hp', [0, 1, 2, 3, 4], [5, 6, 6], [6, 7, 8]),
    # 有效段由刀刃還在身前的那一格開始掃出去，貼身的對手才不會落在刀根後面；下劈由舉在頭後的一格起手，刀刃會從上方轉到身前
    # 蹲姿中踢與重斬的頭尾是站姿，按下時已經蹲著，略過
    '2MP': ('crouch_mp', [0], [1, 2, 3, 4], [5, 6, 7, 8]), '2MK': ('crouch_mk', [1, 2], [3, 4, 5], [6, 7]), '2HP': ('crouch_hp', [1, 2], [3, 4, 5], [6, 7, 8]),
    'jMP': ('jump_mp', [0, 1, 2, 3], [4, 5], [6, 7, 8]), 'jMK': ('jump_mk', [0, 1, 2], [3, 4, 5], [6, 7, 8]), 'jHP': ('jump_hp', [0, 1, 3, 4], [2, 5, 6], [7, 8]),
    'akane_thrust': ('CMD1', [0, 1], [2, 3, 4, 5, 6], [7, 8]), 'akane_fell': ('CMD2', [0, 1, 2, 3, 4, 6], [5, 7, 7], [7, 8]), 'akane_recant': ('CMD3', [0, 1, 2, 3], [4, 5, 6], [7, 8]), 'akane_butt': ('CMD4', [0, 1, 2, 3], [5, 6], [7, 8]),
    'akane_s1': ('S1', [0, 1], [2, 3, 4, 5, 6], [7, 8]), 'akane_s2': ('S2', [0, 1, 2], [3, 4, 5, 6], [7, 8]), 'akane_s3': ('S3', [0, 1, 2, 3, 4], [5], [6, 7, 8]), 'akane_s4': ('S4', [0, 1, 2], [3, 4, 5], [6, 7, 8]),
    'akane_s5': ('S5_START', list(range(9)), [], []), 'akane_fly': ('S5_FLY', [], [], list(range(9))),
    # 俯衝到落地才結束，最後一格停住；落地另接收招
    'akane_s5_a': ('S5_A', list(range(7)), [7], []), 'akane_s5_a_land': ('S5_A', [], [], [8]),
    'akane_s5_b': ('S5_B', list(range(7)), seq((7, 5), (8, 85)), []), 'akane_s5_b_land': ('S5_B', [], [], [8, 8, ('S5_C', 7), ('S5_C', 8)]),
    'akane_s5_c': ('S5_C', [0, 1, 2], [], [3, 4, 5, 6]), 'akane_s5_c_land': ('S5_C', [], [], [7, 8]),
    'akane_ch': ('CH', seq((0, 5), (1, 6), (2, 7), (3, 7), (4, 7), (5, 7), (6, 7), (5, 7), (6, 7)), [], [7, 8, 8]),
    'akane_parry': ('PARRY', [0, 1, 2], [3, 4, 5], [6, 7, 8]), 'akane_parry_ok': ('PARRY', [], [], [5, 6, 7]), 'akane_recoil': ('RECOIL', [], [], [1, 3, 4, 5, 6, 6]), 'akane_clash': ('CLASH', [], [], list(range(9))),
    # 六斬各 9 步重播中段，旋風終結才進入最後兩格
    'akane_sp1': ('SP1', [0, 0, 1, 1], seq((1, 7), (2, 7), *[(f, 3) for c in SP1_SLASH for f in c], (5, 4), (7, 12)), [8]),
    'akane_sp2': ('SP2_A', [0, 0, 1], [2, 3], [3, 1, 0]),
}
WIND = ('akane_sp1', 'akane_sp2')      # 開場停頓也算進起手
RUSH = dict(akane_sp2_rush=[('SP2_A', i) for i in range(9)] + [('SP2_B', i) for i in range(9)])
# 勝利：伸出手腕後停在最後兩格，朱羽停在手上
WIN = ('VICTORY_BIRD', ((0, 6), (1, 6), (2, 6), (3, 6), (4, 6), (5, 6), (6, 8), (7, 30), (8, 30)))
# 收進圖集但沒有排進動作的格：蹲招裡的站姿、柄擊中兩端都畫成刀刃的一格、反彈中與受震無關的姿勢
SPARE = {('crouch_mk', 0), ('crouch_mk', 8), ('crouch_hp', 0), ('CMD4', 4), ('RECOIL', 0), ('RECOIL', 2), ('RECOIL', 7), ('RECOIL', 8)}
PAGE1 = ('stand_', 'crouch_', 'jump_', 'CMD', 'PARRY', 'RECOIL', 'CLASH', 'VICTORY')
FX, FX_CELL = [f'FX{i:02}' for i in range(1, 15)], 290
BIRDS = ['IDLE', 'FLY', 'GLIDE', 'DIVE', 'ATTACK', 'RETURN', 'GRAB', 'CARRY', 'STUN', 'LAND', 'PERCH', 'SUPER']
def pack(sizes, S=4096):
    pos = [None] * len(sizes); x = y = 2; rh = 0; W = 0
    for i in sorted(range(len(sizes)), key=lambda i: -sizes[i][1]):
        w, h = sizes[i]
        if x + w + 2 > S: x, y, rh = 2, y + rh + 2, 0
        pos[i] = (x, y); x += w + 2; rh = max(rh, h); W = max(W, x)
    return pos, (W, y + rh + 2)
def tidy(im):
    """清掉近乎透明的雜點，以及相鄰格掉進來、貼著邊緣的小碎片"""
    a = np.asarray(im).copy(); a[a[..., 3] < 6] = 0; L, n = label(a[..., 3] > 0); cnt = np.bincount(L.ravel(), minlength=n + 1)
    for j in (set(L[0]) | set(L[-1]) | set(L[:, 0]) | set(L[:, -1])) - {0}:
        if cnt[j] < 260: a[L == j] = 0
    return a
def load():
    """角色格：(圖, 定位點, 刀刃, 手腕, 柄尾)；特效與飛鷹為置中的方格"""
    out, fx, box, birds, hook = {}, {}, {}, {}, {}
    with zipfile.ZipFile(ZIP) as z:
        names = {os.path.basename(n): n for n in z.namelist()}; read = lambda n: json.loads(z.read(names[n])); hawk = read('bird_manifest.json')
        far = max(max(f['pivotX'], f['w'] - f['pivotX'], f['pivotY'], f['h'] - f['pivotY']) * q['scale'] for q in hawk for f in q['frames']); span = 2 * far * UNIT + 2; cell = int(np.ceil(span * OUT_PX))
        for q in read('akane_manifest.json') + hawk:
            im = Image.open(io.BytesIO(z.read(names[os.path.basename(q['file'])]))).convert('RGBA'); k = q['id']; assert q['sourceFacing'] == 'right' and len(q['frames']) == 9
            cut = lambda f: im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))
            if q['type'] == 'effect':
                g = FX.index(k); B = 2 * int(np.ceil(max(max(f['pivotX'], f['w'] - f['pivotX'], f['pivotY'], f['h'] - f['pivotY']) for f in q['frames']))) + 4; box[k] = round(B * UNIT * q['scale'], 1)
                for i, f in enumerate(q['frames']):
                    o = Image.new('RGBA', (B, B)); o.paste(cut(f), (round(B / 2 - f['pivotX']), round(B / 2 - f['pivotY']))); fx[g, i] = o.resize((FX_CELL, FX_CELL), Image.LANCZOS)
                continue
            if q['type'] == 'bird':
                n = k[5:]; u = q['scale'] * UNIT; s = u * OUT_PX
                for i, f in enumerate(q['frames']):
                    c = Image.fromarray(tidy(cut(f)), 'RGBA'); c = c.resize((max(1, round(c.width * s)), max(1, round(c.height * s))), Image.LANCZOS); o = Image.new('RGBA', (cell, cell)); o.paste(c, (round(cell / 2 - f['pivotX'] * s), round(cell / 2 - f['pivotY'] * s))); birds[n, i] = o
                    hook[n, i] = [[round((f[a]['x'] - f['pivotX']) * u, 1), round((f[a]['y'] - f['pivotY']) * u, 1)] for a in ('clawAnchor', 'attackAnchor')]
                continue
            for i, f in enumerate(q['frames']):
                u = U(k, i); a = tidy(cut(f)); ys, xs = np.where(a[..., 3] > 0); x0, y0 = int(xs.min()), int(ys.min()); up = LIFT_AT.get((k, i), LIFT.get(k)) if f['anchor'] == 'air' else 0; s = u * OUT_PX
                at = lambda x, y: [round((x - f['pivotX']) * u, 1), round((y - f['pivotY']) * u - up, 1)]; of = lambda n: at(f[n]['x'], f[n]['y']) if f[n] else None
                b = BLADE.get((k, i), 0); p = None if b is None or not f['bladeVisible'] else at(*b[0]) + at(*b[1]) if b else of('bladeStart') + of('bladeTip')
                c = Image.fromarray(a[y0:ys.max() + 1, x0:xs.max() + 1], 'RGBA'); c = c.resize([max(1, round(n * s)) for n in c.size], Image.LANCZOS)
                out[k, i] = c, (round((f['pivotX'] - x0) * s, 1), round((f['pivotY'] - y0) * s + up * OUT_PX, 1)), p, of('birdAnchor'), of('shaftEnd')
    return out, fx, box, birds, hook, cell
def _alt(im): return tide.recolor(im, tide.CLOTH['akane'])
def _save(q): im, path = q; im.save(path, quality=90, method=5, alpha_quality=95)
def _page(src, use, pos, size): o = Image.new('RGBA', size); [o.paste(src[u], p) for u, p in zip(use, pos)]; return o
def build():
    src, fx, box, birds, hook, cell = load(); assert (len(src), len(fx), len(birds)) == (270, 126, 108)
    cel = lambda k, i: i if isinstance(i, tuple) else (k, i)
    used = {cel(k, i) for k, *p in SEQ.values() for l in p for i in l} | {u for l in RUSH.values() for u in l} | {(WIN[0], i) for i, _ in WIN[1]}; assert used | SPARE == set(src) and not used & SPARE, (set(src) - used - SPARE, used & SPARE)
    first = lambda u: u[0].startswith(PAGE1); use = sorted(u for u in src if first(u)) + sorted(u for u in src if not first(u)); cut = sum(map(first, use)); ix = {u: j for j, u in enumerate(use)}
    grid = lambda c, rows, cells: (lambda o: [o.paste(im, (i * c, g * c)) for (g, i), im in cells] and o)(Image.new('RGBA', (c * 9, c * rows)))
    jobs, pages = [(grid(FX_CELL, len(FX), fx.items()), os.path.join(OUT, 'akane_feather.webp'))], []
    with ProcessPoolExecutor(6) as ex:
        keys = list(birds); alt = dict(zip(keys, ex.map(_alt, [birds[u] for u in keys], chunksize=6)))
        for p, b in (('p1', birds), ('p2', alt)): jobs.append((grid(cell, len(BIRDS), [((BIRDS.index(n), i), im) for (n, i), im in b.items()]), os.path.join(OUT, f'akane_hawk_{p}.webp')))
        p2 = dict(zip(use, ex.map(_alt, [src[u][0] for u in use], chunksize=6)))
        for n, part in (('', use[:cut]), ('_arts', use[cut:])):
            pos, size = pack([src[u][0].size for u in part]); assert max(size) <= 4096, size; tex = {p: f'akane{n}_{p}.webp' for p in ('p1', 'p2')}; print(tex['p1'], size, len(part))
            jobs += [(_page({u: src[u][0] for u in part}, part, pos, size), os.path.join(OUT, tex['p1'])), (_page(p2, part, pos, size), os.path.join(OUT, tex['p2']))]
            pages.append(dict(scale=OUT_PX, scales=[round(1 / OUT_PX, 6)] * len(part), ids=[f'{k}-{i}' for k, i in part], textures=tex, rects=[[*p, *src[u][0].size] for u, p in zip(part, pos)], pivots=[src[u][1] for u in part]))
        list(ex.map(_save, jobs))
    A = {n: dict(loop=False, **(dict(wind=True) if n in WIND else {}), frames=[dict(f=ix[cel(k, i)], phase=ph, ticks=3) for ph, l in zip('sar', p) for i in l], events=[]) for n, (k, *p) in SEQ.items()}
    for n, l in RUSH.items(): A[n] = dict(loop=False, frames=[dict(f=ix[u], phase='r', ticks=1) for u in l], events=[])
    A['win'] = dict(loop=False, exact=True, frames=[dict(f=ix[WIN[0], i], phase='-', ticks=t) for i, t in WIN[1]], events=[])
    main, arts = pages
    json.dump(dict(name='akane', source='tools/art/painted/akane6.py', **main, anims=A, arts=arts, fxTexture='', fx={}, fxBox=box, birdBox=round(cell / OUT_PX, 2), spare=sorted(f'{k}-{i}' for k, i in SPARE)), open(os.path.join(OUT, 'akane.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    js = lambda l: '[' + ', '.join('null' if p is None else '[' + ', '.join(f'{v:g}' for v in p) + ']' for p in l) + ']'
    T = lambda g: {**{n: [[src[cel(k, i)][g] for i in l] for l in p] for n, (k, *p) in SEQ.items()}, **{n: [[], [], [src[u][g] for u in l]] for n, l in RUSH.items()}}
    row = lambda n, t: f"  {n if n.isidentifier() else repr(n)}: {{ s: {js(t[0])}, a: {js(t[1])}, r: {js(t[2])} }},\n"
    with open(os.path.join(ROOT, 'src', 'data', 'akaneblades.ts'), 'w') as f:
        f.write("import type { BirdMode, BladeTrack, PointTrack } from '../core/types';\n\n/** 由 tools/art/painted/akane6.py 產生，請勿手改。每個動作依起手、有效、收招列出各格的 [刀根x, 刀根y, 刀尖x, 刀尖y]：腳底為原點、正 x 朝前、正 y 朝下；null 為看不到刀身，或刀在身後 */\nexport const AKANE_BLADES: Readonly<Record<string, BladeTrack>> = {\n")
        for n, t in T(2).items(): f.write(row(n, t))
        f.write('};\n/** 被朱羽抓住的手腕，格數與刀刃相同；null 為沒有綁定 */\nexport const AKANE_WRISTS: Readonly<Record<string, PointTrack>> = {\n')
        for n, t in T(3).items():
            if any(p for l in t for p in l): f.write(row(n, t))
        f.write(f"}};\n/** 勝利動作伸手後的手腕，以及朱羽停上去的步數 */\nexport const AKANE_PERCH = {{ at: {sum(t for i, t in WIN[1] if i < 7)}, wrist: {js([src[WIN[0], 7][3]])[1:-1]} }} as const;\n")
        f.write(f"/** 柄擊有效格的柄尾 */\nexport const AKANE_BUTT = {js([src['CMD4', 6][4]])[1:-1]} as const;\n")
        f.write('/** 朱羽每格的 [爪, 攻擊中心]，以飛鷹定位點為原點 */\nexport const BIRD_POINTS: Readonly<Record<BirdMode, readonly (readonly [readonly [number, number], readonly [number, number]])[]>> = {\n')
        for n in BIRDS: f.write(f"  {n.lower()}: [{', '.join(js(hook[n, i]) for i in range(9))}],\n")
        f.write('};\n')
    print('fx', box, 'bird', cell, cell / OUT_PX)
if __name__ == '__main__': build()
