import { toMask } from '../../src/ai/cpu';
import { inputOf } from '../../src/core/arts';
import { Btn, type ArtDef, type CharId, type InputMask } from '../../src/core/types';
import { DIEGO_ARTS } from '../../src/data/diego';
import { Ring } from './kenjikit';

type B = keyof typeof Btn;
export const D = (dir: number, facing: 1 | -1, ...b: B[]): InputMask => b.reduce((m, x) => m | Btn[x], toMask({ dir }, facing));
export const artOf = (move: string): ArtDef => DIEGO_ARTS.find((a) => Object.values(a.ground).includes(move))!;
/** DIEGO 的測試場：蓄力技先真的按住方向；極限迴旋拳真的按住雙鍵 */
export class DiegoRing extends Ring {
  constructor(foe: CharId = 'nagi', gap = 45, o: ConstructorParameters<typeof Ring>[2] = {}) { super(foe, gap, { ...o, me: 'diego' }); }
  never(): this { this.guard = 'never'; return this; }
  block(p: 'stand' | 'crouch'): this { this.guard = 'always'; this.guardLow = p === 'crouch'; return this; }
  dir(d: number, n = 1, ...b: B[]): this { for (let i = 0; i < n; i++) this.tick(D(d, this.a.facing, ...b)); return this; }
  override use(move: string, hold = 1, each = 1): this {
    const a = artOf(move); if (!a.charge) return super.use(move, hold, each);
    const q = inputOf('diego', move)!; this.dir(a.motion[0], a.charge.ticks);
    return this.end(q.motion.slice(1), q.buttons);
  }
  /** 蓄力已在別處完成：只輸入其餘方向與按鍵 */
  end(dirs: readonly number[], btns: readonly B[]): this { dirs.forEach((d, i) => this.dir(d, 1, ...(i === dirs.length - 1 ? btns : []))); return this; }
  /** 同時按住重拳＋重腳 n 步後放開；keep 為放開時仍按著的鍵 */
  spin(n: number, d = 5, ...keep: B[]): this { this.dir(d, n, 'HP', 'HK'); return this.dir(d, 1, ...keep); }
}
