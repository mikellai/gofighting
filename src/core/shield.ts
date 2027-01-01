import { GROUND_Y } from '../data/constants';
import { moveOf } from '../data/moves';
import type { ShotEvent, ShotSkill, ShotTarget } from './shot';
import type { MatchState, MoveDef, Projectile, SimEvent, WorldRect } from './types';

/**
 * VICTOR 的真空刃盾：固定在場上的一面盾。碰到對手造成一段攻擊，或抵銷一枚敵方飛行物，之後消失；
 * 自己的音速裂空波穿過時改寫成十字音爆波（同一顆飛行物，只換招式與種類）。
 */
export const shieldRect = (q: Pick<Projectile, 'x' | 'y'>, m: MoveDef): WorldRect => { const s = m.shield!; return { x: q.x - s.half, y: q.y - s.height, w: s.half * 2, h: s.height }; };

export function advanceShield(m: MoveDef, q: Projectile, foe: ShotTarget): { shot: Projectile | null; event?: ShotEvent } {
  const r = shieldRect(q, m), hit = !foe.invulnerable && foe.hp > 0 && foe.boxes.some((b) => b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y);
  if (hit) return { shot: null, event: { type: foe.blocking ? 'block' : 'hit', owner: q.owner, target: foe.id, x: q.x + q.dir * 6, y: -88, damage: 0, stun: foe.blocking ? m.blockstun : m.hitstun, push: q.dir * m.hits[0].push, seg: 0 } };
  return { shot: q.age >= m.shield!.life ? null : { ...q, age: q.age + 1 } };
}

/** 這一步飛行物從哪裡掃到哪裡；剛離手時由身體前方起算 */
const from = (q: Projectile): number => (q.age === 0 ? q.origin : q.x);
/** 掃到刃盾前緣的時刻（0～1），這一步碰不到為 Infinity */
function cross(q: Projectile, k: ShotSkill, sh: Projectile, m: MoveDef, r: number): number {
  const s = m.shield!, a = from(q), b = q.x + q.dir * k.speed, face = sh.x - q.dir * (s.half + r), len = Math.abs(b - a);
  if (q.y + k.r < sh.y - s.height || q.y - k.r > sh.y || (sh.x + q.dir * s.half - a) * q.dir < 0) return Infinity;
  const d = (face - a) * q.dir; return d <= len ? Math.max(0, d) / (len || 1) : Infinity;
}
/** 掃到對手受擊框的時刻 */
function touch(q: Projectile, k: ShotSkill, foe: ShotTarget): number {
  if (foe.invulnerable) return Infinity;
  const a = from(q), len = Math.abs(q.x + q.dir * k.speed - a); let t = Infinity;
  for (const b of foe.boxes) {
    const dy = Math.max(0, b.y - q.y, q.y - b.y - b.h); if (dy > k.r) continue;
    const dx = Math.sqrt(k.r * k.r - dy * dy), lo = q.dir === 1 ? b.x - dx - a : a - b.x - b.w - dx, hi = q.dir === 1 ? b.x + b.w + dx - a : a - b.x + dx;
    if (hi >= 0 && lo <= len) t = Math.min(t, Math.max(0, lo) / (len || 1));
  }
  return t;
}
/** 與面對面的敵方氣彈相遇的時刻 */
function meet(q: Projectile, k: ShotSkill, e: Projectile, ek: ShotSkill): number {
  if (e.wait || e.dir === q.dir || Math.abs(e.y - q.y) > k.r + ek.r) return Infinity;
  const a = from(q), b = from(e), va = q.x + q.dir * k.speed - a, vb = e.x + e.dir * ek.speed - b, gap = (b - a) * q.dir - k.r - ek.r, v = (va - vb) * q.dir;
  return gap <= 0 ? 0 : v > 0 && gap / v <= 1 ? gap / v : Infinity;
}

/**
 * 在飛行物移動之前，先依接觸先後處理刃盾：同時發生時先融合，再抵銷，最後才對人命中。
 * 已經打中（或被擋）過人的飛行物不再融合。
 */
export function resolveShields(s: MatchState, skill: (q: Projectile) => Readonly<ShotSkill>, clashes: (q: Projectile) => boolean, target: (q: Projectile, m: MoveDef) => ShotTarget, ev: SimEvent[]): void {
  if (!s.shots.some((q) => q.kind === 'shield')) return;
  const gone = new Set<Projectile>(), def = (q: Projectile): MoveDef => moveOf(s.f[q.owner].char, q.move);
  for (const own of [true, false]) for (const sh of s.shots) {
    if (sh.kind !== 'shield' || gone.has(sh)) continue;
    const m = def(sh); let best: { q: Projectile; t: number } | null = null;
    for (const q of s.shots) {
      if (q.kind === 'shield' || gone.has(q) || q.wait || (q.owner === sh.owner) !== own) continue;
      if (own && (!def(q).fuse || q.base !== undefined)) continue;
      const k = skill(q), t = cross(q, k, sh, m, own ? 0 : k.r), foes = own && clashes(q) ? s.shots.filter((e) => e.owner !== q.owner && !gone.has(e) && clashes(e)) : [];
      if (t > touch(q, k, target(q, def(q))) || foes.some((e) => meet(q, k, e, skill(e)) < t) || t === Infinity) continue;
      if (!best || t < best.t) best = { q, t };
    }
    if (!best) continue;
    const q = best.q; gone.add(sh);
    if (!own) { gone.add(q); ev.push({ type: 'clash', x: sh.x, y: q.y + GROUND_Y }); continue; }
    fuse(s, q, def(q).fuse!); ev.push({ type: 'fuse', who: q.owner, x: sh.x, y: q.y + GROUND_Y, dir: q.dir });
  }
  if (gone.size) s.shots = s.shots.filter((q) => !gone.has(q));
}
/** 同一顆飛行物改寫招式；速度、方向、剩餘射程與命中紀錄都不變。仍在這次出招的收招中才接上融合動作 */
function fuse(s: MatchState, q: Projectile, move: string): void {
  q.kind = 'cross'; q.move = move;
  const f = s.f[q.owner], act = f.state === 'attack' && f.move && f.attackId === q.atk ? moveOf(f.char, f.move).pose : undefined;
  if (act && f.sonic) { f.move = act; f.sonic.fuseT = f.moveT; }
}
