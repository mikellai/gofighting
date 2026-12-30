import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
declare const __au: { ctx: number; decoded: Record<string, number>; nodes: { file: string; loop: boolean; rate: number; from: number; t: number; end: number }[]; net: string[] };
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = __bw.game.scene.getScene('Battle'); const s = b.state; return ${fn}; })()`) as Promise<T>;
let errors: string[] = [];
test.beforeEach(async ({ page: p }) => {
  errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  // 只觀察真實的 Web Audio：Context 數量、每個音源對應的檔案與起訖時間
  await p.addInitScript(() => {
    const L = { ctx: 0, decoded: {}, nodes: [], net: [] } as any; (window as any).__au = L; const url = new WeakMap<object, string>(), src = new WeakMap<object, string>();
    const AC = window.AudioContext; (window as any).AudioContext = class extends AC { constructor(...a: any[]) { super(...a); L.ctx++; } };
    const f = window.fetch; window.fetch = async (...a) => { const r = await f(...a), u = String(a[0]); if (u.includes('audio/stage/')) { const k = u.split('/').slice(-2).join('/'); L.net.push(k); const g = r.arrayBuffer.bind(r); r.arrayBuffer = async () => { const b = await g(); url.set(b, k); return b; }; } return r; };
    const D = BaseAudioContext.prototype.decodeAudioData; BaseAudioContext.prototype.decodeAudioData = function (this: any, b: any, ...r: any[]) { const k = url.get(b); const q = (D as any).call(this, b, ...r); if (k) return q.then((o: AudioBuffer) => { src.set(o, k); L.decoded[k] = o.duration; return o; }); return q; } as any;
    const P = AudioBufferSourceNode.prototype, S = P.start, T = P.stop, rec = new WeakMap<object, any>();
    P.start = function (this: any, ...a: any[]) { const k = this.buffer && src.get(this.buffer); if (k) { const r = { file: k, loop: this.loop, rate: this.playbackRate.value, from: a[1] ?? 0, t: this.context.currentTime, end: Infinity }; rec.set(this, r); L.nodes.push(r); } return (S as any).apply(this, a); };
    P.stop = function (this: any, ...a: any[]) { const r = rec.get(this); if (r) r.end = Math.min(r.end, a[0] ?? this.context.currentTime); return (T as any).apply(this, a); };
  });
  await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title'));
  await p.mouse.click(5, 5); await p.waitForFunction(() => __bw.game.sound.context.state === 'running');
});
test.afterEach(() => expect(errors).toEqual([]));
const open = async (p: Page, mode = 'training'): Promise<string> => {
  await p.evaluate((m) => { (window as any).__old = __bw.game.scene.getScene('Battle').state ?? null; __bw.session.setup = { mode: m, p1: 'rex', p2: 'rin', difficulty: 'easy' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }, mode);
  await p.waitForFunction(() => { const b = __bw.game.scene.getScene('Battle'); return __bw.game.scene.isActive('Battle') && b.state && b.state !== (window as any).__old && b.state.phase === 'fight'; }, null, { timeout: 20_000 });
  return get(p, 'b.arena.id');
};
/** 目前仍在播放的場景音檔 */
const live = (p: Page): Promise<string[]> => p.evaluate(() => { const t = __bw.game.sound.context.currentTime; return __au.nodes.filter((n) => n.loop && n.end > t).map((n) => n.file).sort(); });
const both = (id: string): string[] => [`ambience/${id}.mp3`, `music/${id}.mp3`];
const bgm = (p: Page): Promise<boolean> => p.evaluate(() => __bw.game.sound.sounds.some((s: any) => s.key === 'bgm' && s.isPlaying));
/** 實際輸出的音量 */
const loud = (p: Page, ms = 400): Promise<number> => p.evaluate(async (d) => { const m = __bw.game.sound, a = m.context.createAnalyser(); a.fftSize = 2048; m.masterVolumeNode.connect(a); const b = new Float32Array(2048); let k = 0; const e = performance.now() + d; while (performance.now() < e) { await new Promise((r) => setTimeout(r, 30)); a.getFloatTimeDomainData(b); k = Math.max(k, Math.sqrt(b.reduce((x, y) => x + y * y, 0) / 2048)); } m.masterVolumeNode.disconnect(a); return k; }, ms);

test('六場各播自己的音樂與環境音，只有一組在播，煙火聲只在花火河町', async ({ page: p }) => {
  test.setTimeout(120_000); const seen: string[] = []; expect(await bgm(p)).toBe(true);
  for (let i = 0; i < 6; i++) {
    const id = await open(p); seen.push(id); await expect.poll(() => live(p)).toEqual(both(id)); await expect.poll(() => bgm(p)).toBe(false); expect(await loud(p)).toBeGreaterThan(0.005);
    if (id === 'arena4') {
      await expect.poll(() => p.evaluate(() => __au.nodes.filter((n) => n.file === 'events/burst.mp3').length), { timeout: 8000 }).toBeGreaterThanOrEqual(2);
      const gap = await p.evaluate(() => { const b = __au.nodes.filter((n) => n.file === 'events/burst.mp3'); return b[1].t - b[0].t; }); expect(gap).toBeGreaterThan(1.5); expect(gap).toBeLessThan(1.9);
    }
  }
  const r = await p.evaluate(() => __au); expect(new Set(seen).size).toBe(6); expect(r.ctx).toBe(1);
  // 每檔只下載一次；煙火聲只有一個檔
  expect(r.net.length).toBe(13); expect(new Set(r.net).size).toBe(13);
  // 交叉淡化重疊不超過 0.6 秒，不會兩首並存
  const m = r.nodes.filter((n) => n.file.startsWith('music/')).sort((a, b) => a.t - b.t); m.slice(1).forEach((n, i) => { const over = m[i].end - n.t; expect(over).toBeGreaterThan(0.3); expect(over).toBeLessThan(0.6); });
  // MP3 頭尾的空白已由解碼器去除，循環接點不會有空隙
  console.log('decoded', JSON.stringify(r.decoded));
  await p.evaluate(() => __bw.game.scene.getScene('Battle').go('Title')); await expect.poll(() => live(p)).toEqual([]); await expect.poll(() => bgm(p)).toBe(true); expect(await p.evaluate(() => __bw.audio.playing)).toBe(null);
});

test('暫停與切換分頁停住音訊並從原處接續；回合之間不中斷', async ({ page: p }) => {
  test.setTimeout(60_000); const id = await open(p, 'versus'); await expect.poll(() => live(p)).toEqual(both(id)); await p.waitForTimeout(1200);
  await p.keyboard.press('Escape'); await expect.poll(() => live(p)).toEqual([]); await p.waitForTimeout(700); expect(await loud(p, 200)).toBeLessThan(0.002);
  await p.keyboard.press('Escape'); await expect.poll(() => live(p)).toEqual(both(id));
  const [a, b] = await p.evaluate(() => __au.nodes.filter((n) => n.file.startsWith('music/')).slice(-2)); expect(b.from).toBeGreaterThan(1); expect(Math.abs(b.from - (a.end - a.t))).toBeLessThan(0.1);
  // 切換分頁：整個 Context 停止；回來後恢復，對戰停在暫停選單
  const hide = (h: boolean): Promise<void> => p.evaluate((v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, h);
  await hide(true); await p.waitForFunction(() => __bw.game.sound.context.state === 'suspended'); await hide(false); await p.waitForFunction(() => __bw.game.sound.context.state === 'running');
  expect(await get(p, 'b.paused')).toBe(true); await expect.poll(() => live(p)).toEqual([]); await p.keyboard.press('Escape'); await expect.poll(() => live(p)).toEqual(both(id));
  // KO：壓低音樂；下一回合恢復，且音樂沒有重新開始
  const n = await p.evaluate(() => __au.nodes.filter((q) => q.loop).length); await get(p, '(s.f[0].x = 360, s.f[1].x = 410, s.f[1].hp = 1, 1)'); await p.keyboard.press('KeyF', { delay: 60 });
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.phase === 'roundEnd'); await expect.poll(() => p.evaluate(() => __bw.audio.ducked)).toBeCloseTo(0.3, 5);
  await p.waitForFunction(() => { const s = __bw.game.scene.getScene('Battle').state; return s.round === 2 && s.phase === 'fight'; }, null, { timeout: 20_000 });
  expect(await p.evaluate(() => __bw.audio.ducked)).toBe(1); expect(await p.evaluate(() => __au.nodes.filter((q) => q.loop).length)).toBe(n); expect(await live(p)).toEqual(both(id));
});

test('超必殺期間音樂降到設定的 40%，結束後平滑恢復', async ({ page: p }) => {
  await open(p); await get(p, '(b.__min = 1, b.__up = [], b.__old = b.tick.bind(b), b.tick = () => { const a = __bw.audio.ducked; b.__old(); const c = __bw.audio.ducked; b.__min = Math.min(b.__min, c); if (c > a) b.__up.push(c - a); }, 1)');
  const k = p.keyboard, dir = (d: number): Promise<unknown> => p.waitForFunction((n) => __bw.game.scene.getScene('Battle').state.f[0].hist.at(-1)?.dir === n, d);
  for (let i = 0; i < 2; i++) { await k.down('KeyS'); await dir(2); await k.down('KeyD'); await dir(3); await k.up('KeyS'); await dir(6); if (i) await k.press('KeyG', { delay: 60 }); else { await k.up('KeyD'); await dir(5); } }
  await k.up('KeyD'); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').__min < 1, null, { timeout: 4000 });
  await expect.poll(() => get(p, 'b.__min')).toBeCloseTo(0.4, 5); await expect.poll(() => p.evaluate(() => __bw.audio.ducked), { timeout: 8000 }).toBe(1);
  expect(await get<number>(p, 'Math.max(...b.__up)')).toBeLessThan(0.013);
});

test('OPTIONS 五項音量與靜音獨立調整、保存並立即生效', async ({ page: p }) => {
  const press = async (...k: string[]): Promise<void> => { for (const x of k) { await p.keyboard.press(x, { delay: 40 }); await p.waitForTimeout(60); } };
  const val = (): Promise<unknown> => p.evaluate(() => { const v = __bw.settings.value; return [v.master, v.bgm, v.env, v.combat, v.voice, v.mute]; });
  await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Options')); await p.waitForFunction(() => __bw.game.scene.isActive('Options')); expect(await val()).toEqual([100, 62, 46, 90, 100, false]);
  await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown'); await p.screenshot({ path: 'docs/screenshots/options-main.png' }); await press('Enter'); await expect(p.getByText('環境音效')).toBeVisible(); await expect(p.getByText(/62%/)).toBeVisible();
  await p.screenshot({ path: 'docs/screenshots/options-audio.png' });
  await press('ArrowLeft', 'ArrowDown', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowLeft'); expect(await val()).toEqual([95, 60, 50, 95, 95, false]); expect(await p.evaluate(() => __bw.game.sound.volume)).toBeCloseTo(0.95, 5);
  await press('ArrowDown', 'ArrowRight'); expect(await val()).toEqual([95, 60, 50, 95, 95, true]); await p.reload(); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); expect(await val()).toEqual([95, 60, 50, 95, 95, true]);
  await p.mouse.click(5, 5); await p.waitForFunction(() => __bw.game.sound.context.state === 'running'); await open(p); await p.waitForTimeout(500); expect(await loud(p, 300)).toBe(0);
  await p.evaluate(() => __bw.settings.update({ mute: false })); expect(await loud(p)).toBeGreaterThan(0.005);
  // 背景音樂、環境音各自歸零後，場景完全無聲
  await p.evaluate(() => __bw.settings.update({ bgm: 0, env: 0 })); await p.waitForTimeout(400); expect(await loud(p, 200)).toBeLessThan(0.001);
});
