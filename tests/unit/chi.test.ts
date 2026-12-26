import { describe, expect, it } from 'vitest';
import { advance, launch, skill, type ShotTarget } from '../../src/core/chi.mjs';
import { moveOf, totalTicks } from '../../src/data/moves';
import { CpuPlayer } from '../../src/ai/cpu';
import { canFire, shotOf } from '../../src/core/projectiles';
import { Btn, k, Sim } from './helpers';

const CHI = 'kenji_special1';
const chi = (t: Sim, who: 0 | 1 = 0) => shotOf(t.s, who, 'chi');
const cast = (t: Sim): Sim => t.seq([2, 3, 6], 'LP');
const start = (d: number, p2: 'rex' | 'kenji' = 'rex'): Sim => new Sim('kenji', p2).gap(d);
/** 推進到氣功波離手 */
const untilShot = (t: Sim, p2 = 0): Sim => { for (let i = 0; i < 20 && !chi(t); i++) t.tick(0, p2); expect(chi(t)).toBeDefined(); return t; };

describe('chi.mjs（素材包 test.mjs 的檢查）', () => {
  const run = (x: number, dir: 1 | -1 = 1, extra: Partial<ShotTarget> = {}, y = 85): ReturnType<typeof advance>['event'] => {
    let s: ReturnType<typeof advance>['shot'] = launch(0, dir === 1 ? 92 : 388, 230, dir); const hits = [];
    for (let i = 0; i < 100; i++) { const r: ReturnType<typeof advance> = advance(s, { id: 1, hp: 1000, boxes: [{ x, y, w: 30, h: 145 }], blocking: false, invulnerable: false, ...extra }, 0, 480); s = r.shot; if (r.event) hits.push(r.event); }
    expect(s).toBeNull(); expect(hits.length).toBeLessThanOrEqual(1); return hits[0];
  };
  it('命中、格擋、殘血、跳過、無敵、不打自己、貼身、向左', () => {
    expect(run(370)?.damage).toBe(90); expect(run(370, 1, { blocking: true })?.damage).toBe(9); expect(run(370, 1, { blocking: true, hp: 4 })?.damage).toBe(3);
    expect(run(370, 1, {}, -28)).toBeUndefined(); expect(run(370, 1, { invulnerable: true })).toBeUndefined(); expect(run(370, 1, { id: 0 })).toBeUndefined();
    expect(run(120)?.type).toBe('hit'); expect(run(55, -1)?.push).toBe(-12);
  });
});

describe('赤雷氣功波', () => {
  it('時序 8/5/16，第 8 步由手部位置發射一次，本體沒有攻擊框也不前移', () => {
    const m = moveOf('kenji', CHI); expect([m.name, m.startup, m.active, m.recovery, totalTicks(m), m.box, m.motion]).toEqual(['赤雷氣功波', 8, 5, 16, skill.duration, null, undefined]);
    const t = cast(start(300)), x = t.a.x; expect(t.a.move).toBe(CHI);
    t.run(7); expect(chi(t)).toBeUndefined(); t.tick(); expect(chi(t)).toMatchObject({ x: x + skill.offset + skill.speed, y: -skill.height, dir: 1 });
    t.run(20); expect(t.a.x).toBe(x);
  });
  it.each([28, 60, 120, 240, 380])('相距 %i：只命中一次，扣 90', (d) => {
    const t = cast(start(d)).run(110); expect(t.hits().map((h) => [h.move, h.damage, h.shot?.dir])).toEqual([[CHI, 90, 1]]); expect(t.b.hp).toBe(910); expect(chi(t)).toBeUndefined();
  });
  it('面向左：反向輸入、向左飛並往左推', () => {
    const t = new Sim('kenji', 'rex').swap(240); t.run(2); expect(t.a.facing).toBe(-1); const x = t.b.x;
    cast(t).run(80); expect(t.hits().map((h) => [h.damage, h.shot?.dir])).toEqual([[90, -1]]); expect(t.b.x).toBeLessThan(x);
  });
  it.each([['站防', 4], ['蹲防', 1]] as const)('%s：扣 9 且不算命中，殘血不致死', (_n, dir) => {
    const go = (hp: number): Sim => { const t = cast(start(160)); t.b.hp = hp; for (let i = 0; i < 80; i++) t.tick(0, k(t.b.y === 0 ? dir : 5, t.b.facing)); return t; };
    const t = go(1000); expect([t.b.hp, t.blocks(), t.hits().length]).toEqual([991, 1, 0]); expect(go(4).b.hp).toBe(1); expect(go(1).b.hp).toBe(1);
  });
  it('蹲下不防禦仍會被打中', () => { const t = cast(start(200)); t.run(80, 0, Btn.D); expect(t.b.hp).toBe(910); });
  it.each([['原地跳', Btn.U], ['迎著波跳', Btn.U | Btn.L]] as const)('%s：有足夠的起跳時機可以躲過，過早或過晚會被打中', (_n, jump) => {
    let safe = 0, hit = 0;
    for (let w = 0; w < 60; w++) { const t = cast(start(340)); t.run(w).run(3, 0, jump).run(110); if (t.b.hp === 1000) safe++; else hit++; }
    expect(safe).toBeGreaterThanOrEqual(6); expect(hit).toBeGreaterThan(0);
  });
  it('出手前被打斷則取消；發出後被打斷仍繼續飛', () => {
    const t = cast(start(60)); t.tick(0, Btn.LP); t.run(10); expect(t.a.hp).toBeLessThan(1000); t.run(60); expect(chi(t)).toBeUndefined(); expect(t.b.hp).toBe(1000);
    const u = untilShot(cast(start(300))); u.a.state = 'hitstun'; u.a.move = null; u.a.stun = 20; u.run(80); expect(u.b.hp).toBe(910);
  });
  it('連按：場上只有一顆，期間改出普通拳；消失後可再發射', () => {
    const t = untilShot(cast(start(390))); t.run(21); expect(chi(t)).toBeDefined();
    cast(t); expect(t.a.move).toBe('5LP'); t.run(80); cast(t); expect(t.a.move).toBe(CHI);
  });
  it('鏡像對戰：限制互不影響、互穿並同時命中', () => {
    const t = start(300, 'kenji');
    for (const d of [2, 3, 6]) for (let j = 0; j < 2; j++) { const b = d === 6 && j === 1 ? 'LP' as const : undefined; t.tick(k(d, 1, b), k(d, -1, b)); }
    untilShot(t); expect(chi(t, 1)).toBeDefined(); t.run(90); expect([t.a.hp, t.b.hp]).toEqual([910, 910]); expect(t.hits().map((h) => h.attacker).sort()).toEqual([0, 1]);
  });
  it('打擊停頓凍結；擊倒回合與新回合清空', () => {
    const t = untilShot(cast(start(380))); const x = chi(t)!.x; t.s.hitstop = 5; t.run(5); expect(chi(t)!.x).toBe(x); t.tick(); expect(chi(t)!.x).toBe(x + skill.speed);
    t.s.timer = 1; t.tick(); expect(t.s.phase).toBe('roundEnd'); expect(t.s.shots).toEqual([]);
  });
  it('倒地無敵時穿過；致命一擊會結束回合；滿能量雙 236 仍優先超必殺', () => {
    const t = untilShot(cast(start(200))); t.b.state = 'down'; t.b.t = 0; t.run(35); expect(t.b.hp).toBe(1000);
    const u = cast(start(200)); u.b.hp = 50; u.run(60); expect(u.b.hp).toBe(0); expect(u.s.phase).toBe('roundEnd');
    const v = start(200); v.a.meter = 300; v.seq([2, 3, 6, 2, 3, 6], 'HP'); expect(v.a.move).toBe('kenji_super');
  });
  it('連段：重拳命中後接氣功波，第二擊依連段遞減', () => {
    const t = start(60); t.seq([5], 'HP'); for (let i = 0; i < 20 && !t.a.cancelTicks; i++) t.tick(); t.seq([2, 3, 6], 'LP', 1).run(60);
    expect(t.hits().map((h) => [h.move, h.damage, h.combo])).toEqual([['5HP', 80, 1], [CHI, 81, 2]]);
  });
  it('AI 會在中遠距離發射，且從不在自己的波還在場上時重複發射', () => {
    const at: number[] = [];
    for (let g = 1; g <= 40; g++) {
      const t = new Sim('rex', 'kenji'), c = [new CpuPlayer(0, 'normal', g), new CpuPlayer(1, 'normal', g + 99)] as const;
      for (let i = 0; i < 6000 && t.s.phase !== 'matchEnd'; i++) { const ok = canFire(t.s, 1, moveOf('kenji', CHI)); for (const e of t.tick(c[0].next(t.s), c[1].next(t.s))) if (e.type === 'moveStart' && e.move === CHI) { expect(ok).toBe(true); at.push(Math.abs(t.a.x - t.b.x)); } }
    }
    const far = at.filter((d) => d > 108).length / at.length;
    console.log(`AI 發射 ${at.length} 次，中遠距離 ${(far * 100).toFixed(1)}%`); expect(at.length).toBeGreaterThan(200); expect(far).toBeGreaterThan(0.13);
  });
});
