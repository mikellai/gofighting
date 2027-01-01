import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const B = '__bw.game.scene.getScene("Battle")';
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = ${B}, s = b.state; return ${fn}; })()`) as Promise<T>;
/** 條件成立的那一步立刻停住，截圖後再繼續。逐邏輯步檢查，畫面掉幀補算時也不會錯過短暫的條件 */
const freeze = async (p: Page, cond: string, name: string): Promise<void> => {
  await get(p, `((() => { const ok = () => { const s = b.state; return !!(${cond}); }; b.__held = false; const hold = () => { b.paused = b.__held = true; delete b.tick; }; if (ok()) return hold(); b.tick = () => { Object.getPrototypeOf(b).tick.call(b); if (ok()) hold(); }; })(), 1)`);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').__held, null, { timeout: 10_000 });
  await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/rex-${name}.png` }); await get(p, '(b.paused = false, 1)');
};
/** 條件成立的那一步停住，換好按鍵再繼續：時機以模擬步數為準，不受畫面掉幀影響 */
const at = async (p: Page, cond: string, keys: () => Promise<void>): Promise<void> => {
  await get(p, `((() => { b.__held = false; b.tick = () => { Object.getPrototypeOf(b).tick.call(b); const s = b.state; if (${cond}) { b.paused = b.__held = true; delete b.tick; } }; })(), 1)`);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').__held, null, { timeout: 10_000 }); await keys(); await p.waitForTimeout(50); await get(p, '(b.paused = false, 1)');
};
const enter = async (p: Page, mode: string, p2: string, dummy = 'stand', p1 = 'rex'): Promise<void> => {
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
const idle = (p: Page): Promise<unknown> => p.waitForFunction(() => { const b = __bw.game.scene.getScene('Battle'); return b.state.f.every((f: any) => f.state === 'idle' && f.y === 0) && !b.state.shots.length; }, null, { timeout: 15_000 });
/** 特效結束後，亮度、鏡頭與物件都要回到原狀 */
const settled = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.fxCount, b.dim.visible, b.world.x, b.world.y, b.world.scaleX, s.shots.length, s.freeze, s.f[0].state, s.f[1].state, s.f[0].y]'), { timeout: 20_000 }).toEqual([0, false, 0, 0, 1, 0, 0, 'idle', 'idle', 0]);
const QCF = [2, 3, 6], DP = [6, 2, 3], QCB = [2, 1, 4], SUP = [2, 3, 6, 2, 3, 6];
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); });
test.afterEach(() => expect(errors).toEqual([]));

/** 重置後擺位。先把血量改掉，才分得出重置是否已經生效 */
const zero = (p: Page, a: number, b: number): Promise<void> => get(p, '(s.f[1].hp = 1, 1)').then(() => p.keyboard.press('KeyR')).then(() => expect.poll(() => get(p, 's.f[1].hp')).toBe(1000)).then(() => place(p, a, b)).then(() => undefined);

const waitMove = (p: Page, m: string): Promise<unknown> => p.waitForFunction((x) => __bw.game.scene.getScene('Battle').state.f[0].move === x, m, { timeout: 4000 });
const left = (p: Page): Promise<unknown> => p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].facing === -1);

test('六顆攻擊鍵：站、蹲', async ({ page: p }) => {
  await open(p, 'training', 'victor'); await place(p, 200, 560);
  for (const pre of ['5', '2']) { if (pre === '2') { await p.keyboard.down('KeyS'); await p.waitForTimeout(120); } for (const [key, b] of [['KeyJ', 'LP'], ['KeyK', 'MP'], ['KeyL', 'HP'], ['KeyU', 'LK'], ['KeyI', 'MK'], ['KeyO', 'HK']]) { await p.keyboard.down(key); await freeze(p, `s.f[0].move === "${pre}${b}" && s.f[0].moveT >= ${b[0] === 'H' ? 9 : 6}`, `n-${pre}${b}`); await p.keyboard.up(key); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].state !== 'attack'); } }
  await p.keyboard.up('KeyS');
});

test('烈焰氣功彈：強度、EX 扣能量、面向左、重置清空', async ({ page: p }) => {
  await open(p, 'training', 'victor'); await place(p, 230, 540); await meter(p, 60);
  await input(p, QCF, ['KeyJ'], 'rex_s1_l'); await freeze(p, 's.shots[0] && s.shots[0].age > 12', 's1-fly'); await freeze(p, 's.f[1].hp < 1000', 's1-hit'); expect(await get(p, 's.f[1].hp')).toBe(945);
  await zero(p, 540, 230); await meter(p, 60); await left(p); await input(p, QCF, ['KeyJ', 'KeyK'], 'rex_s1_ex', { left: true }); expect(await get<number>(p, 's.f[0].meter')).toBeLessThan(50);
  await freeze(p, 's.shots[0] && s.shots[0].dir === -1 && s.shots[0].age > 4', 's1-ex-left'); await expect.poll(() => get(p, 's.f[1].hp')).toBe(885); await settled(p);
  await zero(p, 200, 570); await input(p, QCF, ['KeyJ'], 'rex_s1_l'); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.shots.length === 1); await p.keyboard.press('KeyR'); await expect.poll(() => get(p, '[s.shots.length, s.f[0].x]')).toEqual([0, 314]);
});

test('炎龍昇擊拳、爆炎旋風踢、飛龍烈焰踢', async ({ page: p }) => {
  await open(p, 'training', 'victor'); await place(p, 350, 400); await input(p, DP, ['KeyL'], 'rex_s2_h'); await freeze(p, 's.f[0].move === "rex_s2_h" && s.f[0].moveT > 15', 's2'); await idle(p); expect(await get(p, 's.f[1].hp')).toBe(855);
  await zero(p, 320, 410); await input(p, QCB, ['KeyI'], 'rex_s3_m'); await freeze(p, 's.f[0].move === "rex_s3_m" && s.f[1].hp < 1000', 's3'); await idle(p); expect(await get(p, 's.f[1].hp')).toBe(900);
  await zero(p, 300, 420); await meter(p, 50); await input(p, DP, ['KeyI', 'KeyO'], 'rex_s4_ex'); await freeze(p, 's.f[0].y < -40', 's4-air'); await freeze(p, 's.f[1].bounced', 's4-bounce'); await idle(p); expect(await get(p, 's.f[1].hp')).toBe(845); await settled(p);
});

test('迅雷連環踢：不按不接；三種派生都由實際按鍵觸發', async ({ page: p }) => {
  await open(p, 'training', 'victor'); await place(p, 350, 410); await input(p, QCF, ['KeyI'], 'rex_s5_m'); await freeze(p, 's.f[0].follow > 0', 's5'); await idle(p); expect(await get(p, 's.f[1].hp')).toBe(945);
  for (const [key, id, hp] of [['KeyU', 'lk', 905], ['KeyI', 'mk', 896], ['KeyO', 'hk', 878]] as const) {
    await zero(p, 350, 410); await input(p, QCF, ['KeyI'], 'rex_s5_m'); await at(p, 's.f[0].follow > 0 && s.hitstop === 0', () => p.keyboard.down(key)); await waitMove(p, `rex_s5_${id}`);
    await freeze(p, `s.f[1].comboHits === 2`, `s5-${id}`); await p.keyboard.up(key); await idle(p); expect(await get(p, 's.f[1].hp')).toBe(hp);
  }
  await settled(p);
});

test('烈焰疾走：只前進、煞停與各種派生', async ({ page: p }) => {
  await open(p, 'training', 'victor'); await place(p, 200, 590); await input(p, [2, 5, 2], ['KeyJ'], 'rex_ch'); await freeze(p, 's.f[0].move === "rex_ch" && s.f[0].moveT > 12', 'ch'); await idle(p); expect(await get<number>(p, 's.f[0].x')).toBeCloseTo(368, 0);
  for (const [key, id, hp] of [['KeyU', 'rex_ch_stop', 1000], ['KeyK', 'rex_ch_p', 920], ['KeyI', 'rex_ch_mk', 915], ['KeyO', 'rex_ch_hk', 900]] as const) {
    await zero(p, 300, 430); await input(p, [2, 5, 2], ['KeyJ'], 'rex_ch'); await at(p, 's.f[0].move === "rex_ch" && s.f[0].moveT >= 9', () => p.keyboard.down(key)); await waitMove(p, id); if (hp < 1000) await freeze(p, 's.f[1].hp < 1000', id.slice(4).replace('_', '-')); await p.keyboard.up(key); await idle(p); expect(await get(p, 's.f[1].hp'), id).toBe(hp);
  }
  // 疾走中接昇擊：1.1 倍
  // 疾走只有 24 步，往返延遲會錯過：整串指令依模擬步數餵入
  await zero(p, 300, 420); await get(p, `((() => { const D = 2, R = 8, LP = 16, HP = 32, plan = [D, 0, D, D | LP, 0, 0, R, D, D | R, D | R | HP, 0], real = __bw.input.sample.bind(__bw.input); let n = 0; __bw.input.sample = (i) => { if (i) return real(i); const v = plan[n++ >> 1]; if (n >= plan.length * 2) __bw.input.sample = real; return v; }; })(), 1)`);
  await waitMove(p, 'rex_s2_h_r'); await freeze(p, 's.f[0].move === "rex_s2_h_r" && s.f[0].moveT > 15', 'ch-s2'); await idle(p); expect(await get(p, 's.f[1].hp')).toBe(840); await settled(p);
});

test('雙龍爆炎拳：扣一格能量、七段傷害、場景恢復', async ({ page: p }) => {
  await open(p, 'training', 'victor'); await place(p, 340, 410); await meter(p, 100); await input(p, SUP, ['KeyL'], 'rex_sp1'); await expect(p.locator('.supername.on')).toContainText('雙龍爆炎拳');
  for (const [t, n] of [[10, 'a'], [33, 'b'], [45, 'c'], [66, 'd']] as const) await freeze(p, `s.f[0].move === "rex_sp1" && s.f[0].moveT > ${t}`, `sp1-${n}`); await settled(p); expect(await get(p, 's.f[1].hp')).toBe(745);
});

for (const back of [false, true]) test(`紅蓮炎龍亂舞：滿能量、430 傷害、${back ? '面向左' : '面向右'}`, async ({ page: p }) => {
  await open(p, 'training', 'kenji'); await place(p, back ? 430 : 350, back ? 350 : 430); if (back) await left(p);
  await meter(p, 300); await input(p, SUP, ['KeyO'], 'rex_sp2', { left: back }); await expect(p.locator('.supername.on')).toContainText('紅蓮炎龍亂舞'); const z = back ? '-left' : '';
  for (const [t, n] of [[14, 'a'], [26, 'b'], [40, 'c'], [64, 'd'], [72, 'e'], [100, 'f']] as const) await freeze(p, `s.f[0].move === "rex_sp2_rush" && s.f[0].moveT > ${t}`, `sp2-${n}${z}`);
  await freeze(p, 's.f[1].hp === 570', `sp2-g${z}`); await settled(p); expect(await get(p, 's.f[1].hp')).toBe(570);
});

test('REX 對 KENJI：雙人同時輸入，氣彈相撞抵銷', async ({ page: p }) => {
  await open(p, 'versus', 'kenji'); await place(p, 190, 580); await get(p, '(b.__clash = 0, b.__r = b.chi.react.bind(b.chi), b.chi.react = (e, q) => { if (e.type === "clash") b.__clash++; b.__r(e, q); }, 1)');
  await Promise.all([input(p, QCF, ['KeyJ'], 'rex_s1_l'), input(p, QCF, ['Numpad4'], 'kenji_s1_l', { who: 1, left: true })]); await freeze(p, 's.shots.length === 2 && s.shots.every((q) => q.age > 14)', 'vs-kenji');
  await expect.poll(() => get(p, '[b.__clash, s.shots.length]'), { timeout: 8000 }).toEqual([1, 0]); expect(await get(p, 's.f.map(f => f.hp)')).toEqual([1000, 1000]);
});

test('REX 鏡像換色；換角後不留下專用貼圖', async ({ page: p }) => {
  await open(p, 'versus', 'rex'); await place(p, 350, 400); await input(p, DP, ['Numpad6'], 'rex_s2_h', { who: 1, left: true }); await freeze(p, 's.f[1].move === "rex_s2_h" && s.f[1].moveT > 13', 'mirror'); await idle(p); expect(await get(p, 's.f[0].hp')).toBe(855);
  await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Select')); await p.waitForFunction(() => __bw.game.scene.isActive('Select')); await enter(p, 'training', 'victor', 'stand', 'diego'); expect(await p.evaluate(() => __bw.game.textures.exists('flame'))).toBe(false);
});

for (const foe of ['kenji', 'rin', 'nera']) test(`電腦對戰：REX 與 ${foe} 完整打完一場`, async ({ page: p }) => {
  test.setTimeout(90_000); await open(p, 'cpu', foe);
  const seen = await p.evaluate(async () => { const b = __bw.game.scene.getScene('Battle'), C = b.cpu.constructor, me = new C(0, 'hard', 7), q = b.react.bind(b), used = new Set<string>(); b.react = (e: any) => { if (e.type === 'moveStart') used.add(e.move); q(e); }; const real = __bw.input.sample.bind(__bw.input); __bw.input.sample = (i: number) => (i ? real(i) : me.next(b.state)); const t = b.tick.bind(b); b.tick = () => { for (let i = 0; i < 3 && b.state.phase !== 'matchEnd'; i++) t(); }; await new Promise<void>((ok) => { const id = setInterval(() => { if (b.state.phase === 'matchEnd') { clearInterval(id); ok(); } }, 50); }); return [...used]; });
  expect(seen.filter((m) => m.startsWith('rex_s')).length).toBeGreaterThan(3);
});

test('招式表兩頁都不超出畫面，也不與選單重疊', async ({ page: p }) => {
  await open(p, 'training', 'victor'); for (const page of [0, 1]) {
    await get(p, `(b.paused || b.pause(), b.showMoves(0, ${page}), 1)`); await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/rex-moves-${page + 1}.png` });
    const r = await p.evaluate(() => { const f = document.getElementById('frame')!.getBoundingClientRect(), b = [...document.querySelectorAll('#ui .t')].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => ({ t: e.textContent!, r: e.getBoundingClientRect() })), menu = Math.min(...b.filter((q) => /^(查看 VICTOR|返回)$/.test(q.t)).map((q) => q.r.top)); return { right: Math.max(...b.map((q) => (q.r.right - f.left) / f.width)), over: b.filter((q) => q.r.top < menu - 2 && q.r.bottom > menu + 2).map((q) => q.t) }; });
    expect(r.right).toBeLessThan(0.98); expect(r.over).toEqual([]);
  }
});

for (const [w, h] of [[844, 390], [667, 375]] as const) test(`手機簡易模式 ${w}×${h}：五顆招式鍵不重疊，換回 KENJI 恢復四顆`, async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), p = await c.newPage(); await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await p.evaluate(() => __bw.settings.update({ touchMode: 'simple' })); await enter(p, 'training', 'victor');
  const easy = p.locator('.pad-easy'), fire = async (key: string, type: string, id: number): Promise<void> => { const q = p.locator(`.pad-easy [data-key="${key}"]`), r = (await q.boundingBox())!; await q.dispatchEvent(type, { pointerId: id, pointerType: 'touch', clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true }); };
  await expect(easy).toContainText('迅雷踢'); await expect(easy.locator('i:visible')).toHaveCount(9); await p.screenshot({ path: `docs/screenshots/rex-easy-${w}.png` });
  const hit = await p.evaluate(() => { const r = [...document.querySelectorAll('.pad-easy i, .pad-throw, .pad-dir, .pad-pause')].filter((e) => (e as HTMLElement).checkVisibility()).map((e) => ({ n: e.textContent, r: e.getBoundingClientRect() })), bad: string[] = []; r.forEach((a, i) => { if (a.r.left < 0 || a.r.right > innerWidth + 1 || a.r.bottom > innerHeight + 1) bad.push(`${a.n} 超出`); r.slice(i + 1).forEach((b) => { if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) bad.push(`${a.n}/${b.n}`); }); }); return bad; }); expect(hit).toEqual([]);
  for (const [key, move] of [['S1', 'rex_s1_m'], ['S2', 'rex_s2_m'], ['S3', 'rex_s3_m'], ['S4', 'rex_s4_m'], ['S5', 'rex_s5_m'], ['CH', 'rex_ch']] as const) { await fire(key, 'pointerdown', 40); await p.waitForTimeout(90); await fire(key, 'pointerup', 40); await waitMove(p, move); await idle(p); }
  await enter(p, 'training', 'rex', 'stand', 'kenji'); await expect(easy).toContainText('蒼雷彈'); await expect(easy.locator('i:visible')).toHaveCount(8); await c.close();
});
