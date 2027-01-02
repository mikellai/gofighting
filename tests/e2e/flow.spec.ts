import { expect, test, type Locator, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const waitScene = (p: Page, k: string, timeout = 15_000): Promise<unknown> => p.waitForFunction((n) => __bw?.game.scene.isActive(n), k, { timeout });
const press = async (p: Page, ...ks: string[]): Promise<void> => { for (const k of ks) { await p.keyboard.press(k, { delay: 40 }); await p.waitForTimeout(90); } };
const battle = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = __bw.game.scene.getScene('Battle'); const s = b.state; return ${fn}; })()`) as Promise<T>;
let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await page.goto('/?seed=5'); await page.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await page.waitForTimeout(200);
});
test.afterEach(() => expect(errors).toEqual([]));

/** 對手血量調低後，以真實按鍵打中取勝。 */
async function winRound(p: Page): Promise<void> {
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.phase === 'fight', null, { timeout: 20_000 });
  const wins = await battle<number>(p, 's.wins[0]');
  for (let i = 0; i < 60; i++) {
    if (await battle<boolean>(p, "s.phase !== 'fight'")) break;
    await battle(p, '(s.f[1].hp = 10, s.f[0].hp = 1000, s.f[0].x = s.f[1].x + (s.f[0].x < s.f[1].x ? -45 : 45), 1)');
    // CPU 會格擋，因此輕拳與低段踢交替
    if (i % 2) await p.keyboard.down('KeyS');
    await p.keyboard.press(i % 2 ? 'KeyU' : 'KeyJ', { delay: 50 }); await p.keyboard.up('KeyS'); await p.waitForTimeout(320);
  }
  await p.waitForFunction((w) => { const s = __bw.game.scene.getScene('Battle').state; return s.wins[0] > w; }, wins);
}

test('標題 → 選角 → CPU 對戰 → 過關 → 下一關', async ({ page: p }) => {
  await expect(p).toHaveTitle('GoFighting'); expect(await p.getByAltText('GO FIGHTING').evaluate((e: HTMLImageElement) => e.complete && e.naturalWidth > 0)).toBe(true); expect(await p.evaluate(() => document.fonts.check('20px GoFighting'))).toBe(true);
  await p.screenshot({ path: 'docs/screenshots/01-title.png' });
  await press(p, 'Enter'); await waitScene(p, 'Select');
  await press(p, 'KeyD'); await expect(p.getByText('流派　雷鳴空手道')).toBeVisible(); expect(await p.locator('.cell img').count()).toBe(12);
  await press(p, 'KeyA', 'KeyJ'); await p.screenshot({ path: 'docs/screenshots/02-select.png' });
  await press(p, 'Enter'); await waitScene(p, 'Battle');
  await winRound(p); await winRound(p); await waitScene(p, 'Results'); await p.waitForTimeout(400);
  await p.screenshot({ path: 'docs/screenshots/04-results.png' });
  expect(await p.evaluate(() => __bw.session.summary)).toMatchObject({ winner: 0, wins: [2, 0] });
  await press(p, 'Enter'); await waitScene(p, 'Battle');
  expect(await battle(p, '[s.wins, s.f.map(f => [f.hp, f.meter, f.maxCombo]), b.fxCount, s.cfg.p1]')).toEqual([[0, 0], [[1000, 0, 0], [expect.any(Number), 0, 0]], 0, 'rex']);
  expect(await p.evaluate(() => [__bw.session.ladder.stage, __bw.session.setup.p2 === __bw.session.ladder.order[1]])).toEqual([1, true]);
});

// 每人都要能選、能打；VS 立繪、HUD 名稱頭像與圖集須對應實際選擇
for (const [a, b, ka, kb] of [['kenji', 'victor', ['KeyD'], ['ArrowRight']], ['luna', 'diego', ['KeyD', 'KeyD', 'KeyD', 'KeyD'], ['ArrowRight', 'ArrowRight', 'ArrowRight']],
  ['nagi', 'akane', ['KeyS'], ['ArrowDown', 'ArrowLeft']], ['ganzo', 'sumire', ['KeyS', 'KeyD', 'KeyD'], ['ArrowDown', 'ArrowRight']], ['hayate', 'nera', ['KeyS', 'KeyD', 'KeyD', 'KeyD', 'KeyD'], ['ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight']]] as const) test(`新角色對戰：${a} 對 ${b}`, async ({ page: p }) => {
  await press(p, 'ArrowDown', 'Enter'); await waitScene(p, 'Select'); await press(p, ...ka, ...kb, 'Numpad4', 'KeyJ'); await waitScene(p, 'Battle');
  const src = (c: string): Promise<string | null> => p.locator(c).getAttribute('src');
  expect(await src('.vs-l img')).toContain(`/${a}.webp`); expect(await src('.vs-r img')).toContain(`/${b}.webp`);
  expect(await p.locator('.vs-l img, .vs-r img').evaluateAll((l) => Promise.all(l.map((i) => (i as HTMLImageElement).decode().then(() => (i as HTMLImageElement).naturalHeight > 850))))).toEqual([true, true]);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.phase === 'fight', null, { timeout: 15_000 });
  expect(await p.locator('.hud .name').allTextContents()).toEqual([a.toUpperCase(), b.toUpperCase()]);
  const view = 'b.views.map(v => [v.sprite.flipX, v.sprite.y, v.sprite.texture.key.split("_")[1]])';
  expect(await battle(p, view)).toEqual([[false, expect.any(Number), a], [true, expect.any(Number), b]]);
  await battle(p, '(s.f[0].x = 354, s.f[1].x = 414, 1)'); await p.keyboard.press('KeyL', { delay: 60 }); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[1].hp < 1000);
  // 換邊後雙方都轉向，腳底高度不變
  const y = await battle<number>(p, 'b.views[0].sprite.y'); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f.every((f: any) => f.state === 'idle'));
  await battle(p, '(s.f[0].x = 440, s.f[1].x = 340, 1)'); await expect.poll(() => battle(p, view)).toEqual([[true, y, a], [false, y, b]]);
});

test('雙人：各自選角、同角換色、兩組鍵位、暫停不補跑', async ({ page: p }) => {
  await press(p, 'ArrowDown', 'Enter'); await waitScene(p, 'Select'); await press(p, 'ArrowLeft', 'ArrowLeft', 'Numpad4', 'KeyJ'); await waitScene(p, 'Battle');
  expect(await battle(p, 'b.views.map(v => v.pal)')).toEqual(['p1', 'p2']);
  await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.phase === 'fight', null, { timeout: 15_000 });
  await battle(p, '(s.f[0].x = 354, s.f[1].x = 414, 1)');
  await p.keyboard.press('KeyL', { delay: 60 }); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[1].hp < 1000);
  await p.screenshot({ path: 'docs/screenshots/03-hit.png' });
  await p.waitForTimeout(700); await p.keyboard.press('Numpad3', { delay: 60 }); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].hp < 1000);
  await press(p, 'Escape'); const t = await battle<number>(p, 's.tick'); await p.waitForTimeout(2500); expect(await battle(p, 's.tick')).toBe(t);
  await press(p, 'Escape'); await p.waitForTimeout(200); expect(await battle<number>(p, 's.tick') - t).toBeLessThan(60);
  // 失焦自動暫停並釋放按鍵
  await p.keyboard.down('KeyD'); await p.evaluate(() => window.dispatchEvent(new Event('blur'))); await p.waitForTimeout(100);
  expect(await battle(p, 'b.paused')).toBe(true); await press(p, 'Escape'); await expect.poll(() => battle(p, 's.f[0].state')).toBe('idle'); await p.keyboard.up('KeyD');
  await press(p, 'Escape', 'ArrowDown', 'Enter'); await expect(p.getByText('烈焰氣功彈').first()).toBeVisible();
  await press(p, 'ArrowUp', 'Enter', 'ArrowUp', 'Enter'); await waitScene(p, 'Title');   // 六鍵招式表第一項是換頁，返回在最後
});

test('訓練：實際鍵盤指令、R 重置、假人切換', async ({ page: p }) => {
  await press(p, 'ArrowDown', 'ArrowDown', 'Enter'); await waitScene(p, 'Select'); await press(p, 'KeyJ', 'KeyJ'); await waitScene(p, 'Battle'); await p.waitForTimeout(200);
  const k = p.keyboard;
  const dir = (d: number): Promise<unknown> => p.waitForFunction((n) => __bw.game.scene.getScene('Battle').state.f[0].hist.at(-1)?.dir === n, d);
  await k.down('KeyS'); await dir(2); await k.down('KeyD'); await dir(3); await k.up('KeyS'); await dir(6); await k.down('KeyJ');
  // 只等「開始出招」，出現其他招式即失敗
  expect(await (await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].move, null, { timeout: 2000 })).jsonValue()).toBe('rex_s1_l');
  await k.up('KeyJ'); await k.up('KeyD'); await p.waitForTimeout(900);
  // 掉幀：整段 236+LP 都發生在同一個卡住的畫面內，仍須依序辨識
  expect(await p.evaluate(async () => {
    const f = (): any => __bw.game.scene.getScene('Battle').state.f[0];
    const key = (t: string, code: string): void => { window.dispatchEvent(new KeyboardEvent(t, { code })); };
    const block = (ms: number): void => { const e = performance.now() + ms; while (performance.now() < e); };
    await new Promise(requestAnimationFrame);
    key('keydown', 'KeyS'); block(30); key('keydown', 'KeyD'); block(30); key('keyup', 'KeyS'); block(25); key('keydown', 'KeyJ'); block(5);
    for (let i = 0; i < 60 && !f().move; i++) await new Promise(requestAnimationFrame);
    key('keyup', 'KeyJ'); key('keyup', 'KeyD'); return f().move;
  })).toBe('rex_s1_l'); await p.waitForTimeout(900);
  await p.getByText('假人：靜止').waitFor();
  const box = (await p.locator('#frame').boundingBox())!; const u = box.width / 480;
  await p.mouse.click(box.x + 219 * u, box.y + 50 * u); await expect(p.getByText('假人：全防')).toBeVisible();
  await press(p, 'KeyR'); await expect.poll(() => battle(p, '[s.f[0].x, s.f[1].x, s.f[1].hp, s.phase]')).toEqual([314, 454, 1000, 'fight']);
});

test('招式指令表：十二位角色的四招都列出，文字不超出畫面，可切換雙方並逐層返回', async ({ page: p }) => {
  const names = { rex: ['烈焰氣功彈', '炎龍昇擊拳', '爆炎旋風踢', '飛龍烈焰踢', '迅雷連環踢', '烈焰疾走', '雙龍爆炎拳', '紅蓮炎龍亂舞'], rin: ['紫月氣功彈', '紫電連環腿', '月影旋風腿', '飛燕昇月踢', '月影步', '紫月氣功陣', '鳳凰亂舞'], kenji: ['蒼雷彈', '雷牙昇擊', '疾風雷旋踢', '震地雷掌', '蒼雷轟滅砲', '天雷極限拳'], victor: ['音速裂空波', '閃光翻月踢', '真空刃盾', '音速超載', '音爆颶風', '天空破滅閃'], luna: ['月影旋踢', '弦月升龍踢', '幻影突拳', '月刃俯衝', '幻月空襲', '月影集中', '銀月極速踢', '緋月破曉'], diego: ['重砲突拳', '震地腹拳', '雷霆上勾拳', '幻步閃拳', '極限迴旋拳', '拳王鬥氣', '百裂重砲拳', '拳王終極審判'],
    akane: ['飛燕昇斬', '赤帆疾突', '朱羽召喚', '旋羽返', '翔空', '精準彈刀', '朱羽共鳴', '朱潮千輪', '朱雀天翔陣'], ganzo: ['熔鐵狂輪', '泰山震落', '煉獄吐息', '鍛影分身', '爆爐重摔', '鎖鏈破城鎚', '精準彈刀', '熔爐爆氣', '炎獄霸王鎚', '天崩熔界'], sumire: ['藤風', '返花', '蝶返', '千藤夜宴'], hayate: ['牽錨', '潛礁', '風車', '碎潮風暴'], nera: ['船首撞', '逆舵', '破浪靴', '藍灣封鎖'] };
  const click = async (l: Locator): Promise<void> => { const r = (await l.boundingBox())!; await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(120); };
  const inside = async (): Promise<void> => { const right = await p.evaluate(() => { const f = document.getElementById('frame')!.getBoundingClientRect(); return Math.max(...[...document.querySelectorAll('#ui .t')].filter((e) => e.checkVisibility({ visibilityProperty: true })).map((e) => (e.getBoundingClientRect().right - f.left) / f.width)); }); expect(right).toBeLessThan(0.98); };
  for (const [a, b] of [['rex', 'rin'], ['kenji', 'victor'], ['luna', 'diego'], ['akane', 'nera'], ['ganzo', 'sumire'], ['hayate', 'nera']] as const) {
    await p.evaluate(([x, y]) => { __bw.session.setup = { mode: 'training', p1: x, p2: y, difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }, [a, b]);
    await p.waitForFunction((x) => { const g = __bw.game.scene; return g.isActive('Battle') && g.getScene('Battle').state.cfg.p1 === x; }, a); await p.waitForTimeout(200);
    await p.keyboard.press('Escape'); await click(p.getByText('查看招式', { exact: true }));
    for (const n of names[a]) await expect(p.getByText(n).first()).toBeVisible();
    await inside(); await click(p.getByText(`查看 ${b.toUpperCase()}`));
    for (const n of names[b]) await expect(p.getByText(n).first()).toBeVisible();
    await inside();
    await p.keyboard.press('Escape'); await expect(p.getByText('查看招式', { exact: true })).toBeVisible();
    await p.keyboard.press('Escape'); await expect.poll(() => battle(p, 'b.paused')).toBe(false);
  }
});

test('設定：改鍵保存、已使用的鍵互換、壞資料回復', async ({ page: p }) => {
  await press(p, 'ArrowUp', 'Enter'); await waitScene(p, 'Options'); const capturing = (): Promise<unknown> => p.waitForFunction(() => __bw.input.capturing);
  for (let i = 0; i < 6; i++) await press(p, 'ArrowDown');
  await press(p, 'Enter', 'ArrowDown', 'ArrowDown', 'Enter', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter'); await capturing(); await press(p, 'Numpad4'); await expect(p.getByText('已設定為 數字鍵盤 4，並與 P2 的「輕拳 LP」互換')).toBeVisible(); expect(await p.evaluate(() => __bw.settings.value.keys.map((k: any) => k.LP))).toEqual(['Numpad4', 'KeyJ']);
  await press(p, 'Enter'); await capturing(); await press(p, 'Enter'); await expect(p.getByText(/Enter 為系統保留鍵/)).toBeVisible(); await press(p, 'Enter'); await capturing(); await press(p, 'Escape'); await expect(p.getByText('已取消')).toBeVisible();
  await press(p, 'Enter'); await capturing(); await press(p, 'KeyZ'); await expect(p.getByText('已設定為 Z')).toBeVisible();
  await p.reload(); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); expect(await p.evaluate(() => __bw.settings.value.keys[0].LP)).toBe('KeyZ');
  await p.evaluate(() => localStorage.setItem('gofighting.settings', '{broken')); await p.reload(); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title'));
  expect(await p.evaluate(() => __bw.settings.value.keys[0].LP)).toBe('KeyJ');
  // 改名前的設定會沿用
  await p.evaluate(() => { const v = JSON.parse(JSON.stringify(__bw.settings.value)); v.keys[0].LP = 'KeyZ'; localStorage.clear(); localStorage.setItem('breakwater.settings', JSON.stringify(v)); }); await p.reload(); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title'));
  expect(await p.evaluate(() => __bw.settings.value.keys[0].LP)).toBe('KeyZ');
});

test('設定：滑鼠改鍵後在對戰中生效，等待時可點畫面取消或改選', async ({ page: p }) => {
  await press(p, 'ArrowUp', 'Enter'); await waitScene(p, 'Options'); const cap = (): Promise<boolean> => p.evaluate(() => __bw.input.capturing);
  const click = async (t: string): Promise<void> => { const r = (await p.getByText(t, { exact: true }).first().boundingBox())!; await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); };
  await click('操作設定'); await click('P1 按鍵設定'); await click('輕拳 LP'); expect(await cap()).toBe(true); await click('輕拳 LP'); expect(await cap()).toBe(false); await click('輕拳 LP'); await p.mouse.click(20, 500); expect(await cap()).toBe(false);
  await click('輕拳 LP'); await click('重拳 HP'); expect(await cap()).toBe(true); await press(p, 'KeyJ'); expect(await p.evaluate(() => { const k = __bw.settings.value.keys[0]; return [k.LP, k.HP]; })).toEqual(['KeyL', 'KeyJ']);
  await p.evaluate(() => { __bw.session.setup = { mode: 'training', p1: 'rex', p2: 'rin', difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }); await waitScene(p, 'Battle'); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state?.phase === 'fight');
  await p.keyboard.press('KeyJ', { delay: 60 }); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].move === '5HP');
});

test('重開十場沒有累積物件、監聽或殘留特效', async ({ page: p }) => {
  const sample = (): Promise<number[]> => p.evaluate(() => { const b = __bw.game.scene.getScene('Battle'); return [b.children.length, b.fxCount, document.querySelectorAll('#ui > *').length, __bw.layout.zones.length, document.querySelectorAll('canvas').length, b.events.listenerCount('shutdown')]; });
  // 等到新的一場真正建立完成（state 換成新物件）才取樣
  const go = async (): Promise<void> => { await p.evaluate(() => { (window as any).__old = __bw.game.scene.getScene('Battle').state ?? null; __bw.game.scene.getScenes(true)[0].go('Battle'); }); await p.waitForFunction(() => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').state !== (window as any).__old, null, { timeout: 15_000 }); };
  await go(); const a = await sample();
  for (let i = 0; i < 10; i++) { await p.evaluate(() => { const b = __bw.game.scene.getScene('Battle'); for (let j = 0; j < 260; j++) b.tick(); }); await go(); }
  expect(await sample()).toEqual(a);
  const t0 = await battle<number>(p, 'b.clock'); await p.waitForTimeout(1000); const d = (await battle<number>(p, 'b.clock')) - t0; expect(d).toBeLessThan(90);
});

for (const [w, h] of [[1366, 768], [1920, 1080], [844, 390], [390, 844]] as const) test(`畫面 ${w}×${h}`, async ({ browser }) => {
  const mobile = w < 1000;
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: mobile, isMobile: mobile, baseURL: 'http://127.0.0.1:5173' }); const p = await c.newPage();
  await p.goto('/'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await p.waitForTimeout(200);
  // 手機直拿時整個舞台順時針轉 90 度，畫面仍是橫向且佔滿可用空間
  const turned = mobile && h > w; expect(await p.evaluate(() => __bw.layout.turned)).toBe(turned);
  const r = (await p.locator('#frame').boundingBox())!, [L, T] = turned ? [r.height, r.width] : [r.width, r.height]; expect(L / T).toBeCloseTo(16 / 9, 1); expect(r.x).toBeGreaterThanOrEqual(-1); expect(r.x + r.width).toBeLessThanOrEqual(w + 1);
  if (mobile) expect(T).toBeGreaterThan(Math.min(w, h) - 2);
  if (mobile) {
    const u = L / 480, tap = (x: number, y: number): Promise<void> => turned ? p.touchscreen.tap(r.x + r.width - y * u, r.y + x * u) : p.touchscreen.tap(r.x + x * u, r.y + y * u); await tap(70, 165); await p.waitForTimeout(300); await waitScene(p, 'Select');
    for (let i = 0; i < 2; i++) { await tap(188, 65); await p.waitForTimeout(150); }
    await waitScene(p, 'Battle'); await p.evaluate(() => { __bw.session.setup = { mode: 'training', p1: 'nera', p2: 'luna', difficulty: 'normal' }; __bw.game.scene.getScene('Battle').go('Battle'); });   // 量四鍵面板；六鍵面板由 kenji.spec 檢查
    await p.waitForFunction(() => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').views?.[0]?.char === 'nera'); await p.waitForTimeout(150);
    const d = (await p.locator('.pad-dir').boundingBox())!, a = (await p.locator('.pad-atk').boundingBox())!;
    expect(d.width / 3).toBeGreaterThanOrEqual(44); expect(a.width / 2).toBeGreaterThanOrEqual(44);
    // 控制器疊在畫面兩側，不擋住底部的 POWER 量表
    const meter = await p.evaluate(() => { const pad = document.querySelector('.pad-dir svg')!, q = __bw.layout.local(document.getElementById('frame'), 0, 0), k = pad.getBoundingClientRect(), z = __bw.layout.turned ? __bw.layout.toLogical(k.left, k.top) : __bw.layout.toLogical(k.left, k.bottom); return [q.w > q.h, z.y]; }); expect(meter[0]).toBe(true); expect(meter[1]).toBeLessThan(253);
    // 同時按方向與攻擊，再 pointercancel
    const fire = (sel: string, type: string, id: number, x: number, y: number): Promise<void> => p.locator(sel).dispatchEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true });
    await fire('.pad-dir', 'pointerdown', 11, ...(turned ? [d.x + d.width / 2, d.y + d.height - 8] as const : [d.x + d.width - 8, d.y + d.height / 2] as const)); await fire('.pad-atk', 'pointerdown', 12, turned ? a.x + a.width - 20 : a.x + 20, a.y + 20);
    expect(await p.evaluate(() => __bw.input.touch.peek())).toBe(8 | 16); await fire('.pad-dir', 'pointercancel', 11, 0, 0); expect(await p.evaluate(() => __bw.input.touch.peek())).toBe(16);
    await fire('.pad-atk', 'pointerup', 12, 0, 0); expect(await p.evaluate(() => __bw.input.touch.peek())).toBe(0);
  } else { expect(r.width).toBeGreaterThan(w - 2); expect(await p.evaluate(() => __bw.game.scale.width)).toBeGreaterThanOrEqual(Math.min(1920, r.width)); }
  // 主視覺以原圖尺寸載入，未經縮小
  if (!mobile) expect(await p.evaluate(() => { const i = document.querySelector<HTMLImageElement>('#bg img')!; return [i.naturalWidth, i.naturalHeight, getComputedStyle(i).imageRendering]; })).toEqual([1672, 941, 'auto']);
  await p.screenshot({ path: `docs/screenshots/view-${w}x${h}.png` }); await c.close();
});

test('手機：觸控自動全螢幕並要求橫向，被系統關掉後會恢復，在 OPTIONS 關閉則不再進入；平板維持直向', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), p = await c.newPage();
  await p.addInitScript(() => { const w = window as any; w.__fs = 0; w.__lock = []; const f = Element.prototype.requestFullscreen; Element.prototype.requestFullscreen = function (o) { w.__fs++; return f.call(this, o); }; (ScreenOrientation.prototype as any).lock = (o: string) => { w.__lock.push(o); return Promise.resolve(); }; });
  await p.goto('/'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); expect(await p.evaluate(() => (window as any).__fs)).toBe(0);
  await p.touchscreen.tap(20, 20); await expect.poll(() => p.evaluate(() => [(window as any).__fs, (window as any).__lock, !!document.fullscreenElement])).toEqual([1, ['landscape'], true]);
  await p.evaluate(() => document.exitFullscreen()); await p.waitForTimeout(200);
  const full = (): Promise<boolean> => p.evaluate(() => !!document.fullscreenElement);
  // 打完一場回首頁後，系統關掉的全螢幕在下一次觸控恢復
  for (const k of ['Battle', 'Results', 'Title']) { await p.evaluate((n) => __bw.game.scene.getScenes(true)[0].go(n), k); await waitScene(p, k); }
  await p.touchscreen.tap(20, 20); await expect.poll(full).toBe(true); expect(await p.evaluate(() => (window as any).__lock)).toEqual(['landscape', 'landscape']);
  // 從 OPTIONS 關閉後尊重使用者，再開啟才恢復
  await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Options')); await waitScene(p, 'Options'); await p.waitForTimeout(300);
  const opt = (t: string) => p.locator('#ui .t', { hasText: t }).first();
  const row = async (t = '全螢幕'): Promise<void> => { const b = (await opt(t).boundingBox({ timeout: 3000 }))!; await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(150); };
  for (let i = 0; i < 6 && !(await opt('全螢幕').count()); i++) await row('下一頁');
  await row(); await expect.poll(full).toBe(false); await p.touchscreen.tap(5, 5); await p.waitForTimeout(300); expect(await full()).toBe(false);
  await row(); await expect.poll(full).toBe(true); await p.evaluate(() => document.exitFullscreen()); await p.waitForTimeout(200);
  // 連按、雙指都不得觸發瀏覽器的放大
  expect(await p.evaluate(() => { const hit = (n: string, el: Element): boolean => !el.dispatchEvent(new Event(n, { bubbles: true, cancelable: true })); return ['touchstart', 'touchend', 'dblclick', 'gesturestart'].map((n) => ['.pad-dir', '.pad-atk', '#frame'].every((s) => hit(n, document.querySelector(s)!))); })).toEqual([true, true, true, true]);
  // 手機實際轉橫後，取消舞台的轉向
  await p.waitForTimeout(300); if (await full()) await p.evaluate(() => document.exitFullscreen()); await p.waitForTimeout(200);
  await p.setViewportSize({ width: 844, height: 390 }); await expect.poll(() => p.evaluate(() => __bw.layout.turned)).toBe(false); await c.close();
  const t = await browser.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), q = await t.newPage(); await q.goto('/'); await q.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); expect(await q.evaluate(() => __bw.layout.turned)).toBe(false); await t.close();
});

test('iPhone 橫拿：網址列佔住畫面時提示上滑並暫停，收起後滿版；可略過', async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: 852, height: 310 }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }), p = await c.newPage();
  // 改視窗大小時 Playwright 會連 screen 一起改，固定為實機的值
  await p.addInitScript(() => { Object.defineProperty(document, 'fullscreenEnabled', { value: false }); Object.defineProperty(Screen.prototype, 'width', { get: () => 393 }); Object.defineProperty(Screen.prototype, 'height', { get: () => 852 }); });
  await p.goto('/'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title'));
  const tip = p.locator('#swipe'), h = async (): Promise<number> => (await p.locator('#frame').boundingBox())!.height;
  await expect(tip).toBeVisible(); expect(await p.evaluate(() => document.documentElement.scrollHeight > innerHeight * 2)).toBe(true);
  await p.setViewportSize({ width: 852, height: 393 }); await expect(tip).toBeHidden(); expect(await h()).toBeGreaterThan(390);
  // 對戰中網址列又出現：暫停並再次提示，略過後可繼續玩
  await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Battle')); await waitScene(p, 'Battle'); await p.waitForTimeout(400); await p.setViewportSize({ width: 852, height: 310 }); await expect(tip).toBeVisible();
  await expect(p.getByText('PAUSE')).toBeVisible(); await tip.tap(); await expect(tip).toBeHidden(); await p.waitForTimeout(600); await expect(tip).toBeHidden();
  // 直拿不提示、不可捲動；再轉回橫向重新提示
  await p.setViewportSize({ width: 393, height: 659 }); await p.waitForTimeout(600); await expect(tip).toBeHidden(); expect(await p.evaluate(() => document.documentElement.classList.contains('tall'))).toBe(false);
  await p.setViewportSize({ width: 852, height: 310 }); await expect(tip).toBeVisible(); await c.close();
});

test('主選單：滑鼠點選、手把操作、視窗縮放與全螢幕', async ({ page: p }) => {
  const on = (): Promise<string | null> => p.locator('.title .item.on').textContent();
  const ratio = async (): Promise<void> => { const v = p.viewportSize()!, r = (await p.locator('#frame').boundingBox())!; expect(r.width / r.height).toBeCloseTo(16 / 9, 1); expect(Math.min(Math.abs(r.width - v.width), Math.abs(r.height - v.height))).toBeLessThan(2); };
  await expect(p.locator('.title .item')).toHaveText(['VS CPU', 'VERSUS', 'TRAINING', 'OPTIONS']); await expect(p.locator('.title .desc')).toHaveText('對手隨機登場，連戰十一關；落敗可選擇繼續挑戰');
  for (const [w, h] of [[700, 900], [1600, 700], [1280, 720]]) { await p.setViewportSize({ width: w, height: h }); await expect(ratio).toPass({ timeout: 5000 }); const b = (await p.locator('.title .item').nth(2).boundingBox())!; await p.mouse.move(b.x + b.width / 3, b.y + b.height / 2); await expect.poll(on).toBe('TRAINING'); await p.mouse.move(b.x + 10, b.y - b.height / 2); await expect.poll(on).toBe('VERSUS'); }
  // 選單不得碰到角色：RIN 身體左緣約在原圖 x=662，臉在 x=765
  for (const b of await p.locator('.title .item span').all()) { const r = (await b.boundingBox())!, f = (await p.locator('#frame').boundingBox())!; expect((r.x + r.width - f.x) / f.width).toBeLessThan(640 / 1672); }
  // 手把：十字鍵下、A 確認
  await p.evaluate(() => { const w = window as any; w.__pad = { index: 0, id: 'test', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })) }; Object.defineProperty(navigator, 'getGamepads', { value: () => [w.__pad], configurable: true }); });
  // 手把只能逐幀輪詢，按住與放開都至少跨過三幀
  const frames = (): Promise<void> => p.evaluate(async () => { for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame); });
  const pad = async (i: number): Promise<void> => { await p.evaluate((n) => { (window as any).__pad.buttons[n] = { pressed: true, value: 1 }; }, i); await frames(); await p.evaluate((n) => { (window as any).__pad.buttons[n] = { pressed: false, value: 0 }; }, i); await frames(); };
  await pad(13); await expect.poll(on).toBe('TRAINING');
  await p.evaluate(() => document.getElementById('stage')!.requestFullscreen()); await expect.poll(() => p.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await expect(async () => { const f = await p.evaluate(() => { const r = document.getElementById('frame')!.getBoundingClientRect(); return [r.width / r.height, Math.min(innerWidth - r.width, innerHeight - r.height)]; }); expect(f[0]).toBeCloseTo(16 / 9, 1); expect(f[1]).toBeLessThan(2); }).toPass({ timeout: 5000 });
  await p.evaluate(() => document.exitFullscreen()); await p.waitForTimeout(200);
  await pad(0); await waitScene(p, 'Select');
});
