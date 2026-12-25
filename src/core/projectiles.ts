import { STAGE_W } from '../data/constants';
import { moveOf } from '../data/moves';
import * as chi from './chi.mjs';
import * as nova from './nova.mjs';
import type { ShotEvent, ShotTarget } from './chi.mjs';
import type { MatchState, MoveDef, Projectile, ProjectileKind } from './types';

/** 飛行物的種類與規則；飛行與掃掠碰撞在各自的 .mjs，傷害結算統一在 sim.ts。 */
const ENGINE = { chi, nova } as const;
export const shotSkill = (k: ProjectileKind): chi.ShotSkill => ENGINE[k].skill;
export const shotOf = (s: MatchState, who: 0 | 1, kind: ProjectileKind): Projectile | undefined => s.shots.find((q) => q.owner === who && q.kind === kind);
/** 同一位玩家的同一種飛行物最多一顆 */
export const canFire = (s: MatchState, who: 0 | 1, m: MoveDef): boolean => !m.projectile || !shotOf(s, who, m.projectile);

export function fire(s: MatchState, who: 0 | 1, m: MoveDef): Projectile | null {
  const f = s.f[who], kind = m.projectile;
  if (!kind) return null;
  const shot: Projectile = { ...ENGINE[kind].launch(who, f.x, f.y, f.facing), kind, move: m.id };
  s.shots.push(shot);
  return shot;
}

/** 飛行物目前的判定範圍（中心與半徑），供除錯圖層使用 */
export function shotCore(q: Projectile): { x: number; y: number; rx: number; ry: number } {
  return q.kind === 'nova' ? { x: q.x, y: q.y + nova.skill.drop, rx: nova.skill.rx, ry: nova.skill.ry } : { x: q.x, y: q.y, rx: chi.skill.r, ry: chi.skill.r };
}

/** 全部飛行物各推進一步。先以同一時刻的狀態算完，結果才交由呼叫端一起結算，因此可以互相命中。 */
export function advanceShots(s: MatchState, target: (q: Projectile, m: MoveDef) => ShotTarget): { event: ShotEvent; shot: Projectile }[] {
  const hits: { event: ShotEvent; shot: Projectile }[] = [], left: Projectile[] = [];
  for (const q of s.shots) {
    const r = ENGINE[q.kind].advance(q, target(q, moveOf(s.f[q.owner].char, q.move)), 0, STAGE_W);
    if (r.shot) left.push(r.shot);
    if (r.event) hits.push({ event: r.event, shot: q });
  }
  s.shots = left;
  return hits;
}
