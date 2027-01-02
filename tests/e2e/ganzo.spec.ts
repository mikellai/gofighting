import { expect, test, type Page } from '@playwright/test';

/* eslint-disable @typescript-eslint/no-explicit-any */
declare const __bw: any;
const B = '__bw.game.scene.getScene("Battle")';
const get = <T>(p: Page, fn: string): Promise<T> => p.evaluate(`(() => { const b = ${B}, s = b.state; return ${fn}; })()`) as Promise<T>;
const U = 1, D = 2, L = 4, R = 8, LP = 16, HP = 32, LK = 64, HK = 128, MP = 256, MK = 512;
type Plan = [mask: number, steps: number][];
const enter = async (p: Page, mode: string, p2 = 'kenji', p1 = 'ganzo'): Promise<void> => {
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
  for (const [i, [name]] of shots.entries()) { await p.waitForFunction((k) => __bw.game.scene.getScene('Battle').__at === k, i, { timeout: 15_000 }); await p.waitForTimeout(80); await p.screenshot({ path: `docs/screenshots/ganzo-${name}.png` }); await get(p, '(b.paused = false, 1)'); }
};
const settled = (p: Page): Promise<void> => expect.poll(() => get(p, '[b.fxCount, b.dim.visible, b.world.x, b.world.y, b.world.scaleX, s.shots.length, s.freeze, s.f[0].state, s.f[1].state, s.f[0].y]'), { timeout: 20_000 }).toEqual([0, false, 0, 0, 1, 0, 0, 'idle', 'idle', 0]);
const hp = (p: Page): Promise<number> => get(p, 's.f[1].hp');
let errors: string[] = [];
test.beforeEach(({ page }) => { errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); }); });
test.afterEach(() => expect(errors).toEqual([]));
const at = (m: string, t: number): string => `s.f[0].move === "${m}" && s.f[0].moveT >= ${t} && s.hitstop === 0`;
const DL = D | L, DR = D | R, QCF: Plan = [[D, 2], [DR, 2]], QCB: Plan = [[D, 2], [DL, 2]];
const cast = (q: Plan, end: number): Plan => [...q, [end, 1]];
const pair = (back: boolean, gap: number): [number, number] => (back ? [450, 450 - gap] : [300, 300 + gap]);

/** 畫面上的鎚頭：核心為離手時恰好畫一顆，其餘時間一顆都不畫 */
const heads = (p: Page): Promise<unknown> => get(p, '[0, 1].map((i) => s.f[i].hammer ? [s.f[i].hammer.mode, b.forge.heads[i]] : null)');
const TAP = (k: number): Plan => [[R | k, 1], [R, 2], [R | k, 1], [R, 2], [R | k, 1]], HCB: Plan = [[R, 2], [DR, 2], [D, 2], [DL, 2]];

test('六鍵普通技、方向技：鎚頭判定與圖重合', async ({ page: p }) => {
  await open(p); await get(p, '(b.debug = true, 1)');
  for (const [n, m, id, t] of [['5lp', LP, '5LP', 6], ['5mp', MP, '5MP', 12], ['5hp', HP, '5HP', 23], ['5lk', LK, '5LK', 6], ['5mk', MK, '5MK', 12], ['5hk', HK, '5HK', 22], ['cmd1', R | MP, 'ganzo_belly', 15], ['cmd2', R | HP, 'ganzo_split', 30], ['cmd3', L | MP, 'ganzo_reap', 18], ['cmd4', R | MK, 'ganzo_stomp', 17]] as const) await play(p, 250, 520, [[m, 1]], [[n, at(id, t)]]);
  for (const [n, m, id, t] of [['2lp', LP, '2LP', 6], ['2mp', MP, '2MP', 12], ['2hp', HP, '2HP', 23], ['2lk', LK, '2LK', 6], ['2mk', MK, '2MK', 12], ['2hk', HK, '2HK', 22]] as const) await play(p, 250, 520, [[D, 8], [D | m, 1]], [[n, at(id, t)]]);
  for (const [n, m, id, t] of [['jlp', LP, 'jLP', 6], ['jmp', MP, 'jMP', 10], ['jhp', HP, 'jHP', 15], ['jlk', LK, 'jLK', 6], ['jmk', MK, 'jMK', 11], ['jhk', HK, 'jHK', 15]] as const) await play(p, 250, 520, [[U, 3], [0, 6], [m, 1]], [[n, at(id, t)]]);
});
for (const back of [false, true]) test(`特殊技一：面向${back ? '左' : '右'}`, async ({ page: p }) => {
  await open(p); const z = back ? '-left' : '', x = (gap: number): [number, number] => pair(back, gap);
  await play(p, ...x(110), TAP(HP), [[`s1-a${z}`, at('ganzo_s1_h', 9)], [`s1-b${z}`, at('ganzo_s1_h', 26)], [`s1-c${z}`, at('ganzo_s1_h', 31)], [`s1-d${z}`, at('ganzo_s1_h', 90)]]); await expect.poll(() => hp(p)).toBe(840); await settled(p);
  await play(p, ...x(90), [[U | R, 3], [0, 20], [D | HK, 1], ...Array.from({ length: 50 }, (_, i): [number, number] => [i % 2 ? LK : 0, 3])], [[`s2-a${z}`, 's.f[0].move === "ganzo_s2_h" && s.f[0].moveT >= 6'], [`s2-b${z}`, 's.f[0].move === "ganzo_s2_h_up" && s.f[0].moveT > 8'], [`s2-c${z}`, 's.f[0].move === "ganzo_s2_h_2_up" && s.f[0].moveT > 5'], [`s2-d${z}`, 's.f[0].move === "ganzo_s2_h_3_land" && s.f[0].moveT > 5']]); await settled(p);
  await play(p, ...x(150), cast(QCB, L | HP), [[`s3-a${z}`, at('ganzo_s3_h', 12)], [`s3-b${z}`, at('ganzo_s3_h', 30)], [`s3-c${z}`, at('ganzo_s3_h', 42)]]); await expect.poll(() => hp(p)).toBe(845); await settled(p);
  await play(p, ...x(150), cast(QCB, L | MP | HP), [[`s3-ex${z}`, at('ganzo_s3_ex', 34)]], { meter: 50 }); await expect.poll(() => hp(p)).toBe(800); await settled(p);
});
for (const back of [false, true]) test(`特殊技二：面向${back ? '左' : '右'}`, async ({ page: p }) => {
  await open(p); const z = back ? '-left' : '', x = (gap: number): [number, number] => pair(back, gap);
  await play(p, ...x(190), cast(HCB, L | HK), [[`s4-a${z}`, at('ganzo_s4_h', 8)], [`s4-b${z}`, at('ganzo_s4_h', 16)], [`s4-c${z}`, at('ganzo_s4_h_in', 6)], [`s4-d${z}`, at('ganzo_s4_h_in', 18)]]); await expect.poll(() => hp(p)).toBe(865); await settled(p);
  await play(p, ...x(190), cast(HCB, L | MK | HK), [[`s4-ex${z}`, at('ganzo_s4_ex_in', 15)]], { meter: 50 }); await expect.poll(() => hp(p)).toBe(815); await settled(p);
  await play(p, ...x(62), cast(QCF, R | MK | HK), [[`s5-a${z}`, at('ganzo_s5_ex', 6)], ...[4, 14, 24, 34, 46, 52, 66].map((t, i): [string, string] => [`s5-b${i}${z}`, at('ganzo_s5_ex_hold', t)])], { meter: 50 }); await expect.poll(() => hp(p)).toBe(760); await settled(p);
  await play(p, ...x(220), cast(QCF, R | HP), [[`s6-a${z}`, at('ganzo_s6_h', 10)], [`s6-b${z}`, at('ganzo_s6_h', 24)], [`s6-c${z}`, at('ganzo_s6_h', 32)], [`s6-d${z}`, at('ganzo_s6_h', 46)], [`s6-e${z}`, at('ganzo_s6_h', 60)]]); await expect.poll(() => hp(p)).toBe(845); await settled(p);
  await play(p, ...x(220), cast(QCF, R | HP | MP), [[`s6-ex-a${z}`, at('ganzo_s6_ex', 26)], [`s6-ex-b${z}`, at('ganzo_s6_ex', 40)]], { meter: 50 }); await expect.poll(() => hp(p)).toBe(800); await settled(p);
});
test('熔爐爆氣：剩餘秒數、冷卻、光環與熔岩鎚頭', async ({ page: p }) => {
  await open(p); const bar = p.locator('.hud .surge'); await expect(bar).toContainText('爆氣'); await expect(bar).toContainText('可用');
  await play(p, 240, 540, [[D, 2], [0, 1], [D, 1], [D | LP, 1], [LP, 75]], [['ch', at('ganzo_ch', 48)], ['ch-done', 's.f[0].surge > 0 && s.f[0].surge < 470']]); await expect(bar).toHaveClass(/on/);
  await play(p, 240, 460, cast(QCF, R | HP), [['ch-s6', at('ganzo_s6_h', 30)]], { surge: 400 });
});
test('戰鎚被打斷：離手時恰好一顆鎚頭，被打中後只剩收回中的鎖鏈', async ({ page: p }) => {
  await open(p, 'versus');
  await play(p, 220, 400, cast(QCF, R | HP), [['cut-out', at('ganzo_s6_h', 30)]]); await expect.poll(() => heads(p)).toEqual([['held', 0], null]);
  await play(p, 220, 560, cast(QCF, R | HP), [['cut-fly', at('ganzo_s6_h', 34)], ['cut-back', '(s.f[0].hammer.mode === "out" && !b.__cut) ? (s.shots.push({ kind: "pulse", move: "kenji_s1_l", owner: 1, x: s.f[0].x + 40, y: -70, dir: -1, age: 5, travel: 0, origin: 480, seg: 0, atk: 9999 }), b.__cut = 1, 0) : s.f[0].hammer.mode === "back" && s.f[0].hammer.t > 3 && b.forge.heads[0] === 0 && b.forge.links[0] > 0']], { full: 845 });
  await expect.poll(() => heads(p)).toEqual([['held', 0], null]);
});
test('同角色對戰：雙方各自一顆鎚頭與鎖鏈，互不影響', async ({ page: p }) => {
  await open(p, 'versus', 'ganzo'); const q: Plan = cast(QCF, R | HP), flip: Plan = [[D, 2], [DL, 2], [L | HP, 1]];
  await play(p, 120, 660, q, [['mirror', 's.f[0].hammer.mode === "out" && s.f[1].hammer.mode === "out" && s.f[0].moveT >= 12 && b.forge.heads[0] === 1 && b.forge.heads[1] === 1']], { plan2: [[0, 4], ...flip], full: 1200 });
  await expect.poll(() => heads(p)).toEqual([['held', 0], ['held', 0]]);
});
for (const [name, back, x] of [['', false, 300], ['-left', true, 450], ['-corner', false, 660]] as const) test(`超必殺：${name || '面向右'}`, async ({ page: p }) => {
  await open(p); const b = back ? x - 84 : x + 84;
  await play(p, x, b, [...QCF, [R, 2], ...QCF, [R | HP, 1]], [[`sp1-a${name}`, at('ganzo_sp1', 6)], [`sp1-b${name}`, at('ganzo_sp1', 24)], [`sp1-c${name}`, at('ganzo_sp1', 58)], [`sp1-d${name}`, at('ganzo_sp1', 82)], [`sp1-e${name}`, at('ganzo_sp1', 97)]], { meter: 100 }); await expect.poll(() => hp(p), { timeout: 20_000 }).toBe(710); await settled(p);
  await play(p, x, b, [...QCB, [L, 2], ...QCB, [L | HP, 1]], [[`sp2-a${name}`, at('ganzo_sp2', 8)], ...[6, 18, 36, 50, 71, 94, 110, 126, 142, 161, 186].map((t, i): [string, string] => [`sp2-b${i}${name}`, at('ganzo_sp2_rush', t)])], { meter: 300 }); await expect.poll(() => hp(p), { timeout: 20_000 }).toBe(520); await settled(p);
});
test('岩壁反跳、精準彈刀與招式表', async ({ page: p }) => {
  await open(p); await play(p, 40, 300, [[U | L, 3], [L, 12], [0, 1], [U | R, 2], [0, 30]], [['wall', 's.f[0].wallT > 2 && s.f[0].state === "air"']]); await settled(p);
  await play(p, 200, 420, [[R | LP | MP, 1]], [['parry', at('ganzo_parry', 6)]]); await settled(p);
  await get(p, '(b.pause(), 1)'); for (const n of [0, 1]) { await get(p, `(b.showMoves(0, ${n}), 1)`); await p.waitForTimeout(150); await p.screenshot({ path: `docs/screenshots/ganzo-moves-${n + 1}.png` }); if (!n) for (const t of ['熔鐵狂輪', '泰山震落', '煉獄吐息', '鍛影分身', '爆爐重摔', '鎖鏈破城鎚', '熔爐爆氣', '炎獄霸王鎚', '天崩熔界']) await expect(p.locator('body')).toContainText(t); else await expect(p.locator('body')).toContainText('岩壁反跳'); }
});
