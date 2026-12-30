import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = __bw.game.scene.getScene('Battle'); const s = b.state; return ${fn}; })()`) as Promise<T>;
let errors: string[] = [];
test.beforeEach(async ({ page: p }) => {
  errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title'));
});
test.afterEach(() => expect(errors).toEqual([]));
/** 進入新的一場；等到新的 state 建立且開打 */
const open = async (p: Page, mode = 'training'): Promise<string> => {
  await p.evaluate((m) => { (window as any).__old = __bw.game.scene.getScene('Battle').state ?? null; __bw.session.setup = { mode: m, p1: 'nagi', p2: 'kenji', difficulty: 'easy' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }, mode);
  await p.waitForFunction(() => { const b = __bw.game.scene.getScene('Battle'); return __bw.game.scene.isActive('Battle') && b.state && b.state !== (window as any).__old && b.state.phase === 'fight'; }, null, { timeout: 20_000 });
  return get(p, 'b.arena.id');
};
const keys = (p: Page, re: string): Promise<string[]> => p.evaluate((r) => __bw.game.textures.getTextureKeys().filter((k: string) => new RegExp(r).test(k)).sort(), re);
/** 特效貼圖的內容摘要：總透明度與雜湊 */
const pix = (p: Page, side: string): Promise<[number, number]> => p.evaluate((k) => { const t = __bw.game.textures.get(`stagefx_${k}`), d = t.getContext().getImageData(0, 0, t.width, t.height).data; let a = 0, h = 0; for (let i = 0; i < d.length; i += 4) { a += d[i + 3]; h = (h * 31 + d[i] + d[i + 3] * 7) | 0; } return [a, h] as [number, number]; }, side);
const FRONT = ['arena1', 'arena2', 'arena5'];

test('六場各用不同場景：高清底圖、前後景特效持續播放、暫停同步凍結', async ({ page: p }) => {
  test.setTimeout(120_000); const seen: string[] = [];
  for (let i = 0; i < 6; i++) {
    const id = await open(p); seen.push(id);
    // 只保留這場的底圖，且為原始解析度
    expect(await keys(p, '^map_')).toEqual([`map_${id}`]);
    expect(await p.evaluate((k) => { const s = __bw.game.textures.get(k).getSourceImage(); return [s.width, s.height]; }, `map_${id}`)).toEqual([1672, 941]);
    const front = FRONT.includes(id); expect(await keys(p, '^stagefx_')).toEqual(front ? ['stagefx_back', 'stagefx_front'] : ['stagefx_back']);
    // 後景在角色之後、前景在角色與戰鬥特效之前
    expect(await get(p, "[b.world.getIndex(b.stageV.back) < Math.min(...b.views.map((v) => b.world.getIndex(v.sprite))), b.world.getIndex(b.stageV.front) === b.world.length - 1]")).toEqual([true, true]);
    const a = await pix(p, 'back'); expect(a[0]).toBeGreaterThan(0); await expect.poll(async () => (await pix(p, 'back'))[1]).not.toBe(a[1]);
    if (front) expect((await pix(p, 'front'))[0]).toBeGreaterThan(0);
    await p.evaluate(() => { const b = __bw.game.scene.getScene('Battle'); b.arenaT = 438; }); await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/stage-${id}.png` });
    // 暫停：時鐘、重畫次數與像素都不變；恢復後接續而不跳躍
    await p.keyboard.press('Escape'); await expect.poll(() => get(p, 'b.paused')).toBe(true); await p.waitForTimeout(60);
    const t0 = await get<number[]>(p, '[b.arenaT, b.stageV.draws]'), h0 = await pix(p, 'back'); await p.waitForTimeout(500);
    expect(await get(p, '[b.arenaT, b.stageV.draws]')).toEqual(t0); expect(await pix(p, 'back')).toEqual(h0);
    await p.keyboard.press('Escape'); await expect.poll(() => get(p, 'b.paused')).toBe(false); expect((await get<number>(p, 'b.arenaT')) - t0[0]).toBeLessThan(30); await expect.poll(() => get<number>(p, 'b.arenaT')).toBeGreaterThan(t0[0]);
  }
  expect(new Set(seen).size).toBe(6); expect(await open(p)).not.toBe(seen[5]);
  // 離開對戰後釋放特效貼圖
  await p.evaluate(() => __bw.game.scene.getScene('Battle').go('Title')); await p.waitForFunction(() => __bw.game.scene.isActive('Title')); expect(await keys(p, '^stagefx_')).toEqual([]);
});

test('同一場的各回合場景相同，重新開始比賽才換', async ({ page: p }) => {
  const id = await open(p, 'versus'), t = await get<number>(p, 'b.arenaT');
  await get(p, '(s.f[1].hp = 10, s.timer = 1, 1)'); await p.waitForFunction(() => { const s = __bw.game.scene.getScene('Battle').state; return s.round === 2 && s.phase === 'fight'; }, null, { timeout: 20_000 });
  expect(await get(p, 'b.arena.id')).toBe(id); expect(await get<number>(p, 'b.arenaT')).toBeGreaterThan(t); expect(await keys(p, '^map_')).toEqual([`map_${id}`]);
  expect(await open(p, 'versus')).not.toBe(id);
});

test('設定畫面可調整特效品質與強度，保存後在對戰生效', async ({ page: p }) => {
  const press = async (...k: string[]): Promise<void> => { for (const x of k) { await p.keyboard.press(x, { delay: 40 }); await p.waitForTimeout(60); } };
  const val = (): Promise<unknown> => p.evaluate(() => [__bw.settings.value.fxQuality, __bw.settings.value.fxPower]);
  await press('ArrowUp', 'Enter'); await p.waitForFunction(() => __bw.game.scene.isActive('Options')); await press('ArrowDown', 'ArrowDown', 'ArrowDown'); expect(await val()).toEqual(['high', 10]);
  await p.screenshot({ path: 'docs/screenshots/options-stagefx.png' });
  await press('ArrowLeft', 'ArrowDown', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft'); expect(await val()).toEqual(['low', 7]); await expect(p.getByText('◀ 省效能 ▶')).toBeVisible();
  await p.reload(); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); expect(await val()).toEqual(['low', 7]);
  // 省效能：無前景，重畫次數減半，模擬仍為每秒 60 步
  await open(p); expect(await keys(p, '^stagefx_')).toEqual(['stagefx_back']);
  const a = await get<number[]>(p, '[b.arenaT, b.stageV.draws]'); await p.waitForTimeout(1000); const b = await get<number[]>(p, '[b.arenaT, b.stageV.draws]');
  expect(b[0] - a[0]).toBeGreaterThan(50); expect((b[1] - a[1]) / (b[0] - a[0])).toBeLessThan(0.56);
  for (const o of [{ fxQuality: 'off', fxPower: 10 }, { fxQuality: 'high', fxPower: 0 }]) { await p.evaluate((v) => __bw.settings.update(v), o); const id = await open(p); expect(await keys(p, '^stagefx_')).toEqual([]); expect(await keys(p, '^map_')).toEqual([`map_${id}`]); }
});
