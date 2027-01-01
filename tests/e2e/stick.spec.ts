import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
for (const [w, h] of [[844, 390], [390, 844]] as const) test(`固定搖桿 ${w}×${h}：一按就出方向、八方向、搓招、放開歸位、不擋選單`, async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), p = await c.newPage();
  await p.goto('/'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title'));
  await p.evaluate(() => { __bw.session.setup = { mode: 'training', p1: 'kenji', p2: 'rin', difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }); await p.waitForFunction(() => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').state?.phase === 'fight'); await p.waitForTimeout(300);
  const turned = await p.evaluate(() => __bw.layout.turned), cdp = await c.newCDPSession(p), box = (await p.locator('.pad-dir').boundingBox())!, atk = (await p.locator('.pad-six').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  // 遊戲內的方向換成螢幕座標；直拿時舞台順時針轉 90 度
  const at = (dx: number, dy: number): { x: number; y: number; id: number } => turned ? { x: cx - dy, y: cy + dx, id: 1 } : { x: cx + dx, y: cy + dy, id: 1 };
  const touch = (type: string, ...pts: { x: number; y: number; id: number }[]): Promise<unknown> => cdp.send('Input.dispatchTouchEvent', { type: type as any, touchPoints: pts });
  const bits = (): Promise<number> => p.evaluate(() => __bw.input.touch.peek()), knob = (): Promise<number[]> => p.evaluate(() => { const s = (document.querySelector('.pad-dir b') as HTMLElement).style; return [parseFloat(s.left) - 50, parseFloat(s.top) - 50]; });
  // 看得到的底盤約 93 px，觸控範圍維持 140 px
  const ring = (await p.locator('.pad-dir svg').boundingBox())!; expect(ring.width).toBeCloseTo(93, 0); expect(box.width).toBeCloseTo(140, 0);
  // 右側按鍵：看得到的圓圈約 41 px（原本的 2/3），觸控範圍仍有 44 px 以上；搖桿離左緣 24 px
  const pads = await p.evaluate(() => ({ dot: parseFloat(getComputedStyle(document.querySelector('.pad-six i')!, '::before').width), left: parseFloat(getComputedStyle(document.querySelector('.pad-dir')!).left), cells: [...document.querySelectorAll<HTMLElement>('.pad-six i, .pad-throw')].map((e) => Math.min(e.offsetWidth, e.offsetHeight)) }));
  expect(pads.dot).toBeCloseTo(41, 0); expect(pads.left).toBe(24); expect(Math.min(...pads.cells)).toBeGreaterThanOrEqual(44);
  await touch('touchStart', at(0, 0)); await expect.poll(bits).toBe(0);
  for (const [dx, dy, b] of [[1, 0, 8], [1, 1, 10], [0, 1, 2], [-1, 1, 6], [-1, 0, 4], [-1, -1, 5], [0, -1, 1], [1, -1, 9]] as const) { await touch('touchMove', at(dx * 45, dy * 45)); await expect.poll(bits).toBe(b); const k = await knob(); expect(k.map(Math.round).map(Math.sign)).toEqual([dx, dy]); }
  // 滑出底盤仍維持方向，搖桿頭停在邊緣
  await touch('touchMove', at(150, 0)); await expect.poll(bits).toBe(8); expect((await knob())[0]).toBeCloseTo(20, 0);
  await touch('touchEnd'); await expect.poll(bits).toBe(0); expect(await knob()).toEqual([0, 0]);
  // 不必先按中心：直接按在底盤某一側就出該方向，底盤不移動
  const ringAt = async (): Promise<number[]> => { const r = (await p.locator('.pad-dir svg').boundingBox())!; return [r.x, r.y]; }, base = await ringAt();
  for (const [dx, dy, b] of [[-1, 0, 4], [1, 0, 8], [0, 1, 2], [0, -1, 1]] as const) {
    await touch('touchStart', at(dx * 35, dy * 35)); await expect.poll(bits).toBe(b); expect(await ringAt()).toEqual(base);
    // 第二根手指不得搶走搖桿
    await touch('touchStart', at(dx * 35, dy * 35), { ...at(-dx * 35, -dy * 35), id: 3 }); expect(await bits()).toBe(b);
    await touch('touchEnd'); await expect.poll(bits).toBe(0);
  }
  const spot = (x: number, y: number): { x: number; y: number; id: number } => turned ? { x: w - y, y: x, id: 1 } : { x, y, id: 1 };
  // 搖桿以外的左側畫面沒有作用；暫停後左側仍可點選選單
  await touch('touchStart', spot(250, 200)); await p.waitForTimeout(60); expect(await p.locator('.pad-dir.held').count()).toBe(0); await touch('touchEnd');
  const tapOn = async (t: string): Promise<void> => { const r = (await p.getByText(t).first().boundingBox())!; await p.touchscreen.tap(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(150); };
  await tapOn('假人：靜止'); await expect(p.getByText('假人：全防')).toBeVisible(); await p.evaluate(() => { const b = __bw.game.scene.getScene('Battle'); b.dummy.mode = 'stand'; b.pause(); }); await p.waitForTimeout(100);
  const item = (await p.getByText('查看招式', { exact: true }).boundingBox())!; await p.touchscreen.tap(turned ? item.x + item.width / 2 : item.x + 4, turned ? item.y + 4 : item.y + item.height / 2); await expect(p.getByText('蒼雷彈').first()).toBeVisible();
  await p.evaluate(() => __bw.game.scene.getScene('Battle').resume());
  // 連續滑動下、下前、前，加輕拳：蒼雷彈
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].state === 'idle');
  const read = (d: number): Promise<unknown> => p.waitForFunction((n) => __bw.game.scene.getScene('Battle').state.f[0].hist.at(-1)?.dir === n, d, { timeout: 2000 });   // 等模擬讀到方向，不靠固定毫秒數
  await touch('touchStart', at(0, 45)); await read(2); await touch('touchMove', at(32, 32)); await read(3);
  const lp = turned ? { x: atk.x + atk.width * 0.75, y: atk.y + atk.height * 0.25, id: 2 } : { x: atk.x + atk.width * 0.25, y: atk.y + atk.height * 0.25, id: 2 };
  // 前與拳連續送出，中間不等往返，否則會超過指令寬限
  await Promise.all([touch('touchMove', at(45, 0)), touch('touchStart', at(45, 0), lp)]); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].move === 'kenji_s1_l', null, { timeout: 2000 });
  await p.screenshot({ path: `docs/screenshots/stick-${w}.png` }); await touch('touchEnd'); await expect.poll(bits).toBe(0); await c.close();
});
