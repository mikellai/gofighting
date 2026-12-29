import type { Shot, ShotEvent, ShotSkill, ShotTarget } from './chi.mjs';

/**
 * 兵器角色的兩種普通飛行物，規則與 KENJI 的氣功波相同（圓形判定、掃掠碰撞、只命中一次）。
 * fan 的高度依本作的跳躍高度設定，跳起可以閃過；quake 貼地前進，須蹲防，跳起可閃過。
 */
export const FAN: Readonly<ShotSkill> = { name: '藤風', command: '236+LP', release: 8, duration: 30, speed: 6, reach: 370, r: 10, height: 87, offset: 52, damage: 76, chip: 7 };
export const QUAKE: Readonly<ShotSkill> = { name: '爐火', command: '214+LP', release: 19, duration: 41, speed: 5, reach: 228, r: 13, height: 13, offset: 66, damage: 85, chip: 8 };

export function launch(k: Readonly<ShotSkill>, owner: 0 | 1, x: number, feetY: number, dir: 1 | -1): Shot {
  return { owner, x: x + dir * k.offset, y: feetY - k.height, dir, age: 0, travel: 0, origin: x + dir * 18 };
}
export function advance<T extends Shot>(k: Readonly<ShotSkill>, s: T, foe: ShotTarget, minX: number, maxX: number): { shot: T | null; event?: ShotEvent } {
  const dist = Math.min(k.speed, k.reach - s.travel), from = s.age === 0 ? s.origin : s.x, to = s.x + s.dir * dist;
  let first = Infinity;
  if (foe.id !== s.owner && !foe.invulnerable && foe.hp > 0) for (const b of foe.boxes) {
    const dy = Math.max(0, b.y - s.y, s.y - b.y - b.h);
    if (dy > k.r) continue;
    const dx = Math.sqrt(k.r * k.r - dy * dy);
    const lo = s.dir === 1 ? b.x - dx - from : from - (b.x + b.w + dx), hi = s.dir === 1 ? b.x + b.w + dx - from : from - b.x + dx;
    if (hi >= 0 && lo <= Math.abs(to - from)) first = Math.min(first, Math.max(0, lo));
  }
  if (Number.isFinite(first)) {
    const block = foe.blocking;
    return { shot: null, event: { type: block ? 'block' : 'hit', owner: s.owner, target: foe.id, x: from + s.dir * first, y: s.y, damage: block ? Math.max(0, Math.min(k.chip, foe.hp - 1)) : k.damage, stun: block ? 12 : 20, push: s.dir * (block ? 6 : 12) } };
  }
  if (to < minX - k.r || to > maxX + k.r || s.travel + dist >= k.reach) return { shot: null };
  return { shot: { ...s, x: to, age: s.age + 1, travel: s.travel + dist } };
}
