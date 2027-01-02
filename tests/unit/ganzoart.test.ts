import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GANZO_ARM_BOX, GANZO_CHAINS, GANZO_GRAB, GANZO_HEADS, GANZO_MOUTH, GANZO_SLAM, GANZO_SOCKETS } from '../../src/data/ganzohammer';
import { CHARS } from '../../src/data/moves';
import { attackFrame, poseOf } from '../../src/render/anim';
import type { SpecialsManifest } from '../../src/services/assets';
import { mergeSpecials } from '../../src/services/specials';
import { tideManifest, type TideMotion } from '../../src/services/tide';
import { Ring } from './kenjikit';

const read = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
type Sheet = SpecialsManifest & { ids: string[]; spare: string[]; fxBox: Record<string, number>; armBox: Record<string, number> };
const SP = read<Sheet>('public/assets/specials/ganzo.json'), M = mergeSpecials(tideManifest(read<TideMotion>('public/assets/tide/ganzo/motion.json')), SP), ALL = [...SP.ids, ...SP.arts!.ids!], off = M.rects.length - ALL.length;
/** WebP 檔頭的寬高（VP8X、VP8L、VP8） */
const size = (p: string): [number, number] => { const b = readFileSync(p), k = b.toString('latin1', 12, 16); return k === 'VP8X' ? [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)] : k === 'VP8L' ? [1 + (b.readUInt32LE(21) & 0x3fff), 1 + ((b.readUInt32LE(21) >> 14) & 0x3fff)] : [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; };
const phases = (id: string): [number, number, number] => { const n = (p: string): number => M.anims[id].frames.filter((f) => f.phase === p).length; return [n('s'), n('a'), n('r')]; };

describe('GANZO 素材包：32 組動作 288 格、8 組兵器 72 格、16 組特效 144 格', () => {
  it('504 格全部收錄，圖頁不超過 4096，兩種配色齊全', () => {
    expect(ALL).toHaveLength(288); expect(new Set(ALL).size).toBe(288); expect(new Set(ALL.map((id) => id.replace(/-\d+$/, ''))).size).toBe(32);
    for (const q of [SP, SP.arts!]) for (const p of Object.values(q.textures)) { const [w, h] = size(`public/assets/specials/${p}`); expect(Math.max(w, h)).toBeLessThanOrEqual(4096); for (const [x, y, rw, rh] of q.rects) { expect(x + rw).toBeLessThanOrEqual(w); expect(y + rh).toBeLessThanOrEqual(h); } }
    expect(Object.keys(SP.fxBox)).toHaveLength(16); expect(size('public/assets/specials/ganzo_forge.webp')).toEqual([9 * 290, 16 * 290]); expect(Object.keys(SP.armBox)).toHaveLength(8); expect(size('public/assets/specials/ganzo_hammer.webp')).toEqual([9 * 250, 8 * 250]);
    for (const c of Object.values(GANZO_SOCKETS)) expect(c).toHaveLength(9); expect(GANZO_ARM_BOX).toEqual(Object.values(SP.armBox)); expect(existsSync('public/assets/tide/ganzo/motion.json')).toBe(true);
  });
  it('每一格不是有動作播放，就是列在備用清單', () => { const used = new Set(Object.values(M.anims).flatMap((a) => a.frames.map((f) => ALL[f.f - off] ?? ''))); expect(ALL.filter((id) => !used.has(id)).sort()).toEqual([...SP.spare].sort()); });
  it('每一招都有動畫，實際步數下不會退回待機', () => { for (const m of Object.values(CHARS.ganzo.moves)) { const f = new Ring('rex', 200, { me: 'ganzo' }).a; f.state = 'attack'; f.move = m.id; for (let t = 1; t <= m.startup + m.active + m.recovery; t++) { f.moveT = t; expect(['idle', 'guard'], m.id).not.toContain(poseOf(f, M, 0).anim); } } });
  it('鎚頭、鎖鏈、口部、手與落地點的資料和畫面影格一一對應', () => {
    for (const m of Object.values(CHARS.ganzo.moves)) { const id = m.anim ?? m.id, want = phases(id);
      for (const track of [m.blade && GANZO_HEADS[m.blade], m.chain && GANZO_CHAINS[m.chain.track], GANZO_HEADS[id], GANZO_CHAINS[id], GANZO_MOUTH[id], GANZO_GRAB[id], GANZO_SLAM[id]]) if (track) expect([track.s.length, track.a.length, track.r.length], m.id).toEqual(want);
      if (ALL[M.anims[id].frames[0].f - off] && (m.blade || m.chain) && m.active > 0) for (let k = m.startup + 1; k <= m.startup + m.active; k++) expect(M.anims[id].frames[attackFrame(M.anims[id], m.startup, m.active, m.recovery, k)].phase, `${m.id} ${k}`).toBe('a'); }
  });
  it('每一格的鎚頭只有一處：畫在人物圖上，或由鎖鏈系統另外畫', () => {
    for (const m of Object.values(CHARS.ganzo.moves)) { const id = m.anim ?? m.id, h = GANZO_HEADS[id], c = GANZO_CHAINS[m.chain?.track ?? id]; if (!c) continue; for (const p of ['s', 'a', 'r'] as const) c[p].forEach((link, i) => expect(!!link && !!h?.[p][i], `${m.id} ${p}${i}`).toBe(false)); }
  });
  it('站姿起手與待機等高，相差不超過 12%', () => { const tall = (f: number): number => M.pivots[f][1] * M.scales![f], H = tall(M.anims.idle.frames[0].f); for (const id of ['5MP', '5MK', 'ganzo_s1_m', 'ganzo_s4_m']) { const m = CHARS.ganzo.moves[id]; expect(Math.abs(tall(M.anims[m.anim ?? id].frames[0].f) / H - 1), id).toBeLessThan(0.12); } });
});
