import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const B = '__bw.game.scene.getScene("Battle")';
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = ${B}, s = b.state; return ${fn}; })()`) as Promise<T>;
const U = 1, D = 2, L = 4, R = 8, LP = 16, HP = 32, LK = 64, HK = 128, MP = 256, MK = 512;
type Plan = [mask: number, steps: number][];
const enter = async (p: Page, mode: string, p2 = 'luna', p1 = 'victor'): Promise<void> => {
  await p.evaluate(([m, q, a]) => { (window as any).__old = __bw.game.scene.getScene('Battle').state ?? null; __bw.session.dummy = 'stand'; __bw.session.setup = { mode: m, p1: a, p2: q, difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }, [mode, p2, p1]);
  await p.waitForFunction(() => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').state !== (window as any).__old && __bw.game.scene.getScene('Battle').state?.phase === 'fight', null, { timeout: 20_000 }); await p.waitForTimeout(150);
};
const open = async (p: Page, mode = 'training', p2 = 'luna'): Promise<void> => { await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await enter(p, mode, p2); };
/** 擺位後依模擬步數餵入按鍵，並在指定條件成立的那一步逐一停住截圖 */
const play = async (p: Page, a: number, b: number, plan: Plan, shots: [name: string, cond: string][], o: { meter?: number; boost?: boolean; plan2?: Plan } = {}): Promise<void> => {
  const back = a > b, flip = (q: Plan): Plan => q.map(([m, n]) => [back ? (m & ~(L | R)) | (m & L ? R : 0) | (m & R ? L : 0) : m, n]);
  if (await get(p, 's.cfg.training')) { await get(p, '(s.f[1].hp = 1, 1)'); await p.keyboard.press('KeyR'); } await expect.poll(() => get(p, 's.f[1].hp')).toBe(1000);
  await get(p, `((() => { s.cfg.infiniteMeter = false; s.f[0].x = ${a}; s.f[1].x = ${b}; s.f[0].meter = ${o.meter ?? 0}; s.f[0].boost = ${!!o.boost};
    const keys = [${JSON.stringify(flip([[0, 4], ...plan]))}, ${JSON.stringify(flip(o.plan2 ?? [[0, 1]]))}].map((q) => q.flatMap(([m, n]) => Array(n).fill(m))), n = [0, 0], conds = [${shots.map(([, c]) => `() => { const s = b.state; return !!(${c}); }`).join(',')}];
    __bw.input.sample = (i) => keys[i][n[i]++] ?? 0; b.__at = -1; let k = 0;
    b.tick = () => { Object.getPrototypeOf(b).tick.call(b); if (k < conds.length && conds[k]()) { b.__at = k++; b.paused = true; } }; })(), 1)`);
  for (const [i, [name]] of shots.entries()) { await p.waitForFunction((k) => __bw.game.scene.getScene('Battle').__at === k, i, { timeout: 15_000 }); await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/victor-${name}.png` }); await get(p, '(b.paused = false, 1)'); }
};
const settled = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.fxCount, b.dim.visible, b.world.x, b.world.y, b.world.scaleX, s.shots.length, s.freeze, s.f[0].state, s.f[1].state, s.f[0].y]'), { timeout: 20_000 }).toEqual([0, false, 0, 0, 1, 0, 0, 'idle', 'idle', 0]);
const hp = (p: Page): Promise<number> => get(p, 's.f[1].hp');
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); });
test.afterEach(() => expect(errors).toEqual([]));
const at = (m: string, t: number): string => `s.f[0].move === "${m}" && s.f[0].moveT >= ${t} && s.hitstop === 0`;

test('中攻擊、方向技', async ({ page: p }) => {
  await open(p);
  for (const [n, m, id, t] of [['5mp', MP, '5MP', 8], ['5mk', MK, '5MK', 10], ['strike', R | HP, 'victor_strike', 14], ['knee', R | MK, 'victor_knee', 12], ['reverse', L | HK, 'victor_reverse', 15]] as const) await play(p, 250, 520, [[m, 1]], [[n, at(id, t)]]);
  for (const [n, m, id, t] of [['2mp', MP, '2MP', 8], ['2mk', MK, '2MK', 9]] as const) await play(p, 250, 520, [[D, 8], [D | m, 1]], [[n, at(id, t)]]);
  for (const [n, m, id, t] of [['jmp', MP, 'jMP', 7], ['jmk', MK, 'jMK', 9]] as const) await play(p, 250, 520, [[U, 3], [0, 16], [m, 1]], [[n, at(id, t)]]);
});
test('音速裂空波與閃光翻月踢：真的鍵盤蓄力', async ({ page: p }) => {
  await open(p); await get(p, '(s.f[0].x = 250, s.f[1].x = 540, 1)'); const k = p.keyboard, wait = (f: string): Promise<unknown> => p.waitForFunction(`(() => { const s = ${B}.state; return ${f}; })()`, null, { timeout: 6000 });
  await k.down('KeyS'); await k.down('KeyA'); await wait('s.f[0].sonic.n.back > 50'); await p.screenshot({ path: 'docs/screenshots/victor-charge.png' });
  await get(p, `((() => { b.__held = false; b.tick = () => { Object.getPrototypeOf(b).tick.call(b); if (b.state.f[0].hist.at(-1)?.dir === 6) { b.paused = b.__held = true; delete b.tick; } }; })(), 1)`);
  await k.up('KeyS'); await k.up('KeyA'); await k.down('KeyD'); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').__held); await k.down('KeyL'); await p.waitForTimeout(60); await get(p, '(b.paused = false, 1)');
  await wait('s.f[0].move === "victor_s1_h" || s.f[0].move === "victor_strike"'); expect(await get(p, 's.f[0].move')).toBe('victor_s1_h'); await k.up('KeyL'); await k.up('KeyD'); await expect.poll(() => hp(p)).toBe(930); await settled(p);
});
for (const back of [false, true]) test(`特殊技與融合：面向${back ? '左' : '右'}`, async ({ page: p }) => {
  await open(p); const [a, b] = back ? [530, 240] : [240, 530], z = back ? '-left' : '', C: Plan = [[D | L, 46]];
  await play(p, a, b, [...C, [R | MP, 1]], [[`s1-fly${z}`, 's.shots[0] && s.shots[0].age > 14'], [`s1-hit${z}`, 's.f[1].hp < 1000 && s.hitstop < 3']]); await expect.poll(() => hp(p)).toBe(935); await settled(p);
  await play(p, a, back ? a - 60 : a + 60, [...C, [U | HK, 1]], [[`s2-a${z}`, at('victor_s2_h', 8)], [`s2-b${z}`, at('victor_s2_h', 18)], [`s2-c${z}`, at('victor_s2_h', 30)], [`s2-d${z}`, at('victor_s2_h', 44)]]); await expect.poll(() => hp(p)).toBe(850); await settled(p);
  await play(p, a, b, [[D, 1], [D | L, 1], [L | LP, 1], ...C, [R | HP, 1]], [[`s3${z}`, 's.shots[0] && s.shots[0].age > 10'], [`fuse${z}`, 's.shots.some((q) => q.kind === "cross")'], [`s4-pose${z}`, 's.f[0].move === "victor_s4p_h" && s.f[0].moveT > 27'], [`s4-hit${z}`, 's.f[1].hp < 960']]); await expect.poll(() => hp(p)).toBe(870); await settled(p);
});
test('音速超載與 EX', async ({ page: p }) => {
  await open(p); await play(p, 240, 540, [[D, 2], [0, 1], [D, 1], [D | LP, 1], [LP, 70]], [['ch', at('victor_ch', 30)], ['ch-done', 's.f[0].boost']]); await expect.poll(() => get(p, 's.f[0].boost')).toBe(true);
  await play(p, 240, 540, [[D | L, 46], [R | MP, 1]], [['ch-s1', 's.shots[0] && s.shots[0].age > 14']], { boost: true }); await expect.poll(() => hp(p)).toBe(922); await settled(p);
  await play(p, 240, 540, [[D | L, 46], [R | LP | MP, 1]], [['s1-ex', 's.shots[0] && s.shots[0].age > 10']], { meter: 50 }); await expect.poll(() => hp(p)).toBe(880); await settled(p);
});
test('空中摔：雙方都在空中才抓得到', async ({ page: p }) => {
  await open(p, 'versus'); await play(p, 350, 400, [[U, 3], [0, 13], [LP | LK, 1]], [['airthrow-a', 's.f[0].move === "victor_airthrow_hold" && s.f[0].moveT >= 2'], ['airthrow-b', at('victor_airthrow_hold', 15)], ['airthrow-c', at('victor_airthrow_hold', 27)]], { plan2: [[0, 4], [U, 3]] }); await expect.poll(() => hp(p)).toBe(850); await expect.poll(() => get(p, 's.f.map((f) => [f.y, f.throwPose])')).toEqual([[0, null], [0, null]]);
});
test('音爆颶風：八段 250，場景恢復', async ({ page: p }) => {
  await open(p); await play(p, 260, 380, [[D | L, 62], [R, 2], [L, 2], [R | HP, 1]], [['sp1-a', at('victor_sp1', 5)], ['sp1-b', at('victor_sp1', 20)], ['sp1-c', at('victor_sp1', 48)], ['sp1-d', 's.f[1].hp === 750']], { meter: 100 }); await settled(p); expect(await hp(p)).toBe(750);
});
for (const [back, foe] of [[false, 'luna'], [true, 'kenji']] as const) test(`天空破滅閃：十二段 425，面向${back ? '左' : '右'}，對手 ${foe}`, async ({ page: p }) => {
  await open(p, 'training', foe); const z = back ? '-left' : '', T = [2, 12, 20, 30, 44, 52, 66, 77, 86, 97, 115, 122, 131, 142];
  await play(p, back ? 430 : 340, back ? 340 : 430, [[D | L, 62], [D | R, 2], [D | L, 2], [U | R | HK, 1]], [[`sp2-dash${z}`, at('victor_sp2', 7)], ...T.map((t, i): [string, string] => [`sp2-${i}${z}`, `s.f[0].move === "victor_sp2_rush" && s.f[0].moveT >= ${t}`])], { meter: 300 });
  await settled(p); expect(await hp(p)).toBe(575);
});
test('鏡像換色；換角後不留下專用貼圖', async ({ page: p }) => {
  await open(p, 'versus', 'victor'); await play(p, 260, 520, [[D | L, 46], [R | MP, 1]], [['mirror', 's.shots.length === 2 && s.shots.every((q) => q.age > 6)']], { plan2: [[0, 4], [D | R, 46], [L | MP, 1]] }); await expect.poll(() => get(p, 's.shots.length')).toBe(0); expect(await get(p, 's.f.map((f) => f.hp)')).toEqual([1000, 1000]);
  await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Select')); await p.waitForFunction(() => __bw.game.scene.isActive('Select')); await enter(p, 'training', 'rex', 'luna'); expect(await p.evaluate(() => __bw.game.textures.exists('sonic'))).toBe(false); await expect(p.locator('.hud .charge')).toHaveCount(0);
});
for (const foe of ['kenji', 'rin', 'rex', 'diego']) test(`電腦對戰：VICTOR 與 ${foe} 完整打完一場`, async ({ page: p }) => {
  await open(p, 'cpu', foe); const r = await p.evaluate(async () => {
    const b = __bw.game.scene.getScene('Battle'), C = b.cpu.constructor, me = new C(0, 'hard', 7), used = new Set<string>(), q = b.react.bind(b); b.react = (e: any) => { if (e.type === 'moveStart' && e.who === 0) used.add(e.move); q(e); }; __bw.input.sample = (i: number) => (i ? 0 : me.next(b.state));
    for (let i = 0; i < 40_000 && b.state.phase !== 'matchEnd'; i++) { b.tick(); if (i % 400 === 0) await new Promise((z) => setTimeout(z, 0)); } return { phase: b.state.phase, used: [...used] };
  });
  expect(r.phase).toBe('matchEnd'); expect(r.used.filter((m) => m.startsWith('victor_')).length).toBeGreaterThan(3);
});
test('招式表兩頁都不超出畫面，也不互相重疊', async ({ page: p }) => {
  await open(p); for (const page of [0, 1]) {
    await get(p, `(b.paused || b.pause(), b.showMoves(0, ${page}), 1)`); await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/victor-moves-${page + 1}.png` });
    const r = await p.evaluate(() => { const f = document.getElementById('frame')!.getBoundingClientRect(), b = [...document.querySelectorAll('#ui .t')].filter((e) => e.textContent && e.checkVisibility({ visibilityProperty: true })).map((e) => ({ t: e.textContent!.slice(0, 12), r: e.getBoundingClientRect() })).filter((x) => x.r.width > 0), over: string[] = []; b.forEach((x, i) => { for (const y of b.slice(i + 1)) if (x.r.left < y.r.right - 1 && y.r.left < x.r.right - 1 && x.r.top < y.r.bottom - 2 && y.r.top < x.r.bottom - 2) over.push(`${x.t}|${y.t}`); }); return { right: Math.max(...b.map((x) => (x.r.right - f.left) / f.width)), over }; });
    expect(r.right).toBeLessThan(0.98); expect(r.over).toEqual([]);
  }
});
for (const [w, h] of [[844, 390], [667, 375]] as const) test(`手機簡易模式 ${w}×${h}：蓄滿才出招，沒有十字音爆波單鍵`, async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), p = await c.newPage(); await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await p.evaluate(() => __bw.settings.update({ touchMode: 'simple' })); await enter(p, 'training');
  const easy = p.locator('.pad-easy'); await expect(easy).toContainText('裂空波'); await expect(easy.locator('[data-key="S4"]')).toBeHidden(); await p.screenshot({ path: `docs/screenshots/victor-easy-${w}.png` });
  const tap = async (key: string): Promise<void> => { const q = p.locator(`.pad-easy [data-key="${key}"]`), r = (await q.boundingBox())!, o = { pointerId: 40, pointerType: 'touch', clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true }; await q.dispatchEvent('pointerdown', o); await p.waitForTimeout(90); await q.dispatchEvent('pointerup', o); };
  await get(p, '(b.__deny = 0, b.__r = b.react.bind(b), b.react = (e) => { if (e.type === "deny" && e.reason === "charge") b.__deny++; b.__r(e); }, s.f[0].x = 250, s.f[1].x = 540, 1)'); await tap('S1'); await expect.poll(() => get(p, 'b.__deny')).toBe(1); expect(await get(p, 's.f[0].move')).toBeNull();
  await get(p, '(b.__s = __bw.input.sample.bind(__bw.input), __bw.input.sample = (i) => b.__s(i) | (i ? 0 : 6), 1)'); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].sonic.n.down > 50); await tap('S2'); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].move === 'victor_s2_m', null, { timeout: 4000 }); await c.close();
});
