import type { InputMask, MatchState } from '../core/types';
import { moveOf } from '../data/moves';
import { toMask } from './cpu';

export type DummyMode = 'stand' | 'guard' | 'afterHit';

/** 訓練假人：同樣只輸出虛擬按鍵。 */
export class TrainingDummy {
  private armed = 0;
  constructor(public mode: DummyMode) {}
  reset(): void { this.armed = 0; }
  next(s: MatchState, who: 0 | 1): InputMask {
    const me = s.f[who], foe = s.f[1 - who];
    if (me.state === 'hitstun' || me.state === 'airhit' || me.state === 'down') this.armed = 90;
    else if (this.armed > 0 && foe.state !== 'attack') this.armed--;
    if (this.mode === 'stand' || (this.mode === 'afterHit' && this.armed === 0)) return 0;
    // 氣功波飛近時同樣拉後防禦
    if (s.shots.some((q) => q.owner !== who && (me.x - q.x) * q.dir > -20 && Math.abs(me.x - q.x) < 110)) return toMask({ dir: 4 }, me.facing);
    const m = foe.state === 'attack' && foe.move ? moveOf(foe.char, foe.move) : null;
    // 攻擊接近才拉後，避免假人一直後退
    if (!m && me.state !== 'blockstun' && !(this.mode === 'afterHit')) return 0;
    if (!m && this.mode === 'afterHit') return 0;
    return toMask({ dir: m?.guard === 'low' ? 1 : 4 }, me.facing);
  }
}
