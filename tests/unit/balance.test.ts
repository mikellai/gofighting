import { describe, expect, it } from 'vitest';
import { CpuPlayer } from '../../src/ai/cpu';
import { createMatch, step } from '../../src/core/sim';
import { CHARS, CHAR_IDS } from '../../src/data/moves';

describe('AI 平衡', () => {
  it('十二位角色互打：都能分出勝負、會用全部必殺，且沒有一面倒', () => {
    const win = Object.fromEntries(CHAR_IDS.map((c) => [c, 0])), used = new Set<string>(); let per = 0;
    for (const a of CHAR_IDS) { per = 0; for (const b of CHAR_IDS) if (a !== b) for (let g = 0; g < 12; g++) {
      const s = createMatch({ p1: a, p2: b, training: false, infiniteMeter: false }), c = [new CpuPlayer(0, 'normal', g * 2 + 7), new CpuPlayer(1, 'normal', g * 2 + 70_007)] as const;
      for (let i = 0; s.phase !== 'matchEnd' && i < 60_000; i++) { step(s, c[0].next(s), c[1].next(s)); for (const f of s.f) if (f.move) used.add(f.move); }
      expect(s.phase).toBe('matchEnd'); win[s.winner === 0 ? a : b]++; per += 2;
    } }
    console.log('角色勝率', CHAR_IDS.map((c) => `${c} ${(win[c] / per * 100).toFixed(0)}%`).join('　'));
    for (const c of CHAR_IDS) { expect(win[c] / per, c).toBeGreaterThan(0.35); expect(win[c] / per, c).toBeLessThan(0.65); for (const m of [...CHARS[c].specials, ...CHARS[c].supers]) expect(used).toContain(m.move); }
  }, 90_000);
});
