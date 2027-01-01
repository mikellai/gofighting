"""REX 六鍵版的中攻擊、特殊技、派生、疾走與超必殺：依 REX_Claude_Kit.zip 的 rex_manifest.json 取圖，20 組、每組九格，共 180 格全部使用。
由 specials.py 併入 public/assets/specials/rex.json 的 arts（獨立一頁，每格各記倍率）。原圖面向右，不需鏡像。
各階段的格數依 src/data/rex.ts 的步數排列；改了出招步數要同步調整 SEQ，tests/unit/rexart.test.ts 會逐格核對。"""
import io, json, os, zipfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, gaussian_gradient_magnitude, label
from skimage.segmentation import watershed
import parts
from parts import hsv, near, tint
ZIP = os.path.join(parts.ROOT, 'provide_data', '0101', 'REX_Claude_Kit.zip')
NORMAL = dict(stand_mp='5MP', stand_mk='5MK', crouch_mp='2MP', crouch_mk='2MK', jump_mp='jMP', jump_mk='jMK')
AIR = ('jump_mp', 'jump_mk')
# 每邏輯單位的像素數 = 待機圖的 3.5 × 各組頭部大小。清單的 scale 只對齊總高度，直接套用會讓頭和手忽大忽小；以待機圖的頭部多尺度比對量出
HEAD = dict(stand_mp=.96, stand_mk=.83, crouch_mp=1.2, crouch_mk=1.04, jump_mp=1.05, jump_mk=.88, S1=.92, S2=.89, S3=.95, S4=.89, S5=.89, S5_LK=.88, S5_MK=.87, S5_HK=.845, CH=1., CH_P=.93, CH_MK=.9, CH_HK=.88, SP1=.93, SP2=.86)
BASE = 3.5
# 同一組裡人物畫得較小的格，再個別放大；雙龍爆炎拳的兩次昇擊原圖比同組站姿小一成多
FIX = {('SP1', 3): 1.13, ('SP1', 5): 1.04, ('SP1', 6): 1.2, ('SP1', 7): 1.04}
PX = lambda u: BASE * HEAD[u[0]] / FIX.get(u, 1)
OUT_PX = 2.95      # 圖集統一縮到每單位這麼多像素，單頁才不會超過 4096
WAIST = 78      # 空中組的定位點在腰部；既有跳躍圖的腰帶離基準點這麼高（邏輯單位）
seq = lambda *k: [f for f, n in k for _ in range(n)]
# 旋風踢：每段先伸腿、再轉身，火焰飛踢與火弧踢輪流
spin = lambda n: [c for i in range(n) for c in ((3, 4), (5, 4))[i % 2]]
SEQ = {
    **{n: (k, [0, 1, 2, 3], [4], [5, 6, 7, 8]) for k, n in NORMAL.items()},      # 第 5 張為主要接觸姿勢
    'rex_s1': ('S1', [0, 1, 2, 3, 4, 5], [6], [6, 7, 7, 8]),                      # 第 7 張離手時才出現獨立火球
    # 收招逐步對應：下降、接地才播第 8 張
    **{f'rex_s2_{v}': ('S2', [0, 1, 2], a, seq((5, f // 2), (6, f - f // 2), (7, 7), (8, l))) for v, (a, f, l) in dict(l=([3, 4, 5], 14, 7), m=([3, 4, 5, 5], 16, 9), h=([3, 4, 5, 5, 5], 20, 11), ex=([3, 4, 5, 5, 5], 16, 11)).items()},
    **{f'rex_s3_{v}': ('S3', [0, 1, 2], spin(n), [6, 7, 8]) for v, n in dict(l=2, m=3, h=5, ex=7, l_r=3, m_r=4, h_r=6).items()},
    **{f'rex_s3a_{v}': ('S3', [1, 2], spin(n), [6]) for v, n in dict(l=2, m=3, h=5, ex=7).items()},
    'rex_s4': ('S4', [0, 1, 2, 3, 4], [5, 5, 5, 6, 6], [6, 7, 8]),
    'rex_s5': ('S5', [0, 1, 2, 3], [4, 5], [6, 7, 8, 1, 0]),                       # 沒有派生時放腿回架勢
    'rex_s5_lk': ('S5_LK', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    'rex_s5_mk': ('S5_MK', [0, 1, 2, 3, 4], [5, 6], [7, 8]),
    'rex_s5_hk': ('S5_HK', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    'rex_ch': ('CH', seq((0, 1), (1, 1), (2, 2), (3, 4), (4, 4), (5, 4), (6, 4), (7, 2), (8, 2)), [], []),
    'rex_ch_stop': ('CH', [], [], [7, 8]),
    'rex_ch_p': ('CH_P', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    'rex_ch_mk': ('CH_MK', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    'rex_ch_hk': ('CH_HK', [0, 1, 2, 3], [4], [5, 6, 7, 8]),
    # 腹拳、蹲身、第一次昇擊、落地、再發力、第二次昇擊；逐步對應
    'rex_sp1': ('SP1', [0, 1, 1], seq((2, 8), (('S2', 2), 9), (3, 24), (4, 4), (5, 5), (6, 16)), seq((6, 4), (7, 12), (8, 14))),
    'rex_sp2': ('SP2', [0, 0, 1, 1], [2], [2, 3, 1, 0]),
}
WIND = ('rex_sp1', 'rex_sp2')      # 開場停頓也算進起手
# 紅蓮炎龍亂舞的動作格：SP2 九張，接疾走重拳、側踢、飛膝、昇擊與旋風踢的姿勢；順序由 src/data/rex.ts 的 RUSH.track 指定
RUSH = [('SP2', i) for i in range(9)] + [('CH_P', 5), ('S5', 4), ('CH_MK', 5), ('S2', 4), ('S3', 3), ('S3', 5)]
ORB_X, ORB_Y = 283, 200      # S1 第 7 格離手的火球從這裡開始；這一格改由飛行物繪製
def load():
    out = {}; orb = None
    with zipfile.ZipFile(ZIP) as z:
        names = {os.path.basename(n): n for n in z.namelist()}
        for q in json.loads(z.read(names['rex_manifest.json'])):
            im = Image.open(io.BytesIO(z.read(names[os.path.basename(q['file'])]))).convert('RGBA'); k = q['id']; assert q['sourceFacing'] == 'right' and (q['anchor'] == 'air') == (k in AIR)
            for i, f in enumerate(q['frames']):
                a = np.asarray(im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))).copy(); px = f['pivotX']; W = f['w']; a[a[..., 3] < 6] = 0
                L, n = label(a[..., 3] > 0); box = np.bincount(L.ravel(), minlength=n + 1)      # 相鄰格掉進來、貼著邊緣的小碎片
                for j in (set(L[0]) | set(L[-1]) | set(L[:, 0]) | set(L[:, -1])) - {0}:
                    if box[j] < 260: a[L == j] = 0
                if (k, i) == ('CH_MK', 4): a[..., 3] = (a[..., 3] * np.clip((W - 1 - np.arange(W)) / 26, 0, 1)).astype(np.uint8)      # 火焰碰到格邊被切齊，改為淡出
                if (k, i) == ('S1', 6): orb = a[:ORB_Y, ORB_X:].copy(); a[:ORB_Y, :, 3] = (a[:ORB_Y, :, 3] * np.clip((ORB_X + 2 - np.arange(W)) / 10, 0, 1)).astype(np.uint8)
                ys, xs = np.where(a[..., 3] > 0); x0, y0 = int(xs.min()), int(ys.min())
                out[k, i] = Image.fromarray(a[y0:ys.max() + 1, x0:xs.max() + 1], 'RGBA'), (px - x0, f['pivotY'] - y0), (x0, y0)
    return out, orb
# P2 換色用的標記：夾克與褲子顏色相同，逐格標出腰帶（x, y）與抬腿的膝或腳（x, y，可有多組）；單位為取圖框的 0.47 倍
Z = .47
MARK = {
    'stand_mp': [(71, 96), (58, 94), (68, 93), (78, 95), (95, 95), (87, 93), (76, 95), (70, 92), (72, 95)],
    'stand_mk': [(67, 82), (56, 82), (38, 78, 80, 70), (42, 75, 105, 70), (53, 73, 160, 70), (50, 78, 100, 60), (42, 78, 85, 73), (38, 80), (62, 80)],
    'crouch_mp': [(72, 112, 118, 105), (58, 112, 115, 100), (75, 110, 120, 100), (70, 115, 120, 95), (65, 110, 125, 102), (65, 110, 130, 100), (65, 110, 128, 102), (70, 112, 125, 100), (72, 112, 120, 102)],
    'crouch_mk': [(62, 90, 105, 95), (60, 93, 115, 85), (72, 90, 135, 85), (70, 85, 130, 82), (60, 82, 180, 110), (60, 90, 175, 110, 112, 74), (62, 90, 125, 85), (70, 88, 125, 85), (65, 92, 120, 95)],
    'jump_mp': [(50, 88), (48, 90, 90, 95), (55, 83, 95, 95), (55, 85, 95, 95), (53, 83, 92, 95), (35, 85, 80, 95), (38, 80, 80, 95), (47, 88, 90, 95), (50, 88, 90, 95)],
    'jump_mk': [(50, 80), (52, 83, 85, 85), (55, 85, 90, 70), (38, 82, 85, 70), (60, 80, 160, 115), (45, 83, 160, 125, 88, 84), (52, 82, 125, 140), (48, 82), (42, 82)],
    'S1': [(68, 82), (67, 80), (72, 78), (60, 83), (55, 83), (75, 82), (60, 82), (65, 87), (65, 82)],
    'S2': [(67, 84), (70, 78, 110, 86), (70, 78), (70, 83), (70, 78), (53, 102, 95, 108), (75, 80), (70, 78, 110, 84), (67, 83)],
    'S3': [(70, 88), (70, 87, 95, 92), (58, 80, 100, 70), (70, 67, 165, 63), (80, 75), (65, 75, 165, 57), (48, 78, 90, 70), (75, 85, 125, 93), (75, 87)],
    'S4': [(68, 85), (75, 77, 110, 80), (85, 68, 125, 80), (45, 70, 78, 77, 80, 60), (82, 87, 70, 20, 18, 14, 14, 48), (67, 72), (68, 73), (80, 73, 125, 80), (67, 83)],
    'S5': [(70, 85), (55, 82), (40, 78, 80, 77), (40, 75, 75, 63), (50, 80, 140, 70), (45, 78, 145, 97), (43, 80, 95, 75), (45, 78, 90, 73), (42, 82, 85, 76)],
    'S5_LK': [(42, 78, 85, 70), (45, 80, 80, 87), (55, 80), (50, 80), (55, 80), (52, 85), (58, 83), (50, 80), (58, 83)],
    'S5_MK': [(45, 82, 85, 78), (47, 78, 82, 62), (42, 78, 100, 25), (38, 90, 66, 15, 80, 20), (40, 78, 105, 30), (50, 78, 120, 55), (48, 78, 125, 110), (57, 75), (70, 78)],
    'S5_HK': [(47, 82, 82, 80), (50, 80), (72, 82), (55, 78, 92, 72), (45, 78, 110, 20), (40, 80, 93, 20), (45, 78, 90, 70), (50, 78), (65, 80)],
    'CH': [(72, 90), (55, 88), (60, 75, 115, 88), (105, 70, 145, 84), (118, 68, 160, 80), (65, 68, 100, 84), (110, 73), (80, 75), (72, 87)],
    'CH_P': [(85, 73, 115, 88), (65, 75), (90, 77), (103, 78), (105, 80), (95, 75), (90, 80), (78, 80), (67, 82)],
    'CH_MK': [(100, 72, 125, 82), (85, 70), (70, 70, 105, 87), (75, 77, 115, 80), (65, 75, 115, 70), (53, 73, 100, 72), (50, 77, 90, 82), (75, 80), (68, 82)],
    'CH_HK': [(100, 70, 125, 84), (85, 73), (60, 75, 110, 82), (60, 77, 110, 76), (50, 75, 170, 40), (50, 72, 120, 70), (50, 73, 110, 78), (72, 80), (75, 78)],
    'SP1': [(70, 85), (68, 85), (85, 75), (68, 88, 105, 95), (65, 75, 120, 77), (80, 80), (70, 100, 105, 115), (60, 77), (70, 83)],
    'SP2': [(70, 78), (115, 65), (100, 70), (85, 73), (45, 80, 145, 20, 86, 50), (45, 82, 93, 62), (85, 65), (80, 105, 125, 112), (60, 70, 120, 75, 116, 56)],
}
UP = {('S4', 4): (-.75, .65)}      # 上半身朝向；倒翻時頭在左下方
def seg(xx, yy, a, b):
    """點到線段的距離"""
    d = np.subtract(b, a).astype(float); t = np.clip(((xx - a[0]) * d[0] + (yy - a[1]) * d[1]) / max(1., d @ d), 0, 1); return np.hypot(xx - a[0] - t * d[0], yy - a[1] - t * d[1])
def alt(u, im, off):
    """P2 配色：夾克暗紅、褲子橄欖、金髮、藍手套，與既有 P2 相同；火焰維持原色"""
    a = np.asarray(im, float) / 255; rgb = a[..., :3].copy(); h, s, v = hsv(rgb); H, W = v.shape; yy, xx = np.mgrid[:H, :W]; soft = lambda m: gaussian_filter(m.astype(float), .6); op = a[..., 3] > .35
    m = MARK[u[0]][u[1]]; bx, by = m[0] / Z - off[0], m[1] / Z - off[1]; ux, uy = UP.get(u, (0, -1)); n = np.hypot(ux, uy); ux, uy = ux / n, uy / n
    up = (xx - bx) * ux + (yy - by) * uy; cool = near(h, 290, 62, 12) * np.clip((s - .08) / .06, 0, 1); dark = (cool > .5) & (v < .42) & op; k = HEAD[u[0]] / .9
    leg = np.min([np.full((H, W), 999.)] + [seg(xx, yy, (bx + 16 * k, by + 12 * k) if u not in UP else (bx, by - 20), (m[j] / Z - off[0], m[j + 1] / Z - off[1])) for j in range(2, len(m), 2)], 0)
    hair = (cool > .5) & (v > .44) & (s < .5) & op & (up > 62 * k); L, c = label(hair); size = np.bincount(L.ravel(), minlength=c + 1); size[0] = 0      # 銀髮：離腰帶夠遠的最大亮塊
    far = np.array([0] + [np.hypot(xx[L == j].mean() - bx, yy[L == j].mean() - by) if size[j] > 30 else 0 for j in range(1, c + 1)]); size[(far < 78 * k) | (far > 215 * k)] = 0; top = L == size.argmax(); hx, hy = xx[top].mean(), yy[top].mean()
    around = np.hypot(xx - hx, yy - hy); mk = np.zeros((H, W), int)
    mk[dark & (up > 24 * k) & (leg > 46 * k) & (around > 46 * k)] = 1; mk[dark & (up < -22 * k)] = 2; mk[dark & (leg < 15 * k)] = 2
    mk[hair & (around < 46 * k)] = 3; mk[op & (cool < .2) & (v > .3)] = 4; mk[(s < .2) & (v > .55) & op & (around > 50 * k)] = 4
    w = watershed(gaussian_gradient_magnitude(rgb @ (.3, .59, .11), 1.) + .02 * (leg < 30 * k), mk, mask=op)
    J, P, Hr = (soft(w == j) for j in (1, 2, 3)); cloth = cool * np.clip((.5 - v) / .08, 0, 1); crown = cool * soft(around < 52 * k) * np.maximum(Hr, soft((around < 44 * k) & (v > .3)))
    J, P = J * (1 - crown), P * (1 - crown); rest = np.clip(1 - J - P - crown, 0, 1) * cloth; J = J + rest * (up > 0) * (leg > 24 * k); P = P + rest * ~((up > 0) & (leg > 24 * k))
    fire = np.clip((gaussian_filter((near(h, 34, 24) > .5) * (s > .45) * (v > .9) * 1., 3) - .3) / .2, 0, 1); glove = near(h, 357, 13) * np.clip((s - .7) / .08, 0, 1) * (v > .2) * (1 - fire)
    out = tint(rgb, cloth * J, (30, 8, 16), (112, 26, 38), (196, 84, 76), .02, .42); out = tint(out, cloth * P, (18, 20, 12), (74, 78, 46), (142, 142, 92), .02, .42)
    out = tint(out, crown, (92, 48, 16), (222, 164, 62), (255, 240, 178), .25, .92); out = tint(out, glove, (8, 14, 48), (30, 66, 164), (150, 200, 255), .03, .55)
    return Image.fromarray((np.dstack([out, a[..., 3]]) * 255).clip(0, 255).round().astype(np.uint8), 'RGBA')
def _alt(q): return alt(*q)
def _save(q): im, path = q; im.save(path, quality=90, method=5, alpha_quality=95)
def _page(src, use, pos, size): o = Image.new('RGBA', size); [o.paste(src[u], p) for u, p in zip(use, pos)]; return o
def build(base, idle, pack, out):
    """base：這一頁第一格的影格編號；idle：既有站姿高度（邏輯單位）"""
    src, orb = load(); use = sorted(src); ix = {u: base + j for j, u in enumerate(use)}; assert len(use) == 180
    cel = lambda k, i: i if isinstance(i, tuple) else (k, i); used = {cel(k, i) for k, *p in SEQ.values() for l in p for i in l} | set(RUSH); assert used == set(use), ('有取圖框沒有用到', set(use) - used)
    lift = lambda u: round(WAIST * PX(u), 1) if u[0] in AIR else 0
    fit = lambda u, im: im.resize([max(1, round(n * OUT_PX / PX(u))) for n in im.size], Image.LANCZOS); p1 = {u: fit(u, src[u][0]) for u in use}
    pos, size = pack([p1[u].size for u in use], 4096); assert max(size) <= 4096, size; tex = {p: f'rex_arts_{p}.webp' for p in ('p1', 'p2')}
    with ProcessPoolExecutor(4) as ex:
        p2 = {u: fit(u, im) for u, im in zip(use, ex.map(_alt, [(u, src[u][0], src[u][2]) for u in use], chunksize=6))}
        list(ex.map(_save, [(_page(p, use, pos, size), os.path.join(out, tex[n])) for n, p in (('p1', p1), ('p2', p2))]))
    A = {n: dict(loop=False, **(dict(wind=True) if n in WIND else {}), frames=[dict(f=ix[cel(k, i)], phase=ph, ticks=3) for ph, l in zip('sar', p) for i in l], events=[]) for n, (k, *p) in SEQ.items()}
    A['rex_sp2_rush'] = dict(loop=False, frames=[dict(f=ix[u], phase='r', ticks=1) for u in RUSH], events=[])
    # 火球本體：只留主體，邊緣淡出，放大兩倍
    L, n = label(orb[..., 3] > 0); w = np.bincount(L.ravel(), minlength=n + 1); w[0] = 0; ys, xs = np.where(L == w.argmax()); y0, y1 = max(0, ys.min() - 4), ys.max() + 5; o = orb[y0:y1].astype(float); o[..., 3] *= np.clip(np.arange(o.shape[1]) / 16, 0, 1)
    Image.fromarray(o.round().astype(np.uint8), 'RGBA').resize((o.shape[1] * 2, o.shape[0] * 2), Image.LANCZOS).save(os.path.join(out, 'rex_flame.webp'), quality=92, method=5, alpha_quality=96)
    print('arts', size, len(use), 'orb', o.shape[:2]); return dict(scale=OUT_PX, scales=[round(1 / OUT_PX, 6)] * len(use), ids=[f'{k}-{i}' for k, i in use], textures=tex, rects=[[*p, *p1[u].size] for u, p in zip(use, pos)], pivots=[(round(src[u][1][0] * OUT_PX / PX(u), 1), round((src[u][1][1] + lift(u)) * OUT_PX / PX(u), 1)) for u in use]), A
