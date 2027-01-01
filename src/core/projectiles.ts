import { GROUND_Y, STAGE_W } from '../data/constants';
import { moveOf } from '../data/moves';
import { advancePulse, clashPulses, isPulse, pulseSkill } from './pulse';
import { advanceShield, resolveShields } from './shield';
import * as waves from './waves.mjs';
import * as tide from './tideshots';
import type { Shot, ShotEvent, ShotSkill, ShotTarget } from './shot';
import type { CharId, MatchState, MoveDef, Projectile, ProjectileKind, SimEvent } from './types';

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
/** 由招式資料決定速度與段數的飛行物；同一種類有多個版本，因此一律以 move 查 */
const moveOfShot = (q: Pick<Projectile, 'move'>): MoveDef => moveOf(q.move.split('_')[0] as CharId, q.move);
/** 飛行物的種類與規則；飛行與掃掠碰撞在各自的 .mjs，傷害結算統一在 sim.ts。 */
const ENGINE: Record<Exclude<ProjectileKind, 'pulse' | 'moon' | 'flame' | 'sonic' | 'cross' | 'shield' | 'torrent'>, Engine> = { thunder: wave('rex'), tide: wave('rin'), fan: plain(tide.FAN), quake: plain(tide.QUAKE) };
export const shotSkill = (q: Pick<Projectile, 'kind' | 'move'>): Readonly<ShotSkill> => (isPulse(q.kind) ? pulseSkill(moveOfShot(q)) : q.kind === 'shield' ? STILL : ENGINE[q.kind].skill);
/** 刃盾不會移動 */
const STILL: Readonly<ShotSkill> = { name: '真空刃盾', command: '', release: 0, duration: 0, speed: 0, reach: 0, r: 0, height: 0, offset: 0, damage: 0, chip: 0 };
export const shotOf = (s: MatchState, who: 0 | 1, kind: ProjectileKind): Projectile | undefined => s.shots.find((q) => (q.by ?? q.owner) === who && q.kind === kind);
/** 同一位玩家的同一種飛行物最多一顆；融合後的十字音爆波與音速裂空波共用名額 */
export const canFire = (s: MatchState, who: 0 | 1, m: MoveDef): boolean => !m.projectile || (!shotOf(s, who, m.projectile) && !(m.fuse && shotOf(s, who, 'cross')));

export function fire(s: MatchState, who: 0 | 1, m: MoveDef): Projectile | null {
  const f = s.f[who], kind = m.projectile;
  if (!kind) return null;
  const shot: Projectile = kind === 'shield'
    ? { owner: who, x: f.x + f.facing * m.shield!.offset, y: 0, dir: f.facing, age: 0, travel: 0, origin: f.x, kind, move: m.id, seg: 0, atk: f.attackId }
    : isPulse(kind)
    ? { ...tide.launch(pulseSkill(m), who, f.x, f.y, f.facing), kind, move: m.id, seg: 0, atk: f.attackId }
    : { ...ENGINE[kind].launch(who, f.x, f.y, f.facing), kind, move: m.id };
  if (f.power) shot.rate = f.power;
  s.shots.push(shot);
  return shot;
}

/** 飛行物目前的判定範圍（中心與半徑），供除錯圖層使用 */
export function shotCore(q: Projectile): { x: number; y: number; rx: number; ry: number } {
  if (q.kind === 'shield') { const b = moveOfShot(q).shield!; return { x: q.x, y: q.y - b.height / 2, rx: b.half, ry: b.height / 2 }; }
  const r = q.wait ? moveOfShot(q).pulse!.burst : shotSkill(q).r, low = q.kind === 'tide' ? waves.skills.rin.drop : 0;
  return { x: q.x, y: q.y + low, rx: r, ry: r };
}

/** 各種飛行物能不能被打回去。反射一律看這張表與招式種類，不看角色；刃盾固定不動，超必殺不能反射 */
const REFLECTABLE: Record<ProjectileKind, boolean> = { pulse: true, moon: true, flame: true, sonic: true, cross: true, shield: false, thunder: true, tide: true, fan: true, quake: true, torrent: true };
export const reflectable = (q: Projectile): boolean => REFLECTABLE[q.kind] && !q.reflected && moveOfShot(q).kind !== 'super';
/**
 * 反射：把飛行物打回去，歸屬、方向與射程都重新起算。每顆只能被反射一次；已經命中、正在爆開的不能反射。
 * 下一步就會碰到的也算，高速波才不會越過判定。
 */
export function canReflect(q: Projectile, who: 0 | 1, x: number, facing: 1 | -1, range: number): boolean {
  const d = (q.x - x) * facing;
  return reflectable(q) && q.owner !== who && !q.wait && q.dir === -facing && d > -12 && d <= range + shotSkill(q).speed;
}
/** rate 為架式的傷害倍率：這種反射保留生命期與已用段數，原生成者的名額要等它消失才空出來 */
export function reflect(q: Projectile, who: 0 | 1, rate?: number): void {
  if (rate !== undefined) { Object.assign(q, { by: q.by ?? q.owner, owner: who, dir: -q.dir, age: Math.max(1, q.age), reflected: true, rate: (q.rate ?? 1) * rate }); return; }
  Object.assign(q, { owner: who, dir: -q.dir, age: 0, travel: 0, origin: q.x, reflected: true });
}

/** 全部飛行物各推進一步。先以同一時刻的狀態算完，結果才交由呼叫端一起結算，因此可以互相命中。 */
export function advanceShots(s: MatchState, target: (q: Projectile, m: MoveDef) => ShotTarget, ev: SimEvent[] = []): { event: ShotEvent; shot: Projectile }[] {
  const hits: { event: ShotEvent; shot: Projectile }[] = [], left: Projectile[] = [];
  resolveShields(s, shotSkill, (q) => isPulse(q.kind), target, ev);
  for (const q of s.shots) {
    const m = moveOf(s.f[q.owner].char, q.move), foe = target(q, m), r = q.kind === 'shield' ? advanceShield(m, q, foe) : isPulse(q.kind) ? advancePulse(m, q, foe, 0, STAGE_W) : ENGINE[q.kind].advance(q, foe, 0, STAGE_W);
    if (r.shot) left.push(r.shot);
    if (r.event) hits.push({ event: r.event, shot: q });
  }
  const c = clashPulses(left, (q) => moveOfShot(q).hits.length - (q.seg ?? 0), (q) => moveOfShot(q).pulse!.r);
  for (const p of c.at) ev.push({ type: 'clash', x: p.x, y: p.y + GROUND_Y });
  s.shots = c.shots;
  return hits;
}
