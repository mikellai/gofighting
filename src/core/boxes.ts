import { HURT_AIR, HURT_CROUCH, HURT_LEAN, HURT_STAND, PUSH_AIR, PUSH_CROUCH, PUSH_STAND } from '../data/boxes';
import { moveOf } from '../data/moves';
import { place } from './geometry';
import type { FighterState, HitSegment, MoveDef, Rect, WorldRect } from './types';

export const isAirborne = (f: FighterState): boolean => f.y < 0;

export function isCrouched(f: FighterState): boolean {
  if (f.state === 'attack' && f.move) return moveOf(f.char, f.move).stance === 'crouch';
  return f.state === 'crouch' || ((f.state === 'blockstun' || f.state === 'hitstun') && f.crouching);
}

export function invulnerable(f: FighterState): boolean {
  return f.state === 'down' || f.state === 'wakeup' || f.state === 'ko' || f.state === 'win' || f.state === 'throw' || f.state === 'thrown' || (f.state === 'attack' && f.move !== null && moveOf(f.char, f.move).rush !== undefined);
}

export function pushBox(f: FighterState): WorldRect | null {
  if (f.state === 'down' || f.state === 'ko' || f.state === 'airhit' || f.state === 'thrown') return null;
  const lifted = f.state === 'attack' && f.move !== null && moveOf(f.char, f.move).lift !== undefined;
  const r = isAirborne(f) && !lifted ? PUSH_AIR : isCrouched(f) ? PUSH_CROUCH : PUSH_STAND;
  return place(r, f.x, f.y, f.facing);
}

export function hurtRects(f: FighterState): readonly Rect[] {
  if (invulnerable(f)) return [];
  if (f.state === 'attack' && f.move) {
    const m = moveOf(f.char, f.move);
    if (m.invuln && f.moveT <= m.invuln) return [];
    if (m.ghost && f.moveT >= m.ghost.from && f.moveT <= m.ghost.to) return [];
    const base = m.stance === 'air' && !(m.branch && f.y >= 0) ? HURT_AIR : m.stance === 'crouch' ? HURT_CROUCH
      : m.kind === 'normal' ? HURT_STAND : HURT_LEAN;
    // 伸出的肢體在有效期與收招前半可被打到
    if (m.limb && f.moveT > m.startup && f.moveT <= m.startup + m.active + m.recovery / 2) return [...base, m.limb];
    return base;
  }
  if (isAirborne(f)) return HURT_AIR;
  return isCrouched(f) ? HURT_CROUCH : HURT_STAND;
}
export const hurtBoxes = (f: FighterState): WorldRect[] => hurtRects(f).map((r) => place(r, f.x, f.y, f.facing));

/** 目前步數所屬的攻擊段；不在有效期回傳 -1。 */
export function activeSegment(m: MoveDef, moveT: number): number {
  const k = moveT - m.startup;
  if (k < 1 || k > m.active) return -1;
  return m.hits.findIndex((h: HitSegment) => k >= h.from && k <= h.to);
}

/** 攻擊框；sweepDx 為本步位移，納入掃掠範圍避免穿越。 */
export function hitBox(f: FighterState, sweepDx = 0): WorldRect | null {
  if (f.state !== 'attack' || !f.move) return null;
  const m = moveOf(f.char, f.move);
  const seg = activeSegment(m, f.moveT), box = seg < 0 ? null : m.hits[seg].box ?? m.box;
  if (!m.box || !box) return null;
  const r = place(box, f.x, f.y, f.facing);
  if (sweepDx > 0) return { ...r, x: r.x - sweepDx, w: r.w + sweepDx };
  if (sweepDx < 0) return { ...r, w: r.w - sweepDx };
  return r;
}
