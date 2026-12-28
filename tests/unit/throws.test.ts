import { describe, expect, it } from 'vitest';
import { begin, rules, step as advance, throws } from '../../src/core/grapple.mjs';
import { TrainingDummy } from '../../src/ai/dummy';
import { CpuPlayer, toMask } from '../../src/ai/cpu';
import { MAX_HP, STAGE_MARGIN, STAGE_W, WAKE_GUARD } from '../../src/data/constants';
import { CHAR_IDS } from '../../src/data/moves';
import { Btn, k, Sim } from './helpers';

const T = Btn.LP | Btn.LK;
/** 前摔或背摔，朝目前面向；按一步後放開 */
const grab = (s: Sim, back = false, foe = 0): Sim => { s.tick(toMask({ dir: back ? 4 : 5, grab: true }, s.a.facing), foe); return s; };
/** 每步檢查位置連續、不出界，直到雙方恢復 */
function play(s: Sim, n = 90, foe: (i: number) => number = () => 0): void {
  for (let i = 0; i < n; i++) {
    const x = [s.a.x, s.b.x], y = [s.a.y, s.b.y];
    s.tick(0, foe(i));
    s.s.f.forEach((f, j) => {
      expect(Math.abs(f.x - x[j])).toBeLessThan(18); expect(Math.abs(f.y - y[j])).toBeLessThan(22);
      expect(f.x).toBeGreaterThanOrEqual(STAGE_MARGIN); expect(f.x).toBeLessThanOrEqual(STAGE_W - STAGE_MARGIN); expect(f.y).toBeLessThanOrEqual(0);
    });
  }
}
const count = (s: Sim, t: string): number => s.ev.filter((e) => e.type === t).length;
const idle = (s: Sim): void => { for (const f of s.s.f) { expect(f.state).toBe('idle'); expect(f.y).toBe(0); expect(f.throwPose).toBeNull(); } expect(s.s.grips).toEqual([null, null]); };

/** 靠牆站位：cornered 為貼牆的一方 */
const wall = (s: Sim, at: number, cornered: 'a' | 'b', gap = 50): Sim => { s[cornered].x = at; s[cornered === 'a' ? 'b' : 'a'].x = at + gap * (at < 384 ? 1 : -1); return s.run(1); };
const WALLS = [STAGE_MARGIN, STAGE_W - STAGE_MARGIN] as const;

describe('36 種角色配對', () => {
  for (const x of CHAR_IDS) for (const y of CHAR_IDS) describe(`${x} 摔 ${y}`, () => {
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
        expect([s.a.hp, s.b.hp], label).toEqual([MAX_HP, MAX_HP - 120]); expect([count(s, 'grab'), count(s, 'slam'), count(s, 'down'), s.hits().length]).toEqual([1, 1, 0, 0]);
        expect(Math.sign(s.b.x - s.a.x), label).toBe(back ? -d : d); expect([s.a.facing, s.b.facing]).toEqual(back ? [-d, d] : [d, -d]); idle(s);
      }
    });
    it('拆摔、跳躍閃避、距離外抓空：都不扣血', () => {
      for (const back of [false, true]) for (const side of [false, true]) {
        const at = (g: number): Sim => (side ? new Sim(x, y).swap(g) : new Sim(x, y).gap(g));
        const t = grab(at(60), back); play(t, 80, (i) => (i === 7 ? T : 0)); expect(count(t, 'tech')).toBe(1); expect(t.b.hp).toBe(MAX_HP); expect(Math.abs(t.a.x - t.b.x)).toBeCloseTo(134); idle(t);
        const j = grab(at(60), back); j.run(1); j.run(4, 0, Btn.U); j.run(70); expect([count(j, 'throwMiss'), count(j, 'grab'), j.b.hp]).toEqual([1, 0, MAX_HP]); idle(j);
        const m = grab(at(80), back); m.run(rules.startup); expect(m.a.throwPose).toBe('throw-0'); m.run(rules.recovery - 1); expect(m.a.state).toBe('grab'); m.run(1); expect([m.a.state, m.b.hp, count(m, 'throwMiss')]).toEqual(['idle', MAX_HP, 1]);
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
      for (let g = 0; g < 12 && !n; g++) { const s = new Sim(x, y), p = new CpuPlayer(0, 'normal', g + 1), q = new CpuPlayer(1, 'normal', g + 501); for (let i = 0; i < 3000 && s.s.phase === 'fight' && !n; i++) { s.tick(p.next(s.s), q.next(s.s)); n = s.ev.filter((e) => e.type === 'slam' && e.attacker === 0).length; } }
      expect(n).toBeGreaterThan(0);
    });
  });
});

describe('專屬摔技資料', () => {
  it.each([['rex', '雷霆過肩摔', 28], ['rin', '流水合氣摔', 30], ['diego', '炎獄鎖頸摔', 26], ['luna', '星月剪刀摔', 31], ['victor', '大地爆裂摔', 32], ['kenji', '震岳一本背負投', 26]] as const)('%s：%s，拆摔期後 %i 步落地', (c, name, land) => {
    const d = throws[c]; expect(d.name).toBe(name); expect(d.track.at(-1)![0]).toBe(land); expect(d.track.at(-1)!.slice(4)).toEqual(['end', 0]);
    expect(d.release).toBeLessThan(land); expect(d.track.map((q) => q[0])).toEqual([...d.track.map((q) => q[0])].sort((a, b) => a - b));
    const s = grab(new Sim(c, 'rex').gap(60)); let t = 0; while (count(s, 'grab') === 0) s.run(1); while (count(s, 'slam') === 0) { s.run(1); t++; } expect(t).toBe(rules.tech + land);
  });
  it('六人的軌跡互不相同', () => { expect(new Set(CHAR_IDS.map((c) => JSON.stringify(throws[c].track.map((q) => q.slice(4))))).size).toBe(6); });
});

describe('摔技：共用規則', () => {
  for (const c of CHAR_IDS) for (const back of [false, true]) for (const side of ['左', '右']) for (const gap of [28, 70]) it(`${c} ${back ? '背摔' : '前摔'}，在${side}側，距離 ${gap}`, () => {
    const s = new Sim(c, c === 'rex' ? 'rin' : 'rex'); if (side === '左') s.gap(gap); else s.swap(gap);
    const d = Math.sign(s.b.x - s.a.x); grab(s, back); play(s);
    expect(s.b.hp).toBe(MAX_HP - 120); expect(s.a.hp).toBe(MAX_HP); expect(count(s, 'slam')).toBe(1); expect(count(s, 'grab')).toBe(1); expect(s.hits()).toHaveLength(0); expect(count(s, 'down')).toBe(0);
    expect(Math.sign(s.b.x - s.a.x)).toBe(back ? -d : d); expect(s.a.meter).toBe(25); idle(s);
    expect([s.a.facing, s.b.facing]).toEqual(back ? [-d, d] : [d, -d]);
  });
  it.each([['左牆', STAGE_MARGIN], ['右牆', STAGE_W - STAGE_MARGIN]])('%s角：攻守雙方貼牆都不出界', (_, wall) => {
    const inward = wall < 384 ? 1 : -1;
    for (const cornered of ['a', 'b'] as const) for (const back of [false, true]) {
      const s = new Sim(); s[cornered].x = wall; s[cornered === 'a' ? 'b' : 'a'].x = wall + 40 * inward; s.run(1);
      const d = Math.sign(s.b.x - s.a.x); grab(s, back); play(s);
      expect(s.b.hp).toBe(880); expect(Math.sign(s.b.x - s.a.x)).toBe(back ? -d : d); idle(s);
    }
  });
});

describe('摔技：能抓與不能抓', () => {
  it.each([['站防', 4], ['蹲防', 1], ['蹲下', 2]])('%s擋不住', (_, dir) => {
    const s = new Sim().gap(50), m = k(dir, -1); s.run(5, 0, m); grab(s, false, m); s.run(60, 0, m); expect(s.b.hp).toBe(880); expect(s.blocks()).toBe(0);
  });
  it('抓取距離為 76，超過就抓空並硬直 19 步', () => {
    const near = grab(new Sim().gap(76)); near.run(10); expect(near.b.state).toBe('thrown');
    const s = grab(new Sim().gap(78)); s.run(rules.startup); expect(count(s, 'throwMiss')).toBe(1);
    s.run(rules.recovery - 1); expect(s.a.state).toBe('grab'); s.run(1); expect(s.a.state).toBe('idle'); expect(s.b.hp).toBe(MAX_HP);
  });
  it('看到伸手後垂直起跳可以閃避，並能反擊抓空', () => {
    const s = grab(new Sim().gap(60)); s.run(1); s.run(4, 0, Btn.U); s.run(3); expect(count(s, 'throwMiss')).toBe(1); expect(s.b.y).toBeLessThan(0);
    const p = grab(new Sim().gap(78)); p.run(7); p.tick(0, k(5, -1, 'HP')); p.run(12); expect(p.a.hp).toBeLessThan(MAX_HP); expect(p.a.throwPose).toBeNull(); expect(p.s.grips[0]).toBeNull();
  });
  it('防禦硬直與受擊硬直中不能抓', () => {
    for (const st of ['blockstun', 'hitstun'] as const) { const s = grab(new Sim().gap(50)); s.b.state = st; s.b.stun = 40; s.run(8); expect(count(s, 'throwMiss')).toBe(1); }
  });
  it('起手被打中會中斷，不扣摔技傷害', () => {
    const s = new Sim().gap(50); s.tick(0, k(5, -1, 'LP')); s.run(1); grab(s); s.run(40); expect(s.a.hp).toBe(MAX_HP - 35); expect(s.b.hp).toBe(MAX_HP); expect(count(s, 'grab')).toBe(0); idle(s);
  });
  it('出招無敵期間抓不到', () => {
    const s = new Sim('kenji', 'rex').gap(50); s.b.state = 'attack'; s.b.move = 'rex_special2'; s.b.moveT = 1; s.a.state = 'idle'; grab(s); s.run(5); expect(count(s, 'grab')).toBe(0);
  });
});

describe('拆摔', () => {
  // 伸手那一步記為 0，第 5 步抓住；第 3～12 步內按下有效
  it.each([[2, false], [3, true], [4, true], [5, true], [12, true], [13, false]])('第 %i 步按下 → %s', (at, ok) => {
    // 守方先進入伸手會變成互抓，因此以剛落地的硬直排除自己的出摔
    const s = new Sim().gap(60); s.b.state = 'land'; s.b.t = 0; s.b.landLag = 30; grab(s); play(s, 95, (i) => (i + 1 === at ? T : 0));
    expect(count(s, 'tech')).toBe(ok ? 1 : 0); expect(s.b.hp).toBe(ok ? MAX_HP : 880);
    if (ok) expect(Math.abs(s.a.x - s.b.x)).toBeCloseTo(134); idle(s);
  });
  it('一直按住不算拆摔，也不會連續出摔', () => {
    const s = new Sim().gap(60); s.tick(0, T); s.run(200, 0, T); expect(count(s, 'throwStart')).toBe(1);
    const h = new Sim().gap(60); h.b.state = 'land'; h.b.t = 0; h.b.landLag = 30; h.run(1, 0, T); h.run(4, 0, T); grab(h, false, T); h.run(60, 0, T); expect(h.b.hp).toBe(880);
  });
  it('同一步互抓只算一次拆摔，左右對稱', () => {
    for (const sw of [false, true]) { const s = new Sim(); if (sw) s.swap(60); else s.gap(60); s.tick(T, T); play(s); expect(count(s, 'tech')).toBe(1); expect(count(s, 'slam')).toBe(0); expect([s.a.hp, s.b.hp]).toEqual([MAX_HP, MAX_HP]); idle(s); }
    const far = new Sim().gap(120); far.tick(T, T); far.run(10); expect(count(far, 'throwMiss')).toBe(2); expect(count(far, 'tech')).toBe(0);
  });
});

describe('輸入：同按容許 2 步，單鍵與必殺不受影響', () => {
  const B = { LP: Btn.LP, LK: Btn.LK } as const;
  for (const [x, y] of [['LP', 'LK'], ['LK', 'LP']] as const) it.each([[1, true], [2, true], [3, false]])(`${x} 之後 %i 步按 ${y} → %s`, (n, ok) => {
    const s = new Sim().gap(60); s.tick(B[x]); s.run(n - 1); s.tick(B[y]); expect(s.a.state).toBe(ok ? 'grab' : 'attack');
  });
  it('單按輕拳、輕腳當步就出招', () => { for (const b of ['LP', 'LK'] as const) { const s = new Sim(); s.tick(B[b]); expect(s.a.move).toBe(`5${b}`); } });
  it('指令完成時必殺優先', () => {
    for (const late of [false, true]) { const s = new Sim('rex'); s.run(2, k(2)); s.run(2, k(3)); s.tick(k(6) | Btn.LP | (late ? 0 : Btn.LK)); if (late) s.tick(k(6) | T); expect(s.a.move).toBe('rex_special1'); expect(count(s, 'throwStart')).toBe(0); }
    const r = new Sim('rin'); r.run(2, k(2)); r.run(2, k(3)); r.tick(k(6) | T); expect(r.a.move).toBe('rin_special1');
  });
  it('空中同按仍是空中輕攻擊；連段 LP → HP → 必殺不變', () => {
    const j = new Sim(); j.run(10, Btn.U); j.tick(T); expect(j.a.move).toBe('jLP');
    const s = new Sim('kenji').gap(45); s.tick(Btn.LP); s.run(6); s.tick(Btn.HP); s.run(12); s.seq([6, 2, 3], 'HP', 1); s.run(20); expect(s.ev.filter((e) => e.type === 'moveStart').map((e) => (e as { move: string }).move).slice(0, 2)).toEqual(['5LP', '5HP']); expect(s.b.hp).toBeLessThan(MAX_HP - 100);
  });
});

describe('倒地、起身與防止連摔', () => {
  it('倒地 27 步、起身 12 步，其間打不到也抓不到', () => {
    const s = grab(new Sim().gap(60)); while (s.b.state !== 'down') s.run(1); s.run(6);
    let down = 1, wake = 0; while (s.b.state === 'down') { s.run(1); down++; } while (s.b.state === 'wakeup') { s.run(1); wake++; }
    expect([down - 1, wake]).toEqual([rules.down, rules.wake]);
  });
  it('起身後 6 步內抓不到；一直重複出摔，對手只要跳就能脫身', () => {
    const s = grab(new Sim().gap(60)); s.b.throwGuard = 0; while (s.b.state !== 'wakeup') s.run(1); while (s.b.state === 'wakeup') s.run(1);
    expect(s.b.throwGuard).toBe(rules.protection);
    for (let lead = 0; lead < 30; lead++) {
      const q = grab(new Sim().gap(60)); while (q.b.state !== 'wakeup') q.run(1); q.a.x = q.b.x - 50 * q.a.facing;
      for (let i = 0; i < 60; i++) { q.tick(i === lead ? T : 0, Btn.U); } expect(count(q, 'slam')).toBe(1);
    }
  });
  it('一般擊倒起身後同樣有 6 步防抓', () => { const s = new Sim(); s.b.state = 'wakeup'; while (s.b.state === 'wakeup') s.run(1); expect(s.b.throwGuard).toBe(WAKE_GUARD - 1); });
  it('摔落後攻方先恢復行動，不能追打倒地者', () => {
    const s = grab(new Sim().gap(60)); while (s.b.state !== 'down') s.run(1); s.run(18); expect(s.a.state).toBe('idle'); expect(s.b.state).toBe('down'); s.a.x = s.b.x - 40; s.tick(k(2, 1, 'HK')); s.run(18); expect(s.b.hp).toBe(880);
  });
});

describe('清理與其他系統', () => {
  it('摔技 KO：只扣一次、只結束一回合、維持倒地，下一回合乾淨開始', () => {
    const s = new Sim().gap(60); s.b.hp = 100; grab(s, true); s.run(120); expect(s.b.hp).toBe(0); expect(s.b.state).toBe('ko'); expect(count(s, 'roundEnd')).toBe(1); expect(count(s, 'slam')).toBe(1); expect(count(s, 'down')).toBe(0); expect(s.b.y).toBe(0); expect(s.s.wins).toEqual([1, 0]);
    s.run(200); expect(s.s.round).toBe(2); expect(s.s.grips).toEqual([null, null]); expect(s.b.hp).toBe(MAX_HP);
  });
  it.each([2, 8, 18, 30, 40, 60])('第 %i 步時間到：解除鎖定，不會懸空', (n) => { const s = grab(new Sim().gap(60)); s.run(n); s.s.timer = 1; s.run(110); expect(s.s.phase).toBe('roundEnd'); expect(s.b.y).toBe(0); expect(s.s.f.every((f) => !f.throwPose && !['grab', 'throw', 'thrown', 'airhit'].includes(f.state))).toBe(true); });
  it('訓練中血量歸零：倒地後起身補滿', () => { const s = new Sim('rex', 'rin', true).gap(60); s.b.hp = 50; grab(s); s.run(150); expect(s.b.hp).toBe(MAX_HP); idle(s); });
  it('抓住後飛行物打不到雙方；抓到起手中的超必殺會取消', () => {
    const s = new Sim('kenji', 'rex').gap(60); grab(s); s.run(8);
    s.s.shots.push({ id: 'rex', kind: 'thunder', move: 'rex_special1', owner: 1, x: s.a.x + 30, y: -73, dir: -1, age: 3, travel: 20, origin: s.a.x + 40 } as never); s.run(20); expect(s.a.hp).toBe(MAX_HP);
    const c = new Sim('kenji', 'rex').gap(60); c.b.meter = 300; grab(c); c.run(2); c.b.state = 'attack'; c.b.move = 'rex_super'; c.b.moveT = 1; c.b.attackId = 99; c.s.casts.push({ id: 'rex', owner: 1, x: c.b.x, y: 0, dir: -1, move: 'rex_super', t: 0, attackId: 99, base: -1, hits: 0 } as never); c.run(50); expect(count(c, 'slam')).toBe(1); expect(c.s.casts).toHaveLength(0); expect(c.a.hp).toBe(MAX_HP);
  });
  it('貼身抓取時間距漸進拉開', () => { const s = grab(new Sim().gap(28)); s.run(5); const seen = [s.b.x - s.a.x]; for (let i = 0; i < 6; i++) { s.run(1); seen.push(s.b.x - s.a.x); } expect(seen[0]).toBeLessThan(36); expect(seen.at(-1)).toBeCloseTo(throws.rex.grip); });
  it('begin 拒絕離地、KO 或忙碌的攻方', () => { const a = { id: 0 as const, x: 300, hp: 1, facing: 1 as const, grounded: true }, b = { ...a, id: 1 as const, x: 350 }; expect(begin({ ...a, grounded: false }, b)).toBeNull(); expect(begin({ ...a, busy: true }, b)).toBeNull(); expect(begin(a, { ...b, hp: 0 })).toBeNull(); expect(advance(null, a, b).done).toBe(true); });
});

describe('假人與 CPU', () => {
  const dummy = (mode: 'crouchGuard' | 'tech' | 'throw' | 'jump' | 'guard'): Sim => { const s = new Sim('rex', 'rin', true).gap(60), d = new TrainingDummy(mode); s.tick(T, d.next(s.s, 1)); for (let i = 0; i < 60; i++) s.tick(0, d.next(s.s, 1)); return s; };
  it('蹲防與全防會被摔，自動拆摔與跳躍閃避不會', () => { for (const m of ['crouchGuard', 'guard'] as const) expect(count(dummy(m), 'slam')).toBe(1); expect(count(dummy('tech'), 'tech')).toBe(1); expect(count(dummy('jump'), 'throwMiss')).toBe(1); });
  it('假人會走近使用摔技', () => { const s = new Sim('rex', 'rin', true).gap(120), d = new TrainingDummy('throw'); for (let i = 0; i < 260; i++) s.tick(0, d.next(s.s, 1)); expect(count(s, 'slam')).toBeGreaterThan(0); expect(s.a.hp).toBeLessThan(MAX_HP); });
  it('CPU 會摔一直防禦的對手', () => {
    for (const c of CHAR_IDS) { let n = 0; for (let g = 0; g < 4; g++) { const s = new Sim(c, 'rex').gap(80), p = new CpuPlayer(0, 'normal', g + 1); for (let i = 0; i < 1800 && s.s.phase === 'fight'; i++) { s.b.hp = MAX_HP; s.tick(p.next(s.s), k(1, s.b.facing)); } n += count(s, 'slam'); } expect(n).toBeGreaterThan(3); }
  });
  it('CPU 拆摔率隨難度上升，而且有反應時間', () => {
    const rate = (['easy', 'normal', 'hard'] as const).map((d) => { let n = 0; for (let g = 0; g < 300; g++) { const s = new Sim().gap(60), p = new CpuPlayer(1, d, g + 1); s.b.state = 'land'; s.b.t = 0; s.b.landLag = 30; s.tick(T, 0); for (let i = 0; i < 20; i++) { s.tick(0, p.next(s.s)); if (count(s, 'tech')) { n++; expect(i).toBeGreaterThan(6); break; } } } return n / 300; });
    console.log('拆摔率', rate); expect(rate[0]).toBeGreaterThan(0.05); expect(rate[1]).toBeGreaterThan(rate[0]); expect(rate[2]).toBeGreaterThan(rate[1]); expect(rate[2]).toBeLessThan(0.7);
  });
});
