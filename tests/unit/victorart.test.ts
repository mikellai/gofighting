import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { moveOf } from '../../src/data/moves';
import { VICTOR_S2_FALL } from '../../src/data/victor';
import { attackFrame, poseOf } from '../../src/render/anim';
import type { FighterManifest, SpecialsManifest } from '../../src/services/assets';
import { mergeSpecials } from '../../src/services/specials';
import { VicRing } from './victorkit';

type Kit = { id: string; type: string; anchor: string; sourceFacing: string; frames: { w: number; h: number; pivotX: number; pivotY: number }[] };
const read = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
// 清單取自 provide_data/0101/VICTOR_Claude_Kit.zip 的 victor_manifest.json
const KIT = read<Kit[]>('tests/unit/fixtures/victor_manifest.json'), BODY = KIT.filter((q) => q.type === 'fighter'), SP = read<SpecialsManifest>('public/assets/specials/victor.json'), M = mergeSpecials(read<FighterManifest>('public/assets/fighters/victor.json'), SP);
const arts = SP.arts!, off = M.rects.length - arts.rects.length, idOf = (i: number): string => arts.ids![i - off] ?? '', V = ['l', 'm', 'h', 'ex'] as const;
const pic = (id: string, t: number): string => { const m = moveOf('victor', id), a = M.anims[m.anim ?? id]; return idOf(a.frames[attackFrame(a, m.startup, m.active, m.recovery, t)].f); };
const BIND: Record<string, string[]> = { stand_mp: ['5MP'], stand_mk: ['5MK'], crouch_mp: ['2MP'], crouch_mk: ['2MK'], jump_mp: ['jMP'], jump_mk: ['jMK'], S1: ['victor_s1_m'], S2: ['victor_s2_h'], S3: ['victor_s3'], S4: ['victor_s4p_m'], CH: ['victor_ch'], SP1: ['victor_sp1'], SP2: ['victor_sp2', 'victor_sp2_rush'], STRIKE: ['victor_strike'], KNEE: ['victor_knee'], REVERSE: ['victor_reverse'], AIR_THROW: ['victor_airthrow', 'victor_airthrow_hold'] };
const FIX: Record<string, number> = { 'S2-3': 1.1, 'S2-4': 1.1, 'S2-5': 1.05, 'S2-8': 1.05, 'SP2-2': 1.05, 'SP2-5': 1.06, 'SP2-8': 1.06 };

describe('VICTOR 素材包：17 組動作 153 格、7 組特效 63 格', () => {
  it('每一格都進圖集，圖頁不超過 4096，同組倍率一致', () => {
    expect([KIT.length, BODY.length]).toEqual([24, 17]); expect(KIT.every((q) => q.frames.length === 9 && q.sourceFacing === 'right')).toBe(true); expect(arts.ids).toHaveLength(153); expect(new Set(arts.ids).size).toBe(153);
    for (const p of [...Object.values(arts.textures), 'victor_sonic.webp']) expect(existsSync(`public/assets/specials/${p}`), p).toBe(true);
    for (const [x, y, w, h] of arts.rects) { expect(x + w).toBeLessThanOrEqual(4096); expect(y + h).toBeLessThanOrEqual(4096); }
    for (const q of BODY) { const k = q.frames.map((_, i) => arts.ids!.indexOf(`${q.id}-${i}`)); expect(k.every((n) => n >= 0), q.id).toBe(true); const r = k.map((n, i) => arts.rects[n][3] / q.frames[i].h / (FIX[`${q.id}-${i}`] ?? 1)); expect(Math.max(...r), q.id).toBeLessThan(1.05); }
    expect(new Set(arts.scales).size).toBe(1);
  });
  it('站立類動作的第一格與待機一樣高；定位點就是腳底', () => {
    const idle = M.anims.idle.frames[0].f, tall = M.pivots[idle][1] / 2.86;
    for (const id of ['stand_mp', 'stand_mk', 'S1', 'S3', 'S4', 'CH', 'SP1', 'SP2', 'STRIKE', 'KNEE', 'REVERSE']) { const n = arts.ids!.indexOf(`${id}-0`); expect(Math.abs(arts.pivots[n][1] / arts.scale - tall), id).toBeLessThan(13); expect(Math.abs(arts.rects[n][3] - arts.pivots[n][1]), id).toBeLessThan(6); }
  });
  it.each(Object.entries(BIND))('%s：九格都有對應動作播放', (id, list) => {
    const got = new Set(list.flatMap((m) => { const d = moveOf('victor', m); return d.rush ? d.rush.track.map((k) => idOf(M.anims[m].frames[k[1]].f)) : M.anims[d.anim ?? m].frames.map((f) => idOf(f.f)); }).filter((x) => x.startsWith(`${id}-`))); expect(got.size).toBe(9);
  });
  it('單招在實際步數下逐格播放，不跳過任何一格', () => {
    for (const id of ['5MP', '5MK', '2MP', '2MK', 'jMP', 'jMK', ...V.flatMap((v) => [`victor_s1_${v}`, `victor_s2_${v}`, `victor_s4p_${v}`]), 'victor_s3', 'victor_strike', 'victor_knee', 'victor_reverse', 'victor_sp1', 'victor_ch']) {
      const m = moveOf('victor', id), a = M.anims[m.anim ?? id], got = new Set<string>(), f = new VicRing('diego', 300).a; f.state = 'attack'; f.move = id;
      for (let z = m.freeze?.ticks ?? 0; z > 0; z--) { f.moveT = 1; got.add(idOf(a.frames[poseOf(f, M, 0, false, z).index].f)); }
      if (m.resume) f.sonic!.fuseT = m.startup + 1;
      for (let t = m.resume ? m.startup + 1 : 1; t <= m.startup + m.active + m.recovery; t++) { f.moveT = t; got.add(idOf(a.frames[poseOf(f, M, 0).index].f)); }
      expect(got.size, `${id} ${[...got]}`).toBe(9);
    }
  });
  it('關鍵姿勢落在生效步：第 7 格出彈、第 5 格成盾、翻月踢接地才換落地圖', () => {
    for (const v of V) {
      const s1 = moveOf('victor', `victor_s1_${v}`); expect([pic(s1.id, s1.startup), pic(s1.id, s1.startup + 1)]).toEqual(['S1-5', 'S1-6']);
      const s2 = moveOf('victor', `victor_s2_${v}`), land = s2.startup + s2.active + VICTOR_S2_FALL[v.toUpperCase() as 'L']; for (let t = s2.startup + 1; t <= s2.startup + s2.active; t++) expect(pic(s2.id, t)).toMatch(/S2-[345]/); expect(s2.lift!.to).toBe(land); expect([pic(s2.id, land), pic(s2.id, land + 1)]).toEqual(['S2-6', 'S2-7']);
    }
    const s3 = moveOf('victor', 'victor_s3'); expect([pic(s3.id, s3.startup), pic(s3.id, s3.startup + 1)]).toEqual(['S3-3', 'S3-4']);
    for (const [id, re] of [['5MP', /-4$/], ['5MK', /-5$/], ['2MP', /-[56]$/], ['2MK', /-4$/], ['jMP', /-[56]$/], ['jMK', /-5$/], ['victor_strike', /-4$/], ['victor_knee', /-[45]$/], ['victor_reverse', /-4$/]] as const) { const m = moveOf('victor', id); for (let t = m.startup + 1; t <= m.startup + m.active; t++) expect(pic(id, t)).toMatch(re); }
  });
  it('天空破滅閃：對手的受擊姿勢隨命中輪換，不會全程同一張', () => {
    for (const foe of ['diego', 'kenji'] as const) { const F = mergeSpecials(read<FighterManifest>(`public/assets/fighters/${foe}.json`), read<SpecialsManifest>(`public/assets/specials/${foe}.json`)), r = new VicRing(foe, 60, { meter: 300 }); r.use('victor_sp2').until((q) => q.a.move === 'victor_sp2_rush'); const got = new Set<string>(); while (r.a.move === 'victor_sp2_rush') { const p = poseOf(r.b, F, 0, false, 0, r.a); got.add(`${p.anim}:${p.index}`); r.tick(); } expect(got.size, `${foe} ${[...got]}`).toBeGreaterThanOrEqual(6); }
  });
});
