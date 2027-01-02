import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { effectiveMask, isSix } from '../../src/core/arts';
import { createMatch, step } from '../../src/core/sim';
import { ATTACK_BUTTONS, Btn, type CharId, type SimEvent } from '../../src/core/types';
import { CHAR_IDS, CHARS } from '../../src/data/moves';
import { toMask } from '../../src/ai/cpu';
import { baseline, commands, fuzz, LEGACY } from './legacykit';
import { Sim } from './helpers';

/** 升級六鍵之前，用原本程式錄下的 四鍵角色結果 */
const OLD = JSON.parse(readFileSync('tests/unit/fixtures/legacy4.json', 'utf8')) as Record<string, string>;
const starts = (ev: SimEvent[], who = 0): string[] => ev.flatMap((e) => (e.type === 'moveStart' && e.who === who ? [e.move] : []));

describe('舊角色四鍵回歸', () => {
  it('普通技、指令、摔技、隨機輸入、電腦對戰與招式資料都和升級前逐步相同', () => expect(baseline()).toEqual(OLD), 60_000);
  const alias = (m: number): number => (m & ~(Btn.LP | Btn.LK)) | (m & Btn.LP ? Btn.MP : 0) | (m & Btn.LK ? Btn.MK : 0);
  it.each(LEGACY.map((c, i) => [c, i] as const))('%s：MP 等同 LP、MK 等同 LK（站、蹲、跳、方向指令、摔技、隨機輸入）', (c, i) => {
    const d = LEGACY[(i + 1) % LEGACY.length];
    expect(commands(c, alias)).toBe(OLD[`commands ${c}`]); expect(fuzz(c, d, 77 + i, alias)).toBe(OLD[`fuzz ${c} ${d}`]);
    // 兩個來源同時按也只算一個鍵；觸控捷徑對四鍵角色沒有作用
    expect(commands(c, (m) => m | alias(m) | (m & 240 ? Btn.S1 | Btn.SP | Btn.CH : 0))).toBe(OLD[`commands ${c}`]);
  });
  it('只有 REX、KENJI、RIN、VICTOR、LUNA、DIEGO、NAGI、AKANE 是六鍵，其餘沒有中拳中腳的招式、指令技或 EX', () => {
    expect(CHAR_IDS.filter(isSix)).toEqual(['rex', 'kenji', 'rin', 'victor', 'luna', 'diego', 'nagi', 'akane']);
    for (const c of LEGACY) { expect(CHARS[c].layout).toBeUndefined(); expect(CHARS[c].arts).toBeUndefined(); for (const s of ['stand', 'crouch', 'air'] as const) expect(Object.keys(CHARS[c].normals[s])).toEqual(['LP', 'HP', 'LK', 'HK']); }
  });
});

describe('有效按鍵映射', () => {
  it('原有位元不變，新位元不重疊', () => {
    expect([Btn.U, Btn.D, Btn.L, Btn.R, Btn.LP, Btn.HP, Btn.LK, Btn.HK]).toEqual([1, 2, 4, 8, 16, 32, 64, 128]);
    const v = Object.values(Btn); expect(new Set(v).size).toBe(v.length); expect(v.reduce((a, b) => a | b, 0)).toBe(v.reduce((a, b) => a + b, 0));
  });
  it.each([['LP', 'MP', '5LP'], ['LK', 'MK', '5LK']] as const)('%s、%s 先後按放：只有第一次按下與最後放開', (l, m, move) => {
    const s = new Sim('nera', 'rin').gap(250), seen: number[] = [];
    for (const [k, n] of [[Btn[l], 20], [Btn[l] | Btn[m], 20], [Btn[m], 20], [0, 20]] as const) for (let i = 0; i < n; i++) { s.tick(k); seen.push(s.a.prevMask); }
    expect(starts(s.ev)).toEqual([move]); expect(seen).toEqual([...Array(60).fill(Btn[l]), ...Array(20).fill(0)]);
  });
  it('蓄力招換手按住不會提前放開', () => {
    const go = (swap: boolean): number => { const s = new Sim('ganzo', 'rin').gap(300), c = CHARS.ganzo.specials.find((q) => CHARS.ganzo.moves[q.move].hold)!, hold = Btn[c.button]; s.seq([...c.motion], c.button); const b = c.button === 'LP' ? Btn.MP : c.button === 'LK' ? Btn.MK : hold; for (let i = 0; i < 40; i++) s.tick(swap && i >= 5 ? (i === 5 ? hold | b : b) : hold); return s.a.charge; };
    expect(go(true)).toBe(go(false)); expect(go(true)).toBeGreaterThan(10);
  });
  const six = [...ATTACK_BUTTONS];
  it.each([['kenji', 'rex'], ['rex', 'kenji'], ['kenji', 'kenji'], ['rin', 'rex'], ['kenji', 'rin'], ['rin', 'rin'], ['nagi', 'rex'], ['rex', 'rex'], ['rex', 'rin'], ['nagi', 'victor'], ['victor', 'kenji'], ['luna', 'rex'], ['diego', 'luna'], ['luna', 'luna'], ['diego', 'nagi'], ['diego', 'diego'], ['nagi', 'nagi'], ['victor', 'diego'], ['akane', 'nagi'], ['rex', 'akane'], ['akane', 'akane']] as [CharId, CharId][])('%s 對 %s：雙方各自解析六鍵，不互相影響', (a, b) => {
    for (const k of six) for (const swap of [false, true]) {
      const s = createMatch({ p1: a, p2: b, training: true, infiniteMeter: false }); s.f[0].x = swap ? 500 : 260; s.f[1].x = swap ? 260 : 500; step(s, 0, 0);
      const ev: SimEvent[] = []; for (let i = 0; i < 12; i++) ev.push(...step(s, i === 0 ? Btn[k] : 0, i === 0 ? Btn[k] : 0).events);
      const want = (c: CharId): string => '5' + (isSix(c) ? k : k === 'MP' ? 'LP' : k === 'MK' ? 'LK' : k);
      expect(starts(ev, 0)).toEqual([want(a)]); expect(starts(ev, 1)).toEqual([want(b)]);
    }
  });
  it('重選角色後沒有殘留：新的一場以新角色解析，持鍵不會觸發', () => {
    const s = createMatch({ p1: 'nera', p2: 'rin', training: true, infiniteMeter: false }); step(s, Btn.MP, 0); expect(s.f[0].prevMask).toBe(Btn.LP);
    const t = createMatch({ p1: 'kenji', p2: 'rin', training: true, infiniteMeter: false }); expect(t.f[0]).toMatchObject({ prevMask: 0, buffer: null, pend: null, boost: false }); step(t, Btn.MP, 0); expect(t.f[0].move).toBe('5MP');
  });
  it('舊的四鍵輸入紀錄（沒有新位元）照常使用', () => { for (const c of CHAR_IDS) for (let m = 0; m < 256; m++) expect(effectiveMask(c, m)).toBe(m); });
  it('toMask 支援六鍵與兩鍵同按', () => { expect(toMask({ dir: 6, btn: 'MP' }, 1)).toBe(Btn.R | Btn.MP); expect(toMask({ dir: 6, btn: 'LK', also: 'MK' }, -1)).toBe(Btn.L | Btn.LK | Btn.MK); });
});
