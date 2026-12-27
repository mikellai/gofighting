import { describe, expect, it } from 'vitest';
import { CpuPlayer, TUNING, type Difficulty } from '../../src/ai/cpu';
import { createMatch, step } from '../../src/core/sim';
import { CHARS, CHAR_IDS } from '../../src/data/moves';
import { PLANS } from '../../src/ai/cpu';

/** 高難度一方的勝率：四種角色組合、左右交換，種子固定所以結果可重現。 */
function rate(hi: Difficulty, lo: Difficulty, each: number): number {
  let won = 0, total = 0;
  for (const a of ['rex', 'rin'] as const) for (const b of ['rex', 'rin'] as const) for (const side of [0, 1] as const) for (let g = 0; g < each; g++) {
    const s = createMatch({ p1: side ? b : a, p2: side ? a : b, training: false, infiniteMeter: false });
    const c = [new CpuPlayer(0, side ? lo : hi, g * 2 + 1), new CpuPlayer(1, side ? hi : lo, g * 2 + 50_001)] as const;
    for (let i = 0; s.phase !== 'matchEnd' && i < 60_000; i++) step(s, c[0].next(s), c[1].next(s));
    expect(s.phase).toBe('matchEnd');
    total++; if (s.winner === side) won++;
  }
  return won / total;
}

describe('AI 難度', () => {
  it.each([['normal', 'easy'], ['hard', 'normal']] as const)('%s 對 %s 有優勢但不是必勝', (hi, lo) => {
    const r = rate(hi, lo, 40);
    console.log(`${hi} 對 ${lo} 勝率 ${(r * 100).toFixed(1)}%`);
    expect(r).toBeGreaterThan(0.65); expect(r).toBeLessThan(0.85);
  }, 30_000);
  it('每項參數都隨難度變強', () => {
    const { easy, normal, hard } = TUNING;
    for (const k of ['delay', 'interval'] as const) { expect(easy[k]).toBeGreaterThan(normal[k]); expect(normal[k]).toBeGreaterThan(hard[k]); }
    for (const k of ['block', 'antiAir', 'punish', 'combo', 'attack'] as const) { expect(easy[k]).toBeLessThan(normal[k]); expect(normal[k]).toBeLessThan(hard[k]); }
  });
  it('六位角色的打法都指向自己的招式', () => {
    for (const c of CHAR_IDS) for (const m of [PLANS[c].rush, PLANS[c].mix, PLANS[c].antiAir, PLANS[c].zone, ...PLANS[c].skills.map(([id]) => id)]) if (m) expect(CHARS[c].specials.map((x) => x.move)).toContain(m);
  });
  it.each(CHAR_IDS)('%s 看到對手被打飛時不出招，只靠近', (c) => {
    for (let seed = 1; seed <= 20; seed++) for (const d of [50, 100, 170]) {
      const s = createMatch({ p1: c, p2: 'rin', training: true, infiniteMeter: true }), cpu = new CpuPlayer(0, 'hard', seed);
      s.f[0].x = 384 - d / 2; s.f[1].x = 384 + d / 2; s.f[0].meter = 300;
      for (let i = 0; i < 60; i++) {
        // 固定在被打飛的半空，只看電腦的決定
        Object.assign(s.f[1], { state: 'airhit', y: -40, vy: 0, vx: 0 });
        step(s, cpu.next(s), 0); expect(s.f[0].move, `距離 ${d} 種子 ${seed}`).toBeNull();
      }
    }
  });
  it('不會一直貼身，會後退拉開，且必殺占出招四成以上', () => {
    for (const a of CHAR_IDS) {
      let n = 0, near = 0, back = 0, skill = 0, all = 0;
      for (const b of CHAR_IDS) if (a !== b) for (let g = 0; g < 4; g++) {
        const s = createMatch({ p1: a, p2: b, training: false, infiniteMeter: false }), c = [new CpuPlayer(0, 'normal', g * 2 + 7), new CpuPlayer(1, 'normal', g * 2 + 70_007)] as const;
        for (let i = 0; s.phase !== 'matchEnd' && i < 60_000; i++) {
          for (const e of step(s, c[0].next(s), c[1].next(s)).events) if (e.type === 'moveStart' && e.who === 0) { all++; if (e.kind !== 'normal') skill++; }
          if (s.phase !== 'fight') continue;
          n++; if (Math.abs(s.f[0].x - s.f[1].x) <= 82) near++; if (s.f[0].state === 'walkB' || s.f[0].state === 'backdash') back++;
        }
      }
      console.log(`${a} 貼身 ${(near / n * 100).toFixed(0)}%　後退 ${(back / n * 100).toFixed(0)}%　必殺占比 ${(skill / all * 100).toFixed(0)}%`);
      expect(near / n, a).toBeLessThan(0.65); expect(back / n, a).toBeGreaterThan(0.1); expect(skill / all, a).toBeGreaterThan(0.4); expect(skill / all, a).toBeLessThan(0.75);
    }
  }, 30_000);
  it('被逼到角落時不會一直後退', () => {
    for (const c of CHAR_IDS) {
      const s = createMatch({ p1: c, p2: 'rin', training: true, infiniteMeter: false }), cpu = new CpuPlayer(0, 'normal', 3); let out = 0, hits = 0;
      s.f[0].x = 30; s.f[1].x = 90;
      for (let i = 0; i < 1800; i++) { for (const e of step(s, cpu.next(s), 0).events) if (e.type === 'moveStart' && e.who === 0) hits++; if (s.f[0].x > 80) out++; }
      expect(out, c).toBeGreaterThan(0); expect(hits, c).toBeGreaterThan(5);
    }
  });
  it('六位角色互打：都能分出勝負、會用全部必殺，且沒有一面倒', () => {
    const win = Object.fromEntries(CHAR_IDS.map((c) => [c, 0])), used = new Set<string>(); let per = 0;
    for (const a of CHAR_IDS) { per = 0; for (const b of CHAR_IDS) if (a !== b) for (let g = 0; g < 12; g++) {
      const s = createMatch({ p1: a, p2: b, training: false, infiniteMeter: false }), c = [new CpuPlayer(0, 'normal', g * 2 + 7), new CpuPlayer(1, 'normal', g * 2 + 70_007)] as const;
      for (let i = 0; s.phase !== 'matchEnd' && i < 60_000; i++) { step(s, c[0].next(s), c[1].next(s)); for (const f of s.f) if (f.move) used.add(f.move); }
      expect(s.phase).toBe('matchEnd'); win[s.winner === 0 ? a : b]++; per += 2;
    } }
    console.log('角色勝率', CHAR_IDS.map((c) => `${c} ${(win[c] / per * 100).toFixed(0)}%`).join('　'));
    for (const c of CHAR_IDS) { expect(win[c] / per, c).toBeGreaterThan(0.35); expect(win[c] / per, c).toBeLessThan(0.65); for (const m of [...CHARS[c].specials, ...CHARS[c].supers]) expect(used).toContain(m.move); }
  }, 30_000);
});
