import { createMatch, step } from '../../src/core/sim';
import { inputOf } from '../../src/core/arts';
import { Btn, type CharId, type FighterState, type InputMask, type MatchState, type SimEvent } from '../../src/core/types';
import { STAGE_MARGIN, STAGE_W } from '../../src/data/constants';
import { toMask } from '../../src/ai/cpu';

/** 六鍵角色的測試場（預設 KENJI）：真實按鍵輸入；對手第一次被打中之前不動，之後一恢復自由就防禦 */
export class Ring {
  s: MatchState; ev: SimEvent[] = []; guardLow = false; guard: 'after' | 'always' | 'never' = 'after';
  constructor(foe: CharId = 'rex', gap = 45, o: { wall?: boolean; left?: boolean; meter?: number; boost?: boolean; noGain?: boolean; me?: CharId } = {}) {
    const s = createMatch({ p1: o.me ?? 'kenji', p2: foe, training: true, infiniteMeter: false, noGain: o.noGain ?? true }); this.s = s;
    const edge = STAGE_W - STAGE_MARGIN - 6, bx = o.wall ? edge : 384 + gap / 2, flip = (x: number): number => (o.left ? STAGE_W - x : x);
    s.f[1].x = flip(bx); s.f[0].x = flip(bx - gap); s.f[0].meter = o.meter ?? 0; s.f[1].meter = 0; s.f[0].boost = !!o.boost;
    this.wait(3);
  }
  get a(): FighterState { return this.s.f[0]; }
  get b(): FighterState { return this.s.f[1]; }
  tick(m: InputMask = 0): SimEvent[] {
    const away = this.b.x >= this.a.x ? Btn.R : Btn.L, on = this.guard === 'always' || (this.guard === 'after' && this.ev.some((e) => e.type === 'hit'));
    const e = step(this.s, m, on ? away | (this.guardLow ? Btn.D : 0) : 0).events; this.ev.push(...e); return e;
  }
  wait(n: number, m: InputMask = 0): this { for (let i = 0; i < n; i++) this.tick(m); return this; }
  until(ok: (r: this) => boolean, max = 200, m: InputMask = 0): this { let i = 0; while (!ok(this)) { if (++i > max) throw new Error(`等不到條件；招式 ${this.a.move}，已出 ${this.moves().join(' ')}`); this.tick(m); } return this; }
  /** 逐步輸入；每個方向 each 步，最後一步同時按鍵 */
  keys(dirs: readonly number[], btns: readonly (keyof typeof Btn)[], each = 1, hold = 1): this {
    const bits = btns.reduce((n, b) => n | Btn[b], 0);
    dirs.forEach((d, i) => { const m = toMask({ dir: d }, this.a.facing); this.wait(i === dirs.length - 1 ? each - 1 : each, m); if (i === dirs.length - 1) this.wait(hold, m | bits); });
    return this;
  }
  /** 以指令發動某一招 */
  use(move: string, hold = 1, each = 1): this { const q = inputOf(this.a.char, move)!; return this.keys(q.motion, q.buttons, each, hold); }
  btn(b: keyof typeof Btn, dir = 5): this { return this.keys([dir], [b]); }
  cancel(): this { return this.until((r) => r.s.hitstop > 0 && r.a.cancelTicks > 0); }
  free(): this { return this.until((r) => r.a.y === 0 && ['idle', 'walkF', 'walkB', 'crouch'].includes(r.a.state)); }
  /** 跳入：在下降到離地 h 以內時出重腳 */
  jumpHK(h = 52): this { this.wait(1, toMask({ dir: 9 }, this.a.facing)); this.until((r) => r.a.state === 'air' && r.a.vy > 0 && r.a.y > -h); return this.btn('HK'); }
  moves(): string[] { return this.ev.flatMap((e) => (e.type === 'moveStart' && e.who === 0 ? [e.move] : [])); }
  hits(): Extract<SimEvent, { type: 'hit' }>[] { return this.ev.filter((e): e is Extract<SimEvent, { type: 'hit' }> => e.type === 'hit' && e.attacker === 0); }
  count(t: SimEvent['type']): number { return this.ev.filter((e) => e.type === t).length; }
  /** 全部命中且連擊數由 1 連續增加，途中沒有被擋 */
  get chained(): boolean { const h = this.hits(); return h.length > 0 && h.every((x, i) => x.combo === i + 1) && this.count('block') === 0; }
  damageOf(prefix: string): number[] { return this.hits().filter((h) => h.move.startsWith(prefix)).map((h) => h.damage); }
}
