import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = __bw.game.scene.getScene('Battle'); const s = b.state; return ${fn}; })()`) as Promise<T>;
let errors: string[] = [];
test.beforeEach(async ({ page: p }) => {
  errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title'));
});
test.afterEach(() => expect(errors).toEqual([]));
const open = async (p: Page, p1: string, p2: string, dummy = 'stand', mode = 'training'): Promise<void> => {
  await p.waitForFunction(() => __bw.game.scene.getScenes(true).length > 0);
  await p.evaluate(([a, b, d, m]) => { __bw.session.dummy = d; __bw.session.setup = { mode: m, p1: a, p2: b, difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }, [p1, p2, dummy, mode]);
  await p.waitForFunction((a) => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').state?.cfg.p1 === a && __bw.game.scene.getScene('Battle').state.phase === 'fight', p1, { timeout: 20_000 });
};
const place = (p: Page, gap = 60): Promise<unknown> => get(p, `(s.f[0].x = ${384 - gap / 2}, s.f[1].x = ${384 + gap / 2}, s.f[1].hp = 1000, 1)`);
/** 記錄之後每一步的事件與姿勢 */
const record = (p: Page): Promise<unknown> => get(p, `(() => { b.__log = []; const f = b.react.bind(b); b.react = (e) => { b.__log.push(e.type); f(e); }; return 1; })()`);
const log = (p: Page): Promise<string[]> => get(p, 'b.__log');
/** 提示只顯示約一秒，要在動作前就開始逐幀監看 */
const seen = (p: Page, text: string): Promise<unknown> => p.waitForFunction((t) => [...document.querySelectorAll('.t')].some((e) => e.textContent === t && e.checkVisibility({ visibilityProperty: true })), text, { timeout: 30_000 });

test('鍵盤：F+H 前摔、後方向＋F+H 背摔換邊，各扣一次血', async ({ page: p }) => {
  await open(p, 'rex', 'rin'); await place(p); await record(p); const k = p.keyboard, notice = seen(p, '雷霆過肩摔（前摔）　−120');
  await k.down('KeyJ'); await k.down('KeyU'); await p.waitForTimeout(60); await k.up('KeyJ'); await k.up('KeyU');
  await expect.poll(() => get(p, 's.f[1].hp')).toBe(880); await notice;
  await expect.poll(() => get(p, 's.f[1].state')).toBe('idle'); expect(await get(p, 's.f[1].x > s.f[0].x')).toBe(true);
  await place(p); await k.down('KeyA'); await k.down('KeyJ'); await k.down('KeyU'); await p.waitForTimeout(60); for (const c of ['KeyJ', 'KeyU', 'KeyA']) await k.up(c);
  await expect.poll(() => get(p, 's.f[1].hp')).toBe(880); await expect.poll(() => get(p, 's.f[1].state')).toBe('idle'); expect(await get(p, '[s.f[1].x < s.f[0].x, s.f[0].facing, s.f[1].facing]')).toEqual([true, -1, 1]);
  const l = await log(p); expect(l.filter((e) => e === 'slam')).toHaveLength(2); expect(l).not.toContain('hit');
  // 單鍵與必殺照舊
  await p.waitForTimeout(300); await k.press('KeyJ', { delay: 60 }); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].move === '5LP');
});

test('訓練假人：蹲防被摔、自動拆摔、跳躍閃避、使用摔技；暫停時定格', async ({ page: p }) => {
  const go = async (d: string): Promise<void> => { await open(p, 'kenji', 'victor', d); await place(p, 50); await p.waitForTimeout(80); await record(p); await p.keyboard.down('KeyJ'); await p.keyboard.down('KeyU'); await p.waitForTimeout(60); await p.keyboard.up('KeyJ'); await p.keyboard.up('KeyU'); };
  await go('crouchGuard'); await expect.poll(() => log(p)).toContain('slam'); await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Title')); await p.waitForFunction(() => __bw.game.scene.isActive('Title'));
  const teched = seen(p, '拆摔！'); await go('tech'); await expect.poll(() => log(p)).toContain('tech'); await teched; expect(await get(p, 's.f[1].hp')).toBe(1000); await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Title')); await p.waitForFunction(() => __bw.game.scene.isActive('Title'));
  await go('jump'); await expect.poll(() => log(p)).toContain('throwMiss'); await expect.poll(() => get(p, 's.f[0].state')).toBe('idle'); expect(await get(p, 's.f[1].hp')).toBe(1000); await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Title')); await p.waitForFunction(() => __bw.game.scene.isActive('Title'));
  await open(p, 'kenji', 'victor', 'throw'); await p.waitForFunction(() => __bw.game.scene.getScene('Battle').state.f[0].state === 'thrown', null, { timeout: 15_000 });
  await p.keyboard.press('Escape'); await p.waitForTimeout(80); const a = await get(p, 's.f.map(f => [f.x, f.y, f.throwPose])'); await p.waitForTimeout(300); expect(await get(p, 's.f.map(f => [f.x, f.y, f.throwPose])')).toEqual(a);
  await p.keyboard.press('Escape'); await expect.poll(() => get(p, 's.f[0].hp')).toBeLessThan(1000);
});

test('重置與離場時清除摔技；六人都有專屬姿勢圖', async ({ page: p }) => {
  for (const [a, b] of [['rex', 'rin'], ['kenji', 'victor'], ['luna', 'diego']]) {
    await open(p, a, b); expect(await get(p, `b.views.map((v, i) => ['throw-0','throw-1','throw-2','throw-3','throw-4','throw-5','punch-load','punch-return','crouch','block','recoil','fall','down','mid-04','mid-05','mid-07','mid-08','mid-09','mid-11'].filter((n) => { s.f[i].throwPose = n; v.update(s.f[i], 0, 0); s.f[i].throwPose = null; const own = n.startsWith('throw-'), a = __bw.game.cache.json.get('sp_' + v.char).anims[own ? n : 'throw-' + n]; return !a || !v.sprite.texture.key.endsWith('_' + (b.textures.getTextureKeys().filter((k) => k.startsWith('fighter_' + v.char + '_' + v.pal)).length - (own ? 1 : 2) - (['kenji', 'rin'].includes(v.char) ? 2 : ['rex', 'victor', 'luna', 'diego'].includes(v.char) ? 1 : 0))); }))`)).toEqual([[], []]);
    await place(p); await p.evaluate(() => { const q = __bw.game.scene.getScene('Battle'); q.scene.pause(); __bw.input.touch.replace(80); q.tick(); __bw.input.touch.replace(0); for (let i = 0; i < 18; i++) q.tick(); });
    expect(await get(p, 's.f[1].state')).toBe('thrown'); await get(p, '(b.resetTraining(), b.scene.resume(), 1)');
    expect(await get(p, '[s.grips, s.f.map(f => [f.state, f.y, f.throwPose])]')).toEqual([[null, null], [['idle', 0, null], ['idle', 0, null]]]);
  }
});

const IDS = ['rex', 'rin', 'kenji', 'victor', 'luna', 'diego'];
for (const a of IDS) test(`36 種配對：${a} 對六人的前摔與背摔，畫面使用專屬圖且只扣一次血`, async ({ page: p }) => {
  for (const b of IDS) {
    await open(p, a, b);
    // 暫停場景後逐步推進，每步都實際更新畫面物件
    const r = await p.evaluate(() => {
      const q = __bw.game.scene.getScene('Battle'), s = q.state, own = q.textures.getTextureKeys(), out: any[] = []; q.scene.pause();
      for (const back of [false, true]) for (const x of [354, 690]) {
        s.f[0].x = x; s.f[1].x = x + 56; s.f[1].hp = 1000; let drops = 0, hp = 1000; const cels = new Set<string>(), bad: string[] = [], side = 1;
        for (let i = 0; i < 100; i++) {
          __bw.input.touch.replace(i === 2 ? 80 | (back ? 4 : 0) : 0); q.tick(); q.render();
          if (s.f[1].hp < hp) drops++; hp = s.f[1].hp;
          s.f.forEach((f: any, j: number) => {
            const v = q.views[j], P = f.throwPose; if (!P) return;
            // KENJI 的指令技圖集排在摔技之後，多一頁
            const page = own.filter((k: string) => k.startsWith(`fighter_${v.char}_${v.pal}_`)).length - (P.startsWith('throw-') ? 1 : 2) - (['kenji', 'rin'].includes(v.char) ? 2 : ['rex', 'victor', 'luna', 'diego'].includes(v.char) ? 1 : 0);
            if (v.sprite.texture.key !== `fighter_${v.char}_${v.pal}_${page}` || v.sprite.frame.name === '__BASE') bad.push(`${v.char} ${P} ${v.sprite.texture.key}`);
            if (j === 0 && f.state === 'throw' && P.startsWith('throw-')) cels.add(P);
          });
        }
        out.push([drops, s.f[1].hp, cels.size, bad, Math.sign(s.f[1].x - s.f[0].x) === (back ? -side : side), s.f.map((f: any) => f.state)]);
        q.resetTraining();
      }
      q.scene.resume(); return out;
    });
    expect(r, `${a} 摔 ${b}`).toEqual(Array(4).fill([1, 880, 6, [], true, ['idle', 'idle']]));
    await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Title')); await p.waitForFunction(() => __bw.game.scene.isActive('Title'));
  }
});

test('手機：摔技鍵可按、不擋其他按鍵，搭配後方向為背摔', async ({ browser }) => {
  for (const [w, h] of [[844, 390], [390, 844], [820, 1180]] as const) {
    const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), p = await c.newPage();
    await p.goto('/'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await open(p, 'akane', 'rin'); await place(p);
    const box = async (q: string): Promise<{ x: number; y: number; width: number; height: number }> => (await p.locator(q).boundingBox())!;
    const t = await box('.pad-throw'); expect(Math.min(t.width, t.height)).toBeGreaterThanOrEqual(44);
    for (const q of ['.pad-atk', '.pad-dir', '.pad-pause']) { const o = await box(q); expect(t.x + t.width <= o.x || o.x + o.width <= t.x || t.y + t.height <= o.y || o.y + o.height <= t.y, `${w}×${h} ${q}`).toBe(true); }
    const fire = (q: string, type: string, id: number, x = 0, y = 0): Promise<void> => p.locator(q).dispatchEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true });
    const d = await box('.pad-dir'), turned = await p.evaluate(() => __bw.layout.turned);
    await fire('.pad-dir', 'pointerdown', 21, ...(turned ? [d.x + d.width / 2, d.y + 8] as const : [d.x + 8, d.y + d.height / 2] as const)); await fire('.pad-throw', 'pointerdown', 22, t.x + 20, t.y + 20);
    expect(await p.evaluate(() => __bw.input.touch.peek())).toBe(4 | 80); await p.waitForTimeout(80); await fire('.pad-throw', 'pointerup', 22); await fire('.pad-dir', 'pointerup', 21); expect(await p.evaluate(() => __bw.input.touch.peek())).toBe(0);
    await expect.poll(() => get(p, 's.f[1].hp')).toBe(880); await expect.poll(() => get(p, 's.f[1].x < s.f[0].x')).toBe(true);
    await p.screenshot({ path: `test-results/throw-touch-${w}.png` }); await c.close();
  }
});
