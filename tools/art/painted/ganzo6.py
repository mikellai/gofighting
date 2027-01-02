"""GANZO 六鍵版：依 GANZO_Claude_Kit.zip 的 ganzo_manifest.json、weapon_manifest.json、fx_manifest.json 取圖，32 組角色 288 格、8 組兵器 72 格、16 組特效 144 格。
輸出 public/assets/specials/ganzo.json（普通技與方向技一頁、特殊技與超必殺一頁，每格各記倍率）、ganzo_hammer.webp（離手的鎚頭與鎖鏈）、ganzo_forge.webp（特效）；
兵器與特效每列一組、每格以定位點置中。另外輸出 src/data/ganzohammer.ts：手中的鎚頭、離手後的鎚頭與鎖鏈、口部、抓取與落地點，單位與核心相同，供判定、抓取與畫面共用。
各階段的格數依 src/data/ganzo.ts 的步數排列；改了出招步數要同步調整 SEQ，tests/unit/ganzoart.test.ts 會逐格核對。
用法：python3 tools/art/painted/ganzo6.py"""
import io, json, os, sys, zipfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))
sys.path[:0] = [os.path.join(ROOT, 'tools', 'art'), os.path.dirname(os.path.abspath(__file__))]
import tide
from akane6 import pack, tidy
ZIP, OUT = os.path.join(ROOT, 'provide_data', '0102', 'GANZO_Claude_Kit.zip'), os.path.join(ROOT, 'public', 'assets', 'specials')
# 站中拳第一格對齊既有架式圖時，每像素的邏輯單位；圖集縮到每單位 OUT_PX 像素
UNIT, OUT_PX = .4, 2.3
# 清單的 scale 依框高估算，同一人會忽大忽小，因此改用頭部大小校正：HEAD 為各組頭部相對站中拳第一格的大小，所有座標一併縮放
HEAD = dict(stand_mp=1, stand_mk=1, crouch_mp=.95, crouch_mk=1, jump_mp=.96, jump_mk=.95, stand_hp=.92, crouch_hp=1, jump_hp=.89, S1_START=.93, S1_LOOP=.98, S2=.98, S2_BOUNCE=.94, S3=1.01, S4_OUT=.93, S4_IN=1, S5_GRAB=.96, S5_SLAM=.93,
            S6_THROW=.95, S6_RETURN=.96, WALL_JUMP=.95, CH=.92, SP1=.92, SP2_A=.95, SP2_B=.92, SP2_C=.91, CMD1=.98, CMD2=.92, CMD3=.96, CMD4=.95, PARRY=.92, CLASH=.92)
U = lambda k: UNIT / HEAD[k]
# 空中格的定位點在軀幹：換算到腳底根節點時，軀幹離地的高度（邏輯單位）
LIFT = dict(jump_mp=62, jump_mk=64, jump_hp=68, S2=68, S2_BOUNCE=68, WALL_JUMP=74, SP2_C=66)
LIFT_AT = {('SP2_C', 0): 44, ('SP2_C', 1): 60}
# 離手鎚頭的校正（相對定位點的像素）：清單的估算與手臂方向不一致，或起手就已經飛遠的格。逆掃由身後甩到身前；霸王鎚轟出時沿手臂方向飛去
FIX = {('CMD3', 0): (150, -150), ('CMD3', 1): (-20, -110), ('CMD3', 2): (-170, -100), ('CMD3', 3): (-300, -110), ('CMD3', 4): (-350, -130), ('SP1', 5): (330, -215), ('SP1', 6): (520, -195), ('SP1', 7): (690, -180)}
# 鎚頭中心離地的下限：貼地拋鎖時不會陷進地面
FLOOR = -17
seq = lambda *k: [f for f, n in k for _ in range(n)]
VERS = ('l', 'm', 'h', 'ex')
RET = lambda *i: [('S6_RETURN', j) for j in i]
SEQ = {
    '5MP': ('stand_mp', [0, 1], [2, 3, 4], [5, 6, 7, 8]), '5MK': ('stand_mk', [0, 1, 2], [3, 4, 5], [6, 7, 8]), '5HP': ('stand_hp', [0, 1, 2], [3, 4, 5], [6, 7, 8]),
    # 蹲姿各組頭尾的站姿在按下時已經蹲著，略過；蹲重拳甩鎖的收招改用回收動作把鎚頭拉回手中
    '2MP': ('crouch_mp', [1], [2, 3, 4], [5, 6]), '2MK': ('crouch_mk', [1, 2], [3, 4, 5], [6]), '2HP': ('crouch_hp', [0, 1, 2], [3, 4, 5, 6, 7, 8], RET(1, 2, 3, 4, 5, 6, 7, 8)),
    'jMP': ('jump_mp', [1, 2, 3, 4], [5, 6], [7, 8]), 'jMK': ('jump_mk', [1, 2, 3, 4], [5, 6], [7, 8]), 'jHP': ('jump_hp', [0, 1, 2, 3, 4], [5, 6, 7], [8]),
    'ganzo_belly': ('CMD1', [0, 1, 2, 3, 4], [5, 6, 7], [8]), 'ganzo_split': ('CMD2', [0, 1, 2, 3, 4, 5, 6], [7], [8]), 'ganzo_reap': ('CMD3', [0, 1, 2, 3], [4, 5, 6], [7, 8]), 'ganzo_stomp': ('CMD4', [0, 1, 2, 3, 4], [5, 6], [7, 8]),
    # 一格一步：九步轉一圈，每圈一段
    **{f'ganzo_s1_{v}': ('S1_LOOP', [('S1_START', i) for i in range(9)], list(range(9)) * n, RET(4, 5, 6, 7, 8)) for v, n in zip(VERS, (3, 5, 7, 10))},
    'ganzo_s2': ('S2', [0, 1, 2], [3], []), 'ganzo_s2_up': ('S2_BOUNCE', [], [], list(range(9))), 'ganzo_s2_land': ('S2', [], [], [4, 5, 6, 7, 8]),
    'ganzo_s3': ('S3', [0, 1, 2, 3], [4, 5, 6, 5, 6], [7, 8]),
    'ganzo_s4': ('S4_OUT', list(range(9)), [], []), 'ganzo_s4_feint': ('S4_IN', [], [], [0, 1, 2, 3]), 'ganzo_s4_front': ('S4_IN', [0, 1, 2, 3, 4], [5, 6, 7], [8]), 'ganzo_s4_back': ('stand_hp', [1, 2], [3, 4, 5], [6, 7, 8]),
    'ganzo_s5': ('S5_GRAB', [0], [1, 2, 3], [3, 4, 0]),
    'ganzo_s6': ('S6_THROW', [0, 1, 2, 3], [4, 5, 6, 7, 8], RET(*range(9))), 'ganzo_s6_ex': ('S6_THROW', [0, 1, 2, 3], [4, 5, 6, 7, 8, *RET(0, 1, 2, 3, 4, 5, 6)], RET(7, 8)),
    'ganzo_ch': ('CH', seq((0, 8), (1, 8), (2, 8), (3, 12), (4, 8), (5, 7), (6, 7), (7, 7), (8, 7)), [], [7, 8, 8]),
    'ganzo_parry': ('PARRY', [0, 1, 2], [3, 4], [5, 6, 7]), 'ganzo_parry_ok': ('PARRY', [], [], [5, 6, 8]), 'ganzo_recoil': ('CLASH', [], [], [0, 1, 2, 3, 4]), 'ganzo_clash': ('CLASH', [], [], list(range(9))),
    # 六圈各 10 步重播前五格，轟出與爆炸才進入最後幾格
    'ganzo_sp1': ('SP1', [('S1_START', i) for i in range(6)], [*[0, 1, 2, 3, 4] * 6, *seq((5, 2), (6, 4), (7, 8))], [7, 8, *RET(3, 4, 5, 6, 7, 8)]),
    'ganzo_sp2': ('SP2_A', [0], [1, 2, 3, 3], [4, 5, 6, 7, 8, *RET(6, 7, 8)]),
}
WIND = ('ganzo_sp1', 'ganzo_sp2')      # 開場停頓也算進起手
RUSH = dict(ganzo_s5_hold=[('S5_GRAB', i) for i in range(9)] + [('S5_SLAM', i) for i in range(9)], ganzo_sp2_rush=[('SP2_A', i) for i in range(4, 9)] + [('SP2_B', i) for i in range(9)] + [('SP2_C', i) for i in range(9)] + [('CMD1', 4), ('CMD1', 7)])
# 貼牆四格、蹬出五格
WALL = (2, 2, 2, 2, 3, 3, 4, 4, 5)
SPARE = {(k, i) for k, l in dict(crouch_mp=(0, 7, 8), crouch_mk=(0, 7, 8), jump_mp=(0,), jump_mk=(0,)).items() for i in l}
PAGE1 = ('stand_', 'crouch_', 'jump_', 'CMD', 'PARRY', 'CLASH', 'WALL')
FX, FX_CELL = [f'FX{i:02}' for i in range(1, 17)], 290
ARMS, ARM_CELL = [f'W{i:02}' for i in range(1, 9)], 250
# 各兵器圖每像素的邏輯單位：讓離手的鎚頭與手中的鎚頭同大
ARM_UNIT = dict(W01=.15, W02=.185, W03=.172, W04=.14, W05=.26, W06=.24, W07=.21, W08=.3)
def center(im, px, py, cell, s):
    """以定位點置中，縮成 cell 見方"""
    im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS); o = Image.new('RGBA', (cell, cell)); o.paste(im, (round(cell / 2 - px * s), round(cell / 2 - py * s))); return o
def load():
    out, fx, arms, sock, box, armbox = {}, {}, {}, {}, {}, {}
    with zipfile.ZipFile(ZIP) as z:
        names = {os.path.basename(n): n for n in z.namelist() if not n.startswith('__MACOSX')}; read = lambda n: json.loads(z.read(names[n])); sheet = lambda q: Image.open(io.BytesIO(z.read(names[os.path.basename(q['file'])]))).convert('RGBA')
        cut = lambda im, f: im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])); far = lambda q: max(max(f['pivotX'], f['w'] - f['pivotX'], f['pivotY'], f['h'] - f['pivotY']) for f in q['frames'])
        for q in read('fx_manifest.json'):
            im = sheet(q); B = 2 * int(np.ceil(far(q))) + 4; box[q['id']] = round(B * UNIT, 1)
            for i, f in enumerate(q['frames']): fx[q['id'], i] = center(cut(im, f), f['pivotX'], f['pivotY'], FX_CELL, FX_CELL / B)
        for q in read('weapon_manifest.json'):
            im = sheet(q); k = q['id']; B = 2 * int(np.ceil(far(q))) + 4; armbox[k] = round(B * ARM_UNIT[k], 1); rel = lambda f, n: [round((f[n]['x'] - f['pivotX']) * ARM_UNIT[k], 1), round((f[n]['y'] - f['pivotY']) * ARM_UNIT[k], 1)] if f.get(n) else None
            for i, f in enumerate(q['frames']): arms[k, i] = center(Image.fromarray(tidy(cut(im, f)), 'RGBA'), f['pivotX'], f['pivotY'], ARM_CELL, ARM_CELL / B); sock[k, i] = rel(f, 'chainSocket'), rel(f, 'chainEnd')
        for q in read('ganzo_manifest.json'):
            assert q['sourceFacing'] == 'right' and len(q['frames']) == 9; im = sheet(q); k = q['id']; u = U(k); s = u * OUT_PX
            for i, f in enumerate(q['frames']):
                a = tidy(cut(im, f)); ys, xs = np.where(a[..., 3] > 0); x0, y0 = int(xs.min()), int(ys.min()); up = LIFT_AT.get((k, i), LIFT.get(k)) if f['anchor'] == 'air' else 0
                at = lambda x, y: [round((x - f['pivotX']) * u, 1), round((y - f['pivotY']) * u - up, 1)]; of = lambda n: at(f[n]['x'], f[n]['y']) if f.get(n) else None
                head = [round(FIX[k, i][0] * u, 1), round(FIX[k, i][1] * u, 1)] if (k, i) in FIX else of('hammerHead')
                # 校正過的格，控制點改取手與鎚頭之間、微微下垂
                start = of('chainStart'); ctl = [round((start[0] + head[0]) / 2, 1), round((start[1] + head[1]) / 2 + 16, 1)] if (k, i) in FIX else of('chainControl')
                off = f['weaponDetached']; assert off != f['weaponVisible'] and head, (k, i)
                c = Image.fromarray(a[y0:ys.max() + 1, x0:xs.max() + 1], 'RGBA'); c = c.resize([max(1, round(n * s)) for n in c.size], Image.LANCZOS)
                out[k, i] = dict(im=c, pivot=(round((f['pivotX'] - x0) * s, 1), round((f['pivotY'] - y0) * s + up * OUT_PX, 1)), held=None if off else head + of('hammerImpact'), chain=[head[0], min(FLOOR, head[1])] + start + ctl if off else None, mouth=of('mouthAnchor'), grab=of('grabAnchor'), slam=of('slamAnchor'))
    return out, fx, arms, sock, box, armbox
def _alt(im): return tide.recolor(im, tide.CLOTH['ganzo'])
def _save(q): im, path = q; im.save(path, quality=90, method=5, alpha_quality=95)
def _page(src, use, pos, size): o = Image.new('RGBA', size); [o.paste(src[u], p) for u, p in zip(use, pos)]; return o
def build():
    src, fx, arms, sock, box, armbox = load(); assert (len(src), len(fx), len(arms)) == (288, 144, 72)
    cel = lambda k, i: i if isinstance(i, tuple) else (k, i)
    used = {cel(k, i) for k, *p in SEQ.values() for l in p for i in l} | {u for l in RUSH.values() for u in l} | {('WALL_JUMP', i) for i in range(9)}; assert used | SPARE == set(src) and not used & SPARE, (set(src) - used - SPARE, used & SPARE)
    first = lambda u: u[0].startswith(PAGE1); use = sorted(u for u in src if first(u)) + sorted(u for u in src if not first(u)); cut = sum(map(first, use)); ix = {u: j for j, u in enumerate(use)}
    grid = lambda c, rows, cells: (lambda o: [o.paste(im, (i * c, g * c)) for (g, i), im in cells] and o)(Image.new('RGBA', (c * 9, c * rows)))
    jobs = [(grid(FX_CELL, len(FX), [((FX.index(k), i), im) for (k, i), im in fx.items()]), os.path.join(OUT, 'ganzo_forge.webp')), (grid(ARM_CELL, len(ARMS), [((ARMS.index(k), i), im) for (k, i), im in arms.items()]), os.path.join(OUT, 'ganzo_hammer.webp'))]; pages = []
    with ProcessPoolExecutor(6) as ex:
        p2 = dict(zip(use, ex.map(_alt, [src[u]['im'] for u in use], chunksize=6)))
        for n, part in (('', use[:cut]), ('_arts', use[cut:])):
            pos, size = pack([src[u]['im'].size for u in part]); assert max(size) <= 4096, size; tex = {p: f'ganzo{n}_{p}.webp' for p in ('p1', 'p2')}; print(tex['p1'], size, len(part))
            jobs += [(_page({u: src[u]['im'] for u in part}, part, pos, size), os.path.join(OUT, tex['p1'])), (_page(p2, part, pos, size), os.path.join(OUT, tex['p2']))]
            pages.append(dict(scale=OUT_PX, scales=[round(1 / OUT_PX, 6)] * len(part), ids=[f'{k}-{i}' for k, i in part], textures=tex, rects=[[*p, *src[u]['im'].size] for u, p in zip(part, pos)], pivots=[src[u]['pivot'] for u in part]))
        list(ex.map(_save, jobs))
    A = {n: dict(loop=False, **(dict(wind=True) if n in WIND else {}), frames=[dict(f=ix[cel(k, i)], phase=ph, ticks=3) for ph, l in zip('sar', p) for i in l], events=[]) for n, (k, *p) in SEQ.items()}
    for n, l in RUSH.items(): A[n] = dict(loop=False, frames=[dict(f=ix[u], phase='r', ticks=1) for u in l], events=[])
    A['wall'] = dict(loop=False, frames=[dict(f=ix['WALL_JUMP', i], phase='-', ticks=t) for i, t in enumerate(WALL)], events=[])
    main, arts = pages
    json.dump(dict(name='ganzo', source='tools/art/painted/ganzo6.py', **main, anims=A, arts=arts, fxTexture='', fx={}, fxBox=box, armBox=armbox, spare=sorted(f'{k}-{i}' for k, i in SPARE)), open(os.path.join(OUT, 'ganzo.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    js = lambda l: '[' + ', '.join('null' if p is None else '[' + ', '.join(f'{v:g}' for v in p) + ']' for p in l) + ']'
    T = lambda g: {**{n: [[src[cel(k, i)][g] for i in l] for l in p] for n, (k, *p) in SEQ.items()}, **{n: [[], [], [src[u][g] for u in l]] for n, l in RUSH.items()}}
    row = lambda n, t: f"  {n if n.isidentifier() else repr(n)}: {{ s: {js(t[0])}, a: {js(t[1])}, r: {js(t[2])} }},\n"
    some = lambda t: any(p for l in t for p in l)
    with open(os.path.join(ROOT, 'src', 'data', 'ganzohammer.ts'), 'w') as f:
        f.write("import type { BladeTrack, ChainTrack, PointTrack } from '../core/types';\n\n/** 由 tools/art/painted/ganzo6.py 產生，請勿手改。腳底為原點、正 x 朝前、正 y 朝下；每個動作依起手、有效、收招列出各格 */\n/** 畫在人物圖上的鎚頭：[中心x, 中心y, 打擊點x, 打擊點y]；null 為鎚頭已離手 */\nexport const GANZO_HEADS: Readonly<Record<string, BladeTrack>> = {\n")
        for n, t in T('held').items():
            if some(t): f.write(row(n, t))
        f.write('};\n/** 離手的鎚頭：[鎚頭x, 鎚頭y, 鏈首x, 鏈首y, 控制點x, 控制點y]；null 為鎚頭畫在人物圖上，不得另外再畫 */\nexport const GANZO_CHAINS: Readonly<Record<string, ChainTrack>> = {\n')
        for n, t in T('chain').items():
            if some(t): f.write(row(n, t))
        f.write('};\n')
        for g, name, note in (('mouth', 'GANZO_MOUTH', '噴火的口部'), ('grab', 'GANZO_GRAB', '抓住對手的手'), ('slam', 'GANZO_SLAM', '落地與重摔的震點')):
            f.write(f'/** {note} */\nexport const {name}: Readonly<Record<string, PointTrack>> = {{\n')
            for n, t in T(g).items():
                if some(t): f.write(row(n, t))
            f.write('};\n')
        f.write('/** 離手兵器圖每格的鏈環位置，以鎚頭中心（鏈圖為格心）為原點 */\nexport const GANZO_SOCKETS: Readonly<Record<string, readonly (readonly [number, number])[]>> = {\n')
        for k in ARMS: f.write(f"  {k}: {js([sock[k, i][0] for i in range(9)])},\n")
        f.write('};\n/** 鏈圖 W04～W06 的末端 */\nexport const GANZO_CHAIN_ENDS: Readonly<Record<string, readonly (readonly [number, number])[]>> = {\n')
        for k in ('W04', 'W05', 'W06'): f.write(f"  {k}: {js([sock[k, i][1] for i in range(9)])},\n")
        f.write(f"}};\n/** 兵器圖一格對應的邏輯單位，列序 W01～W08 */\nexport const GANZO_ARM_BOX = [{', '.join(f'{armbox[k]:g}' for k in ARMS)}] as const;\n")
    print('fx', box, 'arms', armbox)
if __name__ == '__main__': build()
