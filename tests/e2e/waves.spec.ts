import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = __bw.game.scene.getScene("Battle"), s = b.state; return ${fn}; })()`) as Promise<T>;
/** 條件成立的那一步立刻停住，截圖後再繼續。逐邏輯步檢查，畫面掉幀補算時也不會錯過短暫的條件 */
const freeze = async (p: Page, cond: string, name: string): Promise<void> => {
  await get(p, `((() => { const ok = () => { const s = b.state; return !!(${cond}); }; b.__held = false; const hold = () => { b.paused = b.__held = true; delete b.tick; }; if (ok()) return hold(); b.tick = () => { Object.getPrototypeOf(b).tick.call(b); if (ok()) hold(); }; })(), 1)`);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').__held, null, { timeout: 10_000 });
  await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/wave-${name}.png` }); await get(p, '(b.paused = false, 1)');
};
const open = async (p: Page, mode: string, p1: string, p2: string, dummy = 'stand'): Promise<void> => {
  await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title'));
  await p.evaluate(([m, a, q, d]) => { __bw.session.dummy = d; __bw.session.setup = { mode: m, p1: a, p2: q, difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }, [mode, p1, p2, dummy]);
  await p.waitForFunction(() => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').state?.phase === 'fight', null, { timeout: 20_000 }); await p.waitForTimeout(150);
};
const place = (p: Page, a: number, b: number): Promise<unknown> => get(p, `(s.f[0].x = ${a}, s.f[1].x = ${b}, 1)`);
/** 實際鍵盤輸入：REX 236+LP、RIN 214+LP；left 為面向左 */
const cast = async (p: Page, id: string, left = false, expected = MOVE[id]): Promise<void> => {
  const k = p.keyboard, side = (id === 'rex') !== left ? 'KeyD' : 'KeyA', d = id === 'rex' ? [2, 3, 6] : [2, 1, 4];
  const dir = (n: number): Promise<unknown> => p.waitForFunction((x) => __bw.game.scene.getScene('Battle').state.f[0].hist.at(-1)?.dir === x, n);
  await k.down('KeyS'); await dir(d[0]); await k.down(side); await dir(d[1]); await k.up('KeyS'); await dir(d[2]); await k.down('KeyF');
  await p.waitForFunction((m) => __bw.game.scene.getScene('Battle').state.f[0].move === m, expected, { timeout: 2000 }); await k.up('KeyF'); await k.up(side);
};
const MOVE: Record<string, string> = { rex: 'rex_special1', rin: 'rin_special2' };
const CASE = [{ id: 'rex', foe: 'kenji', dmg: 85, chip: 8, name: '破浪拳・蒼雷穿波' }, { id: 'rin', foe: 'kenji', dmg: 75, chip: 7, name: '回風架・碧潮輪' }];
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); });
test.afterEach(() => expect(errors).toEqual([]));

for (const c of CASE) {
  test(`${c.name}：遠距離命中，收招後可走動，特效完全消失`, async ({ page: p }) => {
    await open(p, 'training', c.id, c.foe); await place(p, 200, 580);
    const go = cast(p, c.id); await freeze(p, `s.f[0].move === "${MOVE[c.id]}" && !s.f[0].emitted && s.f[0].moveT >= 2`, `${c.id}-charge`); await go;
    await freeze(p, 's.shots[0] && s.shots[0].age >= 1', `${c.id}-release`); await freeze(p, 's.shots[0] && s.shots[0].age > 24', `${c.id}-fly`);
    if (c.id === 'rin') { await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].state === 'idle'); const x = await get<number>(p, 's.f[0].x'); await p.keyboard.down('KeyD'); await p.waitForFunction((x0) => { const s = __bw.game.scene.getScene('Battle').state; return s.f[0].x > x0 + 3 && s.shots.length === 1; }, x); await p.keyboard.up('KeyD'); }
    await freeze(p, 's.f[1].hp < 1000 && s.hitstop < 4', `${c.id}-hit`);
    await expect.poll(() => get(p, '[s.f[1].hp, s.f[0].maxCombo, s.shots, b.fxCount]')).toEqual([1000 - c.dmg, 1, [], 0]);
  });
  test(`${c.name}：貼身命中；飛行中按 R 重置立即清除`, async ({ page: p }) => {
    await open(p, 'training', c.id, c.foe); await place(p, 370, 400); await cast(p, c.id); await freeze(p, 's.f[1].hp < 1000', `${c.id}-near`); await expect.poll(() => get(p, '[s.f[1].hp, b.fxCount, s.f[0].state]')).toEqual([1000 - c.dmg, 0, 'idle']);
    await p.keyboard.press('KeyR'); await expect.poll(() => get(p, 's.f[1].hp')).toBe(1000); await place(p, 200, 580); await cast(p, c.id);
    await p.waitForFunction(() => { const s = __bw.game.scene.getScene('Battle').state; if (!s.shots[0]) return false; for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: 'KeyR' })); return true; });
    await expect.poll(() => get(p, '[s.shots, s.f[0].x, s.f[1].hp, b.fxCount]')).toEqual([[], 314, 1000, 0]);
  });
  test(`${c.name}：換邊向左、對手防禦`, async ({ page: p }) => {
    await open(p, 'training', c.id, c.foe, 'guard'); await place(p, 540, 260); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].facing === -1);
    await cast(p, c.id, true); await freeze(p, 's.shots[0] && s.shots[0].dir === -1 && s.shots[0].age > 12', `${c.id}-left`); await freeze(p, 's.f[1].state === "blockstun" && s.hitstop < 5', `${c.id}-block`); expect(await get(p, 's.f[1].hp')).toBe(1000 - c.chip);
  });
  test(`${c.name}：假人跳躍閃避；飛行中不能再發射，消失後可以`, async ({ page: p }) => {
    await open(p, 'training', c.id, c.foe, 'jump'); await place(p, 190, 580); await cast(p, c.id);
    await p.waitForFunction(() => { const s = __bw.game.scene.getScene('Battle').state; return s.shots.length === 1 && s.f[0].state !== 'attack'; }); await cast(p, c.id, false, '5LP'); expect(await get(p, 's.shots.length')).toBeLessThanOrEqual(1);
    await freeze(p, 's.f[1].y < -30 && s.shots[0] && Math.abs(s.shots[0].x - s.f[1].x) < 40', `${c.id}-jump`); await expect.poll(() => get(p, '[s.shots.length, s.f[0].state]')).toEqual([0, 'idle']); expect(await get(p, 's.f[1].hp')).toBe(1000);
    await cast(p, c.id); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.shots.length === 1);
  });
  test(`${c.name}：暫停凍結、致勝後清空、離場不殘留`, async ({ page: p }) => {
    await open(p, 'versus', c.id, c.foe); await place(p, 200, 580); await get(p, '(s.f[1].hp = 20, 1)'); await cast(p, c.id);
    await p.waitForFunction(() => { const b = __bw.game.scene.getScene('Battle'); if (!b.state.shots[0]) return false; b.pause(); return true; });
    const x = await get<number>(p, 's.shots[0].x'); await p.waitForTimeout(400); expect(await get(p, 's.shots[0].x')).toBe(x); await p.keyboard.press('Escape');
    await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.phase === 'roundEnd'); expect(await get(p, '[s.shots, s.wins]')).toEqual([[], [1, 0]]);
    await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Title')); await p.waitForFunction(() => __bw.game.scene.isActive('Title')); await open(p, 'training', 'kenji', 'luna'); expect(await get(p, 'b.fxCount')).toBe(0);
    expect(await p.evaluate(() => __bw.game.textures.getTextureKeys().filter((k: string) => /^(wave|vfx_wave)_/.test(k)))).toEqual([]);
  });
}

test('REX 對 RIN：招式表顯示新招，電腦會使用遠距離攻擊', async ({ page: p }) => {
  await open(p, 'cpu', 'rin', 'rex'); await get(p, '(b.pause(), b.showMoves(0), 1)'); await expect(p.getByText('回風架・碧潮輪')).toBeVisible(); await p.screenshot({ path: 'docs/screenshots/wave-moves.png' });
  await get(p, '(b.showMoves(1), 1)'); await expect(p.getByText('破浪拳・蒼雷穿波')).toBeVisible(); await get(p, '(b.resume(), 1)');
  // P1 站在遠處不動，等電腦主動發射
  await p.evaluate(() => { const b = __bw.game.scene.getScene('Battle'), t = b.tick.bind(b); (window as any).__far = 0; b.tick = () => { const s = b.state; s.f[0].hp = s.f[1].hp = 1000; if (!s.shots.length && s.f[1].state !== 'attack') { s.f[0].x = 200; s.f[1].x = Math.max(s.f[1].x, 400); } const n = s.shots.length; t(); if (s.shots.length > n && s.shots.at(-1).kind === 'thunder') (window as any).__far++; }; });
  await p.waitForFunction(() => (window as any).__far >= 2, null, { timeout: 40_000 });
});
