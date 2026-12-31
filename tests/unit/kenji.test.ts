import { inputOf } from '../../src/core/arts';
import { describe, expect, it } from 'vitest';
import { ATTACK_BUTTONS, Btn, type SimEvent } from '../../src/core/types';
import { CHARS, KENJI, totalTicks } from '../../src/data/moves';
import { KENJI_DAMAGE, split } from '../../src/data/kenji';
import { toMask } from '../../src/ai/cpu';
import { createMatch, step } from '../../src/core/sim';
import { FixedStepper } from '../../src/core/stepper';
import { Ring } from './kenjikit';

const M = KENJI.moves, sum = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0), total = (id: string): number => sum(M[id].hits.map((h) => h.damage));
const D = (dir: number, ...b: (keyof typeof Btn)[]): number => b.reduce((m, x) => m | Btn[x], toMask({ dir }, 1));
const denies = (r: Ring): string[] => r.ev.flatMap((e) => (e.type === 'deny' ? [`${e.reason}${e.need}`] : []));

describe('六鍵普通技', () => {
  it.each((['5', '2', 'j'] as const).flatMap((p) => ATTACK_BUTTONS.map((b) => [p + b, p, b] as const)))('%s：招式、判定與傷害', (id, p, b) => {
    const r = new Ring('rex', p === 'j' ? 112 : 45); r.guard = 'never';
    if (p === 'j') { r.wait(1, D(9)); r.until((q) => q.a.state === 'air' && q.a.vy > 0 && q.a.y > -50); r.btn(b); } else r.keys([p === '2' ? 2 : 5], [b]);
    r.until((q) => q.hits().length > 0, 40); expect(r.moves()).toEqual([id]); expect(r.hits()[0]).toMatchObject({ move: id, damage: KENJI_DAMAGE[b] });
    expect(M[id].guard).toBe(p === 'j' ? 'overhead' : p === '2' && b[1] === 'K' ? 'low' : 'mid');
  });
  it('18 招各自獨立，中拳 55、中腳 65', () => { const n = Object.values(M).filter((m) => m.kind === 'normal'); expect(n).toHaveLength(18); expect(new Set(n.map((m) => JSON.stringify([m.startup, m.box, m.hits, m.stance]))).size).toBe(18); expect([KENJI_DAMAGE.MP, KENJI_DAMAGE.MK]).toEqual([55, 65]); });
  it('同按兩拳或兩腳沒有方向時只出一招普通技', () => {
    for (const [x, y, want] of [['LP', 'MP', '5MP'], ['MP', 'HP', '5HP'], ['LK', 'MK', '5MK'], ['MK', 'HK', '5HK']] as const) { const r = new Ring('rex', 200, { meter: 300 }).keys([5], [x, y]).wait(10); expect(r.moves()).toEqual([want]); expect(r.a.meter).toBe(300); }
  });
  it('普通技沒有額外延遲：按下當步就出招', () => { for (const b of ATTACK_BUTTONS) { const r = new Ring('rex', 200); r.tick(Btn[b]); expect(r.a.move).toBe('5' + b); } });
  it('輕拳＋輕腳仍是摔技，傷害 120', () => { const r = new Ring('rex', 45); r.guard = 'never'; r.keys([5], ['LP', 'LK']).wait(80); expect(r.b.hp).toBe(880); expect(r.count('slam')).toBe(1); });
});

describe('指令與版本', () => {
  const v = (move: string, dirs: number[], b: (keyof typeof Btn)[], o = {}): void => { for (const left of [false, true]) { const r = new Ring('rex', 200, { meter: 300, left, ...o }).keys(dirs, b, 2).wait(6); expect(r.moves(), `${move} ${left}`).toEqual([move]); } };
  it('每招依強度選版本，左右向都成立', () => {
    for (const [i, s] of (['l', 'm', 'h'] as const).entries()) {
      const P = (['LP', 'MP', 'HP'] as const)[i], K = (['LK', 'MK', 'HK'] as const)[i];
      v(`kenji_s1_${s}`, [2, 3, 6], [P]); v(`kenji_s2_${s}`, [6, 2, 3], [P]); v(`kenji_s3_${s}`, [2, 1, 4], [K]); v('kenji_s4_0', [2, 1, 4], [P]);
      v('kenji_ch', [2, 5, 2], [P]); v('kenji_sp1', [2, 3, 6, 2, 3, 6], [P]); v('kenji_sp2', [2, 3, 6, 2, 3, 6], [K]);
    }
  });
  it('任兩個不同的同類鍵為 EX；相差 3 步內有效，第 4 步不算', () => {
    for (const [a, b] of [['LP', 'MP'], ['LP', 'HP'], ['MP', 'HP']] as const) { v('kenji_s1_ex', [2, 3, 6], [a, b]); v('kenji_s2_ex', [6, 2, 3], [a, b]); v('kenji_s4_ex', [2, 1, 4], [a, b]); }
    for (const [a, b] of [['LK', 'MK'], ['LK', 'HK'], ['MK', 'HK']] as const) v('kenji_s3_ex', [2, 1, 4], [a, b]);
    for (const gap of [1, 2, 3, 4]) { const r = new Ring('rex', 200, { meter: 100 }).keys([2, 3, 6], ['LP']); r.wait(gap - 1, D(6, 'LP')); r.wait(12, D(6, 'LP', 'MP')); expect(r.moves(), `${gap}`).toEqual([gap <= 3 ? 'kenji_s1_ex' : 'kenji_s1_l']); expect(r.a.meter).toBe(gap <= 3 ? 50 : 100); }
  });
  it('↓↘→＋MP 為中版；LP＋MP 一次 EX；都不漏出普通拳', () => {
    const a = new Ring('rex', 200, { meter: 300 }).use('kenji_s1_m').wait(50); expect(a.moves()).toEqual(['kenji_s1_m']); expect(a.a.meter).toBe(300);
    const b = new Ring('rex', 200, { meter: 300 }).use('kenji_s1_ex').wait(50); expect(b.moves()).toEqual(['kenji_s1_ex']); expect(b.a.meter).toBe(250);
  });
  it('236 236＋拳先判超必殺；6 236 是蒼雷彈，623 是昇擊；下下與下前不混淆', () => {
    v('kenji_s1_m', [6, 2, 3, 6], ['MP']); v('kenji_s2_m', [6, 2, 3], ['MP']); v('5MP', [6], ['MP']); v('2MP', [2], ['MP']); v('kenji_ch', [2, 5, 2], ['MP']);
  });
  it('地面限定的招在空中不成立；疾風雷旋踢空中一次為限，且不會重置跳躍', () => {
    const r = new Ring('rex', 200, { meter: 300 }); r.wait(1, D(9)); r.until((q) => q.a.y < -40); r.use('kenji_s1_m').wait(4); expect(r.moves()).toEqual(['jMP']);
    for (const s of ['l', 'm', 'h', 'ex']) {
      const q = new Ring('rex', 390, { meter: 300 }); q.guard = 'never'; q.wait(1, D(9)); q.until((x) => x.a.y < -40); q.use(`kenji_s3_${s}`).wait(4); let t = 0, top = 0; while (q.a.y < 0 && t < 200) { q.use('kenji_s3_l'); t += 3; top = Math.min(top, q.a.y); }
      expect(q.moves(), s).toEqual([`kenji_s3_${s}_air`]); expect(t).toBeLessThan(75); expect(top).toBeGreaterThan(-75); expect(q.a.y).toBe(0);
    }
  });
});

describe('傷害、段數與連段折減', () => {
  it('整招總傷害與段數', () => {
    const T: [string, number[], number[], number[]][] = [['s1', [60, 70, 80, 120], [1, 1, 1, 2], [72, 84, 96]], ['s2', [80, 110, 140, 170], [1, 2, 3, 4], [96, 132, 168]], ['s3', [70, 100, 130, 160], [1, 2, 3, 5], [84, 120, 156]]];
    for (const [k, d, n, up] of T) (['l', 'm', 'h', 'ex'] as const).forEach((q, i) => { const id = `kenji_${k}_${q}`; expect(total(id)).toBe(d[i]); expect(M[id].hits).toHaveLength(n[i]); if (i < 3) { expect(total(id + '+')).toBe(up[i]); expect(M[id + '+'].hits).toHaveLength(n[i] + (k === 's1' ? 1 : 0)); } });
    expect(['0', '1', '2', 'ex'].map((q) => total(`kenji_s4_${q}`))).toEqual([90, 120, 160, 150]); expect(['0+', '1+', '2+'].map((q) => total(`kenji_s4_${q}`))).toEqual([108, 144, 192]);
    expect(total('kenji_sp1')).toBe(250); expect(M.kenji_sp1.hits).toHaveLength(6); const R = M.kenji_sp2_rush.rush!; expect(total('kenji_sp2') + sum(R.damage)).toBe(420); expect(1 + R.beats.length).toBe(8);
    expect(split(100, [1, 1, 1])).toEqual([33, 33, 34]);
  });
  it('單獨命中時實際扣血等於整招傷害', () => {
    for (const [id, dmg, gap] of [['kenji_s1_l', 60, 80], ['kenji_s1_ex', 120, 80], ['kenji_s2_l', 80, 45], ['kenji_s2_m', 110, 45], ['kenji_s2_h', 140, 45], ['kenji_s2_ex', 170, 45], ['kenji_s3_l', 70, 70], ['kenji_s3_m', 100, 70], ['kenji_s3_h', 130, 70], ['kenji_s3_ex', 160, 70], ['kenji_s4_0', 90, 70], ['kenji_s4_ex', 150, 70], ['kenji_sp1', 250, 150], ['kenji_sp2', 420, 90]] as const)
      for (const left of [false, true]) { const r = new Ring('rex', gap, { meter: 300, left }); r.guard = 'never'; r.use(id).wait(330); expect(1000 - r.b.hp, id).toBe(dmg); expect(r.chained, id).toBe(true); }
  });
  it('整招同一倍率，各段相加等於整招折減後取整；最低 30%', () => {
    const go = (prior: number, id: string): number => { const r = new Ring('rex', 70, { meter: 300 }); r.guard = 'never'; r.b.comboHits = prior; r.b.state = 'hitstun'; r.b.stun = 90; r.use(id).wait(160); return 1000 - r.b.hp; };
    for (const [n, pct] of [[1, 90], [4, 60], [7, 30], [15, 30]] as const) { expect(go(n, 'kenji_s3_ex')).toBe(Math.floor((160 * pct) / 100)); expect(go(n, 'kenji_sp1')).toBe(Math.floor((250 * pct) / 100)); }
  });
  it('防禦特殊技削血為整招的 10%；普通技不削血', () => {
    for (const [id, chip, gap] of [['kenji_s1_ex', 12, 80], ['kenji_s3_ex', 16, 70], ['kenji_s4_0', 9, 70], ['kenji_sp1', 25, 150]] as const) { const r = new Ring('rex', gap, { meter: 300 }); r.guard = 'always'; r.use(id).wait(200); expect(r.hits()).toHaveLength(0); expect(1000 - r.b.hp, id).toBe(chip); }
    const r = new Ring('rex', 45); r.guard = 'always'; r.btn('HP').wait(40); expect([r.count('block'), r.b.hp]).toEqual([1, 1000]);
  });
  it('特殊技打得到蹲姿、站防與蹲防都擋得住', () => {
    for (const [id, gap] of [['kenji_s1_m', 120], ['kenji_s2_m', 40], ['kenji_s3_m', 70], ['kenji_s4_0', 70], ['kenji_sp1', 120], ['kenji_sp2', 90]] as const) for (const left of [false, true]) {
      const c = new Ring('rex', gap, { meter: 300, left }); for (const m of [...([...(id.includes('sp') ? [2, 3, 6, 2, 3, 6] : id.includes('s2') ? [6, 2, 3] : id.includes('s1') ? [2, 3, 6] : [2, 1, 4])].map((d, i, l) => toMask({ dir: d, btn: i === l.length - 1 ? (id.includes('s3') ? 'MK' : id === 'kenji_sp2' ? 'HK' : 'MP') : undefined }, left ? -1 : 1))), ...Array(150).fill(0)]) c.ev.push(...step(c.s, m, Btn.D).events);
      expect(c.moves(), id).toContain(id); expect(c.hits().length, `${id} 蹲姿`).toBeGreaterThan(0);
      for (const low of [false, true]) { const g = new Ring('rex', gap, { meter: 300, left }); g.guard = 'always'; g.guardLow = low; g.use(id).wait(140); expect(g.hits(), `${id} 防禦`).toHaveLength(0); expect(g.count('block'), id).toBeGreaterThan(0); }
    }
  });
  it('旋踢最大位移為視野寬度的 20、35、50、60%', () => { for (const [q, x] of [['l', 96], ['m', 168], ['h', 240], ['ex', 288]] as const) { const r = new Ring('rex', 390, { meter: 100 }); r.a.x = 60; r.b.x = 450; r.use(`kenji_s3_${q}`).until((z) => z.a.move !== null); const x0 = r.a.x; r.wait(90); expect(r.a.x - x0).toBeCloseTo(x, 6); } });
});

describe('七條連段：對手一恢復自由就防禦', () => {
  const both = (f: (left: boolean) => Ring, moves: string[], check?: (r: Ring) => void): void => { for (const left of [false, true]) { const r = f(left); expect(r.moves()).toEqual(moves); expect(r.chained, moves.join()).toBe(true); expect(new Set(r.hits().map((h) => h.move.replace('_rush', '')))).toEqual(new Set(moves)); check?.(r); } };
  const jump = (r: Ring): Ring => r.jumpHK().until((q) => q.hits().length > 0).free();
  const then = (r: Ring, id: string): Ring => r.until((q) => q.a.move === id).cancel();
  it('1 站輕拳 → 站中拳 → 中蒼雷彈', () => both((left) => then(new Ring('rex', 45, { left }).btn('LP').cancel().btn('MP'), '5MP').use('kenji_s1_m').wait(80), ['5LP', '5MP', 'kenji_s1_m']));
  it('2 站中腳 → 中疾風雷旋踢', () => { for (const g of [45, 70, 90]) both((left) => new Ring('rex', g, { left }).btn('MK').cancel().use('kenji_s3_m').wait(110), ['5MK', 'kenji_s3_m']); });
  it('3 跳重腳 → 站重拳 → 重雷牙昇擊', () => both((left) => then(jump(new Ring('rex', 130, { left })).btn('HP'), '5HP').use('kenji_s2_h').wait(110), ['jHK', '5HP', 'kenji_s2_h']));
  it('4 蹲中腳 → EX 蒼雷彈 → 輕雷牙昇擊（50 氣）', () => both((left) => new Ring('rex', 50, { left, meter: 50 }).keys([2], ['MK']).cancel().use('kenji_s1_ex').until((r) => r.a.move === 'kenji_s1_ex').free().use('kenji_s2_l').wait(110), ['2MK', 'kenji_s1_ex', 'kenji_s2_l'], (r) => expect(r.a.meter).toBe(0)));
  it('5 跳重腳 → 站中拳 → 未蓄力震地雷掌 → 輕雷牙昇擊', () => both((left) => then(jump(new Ring('rex', 130, { left })).btn('MP'), '5MP').use('kenji_s4_0').until((r) => r.a.move === 'kenji_s4_0').free().use('kenji_s2_l').wait(110), ['jHK', '5MP', 'kenji_s4_0', 'kenji_s2_l']));
  it('6 近牆：EX 震地雷掌 → 反彈 → 站重拳 → 蒼雷轟滅砲（150 氣）', () => both((left) => new Ring('rex', 45, { left, meter: 150, wall: true }).use('kenji_s4_ex').until((r) => r.count('bounce') > 0).free().btn('HP').cancel().use('kenji_sp1').wait(200), ['kenji_s4_ex', '5HP', 'kenji_sp1'], (r) => { expect(r.a.meter).toBe(0); expect(r.count('bounce')).toBe(1); }));
  const last = (left: boolean, boost: boolean): Ring => then(jump(new Ring('rex', 130, { left, meter: 300, boost, wall: true })).btn('HP'), '5HP').use('kenji_s4_ex').until((r) => r.count('bounce') > 0).free().use('kenji_sp2').wait(330);
  it('7 近牆滿氣且已凝聚：跳重腳 → 站重拳 → 免費 EX 震地雷掌 → 天雷極限拳，剩 0 氣', () => both((left) => last(left, true), ['jHK', '5HP', 'kenji_s4_ex', 'kenji_sp2'], (r) => { expect(r.a.meter).toBe(0); expect(r.a.boost).toBe(false); expect(denies(r)).toEqual([]); }));
  it('7 沒有凝聚時付費 EX 剩 250，天雷極限拳被拒絕，不改出別的招', () => both((left) => last(left, false), ['jHK', '5HP', 'kenji_s4_ex'], (r) => { expect(r.a.meter).toBe(250); expect(denies(r)).toEqual(['meter300']); }));
  it('沒有循環：角落反覆同一套最多接兩輪，反彈每套一次', () => {
    for (const [n, sp] of [['MK', 'kenji_s4_0'], ['MP', 'kenji_s4_0'], ['HP', 'kenji_s4_0'], ['MP', 'kenji_s1_l'], ['MK', 'kenji_s1_h']] as const) {
      const r = new Ring('rex', 32, { wall: true }); let loops = 0;
      try { for (; loops < 8 && r.count('block') === 0; loops++) { r.btn(n).cancel().use(sp).until((q) => q.a.move === null, 80).wait(6); if (r.a.state !== 'idle') r.free(); } } catch { /* 搆不到就結束 */ }
      const best = Math.max(...r.hits().map((h) => h.combo)); expect(best, `${n} ${sp}`).toBeLessThanOrEqual(5);
    }
    const r = new Ring('rex', 40, { wall: true, meter: 300 }); r.guard = 'never'; r.use('kenji_s4_ex').until((q) => q.count('bounce') > 0).free().use('kenji_s4_ex').wait(120); expect(r.count('bounce')).toBe(1);
  });
});

describe('雷氣凝聚與能量', () => {
  const ch = (n: number): Ring => new Ring('rex', 300).use('kenji_ch', n).wait(40);
  it('第 71 步放開無效，第 72 步完成；不能疊加，提早放開不消耗', () => {
    expect(ch(71).a.boost).toBe(false); const r = ch(72); expect(r.a.boost).toBe(true); expect(r.ev.filter((e) => e.type === 'boost')).toEqual([{ type: 'boost', who: 0, used: false }]);
    r.use('kenji_ch', 80).wait(10); expect(denies(r)).toEqual(['boost0']); expect(r.moves()).toEqual(['kenji_ch']); expect(r.a.boost).toBe(true);
  });
  it('集氣中被打中就沒有強化', () => { const r = new Ring('rex', 50).use('kenji_ch', 30); for (let i = 0; i < 60; i++) step(r.s, Btn[inputOf('kenji', 'kenji_ch')!.buttons[0]], i === 0 ? Btn.HP : 0); expect(r.a.boost).toBe(false); expect(r.a.hp).toBeLessThan(1000); });
  it('EX 49／50、超必殺一 99／100、超必殺二 299／300', () => {
    for (const [id, cost] of [['kenji_s1_ex', 50], ['kenji_s2_ex', 50], ['kenji_s3_ex', 50], ['kenji_s4_ex', 50], ['kenji_sp1', 100], ['kenji_sp2', 300]] as const) {
      const a = new Ring('rex', 250, { meter: cost - 1 }).use(id).wait(30); expect(a.moves(), id).toEqual([]); expect(denies(a)).toEqual([`meter${cost}`]); expect(a.a.meter).toBe(cost - 1);
      const b = new Ring('rex', 250, { meter: cost }).use(id).wait(30); expect(b.moves(), id).toEqual([id]); expect(b.a.meter).toBe(0);
    }
  });
  it('強化 S1 中版兩段合計 84；免費 EX 兩段合計 120；都只用一次', () => {
    const a = new Ring('rex', 80, { boost: true }); a.guard = 'never'; a.use('kenji_s1_m').wait(80); expect([a.moves()[0], sum(a.damageOf('kenji_s1')), a.hits().length, a.a.boost]).toEqual(['kenji_s1_m+', 84, 2, false]);
    const b = new Ring('rex', 80, { boost: true, meter: 0 }); b.guard = 'never'; b.use('kenji_s1_ex').wait(80); expect([b.moves()[0], sum(b.damageOf('kenji_s1')), b.hits().length, b.a.boost, b.a.meter]).toEqual(['kenji_s1_ex', 120, 2, false, 0]);
    b.use('kenji_s1_ex').wait(20); expect(denies(b)).toEqual(['meter50']);
  });
  it('普通技、摔技、超必殺不消耗；落空與被擋不退還', () => {
    const r = new Ring('rex', 200, { boost: true, meter: 100 }).btn('HP').wait(40).keys([5], ['LP', 'LK']).wait(60).use('kenji_sp1').wait(200); expect(r.a.boost).toBe(true);
    r.a.x = 100; r.b.x = 450; r.use('kenji_s2_l').wait(80); expect(r.a.boost).toBe(false);
    const q = new Ring('rex', 70, { boost: true }); q.guard = 'always'; q.use('kenji_s4_0').wait(60); expect([q.count('block'), q.a.boost]).toEqual([1, false]);
  });
  it('KENJI 內戰雙方雷氣獨立，換回合清除', () => {
    const r = new Ring('kenji', 300, { boost: true }); expect([r.a.boost, r.b.boost]).toEqual([true, false]); r.b.boost = true; r.use('kenji_s1_l').wait(20); expect([r.a.boost, r.b.boost]).toEqual([false, true]);
    const s = createMatch({ p1: 'kenji', p2: 'kenji', training: false, infiniteMeter: false }); while (s.phase === 'intro') step(s, 0, 0); s.f[0].boost = s.f[1].boost = true; s.f[1].hp = 0; for (let i = 0; i < 260; i++) step(s, 0, 0); expect(s.round).toBe(2); expect(s.f.map((f) => f.boost)).toEqual([false, false]);
  });
  it('不會重複獲得能量：多段技整招只算一次，EX 不回能量', () => { for (const [id, n] of [['kenji_s3_h', 35], ['kenji_s2_h', 35], ['kenji_s3_ex', 0], ['kenji_s1_ex', 0]] as const) { const r = new Ring('rex', 60, { meter: id.endsWith('ex') ? 50 : 0, noGain: false }); r.guard = 'never'; r.use(id).wait(160); expect(r.a.meter, id).toBe(n); expect(r.b.meter).toBe(15); } });
});

describe('震地雷掌', () => {
  const hold = (n: number, boost = false): string => new Ring('rex', 250, { boost }).use('kenji_s4_0', n).wait(12).moves().pop()!;
  it('29／30、59／60 步的門檻；蓄滿自動施放', () => { expect([1, 29, 30, 59, 60].map((n) => hold(n))).toEqual(['kenji_s4_0', 'kenji_s4_0', 'kenji_s4_1', 'kenji_s4_1', 'kenji_s4_2']); const r = new Ring('rex', 250).use('kenji_s4_0', 200); expect(r.moves()).toEqual(['kenji_s4', 'kenji_s4_2']); });
  it('強化後門檻為 15／30', () => expect([14, 15, 29, 30].map((n) => hold(n, true))).toEqual(['kenji_s4_0+', 'kenji_s4_1+', 'kenji_s4_1+', 'kenji_s4_2+']));
  it('滿蓄打穿防禦並可追打；一般與一段會被擋下', () => {
    for (const [n, ok] of [[1, false], [30, false], [66, true]] as const) { const r = new Ring('rex', 70, { wall: true }); r.guard = 'always'; r.use('kenji_s4_0', n).until((q) => q.count('block') + q.count('crush') > 0, 60); expect(r.count('crush')).toBe(ok ? 1 : 0); if (ok) { r.free().btn('MK').wait(30); expect(r.hits().map((h) => h.move)).toEqual(['5MK']); } }
  });
  it('蓄力中先放開後方向再按後可取消，且不消耗雷氣；被打中即中斷', () => {
    const r = new Ring('rex', 200, { boost: true }).use('kenji_s4_0', 8); r.wait(3, D(5, 'MP')); expect(r.a.move).toBe('kenji_s4'); r.wait(1, D(4, 'MP')); expect(r.a.move).toBeNull(); r.wait(20, D(4, 'MP')); expect([r.a.boost, r.a.move]).toEqual([true, null]);
    const q = new Ring('rex', 50).use('kenji_s4_0', 12); for (let i = 0; i < 30; i++) q.ev.push(...step(q.s, D(5, 'MP'), i === 0 ? Btn.HP : 0).events); expect(q.a.hp).toBeLessThan(1000); expect(q.moves()).toEqual(['kenji_s4']);
  });
  it('打擊停頓中按下也從最初按下起算', () => { const r = new Ring('rex', 45); r.guard = 'never'; r.btn('MP').cancel().use('kenji_s4_0', 30).wait(2); expect(r.moves().pop()).toBe('kenji_s4_1'); });
});

describe('飛行物、昇擊與超必殺', () => {
  const two = (a: string, b: string, o = {}): { ev: SimEvent[]; r: Ring } => { const r = new Ring('kenji', 300, { meter: 300, ...o }); r.b.meter = 300; const q = (id: string): [number[], (keyof typeof Btn)[]] => [[2, 3, 6], id === 'ex' ? ['LP', 'MP'] : [id as 'LP']]; const [d, x] = q(a), [, y] = q(b); d.forEach((n, i) => r.ev.push(...step(r.s, i === 2 ? D(n, ...x) : D(n), toMask({ dir: n }, -1) | (i === 2 ? y.reduce((m, k) => m | Btn[k], 0) : 0)).events)); for (let i = 0; i < 120; i++) r.ev.push(...step(r.s, 0, 0).events); return { ev: r.ev, r }; };
  it('蒼雷彈互相抵消：同段數一起消失；EX 抵消一段後留下一段', () => {
    const a = two('LP', 'HP'); expect(a.ev.filter((e) => e.type === 'clash')).toHaveLength(1); expect(a.ev.filter((e) => e.type === 'hit')).toHaveLength(0); expect(a.r.s.shots).toHaveLength(0);
    const b = two('ex', 'MP'); expect(b.ev.filter((e) => e.type === 'clash')).toHaveLength(1); expect(b.ev.filter((e) => e.type === 'hit')).toMatchObject([{ attacker: 0, damage: 70 }]);
  });
  it('場上只能有一顆；出界、回合結束都會清掉', () => {
    const r = new Ring('rex', 390).use('kenji_s1_l').wait(44).use('kenji_s1_l').wait(12); expect(r.moves()).toEqual(['kenji_s1_l']); expect(denies(r)).toEqual(['shot0']); r.b.state = 'thrown'; r.wait(300); expect(r.s.shots).toHaveLength(0);
    const s = createMatch({ p1: 'kenji', p2: 'rex', training: false, infiniteMeter: false }); while (s.phase === 'intro') step(s, 0, 0); for (const m of [D(2), D(3), D(6, 'MP')]) step(s, m, 0); for (let i = 0; i < 22; i++) step(s, 0, 0); expect(s.shots).toHaveLength(1); s.f[1].hp = 0; step(s, 0, 0); expect(s.phase).toBe('roundEnd'); expect(s.shots).toHaveLength(0);
  });
  it('版本速度遞增，可以跳過', () => { const v = ['l', 'm', 'h', 'ex'].map((q) => M[`kenji_s1_${q}`].pulse!.speed); expect(v).toEqual([...v].sort((a, b) => a - b)); expect(new Set(v).size).toBe(4); let safe = 0; for (let t = 10; t < 60; t++) { const r = new Ring('rex', 200); for (const m of [D(2), D(3), D(6, 'MP')]) step(r.s, m, 0); for (let i = 0; i < 110; i++) step(r.s, 0, i === t ? Btn.U : 0); if (r.b.hp === 1000) safe++; } expect(safe).toBeGreaterThan(3); });
  it('EX 昇擊第 1～5 步無敵，第 6 步起會被打到；一般版沒有無敵', () => { expect(M.kenji_s2_ex.invuln).toBe(5); for (const q of ['l', 'm', 'h']) expect(M[`kenji_s2_${q}`].invuln).toBeUndefined(); const r = new Ring('rex', 390, { meter: 50 }).use('kenji_s2_ex').until((q) => q.a.move !== null); const st = (): string => { const s = structuredClone(r.s); s.f[1].x = s.f[0].x + 40; s.f[1].state = 'attack'; s.f[1].move = '5LP'; s.f[1].moveT = 4; s.f[1].attackId = 999; s.f[1].segHit = 0; s.f[0].segHit = 15; step(s, 0, 0); return s.f[0].state; }; const seen: string[] = []; for (let i = 0; i < 8; i++) { seen.push(st()); r.tick(); } const first = seen.findIndex((x) => x !== 'attack'); expect(first).toBe(4); });
  it('昇擊落空的落地硬直很長，且不能取消', () => { const r = new Ring('rex', 390, { meter: 300 }).use('kenji_s2_h').until((q) => q.a.move !== null); r.until((q) => q.count('land') > 0); let n = 0; while (r.a.move && n < 60) { r.tick(n % 2 ? Btn.HP : 0); n++; } expect(n).toBeGreaterThan(18); expect(r.moves()[0]).toBe('kenji_s2_h'); });
  it('昇擊能打下跳入的對手', () => { let n = 0; for (let t = 8; t < 40; t += 2) { const r = new Ring('rex', 150); r.guard = 'never'; const seq = [D(6), D(2), D(3, 'HP')]; for (let i = 0; i < 90; i++) r.ev.push(...step(r.s, seq[i - t] ?? 0, i === 0 ? D(7) : 0).events); if (r.hits().length) n++; } expect(n).toBeGreaterThan(4); });
  it('蒼雷轟滅砲約 1.8 秒、六段、貫穿全場；被擋不會命中', () => {
    const m = M.kenji_sp1, t = (m.freeze!.ticks + totalTicks(m)) / 60; expect(t).toBeGreaterThan(1.6); expect(t).toBeLessThan(2.1);
    const r = new Ring('rex', 395, { meter: 100 }); r.guard = 'never'; r.use('kenji_sp1').wait(220); expect(r.hits()).toHaveLength(6); expect(r.b.hp).toBe(750);
  });
  it('天雷極限拳：第一段命中才鎖定，約 3～4 秒，結束後雙方恢復', () => {
    const r = new Ring('rex', 90, { meter: 300 }); r.guard = 'never'; r.use('kenji_sp2'); let n = 0; while (r.a.move && n < 400) { r.tick(); n++; } expect(n / 60).toBeGreaterThan(3); expect(n / 60).toBeLessThan(4.2); expect(r.count('lock')).toBe(1); expect(r.hits()).toHaveLength(8); r.wait(80);
    expect([r.a.state, r.b.throwPose, r.b.y, r.a.y, r.s.freeze]).toEqual(['idle', null, 0, 0, 0]); expect(['idle', 'walkB']).toContain(r.b.state);
  });
  it('天雷極限拳落空與被擋只有收招', () => { for (const [gap, g] of [[380, 'never'], [90, 'always']] as const) { const r = new Ring('rex', gap, { meter: 300 }); r.guard = g; r.use('kenji_sp2').wait(140); expect(r.count('lock')).toBe(0); expect(r.hits()).toHaveLength(0); expect([r.a.meter, r.a.state]).toEqual([0, 'idle']); } });
  it('演出途中 KO、時間到、重置都會解除鎖定', () => {
    for (const how of ['ko', 'time'] as const) for (const at of [3, 40, 90, 120]) {
      const s = createMatch({ p1: 'kenji', p2: 'rex', training: false, infiniteMeter: false }); while (s.phase === 'intro') step(s, 0, 0); s.f[0].x = 340; s.f[1].x = 430; s.f[0].meter = 300;
      for (const m of [2, 3, 6, 2, 3]) step(s, D(m), 0); step(s, D(6, 'HK'), 0); let n = 0; while (s.f[1].state !== 'thrown' && n++ < 90) step(s, 0, 0); expect(s.f[1].state).toBe('thrown');
      for (let i = 0; i < at; i++) step(s, 0, 0); if (how === 'ko') s.f[1].hp = 20; else s.timer = 1;
      let g = 0; while (s.phase === 'fight' && g++ < 300) step(s, 0, 0); for (let i = 0; i < 90; i++) step(s, 0, 0); expect(s.phase, how + at).toBe('roundEnd'); expect([s.f[1].throwPose, s.f[0].y, s.f[1].y, s.freeze]).toEqual([null, 0, 0, 0]);
      for (let i = 0; i < 120; i++) step(s, 0, 0); expect(s.round).toBe(2); expect(s.f.every((f) => f.throwPose === null && f.move === null)).toBe(true);
    }
  });
  it('捷徑長按：命中前先按住，進入取消窗才施放；放開不重複', () => { const r = new Ring('rex', 45, { meter: 300 }); r.guard = 'never'; r.btn('HP'); r.wait(4, Btn.SP | Btn.LK); r.wait(24, Btn.SP | Btn.LK); expect(r.moves()).toEqual(['5HP', 'kenji_sp2']); r.wait(260); expect(r.moves()).toEqual(['5HP', 'kenji_sp2']); });
});

describe('一致性', () => {
  it('不同畫面更新率的消耗、位移與命中完全相同', () => {
    const go = (fps: number): string => { const r = new Ring('rex', 60, { meter: 300 }); r.guard = 'never'; const q = [0, D(2), D(1), D(4, 'LK', 'MK'), ...Array(90).fill(0), D(2), D(3), D(6), D(2), D(3), D(6, 'HP'), ...Array(200).fill(0)], st = new FixedStepper(); let i = 0; while (i < q.length) for (let n = st.advance(1000 / fps); n-- > 0 && i < q.length;) r.tick(q[i++]); return JSON.stringify([r.a.x, r.b.x, r.a.meter, r.b.hp, r.hits().map((h) => [h.move, h.damage])]); };
    const base = go(60); for (const f of [24, 30, 75, 120, 144]) expect(go(f)).toBe(base);
  });
  it('指令代表與招式表都存在，舊招式已移除', () => { for (const c of [...KENJI.specials, ...KENJI.supers]) expect(M[c.move]).toBeDefined(); expect(Object.keys(CHARS.kenji.moves).some((k) => /special|super/.test(k))).toBe(false); });
});
