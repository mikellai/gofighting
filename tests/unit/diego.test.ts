import { describe, expect, it } from 'vitest';
import { CpuPlayer } from '../../src/ai/cpu';
import { createMatch, resetRound, step } from '../../src/core/sim';
import { FixedStepper } from '../../src/core/stepper';
import { ATTACK_BUTTONS, Btn, type CharId, type MatchState, type SimEvent } from '../../src/core/types';
import { DIEGO_DAMAGE, DIEGO_S3_LAND } from '../../src/data/diego';
import { CHARS, CHAR_IDS, moveOf } from '../../src/data/moves';
import { SimplePad } from '../../src/input/simple';
import { padStyle } from '../../src/input/touch';
import luna6 from './fixtures/luna6.json';
import { sixBaseline } from './legacykit';
import { Ring } from './kenjikit';
import { D, DiegoRing } from './diegokit';

const M = CHARS.diego.moves, SIDES = [false, true], V = ['l', 'm', 'h', 'ex'] as const, sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);
const dmg = (r: Ring): number[] => r.hits().map((h) => h.damage), denied = (r: Ring): string[] => r.ev.flatMap((e) => (e.type === 'deny' ? [e.reason] : []));
const ring = (gap = 45, o: ConstructorParameters<typeof Ring>[2] = {}): DiegoRing => new DiegoRing('nagi', gap, { meter: 300, ...o }).never();

describe('LUNA 不受影響', () => { it('資料、電腦設定、全部招式的左右攻防與對戰紀錄和 DIEGO 改版前逐位元相同', () => { expect(JSON.parse(JSON.stringify(sixBaseline('luna')))).toEqual(luna6); }, 60_000); });

describe('普通技與方向技', () => {
  it('基本數值；六鍵站蹲空共 18 種都打得到', () => {
    expect([ring().a.hp, CHARS.diego.dashRate]).toEqual([1050, 1.3]);
    for (const left of SIDES) for (const b of ATTACK_BUTTONS) for (const p of ['5', '2', 'j']) {
      const r = ring(p === 'j' ? 100 : 45, { left }); if (p === 'j') r.dir(9, 2).until((q) => q.a.state === 'air' && q.a.vy > 0 && q.a.y > -62); r.dir(p === '2' ? 2 : 5, 1, b).wait(55);
      expect(r.moves(), p + b).toEqual([p + b]); expect(dmg(r), `${p}${b} ${left}`).toEqual([DIEGO_DAMAGE[b]]);
    }
  });
  it('6+MP、6+HP、4+MP 出方向技；下砸拳破蹲防；後撤反勾先退再打', () => {
    for (const left of SIDES) for (const [d, b, id, n] of [[6, 'MP', 'diego_step', 85], [6, 'HP', 'diego_drop', 115], [4, 'MP', 'diego_counter', 80]] as const) { const r = ring(50, { left }); r.dir(d, 1, b).wait(70); expect([r.moves(), dmg(r)]).toEqual([[id], [n]]); }
    for (const [p, hit] of [['crouch', true], ['stand', false]] as const) { const r = new DiegoRing('nagi', 45, { wall: true }).block(p); r.dir(6, 1, 'HP').wait(60); expect(r.hits().length > 0).toBe(hit); }
    const r = ring(200), x = r.a.x; r.dir(4, 1, 'MP').wait(12); expect(x - r.a.x).toBeGreaterThan(14);
  });
});

describe('特殊技', () => {
  it.each(V.flatMap((v, i) => [['s1', v, [85, 115, 145, 180][i], [1, 1, 1, 2][i]], ['s2', v, [75, 105, 135, 165][i], [1, 1, 1, 2][i]], ['s3', v, [90, 120, 150, 185][i], [1, 1, 2, 3][i]], ['s4', v, [80, 105, 130, 160][i], 1]] as const))('%s_%s：總傷 %i、%i 段', (id, v, total, n) => {
    for (const left of SIDES) { const r = ring(id === 's3' ? 42 : 55, { left }); r.use(`diego_${id}_${v}`).wait(130); expect([sum(dmg(r)), dmg(r).length]).toEqual([total, n]); expect(r.chained).toBe(true); expect(r.a.meter).toBe(v === 'ex' ? 250 : 300); expect(r.a.state).toBe('idle'); }
  });
  it('後蓄、下蓄 44 步不成立、45 步成立', () => {
    for (const [d, end, b, re] of [[4, 6, 'LP', /s1/], [4, 6, 'LK', /s2/], [2, 8, 'LP', /s3/]] as const) for (const [n, ok] of [[44, false], [45, true]] as const) { const r = ring(300).dir(d, n).dir(end, 1, b).wait(6); expect(r.moves().some((m) => re.test(m)), `${d} ${n}`).toBe(ok); }
  });
  it('EX 剛好 50 氣可用；不足時不出招並提示', () => { const a = ring(300, { meter: 50 }).use('diego_s1_ex').wait(60); expect([a.moves(), a.a.meter]).toEqual([['diego_s1_ex'], 0]); const b = ring(300, { meter: 49 }).use('diego_s1_ex').wait(60); expect(denied(b)).toEqual(['meter']); expect(b.moves().some((m) => m.startsWith('diego_s1'))).toBe(false); });
  it('腹拳破站防、被蹲防；突拳兩種防禦都擋得住；EX 腹拳擊倒', () => {
    for (const [id, p, hit] of [['diego_s2_m', 'stand', true], ['diego_s2_m', 'crouch', false], ['diego_s1_m', 'stand', false], ['diego_s1_m', 'crouch', false]] as const) { const r = new DiegoRing('nagi', 60, { wall: true }).block(p); r.use(id).wait(60); expect([id, p, r.hits().length > 0]).toEqual([id, p, hit]); }
    const r = ring(55).use('diego_s2_ex').until((q) => q.hits().length === 2); r.wait(12); expect(r.b.state).toBe('airhit');
  });
  it('普通跳躍不會誤出上勾拳；上勾拳能對空，落空有落地硬直', () => {
    expect(ring(300).dir(9, 3).wait(60).moves()).toEqual([]);
    const r = ring(300).use('diego_s3_h'); r.until((q) => q.a.y < 0).until((q) => q.a.y === 0); let n = 0; while (r.a.state === 'attack') { r.tick(); n++; } expect(n).toBeGreaterThanOrEqual(DIEGO_S3_LAND.H - 1);
    const air = ring(44).dir(2, 45); Object.assign(air.b, { state: 'air', y: -60, vy: 0.5, vx: 0 }); air.end([8], ['HP']).wait(30); expect(dmg(air).length).toBeGreaterThan(0);
  });
  it('EX 上勾拳起手 5 步無敵，其他版本沒有', () => { expect(V.map((v) => M[`diego_s3_${v}`].invuln)).toEqual([undefined, undefined, undefined, 5]); });
  it('S4：閃身幾步內飛行物穿過且不消失；出拳後會被打中', () => {
    const go = (at: number): { hit: boolean; alive: boolean } => {
      const r = new DiegoRing('rin', 330, { meter: 300 }).never(); r.b.meter = 300; r.ev = []; const P = [[2], [3], [6, 'MP']] as const; let n = -1;
      for (let i = 0; i < 160; i++) { const k = P[i], q = r.s.shots[0]; let mine = 0; if (q && n < 0 && (q.x - r.a.x) * r.a.facing < at) n = 0; if (n >= 0 && n < 3) { mine = D([2, 1, 4][n], r.a.facing, ...(n === 2 ? (['HP'] as const) : [])); n++; } r.ev.push(...step(r.s, mine, k ? D(k[0], r.b.facing, ...(k[1] ? [k[1]] : [])) : 0).events); if (q && (q.x - r.a.x) * r.a.facing < -30) return { hit: false, alive: true }; }
      return { hit: r.ev.some((e) => e.type === 'hit' && e.attacker === 1), alive: r.s.shots.length > 0 }; };
    const all = Array.from({ length: 26 }, (_, i) => go(40 + i * 5)); expect(all.some((x) => !x.hit && x.alive)).toBe(true); expect(all.some((x) => x.hit)).toBe(true);
    expect(V.map((v) => { const q = M[`diego_s4_${v}`].shotproof!; return q.to - q.from + 1; })).toEqual([3, 5, 7, 10]);
  });
});

describe('EX 突拳的一次抗擊', () => {
  /** 出招第 t 步時，讓對手的某一招正好打到 */
  const clash = (id: string, t: number, foe = '5LP'): DiegoRing => { const r = ring(50).use(id).until((q) => q.a.moveT >= 1 && !!q.a.move?.startsWith('diego_s1')); while (r.a.moveT < t - 1) r.tick(); r.ev = []; const m = moveOf('nagi', foe); Object.assign(r.b, { state: 'attack', move: foe, moveT: m.startup, attackId: 900, segHit: 0 }); r.b.x = r.a.x + 46 * r.a.facing; r.tick(); return r; };
  const took = (r: DiegoRing): boolean => r.ev.some((e) => e.type === 'hit' && e.attacker === 1);
  it('1～5 步吸收一次普通攻擊：扣血、不中斷；第 6 步起與一般版都會被打斷', () => {
    for (const t of [2, 3, 5]) { const r = clash('diego_s1_ex', t); expect([t, took(r), r.a.state, r.a.hp < 1050]).toEqual([t, true, 'attack', true]); }
    const late = clash('diego_s1_ex', 7); expect([took(late), late.a.state]).toEqual([true, 'hitstun']); const n = clash('diego_s1_h', 3); expect([took(n), n.a.state]).toEqual([true, 'hitstun']);
  });
  it('第二下、特殊技與超必殺擋不住', () => {
    const r = clash('diego_s1_ex', 2); while (r.s.hitstop > 0) r.tick(); Object.assign(r.b, { state: 'attack', move: '5LP', moveT: moveOf('nagi', '5LP').startup, attackId: 901, segHit: 0 }); r.tick(); expect(r.a.state).toBe('hitstun');
    expect(clash('diego_s1_ex', 3, 'nagi_special1').a.state).not.toBe('attack');
  });
});

describe('S5 極限迴旋拳：按住重拳＋重腳', () => {
  const lv = (r: DiegoRing): string[] => r.moves().filter((m) => m.startsWith('diego_s5'));
  it.each([[29, 0], [30, 1], [59, 1], [60, 2], [89, 2], [90, 3], [119, 3], [120, 4], [300, 4]])('按住 %i 步放開為 %i 級', (n, want) => { const r = ring(300).spin(n).wait(60); expect(lv(r)).toEqual(want ? [`diego_s5_${want}`] : []); expect(r.moves().filter((m) => !m.startsWith('diego_s5'))).toEqual([]); });
  it('四級傷害，單段；只有 4 級擊倒；強化 1.15 倍', () => {
    [90, 125, 165, 210].forEach((d, i) => { for (const left of SIDES) { const r = ring(60, { left }).spin(30 * (i + 1)).wait(25); expect(dmg(r)).toEqual([d]); expect(r.b.state === 'airhit').toBe(i === 3); } });
    const r = ring(60, { boost: true }).spin(60).wait(60); expect([dmg(r), r.a.boost]).toEqual([[144], false]);
  });
  it('放開任一鍵都只出一次；剩下那顆繼續按住或再放開都不再出招', () => { for (const k of ['HP', 'HK'] as const) { const r = ring(300).spin(60, 5, k).dir(5, 40, k).wait(60); expect(r.moves()).toEqual(['diego_s5_2']); } });
  it('兩鍵相差 3 步內都成立；相差 4 步以上是普通攻擊', () => {
    for (const first of ['HP', 'HK'] as const) for (const gap of [0, 1, 2, 3]) { const r = ring(300).dir(5, gap, first).dir(5, 60, 'HP', 'HK').wait(60); expect(lv(r), `${first} ${gap}`).toEqual(['diego_s5_2']); expect(r.a.state).toBe('idle'); }
    const r = ring(300).dir(5, 5, 'HP').dir(5, 70, 'HP', 'HK').wait(60); expect(lv(r)).toEqual([]); expect(r.moves()[0]).toBe('5HP');
  });
  it('單按重拳、重腳仍是普通技，沒有延遲', () => { for (const b of ['HP', 'HK'] as const) { const r = ring(300).dir(5, 1, b); expect(r.a.move).toBe(`5${b}`); } });
  it('按住時其他四鍵、移動、防禦與方向蓄力照常；同按兩重鍵不會變成 EX 或普通技', () => {
    for (const b of ['LP', 'MP', 'LK', 'MK'] as const) { const r = ring(300).dir(5, 20, 'HP', 'HK').dir(5, 1, 'HP', 'HK', b).dir(5, 50, 'HP', 'HK'); expect(r.moves()).toEqual([`5${b}`]); expect(r.a.wind!.n).toBe(71); r.wait(50); expect(lv(r)).toEqual(['diego_s5_2']); }
    const w = ring(300), x = w.a.x; w.dir(6, 20, 'HP', 'HK'); expect(w.a.x).toBeGreaterThan(x + 20);
    const c = ring(300).dir(4, 46, 'HP', 'HK').dir(6, 1, 'HP', 'HK', 'MP').dir(5, 5, 'HP', 'HK'); expect(c.moves()).toEqual(['diego_s1_m']); expect(c.a.meter).toBe(300);
  });
  it('出招途中放開：5 步內能行動才出招，逾時清除；不能取消硬直', () => {
    const r = ring(300).dir(5, 60, 'HP', 'HK').dir(5, 1, 'HP', 'HK', 'MP').dir(5, 4, 'HP', 'HK').wait(60); expect(r.moves()).toEqual(['5MP']);
    const q = ring(300).dir(5, 60, 'HP', 'HK').dir(5, 1, 'HP', 'HK', 'MP'); q.until((z) => z.a.moveT >= 24, 60, Btn.HP | Btn.HK); q.wait(40); expect(q.moves()).toEqual(['5MP', 'diego_s5_2']);
  });
  it('被打中、回合重置、KO 後清除；之後放開不出招', () => {
    const r = ring(300).dir(5, 60, 'HP', 'HK'); r.b.x = r.a.x + 45; r.ev = []; r.ev.push(...step(r.s, Btn.HP | Btn.HK, Btn.LP).events); for (let i = 0; i < 12; i++) r.tick(Btn.HP | Btn.HK); expect(r.a.state).toBe('hitstun'); expect(r.a.wind!.n).toBe(0); r.dir(5, 60, 'HP', 'HK').wait(40); expect(lv(r)).toEqual([]);
    const q = ring(300).dir(5, 60, 'HP', 'HK'); resetRound(q.s); expect(q.a.wind!.n).toBe(0);
  });
  it('超必殺同一步完成時優先，並清除蓄力', () => { const r = ring(300).dir(4, 60, 'LP').dir(6, 1, 'LP').dir(4, 1, 'LP').dir(6, 1, 'HP', 'HK').wait(5); expect(r.moves().slice(1)).toEqual(['diego_sp1']); expect(r.a.wind!.n).toBe(0); });
  it('打擊停頓時照樣計時；同角色對戰互不共用', () => { const s = createMatch({ p1: 'diego', p2: 'diego', training: true, infiniteMeter: false }); for (let i = 0; i < 40; i++) { if (i === 10) s.hitstop = 8; step(s, Btn.HP | Btn.HK, 0); } expect([s.f[0].wind!.n, s.f[1].wind!.n]).toEqual([40, 0]); });
  it('只有 DIEGO 有雙鍵蓄力', () => { for (const c of CHAR_IDS) expect(createMatch({ p1: c, p2: 'rex', training: true, infiniteMeter: false }).f[0].wind !== null, c).toBe(c === 'diego'); });
});

describe('拳王鬥氣', () => {
  const hold = (n: number): DiegoRing => ring(400).dir(2).dir(5).dir(2, 1, 'MP').dir(5, n - 1, 'MP').wait(40);
  it('按住 60 步完成；中途鬆開或被打斷不完成；只存一層，回合重置清除', () => {
    const done = [58, 59, 60, 61, 62].map((n) => hold(n).a.boost); expect([done[0], done[4]]).toEqual([false, true]); expect(done.filter((x, i) => i && x !== done[i - 1])).toHaveLength(1);
    const r = ring(400).dir(2).dir(5).dir(2, 1, 'MP').dir(5, 20, 'MP'); r.a.state = 'hitstun'; r.a.stun = 10; r.a.move = null; r.dir(5, 50, 'MP'); expect(r.a.boost).toBe(false);
    const q = hold(65); q.dir(2).dir(5).dir(2, 1, 'MP').wait(5); expect(denied(q)).toEqual(['boost']); resetRound(q.s); expect(q.a.boost).toBe(false);
  });
  it.each(['s1', 's2', 's3', 's4'])('%s 一般版執行後消耗；EX 與起手被打斷都保留', (id) => {
    expect(ring(300, { boost: true }).use(`diego_${id}_m`).wait(80).a.boost).toBe(false); expect(ring(300, { boost: true }).use(`diego_${id}_ex`).wait(80).a.boost).toBe(true);
    const c = ring(300, { boost: true }).use(`diego_${id}_m`); c.a.state = 'hitstun'; c.a.stun = 10; c.a.move = null; c.wait(30); expect(c.a.boost).toBe(true);
  });
  it('強化內容：突拳 1.2 倍、腹拳硬直 +4、上勾高 15%、閃拳免疫 +3；超必殺不消耗', () => {
    expect(dmg(ring(55, { boost: true }).use('diego_s1_m').wait(60))).toEqual([138]); expect(M['diego_s2_m+'].hitstun - M.diego_s2_m.hitstun).toBe(4);
    const up = (id: string): number => M[id].hits.at(-1)!.launch![1]; expect((up('diego_s3_m+') / up('diego_s3_m')) ** 2).toBeCloseTo(1.15); expect(M['diego_s4_m+'].shotproof!.to - M.diego_s4_m.shotproof!.to).toBe(3);
    expect(ring(300, { boost: true }).use('diego_sp1').wait(140).a.boost).toBe(true);
  });
});

describe('超必殺', () => {
  it('蓄力 59 步不成立、60 步成立；沒蓄滿或氣不足都不降級', () => {
    for (const [n, ok] of [[59, false], [60, true]] as const) { expect(ring(300).dir(4, n).end([6, 4], []).dir(6, 1, 'HP').wait(5).moves().includes('diego_sp1'), `${n}`).toBe(ok); expect(ring(300).dir(1, n).dir(3).dir(1).dir(9, 1, 'HP').wait(5).moves().includes('diego_sp2'), `${n}`).toBe(ok); }
    const r = ring(300, { meter: 99 }).use('diego_sp1').wait(40); expect(denied(r)).toContain('meter'); expect(r.moves()).not.toContain('diego_sp1');
  });
  it('百裂重砲拳：八段 280，扣 100，約兩秒', () => { for (const left of SIDES) for (const gap of [50, 120]) { const r = ring(gap, { left }).use('diego_sp1').wait(200); expect([dmg(r).length, sum(dmg(r)), r.a.meter]).toEqual([8, 280, 200]); expect(r.chained).toBe(true); } const m = M.diego_sp1; expect(m.startup + m.active + m.recovery + m.freeze!.ticks).toBe(120); });
  it('拳王終極審判：首擊命中才演出，15 段 460、約四秒；被防或落空只收招', () => {
    for (const left of SIDES) for (const gap of [45, 110]) { const r = ring(gap, { left }).use('diego_sp2'), t = r.s.tick; r.until((q) => q.a.state === 'idle', 400); expect([dmg(r).length, sum(dmg(r)), r.count('lock'), r.a.meter]).toEqual([15, 460, 1, 0]); expect(r.s.tick - t).toBeGreaterThanOrEqual(215); expect(r.s.tick - t).toBeLessThanOrEqual(285); }
    const g = new DiegoRing('nagi', 80, { meter: 300 }).block('stand').use('diego_sp2').wait(140); expect([g.count('lock'), g.hits().length, g.a.state, g.a.meter]).toEqual([0, 0, 'idle', 0]); const w = ring(360).use('diego_sp2').wait(140); expect([w.count('lock'), w.a.state]).toEqual([0, 'idle']);
  });
  it('終結把對手打飛；中途 KO 或重置都解除鎖定；牆角不出界', () => {
    const f = ring(60).use('diego_sp2').until((q) => q.hits().length === 15, 400), x = f.b.x; f.wait(25); expect(Math.abs(f.b.x - x)).toBeGreaterThan(40);
    for (const hp of [30, 150, 420]) { const r = ring(60); r.s.cfg.training = false; r.s.timer = 3600; r.b.hp = hp; r.use('diego_sp2').until((q) => q.b.hp === 0, 400); r.wait(260); expect([r.a.y, r.b.y]).toEqual([0, 0]); }
    const q = ring(60).use('diego_sp2').wait(150); resetRound(q.s); for (const z of q.s.f) expect([z.y, z.state, z.throwPose, z.move]).toEqual([0, 'idle', null, null]);
    for (const left of SIDES) for (const id of ['diego_sp2', 'diego_sp1', 'diego_s1_h', 'diego_s3_h']) { const r = ring(60, { wall: true, left }).use(id); for (let i = 0; i < 300; i++) { r.tick(); for (const z of r.s.f) { expect(z.x).toBeGreaterThanOrEqual(14); expect(z.x).toBeLessThanOrEqual(754); expect(z.y).toBeLessThanOrEqual(0); } } }
  });
});

describe('簡易觸控', () => {
  it('S5 按住即蓄力、放開出拳；超必殺短按與長按分開，都要先蓄滿', () => {
    const pad = (): SimplePad => { const p = new SimplePad(); p.style = padStyle('diego'); return p; };
    const r = ring(300), p = pad(); p.down(1, 'S5'); for (let i = 0; i < 70; i++) { if (i === 62) p.end(1); r.tick(p.step()); } r.wait(50); expect(r.moves()).toEqual(['diego_s5_2']);
    for (const [n, want] of [[6, 'diego_sp1'], [30, 'diego_sp2']] as const) { const q = pad(), t = ring(60); t.dir(1, 60); q.down(1, 'SP'); for (let i = 0; i < 50; i++) { if (i === n) q.end(1); t.tick(q.step() | D(1, t.a.facing)); } expect(t.moves()[0]).toBe(want); }
  });
});

describe('連段：真實輸入，對所有對手與左右兩側', () => {
  const COMBOS: [string, number, number, (r: DiegoRing) => unknown, string[]][] = [
    ['左刺拳→右直拳→幻步閃拳', 40, 0, (r) => r.btn('LP').cancel().btn('MP').until((q) => q.a.move === '5MP').cancel().use('diego_s4_l'), ['5LP', '5MP', 'diego_s4_l']],
    ['蹲輕腳→蹲中腳→重砲突拳', 42, 0, (r) => r.dir(1, 46).dir(1, 1, 'LK').until((q) => q.s.hitstop > 0, 60, D(1, r.a.facing)).dir(1, 1, 'MK').until((q) => q.a.move === '2MK', 60, D(1, r.a.facing)).until((q) => q.s.hitstop > 0, 60, D(1, r.a.facing)).end([6], ['LP']), ['2LK', '2MK', 'diego_s1_l']],
    ['重右勾拳→EX 幻步閃拳', 42, 50, (r) => r.btn('HP').cancel().use('diego_s4_ex'), ['5HP', 'diego_s4_ex']],
    ['蹲中拳→雷霆上勾拳', 36, 0, (r) => r.dir(1, 46).dir(1, 1, 'MP').until((q) => q.s.hitstop > 0, 60, D(1, r.a.facing)).end([8], ['HP']), ['2MP', 'diego_s3_h']],
    ['蹲中拳→百裂重砲拳', 42, 100, (r) => r.dir(1, 61).dir(1, 1, 'MP').until((q) => q.s.hitstop > 0, 60, D(1, r.a.facing)).end([6, 4, 6], ['HP']), ['2MP', 'diego_sp1']],
    ['蹲中拳→拳王終極審判', 42, 300, (r) => r.dir(1, 61).dir(1, 1, 'MP').until((q) => q.s.hitstop > 0, 60, D(1, r.a.facing)).end([3, 1, 9], ['HP']), ['2MP', 'diego_sp2']],
  ];
  it.each(COMBOS)('%s', (_n, gap, meter, run, moves) => {
    for (const foe of CHAR_IDS) for (const left of SIDES) { const r = new DiegoRing(foe, gap, { left, meter }); run(r); r.wait(300); expect(r.moves(), `${foe} ${left}`).toEqual(moves); expect(r.chained, `${foe} ${left} ${r.hits().map((h) => h.move)}`).toBe(true); expect(new Set(r.hits().map((h) => h.move.replace(/_rush$/, ''))).size).toBe(moves.length); }
  });
});

describe('電腦與確定性', () => {
  it('電腦會用全部招式，極限迴旋拳有兩種以上等級；同種子結果相同', () => {
    const used: Record<string, number> = {}; let through = 0;
    const game = (b: CharId, g: number): string => { const s: MatchState = createMatch({ p1: 'diego', p2: b, training: false, infiniteMeter: false }), c = [new CpuPlayer(0, 'hard', g), new CpuPlayer(1, 'normal', g + 900)] as const;
      for (let i = 0; s.phase !== 'matchEnd' && i < 60_000; i++) { const ev: SimEvent[] = step(s, c[0].next(s), c[1].next(s)).events; for (const e of ev) if (e.type === 'moveStart' && e.who === 0) used[e.move] = (used[e.move] ?? 0) + 1; const f = s.f[0]; if (f.move?.startsWith('diego_s4') && f.moveT < 14 && s.shots.some((q) => q.owner === 1 && Math.abs(q.x - f.x) < 20)) through++; }
      return JSON.stringify([s.winner, s.tick, s.f.map((f) => [f.hp, f.x])]); };
    for (const b of CHAR_IDS) for (let g = 1; g <= 4; g++) game(b, g); expect(game('rin', 9)).toBe(game('rin', 9)); console.log('DIEGO 電腦用招', used, '穿過飛行物', through);
    for (const id of ['diego_s1_m', 'diego_s2_m', 'diego_s3_h', 'diego_s4_m', 'diego_s5_1', 'diego_s5_2', 'diego_s5_3', 'diego_ch', 'diego_sp1', 'diego_sp2', 'diego_step', 'diego_drop', 'diego_counter']) expect(Object.keys(used)).toContain(id); expect(through).toBeGreaterThan(0);
  }, 60_000);
  it('30／60／120 fps 的邏輯結果相同', () => { const run = (fps: number): string => { const s = createMatch({ p1: 'diego', p2: 'nagi', training: true, infiniteMeter: false }); let n = 0; const st = new FixedStepper(), one = (): void => { step(s, n < 65 ? Btn.HP | Btn.HK : 0, 0); n++; }; for (let i = 0; i < 2 * fps; i++) for (let k = st.advance(1000 / fps); k > 0; k--) one(); while (n < 130) one(); return JSON.stringify(s); }; expect(run(30)).toBe(run(60)); expect(run(120)).toBe(run(60)); });
  it('強化版與一般版的編號成對；舊編號查得到新招', () => { for (const id of Object.keys(M)) if (id.endsWith('+')) expect(M[id.slice(0, -1)], id).toBeDefined(); expect(moveOf('diego', 'diego_super').id).toBe('diego_sp1'); });
});
