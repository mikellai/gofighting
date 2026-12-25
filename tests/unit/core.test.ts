import { describe, expect, it } from 'vitest';
import { createMatch, step } from '../../src/core/sim';
import { NORMAL_TABLE, CHARS, moveOf, totalTicks, CHAR_IDS } from '../../src/data/moves';
import { CpuPlayer } from '../../src/ai/cpu';
import { TrainingDummy } from '../../src/ai/dummy';
import { FixedStepper } from '../../src/core/stepper';
import { Btn, Sim, k } from './helpers';

describe('招式資料', () => {
  it('普通技攻擊框前端等於規格距離', () => {
    for (const c of Object.values(CHARS)) for (const pre of ['5', '2', 'j']) for (const b of ['LP', 'HP', 'LK', 'HK'] as const) {
      const m = moveOf(c.id, pre + b);
      expect(m.box![0] + m.box![2]).toBe(NORMAL_TABLE[b][4]);
      expect([m.startup, m.active, m.recovery, m.hits[0].damage]).toEqual(NORMAL_TABLE[b].slice(0, 4));
    }
  });
});

describe('出招判定', () => {
  it.each(['LP', 'HP', 'LK', 'HK'] as const)('%s 只在有效步首次造成傷害，持續交疊只命中一次', (b) => {
    const t = new Sim().gap(40);
    const m = moveOf('rex', '5' + b);
    t.tick(Btn[b]);
    expect(t.a.moveT).toBe(1);
    t.run(m.startup - 1);
    expect(t.hits()).toHaveLength(0);
    t.run(1);
    expect(t.a.moveT).toBe(m.startup + 1);
    expect(t.hits()).toHaveLength(1);
    t.run(80);
    expect(t.hits()).toHaveLength(1);
    expect(t.b.hp).toBe(1000 - m.hits[0].damage);
  });
  it('收招期間貼近不造成傷害', () => {
    const t = new Sim().gap(140);
    t.tick(Btn.HP); t.run(12);
    expect(t.a.moveT).toBe(13);
    t.gap(40); t.run(30);
    expect(t.hits()).toHaveLength(0);
  });
  it('按住拳鍵不連續出招', () => {
    const t = new Sim().gap(140); t.run(120, Btn.LP);
    expect(t.ev.filter((e) => e.type === 'moveStart')).toHaveLength(1);
  });
  it('受擊中不能出招，恢復前 5 步可預輸入', () => {
    const t = new Sim().gap(40); t.tick(Btn.HP); t.run(8);
    expect(t.b.state).toBe('hitstun');
    t.run(7); // 打擊停頓
    t.run(16); expect(t.b.stun).toBe(4);
    t.tick(0, Btn.LK); expect(t.b.state).toBe('hitstun');
    t.run(5); expect(t.b.state).toBe('attack');
  });
});

describe('指令', () => {
  const cases = CHAR_IDS.flatMap((c) => CHARS[c].specials.map((x) => [x.move, c, [...x.motion], x.button] as const));
  for (const side of ['左', '右']) for (const [id, c, seq, b] of cases) {
    it(`${side}側 ${id}`, () => {
      const t = new Sim(c, 'rex'); if (side === '右') { t.swap(140); expect(t.a.facing).toBe(-1); }
      t.seq([...seq], b); t.run(2);
      expect(t.a.move).toBe(id);
    });
  }
  for (const side of ['左', '右']) for (const [c, id, b] of CHAR_IDS.map((x) => [x, CHARS[x].supers[0].move, CHARS[x].supers[0].button] as const)) {
    it(`${side}側 雙 236 ${id}`, () => {
      const t = new Sim(c, 'rex'); if (side === '右') t.swap(140);
      t.a.meter = 300; t.seq([2, 3, 6, 2, 3, 6], b); t.run(1);
      expect(t.a.move).toBe(id); expect(t.a.meter).toBe(0);
    });
    it(`${side}側 能量不足不放 ${id}`, () => {
      const t = new Sim(c, 'rex'); if (side === '右') t.swap(140);
      t.a.meter = 299; t.seq([2, 3, 6, 2, 3, 6], b); t.run(1);
      expect(t.a.move).not.toBe(id); expect(t.a.meter).toBe(299);
    });
  }
  it('缺方向不成立', () => { const t = new Sim(); t.seq([2, 6], 'LP'); expect(t.a.move).toBe('5LP'); });
  it('單組 236 不會觸發超必殺', () => { const t = new Sim(); t.a.meter = 300; t.seq([2, 3, 6], 'HP'); expect(t.a.move).toBe('5HP'); });
  it('超過 15 步不成立', () => { const t = new Sim(); t.seq([2, 3, 6], 'LP', 9); expect(t.a.move).toBe('5LP'); });
  it('最後方向 4 步內有效，超過則失效', () => {
    const t = new Sim(); t.run(2, k(2)).run(2, k(3)).run(2, k(6)).run(3).tick(Btn.LP); expect(t.a.move).toBe('rex_special1');
    const u = new Sim(); u.run(2, k(2)).run(2, k(3)).run(2, k(6)).run(5).tick(Btn.LP); expect(u.a.move).toBe('5LP');
  });
  it('成功後消耗指令', () => {
    const t = new Sim(); t.seq([2, 3, 6], 'LP', 1); expect(t.a.move).toBe('rex_special1');
    t.run(1); t.tick(Btn.LP); expect(t.a.buffer?.special).toBeUndefined();
  });
  it('互斥方向視為中立', () => { const t = new Sim(); t.run(3, Btn.L | Btn.R); expect(t.a.state).toBe('idle'); });
  it('雙擊前衝移動 44、後撤 34', () => {
    const t = new Sim(); const x = t.a.x;
    t.tick(Btn.R).length; t.tick(0); const x1 = t.a.x; t.tick(Btn.R); expect(t.a.state).toBe('dash');
    t.run(11); expect(t.a.x - x1).toBeCloseTo(44); expect(x1 - x).toBeCloseTo(1.55);
    const u = new Sim(); u.tick(Btn.L); u.tick(0); const y1 = u.a.x; u.tick(Btn.L); u.run(11); expect(y1 - u.a.x).toBeCloseTo(34);
  });
});

describe('專屬必殺的判定', () => {
  const all = CHAR_IDS.flatMap((c) => [...CHARS[c].specials, ...CHARS[c].supers].filter((x) => moveOf(c, x.move).box).map((x) => [x.move, c, x] as const));
  const shoot = (c: (typeof all)[number][1], x: (typeof all)[number][2], gap: number, foe = 0, side = 1): Sim => {
    const t = new Sim(c, 'rex'); t.a.meter = 300; if (side < 0) t.swap(gap); else t.gap(gap); t.run(2, 0, foe);
    t.a.hist = x.motion.map((dir) => ({ dir, pressed: 0 })); t.tick(Btn[x.button], foe); expect(t.a.move).toBe(x.move); return t;
  };
  it.each(all)('%s 每一段只在自己的有效步命中一次，接觸點落在攻擊框與對手之間', (id, c, x) => {
    const m = moveOf(c, id);
    for (const side of [1, -1]) {
      const t = shoot(c, x, 56, 0, side), at: number[] = [];
      for (let i = 0; i < 160; i++) {
        const n = t.hits().length; t.tick();
        if (t.hits().length > n) {
          at.push(t.a.moveT - m.startup); const h = t.hits().at(-1)!, dx = (h.x - t.a.x) * t.a.facing;
          expect(dx).toBeGreaterThan(0); expect(dx).toBeLessThanOrEqual(Math.max(...m.hits.map((q) => (q.box ?? m.box)![0] + (q.box ?? m.box)![2])));
          expect(Math.abs(h.x - t.b.x)).toBeLessThanOrEqual(32); expect(h.y).toBeLessThan(229); expect(h.last).toBe(at.length === m.hits.length);
        }
      }
      expect(at.length, `${id} ${side}`).toBe(m.hits.length); at.forEach((k, i) => { expect(k).toBeGreaterThanOrEqual(m.hits[i].from); expect(k).toBeLessThanOrEqual(m.hits[i].to); });
    }
  });
  it.each(all)('%s 能打到蹲下的對手，高中低段可正確防禦', (id, c, x) => {
    const m = moveOf(c, id);
    if (id !== 'rex_special2') expect(shoot(c, x, 50, Btn.D).run(60, 0, Btn.D).hits().length, '蹲姿').toBe(m.hits.length);
    for (const low of [false, true]) {
      const g = Btn.R | (low ? Btn.D : 0), t = shoot(c, x, 50, g); t.run(70, 0, g);
      const ok = m.guard === 'low' ? low : m.guard === 'overhead' ? !low : true;
      expect(t.hits().length === 0, `${low ? '蹲' : '站'}防`).toBe(ok);
    }
  });
});

describe('防禦與反擊', () => {
  it('低段：站防失敗、蹲防成功', () => {
    const t = new Sim().gap(50); t.tick(k(2) | Btn.LK, Btn.R); t.run(12, 0, Btn.R); expect(t.hits()).toHaveLength(1);
    const u = new Sim().gap(50); u.tick(k(2) | Btn.LK, Btn.R | Btn.D); u.run(12, 0, Btn.R | Btn.D); expect(u.hits()).toHaveLength(0); expect(u.blocks()).toBe(1);
  });
  it('跳攻須站防', () => {
    for (const low of [false, true]) {
      const t = new Sim().gap(60); const g = Btn.R | (low ? Btn.D : 0);
      t.tick(Btn.U); t.run(4);
      while (!(t.a.vy > 0 && t.a.y > -52)) t.tick();
      t.gap(60); t.tick(Btn.HP, g); t.run(20, 0, g);
      expect([t.hits().length, t.blocks()]).toEqual(low ? [1, 0] : [0, 1]);
    }
  });
  it('必殺削血 10% 且不致死，普通技無削血', () => {
    const t = new Sim().gap(60); t.b.hp = 5;
    for (const d of [2, 3, 6]) t.tick(k(d, 1, d === 6 ? 'LP' : undefined), Btn.R);
    t.run(40, 0, Btn.R); expect(t.blocks()).toBe(1); expect(t.b.hp).toBe(1);
    const u = new Sim().gap(50); u.tick(Btn.HP, Btn.R); u.run(20, 0, Btn.R); expect(u.blocks()).toBe(1); expect(u.b.hp).toBe(1000);
  });
  const parry = (atk: (t: Sim) => void, delay: number): Sim => {
    const t = new Sim('rex', 'rin').gap(50);
    t.b.hist = [2, 2, 1, 1, 4].map((dir) => ({ dir, pressed: 0 }));
    t.tick(0, Btn.LP); expect(t.b.move).toBe('rin_special2'); t.run(delay); atk(t); t.run(16); return t;
  };
  it('回風架格反站姿拳腳且僅反擊一次', () => {
    const t = parry((x) => x.tick(Btn.LP), 1);
    expect(t.ev.filter((e) => e.type === 'parry')).toHaveLength(1);
    expect(t.b.hp).toBe(1000); expect(t.a.hp).toBe(890); expect(t.hits()).toHaveLength(1);
    t.run(80); expect(t.a.hp).toBe(890);
  });
  it('回風架擋不住低段', () => { const t = parry((x) => x.tick(k(2) | Btn.LK), 1); expect(t.b.hp).toBe(960); expect(t.a.hp).toBe(1000); });
  it('回風架擋不住超必殺', () => {
    const t = parry((x) => { x.a.meter = 300; x.a.hist = [2, 3, 6, 2, 3, 6].map((dir) => ({ dir, pressed: 0 })); x.tick(Btn.HP); }, 0);
    t.run(40); expect(t.b.hp).toBe(660);
  });
  it('回風架收招會被打', () => { const t = parry((x) => x.tick(Btn.LP), 14); expect(t.b.hp).toBe(965); });
});

describe('連段', () => {
  it('REX 40px LP→HP→破浪拳：3 連擊 187', () => {
    const t = new Sim().gap(40); t.tick(Btn.LP); t.run(5); t.tick(Btn.HP);
    while (t.hits().length < 2) t.tick();
    t.seq([2, 3, 6], 'LP'); t.run(14);
    expect(t.hits().map((h) => h.damage)).toEqual([35, 72, 80]);
    expect(t.b.comboHits).toBe(3); expect(1000 - t.b.hp).toBe(187); expect(t.a.maxCombo).toBe(3);
    t.run(40); expect(t.b.comboHits).toBe(0);
    expect(t.ev.find((e) => e.type === 'comboEnd')).toMatchObject({ hits: 3, damage: 187 });
  });
  it('揮空與被擋不能取消', () => {
    const t = new Sim().gap(140); t.tick(Btn.LP); t.run(4); t.tick(Btn.HP); t.run(3); expect(t.a.move).toBe('5LP');
    const u = new Sim().gap(40); u.tick(Btn.LP, Btn.R); u.run(5, 0, Btn.R); expect(u.blocks()).toBe(1);
    u.tick(Btn.HP, Btn.R); u.run(6, 0, Btn.R); expect(u.a.move).toBe('5LP');
  });
  it('滄龍・迴天舞近距離四段全中', () => {
    const t = new Sim('rin', 'rex').gap(60); t.a.meter = 300; t.seq([2, 3, 6, 2, 3, 6], 'HK', 1); t.run(70);
    expect(t.hits().map((h) => h.damage)).toEqual([45, 50, 65, 150]);
    expect(t.a.meter).toBe(0);
  });
  it('倒地與起身期間不受擊', () => {
    const t = new Sim().gap(45); t.tick(k(2) | Btn.HK); while (t.b.state !== 'down') t.tick();
    let down = 0; while (t.b.state === 'down') { t.a.x = t.b.x - 40; t.tick(t.s.tick % 2 ? Btn.LP : 0); down++; }
    let wake = 0; while (t.b.state === 'wakeup') { t.tick(); wake++; }
    expect(down).toBe(37); expect(wake).toBe(18 + 1 - 0); expect(t.hits()).toHaveLength(1);
  });
});

describe('移動', () => {
  it('地面不可互穿、最大距離與邊界', () => {
    const t = new Sim(); t.run(300, Btn.R, Btn.L); expect(t.b.x - t.a.x).toBeGreaterThanOrEqual(27.99);
    t.run(400, Btn.L, Btn.R); expect(t.b.x - t.a.x).toBeLessThanOrEqual(396.01);
  });
  it('可跳過頭頂換邊並轉身', () => {
    const t = new Sim().gap(50); t.run(2, Btn.U | Btn.R); t.run(60);
    expect(t.a.x).toBeGreaterThan(t.b.x); expect(t.a.facing).toBe(-1); expect(t.b.facing).toBe(1); expect(t.a.y).toBe(0);
  });
  it('按住上不會無限空跳', () => { const t = new Sim(); let hi = 0; for (let i = 0; i < 200; i++) { t.tick(Btn.U); hi = Math.min(hi, t.a.y); } expect(hi).toBeGreaterThan(-70); });
});

describe('回合', () => {
  const finish = (t: Sim): void => { while (t.s.phase === 'roundEnd') t.tick(); while (t.s.phase === 'intro') t.tick(); };
  it('相打同時受傷；雙 KO 重打不加勝局', () => {
    const t = new Sim('rex', 'rex').gap(40); t.tick(Btn.LP, Btn.LP); t.run(4); expect([t.a.hp, t.b.hp]).toEqual([965, 965]);
    const u = new Sim('rex', 'rex').gap(40); u.a.hp = u.b.hp = 10; u.tick(Btn.LP, Btn.LP); u.run(4);
    expect(u.s.result).toBe('draw'); finish(u); expect(u.s.wins).toEqual([0, 0]); expect(u.s.round).toBe(1); expect(u.a.hp).toBe(1000);
  });
  it('99 秒等於 5940 步，打擊停頓不扣秒', () => {
    const t = new Sim(); expect(t.s.timer).toBe(5940); t.b.hp = 900; t.run(5939); expect(t.s.phase).toBe('fight'); t.run(1);
    expect(t.s.resultBy).toBe('time'); expect(t.s.wins).toEqual([1, 0]);
    const u = new Sim().gap(40); u.tick(Btn.LP); u.run(4); const v = u.s.timer; u.run(4); expect(u.s.timer).toBe(v); u.run(1); expect(u.s.timer).toBe(v - 1);
  });
  it('時間到血量相等重打', () => { const t = new Sim(); t.s.timer = 1; t.tick(); expect(t.s.result).toBe('draw'); finish(t); expect(t.s.wins).toEqual([0, 0]); });
  it('最後一步先結算傷害再判時間', () => {
    const t = new Sim('rex', 'rex').gap(40); t.b.hp = 10; t.tick(Btn.LP); t.run(3); t.s.timer = 1; t.tick(); expect(t.s.resultBy).toBe('ko');
  });
  it('先贏兩局結束比賽', () => {
    const t = new Sim();
    for (let i = 0; i < 2; i++) { t.gap(40); t.b.hp = 10; t.tick(Btn.LP); while (t.s.phase === 'fight') t.tick(); finish(t); }
    expect(t.s.phase).toBe('matchEnd'); expect(t.s.winner).toBe(0); expect(t.ev.filter((e) => e.type === 'matchEnd')).toHaveLength(1);
  });
  it('開場 90 步不可動也不扣秒', () => {
    const s = createMatch({ p1: 'rex', p2: 'rin', training: false, infiniteMeter: false }); const x = s.f[0].x;
    for (let i = 0; i < 89; i++) step(s, Btn.R, Btn.L); expect(s.phase).toBe('intro'); expect(s.f[0].x).toBe(x); expect(s.timer).toBe(5940);
    step(s, 0, 0); expect(s.phase).toBe('fight');
  });
  it('訓練不倒數、不結算，假人歸零後恢復', () => {
    const t = new Sim('rex', 'rin', true).gap(40); t.b.hp = 10; t.tick(Btn.LP); t.run(7000);
    expect(t.s.phase).toBe('fight'); expect(t.s.timer).toBe(5940); expect(t.b.hp).toBe(1000);
  });
  it('假人全防擋下高中低段', () => {
    for (const inp of [Btn.LP, Btn.D | Btn.LK, Btn.HK]) {
      const t = new Sim('rex', 'rin', true).gap(45); const d = new TrainingDummy('guard');
      for (let i = 0; i < 40; i++) t.tick(i === 0 ? inp : 0, d.next(t.s, 1));
      expect(t.b.hp).toBe(1000); expect(t.blocks()).toBe(1);
    }
  });
});

describe('決定性', () => {
  const play = (fps: number, seconds: number): string => {
    const s = createMatch({ p1: 'rex', p2: 'rin', training: false, infiniteMeter: false });
    const c = [new CpuPlayer(0, 'hard', 7), new CpuPlayer(1, 'normal', 9)] as const;
    const st = new FixedStepper(); const target = seconds * 60;
    while (s.tick < target) {
      const n = st.advance(1000 / fps);
      for (let i = 0; i < n && s.tick < target; i++) step(s, c[0].next(s), c[1].next(s));
    }
    return JSON.stringify(s);
  };
  it('30／60／120／144 Hz 結果一致', () => { const a = play(60, 60); for (const f of [30, 120, 144]) expect(play(f, 60)).toBe(a); });
  it('單次補算上限 5 步並丟棄積壓；reset 後不補跑', () => {
    const st = new FixedStepper(); expect(st.advance(10_000)).toBe(5); expect(st.advance(1)).toBeLessThanOrEqual(1);
    st.advance(10); st.reset(); expect(st.advance(0)).toBe(0);
  });
  it('CPU 對戰能自然打完十場且會使用必殺與超必殺', () => {
    const used = new Set<string>(); const wins = [0, 0];
    for (let g = 0; g < 10; g++) {
      const s = createMatch({ p1: 'rex', p2: 'rin', training: false, infiniteMeter: false });
      const c = [new CpuPlayer(0, 'hard', g + 1), new CpuPlayer(1, 'hard', g + 50)] as const;
      let n = 0;
      while (s.phase !== 'matchEnd' && n++ < 60_000) for (const e of step(s, c[0].next(s), c[1].next(s)).events) if (e.type === 'moveStart') used.add(e.move);
      expect(s.phase).toBe('matchEnd'); wins[s.winner!]++;
    }
    console.log('CPU 勝場', wins, [...used].sort().join(' '));
    for (const m of ['rex_special1', 'rex_special2', 'rex_special3', 'rex_super', 'rin_special1', 'rin_special2', 'rin_special3', 'rin_super']) expect(used).toContain(m);
  });
  it('總步數計算', () => expect(totalTicks(moveOf('rex', '5LP'))).toBe(15));
});
