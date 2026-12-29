import { STAGE_W } from '../data/constants';
import { moveOf } from '../data/moves';
import * as chi from './chi.mjs';
import * as nova from './nova.mjs';
import * as waves from './waves.mjs';
import * as tide from './tideshots';
import type { Shot, ShotEvent, ShotSkill, ShotTarget } from './chi.mjs';
import type { MatchState, MoveDef, Projectile, ProjectileKind } from './types';

interface Engine {
  skill: Readonly<ShotSkill>;
  launch(owner: 0 | 1, x: number, feetY: number, dir: 1 | -1): Shot;
  advance(shot: Projectile, enemy: ShotTarget, minX: number, maxX: number): { shot: Projectile | null; event?: ShotEvent };
}
const wave = (id: waves.WaveId): Engine => ({
  skill: waves.skills[id], launch: (o, x, y, d) => waves.launch(id, o, x, y, d),
  advance: (q, e, a, b) => waves.advance(q as Projectile & waves.Wave, e, a, b),
});
const plain = (k: Readonly<ShotSkill>): Engine => ({ skill: k, launch: (o, x, y, d) => tide.launch(k, o, x, y, d), advance: (q, e, a, b) => tide.advance(k, q, e, a, b) });
/** 飛行物的種類與規則；飛行與掃掠碰撞在各自的 .mjs，傷害結算統一在 sim.ts。 */
const ENGINE: Record<ProjectileKind, Engine> = { chi, nova, thunder: wave('rex'), tide: wave('rin'), fan: plain(tide.FAN), quake: plain(tide.QUAKE) };
export const shotSkill = (k: ProjectileKind): Readonly<ShotSkill> => ENGINE[k].skill;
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
  if (q.kind === 'nova') return { x: q.x, y: q.y + nova.skill.drop, rx: nova.skill.rx, ry: nova.skill.ry };
  const { r } = shotSkill(q.kind), low = q.kind === 'tide' ? waves.skills.rin.drop : 0;
  return { x: q.x, y: q.y + low, rx: r, ry: r };
}

/**
 * 反射：把飛行物打回去，歸屬、方向與射程都重新起算。每顆只能被反射一次；超必殺的飛行物不能反射。
 * 下一步就會碰到的也算，高速波才不會越過判定。
 */
export function canReflect(q: Projectile, who: 0 | 1, x: number, facing: 1 | -1, range: number): boolean {
  const d = (q.x - x) * facing;
  return q.owner !== who && q.kind !== 'nova' && !q.reflected && q.dir === -facing && d > -12 && d <= range + shotSkill(q.kind).speed;
}
export function reflect(q: Projectile, who: 0 | 1): void {
  Object.assign(q, { owner: who, dir: -q.dir, age: 0, travel: 0, origin: q.x, reflected: true });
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
