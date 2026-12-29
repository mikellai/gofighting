import { beforeEach, describe, expect, it } from 'vitest';
import { Rng } from '../../src/ai/rng';
import { CHAR_IDS } from '../../src/data/moves';
import { foeOf, isLast, newLadder } from '../../src/services/ladder';
import { ladder, nextStage, session, startLadder } from '../../src/services/session';

describe('VS CPU 闖關', () => {
  beforeEach(() => { session.ladder = null; session.setup = { mode: 'cpu', p1: 'rex', p2: 'rin', difficulty: 'normal' }; });
  it('對手隨機排序、不含自己、不重複，且每人都可能排第一', () => {
    for (const me of CHAR_IDS) {
      const r = new Rng(9), first = new Set<string>();
      for (let i = 0; i < 300; i++) { const l = newLadder(me, () => r.next()); expect([...l.order, me].sort()).toEqual([...CHAR_IDS].sort()); expect(l.stage).toBe(0); first.add(foeOf(l)); }
      expect(first.size).toBe(CHAR_IDS.length - 1);
    }
  });
  it('逐關前進到最後一關，每關都換成排定的對手', () => {
    startLadder('nagi'); const l = ladder()!, seen = [session.setup.p2];
    while (!isLast(l)) { nextStage(l); expect(ladder()).toBe(l); seen.push(session.setup.p2); }
    expect(seen).toEqual(l.order); expect(seen).toHaveLength(11);
  });
  it('雙人、訓練或另外指定的對戰不算闖關', () => {
    startLadder('rex'); session.setup.mode = 'versus'; expect(ladder()).toBeNull();
    session.setup.mode = 'cpu'; expect(ladder()).not.toBeNull(); session.setup.p1 = 'kenji'; expect(ladder()).toBeNull();
  });
});
