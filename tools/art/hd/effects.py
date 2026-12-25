"""高解析戰鬥特效：火花、砲焰與弧光在此繪製，格反光圈與塵土沿用 fx.py 的造型函式，以 6 倍取樣繪製、縮成 3 倍並加上柔光。"""
import json, os, sys, numpy as np
sys.dont_write_bytecode = True; HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..'))
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
import fx
OUT = os.path.join(HERE, '..', '..', '..', 'public', 'assets', 'fx'); K, SS = 3, 2

# ── 命中與防禦火花（依 03-fight.png：白色核心、青藍尖刺、金色火星）──
# 每種：畫布半徑, 尖刺數, 半寬, 半高, 火星數, 火星最遠距離, 影格數, 亂數種子（單位為邏輯單位）
BURST = dict(hitL=(36, 13, 15, 21, 9, 31, 5, 3), hitH=(54, 17, 24, 34, 15, 48, 6, 8), hitS=(84, 23, 40, 54, 24, 76, 7, 5), hitT=(54, 17, 24, 34, 15, 48, 6, 21), block=(42, 15, 11, 27, 9, 36, 5, 12))
def burst(R, n, rx, ry, m, far, N, seed):
    SS = 3 if R > 60 else 4; z = K * SS; S_ = 2 * R * z; r = np.random.RandomState(seed); out = []
    an = (np.arange(n) + r.uniform(-.3, .3, n)) / n * 2 * np.pi; ln = np.where(np.arange(n) % 2, r.uniform(.42, .66, n), r.uniform(.8, 1.08, n)); wd = r.uniform(.8, 1.2, n)
    sa = (np.arange(m) + r.uniform(-.4, .4, m)) / m * 2 * np.pi; sf = r.uniform(.55, 1, m); sl = r.uniform(.10, .30, m); sw = r.uniform(.6, 1.7, m)
    def layer(draw):
        im = Image.new('L', (S_, S_)); draw(ImageDraw.Draw(im)); return np.asarray(im, np.float32) / 255
    P = lambda x, y: ((x + R) * z, (y + R) * z)
    for f in range(N):
        t = f / (N - 1); grow = (.72, 1.)[f] if f < 2 else 1.06; thin = (1.15, 1.)[f] if f < 2 else max(0, 1 - (t - 1 / (N - 1)) * 1.22) ** .9; hole = max(0, t - .3) * 1.05
        def spikes(kl, kw):
            def d(g):
                for a, l, w in zip(an, ln, wd):
                    ux, uy = np.cos(a) * rx, np.sin(a) * ry; q = np.hypot(ux, uy); dx, dy = ux / q, uy / q; L = q * l * grow * kl; b = L * hole; h = min(rx, ry) * .165 * w * thin * kw; c = b + (L - b) * .16
                    if h > .05: g.polygon([P(dx * b, dy * b), P(dx * c - dy * h, dy * c + dx * h), P(dx * L, dy * L), P(dx * c + dy * h, dy * c - dx * h)], fill=255)
                e = max(0, 1 - t * 2.6) * kw * (.6 if f == 0 else 1)
                if e: g.ellipse([*P(-rx * .5 * e, -ry * .42 * e), *P(rx * .5 * e, ry * .42 * e)], fill=255)
            return d
        def streaks(kl, kw):
            def d(g):
                e = 1 - (1 - (t * .85 + .15)) ** 2
                for a, q, l, w in zip(sa, sf, sl, sw):
                    dx, dy = np.cos(a), np.sin(a); c = far * q * e; L = far * l * (1.1 - .75 * t) * kl; h = w * (far / 47) ** .5 * (1.15 - .8 * t) * kw * .8; g.polygon([P(dx * (c - L), dy * (c - L)), P(dx * c - dy * h, dy * c + dx * h), P(dx * (c + L * .7), dy * (c + L * .7)), P(dx * c + dy * h, dy * c - dx * h)], fill=255)
            return d
        pm = np.zeros((S_, S_, 3), np.float32); al = np.zeros((S_, S_), np.float32)
        def add(a, c):
            nonlocal pm, al
            pm = pm * (1 - a[..., None]) + a[..., None] * np.array(c, np.float32); al = al * (1 - a) + a
        body = layer(spikes(1, 1)); st = layer(streaks(1, 1)); k = min(rx, ry) * z
        add(np.clip(gaussian_filter(body, k * .16) * 1.0, 0, .62), (38, 150, 255)); add(np.clip(gaussian_filter(st, z * .9) * .9, 0, .55), (255, 112, 24))
        add(st, (255, 166, 38)); add(layer(streaks(.72, .5)), (255, 244, 176))
        add(body, (44, 200, 246)); add(layer(spikes(.86, .74)), (150, 244, 255)); add(layer(spikes(.72, .5)), (255, 255, 255))
        if f < 3: add(np.clip(gaussian_filter(layer(spikes(.5, 1)), k * .07) * (.75, 1., .55)[f], 0, 1), (255, 255, 255))
        a = np.dstack([pm, al]).reshape(S_ // SS, SS, S_ // SS, SS, 4).mean((1, 3)); out.append(np.dstack([a[..., :3] / np.maximum(a[..., 3:], 1e-3), a[..., 3] * 255]))
    return out

# ── 招式軌跡：與火花同樣的層次（白熱核心、亮色、飽和色邊、柔光）──
FIRE = dict(glow=(255, 84, 16), edge=(255, 118, 22), mid=(255, 196, 64), lite=(255, 243, 182), spark=((255, 166, 38), (255, 244, 176)))
TIDE = dict(glow=(28, 140, 255), edge=(26, 190, 226), mid=(112, 240, 246), lite=(214, 255, 255), spark=((52, 208, 246), (232, 255, 255)))
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
class Sheet:
    """以對齊點為原點的畫布（x0..x1、y0..y1，邏輯單位），由下往上疊色"""
    def __init__(s, x0, y0, x1, y1, ss=3):
        s.o, s.ss, s.z = (x0, y0), ss, K * ss; s.w, s.h = int(x1 - x0) * s.z, int(y1 - y0) * s.z; s.pm = np.zeros((s.h, s.w, 3), np.float32); s.al = np.zeros((s.h, s.w), np.float32)
    def xy(s): Y, X = np.mgrid[0:s.h, 0:s.w].astype(np.float32); return (X + .5) / s.z + s.o[0], (Y + .5) / s.z + s.o[1]
    def polys(s, q):
        im = Image.new('L', (s.w, s.h)); d = ImageDraw.Draw(im)
        for g in q: d.polygon([((x - s.o[0]) * s.z, (y - s.o[1]) * s.z) for x, y in g], fill=255)
        return np.asarray(im, np.float32) / 255
    def add(s, a, c): s.pm = s.pm * (1 - a[..., None]) + a[..., None] * np.array(c, np.float32); s.al = s.al * (1 - a) + a
    def blur(s, a, u): return gaussian_filter(a, u * s.z)
    def out(s):
        a = np.dstack([s.pm, s.al]).reshape(s.h // s.ss, s.ss, s.w // s.ss, s.ss, 4).mean((1, 3)); return np.dstack([a[..., :3] / np.maximum(a[..., 3:], 1e-3), a[..., 3] * 255])
def spindle(x, y, a, l, w, c=.3):
    """由 (x,y) 朝 a 方向、長 l、半寬 w 的細長尖刺；c 為最寬處的位置"""
    dx, dy = np.cos(a), np.sin(a); return [(x, y), (x + dx * l * c - dy * w, y + dy * l * c + dx * w), (x + dx * l, y + dy * l), (x + dx * l * c + dy * w, y + dy * l * c - dx * w)]
def sparks(sh, q, pal):
    if not q: return
    a = sh.polys([spindle(*v) for v in q]); sh.add(np.clip(sh.blur(a, .9) * .9, 0, .5), pal['glow']); sh.add(a, pal['spark'][0]); sh.add(sh.polys([spindle(x + np.cos(d) * l * .14, y + np.sin(d) * l * .14, d, l * .72, w * .5) for x, y, d, l, w in q]), pal['spark'][1])
# 弧光：圓心, 半徑, 帶寬, 起訖角, 縱向壓扁, 配色, 火星數, 亂數種子
PI = np.pi
ARC = dict(rise=((0, -52), 62, 27, PI * .42, -PI * .62, 1.15, FIRE, 12, 3), moon=((0, -70), 78, 27, PI * .30, -PI * .72, 1.05, TIDE, 14, 4), sweep=((0, -8), 72, 32, PI * .85, -.12, .2, FIRE, 9, 5), kick=((0, 0), 78, 29, PI * .75, -.25, .3, TIDE, 9, 6))
def arc(c, r, th, a0, a1, sq, pal, m, seed):
    rnd = np.random.RandomState(seed); (cx, cy), sg = c, np.sign(a1 - a0); e = r + 26; ey = r * sq + 26; box = (cx - e, cy - ey, cx + e, cy + ey); box = [int(np.floor(v)) for v in box]; out = []
    st = [(rnd.uniform(.12, .98), rnd.uniform(.035, .10), rnd.uniform(0, .55), rnd.uniform(.5, 1)) for _ in range(9)]                      # 拖絲：深度, 粗細, 起點, 亮度
    sp = [(rnd.uniform(.1, 1), rnd.uniform(-.5, .12), rnd.uniform(.1, .75), rnd.uniform(6, 15), rnd.uniform(.5, 1.25)) for _ in range(m)]
    for f, (u0, u1, tk) in enumerate(((0, .5, .9), (0, .86, 1), (.22, 1, .8), (.5, 1, .42))):
        sh = Sheet(*box); X, Y = sh.xy(); dx, dy = X - cx, (Y - cy) / sq; rr = np.hypot(dx, dy); an = np.arctan2(dy, dx); b0 = a0 + (a1 - a0) * u0; sp_ = abs(a1 - a0) * (u1 - u0)
        t = ((an - b0) * sg) % (2 * PI) / sp_; on = (t <= 1); t = np.clip(t, 0, 1); head = np.sqrt(np.clip(1 - np.clip((t - .62) / .38, 0, 1) ** 2, 0, 1)); w = np.maximum(th * tk * t ** 1.05 * head, 1e-3); d = r - rr; u = d / w
        aa = 1 / sh.z / min(1, sq + .25); rim = np.clip(d / aa + .5, 0, 1) * np.clip((w - d) / aa + .5, 0, 1) * on
        fall = np.clip(1 - u, 0, 1); body = rim * fall ** 1.25 * sm(0, .35, t)
        fil = np.zeros_like(u)
        for q, g, s0, k in st: fil = np.maximum(fil, k * np.exp(-((u - q) / g) ** 2) * sm(s0, s0 + .3, t))
        fil *= rim * np.clip(1.25 - u, 0, 1); fade = (1, 1, .92, .7)[f]
        core = np.clip((w * .30 * sm(.05, .5, t) + .5 * t - d) / aa + .5, 0, 1) * rim; white = np.clip((w * .13 * sm(.12, .6, t) + .3 * t - d) / aa + .5, 0, 1) * rim
        sh.add(np.clip(sh.blur(rim * sm(0, .4, t) * (.35 + .65 * fall), 2.4) * .95, 0, .6) * fade, pal['glow'])
        sh.add(np.clip(body * .85 + fil * .75, 0, 1) * fade, pal['edge']); sh.add(np.clip(body ** 2 * .9 + fil * .55, 0, 1) * fade, pal['mid']); sh.add(core * fade, pal['lite']); sh.add(white * fade, (255, 255, 255))
        sh.add(np.clip(sh.blur(white, .8) * .7, 0, .6) * fade, (255, 255, 255)); q = []
        for a, o, k, l, wd in sp:                                                                     # 火星沿切線甩出
            v = u0 + (u1 - u0) * a; g = a0 + (a1 - a0) * v; R = r + 2 + 16 * k * (f + .4) / 3.4; vx, vy = -np.sin(g) * sg, np.cos(g) * sg * sq; vx += np.cos(g) * (.35 - o); vy += np.sin(g) * sq * (.35 - o); z = (.6, 1, .85, .55)[f]
            q.append((cx + np.cos(g) * R, cy + np.sin(g) * R * sq, np.arctan2(vy, vx), l * z, wd * z))
        sparks(sh, q, pal); out.append(sh.out())
    return out, (-box[0], -box[1])
# 砲焰：起點, 長度, 半張角, 尖刺數, 根部半寬, 火星數, 影格數, 亂數種子（向 +x 噴發）
BLAST = dict(lance=(-15, 66, .36, 13, 3.2, 9, 5, 4), cannon=(-28, 112, .44, 21, 5.6, 18, 6, 7))
def blast(x0, L, cone, n, hw, m, N, seed):
    r = np.random.RandomState(seed); box = (int(x0 - L * .35), -int(L * .8), int(x0 + L * 1.4), int(L * .8)); out = []
    an = np.linspace(-1, 1, n) + r.uniform(-.06, .06, n); ln = (1 - .52 * np.abs(an) ** 1.3) * np.where(np.arange(n) % 2, r.uniform(.62, .8, n), r.uniform(.88, 1.04, n)); wd = r.uniform(.75, 1.25, n)
    ba = PI + np.linspace(-1.25, 1.25, 7) + r.uniform(-.1, .1, 7); bl = r.uniform(.13, .27, 7)
    pa, pr, pl, pw = r.uniform(-1.5, 1.5, m), r.uniform(.55, 1.18, m), r.uniform(.07, .17, m), r.uniform(.5, 1.3, m) * L / 90
    for f in range(N):
        t = f / (N - 1); sh = Sheet(*box); grow = (.7, 1.)[f] if f < 2 else 1.04; thin = (1.15, 1.)[f] if f < 2 else max(0, 1 - (t - 1 / (N - 1)) * 1.12) ** .8; hole = max(0, t - .22) * 1.12
        def spikes(kl, kw):
            q = []
            for a, l, w in zip(an, ln, wd):
                g = a * cone * (1 + .3 * t); T = L * l * grow * kl; b = L * l * hole * .92; h = hw * w * thin * kw
                if T - b > 1 and h > .06: q.append(spindle(x0 + np.cos(g) * b, np.sin(g) * b + a * hw * .7 * thin * kw, g, T - b, h, .34))
            if t < .45:
                for a, l, w in zip(ba, bl, wd): q.append(spindle(x0 + 2, 0, a, L * l * grow * kl, hw * .5 * w * thin * kw, .2))
            return q
        def core(kl, kw): return sh.polys(spikes(kl, kw))
        body = core(1, 1); sh.add(np.clip(sh.blur(body, hw * .8) * 1.05, 0, .62), FIRE['glow']); q = []
        for a, k, l, w in zip(pa, pr, pl, pw):
            g = a * cone; D = L * k * (.35 + .75 * (1 - (1 - t) ** 2)); q.append((x0 + np.cos(g) * D, np.sin(g) * D, g, L * l * (1.1 - .6 * t), w * (1.1 - .7 * t)))
        sparks(sh, q, FIRE); sh.add(body, FIRE['edge']); sh.add(core(.9, .74), FIRE['mid']); sh.add(core(.8, .54), FIRE['lite']); w = core(.68, .36); sh.add(w, (255, 255, 255))
        if f < 3: sh.add(np.clip(sh.blur(w, hw * .28) * (1.2, 1, .5)[f], 0, 1), (255, 255, 250))
        out.append(sh.out())
    return out, (-box[0], -box[1])
def job(n):
    if n in ARC: return n, arc(*ARC[n])
    if n in BLAST: return n, blast(*BLAST[n])
    return n, (burst(*BURST[n]), (BURST[n][0],) * 2)
def main():
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(4) as e: made = dict(e.map(job, [*BURST, *ARC, *BLAST]))
    fx.K = K * SS; F = {**{n: ([], (0, 0)) for n in made}, **fx.build()}; fr, meta = [], {}; pad = 6
    for n, (lst, (ax, ay)) in F.items():
        ids = []; new = n in made
        if new: lst, (ax, ay) = made[n]
        for a in lst:
            if not (a[..., 3] > 0).any(): continue
            if new: o = a.clip(0, 255).round().astype(np.uint8); ys, xs = np.where(o[..., 3] > 4); b = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1); ids.append((len(fr), b, ax * K, ay * K)); fr.append(o[b[1]:b[3], b[0]:b[2]]); continue
            a = np.pad(a.astype(np.float32), ((pad * K * SS,) * 2,) * 2 + ((0, 0),)); h, w = a.shape[:2]; a = a.reshape(h // SS, SS, w // SS, SS, 4); al = a[..., 3:] / 255; pm = (a[..., :3] * al).mean((1, 3)); m = al.mean((1, 3))
            if n != 'dust': g = gaussian_filter(np.dstack([pm, m]), (5 * 1., 5 * 1., 0)) * .55; pm = pm + g[..., :3] * (1 - m); m = m + g[..., 3:] * (1 - m)
            else: g = gaussian_filter(np.dstack([pm, m]), (4.5, 6.5, 0)); pm = g[..., :3] * .85; m = g[..., 3:] * .85        # 塵土改為柔邊煙霧
            o = np.dstack([pm / np.maximum(m, 1e-3), m * 255]).clip(0, 255).round().astype(np.uint8); ys, xs = np.where(o[..., 3] > 4); b = (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1); ids.append((len(fr), b, (ax + pad) * K, (ay + pad) * K)); fr.append(o[b[1]:b[3], b[0]:b[2]])
        meta[n] = ids
    W = 2048; x = y = 2; rh = 0; pos = [None] * len(fr)
    for i in sorted(range(len(fr)), key=lambda i: -fr[i].shape[0]):
        h, w = fr[i].shape[:2]
        if x + w + 2 > W: x, y, rh = 2, y + rh + 2, 0
        pos[i] = (x, y); x += w + 2; rh = max(rh, h)
    sh = np.zeros((y + rh + 2, W, 4), np.uint8)
    for a, (x, y) in zip(fr, pos): sh[y:y + a.shape[0], x:x + a.shape[1]] = a
    Image.fromarray(sh).save(os.path.join(OUT, 'fx.webp'), quality=92, method=5, alpha_quality=96)
    json.dump(dict(scale=K, frames={n: [dict(rect=[*map(int, pos[i]), fr[i].shape[1], fr[i].shape[0]], pivot=[int(ax - b[0]), int(ay - b[1])]) for i, b, ax, ay in ids] for n, ids in meta.items()}), open(os.path.join(OUT, 'fx.json'), 'w'), separators=(',', ':')); print('fx', sh.shape)
if __name__ == '__main__': main()
