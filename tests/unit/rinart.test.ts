import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { moveOf } from '../../src/data/moves';
import { RIN_S4_FALL } from '../../src/data/rin';
import { STAGE_MARGIN } from '../../src/data/constants';
import { toMask } from '../../src/ai/cpu';
import { attackFrame, poseOf } from '../../src/render/anim';
import type { FighterManifest, SpecialsManifest } from '../../src/services/assets';
import { mergeSpecials } from '../../src/services/specials';
import { Ring } from './kenjikit';

type Kit = { id: string; anchor: string; sourceFacing: string; frames: { w: number; h: number; pivotX: number; pivotY: number }[] };
const read = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
// 清單取自 provide_data/1231_2/RIN_Claude_Kit_v2.zip 的 rin_manifest.json
const KIT = read<Kit[]>('tests/unit/fixtures/rin_manifest.json'), SP = read<SpecialsManifest>('public/assets/specials/rin.json'), M = mergeSpecials(read<FighterManifest>('public/assets/fighters/rin.json'), SP);
const arts = SP.arts!, off = M.rects.length - arts.rects.length - SP.hits!.rects.length, idOf = (i: number): string => arts.ids![i - off] ?? '';
const seen = (anim: string): string[] => M.anims[anim].frames.map((f) => idOf(f.f)), all4 = (k: string): string[] => ['l', 'm', 'h', 'ex'].map((v) => `rin_${k}_${v}`);
/** 清單 ID → 遊戲動作；亂舞另外借用連環腿與昇月踢的姿勢 */
const BIND: Record<string, string[]> = { stand_mp: ['5MP'], stand_mk: ['5MK'], crouch_mp: ['2MP'], crouch_mk: ['2MK'], jump_mp: ['jMP'], jump_mk: ['jMK'], S1: ['rin_s1'], S2: all4('s2'), S3: all4('s3'), S4: all4('s4'), SP1: ['rin_sp1'], SP2: ['rin_sp2'], CH: ['rin_ch'], STOMP: ['rin_stomp'], WALL: ['wall'], AXE: ['rin_axe'] };

describe('RIN 素材包：16 組 144 格', () => {
  it('每一格都進圖集；原圖向左，鏡像後定位點對得上取圖框', () => {
    expect(KIT).toHaveLength(16); expect(arts.ids).toHaveLength(144); expect(new Set(arts.ids).size).toBe(144);
    for (const p of [...Object.values(arts.textures), 'rin_moon.webp']) expect(existsSync(`public/assets/specials/${p}`), p).toBe(true);
    for (const q of KIT) { expect([q.sourceFacing, q.frames.length]).toEqual(['left', 9]); q.frames.forEach((f, i) => {
      const k = arts.ids!.indexOf(`${q.id}-${i}`), [, , w, h] = arts.rects[k], [px, py] = arts.pivots[k], mx = f.w - f.pivotX; expect(k, q.id).toBeGreaterThanOrEqual(0);
      expect(w).toBeGreaterThan(f.w * 0.3); expect(w).toBeLessThanOrEqual(f.w); expect(h).toBeLessThanOrEqual(f.h); expect(mx - px).toBeGreaterThanOrEqual(0); expect(mx - px).toBeLessThanOrEqual(f.w - w);
      if (q.anchor !== 'air') { expect(f.pivotY - py).toBeGreaterThanOrEqual(0); expect(f.pivotY - py).toBeLessThanOrEqual(f.h - h); }
    }); }
  });
  it.each(Object.entries(BIND))('%s：九格都有對應動作播放，沒有串圖', (id, list) => {
    const all = list.flatMap(seen); expect(all.every((x) => x.startsWith(`${id}-`))).toBe(true);
    // 亂舞的踢擊與鳳凰姿勢在命中後的演出播放
    const got = new Set(id === 'SP2' ? [...all, ...moveOf('rin', 'rin_sp2_rush').rush!.track.map((k) => seen('rin_sp2_rush')[k[1]]).filter((x) => x.startsWith('SP2'))] : all); expect(got.size).toBe(9);
  });
  it('每招在實際步數下逐格播放，不跳過任何一格', () => {
    for (const id of ['5MP', '5MK', '2MP', '2MK', 'jMP', 'jMK', ...['s1', 's2', 's3', 's4'].flatMap(all4), 'rin_ch', 'rin_stomp', 'rin_axe', 'rin_sp1']) {
      const m = moveOf('rin', id), a = M.anims[m.anim ?? id], got = new Set<string>(), f = new Ring('rex', 300, { me: 'rin' }).a; f.state = 'attack'; f.move = id;
      for (let z = m.freeze?.ticks ?? 0; z > 0; z--) { f.moveT = 1; got.add(idOf(a.frames[poseOf(f, M, 0, false, z).index].f)); }
      for (let t = 1; t <= m.startup + m.active + m.recovery; t++) { f.moveT = t; got.add(idOf(a.frames[poseOf(f, M, 0).index].f)); }
      expect(got.size, `${id} ${[...got]}`).toBe(/_s2_l/.test(id) ? 9 : 9);
    }
  });
  const pic = (id: string, t: number): string => { const m = moveOf('rin', id); return idOf(M.anims[m.anim ?? id].frames[attackFrame(M.anims[m.anim ?? id], m.startup, m.active, m.recovery, t)].f); };
  it('關鍵姿勢落在對應的判定步', () => {
    for (const id of ['5MP', '5MK', '2MP', '2MK', 'jMP', 'jMK']) { const m = moveOf('rin', id); for (let t = m.startup + 1; t <= m.startup + m.active; t++) expect(pic(id, t)).toMatch(/-4$/); }
    // 連環腿：每一段的第一步都已伸腿，末段為高踢；氣彈離手才換到第 7 張
    for (const id of all4('s2')) { const m = moveOf('rin', id); m.hits.forEach((h, i) => expect(pic(id, m.startup + h.from), `${id} ${i}`).toMatch(i === m.hits.length - 1 ? /-6$/ : [/-2$/, /-4$/, /-6$/][i % 3])); }
    for (const id of all4('s1')) { const m = moveOf('rin', id); expect([pic(id, m.startup), pic(id, m.startup + 1)]).toEqual(['S1-5', 'S1-6']); }
    for (const id of all4('s3')) { const m = moveOf('rin', id); expect(['S3-3', 'S3-4', 'S3-5']).toContain(pic(id, m.startup + 1)); }
    // 昇月踢：還在空中時不播落地姿勢，接地那一步才換第 8 張
    for (const v of ['l', 'm', 'h', 'ex'] as const) { const id = `rin_s4_${v}`, m = moveOf('rin', id), land = m.startup + m.active + RIN_S4_FALL[v.toUpperCase() as 'L']; expect(m.lift!.to).toBe(land); expect([pic(id, land), pic(id, land + 1)]).toEqual(['S4-6', 'S4-7']); }
    const x = moveOf('rin', 'rin_axe'); expect([pic('rin_axe', x.startup), pic('rin_axe', x.startup + 1)]).toEqual(['AXE-4', 'AXE-5']); expect(pic('rin_stomp', moveOf('rin', 'rin_stomp').startup + 1)).toBe('STOMP-4');
    const p = moveOf('rin', 'rin_sp1'), beats = p.hits.map((h) => pic('rin_sp1', p.startup + h.from)); expect(beats[0]).toBe('SP1-3'); expect(beats.at(-1)).toBe('SP1-6'); expect(beats.filter((b) => b === 'SP1-5').length).toBeGreaterThan(3);
  });
  it('月影步每格步數為 1,1,2,2,3,2,2,1,1', () => { const n = Array<number>(9).fill(0); for (let t = 1; t <= 15; t++) n[+pic('rin_ch', t).slice(3)]++; expect(n).toEqual([1, 1, 2, 2, 3, 2, 2, 1, 1]); });
  it('三角跳躍：貼牆播前四格，蹬出後才播第 5 格；左右牆的面向相反', () => {
    const r = new Ring('rex', 200, { me: 'rin' }); r.a.x = STAGE_MARGIN + 4; r.b.x = 260; r.wait(1, toMask({ dir: 7 }, 1)); r.until((q) => q.a.y < -50).wait(1, toMask({ dir: 9 }, 1));
    const got: string[] = []; for (let i = 0; i < 34; i++) { const p = poseOf(r.a, M, 0), x = r.a.x, id = p.anim === 'wall' ? idOf(M.anims.wall.frames[p.index].f) : ''; if (id && got.at(-1) !== id) got.push(id); if (id && +id.slice(5) < 4) expect(x).toBeLessThan(STAGE_MARGIN + 5); r.wait(1); }
    expect(got).toEqual(Array.from({ length: 9 }, (_, i) => `WALL-${i}`));
  });
});
