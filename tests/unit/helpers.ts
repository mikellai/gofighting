import { createMatch, step } from '../../src/core/sim';
import { Btn, type AttackButton, type CharId, type FighterState, type InputMask, type MatchState, type SimEvent } from '../../src/core/types';
import { toMask } from '../../src/ai/cpu';

export const N = 0;
export const k = (dir: number, facing: 1 | -1 = 1, btn?: AttackButton): InputMask => toMask({ dir, btn }, facing);

export class Sim {
  s: MatchState;
  ev: SimEvent[] = [];
  constructor(p1: CharId = 'rex', p2: CharId = 'rin', training = false) {
    this.s = createMatch({ p1, p2, training, infiniteMeter: false });
    if (!training) while (this.s.phase === 'intro') step(this.s, 0, 0);
  }
  get a(): FighterState { return this.s.f[0]; }
  get b(): FighterState { return this.s.f[1]; }
  gap(d: number, center = 384): this { this.a.x = center - d / 2; this.b.x = center + d / 2; return this; }
  swap(d: number): this { this.a.x = 384 + d / 2; this.b.x = 384 - d / 2; this.run(1); return this; }
  tick(p1: InputMask = 0, p2: InputMask = 0): SimEvent[] {
    const e = step(this.s, p1, p2).events; this.ev.push(...e); return e;
  }
  run(n: number, p1: InputMask = 0, p2: InputMask = 0): this { for (let i = 0; i < n; i++) this.tick(p1, p2); return this; }
  seq(dirs: number[], btn: AttackButton, each = 2): this {
    const f = this.a.facing;
    dirs.forEach((d, i) => { for (let j = 0; j < each; j++) this.tick(k(d, f, i === dirs.length - 1 && j === each - 1 ? btn : undefined)); });
    return this;
  }
  hits(): Extract<SimEvent, { type: 'hit' }>[] { return this.ev.filter((e): e is Extract<SimEvent, { type: 'hit' }> => e.type === 'hit'); }
  blocks(): number { return this.ev.filter((e) => e.type === 'block').length; }
}
export { Btn };
