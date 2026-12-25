"""由主選單原圖裁出 REX 作為網頁圖示，輸出 public/assets/icon/"""
import os
from PIL import Image
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'public', 'assets'); os.makedirs(os.path.join(A, 'icon'), exist_ok=True)
im = Image.open(os.path.join(A, 'title', 'harbor_duo.png')).convert('RGB').crop((1060, 5, 1580, 525))
for n in (512, 192, 180, 48): im.resize((n, n), Image.LANCZOS).save(os.path.join(A, 'icon', f'{n}.png'), optimize=True)
