"""由手繪立繪與主視覺原圖裁切立繪、頭像（只裁切，不像素化、不縮小）。"""
import os
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..', '..'); A = os.path.join(ROOT, 'public', 'assets'); SRC = os.path.join(A, 'title', 'harbor_duo.png')
def save(im, *p): f = os.path.join(A, *p); os.makedirs(os.path.dirname(f), exist_ok=True); im.save(f, quality=94, method=6); print(p, im.size)
def main():
    i = Image.open(SRC).convert('RGB')
    # 選角、VS、結算立繪：手繪透明立繪取膝上
    for n, b in dict(rex=(150, 0, 830, 1160), rin=(150, 10, 850, 1210)).items(): save(Image.open(os.path.join(ROOT, 'provide_data', 'Breakwater_Fighters_demo', n, 'portrait.png')).convert('RGBA').crop(b), 'portraits', n + '.webp')
    for n, b in dict(rex=(1195, 95, 1425, 325), rin=(741, 262, 861, 382)).items(): save(i.crop(b), 'portraits', f'face_{n}.webp')
    # 追加角色：立繪取膝上；avatar 原圖作選角頭像，並取臉部作 HUD 頭像
    for n in ('kenji', 'victor', 'luna', 'diego'):
        d = os.path.join(ROOT, 'provide_data', 'Breakwater_Fighters_Expansion', n); p = Image.open(os.path.join(d, 'portrait.png')).convert('RGBA'); save(p.crop((112, 0, 912, 1180)), 'portraits', n + '.webp')
        a = Image.open(os.path.join(d, 'avatar.png')).convert('RGBA'); save(a, 'portraits', f'face_{n}.webp'); save(a.crop((20, 14, 380, 253)), 'portraits', f'hud_{n}.webp')
if __name__ == '__main__': main()
