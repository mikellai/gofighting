import type { AttackButton, InputMask, MatchState } from '../core/types';
import { shotSkill } from '../core/projectiles';
import { CHARS, moveOf } from '../data/moves';
import { toMask } from './cpu';

export type DummyMode = 'stand' | 'guard' | 'crouchGuard' | 'afterHit' | 'jump' | 'tech' | 'throw' | 'strike' | 'shoot' | 'parry' | 'clash';

/** 訓練假人：同樣只輸出虛擬按鍵。 */
export class TrainingDummy {
  private armed = 0;
  /** 距離下次主動出摔的步數 */
  private rest = 60;
  private keys: { dir: number; btn?: AttackButton }[] = [];
  constructor(public mode: DummyMode) {}
  reset(): void { this.armed = 0; this.rest = 60; this.keys = []; }
  next(s: MatchState, who: 0 | 1): InputMask {
    const me = s.f[who], foe = s.f[1 - who];
    if (me.state === 'hitstun' || me.state === 'airhit' || me.state === 'down') this.armed = 90;
    else if (this.armed > 0 && foe.state !== 'attack') this.armed--;
    if (this.mode === 'crouchGuard') return toMask({ dir: 1 }, me.facing);
    // 被抓後第 3 步拆摔
    if (this.mode === 'tech') return me.state === 'thrown' && me.t === 2 ? toMask({ dir: 5, grab: true }, me.facing) : 0;
    if (this.mode === 'throw') {
      const free = (f: typeof me): boolean => f.y === 0 && ['idle', 'walkF', 'walkB', 'crouch'].includes(f.state);
      if (this.rest > 0) { if (free(me) && free(foe)) this.rest--; return 0; }
      if (!free(me) || !free(foe)) return 0;
      if (Math.abs(me.x - foe.x) > 64) return toMask({ dir: 6 }, me.facing);
      this.rest = 90;
      return toMask({ dir: 5, grab: true }, me.facing);
    }
    if (this.mode === 'strike' || this.mode === 'shoot') {
      const k = this.keys.shift(), ready = ['idle', 'walkF', 'walkB', 'crouch'].includes(me.state);
      if (k) return toMask(k, me.facing);
      if (this.rest > 0) { if (ready) this.rest--; return 0; }
      if (!ready) return 0;
      // 沒有飛行物的角色改出重擊
      const shot = this.mode === 'shoot' ? CHARS[me.char].specials.find((c) => moveOf(me.char, c.move).projectile) : undefined;
      if (shot) {
        const d = Math.abs(me.x - foe.x);
        if (d < 150 && me.x > 60 && me.x < 708) return toMask({ dir: 4 }, me.facing);
        const hold = CHARS[me.char].arts?.find((a) => a.ground.M === shot.move)?.charge?.ticks ?? 1;
        this.keys = shot.motion.flatMap((dir, i, a) => Array.from({ length: i === 0 ? hold : 1 }, () => ({ dir, btn: i === a.length - 1 ? shot.button : undefined })));
      } else {
        const b = moveOf(me.char, '5HP').box!;
        if (Math.abs(me.x - foe.x) > b[0] + b[2] + 6) return toMask({ dir: 6 }, me.facing);
        this.keys = [{ dir: 5, btn: 'HP' }];
      }
      this.rest = 70;
      return 0;
    }
    if (this.mode === 'jump') {
      if (foe.state === 'grab' && me.y === 0 && Math.abs(me.x - foe.x) < 110) return toMask({ dir: 8 }, me.facing);
      // 讓氣功波在跳到最高點附近時從腳下通過：起跳 4 步加上升約 20 步
      const q = s.shots.find((x) => x.owner !== who && (me.x - x.x) * x.dir > 0), m = foe.state === 'attack' && foe.move && !foe.emitted ? moveOf(foe.char, foe.move) : null;
      let eta = q ? Math.abs(me.x - q.x) / shotSkill(q).speed : Infinity;
      // 高速波離手後才跳會來不及，看到起手就先算好
      if (!q && m?.projectile) { const k = shotSkill({ kind: m.projectile, move: m.id }); eta = Math.max(0, m.startup - foe.moveT) + Math.max(0, Math.abs(me.x - foe.x) - k.offset) / k.speed; }
      return eta <= 26 && me.y === 0 ? toMask({ dir: 8 }, me.facing) : 0;
    }
    // 彈刀與對刀：只有具備該能力的角色會做，其餘照一般防禦
    const cut = foe.state === 'attack' && foe.move ? moveOf(foe.char, foe.move) : null, ready = ['idle', 'walkF', 'walkB', 'crouch'].includes(me.state);
    if (this.mode === 'parry' && CHARS[me.char].arts?.some((a) => a.duo)) {
      if (cut?.blade && cut.kind === 'normal') return ready && foe.moveT === Math.max(1, cut.startup - 4) ? toMask({ dir: 6, btn: 'LP', also: 'MP' }, me.facing) : 0;
    } else if (this.mode === 'clash' && CHARS[me.char].weapon) {
      const btn = cut?.blade && cut.kind === 'normal' ? (cut.command.slice(-2) as AttackButton) : undefined;
      if (btn) return ready && foe.moveT <= 2 ? toMask({ dir: cut!.id.startsWith('2') ? 2 : cut!.command[0] === '6' ? 6 : 5, btn }, me.facing) : 0;
    }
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
