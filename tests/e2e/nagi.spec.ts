import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const B = '__bw.game.scene.getScene("Battle")';
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = ${B}, s = b.state; return ${fn}; })()`) as Promise<T>;
const U = 1, D = 2, L = 4, R = 8, LP = 16, HP = 32, LK = 64, HK = 128, MP = 256, MK = 512;
type Plan = [mask: number, steps: number][];
const enter = async (p: Page, mode: string, p2 = 'kenji', p1 = 'nagi'): Promise<void> => {
  await p.evaluate(([m, q, a]) => { (window as any).__old = __bw.game.scene.getScene('Battle').state ?? null; __bw.session.dummy = 'stand'; __bw.session.setup = { mode: m, p1: a, p2: q, difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }, [mode, p2, p1]);
  await p.waitForFunction(() => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').state !== (window as any).__old && __bw.game.scene.getScene('Battle').state?.phase === 'fight', null, { timeout: 20_000 }); await p.waitForTimeout(150);
};
const open = async (p: Page, mode = 'training', p2 = 'kenji'): Promise<void> => { await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await enter(p, mode, p2); };
/** 擺位後依模擬步數餵入按鍵，並在指定條件成立的那一步逐一停住截圖 */
const play = async (p: Page, a: number, b: number, plan: Plan, shots: [name: string, cond: string][], o: { meter?: number; boost?: boolean; surge?: number; plan2?: Plan; full?: number } = {}): Promise<void> => {
  const back = a > b, flip = (q: Plan): Plan => q.map(([m, n]) => [back ? (m & ~(L | R)) | (m & L ? R : 0) | (m & R ? L : 0) : m, n]);
  if (await get(p, 's.cfg.training')) { await get(p, '(s.f[1].hp = 1, 1)'); await p.keyboard.press('KeyR'); } await expect.poll(() => get(p, 's.f[1].hp')).toBe(o.full ?? 1000);
  await get(p, `((() => { s.cfg.infiniteMeter = false; s.f[0].x = ${a}; s.f[1].x = ${b}; s.f[0].meter = ${o.meter ?? 0}; s.f[0].boost = ${!!o.boost}; s.f[0].surge = ${o.surge ?? 0};
    const keys = [${JSON.stringify(flip([[0, 4], ...plan]))}, ${JSON.stringify(flip(o.plan2 ?? [[0, 1]]))}].map((q) => q.flatMap(([m, n]) => Array(n).fill(m))), n = [0, 0], conds = [${shots.map(([, c]) => `() => { const s = b.state; return !!(${c}); }`).join(',')}];
    __bw.input.sample = (i) => keys[i][n[i]++] ?? 0; b.__at = -1; let k = 0;
    b.tick = () => { if (b.paused) return; Object.getPrototypeOf(b).tick.call(b); if (k < conds.length && conds[k]()) { b.__at = k++; b.paused = true; } }; })(), 1)`);
  for (const [i, [name]] of shots.entries()) { await p.waitForFunction((k) => __bw.game.scene.getScene('Battle').__at === k, i, { timeout: 15_000 }); await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/nagi-${name}.png` }); await get(p, '(b.paused = false, 1)'); }
};
const settled = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.fxCount, b.dim.visible, b.world.x, b.world.y, b.world.scaleX, s.shots.length, s.freeze, s.f[0].state, s.f[1].state, s.f[0].y]'), { timeout: 20_000 }).toEqual([0, false, 0, 0, 1, 0, 0, 'idle', 'idle', 0]);
const hp = (p: Page): Promise<number> => get(p, 's.f[1].hp');
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); });
test.afterEach(() => expect(errors).toEqual([]));
const at = (m: string, t: number): string => `s.f[0].move === "${m}" && s.f[0].moveT >= ${t} && s.hitstop === 0`;

const DL = D | L, DR = D | R;
const QCF: Plan = [[D, 2], [DR, 2]], DP: Plan = [[R, 2], [D, 2]], RDP: Plan = [[L, 2], [D, 2]], QCB: Plan = [[D, 2], [DL, 2]];
const cast = (q: Plan, end: number): Plan => [...q, [end, 1]];
test('六鍵普通技、方向技：刀刃線與刀身重合', async ({ page: p }) => {
  await open(p); await get(p, '(b.debug = true, 1)');
  for (const [n, m, id, t] of [['5lp', LP, '5LP', 6], ['5mp', MP, '5MP', 12], ['5hp', HP, '5HP', 23], ['5lk', LK, '5LK', 6], ['5mk', MK, '5MK', 10], ['5hk', HK, '5HK', 12], ['cmd1', R | MP, 'nagi_thrust', 14], ['cmd2', R | HP, 'nagi_crash', 27], ['cmd3', L | MP, 'nagi_ebb', 18], ['cmd4', R | MK, 'nagi_hilt', 12]] as const) await play(p, 250, 520, [[m, 1]], [[n, at(id, t)]]);
  for (const [n, m, id, t] of [['2lp', LP, '2LP', 6], ['2mp', MP, '2MP', 12], ['2hp', HP, '2HP', 23], ['2lk', LK, '2LK', 6], ['2mk', MK, '2MK', 9], ['2hk', HK, '2HK', 12]] as const) await play(p, 250, 520, [[D, 8], [D | m, 1]], [[n, at(id, t)]]);
  for (const [n, m, id, t] of [['jlp', LP, 'jLP', 6], ['jmp', MP, 'jMP', 12], ['jhp', HP, 'jHP', 21], ['jlk', LK, 'jLK', 6], ['jmk', MK, 'jMK', 9], ['jhk', HK, 'jHK', 11]] as const) await play(p, 250, 520, [[U, 3], [0, 8], [m, 1]], [[n, at(id, t)]]);
});
for (const back of [false, true]) test(`特殊技：面向${back ? '左' : '右'}`, async ({ page: p }) => {
  await open(p); const z = back ? '-left' : '', x = (gap: number): [number, number] => (back ? [450, 450 - gap] : [300, 300 + gap]), hit = 's.f[1].hp < 1000 && s.hitstop < 3';
  await play(p, ...x(150), cast(QCF, R | HP), [[`s1-a${z}`, at('nagi_s1_h', 12)], [`s1-b${z}`, 's.shots.length && s.shots[0].age >= 7'], [`s1-c${z}`, hit]]); await expect.poll(() => hp(p)).toBe(890); await settled(p);
  await play(p, ...x(50), cast(DP, DR | HP), [[`s2-a${z}`, at('nagi_s2_h', 8)], [`s2-b${z}`, at('nagi_s2_h', 14)], [`s2-c${z}`, at('nagi_s2_h', 36)]]); await expect.poll(() => hp(p)).toBe(845); await settled(p);
  await play(p, ...x(130), [[R, 2], [0, 2], [R, 2], [0, 1], ...cast(DP, DR | MP)], [[`s3-a${z}`, at('nagi_s3_m', 10)], [`s3-b${z}`, hit]]); await expect.poll(() => hp(p)).toBe(870); await settled(p);
  await play(p, ...x(90), cast(RDP, DL | MP), [[`s4-a${z}`, at('nagi_s4_m', 14)], [`s4-b${z}`, hit], [`s4-c${z}`, at('nagi_s4_m', 29)]]); await expect.poll(() => hp(p)).toBe(870); await settled(p);
});
test('EX 昇斬殘影、虛招不產生飛行物', async ({ page: p }) => {
  await open(p);
  await play(p, 280, 440, [[R, 2], [0, 2], [R, 2], [0, 1], ...cast(DP, DR | LP | MP)], [['s3-ex', at('nagi_s3_ex', 11)]], { meter: 50 }); await settled(p); expect(await get(p, 's.f[0].meter')).toBeLessThan(50);
  await play(p, 280, 480, cast(QCF, R | LP | MP), [['s1-ex', 's.shots.length && s.shots[0].age >= 10']], { meter: 50 }); await settled(p);
  await play(p, 280, 480, cast(QCF, R | HK), [['s5-a', at('nagi_s5_h', 6)], ['s5-b', at('nagi_s5_h', 16)]]); await settled(p); expect(await hp(p)).toBe(1000);
});
test('怒濤解放：量表顯示剩餘秒數、金紅刀光與冷卻', async ({ page: p }) => {
  await open(p); const bar = p.locator('.hud .surge'); await expect(bar).toHaveCount(1); await expect(bar).toContainText('可用');
  await play(p, 240, 540, [[D, 2], [0, 1], [D, 1], [D | LP, 1], [LP, 75]], [['ch', at('nagi_ch', 40)], ['ch-done', 's.f[0].surge > 0 && s.f[0].surge < 470']]); await expect(bar).toHaveClass(/on/);
  // 直接給剩餘時間，檢查光環與金紅刀光
  await play(p, 300, 375, [[HP, 1]], [['ch-5hp', at('5HP', 24)]], { surge: 300 }); await settled(p);
});
test('逆潮返：把蒼雷彈打回去，接觸點出現火花', async ({ page: p }) => {
  await open(p, 'versus'); await play(p, 200, 400, [[0, 24], ...cast(QCB, L | MK)], [['s6', 's.shots.length && s.shots[0].reflected']], { plan2: [[D, 2], [D | L, 2], [L | MP, 1]] }); await expect.poll(() => hp(p), { timeout: 20_000 }).toBeLessThan(1000);
});
test('精準彈刀、刀刃相交、重斬被防彈開', async ({ page: p }) => {
  await open(p, 'versus', 'nagi');
  await play(p, 300, 380, [[0, 5], [R | LP | MP, 1]], [['parry', 's.hitstop > 0 && s.hitstop < 5 && (s.f[0].move ?? "").startsWith("nagi_parry")']], { plan2: [[0, 4], [MP, 1]], full: 1050 }); await settled(p); expect(await hp(p)).toBe(1050);
  await play(p, 300, 410, [[MP, 1]], [['clash', 's.f[0].move === "nagi_clash" && s.hitstop < 4']], { plan2: [[0, 4], [MP, 1]], full: 1050 }); await settled(p); expect(await hp(p)).toBe(1050);
  await play(p, 300, 360, [[HP, 1]], [['recoil-a', 's.f[0].move === "nagi_recoil" && s.hitstop === 0'], ['recoil-b', at('nagi_recoil', 12)]], { plan2: [[0, 6], [R, 60]], full: 1050 }); await settled(p);
});
test('天海霸斬：三段 290，場景恢復', async ({ page: p }) => {
  await open(p); await play(p, 260, 340, cast([...QCF, [R, 2], ...QCF], R | HP), [['sp1-a', at('nagi_sp1', 8)], ...[17, 32, 56, 80].map((t, i): [string, string] => [`sp1-${i + 1}`, at('nagi_sp1', t)])], { meter: 100 }); await expect.poll(() => hp(p), { timeout: 20_000 }).toBe(710); await settled(p);
});
for (const back of [false, true]) test(`海天一線・極：九段 470，面向${back ? '左' : '右'}`, async ({ page: p }) => {
  await open(p); const z = back ? '-left' : ''; await play(p, ...(back ? [480, 380] : [280, 380]) as [number, number], cast([...QCB, [L, 2], ...QCB], L | HP), [[`sp2-a${z}`, at('nagi_sp2', 7)], ...[16, 30, 43, 64, 89, 108, 136, 158, 176, 191, 196].map((t, i): [string, string] => [`sp2-${i + 1}${z}`, at('nagi_sp2_rush', t)])], { meter: 300 }); await expect.poll(() => hp(p), { timeout: 30_000 }).toBe(530); await settled(p);
});
test('招式表兩頁都不超出畫面，也不互相重疊', async ({ page: p }) => {
  await open(p); for (const page of [0, 1]) {
    await get(p, `(b.paused || b.pause(), b.showMoves(0, ${page}), 1)`); await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/nagi-moves-${page + 1}.png` });
    const r = await p.evaluate(() => { const f = document.getElementById('frame')!.getBoundingClientRect(), b = [...document.querySelectorAll('#ui .t')].filter((e) => e.textContent && e.checkVisibility({ visibilityProperty: true })).map((e) => ({ t: e.textContent!.slice(0, 12), r: e.getBoundingClientRect() })).filter((x) => x.r.width > 0), over: string[] = []; b.forEach((x, i) => { for (const y of b.slice(i + 1)) if (x.r.left < y.r.right - 1 && y.r.left < x.r.right - 1 && x.r.top < y.r.bottom - 2 && y.r.top < x.r.bottom - 2) over.push(`${x.t}|${y.t}`); }); return { right: Math.max(...b.map((x) => (x.r.right - f.left) / f.width)), over }; });
    expect(r.right).toBeLessThan(0.98); expect(r.over).toEqual([]);
  }
});
for (const [w, h] of [[844, 390], [667, 375]] as const) test(`手機簡易模式 ${w}×${h}：招式鍵不重疊；超必殺短按與長按各出一招`, async ({ browser }) => {
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, baseURL: 'http://127.0.0.1:5173' }), p = await c.newPage(); await p.goto('/?seed=5'); await p.waitForFunction(() => (window as any).__bw?.game.scene.isActive('Title')); await p.evaluate(() => __bw.settings.update({ touchMode: 'simple' })); await p.evaluate(() => { __bw.session.dummy = 'stand'; __bw.session.setup = { mode: 'training', p1: 'nagi', p2: 'kenji', difficulty: 'normal' }; __bw.game.scene.getScenes(true)[0].go('Battle'); }); await p.waitForFunction(() => __bw.game.scene.isActive('Battle') && __bw.game.scene.getScene('Battle').state?.phase === 'fight');
  const easy = p.locator('.pad-easy'), fire = async (key: string, type: string): Promise<void> => { const q = p.locator(`.pad-easy [data-key="${key}"]`), r = (await q.boundingBox())!; await q.dispatchEvent(type, { pointerId: 40, pointerType: 'touch', clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true }); };
  await get(p, '(b.showMenu(), b.showMoves(0, 1), 1)'); await p.waitForTimeout(150); await p.screenshot({ path: `docs/screenshots/nagi-touch-moves-${w}.png` }); await get(p, '(b.resume(), 1)');
  await expect(easy).toContainText('逆潮返'); await expect(easy.locator('i:visible')).toHaveCount(10); await p.screenshot({ path: `docs/screenshots/nagi-easy-${w}.png` });
  const bad = await p.evaluate(() => { const r = [...document.querySelectorAll('.pad-easy i, .pad-throw, .pad-dir, .pad-pause')].filter((e) => (e as HTMLElement).checkVisibility()).map((e) => ({ n: e.textContent, r: e.getBoundingClientRect() })), bad: string[] = []; r.forEach((a, i) => { if (a.r.left < 0 || a.r.right > innerWidth + 1 || a.r.bottom > innerHeight + 1) bad.push(`${a.n} 超出`); r.slice(i + 1).forEach((b) => { if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) bad.push(`${a.n}/${b.n}`); }); }); return bad; }); expect(bad).toEqual([]);
  await get(p, '(s.cfg.infiniteMeter = true, b.__m = [], b.__r = b.react.bind(b), b.react = (e) => { if (e.type === "moveStart" && e.who === 0) b.__m.push(e.move); b.__r(e); }, 1)');
  for (const [key, ms, move] of [['S1', 90, 'nagi_s1_m'], ['S2', 90, 'nagi_s2_m'], ['S3', 90, 'nagi_s3_m'], ['S4', 90, 'nagi_s4_m'], ['S5', 90, 'nagi_s5_m'], ['S6', 90, 'nagi_s6_m'], ['SP', 90, 'nagi_sp1'], ['SP', 700, 'nagi_sp2']] as const) { await get(p, '(b.__m.length = 0, s.f[0].meter = 300, s.f[0].x = 200, s.f[1].x = 600, 1)'); await fire(key, 'pointerdown'); await p.waitForTimeout(ms); await fire(key, 'pointerup'); await expect.poll(() => get(p, 'b.__m[0]')).toBe(move); await expect.poll(() => get(p, 's.f[0].state'), { timeout: 15_000 }).toBe('idle'); }
  await c.close();
});
