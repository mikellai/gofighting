import { describe, expect, it } from 'vitest';
import { CpuPlayer } from '../../src/ai/cpu';
import { boxes, cast as area, moves, type SuperId } from '../../src/core/supers.mjs';
import { CHARS, CHAR_IDS, moveOf, totalTicks } from '../../src/data/moves';
import { Btn, k, Sim } from './helpers';

// 五人都改為六鍵後，遊戲中已沒有範圍型超必殺；核心仍保留這套判定，這裡把 DIEGO 換成只帶舊飛膝的四鍵版本來驗證
const skill = moves.diego;
CHARS.diego = { ...CHARS.nagi, id: 'diego', name: 'DIEGO', specials: [], supers: [{ move: 'diego_super', motion: [2, 3, 6, 2, 3, 6], button: 'HK' }], moves: { ...CHARS.nagi.moves, diego_super: {
  id: 'diego_super', name: skill.name, en: '', command: '236236+HK', kind: 'super', stance: 'stand', guard: 'mid', startup: skill.start, active: 11, recovery: 46 - skill.start - 11, hitstun: 26, blockstun: 18, hitstop: 12,
  box: null, limb: [4, -100, 34, 50], lift: { from: 8, to: 33, height: 60 }, area: 'diego', freeze: { at: 0, ticks: 20 }, note: '', hits: skill.power.map((damage, i) => ({ from: skill.beats[i] + 1, to: i < skill.power.length - 1 ? skill.beats[i + 1] : 11, damage, push: i === skill.power.length - 1 ? 32 : 0, knockdown: false })),
} } };
const ALL = Object.keys(moves) as SuperId[], IDS = ALL.filter((c) => !['rin', 'rex', 'victor', 'luna'].includes(c)), SUP = [2, 3, 6, 2, 3, 6], FREEZE = 20;
const cast = (t: Sim): Sim => { const c = t.a.char, b = CHARS[c].supers[0].button; t.a.meter = 300; t.seq(SUP, b); expect(t.a.move).toBe(`${c}_super`); return t; };
const make = (c: SuperId, d: number, p2: 'kenji' | SuperId = 'kenji', center = 384): Sim => cast(new Sim(c, p2).gap(d, center));
const sum = (a: number[]): number => a.reduce((x, y) => x + y, 0);
const NEAR: Record<SuperId, number> = { rex: 394, rin: 190, diego: 180, luna: 314, victor: 394 };

describe.each(IDS)('超必殺 %s', (c) => {
  const q = moves[c], id = `${c}_super`;
  it('發動時扣一次氣並定格 20 步，計時與對手一起停住；起效步數正確', () => {
    const t = make(c, 100); expect([t.a.meter, t.s.freeze, t.a.moveT]).toEqual([0, FREEZE, 1]); const timer = t.s.timer, bt = t.b.t;
    t.run(FREEZE); expect([t.s.freeze, t.a.moveT, t.s.timer, t.b.t]).toEqual([0, 1, timer, bt]);
    t.run(q.start - 1); expect(t.hits().length).toBe(0); t.tick(); expect(t.ev.filter((e) => e.type === 'beat')).toHaveLength(1);
    t.run(140); expect(t.ev.filter((e) => e.type === 'beat')).toHaveLength(q.beats.length); expect([t.a.meter, t.s.casts, t.a.state]).toEqual([0, [], 'idle']);
  });
  it('貼身與遠端都逐段命中一次，總傷害與素材包相同', () => {
    for (const d of [28, 90, NEAR[c]]) { const t = make(c, d).run(160); expect(t.hits().map((h) => h.damage), `${d}`).toEqual(q.power); expect(t.b.hp).toBe(1000 - sum(q.power)); expect(t.hits().every((h) => h.move === id && h.area?.dir === 1)).toBe(true); expect(t.hits().at(-1)!.last).toBe(true); }
  });
  it('換邊與牆角：方向正確、施放者不被推回', () => {
    const t = new Sim(c, 'kenji').swap(100); t.b.x = 22; t.a.x = 110; t.run(2); cast(t); const x = t.a.x; t.run(160);
    expect(t.hits().map((h) => [h.damage, h.area?.dir])).toEqual(q.power.map((p) => [p, -1])); expect([t.a.x, t.b.x]).toEqual([x, 22]);
  });
  it('站防：逐段削血並向後滑動；殘血留 1', () => {
    const go = (hp: number): Sim => { const t = make(c, 90); t.b.hp = hp; for (let i = 0; i < 90; i++) t.tick(0, k(4, t.b.facing)); return t; };
    const t = go(1000), chip = q.power.map((p) => Math.round(p / 10)); expect([t.hits().length, t.ev.filter((e) => e.type === 'block').map((e) => e.type === 'block' && e.chip)]).toEqual([0, chip]);
    expect(t.b.hp).toBe(1000 - sum(chip)); const low = go(5); expect(low.b.hp).toBe(1); expect(low.hits().length).toBe(0);
  });
  it('蹲姿被打中時後續各段不落空', () => { expect(sum(make(c, 80).run(160, 0, Btn.D).hits().map((h) => h.damage))).toBeGreaterThanOrEqual(c === 'diego' ? 330 : sum(q.power)); });
  it('起效前被打斷就取消；起效後被打中仍會打完', () => {
    const t = make(c, 100); t.run(FREEZE + 3); t.a.state = 'hitstun'; t.a.stun = 20; t.a.move = null; t.run(100); expect([t.hits().length, t.s.casts]).toEqual([0, []]); expect(t.ev.some((e) => e.type === 'beat')).toBe(false);
    const u = make(c, 100); u.run(FREEZE + q.start + 1); u.a.state = 'hitstun'; u.a.stun = 30; u.a.move = null; u.run(100); expect(u.hits().map((h) => h.damage)).toEqual(q.power);
  });
  it('擊倒時結束回合並清空；時間到也不會再造成傷害', () => {
    const t = make(c, 90); t.b.hp = 30; t.run(70); expect([t.b.hp, t.s.phase, t.s.casts, t.s.freeze, t.hits().length]).toEqual([0, 'roundEnd', [], 0, 1]);
    const u = make(c, 90); u.s.timer = 3; u.run(60); expect([u.s.phase, u.b.hp, u.s.casts]).toEqual(['roundEnd', 1000, []]);
  });
  it('能量不足時改出一般招式', () => { const t = new Sim(c, 'kenji').gap(200); t.a.meter = 299; t.seq(SUP, CHARS[c].supers[0].button); expect(t.a.move).not.toBe(id); expect(t.s.casts).toEqual([]); });
});

describe('超必殺的閃避與互動', () => {
  it('DIEGO 拉開距離就打不到', () => { expect(make('diego', 240).run(160).b.hp).toBe(1000); });
  it('DIEGO 迎擊跳入', () => { const t = new Sim('diego', 'kenji').gap(170); t.run(18, 0, k(9, -1)); expect(t.b.y).toBeLessThan(-30); cast(t).run(150); expect(t.hits().length).toBeGreaterThan(0); });
  it('接在連段之後只折減一次，各段不互相折減', () => {
    const t = new Sim('diego', 'kenji').gap(110); t.a.meter = 300; t.tick(Btn.LP); t.run(12); t.b.state = 'hitstun'; t.b.stun = 60; t.b.comboHits = 2; t.a.state = 'idle'; t.a.move = null; t.ev = []; cast(t).run(120);
    expect(t.hits().map((h) => h.damage)).toEqual(moves.diego.power.map((p) => Math.floor((p * 80) / 100)));
  });
  it('倒地與起身無敵；被打飛的對手不會被追打', () => { const t = make('diego', 150); t.b.state = 'down'; for (let i = 0; i < 90; i++) { t.b.t = 0; t.tick(); } expect(t.b.hp).toBe(1000); });
  it('雙方同時發動：定格合併，各自命中', () => {
    const t = new Sim('diego', 'diego').gap(150); t.a.meter = t.b.meter = 300;
    SUP.forEach((d, i) => { for (let j = 0; j < 2; j++) { const on = i === 5 && j === 1; t.tick(k(d, 1, on ? CHARS.diego.supers[0].button : undefined), k(d, -1, on ? CHARS.diego.supers[0].button : undefined)); } });
    expect([t.s.freeze, t.s.casts.length]).toEqual([FREEZE, 2]); t.run(160); expect(t.b.hp).toBeLessThan(1000);
  });
  it('KENJI 的天轟波定格時，對手已打出的攻擊範圍一起停住', () => {
    const t = new Sim('diego', 'kenji').gap(290); cast(t); t.run(FREEZE + 12); const at = t.s.casts[0].t; t.s.freeze = 32; t.run(32); expect(t.s.casts[0].t).toBe(at); t.tick(); expect(t.s.casts[0].t).toBe(at + 1);
  });
});

it('數值與素材包一致；只有 REX、VICTOR 的判定高度降低', async () => {
  const src = '../../provide_data/Breakwater_Supers/supers.mjs', P = (await import(/* @vite-ignore */ src)) as typeof import('../../src/core/supers.mjs'); expect(moves).toEqual(P.moves);
  for (const c of ALL) for (let t = 0; t < 60; t++) { const [a, b] = [boxes(area(c, 0, 0, 0, 1), t), P.boxes(area(c, 0, 0, 0, 1), t)].map((l) => l.map((r) => (c === 'rex' || c === 'victor' ? [r.i, r.x, r.w] : [r.i, r.x, r.y, r.w, r.h]))); expect(a).toEqual(b); }
});

describe('AI 使用新超必殺', () => {
  it('十一人都會用且只在能量足夠時發動；也會防禦對手的超必殺', () => {
    const used: Record<string, number> = {}, hit: Record<string, number> = {}; let blocked = 0;
    const POOL = CHAR_IDS.filter((c) => c !== 'diego');
    for (const c of POOL) for (let g = 1; g <= 6; g++) {
      const foe = POOL[(POOL.indexOf(c) + g) % POOL.length], t = new Sim(c, foe), p = [new CpuPlayer(0, 'normal', g), new CpuPlayer(1, 'normal', g + 50)] as const;
      for (let i = 0; i < 9000 && t.s.phase !== 'matchEnd'; i++) { const m = t.s.f.map((f) => f.meter); for (const e of t.tick(p[0].next(t.s), p[1].next(t.s))) {
        if (e.type === 'moveStart' && e.kind === 'super') { expect(m[e.who]).toBeGreaterThanOrEqual(moveOf(t.s.f[e.who].char, e.move).cost ?? 300); used[e.move] = (used[e.move] ?? 0) + 1; }
        if (e.type === 'hit' && e.move in used) hit[e.move] = (hit[e.move] ?? 0) + 1; if (e.type === 'block' && e.move in used) blocked++;
      } }
    }
    console.log('AI 超必殺次數', used, '命中段數', hit, '被防段數', blocked); for (const c of POOL) { const n = CHARS[c].supers.reduce((x, q) => x + (used[q.move] ?? 0), 0); expect(n, c).toBeGreaterThan(3); } expect(blocked).toBeGreaterThan(5);
  });
  it('出招表的全長與動作一致', () => { expect(totalTicks(moveOf('diego', 'diego_super'))).toBe(46); });
});
