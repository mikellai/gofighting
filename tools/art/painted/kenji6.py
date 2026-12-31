"""KENJI 六鍵版的中攻擊、特殊技、雷氣凝聚與超必殺：依 KENJI_Claude_Kit.zip 的 kenji_manifest.json 取圖，13 組、每組九格，共 117 格全部使用。
由 specials.py 併入 public/assets/specials/kenji.json 的 arts（獨立一頁，每格各記倍率）。換素材時更換 zip，並視需要調整 FIX、SEQ。"""
import io, json, os, zipfile
import numpy as np
from PIL import Image
from scipy.ndimage import label
import parts
ZIP = os.path.join(parts.ROOT, 'provide_data', '1231_2', 'KENJI_Claude_Kit.zip')
NORMAL = dict(stand_mp='5MP', stand_mk='5MK', crouch_mp='2MP', crouch_mk='2MK', jump_mp='jMP', jump_mk='jMK')
# 素材站姿高度（像素）對應既有 idle 高度，兩者等高：技能組與普攻組各自校正，再乘上清單的動作 scale
STAND = lambda k: 378 if k[0] == 'S' else 368
# 架式比待機低，只對齊總高度會讓頭、手和身體看起來變大；這裡是以臉部比對量出的大小（待機 = 1），逐組除回來
HEAD = dict(stand_mp=1.10, stand_mk=1.015, crouch_mp=1.045, crouch_mk=1.02, CH=1.12, S1=1.05, S2=.95, S3=1.07, S4=1.08, SP1=1.035)
# 跳躍組的定位點在腰部；既有跳躍圖的基準點在腳下，腰部離基準點這麼高（邏輯單位）
WAIST = 82
# 騰空格的定位點已含離地高度，遊戲另由模擬移動角色，這裡扣回避免重複：(圖, 格) → 定位點往上移的像素
FIX = {('S3', 3): 62, ('S3', 4): 62, ('S3', 5): 62, ('SP2', 6): 48, ('SP2', 7): 70}
spin = lambda *k: [f for f, n in k for _ in range(n)]
KICK = dict(l=spin((3, 5), (4, 1), (5, 4)), m=spin((3, 9), (4, 2), (5, 9)), h=spin((3, 8), (4, 2), (3, 8), (4, 2), (5, 8)), ex=spin((3, 5), (4, 1), (3, 5), (4, 1), (3, 5), (4, 1), (3, 5), (4, 1), (5, 7)))
# 動作名稱 → (圖, 起手, 有效, 收招)；各階段依招式資料的長度平均分配
SEQ = {
    **{n: (k, [0, 1, 2, 3], [4], [5, 6, 7, 8]) for k, n in NORMAL.items()},      # 第 5 張為主要伸展姿勢
    'kenji_s1': ('S1', [0, 1, 2, 3, 4], [5, 6], [6, 7, 7, 8]),
    'kenji_s2': ('S2', [0, 1, 2], [3, 4, 5], [5, 6, 6, 6, 6, 7, 7, 7, 8]),
    **{f'kenji_s3_{v}': ('S3', [0, 1, 2], a, [6, 7, 8]) for v, a in KICK.items()}, **{f'kenji_s3_{v}_air': ('S3', [4], a, [6]) for v, a in KICK.items()},
    'kenji_s4': ('S4', [0, 1, 1, 2, 2, 2, 3, 3, 3, 3, 3, 3], [], []), 'kenji_s4_hit': ('S4', [3, 4], [5, 6], [6, 6, 7, 8]), 'kenji_s4_ex': ('S4', [0, 1, 2, 3, 4], [5, 6], [6, 6, 7, 8]),
    'kenji_ch': ('CH', list(range(9)), [], []),      # 72 步，每格 8 步
    'kenji_sp1': ('SP1', [0, 1, 2, 3, 4], [5] + [6] * 11, [7, 7, 8]),
    'kenji_sp2': ('SP2', [0, 0, 0, 0, 1], [1, 2], [2, 2, 2, 0]),
}
# 開場停頓也算進起手，蓄力過程才看得到
WIND = ('kenji_sp1', 'kenji_sp2')
SCALE = {}
def load():
    out = {}
    with zipfile.ZipFile(ZIP) as z:
        names = {os.path.basename(n): n for n in z.namelist()}
        for q in json.loads(z.read(names['kenji_manifest.json'])):
            im = Image.open(io.BytesIO(z.read(q['file']))).convert('RGBA'); k = q['id']; SCALE[k] = q['scale']
            for i, f in enumerate(q['frames']):
                a = np.asarray(im.crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h']))).copy(); a[a[..., 3] < 6] = 0
                # 相鄰格掉進來的小碎片：貼著取圖框邊緣、又與主體分離的才清掉
                L, n = label(a[..., 3] > 0); box = np.bincount(L.ravel(), minlength=n + 1); edge = set(L[0]) | set(L[-1]) | set(L[:, 0]) | set(L[:, -1])
                for j in edge - {0}:
                    if box[j] < 260: a[L == j] = 0
                if (k, i) == ('S1', 6): a[..., 3] = (a[..., 3] * orb_mask(f)).astype(np.uint8)
                ys, xs = np.where(a[..., 3] > 0); x0, y0 = xs.min(), ys.min()
                out[k, i] = Image.fromarray(a[y0:ys.max() + 1, x0:xs.max() + 1], 'RGBA'), (f['pivotX'] - int(x0), f['pivotY'] - int(y0) - FIX.get((k, i), 0))
    return out
# 蒼雷彈本體：取自 S1 第 7 格離手後的光球（左、上、右、下），球心為 (380.5, 969)
ORB = (304, 924, 418, 1016)
def orb_mask(f):
    """離手後的光球由飛行物繪製，這一格只留掌心電弧，避免畫出兩顆"""
    yy, xx = np.mgrid[:f['h'], :f['w']]; return 1 - np.clip((xx + f['x'] - 318) / 22, 0, 1) * ((yy + f['y'] > 900) & (yy + f['y'] < 1036))
def orb(out):
    with zipfile.ZipFile(ZIP) as z: im = Image.open(io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith('S1_ThunderPulse.png'))))).convert('RGBA').crop(ORB)
    a = np.asarray(im, float).copy(); h, w = a.shape[:2]; yy, xx = np.mgrid[:h, :w]; edge = np.minimum.reduce([xx / 10, (w - 1 - xx) / 4, yy / 6, (h - 1 - yy) / 6]).clip(0, 1); a[..., 3] *= edge
    Image.fromarray(a.round().astype(np.uint8), 'RGBA').resize((w * 2, h * 2), Image.LANCZOS).save(os.path.join(out, 'kenji_pulse.webp'), quality=92, method=5, alpha_quality=96)
def build(base, idle, pack, out):
    """base：這一頁第一格的影格編號；idle：既有站姿高度（邏輯單位）"""
    src = load(); use = sorted({(k, i) for k, *p in SEQ.values() for l in p for i in l} | {('SP2', i) for i in range(9)}); ix = {u: base + j for j, u in enumerate(use)}
    assert use == sorted(src) and len(use) == 117, '有取圖框沒有用到'
    px = lambda k: STAND(k) / idle / SCALE[k] * HEAD.get(k, 1)      # 每邏輯單位的像素數
    lift = lambda u: round(WAIST * px(u[0]), 1) if u[0].startswith('jump') else 0
    pos, size = pack([src[u][0].size for u in use], 4096); tex = {}
    for pal in ('p1', 'p2'):
        o = Image.new('RGBA', size)
        for u, p in zip(use, pos): o.paste(src[u][0] if pal == 'p1' else parts.alt('kenji', f'art-{u[0]}-{u[1]}', src[u][0]), p)
        tex[pal] = f'kenji_arts_{pal}.webp'; o.save(os.path.join(out, tex[pal]), quality=90, method=5, alpha_quality=95)
    A = {n: dict(loop=False, **(dict(wind=True) if n in WIND else {}), frames=[dict(f=ix[k, i], phase=ph, ticks=3) for ph, l in zip('sar', p) for i in l], events=[]) for n, (k, *p) in SEQ.items()}
    A['kenji_sp2_rush'] = dict(loop=False, frames=[dict(f=ix['SP2', i], phase='r', ticks=1) for i in range(9)], events=[])      # 格數由 RUSH.track 指定
    orb(out); print('arts', size, len(use)); return dict(scale=round(378 / idle, 4), scales=[round(1 / px(u[0]), 6) for u in use], ids=[f'{k}-{i}' for k, i in use], textures=tex, rects=[[*p, *src[u][0].size] for u, p in zip(use, pos)], pivots=[(src[u][1][0], src[u][1][1] + lift(u)) for u in use]), A
