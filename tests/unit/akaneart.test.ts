import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AKANE_BLADES, AKANE_WRISTS, BIRD_POINTS } from '../../src/data/akaneblades';
import { CHARS } from '../../src/data/moves';
import { attackFrame, poseOf } from '../../src/render/anim';
import type { SpecialsManifest } from '../../src/services/assets';
import { mergeSpecials } from '../../src/services/specials';
import { tideManifest, type TideMotion } from '../../src/services/tide';
import { Ring } from './kenjikit';

const read = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
type Sheet = SpecialsManifest & { ids: string[]; spare: string[] | Record<string, string>; fxBox: Record<string, number> };
const SP = read<Sheet>('public/assets/specials/akane.json'), M = mergeSpecials(tideManifest(read<TideMotion>('public/assets/tide/akane/motion.json')), SP), ALL = [...SP.ids, ...SP.arts!.ids!], off = M.rects.length - ALL.length;
/** WebP 檔頭的寬高（VP8X、VP8L、VP8） */
const size = (p: string): [number, number] => { const b = readFileSync(p), k = b.toString('latin1', 12, 16); return k === 'VP8X' ? [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)] : k === 'VP8L' ? [1 + (b.readUInt32LE(21) & 0x3fff), 1 + ((b.readUInt32LE(21) >> 14) & 0x3fff)] : [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; };

describe('AKANE 素材包：30 組動作 270 格、14 組特效 126 格、12 組飛鷹 108 格', () => {
  it('504 格全部收錄，圖頁不超過 4096，兩種配色齊全', () => {
    expect(ALL).toHaveLength(270); expect(new Set(ALL).size).toBe(270); expect(Object.keys(SP.fxBox)).toHaveLength(14); expect(Object.keys(BIRD_POINTS)).toHaveLength(12); for (const c of Object.values(BIRD_POINTS)) expect(c).toHaveLength(9);
    for (const q of [SP, SP.arts!]) for (const p of Object.values(q.textures)) { const [w, h] = size(`public/assets/specials/${p}`); expect(Math.max(w, h)).toBeLessThanOrEqual(4096); for (const [x, y, rw, rh] of q.rects) { expect(x + rw).toBeLessThanOrEqual(w); expect(y + rh).toBeLessThanOrEqual(h); } }
    expect(size('public/assets/specials/akane_feather.webp')).toEqual([9 * 290, 14 * 290]); for (const p of ['p1', 'p2']) expect(size(`public/assets/specials/akane_hawk_${p}.webp`)).toEqual([9 * 336, 12 * 336]); expect(existsSync('public/assets/tide/akane/motion.json')).toBe(true);
  });
  it('每一格不是有動作播放，就是列在備用清單', () => { const used = new Set(Object.values(M.anims).flatMap((a) => a.frames.map((f) => ALL[f.f - off] ?? ''))); expect(ALL.filter((id) => !used.has(id)).sort()).toEqual((Array.isArray(SP.spare) ? [...SP.spare] : Object.keys(SP.spare)).sort()); });
  it('每一招都有動畫，實際步數下不會退回待機', () => { for (const m of Object.values(CHARS.akane.moves)) { const f = new Ring('rex', 200, { me: 'akane' }).a; f.state = 'attack'; f.move = m.id; for (let t = 1; t <= m.startup + m.active + m.recovery; t++) { f.moveT = t; expect(['idle', 'guard'], m.id).not.toContain(poseOf(f, M, 0).anim); } } });
  it('刀刃、手腕資料與畫面影格一一對應', () => {
    for (const m of Object.values(CHARS.akane.moves)) { const a = M.anims[m.anim ?? m.id], n = (p: string): number => a.frames.filter((f) => f.phase === p).length;
      const t = m.blade ? AKANE_BLADES[m.blade] : undefined; if (t) { expect([t.s.length, t.a.length, t.r.length], m.id).toEqual([n('s'), n('a'), n('r')]); for (let k = m.startup + 1; k <= m.startup + m.active; k++) expect(a.frames[attackFrame(a, m.startup, m.active, m.recovery, k)].phase).toBe('a'); }
      const w = AKANE_WRISTS[m.anim ?? m.id]; if (w && !m.rush) expect([w.s.length, w.a.length, w.r.length], m.id).toEqual([n('s'), n('a'), n('r')]); }
  });
  // 反斬的第一格刀尖高過頭頂，量不出身高，不列入
  it('站姿起手與待機等高，相差不超過 12%', () => { const tall = (f: number): number => M.pivots[f][1] * M.scales![f], H = tall(M.anims.idle.frames[0].f); for (const id of ['5MP', '5HP', 'akane_thrust', 'akane_butt', 'akane_s1_m', 'akane_s4_m']) { const m = CHARS.akane.moves[id]; expect(Math.abs(tall(M.anims[m.anim ?? id].frames[0].f) / H - 1), id).toBeLessThan(0.12); } });
});
