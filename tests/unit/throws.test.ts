import { describe, expect, it } from 'vitest';
import { begin, rules, step as advance, throws } from '../../src/core/grapple.mjs';
import { TrainingDummy } from '../../src/ai/dummy';
import { CpuPlayer } from '../../src/ai/cpu';
import { MAX_HP, STAGE_MARGIN, STAGE_W, WAKE_GUARD } from '../../src/data/constants';
import { CHAR_IDS, maxHp, moveOf } from '../../src/data/moves';
import { Btn, k, Sim } from './helpers';
import { count, grab, idle, play, T } from './throwkit';

describe('專屬摔技資料', () => {
  it.each([['rex', '雷霆過肩摔', 28], ['rin', '流水合氣摔', 30], ['diego', '炎獄鎖頸摔', 26], ['luna', '星月剪刀摔', 31], ['victor', '大地爆裂摔', 32], ['kenji', '震岳一本背負投', 26], ['nagi', '引舟返', 26], ['akane', '翻帆投', 28], ['ganzo', '起錨摔', 32], ['sumire', '舞袖返', 27], ['hayate', '絞盤翻', 29], ['nera', '轉舵摔', 25]] as const)('%s：%s，拆摔期後 %i 步落地', (c, name, land) => {
    const d = throws[c]; expect(d.name).toBe(name); expect(d.track.at(-1)![0]).toBe(land); expect(d.track.at(-1)!.slice(4)).toEqual(['end', 0]);
    expect(d.release).toBeLessThan(land); expect(d.track.map((q) => q[0])).toEqual([...d.track.map((q) => q[0])].sort((a, b) => a - b));
    const s = grab(new Sim(c, 'rex').gap(60)); let t = 0; while (count(s, 'grab') === 0) s.run(1); while (count(s, 'slam') === 0) { s.run(1); t++; } expect(t).toBe(rules.tech + land);
  });
  it('十二人的軌跡互不相同', () => { expect(new Set(CHAR_IDS.map((c) => JSON.stringify(throws[c].track.map((q) => q.slice(4))))).size).toBe(12); });
});

describe('摔技：共用規則', () => {
  for (const c of CHAR_IDS) for (const back of [false, true]) for (const side of ['左', '右']) for (const gap of [28, 70]) it(`${c} ${back ? '背摔' : '前摔'}，在${side}側，距離 ${gap}`, () => {
    const s = new Sim(c, c === 'rex' ? 'rin' : 'rex'); if (side === '左') s.gap(gap); else s.swap(gap);
    const d = Math.sign(s.b.x - s.a.x); grab(s, back); play(s);
    expect(s.b.hp).toBe(MAX_HP - 120); expect(s.a.hp).toBe(maxHp(c)); expect(count(s, 'slam')).toBe(1); expect(count(s, 'grab')).toBe(1); expect(s.hits()).toHaveLength(0); expect(count(s, 'down')).toBe(0);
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
    const s = new Sim().gap(50); s.tick(0, k(5, -1, 'LP')); s.run(1); grab(s); s.run(40); expect(s.a.hp).toBe(MAX_HP - moveOf('rin', '5LP').hits[0].damage); expect(s.b.hp).toBe(MAX_HP); expect(count(s, 'grab')).toBe(0); idle(s);
  });
  it('出招無敵期間抓不到', () => {
    const s = new Sim('kenji', 'rex').gap(50); s.b.state = 'attack'; s.b.move = 'rex_s2_ex'; s.b.moveT = 1; s.a.state = 'idle'; grab(s); s.run(5); expect(count(s, 'grab')).toBe(0);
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
    for (const late of [false, true]) { const s = new Sim('sumire'); s.run(2, k(2)); s.run(2, k(3)); s.tick(k(6) | Btn.LP | (late ? 0 : Btn.LK)); if (late) s.tick(k(6) | T); expect(s.a.move).toBe('sumire_special1'); expect(count(s, 'throwStart')).toBe(0); }
    const r = new Sim('rin'); r.run(2, k(2)); r.run(2, k(3)); r.tick(k(6) | T); r.run(3); expect(r.a.move).toMatch(/^rin_s[12]_l$/); expect(count(r, 'throwStart')).toBe(0);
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
    s.s.shots.push({ id: 'rex', kind: 'thunder', move: 'rex_s1_m', owner: 1, x: s.a.x + 30, y: -73, dir: -1, age: 3, travel: 20, origin: s.a.x + 40 } as never); s.run(20); expect(s.a.hp).toBe(MAX_HP);
    const c = new Sim('kenji', 'diego').gap(60); c.b.meter = 300; grab(c); c.run(2); c.b.state = 'attack'; c.b.move = 'diego_super'; c.b.moveT = 1; c.b.attackId = 99; c.s.casts.push({ id: 'diego', owner: 1, x: c.b.x, y: 0, dir: -1, move: 'diego_super', t: 0, attackId: 99, base: -1, hits: 0 } as never); c.run(50); expect(count(c, 'slam')).toBe(1); expect(c.s.casts).toHaveLength(0); expect(c.a.hp).toBe(MAX_HP);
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
