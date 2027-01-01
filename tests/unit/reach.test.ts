import { describe, expect, it } from 'vitest';
import { hurtBoxes } from '../../src/core/boxes';
import { CHARS, CHAR_IDS, maxHp, moveOf } from '../../src/data/moves';
import { isSix } from '../../src/core/arts';
import type { CharId } from '../../src/core/types';
import { Sim } from './helpers';

const charOf = (id: string): CharId => id.split('_')[0] as CharId;
const buffer = (t: Sim, id: string): void => { t.a.buffer = { special: id, button: moveOf(t.a.char, id).command.slice(-2) as 'LP', ttl: 5, crouch: false }; };
const ANTI_AIR = ['luna_special3', 'diego_special2', 'nagi_special3', 'akane_special3', 'ganzo_special3', 'sumire_special3', 'hayate_special3', 'nera_special3'];
// 六鍵角色的指令技依強度分版本，只有 EX 對空技無敵；見 kenji.test.ts、rin.test.ts、rex.test.ts
const SPECIALS = CHAR_IDS.filter((c) => !isSix(c)).flatMap((c) => CHARS[c].specials.map((s) => s.move)).filter((id) => { const m = moveOf(charOf(id), id); return !m.parry && !m.reflect; });

describe('必殺的攻擊距離', () => {
  it.each(SPECIALS)('%s 比重腳更遠，重拳在最遠處命中後也接得到', (id) => {
    const t = new Sim(charOf(id), 'rin').gap(96); buffer(t, id); t.run(60);
    expect(t.hits().some((h) => h.move === id), '單獨使用').toBe(true);
    for (const d of [28, 56, 84]) {
      const c = new Sim(charOf(id), 'rin').gap(d); c.a.buffer = { button: 'HP', ttl: 5, crouch: false };
      let sent = false;
      for (let i = 0; i < 90; i++) { c.tick(); if (!sent && c.a.cancelTicks > 0) { buffer(c, id); sent = true; } }
      expect(c.hits().some((h) => h.move === id && h.combo === 2), `重拳距離 ${d}`).toBe(true);
    }
  });
});

describe('對空技的出招無敵', () => {
  it('只有對空技與 NERA 的反斬有無敵，且收招時沒有', () => {
    expect(CHAR_IDS.flatMap((c) => Object.values(CHARS[c].moves).filter((m) => m.invuln && m.id !== 'nera_riposte' && !(m.art?.ver === 'EX')).map((m) => m.id)).sort()).toEqual([...ANTI_AIR].sort());
    for (const id of ANTI_AIR) { const m = moveOf(charOf(id), id); expect(m.invuln).toBe(m.startup + 2); expect(m.invuln).toBeLessThan(m.startup + m.active); }
  });
  it.each(ANTI_AIR)('%s 無敵期間沒有受擊框，結束後恢復', (id) => {
    const t = new Sim(charOf(id), 'rin').gap(300), m = moveOf(t.a.char, id); buffer(t, id); t.tick();
    for (let i = 1; i <= m.startup + m.active; i++) { expect(t.a.moveT).toBe(i); expect(hurtBoxes(t.a).length > 0, `第 ${i} 步`).toBe(i > m.invuln!); t.tick(); }
  });
  it.each(ANTI_AIR)('%s 起手時被跳躍重腳碰到不會中斷，並打中對手', (id) => {
    const t = new Sim(charOf(id), 'rin').gap(60); t.b.state = 'air'; t.b.y = -50; t.b.vy = 1; t.b.vx = -1;
    t.b.buffer = { button: 'HK', ttl: 5, crouch: false }; t.run(6);
    buffer(t, id); t.run(40);
    expect(t.a.hp).toBe(maxHp(t.a.char)); expect(t.hits().map((h) => h.move)).toEqual([id]);
  });
});
