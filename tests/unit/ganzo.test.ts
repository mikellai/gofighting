import { describe, expect, it } from 'vitest';
import { CpuPlayer } from '../../src/ai/cpu';
import { TrainingDummy } from '../../src/ai/dummy';
import { hurtBoxes } from '../../src/core/boxes';
import { chainNow, hammerReady, RECALL } from '../../src/core/hammer';
import { createMatch, resetRound, step } from '../../src/core/sim';
import { Btn, type CharId, type InputMask, type MatchState, type SimEvent } from '../../src/core/types';
import { strikeOf } from '../../src/core/weapon';
import { VIEW_W } from '../../src/data/constants';
import { GANZO_BREATH, GANZO_DAMAGE, GANZO_GRAB_REACH, GANZO_RUSH_FX, GANZO_S2, GANZO_SURGE, GANZO_THROW } from '../../src/data/ganzo';
import { CHARS, CHAR_IDS, maxHp, moveOf, totalTicks } from '../../src/data/moves';
import { artRows, commandRows } from '../../src/scenes/movelist';
import { sixBaseline } from './legacykit';
import akane6 from './fixtures/akane6.json';

const { U, D, L, R, LP, MP, HP, LK, MK, HK } = Btn;
type Plan = readonly (readonly [InputMask, number])[];
const flipMask = (m: InputMask): InputMask => (m & ~(L | R)) | (m & L ? R : 0) | (m & R ? L : 0);
const flip = (p: Plan): Plan => p.map(([m, n]) => [flipMask(m), n] as const);
/** 雙方各照一份按鍵表行動；left 為整場左右鏡射 */
class Duel {
  s: MatchState; ev: (SimEvent & { at: number })[] = []; private i = 0; private left: boolean;
  constructor(foe: CharId, gap: number, readonly p1: Plan = [], readonly p2: Plan = [], o: { meter?: number; left?: boolean; x?: number; me?: CharId } = {}) {
    this.s = createMatch({ p1: o.me ?? 'ganzo', p2: foe, training: true, infiniteMeter: false, noGain: true }); const x = o.x ?? 384 - gap / 2;
    this.s.f[0].x = o.left ? 768 - x : x; this.s.f[1].x = o.left ? 768 - x - gap : x + gap; this.s.f[0].meter = this.s.f[1].meter = o.meter ?? 0; this.left = !!o.left; step(this.s, 0, 0);
  }
  private at(p: Plan): InputMask { let k = this.i; for (const [m, n] of p) { if (k < n) return this.left ? flipMask(m) : m; k -= n; } return 0; }
  run(n: number): this { for (let j = 0; j < n; j++) { const at = this.i, r = step(this.s, this.at(this.p1), this.at(this.p2)); this.i++; this.ev.push(...r.events.map((e) => ({ ...e, at }))); } return this; }
  until(ok: (q: Duel) => boolean, max = 400): this { for (let i = 0; i < max && !ok(this); i++) this.run(1); expect(ok(this)).toBe(true); return this; }
  get a() { return this.s.f[0]; } get b() { return this.s.f[1]; } get h() { return this.a.hammer!; }
  of<T extends SimEvent['type']>(t: T): (Extract<SimEvent, { type: T }> & { at: number })[] { return this.ev.filter((e) => e.type === t) as never; }
  moves(who: 0 | 1 = 0): string[] { return this.of('moveStart').filter((e) => e.who === who).map((e) => e.move); }
  get dmg(): number[] { return this.of('hit').filter((h) => h.attacker === 0).map((h) => h.damage); }
  get total(): number { return this.dmg.reduce((a, b) => a + b, 0); }
}
const V = ['l', 'm', 'h', 'ex'] as const, P = { l: LP, m: MP, h: HP, ex: MP | HP }, K = { l: LK, m: MK, h: HK, ex: LK | MK };
type Ver = (typeof V)[number];
const QCF: Plan = [[D, 2], [D | R, 2]], QCB: Plan = [[D, 2], [D | L, 2]], HCB: Plan = [[R, 2], [D | R, 2], [D, 2], [D | L, 2]];
const tap = (k: InputMask, wait = 2): Plan => [[R | k, 1], [R, wait], [R | k, 1], [R, wait], [R | k, 1]];
const keys = (id: string, v: Ver): Plan => id === 's1' ? tap(P[v]) : id === 's3' ? [...QCB, [L | P[v], 1]] : id === 's4' ? [...HCB, [L | K[v], 1]] : id === 's5' ? [...QCF, [R | K[v], 1]] : [...QCF, [R | P[v], 1]];
const SP1: Plan = [...QCF, [R, 2], ...QCF, [R | HP, 1]], SP2: Plan = [...QCB, [L, 2], ...QCB, [L | HP, 1]], CH: Plan = [[D, 2], [0, 1], [D | LP, 1], [LP, 80]];
/** 跳到對手頭上出泰山震落，之後一直點按輕腳 */
const S2 = (v: Ver, mash = true): Plan => [[R | U, 3], [0, 20], [D | K[v], 1], ...(mash ? Array.from({ length: 50 }, (_, k) => [k % 2 ? LK : 0, 3] as const) : [])];
const own = (q: Duel): string[] => q.moves().filter((x) => x.startsWith('ganzo_s'));

describe('AKANE 不受影響', () => { it('資料、電腦設定、全部招式的左右攻防與對戰紀錄和 GANZO 改版前逐位元相同', () => { expect(JSON.parse(JSON.stringify(sixBaseline('akane')))).toEqual(akane6); }, 60_000); });

describe('體格', () => {
  const top = (me: CharId): { y: number; fall: number } => { const q = new Duel('kenji', 300, [[U, 3]], [], { me }); let y = 0, up = 0, down = 0; for (let i = 0; i < 80; i++) { q.run(1); if (q.a.y < 0) { if (q.a.vy < 0) up++; else down++; } y = Math.min(y, q.a.y); } return { y, fall: down / up }; };
  it('生命 1200；走路 75%、前衝 85%、跳躍 90%，下墜較快，受擊後退 70%', () => {
    expect(maxHp('ganzo')).toBe(1200); expect(CHARS.ganzo.walkF / 1.55).toBeCloseTo(0.75, 2); expect(top('ganzo').y / top('kenji').y).toBeCloseTo(0.9, 1); expect(top('ganzo').fall).toBeLessThan(top('kenji').fall * 0.93);
    const dash = (me: CharId): number => { const q = new Duel('kenji', 400, [[R, 2], [0, 2], [R, 1]], [], { me, x: 100 }).run(5), x = q.a.x; q.until((z) => z.a.state !== 'dash'); return q.a.x - x; }; expect(dash('ganzo') / dash('kenji')).toBeCloseTo(0.85, 1);
    const back = (foe: CharId): number => { const q = new Duel(foe, 62, [[HK, 1]], [], { me: 'kenji' }), x = q.b.x; q.run(70); return q.b.x - x; }; expect(back('ganzo') / back('rex')).toBeCloseTo(0.7, 1);
  });
});

describe('普通技與方向技', () => {
  it('六鍵傷害與步數符合規格，站、蹲、空中都打得到', () => {
    for (const b of ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'] as const) {
      const m = moveOf('ganzo', `5${b}`); expect([m.startup, m.active, m.recovery], b).toEqual({ L: [5, 3, 10], M: [10, 5, 16], H: [20, 6, 29] }[b[0] as 'L']);
      expect(new Duel('kenji', 62, [[Btn[b], 1]]).run(80).dmg, `5${b}`).toEqual([GANZO_DAMAGE.stand[b]]); expect(new Duel('kenji', 58, [[D, 3], [D | Btn[b], 1], [D, 1]]).run(80).dmg, `2${b}`).toEqual([GANZO_DAMAGE.crouch[b]]);
      let n = 0; for (let t = 4; t < 40; t++) { const q = new Duel('kenji', 66, [[U, 2], [0, t], [Btn[b], 1]]).run(110); if (q.dmg.length) { n++; expect(q.dmg).toEqual([GANZO_DAMAGE.air[b]]); } } expect(n, `j${b}`).toBeGreaterThan(0);
    }
  });
  it('蹲重拳為低段、跳重拳與開山重鎚為中段', () => { expect([moveOf('ganzo', '2HP').guard, moveOf('ganzo', 'jHP').guard, moveOf('ganzo', 'ganzo_split').guard, moveOf('ganzo', 'ganzo_stomp').guard]).toEqual(['low', 'overhead', 'overhead', 'low']); });
  it.each([['ganzo_belly', R | MP, 95], ['ganzo_split', R | HP, 180], ['ganzo_reap', L | MP, 90], ['ganzo_stomp', R | MK, 100]] as const)('%s：左右都打中一次，傷害 %s', (id, m, dmg) => {
    for (const left of [false, true]) { const q = new Duel('kenji', 66, [[m, 1]], [], { left }).run(100); expect(q.moves()).toEqual([id]); expect(q.dmg).toEqual([dmg]); }
  });
  it('地面每招對每個對手、貼身到中距離都只扣一次血，左右相同', () => {
    for (const foe of CHAR_IDS) for (const m of Object.values(CHARS.ganzo.moves).filter((x) => x.kind === 'normal' && x.stance !== 'air')) for (const gap of [36, 56, 72]) {
      const go = (left: boolean): number[] => { const q = new Duel(foe, gap, [], [], { left }); q.a.buffer = { button: m.command.slice(-2) as 'LP', ttl: 5, crouch: m.stance === 'crouch', ...(m.id.startsWith('ganzo') && { special: m.id }) }; return q.run(90).dmg; };
      const r = go(false); expect(go(true), `${m.id} 對 ${foe} ${gap}`).toEqual(r); expect(r.length, `${m.id} 對 ${foe} ${gap}`).toBe(1);
    }
  }, 60_000);
});

describe('特殊技', () => {
  const DMG = { s1: [90, 125, 160, 210], s3: [80, 115, 155, 200], s4: [0, 100, 135, 185], s5: [140, 165, 190, 240], s6: [90, 120, 155, 200] }, HITS = { s1: [3, 5, 7, 10], s3: [2, 3, 5, 7], s4: [0, 1, 1, 2], s5: [1, 1, 1, 2], s6: [1, 1, 1, 2] }, GAP = { s1: 90, s3: 90, s4: 180, s5: 60, s6: 120 };
  for (const id of ['s1', 's3', 's4', 's5', 's6'] as const) it(`${id}：輕中重與 EX 的段數與總傷害，左右相同；EX 扣 50`, () => {
    V.forEach((v, i) => { for (const left of [false, true]) { const q = new Duel('kenji', GAP[id], id === 's1' && v === 'l' ? [[R | LP, 1], [R, 1], [R | LP, 1], [R, 1], [R | LP, 1]] : keys(id, v), [], { left, meter: 60 }).run(240), pre = q.of('hit').filter((h) => h.move === '5LP').length; expect(own(q).filter((x) => x.startsWith(`ganzo_${id}`)), `${id}_${v}`).toEqual([`ganzo_${id}_${v}`]); expect([q.dmg.length - pre, q.total - pre * 45], `${id}_${v} ${left}`).toEqual([HITS[id][i], DMG[id][i]]); expect(q.a.meter).toBe(v === 'ex' ? 10 : 60); expect(q.h.mode).toBe('held'); } });
  });
  it('S2：命中後續踩最多 1／2／3／4 次，總傷害固定；落空、被擋與不按都直接落地', () => {
    V.forEach((v, i) => { for (const left of [false, true]) { const q = new Duel('kenji', 90, S2(v), [], { left, meter: 60 }).run(260), d = q.of('hit').filter((h) => h.move.startsWith('ganzo_s2')).map((h) => h.damage); expect(d, v).toHaveLength(GANZO_S2[v.toUpperCase() as 'L']); expect(d.reduce((a, b) => a + b, 0)).toBe([100, 145, 185, 235][i]); expect(own(q).length).toBe(1); } });
    expect(new Duel('kenji', 90, S2('h', false)).run(200).dmg).toHaveLength(1); const miss = new Duel('kenji', 300, S2('h')).run(200); expect(miss.dmg.length).toBe(0); expect(miss.a.y).toBe(0);
    const g = new Duel('kenji', 90, S2('h'), [[0, 24], [R, 200]]).run(120); expect(g.of('block').filter((e) => e.move.startsWith('ganzo_s2'))).toHaveLength(1); expect(g.of('hit').filter((e) => e.move.startsWith('ganzo_s2'))).toHaveLength(0);
    // 中段：蹲防擋不住；地面上不能出
    expect(new Duel('kenji', 90, S2('l', false), [[0, 24], [R | D, 200]]).run(120).dmg).toEqual([100]); expect(own(new Duel('kenji', 200, [[D, 2], [D | HK, 1]]).run(20))).toEqual([]);
  });
  it('S1：三次拳要在 18 步內；單次 →＋中拳仍是巨腹突進，同時按輕中拳仍是彈刀', () => {
    expect(new Duel('kenji', 300, tap(MP, 6)).run(40).moves()).toContain('ganzo_s1_m'); expect(new Duel('kenji', 300, tap(MP, 10)).run(60).moves()).not.toContain('ganzo_s1_m');
    expect(new Duel('kenji', 300, [[R | MP, 1]]).run(40).moves()).toEqual(['ganzo_belly']); expect(new Duel('kenji', 300, [[MP, 1], [0, 2], [MP, 1], [0, 2], [MP, 1]]).run(40).moves()).toEqual(['5MP']); expect(new Duel('kenji', 300, [[R | LP | MP, 1]]).run(20).moves()).toEqual(['ganzo_parry']);
  });
  it('射程依畫面寬度：吐息 25／35／45／55%，擲鎚 30／45／65／65%', () => {
    expect(V.map((v) => GANZO_BREATH[v.toUpperCase() as 'L'] / VIEW_W)).toEqual([0.25, 0.35, 0.45, 0.55]); expect(V.map((v) => GANZO_THROW[v.toUpperCase() as 'L'] / VIEW_W)).toEqual([0.3, 0.45, 0.65, 0.65]);
    for (const v of ['l', 'm', 'h'] as const) { const q = new Duel('kenji', 380, keys('s6', v), [], { x: 60 }), far: number[] = []; for (let i = 0; i < 80; i++) { q.run(1); if (q.h.mode === 'out') far.push(q.h.x - q.a.x); } expect(Math.max(...far), v).toBeCloseTo(GANZO_THROW[v.toUpperCase() as 'L'], -1); }
    const hit = (v: Ver, gap: number): boolean => new Duel('kenji', gap, keys('s6', v), [], { x: 60 }).run(90).dmg.length > 0; expect([hit('l', 150), hit('l', 200), hit('m', 220), hit('m', 280), hit('h', 320), hit('h', 370)]).toEqual([true, false, true, false, true, false]);
  });
  it('S6 EX 去回各打一次，蹲著也打得到', () => { for (const gap of [70, 120, 200, 300]) for (const low of [0, D]) { const q = new Duel('kenji', gap, keys('s6', 'ex'), [[low, 200]], { meter: 50, x: 60 }).run(120); expect(q.dmg, `${gap} ${low}`).toEqual([100, 100]); } });
  it('S4：隱身期間沒有受擊框；重版到背後，背後沒有空間時改到正面', () => {
    const q = new Duel('kenji', 200, keys('s4', 'h'), [], { x: 200 }).until((z) => z.a.move === 'ganzo_s4_h' && z.a.moveT === 14); expect(hurtBoxes(q.a)).toEqual([]); q.until((z) => z.a.move === 'ganzo_s4_h_in'); expect(q.a.x).toBeGreaterThan(q.b.x); expect(q.a.facing).toBe(-1); expect(hurtBoxes(q.a).length).toBeGreaterThan(0);
    const c = new Duel('kenji', 200, keys('s4', 'h'), [], { x: 530 }).until((z) => z.a.move === 'ganzo_s4_h_face'); expect(c.a.x).toBeLessThan(c.b.x); expect(c.a.facing).toBe(1); expect(c.run(60).dmg).toEqual([135]);
    for (const x of [30, 738]) for (const v of V) { const z = new Duel('kenji', 0, [], [], { meter: 50 }); z.b.x = x; z.a.x = x < 384 ? x + 120 : x - 120; z.a.buffer = { special: 's4', art: 's4', ver: v.toUpperCase() as 'L', button: 'LK', ttl: 5, crouch: false, held: 0, age: 0 }; for (let i = 0; i < 90; i++) { z.run(1); expect(z.a.x).toBeGreaterThanOrEqual(22); expect(z.a.x).toBeLessThanOrEqual(746); } }
  });
  it('S1、S3 抵消普通飛行物，狂輪每次只抵消一顆；抵消不了超必殺', () => {
    const go = (id: string, foe: CharId, move: string, sup = false): Duel => { let best: Duel | null = null; for (let w = 1; w < 70 && !best; w += 2) { const q = new Duel(foe, 260, [[0, w], ...keys(id, 'h')], [], { meter: 300 }); q.b.buffer = sup ? { super: move, art: move.split('_')[1], ver: 'H', button: 'HP', ttl: 5, crouch: false, held: 0, age: 0 } : { special: move, button: 'LP', ttl: 5, crouch: false }; q.run(w + 110); if (q.of('chain').some((e) => e.on === 'quench')) best = q; } return best ?? new Duel('kenji', 100); };
    for (const [c, m] of [['kenji', 'kenji_s1_m'], ['rex', 'rex_s1_m'], ['sumire', 'sumire_special1']] as const) for (const id of ['s1', 's3']) { const q = go(id, c, m); expect(q.of('chain').filter((e) => e.on === 'quench'), `${id} ${m}`).toHaveLength(1); expect(q.a.hp, `${id} ${m}`).toBe(1200); }
    expect(go('s1', 'kenji', 'kenji_sp1', true).of('chain').filter((e) => e.on === 'quench')).toHaveLength(0);
  });
  it('失敗不扣氣：能量不足的 EX 不會出招，同一顆鍵改出一般技', () => { const q = new Duel('kenji', 200, keys('s6', 'ex'), [], { meter: 49 }).run(20); expect(q.of('deny')[0]).toMatchObject({ reason: 'meter', need: 50 }); expect(q.a.meter).toBe(49); expect(own(q).filter((m) => m.startsWith('ganzo_s6'))).toEqual([]); });
});

describe('爆爐重摔', () => {
  it('抓取範圍隨強度增加；不可防、蹲著也抓得到，抓空有硬直', () => {
    const r = V.map((v) => GANZO_GRAB_REACH[v.toUpperCase() as 'L']); expect([...r].sort((a, b) => a - b)).toEqual(r);
    V.forEach((v, i) => { const hit = (gap: number, p2: Plan = []): number => new Duel('kenji', gap, keys('s5', v), p2, { meter: 50 }).run(160).total, want = [140, 165, 190, 240][i]; expect(hit(r[i] - 6)).toBe(want); expect(hit(r[i] + 8)).toBe(0); expect(hit(40, [[D, 200]])).toBe(want); expect(hit(40, [[R | D, 200]]), '防禦').toBe(want); });
    const m = moveOf('ganzo', 'ganzo_s5_m'); expect(m.recovery).toBeGreaterThanOrEqual(30);
  });
  it('跳起來的對手、倒地與硬直中的對手抓不到', () => {
    for (let w = 0; w < 8; w++) expect(new Duel('kenji', 56, keys('s5', 'h'), [[0, w], [U, 3]]).run(60).dmg, `${w}`).toEqual([]);
    for (const st of ['down', 'hitstun', 'blockstun', 'wakeup'] as const) { const q = new Duel('kenji', 50); q.b.state = st; q.b.stun = 60; q.b.t = 0; q.a.buffer = { special: 's5', art: 's5', ver: 'H', button: 'HK', ttl: 5, crouch: false, held: 0, age: 0 }; q.run(15); expect(q.a.move, st).toBe('ganzo_s5_h'); }
  });
  it('十二位對手、左右與牆角：全程不出界、不穿越，結束後雙方落地', () => {
    for (const foe of CHAR_IDS) for (const left of [false, true]) for (const x of [60, 340, 690]) { const q = new Duel(foe, 50, keys('s5', 'ex'), [], { left, x, meter: 50 }); for (let i = 0; i < 260; i++) { q.run(1); for (const f of q.s.f) { expect(f.x).toBeGreaterThanOrEqual(18); expect(f.x).toBeLessThanOrEqual(750); } } expect(q.total, `${foe} ${left} ${x}`).toBe(240); expect([q.a.y, q.b.y, q.a.state, q.b.state]).toEqual([0, 0, 'idle', 'idle']); }
  }, 30_000);
});

describe('戰鎚與鎖鏈', () => {
  it('離手與否只由目前那一格決定，鎚頭位置連續，收招前回到手邊', () => {
    for (const id of ['2HP', 'ganzo_reap', ...V.flatMap((v) => [`ganzo_s1_${v}`, `ganzo_s6_${v}`]), 'ganzo_sp1', 'ganzo_sp2']) {
      const q = new Duel('kenji', 500, [], [], { x: 60, meter: 300 }), m = moveOf('ganzo', id), track = CHARS.ganzo.weapon!.chains![m.chain!.track]; expect([...track.s, ...track.a, ...track.r].every((c) => c !== null), id).toBe(true); expect(CHARS.ganzo.weapon!.tracks[m.chain!.track], id).toBeUndefined();
      q.a.state = 'attack'; q.a.move = id; q.a.moveT = 0; q.a.attackId++; let prev: [number, number] | null = null, out = 0;
      for (let i = 0; i < totalTicks(m) + 30; i++) { q.run(1); if (q.h.mode === 'out') { out++; if (prev) expect(Math.hypot(q.h.x - prev[0], q.h.y - prev[1]), `${id} 第 ${q.a.moveT} 步`).toBeLessThan(150); prev = [q.h.x, q.h.y]; } expect(q.h.mode).not.toBe('back'); }
      expect(out, id).toBeGreaterThanOrEqual(totalTicks(m) - 1); expect(Math.abs(prev![0] - q.a.x), `${id} 收回`).toBeLessThan(96); expect(q.h.mode).toBe('held');
    }
  });
  it('只有鎚頭有判定，鎖鏈沒有：高舉的鎚頭下方打不到', () => {
    const q = new Duel('kenji', 380, keys('s6', 'h'), [], { x: 60 }).until((z) => z.a.move === 'ganzo_s6_h' && z.a.moveT === 32), s = strikeOf(q.a, q.a.x, q.a.y)!; expect(s.sweep[s.sweep.length - 1].e.ax).toBe(q.h.x); expect(s.sweep.every(({ e }) => e.ax === e.bx && e.ay === e.by)).toBe(true); expect(s.sweep[0].e.ax).toBeGreaterThan(q.a.x + 120);
  });
  it('受擊中斷：判定立刻消失並收回，收回前不能再出兵器招，腳技照常', () => {
    const cut = (after: Plan): Duel => { const q = new Duel('kenji', 380, [...keys('s6', 'h'), [0, 400]], [], { x: 60 }).until((z) => z.a.move === 'ganzo_s6_h' && z.a.moveT === 30); q.s.shots.push({ kind: 'pulse', move: 'kenji_s1_l', owner: 1, x: q.a.x + 20, y: -70, dir: -1, age: 5, travel: 0, origin: 480, seg: 0, atk: 9999 } as never); q.until((z) => z.a.state === 'hitstun'); void after; return q; };
    const q = cut([]); expect(q.h.mode).toBe('back'); expect(hammerReady(q.a)).toBe(false); expect(strikeOf(q.a, q.a.x, q.a.y)).toBeNull(); expect(chainNow(q.a, q.b)).toBeNull(); expect(q.of('chain').filter((e) => e.on === 'recall')).toHaveLength(1);
    // 收回途中：兵器招留在緩衝，收回後才出；腳技不受限
    const z = cut([]); z.a.state = 'idle'; z.a.stun = 0; z.s.hitstop = 0; z.h.t = 11; z.a.buffer = { button: 'HP', ttl: 5, crouch: false }; z.run(1); expect(z.a.move).toBeNull(); z.until((w) => w.a.move !== null, 6); expect([z.a.move, z.h.mode]).toEqual(['5HP', 'held']);
    const w = cut([]); w.a.state = 'idle'; w.a.stun = 0; w.s.hitstop = 0; w.a.buffer = { button: 'LK', ttl: 5, crouch: false }; w.run(1); expect(w.a.move).toBe('5LK'); expect(w.h.mode).toBe('back');
    q.until((x) => x.h.mode === 'held', RECALL + 20);
  });
  it('離手途中不能再拋一次；被投、倒地與重置都會收回', () => {
    const q = new Duel('kenji', 380, [...keys('s6', 'h'), [0, 20], ...keys('s6', 'l')], [], { x: 60 }).run(50); expect(own(q)).toEqual(['ganzo_s6_h']);
    const t = new Duel('kenji', 380, keys('s6', 'h'), [], { x: 60 }).until((z) => z.a.moveT === 30 && z.h.mode === 'out'); t.a.state = 'down'; t.a.move = null; t.a.t = 0; t.run(1); expect(t.h.mode).toBe('back'); t.run(RECALL + 1); expect(t.h.mode).toBe('held');
    const r = new Duel('kenji', 380, keys('s6', 'h'), [], { x: 60 }).until((z) => z.a.moveT === 30 && z.h.mode === 'out'); resetRound(r.s); expect(r.h.mode).toBe('held');
  });
  it('兩位 GANZO 各有一把鎚：互不影響，左右對稱，相碰時彈開', () => {
    const q = new Duel('ganzo', 380, keys('s6', 'h'), [], { x: 190 }).until((z) => z.h.mode === 'out'); expect(q.b.hammer).not.toBe(q.a.hammer); expect(q.b.hammer!.mode).toBe('held');
    const z = new Duel('ganzo', 250, keys('s6', 'm'), flip(keys('s6', 'm')), { x: 259 }); for (let i = 0; i < 120; i++) { z.run(1); if (z.h.mode === 'out') expect(z.h.x + z.b.hammer!.x).toBeCloseTo(768, 4); expect([z.h.mode, z.a.hp]).toEqual([z.b.hammer!.mode, z.b.hp]); } expect(z.a.hp).toBeLessThanOrEqual(1200);
    const c = new Duel('ganzo', 120, [[MP, 1]], [[MP, 1]]).run(60); expect([c.a.hp, c.a.state]).toEqual([c.b.hp, c.b.state]);
  });
});

describe('熔爐爆氣', () => {
  it('按住 72 步完成：不耗氣、持續 8 秒；放開或被打中斷就沒有', () => {
    const q = new Duel('kenji', 380, CH).run(90); expect(q.of('surge').map((e) => e.on)).toEqual([true]); expect(q.a.meter).toBe(0); expect(q.a.surge).toBeGreaterThan(460); expect(GANZO_SURGE.ticks).toBe(480); q.run(500); expect(q.a.surge).toBe(0); expect(q.a.surgeCool).toBeGreaterThan(300); expect(q.a.surgeCool! + 570).toBeLessThanOrEqual(GANZO_SURGE.cool + 90);
    expect(new Duel('kenji', 380, [[D, 2], [0, 1], [D | LP, 1], [LP, 40]]).run(120).a.surge).toBe(0); expect(new Duel('kenji', 66, CH, [[0, 40], [HP, 1]]).run(120).a.surge).toBe(0);
  });
  const up = (id: string, gap: number, o: { meter?: number; guard?: boolean } = {}): Duel => { const q = new Duel('kenji', gap, [], o.guard ? [[R, 300]] : [], { meter: o.meter ?? 0 }); q.a.surge = 400; const m = moveOf('ganzo', id); q.a.buffer = m.art ? { [m.kind === 'super' ? 'super' : 'special']: m.art.id, art: m.art.id, ver: m.art.ver, button: 'LP', ttl: 5, crouch: false, held: 0, age: 0 } : { button: id.slice(1) as 'HP', ttl: 5, crouch: false }; return q.run(220); };
  it('普通技與一般必殺 1.15 倍，指令投也算；EX 與超必殺不加成', () => {
    expect(up('5HP', 62).total).toBe(Math.round(170 * 1.15)); expect(up('ganzo_s6_m', 120).total).toBe(138); expect(up('ganzo_s5_m', 50).total).toBe(Math.round(165 * 1.15)); expect(up('ganzo_s6_ex', 120, { meter: 50 }).total).toBe(200); expect(up('ganzo_s5_ex', 50, { meter: 50 }).total).toBe(240);
    const q = new Duel('kenji', 84, SP1, [], { meter: 100 }); q.a.surge = 400; expect(q.run(240).total).toBe(290);
  });
  it('鎖鏈長 10%；防禦傷害多 20%', () => {
    const far = (surge: number): number => { const q = new Duel('kenji', 380, keys('s6', 'm'), [], { x: 60 }); q.a.surge = surge; let n = 0; for (let i = 0; i < 70; i++) { q.run(1); if (q.h.mode === 'out') n = Math.max(n, q.h.x - q.a.x); } return n; }; expect(far(400) / far(0)).toBeGreaterThan(1.06); expect(far(400) / far(0)).toBeLessThan(1.12);
    const chip = (surge: number): number => { const q = new Duel('kenji', 120, keys('s6', 'h'), [[R, 300]]); q.a.surge = surge; q.run(100); return 1000 - q.b.hp; }; expect(chip(0)).toBe(15); expect(chip(400)).toBe(Math.floor(Math.round(155 * 1.15) * 0.12));
  });
  it('重攻擊起手扛一次輕、中攻擊（照樣扣血）；重攻擊、第二擊與沒有爆氣時照常中斷', () => {
    const go = (surge: number, p2: Plan): Duel => { const q = new Duel('kenji', 58, [[0, 2], [HP, 1]], p2); q.a.surge = surge; return q.run(40); };
    const a = go(400, [[0, 4], [LP, 1]]); expect(a.a.hp).toBeLessThan(1200); expect(a.dmg).toHaveLength(1); expect(go(0, [[0, 4], [LP, 1]]).dmg).toHaveLength(0); expect(go(400, [[HP, 1]]).dmg).toHaveLength(0);
  });
});

describe('岩壁反跳', () => {
  it('左右牆各一次，可接空中攻擊或泰山震落；同一次離地不能再用', () => {
    for (const left of [false, true]) { const q = new Duel('kenji', 300, [[U | L, 3], [L, 12], [0, 1], [U | R, 2], [0, 12], [HP, 1]], [], { left, x: 40 }).run(40); expect(q.a.walled).toBe(true); expect(q.moves()).toEqual(['jHP']); expect(left ? 768 - q.a.x : q.a.x).toBeGreaterThan(40); }
    const q = new Duel('kenji', 300, [[U | L, 3], [L, 12], [0, 1], [U | R, 2], [0, 10], [D | MK, 1]], [], { x: 40 }).run(40); expect(q.moves()).toEqual(['ganzo_s2_m']);
  });
});

describe('超必殺', () => {
  it('炎獄霸王鎚：8 段 290，扣 100，約 2.2 秒；左右與牆角相同', () => { for (const left of [false, true]) for (const x of [200, 560]) { const q = new Duel('kenji', 90, SP1, [], { left, x, meter: 300 }).run(260); expect([q.dmg.length, q.total, q.a.meter]).toEqual([8, 290, 200]); expect(q.of('down')).toHaveLength(1); } expect(totalTicks(moveOf('ganzo', 'ganzo_sp1')) / 60).toBeCloseTo(2.2, 0); });
  it('天崩熔界：首擊命中才鎖定，11 段 480，扣 300；被擋或落空直接收招', () => {
    for (const foe of CHAR_IDS) for (const left of [false, true]) for (const x of [60, 300, 640]) { const q = new Duel(foe, 90, SP2, [], { left, x, meter: 300 }); let calm = true; for (let i = 0; i < 420; i++) { q.run(1); for (const f of q.s.f) { calm &&= f.x >= 18 && f.x <= 750; } } expect(calm).toBe(true); expect([q.dmg.length, q.total, q.a.meter], `${foe} ${left} ${x}`).toEqual([11, 480, 0]); expect([q.a.state, q.b.state, q.a.y, q.b.y, q.h.mode]).toEqual(['idle', 'idle', 0, 0, 'held']); }
    for (const [gap, p2] of [[90, [[R, 400]]], [350, []]] as const) { const q = new Duel('kenji', gap, SP2, p2 as Plan, { meter: 300 }).run(200); expect(q.moves()).toEqual(['ganzo_sp2']); expect(q.total).toBe(0); expect(q.a.state).toBe('idle'); }
  }, 30_000);
  it('遠處被鎖鏈拉近時不瞬間移動；特效時刻對上傷害時刻', () => {
    const q = new Duel('kenji', 220, SP2, [], { meter: 300 }).until((z) => z.a.move === 'ganzo_sp2_rush'); let x = q.b.x; for (let i = 0; i < 60; i++) { q.run(1); expect(Math.abs(q.b.x - x)).toBeLessThan(14); x = q.b.x; }
    const r = moveOf('ganzo', 'ganzo_sp2_rush').rush!; expect(r.beats).toEqual([GANZO_RUSH_FX.belly, ...GANZO_RUSH_FX.smash, GANZO_RUSH_FX.rise, GANZO_RUSH_FX.chase, GANZO_RUSH_FX.slam, GANZO_RUSH_FX.lava]); expect(r.reel).toBe(GANZO_RUSH_FX.reel);
  });
  it('演出中擊倒或時間到：雙方都恢復，可以開始下一回合', () => {
    for (const ko of [true, false]) { const s = createMatch({ p1: 'ganzo', p2: 'kenji', training: false, infiniteMeter: false }); while (s.phase === 'intro') step(s, 0, 0); s.f[0].x = 300; s.f[1].x = 384; s.f[0].meter = 300; if (ko) s.f[1].hp = 150; else s.timer = 70; s.f[0].buffer = { super: 'sp2', art: 'sp2', ver: 'H', button: 'HP', ttl: 5, crouch: false, held: 0, age: 0 }; for (let i = 0; i < 1200 && s.round === 1; i++) step(s, 0, 0); expect(s.round).toBe(2); expect(s.f.map((f) => f.y)).toEqual([0, 0]); expect(s.f[0].hammer!.mode).toBe('held'); expect(s.f[0].hp).toBe(1200); }
  });
});

describe('電腦、招式表與確定性', () => {
  it('電腦會用到全部特殊技、方向技、續踩、爆氣與兩招超必殺；同種子結果相同', () => {
    const seen = new Set<string>(), run = (foe: CharId, g: number): string => { const s = createMatch({ p1: 'ganzo', p2: foe, training: false, infiniteMeter: false }), a = new CpuPlayer(0, 'hard', g + 3), b = new CpuPlayer(1, 'normal', g + 77); for (let i = 0; i < 4500 && s.phase !== 'matchEnd'; i++) { for (const e of step(s, a.next(s), b.next(s)).events) if (e.type === 'moveStart' && e.who === 0) seen.add(e.move.replace(/_(l|m|h|ex)$/, '')); if (s.f[0].move?.endsWith('_up')) seen.add('up'); } return s.f.map((f) => `${f.hp},${f.x}`).join(); };
    for (const foe of ['kenji', 'rin', 'nagi', 'akane', 'ganzo'] as const) for (let g = 0; g < 7; g++) run(foe, g);
    for (const m of ['ganzo_s1', 'ganzo_s2', 'ganzo_s3', 'ganzo_s4', 'ganzo_s5', 'ganzo_s6', 'ganzo_ch', 'ganzo_belly', 'ganzo_reap', 'ganzo_split', 'ganzo_stomp', 'ganzo_sp1', 'ganzo_sp2', 'up']) expect([...seen], m).toContain(m);
    expect(run('kenji', 2)).toBe(run('kenji', 2));
  }, 40_000);
  it('招式表列出全部特殊技與正確總傷害', () => {
    const rows = Object.fromEntries(artRows('ganzo').map((r) => [r.name, r])); expect(Object.keys(rows)).toHaveLength(10);
    expect([rows['熔鐵狂輪'].damage, rows['泰山震落'].damage, rows['煉獄吐息'].damage, rows['鍛影分身'].damage, rows['爆爐重摔'].damage, rows['鎖鏈破城鎚'].damage, rows['炎獄霸王鎚'].damage, rows['天崩熔界'].damage]).toEqual(['90／125／160／EX 210', '100／145／185／EX 235', '80／115／155／EX 200', '0／100／135／EX 185', '140／165／190／EX 240', '90／120／155／EX 200', '290', '480']);
    expect(commandRows('ganzo')).toHaveLength(5); expect(rows['熔鐵狂輪'].input).toContain('連按 3 下');
  });
  it('訓練假人選 GANZO：定時重擊會走近打中，防禦、跳躍與出摔也正常', () => {
    const go = (mode: 'strike' | 'shoot' | 'throw' | 'guard' | 'clash' | 'parry'): { moves: string[]; hp: number; state: string } => { const s = createMatch({ p1: 'kenji', p2: 'ganzo', training: true, infiniteMeter: false }), d = new TrainingDummy(mode), moves: string[] = []; let low = 1000; for (let i = 0; i < 600; i++) { for (const e of step(s, 0, d.next(s, 1)).events) if (e.type === 'moveStart' && e.who === 1) moves.push(e.move); low = Math.min(low, s.f[0].hp); } return { moves, hp: low, state: s.f[1].hammer!.mode }; };
    for (const m of ['strike', 'shoot'] as const) { const r = go(m); expect(r.moves).toContain('5HP'); expect(r.hp).toBeLessThan(1000); expect(r.state).toBe('held'); } expect(go('throw').hp).toBeLessThan(1000); for (const m of ['guard', 'clash', 'parry'] as const) expect(go(m).moves).toEqual([]);
  });
  it('舊招式編號仍對應到新招', () => { for (const id of ['ganzo_special1', 'ganzo_special2', 'ganzo_special3', 'ganzo_super']) expect(moveOf('ganzo', id).id).toMatch(/^ganzo_s/); });
});
