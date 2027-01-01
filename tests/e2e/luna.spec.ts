import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const B = '__bw.game.scene.getScene("Battle")';
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = ${B}, s = b.state; return ${fn}; })()`) as Promise<T>;
const U = 1, D = 2, L = 4, R = 8, LP = 16, HP = 32, LK = 64, HK = 128, MP = 256, MK = 512;
type Plan = [mask: number, steps: number][];
const enter = async (p: Page, mode: string, p2 = 'nagi', p1 = 'luna'): Promise<void> => {
  await p.evaluate(([m, q, a]) => { (window as any).__old = __bw.game.scene.getScene('Battle').state ?? null; __bw.session.dummy = 'stand'; __bw.session.setup = { mode: m, p1: a, p2: q, difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }, [mode, p2, p1]);
  await p.waitForFunction(() => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').state !== (window as any).__old && __bw.game.scene.getScene('Battle').state?.phase === 'fight', null, { timeout: 20_000 }); await p.waitForTimeout(150);
};
const open = async (p: Page, mode = 'training', p2 = 'nagi'): Promise<void> => { await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await enter(p, mode, p2); };
/** 擺位後依模擬步數餵入按鍵，並在指定條件成立的那一步逐一停住截圖 */
const play = async (p: Page, a: number, b: number, plan: Plan, shots: [name: string, cond: string][], o: { meter?: number; boost?: boolean; plan2?: Plan; full?: number } = {}): Promise<void> => {
  const back = a > b, flip = (q: Plan): Plan => q.map(([m, n]) => [back ? (m & ~(L | R)) | (m & L ? R : 0) | (m & R ? L : 0) : m, n]);
  if (await get(p, 's.cfg.training')) { await get(p, '(s.f[1].hp = 1, 1)'); await p.keyboard.press('KeyR'); } await expect.poll(() => get(p, 's.f[1].hp')).toBe(o.full ?? 1000);
  await get(p, `((() => { s.cfg.infiniteMeter = false; s.f[0].x = ${a}; s.f[1].x = ${b}; s.f[0].meter = ${o.meter ?? 0}; s.f[0].boost = ${!!o.boost};
    const keys = [${JSON.stringify(flip([[0, 4], ...plan]))}, ${JSON.stringify(flip(o.plan2 ?? [[0, 1]]))}].map((q) => q.flatMap(([m, n]) => Array(n).fill(m))), n = [0, 0], conds = [${shots.map(([, c]) => `() => { const s = b.state; return !!(${c}); }`).join(',')}];
    __bw.input.sample = (i) => keys[i][n[i]++] ?? 0; b.__at = -1; let k = 0;
    b.tick = () => { Object.getPrototypeOf(b).tick.call(b); if (k < conds.length && conds[k]()) { b.__at = k++; b.paused = true; } }; })(), 1)`);
  for (const [i, [name]] of shots.entries()) { await p.waitForFunction((k) => __bw.game.scene.getScene('Battle').__at === k, i, { timeout: 15_000 }); await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/luna-${name}.png` }); await get(p, '(b.paused = false, 1)'); }
};
const settled = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.fxCount, b.dim.visible, b.world.x, b.world.y, b.world.scaleX, s.shots.length, s.freeze, s.f[0].state, s.f[1].state, s.f[0].y]'), { timeout: 20_000 }).toEqual([0, false, 0, 0, 1, 0, 0, 'idle', 'idle', 0]);
/** 集中仍儲存時腳邊光圈會持續，所以不檢查特效數量 */
const settled2 = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.dim.visible, s.freeze, s.f[0].state, s.f[1].state, s.f[0].y]'), { timeout: 20_000 }).toEqual([false, 0, 'idle', 'idle', 0]);
const hp = (p: Page): Promise<number> => get(p, 's.f[1].hp');
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); });
test.afterEach(() => expect(errors).toEqual([]));
const at = (m: string, t: number): string => `s.f[0].move === "${m}" && s.f[0].moveT >= ${t} && s.hitstop === 0`;

test('中攻擊、方向技', async ({ page: p }) => {
  await open(p);
  for (const [n, m, id, t] of [['5mp', MP, '5MP', 8], ['5mk', MK, '5MK', 10], ['elbow', R | HP, 'luna_elbow', 12], ['backfist', L | MP, 'luna_backfist', 8], ['knee', R | MK, 'luna_knee', 13]] as const) await play(p, 250, 520, [[m, 1]], [[n, at(id, t)]]);
  for (const [n, m, id, t] of [['2mp', MP, '2MP', 8], ['2mk', MK, '2MK', 9]] as const) await play(p, 250, 520, [[D, 8], [D | m, 1]], [[n, at(id, t)]]);
  for (const [n, m, id, t] of [['jmp', MP, 'jMP', 8], ['jmk', MK, 'jMK', 9]] as const) await play(p, 250, 520, [[U, 3], [0, 16], [m, 1]], [[n, at(id, t)]]);
});
for (const back of [false, true]) test(`特殊技：面向${back ? '左' : '右'}`, async ({ page: p }) => {
  await open(p); const z = back ? '-left' : '', x = (gap: number): [number, number] => (back ? [450, 450 - gap] : [300, 300 + gap]);
  await play(p, ...x(90), [[D, 1], [D | R, 1], [R | MK, 1]], [[`s1-a${z}`, at('luna_s1_m', 7)], [`s1-b${z}`, 's.f[1].hp < 1000 && s.hitstop < 3'], [`s1-c${z}`, at('luna_s1_m', 24)]]); await expect.poll(() => hp(p)).toBe(900); await settled(p);
  await play(p, ...x(50), [[R, 1], [D, 1], [D | R | HK, 1]], [[`s2-a${z}`, at('luna_s2_h', 8)], [`s2-b${z}`, at('luna_s2_h', 15)], [`s2-c${z}`, at('luna_s2_h', 28)], [`s2-d${z}`, at('luna_s2_h', 38)]]); await expect.poll(() => hp(p)).toBe(860); await settled(p);
  await play(p, ...x(110), [[D, 1], [D | L, 1], [L | HP, 1]], [[`s3-a${z}`, at('luna_s3_h', 8)], [`s3-b${z}`, 's.f[1].hp < 1000 && s.hitstop < 3']]); await expect.poll(() => hp(p)).toBe(885); await settled(p);
  await play(p, ...x(130), [[U, 2], [0, 14], [D, 1], [D | L, 1], [L | MK, 1]], [[`s4-a${z}`, at('luna_s4_m', 4)], [`s4-b${z}`, at('luna_s4_m', 9)], [`s4-c${z}`, at('luna_s4l_m', 3)]]); await settled(p);
});
test('幻月空襲與三種分支', async ({ page: p }) => {
  await open(p); const S5: Plan = [[D, 1], [D | R, 1], [R | MP, 1], [0, 28]];
  await play(p, 260, 520, S5, [['s5-a', at('luna_s5_m', 12)], ['s5-b', at('luna_s5_m', 20)], ['s5-c', at('luna_s5_m', 27)], ['s5-d', at('luna_s5_m', 36)]]); await settled(p); expect(await hp(p)).toBe(1000);
  await play(p, 280, 400, [...S5, [MK, 1]], [['s5a-a', at('luna_s5a', 7)], ['s5a-b', 's.f[1].hp < 1000 && s.hitstop < 3'], ['s5a-c', at('luna_s5a_land', 6)]]); await expect.poll(() => hp(p)).toBe(900); await settled(p);
  await play(p, 270, 420, [...S5, [D | MK, 1]], [['s5b-a', at('luna_s5b', 5)], ['s5b-b', at('luna_s5b_slide', 7)], ['s5b-c', at('luna_s5b_slide', 20)]]); await expect.poll(() => hp(p)).toBe(915); await settled(p);
  await play(p, 290, 390, [...S5, [HP, 1]], [['s5c-a', at('luna_s5c_hold', 3)], ['s5c-b', at('luna_s5c_hold', 14)], ['s5c-c', at('luna_s5c_hold', 24)], ['s5c-d', at('luna_s5c_hold', 33)], ['s5c-e', at('luna_s5c_hold', 44)]]); await expect.poll(() => hp(p)).toBe(850); await settled(p);
});
test('月影集中：完成後標記亮起，用掉後熄滅；EX 不消耗', async ({ page: p }) => {
  await open(p); const mark = p.locator('.hud .bolt.lunar'); await expect(mark).toHaveCount(1); await play(p, 240, 540, [[D, 2], [0, 1], [D, 1], [D | LP, 1], [LP, 60]], [['ch', at('luna_ch', 30)], ['ch-done', 's.f[0].boost']]); await expect.poll(() => get(p, 's.f[0].boost')).toBe(true); await expect(mark).toHaveClass(/on/); await settled2(p);
  await play(p, 300, 380, [[D, 1], [D | R, 1], [R | LK | MK, 1]], [['s1-ex', 's.f[1].hp < 900']], { meter: 50, boost: true }); await settled2(p); expect(await get(p, '[s.f[0].boost, s.f[0].meter, s.f[1].hp]')).toEqual([true, 0, 840]);
  await play(p, 300, 380, [[D, 1], [D | R, 1], [R | MK, 1]], [['ch-s1', at('luna_s1_m+', 9)]], { boost: true }); await expect(mark).not.toHaveClass(/on/); await settled(p);
});
test('銀月極速踢：七段 250，場景恢復', async ({ page: p }) => {
  await open(p); await play(p, 280, 390, [[D, 1], [D | R, 1], [R, 1], [D, 1], [D | R, 1], [R | HK, 1]], [['sp1-a', at('luna_sp1', 8)], ['sp1-b', at('luna_sp1', 14)], ['sp1-c', at('luna_sp1', 29)], ['sp1-d', at('luna_sp1', 48)], ['sp1-e', 's.f[1].hp === 750 && s.hitstop < 4']], { meter: 100 }); await settled(p); expect(await hp(p)).toBe(750);
});
for (const [back, foe] of [[false, 'nagi'], [true, 'kenji']] as const) test(`緋月破曉：十二段 430，面向${back ? '左' : '右'}，對手 ${foe}`, async ({ page: p }) => {
  await open(p, 'training', foe); const z = back ? '-left' : '', T = [2, 10, 18, 27, 35, 44, 58, 74, 83, 92, 102, 114, 124, 133];
  await play(p, back ? 430 : 340, back ? 340 : 430, [[D, 1], [D | L, 1], [L, 1], [D, 1], [D | L, 1], [L | HK, 1]], [[`sp2-dash${z}`, at('luna_sp2', 7)], ...T.map((t, i): [string, string] => [`sp2-${i}${z}`, `s.f[0].move === "luna_sp2_rush" && s.f[0].moveT >= ${t}`])], { meter: 300 });
  await settled(p); expect(await hp(p)).toBe(570);
});
test('鏡像換色；換角後不留下專用貼圖', async ({ page: p }) => {
  await open(p, 'versus', 'luna'); await play(p, 300, 420, [[D, 1], [D | R, 1], [R | MP, 1]], [['mirror', 's.f[0].moveT > 12 && s.f[1].moveT > 8 && !!s.f[1].move']], { plan2: [[0, 4], [R, 1], [D, 1], [D | L, 0], [D | R | HK, 1]], full: 950 });
  await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Select')); await p.waitForFunction(() => __bw.game.scene.isActive('Select')); await enter(p, 'training', 'rex', 'diego'); expect(await p.evaluate(() => __bw.game.textures.exists('lunar'))).toBe(false); await expect(p.locator('.hud .bolt.lunar')).toHaveCount(0);
});
for (const foe of ['kenji', 'rin', 'rex', 'victor', 'nagi']) test(`電腦對戰：LUNA 與 ${foe} 完整打完一場`, async ({ page: p }) => {
  await open(p, 'cpu', foe); const r = await p.evaluate(async () => {
    const b = __bw.game.scene.getScene('Battle'), C = b.cpu.constructor, me = new C(0, 'hard', 7), used = new Set<string>(), q = b.react.bind(b); b.react = (e: any) => { if (e.type === 'moveStart' && e.who === 0) used.add(e.move); q(e); }; __bw.input.sample = (i: number) => (i ? 0 : me.next(b.state));
    for (let i = 0; i < 40_000 && b.state.phase !== 'matchEnd'; i++) { b.tick(); if (i % 400 === 0) await new Promise((z) => setTimeout(z, 0)); } return { phase: b.state.phase, used: [...used] };
  });
  expect(r.phase).toBe('matchEnd'); expect(r.used.filter((m) => m.startsWith('luna_')).length).toBeGreaterThan(3);
});
test('招式表兩頁都不超出畫面，也不互相重疊', async ({ page: p }) => {
  await open(p); for (const page of [0, 1]) {
    await get(p, `(b.paused || b.pause(), b.showMoves(0, ${page}), 1)`); await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/luna-moves-${page + 1}.png` });
    const r = await p.evaluate(() => { const f = document.getElementById('frame')!.getBoundingClientRect(), b = [...document.querySelectorAll('#ui .t')].filter((e) => e.textContent && e.checkVisibility({ visibilityProperty: true })).map((e) => ({ t: e.textContent!.slice(0, 12), r: e.getBoundingClientRect() })).filter((x) => x.r.width > 0), over: string[] = []; b.forEach((x, i) => { for (const y of b.slice(i + 1)) if (x.r.left < y.r.right - 1 && y.r.left < x.r.right - 1 && x.r.top < y.r.bottom - 2 && y.r.top < x.r.bottom - 2) over.push(`${x.t}|${y.t}`); }); return { right: Math.max(...b.map((x) => (x.r.right - f.left) / f.width)), over }; });
    expect(r.right).toBeLessThan(0.98); expect(r.over).toEqual([]);
  }
});
for (const [w, h] of [[844, 390], [667, 375]] as const) test(`手機簡易模式 ${w}×${h}：招式鍵不重疊；超必殺短按與長按各出一招`, async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), p = await c.newPage(); await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await p.evaluate(() => __bw.settings.update({ touchMode: 'simple' })); await enter(p, 'training');
  const easy = p.locator('.pad-easy'), fire = async (key: string, type: string): Promise<void> => { const q = p.locator(`.pad-easy [data-key="${key}"]`), r = (await q.boundingBox())!; await q.dispatchEvent(type, { pointerId: 40, pointerType: 'touch', clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true }); };
  await expect(easy).toContainText('空襲'); await expect(easy.locator('i:visible')).toHaveCount(9); await p.screenshot({ path: `docs/screenshots/luna-easy-${w}.png` });
  const bad = await p.evaluate(() => { const r = [...document.querySelectorAll('.pad-easy i, .pad-throw, .pad-dir, .pad-pause')].filter((e) => (e as HTMLElement).checkVisibility()).map((e) => ({ n: e.textContent, r: e.getBoundingClientRect() })), bad: string[] = []; r.forEach((a, i) => { if (a.r.left < 0 || a.r.right > innerWidth + 1 || a.r.bottom > innerHeight + 1) bad.push(`${a.n} 超出`); r.slice(i + 1).forEach((b) => { if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) bad.push(`${a.n}/${b.n}`); }); }); return bad; }); expect(bad).toEqual([]);
  await get(p, '(s.cfg.infiniteMeter = true, b.__m = [], b.__r = b.react.bind(b), b.react = (e) => { if (e.type === "moveStart" && e.who === 0) b.__m.push(e.move); b.__r(e); }, 1)');
  for (const [key, ms, move] of [['S1', 90, 'luna_s1_m'], ['S2', 90, 'luna_s2_m'], ['S3', 90, 'luna_s3_m'], ['S5', 90, 'luna_s5_m'], ['SP', 90, 'luna_sp1'], ['SP', 700, 'luna_sp2']] as const) { await get(p, '(b.__m.length = 0, s.f[0].meter = 300, s.f[0].x = 200, s.f[1].x = 600, 1)'); await fire(key, 'pointerdown'); await p.waitForTimeout(ms); await fire(key, 'pointerup'); await expect.poll(() => get(p, 'b.__m[0]')).toBe(move); await expect.poll(() => get(p, 's.f[0].state'), { timeout: 15_000 }).toBe('idle'); }
  await c.close();
});
