import { describe, expect, it } from 'vitest';
import { CpuPlayer } from '../../src/ai/cpu';
import { TrainingDummy } from '../../src/ai/dummy';
import { createMatch, resetRound, step } from '../../src/core/sim';
import { FixedStepper } from '../../src/core/stepper';
import { ATTACK_BUTTONS, Btn, type CharId, type MatchState, type SimEvent } from '../../src/core/types';
import { CHARS, CHAR_IDS, moveOf, totalTicks } from '../../src/data/moves';
import { SONIC_SPEED, VICTOR_DAMAGE } from '../../src/data/victor';
import rex6 from './fixtures/rex6.json';
import { Ring } from './kenjikit';
import { sixBaseline } from './legacykit';
import { D, VicRing } from './victorkit';

const M = CHARS.victor.moves, SIDES = [false, true], V = ['l', 'm', 'h', 'ex'] as const, sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);
const key = (v: string, k: 'P' | 'K'): (keyof typeof Btn)[] => (v === 'ex' ? [`L${k}`, `M${k}`] : [`${v.toUpperCase()}${k}`]) as (keyof typeof Btn)[];
const far = (o: ConstructorParameters<typeof Ring>[2] = {}, gap = 300): VicRing => { const r = new VicRing('diego', gap, { meter: 300, ...o }); r.guard = 'never'; return r; };
const dmg = (r: Ring): number[] => r.hits().map((h) => h.damage), denied = (r: Ring): string[] => r.ev.flatMap((e) => (e.type === 'deny' ? [e.reason] : []));

describe('REX 不受影響', () => { it('資料、電腦設定、全部招式的左右攻防與對戰紀錄和 VICTOR 改版前逐位元相同', () => { expect(JSON.parse(JSON.stringify(sixBaseline('rex')))).toEqual(rex6); }, 60_000); });

describe('普通技與方向技', () => {
  it.each((['5', '2', 'j'] as const).flatMap((p) => ATTACK_BUTTONS.map((b) => [p + b, p, b] as const)))('%s：招式、判定與傷害，只命中一次', (id, p, b) => {
    for (const left of SIDES) {
      const r = new VicRing('diego', p === 'j' ? 112 : 45, { left }); r.guard = 'never';
      if (p === 'j') { r.dir(9).until((q) => q.a.state === 'air' && q.a.vy > 0 && q.a.y > -50).btn(b); } else r.keys([p === '2' ? 2 : 5], [b]);
      r.until((q) => q.hits().length > 0, 40).wait(40); expect(r.moves()).toEqual([id]); expect(r.hits()).toHaveLength(1); expect(r.hits()[0]).toMatchObject({ move: id, damage: VICTOR_DAMAGE[b] });
    }
    expect(M[id].guard).toBe(p === 'j' ? 'overhead' : p === '2' && b[1] === 'K' ? 'low' : 'mid');
  });
  it('傷害為 30／55／100／35／70／105；輕拳＋輕腳在地面仍是摔技', () => {
    expect((['LP', 'MP', 'HP', 'LK', 'MK', 'HK'] as const).map((b) => VICTOR_DAMAGE[b])).toEqual([30, 55, 100, 35, 70, 105]);
    const r = new VicRing('diego', 45); r.guard = 'never'; r.keys([5], ['LP', 'LK']).wait(90); expect(r.count('slam')).toBe(1);
  });
  it('突進拳前進 12%、飛膝 15%、迴旋踢大幅擊退', () => {
    for (const left of SIDES) {
      const go = (d: number, b: keyof typeof Btn): number => { const r = far({ left }); const x = r.a.x; r.dir(d, 1, b).wait(50); return Math.abs(r.a.x - x); };
      expect(go(6, 'HP')).toBeCloseTo(58, 0); expect(go(6, 'MK')).toBeCloseTo(72, 0); expect(go(4, 'HK')).toBeLessThan(2);
      for (const [d, b, id, n] of [[6, 'HP', 'victor_strike', 105], [6, 'MK', 'victor_knee', 75], [4, 'HK', 'victor_reverse', 110]] as const) { const r = new VicRing('diego', 60, { left }); r.dir(d, 1, b).wait(60); expect([r.moves(), dmg(r)]).toEqual([[id], [n]]); }
    }
    const push = (d: number): number => { const r = new VicRing('diego', 55); r.guard = 'never'; const x = r.b.x; r.dir(d, 1, 'HK').wait(70); return r.b.x - x; }; expect(push(4)).toBeGreaterThan(push(5) * 1.5);
  });
  it('飛膝命中可接輕拳或中拳', () => { for (const left of SIDES) for (const b of ['LP', 'MP'] as const) { const r = new VicRing('diego', 90, { left }); r.dir(6, 1, 'MK').cancel().btn(b).wait(40); expect(r.moves()).toEqual(['victor_knee', `5${b}`]); expect(r.chained).toBe(true); } });
});

describe('方向蓄力', () => {
  const s1 = (n: number, o: { away?: number; d?: number; left?: boolean } = {}): string[] => { const r = far({ left: o.left }); r.hold(n, o.d ?? 4); if (o.away) r.dir(5, o.away); return r.end([6], ['MP']).wait(3).moves(); };
  const s2 = (n: number, d = 2, left = false): string[] => far({ left }).hold(n, d).end([8], ['HK']).wait(8).moves();
  const sp1 = (n: number): string[] => far().hold(n, 4).end([6, 4, 6], ['HP']).wait(3).moves(), sp2 = (n: number): string[] => far().hold(n, 1).end([3, 1, 9], ['HK']).wait(3).moves();
  it('門檻：音速裂空波與翻月踢 45 步、超必殺 60 步，差一步就不成立', () => {
    for (const left of SIDES) { expect(s1(44, { left })).toEqual(['5MP']); expect(s1(45, { left })).toEqual(['victor_s1_m']); expect(s2(44, 2, left)).not.toContain('victor_s2_h'); expect(s2(45, 2, left)).toEqual(['victor_s2_h']); }
    expect(sp1(59)).not.toContain('victor_sp1'); expect(sp1(60)).toEqual(['victor_sp1']); expect(sp2(59)).not.toContain('victor_sp2'); expect(sp2(60)).toEqual(['victor_sp2']);
  });
  it('後方三個方向、下方三個方向各自有效；左下同時累積兩種；超必殺二只認左下', () => {
    for (const d of [1, 4]) expect(s1(45, { d }), `${d}`).toEqual(['victor_s1_m']); expect(s1(45, { d: 2 })).toEqual(['5MP']);
    for (const d of [1, 2, 3]) expect(s2(45, d), `${d}`).toEqual(['victor_s2_h']); expect(s2(45, 4)).not.toContain('victor_s2_h');
    expect(far().hold(70, 2).end([3, 1, 9], ['HK']).wait(3).moves()).not.toContain('victor_sp2');
    for (const [dir, b, id] of [[6, 'LP', 'victor_s1_l'], [8, 'HK', 'victor_s2_h']] as const) { const r = far().hold(45, 1); expect([r.a.sonic!.n.back, r.a.sonic!.n.down]).toEqual([45, 45]); expect(r.end([dir], [b]).wait(3).moves()).toEqual([id]); }
  });
  it('離開後保留 6 步、不再增加；第 7 步失效；沒蓄滿就離開則立即中斷', () => {
    expect(s1(45, { away: 5 })).toEqual(['victor_s1_m']); expect(s1(45, { away: 6 })).toEqual(['5MP']);
    const r = far().hold(45, 4).dir(5, 6); expect(r.a.sonic!.n.back).toBe(45); r.dir(5); expect(r.a.sonic!.n.back).toBe(0);
    expect(far().hold(44, 4).dir(5).hold(1, 4).end([6], ['MP']).wait(3).moves()).toEqual(['5MP']);
  });
  it('超必殺的後續方向須在 15 步內依序完成；錯序失效；停在同方向不重複計', () => {
    const go = (...seq: [number, number][]): string[] => { const r = far().hold(60, 4); for (const [d, n] of seq) r.dir(d, n); return r.dir(6, 1, 'HP').wait(3).moves(); };
    expect(go([6, 5], [4, 5])).toEqual(['victor_sp1']); expect(go([6, 9], [4, 9])).not.toContain('victor_sp1'); expect(go([6, 2], [8, 1], [4, 2])).not.toContain('victor_sp1'); expect(go([6, 8])).not.toContain('victor_sp1');
    expect(far().hold(60, 1).dir(2).dir(3, 2).dir(2).dir(1, 2).dir(4).end([9], ['HK']).wait(3).moves()).not.toContain('victor_sp2'); expect(far().hold(60, 1).dir(2).dir(3, 2).dir(2).dir(1, 2).end([9], ['HK']).wait(3).moves()).toEqual(['victor_sp2']);
  });
  it('用過就清除：同一次蓄力不能連發；超必殺二清掉三種', () => {
    const r = far().hold(60, 1).end([6], ['MP']); expect(r.a.sonic!.n).toMatchObject({ back: 0, diag: 0 }); r.wait(6).until((q) => q.s.shots.length === 0 && q.a.state === 'idle', 300); expect(r.end([6], ['MP']).wait(12).moves()).toEqual(['victor_s1_m', '5MP']);
    const q = far().hold(60, 1).end([3, 1, 9], ['HK']); expect(q.a.sonic!.n).toEqual({ back: 0, down: 0, diag: 0 }); expect(q.a.sonic!.seq).toEqual({});
  });
  it('出招、受擊期間可以繼續蓄；換邊清掉水平與左下，按住的下保留且同一步不重算', () => {
    const r = far().hold(20, 1).dir(1, 1, 'LP').hold(24, 1); expect(r.moves()).toEqual(['2LP']); expect(r.a.sonic!.n.back).toBe(45);
    const h = new VicRing('diego', 45); h.a.state = 'hitstun'; h.a.stun = 60; expect(h.hold(45, 1).a.sonic!.n.back).toBe(45);
    const c = far().hold(50, 1); const x = c.a.x; c.a.x = c.b.x; c.b.x = x; c.tick(D(3, -1)); expect(c.a.facing).toBe(-1); expect([c.a.sonic!.n.back, c.a.sonic!.n.diag]).toEqual([0, 0]); expect(c.a.sonic!.n.down).toBeGreaterThanOrEqual(50);
  });
  it('回合重置全部清除；沒有蓄力技的角色沒有這份狀態', () => {
    const r = far().hold(60, 1); r.a.boost = true; resetRound(r.s); expect(r.s.f[0].sonic!.n).toEqual({ back: 0, down: 0, diag: 0 }); expect([r.s.f[0].boost, r.s.shots]).toEqual([false, []]);
    for (const c of CHAR_IDS) expect(createMatch({ p1: c, p2: 'diego', training: true, infiniteMeter: false }).f[0].sonic !== null, c).toBe(c === 'victor' || c === 'diego');
  });
  it('畫面 30／60／120 FPS 結果完全相同；暫停時不累積', () => {
    const run = (fps: number): string => { const s = createMatch({ p1: 'victor', p2: 'diego', training: true, infiniteMeter: false }); let n = 0; const st = new FixedStepper(), one = (): void => { step(s, n < 45 ? D(1, 1) : n === 45 ? D(6, 1, 'MP') : 0, 0); n++; }; for (let i = 0; i < 2 * fps; i++) for (let k = st.advance(1000 / fps); k > 0; k--) one(); expect(n).toBeGreaterThan(115); while (n < 125) one(); return JSON.stringify(s.f.map((f) => [f.hp, f.x, f.move])); };
    expect(run(30)).toBe(run(60)); expect(run(120)).toBe(run(60));
  });
});

describe('優先序、EX 與能量', () => {
  it('前＋重拳：蓄滿出音速裂空波，沒蓄滿出突進拳', () => { for (const left of SIDES) { expect(far({ left }).hold(45, 1).end([6], ['HP']).wait(3).moves()).toEqual(['victor_s1_h']); expect(far({ left }).hold(30, 1).end([6], ['HP']).wait(3).moves()).toEqual(['victor_strike']); } });
  it('往上收尾優先於跳躍；按鍵晚三步到也成立；沒有有效指令時照常起跳', () => {
    for (const d of [7, 8, 9]) { const r = far().hold(45, 2).end([d], ['MK']).wait(20); expect(r.moves()).toEqual(['victor_s2_m']); }
    const late = far().hold(45, 2).dir(8, 3).dir(8, 1, 'MK').wait(10); expect(late.moves()).toEqual(['victor_s2_m']); expect(late.a.state).toBe('attack');
    const j = far().dir(8, 2).wait(8); expect([j.a.state, j.moves()]).toEqual(['air', []]); expect(far().hold(45, 2).dir(8, 2).wait(7).a.state).toBe('air');
  });
  it('同類兩鍵同按為 EX（差 2 步內也算），扣 50；不足時不出招、不降級', () => {
    for (const [d, id, k] of [[6, 's1', 'P'], [8, 's2', 'K']] as const) {
      const r = far({ meter: 50, noGain: true }).hold(45, 1).end([d], key('ex', k)).wait(4); expect(r.moves()).toEqual([`victor_${id}_ex`]); expect(r.a.meter).toBe(0);
      const late = far({ meter: 50 }).hold(45, 1).dir(d, 1, key('ex', k)[0]).dir(d, 2, ...key('ex', k)).wait(4); expect(late.moves()).toEqual([`victor_${id}_ex`]);
      const p = far({ meter: 49 }).hold(45, 1).end([d], key('ex', k)).wait(10); expect(p.moves()).toEqual([]); expect(denied(p)).toEqual(['meter']); expect(p.a.meter).toBe(49);
    }
    expect(far({ meter: 300 }).keys([2, 1, 4], ['LP', 'MP']).wait(6).moves()).toEqual(['victor_s3']);
  });
  it('超必殺扣 100／300，只扣一次；不足時不出招', () => {
    for (const [d, seq, b, id, cost] of [[4, [6, 4, 6], 'HP', 'victor_sp1', 100], [1, [3, 1, 9], 'HK', 'victor_sp2', 300]] as const) {
      const r = far({ meter: cost, noGain: true }).hold(60, d).end(seq, [b]).wait(60); expect(r.moves()).toEqual([id]); expect(r.a.meter).toBe(0);
      const p = far({ meter: cost - 1 }).hold(60, d).end(seq, [b]).wait(6); expect(p.moves()).not.toContain(id); expect(denied(p)).toContain('meter');
    }
  });
  it('觸控捷徑：蓄滿才出招，不足時只提示；刃盾與超載不需要蓄力', () => {
    for (const [cut, b, id, n] of [['S1', 'MP', 'victor_s1_m', 45], ['S2', 'MK', 'victor_s2_m', 45], ['SP', 'LP', 'victor_sp1', 60], ['SP', 'LK', 'victor_sp2', 60]] as const) {
      const r = far().hold(n, 1).dir(1, 1, cut, b).wait(5); expect(r.moves(), id).toEqual([id]); const p = far().hold(n - 2, 1).dir(1, 1, cut, b).wait(5); expect(p.moves(), id).toEqual([]); expect(denied(p)).toEqual(['charge']);
    }
    expect(far().dir(5, 1, 'S3', 'MP').wait(5).moves()).toEqual(['victor_s3']); expect(far().dir(5, 5, 'CH', 'MP').moves()).toEqual(['victor_ch']); expect(far().dir(5, 1, 'S4', 'MP').wait(4).moves()).toEqual(['5MP']);
  });
  it('舊四招的指令與編號不會同時生效；舊編號可查到新招', () => {
    for (const k of ['special1', 'special2', 'special3', 'super']) { expect(M[`victor_${k}`]).toBeUndefined(); expect(M[moveOf('victor', `victor_${k}`).id]).toBeDefined(); }
    for (const [dirs, b, want] of [[[2, 3, 6], 'HP', 'victor_strike'], [[2, 3, 6], 'HK', '5HK'], [[2, 1, 4], 'HP', 'victor_s3']] as const) expect(far().keys(dirs, [b], 2).wait(6).moves()).toEqual([want]);
  });
});

describe('特殊技', () => {
  it.each(V)('%s 音速裂空波：傷害、段數與速度', (v) => {
    const i = V.indexOf(v), m = M[`victor_s1_${v}`]; expect([m.startup, sum(m.hits.map((h) => h.damage)), m.hits.length]).toEqual([[12, 12, 12, 9][i], [60, 65, 70, 120][i], v === 'ex' ? 2 : 1]); expect(m.pulse!.speed).toBeCloseTo(SONIC_SPEED * [0.7, 1, 1.35, 1.6][i], 2);
    for (const left of SIDES) { const r = new VicRing('diego', 120, { meter: 300, left }); r.use(m.id).wait(120); expect(sum(dmg(r))).toBe([60, 65, 70, 120][i]); expect(r.chained).toBe(true); }
  });
  it.each(V)('%s 閃光翻月踢：1～4 段，落空有落地硬直；只有 EX 起手無敵 5 步', (v) => {
    const i = V.indexOf(v), m = M[`victor_s2_${v}`]; expect([m.hits.length, sum(m.hits.map((h) => h.damage)), m.invuln ?? 0]).toEqual([i + 1, [90, 120, 150, 185][i], v === 'ex' ? 5 : 0]);
    for (const left of SIDES) { const r = new VicRing('diego', 60, { meter: 300, left }); r.use(m.id).wait(150); expect(sum(dmg(r))).toBe([90, 120, 150, 185][i]); expect(r.chained).toBe(true); }
    const w = far().hold(45, 2).end([8], key(v, 'K')).until((q) => q.a.y < 0).until((q) => q.a.y === 0); let n = 0; while (w.a.state === 'attack') { expect(w.a.y).toBe(0); w.tick(); n++; } expect(n).toBeGreaterThanOrEqual(13);
  });
  it('真空刃盾：前方 1.2 身寬、存在 90 步、同時一面；碰到對手一段 50；擋一枚氣彈', () => {
    for (const left of SIDES) {
      const r = far({ left }).use('victor_s3').until((q) => q.s.shots.length === 1); const x = r.s.shots[0].x; expect(Math.abs(x - r.a.x)).toBeCloseTo(53, 0); let n = 1; while (r.tick(), r.s.shots.length) { expect(r.s.shots[0].x).toBe(x); n++; } expect(n).toBe(90);
      const t = far({ left }).use('victor_s3').until((q) => q.s.shots.length === 1).free(); t.use('victor_s3').wait(12); expect(t.moves()).toEqual(['victor_s3']); expect(denied(t)).toEqual(['shot']);
      const h = new VicRing('diego', 52, { left }); h.use('victor_s3').wait(40); expect(dmg(h)).toEqual([50]); expect(h.s.shots).toEqual([]);
      const g = new VicRing('kenji', 300, { left }); g.use('victor_s3').until((q) => q.s.shots.length === 1); g.s.shots.push({ ...g.s.shots[0], owner: 1, x: g.b.x, y: -88, dir: g.b.facing, origin: g.b.x, age: 2, kind: 'pulse', move: 'kenji_s1_m', atk: 99 }); g.until((q) => q.count('clash') === 1, 90); expect(g.s.shots).toEqual([]); expect(g.a.hp).toBe(1000);
    }
  });
  it('音速超載：按住 60 步完成，中途放開不儲存；滿層不可再蓄；不耗氣', () => {
    const r = far({ noGain: true }).use('victor_ch', 75).wait(3); expect([r.a.boost, r.a.meter, r.a.state]).toEqual([true, 300, 'idle']); const p = far().use('victor_ch', 50).wait(20); expect([p.a.boost, p.a.state]).toEqual([false, 'idle']);
    r.use('victor_ch', 5).wait(3); expect(r.moves()).toEqual(['victor_ch']); expect(denied(r)).toEqual(['boost']);
  });
  it('超載在生效那一步才消耗：之前被打斷仍保留；EX 與超必殺不消耗', () => {
    for (const [id, want, n] of [['victor_s1_m', 78, 2], ['victor_s2_m', 138, 2]] as const) { const r = new VicRing('diego', 60, { boost: true }); r.use(id).wait(120); expect([sum(dmg(r)), r.hits().length, r.a.boost]).toEqual([want, n, false]); }
    const s3 = far({ boost: true }).use('victor_s3').until((q) => q.s.shots.length === 1); expect(s3.a.boost).toBe(false); let n = 1; while (s3.tick(), s3.s.shots.length) n++; expect(n).toBe(150);
    const cut = far({ boost: true }).use('victor_s1_m').wait(6); expect(cut.a.boost).toBe(true); cut.a.state = 'hitstun'; cut.a.stun = 10; cut.a.move = null; expect(cut.wait(30).a.boost).toBe(true);
    for (const id of ['victor_s1_ex', 'victor_s2_ex', 'victor_sp1']) { const r = far({ boost: true }).use(id).wait(60); expect(r.a.boost, id).toBe(true); expect(r.a.meter, id).toBeLessThan(300); }
    expect(M['victor_s2_m+'].hits.at(-1)!.launch![1]).toBeLessThan(M.victor_s2_m.hits.at(-1)!.launch![1]);
  });
});

describe('十字音爆波：融合', () => {
  const wall = (o: { left?: boolean; boost?: boolean; gap?: number } = {}): VicRing => far({ ...o }, o.gap ?? 220).use('victor_s3').until((q) => q.s.shots.length === 1);
  it.each(V)('%s：放盾後蹲防蓄滿，氣彈穿盾改寫成 S4；傷害與段數不疊加', (v) => {
    const i = V.indexOf(v);
    for (const left of SIDES) for (const boost of [false, true]) {
      if (boost && v === 'ex') continue;
      const r = wall({ left }); r.hold(48, 1); r.a.boost = boost; r.end([6], key(v, 'P')).until((q) => q.count('fuse') === 1, 60); const q = r.s.shots[0]; expect([r.s.shots.length, q.kind, q.move]).toEqual([1, 'cross', `victor_s4_${v}${boost ? '+' : ''}`]); expect(M[q.move].pulse!.speed).toBe(M[`victor_s1_${v}`].pulse!.speed);
      r.wait(120); expect(sum(dmg(r))).toBe(boost ? [115, 132, 150][i] : [100, 115, 130, 175][i]); expect(r.hits()).toHaveLength([2, 2, 3, 4][i]); expect(r.chained).toBe(true);
    }
  });
  it('仍在收招時接上融合動作且總步數不變；已恢復行動時不搶動作', () => {
    const r = wall().hold(48, 1).end([6], ['MP']).until((q) => q.a.move === 'victor_s1_m'); let last = 0; while (r.a.state === 'attack') { last = r.a.moveT; r.tick(); } expect(r.count('fuse')).toBe(1); expect(last).toBe(totalTicks(M.victor_s1_m));
    const p = wall().hold(48, 1).end([6], ['MP']).until((q) => q.count('fuse') === 1); expect(p.a.move).toBe('victor_s4p_m');
    const f = wall(); f.s.shots[0].x = f.a.x + 130; f.hold(48, 1).end([6], ['HP']); f.until((q) => q.s.shots.some((s) => s.kind === 'sonic')); f.a.state = 'idle'; f.a.move = null; f.until((q) => q.count('fuse') === 1); expect(f.a.state).not.toBe('attack');
  });
  it('一般盾先放、超載後的氣彈穿過仍為 1.15 倍；強化盾本身不增傷', () => {
    const r = far({ boost: true }, 220).use('victor_s3').until((q) => q.s.shots.length === 1); expect(r.s.shots[0].move).toBe('victor_s3+'); r.hold(48, 1).end([6], ['MP']).wait(140); expect(sum(dmg(r))).toBe(115);
  });
  it('敵方的盾不能融合，會互相抵銷；鏡像對戰各自獨立', () => {
    const r = new VicRing('victor', 260); r.guard = 'never'; r.use('victor_s3').until((q) => q.s.shots.length === 1); r.s.shots.push({ ...r.s.shots[0], owner: 1, x: r.b.x - 53, dir: -1, atk: 77 }); r.hold(48, 1).end([6], ['MP']); r.wait(70);
    expect([r.count('fuse'), r.count('clash'), r.hits().length]).toEqual([1, 1, 0]); expect(r.b.hp).toBe(1000);
  });
  it('同一時刻接觸：先融合，再處理對手；已經命中過的氣彈不再融合', () => {
    const r = wall({ gap: 160 }); r.s.shots[0].x = r.b.x - 36; r.s.shots[0].atk = 500; r.hold(48, 1);
    if (r.s.shots.length === 0) { r.s.shots.push({ owner: 0, x: r.b.x - 60, y: 0, dir: 1, age: 20, travel: 0, origin: r.a.x, kind: 'shield', move: 'victor_s3', seg: 0, atk: 500 }); }
    r.end([6], ['HP']).wait(120); expect(r.count('fuse')).toBe(1); expect(sum(dmg(r))).toBe(130);
    const q = far({}, 120); q.hold(45, 1).end([6], ['LP', 'MP']).until((z) => z.hits().length === 1); q.s.shots.push({ owner: 0, x: q.s.shots[0].x + 4, y: 0, dir: 1, age: 20, travel: 0, origin: q.a.x, kind: 'shield', move: 'victor_s3', seg: 0, atk: 501 }); q.wait(40); expect(q.count('fuse')).toBe(0);
  });
  it('音速裂空波與十字音爆波共用名額；KO、重置後沒有殘留', () => {
    const r = far({}, 700).use('victor_s1_l').wait(6).until((q) => q.a.state === 'idle'); expect(r.s.shots).toHaveLength(1); r.hold(46, 1).end([6], ['MP']).wait(12); expect(r.s.shots.filter((q) => q.kind !== 'shield').length).toBeLessThanOrEqual(1); resetRound(r.s); expect(r.s.shots).toEqual([]);
  });
});

describe('空中摔', () => {
  const air = (gap: number, foeY: number, left = false): VicRing => { const r = new VicRing('diego', gap, { left }); r.guard = 'never'; r.dir(8, 2).until((q) => q.a.state === 'air' && q.a.y < -50); Object.assign(r.b, { state: 'air', y: foeY, vy: 0, vx: 0 }); return r; };
  it('雙方都在空中且夠近才抓得到；傷害 150，落地後雙方恢復', () => { for (const left of SIDES) { const r = air(45, -55, left); r.dir(5, 1, 'LP', 'LK').until((q) => q.count('grab') === 1, 12); const y = r.a.y; expect(y).toBeLessThan(-30); r.wait(33); expect(dmg(r)).toEqual([150]); r.until((q) => q.a.state === 'idle' && q.b.state === 'idle', 200); expect([r.a.y, r.b.y, r.b.throwPose]).toEqual([0, 0, null]); } });
  it('另一鍵晚兩步到也成立', () => { const r = air(45, -55); r.dir(5, 1, 'LP').dir(5, 1, 'LP', 'LK').wait(50); expect(r.moves()).toContain('victor_airthrow'); expect(dmg(r)).toContain(150); });
  it('對手在地面、太遠或受擊中都落空，不移動對手', () => {
    for (const set of [(r: VicRing) => Object.assign(r.b, { state: 'idle', y: 0 }), (r: VicRing) => { r.b.x += 90; }, (r: VicRing) => { r.b.state = 'airhit'; }]) { const r = air(45, -55); set(r); const x = r.b.x; r.dir(5, 1, 'LP', 'LK').until((q) => q.a.state === 'idle', 120); expect(r.count('grab')).toBe(0); expect(r.hits()).toEqual([]); expect(r.b.x).toBe(x); }
  });
  it('中途被打斷或重置會解除鎖定；牆角不出界', () => {
    const r = air(45, -55).dir(5, 1, 'LP', 'LK').until((q) => q.count('grab') === 1, 12); r.wait(8); r.a.state = 'hitstun'; r.a.stun = 20; r.a.move = null; r.wait(2); expect(r.b.state).not.toBe('thrown'); expect(r.b.throwPose).toBeNull(); r.wait(80); expect(r.hits()).toEqual([]);
    for (const left of SIDES) { const w = new VicRing('diego', 45, { wall: true, left }); w.guard = 'never'; w.dir(8, 2).until((q) => q.a.state === 'air' && q.a.y < -50); Object.assign(w.b, { state: 'air', y: -55, vy: 0, vx: 0 }); w.dir(5, 1, 'LP', 'LK'); for (let i = 0; i < 90; i++) { w.tick(); for (const f of w.s.f) { expect(f.x).toBeGreaterThanOrEqual(14); expect(f.x).toBeLessThanOrEqual(754); expect(f.y).toBeLessThanOrEqual(0); } } expect(dmg(w)).toEqual([150]); }
  });
});

describe('超必殺', () => {
  it('音爆颶風：中距離 8 段 250，只吸附打中的對手，全長約 2 秒', () => {
    for (const left of SIDES) for (const gap of [60, 130]) { const r = far({ left }, gap).hold(60, 1).end([6, 4, 6], ['MP']); const t = r.s.tick; r.until((q) => q.a.state === 'idle', 300); expect(dmg(r)).toEqual([28, 28, 28, 28, 28, 28, 28, 54]); expect(r.s.tick - t).toBeGreaterThanOrEqual(100); expect(r.s.tick - t).toBeLessThanOrEqual(135); }
    const w = far({}, 320).hold(60, 1); const x = w.b.x; w.end([6, 4, 6], ['MP']).wait(140); expect([w.hits().length, w.b.x]).toEqual([0, x]);
    const g = far({}, 90); g.hold(60, 1); g.guard = 'always'; g.end([6, 4, 6], ['MP']).wait(140); expect(g.hits()).toEqual([]); expect(g.count('block')).toBeGreaterThan(0);
  });
  it('天空破滅閃：首擊命中才演出，12 段 425，約 3～4 秒；被防或落空只收招', () => {
    for (const left of SIDES) for (const gap of [45, 120]) { const r = far({ left }, gap).hold(60, 1).end([3, 1, 9], ['HK']); const t = r.s.tick; r.until((q) => q.a.state === 'idle', 400); expect(r.hits()).toHaveLength(12); expect(sum(dmg(r))).toBe(425); expect(r.count('lock')).toBe(1); expect(r.s.tick - t).toBeGreaterThan(170); expect(r.s.tick - t).toBeLessThan(250); }
    const g = far({}, 90); g.hold(60, 1); g.guard = 'always'; g.end([3, 1, 9], ['HK']).wait(120); expect([g.count('lock'), g.hits().length, g.a.state]).toEqual([0, 0, 'idle']); const w = far({}, 300).hold(60, 1).end([3, 1, 9], ['HK']).wait(120); expect([w.count('lock'), w.a.state]).toEqual([0, 'idle']);
  });
  it('中途 KO 或重置：解除鎖定、恢復行動與高度；牆角不出界', () => {
    for (const hp of [30, 150, 330]) { const r = far({}, 60); r.s.cfg.training = false; r.s.timer = 3600; r.b.hp = hp; r.hold(60, 1).end([3, 1, 9], ['HK']).until((q) => q.b.hp === 0, 300); expect(r.b.hp).toBe(0); expect(r.s.shots).toEqual([]); }
    const q = far({}, 60).hold(60, 1).end([3, 1, 9], ['HK']).wait(110); resetRound(q.s); for (const f of q.s.f) expect([f.y, f.state, f.throwPose, f.move]).toEqual([0, 'idle', null, null]);
    for (const left of SIDES) { const r = far({ wall: true, left }, 60).hold(60, 1).end([3, 1, 9], ['HK']); for (let i = 0; i < 260; i++) { r.tick(); for (const f of r.s.f) { expect(f.x).toBeGreaterThanOrEqual(14); expect(f.x).toBeLessThanOrEqual(754); expect(f.y).toBeLessThanOrEqual(0); } } expect(sum(dmg(r))).toBe(425); }
  });
});

describe('連段：真實輸入，對十一位對手與左右兩側', () => {
  const COMBOS: [string, number, number, (r: VicRing) => unknown, string[]][] = [
    ['蹲輕腳→蹲中腳→音速裂空波', 45, 0, (r) => r.hold(45, 1).dir(1, 1, 'LK').until((q) => q.s.hitstop > 0, 60, D(1, r.a.facing)).dir(1, 1, 'MK').until((q) => q.a.move === '2MK' && q.s.hitstop > 0, 60, D(1, r.a.facing)).end([6], ['HP']), ['2LK', '2MK', 'victor_s1_h']],
    ['蹲中拳→閃光翻月踢', 40, 0, (r) => r.hold(45, 1).dir(1, 1, 'MP').until((q) => q.s.hitstop > 0, 60, D(1, r.a.facing)).end([9], ['HK']), ['2MP', 'victor_s2_h']],
    ['飛膝→中拳→真空刃盾', 90, 0, (r) => r.dir(6, 1, 'MK').cancel().btn('MP').until((q) => q.a.move === '5MP').cancel().use('victor_s3'), ['victor_knee', '5MP', 'victor_s3']],
    ['蹲中拳→天空破滅閃', 40, 300, (r) => r.hold(60, 1).dir(1, 1, 'MP').until((q) => q.s.hitstop > 0, 60, D(1, r.a.facing)).end([3, 1, 9], ['HK']), ['2MP', 'victor_sp2']],
  ];
  it.each(COMBOS)('%s', (_n, gap, meter, run, moves) => {
    for (const foe of CHAR_IDS) for (const left of SIDES) { const r = new VicRing(foe, gap, { left, meter }); run(r); r.wait(240); expect(r.moves(), `${foe} ${left}`).toEqual(moves); expect(r.chained, `${foe} ${left} ${r.hits().map((h) => h.move)}`).toBe(true); expect(new Set(r.hits().map((h) => h.move.replace(/_rush$/, ''))).size).toBe(moves.length); }
  });
});

describe('電腦、假人與確定性', () => {
  it('電腦會用全部招式，蓄力技一律真的蓄滿；同種子結果相同', () => {
    const used = new Set<string>(); let fuse = 0;
    const game = (b: CharId, g: number): string => { const s: MatchState = createMatch({ p1: 'victor', p2: b, training: false, infiniteMeter: false }), c = [new CpuPlayer(0, 'hard', g), new CpuPlayer(1, 'normal', g + 900)] as const; const back: number[] = [], down: number[] = [], top = (l: number[]): number => Math.max(...l.slice(-45));
      for (let i = 0; s.phase !== 'matchEnd' && i < 60_000; i++) { const q = s.f[0].sonic!; back.push(q.n.back); down.push(q.n.down); const ev: SimEvent[] = step(s, c[0].next(s), c[1].next(s)).events; for (const e of ev) { if (e.type === 'fuse') fuse++; if (e.type === 'moveStart' && e.who === 0) { used.add(e.move.replace(/\+$/, '')); if (/victor_s1_[lmh]$/.test(e.move)) expect(top(back)).toBeGreaterThanOrEqual(44); if (/victor_s2_[lmh]$/.test(e.move)) expect(top(down)).toBeGreaterThanOrEqual(44); } } }
      return JSON.stringify([s.winner, s.tick, s.f.map((f) => [f.hp, f.x])]); };
    for (const b of CHAR_IDS) for (let g = 1; g <= 4; g++) game(b, g); expect(game('rin', 9)).toBe(game('rin', 9));
    for (const id of ['victor_s1_l', 'victor_s1_m', 'victor_s1_h', 'victor_s2_h', 'victor_s3', 'victor_ch', 'victor_sp1', 'victor_sp2', 'victor_strike', 'victor_knee', 'victor_reverse']) expect([...used]).toContain(id); expect(fuse).toBeGreaterThan(10);
  }, 60_000);
  it('訓練假人的定時氣功波會先按住後方蓄力', () => { const s = createMatch({ p1: 'diego', p2: 'victor', training: true, infiniteMeter: false }), d = new TrainingDummy('shoot'); let n = 0; for (let i = 0; i < 600; i++) for (const e of step(s, 0, d.next(s, 1)).events) if (e.type === 'moveStart' && e.who === 1) { expect(e.move).toBe('victor_s1_m'); n++; } expect(n).toBeGreaterThan(0); });
});
