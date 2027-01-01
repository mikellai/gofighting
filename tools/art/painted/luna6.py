"""LUNA 六鍵版的中攻擊、方向技、特殊技、空襲分支與超必殺：依 LUNA_Claude_Kit.zip 的 luna_manifest.json 取圖，20 組動作共 180 格全部使用。
由 specials.py 併入 public/assets/specials/luna.json 的 arts（獨立一頁，每格各記倍率）。原圖面向右，不需鏡像。
另把 7 組獨立特效共 63 格排成 luna_moonlight.webp：每列一組、每格以清單的定位點置中，編號為 組序 × 9 ＋ 格序。
各階段的格數依 src/data/luna.ts 的步數排列；改了出招步數要同步調整 SEQ，tests/unit/lunaart.test.ts 會逐格核對。"""
import io, json, os, zipfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import label
import parts
ZIP = os.path.join(parts.ROOT, 'provide_data', '0101', 'LUNA_Claude_Kit.zip')
# 每邏輯單位的像素數 = 待機圖的 2.86 × 各組頭部大小；以頭部多尺度比對量出，再以站姿總高核對
HEAD = dict(stand_mp=1.09, stand_mk=1.03, crouch_mp=1.43, crouch_mk=1.27, jump_mp=1.30, jump_mk=1.17, S1=1.05, S2=1.04, S3=1.06, S4=1.15, S5=1.10, S5_A=1.08, S5_B=1.23, S5_C=1.19, CH=1.05, SP1=1.07, SP2=1.09, CMD1=1.03, CMD2=1.06, CMD3=1.06)
BASE = 2.86
# 同一組裡人物大小不同的格，再個別放大（>1）或縮小（<1）
FIX = {('S4', 7): 1.05, ('S4', 8): 1.07, ('S5', 0): 1.04, ('S5_B', 7): 1.05, ('S5_B', 8): 1.13, ('S5_C', 7): 1.05, ('S5_C', 8): 1.1, ('S2', 4): 1.07, ('S2', 5): 1.06, ('CMD3', 5): 1.07}
# 空中格的定位點在身體中心：該格身體中心離基準點的高度（邏輯單位）。接近起跳與落地的格較低，銜接時腳才不會懸空
WAIST = 84
LIFT = {'S4': (84, 82, 78, 72, 62, 56), 'S5': (None, None, 56, 66, 74, 76, 70, 62, 58), 'S5_A': (76, 78, 80, 76, 70, 62, 54), 'S5_B': (72, 62, 54), 'S5_C': (74, 70, 66, 62, 60, 58), 'SP2': (None,) * 5 + (64, 64, 60)}
# 這些空中格改以身體最低處貼齊基準點，高度全由物理決定
GROUND = {('S2', 3), ('S2', 4), ('S2', 5), ('S2', 6), ('S4', 6), ('CMD3', 5)}
PX = lambda u: BASE * HEAD[u[0]] / FIX.get(u, 1)
OUT_PX = 2.7      # 圖集統一縮到每單位這麼多像素，單頁才不會超過 4096
seq = lambda *k: [f for f, n in k for _ in range(n)]
SEQ = {
    '5MP': ('stand_mp', [0, 1, 2, 3], [4], [5, 6, 7, 8]), '5MK': ('stand_mk', [0, 1, 2, 3], [4], [5, 6, 7, 8]),
    '2MP': ('crouch_mp', [0, 1, 2, 3], [4], [5, 6, 7, 8]), '2MK': ('crouch_mk', [0, 1, 2, 3], [4], [5, 6, 7, 8]),
    'jMP': ('jump_mp', [0, 1, 2, 3], [4, 5], [6, 7, 8]), 'jMK': ('jump_mk', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    'luna_elbow': ('CMD1', [0, 1, 2, 3], [4, 5], [6, 7, 8]), 'luna_backfist': ('CMD2', [0, 1, 2, 3], [4, 5], [6, 7, 8]), 'luna_knee': ('CMD3', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    'luna_s1': ('S1', [0, 1, 2], [3, 4, 5], [6, 7, 8]),
    # 收招逐步對應：下降、接地才播第 8 張
    **{f'luna_s2_{v}': ('S2', [0, 1, 2], [3, 4, 5], seq((5, 3), (6, f - 3), (7, l - 5), (8, 5))) for v, (f, l) in dict(l=(13, 13), m=(15, 15), h=(18, 17), ex=(17, 17)).items()},
    'luna_s3': ('S3', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    'luna_s4': ('S4', [0, 1, 2, 3], seq((4, 5), (5, 19)), [5]), 'luna_s4_land': ('S4', [], [], [6, 7, 7, 8]),
    'luna_s5': ('S5', [0, 1], [], [2, 3, 4, 5, 6, 7, 8]),                        # 第 5～9 格可輸入分支
    'luna_s5a': ('S5_A', [0, 1, 2, 3], seq((4, 3), (5, 7)), [6]), 'luna_s5a_land': ('S5_A', [], [], [6, 7, 8]),
    'luna_s5b': ('S5_B', [0, 1, 2], [], [2]), 'luna_s5b_slide': ('S5_B', [3], [4, 5], [6, 7, 8]),
    'luna_s5c': ('S5_C', [0, 1], [2], [1, 0]),
    'luna_ch': ('CH', seq((0, 4), (1, 5), (2, 6), (3, 6), (4, 6), (3, 6), (4, 6), (5, 6)), [], [6, 7, 8]),
    'luna_sp1': ('SP1', [0, 1, 2], seq((3, 12), (4, 12), (5, 7), (6, 17)), [6, 7, 8]),
    'luna_sp2': ('SP2', [0, 0, 1, 1], [2], [2, 1, 0]),
}
WIND = ('luna_sp1', 'luna_sp2')      # 開場停頓也算進起手
# 鎖定演出的動作格；順序由 src/data/luna.ts 的 track 指定
RUSH = dict(luna_sp2_rush=[('SP2', i) for i in range(9)], luna_s5c_hold=[('S5_C', i) for i in range(9)])
FX, FX_CELL, FX_BOX = [f'FX0{i}' for i in range(1, 8)], 300, 444
def load():
    out = {}; fx = {}; air = {}
    with zipfile.ZipFile(ZIP) as z:
        names = {os.path.basename(n): n for n in z.namelist()}
        for q in json.loads(z.read(names['luna_manifest.json'])):
            im = Image.open(io.BytesIO(z.read(names[os.path.basename(q['file'])]))).convert('RGBA'); k = q['id']; assert q['sourceFacing'] == 'right' and len(q['frames']) == 9
            if q['type'] == 'effect':
                for i, f in enumerate(q['frames']):
                    c = im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])); o = Image.new('RGBA', (FX_BOX, FX_BOX)); o.paste(c, (round(FX_BOX / 2 - f['pivotX']), round(FX_BOX / 2 - f['pivotY']))); fx[FX.index(k), i] = o.resize((FX_CELL, FX_CELL), Image.LANCZOS)
                continue
            for i, f in enumerate(q['frames']):
                a = np.asarray(im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))).copy(); a[a[..., 3] < 6] = 0
                L, n = label(a[..., 3] > 0); box = np.bincount(L.ravel(), minlength=n + 1)      # 相鄰格掉進來、貼著邊緣的小碎片
                for j in (set(L[0]) | set(L[-1]) | set(L[:, 0]) | set(L[:, -1])) - {0}:
                    if box[j] < 260: a[L == j] = 0
                ys, xs = np.where(a[..., 3] > 0); x0, y0 = int(xs.min()), int(ys.min()); foot = int(np.where((a[..., 3] > 128).any(1))[0].max()) if (k, i) in GROUND else f['pivotY']
                air[k, i] = f['anchor'] == 'air' and (k, i) not in GROUND; out[k, i] = Image.fromarray(a[y0:ys.max() + 1, x0:xs.max() + 1], 'RGBA'), (f['pivotX'] - x0, foot - y0)
    return out, fx, air
# 翻身與俯衝兩格的最高點不是頭；P2 換色保留頭髮時要用正確位置
parts.HEAD.update({('luna', 'art-S5-5'): (230, 55), ('luna', 'art-SP2-7'): (168, 44)})
def _alt(q): return parts.alt('luna', f'art-{q[0][0]}-{q[0][1]}', q[1])
def _save(q): im, path = q; im.save(path, quality=90, method=5, alpha_quality=95)
def _page(src, use, pos, size): o = Image.new('RGBA', size); [o.paste(src[u], p) for u, p in zip(use, pos)]; return o
def build(base, idle, pack, out):
    """base：這一頁第一格的影格編號；idle：既有站姿高度（邏輯單位）"""
    src, fx, air = load(); use = sorted(src); ix = {u: base + j for j, u in enumerate(use)}; assert len(use) == 180 and len(fx) == 63
    used = {(k, i) for k, *p in SEQ.values() for l in p for i in l} | {u for l in RUSH.values() for u in l}; assert used == set(use), ('有取圖框沒有用到', set(use) - used)
    lift = lambda u: round((LIFT[u[0]][u[1]] if u[0] in LIFT else WAIST) * PX(u), 1) if air[u] else 0
    fit = lambda u, im: im.resize([max(1, round(n * OUT_PX / PX(u))) for n in im.size], Image.LANCZOS); p1 = {u: fit(u, src[u][0]) for u in use}
    pos, size = pack([p1[u].size for u in use], 4096); assert max(size) <= 4096, size; tex = {p: f'luna_arts_{p}.webp' for p in ('p1', 'p2')}
    sheet = Image.new('RGBA', (FX_CELL * 9, FX_CELL * len(FX))); [sheet.paste(im, (i * FX_CELL, g * FX_CELL)) for (g, i), im in fx.items()]
    with ProcessPoolExecutor(4) as ex:
        p2 = {u: fit(u, im) for u, im in zip(use, ex.map(_alt, [(u, src[u][0]) for u in use], chunksize=6))}
        list(ex.map(_save, [*((_page(p, use, pos, size), os.path.join(out, tex[n])) for n, p in (('p1', p1), ('p2', p2))), (sheet, os.path.join(out, 'luna_moonlight.webp'))]))
    A = {n: dict(loop=False, **(dict(wind=True) if n in WIND else {}), frames=[dict(f=ix[k, i], phase=ph, ticks=3) for ph, l in zip('sar', p) for i in l], events=[]) for n, (k, *p) in SEQ.items()}
    for n, l in RUSH.items(): A[n] = dict(loop=False, frames=[dict(f=ix[u], phase='r', ticks=1) for u in l], events=[])
    print('arts', size, len(use), 'fx', sheet.size); return dict(scale=OUT_PX, scales=[round(1 / OUT_PX, 6)] * len(use), ids=[f'{k}-{i}' for k, i in use], textures=tex, rects=[[*p, *p1[u].size] for u, p in zip(use, pos)], pivots=[(round(src[u][1][0] * OUT_PX / PX(u), 1), round((src[u][1][1] + lift(u)) * OUT_PX / PX(u), 1)) for u in use]), A
