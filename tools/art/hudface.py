"""REX、RIN 的血條頭像：取自擁有者提供的對戰示意圖（1672×941）框內。
  python3 tools/art/hudface.py            寫入 public/assets/portraits/hud_{rex,rin}.webp"""
import os
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', '..', 'public', 'assets', 'portraits')
if __name__ == '__main__':
    im = Image.open(os.path.join(HERE, 'cutout', 'source', 'fight.png')).convert('RGB')
    for n, box in (('rex', (12, 12, 184, 126)), ('rin', (1498, 12, 1670, 126))): im.crop(box).save(os.path.join(OUT, f'hud_{n}.webp'), quality=94, method=6)
