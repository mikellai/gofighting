import { describe, expect, it } from 'vitest';
import { skill } from '../../src/core/nova.mjs';
import { shotOf } from '../../src/core/projectiles';
import { CpuPlayer } from '../../src/ai/cpu';
import { moveOf } from '../../src/data/moves';
import { Btn, k, Sim } from './helpers';

const NOVA = 'kenji_super', SUP = [2, 3, 6, 2, 3, 6];
const start = (d: number, p2: 'rex' | 'kenji' = 'rex', center = 384): Sim => { const t = new Sim('kenji', p2).gap(d, center); t.a.meter = 300; return t; };
const cast = (t: Sim): Sim => { t.seq(SUP, 'HP'); expect(t.a.move).toBe(NOVA); return t; };
const live = (t: Sim, who: 0 | 1 = 0) => shotOf(t.s, who, 'nova');
/** 推進到離手 */
const release = (t: Sim, p2 = 0): Sim => { for (let i = 0; i < 80 && !live(t); i++) t.tick(0, p2); expect(live(t)).toBeDefined(); return t; };

describe('赤雷・天轟波', () => {
  it('時序：第 11 步定格 32 步，第 16 步由雙掌發射一次；發動時扣一次氣', () => {
    const m = moveOf('kenji', NOVA); expect([m.name, m.en, m.startup, m.hits[0].damage, m.box, m.motion]).toEqual(['赤雷・天轟波', 'Crimson Thunder Overdrive', 16, 320, null, undefined]);
    const t = cast(start(300)), x = t.a.x; expect(t.a.meter).toBe(0);
    t.run(11); expect([t.a.moveT, t.s.freeze]).toEqual([12, 32]); const timer = t.s.timer, bt = t.b.t;
    t.run(32); expect([t.a.moveT, t.s.freeze, t.s.timer, t.b.t]).toEqual([12, 0, timer, bt]);
    t.run(4); expect(live(t)).toBeUndefined(); t.tick(); expect(live(t)).toMatchObject({ x: x + skill.offset + skill.speed, y: -skill.height, dir: 1 });
    t.run(200); expect(t.ev.filter((e) => e.type === 'launch')).toHaveLength(1); expect(t.a.meter).toBe(0);
  });
  it.each([28, 60, 120, 250, 390])('相距 %i：只扣一次 320，受擊並被推開', (d) => {
    const t = cast(start(d)), x = t.b.x; t.run(180); expect(t.hits().map((h) => [h.move, h.damage, h.shot])).toEqual([[NOVA, 320, { kind: 'nova', dir: 1 }]]); expect(t.b.hp).toBe(680); expect(t.s.shots).toEqual([]);
    // 390 已接近雙方最大間距，推不開
    if (d < 350) expect(t.b.x).toBeGreaterThan(x + 30);
  });
  it('橫跨整個場地，飛出邊界才消失', () => {
    const t = start(300); t.a.x = 30; t.b.x = 330; cast(t); release(t); t.b.state = 'down'; let far = 0;
    for (let i = 0; i < 120; i++) { t.b.t = 0; t.tick(); far = Math.max(far, live(t)?.x ?? 0); } expect(far).toBeGreaterThan(768); expect(live(t)).toBeUndefined(); expect(t.b.hp).toBe(1000);
  });
  it('面向左、對手在牆角：同樣只命中一次，發射者不被推回', () => {
    const t = new Sim('kenji', 'rex').swap(200); t.b.x = 22; t.a.x = 100; t.run(2); t.a.meter = 300; cast(t); const x = t.a.x; t.run(150);
    expect(t.hits().map((h) => [h.damage, h.shot?.dir])).toEqual([[320, -1]]); expect(t.a.x).toBe(x); expect(t.b.x).toBe(22);
  });
  it.each([['站防', 4], ['蹲防', 1]] as const)('%s：扣 32、向後滑動，殘血留 1', (_n, dir) => {
    const go = (hp: number): Sim => { const t = cast(start(200)); t.b.hp = hp; release(t); const x = t.b.x; for (let i = 0; i < 40; i++) t.tick(0, k(dir, t.b.facing)); expect(t.b.x).toBeGreaterThan(x); return t; };
    const t = go(1000); expect([t.b.hp, t.blocks(), t.hits().length]).toEqual([968, 1, 0]); expect(go(20).b.hp).toBe(1);
  });
  it('蹲下躲不過；看準時機跳躍可以躲過，過早或過晚會被打中', () => {
    expect(cast(start(250)).run(120, 0, Btn.D).b.hp).toBe(680);
    let safe = 0, hit = 0; for (let w = 40; w < 90; w++) { const t = cast(start(350)); t.run(w).run(3, 0, Btn.U).run(120); if (t.b.hp === 1000) safe++; else hit++; }
    expect(safe).toBeGreaterThanOrEqual(6); expect(hit).toBeGreaterThan(6);
  });
  it('出掌前被打斷：不發射、不返還能量，停頓取消', () => {
    const t = cast(start(50)); t.tick(0, Btn.LP); t.run(8); expect(t.a.hp).toBeLessThan(1000); expect(t.s.freeze).toBe(0); t.run(100); expect(t.ev.some((e) => e.type === 'launch')).toBe(false); expect(t.b.hp).toBe(1000);
  });
  it('普通波在場上時仍可接超必殺，兩顆各自命中一次', () => {
    const t = start(390); t.seq([2, 3, 6], 'LP'); t.run(29); expect(t.s.shots.map((q) => q.kind)).toEqual(['chi']); cast(t); t.run(150); expect(t.hits().map((h) => h.move).sort()).toEqual(['kenji_special1', NOVA]);
  });
  it('雙方同時發動：停頓合併，互穿並同時命中', () => {
    const t = start(300, 'kenji'); t.b.meter = 300;
    SUP.forEach((d, i) => { for (let j = 0; j < 2; j++) { const b = i === 5 && j === 1 ? 'HP' as const : undefined; t.tick(k(d, 1, b), k(d, -1, b)); } });
    t.run(11); expect(t.s.freeze).toBe(32); t.run(150); expect([t.a.hp, t.b.hp]).toEqual([680, 680]);
  });
  it('擊倒結束回合並清空；回合結束後不殘留停頓', () => {
    const t = cast(start(200)); t.b.hp = 300; t.run(90); expect([t.b.hp, t.s.phase, t.s.shots, t.s.freeze]).toEqual([0, 'roundEnd', [], 0]);
    const u = release(cast(start(390))); u.s.timer = 1; u.tick(); expect([u.s.phase, u.s.shots]).toEqual(['roundEnd', []]);
  });
  it('AI 兩種技能都會用，超必殺只在滿能量時發動，且會防禦超大氣功波', () => {
    let sup = 0, chi = 0, blocked = 0;
    for (let g = 1; g <= 10; g++) {
      const t = new Sim('kenji', 'kenji'), c = [new CpuPlayer(0, 'normal', g), new CpuPlayer(1, 'normal', g + 99)] as const; let before = [0, 0];
      for (let i = 0; i < 9000 && t.s.phase !== 'matchEnd'; i++) { before = t.s.f.map((f) => f.meter); for (const e of t.tick(c[0].next(t.s), c[1].next(t.s))) { if (e.type === 'moveStart' && e.move === NOVA) { sup++; expect(before[e.who]).toBe(300); } if (e.type === 'moveStart' && e.move === 'kenji_special1') chi++; if (e.type === 'block' && e.shot?.kind === 'nova') blocked++; } }
    }
    console.log('AI 超必殺', sup, '普通波', chi, '超必殺被防', blocked); expect(sup).toBeGreaterThan(5); expect(chi).toBeGreaterThan(20); expect(blocked).toBeGreaterThan(0);
  });
});
