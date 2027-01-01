import { advance as fly } from './tideshots';
import type { ShotEvent, ShotSkill, ShotTarget } from './shot';
import type { MoveDef, Projectile, ProjectileKind } from './types';

/**
 * 多段飛行物（NAGI 的龍捲、KENJI 的蒼雷彈、RIN 的紫月氣功彈、REX 的烈焰氣功彈、VICTOR 的音速裂空波與十字音爆波）：速度、大小、段數與傷害都取自招式資料。
 * 第一段用圓形掃掠判定；還有後續段時停在接觸點，每隔 gap 步爆開一次，爆炸範圍內沒有對手就落空。
 */
const REACH = 900;
const skillOf = (m: MoveDef): ShotSkill => {
  const p = m.pulse!;
  return { name: m.name, command: m.command, release: m.startup, duration: m.startup + m.active + m.recovery, speed: p.speed, reach: REACH, r: p.r, height: p.height, offset: p.offset, damage: 0, chip: 0 };
};
export const pulseSkill = skillOf;
/** 由招式資料驅動的氣彈；彼此可以抵消 */
export const isPulse = (k: ProjectileKind): k is 'pulse' | 'moon' | 'flame' | 'sonic' | 'cross' | 'torrent' => k === 'torrent' || k === 'pulse' || k === 'moon' || k === 'flame' || k === 'sonic' || k === 'cross';

const near = (b: ShotTarget['boxes'][number], x: number, y: number, r: number): boolean =>
  Math.hypot(Math.max(0, b.x - x, x - b.x - b.w), Math.max(0, b.y - y, y - b.y - b.h)) <= r;

export function advancePulse(m: MoveDef, q: Projectile, foe: ShotTarget, minX: number, maxX: number): { shot: Projectile | null; event?: ShotEvent } {
  const p = m.pulse!, seg = q.seg ?? 0, h = m.hits[seg];
  const strike = (x: number): { shot: Projectile | null; event: ShotEvent } => {
    const block = foe.blocking, event: ShotEvent = { type: block ? 'block' : 'hit', owner: q.owner, target: foe.id, x, y: q.y, damage: 0, stun: block ? m.blockstun : m.hitstun, push: q.dir * h.push, seg };
    return { shot: seg + 1 < m.hits.length ? { ...q, x, seg: seg + 1, wait: p.gap, age: q.age + 1 } : null, event };
  };
  if (q.wait) {
    if (q.wait > 1) return { shot: { ...q, wait: q.wait - 1, age: q.age + 1 } };
    return foe.id !== q.owner && !foe.invulnerable && foe.boxes.some((b) => near(b, q.x, q.y, p.burst)) ? strike(q.x) : { shot: null };
  }
  const r = fly(skillOf(m), q, foe, minX, maxX);
  return r.event ? strike(r.event.x) : r;
}

/** 雙方的氣彈相遇時各抵消一段；段數相同就一起消失。回傳留下的與抵消的位置 */
export function clashPulses(shots: Projectile[], left: (q: Projectile) => number, r: (q: Projectile) => number): { shots: Projectile[]; at: { x: number; y: number }[] } {
  const at: { x: number; y: number }[] = [], gone = new Set<Projectile>();
  for (const a of shots) for (const b of shots) {
    if (a.owner !== 0 || b.owner !== 1 || !isPulse(a.kind) || !isPulse(b.kind) || a.wait || b.wait || gone.has(a) || gone.has(b) || a.dir === b.dir) continue;
    // 面對面且已經碰到或交錯；背向離開的不算
    if (Math.abs(a.y - b.y) > r(a) + r(b) || (b.x - a.x) * a.dir > r(a) + r(b) || (b.x - a.x) * a.dir < -40) continue;
    at.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    for (const q of [a, b]) { if (left(q) <= 1) gone.add(q); else q.seg = (q.seg ?? 0) + 1; }
  }
  return { shots: shots.filter((q) => !gone.has(q)), at };
}
