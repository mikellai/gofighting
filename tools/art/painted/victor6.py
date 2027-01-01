"""VICTOR 六鍵版的中攻擊、方向技、特殊技、空中摔與超必殺：依 VICTOR_Claude_Kit.zip 的 victor_manifest.json 取圖，17 組動作共 153 格全部使用。
由 specials.py 併入 public/assets/specials/victor.json 的 arts（獨立一頁，每格各記倍率）。原圖面向右，不需鏡像。
另把 7 組獨立特效共 63 格排成 victor_sonic.webp：每列一組、每格以清單的定位點置中，編號為 組序 × 9 ＋ 格序。
各階段的格數依 src/data/victor.ts 的步數排列；改了出招步數要同步調整 SEQ，tests/unit/victorart.test.ts 會逐格核對。"""
import io, json, os, zipfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import label
import parts
ZIP = os.path.join(parts.ROOT, 'provide_data', '0101', 'VICTOR_Claude_Kit.zip')
NORMAL = dict(stand_mp='5MP', stand_mk='5MK', crouch_mp='2MP', crouch_mk='2MK', jump_mp='jMP', jump_mk='jMK')
AIR = ('jump_mp', 'jump_mk', 'AIR_THROW')
# 每邏輯單位的像素數 = 待機圖的 2.86 × 各組頭部大小；以待機圖的頭部多尺度比對量出，再以站姿總高核對
HEAD = dict(stand_mp=.97, stand_mk=.95, crouch_mp=1.13, crouch_mk=1.11, jump_mp=1.01, jump_mk=1.03, S1=.98, S2=1.06, S3=.98, S4=.97, CH=.99, SP1=.99, SP2=.95, STRIKE=.99, KNEE=.95, REVERSE=.98, AIR_THROW=1.05)
BASE = 2.86
# 同一組裡人物畫得較小的格，再個別放大
FIX = {('S2', 3): 1.1, ('S2', 4): 1.1, ('S2', 5): 1.05, ('S2', 8): 1.05, ('SP2', 2): 1.05, ('SP2', 5): 1.06, ('SP2', 8): 1.06}
# 原圖把離地高度畫進定位點的格：改以身體最低處貼齊，高度全由物理決定
GROUND = {('S2', 5), ('S2', 6), ('SP2', 5), ('SP2', 7), ('SP2', 8)}
PX = lambda u: BASE * HEAD[u[0]] / FIX.get(u, 1)
OUT_PX = 2.7      # 圖集統一縮到每單位這麼多像素，單頁才不會超過 4096
WAIST = 84      # 空中組的定位點在骨盆；既有跳躍圖的腰帶離基準點這麼高（邏輯單位）
seq = lambda *k: [f for f, n in k for _ in range(n)]
SEQ = {
    '5MP': ('stand_mp', [0, 1, 2, 3], [4], [5, 6, 7, 8]), '5MK': ('stand_mk', [0, 1, 2, 3, 4], [5], [6, 7, 8]),
    '2MP': ('crouch_mp', [0, 1, 2, 3, 4], [5, 6], [7, 8]), '2MK': ('crouch_mk', [0, 1, 2, 3], [4], [5, 6, 7, 8]),
    'jMP': ('jump_mp', [0, 1, 2, 3, 4], [5, 6], [7, 8]), 'jMK': ('jump_mk', [0, 1, 2, 3, 4], [5], [6, 7, 8]),
    'victor_s1': ('S1', [0, 1, 2, 3, 4, 5], [6], [6, 7, 7, 8]),                     # 第 7 張雙臂展開時出彈
    'victor_s4': ('S4', [0, 1], [2, 3], [4, 5, 6, 7, 8]),                        # 融合後沿用音速裂空波剩下的收招
    # 收招逐步對應：下降、接地才播第 8 張
    **{f'victor_s2_{v}': ('S2', [0, 1, 2], a, seq((5, 4), (6, f - 4), (7, l - 4), (8, 4))) for v, (a, f, l) in dict(l=([3, 4, 4, 5], 14, 14), m=([3, 4, 4, 5], 16, 16), h=([3, 4, 4, 4, 5], 20, 18), ex=([3, 4, 4, 4, 5], 18, 18)).items()},
    'victor_s3': ('S3', [0, 1, 2, 3], [4], [5, 6, 7, 8]),                           # 第 5 張成盾
    'victor_ch': ('CH', seq((0, 4), (1, 5), (2, 6), (3, 6), (4, 6), (5, 6), (4, 6), (3, 6), (4, 6), (5, 9)), [], seq((6, 4), (7, 4), (8, 4))),
    'victor_strike': ('STRIKE', [0, 1, 2, 3], [4], [5, 6, 7, 8]),
    'victor_knee': ('KNEE', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    'victor_reverse': ('REVERSE', [0, 1, 2, 3], [4], [5, 6, 7, 8]),
    'victor_airthrow': ('AIR_THROW', [0, 1], [2], [1, 0]),
    'victor_sp1': ('SP1', [0, 1, 2, 3, 4], seq((5, 14), (6, 42)), [6, 7, 7, 8]),
    'victor_sp2': ('SP2', [0, 0, 1, 1], [1, 2, 2], [2, 2, 1, 0]),
}
WIND = ('victor_sp1', 'victor_sp2')      # 開場停頓也算進起手
# 鎖定演出的動作格；順序由 src/data/victor.ts 的 track 指定
RUSH = dict(victor_sp2_rush=[('SP2', i) for i in range(9)], victor_airthrow_hold=[('AIR_THROW', i) for i in range(9)] + [('S2', 7)])
FX, FX_CELL, FX_BOX = [f'FX0{i}' for i in range(1, 8)], 300, 444
def load():
    out = {}; fx = {}
    with zipfile.ZipFile(ZIP) as z:
        names = {os.path.basename(n): n for n in z.namelist()}
        for q in json.loads(z.read(names['victor_manifest.json'])):
            im = Image.open(io.BytesIO(z.read(names[os.path.basename(q['file'])]))).convert('RGBA'); k = q['id']; assert q['sourceFacing'] == 'right' and len(q['frames']) == 9
            if q['type'] == 'effect':
                for i, f in enumerate(q['frames']):
                    c = im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])); o = Image.new('RGBA', (FX_BOX, FX_BOX)); o.paste(c, (round(FX_BOX / 2 - f['pivotX']), round(FX_BOX / 2 - f['pivotY']))); fx[FX.index(k), i] = o.resize((FX_CELL, FX_CELL), Image.LANCZOS)
                continue
            assert (q['anchor'] == 'air') == (k in AIR)
            for i, f in enumerate(q['frames']):
                a = np.asarray(im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))).copy(); a[a[..., 3] < 6] = 0
                L, n = label(a[..., 3] > 0); box = np.bincount(L.ravel(), minlength=n + 1)      # 相鄰格掉進來、貼著邊緣的小碎片
                for j in (set(L[0]) | set(L[-1]) | set(L[:, 0]) | set(L[:, -1])) - {0}:
                    if box[j] < 260: a[L == j] = 0
                ys, xs = np.where(a[..., 3] > 0); x0, y0 = int(xs.min()), int(ys.min()); foot = int(np.where((a[..., 3] > 128).any(1))[0].max()) if (k, i) in GROUND else f['pivotY']
                out[k, i] = Image.fromarray(a[y0:ys.max() + 1, x0:xs.max() + 1], 'RGBA'), (f['pivotX'] - x0, foot - y0)
    return out, fx
def _alt(q): return parts.alt('victor', f'art-{q[0][0]}-{q[0][1]}', q[1])
def _save(q): im, path = q; im.save(path, quality=90, method=5, alpha_quality=95)
def _page(src, use, pos, size): o = Image.new('RGBA', size); [o.paste(src[u], p) for u, p in zip(use, pos)]; return o
def build(base, idle, pack, out):
    """base：這一頁第一格的影格編號；idle：既有站姿高度（邏輯單位）"""
    src, fx = load(); use = sorted(src); ix = {u: base + j for j, u in enumerate(use)}; assert len(use) == 153 and len(fx) == 63
    used = {(k, i) for k, *p in SEQ.values() for l in p for i in l} | {u for l in RUSH.values() for u in l}; assert used == set(use), ('有取圖框沒有用到', set(use) - used)
    lift = lambda u: round(WAIST * PX(u), 1) if u[0] in AIR else 0
    fit = lambda u, im: im.resize([max(1, round(n * OUT_PX / PX(u))) for n in im.size], Image.LANCZOS); p1 = {u: fit(u, src[u][0]) for u in use}
    pos, size = pack([p1[u].size for u in use], 4096); assert max(size) <= 4096, size; tex = {p: f'victor_arts_{p}.webp' for p in ('p1', 'p2')}
    sheet = Image.new('RGBA', (FX_CELL * 9, FX_CELL * len(FX))); [sheet.paste(im, (i * FX_CELL, g * FX_CELL)) for (g, i), im in fx.items()]
    with ProcessPoolExecutor(4) as ex:
        p2 = {u: fit(u, im) for u, im in zip(use, ex.map(_alt, [(u, src[u][0]) for u in use], chunksize=6))}
        list(ex.map(_save, [*((_page(p, use, pos, size), os.path.join(out, tex[n])) for n, p in (('p1', p1), ('p2', p2))), (sheet, os.path.join(out, 'victor_sonic.webp'))]))
    A = {n: dict(loop=False, **(dict(wind=True) if n in WIND else {}), frames=[dict(f=ix[k, i], phase=ph, ticks=3) for ph, l in zip('sar', p) for i in l], events=[]) for n, (k, *p) in SEQ.items()}
    for n, l in RUSH.items(): A[n] = dict(loop=False, frames=[dict(f=ix[u], phase='r', ticks=1) for u in l], events=[])
    print('arts', size, len(use), 'fx', sheet.size); return dict(scale=OUT_PX, scales=[round(1 / OUT_PX, 6)] * len(use), ids=[f'{k}-{i}' for k, i in use], textures=tex, rects=[[*p, *p1[u].size] for u, p in zip(use, pos)], pivots=[(round(src[u][1][0] * OUT_PX / PX(u), 1), round((src[u][1][1] + lift(u)) * OUT_PX / PX(u), 1)) for u in use]), A
