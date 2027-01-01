import { isSix } from '../../src/core/arts';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACTIONS, assignKey, assignPad, BACKUP_KEY, defaultPad, defaults, keyConflict, loadSettings, parseSettings, type Settings } from '../../src/services/settings';
import { SimplePad, SP_HOLD, type SimpleKey } from '../../src/input/simple';
import { Latch, padMask, padOwner } from '../../src/input/manager';
import { stickAt, STICK_REACH, touchBits, TouchTracker } from '../../src/input/touch';
import { fitCanvas, renderScale } from '../../src/services/layout';
import { attackFrame, frameAt, isLow, poseOf } from '../../src/render/anim';
import { moves as AREA } from '../../src/core/supers.mjs';
import { mergeSpecials } from '../../src/services/specials';
import { CHARS, CHAR_IDS } from '../../src/data/moves';
import { isTide } from '../../src/data/tide';
import { Btn } from '../../src/core/types';
import { createMatch } from '../../src/core/sim';
import type { FighterManifest, SpecialsManifest } from '../../src/services/assets';

describe('設定', () => {
  it('壞資料回復預設', () => {
    for (const r of [null, '', '{', '[]', 'null', '{"version":1}', '{"version":4}']) expect(parseSettings(r)).toEqual(defaults());
  });
  it('改鍵可保存並讀回，衝突或保留鍵整組還原', () => {
    expect(parseSettings('{"version":2,"keys":[1,2],"shake":9}').keys).toEqual(defaults().keys);
    const s = defaults(); s.keys[0].LP = 'KeyZ'; s.difficulty = 'hard';
    expect(parseSettings(JSON.stringify(s))).toEqual(s);
    s.keys[1].LP = 'KeyZ'; expect(parseSettings(JSON.stringify(s)).keys).toEqual(defaults().keys);
    const t = defaults(); t.keys[0].LP = 'Escape'; expect(parseSettings(JSON.stringify(t)).keys).toEqual(defaults().keys);
  });
  it('偵測兩人鍵位衝突', () => {
    const s = defaults();
    expect(keyConflict(s, 0, 'LP', 'Numpad4')).toEqual({ player: 1, action: 'LP' }); expect(keyConflict(s, 0, 'LP', 'KeyK')).toEqual({ player: 0, action: 'MP' });
    expect(keyConflict(s, 0, 'LP', 'KeyJ')).toBeNull(); expect(keyConflict(s, 0, 'LP', 'Enter')).toBe('reserved');
  });
});

describe('裝置', () => {
  const pad = (x: number, y: number, on: number[] = []) => ({ axes: [x, y], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: on.includes(i) })) });
  it('手把死區與映射', () => {
    expect(padMask(pad(0.2, 0))).toBe(0); expect(padMask(pad(0.3, 0))).toBe(Btn.R); expect(padMask(pad(-0.7, 0.7))).toBe(Btn.L | Btn.D);
    expect(padMask(pad(0, 0, [12, 2, 1]))).toBe(Btn.U | Btn.LP | Btn.MK); expect([2, 3, 5, 0, 1, 7].map((i) => padMask(pad(0, 0, [i])))).toEqual([Btn.LP, Btn.MP, Btn.HP, Btn.LK, Btn.MK, Btn.HK]);
  });
  it('類比扳機有遲滯：按過 0.55 才算按下，低於 0.35 才放開', () => {
    const rt = (value: number) => ({ axes: [0, 0], buttons: Array.from({ length: 16 }, (_, i) => (i === 7 ? { pressed: value > 0.1, value } : { pressed: false, value: 0 })) });
    let m = 0; const seen = [0, 0.2, 0.5, 0.56, 0.5, 0.4, 0.36, 0.34, 0.5, 0.9, 0].map((v) => (m = padMask(rt(v), defaultPad(), m))); expect(seen.map((x) => (x ? 1 : 0))).toEqual([0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0]);
  });
  it('手把改綁：互換、解除與移往其他按鈕', () => {
    const d = defaults().pads, a = assignPad(d, 0, 'HP', 3); expect([a[0].HP, a[0].MP, a[1].HP]).toEqual([3, 5, 5]); expect(assignPad(d, 1, 'MK', -1)[1].MK).toBe(-1);
    expect(padMask(pad(0, 0, [4]), assignPad(d, 0, 'HK', 4)[0])).toBe(Btn.HK); expect(padMask(pad(0, 0, [7]), assignPad(d, 0, 'HK', -1)[0])).toBe(0);
  });
  it('手把分配', () => {
    expect(padOwner(0, 1, false, ['auto', 'auto'])).toBe(0); expect(padOwner(0, 1, true, ['auto', 'auto'])).toBe(1);
    expect([0, 1].map((i) => padOwner(i, 2, true, ['auto', 'auto']))).toEqual([0, 1]);
    expect(padOwner(0, 1, true, ['pad1', 'keyboard'])).toBe(0); expect(padOwner(0, 1, true, ['keyboard', 'keyboard'])).toBeNull();
  });
  it('鎖存短按且清除後釋放', () => { const l = new Latch(); l.set(16, true); l.set(16, false); expect(l.read()).toBe(16); expect(l.read()).toBe(0); l.set(16, true); l.clear(); expect(l.read()).toBe(0); });
  it('掉幀補跑時依事件時間逐步取用，方向不遺失', () => {
    const l = new Latch(); l.set(Btn.D, true, 10); l.set(Btn.R, true, 60); l.set(Btn.D, false, 90); l.set(Btn.LP, true, 118);
    expect([20, 40, 65, 100, Infinity].map((t) => l.read(t))).toEqual([Btn.D, Btn.D, Btn.D | Btn.R, Btn.R, Btn.R | Btn.LP]);
    for (let i = 0; i < 500; i++) l.set(Btn.HK, i % 2 === 0, i); expect(l.read()).toBe(Btn.R | Btn.LP | Btn.HK); expect(l.read()).toBe(Btn.R | Btn.LP);
  });
  it('觸控多指合併、滑動換向與取消', () => {
    let m = 0; const t = new TouchTracker((v) => { m = v; });
    t.set(1, touchBits('dir', 130, 70, 140, 140)); t.set(2, touchBits('atk', 10, 10, 140, 140)); expect(m).toBe(Btn.R | Btn.LP);
    t.set(1, touchBits('dir', 125, 125, 140, 140)); expect(m).toBe(Btn.R | Btn.D | Btn.LP);
    t.end(1); expect(m).toBe(Btn.LP); t.clear(); expect(m).toBe(0); expect(touchBits('dir', 70, 70, 140, 140)).toBe(0);
    const six = (x: number, y: number): number => touchBits('six', x, y, 204, 136); expect([[30, 30], [102, 30], [180, 30], [30, 100], [102, 100], [180, 100]].map(([x, y]) => six(x, y))).toEqual([Btn.LP, Btn.MP, Btn.HP, Btn.LK, Btn.MK, Btn.HK]); expect([six(-40, 30), six(102, -40), six(260, 100)]).toEqual([0, 0, 0]);
    // 搖桿頭：範圍內跟著手指，滑出底盤停在同方向的邊緣
    expect(stickAt(70, 70, 140, 140)).toEqual([0, 0]); expect(stickAt(84, 70, 140, 140)[0]).toBeCloseTo(0.1);
    const [x, y] = stickAt(400, 400, 140, 140); expect(Math.hypot(x, y)).toBeCloseTo(STICK_REACH); expect(x).toBeCloseTo(y); expect(touchBits('dir', 400, 400, 140, 140)).toBe(Btn.R | Btn.D);
  });
  it('等比填滿視窗，Render Scale 隨像素密度調整', () => {
    expect(fitCanvas(1920, 1080).scale).toBe(4); expect(fitCanvas(1366, 768).w).toBeGreaterThan(1360);
    expect(fitCanvas(390, 844).w).toBeCloseTo(390); expect(fitCanvas(400, 200).h).toBeCloseTo(200);
    expect(renderScale(4, 1, 4)).toBe(4); expect(renderScale(3, 2, 4)).toBe(4); expect(renderScale(1.4, 3, 3)).toBe(3); expect(renderScale(0.8, 1, 4)).toBe(2);
  });
});

const read = <T>(f: string): T => JSON.parse(readFileSync(f, 'utf8')) as T;
/** 以舊素材格式製作的六人；兵器角色見 tide.test.ts */
const PAINTED = CHAR_IDS.filter((c) => !isTide(c));
const merged = (c: string): FighterManifest => mergeSpecials(read(`public/assets/fighters/${c}.json`), read(`public/assets/specials/${c}.json`));

describe('改鍵互換', () => {
  it('空閒按鍵直接設定；已使用的按鍵互換，含跨玩家，且能通過存檔驗證', () => {
    const d = defaults(), a = assignKey(d.keys, 0, 'LP', 'KeyF'); expect([a[0].LP, a[0].HP]).toEqual(['KeyF', 'KeyL']); expect(d.keys[0].LP).toBe('KeyJ');
    const b = assignKey(d.keys, 0, 'LP', 'KeyL'); expect([b[0].LP, b[0].HP]).toEqual(['KeyL', 'KeyJ']);
    const c = assignKey(d.keys, 0, 'LP', 'Numpad4'); expect([c[0].LP, c[1].LP]).toEqual(['Numpad4', 'KeyJ']); expect(assignKey(d.keys, 0, 'LP', 'KeyJ')).toEqual(d.keys);
    const e = assignKey(assignKey(d.keys, 0, 'LP', ''), 0, 'MP', ''); expect([e[0].LP, e[0].MP]).toEqual(['', '']); expect(parseSettings(JSON.stringify({ ...d, keys: e })).keys).toEqual(e);
    for (const keys of [a, b, c]) expect(parseSettings(JSON.stringify({ ...d, keys })).keys).toEqual(keys);
  });
});

describe('四鍵存檔升級', () => {
  const K1 = { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD', LP: 'KeyF', HP: 'KeyG', LK: 'KeyH', HK: 'KeyJ' }, K2 = { up: 'ArrowUp', left: 'ArrowLeft', down: 'ArrowDown', right: 'ArrowRight', LP: 'KeyK', HP: 'KeyL', LK: 'KeyI', HK: 'KeyO' };
  const old = (a = K1, b = K2, more = {}): string => JSON.stringify({ version: 2, difficulty: 'hard', shake: 2, reduceFlash: true, master: 40, bgm: 10, env: 0, combat: 20, voice: 30, mute: true, fxPower: 3, fxQuality: 'low', devices: ['pad2', 'keyboard'], keys: [a, b], ...more });
  const box = (raw: string | null, o: { deny?: (k: string) => boolean; lose?: boolean } = {}) => { const m = new Map<string, string>(); if (raw !== null) m.set('gofighting.settings', raw); let writes = 0; return { m, get writes() { return writes; }, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { if (o.deny?.(k)) throw new Error('quota'); writes++; if (!o.lose) m.set(k, v); } }; };
  const uniq = (s: Settings): void => { const l = s.keys.flatMap((k) => ACTIONS.map((a) => k[a])).filter(Boolean); expect(new Set(l).size).toBe(l.length); };
  it('原四鍵與其他設定全部保留，只補上不衝突的中拳中腳；重複載入不再改鍵', () => {
    const b = box(old()), { value: v, pending } = loadSettings(b); expect(pending).toBe(false); expect(v.version).toBe(3);
    for (const [p, k] of [[0, K1], [1, K2]] as const) for (const a of Object.keys(k) as (keyof typeof K1)[]) expect(v.keys[p][a]).toBe(k[a]);
    expect(v.keys.map((k) => [k.MP, k.MK])).toEqual([['KeyT', 'KeyY'], ['Numpad5', 'Numpad2']]); uniq(v);
    expect(v).toMatchObject({ difficulty: 'hard', shake: 2, reduceFlash: true, master: 40, bgm: 10, env: 0, combat: 20, voice: 30, mute: true, fxPower: 3, fxQuality: 'low', devices: ['pad2', 'keyboard'], touchMode: 'classic' });
    expect(v.pads[0]).toEqual({ LP: 2, MP: 5, HP: 3, LK: 0, MK: 7, HK: 1 }); expect(b.m.get(BACKUP_KEY)).toBe(old());
    const w = b.writes; for (let i = 0; i < 3; i++) expect(loadSettings(b)).toEqual({ value: v, pending: false }); expect(b.writes).toBe(w); expect(b.m.get(BACKUP_KEY)).toBe(old());
  });
  it('自訂鍵位占用預設鍵時改用替代鍵；刻意未綁定的鍵維持未綁定', () => {
    const v = loadSettings(box(old({ ...K1, LP: 'KeyT', HP: '', up: 'KeyV' }, { ...K2, LK: 'Numpad5' }))).value; expect([v.keys[0].LP, v.keys[0].HP, v.keys[0].up]).toEqual(['KeyT', '', 'KeyV']); expect(v.keys[0].MP).toBe('KeyE'); expect(v.keys[1].LK).toBe('Numpad5'); expect(v.keys[1].MP).not.toBe('Numpad5'); uniq(v);
  });
  it('替代鍵全被占用時留空待設定，不會重複', () => {
    const v = loadSettings(box(old({ up: 'KeyK', left: 'KeyT', down: 'KeyV', right: 'KeyE', LP: 'KeyC', HP: 'KeyQ', LK: 'KeyA', HK: 'KeyB' }, { ...K2, LP: 'Digit1' }))).value;
    expect(v.keys[0].MP).toBe(''); expect(v.keys[0].MK).not.toBe('');
  });
  it('不認得的欄位原樣保留', () => { const v = loadSettings(box(old(K1, K2, { fancy: { a: 1 } }))).value as unknown as Record<string, unknown>; expect(v.fancy).toEqual({ a: 1 }); });
  it('備份或寫入失敗時不動原資料，本次仍可使用轉換後的鍵位', () => {
    for (const o of [{ deny: () => true }, { deny: (k: string) => k !== BACKUP_KEY }, { deny: (k: string) => k === BACKUP_KEY }, { lose: true }]) { const b = box(old(), o), q = loadSettings(b); expect(q.pending).toBe(true); expect(q.value.keys[0]).toMatchObject({ LP: 'KeyF', MP: 'KeyT' }); expect(b.m.get('gofighting.settings')).toBe(old()); }
    expect(loadSettings(undefined)).toEqual({ value: defaults(), pending: false });
  });
  it('壞掉的手把與觸控設定個別回復預設', () => { const v = parseSettings(JSON.stringify({ ...defaults(), pads: [{ LP: 9 }, { ...defaultPad(), LP: 3 }], touchMode: 'x' })); expect(v.pads).toEqual([defaultPad(), defaultPad()]); expect(v.touchMode).toBe('classic'); });
});

describe('觸控簡易模式', () => {
  /** 依序操作並收集每步輸出 */
  const run = (f: (p: SimplePad) => void, ticks = 40, at: Record<number, (p: SimplePad) => void> = {}): number[] => { const p = new SimplePad(); f(p); const o: number[] = []; for (let i = 0; i < ticks; i++) { at[i]?.(p); o.push(p.step()); } return o; };
  const presses = (o: number[]): number[] => o.filter((m, i) => m && m !== (o[i - 1] ?? 0));
  const tap = (k: SimpleKey, dx = 0, dy = 0): number[] => presses(run((p) => p.down(1, k), 40, { 2: (p) => p.move(1, dx, dy), 5: (p) => p.end(1) }));
  it('拳腳與招式鍵依滑動方向選強度，每次手勢只出一次', () => {
    expect([tap('P'), tap('P', 0, -40), tap('P', 40, 0), tap('K'), tap('K', 0, -40), tap('K', 40, 0)]).toEqual([[Btn.LP], [Btn.MP], [Btn.HP], [Btn.LK], [Btn.MK], [Btn.HK]]);
    expect([tap('S1'), tap('S1', 0, 40), tap('S1', 0, -40)]).toEqual([[Btn.S1 | Btn.MP], [Btn.S1 | Btn.LP], [Btn.S1 | Btn.HP]]); expect([tap('S3'), tap('S3', 0, 40), tap('S3', 0, -40)]).toEqual([[Btn.S3 | Btn.MK], [Btn.S3 | Btn.LK], [Btn.S3 | Btn.HK]]);
  });
  it('S4、CH 從按下起持續到放開', () => { for (const [k, m] of [['S4', Btn.S4 | Btn.MP], ['CH', Btn.CH | Btn.MP]] as const) { const o = run((p) => p.down(1, k), 40, { 20: (p) => p.end(1) }); expect(o.slice(0, 20)).toEqual(Array(20).fill(m)); expect(o.slice(20)).toEqual(Array(20).fill(0)); } });
  it('RIN：連環腿、旋風腿、昇月踢送腳鍵，S4 不必按住；EX 為兩顆腳', () => {
    const rin = (f: (p: SimplePad) => void, at: Record<number, (p: SimplePad) => void>): number[] => presses(run((p) => { p.style = { kicks: ['S2', 'S3', 'S4'], holds: [] }; f(p); }, 40, at));
    for (const k of ['S2', 'S3', 'S4'] as const) {
      expect([0, 40, -40].map((dy) => rin((p) => p.down(1, k), { 2: (p) => p.move(1, 0, dy), 5: (p) => p.end(1) }))).toEqual([[Btn[k] | Btn.MK], [Btn[k] | Btn.LK], [Btn[k] | Btn.HK]]);
      expect(rin((p) => { p.down(1, k); p.down(2, 'P'); }, { 6: (p) => { p.end(1); p.end(2); } })).toEqual([Btn[k] | Btn.LK | Btn.MK]);
    }
  });
  it('SP：第 17 步放開為超必殺一，按住到第 18 步為超必殺二，放開不再觸發', () => {
    expect(presses(run((p) => p.down(1, 'SP'), 60, { [SP_HOLD - 1]: (p) => p.end(1) }))).toEqual([Btn.SP | Btn.LP]);
    const o = run((p) => p.down(1, 'SP'), 60, { 40: (p) => p.end(1) }); expect(o.findIndex(Boolean)).toBe(SP_HOLD); expect(presses(o)).toEqual([Btn.SP | Btn.LK]);
  });
  it('招式鍵與拳相差 3 步內為 EX，4 步以上不是；觸控中斷不出招', () => {
    for (const s of ['S1', 'S2', 'S3'] as const) for (const gap of [0, 1, 2, 3]) for (const first of [true, false]) { const o = presses(run((p) => p.down(1, first ? s : 'P'), 40, { [gap]: (p) => p.down(2, first ? 'P' : s), 8: (p) => { p.end(1); p.end(2); } })); expect(o, `${s} ${gap}`).toHaveLength(1); expect(o[0]).toBe(Btn[s] | (s === 'S3' ? Btn.LK | Btn.MK : Btn.LP | Btn.MP)); }
    const o = presses(run((p) => p.down(1, 'S1'), 40, { 5: (p) => p.down(2, 'P'), 12: (p) => { p.end(1); p.end(2); } })); expect(o.some((m) => (m & (Btn.LP | Btn.MP)) === (Btn.LP | Btn.MP))).toBe(false);
    expect(presses(run((p) => p.down(1, 'S1'), 40, { 5: (p) => p.cancel(1) }))).toEqual([]);
  });
});

describe('必殺技素材與判定時間', () => {
  type Pack = { moves: Record<string, { name: string; command: string | null; phaseTicks: number[] | null }>; fx: { ticks: Record<string, number[]> }; animations: Record<string, { ticks: number }[]> };
  for (const c of PAINTED.filter((x) => !isSix(x))) it(`${c} 名稱、指令與三階段步數符合素材包，動畫步數等於出招時間`, () => {
    const pack = read<Pack>(`provide_data/Breakwater_Specials_PNG/${c}/specials.json`), m = merged(c), sp = read<SpecialsManifest>(`public/assets/specials/${c}.json`);
    for (const k of ['special1', 'special2', 'special3', 'super']) {
      const mv = CHARS[c].moves[`${c}_${k}`], q = pack.moves[k], a = m.anims[mv.id];
      // 五人依 Breakwater_Supers：起效步取自 supers.mjs，全長取自 timing.json
      const area = mv.area && AREA[mv.area], last = mv.area && read<Record<string, { frames: { at: number; ticks: number }[] }>>('provide_data/Breakwater_Supers/timing.json')[mv.area].frames.at(-1)!;
      const ticks = area && last ? [area.start, mv.active, last.at + last.ticks - area.start - mv.active] : q.phaseTicks;
      expect([mv.name, mv.command, [mv.startup, mv.active, mv.recovery]]).toEqual([mv.projectile ? { pulse: '', moon: '', flame: '', sonic: '', cross: '', shield: '', thunder: '破浪拳・蒼雷穿波', tide: '回風架・碧潮輪', fan: '', quake: '' }[mv.projectile] : area ? area.name : q.name, q.command, ticks]);
      const sum = (ph: string): number => a.frames.filter((f) => f.phase === ph).reduce((n, f) => n + f.ticks, 0);
      expect(['s', 'a', 'r'].map(sum), mv.id).toEqual(ticks);
      // 多段招式每一段都要換一張圖
      if (mv.hits.length > 1) expect(new Set(mv.hits.map((h) => frameAt(a, mv.startup + h.from - 1))).size).toBe(mv.hits.length);
    }
    expect(m.anims.win.frames.map((f) => f.ticks)).toEqual(pack.animations.victory.map((f) => f.ticks)); expect(m.anims.win.loop).toBe(false);
    for (const k of ['hit', 'superHit']) expect(sp.fx[k].map((f) => f.ticks)).toEqual(pack.fx.ticks[k]);
    expect(existsSync(`public/assets/specials/${sp.fxTexture}`)).toBe(true);
  });
});

describe('素材清單', () => {
  it('打擊停頓跳過拖影格，擊飛與 KO 走完整段動畫', () => {
    const m = JSON.parse(readFileSync('public/assets/fighters/rex.json', 'utf8')) as FighterManifest;
    const f = createMatch({ p1: 'rex', p2: 'rin', training: false, infiniteMeter: false }).f[0];
    f.state = 'attack'; f.move = '5HP'; f.moveT = 9;
    const first = poseOf(f, m, 0).index; expect(m.anims['5HP'].frames[first].phase).toBe('a'); expect(poseOf(f, m, 0, true).index).toBe(first + 1);
    f.moveT = 3; expect(poseOf(f, m, 0, true).index).toBe(poseOf(f, m, 0).index);
    f.state = 'airhit'; const seen = new Set<number>(); for (let v = -3.6; v <= 3.7; v += 0.26) { f.vy = v; seen.add(poseOf(f, m, 0).index); } expect(seen.size).toBe(m.anims.airhit.frames.length);
    f.state = 'ko'; f.t = 0; expect(poseOf(f, m, 0).index).toBe(0); f.t = 1000; expect(poseOf(f, m, 0).index).toBe(m.anims.down.frames.length - 1);
  });
  it('受擊與防禦硬直依長度走完整段；缺少後座動作時退回防禦姿勢', () => {
    const m = JSON.parse(readFileSync('public/assets/fighters/rin.json', 'utf8')) as FighterManifest;
    const f = createMatch({ p1: 'rin', p2: 'rex', training: false, infiniteMeter: false }).f[0];
    for (const [state, crouching, low, anim] of [['hitstun', false, false, 'hitHigh'], ['hitstun', false, true, 'hitLow'], ['hitstun', true, false, 'hitCrouch'], ['blockstun', false, false, 'guardHit'], ['blockstun', true, false, 'crouchGuardHit']] as const) for (const len of [8, 13, 22]) {
      f.state = state; f.crouching = crouching; f.hitLow = low; const seen = new Set<number>();
      for (let t = 0; t < len; t++) { f.t = t; f.stun = len - t; const p = poseOf(f, m, 0); expect(p.anim).toBe(anim); seen.add(p.index); }
      expect(seen.size).toBe(m.anims[anim].frames.length);
    }
    delete m.anims.guardHit; f.state = 'blockstun'; f.crouching = false; expect(poseOf(f, m, 0).anim).toBe('guard');
    expect(['2LK', 'crouch', 'crouchGuardHit', 'hitCrouch'].every(isLow)).toBe(true); expect(['idle', 'crouchIn', '5LP', 'land'].some(isLow)).toBe(false);
  });
  for (const c of PAINTED) it(`${c} 專屬摔技：六張圖依 frames.json 的錨點與倍率，維持原圖解析度`, () => {
    type Rec = { width: number; height: number; pivotX: number; pivotY: number; scale: number; nativeFacing: string };
    const src = read<Record<string, Record<string, Rec>>>('provide_data/1229/Breakwater_Signature_Throws/frames.json')[c], m = merged(c), page = m.textures.p1.length - (c === 'rex' || c === 'victor' ? 2 : isSix(c) ? 3 : 1);      // 六鍵角色之後還有招式與連打受擊各一頁；REX、VICTOR 沒有連打受擊圖
    for (let i = 0; i < 6; i++) {
      const q = src[`throw-${i}`], f = m.anims[`throw-${i}`].frames[0].f; expect(q.nativeFacing).toBe('right');
      expect(m.rects[f].slice(2)).toEqual([q.width, q.height, page]); expect(m.pivots[f]).toEqual([q.pivotX, q.pivotY]);
      // 素材包以 0.33 畫既有動作，遊戲為 1/2.86；倍率同比換算後兩者等高
      expect(1 / m.pageScale![page]).toBeCloseTo((q.scale / 0.33) * (1 / m.pageScale![page - 1]), 3); expect(m.pageScale![page]).toBeGreaterThan(m.pageScale![page - 1]);
    }
  });
  for (const c of PAINTED) it(`${c} 動畫齊全且每招三階段皆有影格`, () => {
    const m = merged(c); if (CHARS[c].wallJump) expect(m.anims.wall).toBeDefined();
    for (const p of Object.values(m.textures).flat()) expect(existsSync(`public/assets/${p.includes('/') ? p : `fighters/${p}`}`), p).toBe(true);
    expect(m.pivots).toHaveLength(m.rects.length); for (const a of Object.values(m.anims)) for (const f of a.frames) expect(m.rects[f.f]).toBeDefined();
    for (const n of ['idle', 'walkF', 'walkB', 'crouch', 'guard', 'crouchGuard', 'guardHit', 'crouchGuardHit', 'land', 'dash', 'backdash', 'hitCrouch', 'jump', 'airhit', 'down', 'wakeup', 'win', 'hitHigh', 'hitLow']) expect(m.anims[n]).toBeDefined();
    expect(m.anims.idle.frames.map((f) => f.ticks)).toEqual(Array(8).fill(6));
    for (const mv of Object.values(CHARS[c].moves)) {
      const a = m.anims[mv.anim ?? mv.id]; expect(a, mv.id).toBeDefined(); if (mv.rush) { for (const k of mv.rush.track) expect(a.frames[k[1]]).toBeDefined(); continue; }
      for (let t = 1; t <= mv.startup + mv.active + mv.recovery; t++) {
        const f = a.frames[attackFrame(a, mv.startup, mv.active, mv.recovery, t)];
        expect(f.phase, `${mv.id}@${t}`).toBe(t <= mv.startup ? 's' : t <= mv.startup + mv.active ? 'a' : 'r');
      }
    }
  });
});
