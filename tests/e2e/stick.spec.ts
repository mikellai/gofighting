import { expect, test } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
for (const [w, h] of [[844, 390], [390, 844]] as const) test(`透明搖桿 ${w}×${h}：八方向、滑出底盤、搓招與放開歸位`, async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), p = await c.newPage();
  await p.goto('/'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title'));
  await p.evaluate(() => { __bw.session.setup = { mode: 'training', p1: 'kenji', p2: 'rin', difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }); await p.waitForFunction(() => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').state?.phase === 'fight'); await p.waitForTimeout(300);
  const turned = await p.evaluate(() => __bw.layout.turned), cdp = await c.newCDPSession(p), box = (await p.locator('.pad-dir').boundingBox())!, atk = (await p.locator('.pad-atk').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  // 遊戲內的方向換成螢幕座標；直拿時舞台順時針轉 90 度
  const at = (dx: number, dy: number): { x: number; y: number; id: number } => turned ? { x: cx - dy, y: cy + dx, id: 1 } : { x: cx + dx, y: cy + dy, id: 1 };
  const touch = (type: string, ...pts: { x: number; y: number; id: number }[]): Promise<unknown> => cdp.send('Input.dispatchTouchEvent', { type: type as any, touchPoints: pts });
  const bits = (): Promise<number> => p.evaluate(() => __bw.input.touch.peek()), knob = (): Promise<number[]> => p.evaluate(() => { const s = (document.querySelector('.pad-dir b') as HTMLElement).style; return [parseFloat(s.left) - 50, parseFloat(s.top) - 50]; });
  await touch('touchStart', at(0, 0)); await expect.poll(bits).toBe(0);
  for (const [dx, dy, b] of [[1, 0, 8], [1, 1, 10], [0, 1, 2], [-1, 1, 6], [-1, 0, 4], [-1, -1, 5], [0, -1, 1], [1, -1, 9]] as const) { await touch('touchMove', at(dx * 45, dy * 45)); await expect.poll(bits).toBe(b); const k = await knob(); expect(k.map(Math.round).map(Math.sign)).toEqual([dx, dy]); }
  // 滑出底盤仍維持方向，搖桿頭停在邊緣
  await touch('touchMove', at(150, 0)); await expect.poll(bits).toBe(8); expect((await knob())[0]).toBeCloseTo(30, 0);
  await touch('touchEnd'); await expect.poll(bits).toBe(0); expect(await knob()).toEqual([0, 0]);
  // 連續滑動下、下前、前，加輕拳：赤雷氣功波
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].state === 'idle');
  await touch('touchStart', at(0, 45)); await p.waitForTimeout(50); await touch('touchMove', at(32, 32)); await p.waitForTimeout(50); await touch('touchMove', at(45, 0)); await p.waitForTimeout(30);
  const lp = turned ? { x: atk.x + atk.width * 0.75, y: atk.y + atk.height * 0.25, id: 2 } : { x: atk.x + atk.width * 0.25, y: atk.y + atk.height * 0.25, id: 2 };
  await touch('touchStart', at(45, 0), lp); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].move === 'kenji_special1', null, { timeout: 2000 });
  await p.screenshot({ path: `docs/screenshots/stick-${w}.png` }); await touch('touchEnd'); await expect.poll(bits).toBe(0); await c.close();
});
