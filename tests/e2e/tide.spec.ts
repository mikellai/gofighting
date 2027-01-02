import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const TIDE = ['nagi', 'akane', 'ganzo', 'sumire', 'hayate', 'nera'], OLD = ['rex', 'rin', 'kenji', 'victor', 'luna', 'diego'];
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = __bw.game.scene.getScene('Battle'); const s = b.state; return ${fn}; })()`) as Promise<T>;
let errors: string[] = [], files: string[] = [];
test.beforeEach(async ({ page: p }) => {
  errors = []; files = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('response', (r) => { files.push(new URL(r.url()).pathname); if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title'));
});
test.afterEach(() => expect(errors).toEqual([]));
const open = async (p: Page, a: string, b: string, mode = 'training'): Promise<void> => {
  await p.evaluate(([x, y, m]) => { (window as any).__old = __bw.game.scene.getScene('Battle').state ?? null; __bw.session.dummy = 'stand'; __bw.session.setup = { mode: m, p1: x, p2: y, difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }, [a, b, mode]);
  await p.waitForFunction(() => { const g = __bw.game.scene, s = g.getScene('Battle').state; return g.isActive('Battle') && s !== (window as any).__old && s?.phase === 'fight'; }, null, { timeout: 20_000 });
};

/** 摔技雙向：每位兵器角色摔全部十二人，再由六位原角色摔他 */
for (const a of TIDE) test(`摔技配對：${a} 對十二人，以及六位原角色對 ${a}`, async ({ page: p }) => {
  for (const [x, y] of [...[...OLD, ...TIDE].map((o) => [a, o]), ...OLD.map((o) => [o, a])]) {
    await open(p, x, y);
    const r = await p.evaluate(() => {
      const q = __bw.game.scene.getScene('Battle'), s = q.state, out: any[] = []; q.scene.pause();
      for (const back of [false, true]) for (const at of [354, 690]) {
        s.f[0].x = at; s.f[1].x = at + 56; s.f[1].hp = 1000; let drops = 0, hp = 1000; const bad = new Set<string>(), poses = new Set<string>();
        for (let i = 0; i < 100; i++) {
          __bw.input.touch.replace(i === 2 ? 80 | (back ? 4 : 0) : 0); q.tick(); q.render();
          if (s.f[1].hp < hp) drops++; hp = s.f[1].hp;
          s.f.forEach((f: any, j: number) => { const v = q.views[j]; if (!f.throwPose) return; if (j === 0 && f.throwPose.startsWith('throw-')) poses.add(f.throwPose); if (!v.sprite.texture.key.startsWith(`fighter_${f.char}_${v.pal}`) || v.sprite.frame.name === '__BASE' || !v.sprite.visible) bad.add(`${f.char} ${f.throwPose} ${v.sprite.texture.key}`); });
        }
        out.push([drops, s.f[1].hp - 1000, poses.size, [...bad], Math.sign(s.f[1].x - s.f[0].x) === (back ? -1 : 1), s.f.map((f: any) => f.state)]); q.resetTraining();
      }
      q.scene.resume(); return out;
    });
    expect(r, `${x} 摔 ${y}`).toEqual(Array(4).fill([1, -120, 6, [], true, ['idle', 'idle']]));
  }
});

test('只載入本場雙方的圖集；換對手後釋放', async ({ page: p }) => {
  const own = (): Promise<string[]> => get(p, "[...new Set(b.textures.getTextureKeys().filter((k) => k.startsWith('fighter_')).map((k) => k.split('_')[1]))].sort()");
  await open(p, 'nagi', 'nera'); expect(await own()).toEqual(['nagi', 'nera']);
  const atlases = (): string[] => [...new Set(files.filter((f) => /tide\/[a-z]+\/atlas/.test(f)).map((f) => f.split('/').at(-2)!))].sort();
  expect(atlases()).toEqual(['nagi', 'nera']); await open(p, 'rex', 'hayate'); expect(await own()).toEqual(['hayate', 'rex']); expect(atlases()).toEqual(['hayate', 'nagi', 'nera']);
});

test('人物比例、腳底與左右鏡像', async ({ page: p }) => {
  for (const c of TIDE) {
    await open(p, c, c);
    // 顯示範圍須包住 pivot 換算出的腳底，左右兩側互為鏡像
    const r = await p.evaluate(() => { const q = __bw.game.scene.getScene('Battle'), s = q.state; q.scene.pause(); s.f[0].x = 330; s.f[1].x = 438; q.tick(); s.f[1].stateT = s.f[0].stateT; q.render(); q.scene.resume(); return q.views.map((v: any, i: number) => { const o = v.sprite, b = o.getBounds(); return { flip: o.flipX, foot: b.bottom, feetY: o.y, h: b.height, front: i ? o.x - b.left : b.right - o.x, back: i ? b.right - o.x : o.x - b.left }; }); });
    expect([r[0].flip, r[1].flip], c).toEqual([false, true]); expect(r[0].feetY).toBe(r[1].feetY);
    for (const v of r) { expect(Math.abs(v.foot - v.feetY), `${c} 腳底`).toBeLessThan(6); expect(v.h, `${c} 身高`).toBeGreaterThan(110); expect(v.h).toBeLessThan(175); }
    expect(r[0].front).toBeCloseTo(r[1].front, 0); expect(r[0].back).toBeCloseTo(r[1].back, 0);
  }
});

const KEY: Record<string, string> = { LP: 'KeyJ', HP: 'KeyL', LK: 'KeyU', HK: 'KeyO' }, STICK: Record<number, string[]> = { 1: ['KeyS', 'KeyA'], 2: ['KeyS'], 3: ['KeyS', 'KeyD'], 4: ['KeyA'], 6: ['KeyD'] };
// NAGI 已改為六鍵，由 nagi.spec 檢查
for (const c of TIDE.filter((x) => x !== 'nagi' && x !== 'akane' && x !== 'ganzo')) test(`${c}：以鍵盤打出三招必殺與超必殺，每招只結算應有的次數`, async ({ page: p }) => {
  const moves = await p.evaluate(async (id) => { const m = await import('/src/data/moves.ts' as string), d = m.CHARS[id]; return [...d.specials, ...d.supers].map((x: any) => ({ id: x.move, motion: x.motion, button: x.button, hits: d.moves[x.move].hits.map((h: any) => h.damage), hold: d.moves[x.move].hold, none: !!(d.moves[x.move].parry || d.moves[x.move].reflect) })); }, c);
  await open(p, c, 'kenji'); await p.evaluate(() => { __bw.game.scene.getScene('Battle').state.cfg.infiniteMeter = false; });
  for (const m of moves) {
    const sup = m.id.endsWith('_super');
    // 假人體質固定，兩人相距 70；只有超必殺那次給滿能量，避免指令相近時誤出
    await get(p, `(s.f[0].x = 340, s.f[1].x = 410, s.f[1].hp = 1000, s.f[0].meter = ${sup ? 300 : 0}, b.__n = [], b.react.__w || (() => { const f = b.react.bind(b); b.react = (e) => { if (e.type === 'hit') b.__n.push([e.move, e.damage]); f(e); }; b.react.__w = 1; })(), 1)`);
    const held = new Set<string>(), k = p.keyboard, hold = async (want: string[]): Promise<void> => { for (const x of want) if (!held.has(x)) { await k.down(x); held.add(x); } for (const x of [...held]) if (!want.includes(x)) { await k.up(x); held.delete(x); } };
    for (const d of m.motion) { await hold(STICK[d]); await p.waitForFunction((n) => __bw.game.scene.getScene('Battle').state.f[0].hist.at(-1)?.dir === n, d); }
    await k.down(KEY[m.button]); await p.waitForFunction((n) => __bw.game.scene.getScene('Battle').state.f[0].move === n, m.id, { timeout: 2000 }); await k.up(KEY[m.button]); await hold([]);
    await expect.poll(() => get(p, "[s.f[0].state, s.shots.length, s.f[1].state, b.fxCount]"), { timeout: 15_000 }).toEqual(['idle', 0, 'idle', 0]);
    const log = await get<[string, number][]>(p, 'b.__n'), hp = await get<number>(p, 's.f[1].hp');
    expect(log.map((x) => x[0]), m.id).toEqual(m.none ? [] : m.hits.map(() => m.id)); expect(1000 - hp, m.id).toBe(log.reduce((a, x) => a + x[1], 0)); if (sup) expect(log.map((x) => x[1])).toEqual(m.hits);
  }
});

test('手機選角：三欄四列，點最後一格可選到 NERA，格子不小於 44 點', async ({ browser }) => {
  for (const [w, h] of [[844, 390], [390, 844]] as const) {
    const x = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), p = await x.newPage();
    await p.goto('/'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await p.evaluate(() => __bw.game.scene.getScenes(true)[0].go('Select')); await p.waitForFunction(() => __bw.game.scene.isActive('Select')); await p.waitForTimeout(400);
    const cells = await p.locator('.cell').all(); expect(cells).toHaveLength(12); const box = await Promise.all(cells.map((c) => c.boundingBox())), turned = h > w;
    const cols = new Set(box.map((b) => Math.round(turned ? b!.y : b!.x))), rows = new Set(box.map((b) => Math.round(turned ? b!.x : b!.y))); expect([cols.size, rows.size]).toEqual([3, 4]); for (const b of box) expect(Math.min(b!.width, b!.height)).toBeGreaterThanOrEqual(44);
    const last = box[11]!; await p.touchscreen.tap(last.x + last.width / 2, last.y + last.height / 2); await expect(p.getByText('NERA').first()).toBeVisible(); expect(await p.evaluate(() => __bw.game.scene.getScene('Select').cur[0])).toBe(11);
    await p.screenshot({ path: `docs/screenshots/select-touch-${w}.png` }); await x.close();
  }
});
