import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const B = '__bw.game.scene.getScene("Battle")';
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = ${B}, s = b.state; return ${fn}; })()`) as Promise<T>;
const U = 1, D = 2, L = 4, R = 8, LP = 16, HP = 32, LK = 64, HK = 128, MP = 256, MK = 512;
type Plan = [mask: number, steps: number][];
const enter = async (p: Page, mode: string, p2 = 'nagi', p1 = 'diego'): Promise<void> => {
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
  for (const [i, [name]] of shots.entries()) { await p.waitForFunction((k) => __bw.game.scene.getScene('Battle').__at === k, i, { timeout: 15_000 }); await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/diego-${name}.png` }); await get(p, '(b.paused = false, 1)'); }
};
const settled = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.fxCount, b.dim.visible, b.world.x, b.world.y, b.world.scaleX, s.shots.length, s.freeze, s.f[0].state, s.f[1].state, s.f[0].y]'), { timeout: 20_000 }).toEqual([0, false, 0, 0, 1, 0, 0, 'idle', 'idle', 0]);
/** 集中仍儲存時腳邊光圈會持續，所以不檢查特效數量 */
const settled2 = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.dim.visible, s.freeze, s.f[0].state, s.f[1].state, s.f[0].y]'), { timeout: 20_000 }).toEqual([false, 0, 'idle', 'idle', 0]);
const hp = (p: Page): Promise<number> => get(p, 's.f[1].hp');
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); });
test.afterEach(() => expect(errors).toEqual([]));
const at = (m: string, t: number): string => `s.f[0].move === "${m}" && s.f[0].moveT >= ${t} && s.hitstop === 0`;

const BL = D | L, HPK = HP | HK;
test('六鍵普通技、方向技', async ({ page: p }) => {
  await open(p);
  for (const [n, m, id, t] of [['5mp', MP, '5MP', 8], ['5lk', LK, '5LK', 6], ['5mk', MK, '5MK', 10], ['5hk', HK, '5HK', 13], ['5hp', HP, '5HP', 10], ['cmd1', R | MP, 'diego_step', 12], ['cmd2', R | HP, 'diego_drop', 21], ['cmd3', L | MP, 'diego_counter', 15]] as const) await play(p, 250, 520, [[m, 1]], [[n, at(id, t)]]);
  for (const [n, m, id, t] of [['2mp', MP, '2MP', 8], ['2lk', LK, '2LK', 6], ['2mk', MK, '2MK', 9], ['2hk', HK, '2HK', 12], ['2hp', HP, '2HP', 10]] as const) await play(p, 250, 520, [[D, 8], [D | m, 1]], [[n, at(id, t)]]);
  for (const [n, m, id, t] of [['jmp', MP, 'jMP', 7], ['jlk', LK, 'jLK', 6], ['jmk', MK, 'jMK', 9], ['jhk', HK, 'jHK', 10]] as const) await play(p, 250, 520, [[U, 3], [0, 16], [m, 1]], [[n, at(id, t)]]);
});
for (const back of [false, true]) test(`特殊技：面向${back ? '左' : '右'}`, async ({ page: p }) => {
  await open(p); const z = back ? '-left' : '', x = (gap: number): [number, number] => (back ? [450, 450 - gap] : [300, 300 + gap]), hit = 's.f[1].hp < 1000 && s.hitstop < 3';
  await play(p, ...x(70), [[BL, 47], [R | MP, 1]], [[`s1-a${z}`, at('diego_s1_m', 9)], [`s1-b${z}`, hit], [`s1-c${z}`, at('diego_s1_m', 32)]]); await expect.poll(() => hp(p)).toBe(885); await settled(p);
  await play(p, ...x(70), [[BL, 47], [R | HK, 1]], [[`s2-a${z}`, at('diego_s2_h', 10)], [`s2-b${z}`, hit]]); await expect.poll(() => hp(p)).toBe(865); await settled(p);
  await play(p, ...x(44), [[BL, 47], [U | HP, 1]], [[`s3-a${z}`, at('diego_s3_h', 4)], [`s3-b${z}`, hit], [`s3-c${z}`, at('diego_s3_h', 26)], [`s3-d${z}`, at('diego_s3_h', 38)]]); await expect.poll(() => hp(p)).toBe(850); await settled(p);
  await play(p, ...x(100), [[D, 1], [BL, 1], [L | HP, 1]], [[`s4-a${z}`, at('diego_s4_h', 8)], [`s4-b${z}`, hit]]); await expect.poll(() => hp(p)).toBe(870); await settled(p);
});
test('極限迴旋拳：量表顯示時間與等級，放開後依等級出拳', async ({ page: p }) => {
  await open(p); const bar = p.locator('.hud .windup'); await expect(bar).toHaveCount(1);
  for (const [n, lv, dmg] of [[32, 1, 90], [62, 2, 125], [92, 3, 165], [124, 4, 210]] as const) {
    await play(p, 300, 375, [[HPK, n]], [[`s5-${lv}-hold`, `s.f[0].wind.n >= ${n - 1}`], [`s5-${lv}-hit`, 's.f[1].hp < 1000 && s.hitstop < 6']]); await expect.poll(() => hp(p)).toBe(1000 - dmg); await settled(p); await expect(bar).not.toHaveClass(/on/);
  }
  await play(p, 240, 540, [[HPK, 95]], [['s5-bar', 's.f[0].wind.n >= 92']]); await expect(bar).toContainText('Lv.'); await settled(p);
});
test('拳王鬥氣：完成後標記亮起，用掉後熄滅', async ({ page: p }) => {
  await open(p); const mark = p.locator('.hud .bolt.spirit'); await expect(mark).toHaveCount(1); await play(p, 240, 540, [[D, 2], [0, 1], [D, 1], [D | LP, 1], [LP, 75]], [['ch', at('diego_ch', 40)], ['ch-done', 's.f[0].boost']]); await expect.poll(() => get(p, 's.f[0].boost')).toBe(true); await expect(mark).toHaveClass(/on/); await settled2(p);
  await play(p, 300, 370, [[HPK, 62]], [['ch-s5', at('diego_s5_2+', 9)]], { boost: true }); await expect(mark).not.toHaveClass(/on/); await settled(p); expect(await hp(p)).toBe(856);
});
test('百裂重砲拳：八段 280，場景恢復', async ({ page: p }) => {
  await open(p); await play(p, 280, 380, [[BL, 62], [R, 1], [L, 1], [R | HP, 1]], [['sp1-a', at('diego_sp1', 10)], ...[14, 24, 34, 44, 54, 61, 68, 75].map((t, i): [string, string] => [`sp1-${i + 1}`, at('diego_sp1', t)])], { meter: 100 }); await settled(p); expect(await hp(p)).toBe(720);
});
for (const [back, foe] of [[false, 'nagi'], [true, 'kenji']] as const) test(`拳王終極審判：十五段 460，面向${back ? '左' : '右'}，對手 ${foe}`, async ({ page: p }) => {
  await open(p, 'training', foe); const z = back ? '-left' : '', T = [2, 11, 20, 30, 39, 49, 58, 68, 79, 91, 101, 111, 123, 130, 138, 150, 165];
  await play(p, back ? 430 : 340, back ? 340 : 430, [[BL, 62], [D | R, 1], [BL, 1], [U | R | HP, 1]], [[`sp2-dash${z}`, at('diego_sp2', 7)], ...T.map((t, i): [string, string] => [`sp2-${i}${z}`, `s.f[0].move === "diego_sp2_rush" && s.f[0].moveT >= ${t}`])], { meter: 300 });
  await settled(p); expect(await hp(p)).toBe(540);
});
test('鏡像換色；換角後不留下專用貼圖', async ({ page: p }) => {
  await open(p, 'versus', 'diego'); await play(p, 300, 420, [[D, 1], [D | R, 1], [R | MP, 1]], [['mirror', 's.f[0].moveT > 12 && s.f[1].moveT > 8 && !!s.f[1].move']], { plan2: [[0, 4], [R, 1], [D, 1], [D | L, 0], [D | R | HK, 1]], full: 1050 });
  await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Select')); await p.waitForFunction(() => __bw.game.scene.isActive('Select')); await enter(p, 'training', 'rex', 'nagi'); expect(await p.evaluate(() => __bw.game.textures.exists('impact'))).toBe(false); await expect(p.locator('.hud .bolt.spirit')).toHaveCount(0);
});
for (const foe of ['kenji', 'rin', 'rex', 'victor', 'nagi']) test(`電腦對戰：DIEGO 與 ${foe} 完整打完一場`, async ({ page: p }) => {
  await open(p, 'cpu', foe); const r = await p.evaluate(async () => {
    const b = __bw.game.scene.getScene('Battle'), C = b.cpu.constructor, me = new C(0, 'hard', 7), used = new Set<string>(), q = b.react.bind(b); b.react = (e: any) => { if (e.type === 'moveStart' && e.who === 0) used.add(e.move); q(e); }; __bw.input.sample = (i: number) => (i ? 0 : me.next(b.state));
    for (let i = 0; i < 40_000 && b.state.phase !== 'matchEnd'; i++) { b.tick(); if (i % 400 === 0) await new Promise((z) => setTimeout(z, 0)); } return { phase: b.state.phase, used: [...used] };
  });
  expect(r.phase).toBe('matchEnd'); expect(r.used.filter((m) => m.startsWith('diego_')).length).toBeGreaterThan(3);
});
test('招式表兩頁都不超出畫面，也不互相重疊', async ({ page: p }) => {
  await open(p); for (const page of [0, 1]) {
    await get(p, `(b.paused || b.pause(), b.showMoves(0, ${page}), 1)`); await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/diego-moves-${page + 1}.png` });
    const r = await p.evaluate(() => { const f = document.getElementById('frame')!.getBoundingClientRect(), b = [...document.querySelectorAll('#ui .t')].filter((e) => e.textContent && e.checkVisibility({ visibilityProperty: true })).map((e) => ({ t: e.textContent!.slice(0, 12), r: e.getBoundingClientRect() })).filter((x) => x.r.width > 0), over: string[] = []; b.forEach((x, i) => { for (const y of b.slice(i + 1)) if (x.r.left < y.r.right - 1 && y.r.left < x.r.right - 1 && x.r.top < y.r.bottom - 2 && y.r.top < x.r.bottom - 2) over.push(`${x.t}|${y.t}`); }); return { right: Math.max(...b.map((x) => (x.r.right - f.left) / f.width)), over }; });
    expect(r.right).toBeLessThan(0.98); expect(r.over).toEqual([]);
  }
});
for (const [w, h] of [[844, 390], [667, 375]] as const) test(`手機簡易模式 ${w}×${h}：招式鍵不重疊；超必殺短按與長按各出一招`, async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), p = await c.newPage(); await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await p.evaluate(() => __bw.settings.update({ touchMode: 'simple' })); await enter(p, 'training');
  const easy = p.locator('.pad-easy'), fire = async (key: string, type: string): Promise<void> => { const q = p.locator(`.pad-easy [data-key="${key}"]`), r = (await q.boundingBox())!; await q.dispatchEvent(type, { pointerId: 40, pointerType: 'touch', clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true }); };
  await expect(easy).toContainText('迴旋拳'); await expect(easy.locator('i:visible')).toHaveCount(9); await p.screenshot({ path: `docs/screenshots/diego-easy-${w}.png` });
  const bad = await p.evaluate(() => { const r = [...document.querySelectorAll('.pad-easy i, .pad-throw, .pad-dir, .pad-pause')].filter((e) => (e as HTMLElement).checkVisibility()).map((e) => ({ n: e.textContent, r: e.getBoundingClientRect() })), bad: string[] = []; r.forEach((a, i) => { if (a.r.left < 0 || a.r.right > innerWidth + 1 || a.r.bottom > innerHeight + 1) bad.push(`${a.n} 超出`); r.slice(i + 1).forEach((b) => { if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) bad.push(`${a.n}/${b.n}`); }); }); return bad; }); expect(bad).toEqual([]);
  await get(p, '(s.cfg.infiniteMeter = true, b.__m = [], b.__r = b.react.bind(b), b.react = (e) => { if (e.type === "moveStart" && e.who === 0) b.__m.push(e.move); b.__r(e); }, 1)');
  // 蓄力技：先拉住左下再按招式鍵；迴旋拳按住後放開
  await get(p, '(b.__hold = false, b.__s = __bw.input.sample.bind(__bw.input), __bw.input.sample = (i) => b.__s(i) | (i === 0 && b.__hold ? 6 : 0), 1)');
  for (const [key, ms, move, charge] of [['S1', 90, 'diego_s1_m', 1], ['S2', 90, 'diego_s2_m', 1], ['S3', 90, 'diego_s3_m', 1], ['S4', 90, 'diego_s4_m', 0], ['S5', 1300, 'diego_s5_', 0], ['SP', 90, 'diego_sp1', 1], ['SP', 700, 'diego_sp2', 1]] as const) {
    await get(p, `(b.__m.length = 0, s.f[0].meter = 300, s.f[0].x = 200, s.f[1].x = 600, b.__hold = ${!!charge}, 1)`); if (charge) await p.waitForFunction(() => { const n = __bw.game.scene.getScene('Battle').state.f[0].sonic.n; return Math.min(n.back, n.down) >= 62; });
    await fire(key, 'pointerdown'); await p.waitForTimeout(ms); await fire(key, 'pointerup'); await expect.poll(() => get<string>(p, 'b.__m[0] ?? ""')).toContain(move); await get(p, '(b.__hold = false, 1)'); await expect.poll(() => get(p, 's.f[0].state'), { timeout: 15_000 }).toBe('idle');
  }
  await c.close();
});
