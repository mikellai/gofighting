import { describe, expect, it } from 'vitest';
import { CpuPlayer } from '../../src/ai/cpu';
import { createMatch, resetRound, step } from '../../src/core/sim';
import { FixedStepper } from '../../src/core/stepper';
import { ATTACK_BUTTONS, Btn, type CharId, type MatchState, type SimEvent } from '../../src/core/types';
import { LUNA_DAMAGE } from '../../src/data/luna';
import { CHARS, CHAR_IDS, moveOf } from '../../src/data/moves';
import { SimplePad } from '../../src/input/simple';
import victor6 from './fixtures/victor6.json';
import { sixBaseline } from './legacykit';
import { Ring } from './kenjikit';
import { D, LunaRing } from './lunakit';

const M = CHARS.luna.moves, SIDES = [false, true], V = ['l', 'm', 'h', 'ex'] as const, sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);
const dmg = (r: Ring): number[] => r.hits().map((h) => h.damage), denied = (r: Ring): string[] => r.ev.flatMap((e) => (e.type === 'deny' ? [e.reason] : []));
const ring = (gap = 45, o: ConstructorParameters<typeof Ring>[2] = {}): LunaRing => new LunaRing('diego', gap, { meter: 300, ...o }).free0();

describe('VICTOR 不受影響', () => { it('資料、電腦設定、全部招式的左右攻防與對戰紀錄和 LUNA 改版前逐位元相同', () => { expect(JSON.parse(JSON.stringify(sixBaseline('victor')))).toEqual(victor6); }, 60_000); });

describe('普通技與方向技', () => {
  it('基本數值：950 HP、走速與前衝倍率；六鍵站蹲空共 18 種都打得到', () => {
    expect([ring().a.hp, CHARS.luna.dashRate]).toEqual([950, 1.3]);
    for (const left of SIDES) for (const b of ATTACK_BUTTONS) for (const p of ['5', '2', 'j']) {
      const r = ring(p === 'j' ? 100 : 45, { left }); if (p === 'j') r.dir(9, 2).until((q) => q.a.state === 'air' && q.a.vy > 0 && q.a.y > -62); r.dir(p === '2' ? 2 : 5, 1, b).wait(50);
      expect(r.moves(), p + b).toEqual([p + b]); expect(dmg(r), `${p}${b} ${left}`).toEqual([LUNA_DAMAGE[b]]);
    }
  });
  it('6+HP、4+MP、6+MK 出方向技；同方向其他鍵仍是普通技；反手截擊可對空', () => {
    for (const left of SIDES) { for (const [d, b, id, n] of [[6, 'HP', 'luna_elbow', 90], [4, 'MP', 'luna_backfist', 65], [6, 'MK', 'luna_knee', 75]] as const) { const r = ring(50, { left }); r.dir(d, 1, b).wait(60); expect([r.moves(), dmg(r)]).toEqual([[id], [n]]); } const r = ring(50, { left }); r.dir(6, 1, 'MP').wait(40); expect(r.moves()).toEqual(['5MP']); }
    const r = ring(44); Object.assign(r.b, { state: 'air', y: -60, vy: 0.5, vx: 0 }); r.dir(4, 1, 'MP').wait(20); expect(dmg(r)).toEqual([65]);
  });
});

describe('特殊技', () => {
  it.each(V.flatMap((v, i) => [['s1', v, [70, 100, 130, 160][i], [1, 1, 2, 3][i]], ['s2', v, [80, 110, 140, 175][i], [1, 2, 2, 3][i]], ['s3', v, [65, 90, 115, 145][i], 1]] as const))('%s_%s：總傷 %i、%i 段', (id, v, total, n) => {
    for (const left of SIDES) { const r = ring(50, { left }); r.use(`luna_${id}_${v}`).wait(120); expect([sum(dmg(r)), dmg(r).length]).toEqual([total, n]); expect(r.chained).toBe(true); expect(r.a.meter).toBe(v === 'ex' ? 250 : 300); expect(r.a.state).toBe('idle'); }
  });
  it('EX 剛好 50 氣可用；不足時不出招並提示', () => { const a = ring(300, { meter: 50 }).use('luna_s3_ex').wait(60); expect([a.moves(), a.a.meter]).toEqual([['luna_s3_ex'], 0]); const b = ring(300, { meter: 49 }).use('luna_s3_ex').wait(60); expect(denied(b)).toEqual(['meter']); expect(b.moves().some((m) => m.startsWith('luna_s3'))).toBe(false); });
  it('普通跳躍不會誤出升龍踢；升龍踢落空有落地硬直', () => { const r = ring(300).dir(9, 3).wait(60); expect(r.moves()).toEqual([]); const q = ring(300).use('luna_s2_h'); q.until((x) => x.a.y < 0).until((x) => x.a.y === 0); expect(q.a.state).toBe('attack'); let n = 0; while (q.a.state === 'attack') { q.tick(); n++; } expect(n).toBeGreaterThanOrEqual(13); });
  it('S3：突進免疫期間飛行物穿過且不消失；出拳後就會被打中', () => {
    const go = (at: number): { hit: boolean; alive: boolean } => { const r = new LunaRing('rin', 330, { meter: 300 }).free0(); r.b.meter = 300; r.ev = []; const P = [[2], [3], [6, 'MP']] as const; let fired = -1; for (let i = 0; i < 160; i++) { const k = P[i]; let mine = 0; const q = r.s.shots[0]; if (q && fired < 0 && (q.x - r.a.x) * r.a.facing < at) fired = 0; if (fired >= 0 && fired < 3) { mine = D([2, 1, 4][fired], r.a.facing, ...(fired === 2 ? (['HP'] as const) : [])); fired++; } r.ev.push(...step(r.s, mine, k ? D(k[0], r.b.facing, ...(k[1] ? [k[1]] : [])) : 0).events); if (q && (q.x - r.a.x) * r.a.facing < -60) return { hit: r.a.hp < 950, alive: r.s.shots.length > 0 }; } return { hit: r.a.hp < 950, alive: false }; };
    const all = Array.from({ length: 24 }, (_, i) => go(40 + i * 6)); expect(all.some((x) => !x.hit && x.alive)).toBe(true); expect(all.some((x) => x.hit)).toBe(true);
  });
  it('S3 免疫期間仍會被拳腳打中', () => { const r = ring(70).use('luna_s3_h').until((q) => q.a.moveT === 6); r.b.buffer = { button: 'LP', ttl: 5, crouch: false }; r.b.x = r.a.x + 50 * r.a.facing; r.wait(8); expect(r.a.hp).toBeLessThan(950); });
});

describe('S4 月刃俯衝', () => {
  it.each(V)('%s：依設定角度直線俯衝，命中並落地收招', (v) => {
    const i = V.indexOf(v), want = [65, 45, 30, 45][i];
    for (const left of SIDES) { const r = ring(420, { left }).dive(v).until((q) => q.a.moveT === 7); const [x, y] = [r.a.x, r.a.y]; r.wait(2); expect(Math.round((Math.atan2(r.a.y - y, Math.abs(r.a.x - x)) * 180) / Math.PI)).toBeCloseTo(want, -0.5); r.until((q) => q.a.move === `luna_s4l_${v}`); expect(r.a.y).toBe(0); r.free(); }
    let hit = 0; for (const gap of [70, 100, 130, 160]) { const r = ring(gap).dive(v).wait(70); if (sum(dmg(r)) === [60, 85, 110, 145][i]) hit++; } expect(hit).toBeGreaterThan(0);
  });
  it('地面不能用；太低不能用；每次跳躍一次', () => {
    const g = ring(300).use('luna_s4_m').wait(40); expect(g.moves().some((m) => m.startsWith('luna_s4'))).toBe(false);
    const low = ring(300).dir(8, 2).until((q) => q.a.state === 'air' && q.a.y < -6 && q.a.y > -30); low.use('luna_s4_m'); expect(low.a.move?.startsWith('luna_s4') ?? false).toBe(low.a.y < -40 && false);
    const r = ring(420).dive('m').use('luna_s4_m').wait(80); expect(r.moves().filter((m) => /^luna_s4_/.test(m))).toHaveLength(1);
  });
});

describe('S5 幻月空襲', () => {
  it('不按分支：沒有攻擊判定，安全落地；翻轉前按鍵不觸發', () => { for (const v of V) { const r = ring(60).raid(null, v); r.free(); expect(r.hits()).toEqual([]); expect(r.a.y).toBe(0); } const e = ring(200).use('luna_s5_m').until((q) => q.a.moveT === 12); e.dir(5, 1, 'MK').wait(3); expect(e.a.move).toBe('luna_s5_m'); });
  it('下劈破蹲防、被站防；滑踢破站防、被蹲防', () => {
    for (const left of SIDES) for (const [b, pose, hit] of [['kick', 'crouch', true], ['kick', 'stand', false], ['low', 'stand', true], ['low', 'crouch', false]] as const) { const r = new LunaRing('diego', 110, { left, wall: true }).block(pose); r.raid(b).wait(90); expect([b, pose, r.hits().length > 0, r.count('block') > 0]).toEqual([b, pose, hit, !hit]); }
  });
  it('投摔抓得到站防、蹲防的對手，超距落空，起身無敵抓不到；只扣一次氣', () => {
    for (const left of SIDES) for (const pose of ['stand', 'crouch'] as const) { const r = new LunaRing('nagi', 90, { left, wall: true }).block(pose); r.raid('grab').wait(120); expect(sum(dmg(r)) || 1000 - r.b.hp).toBe(150); expect([r.a.y, r.b.y, r.a.state]).toEqual([0, 0, 'idle']); }
    const far = ring(330).raid('grab').wait(100); expect(far.b.hp).toBe(1050);
    const up = ring(90).use('luna_s5_l').until((q) => q.a.moveT >= 24); up.dir(5, 1, 'HP'); for (let i = 0; i < 60; i++) { up.b.state = 'wakeup'; up.b.t = 0; up.tick(); } expect(up.b.hp).toBe(1050);
    const ex = ring(110).raid('kick', 'ex').wait(90); expect(ex.a.meter).toBe(250);
  });
  it('↓＋腳只出滑踢，不會同時出下劈', () => { const r = ring(110).raid('low').wait(90); expect(r.moves().filter((m) => m.startsWith('luna_s5a'))).toEqual([]); expect(r.moves().filter((m) => m.startsWith('luna_s5b')).length).toBeGreaterThan(0); });
});

describe('月影集中', () => {
  const hold = (n: number): LunaRing => ring(400).dir(2).dir(5).dir(2, 1, 'MP').dir(5, n - 1, 'MP').wait(40);
  it('按住 45 步完成、44 步不算；被打斷不完成；只存一層', () => {
    const done = [43, 44, 45, 46, 47].map((n) => hold(n).a.boost); expect(done[0]).toBe(false); expect(done[4]).toBe(true); expect(done.filter((x, i) => i && x !== done[i - 1])).toHaveLength(1);
    const r = ring(400).dir(2).dir(5).dir(2, 1, 'MP').dir(5, 20, 'MP'); r.a.state = 'hitstun'; r.a.stun = 10; r.a.move = null; r.dir(5, 40, 'MP'); expect(r.a.boost).toBe(false);
    const q = hold(50); q.dir(2).dir(5).dir(2, 1, 'MP').wait(5); expect(denied(q)).toEqual(['boost']); resetRound(q.s); expect(q.a.boost).toBe(false);
  });
  it.each(['s1', 's2', 's3', 's5'])('%s 一般版執行後消耗；EX 與起手被打斷都保留', (id) => {
    const r = ring(300, { boost: true }).use(`luna_${id}_m`).wait(80); expect(r.a.boost).toBe(false); const x = ring(300, { boost: true }).use(`luna_${id}_ex`).wait(80); expect(x.a.boost).toBe(true);
    const c = ring(300, { boost: true }).use(`luna_${id}_m`); c.a.state = 'hitstun'; c.a.stun = 10; c.a.move = null; c.wait(30); expect(c.a.boost).toBe(true);
  });
  it('S4 一般版消耗；超必殺不消耗；升龍踢傷害 1.15 倍', () => { expect(ring(420, { boost: true }).dive('m').wait(60).a.boost).toBe(false); expect(ring(300, { boost: true }).use('luna_sp1').wait(140).a.boost).toBe(true); expect(sum(dmg(ring(50, { boost: true }).use('luna_s2_h').wait(100)))).toBe(161); });
});

describe('超必殺', () => {
  it('銀月極速踢：七段 250，扣 100', () => { for (const left of SIDES) for (const gap of [50, 130]) { const r = ring(gap, { left }).use('luna_sp1').wait(160); expect([dmg(r).length, sum(dmg(r)), r.a.meter]).toEqual([7, 250, 200]); expect(r.chained).toBe(true); } });
  it('緋月破曉：首擊命中才演出，12 段 430、3.5～4 秒；被防或落空只收招', () => {
    for (const left of SIDES) for (const gap of [45, 120]) { const r = ring(gap, { left }).use('luna_sp2'), t = r.s.tick; r.until((q) => q.a.state === 'idle', 400); expect([dmg(r).length, sum(dmg(r)), r.count('lock'), r.a.meter]).toEqual([12, 430, 1, 0]); expect(r.s.tick - t).toBeGreaterThanOrEqual(200); expect(r.s.tick - t).toBeLessThanOrEqual(260); }
    const g = new LunaRing('diego', 80, { meter: 300 }).block('stand').use('luna_sp2').wait(140) as LunaRing; expect([g.count('lock'), g.hits().length, g.a.state, g.a.meter]).toEqual([0, 0, 'idle', 0]); const w = ring(360).use('luna_sp2').wait(140); expect([w.count('lock'), w.a.state]).toEqual([0, 'idle']);
  });
  it('中途 KO 或重置：解除鎖定、恢復行動與高度；牆角不出界', () => {
    for (const hp of [30, 150, 330]) { const r = ring(60); r.s.cfg.training = false; r.s.timer = 3600; r.b.hp = hp; r.use('luna_sp2').until((q) => q.b.hp === 0, 300); r.wait(260); expect([r.a.y, r.b.y]).toEqual([0, 0]); }
    const q = ring(60).use('luna_sp2').wait(150); resetRound(q.s); for (const f of q.s.f) expect([f.y, f.state, f.throwPose, f.move]).toEqual([0, 'idle', null, null]);
    for (const left of SIDES) for (const id of ['luna_sp2', 'luna_s5_h', 'luna_s1_h']) { const r = ring(60, { wall: true, left }).use(id); for (let i = 0; i < 260; i++) { r.tick(); for (const f of r.s.f) { expect(f.x).toBeGreaterThanOrEqual(14); expect(f.x).toBeLessThanOrEqual(754); expect(f.y).toBeLessThanOrEqual(0); } } }
  });
  it('簡易觸控：短按出銀月極速踢、長按出緋月破曉；指令輸入不受影響', () => {
    for (const [n, want] of [[6, 'luna_sp1'], [30, 'luna_sp2']] as const) { const p = new SimplePad(), r = ring(60); p.down(1, 'SP'); for (let i = 0; i < 50; i++) { if (i === n) p.end(1); r.tick(p.step()); } expect(r.moves()[0]).toBe(want); }
    for (const b of ['LP', 'MP', 'HP'] as const) { const r = ring(200).keys([2, 3, 6, 2, 3, 6], [b]).wait(5); expect(r.moves()[0]).toMatch(/^luna_s5_/); }
  });
});

describe('連段：真實輸入，對所有對手與左右兩側', () => {
  const COMBOS: [string, number, number, (r: LunaRing) => unknown, string[]][] = [
    ['輕拳→中拳→旋踢', 40, 0, (r) => r.btn('LP').cancel().btn('MP').until((q) => q.a.move === '5MP').cancel().use('luna_s1_m'), ['5LP', '5MP', 'luna_s1_m']],
    ['蹲輕腳→蹲中腳→突拳', 42, 0, (r) => r.btn('LK', 2).cancel().btn('MK', 2).until((q) => q.a.move === '2MK').cancel().use('luna_s3_l'), ['2LK', '2MK', 'luna_s3_l']],
    ['重拳→升龍踢', 42, 0, (r) => r.btn('HP').cancel().use('luna_s2_h'), ['5HP', 'luna_s2_h']],
    ['瞬步肘擊→銀月極速踢', 60, 100, (r) => r.dir(6, 1, 'HP').cancel().use('luna_sp1'), ['luna_elbow', 'luna_sp1']],
    ['中拳→緋月破曉', 42, 300, (r) => r.btn('MP').cancel().use('luna_sp2'), ['5MP', 'luna_sp2']],
  ];
  it.each(COMBOS)('%s', (_n, gap, meter, run, moves) => {
    for (const foe of CHAR_IDS) for (const left of SIDES) { const r = new LunaRing(foe, gap, { left, meter }); run(r); r.wait(260); expect(r.moves(), `${foe} ${left}`).toEqual(moves); expect(r.chained, `${foe} ${left} ${r.hits().map((h) => h.move)}`).toBe(true); expect(new Set(r.hits().map((h) => h.move.replace(/_rush$/, ''))).size).toBe(moves.length); }
  });
  it('空襲下劈命中後，落地接得到中拳', () => { const r = new LunaRing('diego', 110, {}).free0(); r.raid('kick').until((q) => q.hits().length > 0).free(); r.btn('MP').wait(20); expect(r.hits().map((h) => h.combo)).toEqual([1, 2]); });
});

describe('電腦與確定性', () => {
  it('電腦會用全部招式與三種分支；同種子結果相同', () => {
    const used: Record<string, number> = {}; let through = 0;
    const game = (b: CharId, g: number): string => { const s: MatchState = createMatch({ p1: 'luna', p2: b, training: false, infiniteMeter: false }), c = [new CpuPlayer(0, 'hard', g), new CpuPlayer(1, 'normal', g + 900)] as const;
      for (let i = 0; s.phase !== 'matchEnd' && i < 60_000; i++) { const ev: SimEvent[] = step(s, c[0].next(s), c[1].next(s)).events; for (const e of ev) if (e.type === 'moveStart' && e.who === 0) used[e.move] = (used[e.move] ?? 0) + 1; const f = s.f[0]; if (f.move?.startsWith('luna_s3') && f.moveT === 8 && s.shots.some((q) => q.owner === 1 && Math.abs(q.x - f.x) < 24)) through++; }
      return JSON.stringify([s.winner, s.tick, s.f.map((f) => [f.hp, f.x])]); };
    for (const b of CHAR_IDS) for (let g = 1; g <= 4; g++) game(b, g); expect(game('rin', 9)).toBe(game('rin', 9)); console.log('LUNA 電腦用招', used, '穿過飛行物', through);
    for (const id of ['luna_s1_m', 'luna_s2_h', 'luna_s3_m', 'luna_s4_m', 'luna_s5_m', 'luna_s5a', 'luna_s5b', 'luna_s5c', 'luna_ch', 'luna_sp1', 'luna_sp2', 'luna_elbow', 'luna_knee', 'luna_backfist']) expect(Object.keys(used)).toContain(id); expect((used.luna_s3_h ?? 0) + (used.luna_s3_ex ?? 0)).toBeGreaterThan(3); expect(through).toBeGreaterThan(0);
  }, 60_000);
  it('30／60／120 fps 的邏輯結果相同', () => { const run = (fps: number): string => { const s = createMatch({ p1: 'luna', p2: 'diego', training: true, infiniteMeter: false }); let n = 0; const st = new FixedStepper(), one = (): void => { step(s, n === 30 ? Btn.S5 | Btn.MP : n === 56 ? Btn.MK : 0, 0); n++; }; for (let i = 0; i < 2 * fps; i++) for (let k = st.advance(1000 / fps); k > 0; k--) one(); while (n < 130) one(); return JSON.stringify(s); }; expect(run(30)).toBe(run(60)); expect(run(120)).toBe(run(60)); });
  it('招式框都在資料裡，強化版與一般版的編號成對', () => { for (const id of Object.keys(M)) if (id.endsWith('+')) expect(M[id.slice(0, -1)], id).toBeDefined(); expect(moveOf('luna', 'luna_super').id).toBe('luna_sp1'); });
});
