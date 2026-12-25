import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const B = '__bw.game.scene.getScene("Battle")';
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = ${B}, s = b.state; return ${fn}; })()`) as Promise<T>;
const freeze = async (p: Page, cond: string, name: string): Promise<void> => {
  await p.waitForFunction(`(() => { const b = ${B}, s = b.state; if (!(${cond})) return false; b.paused = true; return true; })()`, null, { timeout: 8000 });
  await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/super-${name}.png` }); await get(p, '(b.paused = false, 1)');
};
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
  await p.waitForFunction((m) => __bw.game.scene.getScene('Battle').state.f[0].move === m, `${c}_super`, { timeout: 2000 }); await k.up(btn); await k.up(fwd);
};
const settled = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.fxCount, b.dim.visible, b.world.x, b.world.y, b.world.scaleX, s.casts.length, s.freeze, s.f[0].state]'), { timeout: 15_000 }).toEqual([0, false, 0, 0, 1, 0, 0, 'idle']);
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); });
test.afterEach(() => expect(errors).toEqual([]));

const HP = 'KeyG', HK = 'KeyJ';
for (const [c, name, btn, gap, dmg, chip, at] of [
  ['rex', '蒼雷・破音拳', HP, 300, 340, 34, 21], ['rin', '滄龍・迴天舞', HK, 150, 310, 32, 16], ['diego', '焚天・鳳凰膝', HK, 130, 330, 33, 17], ['luna', '星蝕・三日月', HK, 240, 310, 32, 17], ['victor', '斷層・翡翠崩城', HP, 300, 350, 35, 34],
] as const) test(`${name}：命中、扣氣、恢復場景；面向左被防禦`, async ({ page: p }) => {
  await open(p, c, 'kenji'); await get(p, `(s.f[0].x = ${384 - gap / 2}, s.f[1].x = ${384 + gap / 2}, 1)`); const go = cast(p, c, btn);
  await freeze(p, 's.freeze > 0 && s.freeze < 8', `${c}-charge`); await go; await expect(p.locator('.supername')).toHaveCount(2); await expect(p.locator('.supername').first()).toContainText(name); expect(await get(p, 's.f[0].meter')).toBe(0);
  await freeze(p, `s.casts[0] && s.casts[0].t >= ${at}`, c); await p.waitForFunction((h) => __bw.game.scene.getScene('Battle').state.f[1].hp === h, 1000 - dmg); await settled(p); expect(await p.locator('.supername.on').count()).toBe(0);
  // 換到右側、對手全防
  await p.keyboard.press('KeyR'); await expect.poll(() => get(p, 's.f[1].hp')).toBe(1000); await get(p, `(b.dummy.mode = 'guard', s.f[0].x = ${384 + gap / 2.4}, s.f[1].x = ${384 - gap / 2.4}, 1)`); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].facing === -1);
  await cast(p, c, btn, 'KeyA'); await expect.poll(() => get(p, 's.f[1].hp')).toBe(1000 - chip); await settled(p);
});

test('超必殺：閃光減弱與關閉震動；蓄力與施放中重置立即清除', async ({ page: p }) => {
  await open(p, 'victor', 'luna'); await p.evaluate(() => { __bw.settings.update({ shake: 0, reduceFlash: true }); const b = __bw.game.scene.getScene('Battle'), t = b.tick.bind(b); (window as any).__seen = [0, 0]; b.tick = () => { t(); const m = (window as any).__seen; m[0] = Math.max(m[0], Math.abs(b.world.x), Math.abs(b.world.scaleX - 1)); m[1] = Math.max(m[1], b.flashT); }; });
  await cast(p, 'victor', HP); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[1].hp === 650); await settled(p); expect(await p.evaluate(() => (window as any).__seen)).toEqual([0, 0]);
  for (const cond of ['s.freeze > 0', 's.casts[0] && s.casts[0].t > 26']) { await expect.poll(() => get(p, 's.f[0].state')).toBe('idle'); await cast(p, 'victor', HP); await p.waitForFunction(`(() => { const s = ${B}.state; if (!(${cond})) return false; for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: 'KeyR' })); return true; })()`); await expect.poll(() => get(p, '[s.freeze, s.casts.length, b.fxCount, s.f[1].hp]')).toEqual([0, 0, 0, 1000]); }
});

test('超必殺 KO：畫面收尾後清空，下一回合不殘留', async ({ page: p }) => {
  await open(p, 'rex', 'rex', 'stand', 'versus'); await get(p, '(s.f[1].hp = 50, 1)'); await cast(p, 'rex', HP);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.phase === 'roundEnd'); expect(await get(p, '[s.casts.length, s.wins]')).toEqual([0, [1, 0]]);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.round === 2, null, { timeout: 15_000 }); await expect.poll(() => get(p, '[b.fxCount, b.dim.visible, s.f[1].hp]')).toEqual([0, false, 1000]);
});
