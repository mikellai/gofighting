import { existsSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hitBox, hurtBoxes } from '../../src/core/boxes';
import { canReflect } from '../../src/core/projectiles';
import { TrainingDummy } from '../../src/ai/dummy';
import { CpuPlayer } from '../../src/ai/cpu';
import { CHARS, CHAR_IDS, maxHp, moveOf, totalTicks } from '../../src/data/moves';
import { TIDE_IDS } from '../../src/data/tide';
import { frameAt, poseOf } from '../../src/render/anim';
import { TIDE_SIZE, tideManifest, type TideMotion } from '../../src/services/tide';
import type { AttackButton, CharId, TideId } from '../../src/core/types';
import { Btn, k, Sim } from './helpers';

interface Clip { duration: number; air?: number[]; events: { at: number; ticks: number; damage?: number }[] }
const PACK = 'provide_data/1229_2/Tide_Battle';
const read = <T>(f: string): T => JSON.parse(readFileSync(f, 'utf8')) as T;
const motion = (c: TideId): TideMotion => read(`public/assets/tide/${c}/motion.json`);
/** 直接把招式放進預輸入，不經指令 */
const use = (t: Sim, who: 'a' | 'b', id: string, button: AttackButton = 'LP'): void => { t[who].buffer = { special: id, button, ttl: 5, crouch: false }; };
const btn = (s: Sim, b: AttackButton): void => { s.tick(k(5, 1, b)); };
const count = (s: Sim, t: string): number => s.ev.filter((e) => e.type === t).length;

describe('素材與時間軸', () => {
  for (const c of TIDE_IDS) it(`${c}：36 張影格、招式步數與傷害符合素材包，動畫與出招逐步對齊`, () => {
    const d = motion(c), src = read<TideMotion & { clips: Record<string, Clip> }>(`${PACK}/${c}/motion.json`), m = tideManifest(d);
    expect(Object.keys(d.frames)).toHaveLength(36); expect(m.rects).toHaveLength(36);
    for (const [n, f] of Object.entries(src.frames)) { const { x, y, w, h, pivotX, pivotY, scale, page } = f; expect(d.frames[n]).toMatchObject({ x, y, w, h, pivotX, pivotY, scale, page }); }
    Object.values(d.frames).forEach((f, i) => { expect(m.pivots[i]).toEqual([f.pivotX, f.pivotY]); expect(m.scales![i]).toBeCloseTo(f.scale * TIDE_SIZE); });
    for (const p of [...m.textures.p1, ...m.textures.p2]) { expect(existsSync(`public/assets/${p}`), p).toBe(true); expect(statSync(`public/assets/${p}`).size).toBeGreaterThan(50_000); }
    for (const [id, clip] of [['5LP', 'light'], ['5HP', 'heavy'], ...[1, 2, 3].map((i) => [`${c}_special${i}`, `special${i}`]), [`${c}_super`, 'super']] as const) {
      const v = moveOf(c, id), q = src.clips[clip], e = q.events.filter((x) => x.damage || x.at > 0)[0];
      expect(totalTicks(v), id).toBe(q.duration); expect(v.startup, id).toBe(q.events[0]?.at ?? e.at);
      const dmg = q.events.filter((x) => x.damage).map((x) => x.damage); if (!v.parry && !v.reflect) expect(v.hits.map((h) => h.damage), id).toEqual(dmg);
      if (q.air && v.lift) expect([v.lift.from - 1, v.lift.to - 1], id).toEqual(q.air.slice(0, 2));
      // 打出的那一步要換到攻擊影格
      expect(m.anims[id].exact).toBe(true); if (v.kind !== 'super') expect(m.anims[id].frames[frameAt(m.anims[id], v.startup)].f, id).not.toBe(m.anims[id].frames[frameAt(m.anims[id], v.startup - 1)].f);
    }
  });
  it('每一招、每種狀態都有動畫，不會退回待機', () => {
    for (const c of TIDE_IDS) {
      const m = tideManifest(motion(c)); for (const id of Object.keys(CHARS[c].moves)) expect(m.anims[id], id).toBeDefined();
      for (const n of ['idle', 'walkF', 'walkB', 'crouch', 'guard', 'jump', 'land', 'dash', 'backdash', 'hitHigh', 'hitLow', 'hitCrouch', 'airhit', 'down', 'wakeup', 'win', 'prejump', 'throw-recoil', 'throw-down', ...[0, 1, 2, 3, 4, 5].map((i) => `throw-${i}`)]) expect(m.anims[n], n).toBeDefined();
      const s = new Sim(c, 'rex'); s.b.throwPose = null; s.a.throwPose = 'throw-3'; expect(poseOf(s.a, m, 0).anim).toBe('throw-3');
      const h = m.pivots[Object.keys(motion(c).frames).indexOf('idle')][1] * m.scales![0]; expect(h, c).toBeGreaterThan(128); expect(h, c).toBeLessThan(156);
    }
  });
});

/** 在指定距離出招一次，跑到雙方恢復 */
const solo = (a: CharId, b: CharId, id: string, d: number, flip = false, hold = 0): Sim => {
  const s = new Sim(a, b); if (flip) s.swap(d); else s.gap(d); const m = moveOf(a, id);
  if (m.kind === 'super') { s.a.meter = 300; s.a.buffer = { super: id, button: 'HP', ttl: 5, crouch: false }; }
  else if (m.kind === 'special') use(s, 'a', id, m.command.slice(-2) as AttackButton);
  else s.a.buffer = { button: id.slice(1) as AttackButton, ttl: 5, crouch: id[0] === '2' };
  const key = hold ? Btn[m.command.slice(-2) as AttackButton] : 0; if (key) s.a.prevMask = key;
  s.run(hold, key); s.run(150); return s;
};
const ATTACKS = (c: TideId): string[] => Object.values(CHARS[c].moves).filter((m) => m.stance !== 'air' && !m.parry && !m.reflect && m.id !== 'nera_riposte').map((m) => m.id);

describe('命中只結算一次', () => {
  for (const c of TIDE_IDS) it(`${c} 對十二人、左右兩側：每段最多扣血一次，傷害左右相同`, () => {
    for (const foe of CHAR_IDS) for (const id of ATTACKS(c)) {
      const m = moveOf(c, id), q = [false, true].map((f) => solo(c, foe, id, 56, f)), hits = q[0].hits();
      expect(q[1].hits().map((h) => h.damage), `${id} 對 ${foe} 鏡像`).toEqual(hits.map((h) => h.damage));
      expect(hits.length, `${id} 對 ${foe}`).toBeGreaterThan(0); expect(hits.length).toBeLessThanOrEqual(m.hits.length);
      expect(maxHp(foe) - q[0].b.hp).toBe(hits.reduce((n, h) => n + h.damage, 0));
    }
  });
  it('超必殺全段命中時總傷害符合素材包，且只有最後一段擊倒', () => {
    for (const [c, total] of [['nagi', 335], ['akane', 314], ['ganzo', 355], ['sumire', 308], ['hayate', 320], ['nera', 327]] as const) {
      const s = solo(c, 'rex', `${c}_super`, 70), m = moveOf(c, `${c}_super`); expect(s.hits(), c).toHaveLength(m.hits.length); expect(1000 - s.b.hp, c).toBe(total); expect(s.a.meter).toBe(0); expect(count(s, 'down')).toBe(1);
    }
  });
  it('重斬的打擊停頓明顯長於輕斬，重鎚最久', () => {
    for (const c of TIDE_IDS) { expect(moveOf(c, '5HP').hitstop).toBeGreaterThanOrEqual(moveOf(c, '5LP').hitstop * 2); expect(moveOf('ganzo', '5HP').hitstop).toBeGreaterThanOrEqual(moveOf(c, '5HP').hitstop); }
    const s = new Sim('ganzo', 'rex').gap(80); btn(s, 'HP'); while (!s.hits().length) s.run(1); expect(s.s.hitstop).toBe(18); const x = s.a.moveT; s.run(17); expect(s.a.moveT).toBe(x);
  });
  it('牆角出招不出界', () => {
    for (const c of TIDE_IDS) for (const id of ATTACKS(c)) for (const x of [30, 738]) { const s = new Sim(c, 'rex'), d = x < 384 ? 1 : -1; s.b.x = x; s.a.x = x + 60 * d; s.run(1); s.a.meter = 300; use(s, 'a', id, 'HP'); if (id[1] === 'L' || id[1] === 'H') s.a.buffer = { button: id.slice(1) as AttackButton, ttl: 5, crouch: id[0] === '2' }; for (let i = 0; i < 90; i++) { s.run(1); for (const f of s.s.f) { expect(f.x).toBeGreaterThanOrEqual(18); expect(f.x).toBeLessThanOrEqual(750); } } expect(s.a.y).toBe(0); }
  });
});

describe('NAGI', () => {
  it('斂潮：按住蓄力、放開才出刀，傷害隨蓄力增加並有上限', () => {
    const dmg = [0, 30, 120].map((h) => solo('nagi', 'rex', 'nagi_special2', 70, false, h).hits()[0].damage);
    expect(dmg[0]).toBe(104); expect(dmg[1]).toBeGreaterThan(dmg[0]); expect(dmg[2]).toBeCloseTo(163, -1);
    const s = new Sim('nagi', 'rex').gap(300); s.a.prevMask = Btn.HP; use(s, 'a', 'nagi_special2', 'HP'); s.run(40, Btn.HP); expect(s.a.moveT).toBe(13); expect(s.a.charge).toBeGreaterThan(20); s.run(60, Btn.HP); expect(s.a.state).toBe('idle');
  });
  it('蓄力中被打會中斷，之後放開不會再出刀', () => {
    const s = new Sim('nagi', 'rex').gap(70); s.a.prevMask = Btn.HP; use(s, 'a', 'nagi_special2', 'HP'); s.run(18, Btn.HP); s.b.buffer = { button: 'HP', ttl: 5, crouch: false }; s.run(60, Btn.HP); s.run(40);
    expect(s.a.hp).toBeLessThan(1000); expect(s.b.hp).toBe(1000);
  });
  it('霧切打中出招中的對手為反擊：加傷並擊倒', () => {
    const plain = solo('nagi', 'rex', 'nagi_special1', 70).hits()[0]; expect([plain.damage, plain.counter]).toEqual([96, undefined]);
    const s = new Sim('nagi', 'ganzo').gap(90); s.b.buffer = { button: 'HP', ttl: 5, crouch: false }; s.run(3); use(s, 'a', 'nagi_special1'); s.run(60); expect(s.hits()[0]).toMatchObject({ damage: 125, counter: true }); expect(count(s, 'down')).toBe(1); expect(s.a.hp).toBe(1000);
  });
});
it('AKANE：刀尖距離傷害完整，貼身減弱', () => {
  expect(solo('akane', 'rex', '5HP', 130).hits()[0].damage).toBe(118); expect(solo('akane', 'rex', '5HP', 60).hits()[0].damage).toBe(65);
  const far = (c: CharId): number => { let d = 40; while (solo(c, 'rex', '5HP', d).hits().length) d += 4; return d; }; for (const c of CHAR_IDS) if (c !== 'akane') expect(far('akane'), c).toBeGreaterThan(far(c));
});
describe('GANZO', () => {
  const guard = (hold: number): Sim => { const s = new Sim('ganzo', 'rex').gap(80), G = k(1, -1); s.a.prevMask = Btn.HP; use(s, 'a', 'ganzo_special1', 'HP'); s.run(hold, Btn.HP, G); s.run(60, 0, G); return s; };
  it('鳴砧蓄滿可破防：不扣血、守方無法行動；沒蓄滿照常被擋', () => {
    const full = guard(90); expect([count(full, 'crush'), full.b.hp, full.blocks()]).toEqual([1, 1000, 0]);
    const half = guard(24); expect([count(half, 'crush'), half.blocks()]).toEqual([0, 1]);
    const s = new Sim('ganzo', 'rex').gap(80), G = k(1, -1); s.a.prevMask = Btn.HP; use(s, 'a', 'ganzo_special1', 'HP'); while (!count(s, 'crush')) s.run(1, Btn.HP, G); expect([s.b.state, s.b.stun > 40]).toEqual(['hitstun', true]);
    while (s.a.state !== 'idle') s.run(1, 0, G); expect(s.b.stun).toBeGreaterThan(8); btn(s, 'LP'); s.run(20, 0, G); expect(s.b.hp).toBeLessThan(1000);
  });
  it('爐火：低段貼地震波，站防擋不住、蹲防與跳躍可以，超過射程消失', () => {
    const go = (f: (i: number) => number, d = 150): Sim => { const s = new Sim('ganzo', 'rex').gap(d); use(s, 'a', 'ganzo_special2'); for (let i = 0; i < 110; i++) s.tick(0, f(i)); return s; };
    expect(go(() => 0).b.hp).toBe(915); expect(go(() => 0).hits()).toHaveLength(1);
    const stand = new Sim('ganzo', 'rex').gap(150); stand.b.x = 750; stand.a.x = 600; use(stand, 'a', 'ganzo_special2'); stand.run(110, 0, k(4, -1)); expect(stand.b.hp).toBe(915);
    expect(go(() => k(1, -1)).blocks()).toBe(1); expect(go((i) => (i > 22 && i < 28 ? Btn.U : 0)).b.hp).toBe(1000); expect(go(() => 0, 340).b.hp).toBe(1000);
  });
});
describe('SUMIRE', () => {
  it('藤風：場上只能有一把，命中一次，可跳過', () => {
    const s = new Sim('sumire', 'rex').gap(280); use(s, 'a', 'sumire_special1'); s.run(32); expect(s.s.shots).toHaveLength(1); use(s, 'a', 'sumire_special1'); s.run(3); expect(s.s.shots).toHaveLength(1); s.run(80); expect(s.hits().filter((h) => h.shot)).toHaveLength(1); expect(s.b.hp).toBe(924);
    const j = new Sim('sumire', 'rex').gap(200); use(j, 'a', 'sumire_special1'); for (let i = 0; i < 90; i++) j.tick(0, i > 6 && i < 12 ? Btn.U : 0); expect(j.b.hp).toBe(1000);
  });
  const back = (foe: CharId, id: string, lead: number, d = 260): Sim => { const s = new Sim('sumire', foe).gap(d); s.b.meter = 300; const m = moveOf(foe, id); if (m.kind === 'super') s.b.buffer = { super: id, button: 'HP', ttl: 5, crouch: false }; else use(s, 'b', id); s.run(lead); use(s, 'a', 'sumire_special2'); s.run(170); return s; };
  it('返花：四種普通飛行物都能反射一次，傷害歸反射者，且不會再被反射', () => {
    for (const [c, id] of [['kenji', 'kenji_s1_m'], ['rex', 'rex_special1'], ['rin', 'rin_special2'], ['ganzo', 'ganzo_special2'], ['sumire', 'sumire_special1']] as const) {
      const d = c === 'ganzo' ? 200 : 260; let ok: Sim | null = null; for (let lead = 1; lead < 70 && !ok; lead++) { const s = back(c, id, lead, d); if (count(s, 'reflect')) ok = s; }
      expect(ok, c).not.toBeNull(); expect(count(ok!, 'reflect')).toBe(1); expect(ok!.a.hp, c).toBe(920); const h = ok!.hits(); expect(h.length).toBeLessThanOrEqual(1); if (h.length) { expect(h[0].attacker).toBe(0); expect(h[0].move).toBe(id); }
    }
    const q = { owner: 0, kind: 'pulse', move: 'kenji_s1_m', x: 100, y: -86, dir: 1, age: 1, travel: 1, origin: 90 } as const; expect(canReflect({ ...q }, 1, 130, -1, 54)).toBe(true); expect(canReflect({ ...q, reflected: true }, 1, 130, -1, 54)).toBe(false); expect(canReflect({ ...q }, 1, 130, 1, 54)).toBe(false); expect(canReflect({ ...q }, 0, 130, -1, 54)).toBe(false);
  });
  it('反射不了超必殺', () => { for (let lead = 1; lead < 120; lead += 3) expect(count(back('kenji', 'kenji_sp1', lead), 'reflect')).toBe(0); });
});
describe('HAYATE', () => {
  it('牽錨命中後拉到面前，不穿越，並保留防抓時間；被防住不拉', () => {
    for (const flip of [false, true]) {
      const s = new Sim('hayate', 'rex'); if (flip) s.swap(170); else s.gap(170); const d = Math.sign(s.b.x - s.a.x); use(s, 'a', 'hayate_special1'); while (!s.hits().length) s.run(1); expect(s.b.throwGuard).toBeGreaterThan(s.b.stun);
      s.run(30); expect(Math.abs(s.b.x - s.a.x)).toBeCloseTo(62, 0); expect(Math.sign(s.b.x - s.a.x)).toBe(d); expect(s.hits()).toHaveLength(1);
    }
    const g = new Sim('hayate', 'rex').gap(160); use(g, 'a', 'hayate_special1'); g.run(50, 0, k(4, -1)); expect(g.blocks()).toBe(1); expect(g.b.x - g.a.x).toBeGreaterThan(155);
  });
  it('拉近後可以接輕斬', () => { const s = new Sim('hayate', 'rex').gap(150); use(s, 'a', 'hayate_special1'); while (!s.hits().length) s.run(1); while (s.a.state !== 'idle') s.run(1); btn(s, 'LP'); s.run(20); expect(s.hits().map((h) => h.combo)).toEqual([1, 2]); });
});
describe('NERA', () => {
  /** 對手先出招，lead 步後招架 */
  const at = (foe: CharId, id: string, lead: number): Sim => { const s = new Sim('nera', foe).gap(60); if (lead > 0) { if (/^\d/.test(id)) s.b.buffer = { button: id.slice(1) as AttackButton, ttl: 5, crouch: id[0] === '2' }; else { s.b.meter = 300; s.b.buffer = { super: id, button: 'HP', ttl: 5, crouch: false }; } s.run(lead); } use(s, 'a', 'nera_special2', 'HP'); s.run(-Math.min(0, lead)); if (lead <= 0) s.b.buffer = { button: id.slice(1) as AttackButton, ttl: 5, crouch: id[0] === '2' }; s.run(120); return s; };
  it('逆舵：擋下正面中段後反斬 102，自己不扣血', () => {
    for (const foe of CHAR_IDS) { const s = at(foe, '5LP', -10); expect(count(s, 'parry'), foe).toBe(1); expect(s.a.hp).toBe(1040); expect(s.hits().map((h) => [h.attacker, h.move, h.damage]), foe).toEqual([[0, 'nera_riposte', 102]]); }
  });
  it('擋不了下段、超必殺與摔技，且沒擋到時不會反擊', () => {
    const low = at('rex', '2LK', -10); expect(count(low, 'parry')).toBe(0); expect(low.a.hp).toBeLessThan(1040);
    for (let l = 1; l < 24; l += 2) expect(count(at('nera', 'nera_super', l), 'parry')).toBe(0);
    const t = new Sim('nera', 'rex').gap(60); use(t, 'a', 'nera_special2', 'HP'); t.run(10); t.tick(0, Btn.LP | Btn.LK); t.run(80); expect(count(t, 'slam')).toBe(1);
    const none = solo('nera', 'rex', 'nera_special2', 60); expect(none.hits()).toHaveLength(0); expect(none.b.hp).toBe(1000);
  });
  it('也能擋下一顆普通氣功波', () => { let n = 0; for (let l = 1; l < 50; l++) { const s = new Sim('nera', 'kenji').gap(240); use(s, 'b', 'kenji_s1_m'); s.run(l); use(s, 'a', 'nera_special2', 'HP'); s.run(80); if (count(s, 'parry')) { n++; expect(s.a.hp).toBe(1040); } } expect(n).toBeGreaterThan(4); });
});

describe('指令、同時命中與回合清理', () => {
  it('六人的三招必殺與超必殺都能以實際指令使出，左右相同', () => {
    for (const c of TIDE_IDS) for (const q of [...CHARS[c].specials, ...CHARS[c].supers]) for (const flip of [false, true]) { const s = new Sim(c, 'rex'); if (flip) s.swap(300); else s.gap(300); s.a.meter = q.motion.length > 3 ? 300 : 0; s.seq([...q.motion], q.button); s.run(2); expect(s.a.move, `${q.move} ${flip}`).toBe(q.move); }
  });
  it('雙方同時命中各扣一次', () => { for (const c of TIDE_IDS) { const s = new Sim(c, c).gap(50); s.tick(k(5, 1, 'LP'), k(5, -1, 'LP')); s.run(40); expect([s.a.hp, s.b.hp], c).toEqual([maxHp(c) - 48, maxHp(c) - 48]); } });
  it('回合結束後清掉飛行物，新回合生命回到各自上限', () => { const s = new Sim('ganzo', 'sumire').gap(100); s.b.hp = 10; use(s, 'a', 'ganzo_special2'); s.run(330); expect(s.s.round).toBe(2); expect(s.s.shots).toHaveLength(0); expect([s.a.hp, s.b.hp]).toEqual([1100, 920]); });
  it('時間到以剩餘比例判定', () => { const s = new Sim('ganzo', 'sumire').gap(300); s.a.hp = 900; s.b.hp = 850; s.s.timer = 1; s.run(3); expect(s.s.result).toBe('p2'); });
  it('長兵器的攻擊框不等於受擊框：刀身伸出的部分打不到', () => { const s = new Sim('akane', 'rex').gap(300); btn(s, 'HP'); while (!hitBox(s.a)) s.run(1); const b = hitBox(s.a)!, far = Math.max(...hurtBoxes(s.a).map((h) => h.x + h.w)); expect(b.x + b.w - far).toBeGreaterThan(70); });
});

describe('假人與 CPU', () => {
  it('定時出招與定時氣功波', () => { for (const [mode, c] of [['strike', 'rex'], ['shoot', 'kenji'], ['shoot', 'sumire']] as const) { const s = new Sim('nera', c, true).gap(200), d = new TrainingDummy(mode); for (let i = 0; i < 600; i++) s.tick(0, d.next(s.s, 1)); expect(mode === 'shoot' ? count(s, 'launch') : s.ev.filter((e) => e.type === 'moveStart' && e.move === '5HP').length, c).toBeGreaterThan(2); } });
  it('CPU 會用到每個專屬機制', () => {
    const seen = new Set<string>(); let charge = 0;
    for (const [a, b] of [['sumire', 'kenji'], ['nera', 'rex'], ['ganzo', 'rin'], ['hayate', 'luna'], ['nagi', 'ganzo']] as const) for (let g = 0; g < 14; g++) { const s = new Sim(a, b), p = new CpuPlayer(0, 'hard', g + 1), q = new CpuPlayer(1, 'normal', g + 99); for (let i = 0; i < 3500 && s.s.phase === 'fight'; i++) { for (const e of s.tick(p.next(s.s), q.next(s.s))) if ('who' in e ? e.who === 0 : 'attacker' in e && e.attacker === 0) seen.add(`${a}:${e.type === 'hit' && e.counter ? 'counter' : e.type === 'hit' ? e.move : e.type}`); charge = Math.max(charge, s.a.charge); } }
    // 蒼雷彈依強度速度不同，AI 只在來得及張扇時反射；固定從遠處發射，不依賴亂數剛好遇到
    for (let g = 0; g < 12; g++) { const s = new Sim('sumire', 'kenji').gap(330), p = new CpuPlayer(0, 'hard', g + 1); for (let i = 0; i < 150; i++) { if (i < 60) s.a.x = 219; const q = i < 20 ? 0 : [k(2, -1), k(3, -1), k(6, -1, 'MP')][i - 20] ?? 0; s.tick(p.next(s.s), q); } if (count(s, 'reflect')) seen.add('sumire:reflect'); }
    for (const q of ['sumire:reflect', 'nera:parry', 'hayate:hayate_special1', 'nagi:counter', 'ganzo:launch']) expect(seen, q).toContain(q); expect(charge).toBeGreaterThan(10);
    let crush = 0; for (let g = 0; g < 6; g++) { const s = new Sim('ganzo', 'rex').gap(80), p = new CpuPlayer(0, 'normal', g + 1); for (let i = 0; i < 1500; i++) { s.b.hp = 1000; s.tick(p.next(s.s), k(1, s.b.facing)); } crush += count(s, 'crush'); } expect(crush).toBeGreaterThan(0);
  });
});
