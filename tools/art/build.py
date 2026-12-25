"""重新產生全部素材：python3 tools/art/build.py [audio|stage|effects|font|portraits|fighters]
需求 Python 3.8+、numpy、scipy、Pillow、fontTools。輸出至 public/assets/。結果可重現（固定種子）。
角色圖集需逐格算圖，REX 約 2 分鐘、RIN 約 5 分鐘；其餘約 1 分鐘。"""
import os, subprocess, sys, wave
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, '..', '..', 'public', 'assets')

# ── 原創合成音效（無外部取樣） ──
SR = 22050
def wav(name, x):
    x = np.clip(x / max(1e-6, np.abs(x).max()) * .85, -1, 1); os.makedirs(os.path.join(OUT, 'audio'), exist_ok=True)
    with wave.open(os.path.join(OUT, 'audio', name + '.wav'), 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32000).astype('<i2').tobytes())
def tt(d): return np.arange(int(SR * d)) / SR
def noise(n, s=0): return np.random.RandomState(s).rand(n) * 2 - 1
def lp(x, k):
    y = np.zeros_like(x); a = 0.0
    kk = np.broadcast_to(k, x.shape)
    for i in range(len(x)): a += (x[i] - a) * kk[i]; y[i] = a
    return y
def sweep(t, f0, f1, d): return np.sin(2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t / d)) / SR)


def audio():
    e = lambda t, d: np.exp(-t / d)
    t = tt(.16); wav('whiffL', lp(noise(len(t), 1), .10 + .25 * np.sin(np.pi * t / .16)) * np.sin(np.pi * t / .16) ** 2)
    t = tt(.24); wav('whiffH', lp(noise(len(t), 2), .05 + .16 * np.sin(np.pi * t / .24)) * np.sin(np.pi * t / .24) ** 2)
    t = tt(.20); wav('hitL', sweep(t, 420, 90, .03) * e(t, .05) + lp(noise(len(t), 3), .5) * e(t, .022) * 1.1)
    t = tt(.38); wav('hitH', np.tanh(2.2 * (sweep(t, 300, 48, .05) * e(t, .11) + lp(noise(len(t), 4), .35) * e(t, .045) * 1.2)))
    t = tt(.70); wav('hitS', np.tanh(3 * (sweep(t, 260, 34, .09) * e(t, .22) + lp(noise(len(t), 5), .28) * e(t, .10))))
    t = tt(.20); wav('block', (np.sin(2 * np.pi * 1240 * t) * .4 + np.sin(2 * np.pi * 1873 * t) * .3) * e(t, .03) + lp(noise(len(t), 6), .6) * e(t, .02) + sweep(t, 260, 130, .03) * e(t, .04))
    t = tt(.55); wav('parry', sum(np.sin(2 * np.pi * f * t) * a for f, a in ((880, .5), (1320, .4), (2217, .25), (2960, .15))) * e(t, .14) + lp(noise(len(t), 7), .7) * e(t, .012))
    t = tt(.22); wav('jump', lp(noise(len(t), 8), .08 + .1 * t / .22) * e(t, .08)); t = tt(.16); wav('land', sweep(t, 160, 50, .02) * e(t, .04) + lp(noise(len(t), 9), .14) * e(t, .03))
    t = tt(.42); wav('down', np.tanh(2 * (sweep(t, 130, 38, .05) * e(t, .11) + lp(noise(len(t), 10), .10) * e(t, .08))))
    t = tt(.95); u = np.clip(t / .55, 0, 1); wav('super', (np.sin(2 * np.pi * np.cumsum(180 + 900 * u ** 2) / SR) * .4 + lp(noise(len(t), 11), .04 + .3 * u) * .7) * np.where(t < .55, u, e(t - .55, .12)))
    t = tt(.09); wav('move', np.sign(np.sin(2 * np.pi * 660 * t)) * e(t, .022)); t = tt(.20); wav('ok', np.sign(np.sin(2 * np.pi * np.where(t < .06, 660, 990) * t)) * e(t, .06))
    t = tt(.16); wav('back', np.sign(np.sin(2 * np.pi * np.where(t < .05, 520, 390) * t)) * e(t, .05)); t = tt(.18); wav('deny', np.sign(np.sin(2 * np.pi * 150 * t)) * e(t, .07))
    t = tt(.9); wav('bell', sum(np.sin(2 * np.pi * f * t) * a for f, a in ((784, .6), (1570, .35), (2093, .22), (3300, .1))) * e(t, .28))
    t = tt(1.3); wav('ko', np.tanh(3 * (sweep(t, 210, 28, .18) * e(t, .45) + lp(noise(len(t), 12), .12) * e(t, .25))))
    # 循環配樂：小調低音、鼓與短主奏（原創，132 BPM，8 小節）
    bpm = 132; b = 60 / bpm; bars = 8; N = int(SR * b * 4 * bars); x = np.zeros(N + SR); f = lambda m: 440 * 2 ** ((m - 69) / 12)
    def add(s, sig, g): i = int(s * SR); x[i:i + len(sig)] += sig[:len(x) - i] * g
    root = [40, 40, 43, 45, 40, 40, 36, 38]; T = tt(b * .48); saw = lambda m, T: ((f(m) * T) % 1 - .5) * 2
    kick = sweep(tt(.2), 170, 42, .03) * e(tt(.2), .07); sn = lp(noise(int(SR * .16), 20), .6) * e(tt(.16), .045)[:int(SR * .16)]; hat = np.diff(noise(int(SR * .05) + 1, 21)) * e(tt(.05), .012)[:int(SR * .05)]
    for r in range(bars):
        for q in range(8):
            s = (r * 4 + q / 2) * b; m = root[r] + (12 if q in (3, 6) else 7 if q == 7 else 0); add(s, lp(saw(m, T), .16) * e(T, .15), .55); add(s, hat, .10 if q % 2 else .16)
        for q in (0, 1.5, 2, 3.5) if r % 2 else (0, 2, 2.5): add((r * 4 + q) * b, kick, .8)
        for q in (1, 3): add((r * 4 + q) * b, sn, .34)
        ld = [[(0, 64, 1), (1.5, 67, .5), (2, 71, 1.5)], [(0, 69, .5), (.5, 67, .5), (1, 64, 2)], [(0, 67, 1), (1.5, 71, .5), (2, 74, 1.5)], [(0, 72, .5), (.5, 71, .5), (1, 69, 1), (3, 67, 1)], [(0, 64, .75), (1, 64, .75), (2, 67, .5), (3, 71, 1)], [(0, 76, 1.5), (2, 74, .5), (2.5, 71, 1.5)], [(0, 72, 1), (1, 71, 1), (2, 67, 2)], [(0, 66, 1), (1, 69, 1), (2, 74, .5), (3, 71, 1)]][r]
        for q, m, d in ld: L_ = tt(b * d); add((r * 4 + q) * b, (np.sign(np.sin(2 * np.pi * f(m) * L_ + .4 * np.sin(2 * np.pi * 5.5 * L_))) * .5 + saw(m + .08, L_) * .5) * np.minimum(1, L_ * 90) * e(L_, .35), .13)
    x[:SR] += x[N:N + SR]; wav('bgm', lp(x[:N], .55))


if __name__ == '__main__':
    names = sys.argv[1:] or ['audio', 'stage', 'effects', 'font', 'portraits', 'fighters']
    for n in names:
        if n == 'audio': audio()
        elif n == 'fighters':
            subprocess.run([sys.executable, os.path.join(HERE, 'painted', 'make.py')], check=True)
        elif n == 'stage':
            subprocess.run([sys.executable, os.path.join(HERE, 'harbor.py')], check=True)
            subprocess.run([sys.executable, os.path.join(HERE, 'hd', 'stage.py'), 'gull'], check=True)      # 海鷗動畫
        else: subprocess.run([sys.executable, os.path.join(HERE, 'hd', n + '.py')], check=True)
