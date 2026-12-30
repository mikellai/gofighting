import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { assignKey, defaults, keyConflict, parseSettings } from '../../src/services/settings';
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
    for (const r of [null, '', '{', '[]', 'null', '{"version":1}', '{"version":2,"keys":[1,2],"shake":9,"music":"x"}']) expect(parseSettings(r)).toEqual(defaults());
  });
  it('改鍵可保存並讀回，衝突或保留鍵整組還原', () => {
    const s = defaults(); s.keys[0].LP = 'KeyZ'; s.difficulty = 'hard';
    expect(parseSettings(JSON.stringify(s))).toEqual(s);
    s.keys[1].LP = 'KeyZ'; expect(parseSettings(JSON.stringify(s)).keys).toEqual(defaults().keys);
    const t = defaults(); t.keys[0].LP = 'Escape'; expect(parseSettings(JSON.stringify(t)).keys).toEqual(defaults().keys);
  });
  it('偵測兩人鍵位衝突', () => {
    const s = defaults();
    expect(keyConflict(s, 0, 'LP', 'KeyK')).toEqual({ player: 1, action: 'LP' });
    expect(keyConflict(s, 0, 'LP', 'KeyF')).toBeNull(); expect(keyConflict(s, 0, 'LP', 'Enter')).toBe('reserved');
  });
});

describe('裝置', () => {
  const pad = (x: number, y: number, on: number[] = []) => ({ axes: [x, y], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: on.includes(i) })) });
  it('手把死區與映射', () => {
    expect(padMask(pad(0.2, 0))).toBe(0); expect(padMask(pad(0.3, 0))).toBe(Btn.R); expect(padMask(pad(-0.7, 0.7))).toBe(Btn.L | Btn.D);
    expect(padMask(pad(0, 0, [12, 2, 1]))).toBe(Btn.U | Btn.LP | Btn.HK);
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
    const d = defaults(), a = assignKey(d.keys, 0, 'LP', 'KeyU'); expect([a[0].LP, a[0].HP]).toEqual(['KeyU', 'KeyG']); expect(d.keys[0].LP).toBe('KeyF');
    const b = assignKey(d.keys, 0, 'LP', 'KeyG'); expect([b[0].LP, b[0].HP]).toEqual(['KeyG', 'KeyF']);
    const c = assignKey(d.keys, 0, 'LP', 'KeyK'); expect([c[0].LP, c[1].LP]).toEqual(['KeyK', 'KeyF']); expect(assignKey(d.keys, 0, 'LP', 'KeyF')).toEqual(d.keys);
    for (const keys of [a, b, c]) expect(parseSettings(JSON.stringify({ ...d, keys })).keys).toEqual(keys);
  });
});

describe('必殺技素材與判定時間', () => {
  type Pack = { moves: Record<string, { name: string; command: string | null; phaseTicks: number[] | null }>; fx: { ticks: Record<string, number[]> }; animations: Record<string, { ticks: number }[]> };
  for (const c of PAINTED) it(`${c} 名稱、指令與三階段步數符合素材包，動畫步數等於出招時間`, () => {
    const pack = read<Pack>(`provide_data/Breakwater_Specials_PNG/${c}/specials.json`), m = merged(c), sp = read<SpecialsManifest>(`public/assets/specials/${c}.json`);
    for (const k of ['special1', 'special2', 'special3', 'super']) {
      const mv = CHARS[c].moves[`${c}_${k}`], q = pack.moves[k], a = m.anims[mv.id];
      // 天轟波依 Kenji_Super 的規格：第 16 步出掌、全長 44 步
      // 其餘五人依 Breakwater_Supers：起效步取自 supers.mjs，全長取自 timing.json
      const area = mv.area && AREA[mv.area], last = mv.area && read<Record<string, { frames: { at: number; ticks: number }[] }>>('provide_data/Breakwater_Supers/timing.json')[mv.area].frames.at(-1)!;
      const ticks = mv.projectile === 'nova' ? [16, 3, 25] : area && last ? [area.start, mv.active, last.at + last.ticks - area.start - mv.active] : q.phaseTicks;
      expect([mv.name, mv.command, [mv.startup, mv.active, mv.recovery]]).toEqual([mv.projectile ? { chi: '赤雷氣功波', nova: '赤雷・天轟波', thunder: '破浪拳・蒼雷穿波', tide: '回風架・碧潮輪', fan: '', quake: '' }[mv.projectile] : area ? area.name : q.name, q.command, ticks]);
      const sum = (ph: string): number => a.frames.filter((f) => f.phase === ph).reduce((n, f) => n + f.ticks, 0);
      expect(['s', 'a', 'r'].map(sum), mv.id).toEqual(ticks);
      // 多段招式每一段都要換一張圖；RIN 的迴天舞依素材包時間表，後兩段同為旋踢
      if (mv.hits.length > 1) expect(new Set(mv.hits.map((h) => frameAt(a, mv.startup + h.from - 1))).size).toBe(mv.id === 'rin_super' ? 3 : mv.hits.length);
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
    const src = read<Record<string, Record<string, Rec>>>('provide_data/1229/Breakwater_Signature_Throws/frames.json')[c], m = merged(c), page = m.textures.p1.length - 1;
    for (let i = 0; i < 6; i++) {
      const q = src[`throw-${i}`], f = m.anims[`throw-${i}`].frames[0].f; expect(q.nativeFacing).toBe('right');
      expect(m.rects[f].slice(2)).toEqual([q.width, q.height, page]); expect(m.pivots[f]).toEqual([q.pivotX, q.pivotY]);
      // 素材包以 0.33 畫既有動作，遊戲為 1/2.86；倍率同比換算後兩者等高
      expect(1 / m.pageScale![page]).toBeCloseTo((q.scale / 0.33) * (1 / m.pageScale![page - 1]), 3); expect(m.pageScale![page]).toBeGreaterThan(m.pageScale![page - 1]);
    }
  });
  for (const c of PAINTED) it(`${c} 動畫齊全且每招三階段皆有影格`, () => {
    const m = merged(c);
    for (const p of Object.values(m.textures).flat()) expect(existsSync(`public/assets/${p.includes('/') ? p : `fighters/${p}`}`), p).toBe(true);
    expect(m.pivots).toHaveLength(m.rects.length); for (const a of Object.values(m.anims)) for (const f of a.frames) expect(m.rects[f.f]).toBeDefined();
    for (const n of ['idle', 'walkF', 'walkB', 'crouch', 'guard', 'crouchGuard', 'guardHit', 'crouchGuardHit', 'land', 'dash', 'backdash', 'hitCrouch', 'jump', 'airhit', 'down', 'wakeup', 'win', 'hitHigh', 'hitLow']) expect(m.anims[n]).toBeDefined();
    expect(m.anims.idle.frames.map((f) => f.ticks)).toEqual(Array(8).fill(6));
    for (const mv of Object.values(CHARS[c].moves)) {
      const a = m.anims[mv.id]; expect(a, mv.id).toBeDefined();
      for (let t = 1; t <= mv.startup + mv.active + mv.recovery; t++) {
        const f = a.frames[attackFrame(a, mv.startup, mv.active, mv.recovery, t)];
        expect(f.phase, `${mv.id}@${t}`).toBe(t <= mv.startup ? 's' : t <= mv.startup + mv.active ? 'a' : 'r');
      }
    }
  });
});
