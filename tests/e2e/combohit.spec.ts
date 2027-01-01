import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const B = '__bw.game.scene.getScene("Battle")';
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = ${B}, s = b.state; return ${fn}; })()`) as Promise<T>;
/** 條件成立的那一步立刻停住，截圖後再繼續。逐邏輯步檢查，畫面掉幀補算時也不會錯過短暫的條件 */
const freeze = async (p: Page, cond: string, name: string): Promise<void> => {
  await get(p, `((() => { const ok = () => { const s = b.state; return !!(${cond}); }; b.__held = false; const hold = () => { b.paused = b.__held = true; delete b.tick; }; if (ok()) return hold(); b.tick = () => { Object.getPrototypeOf(b).tick.call(b); if (ok()) hold(); }; })(), 1)`);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').__held, null, { timeout: 10_000 });
  await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/combohit-${name}.png` }); await get(p, '(b.paused = false, 1)');
};
const enter = async (p: Page, mode: string, p2: string, dummy = 'stand', p1 = 'rin'): Promise<void> => {
  await p.evaluate(([m, q, d, a]) => { (window as any).__old = __bw.game.scene.getScene('Battle').state ?? null; __bw.session.dummy = d; __bw.session.setup = { mode: m, p1: a, p2: q, difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }, [mode, p2, dummy, p1]);
  await p.waitForFunction(() => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').state !== (window as any).__old && __bw.game.scene.getScene('Battle').state?.phase === 'fight', null, { timeout: 20_000 }); await p.waitForTimeout(150);
};
const open = async (p: Page, mode: string, p2: string, dummy = 'stand'): Promise<void> => { await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await enter(p, mode, p2, dummy); };
const KEYS = [{ D: 'KeyS', L: 'KeyA', R: 'KeyD' }, { D: 'ArrowDown', L: 'ArrowLeft', R: 'ArrowRight' }] as const;
/** 真實鍵盤依序按出方向（以面向右為準），最後一個方向同時按攻擊鍵；每個方向都等模擬收到才繼續 */
const input = async (p: Page, dirs: number[], btns: string[], want: string, o: { who?: 0 | 1; left?: boolean; hold?: boolean } = {}): Promise<void> => {
  const who = o.who ?? 0, K = KEYS[who], k = p.keyboard; let down: string[] = [];
  const keysOf = (d: number): string[] => { const h = (d - 1) % 3 - 1, v = Math.floor((d - 1) / 3) - 1; return [...(v < 0 ? [K.D] : []), ...(h ? [(h > 0) !== !!o.left ? K.R : K.L] : [])]; };
  for (const d of dirs) {
    const next = keysOf(d); for (const x of next) if (!down.includes(x)) await k.down(x); for (const x of down) if (!next.includes(x)) await k.up(x); down = next;
    await p.waitForFunction(([w, n]) => __bw.game.scene.getScene('Battle').state.f[w].hist.at(-1)?.dir === n, [who, d]);
  }
  for (const b of btns) await k.down(b);
  await p.waitForFunction(([w, m]) => __bw.game.scene.getScene('Battle').state.f[w as number].move === m, [who, want] as const, { timeout: 2500 });
  if (!o.hold) for (const b of btns) await k.up(b);
  for (const x of down) await k.up(x);
};
const meter = (p: Page, n: number): Promise<unknown> => get(p, `(s.cfg.infiniteMeter = false, s.f[0].meter = ${n}, 1)`);
const place = (p: Page, a: number, b: number): Promise<unknown> => get(p, `(s.f[0].x = ${a}, s.f[1].x = ${b}, 1)`);
/** 特效結束後，亮度、鏡頭與物件都要回到原狀 */
const settled = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.fxCount, b.dim.visible, b.world.x, b.world.y, b.world.scaleX, s.shots.length, s.freeze, s.f[0].state, s.f[1].state, s.f[0].y]'), { timeout: 20_000 }).toEqual([0, false, 0, 0, 1, 0, 0, 'idle', 'idle', 0]);
const SUP = [2, 3, 6, 2, 3, 6];
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); });
test.afterEach(() => expect(errors).toEqual([]));

for (const [me, foe] of [['kenji', 'rin'], ['rin', 'kenji'], ['kenji', 'kenji'], ['rin', 'rin']] as const) for (const left of [false, true]) test(`${me} 對 ${foe}（${left ? '面向左' : '面向右'}）：連打時三種受擊姿勢輪替`, async ({ page: p }) => {
  await open(p, 'training', foe); await enter(p, 'training', foe, 'stand', me); await place(p, left ? 430 : 350, left ? 350 : 430); if (left) await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].facing === -1);
  // 每個畫面記錄守方播放的動作與格數，以及攻方是否誤用受擊圖
  await get(p, `(() => { b.__pose = []; b.__own = []; const r = b.render.bind(b); b.render = () => { r(); if (b.state.f[1].state === 'thrown') { b.__pose.push([b.views[1].sprite.texture.key, b.views[1].sprite.frame.name, b.views[1].sprite.flipX]); b.__own.push(b.views[0].sprite.texture.key); } }; return 1; })()`);
  await meter(p, 300); await input(p, SUP, ['KeyO'], `${me}_sp2`, { left });
  const shot = async (n: number, t: number): Promise<void> => freeze(p, `s.f[0].move === "${me}_sp2_rush" && s.f[0].moveT >= ${t}`, `${me}-${foe}${left ? '-left' : ''}-${n}`);
  const T = me === 'kenji' ? [3, 14, 26] : [2, 5, 9]; for (let i = 0; i < 3; i++) await shot(i, T[i]);
  await settled(p); const log = await get<[string, string, boolean][]>(p, 'b.__pose'), pal = me === foe ? 'p2' : 'p1';
  const page = await p.evaluate(([c, q]) => __bw.game.textures.getTextureKeys().filter((k: string) => k.startsWith(`fighter_${c}_${q}_`)).length - 1, [foe, pal]); const key = `fighter_${foe}_${pal}_${page}`, hurt = log.filter((q) => q[0] === key);
  expect(new Set(hurt.map((q) => q[1])).size).toBe(3); expect(hurt.every((q) => q[2] === !left)).toBe(true); expect(log.at(-1)![0]).not.toBe(key); expect(await get<string[]>(p, 'b.__own')).not.toContain(key); expect(await get(p, 's.f[1].hp')).toBe(me === 'kenji' ? 580 : 590);
});
