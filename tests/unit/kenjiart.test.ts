import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { inputOf } from '../../src/core/arts';
import { step } from '../../src/core/sim';
import { Btn } from '../../src/core/types';
import { CHARS, moveOf } from '../../src/data/moves';
import { attackFrame, poseOf } from '../../src/render/anim';
import type { FighterManifest, SpecialsManifest } from '../../src/services/assets';
import { mergeSpecials } from '../../src/services/specials';
import { Ring } from './kenjikit';

type Kit = { id: string; file: string; scale: number; frames: { x: number; y: number; w: number; h: number; pivotX: number; pivotY: number }[] };
const read = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T;
// 清單取自 provide_data/1231_2/KENJI_Claude_Kit.zip 的 kenji_manifest.json
const KIT = read<Kit[]>('tests/unit/fixtures/kenji_manifest.json'), SP = read<SpecialsManifest>('public/assets/specials/kenji.json'), M = mergeSpecials(read<FighterManifest>('public/assets/fighters/kenji.json'), SP);
const arts = SP.arts!, off = M.rects.length - arts.rects.length - SP.hits!.rects.length, idOf = (i: number): string => arts.ids![i - off] ?? '';
const seen = (anim: string, phase?: string): string[] => M.anims[anim].frames.filter((f) => !phase || f.phase === phase).map((f) => idOf(f.f));
/** 清單 ID → 遊戲動作 */
const BIND: Record<string, string[]> = { stand_mp: ['5MP'], stand_mk: ['5MK'], crouch_mp: ['2MP'], crouch_mk: ['2MK'], jump_mp: ['jMP'], jump_mk: ['jMK'], S1: ['kenji_s1'], S2: ['kenji_s2'], S3: ['kenji_s3_l', 'kenji_s3_m', 'kenji_s3_h', 'kenji_s3_ex'], S4: ['kenji_s4', 'kenji_s4_hit', 'kenji_s4_ex'], SP1: ['kenji_sp1'], SP2: ['kenji_sp2', 'kenji_sp2_rush'], CH: ['kenji_ch'] };

describe('KENJI 素材包：13 組 117 格', () => {
  it('每一格都進圖集，尺寸與定位點對得上取圖框', () => {
    expect(KIT).toHaveLength(13); expect(arts.ids).toHaveLength(117); expect(new Set(arts.ids).size).toBe(117);
    for (const p of ['p1', 'p2'] as const) expect(existsSync(`public/assets/specials/${arts.textures[p]}`)).toBe(true);
    for (const q of KIT) q.frames.forEach((f, i) => {
      const k = arts.ids!.indexOf(`${q.id}-${i}`), [, , w, h] = arts.rects[k], [px, py] = arts.pivots[k]; expect(k, q.id).toBeGreaterThanOrEqual(0);
      expect(w).toBeGreaterThan(f.w * 0.3); expect(w).toBeLessThanOrEqual(f.w); expect(h).toBeLessThanOrEqual(f.h);
      // 去掉透明邊後，定位點只會往左上移；跳躍與騰空格另有垂直換算
      expect(f.pivotX - px).toBeGreaterThanOrEqual(0); expect(f.pivotX - px).toBeLessThanOrEqual(f.w - w); if (!q.id.startsWith('jump') && !(q.id === 'S3' && i > 2 && i < 6) && !(q.id === 'SP2' && (i === 6 || i === 7))) { expect(f.pivotY - py).toBeGreaterThanOrEqual(0); expect(f.pivotY - py).toBeLessThanOrEqual(f.h - h); }
    });
  });
  it.each(Object.entries(BIND))('%s：九格都有對應動作播放，沒有串圖', (id, list) => { const all = list.flatMap((a) => seen(a)); expect(all.every((x) => x.startsWith(`${id}-`))).toBe(true); expect(new Set(all).size).toBe(9); });
  it('每招在實際步數下逐格播放，不跳過任何一格', () => {
    for (const id of ['5MP', '5MK', '2MP', '2MK', 'jMP', 'jMK', ...['l', 'm', 'h', 'ex'].flatMap((v) => [`kenji_s1_${v}`, `kenji_s2_${v}`, `kenji_s3_${v}`]), 'kenji_s4_ex', 'kenji_ch', 'kenji_sp1']) {
      const m = moveOf('kenji', id), a = M.anims[M.anims[id] ? id : m.anim!], got = new Set<string>();
      const f = new Ring('rex', 300).a; f.state = 'attack'; f.move = id;
      for (let z = m.freeze?.ticks ?? 0; z > 0; z--) { f.moveT = 1; got.add(idOf(a.frames[poseOf(f, M, 0, false, z).index].f)); }
      for (let t = 1; t <= m.startup + m.active + m.recovery; t++) { f.moveT = t; got.add(idOf(a.frames[poseOf(f, M, 0).index].f)); }
      expect(got.size, `${id} ${[...got]}`).toBe(9);
    }
  });
  it('六組中攻擊只在第 5 張伸展時有攻擊判定', () => { for (const id of ['5MP', '5MK', '2MP', '2MK', 'jMP', 'jMK']) { const m = moveOf('kenji', id), a = M.anims[id]; for (let t = m.startup + 1; t <= m.startup + m.active; t++) expect(idOf(a.frames[attackFrame(a, m.startup, m.active, m.recovery, t)].f)).toMatch(/-4$/); expect(m.hits).toHaveLength(1); } });
  it('一般動作圖的倍率不受影響', () => { expect(CHARS.kenji.layout).toBe('sixKey'); for (const c of ['kenji', 'rin', 'rex', 'victor', 'luna', 'diego']) { const s = read<SpecialsManifest>(`public/assets/specials/${c}.json`), base = read<FighterManifest>(`public/assets/fighters/${c}.json`), m = mergeSpecials(base, s); expect(new Set(m.scales!.slice(0, base.rects.length))).toEqual(new Set([1 / base.scale!])); } });
});

describe('雷氣凝聚的九張圖與狀態', () => {
  const P = Btn[inputOf('kenji', 'kenji_ch')!.buttons[0]];
  const start = (foe: 'rex' | 'kenji' = 'rex', gap = 300): Ring => new Ring(foe, gap).use('kenji_ch', 1), pic = (r: Ring): string => idOf(M.anims[poseOf(r.a, M, 0).anim].frames[poseOf(r.a, M, 0).index].f);
  it('每張 8 步依序播放，第 72 步完成後立刻恢復行動，長按不重複', () => {
    const r = start(), got = [pic(r)]; for (let t = 2; t <= 72; t++) { expect(r.a.boost).toBe(false); r.wait(1, P); got.push(pic(r)); }
    expect(got).toEqual(Array.from({ length: 72 }, (_, i) => `CH-${Math.floor(i / 8)}`)); expect(r.a.boost).toBe(true);
    r.wait(1, P); expect(r.a.state).toBe('idle'); r.wait(120, P).wait(20); expect(r.count('boost')).toBe(1); expect(r.moves()).toEqual(['kenji_ch']);
  });
  it('提早放開立即恢復，不補出普通拳，也不留進度', () => { const r = start().wait(60, P).wait(2); expect([r.a.state, r.a.boost, r.a.charge]).toEqual(['idle', false, 0]); r.wait(30); expect(r.moves()).toEqual(['kenji_ch']); expect(r.use('kenji_ch', 71).wait(3).a.boost).toBe(false); });
  it('第 9 張途中受擊就中斷', () => { const r = start('rex', 50); for (let i = 0; i < 80; i++) step(r.s, P, i === 58 ? Btn.HP : 0); expect([r.a.boost, r.a.hp < 1000]).toEqual([false, true]); });
  it('不攻擊、不位移、不動能量，也沒有無敵', () => { const r = start(), x = r.a.x, e = r.a.meter; r.wait(75, P); expect([r.a.x, r.a.meter, r.hits().length, moveOf('kenji', 'kenji_ch').invuln]).toEqual([x, e, 0, undefined]); });
  it('暫停時進度不動；雙方同時集氣各自完成', () => { const r = start('kenji').wait(30, P), c = r.a.charge; expect(r.a.charge).toBe(c); expect(r.b.charge).toBe(0); for (let i = 0; i < 20; i++) step(r.s, P, 0); expect(r.b.boost).toBe(false); for (let i = 0; i < 40; i++) step(r.s, P, 0); expect([r.a.boost, r.b.boost]).toEqual([true, false]); });
});
