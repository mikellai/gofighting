"""由 provide_data/1229_2/Tide_Battle 產生六位兵器角色的素材，寫入 public/assets/tide 與 public/assets/portraits。
  python3 tools/art/tide.py                 全部（約 45 秒）
  python3 tools/art/tide.py nagi nera       只做指定角色
  python3 tools/art/tide.py --sheet 目錄     另外輸出兩配色對照圖
圖集不重新縮放、不重排，motion.json 的座標、pivot 與 scale 維持原值。改動只有兩項：
  1. NERA 必殺姿勢外圍有去背不乾淨的半透明殘邊，以 alpha 曲線清除。
  2. 素材包只有一種配色，同角對戰用的 P2 由衣物色相換色產生（膚色、頭髮、兵器不變）。"""
import json, os, shutil, sys
sys.dont_write_bytecode = True
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SRC = os.path.join(ROOT, 'provide_data', '1229_2', 'Tide_Battle')
OUT = os.path.join(ROOT, 'public', 'assets', 'tide'); POR = os.path.join(ROOT, 'public', 'assets', 'portraits')
IDS = ['nagi', 'akane', 'ganzo', 'sumire', 'hayate', 'nera']
# 殘邊的影格；其他影格沒有這個問題
HALO = {'nera': ['prep1', 'act1', 'prep2', 'act2', 'prep3', 'act3', 'focus', 'climax', 'finish']}
# 衣物換色：[色相下限, 上限, 最低彩度, 新色相, 彩度倍率, 明度倍率]，色相 0～360，可跨 0
CLOTH = {'nagi': (262, 350, .19, 214, 1.7, 1.25), 'akane': (342, 13, .56, 215, .85, 1.0), 'ganzo': (4, 17.5, .74, 165, .8, .85), 'sumire': (255, 335, .16, 165, 1.15, 1.0), 'hayate': (50, 125, .3, 12, 1.0, 1.0), 'nera': (212, 282, .14, 352, 1.5, 1.15)}
# 立繪中的臉：中心與選角頭像邊長、HUD 頭像寬度（原圖像素）
FACE = {'nagi': (265, 95, 300, 330), 'akane': (225, 200, 290, 320), 'ganzo': (255, 95, 320, 360), 'sumire': (270, 165, 310, 330), 'hayate': (210, 90, 300, 330), 'nera': (235, 80, 300, 330)}

def recolor(im, cfg):
    lo, hi, smin, hue, ks, kv = cfg; a = np.asarray(im).astype(np.float32); rgb = a[..., :3] / 255
    mx, mn = rgb.max(-1), rgb.min(-1); d = mx - mn; r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]; k = np.maximum(d, 1e-6)
    h = np.where(mx == r, ((g - b) / k) % 6, np.where(mx == g, (b - r) / k + 2, (r - g) / k + 4)) * 60; s = d / np.maximum(mx, 1e-6)
    span = (hi - lo) % 360; at = (h - lo) % 360; edge = 6.0      # 範圍邊緣漸變，避免出現色塊
    w = np.clip(np.minimum(at / edge, (span - at) / edge) + .5, 0, 1) * (at <= span) * np.clip((s - smin) / .08 + .5, 0, 1)
    c0 = hue + ((at - span / 2) * .35); s2 = np.clip(s * ks, 0, 1); v2 = np.clip(mx * kv, 0, 1)
    hh = (c0 % 360) / 60; i = np.floor(hh).astype(int) % 6; f = hh - np.floor(hh); p, q, t = v2 * (1 - s2), v2 * (1 - s2 * f), v2 * (1 - s2 * (1 - f))
    new = np.stack([np.choose(i, [v2, q, p, p, t, v2]), np.choose(i, [t, v2, v2, q, p, p]), np.choose(i, [p, p, t, v2, v2, q])], -1)
    a[..., :3] = (rgb + (new - rgb) * w[..., None]) * 255
    return Image.fromarray(np.clip(a + .5, 0, 255).astype(np.uint8), 'RGBA')

def clean(im, box):
    a = np.asarray(im).copy(); x, y, w, h = box; q = a[y:y + h, x:x + w, 3].astype(np.float32)
    a[y:y + h, x:x + w, 3] = np.clip((q - 150) / (222 - 150), 0, 1) * 255
    a[a[..., 3] == 0] = 0
    return Image.fromarray(a, 'RGBA')

def fighter(c):
    d = json.load(open(os.path.join(SRC, c, 'motion.json'))); out = os.path.join(OUT, c); os.makedirs(out, exist_ok=True); pages = []
    for i, p in enumerate(d['pages']):
        src = os.path.join(SRC, c, p['file']); im = Image.open(src).convert('RGBA'); bad = [k for k in HALO.get(c, []) if d['frames'][k]['page'] == i]
        for k in bad: f = d['frames'][k]; im = clean(im, (f['x'], f['y'], f['w'], f['h']))
        if bad: im.save(os.path.join(out, p['file']), quality=94, method=6)
        else: shutil.copyfile(src, os.path.join(out, p['file']))
        alt = recolor(im, CLOTH[c]); alt.save(os.path.join(out, p['file'].replace('.webp', '_p2.webp')), quality=92, method=6); pages.append((im, alt))
    # 遊戲只需要影格座標與時間軸
    for f in d['frames'].values(): f.pop('file')
    json.dump(d, open(os.path.join(out, 'motion.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    return d, pages

def portrait(c):
    im = Image.open(os.path.join(SRC, 'art', c + '.png')).convert('RGBA'); w, h = im.size
    im.save(os.path.join(POR, c + '.webp'), quality=93, method=6)
    x, y, a, b = FACE[c]
    def crop(cx, cy, cw, ch, size):
        box = Image.new('RGBA', (cw, ch)); box.alpha_composite(im, (max(0, cw // 2 - cx), max(0, ch // 2 - cy)), (max(0, cx - cw // 2), max(0, cy - ch // 2))); return box.resize(size, Image.LANCZOS)
    crop(x, y + a // 8, a, a, (384, 384)).save(os.path.join(POR, f'face_{c}.webp'), quality=92, method=6)
    crop(x, y + 10, b, round(b * 239 / 360), (360, 239)).save(os.path.join(POR, f'hud_{c}.webp'), quality=92, method=6)

def chain():
    """HAYATE 飛出去的鎖鏈與鐮頭：鏈條取自牽錨影格懸空的一段並拉平，鐮頭取自立繪右手"""
    im = Image.open(os.path.join(SRC, 'hayate', 'png', 'act1.png')).convert('RGBA'); a, b = np.array([200., 160.]), np.array([292., 97.]); L = np.hypot(*(b - a)); n = (b - a) / L; m = np.array([-n[1], n[0]]); H = 16; Z = 3
    # 沿鏈條中線（略為下垂）取樣，得到水平的一段
    W = int(L * Z); u, v = np.meshgrid(np.arange(W) / Z, (np.arange(H * Z) - H * Z / 2) / Z); sag = SAG * 4 * (u / L) * (1 - u / L)
    x = a[0] + n[0] * u + m[0] * (v + sag); y = a[1] + n[1] * u + m[1] * (v + sag)
    from scipy.ndimage import map_coordinates
    p = np.asarray(im).astype(np.float32); al = p[..., 3:] / 255; p[..., :3] *= al
    q = np.stack([map_coordinates(p[..., i], [y, x], order=1) for i in range(4)], -1); k = np.maximum(q[..., 3:] / 255, 1e-3); q[..., :3] /= k
    Image.fromarray(np.clip(q, 0, 255).astype(np.uint8), 'RGBA').save(os.path.join(OUT, 'fx', 'chain.png'))
    art = Image.open(os.path.join(SRC, 'art', 'hayate.png')).convert('RGBA').crop(SICKLE); q = np.asarray(art).copy(); q[(q[..., 1].astype(int) - q[..., 2] > 40) & (q[..., 1] >= q[..., 0])] = 0; q[:14, 104:] = 0; q[:16, :12] = 0      # 去掉帶到的圍巾
    Image.fromarray(q, 'RGBA').save(os.path.join(OUT, 'fx', 'sickle.png'))
SAG = 8.5; SICKLE = (388, 245, 520, 333)

def one(c, sheet):
    d, pages = fighter(c); portrait(c); print(c, len(d['frames']), 'frames', flush=True)
    if not sheet: return
    keys = ['idle', 'quick', 'raise', 'act1', 'act2', 'act3', 'climax', 'down']; im = Image.new('RGBA', (len(keys) * 440, 900), (60, 80, 60, 255))
    for j in (0, 1):
        for i, k in enumerate(keys): f = d['frames'][k]; im.alpha_composite(pages[f['page']][j].crop((f['x'], f['y'], f['x'] + f['w'], f['y'] + f['h'])), (i * 440 + 5, j * 450))
    im.convert('RGB').resize((im.width // 2, im.height // 2)).save(os.path.join(sheet, f'tide_{c}.png'))

def main():
    os.makedirs(os.path.join(OUT, 'fx'), exist_ok=True); sheet = sys.argv[sys.argv.index('--sheet') + 1] if '--sheet' in sys.argv else None
    for f in sorted(os.listdir(os.path.join(SRC, 'fx'))): shutil.copyfile(os.path.join(SRC, 'fx', f), os.path.join(OUT, 'fx', f))
    chain()
    with ProcessPoolExecutor(min(6, os.cpu_count() or 1)) as ex: ids = [c for c in IDS if c in sys.argv] or IDS; list(ex.map(one, ids, [sheet] * len(ids)))
if __name__ == '__main__': main()
