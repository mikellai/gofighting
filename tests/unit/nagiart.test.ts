import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHARS } from '../../src/data/moves';
import { NAGI_BLADES } from '../../src/data/nagiblades';
import { attackFrame, poseOf } from '../../src/render/anim';
import type { SpecialsManifest } from '../../src/services/assets';
import { mergeSpecials } from '../../src/services/specials';
import { tideManifest, type TideMotion } from '../../src/services/tide';
import { Ring } from './kenjikit';

interface Frame { w: number; h: number; pivotX: number; pivotY: number; anchor?: string; bladeVisible?: boolean }
interface Kit { id: string; type: string; frames: Frame[] }
const read = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
// 清單取自 provide_data/0101/NAGI_Claude_Kit.zip 的 nagi_manifest.json
const RAW = read<Kit[] | { animations: Kit[] }>('tests/unit/fixtures/nagi_manifest.json'), KIT = Array.isArray(RAW) ? RAW : RAW.animations;
type Sheet = SpecialsManifest & { ids: string[]; spare: string[] | Record<string, string>; fxBox: Record<string, number> };
const SP = read<Sheet>('public/assets/specials/nagi.json'), M = mergeSpecials(tideManifest(read<TideMotion>('public/assets/tide/nagi/motion.json')), SP), ALL = [...SP.ids, ...SP.arts!.ids!], off = M.rects.length - ALL.length, IDS = ALL.filter((id) => !id.startsWith('idle')), idOf = (f: number): string => ALL[f - off] ?? '';
const BODY = KIT.filter((q) => q.frames.some((f) => 'bladeVisible' in f));

describe('NAGI 素材包：26 組動作 234 格、11 組特效 99 格', () => {
  it('333 格全部收錄，圖頁不超過 4096，檔案齊全', () => {
    expect([KIT.length, BODY.length, KIT.reduce((n, q) => n + q.frames.length, 0)]).toEqual([37, 26, 333]); expect(IDS).toHaveLength(234); expect(new Set(IDS).size).toBe(234); expect(Object.keys(SP.fxBox)).toHaveLength(11);
    for (const q of [SP, SP.arts!]) { for (const p of Object.values(q.textures)) expect(existsSync(`public/assets/specials/${p}`), p).toBe(true); for (const [x, y, w, h] of q.rects) { expect(x + w).toBeLessThanOrEqual(4096); expect(y + h).toBeLessThanOrEqual(4096); } } expect(existsSync('public/assets/specials/nagi_tide.webp')).toBe(true);
  });
  it('每一格不是有動作播放，就是列在備用清單並註明原因', () => {
    const used = new Set(Object.values(M.anims).flatMap((a) => a.frames.map((f) => idOf(f.f)))); expect(IDS.filter((id) => !used.has(id)).sort()).toEqual((Array.isArray(SP.spare) ? [...SP.spare] : Object.keys(SP.spare)).sort());
  });
  it('每一招都有動畫，實際步數下不會退回待機', () => {
    for (const m of Object.values(CHARS.nagi.moves)) { const f = new Ring('rex', 200, { me: 'nagi' }).a; f.state = 'attack'; f.move = m.id; for (let t = 1; t <= m.startup + m.active + m.recovery; t++) { f.moveT = t; expect(['idle', 'guard'], m.id).not.toContain(poseOf(f, M, 0).anim); } }
  });
  it('有效斬擊的每一步：畫面影格數與刀刃資料一一對應', () => {
    for (const m of Object.values(CHARS.nagi.moves)) if (m.blade && NAGI_BLADES[m.blade]) { const a = M.anims[m.anim ?? m.id], n = (p: string): number => a.frames.filter((f) => f.phase === p).length, t = NAGI_BLADES[m.blade]; expect([t.s.length, t.a.length, t.r.length], m.id).toEqual([n('s'), n('a'), n('r')]); expect(t.a.every((b) => b !== null), m.id).toBe(true); for (let k = m.startup + 1; k <= m.startup + m.active; k++) expect(a.frames[attackFrame(a, m.startup, m.active, m.recovery, k)].phase).toBe('a'); }
  });
  it('地面動作的腳底與待機對齊，站高和待機相近', () => {
    const H = M.pivots[M.anims.idle.frames[0].f][1] * M.scales![M.anims.idle.frames[0].f]; for (const id of ['stand_mp', 'stand_hp', 'S6', 'CH', 'SP1']) { const i = ALL.indexOf(`${id}-8`); expect(i, id).toBeGreaterThanOrEqual(0); const h = M.pivots[i + off][1] * M.scales![i + off]; expect(h / H, id).toBeGreaterThan(0.8); expect(h / H, id).toBeLessThan(1.25); }
  });
  it('待機各格是同一張圖：尺寸、倍率與定位點相同，站著時不會忽大忽小', () => {
    const q = M.anims.idle.frames.map(({ f }) => ({ size: M.rects[f].slice(2, 4), scale: M.scales![f], pivot: M.pivots[f] })); expect(new Set(M.anims.idle.frames.map((f) => f.f)).size).toBe(3); for (const x of q) expect(x).toEqual(q[0]);
    expect(M.anims.walkF.frames[0].f).toBe(Object.keys(read<TideMotion>('public/assets/tide/nagi/motion.json').frames).indexOf('breathe'));
  });
  it('站姿起手與待機等高，相差不超過 10%', () => {
    const tall = (f: number): number => M.pivots[f][1] * M.scales![f], H = tall(M.anims.idle.frames[0].f);
    for (const id of ['stand_mp', 'stand_mk', 'stand_hp', 'CMD1', 'CMD3', 'CMD4', 'S1', 'S2', 'S4', 'S6', 'CH', 'SP1', 'SP2_A']) expect(Math.abs(tall(ALL.indexOf(`${id}-0`) + off) / H - 1), id).toBeLessThan(0.1);
  });
});
