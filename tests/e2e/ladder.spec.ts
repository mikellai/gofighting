import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
let errors: string[] = [];
test.beforeEach(async ({ page: p }) => {
  errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await p.waitForTimeout(200);
});
test.afterEach(() => expect(errors).toEqual([]));
const scene = (p: Page, k: string): Promise<unknown> => p.waitForFunction((n) => __bw.game.scene.isActive(n), k, { timeout: 20_000 });
const press = async (p: Page, ...ks: string[]): Promise<void> => { for (const k of ks) { await p.keyboard.press(k, { delay: 40 }); await p.waitForTimeout(90); } };
const run = (p: Page): Promise<any> => p.evaluate(() => ({ ...__bw.session.ladder, p1: __bw.session.setup.p1, p2: __bw.session.setup.p2 }));
/** 從標題以按鍵選 KENJI 開始闖關 */
const start = async (p: Page): Promise<void> => { await press(p, 'Enter'); await scene(p, 'Select'); await press(p, 'KeyD', 'KeyJ'); await expect(p.getByText('左右選擇難度，再按確認開戰')).toBeVisible(); await press(p, 'KeyJ'); await scene(p, 'Battle'); };
/** 直接把比賽推到指定勝方，走遊戲自己的結算流程 */
const finish = async (p: Page, winner: 0 | 1): Promise<void> => {
  await p.waitForFunction(() => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').state?.phase !== 'matchEnd');
  await p.evaluate((w) => { const s = __bw.game.scene.getScene('Battle').state; s.wins = w === 0 ? [2, 0] : [0, 2]; s.winner = w; s.phase = 'matchEnd'; s.phaseT = 0; __bw.game.scene.getScene('Battle').vsT = 1; }, winner);
  await scene(p, 'Results');
};

test('只選自己的角色，對手由抽選決定；獲勝後自動進下一關並換對手', async ({ page: p }) => {
  await press(p, 'Enter'); await scene(p, 'Select'); await expect(p.getByText('???')).toBeVisible();
  await press(p, 'KeyD', 'KeyJ'); await expect(p.getByText('左右選擇難度，再按確認開戰')).toBeVisible();
  // 難度步驟按返回可重新選自己
  await press(p, 'Escape'); await expect(p.getByText('選擇你的角色')).toBeVisible(); await press(p, 'KeyJ', 'KeyJ');
  await expect(p.getByText('抽選對手中…')).toBeVisible(); await expect(p.getByText(/^第 1 關　對手 /)).toBeVisible(); await scene(p, 'Battle');
  await expect(p.getByText('STAGE 1 / 11')).toBeVisible();
  const a = await run(p); expect(a.p1).toBe('kenji'); expect(a.p2).toBe(a.order[0]); expect(a.order).not.toContain('kenji');
  await finish(p, 0); await expect(p.getByText('STAGE CLEAR')).toBeVisible(); await expect(p.getByText('第 2 關對手')).toBeVisible();
  // 不按任何鍵也會前進
  await scene(p, 'Battle'); await expect(p.getByText('STAGE 2 / 11')).toBeVisible(); const b = await run(p); expect([b.stage, b.p1, b.p2]).toEqual([1, 'kenji', a.order[1]]);
  expect(await p.evaluate(() => __bw.game.scene.getScene('Battle').state.cfg.p2)).toBe(a.order[1]);
});

test('落敗：倒數中選繼續會重打同一關；返回鍵只移到認輸；認輸後結束', async ({ page: p }) => {
  await start(p); await finish(p, 0); await p.waitForTimeout(400); await press(p, 'Enter'); await scene(p, 'Battle'); const a = await run(p); expect(a.stage).toBe(1);
  await finish(p, 1); await expect(p.getByText('CONTINUE?')).toBeVisible(); await expect(p.getByText('10', { exact: true })).toBeVisible();
  // 剛落敗的連按不算數
  await p.keyboard.press('KeyJ'); expect(await p.evaluate(() => __bw.game.scene.isActive('Results'))).toBe(true);
  await expect(p.getByText('8', { exact: true })).toBeVisible(); await press(p, 'Enter'); await scene(p, 'Battle');
  const b = await run(p); expect([b.stage, b.p2, b.continues]).toEqual([1, a.p2, 1]); expect(await p.evaluate(() => __bw.game.scene.getScene('Battle').state.wins)).toEqual([0, 0]);
  await finish(p, 1); await p.waitForTimeout(900); await press(p, 'Escape'); expect(await p.evaluate(() => __bw.game.scene.getScene('Results').sel)).toBe(1); await expect(p.getByText('CONTINUE?')).toBeVisible();
  await press(p, 'Enter'); await expect(p.getByText('GAME OVER')).toBeVisible(); await expect(p.getByText('止步第 2 關')).toBeVisible();
  await p.waitForTimeout(300); await press(p, 'Enter'); await scene(p, 'Battle'); const c = await run(p); expect([c.stage, c.p1, c.continues]).toEqual([0, 'kenji', 0]);
  // 上次認輸的畫面不得殘留到新的闖關
  await finish(p, 0); await expect(p.getByText('STAGE CLEAR')).toBeVisible(); await finish(p, 1); await expect(p.getByText('CONTINUE?')).toBeVisible();
});

test('落敗：倒數歸零視為認輸', async ({ page: p }) => {
  await start(p); await finish(p, 1); await expect(p.getByText('CONTINUE?')).toBeVisible(); await p.waitForTimeout(8500); await expect(p.getByText('CONTINUE?')).toBeVisible();
  await expect(p.getByText('GAME OVER')).toBeVisible({ timeout: 5000 });
});

test('十一關全勝後通關，每關對手都不同', async ({ page: p }) => {
  await start(p); const seen: string[] = [];
  for (let i = 0; i < 11; i++) { seen.push((await run(p)).p2); await finish(p, 0); if (i < 10) { await p.waitForTimeout(300); await press(p, 'Enter'); await scene(p, 'Battle'); } }
  expect(new Set(seen).size).toBe(11); await expect(p.getByText('ALL CLEAR')).toBeVisible();
});

test('手機直拿與橫拿：點選角色、難度、繼續與認輸都按得到', async ({ browser }) => {
  for (const [w, h] of [[844, 390], [390, 844]] as const) {
    const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), p = await c.newPage();
    await p.goto('/'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await p.evaluate(() => { __bw.session.setup.mode = 'cpu'; __bw.game.scene.getScenes(true)[0].go('Select'); }); await scene(p, 'Select'); await p.waitForTimeout(300);
    const tap = async (l: ReturnType<Page['locator']>): Promise<void> => { const b = (await l.first().boundingBox())!; await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
    await tap(p.locator('.cell').nth(6)); await tap(p.getByText(/難度/).first()); await scene(p, 'Battle'); expect((await run(p)).p1).toBe('nagi');
    await finish(p, 1); await p.waitForTimeout(900); await p.screenshot({ path: `docs/screenshots/continue-${w}.png` }); await tap(p.getByText('CONTINUE', { exact: true })); await scene(p, 'Battle');
    await finish(p, 1); await p.waitForTimeout(900); await tap(p.getByText('GIVE UP', { exact: true })); await expect(p.getByText('GAME OVER')).toBeVisible(); await c.close();
  }
});
