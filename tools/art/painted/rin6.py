"""RIN 六鍵版的中攻擊、特殊技、移動技與超必殺：依 RIN_Claude_Kit_v2.zip 的 rin_manifest.json 取圖，16 組、每組九格，共 144 格全部使用。
由 specials.py 併入 public/assets/specials/rin.json 的 arts（獨立一頁，每格各記倍率）。原圖面向左，先鏡像成面向右。
各階段的格數依 src/data/rin.ts 的步數排列；改了出招步數要同步調整 SEQ，tests/unit/rinart.test.ts 會逐格核對。"""
import io, json, os, zipfile
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, label
import parts
from parts import hsv, near, split, tint
ZIP = os.path.join(parts.ROOT, 'provide_data', '1231_2', 'RIN_Claude_Kit_v2.zip')
NORMAL = dict(stand_mp='5MP', stand_mk='5MK', crouch_mp='2MP', crouch_mk='2MK', jump_mp='jMP', jump_mk='jMK')
AIR = ('jump_mp', 'jump_mk', 'STOMP', 'WALL')
# 每邏輯單位的像素數 = FACE × 各組臉部大小。清單的 scale 只對齊總高度，直接套用會讓頭和手忽大忽小；
# 這裡以待機圖（3.5 像素／單位，臉為 1.08 倍）為基準，用臉部比對量出各組大小，逐組除回來
FACE = 3.5 / 1.08
HEAD = dict(stand_mp=.99, stand_mk=.95, crouch_mp=1.16, crouch_mk=1.18, jump_mp=1.10, jump_mk=1.04, S1=.94, S2=.95, S3=.92, S4=.95, SP1=.99, SP2=.95, CH=.93, STOMP=1.03, WALL=.94, AXE=.91)
PX = lambda k: FACE * HEAD[k]
# 空中組的定位點在腰部；既有跳躍圖的腰帶離基準點這麼高（邏輯單位）
WAIST = 80
seq = lambda *k: [f for f, n in k for _ in range(n)]
# 連環腿：低、中、高位輪流出腳，中間收膝；每段三格，末段停在高踢
def kicks(n): return [c for i in range(n - 1) for c in ((2, 2, 3), (4, 4, 5), (6, 6, 5))[i % 3]] + [6, 6, 6]
spin = lambda n: [3, 4, 5] * n
SEQ = {
    **{n: (k, [0, 1, 2, 3], [4], [5, 6, 7, 8]) for k, n in NORMAL.items()},      # 第 5 張為主要伸展姿勢
    'rin_s1': ('S1', [0, 1, 2, 3, 4, 5], [6], [6, 7, 7, 8]),                      # 第 7 張離手時才出現獨立氣彈
    **{f'rin_s2_{v}': ('S2', [0, 1], kicks(n), [7, 8]) for v, n in dict(l=4, m=6, h=8, ex=12).items()},
    **{f'rin_s3_{v}': ('S3', [0, 1, 2], spin(n), [6, 7, 8]) for v, n in dict(l=2, m=4, h=6, ex=8).items()},
    # 收招逐步對應：下降、接地才播第 8 張
    **{f'rin_s4_{v}': ('S4', [0, 1, 2], [3, 4, 4, 5], seq((6, a), (7, 7), (8, b))) for v, (a, b) in dict(l=(9, 7), m=(13, 9), h=(17, 11), ex=(13, 11)).items()},
    'rin_sp1': ('SP1', [0, 1, 2], [3, 3, 4, 4, 5, 5, 5, 5, 5, 6], [7, 8]),
    'rin_sp2': ('SP2', [0, 0, 1, 1], [1, 1, 2], [2, 2, 1, 0]),
    'rin_ch': ('CH', seq(*zip(range(9), (1, 1, 2, 2, 3, 2, 2, 1, 1))), [], []),
    'rin_stomp': ('STOMP', [0, 1, 2, 3], [4, 5], [6, 7, 8]),
    'rin_axe': ('AXE', [0, 1, 2, 3, 4], [5, 6], [6, 7, 8]),
}
WIND = ('rin_sp1', 'rin_sp2')      # 開場停頓也算進起手
# 鳳凰亂舞的動作格：SP2 九張，接連環腿與昇月踢的姿勢；順序由 src/data/rin.ts 的 RUSH.track 指定
RUSH = [('SP2', i) for i in range(9)] + [('S2', i) for i in (2, 3, 4, 5, 6)] + [('S4', i) for i in (3, 4, 5)]
WALL = (1, 1, 1, 2, 4, 5, 6, 6, 6)      # 三角跳躍每格步數：前四格貼牆，第 5 格蹬出
# S1 第 7 格離手的光球（鏡像後的左、上、右、下）；這一格改由飛行物繪製
ORB_W = 124
def load():
    out = {}; orb = None
    with zipfile.ZipFile(ZIP) as z:
        names = {os.path.basename(n): n for n in z.namelist()}
        for q in json.loads(z.read(names['rin_manifest.json'])):
            im = Image.open(io.BytesIO(z.read(names[os.path.basename(q['file'])]))).convert('RGBA'); k = q['id']; assert q['sourceFacing'] == 'left' and (q['anchor'] == 'air') == (k in AIR)
            for i, f in enumerate(q['frames']):
                a = np.asarray(im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])).transpose(Image.FLIP_LEFT_RIGHT)).copy(); px = f['w'] - f['pivotX']; a[a[..., 3] < 6] = 0
                L, n = label(a[..., 3] > 0); box = np.bincount(L.ravel(), minlength=n + 1)      # 相鄰格掉進來、貼著邊緣的小碎片
                for j in (set(L[0]) | set(L[-1]) | set(L[:, 0]) | set(L[:, -1])) - {0}:
                    if box[j] < 260: a[L == j] = 0
                if (k, i) == ('WALL', 4): c = a[:, :26].astype(int); a[:, :26][(c[..., :3].min(-1) > 120) & (np.ptp(c[..., :3], axis=-1) < 40)] = 0      # 鞋底殘留的白色牆面
                if (k, i) == ('S1', 6): orb = a[:, f['w'] - ORB_W:].copy(); a[..., 3] = (a[..., 3] * (1 - np.clip((np.arange(f['w']) - (f['w'] - ORB_W - 8)) / 10, 0, 1))).astype(np.uint8)
                ys, xs = np.where(a[..., 3] > 0); x0, y0 = int(xs.min()), int(ys.min())
                out[k, i] = Image.fromarray(a[y0:ys.max() + 1, x0:xs.max() + 1], 'RGBA'), (px - x0, f['pivotY'] - y0)
    return out, orb
# 抬腿的姿勢：大腿高過腰帶，上衣只算到腰帶前緣為止
RAISED = {'AXE': (2, 3, 4, 5, 7), 'S2': (1, 3, 4, 5, 6, 7), 'S4': (2, 3, 4, 5, 6), 'SP2': (2, 3, 4, 5, 6, 7), 'stand_mk': (2, 3, 4, 5, 6, 7), 'jump_mk': range(9), 'jump_mp': range(9), 'STOMP': range(9), 'WALL': (5, 6, 7), 'crouch_mk': range(9), 'S3': (3, 4, 5)}
# 前傾或伸腿時胸口超出腰帶前緣，直接標出範圍（裁切後的左、上、右、下）
CHEST = {('S3', 2): (110, 92, 262, 163), ('S3', 6): (95, 90, 245, 185), **{('STOMP', i): (100, 100, 222, 184) for i in (4, 5, 6)}, **{('crouch_mk', i): (100, 78, 216, 162) for i in range(3, 8)}}
def alt(u, im):
    """P2 配色：髮色青綠、上衣緋紅、褲子炭灰、腰帶金、護腕赭紅，與既有 P2 相同；紫色氣勁維持原色"""
    a = np.asarray(im, float) / 255; rgb = a[..., :3].copy(); h, s, v = hsv(rgb); H, W = v.shape; yy, xx = np.mgrid[:H, :W]; soft = lambda m: gaussian_filter(m.astype(float), .6); turned = u[0] == 'S3' and u[1] in (3, 4, 5)
    teal = near(h, 172, 36 if u[0] == 'HIT' else 24) * np.clip((s - .3) / .1, 0, 1); L, n = label(teal > .5); size = np.bincount(L.ravel(), minlength=n + 1); size[0] = 0; ys, xs = np.where(L == size.argmax()); k = xs > np.percentile(xs, 62); by, bx, edge = np.median(ys[k]), np.median(xs[k]), xs.max()      # 腰帶前端
    if turned: by = np.percentile(ys, 88)
    seed = near(h, 284, 30) * (s > .2) * (v > .86); glow = np.clip((gaussian_filter(seed, 3) - .24) / .2, 0, 1) * np.clip((v - .5) / .2, 0, 1)
    L, n = label((v > .9) & (s < .25) & near(h, 285, 45).astype(bool)); hit = np.bincount(L.ravel(), (glow > .5).ravel(), n + 1); size = np.bincount(L.ravel(), minlength=n + 1); ok = hit > size * .3; ok[0] = False; glow = np.maximum(glow, soft(ok[L]))      # 氣勁的白色核心
    violet = np.maximum(near(h, 268, 40, 8), near(h, 232, 22, 8)) * np.clip((s - .3) / .1, 0, 1); hair = violet * (1 - glow) * (1 - split(h, violet * (v > .1), 270, 3.))
    L, n = label(hair > .5); size = np.bincount(L.ravel(), minlength=n + 1); size[0] = 0; ok = size == size.max()      # 最大的一塊是頭髮，其餘只收緊鄰的髮絲
    dist = distance_transform_edt(~ok[L]); top0 = np.where(ok[L])[0].min(); flip = u[0] == 'S3' and u[1] in (2, 3, 4, 5)
    for j in np.where((size > 60) & ~ok)[0]:      # 髮圈把瀏海和馬尾隔開，要併回同一塊
        m = L == j; ok[j] = dist[m].min() < (45 if turned else 14) and (flip or np.where(m)[0].mean() < top0 + 82) and (size[j] > 400 or dist[m].max() < 30)
    body = soft(ok[L])
    if not flip: body = body * soft((yy < by - 6) | (xx < bx - 70))
    stray = soft((hair > .5) & (body < .5) & (v > .48) & (h > 272)) if u[0] not in ('STOMP', 'jump_mp', 'jump_mk', 'crouch_mk', 'crouch_mp') else 0      # 不屬於頭髮、又比布料亮的紫色都是氣勁
    glow = np.maximum(np.maximum(glow * (1 - body), stray), soft((a[..., 3] < .85) & (a[..., 3] > 0) & (h > 262) & (h < 310)) * (1 - body)); violet *= 1 - glow
    hair = np.minimum(violet, body); cloth = violet * (1 - body)
    wrap = cloth * split(h, cloth * (v > .15), 252, 2.); up = (yy > by) if turned else (yy < by + 4)
    if u[1] in RAISED.get(u[0], ()): lean = np.clip(by - yy - 10, 0, 60) * 1.2 if u[0] in ('STOMP', 'crouch_mk', 'jump_mp', 'jump_mk') else 0; up = up & ((xx < edge + 4 + lean) if not turned else (np.abs(xx - bx) < 34))
    if u in CHEST: x0, y0, x1, y1 = CHEST[u]; up = up & (u[0] != 'S3') | (xx > x0) & (xx < x1) & (yy > y0) & (yy < y1)
    side = soft(up & (np.abs(xx - bx) < 170)); top = cloth * (1 - wrap) * side; pants = cloth * (1 - wrap) * (1 - side)
    out = tint(rgb, pants, (18, 14, 18), (66, 56, 60), (132, 116, 112), .02, .35); out = tint(out, top, (44, 8, 20), (136, 30, 48), (214, 92, 88), .04, .4); out = tint(out, wrap, (40, 14, 10), (142, 52, 28), (236, 142, 84), .05, .5)
    out = tint(out, teal, (84, 44, 8), (214, 150, 40), (255, 232, 140), .15, .75); out = tint(out, hair, (6, 34, 44), (22, 124, 130), (142, 240, 214), .03, .42)
    return Image.fromarray((np.dstack([out, a[..., 3]]) * 255).clip(0, 255).round().astype(np.uint8), 'RGBA')
def _alt(q): return alt(*q)
def _save(q): im, path = q; im.save(path, quality=90, method=5, alpha_quality=95)
def _page(src, use, pos, size): o = Image.new('RGBA', size); [o.paste(src[u], p) for u, p in zip(use, pos)]; return o
def build(base, idle, pack, out):
    """base：這一頁第一格的影格編號；idle：既有站姿高度（邏輯單位）"""
    src, orb = load(); use = sorted(src); ix = {u: base + j for j, u in enumerate(use)}; assert len(use) == 144
    used = {(k, i) for k, *p in SEQ.values() for l in p for i in l} | set(RUSH) | {('WALL', i) for i in range(9)}; assert used == set(use), ('有取圖框沒有用到', set(use) - used)
    lift = lambda u: round(WAIST * PX(u[0]), 1) if u[0] in AIR else 0
    pos, size = pack([src[u][0].size for u in use], 4096); tex = {p: f'rin_arts_{p}.webp' for p in ('p1', 'p2')}
    with ProcessPoolExecutor(4) as ex:
        p1 = {u: src[u][0] for u in use}; p2 = dict(zip(use, ex.map(_alt, [(u, src[u][0]) for u in use], chunksize=6)))
        list(ex.map(_save, [(_page(p, use, pos, size), os.path.join(out, tex[n])) for n, p in (('p1', p1), ('p2', p2))]))
    A = {n: dict(loop=False, **(dict(wind=True) if n in WIND else {}), frames=[dict(f=ix[k, i], phase=ph, ticks=3) for ph, l in zip('sar', p) for i in l], events=[]) for n, (k, *p) in SEQ.items()}
    A['rin_sp2_rush'] = dict(loop=False, frames=[dict(f=ix[u], phase='r', ticks=1) for u in RUSH], events=[])
    A['wall'] = dict(loop=False, frames=[dict(f=ix['WALL', i], phase='-', ticks=t) for i, t in enumerate(WALL)], events=[])
    # 氣彈本體：邊緣淡出，放大兩倍
    h, w = orb.shape[:2]; ys = np.where(orb[..., 3].max(1) > 0)[0]; y0, y1 = max(0, ys.min() - 2), min(h, 200); o = orb[y0:y1].astype(float); o[..., 3] *= np.clip(np.arange(w) / 16, 0, 1); Image.fromarray(o.round().astype(np.uint8), 'RGBA').resize((w * 2, (y1 - y0) * 2), Image.LANCZOS).save(os.path.join(out, 'rin_moon.webp'), quality=92, method=5, alpha_quality=96)
    print('arts', size, len(use), 'orb', w, y1 - y0); return dict(scale=round(FACE, 4), scales=[round(1 / PX(u[0]), 6) for u in use], ids=[f'{k}-{i}' for k, i in use], textures=tex, rects=[[*p, *src[u][0].size] for u, p in zip(use, pos)], pivots=[(src[u][1][0], round(src[u][1][1] + lift(u), 1)) for u in use]), A
