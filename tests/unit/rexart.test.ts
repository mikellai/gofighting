import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { moveOf } from '../../src/data/moves';
import { REX_S2_FALL } from '../../src/data/rex';
import { attackFrame, poseOf } from '../../src/render/anim';
import type { FighterManifest, SpecialsManifest } from '../../src/services/assets';
import { mergeSpecials } from '../../src/services/specials';
import { RexRing } from './rexkit';

type Kit = { id: string; anchor: string; sourceFacing: string; frames: { w: number; h: number; pivotX: number; pivotY: number }[] };
const read = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
// 清單取自 provide_data/0101/REX_Claude_Kit.zip 的 rex_manifest.json
const KIT = read<Kit[]>('tests/unit/fixtures/rex_manifest.json'), SP = read<SpecialsManifest>('public/assets/specials/rex.json'), M = mergeSpecials(read<FighterManifest>('public/assets/fighters/rex.json'), SP);
const arts = SP.arts!, off = M.rects.length - arts.rects.length, idOf = (i: number): string => arts.ids![i - off] ?? '', V = ['l', 'm', 'h', 'ex'] as const;
const pic = (id: string, t: number): string => { const m = moveOf('rex', id), a = M.anims[m.anim ?? id]; return idOf(a.frames[attackFrame(a, m.startup, m.active, m.recovery, t)].f); };
const BIND: Record<string, string[]> = { stand_mp: ['5MP'], stand_mk: ['5MK'], crouch_mp: ['2MP'], crouch_mk: ['2MK'], jump_mp: ['jMP'], jump_mk: ['jMK'], S1: ['rex_s1_m'], S2: ['rex_s2_h'], S3: ['rex_s3_h'], S4: ['rex_s4_m'], S5: ['rex_s5_m'], S5_LK: ['rex_s5_lk'], S5_MK: ['rex_s5_mk'], S5_HK: ['rex_s5_hk'], CH: ['rex_ch', 'rex_ch_stop'], CH_P: ['rex_ch_p'], CH_MK: ['rex_ch_mk'], CH_HK: ['rex_ch_hk'], SP1: ['rex_sp1'], SP2: ['rex_sp2', 'rex_sp2_rush'] };

const FIX: Record<string, number> = { 'SP1-3': 1.13, 'SP1-5': 1.04, 'SP1-6': 1.2, 'SP1-7': 1.04 };
describe('REX 素材包：20 組 180 格', () => {
  it('每一格都進圖集，圖頁不超過 4096，定位點與清單一致', () => {
    expect(KIT).toHaveLength(20); expect(arts.ids).toHaveLength(180); expect(new Set(arts.ids).size).toBe(180); expect(SP.hits).toBeUndefined();
    for (const p of [...Object.values(arts.textures), 'rex_flame.webp']) expect(existsSync(`public/assets/specials/${p}`), p).toBe(true);
    for (const [x, y, w, h] of arts.rects) { expect(x + w).toBeLessThanOrEqual(4096); expect(y + h).toBeLessThanOrEqual(4096); }
    for (const q of KIT) {
      expect([q.sourceFacing, q.frames.length]).toEqual(['right', 9]);
      // 同一組共用一個縮放倍率；原圖畫得較小的格另有放大（rex6.py 的 FIX），除去後不得超過原尺寸
      const k = q.frames.map((_, i) => arts.ids!.indexOf(`${q.id}-${i}`)), ratio = k.map((n, i) => arts.rects[n][3] / q.frames[i].h / (FIX[`${q.id}-${i}`] ?? 1)); expect(k.every((n) => n >= 0), q.id).toBe(true); expect(Math.max(...ratio), q.id).toBeLessThanOrEqual(1);
    }
    expect(new Set(arts.scales).size).toBe(1);
  });
  it('雙龍爆炎拳兩次昇擊的人物與站姿一樣大：原圖較小的格已放大', () => {
    const tall = (i: number): number => arts.rects[arts.ids!.indexOf(`SP1-${i}`)][3];
    expect(tall(3) / tall(0)).toBeGreaterThan(1.1); expect(tall(6) / tall(0)).toBeGreaterThan(1.3);
  });
  it.each(Object.entries(BIND))('%s：九格都有對應動作播放', (id, list) => {
    const got = new Set(list.flatMap((m) => { const d = moveOf('rex', m); return d.rush ? d.rush.track.map((k) => idOf(M.anims[m].frames[k[1]].f)) : M.anims[d.anim ?? m].frames.map((f) => idOf(f.f)); }).filter((x) => x.startsWith(`${id}-`))); expect(got.size).toBe(9);
  });
  it('單招在實際步數下逐格播放，不跳過任何一格', () => {
    for (const id of ['5MP', '5MK', '2MP', '2MK', 'jMP', 'jMK', ...['s1', 's2', 's4'].flatMap((k) => V.map((v) => `rex_${k}_${v}`)), 'rex_s5_m', 'rex_s5_lk', 'rex_s5_mk', 'rex_s5_hk', 'rex_ch_p', 'rex_ch_mk', 'rex_ch_hk', 'rex_sp1']) {
      const m = moveOf('rex', id), a = M.anims[m.anim ?? id], got = new Set<string>(), f = new RexRing('victor', 300).a; f.state = 'attack'; f.move = id;
      for (let z = m.freeze?.ticks ?? 0; z > 0; z--) { f.moveT = 1; got.add(idOf(a.frames[poseOf(f, M, 0, false, z).index].f)); }
      for (let t = 1; t <= m.startup + m.active + m.recovery; t++) { f.moveT = t; got.add(idOf(a.frames[poseOf(f, M, 0).index].f)); }
      const own = [...got].filter((x) => id !== 'rex_sp1' || x.startsWith('SP1'));   // 雙龍爆炎拳中間借一張昇擊的蓄力圖
      expect(own.length, `${id} ${[...got]}`).toBe(9);
    }
  });
  it('關鍵姿勢落在判定步：火球離手才換圖，昇擊接地才換落地圖', () => {
    for (const id of ['5MP', '5MK', '2MP', '2MK', 'jMP', 'jMK']) { const m = moveOf('rex', id); for (let t = m.startup + 1; t <= m.startup + m.active; t++) expect(pic(id, t)).toMatch(/-4$/); }
    for (const v of V) {
      const s1 = moveOf('rex', `rex_s1_${v}`); expect([pic(s1.id, s1.startup), pic(s1.id, s1.startup + 1)]).toEqual(['S1-5', 'S1-6']);
      const s2 = moveOf('rex', `rex_s2_${v}`), land = s2.startup + s2.active + REX_S2_FALL[v.toUpperCase() as 'L']; expect(s2.lift!.to).toBe(land); expect(pic(s2.id, land)).not.toBe(pic(s2.id, land + 1)); expect(pic(s2.id, land + 1)).toBe('S2-7');
      const s4 = moveOf('rex', `rex_s4_${v}`); expect(pic(s4.id, s4.startup + 1)).toBe('S4-5');
    }
  });
});
