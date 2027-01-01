import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const B = '__bw.game.scene.getScene("Battle")';
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = ${B}, s = b.state; return ${fn}; })()`) as Promise<T>;
/** 條件成立的那一步立刻停住，截圖後再繼續。逐邏輯步檢查，畫面掉幀補算時也不會錯過短暫的條件 */
const freeze = async (p: Page, cond: string, name: string): Promise<void> => {
  await get(p, `((() => { const ok = () => { const s = b.state; return !!(${cond}); }; b.__held = false; const hold = () => { b.paused = b.__held = true; delete b.tick; }; if (ok()) return hold(); b.tick = () => { Object.getPrototypeOf(b).tick.call(b); if (ok()) hold(); }; })(), 1)`);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').__held, null, { timeout: 10_000 });
  await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/rin-${name}.png` }); await get(p, '(b.paused = false, 1)');
};
/** 條件成立的那一步停住，換好按鍵再繼續：時機以模擬步數為準，不受畫面掉幀影響 */
const at = async (p: Page, cond: string, keys: () => Promise<void>): Promise<void> => {
  await get(p, `((() => { b.__held = false; b.tick = () => { Object.getPrototypeOf(b).tick.call(b); const s = b.state; if (${cond}) { b.paused = b.__held = true; delete b.tick; } }; })(), 1)`);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').__held, null, { timeout: 10_000 }); await keys(); await p.waitForTimeout(50); await get(p, '(b.paused = false, 1)');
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
const idle = (p: Page): Promise<unknown> => p.waitForFunction(() => { const b = __bw.game.scene.getScene('Battle'); return b.state.f.every((f: any) => f.state === 'idle' && f.y === 0) && !b.state.shots.length; }, null, { timeout: 15_000 });
/** 特效結束後，亮度、鏡頭與物件都要回到原狀 */
const settled = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.fxCount, b.dim.visible, b.world.x, b.world.y, b.world.scaleX, s.shots.length, s.freeze, s.f[0].state, s.f[1].state, s.f[0].y]'), { timeout: 20_000 }).toEqual([0, false, 0, 0, 1, 0, 0, 'idle', 'idle', 0]);
const QCF = [2, 3, 6], DP = [6, 2, 3], QCB = [2, 1, 4], SUP = [2, 3, 6, 2, 3, 6];
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); });
test.afterEach(() => expect(errors).toEqual([]));

/** 重置後擺位。先把血量改掉，才分得出重置是否已經生效 */
const zero = (p: Page, a: number, b: number): Promise<void> => get(p, '(s.f[1].hp = 1, 1)').then(() => p.keyboard.press('KeyR')).then(() => expect.poll(() => get(p, 's.f[1].hp')).toBe(1000)).then(() => place(p, a, b)).then(() => undefined);

test('六顆攻擊鍵與新月劈踢', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await place(p, 200, 560);
  for (const [key, m] of [['KeyJ', '5LP'], ['KeyK', '5MP'], ['KeyL', '5HP'], ['KeyU', '5LK'], ['KeyI', '5MK'], ['KeyO', '5HK']]) { await p.keyboard.down(key); await freeze(p, `s.f[0].move === "${m}" && s.f[0].moveT >= 4`, `n-${m}`); await p.keyboard.up(key); await idle(p); }
  await place(p, 340, 400); await p.keyboard.down('KeyD'); await p.waitForTimeout(60); await p.keyboard.down('KeyO'); await freeze(p, 's.f[0].move === "rin_axe" && s.f[0].moveT > 18', 'axe'); await p.keyboard.up('KeyO'); await p.keyboard.up('KeyD'); await expect.poll(() => get(p, 's.f[1].hp')).toBe(905);
});

test('紫月氣功彈：強度、EX 扣能量、面向左、重置清空', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await place(p, 230, 540); await meter(p, 60);
  await input(p, QCF, ['KeyJ'], 'rin_s1_l'); await freeze(p, 's.shots[0] && s.shots[0].age > 12', 's1-fly'); await freeze(p, 's.f[1].hp < 1000', 's1-hit'); expect(await get(p, 's.f[1].hp')).toBe(945);
  await zero(p, 540, 230); await meter(p, 60); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].facing === -1); await input(p, QCF, ['KeyJ', 'KeyK'], 'rin_s1_ex', { left: true }); expect(await get<number>(p, 's.f[0].meter')).toBeLessThan(50);
  await freeze(p, 's.shots[0] && s.shots[0].dir === -1 && s.shots[0].age > 6', 's1-ex-left'); await expect.poll(() => get(p, 's.f[1].hp')).toBe(890); await settled(p);
  await zero(p, 200, 570); await input(p, QCF, ['KeyJ'], 'rin_s1_l'); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.shots.length === 1); await p.keyboard.press('KeyR'); await expect.poll(() => get(p, '[s.shots.length, s.f[0].x]')).toEqual([0, 314]);
});

test('紫電連環腿、月影旋風腿、飛燕昇月踢', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await place(p, 350, 410); await input(p, QCF, ['KeyO'], 'rin_s2_h'); await freeze(p, 's.f[0].move === "rin_s2_h" && s.f[0].moveT > 30', 's2'); await idle(p); expect(await get(p, 's.f[1].hp')).toBe(870);
  await zero(p, 300, 420); await input(p, QCB, ['KeyI'], 'rin_s3_m'); await freeze(p, 's.f[0].move === "rin_s3_m" && s.f[1].hp < 1000', 's3'); await idle(p); expect(await get(p, 's.f[1].hp')).toBe(895);
  await zero(p, 350, 410); await input(p, DP, ['KeyO'], 'rin_s4_h'); await freeze(p, 's.f[0].y < -50', 's4'); await idle(p); expect(await get(p, 's.f[1].hp')).toBe(865); await settled(p);
});

test('月影步、飛燕踏、三角跳躍', async ({ page: p }) => {
  await open(p, 'training', 'rex'); const k = p.keyboard; await place(p, 200, 560); await input(p, [2, 5, 2], ['KeyJ'], 'rin_ch'); await freeze(p, 's.f[0].move === "rin_ch" && s.f[0].moveT > 7', 'ch'); await idle(p); expect(await get<number>(p, 's.f[0].x')).toBeCloseTo(296, 0);
  // 飛燕踏：跳到對手上方，下＋中腳踩中後反彈
  await place(p, 340, 420); await at(p, 'true', async () => { await k.down('KeyW'); await k.down('KeyD'); }); await at(p, 's.f[0].state === "air" && s.f[0].vy > 0.6', async () => { await k.up('KeyW'); await k.down('KeyS'); await k.down('KeyI'); });
  await freeze(p, 's.f[0].hops > 0', 'stomp'); await k.up('KeyI'); await k.up('KeyS'); await k.up('KeyD'); expect(await get<number>(p, 's.f[1].hp')).toBeLessThanOrEqual(955); await idle(p);
  // 三角跳躍：左右兩側都要能蹬出
  for (const [side, x, foe, toward, away, dir] of [['left', 30, 240, 'KeyA', 'KeyD', 1], ['right', 738, 528, 'KeyD', 'KeyA', -1]] as const) {
    await zero(p, x, foe); await p.waitForTimeout(80); await at(p, 'true', async () => { await k.down('KeyW'); await k.down(toward); }); await at(p, 's.f[0].y < -50', async () => { await k.up(toward); await k.down(away); });
    await freeze(p, 's.f[0].wallT > 1 && s.f[0].wallT < 6', `wall-${side}`); expect(await get(p, 's.f[0].wallDir')).toBe(dir); await freeze(p, 's.f[0].wallT > 8', `wall-${side}-out`); await k.up('KeyW'); await k.up(away); await idle(p);
  }
});

test('紫月氣功陣：扣一格能量、十段傷害、場景恢復', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await place(p, 330, 420); await meter(p, 100); await input(p, SUP, ['KeyL'], 'rin_sp1'); await expect(p.locator('.supername.on')).toContainText('紫月氣功陣');
  await freeze(p, 's.f[0].move === "rin_sp1" && s.f[0].moveT > 20', 'sp1-a'); await freeze(p, 's.f[0].move === "rin_sp1" && s.f[0].moveT > 54', 'sp1-b'); await settled(p); expect(await get(p, 's.f[1].hp')).toBe(760);
});

for (const left of [false, true]) test(`鳳凰亂舞：滿能量、410 傷害、${left ? '面向左' : '面向右'}`, async ({ page: p }) => {
  await open(p, 'training', 'kenji'); await place(p, left ? 430 : 350, left ? 350 : 430); if (left) await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].facing === -1);
  await meter(p, 300); await input(p, SUP, ['KeyO'], 'rin_sp2', { left }); await expect(p.locator('.supername.on')).toContainText('鳳凰亂舞'); const at = (t: number): string => `s.f[0].move === "rin_sp2_rush" && s.f[0].moveT > ${t}`, z = left ? '-left' : '';
  await freeze(p, at(30), `sp2-a${z}`); await freeze(p, at(92), `sp2-b${z}`); await freeze(p, 's.f[1].hp === 590', `sp2-c${z}`); await settled(p); expect(await get(p, 's.f[1].hp')).toBe(590);
});

test('KENJI 對 RIN：雙人同時輸入各自的指令，氣彈相撞抵銷；KENJI 的招式不變', async ({ page: p }) => {
  await open(p, 'versus', 'rin'); await enter(p, 'versus', 'rin', 'stand', 'kenji'); await place(p, 190, 580); await get(p, '(b.__clash = 0, b.__r = b.chi.react.bind(b.chi), b.chi.react = (e, q) => { if (e.type === "clash") b.__clash++; b.__r(e, q); }, 1)');
  await Promise.all([input(p, QCF, ['KeyJ'], 'kenji_s1_l'), input(p, QCF, ['Numpad4'], 'rin_s1_l', { who: 1, left: true })]); await freeze(p, 's.shots.length === 2 && s.shots.every((q) => q.age > 14)', 'vs-kenji');
  await expect.poll(() => get(p, '[b.__clash, s.shots.length]'), { timeout: 8000 }).toEqual([1, 0]); expect(await get(p, 's.f.map(f => f.hp)')).toEqual([1000, 1000]);
  await place(p, 350, 410); await input(p, DP, ['KeyL'], 'kenji_s2_h'); await idle(p); expect(await get(p, 's.f[1].hp')).toBe(860);
});

test('RIN 鏡像與四鍵角色：換色載入、返回選角後可再戰', async ({ page: p }) => {
  await open(p, 'versus', 'rin'); await place(p, 300, 460); await freeze(p, 's.phase === "fight"', 'mirror'); await place(p, 350, 410);
  await input(p, QCF, ['Numpad3'], 'rin_s2_h', { who: 1, left: true }); await freeze(p, 's.f[1].move === "rin_s2_h" && s.f[1].moveT > 26', 'mirror-p2'); await idle(p); expect(await get(p, 's.f[0].hp')).toBe(870);
  await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Select')); await p.waitForFunction(() => __bw.game.scene.isActive('Select')); await enter(p, 'versus', 'akane'); await place(p, 200, 560); await p.keyboard.press('Numpad5', { delay: 60 }); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[1].move === '5LP');
  // 離開後不留下 RIN 專用貼圖
  await enter(p, 'training', 'victor', 'stand', 'rex'); expect(await p.evaluate(() => __bw.game.textures.exists('moon'))).toBe(false);
});

test('電腦對戰：KENJI 與 RIN 完整打完一場', async ({ page: p }) => {
  test.setTimeout(90_000); await open(p, 'versus', 'rin'); await enter(p, 'cpu', 'rin', 'stand', 'kenji');
  // 玩家方也交給電腦，並以三倍步數推進；畫面照常繪製
  const seen = await p.evaluate(async () => { const b = __bw.game.scene.getScene('Battle'), C = b.cpu.constructor, me = new C(0, 'hard', 7), q = b.react.bind(b), used = new Set<string>(); b.react = (e: any) => { if (e.type === 'moveStart') used.add(e.move); q(e); }; const real = __bw.input.sample.bind(__bw.input); __bw.input.sample = (i: number) => (i ? real(i) : me.next(b.state)); const t = b.tick.bind(b); b.tick = () => { for (let i = 0; i < 3 && b.state.phase !== 'matchEnd'; i++) t(); }; await new Promise<void>((ok) => { const id = setInterval(() => { if (b.state.phase === 'matchEnd') { clearInterval(id); ok(); } }, 50); }); return [...used]; });
  expect(seen.some((m) => m.startsWith('kenji_s'))).toBe(true); expect(seen.some((m) => m.startsWith('rin_s'))).toBe(true);
});

test('招式表兩頁都不超出畫面，也不與選單重疊', async ({ page: p }) => {
  await open(p, 'training', 'rex'); for (const page of [0, 1]) {
    await get(p, `(b.paused || b.pause(), b.showMoves(0, ${page}), 1)`); await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/rin-moves-${page + 1}.png` });
    const r = await p.evaluate(() => { const f = document.getElementById('frame')!.getBoundingClientRect(), b = [...document.querySelectorAll('#ui .t')].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => ({ t: e.textContent!, r: e.getBoundingClientRect() })), menu = Math.min(...b.filter((q) => /^(查看 REX|返回)$/.test(q.t)).map((q) => q.r.top)); return { right: Math.max(...b.map((q) => (q.r.right - f.left) / f.width)), over: b.filter((q) => q.r.top < menu - 2 && q.r.bottom > menu + 2).map((q) => q.t) }; });
    expect(r.right).toBeLessThan(0.98); expect(r.over).toEqual([]);
  }
  await expect(p.getByText('三角跳躍').first()).toBeVisible(); await expect(p.getByText('飛燕踏').first()).toBeVisible();
});

test('手機簡易模式：腳技送腳鍵、按鍵名稱換成 RIN，換回 KENJI 會恢復', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), p = await c.newPage(); await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await p.evaluate(() => __bw.settings.update({ touchMode: 'simple' })); await enter(p, 'training', 'rex');
  const easy = p.locator('.pad-easy'), fire = async (key: string, type: string, id: number): Promise<void> => { const q = p.locator(`.pad-easy [data-key="${key}"]`), r = (await q.boundingBox())!; await q.dispatchEvent(type, { pointerId: id, pointerType: 'touch', clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true }); };
  await expect(easy).toContainText('紫月彈'); await expect(easy).toContainText('昇月踢'); await p.screenshot({ path: 'docs/screenshots/rin-easy-844.png' });
  for (const [key, move] of [['S2', 'rin_s2_m'], ['S3', 'rin_s3_m'], ['S4', 'rin_s4_m'], ['CH', 'rin_ch']] as const) { await fire(key, 'pointerdown', 40); await p.waitForTimeout(90); await fire(key, 'pointerup', 40); await p.waitForFunction((m) => __bw.game.scene.getScene('Battle').state.f[0].move === m, move, { timeout: 2500 }); await idle(p); }
  await enter(p, 'training', 'rex', 'stand', 'kenji'); await expect(easy).toContainText('蒼雷彈'); await expect(easy).toContainText('雷掌'); await c.close();
});
