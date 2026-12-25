import { TICK_RATE } from '../data/constants';

/** 固定步進累積器：單次最多補算 5 步，超額時間直接丟棄。 */
export class FixedStepper {
  static readonly MAX_STEPS = 5;
  private acc = 0;
  private readonly dt = 1000 / TICK_RATE;
  advance(deltaMs: number): number {
    this.acc += Math.max(0, deltaMs);
    let n = Math.floor(this.acc / this.dt + 1e-9);
    this.acc = Math.max(0, this.acc - n * this.dt);
    if (n > FixedStepper.MAX_STEPS) { n = FixedStepper.MAX_STEPS; this.acc = 0; }
    return n;
  }
  reset(): void { this.acc = 0; }
}
