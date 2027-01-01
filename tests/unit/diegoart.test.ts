import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DIEGO_S3_FALL } from '../../src/data/diego';
import { moveOf } from '../../src/data/moves';
import { attackFrame, poseOf } from '../../src/render/anim';
import type { FighterManifest, SpecialsManifest } from '../../src/services/assets';
import { mergeSpecials } from '../../src/services/specials';
import { DiegoRing } from './diegokit';

type Kit = { id: string; type: string; sourceFacing: string; frames: { w: number; h: number; pivotX: number; pivotY: number; anchor: string }[] };
const read = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
// 清單取自 provide_data/DIEGO_Claude_Kit.zip 的 diego_manifest.json
const KIT = read<Kit[]>('tests/unit/fixtures/diego_manifest.json'), BODY = KIT.filter((q) => q.type === 'fighter'), SP = read<SpecialsManifest>('public/assets/specials/diego.json'), M = mergeSpecials(read<FighterManifest>('public/assets/fighters/diego.json'), SP);
const arts = SP.arts!, off = M.rects.length - arts.rects.length, idOf = (i: number): string => arts.ids![i - off] ?? '', V = ['l', 'm', 'h', 'ex'] as const;
const pic = (id: string, t: number): string => { const m = moveOf('diego', id), a = M.anims[m.anim ?? id]; return idOf(a.frames[attackFrame(a, m.startup, m.active, m.recovery, t)].f); };
const BIND: Record<string, string[]> = { stand_mp: ['5MP'], stand_mk: ['5MK'], stand_lk: ['5LK'], stand_hk: ['5HK'], crouch_mp: ['2MP'], crouch_mk: ['2MK'], crouch_lk: ['2LK'], crouch_hk: ['2HK'], jump_mp: ['jMP'], jump_mk: ['jMK'], jump_lk: ['jLK'], jump_hk: ['jHK'], S1: ['diego_s1_m'], S2: ['diego_s2_m'], S3: ['diego_s3_h'], S4: ['diego_s4_m'], S5: ['diego_s5_3'], CH: ['diego_ch'], SP1: ['diego_sp1'], SP2: ['diego_sp2', 'diego_sp2_rush'], CMD1: ['diego_step'], CMD2: ['diego_drop'], CMD3: ['diego_counter'] };

describe('DIEGO 素材包：23 組動作 207 格、7 組特效 63 格', () => {
  it('每一格都進圖集，圖頁不超過 4096，同組倍率一致', () => {
    expect([KIT.length, BODY.length, KIT.reduce((n, q) => n + q.frames.length, 0)]).toEqual([30, 23, 270]); expect(KIT.every((q) => q.frames.length === 9 && q.sourceFacing === 'right')).toBe(true); expect(arts.ids).toHaveLength(207); expect(new Set(arts.ids).size).toBe(207);
    for (const p of [...Object.values(arts.textures), 'diego_impact.webp']) expect(existsSync(`public/assets/specials/${p}`), p).toBe(true);
    for (const [x, y, w, h] of arts.rects) { expect(x + w).toBeLessThanOrEqual(4096); expect(y + h).toBeLessThanOrEqual(4096); }
  });
  it('站立類動作的第一格與最後一格和待機一樣高；地面格的定位點就是腳底', () => {
    const idle = M.anims.idle.frames[0].f, tall = M.pivots[idle][1] / 2.86;
    for (const id of ['stand_mp', 'stand_mk', 'stand_lk', 'stand_hk', 'S1', 'S2', 'S3', 'S4', 'S5', 'CH', 'SP1', 'SP2', 'CMD1', 'CMD2', 'CMD3']) for (const k of [0, 8]) { if (id === 'SP2' && k) continue; const n = arts.ids!.indexOf(`${id}-${k}`); expect(Math.abs(arts.pivots[n][1] / arts.scale - tall), `${id}-${k}`).toBeLessThan(12); expect(Math.abs(arts.rects[n][3] - arts.pivots[n][1]), id).toBeLessThan(6); }
  });
  it.each(Object.entries(BIND))('%s：九格都有對應動作播放', (id, list) => {
    const got = new Set(list.flatMap((m) => { const d = moveOf('diego', m); return d.rush ? d.rush.track.map((k) => idOf(M.anims[m].frames[k[1]].f)) : M.anims[d.anim ?? m].frames.map((f) => idOf(f.f)); }).filter((x) => x.startsWith(`${id}-`))); expect(got.size).toBe(9);
  });
  it('單招在實際步數下逐格播放，不跳過任何一格', () => {
    for (const id of Object.values(BIND).flat().filter((x) => !x.startsWith('diego_sp2')).concat(V.flatMap((v) => ['s1', 's2', 's3', 's4'].map((s) => `diego_${s}_${v}`)), [1, 2, 4].map((n) => `diego_s5_${n}`))) {
      const m = moveOf('diego', id), a = M.anims[m.anim ?? id], got = new Set<string>(), f = new DiegoRing('nagi', 300).a; f.state = 'attack'; f.move = id;
      for (let z = m.freeze?.ticks ?? 0; z > 0; z--) { f.moveT = 1; got.add(idOf(a.frames[poseOf(f, M, 0, false, z).index].f)); }
      for (let t = 1; t <= m.startup + m.active + m.recovery; t++) { f.moveT = t; got.add(idOf(a.frames[poseOf(f, M, 0).index].f)); }
      expect(got.size, `${id} ${[...got]}`).toBe(9);
    }
  });
  it('關鍵姿勢落在生效步：拳頭伸直才有判定，上勾拳接地才換落地圖', () => {
    for (const v of V) {
      const s3 = moveOf('diego', `diego_s3_${v}`), land = s3.startup + s3.active + DIEGO_S3_FALL[v.toUpperCase() as 'L']; for (let t = s3.startup + 1; t <= s3.startup + s3.active; t++) expect(pic(s3.id, t)).toMatch(/S3-[45]/); expect(s3.lift!.to).toBe(land); expect([pic(s3.id, land), pic(s3.id, land + 1)]).toEqual(['S3-6', 'S3-7']);
      for (const [s, re] of [['s1', /S1-[45]/], ['s2', /S2-[45]/], ['s4', /S4-[56]/]] as const) { const m = moveOf('diego', `diego_${s}_${v}`); for (let t = m.startup + 1; t <= m.startup + m.active; t++) expect(pic(m.id, t)).toMatch(re); }
      const s4 = moveOf('diego', `diego_s4_${v}`); expect(s4.shotproof!.to).toBeLessThanOrEqual(s4.startup);
    }
    for (const b of ['MP', 'LK', 'MK', 'HK']) for (const p of ['5', '2', 'j']) { const m = moveOf('diego', p + b); for (let t = m.startup + 1; t <= m.startup + m.active; t++) expect(pic(m.id, t), m.id).toMatch(/-[345]$/); }
  });
  it('拳王終極審判：對手的受擊姿勢隨命中輪換，不會全程同一張', () => {
    for (const foe of ['kenji', 'luna', 'diego'] as const) { const F = mergeSpecials(read<FighterManifest>(`public/assets/fighters/${foe}.json`), read<SpecialsManifest>(`public/assets/specials/${foe}.json`)), r = new DiegoRing(foe, 60, { meter: 300 }); r.use('diego_sp2').until((q) => q.a.move === 'diego_sp2_rush'); const got = new Set<string>(); while (r.a.move === 'diego_sp2_rush') { const p = poseOf(r.b, F, 0, false, 0, r.a); got.add(`${p.anim}:${p.index}`); r.tick(); } expect(got.size, `${foe} ${[...got]}`).toBeGreaterThanOrEqual(4); }
  });
});
