import { toMask } from '../../src/ai/cpu';
import { Btn, type CharId } from '../../src/core/types';
import { Ring } from './kenjikit';

/** REX 的九條目標連段：全部以真實按鍵輸入，對手首次被打中後一恢復就防禦 */
export class RexRing extends Ring { constructor(foe: CharId = 'victor', gap = 45, o: ConstructorParameters<typeof Ring>[2] = {}) { super(foe, gap, { ...o, me: 'rex' }); } }
const live = (r: Ring): Ring => r.until((q) => q.s.hitstop > 0);
/** 接觸後按下派生鍵 */
const chain = (r: Ring, b: 'LK' | 'MK' | 'HK'): Ring => live(r).btn(b);
/** 等疾走出現後再按派生 */
const dash = (r: Ring, b: 'LP' | 'LK' | 'MK' | 'HK', at = 6): Ring => r.use('rex_ch').until((q) => q.a.move === 'rex_ch' && q.a.moveT >= at).btn(b);
const jump = (r: Ring): Ring => { r.jumpHK(56); live(r); return r.free(); };
export interface Combo { name: string; gap: number; meter?: number; run(r: Ring): void; moves: string[] }
export const COMBOS: readonly Combo[] = [
  { name: 'LP→MP→S2', gap: 45, run: (r) => { r.btn('LP').cancel().btn('MP').until((q) => q.a.move === '5MP').cancel().use('rex_s2_h'); }, moves: ['5LP', '5MP', 'rex_s2_h'] },
  { name: '蹲MK→S3', gap: 55, run: (r) => { r.btn('MK', 2).cancel().use('rex_s3_m'); }, moves: ['2MK', 'rex_s3_m'] },
  { name: 'MP→S5→下段', gap: 50, run: (r) => { chain(r.btn('MP').cancel().use('rex_s5_l').until((q) => q.a.move === 'rex_s5_l'), 'LK'); }, moves: ['5MP', 'rex_s5_l', 'rex_s5_lk'] },
  { name: '跳HK→HP→S5→上段→S2', gap: 128, run: (r) => { chain(jump(r).btn('HP').cancel().use('rex_s5_l').until((q) => q.a.move === 'rex_s5_l'), 'HK').until((q) => q.a.move === 'rex_s5_hk').cancel().use('rex_s2_h'); }, moves: ['jHK', '5HP', 'rex_s5_l', 'rex_s5_hk', 'rex_s2_h'] },
  { name: '中S4→MP→S3', gap: 190, run: (r) => { live(r.use('rex_s4_m')).free().btn('MP').cancel().use('rex_s3_m'); }, moves: ['rex_s4_m', '5MP', 'rex_s3_m'] },
  { name: 'CH→飛膝→S2', gap: 130, run: (r) => { dash(r, 'MK').until((q) => q.a.move === 'rex_ch_mk').cancel().use('rex_s2_h'); }, moves: ['rex_ch', 'rex_ch_mk', 'rex_s2_h'] },
  { name: '蹲MK→EX S4→S2', gap: 55, meter: 50, run: (r) => { live(r.btn('MK', 2).cancel().use('rex_s4_ex').until((q) => q.a.move === 'rex_s4_ex')).free().until((q) => q.b.vy > 1.2 && q.b.y > -60).use('rex_s2_h'); }, moves: ['2MK', 'rex_s4_ex', 'rex_s2_h'] },
  { name: '跳HK→HP→S5→SP1', gap: 128, meter: 100, run: (r) => { live(jump(r).btn('HP').cancel().use('rex_s5_l').until((q) => q.a.move === 'rex_s5_l')).use('rex_sp1'); }, moves: ['jHK', '5HP', 'rex_s5_l', 'rex_sp1'] },
  { name: 'CH→重拳→MP→S5→SP2', gap: 130, meter: 300, run: (r) => { live(dash(r, 'LP').until((q) => q.a.move === 'rex_ch_p').cancel().btn('MP').until((q) => q.a.move === '5MP').cancel().use('rex_s5_l').until((q) => q.a.move === 'rex_s5_l')).use('rex_sp2'); }, moves: ['rex_ch', 'rex_ch_p', '5MP', 'rex_s5_l', 'rex_sp2'] },
];
export const play = (c: Combo, o: { left?: boolean; foe?: CharId; gap?: number; wall?: boolean } = {}): Ring => { const r = new RexRing(o.foe, o.gap ?? c.gap, { meter: c.meter, left: o.left, wall: o.wall }); c.run(r); return r.wait(330); };
export const D = (dir: number, ...b: (keyof typeof Btn)[]): number => b.reduce((m, x) => m | Btn[x], toMask({ dir }, 1));
