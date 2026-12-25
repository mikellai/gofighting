import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const B = '__bw.game.scene.getScene("Battle")';
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = ${B}, s = b.state; return ${fn}; })()`) as Promise<T>;
/** 條件成立的那個畫面立刻停住，截圖後再繼續 */
const freeze = async (p: Page, cond: string, name: string): Promise<void> => {
  await p.waitForFunction(`(() => { const b = ${B}, s = b.state; if (!(${cond})) return false; b.paused = true; return true; })()`, null, { timeout: 8000 });
  await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/chi-${name}.png` }); await get(p, '(b.paused = false, 1)');
};
const open = async (p: Page, mode: string, p2: string, dummy = 'stand'): Promise<void> => {
  await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title'));
  await p.evaluate(([m, q, d]) => { __bw.session.dummy = d; __bw.session.setup = { mode: m, p1: 'kenji', p2: q, difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }, [mode, p2, dummy]);
  await p.waitForFunction(() => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').state?.phase === 'fight', null, { timeout: 20_000 }); await p.waitForTimeout(150);
};
/** 實際鍵盤輸入 236+LP；left 為面向左 */
const cast = async (p: Page, keys = ['KeyS', 'KeyD', 'KeyF']): Promise<void> => {
  const [down, fwd, lp] = keys, k = p.keyboard, who = lp === 'KeyF' ? 0 : 1;
  const dir = (d: number): Promise<unknown> => p.waitForFunction(([w, n]) => __bw.game.scene.getScene('Battle').state.f[w].hist.at(-1)?.dir === n, [who, d]);
  await k.down(down); await dir(2); await k.down(fwd); await dir(3); await k.up(down); await dir(6); await k.down(lp);
  await p.waitForFunction((w) => __bw.game.scene.getScene('Battle').state.f[w].move === 'kenji_special1', who, { timeout: 2000 }); await k.up(lp); await k.up(fwd);
};
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); });
test.afterEach(() => expect(errors).toEqual([]));

test('氣功波：遠距離命中', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await get(p, '(s.f[0].x = 230, s.f[1].x = 540, 1)');
  const shot = cast(p); await freeze(p, 's.f[0].move === "kenji_special1" && s.f[0].moveT >= 5 && s.f[0].moveT <= 8', 'charge'); await shot;
  await freeze(p, 's.shots[0] && s.shots[0].age >= 1 && s.shots[0].age < 6', 'release'); await freeze(p, 's.shots[0] && s.shots[0].age > 18', 'fly'); await freeze(p, 'b.chi.bursts.length && s.f[1].hp < 1000', 'hit-far');
  await expect.poll(() => get(p, '[s.f[1].hp, s.f[0].maxCombo, s.shots, b.fxCount]')).toEqual([910, 1, [], 0]);
});

test('氣功波：近距離命中，R 重置清空飛行中的波', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await get(p, '(s.f[0].x = 370, s.f[1].x = 400, 1)'); await cast(p); await freeze(p, 'b.chi.bursts.length && s.f[1].hp < 1000', 'hit-near');
  await expect.poll(() => get(p, '[b.fxCount, s.f[0].state, s.f[1].hp]')).toEqual([0, 'idle', 910]);
  await p.keyboard.press('KeyR'); await expect.poll(() => get(p, 's.f[1].hp')).toBe(1000); await get(p, '(s.f[0].x = 200, s.f[1].x = 570, 1)');
  await cast(p); await p.waitForFunction(() => { const s = __bw.game.scene.getScene('Battle').state; if (!s.shots[0]) return false; window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR' })); return true; });
  await expect.poll(() => get(p, '[s.shots, s.f[0].x, s.f[1].hp]')).toEqual([[], 314, 1000]);
});

test('氣功波：面向左', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await get(p, '(s.f[0].x = 520, s.f[1].x = 260, 1)'); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].facing === -1);
  await cast(p, ['KeyS', 'KeyA', 'KeyF']); await freeze(p, 's.shots[0] && s.shots[0].dir === -1 && s.shots[0].age > 10', 'left'); await expect.poll(() => get(p, 's.f[1].hp')).toBe(910);
});

test('氣功波：假人防禦與招式表', async ({ page: p }) => {
  await open(p, 'training', 'rex', 'guard'); await get(p, '(s.f[0].x = 280, s.f[1].x = 480, 1)'); await cast(p); await freeze(p, 'b.chi.bursts.length && s.f[1].state === "blockstun"', 'block');
  expect(await get(p, 's.f[1].hp')).toBe(991);
  await get(p, '(b.pause(), b.showMoves(), 1)'); await expect(p.getByText('赤雷氣功波').first()).toBeVisible(); await p.screenshot({ path: 'docs/screenshots/chi-moves.png' });
});

test('氣功波：暫停凍結與跳躍閃避', async ({ page: p }) => {
  await open(p, 'versus', 'rex'); await get(p, '(s.f[0].x = 214, s.f[1].x = 566, 1)');
  // 在頁面內依距離觸發跳躍，不受測試程式與瀏覽器之間的延遲影響
  await p.evaluate(() => { const key = (t: string, code: string): void => { window.dispatchEvent(new KeyboardEvent(t, { code })); }; const w = (): void => { const s = __bw.game.scene.getScene('Battle').state, q = s.shots[0]; if (q && s.f[1].x - q.x < 235) { key('keydown', 'ArrowLeft'); key('keydown', 'ArrowUp'); setTimeout(() => { key('keyup', 'ArrowUp'); key('keyup', 'ArrowLeft'); }, 60); } else requestAnimationFrame(w); }; w(); });
  await cast(p); await p.waitForFunction(() => { const b = __bw.game.scene.getScene('Battle'); if (!b.state.shots[0]) return false; b.pause(); return true; });
  const x = await get<number>(p, 's.shots[0].x'); await p.waitForTimeout(400); expect(await get(p, 's.shots[0].x')).toBe(x); await p.keyboard.press('Escape');
  await freeze(p, 's.f[1].y < -30 && s.shots[0] && Math.abs(s.shots[0].x - s.f[1].x) < 40', 'jump'); await expect.poll(() => get(p, 's.shots.length')).toBe(0); expect(await get(p, 's.f[1].hp')).toBe(1000);
});

test('氣功波：鏡像對戰互穿', async ({ page: p }) => {
  await open(p, 'versus', 'kenji'); await get(p, '(s.f[0].x = 230, s.f[1].x = 540, 1)');
  await Promise.all([cast(p), cast(p, ['ArrowDown', 'ArrowLeft', 'KeyK'])]);
  await freeze(p, 's.shots[0] && s.shots[1]', 'mirror'); await expect.poll(() => get(p, 's.f.map(f => f.hp)')).toEqual([910, 910]);
});

// ── 赤雷・天轟波 ──
/** 實際鍵盤輸入 236236+HP */
const castSuper = async (p: Page, fwd = 'KeyD'): Promise<void> => {
  const k = p.keyboard, dir = (d: number): Promise<unknown> => p.waitForFunction((n) => __bw.game.scene.getScene('Battle').state.f[0].hist.at(-1)?.dir === n, d);
  await get(p, '(s.f[0].meter = 300, s.cfg.infiniteMeter = false, 1)');
  for (let i = 0; i < 2; i++) { await k.down('KeyS'); await dir(2); await k.down(fwd); await dir(3); await k.up('KeyS'); await dir(6); if (i) await k.down('KeyG'); else { await k.up(fwd); await dir(5); } }
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].move === 'kenji_super', null, { timeout: 2000 }); await k.up('KeyG'); await k.up(fwd);
};
/** 特效結束後，亮度、鏡頭與物件都要回到原狀 */
const settled = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.fxCount, b.dim.visible, b.world.x, b.world.y, b.world.scaleX, s.shots.length, s.freeze, s.f[0].state]'), { timeout: 15_000 }).toEqual([0, false, 0, 0, 1, 0, 0, 'idle']);
const name = '.supername.on';

test('天轟波：五個階段、扣氣、只扣血一次並恢復場景', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await get(p, '(s.f[0].x = 220, s.f[1].x = 560, 1)'); await castSuper(p); expect(await get(p, 's.f[0].meter')).toBe(0);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.freeze > 0); await expect(p.locator(name)).toContainText('赤雷・天轟波');
  await freeze(p, 's.freeze > 0 && s.freeze < 12', 'super-charge'); await freeze(p, 's.shots[0] && s.shots[0].age > 3', 'super-fly'); expect(await p.locator(name).count()).toBe(0);
  await freeze(p, 's.f[1].hp < 1000 && s.hitstop < 9', 'super-hit'); await settled(p); expect(await get(p, '[s.f[1].hp, s.f[1].state, b.chi.parts.created <= 400]')).toEqual([680, 'idle', true]);
});

test('天轟波：面向左且對手防禦', async ({ page: p }) => {
  await open(p, 'training', 'rex', 'guard'); await get(p, '(s.f[0].x = 540, s.f[1].x = 260, 1)'); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].facing === -1);
  await castSuper(p, 'KeyA'); await freeze(p, 's.shots[0] && s.shots[0].dir === -1 && s.shots[0].age > 3', 'super-left'); await freeze(p, 's.f[1].state === "blockstun" && s.hitstop < 9', 'super-block'); await settled(p); expect(await get(p, 's.f[1].hp')).toBe(968);
});

test('天轟波：閃光減弱與關閉震動、蓄力中重置立即清除', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await p.evaluate(() => { __bw.settings.update({ shake: 0, reduceFlash: true }); const b = __bw.game.scene.getScene('Battle'), t = b.tick.bind(b); (window as any).__seen = { move: 0, flash: 0, parts: 0 }; b.tick = () => { t(); const m = (window as any).__seen; m.move = Math.max(m.move, Math.abs(b.world.x), Math.abs(b.world.scaleX - 1)); m.flash = Math.max(m.flash, b.flashT); m.parts = Math.max(m.parts, b.chi.parts.count); }; });
  await get(p, '(s.f[0].x = 300, s.f[1].x = 480, 1)'); await castSuper(p); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[1].hp === 680); await settled(p);
  const m = await p.evaluate(() => (window as any).__seen); expect([m.move, m.flash]).toEqual([0, 0]); expect(m.parts).toBeLessThan(170);
  await castSuper(p); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.freeze > 0); await p.keyboard.press('KeyR'); await expect.poll(() => get(p, '[s.freeze, s.shots.length, b.fxCount, s.f[0].move, s.f[1].hp]')).toEqual([0, 0, 0, null, 1000]);
});
