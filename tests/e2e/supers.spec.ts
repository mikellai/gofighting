import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const B = '__bw.game.scene.getScene("Battle")';
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = ${B}, s = b.state; return ${fn}; })()`) as Promise<T>;
const open = async (p: Page, c: string, p2: string, dummy = 'stand', mode = 'training'): Promise<void> => {
  await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title'));
  await p.evaluate(([a, q, d, m]) => { __bw.session.dummy = d; __bw.session.setup = { mode: m, p1: a, p2: q, difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }, [c, p2, dummy, mode]);
  await p.waitForFunction(() => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').state?.phase === 'fight', null, { timeout: 20_000 }); await p.waitForTimeout(150);
};
/** 實際鍵盤輸入 236236 加攻擊鍵 */
const cast = async (p: Page, c: string, btn: string, fwd = 'KeyD'): Promise<void> => {
  const k = p.keyboard, dir = (d: number): Promise<unknown> => p.waitForFunction((n) => __bw.game.scene.getScene('Battle').state.f[0].hist.at(-1)?.dir === n, d);
  await get(p, '(s.f[0].meter = 300, s.cfg.infiniteMeter = false, 1)');
  for (let i = 0; i < 2; i++) { await k.down('KeyS'); await dir(2); await k.down(fwd); await dir(3); await k.up('KeyS'); await dir(6); if (i) await k.down(btn); else { await k.up(fwd); await dir(5); } }
  await p.waitForFunction((m) => __bw.game.scene.getScene('Battle').state.f[0].move === m, `${c}_sp1`, { timeout: 2000 }); await k.up(btn); await k.up(fwd);
};
const settled = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.fxCount, b.dim.visible, b.world.x, b.world.y, b.world.scaleX, s.casts.length, s.freeze, s.f[0].state]'), { timeout: 15_000 }).toEqual([0, false, 0, 0, 1, 0, 0, 'idle']);
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); });
test.afterEach(() => expect(errors).toEqual([]));

// 原本的範圍型超必殺已沒有角色使用（判定由 supers.test.ts 驗證）；這裡以 REX 的雙龍爆炎拳檢查超必殺共用的畫面流程
const P = 'KeyL', near = (p: Page): Promise<unknown> => get(p, '(s.f[0].x = 350, s.f[1].x = 420, 1)');
test('超必殺：閃光減弱與關閉震動；蓄力與施放中重置立即清除', async ({ page: p }) => {
  await open(p, 'rex', 'kenji'); await p.evaluate(() => { __bw.settings.update({ shake: 0, reduceFlash: true }); const b = __bw.game.scene.getScene('Battle'), t = b.tick.bind(b); (window as any).__seen = [0, 0]; b.tick = () => { t(); const m = (window as any).__seen; m[0] = Math.max(m[0], Math.abs(b.world.x), Math.abs(b.world.scaleX - 1)); m[1] = Math.max(m[1], b.flashT); }; });
  await near(p); await cast(p, 'rex', P); await expect(p.locator('.supername')).toHaveCount(2); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[1].hp < 1000); await settled(p); expect(await p.evaluate(() => (window as any).__seen)).toEqual([0, 0]);
  for (const cond of ['s.freeze > 0', 's.f[0].moveT > 20']) { await expect.poll(() => get(p, 's.f[0].state')).toBe('idle'); await cast(p, 'rex', P); await p.waitForFunction(`(() => { const s = ${B}.state; if (!(${cond})) return false; for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: 'KeyR' })); return true; })()`); await expect.poll(() => get(p, '[s.freeze, s.casts.length, b.fxCount, s.f[1].hp]')).toEqual([0, 0, 0, 1000]); }
});

test('超必殺 KO：畫面收尾後清空，下一回合不殘留', async ({ page: p }) => {
  await open(p, 'rex', 'rex', 'stand', 'versus'); await near(p); await get(p, '(s.f[1].hp = 50, 1)'); await cast(p, 'rex', P);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.phase === 'roundEnd'); expect(await get(p, '[s.casts.length, s.wins]')).toEqual([0, [1, 0]]);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.round === 2, null, { timeout: 15_000 }); await expect.poll(() => get(p, '[b.fxCount, b.dim.visible, s.f[1].hp]')).toEqual([0, false, 1000]);
});
