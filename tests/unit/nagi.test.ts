import { describe, expect, it } from 'vitest';
import { CpuPlayer } from '../../src/ai/cpu';
import { TrainingDummy } from '../../src/ai/dummy';
import { createMatch, resetRound, step } from '../../src/core/sim';
import { Btn, type CharId, type InputMask, type MatchState, type SimEvent } from '../../src/core/types';
import { hurtBoxes } from '../../src/core/boxes';
import { overlaps } from '../../src/core/geometry';
import { edgeGap, edgeHits, strikeOf, surfOf } from '../../src/core/weapon';
import { CHARS, CHAR_IDS, moveOf } from '../../src/data/moves';
import { NAGI_DAMAGE, NAGI_PARRY, NAGI_SURGE } from '../../src/data/nagi';
import { Ring } from './kenjikit';
import { sixBaseline } from './legacykit';
import diego6 from './fixtures/diego6.json';

const { U, D, L, R, LP, MP, HP, LK, MK, HK } = Btn;
type Plan = readonly (readonly [InputMask, number])[];
/** 雙方各照一份按鍵表行動 */
class Duel {
  s: MatchState; ev: (SimEvent & { at: number })[] = []; private i = 0;
  constructor(foe: CharId, gap: number, readonly p1: Plan = [], readonly p2: Plan = [], o: { meter?: number; left?: boolean; x?: number; me?: CharId } = {}) {
    this.s = createMatch({ p1: o.me ?? 'nagi', p2: foe, training: true, infiniteMeter: false, noGain: true }); const x = o.x ?? 384 - gap / 2;
    this.s.f[0].x = o.left ? 768 - x : x; this.s.f[1].x = o.left ? 768 - x - gap : x + gap; this.s.f[0].meter = this.s.f[1].meter = o.meter ?? 0; step(this.s, 0, 0); this.left = !!o.left;
  }
  private left: boolean;
  private at(p: Plan): InputMask { let k = this.i; for (const [m, n] of p) { if (k < n) return this.left ? (m & ~(L | R)) | (m & L ? R : 0) | (m & R ? L : 0) : m; k -= n; } return 0; }
  run(n: number): this { for (let j = 0; j < n; j++) { const at = this.i; const r = step(this.s, this.at(this.p1), this.at(this.p2)); this.i++; this.ev.push(...r.events.map((e) => ({ ...e, at }))); } return this; }
  get a() { return this.s.f[0]; } get b() { return this.s.f[1]; }
  of<T extends SimEvent['type']>(t: T): (Extract<SimEvent, { type: T }> & { at: number })[] { return this.ev.filter((e) => e.type === t) as never; }
  moves(who: 0 | 1 = 0): string[] { return this.of('moveStart').filter((e) => e.who === who).map((e) => e.move); }
}
const ring = (gap = 45, o: ConstructorParameters<typeof Ring>[2] = {}, foe: CharId = 'kenji'): Ring => { const r = new Ring(foe, gap, { ...o, me: 'nagi' }); r.guard = 'never'; return r; };
const V = ['l', 'm', 'h', 'ex'] as const, P2 = { l: LP, m: MP, h: HP, ex: LP | MP }, K2 = { l: LK, m: MK, h: HK, ex: LK | MK };
const QCF = [[D, 2], [D | R, 2]] as const, QCB = [[D, 2], [D | L, 2]] as const, DP = [[R, 2], [D, 2]] as const, RDP = [[L, 2], [D, 2]] as const, RUN = [[R, 2], [0, 2], [R, 2], [0, 1]] as const;

describe('DIEGO 不受影響', () => { it('資料、電腦設定、全部招式的左右攻防與對戰紀錄和 NAGI 改版前逐位元相同', () => { expect(JSON.parse(JSON.stringify(sixBaseline('diego')))).toEqual(diego6); }, 60_000); });

describe('普通技與方向技', () => {
  it('六鍵傷害符合規格，站、蹲、空中都打得到', () => {
    for (const b of ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'] as const) {
      const r = ring(60); r.btn(b).wait(70); expect(r.hits().map((h) => h.damage), `5${b}`).toEqual([NAGI_DAMAGE[b]]);
      const c = ring(56); c.btn(b, 2).wait(70); expect(c.hits().map((h) => h.damage), `2${b}`).toEqual([NAGI_DAMAGE[b]]);
    }
    for (const b of ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'] as const) { let n = 0; for (let t = 4; t < 34; t++) { const q = new Duel('kenji', 62, [[U, 2], [0, t], [Btn[b], 1]]).run(90); if (q.of('hit').length) { n++; expect(q.of('hit').map((h) => h.damage)).toEqual([NAGI_DAMAGE[b]]); } } expect(n, `j${b}`).toBeGreaterThan(0); }
  });
  it.each([['nagi_thrust', R | MP, 95], ['nagi_crash', R | HP, 180], ['nagi_ebb', L | MP, 90], ['nagi_hilt', R | MK, 65]] as const)('%s：左右都打中一次，傷害 %s', (id, m, dmg) => {
    for (const left of [false, true]) { const q = new Duel('kenji', 58, [[m, 1]], [], { left }).run(90); expect(q.moves()).toEqual([id]); expect(q.of('hit').map((h) => h.damage)).toEqual([dmg]); }
  });
  it('斷浪重斬破蹲防；刀柄擊沒有刀刃判定', () => {
    const q = new Duel('kenji', 58, [[R | HP, 1]], [[D | R, 80]]).run(80); expect(q.of('hit')).toHaveLength(1); expect(moveOf('nagi', 'nagi_hilt').blade).toBeUndefined();
  });
});

describe('武器判定', () => {
  it('膠囊與線段幾何', () => {
    const e = { ax: 0, ay: 0, bx: 50, by: 0 }; expect(edgeHits(e, 2, { x: 51, y: -5, w: 10, h: 10 })).not.toBeNull(); expect(edgeHits(e, 2, { x: 53, y: -5, w: 10, h: 10 })).toBeNull();
    expect(edgeGap(e, { ax: 25, ay: -10, bx: 25, by: 10 })).toMatchObject({ d: 0, x: 25, y: 0 }); expect(edgeGap(e, { ax: 0, ay: 7, bx: 50, by: 7 }).d).toBe(7);
  });
  it('只有有效斬擊有刀刃判定；首個有效步不掃掠，之後才插值', () => {
    for (const b of ['5MP', '5HP', 'nagi_s4_m', 'nagi_sp1']) { const m = moveOf('nagi', b), f = ring().a; f.state = 'attack'; f.move = b; f.segHit = 0; for (let t = 1; t <= m.startup + m.active + m.recovery; t++) { f.moveT = t; const s = strikeOf(f, f.x, f.y), on = m.hits.some((h) => t >= m.startup + h.from && t <= m.startup + h.to); expect(!!s, `${b} ${t}`).toBe(on); if (t === m.startup + 1) expect(s!.sweep).toHaveLength(1); if (t === m.startup + 2) expect(s!.sweep.length).toBeGreaterThan(1); } }
    for (const id of ['5LK', '5MK', '5HK', 'nagi_hilt', 'nagi_s5_m', 'nagi_ch', 'nagi_parry', 'nagi_recoil', 'nagi_clash']) expect(moveOf('nagi', id).blade, id).toBeUndefined();
  });
  it('每招、每個目標、每段只扣一次血，左右相同', () => {
    for (const foe of CHAR_IDS) for (const m of Object.values(CHARS.nagi.moves).filter((x) => x.kind === 'normal' && x.stance !== 'air')) {
      const go = (left: boolean): number[] => { const q = new Duel(foe, 56, [], [], { left }); q.a.buffer = { button: m.command.slice(-2) as 'LP', ttl: 5, crouch: m.stance === 'crouch', ...(m.id.startsWith('nagi') && { special: m.id }) }; return q.run(90).of('hit').map((h) => h.damage); };
      const r = go(false); expect(go(true), `${m.id} 對 ${foe}`).toEqual(r); expect(r.length, `${m.id} 對 ${foe}`).toBe(1);
    }
  });
});

describe('特殊技', () => {
  const DMG = { s1: [70, 90, 110, 150], s2: [95, 125, 155, 190], s3: [100, 130, 160, 195], s4: [100, 130, 165, 200] };
  const keys = (id: string, v: (typeof V)[number]): Plan => id === 's1' ? [...QCF, [R | P2[v], 1]] : id === 's2' ? [...DP, [D | R | P2[v], 1]] : id === 's3' ? [...RUN, ...DP, [D | R | P2[v], 1]] : [...RDP, [D | L | P2[v], 1]];
  for (const [id, dmg] of Object.entries(DMG)) it(`${id}：輕中重與 EX 的總傷害，左右相同；EX 扣 50`, () => {
    V.forEach((v, i) => { for (const left of [false, true]) { const q = new Duel('kenji', id === 's1' ? 130 : id === 's3' ? 110 : 52, keys(id, v), [], { left, meter: 60 }).run(190); expect(q.moves().filter((x) => x.startsWith('nagi')), `${id}_${v}`).toEqual([`nagi_${id}_${v}`]); expect(q.of('hit').reduce((n, h) => n + h.damage, 0), `${id}_${v} ${left}`).toBe(dmg[i]); expect(q.a.meter).toBe(v === 'ex' ? 10 : 60); } });
  });
  it('昇斬：前衝中優先 S3，站立時是 S2；EX 起手 1～5 步無敵', () => {
    expect(new Duel('kenji', 200, [...RUN, ...DP, [D | R | HP, 1]]).run(30).moves()).toEqual(['nagi_s3_h']); expect(new Duel('kenji', 200, [...DP, [D | R | HP, 1]]).run(30).moves()).toEqual(['nagi_s2_h']);
    expect(moveOf('nagi', 'nagi_s2_ex').invuln).toBe(5); expect(moveOf('nagi', 'nagi_s2_h').invuln).toBeUndefined();
  });
  it('裂地斬打得到中距離；裂地衝擊碰到就受傷，只算一次，也守得住', () => {
    const run = (v: 'l' | 'm' | 'h', foe: 'kenji' | 'ganzo' | 'rin', gap: number, left = false, low = false): Duel => new Duel(foe, gap, keys('s4', v), low ? [[D, 200]] : [], { left, x: 200 });
    for (const [v, far, dmg] of [['l', 150, 100], ['m', 180, 130], ['h', 200, 165]] as const) for (const foe of ['kenji', 'ganzo', 'rin'] as const) for (const left of [false, true]) for (const low of [false, true]) for (let gap = 40; gap <= 260; gap += 10) {
      const q = run(v, foe, gap, left, low), tag = `${v} ${foe} ${gap} ${left} ${low}`; let touch = false;
      for (let i = 0; i < 90; i++) { q.run(1); if (surfOf(q.a).some((w) => w.box && hurtBoxes(q.b).some((h) => overlaps(w.box!, h)))) touch = true; }
      const d = q.of('hit').map((h) => h.damage); expect(touch, tag).toBe(false); if (gap <= far) expect(d, tag).toEqual([dmg]); else expect(d.length, tag).toBeLessThan(2); if (gap >= 250) expect(d, tag).toEqual([]);
    }
    const g = new Duel('kenji', 130, keys('s4', 'm'), [[R, 90]]).run(90); expect(g.of('hit')).toHaveLength(0); expect(g.of('block')).toHaveLength(1);
  });
  it('裂地斬破蹲防、站防擋得住', () => { const go = (g: InputMask): number => new Duel('kenji', 60, keys('s4', 'm'), [[g, 90]]).run(90).of('hit').length; expect(go(D | R)).toBe(1); expect(go(R)).toBe(0); });
  it('虛招：起手和 S1 同樣的前三格時間，沒有判定與飛行物，不耗氣', () => {
    for (const v of ['l', 'm', 'h'] as const) { const q = new Duel('kenji', 60, [...QCF, [R | K2[v], 1]], [], { meter: 60 }).run(60); expect(q.moves()).toEqual([`nagi_s5_${v}`]); expect([q.of('launch').length, q.of('hit').length, q.a.meter]).toEqual([0, 0, 60]); }
  });
  it('能量不足的 EX 不會出招，也不會退成一般版', () => { const q = new Duel('kenji', 200, [...QCF, [R | LP | MP, 1]], [], { meter: 49 }).run(20); expect(q.of('deny')[0]).toMatchObject({ reason: 'meter', need: 50 }); expect(q.moves().filter((x) => x.startsWith('nagi'))).toEqual([]); });
  it('龍捲同時只能有一顆', () => { const q = new Duel('kenji', 500, [...QCF, [R | LP, 1], [0, 50], ...QCF, [R | LP, 1]], [], { x: 60 }).run(75); expect(q.of('launch')).toHaveLength(1); });
});

describe('逆潮返', () => {
  const shot = (foe: CharId, id: string, v: (typeof V)[number]): Duel => {
    for (let w = 2; w < 80; w += 2) { const q = new Duel(foe, 230, [[0, w], ...QCB, [L | K2[v], 1]], [], { meter: 60 }); q.b.buffer = { special: id, button: moveOf(foe, id).command.includes('K') ? 'LK' : 'LP', ttl: 5, crouch: false }; q.run(w + 30); if (q.of('reflect').length) return q.run(170); } throw new Error(`${id} 沒有反射成功`);
  };
  it.each([['kenji', 'kenji_s1_m'], ['rin', 'rin_s1_m'], ['rex', 'rex_s1_m'], ['victor', 'victor_s1_m'], ['ganzo', 'ganzo_special2'], ['sumire', 'sumire_special1'], ['nagi', 'nagi_s1_m']] as const)('彈回 %s 的 %s，只反射一次，傷害算反射者', (foe, id) => {
    const q = shot(foe, id, 'm'); expect(q.of('reflect')).toHaveLength(1); expect(q.a.hp).toBe(CHARS.nagi.hp); const h = q.of('hit'); if (foe !== 'ganzo') expect(h.length).toBeGreaterThan(0);      // 爐火射程短，彈回後沿用剩下的射程，可能到不了
    expect(h.every((x) => x.attacker === 0)).toBe(true);
  });
  it('傷害倍率 1／1.05／1.1／1.25', () => {
    const base = moveOf('sumire', 'sumire_special1').hits[0].damage; expect(V.map((v) => shot('sumire', 'sumire_special1', v).of('hit')[0].damage)).toEqual([1, 1.05, 1.1, 1.25].map((k) => Math.round(base * k)));
  });
  it('擋不了近戰與超必殺', () => {
    const q = new Duel('kenji', 50, [[0, 2], ...QCB, [L | MK, 1]], [[0, 8], [MP, 1]]).run(50); expect(q.of('hit').some((h) => h.attacker === 1)).toBe(true);
    for (let w = 0; w < 90; w += 3) { const s = new Duel('kenji', 230, [[0, w], ...QCB, [L | HK, 1]], [], { meter: 100 }); s.b.buffer = { super: 'kenji_sp1', button: 'HP', ttl: 5, crouch: false }; expect(s.run(w + 60).of('reflect')).toHaveLength(0); }
  });
});

describe('怒濤解放', () => {
  const charge = (n: number, tail: Plan = []): Duel => new Duel('kenji', 400, [[D, 2], [0, 1], [D | LP, 1], [LP, n - 1], ...tail], [], { x: 100 });
  it('滿 60 步才成立，提前放開沒有效果', () => {
    const last = (n: number): number => { const q = charge(n).run(140); return q.of('surge').filter((e) => e.on).length; };
    const min = [...Array(12).keys()].map((i) => i + 55).find((n) => last(n) > 0)!; expect(min).toBe(60); expect(last(min - 1)).toBe(0);
  });
  it('持續 480 步、冷卻 720 步，期間不能再發動，回合重置後清空', () => {
    const q = charge(70); while (!q.a.surge) q.run(1); expect(q.a.surge).toBe(NAGI_SURGE.ticks); q.run(479); expect(q.a.surge).toBe(1); q.run(1); expect([q.a.surge, q.a.surgeCool]).toEqual([0, 720]); q.run(720); expect(q.a.surgeCool).toBe(0);
    q.a.surgeCool = 1; const z = new Duel('kenji', 400, [[D, 2], [0, 1], [D | LP, 1], [LP, 70]], [], { x: 100 }); z.a.surgeCool = 300; z.run(90); expect(z.of('deny')[0].reason).toBe('surge'); expect(z.of('surge')).toHaveLength(0);
    z.a.surge = 200; resetRound(z.s); expect([z.a.surge, z.a.surgeCool]).toEqual([0, 0]);
  });
  it('被打中會中斷', () => { const q = new Duel('kenji', 60, [[D, 2], [0, 1], [D | LP, 1], [LP, 90]], [[0, 20], [LP, 1]]).run(110); expect(q.of('surge')).toHaveLength(0); expect(q.a.hp).toBeLessThan(CHARS.nagi.hp!); });
  it('斬擊與一般版 S1～S4 為 1.2 倍；踢擊、方向技、EX 與超必殺不變', () => {
    const go = (id: string): number => { const q = new Duel('kenji', id.startsWith('nagi_s1') ? 120 : 52, [], [], { meter: 300 }), m = moveOf('nagi', id); q.a.surge = 400; q.a.buffer = m.kind === 'super' ? { super: id, button: 'HP', ttl: 5, crouch: false } : m.kind === 'special' || id.startsWith('nagi') ? { special: id, button: 'LP', ttl: 5, crouch: false } : { button: id.slice(1) as 'LP', ttl: 5, crouch: id[0] === '2' }; return q.run(330).of('hit').reduce((n, h) => n + h.damage, 0); };
    for (const [id, d] of [['5LP', 54], ['5MP', 102], ['5HP', 198], ['nagi_s2_l', 114], ['nagi_s3_m', 156], ['nagi_s4_m', 156]] as const) expect(go(id), id).toBe(d);
    for (const [id, d] of [['5HK', 95], ['nagi_thrust', 95], ['nagi_s1_ex', 150], ['nagi_s4_ex', 200], ['nagi_sp1', 290], ['nagi_sp2', 470]] as const) expect(go(id), id).toBe(d);
  });
});

describe('彈刀、碰撞與反彈', () => {
  const parry = (w: number, atk: InputMask = MP, foe: CharId = 'nagi'): Duel => new Duel(foe, 80, [[0, w], [R | LP | MP, 1]], [[atk, 1]]).run(70);
  it('有效 6 步：5MP 起手 10 步，早或晚一步就會被打中', () => {
    const ok = [...Array(14).keys()].filter((w) => parry(w).of('parry').length); expect(ok).toHaveLength(NAGI_PARRY.active); expect(ok).toEqual([2, 3, 4, 5, 6, 7]);
    const q = parry(5); expect(q.of('parry')[0]).toMatchObject({ who: 0, blade: true }); expect([q.a.hp, q.b.hp, q.of('hit').length]).toEqual([1050, 1050, 0]);
  });
  it('只接刀刃：踢擊、刀柄擊、沒有刀刃資料的角色都接不到；雙方同時彈刀不會互相觸發', () => {
    for (const m of [MK, LK, R | MK]) for (let w = 0; w < 12; w++) expect(parry(w, m).of('parry')).toHaveLength(0); for (let w = 0; w < 12; w++) expect(parry(w, MP, 'akane').of('parry')).toHaveLength(0);
    expect(new Duel('nagi', 80, [[R | LP | MP, 1]], [[L | LP | MP, 1]]).run(60).of('parry')).toHaveLength(0);
  });
  it('S1 完整指令加兩拳是 EX，單純前方加兩拳才是彈刀；落空硬直 24 步', () => {
    expect(new Duel('nagi', 300, [...QCF, [R | LP | MP, 1]], [], { meter: 60 }).run(20).moves()).toEqual(['nagi_s1_ex']);
    const q = new Duel('nagi', 300, [[R | LP | MP, 1]]).run(60); expect(q.moves().at(-1)).toBe('nagi_parry'); const m = moveOf('nagi', 'nagi_parry'); expect([m.startup, m.active, m.recovery]).toEqual([3, 6, 24]);
  });
  it('兩把刀相交：只發生一次、都不扣血、兩人都後退', () => {
    for (const [gap, b] of [[110, MP], [120, MP], [80, HP]] as const) for (const left of [false, true]) { const q = new Duel('nagi', gap, [[b, 1]], [[b, 1]], { left }).run(60); expect(q.of('steel').map((e) => e.kind), `${gap}`).toEqual(['clash']); expect([q.a.hp, q.b.hp]).toEqual([1050, 1050]); expect(Math.abs(q.a.x - q.b.x)).toBeGreaterThan(gap); expect([q.a.state, q.b.state]).toEqual(['idle', 'idle']); }
  });
  it('四鍵兵器角色沒有刀刃資料，不會碰撞', () => { for (const foe of ['akane', 'nera'] as const) expect(new Duel(foe, 90, [[MP, 1]], [[HP, 1]]).run(60).of('steel')).toHaveLength(0); });
  it('重斬被防會反彈，收招多 8 步；中斬不會', () => {
    for (const [b, id] of [[HP, '5HP'], [R | HP, 'nagi_crash']] as const) {
      const q = new Duel('kenji', 56, [[b, 1]], [[R, 90]]); while (!q.of('block').length) q.run(1); expect(q.of('steel').map((e) => e.kind)).toEqual(['recoil']); expect(q.a.move).toBe('nagi_recoil'); const t = moveOf('nagi', id), at = q.of('block')[0].at; let n = 0; while (q.a.state !== 'idle') { q.run(1); if (q.s.hitstop === 0) n++; }
      expect(at).toBeGreaterThan(0); expect(Math.abs(n - (t.active + t.recovery + 8))).toBeLessThanOrEqual(2);
    }
    expect(new Duel('kenji', 56, [[MP, 1]], [[R, 60]]).run(60).of('steel')).toHaveLength(0);
  });
});

describe('超必殺', () => {
  const SP1: Plan = [...QCF, [R, 2], ...QCF, [R | HP, 1]], SP2: Plan = [...QCB, [L, 2], ...QCB, [L | HP, 1]];
  it('天海霸斬三段 60／80／150，耗 100', () => { for (const left of [false, true]) { const q = new Duel('kenji', 80, SP1, [], { meter: 100, left }).run(200); expect(q.of('hit').map((h) => h.damage)).toEqual([60, 80, 150]); expect(q.a.meter).toBe(0); expect(q.b.state === 'down' || q.b.state === 'wakeup' || q.b.state === 'idle').toBe(true); } });
  it('海浪碰到對手就會受傷：任何距離、站蹲、左右，畫面上的浪不會穿過對手卻沒傷害，且每段只算一次', () => {
    for (const foe of ['kenji', 'ganzo', 'rin'] as const) for (const left of [false, true]) for (const low of [false, true]) for (let gap = 40; gap <= 260; gap += 10) {
      const q = new Duel(foe, gap, SP1, low ? [[D, 200]] : [], { meter: 100, left, x: 200 }); const touched = new Set<number>(); const tag = `${foe} ${gap} ${left} ${low}`;
      for (let i = 0; i < 130; i++) { q.run(1); for (const w of surfOf(q.a)) if (w.box && q.b.state !== 'airhit' && hurtBoxes(q.b).some((h) => overlaps(w.box!, h))) touched.add(w.seg); }
      expect([...touched], tag).toEqual([]); const d = q.of('hit').map((h) => h.damage); expect(d.length, tag).toBeLessThanOrEqual(3); expect(new Set(d).size, tag).toBe(d.length); if (gap <= 200) expect(d.reduce((a, b) => a + b, 0), tag).toBe(290);
    }
  });
  it('海浪可以防禦；出招被打斷時浪一起消失', () => {
    const q = new Duel('kenji', 170, SP1, [[R, 200]], { meter: 100 }); q.run(130); expect(q.of('hit')).toHaveLength(0); expect(q.of('block').length).toBeGreaterThan(0);
    q.a.state = 'attack'; q.a.move = 'nagi_sp1'; q.a.moveT = 24; q.a.segHit = 0; expect(surfOf(q.a)).toHaveLength(1); q.a.state = 'hitstun'; expect(surfOf(q.a)).toEqual([]);
  });
  it('海天一線・極：九段 470，只扣一次 300；角落與左右都完整，結束後沒有卡住', () => {
    for (const left of [false, true]) for (const x of [300, 650]) { const q = new Duel('kenji', 90, SP2, [], { meter: 300, left, x }).run(420); expect(q.of('hit').map((h) => h.damage)).toEqual([...Array(8).fill(40), 150]); expect(q.a.meter).toBe(0); expect(q.of('moveStart').filter((e) => e.kind === 'super').length).toBeLessThanOrEqual(2); expect([q.a.state, q.b.state]).toEqual(['idle', 'idle']); for (const f of q.s.f) { expect(f.x).toBeGreaterThanOrEqual(20); expect(f.x).toBeLessThanOrEqual(748); } expect(Math.abs(q.a.x - q.b.x)).toBeGreaterThan(20); }
  });
  it('首擊被防就不進入連斬', () => { const q = new Duel('kenji', 90, SP2, [[R, 200]], { meter: 300 }).run(200); expect(q.of('hit')).toHaveLength(0); expect(q.of('lock')).toHaveLength(0); expect(q.a.state).toBe('idle'); });
  it('連斬途中 KO 會結束回合並清空', () => {
    const s = createMatch({ p1: 'nagi', p2: 'kenji', training: false, infiniteMeter: false }); while (s.phase === 'intro') step(s, 0, 0); s.f[0].x = 300; s.f[1].x = 390; s.f[0].meter = 300; s.f[1].hp = 150; s.f[0].surge = 300; s.f[0].buffer = { super: 'nagi_sp2', button: 'HP', ttl: 5, crouch: false };
    let end = 0; for (let i = 0; i < 1400 && s.round < 2; i++) for (const e of step(s, 0, 0).events) if (e.type === 'roundEnd') end++; expect(end).toBe(1); expect(s.round).toBe(2); expect(s.f.map((f) => [f.move, f.surge ?? 0])).toEqual([[null, 0], [null, 0]]); expect(s.f[1].hp).toBe(1000);
  });
});

describe('電腦與假人', () => {
  it('電腦會用到招式與機制', () => {
    const seen = new Set<string>(); for (const foe of ['kenji', 'rin', 'nagi', 'akane'] as const) for (let g = 0; g < 8; g++) { const s = createMatch({ p1: 'nagi', p2: foe, training: false, infiniteMeter: false }), a = new CpuPlayer(0, 'hard', g + 3), b = new CpuPlayer(1, 'normal', g + 77); for (let i = 0; i < 4500 && s.phase !== 'matchEnd'; i++) for (const e of step(s, a.next(s), b.next(s)).events) if (e.type === 'moveStart' && e.who === 0) seen.add(e.move.replace(/_(l|m|h|ex)$/, '')); else if ((e.type === 'surge' || e.type === 'reflect') && e.who === 0) seen.add(e.type); else if (e.type === 'steel') seen.add(e.kind); }
    for (const k of ['nagi_s1', 'nagi_s2', 'nagi_s3', 'nagi_s4', 'nagi_s5', 'nagi_s6', 'nagi_sp1', 'nagi_sp2', 'nagi_ch', 'nagi_thrust', 'nagi_ebb', 'nagi_hilt', 'surge', 'reflect', 'recoil']) expect([...seen], k).toContain(k);
  });
  it('電腦看到重斬起手會嘗試精準彈刀，而且彈得到', () => {
    let tried = 0, ok = 0; for (let g = 0; g < 200; g++) { const s = createMatch({ p1: 'nagi', p2: 'nagi', training: true, infiniteMeter: false }), c = new CpuPlayer(0, 'hard', g + 1); s.f[0].x = 340; s.f[1].x = 425; for (let i = 0; i < 90; i++) for (const e of step(s, c.next(s), i === 20 ? HP : 0).events) { if (e.type === 'moveStart' && e.who === 0 && e.move === 'nagi_parry') tried++; if (e.type === 'parry' && e.blade) ok++; } }
    expect(tried).toBeGreaterThan(0); expect(ok).toBeGreaterThan(0);
  });
  it('訓練假人：精準彈刀與同步對刀', () => {
    const go = (mode: 'parry' | 'clash', m: InputMask, gap: number): string[] => { const s = createMatch({ p1: 'nagi', p2: 'nagi', training: true, infiniteMeter: false }), d = new TrainingDummy(mode), ev: string[] = []; s.f[0].x = 300; s.f[1].x = 300 + gap; step(s, 0, 0); for (let i = 0; i < 60; i++) ev.push(...step(s, i === 2 ? m : 0, d.next(s, 1)).events.map((e) => e.type)); return ev; };
    for (const m of [MP, HP, D | MP]) expect(go('parry', m, 75), `${m}`).toContain('parry'); expect(go('clash', MP, 145)).toContain('steel'); expect(go('clash', HP, 110)).toContain('steel');
  });
});
