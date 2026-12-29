import { describe, expect, it } from 'vitest';
import { rules } from '../../src/core/grapple.mjs';
import { CpuPlayer, toMask } from '../../src/ai/cpu';
import { STAGE_MARGIN, STAGE_W } from '../../src/data/constants';
import { CHAR_IDS, maxHp } from '../../src/data/moves';
import { Btn, Sim } from './helpers';

export const T = Btn.LP | Btn.LK;
/** 前摔或背摔，朝目前面向；按一步後放開 */
export const grab = (s: Sim, back = false, foe = 0): Sim => { s.tick(toMask({ dir: back ? 4 : 5, grab: true }, s.a.facing), foe); return s; };
/** 每步檢查位置連續、不出界，直到雙方恢復 */
export function play(s: Sim, n = 90, foe: (i: number) => number = () => 0): void {
  for (let i = 0; i < n; i++) {
    const x = [s.a.x, s.b.x], y = [s.a.y, s.b.y];
    s.tick(0, foe(i));
    s.s.f.forEach((f, j) => {
      expect(Math.abs(f.x - x[j])).toBeLessThan(18); expect(Math.abs(f.y - y[j])).toBeLessThan(22);
      expect(f.x).toBeGreaterThanOrEqual(STAGE_MARGIN); expect(f.x).toBeLessThanOrEqual(STAGE_W - STAGE_MARGIN); expect(f.y).toBeLessThanOrEqual(0);
    });
  }
}
export const count = (s: Sim, t: string): number => s.ev.filter((e) => e.type === t).length;
export const idle = (s: Sim): void => { for (const f of s.s.f) { expect(f.state).toBe('idle'); expect(f.y).toBe(0); expect(f.throwPose).toBeNull(); } expect(s.s.grips).toEqual([null, null]); };

/** 靠牆站位：cornered 為貼牆的一方 */
export const wall = (s: Sim, at: number, cornered: 'a' | 'b', gap = 50): Sim => { s[cornered].x = at; s[cornered === 'a' ? 'b' : 'a'].x = at + gap * (at < 384 ? 1 : -1); return s.run(1); };
export const WALLS = [STAGE_MARGIN, STAGE_W - STAGE_MARGIN] as const;

/** 十二人互摔共 144 種；以攻方分組，讓各測試檔平行執行 */
export const throwPairs = (from: number, to: number): void => { describe('角色配對', () => {
  for (const x of CHAR_IDS.slice(from, to)) for (const y of CHAR_IDS) describe(`${x} 摔 ${y}`, () => {
    /** 中央左右兩側，以及攻守雙方分別貼左牆、右牆 */
    const spots: [string, () => Sim][] = [
      ['左側', () => new Sim(x, y).gap(60)], ['右側', () => new Sim(x, y).swap(60)], ['貼身', () => new Sim(x, y).gap(28)], ['最遠', () => new Sim(x, y).gap(76)],
      ...WALLS.flatMap((w) => (['a', 'b'] as const).map((c): [string, () => Sim] => [`${w < 384 ? '左' : '右'}牆 ${c === 'a' ? '攻方' : '守方'}貼牆`, () => wall(new Sim(x, y), w, c)])),
    ];
    it('前摔與背摔：左右與牆角都只在落地扣血一次，姿勢依序，落地後換邊正確', () => {
      for (const [where, make] of spots) for (const back of [false, true]) {
        const s = make(), d = Math.sign(s.b.x - s.a.x), label = `${where} ${back ? '背摔' : '前摔'}`, cels: number[] = [], foe = new Set<string>(); let peak = 0;
        grab(s, back);
        for (let i = 0; i < 95; i++) {
          const hp = s.b.hp, n = count(s, 'slam'); play(s, 1);
          const m = /^throw-(\d)$/.exec(s.a.throwPose ?? ''); if (m && s.a.state === 'throw') cels.push(+m[1]);
          if (s.b.throwPose) foe.add(s.b.throwPose); peak = Math.min(peak, s.b.y);
          // 扣血與落地必須在同一步，而且守方已經貼地
          if (s.b.hp !== hp) { expect(count(s, 'slam'), label).toBe(n + 1); expect(s.b.y).toBe(0); expect(Math.abs(s.b.x - s.a.x), label).toBeGreaterThanOrEqual(99.9); expect(Math.min(s.b.x - STAGE_MARGIN, STAGE_W - STAGE_MARGIN - s.b.x), label).toBeGreaterThanOrEqual(35.9); }
        }
        expect([...new Set(cels)], label).toEqual([0, 1, 2, 3, 4, 5]); expect(cels, label).toEqual([...cels].sort());
        expect(peak, label).toBeLessThan(-30); for (const q of ['recoil', 'mid-07', 'mid-08', 'down', 'mid-05', 'crouch', 'mid-04']) expect(foe.has(q), `${label} ${q}`).toBe(true);
        expect([s.a.hp, s.b.hp], label).toEqual([maxHp(x), maxHp(y) - 120]); expect([count(s, 'grab'), count(s, 'slam'), count(s, 'down'), s.hits().length]).toEqual([1, 1, 0, 0]);
        expect(Math.sign(s.b.x - s.a.x), label).toBe(back ? -d : d); expect([s.a.facing, s.b.facing]).toEqual(back ? [-d, d] : [d, -d]); idle(s);
      }
    });
    it('拆摔、跳躍閃避、距離外抓空：都不扣血', () => {
      for (const back of [false, true]) for (const side of [false, true]) {
        const at = (g: number): Sim => (side ? new Sim(x, y).swap(g) : new Sim(x, y).gap(g));
        const t = grab(at(60), back); play(t, 80, (i) => (i === 7 ? T : 0)); expect(count(t, 'tech')).toBe(1); expect(t.b.hp).toBe(maxHp(y)); expect(Math.abs(t.a.x - t.b.x)).toBeCloseTo(134); idle(t);
        const j = grab(at(60), back); j.run(1); j.run(4, 0, Btn.U); j.run(70); expect([count(j, 'throwMiss'), count(j, 'grab'), j.b.hp]).toEqual([1, 0, maxHp(y)]); idle(j);
        const m = grab(at(80), back); m.run(rules.startup); expect(m.a.throwPose).toBe('throw-0'); m.run(rules.recovery - 1); expect(m.a.state).toBe('grab'); m.run(1); expect([m.a.state, m.b.hp, count(m, 'throwMiss')]).toEqual(['idle', maxHp(y), 1]);
      }
    });
    it('摔技 KO：中央與牆角都只結束一回合，倒地不懸空', () => {
      for (const back of [false, true]) for (const make of [spots[0][1], spots[1][1], spots[5][1], spots[7][1]]) {
        const s = make(); s.b.hp = 100; grab(s, back); s.run(130);
        expect([s.b.hp, s.b.state, s.b.y, count(s, 'slam'), count(s, 'roundEnd')]).toEqual([0, 'ko', 0, 1, 1]); expect(s.s.wins).toEqual([1, 0]); expect(s.s.f.every((f) => !f.throwPose)).toBe(true);
      }
    });
    it('CPU 會對這個對手使用摔技', () => {
      let n = 0;
      for (let g = 0; g < 40 && !n; g++) { const s = new Sim(x, y), p = new CpuPlayer(0, 'normal', g + 1), q = new CpuPlayer(1, 'normal', g + 501); for (let i = 0; i < 3000 && s.s.phase === 'fight' && !n; i++) { s.tick(p.next(s.s), q.next(s.s)); n = s.ev.filter((e) => e.type === 'slam' && e.attacker === 0).length; } }
      expect(n).toBeGreaterThan(0);
    });
  });
}); };
