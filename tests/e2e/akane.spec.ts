import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const B = '__bw.game.scene.getScene("Battle")';
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = ${B}, s = b.state; return ${fn}; })()`) as Promise<T>;
const U = 1, D = 2, L = 4, R = 8, LP = 16, HP = 32, LK = 64, HK = 128, MP = 256, MK = 512;
type Plan = [mask: number, steps: number][];
const enter = async (p: Page, mode: string, p2 = 'kenji', p1 = 'akane'): Promise<void> => {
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
  for (const [i, [name]] of shots.entries()) { await p.waitForFunction((k) => __bw.game.scene.getScene('Battle').__at === k, i, { timeout: 15_000 }); await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/akane-${name}.png` }); await get(p, '(b.paused = false, 1)'); }
};
const settled = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.fxCount, b.dim.visible, b.world.x, b.world.y, b.world.scaleX, s.shots.length, s.freeze, s.f[0].state, s.f[1].state, s.f[0].y]'), { timeout: 20_000 }).toEqual([0, false, 0, 0, 1, 0, 0, 'idle', 'idle', 0]);
const hp = (p: Page): Promise<number> => get(p, 's.f[1].hp');
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); });
test.afterEach(() => expect(errors).toEqual([]));
const at = (m: string, t: number): string => `s.f[0].move === "${m}" && s.f[0].moveT >= ${t} && s.hitstop === 0`;
const DL = D | L, DR = D | R, QCF: Plan = [[D, 2], [DR, 2]], DP: Plan = [[R, 2], [D, 2]], QCB: Plan = [[D, 2], [DL, 2]];
const cast = (q: Plan, end: number): Plan => [...q, [end, 1]];
const pair = (back: boolean, gap: number): [number, number] => (back ? [450, 450 - gap] : [300, 300 + gap]);

test('六鍵普通技、方向技：刀刃線與刀身重合', async ({ page: p }) => {
  await open(p); await get(p, '(b.debug = true, 1)');
  for (const [n, m, id, t] of [['5lp', LP, '5LP', 5], ['5mp', MP, '5MP', 10], ['5hp', HP, '5HP', 20], ['5lk', LK, '5LK', 5], ['5mk', MK, '5MK', 10], ['5hk', HK, '5HK', 18], ['cmd1', R | MP, 'akane_thrust', 13], ['cmd2', R | HP, 'akane_fell', 24], ['cmd3', L | MP, 'akane_recant', 15], ['cmd4', L | MK, 'akane_butt', 11]] as const) await play(p, 250, 520, [[m, 1]], [[n, at(id, t)]]);
  for (const [n, m, id, t] of [['2lp', LP, '2LP', 5], ['2mp', MP, '2MP', 10], ['2hp', HP, '2HP', 19], ['2lk', LK, '2LK', 5], ['2mk', MK, '2MK', 10], ['2hk', HK, '2HK', 18]] as const) await play(p, 250, 520, [[D, 8], [D | m, 1]], [[n, at(id, t)]]);
  for (const [n, m, id, t] of [['jlp', LP, 'jLP', 5], ['jmp', MP, 'jMP', 10], ['jhp', HP, 'jHP', 18], ['jlk', LK, 'jLK', 5], ['jmk', MK, 'jMK', 10], ['jhk', HK, 'jHK', 17]] as const) await play(p, 250, 520, [[U, 3], [0, 8], [m, 1]], [[n, at(id, t)]]);
});
for (const back of [false, true]) test(`特殊技：面向${back ? '左' : '右'}`, async ({ page: p }) => {
  await open(p); const z = back ? '-left' : '', x = (gap: number): [number, number] => pair(back, gap);
  await play(p, ...x(110), cast(QCF, R | HP), [[`s1-a${z}`, at('akane_s1_h', 6)], [`s1-b${z}`, at('akane_s1_h', 16)]]); await expect.poll(() => hp(p)).toBe(875); await settled(p);
  await play(p, ...x(60), cast(DP, DR | HP), [[`s2-a${z}`, at('akane_s2_h', 9)], [`s2-b${z}`, at('akane_s2_h', 15)]]); await expect.poll(() => hp(p)).toBe(860); await settled(p);
  await play(p, ...x(170), cast(QCB, L | MP), [[`s3-a${z}`, at('akane_s3_m', 10)], [`s3-b${z}`, 's.f[0].bird.mode === "dive" && s.f[0].bird.job.t > 15'], [`s3-c${z}`, 's.f[0].bird.mode === "attack"'], [`s3-d${z}`, 's.f[0].bird.mode === "return" && s.f[0].bird.t > 8']]); await expect.poll(() => hp(p)).toBe(920); await expect.poll(() => get(p, 's.f[0].bird.mode')).toBe('idle'); await settled(p);
  await play(p, ...x(64), cast(QCB, L | MK), [[`s4${z}`, at('akane_s4_m', 9)]]); await expect.poll(() => hp(p)).toBe(940); await settled(p);
});
for (const back of [false, true]) test(`翔空：抓握、飛行與三種分支，面向${back ? '左' : '右'}`, async ({ page: p }) => {
  await open(p); const z = back ? '-left' : '', S5 = cast(QCF, R | MK);
  await play(p, ...pair(back, 200), S5, [[`s5-a${z}`, at('akane_s5_m', 8)], [`s5-b${z}`, at('akane_s5_m', 13)], [`s5-c${z}`, at('akane_s5_m', 18)], [`s5-d${z}`, at('akane_fly', 10)], [`s5-e${z}`, at('akane_fly', 32)], [`s5-drop${z}`, 's.f[0].bird.mode === "return" && s.f[0].bird.t > 4']]); await settled(p);
  await play(p, ...pair(back, 200), [...S5, [0, 34], [HP, 1]], [[`s5a${z}`, 's.f[0].move === "akane_s5_a_h" && s.f[0].moveT > 15'], [`s5a-land${z}`, at('akane_s5_a_land', 4)]]); await settled(p);
  await play(p, ...pair(back, 200), [...S5, [0, 34], [D | MP, 1]], [[`s5b${z}`, 's.f[0].move === "akane_s5_b_m" && s.f[0].moveT > 13'], [`s5b-land${z}`, at('akane_s5_b_land', 6)]]); await settled(p);
  await play(p, ...pair(back, 200), [...S5, [0, 34], [LK, 1]], [[`s5c${z}`, 's.f[0].move === "akane_s5_c_l" && s.f[0].moveT > 12']]); await settled(p);
});
test('朱羽被打斷：暈眩後返航，狀態列同步', async ({ page: p }) => {
  await open(p, 'versus'); const hawk = p.locator('.hud .hawk'); await expect(hawk).toHaveCount(1); await expect(hawk).toContainText('就緒');
  await play(p, 260, 420, cast(QCB, L | MP), [['bird-out', 's.f[0].bird.job && s.f[0].bird.job.t > 4']]); await expect(hawk).toContainText('出擊'); await expect(hawk).toContainText('就緒', { timeout: 10_000 });
  await play(p, 260, 480, cast(QCB, L | HP), [['bird-go', '(s.f[0].bird.job && s.f[0].bird.job.t > 20 && !b.__hit) ? (s.shots.push({ kind: "pulse", move: "kenji_s1_l", owner: 1, x: s.f[0].bird.x + 24, y: s.f[0].bird.y + 12, dir: -1, age: 5, travel: 0, origin: 480, seg: 0, atk: 9999 }), b.__hit = 1) : 0'], ['bird-stun', 's.f[0].bird.mode === "stun" && s.f[0].bird.t > 30']], { full: 920 });
  await expect(hawk).toContainText('暈眩'); await expect(hawk).toContainText('就緒', { timeout: 10_000 }); expect(await get(p, 's.f[0].hp')).toBeGreaterThan(0);
});
test('朱羽共鳴：剩餘秒數、冷卻與光環', async ({ page: p }) => {
  await open(p); const bar = p.locator('.hud .surge:not(.hawk)'); await expect(bar).toContainText('共鳴'); await expect(bar).toContainText('可用');
  await play(p, 240, 540, [[D, 2], [0, 1], [D, 1], [D | LP, 1], [LP, 75]], [['ch', at('akane_ch', 40)], ['ch-done', 's.f[0].surge > 0 && s.f[0].surge < 470']]); await expect(bar).toHaveClass(/on/);
});
test('旋羽返：把蒼雷彈打回去', async ({ page: p }) => {
  await open(p, 'versus'); await play(p, 200, 400, [[0, 24], ...cast(QCB, L | MK)], [['s4-reflect', 's.shots.length && s.shots[0].reflected']], { plan2: [[D, 2], [D | L, 2], [L | MP, 1]] }); await expect.poll(() => hp(p), { timeout: 20_000 }).toBeLessThan(1000);
});
for (const [name, back, x] of [['', false, 300], ['-left', true, 450], ['-corner', false, 660]] as const) test(`超必殺：${name || '面向右'}`, async ({ page: p }) => {
  await open(p); const b = back ? x - 84 : x + 84;
  await play(p, x, b, [...QCF, [R, 2], ...QCF, [R | HP, 1]], [[`sp1-a${name}`, at('akane_sp1', 4)], [`sp1-b${name}`, at('akane_sp1', 17)], [`sp1-c${name}`, at('akane_sp1', 48)], [`sp1-d${name}`, at('akane_sp1', 90)]], { meter: 100 }); await expect.poll(() => hp(p), { timeout: 20_000 }).toBe(730); await settled(p);
  await play(p, x, b, [...QCB, [L, 2], ...QCB, [L | HP, 1]], [[`sp2-a${name}`, at('akane_sp2', 8)], ...[14, 26, 52, 84, 122, 142, 156, 170, 188, 200].map((t, i): [string, string] => [`sp2-b${i}${name}`, at('akane_sp2_rush', t)])], { meter: 300 }); await expect.poll(() => hp(p), { timeout: 20_000 }).toBe(560); await settled(p);
});
test('兩位 AKANE：配色、朱羽與狀態列各自獨立', async ({ page: p }) => {
  await open(p, 'versus', 'akane'); await expect(p.locator('.hud .hawk')).toHaveCount(2);
  await play(p, 220, 500, cast(QCB, L | MP), [['mirror', 's.f[0].bird.mode === "dive"']], { plan2: [[0, 12], [D, 2], [DR, 2], [R | MP, 1]], full: 950 }); expect(await get(p, 's.f[0].bird !== s.f[1].bird')).toBe(true);
});
test('電腦對戰與勝利：朱羽停在手腕上，低更新率也對齊', async ({ page: p }) => {
  await open(p, 'cpu', 'rex'); const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await get(p, '(s.f[1].hp = 20, s.f[0].x = 330, s.f[1].x = 380, b.cpu.next = () => 0, s.f[0].buffer = { button: "LP", ttl: 5, crouch: false }, 1)');
  for (const [n, t] of [['win-land', 34], ['win-perch', 60], ['win-end', 90]] as const) { await p.waitForFunction((k) => { const f = __bw.game.scene.getScene('Battle').state.f[0]; return f.state === 'win' && f.t >= k; }, t, { timeout: 20_000 }); await p.screenshot({ path: `docs/screenshots/akane-${n}.png` }); }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
});
test('招式表兩頁與觸控簡易面板', async ({ page: p }) => {
  await open(p); await get(p, '(b.pause(), b.showMoves(0, 0), 1)'); await p.waitForTimeout(150); await p.screenshot({ path: 'docs/screenshots/akane-moves-1.png' }); await get(p, '(b.showMoves(0, 1), 1)'); await p.waitForTimeout(150); await p.screenshot({ path: 'docs/screenshots/akane-moves-2.png' });
});
