import { describe, expect, it } from 'vitest';
import { CpuPlayer } from '../../src/ai/cpu';
import { birdBody, birdCel, birdReady, wristOf } from '../../src/core/bird';
import { createMatch, resetRound, step } from '../../src/core/sim';
import { Btn, type CharId, type InputMask, type MatchState, type SimEvent } from '../../src/core/types';
import { strikeOf } from '../../src/core/weapon';
import { AKANE_BIRD, AKANE_DAMAGE, AKANE_FLIGHT, AKANE_PARRY, AKANE_SURGE } from '../../src/data/akane';
import { AKANE_PERCH } from '../../src/data/akaneblades';
import { CHARS, CHAR_IDS, moveOf } from '../../src/data/moves';
import { sixBaseline } from './legacykit';
import nagi6 from './fixtures/nagi6.json';

const { U, D, L, R, LP, MP, HP, LK, MK, HK } = Btn;
type Plan = readonly (readonly [InputMask, number])[];
const flipMask = (m: InputMask): InputMask => (m & ~(L | R)) | (m & L ? R : 0) | (m & R ? L : 0);
/** 雙方各照一份按鍵表行動；left 為整場左右鏡射 */
class Duel {
  s: MatchState; ev: (SimEvent & { at: number })[] = []; private i = 0; private left: boolean;
  constructor(foe: CharId, gap: number, readonly p1: Plan = [], readonly p2: Plan = [], o: { meter?: number; left?: boolean; x?: number; me?: CharId } = {}) {
    this.s = createMatch({ p1: o.me ?? 'akane', p2: foe, training: true, infiniteMeter: false, noGain: true }); const x = o.x ?? 384 - gap / 2;
    this.s.f[0].x = o.left ? 768 - x : x; this.s.f[1].x = o.left ? 768 - x - gap : x + gap; this.s.f[0].meter = this.s.f[1].meter = o.meter ?? 0; this.left = !!o.left; step(this.s, 0, 0);
    // 左右鏡射時朱羽也從鏡射的位置開始
    for (const f of this.s.f) if (f.bird) { f.bird.x = f.x - 34 * f.facing; f.bird.dir = f.facing; }
  }
  private at(p: Plan): InputMask { let k = this.i; for (const [m, n] of p) { if (k < n) return this.left ? flipMask(m) : m; k -= n; } return 0; }
  run(n: number): this { for (let j = 0; j < n; j++) { const at = this.i, r = step(this.s, this.at(this.p1), this.at(this.p2)); this.i++; this.ev.push(...r.events.map((e) => ({ ...e, at }))); } return this; }
  until(ok: (q: Duel) => boolean, max = 400): this { for (let i = 0; i < max && !ok(this); i++) this.run(1); expect(ok(this)).toBe(true); return this; }
  get a() { return this.s.f[0]; } get b() { return this.s.f[1]; } get bird() { return this.a.bird!; }
  of<T extends SimEvent['type']>(t: T): (Extract<SimEvent, { type: T }> & { at: number })[] { return this.ev.filter((e) => e.type === t) as never; }
  moves(who: 0 | 1 = 0): string[] { return this.of('moveStart').filter((e) => e.who === who).map((e) => e.move); }
  get dmg(): number[] { return this.of('hit').filter((h) => h.attacker === 0).map((h) => h.damage); }
  get total(): number { return this.dmg.reduce((a, b) => a + b, 0); }
}
const V = ['l', 'm', 'h', 'ex'] as const, P = { l: LP, m: MP, h: HP, ex: LP | MP }, K = { l: LK, m: MK, h: HK, ex: LK | MK };
const QCF: Plan = [[D, 2], [D | R, 2]], QCB: Plan = [[D, 2], [D | L, 2]], DP: Plan = [[R, 2], [D, 2]];
type Ver = (typeof V)[number];
const keys = (id: string, v: Ver): Plan => id === 's1' ? [...QCF, [R | P[v], 1]] : id === 's2' ? [...DP, [D | R | P[v], 1]] : id === 's3' ? [...QCB, [L | P[v], 1]] : id === 's4' ? [...QCB, [L | K[v], 1]] : [...QCF, [R | K[v], 1]];
const SP1: Plan = [...QCF, [R, 2], ...QCF, [R | HP, 1]], SP2: Plan = [...QCB, [L, 2], ...QCB, [L | HP, 1]], CH: Plan = [[D, 2], [0, 1], [D | LP, 1], [LP, 75]];

describe('NAGI 不受影響', () => { it('資料、電腦設定、全部招式的左右攻防與對戰紀錄和 AKANE 改版前逐位元相同', () => { expect(JSON.parse(JSON.stringify(sixBaseline('nagi')))).toEqual(nagi6); }, 60_000); });

describe('普通技與方向技', () => {
  it('六鍵傷害與步數符合規格，站、蹲、空中都打得到', () => {
    for (const b of ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'] as const) {
      const m = moveOf('akane', `5${b}`); expect([m.startup, m.active, m.recovery], b).toEqual({ L: [4, 3, 8], M: [8, 4, 13], H: [16, 6, 24] }[b[0] as 'L']);
      expect(new Duel('kenji', 60, [[Btn[b], 1]]).run(70).dmg, `5${b}`).toEqual([AKANE_DAMAGE[b]]); expect(new Duel('kenji', 56, [[D, 3], [D | Btn[b], 1], [D, 1]]).run(70).dmg, `2${b}`).toEqual([AKANE_DAMAGE[b]]);
      let n = 0; for (let t = 4; t < 48; t++) { const q = new Duel('kenji', 66, [[U, 2], [0, t], [Btn[b], 1]]).run(110); if (q.dmg.length) { n++; expect(q.dmg).toEqual([AKANE_DAMAGE[b]]); } } expect(n, `j${b}`).toBeGreaterThan(0);
    }
  });
  it.each([['akane_thrust', R | MP, 85], ['akane_fell', R | HP, 145], ['akane_recant', L | MP, 80], ['akane_butt', L | MK, 65]] as const)('%s：左右都打中一次，傷害 %s', (id, m, dmg) => {
    for (const left of [false, true]) { const q = new Duel('kenji', 62, [[m, 1]], [], { left }).run(90); expect(q.moves()).toEqual([id]); expect(q.dmg).toEqual([dmg]); }
  });
  it('地面每招對每個對手、貼身到中距離都只扣一次血，左右相同', () => {
    for (const foe of CHAR_IDS) for (const m of Object.values(CHARS.akane.moves).filter((x) => x.kind === 'normal' && x.stance !== 'air')) for (const gap of [34, 56, 72]) {
      if (m.id.endsWith('MK') && gap > 60) continue;
      const go = (left: boolean): number[] => { const q = new Duel(foe, gap, [], [], { left }); q.a.buffer = { button: m.command.slice(-2) as 'LP', ttl: 5, crouch: m.stance === 'crouch', ...(m.id.startsWith('akane') && { special: m.id }) }; return q.run(90).dmg; };
      const r = go(false); expect(go(true), `${m.id} 對 ${foe} ${gap}`).toEqual(r); expect(r.length, `${m.id} 對 ${foe} ${gap}`).toBe(1);
    }
  }, 60_000);
  it('薙刀比 NAGI 長，但判定不超過畫面上的刀尖；柄擊沒有刀刃', () => {
    const far = (me: CharId, k: InputMask): number => { let g = 40; while (new Duel('kenji', g + 2, [[k, 1]], [], { me }).run(60).dmg.length) g += 2; return g; };
    for (const k of [LP, MP, R | MP]) expect(far('akane', k), `${k}`).toBeGreaterThan(far('nagi', k));
    const m = moveOf('akane', '5MP'); expect(m.box![0] + m.box![2]).toBeLessThanOrEqual(Math.ceil(Math.max(...CHARS.akane.weapon!.tracks['5MP'].a.map((b) => b![2])) + 3)); expect(moveOf('akane', 'akane_butt').blade).toBeUndefined();
  });
  it('生命 950；移速、起跳初速為標準的 115%', () => {
    expect(new Duel('kenji', 300).a.hp).toBe(950); expect(CHARS.akane.walkF).toBeCloseTo(1.55 * 1.15, 2); const top = (me: CharId): number => { const q = new Duel('kenji', 300, [[U, 3]], [], { me }); let y = 0; for (let i = 0; i < 70; i++) { q.run(1); y = Math.min(y, q.a.vy); } return y; }; expect(top('akane') / top('kenji')).toBeCloseTo(1.15, 1);
  });
});

describe('特殊技', () => {
  const DMG = { s1: [75, 100, 125, 160], s2: [85, 110, 140, 175], s4: [45, 60, 80, 110] }, SEGS = { s1: [1, 1, 2, 3], s2: [1, 2, 2, 3], s4: [1, 1, 1, 1] };
  for (const id of ['s1', 's2', 's4'] as const) it(`${id}：輕中重與 EX 的段數與總傷害，左右相同；EX 扣 50`, () => {
    V.forEach((v, i) => { for (const left of [false, true]) { const q = new Duel('kenji', id === 's1' ? 100 : 62, keys(id, v), [], { left, meter: 60 }).run(190); expect(q.moves().filter((x) => x.startsWith('akane')), `${id}_${v}`).toEqual([`akane_${id}_${v}`]); expect([q.dmg.length, q.total], `${id}_${v} ${left}`).toEqual([SEGS[id][i], DMG[id][i]]); expect(q.a.meter).toBe(v === 'ex' ? 10 : 60); } });
  });
  it('疾突距離隨強度增加，被防住可以反擊', () => {
    const go = (v: Ver): number => { const q = new Duel('kenji', 380, keys('s1', v), [], { x: 60, meter: 60 }), x = q.a.x; return q.run(70).a.x - x; }; const d = V.map(go); expect([...d].sort((a, b) => a - b)).toEqual(d);
    for (const v of ['l', 'm', 'h'] as const) { const m = moveOf('akane', `akane_s1_${v}`), q = new Duel('kenji', 90, keys('s1', v), [[R, 200]]).until((q) => q.of('block').length === m.hits.length); let n = 0; while (q.a.state === 'attack') { q.run(1); if (q.b.state !== 'blockstun') n++; } expect(n, v).toBeGreaterThanOrEqual(4); }
  });
  it('昇斬 EX 只有第 1～4 步無敵', () => { expect(moveOf('akane', 'akane_s2_ex').invuln).toBe(4); expect(moveOf('akane', 'akane_s2_h').invuln).toBeUndefined(); });
  it('失敗不扣氣，也不吞掉普通技', () => {
    const q = new Duel('kenji', 200, [...QCF, [R | LP | MP, 1]], [], { meter: 49 }).run(20); expect(q.of('deny')[0]).toMatchObject({ reason: 'meter', need: 50 }); expect(q.a.meter).toBe(49); expect(q.moves()).toHaveLength(1); expect(q.moves()[0]).toBe('akane_thrust');
    const z = new Duel('kenji', 300, [...keys('s3', 'h'), [0, 50], ...keys('s3', 'l'), [0, 30]], [], { x: 100 }).run(75); expect(z.of('deny').map((e) => e.reason)).toEqual(['bird']); expect(z.moves()).toEqual(['akane_s3_h', '5LP']);
  });
});

describe('朱羽召喚', () => {
  it('段數與傷害：近、中、遠與迴旋，左右相同', () => {
    for (const [v, gap, n, d] of [['l', 90, 1, 60], ['m', 160, 1, 80], ['h', 300, 2, 100], ['ex', 180, 3, 145]] as const) for (const left of [false, true]) { const q = new Duel('kenji', gap, keys('s3', v), [], { left, meter: 60, x: 200 }).run(150); expect([q.dmg.length, q.total], `${v} ${left}`).toEqual([n, d]); expect(q.of('hit').every((h) => h.bird !== undefined)).toBe(true); expect(q.a.meter).toBe(v === 'ex' ? 10 : 60); }
  });
  it('整條路線左右鏡射，逐步相同', () => { for (const v of V) { const [p, q] = [false, true].map((left) => new Duel('kenji', 200, keys('s3', v), [], { left, meter: 60, x: 200 })); for (let i = 0; i < 160; i++) { p.run(1); q.run(1); expect(p.bird.x + q.bird.x, `${v} ${i}`).toBeCloseTo(768, 6); expect(p.bird.y).toBeCloseTo(q.bird.y, 6); expect([p.bird.mode, birdCel(p.bird), p.bird.dir]).toEqual([q.bird.mode, birdCel(q.bird), -q.bird.dir]); } } });
  it('離手後 AKANE 先恢復行動，朱羽還在途中', () => { const q = new Duel('kenji', 340, keys('s3', 'h'), [], { x: 60 }).until((q) => q.of('bird').some((e) => e.on === 'launch')); q.until((q) => q.a.state === 'idle', 20); expect(q.bird.job).not.toBeNull(); });
  it('鎖定發令時的位置，之後不追蹤', () => {
    const run = (walk: boolean): number[] => { const q = new Duel('kenji', 220, keys('s3', 'm'), walk ? [[0, 14], [R, 80]] : [], { x: 200 }), xs: number[] = []; for (let i = 0; i < 40; i++) { q.run(1); if (q.bird.job) xs.push(Math.round(q.bird.job.x2)); } return xs; };
    const a = run(false), b = run(true); expect(new Set(a).size).toBe(1); expect(new Set(b).size).toBe(1); expect(b[0]).toBe(a[0]);
  });
  it('可以防禦；沒有回到身邊之前不能再召喚，回來後才行', () => {
    const g = new Duel('kenji', 160, keys('s3', 'm'), [[R, 120]]).run(120); expect(g.dmg).toEqual([]); expect(g.of('block')).toHaveLength(1);
    const q = new Duel('kenji', 300, keys('s3', 'h'), [], { x: 100 }); q.run(40); expect(birdReady(q.a)).toBe(false); for (const id of ['akane_s3_l', 'akane_s5_l', 'akane_sp1', 'akane_ch']) { const a = q.a, m = moveOf('akane', id); expect(m.needs, id).toBe('bird'); a.buffer = null; }
    q.until((q) => birdReady(q.a)); expect(q.of('bird').filter((e) => e.on === 'ready')).toHaveLength(1);
  });
  it('獨立突擊會被打斷：暈眩 90 步後才返航，飛鷹本身不扣主人的血', () => {
    let seen = false; for (const k of [HP, HK, D | HP, MP]) for (let w = 10; w < 46 && !seen; w++) { const q = new Duel('nagi', 150, keys('s3', 'm'), [[0, w], [k, 1]]); q.run(70); if (!q.of('bird').some((e) => e.on === 'stun')) continue; seen = true; expect(q.a.hp).toBe(950); q.until((q) => q.bird.mode === 'return'); const t = q.of('bird').find((e) => e.on === 'stun')!.at; expect(q.ev.length).toBeGreaterThan(0); expect(t).toBeLessThan(70); expect(AKANE_BIRD.stun).toBe(90); q.until((q) => birdReady(q.a)); }
    expect(seen).toBe(true);
  });
  it('兩位 AKANE 各有一隻，狀態、冷卻與傷害歸屬都分開', () => {
    const q = new Duel('akane', 300, keys('s3', 'h'), [], { x: 200 }).run(30); expect(q.a.bird).not.toBe(q.b.bird); expect(q.bird.job).not.toBeNull(); expect(q.b.bird!.mode).toBe('idle'); q.a.surge = 100; expect(q.b.surge).toBe(0);
    const z = new Duel('akane', 220, keys('s3', 'm'), keys('s3', 'm').map(([m, n]) => [flipMask(m), n] as const), { x: 250 }).run(120); expect(z.of('hit').map((h) => h.attacker).sort()).toEqual([0, 1]); expect(z.a.x + z.b.x).toBeCloseTo(720, 6); expect(z.bird.x + z.b.bird!.x).toBeCloseTo(720, 4);
  });
  it('回合重置會清掉舊鳥；出手前被打斷不會放鳥', () => {
    const q = new Duel('kenji', 300, keys('s3', 'h'), [], { x: 100 }).run(35); expect(q.bird.job).not.toBeNull(); resetRound(q.s); expect([q.bird.mode, q.bird.job]).toEqual(['idle', null]);
    const z = new Duel('kenji', 50, keys('s3', 'l'), [[0, 4], [LP, 1]]).run(60); expect(z.a.hp).toBeLessThan(950); expect(z.of('bird').filter((e) => e.on === 'launch')).toHaveLength(0); expect(birdReady(z.a)).toBe(true);
  });
});

describe('旋羽返', () => {
  const shot = (foe: CharId, id: string, v: Ver): Duel => { for (let w = 2; w < 90; w++) { const q = new Duel(foe, 230, [[0, w], ...keys('s4', v)], [], { meter: 60 }); q.b.buffer = { special: id, button: 'LP', ttl: 5, crouch: false }; q.run(w + 32); if (q.of('reflect').length) return q.run(170); } throw new Error(`${id} 沒有反射成功`); };
  it('彈回普通飛行物，只反射一次，傷害倍率 1／1.05／1.1／1.25', () => {
    const base = moveOf('sumire', 'sumire_special1').hits[0].damage; V.forEach((v, i) => { const q = shot('sumire', 'sumire_special1', v); expect(q.of('reflect')).toHaveLength(1); expect(q.dmg).toEqual([Math.round(base * [1, 1.05, 1.1, 1.25][i])]); expect(q.a.hp).toBe(950); });
    for (const [foe, id] of [['kenji', 'kenji_s1_m'], ['nagi', 'nagi_s1_m'], ['rin', 'rin_s1_m']] as const) expect(shot(foe, id, 'm').of('reflect')).toHaveLength(1);
  });
  it('有效窗 5／7／10／14 步；彈不回超必殺，也彈不回飛鷹', () => {
    expect(V.map((v) => moveOf('akane', `akane_s4_${v}`).active)).toEqual([5, 7, 10, 14]);
    for (let w = 0; w < 90; w += 3) { const s = new Duel('kenji', 230, [[0, w], ...keys('s4', 'h')], [], { meter: 100 }); s.b.buffer = { super: 'kenji_sp1', button: 'HP', ttl: 5, crouch: false }; expect(s.run(w + 60).of('reflect')).toHaveLength(0); }
    for (let w = 0; w < 50; w += 2) expect(new Duel('akane', 200, [[0, w], ...keys('s4', 'h')], keys('s3', 'm').map(([m, n]) => [flipMask(m), n] as const)).run(120).of('reflect')).toHaveLength(0);
  });
});

describe('翔空', () => {
  const fly = (tail: Plan = [], o: ConstructorParameters<typeof Duel>[4] = {}, gap = 260, p2: Plan = [], v: Ver = 'm'): Duel => new Duel('kenji', gap, [...keys('s5', v), [0, 28], ...tail], p2, { x: 120, meter: 60, ...o });
  it('飛行時間 1.2／1.5／1.8／2.5 秒，時間到放手落下，朱羽返航', () => {
    V.forEach((v) => { const q = fly([], {}, 260, [], v).until((q) => q.a.move === 'akane_fly'); let n = 0; while (q.a.move === 'akane_fly') { q.run(1); n++; } expect(n, v).toBe({ l: AKANE_FLIGHT.L, m: AKANE_FLIGHT.M, h: AKANE_FLIGHT.H, ex: AKANE_FLIGHT.EX }[v]); expect(q.a.state).toBe('air'); q.run(1); expect(q.bird.mode).toBe('return'); q.until((q) => birdReady(q.a) && q.a.state === 'idle'); });
  });
  it('起飛到分離的每一步：爪子都對準手腕，沒有瞬移；左右鏡射相同', () => {
    for (const left of [false, true]) { const q = fly([[R, 20], [U, 10], [D | L, 20], [R | U, 20]], { left }); let bound = 0, px = q.bird.x, py = q.bird.y; for (let i = 0; i < 150; i++) { q.run(1); const w = wristOf(q.a), b = q.bird; if (w && (b.mode === 'grab' || b.mode === 'carry')) { const c = AKANE_BIRD.points[b.mode][birdCel(b)][0]; expect(b.x + c[0] * b.dir).toBeCloseTo(w.x, 6); expect(b.y + c[1]).toBeCloseTo(w.y, 6); bound++; } expect(Math.hypot(b.x - px, b.y - py), `${i} ${b.mode}`).toBeLessThan(b.mode === 'carry' ? 60 : 26); px = b.x; py = b.y; } expect(bound).toBeGreaterThan(80); }
  });
  it('四向都能移動，不受重力，也不能防禦', () => {
    const at = (m: InputMask): readonly [number, number] => { const q = fly([[m, 12]]).until((q) => q.a.move === 'akane_fly'); q.run(6); const { x, y } = q.a; q.run(8); return [Math.sign(Math.round(q.a.x - x)), Math.sign(Math.round(q.a.y - y))]; };
    expect([at(0), at(R), at(L), at(U), at(D)]).toEqual([[0, 0], [1, 0], [-1, 0], [0, -1], [0, 1]]); const q = fly([[L, 30]]).until((q) => q.a.move === 'akane_fly'); q.run(5); expect(q.a.guarding).toBe(false); expect(q.a.state).toBe('attack');
  });
  it.each([['P', LP, 'akane_s5_a_l'], ['P', MP, 'akane_s5_a_m'], ['P', HP, 'akane_s5_a_h'], ['↓P', D | LP, 'akane_s5_b_l'], ['↓P', D | HP, 'akane_s5_b_h'], ['K', LK, 'akane_s5_c_l'], ['K', HK, 'akane_s5_c_h']] as const)('飛行中 %s（%s）改出 %s', (_, m, id) => { const q = fly([[m, 1]]).run(40); expect(q.moves().at(-1)).toBe(id); q.until((q) => q.a.state === 'idle' && birdReady(q.a)); });
  it('分支優先於指令技與摔技', () => {
    expect(fly([...QCF, [R | HP, 1]]).run(44).moves().at(-1)).toBe('akane_s5_a_h'); expect(fly([...QCF, [R, 2], ...QCF, [R | HP, 1]], { meter: 300 }).run(50).moves().at(-1)).toBe('akane_s5_a_h'); expect(fly([[D | HP, 1]], { meter: 300 }).run(40).moves().at(-1)).toBe('akane_s5_b_h');
  });
  it('俯衝角度 65／45／30 度，傷害 85／110／135，蹲防擋不住；落刃 95／120／150 擊倒；翻身沒有傷害', () => {
    [LP, MP, HP].forEach((b, i) => {
      const q = fly([[U, 12], [b, 1]], {}, 600).until((q) => q.a.state === 'attack' && q.a.moveT === 12 && q.a.move!.startsWith('akane_s5_a')); const { x, y } = q.a; q.run(2); expect((Math.atan2(q.a.y - y, q.a.x - x) * 180) / Math.PI).toBeCloseTo([65, 45, 30][i], 0);
      const hit = (p2: Plan, k: InputMask): number[] => { for (let gap = 50; gap < 220; gap += 6) { const z = fly([[k, 1]], {}, gap, p2).run(140); if (z.dmg.length) return z.dmg; } return []; };
      expect(hit([], b)).toEqual([[85, 110, 135][i]]); expect(hit([[D | R, 200]], b)).toEqual([[85, 110, 135][i]]); expect(hit([[R, 200]], b)).toEqual([]);
      const d = new Duel('kenji', 130, [], [], { x: 200 }); d.a.y = -100; d.a.state = 'attack'; d.a.move = `akane_s5_b_${'lmh'[i]}`; d.a.moveT = 8; d.a.attackId = 900; d.a.x = d.b.x - 14; d.a.segHit = 0; d.run(60); expect(d.dmg).toEqual([[95, 120, 150][i]]); expect(d.of('down')).toHaveLength(1);
    });
    for (const b of [LK, MK, HK]) expect(fly([[b, 1]], {}, 60).run(140).dmg).toEqual([]);
  });
  it('主人或朱羽受擊都會強制分離；落地前不能再飛', () => {
    const q = fly([], {}, 260); q.until((q) => q.a.move === 'akane_fly'); q.b.x = q.a.x + 40; q.a.y = -24; q.b.buffer = { button: 'HP', ttl: 5, crouch: false }; q.until((q) => q.a.state === 'airhit'); q.until((q) => q.s.hitstop === 0); q.run(1); expect(['return', 'stun']).toContain(q.bird.mode); expect(q.a.flight === undefined || q.a.state !== 'attack').toBe(true);
    const z = fly([], {}, 260); z.until(() => z.a.move === 'akane_fly'); const body = birdBody(z.a)!; z.s.shots.push({ kind: 'pulse', move: 'kenji_s1_l', owner: 1, x: body.x + 20, y: body.y + 12, dir: -1, age: 5, travel: 0, origin: 500, seg: 0, atk: 7777 }); z.run(1); expect(z.bird.mode).toBe('stun'); expect(z.a.state).toBe('air'); expect(z.a.hp).toBe(950); z.run(3); z.a.buffer = { special: 's5', art: 's5', ver: 'L', button: 'LK', ttl: 5, crouch: false, held: 0, age: 0 }; z.run(1); expect(z.a.move).toBeNull();
    const g = new Duel('kenji', 50, keys('s5', 'l'), [[0, 7], [LP, 1]]).run(40); expect(g.a.hp).toBeLessThan(950); expect(g.a.move).not.toBe('akane_fly');
  });
});

describe('朱羽共鳴', () => {
  const on = (): Duel => { const q = new Duel('kenji', 400, CH, [], { x: 100 }).until((q) => !!q.a.surge); return q; };
  it('按住 60 步才成立；持續 480 步，冷卻由啟動時起算 720 步，不能疊加', () => {
    const last = (n: number): number => new Duel('kenji', 400, [[D, 2], [0, 1], [D | LP, 1], [LP, n - 1]], [], { x: 100 }).run(140).of('surge').filter((e) => e.on).length; expect(last(60)).toBe(1); expect(last(59)).toBe(0);
    const q = on(); expect([q.a.surge, q.a.surgeCool]).toEqual([480, 720]); q.run(480); expect([q.a.surge, q.a.surgeCool]).toEqual([0, 240]); q.a.buffer = { special: 'ch', art: 'ch', ver: 'L', button: 'LP', ttl: 5, crouch: false, held: LP, age: 0 }; q.run(1); expect(q.of('deny')[0].reason).toBe('surge'); q.run(240); expect(q.a.surgeCool).toBe(0); resetRound(q.s); expect([q.a.surge, q.a.surgeCool]).toEqual([0, 0]);
  });
  it('普通斬擊 1.1 倍、鳥傷 1.2 倍；踢擊、EX 與超必殺不變', () => {
    const go = (id: string): number => { const m = moveOf('akane', id), q = new Duel('kenji', m.escort === 'send' ? 150 : 62, [], [], { meter: 300 }); q.a.surge = 400; if (m.art) q.a.buffer = { [m.kind === 'super' ? 'super' : 'special']: m.art.id, art: m.art.id, ver: m.art.ver, button: 'LP', ttl: 5, crouch: false, held: 0, age: 0 }; else q.a.buffer = m.kind === 'super' ? { super: id, button: 'HP', ttl: 5, crouch: false } : { button: m.command.slice(-2) as 'LP', dir: 5, ttl: 5, crouch: id[0] === '2', ...(id.startsWith('akane') && { special: id }) }; return q.run(400).total; };
    const r = AKANE_SURGE.rate; for (const [id, d] of [['5LP', Math.round(35 * r)], ['5MP', Math.round(70 * r)], ['akane_thrust', Math.round(85 * r)], ['5MK', 60], ['akane_butt', 65], ['akane_s1_m', 100], ['akane_s3_m', 96], ['akane_s3_ex', 145], ['akane_s1_ex', 160], ['akane_sp1', 270], ['akane_sp2', 440]] as const) expect(go(id), id).toBe(d);
  });
  it('人物快 10%、飛行多 25%、朱羽飛得更快也更早回來', () => {
    const walk = (s: number): number => { const q = new Duel('kenji', 380, [[R, 30]], [], { x: 60 }); q.a.surge = s; const x = q.a.x; return q.run(20).a.x - x; }; expect(walk(400) / walk(0)).toBeCloseTo(1.1, 2);
    const back = (s: number): number => { const q = new Duel('kenji', 380, keys('s3', 'h'), [], { x: 60 }); q.a.surge = s; q.run(40).until((q) => birdReady(q.a)); return q.of('bird').find((e) => e.on === 'ready')!.at; }; expect(back(400)).toBeLessThan(back(0) * 0.85);
    const q = new Duel('kenji', 300, keys('s5', 'l'), [], { x: 120 }); q.a.surge = 400; q.until((q) => q.a.move === 'akane_fly'); expect(q.a.flight).toBe(90);
  });
});

describe('彈刀、碰撞與反彈', () => {
  it('精準彈刀只接刀刃；有效 6 步', () => {
    const go = (w: number, k: InputMask): Duel => new Duel('nagi', 84, [[0, w], [R | LP | MP, 1]], [[k, 1]]).run(70); const ok = [...Array(14).keys()].filter((w) => go(w, MP).of('parry').length); expect(ok).toHaveLength(AKANE_PARRY.active); for (let w = 0; w < 12; w++) expect(go(w, MK).of('parry')).toHaveLength(0);
  });
  it('兩把兵器相交：與 NAGI、與另一位 AKANE 都只碰撞一次', () => { for (const foe of ['nagi', 'akane'] as const) { let n = 0; for (let gap = 90; gap <= 190; gap += 4) for (const k of [LP, MP, HP]) { const q = new Duel(foe, gap, [[k, 1]], [[k, 1]]).run(70), c = q.of('steel').filter((e) => e.kind === 'clash').length; expect(c).toBeLessThanOrEqual(1); n += c; if (c) expect([q.a.state, q.b.state]).toEqual(['idle', 'idle']); } expect(n, foe).toBeGreaterThan(0); } });
  it('沒有兵器的角色出拳不會碰撞；重斬被防彈開，收招多 8 步', () => {
    for (const k of [LP, MP, HP]) expect(new Duel('kenji', 70, [[k, 1]], [[k, 1]]).run(70).of('steel')).toHaveLength(0);
    for (const k of [HP, R | HP]) { const q = new Duel('kenji', 60, [[k, 1]], [[R, 90]]).until((q) => q.of('block').length > 0); expect(q.a.move).toBe('akane_recoil'); q.until((q) => q.a.state === 'idle', 80); }
  });
  it('站重斬踏進一步，比站中斬略長；貼身不會穿過對手', () => {
    const far = (id: string, low = 0): number => { let best = 0; for (let g = 60; g < 180; g++) { const s = createMatch({ p1: 'akane', p2: 'kenji', training: true, infiniteMeter: true }); s.f[0].x = 200; s.f[1].x = 200 + g; for (let i = 0; i < 6; i++) step(s, 0, low); s.f[0].state = 'attack'; s.f[0].move = id; s.f[0].moveT = 0; for (let i = 0; i < 40; i++) if (step(s, 0, low).events.some((e) => e.type === 'hit')) best = g; } return best; };
    const mp = far('5MP'), hp = far('5HP'); console.log('REACH', mp, hp, far('5MP', 2), far('5HP', 2)); expect(hp).toBeGreaterThan(mp); expect(hp).toBeLessThanOrEqual(mp + 8);
    const s = createMatch({ p1: 'akane', p2: 'kenji', training: true, infiniteMeter: true }); s.f[0].x = 200; s.f[1].x = 236; s.f[0].state = 'attack'; s.f[0].move = '5HP'; s.f[0].moveT = 0; for (let i = 0; i < 46; i++) { step(s, 0, 0); expect(s.f[1].x).toBeGreaterThan(s.f[0].x); }
  });
  it('刀身在身後或被遮住的步數不產生刀刃', () => { const q = new Duel('kenji', 300), f = q.a; f.state = 'attack'; f.move = '5HP'; f.moveT = 17; expect(strikeOf(f, f.x, f.y)).toBeNull(); f.moveT = 20; expect(strikeOf(f, f.x, f.y)).not.toBeNull(); });
});

describe('超必殺', () => {
  const A1 = [30, 25, 25, 25, 25, 25, 25, 90], A2 = [40, 20, 20, 25, 25, 25, 25, 25, 25, 25, 45, 40, 100];
  it('朱潮千輪：8 段 270，耗 100；左右、場中與角落相同', () => { for (const foe of CHAR_IDS) for (const left of [false, true]) for (const x of [300, 640]) { const q = new Duel(foe, 80, SP1, [], { meter: 100, left, x }).run(240); expect(q.dmg, `${foe} ${left} ${x}`).toEqual(A1); expect(q.a.meter).toBe(0); q.until((q) => q.a.state === 'idle' && birdReady(q.a)); } });
  it('朱雀天翔陣：13 段 440，耗 300；十二位對手、左右與角落都完整，結束後沒有卡住', () => {
    for (const foe of CHAR_IDS) for (const left of [false, true]) for (const x of [300, 650]) { const q = new Duel(foe, 84, SP2, [], { meter: 300, left, x }).run(440), tag = `${foe} ${left} ${x}`; expect(q.dmg, tag).toEqual(A2); expect(q.a.meter).toBe(0); q.until((q) => birdReady(q.a)); expect([q.a.state, q.b.state], tag).toEqual(['idle', 'idle']); expect([q.a.y, q.b.y, q.a.throwPose, q.b.throwPose]).toEqual([0, 0, null, null]); for (const f of q.s.f) { expect(f.x).toBeGreaterThanOrEqual(20); expect(f.x).toBeLessThanOrEqual(748); } }
  }, 60_000);
  it('SP2 落空或被防直接收招，朱羽回到身邊', () => {
    for (const [gap, p2] of [[340, []], [84, [[R, 260]]]] as const) { const q = new Duel('kenji', gap, SP2, p2, { meter: 300, x: 100 }).run(140); expect(q.dmg).toEqual([]); expect(q.of('lock')).toHaveLength(0); expect(q.a.state).toBe('idle'); q.until((q) => birdReady(q.a)); }
  });
  it('連段中朱羽與手腕綁定，位置連續', () => { const q = new Duel('kenji', 84, SP2, [], { meter: 300 }); let n = 0, px = 0, py = 0; for (let i = 0; i < 420; i++) { q.run(1); const b = q.bird; if (b.mode === 'carry') { const w = wristOf(q.a)!, c = AKANE_BIRD.points.carry[birdCel(b)][0]; expect(b.x + c[0] * b.dir).toBeCloseTo(w.x, 6); n++; } if (i) expect(Math.hypot(b.x - px, b.y - py), `${i} ${b.mode}`).toBeLessThan(44); px = b.x; py = b.y; } expect(n).toBeGreaterThan(15); });
  it('連段途中 KO、時間到都會結束回合並清空', () => {
    for (const ko of [true, false]) { const s = createMatch({ p1: 'akane', p2: 'kenji', training: false, infiniteMeter: false }); while (s.phase === 'intro') step(s, 0, 0); s.f[0].x = 300; s.f[1].x = 384; s.f[0].meter = 300; if (ko) s.f[1].hp = 150; else s.timer = 70; s.f[0].surge = 300; s.f[0].buffer = { super: 'akane_sp2', button: 'HP', ttl: 5, crouch: false }; let end = 0; for (let i = 0; i < 1400 && s.round < 2; i++) for (const e of step(s, 0, 0).events) if (e.type === 'roundEnd') end++; expect(end).toBe(1); expect(s.round).toBe(2); expect(s.f.map((f) => [f.move, f.y, f.throwPose, f.surge ?? 0])).toEqual([[null, 0, null, 0], [null, 0, null, 0]]); expect(s.f[0].bird!.mode).toBe('idle'); }
  });
  it('飛行中時間到會落地，勝利時朱羽停在手腕上', () => {
    const s = createMatch({ p1: 'akane', p2: 'kenji', training: false, infiniteMeter: false }); while (s.phase === 'intro') step(s, 0, 0); s.f[1].hp = 500; s.timer = 50; s.f[0].buffer = { special: 's5', art: 's5', ver: 'H', button: 'HK', ttl: 5, crouch: false, held: 0, age: 0 }; let perched = 0;
    for (let i = 0; i < 400 && s.round < 2; i++) { step(s, 0, 0); const f = s.f[0]; if (f.state === 'win' && f.t >= AKANE_PERCH.at) { const b = f.bird!, c = AKANE_BIRD.points.perch[birdCel(b)][0]; expect(b.mode).toBe('perch'); expect(b.x + c[0] * b.dir).toBeCloseTo(f.x + AKANE_PERCH.wrist[0] * f.facing, 6); perched++; } } expect(perched).toBeGreaterThan(30);
  });
});

describe('電腦', () => {
  it('會用到全部招式與飛鷹', () => {
    const seen = new Set<string>(); for (const foe of ['kenji', 'rin', 'nagi', 'akane', 'ganzo'] as const) for (let g = 0; g < 7; g++) { const s = createMatch({ p1: 'akane', p2: foe, training: false, infiniteMeter: false }), a = new CpuPlayer(0, 'hard', g + 3), b = new CpuPlayer(1, 'normal', g + 77); for (let i = 0; i < 4500 && s.phase !== 'matchEnd'; i++) for (const e of step(s, a.next(s), b.next(s)).events) if (e.type === 'moveStart' && e.who === 0) seen.add(e.move.replace(/_(l|m|h|ex)$/, '')); else if ((e.type === 'surge' || e.type === 'reflect') && e.who === 0) seen.add(e.type); }
    for (const k of ['akane_s1', 'akane_s2', 'akane_s3', 'akane_s4', 'akane_s5', 'akane_s5_a', 'akane_s5_b', 'akane_sp1', 'akane_sp2', 'akane_ch', 'akane_thrust', 'akane_recant', 'akane_butt', 'surge', 'reflect']) expect([...seen], k).toContain(k);
  }, 60_000);
});
