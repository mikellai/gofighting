import { describe, expect, it } from 'vitest';
import { ATTACK_BUTTONS, Btn, type CharId, type SimEvent } from '../../src/core/types';
import { CHARS, moveOf, RIN, totalTicks } from '../../src/data/moves';
import { RIN_DAMAGE } from '../../src/data/rin';
import { STAGE_MARGIN, STAGE_W } from '../../src/data/constants';
import { toMask } from '../../src/ai/cpu';
import { createMatch, step } from '../../src/core/sim';
import { FixedStepper } from '../../src/core/stepper';
import { sixBaseline } from './legacykit';
import kenji6 from './fixtures/kenji6.json';
import { Ring as Base } from './kenjikit';

class Ring extends Base { constructor(foe: CharId = 'rex', gap = 45, o: ConstructorParameters<typeof Base>[2] = {}) { super(foe, gap, { ...o, me: 'rin' }); } }
const M = RIN.moves, sum = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0), total = (id: string): number => sum(M[id].hits.map((h) => h.damage));
const D = (dir: number, ...b: (keyof typeof Btn)[]): number => b.reduce((m, x) => m | Btn[x], toMask({ dir }, 1));
const denies = (r: Base): string[] => r.ev.flatMap((e) => (e.type === 'deny' ? [`${e.reason}${e.need}`] : []));
const Q = ['l', 'm', 'h', 'ex'] as const;

describe('KENJI 不受影響', () => { it('資料、電腦設定、全部招式的左右攻防與對戰紀錄和改版前逐位元相同', () => { expect(JSON.parse(JSON.stringify(sixBaseline('kenji')))).toEqual(kenji6); }, 60000); });

describe('普通技與專屬普通技', () => {
  it.each((['5', '2', 'j'] as const).flatMap((p) => ATTACK_BUTTONS.map((b) => [p + b, p, b] as const)))('%s：招式、判定與傷害，只命中一次', (id, p, b) => {
    const r = new Ring('rex', p === 'j' ? 112 : 45); r.guard = 'never';
    if (p === 'j') { r.wait(1, D(9)); r.until((q) => q.a.state === 'air' && q.a.vy > 0 && q.a.y > -50); r.btn(b); } else r.keys([p === '2' ? 2 : 5], [b]);
    r.until((q) => q.hits().length > 0, 40).wait(40); expect(r.moves()).toEqual([id]); expect(r.hits()).toHaveLength(1); expect(r.hits()[0]).toMatchObject({ move: id, damage: RIN_DAMAGE[b] });
    expect(M[id].guard).toBe(p === 'j' ? 'overhead' : p === '2' && b[1] === 'K' ? 'low' : 'mid');
  });
  it('傷害為 25／45／75／35／70／105', () => expect(ATTACK_BUTTONS.map((b) => RIN_DAMAGE[b])).toEqual([25, 45, 75, 35, 70, 105]));
  it('普通技沒有額外延遲；輕拳＋輕腳仍是摔技', () => {
    for (const b of ATTACK_BUTTONS) { const r = new Ring('rex', 200); r.tick(Btn[b]); expect(r.a.move).toBe('5' + b); }
    const r = new Ring('rex', 45); r.guard = 'never'; r.keys([5], ['LP', 'LK']).wait(80); expect(r.count('slam')).toBe(1);
  });
  it('新月劈踢優先於重腳；站防擋得住、蹲防擋不住；連段中按前＋重腳仍出重腳', () => {
    for (const left of [false, true]) {
      const r = new Ring('rex', 60, { left }); r.guard = 'never'; r.btn('HK', 6).wait(50); expect(r.moves()).toEqual(['rin_axe']); expect(r.hits().map((h) => h.damage)).toEqual([95]);
      for (const low of [false, true]) { const g = new Ring('rex', 60, { left }); g.guard = 'always'; g.guardLow = low; g.btn('HK', 6).wait(50); expect([g.count('block'), g.hits().length]).toEqual(low ? [0, 1] : [1, 0]); }
      for (const d of [5, 3, 4]) { const q = new Ring('rex', 200, { left }).btn('HK', d).wait(6); expect(q.moves()).toEqual([d === 3 ? '2HK' : '5HK']); }
      const c = new Ring('rex', 45, { left }).btn('MP').cancel().btn('HK', 6).wait(30); expect(c.moves()).toEqual(['5MP', '5HK']);
    }
  });
});

describe('指令與版本', () => {
  const v = (move: string, dirs: number[], b: (keyof typeof Btn)[], o = {}): void => { for (const left of [false, true]) { const r = new Ring('rex', 200, { meter: 300, left, ...o }).keys(dirs, b, 2).wait(6); expect(r.moves(), `${move} ${left}`).toEqual([move]); } };
  it('每招依強度選版本，左右向都成立；同為 236 的拳與腳分開', () => {
    for (const [i, s] of (['l', 'm', 'h'] as const).entries()) {
      const P = (['LP', 'MP', 'HP'] as const)[i], K = (['LK', 'MK', 'HK'] as const)[i];
      v(`rin_s1_${s}`, [2, 3, 6], [P]); v(`rin_s2_${s}`, [2, 3, 6], [K]); v(`rin_s3_${s}`, [2, 1, 4], [K]); v(`rin_s4_${s}`, [6, 2, 3], [K]);
      v('rin_ch', [2, 5, 2], [P]); v('rin_sp1', [2, 3, 6, 2, 3, 6], [P]); v('rin_sp2', [2, 3, 6, 2, 3, 6], [K]);
    }
  });
  it('任兩個不同的同類鍵為 EX；相差 3 步內有效，第 4 步不算', () => {
    for (const [a, b] of [['LP', 'MP'], ['LP', 'HP'], ['MP', 'HP']] as const) v('rin_s1_ex', [2, 3, 6], [a, b]);
    for (const [a, b] of [['LK', 'MK'], ['LK', 'HK'], ['MK', 'HK']] as const) { v('rin_s2_ex', [2, 3, 6], [a, b]); v('rin_s3_ex', [2, 1, 4], [a, b]); v('rin_s4_ex', [6, 2, 3], [a, b]); }
    for (const gap of [1, 2, 3, 4]) { const r = new Ring('rex', 200, { meter: 100 }).keys([2, 3, 6], ['LK']); r.wait(gap - 1, D(6, 'LK')); r.wait(12, D(6, 'LK', 'MK')); expect(r.moves(), `${gap}`).toEqual([gap <= 3 ? 'rin_s2_ex' : 'rin_s2_l']); expect(r.a.meter).toBe(gap <= 3 ? 50 : 100); }
  });
  it('地面限定的招在空中不成立', () => { const r = new Ring('rex', 200, { meter: 300 }); r.wait(1, D(9)); r.until((q) => q.a.y < -40); r.use('rin_s1_m').wait(4); expect(r.moves()).toEqual(['jMP']); });
  it('舊招式編號對應到新招；舊招已移除，新舊不會同時生效', () => {
    for (const [a, b] of Object.entries(RIN.alias!)) expect(moveOf('rin', a)).toBe(M[b]);
    expect(Object.keys(CHARS.rin.moves).some((k) => /special|super/.test(k))).toBe(false);
  });
  it('氣量臨界：49／50、99／100、299／300；不足時拒絕且不改出別的招', () => {
    for (const [id, cost] of [['rin_s1_ex', 50], ['rin_s2_ex', 50], ['rin_s3_ex', 50], ['rin_s4_ex', 50], ['rin_sp1', 100], ['rin_sp2', 300]] as const) {
      const a = new Ring('rex', 250, { meter: cost - 1 }).use(id).wait(30); expect(a.moves(), id).toEqual([]); expect(denies(a)).toEqual([`meter${cost}`]); expect(a.a.meter).toBe(cost - 1);
      const b = new Ring('rex', 250, { meter: cost }).use(id).wait(30); expect(b.moves(), id).toEqual([id]); expect(b.a.meter).toBe(0);
    }
  });
});

describe('傷害與段數', () => {
  it('整招總傷害與段數', () => {
    const T: [string, number[], number[]][] = [['s1', [55, 65, 75, 110], [1, 1, 1, 2]], ['s2', [70, 100, 130, 165], [4, 6, 8, 12]], ['s3', [75, 105, 135, 170], [2, 4, 6, 8]], ['s4', [75, 105, 135, 165], [2, 3, 4, 6]]];
    for (const [k, d, n] of T) Q.forEach((q, i) => { const id = `rin_${k}_${q}`; expect(total(id), id).toBe(d[i]); expect(M[id].hits, id).toHaveLength(n[i]); });
    expect(Q.map((q) => M[`rin_s2_${q}`].active)).toEqual([24, 36, 48, 60]);
    expect([total('rin_sp1'), M.rin_sp1.hits.length]).toEqual([240, 10]); const R = M.rin_sp2_rush.rush!; expect([total('rin_sp2') + sum(R.damage), 1 + R.beats.length, R.damage.length]).toEqual([410, 20, R.beats.length]);
  });
  const LAND: [string, number, number][] = [['s1_l', 55, 80], ['s1_ex', 110, 80], ['s2_l', 70, 55], ['s2_m', 100, 55], ['s2_h', 130, 55], ['s2_ex', 165, 55], ['s3_l', 75, 60], ['s3_m', 105, 60], ['s3_h', 135, 60], ['s3_ex', 170, 60], ['s4_l', 75, 40], ['s4_m', 105, 40], ['s4_h', 135, 40], ['s4_ex', 165, 40], ['sp1', 240, 60], ['sp2', 410, 90]];
  it.each(LAND)('%s 單獨命中：每段都打中，扣血 %i', (id, dmg, gap) => {
    for (const left of [false, true]) for (const wall of [false, true]) { const r = new Ring('rex', gap, { meter: 300, left, wall }); r.guard = 'never'; r.use('rin_' + id).wait(330); expect(1000 - r.b.hp, `${left} ${wall}`).toBe(dmg); expect(r.chained).toBe(true); }
  });
  it.each(LAND)('%s：站防與蹲防都擋得住，蹲著不防會被打中，削血為 10%%', (id, dmg, gap) => {
    for (const low of [false, true]) { const g = new Ring('rex', gap, { meter: 300 }); g.guard = 'always'; g.guardLow = low; g.use('rin_' + id).wait(170); expect(g.hits()).toHaveLength(0); expect(g.count('block')).toBeGreaterThan(0); if (id !== 'sp2' && !id.startsWith('s4')) expect(1000 - g.b.hp).toBe(Math.floor(dmg / 10)); }
    const c = new Ring('rex', gap, { meter: 300 }), tick = (m: number): void => { c.ev.push(...step(c.s, m, Btn.D).events); }, was = c.tick.bind(c); c.tick = (m = 0) => { tick(m); return []; }; c.use('rin_' + id).wait(170); c.tick = was; expect(c.hits().length).toBeGreaterThan(0);
  });
  it('整招同一倍率，各段相加等於整招折減後取整；最低 30%', () => {
    const go = (prior: number, id: string): number => { const r = new Ring('rex', 55, { meter: 300 }); r.guard = 'never'; r.b.comboHits = prior; r.b.state = 'hitstun'; r.b.stun = 90; r.use(id).wait(200); return 1000 - r.b.hp; };
    for (const [n, pct] of [[1, 90], [4, 60], [7, 30], [15, 30]] as const) { expect(go(n, 'rin_s2_ex')).toBe(Math.floor((165 * pct) / 100)); expect(go(n, 'rin_sp1')).toBe(Math.floor((240 * pct) / 100)); }
  });
  it('多段技整招只獲得一次能量，EX 不回能量', () => { for (const [id, n] of [['rin_s2_h', 35], ['rin_s3_h', 35], ['rin_s4_h', 35], ['rin_s2_ex', 0]] as const) { const r = new Ring('rex', 45, { meter: id.endsWith('ex') ? 50 : 0, noGain: false }); r.guard = 'never'; r.use(id).wait(160); expect(r.a.meter, id).toBe(n); expect(r.b.meter).toBe(15); } });
});

describe('月影旋風腿與飛燕昇月踢', () => {
  it('旋風腿位移為視野寬度的 20、35、50、60%；不會穿過對手或場邊', () => {
    for (const [q, x] of [['l', 96], ['m', 168], ['h', 240], ['ex', 288]] as const) {
      const r = new Ring('rex', 390, { meter: 100 }); r.a.x = 60; r.b.x = 450; r.use(`rin_s3_${q}`).until((z) => z.a.move !== null); const x0 = r.a.x; r.wait(90); expect(r.a.x - x0).toBeCloseTo(x, 6);
      for (const g of ['never', 'always'] as const) { const w = new Ring('rex', 60, { wall: true, meter: 100 }); w.guard = g; w.use(`rin_s3_${q}`); for (let i = 0; i < 100; i++) { w.tick(); expect(w.a.x).toBeLessThan(w.b.x); expect(w.b.x).toBeLessThanOrEqual(STAGE_W - STAGE_MARGIN); } }
    }
  });
  it('昇月踢高度遞增；落空時落地後仍有長硬直；只有 EX 起手無敵', () => {
    const top = Q.map((q) => { const r = new Ring('rex', 390, { meter: 50 }).use(`rin_s4_${q}`); let y = 0, n = 0; r.until((z) => { y = Math.min(y, z.a.y); return z.count('land') > 0; }); while (r.a.move && n < 60) { r.tick(n % 2 ? Btn.HP : 0); n++; } expect(n, q).toBeGreaterThan(12); return -y; });
    expect(top[0]).toBeLessThan(top[1]); expect(top[1]).toBeLessThan(top[2]); expect(top[2]).toBeLessThan(top[3]); expect(Q.map((q) => M[`rin_s4_${q}`].invuln)).toEqual([undefined, undefined, undefined, 6]);
  });
  it('昇月踢能打下跳入的對手', () => { let n = 0; for (let t = 8; t < 40; t += 2) { const r = new Ring('rex', 150); r.guard = 'never'; const seq = [D(6), D(2), D(3, 'HK')]; for (let i = 0; i < 90; i++) r.ev.push(...step(r.s, seq[i - t] ?? 0, i === 0 ? D(7) : 0).events); if (r.hits().length) n++; } expect(n).toBeGreaterThan(4); });
});

describe('月影步', () => {
  it('15 步前進視野寬度的 20%，不耗氣、沒有攻擊；停在對手面前', () => {
    const r = new Ring('rex', 300, { meter: 100 }).use('rin_ch'), x = r.a.x; let n = 0; while (r.a.move) { r.tick(); n++; } expect(n).toBeLessThanOrEqual(16); expect(r.a.x - x).toBeCloseTo(96, 0); expect(r.a.meter).toBe(100); expect(r.hits()).toHaveLength(0);
    const q = new Ring('rex', 70).use('rin_ch').wait(30); expect(q.a.x).toBeLessThan(q.b.x); expect(q.b.x - q.a.x).toBeGreaterThan(38);
  });
  it('途中會被打斷，沒有無敵', () => { const r = new Ring('rex', 60).use('rin_ch').wait(3); r.b.state = 'attack'; r.b.move = '5LP'; r.b.moveT = 4; r.b.attackId = 99; r.b.segHit = 0; r.wait(3); expect(r.a.state).toBe('hitstun'); expect(r.a.move).toBeNull(); });
  it('第 13 步起可接普通技，特殊技與防禦不行；期間重複輸入不會連續位移', () => {
    for (let t = 1; t < 15; t++) { const r = new Ring('rex', 300).use('rin_ch'); r.until((q) => q.a.moveT === t).btn('MP').wait(1); expect(r.moves().includes('5MP'), `${t}`).toBe(t >= 12); }
    const r = new Ring('rex', 390).use('rin_ch'); for (let i = 0; i < 3; i++) r.keys([2, 5, 2], ['LP']); r.wait(12); expect(r.moves()).toEqual(['rin_ch']);
    r.free().use('rin_ch').wait(2); expect(r.moves()).toEqual(['rin_ch', 'rin_ch']);
    const c = new Ring('rex', 45).btn('LP').cancel().use('rin_ch').wait(3); expect(c.moves()).toEqual(['5LP']);
  });
});

describe('飛燕踏與三角跳躍', () => {
  /** 在對手頭上一路踩：下落時按住下＋中腳 */
  const above = (left = false): Ring => { const r = new Ring('rex', 110, { left }); r.guard = 'never'; r.wait(1, toMask({ dir: 9 }, r.a.facing)); return r.until((q) => q.a.state === 'air' && q.a.vy > 0 && q.a.y > -85); };
  const stomp = (r: Ring): Ring => { r.btn('MK', 2); return r; };
  it('踩中反彈後可再行動，傷害 45；左右向都成立', () => { for (const left of [false, true]) { const r = stomp(above(left)); r.until((q) => q.count('hop') === 1, 30); expect(r.a.vy).toBeLessThan(0); expect(r.a.airActed).toBe(false); expect(r.a.state).toBe('air'); expect(r.hits()[0].damage).toBe(45); } });
  it('一次離地最多反彈三次，第四次踩中直接落下；落地後重置', () => {
    const r = stomp(above()); for (let i = 1; i <= 3; i++) { r.until((q) => q.count('hop') === i, 60); r.b.x = r.a.x + 8; r.until((q) => q.a.vy > 0 && q.a.y > -100, 60); r.b.x = r.a.x + 8; stomp(r); }
    r.until((q) => q.a.y === 0, 90); expect(r.count('hop')).toBe(3); expect(r.hits()).toHaveLength(4); expect(r.a.hops).toBe(3); r.free().wait(1, D(8)); r.until((q) => q.a.state === 'air'); expect([r.a.hops, r.a.walled]).toEqual([0, false]);
  });
  it('上升中不會踩中；被擋與落空都不反彈', () => {
    const g = above(); g.guard = 'always'; stomp(g).until((q) => q.a.y === 0, 60); expect([g.count('block'), g.count('hop')]).toEqual([1, 0]);
    const m = new Ring('rex', 300); m.wait(1, D(8)); m.until((q) => q.a.vy > 0); stomp(m).until((q) => q.a.y === 0, 60); expect(m.count('hop')).toBe(0); expect(m.moves()).toEqual(['rin_stomp']);
  });
  const wall = (o: { left?: boolean; me?: CharId } = {}): Base => { const r = new Base('rex', 200, { me: 'rin', left: o.left, ...(o.me && { me: o.me }) }), edge = o.left ? STAGE_W - STAGE_MARGIN : STAGE_MARGIN; r.a.x = edge + (o.left ? -8 : 8); r.b.x = edge + (o.left ? -200 : 200); r.wait(1, toMask({ dir: 7 }, r.a.facing)); return r.until((q) => q.a.y < -50); };
  it('靠牆新輸入反方向上：貼牆後朝場內蹬出，左右牆都成立；每次離地一次', () => {
    for (const left of [false, true]) {
      const r = wall({ left }), f = r.a.facing, x = r.a.x; r.wait(1, toMask({ dir: 9 }, f)); expect(r.a.wallT).toBe(1); expect(r.a.wallDir).toBe(f); r.wait(12); expect((r.a.x - x) * f).toBeGreaterThan(10); expect(r.a.vy).toBeLessThan(0);
      r.btn('HK').wait(3); expect(r.moves()).toEqual(['jHK']); expect(r.a.hops).toBe(0);
      const q = wall({ left }); q.wait(1, toMask({ dir: 9 }, f)).wait(8); q.a.x = x; for (let i = 0; i < 6; i++) q.wait(1, toMask({ dir: 9 }, f)).wait(1); expect(q.ev.filter((e) => e.type === 'jump' && e.wall)).toHaveLength(1);
    }
  });
  it('一直按住、離牆太遠、或別的角色都不會蹬牆；沒有傷害也不重置踩踏次數', () => {
    const j = (r: Base): number => r.ev.filter((e) => e.type === 'jump' && e.wall).length;
    const h = new Base('rex', 200, { me: 'rin' }); h.a.x = STAGE_MARGIN; h.wait(30, D(9)); expect(j(h)).toBe(0);
    const far = new Ring('rex', 200); far.wait(1, D(8)); far.until((q) => q.a.y < -50).wait(1, D(9)); expect(j(far)).toBe(0);
    const k = wall({ me: 'kenji' }); k.wait(4, D(9)); expect(j(k)).toBe(0);
    const r = wall(); r.a.hops = 2; r.wait(1, D(9)).wait(20); expect([j(r), r.a.hops, r.hits().length]).toEqual([1, 2, 0]);
  });
});

describe('八條連段：對手一恢復自由就防禦', () => {
  const both = (f: (left: boolean) => Base, moves: string[], check?: (r: Base) => void): void => { for (const left of [false, true]) { const r = f(left); expect(r.moves()).toEqual(moves); expect(r.chained, moves.join()).toBe(true); expect(new Set(r.hits().map((h) => h.move.replace('_rush', '')))).toEqual(new Set(moves.filter((m) => m !== 'rin_ch'))); check?.(r); } };
  const jump = (r: Base): Base => r.jumpHK().until((q) => q.hits().length > 0).free();
  const then = (r: Base, id: string): Base => r.until((q) => q.a.move === id).cancel();
  it('1 站輕拳 → 站中拳 → 紫電連環腿', () => both((left) => then(new Ring('rex', 45, { left }).btn('LP').cancel().btn('MP'), '5MP').use('rin_s2_m').wait(110), ['5LP', '5MP', 'rin_s2_m']));
  it('2 蹲中腳 → 月影旋風腿', () => { for (const g of [45, 60]) both((left) => new Ring('rex', g, { left }).btn('MK', 2).cancel().use('rin_s3_m').wait(110), ['2MK', 'rin_s3_m']); });
  it('3 跳重腳 → 站重拳 → 紫電連環腿', () => both((left) => then(jump(new Ring('rex', 130, { left })).btn('HP'), '5HP').use('rin_s2_h').wait(120), ['jHK', '5HP', 'rin_s2_h']));
  it('4 站輕拳 → 站中拳 → EX 紫電連環腿 → 飛燕昇月踢（50 氣）', () => both((left) => then(new Ring('rex', 45, { left, meter: 50 }).btn('LP').cancel().btn('MP'), '5MP').use('rin_s2_ex').until((r) => r.a.move === 'rin_s2_ex').free().use('rin_s4_m').wait(120), ['5LP', '5MP', 'rin_s2_ex', 'rin_s4_m'], (r) => expect(r.a.meter).toBe(0)));
  it('5 飛燕踏 → 跳中腳 → 蹲中腳 → 紫電連環腿', () => both((left) => {
    const r = new Ring('rex', 110, { left }); r.wait(1, toMask({ dir: 9 }, r.a.facing)); r.until((q) => q.a.state === 'air' && q.a.vy > 0 && q.a.y > -85).btn('MK', 2).until((q) => q.count('hop') === 1);
    r.until((q) => q.a.vy > 0 && q.a.y > -62).btn('MK').until((q) => q.hits().length === 2).free().btn('MK', 2).cancel().use('rin_s2_m').wait(110); return r;
  }, ['rin_stomp', 'jMK', '2MK', 'rin_s2_m']));
  it('6 月影步 → 站中拳 → 站重腳 → 月影旋風腿', () => both((left) => then(new Ring('rex', 130, { left }).use('rin_ch').until((r) => r.a.moveT >= 12).btn('MP').cancel().btn('HK'), '5HK').use('rin_s3_m').wait(120), ['rin_ch', '5MP', '5HK', 'rin_s3_m']));
  const long = (left: boolean, meter: number, sp: string): Base => then(jump(new Ring('rex', 130, { left, meter })).btn('HP'), '5HP').use('rin_s2_m').until((r) => r.a.move === 'rin_s2_m' && r.a.segHit > 7).use(sp).wait(330);
  it('7 跳重腳 → 站重拳 → 紫電連環腿 → 紫月氣功陣（100 氣）', () => both((left) => long(left, 100, 'rin_sp1'), ['jHK', '5HP', 'rin_s2_m', 'rin_sp1'], (r) => expect(r.a.meter).toBe(0)));
  it('8 月影步 → 站中拳 → 站重拳 → 紫電連環腿 → 鳳凰亂舞（滿氣）', () => both((left) => then(new Ring('rex', 130, { left, meter: 300 }).use('rin_ch').until((r) => r.a.moveT >= 12).btn('MP').cancel().btn('HP'), '5HP').use('rin_s2_m').until((r) => r.a.move === 'rin_s2_m' && r.a.segHit > 7).use('rin_sp2').wait(330), ['rin_ch', '5MP', '5HP', 'rin_s2_m', 'rin_sp2'], (r) => expect(r.a.meter).toBe(0)));
  it('連環腿命中後不能接一般特殊技；被擋不能取消', () => {
    const r = new Ring('rex', 50).use('rin_s2_m'); r.guard = 'never'; r.until((q) => q.hits().length > 1).use('rin_s4_m').wait(6); expect(r.moves()).toEqual(['rin_s2_m']);
    const g = new Ring('rex', 50, { meter: 100 }); g.guard = 'always'; g.use('rin_s2_m').until((q) => q.count('block') > 1).use('rin_sp1').wait(6); expect(g.moves()).toEqual(['rin_s2_m']);
  });
  it('沒有循環：角落反覆同一套接不到第三輪，浮空追打每套一次', () => {
    for (const [n, sp] of [['MP', 'rin_s2_l'], ['HP', 'rin_s2_m'], ['MK', 'rin_s3_l'], ['HK', 'rin_s1_l'], ['MP', 'rin_s1_h'], ['HP', 'rin_s1_l']] as const) {
      const r = new Ring('rex', 32, { wall: true }); let loops = 0;
      try { for (; loops < 8 && r.count('block') === 0; loops++) { r.btn(n).cancel().use(sp).until((q) => q.a.move === null, 90); r.free(); } } catch { /* 搆不到就結束 */ }
      const starts = r.hits().filter((h) => h.move === '5' + n).map((h) => h.combo).filter((c, i) => i === 0 || c > 1); expect(starts.length, `${n} ${sp}`).toBeLessThanOrEqual(2);
    }
    const r = new Ring('rex', 40, { wall: true, meter: 300 }); r.guard = 'never'; r.use('rin_s2_ex').until((q) => q.a.move !== null).free().use('rin_s2_ex').until((q) => q.a.move !== null).free().use('rin_s4_m').wait(60); expect(Math.max(...r.hits().map((h) => h.combo))).toBeLessThanOrEqual(24);
  });
});

describe('氣彈與超必殺', () => {
  const two = (me: CharId, foe: CharId, a: (keyof typeof Btn)[], b: (keyof typeof Btn)[]): Base => { const r = new Base(foe, 300, { me, meter: 300 }); r.b.meter = 300; [2, 3, 6].forEach((n, i) => r.ev.push(...step(r.s, D(n, ...(i === 2 ? a : [])), toMask({ dir: n }, -1) | (i === 2 ? b.reduce((m, k) => m | Btn[k], 0) : 0)).events)); for (let i = 0; i < 140; i++) r.ev.push(...step(r.s, 0, 0).events); return r; };
  it('紫月氣功彈彼此、和蒼雷彈都會抵消；EX 抵消一段後留下一段', () => {
    for (const [a, b] of [['rin', 'rin'], ['rin', 'kenji'], ['kenji', 'rin']] as const) {
      const r = two(a, b, ['LP'], ['HP']); expect(r.count('clash'), a + b).toBe(1); expect(r.count('hit')).toBe(0); expect(r.s.shots).toHaveLength(0);
      const x = two(a, b, ['LP', 'MP'], ['MP']); expect(x.count('clash')).toBe(1); expect(x.ev.filter((e) => e.type === 'hit')).toMatchObject([{ attacker: 0, damage: a === 'rin' ? 60 : 70 }]);
    }
  });
  it('速度遞增；場上只能有一顆；回合結束清掉', () => {
    const v = Q.map((q) => M[`rin_s1_${q}`].pulse!.speed); expect(v).toEqual([...v].sort((a, b) => a - b)); expect(new Set(v).size).toBe(4);
    const r = new Ring('rex', 390).use('rin_s1_l').wait(44).use('rin_s1_l').wait(12); expect(r.moves()).toEqual(['rin_s1_l']); expect(denies(r)).toEqual(['shot0']);
    const s = createMatch({ p1: 'rin', p2: 'rex', training: false, infiniteMeter: false }); while (s.phase === 'intro') step(s, 0, 0); for (const m of [D(2), D(3), D(6, 'MP')]) step(s, m, 0); for (let i = 0; i < 22; i++) step(s, 0, 0); expect(s.shots).toHaveLength(1); s.f[1].hp = 0; step(s, 0, 0); expect(s.shots).toHaveLength(0);
  });
  it('紫月氣功陣約 1.8 秒，範圍逐段擴大，遠處打不到', () => {
    const m = M.rin_sp1, t = (m.freeze!.ticks + totalTicks(m)) / 60; expect(t).toBeGreaterThan(1.6); expect(t).toBeLessThan(2.1); const w = m.hits.map((h) => h.box![2]); expect(w).toEqual([...w].sort((a, b) => a - b)); expect(w[9]).toBeGreaterThan(w[0] * 1.8);
    const f = new Ring('rex', 250, { meter: 100 }); f.guard = 'never'; f.use('rin_sp1').wait(200); expect(f.hits()).toHaveLength(0);
  });
  it('鳳凰亂舞：第一擊命中才鎖定，約 3～4 秒 20 段，結束後雙方恢復；落空與被擋只有收招', () => {
    for (const left of [false, true]) { const r = new Ring('rex', 90, { meter: 300, left }); r.guard = 'never'; r.use('rin_sp2'); let n = 0; while (r.a.move && n < 400) { r.tick(); n++; } expect(n / 60).toBeGreaterThan(3); expect(n / 60).toBeLessThan(4.6); expect(r.count('lock')).toBe(1); expect(r.hits()).toHaveLength(20); r.wait(80); expect([r.a.state, r.b.throwPose, r.b.y, r.a.y, r.s.freeze]).toEqual(['idle', null, 0, 0, 0]); }
    for (const [gap, g] of [[380, 'never'], [90, 'always']] as const) { const r = new Ring('rex', gap, { meter: 300 }); r.guard = g; r.use('rin_sp2').wait(140); expect(r.count('lock')).toBe(0); expect([r.a.meter, r.a.state]).toEqual([0, 'idle']); }
  });
  it('亂舞途中 KO 或時間到都會解除鎖定，下一回合正常', () => {
    for (const how of ['ko', 'time'] as const) for (const at of [3, 40, 90, 130]) {
      const s = createMatch({ p1: 'rin', p2: 'kenji', training: false, infiniteMeter: false }); while (s.phase === 'intro') step(s, 0, 0); s.f[0].x = 340; s.f[1].x = 430; s.f[0].meter = 300;
      for (const m of [2, 3, 6, 2, 3]) step(s, D(m), 0); step(s, D(6, 'HK'), 0); let n = 0; while (s.f[1].state !== 'thrown' && n++ < 90) step(s, 0, 0); expect(s.f[1].state).toBe('thrown');
      for (let i = 0; i < at; i++) step(s, 0, 0); if (how === 'ko') s.f[1].hp = 5; else s.timer = 1;
      let g = 0; while (s.phase === 'fight' && g++ < 300) step(s, 0, 0); for (let i = 0; i < 90; i++) step(s, 0, 0); expect(s.phase, how + at).toBe('roundEnd'); expect([s.f[1].throwPose, s.f[0].y, s.f[1].y, s.freeze]).toEqual([null, 0, 0, 0]);
      for (let i = 0; i < 120; i++) step(s, 0, 0); expect(s.round).toBe(2); expect(s.f.every((f) => f.throwPose === null && f.move === null)).toBe(true);
    }
  });
});

describe('一致性', () => {
  it('不同畫面更新率的消耗、位移與命中完全相同', () => {
    const go = (fps: number): string => { const r = new Ring('kenji', 60, { meter: 300 }); r.guard = 'never'; const q = [0, D(2), D(3), D(6, 'LK', 'MK'), ...Array(120).fill(0), D(9), ...Array(30).fill(0), D(2, 'MK'), ...Array(60).fill(0), D(2), D(3), D(6), D(2), D(3), D(6, 'HP'), ...Array(200).fill(0)], st = new FixedStepper(); let i = 0; while (i < q.length) for (let n = st.advance(1000 / fps); n-- > 0 && i < q.length;) r.tick(q[i++]); return JSON.stringify([r.a.x, r.b.x, r.a.meter, r.b.hp, r.hits().map((h) => [h.move, h.damage])]); };
    const b = go(60); for (const f of [24, 30, 75, 120, 144]) expect(go(f)).toBe(b);
  });
  it('換回合後踩踏、蹬牆與緩衝都清空', () => { const s = createMatch({ p1: 'rin', p2: 'rin', training: false, infiniteMeter: false }), ev: SimEvent[] = []; while (s.phase === 'intro') step(s, 0, 0); s.f[0].hops = 2; s.f[0].walled = true; s.f[1].hp = 0; for (let i = 0; i < 260; i++) ev.push(...step(s, 0, 0).events); expect(s.round).toBe(2); expect([s.f[0].hops, s.f[0].walled, s.f[0].wallT]).toEqual([0, false, 0]); });
});
