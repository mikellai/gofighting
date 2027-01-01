"""DIEGO 六鍵版的十二組普通技、方向技、特殊技與超必殺：依 DIEGO_Claude_Kit.zip 的 diego_manifest.json 取圖，23 組動作共 207 格全部使用。
由 specials.py 併入 public/assets/specials/diego.json 的 arts（獨立一頁，每格各記倍率）。原圖面向右，不需鏡像。輕拳與重拳沿用 fighters/diego 的出拳圖。
另把 7 組獨立特效共 63 格排成 diego_impact.webp：每列一組、每格以清單的定位點置中，編號為 組序 × 9 ＋ 格序。
各階段的格數依 src/data/diego.ts 的步數排列；改了出招步數要同步調整 SEQ，tests/unit/diegoart.test.ts 會逐格核對。"""
import io, json, os, zipfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, label
import parts
ZIP = os.path.join(parts.ROOT, 'provide_data', '0101', 'DIEGO_Claude_Kit.zip')
# 每邏輯單位的像素數 = 待機圖的 2.86 × 各組頭部大小；以頭部多尺度比對量出，再以站姿總高核對
HEAD = dict(stand_mp=1.00, stand_mk=1.00, stand_lk=1.04, stand_hk=.98, crouch_mp=1.31, crouch_mk=1.38, crouch_lk=1.42, crouch_hk=1.25, jump_mp=1.14, jump_mk=1.17, jump_lk=1.17, jump_hk=1.17, S1=1.04, S2=1.08, S3=1.01, S4=1.05, S5=1.03, CH=1.04, SP1=1.01, SP2=1.01, CMD1=1.04, CMD2=1.06, CMD3=1.06)
BASE = 2.86
# 同一組裡人物大小不同的格，再個別放大（>1）或縮小（<1）
FIX = {}
# 空中格的定位點在身體中心：該格身體中心離基準點的高度（邏輯單位）
WAIST = 82
LIFT = {}
# 這些格改以身體最低處貼齊基準點，高度全由物理決定
GROUND = {('S3', 4), ('S3', 5), ('S3', 6)}
PX = lambda u: BASE * HEAD[u[0]] / FIX.get(u, 1)
OUT_PX = 2.5      # 圖集統一縮到每單位這麼多像素，單頁才不會超過 4096
seq = lambda *k: [f for f, n in k for _ in range(n)]
SEQ = {
    '5MP': ('stand_mp', [0, 1, 2, 3], [4, 5], [6, 7, 8]), '5LK': ('stand_lk', [0, 1, 2, 3], [4], [5, 6, 7, 8]), '5MK': ('stand_mk', [0, 1, 2, 3], [4], [5, 6, 7, 8]), '5HK': ('stand_hk', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    '2MP': ('crouch_mp', [0, 1, 2, 3], [4], [5, 6, 7, 8]), '2LK': ('crouch_lk', [0, 1, 2], [3, 4], [5, 6, 7, 8]), '2MK': ('crouch_mk', [0, 1, 2, 3], [4, 5], [6, 7, 8]), '2HK': ('crouch_hk', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    'jMP': ('jump_mp', [0, 1, 2, 3], [4, 5], [6, 7, 8]), 'jLK': ('jump_lk', [0, 1, 2], [3, 4], [5, 6, 7, 8]), 'jMK': ('jump_mk', [0, 1, 2, 3], [4, 5], [6, 7, 8]), 'jHK': ('jump_hk', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    'diego_step': ('CMD1', [0, 1, 2, 3], [4, 5], [6, 7, 8]), 'diego_drop': ('CMD2', [0, 1, 2, 3], [4, 5], [6, 7, 8]), 'diego_counter': ('CMD3', [0, 1, 2, 3, 4], [5, 6], [7, 8]),
    'diego_s1': ('S1', [0, 1, 2, 3], [4, 5], [6, 7, 8]), 'diego_s2': ('S2', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    # 收招逐步對應：下降、接地才播第 8 張
    **{f'diego_s3_{v}': ('S3', [0, 1, 2, 3], [4, 5], seq((5, 3), (6, f - 3), (7, l - 5), (8, 5))) for v, (f, l) in dict(l=(12, 13), m=(14, 15), h=(17, 18), ex=(16, 17)).items()},
    'diego_s4': ('S4', [0, 1, 2, 3, 4], [5, 6], [7, 8]), 'diego_s5': ('S5', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    'diego_ch': ('CH', seq((0, 5), (1, 7), (2, 8), (3, 8), (4, 8), (5, 8), (4, 8), (5, 8)), [], [6, 7, 8]),
    # 各段起點見 src/data/diego.ts 的 BEAT
    'diego_sp1': ('SP1', [0, 1], seq((2, 10), (3, 10), (4, 10), (5, 10), (6, 14), (7, 16)), [8]),
    'diego_sp2': ('SP2', [0, 0], [1], [1, 0]),
}
WIND = ('diego_sp1', 'diego_sp2')      # 開場停頓也算進起手
# 鎖定演出的動作格；順序由 src/data/diego.ts 的 track 指定
RUSH = dict(diego_sp2_rush=[('SP2', i) for i in range(9)])
FX, FX_CELL, FX_BOX = [f'FX0{i}' for i in range(1, 8)], 300, 444
def load():
    out = {}; fx = {}; air = {}
    with zipfile.ZipFile(ZIP) as z:
        names = {os.path.basename(n): n for n in z.namelist()}
        for q in json.loads(z.read(names['diego_manifest.json'])):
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
                a[~binary_dilation(a[..., 3] > 110, iterations=5)] = 0      # 出拳格背景的淡色雜點
                ys, xs = np.where(a[..., 3] > 0); x0, y0 = int(xs.min()), int(ys.min()); foot = int(np.where((a[..., 3] > 128).any(1))[0].max()) if (k, i) in GROUND else f['pivotY']
                air[k, i] = f['anchor'] == 'air' and (k, i) not in GROUND; out[k, i] = Image.fromarray(a[y0:ys.max() + 1, x0:xs.max() + 1], 'RGBA'), (f['pivotX'] - x0, foot - y0)
    return out, fx, air
def _alt(q): return parts.alt('diego', f'art-{q[0][0]}-{q[0][1]}', q[1])
def _save(q): im, path = q; im.save(path, quality=90, method=5, alpha_quality=95)
def _page(src, use, pos, size): o = Image.new('RGBA', size); [o.paste(src[u], p) for u, p in zip(use, pos)]; return o
def build(base, idle, pack, out):
    """base：這一頁第一格的影格編號；idle：既有站姿高度（邏輯單位）"""
    src, fx, air = load(); use = sorted(src); ix = {u: base + j for j, u in enumerate(use)}; assert len(use) == 207 and len(fx) == 63
    used = {(k, i) for k, *p in SEQ.values() for l in p for i in l} | {u for l in RUSH.values() for u in l}; assert used == set(use), ('有取圖框沒有用到', set(use) - used)
    lift = lambda u: round((LIFT[u[0]][u[1]] if u[0] in LIFT else WAIST) * PX(u), 1) if air[u] else 0
    fit = lambda u, im: im.resize([max(1, round(n * OUT_PX / PX(u))) for n in im.size], Image.LANCZOS); p1 = {u: fit(u, src[u][0]) for u in use}
    pos, size = pack([p1[u].size for u in use], 4096); assert max(size) <= 4096, size; tex = {p: f'diego_arts_{p}.webp' for p in ('p1', 'p2')}
    sheet = Image.new('RGBA', (FX_CELL * 9, FX_CELL * len(FX))); [sheet.paste(im, (i * FX_CELL, g * FX_CELL)) for (g, i), im in fx.items()]
    with ProcessPoolExecutor(4) as ex:
        p2 = {u: fit(u, im) for u, im in zip(use, ex.map(_alt, [(u, src[u][0]) for u in use], chunksize=6))}
        list(ex.map(_save, [*((_page(p, use, pos, size), os.path.join(out, tex[n])) for n, p in (('p1', p1), ('p2', p2))), (sheet, os.path.join(out, 'diego_impact.webp'))]))
    A = {n: dict(loop=False, **(dict(wind=True) if n in WIND else {}), frames=[dict(f=ix[k, i], phase=ph, ticks=3) for ph, l in zip('sar', p) for i in l], events=[]) for n, (k, *p) in SEQ.items()}
    for n, l in RUSH.items(): A[n] = dict(loop=False, frames=[dict(f=ix[u], phase='r', ticks=1) for u in l], events=[])
    print('arts', size, len(use), 'fx', sheet.size); return dict(scale=OUT_PX, scales=[round(1 / OUT_PX, 6)] * len(use), ids=[f'{k}-{i}' for k, i in use], textures=tex, rects=[[*p, *p1[u].size] for u, p in zip(use, pos)], pivots=[(round(src[u][1][0] * OUT_PX / PX(u), 1), round((src[u][1][1] + lift(u)) * OUT_PX / PX(u), 1)) for u in use]), A
