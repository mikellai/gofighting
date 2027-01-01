import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const B = '__bw.game.scene.getScene("Battle")';
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = ${B}, s = b.state; return ${fn}; })()`) as Promise<T>;
/** 條件成立的那個畫面立刻停住，截圖後再繼續 */
const freeze = async (p: Page, cond: string, name: string): Promise<void> => {
  await p.waitForFunction(`(() => { const b = ${B}, s = b.state; if (!(${cond})) return false; b.paused = true; return true; })()`, null, { timeout: 10_000 });
  await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/kenji-${name}.png` }); await get(p, '(b.paused = false, 1)');
};
const enter = async (p: Page, mode: string, p2: string, dummy = 'stand'): Promise<void> => {
  await p.evaluate(([m, q, d]) => { (window as any).__old = __bw.game.scene.getScene('Battle').state ?? null; __bw.session.dummy = d; __bw.session.setup = { mode: m, p1: 'kenji', p2: q, difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }, [mode, p2, dummy]);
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

test('六顆攻擊鍵各出對應的站立普通技', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await place(p, 200, 560);
  for (const [key, m] of [['KeyJ', '5LP'], ['KeyK', '5MP'], ['KeyL', '5HP'], ['KeyU', '5LK'], ['KeyI', '5MK'], ['KeyO', '5HK']]) {
    await p.keyboard.down(key); await freeze(p, `s.f[0].move === "${m}" && s.f[0].moveT >= 4`, `n-${m}`); await p.keyboard.up(key); await idle(p);
  }
});

test('蒼雷彈：強度、EX 扣能量、命中與面向左', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await place(p, 230, 540); await meter(p, 60);
  await input(p, QCF, ['KeyJ'], 'kenji_s1_l'); await freeze(p, 's.shots[0] && s.shots[0].age > 12', 's1-fly'); await freeze(p, 's.f[1].hp < 1000', 's1-hit'); expect(await get(p, 's.f[1].hp')).toBe(940);
  await p.keyboard.press('KeyR'); await expect.poll(() => get(p, 's.f[1].hp')).toBe(1000); await place(p, 540, 230); await meter(p, 60); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].facing === -1);
  await input(p, QCF, ['KeyJ', 'KeyK'], 'kenji_s1_ex', { left: true }); expect(await get<number>(p, 's.f[0].meter')).toBeLessThan(50);
  await freeze(p, 's.shots[0] && s.shots[0].dir === -1 && s.shots[0].age > 6', 's1-ex-left'); await expect.poll(() => get(p, 's.f[1].hp')).toBe(880); await settled(p);
});

test('蒼雷彈：飛行中暫停凍結、重置清空、離開對戰不殘留', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await place(p, 200, 570); await input(p, QCF, ['KeyJ'], 'kenji_s1_l');
  await p.waitForFunction(() => { const b = __bw.game.scene.getScene('Battle'); if (!b.state.shots[0]) return false; b.pause(); return true; });
  const x = await get<number>(p, 's.shots[0].x'); await p.waitForTimeout(400); expect(await get(p, 's.shots[0].x')).toBe(x); await get(p, '(b.resume(), 1)');
  await p.keyboard.press('KeyR'); await expect.poll(() => get(p, '[s.shots.length, s.f[0].x, s.f[1].hp]')).toEqual([0, 314, 1000]);
  await place(p, 200, 570); await input(p, QCF, ['KeyJ'], 'kenji_s1_l'); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.shots.length === 1); await enter(p, 'training', 'rin'); expect(await get(p, '[s.shots.length, b.fxCount]')).toEqual([0, 0]);
});

test('鏡像對戰：雙方以各自按鍵發射，蒼雷彈相撞抵銷', async ({ page: p }) => {
  await open(p, 'versus', 'kenji'); await place(p, 190, 580); await get(p, '(b.__clash = 0, b.__r = b.chi.react.bind(b.chi), b.chi.react = (e, q) => { if (e.type === "clash") b.__clash++; b.__r(e, q); }, 1)');
  await Promise.all([input(p, QCF, ['KeyJ'], 'kenji_s1_l'), input(p, QCF, ['Numpad4'], 'kenji_s1_l', { who: 1, left: true })]).catch((e) => { throw e; });
  await expect.poll(() => get(p, '[b.__clash, s.shots.length]'), { timeout: 8000 }).toEqual([1, 0]); expect(await get(p, 's.f.map(f => f.hp)')).toEqual([1000, 1000]);
});

test('雷牙昇擊、疾風雷旋踢、震地雷掌', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await place(p, 360, 410); await input(p, DP, ['KeyL'], 'kenji_s2_h'); await freeze(p, 's.f[0].y < -40', 's2'); await idle(p); expect(await get<number>(p, 's.f[1].hp')).toBeLessThan(1000);
  await p.keyboard.press('KeyR'); await expect.poll(() => get(p, 's.f[1].hp')).toBe(1000); await place(p, 330, 420); await input(p, QCB, ['KeyO'], 'kenji_s3_h'); await freeze(p, 's.f[0].moveT > 14 && s.f[1].hp < 1000', 's3'); await idle(p);
  await p.keyboard.press('KeyR'); await expect.poll(() => get(p, 's.f[1].hp')).toBe(1000); await place(p, 340, 410); await input(p, QCB, ['KeyK'], 'kenji_s4', { hold: true }); await freeze(p, 's.f[0].moveT > 40 || s.f[0].charge > 40', 's4-charge'); await p.waitForTimeout(700); await p.keyboard.up('KeyK');
  await freeze(p, 's.f[1].hp < 1000', 's4-hit'); expect(await get(p, 's.f[1].hp')).toBe(840); await settled(p);
});

test('雷氣凝聚：按住取得強化並顯示標記', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await place(p, 200, 560); await input(p, [2, 5, 2], ['KeyJ'], 'kenji_ch', { hold: true }); await freeze(p, 's.f[0].moveT > 40', 'ch');
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].boost); await p.keyboard.up('KeyJ'); await idle(p); await freeze(p, 's.f[0].boost', 'boost');
  await input(p, QCF, ['KeyK'], 'kenji_s1_m+'); await idle(p); expect(await get(p, '[!!s.f[0].boost, s.f[1].hp]')).toEqual([false, 916]);
});

test('蒼雷轟滅砲：扣一格能量、六段傷害、場景恢復', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await place(p, 240, 460); await meter(p, 100); await input(p, SUP, ['KeyL'], 'kenji_sp1'); await expect(p.locator('.supername.on')).toContainText('蒼雷轟滅砲');
  await freeze(p, 's.f[1].hp < 950', 'sp1'); await settled(p); expect(await get(p, 's.f[1].hp')).toBe(750); expect(await get<number>(p, 's.f[0].meter')).toBeLessThan(100);
});

for (const left of [false, true]) test(`天雷極限拳：滿能量、八段 420 傷害、${left ? '面向左' : '面向右'}`, async ({ page: p }) => {
  await open(p, 'training', 'rex'); await place(p, left ? 430 : 350, left ? 350 : 430); if (left) await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].facing === -1);
  await meter(p, 300); await input(p, SUP, ['KeyO'], 'kenji_sp2', { left }); await expect(p.locator('.supername.on')).toContainText('天雷極限拳');
  await freeze(p, 's.f[0].move === "kenji_sp2_rush" && s.f[0].moveT > 30', `sp2-a${left ? '-left' : ''}`); await freeze(p, 's.f[0].move === "kenji_sp2_rush" && s.f[0].moveT > 105', `sp2-b${left ? '-left' : ''}`); await freeze(p, 's.f[1].hp === 580', `sp2-c${left ? '-left' : ''}`);
  await settled(p); expect(await get(p, 's.f[1].hp')).toBe(580);
});

test('天雷極限拳：閃光減弱、關閉震動，鎖定中重置立即清除', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await p.evaluate(() => { __bw.settings.update({ shake: 0, reduceFlash: true }); const b = __bw.game.scene.getScene('Battle'), t = b.tick.bind(b); (window as any).__seen = { move: 0, flash: 0 }; b.tick = () => { t(); const m = (window as any).__seen; m.move = Math.max(m.move, Math.abs(b.world.x), Math.abs(b.world.scaleX - 1)); m.flash = Math.max(m.flash, b.flashT); }; });
  await place(p, 350, 430); await meter(p, 300); await input(p, SUP, ['KeyO'], 'kenji_sp2'); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].move === 'kenji_sp2_rush' && __bw.game.scene.getScene('Battle').state.f[0].moveT > 60);
  expect(await p.evaluate(() => (window as any).__seen)).toEqual({ move: 0, flash: 0 }); await p.keyboard.press('KeyR'); await expect.poll(() => get(p, '[s.freeze, b.fxCount, s.f[0].move, s.f[1].hp, s.f.map(f => f.y), b.dim.visible]')).toEqual([0, 0, null, 1000, [0, 0], false]);
});

test('招式表兩頁都不超出畫面', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await get(p, '(b.pause(), b.showMoves(), 1)');
  const right = (): Promise<number> => p.evaluate(() => { const f = document.getElementById('frame')!.getBoundingClientRect(); return Math.max(...[...document.querySelectorAll('#ui .t')].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => (e.getBoundingClientRect().right - f.left) / f.width)); });
  await expect(p.getByText('雷牙昇擊').first()).toBeVisible(); await p.screenshot({ path: 'docs/screenshots/kenji-moves-1.png' }); expect(await right()).toBeLessThan(0.98);
  await get(p, '(b.showMoves(0, 1), 1)'); await p.waitForTimeout(80); await p.screenshot({ path: 'docs/screenshots/kenji-moves-2.png' }); expect(await right()).toBeLessThan(0.98);
});

for (const [w, h] of [[844, 390], [390, 844]] as const) test(`手機六鍵 ${w}×${h}：經典六顆、簡易模式一鍵出招、四鍵角色維持四顆`, async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), p = await c.newPage(); await open(p, 'training', 'rex');
  const six = p.locator('.pad-six'), easy = p.locator('.pad-easy'), four = p.locator('.pad-atk'), peek = (): Promise<number> => p.evaluate(() => __bw.input.touch.peek());
  const fire = async (sel: string, type: string, id: number): Promise<void> => { const r = (await p.locator(sel).boundingBox())!; await p.locator(sel).dispatchEvent(type, { pointerId: id, pointerType: 'touch', clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true }); };
  await expect(six).toBeVisible(); await expect(easy).toBeHidden(); await expect(four).toBeHidden();
  for (const bit of [16, 256, 32, 64, 512, 128]) { const r = (await p.locator(`.pad-six [data-bit="${bit}"]`).boundingBox())!; expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(44); await fire(`.pad-six [data-bit="${bit}"]`, 'pointerdown', 31); expect(await peek()).toBe(bit); await fire(`.pad-six [data-bit="${bit}"]`, 'pointerup', 31); expect(await peek()).toBe(0); }
  // 所有控制項互不重疊，也不超出畫面
  const apart = async (list: string[]): Promise<void> => { const b = await Promise.all(list.map(async (q) => (await p.locator(q).boundingBox())!)); b.forEach((x, i) => { expect(x.x).toBeGreaterThanOrEqual(0); expect(x.y).toBeGreaterThanOrEqual(0); expect(x.x + x.width).toBeLessThanOrEqual(w); expect(x.y + x.height).toBeLessThanOrEqual(h); for (const y of b.slice(i + 1)) expect(x.x + x.width <= y.x || y.x + y.width <= x.x || x.y + x.height <= y.y || y.y + y.height <= x.y, list.join()).toBe(true); }); };
  await apart(['.pad-six', '.pad-dir', '.pad-throw', '.pad-pause']); await idle(p); await p.screenshot({ path: `docs/screenshots/kenji-six-${w}.png` });
  await p.evaluate(() => __bw.settings.update({ touchMode: 'simple' })); await enter(p, 'training', 'rex'); await expect(easy).toBeVisible(); await expect(six).toBeHidden(); await apart(['.pad-easy', '.pad-dir', '.pad-throw', '.pad-pause']); await p.screenshot({ path: `docs/screenshots/kenji-easy-${w}.png` });
  await fire('.pad-easy [data-key="S1"]', 'pointerdown', 32); await p.waitForTimeout(90); await fire('.pad-easy [data-key="S1"]', 'pointerup', 32); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].move === 'kenji_s1_m', null, { timeout: 2500 });
  await idle(p); await meter(p, 300); await fire('.pad-easy [data-key="SP"]', 'pointerdown', 33); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].move === 'kenji_sp2', null, { timeout: 2500 }); await fire('.pad-easy [data-key="SP"]', 'pointerup', 33);
  await p.evaluate(() => { __bw.session.setup = { mode: 'training', p1: 'akane', p2: 'kenji', difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }); await expect(four).toBeVisible(); await expect(easy).toBeHidden(); await expect(six).toBeHidden(); await c.close();
});

test('操作設定：六鍵改鍵、解除、取消變更，手把頁與觸控模式', async ({ page: p }) => {
  await p.goto('/'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Options')); await p.waitForFunction(() => __bw.game.scene.isActive('Options'));
  const click = async (t: string): Promise<void> => { const r = (await p.getByText(t, { exact: true }).first().boundingBox())!; await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(80); }, mp = (): Promise<string> => p.evaluate(() => __bw.settings.value.keys[0].MP);
  await click('操作設定'); await p.screenshot({ path: 'docs/screenshots/options-controls.png' }); await click('手機六鍵模式'); expect(await p.evaluate(() => __bw.settings.value.touchMode)).toBe('simple');
  await click('P1 按鍵設定'); await p.screenshot({ path: 'docs/screenshots/options-keys.png' }); await click('中拳 MP'); await p.keyboard.press('KeyT', { delay: 40 }); await expect.poll(mp).toBe('KeyT');
  await click('中拳 MP'); await p.keyboard.press('Backspace', { delay: 40 }); await expect.poll(mp).toBe(''); await expect(p.getByText('待設定').first()).toBeVisible();
  await click('取消這次變更'); expect(await mp()).toBe('KeyK'); await click('P1 手把設定'); await expect(p.getByText('中腳 MK')).toBeVisible(); await p.screenshot({ path: 'docs/screenshots/options-pad.png' });
});

test('舊版四鍵存檔升級後保留原鍵並備份', async ({ page: p }) => {
  await p.goto('/'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title'));
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('gofighting.settings', JSON.stringify({ version: 2, master: 55, keys: [{ up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD', LP: 'KeyF', HP: 'KeyG', LK: 'KeyH', HK: 'KeyJ' }, { up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight', LP: 'KeyK', HP: 'KeyL', LK: 'KeyI', HK: 'KeyO' }], devices: ['auto', 'auto'] })); });
  await p.reload(); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); const k = await p.evaluate(() => __bw.settings.value.keys[0]); expect(k).toMatchObject({ LP: 'KeyF', HP: 'KeyG', LK: 'KeyH', HK: 'KeyJ' }); expect(k.MP).toBeTruthy(); expect(k.MK).toBeTruthy();
  expect(await p.evaluate(() => [__bw.settings.value.version, __bw.settings.value.master, JSON.parse(localStorage.getItem('gofighting.settings.v2.bak')!).version])).toEqual([3, 55, 2]);
});

test('素材包：遊戲實際載入 13 組 117 格，左右朝向與兩配色都對得上取圖框', async ({ page: p }) => {
  await open(p, 'versus', 'kenji'); await get(p, '(b.pause(), 1)');
  const r = await p.evaluate(() => {
    const g = __bw.game, b = g.scene.getScene('Battle'), sp = g.cache.json.get('sp_kenji'), ids: string[] = sp.arts.ids, bad: string[] = [], keys = new Set<string>(); let n = 0;
    const page = b.textures.getTextureKeys().filter((k: string) => k.startsWith('fighter_kenji_p1_')).length - 2, off = b.textures.get(`fighter_kenji_p1_${page}`).getFrameNames().map((k: string) => Number(k.slice(1))).sort((x: number, y: number) => x - y)[0];
    for (const v of b.views) for (const f of [1, -1]) ids.forEach((id, i) => {
      v.frame(off + i, 200, 228, f); const q = v.sprite, [, , w, h] = sp.arts.rects[i], [px, py] = sp.arts.pivots[i], s = sp.arts.scales[i]; keys.add(q.texture.key); n++;
      const left = q.x - q.displayWidth * q.originX, top = q.y - q.displayHeight * q.originY, want = f === 1 ? 200 - px * s : 200 - (w - px) * s;
      if (q.frame.name !== `f${off + i}` || q.flipX !== (f === -1) || Math.abs(q.displayWidth - w * s) > 0.01 || Math.abs(q.displayHeight - h * s) > 0.01 || Math.abs(left - want) > 0.01 || Math.abs(top - (228 - py * s)) > 0.01) bad.push(id);
    });
    return { n, bad, groups: new Set(ids.map((k) => k.split('-')[0])).size, keys: [...keys].length };
  });
  expect(r).toEqual({ n: 117 * 4, bad: [], groups: 13, keys: 2 });
});

test('中攻擊與雷氣凝聚使用專屬圖，蹲姿與跳躍位置正確', async ({ page: p }) => {
  await open(p, 'training', 'rex'); await place(p, 300, 400);
  const hit = async (dir: string | null, key: string, m: string, name: string): Promise<void> => { if (dir) { await p.keyboard.down(dir); await p.waitForTimeout(dir === 'KeyW' ? 260 : 120); } await p.keyboard.down(key); await freeze(p, `s.f[0].move === "${m}" && b.views[0].sprite.texture.key.endsWith("_4") && s.f[0].moveT > ${m === '5MP' || m === 'jMP' ? 7 : 8}`, name); await p.keyboard.up(key); if (dir) await p.keyboard.up(dir); await idle(p); await place(p, 300, 400); };
  await hit(null, 'KeyK', '5MP', 'mp'); await hit(null, 'KeyI', '5MK', 'mk'); await hit('KeyS', 'KeyK', '2MP', 'crouch-mp'); await hit('KeyS', 'KeyI', '2MK', 'crouch-mk'); await hit('KeyW', 'KeyK', 'jMP', 'jump-mp'); await hit('KeyW', 'KeyI', 'jMK', 'jump-mk');
  await place(p, 220, 520); await input(p, [2, 5, 2], ['KeyJ'], 'kenji_ch', { hold: true }); for (const [n, t] of [[1, 2], [4, 28], [6, 46], [8, 60], [9, 67]]) await freeze(p, `s.f[0].move === "kenji_ch" && s.f[0].moveT >= ${t}`, `ch-${n}`);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].boost); await p.waitForTimeout(300); expect(await get(p, 's.f[0].move')).toBeNull(); await p.keyboard.up('KeyJ'); await freeze(p, 's.f[0].boost', 'ch-done');
});
