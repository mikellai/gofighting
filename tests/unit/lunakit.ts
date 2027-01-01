import { toMask } from '../../src/ai/cpu';
import { Btn, type CharId, type InputMask } from '../../src/core/types';
import { Ring } from './kenjikit';

type B = keyof typeof Btn;
export const D = (dir: number, facing: 1 | -1, ...b: B[]): InputMask => b.reduce((m, x) => m | Btn[x], toMask({ dir }, facing));
/** LUNA 的測試場；pose 讓對手全程維持站防或蹲防 */
export class LunaRing extends Ring {
  pose: 'stand' | 'crouch' | null = null;
  constructor(foe: CharId = 'diego', gap = 45, o: ConstructorParameters<typeof Ring>[2] = {}) { super(foe, gap, { ...o, me: 'luna' }); }
  block(p: 'stand' | 'crouch'): this { this.guard = 'always'; this.guardLow = p === 'crouch'; return this; }
  free0(): this { this.guard = 'never'; return this; }
  dir(d: number, n = 1, ...b: B[]): this { for (let i = 0; i < n; i++) this.tick(D(d, this.a.facing, ...b)); return this; }
  /** 空襲並在可輸入分支後按下分支 */
  raid(branch: 'kick' | 'low' | 'grab' | null, v: 'l' | 'm' | 'h' | 'ex' = 'l', at = 24): this {
    this.use(`luna_s5_${v}`).until((r) => r.a.moveT >= at && !!r.a.move?.startsWith('luna_s5_'));
    return branch === 'kick' ? this.dir(5, 1, 'MK') : branch === 'low' ? this.dir(2, 1, 'MK') : branch === 'grab' ? this.dir(5, 1, 'HP') : this;
  }
  /** 往前跳，離地夠高後使出空中招式 */
  dive(v: 'l' | 'm' | 'h' | 'ex', d = 9, h = 50): this { this.dir(d, 2).until((r) => r.a.state === 'air' && r.a.y < -h); return this.use(`luna_s4_${v}`); }
}
