import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LUNA_S2_FALL } from '../../src/data/luna';
import { moveOf } from '../../src/data/moves';
import { attackFrame, poseOf } from '../../src/render/anim';
import type { FighterManifest, SpecialsManifest } from '../../src/services/assets';
import { mergeSpecials } from '../../src/services/specials';
import { LunaRing } from './lunakit';

type Kit = { id: string; type: string; sourceFacing: string; frames: { w: number; h: number; pivotX: number; pivotY: number; anchor: string }[] };
const read = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
// 清單取自 provide_data/0101/LUNA_Claude_Kit.zip 的 luna_manifest.json
const KIT = read<Kit[]>('tests/unit/fixtures/luna_manifest.json'), BODY = KIT.filter((q) => q.type === 'fighter'), SP = read<SpecialsManifest>('public/assets/specials/luna.json'), M = mergeSpecials(read<FighterManifest>('public/assets/fighters/luna.json'), SP);
const arts = SP.arts!, off = M.rects.length - arts.rects.length, idOf = (i: number): string => arts.ids![i - off] ?? '', V = ['l', 'm', 'h', 'ex'] as const;
const pic = (id: string, t: number): string => { const m = moveOf('luna', id), a = M.anims[m.anim ?? id]; return idOf(a.frames[attackFrame(a, m.startup, m.active, m.recovery, t)].f); };
const BIND: Record<string, string[]> = { stand_mp: ['5MP'], stand_mk: ['5MK'], crouch_mp: ['2MP'], crouch_mk: ['2MK'], jump_mp: ['jMP'], jump_mk: ['jMK'], S1: ['luna_s1_m'], S2: ['luna_s2_h'], S3: ['luna_s3_m'], S4: ['luna_s4_m', 'luna_s4l_m'], S5: ['luna_s5_m'], S5_A: ['luna_s5a', 'luna_s5a_land'], S5_B: ['luna_s5b', 'luna_s5b_slide'], S5_C: ['luna_s5c', 'luna_s5c_hold'], CH: ['luna_ch'], SP1: ['luna_sp1'], SP2: ['luna_sp2', 'luna_sp2_rush'], CMD1: ['luna_elbow'], CMD2: ['luna_backfist'], CMD3: ['luna_knee'] };
const FIX: Record<string, number> = { 'S4-7': 1.05, 'S4-8': 1.07, 'S5-0': 1.04, 'S5_B-7': 1.05, 'S5_B-8': 1.13, 'S5_C-7': 1.05, 'S5_C-8': 1.1, 'S2-4': 1.07, 'S2-5': 1.06, 'CMD3-5': 1.07 };

describe('LUNA 素材包：20 組動作 180 格、7 組特效 63 格', () => {
  it('每一格都進圖集，圖頁不超過 4096，同組倍率一致', () => {
    expect([KIT.length, BODY.length, KIT.reduce((n, q) => n + q.frames.length, 0)]).toEqual([27, 20, 243]); expect(KIT.every((q) => q.frames.length === 9 && q.sourceFacing === 'right')).toBe(true); expect(arts.ids).toHaveLength(180); expect(new Set(arts.ids).size).toBe(180);
    for (const p of [...Object.values(arts.textures), 'luna_moonlight.webp']) expect(existsSync(`public/assets/specials/${p}`), p).toBe(true);
    for (const [x, y, w, h] of arts.rects) { expect(x + w).toBeLessThanOrEqual(4096); expect(y + h).toBeLessThanOrEqual(4096); }
    for (const q of BODY) { const r = q.frames.map((f, i) => { const n = arts.ids!.indexOf(`${q.id}-${i}`); expect(n).toBeGreaterThanOrEqual(0); return arts.rects[n][3] / f.h / (FIX[`${q.id}-${i}`] ?? 1); }); expect(Math.max(...r) / Math.min(...r), q.id).toBeLessThan(1.06); }
  });
  it('站立類動作的第一格與待機一樣高；地面格的定位點就是腳底', () => {
    const idle = M.anims.idle.frames[0].f, tall = M.pivots[idle][1] / 2.86;
    for (const id of ['stand_mp', 'stand_mk', 'S1', 'S2', 'S3', 'S5', 'CH', 'SP1', 'SP2', 'CMD1', 'CMD2', 'CMD3']) { const n = arts.ids!.indexOf(`${id}-0`); expect(Math.abs(arts.pivots[n][1] / arts.scale - tall), id).toBeLessThan(9); expect(Math.abs(arts.rects[n][3] - arts.pivots[n][1]), id).toBeLessThan(6); }
    for (const id of ['S1', 'S2', 'S3', 'S4', 'S5_A', 'S5_B', 'S5_C', 'CH', 'SP1', 'CMD1', 'CMD2', 'CMD3']) { const n = arts.ids!.indexOf(`${id}-8`); expect(Math.abs(arts.pivots[n][1] / arts.scale - tall), id).toBeLessThan(9); }
  });
  it.each(Object.entries(BIND))('%s：九格都有對應動作播放', (id, list) => {
    const got = new Set(list.flatMap((m) => { const d = moveOf('luna', m); return d.rush ? d.rush.track.map((k) => idOf(M.anims[m].frames[k[1]].f)) : M.anims[d.anim ?? m].frames.map((f) => idOf(f.f)); }).filter((x) => x.startsWith(`${id}-`))); expect(got.size).toBe(9);
  });
  it('單招在實際步數下逐格播放，不跳過任何一格', () => {
    for (const id of ['5MP', '5MK', '2MP', '2MK', 'jMP', 'jMK', ...V.flatMap((v) => [`luna_s1_${v}`, `luna_s2_${v}`, `luna_s3_${v}`, `luna_s5_${v}`]), 'luna_elbow', 'luna_backfist', 'luna_knee', 'luna_sp1', 'luna_ch']) {
      const m = moveOf('luna', id), a = M.anims[m.anim ?? id], got = new Set<string>(), f = new LunaRing('diego', 300).a; f.state = 'attack'; f.move = id;
      for (let z = m.freeze?.ticks ?? 0; z > 0; z--) { f.moveT = 1; got.add(idOf(a.frames[poseOf(f, M, 0, false, z).index].f)); }
      for (let t = 1; t <= m.startup + m.active + m.recovery; t++) { f.moveT = t; got.add(idOf(a.frames[poseOf(f, M, 0).index].f)); }
      expect(got.size, `${id} ${[...got]}`).toBe(9);
    }
  });
  it('關鍵姿勢落在生效步：踢直、出拳、升龍接地才換落地圖', () => {
    for (const v of V) {
      const s2 = moveOf('luna', `luna_s2_${v}`), land = s2.startup + s2.active + LUNA_S2_FALL[v.toUpperCase() as 'L']; for (let t = s2.startup + 1; t <= s2.startup + s2.active; t++) expect(pic(s2.id, t)).toMatch(/S2-[345]/); expect(s2.lift!.to).toBe(land); expect([pic(s2.id, land), pic(s2.id, land + 1)]).toEqual(['S2-6', 'S2-7']);
      const s3 = moveOf('luna', `luna_s3_${v}`); for (let t = s3.startup + 1; t <= s3.startup + 4; t++) expect(pic(s3.id, t)).toMatch(/S3-[45]/); expect(s3.shotproof!.to).toBeLessThanOrEqual(s3.startup);
      const s1 = moveOf('luna', `luna_s1_${v}`); for (let t = s1.startup + 1; t <= s1.startup + s1.active; t++) expect(pic(s1.id, t)).toMatch(/S1-[345]/);
    }
    for (const [id, re] of [['5MP', /-4$/], ['5MK', /-4$/], ['2MP', /-4$/], ['2MK', /-4$/], ['jMP', /-[45]$/], ['jMK', /-[45]$/], ['luna_elbow', /-[45]$/], ['luna_backfist', /-[45]$/], ['luna_knee', /-[45]$/]] as const) { const m = moveOf('luna', id); for (let t = m.startup + 1; t <= m.startup + m.active; t++) expect(pic(id, t)).toMatch(re); }
  });
  it('空襲與俯衝的落地銜接：畫面上身體最低處不會瞬移', () => {
    const low = (r: LunaRing): number => { const p = poseOf(r.a, M, 0), i = M.anims[p.anim].frames[p.index].f, k = i - off; return k < 0 ? r.a.y : r.a.y + (arts.rects[k][3] - arts.pivots[k][1]) / arts.scale; };
    const scan = (r: LunaRing): void => { let was = low(r); for (let i = 0; i < 120; i++) { r.tick(); if (r.s.hitstop > 0) continue; const y = low(r); expect(Math.abs(y - was), `${r.a.move ?? r.a.state}@${r.a.moveT}`).toBeLessThan(40); expect(y).toBeLessThan(8); was = y; } };
    for (const b of ['kick', 'low', 'grab', null] as const) scan(new LunaRing('diego', 420).free0().raid(b)); for (const v of V) scan(new LunaRing('diego', 420, { meter: 300 }).free0().dive(v));
  });
  it('緋月破曉：對手的受擊姿勢隨命中輪換，不會全程同一張', () => {
    for (const foe of ['diego', 'kenji', 'luna'] as const) { const F = mergeSpecials(read<FighterManifest>(`public/assets/fighters/${foe}.json`), read<SpecialsManifest>(`public/assets/specials/${foe}.json`)), r = new LunaRing(foe, 60, { meter: 300 }); r.use('luna_sp2').until((q) => q.a.move === 'luna_sp2_rush'); const got = new Set<string>(); while (r.a.move === 'luna_sp2_rush') { const p = poseOf(r.b, F, 0, false, 0, r.a); got.add(`${p.anim}:${p.index}`); r.tick(); } expect(got.size, `${foe} ${[...got]}`).toBeGreaterThanOrEqual(6); }
  });
});
