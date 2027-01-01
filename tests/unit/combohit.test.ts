import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CharId } from '../../src/core/types';
import { moveOf } from '../../src/data/moves';
import { poseOf } from '../../src/render/anim';
import type { FighterManifest, SpecialsManifest } from '../../src/services/assets';
import { mergeSpecials } from '../../src/services/specials';
import { Ring } from './kenjikit';

const read = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
const man = (c: string): FighterManifest => mergeSpecials(read<FighterManifest>(`public/assets/fighters/${c}.json`), read<SpecialsManifest>(`public/assets/specials/${c}.json`));
const SIX = ['kenji', 'rin'] as const;

describe('連打受擊圖', () => {
  it.each(SIX)('%s：三張圖各自獨立，接在最後一頁，兩種配色都有', (c) => {
    const s = read<SpecialsManifest>(`public/assets/specials/${c}.json`), m = man(c), f = m.anims['combo-hit'].frames.map((q) => q.f), last = m.textures.p1.length - 1;
    expect(f).toEqual([0, 1, 2].map((i) => m.rects.length - 3 + i)); for (const i of f) expect(m.rects[i][4]).toBe(last); for (const p of ['p1', 'p2'] as const) expect(existsSync(`public/assets/specials/${s.hits!.textures[p]}`)).toBe(true);
    // 三張共用一個倍率，不依各自高度縮放
    expect(new Set(s.hits!.scales).size).toBe(1);
  });
  for (const me of SIX) for (const foe of SIX) for (const left of [false, true]) it(`${me} 對 ${foe}（${left ? '面向左' : '面向右'}）：每記命中當步換姿勢，挑空後接回原動畫`, () => {
    const r = new Ring(foe as CharId, 60, { me, left, meter: 300 }), A = man(me), B = man(foe), R = moveOf(me, `${me}_sp2_rush`).rush!; r.guard = 'never'; r.use(`${me}_sp2`).until((q) => q.a.move === `${me}_sp2_rush`);
    const air = R.track.find((k) => k[3] !== 'recoil')![0], seen: number[] = []; let hits = r.hits().length;
    while (r.a.move === `${me}_sp2_rush` && r.a.moveT < air) {
      const p = poseOf(r.b, B, 0, false, 0, r.a); expect(p.anim).toBe('combo-hit'); expect(p.index).toBe((r.hits().length - 1) % 3);
      if (r.hits().length !== hits || !seen.length) seen.push(p.index); hits = r.hits().length; expect(poseOf(r.a, A, 0, false, 0, r.b).anim).toBe(`${me}_sp2_rush`); r.wait(1);
    }
    expect(seen).toEqual(seen.map((_, i) => i % 3)); expect(seen.length).toBe(1 + R.beats.filter((t) => t < air).length); expect(new Set(seen).size).toBe(3);
    for (let i = 0; i < 90; i++) { expect(poseOf(r.b, B, 0, false, 0, r.a).anim).not.toBe('combo-hit'); r.wait(1); }
  });
  it('沒有素材的角色沿用後仰圖；被防住或 KO 不會卡在受擊圖', () => {
    const r = new Ring('rex', 60, { me: 'rin', meter: 300 }); r.guard = 'never'; r.use('rin_sp2').until((q) => q.a.move === 'rin_sp2_rush').wait(10); expect(poseOf(r.b, man('rex'), 0, false, 0, r.a).anim).toBe('throw-recoil');
    const g = new Ring('kenji', 60, { me: 'rin', meter: 300 }); g.guard = 'always'; g.use('rin_sp2'); for (let i = 0; i < 80; i++) { expect(poseOf(g.b, man('kenji'), 0, false, 0, g.a).anim).not.toBe('combo-hit'); g.wait(1); }
    const k = new Ring('kenji', 60, { me: 'rin', meter: 300 }); k.guard = 'never'; k.use('rin_sp2').until((q) => q.a.move === 'rin_sp2_rush').wait(6); k.b.hp = 1; k.wait(10); expect(k.b.hp).toBe(0); expect(k.b.state).not.toBe('thrown'); expect(poseOf(k.b, man('kenji'), 0, false, 0, k.a).anim).not.toBe('combo-hit');
  });
});
