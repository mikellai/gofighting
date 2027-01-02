import { describe, expect, it } from 'vitest';
import { toMask } from '../../src/ai/cpu';
import { createMatch, step } from '../../src/core/sim';
import { FixedStepper } from '../../src/core/stepper';
import { ATTACK_BUTTONS, Btn, type CharId } from '../../src/core/types';
import { STAGE_MARGIN, STAGE_W } from '../../src/data/constants';
import { CHARS, CHAR_IDS, moveOf, REX, totalTicks } from '../../src/data/moves';
import { REX_DAMAGE, REX_FOLLOW, runPower } from '../../src/data/rex';
import rin6 from './fixtures/rin6.json';
import { Ring } from './kenjikit';
import { sixBaseline } from './legacykit';
import { COMBOS, D, play, RexRing } from './rexkit';

const M = REX.moves, Q = ['l', 'm', 'h', 'ex'] as const, sum = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0), total = (id: string): number => sum(M[id].hits.map((h) => h.damage));
const denies = (r: Ring): string[] => r.ev.flatMap((e) => (e.type === 'deny' ? [`${e.reason}${e.need}`] : []));
const open = (foe: CharId, gap: number, o: ConstructorParameters<typeof RexRing>[2] = {}): RexRing => { const r = new RexRing(foe, gap, o); r.guard = 'never'; return r; };
const dealt = (r: Ring): number => 1000 - r.b.hp;

// KENJI 的比對在 rin.test.ts，四鍵角色在 sixkey.test.ts
describe('RIN 不受影響', () => { it('資料、電腦設定、全部招式的左右攻防與對戰紀錄和 REX 改版前逐位元相同', () => { expect(JSON.parse(JSON.stringify(sixBaseline('rin')))).toEqual(rin6); }, 60000); });

describe('普通技與移動', () => {
  it.each((['5', '2', 'j'] as const).flatMap((p) => ATTACK_BUTTONS.map((b) => [p + b, p, b] as const)))('%s：招式、判定與傷害，只命中一次', (id, p, b) => {
    const r = open('victor', p === 'j' ? 124 : 45);
    if (p === 'j') { r.wait(1, D(9)); r.until((q) => q.a.state === 'air' && q.a.vy > 0 && q.a.y > -54); r.btn(b); } else r.keys([p === '2' ? 2 : 5], [b]);
    r.until((q) => q.hits().length > 0, 40).wait(40); expect(r.moves()).toEqual([id]); expect(r.hits()).toHaveLength(1); expect(r.hits()[0]).toMatchObject({ move: id, damage: REX_DAMAGE[b] });
    expect(M[id].guard).toBe(p === 'j' ? 'overhead' : p === '2' && b[1] === 'K' ? 'low' : 'mid');
  });
  it('傷害為 30／55／95／35／65／100；按下當步就出招，輕拳＋輕腳仍是摔技', () => {
    expect(ATTACK_BUTTONS.map((b) => REX_DAMAGE[b]).sort((a, b) => a - b)).toEqual([30, 35, 55, 65, 95, 100]);
    for (const b of ATTACK_BUTTONS) { const r = new RexRing('victor', 200); r.tick(Btn[b]); expect(r.a.move).toBe('5' + b); }
    const r = open('victor', 45); r.keys([5], ['LP', 'LK']).wait(80); expect(r.count('slam')).toBe(1);
  });
  it('前跳比其他角色遠 12%，後跳不變', () => {
    const go = (me: CharId, dir: number): number => { const r = new Ring('victor', 380, { me }); const x = r.a.x; r.wait(1, D(dir)).until((q) => q.a.state === 'air').until((q) => q.a.y === 0); return Math.abs(r.a.x - x); };
    expect(go('rex', 9) / go('kenji', 9)).toBeCloseTo(1.12, 2); expect(go('rex', 7)).toBeCloseTo(go('kenji', 7), 3);
  });
});

describe('指令與版本', () => {
  const v = (move: string, dirs: number[], b: (keyof typeof Btn)[], meter = 300): void => { for (const left of [false, true]) { const r = new RexRing('victor', 200, { meter, left }).keys(dirs, b, 2).wait(6); expect(r.moves(), `${move} ${left}`).toEqual([move]); } };
  it('每招依強度選版本，左右向都成立；拳與腳分開', () => {
    for (const [i, s] of (['l', 'm', 'h'] as const).entries()) {
      const P = (['LP', 'MP', 'HP'] as const)[i], K = (['LK', 'MK', 'HK'] as const)[i];
      v(`rex_s1_${s}`, [2, 3, 6], [P]); v(`rex_s2_${s}`, [6, 2, 3], [P]); v(`rex_s3_${s}`, [2, 1, 4], [K]); v(`rex_s4_${s}`, [6, 2, 3], [K]); v(`rex_s5_${s}`, [2, 3, 6], [K]);
      v('rex_ch', [2, 5, 2], [P]); v('rex_sp1', [2, 3, 6, 2, 3, 6], [P]); v('rex_sp2', [2, 3, 6, 2, 3, 6], [K]);
    }
  });
  it('任兩個同類鍵為 EX', () => {
    for (const b of [['LP', 'MP'], ['LP', 'HP'], ['MP', 'HP']] as const) { v('rex_s1_ex', [2, 3, 6], [...b]); v('rex_s2_ex', [6, 2, 3], [...b]); }
    for (const b of [['LK', 'MK'], ['LK', 'HK'], ['MK', 'HK']] as const) { v('rex_s3_ex', [2, 1, 4], [...b]); v('rex_s4_ex', [6, 2, 3], [...b]); v('rex_s5_ex', [2, 3, 6], [...b]); }
  });
  it('氣量臨界：49／50、99／100、299／300；不足時拒絕且不改出別的招', () => {
    for (const [id, cost] of [...['s1', 's2', 's3', 's4', 's5'].map((s) => [`rex_${s}_ex`, 50] as const), ['rex_sp1', 100], ['rex_sp2', 300]] as const) {
      const a = new RexRing('victor', 250, { meter: cost - 1 }).use(id).wait(30); expect(a.moves(), id).toEqual([]); expect(denies(a)).toEqual([`meter${cost}`]); expect(a.a.meter).toBe(cost - 1);
      const b = new RexRing('victor', 250, { meter: cost }).use(id).wait(30); expect(b.moves(), id).toEqual([id]); expect(b.a.meter).toBe(0);
    }
  });
  it('空中只有旋風踢，每次跳躍一次；舊招已移除，舊編號對應新招', () => {
    const r = open('victor', 130); r.wait(1, D(9)).until((q) => q.a.state === 'air' && q.a.vy > -1.5); r.use('rex_s3_m').wait(4); expect(r.moves()).toEqual(['rex_s3a_m']); r.until((q) => q.a.y === 0); expect(r.hits().length).toBeGreaterThan(0);
    const q = new RexRing('victor', 300, { meter: 300 }); q.wait(1, D(9)).until((z) => z.a.y < -40); q.use('rex_s1_m').wait(4); expect(q.moves()).toEqual(['jMP']);
    for (const [a, b] of Object.entries(REX.alias!)) expect(moveOf('rex', a)).toBe(M[b]); expect(Object.keys(M).some((k) => /special|super/.test(k))).toBe(false);
  });
});

describe('傷害與段數：與動畫張數無關', () => {
  it('整招總傷害與段數', () => {
    const T: [string, number[], number[]][] = [['s1', [55, 65, 75, 115], [1, 1, 1, 2]], ['s2', [85, 115, 145, 180], [1, 2, 3, 5]], ['s3', [70, 100, 135, 170], [2, 3, 5, 7]], ['s3a', [70, 100, 135, 170], [2, 3, 5, 7]], ['s4', [75, 95, 120, 155], [1, 1, 1, 1]], ['s5', [45, 55, 65, 80], [1, 1, 1, 1]]];
    for (const [k, d, n] of T) Q.forEach((q, i) => { const id = `rex_${k}_${q}`; expect(total(id), id).toBe(d[i]); expect(M[id].hits, id).toHaveLength(n[i]); });
    const R = M.rex_sp2_rush.rush!; expect([total('rex_sp1'), M.rex_sp1.hits.length, total('rex_sp2') + sum(R.damage), 1 + R.beats.length, R.damage.length]).toEqual([255, 7, 430, 18, R.beats.length]);
  });
  const LAND: [string, number, number][] = [...Q.flatMap((q, i) => [[`s1_${q}`, [55, 65, 75, 115][i], 80], [`s2_${q}`, [85, 115, 145, 180][i], 50], [`s3_${q}`, [70, 100, 135, 170][i], 60], [`s4_${q}`, [75, 95, 120, 155][i], 90], [`s5_${q}`, [45, 55, 65, 80][i], 60]] as [string, number, number][]), ['sp1', 255, 60], ['sp2', 430, 90]];
  it.each(LAND)('%s 單獨命中：每段都打中，扣血 %i；左右與牆邊都成立', (id, dmg, gap) => {
    for (const left of [false, true]) for (const wall of [false, true]) { const r = open('victor', gap, { meter: 300, left, wall }); r.use('rex_' + id).wait(330); expect(dealt(r), `${left} ${wall}`).toBe(dmg); expect(r.chained).toBe(true); }
  });
  it.each(LAND)('%s：站防擋得住；蹲防只擋不住中段的飛龍烈焰踢', (id, _dmg, gap) => {
    for (const low of [false, true]) { const g = new RexRing('victor', gap, { meter: 300 }); g.guard = 'always'; g.guardLow = low; g.use('rex_' + id).wait(170); expect(g.hits().length > 0, `${low}`).toBe(low && id.startsWith('s4')); if (!low) expect(g.count('block')).toBeGreaterThan(0); }
  });
  it('多段技整招只獲得一次能量，EX 不回能量', () => { for (const [id, n] of [['rex_s2_h', 35], ['rex_s3_h', 35], ['rex_s3_ex', 0]] as const) { const r = new RexRing('victor', 45, { meter: n ? 0 : 50, noGain: false }); r.guard = 'never'; r.use(id).wait(160); expect(r.a.meter, id).toBe(n); } });
});

describe('炎龍昇擊拳與旋風踢、飛龍烈焰踢', () => {
  it('昇擊高度遞增，落地後仍有硬直且不能取消；只有 EX 在第 1～5 步無敵', () => {
    const top = Q.map((q) => { const r = new RexRing('victor', 390, { meter: 50 }).use(`rex_s2_${q}`); let y = 0, n = 0; r.until((z) => { y = Math.min(y, z.a.y); return z.count('land') > 0; }); while (r.a.move && n < 60) { r.tick(n % 2 ? Btn.HP : 0); n++; } expect(n, q).toBeGreaterThan(12); return -y; });
    expect(top).toEqual([...top].sort((a, b) => a - b)); expect(Q.map((q) => M[`rex_s2_${q}`].invuln)).toEqual([undefined, undefined, undefined, 5]);
  });
  it('昇擊能打下跳入的對手', () => { let n = 0; for (let t = 8; t < 40; t += 2) { const r = open('victor', 150), q = [D(6), D(2), D(3, 'HP')]; for (let i = 0; i < 90; i++) r.ev.push(...step(r.s, q[i - t] ?? 0, i === 0 ? D(7) : 0).events); if (r.hits().length) n++; } expect(n).toBeGreaterThan(4); });
  it('旋風踢位移為視野寬度的 25、40、55、65%；不穿過對手與場邊；越過低段', () => {
    for (const [q, x] of [['l', 120], ['m', 192], ['h', 264], ['ex', 312]] as const) {
      const r = new RexRing('victor', 390, { meter: 100 }); r.a.x = 60; r.b.x = 740; r.use(`rex_s3_${q}`).until((z) => z.a.move !== null); const x0 = r.a.x; r.wait(110); expect(r.a.x - x0).toBeCloseTo(x, 6);
      const w = open('victor', 60, { wall: true, meter: 100 }); w.use(`rex_s3_${q}`); for (let i = 0; i < 110; i++) { w.tick(); expect(w.a.x).toBeLessThan(w.b.x); expect(w.b.x).toBeLessThanOrEqual(STAGE_W - STAGE_MARGIN); }
    }
  });
  it('EX 飛龍烈焰踢砸地反彈，每套連段只有一次', () => {
    const r = open('victor', 90, { meter: 50 }).use('rex_s4_ex').wait(80); expect(r.ev.filter((e) => e.type === 'bounce')).toMatchObject([{ floor: true }]);
    const c = open('victor', 70, { meter: 300 }); c.use('rex_s4_ex').until((z) => z.count('bounce') > 0).free().use('rex_s4_ex').wait(90); expect(c.count('bounce')).toBe(1);
  });
});

describe('迅雷連環踢：派生必須實際輸入', () => {
  const first = (guard: 'never' | 'always', q = 'm'): RexRing => { const r = new RexRing('victor', 55, { meter: 300 }); r.guard = guard; return r.use(`rex_s5_${q}`).until((z) => z.a.follow > 0); };
  const B = [['LK', 'rex_s5_lk', 45], ['MK', 'rex_s5_mk', 55], ['HK', 'rex_s5_hk', 75]] as const;
  it('不按就不會接；命中前按下或一直按住都不算', () => {
    expect(first('never').wait(60).moves()).toEqual(['rex_s5_m']);
    const h = open('victor', 55).use('rex_s5_m', 60).wait(30); expect(h.moves()).toEqual(['rex_s5_m']);
    const e = open('victor', 55).use('rex_s5_m').until((z) => z.a.moveT === 9).btn('HK').wait(60); expect(e.moves()).toEqual(['rex_s5_m']);
  });
  it.each(B)('%s：命中或被擋後第 1～12 步可接，第 13 步關閉', (b, id, dmg) => {
    for (const g of ['never', 'always'] as const) for (let n = 1; n <= REX_FOLLOW + 2; n++) { const r = first(g).until((z) => z.s.hitstop === 0).wait(n - 1).btn(b).wait(30); expect(r.moves().includes(id), `${g} ${n}`).toBe(n <= REX_FOLLOW); if (g === 'never' && n === 1) expect(r.hits().at(-1)).toMatchObject({ move: id, damage: Math.floor(dmg * 0.9), combo: 2 }); }
  });
  it('揮空沒有派生；兩顆腳鍵同按不算；每次只接一招', () => {
    const w = new RexRing('victor', 300).use('rex_s5_m'); for (let i = 0; i < 20; i++) w.tick(i % 2 ? Btn.HK : 0); expect(w.moves().filter((m) => /_[lmh]k$/.test(m))).toEqual([]);
    expect(first('never').until((z) => z.s.hitstop === 0).keys([5], ['LK', 'HK']).wait(30).moves()).toEqual(['rex_s5_m']);
    expect(first('never').until((z) => z.s.hitstop === 0).btn('LK').wait(2).btn('HK').wait(12).moves()).toEqual(['rex_s5_m', 'rex_s5_lk']);
  });
  it('下段要蹲防、中段要站防；對手防住第一段仍能選邊', () => {
    for (const [b, id] of [['LK', 'rex_s5_lk'], ['MK', 'rex_s5_mk']] as const) for (const low of [false, true]) { const r = first('always').until((z) => z.s.hitstop === 0); r.guardLow = low; r.btn(b).wait(40); expect(r.hits().some((h) => h.move === id), `${b} ${low}`).toBe(b === 'LK' ? !low : low); }
  });
  it('窗口內的腳技超必殺優先於派生', () => { expect(first('never').use('rex_sp2').wait(8).moves()).toEqual(['rex_s5_m', 'rex_sp2']); });
  it('四種強度都能派生，面向左也成立', () => { for (const q of Q) for (const left of [false, true]) { const r = open('victor', 55, { meter: 50, left }).use(`rex_s5_${q}`).until((z) => z.a.follow > 0).btn('HK').wait(30); expect(r.moves()).toEqual([`rex_s5_${q}`, 'rex_s5_hk']); } });
});

describe('烈焰疾走', () => {
  const run = (gap: number, at: number, o: ConstructorParameters<typeof RexRing>[2] = {}): RexRing => open('victor', gap, o).use('rex_ch').until((q) => q.a.move === 'rex_ch' && q.a.moveT >= at);
  it('沒有輸入就只前進視野的 35%，不扣氣、不攻擊；按住拳鍵也不會自己出派生', () => {
    const r = open('victor', 390, { meter: 100 }).use('rex_ch'), x = r.a.x; r.until((q) => q.a.state === 'idle'); expect(Math.abs(r.a.x - x)).toBeGreaterThan(150); expect(Math.abs(r.a.x - x)).toBeLessThanOrEqual(168.1); expect([r.a.meter, r.hits().length]).toEqual([100, 0]);
    expect(open('victor', 300).use('rex_ch', 60).moves()).toEqual(['rex_ch']);
  });
  it.each([['LP', 'rex_ch_p', 80], ['MP', 'rex_ch_p', 80], ['HP', 'rex_ch_p', 80], ['MK', 'rex_ch_mk', 85], ['HK', 'rex_ch_hk', 100]] as const)('%s → %s，傷害 %i', (b, id, dmg) => { for (const left of [false, true]) { const r = run(125, 8, { left }).btn(b).wait(60); expect(r.moves()).toEqual(['rex_ch', id]); expect(dealt(r)).toBe(dmg); } });
  it('LK 煞停：停在原地，很快恢復', () => { const r = run(390, 8).btn('LK'), x = r.a.x; let n = 0; while (r.a.move) { r.tick(); n++; } expect(r.moves()).toEqual(['rex_ch', 'rex_ch_stop']); expect(r.a.x).toBe(x); expect(n).toBeLessThan(12); });
  it('疾走中的昇擊與旋風踢為 1.1 倍；旋風踢多一段；EX 照原本的費用與傷害', () => {
    for (const [i, q] of (['l', 'm', 'h'] as const).entries()) { expect(total(`rex_s2_${q}_r`)).toBe(runPower([85, 115, 145][i])); expect(total(`rex_s3_${q}_r`)).toBe(runPower([70, 100, 135][i])); expect(M[`rex_s3_${q}_r`].hits.length).toBe(M[`rex_s3_${q}`].hits.length + 1); }
    for (const [id, want] of [['rex_s2_h', 'rex_s2_h_r'], ['rex_s3_m', 'rex_s3_m_r']] as const) { const r = run(110, 3).use(id).wait(150); expect(r.moves()).toEqual(['rex_ch', want]); expect(dealt(r)).toBe(total(want)); }
    const x = run(110, 3, { meter: 50 }).use('rex_s2_ex').wait(150); expect([x.moves(), x.a.meter, dealt(x)]).toEqual([['rex_ch', 'rex_s2_ex'], 0, 180]);
    const no = run(200, 3, { meter: 49 }).use('rex_s2_ex').wait(8); expect(no.moves()).toEqual(['rex_ch']); expect(denies(no)).toEqual(['meter50']);
  });
  it('不能接自己，也不會接其他特殊技；沒有無敵，會被打斷', () => {
    const r = run(390, 3).keys([2, 5, 2], []).wait(1, D(2, 'LP')).wait(4); expect(r.moves().filter((m) => m === 'rex_ch')).toHaveLength(1);
    const h = new RexRing('victor', 60).use('rex_ch').wait(3); h.b.state = 'attack'; h.b.move = '5LP'; h.b.moveT = 4; h.b.attackId = 99; h.b.segHit = 0; h.wait(3); expect([h.a.state, h.a.move]).toEqual(['hitstun', null]);
  });
});

describe('九條連段', () => {
  it.each(COMBOS.map((c) => [c.name, c] as const))('%s：全部連上，左右、牆邊與十二位對手都成立', (_n, c) => {
    for (const foe of CHAR_IDS) for (const left of [false, true]) for (const wall of [false, true]) { const r = play(c, { foe, left, wall }); expect(r.moves(), `${foe} ${left} ${wall}`).toEqual(c.moves); expect(r.chained, `${foe} ${left} ${wall} ${r.hits().map((h) => h.combo)}`).toBe(true); }
  });
  it('傷害隨資源遞增，最高不超過五成血', () => { const d = COMBOS.map((c) => dealt(play(c))); console.log('REX 連段', COMBOS.map((c, i) => `${c.name} ${play(c).hits().length} 段 ${d[i]}`).join('　')); expect(Math.max(...d)).toBeLessThan(500); });
  it('特殊技打中後不能互相取消；沒有牆邊無限連', () => {
    const r = open('victor', 50).use('rex_s3_m').until((q) => q.hits().length > 0).use('rex_s2_h').wait(6); expect(r.moves()).toEqual(['rex_s3_m']);
    for (const b of ['LP', 'LK', 'MP'] as const) { const q = new RexRing('victor', 34, { wall: true }); for (let i = 0; i < 400; i++) q.tick(i % 2 ? Btn[b] : 0); expect(Math.max(...q.hits().map((h) => h.combo)), b).toBeLessThan(6); }
    const u = open('victor', 50, { wall: true, meter: 300 }); u.use('rex_s5_l').until((q) => q.a.follow > 0).btn('HK').until((q) => q.a.move === 'rex_s5_hk').cancel().use('rex_s2_ex').wait(60).use('rex_s2_h').wait(60); expect(Math.max(...u.hits().map((h) => h.combo))).toBeLessThan(10);
  });
});

describe('火球與超必殺', () => {
  it('火球和蒼雷彈、紫月彈互相抵消；速度遞增；同時只有一顆', () => {
    for (const foe of ['rex', 'kenji', 'rin'] as const) { const r = new RexRing(foe, 300); [2, 3, 6].forEach((n, i) => r.ev.push(...step(r.s, D(n, ...(i === 2 ? ['LP' as const] : [])), toMask({ dir: n, btn: i === 2 ? 'LP' : undefined }, -1)).events)); for (let i = 0; i < 140; i++) r.ev.push(...step(r.s, 0, 0).events); expect([r.count('clash'), r.count('hit'), r.s.shots.length], foe).toEqual([1, 0, 0]); }
    const v = Q.map((q) => M[`rex_s1_${q}`].pulse!.speed); expect(v).toEqual([...v].sort((a, b) => a - b));
    const r = new RexRing('victor', 390).use('rex_s1_l').wait(44).use('rex_s1_l').wait(12); expect(r.moves()).toEqual(['rex_s1_l']); expect(denies(r)).toEqual(['shot0']);
  });
  it('雙龍爆炎拳約 2 秒，兩次離地', () => { const m = M.rex_sp1, t = (m.freeze!.ticks + totalTicks(m)) / 60; expect(t).toBeGreaterThan(1.8); expect(t).toBeLessThan(2.2); const r = open('victor', 60, { meter: 100 }).use('rex_sp1'); let n = 0, up = false; r.until((q) => { if (q.a.y < 0 && !up) n++; up = q.a.y < 0; return q.a.state === 'idle'; }, 260); expect(n).toBe(2); });
  it('紅蓮炎龍亂舞：首擊命中才鎖定，3～4.2 秒 18 段，結束後雙方恢復；落空與被擋只有收招', () => {
    for (const left of [false, true]) { const r = open('victor', 90, { meter: 300, left }).use('rex_sp2'); let n = 0; while (r.a.move && n < 400) { r.tick(); n++; } expect(n / 60).toBeGreaterThan(3); expect(n / 60).toBeLessThan(4.2); expect([r.count('lock'), r.hits().length]).toEqual([1, 18]); r.wait(80); expect([r.a.state, r.b.throwPose, r.b.y, r.a.y, r.s.freeze]).toEqual(['idle', null, 0, 0, 0]); }
    for (const [gap, g] of [[380, 'never'], [90, 'always']] as const) { const r = new RexRing('victor', gap, { meter: 300 }); r.guard = g; r.use('rex_sp2').wait(140); expect([r.count('lock'), r.a.meter, r.a.state]).toEqual([0, 0, 'idle']); }
  });
  it('亂舞途中 KO 或時間到都會解除鎖定，下一回合正常', () => {
    for (const how of ['ko', 'time'] as const) for (const at of [3, 30, 70, 110]) {
      const s = createMatch({ p1: 'rex', p2: 'kenji', training: false, infiniteMeter: false }); while (s.phase === 'intro') step(s, 0, 0); s.f[0].x = 340; s.f[1].x = 430; s.f[0].meter = 300;
      for (const m of [2, 3, 6, 2, 3]) step(s, D(m), 0); step(s, D(6, 'HK'), 0); let n = 0; while (s.f[1].state !== 'thrown' && n++ < 90) step(s, 0, 0); expect(s.f[1].state).toBe('thrown');
      for (let i = 0; i < at; i++) step(s, 0, 0); if (how === 'ko') s.f[1].hp = 5; else s.timer = 1;
      let g = 0; while (s.phase === 'fight' && g++ < 300) step(s, 0, 0); for (let i = 0; i < 210; i++) step(s, 0, 0); expect(s.round, how + at).toBe(2); expect(s.f.every((f) => f.throwPose === null && f.move === null && f.follow === 0 && f.y === 0)).toBe(true);
    }
  });
});

it('不同畫面更新率的結果完全相同', () => {
  const go = (fps: number): string => { const r = open('kenji', 60, { meter: 300 }), q = [0, D(2), D(3), D(6, 'LK'), ...Array(22).fill(0), D(5, 'HK'), ...Array(70).fill(0), D(2), 0, D(2, 'LP'), ...Array(8).fill(0), D(5, 'MK'), ...Array(80).fill(0), D(2), D(3), D(6), D(2), D(3), D(6, 'HP'), ...Array(200).fill(0)], st = new FixedStepper(); let i = 0; while (i < q.length) for (let n = st.advance(1000 / fps); n-- > 0 && i < q.length;) r.tick(q[i++]); return JSON.stringify([r.a.x, r.b.x, r.a.meter, r.b.hp, r.hits().map((h) => [h.move, h.damage])]); };
  const b = go(60); for (const f of [24, 30, 75, 120, 144]) expect(go(f)).toBe(b);
});
it('REX 只有自己用到的新欄位', () => { for (const c of CHAR_IDS) if (c !== 'rex') { expect(CHARS[c].jump).toBeUndefined(); for (const m of Object.values(CHARS[c].moves)) expect([m.follow, m.run, m.relift, m.slam, c === 'luna' || c === 'diego' || c === 'nagi' || c === 'akane' || c === 'ganzo' ? undefined : m.near], m.id).toEqual(Array(5).fill(undefined)); } });
