import { describe, expect, it } from 'vitest';
import { advance, launch, skills, type Wave, type WaveId } from '../../src/core/waves.mjs';
import type { ShotTarget } from '../../src/core/chi.mjs';
import { canFire, shotCore, shotOf } from '../../src/core/projectiles';
import { CpuPlayer } from '../../src/ai/cpu';
import { TrainingDummy } from '../../src/ai/dummy';
import { moveOf, totalTicks } from '../../src/data/moves';
import { Btn, k, Sim } from './helpers';

const CASE = [
  { id: 'rex', kind: 'thunder', move: 'rex_special1', motion: [2, 3, 6], foe: 'kenji', ticks: [9, 5, 17], sup: ['HP', 'rex_super'], pre: [2, 3, 6] },
  { id: 'rin', kind: 'tide', move: 'rin_special2', motion: [2, 1, 4], foe: 'kenji', ticks: [3, 10, 22], sup: ['HK', 'rin_super'], pre: [2, 3, 6] },
] as const;

describe('waves.mjs（素材包 test.mjs 的檢查）', () => {
  for (const id of ['rex', 'rin'] as WaveId[]) for (const d of [1, -1] as const) for (const mode of ['close', 'hit', 'block', 'jump', 'far', 'invincible', 'owner', 'chip', 'edge']) it(`${id} ${d > 0 ? '向右' : '向左'} ${mode}`, () => {
    const m = skills[id], x = 600 + d * (mode === 'close' ? 38 : mode === 'far' ? 620 : mode === 'edge' ? m.offset + m.reach + m.r - 1 : 410), b = { x: x - (d < 0 ? 6 : 0), y: mode === 'jump' ? -50 : 90, w: 6, h: 140 };
    const foe: ShotTarget = { id: mode === 'owner' ? 1 : 0, hp: mode === 'chip' ? 1 : 1000, blocking: ['block', 'chip'].includes(mode), invulnerable: mode === 'invincible', boxes: [b, b] };
    let shot: Wave | null = launch(id, 1, 600, 230, d); const got: number[] = [];
    for (let i = 0; i < 150; i++) { const r: ReturnType<typeof advance<Wave>> = advance(shot, foe, -100, 1300); shot = r.shot; if (r.event) { got.push(r.event.damage); expect(Math.sign(r.event.push)).toBe(d); } }
    expect(shot).toBeNull(); expect(got).toEqual(['hit', 'close', 'edge'].includes(mode) ? [m.damage] : mode === 'block' ? [m.chip] : mode === 'chip' ? [0] : []);
  });
});

for (const c of CASE) describe(skills[c.id].name, () => {
  const sk = skills[c.id], shot = (t: Sim, who: 0 | 1 = 0) => shotOf(t.s, who, c.kind);
  const cast = (t: Sim): Sim => t.seq([...c.motion], 'LP');
  const start = (d: number, foe: 'kenji' | 'rex' | 'rin' = c.foe): Sim => new Sim(c.id, foe).gap(d);
  const untilShot = (t: Sim): Sim => { for (let i = 0; i < 20 && !shot(t); i++) t.tick(); expect(shot(t)).toBeDefined(); return t; };

  it('時序與數值；從手的位置發射一次，本體沒有攻擊框也不前移，不耗能量', () => {
    const m = moveOf(c.id, c.move); expect([m.name, m.command, m.kind, m.startup, m.active, m.recovery, totalTicks(m), m.box, m.motion]).toEqual([sk.name, sk.command, 'special', ...c.ticks, sk.duration, null, undefined]);
    const t = cast(start(390)); t.a.meter = 100; const x = t.a.x; expect(t.a.move).toBe(c.move);
    t.run(sk.release - 1); expect(shot(t)).toBeUndefined(); t.tick(); expect(shot(t)).toMatchObject({ x: x + sk.offset + sk.speed, dir: 1 }); expect(t.a.meter).toBe(100);
    expect(t.ev.filter((e) => e.type === 'launch')).toMatchObject([{ x: x + sk.offset, y: 228 - sk.height }]); t.run(8); expect(t.a.x).toBe(x);
  });
  it.each([28, 40, 60, 120, 240, 390])('相距 %i：左右兩側都只命中一次', (d) => {
    for (const side of [1, -1] as const) {
      const t = side === 1 ? start(d) : new Sim(c.id, c.foe).swap(d); t.run(2); expect(t.a.facing).toBe(side); const x = t.b.x; cast(t).run(130);
      expect(t.hits().map((h) => [h.move, h.damage, h.shot])).toEqual([[c.move, sk.damage, { kind: c.kind, dir: side }]]); expect(t.b.hp).toBe(1000 - sk.damage); expect(Math.sign(t.b.x - x)).toBe(side); expect(shot(t)).toBeUndefined();
    }
  });
  it.each([['站防', 4], ['蹲防', 1]] as const)('%s：只扣防禦傷害，殘血不致死', (_n, dir) => {
    const go = (hp: number): Sim => { const t = cast(start(160)); t.b.hp = hp; for (let i = 0; i < 90; i++) t.tick(0, k(dir, t.b.facing)); return t; };
    const t = go(1000); expect([t.b.hp, t.blocks(), t.hits().length]).toEqual([1000 - sk.chip, 1, 0]); expect(go(4).b.hp).toBe(1); expect(go(1).b.hp).toBe(1);
  });
  it('蹲下不防禦仍會被打中', () => { expect(cast(start(200)).run(100, 0, Btn.D).b.hp).toBe(1000 - sk.damage); });
  it.each([['原地跳', Btn.U], ['迎著波跳', Btn.U | Btn.L]] as const)('%s：時機正確可以躲過，過早或過晚會被打中', (_n, jump) => {
    let safe = 0, hit = 0;
    for (let w = 0; w < 90; w++) { const t = cast(start(340)); t.run(w).run(3, 0, jump).run(130); if (t.b.hp === 1000) safe++; else hit++; }
    console.log(`${c.id} ${_n} 可閃避的起跳時機 ${safe} 步`); expect(safe).toBeGreaterThanOrEqual(6); expect(hit).toBeGreaterThan(0);
  });
  it('從離手到消失都維持同一高度；判定範圍跟著前進', () => {
    const t = untilShot(cast(start(396))), ys = new Set<number>(); t.b.y = -400; t.b.vy = 0;
    for (let q = shot(t); q; q = shot(t)) { ys.add(q.y); expect(shotCore(q)).toEqual({ x: q.x, y: q.y + sk.drop, rx: sk.r, ry: sk.r }); t.b.y = -400; t.tick(); }
    expect([...ys]).toEqual([-sk.height]);
  });
  it('出手前被打斷則取消；離手後施放者受擊仍繼續飛', () => {
    const t = start(300); cast(t); t.a.state = 'hitstun'; t.a.move = null; t.a.stun = 12; t.run(120); expect(t.ev.some((e) => e.type === 'launch')).toBe(false); expect(t.b.hp).toBe(1000);
    const u = untilShot(cast(start(300))); u.a.state = 'hitstun'; u.a.move = null; u.a.stun = 20; u.run(100); expect(u.b.hp).toBe(1000 - sk.damage);
  });
  it('收招後波還在飛時可自由走動、跳躍與出拳', () => {
    const t = untilShot(cast(start(396))); t.run(sk.duration - sk.release); expect(t.a.state).toBe('idle'); expect(shot(t)).toBeDefined();
    const x = t.a.x; t.run(4, Btn.R); expect(t.a.x).toBeGreaterThan(x); expect(shot(t)).toBeDefined(); t.tick(Btn.LP); expect(t.a.move).toBe('5LP');
  });
  it('連按：場上只有一枚，期間改出普通拳；消失後可再發射', () => {
    const t = untilShot(cast(start(396))); t.run(sk.duration - sk.release); cast(t); expect(t.a.move).toBe('5LP'); expect(t.s.shots).toHaveLength(1); t.run(130); cast(t); expect(t.a.move).toBe(c.move);
  });
  it('鏡像對戰：各自一枚，互穿並同時命中', () => {
    const t = start(300, c.id);
    c.motion.forEach((d, i) => { for (let j = 0; j < 2; j++) { const b = i === 2 && j === 1 ? 'LP' as const : undefined; t.tick(k(d, 1, b), k(d, -1, b)); } });
    untilShot(t); expect(shot(t, 1)).toBeDefined(); t.run(110); expect([t.a.hp, t.b.hp]).toEqual([1000 - sk.damage, 1000 - sk.damage]);
  });
  it('打擊停頓與超必殺停頓時靜止；回合結束清空；致命一擊結束回合', () => {
    const t = untilShot(cast(start(390))), x = shot(t)!.x; t.s.hitstop = 5; t.run(5); t.s.freeze = 5; t.run(5); expect(shot(t)!.x).toBe(x); t.tick(); expect(shot(t)!.x).toBe(x + sk.speed);
    t.s.timer = 1; t.tick(); expect([t.s.phase, t.s.shots]).toEqual(['roundEnd', []]);
    const u = cast(start(200)); u.b.hp = 50; u.run(80); expect([u.b.hp, u.s.phase]).toEqual([0, 'roundEnd']);
  });
  it('滿能量時超必殺指令仍優先', () => { const t = start(200); t.a.meter = 300; t.seq([2, 3, 6, 2, 3, 6], c.sup[0]); expect(t.a.move).toBe(c.sup[1]); });
  it('訓練假人「跳躍閃避」能躲過', () => {
    for (const d of [200, 260, 340, 390]) { const t = new Sim(c.id, c.foe, true).gap(d), q = new TrainingDummy('jump'); c.motion.forEach((m, i) => { for (let j = 0; j < 2; j++) t.tick(k(m, 1, i === 2 && j === 1 ? 'LP' : undefined), q.next(t.s, 1)); }); for (let i = 0; i < 130; i++) t.tick(0, q.next(t.s, 1)); expect(t.hits().length, `距離 ${d}`).toBe(0); expect(t.ev.some((e) => e.type === 'jump')).toBe(true); }
  });
  it('AI 會在中遠距離使用，且從不在自己的波還在場上時重複發射', () => {
    const at: number[] = []; let games = 0;
    for (const foe of ['kenji', 'victor', 'luna'] as const) for (let g = 1; g <= 3; g++) {
      const t = new Sim(foe, c.id), p = [new CpuPlayer(0, 'normal', g), new CpuPlayer(1, 'normal', g + 99)] as const; games++;
      for (let i = 0; i < 9000 && t.s.phase !== 'matchEnd'; i++) { const ok = canFire(t.s, 1, moveOf(c.id, c.move)); for (const e of t.tick(p[0].next(t.s), p[1].next(t.s))) if (e.type === 'moveStart' && e.who === 1 && e.move === c.move) { expect(ok).toBe(true); at.push(Math.abs(t.a.x - t.b.x)); } }
    }
    console.log(`${c.id} AI ${games} 場發射距離`, at.map(Math.round).join(' ')); expect(at.filter((d) => d > 108).length).toBeGreaterThan(games);
  });
});

describe('回風架舊判定已停用', () => {
  it('起手被輕拳打斷就不會發射；其餘時機會照常受傷，不再格反', () => {
    for (let wait = 0; wait < 14; wait++) {
      const t = new Sim('rex', 'rin').gap(50); t.b.hist = [2, 2, 1, 1, 4].map((dir) => ({ dir, pressed: 0 })); t.tick(0, Btn.LP); expect(t.b.move).toBe('rin_special2');
      t.run(wait); t.tick(Btn.LP); t.run(14); expect(t.hits().filter((h) => h.attacker === 1).every((h) => !!h.shot)).toBe(true);
    }
    const t = new Sim('rex', 'rin').gap(50); t.tick(Btn.LP); t.run(2); t.b.hist = [2, 2, 1, 1, 4].map((dir) => ({ dir, pressed: 0 })); t.tick(0, Btn.LP); expect(t.b.move).toBe('rin_special2'); t.run(30); expect(t.b.hp).toBe(965); expect(t.a.hp).toBe(1000);
  });
});
