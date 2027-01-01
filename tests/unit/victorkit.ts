import { toMask } from '../../src/ai/cpu';
import { inputOf } from '../../src/core/arts';
import { Btn, type ArtDef, type CharId, type InputMask } from '../../src/core/types';
import { VICTOR_ARTS } from '../../src/data/victor';
import { Ring } from './kenjikit';

type B = keyof typeof Btn;
/** 相對面向的方向加按鍵 */
export const D = (dir: number, facing: 1 | -1, ...b: B[]): InputMask => b.reduce((m, x) => m | Btn[x], toMask({ dir }, facing));
export const artOf = (move: string): ArtDef => VICTOR_ARTS.find((a) => Object.values(a.ground).includes(move.replace(/\+$/, '')))!;
/** VICTOR 的測試場：蓄力技先真的按住方向 */
export class VicRing extends Ring {
  constructor(foe: CharId = 'diego', gap = 45, o: ConstructorParameters<typeof Ring>[2] = {}) { super(foe, gap, { ...o, me: 'victor' }); }
  dir(d: number, n = 1, ...b: B[]): this { for (let i = 0; i < n; i++) this.tick(D(d, this.a.facing, ...b)); return this; }
  /** 按住蓄力方向 n 步；預設用蹲防 */
  hold(n: number, d = 1): this { return this.dir(d, n); }
  override use(move: string, hold = 1, each = 1): this {
    const a = artOf(move); if (!a.charge) return super.use(move, hold, each);
    const q = inputOf('victor', move)!; this.hold(a.charge.ticks, a.motion[0]);
    return this.end(q.motion.slice(1), q.buttons);
  }
  /** 蓄力已在別處完成：只輸入其餘方向與按鍵 */
  end(dirs: readonly number[], btns: readonly B[]): this { dirs.forEach((d, i) => this.dir(d, 1, ...(i === dirs.length - 1 ? btns : []))); return this; }
}
